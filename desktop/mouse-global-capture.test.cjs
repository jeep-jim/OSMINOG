'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {GlobalCapture,SHORTCUT,WINDOWS_SHORTCUT}=require('./mouse-global-capture.cjs');
function fixture({granted='denied',available=true,platform='darwin',installNative=true}={}){
 const app=new EventEmitter(),win=new EventEmitter(),handlers=new Map(),registered=new Map(),events=[],saved={},electronCalls=[],nativeRegistrationCalls=[];
 Object.assign(win,{isDestroyed:()=>false,webContents:{getZoomFactor:()=>1,send:(...args)=>events.push(['state',...args])}});
 const electron={ipcMain:{handle:(name,fn)=>handlers.set(name,fn)},globalShortcut:{register:(name,fn)=>{electronCalls.push(['register',name]);if(!available)return false;registered.set(name,fn);return true;},unregister:name=>{electronCalls.push(['unregister',name]);registered.delete(name);}},systemPreferences:{getMediaAccessStatus:()=>granted},screen:{getCursorScreenPoint:()=>({x:50,y:20}),getDisplayNearestPoint:()=>({id:2,size:{width:100,height:100},workArea:{x:0,y:0,width:100,height:100}})},desktopCapturer:{getSources:async()=>{events.push(['capture']);return[];}},dialog:{showMessageBox:async()=>{events.push(['permission']);return{response:0};}},shell:{openExternal:async()=>events.push(['settings'])}};
 const service=new GlobalCapture({electron,app,mainWindow:win,store:{get:async()=>saved,set:async v=>Object.assign(saved,v)},trusted:e=>{if(!e?.trusted)throw Error('Untrusted');},entryDirectory:'/app',test:true,platform});
 let callback,lease={shortcutRegistered:false,shortcutSuspended:false,shortcutAvailable:false,shortcutRegistrationStatus:0};
 const native={capturePriorityInstall:fn=>{callback=fn;},capturePriorityConfigure:()=>{},capturePriorityBusy:()=>{},capturePriorityFinish:()=>{},capturePriorityState:()=>lease,
  capturePriorityShortcut:enabled=>{nativeRegistrationCalls.push(enabled);lease={shortcutRegistered:enabled&&available,shortcutSuspended:false,shortcutAvailable:enabled&&available,shortcutRegistrationStatus:enabled&&!available?-1:0};if(lease.shortcutRegistered)registered.set(SHORTCUT,()=>callback({kind:'global-shortcut'}));else registered.delete(SHORTCUT);return lease;},
  capturePriorityDispose:()=>registered.delete(SHORTCUT)};
 if(installNative)service.installNativePriority(native);
 return{service,app,handlers,registered,events,saved,native,electronCalls,nativeRegistrationCalls,callback:value=>callback(value),setLease:value=>{lease=value;}};
}
test('global Ctrl+A registers without capturing at startup and is released on quit',async()=>{
 const f=fixture();await f.service.init();assert.equal(f.registered.has(SHORTCUT),true);assert.equal(f.service.registered,true);assert.equal(f.events.some(x=>x[0]==='capture'),false);f.app.emit('will-quit');assert.equal(f.registered.size,0);
});
test('Mac startup acquires only the native lease after adapter installation and cannot reinstall after disposal',async()=>{
 const f=fixture({installNative:false});await f.service.init();assert.equal(f.registered.size,0);assert.deepEqual(f.electronCalls,[]);
 f.service.installNativePriority(f.native);assert.equal(f.service.registered,true);assert.equal(f.registered.has(SHORTCUT),true);assert.deepEqual(f.electronCalls,[]);assert.deepEqual(f.nativeRegistrationCalls,[true]);
 f.service.dispose();assert.equal(f.registered.size,0);assert.deepEqual(f.electronCalls,[]);
 f.service.installNativePriority({capturePriorityInstall:()=>assert.fail('Disposed service must not install a fresh adapter')});assert.equal(f.service.nativePriority,null);
});
test('Mac global hotkey keeps ordinary editor focus and busy behavior, while stale callbacks cannot act',async()=>{
 const f=fixture();await f.service.init();const actions=[];
 f.service.editor={isDestroyed:()=>false,show:()=>actions.push('show'),focus:()=>actions.push('focus'),destroy:()=>actions.push('destroy')};
 f.setLease({shortcutRegistered:true,shortcutSuspended:false,shortcutAvailable:true,shortcutRegistrationStatus:0,owned:false,menuCount:0});
 f.callback({kind:'global-shortcut'});assert.deepEqual(actions,['show','focus']);assert.equal(f.service.requests,1);
 f.service.editor=null;f.service.busy=true;f.callback({kind:'global-shortcut'});assert.equal(f.service.requests,2);assert.equal(f.service.captureCount,0);
 f.service.enabled=false;f.callback({kind:'global-shortcut'});assert.equal(f.service.requests,2);
 f.service.dispose();f.service.enabled=true;f.callback({kind:'global-shortcut'});f.callback({kind:'shortcut-state'});assert.equal(f.service.requests,2);assert.equal(f.registered.size,0);
});
test('menu notifications read the current lease, expose disable and restore errors, and preserve capture errors',async()=>{
 const f=fixture();await f.service.init();
 f.setLease({shortcutRegistered:false,shortcutSuspended:true,shortcutAvailable:true,shortcutRegistrationStatus:0});f.callback({kind:'shortcut-state'});
 assert.equal(f.service.state().registered,false);assert.equal(f.service.state().shortcutSuspended,true);assert.equal(f.service.state().error,'');
 f.setLease({shortcutRegistered:true,shortcutSuspended:false,shortcutAvailable:true,shortcutRegistrationStatus:0});f.callback({kind:'shortcut-state',staleTracking:true});
 assert.equal(f.service.registered,true);assert.equal(f.service.shortcutSuspended,false);
 f.setLease({shortcutRegistered:false,shortcutSuspended:false,shortcutAvailable:false,shortcutRegistrationStatus:-9878});f.callback({kind:'shortcut-state'});assert.match(f.service.lastError,/занято/);
 f.service.enabled=false;f.setLease({shortcutRegistered:true,shortcutSuspended:false,shortcutAvailable:false,shortcutRegistrationStatus:-50});f.callback({kind:'shortcut-state'});
 assert.equal(f.service.registered,true);assert.match(f.service.lastError,/отключить/);
 f.service.lastError='Actual screen acquisition failed';f.setLease({shortcutRegistered:false,shortcutSuspended:false,shortcutAvailable:false,shortcutRegistrationStatus:0});f.callback({kind:'shortcut-state'});
 assert.equal(f.service.lastError,'Actual screen acquisition failed');f.service.dispose();
});
test('Windows retains its existing Electron global shortcut registration and cleanup',async()=>{
 const f=fixture({platform:'win32'});await f.service.init();assert.equal(f.registered.has(WINDOWS_SHORTCUT),true);assert.equal(f.registered.has(SHORTCUT),false);assert.deepEqual(f.nativeRegistrationCalls,[]);
 f.app.emit('will-quit');assert.equal(f.registered.size,0);assert.deepEqual(f.electronCalls,[['register',WINDOWS_SHORTCUT],['unregister',WINDOWS_SHORTCUT]]);
});
test('screen permission denied is explicit and never bypassed',async()=>{
 const f=fixture();await f.service.init();await f.service.request();assert.ok(f.events.some(x=>x[0]==='permission'));assert.equal(f.events.some(x=>x[0]==='capture'),false);assert.equal(f.service.editor,null);assert.match(f.service.state().error,/разрешите/i);
});
test('capture happens before showing editor, concurrent presses are coalesced, close clears frame',async()=>{
 const f=fixture();await f.service.init();const order=[];let finish;
 f.service.acquire=async()=>{order.push('capture');await new Promise(r=>finish=r);return{base:'test'};};
 f.service.openEditor=async()=>{order.push('show');};
 const first=f.service.request();await f.service.request();assert.deepEqual(order,['capture']);finish();await first;assert.deepEqual(order,['capture','show']);f.service.dispose();assert.equal(f.service.pending,null);
});
test('shortcut collision is visible and disabling is persisted; untrusted calls cannot capture',async()=>{
 const f=fixture({available:false});await f.service.init();assert.equal(f.service.registered,false);assert.match(f.service.state().error,/занято/);
 const command=f.handlers.get('mouse:global-capture-admin');await assert.rejects(()=>command({},'request'),/Untrusted/);
 await command({trusted:true},'enable',{enabled:false});assert.equal(f.saved.quadroGlobalCapture.enabled,false);assert.equal(f.service.enabled,false);await assert.rejects(()=>command({trusted:true},'enable',{enabled:'true'}),/Invalid/);
});
test('capture suspension begins before acquisition and ends once on cancellation or failure',async()=>{
 for(const fails of [false,true]){
  const f=fixture({granted:'granted'});await f.service.init();let finish;const sessions=()=>f.events.filter(event=>event[0]==='state'&&event[1]==='mouse:capture-session').map(event=>event[2]);
  f.service.acquire=async()=>{assert.deepEqual(sessions(),[{id:1,active:true}]);await new Promise(resolve=>finish=resolve);if(fails)throw Error('frame unavailable');return null;};
  const request=f.service.request();await f.service.request();assert.equal(f.service.sessionSerial,1);finish();await request;assert.deepEqual(sessions(),[{id:1,active:true},{id:1,active:false}]);assert.equal(f.service.activeSession,0);f.service.dispose();assert.equal(sessions().length,2);
 }
});
test('a stale editor close cannot release the current capture suspension',()=>{
 const f=fixture();f.service.captureSession(true,7);f.service.captureSession(true,8);f.service.captureSession(false,7);assert.equal(f.service.activeSession,8);f.service.captureSession(false,8);assert.equal(f.service.activeSession,0);
 assert.deepEqual(f.events.filter(event=>event[1]==='mouse:capture-session').map(event=>event[2]),[{id:7,active:true},{id:8,active:true},{id:8,active:false}]);
});

test('Control+A never falls through to sharing UI, explicit source choice still works',async()=>{
 const f=fixture();await f.service.init();const calls=[];
 f.service.nativeCapture={status:()=>({granted:false,pickerAvailable:true}),capture:async(id,choose)=>{calls.push(choose);return null}};
 await assert.rejects(f.service.acquire({id:2}),{code:'SCREEN_PERMISSION_DENIED'});
 assert.deepEqual(calls,[]);
 await f.service.acquire({id:2},true);assert.deepEqual(calls,[true]);
});
