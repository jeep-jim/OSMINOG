'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm'),{EventEmitter}=require('node:events');
const {MouseUpdates,WINDOWS_CHANNEL,channelCandidate,selectRelease,releaseTarget}=require('./mouse-update.cjs');
const {WindowsInstaller,windowsPackage,acknowledgeWindows,ordinaryWindowsDirectory,WINDOWS_HELPER,startWindowsHelper}=require('./mouse-install-update.cjs');
const target={platform:'win32',arch:'x64'};
const manifest=(patch={})=>({schema:1,...target,version:'6.0.30',url:'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-windows-v6.0.30-x64/Mouse-Browser-6.0.30-Windows-x64.exe',size:100,digest:'sha256:'+'a'.repeat(64),...patch});
function load(name,stubs={}){const mod={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,name),'utf8'),{module:mod,exports:mod.exports,require:id=>Object.hasOwn(stubs,id)?stubs[id]:require(id),process,Buffer,URL,Date,AbortSignal,setTimeout,clearTimeout,console},{filename:name});return mod.exports;}

test('Windows update discovery uses its dedicated channel and cannot select any Mac or Trader package',async()=>{
 const calls=[],u=new MouseUpdates({target,app:{getVersion:()=> '6.0.29'},fetcher:async url=>{calls.push(url);return{ok:true,json:async()=>manifest()};}});
 assert.equal((await u.run('check')).phase,'available');assert.deepEqual(calls,[WINDOWS_CHANNEL]);assert.equal(u.candidate.name,'Mouse-Browser-6.0.30-Windows-x64.exe');
 const c=manifest(),release={tag_name:'mouse-windows-v6.0.30-x64',assets:[{name:u.candidate.name,state:'uploaded',size:c.size,digest:c.digest,browser_download_url:c.url}]};
 assert.equal(selectRelease([release],'6.0.29',target).version,'6.0.30');assert.equal(selectRelease([release],'6.0.29'),null);
 assert.equal(selectRelease([{...release,tag_name:'windows-v6.0.30'},{...release,tag_name:'quadro-macos-v6.0.30-arm64'}],'6.0.29',target),null);
 assert.equal(selectRelease([{...release,draft:true}],'6.0.29',target),null);
});
test('Windows metadata rejects cross-platform, hashless, foreign, oversized and downgraded packages',()=>{
 for(const patch of [{platform:'darwin'},{arch:'arm64'},{size:536870913},{size:0},{size:1.2},{digest:'sha256:bad'},{url:'https://evil.example/Mouse.exe'}])assert.throws(()=>channelCandidate(manifest(patch),'6.0.29',target));
 assert.equal(channelCandidate(manifest(),'6.0.30',target),null);assert.equal(channelCandidate(manifest(),'6.0.31',target),null);assert.throws(()=>releaseTarget({platform:'win32',arch:'arm64'}));
 const c=channelCandidate(manifest(),'6.0.29',target);assert.equal(windowsPackage(c),c);assert.throws(()=>windowsPackage({...c,name:'Mouse-Browser-6.0.30-mac-arm64.dmg'}));assert.throws(()=>windowsPackage({...c,url:c.url.replace('OSMINOG-Releases','other')}));
});
test('Windows API fallback preserves platform filtering and network failures remain errors',async()=>{
 const u=new MouseUpdates({target,app:{getVersion:()=> '6.0.29'},fetcher:async()=>({ok:false,status:503})});await assert.rejects(()=>u.run('check'),/503/);assert.equal(u.state.phase,'error');
});

async function installerFixture(){
 const temporary=await fsp.mkdtemp(path.join(os.tmpdir(),'mouse-windows-test-')),root=process.platform==='win32'?temporary:await fsp.realpath(temporary),dir=path.join(root,'Mouse — spaces'),profile=path.join(root,'profile'),temp=path.join(root,'temp');await Promise.all([fsp.mkdir(dir),fsp.mkdir(profile),fsp.mkdir(temp)]);
 const executable=path.join(dir,'Mouse Browser.exe');await fsp.writeFile(executable,'MZ installed');await fsp.writeFile(path.join(dir,'Uninstall Mouse Browser.exe'),'MZ uninstaller');
 const bytes=Buffer.from('MZ synthetic installer; never executed'),file=path.join(root,'Mouse-Browser-6.0.30-Windows-x64.exe');await fsp.writeFile(file,bytes);
 const candidate=channelCandidate(manifest({size:bytes.length,digest:'sha256:'+crypto.createHash('sha256').update(bytes).digest('hex')}),'6.0.29',target),app={isPackaged:true,getVersion:()=> '6.0.30',getPath:name=>name==='temp'?temp:profile};
 return{root,dir,profile,temp,executable,file,candidate,app,arch:'x64',cleanup:()=>fsp.rm(root,{recursive:true,force:true})};
}
function helperRuntime(onLaunch=()=>{},initialExit=null){
 const handle={},state={exitCode:initialExit,released:0,stopped:0,args:null};
 const native={
  launchUpdateHelper(...args){state.args=args;onLaunch(...args);return{pid:12345,handle};},
  updateHelperStatus(value){assert.equal(value,handle);return{running:state.exitCode===null,exitCode:state.exitCode};},
  stopUpdateHelper(value){assert.equal(value,handle);state.stopped++;state.exitCode=1;return true;},
  releaseUpdateHelper(value){assert.equal(value,handle);state.released++;},
 };
 return{native,state};
}
test('Windows installer validates real package bytes and installed identity before preparing any replacement',async()=>{
 const f=await installerFixture();try{
  const installer=new WindowsInstaller({...f,platform:'win32',quit:async()=>{throw Error('must not quit during preparation');}}),plan=await installer.prepare(f.file,f.candidate);
  assert.equal(plan.target,f.dir);assert.equal(plan.executable,f.executable);assert.equal(plan.hash,f.candidate.hash);assert.equal(JSON.parse(await fsp.readFile(path.join(plan.stage,'plan.json'),'utf8')).file,f.file);
  await fsp.appendFile(f.file,'changed');await assert.rejects(()=>installer.prepare(f.file,f.candidate),/изменился/);
  await assert.rejects(()=>new WindowsInstaller({...f,platform:'darwin'}).prepare(f.file,f.candidate),/Windows/);
 }finally{await f.cleanup();}
});
test('Windows install path accepts an ordinary directory but rejects a junction or symlink in any ancestor',async()=>{
 const f=await installerFixture();try{
  await ordinaryWindowsDirectory(f.dir);
  const alias=path.join(f.root,'alias');await fsp.symlink(f.dir,alias,process.platform==='win32'?'junction':'dir');
  await assert.rejects(()=>ordinaryWindowsDirectory(alias),/символическую/);
  await fsp.mkdir(path.join(f.dir,'child'));await assert.rejects(()=>ordinaryWindowsDirectory(path.join(alias,'child')),/символическую/);
 }finally{await f.cleanup();}
});
test('failed browser save cancels the held Windows helper and never acknowledges a new version',async()=>{
 const f=await installerFixture();try{
  let installer;const runtime=helperRuntime(()=>fs.writeFileSync(installer.plan.ready,'ready'));
  installer=new WindowsInstaller({...f,platform:'win32',quit:async()=>{throw Error('save failed');},nativeHelper:runtime.native});
  await installer.prepare(f.file,f.candidate);await assert.rejects(()=>installer.install(),/save failed/);
  assert.equal(await fsp.readFile(installer.plan.cancel,'utf8'),'cancel');const [encoded,entries,cwd,out,err]=runtime.state.args;
  assert.equal(Buffer.from(encoded,'base64').toString('utf16le'),WINDOWS_HELPER);assert.ok(!WINDOWS_HELPER.includes(f.dir),'Unicode/space install path is data, never interpolated script source');
  assert.ok(entries.includes('MOUSE_INSTALL_PLAN='+path.join(installer.plan.stage,'plan.json')));assert.equal(cwd,installer.plan.stage);assert.ok(Number.isInteger(out)&&Number.isInteger(err));
  assert.equal(runtime.state.stopped,1);assert.equal(runtime.state.released,1);assert.equal(installer.child.exitCode,1);assert.equal(installer.child.killed,true);
  assert.equal(await fsp.readFile(installer.plan.helperOut,'utf8'),'');assert.equal(await fsp.readFile(installer.plan.helperErr,'utf8'),'');
 }finally{await f.cleanup();}
});
test('a Windows helper exiting zero before readiness fails immediately and preserves its diagnostic',{timeout:3000},async()=>{
 const f=await installerFixture();try{
  let quit=false,installer;const runtime=helperRuntime(()=>fs.writeFileSync(installer.plan.result,'Helper diagnostic before readiness'),0);
  installer=new WindowsInstaller({...f,platform:'win32',quit:async()=>{quit=true;},nativeHelper:runtime.native});
  await installer.prepare(f.file,f.candidate);await assert.rejects(()=>installer.install(),/до подтверждения \(код 0\): Helper diagnostic before readiness/);
  assert.equal(quit,false);assert.equal(runtime.state.stopped,0,'an exited process is released, not terminated again');assert.equal(runtime.state.released,1);assert.equal(await fsp.readFile(installer.plan.cancel,'utf8'),'cancel');assert.equal(fs.existsSync(installer.plan.ready),false);
 }finally{await f.cleanup();}
});
test('a native helper creation error leaves Mouse open and cancels the prepared plan',async()=>{
 const f=await installerFixture();try{
  let quit=false;const runtime=helperRuntime(()=>{throw Error('CreateProcess refused the helper');}),installer=new WindowsInstaller({...f,platform:'win32',nativeHelper:runtime.native,quit:async()=>{quit=true;}});
  await installer.prepare(f.file,f.candidate);await assert.rejects(()=>installer.install(),/CreateProcess refused/);
  assert.equal(quit,false);assert.equal(installer.child,null);assert.equal(runtime.state.stopped,0);assert.equal(runtime.state.released,0);
  assert.equal(await fsp.readFile(installer.plan.cancel,'utf8'),'cancel');assert.equal(fs.existsSync(installer.plan.ready),false);assert.equal(await fsp.readFile(f.executable,'utf8'),'MZ installed');
 }finally{await f.cleanup();}
});
test('a native helper status error stays observable even if releasing its handle also fails',{timeout:3000},async()=>{
 const f=await installerFixture();try{
  let quit=false;const runtime=helperRuntime(),failure=Error('Helper status unavailable');
  runtime.native.updateHelperStatus=()=>{throw failure;};runtime.native.releaseUpdateHelper=()=>{runtime.state.released++;throw Error('Handle release failed');};
  const installer=new WindowsInstaller({...f,platform:'win32',nativeHelper:runtime.native,quit:async()=>{quit=true;}});
  await installer.prepare(f.file,f.candidate);await assert.rejects(()=>installer.install(),error=>error===failure);
  assert.equal(quit,false);assert.equal(installer.child.mouseHelperState.error,failure);assert.equal(runtime.state.released,1);
  assert.equal(await fsp.readFile(installer.plan.cancel,'utf8'),'cancel');assert.equal(fs.existsSync(installer.plan.ready),false);
 }finally{await f.cleanup();}
});
test('the Windows helper resets only its inherited PowerShell module path and preserves the isolated profile',async()=>{
 const f=await installerFixture();let child;try{
  const installer=new WindowsInstaller({...f,platform:'win32'}),plan=await installer.prepare(f.file,f.candidate),env={PSModulePath:'PS7 modules',pSmOdUlEpAtH:'another PS7 path',PATH:'keep executable search',CI:'true',MOUSE_TEST_PROFILE:f.profile},original={...env},runtime=helperRuntime();
  child=await startWindowsHelper(plan,{env,native:runtime.native});const entries=runtime.state.args[1];
  assert.deepEqual(env,original);assert.equal(entries.some(value=>value.slice(0,value.indexOf('=')).toLowerCase()==='psmodulepath'),false);
  for(const [key,value]of Object.entries({PATH:env.PATH,CI:'true',MOUSE_TEST_PROFILE:f.profile,MOUSE_INSTALL_PLAN:path.join(plan.stage,'plan.json')}))assert.ok(entries.includes(key+'='+value));
 }finally{child?.kill();await f.cleanup();}
});
test('Windows acknowledgement is bound to the running version, executable and dedicated temp stage',async()=>{
 const f=await installerFixture();try{
  const installer=new WindowsInstaller({...f,platform:'win32'}),p=await installer.prepare(f.file,f.candidate),receipt={platform:'win32',version:'6.0.30',target:f.executable,stage:p.stage};
  await fsp.writeFile(p.receipt,JSON.stringify({...receipt,version:'6.0.31'}));await acknowledgeWindows(f.app,f.executable);assert.equal(fs.existsSync(p.receipt),true);assert.equal(fs.existsSync(path.join(p.stage,'READY')),false);
  await fsp.writeFile(p.receipt,JSON.stringify(receipt));await acknowledgeWindows(f.app,f.executable);assert.equal(fs.existsSync(p.receipt),false);assert.equal(await fsp.readFile(path.join(p.stage,'READY'),'utf8'),'6.0.30');assert.equal(await fsp.readFile(f.executable,'utf8'),'MZ installed');
 }finally{await f.cleanup();}
});

test('Windows Ctrl+A stays editing; screenshot requires Ctrl+Alt+S and Mac Ctrl+A remains compatible',()=>{
 const {captureShortcut}=load('mouse-shell.cjs',{electron:{}}),input={type:'keyDown',control:true,meta:false,alt:false,shift:false,key:'a',code:'KeyA'};
 assert.equal(captureShortcut(input,'win32'),false);assert.equal(captureShortcut(input,'darwin'),true);
 assert.equal(captureShortcut({...input,key:'s',code:'KeyS',alt:true},'win32'),true);
 for(const patch of [{shift:true},{meta:true},{control:false},{type:'keyUp'}])assert.equal(captureShortcut({...input,key:'s',code:'KeyS',alt:true,...patch},'win32'),false);
});
test('Windows capture registers only Ctrl+Alt+S and never opens Mac permissions or captures at startup',async()=>{
 const {GlobalCapture}=require('./mouse-global-capture.cjs'),app=new EventEmitter(),main=new EventEmitter(),registered=new Set(),handlers=new Map();let captures=0;
 Object.assign(main,{isDestroyed:()=>false,webContents:{send(){}}});
 const service=new GlobalCapture({platform:'win32',app,mainWindow:main,entryDirectory:__dirname,store:{get:async()=>({})},trusted(){},electron:{ipcMain:{handle:(k,v)=>handlers.set(k,v)},globalShortcut:{register:k=>{registered.add(k);return true;},unregister:k=>registered.delete(k)},systemPreferences:{getMediaAccessStatus(){throw Error('Mac permissions must not run');}},shell:{openExternal(){throw Error('Mac settings must not open');}},desktopCapturer:{getSources:async()=>{captures++;return[];}}}});
 await service.init();assert.deepEqual([...registered],['Control+Alt+S']);assert.equal(service.permission(),'not-required');assert.equal(captures,0);await handlers.get('mouse:global-capture-admin')({},'permission');service.dispose();assert.equal(registered.size,0);
});
test('Windows bottom-corner chrome preserves the guest viewport and clears for Nora and square panes',()=>{
 class View{constructor(){this.children=[];this.visible=true;this.writes=0;}addChildView(v){this.children.push(v);}removeChildView(v){this.children=this.children.filter(x=>x!==v);}setBorderRadius(n){this.radius=n;}setBounds(b){this.bounds=b;this.writes++;}setVisible(v){this.visible=v;}getVisible(){return this.visible;}}
 const {BrowserWorkspace}=load('browser.cjs',{electron:{View,WebContentsView:View},'./page-context.cjs':{},'./network.cjs':{}}),win={isDestroyed:()=>false,getContentSize:()=>[1000,800],contentView:new View()},view=new View(),page={id:'t',project:'p',lane:'main',view,visible:false};win.contentView.addChildView(view);
 const masks=[],workspace={mouseRoundedPanes:true,mouseCornerMask:rects=>masks.push(JSON.parse(JSON.stringify(rects))),win,disposed:false,project:'p',tabs:new Map([['t',page]]),providers:new Map()},layout=panels=>BrowserWorkspace.prototype.layout.call(workspace,panels),panels=[{id:'t',x:5.25,y:80.25,width:450.5,height:300.5,roundBottom:12,roundColor:'#c7cfdf'}];
 layout(panels);assert.equal(page.clipView,undefined);assert.equal(page.roundView,undefined);assert.equal(page.view.bounds.width,451);assert.equal(page.view.bounds.height,301);
 assert.equal(page.view.bounds.y,80);assert.equal(page.view.bounds.x,5);assert.deepEqual(masks.at(-1),[{x:5,y:80,width:451,height:301,color:'#c7cfdf'}]);
 const roots=[...win.contentView.children],writes=page.view.writes;layout(panels);assert.equal(page.view.writes,writes);assert.deepEqual(win.contentView.children,roots);
 workspace.mouseSurfaceHold='nora';layout(panels);assert.equal(page.view.visible,false);assert.deepEqual(masks.at(-1),[]);assert.deepEqual(win.contentView.children,roots);
 workspace.mouseSurfaceHold=null;layout([{...panels[0],roundBottom:0}]);assert.deepEqual(masks.at(-1),[]);assert.equal(page.view.bounds.y,80);assert.equal(page.view.bounds.height,301);assert.equal(page.view.visible,true);
 layout([{...panels[0],clip:{x:20,y:90,width:200,height:291}}]);assert.equal(page.clipView.bounds.x+page.view.bounds.x,5);assert.equal(page.clipView.bounds.y+page.view.bounds.y,80);assert.equal(page.view.bounds.width,451);assert.equal(page.view.bounds.height,301);assert.deepEqual(masks.at(-1),[{x:20,y:90,width:200,height:291,color:'#c7cfdf'}]);
 layout([]);assert.equal(page.view.visible,false);assert.equal(page.clipView.visible,false);assert.deepEqual(masks.at(-1),[]);
});

// Real installed producer functions; kernel identity receipts below are controlled
// unit data. These tests do not claim GetProcessTimes or a native Windows run.
function processIdentityFixture(pid=7444,birth='134411702000000001'){
 const input={executable:'C:\\owned Mouse\\Mouse Browser.exe',profile:'C:\\owned Mouse\\profile',ownerSentinel:{name:'mouse637-update-owner.txt',sha256:'a'.repeat(64)}},userSID='S-1-5-21-100-200-300-500';
 const receipt={schema:1,ok:true,action:'identity',platform:'win32',ownerScope:{platform:'win32',version:'6.0.64'},profile:input.profile,expectedExecutable:input.executable,sentinelSha256:input.ownerSentinel.sha256,terminationUsed:false,process:{pid,executable:input.executable,sameUser:true,userSID,identity:{pid,creationTime100ns:birth,userSID}}};
 return{input,receipt,previous:{pid,processIdentity:structuredClone(receipt),nativeExit:{code:0,signal:null},processLifecycle:{exitSaved:true,quit:true}}};
}
const processProbePath=path.join(__dirname,'../tools/mouse664-windows-profile-upgrade.cjs'),updateProbePath=path.join(__dirname,'../tools/mouse664-windows-update-button.cjs');
const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
function installedSection(source,first,last){const a=source.indexOf(first),b=source.indexOf(last,a+first.length);assert.ok(a>=0&&b>a,'Actual installed process-contract section exists');return source.slice(a,b);}

test('Windows64 process identity accepts a reused PID only after an owned completed lifecycle and a different kernel birth',()=>{
 const p=require(processProbePath),{input,previous}=processIdentityFixture(),current=processIdentityFixture(7444,'134411702000000002').receipt;
 assert.equal(p.assertWindowsProcessReplacement(previous,current,input),true);
 // Exact Source33 predecessor check: numeric equality rejects this valid pair.
 const old='assert.notEqual(facts.oldProcess.pid,prior.pid);';
 assert.throws(()=>new Function('assert','facts','prior',old)(assert,{oldProcess:{pid:7444}},previous),error=>error.code==='ERR_ASSERTION'&&error.actual===7444&&error.expected===7444&&error.operator==='notStrictEqual');
 assert.equal(p.assertWindowsProcessReplacement(previous,processIdentityFixture(8112,'134411702000000001').receipt,input),true,'The identity is PID plus creation time, not a time-only uniqueness claim');
 const mutations=[
  (a,b)=>b.process.identity.creationTime100ns=a.processIdentity.process.identity.creationTime100ns,
  a=>delete a.processIdentity,a=>delete a.nativeExit,a=>a.nativeExit.code=1,a=>a.nativeExit.signal='SIGTERM',a=>delete a.processLifecycle,a=>a.processLifecycle.exitSaved=false,a=>a.processLifecycle.quit=false,a=>a.pid++,
  (_a,b)=>b.process.pid++,(_a,b)=>b.process.identity.pid++,(_a,b)=>b.process.sameUser=false,
  (_a,b)=>b.process.executable='C:\\foreign\\Mouse Browser.exe',(_a,b)=>b.expectedExecutable='C:\\foreign\\Mouse Browser.exe',(_a,b)=>b.profile='C:\\foreign\\profile',(_a,b)=>b.sentinelSha256='b'.repeat(64),
  (_a,b)=>b.ownerScope.version='6.0.63',(_a,b)=>b.ownerScope.platform='darwin',(_a,b)=>delete b.ownerScope,(_a,b)=>b.platform='darwin',(_a,b)=>b.action='click',(_a,b)=>b.ok=false,(_a,b)=>b.terminationUsed=true,
  (_a,b)=>b.nativeInput={backend:'User32'},(_a,b)=>b.window={pid:7444},(_a,b)=>b.exit={observed:true},
  (_a,b)=>b.process.userSID='foreign',(_a,b)=>b.process.identity.userSID='S-1-5-21-900-500',(_a,b)=>{b.process.userSID=b.process.identity.userSID='S-1-5-21-900-500';},
  (_a,b)=>b.process.identity.extra=true,
  (_a,b)=>{b.process.pid=b.process.identity.pid=4294967296;},(_a,b)=>{b.process.userSID=b.process.identity.userSID='S-1-5'+'-1'.repeat(16);},
  (_a,b)=>b.profile='C:\\owned Mouse\\other\\..\\profile',(_a,b)=>b.process.executable='C:\\owned Mouse\\other\\..\\Mouse Browser.exe',
 ];
 for(const value of [undefined,null,0,134411702000000002,'0','01','+1','-1','1.0','1e17',' 1','1 ','18446744073709551616'])mutations.push((_a,b)=>b.process.identity.creationTime100ns=value);
 for(const change of mutations){const a=structuredClone(previous),b=structuredClone(current);change(a,b);assert.throws(()=>p.assertWindowsProcessReplacement(a,b,input));}
 assert.equal(p.validateWindowsProcessIdentity(processIdentityFixture(7444,'18446744073709551615').receipt,input,7444).process.identity.creationTime100ns,'18446744073709551615');
});

test('Windows64 identity capture binds a live actual child before and after the read-only observation',async()=>{
 const p=require(processProbePath),cp=require('node:child_process'),{once}=require('node:events');
 const child=cp.spawn(process.execPath,['-e','process.stdin.resume()'],{stdio:['pipe','ignore','ignore']});let closed=false,calls=0;
 const exited=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>{closed=true;resolve({code,signal});});});
 try{
  await once(child,'spawn');const f=processIdentityFixture(child.pid);
  const result=await p.captureWindowsProcessIdentity(child,f.input,()=>!closed,async request=>{calls++;assert.deepEqual(request,{action:'identity',pid:child.pid,ownerScope:{platform:'win32',version:'6.0.64'}});return f.receipt;});
  assert.equal(result,f.receipt);assert.equal(calls,1);assert.equal(closed,false);child.stdin.end();const nativeExit=await exited;assert.deepEqual(nativeExit,{code:0,signal:null});
  await assert.rejects(()=>p.captureWindowsProcessIdentity(child,f.input,()=>!closed,async()=>{calls++;return f.receipt;}),/must remain live/);assert.equal(calls,1,'An exited child is never observed by a recycled numeric PID');
  const fake={pid:7444,exitCode:null,signalCode:null},g=processIdentityFixture();let live=true;
  await assert.rejects(()=>p.captureWindowsProcessIdentity(fake,g.input,()=>live,async()=>{live=false;return g.receipt;}),/must remain live/);
  await assert.rejects(()=>p.captureWindowsProcessIdentity(fake,g.input,()=>true,async()=>processIdentityFixture(7445).receipt),/exact spawned child/);
 }finally{if(!closed){child.stdin.end();await exited;}}
});

test('the installed profile handoff writes the original identity only after actual exit and both production log markers',async()=>{
 const p=require(processProbePath),source=fs.readFileSync(processProbePath,'utf8'),block=installedSection(source,'  await new Promise(resolve=>log.end(resolve));const text=await fs.readFile',"  facts.ok=true;await save();console.log('MOUSE_637_UPGRADE_PROFILE_");
 const run=new AsyncFunction('log','fs','path','input','prefix','facts','profileState','validateWindowsProcessLifecycle','assert',block),f=processIdentityFixture(),state={token:'unit-only',port:3000,pageId:'owned',origin:'http://127.0.0.1:3000',url:'http://127.0.0.1:3000/persisted',version:'6.0.56',pid:7444},writes=[];
 const log={end:done=>done()},io={readFile:async()=> 'MOUSE_EXIT_SAVED\nMOUSE_APP_QUIT\n',writeFile:async(file,text,options)=>writes.push({file,text,options})},input={...f.input,output:'C:\\unit evidence',state:'C:\\unit state.json'};
 const facts={processIdentity:f.receipt,nativeExit:{code:0,signal:null}};
 await run(log,io,path,input,'mouse-637-upgrade',facts,state,p.validateWindowsProcessLifecycle,assert);assert.equal(writes.length,1);
 assert.deepEqual(JSON.parse(writes[0].text),{...state,processIdentity:f.receipt,nativeExit:{code:0,signal:null},processLifecycle:{exitSaved:true,quit:true}});assert.equal(writes[0].options.mode,0o600);
 for(const nativeExit of [undefined,{code:null,signal:null},{code:1,signal:null},{code:0,signal:'SIGTERM'}]){writes.length=0;await assert.rejects(()=>run(log,io,path,input,'mouse-637-upgrade',{processIdentity:f.receipt,nativeExit},state,p.validateWindowsProcessLifecycle,assert));assert.equal(writes.length,0);}
 for(const text of ['MOUSE_EXIT_SAVED\n','MOUSE_APP_QUIT\n','']){writes.length=0;await assert.rejects(()=>run(log,{...io,readFile:async()=>text},path,input,'mouse-637-upgrade',structuredClone(facts),state,p.validateWindowsProcessLifecycle,assert));assert.equal(writes.length,0);}
 writes.length=0;await run(log,io,path,input,'mouse-637-upgrade',structuredClone(facts),undefined,p.validateWindowsProcessLifecycle,assert);assert.equal(writes.length,0,'READ does not overwrite the completed writer state');
 assert.ok(source.indexOf('facts.processIdentity=await captureWindowsProcessIdentity')<source.indexOf('const shellTarget=await until'));
 assert.ok(source.includes('if(prior)assertWindowsProcessReplacement(prior,facts.processIdentity,input);'));
});

test('actual Windows64 update input and relaunch sections retain the observed process tuple across all native actions',async()=>{
 const p=require(processProbePath),source=fs.readFileSync(updateProbePath,'utf8'),f=processIdentityFixture(),prior=f.previous,oldIdentity=processIdentityFixture(7444,'134411702000000002').receipt,input=f.input;
 assert.equal(p.assertWindowsProcessReplacement(prior,oldIdentity,input),true);
 const clickBlock=installedSection(source,"   const result=await native({action:'click'",'   const row='),click=new AsyncFunction('native','facts','oldIdentity','input','point','validateWindowsProcessIdentity','assert',clickBlock+'return result;');
 const clickReceipt={...structuredClone(oldIdentity),action:'click',window:{pid:7444,visible:true},nativeInput:{backend:'User32',foregroundVerified:true,action:'click'}},facts={oldProcess:{pid:7444},oldExit:{code:0,signal:null},oldLifecycle:{exitSaved:true,quit:true}},requests=[];
 for(let i=0;i<4;i++)assert.equal(await click(async value=>{requests.push(value);return clickReceipt;},facts,oldIdentity,input,{x:20,y:30},p.validateWindowsProcessIdentity,assert),clickReceipt);
 assert.equal(requests.length,4);for(const request of requests)assert.deepEqual(request,{action:'click',pid:7444,expectedIdentity:oldIdentity.process.identity,x:20,y:30});
 const changedClick=structuredClone(clickReceipt);changedClick.process.identity.creationTime100ns='134411702000000003';await assert.rejects(()=>click(async()=>changedClick,facts,oldIdentity,input,{x:20,y:30},p.validateWindowsProcessIdentity,assert),/exact captured predecessor/);
 const witnessBlock=installedSection(source,"  facts.newProcess=await native({action:'witness-quit'",'  const after=await fs.readFile'),witness=new AsyncFunction('native','facts','prior','oldIdentity','input','started','TO','assertWindowsProcessReplacement','assert',witnessBlock);
 const newProcess={...processIdentityFixture(7444,'134411702000000003').receipt,action:'witness-quit',window:{pid:7444,visible:true},nativeInput:{backend:'User32',foregroundVerified:true,action:'witness-quit'},exit:{observed:true,exitCode:0,graceful:true,terminationUsed:false}};
 let request;await witness(async value=>{request=value;return newProcess;},facts,prior,oldIdentity,input,1,'6.0.64',p.assertWindowsProcessReplacement,assert);
 assert.deepEqual(request,{action:'witness-quit',excludeIdentity:oldIdentity.process.identity,after:1,expectedVersion:'6.0.64'});assert.equal(facts.newProcess,newProcess);
 for(const change of [v=>v.process.identity.creationTime100ns=oldIdentity.process.identity.creationTime100ns,v=>v.process.identity.creationTime100ns=prior.processIdentity.process.identity.creationTime100ns,v=>v.exit.observed=false,v=>v.exit.graceful=false,v=>v.exit.exitCode=1,v=>v.exit.terminationUsed=true,v=>v.window.visible=false]){const bad=structuredClone(newProcess);change(bad);await assert.rejects(()=>witness(async()=>bad,structuredClone(facts),prior,oldIdentity,input,1,'6.0.64',p.assertWindowsProcessReplacement,assert));}
 const incomplete=structuredClone(facts);incomplete.oldExit.code=null;await assert.rejects(()=>witness(async()=>newProcess,incomplete,prior,oldIdentity,input,1,'6.0.64',p.assertWindowsProcessReplacement,assert));
 assert.ok(source.includes('assert.equal(facts.oldProcess.pid,child.pid);'));assert.ok(source.includes('facts.oldProcess.nativeIdentity=oldIdentity;'));
});
