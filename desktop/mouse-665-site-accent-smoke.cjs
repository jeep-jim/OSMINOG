'use strict';
// Additive installed-page proof. Existing neutral Glass cases and input ledgers
// remain independent; these colors come through real HTTP page metadata/icons.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {createHash}=require('node:crypto'),{isDeepStrictEqual}=require('node:util');
const execute=require('node:util').promisify(require('node:child_process').execFile);
const THEMES=['light','dark','glass'],KINDS=['theme','favicon'],STATES=['idle','close-hover'];
const COLORS={theme:'#20a559',favicon:'#bc3737'},ROUTES={theme:'/site-accent-theme',favicon:'/site-accent-favicon',icon:'/site-accent-red.png'};
const sha=value=>createHash('sha256').update(value).digest('hex');
const rgb=hex=>[1,3,5].map(at=>parseInt(hex.slice(at,at+2),16));
function luminance(color){const [r,g,b]=color.map(n=>{const v=n/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;}
function contrast(a,b){const x=luminance(a),y=luminance(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
const composite=(top,bottom)=>top.slice(0,3).map((v,i)=>v*top[3]/255+bottom[i]*(1-top[3]/255));
function originalState(){const m=MouseTest.model;return{desktopId:m.desktopId,epoch:m.state.snapshot.epoch,theme:m.theme,appearance:structuredClone(m.appearance),storedAppearance:localStorage.getItem('mouseAppearance'),tree:structuredClone(m.tree),slots:structuredClone(m.slots),active:m.active,classic:m.classicTabId,tabOrder:[...m.tabOrder],pinnedPanes:structuredClone(m.pinnedPanes),ids:m.state.tabs.map(t=>t.id).sort()};}
function headerSetupState(){const m=MouseTest.model;return{desktopId:m.desktopId,epoch:m.state.snapshot.epoch,classic:m.classicTabId,tree:structuredClone(m.tree),slots:{...m.slots},header:[...document.querySelectorAll('#tabstrip .tab-item')].map(node=>node.dataset.tab)};}
async function distinctRendererFrames({js,record}){
 // Callback count alone is not two observed frame boundaries. Keep the shared
 // capture's absolute Node deadline; never manufacture an advancing timestamp.
 const deadline=record.startedAt+record.budgetMs,frames=[];
 const observed=record.rendererFrameCallbacks={values:[],count:0,omitted:0};
 while(frames.length<2){
  assert.ok(performance.now()<deadline,'Owned Glass capture deadline');
  const stamp=await js('new Promise(resolve=>requestAnimationFrame(resolve))');
  observed.count++;
  const value=Number.isFinite(stamp)?stamp:{type:typeof stamp,value:String(stamp)};
  if(observed.values.length<64)observed.values.push(value);else observed.omitted++;
  assert.ok(performance.now()<deadline,'Owned Glass capture deadline');
  assert.ok(Number.isFinite(stamp),'Actual renderer frame timestamp must be finite');
  assert.ok(!frames.length||stamp>=frames[0],'Actual renderer frame timestamp moved backwards');
  if(!frames.length||stamp>frames[0])frames.push(stamp);
 }
 return frames;
}
async function prepareHeader({original,created,click,until,js}){
 const anchorId=original.classic||original.slots?.[original.active];assert.ok(typeof anchorId==='string'&&original.ids.includes(anchorId));
 const selector='.tab-item[data-tab="'+anchorId+'"] .tab-title';await click(selector);
 // Grid headers contain placed tabs only. A real click on the original visible
 // tab enters classic view without changing the saved grid or placing fixtures.
 const after=await until(async()=>{const value=await js('('+headerSetupState.toString()+')()');return value.classic===anchorId&&created.every(row=>value.header.includes(row.id))?value:null;},'site accent original tab exposes the complete classic header');
 assert.equal(after.desktopId,original.desktopId);assert.equal(after.epoch,original.epoch);assert.deepEqual(after.tree,original.tree);assert.deepEqual(after.slots,original.slots);
 return{anchorId,selector,after};
}
function observe(){
 const m=MouseTest.model,root=document.documentElement,canvas=document.createElement('canvas');canvas.width=canvas.height=1;const context=canvas.getContext('2d');
 const rgba=value=>{if(!CSS.supports('color',value))throw Error('Invalid observed site-tab CSS color');context.clearRect(0,0,1,1);context.fillStyle=value;context.fillRect(0,0,1,1);return[...context.getImageData(0,0,1,1).data];};
 const rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 const control=node=>{const s=getComputedStyle(node);return{bounds:rect(node),text:node.textContent,color:s.color,rgba:rgba(s.color),background:s.backgroundColor,backgroundRGBA:rgba(s.backgroundColor),image:s.backgroundImage,opacity:Number(s.opacity),visible:s.visibility==='visible'&&s.display!=='none',hovered:node.matches(':hover'),disabled:node.disabled===true};};
 const tabs=[...document.querySelectorAll('#tabstrip .tab-item')].map(node=>{
  const s=getComputedStyle(node),icon=node.querySelector('.favicon'),foreground=[];
  const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);for(let text;text=walker.nextNode();)if(text.textContent.trim()){const range=document.createRange();range.selectNodeContents(text);for(const r of range.getClientRects())foreground.push({x:r.x,y:r.y,width:r.width,height:r.height});}
  for(const child of node.querySelectorAll('img,svg,.tab-close,.tab-mute')){const cs=getComputedStyle(child);if(cs.display!=='none'&&cs.visibility==='visible'&&Number(cs.opacity)>0)foreground.push(rect(child));}
  return{id:node.dataset.tab,active:node.classList.contains('active'),hovered:node.matches(':hover'),bounds:rect(node),opacity:Number(s.opacity),source:node.getAttribute('data-site-accent'),inkMode:node.getAttribute('data-site-ink'),accentEpoch:node.getAttribute('data-site-accent-epoch'),themeRGBA:rgba(s.getPropertyValue(root.dataset.glassTop==='true'?'--panel':'--mouse-active-tab-surface').trim()),themeInk:rgba(s.getPropertyValue('--text').trim()),surface:s.getPropertyValue('--mouse-tab-site-surface').trim(),ink:s.getPropertyValue('--mouse-tab-site-ink').trim(),hover:s.getPropertyValue('--mouse-tab-site-hover').trim(),background:s.backgroundColor,backgroundRGBA:rgba(s.backgroundColor),image:s.backgroundImage,color:s.color,rgba:rgba(s.color),title:control(node.querySelector('.tab-title')),close:control(node.querySelector('.tab-close')),foreground:foreground.filter(r=>r.width>0&&r.height>0),icon:icon?{source:icon.currentSrc||icon.src||'',complete:icon.complete===true,width:icon.naturalWidth||0,height:icon.naturalHeight||0}:null};
 }).filter(row=>row.bounds.width>0&&row.bounds.height>0&&row.bounds.x>=0&&row.bounds.x+row.bounds.width<=innerWidth);
 return{shell:{url:location.href,timeOrigin:performance.timeOrigin},viewport:{width:innerWidth,height:innerHeight},theme:m.theme,choice:root.dataset.themeChoice,glassTop:root.dataset.glassTop,glassBottom:root.dataset.glassBottom,density:document.querySelector('#tabstrip').dataset.density||'',activeId:m.classicTabId||m.slots[m.active],desktopId:m.desktopId,epoch:m.state.snapshot.epoch,tabs,models:m.state.tabs.map(t=>({id:t.id,url:t.url,favicon:t.favicon||'',siteColorEpoch:t.siteColorEpoch,siteColorPending:t.siteColorPending,siteThemeColor:t.siteThemeColor,siteFaviconReady:t.siteFaviconReady}))};
}
function validateObservation(ui,{kind,state,id,otherId,origin,epoch}){
 assert.ok(THEMES.includes(ui.choice));assert.ok(KINDS.includes(kind)&&STATES.includes(state));
 assert.equal(ui.activeId,id);assert.equal(ui.tabs.filter(t=>t.active).length,1);
 const tab=ui.tabs.find(t=>t.id===id),other=ui.tabs.find(t=>t.id===otherId),model=ui.models.find(t=>t.id===id);
 assert.ok(tab&&other&&model);assert.equal(tab.active,true);assert.equal(other.active,false);
 assert.equal(model.url,origin+ROUTES[kind]);assert.equal(model.siteColorPending,false);assert.ok(Number.isSafeInteger(model.siteColorEpoch)&&model.siteColorEpoch>0);if(epoch!==undefined)assert.equal(model.siteColorEpoch,epoch);
 assert.equal(model.siteThemeColor.toLowerCase(),kind==='theme'?COLORS.theme:'');assert.equal(model.siteFaviconReady,true);assert.equal(model.favicon,origin+ROUTES.icon);
 // The selected tab uses the toolbar theme even when the page sends a strong color.
 assert.equal(tab.source,null);assert.equal(tab.inkMode,null);assert.equal(tab.accentEpoch,null);
 assert.equal(tab.surface,'');assert.equal(tab.ink,'');assert.equal(tab.hover,'');assert.equal(tab.opacity,1);
 assert.deepEqual(tab.backgroundRGBA,[0,0,0,0]);assert.match(tab.image,/^linear-gradient[(].*50%.*1px/);
 const ink=tab.themeInk;assert.equal(ink[3],255);assert.equal(tab.themeRGBA[3],255);
 for(const color of Object.values(COLORS))assert.notDeepEqual(tab.themeRGBA,[...rgb(color),255]);
 assert.deepEqual(tab.rgba,ink);assert.deepEqual(tab.title.rgba,ink);assert.deepEqual(tab.close.rgba,ink);assert.equal(tab.title.opacity,1);assert.equal(tab.title.image,'none');assert.equal(tab.title.visible,true);
 assert.ok(contrast(ink.slice(0,3),tab.themeRGBA.slice(0,3))>=4.5,'Actual title contrast is at least4.5');
 assert.equal(tab.hovered,state==='close-hover');assert.equal(tab.close.hovered,state==='close-hover');assert.equal(tab.close.disabled,false);
 if(state==='close-hover'){assert.equal(tab.close.opacity,1);assert.equal(tab.close.visible,true);assert.equal(tab.close.image,'none');assert.ok(contrast(ink.slice(0,3),composite(tab.close.backgroundRGBA,tab.themeRGBA))>=3,'Actual hovered close glyph contrast is at least3');}
 const inactive=ui.tabs.filter(t=>!t.active),base=inactive.find(t=>t.id!==otherId)||other;assert.ok(inactive.length>=2);
 for(const t of inactive){assert.equal(t.source,null);assert.equal(t.inkMode,null);assert.equal(t.accentEpoch,null);assert.equal(t.surface,'');assert.equal(t.ink,'');assert.equal(t.hover,'');assert.equal(t.opacity,1);assert.equal(t.hovered,false);assert.equal(t.background,base.background);assert.equal(t.image,base.image);assert.deepEqual(t.rgba,base.rgba);}
 assert.ok(tab.icon?.complete&&/^data:image\/png;base64,/.test(tab.icon.source)&&tab.icon.source.length<=180000,'Actual decoded favicon uses its bounded owned data URI');
 return tab;
}
function observationFailure(ui,row,error){
 const text=(value,max=256)=>typeof value==='string'?value.slice(0,max):value,rect=value=>value?Object.fromEntries(['x','y','width','height'].map(key=>[key,value[key]])):null;
 const control=value=>value?{bounds:rect(value.bounds),color:text(value.color),rgba:value.rgba?.slice(0,4),background:text(value.background),backgroundRGBA:value.backgroundRGBA?.slice(0,4),image:text(value.image),opacity:value.opacity,visible:value.visible,hovered:value.hovered,disabled:value.disabled}:null;
 const ids=[row.id,row.otherId,ui.tabs?.find(tab=>!tab.active&&tab.id!==row.otherId)?.id].filter(Boolean);
 return{at:Date.now(),failure:{name:text(error.name,80),message:text(error.message,1024)},ui:{theme:ui.theme,choice:ui.choice,density:ui.density,activeId:text(ui.activeId),desktopId:text(ui.desktopId),epoch:text(ui.epoch),
  tabs:(ui.tabs||[]).filter(tab=>ids.includes(tab.id)).slice(0,3).map(tab=>({id:text(tab.id),active:tab.active,hovered:tab.hovered,bounds:rect(tab.bounds),source:text(tab.source),inkMode:text(tab.inkMode),accentEpoch:text(tab.accentEpoch),surface:text(tab.surface),ink:text(tab.ink),hover:text(tab.hover),background:text(tab.background),backgroundRGBA:tab.backgroundRGBA?.slice(0,4),image:text(tab.image),rgba:tab.rgba?.slice(0,4),opacity:tab.opacity,title:control(tab.title),close:control(tab.close)})),
  models:(ui.models||[]).filter(model=>[row.id,row.otherId].includes(model.id)).slice(0,2).map(model=>({id:text(model.id),url:text(model.url,2048),siteColorEpoch:model.siteColorEpoch,siteColorPending:model.siteColorPending,siteThemeColor:text(model.siteThemeColor),siteFaviconReady:model.siteFaviconReady}))}};
}
async function waitForObservation({row,read,until,label}){
 let last;
 try{return await until(async()=>{const ui=await read();try{validateObservation(ui,row);return ui;}catch(error){last=observationFailure(ui,row,error);return null;}},label);}
 catch(error){if(last)row.lastObservation=last;throw error;}
}
function samplePoints(tab,viewport,width,height){
 const sx=width/viewport.width,sy=height/viewport.height,r=tab.bounds;assert.ok(sx>=.25&&sx<=4&&Math.abs(sx-sy)<=1/Math.min(viewport.width,viewport.height));
 assert.ok(r.width>=36&&r.height>=24&&r.x>=0&&r.x+r.width<=viewport.width);
 const rows=[.25,.5,.75].map(f=>Math.floor((r.y+r.height*f)*sy));let x=Math.floor((r.x+r.width-12)*sx);
 for(;x>=Math.ceil((r.x+12)*sx);x--){const cx=(x+.5)/sx;if(rows.every(y=>tab.foreground.every(b=>cx<b.x-2||cx>b.x+b.width+2||(y+.5)/sy<b.y-2||(y+.5)/sy>b.y+b.height+2)))break;}
 assert.ok(x>=Math.ceil((r.x+12)*sx),'Actual neutral tab has a foreground-free sample column');return rows.map(y=>({x,y}));
}
function comparePixels({native,reference,ui,kind,state,id,otherId}){
 const {pixel}=require('./mouse-660-avatar-pixels.cjs'),{matchForeground}=require('./mouse-660-glass-capture.cjs');
 const tab=ui.tabs.find(t=>t.id===id),other=ui.tabs.find(t=>t.id===otherId),samples={};
 for(const [name,image]of Object.entries({native,reference})){
  samples[name]=samplePoints(tab,ui.viewport,image.width,image.height).map(point=>({point,rgba:pixel(image,point.x,point.y)}));
  for(const row of samples[name]){
   if(name==='native'||ui.glassTop!=='true')assert.equal(row.rgba[3],255);
   for(const color of Object.values(COLORS))assert.ok(row.rgba.slice(0,3).some((n,i)=>Math.abs(n-rgb(color)[i])>2),'Site paint leaked into neutral selection');
  }
  if(ui.glassTop!=='true')assert.ok(samples[name][0].rgba.slice(0,3).every((n,i)=>Math.abs(n-tab.themeRGBA[i])<=2),'Neutral top stop differs from toolbar paint');
 }
 const regions=[tab,other].map(t=>({selector:'.tab-item[data-tab="'+t.id+'"] .tab-title',bounds:t.title.bounds,foreground:t.title.rgba}));
 // decodePNG already returns the BGRA bitmap consumed by matchForeground.
 const foreground=matchForeground({native,reference,viewport:ui.viewport,regions});assert.equal(foreground.matched,true,'The first native frame contains both actual title glyphs');
 let close=null;if(state==='close-hover'){
  const r=tab.close.bounds,ink=tab.close.rgba,bg=composite(tab.close.backgroundRGBA,tab.themeRGBA),sx=reference.width/ui.viewport.width,sy=reference.height/ui.viewport.height,nx=native.width/ui.viewport.width,ny=native.height/ui.viewport.height;
  close={ink:0,background:0,missingInk:0,missingBackground:0};const near=(a,b)=>a[3]===255&&a.slice(0,3).every((n,i)=>Math.abs(n-b[i])<=2);
  for(let y=Math.ceil(r.y*sy);y<Math.floor((r.y+r.height)*sy);y++)for(let x=Math.ceil(r.x*sx);x<Math.floor((r.x+r.width)*sx);x++){
   const a=pixel(reference,x,y),b=pixel(native,Math.floor((x+.5)/sx*nx),Math.floor((y+.5)/sy*ny));
   if(near(a,ink)){close.ink++;if(!near(b,a))close.missingInk++;}else if(near(a,bg)){close.background++;if(!near(b,a))close.missingBackground++;}
  }
  assert.ok(close.ink>0&&close.background>0&&close.missingInk===0&&close.missingBackground===0,'Actual hovered close ink and backing must appear in the first native frame');
 }
 return{samples,foreground,close};
}

module.exports=async function siteAccent({mode,win,browser,js,click,until,nativeInput,output,config,report,persist,flush}){
 const original=await js('('+originalState.toString()+')()'),origin=new URL(config.url).origin,created=[],listeners=[];
 assert.equal(new URL(config.url).hostname,'127.0.0.1');assert.equal(new URL(config.url).protocol,'http:');
 const proof=report.checks.siteAccent={schema:1,version:'6.0.65',pid:process.pid,source:config.source,execution:config.execution,package:config.package,installed:report.installed,fixtureOnly:true,actualInstalled:true,passed:false,originalURL:config.url,origin,original,inputs:[],events:[],cases:[],created,retainedBefore:[],retainedAfter:[]};
 const retained=original.ids.map(id=>browser.tabs.get(id)).filter(Boolean),identities=async()=>Promise.all(retained.map(async tab=>{const wc=tab.view.webContents;assert.equal(browser.tabs.get(tab.id),tab);assert.equal(wc.isDestroyed(),false);return{id:tab.id,webContentsId:wc.id,page:await wc.executeJavaScript('({url:location.href,timeOrigin:performance.timeOrigin,width:innerWidth,height:innerHeight,scrollX,scrollY})'),bounds:tab.view.getBounds(),visible:tab.view.getVisible()};}));
 const ownClick=selector=>click(selector,proof.inputs),read=()=>js('('+observe.toString()+')()');
 const pageIdentity=async id=>{const tab=browser.tabs.get(id),wc=tab?.view.webContents;assert.ok(wc&&!wc.isDestroyed());return{id,webContentsId:wc.id,page:await wc.executeJavaScript('({url:location.href,timeOrigin:performance.timeOrigin,theme:document.querySelector("meta[name=theme-color]")?.content||"",icon:document.querySelector("link[rel=icon]")?.href||"",fixture:globalThis.mouse665SiteAccent||null})')};};
 const move=async selector=>{
  const bounds=win.getContentBounds(),zoom=win.webContents.getZoomFactor(),local=selector?await js(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`):null;
  const point=local?{x:Math.round(bounds.x+local.x*zoom),y:Math.round(bounds.y+local.y*zoom)}:{x:Math.round(bounds.x+bounds.width-8),y:Math.round(bounds.y+bounds.height-8)};
  const native=nativeInput.testPointer(point.x,point.y),actual=require('electron').screen.getCursorScreenPoint();assert.equal(native.postAccess,true);assert.equal(native.warpResult,0);assert.deepEqual(actual,point);
  return{source:'CGEvent',pid:process.pid,selector:selector||null,bounds,zoom,point,actual,native};
 };
 const capture=async row=>{
  const {captureFirstNativePair}=require('./mouse-660-glass-capture.cjs'),{decodePNG}=require('./mouse-660-avatar-pixels.cjs');
  const prefix=mode+'-site-accent-'+row.theme+'-'+row.kind+'-'+row.state,record=row.presentation={};await persist();
  const scene=async()=>{const material=nativeInput.testMaterial(),bounds=win.getBounds(),contentBounds=win.getContentBounds(),source=win.getMediaSourceId();assert.equal(material.pid,process.pid);assert.equal(material.attached,true);assert.equal(material.captureAlreadyAllowed,true);assert.ok(Number.isSafeInteger(material.windowNumber)&&material.windowNumber>0);assert.equal(Number(/^window:(\d+):/.exec(source)?.[1]),material.windowNumber);assert.deepEqual(bounds,contentBounds);assert.equal(win.isVisible(),true);assert.equal(win.isFocused(),true);const ui=await read();validateObservation(ui,row);return{pid:process.pid,webContentsId:win.webContents.id,windowNumber:material.windowNumber,captureAlreadyAllowed:material.captureAlreadyAllowed,attached:material.attached,visible:win.isVisible(),focused:win.isFocused(),source,bounds,contentBounds,zoom:win.webContents.getZoomFactor(),ui,pages:await Promise.all(created.map(t=>pageIdentity(t.id)))};};
  const saveImage=async(name,bytes,source,extra,write=true)=>{const file=path.join(output,name);if(write)await fs.writeFile(file,bytes);assert.ok(bytes.length>10000&&bytes.length<=16*1024*1024);const image=decodePNG(bytes);assert.ok(image.width>=800&&image.height>=600);return{...image,proof:{name,size:bytes.length,sha256:sha(bytes),width:image.width,height:image.height,source,...extra}};};
  const pair=await captureFirstNativePair({record,scene,framesSource:'renderer requestAnimationFrame after settled active tab',frames:()=>distinctRendererFrames({js,record}),native:async remaining=>{
   const name=prefix+'-native.png',file=path.join(output,name),number=record.before.windowNumber;await execute('/usr/sbin/screencapture',['-x','-o','-l',String(number),'-t','png',file],{timeout:Math.floor(remaining),maxBuffer:32768});
   const image=await saveImage(name,await fs.readFile(file),'macOS screencapture of owned NSWindow',{pid:process.pid,windowNumber:number},false);record.native=image.proof;return image;
  },shell:async()=>{const image=await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:false}),scale=Math.max(...image.getScaleFactors());const result=await saveImage(prefix+'-shell.png',image.toPNG({scaleFactor:scale}),'owned shell capturePage after first native frame',{webContentsId:win.webContents.id});record.reference=result.proof;return result;}});
  row.pixels=comparePixels({...row,native:pair.candidate,reference:pair.reference,ui:record.before.ui});await persist();
 };
 let primaryError;
 try{
  proof.retainedBefore=await identities();
  for(const kind of KINDS){
   const result=await js('MouseNative.browser("open",'+JSON.stringify({url:config.url,lane:'main'})+')'),id=result.id;assert.ok(typeof id==='string'&&!original.ids.includes(id));created.push({id,kind,url:origin+ROUTES[kind]});
   const tab=await until(()=>{const t=browser.tabs.get(id);return t&&!t.loading&&!t.error?t:null;},'owned neutral initial site tab');
   for(const event of ['did-change-theme-color','page-favicon-updated']){const listener=(_e,value)=>{if(proof.events.length>=64){proof.eventsDropped=(proof.eventsDropped||0)+1;return;}proof.events.push({id,webContentsId:tab.view.webContents.id,event,value,url:tab.view.webContents.getURL(),at:Date.now()});};tab.view.webContents.on(event,listener);listeners.push(()=>{if(!tab.view.webContents.isDestroyed())tab.view.webContents.removeListener(event,listener);});}
   await js('MouseNative.browser("navigate",'+JSON.stringify({id,url:origin+ROUTES[kind]})+')');
  }
  const ids=Object.fromEntries(created.map(row=>[row.kind,row.id]));
  proof.headerSetup=await prepareHeader({original,created,click:ownClick,until,js});
  for(const theme of THEMES){
   await ownClick('#temperature-button');await ownClick('[data-tone-theme="'+theme+'"]');await until(()=>js('document.documentElement.dataset.themeChoice==='+JSON.stringify(theme)),'actual site accent appearance choice');await ownClick('.pane.active .page-slot');
   for(const kind of KINDS){
    const id=ids[kind],otherId=ids[kind==='theme'?'favicon':'theme'];await ownClick('.tab-item[data-tab="'+id+'"] .tab-title');
    for(const state of STATES){const row={theme,kind,state,id,otherId,origin};proof.cases.push(row);row.pointer=await move(state==='close-hover'?'.tab-item[data-tab="'+id+'"] .tab-close':null);
     row.ui=await waitForObservation({row,read,until,label:'actual committed site color and pointer state'});row.epoch=row.ui.models.find(t=>t.id===id).siteColorEpoch;row.page=await pageIdentity(id);await capture(row);
    }
   }
   await ownClick('.tab-item[data-tab="'+ids.theme+'"] .tab-title');await move(null);const back={theme,kind:'theme',state:'idle',id:ids.theme,otherId:ids.favicon,origin};(proof.returns??=[]).push(back);back.ui=await waitForObservation({row:back,read,until,label:'original green tab reselected'});
  }
  const id=ids.theme,before=await pageIdentity(id),beforeUI=await read(),eventStart=proof.events.length;
  await js('MouseNative.browser("navigate",'+JSON.stringify({id,url:origin+ROUTES.favicon})+')');
  const row=proof.sameOrigin={kind:'favicon',state:'idle',id,otherId:ids.favicon,origin,before,beforeEpoch:beforeUI.models.find(t=>t.id===id).siteColorEpoch,eventStart};
  row.ui=await waitForObservation({row,read,until,label:'same-origin unchanged favicon survives a real document replacement'});row.after=await pageIdentity(id);row.eventEnd=proof.events.length;
  assert.equal(row.after.webContentsId,before.webContentsId);assert.notEqual(row.after.page.timeOrigin,before.page.timeOrigin);assert.ok(row.ui.models.find(t=>t.id===id).siteColorEpoch>row.beforeEpoch);assert.equal(proof.events.slice(eventStart).filter(e=>e.id===id&&e.event==='page-favicon-updated').length,0,'The identical native favicon URL set was actually deduplicated');
 }catch(error){primaryError=error;proof.failure={name:error.name,message:error.message};}
 finally{
  for(const off of listeners)off();
  try{
   for(const item of created)if(browser.state().tabs.some(t=>t.id===item.id))await js('MouseTest.mutateDesktopTabs("close-tab",'+JSON.stringify({id:item.id})+').then(()=>true)');
   await js(`(()=>{const o=${JSON.stringify(original)},m=MouseTest.model;if(m.desktopId!==o.desktopId||m.state.snapshot.epoch!==o.epoch)throw Error('Site accent room ownership changed');m.viewRequest=(m.viewRequest||0)+1;m.tree=o.tree;m.slots=o.slots;m.active=o.active;m.classicTabId=o.classic;m.tabOrder=o.tabOrder;m.pinnedPanes=o.pinnedPanes;MouseTest.setTheme(o.theme);MouseTest.setAppearance(o.appearance);MouseTest.renderTree();MouseTest.applySide();return MouseTest.save().then(()=>MouseFlush()).then(()=>true)})()`);
   await flush();proof.restored=await until(async()=>{const v=await js('('+originalState.toString()+')()');return isDeepStrictEqual(v,original)?v:null;},'site accent exact original preferences and tab set restored');
   proof.retainedAfter=await until(async()=>{const value=await identities();return isDeepStrictEqual(value,proof.retainedBefore)?value:null;},'original native pages retained after site accent fixture');
  }catch(error){proof.cleanupError={name:error.name,message:error.message};if(!primaryError)primaryError=error;}
  await persist();
 }
 if(primaryError)throw primaryError;assert.equal(proof.eventsDropped||0,0);proof.passed=true;await persist();return proof;
};
module.exports.fixtures={THEMES,KINDS,STATES,COLORS,ROUTES,contrast,composite,observe,originalState,headerSetupState,prepareHeader,validateObservation,observationFailure,waitForObservation,samplePoints,comparePixels};
