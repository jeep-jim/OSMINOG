'use strict';
// Installed65 only. Real Quartz presses invoke the production footer and the
// registered Control+A shortcut. Acquisition wrappers only observe and call
// the original method once; they never substitute pixels or change UI state.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const {decodePNG}=require('./mouse-660-avatar-pixels.cjs');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const SCENES=[['settings','light','#settings-button','#settings-dialog'],['room-tabs','dark','#room-tabs-button','#room-tabs-panel'],['nora','dark','#desktops-button','#desktop-tray'],['temperature','light','#temperature-button','#temperature-panel'],['address-menu','dark','.pane.active .pane-address-menu','#mouse-address-pages'],['hints','light','.pane.active .pane-address input','#address-suggestions'],['library','dark','#history-button','#library-dialog']];
function readSource(selector){
 const node=document.querySelector(selector),r=node.getBoundingClientRect(),style=getComputedStyle(node),focus=document.activeElement,rect=r=>({x:r.x,y:r.y,width:r.width,height:r.height});
 const witnesses=[];
 for(const element of node.querySelectorAll('strong,h1,h2,h3,label,button,span,small')){
  if(witnesses.length>=8)break;if(![...element.childNodes].some(child=>child.nodeType===3&&child.textContent.trim()))continue;
  const css=getComputedStyle(element),color=/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*(1(?:\.0+)?))?\s*\)$/.exec(css.color);if(!color||css.visibility!=='visible'||css.display==='none')continue;
  const range=document.createRange();range.selectNodeContents(element);const b=range.getBoundingClientRect();if(b.width<10||b.height<8||b.x<r.x||b.y<r.y||b.right>r.right+.1||b.bottom>r.bottom+.1||b.x<0||b.y<0||b.right>innerWidth||b.bottom>innerHeight)continue;
  let opaque=true;for(let parent=element;parent;parent=parent.parentElement)if(Number(getComputedStyle(parent).opacity)!==1){opaque=false;break;}if(!opaque)continue;
  witnesses.push({bounds:rect(b),color:color.slice(1,4).map(Number)});
 }
 return{panel:{selector,open:node.matches('[popover]')?node.matches(':popover-open'):node.open===true,hidden:node.hidden,visible:r.width>0&&r.height>0&&style.visibility!=='hidden'&&style.display!=='none',rect:rect(r)},focus:{id:focus.id,tag:focus.tagName,start:typeof focus.selectionStart==='number'?focus.selectionStart:null,end:typeof focus.selectionEnd==='number'?focus.selectionEnd:null},workspace:{desktopId:MouseTest.model.desktopId,tree:MouseTest.model.tree,slots:MouseTest.model.slots,active:MouseTest.model.active,ids:MouseTest.model.state.tabs.map(page=>page.id)},viewport:{width:innerWidth,height:innerHeight},witnesses,captureOpen:MouseTest.capture.isOpen()};
}
function opaquePanelMatch(reference,actual,rect,viewport){
 assert.equal(reference.width,actual.width);assert.equal(reference.height,actual.height);const sx=reference.width/viewport.width,sy=reference.height/viewport.height;let opaque=0,mismatched=0;
 for(let y=Math.ceil(rect.y*sy);y<Math.floor((rect.y+rect.height)*sy);y++)for(let x=Math.ceil(rect.x*sx);x<Math.floor((rect.x+rect.width)*sx);x++){
  assert.ok(x>=0&&y>=0&&x<reference.width&&y<reference.height);const i=(y*reference.width+x)*4;if(reference.data[i+3]!==255)continue;opaque++;if(!reference.data.subarray(i,i+4).equals(actual.data.subarray(i,i+4)))mismatched++;
 }
 return{opaque,mismatched,matched:opaque>=64&&mismatched===0};
}
function screenForegroundMatch(reference,actual,ui,contentBounds,displayBounds,zoom){
 const sx=reference.width/ui.viewport.width,sy=reference.height/ui.viewport.height,screenX=actual.width/displayBounds.width,screenY=actual.height/displayBounds.height,rows=[];
 for(const witness of ui.witnesses){let ink=0,missing=0;const {bounds:r,color}=witness;
  for(let y=Math.ceil(r.y*sy);y<Math.floor((r.y+r.height)*sy);y++)for(let x=Math.ceil(r.x*sx);x<Math.floor((r.x+r.width)*sx);x++){
   const i=(y*reference.width+x)*4,a=reference.data.subarray(i,i+4);if(a[3]!==255||![a[2],a[1],a[0]].every((value,index)=>Math.abs(value-color[index])<=2))continue;
   ink++;const px=Math.floor((contentBounds.x+(x+.5)/sx*zoom-displayBounds.x)*screenX),py=Math.floor((contentBounds.y+(y+.5)/sy*zoom-displayBounds.y)*screenY);
   if(px<0||py<0||px>=actual.width||py>=actual.height){missing++;continue;}const j=(py*actual.width+px)*4,b=actual.data.subarray(j,j+4);if(b[3]!==255||![0,1,2].every(k=>Math.abs(b[k]-a[k])<=2))missing++;
  }
  rows.push({...witness,ink,missing,eligible:ink>=16});
 }
 const eligible=rows.filter(row=>row.eligible);return{tolerance:2,minimumInk:16,rows,matched:eligible.length>=2&&eligible.every(row=>row.missing===0)};
}
module.exports=async function preservation({app,win,browser,globalCapture,config,installed,js,until,native,click,paste,chooseTheme}){
 const {screen}=require('electron');assert.equal(process.env.CI,'true');assert.equal(process.platform,'darwin');assert.equal(app.getVersion(),'6.0.65');assert.equal(app.isPackaged,true);assert.ok(process.argv.includes('--mouse-662-notebook-smoke'));assert.ok(path.isAbsolute(config.output));assert.equal(globalCapture.permission(),'granted');assert.equal(globalCapture.registered,true);assert.ok(!globalCapture.testFrame);
 const proof={schema:'mouse65-capture-preservation-native/v1',passed:false,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,platform:process.platform,arch:process.arch,version:app.getVersion(),pid:process.pid,source:config.source,execution:config.execution,package:config.package,installed,rows:[]};
 const save=()=>fs.writeFile(path.join(config.output,'capture-preservation65.json'),JSON.stringify(proof,null,2)+'\n');
 const file=async(name,bytes,source)=>{await fs.writeFile(path.join(config.output,name),bytes);const pixels=decodePNG(bytes);return{name,size:bytes.length,sha256:sha(bytes),width:pixels.width,height:pixels.height,pixelsSha256:sha(pixels.data),source};};
 const frames=()=>js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
 const nativeState=()=>[...browser.tabs.values(),...browser.providers.values()].map(page=>({id:page.id,webContentsId:page.view.webContents.id,epoch:page.navigationEpoch||0,visible:page.visible===true,viewVisible:page.view.getVisible(),bounds:page.view.getBounds(),parentBounds:page.clipView?.getBounds()||null,parentVisible:page.clipView?.getVisible()??true,attached:win.contentView.children.includes(page.clipView||page.view)}));
 let current=null,capturing=false,raw=null;const oldCapture=win.capturePage,oldAcquire=globalCapture.acquire,theme=await js('MouseTest.model.theme');
 const read=()=>js(`(${readSource.toString()})(${JSON.stringify(current.selector)})`);
 const equalSource=(before,after)=>assert.deepEqual(after,before,'The first acquisition retains the source panel, focus, draft and room');
 win.capturePage=async function(...args){
  if(!capturing||current.trigger!=='button')return oldCapture.apply(this,args);assert.equal(raw,null,'Exactly one unchanged source shell acquisition');
  const startedAt=Date.now(),before=await read();equalSource(current.before,before);const image=await oldCapture.apply(this,args),bytes=image.toPNG();const after=await read();equalSource(before,after);raw={before,after,startedAt,completedAt:Date.now(),shell:bytes};return image;
 };
 globalCapture.acquire=async function(display,choose){
  if(!capturing||current.trigger!=='shortcut')return oldAcquire.call(this,display,choose);assert.equal(raw,null,'Exactly one actual global frame acquisition');
  const startedAt=Date.now(),before=await read();equalSource(current.before,before);const frame=await oldAcquire.call(this,display,choose);assert.ok(frame&&frame.kind==='screen'&&frame.backend);const completedAt=Date.now(),bytes=Buffer.from(frame.base.split(',')[1],'base64'),after=await read();equalSource(before,after);
  // The accepted OS frame is immutable before this diagnostic shell readback.
  const shellStartedAt=Date.now(),shell=(await oldCapture.call(win,undefined,{stayHidden:true,stayAwake:false})).toPNG(),shellCompletedAt=Date.now(),afterShell=await read();equalSource(after,afterShell);
  raw={before,after,afterShell,startedAt,completedAt,shellStartedAt,shellCompletedAt,screen:bytes,shell,backend:frame.backend,display:{id:display.id,bounds:display.bounds,scaleFactor:display.scaleFactor},contentBounds:win.getContentBounds(),zoom:win.webContents.getZoomFactor()};return frame;
 };
 const closeSource=async()=>{
  const closers={settings:'#settings-dialog .settings-close','room-tabs':'#room-tabs-close',nora:'#desks-close',temperature:'#temperature-panel .mouse-quick-close',library:'#library-close'};
  if(closers[current.scene])await click(closers[current.scene]);else{const posted=native.testKey('ESC');assert.equal(posted,true);}
  await until(async()=>!(await read()).panel.open,'ordinary source panel close');await frames();
 };
 try{
  await save();
  for(const [scene,targetTheme,entry,selector]of SCENES)for(const trigger of ['button','shortcut']){
   current={scene,theme:targetTheme,trigger,selector};raw=null;await chooseTheme(targetTheme);
   if(scene==='hints')await paste(entry,'Mouse screenshot fixture');else await click(entry);
   await until(async()=>{const value=await read();return value.panel.open&&value.panel.visible&&!value.panel.hidden;},'source '+scene+' visibly open');
   if(scene==='nora')await until(()=>js('MouseTest.desktopUI.motion.sample()?.state==="open"'),'settled live Nora');await frames();
   current.before=await read();current.nativeBefore=nativeState();assert.equal(current.before.captureOpen,false);const requestCount=globalCapture.requests,captureCount=globalCapture.captureCount,eventsBefore=await js('MouseCapturePriority.test.read().length');
   capturing=true;const startedAt=Date.now();
   if(trigger==='button'){
    const target=await js(`(()=>{const b=document.querySelector('#screenshot-button'),r=b.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);return{rect:{x:r.x,y:r.y,width:r.width,height:r.height},x,y,hit:hit?.id||hit?.tagName,direct:hit===b||b.contains(hit),backdrop:hit?.tagName==='DIALOG'&&hit.open&&!(x>=hit.getBoundingClientRect().left&&x<hit.getBoundingClientRect().right&&y>=hit.getBoundingClientRect().top&&y<hit.getBoundingClientRect().bottom)}})()`);
    assert.ok(target.direct||target.backdrop);const content=win.getContentBounds(),zoom=win.webContents.getZoomFactor(),point={x:Math.round(content.x+target.x*zoom),y:Math.round(content.y+target.y*zoom)},pointer=native.testPointer(point.x,point.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);
    current.input={source:'CGEvent',type:'button',pid:process.pid,target,point,content,zoom,pointer,posted:native.testClick(point.x,point.y)};assert.equal(current.input.posted,true);
    await until(()=>js('MouseTest.capture.isOpen()'),'actual footer capture editor');current.input.events=await js(`MouseCapturePriority.test.read().slice(${eventsBefore})`);assert.ok(current.input.events.some(event=>event.type==='pointerdown'&&event.trusted&&event.route==='button'&&event.button===0&&Math.abs(event.x-target.x)<=1&&Math.abs(event.y-target.y)<=1));
   }else{
    current.input={source:'CGEvent',type:'shortcut',key:'CAPTURE',pid:process.pid,posted:native.testKey('CAPTURE')};assert.equal(current.input.posted,true);await until(()=>globalCapture.editor&&!globalCapture.busy,'real Control+A editor');assert.equal(globalCapture.requests,requestCount+1);assert.equal(globalCapture.captureCount,captureCount+1);assert.ok(!globalCapture.testFrame);current.input.requests={before:requestCount,after:globalCapture.requests};current.input.captures={before:captureCount,after:globalCapture.captureCount};
   }
   assert.ok(raw);capturing=false;current.startedAt=startedAt;current.acquisition={...raw};delete current.acquisition.screen;delete current.acquisition.shell;
   const prefix='capture65-'+scene+'-'+trigger,reference=decodePNG(raw.shell);current.shell=await file(prefix+'-shell.png',raw.shell,trigger==='button'?'original production shell acquisition':'shell readback after immutable first OS acquisition');
   const evaluate=trigger==='button'?js:source=>globalCapture.editor.webContents.executeJavaScript(source),bitmap=await evaluate((trigger==='button'?'MouseTest.capture':'MouseCaptureTest')+'.test.getFull().toDataURL("image/png")'),bytes=Buffer.from(bitmap.split(',')[1],'base64'),frozen=decodePNG(bytes);current.frozen=await file(prefix+'-frozen.png',bytes,'production capture editor original bitmap');
   if(trigger==='button'){current.pixels=opaquePanelMatch(reference,frozen,current.before.panel.rect,current.before.viewport);assert.equal(current.pixels.matched,true,'Local capture retains opaque pixels from the visible source panel over native pages');assert.equal(globalCapture.requests,requestCount);}
   else{current.screen=await file(prefix+'-screen.png',raw.screen,'first production globalCapture.acquire(display) frame');assert.equal(current.frozen.pixelsSha256,current.screen.pixelsSha256);current.pixels=screenForegroundMatch(reference,decodePNG(raw.screen),current.before,raw.contentBounds,raw.display.bounds,raw.zoom);assert.equal(current.pixels.matched,true,'Actual first OS frame contains the still-open panel glyphs');}
   const suspended=await read();assert.ok(suspended.panel.open&&!suspended.panel.hidden);assert.deepEqual(suspended.workspace,current.before.workspace);current.suspended=suspended;
   current.cancel={source:'CGEvent',key:'ESC',pid:process.pid,posted:native.testKey('ESC')};assert.equal(current.cancel.posted,true);await until(()=>!globalCapture.editor&&js('!MouseTest.capture.isOpen()&&!MouseCapturePriority.active()'),'capture cancellation');await frames();
   current.restored=await read();equalSource(current.before,current.restored);await until(()=>JSON.stringify(nativeState())===JSON.stringify(current.nativeBefore),'same live native pages restored after capture');current.nativeAfter=nativeState();
   await closeSource();current.closed=await read();current.completedAt=Date.now();proof.rows.push(current);await save();
  }
  await chooseTheme(theme);proof.passed=true;proof.completedAt=Date.now();await save();return proof;
 }catch(error){proof.failure={name:error.name,message:error.message,current:{...current,acquisition:raw?{before:raw.before,after:raw.after,startedAt:raw.startedAt,completedAt:raw.completedAt}:null}};await save();throw error;}
 finally{capturing=false;win.capturePage=oldCapture;globalCapture.acquire=oldAcquire;}
};
module.exports.fixtures={SCENES,readSource,opaquePanelMatch,screenForegroundMatch};
