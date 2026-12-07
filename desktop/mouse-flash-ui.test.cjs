'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const createDOM=require('./testfixtures/mouse-account-dom.cjs');
const source=fs.readFileSync(path.join(__dirname,'mouse/flash/flash.js'),'utf8'),html=fs.readFileSync(path.join(__dirname,'mouse/flash/index.html'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function settled(){for(let i=0;i<4;i++)await tick();}
async function fixture({rendererSource=source,account=null,contacts=[],history={send:[],receive:[]},completed=[],nativeTransferLifecycle=false,receivedFolder=false,releaseGate=null,flashPerformance=null,transferAPI=null,surface=null,connectionUIAPI=null,clock=performance,onCall=null,cryptoAPI={},timerAPI=null,rtcPeer=undefined}={}){
  const document=createDOM(),make=document.createElement,calls=[],events=new Map();
  function decorate(element){
    element.classList={contains:name=>element.className.split(/\s+/).includes(name),add:name=>{if(!element.classList.contains(name))element.className+=' '+name;},remove:name=>{element.className=element.className.split(/\s+/).filter(item=>item!==name).join(' ');},toggle:(name,value)=>value?element.classList.add(name):element.classList.remove(name)};
    element.click=()=>{if(!element.disabled)element.dispatch('click');};return element;
  }
  document.createElement=tag=>decorate(make(tag));decorate(document.documentElement);document.body.innerHTML=html.match(/<body>([\s\S]*?)<\/body>/)[1];
  for(const element of document.querySelectorAll('*'))decorate(element);document.getElementById=id=>document.querySelector('#'+id);
  const selected={sourceId:'synthetic-source',manifest:{v:1,transferId:'b'.repeat(32),files:[{id:'c'.repeat(32),path:'photo.png',size:4}],directories:[],totalBytes:4},manifestHash:'d'.repeat(64)};
  const N={call:async(action,payload={})=>{
    calls.push({action,payload});
    if(onCall){const result=await onCall(action,payload);if(result!==undefined)return result;}
    if(action==='config')return{device:{deviceId:'a'.repeat(32),name:'Synthetic desktop',publicKey:'cHVibGlj'},broker:'https://mouse.black',stunServers:[],freeLimitBytes:100000000000,blockBytes:1048576,panel:true,theme:'light',account,nativeTransferLifecycle,receivedFolder,flashPerformance,surface};
    if(action==='list-resumable')return history;if(action==='list-completed')return completed;if(action==='list-contacts')return contacts;
    if(action==='choose-source'||action==='choose-folder')return selected;
    if(action==='transfer-session-closed'){if(releaseGate)await releaseGate;return{ok:true};}
    if(action==='remove-contact'){contacts=contacts.filter(item=>item.accountId!==payload.accountId);return{ok:true};}
    if(action==='forget-transfer'){for(const role of ['send','receive'])history[role]=history[role].filter(item=>item.transferId!==payload.transferId);completed=completed.filter(item=>item.transferId!==payload.transferId);return{ok:true};}
    if(action==='account-incoming')return{invitations:[]};if(action==='account-devices')return{devices:[]};return{ok:true};
  },onAppearance(){}};
  const context={document,window:{addEventListener:(type,fn)=>events.set(type,fn)},MouseFlashNative:N,MouseConnectionUI:connectionUIAPI,MouseFlashCrypto:cryptoAPI,MouseFlashTransfer:transferAPI||{constants:{BLOCK_BYTES:1048576}},TextEncoder,Date,Intl,performance:clock,setTimeout:timerAPI?.setTimeout||(()=>1),clearTimeout:timerAPI?.clearTimeout||(()=>{}),RTCPeerConnection:rtcPeer};
  // Fixture-only access to the real renderer class; the shipped renderer has no test entry point.
  const inspectable=rendererSource.replace(/  controls\(\);\r?\n  \(async\(\)=>\{/,'  globalThis.makeFixtureSession=role=>(session=new FlashSession(role));\n  controls();\n  (async()=>{');
  assert.notEqual(inspectable,rendererSource);
  vm.runInNewContext(inspectable,context);await settled();return{document,calls,$:id=>document.getElementById(id),click:async id=>{document.getElementById(id).click();await settled();},selected,events,session:context.makeFixtureSession,nativeCall:N.call};
}
test('the real Flash renderer fixture starts with both LF and Windows CRLF source files',async()=>{
  for(const newline of ['\n','\r\n']){
    const f=await fixture({rendererSource:source.replace(/\r?\n/g,newline)});
    assert.equal(f.$('error').hidden,true);
    assert.equal(f.session('host').purpose,'files');
    await f.click('receive-mode');assert.equal(f.$('receive-panel').hidden,false);
    await f.click('send-mode');assert.equal(f.$('send-panel').hidden,false);
  }
});
test('Flash exposes only Send and Receive and starts without any Home Share runtime',async()=>{
  const f=await fixture();assert.deepEqual(['send','receive'].map(mode=>f.$(mode+'-mode').textContent),['Отправить','Принять']);
  for(const mode of ['receive','send']){
    assert.equal(f.$(mode+'-mode').disabled,false);await f.click(mode+'-mode');
    for(const kind of ['send','receive']){assert.equal(f.$(kind+'-panel').hidden,kind!==mode);assert.equal(f.$(kind+'-mode').getAttribute('aria-pressed'),String(kind===mode));}
  }
  for(const id of ['home-mode','home-panel','home-session','home-start','home-accept','port-toolbar','port-fullscreen'])assert.equal(f.$(id),null);
  assert.equal(f.calls.some(call=>['signal','home-share-ready','home-share-start','home-share-frame'].includes(call.action)),false);
  assert.equal(f.$('error').hidden,true);assert.equal(f.session('host').purpose,'files');assert.equal(f.session('join').purpose,'files');
});
test('file and folder controls remain separate; closing a session clears its draft through bounded native actions',async()=>{
  const f=await fixture();await f.click('choose-source');assert.equal(f.$('source-summary').hidden,false);assert.match(f.$('source-files').textContent,/photo\.png/);assert.equal(f.$('close-session').hidden,false);
  f.$('join-text').value='synthetic unsent invitation';f.$('recipient-id').value='42';await f.click('close-session');
  assert.equal(f.$('source-summary').hidden,true);assert.equal(f.$('join-text').value,'');assert.equal(f.$('recipient-id').value,'');assert.equal(f.$('session-status').textContent,'Сессия закрыта');
  assert.ok(f.calls.some(call=>call.action==='pause'&&call.payload.sourceId===f.selected.sourceId));assert.ok(f.calls.some(call=>call.action==='forget-transfer'&&call.payload.role==='send'));
  await f.click('choose-folder');assert.equal(f.calls.filter(call=>call.action==='choose-folder').length,1);assert.equal(f.$('source-summary').hidden,false);
});
test('saved contacts trigger fresh device discovery and can be removed without sending or accepting files',async()=>{
  const f=await fixture({account:{accountId:7},contacts:[{accountId:42,deviceId:'e'.repeat(32),name:'Synthetic contact',avatar:null}]});await f.click('choose-source');
  const list=f.$('contacts-list');assert.equal(f.$('contacts-panel').hidden,false);assert.match(list.textContent,/Synthetic contact/);assert.match(list.textContent,/Mouse ID 42/);
  list.querySelector('.contact-choice').click();await settled();assert.equal(f.$('recipient-id').value,'42');assert.ok(f.calls.some(call=>call.action==='account-devices'&&call.payload.accountId===42));
  assert.equal(f.calls.some(call=>['account-send','bind-peer','choose-destination'].includes(call.action)),false);
  list.querySelector('.remove-entry').click();await settled();assert.equal(f.$('contacts-panel').hidden,true);assert.ok(f.calls.some(call=>call.action==='remove-contact'));
});
test('paused and completed transfer rows offer record deletion without resuming a connection',async()=>{
  const f=await fixture({history:{send:[{transferId:'1'.repeat(32),fileCount:1,totalBytes:4}],receive:[{transferId:'2'.repeat(32),fileCount:1,totalBytes:4,folderName:'Synthetic receive'}]},completed:[{transferId:'3'.repeat(32),fileCount:1,totalBytes:4,folderName:'Synthetic complete'}]});
  assert.equal(f.$('resumable-list').querySelectorAll('.remove-entry').length,3);
  for(let i=0;i<3;i++){f.$('resumable-list').querySelector('.remove-entry').click();await settled();}
  assert.equal(f.$('resumable-panel').hidden,true);assert.deepEqual(f.calls.filter(call=>call.action==='forget-transfer').map(call=>call.payload.role),['send','receive','complete']);
  assert.equal(f.calls.some(call=>['resume-source','signal','choose-destination'].includes(call.action)),false);
});
test('a native receiver retains its service after durable completion until the sender closes after finish-ok',async()=>{
  const f=await fixture({nativeTransferLifecycle:true}),session=f.session('join'),listeners=new Map(),grant='7'.repeat(32);
  const channel={label:'mouse-flash-v1',protocol:'mouse-flash-v1',ordered:true,maxRetransmits:null,maxPacketLifeTime:null,readyState:'connecting',
    addEventListener(type,fn){listeners.set(type,fn);},close(){this.readyState='closed';listeners.get('close')?.();}};
  session.useChannel(channel);session.engine={receive:{receiveId:grant},phase:'complete',finished:true};
  session.onTransfer({type:'complete',folderName:'Fixture'});await settled();
  assert.equal(f.calls.some(call=>call.action==='transfer-session-closed'),false,'Journal commit is earlier than the wire finish-ok acknowledgement');
  channel.close();await settled();
  const released=f.calls.filter(call=>call.action==='transfer-session-closed');assert.equal(released.length,1);assert.equal(released[0].payload.receiveId,grant);
  channel.close();await settled();assert.equal(f.calls.filter(call=>call.action==='transfer-session-closed').length,1);
});
test('a native sender releases only its completed source capability; legacy desktop receives no new bridge operation',async()=>{
  for(const nativeTransferLifecycle of [true,false]){
    const f=await fixture({nativeTransferLifecycle}),session=f.session('host'),grant='8'.repeat(32);let closed=false;
    session.engine={source:{sourceId:grant},phase:'complete',finished:true};session.pc={close(){closed=true;}};
    session.releaseNativeTransfer();assert.equal(f.calls.some(call=>call.action==='transfer-session-closed'),false,'An unfinished source cannot release the runtime');
    session.onTransfer({type:'complete'});await settled();assert.equal(closed,true);
    const released=f.calls.filter(call=>call.action==='transfer-session-closed');assert.equal(released.length,nativeTransferLifecycle?1:0);
    if(nativeTransferLifecycle)assert.equal(released[0].payload.sourceId,grant);
  }
});
test('opening a subsequent session waits for the completed native capability to be released',async()=>{
  let release;const gate=new Promise(resolve=>{release=resolve;}),f=await fixture({nativeTransferLifecycle:true,releaseGate:gate});
  const session=f.session('host');session.engine={source:{sourceId:'9'.repeat(32)},phase:'complete',finished:true};session.pc={close(){}};
  session.onTransfer({type:'complete'});await settled();
  let closed=false;const stop=session.stop().then(()=>{closed=true;});await settled();
  assert.equal(closed,false,'resetSession must not open a new native signal while the old completed transfer still holds the service');
  assert.equal(f.calls.filter(call=>call.action==='transfer-session-closed').length,1,'The channel event and explicit close share one native release');
  release();await stop;assert.equal(closed,true);
});

test('opted-in file setup removes avoidable poll waits without overlapping requests or changing legacy cadence',async t=>{
  async function handshake(flashPerformance){
    let now=0,due=50,stage=0,inFlight=0,maxInFlight=0,cursor=0,polls=0;const waits=[];
    const f=await fixture({flashPerformance,clock:{now:()=>now}}),s=f.session('join');s.signal={signalId:'fixture-only'};s.box={open:async value=>value};
    s.signalCall=async operation=>{
      assert.equal(operation,'poll');polls++;maxInFlight=Math.max(maxInFlight,++inFlight);await tick();now+=10;inFlight--;
      return now>=due?{cursor:++cursor,messages:[{cursor,envelope:{step:stage}}]}:{cursor,messages:[]};
    };
    s.onSignal=async value=>{assert.equal(value.step,stage++);due=now+80;if(stage===2)s.authenticated=true;};
    s.delay=async ms=>{waits.push(ms);now+=ms;};s.fail=async error=>{throw error;};await s.poll();
    assert.equal(stage,2);assert.equal(maxInFlight,1);return{elapsedMs:now,polls,waits};
  }
  const legacy=await handshake(null),enabled=await handshake({version:1});
  assert.deepEqual(legacy,{elapsedMs:2030,polls:3,waits:[1000,1000]});
  assert.deepEqual(enabled,{elapsedMs:530,polls:3,waits:[250,250]});
  t.diagnostic(JSON.stringify({fixture:'local synthetic signaling schedule; not network throughput',legacy,enabled,avoidedWaitMs:legacy.elapsedMs-enabled.elapsedMs}));
});

test('shorter signal polling has one bounded late-peer boost and stops after authentication',async()=>{
  const f=await fixture({flashPerformance:{version:1}}),s=f.session('host'),waits=[];let polls=0;
  s.signal={signalId:'fixture-only'};s.box={open:async value=>value};s.delay=async ms=>{waits.push(ms);};
  s.signalCall=async()=>{
    polls++;if(polls===81)s.authenticated=true;
    return{cursor:Math.max(0,polls-19),messages:polls>=20?[{cursor:polls-19,envelope:{fixture:true}}]:[]};
  };
  s.onSignal=async()=>{};s.fail=async error=>{throw error;};await s.poll();
  assert.equal(polls,81);assert.equal(waits.length,80);assert.equal(waits.filter(ms=>ms===250).length,24);assert.equal(waits.filter(ms=>ms===1000).length,56);
  assert.deepEqual(waits.slice(8,19),Array(11).fill(1000),'An unanswered invitation falls back to the old idle cadence');
  assert.equal(waits[19],250,'A peer joining later receives its one reserved short burst');
  const unsupported=await fixture({flashPerformance:{version:2}});assert.equal(unsupported.session('host').pollDelay(true),1000);
});

test('invalid signaling is rejected before scheduling a faster retry',async()=>{
  const f=await fixture({flashPerformance:{version:1}}),s=f.session('join');let polls=0,waits=0,failure;
  s.signal={signalId:'fixture-only'};s.signalCall=async()=>{polls++;return{cursor:-1,messages:[]};};s.delay=async()=>{waits++;};s.fail=async error=>{failure=error;};
  await s.poll();assert.equal(polls,1);assert.equal(waits,0);assert.match(failure.message,/Некорректный ответ/);
});

test('timing separates durable payload, native operations and trailing verification without counting resumed bytes again',async()=>{
  let now=1000;const latency={'read-block':25,'write-block':70,'complete-file':300};
  const f=await fixture({flashPerformance:{version:1},clock:{now:()=>now},onCall:async action=>{if(Object.hasOwn(latency,action)){now+=latency[action];return{ok:true};}}});
  f.selected.preparationMs=123;await f.click('choose-source');const s=f.session('host');s.pc={close(){}};
  now=1100;s.onTransfer({type:'phase',phase:'sending'});s.onTransfer({type:'progress',transferred:1048576,totalBytes:3145728,completedFiles:0,fileCount:1});
  now=1150;await s.fileCall('read-block',{sourceId:'private-source-capability',fileId:'secret-file-id'});
  now=1200;await s.fileCall('write-block',{receiveId:'private-destination-capability'});
  now=1300;s.onTransfer({type:'progress',transferred:3145728,totalBytes:3145728,completedFiles:0,fileCount:1});
  now=1350;await s.fileCall('complete-file',{fileId:'secret-file-id'});s.onTransfer({type:'complete'});await settled();
  const result=JSON.parse(f.$('transfer-timing').dataset.timing);
  assert.equal(result.sourcePreparationMs,123);assert.equal(result.payloadMs,200);assert.equal(result.finalizationMs,350);assert.equal(result.transferredBytes,2097152);
  assert.equal(result.nativeReadMs,25);assert.equal(result.nativeWriteMs,70);assert.equal(result.nativeFinalizeMs,300);
  for(const key of ['nativeReadCalls','nativeWriteCalls','nativeFinalizeCalls'])assert.equal(result[key],1);
  assert.equal(result.completed,true);assert.equal(f.$('transfer-timing').hidden,false);assert.match(f.$('transfer-timing-text').textContent,/Внутри этих этапов/);
  const serialized=JSON.stringify(result);assert.ok(serialized.length<1500);assert.doesNotMatch(serialized,/private-|secret-|photo|sourceId|fileId|receiveId/);
  now+=60000;assert.equal(JSON.stringify(s.performanceSnapshot()),serialized,'Completed durations do not keep growing while details are open');
  await f.click('close-session');assert.equal(f.$('transfer-timing').hidden,true);assert.equal(f.$('transfer-timing').dataset.timing,'');
});

test('failed native work is timed once and never converted to a successful write or replayed',async()=>{
  let now=0,calls=0;const failure=Error('fixture durable write refused');
  const f=await fixture({flashPerformance:{version:1},clock:{now:()=>now},onCall:async action=>{if(action==='write-block'){calls++;now+=17;throw failure;}}}),s=f.session('join');
  await assert.rejects(s.fileCall('write-block',{}),error=>error===failure);const result=s.performanceSnapshot();
  assert.equal(calls,1);assert.equal(result.nativeWriteMs,17);assert.equal(result.nativeWriteCalls,1);assert.equal(result.completed,false);assert.equal(result.transferredBytes,0);
  const legacy=await fixture(),old=legacy.session('host');await old.fileCall('read-block',{});old.renderTiming(true);
  assert.equal(old.performanceSnapshot(),null);assert.equal(legacy.$('transfer-timing'),null);
});

test('received folder control requires completed receive and sends only its transfer identity',async()=>{
  const transferId='5'.repeat(32),f=await fixture({receivedFolder:true}),session=f.session('join');
  assert.equal(f.$('open-received-folder').hidden,true);
  session.engine={manifest:{transferId},receive:{receiveId:'6'.repeat(32)},phase:'receiving',finished:false};
  session.onTransfer({type:'progress',transferred:3,totalBytes:4,completedFiles:0,fileCount:1});
  assert.equal(f.$('open-received-folder').hidden,true);
  session.engine.phase='complete';session.engine.finished=true;session.onTransfer({type:'complete',folderName:'Confirmed folder'});await settled();
  assert.equal(f.$('open-received-folder').hidden,false);await f.click('open-received-folder');
  assert.deepEqual(f.calls.filter(item=>item.action==='open-received-folder').map(item=>JSON.parse(JSON.stringify(item.payload))),[{transferId}]);
  assert.equal(f.calls.some(item=>['choose-destination','write-block','signal'].includes(item.action)),false);
  await f.click('new-transfer');assert.equal(f.$('open-received-folder').hidden,true);
  const host=f.session('host');host.engine={manifest:{transferId},phase:'complete',finished:true};host.pc={close(){}};host.onTransfer({type:'complete'});await settled();
  assert.equal(f.$('open-received-folder').hidden,true);
});

test('persisted completed folders remain explicit actions while older native bridges offer none',async()=>{
  const completed=[{transferId:'7'.repeat(32),fileCount:1,totalBytes:4,folderName:'Verified folder'}];
  for(const receivedFolder of [true,false]){
    const f=await fixture({receivedFolder,completed,history:{send:[],receive:[{transferId:'8'.repeat(32),fileCount:1,totalBytes:2}]},onCall:async action=>{if(action==='open-received-folder')throw Error('Папка получения перемещена или удалена.');}});
    const buttons=f.$('resumable-list').querySelectorAll('[data-action="open-folder"]');assert.equal(buttons.length,receivedFolder?1:0);
    if(receivedFolder){buttons[0].click();await settled();assert.equal(f.calls.filter(item=>item.action==='open-received-folder').length,1);assert.match(f.$('error').textContent,/Папка получения перемещена/);assert.equal(f.$('resumable-list').querySelectorAll('.remove-entry').length,2);}
    const session=f.session('join');session.engine={manifest:{transferId:completed[0].transferId},phase:'complete',finished:true};session.onTransfer({type:'complete'});await settled();assert.equal(f.$('open-received-folder').hidden,!receivedFolder);
  }
});

test('legacy screen offers and purpose-stripped Home fields are rejected before RTC or proof work',async()=>{
 const sdp='v=0\r\na=fingerprint:sha-256 AA\r\n',offer={kind:'offer',sdp,identity:{deviceId:'b'.repeat(32),name:'Owned peer',publicKey:'cHVibGlj'},manifestHash:'d'.repeat(64)};
 for(const fields of [{purpose:'mouse-home-share-v1'},{purpose:'screen'},{purpose:'files'},{home:{v:1}},{home:null},{homePerformance:{version:1}},{purpose:'mouse-home-share-v1',home:{v:1},homePerformance:{version:1}}]){
  const f=await fixture(),s=f.session('join'),work=[];s.pc={setRemoteDescription:async()=>work.push('RTC')};s.makeProof=async()=>work.push('proof');s.checkPeerAccount=async()=>work.push('account');
  await assert.rejects(s.onSignal({...offer,...fields}),/не относится к передаче файлов/);assert.deepEqual(work,[]);assert.equal(s.offer,null);assert.equal(s.authenticated,false);assert.equal(s.engine,null);assert.equal(s.purpose,'files');
 }
});

test('screen answers are refused and unextended Files offers still use the existing v1 answer',async()=>{
 for(const fields of [{purpose:'mouse-home-share-v1'},{home:{v:1}},{homePerformance:{version:1}}]){
  const f=await fixture(),s=f.session('host'),work=[];s.pc={setRemoteDescription:async()=>work.push('RTC')};s.makeProof=async()=>work.push('proof');s.checkPeerAccount=async()=>work.push('account');
  await assert.rejects(s.onSignal({kind:'answer',...fields}),/Назначение приглашения/);assert.deepEqual(work,[]);assert.equal(s.answer,null);assert.equal(s.engine,null);
 }
 const sdp='v=0\r\na=fingerprint:sha-256 AA\r\n',f=await fixture(),s=f.session('join'),sent=[],descriptions=[];
 s.pc={setRemoteDescription:async value=>descriptions.push(value),createAnswer:async()=>({type:'answer',sdp}),setLocalDescription:async()=>{},localDescription:{sdp}};
 s.gather=async()=>{};s.startConnectionDeadline=()=>{};s.send=async value=>sent.push(value);let proofs=0;s.makeProof=async()=>{proofs++;};
 await s.onSignal({kind:'offer',sdp,identity:{deviceId:'b'.repeat(32),name:'Owned peer',publicKey:'cHVibGlj'},manifestHash:'d'.repeat(64)});
 assert.equal(descriptions.length,1);assert.equal(proofs,1);assert.equal(sent.length,1);assert.equal(sent[0].kind,'answer');assert.deepEqual(Object.keys(sent[0]).sort(),['account','identity','kind','sdp']);assert.equal(s.purpose,'files');
});

test('Files signed proof preserves the immutable manifest hash and both RTC device identities',async()=>{
 const seen=[],f=await fixture({cryptoAPI:{transcriptCode:async value=>{seen.push(value);return{transcriptHash:'8'.repeat(64),code:'OWNED-FIXTURE'};}}});
 for(const role of ['host','join']){
  const s=f.session(role);s.manifestHash='7'.repeat(64);s.peer={deviceId:'b'.repeat(32)};s.invite={roomId:'fixture-room'};s.offer='fixture-offer';s.answer='fixture-answer';const sent=[];s.send=async value=>sent.push(value);await s.makeProof();
  const proof=seen.at(-1);assert.equal(proof.manifestHash,s.manifestHash);assert.equal(proof.roomId,'fixture-room');assert.equal(proof.offer,s.offer);assert.equal(proof.answer,s.answer);
  assert.equal(proof.hostDeviceId,role==='host'?'a'.repeat(32):s.peer.deviceId);assert.equal(proof.joinDeviceId,role==='join'?'a'.repeat(32):s.peer.deviceId);assert.equal(sent[0].kind,'proof');
 }
 assert.equal(f.calls.filter(item=>item.action==='identity-sign').length,2);
});

function authChannel(){
 const listeners=new Map(),sent=[];
 return{label:'mouse-flash-v1',protocol:'mouse-flash-v1',ordered:true,maxRetransmits:null,maxPacketLifeTime:null,readyState:'open',bufferedAmount:0,sent,
  addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);},
  removeEventListener(type,fn){listeners.get(type)?.delete(fn);},
  send(value){sent.push(value);},close(){this.readyState='closed';},
  message(value){for(const fn of [...listeners.get('message')||[]])fn({data:JSON.stringify(value)});}
 };
}
function bindFixtureSession(f){
 const s=f.session('join'),channel=authChannel();s.peer={deviceId:'b'.repeat(32),name:'Owned fixture peer'};s.transcript={transcriptHash:'c'.repeat(64),code:'OWNED-FIXTURE'};
 s.manifestHash='d'.repeat(64);s.requiresRequest=true;s.requestId='r'.repeat(43);s.checkDirect=async()=>{};s.useChannel(channel);s.proofVerified=true;return{s,channel};
}
test('native ID binding finishes before auth-ready and an immediate real transfer control is accepted',async()=>{
 const transferAPI=require('./mouse/flash/transfer.js');let release;
 const gate=new Promise(resolve=>{release=resolve;}),f=await fixture({transferAPI,onCall:async action=>{if(action==='account-request-bind'){await gate;return{ok:true};}}});
 const {s,channel}=bindFixtureSession(f);await settled();const pending=s.maybeAuthenticate();await settled();
 assert.equal(f.calls.filter(row=>row.action==='account-request-bind').length,1);assert.equal(channel.sent.length,0);assert.equal(s.authenticated,false);assert.equal(s.engine,null);
 channel.message({v:1,type:'auth-ready',transcriptHash:s.transcript.transcriptHash});await settled();assert.equal(channel.sent.length,0);
 release();await pending;await settled();assert.equal(s.authenticated,true);assert.ok(s.engine instanceof transferAPI.Transfer);assert.equal(channel.sent.length,1);
 channel.message({v:1,type:'manifest-start',manifestHash:s.manifestHash,transferId:'e'.repeat(32),totalBytes:4,fileCount:1,directoryCount:0});await settled();
 assert.equal(s.stopped,false);assert.equal(s.engine.phase,'receiving-manifest');assert.equal(f.calls.filter(row=>row.action==='account-request-bind').length,1);
 await s.stop();
});
test('cancelled or mismatched readiness during ID binding never enables transfer',async()=>{
 for(const kind of ['cancel','mismatch']){
  let release;const gate=new Promise(resolve=>{release=resolve;}),f=await fixture({onCall:async action=>{if(action==='account-request-bind'){await gate;return{ok:true};}}});
  const {s,channel}=bindFixtureSession(f);await settled();const pending=s.maybeAuthenticate();await settled();
  if(kind==='cancel')await s.stop();else s.remoteAuth='f'.repeat(64);
  release();await assert.rejects(pending,kind==='cancel'?/уже закрыто/:/не совпали/);
  assert.equal(channel.sent.length,0);assert.equal(s.authenticated,false);assert.equal(s.engine,null);
 }
});

test('renderer blocks every alternative start while an ID request waits and native pause cancels it',async()=>{
 let pending=false,options,cancelled=0;
 const f=await fixture({surface:'files',connectionUIAPI:{create(value){options=value;return{hasPending:()=>pending,controls(){},cancelPending(){cancelled++;pending=false;options.onPendingChange();return Promise.resolve({cancelled:true});}};}}});
 f.$('id-code-input').value='owned-fallback-code';f.$('join-text').value='owned-legacy-code';pending=true;options.onPendingChange();
 for(const id of ['choose-source','choose-folder','send-mode','receive-mode','join','id-code-create','id-code-join','new-transfer'])assert.equal(f.$(id).disabled,true,id);
 assert.equal(f.$('close-session').hidden,false);await f.click('close-session');assert.equal(cancelled,1);assert.equal(pending,false);assert.equal(f.$('id-code-create').disabled,false);
 pending=true;options.onPendingChange();f.events.get('mouse-flash-native-pause')();await settled();assert.equal(cancelled,2);assert.equal(pending,false);assert.equal(f.$('id-code-create').disabled,false);
 assert.equal(f.calls.some(row=>['signal','choose-source','home-share-start'].includes(row.action)),false);
});

// These deterministic RTC events exercise the shipped FlashSession listener;
// they are not evidence that a particular native network outage will recover.
function rtcClock(){
 let now=0,next=0;const timers=new Map(),peers=[];
 const timerAPI={setTimeout(fn,delay){const id=++next;timers.set(id,{id,fn,delay,at:now+delay});return id;},clearTimeout(id){timers.delete(id);}};
 class Peer extends EventTarget{
  constructor(){super();this.connectionState='connected';this.closeCalls=0;peers.push(this);}
  change(state){this.connectionState=state;this.dispatchEvent(new Event('connectionstatechange'));}
  close(){if(this.connectionState==='closed')return;this.closeCalls++;this.change('closed');this.channel?.close();}
 }
 return{clock:{now:()=>now},timerAPI,Peer,peers,pending:()=>[...timers.values()],elapse:ms=>{now+=ms;},
  async advance(ms){now+=ms;for(const job of [...timers.values()].sort((a,b)=>a.at-b.at)){if(job.at<=now&&timers.delete(job.id))job.fn();}await settled();}};
}
class LifecycleChannel extends EventTarget{
 constructor(){super();this.label=this.protocol='mouse-flash-v1';this.ordered=true;this.maxRetransmits=this.maxPacketLifeTime=null;this.readyState='open';this.bufferedAmount=0;this.bufferedAmountLowThreshold=0;this.sent=[];this.closeCalls=0;}
 send(value){
  assert.equal(this.readyState,'open');
  const data=typeof value==='string'?value:(ArrayBuffer.isView(value)?new Uint8Array(value.buffer,value.byteOffset,value.byteLength):new Uint8Array(value)).slice().buffer;
  const size=typeof data==='string'?Buffer.byteLength(data):data.byteLength;this.sent.push(data);this.bufferedAmount+=size;
  queueMicrotask(()=>{const before=this.bufferedAmount;this.bufferedAmount-=size;if(before>this.bufferedAmountLowThreshold&&this.bufferedAmount<=this.bufferedAmountLowThreshold)this.dispatchEvent(new Event('bufferedamountlow'));
   if(this.peer?.readyState==='open')this.peer.dispatchEvent(new MessageEvent('message',{data}));});
 }
 close(){if(this.readyState==='closed')return;this.readyState='closed';this.closeCalls++;this.dispatchEvent(new Event('close'));this.peer?.close();}
}
async function activeFileFixture({role='join',phase=role==='host'?'sending':'receiving',authenticated=true,nativeTransferLifecycle=false}={}){
 const rtc=rtcClock(),f=await fixture({clock:rtc.clock,timerAPI:rtc.timerAPI,rtcPeer:rtc.Peer,nativeTransferLifecycle}),s=f.session(role);
 s.makePeer();s.authenticated=authenticated;const channel=new LifecycleChannel();s.useChannel(channel);s.pc.channel=channel;
 const engine={phase,stopped:false,finished:false,pauseCalls:0,receive:{receiveId:'7'.repeat(32)},source:{sourceId:'8'.repeat(32)},
  async pause(){this.pauseCalls++;this.stopped=true;this.phase='paused';}};
 s.engine=engine;s.onTransfer({type:'phase',phase});return{rtc,f,s,pc:s.pc,channel,engine};
}
const newCapabilityActions=['signal','identity-sign','account-request-bind','bind-peer','choose-destination','home-share-start','finish'];

test('active Files recover on the same PC and channel with a fresh bounded window only after actual recovery',async()=>{
 for(const [role,phase]of [['host','sending'],['join','receiving'],['host','finishing'],['join','finishing']]){
  const {rtc,f,s,pc,channel,engine}=await activeFileFixture({role,phase});pc.change('disconnected');const first=rtc.pending()[0];assert.equal(first.delay,10000);
  await rtc.advance(6000);engine.phase='finishing';s.onTransfer({type:'phase',phase:'finishing'});const status=f.$('connection-status').textContent;
  pc.change('connected');assert.equal(rtc.pending().length,0);first.fn();await settled();
  assert.equal(s.stopped,false);assert.equal(s.pc,pc);assert.equal(s.channel,channel);assert.equal(s.engine,engine);assert.equal(f.$('connection-status').textContent,status);
  pc.change('disconnected');const second=rtc.pending()[0];assert.equal(second.at,16000,'A genuinely recovered connection may later have a separate outage');
  first.fn();await rtc.advance(9999);assert.equal(s.stopped,false);pc.change('connected');second.fn();await settled();
  assert.equal(s.stopped,false);assert.equal(engine.pauseCalls,0);assert.equal(pc.closeCalls,0);assert.equal(channel.closeCalls,0);assert.equal(rtc.peers.length,1);
  assert.deepEqual(channel.sent,[]);assert.equal(f.calls.some(row=>newCapabilityActions.includes(row.action)),false);await s.stop();
 }
});

test('duplicate disconnected and connecting events cannot extend the first Files deadline or a late connected event',async()=>{
 const {rtc,f,s,pc,engine}=await activeFileFixture();pc.change('disconnected');const pending=rtc.pending()[0];
 await rtc.advance(4000);pc.change('disconnected');await rtc.advance(4000);pc.change('connecting');assert.equal(rtc.pending()[0],pending);
 await rtc.advance(1999);assert.equal(s.stopped,false);await rtc.advance(1);pending.fn();await settled();
 assert.equal(s.stopped,true);assert.equal(engine.pauseCalls,1);assert.equal(rtc.pending().length,0);assert.equal(rtc.peers.length,1);assert.equal(f.calls.some(row=>newCapabilityActions.includes(row.action)),false);
 const late=await activeFileFixture();late.pc.change('disconnected');const stale=late.rtc.pending()[0];late.rtc.elapse(10000);late.pc.change('connected');await settled();stale.fn();
 assert.equal(late.s.stopped,true);assert.equal(late.engine.pauseCalls,1);assert.equal(late.rtc.pending().length,0);
});

test('unapproved Files never receive grace; terminal PC and channel events still stop immediately',async()=>{
 for(const options of [{authenticated:false},{phase:'host-approval'},{phase:'receiver-approval'},{phase:'choosing-destination'},{phase:'waiting-receiver'}]){
  const x=await activeFileFixture(options);x.pc.change('disconnected');assert.equal(x.s.stopped,true);await settled();assert.equal(x.engine.pauseCalls,1);assert.equal(x.rtc.pending().length,0);
 }
 for(const event of ['failed','closed','channel-close','channel-error']){
  const x=await activeFileFixture();x.pc.change('disconnected');const stale=x.rtc.pending()[0];
  if(event==='channel-close')x.channel.close();else if(event==='channel-error')x.channel.dispatchEvent(new Event('error'));else x.pc.change(event);
  assert.equal(x.s.stopped,true);assert.equal(x.rtc.pending().length,0);await settled();stale.fn();assert.equal(x.engine.pauseCalls,1);
 }
 const closing=await activeFileFixture();closing.pc.change('disconnected');closing.channel.readyState='closing';closing.pc.change('connected');assert.equal(closing.rtc.pending().length,1);
 await closing.rtc.advance(10000);assert.equal(closing.s.stopped,true);
});

test('Stop and native privacy events clear Files grace before awaiting teardown; stale callbacks never stop replacements',async()=>{
 for(const event of ['pause','mouse-flash-native-pause','pagehide']){
  const x=await activeFileFixture();let release;const gate=new Promise(resolve=>{release=resolve;});x.engine.pause=async()=>{x.engine.pauseCalls++;await gate;x.engine.stopped=true;};
  x.pc.change('disconnected');const stale=x.rtc.pending()[0];
  if(event==='pause')x.f.$('pause').click();else x.f.events.get(event)();
  assert.equal(x.s.stopped,true);assert.equal(x.rtc.pending().length,0,'Cleanup is synchronous before the native pause await');stale.fn();assert.equal(x.engine.pauseCalls,1);
  release();await settled();assert.equal(x.channel.readyState,'closed');
 }
 for(const replacement of ['session','pc','channel','engine']){
  const x=await activeFileFixture();x.pc.change('disconnected');const stale=x.rtc.pending()[0];let current=x.s;
  if(replacement==='session')current=x.f.session('join');
  if(replacement==='pc')x.s.pc=new x.rtc.Peer();
  if(replacement==='channel')x.s.channel=new LifecycleChannel();
  if(replacement==='engine')x.s.engine={...x.engine,pauseCalls:0};
  await x.rtc.advance(10000);stale.fn();assert.equal(current.stopped,false);assert.equal(x.engine.pauseCalls,0);
  if(replacement==='pc')for(const currentState of ['connected','disconnected','failed','closed']){
   current.pc.connectionState=currentState;
   for(const oldState of ['connected','disconnected','failed','closed'])x.pc.change(oldState);
   assert.equal(current.stopped,false,'An old PC event cannot inspect or stop the replacement PC');assert.equal(x.rtc.pending().length,0);
  }
  await x.s.stop();if(current!==x.s)await current.stop();
 }
});

test('completion during Files grace preserves the receiver finish-ok lifetime until sender close',async()=>{
 const x=await activeFileFixture({nativeTransferLifecycle:true});x.pc.change('disconnected');const stale=x.rtc.pending()[0];
 x.engine.phase='complete';x.engine.finished=true;x.s.onTransfer({type:'complete'});await settled();
 assert.equal(x.rtc.pending().length,0);assert.equal(x.f.calls.filter(row=>row.action==='transfer-session-closed').length,0);
 stale.fn();await x.rtc.advance(10000);assert.equal(x.s.completed,true);assert.equal(x.s.stopped,false);assert.equal(x.engine.pauseCalls,0);
 x.channel.close();await settled();assert.equal(x.f.calls.filter(row=>row.action==='transfer-session-closed').length,1);assert.equal(x.f.calls.find(row=>row.action==='transfer-session-closed').payload.receiveId,'7'.repeat(32));
});

test('real Transfer engines retain durable capabilities and finish exact files once after a same-channel Files outage',async t=>{
 const {FlashFiles}=require('./mouse-flash-files.cjs'),T=require('./mouse/flash/transfer.js'),fsp=fs.promises;
 const root=await fsp.mkdtemp(path.join(require('node:os').tmpdir(),'mouse-flash-rtc-grace-')),selected=path.join(root,'Bundle'),destination=path.join(root,'Downloads');
 const payload=Buffer.alloc(T.constants.BLOCK_BYTES+37);for(let i=0;i<payload.length;i++)payload[i]=i%251;
 await fsp.mkdir(path.join(selected,'empty-folder'),{recursive:true});await fsp.mkdir(destination);await fsp.writeFile(path.join(selected,'data.bin'),payload);await fsp.writeFile(path.join(selected,'empty.txt'),Buffer.alloc(0));
 const sender=await new FlashFiles({stateDirectory:path.join(root,'sender-state')}).initialize(),receiver=await new FlashFiles({stateDirectory:path.join(root,'receiver-state')}).initialize();
 let releaseWrite,writeStarted=false,received=null;const heldWrite=new Promise(resolve=>{releaseWrite=resolve;}),source=await sender.prepareSource([selected]);
 const hostRtc=rtcClock(),joinRtc=rtcClock(),a=new LifecycleChannel(),b=new LifecycleChannel();a.peer=b;b.peer=a;let host,join;
 t.after(async()=>{releaseWrite();await host?.stop();await join?.stop();a.close();await Promise.allSettled([sender.close(),receiver.close()]);await fsp.rm(root,{recursive:true,force:true});});
 const hostUi=await fixture({clock:hostRtc.clock,timerAPI:hostRtc.timerAPI,rtcPeer:hostRtc.Peer,transferAPI:T,onCall:async(action,args)=>{
  if(action==='choose-source')return source;const method={'bind-peer':'bindPeer','read-block':'readBlock','source-hash':'sourceHash','finish':'finish','pause':'pause'}[action];if(method)return sender[method](args);
 }});
 const joinUi=await fixture({clock:joinRtc.clock,timerAPI:joinRtc.timerAPI,rtcPeer:joinRtc.Peer,transferAPI:T,onCall:async(action,args)=>{
  if(action==='choose-destination'){received=await receiver.prepareReceive({...args,destination});return received;}
  if(action==='write-block'){writeStarted=true;await heldWrite;}
  const method={'write-block':'writeBlock','complete-file':'completeFile','finish':'finish','pause':'pause'}[action];if(method)return receiver[method](args);
 }});
 await hostUi.click('choose-source');host=hostUi.session('host');join=joinUi.session('join');let hostCompletions=0,joinCompletions=0;
 for(const [s,channel]of [[host,a],[join,b]]){s.makePeer();s.authenticated=true;s.useChannel(channel);s.pc.channel=channel;}
 host.engine=new T.Transfer({role:'host',channel:a,callNative:hostUi.nativeCall,source,peerDeviceId:'b'.repeat(32),manifestHash:source.manifestHash,onEvent:e=>{if(e.type==='complete')hostCompletions++;host.onTransfer(e);}});
 join.engine=new T.Transfer({role:'join',channel:b,callNative:joinUi.nativeCall,peerDeviceId:'a'.repeat(32),manifestHash:source.manifestHash,onEvent:e=>{if(e.type==='complete')joinCompletions++;join.onTransfer(e);}});
 const until=async predicate=>{const deadline=Date.now()+5000;while(!predicate()){assert.ok(Date.now()<deadline,'The bounded deterministic transfer fixture must settle');await tick();}};
 await host.engine.approveHost();await until(()=>join.engine.phase==='receiver-approval');await join.engine.approveReceiver();await until(()=>writeStarted);
 const contexts=[host,join].map(s=>({s,pc:s.pc,channel:s.channel,engine:s.engine})),receiveId=received.receiveId;
 for(const x of contexts)x.pc.change('disconnected');await hostRtc.advance(6000);await joinRtc.advance(6000);
 for(const x of contexts){assert.equal(x.s.stopped,false);assert.equal(x.s.pc,x.pc);assert.equal(x.s.channel,x.channel);assert.equal(x.s.engine,x.engine);x.pc.change('connected');}
 releaseWrite();await until(()=>host.completed&&join.completed);
 const folder=path.join(destination,received.folderName);for(const file of source.manifest.files){const actual=await fsp.readFile(path.join(folder,file.path));assert.deepEqual(actual,file.size?payload:Buffer.alloc(0));}
 for(const directory of source.manifest.directories)assert.equal((await fsp.stat(path.join(folder,directory))).isDirectory(),true);
 assert.equal(received.receiveId,receiveId);assert.equal(hostCompletions,1);assert.equal(joinCompletions,1);assert.equal((await receiver.listCompleted()).length,1);
 assert.equal(hostUi.calls.filter(row=>row.action==='bind-peer').length,1);assert.equal(joinUi.calls.filter(row=>row.action==='choose-destination').length,1);
 assert.deepEqual(hostUi.calls.filter(row=>row.action==='read-block').map(row=>row.payload.offset),[0,T.constants.BLOCK_BYTES]);
 assert.equal(a.sent.filter(value=>typeof value!=='string').reduce((total,frame)=>total+T.readFrame(frame).data.length,0),payload.length,'Recovery sends no replacement payload');
 assert.equal(hostRtc.peers.length,1);assert.equal(joinRtc.peers.length,1);assert.equal(hostRtc.pending().length,0);assert.equal(joinRtc.pending().length,0);
 for(const ui of [hostUi,joinUi])assert.equal(ui.calls.some(row=>['signal','identity-sign','account-request-bind','home-share-start'].includes(row.action)),false);
});
