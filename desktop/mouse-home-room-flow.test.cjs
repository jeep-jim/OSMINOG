'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const z=require('node:zlib');
const {grant}=require('./mouse-home-mcp.cjs');
const {DesktopSurfaces}=require('./mouse-surfaces.cjs');
const capture=require('./mouse-home-capture.cjs');

// Linux CI substitutes electron's native bitmap bridge and the remote site.
// Real grant, controls, capture geometry, PNG bytes, preview, recipient and Send.
function encode(data,{width,height}){
 const chunk=(name,body)=>{
   const result=Buffer.alloc(12+body.length);
   result.writeUInt32BE(body.length);result.write(name,4);body.copy(result,8);
   result.writeUInt32BE(z.crc32(result.subarray(4,-4)),result.length-4);
   return result;
 };
 const h=Buffer.alloc(13);h.writeUInt32BE(width);h.writeUInt32BE(height,4);h[8]=8;h[9]=6;
 const pixels=Buffer.alloc((width*4+1)*height);
 for(let y=0;y<height;y++)data.copy(pixels,y*(width*4+1)+1,y*width*4,(y+1)*width*4);
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',z.deflateSync(pixels)),chunk('IEND',Buffer.alloc(0))]);
}
test('87 Room 4 -> exact Google AI attachment -> separate owner-authorized send; grant revocation invalidates all contributors',
 {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 const original=capture.captureRoom;
 t.mock.method(capture,'captureRoom',opts=>original(opts,{createFromBitmap:(data,size)=>({toPNG:()=>encode(data,size)})}));
 const room={id:'r4',name:'Стол 4',layout:{tree:{},slots:{}}},remote={id:'r5',name:'Стол 5',layout:{slots:{}}};
 const bank={active:room.id,members:{},items:[room,remote],followPanel:true};
 const session={},win={contentView:{children:[]},isVisible:()=>true,isMinimized:()=>false,isDestroyed:()=>false,getContentSize:()=>[820,680]};
 const browser={project:'test',privateMode:false,tabs:new Map(),session,win,mouseDesktops:{bank,previews:{}},
    panels:[],layoutPages:new Set(),mouseCanCaptureRoom:()=>true};
 const surfaces=browser.mouseDesktops.surfaces=new DesktopSurfaces({browser,bank,win,screen:{getAllDisplays:()=>[{scaleFactor:1}]}});
 t.after(()=>surfaces.dispose());
 const seen=[],approvals=[],abort=new AbortController();
 const editor='<header data-account-id="test"><span role="tab" aria-selected="true">Режим ИИ</span></header>'+
 '<main data-conversation-id="fixture"><form data-composer><textarea placeholder="Задайте вопрос"></textarea><div id="preview"></div>'+
 '<button type="button" aria-label="Отправить" disabled>Отправить</button></form></main>'+
 '<script>window.sent=0;const btn=document.querySelector("button");btn.onclick=()=>sent++;document.querySelector("textarea").onpaste=e=>{e.preventDefault();'+
 'const img=new Image();img.onload=()=>btn.disabled=false;img.src=URL.createObjectURL(e.clipboardData.files[0]);document.querySelector("#preview").append(img);}</script>';
 let google;
 for(const [i,id] of ['left','unshared','right','hidden','google'].entries()){
   const url=id==='google'?'https://www.google.com/search?udm=50&q=test':'https://example.org/'+id;
   const page=await host.newPage();
   await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><body>'+(id==='google'?editor:'<button>Fixture</button>')}));
   await page.goto(url);
   if(id==='google')google=page;
   const cdp=await page.context().newCDPSession(page),{frameTree}=await cdp.send('Page.getFrameTree');
   const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'room-test'});
   const wc={session,mainFrame:{processId:1,routingId:i+2},getURL:()=>url,getTitle:()=>id,
      isDestroyed:()=>false,isLoadingMainFrame:()=>false,
      executeJavaScriptInIsolatedWorld:async(world,[{code}])=>{
       await page.bringToFront();
       const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true,awaitPromise:true});
       if(r.exceptionDetails)throw Error('DOM evaluation failed');
       return r.result.value;
      },
      capturePage:async r=>{seen.push(id);return {isEmpty:()=>false,getScaleFactors:()=>[1],getSize:()=>({width:r.width,height:r.height}),
        toBitmap:()=>Buffer.alloc(r.width*r.height*4,Buffer.from([i*60,10,30,255]))};}};
   const bounds={x:i*120,y:60,width:120,height:80},view={webContents:wc,getVisible:()=>true,getBounds:()=>bounds};
   const tab={id,view,bounds,project:'test',siteColorDocument:url,visible:i<3,captureGeometry:{clip:bounds,roundBottom:0}};
   const owner=id==='google'?remote:room;
   bank.members[id]=owner.id;owner.layout.slots[id]=id;browser.tabs.set(id,tab);
   if(tab.visible){win.contentView.children.push(view);browser.panels.push({id,...bounds});browser.layoutPages.add(tab);}
 }
 const options={scope:'selected',ids:['left','right','hidden','google'],control:true,aiId:'owner'};
 const make=opts=>grant({browser,options:opts,valid:()=>true,emit:()=>{},direct:true,live:true,
   approve:async detail=>{approvals.push(detail.action);return true;},
   extras:{list:()=>[],signal:abort.signal,deadline:()=>Date.now()+30000,record:()=>{}}});
 const access=make(options);
 t.after(()=>{abort.abort();access.stop();});
 const list=(await access.invoke('list_windows',{})).text;
 assert.doesNotMatch(list,/unshared/);
 const handles={};
 for(const line of list.split('\n')){const [id,,title]=line.split(' · ');handles[title]=id;}
 const targets=async id=>access.invoke('window_controls',{window:handles[id]});
 const pick=async (id,re)=>{
  const r=await targets(id);
  assert.equal(r.failed,false,r.text);
  const matches=r.text.split('\n').filter(s=>re.test(s));assert.equal(matches.length,1,r.text);
  return {window:handles[id],action:'click',target:matches[0].split(' · ')[0]};
 };
 let returnedPreview;
 const run=async (id,re)=>{
  const r=await access.invoke('act_on_window',await pick(id,re));
  if(r.preview)returnedPreview=r.preview;
  assert.equal(r.failed,false,r.text);return r.text;
 };
 const shot=/Снимок комнаты · Комната 4/;
 assert.doesNotMatch((await targets('hidden')).text,shot);
 assert.doesNotMatch((await targets('google')).text,shot);
 const reader=make({...options,control:false});
 assert.equal((await reader.invoke('window_controls',{window:handles.left})).failed,true);reader.stop();
 const stale=await pick('left',shot);browser.tabs.get('right').navigationEpoch=1;
 assert.equal((await access.invoke('act_on_window',stale)).failed,true);assert.deepEqual(seen,[]);
 assert.match(await run('left',shot),/PNG 360×80/);
 assert.equal(returnedPreview?.mimeType,'image/png');
 const png=Buffer.from(returnedPreview.data,'base64');
 assert.ok(png.length<=262144);assert.equal(png.readUInt32BE(16),360);assert.equal(png.readUInt32BE(20),80);
 assert.deepEqual(await google.evaluate(async base64=>{
   const img=new Image();img.src='data:image/png;base64,'+base64;await img.decode();
   const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;
   const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
   return [sent,...[30,150,270].map(x=>ctx.getImageData(x,25,1,1).data[0])];
 },returnedPreview.data),[0,0,242,120]);
 assert.deepEqual(seen.sort(),['left','right']);
 assert.match(await run('google',/Вставить PNG .*Google AI/),/Отправка не выполнялась/);
 await google.waitForFunction(()=>document.querySelector('#preview img')?.naturalWidth===360,null,{timeout:5000});
 assert.deepEqual(await google.evaluate(()=>{
   const canvas=document.createElement('canvas');canvas.width=360;canvas.height=80;
   const ctx=canvas.getContext('2d');ctx.drawImage(document.querySelector('#preview img'),0,0);
   return [sent,...[30,150,270].map(x=>ctx.getImageData(x,25,1,1).data[0])];
 }),[0,0,242,120]);
 const send=/Google AI · Отправить только это проверенное изображение/;
 const step=await pick('google',send);
 assert.equal((await access.invoke('act_on_window',step)).failed,false);
 assert.equal((await access.invoke('act_on_window',step)).failed,true);
 assert.equal(await google.evaluate(()=>sent),1);
 assert.deepEqual(approvals,['copy','type','send']);
 browser.tabs.get('right').navigationEpoch=2;
 assert.doesNotMatch((await targets('google')).text,/Вставить PNG/);
 assert.doesNotMatch((await targets('left')).text,/Вставить PNG/);
});
