'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const vm=require('node:vm');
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
  const calls=[],common={owned:true},active={receipt:{sealed:'cold'},accountKey:'transient-only'},wallNow=()=>1796883442641;let views=0;
  const context={mode,common,active,wallNow,base:{mode},startup:{welcome:null,avatar:null},assert,require:name=>async value=>{
   const kind=name.match(/windows-(.+)-smoke/)[1];calls.push(kind);
   if(kind==='theme-temperatures'){assert.deepEqual(JSON.parse(JSON.stringify(value)),{...common,accountReceipt:active.receipt});if(failTemperature)throw Error('temperature failed');}
   else if(kind==='passwords'){assert.equal(value.actualAccountKey,'transient-only');}
   else if(kind==='system-menu-capture'){assert.equal(value.wallNow,wallNow);assert.deepEqual(JSON.parse(JSON.stringify(value)),common);}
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

test('Windows65 wheel passes one physical coordinate conversion and requires every actual owner observation',async()=>{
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
 const {PassThrough,Writable}=require('node:stream'),commands=[];
 const spawn=(file,args,options)=>{
  assert.equal(args[2],'wheel-cadence');assert.equal(options.windowsHide,true);
  const child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();
  child.kill=()=>{child.killed=true;child.stdout.end();};
  child.stdin=new Writable({write(chunk,encoding,done){
   const cmd=String(chunk).trim();commands.push(cmd);
   if(cmd.startsWith('next '))child.stdout.write(spawnSync(file,args,options).stdout.replaceAll('\n','\r\n'));
   else{child.stdout.end('MOUSE_665_WINDOWS_DONE '+cmd.slice(5)+'\r\n');child.exitCode=0;queueMicrotask(()=>child.emit('close',0));}
   done();
  }});
  child.stdout.write('MOUSE_665_WINDOWS_READY\r\n');return child;
 };
 const driver=createWindowsInput65({runtime,screen,spawn}),stream=await driver.openWheelCadence(win,12,17,-8);
 for(let i=0;i<20;i++)assert.deepEqual(await stream.post(),receipt);
 win.isFocused=()=>false;await assert.rejects(stream.post());win.isFocused=()=>true;
 await stream.close();assert.deepEqual(commands,[...Array.from({length:20},(_,i)=>'next '+i),'done 20']);
 const bad=await driver.openWheelCadence(win,12,17,-8);mutate=row=>row.observations.beforePost.state.foreground='99';
 await assert.rejects(bad.post());await bad.close();assert.equal(commands.at(-1),'next 0');
 const last=calls.length;runtime.argv=['--mouse-windows-smoke'];assert.throws(()=>native.testWheel(win,12,17,8,0));await assert.rejects(driver.openWheelCadence(win,12,17,-8));assert.equal(calls.length,last);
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
 assert.equal(probeFor('wheel-grid'),frames.staticThemeProbe);assert.equal(matchFor('wheel-grid'),frames.nativeStaticFrameMatch,'Closed-room grid retains its original pixel algorithm');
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
 new Function('require','module','exports',source)(dep,module,module.exports);return{...module.exports.cadence,...module.exports.direct,...module.exports.singleGrid,...module.exports.noraMotion,...module.exports.documentClock,readUI:module.exports.readUI,observeOpening:module.exports.observeOpening,source};
}
test('Windows65 brackets actual renderer and User32 timestamps without rewriting clocks or admitting stale reads',async()=>{
 const {afterRead}=installedSingleGrid();
 let time=1000;const pauses=[],pause=async ms=>{pauses.push(ms);time+=ms+2;};
 assert.equal(await afterRead(1001,()=>time,pause),1018);assert.equal(await afterRead(1027,()=>time,pause),1036);
 assert.equal(await afterRead(1027,()=>time,pause),1036);assert.deepEqual(pauses,[16,16]);
 await assert.rejects(afterRead(2000,()=>time,pause));await assert.rejects(afterRead(1037,()=>time,async()=>{}));
});
test('Windows65 clock observation includes the final bounded wait without another pause',async()=>{
 const {afterRead}=installedSingleGrid(),target=1796974805938;
 for(const gap of [4,50]){
  let time=target-gap,reads=0;const pauses=[];
  const result=await afterRead(target,()=>{reads++;return time;},async ms=>{pauses.push(ms);if(pauses.length===4)time=target;});
  assert.equal(result,time);assert.equal(result,target);assert.equal(reads,5);assert.equal(pauses.length,4);
  assert.deepEqual(pauses,Array(4).fill(Math.max(16,gap)));assert.ok(pauses.reduce((sum,ms)=>sum+ms,0)<=200);
 }
});
test('Windows65 clock observation crosses coarse ticks and preserves the actual late sample',async()=>{
 const {afterRead}=installedSingleGrid();let elapsed=0,reads=0;const pauses=[];
 const sampled=await afterRead(1001,()=>{reads++;return 1000+Math.floor(elapsed/16)*16;},async ms=>{pauses.push(ms);elapsed+=ms;});
 assert.equal(sampled,1016);assert.notEqual(sampled,1001);assert.equal(reads,2);assert.deepEqual(pauses,[16]);
 let time=1000;const delayed=[];
 assert.equal(await afterRead(1001,()=>time,async ms=>{delayed.push(ms);time=5000;}),5000);
 assert.deepEqual(delayed,[16],'A delayed callback has no new wall-time rejection when the actual clock is ready');
});
test('Windows65 clock observation still refuses stopped and excessively separated clocks',async()=>{
 const {afterRead}=installedSingleGrid();let reads=0;const pauses=[];
 await assert.rejects(afterRead(1001,()=>{reads++;return 1000;},async ms=>pauses.push(ms)),/receiving clock/);
 assert.equal(reads,5);assert.deepEqual(pauses,[16,16,16,16]);
 let distantReads=0;const distantPauses=[];
 await assert.rejects(afterRead(1051,()=>{distantReads++;return 1000;},async ms=>distantPauses.push(ms)),/Clock separation/);
 assert.equal(distantReads,1);assert.deepEqual(distantPauses,[]);
 let time=1000;const driftPauses=[];
 await assert.rejects(afterRead(1001,()=>time,async ms=>{driftPauses.push(ms);time=900;}),/Clock separation/);
 assert.deepEqual(driftPauses,[16]);
});
test('the shell waits on its own clock after a guest wheel ACK before taking exactly one raw reading',async()=>{
 const {stateAfterAckSource,source}=installedSingleGrid();
 assert.ok(source.includes('post.state=await js(stateAfterAckSource(post.ack.at))'));
 const evaluate=(at,start,advance=true)=>{
  const observed={reads:0,waits:[],now:start};
  const realm={observed,Date:{now:()=>observed.now},setTimeout(resolve,ms){
   observed.waits.push(ms);if(advance)observed.now+=typeof advance==='function'?advance(ms):ms+1;resolve();
  }};
  const read=function(){observed.reads++;return Date.now();};
  return {observed,result:vm.runInNewContext(stateAfterAckSource(at,read),realm)};
 };
 const lag=evaluate(1796956898398,1796956898397);
 assert.equal(await lag.result,1796956898414);assert.deepEqual(lag.observed.waits,[16]);assert.equal(lag.observed.reads,1);
 const last=evaluate(2004,2000,()=>1);assert.equal(await last.result,2004);assert.deepEqual(last.observed.waits,[16,16,16,16]);assert.equal(last.observed.reads,1);
 const current=evaluate(2000,2001);assert.equal(await current.result,2001);assert.deepEqual(current.observed.waits,[]);assert.equal(current.observed.reads,1);
 const far=evaluate(2051,2000);await assert.rejects(far.result,/Clock separation/);assert.equal(far.observed.reads,0);
 const stuck=evaluate(2001,2000,false);await assert.rejects(stuck.result,/receiving clock/);assert.equal(stuck.observed.reads,0);
 for(const invalid of [NaN,0,-1,'2000',1.25])assert.throws(()=>stateAfterAckSource(invalid));
});
test('direct Windows room proof rejects even hidden gesture nodes, a raised native shell, and a stale transition',()=>{
 const {directGrid,directResult}=installedSingleGrid();
 const value={ui:{held:false,feedback:null,hud:null,peek:null,desktop:'b',nora:{open:false},overlay:false,room:{mode:'grid',switching:false},
  gesture:{running:false,lastResult:{id:'wheel-4',from:'a',to:'b',completed:true}}},native:{order:['shell','page'],shellLast:false}};
 const request={packet:{id:'wheel-4',source:'trusted-wheel',from:'a',to:'b'}};
 const check=v=>{directGrid(v,'b');directResult(v,request,'a','b','trusted-wheel');};check(value);
 for(const change of [v=>v.ui.hud={hidden:true},v=>delete v.ui.peek,v=>v.ui.feedback={held:false},v=>v.ui.held=true,
  v=>v.ui.overlay=true,v=>v.native.shellLast=true,v=>v.native.order.reverse(),v=>v.ui.gesture.running=true,
  v=>v.ui.gesture.lastResult.id='wheel-3',v=>v.ui.gesture.lastResult.completed=false,v=>v.ui.room.mode='classic']){
  const bad=structuredClone(value);change(bad);assert.throws(()=>check(bad));
 }
});
test('wheel-grid parking stays at the actual continuing input point outside both live measurements',()=>{
 const {wheelParking}=installedSingleGrid(),content={x:4,y:4,width:1200,height:820};
 const regions=[{bounds:{x:502.921875,y:8,width:194.15625,height:30}},{bounds:{x:1162,y:80,width:38,height:120}}];
 wheelParking({x:507,y:293},content,regions);
 for(const point of [{x:510,y:18},{x:1180,y:93},{x:2100,y:53}])assert.throws(()=>wheelParking(point,content,regions));
});
test('real wheel cadence waits for count and duration, continues during the capture and closes on failure',async()=>{
 const {wheelCadence}=installedSingleGrid();
 for(const delay of [8,125,192,'reject']){
  let time=10,closed=0,seen=0;const gesture={},pending=[],pause=ms=>new Promise(done=>pending.push({at:time+ms,done})),now=()=>time;
  const driver={async close(){closed++;}};
  const result=wheelCadence({gesture,driver,now,pause,prepare:async()=>{},post:async input=>{
   assert.equal(input,driver);if(delay==='reject')throw Error('unowned input');
   const at=time;await pause(delay);return{at,observedAt:time};
  },observe:async()=>{
   seen=gesture.cadence.length;assert.ok(seen>=20);assert.ok(time>=2410);await pause(918);
  }});
  let completed=false;const ended=result.then(()=>{completed=true;},()=>{completed=true;});
  for(let i=0;i<1000&&!completed;i++){
   await new Promise(setImmediate);pending.sort((a,b)=>a.at-b.at);
   if(pending.length){const step=pending.shift();time=step.at;step.done();}
  }
  assert.equal(completed,true);await ended;assert.equal(closed,1);
  if(delay==='reject'){await assert.rejects(result,/unowned input/);continue;}
  await result;assert.ok(gesture.cadence.length>seen);
  assert.ok(gesture.cadence.every((v,i,a)=>!i||v.at-a[i-1].at<280));
  assert.ok(gesture.cadence.at(-1).observedAt<=gesture.streamStoppedAt);
 }
});
function noraMotionHost({inherited=false,attached=false,setError=false,clearError=false}={}){
 const fs=require('node:fs'),vm=require('node:vm'),H=installedSingleGrid(),filename=require.resolve('./mouse-burrow.test.cjs'),from=require('node:module').createRequire(filename),source=fs.readFileSync(filename,'utf8');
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
  const previousAt=Date.now()+12,receipt={};
  await H.transitionPrivacyDocument({privateMode:mode,js,until,webContents,receipt,expected,previousAt});
  assert.ok(previousAt<=receipt.startedAt,'The main process must observe the prior renderer snapshot before either navigation');
  assert.equal(receipt.expectedPrivate,expected);assert.equal(receipt.owner.private,expected);assert.equal(receipt.owner.ready,true);
  assert.equal(receipt.webContentsId,2);assert.equal(receipt.owner.webContentsId,2);assert.equal(receipt.owner.timeOrigin,timeOrigin);
  assert.ok(receipt.startedAt<=receipt.toggledAt&&receipt.toggledAt<=receipt.readyAt&&receipt.readyAt<=receipt.owner.clock.wallAt&&receipt.owner.clock.wallAt<=receipt.completedAt);
  assert.equal(receipt.owner.clock.performanceBefore,25);assert.equal(receipt.owner.clock.performanceAfter,25);
 }
 assert.equal(events.filter(x=>x==='toggle').length,2);assert.equal(original.timeOrigin,10000);assert.equal(original.private,false);
 await assert.rejects(H.transitionPrivacyDocument({privateMode:mode,js,until,webContents,receipt:{},expected:true,previousAt:Date.now()+10000}),/Clock separation/);
 assert.equal(events.filter(x=>x==='toggle').length,2,'A clock error must stop before toggling');
 const failed={};await assert.rejects(H.transitionPrivacyDocument({privateMode:{async toggle(){throw Error('original toggle failure');}},js,until,webContents,receipt:failed,expected:true,previousAt:Date.now()}),/original toggle failure/);
 assert.equal(failed.owner,undefined);assert.equal(failed.completedAt,undefined);
});
test('privacy navigation observes its actual ready ACK before one shell clock read and refuses a halted receiving clock',async()=>{
 const H=installedSingleGrid();
 for(const kind of ['progress','stopped','separated']){
  const receipt={},waits=[],webContents={id:2};let privateMode=false,toggles=0,readyChecks=0,reads=0,rendererClock;
  const scope={Date:{now:()=>rendererClock??=receipt.readyAt-(kind==='separated'?51:1)},
   setTimeout(resolve,ms){waits.push(ms);if(kind==='progress')rendererClock+=ms;resolve();},
   performance:{now:()=>25,get timeOrigin(){reads++;return 10000;}},MouseTest:{model:{get privateMode(){return privateMode;}}},document:{documentElement:{dataset:{mouseReady:'true'}}}};
  const js=async code=>vm.runInNewContext(code,scope),until=async predicate=>{readyChecks++;assert.equal(await predicate(),true);};
  const run=H.transitionPrivacyDocument({privateMode:{async toggle(){toggles++;privateMode=true;}},js,until,webContents,receipt,expected:true,previousAt:Date.now()});
  if(kind==='progress'){
   await run;assert.ok(receipt.readyAt<=receipt.owner.clock.wallAt&&receipt.owner.clock.wallAt<=receipt.completedAt);
   assert.equal(receipt.owner.clock.wallAt,rendererClock);assert.equal(receipt.owner.clock.wallAt,receipt.readyAt+15);assert.equal(reads,1);
   assert.equal(receipt.owner.webContentsId,2);assert.equal(receipt.owner.identity,'shell:2');assert.equal(receipt.owner.timeOrigin,10000);assert.equal(receipt.owner.private,true);assert.equal(receipt.owner.ready,true);
   assert.equal(receipt.owner.clock.performanceBefore,25);assert.equal(receipt.owner.clock.performanceAfter,25);assert.deepEqual(waits,[16]);
  }else{
   await assert.rejects(run,kind==='stopped'?/did not reach the original observation/:/Clock separation/);
   assert.equal(receipt.owner,undefined);assert.equal(receipt.completedAt,undefined);assert.equal(reads,0);assert.deepEqual(waits,kind==='stopped'?[16,16,16,16]:[]);
  }
  assert.equal(toggles,1);assert.equal(readyChecks,1,'Only the existing actual navigation is observed');
 }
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
test('Nora reads the environment once after each actual CDP ACK on the receiving renderer clock',async()=>{
 const h=noraMotionHost({inherited:true}),readbacks=[],waits=[],clocks={},matchMedia=h.scope.matchMedia;
 const stage=()=>h.receipt.clearedAt!==undefined?'restored':h.receipt.appliedAt!==undefined?'scoped':'before';
 h.scope.Date={now(){const key=stage();if(key==='before')return Date.now();return clocks[key]??=(key==='scoped'?h.receipt.appliedAt:h.receipt.clearedAt)-1;}};
 h.scope.setTimeout=(resolve,ms)=>{const key=stage();waits.push([key,ms]);clocks[key]+=ms;resolve();};
 h.scope.matchMedia=query=>{readbacks.push({stage:stage(),at:h.scope.Date.now()});return matchMedia(query);};
 await h.lease.begin();await h.lease.restore();
 assert.deepEqual(readbacks.map(row=>row.stage),['before','scoped','restored']);
 for(const [key,ack]of [['scoped',h.receipt.appliedAt],['restored',h.receipt.clearedAt]]){
  assert.ok(h.receipt[key].at>=ack,`${key} renderer read ${h.receipt[key].at} must follow actual main ACK ${ack}`);
  assert.equal(h.receipt[key].at,ack+15);assert.equal(h.receipt[key].clock.wallAt,clocks[key]);
  assert.equal(readbacks.find(row=>row.stage===key).at,h.receipt[key].at,'The sole environment read retains its actual renderer timestamp');
 }
 assert.deepEqual(waits,[['scoped',16],['restored',16]]);
 assert.equal(h.receipt.restored.reduced,true);assert.equal(h.receipt.debuggerAfter,false);assert.equal(h.calls.filter(row=>row[0]==='Emulation.setEmulatedMedia').length,2);
});
test('Nora refuses a stopped or separated renderer clock before the restored environment read and still detaches',async()=>{
 for(const gap of [1,51]){
  const h=noraMotionHost({inherited:true}),readbacks=[],waits=[],matchMedia=h.scope.matchMedia;
  h.scope.Date={now:()=>h.receipt.clearedAt===undefined?Date.now():h.receipt.clearedAt-gap};
  h.scope.setTimeout=(resolve,ms)=>{waits.push(ms);resolve();};h.scope.matchMedia=query=>{readbacks.push(query);return matchMedia(query);};
  await h.lease.begin();await assert.rejects(h.lease.restore(),gap===1?/did not reach the original observation/:/Clock separation/);
  assert.equal(h.receipt.restored,undefined);assert.equal(readbacks.length,2,'A failed clock barrier cannot manufacture or repeat an environment read');
  assert.deepEqual(waits,gap===1?[16,16,16,16]:[]);assert.equal(h.receipt.debuggerAfter,false);assert.equal(h.debug.isAttached(),false);assert.ok(h.receipt.cleanupError);
  await h.lease.restore();assert.equal(h.calls.length,4,'Failed cleanup is not replayed');
 }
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
  if(kind==='clear'){assert.equal(saved.nora.motionMedia.clearedAt,undefined);assert.equal(saved.nora.motionMedia.cleanupError.message,'clear failed');}else assert.notEqual(saved.nora.motionMedia.restored.timeOrigin,saved.nora.motionMedia.before.timeOrigin);
 }
});
test('single-grid installed calibration accepts numeric signed zero and rejects cross-axis movement or malformed evidence',()=>{
 const H=installedSingleGrid(),start=H.source.indexOf('  const calibration=row.calibration.ack.events,deltaKey='),end=H.source.indexOf('cursor++;',start);
 assert.ok(start>=0&&end>start,'The actual installed calibration assertions remain present');
 // Execute the installed assertion segment unchanged, keeping raw wheel
 // values. This is observation validation, not a simulated User32 delivery.
 const check=new Function('assert','axis','eventTarget','row','cursor',H.source.slice(start,end+'cursor++;'.length)+'return cursor;');
 for(const axis of ['x','y']){
  const deltaKey=axis==='x'?'deltaX':'deltaY',otherDelta=axis==='x'?'deltaY':'deltaX',eventTarget=axis==='x'?'gesture-pad':'desktops-button';
  const make=(active,inactive)=>({trusted:true,target:eventTarget,[deltaKey]:active,[otherDelta]:inactive});
  const run=events=>check(assert,axis,eventTarget,{calibration:{ack:{events}}},7);
  for(const active of [16,-16])for(const inactive of [0,-0]){
   const event=make(active,inactive);assert.equal(run([event]),8);assert.ok(Object.is(event[otherDelta],inactive),'The recorded signed zero is not normalized');
  }
  for(const inactive of [Number.MIN_VALUE,-Number.MIN_VALUE,1,-1,NaN,Infinity,-Infinity,'0',null,false,undefined])assert.throws(()=>run([make(16,inactive)]));
  for(const active of [0,-0,NaN,Infinity,-Infinity,'16',null,false,undefined])assert.throws(()=>run([make(active,0)]));
  assert.throws(()=>run([]));assert.throws(()=>run([make(16,0),make(16,0)]));
  assert.throws(()=>run([{...make(16,0),trusted:false}]));assert.throws(()=>run([{...make(16,0),target:'other'}]));
 }
});
function singleGridNativeHost(){
 const {DesktopBank}=require('./mouse-desktops.cjs'),L=require('./mouse/layout.js'),bank=new DesktopBank(null,{},'win32'),browser={project:'normal',tabs:new Map()},records=[];
 bank.select('desk-1');const shell={getVisible:()=>true},win={mouseShellView:shell,getContentBounds:()=>({x:10,y:20,width:1200,height:800}),contentView:{children:[]}};
 for(let i=1;i<=12;i++){
  const id='page-'+i,desk=i<=4?'desk-1':i<=8?'desk-2':'desk-3',bounds={x:(i-1)%2*600,y:Math.floor((i-1)%4/2)*370+60,width:594,height:364};
  const wc={id:100+i,dead:false,mainLoading:false,url:'http://127.0.0.1:2345/page/'+i+'/',isDestroyed(){return this.dead;},isLoadingMainFrame(){return this.mainLoading;},getURL(){return this.url;}},view={webContents:wc,getBounds:()=>({...bounds}),getVisible:()=>i<=4};
  const page={id,project:'normal',url:wc.url,navigationEpoch:3,loading:false,error:'',view,bounds,visible:i<=4};browser.tabs.set(id,page);bank.assign(id,desk);win.contentView.children.push(view);
  if(i<=8)records.push({id,index:i,desk,page});
 }
 win.contentView.children.unshift(shell);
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
   const request={at:f.now(),packet:f.latest()},row={...H.singleGridCase(direction),originRoom:'b',classicTabId:'normal'};H.assertSingleGridRequest(row,[request]);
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


// The exact e2/80 installed predicate refused the supported control branch.
// This literal is historical source, not a fabricated native receipt.
const originalTwoDirectionRequest="function assertSingleGridRequest(row,requests){\n assert.equal(requests.length,1,'Exactly one actual main-process return request owns this stream');const {packet}=requests[0];\n assert.ok(typeof packet.id==='string'&&packet.id);assert.equal(packet.source,'trusted-wheel');assert.equal(packet.surface,'page');assert.equal(packet.direction,row.direction);\n assert.equal(packet.from,row.originRoom);assert.equal(packet.to,row.originRoom);assert.equal(packet.returnToGrid,true);assert.equal(packet.classicTabId,row.classicTabId);assert.equal(packet.tabId,row.classicTabId);\n assert.equal(packet.gesture.direction,row.direction);assert.equal(packet.gesture.axis,'x');assert.ok(packet.gesture.count>=2&&packet.gesture.distance>=HORIZONTAL_THRESHOLD);\n return packet;\n}\n";
test('single-grid installed guards cover actual control up and down, tail ownership and the next grid gesture',async()=>{
 const H=installedSingleGrid(),{uiFixture,tick}=actualGestureFixtures(),L=require('./mouse/layout.js'),oldRequest=new Function('assert','HORIZONTAL_THRESHOLD','return ('+originalTwoDirectionRequest+');')(assert,112);
 assert.equal(require('node:crypto').createHash('sha256').update(originalTwoDirectionRequest).digest('hex'),'d20595f856100aa430cf76f24f94d23601b96d030826cb572bd917ebc8ac5c46');
 for(const inputDirection of ['up','down']){
  const spec=H.singleGridCase(inputDirection),f=await uiFixture({open:false,classicTabId:'normal',rooms:spec.direction==='left'?['b','c']:['a','b']});
  try{
   const saved={tree:L.preset(4),slots:{p1:'normal',p2:'second',p3:'third',p4:'fourth'},pinnedPanes:{},active:'p1',tabOrder:['normal','second','third','fourth'],focusPane:'',focusAI:false};Object.assign(f.model,structuredClone(saved));assert.equal(await f.ui.sync(),true);
   const dy=spec.direction==='left'?32:-32;f.windowInput({deltaY:dy});f.advance(40);f.windowInput({deltaY:dy});await tick();await tick();
   const request={at:f.now(),packet:f.latest()},row={...spec,originRoom:'b',classicTabId:'normal'};
   assert.equal(request.packet.surface,'control');assert.equal(request.packet.tabId,'');assert.equal(request.packet.gesture.axis,'y');H.assertSingleGridRequest(row,[request]);assert.throws(()=>oldRequest(row,[request]));
   assert.equal(f.returns(),1);assert.equal(f.ui.diagnostics().lastResult.returnedToGrid,true);assert.equal(f.ui.diagnostics().lastResult.completed,false);assert.equal(f.model.classicTabId,'');assert.equal(f.active(),'b');for(const key of Object.keys(saved))assert.deepEqual(f.model[key],saved[key]);
   for(let n=0;n<9;n++){f.advance(80);f.windowInput({deltaY:dy});await tick();assert.equal(f.active(),'b');assert.equal(f.calls(),0);}
   assert.equal(f.sent.filter(value=>value.channel==='mouse:desktop-swipe').length,1);
   for(const change of [p=>p.surface='page',p=>p.tabId='normal',p=>p.to=spec.direction==='left'?'c':'a',p=>p.from='other',p=>p.returnToGrid=false,p=>p.classicTabId='other',p=>p.direction=spec.direction==='left'?'right':'left',p=>p.gesture.axis='x',p=>p.gesture.distance=63,p=>p.gesture.count=0]){
    const bad=structuredClone(request);change(bad.packet);assert.throws(()=>H.assertSingleGridRequest(row,[bad]));
   }
   assert.throws(()=>H.assertSingleGridRequest({...row,inputDirection:'left'},[request]));assert.throws(()=>H.assertSingleGridRequest(row,[]));assert.throws(()=>H.assertSingleGridRequest(row,[request,request]));
   f.advance(281);f.windowInput({deltaY:dy});f.advance(40);f.windowInput({deltaY:dy});await tick();assert.equal(f.calls(),1,'A fresh control gesture in the restored grid must still reach its actual neighbor');f.finish();await tick();await tick();assert.equal(f.active(),spec.direction==='left'?'c':'a');
  }finally{f.dispose();}
 }
});

test('single-grid targets use the normal native stack after a real overlay closes',()=>{
 const H=installedSingleGrid(),f=singleGridNativeHost(),root=f.win.contentView;
 const shell=f.win.mouseShellView;assert.equal(root.children[0],shell);
 root.addChildView=(view,index)=>{const old=root.children.indexOf(view);if(old>=0)root.children.splice(old,1);root.children.splice(index??root.children.length,0,view);};
 const win=Object.assign(new EventEmitter(),f.win,{webContents:new EventEmitter(),isDestroyed:()=>false,getContentSize:()=>[1200,800],setBackgroundColor(){}});
 shell.setBackgroundColor=()=>{};
 const overlay=require('./mouse-settings-overlay.cjs').install({win,ipcMain:{handle(){},removeHandler(){}},trusted(){}});
 const snapshot=()=>H.singleGridNativeState(win,f.records,f.bank),row={surface:'page',classicTabId:'page-1'};
 const target={selector:'#gesture-pad',tabId:'page-1',webContentsId:101,contentBounds:win.getContentBounds(),viewOffset:snapshot().pages[0].actualBounds,point:{x:50,y:110}};
 H.assertSingleGridTarget(row,target,snapshot());
 overlay.set({open:true,anchor:{x:40,y:25}});assert.equal(snapshot().shellLast,true);
 assert.throws(()=>H.assertSingleGridTarget(row,target,snapshot()));
 overlay.set({open:false});assert.equal(snapshot().order[0],'shell');
 H.assertSingleGridTarget(row,target,snapshot());
 assert.throws(()=>H.assertSingleGridTarget(row,{...target,point:{x:640,y:110}},snapshot()));
 const altered=snapshot();altered.order.splice(1,1);assert.throws(()=>H.assertSingleGridTarget(row,target,altered));
 const covered=snapshot();covered.others[0].visible=true;assert.throws(()=>H.assertSingleGridTarget(row,target,covered));
 win.emit('closed');
});

test('single-grid control posts bind actual shell observation, fresh button hit geometry and native shell ownership',()=>{
 const H=installedSingleGrid(),f=singleGridNativeHost(),native=H.singleGridNativeState(f.win,f.records,f.bank),owner={webContentsId:5,timeOrigin:1000},point={x:40,y:25};
 const element={disabled:false,getBoundingClientRect:()=>({x:20,y:10,width:60,height:30}),contains:hit=>hit===element};
 const document={querySelector:selector=>selector==='#desktops-button'?element:null,elementFromPoint:()=>element},style={display:'block',visibility:'visible',opacity:'1'};
 // Execute the shipped renderer observation with an explicit controlled DOM.
 // OS delivery is not simulated or claimed by this portable control.
 const read=new Function('document','getComputedStyle','performance','Date','return ('+H.readSingleGridControl.toString()+');')(document,()=>style,{timeOrigin:1000},{now:()=>1500});
 const observation=read(point,5),row=H.singleGridCase('up'),target={selector:'#desktops-button',tabId:null,webContentsId:5,contentBounds:structuredClone(native.content),viewOffset:{x:0,y:0},zoom:1,clientPoint:point,point:{x:native.content.x+point.x,y:native.content.y+point.y}};
 H.assertSingleGridTarget(row,target,native,owner,observation);
 for(const change of [v=>v.webContentsId=6,v=>v.timeOrigin=999,v=>v.selector='#desks-close',v=>v.source='declared',v=>v.enabled=false,v=>v.visible=false,v=>v.hitOwned=false,v=>v.point.x++,v=>v.bounds.x=100]){
  const bad=structuredClone(observation);change(bad);assert.throws(()=>H.assertSingleGridTarget(row,target,native,owner,bad));
 }
 for(const change of [v=>v.tabId='page-1',v=>v.webContentsId=101,v=>v.selector='#gesture-pad',v=>v.viewOffset.x=1,v=>v.contentBounds.width--]){
  const bad=structuredClone(target);change(bad);assert.throws(()=>H.assertSingleGridTarget(row,bad,native,owner,observation));
 }
 for(const change of [n=>n.shellLast=true,n=>n.shellVisible=false,n=>n.order.push('shell'),n=>n.order.reverse(),n=>n.pages[0].actualBounds.y=0]){
  const covered=structuredClone(native);change(covered);assert.throws(()=>H.assertSingleGridTarget(row,target,covered,owner,observation));
 }
 element.disabled=true;assert.equal(read(point,5).enabled,false);element.disabled=false;style.visibility='hidden';assert.equal(read(point,5).visible,false);style.visibility='visible';document.elementFromPoint=()=>null;assert.equal(read(point,5).hitOwned,false);
});

function singleGridPartitionFixture(){
 // Only object membership/order are modeled here. Full User32/DOM/time/owner
 // receipt validation stays with the installed helper and independent reader.
 const facts={nativeInputs:[],singleViewReturns:{inputBegin:0,cases:[]}},post=(action='wheel')=>{const row={action,observedOrdinal:facts.nativeInputs.length};facts.nativeInputs.push(row);return row;};
 for(const inputDirection of ['left','right','up','down']){
  const row={inputDirection,calibration:{inputIndex:facts.nativeInputs.length},posts:[]};post();
  for(let n=0;n<10;n++){row.posts.push({index:facts.nativeInputs.length});post();}
  facts.singleViewReturns.cases.push(row);
 }
 facts.singleViewReturns.inputEnd=facts.nativeInputs.length;facts.pageGesture={inputBegin:facts.nativeInputs.length,calibrationInput:post(),small:post(),cadence:Array.from({length:20},()=>post())};
 facts.buttonGesture={calibrationInput:post(),input:post()};
 facts.nora={click:post('click'),close:post('click')};facts.noraWheel={open:post('click'),calibrationInput:post(),input:post(),close:post('click')};
 facts.lock={inputIndex:facts.nativeInputs.length,input:post()};facts.privacy={inputIndex:facts.nativeInputs.length,open:post('click')};return facts;
}
test('single-grid installed input partition starts at zero, binds the old calibration and consumes every original suffix input',()=>{
 const H=installedSingleGrid(),facts=singleGridPartitionFixture(),partition=H.assertSingleGridInputPartition(facts);
 assert.equal(partition.complete,true);assert.deepEqual(partition.rows.map(row=>row.index),Array.from({length:facts.nativeInputs.length},(_,i)=>i));assert.equal(partition.rows[partition.legacyBegin].label,'page:calibration');
 for(const change of [
  f=>f.nativeInputs.push({action:'click'}),
  f=>f.nativeInputs.splice(f.singleViewReturns.inputEnd,0,{action:'click'}),
  f=>f.singleViewReturns.cases[0].calibration.inputIndex=1,
  f=>f.singleViewReturns.cases[1].posts[3].index++,
  f=>f.pageGesture.inputBegin++,
  f=>f.pageGesture.calibrationInput=f.pageGesture.small,
  f=>f.pageGesture.cadence.splice(5,1),
  f=>f.buttonGesture.input=f.buttonGesture.calibrationInput,
  f=>f.nora.click=f.nora.close,
  f=>f.lock.input=f.privacy.open,
  f=>f.singleViewReturns.cases.reverse()
 ]){
  const bad=singleGridPartitionFixture();change(bad);assert.throws(()=>H.assertSingleGridInputPartition(bad));assert.equal(bad.inputPartition.complete,false,'The refused observed partition remains in facts');
 }
 const gap=singleGridPartitionFixture(),position=gap.singleViewReturns.cases[1].calibration.inputIndex;gap.nativeInputs.splice(position,0,{action:'click'});
 for(const row of gap.singleViewReturns.cases){if(row.calibration.inputIndex>=position)row.calibration.inputIndex++;for(const p of row.posts)if(p.index>=position)p.index++;}
 gap.singleViewReturns.inputEnd++;gap.pageGesture.inputBegin++;
 assert.throws(()=>H.assertSingleGridInputPartition(gap),/contiguous scenario partition/,'Even consistently shifted per-case indices cannot hide an extra owned click between cases');
});

function retainedNoraHarness(){
 const source=require('node:fs').readFileSync(require.resolve('./mouse-665-windows-retained-631-stress-smoke.cjs'),'utf8');
 const context=vm.createContext({module:{exports:{}},require:name=>name==='./mouse-631-smoke-helpers.cjs'?{}:require(name)});
 vm.runInContext(source,context);return{source,context,F:context.module.exports.noraCaptureFixtures};
}
function retainedNoraNativeHarness(){
 const harness=retainedNoraHarness(),source=require('node:fs').readFileSync(require.resolve('./mouse-631-smoke-helpers.cjs'),'utf8'),start=source.indexOf(' function nativeState(record){'),end=source.indexOf('\n async function parkPointerForShellCapture',start);
 assert.ok(start>=0&&end>start);
 vm.runInContext(`const clone=value=>value===undefined?undefined:JSON.parse(JSON.stringify(value));let bank,win;${source.slice(start,end)}
 function makeNativeFixture(){
  bank={members:{}};win={contentView:{children:[]}};
  const records=Array.from({length:50},(_,index)=>{
   const id='owned-'+index,placed=index<20,bounds=placed?{x:8,y:40,width:400,height:300}:{x:0,y:0,width:1000,height:800};
   const page={id,visible:index<4,nativeVisible:index<4,nativeBounds:{...bounds}};
   if(placed)Object.assign(page,{bounds:{...bounds},layoutSignature:'placed',captureGeometry:{clip:{...bounds}}});
   page.view={webContents:{id:100+index},getBounds:()=>({...page.nativeBounds}),getVisible:()=>page.nativeVisible};
   bank.members[id]='desk-'+(placed?Math.floor(index/4):Math.floor((index-20)/6));win.contentView.children.push(page.view);
   return{id,index,page};
  });
  return{records,fixture:{bank,win,nativeState},extras:new Set(records.slice(20).map(record=>record.id))};
 }
 globalThis.makeNativeFixture=makeNativeFixture;`,harness.context);return harness;
}
test('retained631 Nora records all50 original native Views including attached hidden pages with no model bounds',()=>{
 const {context}=retainedNoraNativeHarness();vm.runInContext(`{
  const f=makeNativeFixture();
  assert.throws(()=>f.records.map(f.fixture.nativeState),/recorded page geometry/,'Original Source9 failure reproduced with the actual shared helper');
  const rows=f.records.map(record=>noraNativeState(f.fixture,record,f.extras));
  assert.equal(rows.length,50);assert.equal(new Set(rows.map(row=>row.webContentsId)).size,50);
  assert.deepEqual(rows.slice(0,20),f.records.slice(0,20).map(f.fixture.nativeState));
  for(const row of rows){assertNoraNativeGeometry(row,50);assert.equal(row.attached,true);}
  for(const row of rows.slice(20)){assert.equal(row.bounds,null);assert.equal(row.neverPlaced,true);assert.equal(row.visible,false);assert.equal(row.cachedVisible,false);assert.deepEqual(row.actualBounds,{x:0,y:0,width:1000,height:800});}
  assert.ok(f.records.slice(20).every(record=>record.page.bounds===undefined),'The recorder never invents model geometry');
 }`,context);
});
test('retained631 Nora refuses visible or previously placed pages masquerading as unplaced and preserves strict model checks',()=>{
 const {context}=retainedNoraNativeHarness();vm.runInContext(`{
  for(const mutate of [f=>f.records[20].page.visible=true,f=>f.records[20].page.nativeVisible=true,
   f=>f.records[20].page.layoutSignature='previously-placed',f=>f.records[20].page.captureGeometry={},
   f=>f.records[20].page.clipView={},f=>f.records[20].page.bounds={x:1,y:0,width:1000,height:800},
   f=>f.extras.delete(f.records[20].id),f=>delete f.records[0].page.bounds,
   f=>f.records[20].page.nativeBounds.width=0]){
   const f=makeNativeFixture();mutate(f);assert.throws(()=>f.records.map(record=>noraNativeState(f.fixture,record,f.extras)));
  }
  const f=makeNativeFixture(),row=noraNativeState(f.fixture,f.records[20],f.extras);
  for(const mutate of [r=>r.visible=true,r=>r.cachedVisible=true,r=>r.index=0,r=>r.actualBounds.x++,r=>r.bounds={...r.actualBounds},r=>delete r.neverPlaced]){
   const bad=clone(row);mutate(bad);assert.throws(()=>assertNoraNativeGeometry(bad,50));
  }
  assert.throws(()=>assertNoraNativeGeometry(row,20));
 }`,context);
});
test('retained631 Nora records the actual capture invocation without changing arguments, receiver or return',()=>{
 const {source,context,F}=retainedNoraHarness(),counts={capturePage:0},native={tabId:'owned',index:0,desk:'desk-1',webContentsId:7,visible:true,parentVisible:true,cachedVisible:true,attached:true};
 let ticks=0,reads=0,received;const clock=()=>({wallAt:10000+ticks,performanceBefore:ticks,performanceAfter:ticks++,timeOrigin:10000}),ledger=F.createNoraCaptureLedger(()=>counts.capturePage,clock),pending=new Map([['owned',Promise.resolve()]]),result=Promise.resolve('original native image');
 const wc=new EventEmitter(),options={stayHidden:true,stayAwake:false};wc.id=7;wc.capturePage=function(...args){received={receiver:this,args};return result;};
 const record={id:'owned',index:0,page:{view:{webContents:wc,getVisible:()=>true,setVisible(){},setBounds(){}}}};
 Object.assign(context,{counts,noraCaptures:ledger,restorers:[],facts:{renderFailures:[]},currentStage:'20',switchTimings:{call:(_name,original,receiver,args)=>original.apply(receiver,args)},fixture:{nativeState:()=>{reads++;return native;},bank:{active:'desk-1'},browser:{mouseDesktops:{previews:{pending}}}},wrap:(object,name,wrapper)=>{object[name]=wrapper(object[name]);}});
 const start=source.indexOf(' function instrument(record){'),end=source.indexOf('\n async function readAll',start);assert.ok(start>=0&&end>start);vm.runInContext(source.slice(start,end)+';globalThis.instrument=instrument;',context);context.instrument(record);
 assert.equal(wc.capturePage(undefined,options),result);assert.equal(counts.capturePage,1);assert.equal(reads,0);assert.equal(ticks,0,'Inactive observation reads no additional clocks or native geometry');
 const proof=ledger.begin({stage:20,pid:55,shellWebContentsId:2});assert.equal(wc.capturePage(undefined,options),result);ledger.end();
 assert.equal(received.receiver,wc);assert.equal(received.args[0],undefined);assert.equal(received.args[1],options);assert.equal(counts.capturePage,2);assert.equal(reads,1);assert.equal(proof.countBefore,1);assert.equal(proof.countAfter,2);assert.equal(proof.closed,true);assert.equal(proof.records.length,1);
 const observed=JSON.parse(JSON.stringify(proof.records[0]));assert.deepEqual(observed.native,native);assert.equal(observed.previewPending,true);assert.deepEqual(observed.capture,{argumentCount:2,rectangleUndefined:true,optionKeys:['stayAwake','stayHidden'],stayHidden:true,stayAwake:false});
 wc.capturePage(undefined,options);assert.equal(proof.records.length,1);assert.equal(reads,1,'Closed evidence cannot absorb later calls');
});
test('retained631 Nora keeps its capture ledger bounded and exposes every dropped invocation',()=>{
 const {F}=retainedNoraHarness();let count=0;const ledger=F.createNoraCaptureLedger(()=>count,()=>({wallAt:1,performanceBefore:0,performanceAfter:0,timeOrigin:1})),proof=ledger.begin({stage:20});
 for(let n=0;n<65;n++){count++;ledger.record(()=>({native:{tabId:'owned'}}));}ledger.end();assert.equal(proof.records.length,64);assert.equal(proof.dropped,1);assert.equal(proof.countAfter-proof.countBefore,65);
});
test('retained631 Nora records bounded immutable actual IPC contexts without accepting a substituted work reference',()=>{
 const {F}=retainedNoraHarness();let tick=0;const ledger=F.createNoraCaptureLedger(()=>0,()=>({wallAt:10000+tick,performanceBefore:tick,performanceAfter:tick++,timeOrigin:10000})),frame={processId:17,routingId:8},sender={id:2,mainFrame:frame},event={sender,senderFrame:frame};
 assert.equal(ledger.request(event,{}),null);assert.equal(tick,0);const proof=ledger.begin({stage:20,pid:55,shellWebContentsId:2}),marker=retainedNoraPhaseFixture().nora.captureLedger.requests[0].renderer,receipt=ledger.request(event,marker);
 assert.equal(receipt.senderWebContentsId,2);assert.equal(receipt.senderMainFrame,true);assert.equal(receipt.pid,55);assert.equal(receipt.frame.processId,17);assert.equal(receipt.frame.routingId,8);assert.equal(Object.isFrozen(receipt.renderer.complete.clock),true);
 marker.complete.generation=99;frame.routingId=9;assert.equal(receipt.renderer.complete.generation,3);assert.equal(receipt.frame.routingId,8);assert.equal(ledger.reference(receipt),1);assert.equal(ledger.reference(structuredClone(receipt)),null);
 for(let n=1;n<64;n++)ledger.request(event,null);assert.equal(ledger.request(event,null),null);assert.equal(proof.requests.length,64);assert.equal(proof.droppedRequests,1);ledger.end();
 ledger.begin({stage:50,pid:55,shellWebContentsId:2});ledger.request(event,null);assert.equal(ledger.reference(receipt),null,'An old work cannot borrow a later ledger request with the same sequence');ledger.end();
});
test('retained631 Nora brackets the existing renderer read with actual main observations',async()=>{
 const {F}=retainedNoraHarness(),events=[],value={phase:'closed'};let finish;
 const pending=new Promise(resolve=>{finish=resolve;}),clock=()=>{events.push('clock');return{wallAt:10000+events.length,performanceBefore:events.length,performanceAfter:events.length,timeOrigin:10000};};
 const observed=F.observeNoraRenderer(()=>{events.push('read');return pending;},clock);
 assert.deepEqual(events,['clock','read']);finish(value);const result=await observed;
 assert.equal(result.value,value);assert.deepEqual(events,['clock','read','clock']);assert.ok(result.observation.start.performanceAfter<result.observation.end.performanceBefore);
});
function retainedNoraPhaseFixture(){
 const clock=(wall,origin)=>({wallAt:wall,performanceBefore:wall-origin,performanceAfter:wall-origin+.1,timeOrigin:origin}),facts={pid:55,shellWebContentsId:2,shellFrame:{processId:17,routingId:8}};
 const bounds={x:0,y:40,width:400,height:300},owner={tabId:'owned',index:0,desk:'desk-1',webContentsId:7,bounds,viewBounds:{...bounds},parentBounds:null,actualBounds:{...bounds},visible:true,parentVisible:true,cachedVisible:true,attached:true};
 const stage={ownedPageCount:20,startedAt:0,elapsedMs:1200,beforePages:[{id:'owned',index:0,desk:'desk-1',webContentsId:7}],countsBefore:{capturePage:7},counts:{capturePage:1}};
 const request={event:'request',to:1,generation:3,performanceNow:2102,clock:clock(10102,8000)},complete={event:'complete',to:1,generation:3,performanceNow:2400,clock:clock(10400,8000)};
 const motion={enabled:true,phase:'open',generation:3,goal:1,request,complete,clock:clock(10405,8000)},nora={captureCalls:1,nativeBefore:[owner],beforeMotion:{enabled:true,generation:2,goal:0,clock:clock(10100,8000)},opened:{ui:{motionEvidence:motion}},remained:{ui:{motionEvidence:structuredClone(motion)}},captureLedger:{schema:1,source:'actual guest WebContents.capturePage',limit:64,closed:true,dropped:0,pid:55,shellWebContentsId:2,stage:20,countBefore:7,countAfter:8,start:clock(10101,10000),end:clock(11061,10000),records:[{sequence:1,clock:clock(10410,10000),native:structuredClone(owner),activeDesk:'desk-1',previewPending:true,capture:{argumentCount:2,rectangleUndefined:true,optionKeys:['stayAwake','stayHidden'],stayHidden:true,stayAwake:false}}]}};
 nora.beforeObservation={start:clock(10098,10000),end:clock(10100,10000)};
 nora.opened.observation={start:clock(10403,10000),end:clock(10406,10000)};
 nora.remained.observation={start:clock(11059,10000),end:clock(11060,10000)};
 nora.captureLedger.droppedRequests=0;nora.captureLedger.requests=[{schema:1,source:'actual mouse:desktops previews IPC',sequence:1,pid:55,senderWebContentsId:2,senderMainFrame:true,frame:structuredClone(facts.shellFrame),received:clock(10404,10000),renderer:{schema:1,enabled:true,current:{generation:3,goal:1,phase:'open',performanceNow:2401,clock:clock(10401,8000)},request:structuredClone(request),complete:structuredClone(complete)}}];
 nora.captureLedger.records[0].previewObservation={requestSequence:1,tabId:owner.tabId,webContentsId:owner.webContentsId};
 nora.remained.ui.motionEvidence.clock=clock(11060,8000);return{facts,stage,nora};
}
test('retained631 Nora rejects an early capture and preserves settled owned thumbnail acceptance',()=>{
 const {context}=retainedNoraHarness(),value=retainedNoraPhaseFixture(),check=value=>vm.runInContext('assertNoraCapturePhase(...Object.values('+JSON.stringify({nora:value.nora,stage:value.stage,facts:value.facts})+'))',context);assert.doesNotThrow(()=>check(value));
 for(const mutate of [v=>v.nora.captureLedger.records[0].clock.wallAt=10399,v=>v.nora.captureLedger.records[0].native.webContentsId=8,v=>v.nora.captureLedger.records[0].capture.stayAwake=true,v=>v.nora.captureLedger.records[0].previewPending=false,v=>v.nora.captureLedger.countAfter=9,v=>v.nora.captureLedger.dropped=1,v=>v.nora.beforeMotion.generation=3,v=>v.stage.beforePages[0].webContentsId=8]){const bad=structuredClone(value);mutate(bad);assert.throws(()=>check(bad));}
});
test('retained631 Nora uses causal read brackets despite the observed renderer wall offset and refuses reversed main boundaries',()=>{
 const {context}=retainedNoraHarness(),value=retainedNoraPhaseFixture(),check=value=>vm.runInContext('assertNoraCapturePhase(...Object.values('+JSON.stringify({nora:value.nora,stage:value.stage,facts:value.facts})+'))',context);
 const marker=value.nora.captureLedger.requests[0].renderer,renderer=[value.nora.beforeMotion,value.nora.opened.ui.motionEvidence,value.nora.remained.ui.motionEvidence,{clock:marker.current.clock,request:marker.request,complete:marker.complete}];
 for(const row of renderer){row.clock.wallAt+=50;for(const event of ['request','complete'])if(row[event])row[event].clock.wallAt+=50;}
 assert.ok(value.nora.beforeMotion.clock.wallAt>value.nora.captureLedger.start.wallAt+2);assert.ok(value.nora.remained.ui.motionEvidence.clock.wallAt>value.nora.captureLedger.end.wallAt+2);assert.doesNotThrow(()=>check(value));
 assert.ok(value.nora.captureLedger.records[0].clock.wallAt<marker.complete.clock.wallAt,'Independent wall epochs do not decide the causal phase');
 for(const mutate of [
  v=>delete v.nora.beforeObservation,v=>delete v.nora.opened.observation,v=>delete v.nora.remained.observation,
  v=>{[v.nora.beforeObservation.start,v.nora.beforeObservation.end]=[v.nora.beforeObservation.end,v.nora.beforeObservation.start];},
  v=>v.nora.beforeObservation.end=structuredClone(v.nora.opened.observation.start),
  v=>v.nora.opened.observation.start=structuredClone(v.nora.beforeObservation.start),
  v=>v.nora.remained.observation.start=structuredClone(v.nora.opened.observation.start),
  v=>v.nora.captureLedger.end=structuredClone(v.nora.remained.observation.start),
  v=>v.nora.opened.observation.end.timeOrigin++,
  v=>v.nora.beforeMotion.generation=3,
  v=>v.nora.captureLedger.records[0].clock=structuredClone(v.nora.captureLedger.start)
 ]){const bad=structuredClone(value);mutate(bad);assert.throws(()=>check(bad));}
});
test('retained631 Nora binds native capture to its original received preview IPC and exact renderer completion',()=>{
 const {context}=retainedNoraHarness(),value=retainedNoraPhaseFixture(),check=value=>vm.runInContext('assertNoraCapturePhase(...Object.values('+JSON.stringify({nora:value.nora,stage:value.stage,facts:value.facts})+'))',context);assert.doesNotThrow(()=>check(value));
 for(const mutate of [
  v=>delete v.nora.captureLedger.requests,v=>v.nora.captureLedger.requests=[],v=>v.nora.captureLedger.droppedRequests=1,
  v=>v.nora.captureLedger.records[0].previewObservation=null,v=>v.nora.captureLedger.records[0].previewObservation.requestSequence=2,
  v=>v.nora.captureLedger.records[0].previewObservation.webContentsId=8,
  v=>v.nora.captureLedger.requests[0].pid=56,v=>v.nora.captureLedger.requests[0].senderWebContentsId=3,
  v=>v.nora.captureLedger.requests[0].senderMainFrame=false,v=>v.nora.captureLedger.requests[0].frame.routingId++,
  v=>v.nora.captureLedger.requests[0].renderer.current.phase='opening',v=>v.nora.captureLedger.requests[0].renderer.current.generation=2,
  v=>v.nora.captureLedger.requests[0].renderer.request.generation=2,
  v=>v.nora.captureLedger.requests[0].renderer.complete.clock.timeOrigin++,
  v=>{const sent=v.nora.captureLedger.requests[0].renderer.current;sent.clock={wallAt:10399,performanceBefore:2399,performanceAfter:2399.1,timeOrigin:8000};sent.performanceNow=2399;},
  v=>v.nora.captureLedger.requests[0].received={wallAt:10411,performanceBefore:411,performanceAfter:411.1,timeOrigin:10000}
 ]){const bad=structuredClone(value);mutate(bad);assert.throws(()=>check(bad));}
});
test('retained631 Nora phase proof flows through the actual637 consumer while baseline56 and switch budgets stay strict',()=>{
 const fs=require('node:fs'),{context}=retainedNoraHarness(),phase=context.module.exports,performanceSource=fs.readFileSync(require.resolve('./mouse-665-windows-retained-637-performance-smoke.cjs'),'utf8');
 context.process={platform:'win32'};context.performanceModule={exports:{}};context.require=name=>name==='./mouse-665-windows-retained-631-stress-smoke.cjs'?phase:require(name);vm.runInContext('(function(require,module){'+performanceSource+'\n})(require,performanceModule)',context);
 // Reuse the existing controlled 20/50-page comparison inputs; their test
 // callbacks do not execute here. Replace only the candidate Nora proof.
 const fixtureContext=vm.createContext({structuredClone,require:name=>name==='node:test'?()=>{}:require(name)});vm.runInContext(fs.readFileSync(require.resolve('./mouse-637-performance-smoke.test.cjs'),'utf8')+';globalThis.makeReport=report;',fixtureContext);
 const baseline=JSON.parse(JSON.stringify(fixtureContext.makeReport(false,'win32'))),candidate=JSON.parse(JSON.stringify(fixtureContext.makeReport(true,'win32')));baseline.version='6.0.56';Object.assign(candidate,{version:'6.0.65',pid:55,shellWebContentsId:2,shellFrame:{processId:17,routingId:8}});
 for(const [index,stage]of candidate.stages.entries()){
  const f=retainedNoraPhaseFixture(),native=stage.beforePages.map(page=>{const unplaced=stage.ownedPageCount===50&&page.index>=20,bounds=unplaced?{x:0,y:0,width:1000,height:800}:{x:0,y:40,width:400,height:300};return{tabId:page.id,index:page.index,desk:page.desk,webContentsId:page.webContentsId,bounds:unplaced?null:{...bounds},viewBounds:{...bounds},parentBounds:null,actualBounds:{...bounds},...(unplaced?{neverPlaced:true}:{}),visible:page.index<4,parentVisible:true,cachedVisible:page.index<4,attached:true};}),nora=f.nora;
  Object.assign(stage,{startedAt:0,elapsedMs:1200,countsBefore:{capturePage:index},counts:{capturePage:1},nora});Object.assign(nora,{nativeBefore:native,restored:structuredClone(native),presentation:'live-overlay',before:[1,1,1,1,1],after:[2,2,2,2,2],surfaceCalls:[]});
  for(const [name,at]of [['opened',405],['remained',1060]])Object.assign(nora[name],{at,native:structuredClone(native),shellLast:true,held:false,ui:{...nora[name].ui,open:true,motion:'open',presentation:'live-overlay',usesLivePages:true,holdsNative:false,snapshotCount:0}});
  Object.assign(nora.captureLedger,{stage:stage.ownedPageCount,countBefore:index,countAfter:index+1});Object.assign(nora.captureLedger.records[0],{native:structuredClone(native[0]),activeDesk:native[0].desk});
  Object.assign(nora.captureLedger.records[0].previewObservation,{tabId:native[0].tabId,webContentsId:native[0].webContentsId});
 }
 const input={baseline,candidate,platform:'win32',arch:'x64'},check=value=>vm.runInContext('performanceModule.exports.compareReports('+JSON.stringify(value)+')',context);assert.equal(check(input).length,2);
 for(const mutate of [v=>v.baseline.stages[0].nora.held=false,v=>delete v.candidate.stages[0].nora.captureLedger,v=>v.candidate.stages[0].nora.captureLedger.records[0].clock.wallAt=10399,v=>v.candidate.stages[0].nora.nativeBefore[0].webContentsId=999,v=>v.candidate.stages[0].nora.remained.held=true,v=>v.candidate.stages[0].nora.restored=[],v=>v.candidate.stages[0].switches[0].counts.capturePage=1,v=>v.candidate.stages[1].switches[0].elapsedMs=601,
  v=>v.candidate.stages[1].nora.opened.native[20].visible=true,
  v=>v.candidate.stages[1].nora.remained.native[20].actualBounds.width++,
  v=>v.candidate.stages[1].nora.restored[20].attached=false,
  v=>{const n=v.candidate.stages[1].nora;n.nativeBefore[20].visible=true;n.opened.native[20].visible=true;n.remained.native[20].visible=true;n.restored[20].visible=true;},
  v=>{const n=v.candidate.stages[1].nora;n.captureLedger.records[0].native=structuredClone(n.nativeBefore[20]);}
 ]){const bad=structuredClone(input);mutate(bad);assert.throws(()=>check(bad));}
});

test('shared Windows fixtures retain the first-run avatar receipt before removing the private profile',async()=>{
 const path=require('node:path'),base=path.resolve('profile'),output=path.resolve('proof'),configFile=path.resolve('shared.json');
 const src=require('node:fs').readFileSync(require.resolve('./mouse-665-windows-owner-avatar.cjs'),'utf8');
 const source={sha:'a'.repeat(40),runId:'23',attempt:'1'},execution={sha:'b'.repeat(40),runId:'65',attempt:'2'};
 const config={schema:1,fixtureOnly:true,profile:base,version:'6.0.65',output,source,execution};
 async function run(change={},shared=true,owner=false){
  const env={GITHUB_SHA:execution.sha,GITHUB_RUN_ID:execution.runId,GITHUB_RUN_ATTEMPT:execution.attempt};
  if(shared)env.MOUSE_664_WINDOWS_CONFIG=configFile;
  if(owner)env.MOUSE_665_OWNER_CONFIG=configFile;
  const writes=new Map();let pending=true;
  const normal=new Function('process','path','assert','require','FLAGS','check','summary','readPrivateJSON','writePrivateJSON','harness','console',
   src.slice(src.indexOf('async function normal('),src.indexOf('module.exports='))+'\nreturn normal;')(
   {pid:44,argv:[],env},path,assert,()=>({enabled:()=>true}),[],()=>{},value=>value,
   async key=>key===configFile?{...config,...change}:{selection:'unchanged'},
   async(key,record)=>writes.set(key,structuredClone(record)),
   async({report})=>({pickerReady:async()=>{},click:async selector=>{pending=false;report.nativeInputs.push({selector});},
    js:async()=>true,until:async fn=>assert.equal(await fn(),true)}),{log(){}});
  assert.equal(await normal({app:{getVersion:()=>config.version},profileContext:{base,marker:'marker'},
   profileService:{state:async()=>({avatarChoicePending:pending}),flush:async()=>{}}}),true);
  return writes;
 }
 const name='mouse-660-avatar-prompt-44.json',both=await run(),stored=both.get(path.join(output,name));
 assert.equal(both.size,2);assert.deepEqual(stored,both.get(path.join(base,name)));assert.equal(stored.passed,true);
 assert.deepEqual(stored.source,source);assert.deepEqual(stored.execution,execution);
 assert.equal(stored.nativeInputs.length,1);assert.equal(stored.before.avatarChoicePending,true);assert.equal(stored.after.avatarChoicePending,false);
 for(const value of [{profile:output},{version:'6.0.64'},{fixtureOnly:false},{execution:source},{output:'relative'},{source:{...source,sha:'bad'}}])await assert.rejects(run(value));
 await assert.rejects(run({},true,true));
 for(const owner of [false,true])assert.deepEqual([...(await run({},false,owner)).keys()],[path.join(base,name)]);
});
