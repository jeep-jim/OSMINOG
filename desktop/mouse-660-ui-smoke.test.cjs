'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {nativeGridReady,waitForNativeGrid}=require('./mouse-660-ui-smoke.cjs').fixtures;

function grid(){
 const expected={desktopId:'owned-room',tree:{axis:'x',ratio:.5,a:{id:'p1'},b:{id:'p2'}},slots:{p1:'owned-a',p2:'owned-b'},active:'p1'};
 const dom={layout:structuredClone(expected),classic:'',mode:'grid',pages:[
  {id:'owned-a',bounds:{x:0,y:74,width:509,height:570}},
  {id:'owned-b',bounds:{x:515,y:74,width:509,height:570}},
 ]};
 const before={ui:{...structuredClone(expected),classic:'',theme:'dark'},pages:dom.pages.map(({id,bounds})=>({
  id,bounds:{...bounds},cachedBounds:{...bounds},visible:true,parentBounds:null,parentVisible:true,attached:true,
  page:{width:bounds.width,height:bounds.height},
 }))};
 return{expected,dom,before};
}

test('cleared classic flag does not accept the old native single page or a pending page viewport resize',()=>{
 const value=grid();assert.equal(nativeGridReady(value.expected,value.dom,value.before),true);
 const single=structuredClone(value.before);single.pages=single.pages.slice(0,1);
 single.pages[0].bounds.width=1024;single.pages[0].cachedBounds.width=1024;single.pages[0].page.width=1024;
 assert.equal(single.ui.classic,'');assert.equal(value.dom.classic,'');
 assert.equal(nativeGridReady(value.expected,value.dom,single),false);
 const resizing=structuredClone(value.before);resizing.pages[0].page.width=1024;
 assert.equal(nativeGridReady(value.expected,value.dom,resizing),false);
});

test('native grid readiness requires the saved room layout and exact attached visible page geometry, including clip parents',()=>{
 const value=grid(),clipped=structuredClone(value.before);
 for(const page of clipped.pages){page.parentBounds={...page.bounds};page.bounds.x=0;page.bounds.y=0;}
 assert.equal(nativeGridReady(value.expected,value.dom,clipped),true);
 const mutations=[
  v=>v.dom.classic='owned-a',v=>v.before.ui.classic='owned-a',v=>v.dom.mode='classic',
  v=>v.dom.layout.desktopId='other-room',v=>v.before.ui.desktopId='other-room',
  v=>v.dom.layout.tree.ratio=.6,v=>v.before.ui.slots.p2='different-page',
  v=>v.before.pages[1].id='owned-a',v=>v.dom.pages[1].id='owned-a',
  v=>v.before.pages[1].visible=false,v=>v.before.pages[1].parentVisible=false,v=>v.before.pages[1].attached=false,
  v=>v.before.pages[1].cachedBounds.x=0,v=>v.before.pages[1].bounds.x=0,
  v=>v.before.pages[1].parentBounds={...v.before.pages[1].bounds,height:400},
 ];
 for(const [index,mutate]of mutations.entries()){
  const changed=structuredClone(value);mutate(changed);
  assert.equal(nativeGridReady(changed.expected,changed.dom,changed.before),false,'refused unsettled or foreign grid '+index);
 }
});

test('updater waits within the existing bounded gate until all intended native grid pages arrive and times out if they never arrive',async()=>{
 const value=grid(),stale=structuredClone(value.before);stale.pages=stale.pages.slice(0,1);
 let reads=0;
 const result=await waitForNativeGrid({expected:value.expected,read:async()=>({dom:value.dom,before:++reads<3?stale:value.before}),
  until:async(check,label,limit)=>{
   assert.equal(label,'restored native grid before updater snapshot');assert.equal(limit,15000);
   assert.equal(await check(),null);assert.equal(await check(),null);assert.equal(await check(),null);return check();
  }});
 assert.equal(reads,4);assert.equal(result,value.before);assert.ok(result.pages.length>=2);
 await assert.rejects(waitForNativeGrid({expected:value.expected,read:async()=>({dom:value.dom,before:stale}),
  until:async(check,label,limit)=>{assert.equal(limit,15000);for(let attempt=0;attempt<3;attempt++)assert.equal(await check(),null);throw Error('Desktop native fixture timeout: '+label);}}),/fixture timeout: restored native grid/);
});

test('updater baseline needs two identical qualified snapshots and resets stability after an unready native sample',async()=>{
 const value=grid(),first=structuredClone(value.before),settled=structuredClone(value.before),unready=structuredClone(value.before);
 first.pages[0].page.scrollY=160;settled.pages[0].page.scrollY=218;unready.pages=unready.pages.slice(0,1);
 for(const sequence of [[first,settled,settled],[settled,unready,settled,settled]]){
  let index=0;
  const result=await waitForNativeGrid({expected:value.expected,read:async()=>({dom:value.dom,before:sequence[index++]}),
   until:async(check,label,limit)=>{assert.equal(limit,15000);for(let attempt=0;attempt<sequence.length-1;attempt++)assert.equal(await check(),null);return check();}});
  assert.equal(index,sequence.length);assert.equal(result,settled);
 }
});
