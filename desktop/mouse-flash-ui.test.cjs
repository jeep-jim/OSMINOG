'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const createDOM=require('./testfixtures/mouse-account-dom.cjs');
const source=fs.readFileSync(path.join(__dirname,'mouse/flash/flash.js'),'utf8'),html=fs.readFileSync(path.join(__dirname,'mouse/flash/index.html'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function settled(){for(let i=0;i<4;i++)await tick();}
async function fixture({account=null,contacts=[],history={send:[],receive:[]},completed=[],nativeTransferLifecycle=false,releaseGate=null,homeShare={version:1,capture:true}}={}){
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
    if(action==='config')return{device:{deviceId:'a'.repeat(32),name:'Synthetic desktop',publicKey:'cHVibGlj'},broker:'https://mouse.black',stunServers:[],freeLimitBytes:100000000000,blockBytes:1048576,panel:true,theme:'light',account,nativeTransferLifecycle,homeShare};
    if(action==='list-resumable')return history;if(action==='list-completed')return completed;if(action==='list-contacts')return contacts;
    if(action==='choose-source'||action==='choose-folder')return selected;
    if(action==='transfer-session-closed'){if(releaseGate)await releaseGate;return{ok:true};}
    if(action==='remove-contact'){contacts=contacts.filter(item=>item.accountId!==payload.accountId);return{ok:true};}
    if(action==='forget-transfer'){for(const role of ['send','receive'])history[role]=history[role].filter(item=>item.transferId!==payload.transferId);completed=completed.filter(item=>item.transferId!==payload.transferId);return{ok:true};}
    if(action==='account-incoming')return{invitations:[]};if(action==='account-devices')return{devices:[]};return{ok:true};
  },onAppearance(){}};
  const context={document,window:{addEventListener:(type,fn)=>events.set(type,fn)},MouseFlashNative:N,MouseFlashCrypto:{},MouseHomeShare:require('./mouse/flash/home-share.js'),MouseFlashTransfer:{constants:{BLOCK_BYTES:1048576}},TextEncoder,Date,Intl,performance,setTimeout:()=>1,clearTimeout(){}};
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
