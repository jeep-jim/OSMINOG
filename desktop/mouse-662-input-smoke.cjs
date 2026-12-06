'use strict';
// Called only by the installed Mac62 notebook fixture. Guest fields/text belong
// to its existing loopback pages. No user page, profile or clipboard is read.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const sha=value=>createHash('sha256').update(value).digest('hex'),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
// Serialized into the owned guest. Its selector must be an explicit argument,
// not a reference to the main-process closure that builds the script.
function readGuestField(selector){
 const e=document.querySelector(selector),r=e.getBoundingClientRect(),n=document.querySelector('#nested');
 return{selector,value:e.isContentEditable?e.textContent:e.value,focused:document.activeElement===e,rect:{x:r.x,y:r.y,width:r.width,height:r.height},viewport:{width:innerWidth,height:innerHeight},url:location.href,timeOrigin:performance.timeOrigin,scrollX,scrollY,nestedScroll:n?.scrollTop||0};
}
module.exports=async function inputAnchorSmoke({win,browser,pageId,native,clipboard,js,until,click,capture,chooseTheme,stableGrid,report}){
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'darwin');assert.ok(process.argv.includes('--mouse-662-notebook-smoke'));
 const page=browser.tabs.get(pageId),wc=page?.view.webContents;assert.ok(wc&&!wc.isDestroyed()&&page.visible);assert.equal(new URL(wc.getURL()).hostname,'127.0.0.1');
 const guest=source=>wc.executeJavaScript(source),originalBounds=win.getBounds(),originalZoom=wc.getZoomFactor(),osBefore=await js('MouseNative.inputLanguage("state")');
 assert.ok(originalBounds.width>=832,'The native fixture needs room for an actual 32px window resize');
 const before=await stableGrid('grid before input correction'),result={schema:1,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,pageId,webContentsId:wc.id,source:'installed controller/service/shell with CGEvent field input',sample:'ghbdtn vbh',replacement:'привет мир',next:'ghbdtn vbh gj;fkeqcnf',nextReplacement:'привет мир пожалуйста',nativeBefore:before,inputs:[],keys:[],cases:[],wheels:[],osBefore};
 report.checks.inputCorrection=result;
 const dom=selector=>guest('('+readGuestField.toString()+')('+JSON.stringify(selector)+')');
 const nativeState=()=>{const b=page.view.getBounds(),parent=page.clipView?.getBounds()||null;return{id:page.id,webContentsId:wc.id,view:b,parent,visible:page.view.getVisible(),parentVisible:page.clipView?.getVisible()??true,attached:win.contentView.children.includes(page.clipView||page.view)&&(!page.clipView||page.clipView.children.includes(page.view)),zoom:wc.getZoomFactor(),shellZoom:win.webContents.getZoomFactor(),content:win.getContentBounds()};};
 const shell=()=>js(`(()=>{const e=document.querySelector('#input-correction-bubble'),r=e.getBoundingClientRect(),s=getComputedStyle(e),button=name=>{const e=document.querySelector('[data-input-correction='+name+']'),s=getComputedStyle(e);return{text:e.textContent,background:s.backgroundColor,color:s.color,border:s.borderWidth};};return{visible:!e.hidden,suggestion:MouseTest.inputLanguageUI.suggestion,rect:{x:r.x,y:r.y,width:r.width,height:r.height},placement:e.dataset.placement,style:{background:s.backgroundColor,color:s.color,border:s.borderWidth,accept:button('accept'),reject:button('reject')}}})()`);
 const snapshot=async selector=>({guest:await dom(selector),native:nativeState(),shell:await shell()});
 function geometry(value){
  const {native:n,guest:g,shell:s}=value;assert.equal(n.visible,true);assert.equal(n.parentVisible,true);assert.equal(n.attached,true);assert.equal(s.visible,true);assert.equal(s.suggestion.pageId,pageId);assert.equal(s.suggestion.source,'page');
  const a=s.suggestion.anchor,v=a.viewport,b=s.rect,f=a.field;for(const key of ['x','y','width','height'])assert.ok(Number.isFinite(f[key]));
  const x=(n.view.x+(n.parent?.x||0)+g.rect.x*n.zoom)/n.shellZoom,y=(n.view.y+(n.parent?.y||0)+g.rect.y*n.zoom)/n.shellZoom;
  assert.ok(Math.abs(f.x-x)<=1&&Math.abs(f.y-y)<=1,'Bubble follows actual field CSS, guest zoom and native parent origin');
  assert.ok(b.x>=v.x+7&&b.y>=v.y+7&&b.x+b.width<=v.x+v.width-7&&b.y+b.height<=v.y+v.height-7,'Bubble remains inside its own WebContentsView');
  if(s.placement==='above')assert.ok(Math.abs(f.y-b.y-b.height-10)<=1);else if(s.placement==='below')assert.ok(Math.abs(b.y-f.y-f.height-10)<=1);else assert.equal(s.placement,'within');
  return value;
 }
 const offer=selector=>until(async()=>{const value=await snapshot(selector);result.lastSnapshot=value;if(!value.shell.visible||!value.shell.suggestion)return false;try{return geometry(value);}catch{return false;}},'actual anchored correction '+selector);
 const hidden=()=>until(()=>js('!MouseTest.inputLanguageUI.suggestion&&document.querySelector("#input-correction-bubble").hidden&&!document.body.classList.contains("quick-overlay-open")'),'correction lowered above unchanged native page');
 const close=async()=>{await js('MouseTest.inputLanguageUI.close().then(()=>true)');await hidden();};
 const guestClick=async selector=>{
  await guest(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'nearest',inline:'nearest'});true`);await sleep(60);
  const r=await dom(selector),n=nativeState(),x=r.rect.x+r.rect.width/2,y=r.rect.y+r.rect.height/2;
  const point={x:Math.round(n.content.x+n.view.x+(n.parent?.x||0)+x*n.zoom),y:Math.round(n.content.y+n.view.y+(n.parent?.y||0)+y*n.zoom)};
  assert.equal(await guest(`(()=>{const e=document.querySelector(${JSON.stringify(selector)}),hit=document.elementFromPoint(${x},${y});return e===hit||e.contains(hit)})()`),true);
  await guest('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')();__mouse633Input.begin('+JSON.stringify(selector)+');');
  win.focus();wc.focus();const pointer=native.testPointer(point.x,point.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);const posted=native.testClick(point.x,point.y);assert.equal(posted,true);
  const events=await until(async()=>{const value=await guest('__mouse633Input.read()');return value.some(event=>event.type==='click'&&event.trusted&&event.matches)?value:null;},'CGEvent reaches guest '+selector);assert.equal((await dom(selector)).focused,true);
  const proof={selector,pid:process.pid,webContentsId:wc.id,source:'CGEvent',point,posted,events};result.inputs.push(proof);return proof;
 };
 const paste=async(selector,text)=>{
  await hidden();await guestClick(selector);await guest('__mouse633Input.begin('+JSON.stringify(selector)+')');const selectAll=native.testKey('SELECT_ALL');assert.equal(selectAll,true);
  await until(()=>guest(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return e.isContentEditable?getSelection()?.toString()===e.textContent:e.selectionStart===0&&e.selectionEnd===e.value.length})()`),'native guest Select All');
  await clipboard.writeText(text);const posted=native.testKey('PASTE');assert.equal(posted,true);const events=await until(async()=>{const events=await guest('__mouse633Input.read()'),state=await dom(selector);return state.value===text&&events.some(event=>event.type==='input'&&event.trusted&&event.matches)?events:null;},'native guest clipboard paste');
  const proof={selector,pid:process.pid,webContentsId:wc.id,source:'CGEvent',selectAll,posted,textSha256:sha(Buffer.from(text)),bytes:Buffer.byteLength(text),events};result.keys.push(proof);return proof;
 };
 try{
  assert.equal(await guest('globalThis.mouse660Fixture===true'),true);
  await guest(`(()=>{document.body.innerHTML='<div style="height:340px"></div><textarea id="message" aria-label="Owned message"></textarea><div id="editor" contenteditable="true"><p></p></div><input id="password" type="password">';const style=document.createElement('style');style.textContent='html,body{margin:0!important;padding:0!important;background:#edf1f7!important;color:#172030!important;font:18px system-ui!important}body{height:1800px!important}textarea,[contenteditable],input{box-sizing:border-box;display:block;margin:0 24px 24px;width:calc(100% - 48px);height:56px;min-height:56px;background:#fff;color:#172030;border:1px solid #697385;font:18px system-ui}#editor{height:70px}#editor p{margin:0}';document.head.append(style);scrollTo(0,0);return true})()`);
  for(const theme of ['dark','light']){
   await close();wc.setZoomFactor(originalZoom);win.setBounds(originalBounds);await stableGrid('restored grid before '+theme+' input');await chooseTheme(theme);
   // Each theme owns a fresh fixture field. A prior explicit Cancel must keep
   // suppressing that same draft; changing the product rule to aid a test is wrong.
   await guest('(()=>{const old=document.querySelector("#message"),fresh=old.cloneNode(false);fresh.value="";old.replaceWith(fresh);scrollTo(0,0);return true})()');await paste('#message',result.sample);
   const first=await offer('#message');assert.equal(first.shell.placement,'above');assert.equal(first.shell.suggestion.original,result.sample);assert.equal(first.shell.suggestion.replacement,result.replacement);assert.equal(first.shell.style.border,'0px');assert.equal(first.shell.style.accept.text,'Применить');assert.equal(first.shell.style.reject.text,'Отменить');const screenshot=await capture('input-'+theme);
   await guest('scrollBy(0,50);true');const scrolled=await until(async()=>{const v=await offer('#message');return v.guest.scrollY===50&&v.shell.suggestion.anchor.field.y<first.shell.suggestion.anchor.field.y?v:null;},'actual guest scroll updates bubble');assert.equal(scrolled.shell.suggestion.token,first.shell.suggestion.token);
   win.setBounds({...originalBounds,width:originalBounds.width-32});await until(()=>win.getBounds().width===originalBounds.width-32,'actual native window resize');const resized=await until(async()=>{const v=await offer('#message');return v.native.view.width!==scrolled.native.view.width?v:null;},'resized native pane updates bubble');
   wc.setZoomFactor(1.25);const zoomed=await until(async()=>{const v=await offer('#message');return v.native.zoom===1.25&&Math.abs(v.guest.viewport.width*1.25-v.native.view.width)<=2.5?v:null;},'guest zoom updates bubble');
   await click('[data-input-correction=accept]');await until(()=>dom('#message').then(v=>v.value===result.replacement),'native Apply edits exact guest field');await hidden();const accepted=await dom('#message');
   await paste('#message',result.sample);const rejected=await offer('#message');await click('[data-input-correction=reject]');await hidden();const rejectedText=(await dom('#message')).value;assert.equal(rejectedText,result.sample);
   await paste('#message',result.sample);await sleep(160);const sameText=await snapshot('#message');assert.equal(sameText.shell.visible,false);assert.equal(sameText.guest.value,result.sample);
   await paste('#message',result.next);const renewed=await offer('#message');assert.equal(renewed.shell.suggestion.replacement,result.nextReplacement);assert.notEqual(renewed.shell.suggestion.token,rejected.shell.suggestion.token);await click('[data-input-correction=accept]');await until(()=>dom('#message').then(v=>v.value===result.nextReplacement),'new draft can accept without clearing field');await hidden();const renewedAccepted=await dom('#message');
   // Put a scrollable child toward the right edge. At 125% a mistaken
   // division by guest zoom would send this wheel into the body instead.
   await guest(`(()=>{document.querySelector('#nested')?.remove();const n=document.createElement('div');n.id='nested';n.style.cssText='position:fixed;left:62%;top:22%;width:34%;height:65%;overflow:auto;background:#d5deec';n.innerHTML='<div style="height:80px"></div><textarea id="nested-message" aria-label="Owned nested message" style="width:100%;margin:0;height:44px;min-height:44px"></textarea><div style="height:800px"></div>';document.body.append(n);globalThis.__mouse662Wheel=[];n.addEventListener('wheel',event=>__mouse662Wheel.push({trusted:event.isTrusted,x:event.clientX,y:event.clientY,deltaY:event.deltaY,inNested:n.contains(event.target)}),true);return true})()`);
   await paste('#nested-message',result.sample);const nestedBefore=await offer('#nested-message'),target=await guest(`(()=>{const r=document.querySelector('#nested').getBoundingClientRect();return{x:r.x+8,y:r.bottom-12}})()`),n=nativeState();
   const client={x:(n.view.x+(n.parent?.x||0)+target.x*n.zoom)/n.shellZoom,y:(n.view.y+(n.parent?.y||0)+target.y*n.zoom)/n.shellZoom};assert.ok(client.y>nestedBefore.shell.rect.y+nestedBefore.shell.rect.height);
   const wheel={source:'Electron WebContents.sendInputEvent mouseWheel',syntheticNativeEvent:true,physicalTrackpadVerified:false,client,deltaY:-40,before:nestedBefore};result.wheels.push(wheel);
   win.webContents.sendInputEvent({type:'mouseMove',x:Math.round(client.x*n.shellZoom),y:Math.round(client.y*n.shellZoom)});win.webContents.sendInputEvent({type:'mouseWheel',x:Math.round(client.x*n.shellZoom),y:Math.round(client.y*n.shellZoom),deltaX:0,deltaY:-40});
   wheel.after=await until(async()=>{const v=await offer('#nested-message');return v.guest.nestedScroll>nestedBefore.guest.nestedScroll?v:null;},'actual shell wheel reaches exact zoomed nested scroller');wheel.events=await guest('__mouse662Wheel');assert.ok(wheel.events.some(event=>event.trusted&&event.inNested&&event.deltaY>0));assert.equal(wheel.after.guest.scrollY,nestedBefore.guest.scrollY);assert.ok(wheel.after.shell.suggestion.anchor.field.y<nestedBefore.shell.suggestion.anchor.field.y);
   await click('[data-input-correction=reject]');await hidden();await guest('document.querySelector("#nested").remove();true');
   await paste('#editor',result.sample);const editable=await offer('#editor');await click('[data-input-correction=accept]');await until(()=>dom('#editor').then(v=>v.value===result.replacement),'native contenteditable Apply');await hidden();const editableAccepted=await dom('#editor');
   await paste('#password',result.sample);await sleep(160);const password=await snapshot('#password');assert.equal(password.shell.visible,false);assert.equal(password.guest.value,result.sample);
   result.cases.push({theme,first,scrolled,resized,zoomed,accepted,rejected,rejectedText,sameText,renewed,renewedAccepted,editable,editableAccepted,password,screenshot});
  }
 }finally{
  await close();wc.setZoomFactor(originalZoom);win.setBounds(originalBounds);await guest('document.querySelector("#nested")?.remove();scrollTo(0,0);true');await chooseTheme(before.ui.theme);if(osBefore.available&&osBefore.currentId)await js('MouseNative.inputLanguage("select",{id:'+JSON.stringify(osBefore.currentId)+'})');
 }
 result.osAfter=await js('MouseNative.inputLanguage("state")');assert.deepEqual(result.osAfter,osBefore);result.nativeAfter=await stableGrid('grid after input correction');assert.deepEqual(result.nativeAfter,before);delete result.lastSnapshot;result.passed=true;return result;
};
module.exports.fixtures={readGuestField};
