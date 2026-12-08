'use strict';
// Installed Windows65 files-only Flash. The retained RTC observers are passive;
// consent and file operations use the shipped services and real User32 input.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const {observeRTC,readRTC,observeMainGeometry,labelConnectionInput}=require('./mouse-662-connections-smoke.cjs');
function validateConfig(config,runtime=process){
 assert.equal(runtime.platform,'win32');assert.equal(runtime.arch,'x64');assert.equal(runtime.env.CI,'true');
 assert.ok(runtime.argv.some(flag=>['--mouse-660-connections-smoke','--mouse-660-connections-read'].includes(flag)));
 assert.equal(config?.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(config.version,'6.0.65');
 for(const key of ['profile','output','downloads'])assert.ok(path.win32.isAbsolute(config[key]));
 assert.equal(path.win32.normalize(config.profile).toLowerCase(),path.win32.normalize(runtime.env.MOUSE_TEST_PROFILE||'').toLowerCase());
 assert.equal(path.win32.dirname(config.downloads).toLowerCase(),path.win32.dirname(config.profile).toLowerCase());
 assert.notEqual(path.win32.normalize(config.downloads).toLowerCase(),path.win32.normalize(config.profile).toLowerCase());
 for(const value of [config.source,config.execution]){assert.match(value?.sha||'',/^[a-f0-9]{40}$/);assert.match(value?.runId||'',/^[1-9]\d*$/);assert.match(value?.attempt||'',/^[1-9]\d*$/);}
 assert.equal(config.package?.name,'Mouse-Browser-6.0.65-Windows-x64.exe');assert.match(config.package.sha256||'',/^[a-f0-9]{64}$/);assert.ok(Number.isSafeInteger(config.package.size)&&config.package.size>0);
 for(const name of ['url','peerUrl']){const url=new URL(config[name]);assert.equal(url.protocol,'http:');assert.equal(url.hostname,'127.0.0.1');assert.ok(url.port);assert.equal(url.username,'');assert.equal(url.password,'');}
 assert.equal(new URL(config.peerUrl).origin,new URL(config.url).origin);return config;
}
module.exports=async function run({app,win,browser,store,desktopService,flashService,libraryService,expectedVersion='6.0.65'}){
 const mode=process.argv.includes('--mouse-660-connections-read')?'read':'write',electron=require('electron'),{safeStorage,shell}=electron;
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.isPackaged,true);assert.equal(expectedVersion,'6.0.65');assert.equal(app.getVersion(),expectedVersion);
 assert.ok(path.isAbsolute(process.env.MOUSE_TEST_PROFILE||'')&&path.isAbsolute(process.env.MOUSE_664_WINDOWS_CONFIG||''));
 const config=validateConfig(JSON.parse(await fs.readFile(process.env.MOUSE_664_WINDOWS_CONFIG,'utf8')));
 assert.equal((await fs.realpath(app.getPath('userData'))).toLowerCase(),(await fs.realpath(config.profile)).toLowerCase());
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(config.profile,path.resolve(process.env.MOUSE_TEST_PROFILE));assert.ok(path.isAbsolute(config.output)&&/^[a-f0-9]{40}$/.test(config.source.sha));
 assert.ok(path.isAbsolute(config.downloads)&&path.dirname(config.downloads)===path.dirname(config.profile));assert.equal(new URL(config.peerUrl).origin,new URL(config.url).origin);
 const report={schema:1,mode,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,packaged:true,actualInstalled:true,fixtureOnly:true,physicalUserDevicesVerified:false,
  source:config.source,execution:config.execution,package:config.package,profile:config.profile,downloads:config.downloads,installed:{executableSha256:sha(await fs.readFile(process.execPath)),asarSha256:sha(require('original-fs').readFileSync(path.join(process.resourcesPath,'app.asar'))),nativeAddonSha256:sha(require('original-fs').readFileSync(path.join(process.resourcesPath,'app.asar.unpacked/mouse-platform.node')))},nativeInputs:[],captures:[],checks:{},pass:false};
 assert.deepEqual(config.execution,{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT});
 const output=path.join(config.output,'connections-'+mode+'.json'),persist=()=>fs.writeFile(output,JSON.stringify(report,null,2)+'\n'),deadline=Date.now()+(mode==='write'?165000:50000);
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const until=async(predicate,label,ms=15000)=>{const end=Math.min(deadline,Date.now()+ms);do{const value=await predicate();if(value)return value;await pause(40);}while(Date.now()<end);throw Error('Installed connections timeout: '+label);};
 const bounded=async(promise,label,ms=10000)=>{let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Installed connections timeout: '+label)),Math.max(1,Math.min(ms,deadline-Date.now())));})]);}finally{clearTimeout(timer);}};
 const execute=(contents,source)=>bounded(contents.executeJavaScript(source),'renderer readback'),mainJS=source=>execute(win.webContents,source),serviceJS=(service,source)=>execute(service.window.webContents,source);
 const nativeInput=require('./mouse-windows-input.cjs').createWindowsInput(),probe=require('./mouse-633-smoke-helpers.cjs').installInputProbe;
 let peer,originalFlashBefore=flashService.beforeLoad,originalDownloadDirectory=flashService.getDownloadDirectory,oldOpenPath=shell.openPath,oldShowItem=shell.showItemInFolder;
 const folderCalls=report.folderCalls=[];
 const mainGeometry=observeMainGeometry({window:win,screen:electron.screen,ownedWindows:()=>electron.BaseWindow.getAllWindows(),record:report.checks.mainGeometry={},stage:()=>report.stage});
 const stage=async(name,work)=>{report.stage=name;mainGeometry.checkpoint('stage:'+name);await persist();console.log('MOUSE_660_CONNECTION_STAGE '+name);return work();};
 async function focus(service=null){
  const host=service?.window||win,parent=host.parentWindow||host,contents=host.webContents;
  const surface=!service?'main':service===flashService?'files':'peer';mainGeometry.checkpoint('before-focus:'+surface);
  if(parent.isMinimized())parent.restore();
  parent.show();parent.focus();if(host.parentWindow)host.show();contents.focus();
  await until(()=>parent.isFocused()&&contents.isFocused(),'owned native focus');
  mainGeometry.checkpoint('after-focus:'+surface);
 }
 async function click(selector,service=null){
  await focus(service);const host=service?.window||win,parent=host.parentWindow||host,js=source=>execute(host.webContents,source);
  await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"center",inline:"nearest"});new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const surface=host.parentWindow?{webContents:host.webContents,contentView:parent.contentView,getBounds:()=>parent.getBounds(),isFocused:()=>parent.isFocused(),isVisible:()=>parent.isVisible(),getContentBounds:()=>{const b=parent.getContentBounds(),v=host.view.getBounds();return{x:b.x+v.x,y:b.y+v.y,width:v.width,height:v.height};}}:parent;
  const driver=require('./mouse-645-account-smoke.cjs');
  const row=await driver.postNativeClick({selector,win:surface,nativeInput,js,until,ledger:report.nativeInputs,settlePresentation:()=>driver.nativeClickPresentation({selector,win:surface,browser:service?null:browser,js})});return labelConnectionInput(row,service,{flashService,peer});
 }
 async function installObserver(host){
  const wc=host.webContents,prefs=wc.getLastWebPreferences();assert.equal(prefs.sandbox,true);assert.equal(prefs.nodeIntegration,false);assert.equal(prefs.contextIsolation,true);
  await bounded(host.loadURL('about:blank'),'observer blank');wc.debugger.attach('1.3');await bounded(wc.debugger.sendCommand('Page.enable'),'observer enable');
  await bounded(wc.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument',{source:'('+observeRTC.toString()+')();('+probe.toString()+')();'}),'passive RTC observer');
 }
 async function ready(service,surface){await until(async()=>await serviceJS(service,'document.documentElement.dataset.surface==='+JSON.stringify(surface)+'&&!!document.querySelector("#local-device").textContent'),'actual '+surface+' document');const prefs=service.window.webContents.getLastWebPreferences();assert.equal(prefs.sandbox,true);assert.equal(prefs.nodeIntegration,false);assert.equal(prefs.contextIsolation,true);}
 const rtc=service=>serviceJS(service,'('+readRTC.toString()+')()');
 async function invite(from,to){
  await click('#code-fallback>summary',from);await click('#id-code-create',from);
  const text=await until(async()=>await serviceJS(from,'document.getElementById("id-code-value").value'),'real encrypted invitation');assert.ok(text.startsWith('mouse-flash://join#'));
  await click('#code-fallback>summary',to);await serviceJS(to,'(()=>{const field=document.getElementById("id-code-input");field.value='+JSON.stringify(text)+';field.dispatchEvent(new Event("input",{bubbles:true}));})()');await click('#id-code-join',to);
  const codes=await until(async()=>{const values=await Promise.all([from,to].map(service=>serviceJS(service,'document.getElementById("sas").textContent')));return values.every(Boolean)?values:null;},'device signatures and SAS',25000);
  assert.equal(codes[0],codes[1]);assert.ok(codes[0].length>=6);return{codesEqual:true,codeLength:codes[0].length};
 }
 async function screenshot(name,service=null,allowCapture=null){if(allowCapture&&!await allowCapture('before'))return false;const host=service?.window||win,image=await host.webContents.capturePage();if(allowCapture&&!await allowCapture('after'))return false;const bytes=image.toPNG(),size=image.getSize(),file=mode+'-'+name+'.png';assert.ok(bytes.length>1000&&size.width>=300&&size.height>=300);await fs.writeFile(path.join(config.output,file),bytes);report.captures.push({name:file,sha256:sha(bytes),size:bytes.length,...size,source:'installed owned WebContents.capturePage',webContentsId:host.webContents.id});return true;}
 async function history(afterRelaunch){
  await libraryService.flush();const rows=libraryService.library.data.downloads.filter(row=>row.source==='flash'&&row.path?.startsWith(config.downloads+path.sep));assert.equal(rows.length,1);
  const row=rows[0],bytes=await fs.readFile(row.path),stat=await fs.stat(row.path);assert.equal(row.state,'completed');assert.equal(row.received,bytes.length);assert.equal(row.total,bytes.length);assert.equal(row.filename,'mouse660-owned.txt');assert.match(row.id,/^flash:[a-f0-9]{32}:[a-f0-9]{32}$/);
  const expected=Buffer.from('Mouse60 owned Flash receipt\n'.repeat(8192));assert.equal(sha(bytes),sha(expected));
  await click('#downloads-button');await until(async()=>await mainJS('document.querySelector("#library-dialog").open&&!!document.querySelector('+JSON.stringify('.library-row[data-id="'+row.id+'"]')+')'),'unified Downloads row');
  const selector='.library-row[data-id="'+row.id+'"]',ui=await mainJS('(()=>{const row=document.querySelector('+JSON.stringify(selector)+');return{name:row.querySelector(".library-name").textContent,detail:row.querySelector(".library-detail").textContent,actions:[...row.querySelectorAll(".library-actions button")].map(b=>b.textContent)}})()');assert.equal(ui.name,row.filename);assert.match(ui.detail,/Флэш/);assert.deepEqual(ui.actions,['Открыть','Открыть папку']);
  const before=folderCalls.length;await click(selector+' .library-actions button:nth-child(2)');await until(()=>folderCalls.length===before+1,'native Downloads folder action');assert.equal(folderCalls.at(-1).kind,'show');assert.equal(folderCalls.at(-1).path,row.path);
  await screenshot('flash-downloads');await click('#library-close');
  return{id:row.id,filename:row.filename,source:row.source,state:row.state,size:bytes.length,sha256:sha(bytes),ino:stat.ino,mtimeMs:stat.mtimeMs,relative:path.relative(config.downloads,row.path).split(path.sep).join('/'),afterRelaunch,ui,nativeFolderOpened:true};
 }
 try{
  assert.equal(mainGeometry.initial.fitsWorkArea,true,'The actual Windows constructor frame fits its display before fixture resizing');report.checks.initialWindowFitsWorkArea=true;
  await until(()=>mainJS('document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest'),'main document');await mainJS('('+probe.toString()+')()');
  report.checks.retiredUiAbsent=await mainJS('!document.querySelector("#port-button,[data-action=port],#home-share-indicator")&&["openPort","homeShare","onHomeShare","portBridge","port"].every(name=>!Object.hasOwn(MouseNative,name))');assert.equal(report.checks.retiredUiAbsent,true);
  const work=electron.screen.getPrimaryDisplay().workArea;win.setBounds({x:work.x,y:work.y,width:Math.min(1280,work.width),height:Math.min(900,work.height)});await focus();
  shell.openPath=async file=>{const result=await oldOpenPath.call(shell,file);if(file===config.downloads||file.startsWith(config.downloads+path.sep)){folderCalls.push({kind:'open',path:file,result});assert.equal(result,'');}return result;};
  shell.showItemInFolder=file=>{const result=oldShowItem.call(shell,file);if(file.startsWith(config.downloads+path.sep))folderCalls.push({kind:'show',path:file});return result;};
  if(mode==='read'){
   report.checks.history=await stage('persisted-downloads',()=>history(true));
   const earlier=JSON.parse(await fs.readFile(path.join(config.output,'connections-write.json'),'utf8'));assert.equal(earlier.pass,true);assert.notEqual(earlier.pid,process.pid);assert.deepEqual({...report.checks.history,afterRelaunch:false},earlier.checks.history);
   report.checks.actualProcessRestart=true;
  }else{
   assert.equal(safeStorage.isEncryptionAvailable(),true);assert.ok(flashService);assert.equal(flashService.homeShare==null,true);
   flashService.beforeLoad=installObserver;flashService.getDownloadDirectory=()=>config.downloads;await fs.mkdir(config.downloads,{recursive:true});
   const peerDirectory=path.join(config.profile,'mouse660-owned-peer'),identity=await require('./mouse-flash-identity.cjs').loadIdentity({directory:path.join(peerDirectory,'identity'),name:'Mouse60 owned peer',protect:value=>safeStorage.encryptString(value),unprotect:value=>safeStorage.decryptString(value)});
   await stage('flash-completed-receipt',async()=>{
    const source=path.join(peerDirectory,'Owned Files');await fs.mkdir(source,{recursive:true});const bytes=Buffer.from('Mouse60 owned Flash receipt\n'.repeat(8192));await fs.writeFile(path.join(source,'mouse660-owned.txt'),bytes);
    peer=new (require('./mouse-flash.cjs').FlashService)({electron,directory:path.join(peerDirectory,'files'),surface:'files',identity,broker:flashService.broker,stunServers:flashService.stunServers.map(row=>row.urls),allowLoopback:true,beforeLoad:installObserver,choosePaths:async()=>({canceled:false,filePaths:[source]})});await peer.open();mainGeometry.checkpoint('peer-files-opened');await ready(peer,'files');await click('#choose-folder',peer);await until(async()=>await serviceJS(peer,'!document.getElementById("source-summary").hidden'),'real selected source manifest');
    await click('#flash-button');await until(()=>flashService.window&&flashService.context,'real Flash sidebar');await ready(flashService,'files');assert.equal(flashService.window.parentWindow,win);assert.equal(flashService.homeShare==null,true);
    const consent=await invite(peer,flashService);await click('#confirm-code',peer);await click('#confirm-code',flashService);await click('#approve-host',peer);await until(async()=>await serviceJS(flashService,'!document.getElementById("approve-receiver").disabled'),'receiver consent available');await click('#approve-receiver',flashService);
    await until(async()=>{const values=await Promise.all([rtc(peer),rtc(flashService)]);if(values.some(value=>value.error))throw Error(values.find(value=>value.error).error);return values.every(value=>value.complete);},'verified durable Flash completion',25000);
    const sender=await rtc(peer),receiver=await rtc(flashService);assert.ok(sender.sentBytes>=bytes.length&&receiver.receivedBytes>=bytes.length);assert.ok(sender.maxMessage<=16384&&receiver.maxMessage<=16384);assert.ok(receiver.direct.length);const before=folderCalls.length;await click('#open-received-folder',flashService);await until(()=>folderCalls.length===before+1,'completed receipt opens its actual folder');assert.equal(folderCalls.at(-1).kind,'open');
    report.checks.flash={...consent,actualDirectRtc:true,sourceBytes:bytes.length,sourceSha256:sha(bytes),sender,receiver,completedReceiptFolder:true,nativeFolderResult:folderCalls.at(-1).result};await peer.dispose();peer=null;
    // The normal main UI closes the sidebar before presenting Downloads.
    await click('#flash-button');await until(()=>!flashService.window?.visible,'Flash sidebar closed');report.checks.history=await history(false);
   });
  }
  await libraryService.flush();await mainJS('MouseFlush().then(()=>true)');await browser.save();await browser.saveQueue;await desktopService.flush();await store.queue;
  report.pass=true;await persist();console.log('MOUSE_660_CONNECTIONS_'+mode.toUpperCase()+'_PASS');
 }catch(error){report.failure={name:error.name,message:error.message};await persist();console.error('MOUSE_660_CONNECTIONS_FAILED',report.stage,error.name,error.message);app.exitCode=1;}
 finally{
  try{
  shell.openPath=oldOpenPath;shell.showItemInFolder=oldShowItem;flashService.beforeLoad=originalFlashBefore;flashService.getDownloadDirectory=originalDownloadDirectory;
  await peer?.dispose();await flashService.pause();
  }finally{mainGeometry.stop();await persist();}
 }
 app.exit(report.pass?0:1);
};
module.exports.validateConfig=validateConfig;
