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

test('Chromium silent video, still and form. Scoped native compositor -> MCP image',async t=>{
 const f=fixture(t),{browser,bank}=f,{PNG}=require('pngjs');
 const host=await require('playwright-core').chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 const page=await host.newPage({viewport:{width:200,height:200}});
 await page.setContent('<style>*{margin:0}video,img{display:block;width:200px;height:200px}</style><video autoplay muted playsinline></video>');
 await page.evaluate(async()=>{
  const canvas=document.createElement('canvas');canvas.width=canvas.height=200;
  const ctx=canvas.getContext('2d'),v=document.querySelector('video'),stream=canvas.captureStream(0);
  window.paint=color=>new Promise(resolve=>{
   v.requestVideoFrameCallback(()=>resolve());
   ctx.fillStyle=color;ctx.fillRect(0,0,200,200);stream.getVideoTracks()[0].requestFrame();
  });
  v.srcObject=stream;await paint('red');await v.play();
 });
 const wc=f.b.view.webContents;
 wc.capturePage=async()=>{
  const {data}=PNG.sync.read(await page.screenshot());
  return {isEmpty:()=>false,getSize:()=>({width:200,height:200}),getScaleFactors:()=>[2],toBitmap:()=>data};
 };
 const mod=require('node:module'),original=mod._load;
 mod._load=function(id,...args){
  if(id==='electron')return {nativeImage:{createFromBitmap:(data,size)=>({toPNG:()=>PNG.sync.write({...size,data})})}};
  if(id==='./ocr141.cjs')return {read:async()=>{throw Error('OCR offline')}};
  return original.call(this,id,...args);
 };
 t.after(()=>{mod._load=original});
 const g=require('./mouse-home-mcp.cjs').grant({browser,options:{aiId:'assistant',scope:'selected',ids:['b'],control:true},live:true,valid:()=>true,emit:()=>{},approve:async d=>true,extras:{record(){},signal:f.control.signal}});
 const client=require('./mouse-local-mcp.cjs').createLocalTools({getGrant:()=>g});
 assert((await client.call('visual_context')).isError);
 const code=(await client.call('connect_mouse')).content[0].text.match(/\d{6}/)[0];
 assert(g.confirm(code));
 const snap=async()=>{
  const r=await client.call('visual_context');assert.equal(r.isError,false,r.content[0].text);
  assert.match(r.content[0].text,/OCR unavailable/);
  const im=r.content.find(b=>b.type==='image');assert(im);
  return PNG.sync.read(Buffer.from(im.data,'base64')).data;
 };
 const a=await snap();
 await page.evaluate(()=>paint('blue'));
 await page.waitForFunction(()=>{const c=document.createElement('canvas').getContext('2d');c.drawImage(document.querySelector('video'),0,0);return c.getImageData(50,50,1,1).data[2]>200});
 const b=await snap();assert(a[20200]>200&&b[20202]>200);
 await page.evaluate(()=>{const c=document.createElement('canvas'),p=c.getContext('2d');p.fillStyle='green';p.fillRect(0,0,300,150);const img=new Image();img.src=c.toDataURL();document.body.replaceChildren(img);return img.decode()});
 assert((await snap())[20201]>90);
 await page.setContent('<button style="width:200px;height:200px;background:yellow">Next</button>');
 const ui=await snap();assert(ui[8080]>200&&ui[8081]>200);
 await page.setViewportSize({width:100,height:100});
 wc.capturePage=async()=>{
  const {data}=PNG.sync.read(await page.screenshot());
  return {isEmpty:()=>false,getSize:()=>({width:100,height:100}),getScaleFactors:()=>[1],toBitmap:()=>data};
 };
 wc.getZoomFactor=()=>1;
 const events=[];let chain=Promise.resolve();
 wc.sendInputEvent=e=>{events.push(e.type);chain=chain.then(async()=>{
   if(e.type==='mouseMove')await page.mouse.move(e.x,e.y);
   if(e.type==='mouseDown')await page.mouse.down({button:e.button,clickCount:e.clickCount});
   if(e.type==='mouseUp')await page.mouse.up({button:e.button,clickCount:e.clickCount});
   if(e.type==='mouseWheel')await page.mouse.wheel(-e.deltaX,-e.deltaY);
   if(e.type==='keyDown')await page.keyboard.down(e.keyCode);
   if(e.type==='keyUp')await page.keyboard.up(e.keyCode);
 })};
 wc.executeJavaScriptInIsolatedWorld=async(_,scripts)=>{await chain;return page.evaluate(scripts[0].code)};
 const frame=async()=>{
  const r=await client.call('visual_context',{window:'w1'});assert(!r.isError,r.content[0].text);
  const input=r.content[0].text.match(/"input":"(v[a-f0-9]+)"/);assert(input,r.content[0].text);return input[1]
 };
 const act=(target,op)=>client.call('act_on_window',{window:'w1',action:'type',target,value:JSON.stringify(op)});
 await page.setContent('<style>*{margin:0;border:0;padding:0}button{display:block;width:100px;height:20px}footer{background:cyan;height:140px}</style>'+['red','green','blue','yellow','magenta'].map((color,i)=>'<button aria-label="item '+i+'" style="background:'+color+'" onclick="this.style.background=\'black\';window.hits.push('+i+')"></button>').join('')+'<footer></footer><script>window.hits=[]</script>');
 const five=await snap();
 const atPixel=(pixels,x,y)=>Array.from(pixels.slice((y*100+x)*4,(y*100+x)*4+3));
 assert.equal(new Set([10,30,50,70,90].map(y=>atPixel(five,65,y).join(','))).size,5);
 const pick={kind:'click',x:65,y:67},expired=await frame();
 await new Promise(resolve=>setTimeout(resolve,15200));
 assert((await act(expired,pick)).isError);assert.deepEqual(await page.evaluate(()=>hits),[]);
 const currentToken=await frame();
 assert(!(await act(currentToken,pick)).isError);await chain;
 assert.deepEqual(await page.evaluate(()=>hits),[3]);
 assert.deepEqual(atPixel(await snap(),65,67),[0,0,0]);
 assert(!(await act(await frame(),{kind:'wheel',x:65,y:67,dx:0,dy:-110})).isError);
 await chain;await page.waitForFunction(()=>scrollY>=90);
 assert.deepEqual(atPixel(await snap(),65,67),[0,255,255]);
 console.log('FIVE_TARGETS_EXPIRY_SCROLL_PASS');
 await page.evaluate(()=>scrollTo(0,0));events.length=0;
 await page.setContent('<style>*{margin:0}button{width:100px;height:100px}</style><button onclick="this.style.background=\'red\';this.innerText=Number(this.innerText)+1">0</button>');
 const token=await frame(),click={kind:'click',x:50,y:50};
 const reply=await act(token,click);console.log(reply.content[0].text,events);
 assert(!reply.isError,reply.content[0].text);assert.match(reply.content[0].text,/screenChanged":true/);
 assert((await act(token,click)).isError);assert.equal(await page.locator('button').innerText(),'1');
 const stale=await frame();await page.evaluate(()=>document.querySelector('button').style.background='blue');
 assert((await act(stale,click)).isError);assert.equal(await page.locator('button').innerText(),'1');
 await page.setContent('<input type=password style="width:100%;height:100px">');
 assert((await act(await frame(),click)).isError);
 await page.setContent('<style>*{margin:0}</style><canvas width=100 height=100></canvas><script>window.path=[];document.onmousemove=e=>{if(e.buttons)path.push(e.clientX)}</script>');
 const outside=await act(await frame(),{kind:'drag',x:15,y:50,via:[[150,40]],toX:85,toY:50});
 assert(outside.isError);
 const badKeys=await act(await frame(),{kind:'keys',keys:['Enter','Enter']});
 assert(badKeys.isError);
 const dragged=await act(await frame(),{kind:'drag',x:15,y:50,toX:85,toY:50});
 assert(!dragged.isError,dragged.content[0].text);await chain;assert((await page.evaluate(()=>path.length))>=5);
 const inactive=await frame();bank.active='two';assert((await act(inactive,click)).isError);bank.active='one';
 await page.setContent('<style>*{margin:0}</style><div style="height:900px;width:900px">long</div>');
 const wheel=await act(await frame(),{kind:'wheel',x:40,y:45,dx:-30,dy:-60});assert(!wheel.isError,wheel.content[0].text);
 assert(await page.evaluate(()=>scrollY>0&&scrollX>0));
 await page.setContent('<input aria-label="Search" type="search" style="width:90px">');
 await page.locator('input').focus();const key=await act(await frame(),{kind:'key',key:'k'});assert(!key.isError,key.content[0].text);
 await chain;assert.equal(await page.locator('input').inputValue(),'k');
 await page.setContent('<div id="tool-deck"><button class="tile"><svg><path class="mouse-download-arrow" d="M12 2V16M5 9L12 16L19 9"/></svg></button></div>');
 await page.addStyleTag({path:'mouse/activity-feedback.css'});
 for(const color of ['rgb(147, 159, 168)','rgb(45, 54, 62)']){
   const style=await page.evaluate(color=>{document.querySelector('.tile').style.color=color;const c=getComputedStyle(document.querySelector('path'));return [c.stroke,c.fill,c.strokeLinecap,c.strokeLinejoin]},color);
   assert.deepEqual(style,[color,'none','round','round']);
 }
 console.log('DOWNLOAD_TILE_THEMES_PASS');
 await page.setContent('<style>*{margin:0}</style><video width="100" height="100" muted playsinline></video>');
 await page.evaluate(async()=>{const v=document.querySelector('video'),c=document.createElement('canvas');v.srcObject=c.captureStream(10);c.getContext('2d').fillRect(0,0,100,100);await v.play()});
 for(const command of ['volume','pause','play']){
  const r=await act(await frame(),{kind:'video',command,x:50,y:50,level:.4});
  assert(!r.isError,r.content[0].text);
  assert.equal(JSON.parse(r.content[0].text).outcome,'verified');
  const state=JSON.parse(r.content[0].text).observed;
  assert.equal(state.volume,.4);assert.equal(state.paused,command==='pause');
 }
 await page.setContent('<style>*{margin:0}</style><div style="height:2000px;background:linear-gradient(red,blue)">scroll</div>');
 const sequence=await act(await frame(),{kind:'wheel',x:40,y:40,dy:-150,repeat:3});
 assert.equal(JSON.parse(sequence.content[0].text).observed.length,3);
 await page.setContent('<style>*{margin:0}</style><div style="width:100px;height:100px">Test</div><script>window.actions=[];for(const ev of ["dblclick","contextmenu"])document.addEventListener(ev,e=>{actions.push(e.type);e.preventDefault()})</script>');
 for(const kind of ['double','right'])assert(!(await act(await frame(),{kind,x:50,y:50})).isError);
 await chain;assert.deepEqual(await page.evaluate(()=>actions),['dblclick','contextmenu']);
 console.log('VIDEO_SCROLL_AND_MENU_PASS');
 const listing=await client.call('list_windows');
 const physical=listing.content[0].text.match(/(w8\d{12})=w1/)[1];
 assert((await client.call('read_window',{window:physical})).isError);
 let restored=-1;
 wc.navigationHistory={getActiveIndex:()=>2,getEntryAtIndex:i=>({url:i===1?'https://not-shared.example/':'https://example.org/b'}),goToIndex:i=>{restored=i}};
 const oldURL=wc.getURL;wc.getURL=()=> 'https://not-shared.example/error';
 const recovery=await client.call('act_on_window',{window:physical,action:'type',target:'restore',value:'restore'});
 assert(!recovery.isError,recovery.content[0].text);assert.equal(restored,0);
 wc.getURL=oldURL;
 let loading=true;wc.isLoadingMainFrame=()=>loading;wc.stop=()=>{loading=false};
 const stop=await client.call('act_on_window',{window:physical,action:'type',target:'stop',value:'stop'});
 assert(!stop.isError,stop.content[0].text);assert.equal(loading,false);
 let reloaded=false;f.b.error=true;wc.reload=()=>{reloaded=true};
 assert(!(await client.call('act_on_window',{window:physical,action:'reload'})).isError);
 assert(reloaded);f.b.privateMode=true;reloaded=false;
 assert((await client.call('act_on_window',{window:physical,action:'reload'})).isError);
 assert(!reloaded);f.b.privateMode=false;f.b.error=false;
 assert.deepEqual(f.calls,[]);g.stop();assert((await client.call('visual_context')).isError);
});
