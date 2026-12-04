'use strict';
// Historical file/flag names are retained for exact candidate tooling. This
// gate verifies the owner's replacement scope: desktop has no Port or TV sender.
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
  const click=async selector=>{await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"center"})');return require('./mouse-645-account-smoke.cjs').postNativeClick({selector,win,nativeInput,js,until,ledger:report.nativeInputs});};
  const capture=async name=>{const image=await win.webContents.capturePage(),bytes=image.toPNG(),size=image.getSize();assert.ok(bytes.length>10000&&size.width>=800&&size.height>=600);const filename=mode+'-'+name+'.png';await fs.writeFile(path.join(config.output,filename),bytes);report.screenshots.push({name:filename,sha256:sha(bytes),size:bytes.length,width:size.width,height:size.height,source:'actual BrowserWindow capturePage'});};
  const absence=async()=>{
   const ui=await js(`({controls:document.querySelectorAll('#port-button,#port-dialog,#tv-button,#tv-dialog,#tv-send-current,[data-action="port"]').length,apis:['port','onPort','portDropFiles','tv','onTv'].filter(key=>key in MouseNative),assets:[...document.querySelectorAll('script[src],link[rel="stylesheet"]')].map(el=>el.getAttribute('src')||el.getAttribute('href')).filter(value=>/(?:^|\\/)(?:port|tv)(?:[-.]|\\/)/.test(value)),retained:['#new-tab','#flash-button','#settings-button','#theme-button','#history-button'].every(selector=>!!document.querySelector(selector)),flashApi:typeof MouseNative.openFlash==='function'&&typeof MouseNative.homeShare==='function'})`);
   assert.equal(ui.controls,0);assert.deepEqual(ui.apis,[]);assert.deepEqual(ui.assets,[]);assert.equal(ui.retained,true);assert.equal(ui.flashApi,true);
   const labels=[];const walk=menu=>{for(const item of menu?.items||[]){labels.push(item.label||'');if(item.submenu)walk(item.submenu);}};walk(Menu.getApplicationMenu());
   assert.ok(labels.length>0);assert.ok(labels.every(label=>!/(?:Порт|\bPort\b|Mouse TV|телевизор)/i.test(label)));
   await js('Promise.resolve(MouseTest.action("port")).then(()=>true)');
   assert.equal(await js('document.querySelectorAll("#port-dialog,#tv-dialog").length'),0);
   return {controlsAbsent:true,preloadApiAbsent:true,assetsAbsent:true,menuAbsent:true,retiredActionInert:true,retainedBrowserControls:true,flashAndHomeShareApi:true};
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
  report.checks.portRemoved=await absence();await capture('desktop-dark');
  await click('#theme-button');await until(()=>js('MouseTest.model.theme==="light"'),'native theme change to light');
  await absence();await capture('desktop-light');
  await click('#theme-button');await until(()=>js('MouseTest.model.theme==="dark"'),'native theme change to dark');
  let loaded=false;const didLoad=()=>{loaded=true;};page.view.webContents.once('did-finish-load',didLoad);
  try{await click('.pane.active [data-pane-action="reload"]');await until(()=>loaded,'native reload finished');}
  finally{page.view.webContents.removeListener('did-finish-load',didLoad);}
  assert.equal(page.view.webContents.getURL(),config.url);assert.equal(await page.view.webContents.executeJavaScript('globalThis.mouse659Fixture===true'),true);
  report.checks.retainedNavigation={actualCGEvent:true,lightAndDarkTheme:true,reloadedOwnedPage:true};
  const cookies=await browser.session.cookies.get({url:config.url,name:'mouse659Owned'});assert.equal(cookies.length,1);assert.equal(cookies[0].value,config.marker);
  assert.equal(await page.view.webContents.executeJavaScript('localStorage.getItem("mouse659Owned")'),config.marker);
  report.checks.profilePersistence={cookie:true,localStorage:true,pageId:config.pageId,urlSha256:sha(Buffer.from(config.url)),marker:config.marker,afterRelaunch:mode==='read'};
  await flush();report.pass=true;await persist();console.log('MOUSE_659_TV_NATIVE_'+mode.toUpperCase()+'_PASS');
 }catch(error){report.failure={name:error.name,message:error.message};await persist();console.error('MOUSE_659_DESKTOP_NATIVE_FAILED',mode,error.name,error.message);app.exit(1);return;}
 app.exit(0);
};
