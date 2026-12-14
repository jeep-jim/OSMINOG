'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {DesktopSurfaces}=require('./mouse-surfaces.cjs');
const {createReader}=require('./mouse-home-reader.cjs');
const {canCaptureRoom,captureRoom,observeRoomPresentation}=require('./mouse-home-capture.cjs');
// Exercise the shipped layout entry/exit hooks, not a replacement epoch.
const workspace={exports:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'browser.cjs'),'utf8'),{
 module:workspace,exports:workspace.exports,__dirname,URL,Set,Map,setTimeout,clearTimeout,
 require:id=>id==='electron'?{}:require(id.startsWith('.')?path.join(__dirname,id):id)
},{filename:'actual BrowserWorkspace capture layout'});
const layout=(browser,panels=browser.panels)=>workspace.exports.BrowserWorkspace.prototype.layout.call(browser,panels);

function fixture(t){
 const desk={id:'one',layout:{slots:{},tree:{}}},other={id:'two',layout:{slots:{}}};
 const bank={active:desk.id,items:[desk,other],members:{},followPanel:true};
 const calls=[],session={},win={contentView:{children:[]},isVisible:()=>true,isMinimized:()=>false,
  isDestroyed:()=>false,getContentSize:()=>[1920,1200]};
 const browser={project:'profile',session,privateMode:false,win,tabs:new Map(),providers:new Map(),panels:[],layoutPages:new Set(),mouseRoundedPanes:true,
  mouseCanCaptureRoom:()=>true,mouseDesktops:{bank,previews:{}}};
 const surfaces=browser.mouseDesktops.surfaces=new DesktopSurfaces({browser,bank,win,screen:{getAllDisplays:()=>[{scaleFactor:2}]}});
 t.after(()=>surfaces.dispose());
 function page(id,x,y,width,height,color,margin=0){
  const bounds={x,y,width,height},clip={x:x+margin,y,width:width-margin,height};
  const url='https://example.org/'+id;
  const wc={session,mainFrame:{processId:1,routingId:2},isDestroyed:()=>false,isLoadingMainFrame:()=>false,
   getURL:()=>url,getTitle:()=>id,capturePage:async(rect,settings)=>{
    calls.push({id,rect,settings});
    const size={width:rect.width*2,height:rect.height*2};
    return {isEmpty:()=>false,getSize:scale=>{assert.equal(scale,2);return size;},getScaleFactors:()=>[1,2],toBitmap:({scaleFactor})=>{
     assert.equal(scaleFactor,2);
     return Buffer.alloc(size.width*size.height*4,Buffer.from([color,3,4,255]));
    }};
   }};
  const native=(rect,extra={})=>({rect:{...rect},shown:true,...extra,getVisible(){return this.shown;},setVisible(value){this.shown=value;},getBounds(){return {...this.rect};},setBounds(value){this.rect={...value};}});
  const view=native(margin?{...bounds,x:-margin,y:0}:bounds,{webContents:wc});
  const clipView=margin?native(clip,{children:[view]}):null;
  const tab={id,view,clipView,bounds,captureGeometry:{clip,roundBottom:0},visible:true,project:browser.project,siteColorDocument:url};
  win.contentView.children.push(clipView||view);
  browser.panels.push({id,...bounds,...(margin?{clip}:{}),roundBottom:0});browser.tabs.set(id,tab);browser.layoutPages.add(tab);
  bank.members[id]=desk.id;desk.layout.slots['p'+browser.tabs.size]=id;
  return tab;
 }
 const a=page('a',100,50,120,100,13,20),b=page('b',320,50,100,100,44);
 b.captureGeometry.roundBottom=12;
 browser.panels.find(p=>p.id==='b').roundBottom=12;
 // An ungranted pane occupies the gap. Another authorised tab is not on screen.
 const unshared=page('unshared',220,50,100,100,88),hidden=page('hidden',420,50,100,100,99);
 hidden.visible=false;browser.layoutPages.delete(hidden);
 browser.panels=browser.panels.filter(p=>p.id!=='hidden');
 const control=new AbortController(),state={on:true};
 const reader=createReader(browser,{scope:'selected',ids:['a','b','hidden'],aiId:'assistant',valid:()=>state.on,live:true});
 const input={browser,rows:reader.list(),valid:row=>reader.isCurrent(row),signal:control.signal,roomId:'one'};
 const encoder={createFromBitmap(data,size){
  encoder.data=data;encoder.size=size;
  const png=Buffer.alloc(32);
  Buffer.from('89504e470d0a1a0a','hex').copy(png);png.writeUInt32BE(size.width,16);png.writeUInt32BE(size.height,20);
  return {toPNG:()=>png};
 }};
 return {browser,bank,surfaces,page,a,b,hidden,unshared,calls,state,control,input,encoder,run:()=>captureRoom(input,encoder)};
}

test('room capture uses only granted visible page clips and preserves layout, gaps and corner masks at 2x',async t=>{
 const f=fixture(t);f.b.captureGeometry.roundTop=12;
 assert.equal(canCaptureRoom(f.input),true);
 assert.deepEqual(f.calls,[]);
 const shot=await f.run();
 assert.deepEqual(shot.ids,['a','b']);
 assert.equal(shot.width,300);assert.equal(shot.height,100);
 assert.equal(shot.eligible(),true);
 assert.deepEqual(f.calls.map(c=>c.id),['a','b']);
 assert.deepEqual(f.calls[0].rect,{x:20,y:0,width:100,height:100});
 assert.deepEqual(f.calls[0].settings,{stayHidden:true,stayAwake:false});
 const pixel=(x,y)=>f.encoder.data[(y*shot.width+x)*4];
 assert.equal(pixel(0,0),13);assert.equal(pixel(99,99),13);
 assert.equal(pixel(100,0),242);assert.equal(pixel(199,0),242);
 assert.equal(pixel(200,0),242);assert.equal(pixel(200,20),44);assert.equal(pixel(200,99),242);assert.equal(pixel(283,99),44);
 assert.equal(f.surfaces.activeCaptures,0);assert.equal(f.surfaces.reservedPixels,0);
 assert.equal(f.surfaces.records.size,0);
});

test('delivery in another room still requires the original documents, scope and room membership',async t=>{
 for(const invalidate of [
  f=>{f.state.on=false;},f=>{f.control.abort();},f=>{f.a.navigationEpoch=2;},f=>{f.bank.members.a='two';},
  f=>{f.bank.items[0].layout.slots.p1='unshared';},f=>{f.browser.privateMode=true;},
  f=>{f.b.view.webContents.mainFrame={processId:1,routingId:2};},f=>{f.surfaces.locked=true;}
 ]){
  const f=fixture(t),shot=await f.run();
  f.bank.active='two';f.a.visible=f.b.visible=false;f.browser.layoutPages.clear();
  assert.equal(shot.eligible(),true);
  invalidate(f);
  assert.equal(shot.eligible(),false);
  assert.equal(f.calls.length,2);
 }
});

test('an approved editor keeps immutable authorised pixels under its overlay but cannot acquire another frame',async t=>{
 const f=fixture(t),shot=await f.run(),reads=f.calls.length;
 assert.equal(shot.sourceEligible(),true);
 f.browser.mouseCanCaptureRoom=()=>false;
 f.browser.mouseSurfaceHold='trusted-capture-editor';
 assert.equal(shot.eligible(),false,'ordinary room delivery retains its visible-surface gate');
 assert.equal(shot.sourceEligible(),true,'only the already captured immutable source may enter its editor');
 assert.equal(canCaptureRoom(f.input),false);await assert.rejects(f.run());
 assert.equal(f.calls.length,reads,'an overlay cannot initiate a new readback');
 f.bank.active='two';assert.equal(shot.sourceEligible(),true);
 f.a.navigationEpoch=2;assert.equal(shot.sourceEligible(),false);
});

test('no readback from a private, hidden, obscured, detached, unauthorised or stale view',async t=>{
 for(const invalidate of [
  f=>{f.input.roomId='two';},f=>{f.input.rows=[];},f=>{f.input.rows=f.input.rows.map(row=>({...row}));},
  f=>{f.state.on=false;},f=>{f.control.abort();},f=>{f.browser.privateMode=true;},
  f=>{f.browser.win.isMinimized=()=>true;},f=>{f.browser.win.isVisible=()=>false;},f=>{f.browser.mouseCanCaptureRoom=()=>false;},
  f=>{f.browser.mouseSurfaceHold='hold';},f=>{f.browser.mouseHtmlFullscreen={active:true};},
  f=>{f.a.privateMode=true;},f=>{f.a.lane='side';},f=>{f.a.loading=true;},f=>{f.a.internal=true;},
  f=>{f.a.view.webContents.getURL=()=>'https://example.org/login';},f=>{f.a.clipView.getVisible=()=>false;},
  f=>{f.a.clipView.children=[];},f=>{f.browser.win.contentView.children=[];},
  f=>{f.a.captureGeometry.clip.x=160;},f=>{f.unshared.captureGeometry.clip.x=216;},
  f=>{f.surfaces.locked=true;},f=>{f.a.visible=f.b.visible=false;}
 ]){
  const f=fixture(t);invalidate(f);
  assert.equal(canCaptureRoom(f.input),false);
  await assert.rejects(f.run());
  assert.deepEqual(f.calls,[]);
 }
});

test('navigation, layout, revocation or lock during readback discards the entire room',async t=>{
 for(const invalidate of [
  f=>{f.a.navigationEpoch=1;},f=>{f.a.visible=false;},f=>{f.a.captureGeometry.clip.width--;},
  f=>{f.bank.active='two';},f=>{f.surfaces.locked=true;},f=>{f.state.on=false;},f=>{f.control.abort();}
 ]){
  const f=fixture(t),wc=f.a.view.webContents,capture=wc.capturePage;
  wc.capturePage=async(...args)=>{const image=await capture(...args);invalidate(f);return image;};
  await assert.rejects(f.run());
  assert.equal(f.encoder.data,undefined);assert.ok(f.calls.every(c=>c.id==='a'||c.id==='b'));
  assert.equal(f.surfaces.activeCaptures,0);
 }
});

test('a status-only real BrowserWorkspace relayout during native readback retains the same pixels',async t=>{
 const f=fixture(t);layout(f.browser);
 const initial=f.browser.mouseLayoutCalls,wc=f.a.view.webContents,read=wc.capturePage;
 wc.capturePage=async(...args)=>{
  await new Promise(resolve=>setImmediate(resolve));
  layout(f.browser);layout(f.browser);
  return read(...args);
 };
 const shot=await f.run();
 assert.equal(f.browser.mouseLayoutCalls,initial+2);
 assert.deepEqual(shot.ids,['a','b']);assert.equal(shot.eligible(),true);
 assert.equal(f.encoder.data[0],13);
 assert.equal(f.browser.mouseRoomPresentationObserver,undefined);
});

test('active native presentation witness rejects real move/restore, hide/restore, mask, reorder and detach ABA',async t=>{
 const mutations=[
  f=>{const old=f.browser.panels;layout(f.browser,old.map(p=>p.id==='b'?{...p,x:p.x+5}:p));layout(f.browser,old);},
  f=>{const old=f.browser.panels;layout(f.browser,[]);layout(f.browser,old);},
  f=>{const old=f.browser.panels;layout(f.browser,old.map(p=>p.id==='b'?{...p,roundBottom:0}:p));layout(f.browser,old);},
  f=>{const old=f.browser.win.contentView.children;f.browser.win.contentView.children=[...old].reverse();layout(f.browser);f.browser.win.contentView.children=old;layout(f.browser);},
  f=>{const old=f.a.clipView.children;f.a.clipView.children=[];layout(f.browser);f.a.clipView.children=old;layout(f.browser);},
  f=>{f.browser.mouseSurfaceHold={};layout(f.browser);delete f.browser.mouseSurfaceHold;layout(f.browser);}
 ];
 for(const mutate of mutations){
  const f=fixture(t);layout(f.browser);
  const wc=f.a.view.webContents,read=wc.capturePage;
  wc.capturePage=async(...args)=>{const image=await read(...args);mutate(f);return image;};
  await assert.rejects(f.run(),error=>error.reason==='presentation-changed');
  assert.equal(f.encoder.data,undefined);
 }
});

test('failed layout cannot erase a pending presentation change and delivery uses separate grant authority',async t=>{
 const f=fixture(t),wc=f.a.view.webContents,read=wc.capturePage;
 wc.capturePage=async(...args)=>{
  const image=await read(...args);
  const before=f.b.view.rect;f.b.view.rect={...before,width:before.width-1};
  const prior=f.browser.mouseHtmlFullscreen;
  f.browser.mouseHtmlFullscreen={panels(){throw Error('owned layout failure');}};
  assert.throws(()=>layout(f.browser));
  f.browser.mouseHtmlFullscreen=prior;f.b.view.rect=before;
  observeRoomPresentation(f.browser);
  return image;
 };
 await assert.rejects(f.run(),error=>error.reason==='presentation-changed');
 const delivery=fixture(t);let acquiring=true,authority=true;
 const valid=delivery.input.valid;
 delivery.input.valid=row=>acquiring&&valid(row);
 delivery.input.authorized=row=>authority&&valid(row);
 const shot=await delivery.run();acquiring=false;
 assert.equal(shot.eligible(),true);
 authority=false;assert.equal(shot.eligible(),false);
});

test('oversize encoding and unexpected native dimensions fail closed',async t=>{
 const f=fixture(t);
 f.encoder.createFromBitmap=()=>({toPNG:()=>Buffer.alloc(8*1024*1024+1)});
 await assert.rejects(f.run());
 const broken=fixture(t),wc=broken.a.view.webContents,capture=wc.capturePage;
 wc.capturePage=async(...args)=>({...await capture(...args),getSize:()=>({width:150,height:16})});
 await assert.rejects(broken.run());assert.equal(broken.encoder.data,undefined);
});

test('abort releases the command promptly but retains the surface reservation until native completion',async t=>{
 const f=fixture(t);let finish;
 f.a.view.webContents.capturePage=()=>new Promise(resolve=>{finish=resolve;});
 const task=f.run();await new Promise(r=>setImmediate(r));
 assert.equal(f.surfaces.activeCaptures,1);assert.equal(canCaptureRoom(f.input),false);
 f.control.abort();await assert.rejects(task);assert.equal(f.surfaces.activeCaptures,1);
 assert.equal(f.browser.mouseRoomPresentationObserver,undefined);
 finish();await new Promise(r=>setImmediate(r));assert.equal(f.surfaces.activeCaptures,0);
});

test('twelve 2x panes complete under a single surface deadline and share its concurrency budget',async t=>{
 const f=fixture(t),{browser,bank}=f;
 browser.tabs.clear();browser.panels=[];browser.layoutPages.clear();
 browser.win.contentView.children=[];bank.current=()=>bank.items[0];bank.current().layout.slots={};
 let peak=0;
 for(let i=0;i<12;i++){
  const tab=f.page('tab-'+i,(i%4)*480,100+Math.floor(i/4)*350,480,350,i+1),wc=tab.view.webContents;
  const capture=wc.capturePage;
  wc.capturePage=async(...args)=>{
   peak=Math.max(peak,f.surfaces.activeCaptures);
   // Twelve sequential 225ms requests would exceed the 2.5 second limit.
   await new Promise(resolve=>setTimeout(resolve,225));
   return capture(...args);
  };
 }
 const reader=createReader(browser,{scope:'home',aiId:'assistant',valid:()=>true,live:true});
 f.input.rows=reader.list();f.input.valid=row=>reader.isCurrent(row);
 const shot=await f.run();
 assert.equal(shot.ids.length,12);assert.equal(peak,4);assert.equal(f.surfaces.activeCaptures,0);
 assert.ok(shot.width*shot.height<=1950000);
 for(let i=0;i<12;i++){
  const x=Math.floor(((i%4)+.5)*shot.width/4),y=Math.floor((Math.floor(i/4)+.5)*shot.height/3);
  assert.equal(f.encoder.data[(y*shot.width+x)*4],i+1);
 }
});

test('a half-room capture crops authorised pixels and retains the unshared neutral gap',async t=>{
 const f=fixture(t);f.input.region=[0,0,50,100];
 const shot=await f.run();
 assert.equal(shot.width,150);assert.equal(shot.height,100);
 assert.deepEqual(f.calls.map(c=>c.id),['a','b']);
 const pixel=(x,y)=>f.encoder.data[(y*shot.width+x)*4];
 assert.equal(pixel(0,40),13);assert.equal(pixel(99,40),13);
 assert.equal(pixel(100,40),242);assert.equal(pixel(149,40),242);
 assert.equal(shot.eligible(),true);
});

test('an arbitrary region samples the expected area of the same fresh composition',async t=>{
 const f=fixture(t);f.input.region=[70,25,30,50];
 const shot=await f.run();
 assert.equal(shot.width,90);assert.equal(shot.height,50);
 for(let i=0;i<shot.width*shot.height;i++)assert.equal(f.encoder.data[i*4],44);
 assert.deepEqual(f.calls.map(c=>c.id),['a','b']);
});

test('invalid crop is rejected before any capture and caller mutation cannot change a pending crop',async t=>{
 for(const region of [null,{},[0,0,0,50],[0,0,101,50],[90,0,20,100],[0,0,50,Infinity],[0,0,50,50,1]]){
  const f=fixture(t);f.input.region=region;
  await assert.rejects(f.run());assert.deepEqual(f.calls,[]);
 }
 const f=fixture(t);f.input.region=[0,0,50,100];
 const run=f.run();f.input.region[2]=100;
 const shot=await run;assert.equal(shot.width,150);
});
