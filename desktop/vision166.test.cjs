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

test('Vision First: selected guest pixels, focus, change, isolation, expiry and room switch without DOM',async t=>{
 const f=fixture(t),{browser,bank}=f,mod=require('node:module'),original=mod._load;
 bank.items[0].name='Studio';bank.items[0].layout.active='p1';
 // Produce a real PNG from the actual composited guest bitmap.
 const uint=v=>{const b=Buffer.alloc(4);b.writeUInt32BE(v>>>0);return b};
 function chunk(name,data){
  const input=Buffer.concat([Buffer.from(name),data]);let crc=-1;
  for(const byte of input){crc^=byte;for(let n=0;n<8;n++)crc=(crc>>>1)^(crc&1?0xedb88320:0);}
  return Buffer.concat([uint(data.length),input,uint(~crc)]);
 }
 const nativeImage={createFromBitmap(data,{width:w,height:h}){
  const rows=[];for(let i=0;i<h;i++)rows.push(Buffer.from([0]),data.subarray(i*w*4,(i+1)*w*4));
  return {toPNG:()=>Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',Buffer.concat([uint(w),uint(h),Buffer.from([8,6,0,0,0])])),chunk('IDAT',require('node:zlib').deflateSync(Buffer.concat(rows))),chunk('IEND',Buffer.alloc(0))])};
 }};
 const words=[['fixture',0,0,.2,.2]];
 mod._load=function(id,...args){
  if(id==='electron')return {nativeImage};
  if(id==='./mouse-native-menu.node')return {readText134:async()=>JSON.stringify(words)};
  if(id==='./ocr141.cjs')return {read:async()=>words};
  return original.call(this,id,...args);
 };
 t.after(()=>{mod._load=original});
 const {grant}=require('./mouse-home-mcp.cjs');
 let allow=true,live=true;
 const opts={browser,options:{aiId:'assistant',scope:'selected',ids:['a','b','hidden'],control:true},live:true,direct:true,valid:()=>live,emit:()=>{},approve:async d=>allow&&d.action==='copy',extras:{record(){},signal:f.control.signal}};
 const g=grant(opts),get=(args={})=>g.invoke('visual_context',args);
 const first=await get();assert.equal(first.failed,false,first.text);assert.equal(first.preview.mimeType,'image/png');
 const info=JSON.parse(first.text.split('\n')[1]);assert.equal(info.windows.length,2);assert.equal(info.activeWindow,'w1');assert.ok(info.windows[0].rect[0]<info.windows[1].rect[0]);
 assert.match(first.text,/fixture/);assert.deepEqual(f.calls.map(c=>c.id),['a','b']);
 const wc=f.a.view.webContents,capture=wc.capturePage;
 wc.capturePage=async(...a)=>{const im=await capture(...a),bitmap=im.toBitmap;im.toBitmap=arg=>bitmap(arg).fill(111);return im};
 const next=await get();assert.equal(next.failed,false);assert.notEqual(first.preview.data,next.preview.data);
 const one=await get({window:'w1'});assert.equal(JSON.parse(one.text.split('\n')[1]).windows.length,1);
 const reads=f.calls.length;
 for(const args of [{window:'w3'},{window:'w999'},{window:'a'},{force:true}])assert.equal((await get(args)).failed,true);
 allow=false;assert.equal((await get()).failed,true);assert.equal(f.calls.length,reads);allow=true;
 const readOnly=grant({...opts,options:{...opts.options,control:false}});
 assert.equal((await readOnly.invoke('visual_context',{})).failed,true);readOnly.stop();
 wc.capturePage=async(...args)=>{const im=await capture(...args);bank.active='two';return im};
 assert.equal((await get()).failed,true);assert.equal((await get()).failed,true);
 bank.active='one';wc.capturePage=capture;assert.equal((await get()).failed,false);
 live=false;assert.equal((await get()).failed,true);g.stop();
});

test('Vision First uses actual rendered Chromium pixels and applies a one-use coordinate click to the correct icon',
 {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),{PNG}=require(process.env.PNGJS_MODULE||'pngjs');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 const page=await host.newPage({viewport:{width:120,height:100},deviceScaleFactor:2});
 await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><body></body>'}));
 await page.goto('https://example.org/a');
 await page.setContent(`<!doctype html><style>body{margin:0;background:#fff}#like{position:absolute;left:38px;top:28px;width:44px;height:44px;display:grid;place-items:center;cursor:pointer}</style><div id="like" role="button" tabindex="0"><svg width="24" height="24" role="img" aria-label="Like"><rect width="24" height="24" fill="#ff0000"/></svg></div><script>window.taps=0;like.onclick=e=>{if(e.isTrusted){taps++;const icon=like.querySelector('svg');icon.setAttribute('aria-label','Unlike');icon.querySelector('rect').setAttribute('fill','#00aa00')}};</script>`);
 const cdp=await page.context().newCDPSession(page);
 const {frameTree}=await cdp.send('Page.getFrameTree');
 const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'visual-controls-fixture'});
 const f=fixture(t),{browser,bank}=f;
 bank.items[0].layout.active='p1';
 const wc=f.a.view.webContents;
 let pending=Promise.resolve();
 wc.getZoomFactor=()=>1;
 wc.focus=()=>{};
 wc.executeJavaScriptInIsolatedWorld=async (_,[{code}])=>{
  await pending;
  const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
  assert.equal(r.exceptionDetails,undefined);return r.result.value;
 };
 wc.sendInputEvent=e=>{
  const type={mouseMove:'mouseMoved',mouseDown:'mousePressed',mouseUp:'mouseReleased'}[e.type];
  assert.ok(type,e.type);
  pending=pending.then(()=>cdp.send('Input.dispatchMouseEvent',{type,x:e.x,y:e.y,button:e.button||'none',clickCount:e.clickCount||0,buttons:e.type==='mouseDown'?1:0}));
 };
 const swap=data=>{const b=Buffer.from(data);for(let i=0;i<b.length;i+=4){const r=b[i];b[i]=b[i+2];b[i+2]=r}return b};
 wc.capturePage=async rect=>{
  await pending;
  const im=PNG.sync.read(await page.screenshot({clip:rect,animations:'disabled'}));
  return {isEmpty:()=>false,getSize:()=>({width:im.width,height:im.height}),getScaleFactors:()=>[2],toBitmap:()=>swap(im.data)};
 };
 const mod=require('node:module'),original=mod._load;
 mod._load=function(id,...args){
  if(id==='electron')return {nativeImage:{createFromBitmap(data,{width,height}){
   return {toPNG:()=>PNG.sync.write({width,height,data:swap(data)})};
  }}};
  if(id==='./mouse-native-menu.node')return {readText134:async()=>'[]'};
  if(id==='./ocr141.cjs')return {read:async()=>[]};
  return original.call(this,id,...args);
 };
 t.after(()=>{mod._load=original});
 const {grant}=require('./mouse-home-mcp.cjs');
 const g=grant({browser,options:{aiId:'assistant',scope:'selected',ids:['a'],control:true},live:true,direct:true,
  valid:()=>true,emit:()=>{},approve:async d=>['copy','click'].includes(d.action),extras:{record(){},deadline:()=>Infinity,signal:f.control.signal}});
 t.after(()=>g.stop());
 const first=await g.invoke('visual_context',{window:'w1'});
 assert.equal(first.failed,false,first.text);
 const info=JSON.parse(first.text.split('\n')[1]),win=info.windows[0];
 assert.match(win.input,/^v[a-f0-9]{18}$/);
 const pixel=shot=>{const im=PNG.sync.read(Buffer.from(shot.preview.data,'base64'));return [...im.data.subarray((50*im.width+40)*4,(50*im.width+40)*4+4)]};
 assert.deepEqual(pixel(first),[255,0,0,255]);
 const input={window:win.window,action:'type',target:win.input,value:JSON.stringify({kind:'click',x:40,y:50})};
 const hit=await g.invoke('act_on_window',input);assert.equal(hit.failed,false,hit.text);
 assert.equal(JSON.parse(hit.text).screenChanged,true);
 assert.equal(await page.evaluate(()=>window.taps),1);
 const second=await g.invoke('visual_context',{window:'w1'});
 assert.equal(second.failed,false,second.text);
 assert.deepEqual(pixel(second),[0,170,0,255]);
 assert.equal((await g.invoke('act_on_window',input)).failed,true);
 assert.equal(await page.evaluate(()=>window.taps),1);
});
