'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const createDOM=require('./testfixtures/mouse-account-dom.cjs');
const source=fs.readFileSync(path.join(__dirname,'mouse/flash/flash.js'),'utf8'),html=fs.readFileSync(path.join(__dirname,'mouse/flash/index.html'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function settled(){for(let i=0;i<4;i++)await tick();}
async function fixture({account=null,contacts=[],history={send:[],receive:[]},completed=[],nativeTransferLifecycle=false,releaseGate=null,homeShare={version:1,capture:true},flashPerformance=null,clock=performance,onCall=null}={}){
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
    if(action==='config')return{device:{deviceId:'a'.repeat(32),name:'Synthetic desktop',publicKey:'cHVibGlj'},broker:'https://mouse.black',stunServers:[],freeLimitBytes:100000000000,blockBytes:1048576,panel:true,theme:'light',account,nativeTransferLifecycle,homeShare,flashPerformance};
    if(action==='list-resumable')return history;if(action==='list-completed')return completed;if(action==='list-contacts')return contacts;
    if(action==='choose-source'||action==='choose-folder')return selected;
    if(action==='transfer-session-closed'){if(releaseGate)await releaseGate;return{ok:true};}
    if(action==='remove-contact'){contacts=contacts.filter(item=>item.accountId!==payload.accountId);return{ok:true};}
    if(action==='forget-transfer'){for(const role of ['send','receive'])history[role]=history[role].filter(item=>item.transferId!==payload.transferId);completed=completed.filter(item=>item.transferId!==payload.transferId);return{ok:true};}
    if(action==='account-incoming')return{invitations:[]};if(action==='account-devices')return{devices:[]};return{ok:true};
  },onAppearance(){}};
  const context={document,window:{addEventListener:(type,fn)=>events.set(type,fn)},MouseFlashNative:N,MouseFlashCrypto:{},MouseHomeShare:require('./mouse/flash/home-share.js'),MouseFlashTransfer:{constants:{BLOCK_BYTES:1048576}},TextEncoder,Date,Intl,performance:clock,setTimeout:()=>1,clearTimeout(){}};
  // Fixture-only access to the real renderer class; the shipped renderer has no test entry point.
  const inspectable=source.replace('  controls();\n  (async()=>{','  globalThis.makeFixtureSession=role=>(session=new FlashSession(role));\n  controls();\n  (async()=>{');
  assert.notEqual(inspectable,source);
  vm.runInNewContext(inspectable,context);await settled();return{document,calls,$:id=>document.getElementById(id),click:async id=>{document.getElementById(id).click();await settled();},selected,session:context.makeFixtureSession};
}
test('three Flash actions open their own panels without connecting or starting capture',async()=>{
  const f=await fixture();
  assert.deepEqual(['send','receive','home'].map(mode=>f.$(mode+'-mode').textContent),['Отправить','Принять','Показать']);
  for(const mode of ['receive','home','send']){
    assert.equal(f.$(mode+'-mode').disabled,false);await f.click(mode+'-mode');
    for(const kind of ['send','receive','home']){
      assert.equal(f.$(kind+'-panel').hidden,kind!==mode);
      assert.equal(f.$(kind+'-mode').getAttribute('aria-pressed'),String(kind===mode));
    }
  }
  assert.equal(f.$('home-start').disabled,true);
  assert.equal(f.calls.some(call=>['signal','home-share-ready','home-share-start','home-share-frame'].includes(call.action)),false);
  const unsupported=await fixture({homeShare:null});assert.equal(unsupported.$('home-mode').disabled,true);
  assert.equal(unsupported.$('receive-mode').disabled,false);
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
  const home=f.session('join');home.purpose='mouse-home-share-v1';assert.equal(home.pollDelay(true),1000);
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
