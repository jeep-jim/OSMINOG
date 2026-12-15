'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),z=require('node:zlib');
const {createRequire}=require('node:module');
const {grant}=require('./mouse-home-mcp.cjs');
const {createExtras}=require('./mouse-home-extras.cjs');
const {createSession}=require('./mouse-home-session.cjs');
const {DesktopSurfaces}=require('./mouse-surfaces.cjs');
const capture=require('./mouse-home-capture.cjs');
const actualCapture=capture.captureRoom;
const opt={skip:!process.env.PLAYWRIGHT_EXECUTABLE};

// Only the Electron bitmap/clipboard boundary is substituted. The grant,
// room capture, shell ticket, editor, exportPNG, private buffer and paste run
// their shipped implementations. Every web origin below is an owned fixture.
function encode(data,{width,height}){
 const chunk=(name,body)=>{const out=Buffer.alloc(body.length+12);out.writeUInt32BE(body.length);out.write(name,4);body.copy(out,8);
  out.writeUInt32BE(z.crc32(out.subarray(4,-4)),out.length-4);return out;};
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 const scan=Buffer.alloc((width*4+1)*height);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=(y*width+x)*4,j=y*(width*4+1)+1+x*4;
  scan[j]=data[i+2];scan[j+1]=data[i+1];scan[j+2]=data[i];scan[j+3]=data[i+3];
 }
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',z.deflateSync(scan)),chunk('IEND',Buffer.alloc(0))]);
}

async function fixture(t){
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 const shellPage=await host.newPage({viewport:{width:1100,height:800}}),abort=new AbortController();
 const lease=createSession({control:true,mode:'session',minutes:60});lease.start();
 const state={abort,lease,host,shellPage,copies:[],recorded:[],exports:[],tasks:[],jobs:[],errors:[],approvals:[],nativeReads:[],clipboardReads:0,overlay:false};
 const room={id:'source-room',name:'Owned source room',layout:{tree:{},slots:{source:'source'}}};
 const remote={id:'destination-room',name:'Owned destination room',layout:{tree:{},slots:{destination:'destination'}}};
 const bank={active:room.id,items:[room,remote],members:{source:room.id,destination:remote.id},followPanel:true,current:()=>bank.items.find(r=>r.id===bank.active)};
 const session={},win={contentView:{children:[]},isVisible:()=>true,isMinimized:()=>false,isDestroyed:()=>false,getContentSize:()=>[800,600]};
 const browser={project:'owned-capture-transfer',privateMode:false,tabs:new Map(),session,win,panels:[],layoutPages:new Set(),
  mouseCanCaptureRoom:()=>!state.overlay,mouseDesktops:{bank,previews:{}}};
 const nativeImage={createFromBitmap:(data,size)=>({toPNG:()=>encode(data,size)}),
  createFromBuffer:data=>({isEmpty:()=>data.length<45,getSize:()=>({width:data.readUInt32BE(16),height:data.readUInt32BE(20)}),toPNG:()=>Buffer.from(data)})};
 t.mock.method(capture,'captureRoom',options=>actualCapture(options,nativeImage));
 const forbiddenRead=()=>{state.clipboardReads++;throw Error('No OS clipboard reads');};
 const electron={nativeImage,ClipboardItem:class{constructor(data){this.data=data;}},
  clipboard:{read:forbiddenRead,readImage:forbiddenRead,readText:forbiddenRead,writeText:()=>assert.fail('No clipboard text'),
   write:async items=>{assert.equal(items.length,1);state.copies.push(Buffer.from(await items[0].data['image/png'].arrayBuffer()));await state.afterClipboard?.();}},
  dialog:{showSaveDialog:()=>assert.fail('No file chooser in capture transfer')}};
 const nativeModule={exports:{}},sourceRequire=createRequire(path.join(__dirname,'mouse-shell.cjs'));
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse-shell.cjs'),'utf8'),{
  module:nativeModule,exports:nativeModule.exports,Buffer,Blob,Uint8Array,URL,AbortSignal,
  require:id=>id==='electron'?electron:id==='./mouse-local-captures.cjs'?{recordExport:async png=>state.recorded.push(Buffer.from(png))}:sourceRequire(id)
 },{filename:'actual mouse-shell exportPNG'});
 async function tab(id,html){
  const page=await host.newPage({viewport:{width:800,height:600}}),address='https://'+id+'.invalid/current';
  await page.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><title>'+id+'</title><style>body{margin:0}</style><body>'+html}));
  await page.goto(address);
  const cdp=await page.context().newCDPSession(page),{frameTree}=await cdp.send('Page.getFrameTree');
  const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'capture-transfer-controls'});
  const wc={session,mainFrame:{processId:1,routingId:browser.tabs.size+2},getURL:()=>page.url(),getTitle:()=>id,getZoomFactor:()=>1,
   isDestroyed:()=>false,isLoadingMainFrame:()=>false,
   executeJavaScriptInIsolatedWorld:async(world,[{code}])=>{
    await page.bringToFront();
    const r=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true,awaitPromise:true});
    assert.equal(r.exceptionDetails,undefined);return r.result.value;
   },
   capturePage:async rect=>{
    state.nativeReads.push(id);assert.equal(id,'source');
    const rgba=await page.locator('canvas').evaluate((node,r)=>[...node.getContext('2d').getImageData(r.x,r.y,r.width,r.height).data],rect);
    const bitmap=Buffer.from(rgba);for(let i=0;i<bitmap.length;i+=4){const red=bitmap[i];bitmap[i]=bitmap[i+2];bitmap[i+2]=red;}
    return {isEmpty:()=>false,getScaleFactors:()=>[1],getSize:()=>({width:rect.width,height:rect.height}),toBitmap:()=>bitmap};
   }};
  const bounds={x:20,y:20,width:240,height:160},view={webContents:wc,getVisible:()=>true,getBounds:()=>bounds};
  const record={id,view,bounds,project:browser.project,siteColorDocument:address,navigationEpoch:1,visible:id==='source',captureGeometry:{clip:bounds,roundBottom:0}};
  browser.tabs.set(id,record);
  if(record.visible){win.contentView.children.push(view);browser.panels.push({id,...bounds});browser.layoutPages.add(record);}
  return {id,page,wc,record};
 }
 const source=await tab('source','<canvas width="240" height="160"></canvas><script>const g=document.querySelector("canvas").getContext("2d");for(const [x,y,color] of [[0,0,"#123456"],[120,0,"#ffffff"],[0,80,"#00aa44"],[120,80,"#ffee00"]]){g.fillStyle=color;g.fillRect(x,y,120,80);}</script>');
 const destination=await tab('destination','<div contenteditable aria-label="Post" style="width:400px;height:100px;border:1px solid"></div><script>window.pastes=[];document.addEventListener("paste",async e=>{e.preventDefault();const file=e.clipboardData.files[0];if(!file)return;const bytes=new Uint8Array(await file.arrayBuffer());let text="";for(const byte of bytes)text+=String.fromCharCode(byte);const img=new Image();img.src="data:image/png;base64,"+btoa(text);await img.decode();const c=document.createElement("canvas");c.width=img.naturalWidth;c.height=img.naturalHeight;const g=c.getContext("2d");g.drawImage(img,0,0);pastes.push({mime:file.type,base64:btoa(text),width:c.width,height:c.height,pixels:[[0,0],[12,40],[60,40]].map(([x,y])=>[...g.getImageData(x,y,1,1).data])});});</script>');
 win.webContents={executeJavaScript:code=>shellPage.evaluate(code),send(name,{homeShell}){
  assert.equal(name,'mouse:activate-tab');const pending=browser.mouseDesktops.homeShell;
  state.jobs.push((async()=>{
   let taken=false,ok=false;
   try{
    const task=pending.take(homeShell.ticket);taken=true;state.tasks.push(task);
    ok=await shellPage.evaluate(async({task,ticket})=>MouseHomeShell.apply(task,{capture:async(kind,value)=>{
     if(kind==='editor'){if(!editor.isOpen())await editor.open('browser',{homeTicket:ticket,valid:()=>nativeCheck(ticket)});return await nativeCheck(ticket)&&editor.isOpen();}
     return editor.homeAction(kind,value,{target:task.captureTarget,ticket,check:()=>nativeCheck(ticket)});
    }}),{task,ticket:homeShell.ticket});
   }catch(error){state.errors.push(error.message);}
   finally{if(taken)try{pending.finish(homeShell.ticket,ok===true);}catch{}}
  })());
 }};
 const surfaces=browser.mouseDesktops.surfaces=new DesktopSurfaces({browser,bank,win,screen:{getAllDisplays:()=>[{scaleFactor:1}]}});
 t.after(()=>surfaces.dispose());
 const extras=createExtras({browser,win,electron,scope:'selected',lease,signal:abort.signal,shellEnabled:true,rooms:()=>{}});
 const access=grant({browser,options:{scope:'selected',ids:['source','destination'],control:true,shell:true,aiId:'owner'},direct:true,live:true,
  valid:()=>!abort.signal.aborted&&lease.valid(),emit:()=>{},extras,
  approve:async detail=>{state.approvals.push(detail.action);await state.onApprove?.(detail);return !state.deny&&!abort.signal.aborted;}});
 t.after(()=>{abort.abort();access.stop();});
 await shellPage.exposeFunction('nativeCheck',ticket=>browser.mouseDesktops.homeShell?.verify(ticket)===true);
 await shellPage.exposeFunction('nativeOverlay',open=>{state.overlay=open===true;});
 await shellPage.exposeFunction('nativeCapture',async(action,args={})=>{
  if(action==='browser'){
   if(args.homeShell){
    const result=await browser.mouseDesktops.homeShell.readCapture(args.homeShell.ticket);
    assert.doesNotThrow(()=>structuredClone(result),'The native capture reply must cross the IPC serialization boundary');
    await state.afterRead?.();
    return result;
   }
   const base=await source.page.locator('canvas').evaluate(n=>n.toDataURL());return {base,width:240,height:160,layers:[]};
  }
  assert.equal(action,'copy');state.exports.push(args);
  return nativeModule.exports.exportPNG(action,args,win,{homeShell:()=>browser.mouseDesktops.homeShell});
 });
 await shellPage.setContent('<!doctype html><html data-theme="dark"><style>[hidden]{display:none!important}</style><body></body></html>');
 await shellPage.addStyleTag({path:path.join(__dirname,'mouse/capture-editor.css')});
 for(const name of ['activity-feedback.js','capture-core.js','capture.js','home-shell.js'])await shellPage.addScriptTag({path:path.join(__dirname,'mouse',name)});
 await shellPage.evaluate(()=>{
  globalThis.editor=createMouseCapture({N:{platform:'darwin',test:true,capture:nativeCapture},
   show:async dialog=>{dialog.showModal();await nativeOverlay(true);},restore:()=>{void nativeOverlay(false);},locale:()=> 'ru'});
  Object.defineProperty(globalThis,'MouseHomeCaptureTarget',{value:()=>editor.homeTarget()});
 });
 const handles={};for(const line of (await access.invoke('list_windows',{})).text.split('\n')){const [id,,title]=line.split(' · ');handles[title]=id;}
 for(const item of [source,destination]){
  item.list=async()=>{const reply=await access.invoke('window_controls',{window:handles[item.id]});assert.equal(reply.failed,false,reply.text);return reply.text;};
  item.target=async pattern=>{const listing=await item.list(),matches=listing.split('\n').filter(line=>pattern.test(line));assert.equal(matches.length,1,listing);
   const [target,action]=matches[0].split(' · ');return {window:handles[item.id],target,action};};
  item.run=(step,value='')=>access.invoke('act_on_window',{...step,...(value?{value}:{})});
  item.act=async(pattern,value='')=>{const reply=await item.run(await item.target(pattern),value);assert.equal(reply.failed,false,reply.text);return reply;};
 }
 return Object.assign(state,{browser,bank,win,access,source,destination,
  open:()=>source.act(/ · click · Mouse · Открыть штатный скриншотер/),
  region:value=>source.act(/ · type · Mouse · Скриншотер · область исходного снимка/,value),
  copy:()=>source.act(/ · click · Mouse · Скриншотер · Скопировать PNG/),
  paste:async()=>{const before=await destination.page.evaluate(()=>pastes.length);await destination.act(/Вставить PNG .* → Post$/);
   await destination.page.waitForFunction(n=>pastes.length===n+1,before);return destination.page.evaluate(()=>pastes.at(-1));}});
}

test('94 approved editor crop and annotation paste the exported pixels; a fresh copy invalidates old paste handles',opt,async t=>{
 const f=await fixture(t);assert.doesNotMatch(await f.destination.list(),/Вставить PNG/);
 // Keep the installed smoke's quarter-pixel margin and full precision. This
 // used to fail in controls.perform before reaching the real editor.
 const region=JSON.stringify([0,0,120.25/240*100,80.25/160*100]);
 await f.open();assert.equal(f.browser.mouseCanCaptureRoom(),false);await f.region(region);
 await f.source.act(/ · type · Mouse · Скриншотер · JSON/,JSON.stringify({tool:'rect',points:[[10,10],[90,90]],color:'#ff0000',width:4}));
 const copied=await f.copy();assert.match(copied.text,/PNG 120×80/);assert.doesNotMatch(copied.text,/base64|data:image/);
 assert.equal(Object.hasOwn(copied,'captureTransfer'),false);assert.doesNotMatch(copied.text,/homeSource|ticket/);
 assert.equal(copied.preview?.mimeType,'image/png');
 const preview=Buffer.from(copied.preview.data,'base64');assert.deepEqual([preview.readUInt32BE(16),preview.readUInt32BE(20)],[120,80]);
 const first=await f.paste();assert.deepEqual([first.width,first.height,first.mime],[120,80,'image/png']);
 assert.deepEqual(first.pixels,[[18,52,86,255],[255,0,0,255],[18,52,86,255]]);
 assert.deepEqual(Buffer.from(first.base64,'base64'),f.copies[0]);assert.deepEqual(f.recorded[0],f.copies[0]);
 const stale=await f.destination.target(/Вставить PNG .* → Post$/);
 await f.region('[50,50,50,50]');await f.copy();
 assert.equal((await f.destination.run(stale)).failed,true);assert.equal(await f.destination.page.evaluate(()=>pastes.length),1);
 const second=await f.paste();assert.deepEqual(second.pixels,Array(3).fill([255,238,0,255]));
 assert.notEqual(second.base64,first.base64);assert.deepEqual(Buffer.from(second.base64,'base64'),f.copies[1]);
 await f.shellPage.locator('#capture-close').click();
 assert.match(await f.destination.list(),/Вставить PNG 120×80/,'A completed immutable copy survives closing its editor');
 assert.equal(f.clipboardReads,0);assert.deepEqual(f.nativeReads,['source']);
 assert.equal(f.approvals.filter(action=>action==='native_clipboard').length,2);
 assert.deepEqual(f.errors,[]);
});

test('94 full-precision room crop and editor drawing retain approved numeric coordinates and pixels',opt,async t=>{
 const f=await fixture(t),region=JSON.stringify([0,0,(128+1/3)/240*100,(96+1/3)/160*100]);
 const room=await f.source.act(/ · type · Mouse · Снимок области комнаты · /,region);
 assert.match(room.text,/PNG 129×97/);
 await f.open();await f.region(region);
 const target=await f.shellPage.evaluate(()=>editor.homeTarget());
 assert.deepEqual([target.width,target.height],[128,96]);
 const draw=JSON.stringify({tool:'line',points:[[100/6,100*5/12],[100*5/6,100*5/12]],color:'#ee364b',width:4});
 await f.source.act(/ · type · Mouse · Скриншотер · JSON/,draw);
 const copied=await f.copy();assert.match(copied.text,/PNG 128×96/);
 const pasted=await f.paste();
 assert.deepEqual([pasted.width,pasted.height],[128,96]);
 assert.deepEqual(pasted.pixels,[[18,52,86,255],[18,52,86,255],[238,54,75,255]]);
 assert.deepEqual(Buffer.from(pasted.base64,'base64'),Buffer.from(copied.preview.data,'base64'));
 assert.equal(f.tasks.find(task=>task.id==='capture:region').value,region);
 assert.equal(f.tasks.find(task=>task.id==='capture:draw').value,draw);
 assert.equal(f.clipboardReads,0);assert.deepEqual(f.nativeReads,['source','source']);
 assert.deepEqual(f.errors,[]);
});

test('94 editor export cannot leave prior pixels after denied copy, changed editor or Stop during readback or export',opt,async t=>{
 const stopped=await fixture(t),opening=await stopped.source.target(/ · click · Mouse · Открыть штатный скриншотер/);
 stopped.afterRead=()=>{stopped.abort.abort();stopped.access.stop();};
 assert.equal((await stopped.source.run(opening)).failed,true);
 await Promise.allSettled(stopped.jobs);
 assert.deepEqual(await stopped.shellPage.evaluate(()=>[editor.isOpen(),document.querySelector('#capture-dialog').open]),[false,false]);
 assert.deepEqual(stopped.nativeReads,['source']);assert.equal(stopped.exports.length,0);assert.equal(stopped.copies.length,0);
 for(const phase of ['denied','revision','session','export-revision','stop']){
  const f=await fixture(t);await f.open();await f.region('[0,0,50,50]');await f.copy();
  const stale=await f.destination.target(/Вставить PNG .* → Post$/);
  const copy=await f.source.target(/ · click · Mouse · Скриншотер · Скопировать PNG/);
  if(phase==='stop')f.afterClipboard=()=>{f.abort.abort();f.access.stop();};
  else if(phase==='export-revision')f.afterClipboard=()=>f.shellPage.locator('#capture-all').click();
  else f.onApprove=async detail=>{
   if(detail.action!=='native_clipboard')return;
   if(phase==='denied')f.deny=true;
   if(phase==='revision')await f.shellPage.evaluate(()=>editor.homeAction('region','[50,50,50,50]',{target:editor.homeTarget(),check:async()=>true}));
   if(phase==='session'){await f.shellPage.locator('#capture-close').click();await f.shellPage.evaluate(()=>editor.open());}
  };
  const result=await f.source.run(copy);assert.ok(result.failed===true||/не подтвердил|изменил|не подтвержд/.test(result.text),phase+': '+result.text);
  assert.equal((await f.destination.run(stale)).failed,true,phase);
  if(phase!=='stop')assert.doesNotMatch(await f.destination.list(),/Вставить PNG/,phase);
  assert.deepEqual(await f.destination.page.evaluate(()=>pastes),[],phase);assert.equal(f.clipboardReads,0);
 }
});

test('94 copied editor PNG remains bound to source document, frame, grant and one-use handles',opt,async t=>{
 for(const phase of ['epoch','frame','source-url','grant']){
  const f=await fixture(t);await f.open();await f.copy();
  const stale=await f.destination.target(/Вставить PNG .* → Post$/);
  if(phase==='epoch')f.source.record.navigationEpoch++;
  if(phase==='frame')f.source.wc.mainFrame={processId:1,routingId:99};
  if(phase==='source-url')await f.source.page.evaluate(()=>history.replaceState(null,'','#changed'));
  if(phase==='grant'){f.abort.abort();f.access.stop();}
  assert.equal((await f.destination.run(stale)).failed,true,phase);
  if(phase!=='grant')assert.doesNotMatch(await f.destination.list(),/Вставить PNG/,phase);
  assert.deepEqual(await f.destination.page.evaluate(()=>pastes),[],phase);assert.equal(f.clipboardReads,0);
 }
 const f=await fixture(t);await f.open();const copy=await f.source.target(/ · click · Mouse · Скриншотер · Скопировать PNG/);
 assert.equal((await f.source.run(copy)).failed,false);assert.equal((await f.source.run(copy)).failed,true);assert.equal(f.copies.length,1);
 const paste=await f.destination.target(/Вставить PNG .* → Post$/);assert.equal((await f.destination.run(paste)).failed,false);
 assert.equal((await f.destination.run(paste)).failed,true);await f.destination.page.waitForFunction(()=>pastes.length===1);
 assert.equal(f.copies.length,1);assert.equal(f.clipboardReads,0);
});

test('94 an unbound manually opened editor cannot seed the connector private PNG buffer',opt,async t=>{
 const f=await fixture(t);await f.shellPage.evaluate(()=>editor.open());
 const step=await f.source.target(/ · click · Mouse · Скриншотер · Скопировать PNG/);
 const reply=await f.source.run(step);assert.equal(reply.failed,false);assert.match(reply.text,/скопирован локально/);assert.equal(reply.preview,undefined);
 assert.doesNotMatch(await f.destination.list(),/Вставить PNG/);assert.equal(f.copies.length,1);assert.equal(f.clipboardReads,0);
});
