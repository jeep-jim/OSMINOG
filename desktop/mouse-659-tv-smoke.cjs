'use strict';
// Historical file/flag names are retained for exact candidate tooling. This
// gate verifies retained Mac chrome/data and the new separate Home Port entry.
// The retired phone/device runtime and TV sender remain absent.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));

module.exports=async function smoke({app,win,browser,store,desktopService}){
 const mode=process.argv.includes('--mouse-659-tv-read')?'read':'write';
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'darwin');assert.equal(process.arch,'arm64');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.59');
 assert.ok(path.isAbsolute(process.env.MOUSE_TEST_PROFILE||'')&&path.isAbsolute(process.env.MOUSE_659_NATIVE_CONFIG||''));
 const config=JSON.parse(await fs.readFile(process.env.MOUSE_659_NATIVE_CONFIG,'utf8'));
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.equal(config.profile,path.resolve(process.env.MOUSE_TEST_PROFILE));
 assert.ok(path.isAbsolute(config.output)&&/^[a-f0-9]{40}$/.test(config.source.sha));
 assert.deepEqual(config.execution,{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT});
 const report={schema:1,mode,version:app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,packaged:true,actualInstalled:true,
  fixtureOnly:true,physicalTVVerified:false,actual58Upgrade:false,source:config.source,execution:config.execution,package:config.package,
  installed:{executableSha256:sha(await fs.readFile(process.execPath)),asarSha256:sha(require('original-fs').readFileSync(path.join(process.resourcesPath,'app.asar')))},
  nativeInputs:[],screenshots:[],checks:{},pass:false};
 const output=path.join(config.output,'installed-'+mode+'.json');
 const persist=()=>fs.writeFile(output,JSON.stringify(report,null,2)+'\n');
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
  const click=async selector=>{await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"center"})');const driver=require('./mouse-645-account-smoke.cjs');return driver.postNativeClick({selector,win,nativeInput,js,until,ledger:report.nativeInputs,settlePresentation:()=>driver.nativeClickPresentation({selector,win,browser,js})});};
  const capture=async name=>{const image=await win.webContents.capturePage(),bytes=image.toPNG(),size=image.getSize();assert.ok(bytes.length>10000&&size.width>=800&&size.height>=600);const filename=mode+'-'+name+'.png';await fs.writeFile(path.join(config.output,filename),bytes);report.screenshots.push({name:filename,sha256:sha(bytes),size:bytes.length,width:size.width,height:size.height,source:'installed shell WebContents.capturePage'});};
  const chooseTheme=async theme=>{
   await click('#temperature-button');await until(()=>js('document.querySelector("#temperature-panel").open'),'explicit theme chooser');
   await click('[data-tone-theme="'+theme+'"]');await until(()=>js(`MouseTest.model.theme===${JSON.stringify(theme)}&&document.documentElement.dataset.nativeGlass==="false"`),'explicit native theme change');
   await click('.pane.active .page-slot');await until(()=>js('!document.querySelector("#temperature-panel").open&&!document.body.classList.contains("quick-overlay-open")'),'theme chooser outside dismissal');
  };
  const absence=async()=>{
   const ui=await js(`({controls:document.querySelectorAll('#port-dialog,#tv-button,#tv-dialog,#tv-send-current').length,apis:['port','onPort','portDropFiles','tv','onTv'].filter(key=>key in MouseNative),assets:[...document.querySelectorAll('script[src],link[rel="stylesheet"]')].map(el=>el.getAttribute('src')||el.getAttribute('href')).filter(value=>/(?:^|\\/)(?:port|tv)(?:[-.]|\\/)/.test(value)),retained:['#new-tab','#flash-button','#settings-button','#theme-button','#history-button'].every(selector=>!!document.querySelector(selector)),flashApi:typeof MouseNative.openFlash==='function'&&typeof MouseNative.homeShare==='function',port:typeof MouseNative.openPort==='function'&&!document.querySelector('#port-button').hidden})`);
   assert.equal(ui.controls,0);assert.deepEqual(ui.apis,[]);assert.deepEqual(ui.assets,[]);assert.equal(ui.retained,true);assert.equal(ui.flashApi,true);assert.equal(ui.port,true);
   const labels=[];const walk=menu=>{for(const item of menu?.items||[]){labels.push(item.label||'');if(item.submenu)walk(item.submenu);}};walk(Menu.getApplicationMenu());
   assert.ok(labels.length>0);assert.ok(labels.every(label=>!/(?:Mouse TV|телевизор)/i.test(label)));assert.ok(labels.some(label=>/^Порт — показать Дом/.test(label)));
   return {retiredControlsAbsent:true,retiredPreloadApiAbsent:true,retiredAssetsAbsent:true,tvMenuAbsent:true,homePortEntryAvailable:true,retainedBrowserControls:true,flashAndHomeShareApi:true};
  };
  const readIcon=selector=>js(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});return{state:b.dataset.fullscreenIcon,pressed:b.getAttribute('aria-pressed'),path:b.querySelector('svg path')?.getAttribute('d')}})()`);
  const readBars=async(theme)=>{
   const value=await js(`(()=>{
    const bar=document.querySelector('.toolbar'),r=bar.getBoundingClientRect(),inset=parseFloat(getComputedStyle(document.body).getPropertyValue('--chrome-inset'))||0,tabs=[...document.querySelectorAll('#tabstrip .tab-item')].map(tab=>tab.getBoundingClientRect()),paneTop=Math.min(...[...document.querySelectorAll('#stage .pane>.pane-head')].map(head=>head.getBoundingClientRect().top));
    const tools=[...document.querySelectorAll('.toolbar button:not([data-window]):not(.tab-title),#statusbar button:not(#desktops-button)')].filter(b=>b.getBoundingClientRect().width>0).map(b=>{const s=getComputedStyle(b);return{id:b.id||b.dataset.action||b.className,hover:b.matches(':hover'),background:s.backgroundColor,image:s.backgroundImage,shadow:s.boxShadow}});
    return{mode:document.documentElement.dataset.viewMode,border:getComputedStyle(bar).borderBottomWidth,inset,tabs:tabs.map((tab,index)=>({top:tab.top-r.top-inset,bottom:r.bottom-tab.bottom,separator:paneTop-tab.bottom,gap:index?tab.left-tabs[index-1].right:null})),tools};
   })()`);
   assert.equal(value.mode,'grid');assert.equal(value.border,'1px');assert.ok(value.tabs.length>0);
   for(const tab of value.tabs){assert.equal(tab.top,0);assert.equal(tab.bottom,1);assert.equal(tab.separator,1);if(tab.gap!==null)assert.equal(tab.gap,1);}
   assert.ok(value.tools.length>=12);for(const tool of value.tools){if(!tool.hover)assert.equal(tool.background,'rgba(0, 0, 0, 0)',tool.id);assert.equal(tool.image,'none');assert.equal(tool.shadow,'none');}
   return{theme,...value};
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
   await page.view.webContents.executeJavaScript('globalThis.mouse659UiToken??=crypto.randomUUID();window.scrollTo(0,160)');
   await until(async()=>await page.view.webContents.executeJavaScript('scrollY===160'),'fixture page scroll');
   const snapshot=async()=>({webContentsId:page.view.webContents.id,bounds:page.view.getBounds(),cachedBounds:{...page.bounds},visible:page.view.getVisible(),
    page:await page.view.webContents.executeJavaScript('({width:innerWidth,height:innerHeight,scrollX,scrollY,token:mouse659UiToken,marker:localStorage.getItem("mouse659Owned")})')});
   const before=await snapshot(),cases=[];assert.equal(before.visible,true);assert.equal(before.page.marker,config.marker);
   for(const [button,panel]of [['#temperature-button','#temperature-panel'],['#global-zoom-button','#global-zoom-panel'],['#input-language-more','#input-language-menu']]){
    await click(button);
    await until(async()=>win.contentView.children.at(-1)===win.mouseShellView&&await js(`document.querySelector(${JSON.stringify(panel)}).open&&document.body.classList.contains('quick-overlay-open')`),'native quick panel is above the live page');
    const opened=await snapshot();assert.deepEqual(opened,before,'Opening '+panel+' must preserve the actual viewport, page identity, storage and scroll');
    assert.equal(await js('document.body.classList.contains("settings-overlay-open")'),false);
    await capture('quick-'+theme+'-'+panel.slice(1));
    await click('.pane.active .page-slot');
    await until(async()=>win.contentView.children.indexOf(win.mouseShellView)<win.contentView.children.indexOf(page.clipView||page.view)&&await js(`!document.querySelector(${JSON.stringify(panel)}).open&&!document.body.classList.contains('quick-overlay-open')`),'outside native click restores normal page input');
    const closed=await snapshot();assert.deepEqual(closed,before,'Outside dismissal preserves the page');
    cases.push({panel,actualCGEvent:true,nativeShellRaised:true,before,opened,closed});
   }
   await js('MouseTest.returnToGrid();true');
   await until(()=>js('!MouseTest.model.classicTabId'),'return from single tab');
   return{theme,cases};
  };
  await flush();
  const bank=desktopService.bank.snapshot(),saved=await store.get(null);
  assert.equal(bank.active,'desk-3');assert.equal(bank.items.find(x=>x.id==='desk-3').name,config.roomName);
  assert.ok(!JSON.stringify(bank).includes(config.retiredId));assert.equal(bank.members[config.pageId],'desk-3');
  assert.equal(saved.mouse659OwnedMarker,config.marker);assert.equal(saved.quadroPreferences.theme,'dark');
  const page=await until(()=>{const tab=browser.tabs.get(config.pageId);return tab&&!tab.loading&&!tab.error&&tab.view.webContents.getURL()===config.url?tab:null;},'restored owned HTTP page');
  assert.equal(await page.view.webContents.executeJavaScript('globalThis.mouse659Fixture===true'),true);
  report.checks.legacyPaneReconciled={retiredId:config.retiredId,pageId:page.id,roomName:config.roomName,active:'desk-3',ordinaryPageRestored:true,customMarkerPreserved:true};
  if(mode==='write')await page.view.webContents.executeJavaScript('localStorage.setItem("mouse659Owned",'+JSON.stringify(config.marker)+');document.cookie="mouse659Owned='+config.marker+'; Path=/; SameSite=Lax; Max-Age=3600"');
  const glass=require('./mouse-659-glass-smoke.cjs')({mode,win,page,js,click,until,nativeInput,output:config.output,marker:config.marker,report});
  report.checks.glassStartup=await glass.startup(saved);
  report.checks.homePortEntry=await absence();await capture('desktop-dark');
  report.checks.chromeBars=[await readBars('dark')];
  report.checks.quickPanels=[await quickPanels(page,'dark')];
  await chooseTheme('light');
  await absence();await capture('desktop-light');
  report.checks.chromeBars.push(await readBars('light'));
  report.checks.quickPanels.push(await quickPanels(page,'light'));
  await chooseTheme('dark');
  const green='[data-window="zoom"]',pane='.pane.active [data-pane-action="fullscreen"]',initialGreen=await readIcon(green),initialPane=await readIcon(pane);
  assert.equal(initialGreen.state,'expand');assert.equal(initialPane.state,'expand');
  const greenFrameBefore=windowFrame(),greenFull=await fullscreen(green,true),greenRestored=await fullscreen(green,false,greenFrameBefore),greenFrameRestored=windowFrame();
  assert.notEqual(greenFull.path,initialGreen.path);assert.deepEqual(greenRestored,initialGreen);
  const paneFrameBefore=windowFrame(),paneFull=await fullscreen(pane,true),paneRestored=await fullscreen(pane,false,paneFrameBefore),paneFrameRestored=windowFrame();
  assert.notEqual(paneFull.path,initialPane.path);assert.deepEqual(paneRestored,initialPane);
  const traffic=await js(`Array.from(document.querySelectorAll('.traffic-space button'),b=>{const s=getComputedStyle(b);return{action:b.dataset.window,width:s.width,height:s.height,color:s.backgroundColor,svg:!!b.querySelector('svg')}})`);
  assert.deepEqual(traffic.map(b=>b.color),['rgb(255, 95, 87)','rgb(254, 188, 46)','rgb(40, 200, 64)']);assert.ok(traffic.every(b=>b.width==='12px'&&b.height==='12px'&&b.svg));
  report.checks.windowControls={actualCGEvent:true,nativeFullscreenRestored:true,paneFullscreenRestored:true,green:{expand:initialGreen,restore:greenFull,frameBefore:greenFrameBefore,frameRestored:greenFrameRestored},pane:{expand:initialPane,restore:paneFull,frameBefore:paneFrameBefore,frameRestored:paneFrameRestored},traffic};
  let loaded=false;const didLoad=()=>{loaded=true;};page.view.webContents.once('did-finish-load',didLoad);
  try{await click('.pane.active [data-pane-action="reload"]');await until(()=>loaded,'native reload finished');}
  finally{page.view.webContents.removeListener('did-finish-load',didLoad);}
  assert.equal(page.view.webContents.getURL(),config.url);assert.equal(await page.view.webContents.executeJavaScript('globalThis.mouse659Fixture===true'),true);
  report.checks.retainedNavigation={actualCGEvent:true,lightAndDarkTheme:true,reloadedOwnedPage:true};
  report.checks.glass=await glass.exercise();
  const cookies=await browser.session.cookies.get({url:config.url,name:'mouse659Owned'});assert.equal(cookies.length,1);assert.equal(cookies[0].value,config.marker);
  assert.equal(await page.view.webContents.executeJavaScript('localStorage.getItem("mouse659Owned")'),config.marker);
  report.checks.profilePersistence={cookie:true,localStorage:true,pageId:config.pageId,urlSha256:sha(Buffer.from(config.url)),marker:config.marker,afterRelaunch:mode==='read'};
  await flush();report.pass=true;await persist();console.log('MOUSE_659_TV_NATIVE_'+mode.toUpperCase()+'_PASS');
 }catch(error){report.failure={name:error.name,message:error.message};await persist();console.error('MOUSE_659_DESKTOP_NATIVE_FAILED',mode,error.name,error.message);app.exit(1);return;}
 app.exit(0);
};
