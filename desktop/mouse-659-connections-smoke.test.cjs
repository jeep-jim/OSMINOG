'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {restorePortFullscreen,observeMainGeometry,labelConnectionInput}=require('./mouse-659-connections-smoke.cjs');

test('main input remains main before and after peer disposal without changing its trusted evidence',()=>{
 const services={portService:{window:{id:2}},flashService:{window:{id:3}},peer:{window:{id:4}}};
 for(const peer of [services.peer,null,undefined]){
  services.peer=peer;
  for(const service of [null,undefined]){
   const row={selector:'#downloads-button',source:'CGEvent',pid:42,webContentsId:1,posted:true,point:{x:800,y:650},events:[{type:'click',trusted:true,matches:true,selector:'#downloads-button'}]};
   const evidence=structuredClone(row),events=row.events,point=row.point;
   assert.equal(labelConnectionInput(row,service,services),row);assert.equal(row.surface,'main');
   const {surface,...unchanged}=row;assert.deepEqual(unchanged,evidence);assert.equal(row.events,events);assert.equal(row.point,point);
  }
 }
});

test('live Port, Files and peer inputs retain their actual owned service identity',()=>{
 const portService={window:{id:2}},flashService={window:{id:3}},peer={window:{id:4}},services={portService,flashService,peer};
 for(const [service,surface]of [[portService,'port'],[flashService,'files'],[peer,'peer']]){
  const row={selector:'#confirm-code',source:'CGEvent',posted:true,events:[{type:'click',trusted:true,matches:true}]},before=structuredClone(row);
  assert.equal(labelConnectionInput(row,service,services),row);assert.deepEqual(row,{...before,surface});
 }
 const row={selector:'#confirm-code',source:'CGEvent',posted:false,events:[]},before=structuredClone(row);
 assert.throws(()=>labelConnectionInput(row,{window:peer.window},services),/known owned surface/);assert.deepEqual(row,before);
});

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

function observedWindow(){
 const window=new EventEmitter(),bounds={x:0,y:30,width:1024,height:678},calls=[],normal={...bounds},result={native:'same return'};
 Object.assign(window,{id:11,webContents:{id:12},isDestroyed:()=>false,getBounds:()=>({...bounds}),getContentBounds:()=>({...bounds}),isFullScreen:()=>false,isMaximized:()=>false,isVisible:()=>true,isFocused:()=>true,getNormalBounds:()=>({...normal}),
  setBounds(...args){assert.equal(this,window);calls.push(args);if(args[0].fail)throw args[0].fail;Object.assign(bounds,args[0]);window.emit('resize');return result;}});
 const display={id:3,bounds:{x:0,y:0,width:1024,height:768},workArea:{x:0,y:30,width:1024,height:678},scaleFactor:1},screen={getDisplayMatching:()=>display};
 return{window,bounds,calls,result,display,screen};
}

test('geometry observation records the actual order without issuing a resize or changing its arguments/result',()=>{
 const f=observedWindow(),descriptor=Object.getOwnPropertyDescriptor(f.window,'setBounds'),record={};let phase='initial';
 const observation=observeMainGeometry({...f,record,stage:()=>phase,now:()=>42});
 assert.equal(observation.initial.fitsWorkArea,true);assert.deepEqual(f.calls,[]);phase='port-restored';
 const bounds={x:-416,y:-192,width:1440,height:960},token={unchanged:true};
 assert.equal(f.window.setBounds(bounds,true,token),f.result);assert.equal(f.calls.length,1);assert.equal(f.calls[0][0],bounds);assert.equal(f.calls[0][2],token);
 assert.deepEqual(record.entries.map(row=>row.event),['before-fixture-bounds','call:setBounds','native:resize','return:setBounds']);
 assert.equal(record.entries[1].window.bounds.width,1024);assert.equal(record.entries[2].window.bounds.width,1440);assert.equal(record.entries[2].fitsWorkArea,false);
 assert.equal(record.entries[2].stage,'port-restored');assert.deepEqual(record.entries[2].display,f.display);assert.ok(record.entries[1].caller.length>0);
 observation.stop();assert.equal(record.stopped,true);assert.deepEqual(Object.getOwnPropertyDescriptor(f.window,'setBounds'),descriptor);
 assert.equal(f.window.listenerCount('resize'),0);const count=record.entries.length;observation.stop();f.window.emit('resize');assert.equal(record.entries.length,count);assert.equal(f.calls.length,1);
});

test('passive geometry observation preserves native exceptions and records native-only changes',()=>{
 const f=observedWindow(),record={},observation=observeMainGeometry({...f,record});
 const error=new Error('native rejected bounds');assert.throws(()=>f.window.setBounds({fail:error}),value=>value===error);
 assert.equal(f.calls.length,1);assert.deepEqual(record.entries.at(-1).error,'Error');
 Object.assign(f.bounds,{width:1440,height:960});f.window.emit('resize');
 assert.equal(record.entries.at(-1).event,'native:resize');assert.equal(record.entries.at(-1).fitsWorkArea,false);assert.equal(f.calls.length,1);
 observation.stop();
});

test('geometry logging never evaluates a bounds accessor in addition to the original native call',()=>{
 const f=observedWindow(),record={},observation=observeMainGeometry({...f,record});let reads=0;
 const bounds={get x(){reads++;return 14;},width:1000};assert.equal(f.window.setBounds(bounds),f.result);
 assert.equal(reads,1);assert.equal(f.calls[0][0],bounds);assert.deepEqual(record.entries.find(row=>row.event==='call:setBounds').bounds,{width:1000});
 observation.stop();
});

test('geometry diagnostics keep a bounded first ledger and latest observation, then remove only their own hooks',()=>{
 const f=observedWindow(),record={},existing=()=>{};f.window.on('focus',existing);
 const original=f.window.setBounds,observation=observeMainGeometry({...f,record});
 for(let i=0;i<300;i++){f.bounds.x=i;f.window.emit('move');}
 assert.equal(record.entries.length,256);assert.equal(record.dropped,45);assert.equal(record.lastEntry.window.bounds.x,299);assert.deepEqual(f.calls,[]);
 observation.stop();assert.equal(record.stopped,true);assert.deepEqual(f.window.listeners('focus'),[existing]);assert.equal(f.window.listenerCount('move'),0);assert.equal(f.window.setBounds,original);
});
