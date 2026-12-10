'use strict';
// Installed Mac-only acceptance. All peers, documents and destinations belong
// to this isolated fixture. Production file RTC, proofs, consent, filesystem
// durability and Downloads are exercised without substituting their results.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

function observeRTC(){
 const Original=globalThis.RTCPeerConnection,state=globalThis.__mouse660Connection={pcs:[],channels:[],pairs:[],sentBytes:0,receivedBytes:0,maxMessage:0,maxBuffered:0,sentFrames:0,receivedFrames:0,acceptsSent:0,acceptsReceived:0};
 function inspect(value,sent){
  if(typeof value==='string'){
   try{const message=JSON.parse(value);if(message.type==='home-frame'){state[sent?'sentFrames':'receivedFrames']++;state[sent?'lastSentFrame':'lastReceivedFrame']={id:message.id,width:message.width,height:message.height,byteLength:message.byteLength,images:message.images.map(image=>({...image}))};}if(message.type==='home-accept')state[sent?'acceptsSent':'acceptsReceived']++;}catch{}
  }else{const size=value.byteLength??value.size??0;state[sent?'sentBytes':'receivedBytes']+=size;state.maxMessage=Math.max(state.maxMessage,size);}
 }
 function watch(channel){if(state.channels.includes(channel))return;state.channels.push(channel);const send=channel.send.bind(channel);channel.send=value=>{inspect(value,true);send(value);state.maxBuffered=Math.max(state.maxBuffered,channel.bufferedAmount);};channel.addEventListener('message',event=>inspect(event.data,false));}
 globalThis.RTCPeerConnection=class extends Original{constructor(...args){super(...args);state.pcs.push(this);this.addEventListener('datachannel',event=>watch(event.channel));}createDataChannel(...args){const channel=super.createDataChannel(...args);watch(channel);return channel;}};
 // Preserve only the actual selected candidate kinds before the production
 // sender closes its completed connection. Never inspect SDP/candidates/keys.
 setInterval(async()=>{for(const [index,pc]of state.pcs.entries())try{const pair=MouseFlashTransfer.directCandidatePair(await pc.getStats());if(pair)state.pairs[index]=pair;}catch{}},100);
}
async function readRTC(){
 const s=globalThis.__mouse660Connection;for(const [index,pc]of s.pcs.entries())try{const pair=MouseFlashTransfer.directCandidatePair(await pc.getStats());if(pair)s.pairs[index]=pair;}catch{}const pairs=s.pairs.filter(Boolean);
 const sample=id=>{const canvas=document.getElementById(id);if(!canvas||canvas.hidden||canvas.width<2||canvas.height<2)return{present:false};const x=Math.floor(canvas.width*.75),y=Math.floor(canvas.height*.75);return{present:true,width:canvas.width,height:canvas.height,x,y,rgba:[...canvas.getContext('2d').getImageData(x,y,1,1).data]};};
 return{sentBytes:s.sentBytes,receivedBytes:s.receivedBytes,maxMessage:s.maxMessage,maxBuffered:s.maxBuffered,sentFrames:s.sentFrames,receivedFrames:s.receivedFrames,lastSentFrame:s.lastSentFrame||null,lastReceivedFrame:s.lastReceivedFrame||null,acceptsSent:s.acceptsSent,acceptsReceived:s.acceptsReceived,direct:pairs,
  channels:s.channels.map(channel=>({state:channel.readyState,ordered:channel.ordered,maxRetransmits:channel.maxRetransmits,maxPacketLifeTime:channel.maxPacketLifeTime})),local:sample('home-local-canvas'),peer:sample('home-peer-canvas'),
  connected:document.documentElement.dataset.portConnected==='true',complete:document.getElementById('connection-panel').classList.contains('complete'),error:document.getElementById('error').hidden?'':document.getElementById('error').textContent};
}
function frame(window){return{bounds:window.getBounds(),contentBounds:window.getContentBounds(),fullscreen:window.isFullScreen(),maximized:window.isMaximized(),visible:window.isVisible()};}
function labelConnectionInput(row,service,{flashService,peer}){
 // A disposed peer is null too; the absent service always means the main UI.
 const surface=service==null?'main':service===flashService?'files':service===peer?'peer':null;
 assert.ok(surface,'Native connection input must belong to a known owned surface');
 row.surface=surface;return row;
}
function workspaceFrontmost(nativeInput){
 const state=nativeInput.testWorkspaceFrontmost();
 assert.ok(state&&Number.isFinite(state.at)&&state.at>0,'Native workspace observation requires its actual timestamp');
 for(const key of ['appActive','selfFrontmost','finderFrontmost'])assert.equal(typeof state[key],'boolean','Native workspace observation requires '+key);
 assert.ok(!(state.selfFrontmost&&state.finderFrontmost),'One workspace frontmost application is required');
 return{at:state.at,appActive:state.appActive,selfFrontmost:state.selfFrontmost,finderFrontmost:state.finderFrontmost};
}
function beginNativeFolderHandoff(nativeInput,ledger,kind){
 const row={schema:1,kind,before:workspaceFrontmost(nativeInput),returned:false,samples:0,completed:false};ledger.push(row);
 assert.ok(row.before.appActive&&row.before.selfFrontmost&&!row.before.finderFrontmost,'Owned native folder action must start in the foreground Mouse process');
 return row;
}
function nativeFolderHandoffReady(nativeInput,row){
 assert.equal(row.returned,true,'The actual native folder action must return before observing its handoff');
 const state=workspaceFrontmost(nativeInput);row.samples++;row.last=state;
 row.completed=state.finderFrontmost&&!state.selfFrontmost&&!state.appActive;
 return row.completed;
}
function observeMainGeometry({window,screen,ownedWindows=()=>[window],record={},stage=()=>null,now=Date.now}){
 Object.assign(record,{schema:1,clock:'Date.now milliseconds',entries:[],dropped:0});let stopped=false;
 const read=fn=>{try{return fn();}catch(error){return{error:error.name};}};
 const state=host=>host.isDestroyed()?{id:host.id,destroyed:true}:{id:host.id,webContentsId:host.webContents?.id,...frame(host),focused:host.isFocused(),normalBounds:host.getNormalBounds()};
 const checkpoint=(event,detail={})=>{
  if(stopped)return;
  const native=read(()=>state(window)),display=read(()=>{const d=screen.getDisplayMatching(native.bounds);return{id:d.id,bounds:{...d.bounds},workArea:{...d.workArea},scaleFactor:d.scaleFactor};});
  const b=native.bounds,w=display.workArea,row={at:now(),stage:stage(),event,...detail,window:native,display,
   fitsWorkArea:!!b&&!!w&&b.x>=w.x&&b.y>=w.y&&b.x+b.width<=w.x+w.width&&b.y+b.height<=w.y+w.height,
   ownedWindows:read(()=>ownedWindows().slice(0,12).map(host=>read(()=>state(host))))};
  if(record.entries.length<256)record.entries.push(row);else{record.dropped++;record.lastEntry=row;}return row;
 };
 const events=['resize','resized','move','moved','show','hide','focus','blur','maximize','unmaximize','enter-full-screen','leave-full-screen'];
 const listeners=events.map(event=>{const fn=()=>checkpoint('native:'+event);window.on(event,fn);return[event,fn];});
 const descriptor=Object.getOwnPropertyDescriptor(window,'setBounds'),original=window.setBounds;
 const wrapped=function(...args){
  const rect=args[0],bounds=read(()=>rect&&typeof rect==='object'?Object.fromEntries(['x','y','width','height'].map(key=>[key,Object.getOwnPropertyDescriptor(rect,key)?.value]).filter(([,value])=>Number.isFinite(value))):null);
  checkpoint('call:setBounds',{bounds,animate:args[1]===true,caller:String(new Error().stack||'').split('\n').slice(2,7)});
  try{const result=Reflect.apply(original,this,args);checkpoint('return:setBounds');return result;}
  catch(error){checkpoint('throw:setBounds',{error:error.name});throw error;}
 };
 window.setBounds=wrapped;
 const initial=checkpoint('before-fixture-bounds');
 return{initial,checkpoint,stop(){if(stopped)return;checkpoint('observer-stop');stopped=true;for(const[event,fn]of listeners)window.removeListener(event,fn);
  if(window.setBounds===wrapped){if(descriptor)Object.defineProperty(window,'setBounds',descriptor);else delete window.setBounds;}record.stopped=true;}};
}
async function postConnectionClick({selector,app,host,parent,surface,nativeInput,js,until,ledger,browser,restoreFocus,record={},now=Date.now,platform=process.platform}){
 const driver=require('./mouse-645-account-smoke.cjs'),startedAt=now(),deadline=startedAt+12000,firstRow=ledger.length;
 Object.assign(record,{schema:1,selector,startedAt,deadlineAt:deadline,samples:0,recoveryRequests:0,postChecks:0});
 let finished=false;
 const check=label=>{if(finished||now()>=deadline)throw Error('Account fixture timeout: '+label);};
 const wait=async(predicate,label,ms=12000)=>{
  check(label);let timer;
  try{
   const result=await Promise.race([until(async()=>{check(label);const value=await predicate();check(label);return value;},label,Math.min(ms,deadline-now())),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Account fixture timeout: '+label)),deadline-now());})]);
   check(label);return result;
  }finally{clearTimeout(timer);}
 };
 const foreground=phase=>{
  const state={appActive:app.isActive(),windowFocused:parent.isFocused(),contentsFocused:host.webContents.isFocused()};
  const observation={at:now(),phase,...state};record.samples++;record.first??=observation;record.last=observation;
  if(!Object.values(state).every(value=>value===true))record.firstUnfocused??=observation;
  return state;
 };
 const focused=state=>state.appActive===true&&state.windowFocused===true&&state.contentsFocused===true;
 const settlePresentation=async()=>{
  check('connections native foreground readiness');
  if(!focused(foreground('before-presentation'))&&record.recoveryRequests===0){
   record.recoveryRequests++;await restoreFocus(wait);check('connections native foreground readiness');
  }
  const value=await driver.nativeClickPresentation({selector,win:surface,browser,js});
  check('connections native foreground readiness');
  // A visible DOM and an earlier trusted move can survive a native blur. Read
  // the actual owner after the renderer await before accepting that move.
  const current=foreground('after-presentation'),state={...value.state,foreground:current};
  return{...value,ready:value.ready&&focused(current),state,signature:JSON.stringify(state)};
 };
 try{
  return await driver.postNativeClick({selector,win:surface,nativeInput,js,until:wait,ledger,now,platform,absoluteDeadline:deadline,settlePresentation,
   beforePost:()=>{check('connections native foreground before post');record.postChecks++;
    assert.ok(focused(foreground('before-native-post')),'Native connection input requires its actual focused owner');}});
 }finally{
  finished=true;record.finishedAt=now();
  const row=ledger[firstRow];if(row&&row.selector===selector)row.foregroundReadiness=record;
 }
}
module.exports=async function run({app,win,browser,store,desktopService,flashService,libraryService,expectedVersion='6.0.65'}){
 const mode=process.argv.includes('--mouse-660-connections-read')?'read':'write',electron=require('electron'),{safeStorage,shell}=electron;
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');assert.equal(app.isPackaged,true);assert.ok(['6.0.65'].includes(expectedVersion));assert.equal(app.getVersion(),expectedVersion);
 assert.ok(path.isAbsolute(process.env.MOUSE_TEST_PROFILE||'')&&path.isAbsolute(process.env.MOUSE_660_NATIVE_CONFIG||''));
 const config=JSON.parse(await fs.readFile(process.env.MOUSE_660_NATIVE_CONFIG,'utf8'));
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(config.profile,path.resolve(process.env.MOUSE_TEST_PROFILE));assert.ok(path.isAbsolute(config.output)&&/^[a-f0-9]{40}$/.test(config.source.sha));
 assert.ok(path.isAbsolute(config.downloads)&&path.dirname(config.downloads)===path.dirname(config.profile));assert.equal(new URL(config.peerUrl).origin,new URL(config.url).origin);
 const report={schema:1,mode,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,packaged:true,actualInstalled:true,fixtureOnly:true,physicalUserDevicesVerified:false,
  source:config.source,execution:config.execution,package:config.package,installed:{executableSha256:sha(await fs.readFile(process.execPath)),asarSha256:sha(require('original-fs').readFileSync(path.join(process.resourcesPath,'app.asar')))},nativeInputs:[],captures:[],checks:{},pass:false};
 assert.deepEqual(config.execution,{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT});
 const output=path.join(config.output,'connections-'+mode+'.json'),persist=()=>fs.writeFile(output,JSON.stringify(report,null,2)+'\n'),deadline=Date.now()+(mode==='write'?165000:50000);
 const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const until=async(predicate,label,ms=15000)=>{const end=Math.min(deadline,Date.now()+ms);do{const value=await predicate();if(value)return value;await pause(40);}while(Date.now()<end);throw Error('Installed connections timeout: '+label);};
 const bounded=async(promise,label,ms=10000)=>{let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Installed connections timeout: '+label)),Math.max(1,Math.min(ms,deadline-Date.now())));})]);}finally{clearTimeout(timer);}};
 const execute=(contents,source)=>bounded(contents.executeJavaScript(source),'renderer readback'),mainJS=source=>execute(win.webContents,source),serviceJS=(service,source)=>execute(service.window.webContents,source);
 const nativeInput=require('./mouse-native-menu.node'),probe=require('./mouse-633-smoke-helpers.cjs').installInputProbe;
 let peer,originalFlashBefore=flashService.beforeLoad,originalDownloadDirectory=flashService.getDownloadDirectory,oldOpenPath=shell.openPath,oldShowItem=shell.showItemInFolder;
 const folderCalls=[],folderHandoffs=report.checks.nativeFolderHandoffs=[];
 const mainGeometry=observeMainGeometry({window:win,screen:electron.screen,ownedWindows:()=>electron.BaseWindow.getAllWindows(),record:report.checks.mainGeometry={},stage:()=>report.stage});
 const stage=async(name,work)=>{report.stage=name;mainGeometry.checkpoint('stage:'+name);await persist();console.log('MOUSE_660_CONNECTION_STAGE '+name);return work();};
 async function focus(service=null,wait=until){
  const host=service?.window||win,parent=host.parentWindow||host,contents=host.webContents;
  const surface=!service?'main':service===flashService?'files':'peer';mainGeometry.checkpoint('before-focus:'+surface);
  if(!app.isActive()){app.focus({steal:true});await wait(()=>app.isActive(),'application activation');}
  parent.show();parent.focus();if(host.parentWindow)host.show();contents.focus();
  await wait(()=>parent.isFocused()&&contents.isFocused()&&app.isActive(),'owned native focus');
  mainGeometry.checkpoint('after-focus:'+surface);
 }
 async function click(selector,service=null){
  await focus(service);const host=service?.window||win,parent=host.parentWindow||host,js=source=>execute(host.webContents,source);
  await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"center",inline:"nearest"});new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const surface=host.parentWindow?{webContents:host.webContents,contentView:parent.contentView,getBounds:()=>parent.getBounds(),isFocused:()=>parent.isFocused(),isVisible:()=>parent.isVisible(),getContentBounds:()=>{const b=parent.getContentBounds(),v=host.view.getBounds();return{x:b.x+v.x,y:b.y+v.y,width:v.width,height:v.height};}}:parent;
  const record=report.checks.lastNativeForeground={};
  const row=await postConnectionClick({selector,app,host,parent,surface,nativeInput,js,until,ledger:report.nativeInputs,browser:service?null:browser,
   restoreFocus:wait=>focus(service,wait),record});return labelConnectionInput(row,service,{flashService,peer});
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
  const before=folderCalls.length;await click(selector+' .library-actions button:nth-child(2)');await until(()=>folderCalls.length===before+1&&nativeFolderHandoffReady(nativeInput,folderCalls.at(-1).handoff),'native Downloads folder action');assert.equal(folderCalls.at(-1).kind,'show');assert.equal(folderCalls.at(-1).path,row.path);
  await screenshot('flash-downloads');await click('#library-close');
  return{id:row.id,filename:row.filename,source:row.source,state:row.state,size:bytes.length,sha256:sha(bytes),ino:stat.ino,mtimeMs:stat.mtimeMs,relative:path.relative(config.downloads,row.path),afterRelaunch,ui,nativeFolderOpened:true};
 }
 try{
  assert.equal(mainGeometry.initial.fitsWorkArea,true,'The actual Mac constructor frame fits its display before fixture resizing');report.checks.initialWindowFitsWorkArea=true;
  await until(()=>mainJS('document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest'),'main document');await mainJS('('+probe.toString()+')()');
  const work=electron.screen.getPrimaryDisplay().workArea;win.setBounds({x:work.x,y:work.y,width:Math.min(1280,work.width),height:Math.min(900,work.height)});await focus();
  shell.openPath=async file=>{const owned=file===config.downloads||file.startsWith(config.downloads+path.sep),handoff=owned?beginNativeFolderHandoff(nativeInput,folderHandoffs,'open'):null;const result=await oldOpenPath.call(shell,file);if(owned){handoff.returned=true;folderCalls.push({kind:'open',path:file,result,handoff});assert.equal(result,'');}return result;};
  shell.showItemInFolder=file=>{const owned=file.startsWith(config.downloads+path.sep),handoff=owned?beginNativeFolderHandoff(nativeInput,folderHandoffs,'show'):null;const result=oldShowItem.call(shell,file);if(owned){handoff.returned=true;folderCalls.push({kind:'show',path:file,handoff});}return result;};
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
    const sender=await rtc(peer),receiver=await rtc(flashService);assert.ok(sender.sentBytes>=bytes.length&&receiver.receivedBytes>=bytes.length);assert.ok(sender.maxMessage<=16384&&receiver.maxMessage<=16384);assert.ok(receiver.direct.length);const before=folderCalls.length;await click('#open-received-folder',flashService);await until(()=>folderCalls.length===before+1&&nativeFolderHandoffReady(nativeInput,folderCalls.at(-1).handoff),'completed receipt opens its actual folder');assert.equal(folderCalls.at(-1).kind,'open');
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
module.exports.observeRTC=observeRTC;module.exports.readRTC=readRTC;module.exports.observeMainGeometry=observeMainGeometry;module.exports.labelConnectionInput=labelConnectionInput;
module.exports.postConnectionClick=postConnectionClick;
module.exports.beginNativeFolderHandoff=beginNativeFolderHandoff;module.exports.nativeFolderHandoffReady=nativeFolderHandoffReady;
