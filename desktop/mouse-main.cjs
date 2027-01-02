'use strict';
const {app,BrowserWindow,ipcMain,Menu,session,nativeTheme,shell,dialog,systemPreferences}=require('electron');
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const isMac=process.platform==='darwin',isWindows=process.platform==='win32',isLinux=process.platform==='linux';
// Chromium 152: capture system audio through ScreenCaptureKit with screen consent.
// Use the same Electron 44 screen + loopback path on the packaged test host and on macOS 27.
if(isMac&&Number(process.versions.electron?.split('.')[0])===44){
 const flags=app.commandLine.getSwitchValue('disable-features').split(',').filter(Boolean);
 app.commandLine.appendSwitch('disable-features',[...new Set([...flags,'MacCatapLoopbackAudioForScreenShare'])].join(','));
}
if(!isMac&&!isWindows&&!isLinux)throw Error('Mouse Browser supports macOS, Windows and Linux');
if(isLinux&&process.arch!=='x64')throw Error('This Mouse Browser Linux build requires x64');
if(isWindows&&process.arch!=='x64')throw Error('This Mouse Browser Windows build requires x64');
app.setName('Mouse');
// Apply before ready so native root/nested page scrollbars stay hidden.
// Let Chromium interpolate wheel ticks. Preserve native touchpad momentum and explicit overrides.
if(!app.commandLine.hasSwitch('disable-smooth-scrolling')&&!app.commandLine.hasSwitch('enable-smooth-scrolling'))
 app.commandLine.appendSwitch('enable-smooth-scrolling');
require('./mouse-scrollbars.cjs').configure(app);
if(isLinux)require('./mouse-linux-compat.cjs').configure(app);
// Retain Mac profile/logins. The first Windows Mouse release has its own stable
// profile and installer identity; legacy Windows Trader data is never replaced.
if(isMac)app.setPath('userData',path.join(app.getPath('appData'),'Trader OS'));
else{app.setPath('userData',path.join(app.getPath('appData'),'Mouse Browser'));if(isWindows)app.setAppUserModelId('black.mouse.browser.windows');}
const test=process.env.CI==='true'&&process.env.MOUSE_TEST_PROFILE&&path.isAbsolute(process.env.MOUSE_TEST_PROFILE);
if(test&&process.env.MOUSE_TEST_MINIMIZE==='yes'){
 app.on('web-contents-created',(_e,wc)=>wc.on('did-finish-load',()=>{
   if(/^http:\/\/127\.0\.0\.1:\d+\/editor(?:\?grid)?$/.test(wc.getURL())){
    setTimeout(()=>{if(!wc.isDestroyed()){wc.focus();console.log('Editor focus',wc.isFocused(),wc.getZoomFactor())}},350);
   }
 }));
 ipcMain.on('mouse:input-correction-proposal',(event,v)=>console.log('Editor proposal',!!v,event.sender.isFocused(),BrowserWindow.getFocusedWindow()?.id,v?.editorActive,v?.anchor));
}
if(test)app.setPath('userData',process.env.MOUSE_TEST_PROFILE);
fs.mkdirSync(app.getPath('userData'),{recursive:true});
// The legacy guest keeps its exact path and partitions. Accounts select their
// own userData/sessionData before Chromium or any persistent session exists.
const ownsProfile=app.requestSingleInstanceLock();
const profileContext=(isMac||isWindows)?new (require('./mouse-profile-context.cjs').MouseProfileContext)(app.getPath('userData')):null;
if(profileContext&&profileContext.directory!==profileContext.base){app.setPath('userData',profileContext.directory);app.setPath('sessionData',profileContext.directory);}
const logFile=path.join(app.getPath('userData'),'mouse-startup.log');
function log(s){fs.appendFileSync(logFile,new Date().toISOString()+' '+s+'\n');console.log(s)}
function signedUpgradeStartup(phase){if(signedUpgradeProbeAllowed())log((['6.0.148','6.0.150','6.0.151','6.0.152','6.0.153','6.0.154','6.0.155','6.0.156','6.0.158','6.0.159','6.0.160','6.0.163','6.0.164','6.0.165','6.0.166','6.0.167','6.0.169','6.0.170','6.0.171','6.0.172','6.0.173','6.0.174','6.0.175','6.0.176','6.0.177','6.0.178','6.0.179','6.0.180','6.0.181','6.0.182','6.0.184','6.0.185','6.0.186','6.0.187','6.0.188','6.0.189','6.0.190','6.0.191','6.0.192','6.0.193','6.0.194','6.0.195','6.0.196','6.0.197','6.0.199','6.0.200','6.0.201','6.0.202','6.0.203','6.0.204','6.0.205','6.0.206','6.0.207'].includes(app.getVersion())?'MOUSE_6115':app.getVersion()==='6.0.103'?'MOUSE_6103':app.getVersion()==='6.0.100'?'MOUSE_6100':app.getVersion()==='6.0.99'?'MOUSE_699':app.getVersion()==='6.0.94'?'MOUSE_694':app.getVersion()==='6.0.93'?'MOUSE_693':app.getVersion()==='6.0.92'?'MOUSE_692':app.getVersion()==='6.0.91'?'MOUSE_691':app.getVersion()==='6.0.90'?'MOUSE_690':app.getVersion()==='6.0.89'?'MOUSE_689':app.getVersion()==='6.0.88'?'MOUSE_688':app.getVersion()==='6.0.87'?'MOUSE_687':app.getVersion()==='6.0.86'?'MOUSE_686':app.getVersion()==='6.0.85'?'MOUSE_685':app.getVersion()==='6.0.84'?'MOUSE_684':app.getVersion()==='6.0.83'?'MOUSE_683':app.getVersion()==='6.0.82'?'MOUSE_682':app.getVersion()==='6.0.81'?'MOUSE_681':app.getVersion()==='6.0.80'?'MOUSE_680':app.getVersion()==='6.0.79'?'MOUSE_679':app.getVersion()==='6.0.78'?'MOUSE_678':app.getVersion()==='6.0.77'?'MOUSE_677':app.getVersion()==='6.0.76'?'MOUSE_676':app.getVersion()==='6.0.75'?'MOUSE_675':app.getVersion()==='6.0.74'?'MOUSE_674':app.getVersion()==='6.0.73'?'MOUSE_673':app.getVersion()==='6.0.72'?'MOUSE_672':app.getVersion()==='6.0.71'?'MOUSE_671':app.getVersion()==='6.0.70'?'MOUSE_670':app.getVersion()==='6.0.69'?'MOUSE_669':'MOUSE_668')+'_SIGNED_STARTUP '+JSON.stringify({phase,pid:process.pid}));}
let signedUpgradeFocusedPage='';
function signedUpgradeProbeAllowed(){
 if(!test||!isMac||process.env.CI!=='true')return false;
 const version=app.getVersion(),old=process.argv.includes('--mouse-668-signed-upgrade-probe'),current=process.argv.includes('--mouse-669-signed-upgrade-probe'),next=process.argv.includes('--mouse-670-signed-upgrade-probe'),candidate=process.argv.includes('--mouse-671-signed-upgrade-probe'),panel=process.argv.includes('--mouse-672-signed-upgrade-probe'),conversation=process.argv.includes('--mouse-673-signed-upgrade-probe'),incognito=process.argv.includes('--mouse-674-signed-upgrade-probe'),homeSwitch=process.argv.includes('--mouse-675-signed-upgrade-probe'),sessionConsent=process.argv.includes('--mouse-676-signed-upgrade-probe'),connector=process.argv.includes('--mouse-677-signed-upgrade-probe'),connection=process.argv.includes('--mouse-678-signed-upgrade-probe'),telegram=process.argv.includes('--mouse-679-signed-upgrade-probe'),telegramSend=process.argv.includes('--mouse-680-signed-upgrade-probe'),telegramWatch=process.argv.includes('--mouse-681-signed-upgrade-probe'),chatGPT=process.argv.includes('--mouse-682-signed-upgrade-probe'),translation=process.argv.includes('--mouse-683-signed-upgrade-probe'),orchestration=process.argv.includes('--mouse-684-signed-upgrade-probe'),voiceProbe=process.argv.includes('--mouse-685-signed-upgrade-probe'),inlineProbe=process.argv.includes('--mouse-686-signed-upgrade-probe'),roomProbe=process.argv.includes('--mouse-687-signed-upgrade-probe'),voiceIconProbe=process.argv.includes('--mouse-688-signed-upgrade-probe'),chatProbe=process.argv.includes('--mouse-689-signed-upgrade-probe'),window13Probe=process.argv.includes('--mouse-690-signed-upgrade-probe'),controlProbe=process.argv.includes('--mouse-691-signed-upgrade-probe'),headerProbe=process.argv.includes('--mouse-692-signed-upgrade-probe'),restoreProbe=process.argv.includes('--mouse-693-signed-upgrade-probe'),regressionProbe=process.argv.includes('--mouse-694-signed-upgrade-probe');
 if(Number(old)+Number(current)+Number(next)+Number(candidate)+Number(panel)+Number(conversation)+Number(incognito)+Number(homeSwitch)+Number(sessionConsent)+Number(connector)+Number(connection)+Number(telegram)+Number(telegramSend)+Number(telegramWatch)+Number(chatGPT)+Number(translation)+Number(orchestration)+Number(voiceProbe)+Number(inlineProbe)+Number(roomProbe)+Number(voiceIconProbe)+Number(chatProbe)+Number(window13Probe)+Number(controlProbe)+Number(headerProbe)+Number(restoreProbe)+Number(regressionProbe)!==1)return false;
 return version==='6.0.68'?old:version==='6.0.69'?current:version==='6.0.70'?next:version==='6.0.71'?candidate:version==='6.0.72'?panel:version==='6.0.73'?conversation:version==='6.0.74'?incognito:version==='6.0.75'?homeSwitch:version==='6.0.76'?sessionConsent:version==='6.0.77'?connector:version==='6.0.78'?connection:version==='6.0.79'?telegram:version==='6.0.80'?telegramSend:version==='6.0.81'?telegramWatch:version==='6.0.82'?chatGPT:version==='6.0.83'?translation:version==='6.0.84'?orchestration:version==='6.0.85'?voiceProbe:version==='6.0.86'?inlineProbe:version==='6.0.87'?roomProbe:version==='6.0.88'?voiceIconProbe:version==='6.0.89'?chatProbe:version==='6.0.90'?window13Probe:version==='6.0.91'?controlProbe:version==='6.0.92'?headerProbe:version==='6.0.93'?restoreProbe:version==='6.0.94'?regressionProbe:['6.0.148','6.0.150','6.0.151','6.0.152','6.0.153','6.0.154','6.0.155','6.0.156','6.0.158','6.0.159','6.0.160','6.0.163','6.0.164','6.0.165','6.0.166','6.0.167','6.0.169','6.0.170','6.0.171','6.0.172','6.0.173','6.0.174','6.0.175','6.0.176','6.0.177','6.0.178','6.0.179','6.0.180','6.0.181','6.0.182','6.0.184','6.0.185','6.0.186','6.0.187','6.0.188','6.0.189','6.0.190','6.0.191','6.0.192','6.0.193','6.0.194','6.0.195','6.0.196','6.0.197','6.0.199','6.0.200','6.0.201','6.0.202','6.0.203','6.0.204','6.0.205','6.0.206','6.0.207'].includes(version)?process.argv.includes('--mouse-6115-signed-upgrade-probe'):version==='6.0.103'?process.argv.includes('--mouse-6103-signed-upgrade-probe'):version==='6.0.100'?process.argv.includes('--mouse-6100-signed-upgrade-probe'):version==='6.0.99'&&process.argv.includes('--mouse-696-signed-upgrade-probe');
}
function signedUpgradePagePresentation(event,args){
 trusted(event);
 if(!signedUpgradeProbeAllowed())throw Error('Signed upgrade presentation is installed68/69/70/71/72/73/74/75/76/77/78/79/80/81/82/83 CI-only');
 if(!args||typeof args!=='object'||Array.isArray(args)||Object.keys(args).some(key=>!['id','url','focus'].includes(key))||typeof args.id!=='string'||!args.id||args.id.length>100||typeof args.url!=='string'||typeof args.focus!=='boolean')throw Error('Invalid owned upgrade page');
 const url=new URL(args.url),account=accountClient?.snapshot();
 if(url.protocol!=='http:'||url.hostname!=='127.0.0.1'||url.origin!==accountConfig.origin||url.pathname!=='/fixture/upgrade-login'||url.search||url.hash||url.username||url.password)throw Error('Only the exact owned loopback login fixture is available');
 if(privateMode?.current||privateMode?.busy||accountProfileLocked||exitController?.isClosing()||!win||win.isDestroyed()||win.webContents.isDestroyed()||!browser||browser.disposed||!Number.isSafeInteger(profileContext?.active)||profileContext.active<=1||accountClient?.phase!=='authenticated'||account?.accountId!==profileContext.active)throw Error('Signed upgrade account owner is unavailable');
 const tab=browser.get(args.id),view=tab.view,wc=view.webContents,bank=browser.mouseDesktops?.bank;
 if(browser.tabs.get(args.id)!==tab||tab.internal||tab.managedExtension||tab.lane==='side'||tab.project!==browser.project||!bank||bank.members[tab.id]!==bank.active||wc.isDestroyed()||wc.getURL()!==args.url)throw Error('Owned upgrade page changed');
 const parent=tab.clipView||view,attached=win.contentView.children.includes(parent)&&(!tab.clipView||tab.clipView.children.includes(view));
 const visible=tab.visible===true&&view.getVisible()===true&&(!tab.clipView||tab.clipView.getVisible()===true),selected=browser.layoutPages?.has(tab)===true&&browser.panels.some(panel=>panel.id===tab.id);
 const raw=view.getBounds(),clip=tab.clipView?.getBounds(),bounds={x:raw.x+(clip?.x||0),y:raw.y+(clip?.y||0),width:raw.width,height:raw.height};
 const geometry=[bounds,clip||bounds].every(rect=>['x','y','width','height'].every(key=>Number.isFinite(rect[key]))&&rect.width>0&&rect.height>0);
 if(args.focus){
  if(signedUpgradeFocusedPage||!attached||!visible||!selected||!geometry||!win.isVisible()||win.isMinimized())throw Error('Owned upgrade page is not ready for its single focus preparation');
  signedUpgradeFocusedPage=tab.id;win.show();win.focus();wc.focus();
 }
 return{at:Date.now(),pid:process.pid,accountId:account.accountId,id:tab.id,url:wc.getURL(),attached,visible,selected,bounds,clip:clip||bounds,windowVisible:win.isVisible(),minimized:win.isMinimized(),windowFocused:win.isFocused(),pageFocused:wc.isFocused(),focusPrepared:signedUpgradeFocusedPage===tab.id};
}
function observeStartupStorage(phase,operation){signedUpgradeStartup(phase+':begin');try{return operation();}finally{signedUpgradeStartup(phase+':end');}}
if(test&&process.argv.includes('--mouse-645-account-smoke'))log('MOUSE_645_ACCOUNT_STARTUP '+JSON.stringify({pid:process.pid,ownsProfile,accountId:profileContext.active,isolated:profileContext.directory!==profileContext.base}));
if(isWindows&&ownsProfile)try{require('./mouse-profile-context.cjs').prepareWindowsEncryption(profileContext.base,profileContext.directory,require('./mouse-platform.node'));}catch(error){log('STARTUP_FAILED '+error.stack);if(!test)dialog.showErrorBox('Mouse ID — защищённый профиль','Не удалось открыть защищённый профиль.\n'+error.message+'\nЖурнал: '+logFile);app.exit(1);}
function relaunchAccount(){const result=app.relaunch();if(test&&process.argv.includes('--mouse-645-account-smoke'))log('MOUSE_645_ACCOUNT_RELAUNCH '+JSON.stringify({pid:process.pid,result:result===true?'true':result===false?'false':'unspecified'}));return result;}
async function writeAccountPresentation(directory,current){
 const {readPrivateJSON,writePrivateJSON}=require('./mouse-profile-context.cjs'),filename=path.join(directory,'mouse-profile','profile.json');
 const previous=await readPrivateJSON(filename,1024*1024);
 await writePrivateJSON(filename,{v:1,name:current.name,avatar:current.avatar,certificate:current.certificate,avatarChoiceVersion:previous?.avatarChoiceVersion===1?1:0});
}
let paneFocus;
let homeAccess,controlLifecycle;
let pendingSessionVault=null;
let welcomeWindow,onboardingService,passwordVault,passwordManager,localAuth,releaseStartupWindows=null;
let win,browser,store,exitController,libraryService,overlayGate,startService,globalCapture,privateMode,localCaptures,notebookService,desktopService,pageZoom,imageDrag,progress,progressBridge,documentService,documentPreparation,documentClosing,settingsService,importService,adBlock,adBlockExceptions,workspaceGestures,inputLanguage,flashService,connectionInbox,profileService,accountClient,accountSync,accountKeychain;
let flashPanelWanted=false,deviceIdentityPromise=null,accountTransitionId=null,accountProfileLocked=false,accountLogoutSync=false,workspaceRestore=null;
const serviceConfig=(isMac||isWindows)?require('./mouse-service-config.cjs'):{};
const accountConfig=test?{...serviceConfig,origin:process.env.MOUSE_ACCOUNT_ORIGIN||serviceConfig.origin,serverPublicKey:process.env.MOUSE_ACCOUNT_PUBLIC_KEY||serviceConfig.serverPublicKey}:serviceConfig;
const getDeviceIdentity=()=>deviceIdentityPromise||(deviceIdentityPromise=(async()=>{const {safeStorage}=require('electron');if(!observeStartupStorage('identity:available',()=>safeStorage.isEncryptionAvailable()))throw Error('Защищённое хранилище устройства недоступно.');return require('./mouse-flash-identity.cjs').loadIdentity({directory:path.join(profileContext.base,'mouse-flash','identity'),name:require('node:os').hostname().replace(/[\x00-\x1f\x7f]/g,'').slice(0,100)||'Mouse',protect:value=>observeStartupStorage('identity:encrypt',()=>safeStorage.encryptString(value)),unprotect:value=>observeStartupStorage('identity:decrypt',()=>safeStorage.decryptString(value))});})().catch(error=>{deviceIdentityPromise=null;throw error;}));
const ipcRouter=require('./mouse-private-core.cjs').installIPCSwitch(ipcMain,()=>win?.webContents);
const entry=pathToFileURL(path.join(__dirname,'mouse/index.html')).href;
async function flushCurrentProfile(){
 passwordManager?.cancel('profile-change');await passwordManager?.flush();
 importService?.cancelPending();
 if(win?.webContents.getURL()===entry)await win.webContents.executeJavaScript('globalThis.MouseFlush?.()');
 if(privateMode?.current)await privateMode.dispose();
 if(browser){await browser.save();await browser.saveQueue;await browser.session.cookies.flushStore();browser.session.flushStorageData();}
 if(libraryService)await libraryService.flush();
 await notebookService?.flush();await desktopService?.flush();await settingsService?.flush();await profileService?.flush();
 await adBlockExceptions?.flush();await adBlock?.flush();await importService?.flush();
 if(store)await store.queue;
}
async function releaseDocumentsUI(){if(!win||win.isDestroyed()||win.webContents.isDestroyed()||win.webContents.getURL()!==entry)return;try{await require('./mouse-lifecycle.cjs').bounded(win.webContents.executeJavaScript('globalThis.MouseDocumentsTransaction?.(false)'),7000,'Document controls');}catch(error){log('DOCUMENT_UI_RELEASE_FAILED '+error.message);}}
function prepareDocuments(){
 if(flashService?.window)return flashService.pause().then(()=>prepareDocuments());
 if(!documentService)return Promise.resolve();if(documentPreparation)return documentPreparation;const bounded=require('./mouse-lifecycle.cjs').bounded;
 documentPreparation=(async()=>{try{
  await documentClosing;
  if(win.webContents.getURL()===entry){await bounded(win.webContents.executeJavaScript('globalThis.MouseDocumentsTransaction?.(true)'),7000,'Document controls');await bounded(win.webContents.executeJavaScript('globalThis.MouseFlushDocuments?.()'),7000,'Document draft');}
  await documentService.prepareExit(id=>bounded(win.webContents.executeJavaScript('globalThis.MouseExportDocument('+JSON.stringify(id)+')'),30000,'Document export'));
  // Success stays inert until privacy destroys this shell or quitting finishes.
  // Cancellation, failed persistence and failed update installation release it.
 }catch(error){await releaseDocumentsUI();throw error;}})().finally(()=>{documentPreparation=null;});return documentPreparation;
}
function closeDocumentTab(id,commit){
 if(documentPreparation)throw Error('Завершите выбор сохранения документов');
 const previous=documentClosing,bounded=require('./mouse-lifecycle.cjs').bounded;
 const work=(async()=>{await previous;try{
  if(win.webContents.getURL()!==entry)throw Error('Редактор документа недоступен');
  await bounded(win.webContents.executeJavaScript('globalThis.MouseDocumentsTransaction?.(true)'),7000,'Document controls');
  await bounded(win.webContents.executeJavaScript('globalThis.MouseFlushDocuments?.()'),7000,'Document draft');
  return await documentService.closeDocument(id,documentId=>bounded(win.webContents.executeJavaScript('globalThis.MouseExportDocument('+JSON.stringify(documentId)+')'),30000,'Document export'),commit);
 }finally{await releaseDocumentsUI();}})();
 const pending=work.catch(()=>{});documentClosing=pending;void pending.finally(()=>{if(documentClosing===pending)documentClosing=null;});return work;
}
function show(){if(welcomeWindow&&!welcomeWindow.isDestroyed()){welcomeWindow.show();welcomeWindow.focus();return;}if(accountProfileLocked||!win||win.isDestroyed())return;if(win.isMinimized())win.restore();win.show();win.focus()}
function trusted(e){if(!require('./trust.cjs').trustedFrame(e,win,entry))throw Error('Untrusted frame')}
if(!ownsProfile)app.quit();
let pdfDrop,openingPDF=false;
const pendingPDFs=[];
function queuePDF(paths){
 for(const file of paths)if(typeof file==='string'&&path.isAbsolute(file)&&['.pdf','.docx','.xlsx','.pptx','.webm'].includes(path.extname(file).toLowerCase())&&pendingPDFs.length<6&&!pendingPDFs.includes(file))pendingPDFs.push(file);
 if(pendingPDFs.length){show();void drainPDF();}
}
async function drainPDF(){
 if(openingPDF||!pdfDrop?.accept||!win||win.isDestroyed()||!win.isVisible()||win.isMinimized()||accountProfileLocked||!pendingPDFs.length)return;
 openingPDF=true;
 try{
  const wc=win.webContents;
  if(require('./trust.cjs').sameDocument(wc.getURL(),entry)&&await wc.executeJavaScript("document.documentElement.dataset.mouseReady==='true'")){
   const paths=pendingPDFs.splice(0,6);
   for(const f of paths.filter(f=>/\.webm$/i.test(f)))await require('./record-player.cjs').open(f);
   const docs=paths.filter(f=>!/\.webm$/i.test(f));
   if(docs.length)await pdfDrop.accept({sender:wc,senderFrame:wc.mainFrame},docs);
  }
 }catch(e){log('PDF open failed '+e.name);}
 finally{openingPDF=false;}
}
app.on('open-file',(event,file)=>{if(['.pdf','.docx','.xlsx','.pptx','.webm'].includes(path.extname(file).toLowerCase())){event.preventDefault();queuePDF([file]);}});
app.on('second-instance',(_,argv)=>{show();queuePDF(argv.slice(1));});
if(isWindows&&ownsProfile)for(const file of process.argv.slice(1))if(path.isAbsolute(file)&&/^[a-z]:/i.test(file)&&['.pdf','.docx','.xlsx','.pptx','.webm'].includes(path.extname(file).toLowerCase())&&pendingPDFs.length<6)pendingPDFs.push(file);
app.on('activate',show);
if(ownsProfile)app.whenReady().then(async()=>{
 signedUpgradeStartup('app-ready');
 if(isMac&&app.isPackaged&&['6.0.66','6.0.67','6.0.68','6.0.69','6.0.70','6.0.71','6.0.72','6.0.73','6.0.74','6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94','6.0.99','6.0.100','6.0.103','6.0.107','6.0.148','6.0.150','6.0.151','6.0.152','6.0.153','6.0.154','6.0.155','6.0.156','6.0.158','6.0.159','6.0.160','6.0.163','6.0.164','6.0.165','6.0.166','6.0.167','6.0.169','6.0.170','6.0.171','6.0.172','6.0.173','6.0.174','6.0.175','6.0.176','6.0.177','6.0.178','6.0.179','6.0.180','6.0.181','6.0.182','6.0.184','6.0.185','6.0.186','6.0.187','6.0.188','6.0.189','6.0.190','6.0.191','6.0.192','6.0.193','6.0.194','6.0.195','6.0.196','6.0.197','6.0.199','6.0.200','6.0.201','6.0.202','6.0.203','6.0.204','6.0.205','6.0.206','6.0.207'].includes(app.getVersion()))void require('./mouse-macos-system-icon.cjs').register({app,report:log});
 store=new (require('./storage.cjs').Store)(app.getPath('userData'));
 if(isMac||isWindows){
  signedUpgradeStartup('account-keychain:begin');
  accountKeychain=new (require('./mouse-account-keychain.cjs').MouseAccountKeychain)({namespace:profileContext.namespace});await accountKeychain.ready;
  signedUpgradeStartup('account-keychain:end');
  const canAccount=()=>!privateMode?.current&&!privateMode?.busy&&(!exitController?.isClosing()||accountTransitionId!==null)&&(!accountProfileLocked||accountLogoutSync);
  signedUpgradeStartup('account-initialize:begin');
  accountClient=new (require('./mouse-account-client.cjs').MouseAccountClient)({directory:profileContext.control,origin:accountConfig.origin,serverPublicKey:accountConfig.serverPublicKey,getIdentity:getDeviceIdentity,keychain:accountKeychain,allowLoopback:!!test,
   protect:value=>{const {safeStorage}=require('electron');if(!safeStorage.isEncryptionAvailable())throw Error('Защищённое хранилище Mouse ID недоступно.');return safeStorage.encryptString(value);},unprotect:value=>observeStartupStorage('account:decrypt',()=>require('electron').safeStorage.decryptString(value)),canUse:canAccount,
   onState:state=>{state=workspaceRestore?.state(state)||state;if(welcomeWindow&&!welcomeWindow.isDestroyed())welcomeWindow.webContents.send('mouse:account-state',state);onboardingService?.emit();if(!privateMode?.current&&!privateMode?.busy&&win&&!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('mouse:account-state',state);},
   beforeAuthenticate:async(id)=>profileContext.assertActivation(id),
   onPrepareActivation:async(id)=>{workspaceRestore?.invalidate();return profileContext.activate(id);},
   onPasswordAuthenticated:async({accountId,password})=>{
    if(!isMac&&!isWindows)return;
    await require('./mouse-password-account.cjs').initializeAccountVault({account:accountClient,accountId,password,directory:profileContext.directory,vault:passwordVault,acceptSession:v=>{pendingSessionVault?.dispose();pendingSessionVault=v;},safeStorage:require('electron').safeStorage,isAllowed:canAccount,report:log});
   },
   beforeLogout:async()=>{pendingSessionVault?.dispose();pendingSessionVault=null;
    workspaceRestore?.invalidate();
    if(!win)return;
    await prepareDocuments();await flashService?.pause();connectionInbox?.clear();homeAccess?.cancel();accountProfileLocked=true;browser?.mouseDevTools?.closeAll();privateMode?.current?.browser?.mouseDevTools?.closeAll();passwordManager?.cancel('profile-lock');win?.hide();
    try{await accountSync?.stop();await flushCurrentProfile();}catch(error){accountProfileLocked=false;accountSync?.start();show();await releaseDocumentsUI();throw error;}
    // Publish the final lightweight edits before deleting credentials. The
    // hidden, locked shell cannot issue account operations while this native
    // request runs. Offline logout still completes; local edits remain saved.
    const id=accountClient.snapshot()?.accountId;
    if(id&&id===profileContext.active){
     accountLogoutSync=true;const finalSync=new (require('./mouse-config-sync.cjs').MouseConfigSync)({store,account:accountClient,canSync:()=>accountLogoutSync&&accountClient.snapshot()?.accountId===id});
     try{await require('./mouse-lifecycle.cjs').bounded(finalSync.tick(),3500,'Final account sync');}catch{log('MOUSE_ACCOUNT_FINAL_SYNC_DEFERRED');}
     finally{await finalSync.stop();accountLogoutSync=false;}
    }
   },
   onActivate:async(id)=>{
    // Account authentication binds ownership of the current live profile. It
    // never changes a Chromium path, imports cloud layouts or destroys pages.
    await profileContext.activate(id);
    const current=accountClient.localIdentity();if(!current||current.accountId!==id)throw Error('Вход в Mouse ID прерван.');
    if(profileService){const online=accountClient.snapshot();if(online)await profileService.acceptPresentation(online);}else await writeAccountPresentation(profileContext.directory,current);
    await onboardingService?.accountActivated(id);
    accountSync?.start();if(accountSync)await accountSync.tick();
   },
   onLogout:async()=>{
    if((isMac||isWindows)&&!win){await profileContext.select(null,{isolateGuest:true,freshGuest:true});relaunchAccount();app.exit(0);return;}
    // Credentials have already gone. Persist the clean guest selector before
    // another exit gate can fail; never reveal the signed-out profile again.
    try{await profileContext.select(null,{isolateGuest:true,freshGuest:true});}catch{log('MOUSE_ACCOUNT_SIGNOUT_SELECTOR_FAILED');if(!test)dialog.showErrorBox('Mouse ID','Вы вышли из аккаунта. Профиль закрыт, но не удалось сохранить переключение. Проверьте свободное место и запустите Mouse снова.');app.exit(1);return;}
    await exitController.request({beforeQuit:async()=>{relaunchAccount();}});
    if(!exitController.isClosing()){relaunchAccount();app.exit(0);}
   }
  });await accountClient.ready.catch(()=>log('MOUSE_ACCOUNT_STARTUP_UNAVAILABLE'));
  signedUpgradeStartup('account-initialize:end');
  // Finish a verified login whose credential write completed before an app or
  // OS interruption. The existing guest is still unowned and stays in place.
  if(profileContext.active===null&&accountClient.localIdentity())await profileContext.activate(accountClient.localIdentity().accountId);
  {
   const legacy=(await store.get('quadroPreferences')).quadroPreferences||{};
   onboardingService=new (require('./mouse-onboarding.cjs').MouseOnboarding)({directory:profileContext.control,account:accountClient,activeAccountId:profileContext.active,legacyLocale:legacy.locale,
    onState:state=>{if(privateMode?.current||privateMode?.busy)return;const target=welcomeWindow||win;if(target&&!target.isDestroyed()&&!target.webContents.isDestroyed())target.webContents.send('mouse:onboarding-state',state);},
    onGuest:async()=>{if(profileContext.active!==null)throw Error('Для выхода используйте «Выйти из аккаунта».');}});
   signedUpgradeStartup('onboarding:begin');const initial=await onboardingService.prepare();signedUpgradeStartup('onboarding:prepared');
   if(initial.required){
    const startupGate=require('./mouse-startup-gate.cjs');
    releaseStartupWindows=startupGate.holdStartupWindows(app);
    await startupGate.showStartupGate({electron:require('electron'),account:accountClient,onboarding:onboardingService,onWindow:value=>{welcomeWindow=value;},onReady:async gate=>{
     if(test&&process.argv.includes('--mouse-645-account-smoke')&&initial.blocked)await require(isMac&&app.getVersion()==='6.0.58'?'./mouse-658-account-smoke.cjs':'./mouse-645-account-smoke.cjs').recordStartupGuard({app,profileContext,accountState:accountClient.state(),gate,onboarding:onboardingService});
     if(test&&process.argv.includes('--mouse-647-welcome-smoke'))await require('./mouse-647-welcome-smoke.cjs')({app,gate,onboarding:onboardingService,profileContext});
     if(test&&!initial.blocked)await require(isMac&&['6.0.68','6.0.69','6.0.70','6.0.71','6.0.72','6.0.73','6.0.74','6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94','6.0.99','6.0.100','6.0.103','6.0.107','6.0.148','6.0.150','6.0.151','6.0.152','6.0.153','6.0.154','6.0.155','6.0.156','6.0.158','6.0.159','6.0.160','6.0.163','6.0.164','6.0.165','6.0.166','6.0.167','6.0.169','6.0.170','6.0.171','6.0.172','6.0.173','6.0.174','6.0.175','6.0.176','6.0.177','6.0.178','6.0.179','6.0.180','6.0.181','6.0.182','6.0.184','6.0.185','6.0.186','6.0.187','6.0.188','6.0.189','6.0.190','6.0.191','6.0.192','6.0.193','6.0.194','6.0.195','6.0.196','6.0.197','6.0.199','6.0.200','6.0.201','6.0.202','6.0.203','6.0.204','6.0.205','6.0.206','6.0.207'].includes(app.getVersion())?'./mouse-668-welcome-smoke.cjs':isMac&&app.getVersion()==='6.0.65'?'./mouse-665-welcome-smoke.cjs':isMac&&app.getVersion()==='6.0.64'?'./mouse-664-welcome-smoke.cjs':isMac&&app.getVersion()==='6.0.63'?'./mouse-663-welcome-smoke.cjs':isMac&&app.getVersion()==='6.0.62'?'./mouse-662-welcome-smoke.cjs':isMac&&app.getVersion()==='6.0.61'?'./mouse-660-welcome-smoke.cjs':isMac&&app.getVersion()==='6.0.59'?'./mouse-659-welcome-smoke.cjs':isMac&&app.getVersion()==='6.0.58'?'./mouse-658-welcome-smoke.cjs':'./mouse-656-welcome-smoke.cjs')({app,gate,onboarding:onboardingService,profileContext});
    }});
   }
  }
  // Restore this device's rooms before creating pages. Cached metadata may
  // update preferences, but never replaces an existing local working layout.
  if(profileContext.active){const sync=require('./mouse-config-sync.cjs'),data=await store.get(null),cached=data[sync.CACHE];if(cached?.accountId===profileContext.active&&cached.cloud&&cached.local){try{const restored=sync.restoreWorkspaceAtStartup(data,cached.local,cached.cloud);await store.set({...restored.data,[sync.CACHE]:{...cached,local:restored.baseline}});}catch{log('MOUSE_SYNC_CACHE_NOT_APPLIED');}}}
 }
 // Set Chromium's preference before any restored page makes its first request.
 // A fixed light Dock icon is independent of this website/UI preference.
 const startupPreferences=(await store.get('quadroPreferences')).quadroPreferences||{};
 nativeTheme.themeSource=startupPreferences.theme==='dark'?'dark':'light';
 // Owner requirement: Dock always uses the black mouse on white, irrespective of theme.
 const updateDock=()=>{const theme='light';if(isMac)app.dock.setIcon(path.join(__dirname,'icons/mouse-browser-'+theme+'.png'));updateDock.appliedTheme=theme;};updateDock();
 nativeTheme.on('updated',updateDock);app.on('will-quit',()=>nativeTheme.removeListener('updated',updateDock));
 // Create genuinely untitled from the outset: roundedCorners=true otherwise
 // retains AppKit Titled even for frame:false and creates a fullscreen blank bar.
 // The native module rounds the normal root view, without changing style masks.
 const mainWindow=options=>(isMac||isWindows)?require('./mouse-main-window.cjs').createMainWindow(require('electron'),options):new BrowserWindow(options);
 const initialWindowBounds=isMac?require('./mouse-main-window.cjs').initialMacBounds(require('electron').screen.getPrimaryDisplay().workArea):{width:1440,height:960,minWidth:800,minHeight:600};
 win=mainWindow({title:'Mouse',...initialWindowBounds,show:false,backgroundColor:nativeTheme.shouldUseDarkColors?'#10151e':'#f3f5f9',frame:false,fullscreenable:true,roundedCorners:!isMac,icon:path.join(__dirname,'icons/mouse-browser-light.png'),autoHideMenuBar:!isMac,kiosk:false,simpleFullscreen:false,alwaysOnTop:false,webPreferences:{preload:path.join(__dirname,'mouse-preload.cjs'),additionalArguments:[...(isMac&&['6.0.68','6.0.69','6.0.70','6.0.71','6.0.72','6.0.73','6.0.74','6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94','6.0.99','6.0.100','6.0.103','6.0.107','6.0.148','6.0.150','6.0.151','6.0.152','6.0.153','6.0.154','6.0.155','6.0.156','6.0.158','6.0.159','6.0.160','6.0.163','6.0.164','6.0.165','6.0.166','6.0.167','6.0.169','6.0.170','6.0.171','6.0.172','6.0.173','6.0.174','6.0.175','6.0.176','6.0.177','6.0.178','6.0.179','6.0.180','6.0.181','6.0.182','6.0.184','6.0.185','6.0.186','6.0.187','6.0.188','6.0.189','6.0.190','6.0.191','6.0.192','6.0.193','6.0.194','6.0.195','6.0.196','6.0.197','6.0.199','6.0.200','6.0.201','6.0.202','6.0.203','6.0.204','6.0.205','6.0.206','6.0.207'].includes(app.getVersion())?['--mouse-home-link']:[]),'--mouse-version='+app.getVersion(),...(test?['--mouse-test']:[])],nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,webviewTag:false}});
 let settingsOverlay=null,chromeMaterial=null;if(isMac||isWindows)settingsOverlay=require('./mouse-settings-overlay.cjs').install({win,ipcMain,trusted,theme:()=>nativeTheme.shouldUseDarkColors?'dark':'light',material:()=>chromeMaterial?.active===true,paintCorners:rects=>isMac?require('./mouse-native-menu.node').paneCorners(rects):require('./mouse-platform.node').paneCorners(win.getNativeWindowHandle(),rects),activeBrowser:()=>privateMode?.current?.browser||browser});
 if(isMac)chromeMaterial=require('./mouse-chrome-material.cjs').install({win,nativeTheme,backgroundChanged:()=>settingsOverlay.backgroundChanged(),notify:state=>{if(!win.webContents.isDestroyed())win.webContents.send('mouse:material-state',state);},report:log});
 if(isMac)require('./mouse-color-picker.cjs').install({ipcMain,trusted,win,clipboard:require('electron').clipboard,pickColor:()=>require('./mouse-native-menu.node').pickColor(),context:()=>privateMode?.current||profileContext.directory,available:()=>!accountProfileLocked&&!privateMode?.busy&&!exitController?.isClosing()});
 if(test)win.mouseDockThemeForTest=()=>updateDock.appliedTheme;
 exitController=require('./mouse-lifecycle.cjs').install({app,win,log,prepare:async()=>{await prepareDocuments();if(isMac)await require('./record.cjs').shutdown(win)},onError:error=>{if(accountProfileLocked)return;if(!privateMode?.busy)void releaseDocumentsUI();if(!test&&error.code!=='MOUSE_DOCUMENT_CANCEL')dialog.showErrorBox('Mouse Browser — данные не сохранены','Браузер оставлен открытым. Повторите выход после устранения ошибки: '+error.message)},canShowOnError:()=>!accountProfileLocked,flush:flushCurrentProfile});
 releaseStartupWindows?.();releaseStartupWindows=null;
 win.on('closed',()=>log('MOUSE_WINDOW_CLOSED'));
 app.on('will-quit',()=>log('MOUSE_APP_QUIT'));
 win.on('leave-full-screen',()=>log('MOUSE_LEFT_FULLSCREEN'));
 paneFocus=new (require('./mouse-pane-focus.cjs').PaneFocus)({win,restore:()=>{if(!win.isDestroyed())win.webContents.send('mouse:menu','restore-pane')}});
 const setWindowFullscreen=value=>isMac?paneFocus.setWindowFullscreen(value):win.setFullScreen(value);
 const toggleWindowFullscreen=()=>win.mouseHtmlFullscreen?.active?win.mouseHtmlFullscreen.requestExit():isMac?paneFocus.toggleWindowFullscreen():win.setFullScreen(!win.isFullScreen());
 const flashEnabled=isMac||isWindows;
 const connectionOptions={electron:require('electron'),identity:getDeviceIdentity,account:accountClient,connectionDirectory:path.join(app.getPath('userData'),'mouse-connections'),
  getLocale:()=>desktopService?.bank?.preferences().locale||startupPreferences.locale||'en',canOpen:()=>!privateMode?.current&&!privateMode?.busy&&!accountProfileLocked&&!exitController.isClosing(),
  broker:test&&process.env.MOUSE_FLASH_BROKER||serviceConfig.broker,stunServers:test&&process.env.MOUSE_FLASH_STUN?process.env.MOUSE_FLASH_STUN.split(',').map(x=>x.trim()).filter(Boolean):serviceConfig.stunServers,allowLoopback:!!test,
  openSurface:async surface=>{if(surface==='files'){show();win.webContents.send('mouse:menu','flash');return{ok:true};}throw Error('Неизвестное окно подключения.');}};
 if(flashEnabled)flashService=new (require('./mouse-flash.cjs').FlashService)({...connectionOptions,directory:path.join(app.getPath('userData'),'mouse-flash'),
  getDownloadDirectory:()=>app.getPath('downloads'),onDownload:event=>libraryService?.recordNativeDownload(event),onReceivedFiles:async events=>{if(!libraryService)throw Error('Загрузки сейчас недоступны.');await libraryService.recordReceivedFiles(events);}});
 if(isMac){
  const alerted=new Map();
  connectionInbox=new (require('./mouse-flash-inbox.cjs').ConnectionInbox)({provider:accountClient,getIdentity:getDeviceIdentity,directory:connectionOptions.connectionDirectory,broker:connectionOptions.broker,
   canUse:connectionOptions.canOpen,canListen:()=>connectionOptions.canOpen()&&!win.isDestroyed(),
   openSurface:connectionOptions.openSurface,emit:value=>{
    if(win.isDestroyed()||win.webContents.isDestroyed())return;
    win.webContents.send('mouse:connection-requests',value);
    const {Notification}=require('electron');
    for(const item of value.incoming||[]){
      if(alerted.has(item.requestId))continue;
      alerted.set(item.requestId,item.expiresAt);
      if(win.isFocused()||!Notification.isSupported())continue;
      const note=new Notification({title:'Флэш',body:item.peer.name+(item.intent==='receive'?' просит отправить файлы':' хочет отправить вам файлы')});
      note.on('click',()=>{if(connectionOptions.canOpen()&&Date.now()<item.expiresAt)show()});
      note.show();
    }
    for(const [id,expires] of alerted)if(expires<=Date.now())alerted.delete(id);
   }});
  ipcMain.handle('mouse:connection-inbox',(event,action,payload)=>{trusted(event);return connectionInbox.call(action,payload);});
  connectionInbox.start();app.once('will-quit',()=>connectionInbox.dispose());
 }
 if(isMac||isWindows)profileService=new (require('./mouse-profile.cjs').MouseProfile)({directory:path.join(app.getPath('userData'),'mouse-profile'),electron:require('electron'),window:win,canUse:()=>!privateMode?.current&&!privateMode?.busy&&!exitController.isClosing()&&!accountProfileLocked,flashAvailable:()=>!!flashService,serverPublicKey:accountConfig.serverPublicKey,getIdentity:getDeviceIdentity,getLocalIdentity:()=>{const identity=accountClient.localIdentity();return identity?.accountId===profileContext.active?identity:null;},
  avatarCatalog:require('./mouse-avatar-catalog.cjs').createAvatarCatalog(),
  getAvatarAccess:async()=>{const current=accountClient.snapshot();if(!current||current.accountId!==profileContext.active)return{authenticated:false};return{authenticated:true,access:await accountClient.request('GET','/avatars',undefined,{expectedAccountId:current.accountId})};},
  selectAvatarPreset:async(item)=>{const current=accountClient.snapshot();if(!current){if(profileContext.active!==null)throw Error('Войдите в Mouse ID, чтобы изменить Мауса.');return null;}if(current.accountId!==profileContext.active)throw Error('Сначала завершите вход в Mouse ID.');return accountClient.selectAvatarPreset(item.presetId,{expectedAvatarHash:item.sha256});}});
 if(profileService){
  const accountExport=require('./mouse-account-export.cjs').create({client:accountClient,clipboard:require('electron').clipboard,getDirectory:()=>app.getPath('downloads'),onDownload:event=>{if(!libraryService?.recordNativeDownload(event))throw Error('Загрузки сейчас недоступны.');},isAvailable:()=>!privateMode?.current&&!privateMode?.busy&&!exitController.isClosing()&&!accountProfileLocked});
  if(['6.0.65','6.0.66','6.0.67','6.0.68','6.0.69','6.0.70','6.0.71','6.0.72','6.0.73','6.0.74','6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94','6.0.99','6.0.100','6.0.103','6.0.107','6.0.148','6.0.150','6.0.151','6.0.152','6.0.153','6.0.154','6.0.155','6.0.156','6.0.158','6.0.159','6.0.160','6.0.163','6.0.164','6.0.165','6.0.166','6.0.167','6.0.169','6.0.170','6.0.171','6.0.172','6.0.173','6.0.174','6.0.175','6.0.176','6.0.177','6.0.178','6.0.179','6.0.180','6.0.181','6.0.182','6.0.184','6.0.185','6.0.186','6.0.187','6.0.188','6.0.189','6.0.190','6.0.191','6.0.192','6.0.193','6.0.194','6.0.195','6.0.196','6.0.197','6.0.199','6.0.200','6.0.201','6.0.202','6.0.203','6.0.204','6.0.205','6.0.206','6.0.207'].includes(app.getVersion()))workspaceRestore=new (require('./mouse-665-workspace-restore.cjs').MouseWorkspaceRestore)({context:profileContext,account:accountClient,
   canUse:()=>!privateMode?.current&&!privateMode?.busy&&!win.isDestroyed(),confirm:options=>dialog.showMessageBox(win,options),
   transition:require('./mouse-665-workspace-restore.cjs').createWorkspaceRestoreTransition({exitController,canSwitch:()=>!accountProfileLocked,
    lock:()=>{homeAccess?.cancel();accountProfileLocked=true;},stop:()=>accountSync?.stop(),relaunch:relaunchAccount,
    resume:async()=>{accountProfileLocked=false;accountSync?.start();show();await releaseDocumentsUI();}})});
  let profileEditing=false;
  ipcMain.handle('mouse:profile',async(event,action,payload={})=>{
   trusted(event);
   if(action==='avatar-catalog')return profileService.call(action,payload);
   if(action==='state'){
    // Refresh/login responses already carry a verified presentation. Adopt it
    // without replacing live forms, windows, or the profile's onboarding mark.
    if(!profileEditing){await profileService.ready;const current=accountClient.snapshot();if(current?.accountId===profileContext.active&&JSON.stringify(current.certificate)!==JSON.stringify(profileService.value.certificate))await profileService.acceptPresentation(current);}
    return profileService.call(action,payload);
   }
   if(profileEditing)throw Error('Дождитесь сохранения профиля.');profileEditing=true;
   try{const state=await profileService.call(action,payload);if(['set','choose-avatar','remove-avatar'].includes(action)&&!state.canceled&&accountClient.snapshot()){const owner=accountClient.snapshot().accountId;
    try{await accountClient.updateProfile(state);await profileService.acceptCertificate(accountClient.snapshot().certificate);}
    catch(error){
     if(accountClient.snapshot()?.accountId!==owner||owner!==profileContext.active||!state.localSignedIn||state.mouseId!==owner)throw error;
     const saved=await profileService.state();
     if(saved.mouseId!==owner||saved.avatar!==state.avatar||saved.name!==state.name)throw error;
     return {...saved,syncPending:true};
    }}return profileService.state();}
   finally{profileEditing=false;}
  });
  const control=new (require('./mouse-account-control.cjs').ControlClient)(accountClient,{
    allowed:()=>!privateMode?.current&&!privateMode?.busy&&!exitController?.isClosing()&&!accountProfileLocked,
    published:()=>startService?.refreshRecommendations?.()
  });
  controlLifecycle=require('./mouse-control-lifecycle.cjs').installControlLifecycle({control,win,powerMonitor:require('electron').powerMonitor,app,entry});
  let paymentWindow=null;
  ipcMain.handle('mouse:account',async(event,action,payload={})=>{trusted(event);if((exitController.isClosing()||accountProfileLocked)&&action!=='state')throw Error('Переключение профиля уже выполняется.');if(typeof action!=='string'||!payload||typeof payload!=='object'||Array.isArray(payload)||Buffer.byteLength(JSON.stringify(payload))>(action==='control-edit'?1052672:16384))throw Error('Некорректный запрос Mouse ID');
   if(action==='developer-grant'||action==='developer-status'||action==='developer-checkout'){
    const id=accountClient.snapshot()?.accountId;
    if(!id||id!==payload.accountId||accountClient.recoveryPending||profileContext.active!==id)throw Error('Проверьте Mouse ID.');
    const options={expectedAccountId:id};
    if(action==='developer-grant'){
     if(id!==1||!Number.isSafeInteger(payload.target)||payload.target<1)throw Error('Mouse ID');
     return accountClient.request('POST','/developer/grant',{target:payload.target},options);
    }
    if(action==='developer-status')return accountClient.request('GET','/developer',undefined,options);
    const result=await accountClient.request('POST','/developer/checkout',{email:payload.email},options);
    const url=new URL(result.paymentUrl);
    if(url.protocol!=='https:'||url.username||url.password||url.port||!/(^|\.)lava\.top$/.test(url.hostname))throw Error('Некорректная ссылка на оплату.');
    if(accountClient.snapshot()?.accountId!==id||profileContext.active!==id||accountProfileLocked||exitController.isClosing())throw Error('Mouse ID changed');
    const parent=BrowserWindow.fromWebContents(event.sender);
    if(!parent||parent.isDestroyed())throw Error('Window closed');
    if(paymentWindow&&!paymentWindow.isDestroyed())paymentWindow.destroy();
    const popup=new BrowserWindow({parent,modal:true,width:480,height:740,show:false,title:'Mouse Store · Lava.top',
     autoHideMenuBar:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,
      partition:'lava-'+require('node:crypto').randomUUID(),devTools:false,webviewTag:false}});
    paymentWindow=popup;
    popup.once('closed',()=>{if(paymentWindow===popup)paymentWindow=null;});
    const wc=popup.webContents;
    wc.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
    wc.session.setPermissionCheckHandler(()=>false);
    wc.session.on('will-download',e=>e.preventDefault());
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    const guard=(e,destination)=>{
     try{const u=new URL(destination);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/(^|\.)lava\.top$/.test(u.hostname))return;}catch{}
     e.preventDefault();
     if(!popup.isDestroyed())popup.destroy();
     void shell.openExternal(url.href);
    };
    wc.on('will-navigate',guard);
    wc.on('will-redirect',(e,to,_inPlace,isMain)=>{if(isMain)guard(e,to);});
    popup.setMenu(null);
    try{await popup.loadURL(url.href);if(!popup.isDestroyed())popup.show();}
    catch(error){if(!popup.isDestroyed()){popup.destroy();throw error;}}
    return {opened:true};
   }

    if(action.startsWith('control-'))return control.run(action,payload);
    if(['register','login','logout','unlock','recover'].includes(action))control.close();
    if(workspaceRestore&&action==='workspace-history'){if(Object.keys(payload).length)throw Error('Некорректный список рабочих областей');return workspaceRestore.list();}if(workspaceRestore&&action==='restore-workspace')return workspaceRestore.request(payload);if(['register','login','unlock','recover','logout','cancel'].includes(action))workspaceRestore?.invalidate();if(['copy-recovery','download-recovery'].includes(action))return accountExport.run(action);if(action==='sync-now'){await accountClient.restore();const id=accountClient.localIdentity()?.accountId;if(!id||profileContext.active!==id)throw Error('Войдите в Mouse ID.');if(accountSync)await accountSync.tick();return workspaceRestore?.state(accountClient.state())||accountClient.state();}try{const value=await accountClient.operation(action,payload,action==='register'?await profileService.state():{});return workspaceRestore?.result(value)||value;}catch(error){if(error.code==='ACCOUNT_SIGNOUT_BLOCKED'){accountProfileLocked=false;accountSync?.start();show();await releaseDocumentsUI();}throw error;}});
  ipcMain.handle('mouse:open-flash',event=>{trusted(event);win.webContents.send('mouse:menu','flash');return{ok:true};});
  ipcMain.handle('mouse:flash-panel',async(event,action,payload={})=>{trusted(event);if(!flashService||privateMode?.current||privateMode?.busy||exitController.isClosing())throw Error('Флэш недоступен в этом режиме.');if(action==='close'){flashPanelWanted=false;flashService.setPanelVisible(false);return{ok:true};}if(!['open','bounds'].includes(action))throw Error('Неизвестное действие Флэш');flashPanelWanted=payload.visible!==false;const theme=payload.theme==='dark'?'dark':'light';if(action==='open')await flashService.open({parentWindow:win,bounds:payload.bounds,theme});else{flashService.setPanelBounds(payload.bounds);flashService.setAppearance(theme);}flashService.setPanelVisible(flashPanelWanted&&!overlayGate?.blocked);return{ok:true};});
 }
 const openFlash=()=>{if(flashService&&!win.isDestroyed())win.webContents.send('mouse:menu','flash');};
 if(flashService)app.once('will-quit',()=>void flashService.dispose());
 const send=name=>{if(name==='close-tab'&&homeAccess?.closeFocusedLogin?.())return;show();if(win.webContents.getURL()===entry)win.webContents.send('mouse:menu',name)};
 const focusAddress=()=>{
  const active=privateMode?.current?.browser||browser;
  const focusedSide=active&&[...active.tabs.values()].some(t=>t.lane==='side'&&!t.previewOf&&t.visible&&!t.view.webContents.isDestroyed()&&t.view.webContents.isFocused());
  if(focusedSide&&!win.isDestroyed())win.webContents.focus();
  send(focusedSide?'ai-address':'address');
 };
 const developerToolsAvailable=()=>!privateMode?.busy&&!accountProfileLocked&&!exitController?.isClosing()&&!win.isDestroyed()&&!win.webContents.isDestroyed()&&win.webContents.getURL()===entry;
 const developerToolsMenu=require('./mouse-devtools.cjs').menuItem({getBrowser:()=>privateMode?.current?.browser||browser,isAvailable:developerToolsAvailable});
 Menu.setApplicationMenu(Menu.buildFromTemplate([
  isMac?{label:'Mouse',submenu:[{role:'about'},{label:'Остановить запись и вернуть Mouse',accelerator:'Command+Option+Shift+S',click:()=>require('./record.cjs').recover(win)},{label:'Проверить обновление…',click:()=>send('updates')},{label:'Микрофон…',click:()=>void browser?.mouseMicrophone?.settings()},{type:'separator'},{role:'services'},{type:'separator'},{role:'hide'},{role:'hideOthers'},{role:'unhide'},{type:'separator'},{role:'quit'}]}:{label:isWindows?'Mouse':'Mouse Browser',submenu:[{label:isWindows?'О Mouse':'О Mouse Browser',role:'about'},{label:'Проверить обновление…',click:()=>send('updates')},{type:'separator'},{label:'Завершить браузер',accelerator:'Ctrl+Q',click:()=>void exitController.request()}]},
  {label:'Файл',submenu:[...(flashEnabled?[{label:'Флэш — отправить и принять файлы…',click:openFlash},{type:'separator'}]:[]),{label:'Открыть документ…',accelerator:'CommandOrControl+O',click:()=>send('open-document')},{label:'Открыть видео WebM…',click:async()=>{const v=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'WebM',extensions:['webm']}]});if(!v.canceled)queuePDF(v.filePaths)}},{type:'separator'},...(isMac?[{label:'Снимок меню через 4 секунды',click:()=>{if(!globalCapture||globalCapture.busy)return;clearTimeout(globalCapture.delayedMenu);globalCapture.delayedMenu=setTimeout(()=>{if(!win.isDestroyed()&&!globalCapture.disposed&&!accountProfileLocked&&win.isVisible())void globalCapture.request()},4000)}}]:[]),{label:isMac?'Скриншот экрана Mac · ⌃A':'Скриншот экрана · Ctrl+Alt+S',click:()=>void globalCapture?.request()},{label:isMac?'Скриншот окон Дома':'Скриншот окон браузера',click:()=>send('screenshot')},{label:'Инкогнито / обычный режим',accelerator:'CommandOrControl+Shift+N',click:()=>send('privacy')},{label:isMac?'Новая комната':'Новый рабочий стол',accelerator:'CommandOrControl+N',click:()=>send('new-desktop')},{label:'Новое окно',accelerator:'CommandOrControl+T',click:()=>send('new-tab')},{label:'Адрес страницы',accelerator:'CommandOrControl+L',click:focusAddress},{label:'Вернуть закрытое окно',accelerator:'CommandOrControl+Shift+T',click:()=>send('reopen')},{label:'Новое окно в раскладке',accelerator:'CommandOrControl+Alt+T',click:()=>send('split-x')},{label:'Закрыть окно',accelerator:'CommandOrControl+W',click:()=>send('close-tab')}]},
  {label:'Правка',submenu:[{role:'undo'},{role:'redo'},{type:'separator'},{role:'cut'},{role:'copy'},{role:'paste'},{role:'pasteAndMatchStyle'},{role:'selectAll'}]},
  {label:'Вид',submenu:[{label:'Разрешения сайтов…',accelerator:'CommandOrControl+Shift+,',click:()=>browser?.sitePermissions?.settings()},{label:'Обновить страницу',accelerator:'CommandOrControl+R',click:()=>send('reload')},developerToolsMenu,{label:'Показать / скрыть ИИ',accelerator:'CommandOrControl+Shift+I',click:()=>send('ai')},{label:'Сменить тему',click:()=>send('theme')},{type:'separator'},{label:'Масштаб всех окон: 100%',accelerator:'CommandOrControl+0',click:()=>send('zoom-reset')},{label:'Увеличить все окна',accelerator:'CommandOrControl+Plus',click:()=>send('zoom-in')},{label:'Уменьшить все окна',accelerator:'CommandOrControl+-',click:()=>send('zoom-out')},{type:'separator'},isMac?{label:'Полный экран',accelerator:'Control+Command+F',click:(_item,focused)=>{if(focused&&focused!==win){focused.setFullScreen(!focused.isFullScreen());return;}toggleWindowFullscreen();}}:{role:'togglefullscreen',...(isWindows?{accelerator:'F11'}:{})}]},
  {label:'История',submenu:[{label:'Показать историю',accelerator:'CommandOrControl+Y',click:()=>send('history')},{label:'Сохранённые запросы',click:()=>send('searches')},{label:'Закладки',accelerator:'CommandOrControl+Alt+B',click:()=>send('bookmarks')},{label:'Добавить закладку',accelerator:'CommandOrControl+D',click:()=>send('bookmark')},{label:'Загрузки',accelerator:'CommandOrControl+Shift+J',click:()=>send('downloads')}]},
  {label:'Окно',submenu:isMac?[{role:'minimize'},{role:'zoom'},{type:'separator'},{role:'front'}]:[{role:'minimize'},{label:'Развернуть / восстановить',click:()=>{if(win.isMaximized())win.unmaximize();else win.maximize();}}]}
 ]));
 // No menu-bar status item: the Dock icon and native application menu are sufficient.
 app.setAboutPanelOptions({applicationName:isMac||isWindows?'Mouse':'Mouse Browser',applicationVersion:app.getVersion(),copyright:isMac||isWindows?'Mouse · mouse.black':'Mouse Browser · mouse.black',credits:isMac?'mouse.black · macOS Apple Silicon':isLinux?'mouse.black · Linux x64':'mouse.black · Windows x64'});
 session.defaultSession.setPermissionRequestHandler((_wc,_p,callback)=>callback(false));
 adBlockExceptions=await new (require('./mouse-adblock-exceptions.cjs').AdBlockExceptions)({store,isPrivate:()=>!!(privateMode?.current||privateMode?.busy),report:log,notify:state=>{if(!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('mouse:adblock-exceptions-state',state);}}).initialize();
 adBlock=new (require('./mouse-adblock.cjs').MouseAdBlock)({directory:path.join(app.getPath('userData'),'mouse-adblock'),exceptions:adBlockExceptions,isPrivate:()=>!!(privateMode?.current||privateMode?.busy),getWebContents:id=>require('electron').webContents.fromId(id),report:log,
  notify:state=>{if(!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('mouse:adblock-state',state);}});
 settingsService=await require('./mouse-settings.cjs').install({store,win,ipcMain,trusted,isPrivate:()=>!!(privateMode?.current||privateMode?.busy),onChange:values=>{adBlock.setEnabled(values.blockAds);browser?.mousePageTheme?.setEnabled(values.syncWebsiteTheme);}});
 await adBlock.initialize(settingsService.state().blockAds);
 adBlock.attach(session.defaultSession);
 function happRoute(hosts){
  const profile={Name:'Mouse Direct',GlobalProxy:'true',DirectSites:hosts.map(h=>'domain:'+h),
   DirectIp:['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16','169.254.0.0/16','224.0.0.0/4','255.255.255.255'],
   ProxySites:[],ProxyIp:[],BlockSites:[],BlockIp:[],DomainStrategy:'AsIs',FakeDNS:'false',
   RemoteDNSType:'DoH',RemoteDNSDomain:'https://cloudflare-dns.com/dns-query',RemoteDNSIP:'1.1.1.1',
   DomesticDNSType:'DoH',DomesticDNSDomain:'https://dns.google/dns-query',DomesticDNSIP:'8.8.8.8',
   DnsHosts:{'cloudflare-dns.com':'1.1.1.1','dns.google':'8.8.8.8'},Geoipurl:'',Geositeurl:''};
  return 'happ://routing/onadd/'+Buffer.from(JSON.stringify(profile)).toString('base64');
 }
 ipcMain.handle('mouse:happ-route',async(event,mode,names)=>{
  trusted(event);
  if(accountProfileLocked||privateMode?.current||privateMode?.busy||!['open','copy','rules'].includes(mode)||!Array.isArray(names)||!names.length||names.length>100)throw Error('Invalid routing request');
  for(const host of names)if(typeof host!=='string'||host.length>253||!host.includes('.')||/\.\d+$/.test(host)||host.split('.').some(s=>!/^([a-z0-9]|[a-z0-9][a-z0-9-]{0,61}[a-z0-9])$/.test(s)))throw Error('Invalid domain');
  const data=mode==='rules'?names.map(h=>'domain:'+h).join('\n'):happRoute(names);
  if(mode==='open'){
   try{await require('electron').shell.openExternal(data);return 'opened';}catch{}
  }
  const clip=require('electron').clipboard;
  clip.writeText(data);
  if(clip.readText()!==data)throw Error('Clipboard unavailable');
  return mode==='rules'?'rules':'copied';
 });
 ipcMain.handle('mouse:adblock-state',event=>{trusted(event);return adBlock.state();});
 require('./mouse-adblock-subscriptions-ipc.cjs').install({ipcMain,trusted,service:adBlock,isPrivate:()=>!!(privateMode?.current||privateMode?.busy)});
 app.once('will-quit',()=>adBlock.dispose());
 win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 win.webContents.on('will-navigate',(e,url)=>{if(url!==entry)e.preventDefault()});
 browser=new (require('./browser.cjs').BrowserWorkspace)(win,store);browser.mouseRoundedPanes=true;browser.mouseTrackPage=(wc,tab)=>{adBlock.track(wc);passwordManager?.track(wc,tab);homeAccess?.track(wc,tab);};
 browser.mouseDevToolsAvailable=()=>developerToolsAvailable()&&!privateMode?.current;
 require('./mouse-devtools.cjs').installShell({win,getBrowser:()=>privateMode?.current?.browser||browser,isAvailable:developerToolsAvailable});
 browser.sitePermissions=require('./mouse-site-permissions.cjs').create({browser,win,electron:require('electron'),available:()=>!privateMode?.current&&!privateMode?.busy&&!accountProfileLocked&&!exitController?.isClosing()});
 ipcMain.handle('mouse:site-permissions',(event,target)=>{
  trusted(event);
  if(target==null){browser.sitePermissions.settings();return;}
  const tab=browser.tabs.get(target.id)||browser.providers.get(target.id);
  const wc=tab?.view?.webContents;
  if(!wc||wc.isDestroyed()||wc.getURL()!==target.url)throw Error('Страница изменилась. Откройте меню ещё раз.');
  const item=browser.sitePermissions.item(wc);
  if(!item)throw Error('Откройте сайт по HTTPS в обычном окне.');
  Menu.buildFromTemplate(item.submenu).popup({window:win});
 });
 if(isMac)browser.mouseMicrophone=require('./mouse-microphone.cjs').createMicrophone({electron:require('electron'),browser,win,available:()=>!privateMode?.current&&!privateMode?.busy&&!accountProfileLocked&&!exitController?.isClosing()});
 const htmlFullscreen=require('./mouse-html-fullscreen.cjs').install({win,browser,paneFocus,getBrowser:()=>privateMode?.current?.browser||browser,isAvailable:()=>!privateMode?.busy&&!accountProfileLocked&&!exitController?.isClosing()});
 if(isMac||isWindows){
  const passwordAccess=()=>!privateMode?.current&&!privateMode?.busy&&!exitController?.isClosing()&&!accountProfileLocked;
  localAuth=new (require('./mouse-local-auth.cjs').LocalAuth)({namespace:app.getPath('userData'),isAllowed:passwordAccess});
  passwordVault=new (require('./mouse-password-vault.cjs').PasswordVault)({file:path.join(app.getPath('userData'),'mouse-credentials.enc'),namespace:app.getPath('userData'),accountId:profileContext.active,deviceSave:true,safeStorage:require('electron').safeStorage,localAuth,isAllowed:passwordAccess,onChange:()=>void passwordManager?.changed()});
  try{await passwordVault.init();
   if(pendingSessionVault && accountClient.snapshot()?.accountId===profileContext.active && passwordAccess())
    await passwordVault.resumeLogin(pendingSessionVault,()=>accountClient.snapshot()?.accountId===profileContext.active && passwordAccess());
  }catch{log('MOUSE_PASSWORD_VAULT_UNAVAILABLE');}finally{pendingSessionVault?.dispose();pendingSessionVault=null;}
  passwordManager=new (require('./mouse-password-manager.cjs').PasswordManager)({currentAccount:()=>accountClient?.localIdentity()?.accountId??null,vault:passwordVault,win,browser,ipcMain,trusted,powerMonitor:require('electron').powerMonitor,clipboard:require('electron').clipboard,isPrivate:()=>!passwordAccess(),
   bindAccount:(args,guard)=>require('./mouse-password-account.cjs').bindAccountVault({vault:passwordVault,account:accountClient,accountId:profileContext.active,password:args.password,auth:args.auth,guard})});
  void passwordManager.changed();app.once('will-quit',()=>{passwordManager.dispose();localAuth.dispose();});
 }
browser.mouseAdBlockExceptions=adBlockExceptions;browser.mouseAdBlockEnabled=()=>adBlock.enabled;
 adBlock.attach(browser.session);
 require('./mouse-page-tone.cjs').install(browser,{report:log});
 require('./mouse-page-theme.cjs').install(browser,{ipcMain,enabled:settingsService.state().syncWebsiteTheme,report:log});
 if(isMac||isWindows){browser.mouseCornerMask=rects=>settingsOverlay.cornerMask(rects,browser);}
 else if(isLinux)require('./mouse-linux-corners.cjs').install(win,browser);
 require('./mouse-stability.cjs').installWorkspace(browser,{report:log});
 require('./mouse-637-sidebar-dim.cjs').install(browser,{report:log});
 require('./mouse-646-sidebar.cjs').install(browser,{onDismiss:kind=>{if(!win.isDestroyed())win.webContents.send('mouse:sidebar-dismiss',kind);},isBlocked:()=>!!overlayGate?.blocked});
 overlayGate=new (require('./mouse-overlays.cjs').OverlayGate)(browser,win);
 // Only unobstructed, live guest views may be sampled by an authorised Home action.
 browser.mouseCanCaptureRoom=()=>!privateMode?.current&&!privateMode?.busy&&!accountProfileLocked&&
  !exitController.isClosing()&&!overlayGate.blocked&&!settingsOverlay?.opened&&!flashPanelWanted&&
  !win.isDestroyed()&&!win.webContents.isDestroyed()&&win.webContents.getURL()===entry;
 const hideNativePages=overlayGate.hide.bind(overlayGate);overlayGate.hide=()=>{flashService?.setPanelVisible(false);return hideNativePages();};
 ipcMain.handle('mouse:overlay',(e,state)=>{trusted(e);const result=overlayGate.set(state,e.senderFrame);flashService?.setPanelVisible(flashPanelWanted&&!result.blocked&&!privateMode?.current&&!privateMode?.busy);return result;});
 const extensionsAvailable=()=>!privateMode?.current&&!privateMode?.busy&&!win.isDestroyed()&&!exitController?.isClosing();
 const notifyExtensions=()=>{browser.mouseTranslation?.refresh();if(!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('mouse:extensions-changed');};
 const extensions=require('./mouse-extensions.cjs').createMouseExtensions({session:browser.session,dialog,win,
  storage:path.join(app.getPath('userData'),'mouse-local-extensions'),isAvailable:extensionsAvailable,onUnload:id=>browser.closeManagedExtension(id),onChanged:notifyExtensions});
 // Register the store preload before restored pages load. Extension background
 // workers start later, after the desktop bank can assign their welcome tabs.
 const extensionCompat=require('./mouse-extension-compat.cjs').installExtensionCompatibility({browser,win,dialog,isAvailable:extensionsAvailable,onChanged:notifyExtensions,
  onSelect:state=>{if(!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('mouse:extension-tab',state);}});
 browser.mouseExtensionContextMenu=(wc,params)=>extensionCompat.contextMenu(wc,params);
 browser.mouseTranslation=require('./mouse-page-translation.cjs').createPageTranslation({
  browser,extensions,available:()=>extensionsAvailable()&&!accountProfileLocked,
  locale:()=>desktopService?.preferences?.().locale||startupPreferences.locale||'en'
 });
 ipcMain.handle('mouse:translate-page',(event,request)=>{
  trusted(event);
  return browser.mouseTranslation.respond(request);
 });
 const webStore=require('./mouse-web-store.cjs').installMouseWebStore({app,browser,win,ipcMain,dialog,extensions,isAvailable:extensionsAvailable,onChanged:notifyExtensions});
 app.once('will-quit',()=>{webStore.dispose();extensionCompat.suspend();extensionCompat.dispose();});
 await browser.initNetwork();
 const recorderDownload=event=>libraryService?.recordNativeDownload(event);
 ipcMain.handle('mouse:record-action',(e,action)=>{trusted(e);return require('./record.cjs').action(win,action)});
 ipcMain.handle('mouse:record-open',e=>{trusted(e);return require('./record.cjs').open(win,recorderDownload)});
 browser.mouseRecordCommand=(id,check,value)=>require('./record.cjs').command(win,recorderDownload,id,check,value);
 globalCapture=await new (require('./mouse-global-capture.cjs').GlobalCapture)({electron:require('electron'),app,mainWindow:win,store,trusted,entryDirectory:__dirname,test,platform:process.platform}).init();
 require('./mouse-shell.cjs').install({win,browser,ipcMain,trusted,send,test,captureScreen:()=>globalCapture.request()});
 if(isMac)globalCapture.installNativePriority();
 localCaptures=await require('./mouse-local-captures.cjs').install({e:require('electron'),app,win,store,ipcMain,trusted,isPrivate:()=>!!(privateMode?.current||privateMode?.busy),test});
 app.once('will-quit',()=>void localCaptures.dispose());
 if(isMac){notebookService=await require('./mouse-notebook.cjs').install({app,win,e:require('electron'),ipcMain,trusted,archive:localCaptures.archive,homeShell:()=>browser.mouseDesktops?.homeShell,isPrivate:()=>!!(privateMode?.current||privateMode?.busy)});app.once('will-quit',()=>void notebookService.dispose().catch(error=>log('NOTEBOOK_CLOSE_FAILED '+error.message)));}
 libraryService=await require('./mouse-browsing.cjs').install({app,win,browser,store,ipcMain,trusted,shell,dialog,test,isAvailable:()=>!privateMode?.current&&!privateMode?.busy&&(!isMac||!accountProfileLocked)&&!exitController?.isClosing()});
 // Install history listeners before a restored page can finish its first load.
 await browser.command('project',{id:'trader-os-main'});
 // Custom AI links are ordinary sandboxed webpages. No automatic AI executor or background context reader.
 browser.contextScope=[];
 importService=require('./mouse-browser-import.cjs').install({app,win,browser,library:libraryService.library,...(passwordVault?{store:passwordVault.facade({requireAccount:true})}:{}),ipcMain,trusted,dialog,safeStorage:require('electron').safeStorage,clipboard:require('electron').clipboard,powerMonitor:require('electron').powerMonitor,isPrivate:()=>!!(privateMode?.current||privateMode?.busy||exitController?.isClosing()),notify:()=>{if(!win.isDestroyed())win.webContents.send('mouse:library-changed');}});
 if(isLinux){
  const store=importService.store;
  const vault={
   status:async()=>({settings:{offerSave:store.availability().available,fill:false}}),
   lock(){},flush:()=>store.queue,
   async upsert(value,guard){
    const result=await store.merge([value],guard);guard();
    if(result.conflicts)win.webContents.send('browser:error','Для этого логина уже сохранён другой пароль. Запись оставлена без изменений.');
    return result;
   }
  };
  passwordManager=new (require('./mouse-password-manager.cjs').PasswordManager)({currentAccount:()=>accountClient?.localIdentity()?.accountId??null,
   vault,win,browser,ipcMain,trusted,powerMonitor:require('electron').powerMonitor,
   isPrivate:()=>!!(privateMode?.current||privateMode?.busy||exitController?.isClosing())||!store.availability().available,
   confirmLocalSave:async origin=>(await dialog.showMessageBox(win,{type:'question',message:'Сохранить пароль этого сайта на устройстве?',detail:origin,buttons:['Отмена','Сохранить'],defaultId:0,cancelId:0,noLink:true})).response===1
  });
  void passwordManager.changed();app.once('will-quit',()=>passwordManager.dispose());
 }
 app.once('will-quit',()=>void importService.dispose());
 startService=await require('./mouse-start.cjs').install({app,win,browser,store,libraryService,ipcMain,trusted,dialog,test,
   recommendationsOrigin:(isMac||isWindows||process.platform==='linux')&&!test?accountConfig.origin:null,
   isAvailable:()=>!privateMode?.current&&!privateMode?.busy&&!accountProfileLocked&&!exitController?.isClosing()
 });
 require('./mouse-ai-icons.cjs').install({win,browser,store,ipcMain,trusted});
 documentService=new (require('./mouse-documents.cjs').DocumentService)({win,dialog,ipcMain,trusted,readOnly:'office-edit',homeShell:()=>browser.mouseDesktops?.homeShell,...(isMac?{decodeImage:require('./mouse-native-menu.node').decodeImage}:{}),isPrivate:()=>!!privateMode?.current,emit:state=>{if(!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('mouse:documents-state',state);}});
 require('./mouse-document-tabs.cjs').install({browser,documents:documentService,closeDocument:closeDocumentTab,library:libraryService.library});
 desktopService=await require('./mouse-desktops.cjs').install({win,browser,store,ipcMain,trusted,powerMonitor:require('electron').powerMonitor,screen:require('electron').screen,canCreateRoomWindow:()=>!privateMode?.busy&&!privateMode?.current&&!accountProfileLocked&&!exitController?.isClosing()});
 if(isMac||isWindows)pdfDrop=require('./mouse-document-drop.cjs').install({win,ipcMain,trusted,documents:documentService,getBrowser:()=>privateMode?.current?.browser||browser,powerMonitor:require('electron').powerMonitor,isTransition:()=>!!(privateMode?.busy||exitController?.isClosing()||accountProfileLocked||documentPreparation||documentClosing)});
 const extensionRestore=extensions.restore().catch(error=>{log('EXTENSIONS_RESTORE_FAILED '+error.message);});
 void extensionRestore.then(()=>browser.mouseTranslation?.refresh());
 await extensionRestore;
 app.once('will-quit',()=>documentService.dispose());
 progress=new (require('./mouse-progress.cjs').ProgressStore)({emit:state=>{if(!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('mouse:progress-state',state);}});
 progressBridge=require('./mouse-progress-bridge.cjs').install({win,browser,ipcMain,trusted,progress,powerMonitor:require('electron').powerMonitor,isPrivate:()=>!!(privateMode?.current||privateMode?.busy)});
 app.once('will-quit',()=>{progressBridge.dispose();progress.dispose();});
 const previewPowerMonitor=require('electron').powerMonitor;
 const clearDesktopPreviewUI=()=>{desktopService.previews.clear();privateMode?.current?.desktopService?.previews.clear();if(!win.isDestroyed()&&win.webContents.getURL()===entry)win.webContents.send('mouse:previews-cleared');};
 previewPowerMonitor.on('lock-screen',clearDesktopPreviewUI);previewPowerMonitor.on('unlock-screen',clearDesktopPreviewUI);
 app.once('will-quit',()=>{previewPowerMonitor.removeListener('lock-screen',clearDesktopPreviewUI);previewPowerMonitor.removeListener('unlock-screen',clearDesktopPreviewUI);});
 pageZoom=await require('./mouse-zoom.cjs').install({win,browser,store,ipcMain,trusted});
 imageDrag=require('./mouse-image-drag.cjs').install({app,win,ipcMain,getBrowser:()=>privateMode?.current?.browser||browser,isTransition:()=>!!privateMode?.busy});
 app.once('will-quit',()=>imageDrag.dispose());
 workspaceGestures=require('./mouse-workspace-gestures.cjs').install({win,ipcMain,trusted,getBrowser:()=>privateMode?.current?.browser||browser,isTransition:()=>!!(privateMode?.busy||exitController?.isClosing())});
 app.once('will-quit',()=>workspaceGestures.dispose());
 inputLanguage=require('./mouse-input-language.cjs').install({win,ipcMain,trusted,powerMonitor:require('electron').powerMonitor,getBrowser:()=>privateMode?.current?.browser||browser,isTransition:()=>!!(privateMode?.busy||isMac&&accountProfileLocked||exitController?.isClosing())});
 app.once('will-quit',()=>inputLanguage.dispose());
 require('./mouse-address-tools.cjs').install({ipcMain,trusted,getBrowser:()=>privateMode?.current?.browser||browser,isTransition:()=>!!(privateMode?.busy||exitController?.isClosing()),clipboard:require('electron').clipboard});
 const {MacInstaller,WindowsInstaller}=require('./mouse-install-update.cjs');
 const quitForUpdate=async()=>{await exitController.request();if(!exitController.isClosing())throw Error('Установка отменена: не удалось сохранить данные браузера');};
 const linuxUpdate=isLinux?require('./mouse-linux-update.cjs'):null;
 const installer=isLinux?(linuxUpdate.appImagePath()?new linuxUpdate.LinuxInstaller({app,quit:quitForUpdate,test}):null):new (isWindows?WindowsInstaller:MacInstaller)({app,quit:quitForUpdate,test});
 const updates=new (require('./mouse-update.cjs').MouseUpdates)({app,shell,installer,target:{platform:process.platform,arch:isMac?'arm64':process.arch,...(isLinux?{format:process.env.APPIMAGE?'appimage':'deb'}:{})},emit:state=>{if(!win.isDestroyed())win.webContents.send('mouse:update-state',state)}});
 const escapeFullscreen=(event,input)=>{if(win.mouseHtmlFullscreen?.active)return;if(input.type==='keyDown'&&input.key==='Escape'){if(paneFocus.active){event.preventDefault();paneFocus.leave();return}if(win.isFullScreen()){event.preventDefault();setWindowFullscreen(false)}}};
 // The shell handles Escape itself: a modal closes before fullscreen exits.
 for(const t of [...browser.tabs.values(),...browser.providers.values()])t.view.webContents.on('before-input-event',escapeFullscreen);
 const makePage=browser.make.bind(browser);browser.make=(...args)=>{const page=makePage(...args);page.view.webContents.on('before-input-event',escapeFullscreen);return page};
 const allowed=new Set(['state','open','close','navigate','back','forward','reload','stop','mute','layout','save']);
 if(onboardingService)ipcMain.handle('mouse:onboarding',(event,action,payload={})=>{trusted(event);if(!['state','set-language'].includes(action))throw Error('Начальный экран уже завершён.');return onboardingService.call(action,payload);});
 ipcMain.handle('mouse:init',async e=>{trusted(e);const data=await store.get(['mouseAppearance']);const preferences=desktopService.preferences();if(onboardingService)preferences.locale=onboardingService.state().locale;if(data.mouseAppearance)preferences.appearance=require('./mouse/appearance.js').normalize(data.mouseAppearance);const initial={state:browser.state(),preferences};if(test&&process.argv.includes('--mouse-init-race')){win.webContents.send('browser:state',browser.state());await new Promise(resolve=>setTimeout(resolve,450));}return initial});
 // Serialize appearance comparisons against the current store: an unchanged
 // preference save must not rewrite the whole workspace or cache a failed write.
 ipcMain.handle('mouse:save',(()=>{let appearanceQueue=Promise.resolve();return async(e,p,history)=>{trusted(e);if(!p||typeof p!=='object'||JSON.stringify(p).length>100000)throw Error('Invalid preferences');const value={tree:require('./mouse/layout.js').validate(p.tree),slots:p.slots,pinnedPanes:p.pinnedPanes,tabOrder:Array.isArray(p.tabOrder)?[...new Set(p.tabOrder.filter(id=>typeof id==='string'&&id.length<=100))].slice(0,1000):[],active:p.active,theme:p.theme,locale:["ru","en","sq","am","ar","hy","bn","bs","bg","my","ca","zh-Hans","zh-Hant","hr","cs","da","nl","et","fi","fr","ka","de","el","gu","hi","hu","is","id","it","ja","kn","kk","ko","lv","lt","mk","ms","ml","mr","mn","nb","fa","pl","pt-BR","pt-PT","pa","ro","sr","sk","sl","so","es","sw","sv","fil","ta","te","th","tr","uk","ur","vi","he","uz","az","af","eu","gl","km","lo","ne","si"].includes(p.locale)?p.locale:'en',libraryWidth:Math.max(300,Math.min(1600,Number(p.libraryWidth)||380)),settingsWidth:Math.max(340,Math.min(1600,Number(p.settingsWidth)||760)),flashWidth:Math.max(300,Math.min(1600,Number(p.flashWidth)||420)),...(p.appearance?{appearance:isMac?require('./mouse-sync-schema.cjs').appearance(p.appearance,{local:true}):require('./mouse/appearance.js').normalize(p.appearance)}:{}),aiOpen:p.aiOpen===true,aiWidth:Number(p.aiWidth)||360,aiPreviewRatio:p.aiPreviewRatio,aiId:p.aiId,aiSites:p.aiSites,aiSessions:p.aiSessions,desktopId:p.desktopId,mode:p.mode,presetTabs:p.presetTabs};const saved=await desktopService.savePreferences(value,history);if(saved!==false&&value.appearance){const next=appearanceQueue.catch(()=>{}).then(async()=>{const previous=await store.get('mouseAppearance');if(!require('node:util').isDeepStrictEqual(previous.mouseAppearance,value.appearance))await store.set({mouseAppearance:value.appearance});});appearanceQueue=next;await next;}return saved;};})());
 ipcMain.handle('mouse:browser',(e,action,args={})=>{
  trusted(e);if(!allowed.has(action))throw Error('Unsupported browser action');
  const check=require('./mouse-home-native-guard.cjs').homeShellGuard(args,()=>browser.mouseDesktops?.homeShell,action==='open'?'window:reopen':undefined);
  if(check){if(args.lane!=='main'||args.previewOf)throw Error('Восстановление доступно только в основном окне');check();}
  return browser.command(action,args);
 });
 if(signedUpgradeProbeAllowed())ipcMain.handle('mouse:test-signed-upgrade-page',signedUpgradePagePresentation);
 if(test&&process.env.MOUSE_TEST_MINIMIZE==='yes'){
  win.once('minimize',()=>{log('MOUSE99_MINIMIZED');win.once('restore',()=>log('MOUSE99_RESTORED'));setTimeout(()=>{if(!win.isDestroyed())win.restore();},450);});
 }
 ipcMain.handle('mouse:window',async(e,action,args={})=>{
  trusted(e);
  const expected={'enter-fullscreen':'window:app-fullscreen','exit-fullscreen':'window:app-restore','pane-fullscreen':'window:fullscreen','pane-restore':['window:restore','window:fullscreen']}[action];
  const detail=action==='pane-fullscreen'||action==='pane-restore'?{id:args?.id,pane:args?.pane}:undefined;
  const check=require('./mouse-home-native-guard.cjs').homeShellGuard(args,()=>browser.mouseDesktops?.homeShell,expected,detail);
  if(check){if(!isMac||privateMode?.current||privateMode?.busy||accountProfileLocked||win.isDestroyed()||exitController.isClosing())throw Error('Управление окном Mouse недоступно');check();}
  if(action==='enter-fullscreen'){
   if(!isMac||privateMode?.current||privateMode?.busy||accountProfileLocked||win.isDestroyed()||exitController.isClosing())throw Error('Полный экран Mouse недоступен');
   if(!win.isFullScreen())setWindowFullscreen(true);return true;
  }
  if(htmlFullscreen.active&&['pane-restore','fullscreen','zoom','exit-fullscreen'].includes(action))return htmlFullscreen.requestExit();
  if(action==='pane-fullscreen'){paneFocus.enter();return true}if(action==='pane-restore'){paneFocus.leave();return true}if(action==='quit'){void exitController.request();return true}if(action==='minimize'){
   if(isMac&&win.isFullScreen())await require('./mouse-lifecycle.cjs').leaveFullscreen(win);
   if(!win.isDestroyed()&&!win.isMinimized())win.minimize();
   return true;
  }if((action==='maximize'||action==='zoom')&&!isMac){if(win.isMaximized())win.unmaximize();else win.maximize();return true}if(action==='fullscreen'||action==='zoom'){toggleWindowFullscreen();return true}if(action==='exit-fullscreen'){if(win.isFullScreen())setWindowFullscreen(false);return true}throw Error('Unsupported window action');
 });
 ipcMain.handle('mouse:appearance',(e,value)=>{trusted(e);return (privateMode?.current?.browser||browser).mousePageTone.set(value);});
 ipcMain.handle('mouse:theme',(e,theme,panels)=>{trusted(e);if(chromeMaterial){const state=chromeMaterial.set(theme,panels);updateDock();return state;}if(!['dark','light'].includes(theme))throw Error('Unsupported theme');nativeTheme.themeSource=theme;updateDock();if(settingsOverlay)settingsOverlay.backgroundChanged();else win.setBackgroundColor(theme==='light'?'#f3f5f9':'#10151e');return true});
 ipcMain.handle('mouse:update',async(e,action)=>{trusted(e);if(action==='state')return{...updates.state};if(!['check','download','open','install'].includes(action))throw Error('Unsupported update action');if(action!=='install')return updates.run(action);try{await prepareDocuments();return await updates.run(action);}catch(error){if(error.code==='MOUSE_DOCUMENT_CANCEL')return{...updates.state};throw error;}finally{if(!exitController.isClosing()&&!privateMode?.busy)await releaseDocumentsUI();}});
 privateMode=new (require('./mouse-private.cjs').PrivateMode)({e:require('electron'),win,entry,developerToolsAvailable,normalBrowser:browser,normalGate:overlayGate,normalStore:store,cornerMask:settingsOverlay?(rects,owner)=>settingsOverlay.cornerMask(rects,owner):undefined,router:ipcRouter,trusted,globalCapture,paneFocus,test,prepareDocuments,documentService,closeDocumentTab,canCreateRoomWindow:()=>!isMac||!accountProfileLocked&&!exitController?.isClosing(),attachAdBlockSession:ses=>adBlock.attach(ses),trackAdBlockPage:wc=>adBlock.track(wc),adBlockExceptions,adBlockEnabled:()=>adBlock.enabled,onPrivacySettled:()=>{if(!privateMode?.current)void homeAccess?.refreshAvailability?.();progressBridge.resume();notebookService?.privacySettled();void passwordManager?.changed();if(isMac)(privateMode?.current?.browser||browser).emit();},onPrivacyChange:()=>{browser?.mouseDevTools?.closeAll();privateMode?.current?.browser?.mouseDevTools?.closeAll();controlLifecycle?.close();homeAccess?.cancel();connectionInbox?.clear();passwordManager?.cancel('private');void accountClient?.operation('cancel').catch(()=>{});flashPanelWanted=false;profileService?.cancelPending();inputLanguage?.clear();workspaceGestures?.cancel();extensionCompat.suspend();importService.cancelPending();documentService.clear();progressBridge.clear();localCaptures.privacyChanged();notebookService?.privacyChanged();imageDrag.cancel();clearDesktopPreviewUI();return Promise.all([passwordManager?.flush(),importService.flush(),adBlockExceptions.flush(),adBlock.flush(),profileService?.flush()]);}});
 if(isMac&&['6.0.68','6.0.69','6.0.70','6.0.71','6.0.72','6.0.73','6.0.74','6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94','6.0.99','6.0.100','6.0.103','6.0.107','6.0.148','6.0.150','6.0.151','6.0.152','6.0.153','6.0.154','6.0.155','6.0.156','6.0.158','6.0.159','6.0.160','6.0.163','6.0.164','6.0.165','6.0.166','6.0.167','6.0.169','6.0.170','6.0.171','6.0.172','6.0.173','6.0.174','6.0.175','6.0.176','6.0.177','6.0.178','6.0.179','6.0.180','6.0.181','6.0.182','6.0.184','6.0.185','6.0.186','6.0.187','6.0.188','6.0.189','6.0.190','6.0.191','6.0.192','6.0.193','6.0.194','6.0.195','6.0.196','6.0.197','6.0.199','6.0.200','6.0.201','6.0.202','6.0.203','6.0.204','6.0.205','6.0.206','6.0.207'].includes(app.getVersion())){
  homeAccess=require('./mouse-home-access.cjs').install({electron:require('electron'),win,browser,trusted,
   store,
   available:()=>!privateMode?.current&&!privateMode?.busy&&!accountProfileLocked&&!exitController?.isClosing()});
  app.once('will-quit',()=>homeAccess.dispose());
 }
 require('./mouse-adblock-exceptions.cjs').install({service:adBlockExceptions,ipcMain,trusted,getBrowser:()=>privateMode?.current?.browser||browser,getEnabled:()=>adBlock.enabled,isAvailable:()=>!privateMode?.busy&&!exitController?.isClosing()});
 let shelfQueue=Promise.resolve();
 function shelf(action,args){
  const task=shelfQueue.then(async()=>{
   if(!extensionsAvailable()||accountProfileLocked||accountTransitionId!=null)throw Error('Профиль недоступен');
   const key='mouseToolShelf1_'+require('node:crypto').createHash('sha256').update(String(profileContext?.namespace||'device')).digest('hex').slice(0,24),saved=(await store.get([key]))[key];
   const items=Array.isArray(saved)?saved.slice(0,250):[];
   if(!extensionsAvailable()||accountProfileLocked||accountTransitionId!=null)throw Error('Профиль недоступен');
   const find=id=>items.find(x=>x.id===id);
   const categories=new Set(["Работа","Общение","Социальные сети","Инструменты","ИИ","Образование","Новости и погода","Музыка","Фото и видео","Дизайн","Игры","Развлечения","Книги","Спорт","Здоровье","Финансы","Покупки","Путешествия","Карты и транспорт","Автомобили","Еда и напитки","Дом","Разработка","Безопасность","Специальные возможности","Другая"]);
   for(const item of items)if(item.url&&!categories.has(item.group))item.group='Другая';
   if(action==='shelf-list')return items;
   if(action==='shelf-add'||action==='shelf-edit'){
    const u=new URL(args.url);
    if(u.protocol!=='https:'||u.username||u.password||u.href.length>2048)throw Error('Нужен адрес HTTPS без логина и пароля');
    const old=action==='shelf-edit'?find(args.id):null;
    if(action==='shelf-edit'&&!old?.url)throw Error('Приложение недоступно');
    if(items.some(x=>x!==old&&x.url===u.href))throw Error('Этот сайт уже добавлен');
    const image=String(args.image||'');
    if(image&&(image.length>64000||!/^data:image\/png;base64,[a-z0-9+/=]+$/i.test(image)))throw Error('Неверный значок');
    const data={name:String(args.name||'').trim().slice(0,70)||u.hostname,url:u.href,group:categories.has(args.group)?args.group:"Другая",image};
    if(old)Object.assign(old,data);else items.push({...data,id:'web-'+require('node:crypto').randomUUID(),favorite:true,nora:true});
   }else if(action==='shelf-launch'){
    const item=find(args.id);
    if(!item?.url||!item.id.startsWith('web-')||new URL(item.url).protocol!=='https:'||!extensionsAvailable())throw Error('Сайт недоступен');
    const desk=browser.state().desktopId;
    return {...browser.open({url:item.url,lane:'main'}),desk};
   }else if(action==='shelf-delete'){
    const item=find(args.id);if(item)items.splice(items.indexOf(item),1);
   }else if(action==='shelf-flag'){
    if(!['favorite','nora','left'].includes(args.flag)||typeof args.value!=='boolean')throw Error('Неверная настройка');
    let item=find(args.id);
    if(!item){
     if(!extensions.state().some(x=>x.id===args.id&&x.actionPopup))throw Error('Расширение недоступно');
     items.push(item={id:args.id});
    }
    item[args.flag]=args.value;
    if(!item.url&&!item.favorite&&!item.nora&&!item.left)items.splice(items.indexOf(item),1);
   }else throw Error('Неизвестное действие');
   if(items.length>250||!extensionsAvailable()||accountProfileLocked||accountTransitionId!=null)throw Error('Не удалось сохранить библиотеку');
   await store.set({[key]:items});return items;
  });
  shelfQueue=task.catch(()=>{});return task;
 }
 let storeSession,storePopup;
 ipcMain.handle('mouse:catalog',async(event,p={})=>{
  trusted(event);
  if(!extensionsAvailable()||accountProfileLocked||Buffer.byteLength(JSON.stringify(p))>165000)throw Error('Store unavailable');
  const id=accountClient?.snapshot()?.accountId||null;
  if(storeSession&&(storeSession.until<=Date.now()||id!==storeSession.local))storeSession=null;
  const remote=async body=>{
   const res=await fetch('https://mouse.black/v1/accounts/store/session',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
   if(res.status===401&&body.token&&body.token===storeSession?.token)storeSession=null;
   if(!res.ok)throw Error('Mouse Store '+res.status);
   return res.json();
  };
  if(p.op==='logout'){const old=storeSession;storeSession=null;if(old)await remote({op:'logout',token:old.token});return {}}
  if(p.op==='login'){
   if(id&&p.id!==id)throw Error('Mouse ID');
   const result=await remote({op:'login',id:p.id,password:p.password});
   if(result.id!==p.id||!result.token||!extensionsAvailable())throw Error('Mouse ID');
   storeSession={...result,local:id,until:Date.now()+12*60*60*1000-10000};return {id:p.id};
  }
  const owner=storeSession?.id||id;
  if(p.op==='who')return {id:owner,session:!!storeSession};
  if(!owner||p.owner!==owner||!['status','checkout','submit','mine','queue','approve','reject','remove','catalog','grant','regional-catalog','product','publisher','save-product','review-product'].includes(p.op))throw Error('Mouse ID');
  const session=storeSession;
  const result=session?await remote({...p,token:session.token}):await accountClient.request('POST','/store',p,{expectedAccountId:id});
  if(!extensionsAvailable()||session!==storeSession||id!==(accountClient?.snapshot()?.accountId||null)||accountProfileLocked)throw Error('Mouse ID changed');
  if(p.op!=='checkout')return result;
  const url=new URL(result.paymentUrl);
  if(url.protocol!=='https:'||url.username||url.password||url.port||!/(^|\.)lava\.top$/.test(url.hostname))throw Error('Lava.top');
  const parent=BrowserWindow.fromWebContents(event.sender);
    if(!parent||parent.isDestroyed())throw Error('Window closed');
    if(storePopup&&!storePopup.isDestroyed())storePopup.destroy();
    const popup=new BrowserWindow({parent,modal:true,width:480,height:740,show:false,title:'Mouse Store · Lava.top',
     autoHideMenuBar:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,
      partition:'lava-'+require('node:crypto').randomUUID(),devTools:false,webviewTag:false}});
    storePopup=popup;
    popup.once('closed',()=>{if(storePopup===popup)storePopup=null;});
    const wc=popup.webContents;
    wc.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
    wc.session.setPermissionCheckHandler(()=>false);
    wc.session.on('will-download',e=>e.preventDefault());
    wc.setWindowOpenHandler(()=>({action:'deny'}));
    const guard=(e,destination)=>{
     try{const u=new URL(destination);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/(^|\.)lava\.top$/.test(u.hostname))return;}catch{}
     e.preventDefault();
     if(!popup.isDestroyed())popup.destroy();
     void shell.openExternal(url.href);
    };
    wc.on('will-navigate',guard);
    wc.on('will-redirect',(e,to,_inPlace,isMain)=>{if(isMain)guard(e,to);});
    popup.setMenu(null);
    try{await popup.loadURL(url.href);if(!popup.isDestroyed())popup.show();}
    catch(error){if(!popup.isDestroyed()){popup.destroy();throw error;}}
    return {opened:true};
 });
 ipcMain.handle('mouse:extensions',async(e,action,args={})=>{
  trusted(e);
  if(!extensionsAvailable())throw Error('Расширения недоступны в приватном режиме');
  await extensionRestore;
  if(!extensionsAvailable())throw Error('Расширения недоступны в приватном режиме');
  if(!extensions)throw Error('Модуль расширений недоступен');
  if(action==='site-icon'){
   const origin=new URL(args.origin);
   if(origin.origin!==args.origin||origin.protocol!=='https:'||origin.port||!origin.hostname.includes('.')||origin.hostname.endsWith('.local')||require('node:net').isIP(origin.hostname))return '';
   const signal=AbortSignal.timeout(4000);
   async function read(path,max,head=false){
    const u=new URL(path,origin);
    if(u.origin!==origin.origin||u.username||u.password||!extensionsAvailable())return null;
    const r=await fetch(u,{signal,redirect:'error',credentials:'omit'});
    if(!r.ok||!r.body)return null;
    const chunks=[];let size=0;
    for await(const part of r.body){size+=part.length;if(size>max){if(!head)return null;chunks.push(part.subarray(0,max-size+part.length));break}chunks.push(part)}
    return Buffer.concat(chunks);
   }
   const icon=async path=>{
    const bytes=await read(path,524288);
    if(!bytes||!extensionsAvailable())return '';
    const prefix=bytes.subarray(0,1024).toString('utf8');
    if(/<svg[\s>]/i.test(prefix)&&!/<html/i.test(prefix))return 'data:image/svg+xml;base64,'+bytes.toString('base64');
    if(bytes.readUInt32LE(0)===65536)return 'data:image/x-icon;base64,'+bytes.toString('base64');
    const pic=require('electron').nativeImage.createFromBuffer(bytes);
    if(pic.isEmpty())return '';
    const result=pic.resize({width:96,height:96}).toDataURL();
    return result.length<=64000&&result.startsWith('data:image/png;base64,')?result:'';
   };
   try{
    const basic=icon('/favicon.ico').catch(()=>'');
    const html=(await read('/',524288,true).catch(()=>null))?.toString('utf8')||'';
    const links=(html.match(/<link\b[^>]{1,2048}>/gi)||[]).filter(x=>/\brel\s*=\s*["'][^"']*\bicon\b/i.test(x));
    for(const link of links.slice(0,6)){
     const path=link.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1];
     if(path){const result=await icon(path.replaceAll('&amp;','&')).catch(()=>'');if(result)return result}
    }
    return await basic||await icon('/apple-touch-icon.png').catch(()=>'');
   }catch{}
   return '';
  }
  if(typeof action==='string'&&action.startsWith('shelf-'))return shelf(action,args);
  if(action==='state')return extensions.state();
  if(action==='install')return extensions.install();
  if(action==='store-page')return webStore.currentPage(args?.tabId);
  if(action==='install-store-page')return{...await webStore.installFromBrowser(args?.tabId),extensions:extensions.state()};
  if(action==='open-store'){
   const id=typeof args?.id==='string'&&/^[a-p]{32}$/.test(args.id)?args.id:'';
   const url='https://chromewebstore.google.com/'+(id?'detail/'+id:'');
   return {...browser.open({url,lane:'main'}),desk:browser.state().desktopId};
  }
  if(!args||typeof args.id!=='string'||args.id.length>100)throw Error('Не удалось определить расширение');
  if(action==='activate'){const id=extensions.chromiumId(args.id);if(!id)throw Error('Расширение выключено');extensionCompat.activate(id,args);return extensions.state();}
  if(action==='open-page')return extensions.openPage(args.id,entry=>{if(!extensionsAvailable())throw Error('Расширения недоступны в приватном режиме');const desk=browser.state().desktopId;return {...browser.openManagedExtension(entry),desk};},{kind:isMac&&args.kind==='options'?'options':'popup'});
  if(action==='set-enabled'&&typeof args.value==='boolean')return extensions.setEnabled(args.id,args.value);
  if(action==='set-pinned'&&typeof args.value==='boolean')return extensions.setPinned(args.id,args.value);
  if(action==='remove')return extensions.remove(args.id);
  throw Error('Действие не поддерживается');
 });
 if(isMac){
  const nativePinch=require('./mouse-native-menu.node');
  nativePinch.watchMousePinch?.(win.getNativeWindowHandle(),(x,y,delta)=>{
   if(win.isDestroyed()||!win.isFocused()||win.webContents.isDestroyed()||accountProfileLocked||privateMode?.busy||!settingsService.state().desktopGestures)return;
   const activeBrowser=privateMode?.current?.browser||browser;
   for(const tab of activeBrowser.tabs.values()){
    if(!tab.visible||!tab.view.getVisible()||tab.view.webContents.isDestroyed())continue;
    const wc=tab.view.webContents;
    if(!/^https:\/\/(?:[\w-]+\.)*figma\.com\//i.test(wc.getURL()))continue;
    const clip=tab.clipView?.getBounds(),b=tab.view.getBounds();
    const inside=(r,a,b)=>a>=r.x&&b>=r.y&&a<r.x+r.width&&b<r.y+r.height;
    if(clip&&(!tab.clipView.getVisible()||!inside(clip,x,y)))continue;
    const px=x-(clip?.x||0),py=y-(clip?.y||0);
    if(!inside(b,px,py))continue;
    const scale=wc.getZoomFactor();
    wc.send('mouse:figma-pinch',{x:(px-b.x)/scale,y:(py-b.y)/scale,delta:Math.sign(delta)*14});
    return;
   }
   const zoom=win.webContents.getZoomFactor();win.webContents.send('mouse:window-pinch',{x:x/zoom,y:y/zoom,delta});
  });
  win.once('closed',()=>nativePinch.watchMousePinch?.());
 }
 const desktopGesture=await require('./mouse-gesture.cjs').install({win,store,ipcMain,trusted,powerMonitor:require('electron').powerMonitor,readNativePhase:isMac?()=>require('./mouse-native-menu.node').wheelState():()=>null,directRooms:isMac,enabled:()=>settingsService.state().desktopGestures,getContext:()=>({privateMode:privateMode.current,busy:privateMode.busy,browser:privateMode.current?.browser||browser,desktopService:privateMode.current?.desktopService||desktopService})});
 app.once('will-quit',()=>desktopGesture.dispose());
 ipcMain.handle('mouse:privacy',(event,reason)=>{
  trusted(event);
  const expected=reason==='leave-if-empty'?privateMode.current:undefined;
  if(expected!==undefined&&(privateMode.busy||!privateMode.empty(expected)))return false;
  importService.cancelPending();setImmediate(()=>privateMode.toggle(expected).catch(async error=>{if(!exitController.isClosing())await releaseDocumentsUI();if(error.code!=='MOUSE_DOCUMENT_CANCEL'&&!win.isDestroyed())win.webContents.send('browser:error','Не удалось переключить режим. Завершите браузер через '+(isMac?'⌘Q':'Ctrl+Q')+' и повторите.')}));return true;});
 win.webContents.on('preload-error',(_e,_p,error)=>log('PRELOAD_ERROR '+error.message));
 require('./mouse-stability.cjs').installShellRecovery({win,entry,current:()=>privateMode?.current?{browser:privateMode.current.browser,gate:privateMode.current.gate}:{browser,gate:overlayGate},isClosing:()=>exitController.isClosing(),report:log});
 app.on('child-process-gone',(_e,detail)=>log('CHILD_STOPPED '+detail.type+' '+detail.reason));
 const updateWatch=new (require('./mouse-update-watch.cjs').UpdateWatch)({updates,canCheck:()=>!privateMode?.current&&!exitController.isClosing()});if(!test)updateWatch.start();app.once('will-quit',()=>updateWatch.stop());
 await win.loadURL(entry);show();win.on('focus',drainPDF);win.on('show',drainPDF);win.on('restore',drainPDF);const pdfTimer=setInterval(()=>{if(win.isDestroyed())return clearInterval(pdfTimer);if(pendingPDFs.length)void drainPDF();},1000);pdfTimer.unref();
 await win.webContents.executeJavaScript("new Promise((resolve,reject)=>{let n=0;const t=setInterval(()=>{const s=document.documentElement.dataset.mouseReady;if(s==='true'){clearInterval(t);resolve()}else if(s==='error'||++n>300){clearInterval(t);reject(Error('Mouse UI failed to start'))}},100)})");
 log('MOUSE_READY '+app.getVersion());
 if(test&&isMac&&app.isPackaged&&app.getVersion()==='6.0.93'&&process.env.GITHUB_ACTIONS==='true'&&process.argv.includes('--mouse-693-room-capture-smoke')){await require('./native93.cjs')({app});return;}
 if(test&&isMac&&app.isPackaged&&app.getVersion()==='6.0.94'&&process.env.GITHUB_ACTIONS==='true'&&process.argv.includes('--mouse-694-room-capture-smoke')){await require('./native94.cjs')({app});return;}
 if(test&&isMac&&app.isPackaged&&app.getVersion()==='6.0.92'&&process.env.GITHUB_ACTIONS==='true'&&process.argv.includes('--mouse-692-room-capture-smoke')){await require('./native92.cjs')({app});return;}
 if(test&&isMac&&['6.0.68','6.0.69','6.0.70','6.0.71','6.0.72','6.0.73','6.0.74','6.0.75','6.0.76','6.0.77','6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94','6.0.99','6.0.100','6.0.103','6.0.107','6.0.148','6.0.150','6.0.151','6.0.152','6.0.153','6.0.154','6.0.155','6.0.156','6.0.158','6.0.159','6.0.160','6.0.163','6.0.164','6.0.165','6.0.166','6.0.167','6.0.169','6.0.170','6.0.171','6.0.172','6.0.173','6.0.174','6.0.175','6.0.176','6.0.177','6.0.178','6.0.179','6.0.180','6.0.181','6.0.182','6.0.184','6.0.185','6.0.186','6.0.187','6.0.188','6.0.189','6.0.190','6.0.191','6.0.192','6.0.193','6.0.194','6.0.195','6.0.196','6.0.197','6.0.199','6.0.200','6.0.201','6.0.202','6.0.203','6.0.204','6.0.205','6.0.206','6.0.207'].includes(app.getVersion())&&process.env.GITHUB_ACTIONS==='true'&&process.argv.includes('--mouse-668-gesture-smoke'))return require('./mouse-668-gesture-smoke.cjs')({app,win,browser,store,desktopService,privateMode,homeAccess,trusted,homeAvailable:()=>!privateMode?.current&&!privateMode?.busy&&!accountProfileLocked&&!exitController?.isClosing()});
 if(accountClient){accountSync=new (require('./mouse-config-sync.cjs').MouseConfigSync)({store,account:accountClient,canSync:()=>!privateMode?.current&&!privateMode?.busy&&!exitController.isClosing()&&profileContext.active===accountClient.snapshot()?.accountId,beforeRead:async()=>{await browser.save();await libraryService.flush();await desktopService.flush();},onState:state=>accountClient.setSync(state)});accountSync.start();if(!test)void accountClient.restore().then(()=>accountSync.tick());app.once('will-quit',()=>{accountClient.dispose();void accountSync.stop();});}
 if(test&&isMac&&app.getVersion()==='6.0.59'){
  const avatarSmoke=require('./mouse-659-avatar-smoke.cjs'),avatarContext={app,win,profileService,profileContext};
  await avatarSmoke.normal(avatarContext);
  if(process.argv.some(flag=>['--mouse-659-avatar-smoke','--mouse-659-avatar-read'].includes(flag))){await avatarSmoke.run(avatarContext);return;}
 }
 if(test&&isMac&&app.getVersion()==='6.0.61'){
  const avatarSmoke=require('./mouse-660-avatar-smoke.cjs'),avatarContext={app,win,profileService,profileContext};
  await avatarSmoke.normal(avatarContext);
  if(process.argv.some(flag=>['--mouse-660-avatar-smoke','--mouse-660-avatar-read'].includes(flag))){await avatarSmoke.run(avatarContext);return;}
  if(process.argv.some(flag=>['--mouse-660-ui-smoke','--mouse-660-ui-read'].includes(flag)))await require('./mouse-660-ui-smoke.cjs')({app,win,browser,store,privateMode,desktopService,flashService,libraryService});
  if(process.argv.some(flag=>['--mouse-660-connections-smoke','--mouse-660-connections-read'].includes(flag)))await require('./mouse-660-connections-smoke.cjs')({app,win,browser,store,desktopService,flashService,libraryService});
 }
 if(test&&isMac&&['6.0.62','6.0.63','6.0.64'].includes(app.getVersion())){
  const avatarSmoke=require('./mouse-662-avatar-smoke.cjs'),avatarContext={expectedVersion:app.getVersion(),app,win,profileService,profileContext};
  await avatarSmoke.normal(avatarContext);
  if(process.argv.some(flag=>['--mouse-660-avatar-smoke','--mouse-660-avatar-read'].includes(flag))){await avatarSmoke.run(avatarContext);return;}
  if(process.argv.some(flag=>['--mouse-662-notebook-smoke','--mouse-662-notebook-read'].includes(flag)))await require('./mouse-662-notebook-smoke.cjs')({expectedVersion:app.getVersion(),app,win,browser,store,desktopService,notebookService,localCaptures,extensions});
  if(process.argv.includes('--mouse-662-documents-smoke'))await require('./mouse-662-documents-smoke.cjs')({expectedVersion:app.getVersion(),app,win,browser,desktopService,documentService});
  if(process.argv.some(flag=>['--mouse-660-ui-smoke','--mouse-660-ui-read'].includes(flag)))await require('./mouse-660-ui-smoke.cjs')({expectedVersion:app.getVersion(),app,win,browser,store,privateMode,desktopService,flashService,libraryService});
  if(process.argv.some(flag=>['--mouse-660-connections-smoke','--mouse-660-connections-read'].includes(flag)))await require('./mouse-662-connections-smoke.cjs')({expectedVersion:app.getVersion(),app,win,browser,store,desktopService,flashService,libraryService});
 }
 if(test&&isMac&&app.getVersion()==='6.0.65'){
  const avatarSmoke=require('./mouse-665-avatar-smoke.cjs'),avatarContext={expectedVersion:app.getVersion(),app,win,profileService,profileContext};
  await avatarSmoke.normal(avatarContext);
  if(process.argv.some(flag=>['--mouse-665-owner-write','--mouse-665-owner-read'].includes(flag))){
   await require('./mouse-665-owner-smoke.cjs')({app,win,browser,store,privateMode,desktopService,flashService,libraryService,profileService,profileContext,accountService:accountClient,accountSync,onboardingService,passwordVault,passwordManager,globalCapture,paneFocus,localCaptures,settingsService,documentService,notebookService,updates,extensions});return;
  }
  if(process.argv.includes('--mouse-665-fullscreen-smoke')){await require('./mouse-665-fullscreen-smoke.cjs')({app,win,browser,paneFocus,globalCapture});return;}
  if(process.argv.some(flag=>['--mouse-660-avatar-smoke','--mouse-660-avatar-read'].includes(flag))){await avatarSmoke.run(avatarContext);return;}
  if(process.argv.some(flag=>['--mouse-662-notebook-smoke','--mouse-662-notebook-read'].includes(flag)))await require('./mouse-665-notebook-smoke.cjs')({expectedVersion:app.getVersion(),app,win,browser,store,desktopService,notebookService,localCaptures,extensions,globalCapture});
  if(process.argv.includes('--mouse-662-documents-smoke'))await require('./mouse-665-documents-smoke.cjs')({expectedVersion:app.getVersion(),app,win,browser,desktopService,documentService});
  if(process.argv.some(flag=>['--mouse-660-ui-smoke','--mouse-660-ui-read'].includes(flag)))await require('./mouse-665-ui-smoke.cjs')({expectedVersion:app.getVersion(),app,win,browser,store,privateMode,desktopService,flashService,libraryService});
  if(process.argv.some(flag=>['--mouse-660-connections-smoke','--mouse-660-connections-read'].includes(flag)))await require('./mouse-665-connections-smoke.cjs')({expectedVersion:app.getVersion(),app,win,browser,store,desktopService,flashService,libraryService});
 }
 if(test&&(isMac||isWindows)&&process.argv.includes('--mouse-647-welcome-smoke'))await require('./mouse-647-welcome-smoke.cjs').normal({app,win,onboarding:onboardingService,profileContext,account:accountClient});
 if(test&&isWindows&&process.argv.some(flag=>['--mouse-656-parity-smoke','--mouse-656-parity-read'].includes(flag)))await require('./mouse-656-parity-smoke.cjs')({app,win,browser,store,profileContext});
 if(test&&(isMac||isWindows)&&process.argv.includes('--mouse-656-flash-smoke'))await require('./mouse-656-flash-smoke.cjs')({app,win,browser,store,privateMode,flashService,globalCapture});
 if(test&&isMac&&app.getVersion()==='6.0.58'&&process.argv.includes('--mouse-658-flash-smoke'))await require('./mouse-658-flash-smoke.cjs')({app,win,browser,store,privateMode,flashService,globalCapture});
 if(test&&(isMac||isWindows)&&process.argv.includes('--mouse-645-account-smoke'))await require(isMac&&app.getVersion()==='6.0.58'?'./mouse-658-account-smoke.cjs':'./mouse-645-account-smoke.cjs')({app,win,browser,store,libraryService,desktopService,profileService,accountService:accountClient,accountSync,profileContext,globalCapture,passwordVault,passwordManager,privateMode});
 if(test&&(isMac||isWindows)&&process.argv.some(x=>['--mouse-645-smoke','--mouse-645-read'].includes(x)))await require(isMac&&app.getVersion()==='6.0.58'?'./mouse-658-ui-smoke.cjs':'./mouse-645-smoke.cjs')({app,win,browser,store,privateMode,startService,libraryService,globalCapture,settingsService,updates,flashService,profileService,accountService:accountClient});
 await require('./mouse-install-update.cjs').acknowledge(app).catch(()=>{});
 if(app.isPackaged&&!test)setTimeout(()=>Promise.resolve().then(()=>require('./mouse-retire.cjs').temporary(app.getPath('temp'),app.getVersion(),process.platform)).catch(()=>{}),30000).unref();
 if(test&&process.argv.some(x=>['--mouse-644-sync-smoke','--mouse-644-sync-read'].includes(x)))await require(isMac&&app.getVersion()==='6.0.58'?'./mouse-658-sync-smoke.cjs':'./mouse-644-sync-smoke.cjs')({app,win,browser,store,privateMode,startService,libraryService,globalCapture,settingsService,adBlock});
 if(test&&process.argv.some(x=>['--mouse-643-polish-smoke','--mouse-643-polish-read'].includes(x)))await require(isMac&&app.getVersion()==='6.0.58'?'./mouse-658-polish-smoke.cjs':'./mouse-643-polish-smoke.cjs')({app,win,browser,store,privateMode,startService,libraryService,globalCapture,settingsService});
 if(test&&process.argv.some(x=>['--mouse-642-controls-smoke','--mouse-642-controls-read'].includes(x)))await require('./mouse-642-controls-smoke.cjs')({app,win,browser,store,privateMode,globalCapture,inputLanguageService:inputLanguage});
 if(test&&process.argv.some(x=>['--mouse-641-workspace-smoke','--mouse-641-workspace-read'].includes(x)))await require('./mouse-641-workspace-smoke.cjs')({app,win,browser,store,startService,libraryService,settingsService,adBlock,adBlockExceptions,globalCapture,privateMode,ipcMain});
 if(test&&process.argv.some(x=>['--mouse-639-adblock-smoke','--mouse-639-adblock-read'].includes(x)))await require('./mouse-639-adblock-smoke.cjs')({app,win,browser,store,privateMode,settingsService,adBlock,ipcMain,globalCapture});
 if(test&&process.argv.some(x=>['--mouse-638-feedback-smoke','--mouse-638-feedback-restore-read'].includes(x)))await require('./mouse-638-feedback-smoke.cjs')({app,win,browser,store,startService,globalCapture,extensions,extensionCompatibility:extensionCompat,webStore,dialog,privateMode,settingsService,ipcMain});
 if(test&&process.argv.some(x=>['--mouse-637-features-smoke','--mouse-637-features-restore-read'].includes(x)))await require('./mouse-637-features-smoke.cjs')({app,win,browser,store,libraryService,overlayGate,startService,globalCapture,paneFocus,localCaptures,updates,documentService,privateMode,settingsService,importService,ipcMain,extensions,dialog});
 if(test&&process.argv.includes('--mouse-637-smoke'))await require('./mouse-637-owner-feedback-smoke.cjs')({app,win,browser,store,libraryService,overlayGate,startService,globalCapture,paneFocus,localCaptures,updates,documentService,privateMode,settingsService,importService,ipcMain});
 if(test&&process.argv.includes('--mouse-636-retained-smoke'))await require('./mouse-636-retained-smoke.cjs')({app,win,browser,store,libraryService,overlayGate,startService,globalCapture,paneFocus,localCaptures,updates,documentService,privateMode,settingsService,importService,ipcMain});
 if(test&&process.argv.includes('--mouse-636-smoke'))await require('./mouse-636-owner-feedback-smoke.cjs')({app,win,browser,store,libraryService,overlayGate,startService,globalCapture,paneFocus,localCaptures,updates,documentService,privateMode,settingsService,importService,ipcMain});
 if(test&&process.argv.includes('--mouse-633-smoke'))await require('./mouse-633-smoke.cjs')({app,win,browser,store,libraryService,overlayGate,startService,globalCapture,paneFocus,localCaptures,updates,documentService,privateMode,settingsService,importService});
 if(test&&isLinux&&process.argv.some(x=>/^--mouse-linux-smoke-(write|read)$/.test(x)))await require('./mouse-linux-smoke.cjs')({app,win,browser,store,libraryService,overlayGate,startService,globalCapture,paneFocus,localCaptures,updates,documentService,privateMode});
 if(test&&process.argv.includes('--mouse-631-smoke'))await require('./mouse-631-smoke.cjs')({app,win,browser,store,libraryService,overlayGate,startService,globalCapture,paneFocus,localCaptures,updates,documentService,privateMode});
 if(test&&isWindows&&process.argv.some(x=>/^--mouse-windows-smoke-(write|read)$/.test(x)||x==='--mouse-windows-update-smoke'))await require('./mouse-windows-smoke.cjs')({app,win,browser,store,libraryService,overlayGate,startService,globalCapture,paneFocus,localCaptures,updates,documentService,privateMode,accountClient,profileService,flashService,profileContext});
 if(test&&process.argv.some(x=>/^--mouse-smoke-(write|read)$/.test(x)))await require('./mouse-smoke.cjs')({app,win,browser,store,libraryService,overlayGate,startService,globalCapture,paneFocus,localCaptures,updates,documentService,privateMode});
 if(test&&(isMac||isWindows)&&process.argv.includes('--mouse-665-fullscreen-smoke'))await require('./mouse-665-fullscreen-smoke.cjs')({app,win,browser,store,paneFocus,globalCapture,privateMode});
 if(test&&(process.argv.includes('--mouse-private-smoke')||process.argv.includes('--mouse-private-close')))await require('./mouse-private-smoke.cjs')({app,win,browser,store,privateMode,ipcRouter,localCaptures});
 if(test&&process.argv.some(x=>x.startsWith('--mouse-close-test=')))await require('./mouse-close-smoke.cjs')({app,win,store,log});
}).catch(error=>{releaseStartupWindows?.();releaseStartupWindows=null;log('STARTUP_FAILED '+error.stack);if(!test)dialog.showErrorBox('Mouse Browser — ошибка запуска','Локальные данные не удалены.\n'+error.message+'\nЖурнал: '+logFile);app.exit(1)});

