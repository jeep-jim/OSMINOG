'use strict';
const {contextBridge,ipcRenderer,webUtils}=require('electron');
const on=(channel,callback)=>{const listener=(_event,data)=>callback(data);ipcRenderer.on(channel,listener);return()=>ipcRenderer.removeListener(channel,listener)};
if(process.isMainFrame)contextBridge.exposeInMainWorld('MouseNative',Object.freeze({
 recordScreen:()=>ipcRenderer.invoke('mouse:record-open'),onRecording:fn=>on('mouse:record-state',fn),recordAction:action=>ipcRenderer.invoke('mouse:record-action',action),platform:process.platform,arch:process.arch,
 ...(process.platform==='darwin'&&(process.argv.includes('--mouse-version=6.0.85')||process.argv.includes('--mouse-version=6.0.86')||process.argv.includes('--mouse-version=6.0.87')||process.argv.includes('--mouse-version=6.0.88')||process.argv.includes('--mouse-version=6.0.89')||process.argv.includes('--mouse-version=6.0.90')||process.argv.includes('--mouse-version=6.0.91')||process.argv.includes('--mouse-version=6.0.92')||process.argv.includes('--mouse-version=6.0.93')||process.argv.includes('--mouse-version=6.0.94')||process.argv.includes('--mouse-version=6.0.99')||process.argv.includes('--mouse-version=6.0.100')||process.argv.includes('--mouse-version=6.0.103')||(process.argv.includes('--mouse-version=6.0.148')||process.argv.includes('--mouse-version=6.0.150')||(process.argv.includes('--mouse-version=6.0.153')||process.argv.includes('--mouse-version=6.0.154')||process.argv.includes('--mouse-version=6.0.155')||process.argv.includes('--mouse-version=6.0.156')||process.argv.includes('--mouse-version=6.0.158')||process.argv.includes('--mouse-version=6.0.166')||process.argv.includes('--mouse-version=6.0.167')||process.argv.includes('--mouse-version=6.0.169')||process.argv.includes('--mouse-version=6.0.170')||process.argv.includes('--mouse-version=6.0.171'))))?{
   voiceHome:(action,args)=>ipcRenderer.invoke('mouse:voice-home',action,args),
   onVoiceHome:cb=>on('mouse:voice-state',cb),
   onVoiceHomeRequest:cb=>on('mouse:voice-route',cb)}:{}),
 ...(process.platform==='darwin'&&process.argv.includes('--mouse-home-link')?{
   homeAccess:(action,args)=>ipcRenderer.invoke('mouse:home-access',action,args),
   onHomeAccess:cb=>on('mouse:home-access-state',cb)}:{}),
 ...(process.platform==='darwin'?{pickColor:()=>ipcRenderer.invoke('mouse:pick-color'),colorClipboard:(action,value)=>ipcRenderer.invoke('mouse:color-clipboard',action,value)}:{}),
 ...(process.platform==='darwin'?{notebook:(action,args)=>ipcRenderer.invoke('mouse:notebook',action,args),onNotebook:cb=>on('mouse:notebook-event',cb)}:{}),
 ...(process.platform==='darwin'?{onMaterial:cb=>on('mouse:material-state',cb)}:{}),
 ...(process.platform==='darwin'?{connectionInbox:(action,payload)=>ipcRenderer.invoke('mouse:connection-inbox',action,payload),onConnectionRequests:cb=>on('mouse:connection-requests',cb)}:{}),
 ...(['darwin','win32'].includes(process.platform)?{settingsOverlay:value=>ipcRenderer.invoke('mouse:settings-overlay',value),passwords:(action,args)=>ipcRenderer.invoke('mouse:passwords',action,args),onPasswords:cb=>on('mouse:password-event',cb),onboarding:(action,args)=>ipcRenderer.invoke('mouse:onboarding',action,args),onOnboarding:cb=>on('mouse:onboarding-state',cb)}:{}),
 ...(['darwin','win32'].includes(process.platform)?{profile:(action,args)=>ipcRenderer.invoke('mouse:profile',action,args),account:(action,args)=>ipcRenderer.invoke('mouse:account',action,args),onAccount:cb=>on('mouse:account-state',cb),onControlClosed:cb=>on('mouse:control-closed',cb),flashPanel:(action,args)=>ipcRenderer.invoke('mouse:flash-panel',action,args),openFlash:()=>ipcRenderer.invoke('mouse:open-flash')}:{}),
 version:process.argv.find(x=>x.startsWith('--mouse-version='))?.split('=').slice(1).join('=')||'6.0.0',
 test:process.argv.includes('--mouse-test'),
 ...(process.platform==='darwin'&&process.argv.includes('--mouse-test')?{testSignedUpgradePage:args=>ipcRenderer.invoke('mouse:test-signed-upgrade-page',args)}:{}),
 catalog:args=>ipcRenderer.invoke('mouse:catalog',args),
 extensions:(action,args)=>ipcRenderer.invoke('mouse:extensions',action,args),
 onExtensions:cb=>on('mouse:extensions-changed',cb),onExtensionTab:cb=>on('mouse:extension-tab',cb),
 translatePage:request=>ipcRenderer.invoke('mouse:translate-page',request),
 sitePermissions:target=>ipcRenderer.invoke('mouse:site-permissions',target),
 weather:(lat,lon)=>ipcRenderer.invoke('mouse:weather',lat,lon),
 contextMenu:args=>ipcRenderer.invoke('mouse:context-menu',args),onContextAction:cb=>on('mouse:context-action',cb),
 happRoute:(mode,hosts)=>ipcRenderer.invoke('mouse:happ-route',mode,hosts),
 settings:(action,args)=>ipcRenderer.invoke('mouse:settings',action,args),onSettings:cb=>on('mouse:settings-state',cb),
 inputLanguage:(action,args)=>ipcRenderer.invoke('mouse:input-language',action,args),onInputLanguage:cb=>on('mouse:input-language-state',cb),onInputSuggestion:cb=>on('mouse:input-suggestion',cb),
 adBlockExceptions:(action,args)=>ipcRenderer.invoke('mouse:adblock-exceptions',action,args),onAdBlockExceptions:cb=>on('mouse:adblock-exceptions-state',cb),
 adBlockState:()=>ipcRenderer.invoke('mouse:adblock-state'),onAdBlockState:cb=>on('mouse:adblock-state',cb),
 adBlockSubscriptions:(action,args)=>ipcRenderer.invoke('mouse:adblock-subscriptions',action,args),
 import:(action,args)=>ipcRenderer.invoke('mouse:import',action,args),
 documents:(action,args)=>ipcRenderer.invoke('mouse:documents',action,args),onDocuments:cb=>on('mouse:documents-state',cb),
 ...(process.platform==='darwin'?{dropDocuments:files=>{
  if(!Array.isArray(files)||!files.length||files.length>6)throw Error('Перетащите от одного до шести файлов');
  // Electron validates native File objects. A constructed File has no path;
  // paths never cross the bridge back into the document or website DOM.
  const paths=files.map(file=>webUtils.getPathForFile(file));if(paths.some(path=>!path))throw Error('Нужны файлы, перетащенные из Finder');
  ipcRenderer.send('mouse:document-drop',paths);
 },onDocumentsOpened:cb=>on('mouse:documents-opened',cb)}:{}),
 desktops:(action,args)=>ipcRenderer.invoke('mouse:desktops',action,args),
 desktopGesture:(action,args)=>ipcRenderer.invoke('mouse:desktop-gesture',action,args),onWindowPinch:cb=>on('mouse:window-pinch',cb),onDesktopSwipe:cb=>on('mouse:desktop-swipe',cb),onDesktopGestureFeedback:cb=>on('mouse:desktop-gesture-feedback',cb),
 progress:(action,args)=>ipcRenderer.invoke('mouse:progress',action,args),onProgress:cb=>on('mouse:progress-state',cb),
 onPreviewsCleared:cb=>on('mouse:previews-cleared',cb),
 zoom:(action,args)=>ipcRenderer.invoke('mouse:zoom',action,args),onZoom:cb=>on('mouse:zoom-state',cb),
 archive:(action,args)=>ipcRenderer.invoke('mouse:archive',action,args),
 emoji:(action,target)=>ipcRenderer.invoke('mouse:emoji',action,target),
 privacy:()=>ipcRenderer.invoke('mouse:privacy'),leaveEmptyPrivate:()=>ipcRenderer.invoke('mouse:privacy','leave-if-empty'),init:()=>ipcRenderer.invoke('mouse:init'),save:(p,history)=>ipcRenderer.invoke('mouse:save',p,history),
 address:(action,args)=>ipcRenderer.invoke('mouse:address',action,args),
 browser:(action,args)=>ipcRenderer.invoke('mouse:browser',action,args),theme:(t,panels)=>ipcRenderer.invoke('mouse:theme',t,panels),appearance:value=>ipcRenderer.invoke('mouse:appearance',value),
 globalCapture:(action,args)=>ipcRenderer.invoke('mouse:global-capture-admin',action,args),onGlobalCapture:cb=>on('mouse:global-capture-state',cb),
 capture:(action,args)=>ipcRenderer.invoke('mouse:capture',action,args),onCaptureSession:cb=>on('mouse:capture-session',cb),
 aiIcon:args=>ipcRenderer.invoke('mouse:ai-icon',args),favicon:id=>ipcRenderer.invoke('mouse:favicon',id),chrome:()=>ipcRenderer.invoke('mouse:chrome'),onChrome:cb=>on('mouse:chrome',cb),
 library:(action,args)=>ipcRenderer.invoke('mouse:library',action,args),onLibrary:cb=>on('mouse:library-changed',cb),
 overlay:state=>ipcRenderer.invoke('mouse:overlay',state),
 start:(action,args)=>ipcRenderer.invoke('mouse:start',action,args),onStart:cb=>on('mouse:start-changed',cb),
 window:(action,args)=>ipcRenderer.invoke('mouse:window',action,args),
 update:action=>ipcRenderer.invoke('mouse:update',action),
 onActivateTab:cb=>on('mouse:activate-tab',cb),onPageArrange:cb=>on('mouse:page-arrange',cb),pageArrange:(action,args)=>ipcRenderer.invoke('mouse:page-arrange-control',action,args),
 onState:cb=>on('browser:state',cb),onFocus:cb=>on('browser:focus',cb),onError:cb=>on('browser:error',cb),
 onSidebarDismiss:cb=>on('mouse:sidebar-dismiss',cb),onMenu:cb=>on('mouse:menu',cb),onUpdate:cb=>on('mouse:update-state',cb)
}));
// This receipt contains no field value. It lets an explicit language selection
// return to the actual shell editor instead of an older guest page.
if(process.isMainFrame&&typeof document!=='undefined')document.addEventListener('focusin',event=>{
 if(!event.isTrusted)return;
 const target=event.composedPath?.()[0]||event.target;
 if(target?.matches?.('input,textarea,[contenteditable="true"],[contenteditable=""]')||target?.isContentEditable)ipcRenderer.send('mouse:input-focus');
},true);

