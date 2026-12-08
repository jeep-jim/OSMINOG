'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {newStartTabReady}=require('./mouse-614-badge-smoke.cjs');
const {nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
const currentFooter=require('./mouse-665-windows-retained-footer.cjs');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function until(f,label){for(let i=0;i<120;i++){if(await f())return;await sleep(50);}throw Error('Mouse615 timeout: '+label);}
const searchRemovedForVersion=version=>['6.0.36','6.0.46','6.0.47','6.0.65'].includes(version);
const hasFlashForVersion=version=>['6.0.46','6.0.47','6.0.65'].includes(version);
function createPointerTools({js,sendInputEvent,wait=sleep}){
 const point=async selector=>{
  const hit=await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(e)e.scrollIntoView({block:'nearest',inline:'nearest'});return (${nativeHitTarget.toString()})(e);})()`);
  assert.equal(hit.ready,true,'Mouse615 pointer target unavailable: '+selector+' '+JSON.stringify(hit));
  return{x:hit.x,y:hit.y};
 };
 const move=async selector=>{const p=await point(selector);sendInputEvent({type:'mouseMove',...p});await wait(180);return p;};
 const click=async selector=>{
  await move(selector);
  // The existing hover wait can span the sidebar's entrance animation. Its
  // earlier point may now lie outside the button, so remeasure and hit-test.
  const p=await point(selector);sendInputEvent({type:'mouseMove',...p});
  sendInputEvent({type:'mouseDown',...p,button:'left',clickCount:1});sendInputEvent({type:'mouseUp',...p,button:'left',clickCount:1});
 };
 return{move,click};
}

// The owner is the packaged app passed by retained-windows, not renderer data.
function footerOwnerScope(app,platform){
 assert.equal(typeof app?.getVersion,'function','Footer geometry requires its installed app owner');
 const version=app.getVersion();assert.equal(typeof version,'string');assert.ok(version.length>0);
 return{platform,version};
}
// Serialized unchanged into the installed renderer. Measure both shipped
// MingCute assets: the text SVG and the nested plus are one visible control.
function readZoomComposition(hitTarget,owner){
 const renderer={platform:globalThis.MouseNative?.platform,version:globalThis.MouseNative?.version};
 if(owner?.platform!=='win32'||owner?.version!=='6.0.65'||renderer.platform!==owner.platform||renderer.version!==owner.version)throw Error('Windows65 footer renderer does not match its installed owner');
 const nodes=[...document.querySelectorAll('#global-zoom-button')],button=nodes[0],view=document.defaultView;
 const rect=e=>{if(!e)return null;const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
 const visible=e=>{if(!e)return false;const r=rect(e);if(!(r.width>0&&r.height>0))return false;for(let node=e;node&&node!==button?.parentElement;node=node.parentElement){const s=view.getComputedStyle(node);if(s.display==='none'||['hidden','collapse'].includes(s.visibility)||Number(s.opacity)<=0)return false;}return true;};
 const children=button?[...button.children]:[],mainNodes=children.filter(e=>e.localName==='svg'),spans=children.filter(e=>e.localName==='span'&&e.classList.contains('mouse-text-plus')),span=spans[0],plusNodes=span?[...span.children].filter(e=>e.localName==='svg'):[];
 const svg=e=>e?{tag:e.localName,mingcute:e.getAttribute('data-mingcute'),viewBox:e.getAttribute('viewBox'),ariaHidden:e.getAttribute('aria-hidden'),bounds:rect(e),visible:visible(e),paths:[...e.querySelectorAll('path')].map(p=>({d:p.getAttribute('d'),bounds:rect(p),visible:visible(p),fill:view.getComputedStyle(p).fill}))}:null;
 const main=svg(mainNodes[0]),plus=svg(plusNodes[0]);let union=null;
 if(main&&plus){const x=Math.min(main.bounds.x,plus.bounds.x),y=Math.min(main.bounds.y,plus.bounds.y),right=Math.max(main.bounds.right,plus.bounds.right),bottom=Math.max(main.bounds.bottom,plus.bounds.bottom);union={x,y,width:right-x,height:bottom-y,right,bottom};}
 return{renderer,count:nodes.length,tag:button?.localName,type:button?.type,inLibrary:button?.parentElement===document.querySelector('#footer-library'),label:button?.getAttribute('aria-label'),handler:typeof button?.onclick==='function',button:rect(button),hit:hitTarget(button),mainCount:mainNodes.length,spanCount:spans.length,plusCount:plusNodes.length,svgCount:button?.querySelectorAll('svg').length,span:span?{tag:span.localName,ariaHidden:span.getAttribute('aria-hidden'),bounds:rect(span),visible:visible(span),pointerEvents:view.getComputedStyle(span).pointerEvents}:null,main,plus,union};
}
function assertZoomComposition(value,item,owner,diagnostic){
 assert.equal(currentFooter.isCurrent(owner?.platform,owner?.version),true);
 assert.deepEqual(value?.renderer,{platform:'win32',version:'6.0.65'});
 assert.equal(value.count,1);assert.equal(value.tag,'button');assert.equal(value.type,'button');assert.equal(value.inLibrary,true);assert.equal(value.label,item.label);assert.equal(value.handler,true);assert.equal(value.hit?.ready,true,'T+ retains an exposed own-control native input target');
 assert.equal(value.mainCount,1);assert.equal(value.spanCount,1);assert.equal(value.plusCount,1);assert.equal(value.svgCount,2);
 const {main,plus,span,button,union}=value,finite=r=>{for(const key of ['x','y','width','height','right','bottom'])assert.equal(Number.isFinite(r?.[key]),true);assert.equal(r.right,r.x+r.width);assert.equal(r.bottom,r.y+r.height);};
 for(const [node,name,size]of [[main,'text',15],[plus,'add',8]]){assert.equal(node?.tag,'svg');assert.equal(node.mingcute,name);assert.equal(node.viewBox,'0 0 24 24');assert.equal(node.ariaHidden,'true');assert.equal(node.visible,true);finite(node.bounds);assert.equal(node.bounds.width,size,diagnostic);assert.equal(node.bounds.height,size,diagnostic);assert.ok(node.paths.length>0);for(const p of node.paths){assert.equal(typeof p.d,'string');assert.ok(p.d.trim().length>0);assert.equal(p.visible,true);finite(p.bounds);assert.ok(p.bounds.width>0&&p.bounds.height>0);assert.ok(p.fill&&p.fill!=='none','Both T+ assets retain painted paths');}}
 assert.equal(span?.tag,'span');assert.equal(span.ariaHidden,'true');assert.equal(span.visible,true);assert.equal(span.pointerEvents,'none');finite(span.bounds);assert.equal(span.bounds.width,8);assert.equal(span.bounds.height,8);assert.deepEqual(span.bounds,plus.bounds);
 finite(button);for(const key of ['x','y','width','height','right']){assert.equal(main.bounds[key],item.icon[key],diagnostic);assert.equal(button[key],item.button[key],diagnostic);}
 assert.equal(plus.bounds.x-main.bounds.right,-2,'The shipped T+ assets retain their two-pixel overlap');
 const x=Math.min(main.bounds.x,plus.bounds.x),y=Math.min(main.bounds.y,plus.bounds.y),right=Math.max(main.bounds.right,plus.bounds.right),bottom=Math.max(main.bounds.bottom,plus.bounds.bottom);
 assert.deepEqual(union,{x,y,width:right-x,height:bottom-y,right,bottom});assert.equal(union.width,21);
 assert.ok(union.x>=button.x&&union.right<=button.right&&union.y>=button.y&&union.bottom<=button.bottom,'Both T+ assets remain inside their own control');
 assert.ok(Math.abs(union.x+union.width/2-button.x-button.width/2)<=1&&Math.abs(union.y+union.height/2-button.y-button.height/2)<=1,'Footer T+ composition is visually centred: '+diagnostic);
}
function assertFooterIcons(controls,owner,theme,width){
 const current=currentFooter.isCurrent(owner?.platform,owner?.version);
 if(current)assert.equal(controls.icons.filter(item=>item.id==='global-zoom-button').length,1,'The current T+ control is measured exactly once');
 for(const item of controls.icons){const {icon,button}=item,diagnostic=JSON.stringify({theme,width,...item});assert.equal(icon.width,15,diagnostic);assert.equal(icon.height,15,diagnostic);
  if(current&&item.id==='global-zoom-button')assertZoomComposition(controls.zoomComposition,item,owner,diagnostic);
  else assert.ok(Math.abs(icon.x+icon.width/2-button.x-button.width/2)<=1&&Math.abs(icon.y+icon.height/2-button.y-button.height/2)<=1,'Footer icon is visually centred: '+diagnostic);
 }
}

module.exports=async({app,win,browser})=>{
 const footerScope=footerOwnerScope(app,process.platform),version=await win.webContents.executeJavaScript('MouseNative.version'),tileSearchRemoved=searchRemovedForVersion(version),hasFlash=hasFlashForVersion(version),hasNotebook=currentFooter.isCurrent(footerScope.platform,footerScope.version);
 if(hasNotebook)assert.equal(version,footerScope.version,'Footer renderer version matches its installed owner');
 const js=s=>win.webContents.executeJavaScript(s),bounds=win.getBounds(),theme=await js('MouseTest.model.theme'),beforeIds=new Set(browser.state().tabs.map(t=>t.id)),footerCases=[];
 const {move,click}=createPointerTools({js,sendInputEvent:event=>win.webContents.sendInputEvent(event)});
 try{
  win.show();win.focus();win.setSize(1440,960);await sleep(200);
  for(const theme of ['light','dark']){
   await js(`MouseTest.setTheme('${theme}')`);await move('#settings-button');
   const look=await js(`(()=>{const b=document.querySelector('#new-tab'),n=document.querySelector('#desktops-button'),r=b.getBoundingClientRect(),nr=n.getBoundingClientRect(),bar=document.querySelector('#statusbar').getBoundingClientRect(),rim=getComputedStyle(n,'::before');return{plus:[r.width,r.height],round:getComputedStyle(b).borderRadius,opacity:getComputedStyle(b.querySelector('svg')).opacity,label:b.getAttribute('aria-label'),burrow:[nr.width,nr.height],center:nr.x+nr.width/2,viewport:innerWidth,baseline:nr.bottom-bar.bottom,rimDisplay:rim.display,rimContent:rim.content}})()`);
   assert.deepEqual(look.plus,[28,28]);assert.equal(look.round,'10px');assert.equal(look.opacity,'1');assert.equal(look.label,'Новая вкладка');assert.deepEqual(look.burrow,[36,23]);assert.ok(Math.abs(look.center-look.viewport/2)<.01);assert.ok(Math.abs(look.baseline)<.05);assert.ok(look.rimDisplay==='none'||look.rimContent==='none','628 keeps the button shape without its decorative rim');
   await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');await sleep(250);
   await fs.writeFile('mouse-621-bottom-burrow-'+theme+'.png',(await win.capturePage()).toPNG());
   await move('#new-tab');assert.equal(await js('getComputedStyle(document.querySelector(".burrow-plus")).opacity'),'1');
   await move('#settings-button');assert.equal(await js('getComputedStyle(document.querySelector(".burrow-plus")).opacity'),'1');
   for(const width of [800,1100,1440]){
    win.setSize(width,900);await sleep(180);
    const g=await js(`(()=>{const lib=document.querySelector('#footer-library'),r=lib.getBoundingClientRect(),a=document.querySelector('#ai-toggle').getBoundingClientRect(),left=document.querySelector('#footer-left').getBoundingClientRect(),buttons=[...lib.querySelectorAll('button')],footer=document.querySelector('#statusbar');return{count:buttons.length,label:lib.getAttribute('aria-label'),actions:buttons.map(b=>b.id==='emoji-button'?'emoji':b.id==='global-zoom-button'?'zoom':${hasNotebook}&&b.id==='notebook-button'?'notebook':b.id==='documents-button'?'documents':b.dataset.action),gap:a.left-r.right,space:r.left-left.right,right:document.querySelector('#settings-button').getBoundingClientRect().right,width:innerWidth,overflow:footer.scrollWidth-footer.clientWidth,duplicate:['history-button','downloads-button','documents-button'].some(id=>document.querySelectorAll('#'+id).length!==1)}})()`);
    if(hasNotebook){g.currentWindows65=await js(`(${currentFooter.readFooter.toString()})(${nativeHitTarget.toString()})`);currentFooter.assertFooter(g.currentWindows65,footerScope);}
    assert.equal(g.count,(tileSearchRemoved?6:7)+(hasFlash?1:0)+(hasNotebook?1:0));assert.equal(g.label,hasFlash?'Эмодзи, масштаб, история, закладки, загрузки, Флэш и скриншот':tileSearchRemoved?'Эмодзи, масштаб, история, закладки, загрузки и скриншот':'Поиск, эмодзи, масштаб, история, закладки, загрузки и скриншот');assert.deepEqual(g.actions,[...(tileSearchRemoved?[]:['tile-search']),'emoji','zoom',...(hasNotebook?['notebook']:[]),'history','bookmarks','downloads',...(hasFlash?['flash']:[]),'screenshot']);assert.equal(g.duplicate,false);assert.ok(g.space>=0,'groups may not overlap: '+JSON.stringify(g));assert.ok(g.gap>=12&&g.gap<=24,'library and AI retain a modest group gap: '+JSON.stringify(g));assert.ok(g.right<=g.width+1);assert.ok(g.overflow<=1,'footer must fit: '+JSON.stringify(g));
    const controls=await js(`(()=>{const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right}},group=document.querySelector('#footer-left .control-group'),right=document.querySelector('#footer-right'),brand=document.querySelector('.brand img'),nora=document.querySelector('#desktops-button'),icons=[...document.querySelectorAll('#footer-left button>svg,#footer-library button>svg,#footer-right>[data-action=settings]>svg,#footer-right>[data-action=theme]>svg')].filter(e=>e.parentElement.id!=='private-button');const privateButton=document.querySelector('#private-button'),privateRect=rect(privateButton),toolbar=document.querySelector('.toolbar'),theme=document.querySelector('#theme-button'),settings=document.querySelector('#settings-button');return{privacy:{parent:privateButton.parentElement.className,bounds:privateRect,icon:rect(privateButton.querySelector('svg')),toolbar:rect(toolbar),traffic:rect(document.querySelector('.traffic-space')),hit:privateButton.contains(document.elementFromPoint(privateRect.x+privateRect.width/2,privateRect.y+privateRect.height/2)),appRegion:getComputedStyle(privateButton).getPropertyValue('-webkit-app-region'),single:document.querySelectorAll('#private-button').length===1},themeBeforeSettings:theme.nextElementSibling===settings,left:[...group.children].map(e=>e.dataset.action),right:[...right.children].map(e=>e.id||e.dataset.action),brand:rect(brand),source:brand.getAttribute('src'),leftBox:rect(document.querySelector('#footer-left')),rightBox:rect(right),nora:rect(nora),groupGap:parseFloat(getComputedStyle(group).gap),groupSpace:parseFloat(getComputedStyle(group).marginRight),icons:icons.map(e=>({id:e.parentElement.id||null,action:e.parentElement.dataset.action||null,label:e.parentElement.getAttribute('aria-label'),icon:rect(e),button:rect(e.parentElement)})),footerSettings:document.querySelectorAll('#statusbar [data-action=settings]').length,footerClosePane:document.querySelectorAll('#statusbar [data-action=remove-pane]').length,footerDocuments:document.querySelectorAll('#statusbar #documents-button').length,footerFullscreen:document.querySelectorAll('#statusbar [data-action=fullscreen]').length,documentMenu:!!document.querySelector('#settings-dialog #documents-button')};})()`);
    assert.deepEqual(controls.left,['website']);assert.deepEqual(controls.right.slice(-2),['theme-button','settings-button']);assert.equal(controls.themeBeforeSettings,true);assert.equal(controls.privacy.parent,'toolbar');assert.equal(controls.privacy.single,true);assert.equal(controls.privacy.hit,true);assert.equal(controls.privacy.appRegion,'no-drag');assert.equal(controls.privacy.icon.width,24);assert.equal(controls.privacy.icon.height,14);assert.ok(controls.privacy.bounds.y>=controls.privacy.toolbar.y&&controls.privacy.bounds.y+controls.privacy.bounds.height<=controls.privacy.toolbar.y+controls.privacy.toolbar.height,'Privacy stays inside the top toolbar');assert.ok(controls.privacy.bounds.x<120,'Privacy stays in the top-left corner');if(process.platform==='darwin')assert.ok(controls.privacy.bounds.x>=controls.privacy.traffic.right,'Privacy does not cover traffic lights');assert.equal(controls.right.includes('language-select'),false);assert.ok(controls.right.indexOf('temperature-button')>controls.right.indexOf('version-button'));assert.ok(controls.right.indexOf('input-language-button')>controls.right.indexOf('temperature-button'));
    assert.equal(controls.brand.width,19);assert.equal(controls.brand.height,17);assert.equal(controls.source,process.platform==='win32'?'mouse-head-smooth.svg':'mouse-head.svg');
    assert.ok(controls.leftBox.right<=controls.nora.x&&controls.nora.right<=controls.rightBox.x,'Neither group covers the central Nora control: '+JSON.stringify(controls));assert.ok(controls.groupGap>=4&&controls.groupSpace>=6,'Footer groups retain breathing room');
    assert.equal(controls.footerSettings,1);assert.equal(controls.footerClosePane,0);assert.equal(controls.footerDocuments,0);assert.equal(controls.footerFullscreen,0);assert.equal(controls.documentMenu,true);
    try{if(hasNotebook)controls.zoomComposition=await js(`(${readZoomComposition.toString()})(${nativeHitTarget.toString()},${JSON.stringify(footerScope)})`);assertFooterIcons(controls,footerScope,theme,width);}
    catch(error){await fs.writeFile('mouse-632-footer-failure.json',JSON.stringify({theme,width,...g,controls,error:error.message},null,2)+'\n');await fs.writeFile('mouse-632-footer-failure.png',(await win.capturePage()).toPNG());throw error;}
    footerCases.push({theme,width,...g,controls});await fs.writeFile('mouse-632-footer-'+theme+'-'+width+'.png',(await win.capturePage()).toPNG());
   }
   for(const action of ['history','bookmarks','downloads']){
    await click('#footer-library [data-action="'+action+'"]');
    await until(()=>js(`document.querySelector('#library-dialog').open&&document.querySelector('[data-library="${action}"]').getAttribute('aria-pressed')==='true'`),'original '+action+' action');
    await click('#library-close');await until(()=>js('!document.querySelector("#library-dialog").open'),'library close');
   }
  }
  const tabIds=await js('MouseTest.model.state.tabs.map(t=>t.id)'),count=tabIds.length;await click('#new-tab');await until(()=>newStartTabReady({js,beforeIds:tabIds}),'burrow real pointer creates and selects start tab');
  assert.equal(await js('MouseTest.model.state.tabs.length'),count+1);
  assert.equal(await js('MouseTest.model.state.tabs.find(t=>t.id===MouseTest.model.classicTabId).internal'),true);
  const interactions=await require('./mouse-632-controls-smoke.cjs')({win,browser,js,click,until,ownerScope:footerScope});
  console.log('MOUSE_616_ARCH_PLUS_AND_SEPARATE_FOOTER_BOTH_THEMES_PASS');
  console.log('MOUSE_621_TOP_PLUS_BOTTOM_BURROW_BOTH_THEMES_PASS');
  await fs.writeFile('mouse-632-footer.json',JSON.stringify({version:await js('MouseNative.version'),platform:process.platform,arch:process.arch,...(tileSearchRemoved?{removedFeatures:['tile-search']}:{ }),screenshotOrder:true,balancedIconBoxes:true,groupsSeparated:true,narrowWindowFits:true,centerBurrowRetained:true,documentsInMenu:true,cases:footerCases,...interactions},null,2)+'\n');console.log('MOUSE_632_FOOTER_LAYOUT_BOTH_THEMES_PASS');
 }finally{
  await js('MouseTest.browsing.close()').catch(()=>{});
  for(const t of browser.state().tabs)if(!beforeIds.has(t.id))await browser.command('close',{id:t.id});
  await js(`MouseTest.setTheme(${JSON.stringify(theme)})`);win.setBounds(bounds);
 }
};
module.exports.searchRemovedForVersion=searchRemovedForVersion;
module.exports.hasFlashForVersion=hasFlashForVersion;
module.exports.createPointerTools=createPointerTools;
module.exports.footerOwnerScope=footerOwnerScope;
module.exports.readZoomComposition=readZoomComposition;
module.exports.assertFooterIcons=assertFooterIcons;
