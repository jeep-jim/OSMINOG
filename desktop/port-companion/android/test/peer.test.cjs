'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto').webcrypto;
const api=require('../app/src/main/assets/peer.js');
const ID='1'.repeat(32),OTHER='2'.repeat(32),HASH='a'.repeat(64);
function control(overrides={}){return{label:'mouse-port-data-v1',ordered:true,maxRetransmits:null,maxPacketLifeTime:null,readyState:'open',bufferedAmount:0,sent:[],send(v){this.sent.push(v);},close(){this.readyState='closed';},...overrides};}
function fixture(Flash={}){const posts=[],timers=new Set();const p=api.create({post:m=>posts.push(m),RTC:class{},Flash,crypto,setTimer:f=>{timers.add(f);return f;},clearTimer:f=>timers.delete(f),now:()=>100});p.start({epoch:1,peerDeviceId:ID});return{p,posts,timers};}
function timedFixture(RTC=class{}){
 const posts=[],timers=new Map();let clock=0,nextTimer=0;
 const p=api.create({post:m=>posts.push(m),RTC,Flash:{},crypto,now:()=>clock,
  setTimer:(fn,delay)=>{const key=++nextTimer;timers.set(key,{fn,at:clock+delay});return key;},clearTimer:key=>timers.delete(key)});
 p.start({epoch:1,peerDeviceId:ID});
 return{p,posts,timers,advance(ms){const end=clock+ms;let count=0;for(;;){const next=[...timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;assert.ok(++count<1000,'Unbounded timer work');clock=next[1].at;timers.delete(next[0]);next[1].fn();}clock=end;}};
}
const text=(kind,value='test',requestId=ID)=>({v:1,type:'text',kind,requestId,text:value});
const offer=overrides=>({v:1,type:'file-offer',transferId:ID,manifestHash:HASH,fileCount:1,directoryCount:0,totalBytes:10,...overrides});
test('text schema and UTF-8 size stay strict',()=>{assert.equal(api.safeText(text('selection','я'.repeat(32768))).text.length,32768);assert.throws(()=>api.safeText(text('selection','я'.repeat(32769))));assert.throws(()=>api.safeText({...text('selection'),path:'/tmp/a'}));assert.throws(()=>api.safeText(text('unknown')));assert.throws(()=>api.safeText({...text('selection'),requestId:'random'}));});
test('URLs forbid credentials and non-web schemes',()=>{assert.equal(api.safeText(text('url','https://example.com/path?q=a')).kind,'url');for(const v of ['file:///data/a','javascript:alert(1)','https://user:secret@example.com/','https://example.com/\n'])assert.throws(()=>api.safeText(text('url',v)));});
test('file offers enforce explicit bounded selection without peer paths',()=>{assert.equal(api.fileOffer(offer()).totalBytes,10);for(const v of [offer({fileCount:1001}),offer({directoryCount:1001}),offer({totalBytes:100000000001}),offer({fileCount:0}),{...offer(),path:'/sdcard/a'},offer({manifestHash:'x'})])assert.throws(()=>api.fileOffer(v));});
test('unreliable channels are rejected',()=>{assert.equal(api.reliable(control()),true);for(const c of [control({ordered:false}),control({maxRetransmits:3}),control({maxPacketLifeTime:10})])assert.equal(api.reliable(c),false);const f=fixture();assert.throws(()=>f.p._test.attachControl(control({ordered:false})));f.p.reset();});
test('native bridge block conversion round trips exactly within 1MiB',()=>{const bytes=crypto.getRandomValues(new Uint8Array(65536));assert.deepEqual(api.unbase64(api.base64(bytes)),bytes);assert.throws(()=>api.unbase64('AQ=='));assert.throws(()=>api.unbase64('AR'));assert.throws(()=>api.unbase64('a'.repeat(1398103)));});
test('clipboard stays off until explicit native consent',async()=>{const f=fixture();await f.p._test.receive(JSON.stringify(text('clipboard')));assert.equal(f.posts.length,0);f.p.settings({clipboard:true});await f.p._test.receive(JSON.stringify(text('clipboard','other',OTHER)));assert.equal(f.posts[0].name,'text');f.p.reset();});
test('duplicate text request cannot replay receiver side effect',async()=>{const f=fixture();await f.p._test.receive(JSON.stringify(text('selection')));await assert.rejects(f.p._test.receive(JSON.stringify(text('selection'))));assert.equal(f.posts.filter(x=>x.name==='text').length,1);f.p.reset();});
test('ping is answered only with matching ID; unsolicited pong is not RTT',async()=>{const f=fixture(),c=control();f.p._test.attachControl(c);await f.p._test.receive(JSON.stringify({v:1,type:'ping',id:ID}));assert.deepEqual(JSON.parse(c.sent[0]),{v:1,type:'pong',id:ID});await f.p._test.receive(JSON.stringify({v:1,type:'pong',id:OTHER}));assert.equal(f.posts.length,0);c.onopen();const ping=JSON.parse(c.sent[1]);await f.p._test.receive(JSON.stringify({v:1,type:'pong',id:ping.id}));assert.equal(f.posts.at(-1).name,'rtt');assert.equal(f.posts.at(-1).value.kind,'data-channel');f.p.reset();});
test('startup RTT recovers a missing first probe then measures at the normal cadence',async()=>{
 const f=timedFixture(),c=control();f.p._test.attachControl(c);c.onopen();
 assert.equal(c.sent.length,1);assert.equal(f.posts.filter(v=>v.name==='data-open').length,1);
 f.advance(999);assert.equal(c.sent.length,1);f.advance(1);assert.equal(c.sent.length,2);
 const retry=JSON.parse(c.sent[1]);assert.equal(retry.type,'ping');assert.notEqual(retry.id,JSON.parse(c.sent[0]).id);
 const staleStartup=[...f.timers.values()][0].fn;
 f.advance(17);await f.p._test.receive(JSON.stringify({v:1,type:'pong',id:retry.id}));
 assert.deepEqual(f.posts.filter(v=>v.name==='rtt').map(v=>v.value),[{milliseconds:17,kind:'data-channel'}]);
 const normalTimer=[...f.timers.values()][0];staleStartup();assert.equal(c.sent.length,2);assert.equal([...f.timers.values()][0],normalTimer);
 c.onopen();assert.equal(c.sent.length,2);assert.equal(f.posts.filter(v=>v.name==='data-open').length,1);
 assert.equal(f.timers.size,1);f.advance(4999);assert.equal(c.sent.length,2);f.advance(1);assert.equal(c.sent.length,3);
 const next=JSON.parse(c.sent[2]);f.advance(9);await f.p._test.receive(JSON.stringify({v:1,type:'pong',id:next.id}));
 assert.equal(f.posts.filter(v=>v.name==='rtt').at(-1).value.milliseconds,9);f.p.reset();assert.equal(f.timers.size,0);
});
test('RTT heartbeat bounds outstanding probes and ignores unsolicited duplicate and expired pong',async()=>{
 const f=timedFixture(),c=control();f.p._test.attachControl(c);c.onopen();
 await f.p._test.receive(JSON.stringify({v:1,type:'pong',id:OTHER}));assert.equal(f.posts.filter(v=>v.name==='rtt').length,0);
 f.advance(3000);assert.equal(c.sent.length,4);f.advance(11999);assert.equal(c.sent.length,4);
 f.advance(1);assert.equal(c.sent.length,5);
 const expired=JSON.parse(c.sent[0]),fresh=JSON.parse(c.sent[4]);
 await f.p._test.receive(JSON.stringify({v:1,type:'pong',id:expired.id}));assert.equal(f.posts.filter(v=>v.name==='rtt').length,0);
 f.advance(11);await f.p._test.receive(JSON.stringify({v:1,type:'pong',id:fresh.id}));assert.equal(f.posts.filter(v=>v.name==='rtt').length,1);
 const scheduled=[...f.timers.values()][0];await f.p._test.receive(JSON.stringify({v:1,type:'pong',id:fresh.id}));
 assert.equal(f.posts.filter(v=>v.name==='rtt').length,1);assert.equal([...f.timers.values()][0],scheduled);f.p.reset();
});
test('stale RTT timers and old control callbacks cannot affect a replacement or reset session',async()=>{
 const f=timedFixture(),old=control();f.p._test.attachControl(old);old.onopen();
 const staleTimer=[...f.timers.values()][0].fn,staleOpen=old.onopen,staleMessage=old.onmessage,staleClose=old.onclose;
 old.onmessage({data:new Uint8Array([1]).buffer});assert.equal(f.timers.size,0);assert.equal(old.readyState,'closed');
 const next=control();f.p._test.attachControl(next);next.onopen();const liveTimer=[...f.timers.values()][0],probe=JSON.parse(next.sent[0]);
 staleTimer();staleOpen();staleMessage({data:JSON.stringify({v:1,type:'pong',id:probe.id})});staleClose();await Promise.resolve();
 assert.equal(next.sent.length,1);assert.equal(next.readyState,'open');assert.equal(f.posts.filter(v=>v.name==='rtt').length,0);
 assert.equal(f.timers.size,1);assert.equal([...f.timers.values()][0],liveTimer);
 const nextMessage=next.onmessage;f.p.reset();assert.equal(f.timers.size,0);
 f.p.start({epoch:2,peerDeviceId:OTHER});const replacement=control();f.p._test.attachControl(replacement);replacement.onopen();
 const replacementTimer=[...f.timers.values()][0],replacementProbe=JSON.parse(replacement.sent[0]);
 liveTimer.fn();nextMessage({data:JSON.stringify({v:1,type:'pong',id:replacementProbe.id})});await Promise.resolve();
 assert.equal(replacement.sent.length,1);assert.equal(f.posts.filter(v=>v.name==='rtt').length,0);
 assert.equal([...f.timers.values()][0],replacementTimer);f.p.reset();replacementTimer.fn();assert.equal(f.timers.size,0);assert.equal(replacement.sent.length,1);
});
test('cancelled route deadline cannot close a replacement RTC within the same approved session',async()=>{
 const peers=[];class RTC{constructor(){this.closed=false;peers.push(this);}async setRemoteDescription(){}async createAnswer(){return{type:'answer',sdp:'answer'};}async setLocalDescription(value){this.localDescription=value;}close(){this.closed=true;}}
 const f=timedFixture(RTC);
 await f.p.signal({type:'rtc',session:ID,kind:'offer',sdp:'first'});
 assert.equal(peers.length,1);assert.equal(f.timers.size,1);const oldDeadline=[...f.timers.values()][0].fn;
 await f.p.signal({type:'rtc',session:ID,kind:'close'});assert.equal(peers[0].closed,true);assert.equal(f.timers.size,0);
 await f.p.signal({type:'rtc',session:OTHER,kind:'offer',sdp:'replacement'});
 assert.equal(peers.length,2);assert.equal(f.timers.size,1);const liveDeadline=[...f.timers.values()][0];
 oldDeadline();assert.equal(peers[1].closed,false);assert.equal(f.p._test.state().session,OTHER);
 assert.equal(f.timers.size,1);assert.equal([...f.timers.values()][0],liveDeadline);
 f.advance(19999);assert.equal(peers[1].closed,false);f.advance(1);assert.equal(peers[1].closed,true);
 assert.equal(f.p._test.state().session,null);assert.equal(f.timers.size,0);f.p.reset();
});
test('file binary channel cannot arrive before receiving user accepts',async()=>{const f=fixture();await f.p._test.receive(JSON.stringify(offer()));assert.equal(f.posts.at(-1).name,'file-offer');assert.throws(()=>f.p._test.attachFile(control({label:'mouse-port-file-v1:'+ID}),'join'));f.p.reset();});
test('invalid main-channel data closes RTC but preserves authenticated companion for explicit retry',async()=>{const f=fixture(),c=control();f.p._test.attachControl(c);c.onmessage({data:new Uint8Array([1,2]).buffer});assert.equal(f.p._test.state().closed,false);assert.equal(f.p._test.state().peerId,ID);assert.equal(c.readyState,'closed');assert.equal(f.posts.at(-1).name,'data-closed');const next=control();f.p._test.attachControl(next);assert.equal(next.readyState,'open');f.p.reset();});
test('native disconnect clears clipboard choice, offers and live channel',async()=>{const f=fixture(),c=control();f.p._test.attachControl(c);await f.p._test.receive(JSON.stringify(offer()));f.p.settings({clipboard:true});f.p.reset();assert.equal(c.readyState,'closed');assert.equal(f.p._test.state().hasOffer,false);f.p.start({epoch:2,peerDeviceId:OTHER});assert.equal(f.p._test.state().clipboard,false);assert.equal(f.p._test.state().peerId,OTHER);f.p.reset();});
test('invalid control fields cannot become Android native operations',async()=>{const f=fixture();for(const m of [{v:1,type:'exec',command:'id'},{v:2,type:'text',kind:'selection',requestId:ID,text:'x'},{v:1,type:'ping',id:ID,path:'/sdcard'}])await assert.rejects(f.p._test.receive(JSON.stringify(m)));assert.equal(f.posts.length,0);f.p.reset();});
test('matching file cancellation clears only that offer and preserves control',async()=>{const f=fixture(),c=control();f.p._test.attachControl(c);await f.p._test.receive(JSON.stringify(offer()));await f.p._test.receive(JSON.stringify({v:1,type:'file-cancel',transferId:OTHER}));assert.equal(f.p._test.state().hasOffer,true);await f.p._test.receive(JSON.stringify({v:1,type:'file-cancel',transferId:ID}));assert.equal(f.p._test.state().hasOffer,false);assert.equal(c.readyState,'open');await f.p._test.receive(JSON.stringify(text('selection')));assert.equal(f.posts.at(-1).name,'text');f.p.reset();});
test('late paused event from a cancelled Flash transfer cannot clear the new accepted offer',async()=>{const instances=[];class Transfer{constructor(options){this.options=options;instances.push(this);}pause(){return new Promise(resolve=>{this.release=async()=>{await this.options.onEvent({type:'paused',phase:'paused'});resolve();};});}}
 const f=fixture({Transfer}),c=control();f.p._test.attachControl(c);await f.p._test.receive(JSON.stringify(offer()));await f.p.command({action:'file-answer',payload:{transferId:ID,accepted:true}});f.p._test.attachFile(control({label:'mouse-port-file-v1:'+ID}),'join');
 await f.p._test.receive(JSON.stringify({v:1,type:'file-cancel',transferId:ID}));await f.p._test.receive(JSON.stringify(offer({transferId:OTHER})));await f.p.command({action:'file-answer',payload:{transferId:OTHER,accepted:true}});await instances[0].release();assert.equal(f.p._test.state().hasOffer,true);f.p._test.attachFile(control({label:'mouse-port-file-v1:'+OTHER}),'join');assert.equal(instances.length,2);f.p.reset();});
