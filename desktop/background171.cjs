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

const {app,BrowserWindow}=require('electron');
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:360,height:300,useContentSize:true,show:true,webPreferences:{partition:'test-frame166',contextIsolation:true,sandbox:true,nodeIntegration:false}});
 const {WebContentsView}=require('electron');
 const target=new WebContentsView({webPreferences:{partition:'test-frame166',contextIsolation:true,sandbox:true,nodeIntegration:false}});
 const owner=new WebContentsView({webPreferences:{contextIsolation:true,sandbox:true,nodeIntegration:false}});
 win.contentView.addChildView(target);target.setBounds({x:0,y:0,width:170,height:280});
 win.contentView.addChildView(owner);owner.setBounds({x:180,y:0,width:170,height:280});
 await owner.webContents.loadURL('data:text/html,<input value="original">');
 const wc=target.webContents;
 const html='<!doctype html><style>*{margin:0}button{width:100px;height:100px}body{height:1000px;width:1000px}</style><button onclick="this.style.background=\'red\';this.innerText=Number(this.innerText)+1">0</button>';
 wc.session.protocol.handle('https',()=>new Response(html,{headers:{'content-type':'text/html'}}));
 await wc.loadURL('https://example.org/b');
 const f=fixture({after(){}}),{browser}=f;
 browser.session=wc.session;
 f.b.view.webContents=wc;
 await new Promise(r=>setTimeout(r,650));console.log("NATIVE",wc.getURL(),wc.isLoadingMainFrame(),wc.mainFrame.routingId,wc.mainFrame.processId,wc.mainFrame.detached,wc.session===browser.session,f.b.siteColorDocument);
 const g=require('./mouse-home-mcp.cjs').grant({browser,options:{aiId:'assistant',scope:'selected',ids:['b'],control:true},live:true,valid:()=>true,emit:()=>{},approve:async()=>true,extras:{record(){},signal:f.control.signal}});
 const client=require('./mouse-local-mcp.cjs').createLocalTools({getGrant:()=>g});
 const code=(await client.call('connect_mouse')).content[0].text.match(/\d{6}/)[0];
 assert(g.confirm(code));
 async function run(op){
  const r=await client.call('visual_context',{window:'w1'});
  const target=r.content[0].text.match(/"input":"(v[a-f0-9]+)"/)?.[1];assert(target,r.content[0].text);
  const receipt=await client.call('act_on_window',{window:'w1',action:'type',target,value:JSON.stringify(op)});
  console.log(receipt.content[0].text);assert(!receipt.isError,receipt.content[0].text);return JSON.parse(receipt.content[0].text);
 }
 const wait=()=>new Promise(r=>setTimeout(r,400));
 win.focus();owner.webContents.focus();await owner.webContents.executeJavaScript('document.querySelector("input").focus()');await wait();
 async function ownerCheck(){
  assert(owner.webContents.isFocused()&&!wc.isFocused(),'focus changed');
  assert.equal(await owner.webContents.executeJavaScript('document.activeElement.value'),'original');
 }
 await ownerCheck();
 const stale=await client.call('visual_context',{window:'w1'});
 const old=JSON.parse(stale.content[0].text.split('\n')[1]).windows[0].input;
 assert.match(old,/^v[a-f0-9]{18}$/);
 const fresh=await client.call('visual_context',{window:'w1'});
 assert(fresh.content.some(c=>c.type==='image'));
 const request={window:'w1',action:'type',target:old,value:'{"kind":"click","x":65,"y":67}'};
 assert((await client.call('act_on_window',request)).isError);
 assert.equal(await wc.executeJavaScript("document.querySelector('button').innerText"),'0');
 request.target=JSON.parse(fresh.content[0].text.split('\n')[1]).windows[0].input;
 assert(!(await client.call('act_on_window',request)).isError);
 assert((await client.call('act_on_window',request)).isError);
 assert.equal(await wc.executeJavaScript("document.querySelector('button').innerText"),'1');
 await wc.executeJavaScript("document.body.innerHTML='<input type=search placeholder=Search style=width:90px>';document.querySelector('input').focus()");
 await wait();await run({kind:'key',key:'k'});
 assert.equal(await wc.executeJavaScript("document.querySelector('input').value"),'k');
 await ownerCheck();const steps=await run({kind:'keys',keys:['Home','End']});
 assert.equal(steps.outcome,'verified');
 const stopped=await run({kind:'keys',keys:['End','Home']});
 assert.equal(stopped.outcome,'unconfirmed');assert.equal(stopped.observed.length,1);
 const selected=await run({kind:'keys',keys:['ArrowLeft'],modifiers:['shift']});
 assert.equal(selected.outcome,'verified');assert.equal(await wc.executeJavaScript("document.activeElement.selectionStart"),0);
 await run({kind:'wheel',dx:-20,dy:-30,x:50,y:65});
 await wait();assert(await wc.executeJavaScript("scrollX>0&&scrollY>0"));
 await wc.executeJavaScript("scrollTo(0,0);document.body.innerHTML='<canvas width=100 height=100></canvas>';window.path=[];document.onmousemove=e=>{if(e.buttons)path.push(e.clientX)};true");
 wc.setZoomFactor(1.25);await wait();
 await run({kind:'drag',x:10,y:50,via:[[35,30],[60,65]],toX:85,toY:50});
 const xs=await wc.executeJavaScript('path');console.log('path',xs);
 assert(xs.length&&Math.abs(xs.at(-1)-68)<=1);
 await ownerCheck();console.log('ELECTRON_BACKGROUND_FRAME_PASS');
 g.stop();f.surfaces.dispose();win.destroy();app.exit(0)
}).catch(error=>{console.error(error);app.exit(1)});
