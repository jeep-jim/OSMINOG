'use strict';
// Runs the complete shipped shell. Native composition is a DI boundary here;
// installed macOS acceptance separately proves the real surfaces and input.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),vm=require('node:vm'),assert=require('node:assert/strict');
const modulePath=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright');const {chromium}=require(modulePath);
const root=path.resolve(__dirname,'../desktop/mouse'),output=path.resolve(process.env.MOUSE_SETTINGS_UI_OUTPUT||'mouse-settings-overlay-ui-evidence');
const old=fs.readFileSync(path.join(__dirname,'mouse-port-ui-check.cjs'),'utf8'),begin=old.indexOf('const integrationScript = String.raw`'),end=old.indexOf('\n`;',begin)+3;assert.ok(begin>=0&&end>begin);const base=vm.runInNewContext(old.slice(begin,end)+'\nintegrationScript');
const fixture=base+String.raw`
(() => {const native=MouseNative,read=native.browser,init=native.init;const tabs=[{id:'owned-a',url:'https://owned-a.invalid/',title:'Owned A',lane:'main'},{id:'owned-b',url:'https://owned-b.invalid/',title:'Owned B',lane:'main'},{id:'owned-ai',url:'https://chat.deepseek.com/',title:'Owned AI fixture',lane:'side'}].map(x=>({...x,internal:false,loading:false,back:false,forward:false}));
 const augment=value=>{if(value&&Array.isArray(value.tabs)){value.tabs=tabs;value.desktops.items[0].tabs=tabs;value.desktops.items[0].count=3;}return value;};native.version='6.0.47';native.init=async()=>{const value=await init();value.state=augment(value.state);value.preferences={...value.preferences,tree:MouseLayout.preset(2),slots:{p1:'owned-a',p2:'owned-b'},aiOpen:true,aiId:'owned-ai',aiSessions:{'https://chat.deepseek.com/':'owned-ai'}};return value;};native.browser=async(action,args)=>augment(await read(action,args));native.settingsOverlay=async value=>{integration.calls.push({method:'settingsOverlay',value});return true;};native.import=async()=>({available:true,items:[],total:0});native.onboarding=async()=>({locale:'en'});})();`;
const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace('<script src="ai-icons.js">','<script src="owned-overlay-fixture.js"></script><script src="ai-icons.js">');
function rectangles(){return{stage:document.querySelector('#stage').getBoundingClientRect().toJSON(),panes:[...document.querySelectorAll('.pane .page-slot')].map(e=>e.getBoundingClientRect().toJSON()),ai:document.querySelector('#ai-slot').getBoundingClientRect().toJSON()};}
async function pixels(page,png,points){
 return page.evaluate(async({base64,points})=>{
  const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode();
  const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
  const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(image,0,0);
  return Object.fromEntries(Object.entries(points).map(([key,{x,y}])=>[key,[...context.getImageData(x,y,1,1).data]]));
 },{base64:png.toString('base64'),points});
}
async function settledComposition(page,theme){
 // The 180 ms entrance animates both opacity and position. Capturing its first
 // frame made the panel itself look shaded even though its final stacking was
 // correct. Wait for the actual animation, not an arbitrary delay.
 await page.locator('#settings-dialog').evaluate(async element=>{await Promise.all(element.getAnimations().map(animation=>animation.finished));});
 const observed=await page.evaluate(()=>{
  const panel=document.querySelector('#settings-dialog'),control=panel.querySelector('[data-setting="blockAds"]'),r=control.getBoundingClientRect();
  const outside=document.querySelector('.pane .page-slot').getBoundingClientRect();
  const style=getComputedStyle(panel),shade=getComputedStyle(document.body,'::after');
  return{opacity:style.opacity,transform:style.transform,panelZ:style.zIndex,shadeZ:shade.zIndex,
   version:document.querySelector('#settings-sidebar-version').textContent,checked:control.checked,
   points:{control:{x:Math.floor(r.right-7),y:Math.floor(r.top+r.height/2)},outside:{x:Math.floor(outside.left+32),y:Math.floor(outside.top+32)}}};
 });
 assert.equal(observed.opacity,'1',theme+' panel opacity after entrance');assert.equal(observed.transform,'none',theme+' panel position after entrance');
 assert.equal(observed.version,'v6.0.47');assert.equal(observed.checked,false);assert.ok(Number(observed.panelZ)>Number(observed.shadeZ));
 const screenshot=await page.screenshot({path:path.join(output,'settings-overlay-'+theme+'.png'),scale:'css'});
 const shaded=await pixels(page,screenshot,observed.points);
 // The shell is actually transparent above native page viewports. A correct
 // 50% color over an opaque DOM backing still hides the live page completely.
 await page.locator('#owned-native-plane').evaluate(element=>{element.hidden=true;});
 let transparent;
 try{transparent=await pixels(page,await page.screenshot({scale:'css',omitBackground:true}),observed.points);}
 finally{await page.locator('#owned-native-plane').evaluate(element=>{element.hidden=false;});}
 const nativeSlots=await page.evaluate(()=>[...document.querySelectorAll('.pane .page-slot,#ai-slot,#ai-preview-slot')].map(slot=>{
  const branches=[];for(let parent=slot.parentElement;parent;parent=parent.parentElement)if(parent.matches('.branch'))branches.push(getComputedStyle(parent).backgroundColor);
  const empty=slot.querySelector(':scope>.empty');return{id:slot.id||slot.closest('.pane')?.dataset.pane,native:slot.hasAttribute('data-settings-native-page'),placeholder:empty?getComputedStyle(empty).display:null,branches};
 }));
 assert.ok(transparent.outside[3]>=127&&transparent.outside[3]<=128,theme+' native viewport has only the 50% shell scrim, not opaque DOM paint: '+JSON.stringify({transparent,nativeSlots}));
 for(const slot of nativeSlots.filter(value=>['p1','p2','ai-slot'].includes(value.id))){assert.equal(slot.native,true,theme+' actual native slot is marked');assert.equal(slot.placeholder,'none',theme+' native page placeholder is not painted');for(const color of slot.branches)assert.equal(color,'rgba(0, 0, 0, 0)',theme+' branch cannot cover a native page');}
 // Compare actual opaque switch pixels with only the backdrop removed. This
 // catches a stacking-context regression even when the child z-index is 51.
 const style=await page.addStyleTag({content:'body.settings-overlay-open.sidebar-dimmed::after{background:transparent!important}'});
 let unshaded;
 try{unshaded=await pixels(page,await page.screenshot({scale:'css'}),observed.points);}
 finally{await style.evaluate(element=>element.remove());}
 assert.equal(shaded.control[3],255);assert.equal(unshaded.control[3],255);
 assert.deepEqual(unshaded.outside,[31,71,111,255],theme+' the underlay hole exposes the owned page-color fixture');
 for(let channel=0;channel<3;channel++){
  assert.ok(Math.abs(shaded.control[channel]-unshaded.control[channel])<=1,theme+' backdrop must not tint settings controls');
  const expected=Math.round(unshaded.outside[channel]/2+(theme==='light'?255:0)/2);
  assert.ok(Math.abs(shaded.outside[channel]-expected)<=1,theme+' outside pixel has exactly 50% backdrop');
 }
 assert.ok(shaded.outside.slice(0,3).some((value,index)=>Math.abs(value-unshaded.outside[index])>8),theme+' the backdrop visibly affects the workspace');
 return{theme,...observed,shaded,unshaded,transparent,nativeSlots};
}
async function backingBoundaries(page){
 const before=await page.evaluate(rectangles),nativeBefore=await page.evaluate(()=>integration.layouts.at(-1).panels);
 const boundaries=await page.evaluate(async()=>{
  const overlay=MouseTest.settingsOverlay,model=MouseTest.model,panels=integration.layouts.at(-1).panels,slot=document.querySelector('[data-pane="p1"] .page-slot');
  const result={},marked=()=>slot.hasAttribute('data-settings-native-page');
  await overlay.sync([]);result.noNativePanels=document.querySelectorAll('[data-settings-native-page]').length;
  const item=model.state.tabs.find(tab=>tab.id==='owned-a');
  for(const [key,value]of [['internal',true],['documentId','owned-document'],['portId','owned-port']]){
   const present=Object.hasOwn(item,key),saved=item[key];item[key]=value;
   try{await overlay.sync(panels);result[key]=marked();}finally{if(present)item[key]=saved;else delete item[key];}
  }
  await overlay.sync(panels.map(panel=>panel.id==='owned-a'?{...panel,clip:{...panel,height:0}}:panel));result.fullyClipped=marked();
  await overlay.sync(panels);result.visibleNative=marked();return result;
 });
 assert.deepEqual(boundaries,{noNativePanels:0,internal:false,documentId:false,portId:false,fullyClipped:false,visibleNative:true});
 assert.deepEqual(await page.evaluate(rectangles),before,'Marker changes cannot move the actual grid');
 assert.deepEqual(await page.evaluate(()=>integration.layouts.at(-1).panels),nativeBefore,'Marker changes cannot rewrite native panel descriptors');
 await page.evaluate(()=>{MouseTest.model.aiId='';MouseTest.applySide();});
 await page.waitForFunction(()=>!integration.layouts.at(-1).panels.some(panel=>panel.id==='owned-ai')&&!document.querySelector('#ai-slot').hasAttribute('data-settings-native-page'));
 const emptyAI=await page.locator('#ai-slot').evaluate(slot=>({marked:slot.hasAttribute('data-settings-native-page'),hidden:slot.querySelector('.empty').hidden,display:getComputedStyle(slot.querySelector('.empty')).display}));
 assert.deepEqual(emptyAI,{marked:false,hidden:false,display:'flex'},'A true empty AI slot keeps its invitation while Settings is open');
 await page.evaluate(()=>{MouseTest.model.aiId='owned-ai';MouseTest.applySide();});
 await page.waitForFunction(()=>document.querySelector('#ai-slot').hasAttribute('data-settings-native-page'));
 await page.evaluate(()=>MouseTest.showClassic('owned-a'));
 await page.waitForFunction(()=>document.querySelector('[data-pane="p0"] .page-slot')?.hasAttribute('data-settings-native-page'));
 const classic=await page.locator('[data-pane="p0"] .page-slot').evaluate(slot=>({marked:slot.hasAttribute('data-settings-native-page'),placeholder:getComputedStyle(slot.querySelector('.empty')).display}));
 assert.deepEqual(classic,{marked:true,placeholder:'none'});
 await page.evaluate(()=>MouseTest.returnToGrid());await page.waitForFunction(()=>document.querySelector('[data-pane="p1"] .page-slot')?.hasAttribute('data-settings-native-page'));
 return{boundaries,emptyAI,classic};
}
async function main(){fs.mkdirSync(output,{recursive:true});const reports=[],errors=[],composition=[];let browser,page;const server=http.createServer((req,res)=>{const name=decodeURIComponent((req.url||'/').split('?')[0]);if(name==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}if(name==='/owned-overlay-fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(fixture);return;}const file=path.resolve(root,'.'+name);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':file.endsWith('.svg')?'image/svg+xml':'application/octet-stream');fs.createReadStream(file).pipe(res);});
 try{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE||undefined});page=await browser.newPage({viewport:{width:1440,height:960}});page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>document.documentElement.dataset.mouseReady==='true');
  // This explicit color fixture represents a page beneath the shell for DOM
  // composition checks. It is removed for the independent alpha assertion.
  await page.evaluate(()=>{const plane=document.createElement('div');plane.id='owned-native-plane';plane.setAttribute('aria-hidden','true');plane.style.cssText='position:fixed;inset:0;z-index:-1;pointer-events:none;background:rgb(31,71,111)';document.documentElement.append(plane);});
  for(const theme of ['light','dark']){
   await page.evaluate(theme=>MouseTest.setTheme(theme),theme);const before=await page.evaluate(rectangles);const nativeBefore=await page.evaluate(()=>integration.layouts.at(-1).panels);
   await page.locator('#settings-button').click();await page.waitForFunction(()=>integration.calls.some(c=>c.method==='settingsOverlay'&&c.value.open));await page.waitForFunction(()=>document.body.classList.contains('settings-overlay-open'));
   assert.deepEqual(await page.evaluate(rectangles),before,theme+' opening retains DOM grid/AI geometry');const after=await page.evaluate(()=>integration.layouts.at(-1).panels);for(const expected of nativeBefore){const actual=after.find(p=>p.id===expected.id);for(const key of ['x','y','width','height'])assert.equal(actual[key],expected[key],theme+' native descriptor '+key);}
   const shade=await page.evaluate(()=>{const s=getComputedStyle(document.body,'::after');return{background:s.backgroundColor,blur:s.backdropFilter,underlay:getComputedStyle(document.querySelector('#settings-grid-underlay')).clipPath,settings:getComputedStyle(document.querySelector('#settings-dialog')).position};});assert.equal(shade.background,theme==='dark'?'rgba(0, 0, 0, 0.5)':'rgba(255, 255, 255, 0.5)');assert.equal(shade.blur,'none');assert.equal(shade.settings,'absolute');assert.match(shade.underlay,/evenodd/);
   composition.push(await settledComposition(page,theme));reports.push(theme+': no layout/viewport reservation, theme-correct 50% layer, no blur');reports.push(theme+': settled panel opacity 1; actual pixels prove backdrop below controls');
   const divider=page.locator('#settings-divider');await divider.focus();await page.keyboard.press('ArrowLeft');assert.deepEqual(await page.evaluate(rectangles),before,theme+' resizing settings retains the grid');
   const closeStart=await page.evaluate(()=>({calls:integration.calls.length,open:integration.calls.filter(call=>call.method==='settingsOverlay').at(-1)?.value.open}));assert.equal(closeStart.open,true,theme+' close starts from a confirmed open overlay');
   await page.locator('#settings-dialog [data-close-dialog]').click();await page.waitForFunction(()=>!document.body.classList.contains('settings-overlay-open'));
   // applySide removes the body class immediately; native restoration and
   // marker cleanup belong to the next queued layout. Require a new close
   // receipt so an earlier theme's close cannot satisfy this boundary.
   await page.waitForFunction(after=>integration.calls.slice(after).some(call=>call.method==='settingsOverlay'&&call.value.open===false)&&!document.querySelector('[data-settings-native-page]'),closeStart.calls);
   assert.deepEqual(await page.evaluate(rectangles),before);assert.equal(await page.locator('[data-settings-native-page]').count(),0,theme+' close clears native slot markers');reports.push(theme+': resize and close preserve grid and AI');
  }
  await page.locator('#settings-button').click();await page.waitForFunction(()=>document.querySelector('[data-settings-native-page]'));const backing=await backingBoundaries(page);
  await page.evaluate(()=>MouseTest.changeLayout(3));await page.waitForFunction(()=>document.querySelectorAll('.pane').length===3);assert.equal(await page.locator('#settings-dialog').evaluate(e=>e.open),true);assert.equal(await page.locator('.pane').count(),3);
  const emptyPane=await page.locator('[data-pane="p3"] .page-slot').evaluate(slot=>({marked:slot.hasAttribute('data-settings-native-page'),home:!!slot.querySelector('.home-page'),homeDisplay:slot.querySelector('.home-page')?getComputedStyle(slot.querySelector('.home-page')).display:null}));assert.equal(emptyPane.marked,false);assert.equal(emptyPane.home,true);assert.notEqual(emptyPane.homeDisplay,'none');backing.emptyPane=emptyPane;reports.push('A real grid preset change stays visible while Settings remains open');
  await page.setViewportSize({width:800,height:650});await page.waitForFunction(()=>document.querySelector('#settings-dialog').getBoundingClientRect().right<=innerWidth+1);const box=await page.locator('#settings-dialog').boundingBox();assert.ok(box.x>=0&&box.width<=800);reports.push('800 px minimum window keeps the panel within bounds');
  assert.deepEqual(errors,[]);const summary={schema:1,version:'6.0.47',passed:reports.length,reports,composition,backing,engine:await browser.version(),limitations:['Native surface elevation is mocked; macOS installed gate is separate','An owned flat-color fixture represents page pixels only for DOM composition checks']};fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(summary,null,2)+'\n');console.log(JSON.stringify(summary,null,2));
 }catch(error){if(page)await page.screenshot({path:path.join(output,'failure.png')}).catch(()=>{});fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({message:error.message,stack:error.stack,errors,reports},null,2));throw error;}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}}
main().catch(error=>{console.error(error);process.exitCode=1;});
