'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const {EventEmitter}=require('node:events');
const {createWindowsCapturePriority}=require('./mouse-windows-capture-priority.cjs');

test('compiled production filter distinguishes footer, staggered chord, Alt cancellation and paired releases',{skip:process.platform==='win32'},()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-win-capture-'));
 try{
  const source=path.join(directory,'policy.cc'),binary=path.join(directory,'policy');
  // Compile the actual Win32 message switch as well as the actual policy. A
  // Views HWND uses CS_DBLCLKS: the second down is DBLCLK, not another DOWN.
  const nativeSource=fs.readFileSync(path.join(__dirname,'mouse-native/capture-priority-windows.cc'),'utf8');
  const mapper=nativeSource.match(/switch\(message->message\)\{[\s\S]*?\n \}/)?.[0];
  assert.ok(mapper,'actual removed-message mapper is present');
  fs.writeFileSync(source,`
#include "capture-priority-windows-policy.h"
#include <cassert>
#include <initializer_list>
#include <limits>
using namespace mouse_windows_capture;
// WinUser message values; no Windows runtime is simulated by this boundary.
enum : unsigned {
 WM_MOUSEMOVE=0x0200,WM_LBUTTONDOWN=0x0201,WM_LBUTTONUP=0x0202,WM_LBUTTONDBLCLK=0x0203,
 WM_RBUTTONDOWN=0x0204,WM_RBUTTONUP=0x0205,WM_MBUTTONDOWN=0x0207,WM_MBUTTONUP=0x0208,
 WM_MOUSEWHEEL=0x020A,WM_XBUTTONDOWN=0x020B,WM_XBUTTONUP=0x020C,WM_MOUSEHWHEEL=0x020E,
 WM_NCLBUTTONDOWN=0x00A1,WM_NCLBUTTONUP=0x00A2,WM_NCLBUTTONDBLCLK=0x00A3,
 WM_KEYDOWN=0x0100,WM_KEYUP=0x0101,WM_SYSKEYDOWN=0x0104,WM_SYSKEYUP=0x0105,WM_HOTKEY=0x0312,
 MK_LBUTTON=0x0001,MOD_ALT=0x0001,MOD_CONTROL=0x0002,MOD_SHIFT=0x0004,MOD_WIN=0x0008
};
unsigned HIWORD(unsigned value){return(value>>16)&0xffff;}
unsigned LOWORD(unsigned value){return value&0xffff;}
Event mapMessage(unsigned type,const Held& held){
 struct Message{unsigned message,wParam=0,lParam=0;};
 const Message packet{type};const auto* message=&packet;Event input;
 ${mapper}
 return input;
}
int main(){
 const Rect r{650,750,36,36,1200,800};const Scope own{true,true,true,true,true,1200,800};
 const Event down{Kind::leftDown,0,0,false,660,760},up{Kind::leftUp};
 Held h;assert(decide(down,own,r,h).action==Action::button);h.pending=true;
 assert(decide({Kind::leftDrag},Scope{},r,h).action==Action::consume);
 assert(decide(up,Scope{},r,h).action==Action::consume);assert(!h.button);
 assert(decide(up,own,r,h).action==Action::pass);
 Scope busy=own;busy.ready=false;
 assert(decide(down,busy,r,h).action==Action::consume);assert(h.button&&h.pending);
 assert(decide(up,busy,r,h).action==Action::consume);assert(!h.button);
 for(unsigned n=0;n<7;n++){
  Scope s=own;Event e=down;Rect bad=r;h={};
  if(n==0)s.active=false;if(n==1)s.menu=false;if(n==2)s.ready=false;if(n==3)s.buttonUncovered=false;
  if(n==4)e.modifiers=control;if(n==5)s.width=1100;if(n==6)bad.x=std::numeric_limits<double>::quiet_NaN();
  assert(decide(e,s,bad,h).action==Action::pass);assert(!h.button);
 }
 const Event ctrl{Kind::keyDown,keyControl,control},altDown{Kind::keyDown,keyAlt,control|alt};
 const Event sDown{Kind::keyDown,keyS,control|alt},sUp{Kind::keyUp,keyS,control|alt};
 const Event altUp{Kind::keyUp,keyAlt,control},hotkey{Kind::hotkey,keyS,control|alt};
 // Both real modifier orders must keep the source menu through S.
 for(bool altFirst:{false,true}){
  h={};if(!altFirst)assert(decide(ctrl,own,r,h).action==Action::pass);
  Event a=altDown;if(altFirst)a.modifiers=alt;
  assert(decide(a,own,r,h).action==Action::deferAlt);assert(h.altDeferred);
  assert(decide({},Scope{},r,h).action==Action::pass);assert(h.altDeferred);
  a.repeat=true;assert(decide(a,own,r,h).action==Action::consume);
  if(altFirst)assert(decide(ctrl,own,r,h).action==Action::pass);
  assert(decide(sDown,own,r,h).action==Action::shortcut);assert(h.altConsumed&&!h.altDeferred);h.pending=true;
  assert(decide(hotkey,own,r,h).action==Action::consume);
  assert(decide(sDown,own,r,h).action==Action::consume);
  assert(decide(altUp,Scope{},r,h).action==Action::consume);
  assert(decide(sUp,Scope{},r,h).action==Action::consume);
  assert(!h.key&&!h.altConsumed);
  assert(decide(altDown,busy,r,h).action==Action::deferAlt);
  assert(decide(sDown,busy,r,h).action==Action::consume);assert(h.key&&h.pending&&!h.altDeferred);
  assert(decide(sUp,busy,r,h).action==Action::consume);assert(decide(altUp,busy,r,h).action==Action::consume);
 }
 // WM_HOTKEY can be posted ahead of the queued modifier/S messages.
 h={};assert(decide(hotkey,own,r,h).action==Action::shortcut);h.pending=true;
 assert(decide(altDown,own,r,h).action==Action::consume);assert(decide(sDown,own,r,h).action==Action::consume);
 assert(decide(sUp,own,r,h).action==Action::consume);assert(decide(altUp,own,r,h).action==Action::consume);
 // An ordinary Alt, another key, mouse press, or Ctrl release is not lost.
 for(const Event e:{altUp,Event{Kind::keyDown,0x58,alt},Event{Kind::pointerAction},Event{Kind::keyUp,keyControl,alt}}){
  h={};assert(decide(altDown,own,r,h).action==Action::deferAlt);
  const auto result=decide(e,own,r,h);assert(result.action==Action::pass&&result.replayAlt);assert(!h.altDeferred);
  assert(!decide(e,own,r,h).replayAlt);
 }
 for(unsigned n=0;n<4;n++){
  h={};assert(decide(altDown,own,r,h).action==Action::deferAlt);Scope changed=own;
  if(n==0)changed.active=false;if(n==1)changed.menu=false;if(n==2)changed.ready=false;if(n==3)changed.shortcutEnabled=false;
  auto result=decide(altUp,changed,r,h);assert(result.action==Action::pass&&result.replayAlt);
 }
 Scope disabled=own;disabled.shortcutEnabled=false;
 for(const Event e:{altDown,sDown,hotkey}){h={};assert(decide(e,disabled,r,h).action==Action::pass);assert(!h.key&&!h.altDeferred);}
 for(unsigned modifiers:{control,alt,control|alt|shift,control|alt|meta}){h={};Event e=sDown;e.modifiers=modifiers;assert(decide(e,own,r,h).action==Action::pass);}
 h={};Event shiftedAlt=altDown;shiftedAlt.modifiers|=shift;assert(decide(shiftedAlt,own,r,h).action==Action::pass);
 // Down was consumed, focus left, then the release occurred in another app.
 // Returning to Mouse must not consume a later ordinary S/Alt/mouse-up.
 h={true,true,true,true,true};loseOwnership(h);assert(h.pending&&!h.button&&!h.key&&!h.altDeferred&&!h.altConsumed);
 for(const Event e:{Event{Kind::keyDown,keyS},Event{Kind::keyUp,keyS},altDown,altUp,up})assert(decide(e,disabled,r,h).action==Action::pass);
 h.pending=false;assert(decide(down,own,r,h).action==Action::button);
 // A real quick second click must coalesce while the original frame is pending.
 // Its matching release stays owned, and no second capture is requested.
 for(unsigned n=0;n<2;n++){
  const unsigned first=n?WM_NCLBUTTONDOWN:WM_LBUTTONDOWN;
  const unsigned release=n?WM_NCLBUTTONUP:WM_LBUTTONUP;
  const unsigned second=n?WM_NCLBUTTONDBLCLK:WM_LBUTTONDBLCLK;
  h={};auto event=[&](unsigned type){Event e=mapMessage(type,h);e.x=660;e.y=760;return e;};
  assert(decide(event(first),own,r,h).action==Action::button);h.pending=true;
  assert(decide(event(release),own,r,h).action==Action::consume);assert(!h.button);
  const Event doubled=event(second);assert(doubled.kind==Kind::leftDown);
  assert(decide(doubled,busy,r,h).action==Action::consume);assert(h.button&&h.pending);
  assert(decide(event(release),busy,r,h).action==Action::consume);assert(!h.button&&h.pending);
  for(unsigned refused=0;refused<5;refused++){
   h={};Scope s=own;Event e=event(second);
   if(refused==0)s.active=false;if(refused==1)s.menu=false;if(refused==2)s.buttonUncovered=false;
   if(refused==3)e.modifiers=control;if(refused==4)e.x=600;
   assert(decide(e,s,r,h).action==Action::pass);assert(!h.button&&!h.pending);
  }
 }
}
`);
  cp.execFileSync('g++',['-std=c++17','-Wall','-Wextra','-Werror','-Wno-misleading-indentation','-I',path.join(__dirname,'mouse-native'),source,'-o',binary],{stdio:'pipe',timeout:30000});
  cp.execFileSync(binary,[],{stdio:'pipe',timeout:5000});
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});

function fixture(){
 const calls=[],active=new Set();let accepted=true;
 const window={getNativeWindowHandle:()=>Buffer.from('owned-HWND')},other={getNativeWindowHandle:()=>Buffer.from('other-HWND')};
 class Menu extends EventEmitter{
  popup(options,...rest){calls.push(['popup',this,options,rest]);this.options=options;this.emit('menu-will-show');return 'native-popup-result';}
  closePopup(owner){calls.push(['closePopup',this,owner]);this.emit('menu-will-close');this.options.callback?.call(this,'closed');}
 }
 const original=Menu.prototype.popup;
 const native={
  capturePriorityInstall:(owner,callback)=>{calls.push(['install',owner,callback]);},
  capturePriorityMenu:(id,open)=>{calls.push(['menu',id,open]);if(open)active.add(id);else active.delete(id);},
  capturePriorityState:()=>({owned:true,menuCount:active.size}),
  capturePriorityFinish:(serial,captured)=>{calls.push(['finish',serial,captured]);return{owned:true,completionAccepted:accepted};},
  capturePriorityConfigure:(...args)=>{calls.push(['configure',...args]);},capturePriorityBusy:value=>calls.push(['busy',value]),
  capturePriorityDispose:()=>{calls.push(['dispose']);active.clear();}
 };
 const adapter=createWindowsCapturePriority({native,Menu,window});
 return{calls,active,window,other,Menu,original,native,adapter,accept:value=>accepted=value};
}
test('only explicit own-window popups are observed; public return/callback receiver and arguments are preserved',()=>{
 const f=fixture();let observed;
 try{
  f.adapter.capturePriorityInstall(()=>{});const menu=new f.Menu();
  assert.equal(menu.popup({window:f.window,x:9,callback:function(...args){observed={receiver:this,args};}},'extra'),'native-popup-result');
  assert.equal(f.active.size,1);assert.equal(f.calls.find(v=>v[0]==='popup')[2].x,9);
  new f.Menu().popup({window:f.other});new f.Menu().popup({});assert.equal(f.active.size,1);
  menu.closePopup(f.window);assert.equal(f.active.size,0);assert.deepEqual(observed,{receiver:menu,args:['closed']});
 }finally{f.adapter.capturePriorityDispose();}
 assert.equal(f.Menu.prototype.popup,f.original);
});
test('failed and stale captures keep the open menu; accepted OS-frame completion closes that same popup once',()=>{
 const f=fixture();
 try{
  f.adapter.capturePriorityInstall(()=>{});const menu=new f.Menu();menu.popup({window:f.window});
  f.adapter.capturePriorityFinish(7,false);assert.equal(f.active.size,1);
  f.accept(false);f.adapter.capturePriorityFinish(6,true);assert.equal(f.active.size,1);
  assert.equal(f.calls.filter(v=>v[0]==='closePopup').length,0);
  f.accept(true);f.adapter.capturePriorityFinish(7,true);assert.equal(f.active.size,0);
  const close=f.calls.findIndex(v=>v[0]==='closePopup'),finish=f.calls.findIndex(v=>v[0]==='finish'&&v[1]===7&&v[2]===true);
  assert.ok(close>finish);assert.equal(f.calls[close][1],menu);assert.equal(f.calls[close][2],f.window);
  f.adapter.capturePriorityFinish(7,true);assert.equal(f.calls.filter(v=>v[0]==='closePopup').length,1);
 }finally{f.adapter.capturePriorityDispose();}
});
test('a stale original popup callback cannot end a newer menu instance',()=>{
 const f=fixture();
 try{
  f.adapter.capturePriorityInstall(()=>{});const menu=new f.Menu();menu.popup({window:f.window});const previous=menu.options.callback;
  menu.popup({window:f.window});assert.equal(f.active.size,1);const current=[...f.active];
  previous();assert.deepEqual([...f.active],current);assert.equal(menu.listenerCount('menu-will-close'),1);
  menu.closePopup(f.window);assert.equal(f.active.size,0);
 }finally{f.adapter.capturePriorityDispose();}
});
test('cleanup preserves another installed wrapper and unrelated menu listeners',()=>{
 const f=fixture();f.adapter.capturePriorityInstall(()=>{});const menu=new f.Menu(),listener=()=>{};
 menu.on('menu-will-close',listener);menu.popup({window:f.window});const own=f.Menu.prototype.popup;
 const next=function(...args){return Reflect.apply(own,this,args);};f.Menu.prototype.popup=next;
 f.adapter.capturePriorityDispose();assert.equal(f.Menu.prototype.popup,next);assert.equal(menu.listenerCount('menu-will-show'),0);
 assert.deepEqual(menu.listeners('menu-will-close'),[listener]);assert.equal(f.active.size,0);
 const count=f.calls.filter(v=>v[0]==='menu').length;
 menu.popup({window:f.window});assert.equal(f.calls.filter(v=>v[0]==='menu').length,count);
});
test('disposing and reinstalling behind a newer wrapper keeps each original chain and observes the menu once',()=>{
 const f=fixture();f.adapter.capturePriorityInstall(()=>{});const old=f.Menu.prototype.popup;
 const external=function(...args){return Reflect.apply(old,this,args);};f.Menu.prototype.popup=external;
 f.adapter.capturePriorityDispose();assert.equal(f.Menu.prototype.popup,external);
 try{
  f.adapter.capturePriorityInstall(()=>{});const menu=new f.Menu();
  assert.equal(menu.popup({window:f.window}),'native-popup-result');assert.equal(f.active.size,1);
  assert.equal(f.calls.filter(v=>v[0]==='popup').length,1);
  assert.equal(f.calls.filter(v=>v[0]==='menu'&&v[2]===true).length,1);
  menu.closePopup(f.window);assert.equal(f.active.size,0);
 }finally{f.adapter.capturePriorityDispose();}
 assert.equal(f.Menu.prototype.popup,external);
});
test('actual Windows addon refuses malformed and foreign HWNDs before installing any hook',{skip:process.platform!=='win32'},()=>{
 const native=require('./mouse-platform.node');
 for(const handle of [undefined,null,1,{},Buffer.alloc(0),Buffer.alloc(4),Buffer.alloc(8)])assert.throws(()=>native.capturePriorityInstall(handle,()=>{}));
 const foreign=Buffer.alloc(8);foreign.writeBigUInt64LE(1n);assert.throws(()=>native.capturePriorityInstall(foreign,()=>{}));
 assert.equal(native.capturePriorityState().installed,false);
});
