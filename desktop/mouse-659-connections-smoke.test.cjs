'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {restorePortFullscreen}=require('./mouse-659-connections-smoke.cjs');

function fixture({remaining=20000,step=1000}={}){
 let time=1000,clicks=0,reads=0;
 const before={bounds:{x:0,y:30,width:1024,height:678},contentBounds:{x:0,y:62,width:1024,height:646},fullscreen:false,maximized:false,visible:true};
 const iconBefore={pressed:'false',path:'original-expand'},state={native:{...structuredClone(before),fullscreen:true},full:{pressed:'true',path:'actual-restore'},visibility:'hidden'};
 const window=new EventEmitter();Object.assign(window,{getBounds:()=>({...state.native.bounds}),getContentBounds:()=>({...state.native.contentBounds}),isFullScreen:()=>state.native.fullscreen,isMaximized:()=>state.native.maximized,isVisible:()=>state.native.visible});
 const record={},waits=[],options={window,before,iconBefore,record,deadline:time+remaining,now:()=>time,
  click:async()=>{clicks++;time+=250;state.native=structuredClone(before);},
  geometry:async()=>{reads++;return{full:{...state.full},viewport:{width:1024,height:646},visibility:state.visibility};},
  until:async(predicate,label,ms)=>{waits.push({label,ms});const end=time+ms;do{const value=await predicate();if(value)return value;time+=step;}while(time<end);throw Error('fixture timeout');}};
 return{options,state,window,before,iconBefore,record,waits,advance:ms=>time+=ms,now:()=>time,counts:()=>({clicks,reads})};
}

test('early restored native frame waits for actual leave and the original renderer icon',async()=>{
 const f=fixture({step:40});let polls=0;
 f.options.until=async(predicate,label,ms)=>{
  f.waits.push({label,ms});const end=f.now()+ms;
  do{
   const value=await predicate();polls++;if(value)return value;
   f.advance(40);
   if(polls===1)f.window.emit('leave-full-screen');
   if(polls===2)f.state.full={pressed:'false',path:'wrong-expand'};
   if(polls===3){f.state.full={...f.iconBefore};f.state.visibility='visible';}
  }while(f.now()<end);throw Error('fixture timeout');
 };
 const value=await restorePortFullscreen(f.options);
 assert.equal(polls,4);assert.deepEqual(f.counts(),{clicks:1,reads:4});assert.equal(f.waits[0].ms,14750);
 assert.deepEqual(f.record.samples.map(row=>row.eventObserved),[false,true,true,true]);
 assert.deepEqual(f.record.samples.map(row=>row.renderer.full.path),['actual-restore','actual-restore','wrong-expand','original-expand']);
 assert.ok(f.record.samples.every(row=>row.native.fullscreen===false));assert.equal(f.record.events.length,1);
 assert.ok(f.record.events[0].at>f.record.clickCompletedAt);assert.deepEqual(value.native,f.before);assert.deepEqual(value.renderer.full,f.iconBefore);
 assert.equal(f.record.listenerRemoved,true);assert.equal(f.window.listenerCount('leave-full-screen'),0);
});

test('matching frame and icon without a native leave event still fails within the original deadline',async()=>{
 const f=fixture();f.state.full={...f.iconBefore};
 await assert.rejects(restorePortFullscreen(f.options),/fixture timeout/);
 assert.equal(f.record.deadlineAt,f.record.startedAt+15000);assert.equal(f.waits[0].ms,14750);assert.equal(f.counts().clicks,1);
 assert.ok(f.record.samples.length>1&&f.record.samples.every(row=>!row.eventObserved));assert.equal(f.record.completedAt,undefined);
 assert.equal(f.record.listenerRemoved,true);assert.equal(f.window.listenerCount('leave-full-screen'),0);
});

test('native leave does not excuse a permanently wrong renderer icon or restored frame',async()=>{
 for(const fault of ['pressed','path','frame']){
  const f=fixture(),click=f.options.click;
  f.options.click=async()=>{await click();f.window.emit('leave-full-screen');};
  f.state.full={...f.iconBefore};
  if(fault==='pressed')f.state.full.pressed='true';
  if(fault==='path')f.state.full.path='wrong-expand';
  if(fault==='frame')f.options.click=async()=>{await click();f.state.native.bounds.x=17;f.window.emit('leave-full-screen');};
  await assert.rejects(restorePortFullscreen(f.options),/fixture timeout/,fault);
  assert.equal(f.record.events.length,1);assert.equal(f.record.completedAt,undefined);assert.equal(f.counts().clicks,1);
  assert.equal(f.record.listenerRemoved,true);assert.equal(f.window.listenerCount('leave-full-screen'),0);
 }
});

test('global deadline caps the same wait instead of granting another transition budget',async()=>{
 const f=fixture({remaining:3000});
 await assert.rejects(restorePortFullscreen(f.options),/fixture timeout/);
 assert.equal(f.record.deadlineAt,f.options.deadline);assert.equal(f.waits[0].ms,2750);assert.equal(f.counts().clicks,1);
 assert.equal(f.record.listenerRemoved,true);
});

test('a renderer read crossing the original deadline cannot turn into a pass',async()=>{
 const f=fixture({remaining:3000}),click=f.options.click,geometry=f.options.geometry;
 f.options.click=async()=>{await click();f.window.emit('leave-full-screen');};f.state.full={...f.iconBefore};
 f.options.geometry=async()=>{f.advance(3000);return geometry();};
 await assert.rejects(restorePortFullscreen(f.options),/original deadline/);
 assert.equal(f.record.completedAt,undefined);assert.equal(f.record.listenerRemoved,true);assert.equal(f.window.listenerCount('leave-full-screen'),0);
});

test('failed native input and failed renderer read both remove the passive listener',async()=>{
 for(const operation of ['click','geometry']){
  const f=fixture();f.options[operation]=async()=>{throw Error('actual '+operation+' failure');};
  await assert.rejects(restorePortFullscreen(f.options),new RegExp('actual '+operation+' failure'));
  assert.equal(f.record.completedAt,undefined);assert.equal(f.record.listenerRemoved,true);assert.equal(f.window.listenerCount('leave-full-screen'),0);
 }
});
