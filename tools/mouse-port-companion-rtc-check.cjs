'use strict';
// Actual Chromium RTCPeerConnections and the bundled Android/Flash scripts.
// The Android file/permission bridge is an owned in-memory fixture. This is not
// a physical phone, SAF, Android WebView, or Android permission acceptance.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {startStunService}=require('./mouse-flash-stun-service.cjs');
const runtime=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright');
const root=path.resolve(__dirname,'..'),assets=path.join(root,'desktop/port-companion/android/app/src/main/assets');
const output=path.resolve(process.env.MOUSE_PORT_COMPANION_OUTPUT||'mouse-port-companion-rtc-evidence');
// Passive diagnostics for this owned browser fixture only. Emit no text, file
// content, raw packet or ping ID. Correlation numbers link observed native send
// calls and message events; they are never fed back into the shipped peers.
function createControlTrace({clock=()=>performance.now()}={}){
 const rows=[],ids=new Map(),attached=new WeakSet(),limits={rows:128,correlations:32};let droppedRows=0,droppedCorrelations=0;
 const increment=value=>Math.min(2147483647,value+1);
 function record(peer,channel,event,data){
  let message=null,correlation=null;
  if(event==='send'||event==='receive'){
   if(typeof data!=='string'||data.length>256)return;
   let value;try{value=JSON.parse(data);}catch{return;}
   if(!value||Object.keys(value).sort().join(',')!=='id,type,v'||value.v!==1||!['ping','pong'].includes(value.type)||typeof value.id!=='string'||!/^[a-f0-9]{32}$/.test(value.id))return;
   message=value.type;correlation=ids.get(value.id);
   if(correlation===undefined){if(ids.size<limits.correlations){correlation=ids.size+1;ids.set(value.id,correlation);}else{correlation=null;droppedCorrelations=increment(droppedCorrelations);}}
  }
  if(rows.length>=limits.rows){droppedRows=increment(droppedRows);return;}
  const at=clock(),readyState=['connecting','open','closing','closed'].includes(channel.readyState)?channel.readyState:'unknown';
  rows.push({peer,event,atMs:Number.isFinite(at)?Math.round(at*1000)/1000:null,readyState,...(message?{message,correlation}:{})});
 }
 function attach(channel,peer){
  if(channel?.label!=='mouse-port-data-v1'||!Number.isSafeInteger(peer)||peer<0||peer>=16||attached.has(channel))return false;
  attached.add(channel);record(peer,channel,'attach');
  const send=channel.send;
  channel.send=function(...args){const result=Reflect.apply(send,this,args);if(this===channel)record(peer,channel,'send',args[0]);return result;};
  channel.addEventListener('open',()=>record(peer,channel,'open'));
  channel.addEventListener('message',event=>record(peer,channel,'receive',event.data));
  return true;
 }
 return{attach,snapshot:()=>({scope:'owned-fixture-control-metadata-only',limits:{...limits},correlations:ids.size,droppedRows,droppedCorrelations,rows:rows.map(row=>({...row}))})};
}
// The runner can suppress host candidates even with loopback enabled. Supply
// the same bounded, owned UDP Binding service used by the native Flash test.
// This test-only network adapter delegates all RTC operations to Chromium;
// shipped transport bytes/configuration and the native permission fixture stay distinct.
function installRTCFixture(stunURL,createTrace){
 if(!/^stun:127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(stunURL))throw Error('Owned loopback STUN address required');
 const Native=globalThis.RTCPeerConnection,pcs=[],events=[],configs=[],peerIds=new WeakMap(),controlTrace=createTrace();
 globalThis.RTCPeerConnection=class extends Native{
  constructor(config){
   if(!config||config.iceServers?.length!==0||config.iceTransportPolicy!=='all')throw Error('Unexpected shipped Port RTC configuration');
   super({...config,iceServers:[{urls:stunURL}]});const id=pcs.length;pcs.push(this);peerIds.set(this,id);configs.push(structuredClone(config));
   this.addEventListener('datachannel',event=>controlTrace.attach(event.channel,id));
   for(const name of ['icecandidate','icecandidateerror','icegatheringstatechange','iceconnectionstatechange','connectionstatechange','signalingstatechange']){
    this.addEventListener(name,event=>{if(events.length<256)events.push({id,name,at:performance.now(),
     candidate:event.candidate?.toJSON()||null,error:event.errorCode?{code:event.errorCode,text:String(event.errorText||'').slice(0,500),url:event.url||''}:null,
     connection:this.connectionState,ice:this.iceConnectionState,gathering:this.iceGatheringState,signaling:this.signalingState});});
   }
  }
  createDataChannel(...args){const channel=super.createDataChannel(...args);controlTrace.attach(channel,peerIds.get(this));return channel;}
 };
 globalThis.readRTCControlTrace=()=>controlTrace.snapshot();
 globalThis.readRTCFixture=async()=>({events:events.slice(),pcs:await Promise.all(pcs.map(async(pc,id)=>({id,
  requestedConfig:configs[id],effectiveConfig:pc.getConfiguration(),connection:pc.connectionState,ice:pc.iceConnectionState,gathering:pc.iceGatheringState,signaling:pc.signalingState,
  localDescription:!!pc.localDescription,remoteDescription:!!pc.remoteDescription,
  stats:[...(await pc.getStats()).values()].filter(row=>['transport','candidate-pair','local-candidate','remote-candidate'].includes(row.type))}))) });
}
function directRoutes(ledger){
 assert.equal(ledger.pcs.length,2,'Both real browser peers are required');
 return ledger.pcs.map(pc=>{
  assert.equal(pc.connection,'connected');assert.deepEqual(pc.requestedConfig.iceServers,[]);assert.equal(pc.requestedConfig.iceTransportPolicy,'all');
  const selected=pc.stats.filter(row=>row.type==='candidate-pair'&&row.state==='succeeded'&&row.nominated===true);
  assert.equal(selected.length,1,'Actual nominated direct candidate pair required');const pair=selected[0];
  const transports=pc.stats.filter(row=>row.type==='transport');
  assert.equal(transports.length,1,'Actual bundled RTC transport required');
  assert.equal(transports[0].selectedCandidatePairId,pair.id,'Selected transport and nominated pair must agree');
  const local=pc.stats.find(row=>row.id===pair.localCandidateId),remote=pc.stats.find(row=>row.id===pair.remoteCandidateId);
  assert.equal(local?.type,'local-candidate');assert.equal(remote?.type,'remote-candidate');
  for(const value of [local,remote]){assert.ok(value&&['host','srflx','prflx'].includes(value.candidateType),'Relay candidates are forbidden');assert.equal(value.protocol,'udp');}
  assert.ok(Number.isFinite(pair.currentRoundTripTime)&&pair.currentRoundTripTime>=0);
  return{peer:pc.id,state:pair.state,nominated:pair.nominated,local:local.candidateType,remote:remote.candidateType,protocol:'udp',roundTripTimeSeconds:pair.currentRoundTripTime};
 });
}
// An open DataChannel and its RTT can precede a settled getStats snapshot: the
// actual Mac fixture observed a selected/nominated pair still in-progress.
// Poll only the passive ledger, within the existing post-connect deadline;
// every accepted snapshot must satisfy the complete direct-route contract.
async function readBeforeDeadline(read,{deadline,clock=()=>performance.now(),timeoutError=()=>new Error('RTC diagnostic read deadline expired')}){
 if(clock()>=deadline)throw timeoutError();
 let timer;
 try{
  const expiry=new Promise((_,reject)=>{timer=setTimeout(()=>reject(timeoutError()),Math.max(0,deadline-clock()));});
  const value=await Promise.race([Promise.resolve().then(()=>{
   if(clock()>=deadline)throw timeoutError();
   return read();
  }),expiry]);
  if(clock()>=deadline)throw timeoutError();
  return value;
 }catch(error){if(clock()>=deadline)throw timeoutError();throw error;}
 finally{clearTimeout(timer);}
}
async function captureFailureSnapshot(readSnapshot,lastObservedLedger,options){
 let diagnosticUnavailable=null;
 const snapshot=await readBeforeDeadline(readSnapshot,options).catch(reason=>{
  diagnosticUnavailable=String(reason.message||reason).slice(0,500);
  return{report:null,phone:null,mac:null,channel:null};
 });
 return{failure:{...snapshot,rtc:lastObservedLedger,rtcIsLastObserved:true},diagnosticUnavailable};
}
async function waitForDirectRoutes(readLedger,{deadline,clock=()=>performance.now(),pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),onSample=()=>{}}){
 let samples=0,lastError=null;
 const timeoutError=()=>Object.assign(new Error('Direct RTC route readiness deadline expired after '+samples+' snapshots: '+(lastError?.message||'no complete snapshot within deadline'),{cause:lastError}),{code:'MOUSE_PORT_RTC_ROUTE_DEADLINE'});
 while(clock()<deadline){
  const ledger=await readBeforeDeadline(readLedger,{deadline,clock,timeoutError});onSample(ledger);samples++;
  try{const routes=directRoutes(ledger);if(clock()<deadline)return{ledger,routes,samples};}
  catch(error){lastError=error;}
  const remaining=deadline-clock();if(remaining<=0)break;
  await pause(Math.min(50,remaining));
 }
 throw timeoutError();
}
let stun=null;
const fixture=String.raw`
window.report={events:[],signals:0,native:[],received:null,completed:false,macAccepted:[],macChanges:[],errors:[]};
const ID='1'.repeat(32),FILE='2'.repeat(32),TRANSFER='3'.repeat(32),SOURCE='4'.repeat(32),RECEIVE='5'.repeat(32),CAPTURE='6'.repeat(32);
let phoneSource,macBytes,macSource,phoneReceived=[],phoneOffset=0,phoneSize=0,macReceived=[],macOffset=0,macSize=0,listeners=new Set();
window.PortNative={post:encoded=>{const m=JSON.parse(encoded);if(m.type==='boot')return;
 if(m.type==='signal'){report.signals++;for(const fn of listeners)fn({type:'companion-signal',id:'port:test',captureId:CAPTURE,signal:m.value});return;}
 if(m.type==='event'){report.events.push(m);return;}
 if(m.type==='native'){report.native.push(m.action);(async()=>{let v;const p=m.payload;
  if(m.action==='choose-destination'){phoneSize=p.manifest.totalBytes;phoneReceived=[];phoneOffset=0;v={receiveId:RECEIVE,folderName:'Owned phone memory fixture',offsets:p.manifest.files.map(f=>({id:f.id,offset:0}))};}
  else if(m.action==='write-block'){const bytes=Uint8Array.from(atob(p.data.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));if(p.offset!==phoneOffset||await MouseFlashTransfer.sha256(bytes)!==p.sha256)throw Error('Bad phone block fixture');phoneReceived.push(bytes);phoneOffset+=bytes.length;v={id:p.fileId,offset:phoneOffset};}
  else if(m.action==='complete-file'){const all=new Uint8Array(phoneSize);let at=0;for(const b of phoneReceived){all.set(b,at);at+=b.length;}if(at!==phoneSize||await MouseFlashTransfer.sha256(all)!==p.sha256)throw Error('Bad phone completion fixture');report.received={bytes:at,sha256:p.sha256};v={id:p.fileId,ok:true};}
  else if(m.action==='finish'){if(p.receiveId===RECEIVE){if(!report.received)throw Error('Phone receive finished without its verified file');report.completed=true;}else if(p.sourceId!==SOURCE)throw Error('Unknown phone finish capability');v={ok:true};}
  else if(m.action==='pause'||m.action==='bind-peer')v={ok:true};
  else if(m.action==='read-block'){const b=phoneSource.slice(p.offset,p.offset+p.length);let s='';for(let i=0;i<b.length;i+=16384)s+=String.fromCharCode(...b.subarray(i,i+16384));v={data:btoa(s).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_'),sha256:await MouseFlashTransfer.sha256(b)};}
  else if(m.action==='source-hash')v={size:phoneSource.length,sha256:await MouseFlashTransfer.sha256(phoneSource)};
  else throw Error('Unknown fixture op');PortRTC.reply({id:m.id,ok:true,value:v});})().catch(e=>{report.errors.push(e.message);PortRTC.reply({id:m.id,ok:false,error:'Fixture failed'});});}
}};
window.connect=async()=>{PortRTC.start({epoch:1,peerDeviceId:ID});window.macN={onPortEvent:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},port:async(action,p)=>{
 if(action==='companion-signal'){await PortRTC.signal(p.signal);return{sent:true};}
 if(action==='data-state'){report.macChanges.push({connected:p.connected,rttMs:p.rttMs,local:p.localCandidate,remote:p.remoteCandidate});return{ok:true};}
 if(action==='accept-text'){report.macAccepted.push({kind:p.kind,text:p.text});return{ok:true};}
 if(action==='file-native'){report.native.push('mac:'+p.action);const q=p.payload;
  if(p.action==='read-block'){const data=macBytes.slice(q.offset,q.offset+q.length);return{data,sha256:await MouseFlashTransfer.sha256(data)};}
  if(p.action==='source-hash')return{size:macBytes.length,sha256:await MouseFlashTransfer.sha256(macBytes)};
  if(p.action==='choose-destination'){macSize=q.manifest.totalBytes;macReceived=[];macOffset=0;return{receiveId:RECEIVE,folderName:'Owned Mac memory fixture',offsets:q.manifest.files.map(f=>({id:f.id,offset:0}))};}
  if(p.action==='write-block'){if(q.offset!==macOffset||await MouseFlashTransfer.sha256(q.data)!==q.sha256)throw Error('Bad Mac block fixture');macReceived.push(q.data);macOffset+=q.data.length;return{id:q.fileId,offset:macOffset};}
  if(p.action==='complete-file'){const all=new Uint8Array(macSize);let at=0;for(const b of macReceived){all.set(b,at);at+=b.length;}if(at!==macSize||await MouseFlashTransfer.sha256(all)!==q.sha256)throw Error('Bad Mac completion fixture');report.macFile={bytes:at,sha256:q.sha256};return{id:q.fileId,ok:true};}
  if(p.action==='finish'){if(q.receiveId===RECEIVE){if(!report.macFile)throw Error('Mac receive finished without its verified file');report.macComplete=true;}else if(q.sourceId!==SOURCE)throw Error('Unknown Mac finish capability');}return{ok:true};}
 throw Error('Unknown Mac fixture action');}};
 window.manager=createMousePortData({N:macN,onChange:r=>{window.macRecord=r;},onText:v=>report.macAccepted.push(v)});
 window.info={id:'port:test',captureId:CAPTURE,adapter:'android-direct',status:'live',consents:{clipboard:true,autoLinks:false},companion:{status:'ready',peerDeviceId:ID,capabilities:{dataChannel:true}}};
 manager.reconcile({available:true,private:false,locked:false,sessions:[info]});};
window.sendFromMac=async()=>{macBytes=Uint8Array.from({length:1048576+777},(_,i)=>i%251);const manifest={v:1,transferId:TRANSFER,files:[{id:FILE,path:'owned-fixture.bin',size:macBytes.length}],directories:[],totalBytes:macBytes.length};macSource={sourceId:SOURCE,manifest,manifestHash:await MouseFlashTransfer.hashManifest(manifest)};await manager.offerSource('port:test',macSource);};
window.acceptOnPhone=()=>{const offer=report.events.filter(e=>e.name==='file-offer').at(-1).value;return PortRTC.command({action:'file-answer',payload:{transferId:offer.transferId,accepted:true}});};
window.sendFromPhone=async()=>{phoneSource=Uint8Array.from({length:1048576+123},(_,i)=>(i*7)%251);const manifest={v:1,transferId:'9'.repeat(32),files:[{id:FILE,path:'phone-fixture.bin',size:phoneSource.length}],directories:[],totalBytes:phoneSource.length};await PortRTC.command({action:'file-source',payload:{sourceId:SOURCE,manifest,manifestHash:await MouseFlashTransfer.hashManifest(manifest)}});};
`;
const server=http.createServer((req,res)=>{const file=new URL(req.url,'http://127.0.0.1').pathname;
 if(file==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><meta charset="utf-8"><script src="fixture.js"></script><script src="transfer.js"></script><script src="peer.js"></script><script src="port-data.js"></script>');return;}
 const files={'/fixture.js':null,'/transfer.js':path.join(root,'desktop/mouse/flash/transfer.js'),'/peer.js':path.join(assets,'peer.js'),'/port-data.js':path.join(root,'desktop/mouse/port-data.js')};if(!(file in files)){res.writeHead(404).end();return;}res.setHeader('Content-Type','text/javascript');res.end(file==='/fixture.js'?'('+installRTCFixture.toString()+')('+JSON.stringify(stun.urls[0])+','+createControlTrace.toString()+');'+fixture:fs.readFileSync(files[file]));});
if(require.main===module)(async()=>{const{chromium}=require(runtime);fs.mkdirSync(output,{recursive:true});stun=await startStunService({hosts:['127.0.0.1'],port:0});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true,chromiumSandbox:true,args:['--allow-loopback-in-peer-connection'],executablePath:process.env.PLAYWRIGHT_EXECUTABLE||undefined}),page=await browser.newPage(),errors=[],groups=[];let discovery=null,connectedLedger=null,lastObservedLedger=null;const routeReadiness={};
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 const record=name=>{groups.push({name,pass:true});console.log('PORT_COMPANION_RTC_PASS '+name);};
 try{await page.goto(origin);await page.evaluate(()=>connect());await page.waitForFunction(()=>macRecord?.status==='connected',null,{timeout:25000});const connectedDeadline=performance.now()+5000;await page.waitForFunction(()=>report.events.some(e=>e.name==='rtt')&&report.macChanges.some(row=>Number.isFinite(row.rttMs)),null,{timeout:Math.max(1,connectedDeadline-performance.now())});
  const connected=await waitForDirectRoutes(()=>page.evaluate(()=>readRTCFixture()),{deadline:connectedDeadline,onSample:ledger=>{connectedLedger=lastObservedLedger=ledger;}});routeReadiness.connectedSamples=connected.samples;const routes=connected.routes,rtt=await page.evaluate(()=>({phoneMs:report.events.find(e=>e.name==='rtt').value.milliseconds,macMs:report.macChanges.find(row=>Number.isFinite(row.rttMs)).rttMs}));
  for(const value of Object.values(rtt))assert.ok(Number.isFinite(value)&&value>=0);
  assert.ok(stun.stats().answered>=2,'Both real peers must receive owned STUN Binding replies');await stun.close();assert.equal(stun.stats().closed,true);
  discovery={implementation:'production bounded STUN Binding, loopback binding for this test',fixtureOnly:true,url:stun.urls[0],stats:stun.stats(),closedBeforePayload:true,routes,rtt};record('real-direct-RTC-control-and-matched-transport-RTT');
  await page.evaluate(()=>manager.sendText('port:test','clipboard','Synthetic withheld clipboard'));await page.waitForTimeout(60);assert.equal(await page.evaluate(()=>report.events.some(e=>e.name==='text')),false);
  await page.evaluate(()=>{PortRTC.settings({clipboard:true});manager.sendText('port:test','clipboard','Synthetic approved clipboard');});await page.waitForFunction(()=>report.events.some(e=>e.name==='text'));record('clipboard-consent-fence-through-actual-DataChannel');
  await page.evaluate(()=>sendFromMac());await page.waitForFunction(()=>report.events.some(e=>e.name==='file-offer'));assert.equal(await page.evaluate(()=>report.native.includes('write-block')),false);await page.evaluate(()=>acceptOnPhone());await page.waitForFunction(()=>report.completed&&report.events.some(e=>e.name==='file-complete'),{timeout:30000});const received=await page.evaluate(()=>report.received);const expected=Buffer.from(Array.from({length:1048576+777},(_,i)=>i%251));assert.equal(received.bytes,expected.length);assert.equal(received.sha256,crypto.createHash('sha256').update(expected).digest('hex'));record('Mac-to-phone-reviewed-Flash-wire-multiple-blocks-SHA-and-receipt');
  await page.evaluate(()=>sendFromPhone());await page.waitForFunction(()=>manager.get('port:test').offer?.incoming);await page.evaluate(()=>manager.answerFile('port:test',true));await page.waitForFunction(()=>manager.get('port:test').transfer?.phase==='receiver-approval');await page.evaluate(()=>manager.receiveFiles('port:test'));await page.waitForFunction(()=>report.macComplete,{timeout:30000});const returned=await page.evaluate(()=>report.macFile),back=Buffer.from(Array.from({length:1048576+123},(_,i)=>(i*7)%251));assert.equal(returned.bytes,back.length);assert.equal(returned.sha256,crypto.createHash('sha256').update(back).digest('hex'));record('phone-to-Mac-reviewed-Flash-wire-SHA-and-receipt');
  const report=await page.evaluate(()=>({events:report.events.map(e=>e.name),signals:report.signals,native:report.native,errors:report.errors,stats:null,controlTrace:readRTCControlTrace(),payloads:{macToPhone:report.received,phoneToMac:report.macFile}}));assert.deepEqual(report.errors,[]);assert.deepEqual(errors,[]);const completed=await waitForDirectRoutes(()=>page.evaluate(()=>readRTCFixture()),{deadline:performance.now()+5000,onSample:ledger=>{lastObservedLedger=ledger;}}),completedLedger=completed.ledger;routeReadiness.completedSamples=completed.samples;await page.evaluate(()=>PortRTC.reset());await page.waitForFunction(()=>macRecord.control.readyState==='closed');record('native-disconnect-closes-real-RTC-and-file-capabilities');
  const files=['desktop/port-companion/android/app/src/main/assets/peer.js','desktop/mouse/flash/transfer.js','desktop/mouse/port-data.js'];const summary={schema:1,at:new Date().toISOString(),pass:true,groups,chromium:await browser.version(),sandbox:true,loopbackCandidatesEnabledForLocalFixture:true,actualRTCPeerConnections:true,ownedInMemoryNativeFixture:true,physicalAndroid:false,androidWebView:false,SAF:false,realOSPermissions:false,discovery,routeReadiness,rtc:{connected:connectedLedger,completed:completedLedger},source:files.map(file=>({file,sha256:crypto.createHash('sha256').update(fs.readFileSync(path.join(root,file))).digest('hex')})),report};fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(summary,null,2)+'\n');
 }catch(error){const diagnostics=await captureFailureSnapshot(()=>page.evaluate(()=>({report,controlTrace:readRTCControlTrace(),phone:PortRTC?._test.state(),mac:{status:macRecord?.status,message:macRecord?.message,connection:macRecord?.pc?.connectionState,ice:macRecord?.pc?.iceConnectionState,gathering:macRecord?.pc?.iceGatheringState,signaling:macRecord?.pc?.signalingState,local:!!macRecord?.pc?.localDescription,remote:!!macRecord?.pc?.remoteDescription},channel:macRecord?.control?.readyState})),lastObservedLedger,{deadline:performance.now()+1000});
  // Never repeat getStats while reporting a failed or timed-out read. Preserve
  // only an actually observed ledger and explicitly identify it as historical.
  fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({error:error.message,pageErrors:errors,discovery,stun:stun.stats(),connectedLedger,...diagnostics},null,2)+'\n');throw error;}
 finally{try{await browser.close();}finally{try{await stun.close();}finally{await new Promise(resolve=>server.close(resolve));}}}})().catch(async e=>{console.error(e);process.exitCode=1;await stun?.close();server.close();});
module.exports={directRoutes,waitForDirectRoutes,readBeforeDeadline,captureFailureSnapshot,createControlTrace};
