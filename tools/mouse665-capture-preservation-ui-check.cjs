'use strict';
// Real Chromium input through the complete shipped shell. Only native transport
// and the OS/frame acquisition are fixtures; installed native proof is separate.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const {RoomHost,fixtureSource}=require('./mouse-room-tabs-ui-check.cjs');
const {decodePNG}=require('../desktop/mouse-660-avatar-pixels.cjs');
const {sourceDiagnostics}=require('../desktop/mouse-665-windows-capture-preservation-smoke.cjs').fixtures;
const root=path.resolve(__dirname,'../desktop/mouse'),repo=path.resolve(root,'../..'),sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const rendererPlatform=process.env.MOUSE_UI_PLATFORM||'darwin';assert.ok(['darwin','win32'].includes(rendererPlatform),'unsupported capture fixture platform');
const output=path.resolve(process.env.MOUSE_665_CAPTURE_PRESERVATION_OUTPUT||path.join(os.tmpdir(),'mouse65-capture-preservation-renderer'));
const SCENES=[['settings','light','#settings-button','#settings-dialog'],['room-tabs','dark','#room-tabs-button','#room-tabs-panel'],['nora','dark','#desktops-button','#desktop-tray'],['temperature','light','#temperature-button','#temperature-panel'],['address-menu','dark','.pane .pane-address-menu','#mouse-address-pages'],['hints','light','.pane .pane-address input','#address-suggestions'],['library','dark','#history-button','#library-dialog']];
const SOURCES=['desktop/mouse/capture-priority.js','desktop/mouse/capture.js','desktop/mouse/capture-core.js','desktop/mouse/browser.js','desktop/mouse/browsing.js','desktop/mouse/settings-panel.js','desktop/mouse/address-tools.js','desktop/mouse/room-tabs.js','desktop/mouse/desktops.js','desktop/mouse/index.html','desktop/mouse/input-correction.js','desktop/mouse/input-language-ui.js','desktop/mouse/mouse-613-ui.js','tools/mouse665-capture-preservation-ui-check.cjs','tools/mouse-room-tabs-ui-check.cjs','tools/mouse-port-ui-check.cjs', 'desktop/mouse-665-windows-capture-preservation-smoke.cjs', 'desktop/mouse-desktops.cjs', 'desktop/mouse-665-room-capacity-smoke.cjs'];
function sourceState(selector){
 const panel=document.querySelector(selector),r=panel.getBoundingClientRect(),css=getComputedStyle(panel),focus=document.activeElement;
 return{panel:{selector,open:panel.matches('[popover]')?panel.matches(':popover-open'):panel.open===true,hidden:panel.hidden,visible:r.width>0&&r.height>0&&css.visibility!=='hidden'&&css.display!=='none',rect:{x:r.x,y:r.y,width:r.width,height:r.height}},focus:{id:focus.id,tag:focus.tagName,start:typeof focus.selectionStart==='number'?focus.selectionStart:null,end:typeof focus.selectionEnd==='number'?focus.selectionEnd:null},workspace:{desktopId:MouseTest.model.desktopId,tree:MouseTest.model.tree,slots:MouseTest.model.slots,active:MouseTest.model.active,ids:MouseTest.model.state.tabs.map(t=>t.id)},captureOpen:MouseTest.capture.isOpen()};
}
function captureInputState(){
 const node=value=>value?{id:value.id||'',tag:value.tagName||''}:null,rect=value=>{const r=value.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 const button=document.querySelector('#screenshot-button'),bounds=button?rect(button):null,point=bounds?{x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2}:null;
 const style=button?getComputedStyle(button):null;
 return{at:Date.now(),button:button?{...node(button),rect:bounds,hidden:button.hidden,disabled:button.disabled,display:style.display,visibility:style.visibility}:null,
  point,hit:point?node(document.elementFromPoint(point.x,point.y)):null,focus:node(document.activeElement),
  dialogs:[...document.querySelectorAll('dialog[open]')].map(dialog=>({...node(dialog),open:dialog.open,hidden:dialog.hidden,modal:dialog.matches(':modal'),rect:rect(dialog),backdropBottom:getComputedStyle(dialog,'::backdrop').bottom})),
  captureOpen:globalThis.MouseTest?.capture?.isOpen()===true,captureActive:globalThis.MouseCapturePriority?.active()===true,priorityEvents:globalThis.MouseCapturePriority?.test?.read()||[]};
}
async function main(){
 const modulePath=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright'),{chromium}=require(modulePath);
 const reports=[],errors=[];let browser,page,host,current,stage='initial',inputBefore=null,acquisitions=[],keyEvents=[];
 fs.mkdirSync(output,{recursive:true});
 const fixture=fixtureSource()+String.raw`
 (()=>{
  MouseNative.version='6.0.65';const library=MouseNative.library;
  MouseNative.library=async(action,args)=>action==='suggest'?[{kind:'search',title:'Mouse capture fixture suggestion',value:'https://capture.invalid/'}]:library(action,args);
  MouseNative.capture=(action,args)=>window.__captureHost(action,args);
  globalThis.__captureKeys=[];
  globalThis.__capturePointerEvents=[];
  for(const type of ['pointerdown','pointerup','click'])window.addEventListener(type,event=>{
   const describe=node=>({id:node?.id||'',tag:node?.tagName||''});
   if(__capturePointerEvents.length>=100)__capturePointerEvents.shift();
   __capturePointerEvents.push({type,trusted:event.isTrusted===true,button:event.button,pointerId:event.pointerId??null,x:event.clientX,y:event.clientY,target:describe(event.target),path:event.composedPath().slice(0,6).map(describe),modalIds:[...document.querySelectorAll('dialog[open]')].filter(node=>node.matches(':modal')).map(node=>node.id),at:Date.now()});
  },true);
  // The native before-input/menu delivery is a declared fixture boundary here.
  // The separate installed gate posts the actual OS shortcut instead.
  window.addEventListener('keydown',event=>{const mac=MouseNative.platform==='darwin',key=event.key.toLowerCase();if(event.ctrlKey&&!event.metaKey&&!event.shiftKey&&(mac?!event.altKey&&key==='a':event.altKey&&key==='s')){event.preventDefault();event.stopImmediatePropagation();__captureKeys.push({trusted:event.isTrusted,key:event.key,control:event.ctrlKey,alt:event.altKey,meta:event.metaKey,shift:event.shiftKey});integration.emit('onMenu','screenshot');}},true);
 })();`;
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace('<script src="ai-icons.js">','<script src="capture-preservation-fixture.js"></script><script src="ai-icons.js">');
 const server=http.createServer((request,response)=>{
  const name=decodeURIComponent((request.url||'/').split('?')[0]);if(name==='/'){response.setHeader('Content-Type','text/html');response.end(html);return;}if(name==='/capture-preservation-fixture.js'){response.setHeader('Content-Type','text/javascript');response.end(fixture);return;}
  const file=path.resolve(root,'.'+name);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){response.writeHead(404);response.end();return;}response.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'})[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(response);
 });
 const state=()=>page.evaluate(sourceState,current.selector),settle=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const file=(name,bytes,source)=>{fs.writeFileSync(path.join(output,name),bytes);const parsed=decodePNG(bytes);return{name,size:bytes.length,sha256:sha(bytes),width:parsed.width,height:parsed.height,pixelsSha256:sha(parsed.data),source};};
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE||undefined});
  for(const platform of ['darwin','win32'])for(const [scene,theme,entry,selector]of SCENES){if(platform==='win32'&&scene==='room-tabs'&&rendererPlatform!=='win32')continue;for(const trigger of ['button','keyboard-command']){
   current={platform,scene,theme,trigger,selector};inputBefore=null;acquisitions=[];await page?.close();host=new RoomHost({placed:2,extra:3,platform});page=await browser.newPage({viewport:{width:1440,height:960},reducedMotion:'reduce'});page.setDefaultTimeout(12000);page.on('pageerror',error=>errors.push(error.message));
   await page.exposeFunction('__mouseRoomHost',(operation,args)=>operation==='desktops'&&args.action==='previews'?{value:host.bank.describe(host.tabs)}:host.invoke(operation,args));
   await page.exposeFunction('__captureHost',async(action)=>{
    assert.equal(action,'browser');const before=await state();assert.ok(before.panel.open&&before.panel.visible&&!before.panel.hidden);assert.equal(before.captureOpen,false);
    // Retain the source through a genuinely asynchronous frame read, including
    // the initiating pointerup/click and the former 120ms address blur timer.
    await new Promise(resolve=>setTimeout(resolve,180));const after=await state();assert.deepEqual(after,before,'The first frame is read before any panel dismissal/focus change');
    const bytes=await page.screenshot(),image=file(platform+'-'+scene+'-'+trigger+'-source.png',bytes,'Chromium source screenshot at capture acquisition');acquisitions.push({before,after,image});
    return{base:'data:image/png;base64,'+bytes.toString('base64'),width:1440,height:960,layers:[],kind:'browser'};
   });
   stage='opening-source';await page.goto('http://127.0.0.1:'+server.address().port+'/?platform='+platform);await page.waitForFunction(()=>document.documentElement.dataset.mouseReady==='true');await page.evaluate(sourceDiagnostics,{action:'install'});await page.evaluate(theme=>MouseTest.setTheme(theme),theme);
   if(scene==='hints'){await page.locator(entry).first().fill('Mouse capture fixture');}else await page.locator(entry).first().click();
   await page.waitForFunction(selector=>{const node=document.querySelector(selector);return node&&(node.matches('[popover]')?node.matches(':popover-open'):node.open)&&!node.hidden;},selector);
   if(scene==='nora')await page.waitForFunction(()=>MouseTest.desktopUI.motion.sample()?.state==='open');await settle();const before=await state();assert.ok(before.panel.open&&before.panel.visible&&!before.panel.hidden);stage='acquiring-source';inputBefore=await page.evaluate(captureInputState);
   if(trigger==='button'){const r=await page.locator('#screenshot-button').boundingBox();assert.ok(r);await page.mouse.click(r.x+r.width/2,r.y+r.height/2);}else await page.keyboard.press(platform==='darwin'?'Control+a':'Control+Alt+s');
   await page.waitForFunction(()=>MouseTest.capture.isOpen());await settle();assert.equal(acquisitions.length,1,'One physical activation acquires one original frame');
   const captured=await page.evaluate(()=>MouseTest.capture.test.getFull().toDataURL('image/png')),bitmap=Buffer.from(captured.split(',')[1],'base64'),image=file(platform+'-'+scene+'-'+trigger+'-frozen.png',bitmap,'Production capture editor original bitmap');
   assert.equal(image.pixelsSha256,acquisitions[0].image.pixelsSha256,'Production editor retains the exact acquisition pixels');
   const suspended=await state();assert.ok(suspended.panel.open&&!suspended.panel.hidden);assert.deepEqual(suspended.workspace,before.workspace);
   const inputs=await page.evaluate(()=>MouseCapturePriority.test.read());keyEvents=await page.evaluate(()=>__captureKeys);
   if(trigger==='button')assert.ok(inputs.some(event=>event.route==='button'&&event.type==='pointerdown'&&event.button===0&&event.trusted));else assert.ok(keyEvents.length===1&&keyEvents[0].trusted);
   stage='restoring-source';await page.keyboard.press('Escape');await page.waitForFunction(()=>!MouseTest.capture.isOpen()&&!MouseCapturePriority.active());await settle();const restored=await state();assert.deepEqual(restored,before,'Cancel restores the original panel, workspace, focus and caret');
   // The same ordinary outside click must still dismiss the relevant panel.
   let dismiss=null;if(['room-tabs','temperature','address-menu','hints','settings'].includes(scene)){
    await page.locator('#theme-button').click();await settle();dismiss=await state();assert.equal(dismiss.panel.open,false,'Capture must not disable normal outside dismissal');
   }
   reports.push({...current,before,acquisition:acquisitions[0],frozen:image,suspended,restored,dismiss,inputs,keyEvents});fs.writeFileSync(path.join(output,'progress.json'),JSON.stringify(reports,null,2)+'\n');
  }}
  // Production compositing must respect the shell's real native stack index.
  stage='compositing';
  const composite=await page.evaluate(async()=>{const make=(color,alpha=1)=>{const c=document.createElement('canvas');c.width=c.height=16;const x=c.getContext('2d');x.fillStyle=color;x.globalAlpha=alpha;x.fillRect(0,0,16,16);return c.toDataURL('image/png');},base=make('#ff0000',.5),src=make('#0000ff'),layer={src,x:0,y:0,width:16,height:16,clip:{x:0,y:0,width:16,height:16},roundBottom:0},read=async shellIndex=>{const c=await MouseTest.capture.test.compose({base,width:16,height:16,layers:[layer],shellIndex});return[...c.getContext('2d').getImageData(8,8,1,1).data];};return{below:await read(0),above:await read(1)};});assert.deepEqual(composite.below,[0,0,255,255]);assert.deepEqual(composite.above,[128,0,127,255]);
  assert.deepEqual(errors,[]);const summary={schema:'mouse65-capture-preservation-renderer/v1',passed:true,actualInstalled:false,actualNative:false,rendererPlatform,chromiumSandbox:true,source:process.env.GITHUB_SHA?{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT}:null,sourceFiles:Object.fromEntries(SOURCES.map(name=>[name,sha(fs.readFileSync(path.join(repo,name)))])),fixtureBoundaries:['native host transport','global shortcut delivery','frame acquisition'],reports,composite,errors};fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(summary,null,2)+'\n');console.log('MOUSE_665_CAPTURE_PRESERVATION_RENDERER_PASS '+reports.length);
 }catch(error){
  const diagnostics=await page?.evaluate(sourceDiagnostics,{selector:current?.selector||'#desktop-tray'}).catch(reason=>({error:reason.message}));
  const inputAfter=await page?.evaluate(captureInputState).catch(()=>null),inputEvents=await page?.evaluate(()=>globalThis.__capturePointerEvents||[]).catch(()=>[]);
  await page?.screenshot({path:path.join(output,'failure.png')}).catch(()=>{});fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({passed:false,current,stage,diagnostics,hostCalls:host?.calls.slice(-40),message:error.message,stack:error.stack,inputBefore,inputAfter,inputEvents,reports,errors},null,2)+'\n');throw error;
 }
 finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
}
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={SCENES,SOURCES,sourceState,captureInputState};
