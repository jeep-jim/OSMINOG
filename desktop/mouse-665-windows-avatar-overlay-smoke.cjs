'use strict';
// Installed Windows65 regression: the owned live pages stay behind the real modal.
// Observers never suppress, repeat or replace a native view/input operation.
const assert=require('node:assert/strict');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const intersects=(a,b)=>a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height;
function classifyAvatarPages(pages,dialog){
 const external=pages.filter(page=>!intersects(page.rect,dialog)),partial=pages.filter(page=>intersects(page.rect,dialog)&&!(dialog.x<=page.rect.x&&dialog.y<=page.rect.y&&dialog.x+dialog.width>=page.rect.x+page.rect.width&&dialog.y+dialog.height>=page.rect.y+page.rect.height));
 assert.ok(external.length&&partial.length,'Avatar fixture needs a completely external live page and a partially covered live page');
 return{external:external.map(page=>page.id),partial:partial.map(page=>page.id)};
}
function watchNativePages(win,pages){
 const events=[],restore=[],roots=new Map(),views=new Map();let phase='open',truncated=false;
 for(const page of pages){views.set(page.view,page.id+':view');roots.set(page.clipView||page.view,page.id);if(page.clipView)views.set(page.clipView,page.id+':clip');}
 const record=(kind,target,before,after,called)=>{if(same(before,after)&&!(phase.startsWith('hover-')&&called))return;if(events.length>=128){truncated=true;return;}events.push({phase,kind,target,before,after,at:Date.now()});};
 const wrap=(object,name,read,target,relevant=()=>true)=>{
  const own=Object.getOwnPropertyDescriptor(object,name),original=object[name];assert.equal(typeof original,'function');
  const observed=function(...args){const before=read();try{return original.apply(this,args);}finally{record(name,target,before,read(),relevant(args));}};
  Object.defineProperty(object,name,{configurable:true,writable:true,value:observed});restore.push(()=>{if(object[name]===observed){if(own)Object.defineProperty(object,name,own);else delete object[name];}});
 };
 for(const [view,id]of views){wrap(view,'setBounds',()=>view.getBounds(),id);wrap(view,'setVisible',()=>view.getVisible(),id);}
 for(const page of pages)if(page.clipView){const order=()=>page.clipView.children.filter(view=>view===page.view).map(()=>page.id);for(const name of ['addChildView','removeChildView'])wrap(page.clipView,name,order,page.id+':parent',args=>args[0]===page.view);}
 const order=()=>win.contentView.children.filter(view=>roots.has(view)).map(view=>roots.get(view));
 for(const name of ['addChildView','removeChildView'])wrap(win.contentView,name,order,'root',args=>roots.has(args[0])||views.has(args[0]));
 return{phase(value){phase=value;},read:()=>({events:structuredClone(events),truncated}),stop(){for(const undo of restore.reverse())undo();return this.read();}};
}
function avatarDOM(){
 const d=document.querySelector('#mouse-avatar-picker'),settings=document.querySelector('#settings-dialog'),r=e=>{const b=e.getBoundingClientRect();return{x:b.x,y:b.y,width:b.width,height:b.height};},style=getComputedStyle(d),backdrop=getComputedStyle(d,'::backdrop'),shade=getComputedStyle(document.body,'::after');
 return{open:d.open,modal:d.matches(':modal'),nativeMarker:d.hasAttribute('data-native-page-overlay'),bodyClass:document.body.className,theme:MouseTest.model.theme,dialog:r(d),settings:r(settings),settingsOpen:settings.open,workspace:r(document.querySelector('#workspace')),viewport:{width:innerWidth,height:innerHeight},selected:d.querySelector('[aria-selected=true]')?.dataset.presetId,
  style:{backdropFilter:style.backdropFilter,webkitBackdropFilter:style.webkitBackdropFilter,boxShadow:style.boxShadow},backdrop:{position:backdrop.position,left:backdrop.left,top:backdrop.top,right:backdrop.right,bottom:backdrop.bottom,backgroundColor:backdrop.backgroundColor,backgroundImage:backdrop.backgroundImage,backdropFilter:backdrop.backdropFilter},settingsDim:{display:shade.display,backgroundColor:shade.backgroundColor},
  buttons:[...d.querySelectorAll('button')].map(button=>({id:button.dataset.presetId||button.dataset.avatarAction||button.dataset.avatarFilter||'',filter:getComputedStyle(button).backdropFilter})),
  cards:[...d.querySelectorAll('[data-preset-id]')].filter(card=>{const b=card.getBoundingClientRect(),grid=card.closest('#mouse-avatar-grid').getBoundingClientRect();return b.top>=grid.top&&b.bottom<=grid.bottom;}).map(card=>({id:card.dataset.presetId,rect:r(card)}))};
}
function requireAvatarPresentation(value){
 assert.equal(value.open,true);assert.equal(value.modal,true);assert.equal(value.nativeMarker,true);assert.equal(value.settingsOpen,true);assert.equal(value.settingsDim.display,'none');
 assert.ok(value.bodyClass.split(/\s+/).includes('avatar-overlay-open'));
 assert.equal(value.style.backdropFilter,'none');assert.ok(value.buttons.every(button=>button.filter==='none'));
 assert.equal(value.backdrop.position,'fixed');for(const side of ['left','top','right','bottom'])assert.equal(value.backdrop[side],'0px');
 assert.equal(value.backdrop.backgroundImage,'none');assert.equal(value.backdrop.backdropFilter,'none');assert.match(value.backdrop.backgroundColor,/^rgba\(16, 26, 46, 0\.45\d*\)$/);
}
module.exports=async function avatarOverlaySmoke({app,win,browser,native,js,until,click,capture,facts,fixture,save}){
 assert.equal(process.platform,'win32');assert.equal(process.env.CI,'true');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.65');
 assert.equal(win.webContents.getZoomFactor(),1,'Avatar fixture observes the existing native/CSS coordinate scale without changing zoom');
 const report=facts.avatarOverlay={schema:1,actualInstalled:true,fixtureOnly:true,physicalUserDeviceVerified:false,pid:process.pid,passed:false,themes:[]};
 const model=()=>js('(()=>{const m=MouseTest.model;return{theme:m.theme,appearance:m.appearance,tree:m.tree,slots:m.slots,active:m.active,classic:m.classicTabId}})()');
 report.before=await model();assert.equal(report.before.classic,'');
 const ids=[fixture.colorSample.pageId,...browser.panels.map(panel=>panel.id).filter(id=>id!==fixture.colorSample.pageId)];assert.equal(new Set(ids).size,2);assert.equal(ids.length,2);
 const pages=ids.map(id=>browser.tabs.get(id));assert.ok(pages.every(page=>page&&!page.view.webContents.isDestroyed()&&new URL(page.view.webContents.getURL()).hostname==='127.0.0.1'));
 const nativeState=async()=>({ids:[...browser.tabs.keys()].sort(),order:win.contentView.children.filter(view=>pages.some(page=>(page.clipView||page.view)===view)).map(view=>pages.find(page=>(page.clipView||page.view)===view).id),
  pages:await Promise.all(pages.map(async page=>({id:page.id,webContentsId:page.view.webContents.id,bounds:page.view.getBounds(),parent:page.clipView?.getBounds()||null,cached:{...page.bounds},visible:page.view.getVisible(),parentVisible:page.clipView?.getVisible()??true,attached:win.contentView.children.includes(page.clipView||page.view)&&(!page.clipView||page.clipView.children.includes(page.view)),zoom:page.view.webContents.getZoomFactor(),state:await page.view.webContents.executeJavaScript('({url:location.href,timeOrigin:performance.timeOrigin,width:innerWidth,height:innerHeight,x:scrollX,y:scrollY})')})))});
 const steady=async label=>{let previous;return until(async()=>{const value=await nativeState(),good=value.pages.every(page=>page.visible&&page.parentVisible&&page.attached&&page.state.width===page.bounds.width&&page.state.height===page.bounds.height);const ready=good&&previous&&same(previous,value);previous=value;return ready?value:null;},label);};
 const shell=()=>js('('+avatarDOM.toString()+')()');
 const closeSettings=async()=>{if(await js('document.querySelector("#settings-dialog").open')){await click('#settings-dialog .settings-close');await until(()=>js('!document.querySelector("#settings-dialog").open'),'avatar fixture settings closed');}};
 let observer=null;
 try{
  await closeSettings();report.nativeBefore=await steady('avatar original pages');
  await js(`(()=>{const m=MouseTest.model;m.tree=MouseLayout.validate({axis:'x',ratio:.08,a:{id:'p1'},b:{id:'p2'}});m.slots={p1:${JSON.stringify(ids[0])},p2:${JSON.stringify(ids[1])}};m.active='p1';MouseTest.renderTree();MouseTest.applySide();MouseTest.requestLayout();return true})()`);
  for(const theme of ['dark','light']){
   await js('MouseTest.setTheme('+JSON.stringify(theme)+',{preserveGlass:true}).then(()=>true)');
   const scene={theme,passed:false,hovers:[]};report.themes.push(scene);scene.nativeBefore=await steady('avatar arranged live pages');scene.layout=await model();assert.equal(scene.layout.tree.ratio,.08);
   for(const page of pages)await page.view.webContents.executeJavaScript(`(()=>{globalThis.__mouse664AvatarInputs=[];globalThis.__mouse664AvatarListener=e=>__mouse664AvatarInputs.push({type:e.type,trusted:e.isTrusted});for(const type of ['pointerdown','click','keydown'])document.addEventListener(type,__mouse664AvatarListener,true);return true})()`);
   scene.plain=await capture('avatar-overlay-'+theme+'-plain');
   scene.settingsInputs=[await click('#settings-button')];await until(()=>js('document.querySelector("#settings-dialog").open&&!document.querySelector("#settings-profile-open").disabled'),'avatar settings ready');scene.settingsInputs.push(await click('#settings-profile-open'));
   await until(()=>js('MouseTest.settingsUI.account.isOpen()&&!document.querySelector("#mouse-account-choose-mouse").hidden&&!document.querySelector("#mouse-account-choose-mouse").disabled'),'avatar account collection action');
   await js('Promise.all(document.querySelector("#settings-dialog").getAnimations().map(a=>a.finished)).then(()=>true)');
   scene.settings=await capture('avatar-overlay-'+theme+'-settings');scene.nativeSettings=await steady('settings preserves native pages');assert.deepEqual(scene.nativeSettings,scene.nativeBefore);
   observer=watchNativePages(win,pages);scene.openInput=await click('#mouse-account-choose-mouse');
   await until(()=>js('(()=>{const d=document.querySelector("#mouse-avatar-picker"),images=[...d.querySelectorAll("#mouse-avatar-grid img")];return d.open&&images.length===30&&images.every(i=>i.complete&&i.naturalWidth===256&&i.naturalHeight===256)})()'),'real avatar modal and all thirty bundled images');
   scene.opened={dom:await shell(),native:await steady('avatar keeps native pages visible')};requireAvatarPresentation(scene.opened.dom);assert.deepEqual(scene.opened.native,scene.nativeBefore);
   const rects=scene.nativeBefore.pages.map(page=>({id:page.id,rect:{x:page.bounds.x+(page.parent?.x||0),y:page.bounds.y+(page.parent?.y||0),width:page.bounds.width,height:page.bounds.height}}));
   scene.topology=classifyAvatarPages(rects,scene.opened.dom.dialog);assert.ok(scene.topology.external.includes(ids[0]));
   const external=rects.find(page=>page.id===ids[0]);assert.ok(external.rect.width>48&&external.rect.height>220);
   scene.inkPoints={color:{x:external.rect.x+40,y:external.rect.y+64},paper:{x:external.rect.x+40,y:external.rect.y+180}};
   scene.openImage=await capture('avatar-overlay-'+theme+'-opened');
   await js(`(()=>{globalThis.__mouse664AvatarShell=[];globalThis.__mouse664AvatarShellListener=e=>__mouse664AvatarShell.push({type:e.type,trusted:e.isTrusted,key:e.key||'',x:e.clientX,y:e.clientY,id:e.target.closest?.('[data-preset-id]')?.dataset.presetId||'',modal:e.target===document.querySelector('#mouse-avatar-picker')});for(const type of ['pointerover','pointerdown','click','keydown'])document.addEventListener(type,__mouse664AvatarShellListener,true);return true})()`);
   const cards=scene.opened.dom.cards.slice(0,4);assert.equal(cards.length,4);
   for(const [index,card]of cards.entries()){
    observer.phase('hover-'+index);const content=win.getContentBounds(),zoom=win.webContents.getZoomFactor(),point={x:Math.round(content.x+(card.rect.x+card.rect.width/2)*zoom),y:Math.round(content.y+(card.rect.y+card.rect.height/2)*zoom)};
    await js('__mouse664AvatarShell.length=0;true');const row={index,id:card.id,point,pointer:native.testPointer(point.x,point.y)};scene.hovers.push(row);assert.equal(row.pointer.postAccess,true);assert.equal(row.pointer.warpResult,0);
    row.events=await until(()=>js(`(()=>{const rows=__mouse664AvatarShell;return rows.some(e=>e.type==='pointerover'&&e.trusted&&e.id===${JSON.stringify(card.id)})?rows:null})()`),'native avatar card hover');
    row.first=await capture('avatar-overlay-'+theme+'-hover-'+index+'-first');
    await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');row.settled=await capture('avatar-overlay-'+theme+'-hover-'+index+'-settled');
    row.after={dom:await shell(),native:await nativeState()};requireAvatarPresentation(row.after.dom);assert.deepEqual(row.after.dom,scene.opened.dom);assert.deepEqual(row.after.native,scene.nativeBefore);assert.deepEqual(observer.read(),{events:[],truncated:false});await save();
   }
   observer.phase('outside-click');const content=win.getContentBounds(),zoom=win.webContents.getZoomFactor(),point={x:Math.round(content.x+(external.rect.x+external.rect.width/2)*zoom),y:Math.round(content.y+(external.rect.y+external.rect.height/2)*zoom)};
   await js('__mouse664AvatarShell.length=0;true');scene.blockedInput={point,posted:native.testClick(point.x,point.y)};assert.equal(scene.blockedInput.posted,true);
   scene.blockedInput.events=await until(()=>js('(()=>{const rows=__mouse664AvatarShell;return rows.some(e=>e.type==="click"&&e.trusted&&e.modal)?rows:null})()'),'modal owns outside native click');
   scene.blockedInput.guestEvents=await Promise.all(pages.map(async page=>({id:page.id,events:await page.view.webContents.executeJavaScript('__mouse664AvatarInputs')})));assert.ok(scene.blockedInput.guestEvents.every(page=>page.events.length===0));
   assert.equal((await shell()).open,true);observer.phase('escape');scene.escape={name:'ESC',source:'User32',pid:process.pid,posted:native.testKey('ESC')};assert.equal(scene.escape.posted,true);
   await until(()=>js('!document.querySelector("#mouse-avatar-picker").open&&document.querySelector("#settings-dialog").open'),'Escape closes only avatar and keeps Settings');
   scene.escape.events=await js('__mouse664AvatarShell');assert.ok(scene.escape.events.some(event=>event.type==='keydown'&&event.trusted&&event.key==='Escape'));
   scene.closed={dom:await shell(),native:await steady('avatar close preserves native pages')};assert.deepEqual(scene.closed.native,scene.nativeBefore);assert.equal(scene.closed.dom.settingsDim.display,'block');assert.equal(scene.closed.dom.selected,scene.opened.dom.selected);
   scene.mutations=observer.stop();observer=null;assert.deepEqual(scene.mutations,{events:[],truncated:false});
   await js(`(()=>{for(const type of ['pointerover','pointerdown','click','keydown'])document.removeEventListener(type,__mouse664AvatarShellListener,true);delete globalThis.__mouse664AvatarShellListener;delete globalThis.__mouse664AvatarShell;return true})()`);
   for(const page of pages)await page.view.webContents.executeJavaScript(`(()=>{for(const type of ['pointerdown','click','keydown'])document.removeEventListener(type,__mouse664AvatarListener,true);delete globalThis.__mouse664AvatarListener;delete globalThis.__mouse664AvatarInputs;return true})()`);
   await closeSettings();assert.deepEqual(await steady('avatar settings close preserves pages'),scene.nativeBefore);scene.passed=true;await save();
  }
 }catch(error){report.failure={name:error.name,message:error.message};throw error;}
 finally{
  if(observer){report.failureMutations=observer.stop();observer=null;}
  try{await js(`(()=>{if(globalThis.__mouse664AvatarShellListener)for(const type of ['pointerover','pointerdown','click','keydown'])document.removeEventListener(type,__mouse664AvatarShellListener,true);delete globalThis.__mouse664AvatarShellListener;delete globalThis.__mouse664AvatarShell;return true})()`);}catch{}
  for(const page of pages)try{await page.view.webContents.executeJavaScript(`(()=>{if(globalThis.__mouse664AvatarListener)for(const type of ['pointerdown','click','keydown'])document.removeEventListener(type,__mouse664AvatarListener,true);delete globalThis.__mouse664AvatarListener;delete globalThis.__mouse664AvatarInputs;return true})()`);}catch{}
  try{if(await js('document.querySelector("#mouse-avatar-picker")?.open')){native.testKey('ESC');await until(()=>js('!document.querySelector("#mouse-avatar-picker").open'),'avatar failure cleanup');}await closeSettings();
   await js(`(()=>{const saved=${JSON.stringify(report.before)},m=MouseTest.model;m.tree=saved.tree;m.slots=saved.slots;m.active=saved.active;m.classicTabId=saved.classic;MouseTest.renderTree();MouseTest.applySide();MouseTest.requestLayout();return MouseTest.setTheme(saved.theme,{preserveGlass:true})})()`);
   report.after=await model();report.nativeAfter=await steady('avatar original layout restored');assert.deepEqual(report.after,report.before);assert.deepEqual(report.nativeAfter,report.nativeBefore);
  }finally{await save();}
 }
 report.passed=true;await save();return report;
};
module.exports.fixtures={classifyAvatarPages,watchNativePages,requireAvatarPresentation};
