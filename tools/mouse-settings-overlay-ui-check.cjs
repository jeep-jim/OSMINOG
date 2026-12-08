'use strict';
// Runs the complete shipped shell. Native composition is a DI boundary here;
// installed macOS acceptance separately proves the real surfaces and input.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),vm=require('node:vm'),assert=require('node:assert/strict');
const rendererPlatform=process.env.MOUSE_UI_PLATFORM||'darwin';assert.ok(['darwin','win32'].includes(rendererPlatform),'unsupported renderer fixture platform');
const root=path.resolve(__dirname,'../desktop/mouse'),output=path.resolve(process.env.MOUSE_SETTINGS_UI_OUTPUT||'mouse-settings-overlay-ui-evidence');
const fixtureVersion=process.env.MOUSE_UI_VERSION||'6.0.61';assert.ok(['6.0.61','6.0.62','6.0.63','6.0.64','6.0.65'].includes(fixtureVersion),'unsupported settings fixture version');
const {nativePanelGeometry}=require(path.join(root,'settings-overlay.js'));
const old=fs.readFileSync(path.join(__dirname,'mouse-port-ui-check.cjs'),'utf8'),begin=old.indexOf('const integrationScript = String.raw`'),end=old.indexOf('\n`;',begin)+3;assert.ok(begin>=0&&end>begin);const base=vm.runInNewContext(old.slice(begin,end)+'\nintegrationScript');
const fixture='window.__mouseSettingsFixturePlatform='+JSON.stringify(rendererPlatform)+';\nwindow.__mouseSettingsFixtureVersion='+JSON.stringify(fixtureVersion)+';\n'+base.replace("window.integration = {calls, layouts, streams, mediaRequests, browserState};", "window.integration = {calls, layouts, streams, mediaRequests, browserState, emit};").replace("if (typeof key === 'string' && /^on[A-Z]/.test(key))", "if (['port','onPort','onPortVideo','openPort','homeShare','onHomeShare'].includes(key)) return undefined; if (typeof key === 'string' && /^on[A-Z]/.test(key))")+String.raw`
(() => {const native=MouseNative,read=native.browser,init=native.init;native.platform=window.__mouseSettingsFixturePlatform;const tabs=[{id:'owned-a',url:'https://owned-a.invalid/',title:'Owned A',lane:'main'},{id:'owned-b',url:'https://owned-b.invalid/',title:'Owned B',lane:'main'},{id:'owned-ai',url:'https://chat.deepseek.com/',title:'Owned AI fixture',lane:'side'}].map(x=>({...x,internal:false,loading:false,back:false,forward:false}));
 // Retired bridges are absent, as in the shipped60 preload. The real shell must boot without them.
 delete native.homeShare;delete native.onHomeShare;delete native.openPort;delete native.port;
 // Synthetic saved list metadata exercises the actual Settings checkbox rows.
 native.adBlockSubscriptions=async()=>({enabled:false,revision:1,subscriptions:['EasyList','RU AdList'].map((name,index)=>({id:'fixture-list-'+index,name,url:'https://fixture.invalid/list-'+index+'.txt',builtin:true,enabled:true,phase:'ready',origin:'cache',ruleCount:12}))});
 native.theme=async(theme,flags={top:false,bottom:false})=>{integration.calls.push({method:'theme',theme,flags});return{theme,colorScheme:theme,requested:{...flags},effective:{...flags},reducedTransparency:false,material:flags.top||flags.bottom?(native.platform==='win32'?'acrylic':'under-window'):null};};
 native.onMaterial=()=>()=>{};
 native.connectionInbox=async action=>{integration.calls.push({method:'connectionInbox',action});return{available:false,incoming:[],policy:null,error:''};};native.onConnectionRequests=()=>()=>{};
 const augment=value=>{if(value&&Array.isArray(value.tabs)){value.tabs=tabs;value.desktops.items[0].tabs=tabs;value.desktops.items[0].count=3;}return value;};native.version=window.__mouseSettingsFixtureVersion;native.init=async()=>{const value=await init();value.state=augment(value.state);value.preferences={...value.preferences,tree:MouseLayout.preset(2),slots:{p1:'owned-a',p2:'owned-b'},aiOpen:true,aiId:'owned-ai',aiSessions:{'https://chat.deepseek.com/':'owned-ai'}};return value;};native.browser=async(action,args)=>augment(await read(action,args));native.settingsOverlay=async value=>{integration.calls.push({method:'settingsOverlay',value});return true;};native.inputLanguage=async(action,args)=>{integration.calls.push({method:'inputLanguage',action,args});return{available:false,layouts:[],currentId:'',ok:true};};native.import=async()=>({available:true,items:[],total:0});native.onboarding=async()=>({locale:'en'});})();`;
const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace('<script src="ai-icons.js">','<script src="owned-overlay-fixture.js"></script><script src="ai-icons.js">');
function checkpoint(stage,details={}){fs.writeFileSync(path.join(output,"progress.json"),JSON.stringify({stage,...details,at:new Date().toISOString()},null,2)+"\n");}
function rectangles(){return{stage:document.querySelector('#stage').getBoundingClientRect().toJSON(),panes:[...document.querySelectorAll('.pane .page-slot')].map(e=>e.getBoundingClientRect().toJSON()),ai:document.querySelector('#ai-slot').getBoundingClientRect().toJSON()};}
async function settledSettingsViewport(page,viewport){
 const before=await page.evaluate(()=>integration.layouts.length);
 await page.setViewportSize(viewport);
 // setViewportSize's protocol acknowledgement is not a renderer layout
 // receipt. Observe the requested viewport, the actual current guest bounds
 // and the finished entrance together; never wait for the bounds assertion
 // itself to become true. A settled overflow must still fail below.
 const handle=await page.waitForFunction(({before,width,height})=>{
  if(innerWidth!==width||innerHeight!==height||integration.layouts.length<=before)return false;
  const panel=document.querySelector('#settings-dialog'),style=getComputedStyle(panel);
  if(!panel.open||style.transform!=='none'||style.opacity!=='1'||panel.getAnimations().some(animation=>!['finished','idle'].includes(animation.playState)))return false;
  const model=MouseTest.model,panels=integration.layouts.at(-1)?.panels||[];
  const slots=[...document.querySelectorAll('[data-settings-native-page]')].map(slot=>{
   const pane=slot.closest('.pane'),id=pane?(pane.dataset.pane==='p0'?model.classicTabId:model.slots[pane.dataset.pane]):slot.id==='ai-slot'?model.aiId:slot.id==='ai-preview-slot'?model.aiPreviewId:null;
   return{id,bounds:slot.getBoundingClientRect().toJSON()};
  });
  if(!slots.length||slots.length!==panels.length||slots.some(slot=>!slot.id||!panels.some(panel=>panel.id===slot.id&&['x','y','width','height'].every(key=>panel[key]===slot.bounds[key]))))return false;
  return{viewport:{width:innerWidth,height:innerHeight},box:panel.getBoundingClientRect().toJSON(),transform:style.transform,opacity:style.opacity,layoutCount:integration.layouts.length,panels,slots};
 },{before,...viewport});
 try{return await handle.jsonValue();}finally{await handle.dispose();}
}
function assertSettingsViewport(observed,viewport){
 const box=observed.box;
 assert.deepEqual(observed.viewport,viewport,'Settings measurement belongs to the requested viewport');
 assert.ok(box.x>=0&&box.width<=viewport.width&&box.right<=viewport.width+1,'Settled Settings stays within the minimum window: '+JSON.stringify(observed));
}
async function pixels(page,png,points){
 return page.evaluate(async({base64,points})=>{
  const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode();
  const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
  const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(image,0,0);
  return Object.fromEntries(Object.entries(points).map(([key,{x,y}])=>[key,[...context.getImageData(x,y,1,1).data]]));
 },{base64:png.toString('base64'),points});
}
async function panelPixels(page,png,bounds){
 return page.evaluate(async({base64,bounds})=>{
  const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode();
  const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
  const context=canvas.getContext('2d',{willReadFrequently:true});context.drawImage(image,0,0);
  // Exclude only the outer 12px rounded corners and border/shadow. Every
  // interior pixel, including translucent cards and antialiased text, counts.
  const crop={x:Math.ceil(bounds.x+14),y:Math.ceil(bounds.y+14),width:Math.floor(bounds.width-28),height:Math.floor(bounds.height-28)};
  if(crop.width<1||crop.height<1)throw Error('Settings panel has no interior pixels');
  const data=context.getImageData(crop.x,crop.y,crop.width,crop.height).data;let nonopaque=0,firstNonopaque=null;
  for(let i=0;i<data.length;i+=4)if(data[i+3]!==255){nonopaque++;if(!firstNonopaque)firstNonopaque={x:crop.x+(i/4)%crop.width,y:crop.y+Math.floor((i/4)/crop.width),rgba:[...data.slice(i,i+4)]};}
  const digest=await crypto.subtle.digest('SHA-256',data);
  return{crop,pixels:data.length/4,nonopaque,firstNonopaque,sha256:[...new Uint8Array(digest)].map(value=>value.toString(16).padStart(2,'0')).join('')};
 },{base64:png.toString('base64'),bounds});
}
async function settledComposition(page,theme){
 // The 180 ms entrance animates both opacity and position. Capturing its first
 // frame made the panel itself look shaded even though its final stacking was
 // correct. Wait for the actual animation, not an arbitrary delay.
 await page.locator('#settings-dialog').evaluate(async element=>{await Promise.all(element.getAnimations().map(animation=>animation.finished));});
 // Move focus off the auto-focused search field before comparing static
 // frames; a blinking text caret is not part of the panel backing contract.
 await page.locator('#settings-dialog > header strong').click();
 const observed=await page.evaluate(()=>{
  const panel=document.querySelector('#settings-dialog'),control=panel.querySelector('[data-setting="blockAds"]'),r=control.getBoundingClientRect();
  const outside=document.querySelector('.pane .page-slot').getBoundingClientRect();
  const style=getComputedStyle(panel),shade=getComputedStyle(document.body,'::after');
  return{opacity:style.opacity,transform:style.transform,panelZ:style.zIndex,shadeZ:shade.zIndex,panelBounds:panel.getBoundingClientRect().toJSON(),
   glass:{surface:style.getPropertyValue('--settings-surface').trim(),background:style.backgroundColor,rail:style.getPropertyValue('--settings-rail').trim(),card:style.getPropertyValue('--settings-card').trim(),control:style.getPropertyValue('--settings-control').trim(),backing:style.getPropertyValue('--mouse-grid-seam').trim()||style.getPropertyValue('--line').trim()},
   version:document.querySelector('#settings-sidebar-version').textContent,checked:control.checked,
   points:{control:{x:Math.floor(r.right-7),y:Math.floor(r.top+r.height/2)},outside:{x:Math.floor(outside.left+32),y:Math.floor(outside.top+32)}}};
 });
 assert.equal(observed.opacity,'1',theme+' panel opacity after entrance');assert.equal(observed.transform,'none',theme+' panel position after entrance');
 assert.equal(observed.version,'v'+fixtureVersion);assert.equal(observed.checked,false);assert.ok(Number(observed.panelZ)>Number(observed.shadeZ));
 const screenshot=await page.screenshot({path:path.join(output,'settings-overlay-'+theme+'.png'),scale:'css'});
 const shaded=await pixels(page,screenshot,observed.points);
 const firstPanel=await panelPixels(page,screenshot,observed.panelBounds);
 assert.equal(firstPanel.nonopaque,0,theme+' Settings interior is opaque over the first owned page');
 // The shell is actually transparent above native page viewports. A correct
 // 50% color over an opaque DOM backing still hides the live page completely.
 await page.locator('#owned-native-plane').evaluate(element=>{element.hidden=true;});
 let transparent,transparentPanel;
 try{const png=await page.screenshot({scale:'css',omitBackground:true});transparent=await pixels(page,png,observed.points);transparentPanel=await panelPixels(page,png,observed.panelBounds);}
 finally{await page.locator('#owned-native-plane').evaluate(element=>{element.hidden=false;});}
 assert.equal(transparentPanel.nonopaque,0,theme+' Settings interior remains alpha255 without a native page: '+JSON.stringify(transparentPanel));
 assert.equal(transparentPanel.sha256,firstPanel.sha256,theme+' removing the owned page cannot change Settings pixels');
 const nativeSlots=await page.evaluate(()=>[...document.querySelectorAll('.pane .page-slot,#ai-slot,#ai-preview-slot')].map(slot=>{
  const branches=[];for(let parent=slot.parentElement;parent;parent=parent.parentElement)if(parent.matches('.branch'))branches.push(getComputedStyle(parent).backgroundColor);
  const empty=slot.querySelector(':scope>.empty');return{id:slot.id||slot.closest('.pane')?.dataset.pane,native:slot.hasAttribute('data-settings-native-page'),placeholder:empty?getComputedStyle(empty).display:null,branches};
 }));
 assert.ok(transparent.outside[3]>=127&&transparent.outside[3]<=128,theme+' native viewport has only the 50% shell scrim, not opaque DOM paint: '+JSON.stringify({transparent,nativeSlots}));
 for(const slot of nativeSlots.filter(value=>['p1','p2','ai-slot'].includes(value.id))){assert.equal(slot.native,true,theme+' actual native slot is marked');assert.equal(slot.placeholder,'none',theme+' native page placeholder is not painted');for(const color of slot.branches)assert.equal(color,'rgba(0, 0, 0, 0)',theme+' branch cannot cover a native page');}
 // Change the actual owned page pixels, not the requested Settings tokens.
 // A translucent panel over the scrim used to inherit this page colour.
 const oldPageColor=await page.locator('#owned-native-plane').evaluate(element=>element.style.backgroundColor);
 let secondPanel,secondPage;
 try{
  await page.locator('#owned-native-plane').evaluate(element=>{element.style.backgroundColor='rgb(211,51,11)';});
  const png=await page.screenshot({path:path.join(output,'settings-overlay-'+theme+'-second-page.png'),scale:'css'});
  secondPanel=await panelPixels(page,png,observed.panelBounds);secondPage=await pixels(page,png,observed.points);
 }finally{await page.locator('#owned-native-plane').evaluate((element,color)=>{element.style.backgroundColor=color;},oldPageColor);}
 assert.equal(secondPanel.nonopaque,0,theme+' Settings interior is opaque over the second owned page');
 assert.equal(secondPanel.sha256,firstPanel.sha256,theme+' Settings pixels are independent of two different live page colours');
 for(let channel=0;channel<3;channel++)assert.ok(Math.abs(secondPage.outside[channel]-Math.round([211,51,11][channel]/2+(theme==='light'?255:0)/2))<=1,theme+' second page still receives the exact 50% backdrop');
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
 return{theme,...observed,shaded,unshaded,transparent,nativeSlots,panelComposition:{firstPageColor:[31,71,111],secondPageColor:[211,51,11],firstPanel,secondPanel,transparentPanel,secondPage}};
}
async function cornerComposition(page,theme){
 const before=await page.evaluate(rectangles),saved=await page.evaluate(()=>MouseTest.model.appearance.surfaces||{}),reports=[];
 const geometry=panels=>panels.map(({id,x,y,width,height,clip,roundBottom})=>({id,x,y,width,height,clip,roundBottom}));
 const beforeNative=geometry(await page.evaluate(()=>integration.layouts.at(-1).panels));
 const hex=value=>{assert.match(value,/^#[0-9a-f]{6}$/i);return value.slice(1).match(/../g).map(channel=>parseInt(channel,16));};
 const shaded=rgb=>rgb.map(channel=>Math.round(channel/2+(theme==='light'?255:0)/2));
 const sameColor=(actual,expected,label)=>{assert.equal(actual[3],255,label+' remains opaque');for(let channel=0;channel<3;channel++)assert.ok(Math.abs(actual[channel]-expected[channel])<=1,label+': '+JSON.stringify({actual,expected}));};
 const update=async surface=>{
  const boundary=await page.evaluate(surface=>{const boundary={layouts:integration.layouts.length,calls:integration.calls.length};MouseTest.setAppearance(surface.restore?{surfaces:surface.restore}:MouseAppearance.changeSurface(MouseTest.model.appearance,MouseTest.model.theme,'workspace',surface));return boundary;},surface);
  await page.waitForFunction(boundary=>integration.layouts.length>boundary.layouts&&integration.calls.slice(boundary.calls).some(call=>call.method==='settingsOverlay'&&call.value.open),boundary);
 };
 try{
  for(const [name,surface]of [['default',null],['solid',{mode:'solid',color:'#D02C80',endColor:'#1659E1',angle:105,opacity:37}],['gradient',{mode:'gradient',color:'#E42A18',endColor:'#1659E1',angle:105,opacity:37}]]){
   if(surface)await update(surface);
   const value=await page.evaluate(()=>{const underlay=document.querySelector('#settings-grid-underlay'),style=getComputedStyle(underlay),paint=getComputedStyle(underlay,'::before');return{panels:integration.layouts.at(-1).panels,viewport:{width:innerWidth,height:innerHeight},settings:document.querySelector('#settings-dialog').getBoundingClientRect().toJSON(),underlay:{base:style.backgroundColor,paint:paint.background,clip:style.clipPath}};});
   assert.deepEqual(await page.evaluate(rectangles),before,theme+' '+name+' corner paint cannot move grid/AI');
   assert.deepEqual(geometry(value.panels),beforeNative,theme+' '+name+' corner paint cannot change native page geometry');
   const descriptor=value.panels.find(panel=>panel.id==='owned-a'),bounds=nativePanelGeometry(descriptor,value.viewport);assert.equal(bounds.roundBottom,12);
   const right=bounds.x+bounds.width,bottom=bounds.y+bounds.height;
   assert.ok(right<value.settings.x-12,'Owned corner samples stay outside Settings and its shadow');
   const points={outerLeft:{x:bounds.x+1,y:bottom-2},outerRight:{x:right-2,y:bottom-2},innerLeft:{x:bounds.x+9,y:bottom-2},innerRight:{x:right-10,y:bottom-2},squareTop:{x:bounds.x+1,y:bounds.y+1}};
   const workspaceAt=point=>{
    const gradient=descriptor.roundGradient;if(!gradient)return hex(descriptor.roundColor);
    const dx=gradient.x1-gradient.x0,dy=gradient.y1-gradient.y0,fraction=Math.max(0,Math.min(1,((point.x+.5-gradient.x0)*dx+(point.y+.5-gradient.y0)*dy)/(dx*dx+dy*dy))),a=hex(gradient.start),b=hex(gradient.end);
    return a.map((channel,index)=>channel+(b[index]-channel)*fraction);
   };
   const actual=await pixels(page,await page.screenshot({path:path.join(output,'settings-overlay-'+theme+'-corners-'+name+'.png'),scale:'css'}),points),expected={};
   for(const key of ['outerLeft','outerRight']){expected[key]=shaded(workspaceAt(points[key]));sameColor(actual[key],expected[key],theme+' '+name+' '+key+' follows full workspace paint below the 50% scrim');}
   for(const key of ['innerLeft','innerRight','squareTop']){expected[key]=shaded([31,71,111]);sameColor(actual[key],expected[key],theme+' '+name+' '+key+' exposes the unchanged page viewport');}
   if(name==='gradient'){assert.ok(descriptor.roundGradient);assert.ok(actual.outerLeft.slice(0,3).some((channel,index)=>Math.abs(channel-actual.outerRight[index])>=8),'Separate corners retain the spatial gradient rather than a midpoint colour');}
   await page.locator('#owned-native-plane').evaluate(element=>{element.hidden=true;});let transparent;
   try{transparent=await pixels(page,await page.screenshot({scale:'css',omitBackground:true}),points);}finally{await page.locator('#owned-native-plane').evaluate(element=>{element.hidden=false;});}
   for(const key of ['outerLeft','outerRight'])assert.deepEqual(transparent[key],actual[key],theme+' '+name+' corner remains opaque with the page removed');
   for(const key of ['innerLeft','innerRight','squareTop'])assert.ok(transparent[key][3]>=127&&transparent[key][3]<=128,theme+' '+name+' hole has only the half-opacity scrim: '+JSON.stringify({key,actual:transparent[key]}));
   reports.push({name,surface,bounds,points,expected,actual,transparent,underlay:value.underlay,roundColor:descriptor.roundColor,roundGradient:descriptor.roundGradient});
  }
 }finally{await update({restore:saved});}
 assert.deepEqual(await page.evaluate(rectangles),before,theme+' restoring workspace paint keeps the grid');
 return{theme,cases:reports};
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
async function barPresentation(page,theme){
 const modes=[];
 for(const paneMode of ['square','rounded']){
  checkpoint('bar-presentation',{theme,paneMode});
  await page.evaluate(mode=>MouseTest.setAppearance({paneMode:mode}),paneMode);
  await page.waitForFunction(mode=>document.documentElement.dataset.viewMode==='grid'&&document.documentElement.dataset.paneMode===mode,paneMode);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
  await page.mouse.move(5,200);
  const geometry=await page.evaluate(()=>{
   const bar=document.querySelector('.toolbar'),r=bar.getBoundingClientRect(),inset=parseFloat(getComputedStyle(document.body).getPropertyValue('--chrome-inset'))||0,workspace=document.querySelector('#workspace'),tabs=Array.from(document.querySelectorAll('#tabstrip .tab-item')),paneTop=Math.min(...Array.from(document.querySelectorAll('#stage .pane>.pane-head'),head=>head.getBoundingClientRect().top));
   const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const context=canvas.getContext('2d'),alpha=color=>{context.clearRect(0,0,1,1);context.fillStyle=color;context.fillRect(0,0,1,1);return context.getImageData(0,0,1,1).data[3]/255;};
   const add=document.querySelector('#new-tab'),addStyle=getComputedStyle(add);
   return{border:getComputedStyle(bar).borderBottomWidth,paddingTop:getComputedStyle(workspace).paddingTop,inset,tabs:tabs.map((tab,index)=>{const t=tab.getBoundingClientRect(),s=getComputedStyle(tab);return{active:tab.classList.contains('active'),top:t.top-r.top-inset,bottom:r.bottom-t.bottom,separator:paneTop-t.bottom,height:t.height,gap:index?t.left-tabs[index-1].getBoundingClientRect().right:null,radius:parseFloat(s.borderTopLeftRadius),alpha:alpha(s.backgroundColor),opacity:Number(s.opacity)};}),newTab:{width:addStyle.width,height:addStyle.height,radius:addStyle.borderRadius,alpha:alpha(addStyle.backgroundColor)},textPlus:!!document.querySelector('#global-zoom-button .mouse-text-plus svg[data-mingcute="add"]')};
  });
  assert.equal(geometry.border,'0px');assert.ok(geometry.tabs.some(t=>t.active)&&geometry.tabs.some(t=>!t.active));
  assert.equal(geometry.paddingTop,paneMode==='square'?'1px':'6px');
  for(const tab of geometry.tabs){
   assert.equal(tab.opacity,1,theme+' '+paneMode+' tab text and icons retain opacity');
   if(paneMode==='square'){assert.equal(tab.top,0);assert.equal(tab.bottom,0);assert.equal(tab.separator,1);assert.equal(tab.radius,0);if(tab.gap!==null)assert.equal(tab.gap,1);if(!tab.active)assert.ok(Math.abs(tab.alpha-.5)<=.01);}
   else{assert.ok(tab.top>=3&&tab.bottom>=3);assert.ok(tab.radius>=3);}
  }
  assert.equal(geometry.newTab.width,'28px');assert.equal(geometry.newTab.height,'28px');assert.equal(geometry.newTab.radius,'10px');assert.ok(geometry.newTab.alpha>0);assert.equal(geometry.textPlus,true);
  const selector='.toolbar button:not([data-window]):not(.tab-title):not(#new-tab),#statusbar button,#statusbar select';
  const idle=await page.locator(selector).evaluateAll(buttons=>buttons.filter(button=>button.getBoundingClientRect().width>0).map(button=>{
   const style=getComputedStyle(button);return{id:button.id||button.dataset.action||button.className,background:style.backgroundColor,image:style.backgroundImage,shadow:style.boxShadow,pressed:button.getAttribute('aria-pressed'),color:style.color};
  }));
  assert.ok(idle.length>=12);for(const button of idle){assert.equal(button.background,'rgba(0, 0, 0, 0)',theme+' idle tool '+button.id);if(button.id==='desktops-button')assert.notEqual(button.image,'none');else assert.equal(button.image,'none');assert.equal(button.shadow,'none');}
  const hovered=[];
  for(const id of ['private-button','new-tab','history-button','global-zoom-button','temperature-button','theme-button','settings-button']){
   await page.locator('#'+id).hover();await page.waitForFunction(id=>getComputedStyle(document.getElementById(id)).backgroundColor!=='rgba(0, 0, 0, 0)',id);
   hovered.push({id,background:await page.locator('#'+id).evaluate(button=>getComputedStyle(button).backgroundColor)});
   await page.mouse.move(5,200);
  }
  await page.locator('#desktops-button').hover();
  const nora=await page.locator('#desktops-button').evaluate(button=>{const s=getComputedStyle(button);return{background:s.backgroundColor,image:s.backgroundImage,shadow:s.boxShadow};});
  assert.equal(nora.background,'rgba(0, 0, 0, 0)');assert.notEqual(nora.image,'none');assert.equal(nora.shadow,'none');await page.mouse.move(5,200);
  await page.keyboard.press('Tab');await page.locator('#theme-button').focus();
  const focus=await page.locator('#theme-button').evaluate(button=>({visible:button.matches(':focus-visible'),outline:getComputedStyle(button).outlineStyle,width:getComputedStyle(button).outlineWidth,background:getComputedStyle(button).backgroundColor}));
  assert.equal(focus.visible,true);assert.equal(focus.outline,'solid');assert.equal(focus.width,'2px');assert.equal(focus.background,'rgba(0, 0, 0, 0)');
  await page.locator('#theme-button').evaluate(button=>button.blur());
  let lights;
  if(rendererPlatform==='darwin'){
  await page.waitForFunction(()=>[...document.querySelectorAll('.traffic-space [data-window]')].every(button=>Math.abs(Number(getComputedStyle(button).opacity)-.55)<.01));
  lights=await page.locator('.traffic-space [data-window]').evaluateAll(buttons=>buttons.map(button=>({action:button.dataset.window,color:getComputedStyle(button).backgroundColor,opacity:Number(getComputedStyle(button).opacity)})));
  assert.equal(lights.length,3);assert.equal(new Set(lights.map(light=>light.color)).size,3);
  await page.locator('.traffic-space').hover();await page.waitForFunction(()=>[...document.querySelectorAll('.traffic-space [data-window]')].every(button=>getComputedStyle(button).opacity==='1'));
  await page.mouse.move(5,200);await page.waitForFunction(()=>[...document.querySelectorAll('.traffic-space [data-window]')].every(button=>Math.abs(Number(getComputedStyle(button).opacity)-.55)<.01));
  }else{
   lights=await page.locator('.traffic-space [data-window]').evaluateAll(buttons=>buttons.map(button=>{const css=getComputedStyle(button),r=button.getBoundingClientRect();return{action:button.dataset.window,color:css.backgroundColor,opacity:Number(css.opacity),width:r.width,height:r.height,appRegion:css.webkitAppRegion};}));
   assert.deepEqual(lights.map(light=>light.action),['minimize','zoom','quit']);
   for(const light of lights){assert.equal(light.width,40);assert.equal(light.height,32);assert.equal(light.opacity,1);assert.equal(light.color,'rgba(0, 0, 0, 0)');assert.equal(light.appRegion,'no-drag');}
   const controls=await page.locator('.traffic-space').evaluate(node=>({right:node.getBoundingClientRect().right,toolbarRight:node.closest('.toolbar').getBoundingClientRect().right,width:node.getBoundingClientRect().width}));
   assert.ok(Math.abs(controls.right-controls.toolbarRight)<=1);assert.equal(controls.width,126);
   await page.locator('.traffic-space [data-window=quit]').hover();await page.waitForFunction(()=>getComputedStyle(document.querySelector('.traffic-space [data-window=quit]')).backgroundColor==='rgb(196, 43, 28)');
   await page.mouse.move(5,200);
  }
  const icons=await page.evaluate(()=>Object.fromEntries(['flash-button','history-button','temperature-button','theme-button','settings-button'].map(id=>{const button=document.getElementById(id),svg=button.querySelector('svg');return[id,{visible:button.getBoundingClientRect().width>0,name:svg.dataset.mingcute,fill:getComputedStyle(svg).fill,stroke:getComputedStyle(svg).stroke,path:svg.querySelector('path')?.getAttribute('d')}];})));
  for(const [id,name]of Object.entries({'flash-button':'flash','history-button':'history','temperature-button':'temperature','theme-button':'theme','settings-button':'settings'})){assert.equal(icons[id].visible,true);assert.equal(icons[id].name,name);assert.equal(icons[id].stroke,'none');assert.ok(icons[id].path);}
  assert.equal(await page.locator('#port-button,[data-action="port"],#home-share-indicator').count(),0);
  assert.deepEqual(await page.evaluate(()=>['openPort','homeShare','onHomeShare'].filter(name=>typeof MouseNative[name]==='function')),[]);
  const libraryIcons=await page.locator('#library-dialog [data-library]').evaluateAll(buttons=>buttons.map(button=>({kind:button.dataset.library,count:button.querySelectorAll('svg').length,icon:button.querySelector('.library-glyph>svg')?.dataset.mingcute})));assert.equal(libraryIcons.length,5);for(const icon of libraryIcons){assert.equal(icon.count,1);assert.ok(icon.icon);}
  const reload=await page.locator('.pane.active [data-pane-action=reload]').evaluate(button=>({icons:button.querySelectorAll('svg[data-mingcute=reload]').length,animated:!!button.querySelector('svg.mouse-reload-glyph'),legacy:!!button.querySelector('span.mouse-reload-glyph')}));assert.deepEqual(reload,{icons:1,animated:true,legacy:false});
  assert.equal(await page.evaluate(()=>integration.calls.filter(c=>['openPort','homeShare'].includes(c.method)).length),0);
  await page.screenshot({path:path.join(output,'chrome-tools-'+theme+'-'+paneMode+'.png'),scale:'css'});
  modes.push({theme,paneMode,geometry,idle,hovered,nora,lights,focus,icons,reload,libraryIcons,retiredPortAbsent:true});
 }
 return{theme,modes};
}
async function quickPanelComposition(page,theme){
 // Reproduce the owner's single-tab case using the actual classic view. The
 // native boundary below records descriptors; alpha proves the raised shell
 // does not paint the full-width bottom stripe over an unchanged viewport.
 await page.evaluate(()=>MouseTest.showClassic('owned-a'));
 await page.waitForFunction(()=>document.querySelectorAll('.pane').length===1&&integration.layouts.at(-1).panels.length===1);
 const before=await page.evaluate(rectangles),nativeBefore=await page.evaluate(()=>integration.layouts.at(-1).panels),reports=[];
 for(const [button,panel]of [['#temperature-button','#temperature-panel'],['#global-zoom-button','#global-zoom-panel'],['#input-language-more','#input-language-menu']]){
  for(const input of ['mouse','touch']){
   checkpoint('quick-panel-dismiss',{theme,panel,input});
   await page.locator(button).click();
   await page.waitForFunction(selector=>document.querySelector(selector).open&&document.body.classList.contains('quick-overlay-open')&&integration.calls.filter(call=>call.method==='settingsOverlay').at(-1)?.value.open,panel);
   assert.equal(await page.locator('body').evaluate(body=>body.classList.contains('settings-overlay-open')),false);
   assert.deepEqual(await page.evaluate(rectangles),before,theme+' '+panel+' retains the single-pane DOM');
   assert.deepEqual(await page.evaluate(()=>integration.layouts.at(-1).panels),nativeBefore,theme+' '+panel+' retains the native page descriptors');
   const box=await page.locator(panel).boundingBox(),slot=before.panes[0];
   const point={x:Math.floor(slot.left+32),y:Math.floor(Math.min(slot.bottom-32,box.y+24))};
   assert.ok(point.x<box.x&&point.y>=slot.top&&point.y<slot.bottom,'Outside dismissal point is on the native page beside the popup');
   await page.locator('#owned-native-plane').evaluate(element=>{element.hidden=true;});
   let rgba;try{rgba=(await pixels(page,await page.screenshot({scale:'css',omitBackground:true}),{outside:point})).outside;}
   finally{await page.locator('#owned-native-plane').evaluate(element=>{element.hidden=false;});}
   assert.equal(rgba[3],0,theme+' '+panel+' leaves the entire page beside the popup transparent');
   if(input==='mouse')await page.screenshot({path:path.join(output,'quick-'+theme+'-'+panel.slice(1)+'.png'),scale:'css'});
   if(input==='touch')await page.touchscreen.tap(point.x,point.y);else await page.mouse.click(point.x,point.y);
   await page.waitForFunction(selector=>!document.querySelector(selector).open&&!document.body.classList.contains('quick-overlay-open')&&integration.calls.filter(call=>call.method==='settingsOverlay').at(-1)?.value.open===false,panel);
   assert.equal(await page.locator(button).getAttribute('aria-expanded'),'false');
   assert.deepEqual(await page.evaluate(()=>integration.layouts.at(-1).panels),nativeBefore);
   reports.push({panel,input,outsideAlpha:rgba[3],nativeBoundsPreserved:true,dismissed:true});
  }
 }
 await page.evaluate(()=>{const r=document.querySelector('.pane .page-slot').getBoundingClientRect();integration.emit('onInputSuggestion',{token:'owned-correction',original:'ghbdtn',replacement:'привет',to:'ru',anchor:{field:{x:r.x+50,y:r.bottom-80,width:r.width-100,height:30},viewport:{x:r.x,y:r.y,width:r.width,height:r.height}}});});
 await page.waitForFunction(()=>MouseTest.inputLanguageUI.suggestion?.token==='owned-correction'&&document.body.classList.contains('quick-overlay-open'));
 const bubble=await page.locator('#input-correction-bubble').boundingBox();
 await page.mouse.click(before.panes[0].left+32,Math.min(before.panes[0].bottom-32,bubble.y+20));
 await page.waitForFunction(()=>!MouseTest.inputLanguageUI.suggestion&&!document.body.classList.contains('quick-overlay-open'));
 const decisions=await page.evaluate(()=>integration.calls.filter(call=>call.method==='inputLanguage'&&call.args?.token==='owned-correction'));
 assert.ok(decisions.length>0&&decisions.every(call=>call.action==='reject'),'Outside click dismisses a proposal without applying it');
 assert.deepEqual(await page.evaluate(()=>integration.layouts.at(-1).panels),nativeBefore);
 const selector='.pane [data-pane-action="fullscreen"]',readIcon=()=>page.locator(selector).evaluate(button=>({state:button.dataset.fullscreenIcon,path:button.querySelector('svg path').getAttribute('d'),pressed:button.getAttribute('aria-pressed')}));
 const expand=await readIcon();assert.equal(expand.state,'expand');
 await page.locator(selector).click();await page.waitForFunction(()=>!!MouseTest.model.focusPane);
 const restore=await readIcon();assert.equal(restore.state,'restore');assert.equal(restore.pressed,'true');assert.notEqual(restore.path,expand.path);
 await page.locator(selector).click();await page.waitForFunction(()=>!MouseTest.model.focusPane);
 assert.deepEqual(await readIcon(),expand,'Restoring the pane restores the outward SVG');
 await page.evaluate(()=>MouseTest.returnToGrid());await page.waitForFunction(()=>document.querySelectorAll('.pane').length===2&&integration.layouts.at(-1).panels.length===3);
 return{theme,cases:reports,proposalOutsideRejected:true,paneIcons:{expand,restore}};
}
async function settingsActionLayout(page,theme){
 const before=await page.evaluate(()=>({locale:MouseTest.model.locale,page:document.querySelector('.settings-nav-item[aria-current=page]')?.dataset.settingsPage||'overview'})),cases=[];
 try{
  for(const locale of ['ru','en']){
   await page.evaluate(value=>MouseTest.setLocale(value),locale);const seen=new Set();
   for(const section of ['workspace','privacy','capture','downloads']){
    await page.locator('.settings-navigation [data-settings-page='+section+']').click();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const geometry=await page.evaluate(()=>{
     const rect=node=>node.getBoundingClientRect().toJSON(),visible=node=>node.getBoundingClientRect().width>0;
     const buttons=[...document.querySelectorAll('#settings-dialog :is(.dialog-actions button,button[data-settings-action]):has(>svg)')].filter(visible).map(button=>{
      const walk=document.createTreeWalker(button,NodeFilter.SHOW_TEXT),text=[];let node;
      while((node=walk.nextNode()))if(node.data.trim()&&!node.parentElement.closest('svg')){const range=document.createRange();range.selectNodeContents(node);text.push(...[...range.getClientRects()].map(r=>r.toJSON()));}
      return{action:button.dataset.settingsAction||button.id,icon:rect(button.querySelector(':scope>svg')),text,button:rect(button)};
     });
     const checkboxes=[...document.querySelectorAll('#settings-filter-lists .filter-list-heading')].filter(visible).map(label=>({name:label.querySelector('strong').textContent,icon:rect(label.querySelector('input')),text:rect(label.querySelector('strong')),row:rect(label)}));
     return{buttons,checkboxes,width:innerWidth};
    });
    for(const button of geometry.buttons){
     seen.add(button.action);assert.ok(button.text.length>0,button.action+' has a visible text label');
     for(const text of button.text)assert.ok(text.left>=button.icon.right+3,locale+' '+button.action+' text stays to the right of its icon: '+JSON.stringify(button));
     const top=Math.min(...button.text.map(r=>r.top)),bottom=Math.max(...button.text.map(r=>r.bottom));
     assert.ok(Math.abs((button.icon.top+button.icon.bottom-top-bottom)/2)<=3,locale+' '+button.action+' icon and text are vertically centred');
    }
    if(section==='privacy'){
     assert.equal(geometry.checkboxes.length,2,'Both synthetic saved lists render in the actual Settings section');
     for(const row of geometry.checkboxes){assert.ok(row.text.left>=row.icon.right+5,row.name+' follows its checkbox');assert.ok(Math.abs((row.icon.top+row.icon.bottom-row.text.top-row.text.bottom)/2)<=3,row.name+' shares a horizontal row');assert.ok(row.icon.width<=20,row.name+' checkbox does not inherit a full-width input');}
     await page.locator('[data-settings-action=history]').scrollIntoViewIfNeeded();
     await page.screenshot({path:path.join(output,'settings-actions-'+theme+'-'+locale+'-'+geometry.width+'.png'),scale:'css'});
    }
    cases.push({locale,section,...geometry});
   }
   for(const action of ['desktops','new-desktop','history','bookmarks','screenshot','downloads'])assert.ok(seen.has(action),'The actual '+action+' button was checked in '+locale);
  }
 }finally{await page.evaluate(value=>{MouseTest.setLocale(value.locale);MouseTest.settingsUI.selectPage(value.page);},before);}
 return{theme,cases};
}
async function flashTransferLayout(browser,origin){
 // Run the shipped Flash page and controller. Only native saved-transfer and
 // folder actions are fixtures; no invitation, network or file transfer runs.
 const page=await browser.newPage({viewport:{width:420,height:1000}}),errors=[],cases=[];
 page.on('pageerror',error=>errors.push(error.message));
 try{
  await page.addInitScript(platform=>{
   const calls=[],completedId='c'.repeat(32);let appearance;
   const history={send:[{transferId:'a'.repeat(32),fileCount:2,totalBytes:1200000}],receive:[{transferId:'b'.repeat(32),fileCount:3,totalBytes:2800000}]};
   let completed=[{transferId:completedId,fileCount:1,totalBytes:4200000,folderName:'Полученные фотографии из отпуска'}];
   window.flashLayoutFixture={calls,completedId,theme:value=>appearance?.({theme:value})};
   window.MouseFlashNative={onAppearance:listener=>{appearance=listener;return()=>{};},call:async(action,payload={})=>{
    calls.push({action,payload});
    if(action==='config')return{platform,panel:true,surface:'files',theme:'light',locale:'ru',device:{deviceId:'d'.repeat(32),name:'Layout fixture',publicKey:'cHVibGlj'},broker:null,stunServers:[],freeLimitBytes:100000000000,blockBytes:1048576,account:null,receivedFolder:true};
    if(action==='list-resumable')return history;if(action==='list-completed')return completed;if(action==='list-contacts')return[];
    if(action==='open-received-folder')return{opened:true};
    if(action==='forget-transfer'){completed=completed.filter(item=>item.transferId!==payload.transferId);return{removed:true};}
    throw Error('Unexpected native action in layout fixture: '+action);
   }};
  },rendererPlatform);
  await page.goto(origin+'/flash/index.html');await page.waitForFunction(()=>document.querySelectorAll('#resumable-list li').length===3);
  assert.equal(await page.locator('html').getAttribute('data-platform'),rendererPlatform);
  for(const theme of ['light','dark'])for(const width of [300,420,640]){
   await page.setViewportSize({width,height:1000});await page.evaluate(value=>flashLayoutFixture.theme(value),theme);
   const rows=await page.locator('#resumable-list li').evaluateAll(items=>items.map(li=>{
    const entry=li.querySelector('.resume-entry'),label=entry.querySelector('span'),range=document.createRange();range.selectNodeContents(label);
    return{row:li.getBoundingClientRect().toJSON(),entry:entry.getBoundingClientRect().toJSON(),label:label.textContent,labelLines:range.getClientRects().length,scrollWidth:li.scrollWidth,clientWidth:li.clientWidth,actions:[...li.querySelectorAll('button:not(.resume-entry)')].map(button=>({action:button.dataset.action,bounds:button.getBoundingClientRect().toJSON()}))};
   }));
   assert.equal(rows.length,3);
   for(const row of rows){
    assert.ok(row.entry.width>=row.row.width-1,theme+' '+width+' transfer summary gets the row width');
    assert.equal(row.labelLines,1,theme+' '+width+' transfer label must not collapse into a column of letters: '+row.label);
    assert.ok(row.scrollWidth<=row.clientWidth+1,theme+' '+width+' transfer row has no horizontal overflow');
    for(const action of row.actions){assert.ok(action.bounds.top>=row.entry.bottom+7,'Transfer actions follow the summary');assert.ok(action.bounds.left>=row.row.left-1&&action.bounds.right<=row.row.right+1,'Transfer action stays inside its row');}
   }
   await page.locator('#resumable-panel').screenshot({path:path.join(output,'flash-transfers-'+theme+'-'+width+'.png'),scale:'css'});cases.push({theme,width,rows});
  }
  const completed=page.locator('#resumable-list li:has([data-action=open-folder])');
  await completed.locator('[data-action=open-folder]').click();
  await page.waitForFunction(()=>flashLayoutFixture.calls.some(call=>call.action==='open-received-folder')&&!document.querySelector('[data-action=open-folder]').disabled);
  await completed.locator('[data-action=delete]').click();await page.waitForFunction(()=>document.querySelectorAll('#resumable-list li').length===2);
  const actions=await page.evaluate(()=>flashLayoutFixture.calls.filter(call=>['open-received-folder','forget-transfer','resume-source'].includes(call.action)));
  assert.deepEqual(actions,[{action:'open-received-folder',payload:{transferId:'c'.repeat(32)}},{action:'forget-transfer',payload:{transferId:'c'.repeat(32),role:'complete'}}]);assert.deepEqual(errors,[]);
  return{cases,actions,scope:'Shipped HTML/CSS/controller with synthetic native saved-transfer metadata; no actual file operations'};
 }catch(error){await page.screenshot({path:path.join(output,'flash-transfers-failure.png'),fullPage:true}).catch(()=>{});throw error;}
 finally{await page.close();}
}
async function main(){const modulePath=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright');const {chromium}=require(modulePath);fs.mkdirSync(output,{recursive:true});const reports=[],errors=[],composition=[],corners=[],quickPanels=[],bars=[],settingsActions=[];let browser,page,minimumWindow;const server=http.createServer((req,res)=>{const name=decodeURIComponent((req.url||'/').split('?')[0]);if(name==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}if(name==='/owned-overlay-fixture.js'){res.setHeader('Content-Type','text/javascript');res.end(fixture);return;}if(name==='/mouse-flash-crypto.js'){res.setHeader('Content-Type','text/javascript');fs.createReadStream(path.resolve(root,'../mouse-flash-crypto.js')).pipe(res);return;}const file=path.resolve(root,'.'+name);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':file.endsWith('.js')?'text/javascript':file.endsWith('.svg')?'image/svg+xml':'application/octet-stream');fs.createReadStream(file).pipe(res);});
 try{await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE||undefined});page=await browser.newPage({viewport:{width:1440,height:960},hasTouch:true});page.setDefaultTimeout(30000);page.setDefaultNavigationTimeout(30000);checkpoint('page-boot');page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port);await page.waitForFunction(()=>document.documentElement.dataset.mouseReady==='true');
  // This explicit color fixture represents a page beneath the shell for DOM
  // composition checks. It is removed for the independent alpha assertion.
  await page.evaluate(()=>{const plane=document.createElement('div');plane.id='owned-native-plane';plane.setAttribute('aria-hidden','true');plane.style.cssText='position:fixed;inset:0;z-index:-1;pointer-events:none;background:rgb(31,71,111)';document.documentElement.append(plane);});
  for(const theme of ['light','dark']){
   await page.evaluate(theme=>MouseTest.setTheme(theme),theme);bars.push(await barPresentation(page,theme));checkpoint('quick-panels',{theme});quickPanels.push(await quickPanelComposition(page,theme));checkpoint('settings-composition',{theme});const before=await page.evaluate(rectangles);const nativeBefore=await page.evaluate(()=>integration.layouts.at(-1).panels);
   await page.locator('#settings-button').click();await page.waitForFunction(()=>integration.calls.some(c=>c.method==='settingsOverlay'&&c.value.open));await page.waitForFunction(()=>document.body.classList.contains('settings-overlay-open'));
   assert.deepEqual(await page.evaluate(rectangles),before,theme+' opening retains DOM grid/AI geometry');const after=await page.evaluate(()=>integration.layouts.at(-1).panels);for(const expected of nativeBefore){const actual=after.find(p=>p.id===expected.id);for(const key of ['x','y','width','height'])assert.equal(actual[key],expected[key],theme+' native descriptor '+key);}
   const shade=await page.evaluate(()=>{const s=getComputedStyle(document.body,'::after');return{background:s.backgroundColor,blur:s.backdropFilter,underlay:getComputedStyle(document.querySelector('#settings-grid-underlay')).clipPath,settings:getComputedStyle(document.querySelector('#settings-dialog')).position};});assert.equal(shade.background,theme==='dark'?'rgba(0, 0, 0, 0.5)':'rgba(255, 255, 255, 0.5)');assert.equal(shade.blur,'none');assert.equal(shade.settings,'absolute');assert.match(shade.underlay,/evenodd/);
   composition.push(await settledComposition(page,theme));corners.push(await cornerComposition(page,theme));reports.push(theme+': no layout/viewport reservation, theme-correct 50% layer, no blur');reports.push(theme+': settled panel opacity 1; actual pixels prove backdrop below controls');
   checkpoint('settings-actions',{theme,width:1440});settingsActions.push(await settingsActionLayout(page,theme));reports.push(theme+': Settings action labels and subscription names follow their icons and checkboxes in Russian and English');
   const divider=page.locator('#settings-divider');await divider.focus();await page.keyboard.press('ArrowLeft');assert.deepEqual(await page.evaluate(rectangles),before,theme+' resizing settings retains the grid');
   const closeStart=await page.evaluate(()=>({calls:integration.calls.length,open:integration.calls.filter(call=>call.method==='settingsOverlay').at(-1)?.value.open}));assert.equal(closeStart.open,true,theme+' close starts from a confirmed open overlay');
   await page.locator('#settings-dialog [data-close-dialog]').click();await page.waitForFunction(()=>!document.body.classList.contains('settings-overlay-open'));
   // applySide removes the body class immediately; native restoration and
   // marker cleanup belong to the next queued layout. Require a new close
   // receipt so an earlier theme's close cannot satisfy this boundary.
   await page.waitForFunction(after=>integration.calls.slice(after).some(call=>call.method==='settingsOverlay'&&call.value.open===false)&&!document.querySelector('[data-settings-native-page]'),closeStart.calls);
   assert.deepEqual(await page.evaluate(rectangles),before);assert.equal(await page.locator('[data-settings-native-page]').count(),0,theme+' close clears native slot markers');reports.push(theme+': resize and close preserve grid and AI');
  }
  checkpoint('backing-boundaries');await page.locator('#settings-button').click();await page.waitForFunction(()=>document.querySelector('[data-settings-native-page]'));const backing=await backingBoundaries(page);
  await page.evaluate(()=>MouseTest.changeLayout(3));await page.waitForFunction(()=>document.querySelectorAll('.pane').length===3);assert.equal(await page.locator('#settings-dialog').evaluate(e=>e.open),true);assert.equal(await page.locator('.pane').count(),3);
  const emptyPane=await page.locator('[data-pane="p3"] .page-slot').evaluate(slot=>({marked:slot.hasAttribute('data-settings-native-page'),home:!!slot.querySelector('.home-page'),homeDisplay:slot.querySelector('.home-page')?getComputedStyle(slot.querySelector('.home-page')).display:null}));assert.equal(emptyPane.marked,false);assert.equal(emptyPane.home,true);assert.notEqual(emptyPane.homeDisplay,'none');backing.emptyPane=emptyPane;reports.push('A real grid preset change stays visible while Settings remains open');
  const minimumViewport={width:800,height:650};minimumWindow=await settledSettingsViewport(page,minimumViewport);backing.minimumWindow=minimumWindow;assertSettingsViewport(minimumWindow,minimumViewport);reports.push('800 px minimum window keeps the panel within bounds');
  for(const theme of ['light','dark']){await page.evaluate(value=>MouseTest.setTheme(value),theme);checkpoint('settings-actions',{theme,width:800});settingsActions.push(await settingsActionLayout(page,theme));}
  checkpoint('flash-transfers');const flashTransfers=await flashTransferLayout(browser,'http://127.0.0.1:'+server.address().port);reports.push('Flash transfer labels and actions stay readable at 300, 420 and 640 px in both themes; folder and delete actions keep their transfer identity');
  assert.deepEqual(errors,[]);checkpoint('complete');const summary={schema:1,rendererPlatform,actualNative:false,chromiumSandbox:true,source:process.env.GITHUB_SHA?{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT}:null,version:fixtureVersion,passed:reports.length,reports,errors,composition,corners,quickPanels,bars,backing,settingsActions,flashTransfers,engine:await browser.version(),limitations:['Native surface elevation is mocked; installed desktop gate is separate','An owned flat-color fixture represents page pixels only for DOM composition checks','Flash native metadata and folder actions are fixtures; actual transfers are covered by separate native gates']};fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(summary,null,2)+'\n');console.log(JSON.stringify(summary,null,2));
 }catch(error){if(page)await page.screenshot({path:path.join(output,'failure.png')}).catch(()=>{});fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({message:error.message,stack:error.stack,errors,reports,minimumWindow},null,2));throw error;}finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}}
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={settledSettingsViewport,assertSettingsViewport};
