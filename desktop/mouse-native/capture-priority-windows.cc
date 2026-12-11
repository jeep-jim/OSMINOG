// Preserve explicit screenshot input before Chromium Views receives it.
// WH_GETMESSAGE is installed ONLY on this process's current Mouse UI thread.
// No global/low-level hooks, foreign HWNDs, input injection or privilege changes.
// https://learn.microsoft.com/en-us/windows/win32/winmsg/getmsgproc
#include <node_api.h>
#include <windows.h>
#include <commctrl.h>
#include <cstdint>
#include <cstring>
#include <memory>
#include <set>
#include <array>
#include "capture-priority-windows-policy.h"

namespace {
using namespace mouse_windows_capture;
HWND owner=nullptr;
DWORD uiThread=0;
HHOOK queueHook=nullptr,menuHook=nullptr;
napi_threadsafe_function delivery=nullptr;
Rect region;
Held held;
std::set<uint64_t> menus;
MSG savedAlt{};
bool savedAltValid=false,installed=false,shortcutEnabled=false,captureBusy=false,cleanupRegistered=false;
uint64_t serial=0,pendingSerial=0,delivered=0,completed=0,altDeferredCount=0,altReplayedCount=0,menuEpoch=0,savedAltEpoch=0;
bool nativeMenuLoop=false,savedAltNative=false,lastNativeCancelRequested=false;
HMENU nativeSystemMenu=nullptr;
uint64_t pendingMenuEpoch=0,nativeMenuEnterCount=0,nativeMenuExitCount=0,nativeMenuCancelCount=0,nativeAltCancelCount=0,deliveryFailureCount=0;
double queuedAt=0,deliveredAt=0,completedAt=0,menuBeganAt=0,menuEndedAt=0;
unsigned lastTrigger=0,lastInputBoundary=0;
bool lastCaptured=false,lastSystemMenu=false;
struct Request {uint64_t serial,epoch;unsigned trigger;double at,x,y;HWND target;bool nativeMenu,fromMenuHook;};
constexpr UINT_PTR captureSubclass=0x4d435052;
void clear(void*);

napi_value fail(napi_env env,const char* message){napi_throw_error(env,nullptr,message);return nullptr;}
void number(napi_env env,napi_value out,const char* key,double value){napi_value v;napi_create_double(env,value,&v);napi_set_named_property(env,out,key,v);}
void boolean(napi_env env,napi_value out,const char* key,bool value){napi_value v;napi_get_boolean(env,value,&v);napi_set_named_property(env,out,key,v);}
void string(napi_env env,napi_value out,const char* key,const char* value){napi_value v;napi_create_string_utf8(env,value,NAPI_AUTO_LENGTH,&v);napi_set_named_property(env,out,key,v);}
double now(){FILETIME time{};GetSystemTimeAsFileTime(&time);ULARGE_INTEGER value{};value.LowPart=time.dwLowDateTime;value.HighPart=time.dwHighDateTime;return double(value.QuadPart/10000ULL-11644473600000ULL);}
bool ownThreadWindow(HWND window){
 DWORD pid=0;
 return window&&IsWindow(window)&&GetWindowThreadProcessId(window,&pid)==uiThread&&pid==GetCurrentProcessId();
}
bool related(HWND window){
 if(!ownThreadWindow(window)||!owner)return false;
 HWND root=GetAncestor(window,GA_ROOT);
 if(root==owner)return true;
 // A Views popup is a separate top-level HWND owned by its Mouse parent.
 for(unsigned n=0;root&&n<16;n++,root=GetWindow(root,GW_OWNER))if(root==owner)return true;
 return false;
}
bool systemMenuTracked(){return nativeMenuLoop&&nativeSystemMenu;}
bool systemMenuLive(){
 GUITHREADINFO info{sizeof(info)};
 // User32's own menu loop is separate from Views MenuRunner. An exact
 // WM_INITMENU handle and the current thread's actual menu owner are both
 // required; a similarly named popup HWND is never sufficient.
 return systemMenuTracked()&&GetCurrentThreadId()==uiThread&&ownThreadWindow(owner)
  &&GetSystemMenu(owner,FALSE)==nativeSystemMenu&&GetGUIThreadInfo(uiThread,&info)
  &&(info.flags&GUI_INMENUMODE)&&info.hwndMenuOwner==owner&&related(info.hwndActive);
}
bool systemInputWindow(HWND window){
 if(related(window))return true;
 if(!ownThreadWindow(window)||!systemMenuLive())return false;
 // User32's menu HWND need not use the Views GW_OWNER chain. Admit it only
 // when the public popup descriptor exposes this exact own system HMENU.
 const HWND root=GetAncestor(window,GA_ROOT);MENUBARINFO info{sizeof(info)};
 return ownThreadWindow(root)&&GetMenuBarInfo(root,OBJID_CLIENT,0,&info)&&info.hMenu==nativeSystemMenu;
}
bool hasMenu(){return !menus.empty()||systemMenuTracked();}
bool owned(){
 return installed&&GetCurrentThreadId()==uiThread&&ownThreadWindow(owner)&&IsWindowVisible(owner)&&IsWindowEnabled(owner)&&!IsIconic(owner)
  &&related(GetForegroundWindow())&&related(GetActiveWindow())
  &&(systemMenuTracked()?systemMenuLive():(!menus.empty()?related(GetCapture()):true));
}
unsigned modifiers(){
 return((GetKeyState(VK_CONTROL)&0x8000)?control:0)|((GetKeyState(VK_MENU)&0x8000)?alt:0)
  |((GetKeyState(VK_SHIFT)&0x8000)?shift:0)|(((GetKeyState(VK_LWIN)|GetKeyState(VK_RWIN))&0x8000)?meta:0);
}
// Diagnostic branch only. A bounded passive trace of the existing own-thread
// hooks. It records shortcut key identities only while our system menu is
// tracked and our process still owns the foreground. It changes no decision.
struct ProbeTraceEntry {
 uint64_t sequence=0,epoch=0;double at=0;const char* stage="";
 int hookCode=0,hookArg=0,action=-1;unsigned message=0,key=0,mods=0;
 uintptr_t target=0;bool nullTarget=false,targetOwn=false,targetRelated=false,targetSystem=false;
 bool live=false,ownerOkay=false,repeat=false,ready=false,enabled=false,busy=false,deliveryReady=false;
 bool scoped=false,messageOwned=false,active=false,menu=false,pending=false,altDeferred=false,altConsumed=false,replay=false,queueSkipped=false;
 int inputKind=-1,inputModifiers=-1;
};
std::array<ProbeTraceEntry,64> probeTrace{};uint64_t probeTraceCount=0;
void recordProbeTrace(const char* stage,int code,int argument,const MSG* message,int action=-1,bool replay=false,bool queueSkipped=false,const Scope* scope=nullptr,const Event* input=nullptr,bool messageOwned=false){
 if(!message||!installed||GetCurrentThreadId()!=uiThread||!systemMenuTracked()||!ownThreadWindow(owner)||!related(GetForegroundWindow()))return;
 if(message->message!=WM_KEYDOWN&&message->message!=WM_SYSKEYDOWN&&message->message!=WM_KEYUP&&message->message!=WM_SYSKEYUP&&message->message!=WM_HOTKEY)return;
 unsigned key=message->message==WM_HOTKEY?HIWORD(message->lParam):unsigned(message->wParam);
 if(key==VK_LMENU||key==VK_RMENU)key=keyAlt;
 if(key==VK_LCONTROL||key==VK_RCONTROL)key=keyControl;
 if(key!=keyAlt&&key!=keyControl&&key!=keyS&&key!=VK_ESCAPE)return;
 ProbeTraceEntry row;row.sequence=probeTraceCount++;row.at=now();row.epoch=menuEpoch;row.stage=stage;
 row.hookCode=code;row.hookArg=argument;row.message=message->message;row.key=key;row.mods=modifiers();
 row.nullTarget=!message->hwnd;row.targetOwn=ownThreadWindow(message->hwnd);
 // Foreign window handles and text never enter this diagnostic ledger.
 row.target=row.targetOwn?reinterpret_cast<uintptr_t>(message->hwnd):0;
 row.targetRelated=related(message->hwnd);row.targetSystem=systemInputWindow(message->hwnd);
 row.live=systemMenuLive();row.ownerOkay=owned();
 row.repeat=(message->message==WM_KEYDOWN||message->message==WM_SYSKEYDOWN)&&(message->lParam&(1LL<<30));
 row.ready=delivery&&!captureBusy;row.deliveryReady=delivery!=nullptr;row.enabled=shortcutEnabled;row.busy=captureBusy;
 row.scoped=scope!=nullptr;row.messageOwned=messageOwned;
 if(scope){row.active=scope->active;row.menu=scope->menu;row.ready=scope->ready;}
 if(input){row.inputKind=int(input->kind);row.inputModifiers=int(input->modifiers);}
 row.pending=held.pending;row.altDeferred=held.altDeferred;row.altConsumed=held.altConsumed;
 row.action=action;row.replay=replay;row.queueSkipped=queueSkipped;probeTrace[row.sequence%probeTrace.size()]=row;
}
napi_value captureProbeTrace(napi_env env,napi_callback_info){
 if(installed&&GetCurrentThreadId()!=uiThread)return fail(env,"Diagnostic trace belongs to the Mouse UI thread");
 napi_value result,events;napi_create_object(env,&result);napi_create_array(env,&events);
 boolean(env,result,"diagnosticOnly",true);number(env,result,"limit",64);number(env,result,"total",double(probeTraceCount));
 const uint64_t begin=probeTraceCount>probeTrace.size()?probeTraceCount-probeTrace.size():0;
 for(uint64_t index=begin;index<probeTraceCount;index++){
  const auto& row=probeTrace[index%probeTrace.size()];napi_value value;napi_create_object(env,&value);
  number(env,value,"sequence",double(row.sequence));number(env,value,"at",row.at);number(env,value,"menuEpoch",double(row.epoch));string(env,value,"stage",row.stage);
  number(env,value,"hookCode",row.hookCode);number(env,value,"hookArg",row.hookArg);number(env,value,"message",row.message);number(env,value,"key",row.key);number(env,value,"modifiers",row.mods);
  number(env,value,"ownTargetHwnd",double(row.target));boolean(env,value,"targetNull",row.nullTarget);boolean(env,value,"targetOwnThread",row.targetOwn);
  boolean(env,value,"targetRelated",row.targetRelated);boolean(env,value,"targetSystemInput",row.targetSystem);
  boolean(env,value,"systemMenuLive",row.live);boolean(env,value,"owned",row.ownerOkay);boolean(env,value,"repeat",row.repeat);
  boolean(env,value,"ready",row.ready);boolean(env,value,"deliveryReady",row.deliveryReady);boolean(env,value,"shortcutEnabled",row.enabled);boolean(env,value,"busy",row.busy);
  boolean(env,value,"scopeObserved",row.scoped);boolean(env,value,"messageOwned",row.messageOwned);boolean(env,value,"scopeActive",row.active);boolean(env,value,"scopeMenu",row.menu);
  number(env,value,"inputKind",row.inputKind);number(env,value,"inputModifiers",row.inputModifiers);
  boolean(env,value,"pending",row.pending);boolean(env,value,"altDeferred",row.altDeferred);boolean(env,value,"altConsumed",row.altConsumed);
  number(env,value,"action",row.action);boolean(env,value,"replayAlt",row.replay);boolean(env,value,"skippedNativeLoop",row.queueSkipped);
  napi_set_element(env,events,uint32_t(index-begin),value);
 }
 napi_set_named_property(env,result,"events",events);return result;
}
void discardAlt(){savedAltValid=false;savedAlt={};savedAltEpoch=0;savedAltNative=false;held.altDeferred=false;}
void loseInputOwnership(){discardAlt();loseOwnership(held);}
void replayAlt(){
 const MSG message=savedAlt;const bool native=savedAltNative;
 const bool okay=savedAltValid&&savedAltEpoch==menuEpoch&&owned()&&hasMenu()&&(native?systemInputWindow(message.hwnd):related(message.hwnd));
 discardAlt();
 if(!okay)return;
 if(native){
  // User32 interprets the Alt key inside TrackPopupMenu, before DispatchMessage.
  // Dispatching that old key directly would not replay its menu-loop action.
  // Resolve an unmatched held Alt by ending only this still-current own system
  // menu on release/other input. No saved MSG is posted into a future menu.
  if(systemMenuLive()){nativeAltCancelCount++;SendMessageW(owner,WM_CANCELMODE,0,0);}
  return;
 }
 // The unchanged one modifier message returns to its original HWND once,
 // before the nonmatching input that resolved it. No PostMessage reordering.
 altReplayedCount++;TranslateMessage(&message);DispatchMessageW(&message);
}
void neutralize(MSG* message){message->message=WM_NULL;message->wParam=0;message->lParam=0;}

void callJS(napi_env env,napi_value callback,void*,void* raw){
 std::unique_ptr<Request> request(static_cast<Request*>(raw));
 if(!env||!callback||!request||!installed||!held.pending||request->serial!=pendingSerial)return;
 delivered=request->serial;deliveredAt=now();napi_value value,undefined,result;napi_create_object(env,&value);
 number(env,value,"serial",request->serial);number(env,value,"at",request->at);number(env,value,"x",request->x);number(env,value,"y",request->y);
 number(env,value,"windowNumber",double(reinterpret_cast<uintptr_t>(request->target)));number(env,value,"pid",GetCurrentProcessId());number(env,value,"threadId",uiThread);
 string(env,value,"trigger",request->trigger==1?"button":"shortcut");string(env,value,"source",request->fromMenuHook?"User32-WH_MSGFILTER":"User32-WH_GETMESSAGE");
 number(env,value,"menuEpoch",double(request->epoch));boolean(env,value,"systemMenu",request->nativeMenu);
 boolean(env,value,"tracking",hasMenu()&&request->epoch==menuEpoch);boolean(env,value,"owned",owned());
 napi_get_undefined(env,&undefined);
 if(napi_call_function(env,undefined,callback,1,&value,&result)!=napi_ok){held.pending=false;pendingSerial=0;pendingMenuEpoch=0;}
}

bool processInput(MSG* message,bool nativeMenu,bool fromMenuHook){
 if(!message||!installed||GetCurrentThreadId()!=uiThread)return false;
 if(!hasMenu()&&!held.button&&!held.key&&!held.altConsumed&&!held.altDeferred)return false;
 Event input;input.modifiers=modifiers();
 switch(message->message){
  case WM_LBUTTONDOWN:case WM_NCLBUTTONDOWN:
  case WM_LBUTTONDBLCLK:case WM_NCLBUTTONDBLCLK:input.kind=Kind::leftDown;break;
  case WM_LBUTTONUP:case WM_NCLBUTTONUP:input.kind=Kind::leftUp;break;
  case WM_MOUSEMOVE:if(held.button&&(message->wParam&MK_LBUTTON))input.kind=Kind::leftDrag;break;
  case WM_RBUTTONDOWN:case WM_RBUTTONUP:case WM_MBUTTONDOWN:case WM_MBUTTONUP:
  case WM_XBUTTONDOWN:case WM_XBUTTONUP:case WM_MOUSEWHEEL:case WM_MOUSEHWHEEL:input.kind=Kind::pointerAction;break;
  case WM_KEYDOWN:case WM_SYSKEYDOWN:input.kind=Kind::keyDown;break;
  case WM_KEYUP:case WM_SYSKEYUP:input.kind=Kind::keyUp;break;
  case WM_HOTKEY:
   input.kind=Kind::hotkey;input.key=HIWORD(message->lParam);
   input.modifiers=((LOWORD(message->lParam)&MOD_CONTROL)?control:0)|((LOWORD(message->lParam)&MOD_ALT)?alt:0)
    |((LOWORD(message->lParam)&MOD_SHIFT)?shift:0)|((LOWORD(message->lParam)&MOD_WIN)?meta:0);break;
  default:break;
 }
 // Paint, timers and Chromium task messages cannot resolve a held modifier.
 if(input.kind==Kind::other)return false;
 if(input.kind==Kind::keyDown||input.kind==Kind::keyUp){
  input.key=unsigned(message->wParam);input.repeat=input.kind==Kind::keyDown&&(message->lParam&(1LL<<30));
  // Only modifier/S identities are retained; no characters or text are read.
  if(input.key==VK_LMENU||input.key==VK_RMENU)input.key=keyAlt;
  if(input.key==VK_LCONTROL||input.key==VK_RCONTROL)input.key=keyControl;
 }
 const bool messageOwned=input.kind==Kind::hotkey?(!message->hwnd||ownThreadWindow(message->hwnd))
  :nativeMenu?systemInputWindow(message->hwnd):related(message->hwnd);
 RECT client{};const UINT dpi=owner?GetDpiForWindow(owner):0;const double scale=dpi?double(dpi)/96.0:0;
 POINT point=message->pt;
 const bool dimensions=scale>0&&GetClientRect(owner,&client)&&ScreenToClient(owner,&point);
 if(dimensions){input.x=point.x/scale;input.y=point.y/scale;}
 Scope scope;scope.active=messageOwned&&owned();scope.menu=hasMenu();scope.ready=delivery&&!captureBusy;
 scope.shortcutEnabled=shortcutEnabled;scope.width=dimensions?(client.right-client.left)/scale:0;scope.height=dimensions?(client.bottom-client.top)/scale:0;
 const HWND hit=WindowFromPoint(message->pt);
 // Ignore popup coverage: the actual visible hit must be the main client (or
 // its child), not a menu/editor/dialog owned by that same top-level HWND.
 scope.buttonUncovered=scope.active&&input.kind==Kind::leftDown&&ownThreadWindow(hit)&&GetAncestor(hit,GA_ROOT)==owner;
 recordProbeTrace(fromMenuHook?"policy-menu-before":"policy-queue-before",0,0,message,-1,false,false,&scope,&input,messageOwned);
 const Decision decision=decide(input,scope,region,held);
 recordProbeTrace(fromMenuHook?"policy-menu-after":"policy-queue-after",0,0,message,int(decision.action),decision.replayAlt,false,&scope,&input,messageOwned);
 if(decision.replayAlt)replayAlt();
 if(decision.action==Action::pass)return false;
 if(decision.action==Action::consume){if(savedAltValid&&!held.altDeferred)discardAlt();neutralize(message);return true;}
 if(decision.action==Action::deferAlt){savedAlt=*message;savedAltValid=true;savedAltEpoch=menuEpoch;savedAltNative=nativeMenu;altDeferredCount++;neutralize(message);return true;}
 const auto requestSerial=++serial;const double at=now();const unsigned trigger=decision.action==Action::button?1u:2u;
 auto* value=new Request{requestSerial,menuEpoch,trigger,at,input.x,input.y,owner,nativeMenu,fromMenuHook};
 if(napi_call_threadsafe_function(delivery,value,napi_tsfn_nonblocking)!=napi_ok){
  // This remains an explicit screenshot press even if delivery is closing.
  // Keep the source menu and balance this gesture's release; do not leave a
  // pending capture or turn the failed press into an outside-menu dismissal.
  delete value;deliveryFailureCount++;discardAlt();neutralize(message);return true;
 }
 held.pending=true;pendingSerial=requestSerial;pendingMenuEpoch=menuEpoch;queuedAt=at;lastTrigger=trigger;
 lastInputBoundary=fromMenuHook?2:1;lastSystemMenu=nativeMenu;
 if(trigger==2)discardAlt();
 neutralize(message);return true;
}
LRESULT CALLBACK filter(int code,WPARAM removed,LPARAM pointer){
 if(pointer&&code==HC_ACTION)recordProbeTrace("queue-before-chain",code,int(removed),reinterpret_cast<MSG*>(pointer));
 const LRESULT next=CallNextHookEx(queueHook,code,removed,pointer);
 if(code!=HC_ACTION||removed!=PM_REMOVE||!pointer||!installed||GetCurrentThreadId()!=uiThread)return next;
 // Electron may remove a key through its nested pump while User32's own menu
 // is still live. That message is not guaranteed to reach WH_MSGFILTER.
 // Process removed keyboard messages here with the same exact menu/owner
 // checks. Neutralized messages cannot trigger a second menu-hook action.
 // Pointer input stays at TrackPopupMenu's boundary so its source menu is
 // retained through the footer's original OS-frame acquisition.
 auto* message=reinterpret_cast<MSG*>(pointer);
 const bool nativeLoopLive=systemMenuLive();
 const bool keyboard=message->message==WM_KEYDOWN||message->message==WM_SYSKEYDOWN
  ||message->message==WM_KEYUP||message->message==WM_SYSKEYUP||message->message==WM_HOTKEY;
 recordProbeTrace("queue-after-chain",code,int(removed),message,-1,false,nativeLoopLive&&!keyboard);
 if(nativeLoopLive&&!keyboard)return next;
 processInput(message,nativeLoopLive,false);
 return next;
}
LRESULT CALLBACK filterMenu(int code,WPARAM wparam,LPARAM pointer){
 if(pointer&&code>=0)recordProbeTrace("menu-hook-entry",code,int(wparam),reinterpret_cast<MSG*>(pointer));
 if(code!=MSGF_MENU||!pointer||!installed||GetCurrentThreadId()!=uiThread||!systemMenuLive())return CallNextHookEx(menuHook,code,wparam,pointer);
 const bool consumed=processInput(reinterpret_cast<MSG*>(pointer),true,true);
 // Other own-thread hooks still receive the neutralized message; no target
 // menu receives the explicit screenshot press that we processed.
 const LRESULT next=CallNextHookEx(menuHook,code,wparam,pointer);
 return consumed?1:next;
}

napi_value state(napi_env env,bool accepted=false){
 napi_value value;napi_create_object(env,&value);boolean(env,value,"installed",installed);boolean(env,value,"owned",owned());boolean(env,value,"pending",held.pending);
 boolean(env,value,"shortcutEnabled",shortcutEnabled);boolean(env,value,"screenAlreadyAllowed",true);boolean(env,value,"buttonRegion",valid(region));boolean(env,value,"completionAccepted",accepted);
 boolean(env,value,"altDeferred",held.altDeferred);boolean(env,value,"altConsumed",held.altConsumed);boolean(env,value,"lastCaptured",lastCaptured);
 boolean(env,value,"systemMenu",systemMenuTracked());boolean(env,value,"systemMenuLive",systemMenuLive());boolean(env,value,"lastNativeCancelRequested",lastNativeCancelRequested);
 GUITHREADINFO info{sizeof(info)};const bool gui=installed&&GetCurrentThreadId()==uiThread&&GetGUIThreadInfo(uiThread,&info);
 number(env,value,"nativeMenuOwner",gui?double(reinterpret_cast<uintptr_t>(info.hwndMenuOwner)):0);number(env,value,"nativeMenuFlags",gui?info.flags:0);
 number(env,value,"nativeMenuEnterCount",double(nativeMenuEnterCount));number(env,value,"nativeMenuExitCount",double(nativeMenuExitCount));
 number(env,value,"nativeMenuCancelCount",double(nativeMenuCancelCount));number(env,value,"nativeAltCancelCount",double(nativeAltCancelCount));
 number(env,value,"deliveryFailureCount",double(deliveryFailureCount));
 number(env,value,"pendingMenuEpoch",double(pendingMenuEpoch));boolean(env,value,"lastSystemMenu",lastSystemMenu);
 string(env,value,"lastInputBoundary",lastInputBoundary==2?"User32-WH_MSGFILTER":lastInputBoundary==1?"User32-WH_GETMESSAGE":"none");
 // Bounded shortcut-modifier state also lets the isolated native verifier
 // acknowledge actual queue processing before it posts the next key phase.
 boolean(env,value,"escapeDown",(GetKeyState(VK_ESCAPE)&0x8000)!=0);
 boolean(env,value,"controlDown",(GetKeyState(VK_CONTROL)&0x8000)!=0);boolean(env,value,"altDown",(GetKeyState(VK_MENU)&0x8000)!=0);boolean(env,value,"sDown",(GetKeyState('S')&0x8000)!=0);boolean(env,value,"spaceDown",(GetKeyState(VK_SPACE)&0x8000)!=0);
 number(env,value,"menuCount",double(menus.size())+(systemMenuTracked()?1:0));number(env,value,"windowNumber",double(reinterpret_cast<uintptr_t>(owner)));number(env,value,"captureWindow",double(reinterpret_cast<uintptr_t>(GetCapture())));
 number(env,value,"pid",GetCurrentProcessId());number(env,value,"threadId",uiThread);number(env,value,"currentThreadId",GetCurrentThreadId());number(env,value,"serial",double(serial));number(env,value,"pendingSerial",double(pendingSerial));
 number(env,value,"delivered",double(delivered));number(env,value,"completed",double(completed));number(env,value,"queuedAt",queuedAt);number(env,value,"deliveredAt",deliveredAt);number(env,value,"completedAt",completedAt);
 number(env,value,"menuBeganAt",menuBeganAt);number(env,value,"menuEndedAt",menuEndedAt);number(env,value,"menuEpoch",double(menuEpoch));number(env,value,"lastTrigger",lastTrigger);number(env,value,"altDeferredCount",double(altDeferredCount));number(env,value,"altReplayedCount",double(altReplayedCount));
 string(env,value,"source","User32-WH_GETMESSAGE");return value;
}
napi_value status(napi_env env,napi_callback_info){if(installed&&GetCurrentThreadId()!=uiThread)return fail(env,"Screenshot priority belongs to the Mouse UI thread");return state(env);}
// Evidence milestones use the same wall clock as native queue/delivery/finish.
// Keep this scalar separate from stable ownership snapshots.
napi_value clockSample(napi_env env,napi_callback_info){if(installed&&GetCurrentThreadId()!=uiThread)return fail(env,"Screenshot clock belongs to the Mouse UI thread");napi_value value;napi_create_double(env,now(),&value);return value;}
void nativeMenuEnded(){
 if(!nativeMenuLoop)return;
 nativeMenuLoop=false;nativeSystemMenu=nullptr;menuEpoch++;discardAlt();menuEndedAt=now();
}
LRESULT CALLBACK ownerProc(HWND window,UINT message,WPARAM wparam,LPARAM lparam,UINT_PTR,DWORD_PTR){
 if(message==WM_NCDESTROY)clear(nullptr);
 else if(message==WM_ENTERMENULOOP&&installed&&window==owner&&GetCurrentThreadId()==uiThread){
  // The main HWND's native system menu is recognized only when User32 also
  // supplies its exact GetSystemMenu handle below. Other modal loops pass.
  nativeMenuLoop=true;nativeSystemMenu=nullptr;menuEpoch++;discardAlt();nativeMenuEnterCount++;menuBeganAt=std::fmax(now(),menuBeganAt+0.001);
 }else if((message==WM_INITMENU||message==WM_INITMENUPOPUP)&&nativeMenuLoop&&window==owner&&GetCurrentThreadId()==uiThread){
  const HMENU candidate=reinterpret_cast<HMENU>(wparam);
  if(candidate&&candidate==GetSystemMenu(owner,FALSE))nativeSystemMenu=candidate;
 }else if(message==WM_EXITMENULOOP&&window==owner&&GetCurrentThreadId()==uiThread){nativeMenuExitCount++;nativeMenuEnded();}
 else if(message==WM_ACTIVATEAPP&&!wparam){loseInputOwnership();nativeMenuEnded();}
 else if(message==WM_KILLFOCUS&&!related(reinterpret_cast<HWND>(wparam))){
  // A same-thread editor may still receive the consumed source gesture's
  // release; a foreign/unknown focus target cannot retain that pair.
  if(ownThreadWindow(reinterpret_cast<HWND>(wparam)))discardAlt();else loseInputOwnership();
 }
 return DefSubclassProc(window,message,wparam,lparam);
}
void clear(void*){
 installed=false;
 if(owner&&IsWindow(owner))RemoveWindowSubclass(owner,ownerProc,captureSubclass);
 if(queueHook){UnhookWindowsHookEx(queueHook);queueHook=nullptr;}
 if(menuHook){UnhookWindowsHookEx(menuHook);menuHook=nullptr;}
 if(delivery){auto current=delivery;delivery=nullptr;napi_release_threadsafe_function(current,napi_tsfn_abort);}
 owner=nullptr;uiThread=0;captureBusy=false;shortcutEnabled=false;region={};held={};menus.clear();discardAlt();pendingSerial=0;pendingMenuEpoch=0;
 nativeMenuLoop=false;nativeSystemMenu=nullptr;
}
napi_value install(napi_env env,napi_callback_info info){
 size_t count=2,length=0;napi_value args[2];void* bytes=nullptr;bool buffer=false;napi_valuetype type;
 if(napi_get_cb_info(env,info,&count,args,nullptr,nullptr)!=napi_ok||count!=2||napi_is_buffer(env,args[0],&buffer)!=napi_ok||!buffer||napi_get_buffer_info(env,args[0],&bytes,&length)!=napi_ok||length!=sizeof(HWND)||napi_typeof(env,args[1],&type)!=napi_ok||type!=napi_function)return fail(env,"An exact Mouse HWND and screenshot callback are required");
 if(installed)return fail(env,"Mouse screenshot priority already installed");
 HWND window=nullptr;std::memcpy(&window,bytes,sizeof(window));DWORD pid=0;const DWORD thread=GetWindowThreadProcessId(window,&pid);
 if(!window||!IsWindow(window)||!thread||thread!=GetCurrentThreadId()||pid!=GetCurrentProcessId()||GetAncestor(window,GA_ROOT)!=window)return fail(env,"Screenshot priority requires this process's current top-level UI window");
 napi_value name;napi_create_string_utf8(env,"MouseWindowsCapturePriority",NAPI_AUTO_LENGTH,&name);
 if(napi_create_threadsafe_function(env,args[1],nullptr,name,1,1,nullptr,nullptr,nullptr,callJS,&delivery)!=napi_ok)return fail(env,"Mouse screenshot callback is unavailable");
 napi_unref_threadsafe_function(env,delivery);owner=window;uiThread=thread;
 // A nonzero, verified own thread ID is mandatory. Never fall back to zero.
 queueHook=SetWindowsHookExW(WH_GETMESSAGE,filter,nullptr,uiThread);
 if(!queueHook){clear(nullptr);return fail(env,"Mouse UI-thread screenshot filter is unavailable");}
 menuHook=SetWindowsHookExW(WH_MSGFILTER,filterMenu,nullptr,uiThread);
 if(!menuHook){clear(nullptr);return fail(env,"Mouse UI-thread system-menu filter is unavailable");}
 if(!SetWindowSubclass(owner,ownerProc,captureSubclass,0)){clear(nullptr);return fail(env,"Mouse screenshot window lifetime is unavailable");}
 probeTrace={};probeTraceCount=0;installed=true;
 if(!cleanupRegistered){napi_add_env_cleanup_hook(env,clear,nullptr);cleanupRegistered=true;}
 return state(env);
}
napi_value configure(napi_env env,napi_callback_info info){
 size_t count=2;napi_value args[2];bool enabled=false;
 if(napi_get_cb_info(env,info,&count,args,nullptr,nullptr)!=napi_ok||count!=2||(installed&&GetCurrentThreadId()!=uiThread)||napi_get_value_bool(env,args[1],&enabled)!=napi_ok)return fail(env,"Invalid screenshot priority configuration");
 if(!installed)return state(env);
 if(!enabled&&held.altDeferred)replayAlt();shortcutEnabled=enabled;
 Rect next;const char* keys[]={"x","y","width","height","viewportWidth","viewportHeight"};double* target[]={&next.x,&next.y,&next.width,&next.height,&next.viewportWidth,&next.viewportHeight};bool okay=true;
 for(unsigned i=0;i<6;i++){napi_value value;if(napi_get_named_property(env,args[0],keys[i],&value)!=napi_ok||napi_get_value_double(env,value,target[i])!=napi_ok){okay=false;break;}}
 region=okay&&valid(next)?next:Rect{};return state(env);
}
napi_value menu(napi_env env,napi_callback_info info){
 size_t count=2;napi_value args[2];double id=0;bool open=false;
 if(napi_get_cb_info(env,info,&count,args,nullptr,nullptr)!=napi_ok||count!=2||(installed&&GetCurrentThreadId()!=uiThread)||napi_get_value_double(env,args[0],&id)!=napi_ok||!std::isfinite(id)||id<1||id>9007199254740991.0||std::floor(id)!=id||napi_get_value_bool(env,args[1],&open)!=napi_ok)return fail(env,"Invalid owned screenshot menu lifecycle");
 // A final Electron menu-close can arrive after the owned HWND's native
 // WM_NCDESTROY cleanup. It must not mutate or resurrect the disposed filter.
 if(!installed)return state(env);
 if(open){if(menus.insert(uint64_t(id)).second){menuEpoch++;discardAlt();menuBeganAt=std::fmax(now(),menuBeganAt+0.001);}}
 else if(menus.erase(uint64_t(id))){menuEpoch++;discardAlt();menuEndedAt=now();}
 return state(env);
}
napi_value finish(napi_env env,napi_callback_info info){
 size_t count=2;napi_value args[2];double id=0;bool captured=false;
 if(napi_get_cb_info(env,info,&count,args,nullptr,nullptr)!=napi_ok||count!=2||(installed&&GetCurrentThreadId()!=uiThread)||napi_get_value_double(env,args[0],&id)!=napi_ok||!std::isfinite(id)||id<0||id>9007199254740991.0||std::floor(id)!=id||napi_get_value_bool(env,args[1],&captured)!=napi_ok)return fail(env,"Invalid screenshot completion");
 if(!installed)return state(env);
 bool accepted=false,cancelNative=false;lastNativeCancelRequested=false;
 if(held.pending&&uint64_t(id)==pendingSerial){
  cancelNative=captured&&pendingMenuEpoch==menuEpoch&&owned()&&systemMenuLive();
  completed=pendingSerial;completedAt=now();lastCaptured=captured;held.pending=false;pendingSerial=0;pendingMenuEpoch=0;accepted=true;
 }else if(id==0&&captured&&!held.pending&&owned()){
  // Shared GlobalCapture validates the same native owner/menuBeganAt before
  // this frame completion, including a directly delivered global shortcut.
  cancelNative=systemMenuLive();completedAt=now();lastCaptured=true;accepted=true;
 }
 if(cancelNative){
  // This is completion after actual OS pixel acquisition, never input-down.
  // The verified own owner handles its own modal menu; no foreign HWND or
  // replacement generation can receive this cancellation.
  lastNativeCancelRequested=true;nativeMenuCancelCount++;SendMessageW(owner,WM_CANCELMODE,0,0);
 }
 // The JavaScript adapter closes only the same tracked Electron popup, and
 // only after this accepted completion reports that its OS frame exists.
 return state(env,accepted);
}
napi_value busy(napi_env env,napi_callback_info info){
 size_t count=1;napi_value args[1];bool value=false;
 if(napi_get_cb_info(env,info,&count,args,nullptr,nullptr)!=napi_ok||count!=1||(installed&&GetCurrentThreadId()!=uiThread)||napi_get_value_bool(env,args[0],&value)!=napi_ok)return fail(env,"Invalid screenshot activity");
 if(!installed)return state(env);
 captureBusy=value;return state(env);
}
napi_value dispose(napi_env env,napi_callback_info){if(installed&&GetCurrentThreadId()!=uiThread)return fail(env,"Screenshot priority belongs to the Mouse UI thread");if(held.altDeferred)replayAlt();clear(nullptr);return state(env);}
}

void installMouseCapturePriority(napi_env env,napi_value exports){
 napi_property_descriptor methods[]={
  {"capturePriorityInstall",0,install,0,0,0,napi_default,0},{"capturePriorityConfigure",0,configure,0,0,0,napi_default,0},
  {"capturePriorityMenu",0,menu,0,0,0,napi_default,0},{"capturePriorityState",0,status,0,0,0,napi_default,0},{"capturePriorityClock",0,clockSample,0,0,0,napi_default,0},
  {"capturePriorityTrace",0,captureProbeTrace,0,0,0,napi_default,0},
  {"capturePriorityFinish",0,finish,0,0,0,napi_default,0},{"capturePriorityBusy",0,busy,0,0,0,napi_default,0},{"capturePriorityDispose",0,dispose,0,0,0,napi_default,0}
 };
 napi_define_properties(env,exports,sizeof(methods)/sizeof(methods[0]),methods);
}

