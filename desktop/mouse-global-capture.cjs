'use strict';
// The only automatic activity is an OS shortcut registration. A screen image is
// acquired once, only after a user shortcut/menu command, before showing UI.
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const SHORTCUT = 'Control+A';
const WINDOWS_SHORTCUT = 'Control+Alt+S';
const SETTINGS_URL = 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture';
class GlobalCapture {
 constructor({electron,app,mainWindow,store,trusted,entryDirectory,test=false,platform=process.platform}) {
  this.e=electron;this.app=app;this.main=mainWindow;this.store=store;this.trusted=trusted;
  this.platform=platform;this.isWindows=platform==='win32';this.isMac=platform==='darwin';this.shortcut=this.isMac?SHORTCUT:WINDOWS_SHORTCUT;
  this.nativeCapture=null;if(platform==='darwin'){try{this.nativeCapture=require('./mouse-screen-capture.node')}catch{}}
  this.dir=entryDirectory;this.test=test;this.enabled=true;this.registered=false;this.busy=false;
  this.editor=null;this.pending=null;this.lastError='';this.captureCount=0;this.requests=0;this.sessionSerial=0;this.activeSession=0;
  this.nativePriority=null;this.buttonRegion={};this.initialized=false;this.disposed=false;this.shortcutSuspended=false;this.registrationError='';
  this.windowsMenuScope=false;this.windowsShortcutUpdating=false;this.windowsShortcutDirty=false;this.windowsShortcutRetry=false;this.windowsShortcutGeneration=0;
  this.editorEntry=pathToFileURL(path.join(this.dir,'mouse/capture-global.html')).href;
 }
 async init() {
  const saved=await this.store.get('quadroGlobalCapture');this.enabled=saved.quadroGlobalCapture?.enabled!==false;
  this.initialized=true;this.register();
  this.onActivate=()=>this.publish();this.app.on('activate',this.onActivate);this.main.on('focus',this.onActivate);
  this.app.on('will-quit',()=>this.dispose());
  this.main.on('closed',()=>this.dispose());
  this.e.ipcMain.handle('mouse:global-capture-admin',async(event,action,args={})=>{
   this.trusted(event);
   if(action==='state')return this.state();
   if(action==='enable'){
    if(typeof args.enabled!=='boolean')throw Error('Invalid screenshot preference');
    this.enabled=args.enabled;this.register();await this.store.set({quadroGlobalCapture:{enabled:this.enabled}});return this.state();
   }
   if(action==='request'){void this.request();return this.state();}
   if(action==='choose'){void this.request(true);return this.state();}
   if(action==='refresh'){this.lastError='';return this.state();}
   if(action==='button-region'){this.configureNativePriority(args);return true;}
   if(action==='permission'){if(this.isMac)await this.e.shell.openExternal(SETTINGS_URL);return this.state();}
   throw Error('Unsupported global screenshot command');
  });
  this.e.ipcMain.handle('mouse:global-capture-editor',async(event,action,args={})=>{
   if(!this.editor||!require('./trust.cjs').trustedFrame(event,this.editor,this.editorEntry))throw Error('Untrusted capture editor');
   if(action==='initial'){
    if(!this.pending)throw Error('Снимок уже открыт или закрыт');const image=this.pending;this.pending=null;return image;
   }
   if(action==='close'){this.editor.close();return true;}
   if(action==='copy'||action==='save')return require('./mouse-shell.cjs').exportPNG(action,args,this.editor);
   throw Error('Unsupported screenshot editor command');
  });
  return this;
 }
 nativeStatus(){try{return this.nativeCapture?.status()||{};}catch{return{};}}
 installNativePriority(native){
  if(this.disposed||!(this.isMac||this.isWindows)||this.nativePriority)return;
  const adapter=native||(this.isWindows?require('./mouse-windows-capture-priority.cjs').createWindowsCapturePriority({native:require('./mouse-platform.node'),Menu:this.e.Menu,window:this.main,onMenuScope:active=>this.windowsMenuScopeChanged(active)}):require('./mouse-native-menu.node'));
  if(this.isWindows)this.nativePriority=adapter;
  try{adapter.capturePriorityInstall(value=>{
   if(this.disposed||this.nativePriority!==adapter)return;
   if(this.isMac&&value?.kind==='shortcut-state'){this.applyNativeShortcutState(adapter.capturePriorityState());this.publish();return;}
   if(this.isMac&&value?.kind==='global-shortcut'){if(this.enabled)void this.request();return;}
   if(!value||!Number.isSafeInteger(value.serial)||value.serial<1)return;
   if(!value.owned||!value.tracking||this.busy||this.editor&&!this.editor.isDestroyed()){adapter.capturePriorityFinish(value.serial,false);return;}
   void this.request(false,value);
  });}catch(error){if(this.isWindows&&this.nativePriority===adapter)this.nativePriority=null;throw error;}
  if(this.isWindows&&(this.disposed||this.nativePriority!==adapter))return;
  this.nativePriority=adapter;this.configureNativePriority(this.buttonRegion);this.configureNativeBusy();if(this.isMac&&this.initialized)this.register();
 }
 applyNativeShortcutState(value){
  this.registered=value?.shortcutRegistered===true;this.shortcutSuspended=value?.shortcutSuspended===true;
  const error=!this.enabled&&value?.shortcutRegistrationStatus?'Не удалось отключить Control+A. Повторите переключение сочетания в настройках.':this.enabled&&value?.shortcutAvailable!==true?'Control+A занято другим приложением или недоступно. Освободите сочетание либо используйте пункт «Скриншот экрана Mac» в меню «Файл».':'';
  if(error){this.registrationError=error;this.lastError=error;}
  else{if(this.lastError===this.registrationError)this.lastError='';this.registrationError='';}
 }
 configureNativePriority(value={}){
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid screenshot button region');
  const names=['x','y','width','height','viewportWidth','viewportHeight'],keys=Object.keys(value);
  if(keys.some(key=>!names.includes(key))||keys.length!==0&&(keys.length!==names.length||names.some(key=>!Number.isFinite(value[key]))))throw Error('Invalid screenshot button region');
  if(keys.length&&!(value.x>=0&&value.y>=0&&value.width>=4&&value.height>=4&&value.width<=160&&value.height<=160&&value.viewportWidth>=100&&value.viewportHeight>=100&&value.x+value.width<=value.viewportWidth+1&&value.y+value.height<=value.viewportHeight+1&&value.y>=value.viewportHeight-160))throw Error('Invalid screenshot button region');
  this.buttonRegion={...value};if(!this.nativePriority)return;
  const zoom=this.main.webContents.getZoomFactor();this.nativePriority.capturePriorityConfigure(Object.fromEntries(names.map(key=>[key,(value[key]||0)*zoom])),this.isWindows?this.enabled&&(this.registered||this.shortcutSuspended):this.registered||this.isMac&&this.shortcutSuspended);
 }
 finishNativePriority(serial,captured){if(this.nativePriority)this.nativePriority.capturePriorityFinish(serial,captured);}
 configureNativeBusy(){this.nativePriority?.capturePriorityBusy(this.busy||!!(this.editor&&!this.editor.isDestroyed()));}
 permission(){if(!this.isMac)return 'not-required';if(this.nativeStatus().granted)return 'granted';return this.e.systemPreferences.getMediaAccessStatus('screen');}
 state(){return{enabled:this.enabled,registered:this.registered,shortcutSuspended:this.shortcutSuspended,shortcut:this.shortcut,platform:this.platform,permission:this.permission(),error:this.lastError,runningOnly:true,pickerAvailable:!!this.nativeStatus().pickerAvailable,applicationPath:this.app.getPath?.('exe')||''};}
 publish(){if(!this.main.isDestroyed())this.main.webContents.send('mouse:global-capture-state',this.state());}
 windowsMenuScopeChanged(active){
  if(!this.isWindows||this.disposed||this.windowsMenuScope===(active===true))return;
  this.windowsMenuScope=active===true;this.reconcileWindowsShortcut(false);
 }
 reconcileWindowsShortcut(retry){
  if(!this.isWindows||this.disposed)return;
  this.windowsShortcutRetry=this.windowsShortcutRetry||retry;this.windowsShortcutDirty=true;if(this.windowsShortcutUpdating)return;
  this.windowsShortcutUpdating=true;let error=this.registrationError;
  const unavailable='Ctrl+Alt+S занято другим приложением или недоступно. Освободите сочетание либо нажмите «Снять экран сейчас» в настройках Mouse Browser.';
  const releaseError='Не удалось временно отключить Ctrl+Alt+S. Повторите переключение сочетания в настройках.';
  const acquire=()=>{
   const generation=++this.windowsShortcutGeneration;let okay=false;
   try{okay=this.e.globalShortcut.register(this.shortcut,()=>{if(!this.disposed&&this.enabled&&this.registered&&!this.windowsMenuScope&&!this.windowsShortcutUpdating&&generation===this.windowsShortcutGeneration)void this.request();})===true;}catch{}
   if(this.disposed){if(okay)try{this.e.globalShortcut.unregister(this.shortcut);}catch{}this.registered=false;this.shortcutSuspended=false;return;}
   this.registered=okay;error=okay?'':unavailable;
  };
  const release=()=>{
   try{this.e.globalShortcut.unregister(this.shortcut);const present=this.e.globalShortcut.isRegistered(this.shortcut);if(typeof present!=='boolean')throw Error('Shortcut registration state unavailable');this.registered=present;}
   catch{error=releaseError;return false;}
   if(this.registered){error=releaseError;return false;}
   this.windowsShortcutGeneration++;error='';return true;
  };
  try{
   while(this.windowsShortcutDirty&&!this.disposed){
    this.windowsShortcutDirty=false;const requested=this.windowsShortcutRetry;this.windowsShortcutRetry=false;
    if(!this.enabled){if(this.registered)release();else error='';this.shortcutSuspended=false;}
    else if(this.windowsMenuScope){
     // Scope notifications cannot turn a previously unavailable global chord
     // into a local one. Explicit enable/retry first establishes our own lease.
     if(!this.registered&&!this.shortcutSuspended&&requested)acquire();
     if(this.disposed)break;
     if(!this.enabled||!this.windowsMenuScope){this.windowsShortcutDirty=true;continue;}
     if(this.registered){const released=release();if(this.disposed)break;if(released)this.shortcutSuspended=true;}
    }else if(this.shortcutSuspended||!this.registered&&requested){acquire();this.shortcutSuspended=false;}
    else if(this.registered)error='';
   }
  }finally{
   this.windowsShortcutUpdating=false;
   if(!this.disposed){const previous=this.registrationError;this.registrationError=error;if(error)this.lastError=error;else if(this.lastError===previous)this.lastError='';this.configureNativePriority(this.buttonRegion);this.publish();}
  }
 }
 register(){
  if(this.disposed)return;
  if(this.isMac){
   // The native adapter owns the one Control+A lease. Until it is installed,
   // startup holds no competing Electron/Carbon registration.
   if(this.nativePriority){this.applyNativeShortcutState(this.nativePriority.capturePriorityShortcut(this.enabled));this.configureNativePriority(this.buttonRegion);}
   this.publish();return;
  }
  if(this.isWindows){this.reconcileWindowsShortcut(true);return;}
  if(this.registered)this.e.globalShortcut.unregister(this.shortcut);
  this.registered=false;this.lastError='';
  if(this.enabled){
   try{this.registered=this.e.globalShortcut.register(this.shortcut,()=>void this.request());}
   catch{this.registered=false;}
   if(!this.registered)this.lastError=!this.isMac?'Ctrl+Alt+S занято другим приложением или недоступно. Освободите сочетание либо нажмите «Снять экран сейчас» в настройках Mouse Browser.':'Control+A занято другим приложением или недоступно. Освободите сочетание либо используйте пункт «Скриншот экрана Mac» в меню «Файл».';
  }
  if(this.nativePriority)this.configureNativePriority(this.buttonRegion);
  this.publish();
 }
 async explainPermission(){
  this.lastError='Разрешите Mouse Browser запись экрана в настройках macOS: нужно разрешение «Запись экрана», а не исключение запуска приложения. Проверьте Mouse Browser, запущенный из «Программ». Если там осталась запись прежней сборки, удалите только эту запись из разрешений записи экрана и добавьте текущий Mouse Browser снова. Данные браузера удалять не нужно.';this.publish();
  const options={type:'info',title:'Mouse Browser — скриншот экрана',message:'Нужно разрешение macOS на запись экрана',detail:this.lastError,buttons:['Отмена','Открыть настройки macOS'],defaultId:0,cancelId:0,noLink:true};
  const result=await this.e.dialog.showMessageBox(options);
  if(result.response===1)await this.e.shell.openExternal(SETTINGS_URL);
 }
 async legacyFrame(display){
  // The original, working path remains first when this process has consent.
  const scale=Math.min(display.scaleFactor||1,8192/Math.max(display.size.width,display.size.height),Math.sqrt(40000000/(display.size.width*display.size.height)));
  const sources=await this.e.desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:Math.max(1,Math.round(display.size.width*scale)),height:Math.max(1,Math.round(display.size.height*scale))},fetchWindowIcons:false});
  const source=sources.find(s=>String(s.display_id)===String(display.id))||(this.platform==='linux'&&sources.length===1?sources[0]:null);
  if(!source||source.thumbnail.isEmpty())throw Error((this.isWindows?'Windows':this.isMac?'macOS':'Linux')+' не предоставила изображение выбранного экрана.');
  return{base:source.thumbnail.toDataURL(),width:display.size.width,height:display.size.height,layers:[],kind:'screen',backend:'desktopCapturer'};
 }
 async acquire(display,choose=false,{preserveNativeMenu=false}={}){
  const status=this.nativeStatus(),{acquireFrame}=require('./mouse-capture-policy.cjs');
  const frame=!this.isMac?await this.legacyFrame(display):await acquireFrame({choose,permission:this.e.systemPreferences.getMediaAccessStatus('screen'),nativeGranted:!!status.granted,
   legacy:()=>this.legacyFrame(display),
   native:status.pickerAvailable&&status.granted?()=>this.nativeCapture.capture(Number(display.id),false):null,
   // A consent picker changes the source screen. The caller holding an open
   // native menu must return a permission error instead and leave it intact.
   picker:status.pickerAvailable&&!preserveNativeMenu?()=>{
    // A menu may open while the asynchronous backends fail. Check at the UI
    // boundary as well: their earlier no-menu snapshot cannot permit a picker
    // to replace a newer own menu before any preserved frame exists.
    const current=this.nativePriority?.capturePriorityState();
    if(current?.owned&&current.menuCount>0)throw Error('Меню изменилось до получения снимка. Откройте его и повторите снимок.');
    return this.nativeCapture.capture(Number(display.id),true);
   }:null});
  if(!frame){this.lastError='';return null;}
  require('./mouse-shell.cjs').pngBuffer(frame.base);this.captureCount++;return frame;
 }
 captureSession(active,id=this.activeSession){
  if(active)this.activeSession=id;else if(this.activeSession===id)this.activeSession=0;else return;
  if(!this.main.isDestroyed())this.main.webContents.send('mouse:capture-session',{id,active});
 }
 async request(choose=false,nativeRequest=null){
  this.requests++;
  if(this.editor&&!this.editor.isDestroyed()){this.editor.show();this.editor.focus();return;}
  if(this.busy)return;this.busy=true;this.configureNativeBusy();const session=++this.sessionSerial;this.captureSession(true,session);
  let nativeMenuSource=null,nativeMenuAppeared=false;
  try{
   // Select the display containing the pointer BEFORE any Mouse window moves focus.
   const display=this.e.screen.getDisplayNearestPoint(this.e.screen.getCursorScreenPoint());
   const nativeSource=this.nativePriority?.capturePriorityState();
   nativeMenuSource=nativeSource?.owned&&nativeSource.menuCount>0?nativeSource:null;
   if(nativeMenuSource&&nativeMenuSource.screenAlreadyAllowed!==true)throw Object.assign(Error('Для снимка открытого меню разрешите Mouse запись экрана в настройках macOS и повторите снимок.'),{code:'SCREEN_PERMISSION_DENIED'});
   const frame=this.test&&this.testFrame?this.testFrame:await this.acquire(display,choose,{preserveNativeMenu:!!nativeMenuSource});
   if(!frame)return;this.pending=frame;
   const after=this.nativePriority?.capturePriorityState();
   nativeMenuAppeared=!nativeMenuSource&&!!after?.owned&&after.menuCount>0;
   // A menu opened during acquisition belongs to a newer user action. Neither
   // a serial-zero completion nor a modal error may dismiss that new menu.
   if(nativeMenuAppeared||nativeMenuSource&&(!after?.owned||after.menuCount!==nativeSource.menuCount||after.windowNumber!==nativeSource.windowNumber||after.menuBeganAt!==nativeSource.menuBeganAt))throw Error('Меню изменилось до получения снимка. Откройте его и повторите снимок.');
   // AppKit receives no dismissing footer press before these actual OS pixels
   // exist. End its own menu tracking only now, so the editor can accept input.
   this.finishNativePriority(nativeRequest?.serial||0,true);nativeRequest=null;
   await this.openEditor(display);this.lastError='';
  }catch(error){
   // Acquisition can also reject after a new menu opens. Preserve that current
   // menu before deciding whether an error may use a modal presentation.
   if(!nativeRequest&&!nativeMenuSource&&!nativeMenuAppeared){const after=this.nativePriority?.capturePriorityState();nativeMenuAppeared=!!after?.owned&&after.menuCount>0;}
   const nativeFailure=!!nativeRequest||!!nativeMenuSource||nativeMenuAppeared;if(nativeRequest){this.finishNativePriority(nativeRequest.serial,false);nativeRequest=null;}
   this.pending=null;
   if(this.editor&&!this.editor.isDestroyed())this.editor.destroy();this.editor=null;
   const denied=this.isMac&&require('./mouse-capture-policy.cjs').permissionError(error);
   if(denied&&!this.nativeStatus().pickerAvailable&&!nativeFailure){await this.explainPermission();return;}
   this.lastError=denied?(nativeMenuSource?'Для снимка открытого меню разрешите Mouse запись экрана в настройках macOS и повторите снимок.':'macOS не разрешила захват текущей сборке. Запись в настройках могла остаться от предыдущей версии. Разрешение запуска приложения и запись экрана — разные разрешения.'):String(error.message||'Не удалось создать скриншот').slice(0,500);
   // An unsuccessful native-menu capture returns control to the same menu.
   // Show the error in Mouse's existing status channel; a new modal alert would
   // itself dismiss the source menu that this route is preserving.
   if(nativeFailure){if(!this.main.isDestroyed())this.main.webContents.send('browser:error',this.lastError);return;}
   if(!this.test){
    const result=await this.e.dialog.showMessageBox({type:'warning',title:'Mouse Browser — скриншот',message:denied?'macOS не предоставила доступ к экрану':'Не удалось получить снимок',detail:this.lastError+(this.isMac&&error.nativeCode?'\nКод macOS: '+error.nativeCode:''),buttons:!this.isMac?['Закрыть']:['Закрыть','Настройки записи экрана'],defaultId:0,cancelId:0,noLink:true});
    if(this.isMac&&result.response===1)await this.e.shell.openExternal(SETTINGS_URL);
   }
  }finally{if(nativeRequest)this.finishNativePriority(nativeRequest.serial,false);this.busy=false;this.configureNativeBusy();if(!this.editor||this.editor.isDestroyed())this.captureSession(false,session);this.publish();}
 }
 async openEditor(display){
  // This remains a normal browser app, never a menu-less UIElement helper.
  if(process.platform==='darwin')this.app.setActivationPolicy('regular');
  const b=display.workArea;
  const editor=new this.e.BrowserWindow({title:'Mouse Browser — Скриншот',x:b.x,y:b.y,width:b.width,height:b.height,minWidth:480,minHeight:360,frame:false,show:false,backgroundColor:'#151a23',alwaysOnTop:true,skipTaskbar:false,minimizable:false,fullscreenable:false,webPreferences:{preload:path.join(this.dir,'mouse-capture-preload.cjs'),additionalArguments:[`--mouse-capture-theme=${this.e.nativeTheme.shouldUseDarkColors?'dark':'light'}`,...(this.test?['--mouse-capture-test']:[])],sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,webviewTag:false}});
  this.editor=editor;const session=this.activeSession;
  if(this.platform==='darwin')editor.setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:true,skipTransformProcessType:true});
  if(process.platform==='darwin')this.app.setActivationPolicy('regular');
  editor.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  editor.webContents.on('will-navigate',(e,url)=>{if(url!==this.editorEntry)e.preventDefault();});
  editor.on('closed',()=>{this.pending=null;if(this.editor===editor)this.editor=null;this.configureNativeBusy();this.captureSession(false,session);if(process.platform==='darwin'&&!this.main.isDestroyed())this.app.setActivationPolicy('regular');});
  await editor.loadURL(this.editorEntry);
  await editor.webContents.executeJavaScript(`new Promise((resolve,reject)=>{let n=0;const t=setInterval(()=>{if(document.documentElement.dataset.captureReady==='true'){clearInterval(t);resolve()}else if(document.documentElement.dataset.captureReady==='error'||++n>100){clearInterval(t);reject(Error('Не удалось подготовить редактор скриншота'))}},50)})`);
  if(!editor.isDestroyed()){editor.show();editor.focus();await editor.webContents.executeJavaScript('globalThis.MouseCaptureFeedback?.()');}
 }
 dispose(){
  if(this.disposed)return;this.disposed=true;
  this.nativePriority?.capturePriorityDispose();this.nativePriority=null;
  this.nativeCapture?.cancel();this.app.removeListener('activate',this.onActivate);this.main.removeListener('focus',this.onActivate);
  if(this.registered&&!this.isMac)this.e.globalShortcut.unregister(this.shortcut);this.registered=false;this.shortcutSuspended=false;
  this.pending=null;if(this.editor&&!this.editor.isDestroyed())this.editor.destroy();this.editor=null;if(this.activeSession)this.captureSession(false);
 }
}
module.exports={GlobalCapture,SHORTCUT,WINDOWS_SHORTCUT,SETTINGS_URL};
