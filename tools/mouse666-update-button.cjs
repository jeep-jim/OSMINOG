'use strict';

// CI-only driver of the unchanged, pinned Mac65 application's own UI.
// Only fetch transport is redirected to an owned loopback fixture. Selection,
// byte verification, installer, profile flushing and relaunch remain production.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),sync=require('node:fs');
const path=require('node:path'),http=require('node:http'),net=require('node:net');
const cp=require('node:child_process'),crypto=require('node:crypto');
const {nativeHitTarget}=require(sync.existsSync(path.join(__dirname,'mouse-smoke-hit-target.cjs'))?'./mouse-smoke-hit-target.cjs':'../desktop/mouse-smoke-hit-target.cjs');
const CASES={darwin:{'6.0.65':{source:'765d3559bb87c34a2361830540ea8ae70b2fb8f1',size:135941254,sha256:'794c79a5598dd57498999b792a2a481df50eef53640aaf52e27831d25abb3366'}}};
function versionFor(platform,from=process.env.MOUSE_666_FROM_VERSION||({darwin:'6.0.65'}[platform])){
 assert.ok(CASES[platform]&&CASES[platform][from],'Unreviewed native platform or predecessor');return{from,to:'6.0.66',...CASES[platform][from]};
}
function usesSettingsUpdate(version){return ['6.0.65'].includes(version);}
const {from:FROM,to:TO,source:SOURCE}=Object.hasOwn(CASES,process.platform)?versionFor(process.platform):{from:null,to:'6.0.66',source:null};
const UPDATER_BLOB='91ab363f926774825caf8055b2d3d81bf0d51264';
const PREFIX='mouse-637-update-button-native',BUDGET=300000;
const AVATAR_CANCEL='#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]';
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const names={darwin:'mac-arm64.dmg',win32:'Windows-x64.exe',linux:'Linux-x64.AppImage'};
const tags={darwin:'quadro-macos-v6.0.66-arm64',win32:'mouse-windows-v6.0.66-x64'};
const channels={darwin:'https://raw.githubusercontent.com/jeep-jim/OSMINOG-Releases/main/channels/mouse/macos-arm64.json',
 win32:'https://raw.githubusercontent.com/jeep-jim/OSMINOG-Releases/main/platforms/windows/mouse-x64/latest.json',
 linux:'https://raw.githubusercontent.com/jeep-jim/OSMINOG-Releases/main/platforms/linux/mouse-x64/latest.json'};
function validateInput(input,platform=process.platform){
 const {from:FROM,to:TO,source:SOURCE}=versionFor(platform);
 assert.ok(Object.hasOwn(names,platform));assert.equal(input.fromVersion,FROM);assert.equal(input.version,TO);
 assert.equal(input.reportPrefix,PREFIX);
 for(const field of ['executable','profile','output','state','python'])assert.ok(path.isAbsolute(input[field]||''),field+' must be absolute');
 const c=input.candidate;assert.ok(c);assert.equal(c.version,TO);assert.equal(c.name,'Mouse-Browser-'+TO+'-'+names[platform]);
 assert.equal(c.url,'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/'+tags[platform]+'/'+c.name);
 assert.ok(path.isAbsolute(c.path||''));assert.equal(path.basename(c.path),c.name);assert.ok(Number.isSafeInteger(c.size)&&c.size>0&&c.size<=512*1024*1024);assert.match(c.sha256,/^[a-f0-9]{64}$/);
 assert.equal(input.ownerSentinel?.name,'mouse637-update-owner.txt');assert.match(input.ownerSentinel?.sha256||'',/^[a-f0-9]{64}$/);
 assert.equal(input.baseline?.source,SOURCE);assert.equal(input.baseline?.updaterBlobSHA,UPDATER_BLOB);
 const reviewed=versionFor(platform);assert.equal(input.baseline?.sha256,reviewed.sha256);assert.equal(input.baseline?.size,reviewed.size);
 if(platform==='linux')assert.equal(input.packageFormat,'appimage');return true;
}
function channelFor(candidate,platform=process.platform){
 return{schema:1,version:versionFor(platform).to,platform,arch:platform==='darwin'?'arm64':'x64',url:candidate.url,size:candidate.size,digest:'sha256:'+candidate.sha256,publishedAt:new Date().toISOString()};
}
// Closed over arguments only: serialized into the old application's main process.
function fixtureTransport(fetcher,route,requests){
 return async function(url,options){
  const address=String(url);if(!Object.hasOwn(route,address))throw Error('Unexpected updater transport URL');
  requests.push({url:address,fixtureURL:route[address],at:Date.now()});
  return fetcher(route[address],options);
 };
}
function attachTransport(Updates,route,requests,onInstance){
 const original=Updates.prototype.check;
 Updates.prototype.check=function(...args){
  if(!this.__mouse657Transport){this.fetcher=fixtureTransport(this.fetcher,route,requests);Object.defineProperty(this,'__mouse657Transport',{value:true});}
  onInstance(this);return original.apply(this,args);
 };
 return()=>{Updates.prototype.check=original;};
}
function injection(config){
 const require=globalThis.require||(process.mainModule&&process.mainModule.require.bind(process.mainModule));
 if(typeof require!=='function')throw Error('Owned Electron main module is unavailable');
 const e=require('electron'),p=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto');
 if(process.env.CI!=='true'||!p.isAbsolute(process.env.MOUSE_TEST_PROFILE||'')||!e.app.isPackaged||e.app.getVersion()!==config.fromVersion)throw Error('Expected installed CI predecessor');
 if(fs.realpathSync(e.app.getPath('userData'))!==fs.realpathSync(config.profile))throw Error('Unexpected updater profile');
 const appPath=e.app.getAppPath(),updaterPath=p.join(appPath,'mouse-update.cjs'),bytes=fs.readFileSync(updaterPath);
 const blob=crypto.createHash('sha1').update(Buffer.from('blob '+bytes.length+'\0')).update(bytes).digest('hex');
 if(blob!==config.updaterBlobSHA)throw Error('Published updater module differs');
 const windows=e.BaseWindow.getAllWindows().filter(w=>!w.isDestroyed()&&w.webContents&&!w.webContents.isDestroyed()&&/\/mouse\/index\.html$/.test(w.webContents.getURL()));
 if(windows.length!==1)throw Error('One installed Mouse shell required');
 if(globalThis.__mouse657Button)throw Error('Updater transport already attached');
 const state={win:windows[0],requests:[],updates:null};
 const Updates=require(updaterPath).MouseUpdates;
 state.restore=attachTransport(Updates,config.route,state.requests,value=>{state.updates=value;});
 // Observe only the owned shell's actual trusted input. The final Install click
 // is logged before the inspector disconnects and before production quit.
 state.win.webContents.on('console-message',(_event,...args)=>{
  const detail=_event&&typeof _event.message==='string'?_event:args[0]&&typeof args[0]==='object'?args[0]:{message:args[1]};
  if(typeof detail.message==='string'&&detail.message.startsWith('MOUSE_637_BUTTON_CLICK '))console.log(detail.message);
 });
 globalThis.__mouse657Button=state;
 return{version:e.app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,packaged:e.app.isPackaged,
  executable:process.execPath,profile:e.app.getPath('userData'),appPath,updaterBlobSHA:blob,
  installerSha256:crypto.createHash('sha256').update(fs.readFileSync(p.join(appPath,'mouse-install-update.cjs'))).digest('hex'),
  ...(process.platform==='linux'?{linuxInstallerSha256:crypto.createHash('sha256').update(fs.readFileSync(p.join(appPath,'mouse-linux-update.cjs'))).digest('hex')}:{}),
  transportOnly:true,selectionUnchanged:true,verificationUnchanged:true,installerUnchanged:true};
}
// Serialized into the already authenticated predecessor main process. Never
// select another window or change profile preferences/minimum dimensions.
function ownedMacWindow(command='read',requested=null){
 const require=globalThis.require||(process.mainModule&&process.mainModule.require.bind(process.mainModule));
 const e=require('electron'),p=require('node:path'),w=globalThis.__mouse657Button?.win;
 if(process.platform!=='darwin'||process.env.CI!=='true'||!p.isAbsolute(process.env.MOUSE_TEST_PROFILE||'')||!e.app.isPackaged||!['6.0.65'].includes(e.app.getVersion())||!w||w.isDestroyed()||!/\/mouse\/index\.html$/.test(w.webContents.getURL()))throw Error('Expected owned installed CI Mac predecessor window');
 if(command==='leave-fullscreen'){
  if(w.isFullScreen())w.setFullScreen(false);
  if(w.isSimpleFullScreen())w.setSimpleFullScreen(false);
 }else if(command==='unmaximize'){
  if(w.isFullScreen()||w.isSimpleFullScreen())throw Error('Predecessor fullscreen transition has not finished');
  if(w.isMaximized())w.unmaximize();
 }else if(command==='set-bounds'){
  if(w.isFullScreen()||w.isSimpleFullScreen())throw Error('Predecessor fullscreen transition has not finished');
  const area=e.screen.getDisplayMatching(w.getBounds()).workArea,min=w.getMinimumSize();
  if(!requested||!['x','y','width','height'].every(key=>Number.isSafeInteger(requested[key]))||requested.width<Math.max(1,min[0])||requested.height<Math.max(1,min[1])||requested.x<area.x||requested.y<area.y||requested.x+requested.width>area.x+area.width||requested.y+requested.height>area.y+area.height)throw Error('Requested predecessor bounds do not fit the live work area and unchanged minimum size');
  // The predecessor's borderless window can retain work-area-sized normal
  // bounds after unmaximize(). Its observed isMaximized() remains true until
  // a smaller explicit frame is applied. Never click before the final native
  // normal-mode and viewport checks below have read back the changed frame.
  if(w.isMaximized())w.unmaximize();
  w.setBounds(requested,false);
 }else if(command!=='read')throw Error('Unknown predecessor window preparation command');
 const rect=value=>({x:value.x,y:value.y,width:value.width,height:value.height}),windowBounds=rect(w.getBounds()),display=e.screen.getDisplayMatching(windowBounds);
 return{pid:process.pid,windowId:w.id,at:Date.now(),coordinateSpace:'quartz-screen-points',windowBounds,contentBounds:rect(w.getContentBounds()),minimumSize:[...w.getMinimumSize()],
  fullScreen:w.isFullScreen(),simpleFullScreen:w.isSimpleFullScreen(),maximized:w.isMaximized(),minimized:w.isMinimized(),visible:w.isVisible(),zoomFactor:w.webContents.getZoomFactor(),
  display:{id:display.id,bounds:rect(display.bounds),workArea:rect(display.workArea),scaleFactor:display.scaleFactor}};
}
const sameRect=(a,b)=>!!a&&!!b&&['x','y','width','height'].every(key=>a[key]===b[key]);
const containsRect=(a,b)=>b.x>=a.x&&b.y>=a.y&&b.x+b.width<=a.x+a.width&&b.y+b.height<=a.y+a.height;
function validRect(rect,label){assert.ok(rect&&['x','y','width','height'].every(key=>Number.isFinite(rect[key]))&&rect.width>0&&rect.height>0,label);}
function fitMacWindowBounds(geometry){
 const {windowBounds:bounds,display,minimumSize:min}=geometry;
 validRect(bounds,'Invalid predecessor bounds');validRect(display?.bounds,'Invalid live display');validRect(display?.workArea,'Invalid live work area');
 assert.ok(containsRect(display.bounds,display.workArea),'Live work area must belong to the matching display');
 assert.ok(Array.isArray(min)&&min.length===2&&min.every(value=>Number.isFinite(value)&&value>=0),'Invalid predecessor minimum size');
 // A borderless BaseWindow resized to the entire macOS work area is reported
 // as maximized. Keep a real inset so the native normal-mode assertion and
 // trusted click coordinates remain meaningful on the 1024x768 CI display.
 const area=display.workArea,inset=8,left=Math.ceil(area.x)+inset,top=Math.ceil(area.y)+inset,right=Math.floor(area.x+area.width)-inset,bottom=Math.floor(area.y+area.height)-inset;
 assert.ok(right-left>=Math.max(1,Math.ceil(min[0]))&&bottom-top>=Math.max(1,Math.ceil(min[1])),'Live work area cannot fit the unchanged predecessor minimum size');
 const width=Math.min(right-left,Math.max(1,Math.ceil(min[0]),Math.round(bounds.width))),height=Math.min(bottom-top,Math.max(1,Math.ceil(min[1]),Math.round(bounds.height)));
 return{x:Math.max(left,Math.min(Math.round(bounds.x),right-width)),y:Math.max(top,Math.min(Math.round(bounds.y),bottom-height)),width,height};
}
function macWindowReady(geometry){
 fitMacWindowBounds(geometry);validRect(geometry.contentBounds,'Invalid predecessor content bounds');
 assert.equal(geometry.coordinateSpace,'quartz-screen-points');assert.equal(geometry.zoomFactor,1,'Native predecessor coordinates require an unzoomed shell');
 assert.ok(geometry.visible&&!geometry.minimized&&!geometry.fullScreen&&!geometry.simpleFullScreen&&!geometry.maximized,'Predecessor window must be visible in normal mode');
 assert.ok(containsRect(geometry.display.workArea,geometry.windowBounds)&&containsRect(geometry.windowBounds,geometry.contentBounds)&&containsRect(geometry.display.workArea,geometry.contentBounds),'Actual predecessor window and content must fit the live work area');
}
function sameMacGeometry(a,b){
 return a.pid===b.pid&&a.windowId===b.windowId&&sameRect(a.windowBounds,b.windowBounds)&&sameRect(a.contentBounds,b.contentBounds)&&a.zoomFactor===b.zoomFactor&&JSON.stringify(a.display)===JSON.stringify(b.display)&&JSON.stringify(a.minimumSize)===JSON.stringify(b.minimumSize);
}
const viewportMatches=(viewport,geometry)=>viewport?.width===geometry.contentBounds.width&&viewport?.height===geometry.contentBounds.height;
async function prepareMacPredecessorWindow({operate,renderer,until,receipt,pid}){
 const read=async()=>receipt.lastObserved=await operate('read');
 receipt.before=await read();assert.equal(receipt.before.pid,pid);receipt.commands=[];
 if(receipt.before.fullScreen||receipt.before.simpleFullScreen){
  receipt.commands.push('leave-fullscreen');await operate('leave-fullscreen');
  await until(async()=>{const value=await read();return !value.fullScreen&&!value.simpleFullScreen&&value;},'predecessor exits fullscreen');
 }
 if(receipt.lastObserved.maximized){
  receipt.commands.push('unmaximize');await operate('unmaximize');
  receipt.afterUnmaximize=await read();
 }
 receipt.beforePlacement=await read();assert.deepEqual(receipt.beforePlacement.minimumSize,receipt.before.minimumSize);
 receipt.requested=fitMacWindowBounds(receipt.beforePlacement);
 if(!sameRect(receipt.beforePlacement.windowBounds,receipt.requested)){
  receipt.commands.push('set-bounds');await operate('set-bounds',receipt.requested);
 }
 receipt.after=await until(async()=>{
  const first=await read();macWindowReady(first);
  if(!sameRect(first.windowBounds,receipt.requested)||JSON.stringify(first.display)!==JSON.stringify(receipt.beforePlacement.display))return false;
  receipt.viewport=await renderer();const second=await read();macWindowReady(second);
  return sameMacGeometry(first,second)&&viewportMatches(receipt.viewport,second)&&second;
 },'predecessor window and renderer fit live work area');
 assert.equal(receipt.after.pid,pid);assert.equal(receipt.after.windowId,receipt.before.windowId);assert.deepEqual(receipt.after.minimumSize,receipt.before.minimumSize);
 return receipt;
}
function macTargetPoint(geometry,hit,prepared){
 macWindowReady(geometry);assert.ok(sameMacGeometry(geometry,prepared),'Predecessor geometry changed after window preparation');
 assert.ok(hit?.ready===true&&Number.isFinite(hit.x)&&Number.isFinite(hit.y)&&viewportMatches(hit.viewport,geometry),'Fresh predecessor target must match the settled renderer viewport');
 assert.ok(hit.x>=0&&hit.y>=0&&hit.x<hit.viewport.width&&hit.y<hit.viewport.height,'Predecessor target lies outside the renderer viewport');
 // Electron Mac bounds and CGEvent positions are logical/Quartz points.
 // display.scaleFactor is evidence only, never a multiplier for this point.
 const point={x:Math.round(geometry.contentBounds.x+hit.x),y:Math.round(geometry.contentBounds.y+hit.y)};
 for(const rect of [geometry.display.bounds,geometry.display.workArea,geometry.windowBounds,geometry.contentBounds])assert.ok(point.x>=rect.x&&point.y>=rect.y&&point.x<rect.x+rect.width&&point.y<rect.y+rect.height,'Native predecessor target must be on-screen inside the live work area and content');
 return point;
}
// Read-only browser observation. A fresh published65 profile can offer its
// avatar collection after mouseReady, independently of completed onboarding.
async function observePredecessorAvatar(){
 if(globalThis.MouseNative?.version!=='6.0.65'||MouseNative.platform!=='darwin'||MouseNative.test!==true||typeof MouseNative.profile!=='function')throw Error('Expected the owned published65 profile observer');
 const profile=await MouseNative.profile('state'),picker=document.querySelector('#mouse-avatar-picker');
 const value={profile,picker:{present:!!picker,open:picker?.open===true,modal:!!picker?.matches(':modal')}};
 // Observe a rejected pending sample during its existing read, never after the
 // deadline. No profile text, page URLs, modal commands or extra IPC is added.
 if(profile?.avatarChoicePending===true&&!(value.picker.present&&value.picker.open&&value.picker.modal)){
  try{
   const model=globalThis.MouseTest?.model,ui=globalThis.MouseTest?.settingsUI?.avatarPicker,dialogs=document.querySelectorAll('dialog[open]');
   const known=new Set(['mouse-avatar-picker','settings-dialog','choice-dialog','mouse-account-dialog','mouse-welcome-dialog']);
   const flag=value=>typeof value==='boolean'?value:null,choice=(value,allowed)=>allowed.includes(value)?value:null;
   value.passive={schema:1,observedAt:Date.now(),documentTimeOrigin:Number.isFinite(globalThis.performance?.timeOrigin)?performance.timeOrigin:null,
    readyState:choice(document.readyState,['loading','interactive','complete']),mouseReady:choice(document.documentElement.dataset.mouseReady,['true','false','error']),
    visibility:choice(document.visibilityState,['visible','hidden']),modelReady:flag(model?.ready),privateMode:flag(model?.privateMode),settingsOpen:flag(model?.settingsOpen),
    avatarRendererOpen:typeof ui?.isOpen==='function'?flag(ui.isOpen()):null,avatarNativeOverlay:picker?.hasAttribute('data-native-page-overlay')===true,
    avatarBodyOverlay:document.body.classList.contains('avatar-overlay-open'),settingsBodyOverlay:document.body.classList.contains('settings-overlay-open'),
    openDialogCount:dialogs.length,openDialogs:Array.from(dialogs).slice(0,16).map(dialog=>({id:known.has(dialog.id)?dialog.id:'other',modal:dialog.matches(':modal')}))};
  }catch{value.passive={schema:1,unavailable:true};}
 }
 return value;
}
function predecessorAvatarReadExpression(){
 // The same owned WebContents and the same one renderer evaluation supply the
 // sample. Optional synchronous getters cannot replace its original refusal.
 return `(async()=>{const w=__mouse657Button.win,wc=w.webContents,value=await wc.executeJavaScript(${JSON.stringify('('+observePredecessorAvatar.toString()+')()')});if(value.passive){try{value.passive.main={pid:process.pid,windowId:w.id,webContentsId:wc.id,isLoading:wc.isLoading(),isLoadingMainFrame:wc.isLoadingMainFrame()};}catch{value.passive.main={unavailable:true};}}return value;})()`;
}
function avatarObservation(value){
 assert.ok(value&&value.profile&&typeof value.profile==='object'&&!Array.isArray(value.profile),'Actual predecessor profile state required');
 const {avatarChoicePending,...preserved}=value.profile;
 assert.equal(typeof avatarChoicePending,'boolean');
 assert.ok(value.picker&&['present','open','modal'].every(key=>typeof value.picker[key]==='boolean'),'Actual avatar dialog state required');
 // Hash the complete public state except the one choice flag. Neither the
 // driver nor the evidence contains profile text or avatar data URLs.
 const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
 const observed={profile:{avatarChoicePending,avatarPresent:value.profile.avatar!==null,preservedSha256:hash(JSON.stringify(canonical(preserved)))},picker:{...value.picker}};
 if(avatarChoicePending&&!(value.picker.present&&value.picker.open&&value.picker.modal)&&value.passive)observed.passive=value.passive;
 return observed;
}
async function preparePredecessorAvatar({read,click,capture,until,receipt}){
 Object.assign(receipt,{schema:1,version:'6.0.65',performed:false,complete:false,nativeInputs:[],captures:[]});
 receipt.before=await read();
 assert.equal(receipt.before.picker.present,true,'Published65 avatar picker must exist');
 if(!receipt.before.profile.avatarChoicePending){
  assert.equal(receipt.before.picker.open,false,'An ordinary open avatar picker is not a first-run offer');
  assert.equal(receipt.before.picker.modal,false);
  receipt.after=await read();assert.deepEqual(receipt.after,receipt.before);
  receipt.complete=true;return receipt;
 }
 assert.equal(receipt.before.profile.avatarPresent,false,'An existing avatar must never be dismissed as a first-run offer');
 const initial=receipt.before;
 receipt.before=await until(async()=>{
  const value=await read();receipt.lastObserved=value;
  assert.deepEqual(value.profile,initial.profile,'Predecessor profile changed before its native choice');
  return value.picker.present&&value.picker.open&&value.picker.modal&&value;
 },'observed published65 first-run avatar offer');
 await capture('predecessor-avatar',receipt.captures);
 await click(AVATAR_CANCEL,{ledger:receipt.nativeInputs});
 receipt.performed=true;
 receipt.after=await until(async()=>{
  const value=await read();receipt.lastObserved=value;
  assert.equal(value.profile.preservedSha256,receipt.before.profile.preservedSha256,'Native skip changed predecessor profile presentation or identity');
  return value.profile.avatarChoicePending===false&&value.profile.avatarPresent===false&&value.picker.present&&!value.picker.open&&!value.picker.modal&&value;
 },'native predecessor skip persists and closes');
 assert.equal(receipt.nativeInputs.length,1,'One witnessed native skip is required');
 assert.equal(receipt.nativeInputs[0].selector,AVATAR_CANCEL);
 assert.equal(receipt.captures.length,1,'Observed first-run offer requires its actual compositor capture');
 receipt.complete=true;return receipt;
}
// Preserve the actual rejected hit (including clipping and top-layer dialogs)
// instead of reducing it to false, which hid the Source8 failure diagnosis.
async function waitNativeTarget({read,until,receipt,selector}){
 Object.assign(receipt,{selector,attempts:0});
 return until(async()=>{
  const value=await read();receipt.last=value;receipt.at=Date.now();receipt.attempts++;
  if(value?.ready!==true)throw Error('Native target is not ready: '+JSON.stringify(value));
  return value;
 },'native update target '+selector);
}
async function connect(url){
 assert.match(url,/^ws:\/\/127\.0\.0\.1:\d+\//);const socket=new WebSocket(url),pending=new Map();let sequence=0;
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 socket.addEventListener('message',event=>{const value=JSON.parse(event.data),wait=pending.get(value.id);if(wait){pending.delete(value.id);clearTimeout(wait.timer);value.error?wait.reject(Error(JSON.stringify(value.error))):wait.resolve(value.result);}});
 socket.addEventListener('close',()=>{for(const wait of pending.values()){clearTimeout(wait.timer);wait.reject(Error('Owned main inspector closed'));}pending.clear();});
 return{close:async()=>{if(socket.readyState===WebSocket.CLOSED)return;await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Main inspector did not close before install')),2000);socket.addEventListener('close',()=>{clearTimeout(t);resolve();},{once:true});socket.close();});assert.equal(socket.readyState,WebSocket.CLOSED);},
  send:(method,params={})=>new Promise((resolve,reject)=>{const id=++sequence,timer=setTimeout(()=>{pending.delete(id);reject(Error('Main inspector timeout: '+method));},12000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));})};
}
async function evaluate(client,expression){const result=await client.send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||result.exceptionDetails.text);return result.result.value;}
async function digest(file){const value=crypto.createHash('sha256');for await(const chunk of sync.createReadStream(file))value.update(chunk);return value.digest('hex');}
async function main(input){
 validateInput(input);assert.equal(process.env.CI,'true');
 const started=Date.now(),deadline=started+BUDGET;
 const facts={schema:1,ok:false,fromVersion:FROM,toVersion:TO,platform:process.platform,arch:process.arch,budgetMs:BUDGET,
  physicalUserDeviceVerified:false,publicChannelDownloadVerified:false,method:'unchanged installed predecessor with CI-only fetch transport; native UI and stock installer',
  stage:'candidate-identity',baseline:input.baseline,package:input.candidate,nativeInputs:[],captures:[],fixtureRequests:[]};
 await fs.mkdir(input.output,{recursive:true});
 const report=path.join(input.output,PREFIX+'.json'),appLog=path.join(input.output,PREFIX+'-app.log');
 const save=()=>fs.writeFile(report,JSON.stringify(facts,null,2)+'\n');
 async function until(read,label,ms=20000){const stop=Math.min(deadline,Date.now()+ms);let last;while(Date.now()<stop){try{last=await read();if(last)return last;}catch(error){last=error.message;}await sleep(100);}throw Error(label+': '+JSON.stringify(last));}
 let fixture,profileFixture,child,log,client,closed=false,exited,failureSnapshot;
 async function native(config){
  const args=[path.join(__dirname,'mouse-637-update-window.py'),JSON.stringify({...config,profile:input.profile,executable:input.executable,packageFormat:input.packageFormat,output:input.output,ownerSentinel:input.ownerSentinel,timeoutMs:20000,quitTimeoutMs:20000})];
  return new Promise((resolve,reject)=>{const proc=cp.spawn(input.python,args,{env:{...process.env,CI:'true',MOUSE_TEST_PROFILE:input.profile},stdio:['ignore','pipe','pipe']});let out='',err='';
   const timer=setTimeout(()=>{proc.kill();reject(Error('Native update window helper exceeded its bounded deadline'));},Math.min(45000,Math.max(1,deadline-Date.now())));
   proc.stdout.on('data',x=>{out+=x;if(out.length>2*1024*1024)proc.kill();});proc.stderr.on('data',x=>{err+=x;if(err.length>65536)proc.kill();});
   proc.once('error',error=>{clearTimeout(timer);reject(error);});proc.once('exit',code=>{clearTimeout(timer);if(code!==0)return reject(Error('Native update window helper failed: '+err.slice(-8000)+' '+out.slice(-8000)));try{resolve(JSON.parse(out));}catch(error){reject(Error('Native helper did not return JSON: '+error.message));}});
  });
 }
 try{
  const st=await fs.lstat(input.candidate.path);assert.ok(st.isFile()&&!st.isSymbolicLink());assert.equal(st.size,input.candidate.size);assert.equal(await digest(input.candidate.path),input.candidate.sha256);
  const prior=JSON.parse(await fs.readFile(input.state,'utf8'));assert.equal(prior.version,FROM);assert.ok(Number.isSafeInteger(prior.pid)&&prior.pid>0);facts.previousWriterPid=prior.pid;
  assert.ok(Number.isSafeInteger(prior.port)&&prior.port>0);assert.equal(prior.origin,'http://127.0.0.1:'+prior.port);
  profileFixture=http.createServer((_req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end('<!doctype html><title>Mouse637 preserved profile fixture</title><h1>Local profile upgrade</h1><input id="value"><script>document.querySelector("input").value=localStorage.getItem("mouse657upgrade")||""</script>');});
  await new Promise((resolve,reject)=>{profileFixture.once('error',reject);profileFixture.listen(prior.port,'127.0.0.1',resolve);});
  const channel=channelFor(input.candidate);
  fixture=http.createServer((req,res)=>{
   const row={path:req.url,method:req.method,at:Date.now(),bytes:0,complete:false};facts.fixtureRequests.push(row);
   if(req.method!=='GET'||!['/channel','/package'].includes(req.url)){res.writeHead(403);res.end();return;}
   if(req.url==='/channel'){const data=Buffer.from(JSON.stringify(channel));row.bytes=data.length;res.writeHead(200,{'Content-Type':'application/json','Content-Length':data.length,'Cache-Control':'no-store'});res.end(data);row.complete=true;}
   else{res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':input.candidate.size,'Cache-Control':'no-store'});const stream=sync.createReadStream(input.candidate.path);stream.on('data',chunk=>{row.bytes+=chunk.length;});stream.once('error',error=>res.destroy(error));res.once('finish',()=>{row.complete=true;});stream.pipe(res);}
  });
  await new Promise((resolve,reject)=>{fixture.once('error',reject);fixture.listen(0,'127.0.0.1',resolve);});
  const fixtureOrigin='http://127.0.0.1:'+fixture.address().port;
  const reserve=net.createServer();await new Promise(resolve=>reserve.listen(0,'127.0.0.1',resolve));const port=reserve.address().port;await new Promise(resolve=>reserve.close(resolve));
  log=sync.createWriteStream(appLog,{flags:'w'});
  const env={...process.env,CI:'true',MOUSE_TEST_PROFILE:input.profile};for(const key of ['ELECTRON_RUN_AS_NODE','APPIMAGE','APPDIR','GH_TOKEN','GITHUB_TOKEN','NODE_OPTIONS'])delete env[key];
  child=cp.spawn(input.executable,['--inspect=127.0.0.1:'+port],{env,stdio:['ignore','pipe','pipe']});child.stdout.pipe(log,{end:false});child.stderr.pipe(log,{end:false});
  exited=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>{closed=true;resolve({code,signal});});});
  facts.launcherPid=child.pid;facts.stage='predecessor-startup';await save();
  const target=await until(async()=>{assert.equal(closed,false,'Predecessor quit before update UI');const r=await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1500)});assert.equal(r.ok,true);const rows=await r.json();assert.equal(rows.length,1);return rows[0];},'owned predecessor main inspector');
  client=await connect(target.webSocketDebuggerUrl);
  const rq="(globalThis.require||(process.mainModule&&process.mainModule.require.bind(process.mainModule)))";
  await until(()=>evaluate(client,`(async()=>{const e=${rq}('electron');if(!e.app.isReady())return false;const w=e.BaseWindow.getAllWindows().find(w=>!w.isDestroyed()&&w.webContents&&!w.webContents.isDestroyed()&&/\\/mouse\\/index\\.html$/.test(w.webContents.getURL()));if(!w)return false;return w.webContents.executeJavaScript('document.documentElement.dataset.mouseReady===\"true\"');})()`),'published65 ready shell',40000);
  const code=fixtureTransport.toString()+'\n'+attachTransport.toString()+'\n('+injection.toString()+')('+JSON.stringify({profile:input.profile,fromVersion:FROM,updaterBlobSHA:UPDATER_BLOB,route:{[channels[process.platform]]:fixtureOrigin+'/channel',[input.candidate.url]:fixtureOrigin+'/package'}})+')';
  facts.oldProcess=await evaluate(client,code);assert.equal(facts.oldProcess.version,FROM);assert.notEqual(facts.oldProcess.pid,prior.pid);assert.equal(facts.oldProcess.platform,process.platform);assert.equal(facts.oldProcess.arch,process.arch);assert.equal(facts.oldProcess.updaterBlobSHA,UPDATER_BLOB);
  const shell=expression=>evaluate(client,'__mouse657Button.win.webContents.executeJavaScript('+JSON.stringify(expression)+')');
  facts.roomsBeforeUpdate=require('./mouse666-profile-upgrade.cjs').profileRooms(await shell('MouseNative.desktops("state")'),prior.pageId,prior.url);
  assert.deepEqual(facts.roomsBeforeUpdate,prior.rooms,'Published updater opened another room or tab');
  await shell(`(()=>{globalThis.__mouse657ButtonClicks=[];const selectors=${JSON.stringify([AVATAR_CANCEL,'#settings-button','#settings-sidebar-update','#version-button','#update-download','#update-install'])};document.addEventListener('click',event=>{const selector=selectors.find(value=>event.target.closest(value));if(!selector)return;const row={selector,trusted:event.isTrusted,type:event.type,button:event.button,x:event.clientX,y:event.clientY,at:Date.now()};__mouse657ButtonClicks.push(row);console.log('MOUSE_637_BUTTON_CLICK '+JSON.stringify(row));},true);return true;})()`);
  async function click(selector,{disconnect=false,ledger=facts.nativeInputs}={}){
   await evaluate(client,`(()=>{const e=${rq}('electron'),w=__mouse657Button.win;e.app.focus({steal:true});w.show();w.focus();w.webContents.focus();return true;})()`);
   await until(()=>evaluate(client,'__mouse657Button.win.isFocused()'),'native predecessor focus');
   let preparation,macOperate;
   if(process.platform==='darwin'){
    preparation={selector,at:Date.now()};(facts.windowPreparations??=[]).push(preparation);
    macOperate=(command='read',bounds=null)=>evaluate(client,'('+ownedMacWindow.toString()+')('+JSON.stringify(command)+','+JSON.stringify(bounds)+')');
    await prepareMacPredecessorWindow({operate:macOperate,renderer:()=>shell('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve({width:innerWidth,height:innerHeight,devicePixelRatio}))))'),until,receipt:preparation,pid:facts.oldProcess.pid});
   }
   await shell('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"nearest",inline:"nearest"});true');
   const hitCode='('+nativeHitTarget.toString()+')(document.querySelector('+JSON.stringify(selector)+'))';
   const observation={};(facts.targetObservations??=[]).push(observation);
   const hit=await waitNativeTarget({read:()=>shell('(()=>{const hit='+hitCode+';return{...hit,viewport:{width:innerWidth,height:innerHeight,devicePixelRatio},openDialogs:[...document.querySelectorAll("dialog[open]")].map(d=>({id:d.id,modal:d.matches(":modal")})),activeElement:{tag:document.activeElement?.tagName,id:document.activeElement?.id}};})()'),until,receipt:observation,selector});
   let point;
   if(macOperate){const geometry=await macOperate();preparation.target={...geometry,hit};point=macTargetPoint(geometry,hit,preparation.after);preparation.target.point=point;}
   else point=await evaluate(client,`(()=>{const e=${rq}('electron'),r=__mouse657Button.win.getContentBounds(),p={x:Math.round(r.x+${hit.x}),y:Math.round(r.y+${hit.y})};return process.platform==='win32'?e.screen.dipToScreenPoint(p):p;})()`);
   if(disconnect){await client.close();client=null;facts.inspectorClosedBeforeInstall=true;await save();}
   const result=await native({action:'click',pid:facts.oldProcess.pid,x:point.x,y:point.y});assert.equal(result.ok,true);
   const row={selector,point,source:process.platform==='darwin'?'CGEvent':process.platform==='win32'?'User32':'XTest',at:Date.now(),driver:result};ledger.push(row);
   if(preparation)row.geometry=preparation.target;
   if(!disconnect)row.event=await until(async()=>{const rows=await shell('__mouse657ButtonClicks');return rows.find(event=>event.selector===selector&&event.trusted===true&&event.button===0);},'trusted update click '+selector);
   await save();return row;
  }
  async function snapshot(label,ledger=facts.captures){
   const filename='mouse-637-update-button-'+label+'.png',file=path.join(input.output,filename);
   const result=await evaluate(client,`(async()=>{const require=${rq},w=__mouse657Button.win;await w.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');const png=(await w.webContents.capturePage()).toPNG();require('node:fs').writeFileSync(${JSON.stringify(file)},png);return{filename:${JSON.stringify(filename)},bytes:png.length,sha256:require('node:crypto').createHash('sha256').update(png).digest('hex'),source:'installed shell compositor',width:png.readUInt32BE(16),height:png.readUInt32BE(20)};})()`);
   assert.ok(result.bytes>1000&&result.width>0&&result.height>0);ledger.push(result);await save();
  }
  failureSnapshot=()=>snapshot('failure',facts.failureCaptures??=[]);
  facts.stage='predecessor-avatar';
  await preparePredecessorAvatar({read:async()=>avatarObservation(await evaluate(client,predecessorAvatarReadExpression())),click,capture:snapshot,until,receipt:facts.predecessorPreparation={}});
  await save();facts.stage='native-settings';
  const state=()=>evaluate(client,'__mouse657Button.updates&&({...__mouse657Button.updates.state})');
  if(usesSettingsUpdate(FROM)){await click('#settings-button');await until(()=>shell('document.querySelector("#settings-dialog").open'),'published predecessor Settings opens');await click('#settings-sidebar-update');}
  else await click('#version-button');
  facts.available=await until(async()=>{const value=await state();if(value?.phase==='error')throw Error(value.error);return value?.phase==='available'&&value;},'published65 discovers candidate');
  assert.equal(facts.available.currentVersion,FROM);assert.equal(facts.available.availableVersion,TO);assert.equal(facts.available.channel,'static');await snapshot('available');
  facts.stage='native-download';await click('#update-download');facts.downloaded=await until(async()=>{const value=await state();if(value?.phase==='error')throw Error(value.error);return value?.phase==='ready'&&value;},'published65 validates downloaded candidate',60000);
  assert.equal(facts.downloaded.canInstall,true);assert.equal(facts.downloaded.percent,100);
  facts.download=await evaluate(client,'({file:__mouse657Button.updates.file,candidate:__mouse657Button.updates.candidate,requests:__mouse657Button.requests})');
  assert.equal(facts.download.candidate.version,TO);assert.equal(facts.download.candidate.hash,input.candidate.sha256);assert.equal(facts.download.candidate.size,input.candidate.size);assert.equal(facts.download.candidate.url,input.candidate.url);assert.equal(await digest(facts.download.file),input.candidate.sha256);
  await snapshot('ready');facts.stage='native-install';const installClick=await click('#update-install',{disconnect:true});
  const receiptName={darwin:'mouse-update-receipt.json',win32:'mouse-windows-update-receipt.json',linux:'mouse-linux-update-receipt.json'}[process.platform],receipt=path.join(input.profile,receiptName);
  facts.installerReceipt=await until(()=>fs.readFile(receipt,'utf8').then(JSON.parse),'stock installer writes receipt',120000);assert.equal(facts.installerReceipt.version,TO);assert.ok(path.isAbsolute(facts.installerReceipt.stage));facts.stage='automatic-relaunch';await save();
  const oldExit=await until(()=>closed&&exited,'predecessor quits through production lifecycle',90000);assert.equal(oldExit.code,0);assert.equal(oldExit.signal,null);facts.oldExit=oldExit;
  await new Promise(resolve=>log.end(resolve));
  const oldText=await fs.readFile(appLog,'utf8');assert.ok(oldText.includes('MOUSE_EXIT_SAVED')&&oldText.includes('MOUSE_APP_QUIT'));
  facts.oldLifecycle={exitSaved:true,quit:true,appLog:{filename:PREFIX+'-app.log',bytes:Buffer.byteLength(oldText),sha256:hash(oldText)}};
  const events=oldText.split(/\r?\n/).filter(line=>line.startsWith('MOUSE_637_BUTTON_CLICK ')).map(line=>JSON.parse(line.slice('MOUSE_637_BUTTON_CLICK '.length)));
  installClick.event=events.find(event=>event.selector==='#update-install'&&event.trusted===true&&event.button===0);assert.ok(installClick.event,'Install used a real trusted native click');
  const ready=path.join(facts.installerReceipt.stage,'READY');
  await until(async()=>{const value=await fs.readFile(ready,'utf8');return value===TO&&!sync.existsSync(receipt);},'automatic66 startup acknowledgement',150000);
  const startup=await fs.readFile(path.join(input.profile,'mouse-startup.log'),'utf8');assert.ok(startup.includes('MOUSE_READY '+TO));
  facts.acknowledgement={version:TO,readyPath:ready,readySha256:await digest(ready),receiptRemoved:!sync.existsSync(receipt),startupLogSha256:hash(startup),startupReady:true};
  // Keep the actual bounded lifecycle bytes outside the temporary profile so
  // the independent publisher can recompute hashes and verify event ordering.
  async function archive(filename,bytes,limit=16*1024*1024){
   const data=Buffer.isBuffer(bytes)?bytes:Buffer.from(bytes);assert.ok(data.length>0&&data.length<=limit);
   await fs.writeFile(path.join(input.output,filename),data);
   return{filename,bytes:data.length,sha256:hash(data)};
  }
  facts.acknowledgement.evidence={ready:await archive(PREFIX+'-ready.log',await fs.readFile(ready),32),
   startup:await archive(PREFIX+'-startup-ready.log',startup)};
  if(process.platform==='linux')assert.equal(await digest(input.executable),input.candidate.sha256);
  facts.newProcess=await native({action:'witness-quit',excludePid:facts.oldProcess.pid,after:started,expectedVersion:TO});
  assert.equal(facts.newProcess.ok,true);assert.ok(Number.isSafeInteger(facts.newProcess.process?.pid)&&facts.newProcess.process.pid>0);assert.notEqual(facts.newProcess.process.pid,facts.oldProcess.pid);assert.notEqual(facts.newProcess.process.pid,prior.pid);assert.equal(facts.newProcess.window?.visible,true);assert.equal(facts.newProcess.exit?.observed,true);assert.equal(facts.newProcess.exit?.graceful,true);
  const after=await fs.readFile(path.join(input.profile,'mouse-startup.log'),'utf8'),newReady=after.lastIndexOf('MOUSE_READY '+TO);assert.ok(newReady>=0&&after.slice(newReady).includes('MOUSE_EXIT_SAVED')&&after.slice(newReady).includes('MOUSE_APP_QUIT'));
  facts.newLifecycle={ready:true,exitSaved:true,quit:true,startupLogSha256:hash(after)};
  facts.newLifecycle.evidence=await archive(PREFIX+'-startup-quit.log',after);
  assert.ok(facts.fixtureRequests.some(r=>r.path==='/channel'&&r.complete));assert.ok(facts.fixtureRequests.some(r=>r.path==='/package'&&r.complete&&r.bytes===input.candidate.size));
  facts.ok=true;facts.stage='complete';facts.elapsedMs=Date.now()-started;assert.ok(facts.elapsedMs<BUDGET);await save();console.log('MOUSE_637_UPDATE_BUTTON_NATIVE_PASS');
 }catch(error){
  facts.error={stage:facts.stage,message:error.message,stack:error.stack};
  if(client&&failureSnapshot)try{await failureSnapshot();}catch(captureError){facts.failureCaptureError=captureError.message;}
  facts.elapsedMs=Date.now()-started;await save();throw error;
 }
 finally{
  await client?.close();
  if(child&&!closed){child.kill();await Promise.race([exited.catch(()=>{}),sleep(3000)]);if(!closed)child.kill('SIGKILL');}
  if(log&&!log.writableEnded)await new Promise(resolve=>log.end(resolve));
  for(const server of [fixture,profileFixture])if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 }
}
module.exports={validateInput,channelFor,fixtureTransport,attachTransport,injection,ownedMacWindow,fitMacWindowBounds,prepareMacPredecessorWindow,macTargetPoint,observePredecessorAvatar,predecessorAvatarReadExpression,avatarObservation,preparePredecessorAvatar,waitNativeTarget,AVATAR_CANCEL,versionFor,usesSettingsUpdate,FROM,TO,SOURCE,UPDATER_BLOB,PREFIX};
if(require.main===module)main(JSON.parse(process.argv[2]||'{}')).catch(error=>{console.error(error);process.exitCode=1;});
