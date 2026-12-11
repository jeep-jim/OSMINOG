'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

// This compiles the production hook bodies, not a second copy of their routing
// condition. Win32 calls and processInput are observed at their boundaries; the
// actual message mapping/policy is exercised by mouse-windows-capture-priority.
// This Linux check is not evidence of a real User32/Chromium menu capture.
test('production hook routing keeps native-menu keys on the queue boundary and pointer input on MSGFILTER',
  { skip: process.platform === 'win32' }, async t => {
    const native = fs.readFileSync(path.join(__dirname, 'mouse-native/capture-priority-windows.cc'), 'utf8');
    const hooks = ['filter', 'filterMenu'].map(name => {
      const match = native.match(new RegExp(`LRESULT CALLBACK ${name}\\([^\\n]*\\)\\{[\\s\\S]*?\\n\\}`));
      assert.ok(match, `actual ${name} hook body is present`);
      return match[0];
    }).join('\n');
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse-win-routing-'));
    try {
      const source = path.join(directory, 'routing.cc'), binary = path.join(directory, 'routing');
      fs.writeFileSync(source, `
#include <cstdint>
#include <cstdlib>
#include <iostream>
#include <string>
#include <vector>
#define CALLBACK
using WPARAM=std::uintptr_t;
using LPARAM=std::intptr_t;
using LRESULT=std::intptr_t;
using HHOOK=std::uintptr_t;
using DWORD=unsigned;
struct MSG { unsigned message; WPARAM wParam; LPARAM lParam; };
enum : unsigned {
 HC_ACTION=0,PM_NOREMOVE=0,PM_REMOVE=1,MSGF_MENU=2,
 WM_NULL=0,WM_PAINT=0x000F,WM_TIMER=0x0113,WM_APP=0x8000,
 WM_KEYDOWN=0x0100,WM_KEYUP=0x0101,WM_CHAR=0x0102,WM_DEADCHAR=0x0103,
 WM_SYSKEYDOWN=0x0104,WM_SYSKEYUP=0x0105,WM_SYSCHAR=0x0106,WM_SYSDEADCHAR=0x0107,WM_HOTKEY=0x0312,
 WM_MOUSEMOVE=0x0200,WM_LBUTTONDOWN=0x0201,WM_LBUTTONUP=0x0202,WM_LBUTTONDBLCLK=0x0203,
 WM_RBUTTONDOWN=0x0204,WM_RBUTTONUP=0x0205,WM_MBUTTONDOWN=0x0207,WM_MBUTTONUP=0x0208,
 WM_MOUSEWHEEL=0x020A,WM_XBUTTONDOWN=0x020B,WM_XBUTTONUP=0x020C,WM_MOUSEHWHEEL=0x020E,
 WM_NCLBUTTONDOWN=0x00A1,WM_NCLBUTTONUP=0x00A2,WM_NCLBUTTONDBLCLK=0x00A3
};
HHOOK queueHook=21,menuHook=22;
DWORD uiThread=42,currentThread=42;
bool installed=true,live=true,consume=false;
constexpr LRESULT chainResult=413;
struct Call { unsigned message; WPARAM wParam; LPARAM lParam; bool nativeMenu,fromMenuHook; };
struct Chain { HHOOK hook; unsigned message; };
std::vector<Call> calls;
std::vector<Chain> chains;
unsigned consumed=0;
DWORD GetCurrentThreadId(){return currentThread;}
bool systemMenuLive(){return live;}
LRESULT CallNextHookEx(HHOOK hook,int,WPARAM,LPARAM pointer){
 const auto* message=reinterpret_cast<MSG*>(pointer);
 chains.push_back({hook,message?message->message:WM_NULL});return chainResult;
}
bool processInput(MSG* message,bool nativeMenu,bool fromMenuHook){
 calls.push_back({message->message,message->wParam,message->lParam,nativeMenu,fromMenuHook});
 if(!consume||message->message==WM_NULL)return false;
 consumed++;message->message=WM_NULL;message->wParam=0;message->lParam=0;return true;
}
${hooks}
void check(bool okay,const char* why){if(!okay){std::cerr<<why<<'\\n';std::exit(1);}}
void reset(){calls.clear();chains.clear();consumed=0;installed=true;live=true;consume=false;currentThread=uiThread;}
void routed(unsigned type,bool nativeMenu,bool fromMenuHook){
 check(calls.size()==1,"exactly one processInput call required");
 check(calls[0].message==type,"original message identity must be preserved");
 check(calls[0].nativeMenu==nativeMenu,"native menu ownership flag is incorrect");
 check(calls[0].fromMenuHook==fromMenuHook,"input boundary provenance must remain truthful");
}
const unsigned keyboard[]={WM_KEYDOWN,WM_KEYUP,WM_SYSKEYDOWN,WM_SYSKEYUP,WM_HOTKEY};
const unsigned pointer[]={WM_MOUSEMOVE,WM_LBUTTONDOWN,WM_LBUTTONUP,WM_LBUTTONDBLCLK,
 WM_NCLBUTTONDOWN,WM_NCLBUTTONUP,WM_NCLBUTTONDBLCLK,WM_RBUTTONDOWN,WM_RBUTTONUP,
 WM_MBUTTONDOWN,WM_MBUTTONUP,WM_XBUTTONDOWN,WM_XBUTTONUP,WM_MOUSEWHEEL,WM_MOUSEHWHEEL};
int main(int argc,char** argv){
 check(argc==2,"one routing scenario required");const std::string scenario=argv[1];
 if(scenario=="keyboard"){
  for(unsigned type:keyboard){
   reset();MSG message{type,0x12,1LL<<30};
   check(filter(HC_ACTION,PM_REMOVE,reinterpret_cast<LPARAM>(&message))==chainResult,"queue chain result changed");
   routed(type,true,false);
   check(calls[0].wParam==0x12&&calls[0].lParam==(1LL<<30),"key identity/repeat bits changed before policy");
   check(chains.size()==1&&chains[0].hook==queueHook,"queue hook chain must run exactly once");
  }
 }else if(scenario=="menu-keyboard"){
  for(unsigned type:keyboard)for(bool accepted:{false,true}){
   reset();consume=accepted;MSG message{type,0x12,1LL<<30};
   check(filterMenu(MSGF_MENU,0,reinterpret_cast<LPARAM>(&message))==(accepted?1:chainResult),
    "original User32 keyboard boundary must remain available");
   routed(type,true,true);
   check(chains.size()==1&&chains[0].hook==menuHook&&chains[0].message==(accepted?WM_NULL:type),
    "menu keyboard chain must see the processed message");
  }
 }else if(scenario=="pointer"){
  for(unsigned type:pointer){
   reset();consume=true;MSG message{type,1,2};
   check(filter(HC_ACTION,PM_REMOVE,reinterpret_cast<LPARAM>(&message))==chainResult,"pointer queue return changed");
   check(calls.empty()&&message.message==type,"live-menu pointer must wait for User32 MSGFILTER");
   check(filterMenu(MSGF_MENU,0,reinterpret_cast<LPARAM>(&message))==1,"consumed menu input must stop menu dispatch");
   routed(type,true,true);
   check(consumed==1&&message.message==WM_NULL,"menu pointer must be consumed only once");
   check(chains.size()==2&&chains[0].hook==queueHook&&chains[0].message==type,
    "queue hook chain must see the original pointer");
   check(chains[1].hook==menuHook&&chains[1].message==WM_NULL,"menu hook chain must see neutralized pointer");
  }
  for(unsigned type:{WM_NULL,WM_PAINT,WM_TIMER,WM_APP,WM_CHAR,WM_SYSCHAR,WM_DEADCHAR,WM_SYSDEADCHAR}){
   reset();MSG message{type,1,2};filter(HC_ACTION,PM_REMOVE,reinterpret_cast<LPARAM>(&message));
   check(calls.empty()&&message.message==type,"queue exception must not include text, tasks, paint or timer messages");
  }
 }else if(scenario=="queue-guards"){
  for(unsigned type:keyboard)for(unsigned guard=0;guard<6;guard++){
   reset();MSG message{type,1,2};int code=HC_ACTION;WPARAM removed=PM_REMOVE;LPARAM address=reinterpret_cast<LPARAM>(&message);
   if(guard==0)code=-1;if(guard==1)code=1;if(guard==2)removed=PM_NOREMOVE;
   if(guard==3)address=0;if(guard==4)installed=false;if(guard==5)currentThread++;
   check(filter(code,removed,address)==chainResult,"guarded queue chain result changed");
   check(calls.empty()&&consumed==0&&message.message==type,"queue guard admitted an unowned/unremoved event");
   check(chains.size()==1&&chains[0].hook==queueHook,"guarded queue must retain its hook chain");
  }
 }else if(scenario=="menu-guards"){
  for(unsigned type:{WM_KEYDOWN,WM_LBUTTONDOWN})for(unsigned guard=0;guard<6;guard++){
   reset();consume=true;MSG message{type,1,2};int code=MSGF_MENU;LPARAM address=reinterpret_cast<LPARAM>(&message);
   if(guard==0)code=-1;if(guard==1)code=0;if(guard==2)address=0;if(guard==3)installed=false;
   if(guard==4)currentThread++;if(guard==5)live=false;
   check(filterMenu(code,0,address)==chainResult,"guarded menu chain result changed");
   check(calls.empty()&&consumed==0&&message.message==type,"menu guard admitted input outside the installed own live menu");
   check(chains.size()==1&&chains[0].hook==menuHook,"guarded menu must retain its hook chain");
  }
 }else if(scenario=="views"){
  for(unsigned type:{WM_KEYDOWN,WM_KEYUP,WM_SYSKEYDOWN,WM_SYSKEYUP,WM_HOTKEY,WM_LBUTTONDOWN,WM_LBUTTONUP,WM_LBUTTONDBLCLK}){
   reset();live=false;MSG message{type,1,2};
   check(filter(HC_ACTION,PM_REMOVE,reinterpret_cast<LPARAM>(&message))==chainResult,"Views queue chain result changed");
   routed(type,false,false);
   check(chains.size()==1&&chains[0].hook==queueHook,"Views queue hook chain must run exactly once");
  }
 }else if(scenario=="neutralization"){
  for(unsigned type:keyboard){
   reset();consume=true;MSG message{type,0x12,1LL<<30};
   check(filter(HC_ACTION,PM_REMOVE,reinterpret_cast<LPARAM>(&message))==chainResult,"consumed queue message must retain chain return");
   routed(type,true,false);
   check(message.message==WM_NULL&&message.wParam==0&&message.lParam==0,"queue consumption must neutralize before menu-loop dispatch");
   check(filterMenu(MSGF_MENU,0,reinterpret_cast<LPARAM>(&message))==chainResult,"neutralized message must not be consumed a second time");
   check(calls.size()==2&&calls[1].message==WM_NULL&&calls[1].fromMenuHook&&consumed==1,
    "later MSGFILTER must only see the already neutralized keyboard event");
   check(chains.size()==2&&chains[0].hook==queueHook&&chains[0].message==type
    &&chains[1].hook==menuHook&&chains[1].message==WM_NULL,"hook chain order/visibility changed");
  }
 }else check(false,"unknown routing scenario");
}
`);
      cp.execFileSync('g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-Wno-misleading-indentation', source, '-o', binary],
        { stdio: 'pipe', timeout: 30000 });
      for (const scenario of ['keyboard', 'menu-keyboard', 'pointer', 'queue-guards', 'menu-guards', 'views', 'neutralization']) {
        await t.test(scenario, () => cp.execFileSync(binary, [scenario], { stdio: 'pipe', timeout: 5000 }));
      }
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
