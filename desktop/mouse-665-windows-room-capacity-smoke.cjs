'use strict';
// Installed Windows65 fixture. Its OS input and screen pixels are User32/HWND
// observations; the shared room placement assertions keep their own evidence.
const assert=require('node:assert/strict'),{createHash}=require('node:crypto'),L=require('./mouse/layout.js');
const sha=value=>createHash('sha256').update(value).digest('hex');
function readback(){
 const m=MouseTest.model,main=m.state.tabs.filter(tab=>tab.lane!=='side').map(tab=>tab.id).sort(),placed=Object.values(m.slots).filter(id=>main.includes(id)).sort(),r=document.querySelector('#stage').getBoundingClientRect();
 return{desktopId:m.desktopId,epoch:m.state.snapshot.epoch,tree:m.tree,slots:m.slots,pins:m.pinnedPanes,active:m.active,classic:m.classicTabId,
  ids:m.state.tabs.map(tab=>tab.id).sort(),main,placed,outside:main.filter(id=>!placed.includes(id)),count:Number(document.querySelector('#room-tabs-button').dataset.count),
  header:[...document.querySelectorAll('#tabstrip .tab-item')].map(tab=>tab.dataset.tab),view:document.documentElement.dataset.viewMode,
  home:!!document.querySelector('#stage .pane[data-pane="p0"] .home-page'),workspace:{width:r.width,height:r.height,gap:MouseAppearance.gap(m.appearance)}};
}
function assertTransition(before,after,id){
 assert.equal(after.desktopId,before.desktopId);assert.equal(after.epoch,before.epoch);assert.ok(!before.ids.includes(id));
 assert.deepEqual(after.ids.slice().sort(),[...before.ids,id].sort());assert.deepEqual(after.main.slice().sort(),[...before.main,id].sort());
 assert.equal(after.classic,id);assert.equal(after.view,'classic');assert.equal(after.home,true);assert.deepEqual(after.header.slice().sort(),after.main.slice().sort());assert.deepEqual(after.pins,before.pins);
 const panes=L.leaves(before.tree),free=panes.find(pane=>!Object.hasOwn(before.pins,pane)&&!before.main.includes(before.slots[pane])),unpinned=panes.filter(pane=>!Object.hasOwn(before.pins,pane));
 let tree=before.tree,target=free;
 if(!target&&panes.length<12&&unpinned.length){
  const {width,height,gap}=before.workspace,boxes=L.pixelLayout(tree,width,height,gap).panes.filter(p=>unpinned.includes(p.id));
  const largest=boxes.reduce((best,p)=>p.width*p.height>best.width*best.height?p:best),split=L.split(tree,largest.id,largest.height>largest.width?'y':'x');tree=split.tree;target=split.id;
 }
 assert.deepEqual(after.tree,tree);assert.deepEqual(after.slots,target?{...before.slots,[target]:id}:before.slots);assert.equal(after.active,target||before.active);
 assert.deepEqual(after.outside.slice().sort(),(target?before.outside:[...before.outside,id]).slice().sort());assert.equal(after.count,after.outside.length);
 assert.equal(L.preservesPins({tree:before.tree,slots:before.slots,pinnedPanes:before.pins},{tree:after.tree,slots:after.slots}),true);
 return{placed:!!target,pane:target||null};
}

async function closeCreatedTabs({browser,created,original,close}){
 const owned=[...created];
 assert.ok(owned.every(id=>typeof id==='string'&&id&&!original.ids.includes(id)),'Capacity cleanup may only close its own created tabs');
 const state=()=>{
  const value=browser.state();assert.equal(value.desktopId,original.desktopId);assert.equal(value.snapshot.epoch,original.epoch);
  assert.ok(original.ids.every(id=>value.tabs.some(tab=>tab.id===id)),'Capacity cleanup must retain every original logical tab');return value;
 };
 for(const id of owned){
  // mouse://start is owned by mouse-start's internal map, without a native
  // WebContents entry in browser.tabs. Inspect the complete logical state.
  if(!state().tabs.some(tab=>tab.id===id))continue;
  await close(id);
  assert.equal(state().tabs.some(tab=>tab.id===id),false,'Owned capacity tab must be closed through its ordinary desktop action');
 }
}

async function runCapacityScenario({win,js,until,click,nativeInput,browser,desktopService,flush,capture,report,mode,persist}){
 const read=()=>js('('+readback.toString()+')()'),original=await read(),created=new Set(),allBefore=[...browser.tabs.keys()].sort();
 assert.equal(original.main.length,3);assert.equal(original.placed.length,2);assert.equal(original.outside.length,1);assert.deepEqual(original.pins,{});
 const proof=report.checks.roomCapacity={schema:1,version:'6.0.65',fixtureOnly:true,actualInstalled:true,actualUser32:true,pid:process.pid,passed:false,original,cases:[],members:{},allBefore};
 const originalPages=original.main.map(id=>{const tab=browser.tabs.get(id);assert.ok(tab&&!tab.internal);assert.equal(new URL(tab.view.webContents.getURL()).hostname,'127.0.0.1');return{id,tab,wc:tab.view.webContents};});
 const identity=async()=>Promise.all(originalPages.map(async({id,tab,wc})=>{
  assert.equal(browser.tabs.get(id),tab);assert.equal(tab.view.webContents,wc);assert.equal(wc.isDestroyed(),false);
  const page=await wc.executeJavaScript('({url:location.href,timeOrigin:performance.timeOrigin,draft:document.querySelector("#mouse665-capacity-draft")?.value})');
  assert.equal(typeof page.draft,'string');return{id,webContentsId:wc.id,url:page.url,timeOrigin:page.timeOrigin,draftSha256:sha(page.draft)};
 }));
 const setup=async(tree,slots,active='p1')=>{
  const current=await read();assert.equal(current.desktopId,original.desktopId);assert.equal(current.epoch,original.epoch);
  for(const pane of Object.keys(current.pins))await js('MouseTest.pinPane('+JSON.stringify(pane)+',false).then(()=>true)');
  await js(`(()=>{const m=MouseTest.model;if(m.desktopId!==${JSON.stringify(original.desktopId)}||m.state.snapshot.epoch!==${JSON.stringify(original.epoch)})throw Error('Owned capacity room changed');m.viewRequest=(m.viewRequest||0)+1;m.classicTabId='';m.tree=MouseLayout.validate(${JSON.stringify(tree)});m.slots=${JSON.stringify(slots)};m.active=${JSON.stringify(active)};MouseTest.renderTree();MouseTest.applySide();return MouseTest.save().then(()=>MouseFlush()).then(()=>true);})()`);
 };
 const open=async(name,shortcut=false)=>{
  const before=await read(),row={name,before};proof.cases.push(row);await persist();
  if(shortcut)row.input=await postNewTabShortcut({win,nativeInput,js,until,ledger:report.nativeInputs});
  else row.input=await click('#new-tab');
  row.after=await until(async()=>{const value=await read(),newIds=value.ids.filter(id=>!before.ids.includes(id));return newIds.length===1&&value.classic===newIds[0]&&value.home?value:null;},'new tab selected, mounted and assigned in the room');
  row.id=row.after.classic;created.add(row.id);row.placement=assertTransition(before,row.after,row.id);proof.members[row.id]=desktopService.bank.members[row.id];assert.equal(proof.members[row.id],original.desktopId);
  row.retained=await identity();assert.deepEqual(row.retained,proof.retainedBefore);await flush();row.saved=desktopService.bank.preferences();
  assert.deepEqual(row.saved.tree,row.after.tree);assert.deepEqual(row.saved.slots,row.after.slots);assert.equal(row.saved.active,row.after.active);await persist();return row;
 };
 try{
  for(const {id,wc}of originalPages)await wc.executeJavaScript(`(()=>{if(document.querySelector('#mouse665-capacity-draft'))throw Error('Duplicate owned draft');const draft=document.createElement('textarea');draft.id='mouse665-capacity-draft';draft.value=${JSON.stringify('Owned capacity draft: ')}+${JSON.stringify(id)};Object.assign(draft.style,{position:'fixed',left:'8px',top:'180px',width:'160px',height:'48px'});document.body.append(draft);return true;})()`);
  proof.retainedBefore=await identity();
  // Additional fixture tabs are seeded through the installed native browser;
  // only the following ordinary user actions exercise automatic placement.
  for(let i=0;i<5;i++){const result=await js('MouseNative.browser("open",{url:"mouse://start",lane:"main"})');created.add(result.id);}
  await until(async()=>(await read()).main.length===8,'eight owned initial tabs');
  await setup({id:'p1'},{p1:''});proof.initial=await read();assert.equal(proof.initial.placed.length,0);assert.equal(proof.initial.outside.length,8);
  for(let i=1;i<=13;i++){
   const row=await open('growth-'+i,i===2);assert.equal(row.after.placed.length,Math.min(i,12));assert.equal(row.after.outside.length,i<=12?8:9);
   if([1,12,13].includes(i)){row.capture=mode+'-room-capacity-'+i+'.png';await capture('room-capacity-'+i);}
  }
  const twelfth=proof.cases[11].id;await js('MouseTest.mutateDesktopTabs("close-tab",{id:'+JSON.stringify(twelfth)+'}).then(()=>true)');
  await until(()=>!browser.state().tabs.some(tab=>tab.id===twelfth),'close only the owned twelfth fixture');
  const empty=await open('empty-twelfth');assert.equal(empty.before.placed.length,11);assert.equal(L.leaves(empty.before.tree).length,12);assert.equal(empty.placement.placed,true);
  const first=proof.cases[0].id,second=proof.cases[1].id;await setup(L.preset(2),{p1:first,p2:second});
  for(const pane of ['p1','p2'])await js('MouseTest.pinPane('+JSON.stringify(pane)+',true).then(()=>true)');
  const locked=await open('all-pinned');assert.equal(locked.placement.placed,false);assert.equal(L.leaves(locked.after.tree).length,2);
  await js('MouseTest.pinPane("p2",false).then(()=>true)');const sibling=await open('unpinned-sibling');assert.equal(sibling.placement.placed,true);assert.equal(sibling.after.slots.p1,first);
 }finally{
  await setup(original.tree,original.slots,original.active);
  await closeCreatedTabs({browser,created,original,close:id=>js('MouseTest.mutateDesktopTabs("close-tab",{id:'+JSON.stringify(id)+'}).then(()=>true)')});
  await flush();proof.after=await read();proof.allAfter=[...browser.tabs.keys()].sort();proof.retainedAfter=await identity();
  for(const {wc}of originalPages)await wc.executeJavaScript('document.querySelector("#mouse665-capacity-draft")?.remove();true');
  await persist();
 }
 assert.deepEqual(proof.retainedAfter,proof.retainedBefore);assert.deepEqual(proof.allAfter,proof.allBefore);assert.deepEqual(proof.after,proof.original);proof.passed=true;await persist();return proof;
}


// Electron may consume the accelerator before a renderer keydown. The single
// posted Ctrl+T must reach its real menu command; no DOM command is synthesized.
async function postNewTabShortcut({win,nativeInput,js,until,ledger,now=Date.now,pid=process.pid}){
 win.show();win.focus();win.webContents.focus();
 await until(()=>win.isFocused()&&win.webContents.isFocused(),'owned shell receives Ctrl+T');
 await js('globalThis.__mouse665CapacityMenu=[];globalThis.__mouse665CapacityMenuOff=MouseNative.onMenu(name=>__mouse665CapacityMenu.push({name,at:Date.now()}));true');
 const row={source:'User32',action:'key',name:'NEW_TAB',chord:'CTRL+T',pid,webContentsId:win.webContents.id,at:now(),posted:false,menu:[],nativeEvents:[]};ledger.push(row);
 const observe=(_event,input)=>{if(row.nativeEvents.length<16)row.nativeEvents.push({type:input.type,key:input.key,code:input.code,control:input.control===true,meta:input.meta===true,alt:input.alt===true,shift:input.shift===true,at:now()});};
 win.webContents.on('before-input-event',observe);
 try{
  row.posted=nativeInput.testKey('CTRL+T');assert.equal(row.posted,true);
  row.menu=await until(()=>js('__mouse665CapacityMenu.some(row=>row.name==="new-tab")?__mouse665CapacityMenu:null'),'User32 Ctrl+T reaches its ordinary menu action');
  assert.equal(row.menu.length,1);assert.equal(row.menu[0].name,'new-tab');assert.ok(row.menu[0].at>=row.at);row.observedAt=now();return row;
 }finally{
  win.webContents.removeListener('before-input-event',observe);
  await js('globalThis.__mouse665CapacityMenuOff?.();delete globalThis.__mouse665CapacityMenuOff;delete globalThis.__mouse665CapacityMenu;true');
 }
}

async function roomCapacitySmoke(ctx){
 const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
 const {createFixture,pageHTML,closeFixtureServer,bounded}=require('./mouse-631-smoke-helpers.cjs');
 const {installInputProbe}=require('./mouse-633-smoke-helpers.cjs');
 const {captureOwnClient}=require('./mouse-665-windows-window-capture.cjs');
 const {app,win,browser,store,desktopService,globalCapture,config,report:parent}=ctx;
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'win32');assert.equal(process.arch,'x64');assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),'6.0.65');
 assert.equal(config.schema,1);assert.equal(config.fixtureOnly,true);assert.ok(path.isAbsolute(config.output)&&path.isAbsolute(config.profile));
 assert.equal(path.resolve(process.env.MOUSE_TEST_PROFILE),path.resolve(config.profile));assert.equal(path.resolve(app.getPath('userData')),path.resolve(config.profile));
 assert.equal(parent.pid,process.pid);assert.equal(parent.mode,'write');assert.equal(parent.version,app.getVersion());assert.equal(parent.platform,'win32');assert.equal(parent.arch,'x64');
 for(const key of ['source','execution','package'])assert.deepEqual(parent[key],config[key]);
 assert.ok(parent.installed&&Object.values(parent.installed).every(value=>/^[a-f0-9]{64}$/.test(value)));
 const filename='room-capacity65.json',native=ctx.nativeInput||require('./mouse-665-windows-input.cjs').createWindowsInput65();
 const handle=win.getNativeWindowHandle();assert.equal(handle.length,8);const hwnd=handle.readBigUInt64LE().toString();assert.notEqual(hwnd,'0');
 const facts={schema:1,version:app.getVersion(),mode:'write',platform:'win32',arch:'x64',pid:process.pid,shellWebContentsId:win.webContents.id,hwnd,
  fixtureOnly:true,actualInstalled:true,packaged:true,actualUser32:true,physicalUserDeviceVerified:false,source:parent.source,execution:parent.execution,package:parent.package,installed:parent.installed,
  startedAt:Date.now(),nativeInputs:[],screenshots:[],checks:{},passed:false};
 const persist=()=>fs.writeFile(path.join(config.output,filename),JSON.stringify(facts,null,2)+'\n',{mode:0o600});
 const previousCwd=process.cwd();let fixture,server,failure,originalRefs;
 const snapshot=async()=>{
  const pages=[];
  for(const [id,page]of [...browser.tabs].sort(([a],[b])=>a.localeCompare(b))){
   const wc=page.view.webContents;assert.equal(wc.isDestroyed(),false);
   pages.push({id,webContentsId:wc.id,url:wc.getURL(),navigationEpoch:page.navigationEpoch||0,room:desktopService.bank.members[id],timeOrigin:await bounded(wc.executeJavaScript('performance.timeOrigin'),12000,'capacity original document identity')});
  }
  return{rooms:desktopService.bank.snapshot(),pages};
 };
 try{
  await fs.mkdir(config.output,{recursive:true});process.chdir(config.output);await persist();
  fixture=await createFixture({...ctx,nativeInput:native},'665-windows-capacity',120000);
  const {js,until}=fixture;facts.originalBefore=await snapshot();assert.ok(facts.originalBefore.pages.length>0,'Existing notebook pages remain live during the isolated capacity fixture');
  originalRefs=new Map([...browser.tabs].map(([id,page])=>[id,{page,wc:page.view.webContents}]));
  server=http.createServer((request,response)=>{const match=/^\/capacity\/(1|2|3)\/$/.exec(request.url||'');if(!match){response.writeHead(404);response.end();return;}response.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});response.end(pageHTML(Number(match[1])));});
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});facts.fixtureOrigin='http://127.0.0.1:'+server.address().port;
  await js("MouseTest.switchDesktop('',true)");await until(()=>js('!MouseTest.model.switching'),'owned empty capacity room');facts.fixtureRoom=fixture.bank.active;
  assert.equal((await js('MouseTest.model.state.tabs')).length,0,'The capacity room must start independently of existing windows');
  const records=[];for(let index=1;index<=3;index++)records.push(await fixture.open(facts.fixtureOrigin+'/capacity/'+index+'/',index));
  await fixture.setLayout(records.slice(0,2));await fixture.frame();
  await js('('+installInputProbe.toString()+')()');
  const focus=async()=>{win.show();win.focus();win.webContents.focus();await until(()=>win.isFocused()&&win.webContents.isFocused(),'owned capacity shell focus');};
  const click=async selector=>{await focus();const helper=require('./mouse-645-account-smoke.cjs');return helper.postNativeClick({selector,win,nativeInput:native,js,until,ledger:facts.nativeInputs});};
  const flush=async()=>{await js('MouseFlush().then(()=>true)');await browser.save();await browser.saveQueue;await desktopService.flush();await store.queue;};
  const capture=async name=>{
   await fixture.frame();assert.equal(win.webContents.id,facts.shellWebContentsId);assert.equal(win.getNativeWindowHandle().readBigUInt64LE().toString(),hwnd);
   const before=await js('('+readback.toString()+')()'),at=Date.now(),image=await captureOwnClient(win,globalCapture),after=await js('('+readback.toString()+')()');assert.deepEqual(after,before);
   const namePNG='write-'+name+'.png',displayName='write-'+name+'-display.png';
   await fs.writeFile(path.join(config.output,namePNG),image.png,{flag:'wx'});await fs.writeFile(path.join(config.output,displayName),image.displayPng,{flag:'wx'});
   const row={name:namePNG,size:image.png.length,sha256:sha(image.png),width:image.width,height:image.height,source:image.source,pid:process.pid,at,observedAt:Date.now(),
    contentBounds:image.window.contentBounds,window:image.window,state:after,display:{name:displayName,size:image.displayPng.length,sha256:sha(image.displayPng),...image.window.sourcePixelSize}};
   facts.screenshots.push(row);await persist();return row;
  };
  await runCapacityScenario({win,js,until,click,nativeInput:native,browser,desktopService,flush,capture,report:facts,mode:'write',persist});
 }catch(error){failure=error;facts.failure={name:error.name,message:error.message};}
 finally{
  try{
   if(fixture){facts.cleanup=await fixture.cleanup();facts.originalAfter=await snapshot();
    if(originalRefs){for(const [id,before]of originalRefs){assert.equal(browser.get(id),before.page);assert.equal(browser.get(id).view.webContents,before.wc);}assert.deepEqual(facts.originalAfter,facts.originalBefore);}
   }
  }catch(error){facts.cleanupFailure={name:error.name,message:error.message};failure=failure?new AggregateError([failure,error],'Capacity fixture and cleanup failed'):error;}
  try{if(server)await closeFixtureServer(server);}catch(error){failure=failure?new AggregateError([failure,error],'Capacity fixture and HTTP cleanup failed'):error;}
  process.chdir(previousCwd);facts.completedAt=Date.now();facts.passed=!failure&&facts.checks.roomCapacity?.passed===true;await persist();
 }
 if(failure)throw failure;
 const bytes=await fs.readFile(path.join(config.output,filename));return{file:filename,size:bytes.length,sha256:sha(bytes),passed:true};
}
module.exports=roomCapacitySmoke;
module.exports.fixtures={readback,assertTransition,postNewTabShortcut,runCapacityScenario,closeCreatedTabs};
