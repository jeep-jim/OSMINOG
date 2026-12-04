'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const H=require('./mouse/flash/home-share.js');
const {HomeShareCapture}=require('./mouse-home-share.cjs');
const JPEG=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAACAAIDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAABAb/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxEAPwCcAIr3/9k=','base64');
const frame=bytes=>({ready:true,width:2,height:2,images:[{x:0,y:0,width:2,height:2,data:(bytes||JPEG).toString('base64url')}]});
const auth={peerDeviceId:'a'.repeat(32),transcriptHash:'b'.repeat(64),sessionHash:'c'.repeat(64)};
const tick=()=>new Promise(setImmediate),settled=async()=>{for(let i=0;i<12;i++)await tick();};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
class Channel extends EventEmitter{
 constructor(){super();Object.assign(this,{ordered:true,maxRetransmits:null,maxPacketLifeTime:null,readyState:'open',bufferedAmount:0,sent:[]});}
 addEventListener(type,fn){this.on(type,fn);}removeEventListener(type,fn){this.off(type,fn);}
 send(value){assert.equal(this.readyState,'open');const data=typeof value==='string'?value:new Uint8Array(value).slice().buffer;this.sent.push(data);queueMicrotask(()=>this.peer.emit('message',{data}));}
}
async function pair(t,{leftNative,rightNative}={}){
 const a=new Channel(),b=new Channel();a.peer=b;b.peer=a;
 const events=[[],[]],calls=[[],[]],natives=[leftNative,rightNative];
 const engines=[a,b].map((channel,index)=>new H.Share({channel,...auth,callNative:async(action,payload)=>{calls[index].push({action,payload});if(natives[index])return natives[index](action,payload);if(action==='home-share-start')return{grantId:'d'.repeat(32)};if(action==='home-share-frame')return frame();return{ok:true};},onEvent:event=>events[index].push(event)}));
 t.after(async()=>{await Promise.all(engines.map(engine=>engine.pause('Test complete',false)));});
 return{a,b,engines,events,calls,accept:async()=>{await Promise.all(engines.map(engine=>engine.accept()));await settled();}};
}
test('Home purpose and fixed limits are hashed canonically and bound to the verified Flash transcript',async()=>{
 const descriptor=H.descriptor('1'.repeat(32)),copy=Object.fromEntries(Object.entries(descriptor).reverse());
 assert.equal(await H.hashDescriptor(descriptor),await H.hashDescriptor(copy));
 assert.notEqual(await H.hashDescriptor(descriptor),await H.hashDescriptor(H.descriptor('2'.repeat(32))));
 assert.equal(await H.sessionHash(auth.transcriptHash),require('node:crypto').createHash('sha256').update('MouseHomeShare:v1:'+auth.transcriptHash).digest('hex'));
 for(const change of [{purpose:'files'},{fps:30},{maxBytes:999999999},{input:true},{nonce:'x'}])assert.throws(()=>H.validateDescriptor({...descriptor,...change}));
 assert.throws(()=>H.sessionHash('not-a-transcript'));
});
test('mutual acceptance alone sends no image; each owner independently enables and stops genuine frame bytes',async t=>{
 const f=await pair(t);await f.engines[0].accept();await settled();
 await assert.rejects(f.engines[0].startSharing(),/Оба участника/);
 assert.equal(f.calls.flat().some(call=>call.action==='home-share-frame'),false);
 await f.engines[1].accept();await settled();
 assert.deepEqual(f.engines.map(engine=>engine.phase),['home-ready','home-ready']);
 assert.equal(f.calls.flat().some(call=>call.action==='home-share-frame'),false);
 await f.engines[0].startSharing();await settled();
 assert.equal(f.calls[1].some(call=>call.action==='home-share-frame'),false);
 const received=f.events[1].find(event=>event.type==='remote-frame');assert.ok(received);
 assert.deepEqual(Buffer.from(received.frame.images[0].data),JPEG);
 await f.engines[1].startSharing();await settled();assert.ok(f.events[0].some(event=>event.type==='remote-frame'));
 await f.engines[0].stopSharing();await settled();
 assert.equal(f.engines[0].localSharing,false);assert.equal(f.engines[1].localSharing,true);
 assert.equal(f.engines[1].remoteSharing,false);assert.ok(f.events[1].some(event=>event.type==='remote-paused'));
});
test('large JPEGs cross a reliable channel in bounded 16KiB chunks and reassemble without modification',async t=>{
 const comment=Buffer.alloc(50004,77);comment[0]=255;comment[1]=254;comment.writeUInt16BE(50002,2);
 const jpeg=Buffer.concat([JPEG.subarray(0,2),comment,JPEG.subarray(2)]);
 const f=await pair(t,{leftNative:async action=>action==='home-share-start'?{grantId:'d'.repeat(32)}:action==='home-share-frame'?frame(jpeg):{ok:true}});
 await f.accept();await f.engines[0].startSharing();await settled();
 const chunks=f.a.sent.filter(value=>typeof value!=='string');assert.ok(chunks.length>1);assert.ok(chunks.every(value=>value.byteLength<=16384));
 assert.deepEqual(Buffer.from(f.events[1].find(event=>event.type==='remote-frame').frame.images[0].data),jpeg);
});
test('stopping while native permission is pending cannot re-enable capture after the late permission reply',async t=>{
 const permission=deferred(),f=await pair(t,{leftNative:async action=>action==='home-share-start'?permission.promise:action==='home-share-frame'?frame():{ok:true}});await f.accept();
 const starting=f.engines[0].startSharing();await tick();await f.engines[0].stopSharing();permission.resolve({grantId:'d'.repeat(32)});
 await assert.rejects(starting,/остановлен/);await settled();
 assert.equal(f.engines[0].localSharing,false);assert.equal(f.calls[0].some(call=>call.action==='home-share-frame'),false);
});
test('a late native capture is discarded after owner stop and never becomes a peer frame',async t=>{
 const capture=deferred(),f=await pair(t,{leftNative:async action=>action==='home-share-start'?{grantId:'d'.repeat(32)}:action==='home-share-frame'?capture.promise:{ok:true}});
 await f.accept();await f.engines[0].startSharing();await tick();await f.engines[0].stopSharing();capture.resolve(frame());await settled();
 assert.equal(f.events[1].some(event=>event.type==='remote-frame'),false);assert.equal(f.a.sent.some(value=>typeof value!=='string'),false);
});
test('frames before consent, remote controls and oversized messages close the Home session',async t=>{
 for(const attack of ['before-consent','control','oversize']){
  const f=await pair(t);if(attack!=='before-consent')await f.accept();
  if(attack==='oversize')f.a.send(new Uint8Array(16385));
  else f.a.send(JSON.stringify({v:1,type:attack==='control'?'home-input':'home-state',session:auth.sessionHash,...(attack==='control'?{key:'open-hidden-room'}:{active:true})}));
  await settled();assert.equal(f.engines[1].stopped,true);assert.equal(f.events[1].some(event=>event.type==='remote-frame'),false);
  assert.ok(f.calls[1].some(call=>call.action==='home-share-end'));
 }
});
test('peer cannot replay frames, exceed the 2fps burst budget, or flood state controls',async t=>{
 for(const attack of ['replay','frames','controls']){
  const f=await pair(t);await f.accept();f.engines[0].control('home-state',{active:true});
  const value=H.nativeFrame(frame());
  if(attack==='controls')for(let i=0;i<25;i++)f.engines[0].control('home-state',{active:true});
  else{
   await f.engines[0].sendFrame(value,f.engines[0].generation);await settled();
   if(attack==='replay')f.a.send(f.a.sent.find(text=>typeof text==='string'&&JSON.parse(text).type==='home-frame'));
   else for(let i=0;i<3;i++)await f.engines[0].sendFrame(value,f.engines[0].generation);
  }
  await settled();assert.equal(f.engines[1].stopped,true,attack);
 }
});
test('JPEG headers, layout, frame totals and channel reliability are validated before display',()=>{
 assert.deepEqual(H.jpegDimensions(JPEG),{width:2,height:2});
 const bad=Buffer.from(JPEG),sof=bad.indexOf(Buffer.from([255,192]));bad.writeUInt16BE(10000,sof+7);
 assert.throws(()=>H.nativeFrame(frame(bad)));assert.throws(()=>H.nativeFrame({...frame(),width:641}));
 assert.throws(()=>H.nativeFrame({...frame(),images:[{...frame().images[0],x:2}]}));
 assert.throws(()=>H.nativeFrame({...frame(),images:new Array(13).fill(frame().images[0])}));
 assert.throws(()=>H.nativeFrame({...frame(),images:[{...frame().images[0],data:'a'.repeat(174764)}]}));
 assert.throws(()=>new H.Share({channel:{ordered:false,send(){}},callNative(){},...auth}));
});

function captureFixture(){
 const calls=[],states=[];let allowed=true,focused=true,scope='guest-A',held=false,capture=null,ownedViewerFocused=false;
 const image={isEmpty:()=>false,resize:options=>({toJPEG:quality=>{calls.push({quality,options});return JPEG;}})};
 const pane=(id,extra={})=>{const wc={isDestroyed:()=>false,getURL:()=>id==='internal'?'mouse://start':'https://'+id+'.invalid/',capturePage:async crop=>{calls.push({id,crop});return capture?capture():image;}};
  return{id,project:'main',visible:true,navigationEpoch:1,bounds:{x:10,y:20,width:100,height:120},captureGeometry:{clip:{x:20,y:30,width:80,height:100}},view:{getVisible:()=>true,webContents:wc},...extra};};
 const active=pane('active'),hidden=pane('hidden',{visible:false}),internal=pane('internal'),privatePane=pane('private',{project:'private'}),otherDesk=pane('other-desk');
 const browser={tabs:new Map([active,hidden,internal,privatePane,otherDesk].map(p=>[p.id,p])),providers:new Map(),project:'main',mouseDesktops:{bank:{active:'deskA',members:{active:'deskA',hidden:'deskA',internal:'deskA',private:'deskA','other-desk':'deskB'}}},get mouseSurfaceHold(){return held;}};
 const window={isDestroyed:()=>false,isVisible:()=>true,isMinimized:()=>false,isFocused:()=>focused,getContentSize:()=>[800,600],show(){},focus(){focused=true;}};
 const source=new HomeShareCapture({context:()=>({allowed,browser,window,scope,ownedViewerFocused}),onState:state=>states.push(state)});
 return{source,active,browser,calls,states,setAllowed:value=>allowed=value,setFocused:value=>focused=value,setOwnedViewerFocused:value=>ownedViewerFocused=value,setHeld:value=>held=value,setScope:value=>scope=value,setCapture:value=>capture=value};
}
test('desktop capture selects only actual visible ordinary panes in the current project and desktop',async()=>{
 const f=captureFixture(),permission=f.source.start(),result=await f.source.frame(permission.grantId);
 assert.equal(result.ready,true);assert.equal(result.images.length,1);
 assert.deepEqual(f.calls.filter(call=>call.id).map(call=>call.id),['active']);
 assert.deepEqual(f.calls[0].crop,{x:10,y:10,width:80,height:100});
 assert.ok(result.width<=640&&result.height<=960);assert.equal(f.states.at(-1).active,true);
});
test('desktop capture pauses on hidden workspace, modal/private boundary or missing focus and revokes changed profiles',async()=>{
 for(const gate of ['allowed','focus','hold','private']){
  const f=captureFixture(),permission=f.source.start();
  if(gate==='allowed')f.setAllowed(false);if(gate==='focus')f.setFocused(false);if(gate==='hold')f.setHeld(true);if(gate==='private')f.browser.privateMode=true;
  assert.equal((await f.source.frame(permission.grantId)).ready,false);assert.equal(f.calls.length,0,gate);
 }
 const f=captureFixture(),permission=f.source.start();f.setScope('account-B');assert.deepEqual(await f.source.frame(permission.grantId),{ready:false,stopped:true});assert.equal(f.source.state().active,false);
});
test('desktop navigation, owner stop and profile change during capture discard stale pixels',async()=>{
 for(const change of ['navigation','stop','profile']){
  const f=captureFixture(),wait=deferred(),permission=f.source.start();f.setCapture(()=>wait.promise);
  const pending=f.source.frame(permission.grantId);await tick();
  if(change==='navigation')f.active.navigationEpoch++;if(change==='stop')f.source.stop();if(change==='profile')f.setScope('account-B');
  wait.resolve({isEmpty:()=>false,resize:()=>({toJPEG:()=>JPEG})});assert.equal((await pending).ready,false,change);
 }
});
test('desktop capture never accepts peer-supplied pane selectors or out-of-window source geometry',async()=>{
 const f=captureFixture(),permission=f.source.start();assert.deepEqual(await f.source.frame('e'.repeat(32)),{ready:false,stopped:true});
 f.active.captureGeometry.clip={x:0,y:0,width:30000,height:30000};assert.equal((await f.source.frame(permission.grantId)).ready,false);assert.equal(f.calls.length,0);
});

test('a native-owned Port viewer may keep the approved Home foreground, while every privacy gate still wins',async()=>{
 const f=captureFixture(),permission=f.source.start();f.setFocused(false);assert.equal((await f.source.frame(permission.grantId)).ready,false);f.setOwnedViewerFocused(true);assert.equal((await f.source.frame(permission.grantId)).ready,true);
 for(const guard of ['allowed','hold','private']){if(guard==='allowed')f.setAllowed(false);if(guard==='hold')f.setHeld(true);if(guard==='private')f.browser.privateMode=true;const count=f.calls.length;assert.equal((await f.source.frame(permission.grantId)).ready,false);assert.equal(f.calls.length,count);f.setAllowed(true);f.setHeld(false);f.browser.privateMode=false;}
 f.setOwnedViewerFocused(false);assert.equal((await f.source.frame(permission.grantId)).ready,false);f.source.stop();f.setOwnedViewerFocused(true);assert.equal((await f.source.frame(permission.grantId)).stopped,true);
});

test('negotiated native capture uses its exact larger ceiling and adapts actual encoded bytes to a bounded frame budget',async()=>{
 const {HOME_PERFORMANCE}=require('./mouse-home-share.cjs'),f=captureFixture(),encoded=[];
 f.active.bounds={x:0,y:0,width:800,height:600};f.active.captureGeometry.clip={...f.active.bounds};
 const sized=(width,height)=>({isEmpty:()=>false,resize:options=>sized(options.width,options.height),toJPEG:quality=>{encoded.push({width,height,quality});return Buffer.alloc(Math.ceil(width*height*.85),0x25);}});
 f.setCapture(()=>sized(800,600));const grant=f.source.start(HOME_PERFORMANCE);
 const large=await f.source.frame(grant.grantId);assert.equal(large.ready,true);assert.equal(large.width,800);assert.equal(large.height,600);assert.ok(Buffer.from(large.images[0].data,'base64url').length>131072);
 const small=await f.source.frame(grant.grantId,{budgetBytes:32768});assert.equal(small.ready,true);assert.ok(small.width<large.width);assert.ok(small.height<large.height);assert.ok(small.images.reduce((n,image)=>n+Buffer.from(image.data,'base64url').length,0)<=32768);
 const samples=f.source.diagnostics();assert.deepEqual(samples.profile,HOME_PERFORMANCE);assert.equal(samples.samples.length,2);assert.equal(samples.samples[1].budgetBytes,32768);assert.equal(samples.samples[1].ready,true);assert.ok(samples.samples.every(sample=>sample.encodePasses>=1&&sample.encodePasses<=3&&sample.totalMs>=sample.captureMs));
 assert.ok(encoded.every(image=>image.quality===60),'Fast mode keeps one JPEG quality and changes measured geometry, without four quality encodes');
 samples.profile.maxBytes=1;samples.samples[0].ready=false;assert.equal(f.source.diagnostics().profile.maxBytes,786432);assert.equal(f.source.diagnostics().samples[0].ready,true);
 const before=f.calls.length;for(const budget of [0,32767,786433,NaN,32768.5,'32768'])await assert.rejects(f.source.frame(grant.grantId,{budgetBytes:budget}),/budget/);assert.equal(f.calls.length,before);
 const fresh=f.source.start(HOME_PERFORMANCE),firstSmall=await f.source.frame(fresh.grantId,{budgetBytes:32768});assert.equal(firstSmall.ready,true);assert.ok(f.source.diagnostics().samples[0].encodePasses>=2,'A first oversized JPEG is actually rescaled within the bounded encode loop');assert.ok(firstSmall.images.reduce((n,image)=>n+Buffer.from(image.data,'base64url').length,0)<=32768);
 f.source.stop();assert.equal((await f.source.frame(fresh.grantId,{budgetBytes:32768})).stopped,true);
});

test('native capture rejects altered negotiation and preserves the active grant; legacy cannot request a faster budget',async()=>{
 const {HOME_PERFORMANCE}=require('./mouse-home-share.cjs'),f=captureFixture(),legacy=f.source.start();
 for(const profile of [{...HOME_PERFORMANCE,fps:11},{...HOME_PERFORMANCE,maxWidth:1921},{...HOME_PERFORMANCE,extra:true},{v:1},[]])assert.throws(()=>f.source.start(profile),/profile/);
 assert.equal(f.source.state().active,true);await assert.rejects(f.source.frame(legacy.grantId,{budgetBytes:32768}),/budget/);assert.equal((await f.source.frame(legacy.grantId)).ready,true);
});

test('larger native capture keeps the aggregate decoded-image bound and drops late private pixels',async()=>{
 const {HOME_PERFORMANCE}=require('./mouse-home-share.cjs'),f=captureFixture();
 f.active.bounds={x:0,y:0,width:800,height:600};f.active.captureGeometry.clip={...f.active.bounds};
 for(let index=0;index<11;index++){const id='overlap'+index;f.browser.tabs.set(id,{...f.active,id});f.browser.mouseDesktops.bank.members[id]='deskA';}
 const grant=f.source.start(HOME_PERFORMANCE);assert.equal((await f.source.frame(grant.grantId)).ready,false);assert.equal(f.calls.length,0,'Over-budget overlapping images are rejected before any capture');
 for(const id of [...f.browser.tabs.keys()])if(id.startsWith('overlap'))f.browser.tabs.delete(id);
 const wait=deferred();f.setCapture(()=>wait.promise);const pending=f.source.frame(grant.grantId,{budgetBytes:786432});await tick();f.browser.privateMode=true;
 wait.resolve({isEmpty:()=>false,resize(){throw Error('Private pixels must not be encoded');}});assert.equal((await pending).ready,false);assert.equal(f.source.diagnostics().samples.at(-1).encodePasses,0);
});
