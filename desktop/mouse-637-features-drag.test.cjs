'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

// Exercise the actual packaged drag function and actual fixture deadline loop.
// The two isolated VM contexts model async native delivery and copied IPC replies;
// these unit fixtures do not claim real OS input or installed acceptance.
const source=fs.readFileSync(path.join(__dirname,'mouse-637-features-smoke.cjs'),'utf8');
const dragSource=source.slice(source.indexOf(' async function dragDivider('),source.indexOf(' async function witness(')).trim();
const helperSource=fs.readFileSync(path.join(__dirname,'mouse-631-smoke-helpers.cjs'),'utf8');
const untilStart=helperSource.indexOf(' async function until(');
const untilSource=helperSource.slice(untilStart,helperSource.indexOf('\n const frame=',untilStart)).trim();
assert.ok(dragSource.startsWith('async function dragDivider('));assert.ok(untilSource.startsWith('async function until('));
const plain=value=>value===undefined?value:JSON.parse(JSON.stringify(value));

function fixture(options={}){
 let now=0,pendingUp=null,focused=0,reads=0,disposals=0,waitCompleted=false;
 const deadline=230,listeners=new Map(),posts=[],snapshots=[],facts={nativeInputs:[]};
 const target={contains:()=>false,getBoundingClientRect:()=>({height:500})};
 const document={
  querySelector:selector=>{assert.match(selector,/^\.divider\[data-path=""\](?: > \.divider-hit)?$/);return target;},
  addEventListener(type,listener,capture){assert.equal(capture,true);if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(listener);},
  removeEventListener(type,listener,capture){assert.equal(capture,true);assert.equal(listeners.get(type)?.delete(listener),true);}
 };
 const renderer=vm.createContext({document,Date:{now:()=>now}});
 function emit(type,{trusted=true,matches=true}={}){
  for(const listener of listeners.get(type)||[])listener({type,isTrusted:trusted,target:matches?target:{}});
 }
 function advance(ms){
  now+=ms;
  if(pendingUp&&now>=pendingUp.at){const next=pendingUp;pendingUp=null;emit('pointerup',{trusted:next.trusted});}
 }
 const sleep=async ms=>advance(ms);
 const until=vm.runInNewContext('('+untilSource+')',{deadline,performance:{now:()=>now},sleep,name:'features637-write'});
 const runtime={pid:28438,platform:'darwin'};
 const nativeInput={testMouse(x,y,phase){
  posts.push({x,y,phase,at:now});
  if(phase===0)emit('pointerdown',{trusted:options.downTrusted!==false,matches:options.downMatches!==false});
  if(phase===1&&posts.filter(row=>row.phase===1).length===options.moveErrorAt)throw options.moveError;
  if(phase===2){
   if(options.releaseError)throw options.releaseError;
   if(options.releasePosted===false)return false;
   if(options.release!=='missing')pendingUp={at:now+80,trusted:options.release!=='untrusted'};
  }
  return true;
 }};
 const fixtureAPI={
  async js(script){
   if(script==='__mouse637Resize.events'){
    reads++;
    if(options.pollError&&reads===1)throw options.pollError;
    if(options.finalReadError&&waitCompleted)throw options.finalReadError;
    if(options.everyReadError)throw options.everyReadError;
   }
   const value=plain(vm.runInContext(script,renderer));
   if(script==='__mouse637Resize.events')snapshots.push({at:now,events:value});
   if(script.includes('globalThis.__mouse637Resize={')&&options.installError)throw options.installError;
   if(script.includes('delete globalThis.__mouse637Resize')){
    disposals++;
    if(options.cleanupError)throw options.cleanupError;
   }
   return value;
  },
  async frame(){advance(32);if(options.frameError)throw options.frameError;},
  async until(...args){assert.equal(args.length,2,'The original fixture wait and deadline are used without an override');const value=await until(...args);waitCompleted=true;return value;}
 };
 const drag=vm.runInNewContext('('+dragSource+')',{
  assert,fixture:fixtureAPI,focus:async()=>{focused++;},win:{getContentBounds:()=>({x:4,y:35})},
  nativeHitTarget:function nativeHitTarget(){return{ready:true,x:600,y:398};},nativeInput,sleep,facts,process:runtime
 });
 return{run:()=>drag(60,0),facts,posts,snapshots,renderer,advance,now:()=>now,deadline,
  focused:()=>focused,disposals:()=>disposals,listenerCount:()=>[...listeners.values()].reduce((sum,set)=>sum+set.size,0)};
}

function assertOriginalGesture(f){
 assert.deepEqual(f.posts.map(({x,y,phase})=>[x,y,phase]),[
  [604,433,0],[612,433,1],[619,433,1],[627,433,1],[634,433,1],
  [642,433,1],[649,433,1],[657,433,1],[664,433,1],[664,433,2]
 ]);
 assert.deepEqual(f.posts.filter(row=>row.phase===1).map(row=>row.at),[0,15,30,45,60,75,90,105]);
 assert.equal(f.posts.at(-1).at,120);assert.equal(f.focused(),1);
}
function assertDisposed(f){assert.equal(f.disposals(),1);assert.equal(f.listenerCount(),0);assert.equal(f.renderer.__mouse637Resize,undefined);}

test('divider retains its observer beyond two frames until the same native release arrives',async()=>{
 const f=fixture(),entry=await f.run();
 assertOriginalGesture(f);assertDisposed(f);
 assert.equal(f.facts.nativeInputs.length,1);assert.equal(entry,f.facts.nativeInputs[0]);
 assert.equal(f.snapshots[0].at,152);assert.deepEqual(f.snapshots[0].events.map(event=>event.type),['pointerdown'],'Two renderer frames completed before queued mouse-up');
 assert.deepEqual(plain(entry.events).map(event=>[event.type,event.trusted,event.matches]),[['pointerdown',true,true],['pointerup',true,true]]);
 assert.equal(entry.events[1].at,202);assert.ok(f.now()<f.deadline);
});

for(const release of ['missing','untrusted'])test('divider rejects '+release+' release within the unchanged fixture deadline and preserves failed raw events',async()=>{
 const f=fixture({release});
 await assert.rejects(f.run(),/Mouse631 features637-write timeout: 637 divider trusted pointer down and up/);
 assertOriginalGesture(f);assertDisposed(f);
 assert.ok(f.now()>=f.deadline&&f.now()<f.deadline+25,'The pre-existing fixture poll interval bounds timeout overshoot');
 const events=f.facts.nativeInputs[0].events;
 assert.equal(events[0].type,'pointerdown');assert.equal(events[0].trusted,true);
 if(release==='missing')assert.deepEqual(plain(events).map(event=>event.type),['pointerdown']);
 else assert.equal(events.find(event=>event.type==='pointerup').trusted,false);
});

test('trusted release cannot replace the original trusted matching pointerdown predicate',async()=>{
 for(const options of [{downTrusted:false},{downMatches:false}]){
  const f=fixture(options);await assert.rejects(f.run(),/Mouse631 features637-write timeout: 637 divider trusted pointer down and up/);
  assert.ok(f.now()>=f.deadline&&f.now()<f.deadline+25);
  assert.match(f.facts.nativeInputs[0].error.message,/timeout/);
  assertOriginalGesture(f);assertDisposed(f);
  assert.equal(f.facts.nativeInputs.length,1);assert.equal(f.facts.nativeInputs[0].events.length,2);
  assert.equal(f.facts.nativeInputs[0].events[1].trusted,true);
  assert.equal(f.facts.nativeInputs[0].events[0].trusted,options.downTrusted!==false);
  assert.equal(f.facts.nativeInputs[0].events[0].matches,options.downMatches!==false);
 }
});

test('native movement failure still posts one release and retains the original error and observed down',async()=>{
 const error=new Error('native movement failed'),f=fixture({moveErrorAt:4,moveError:error});
 await assert.rejects(f.run(),actual=>actual===error);assertDisposed(f);
 assert.deepEqual(f.posts.map(row=>row.phase),[0,1,1,1,1,2]);
 assert.deepEqual(plain(f.facts.nativeInputs[0].events).map(event=>event.type),['pointerdown']);
 f.advance(200);assert.equal(f.listenerCount(),0);assert.equal(f.facts.nativeInputs[0].events.length,1);
});

test('failed native release is not retried and its observer is still removed',async()=>{
 for(const options of [{releasePosted:false},{releaseError:new Error('native release failed')}]){
  const f=fixture(options);
  if(options.releaseError)await assert.rejects(f.run(),actual=>actual===options.releaseError);
  else await assert.rejects(f.run(),assert.AssertionError);
  assertOriginalGesture(f);assertDisposed(f);
  assert.equal(f.facts.nativeInputs[0].events[0].type,'pointerdown');
 }
});

test('probe setup or frame failure removes installed listeners without adding native input',async()=>{
 for(const name of ['installError','frameError']){
  const error=new Error(name),f=fixture({[name]:error});
  await assert.rejects(f.run(),actual=>actual===error);assertDisposed(f);
  if(name==='installError')assert.equal(f.posts.length,0);else assertOriginalGesture(f);
  assert.equal(f.facts.nativeInputs.length,1);
 }
});

test('poll read failure is fatal, preserves a final raw snapshot, and disposes the observer',async()=>{
 const error=new Error('readback failed'),f=fixture({pollError:error});
 await assert.rejects(f.run(),actual=>actual===error);assertOriginalGesture(f);assertDisposed(f);
 assert.deepEqual(plain(f.facts.nativeInputs[0].events).map(event=>event.type),['pointerdown']);
});

test('final read or cleanup failure cannot create success after a valid observed release',async()=>{
 for(const name of ['finalReadError','cleanupError']){
  const error=new Error(name),f=fixture({[name]:error});
  await assert.rejects(f.run(),actual=>actual===error);assertOriginalGesture(f);assertDisposed(f);
  const entry=f.facts.nativeInputs[0];assert.equal(entry.events.find(event=>event.type==='pointerup').trusted,true);
  assert.equal(entry[name==='finalReadError'?'readbackError':'cleanupError'],error.message);
 }
});

test('readback and cleanup errors do not mask an earlier native failure',async()=>{
 const native=new Error('native movement failed'),read=new Error('final read failed'),cleanup=new Error('observer cleanup failed');
 const f=fixture({moveErrorAt:1,moveError:native,everyReadError:read,cleanupError:cleanup});
 await assert.rejects(f.run(),actual=>actual===native);assertDisposed(f);
 assert.deepEqual(f.posts.map(row=>row.phase),[0,1,2]);
 assert.equal(f.facts.nativeInputs[0].readbackError,read.message);
 assert.equal(f.facts.nativeInputs[0].cleanupError,cleanup.message);
});
