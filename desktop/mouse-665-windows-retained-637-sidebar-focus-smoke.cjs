'use strict';
// Installed-app proof: real sidebar controls, real input into a dimmed guest,
// a strict-CSP owned site and real OS pixels from native and shell-owned panes.
const assert=require('node:assert/strict'),http=require('node:http');
const {pageHTML}=require('./mouse-631-smoke-helpers.cjs'),L=require('./mouse/layout.js');
const ORIGINAL=[37,143,191],DIMMED=[32,123,164];
function ownedPage(){
 const source=pageHTML(5),match=source.match(/<style>([\s\S]*?)<\/style>/);assert.ok(match);
 const css=match[1]+'\nhtml::before{content:"owned decoration";position:fixed;right:8px;bottom:8px;color:#314256}main{filter:contrast(1);transform:translateZ(0)}#dim-witness{position:fixed;left:24px;top:174px;width:96px;height:48px;background:rgb(37,143,191);z-index:10}#dim-click{position:fixed;left:24px;top:222px;width:120px;height:30px;z-index:10}';
 const html=source.replace(match[0],'<link rel="stylesheet" href="/site.css">').replace('</body>','<div id="dim-witness"></div><button id="dim-click">Owned click</button><script>globalThis.mouse637DimClicks=[];document.querySelector("#dim-click").onclick=event=>mouse637DimClicks.push({trusted:event.isTrusted,at:performance.now()});</script></body>');
 return{html,css};
}
function shellReadback(){
 const m=MouseTest.model,style=e=>{const c=getComputedStyle(e);return{backgroundColor:c.backgroundColor,backgroundImage:c.backgroundImage,backdropFilter:c.backdropFilter,borderColor:c.borderLeftColor,color:c.color}},pseudo=getComputedStyle(document.body,'::after'),w=document.querySelector('#mouse-637-shell-witness'),r=w.getBoundingClientRect(),slot=document.querySelector('.pane[data-pane="p3"] .page-slot').getBoundingClientRect();
 return{overlay:document.body.classList.contains('settings-overlay-open'),theme:m.theme,settingsOpen:m.settingsOpen,libraryOpen:m.libraryOpen,dimmed:document.body.classList.contains('sidebar-dimmed'),mask:{content:pseudo.content,backgroundColor:pseudo.backgroundColor,pointerEvents:pseudo.pointerEvents,position:pseudo.position,backdropFilter:pseudo.backdropFilter,bounds:{x:parseFloat(pseudo.left),y:parseFloat(pseudo.top),width:parseFloat(pseudo.width),height:parseFloat(pseudo.height)}},viewport:{width:innerWidth,height:innerHeight},chromeWitnesses:['mouse-646-top-witness','mouse-646-bottom-witness'].map(id=>{const e=document.getElementById(id),b=e.getBoundingClientRect();return{id,point:{x:b.x+b.width/2,y:b.y+b.height/2},color:getComputedStyle(e).backgroundColor}}),toolbar:style(document.querySelector('.toolbar')),settings:style(document.querySelector('#settings-dialog')),library:style(document.querySelector('#library-dialog')),start:{id:m.slots.p3,internal:m.state.tabs.find(t=>t.id===m.slots.p3)?.internal===true,visible:!!document.querySelector('.pane[data-pane="p3"] .home-page'),slotBounds:{x:slot.x,y:slot.y,width:slot.width,height:slot.height}},witness:{point:{x:r.x+r.width/2,y:r.y+r.height/2},color:getComputedStyle(w).backgroundColor}};
}
function guestReadback(){
 const host=document.querySelector('[data-mouse-sidebar-dim]'),button=document.querySelector('#dim-click'),witness=document.querySelector('#dim-witness'),r=witness.getBoundingClientRect(),b=button.getBoundingClientRect(),css=host&&getComputedStyle(host),h=host?.getBoundingClientRect();
 return{mask:host?{count:document.querySelectorAll('[data-mouse-sidebar-dim]').length,ariaHidden:host.getAttribute('aria-hidden'),inert:host.inert,closedShadow:host.shadowRoot===null,pointerEvents:css.pointerEvents,backdropPointerEvents:getComputedStyle(host,'::backdrop').pointerEvents,popoverOpen:host.matches(':popover-open'),bounds:{x:h.x,y:h.y,width:h.width,height:h.height}}:null,viewport:{width:innerWidth,height:innerHeight},author:{filter:getComputedStyle(document.querySelector('main')).filter,transform:getComputedStyle(document.querySelector('main')).transform,before:getComputedStyle(document.documentElement,'::before').content},buttonReceivesPoint:document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)===button,clicks:mouse637DimClicks.slice(),witness:{point:{x:r.x+r.width/2,y:r.y+r.height/2},color:getComputedStyle(witness).backgroundColor}};
}
function assertGuest(value,enabled){
 assert.equal(value.buttonReceivesPoint,true,'The actual native document hit target remains its original button');
 if(!enabled){assert.equal(value.mask,null,'Closing the sidebar removes the owned page layer');return;}
 const m=value.mask;assert.ok(m);assert.equal(m.count,1);assert.equal(m.ariaHidden,'true');assert.equal(m.inert,true);assert.equal(m.closedShadow,true);assert.equal(m.pointerEvents,'none');assert.equal(m.backdropPointerEvents,'none');assert.equal(m.popoverOpen,true);
 for(const [key,expected]of Object.entries({x:0,y:0,width:value.viewport.width,height:value.viewport.height}))assert.ok(Math.abs(m.bounds[key]-expected)<1.1,'Owned native dim bounds fill '+key);
}
function assertShell(value,enabled,kind,{overlay=false}={}){
 assert.equal(value.dimmed,enabled);assert.equal(value.settingsOpen,kind==='settings');assert.equal(value.libraryOpen,kind==='library');assert.equal(value.start.internal,true);assert.equal(value.start.visible,true);
 if(enabled){assert.equal(value.mask.pointerEvents,'none');assert.equal(value.mask.backgroundColor,overlay?(value.theme==='dark'?'rgba(0, 0, 0, 0.5)':'rgba(255, 255, 255, 0.5)'):'rgba(0, 0, 0, 0.14)');if(overlay)assert.equal(value.overlay,true);assert.notEqual(value.mask.content,'none');assert.equal(value.mask.position,'fixed');assert.equal(value.mask.backdropFilter,overlay?'none':'blur(6px)');for(const [key,expected]of Object.entries({x:0,y:0,width:value.viewport.width,height:value.viewport.height}))assert.ok(Math.abs(value.mask.bounds[key]-expected)<1.1,'Settings backdrop covers whole window '+key);}
 else assert.equal(value.mask.content,'none');
 if(['settings','library'].includes(kind)){const surface=value[kind],blur=surface.backdropFilter.match(/blur\(([0-9.]+)px\)/);if(overlay&&kind==='settings')assert.equal(surface.backdropFilter,'none','Settings overlay has no blur');else assert.ok(blur&&Number(blur[1])>=16,'Retained sidebar keeps its own surface');const alpha=surface.backgroundColor.match(/^rgba\([\d., ]+,\s*([0-9.]+)\)$/);assert.ok(alpha&&Number(alpha[1])>=.65&&Number(alpha[1])<1,'Visible sidebar glass remains legible and translucent');assert.notEqual(surface.backgroundColor,value.toolbar.backgroundColor,'Visible sidebar owns its glass surface');if(kind==='library')for(const key of ['backgroundColor','backgroundImage','backdropFilter','borderColor'])assert.equal(surface[key],value.settings[key],'Library uses the settings glass '+key);}
}
module.exports=async function verifySidebarFocus({app,win,browser,fixture,nativeInput,click,capture,theme,facts,records}){
 const overlay=['darwin','win32'].includes(process.platform)&&app.getVersion()==='6.0.65';
 const report={schema:1,overlay,opacity:overlay?.5:.14,source:'Owned native and browser-owned panes, real OS capture and trusted native clicks',samples:[],ok:false};facts.sidebarFocus=report;
 const owned=ownedPage(),server=http.createServer((req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'unsafe-inline'; style-src 'self'; img-src 'self' data:; connect-src 'self'");if(req.url==='/site.css'){res.writeHead(200,{'Content-Type':'text/css'});res.end(owned.css);}else if(req.url==='/page/5/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(owned.html);}else{res.writeHead(404);res.end();}});
 let primary,start,error,cleanupError;
 const readShell=()=>fixture.js('('+shellReadback.toString()+')()'),readGuest=()=>fixture.pageJS(primary,'('+guestReadback.toString()+')()');
 const native=page=>{const value=fixture.nativeState(page);assert.equal(browser.tabs.get(page.id),page.page);for(const key of ['visible','parentVisible','cachedVisible','attached'])assert.equal(value[key],true);return{...value,dim:browser.mouseSidebarDim.state(page.page)};};
 async function settle(enabled,kind){
  await fixture.until(async()=>{const s=await readShell(),d=browser.mouseSidebarDim.state(primary.page);return s.dimmed===enabled&&s.settingsOpen===(kind==='settings')&&s.libraryOpen===(kind==='library')&&s.overlay===(enabled&&overlay)&&d.requested===(enabled&&!overlay)&&d.applied===(enabled&&!overlay)&&!d.pending},'sidebar native presentation reaches '+(kind||'closed'));
  await browser.mouseSidebarDim.flush();await fixture.frame();const [shell,guest]=await Promise.all([readShell(),readGuest()]);assertShell(shell,enabled,kind,{overlay});assertGuest(guest,enabled&&!overlay);return{readback:shell,guest,native:[native(primary),native(records[1])]};
 }
 async function shot(filename,enabled){
  const [shell,guest]=await Promise.all([readShell(),readGuest()]),n=native(primary),expectedRGB=enabled?(overlay?(shell.theme==='dark'?[19,72,96]:[146,199,223]):DIMMED):ORIGINAL;
  assert.equal(guest.witness.color,'rgb(37, 143, 191)');assert.equal(shell.witness.color,'rgb(37, 143, 191)');
  await capture(filename,[{name:'owned native sidebar witness',tabId:primary.id,webContentsId:n.webContentsId,point:{x:n.bounds.x+guest.witness.point.x,y:n.bounds.y+guest.witness.point.y},expectedRGB},{name:'owned browser start witness',tabId:start.id,point:shell.witness.point,expectedRGB},...shell.chromeWitnesses.map(w=>({name:w.id,point:w.point,expectedRGB}))]);return filename;
 }
 try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});report.origin='http://127.0.0.1:'+server.address().port;report.csp="style-src 'self'";
  primary=await fixture.open(report.origin+'/page/5/',5);const opened=await browser.command('open',{url:'mouse://start',lane:'main'});start={id:opened.id,desk:fixture.bank.active};
  assert.equal(browser.state().tabs.find(tab=>tab.id===start.id)?.internal,true,'The start-page fixture is owned by browser chrome');assert.equal(browser.tabs.has(start.id),false,'An internal start page has no native WebContents');
  const tree=overlay?{axis:'x',ratio:1/3,a:{axis:'y',ratio:.5,a:{id:'p1'},b:{id:'p3'}},b:{id:'p2'}}:L.preset(3),slots={p1:primary.id,p2:records[1].id,p3:start.id};
  await fixture.js(`(async()=>{MouseTest.settingsUI.close();MouseTest.browsing.close();MouseTest.model.state=await MouseNative.browser('state');Object.assign(MouseTest.model,{tree:${JSON.stringify(tree)},slots:${JSON.stringify(slots)},active:'p1',classicTabId:'',mode:'',aiOpen:false,focusAI:false,focusPane:''});MouseTest.renderTree();MouseTest.applySide();const slot=document.querySelector('.pane[data-pane="p3"] .page-slot'),w=document.createElement('div');w.id='mouse-637-shell-witness';w.setAttribute('aria-hidden','true');for(const [key,value]of Object.entries({position:'absolute',left:'24px',top:'174px',width:'96px',height:'48px',background:'rgb(37,143,191)',zIndex:'10',pointerEvents:'none'}))w.style[key]=value;slot.append(w);for(const [id,edge]of [['mouse-646-top-witness','top'],['mouse-646-bottom-witness','bottom']]){const marker=document.createElement('div');marker.id=id;marker.setAttribute('aria-hidden','true');Object.assign(marker.style,{position:'fixed',left:'12px',[edge]:'0px',width:'96px',height:'48px',background:'rgb(37,143,191)',zIndex:'10',pointerEvents:'none'});document.body.append(marker);}await MouseTest.save();MouseTest.requestLayout();})()`);
  await fixture.until(()=>primary.page.visible&&records[1].page.visible&&primary.page.bounds?.height>280,'owned native and start layout is visible');await fixture.frame();
  report.owners={primary:primary.id,adjacent:records[1].id,start:start.id};
  for(const color of ['light','dark']){
   await theme(color);const before=await settle(false),identities=await Promise.all([fixture.identity(primary),fixture.identity(records[1])]),sample={theme:color,before:{...before,identities},captures:{}};report.samples.push(sample);
   sample.captures.before=await shot('mouse-637-sidebar-before-'+color+'.png',false);
   for(const kind of ['settings','library']){
    const enabled=kind==='settings',openInput=await click(enabled?'#settings-button':'#history-button'),opened=await settle(enabled,kind),count=opened.guest.clicks.length;
    assert.deepEqual(opened.guest.author,before.guest.author,'Author filters, transforms and pseudo-elements remain their own');sample[kind]={openInput,...opened};if(overlay&&enabled){assert.deepEqual(opened.native.map(row=>row.bounds),before.native.map(row=>row.bounds),'Settings keeps all native page bounds');assert.deepEqual(opened.guest.viewport,before.guest.viewport,'Settings keeps the live website viewport');assert.deepEqual(opened.readback.start.slotBounds,before.readback.start.slotBounds,'Settings keeps the start-page grid geometry');sample.settings.identities=await Promise.all([fixture.identity(primary),fixture.identity(records[1])]);for(let i=0;i<identities.length;i++)fixture.assertIdentity(identities[i],sample.settings.identities[i]);}
    sample.captures[kind]=await shot('mouse-637-sidebar-'+kind+'-'+color+'.png',enabled);
    if(enabled){
     const wc=primary.page.view.webContents,view=fixture.nativeState(primary).bounds,zoom=wc.getZoomFactor();app.focus({steal:true});win.show();win.focus();wc.focus();await fixture.frame();
     const point=await fixture.pageJS(primary,'(()=>{const r=document.querySelector("#dim-click").getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2};})()'),origin=win.getContentBounds(),screenPoint={x:Math.round(origin.x+view.x+point.x*zoom),y:Math.round(origin.y+view.y+point.y*zoom)};
     const nativeEvents=[],observe=(event,mouse)=>{if(['mouseDown','mouseUp'].includes(mouse.type))nativeEvents.push({type:mouse.type,prevented:event.defaultPrevented,at:Date.now()});};wc.on('before-mouse-event',observe);if(overlay)await fixture.js('globalThis.__mouse647Outside=[];window.addEventListener("pointerdown",event=>__mouse647Outside.push({trusted:event.isTrusted,x:event.clientX,y:event.clientY,at:Date.now()}),{capture:true,once:true});true');
     let outsideDismissed;try{assert.equal(await nativeInput.testClick(screenPoint.x,screenPoint.y),true);outsideDismissed=await settle(false);}finally{wc.removeListener('before-mouse-event',observe);}
     const shellEvents=overlay?await fixture.js('__mouse647Outside.slice()'):[];if(overlay){assert.equal(nativeEvents.length,0,'The elevated shell receives the outside click before the guest');assert.ok(shellEvents.some(event=>event.trusted&&Math.abs(event.x-(screenPoint.x-origin.x))<=2&&Math.abs(event.y-(screenPoint.y-origin.y))<=2),'A real trusted native pointer reaches the shell overlay');}else assert.ok(nativeEvents.some(event=>event.type==='mouseDown'&&event.prevented),'Electron consumed the actual native outside click');assert.equal(outsideDismissed.guest.clicks.length,count,'A click behind settings dismisses them without activating the page');
     sample.settings.clickInput={action:'sidebar-dismiss',at:Date.now(),selector:'#dim-click',tabId:primary.id,webContentsId:wc.id,pid:process.pid,nativeEvents,shellEvents,source:process.platform==='darwin'?'CGEvent':process.platform==='win32'?'User32':'XTest',point:screenPoint,consumedBySidebar:true};facts.nativeInputs.push(sample.settings.clickInput);sample.settings.outsideDismissed=outsideDismissed;sample.settings.clicks=outsideDismissed.guest.clicks;
    }else{
     sample.library.clickInput=await click('#dim-click',primary);let afterClick;await fixture.until(async()=>{afterClick=await readGuest();return afterClick.clicks.length===count+1},'native library click remains available');assert.equal(afterClick.clicks.at(-1).trusted,true);sample.library.clicks=afterClick.clicks;sample.library.closeInput=await click('#library-close');await settle(false);
    }
   }
   const after=await settle(false),afterIdentities=await Promise.all([fixture.identity(primary),fixture.identity(records[1])]);for(let i=0;i<identities.length;i++)fixture.assertIdentity(identities[i],afterIdentities[i]);assert.deepEqual(after.guest.author,before.guest.author);sample.after={...after,identities:afterIdentities};sample.captures.restored=await shot('mouse-637-sidebar-restored-'+color+'.png',false);
  }
  report.ok=true;if(overlay)console.log('MOUSE_647_NATIVE_SETTINGS_OVERLAY_PASS');
 }catch(cause){error=cause;
 }finally{
  try{await fixture.js("for(const id of ['mouse-646-top-witness','mouse-646-bottom-witness'])document.getElementById(id)?.remove();true");}catch{}
  try{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));if(report.ok){await fixture.setLayout(records);await fixture.js(`MouseTest.mutateDesktopTabs('close-tab',{id:${JSON.stringify(primary.id)}})`);}}
  catch(cause){cleanupError=cause;}
  // mouse://start lives in the start-page service, outside browser.tabs and
  // the native fixture cleanup. Close only our internal ID on every outcome.
  try{if(start){await fixture.js(`MouseTest.mutateDesktopTabs('close-tab',{id:${JSON.stringify(start.id)}})`);assert.equal(browser.state().tabs.some(tab=>tab.id===start.id),false);}}
  catch(cause){cleanupError||=cause;}
  report.ok=!error&&!cleanupError;
 }
 if(error||cleanupError)throw error||cleanupError;
 return report;
};
module.exports.fixtures={ownedPage,shellReadback,guestReadback,assertGuest,assertShell,ORIGINAL,DIMMED};
