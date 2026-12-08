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

const home=require('./mouse-662-home-smoke.cjs').fixtures,L=require('./mouse/layout.js');
function homeFixture(){
 const layout={id:'desk-5',tree:{axis:'y',ratio:.39,a:{id:'p2'},b:{id:'p3'}},slots:{p2:'a',p3:'b'},pins:{p2:'a'},order:['a','b','c']};
 const view={open:true,phase:'open',fits:true,viewport:{width:1024,height:678},tray:{x:0,y:0,width:700,height:300},grid:{display:'grid',columns:'100px 100px 100px 100px 100px 100px',rows:'75px 75px',bounds:{x:20,y:50,width:625,height:155}},chips:[{id:'c'}],chipsHidden:false,small:[{pane:'p2'},{pane:'p3'}],cells:Array.from({length:12},(_,i)=>({position:i,pane:['p2','p3'][i]||'',id:['a','b'][i]||'',empty:i>1,disabled:false,aria:'Window '+i,text:i>1?'':'Owned page',image:null,bounds:{x:20+i%6*105,y:50+Math.floor(i/6)*80,width:100,height:75}}))};
 return{layout,view};
}
test('Home timeout retains the actual failed readiness predicates and last sample before cleanup',async()=>{
 const {view}=homeFixture(),record={},failure=Error('Desktop native fixture timeout: Home capacity settled and cached pictures decoded');
 view.phase='opening';view.fits=false;view.grid.bounds.height=149;view.cells[0].image={complete:false,width:0,height:0,src:'data:image/jpeg;base64,owned'};
 await assert.rejects(home.waitForHome({read:async()=>view,record,until:async(check,label,limit)=>{
  assert.equal(label,'Home capacity settled and cached pictures decoded');assert.equal(limit,15000);
  assert.equal(await check(),null);throw failure;
 }}),error=>error===failure);
 assert.equal(record.diagnosticOnly,true);assert.equal(record.samples,1);assert.deepEqual(record.checks,{openPhase:false,fits:false,minimumHeight:false,decodedPictures:false,stable:false});assert.deepEqual(record.sample,view);
 view.cells.length=0;view.phase='closed';assert.equal(record.sample.cells.length,12);assert.equal(record.sample.phase,'opening');
});
test('Home readiness still requires two stable qualified samples after an undecoded picture',async()=>{
 const {view}=homeFixture(),record={};for(const cell of view.cells.filter(cell=>cell.id))cell.image={complete:true,width:400,height:150};
 const unready=structuredClone(view);unready.cells[0].image.complete=false;
 const sequence=[view,unready,view,view];let reads=0;
 const result=await home.waitForHome({read:async()=>sequence[reads++],record,until:async(check,_label,limit)=>{
  assert.equal(limit,15000);for(let index=0;index<3;index++)assert.equal(await check(),null);return check();
 }});
 assert.equal(result,view);assert.equal(reads,4);assert.equal(record.samples,4);assert.deepEqual(record.checks,{openPhase:true,fits:true,minimumHeight:true,decodedPictures:true,stable:true});
});
test('Home capacity evidence rejects real-layout mirroring, placed chips and visible empty-cell labels',()=>{
 const {layout,view}=homeFixture();home.assertCapacity(view,layout,['c']);
 for(const mutate of [v=>v.cells[4].bounds.width=101,v=>v.cells[6].bounds.y=50,v=>v.chips.push({id:'a'}),v=>v.cells[11].text='plus']){
  const changed=structuredClone(view);mutate(changed);assert.throws(()=>home.assertCapacity(changed,layout,['c']));
 }
});
test('Home creation evidence preserves every old guest and pinned split while adding just one window',()=>{
 const {layout}=homeFixture(),before={active:'desk-3',ids:['a','b','c'],members:{a:'desk-5',b:'desk-5',c:'desk-5'},pages:[{id:'a',webContentsId:1},{id:'b',webContentsId:2},{id:'c',webContentsId:3}],layouts:[layout],ui:{desktopId:'desk-3',classic:'',homeOpen:false}};
 const split=L.split(layout.tree,'p3','x'),created={id:'new',desk:'desk-5',pane:split.id,position:11},after={...structuredClone(before),active:'desk-5',ids:['a','b','c','new'],members:{...before.members,new:'desk-5'},ui:{desktopId:'desk-5',classic:'new',homeOpen:false}};
 after.layouts=[{...structuredClone(layout),tree:split.tree,slots:{...layout.slots,[split.id]:'new'},order:[...layout.order,'new']}];home.assertCreated(before,after,created,'desk-5','desk-3');
 for(const mutate of [v=>v.ids.push('another'),v=>v.pages[0].webContentsId=99,v=>v.layouts[0].tree.ratio=.5,v=>v.layouts[0].pins={},v=>{const wrong=L.split(layout.tree,'p2','x');v.layouts[0].tree=wrong.tree;}]){
  const changed=structuredClone(after);mutate(changed);assert.throws(()=>home.assertCreated(before,changed,created,'desk-5','desk-3'));
 }
});
