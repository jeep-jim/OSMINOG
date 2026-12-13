'use strict';
// From desktop/ after npm ci: node node_modules/electron/cli.js native87.cjs
// All pages (including the Google AI lookalike) come from this file. No account,
// clipboard, real recipient, workspace, remote service or screen-recording API.
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {app,session,BrowserWindow,WebContentsView,screen}=require('electron');
const {grant}=require('./mouse-home-mcp.cjs');
const {DesktopSurfaces,CAPTURE_MS}=require('./mouse-surfaces.cjs');
const {BrowserWorkspace}=require('./browser.cjs');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-native87-'));
app.setPath('userData',profile);
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND');
app.commandLine.appendSwitch('force-color-profile','srgb');
app.disableHardwareAcceleration();
let win,access,surfaces,finished=false;
const abort=new AbortController(),views=[];
function finish(code,error){
 if(finished)return;
 finished=true;clearTimeout(watchdog);
 if(error)console.error('NATIVE87_FAILED',error.stack||error);
 abort.abort();
 try{access?.stop();surfaces?.dispose();}catch{}
 for(const v of views)try{if(!v.webContents.isDestroyed())v.webContents.close({waitForBeforeUnload:false});}catch{}
 try{if(win&&!win.isDestroyed())win.destroy();}catch{}
 app.exit(code);
}
const watchdog=setTimeout(()=>finish(1,Error('Native fixture timed out')),90000);
app.on('window-all-closed',()=>{});
app.once('quit',()=>{try{fs.rmSync(profile,{recursive:true,force:true});}catch{}});
process.on('uncaughtException',e=>finish(1,e));
process.on('unhandledRejection',e=>finish(1,e));

const googleURL='https://www.google.com/search?udm=50&q=fixture';
const googleBody=`<style>body{margin:12px}textarea{width:420px;height:70px}img{width:360px;height:auto}button{min-width:120px;height:38px}</style>
<header data-account-id="test"><span role="tab" aria-selected="true">Режим ИИ</span></header>
<main data-conversation-id="fixture"><form data-composer>
<textarea placeholder="Задайте вопрос"></textarea><div id="preview"></div>
<button type="button" aria-label="Отправить" disabled>Отправить</button></form></main>
<script>
 window.sent=0;window.pastes=0;
 const btn=document.querySelector('button');
 btn.onclick=()=>window.sent++;
 document.querySelector('textarea').onpaste=e=>{
  e.preventDefault();window.pastes++;
  const file=e.clipboardData.files[0];
  if(e.clipboardData.files.length!==1||file.type!=='image/png')return;
  const img=new Image();img.onload=()=>btn.disabled=false;
  img.src=URL.createObjectURL(file);document.querySelector('#preview').append(img);
 };
</script>`;
const sources=Array.from({length:12},(_,i)=>'pane'+(i+1));
const rgb=i=>[36+(i%4)*52,44+Math.floor(i/4)*71,178-i*8];
const fixtures=new Map();
const urls=new Map();
for(const [i,id] of [...sources,'unshared','hidden','google'].entries()){
 const url=id==='google'?googleURL:'https://room-fixture.example/'+id;
 const content=id==='google'?googleBody:
  '<style>body{margin:0;background:rgb('+(i<12?rgb(i).join(','):'250,0,0')+')}</style><button>Fixture</button>';
 fixtures.set(url,'<!doctype html><meta charset="utf-8"><title>'+id+'</title><link rel="icon" href="data:,"><body>'+content);
 urls.set(id,url);
}

async function main(){
 assert.equal(process.versions.electron,'44.5.0');
 const ses=session.fromPartition('native-87-fixture',{cache:false});
 const requests=[];
 ses.setPermissionRequestHandler((_wc,_permission,cb)=>cb(false));
 ses.setPermissionCheckHandler(()=>false);
 ses.protocol.handle('https',request=>{
  const html=fixtures.get(request.url);
  if(!html||request.method!=='GET')return new Response('Local fixture only',{status:403});
  requests.push(request.url);
  return new Response(html,{headers:{
   'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
   'Content-Security-Policy':"default-src 'none'; connect-src blob:; img-src blob: data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'none'"
  }});
 });
 ses.protocol.handle('http',()=>new Response('Denied',{status:403}));
 win=new BrowserWindow({width:850,height:640,useContentSize:true,show:false,frame:false,
  webPreferences:{session:ses,contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
 await win.loadURL('data:text/html,<body style="background:%23ff00ff">excluded shell');
 const room={id:'r4',name:'Стол 4',layout:{tree:{},slots:{}}};
 const remote={id:'r5',name:'Стол 5',layout:{tree:{},slots:{}}};
 const bank={active:room.id,members:{},items:[room,remote],followPanel:true};
 const browser={win,privateMode:false,project:'test',session:ses,mouseDesktops:{bank,previews:{}},
  tabs:new Map(),providers:new Map(),panels:[],mouseRoundedPanes:true,mouseCanCaptureRoom:()=>true};
 surfaces=browser.mouseDesktops.surfaces=new DesktopSurfaces({browser,bank,win,screen});
 const rectangles=[];
 const loads=[];
 for(const [i,[id,url]] of [...urls].entries()){
  const view=new WebContentsView({webPreferences:{session:ses,contextIsolation:true,nodeIntegration:false,
   sandbox:true,backgroundThrottling:false}});
  views.push(view);view.setVisible(false);win.contentView.addChildView(view);
  view.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  const owner=id==='google'?remote:room;
  bank.members[id]=owner.id;owner.layout.slots[id]=id;
  const tab={id,view,visible:false,project:'test',navigationEpoch:0};
  browser.tabs.set(id,tab);
  loads.push(view.webContents.loadURL(url).then(()=>{
   assert.equal(view.webContents.getURL(),url);tab.siteColorDocument=url;
  }));
  if(i<12)rectangles.push({id,x:24+(i%4)*180,y:24+(Math.floor(i/4)+(i<4?0:1))*112,width:180,height:112});
 }
 // The bright red excluded pane occupies the entire second row.
 rectangles.push({id:'unshared',x:24,y:136,width:720,height:112});
 const layout=panels=>BrowserWorkspace.prototype.layout.call(browser,panels);
 layout(rectangles);
 win.show();
 await Promise.all(loads);
 assert.equal(requests.length,urls.size);
 const wc=id=>browser.tabs.get(id).view.webContents;
 const ready=id=>wc(id).executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
 await Promise.all(sources.map(ready));
 await delay(120);
 const approvals=[];
 const options={scope:'selected',ids:[...sources,'hidden','google'],control:true,aiId:'owner'};
 access=grant({browser,options,valid:()=>!abort.signal.aborted,emit:()=>{},direct:true,live:true,
  approve:async detail=>{approvals.push(detail.action);return true;},
  extras:{list:()=>[],signal:abort.signal,deadline:()=>Date.now()+30000,record:()=>{}}});
 const invoke=(name,args)=>access.invoke(name,args);
 const list=await invoke('list_windows',{});
 assert.equal(list.failed,false,list.text);assert.doesNotMatch(list.text,/unshared/);
 const handles={};
 for(const line of list.text.split('\n')){
  const [id,,title]=line.split(' · ');if(title)handles[title]=id;
 }
 const targets=async id=>{
  assert.ok(handles[id],id+' missing from '+list.text);
  const reply=await invoke('window_controls',{window:handles[id]});
  assert.equal(reply.failed,false,reply.text);return reply.text;
 };
 const pick=async(id,pattern)=>{
  const text=await targets(id),matches=text.split('\n').filter(line=>pattern.test(line));
  assert.equal(matches.length,1,text);
  return {window:handles[id],action:'click',target:matches[0].split(' · ')[0]};
 };
 const run=async step=>{
  const reply=await invoke('act_on_window',step);
  assert.equal(reply.failed,false,reply.text);return reply.text;
 };
 const shot=/Снимок комнаты · Комната 4/;
 assert.doesNotMatch(await targets('hidden'),shot);
 const stale=await pick('pane1',shot);
 browser.tabs.get('pane12').navigationEpoch++;
 assert.equal((await invoke('act_on_window',stale)).failed,true);
 assert.deepEqual(approvals,[]);
 const step=await pick('pane1',shot),started=performance.now();
 const receipt=await run(step),elapsed=Math.round(performance.now()-started);
 assert.match(receipt,/PNG 720×448/);
 assert.match(receipt,/В кадре окон: 12/);
 console.log('NATIVE87_CAPTURE',{elapsedMs:elapsed,budgetMs:CAPTURE_MS,pages:12,screenScale:surfaces.scaleFactor()});
 bank.active=remote.id;
 layout([{id:'google',x:14,y:24,width:780,height:560}]);
 const google=wc('google');
 await ready('google');
 assert.equal(browser.tabs.get('pane1').view.getVisible(),false);
 assert.match(await run(await pick('google',/Вставить PNG .*Google AI/)),/Отправка не выполнялась/);
 const decoded=await google.executeJavaScript(`(async()=>{
  const img=document.querySelector('#preview img');await img.decode();
  const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
  const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
  const read=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data);
  return {pastes:window.pastes,sent:window.sent,width:c.width,height:c.height,gap:read(360,170),
   colors:Array.from({length:12},(_,i)=>read((i%4)*180+90,(Math.floor(i/4)+(i<4?0:1))*112+60))};
 })()`);
 assert.deepEqual([decoded.pastes,decoded.sent,decoded.width,decoded.height],[1,0,720,448]);
 assert.deepEqual(decoded.gap,[242,242,242,255]);
 for(const [i,pixel] of decoded.colors.entries()){
  assert.ok([...rgb(i),255].every((value,k)=>Math.abs(value-pixel[k])<=3),'Unexpected pane '+(i+1)+' pixels '+pixel);
 }
 const send=await pick('google',/Google AI · Отправить только это проверенное изображение/);
 await run(send);
 assert.equal((await invoke('act_on_window',send)).failed,true);
 assert.equal(await google.executeJavaScript('window.sent'),1);
 assert.deepEqual(approvals,['copy','type','send']);
 browser.tabs.get('pane12').navigationEpoch++;
 assert.doesNotMatch(await targets('google'),/Вставить PNG/);
 assert.equal(requests.length,urls.size);
 console.log('NATIVE87_OK',process.platform,process.versions.electron,'12 authorized views, excluded gap, 1 local preview, 1 local send');
}
app.whenReady().then(main).then(()=>finish(0),error=>finish(1,error));
