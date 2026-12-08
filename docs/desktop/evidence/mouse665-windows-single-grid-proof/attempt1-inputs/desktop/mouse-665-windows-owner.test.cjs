'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {syncJSON}=require('./mouse-665-windows-account-smoke.cjs');
const {assertStartup}=require('./mouse-665-windows-owner-smoke.cjs');
const {createWindowsInput65}=require('./mouse-665-windows-input.cjs');
const {captureOwnClient}=require('./mouse-665-windows-window-capture.cjs');

test('exit receipt flushes the actual file before rename without opening a Windows directory',()=>{
 const calls=[],directory={isDirectory:()=>true,isSymbolicLink:()=>false},io={
  lstatSync:file=>{calls.push(['stat',file]);return directory;},
  openSync:(file,flags,mode)=>{calls.push(['open',file,flags,mode]);if(flags==='r')throw Object.assign(Error('Windows directory open denied'),{code:'EISDIR'});return 17;},
  writeFileSync:(fd,text)=>calls.push(['write',fd,JSON.parse(text)]),fsyncSync:fd=>calls.push(['flush',fd]),closeSync:fd=>calls.push(['close',fd]),
  renameSync:(from,to)=>calls.push(['rename',from,to])};
 syncJSON('/owned/account665-logout-request.json',{parentExit:{code:0,pid:55}},{io,platform:'win32'});
 assert.deepEqual(calls.map(row=>row[0]),['stat','open','write','flush','close','rename','stat']);assert.equal(calls[1][2],'wx');assert.equal(calls[1][3],0o600);assert.equal(calls[5][2],'/owned/account665-logout-request.json');
 assert.throws(()=>syncJSON('/owned/mac.json',{}, {io,platform:'darwin'}),/Windows directory open denied/,'A directory fsync path would fail on this Windows host');
 directory.isSymbolicLink=()=>true;const count=calls.length;assert.throws(()=>syncJSON('/owned/reparse.json',{}, {io,platform:'win32'}));assert.equal(calls.length,count+1,'Reject reparse before creating a report');
});

test('owner startup distinguishes a new installation, signed restart and explicit logout guest',()=>{
 const receipt={name:'actual-owned-startup.json',sha256:'a'.repeat(64)};
 assertStartup('write',{welcome:receipt,avatar:receipt});assertStartup('read',{welcome:null,avatar:null});assertStartup('guest-read',{welcome:null,avatar:receipt});
 for(const [mode,value]of [['write',{welcome:null,avatar:receipt}],['read',{welcome:receipt,avatar:null}],['read',{welcome:null,avatar:receipt}],['guest-read',{welcome:receipt,avatar:receipt}],['guest-read',{welcome:null,avatar:null}],['other',{welcome:null,avatar:receipt}]])assert.throws(()=>assertStartup(mode,value));
});

test('actual Windows owner checks cold temperatures before vault UI and seals only after live temperature verification',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require.resolve('./mouse-665-windows-owner-smoke.cjs'),'utf8'),start=source.indexOf("   let themeTemperatures="),end=source.indexOf('\n  }\n  result.passed=true;',start);assert.ok(start>=0&&end>start);
 for(const mode of ['write','read'])for(const failTemperature of [false,true]){
  const calls=[],common={owned:true},active={receipt:{sealed:'cold'},accountKey:'transient-only'};let views=0;
  const context={mode,common,active,base:{mode},startup:{welcome:null,avatar:null},assert,require:name=>async value=>{
   const kind=name.match(/windows-(.+)-smoke/)[1];calls.push(kind);
   if(kind==='theme-temperatures'){assert.deepEqual(JSON.parse(JSON.stringify(value)),{...common,accountReceipt:active.receipt});if(failTemperature)throw Error('temperature failed');}
   else if(kind==='passwords'){assert.equal(value.actualAccountKey,'transient-only');}
   else assert.equal(value,common);
   views++;return{passed:true};
  },account:async value=>{assert.deepEqual(JSON.parse(JSON.stringify(value)),{...common,phase:'finish'});calls.push('seal');return{receipt:{sealed:views}};}};
  const run=()=>vm.runInNewContext('(async()=>{let result;'+source.slice(start,end)+'return result;})()',context);
  if(failTemperature){await assert.rejects(run(),/temperature failed/);assert.equal(calls.includes('seal'),false);continue;}
  const result=await run();
  if(mode==='write'){assert.deepEqual(calls,['passwords','fullscreen','gesture','system-menu-capture','theme-temperatures','seal']);assert.equal(result.checks.account.sealed,5);assert.equal(result.checks.systemMenu.passed,true);}
  else{assert.deepEqual(calls,['theme-temperatures','passwords']);assert.equal(result.checks.account,active.receipt);assert.equal(Object.hasOwn(result.checks,'gestures'),false);}
  assert.equal(result.checks.themeTemperatures.passed,true);assert.equal(Object.hasOwn(active,'accountKey'),false);
 }
});

test('Windows65 native commands preserve User32 driver and translate SELECT_ALL to Control+A',()=>{
 const calls=[],runtime={platform:'win32',pid:55,env:{CI:'true',MOUSE_TEST_PROFILE:'C:/Owned/Profile',MOUSE_WINDOWS_TEST_PYTHON:'C:/Python/python.exe',MOUSE_WINDOWS_TEST_DRIVER:'C:/Owned/tools/mouse664-windows-retained.py'}};
 const options={runtime,screen:{dipToScreenPoint:({x,y})=>({x:x*2,y:y*2})},spawnSync:(file,args,opts)=>{calls.push({file,args,opts});return{status:0,stdout:'MOUSE_WINDOWS_INPUT_OK\n'};}};
 const native=createWindowsInput65(options);assert.equal(native.testKey('SELECT_ALL'),true);assert.deepEqual(calls[0].args,[runtime.env.MOUSE_WINDOWS_TEST_DRIVER,'--input','key','CTRL+A']);
 assert.equal(native.testClick(12,17),true);assert.deepEqual(calls[1].args.slice(1),['--input','click','24','34']);assert.equal(calls[1].opts.shell,undefined);
 assert.throws(()=>createWindowsInput65({...options,runtime:{...runtime,env:{...runtime.env,CI:'false'}}}));assert.throws(()=>createWindowsInput65({...options,runtime:{...runtime,platform:'darwin'}}));
});

test('Windows65 wheel passes one physical coordinate conversion and requires every actual owner observation',()=>{
 const calls=[],runtime={platform:'win32',arch:'x64',pid:55,argv:['--mouse-665-owner-write'],env:{CI:'true',MOUSE_TEST_PROFILE:'C:/Owned/Profile',MOUSE_665_OWNER_CONFIG:'C:/Owned/private/owner.json',MOUSE_WINDOWS_TEST_PYTHON:'C:/Python/python.exe',MOUSE_WINDOWS_TEST_DRIVER:'C:/Owned/tools/mouse665-windows-input.py'}};
 let points=0,boxes=0,mutate;
 const win={isDestroyed:()=>false,isVisible:()=>true,isMinimized:()=>false,isFocused:()=>true,getContentBounds:()=>({x:4,y:6,width:200,height:120}),getNativeWindowHandle:()=>{const handle=Buffer.alloc(8);handle.writeBigUInt64LE(12n);return handle;}};
 const screen={dipToScreenPoint:point=>{points++;return{x:point.x*2,y:point.y*2};},dipToScreenRect:(_win,box)=>{boxes++;return Object.fromEntries(Object.entries(box).map(([key,value])=>[key,value*2]));}};
 const spawnSync=(file,args,options)=>{calls.push({file,args,options});const request=JSON.parse(args.at(-1)),owner=request.owner;
  const observation={schema:1,source:'User32 client geometry and bounded Z-order',state:{hwnd:owner.hwnd,pid:55,foreground:owner.hwnd,visible:true,minimized:false,cloaked:false,cloakedHresult:0,clientBounds:owner.clientBounds},dpiAwareness:'PER_MONITOR_AWARE_V2',ownershipChecks:2,zOrder:{limit:512,above:0,visibleAbove:0,cloakedAbove:0,overlapping:0,reachedOwner:true},elapsedMs:1};
  const receipt={schema:1,source:'User32 SendInput mouse wheel',physical:false,phaseSource:'none',request,cursor:request.point,sent:1,postedAt:1000,completedAt:1001,observations:{before:structuredClone(observation),beforePost:structuredClone(observation),after:structuredClone(observation)}};mutate?.(receipt);
  return{status:0,stdout:'MOUSE_665_WINDOWS_WHEEL '+JSON.stringify(receipt)+'\nMOUSE_WINDOWS_INPUT_OK\n'};};
 const native=createWindowsInput65({runtime,screen,spawnSync}),receipt=native.testWheel(win,12,17,-8,0);
 assert.equal(points,1);assert.equal(boxes,1);assert.equal(calls.length,1);assert.deepEqual(receipt.request.point,{x:24,y:34});assert.equal(receipt.request.owner.hwnd,'12');assert.equal(receipt.physical,false);assert.deepEqual(calls[0].args.slice(0,3),[runtime.env.MOUSE_WINDOWS_TEST_DRIVER,'--input','wheel']);assert.equal(calls[0].options.shell,undefined);
 for(const change of [row=>row.physical=true,row=>row.request.owner.pid++,row=>row.cursor.x++,row=>row.observations.beforePost.state.foreground='99',row=>row.observations.after.zOrder.overlapping=1]){mutate=change;assert.throws(()=>native.testWheel(win,12,17,8,0));}
 mutate=null;const count=calls.length;for(const values of [[12,17,0,0],[12,17,8,8],[12,17,1201,0],[-100,17,8,0]])assert.throws(()=>native.testWheel(win,...values));assert.equal(calls.length,count);
 runtime.argv=['--mouse-windows-smoke'];assert.throws(()=>native.testWheel(win,12,17,8,0));assert.equal(calls.length,count);
});

function png(width,height){const value=Buffer.alloc(24);Buffer.from('89504e470d0a1a0a','hex').copy(value);value.write('IHDR',12);value.writeUInt32BE(width,16);value.writeUInt32BE(height,20);return value;}
function captureFixture(flag){
 const f={events:[],focus:true,content:{x:4,y:6,width:20,height:12},display:{id:77,bounds:{x:0,y:0,width:100,height:80},scaleFactor:2}};
 const win=new EventEmitter();win.webContents=new EventEmitter();win.webContents.isDestroyed=()=>false;
 Object.assign(win,{isDestroyed:()=>false,isVisible:()=>true,isMinimized:()=>false,isFocused:()=>f.focus,getContentBounds:()=>({...f.content}),getNativeWindowHandle:()=>{const bytes=Buffer.alloc(8);bytes.writeBigUInt64LE(12n);return bytes;},focus(){throw Error('Capture cannot focus');},capturePage(){throw Error('Renderer screenshot forbidden');}});
 const screen={getDisplayMatching:()=>structuredClone(f.display),dipToScreenRect:(_win,rect)=>Object.fromEntries(Object.entries(rect).map(([key,value])=>[key,value*2]))};
 const nativeImage={createFromBuffer(bytes){return{isEmpty:()=>false,getScaleFactors:()=>[1],getSize:()=>({width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)}),crop(rect){f.events.push('crop');return{isEmpty:()=>false,getScaleFactors:()=>[1],getSize:()=>({width:rect.width,height:rect.height}),toPNG:()=>png(rect.width,rect.height),toBitmap:()=>Buffer.alloc(rect.width*rect.height*4,255)};},resize(){throw Error('No resize');}};}};
 const runtime={platform:'win32',pid:55,argv:[flag],env:{CI:'true',MOUSE_TEST_PROFILE:'C:/Owned/Profile',MOUSE_WINDOWS_TEST_PYTHON:'C:/Python/python.exe',MOUSE_WINDOWS_TEST_DRIVER:'C:/Owned/tools/mouse664-windows-retained.py'}};
 const execFile=(_file,args,_options,callback)=>{f.events.push('observe');const row=JSON.parse(args.at(-1)),observation={schema:1,source:'User32 client geometry and bounded Z-order',state:{hwnd:row.hwnd,pid:row.pid,foreground:row.hwnd,visible:true,minimized:false,cloaked:false,cloakedHresult:0,clientBounds:row.clientBounds},dpiAwareness:'PER_MONITOR_AWARE_V2',ownershipChecks:2,zOrder:{limit:512,above:0,visibleAbove:0,cloakedAbove:0,overlapping:0,reachedOwner:true},elapsedMs:1};f.mutate?.(observation);queueMicrotask(()=>callback(null,'MOUSE_664_WINDOWS_WINDOW_OBSERVATION '+JSON.stringify(observation)+'\nMOUSE_WINDOWS_INPUT_OK\n',''));return{kill(){}};};
 const full=png(200,160),globalCapture={platform:'win32',permission:()=>'not-required',acquire:async()=>{f.events.push('screen');return{kind:'screen',backend:'desktopCapturer',width:100,height:80,base:'data:image/png;base64,'+full.toString('base64')};}};
 Object.assign(f,{win,globalCapture,full,options:{runtime,screen,nativeImage,execFile}});return f;
}

test('current65 owner/fullscreen entries reach passive HWND-bound capture without a renamed legacy flag',async()=>{
 for(const flag of ['--mouse-665-owner-write','--mouse-665-owner-read','--mouse-665-fullscreen-smoke']){
  const f=captureFixture(flag);await assert.rejects(require('./mouse-664-windows-window-capture.cjs').captureOwnClient(f.win,f.globalCapture,f.options));assert.deepEqual(f.events,[]);
  const shot=await captureOwnClient(f.win,f.globalCapture,f.options);assert.deepEqual(f.events,['observe','screen','crop','observe']);assert.deepEqual(shot.displayPng,f.full);assert.deepEqual(shot.window.cropPixels,{x:8,y:12,width:40,height:24});assert.equal(shot.window.pid,55);assert.equal(shot.window.backend,'desktopCapturer');
 }
});

test('Windows65 capture still rejects foreign, hidden, overlapped and unowned input before any pixels',async()=>{
 for(const mutate of [row=>row.state.pid++,row=>row.state.foreground='99',row=>row.state.cloaked=true,row=>row.zOrder.overlapping=1,row=>row.zOrder.reachedOwner=false]){
  const f=captureFixture('--mouse-665-owner-write');f.mutate=mutate;await assert.rejects(captureOwnClient(f.win,f.globalCapture,f.options));assert.deepEqual(f.events,['observe']);
 }
 const f=captureFixture('--unrelated-app');await assert.rejects(captureOwnClient(f.win,f.globalCapture,f.options));assert.deepEqual(f.events,[]);
});

test('Windows65 Nora capture uses the actual modal heading and preserves its strict screen comparison',()=>{
 const fs=require('node:fs'),vm=require('node:vm');
 const frames=require('./mouse-smoke-frames.cjs'),noraFrames=require('./mouse-665-smoke-frames.cjs'),helper={module:{exports:{}},require:id=>id==='./mouse-smoke-frames.cjs'?frames:id==='./mouse-665-smoke-frames.cjs'?noraFrames:{}};
 const source=fs.readFileSync(require.resolve('./mouse-665-windows-gesture-smoke.cjs'),'utf8');vm.runInNewContext(source,helper);
 assert.ok(source.includes('themeProbeFor(name).toString()')&&source.includes('match=frameMatchFor(name)('));
 const {themeProbeFor:probeFor,frameMatchFor:matchFor}=helper.module.exports;
 const html={parentElement:null},body={parentElement:html},tray={parentElement:body,open:true,hidden:false,matches:value=>value===':modal'},panel={parentElement:tray},heading={parentElement:panel,textContent:'Рабочие столы',contains:()=>false,getBoundingClientRect:()=>({x:160,y:322,width:180,height:20})};
 const toolbar={parentElement:body,getBoundingClientRect:()=>({x:1140,y:8,width:28,height:32}),contains:()=>false},ink=[23,32,51];let opaque=true,covered=false;
 const scope={innerWidth:1200,innerHeight:800,MouseTest:{desktopUI:{motion:{sample:()=>({state:'open'})}}},
  document:{body:{classList:{contains:()=>false}},documentElement:{dataset:{theme:'light',platform:'win32'}},querySelector:selector=>({'.toolbar #new-tab':toolbar,'#desktop-tray':tray,'#desktop-tray .desk-title > strong':heading}[selector]||null),elementFromPoint:(_x,y)=>covered?body:y<100?tray:heading,createRange:()=>({selectNodeContents(value){assert.equal(value,heading);},getBoundingClientRect:()=>({x:160,y:323,width:126,height:18})})},
  getComputedStyle:element=>({display:'block',visibility:'visible',opacity:element===panel&&!opaque?'.5':'1',backgroundImage:'none',backgroundColor:'rgb(255, 255, 255)',color:'rgb('+ink.join(', ')+')',fill:'url("#mouse-room-surface-1-edge")'})};
 assert.equal(probeFor('wheel-label'),frames.staticThemeProbe);assert.equal(matchFor('wheel-label'),frames.nativeStaticFrameMatch,'Closed-room HUD retains its original pixel algorithm');
 assert.throws(()=>frames.staticThemeProbe(scope),/covered or clipped/,'The old modal capture route cannot use inert toolbar controls');
 assert.throws(()=>probeFor('other'),/Unknown Windows65 gesture capture/);assert.throws(()=>matchFor('held'),/Unknown Windows65 gesture capture/);
 const witnesses=['nora','nora-wheel'].map(name=>probeFor(name)(scope));
 for(const witness of witnesses){assert.equal(witness.source,'computed opaque Nora heading');assert.equal(witness.selector,'#desktop-tray .desk-title > strong');assert.equal(witness.paint,'foreground');assert.deepEqual(JSON.parse(JSON.stringify(witness.bounds)),{x:160,y:323,width:126,height:18});assert.equal(witness.points.length,5);assert.ok(witness.points.every(point=>point.owned));}
 // Execute the dedicated65 derivative of the strict pixel algorithm. It still
 // checks every glyph and the full heading region at the original tolerance2.
 const reference={width:1200,height:800,data:Buffer.alloc(1200*800*4)},regions=[{label:'#desktop-tray .desktop-list',bounds:{x:160,y:376,width:880,height:140}}];
 for(let i=0;i<reference.data.length;i+=4){reference.data[i]=235;reference.data[i+1]=241;reference.data[i+2]=244;reference.data[i+3]=255;}
 for(let y=325;y<339;y++)for(let x=162;x<284;x++)if((x+y)%3===0){const i=(y*1200+x)*4;reference.data[i]=ink[2];reference.data[i+1]=ink[1];reference.data[i+2]=ink[0];}
 reference.data[(380*1200+164)*4]=80;reference.data[(381*1200+165)*4+1]=90;reference.data[(324*1200+161)*4]=80;
 const candidate={...reference,data:Buffer.from(reference.data)},args={reference,candidate,viewport:{width:1200,height:800},mapping:{scaleX:1,scaleY:1,originX:0,originY:0},regions,background:{...witnesses[0],rgb:ink}};
 const matched=matchFor('nora')(args);assert.equal(matched.accepted,true);assert.equal(matched.tolerance,2);assert.equal(matched.theme.minimum,Math.ceil(126*18/16));assert.equal(matched.regions.at(-1).label,'current Nora heading');
 candidate.data[(325*1200+164)*4]=0;assert.equal(matchFor('nora-wheel')(args).accepted,false);
 assert.throws(()=>frames.nativeStaticFrameMatch(args),/Invalid foreground theme witness/,'The historical whitelist has not been broadened');
 assert.throws(()=>matchFor('nora')({...args,background:{...args.background,source:'computed opaque settings heading'}}),/Invalid Nora foreground theme witness/);
 opaque=false;assert.throws(()=>probeFor('nora')(scope),/hidden or translucent/);opaque=true;covered=true;assert.throws(()=>probeFor('nora')(scope),/covered or clipped/);covered=false;tray.open=false;assert.throws(()=>probeFor('nora')(scope),/settled actual modal/);
});

function installedSingleGrid(){
 const fs=require('node:fs'),filename=require.resolve('./mouse-665-windows-gesture-smoke.cjs'),source=fs.readFileSync(filename,'utf8'),module={exports:{}};
 // Native-only top-level imports are unused by these exported actual guards.
 // The real installed functions, assertions, recognizer and controller stay intact.
 const dep=id=>id.startsWith('node:')||['./mouse-gesture.cjs','./mouse/desktop-wheel.js'].includes(id)?require(id):{};
 new Function('require','module','exports',source)(dep,module,module.exports);return{...module.exports.singleGrid,readUI:module.exports.readUI,source};
}
function singleGridNativeHost(){
 const {DesktopBank}=require('./mouse-desktops.cjs'),L=require('./mouse/layout.js'),bank=new DesktopBank(null,{},'win32'),browser={project:'normal',tabs:new Map()},records=[];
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

test('single-grid guards bind the actual two-direction runtime return and its continuing tail',async()=>{
 const H=installedSingleGrid(),{uiFixture,tick}=actualGestureFixtures(),L=require('./mouse/layout.js');
 for(const direction of ['left','right']){
  const f=await uiFixture({open:false,classicTabId:'normal',rooms:direction==='left'?['b','c']:['a','b']});
  try{
   const saved={tree:L.preset(4),slots:{p1:'normal',p2:'second',p3:'third',p4:'fourth'},pinnedPanes:{},active:'p1',tabOrder:['normal','second','third','fourth'],focusPane:'',focusAI:false};Object.assign(f.model,structuredClone(saved));assert.equal(await f.ui.sync(),true);
   const dx=direction==='left'?56:-56;f.pageWheel(f.normalPage,{deltaX:dx,deltaY:0});f.advance(40);f.pageWheel(f.normalPage,{deltaX:dx,deltaY:0});await tick();await tick();
   const request={at:f.now(),packet:f.latest()},row={direction,originRoom:'b',classicTabId:'normal'};H.assertSingleGridRequest(row,[request]);
   assert.equal(f.ui.diagnostics().lastResult.returnedToGrid,true);assert.equal(f.ui.diagnostics().lastResult.completed,false);assert.equal(f.active(),'b');assert.equal(f.model.classicTabId,'');for(const key of Object.keys(saved))assert.deepEqual(f.model[key],saved[key]);
   for(let n=0;n<9;n++){f.advance(80);f.pageWheel(f.normalPage,{deltaX:dx,deltaY:0});await tick();assert.equal(f.active(),'b');assert.equal(f.calls(),0);}
   assert.equal(f.sent.filter(value=>value.channel==='mouse:desktop-swipe').length,1);
   for(const change of [packet=>packet.to=direction==='left'?'c':'a',packet=>packet.from='other',packet=>packet.returnToGrid=false,packet=>packet.classicTabId='other',packet=>packet.direction=direction==='left'?'right':'left',packet=>packet.gesture.distance=111,packet=>packet.gesture.count=1]){const bad=structuredClone(request);change(bad.packet);assert.throws(()=>H.assertSingleGridRequest(row,[bad]));}
   assert.throws(()=>H.assertSingleGridRequest(row,[]));assert.throws(()=>H.assertSingleGridRequest(row,[request,request]));
   f.advance(281);f.pageWheel(f.normalPage,{deltaX:dx,deltaY:0});f.advance(40);f.pageWheel(f.normalPage,{deltaX:dx,deltaY:0});await tick();assert.equal(f.calls(),1,'A later real grid gesture must still reach its neighbor');f.finish();await tick();await tick();assert.equal(f.active(),direction==='left'?'c':'a');
  }finally{f.dispose();}
 }
});

test('single-grid preconditions and native geometry cannot skip or reverse the measured view transition',()=>{
 const H=installedSingleGrid(),f=singleGridNativeHost(),saved={desktop:'desk-1',private:false,overlay:false,nora:{open:false},room:structuredClone(f.room)},classic=structuredClone(saved);classic.room.classicTabId='page-1';classic.room.mode='classic';H.assertSingleGridRoom(saved,classic,'page-1');
 for(const change of [value=>value.desktop='desk-2',value=>value.room.desktopId='desk-2',value=>value.room.slots.p2='other',value=>value.room.pinnedPanes.p1='page-1',value=>value.room.tree.ratio=.4,value=>value.room.mode='grid',value=>value.room.switching=true,value=>value.nora.open=true]){const value=structuredClone(classic);change(value);assert.throws(()=>H.assertSingleGridRoom(saved,value,'page-1'));}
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
