'use strict';
// Packaged Mac94 acceptance: owned HTTPS fixture documents in actual native
// WebContentsView instances. No system screenshot, clipboard, real account,
// real recipient or existing workspace is read or modified by this fixture.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {setTimeout:delay}=require('node:timers/promises');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
module.exports=async function run({app}){
 const {session,BrowserWindow,WebContentsView,screen,nativeImage}=require('electron');
 const {grant}=require('./mouse-home-mcp.cjs');
 const {DesktopSurfaces,CAPTURE_MS}=require('./mouse-surfaces.cjs');
 const {BrowserWorkspace}=require('./browser.cjs');
 assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');
 assert.equal(app.getVersion(),'6.0.94');assert.equal(app.isPackaged,true);
 assert.equal(process.env.GITHUB_ACTIONS,'true');assert.ok(process.env.MOUSE_TEST_PROFILE);
 assert.equal(path.resolve(app.getPath('userData')),path.resolve(process.env.MOUSE_TEST_PROFILE));
 const facts={schema:1,version:app.getVersion(),fixtureOnly:true,physicalUserDeviceVerified:false,passed:false,
  source:process.env.MOUSE_694_SOURCE||process.env.GITHUB_SHA||'',sourceRun:process.env.MOUSE_694_SOURCE_RUN||process.env.GITHUB_RUN_ID||'',
  sourceAttempt:process.env.MOUSE_694_SOURCE_ATTEMPT||process.env.GITHUB_RUN_ATTEMPT||'',
  execution:{source:process.env.GITHUB_SHA||'',run:process.env.GITHUB_RUN_ID||'',attempt:process.env.GITHUB_RUN_ATTEMPT||''},
  native:{pid:process.pid,packaged:app.isPackaged,executable:process.execPath,electron:process.versions.electron,platform:process.platform,arch:process.arch},
  stage:'init',phaseLayouts:{readingEmits:0,applied:0,duringRead:0},reads:[],guards:{},capture:null,delivery:null};
 const save=()=>fs.writeFileSync('room-capture-native.json',JSON.stringify(facts,null,2)+'\n');
 let win,access,surfaces,finished=false,readActive=0,flushLayouts=()=>{},mutateRead=null;
 const abort=new AbortController(),views=[];let sourceScriptCalls=0;
 const fail=error=>{
  const detail={stage:facts.stage,name:String(error?.name||'Error'),reason:typeof error?.reason==='string'?error.reason:'native-fixture-failed'};
  const codes=new Set(['ERR_ASSERTION','ERR_ABORTED','ERR_FAILED','ERR_NAME_NOT_RESOLVED','ERR_BLOCKED_BY_CLIENT','ERR_FILE_NOT_FOUND','ERR_INVALID_URL','ERR_CONNECTION_REFUSED']);
  if(codes.has(error?.code))detail.code=error.code;
  if(Number.isInteger(error?.errno)&&error.errno>=-9999&&error.errno<=9999)detail.errno=error.errno;
  // Do not retain exception text, paths, URLs or expressions. A reviewed
  // module basename and numeric location are enough to locate a fixture error.
  for(const line of String(error?.stack||'').split('\n').slice(1,13)){
   const match=line.match(/[\\/](native94\.cjs|mouse-home-reader\.cjs|mouse-home-mcp\.cjs|mouse-home-controls\.cjs|mouse-home-capture\.cjs|mouse-surfaces\.cjs|browser\.cjs):([1-9][0-9]{0,5}):([1-9][0-9]{0,5})\)?$/);
   if(match){detail.location={module:match[1],line:Number(match[2]),column:Number(match[3])};break;}
  }
  facts.error=detail;save();
 };
 const watchdog=setTimeout(()=>{fail(Error('Fixed native deadline'));app.exit(1);},90000);
 function finish(code){
  if(finished)return;finished=true;clearTimeout(watchdog);abort.abort();
  try{if(access?.status().phase!=='off')access?.stop();surfaces?.dispose();}catch{}
  for(const v of views)try{if(!v.webContents.isDestroyed())v.webContents.close({waitForBeforeUnload:false});}catch{}
  try{if(win&&!win.isDestroyed())win.destroy();}catch{}
  app.exit(code);
 }
const googleURL='https://www.google.com/search?udm=50&q=fixture';
const deepseekURL='https://chat.deepseek.com/a/chat/s/mouse-native94-composer';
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
const deepseekBody=`<style>body{margin:12px;font:15px sans-serif}textarea{display:block;width:480px;height:80px}button{min-width:130px;height:34px}.attachment-preview img{width:180px;height:auto}#messages{max-height:170px;overflow:auto}.ds-message{white-space:pre-wrap}.ds-message img{width:60px;height:auto}</style>
<header data-account-id="native94-owned">DeepSeek owned composer fixture</header>
<main data-conversation-id="native94-owned"><div id="messages"></div>
<form data-composer><textarea aria-label="Message DeepSeek" placeholder="Message DeepSeek"></textarea><div id="preview"></div>
<button type="button" aria-label="Send message">Send</button></form></main>
<section id="native-input-probes" hidden>
<div><button id="native-click" type="button" aria-label="Native click probe">Native click probe</button>
<button id="native-hover" type="button" aria-label="Native hover probe">Native hover probe</button>
<button id="native-menu" type="button" aria-label="Native menu probe">Native menu probe</button>
<button id="native-double" type="button" aria-label="Native double probe">Native double probe</button></div>
<p><label><input id="native-checkbox" type="checkbox" aria-label="Native checkbox probe">Native checkbox probe</label></p>
<p><label><input id="native-radio-alpha" type="radio" name="native-choice" aria-label="Native radio alpha" checked>Native radio alpha</label>
<label><input id="native-radio-beta" type="radio" name="native-choice" aria-label="Native radio beta">Native radio beta</label></p>
<p><label>Native select probe <select id="native-select" aria-label="Native select probe"><option value="first">First option</option><option value="second">Second option</option><option value="third">Third option</option></select></label></p>
<p><label>Native edit probe <input id="native-edit" type="text" aria-label="Native edit probe" value="abcdef"></label></p>
</section>
<section id="native-stop-probes" hidden><button id="native-stop-capture" type="button">Native Stop capture probe</button>
<button id="native-stop-recovery" type="button">Native recovery probe</button></section>
<script>
 window.sent=0;window.pastes=0;window.sentReplies=[];
 window.nativeInputEvents=[];window.nativeClickCount=0;
 for(const node of document.querySelectorAll('#native-input-probes [id]')){
  for(const type of ['mousedown','mouseup','click','dblclick','contextmenu','mouseenter','keydown','keyup','input','change']){
   node.addEventListener(type,event=>{
    window.nativeInputEvents.push({target:node.id,type:event.type,trusted:event.isTrusted,
     button:Number.isInteger(event.button)?event.button:-1,detail:Number.isInteger(event.detail)?event.detail:0,
     key:typeof event.key==='string'?event.key:''});
    if(node.id==='native-menu'&&event.type==='contextmenu')event.preventDefault();
   });
  }
 }
 document.querySelector('#native-click').addEventListener('click',()=>window.nativeClickCount++);
 // Keep the exact original nodes and Document in this owned fixture. A reload,
 // replacement node, synthetic event, or click on an ancestor cannot pass.
 const stopDocument=document,stopButton=document.querySelector('#native-stop-capture'),
  recoveryButton=document.querySelector('#native-stop-recovery');
 let stopArmed=false,stopDown=null,stopDownCount=0,stopTargetClicks=0,stopDocumentClicks=0,stopWindowClicks=0,recoveryClicks=0;
 const recoveryEvents=[];
 stopButton.addEventListener('pointerdown',event=>{
  if(!stopArmed)return;
  stopDownCount++;stopButton.setPointerCapture(event.pointerId);
  stopDown={type:event.type,target:event.target===stopButton?'native-stop-capture':'other',trusted:event.isTrusted,
   pointerId:event.pointerId,pointerType:event.pointerType,button:event.button,buttons:event.buttons,
   captured:stopButton.hasPointerCapture(event.pointerId)};
 });
 stopButton.addEventListener('click',()=>{if(stopArmed)stopTargetClicks++;});
 document.addEventListener('click',()=>{if(stopArmed)stopDocumentClicks++;},true);
 window.addEventListener('click',()=>{if(stopArmed)stopWindowClicks++;},true);
 recoveryButton.addEventListener('click',()=>{if(stopArmed)recoveryClicks++;});
 for(const type of ['pointerdown','mousedown','pointerup','mouseup','click'])recoveryButton.addEventListener(type,event=>{
  if(stopArmed)recoveryEvents.push({type:event.type,target:event.target===recoveryButton?'native-stop-recovery':'other',
   trusted:event.isTrusted,button:event.button,buttons:event.buttons,detail:event.detail});
 });
 Object.defineProperty(window,'nativeStopProbe',{value:Object.freeze({
  arm(){if(stopArmed)throw Error('Stop probe already armed');stopArmed=true;return true;},
  read(){return {sameDocument:document===stopDocument,
   sameTarget:stopButton.isConnected&&document.querySelector('#native-stop-capture')===stopButton,
   sameRecovery:recoveryButton.isConnected&&document.querySelector('#native-stop-recovery')===recoveryButton,
   armed:stopArmed,downCount:stopDownCount,down:stopDown,
   captured:!!stopDown&&stopButton.hasPointerCapture(stopDown.pointerId),
   clicks:{target:stopTargetClicks,document:stopDocumentClicks,window:stopWindowClicks,recovery:recoveryClicks},
   recoveryEvents:recoveryEvents.slice()};}
 })});
 const input=document.querySelector('textarea'),preview=document.querySelector('#preview'),messages=document.querySelector('#messages');
 input.addEventListener('paste',event=>{
  const file=event.clipboardData.files[0];if(event.clipboardData.files.length!==1||file.type!=='image/png')return;
  event.preventDefault();window.pastes++;
  const chip=document.createElement('div');chip.className='attachment-preview';chip.dataset.attachment='native94';
  const img=new Image();img.src=URL.createObjectURL(file);chip.append(img);
  const remove=document.createElement('button');remove.type='button';remove.setAttribute('aria-label','Remove image');remove.textContent='Remove image';remove.onclick=()=>chip.remove();chip.append(remove);
  preview.replaceChildren(chip);
 });
 document.querySelector('form > button').addEventListener('click',()=>{
  const picture=preview.querySelector('img');if(!input.value&&!picture)return;
  const row=document.createElement('div');row.className='ds-message';row.dataset.role='user';row.dataset.messageAuthorRole='user';row.dataset.messageId='native94-'+(++window.sent);
  const text=document.createElement('div');text.dataset.messageText='';text.textContent=input.value;row.append(text);
  if(picture)row.append(picture.cloneNode());window.sentReplies.push({text:input.value,image:!!picture});
  messages.append(row);messages.scrollTop=messages.scrollHeight;input.value='';input.dispatchEvent(new Event('input',{bubbles:true}));preview.replaceChildren();
 });
</script>`;
const sources=Array.from({length:12},(_,i)=>'pane'+(i+1));
const rgb=i=>[36+(i%4)*52,44+Math.floor(i/4)*71,178-i*8];
const fixtures=new Map();
const urls=new Map();
for(const [i,id] of [...sources,'unshared','hidden','owner','google','deepseek'].entries()){
 const url=id==='google'?googleURL:id==='deepseek'?deepseekURL:id==='owner'?'https://chatgpt.com/c/69300000-0000-4000-8000-000000000001':'https://room-fixture.example/'+id;
 const content=id==='google'?googleBody:id==='deepseek'?deepseekBody:
  '<style>body{margin:0;background:rgb('+(i<12?rgb(i).join(','):'250,0,0')+')}canvas{position:fixed;inset:0;width:100%;height:100%;image-rendering:pixelated}button{position:relative;z-index:2}#probe{position:fixed;left:40%;top:45%;width:20%;height:25%;background:rgb('+(i<12?rgb(i).join(','):'250,0,0')+')}</style>'+
  '<canvas width="192" height="112"></canvas><div id="probe"></div><button>Fixture</button>'+
  '<script>const canvas=document.querySelector("canvas"),ctx=canvas.getContext("2d"),d=ctx.createImageData(192,112);let s='+(1234567+i*987653)+';for(let k=0;k<d.data.length;k+=4){s=(Math.imul(s,1664525)+1013904223)>>>0;d.data[k]=s&255;d.data[k+1]=(s>>>8)&255;d.data[k+2]=(s>>>16)&255;d.data[k+3]=255;}ctx.putImageData(d,0,0);</script>';
 fixtures.set(url,'<!doctype html><meta charset="utf-8"><title>'+id+'</title><link rel="icon" href="data:,"><body>'+content);
 urls.set(id,url);
}

async function main(){
 facts.stage='electron-version';
 assert.equal(process.versions.electron,'44.5.0');
 facts.stage='fixture-session';
 const ses=session.fromPartition('native-94-fixture',{cache:false});
 const requests=[];
 ses.setPermissionRequestHandler((_wc,_permission,cb)=>cb(false));
 ses.setPermissionCheckHandler(()=>false);
 facts.stage='fixture-protocol';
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
 facts.stage='fixture-window';
 win=new BrowserWindow({width:850,height:640,useContentSize:true,show:false,frame:false,
  webPreferences:{session:ses,contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false}});
 facts.stage='fixture-shell-load';
 await win.loadURL('data:text/html,<body style="background:%23ff00ff">excluded shell');
 const room={id:'r4',name:'Стол 4',layout:{tree:{},slots:{}}};
 const remote={id:'r5',name:'Стол 5',layout:{tree:{},slots:{}}};
 const bank={active:room.id,members:{},items:[room,remote],followPanel:true};
 const browser={win,privateMode:false,project:'test',session:ses,mouseDesktops:{bank,previews:{}},
  tabs:new Map(),providers:new Map(),panels:[],mouseRoundedPanes:true,mouseCanCaptureRoom:()=>true};
 facts.stage='fixture-surfaces';
 surfaces=browser.mouseDesktops.surfaces=new DesktopSurfaces({browser,bank,win,screen});
 const rectangles=[];
 const loads=[];
 facts.stage='fixture-views';
 for(const [i,[id,url]] of [...urls].entries()){
  const view=new WebContentsView({webPreferences:{session:ses,contextIsolation:true,nodeIntegration:false,
   sandbox:true,backgroundThrottling:false}});
  views.push(view);view.setVisible(false);win.contentView.addChildView(view);
  const read=view.webContents.capturePage.bind(view.webContents);
  view.webContents.capturePage=async(rect,settings)=>{
   const row={page:id,rect:{...rect},started:performance.now(),phase:facts.stage};facts.reads.push(row);readActive++;
   try{
    const pending=read(rect,settings);
    // Deliver the real grant's queued status layout after native readback was
    // issued, deterministically exercising the actual status/render race.
    flushLayouts();
    if(mutateRead){const action=mutateRead;mutateRead=null;action();}
    const image=await pending;
    row.elapsedMs=Math.round(performance.now()-row.started);delete row.started;
    row.empty=image.isEmpty();row.scales=image.getScaleFactors();row.dimensions=row.scales.map(scale=>({scale,...image.getSize(scale)}));
    return image;
   }finally{readActive--;}
  };
  view.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  if(id==='owner')for(const method of ['executeJavaScript','executeJavaScriptInIsolatedWorld']){
   const original=view.webContents[method].bind(view.webContents);
   view.webContents[method]=(...args)=>{sourceScriptCalls++;return original(...args);};
  }
  const owner=id==='google'||id==='owner'||id==='deepseek'?remote:room;
  bank.members[id]=owner.id;owner.layout.slots[id]=id;
  const tab={id,view,visible:false,project:'test',navigationEpoch:0};
  browser.tabs.set(id,tab);
  loads.push(view.webContents.loadURL(url).then(()=>{
   assert.equal(view.webContents.getURL(),url);tab.siteColorDocument=url;
  }));
  if(i<12)rectangles.push({id,x:24+(i%4)*180,y:24+(Math.floor(i/4)+(i<4?0:1))*112,width:180,height:112,roundBottom:12});
 }
 remote.layout.aiId='owner';
 rectangles[0]={...rectangles[0],x:12,width:192,clip:{x:24,y:24,width:180,height:112}};
 // The bright red excluded pane occupies the entire second row.
 rectangles.push({id:'unshared',x:24,y:136,width:720,height:112});
 const layout=panels=>BrowserWorkspace.prototype.layout.call(browser,panels);
 let queuedLayouts=0;
 const emit=()=>{if(access?.status().phase==='reading'){facts.phaseLayouts.readingEmits++;queuedLayouts++;}};
 flushLayouts=()=>{while(queuedLayouts){queuedLayouts--;facts.phaseLayouts.applied++;if(readActive)facts.phaseLayouts.duringRead++;layout(browser.panels);}};
 facts.stage='fixture-initial-layout';
 layout(rectangles);
 facts.stage='fixture-show';
 win.show();
 facts.stage='fixture-loads';
 await Promise.all(loads);
 assert.equal(requests.length,urls.size);
 const wc=id=>browser.tabs.get(id).view.webContents;
 const ready=id=>wc(id).executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
 facts.stage='fixture-paint';
 await Promise.all(sources.map(ready));
 await delay(120);
 const approvals=[];
 const options={scope:'selected',ids:[...sources,'hidden','google','deepseek'],control:true,aiId:'owner'};
 facts.stage='source-selection-denial';
 // Explicit selected scopes reject an initiating chat, rather than silently
 // narrowing an invalid selection. Prove the denial before the valid grant.
 assert.throws(()=>grant({browser,options:{...options,ids:[...options.ids,'owner']},
  valid:()=>!abort.signal.aborted,emit:()=>{},direct:true,live:true}),{name:'Error',message:'Window unavailable'});
 assert.equal(sourceScriptCalls,0);assert.equal(facts.reads.length,0);
 facts.stage='fixture-grant';
 access=grant({browser,options,valid:()=>!abort.signal.aborted,emit,direct:true,live:true,
  approve:async detail=>{approvals.push(detail.action);return true;},
  extras:{list:()=>[],signal:abort.signal,deadline:()=>Date.now()+30000,record:()=>{}}});
 const invoke=async(name,args)=>{const result=await access.invoke(name,args);flushLayouts();return result;};
 facts.stage='scope-list';
 const list=await invoke('list_windows',{});
 assert.equal(list.failed,false,list.text);assert.doesNotMatch(list.text,/unshared|owner/);
 facts.guards.scopeAndSourceExcluded=true;
 const handles={};
 for(const line of list.text.split('\n')){
  const [id,,title]=line.split(' · ');if(title)handles[title]=id;
 }
 const targets=async id=>{
  assert.ok(handles[id],id+' missing from '+list.text);
  const reply=await invoke('window_controls',{window:handles[id]});
  assert.equal(reply.failed,false,reply.text);return reply.text;
 };
 const pick=async(id,pattern,kind='click',value)=>{
  const text=await targets(id),matches=text.split('\n').filter(line=>pattern.test(line));
  assert.equal(matches.length,1,text);
  return {window:handles[id],action:kind,target:matches[0].split(' · ')[0],...(value===undefined?{}:{value})};
 };
 const run=async step=>{
  const reply=await invoke('act_on_window',step);
  assert.equal(reply.failed,false,reply.text);return reply.text;
 };
 const shot=/Снимок комнаты · Комната 4/;
 facts.stage='hidden-denial';
 assert.doesNotMatch(await targets('hidden'),shot);
 facts.guards.hiddenDenied=true;
 facts.stage='read-only-denial';
 const readOnly=grant({browser,options:{...options,control:false},valid:()=>true,emit:()=>{},direct:true,live:true});
 assert.equal((await readOnly.invoke('window_controls',{window:handles.pane1})).failed,true);readOnly.stop();
 facts.guards.readOnlyDenied=true;
 facts.stage='stale-document-denial';
 const stale=await pick('pane1',shot);
 browser.tabs.get('pane12').navigationEpoch++;
 assert.equal((await invoke('act_on_window',stale)).failed,true);
 assert.deepEqual(approvals,[]);
 assert.equal(facts.reads.length,0);facts.guards.staleDocumentDenied=true;
 const step=await pick('pane1',shot),started=performance.now();
 facts.stage='capture';const beforeReads=facts.reads.length,beforeLayouts=facts.phaseLayouts.duringRead;
 const result=await invoke('act_on_window',step),elapsed=Math.round(performance.now()-started),receipt=result.text;
 assert.equal(result.failed,false,receipt);assert.ok(result.preview);assert.equal(result.preview.mimeType,'image/png');
 const preview=Buffer.from(result.preview.data,'base64');assert.ok(preview.length<=262144);
 const previewImage=nativeImage.createFromBuffer(preview),previewSize=previewImage.getSize();
 assert.ok(!previewImage.isEmpty()&&previewSize.width<=1024&&previewSize.height<=1024);
 assert.equal(facts.reads.length-beforeReads,12);assert.ok(facts.phaseLayouts.duringRead>beforeLayouts);
 assert.deepEqual(facts.reads.slice(beforeReads).map(row=>row.page),sources);
 assert.deepEqual(facts.reads[beforeReads].rect,{x:12,y:0,width:180,height:112});
 fs.writeFileSync('room-capture-preview.png',preview);
 facts.capture={windows:12,nativeReads:12,elapsedMs:elapsed,budgetMs:CAPTURE_MS,scale:surfaces.scaleFactor(),
  statusRelayoutsDuringCapture:facts.phaseLayouts.duringRead-beforeLayouts,
  preview:{file:'room-capture-preview.png',sha256:sha(preview),bytes:preview.length,...previewSize}};save();
 assert.match(receipt,/PNG 720×448/);
 assert.match(receipt,/В кадре окон: 12/);
 console.log('MOUSE_694_ROOM_CAPTURE',{elapsedMs:elapsed,budgetMs:CAPTURE_MS,pages:12,screenScale:surfaces.scaleFactor()});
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
  return {pastes:window.pastes,sent:window.sent,width:c.width,height:c.height,gap:read(360,170),corner:read(0,111),
   colors:Array.from({length:12},(_,i)=>read((i%4)*180+90,(Math.floor(i/4)+(i<4?0:1))*112+60))};
 })()`);
 assert.deepEqual([decoded.pastes,decoded.sent,decoded.width,decoded.height],[1,0,720,448]);
 const fullBase64=await google.executeJavaScript(`(async()=>{const blob=await (await fetch(document.querySelector('#preview img').src)).blob();return new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(blob);});})()`);
 const full=Buffer.from(fullBase64,'base64');fs.writeFileSync('room-capture-local.png',full);
 facts.capture.full={file:'room-capture-local.png',sha256:sha(full),bytes:full.length,width:decoded.width,height:decoded.height};
 facts.capture.gap=decoded.gap;facts.capture.colors=decoded.colors;facts.capture.corner=decoded.corner;
 assert.ok(full.length>262144,'Dense native fixture requires bounded preview resampling');
 assert.ok(previewSize.width<decoded.width&&previewSize.height<decoded.height);
 assert.deepEqual(decoded.gap,[242,242,242,255]);
 assert.deepEqual(decoded.corner,[242,242,242,255]);
 for(const [i,pixel] of decoded.colors.entries()){
  assert.ok([...rgb(i),255].every((value,k)=>Math.abs(value-pixel[k])<=3),'Unexpected pane '+(i+1)+' pixels '+pixel);
 }
 const bitmap=previewImage.toBitmap(),probe=(x,y)=>{
  const offset=(Math.floor(y*previewSize.height/448)*previewSize.width+Math.floor(x*previewSize.width/720))*4;
  return [bitmap[offset+2],bitmap[offset+1],bitmap[offset],bitmap[offset+3]];
 };
 const previewColors=sources.map((_,i)=>probe((i%4)*180+90,(Math.floor(i/4)+(i<4?0:1))*112+60));
 const previewGap=probe(360,170);assert.deepEqual(previewGap,[242,242,242,255]);
 for(const [i,pixel] of previewColors.entries())assert.ok([...rgb(i),255].every((value,k)=>Math.abs(value-pixel[k])<=3));
 facts.capture.preview.colors=previewColors;facts.capture.preview.gap=previewGap;
 const send=await pick('google',/Google AI · Отправить только это проверенное изображение/);
 await run(send);
 assert.equal((await invoke('act_on_window',send)).failed,true);
 assert.equal(await google.executeJavaScript('window.sent'),1);
 assert.deepEqual(approvals,['copy','type','send']);
 facts.delivery={pastes:decoded.pastes,sends:1,repeatedSendDenied:true,approvals:[...approvals]};
 browser.tabs.get('pane12').navigationEpoch++;
 assert.doesNotMatch(await targets('google'),/Вставить PNG/);
 facts.guards.staleTransferDenied=true;
 bank.active=room.id;layout(rectangles);await Promise.all(sources.map(ready));
 // The area command crops the same permitted native composition. Paste the
 // resulting PNG into a real isolated WebContents composer and inspect those
 // exact delivered pixels, then exercise the durable input/send/clear path.
 facts.stage='capture-region';
 const beforeRegion=facts.reads.length;
 const region=await invoke('act_on_window',await pick('pane1',/Снимок области комнаты/,'type','[0,0,50,100]'));
 assert.equal(region.failed,false,region.text);assert.match(region.text,/PNG 360×448/);
 assert.equal(region.preview,undefined);assert.equal(facts.reads.length-beforeRegion,12);
 assert.deepEqual(facts.reads.slice(beforeRegion).map(row=>row.page),sources);
 bank.active=remote.id;layout([{id:'deepseek',x:14,y:24,width:780,height:560}]);await ready('deepseek');
 const deepseek=wc('deepseek');
 const editor=()=>deepseek.executeJavaScript('document.querySelector("textarea").value');
 const replies=()=>deepseek.executeJavaScript('window.sentReplies');
 const type=async value=>run(await pick('deepseek',/ · type · Mouse · Message DeepSeek$/,'type',value));
 const paste=async()=>run(await pick('deepseek',/Вставить PNG 360×448.*Message DeepSeek/));
 const sendDraft=async()=>{
  const step=await pick('deepseek',/Mouse · Отправить проверенный черновик в этот чат$/);
  const receipt=await run(step);assert.match(receipt,/Новое сообщение появилось в истории этого чата/);
  const before=await deepseek.executeJavaScript('window.sent');
  assert.equal((await invoke('act_on_window',step)).failed,true);
  assert.equal(await deepseek.executeJavaScript('window.sent'),before);
 };
 facts.stage='composer-text';
 const longText=Array.from({length:140},(_,i)=>'Строка '+(i+1)+' — точный многострочный текст Mouse94.').join('\n');
 assert.ok(longText.length>4000&&longText.length<20000);
 await type(longText);assert.equal(await editor(),longText);await sendDraft();
 assert.deepEqual(await replies(),[{text:longText,image:false}]);
 facts.stage='composer-image-text';
 await paste();
 const cropped=await deepseek.executeJavaScript(`(async()=>{
  const img=document.querySelector('#preview img');await img.decode();
  const c=document.createElement('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);
  const read=(x,y)=>Array.from(ctx.getImageData(x,y,1,1).data),indices=[0,1,4,5,8,9];
  const bytes=await (await fetch(img.src)).blob(),base64=await new Promise(resolve=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.readAsDataURL(bytes);});
  return {base64,width:c.width,height:c.height,gap:read(180,170),corner:read(0,111),colors:indices.map(i=>read((i%4)*180+90,(Math.floor(i/4)+(i<4?0:1))*112+60))};
 })()`);
 const croppedBytes=Buffer.from(cropped.base64,'base64');fs.writeFileSync('room-capture-region.png',croppedBytes);
 assert.deepEqual([cropped.width,cropped.height],[360,448]);
 assert.deepEqual(cropped.gap,[242,242,242,255]);assert.deepEqual(cropped.corner,[242,242,242,255]);
 for(const [index,pixel] of cropped.colors.entries())assert.ok([...rgb([0,1,4,5,8,9][index]),255].every((value,k)=>Math.abs(value-pixel[k])<=3));
 facts.region={selection:[0,0,50,100],nativeReads:12,
  full:{file:'room-capture-region.png',bytes:croppedBytes.length,sha256:sha(croppedBytes),width:360,height:448},
  gap:cropped.gap,corner:cropped.corner,colors:cropped.colors};
 const withImage='Текст вместе с PNG.\nВторая строка без потери переноса.';
 await type(withImage);assert.equal(await editor(),withImage);await sendDraft();
 assert.deepEqual(await replies(),[{text:longText,image:false},{text:withImage,image:true}]);
 facts.stage='composer-image-only';
 await paste();await sendDraft();
 assert.deepEqual(await replies(),[{text:longText,image:false},{text:withImage,image:true},{text:'',image:true}]);
 facts.stage='composer-clear';
 const unsent='Неотправленный черновик.\nВложение можно убрать отдельно.';
 await type(unsent);await paste();
 await run(await pick('deepseek',/Mouse · Удалить неотправленное вложение №1$/));
 assert.equal(await editor(),unsent);assert.equal(await deepseek.executeJavaScript('document.querySelectorAll("#preview img").length'),0);
 await run(await pick('deepseek',/Mouse · Очистить неотправленный текст$/));assert.equal(await editor(),'');
 await paste();await type(unsent);
 await run(await pick('deepseek',/Mouse · Очистить весь неотправленный черновик$/));
 assert.equal(await editor(),'');assert.equal(await deepseek.executeJavaScript('document.querySelectorAll("#preview img").length'),0);
 assert.equal(await deepseek.executeJavaScript('window.sent'),3);
 facts.composer={fixtureSite:'DeepSeek',textLength:longText.length,textSha256:sha(Buffer.from(longText)),
  textEcho:true,textAndImageEcho:true,imageOnlyEcho:true,sends:3,repeatedSendDenied:true,
  clearText:true,removeAttachment:true,clearAll:true};
 // Exercise ordinary page controls through the same MCP handles. The owned
 // page records browser-delivered events; a DOM .click() or dispatchEvent()
 // cannot substitute for trusted input from the installed WebContents.
 facts.stage='native-input';
 await deepseek.executeJavaScript(`document.querySelector('main').hidden=true;document.querySelector('#native-input-probes').hidden=false;true`);
 await ready('deepseek');win.focus();
 const nativeState=()=>deepseek.executeJavaScript(`({events:window.nativeInputEvents.slice(),state:{
  clicks:window.nativeClickCount,checkbox:document.querySelector('#native-checkbox').checked,
  radioAlpha:document.querySelector('#native-radio-alpha').checked,radioBeta:document.querySelector('#native-radio-beta').checked,
  selected:document.querySelector('#native-select').value,selectedIndex:document.querySelector('#native-select').selectedIndex,
  edit:document.querySelector('#native-edit').value}})`);
 const nativeSteps=[];
 facts.nativeInput={fixtureSite:'DeepSeek',steps:nativeSteps,
  sendsBefore:await deepseek.executeJavaScript('window.sent'),sendsAfter:await deepseek.executeJavaScript('window.sent')};
 const nativeStep=async(name,pattern,kind='click',value)=>{
  facts.stage='native-input-'+name;
  await deepseek.executeJavaScript('window.nativeInputEvents=[];true');
  const step=await pick('deepseek',pattern,kind,value),reply=await invoke('act_on_window',step);
  await ready('deepseek');
  const observed=await nativeState();
  const row={name,...observed,repeatedDenied:false};nativeSteps.push(row);
  facts.nativeInput.sendsAfter=await deepseek.executeJavaScript('window.sent');save();
  assert.equal(reply.failed,false,reply.text);
  assert.ok(observed.events.length>0&&observed.events.every(event=>event.trusted===true),'Untrusted or missing native events');
  assert.equal((await invoke('act_on_window',step)).failed,true);
  assert.deepEqual(await nativeState(),observed,'A consumed input handle delivered a duplicate event');
  row.repeatedDenied=true;save();return row;
 };
 const hasEvent=(row,target,type)=>row.events.some(event=>event.target===target&&event.type===type&&event.trusted===true);
 const click=await nativeStep('click',/ · click · Native click probe$/);
 assert.equal(click.state.clicks,1);
 for(const type of ['mousedown','mouseup','click'])assert.ok(hasEvent(click,'native-click',type));
 const checked=await nativeStep('checkbox-on',/ · click · Native checkbox probe$/);
 assert.equal(checked.state.checkbox,true);assert.ok(hasEvent(checked,'native-checkbox','change'));
 const unchecked=await nativeStep('checkbox-off',/ · click · Native checkbox probe$/);
 assert.equal(unchecked.state.checkbox,false);assert.ok(hasEvent(unchecked,'native-checkbox','change'));
 const radio=await nativeStep('radio',/ · click · Native radio beta$/);
 assert.equal(radio.state.radioAlpha,false);assert.equal(radio.state.radioBeta,true);
 assert.ok(hasEvent(radio,'native-radio-beta','change'));
 const chosen=await nativeStep('select',/ · click · Mouse · Выбрать «Second option» · Native select probe$/);
 assert.equal(chosen.state.selected,'second');assert.equal(chosen.state.selectedIndex,1);
 assert.ok(hasEvent(chosen,'native-select','input'));assert.ok(hasEvent(chosen,'native-select','change'));
 const hover=await nativeStep('hover',/ · click · Mouse · Навести на · Native hover probe$/);
 assert.ok(hasEvent(hover,'native-hover','mouseenter'));
 const context=await nativeStep('context-menu',/ · click · Mouse · Контекстное меню · Native menu probe$/);
 assert.ok(hasEvent(context,'native-menu','contextmenu'));
 const double=await nativeStep('double-click',/ · click · Mouse · Двойной клик · Native double probe$/);
 assert.ok(hasEvent(double,'native-double','dblclick'));
 const end=await nativeStep('edit-end',/ · type · Mouse · Клавиша в поле · Native edit probe$/,'type','End');
 assert.ok(hasEvent(end,'native-edit','keydown'));assert.equal(end.state.edit,'abcdef');
 const erase=await nativeStep('edit-backspace',/ · type · Mouse · Клавиша в поле · Native edit probe$/,'type','Backspace');
 assert.ok(hasEvent(erase,'native-edit','keydown'));assert.ok(hasEvent(erase,'native-edit','input'));
 assert.equal(erase.state.edit,'abcde');assert.equal(await deepseek.executeJavaScript('window.sent'),3);
 facts.nativeInput.sendsAfter=await deepseek.executeJavaScript('window.sent');save();
 console.log('MOUSE_694_NATIVE_INPUT_OK',{steps:nativeSteps.length,trusted:true});
 bank.active=room.id;layout(rectangles);await Promise.all(sources.map(ready));
 // Every rejection below happens around a genuine capturePage promise. No
 // replacement bitmap or successful negative action is manufactured.
 for(const [name,change] of [
  ['moveABA',()=>{layout(rectangles.map(p=>p.id==='pane2'?{...p,x:p.x+3}:p));layout(rectangles);} ],
  ['visibilityABA',()=>{layout([]);layout(rectangles);} ],
  ['maskABA',()=>{layout(rectangles.map(p=>p.id==='pane2'?{...p,roundBottom:0}:p));layout(rectangles);} ],
  ['orderABA',()=>{const root=browser.tabs.get('pane2').view,index=win.contentView.children.indexOf(root);win.contentView.removeChildView(root);win.contentView.addChildView(root);layout(rectangles);win.contentView.removeChildView(root);win.contentView.addChildView(root,index);layout(rectangles);} ],
  ['detachABA',()=>{const page=browser.tabs.get('pane1'),parent=page.clipView;parent.removeChildView(page.view);layout(rectangles);parent.addChildView(page.view);layout(rectangles);} ]
 ]){
  facts.stage=name;const target=await pick('pane1',shot);mutateRead=change;
  const reply=await invoke('act_on_window',target);
  assert.equal(reply.failed,true);assert.equal(reply.preview,undefined);
  assert.match(reply.text,/presentation-changed/);
  while(readActive)await delay(10);
  assert.equal(surfaces.activeCaptures,0);
  assert.equal(browser.mouseRoomPresentationObserver,undefined);
  facts.guards[name]=true;save();
 }
 for(const [name,change,restore] of [
  ['privateDenied',()=>browser.privateMode=true,()=>browser.privateMode=false],
  ['lockDenied',()=>surfaces.locked=true,()=>surfaces.locked=false]
 ]){
  facts.stage=name;const target=await pick('pane1',shot),before=facts.reads.length;
  change();try{const reply=await invoke('act_on_window',target);assert.equal(reply.failed,true);assert.equal(reply.preview,undefined);}
  finally{restore();}
  assert.equal(facts.reads.length,before);facts.guards[name]=true;
 }
 // Stop must be last: revoke the actual MCP grant while its real native
 // mouseDown is held and the exact owned button has captured that pointer.
 facts.stage='native-input-stop-capture';
 bank.active=remote.id;layout([{id:'deepseek',x:14,y:24,width:780,height:560}]);
 await deepseek.executeJavaScript(`document.querySelector('#native-input-probes').hidden=true;document.querySelector('#native-stop-probes').hidden=false;window.nativeStopProbe.arm()`);
 await ready('deepseek');win.focus();
 const stopWC=deepseek,stopFrame=stopWC.mainFrame,stopURL=stopWC.getURL(),stopEpoch=browser.tabs.get('deepseek').navigationEpoch,
  stopProcess=stopFrame.processId,stopRoute=stopFrame.routingId,originalSend=stopWC.sendInputEvent;
 const identity=()=>({webContentsId:stopWC.id,processId:stopWC.mainFrame.processId,routingId:stopWC.mainFrame.routingId,
  navigationEpoch:browser.tabs.get('deepseek').navigationEpoch,
  sameWebContents:wc('deepseek')===stopWC&&!stopWC.isDestroyed(),
  sameFrame:stopWC.mainFrame===stopFrame&&!stopFrame.detached&&stopFrame.processId===stopProcess&&stopFrame.routingId===stopRoute,
  sameURL:!stopWC.isLoadingMainFrame()&&stopWC.getURL()===stopURL});
 const assertNative=()=>{
  const actual=identity();assert.equal(actual.sameWebContents,true);assert.equal(actual.sameFrame,true);assert.equal(actual.sameURL,true);
  assert.equal(actual.navigationEpoch,stopEpoch);assert.equal(stopWC.getZoomFactor(),1);return actual;
 };
 const stopState=async()=>{
  assertNative();const value=await stopWC.executeJavaScript('window.nativeStopProbe.read()');assertNative();
  assert.equal(value.sameDocument,true);assert.equal(value.sameTarget,true);assert.equal(value.sameRecovery,true);assert.equal(value.armed,true);
  return value;
 };
 const waitState=async ready=>{
  const until=Date.now()+3000;let value;
  do{value=await stopState();if(ready(value))return value;await delay(10);}while(Date.now()<until);
  assert.fail('Native Stop probe did not observe the required event');
 };
 const recordInput=input=>({type:input.type,x:input.x,y:input.y,button:input.button||'',clickCount:input.clickCount||0,
  modifiers:Array.isArray(input.modifiers)?[...input.modifiers]:null,stopped:!access.usable()});
 const cancellation=facts.nativeInput.cancellation={fixtureTarget:'native-stop-capture',identity:assertNative(),
  nativeDispatches:[],beforeStop:null,stop:null,actionFailed:false,repeatedDenied:false,afterStop:null,afterReplay:null,recovery:null};
 const zeroClicks={target:0,document:0,window:0,recovery:0};
 assert.deepEqual((await stopState()).clicks,zeroClicks);assert.equal(access.usable(),true);
 const cancelStep=await pick('deepseek',/ · click · Native Stop capture probe$/);
 let stopCalls=0;
 stopWC.sendInputEvent=async function(input){
  assert.equal(this,stopWC);assertNative();
  const entry=recordInput(input);
  await originalSend.call(stopWC,input);cancellation.nativeDispatches.push(entry);assertNative();
  if(input.type==='mouseDown'){
   const value=await waitState(value=>value.downCount===1&&value.captured===true);
   assert.deepEqual(value.clicks,zeroClicks);assert.equal(value.down.trusted,true);assert.equal(value.down.target,'native-stop-capture');
   assert.equal(value.down.type,'pointerdown');assert.equal(value.down.pointerType,'mouse');
   assert.equal(value.down.button,0);assert.equal(value.down.buttons,1);assert.equal(value.down.captured,true);
   cancellation.beforeStop=value;
   const stopped={calls:++stopCalls,usableBefore:access.usable(),phaseBefore:access.status().phase};
   assert.equal(stopped.calls,1);assert.equal(stopped.usableBefore,true);assert.equal(stopped.phaseBefore,'reading');
   access.stop();
   stopped.usableAfter=access.usable();stopped.phaseAfter=access.status().phase;cancellation.stop=stopped;save();
   assert.equal(stopped.usableAfter,false);assert.equal(stopped.phaseAfter,'off');
  }
 };
 try{
  const reply=await invoke('act_on_window',cancelStep);cancellation.actionFailed=reply.failed===true;
  assert.equal(cancellation.actionFailed,true);assert.equal(stopCalls,1);
  cancellation.afterStop=await waitState(value=>value.captured===false);
  assert.equal(cancellation.afterStop.downCount,1);assert.deepEqual(cancellation.afterStop.clicks,zeroClicks);
  const sentCount=cancellation.nativeDispatches.length;
  cancellation.repeatedDenied=(await invoke('act_on_window',cancelStep)).failed===true;
  assert.equal(cancellation.repeatedDenied,true);assert.equal(cancellation.nativeDispatches.length,sentCount);
  cancellation.afterReplay=await stopState();assert.deepEqual(cancellation.afterReplay,cancellation.afterStop);
  assert.deepEqual(cancellation.nativeDispatches.map(row=>row.type),['mouseMove','mouseDown','mouseMove']);
  assert.deepEqual(cancellation.nativeDispatches[2],{type:'mouseMove',x:-1,y:-1,button:'',clickCount:0,modifiers:[],stopped:true});
 }finally{stopWC.sendInputEvent=originalSend;}
 // Independent owner-fixture input after Stop proves no held button remains.
 // It deliberately uses the original WebContents method, not another MCP act.
 const recovery=cancellation.recovery={route:'owned-fixture-original-webcontents',nativeDispatches:[],observed:null,identity:null};
 const recoveryPoint=await stopWC.executeJavaScript(`(()=>{const n=document.querySelector('#native-stop-recovery'),r=n.getBoundingClientRect(),x=Math.round(r.x+r.width/2),y=Math.round(r.y+r.height/2);if(document.elementFromPoint(x,y)!==n)throw Error('Recovery target covered');return {x,y};})()`);
 assertNative();
 for(const input of [{type:'mouseMove',...recoveryPoint,modifiers:[]},
  {type:'mouseDown',...recoveryPoint,button:'left',clickCount:1},{type:'mouseUp',...recoveryPoint,button:'left',clickCount:1}]){
  assertNative();await originalSend.call(stopWC,input);recovery.nativeDispatches.push(recordInput(input));await stopState();
 }
 recovery.observed=await waitState(value=>value.clicks.recovery===1);recovery.identity=assertNative();
 assert.equal(access.usable(),false);assert.equal(access.status().phase,'off');assert.equal(stopCalls,1);
 assert.equal(recovery.observed.captured,false);assert.equal(recovery.observed.downCount,1);
 assert.deepEqual(recovery.observed.clicks,{target:0,document:1,window:1,recovery:1});
 const recoveryClicks=recovery.observed.recoveryEvents.filter(event=>event.type==='click');
 assert.equal(recoveryClicks.length,1);assert.deepEqual(recoveryClicks[0],{type:'click',target:'native-stop-recovery',trusted:true,button:0,buttons:0,detail:1});
 assert.deepEqual(recovery.observed.recoveryEvents.map(event=>event.type),['pointerdown','mousedown','pointerup','mouseup','click']);
 assert.ok(recovery.observed.recoveryEvents.every(event=>event.trusted===true));
 assert.deepEqual(recovery.identity,cancellation.identity);save();
 console.log('MOUSE_694_NATIVE_STOP_CAPTURE_OK',{nativeStopCalls:stopCalls,ancestorClicks:0,recoveryClicks:1});
 assert.equal(sourceScriptCalls,0);assert.ok(facts.reads.every(row=>sources.includes(row.page)));
 facts.delivery.sourceScriptCalls=sourceScriptCalls;
 assert.equal(requests.length,urls.size);
}


 try{await main();facts.passed=true;facts.stage='complete';save();console.log('MOUSE_694_ROOM_CAPTURE_NATIVE_PASS');finish(0);}
 catch(error){fail(error);console.error('MOUSE_694_ROOM_CAPTURE_NATIVE_FAIL',facts.stage,error?.reason||error?.name||'Error');finish(1);}
};
