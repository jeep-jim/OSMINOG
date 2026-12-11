'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

// Execute the shipped helper and owner subclass. The EndMenu stub deliberately
// does not change the menu lifetime: only an explicit WM_EXITMENULOOP delivered
// to the extracted ownerProc may do that. The native suite verifies real
// User32 closure and the menu lifetime through the subsequent Alt-up.
test('dispatched ordinary Alt cancels only the disabled shortcut owner menu',
  { skip: process.platform === 'win32' }, async t => {
    const native = fs.readFileSync(path.join(__dirname, 'mouse-native/capture-priority-windows.cc'), 'utf8');
    const functions = [
      ['void', 'nativeMenuEnded'],
      ['bool', 'closeDispatchedOrdinaryAlt'],
      ['LRESULT CALLBACK', 'ownerProc']
    ].map(([type, name]) => {
      const match = native.match(new RegExp(`${type} ${name}\\([^\\n]*\\)\\{[\\s\\S]*?\\n\\}`));
      assert.ok(match, `actual ${name} implementation is present`);
      return match[0];
    }).join('\n');
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse-win-native-alt-'));
    try {
      const source = path.join(directory, 'ordinary-alt.cc'), binary = path.join(directory, 'ordinary-alt');
      fs.writeFileSync(source, `
#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <iostream>
#include <string>
#include <tuple>
#include <vector>
#define CALLBACK
using HWND=void*;using HMENU=void*;using UINT=unsigned;using DWORD=unsigned;
using WPARAM=std::uintptr_t;using LPARAM=std::intptr_t;using LRESULT=std::intptr_t;
using UINT_PTR=std::uintptr_t;using DWORD_PTR=std::uintptr_t;
constexpr int FALSE=0;
enum : unsigned {
 WM_NCDESTROY=0x0082,WM_ENTERMENULOOP=0x0211,WM_EXITMENULOOP=0x0212,
 WM_INITMENU=0x0116,WM_INITMENUPOPUP=0x0117,WM_ACTIVATEAPP=0x001C,WM_KILLFOCUS=0x0008,
 WM_KEYDOWN=0x0100,WM_KEYUP=0x0101,WM_SYSKEYDOWN=0x0104,WM_SYSKEYUP=0x0105,
 WM_CHAR=0x0102,WM_SYSCHAR=0x0106,WM_MOUSEMOVE=0x0200,WM_LBUTTONDOWN=0x0201,WM_TIMER=0x0113,
 VK_MENU=0x12,VK_LMENU=0xA4,VK_RMENU=0xA5,control=1,alt=2,shift=4,meta=8
};
HWND owner=reinterpret_cast<HWND>(0x1100);
HMENU actualMenu=reinterpret_cast<HMENU>(0x2200),nativeSystemMenu=actualMenu;
DWORD uiThread=42,currentThread=42;
struct Held { bool button=false,key=false,pending=false,altDeferred=false,altConsumed=false; } held;
bool installed=true,shortcutEnabled=false,captureBusy=false,nativeMenuLoop=true;
bool own=true,live=true,endSucceeds=true;
unsigned keyModifiers=control|alt,endCalls=0,discardCalls=0,clearCalls=0,loseCalls=0;
uint64_t menuEpoch=11,nativeMenuEnterCount=8,nativeMenuExitCount=7,nativeMenuCancelCount=3;
uint64_t nativeAltCancelCount=4,nativeOrdinaryAltCancelCount=2,altDeferredCount=5;
uint64_t serial=6,pendingSerial=0,delivered=6,completed=6;
double menuBeganAt=99,menuEndedAt=77;
constexpr LRESULT delegatedResult=413;
struct Delegation { HWND window;UINT message;WPARAM wparam;LPARAM lparam; };
std::vector<Delegation> delegated;
DWORD GetCurrentThreadId(){return currentThread;}
bool owned(){return own;}
bool systemMenuLive(){return live;}
unsigned modifiers(){return keyModifiers;}
bool EndMenu(){endCalls++;return endSucceeds;}
double now(){return 1000;}
void discardAlt(){discardCalls++;held.altDeferred=false;}
void clear(void*){clearCalls++;}
void loseInputOwnership(){loseCalls++;}
bool related(HWND window){return window==owner;}
bool ownThreadWindow(HWND window){return window==owner;}
HMENU GetSystemMenu(HWND,int){return actualMenu;}
LRESULT DefSubclassProc(HWND window,UINT message,WPARAM wparam,LPARAM lparam){
 delegated.push_back({window,message,wparam,lparam});return delegatedResult;
}
${functions}
void check(bool okay,const char* why){if(!okay){std::cerr<<why<<'\\n';std::exit(1);}}
auto lifecycle(){return std::make_tuple(nativeMenuLoop,nativeSystemMenu,menuEpoch,menuBeganAt,menuEndedAt,
 nativeMenuEnterCount,nativeMenuExitCount,nativeMenuCancelCount,nativeAltCancelCount,altDeferredCount,
 serial,pendingSerial,delivered,completed,held.button,held.key,held.pending,held.altDeferred,held.altConsumed,
 discardCalls,clearCalls,loseCalls);}
void reset(){
 installed=true;shortcutEnabled=false;captureBusy=false;nativeMenuLoop=true;nativeSystemMenu=actualMenu;
 currentThread=uiThread;held={};own=true;live=true;endSucceeds=true;keyModifiers=control|alt;
 endCalls=0;discardCalls=0;clearCalls=0;loseCalls=0;delegated.clear();
 menuEpoch=11;nativeMenuEnterCount=8;nativeMenuExitCount=7;nativeMenuCancelCount=3;
 nativeAltCancelCount=4;nativeOrdinaryAltCancelCount=2;altDeferredCount=5;
 serial=6;pendingSerial=0;delivered=6;completed=6;menuBeganAt=99;menuEndedAt=77;
}
void passed(HWND window,UINT message,WPARAM wparam,LPARAM lparam){
 check(delegated.size()==1,"unhandled message must reach the original subclass exactly once");
 const auto& call=delegated[0];
 check(call.window==window&&call.message==message&&call.wparam==wparam&&call.lparam==lparam,
  "original window/message/parameters must remain unchanged");
}
int main(int argc,char** argv){
 check(argc==2,"one ordinary Alt scenario required");const std::string scenario=argv[1];
 if(scenario=="success"){
  for(UINT message:{WM_KEYDOWN,WM_SYSKEYDOWN})for(WPARAM key:{VK_MENU,VK_LMENU,VK_RMENU})
   for(unsigned mods:{0u,unsigned(control),unsigned(alt),unsigned(control|alt)}){
    reset();keyModifiers=mods;const auto before=lifecycle();
    check(ownerProc(owner,message,key,1,0,0)==0,"successful explicit menu cancel must handle the dispatched Alt");
    check(endCalls==1&&nativeOrdinaryAltCancelCount==3,"exactly one successful ordinary cancellation must be counted");
    check(delegated.empty(),"the same handled Alt must not also reach DefSubclassProc");
    check(lifecycle()==before,"EndMenu must not fabricate lifecycle, deferred replay or capture state");
   }
 }else if(scenario=="guards"){
  for(UINT message:{WM_KEYDOWN,WM_SYSKEYDOWN})for(WPARAM key:{VK_MENU,VK_LMENU,VK_RMENU})
   for(unsigned guard=0;guard<14;guard++){
    reset();HWND window=owner;LPARAM flags=1;
    if(guard==0)installed=false;if(guard==1)window=reinterpret_cast<HWND>(0x3300);
    if(guard==2)currentThread++;if(guard==3)shortcutEnabled=true;if(guard==4)held.pending=true;
    if(guard==5)captureBusy=true;if(guard==6)held.altDeferred=true;if(guard==7)held.altConsumed=true;
    if(guard==8)flags|=1LL<<30;if(guard==9)keyModifiers|=shift;if(guard==10)keyModifiers|=meta;
    if(guard==11)keyModifiers|=shift|meta;if(guard==12)own=false;if(guard==13)live=false;
    const auto before=lifecycle();
    check(ownerProc(window,message,key,flags,0,0)==delegatedResult,"guarded Alt must retain the original window procedure");
    passed(window,message,key,flags);
    check(endCalls==0&&nativeOrdinaryAltCancelCount==2,"guarded Alt must not request or count menu cancellation");
    check(lifecycle()==before,"guarded Alt must not change lifecycle or capture/deferred state");
   }
 }else if(scenario=="other-input"){
  for(UINT message:{WM_KEYUP,WM_SYSKEYUP,WM_CHAR,WM_SYSCHAR,WM_MOUSEMOVE,WM_LBUTTONDOWN,WM_TIMER}){
   reset();const auto before=lifecycle();
   check(ownerProc(owner,message,VK_MENU,1,0,0)==delegatedResult,"release/other input must stay unhandled");
   passed(owner,message,VK_MENU,1);
   check(endCalls==0&&nativeOrdinaryAltCancelCount==2&&lifecycle()==before,"non Alt-down input must not cancel or mutate state");
  }
  for(UINT message:{WM_KEYDOWN,WM_SYSKEYDOWN})for(WPARAM key:{0x11u,0x53u,0x1Bu,0x20u,0x79u}){
   reset();const auto before=lifecycle();
   check(ownerProc(owner,message,key,1,0,0)==delegatedResult,"another key must retain the original window procedure");
   passed(owner,message,key,1);
   check(endCalls==0&&nativeOrdinaryAltCancelCount==2&&lifecycle()==before,"another key must not cancel or mutate state");
  }
 }else if(scenario=="failure"){
  for(UINT message:{WM_KEYDOWN,WM_SYSKEYDOWN})for(WPARAM key:{VK_MENU,VK_LMENU,VK_RMENU}){
   reset();endSucceeds=false;const auto before=lifecycle();
   check(ownerProc(owner,message,key,1,0,0)==delegatedResult,"failed EndMenu must leave normal handling available");
   passed(owner,message,key,1);
   check(endCalls==1&&nativeOrdinaryAltCancelCount==2,"failed EndMenu must not be reported as a successful cancellation");
   check(lifecycle()==before,"failed EndMenu must not fabricate a menu exit or alter capture/deferred state");
  }
 }else if(scenario=="actual-exit-message"){
  reset();const auto before=lifecycle();
  check(ownerProc(owner,WM_SYSKEYDOWN,VK_MENU,1,0,0)==0,"ordinary cancellation must be requested");
  check(lifecycle()==before&&nativeMenuLoop&&nativeSystemMenu==actualMenu,"successful EndMenu alone must not assert a native exit");
  check(ownerProc(owner,WM_EXITMENULOOP,0,0,0,0)==delegatedResult,"actual native exit must retain subclass dispatch");
  check(!nativeMenuLoop&&nativeSystemMenu==nullptr&&menuEpoch==12&&nativeMenuExitCount==8&&menuEndedAt==1000,
   "actual WM_EXITMENULOOP must remain the source of native lifetime changes");
  check(endCalls==1&&nativeOrdinaryAltCancelCount==3&&nativeAltCancelCount==4&&nativeMenuCancelCount==3
   &&altDeferredCount==5&&serial==6&&delivered==6&&completed==6,"native exit must not impersonate screenshot/deferred cancellation");
 }else check(false,"unknown ordinary Alt scenario");
}
`);
      cp.execFileSync('g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-Wno-misleading-indentation', source, '-o', binary],
        { stdio: 'pipe', timeout: 30000 });
      for (const scenario of ['success', 'guards', 'other-input', 'failure', 'actual-exit-message']) {
        await t.test(scenario, () => cp.execFileSync(binary, [scenario], { stdio: 'pipe', timeout: 5000 }));
      }
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
