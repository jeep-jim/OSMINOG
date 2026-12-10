'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {GlobalCapture,SHORTCUT,WINDOWS_SHORTCUT}=require('./mouse-global-capture.cjs');
const {createWindowsCapturePriority}=require('./mouse-windows-capture-priority.cjs');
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

// Exercise the production service and adapter together at their Electron/N-API
// boundaries. These state samples do not simulate the Windows input queue.
function windowsMenuFixture({available=true,occupied=null}={}){
 const f=fixture({platform:'win32',installNative:false}),win=f.service.main,electron=f.service.e;
 const hooks=new Map(),active=new Set(),trace=[],callbacks=[],configurations=[],hwnd=Buffer.alloc(8);hwnd.writeBigUInt64LE(328152n);
 const controls={available,keepRegistered:false,focused:true,destroyed:false,onRegister:null,onUnregister:null,onPopup:null,accepted:true};
 const state={installed:false,pid:process.pid,windowNumber:328152,threadId:1632,currentThreadId:1632,owned:true,systemMenu:false,systemMenuLive:false,screenAlreadyAllowed:true,menuBeganAt:1};
 Object.assign(win,{getNativeWindowHandle:()=>hwnd,isFocused:()=>controls.focused,isDestroyed:()=>controls.destroyed,
  isWindowMessageHooked:message=>hooks.has(message),hookWindowMessage:(message,callback)=>{assert.equal(hooks.has(message),false);hooks.set(message,callback);trace.push(['hook',message]);},
  unhookWindowMessage:message=>{assert.equal(controls.destroyed,false,'Destroyed BrowserWindow must not be unhooked');hooks.delete(message);trace.push(['unhook',message]);}});
 if(occupied!==null)hooks.set(occupied,()=>{});
 electron.globalShortcut={register:(name,callback)=>{trace.push(['register',name]);const okay=controls.available&&!f.registered.has(name);if(okay){f.registered.set(name,callback);callbacks.push(callback);}controls.onRegister?.();return okay;},
  unregister:name=>{trace.push(['unregister',name]);if(!controls.keepRegistered)f.registered.delete(name);controls.onUnregister?.();},isRegistered:name=>f.registered.has(name)};
 class Menu extends EventEmitter{
  popup(options){trace.push(['popup',this]);controls.onPopup?.();this.options=options;this.emit('menu-will-show');return 'actual-popup-return';}
  closePopup(){trace.push(['close',this]);this.emit('menu-will-close');this.options?.callback?.();}
 }
 const original=Menu.prototype.popup;
 const native={capturePriorityInstall:()=>{state.installed=true;},capturePriorityState:()=>({...state,menuCount:active.size+(state.systemMenu?1:0)}),
  capturePriorityMenu:(id,open)=>{if(open)active.add(id);else active.delete(id);},capturePriorityConfigure:(_region,enabled)=>{state.shortcutEnabled=enabled;configurations.push(enabled);},
  capturePriorityBusy:()=>{},capturePriorityClock:()=>1,capturePriorityFinish:(serial,captured)=>{trace.push(['finish',serial,captured]);return{...state,completionAccepted:controls.accepted};},
  capturePriorityDispose:()=>{state.installed=false;active.clear();}};
 const adapter=createWindowsCapturePriority({native,Menu,window:win,onMenuScope:active=>f.service.windowsMenuScopeChanged(active)});
 const message=(id,value=0)=>{const wparam=Buffer.alloc(8);wparam.writeUInt32LE(value);hooks.get(id)?.(wparam,Buffer.alloc(8));};
 return{...f,win,electron,Menu,original,native,adapter,hooks,active,trace,callbacks,configurations,controls,state,message,
  install:()=>f.service.installNativePriority(adapter),enable:enabled=>f.handlers.get('mouse:global-capture-admin')({trusted:true},'enable',{enabled})};
}
test('Windows own Views popup releases only its global lease before dispatch and restores after the last close',async()=>{
 const f=windowsMenuFixture();await f.service.init();f.install();f.configurations.length=0;
 f.registered.set('Control+Shift+X',()=>{});f.service.lastError='An unrelated capture error';
 f.controls.onPopup=()=>{assert.equal(f.registered.has(WINDOWS_SHORTCUT),false,'Global hotkey must be released before the own popup can receive S');assert.equal(f.service.state().registered,false);assert.equal(f.service.state().shortcutSuspended,true);assert.equal(f.state.shortcutEnabled,true);};
 try{
  const first=new f.Menu(),second=new f.Menu();assert.equal(first.popup({window:f.win}),'actual-popup-return');const old=first.options.callback;first.popup({window:f.win});old();assert.equal(f.service.shortcutSuspended,true);second.popup({window:f.win});
  first.closePopup();assert.equal(f.service.shortcutSuspended,true);assert.equal(f.registered.has(WINDOWS_SHORTCUT),false);
  second.closePopup();assert.equal(f.registered.has(WINDOWS_SHORTCUT),true);assert.equal(f.service.registered,true);assert.equal(f.service.shortcutSuspended,false);
  assert.equal(f.registered.has('Control+Shift+X'),true);assert.equal(f.service.lastError,'An unrelated capture error');assert.ok(f.configurations.length>0&&f.configurations.every(Boolean),'No transient native disable while replacing an available route');
  assert.deepEqual(f.trace.filter(row=>['register','unregister'].includes(row[0])),[['register',WINDOWS_SHORTCUT],['unregister',WINDOWS_SHORTCUT],['register',WINDOWS_SHORTCUT]]);
 }finally{f.service.dispose();}
});
test('Windows exact system-menu initialization suspends before live capture and restores on exit or lost ownership',async()=>{
 const f=windowsMenuFixture();await f.service.init();f.install();
 try{
  f.state.owned=false;f.state.systemMenu=false;f.message(0x0116);assert.equal(f.service.registered,true,'A foreign/untracked native menu cannot take the lease');
  f.state.systemMenu=true;f.controls.focused=false;f.message(0x0116);assert.equal(f.service.registered,true,'Exact identity alone does not establish current foreground ownership');
  f.controls.focused=true;for(const key of ['windowNumber','pid','currentThreadId']){const saved=f.state[key];f.state[key]=saved+1;f.message(0x0116);assert.equal(f.service.registered,true,'A mismatched native owner cannot take the lease');f.state[key]=saved;}
  f.message(0x0116);assert.equal(f.service.registered,false);assert.equal(f.service.shortcutSuspended,true);assert.equal(f.state.systemMenuLive,false);assert.equal(f.state.shortcutEnabled,true);
  f.state.systemMenu=false;f.message(0x0212);assert.equal(f.service.registered,true);assert.equal(f.service.shortcutSuspended,false);
  f.state.systemMenu=true;f.message(0x0117);assert.equal(f.service.shortcutSuspended,true);
  f.state.systemMenu=false;f.controls.focused=false;f.message(0x001c,0);assert.equal(f.service.registered,true);assert.equal(f.service.shortcutSuspended,false);
  f.controls.focused=true;f.message(0x001c,1);assert.equal(f.service.registered,true);
 }finally{f.service.dispose();}
});
test('Windows menu scope cannot promote an unavailable chord; explicit enable acquires a lease before suspension',async()=>{
 const f=windowsMenuFixture({available:false});await f.service.init();f.install();
 try{
  assert.equal(f.service.registered,false);assert.match(f.service.registrationError,/занято/);const menu=new f.Menu();menu.popup({window:f.win});
  assert.equal(f.service.shortcutSuspended,false);assert.equal(f.state.shortcutEnabled,false);assert.equal(f.trace.filter(row=>row[0]==='register').length,1);
  await f.enable(false);assert.equal(f.service.registrationError,'');assert.equal(f.service.lastError,'');
  f.service.lastError='The current capture failed';await f.enable(false);assert.equal(f.service.lastError,'The current capture failed');
  f.controls.available=true;await f.enable(true);assert.equal(f.service.registered,false);assert.equal(f.service.shortcutSuspended,true);assert.equal(f.state.shortcutEnabled,true);
  assert.deepEqual(f.trace.filter(row=>['register','unregister'].includes(row[0])).slice(-2),[['register',WINDOWS_SHORTCUT],['unregister',WINDOWS_SHORTCUT]]);
  menu.closePopup();assert.equal(f.service.registered,true);assert.equal(f.service.lastError,'The current capture failed');
 }finally{f.service.dispose();}
});
test('Windows failed disable unregister remains truthful and cannot leave native screenshot input enabled',async()=>{
 const f=windowsMenuFixture();await f.service.init();f.install();let requests=0;f.service.request=async()=>{requests++;};
 try{
  f.controls.keepRegistered=true;await f.enable(false);assert.equal(f.registered.has(WINDOWS_SHORTCUT),true);assert.equal(f.service.registered,true);assert.equal(f.service.shortcutSuspended,false);assert.match(f.service.registrationError,/отключить/);
  assert.equal(f.state.shortcutEnabled,false,'Disabled preference must block local input even if the OS lease could not be released');f.callbacks[0]();assert.equal(requests,0);
  f.controls.keepRegistered=false;await f.enable(false);assert.equal(f.service.registered,false);assert.equal(f.service.registrationError,'');assert.equal(f.state.shortcutEnabled,false);
 }finally{f.service.dispose();}
});
test('Windows restoration collision reports unavailable and does not invent a suspended local route',async()=>{
 const f=windowsMenuFixture();await f.service.init();f.install();
 try{
  const menu=new f.Menu();menu.popup({window:f.win});f.controls.available=false;menu.closePopup();
  assert.equal(f.service.registered,false);assert.equal(f.service.shortcutSuspended,false);assert.equal(f.state.shortcutEnabled,false);assert.match(f.service.registrationError,/занято/);
  const attempts=f.trace.filter(row=>row[0]==='register').length;menu.popup({window:f.win});assert.equal(f.service.shortcutSuspended,false);assert.equal(f.trace.filter(row=>row[0]==='register').length,attempts);menu.closePopup();
  f.controls.available=true;await f.enable(true);assert.equal(f.service.registered,true);assert.equal(f.service.registrationError,'');
 }finally{f.service.dispose();}
});
test('Windows failed acquisition and stale completion keep the actual own menu and its lease scope',async()=>{
 const f=windowsMenuFixture();await f.service.init();f.install();
 try{
  const menu=new f.Menu();menu.popup({window:f.win});f.service.acquire=async()=>{throw Error('Actual frame unavailable');};
  await f.service.request(false,{serial:7});assert.equal(f.active.size,1);assert.equal(f.service.registered,false);assert.equal(f.service.shortcutSuspended,true);assert.equal(f.service.lastError,'Actual frame unavailable');
  f.controls.accepted=false;f.adapter.capturePriorityFinish(6,true);assert.equal(f.active.size,1);assert.equal(f.service.shortcutSuspended,true);
  menu.closePopup();assert.equal(f.service.registered,true);assert.equal(f.service.lastError,'Actual frame unavailable');
 }finally{f.service.dispose();}
});
test('Windows old global callbacks cannot capture inside a menu, after reacquisition, or after disposal',async()=>{
 const f=windowsMenuFixture();await f.service.init();f.install();let requests=0;f.service.request=async()=>{requests++;};
 const before=f.callbacks[0];before();assert.equal(requests,1);const menu=new f.Menu();menu.popup({window:f.win});before();assert.equal(requests,1);
 menu.closePopup();const current=f.callbacks.at(-1);assert.notEqual(current,before);before();assert.equal(requests,1);current();assert.equal(requests,2);
 f.service.dispose();current();assert.equal(requests,2);assert.equal(f.registered.has(WINDOWS_SHORTCUT),false);assert.equal(f.hooks.size,0);
});
test('Windows synchronous close during suspension cannot dispatch the removed popup or strand its lease',async()=>{
 const f=windowsMenuFixture();await f.service.init();f.install();
 try{
  const menu=new f.Menu();f.controls.onUnregister=()=>{f.controls.onUnregister=null;menu.emit('menu-will-close');};menu.popup({window:f.win});
  assert.equal(f.trace.filter(row=>row[0]==='popup').length,0);assert.equal(f.service.registered,true);assert.equal(f.service.shortcutSuspended,false);assert.equal(f.active.size,0);
 }finally{f.service.dispose();}
});
test('Windows synchronous disposal during restore or adapter install cannot resurrect registration or an adapter',async()=>{
 const f=windowsMenuFixture();await f.service.init();f.install();const menu=new f.Menu();menu.popup({window:f.win});
 f.controls.onRegister=()=>{f.controls.onRegister=null;f.service.dispose();};menu.closePopup();
 assert.equal(f.service.nativePriority,null);assert.equal(f.service.registered,false);assert.equal(f.service.shortcutSuspended,false);assert.equal(f.registered.has(WINDOWS_SHORTCUT),false);assert.equal(f.hooks.size,0);
 const g=fixture({platform:'win32',installNative:false});await g.service.init();let configured=0;
 g.service.installNativePriority({capturePriorityInstall:()=>g.service.dispose(),capturePriorityConfigure:()=>configured++,capturePriorityBusy:()=>{},capturePriorityDispose:()=>{}});
 assert.equal(g.service.nativePriority,null,'An install result cannot reattach an adapter after service disposal');assert.equal(configured,0);
});
test('Windows scope bridge refuses occupied message slots and only removes its own hooks while the owner exists',async()=>{
 const f=windowsMenuFixture({occupied:0x0117});await f.service.init();const existing=f.hooks.get(0x0117);
 assert.throws(()=>f.install(),/slot is already in use/);assert.equal(f.hooks.size,1);assert.equal(f.hooks.get(0x0117),existing);assert.equal(f.Menu.prototype.popup,f.original);assert.equal(f.service.nativePriority,null);f.service.dispose();
 const g=windowsMenuFixture();await g.service.init();g.install();const stale=g.hooks.get(0x0116);const menu=new g.Menu();menu.popup({window:g.win});
 g.controls.destroyed=true;g.win.emit('closed');assert.equal(g.service.registered,false);assert.equal(g.service.shortcutSuspended,false);assert.equal(g.Menu.prototype.popup,g.original);assert.equal(g.trace.some(row=>row[0]==='unhook'),false);
 g.state.systemMenu=true;stale(Buffer.alloc(8));assert.equal(g.service.registered,false);assert.equal(g.registered.has(WINDOWS_SHORTCUT),false);
});
test('actual main keyboard callback honors the live Windows preference without blocking manual requests or changing other platforms',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const main=fs.readFileSync(path.join(__dirname,'mouse-main.cjs'),'utf8');
 const startup=main.split('\n').find(line=>line.trimStart().startsWith("require('./mouse-shell.cjs').install("));assert.ok(startup,'Actual main shell installation is present');
 const shellSource=fs.readFileSync(path.join(__dirname,'mouse-shell.cjs'),'utf8');
 for(const platform of ['win32','darwin','linux']){
  const f=fixture({platform,installNative:false});await f.service.init();const win=f.service.main,electron={...f.service.e,app:f.app};
  electron.globalShortcut.isRegistered=name=>f.registered.has(name);
  win.webContents=Object.assign(new EventEmitter(),win.webContents,{selectAll(){}});win.setWindowButtonVisibility=()=>{};
  const page=()=>({view:{webContents:new EventEmitter()}}),tab=page(),provider=page(),browser={tabs:new Map([['tab',tab]]),providers:new Map([['provider',provider]]),make:page};
  const module={exports:{}},dependencies={electron,'./mouse-emoji.cjs':{install(){}},'./mouse-mac-chrome.cjs':{install:()=>({state:()=>({})})}};
  vm.runInNewContext(shellSource,{module,exports:module.exports,process:{platform},Buffer,URL,require:id=>Object.hasOwn(dependencies,id)?dependencies[id]:require(id)},{filename:'mouse-shell.cjs'});
  const shell=module.exports;
  vm.runInNewContext(startup,{process:{platform},globalCapture:f.service,win,browser,ipcMain:electron.ipcMain,trusted:f.service.trusted,send(){},test:true,require:id=>{assert.equal(id,'./mouse-shell.cjs');return shell;}},{filename:'actual mouse-main shell installation'});
  const targets=[win.webContents,tab.view.webContents,provider.view.webContents,browser.make().view.webContents],calls=[],pending=[];
  const originalRequest=f.service.request.bind(f.service);f.service.request=(...args)=>{calls.push(args);const result=originalRequest(...args);pending.push(result);return result;};
  f.service.acquire=async()=>null;
  const input={type:'keyDown',control:true,meta:false,shift:false,alt:platform!=='darwin',key:platform==='darwin'?'a':'s',code:platform==='darwin'?'KeyA':'KeyS'};
  const press=async(wc,isAutoRepeat=false)=>{let prevented=0;wc.emit('before-input-event',{preventDefault(){prevented++;}},{...input,isAutoRepeat});await Promise.all(pending);assert.equal(prevented,1,'Existing shortcut event handling is preserved');};
  try{
   const command=f.handlers.get('mouse:global-capture-admin');await command({trusted:true},'enable',{enabled:false});
   for(const wc of targets)await press(wc);
   assert.equal(calls.length,platform==='win32'?0:targets.length,'Disabled Windows keyboard route must return before the actual request wrapper is called');
   assert.equal(f.service.requests,calls.length,'Production request accounting is not rewritten');
   const beforeManual=calls.length;await command({trusted:true},'request');await Promise.all(pending);await command({trusted:true},'choose');await Promise.all(pending);
   assert.equal(calls.length,beforeManual+2);assert.deepEqual(calls.at(-2),[]);assert.deepEqual(calls.at(-1),[true]);
   const beforeEnabled=calls.length;await command({trusted:true},'enable',{enabled:true});for(const wc of targets)await press(wc);assert.equal(calls.length,beforeEnabled+targets.length);
   await press(targets[0],true);assert.equal(calls.length,beforeEnabled+targets.length,'Autorepeat still cannot create another request');
  }finally{f.service.dispose();}
 }
});
