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
test('dispatched ordinary Alt and Escape preserve exact owner menu semantics',
  { skip: process.platform === 'win32' }, async t => {
    const native = fs.readFileSync(path.join(__dirname, 'mouse-native/capture-priority-windows.cc'), 'utf8');
    const functions = [
      ['void', 'nativeMenuEnded'],
      ['bool', 'closeDispatchedOrdinaryAlt'],
      ['bool', 'systemMenuHasNoSubmenus'],
      ['bool', 'closeDispatchedOrdinaryEscape'],
      ['LRESULT CALLBACK', 'ownerProc']
    ].map(([type, name]) => {
      const match = native.match(new RegExp(`${type} ${name}\\([^\\n]*\\)\\{[\\s\\S]*?\\n\\}`));
      // Optional only so the same behavioral test can expose the exact #55
      // baseline failure. Its Escape success case still requires real work.
      if (!match && ['systemMenuHasNoSubmenus', 'closeDispatchedOrdinaryEscape'].includes(name)) return '';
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
constexpr int FALSE=0,TRUE=1;
enum : unsigned {
 WM_NCDESTROY=0x0082,WM_ENTERMENULOOP=0x0211,WM_EXITMENULOOP=0x0212,
 WM_INITMENU=0x0116,WM_INITMENUPOPUP=0x0117,WM_ACTIVATEAPP=0x001C,WM_KILLFOCUS=0x0008,
 WM_KEYDOWN=0x0100,WM_KEYUP=0x0101,WM_SYSKEYDOWN=0x0104,WM_SYSKEYUP=0x0105,
 WM_CHAR=0x0102,WM_SYSCHAR=0x0106,WM_MOUSEMOVE=0x0200,WM_LBUTTONDOWN=0x0201,WM_TIMER=0x0113,
 VK_MENU=0x12,VK_LMENU=0xA4,VK_RMENU=0xA5,VK_ESCAPE=0x1B,MIIM_SUBMENU=4,control=1,alt=2,shift=4,meta=8
};
HWND owner=reinterpret_cast<HWND>(0x1100);
HMENU actualMenu=reinterpret_cast<HMENU>(0x2200),nativeSystemMenu=actualMenu;
struct MENUITEMINFOW { UINT cbSize=0,fMask=0;HMENU hSubMenu=nullptr; };
int menuItemCount=7,submenuIndex=-1;bool menuInfoAvailable=true;
DWORD uiThread=42,currentThread=42;
struct Held { bool button=false,key=false,pending=false,altDeferred=false,altConsumed=false; } held;
bool installed=true,shortcutEnabled=false,captureBusy=false,nativeMenuLoop=true;
bool own=true,live=true,endSucceeds=true;
unsigned keyModifiers=control|alt,endCalls=0,discardCalls=0,clearCalls=0,loseCalls=0;
uint64_t menuEpoch=11,nativeMenuEnterCount=8,nativeMenuExitCount=7,nativeMenuCancelCount=3;
uint64_t nativeAltCancelCount=4,nativeOrdinaryAltCancelCount=2,altDeferredCount=5;
uint64_t nativeOrdinaryEscapeCancelCount=0;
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
int GetMenuItemCount(HMENU menu){if(menu!=nativeSystemMenu)std::abort();return menuItemCount;}
bool GetMenuItemInfoW(HMENU menu,UINT index,bool byPosition,MENUITEMINFOW* item){
 if(menu!=nativeSystemMenu||!byPosition||index>=unsigned(menuItemCount)||!item
  ||item->cbSize!=sizeof(*item)||item->fMask!=MIIM_SUBMENU)std::abort();
 if(!menuInfoAvailable)return false;
 item->hSubMenu=int(index)==submenuIndex?reinterpret_cast<HMENU>(0x4400):nullptr;return true;
}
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
 nativeOrdinaryEscapeCancelCount=0;menuItemCount=7;submenuIndex=-1;menuInfoAvailable=true;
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
 }else if(scenario=="escape-success"){
  for(UINT message:{WM_KEYDOWN,WM_SYSKEYDOWN})for(bool enabled:{false,true}){
   reset();keyModifiers=0;shortcutEnabled=enabled;const auto before=lifecycle();
   check(ownerProc(owner,message,VK_ESCAPE,1,0,0)==0,"dispatched first Escape must close the same flat menu");
   check(endCalls==1&&nativeOrdinaryEscapeCancelCount==1&&nativeOrdinaryAltCancelCount==2,
    "only the successful ordinary Escape action may be counted");
   check(delegated.empty()&&lifecycle()==before,"Escape must neither delegate twice nor fabricate a menu exit or capture");
  }
 }else if(scenario=="escape-guards"){
  for(UINT message:{WM_KEYDOWN,WM_SYSKEYDOWN})for(unsigned guard=0;guard<14;guard++){
   reset();keyModifiers=0;HWND window=owner;LPARAM flags=1;
   if(guard==0)installed=false;if(guard==1)window=reinterpret_cast<HWND>(0x3300);
   if(guard==2)currentThread++;if(guard==3)held.pending=true;if(guard==4)captureBusy=true;
   if(guard==5)held.altDeferred=true;if(guard==6)held.altConsumed=true;if(guard==7)flags|=1LL<<30;
   if(guard==8)keyModifiers=control;if(guard==9)keyModifiers=alt;if(guard==10)keyModifiers=shift;
   if(guard==11)keyModifiers=meta;if(guard==12)own=false;if(guard==13)live=false;
   const auto before=lifecycle();
   check(ownerProc(window,message,VK_ESCAPE,flags,0,0)==delegatedResult,"guarded Escape must retain native dispatch");
   passed(window,message,VK_ESCAPE,flags);
   check(endCalls==0&&nativeOrdinaryEscapeCancelCount==0&&lifecycle()==before,
    "guarded/modified/repeated Escape cannot cancel, capture, or change the lifetime");
  }
 }else if(scenario=="escape-submenus"){
  for(unsigned guard=0;guard<6;guard++){
   reset();keyModifiers=0;
   if(guard==0)menuItemCount=-1;if(guard==1)menuItemCount=0;if(guard==2)menuItemCount=129;
   if(guard==3)submenuIndex=0;if(guard==4)submenuIndex=menuItemCount-1;if(guard==5)menuInfoAvailable=false;
   const auto before=lifecycle();
   check(ownerProc(owner,WM_KEYDOWN,VK_ESCAPE,1,0,0)==delegatedResult,"submenu or unknown menu must retain normal Escape semantics");
   passed(owner,WM_KEYDOWN,VK_ESCAPE,1);
   check(endCalls==0&&nativeOrdinaryEscapeCancelCount==0&&lifecycle()==before,"Escape must not collapse a submenu into a full menu exit");
  }
 }else if(scenario=="escape-other-input"){
  for(UINT message:{WM_KEYUP,WM_SYSKEYUP,WM_CHAR,WM_SYSCHAR,WM_MOUSEMOVE,WM_LBUTTONDOWN,WM_TIMER}){
   reset();keyModifiers=0;const auto before=lifecycle();
   check(ownerProc(owner,message,VK_ESCAPE,1,0,0)==delegatedResult,"Escape release or another message must pass unchanged");
   passed(owner,message,VK_ESCAPE,1);
   check(endCalls==0&&nativeOrdinaryEscapeCancelCount==0&&lifecycle()==before,"late releases must not dismiss a new menu");
  }
 }else if(scenario=="escape-failure"){
  reset();keyModifiers=0;endSucceeds=false;const auto before=lifecycle();
  check(ownerProc(owner,WM_KEYDOWN,VK_ESCAPE,1,0,0)==delegatedResult,"failed EndMenu must leave normal Escape handling available");
  passed(owner,WM_KEYDOWN,VK_ESCAPE,1);
  check(endCalls==1&&nativeOrdinaryEscapeCancelCount==0&&lifecycle()==before,"failed Escape cancellation cannot be reported as a native exit");
 }else if(scenario=="escape-actual-exit"){
  reset();keyModifiers=0;const auto before=lifecycle();
  check(ownerProc(owner,WM_KEYDOWN,VK_ESCAPE,1,0,0)==0,"ordinary Escape cancellation must be requested");
  check(lifecycle()==before&&nativeMenuLoop&&nativeSystemMenu==actualMenu,"EndMenu alone must not assert a native exit");
  check(ownerProc(owner,WM_EXITMENULOOP,0,0,0,0)==delegatedResult,"real native exit must retain subclass dispatch");
  check(!nativeMenuLoop&&nativeSystemMenu==nullptr&&menuEpoch==12&&nativeMenuExitCount==8&&menuEndedAt==1000,
   "only actual WM_EXITMENULOOP may end the exact lifetime");
  check(endCalls==1&&nativeOrdinaryEscapeCancelCount==1&&nativeOrdinaryAltCancelCount==2
   &&nativeAltCancelCount==4&&nativeMenuCancelCount==3&&serial==6&&delivered==6&&completed==6,
   "ordinary Escape must not impersonate capture or either Alt cancellation");
 }else check(false,"unknown ordinary menu key scenario");
}
`);
      cp.execFileSync('g++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-Wno-misleading-indentation', source, '-o', binary],
        { stdio: 'pipe', timeout: 30000 });
      for (const scenario of ['success', 'guards', 'other-input', 'failure', 'actual-exit-message',
        'escape-success', 'escape-guards', 'escape-submenus', 'escape-other-input', 'escape-failure', 'escape-actual-exit']) {
        await t.test(scenario, () => cp.execFileSync(binary, [scenario], { stdio: 'pipe', timeout: 5000 }));
      }
    } finally {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });
