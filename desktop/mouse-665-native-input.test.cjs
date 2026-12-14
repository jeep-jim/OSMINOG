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

test('94 native wheel gates retain installed phase routing, exact versions and focused CI ownership',()=>{
 const source=fs.readFileSync(path.join(__dirname,'mouse-native/desktop-wheel-napi.h'),'utf8');
 // Replay only the exact array membership from the shipped Objective-C
 // gates. This checks release wiring without claiming native event delivery.
 for(const name of ['phaseOnly','modernPhaseWheel']){
  const line=source.split('\n').find(line=>line.includes('const bool '+name+'='));
  const array=line?.match(/=\[@(\[[^\n]+?\]) containsObject:NSBundle\.mainBundle\.infoDictionary\[@"CFBundleShortVersionString"\]\]/)?.[1];
  assert.ok(array,'Actual native version gate: '+name);
  const select=new vm.Script(array.replace(/@"/g,'"')+'.includes(version)');
  for(let minor=68;minor<=94;minor++)assert.equal(select.runInNewContext({version:'6.0.'+minor}),true,name+' supports installed '+minor);
  for(const version of ['6.0.65','6.0.67','6.0.95','6.0.930','6.0.93-beta','6.0.940','6.0.94-beta',''])assert.equal(select.runInNewContext({version}),false,name+' rejects '+version);
 }
 const probe=source.slice(source.indexOf('static napi_value testScroll('));
 for(const restriction of ['[env[@"CI"] isEqualToString:@"true"]&&[env[@"GITHUB_ACTIONS"] isEqualToString:@"true"]&&',
  '[NSProcessInfo.processInfo.arguments containsObject:@"--mouse-668-gesture-smoke"]&&',
  '[profile isAbsolutePath]&&[profile.lastPathComponent hasPrefix:@"mouse-gesture-profile."]&&',
  '[profile.stringByDeletingLastPathComponent.stringByStandardizingPath isEqualToString:[env[@"RUNNER_TEMP"] stringByStandardizingPath]]'])assert.ok(probe.includes(restriction),'Retain installed CI scope: '+restriction);
 const denial=probe.match(/if\(([^\n]+)\)\{napi_throw_error\(e,nullptr,"Scroll probe requires a focused installed CI owner"\)/)?.[1];
 assert.ok(denial,'Actual native owner rejection gate');
 const reject=new vm.Script(denial.replace(/NSThread\.isMainThread/g,'mainThread').replace(/NSApp\.active/g,'active').replace(/mouseWindow\.keyWindow/g,'keyWindow'));
 const owner={mac65:false,modernPhaseWheel:true,mainThread:true,active:true,mouseWindow:true,keyWindow:true};
 assert.equal(reject.runInNewContext(owner),false);
 for(const flag of ['modernPhaseWheel','mainThread','active','mouseWindow','keyWindow'])assert.equal(reject.runInNewContext({...owner,[flag]:false}),true,'Reject missing '+flag);
});

function installedSingleGrid(){
 const fs=require('node:fs'),filename=require.resolve('./mouse-665-gesture-smoke.cjs'),source=fs.readFileSync(filename,'utf8'),module={exports:{}};
 // Native-only top-level imports are unused by these exported actual guards.
 // The real installed functions, assertions, recognizer and controller stay intact.
 const dep=id=>id.startsWith('node:')||['./mouse-gesture.cjs','./mouse/desktop-wheel.js'].includes(id)?require(id):{};
 new Function('require','module','exports',source)(dep,module,module.exports);return{...module.exports.singleGrid,...module.exports.noraMotion,...module.exports.documentClock,readUI:module.exports.readUI,observeOpening:module.exports.observeOpening,source};
}
function noraMotionHost({inherited=false,attached=false,setError=false,clearError=false}={}){
 const H=installedSingleGrid(),filename=require.resolve('./mouse-burrow.test.cjs'),from=require('node:module').createRequire(filename),source=fs.readFileSync(filename,'utf8');
 // Reuse the existing host for the real motion controller; no tests from the
 // other suite are registered and no native/native-PASS receipt is simulated.
 const dep=id=>id==='node:test'?()=>{}:from(id);dep.resolve=id=>from.resolve(id);const factory=new Function('require',source+'\nreturn controllerFixture;')(dep);
 const f=factory({trace:true}),panel=f.created.find(row=>row.className==='desk-burrow-panel'),originalQuery=f.tray.querySelector;
 f.tray.querySelector=selector=>selector==='.desk-burrow-panel'?panel:originalQuery(selector);f.tray.hidden=true;f.tray.open=false;
 let reduced=inherited;f.reduced(reduced);const calls=[],receipt={},scope={Date,performance:{now:()=>f.time,timeOrigin:10000},matchMedia:()=>({matches:reduced}),
  document:{querySelector:selector=>selector==='#desktop-tray'?f.tray:null},MouseTest:{desktopUI:{motion:f.motion,get isOpen(){return f.tray.open&&!f.tray.hidden&&f.motion.goal===1;},isPreparing:false}}};
 const debug={isAttached:()=>attached,attach(protocol){calls.push(['attach',protocol]);attached=true;},async sendCommand(method,params){calls.push([method,structuredClone(params)]);const clear=params.features.length===0;reduced=clear?inherited:false;f.reduced(reduced);if(clear?clearError:setError)throw Error(clear?'clear failed':'setup failed');},detach(){calls.push(['detach']);attached=false;}};
 const lease=H.createNoraMotionScope({webContents:{id:2,debugger:debug},js:async code=>vm.runInNewContext(code,scope),receipt});
 return{H,f,panel,scope,receipt,calls,lease,debug,reduced:()=>reduced};
}
test('Nora environment keeps actual performance-Date-performance readings without forcing the epoch offset to zero',()=>{
 const h=noraMotionHost(),calls=[],times=[500,500.25];
 h.scope.performance={now:()=>{calls.push('performance');return times.shift();},timeOrigin:1000};h.scope.Date={now:()=>{calls.push('wall');return 1548;}};
 const value=h.H.readNoraMotionEnvironment(h.scope);
 assert.deepEqual(calls,['performance','wall','performance']);assert.equal(times.length,0);
 assert.deepEqual(value.clock,{wallAt:1548,performanceBefore:500,performanceAfter:500.25,timeOrigin:1000});
 assert.equal(value.at,1548);assert.equal(value.performanceNow,500.25);assert.equal(value.timeOrigin,1000);
});
test('actual trusted-click and every RAF observer retain their own raw clock bracket',()=>{
 const H=installedSingleGrid(),times=[500,500.25,517,517.25],walls=[1548,1565],raf=[];let handler;
 const panel={getBoundingClientRect:()=>({x:0,y:90,width:300,height:100})};
 const scope={Date:{now:()=>walls.shift()},performance:{now:()=>times.shift(),timeOrigin:1000},
  MouseTest:{desktopUI:{motion:{sample:()=>({progress:.1,state:'opening'})},holdsNative:false}},
  document:{querySelector:()=>panel,body:{classList:{contains:()=>true}}},getComputedStyle:()=>({transform:'matrix(1,0,0,1,0,90)'}),
  addEventListener:(kind,listener)=>{assert.equal(kind,'click');handler=listener;},removeEventListener:(kind,listener)=>{assert.equal(kind,'click');assert.equal(listener,handler);},requestAnimationFrame:fn=>{raf.push(fn);return raf.length;}};
 scope.window=scope;vm.runInNewContext(`(${H.observeOpening.toString()})()`,scope);
 handler({isTrusted:true,target:{closest:()=>true}});raf.shift()(516.9);
 const value=JSON.parse(JSON.stringify(scope.__mouse665Opening));
 assert.deepEqual(value.click.clock,{wallAt:1548,performanceBefore:500,performanceAfter:500.25,timeOrigin:1000});
 assert.deepEqual(value.frames[0].clock,{wallAt:1565,performanceBefore:517,performanceAfter:517.25,timeOrigin:1000});
 assert.equal(value.click.at,500);assert.equal(value.frames[0].at,517);assert.equal(value.frames[0].stamp,516.9);
 assert.equal(value.click.trusted,true);assert.equal(value.frames.length,1);assert.equal(times.length,0);assert.equal(walls.length,0);
});
test('existing private toggles observe new document clocks in the same shell without resetting prior gesture anchors',async()=>{
 const H=installedSingleGrid(),events=[],webContents={id:2};let privateMode=false,timeOrigin=10000;
 const scope={Date,performance:{now:()=>25,get timeOrigin(){return timeOrigin;}},MouseTest:{model:{get privateMode(){return privateMode;}}},document:{documentElement:{dataset:{mouseReady:'true'}}}};
 const js=async code=>{events.push('read');return vm.runInNewContext(code,scope);},until=async predicate=>{events.push('ready');assert.equal(await predicate(),true);};
 const original=JSON.parse(JSON.stringify(await js(`(${H.readShellClock.toString()})(${webContents.id})`)));
 const mode={async toggle(){events.push('toggle');privateMode=!privateMode;timeOrigin+=1000;}};
 for(const expected of [true,false]){
  const receipt={};await H.transitionPrivacyDocument({privateMode:mode,js,until,webContents,receipt,expected});
  assert.equal(receipt.expectedPrivate,expected);assert.equal(receipt.owner.private,expected);assert.equal(receipt.owner.ready,true);
  assert.equal(receipt.webContentsId,2);assert.equal(receipt.owner.webContentsId,2);assert.equal(receipt.owner.timeOrigin,timeOrigin);
  assert.ok(receipt.startedAt<=receipt.toggledAt&&receipt.toggledAt<=receipt.readyAt&&receipt.readyAt<=receipt.owner.clock.wallAt&&receipt.owner.clock.wallAt<=receipt.completedAt);
  assert.equal(receipt.owner.clock.performanceBefore,25);assert.equal(receipt.owner.clock.performanceAfter,25);
 }
 assert.equal(events.filter(x=>x==='toggle').length,2);assert.equal(original.timeOrigin,10000);assert.equal(original.private,false);
 const failed={};await assert.rejects(H.transitionPrivacyDocument({privateMode:{async toggle(){throw Error('original toggle failure');}},js,until,webContents,receipt:failed,expected:true}),/original toggle failure/);
 assert.equal(failed.owner,undefined);assert.equal(failed.completedAt,undefined);
});
async function noraFailureFinally(host){
 const line=host.H.source.split('\n').find(value=>value.startsWith(' finally{if(restoreNoraMotion)'));assert.ok(line,'actual installed failure-finally must own the media cleanup');
 const body=line.slice(' finally{'.length,-1),AsyncFunction=Object.getPrototypeOf(async function(){}).constructor,facts={nora:{motionMedia:host.receipt},error:{message:'original assertion'}},saved=[];
 const run=new AsyncFunction('restoreNoraMotion','facts','save','process',`let failure=Error('original assertion'),stopGridDelivery=null,restore=[],ctx={},fixture=null,cleaned=false,server=null,previousCwd='before';${body};return failure;`);
 const failure=await run(()=>host.lease.restore(),facts,async()=>saved.push(structuredClone(facts)),{chdir:value=>assert.equal(value,'before')});
 assert.equal(failure.message,'original assertion');assert.equal(saved.length,1);return saved[0];
}
test('the actual normal-motion Nora scope preserves either inherited preference and the300ms product animation',async()=>{
 for(const inherited of [false,true]){
  const h=noraMotionHost({inherited});await h.lease.begin();assert.equal(h.receipt.before.reduced,inherited);assert.equal(h.receipt.scoped.reduced,false);assert.equal(h.receipt.scoped.animateType,'function');
  h.f.tray.hidden=false;h.f.tray.open=true;const opening=h.f.motion.open();await h.f.warm();const progress=[];
  for(const at of [40,80,120]){await h.f.at(at);progress.push(h.f.motion.progress);}assert.ok(progress.every(value=>value>0&&value<1));assert.ok(h.f.animations.every(value=>value.options.duration===300));
  await h.f.at(300);assert.equal(await opening,true);const closing=h.f.motion.close();await h.f.warm();await h.f.at(600);assert.equal(await closing,true);h.f.motion.release();h.f.tray.open=false;h.f.tray.hidden=true;
  await h.lease.restore();assert.equal(h.receipt.restored.reduced,inherited);assert.equal(h.reduced(),inherited);assert.equal(h.receipt.debuggerAfter,false);assert.ok(Number.isSafeInteger(h.receipt.appliedAt)&&Number.isSafeInteger(h.receipt.clearedAt));
  assert.deepEqual(h.calls,[['attach','1.3'],['Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]}],['Emulation.setEmulatedMedia',{media:'',features:[]}],['detach']]);
  await h.lease.restore();assert.equal(h.calls.length,4,'cleanup is idempotent and does not replay the case');
 }
 const h=noraMotionHost({inherited:true});h.f.tray.hidden=false;h.f.tray.open=true;assert.equal(await h.f.motion.open(),true);assert.equal(h.f.animations.length,0);
 assert.deepEqual(Array.from(h.f.motion.diagnostics().events,row=>row.event),['request','complete'],'the documented reduced-motion branch remains unchanged');
});
test('Nora conditioning refuses a foreign debugger, missing animate API or nonclosed initial state without taking ownership',async()=>{
 for(const kind of ['foreign','api','open']){
  const h=noraMotionHost({attached:kind==='foreign'});if(kind==='api')h.panel.animate=undefined;if(kind==='open')h.f.tray.open=true;
  await assert.rejects(h.lease.begin());assert.ok(h.receipt.before);await h.lease.restore();assert.deepEqual(h.calls,[]);assert.equal(h.debug.isAttached(),kind==='foreign');
 }
});
test('the actual installed failure-finally clears and persists its inherited preference after setup or scenario failure',async()=>{
 for(const setError of [false,true]){
  const h=noraMotionHost({inherited:true,setError});if(setError)await assert.rejects(h.lease.begin(),/setup failed/);else await h.lease.begin();
  const saved=await noraFailureFinally(h);assert.equal(saved.nora.motionMedia.restored.reduced,true);assert.equal(saved.nora.motionMedia.debuggerAfter,false);assert.ok(saved.nora.motionMedia.clearedAt);assert.equal(h.reduced(),true);
  assert.deepEqual(h.calls.at(-2),['Emulation.setEmulatedMedia',{media:'',features:[]}]);assert.deepEqual(h.calls.at(-1),['detach']);
 }
});
test('a failed clear or changed shell document stays a failure while the owned debugger is detached and readbacks survive',async()=>{
 for(const kind of ['clear','document']){
  const h=noraMotionHost({inherited:true,clearError:kind==='clear'});await h.lease.begin();if(kind==='document')h.scope.performance.timeOrigin++;
  const saved=await noraFailureFinally(h);assert.ok(saved.nora.motionMedia.cleanupError);assert.equal(saved.nora.motionMedia.debuggerAfter,false);assert.ok(saved.nora.motionMedia.restored);assert.equal(h.debug.isAttached(),false);
  if(kind==='clear')assert.equal(saved.nora.motionMedia.clearedAt,undefined);else assert.notEqual(saved.nora.motionMedia.restored.timeOrigin,saved.nora.motionMedia.before.timeOrigin);
 }
});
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

// Exact failed Source25 phase observations; only fields consumed by the guard.
// Original mouse665-gestures.json SHA256: 6243a6cf932058a88d12971ce75e47939df54d115ebb6d3cbbca216b5a59c696.
const source25Momentum = {"end":{"phase":"ended","momentum":"none","posted":true,"at":1796780647693,"observedAt":1796780647720,"nativeBefore":{"attached":true,"held":true,"serial":7,"gesture":1,"at":1796780647656.7822,"timestamp":1208.623781875,"releasedAt":0,"windowNumber":369,"phase":"changed","momentum":"none"},"nativeAfter":{"attached":true,"held":false,"serial":8,"gesture":1,"at":1796780647694.288,"timestamp":1208.661235333,"releasedAt":1796780647694.288,"windowNumber":369,"phase":"ended","momentum":"none"}},"first":{"phase":"none","momentum":"changed","posted":true,"at":1796780648099,"observedAt":1796780648128,"nativeBefore":{"attached":true,"held":false,"serial":8,"gesture":1,"at":1796780647694.288,"timestamp":1208.661235333,"releasedAt":1796780647694.288,"windowNumber":369,"phase":"ended","momentum":"none"},"nativeAfter":{"attached":true,"held":false,"serial":9,"gesture":1,"at":1796780648106.798,"timestamp":1209.067306375,"releasedAt":1796780647694.288,"windowNumber":369,"phase":"none","momentum":"changed"}}};
function validMomentumPair(){
 const pair=structuredClone(source25Momentum),before=pair.end.nativeAfter;
 // Controlled valid protocol counterpart, never represented as native evidence.
 pair.first.momentum='began';pair.first.at=Math.ceil(before.at)+20;
 pair.first.nativeAfter.momentum='began';pair.first.nativeAfter.at=before.at+30;
 pair.first.nativeAfter.timestamp=before.timestamp+.03;pair.first.observedAt=Math.ceil(before.at)+40;
 return pair;
}
test('actual handoff guard rejects Source25 changed and late inertia while retaining native ownership',()=>{
 const {assertMomentumHandoff}=installedSingleGrid();
 assert.throws(()=>assertMomentumHandoff(source25Momentum.end,source25Momentum.first));
 const late=structuredClone(source25Momentum);late.first.momentum=late.first.nativeAfter.momentum='began';
 assert.throws(()=>assertMomentumHandoff(late.end,late.first),/handoff/);
 const good=validMomentumPair();assertMomentumHandoff(good.end,good.first);
 const fractional=validMomentumPair();fractional.first.at=Math.floor(fractional.end.nativeAfter.at);
 fractional.first.nativeAfter.at=fractional.end.nativeAfter.at+.5;fractional.first.nativeAfter.timestamp=fractional.end.nativeAfter.timestamp+.0005;
 assertMomentumHandoff(fractional.end,fractional.first);
 for(const mutate of [
  p=>p.first.nativeBefore.serial++,p=>p.first.nativeAfter.serial++,p=>p.first.nativeAfter.gesture++,
  p=>p.first.nativeAfter.windowNumber++,p=>p.first.nativeAfter.releasedAt++,p=>p.first.nativeAfter.held=true,
  p=>p.first.nativeAfter.at=p.end.nativeAfter.at+100,p=>p.first.nativeAfter.timestamp=p.end.nativeAfter.timestamp+.100001,
  p=>p.first.at=Math.ceil(p.end.nativeAfter.at)+100,p=>p.first.nativeAfter.momentum='changed'
 ]){const candidate=validMomentumPair();mutate(candidate);assert.throws(()=>assertMomentumHandoff(candidate.end,candidate.first));}
});
test('installed scroll defers only end persistence until the observed timely momentum Began',async()=>{
 const actual=installedSingleGrid(),source=actual.source,start=source.indexOf('  async function scroll('),end=source.indexOf('  async function click(',start);
 assert.ok(start>=0&&end>start);const expression=source.slice(start,end).trim();
 const run=async defer=>{
  let clock=1000,state={attached:true,held:true,serial:7,gesture:1,windowNumber:369,phase:'changed',momentum:'none',at:999,timestamp:.999,releasedAt:0};
  const calls=[],facts={nativeInputs:[]},native={wheelState:()=>structuredClone(state),testScroll:(x,y,dx,dy,phase,momentum)=>{
   calls.push({kind:'post',phase,momentum,dx,dy,at:clock});clock++;
   state={...state,serial:state.serial+1,phase,momentum,held:['began','changed'].includes(phase),at:clock,timestamp:clock/1000};
   if(phase==='ended')state.releasedAt=clock;return true;
  }},save=async()=>{calls.push({kind:'save',at:clock});clock+=250;};
  const scroll=new Function('native','facts','assert','process','Date','until','save','assertMomentumHandoff','return ('+expression+');')
   (native,facts,assert,{pid:55},{now:()=>clock},async fn=>assert.equal(await fn(),true),save,actual.assertMomentumHandoff);
  const where={point:{x:30,y:40}};await scroll(where,0,0,'ended','none',defer);clock+=20;
  let error;try{await scroll(where,56,0,'none','began');}catch(value){error=value;}
  return{calls,facts,error};
 };
 const valid=await run(true);assert.equal(valid.error,undefined);
 assert.deepEqual(valid.calls.map(row=>row.kind),['post','post','save']);
 assert.deepEqual(valid.calls.filter(row=>row.kind==='post').map(row=>[row.phase,row.momentum]),[['ended','none'],['none','began']]);
 assert.equal(valid.facts.nativeInputs[1].nativeAfter.releasedAt,valid.facts.nativeInputs[0].nativeAfter.releasedAt);
 const old=await run(false);assert.match(old.error.message,/handoff expires/);
 assert.deepEqual(old.calls.map(row=>row.kind),['post','save']);assert.equal(old.facts.nativeInputs[1].posted,false);
});
test('installed single-grid tail posts four inertia events with a prompt Began and three long gaps',async()=>{
 const {source}=installedSingleGrid(),start=source.indexOf("  await post('end','ended','none',true);"),end=source.indexOf("  await post('momentum-end'",start);
 assert.ok(start>=0&&end>start);let clock=0;const calls=[],sleeps=[];
 await new Function('post','sleep','return (async()=>{'+source.slice(start,end)+'})();')
  (async(role,phase,momentum,zero=false)=>{calls.push({role,phase,momentum,zero,at:clock});clock+=10;},async ms=>{sleeps.push(ms);clock+=ms;});
 assert.deepEqual(calls.map(row=>[row.role,row.phase,row.momentum,row.zero]),[
  ['end','ended','none',true],['momentum','none','began',false],
  ['momentum','none','changed',false],['momentum','none','changed',false],['momentum','none','changed',false]
 ]);assert.deepEqual(sleeps,[350,350,350]);assert.ok(calls[1].at-calls[0].at<100);
 for(let i=2;i<calls.length;i++)assert.ok(calls[i].at-calls[i-1].at>=350);
});

test('native passive wheel lease rejects Source26 shadow delivery until the exact accepted page and raised overlay are bound',()=>{
 const os=require('node:os'),cp=require('node:child_process'),directory=fs.mkdtempSync(path.join(os.tmpdir(),'mouse665-wheel-owner-'));
 try{
  const source=path.join(directory,'owner.cc'),binary=path.join(directory,process.platform==='win32'?'owner.exe':'owner');
  fs.writeFileSync(source,`#include <cassert>\n#include "passive-wheel-owner.h"\nint main(){
   const auto arm=[](MousePassiveWheelOwner& p){return p.arm(5,50,49,5,50,49,true,true,true,true,true,true);};
   const auto show=[](MousePassiveWheelOwner& p){return p.show(true,5,49,true,true,true,true,true,true);};
   const auto changed=[](MousePassiveWheelOwner& p){return p.changed(5,49,true,true,true,true,true,true,true);};
   MousePassiveWheelOwner missing;assert(!changed(missing));assert(!show(missing));
   MousePassiveWheelOwner p;assert(arm(p));assert(!changed(p));assert(!show(p));
   assert(arm(p));assert(show(p));assert(changed(p));assert(changed(p));assert(p.acceptedSerial==50);
   // Other phases retain their original chain and never receive a dispatch.
   assert(!p.changed(5,49,false,true,true,true,true,true,true));assert(p.acceptedSerial==50);
   assert(!p.changed(5,49,false,true,false,true,true,true,true));assert(p.acceptedSerial==0);assert(!changed(p));
   for(int invalid=0;invalid<6;invalid++){MousePassiveWheelOwner q;bool flags[6]={true,true,true,true,true,true};flags[invalid]=false;assert(!q.arm(5,50,49,5,50,49,flags[0],flags[1],flags[2],flags[3],flags[4],flags[5]));assert(!changed(q));}
   for(int invalid=0;invalid<8;invalid++){MousePassiveWheelOwner q;assert(arm(q));bool flags[6]={true,true,true,true,true,true};if(invalid<6)flags[invalid]=false;assert(!q.show(true,invalid==6?6:5,invalid==7?51:49,flags[0],flags[1],flags[2],flags[3],flags[4],flags[5]));assert(!changed(q));}
   for(int invalid=0;invalid<8;invalid++){MousePassiveWheelOwner q;assert(arm(q));assert(show(q));bool flags[6]={true,true,true,true,true,true};if(invalid<6)flags[invalid]=false;assert(!q.changed(invalid==6?6:5,invalid==7?51:49,true,flags[0],flags[1],flags[2],flags[3],flags[4],flags[5]));assert(!changed(q));assert(!show(q));}
   // Serial binds the actual main->native read; a repeated Began may retain
   // gesture=5 but changes ownerSerial, and cannot reuse the old acceptance.
   assert(!p.arm(5,50,49,5,51,49,true,true,true,true,true,true));
   assert(!p.arm(5,50,49,5,50,51,true,true,true,true,true,true));
   assert(!p.arm(4,50,49,5,50,49,true,true,true,true,true,true));
   assert(!p.arm(0,0,0,5,50,49,true,true,true,true,true,true));
   assert(arm(p));assert(show(p));assert(!p.show(false,5,49,true,true,true,true,true,true));assert(!changed(p));
   assert(arm(p));assert(show(p));p.clear();assert(!changed(p));assert(!show(p));
  }\n`);
  cp.execFileSync(process.platform==='win32'?'g++':process.env.CXX||'c++',['-std=c++17','-Wall','-Wextra','-Werror','-I',path.join(__dirname,'mouse-native'),source,'-o',binary],{stdio:'pipe',timeout:30000});cp.execFileSync(binary,[],{stdio:'pipe',timeout:5000});
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
 const cocoa=fs.readFileSync(path.join(__dirname,'mouse-native/desktop-wheel-napi.h'),'utf8');
 assert.match(cocoa,/phase==NSEventPhaseChanged&&momentum==NSEventPhaseNone/);
 assert.match(cocoa,/if\(!mouseScrollHeld\|\|momentum!=NSEventPhaseNone\)clearPassiveScroll\(\)/);
 assert.match(cocoa,/if\(forward\)\{mouseScrollRouteObservation.forwarded=true;\[owner scrollWheel:event\];return nil;\}/);
 assert.match(cocoa,/parent&&root.window==mouseWindow\?\[root hitTest:\[parent convertPoint:point fromView:nil\]\]:nil/);
 assert.match(cocoa,/!\[hit isDescendantOf:owner\]&&!\[owner isDescendantOf:hit\]/);
 assert.match(cocoa,/static __weak NSView\* mouseScrollOwner/);
});
