'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {nativeSelectAllObserved}=require('./mouse-665-notebook-smoke.cjs').fixtures;
const event={type:'keyDown',code:'KeyA',meta:false,control:false,alt:false,shift:false};
const selection={focused:true,start:0,end:12,length:12};
test('actual Windows Ctrl+A and Mac Cmd+A retain their own native modifier contract',()=>{
 for(const platform of ['win32','darwin']){
  const active=platform==='darwin'?'meta':'control',foreign=platform==='darwin'?'control':'meta';
  assert.equal(nativeSelectAllObserved([{...event,[active]:true}],selection,platform),true);
  assert.equal(nativeSelectAllObserved([{...event,[foreign]:true}],selection,platform),false);
  assert.equal(nativeSelectAllObserved([{...event,[active]:true,[foreign]:true}],selection,platform),false);
  for(const key of ['alt','shift'])assert.equal(nativeSelectAllObserved([{...event,[active]:true,[key]:true}],selection,platform),false);
 }
});
test('successful Select All requires keyDown KeyA and the actual complete focused selection',()=>{
 const proper={...event,control:true};
 for(const changed of [{type:'keyUp'},{code:'KeyQ'}])assert.equal(nativeSelectAllObserved([{...proper,...changed}],selection,'win32'),false);
 for(const changed of [{focused:false},{start:1},{end:11},{length:-1}])assert.equal(nativeSelectAllObserved([proper],{...selection,...changed},'win32'),false);
 assert.equal(nativeSelectAllObserved([],selection,'win32'),false);
});
test('Windows Electron logical a with an empty physical code is accepted only with the exact native chord and selection',()=>{
 const logical={...event,code:'',key:'a',control:true};
 assert.equal(nativeSelectAllObserved([logical],selection,'win32'),true);
 assert.equal(nativeSelectAllObserved([{...logical,key:'A'}],selection,'win32'),true);
 for(const changed of [{key:'q'},{code:'KeyQ'},{code:undefined},{control:false},{meta:true},{alt:true},{shift:true},{type:'keyUp'}])assert.equal(nativeSelectAllObserved([{...logical,...changed}],selection,'win32'),false);
 assert.equal(nativeSelectAllObserved([{...logical,control:false,meta:true}],selection,'darwin'),false);
 assert.equal(nativeSelectAllObserved([logical],{...selection,end:11},'win32'),false);
});
test('each installed Mac typing driver enables only its matching native version opt-in',()=>{
 const source=fs.readFileSync(path.join(__dirname,'mouse-native-menu.mm'),'utf8');
 const guard=source.match(/static bool nativeTypingProbeAllowed\(\)\{([\s\S]*?)\n\}/)?.[1];
 assert.ok(guard,'Actual native typing guard must be present');
 const selector=guard.match(/const char\* typing=std::getenv\(([^;]+)\);/)?.[1];
 assert.ok(selector,'Actual native environment selector must be present');
 // Replay just the version-to-environment expression from the actual addon.
 // Objective-C string equality is the only substitution; no native input or
 // successful installed typing is simulated by this cross-platform regression.
 const expression=selector.replace(/\[NSBundle\.mainBundle\.infoDictionary\[@"CFBundleShortVersionString"\] isEqualToString:@"([0-9.]+)"\]/g,(_,version)=>`version===${JSON.stringify(version)}`);
 const select=new vm.Script(expression);
 for(const minor of [63,64,65]){
  const version='6.0.'+minor;
  const driver=fs.readFileSync(path.join(__dirname,'../tools/mouse6'+minor+'-notebook-native.py'),'utf8');
  const enabled=driver.match(/os\.environ\['(MOUSE_[0-9]+_NATIVE_TYPING)'\] = '1'/)?.[1];
  assert.ok(enabled,'Native driver must opt into typing for '+version);
  assert.equal(select.runInNewContext({version}),enabled,'Installed '+version+' must read the environment key its own driver enables');
  for(const other of [63,64,65].filter(value=>value!==minor))assert.notEqual(select.runInNewContext({version:'6.0.'+other}),enabled,'A foreign installed version must not inherit '+enabled);
 }
 for(const retained of ['nativeInputProbeAllowed()','std::strcmp(typing,"1")==0','--mouse-662-notebook-smoke','NSThread.isMainThread','NSApp.isActive','mouseWindow.isKeyWindow','NSApp.keyWindow==mouseWindow'])assert.ok(guard.includes(retained),'Retain native typing restriction: '+retained);
});

function installedSingleGrid(){
 const fs=require('node:fs'),filename=require.resolve('./mouse-665-gesture-smoke.cjs'),source=fs.readFileSync(filename,'utf8'),module={exports:{}};
 // Native-only top-level imports are unused by these exported actual guards.
 // The real installed functions, assertions, recognizer and controller stay intact.
 const dep=id=>id.startsWith('node:')||['./mouse-gesture.cjs','./mouse/desktop-wheel.js'].includes(id)?require(id):{};
 new Function('require','module','exports',source)(dep,module,module.exports);return{...module.exports.singleGrid,readUI:module.exports.readUI,source};
}
function singleGridNativeHost(){
 const {DesktopBank}=require('./mouse-desktops.cjs'),L=require('./mouse/layout.js'),bank=new DesktopBank(null,{},'darwin'),browser={project:'normal',tabs:new Map()},records=[];
 bank.select('desk-1');const shell={getVisible:()=>true},win={mouseShellView:shell,getContentBounds:()=>({x:10,y:20,width:1200,height:800}),contentView:{children:[]}};
 for(let i=1;i<=12;i++){
  const id='page-'+i,desk=i<=4?'desk-1':i<=8?'desk-2':'desk-3',bounds={x:(i-1)%2*600,y:Math.floor((i-1)%4/2)*370+60,width:594,height:364};
  const wc={id:100+i,dead:false,mainLoading:false,url:'http://127.0.0.1:2345/page/'+i+'/',isDestroyed(){return this.dead;},isLoadingMainFrame(){return this.mainLoading;},getURL(){return this.url;}},view={webContents:wc,getBounds:()=>({...bounds}),getVisible:()=>i<=4};
  const page={id,project:'normal',url:wc.url,navigationEpoch:3,loading:false,error:'',view,bounds,visible:i<=4};browser.tabs.set(id,page);bank.assign(id,desk);win.contentView.children.push(view);
  if(i<=8)records.push({id,index:i,desk,page});
 }
 win.contentView.children.push(shell);
 const references=new Map([...browser.tabs].map(([id,page])=>[id,{page,wc:page.view.webContents}]));
 const room={desktopId:bank.active,tree:L.preset(4),slots:Object.fromEntries(L.leaves(L.preset(4)).map((id,i)=>[id,records[i].id])),pinnedPanes:{},tabOrder:records.slice(0,4).map(row=>row.id),active:'p1',classicTabId:'',focusPane:'',focusAI:false,mode:'grid',switching:false};
 return{bank,browser,records,references,win,room};
}
function actualGestureFixtures(){
 const fs=require('node:fs'),path=require('node:path'),filename=require.resolve('./mouse-gesture.test.cjs'),source=fs.readFileSync(filename,'utf8'),module={exports:{}};
 const dep=id=>id==='node:test'?()=>{}:require(require('node:module').createRequire(filename).resolve(id));
 // Reuse only existing controlled host definitions. No old test is registered
 // or re-executed. uiFixture constructs the actual main and renderer controllers
 // and extracts the shipped browser.returnToGrid implementation.
 new Function('require','module','exports','__filename','__dirname',source+'\nmodule.exports={uiFixture,tick};')(dep,module,module.exports,filename,path.dirname(filename));return module.exports;
}

test('single-grid native proof rejects stale objects and retains every original map owner',()=>{
 const H=installedSingleGrid(),observe=f=>{const value={};H.observeSingleGridNative(f.browser,f.bank,f.records,f.references,value);return value;},f=singleGridNativeHost(),before=observe(f);H.assertSingleGridNative(null,before);
 const fs=require('node:fs'),shared=fs.readFileSync(require.resolve('./mouse-631-smoke-helpers.cjs'),'utf8'),start=shared.indexOf(' function assertIdentity(before,after){'),end=shared.indexOf(' function nativeState(record){',start);assert.ok(start>=0&&end>start);
 const assertIdentity=new Function('assert',shared.slice(start,end)+';return assertIdentity;')(assert),oldText='const retain=(before,after)=>{assert.equal(after.length,before.length);before.forEach((row,index)=>{fixture.assertIdentity(row,after[index]);assert.deepEqual(after[index].viewport,row.viewport);});};';assert.ok(H.source.includes(oldText));
 const oldRetain=new Function('assert','fixture',oldText+'return retain;')(assert,{assertIdentity}),identity={id:'page-1',index:1,desk:'desk-1',webContentsId:101,url:'http://127.0.0.1:2345/page/1/',navigationEpoch:3,identity:'old-document',timeOrigin:12,field:'preserved-1-данные',scrollX:0,scrollY:131,cookie:'x',ticks:4,viewport:{width:594,height:364}};
 f.browser.tabs.set('page-1',{...f.records[0].page});oldRetain([identity],[structuredClone(identity)]);
 const stale=observe(f);assert.equal(stale.pages.find(row=>row.id==='page-1').samePage,false);assert.equal(stale.pages.find(row=>row.id==='page-1').recordSamePage,false);assert.throws(()=>H.assertSingleGridNative(before,stale),/reference/,'ID-only old preservation does not detect the replaced Page object');
 const changes=[
  host=>host.browser.tabs.delete('page-12'),
  host=>host.browser.tabs.get('page-1').view.webContents={...host.browser.tabs.get('page-1').view.webContents},
  host=>host.records[0].page={...host.records[0].page},
  host=>host.browser.tabs.get('page-8').navigationEpoch++,
  host=>host.browser.tabs.get('page-8').navigationEpoch=3.5,
  host=>host.browser.tabs.get('page-8').view.webContents.dead=true,
  host=>host.browser.tabs.get('page-8').view.webContents.mainLoading=true,
  host=>host.browser.tabs.get('page-8').error='renderer gone',
  host=>host.bank.members['page-8']='desk-3',
  host=>host.browser.tabs.get('page-8').view.webContents.url='https://unrelated.invalid/'
 ];
 for(const change of changes){const host=singleGridNativeHost(),old=observe(host);change(host);const actual=observe(host);assert.ok(actual.pages.length,'Failed raw observation is retained before the assertion');assert.throws(()=>H.assertSingleGridNative(old,actual));}
 const loading=singleGridNativeHost(),page=loading.browser.tabs.get('page-12');page.loading=true;page.view.webContents.mainLoading=true;page.view.webContents.url='';const loadingBefore=observe(loading);page.loading=false;page.view.webContents.mainLoading=false;page.view.webContents.url=page.url;H.assertSingleGridNative(loadingBefore,observe(loading));
 const native=H.singleGridNativeState(f.win,f.records,f.bank);H.assertSingleGridViews(native,f.records.slice(0,4).map(row=>row.id));native.pages[1].visible=false;assert.throws(()=>H.assertSingleGridViews(native,f.records.slice(0,4).map(row=>row.id)));
});

test('single-grid guards bind four supported directions, held pause, AppKit end and momentum',async()=>{
 const H=installedSingleGrid(),{uiFixture,tick}=actualGestureFixtures(),L=require('./mouse/layout.js');
 for(const inputDirection of ['left','right','up','down']){
  const axis=['up','down'].includes(inputDirection)?'y':'x',surface=axis==='x'?'page':'control',direction=['left','down'].includes(inputDirection)?'left':'right';
  let phase={attached:true,held:true,gesture:1,serial:1,phase:'began',momentum:'none',at:1000,windowNumber:7};
  const f=await uiFixture({open:false,classicTabId:'normal',rooms:direction==='left'?['b','c']:['a','b'],nativeOptions:{readNativePhase:()=>({...phase})}});
  try{
   const saved={tree:L.preset(4),slots:{p1:'normal',p2:'second',p3:'third',p4:'fourth'},pinnedPanes:{},active:'p1',tabOrder:['normal','second','third','fourth'],focusPane:'',focusAI:false};Object.assign(f.model,structuredClone(saved));assert.equal(await f.ui.sync(),true);
   const delta=(direction==='left'?1:-1)*(axis==='x'?56:32),input=()=>axis==='x'?f.pageWheel(f.normalPage,{deltaX:delta,deltaY:0}):f.windowInput({deltaX:0,deltaY:delta});input();f.advance(40);phase={...phase,phase:'changed',serial:2,at:f.now()};input();await tick();await tick();
   const request={at:f.now(),packet:f.latest()},row={direction,axis,surface,originRoom:'b',classicTabId:'normal'};H.assertSingleGridRequest(row,[request]);
   assert.equal(f.ui.diagnostics().lastResult.returnedToGrid,true);assert.equal(f.ui.diagnostics().lastResult.completed,false);assert.equal(f.active(),'b');assert.equal(f.model.classicTabId,'');for(const key of Object.keys(saved))assert.deepEqual(f.model[key],saved[key]);
   f.advance(2400);input();await tick();assert.equal(f.calls(),0,'Stale last-event time cannot release a physically held same-room gesture');
   for(let n=0;n<3;n++){phase={...phase,serial:phase.serial+1,at:f.now()};input();await tick();assert.equal(f.active(),'b');assert.equal(f.calls(),0);}
   phase={...phase,held:false,phase:'ended',serial:phase.serial+1,at:f.now()};for(const [id,run]of [...f.timers]){f.timers.delete(id);run();}
   for(let n=0;n<4;n++){f.advance(350);phase={...phase,phase:'none',momentum:'changed',serial:phase.serial+1,at:f.now()};input();await tick();assert.equal(f.active(),'b');assert.equal(f.calls(),0);}
   assert.equal(f.sent.filter(value=>value.channel==='mouse:desktop-swipe').length,1);
   for(const change of [packet=>packet.to=direction==='left'?'c':'a',packet=>packet.from='other',packet=>packet.returnToGrid=false,packet=>packet.classicTabId='other',packet=>packet.direction=direction==='left'?'right':'left',packet=>packet.gesture.distance=axis==='x'?111:63,packet=>packet.gesture.count=axis==='x'?1:0]){const bad=structuredClone(request);change(bad.packet);assert.throws(()=>H.assertSingleGridRequest(row,[bad]));}
   assert.throws(()=>H.assertSingleGridRequest(row,[]));assert.throws(()=>H.assertSingleGridRequest(row,[request,request]));
   f.advance(1100);phase={...phase,held:true,phase:'began',momentum:'none',gesture:2,serial:phase.serial+1,at:f.now()};input();f.advance(40);phase={...phase,phase:'changed',serial:phase.serial+1,at:f.now()};input();await tick();assert.equal(f.calls(),1,'A distinct AppKit began in grid still reaches its neighbor');f.finish();await tick();await tick();assert.equal(f.active(),direction==='left'?'c':'a');
  }finally{f.dispose();}
 }
});

test('single-grid preconditions and native geometry cannot skip or reverse the measured view transition',()=>{
 const H=installedSingleGrid(),f=singleGridNativeHost(),saved={desktop:'desk-1',private:false,overlay:false,nora:{open:false},held:false,hud:{hidden:true},peek:{hidden:true,images:[]},room:structuredClone(f.room)},classic=structuredClone(saved);classic.room.classicTabId='page-1';classic.room.mode='classic';H.assertSingleGridRoom(saved,classic,'page-1');
 for(const change of [value=>value.desktop='desk-2',value=>value.room.desktopId='desk-2',value=>value.room.slots.p2='other',value=>value.room.pinnedPanes.p1='page-1',value=>value.room.tree.ratio=.4,value=>value.room.mode='grid',value=>value.room.switching=true,value=>value.nora.open=true,value=>value.hud.hidden=false,value=>value.peek.images.push({})]){const value=structuredClone(classic);change(value);assert.throws(()=>H.assertSingleGridRoom(saved,value,'page-1'));}
 const grid=H.singleGridNativeState(f.win,f.records,f.bank),single=structuredClone(grid);for(const row of single.pages)if(row.tabId!=='page-1'){row.visible=false;row.cachedVisible=false;}H.assertSingleGridViews(single,['page-1']);
 const row={before:{native:single},baseline:{native:grid}},stage={posts:0,grid:false};H.assertSingleGridInputStage(row,{preInput:{native:single}},stage);H.assertSingleGridInputStage(row,{preInput:{native:grid}},stage);
 assert.throws(()=>H.assertSingleGridInputStage(row,{preInput:{native:single}},stage),/cannot become classic/);assert.throws(()=>H.assertSingleGridInputStage(row,{preInput:{native:grid}},{posts:0,grid:false}),/first tested input/);
 const corrupt=structuredClone(single);corrupt.pages[0].actualBounds.x++;assert.throws(()=>H.assertSingleGridViews(corrupt,['page-1']));
});

test('single-grid installed entry preserves a refused or pending context ACK before any tested native input',async()=>{
 const H=installedSingleGrid();
 const start=H.source.indexOf("row.stage='classic-entry';"),end=H.source.indexOf("  row.requestsStart=",start);assert.ok(start>=0&&end>start);
 const stageSource=H.source.slice(start,end),run=new Function('assert','row','record','js','until','singleGridNativeState','win','records','bank','frame','focus','capture','assertSingleGridRoom','assertSingleGridViews','samePages','return(async()=>{'+stageSource+'})();');
 for(const shown of [false,true]){
  const facts={cases:[{entry:{},baseline:{},before:{}}]},row=facts.cases[0],calls=[];let release,entered;
  const contextEntered=new Promise(resolve=>{entered=resolve;}),js=async source=>{calls.push(source);if(source.startsWith('MouseTest.showClassic'))return shown;return new Promise(resolve=>{release=resolve;entered();});},unexpected=()=>{throw Error('No native precondition or input may run before an accepted context');};
  const promise=run(assert,row,{id:'page-1'},js,unexpected,unexpected,null,null,null,unexpected,unexpected,unexpected,unexpected,unexpected,unexpected);
  if(shown){await contextEntered;assert.equal(typeof release,'function');assert.ok(row.entry.context.startedAt>0);assert.equal(Object.hasOwn(row.entry.context,'accepted'),false);release(false);}
  await assert.rejects(promise);assert.equal(row.entry.shown,shown);if(shown)assert.equal(row.entry.context.accepted,false);else assert.equal(row.entry.context,undefined);
  assert.equal(calls.length,shown?2:1);assert.equal(facts.cases[0],row,'The actual pending/failure row remains attached');
 }
});

test('single-grid installed phase witness rejects replacement gestures and unobserved release',()=>{
 const H=installedSingleGrid(),before={attached:true,held:false,serial:8,gesture:2,phase:'none',momentum:'none',windowNumber:7},first={source:'CGEvent',posted:true,phase:'began',momentum:'none',nativeBefore:before,nativeAfter:{...before,held:true,serial:9,gesture:3,phase:'began'}};
 H.assertSingleGridPhase(first,null);
 const held={...first,phase:'changed',nativeBefore:first.nativeAfter,nativeAfter:{...first.nativeAfter,phase:'changed',serial:10}};H.assertSingleGridPhase(held,first);
 const ended={...held,phase:'ended',nativeBefore:held.nativeAfter,nativeAfter:{...held.nativeAfter,phase:'ended',held:false,serial:11}};H.assertSingleGridPhase(ended,first);
 const momentum={...ended,phase:'none',momentum:'changed',nativeBefore:ended.nativeAfter,nativeAfter:{...ended.nativeAfter,phase:'none',momentum:'changed',serial:12}};H.assertSingleGridPhase(momentum,first);
 for(const change of [a=>a.source='User32',a=>a.posted=false,a=>a.nativeAfter.attached=false,a=>a.nativeAfter.gesture++,a=>a.nativeAfter.gesture=3.5,a=>a.nativeAfter.serial=10,a=>a.nativeAfter.windowNumber=8,a=>a.nativeAfter.held=true,a=>a.nativeAfter.phase='changed',a=>a.nativeAfter.momentum='none']){const bad=structuredClone(momentum);change(bad);assert.throws(()=>H.assertSingleGridPhase(bad,first));}
 const reused=structuredClone(first);reused.nativeAfter.gesture=before.gesture;assert.throws(()=>H.assertSingleGridPhase(reused,null));
});

test('single-grid actual wheel guard accepts signed zero without changing the observed event',()=>{
 const H=installedSingleGrid(),source=H.source.split('\n').find(line=>line.includes('for(const event of value.ack.events)'));assert.ok(source);
 const guard=new Function('assert','value','axis','eventTarget','zero','deltaKey','direction','action',source);
 for(const inputDirection of ['left','right','up','down']){
  const axis=['up','down'].includes(inputDirection)?'y':'x',direction=['left','down'].includes(inputDirection)?'left':'right',key=axis==='x'?'deltaX':'deltaY',other=axis==='x'?'deltaY':'deltaX',target=axis==='x'?'gesture-pad':'desktops-button';
  const check=(event,zero=false)=>guard(assert,{ack:{events:[event],at:110}},axis,target,zero,key,direction,{at:100});
  for(const inactive of [0,-0]){
   const event={trusted:true,target,at:105,[key]:direction==='left'?56:-56,[other]:inactive};check(event);assert.ok(Object.is(event[other],inactive),'Keep the raw signed-zero observation');
   for(const ended of [0,-0]){const last={...event,[key]:ended};check(last,true);assert.ok(Object.is(last[key],ended));assert.ok(Object.is(last[other],inactive));}
   for(const invalid of [Number.MIN_VALUE,-Number.MIN_VALUE,1,-1,NaN,Infinity,-Infinity,'0',null,false,undefined])assert.throws(()=>check({...event,[other]:invalid}));
   for(const patch of [{trusted:false},{target:'foreign'},{at:99},{at:111},{[key]:0},{[key]:-event[key]}])assert.throws(()=>check({...event,...patch}));
   assert.throws(()=>check(event,true),'An ending event still requires zero movement on the active axis');
  }
 }
});
