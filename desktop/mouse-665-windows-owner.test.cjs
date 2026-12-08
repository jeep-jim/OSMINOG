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
  document:{body:{classList:{contains:()=>false}},documentElement:{dataset:{theme:'light',platform:'win32'}},querySelector:selector=>({'.toolbar>#new-tab':toolbar,'#desktop-tray':tray,'#desktop-tray .desk-title > strong':heading}[selector]||null),elementFromPoint:(_x,y)=>covered?body:y<100?tray:heading,createRange:()=>({selectNodeContents(value){assert.equal(value,heading);},getBoundingClientRect:()=>({x:160,y:323,width:126,height:18})})},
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
