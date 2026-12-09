'use strict';
// Installed Mac62 acceptance: removed Port, retained profiles/Flash, real native
// chrome interaction, regional search, password visibility and Glass material.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function readGridLayout(){
 const m=MouseTest.model,tabs=new Map(m.state.tabs.map(tab=>[tab.id,tab]));
 return{layout:{desktopId:m.desktopId,tree:m.tree,slots:m.slots,active:m.active},classic:m.classicTabId,mode:document.documentElement.dataset.viewMode,
  pages:[...document.querySelectorAll('#stage .pane')].map(pane=>{
   const id=m.slots[pane.dataset.pane],r=pane.querySelector('.page-slot').getBoundingClientRect();
   return{id,bounds:{x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.right)-Math.round(r.x),height:Math.round(r.bottom)-Math.round(r.y)}};
  }).filter(page=>tabs.has(page.id)&&!tabs.get(page.id).internal)};
}
function nativeGridReady(expected,dom,before){
 const ui=before?.ui,pages=before?.pages;
 if(!expected||dom?.classic!==''||dom.mode!=='grid'||ui?.classic!==''||!Array.isArray(dom.pages)||!Array.isArray(pages)||pages.length<2||pages.length!==dom.pages.length)return false;
 const layout={desktopId:ui.desktopId,tree:ui.tree,slots:ui.slots,active:ui.active};
 if(JSON.stringify(dom.layout)!==JSON.stringify(expected)||JSON.stringify(layout)!==JSON.stringify(expected))return false;
 const slots=new Map(dom.pages.map(page=>[page.id,page.bounds]));
 if(slots.size!==pages.length||new Set(pages.map(page=>page.id)).size!==pages.length)return false;
 const sameBounds=(actual,wanted)=>actual&&['x','y','width','height'].every(key=>Number.isFinite(actual[key])&&actual[key]===wanted[key]);
 return pages.every(page=>{
  const wanted=slots.get(page.id),view=page.bounds,parent=page.parentBounds;
  if(!wanted||wanted.width<=1||wanted.height<=1||page.visible!==true||page.parentVisible!==true||page.attached!==true||!view)return false;
  const actual=parent?{...view,x:parent.x+view.x,y:parent.y+view.y}:view;
  return sameBounds(page.cachedBounds,wanted)&&sameBounds(actual,wanted)&&(!parent||sameBounds(parent,wanted))
   &&page.page?.width===wanted.width&&page.page?.height===wanted.height;
 });
}
async function waitForNativeGrid({expected,read,until,label='restored native grid before updater snapshot'}){
 let previous=null;
 return until(async()=>{
  const {dom,before}=await read();
  if(!nativeGridReady(expected,dom,before)){previous=null;return null;}
  const current=JSON.stringify(before),stable=previous===current;previous=current;
  return stable?before:null;
 },label,15000);
}

module.exports=async function smoke({app,win,browser,store,desktopService,libraryService,expectedVersion='6.0.65'}){
 const mode=process.argv.includes('--mouse-660-ui-read')?'read':'write';
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');assert.equal(app.isPackaged,true);assert.ok(['6.0.65'].includes(expectedVersion));assert.equal(app.getVersion(),expectedVersion);
 assert.ok(path.isAbsolute(process.env.MOUSE_TEST_PROFILE||'')&&path.isAbsolute(process.env.MOUSE_660_NATIVE_CONFIG||''));
 const config=JSON.parse(await fs.readFile(process.env.MOUSE_660_NATIVE_CONFIG,'utf8'));
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(config.profile,path.resolve(process.env.MOUSE_TEST_PROFILE));
 assert.ok(path.isAbsolute(config.output)&&/^[a-f0-9]{40}$/.test(config.source.sha));
 assert.deepEqual(config.execution,{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT});
 const report={schema:1,mode,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,packaged:true,actualInstalled:true,
  fixtureOnly:true,physicalTVVerified:false,actual59Upgrade:false,source:config.source,execution:config.execution,package:config.package,
  installed:{executableSha256:sha(await fs.readFile(process.execPath)),asarSha256:sha(require('original-fs').readFileSync(path.join(process.resourcesPath,'app.asar')))},
  nativeInputs:[],screenshots:[],checks:{},pass:false};
 const output=path.join(config.output,'installed-'+mode+'.json');
 // Keep every raw observation within the reader's32MiB limit; repeated native
 // delivery snapshots need no indentation in the machine-readable evidence.
 const persist=()=>fs.writeFile(output,JSON.stringify(report)+'\n');
 const until=async(check,label,ms=15000)=>{const end=Date.now()+ms;do{const value=await check();if(value)return value;await sleep(50);}while(Date.now()<end);throw Error('Desktop native fixture timeout: '+label);};
 const js=source=>win.webContents.executeJavaScript(source);
 const flush=async()=>{await js('MouseFlush().then(()=>true)');await browser.save();await browser.saveQueue;await desktopService.flush();await browser.session.cookies.flushStore();browser.session.flushStorageData();await store.queue;};
 try{
  await until(()=>js('document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest'),'renderer startup');
  const {screen,Menu}=require('electron'),work=screen.getPrimaryDisplay().workArea;
  win.setBounds({x:work.x,y:work.y,width:Math.min(1280,work.width),height:Math.min(900,work.height)});
  app.focus({steal:true});if(win.isMinimized())win.restore();win.show();win.focus();win.webContents.focus();
  await until(()=>win.isVisible()&&win.isFocused()&&win.webContents.isFocused(),'focused installed window');
  await js('('+require('./mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
  const nativeInput=require('./mouse-native-menu.node');
  const click=async(selector,ledger=report.nativeInputs)=>{await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"center"})');const driver=require('./mouse-645-account-smoke.cjs');return driver.postNativeClick({selector,win,nativeInput,js,until,ledger,settlePresentation:()=>driver.nativeClickPresentation({selector,win,browser,js})});};
  const capture=async(name,ledger=report.screenshots)=>{const image=await win.webContents.capturePage(),bytes=image.toPNG(),size=image.getSize();assert.ok(bytes.length>10000&&size.width>=800&&size.height>=600);const filename=mode+'-'+name+'.png';await fs.writeFile(path.join(config.output,filename),bytes);ledger.push({name:filename,sha256:sha(bytes),size:bytes.length,width:size.width,height:size.height,source:'installed shell WebContents.capturePage'});};
  const chooseTheme=async theme=>{
   await click('#temperature-button');await until(()=>js('document.querySelector("#temperature-panel").open'),'explicit theme chooser');
   await click('[data-tone-theme="'+theme+'"]');await until(()=>js(`MouseTest.model.theme===${JSON.stringify(theme)}&&document.documentElement.dataset.nativeGlass==="false"`),'explicit native theme change');
   await click('.pane.active .page-slot');await until(()=>js('!document.querySelector("#temperature-panel").open&&!document.body.classList.contains("quick-overlay-open")'),'theme chooser outside dismissal');
  };
  const nativePageSnapshot=async id=>{
   const tab=browser.tabs.get(id);
   return{id,webContentsId:tab.view.webContents.id,bounds:tab.view.getBounds(),cachedBounds:{...tab.bounds},visible:tab.view.getVisible(),parentBounds:tab.clipView?.getBounds()||null,parentVisible:tab.clipView?.getVisible()??true,attached:win.contentView.children.includes(tab.clipView||tab.view)&&(!tab.clipView||tab.clipView.children.includes(tab.view)),page:await tab.view.webContents.executeJavaScript('({url:location.href,timeOrigin:performance.timeOrigin,width:innerWidth,height:innerHeight,scrollX,scrollY})')};
  };
  const nativeWorkspaceSnapshot=async()=>({ui:await js('(()=>{const m=MouseTest.model;return{desktopId:m.desktopId,theme:m.theme,appearance:m.appearance,tree:m.tree,slots:m.slots,active:m.active,classic:m.classicTabId}})()'),ids:[...browser.tabs.keys()].sort(),pages:await Promise.all(browser.panels.map(({id})=>nativePageSnapshot(id)))});
  const absence=async()=>{
   const ui=await js(`({controls:document.querySelectorAll('#port-button,#port-dialog,#tv-button,#tv-dialog,#tv-send-current,#settings-profile-port,[data-settings-action="port"]').length,apis:['port','onPort','portDropFiles','tv','onTv','openPort','homeShare','onHomeShare'].filter(key=>key in MouseNative),assets:[...document.querySelectorAll('script[src],link[rel="stylesheet"]')].map(el=>el.getAttribute('src')||el.getAttribute('href')).filter(value=>/(?:^|\\/)(?:port|tv|home-share)(?:[-.]|\\/)/.test(value)),retained:['#new-tab','#flash-button','#settings-button','#theme-button','#history-button'].every(selector=>!!document.querySelector(selector)),flashApi:typeof MouseNative.openFlash==='function'})`);
   assert.equal(ui.controls,0);assert.deepEqual(ui.apis,[]);assert.deepEqual(ui.assets,[]);assert.equal(ui.retained,true);assert.equal(ui.flashApi,true);
   const labels=[];const walk=menu=>{for(const item of menu?.items||[]){labels.push(item.label||'');if(item.submenu)walk(item.submenu);}};walk(Menu.getApplicationMenu());
   assert.ok(labels.length>0);assert.ok(labels.every(label=>!/(?:Mouse TV|телевизор|Порт|показать Дом|показать экран)/i.test(label)));
   return {retiredControlsAbsent:true,retiredPreloadApiAbsent:true,retiredAssetsAbsent:true,tvMenuAbsent:true,homePortAbsent:true,retainedBrowserControls:true,fileOnlyFlashApi:true};
  };
  const readIcon=selector=>js(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});return{state:b.dataset.fullscreenIcon,pressed:b.getAttribute('aria-pressed'),path:b.querySelector('svg path')?.getAttribute('d')}})()`);
  const move=async selector=>{
   const point=await js(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`),bounds=win.getContentBounds(),zoom=win.webContents.getZoomFactor();
   const native=nativeInput.testPointer(bounds.x+point.x*zoom,bounds.y+point.y*zoom);
   assert.equal(native.postAccess,true);assert.equal(native.warpResult,0);
   await until(()=>js(`document.querySelector(${JSON.stringify(selector)}).matches(':hover')`),'actual native hover '+selector);
   return{source:'CGEvent',selector,native,observed:true};
  };
  const readBars=async(theme)=>{
   const rows=[];
   for(const paneMode of ['square','rounded']){
    await js(`MouseTest.setAppearance({paneMode:${JSON.stringify(paneMode)}});true`);
    await until(()=>js(`document.documentElement.dataset.paneMode===${JSON.stringify(paneMode)}`),'actual pane style');
    await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    await move('.pane.active .pane-head');
    const value=await js(`(()=>{
     const bar=document.querySelector('.toolbar'),r=bar.getBoundingClientRect(),inset=parseFloat(getComputedStyle(document.body).getPropertyValue('--chrome-inset'))||0,workspace=document.querySelector('#workspace'),canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');canvas.width=canvas.height=1;
     const alpha=color=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return ctx.getImageData(0,0,1,1).data[3]/255},tabs=[...document.querySelectorAll('#tabstrip .tab-item')].filter(tab=>tab.getBoundingClientRect().width>0),paneTop=Math.min(...[...document.querySelectorAll('#stage .pane>.pane-head')].map(head=>head.getBoundingClientRect().top));
     const tools=[...document.querySelectorAll('#statusbar button,#statusbar select')].filter(b=>b.getBoundingClientRect().width>0).map(b=>{const st=getComputedStyle(b);return{id:b.id||b.dataset.action||b.className,alpha:alpha(st.backgroundColor),background:st.backgroundColor,image:st.backgroundImage,shadow:st.boxShadow,border:st.borderWidth}});
     const add=document.querySelector('#new-tab'),addStyle=getComputedStyle(add);
     return{mode:document.documentElement.dataset.viewMode,paneMode:document.documentElement.dataset.paneMode,border:getComputedStyle(bar).borderBottomWidth,paddingTop:getComputedStyle(workspace).paddingTop,inset,tabs:tabs.map((tab,index)=>{const tr=tab.getBoundingClientRect(),st=getComputedStyle(tab);return{active:tab.classList.contains('active'),top:tr.top-r.top-inset,bottom:r.bottom-tr.bottom,separator:paneTop-tr.bottom,gap:index?tr.left-tabs[index-1].getBoundingClientRect().right:null,radius:parseFloat(st.borderTopLeftRadius),alpha:alpha(st.backgroundColor),opacity:Number(st.opacity)}}),tools,newTab:{width:addStyle.width,height:addStyle.height,radius:addStyle.borderRadius,alpha:alpha(addStyle.backgroundColor)},textPlus:!!document.querySelector('#global-zoom-button .mouse-text-plus svg[data-mingcute="add"]')};
    })()`);
    assert.equal(value.mode,'grid');assert.equal(value.border,'0px');assert.ok(value.tabs.some(t=>t.active));assert.ok(value.tabs.some(t=>!t.active));
    assert.equal(value.paddingTop,paneMode==='square'?'1px':'6px');
    for(const tab of value.tabs){assert.equal(tab.opacity,1);if(paneMode==='square'){assert.equal(tab.top,0);assert.equal(tab.radius,0);if(tab.gap!==null)assert.equal(tab.gap,1);if(!tab.active)assert.ok(Math.abs(tab.alpha-.5)<=.01);}else{assert.ok(tab.top>=3&&tab.bottom>=3);assert.ok(tab.radius>=3);}}
    assert.ok(value.tools.length>=12);for(const tool of value.tools){assert.equal(tool.alpha,0,tool.id);assert.equal(tool.shadow,'none');if(tool.id!=='desktops-button')assert.equal(tool.image,'none');}
    assert.equal(value.newTab.width,'28px');assert.equal(value.newTab.height,'28px');assert.equal(value.newTab.radius,'10px');assert.ok(value.newTab.alpha>0);assert.equal(value.textPlus,true);
    const hover=await move('#desktops-button');value.noraHover={...hover,...await js(`(()=>{const s=getComputedStyle(document.querySelector('#desktops-button'));return{background:s.backgroundColor,shadow:s.boxShadow,image:s.backgroundImage}})()`)};
    assert.equal(value.noraHover.background,'rgba(0, 0, 0, 0)');assert.equal(value.noraHover.shadow,'none');assert.notEqual(value.noraHover.image,'none');
    await capture('chrome-'+theme+'-'+paneMode);rows.push({theme,...value});
   }
   await js('MouseTest.setAppearance({paneMode:"rounded"});true');return rows;
  };
  const accountAndSearch=async()=>{
   const engineIds=['google','bing','duckduckgo','yandex','baidu','naver','seznam','coccoc','ecosia','brave','yahoo','yahoo-jp'],search=browser.mouseSearch,before=search.state().engine;
   assert.deepEqual(search.state().engines.map(row=>row.id),engineIds);const resolved=[];
   for(const engine of engineIds){await search.set(engine);const url=search.resolve('Mouse60 owned search fixture');assert.ok(url.startsWith('https://'));resolved.push({engine,url});}
   await search.set(before);await search.flush();assert.equal(search.state().engine,before);
   await click('#settings-button');await until(()=>js('document.querySelector("#settings-dialog").open'),'settings for password eye');
   await click('#settings-profile-open');await until(()=>js('!document.querySelector("#settings-account-panel").hidden'),'Mouse ID panel');
   await click('[data-account-mode="login"]');await until(()=>js('!document.querySelector("#mouse-account-login").hidden'),'real login form');
   const field='#mouse-login-password',toggle='[data-password-toggle="mouse-login-password"]';
   await js(`(()=>{const input=document.querySelector('${field}');input.value='Mouse60 synthetic UI fixture';input.focus();input.setSelectionRange(3,10);return true})()`);
   const state=()=>js(`(()=>{const input=document.querySelector('${field}'),b=document.querySelector('${toggle}');return{type:input.type,length:input.value.length,start:input.selectionStart,end:input.selectionEnd,focused:document.activeElement===input,pressed:b.getAttribute('aria-pressed')}})()`);
   const hidden=await state();assert.equal(hidden.type,'password');await click(toggle);const shown=await state();assert.equal(shown.type,'text');assert.equal(shown.length,hidden.length);assert.equal(shown.start,3);assert.equal(shown.end,10);assert.equal(shown.focused,true);assert.equal(shown.pressed,'true');
   win.blur();await until(async()=>(await state()).type==='password','password remasked on actual window blur');const blurred=await state();
   app.focus({steal:true});win.focus();win.webContents.focus();await until(()=>win.isFocused(),'focus after password guard');await click(toggle);await click(toggle);const remasked=await state();assert.equal(remasked.type,'password');assert.equal(remasked.pressed,'false');
   await js(`document.querySelector('${field}').value='';true`);await capture('password-eye-masked');
   await click('#settings-dialog .settings-close');await until(()=>js('!document.querySelector("#settings-dialog").open'),'close account UI');
   return{installedCatalogVerified:true,restoredEngine:before,resolved,passwordEye:{actualCGEvent:true,defaultMasked:true,selectionPreserved:true,backgroundRemasked:blurred.type==='password',hidden,shown,remasked}};
  };
  const windowFrame=()=>({bounds:win.getBounds(),contentBounds:win.getContentBounds(),maximized:win.isMaximized(),fullscreen:win.isFullScreen(),visible:win.isVisible()});
  const fullscreen=async(selector,active,returnFrame)=>{
   let settled=false;const event=active?'enter-full-screen':'leave-full-screen',done=()=>{settled=true;};win.once(event,done);
   try{await click(selector);await until(()=>settled&&win.isFullScreen()===active,'native fullscreen transition');}
   finally{win.removeListener(event,done);}
   await until(async()=>(await readIcon(selector)).state===(active?'restore':'expand'),'visible fullscreen SVG follows native transition');
   if(returnFrame)await until(()=>JSON.stringify(windowFrame())===JSON.stringify(returnFrame),'native fullscreen restores the exact visible window frame');
   return readIcon(selector);
  };
  const quickPanels=async(page,theme)=>{
   await js('MouseTest.showClassic('+JSON.stringify(page.id)+');true');
   await until(async()=>{
    const slot=await js('(()=>{const panes=document.querySelectorAll(".pane");return panes.length===1?panes[0].querySelector(".page-slot").getBoundingClientRect().toJSON():null})()');
    return slot&&browser.panels.length===1&&browser.panels[0].id===page.id&&page.bounds?.x===Math.round(slot.x)&&page.bounds?.y===Math.round(slot.y)&&page.bounds?.width===Math.round(slot.right)-Math.round(slot.x)&&page.bounds?.height===Math.round(slot.bottom)-Math.round(slot.y);
   },'single visible native page matches its full DOM slot');
   await page.view.webContents.executeJavaScript('globalThis.mouse660UiToken??=crypto.randomUUID();window.scrollTo(0,160)');
   await until(async()=>await page.view.webContents.executeJavaScript('scrollY===160'),'fixture page scroll');
   const snapshot=async()=>({webContentsId:page.view.webContents.id,bounds:page.view.getBounds(),cachedBounds:{...page.bounds},visible:page.view.getVisible(),
    page:await page.view.webContents.executeJavaScript('({width:innerWidth,height:innerHeight,scrollX,scrollY,token:mouse660UiToken,marker:localStorage.getItem("mouse660Owned")})')});
   const before=await snapshot(),cases=[];assert.equal(before.visible,true);assert.equal(before.page.marker,config.marker);
   for(const [button,panel]of [['#temperature-button','#temperature-panel'],['#global-zoom-button','#global-zoom-panel'],['#input-language-more','#input-language-menu'],['#room-tabs-button','#room-tabs-panel'],...(['6.0.65'].includes(app.getVersion())?[[".pane.active .pane-address-menu","#mouse-address-pages"]]:[])]){
    await click(button);
    const visible=panel==='#mouse-address-pages'?`document.querySelector(${JSON.stringify(panel)}).matches(':popover-open')`:`document.querySelector(${JSON.stringify(panel)}).open`;
    await until(async()=>win.contentView.children.at(-1)===win.mouseShellView&&await js(`(${visible})&&document.body.classList.contains('quick-overlay-open')`),'native quick panel is above the live page');
    const opened=await snapshot();assert.deepEqual(opened,before,'Opening '+panel+' must preserve the actual viewport, page identity, storage and scroll');
    assert.equal(await js('document.body.classList.contains("settings-overlay-open")'),false);
    let search=null;if(panel==='#mouse-address-pages'){
     search=await js(`(()=>{const input=document.querySelector('.mouse-address-filter'),style=getComputedStyle(input),rect=input.getBoundingClientRect();return{focused:document.activeElement===input,borderRadius:style.borderRadius,outlineWidth:style.outlineWidth,boxShadow:style.boxShadow,bounds:{width:rect.width,height:rect.height}}})()`);
     assert.equal(search.focused,true);assert.equal(search.borderRadius,'9px');assert.equal(search.outlineWidth,'0px');assert.notEqual(search.boxShadow,'none');
    }
    await capture('quick-'+theme+'-'+panel.slice(1));
    // The room drawer consumes an outside click before document observers to
    // protect the underlying page. Exercise its close target with an observed
    // native click here; the full-shell gate separately verifies that dismissal.
    const dismiss=panel==='#room-tabs-panel'?'#room-tabs-close':panel==='#mouse-address-pages'?button:'.pane.active .page-slot';
    await click(dismiss);
    await until(async()=>win.contentView.children.indexOf(win.mouseShellView)<win.contentView.children.indexOf(page.clipView||page.view)&&await js(`!(${visible})&&!document.body.classList.contains('quick-overlay-open')`),'native dismissal restores normal page input');
    const closed=await snapshot();assert.deepEqual(closed,before,'Outside dismissal preserves the page');
    cases.push({panel,dismiss,actualCGEvent:true,nativeShellRaised:true,before,opened,closed,...(search?{search}:{})});
   }
   await js('MouseTest.returnToGrid();true');
   await until(()=>js('!MouseTest.model.classicTabId'),'return from single tab');
   return{theme,cases};
  };
  const updaterUI=async(theme,expectedGrid)=>{
   const helper=require('./mouse-637-update-ui-smoke.cjs').fixtures,{nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
   const read=()=>js('('+helper.readback.toString()+')('+nativeHitTarget.toString()+')');
   const frame=()=>js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
   const snapshot=nativeWorkspaceSnapshot;
   // returnToGrid clears the renderer flag before its queued layout reaches the
   // native views. Preserve the intended grid and wait for its actual pages.
   const before=await waitForNativeGrid({expected:expectedGrid,until,read:async()=>({before:await snapshot(),dom:await js('('+readGridLayout.toString()+')()')})});assert.equal(before.ui.theme,theme);assert.ok(before.pages.length>=2);
   const handoff=await helper.openUpdateFromSettings({fixture:{js,until},click});
   await until(()=>js('["current","available","error"].includes(document.querySelector("#update-dialog").dataset.phase)'),'real updater check settled',45000);await frame();
   const normal=await read(),d=normal.bounds,cx=d.x+d.width/2,cy=d.y+d.height/2;
   assert.equal(normal.open,true);assert.equal(normal.modal,true);assert.equal(normal.platform,'darwin');assert.equal(normal.theme,theme);assert.equal(normal.textControls,true);assert.equal(normal.description.open,false);assert.equal(normal.logo.visible,true);assert.deepEqual(normal.appearance,before.ui.appearance);assert.equal(normal.controls.length,7);
   const expected=new Set(['#update-check','#update-minimize','#update-dialog [data-close-dialog]','#update-details-toggle',...(normal.phase==='available'?['#update-download']:[])]);
   for(const control of normal.controls){
    assert.equal(control.visible,expected.has(control.selector));if(!control.visible)continue;
    assert.equal(control.disabled,false);assert.ok(control.label.trim()&&control.arcLabel.trim()&&control.text.trim());assert.equal(control.svgCount,1);assert.equal(control.segment,true);assert.equal(control.radius,'0px');assert.ok(control.clipPath.startsWith('polygon('));assert.equal(control.hit.ready,true);
    const distance=Math.hypot(control.hit.x-cx,control.hit.y-cy);assert.ok(distance>=d.width*238/600-1.1&&distance<=d.width/2+1.1,'Native hit lies in the annular segment');
    const upper=['#update-minimize','#update-dialog [data-close-dialog]','#update-details-toggle'].includes(control.selector);assert.ok(upper?control.hit.y<cy:control.hit.y>cy,'Header and action segments remain on their respective rims');
   }
   await capture('updater-'+theme+'-normal');
   await click('#update-details-toggle');await until(()=>js('document.querySelector("#update-dialog").dataset.details==="true"'),'native updater information');await frame();
   const description=helper.assertDescription(await read());await capture('updater-'+theme+'-details');
   await click('#update-details-toggle');await until(()=>js('document.querySelector("#update-dialog").dataset.details==="false"'),'native updater back');await frame();
   const returned=await read();assert.equal(returned.logo.visible,true);assert.equal(returned.description.open,false);assert.equal(returned.controls.find(control=>control.selector==='#update-details-toggle').arcLabel,normal.controls.find(control=>control.selector==='#update-details-toggle').arcLabel);
   await click('#update-close');await until(()=>js('!document.querySelector("#update-dialog").open'),'native updater close');
   await click('#settings-dialog .settings-close');await until(()=>js('!document.querySelector("#settings-dialog").open&&!document.body.classList.contains("settings-overlay-open")'),'native updater settings close');
   const after=await until(async()=>{const value=await snapshot();return JSON.stringify(value)===JSON.stringify(before)?value:null;},'updater restores the exact pages, geometry and appearance');
   return{theme,actualCGEvent:true,realUpdaterState:true,transportFixture:false,installationExercised:false,settingsHandoff:handoff.settingsHandoff,before,normal,description,returned,after};
  };
  const roomTabs=async()=>{
   const state=()=>js(`(()=>{const m=MouseTest.model,b=document.querySelector('#room-tabs-button'),r=b.getBoundingClientRect(),bar=document.querySelector('.toolbar'),t=bar.getBoundingClientRect();return{layout:{tree:m.tree,slots:m.slots,active:m.active,pins:m.pinnedPanes},desktopId:m.desktopId,ids:m.state.tabs.map(tab=>tab.id).sort(),order:MouseTest.prefs().tabOrder,classic:m.classicTabId,count:Number(b.dataset.count),label:b.querySelector('.room-tabs-count').textContent,header:[...document.querySelectorAll('#tabstrip .tab-item')].map(node=>node.dataset.tab),rightGap:t.right-r.right,paddingRight:parseFloat(getComputedStyle(bar).paddingRight)||0,last:bar.lastElementChild===b}})()`);
   const open=async()=>{await click('#room-tabs-button');await until(async()=>win.contentView.children.at(-1)===win.mouseShellView&&await js('document.querySelector("#room-tabs-panel").open'),'native outside-room drawer is above the live pages');};
   const before=await state();assert.equal(before.desktopId,'desk-3');assert.equal(before.count,1);assert.equal(before.label,'1');assert.equal(before.classic,'');assert.equal(before.header.length,2);assert.equal(before.ids.length,3);assert.ok(before.ids.includes(config.outsideId));assert.ok(before.order.includes(config.outsideId));assert.ok(!Object.values(before.layout.slots).includes(config.outsideId));
   assert.equal(before.last,true);assert.ok(before.rightGap>=0&&before.rightGap<=before.paddingRight+8);
   await open();assert.equal(await js('document.querySelectorAll(".room-tab-row").length'),1);
   const openedAt=Date.now(),expectedGrid=(await js('('+readGridLayout.toString()+')()')).layout;
   await click('[data-room-tab-open]');await until(()=>js('MouseTest.model.classicTabId==='+JSON.stringify(config.outsideId)+'&&!document.querySelector("#room-tabs-panel").open'),'native outside tab preview');
   const preview=await state();assert.deepEqual(preview.layout,before.layout);assert.deepEqual(preview.ids,before.ids);assert.equal(preview.count,1);assert.deepEqual(preview.header,[...before.header,config.outsideId]);
   const outside=browser.tabs.get(config.outsideId),outsideShown=await until(async()=>{
    const dom=await js(`(()=>{const slot=document.querySelector('#stage .pane[data-pane="p0"] .page-slot');if(!slot||MouseTest.model.classicTabId!==${JSON.stringify(config.outsideId)})return null;const r=slot.getBoundingClientRect();return{x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.right)-Math.round(r.x),height:Math.round(r.bottom)-Math.round(r.y)}})()`);
    if(!dom||browser.panels.length!==1||browser.panels[0].id!==config.outsideId||!outside.visible)return null;
    const actual=await nativePageSnapshot(config.outsideId),bounds=actual.parentBounds?{...actual.bounds,x:actual.parentBounds.x+actual.bounds.x,y:actual.parentBounds.y+actual.bounds.y}:actual.bounds;
    const same=value=>value&&['x','y','width','height'].every(key=>value[key]===dom[key]);
    return actual.visible&&actual.parentVisible&&actual.attached&&same(bounds)&&same(actual.cachedBounds)&&(!actual.parentBounds||same(actual.parentBounds))&&actual.page.width===dom.width&&actual.page.height===dom.height&&actual.page.url===config.url?{...actual,dom,observedAt:Date.now()}:null;
   },'actual outside guest is visible and attached at its full DOM viewport');
   await click('#return-to-grid');await until(()=>js('!MouseTest.model.classicTabId'),'return from the native outside preview');
   await waitForNativeGrid({expected:expectedGrid,until,label:'restored native grid after outside preview',read:async()=>({before:await nativeWorkspaceSnapshot(),dom:await js('('+readGridLayout.toString()+')()')})});
   // Read the real cache populated by the production return action. The test
   // never captures an outside guest itself or supplies a renderer image.
   const entry=desktopService.previews.cache.get(config.outsideId),returnedAt=Date.now();
   assert.ok(entry&&desktopService.previews.valid(config.outsideId,entry));assert.equal(entry.page,outside);assert.equal(entry.desk,before.desktopId);assert.equal(entry.url,config.url);assert.equal(entry.epoch,outside.navigationEpoch||0);assert.ok(entry.capturedAt>=openedAt&&entry.capturedAt<=returnedAt);assert.equal(outside.visible,false);assert.equal(outside.view.getVisible(),false);
   assert.match(entry.src,/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/);const cachedSrc=entry.src,bytes=Buffer.from(cachedSrc.slice(cachedSrc.indexOf(',')+1),'base64'),size=require('electron').nativeImage.createFromBuffer(bytes).getSize(1);
   assert.ok(bytes.length>0&&bytes.length<=512*1024);assert.equal(bytes.readUInt16BE(0),0xffd8);assert.ok(size.width>0&&size.height>0&&Math.max(size.width,size.height)<=800);assert.equal(size.width,entry.width);assert.equal(size.height,entry.height);
   const cachedPreview={id:config.outsideId,desk:entry.desk,webContentsId:outside.view.webContents.id,navigationEpoch:entry.epoch,url:entry.url,capturedAt:entry.capturedAt,openedAt,returnedAt,name:mode+'-room-tab-thumbnail.jpg',sha256:sha(bytes),size:bytes.length,width:size.width,height:size.height,source:'DesktopPreviews RAM'};
   await fs.writeFile(path.join(config.output,cachedPreview.name),bytes);
   const snapshot=async()=>({...await nativeWorkspaceSnapshot(),outside:await nativePageSnapshot(config.outsideId)});
   const readView=()=>js(`(()=>{const panel=document.querySelector('#room-tabs-panel'),list=panel.querySelector('.room-tabs-list'),rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height}},text=selector=>panel.querySelector(selector).textContent;return{theme:MouseTest.model.theme,open:panel.open,view:list.dataset.view,title:text('#room-tabs-title'),room:text('#room-tabs-room'),inside:{label:text('#room-tabs-inside-label'),count:Number(text('#room-tabs-inside-count'))},outside:{label:text('#room-tabs-outside-label'),count:Number(text('#room-tabs-outside-count'))},viewport:{width:innerWidth,height:innerHeight},bounds:rect(panel),transform:getComputedStyle(panel).transform,opacity:Number(getComputedStyle(panel).opacity),list:{bounds:rect(list),display:getComputedStyle(list).display,columns:getComputedStyle(list).gridTemplateColumns,clientWidth:list.clientWidth,scrollWidth:list.scrollWidth},buttons:[...panel.querySelectorAll('[data-room-view]')].map(button=>({view:button.dataset.roomView,pressed:button.getAttribute('aria-pressed')})),rows:[...list.querySelectorAll('.room-tab-row')].map(row=>{const image=row.querySelector('.room-tab-image'),picture=row.querySelector('.room-tab-preview');return{id:row.dataset.tab,bounds:rect(row),place:row.querySelector('[data-room-tab-place]').textContent,placeDisabled:row.querySelector('[data-room-tab-place]').disabled,picture:{state:picture.dataset.state,display:getComputedStyle(picture).display,bounds:rect(picture)},image:{hidden:image.hidden,complete:image.complete,naturalWidth:image.naturalWidth,naturalHeight:image.naturalHeight,src:image.getAttribute('src')||'',bounds:rect(image),fit:getComputedStyle(image).objectFit,position:getComputedStyle(image).objectPosition}}})}})()`);
   const settledView=async(view,theme)=>{
    const value=await until(async()=>{const value=await readView();return value.open&&value.view===view&&value.transform==='none'&&value.opacity===1&&value.rows.length===1&&(view==='grid'?value.rows[0].image.complete&&!value.rows[0].image.hidden&&value.rows[0].image.naturalWidth>0:value.rows[0].image.hidden&&!value.rows[0].image.src)?value:null;},'native '+theme+' outside-room '+view+' view and cached image settled');
    assert.equal(value.theme,theme);assert.equal(value.title,'За комнатой');assert.equal(value.room,config.roomName);assert.deepEqual(value.inside,{label:'В комнате',count:2});assert.deepEqual(value.outside,{label:'За комнатой',count:1});assert.deepEqual(value.buttons,[{view:'list',pressed:String(view==='list')},{view:'grid',pressed:String(view==='grid')}]);
    assert.ok(value.bounds.x>=0&&value.bounds.y>=0&&value.bounds.x+value.bounds.width<=value.viewport.width+1&&value.bounds.y+value.bounds.height<=value.viewport.height+1);assert.ok(value.list.scrollWidth<=value.list.clientWidth+1);
    const row=value.rows[0];assert.equal(row.id,config.outsideId);assert.equal(row.place,'В комнату');assert.equal(row.placeDisabled,false);assert.ok(row.bounds.x>=value.list.bounds.x&&row.bounds.x+row.bounds.width<=value.list.bounds.x+value.list.bounds.width+1);
    if(view==='grid'){
     assert.equal(value.list.display,'grid');assert.equal(value.list.columns.trim().split(/\s+/).length,2);assert.equal(row.picture.state,'image');assert.equal(row.picture.display,'block');assert.equal(row.image.src,cachedSrc);assert.equal(row.image.fit,'contain');assert.equal(row.image.position,'50% 50%');assert.equal(row.image.naturalWidth,cachedPreview.width);assert.equal(row.image.naturalHeight,cachedPreview.height);assert.ok(row.picture.bounds.width>100&&row.picture.bounds.height>60);row.image.sha256=sha(Buffer.from(row.image.src.slice(row.image.src.indexOf(',')+1),'base64'));row.image.size=bytes.length;
    }else{assert.equal(value.list.display,'block');assert.equal(row.picture.display,'none');assert.equal(row.image.src,'');row.image.sha256=null;row.image.size=0;}
    delete row.image.src;return value;
   };
   const views=[];
   for(const theme of ['dark','light']){
    if(await js('MouseTest.model.theme')!==theme)await chooseTheme(theme);
    const nativeBefore=await waitForNativeGrid({expected:expectedGrid,until,label:'stable grid before room view '+theme,read:async()=>({before:await snapshot(),dom:await js('('+readGridLayout.toString()+')()')})});
    assert.equal(nativeBefore.outside.visible,false);assert.equal(nativeBefore.outside.webContentsId,outsideShown.webContentsId);
    await open();await click('[data-room-view="grid"]');const grid=await settledView('grid',theme),nativeGrid=await snapshot();assert.deepEqual(nativeGrid,nativeBefore);await capture('room-tabs-'+theme+'-grid');
    await click('[data-room-view="list"]');const list=await settledView('list',theme),nativeList=await snapshot();assert.deepEqual(nativeList,nativeBefore);await capture('room-tabs-'+theme+'-list');
    await click('[data-room-view="grid"]');const gridAgain=await settledView('grid',theme),nativeGridAgain=await snapshot();assert.deepEqual(nativeGridAgain,nativeBefore);assert.equal(gridAgain.rows[0].image.sha256,cachedPreview.sha256);
    await click('#room-tabs-close');await until(()=>js('!document.querySelector("#room-tabs-panel").open'),'close room views '+theme);
    const nativeAfter=await until(async()=>{const value=await snapshot();return JSON.stringify(value)===JSON.stringify(nativeBefore)?value:null;},'room view preserves native pages '+theme);
    views.push({theme,actualCGEvent:true,grid,list,gridAgain,native:{before:nativeBefore,grid:nativeGrid,list:nativeList,gridAgain:nativeGridAgain,after:nativeAfter}});
   }
   await chooseTheme('dark');
   // Add an actual empty pane through the normal layout operation, then use a
   // real native click to place the existing outside tab without replacing one.
   await js('MouseTest.changeLayout(3);true');await until(()=>js('document.querySelectorAll("#stage .pane").length===3&&!MouseTest.model.slots.p3'),'empty third pane');
   await open();await click('[data-room-tab-place]');await until(()=>js('MouseTest.model.slots.p3==='+JSON.stringify(config.outsideId)+'&&document.querySelector("#room-tabs-button").dataset.count==="0"'),'native move onto the table');
   const placed=await state();assert.equal(placed.classic,'');assert.equal(placed.count,0);assert.equal(placed.header.length,3);assert.equal(placed.layout.slots.p1,before.layout.slots.p1);assert.equal(placed.layout.slots.p2,before.layout.slots.p2);assert.deepEqual(placed.ids,before.ids);
   await click('#room-tabs-close');await until(()=>js('!document.querySelector("#room-tabs-panel").open'),'close placed-tab drawer');
   await js('MouseTest.changeLayout(2);true');await until(()=>js('document.querySelector("#room-tabs-button").dataset.count==="1"'),'outside tab retained after reducing the table');
   assert.deepEqual((await state()).layout,before.layout);
   // Ordinary plus remains a classic view while adding only the new tab to
   // an available room pane. The existing outside HTTP page stays outside.
   await click('#new-tab');await until(()=>js('document.querySelector("#room-tabs-button").dataset.count==="1"&&!!MouseTest.model.classicTabId&&Object.values(MouseTest.model.slots).includes(MouseTest.model.classicTabId)'),'ordinary new tab is placed in the room');
   const added=await state(),createdIds=added.ids.filter(id=>!before.ids.includes(id));assert.equal(createdIds.length,1);const [ephemeralId]=createdIds;assert.equal(added.classic,ephemeralId);assert.deepEqual(added.ids,[...before.ids,ephemeralId].sort());assert.equal(added.layout.slots.p1,before.layout.slots.p1);assert.equal(added.layout.slots.p2,before.layout.slots.p2);assert.equal(added.layout.slots.p3,ephemeralId);assert.equal(desktopService.bank.members[ephemeralId],'desk-3');
   const boundary=before.order.indexOf(config.outsideId);assert.deepEqual(added.order,[...before.order.slice(0,boundary),ephemeralId,...before.order.slice(boundary)]);
   await click('#return-to-grid');await until(()=>js('!MouseTest.model.classicTabId'),'return from the new placed tab');
   // Two ordinary layout choices retain the original pages first, returning
   // the temporary page outside so its existing native close gate still runs.
   await js('MouseTest.changeLayout(2,{firstTab:'+JSON.stringify(before.layout.slots.p2)+'});MouseTest.changeLayout(2,{firstTab:'+JSON.stringify(before.layout.slots.p1)+'});true');
   const released=await state();assert.deepEqual(released.layout,before.layout);assert.equal(released.count,2);assert.deepEqual(released.order,added.order);
   const closeSelector='#room-tabs-panel .room-tab-row[data-tab='+JSON.stringify(ephemeralId)+'] [data-room-tab-close]';
   await open();assert.equal(await js('document.querySelectorAll('+JSON.stringify(closeSelector)+').length'),1);assert.equal(await js('document.querySelector('+JSON.stringify(closeSelector)+').closest(".room-tab-row").dataset.tab'),ephemeralId);
   await click(closeSelector);await until(async()=>!browser.tabs.has(ephemeralId)&&await js('document.querySelector("#room-tabs-button").dataset.count==="1"'),'close only the selected outside tab');
   await click('#room-tabs-close');await until(()=>js('!document.querySelector("#room-tabs-panel").open'),'close outside drawer after removal');
   await flush();const after=await state();assert.deepEqual(after,before);assert.ok(desktopService.bank.preferences().tabOrder.includes(config.outsideId));assert.equal(desktopService.bank.members[config.outsideId],'desk-3');
   return{actualCGEvent:true,outsideId:config.outsideId,afterRelaunch:mode==='read',before,preview,outsideShown,cachedPreview,views,placed,added,released,closedId:ephemeralId,after,preservedOutside:true};
  };
  const switchesAndArchive=async()=>{
   const archiveBefore=await js('MouseNative.archive("state")'),appearanceBefore=await js('structuredClone(MouseTest.model.appearance)'),cases=[];
   assert.equal(archiveBefore.enabled,false);assert.equal(appearanceBefore.paneMode,'rounded');
   const readSwitch=selector=>js(`(()=>{const input=document.querySelector(${JSON.stringify(selector)}),style=getComputedStyle(input),knob=getComputedStyle(input,'::before'),legacy=getComputedStyle(input,'::after'),bounds=input.getBoundingClientRect();return{selector:${JSON.stringify(selector)},checked:input.checked,disabled:input.disabled,role:input.getAttribute('role'),visible:bounds.width>0&&bounds.height>0&&style.visibility==='visible',bounds:{x:bounds.x,y:bounds.y,width:bounds.width,height:bounds.height},background:style.backgroundColor,opacity:Number(style.opacity),knob:{width:parseFloat(knob.width),height:parseFloat(knob.height),left:parseFloat(style.borderLeftWidth)+parseFloat(knob.left),top:parseFloat(style.borderTopWidth)+parseFloat(knob.top),translateX:new DOMMatrixReadOnly(knob.transform).m41,background:knob.backgroundColor,display:knob.display},legacy:{content:legacy.content,display:legacy.display}}})()`);
   const switchState=async(selector,theme,checked,compact=false)=>{
    const width=compact?30:42,height=compact?18:24,knob=height-6,travel=checked?width-height:0,background=checked?(theme==='dark'?'rgb(44, 191, 119)':'rgb(35, 173, 101)'):(theme==='dark'?'rgb(86, 97, 116)':'rgb(160, 168, 181)');
    const value=await until(async()=>{const value=await readSwitch(selector);return value.checked===checked&&value.knob.translateX===travel&&value.background===background?value:null;},'settled native switch '+theme+' '+selector+' '+checked);
    assert.equal(value.role,'switch');assert.equal(value.disabled,false);assert.equal(value.visible,true);assert.equal(value.bounds.width,width);assert.equal(value.bounds.height,height);assert.equal(value.opacity,1);assert.deepEqual(value.knob,{width:knob,height:knob,left:3,top:3,translateX:travel,background:'rgb(255, 255, 255)',display:'block'});assert.deepEqual(value.legacy,{content:'none',display:'none'});return value;
   };
   for(const theme of ['dark','light']){
    if(await js('MouseTest.model.theme')!==theme)await chooseTheme(theme);
    const expectedGrid=(await js('('+readGridLayout.toString()+')()')).layout;
    await click('#settings-button');await until(()=>js('document.querySelector("#settings-dialog").open'),'native switches settings');
    await click('.settings-nav-item[data-settings-page="appearance"]');await until(()=>js('!document.querySelector("[data-settings-section=appearance]").hidden'),'native appearance switches');
    await js('document.querySelector("#settings-square-grid").scrollIntoView({block:"center"});true');
    const off=await switchState('#settings-square-grid',theme,false);
    await click('#settings-square-grid');const on=await switchState('#settings-square-grid',theme,true);assert.equal(await js('MouseTest.model.appearance.paneMode'),'square');await capture('switches-'+theme+'-normal');
    await click('#settings-square-grid');const restored=await switchState('#settings-square-grid',theme,false);assert.equal(await js('MouseTest.model.appearance.paneMode'),'rounded');
    await click('#settings-dialog .settings-close');await until(()=>js('!document.querySelector("#settings-dialog").open&&!document.body.classList.contains("settings-overlay-open")'),'native switch settings close');
    await click('#history-button');await until(()=>js('document.querySelector("#library-dialog").open'),'native archive library');
    await click('[data-library="captures"]');await until(()=>js('!document.querySelector("#library-capture-settings").hidden'),'native capture archive controls');
    const compact=await switchState('#capture-auto',theme,false,true);
    const icons=await js(`(()=>{const icon=selector=>{const svg=document.querySelector(selector);return{name:svg?.dataset.mingcute,paths:[...svg.querySelectorAll('path')].map(path=>path.getAttribute('d'))}};return{tab:icon('[data-library="captures"] svg'),heading:icon('[data-library-heading="captures"] svg'),screenshot:icon('#screenshot-button svg')}})()`);
    assert.equal(icons.tab.name,'folder');assert.equal(icons.heading.name,'folder');assert.equal(icons.screenshot.name,'capture');assert.ok(icons.tab.paths.length>0&&icons.tab.paths.every(Boolean));assert.deepEqual(icons.heading.paths,icons.tab.paths);assert.notDeepEqual(icons.screenshot.paths,icons.tab.paths);await capture('switches-'+theme+'-archive');
    await click('#library-close');await until(()=>js('!document.querySelector("#library-dialog").open'),'native archive close');
    await waitForNativeGrid({expected:expectedGrid,until,label:'restored grid after native switches '+theme,read:async()=>({before:await nativeWorkspaceSnapshot(),dom:await js('('+readGridLayout.toString()+')()')})});
    cases.push({theme,actualCGEvent:true,normal:{off,on,restored},compact,icons});
   }
   await chooseTheme('dark');const archiveAfter=await js('MouseNative.archive("state")'),appearanceAfter=await js('structuredClone(MouseTest.model.appearance)');
   assert.deepEqual(archiveAfter,archiveBefore);assert.deepEqual(appearanceAfter,appearanceBefore);
   return{actualCGEvent:true,archiveRemainedDisabled:true,archiveBefore,archiveAfter,appearanceBefore,appearanceAfter,cases};
  };
  const themeTemperatures=require('./mouse-665-theme-temperatures-smoke.cjs');
  if(mode==='read'){
   const previous=JSON.parse(await fs.readFile(path.join(config.output,'installed-write.json'),'utf8')).checks.themeTemperatures;
   report.checks.themeTemperatures={};await themeTemperatures({mode,js,until,click,capture,flush,nativeInput,proof:report.checks.themeTemperatures,browser,pageId:config.pageId,url:config.url,previous,persist});
  }
  await flush();
  const bank=desktopService.bank.snapshot(),saved=await store.get(null);
  assert.equal(bank.active,'desk-3');assert.equal(bank.items.find(x=>x.id==='desk-3').name,config.roomName);
  assert.ok(!JSON.stringify(bank).includes(config.retiredId));assert.equal(bank.members[config.pageId],'desk-3');
  assert.equal(saved.mouse660OwnedMarker,config.marker);assert.equal(saved.quadroPreferences.theme,'dark');
  const page=await until(()=>{const tab=browser.tabs.get(config.pageId);return tab&&!tab.loading&&!tab.error&&tab.view.webContents.getURL()===config.url?tab:null;},'restored owned HTTP page');
  assert.equal(await page.view.webContents.executeJavaScript('globalThis.mouse660Fixture===true'),true);
  report.checks.legacyPaneReconciled={retiredId:config.retiredId,pageId:page.id,roomName:config.roomName,active:'desk-3',ordinaryPageRestored:true,customMarkerPreserved:true};
  if(mode==='write')await page.view.webContents.executeJavaScript('localStorage.setItem("mouse660Owned",'+JSON.stringify(config.marker)+');document.cookie="mouse660Owned='+config.marker+'; Path=/; SameSite=Lax; Max-Age=3600"');
  const glass=require('./mouse-665-glass-smoke.cjs')({mode,win,page,js,click,until,nativeInput,output:config.output,marker:config.marker,report});
  report.checks.glassStartup=await glass.startup(saved);
  report.checks.portRetirement=await absence();await capture('desktop-dark');
  report.checks.chromeBars=await readBars('dark');
  const darkGrid=(await js('('+readGridLayout.toString()+')()')).layout;
  report.checks.quickPanels=[await quickPanels(page,'dark')];
  report.checks.updaterUI=[await updaterUI('dark',darkGrid)];
  await chooseTheme('light');
  await absence();await capture('desktop-light');
  report.checks.chromeBars.push(...await readBars('light'));
  const lightGrid=(await js('('+readGridLayout.toString()+')()')).layout;
  report.checks.quickPanels.push(await quickPanels(page,'light'));
  report.checks.updaterUI.push(await updaterUI('light',lightGrid));
  await chooseTheme('dark');
  report.checks.roomTabs=await roomTabs();
  const beforeCapacity=(await js('('+readGridLayout.toString()+')()')).layout;
  await require('./mouse-665-room-capacity-smoke.cjs')({js,until,click,nativeInput,browser,desktopService,flush,capture,report,mode,persist});
  await waitForNativeGrid({expected:beforeCapacity,until,label:'restored native grid after room capacity',read:async()=>({before:await nativeWorkspaceSnapshot(),dom:await js('('+readGridLayout.toString()+')()')})});
  report.checks.switchesAndArchive=await switchesAndArchive();
  const beforeHome=(await js('('+readGridLayout.toString()+')()')).layout;
  await require('./mouse-665-home-smoke.cjs')({expectedVersion,app,win,browser,desktopService,libraryService,js,until,nativeInput,capture,flush,config,mode,report});
  await waitForNativeGrid({expected:beforeHome,until,label:'restored native grid after Home overview',read:async()=>({before:await nativeWorkspaceSnapshot(),dom:await js('('+readGridLayout.toString()+')()')})});
  const green='[data-window="zoom"]',pane='.pane.active [data-pane-action="fullscreen"]',initialGreen=await readIcon(green),initialPane=await readIcon(pane);
  assert.equal(initialGreen.state,'expand');assert.equal(initialPane.state,'expand');
  const greenFrameBefore=windowFrame(),greenFull=await fullscreen(green,true),greenRestored=await fullscreen(green,false,greenFrameBefore),greenFrameRestored=windowFrame();
  assert.notEqual(greenFull.path,initialGreen.path);assert.deepEqual(greenRestored,initialGreen);
  const paneFrameBefore=windowFrame(),paneFull=await fullscreen(pane,true),paneRestored=await fullscreen(pane,false,paneFrameBefore),paneFrameRestored=windowFrame();
  assert.notEqual(paneFull.path,initialPane.path);assert.deepEqual(paneRestored,initialPane);
  await js('document.activeElement?.blur();true');await move('.pane.active .pane-head');
  await until(()=>js('Array.from(document.querySelectorAll(".traffic-space button"),b=>Number(getComputedStyle(b).opacity)).every(value=>Math.abs(value-.55)<.01)'),'idle native traffic lights');
  const traffic=await js(`Array.from(document.querySelectorAll('.traffic-space button'),b=>{const s=getComputedStyle(b);return{action:b.dataset.window,width:s.width,height:s.height,color:s.backgroundColor,opacity:Number(s.opacity),svg:!!b.querySelector('svg')}})`);
  assert.deepEqual(traffic.map(b=>b.color),['rgb(255, 95, 87)','rgb(254, 188, 46)','rgb(40, 200, 64)']);assert.ok(traffic.every(b=>b.width==='12px'&&b.height==='12px'&&b.svg));
  assert.ok(traffic.every(row=>Math.abs(row.opacity-.55)<.01));const trafficPointer=await move('.traffic-space');const hoveredTraffic=await until(()=>js('Array.from(document.querySelectorAll(".traffic-space button"),b=>Number(getComputedStyle(b).opacity)).every(value=>value===1)?[1,1,1]:null'),'hovered native traffic lights');assert.ok(hoveredTraffic.every(value=>value===1));
  report.checks.windowControls={trafficHover:{...trafficPointer,opacities:hoveredTraffic},actualCGEvent:true,nativeFullscreenRestored:true,paneFullscreenRestored:true,green:{expand:initialGreen,restore:greenFull,frameBefore:greenFrameBefore,frameRestored:greenFrameRestored},pane:{expand:initialPane,restore:paneFull,frameBefore:paneFrameBefore,frameRestored:paneFrameRestored},traffic};
  let loaded=false;const didLoad=()=>{loaded=true;};page.view.webContents.once('did-finish-load',didLoad);
  try{await click('.pane.active [data-pane-action="reload"]');await until(()=>loaded,'native reload finished');}
  finally{page.view.webContents.removeListener('did-finish-load',didLoad);}
  assert.equal(page.view.webContents.getURL(),config.url);assert.equal(await page.view.webContents.executeJavaScript('globalThis.mouse660Fixture===true'),true);
  report.checks.retainedNavigation={actualCGEvent:true,lightAndDarkTheme:true,reloadedOwnedPage:true};
  report.checks.accountAndSearch=await accountAndSearch();
  report.checks.glass=await glass.exercise();
  const cookies=await browser.session.cookies.get({url:config.url,name:'mouse660Owned'});assert.equal(cookies.length,1);assert.equal(cookies[0].value,config.marker);
  assert.equal(await page.view.webContents.executeJavaScript('localStorage.getItem("mouse660Owned")'),config.marker);
  report.checks.profilePersistence={cookie:true,localStorage:true,pageId:config.pageId,urlSha256:sha(Buffer.from(config.url)),marker:config.marker,afterRelaunch:mode==='read'};
  if(mode==='write'){
   report.checks.themeTemperatures={};await themeTemperatures({mode,js,until,click,capture,flush,nativeInput,proof:report.checks.themeTemperatures,browser,pageId:config.pageId,url:config.url,persist});
  }
  await require('./mouse-665-site-accent-smoke.cjs')({mode,win,browser,js,click,until,nativeInput,output:config.output,config,report,persist,flush});
  await flush();report.pass=true;await persist();console.log('MOUSE_660_UI_NATIVE_'+mode.toUpperCase()+'_PASS');
 }catch(error){report.failure={name:error.name,message:error.message};await persist();console.error('MOUSE_660_DESKTOP_NATIVE_FAILED',mode,error.name,error.message);app.exit(1);return;}
 app.exit(0);
};
module.exports.fixtures={readGridLayout,nativeGridReady,waitForNativeGrid};
