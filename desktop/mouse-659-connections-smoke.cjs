'use strict';
// Installed Mac-only acceptance. All peers, documents and destinations belong
// to this isolated fixture. Production RTC, proofs, consent, capture, filesystem
// durability and Downloads are exercised without substituting their results.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {createHash}=require('node:crypto');
const {isDeepStrictEqual}=require('node:util');
const {HOME_PERFORMANCE,HomeShareCapture}=require('./mouse-home-share.cjs');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

function observeRTC(){
 const Original=globalThis.RTCPeerConnection,state=globalThis.__mouse659Connection={pcs:[],channels:[],pairs:[],sentBytes:0,receivedBytes:0,maxMessage:0,maxBuffered:0,sentFrames:0,receivedFrames:0,acceptsSent:0,acceptsReceived:0};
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
 const s=globalThis.__mouse659Connection;for(const [index,pc]of s.pcs.entries())try{const pair=MouseFlashTransfer.directCandidatePair(await pc.getStats());if(pair)s.pairs[index]=pair;}catch{}const pairs=s.pairs.filter(Boolean);
 const sample=id=>{const canvas=document.getElementById(id);if(!canvas||canvas.hidden||canvas.width<2||canvas.height<2)return{present:false};const x=Math.floor(canvas.width*.75),y=Math.floor(canvas.height*.75);return{present:true,width:canvas.width,height:canvas.height,x,y,rgba:[...canvas.getContext('2d').getImageData(x,y,1,1).data]};};
 return{sentBytes:s.sentBytes,receivedBytes:s.receivedBytes,maxMessage:s.maxMessage,maxBuffered:s.maxBuffered,sentFrames:s.sentFrames,receivedFrames:s.receivedFrames,lastSentFrame:s.lastSentFrame||null,lastReceivedFrame:s.lastReceivedFrame||null,acceptsSent:s.acceptsSent,acceptsReceived:s.acceptsReceived,direct:pairs,
  channels:s.channels.map(channel=>({state:channel.readyState,ordered:channel.ordered,maxRetransmits:channel.maxRetransmits,maxPacketLifeTime:channel.maxPacketLifeTime})),local:sample('home-local-canvas'),peer:sample('home-peer-canvas'),
  connected:document.documentElement.dataset.portConnected==='true',complete:document.getElementById('connection-panel').classList.contains('complete'),error:document.getElementById('error').hidden?'':document.getElementById('error').textContent};
}
function portGeometry(){
 const rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},visible=node=>!node.hidden&&getComputedStyle(node).display!=='none'&&node.getClientRects().length>0;
 return{observedAt:Date.now(),visibility:document.visibilityState,viewport:{width:innerWidth,height:innerHeight},selection:document.documentElement.dataset.portSelection,fit:document.documentElement.dataset.portFit,connected:document.documentElement.dataset.portConnected,
  toolbar:rect(document.getElementById('port-toolbar')),figures:[...document.querySelectorAll('[data-port-preview]')].map(node=>({kind:node.dataset.portPreview,visible:visible(node),bounds:rect(node)})),
  full:{pressed:document.getElementById('port-fullscreen').getAttribute('aria-pressed'),path:document.querySelector('#port-fullscreen svg path')?.getAttribute('d')},
  otherControls:[...document.querySelectorAll('main>header,.modes,#id-connection,#code-fallback,#peer-panel,#pause')].filter(visible).length};
}

function frame(window){return{bounds:window.getBounds(),contentBounds:window.getContentBounds(),fullscreen:window.isFullScreen(),maximized:window.isMaximized(),visible:window.isVisible()};}
function labelConnectionInput(row,service,{portService,flashService,peer}){
 // A disposed peer is null too; the absent service always means the main UI.
 const surface=service==null?'main':service===portService?'port':service===flashService?'files':service===peer?'peer':null;
 assert.ok(surface,'Native connection input must belong to a known owned surface');
 row.surface=surface;return row;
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
async function restorePortFullscreen({window,before,iconBefore,click,geometry,until,deadline,record={},now=Date.now,observe}){
 const started=now(),end=Math.min(deadline,started+15000);
 Object.assign(record,{clock:'Date.now milliseconds',startedAt:started,deadlineAt:end,budgetMs:15000,events:[],samples:[]});
 const onLeave=()=>{const event={type:'leave-full-screen',at:now(),native:frame(window)};if(record.events.length<8)record.events.push(event);else{record.lastEvent=event;record.droppedEvents=(record.droppedEvents||0)+1;}};
 window.on('leave-full-screen',onLeave);
 try{
  await click();record.clickCompletedAt=now();assert.ok(now()<end,'Port fullscreen return exceeded the original deadline');
  // AppKit can restore its frame/style mask while the transition still hides
  // the renderer. Observe its completion event and the actual IPC-driven icon.
  const result=await until(async()=>{
   assert.ok(now()<end,'Port fullscreen return exceeded the original deadline');
   const startedAt=now(),eventObserved=record.events.length>0,nativeBefore=frame(window),ui=await geometry();
   const sample={startedAt,at:now(),eventObserved,nativeBefore,native:frame(window),renderer:{full:ui.full,viewport:ui.viewport,visibility:ui.visibility}};
   if(record.samples.length<32)record.samples.push(sample);else record.lastSample=sample;observe?.(sample);
   assert.ok(now()<end,'Port fullscreen return exceeded the original deadline');
   return eventObserved&&sample.native.fullscreen===false&&isDeepStrictEqual(nativeBefore,before)&&isDeepStrictEqual(sample.native,before)
    &&ui.full.pressed==='false'&&isDeepStrictEqual(ui.full,iconBefore)?sample:null;
  },'Port native leave, exact fullscreen return frame and original icon',end-now());
  record.completedAt=now();return result;
 }finally{window.removeListener('leave-full-screen',onLeave);record.listenerRemoved=true;}
}


function portFailureCaptureGuard(){
 const visible=node=>{if(!node)return false;const style=getComputedStyle(node);return style.display!=='none'&&!['hidden','collapse'].includes(style.visibility)&&node.getClientRects().length>0;};
 const connected=document.documentElement.dataset.surface==='port'&&document.documentElement.dataset.portConnected==='true';
 const viewerVisible=document.visibilityState==='visible'&&visible(document.getElementById('home-session'))&&visible(document.getElementById('port-toolbar'));
 const present=['id-connection','code-fallback','peer-panel','connection-panel','sas','id-code-value','id-code-input'].every(id=>document.getElementById(id));
 const detailsHidden=present&&[...document.querySelectorAll('main>:not(#connection-panel),#connection-panel>:not(#home-session),#id-connection,#code-fallback,#peer-panel,#sas,#id-code-value,#id-code-input')].every(node=>!visible(node));
 return{allowed:connected&&viewerVisible&&detailsHidden,connected,viewerVisible,connectionDetailsHidden:detailsHidden};
}

module.exports=async function run({app,win,browser,store,desktopService,flashService,portService,libraryService}){
 const mode=process.argv.includes('--mouse-659-connections-read')?'read':'write',electron=require('electron'),{safeStorage,shell}=electron;
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.59');
 assert.ok(path.isAbsolute(process.env.MOUSE_TEST_PROFILE||'')&&path.isAbsolute(process.env.MOUSE_659_NATIVE_CONFIG||''));
 const config=JSON.parse(await fs.readFile(process.env.MOUSE_659_NATIVE_CONFIG,'utf8'));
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
 let peer,peerHome,peerSourceContents,peerCapture,originalPortBefore=portService.beforeLoad,originalFlashBefore=flashService.beforeLoad,originalDownloadDirectory=flashService.getDownloadDirectory,oldOpenPath=shell.openPath,oldShowItem=shell.showItemInFolder;
 const folderCalls=[];
 const mainGeometry=observeMainGeometry({window:win,screen:electron.screen,ownedWindows:()=>electron.BaseWindow.getAllWindows(),record:report.checks.mainGeometry={},stage:()=>report.stage});
 const stage=async(name,work)=>{report.stage=name;mainGeometry.checkpoint('stage:'+name);await persist();console.log('MOUSE_659_CONNECTION_STAGE '+name);return work();};
 async function focus(service=null){
  const host=service?.window||win,parent=host.parentWindow||host,contents=host.webContents;
  const surface=!service?'main':service===portService?'port':service===flashService?'files':'peer';mainGeometry.checkpoint('before-focus:'+surface);
  if(!app.isActive()){app.focus({steal:true});await until(()=>app.isActive(),'application activation');}
  parent.show();parent.focus();if(host.parentWindow)host.show();contents.focus();
  await until(()=>parent.isFocused()&&contents.isFocused()&&app.isActive(),'owned native focus');
  mainGeometry.checkpoint('after-focus:'+surface);
 }
 async function click(selector,service=null){
  await focus(service);const host=service?.window||win,parent=host.parentWindow||host,js=source=>execute(host.webContents,source);
  await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"center",inline:"nearest"});new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const surface=host.parentWindow?{webContents:host.webContents,contentView:parent.contentView,getBounds:()=>parent.getBounds(),isFocused:()=>parent.isFocused(),isVisible:()=>parent.isVisible(),getContentBounds:()=>{const b=parent.getContentBounds(),v=host.view.getBounds();return{x:b.x+v.x,y:b.y+v.y,width:v.width,height:v.height};}}:parent;
  const driver=require('./mouse-645-account-smoke.cjs');
  const row=await driver.postNativeClick({selector,win:surface,nativeInput,js,until,ledger:report.nativeInputs,settlePresentation:()=>driver.nativeClickPresentation({selector,win:surface,browser:service?null:browser,js})});return labelConnectionInput(row,service,{portService,flashService,peer});
 }
 async function installObserver(host){
  const wc=host.webContents,prefs=wc.getLastWebPreferences();assert.equal(prefs.sandbox,true);assert.equal(prefs.nodeIntegration,false);assert.equal(prefs.contextIsolation,true);
  await bounded(host.loadURL('about:blank'),'observer blank');wc.debugger.attach('1.3');await bounded(wc.debugger.sendCommand('Page.enable'),'observer enable');
  await bounded(wc.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument',{source:'('+observeRTC.toString()+')();('+probe.toString()+')();'}),'passive RTC observer');
 }
 async function ready(service,surface){await until(async()=>await serviceJS(service,'document.documentElement.dataset.surface==='+JSON.stringify(surface)+'&&!!document.querySelector("#local-device").textContent'),'actual '+surface+' document');const prefs=service.window.webContents.getLastWebPreferences();assert.equal(prefs.sandbox,true);assert.equal(prefs.nodeIntegration,false);assert.equal(prefs.contextIsolation,true);}
 const rtc=service=>serviceJS(service,'('+readRTC.toString()+')()');
 async function noPayload(){const states=await Promise.all([rtc(portService),rtc(peer)]);for(const state of states){assert.equal(state.sentBytes,0);assert.equal(state.receivedBytes,0);assert.equal(state.sentFrames,0);assert.equal(state.local.present,false);assert.equal(state.peer.present,false);}assert.equal(portService.homeShare.state().active,false);assert.equal(peerCapture.state().active,false);return states;}
 async function invite(from,to){
  await click('#code-fallback>summary',from);await click('#id-code-create',from);
  const text=await until(async()=>await serviceJS(from,'document.getElementById("id-code-value").value'),'real encrypted invitation');assert.ok(text.startsWith('mouse-flash://join#'));
  await click('#code-fallback>summary',to);await serviceJS(to,'(()=>{const field=document.getElementById("id-code-input");field.value='+JSON.stringify(text)+';field.dispatchEvent(new Event("input",{bubbles:true}));})()');await click('#id-code-join',to);
  const codes=await until(async()=>{const values=await Promise.all([from,to].map(service=>serviceJS(service,'document.getElementById("sas").textContent')));return values.every(Boolean)?values:null;},'device signatures and SAS',25000);
  assert.equal(codes[0],codes[1]);assert.ok(codes[0].length>=6);return{codesEqual:true,codeLength:codes[0].length};
 }
 async function canvasColor(service,expected,label){
  return until(async()=>{const state=await rtc(service);if(state.error)throw Error(state.error);const p=state.peer;return p.present&&p.rgba[3]===255&&expected.every((n,index)=>Math.abs(p.rgba[index]-n)<=20)?state:null;},label,12000);
 }
 async function screenshot(name,service=null,allowCapture=null){if(allowCapture&&!await allowCapture('before'))return false;const host=service?.window||win,image=await host.webContents.capturePage();if(allowCapture&&!await allowCapture('after'))return false;const bytes=image.toPNG(),size=image.getSize(),file=mode+'-'+name+'.png';assert.ok(bytes.length>1000&&size.width>=300&&size.height>=300);await fs.writeFile(path.join(config.output,file),bytes);report.captures.push({name:file,sha256:sha(bytes),size:bytes.length,...size,source:'installed owned WebContents.capturePage',webContentsId:host.webContents.id});return true;}
 async function history(afterRelaunch){
  await libraryService.flush();const rows=libraryService.library.data.downloads.filter(row=>row.source==='flash'&&row.path?.startsWith(config.downloads+path.sep));assert.equal(rows.length,1);
  const row=rows[0],bytes=await fs.readFile(row.path),stat=await fs.stat(row.path);assert.equal(row.state,'completed');assert.equal(row.received,bytes.length);assert.equal(row.total,bytes.length);assert.equal(row.filename,'mouse659-owned.txt');assert.match(row.id,/^flash:[a-f0-9]{32}:[a-f0-9]{32}$/);
  const expected=Buffer.from('Mouse59 owned Flash receipt\n'.repeat(8192));assert.equal(sha(bytes),sha(expected));
  await click('#downloads-button');await until(async()=>await mainJS('document.querySelector("#library-dialog").open&&!!document.querySelector('+JSON.stringify('.library-row[data-id="'+row.id+'"]')+')'),'unified Downloads row');
  const selector='.library-row[data-id="'+row.id+'"]',ui=await mainJS('(()=>{const row=document.querySelector('+JSON.stringify(selector)+');return{name:row.querySelector(".library-name").textContent,detail:row.querySelector(".library-detail").textContent,actions:[...row.querySelectorAll(".library-actions button")].map(b=>b.textContent)}})()');assert.equal(ui.name,row.filename);assert.match(ui.detail,/Флэш/);assert.deepEqual(ui.actions,['Открыть','Открыть папку']);
  const before=folderCalls.length;await click(selector+' .library-actions button:nth-child(2)');await until(()=>folderCalls.length===before+1,'native Downloads folder action');assert.equal(folderCalls.at(-1).kind,'show');assert.equal(folderCalls.at(-1).path,row.path);
  await screenshot('flash-downloads');await click('#library-close');
  return{id:row.id,filename:row.filename,source:row.source,state:row.state,size:bytes.length,sha256:sha(bytes),ino:stat.ino,mtimeMs:stat.mtimeMs,relative:path.relative(config.downloads,row.path),afterRelaunch,ui,nativeFolderOpened:true};
 }
 try{
  assert.equal(mainGeometry.initial.fitsWorkArea,true,'The actual Mac constructor frame fits its display before fixture resizing');report.checks.initialWindowFitsWorkArea=true;
  await until(()=>mainJS('document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest'),'main document');await mainJS('('+probe.toString()+')()');
  const work=electron.screen.getPrimaryDisplay().workArea;win.setBounds({x:work.x,y:work.y,width:Math.min(1280,work.width),height:Math.min(900,work.height)});await focus();
  shell.openPath=async file=>{const result=await oldOpenPath.call(shell,file);if(file===config.downloads||file.startsWith(config.downloads+path.sep)){folderCalls.push({kind:'open',path:file,result});assert.equal(result,'');}return result;};
  shell.showItemInFolder=file=>{const result=oldShowItem.call(shell,file);if(file.startsWith(config.downloads+path.sep))folderCalls.push({kind:'show',path:file});return result;};
  if(mode==='read'){
   report.checks.history=await stage('persisted-downloads',()=>history(true));
   const earlier=JSON.parse(await fs.readFile(path.join(config.output,'connections-write.json'),'utf8'));assert.equal(earlier.pass,true);assert.notEqual(earlier.pid,process.pid);assert.deepEqual({...report.checks.history,afterRelaunch:false},earlier.checks.history);
   report.checks.actualProcessRestart=true;
  }else{
   assert.equal(safeStorage.isEncryptionAvailable(),true);assert.ok(portService&&flashService&&portService.homeShare);assert.equal(flashService.homeShare,null);assert.equal(portService.window,null);
   portService.beforeLoad=installObserver;flashService.beforeLoad=installObserver;flashService.getDownloadDirectory=()=>config.downloads;await fs.mkdir(config.downloads,{recursive:true});
   const peerDirectory=path.join(config.profile,'mouse659-owned-peer'),identity=await require('./mouse-flash-identity.cjs').loadIdentity({directory:path.join(peerDirectory,'identity'),name:'Mouse59 owned peer',protect:value=>safeStorage.encryptString(value),unprotect:value=>safeStorage.decryptString(value)});
   const {HomePortService}=require('./mouse-port-home.cjs');
   await stage('isolated-port-surfaces',async()=>{
    await click('#port-button');await until(()=>portService.window&&portService.context,'native Port');await ready(portService,'port');
    peerHome=new electron.BrowserWindow({title:'Mouse59 owned source',show:false,width:960,height:720,webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true}});await peerHome.loadURL('about:blank');
    const view=new electron.WebContentsView({webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,partition:'mouse659-owned-source'}}),size=peerHome.getContentSize(),bounds={x:0,y:0,width:size[0],height:size[1]};peerSourceContents=view.webContents;peerHome.contentView.addChildView(view);view.setBounds(bounds);view.setVisible(true);await view.webContents.loadURL(config.peerUrl);
    const pane={id:'owned-peer',project:'fixture',visible:true,navigationEpoch:0,bounds,captureGeometry:{clip:{...bounds}},view};view.webContents.on('did-start-navigation',(_event,_url,_inPlace,main)=>{if(main)pane.navigationEpoch++;});const ownedBrowser={project:'fixture',tabs:new Map([[pane.id,pane]]),providers:new Map()};
    peerCapture=new HomeShareCapture({context:()=>({allowed:true,scope:peerDirectory,window:peerHome,browser:ownedBrowser,ownedViewerFocused:!!peer?.window&&!peer.window.isDestroyed()&&peer.window.isVisible()&&peer.window.isFocused()})});
    peer=new HomePortService({electron,directory:path.join(peerDirectory,'port'),identity,broker:portService.broker,stunServers:portService.stunServers.map(row=>row.urls),allowLoopback:true,beforeLoad:installObserver,homeShare:peerCapture,showHome:()=>{peerHome.show();peerHome.focus();}});await peer.open();await ready(peer,'port');
    const configs=await Promise.all([portService,peer].map(service=>serviceJS(service,'MousePortNative.call("config")')));for(const value of configs){assert.equal(value.surface,'port');assert.equal(value.homeShare.confirmedReceipts,true);assert.deepEqual(value.homeShare.performance,HOME_PERFORMANCE);assert.equal(value.receivedFolder,undefined);}
    for(const service of [portService,peer]){assert.equal(typeof service.context.files.prepareReceive,'undefined');assert.equal(await serviceJS(service,'typeof MouseFlashNative'), 'undefined');await assert.rejects(serviceJS(service,'MousePortNative.call("choose-source")'));}
    report.checks.isolation={separateWindows:true,separateNativeChannels:portService.channel!==peer.channel,separateDeviceKeys:configs[0].device.deviceId!==configs[1].device.deviceId,noFileCapabilities:true,homePerformance:HOME_PERFORMANCE};assert.equal(report.checks.isolation.separateDeviceKeys,true);
   });
   await stage('bilateral-port-consent',async()=>{
    report.checks.portConsent=await invite(portService,peer);await noPayload();await click('#confirm-code',portService);await click('#home-accept',portService);await until(async()=>{const a=await rtc(portService),b=await rtc(peer);return a.acceptsSent===1&&b.acceptsReceived===1;},'one actual Home acceptance');report.checks.portConsent.oneSide=await noPayload();
    await click('#confirm-code',peer);await click('#home-accept',peer);await until(async()=>{const values=await Promise.all([rtc(portService),rtc(peer)]);return values.every(value=>value.connected);},'both actual owner approvals');report.checks.portConsent.bothSides=await noPayload();
    assert.equal(portService.context.homeSession.confirmed,true);assert.equal(peer.context.homeSession.confirmed,true);report.checks.portConsent.bilateralSasClicks=true;report.checks.portConsent.explicitCaptureStillRequired=true;
   });
   await stage('genuine-port-frames',async()=>{
    const page=browser.tabs.get(config.pageId);assert.ok(page&&page.visible);
    // The retained migration fixture may keep an empty second grid cell. Use
    // the real single-page layout so the larger negotiated geometry is tested
    // against an independently observed source, without inventing an upscale.
    await mainJS('MouseTest.showClassic('+JSON.stringify(config.pageId)+');true');
    await until(async()=>{const slot=await mainJS('(()=>{const panes=document.querySelectorAll(".pane");return panes.length===1?panes[0].querySelector(".page-slot").getBoundingClientRect().toJSON():null})()');return slot&&page.captureGeometry?.clip?.width>640&&browser.panels.length===1&&page.bounds?.x===Math.round(slot.x)&&page.bounds?.y===Math.round(slot.y)&&page.bounds?.width===Math.round(slot.right)-Math.round(slot.x)&&page.bounds?.height===Math.round(slot.bottom)-Math.round(slot.y);},'actual wider single-page source');
    const original=await page.view.webContents.executeJavaScript('document.body.style.backgroundColor');
    try{
     await page.view.webContents.executeJavaScript('document.body.style.backgroundColor="rgb(23,60,66)"');await click('#port-share',portService);
     const first=await canvasColor(peer,[23,60,66],'first actual owned Home pixels');assert.equal(first.sentBytes,0);assert.equal(peerCapture.state().active,false);
     await page.view.webContents.executeJavaScript('document.body.style.backgroundColor="rgb(179,87,18)"');const changed=await canvasColor(peer,[179,87,18],'fresh changed Home pixels');assert.ok(changed.receivedFrames>first.receivedFrames);
     const capture=portService.homeShare.diagnostics(),source={bounds:{...page.bounds},clip:{...page.captureGeometry.clip},webContentsId:page.view.webContents.id};assert.deepEqual(capture.profile,HOME_PERFORMANCE);assert.ok(capture.samples.filter(sample=>sample.ready).length>=2);assert.ok(changed.peer.width>640||changed.peer.height>960,'The negotiated source exceeds legacy geometry on this actual page');
     await click('#port-share',peer);const reverse=await canvasColor(portService,[23,71,168],'actual peer Home pixels');assert.ok(reverse.receivedBytes>0);assert.ok(peerCapture.diagnostics().samples.some(sample=>sample.ready));
     for(const value of [changed,reverse]){assert.ok(value.direct.length>=1);assert.ok(value.direct.every(pair=>['host','srflx','prflx'].includes(pair.local)&&['host','srflx','prflx'].includes(pair.remote)));assert.ok(value.maxMessage<=16384);assert.ok(value.channels.some(channel=>channel.state==='open'&&channel.ordered&&channel.maxRetransmits===null&&channel.maxPacketLifeTime===null));}
     report.checks.frames={actualNativeWebContents:true,source,initial:first,changed,reverse,expectedInitialRgb:[23,60,66],expectedChangedRgb:[179,87,18],expectedReverseRgb:[23,71,168],capture,peerCapture:peerCapture.diagnostics(),simultaneousForegroundCaptures:false};
    }finally{await page.view.webContents.executeJavaScript('document.body.style.backgroundColor='+JSON.stringify(original));await mainJS('MouseTest.returnToGrid();true');}
   });
   await stage('port-viewer-native-controls',async()=>{
    const views=[];for(const selection of ['local','peer','both']){await click('[data-port-select="'+selection+'"]',portService);const value=await serviceJS(portService,'('+portGeometry.toString()+')()');assert.equal(value.selection,selection);assert.equal(value.otherControls,0);assert.deepEqual(value.figures.filter(row=>row.visible).map(row=>row.kind),selection==='both'?['local','peer']:[selection]);assert.equal(value.toolbar.y+value.toolbar.height,value.viewport.height);views.push(value);}
    const window=portService.window,before=frame(window),initialGeometry=await serviceJS(portService,'('+portGeometry.toString()+')()'),iconBefore=initialGeometry.full;
    const transition=report.checks.viewerTransition={nativeEvents:[],domObservations:[{kind:'before',at:Date.now(),native:before,dom:{at:initialGeometry.observedAt,visibility:initialGeometry.visibility,full:iconBefore}}],droppedNative:0,droppedDOM:0};
    const observe=(kind,value)=>{const rows=transition[kind],limit=kind==='nativeEvents'?8:24,key=kind==='nativeEvents'?'droppedNative':'droppedDOM';if(rows.length<limit)rows.push(value);else{rows[limit-1]=value;transition[key]++;}};
    const listeners=['will-enter-full-screen','enter-full-screen','will-leave-full-screen','leave-full-screen'].map(event=>{const listener=()=>observe('nativeEvents',{event,at:Date.now(),native:frame(window)});window.on(event,listener);return[event,listener];});
    try{
    await click('#port-fullscreen',portService);await until(()=>window.isFullScreen(),'Port actual fullscreen');await until(async()=>(await serviceJS(portService,'('+portGeometry.toString()+')()')).full.pressed==='true','Port restore icon');const expanded=frame(window),geometry=await serviceJS(portService,'('+portGeometry.toString()+')()');assert.notEqual(geometry.full.path,iconBefore.path);assert.equal(geometry.viewport.width,expanded.contentBounds.width);assert.equal(geometry.viewport.height,expanded.contentBounds.height);
    observe('domObservations',{kind:'expanded',at:Date.now(),native:expanded,dom:{at:geometry.observedAt,visibility:geometry.visibility,full:geometry.full}});
    mainGeometry.checkpoint('port-fullscreen-entered');await screenshot('port-fullscreen',portService);report.checks.viewerRestore={};
    await restorePortFullscreen({window,before,iconBefore,click:()=>click('#port-fullscreen',portService),geometry:()=>serviceJS(portService,'('+portGeometry.toString()+')()'),until,deadline,record:report.checks.viewerRestore,observe:sample=>observe('domObservations',{kind:'return-poll',at:sample.at,native:sample.native,dom:{at:sample.at,visibility:sample.renderer.visibility,full:sample.renderer.full}})});
    mainGeometry.checkpoint('port-fullscreen-restored');const restored=frame(window);assert.deepEqual(restored,before);assert.deepEqual((await serviceJS(portService,'('+portGeometry.toString()+')()')).full,iconBefore);
    await click('#port-end',portService);await until(()=>!portService.homeShare.state().active&&!peerCapture.state().active,'end revokes both capture grants');report.checks.viewer={actualCGEvent:true,views,before,expanded,restored,iconBefore,iconExpanded:geometry.full,bothGrantsRevoked:true};
    await peer.dispose();peer=null;mainGeometry.checkpoint('peer-port-disposed');await portService.pause();mainGeometry.checkpoint('port-paused');peerCapture.stop();peerHome.destroy();peerHome=null;mainGeometry.checkpoint('peer-home-destroyed');if(peerSourceContents&&!peerSourceContents.isDestroyed())peerSourceContents.close({waitForBeforeUnload:false});peerSourceContents=null;await focus();
    }catch(error){
     const capture=transition.failureCapture={status:'skipped',reason:'viewer-or-connection-details-visible',observations:[]};
     try{const saved=await screenshot('port-viewer-failed',portService,async phase=>{const guard=await serviceJS(portService,'('+portFailureCaptureGuard.toString()+')()');capture.observations.push({phase,...guard});return guard.allowed;});if(saved){capture.status='captured';delete capture.reason;}}
     catch(captureError){capture.reason='viewer-observation-or-capture-unavailable';capture.errorName=captureError.name;}throw error;
    }
    finally{for(const[event,listener]of listeners)window.removeListener(event,listener);}
   });
   await stage('flash-completed-receipt',async()=>{
    const source=path.join(peerDirectory,'Owned Files');await fs.mkdir(source,{recursive:true});const bytes=Buffer.from('Mouse59 owned Flash receipt\n'.repeat(8192));await fs.writeFile(path.join(source,'mouse659-owned.txt'),bytes);
    peer=new (require('./mouse-flash.cjs').FlashService)({electron,directory:path.join(peerDirectory,'files'),surface:'files',identity,broker:flashService.broker,stunServers:flashService.stunServers.map(row=>row.urls),allowLoopback:true,beforeLoad:installObserver,choosePaths:async()=>({canceled:false,filePaths:[source]})});await peer.open();mainGeometry.checkpoint('peer-files-opened');await ready(peer,'files');await click('#choose-folder',peer);await until(async()=>await serviceJS(peer,'!document.getElementById("source-summary").hidden'),'real selected source manifest');
    await click('#flash-button');await until(()=>flashService.window&&flashService.context,'real Flash sidebar');await ready(flashService,'files');assert.equal(flashService.window.parentWindow,win);assert.equal(flashService.homeShare,null);
    const consent=await invite(peer,flashService);await click('#confirm-code',peer);await click('#confirm-code',flashService);await click('#approve-host',peer);await until(async()=>await serviceJS(flashService,'!document.getElementById("approve-receiver").disabled'),'receiver consent available');await click('#approve-receiver',flashService);
    await until(async()=>{const values=await Promise.all([rtc(peer),rtc(flashService)]);if(values.some(value=>value.error))throw Error(values.find(value=>value.error).error);return values.every(value=>value.complete);},'verified durable Flash completion',25000);
    const sender=await rtc(peer),receiver=await rtc(flashService);assert.ok(sender.sentBytes>=bytes.length&&receiver.receivedBytes>=bytes.length);assert.ok(sender.maxMessage<=16384&&receiver.maxMessage<=16384);assert.ok(receiver.direct.length);const before=folderCalls.length;await click('#open-received-folder',flashService);await until(()=>folderCalls.length===before+1,'completed receipt opens its actual folder');assert.equal(folderCalls.at(-1).kind,'open');
    report.checks.flash={...consent,actualDirectRtc:true,sourceBytes:bytes.length,sourceSha256:sha(bytes),sender,receiver,completedReceiptFolder:true,nativeFolderResult:folderCalls.at(-1).result};await peer.dispose();peer=null;
    // The normal main UI closes the sidebar before presenting Downloads.
    await click('#flash-button');await until(()=>!flashService.window?.visible,'Flash sidebar closed');report.checks.history=await history(false);
   });
  }
  await libraryService.flush();await mainJS('MouseFlush().then(()=>true)');await browser.save();await browser.saveQueue;await desktopService.flush();await store.queue;
  report.pass=true;await persist();console.log('MOUSE_659_CONNECTIONS_'+mode.toUpperCase()+'_PASS');
 }catch(error){report.failure={name:error.name,message:error.message};await persist();console.error('MOUSE_659_CONNECTIONS_FAILED',report.stage,error.name,error.message);app.exitCode=1;}
 finally{
  try{
  shell.openPath=oldOpenPath;shell.showItemInFolder=oldShowItem;portService.beforeLoad=originalPortBefore;flashService.beforeLoad=originalFlashBefore;flashService.getDownloadDirectory=originalDownloadDirectory;
  await peer?.dispose();peerCapture?.stop();if(peerHome&&!peerHome.isDestroyed())peerHome.destroy();if(peerSourceContents&&!peerSourceContents.isDestroyed())peerSourceContents.close({waitForBeforeUnload:false});await portService.pause();await flashService.pause();
  }finally{mainGeometry.stop();await persist();}
 }
 app.exit(report.pass?0:1);
};
module.exports.observeRTC=observeRTC;module.exports.readRTC=readRTC;module.exports.portGeometry=portGeometry;module.exports.restorePortFullscreen=restorePortFullscreen;module.exports.observeMainGeometry=observeMainGeometry;module.exports.portFailureCaptureGuard=portFailureCaptureGuard;module.exports.labelConnectionInput=labelConnectionInput;
