'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs/promises'),syncFS=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {homeShellGuard}=require('./mouse-home-native-guard.cjs');
const sourceRequire=createRequire(__filename);
const ticket='owned-native-operation';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return{promise,resolve};};

function owner(command='capture:save',detail){
 const state={live:true,command,checks:[]},expected=detail?{...detail}:undefined;
 state.value={verify(key,id,received){state.checks.push({key,id,received});if(!state.live||key!==ticket||id!==state.command||expected&&JSON.stringify(received)!==JSON.stringify(expected))throw Error('Owned operation changed');return true;}};
 state.current=state.value;return state;
}

test('native guard leaves manual calls alone and rejects malformed or wrong-operation tickets',()=>{
 assert.equal(homeShellGuard({},()=>assert.fail('manual call must not inspect a grant'),'capture:save'),null);
 const state=owner();
 for(const homeShell of [null,{},[],{ticket:''},{ticket,extra:true}])assert.throws(()=>homeShellGuard({homeShell},()=>state.current,'capture:save'));
 assert.throws(()=>homeShellGuard({homeShell:{ticket}},()=>state.current,'capture:copy'),/changed/);
 assert.throws(()=>homeShellGuard({homeShell:{ticket}},()=>({verify:()=>Promise.resolve(true)}),'capture:save'));
 assert.throws(()=>homeShellGuard({homeShell:{ticket}},()=>state.current,undefined));
});

test('native guard pins the owner, ticket, operation and target for checks after an await',()=>{
 const detail={id:'owned-page',pane:'p1'},state=owner('window:fullscreen',detail),args={homeShell:{ticket}};
 const check=homeShellGuard(args,()=>state.current,['window:restore','window:fullscreen'],detail);
 args.homeShell.ticket='replacement';detail.pane='p2';assert.equal(check(),true);
 assert.deepEqual(state.checks.at(-1),{key:ticket,id:'window:fullscreen',received:{id:'owned-page',pane:'p1'}});
 state.current={verify:()=>true};assert.throws(check);
 state.current=state.value;state.live=false;assert.throws(check,/changed/);
});

test('actual window handler makes explicit fullscreen idempotent and binds pane operations to the native source',()=>{
 const main=syncFS.readFileSync(path.join(__dirname,'mouse-main.cjs'),'utf8');
 const start=main.indexOf(" ipcMain.handle('mouse:window'"),end=main.indexOf("\n ipcMain.handle('mouse:appearance'",start);
 assert.ok(start>0&&end>start);
 let handler,full=false,privateMode={},calls=[];
 const state=owner('window:app-fullscreen');
 const context={ipcMain:{handle:(name,value)=>{assert.equal(name,'mouse:window');handler=value;}},trusted:()=>{},
  browser:{mouseDesktops:{get homeShell(){return state.current;}}},privateMode,accountProfileLocked:false,isMac:true,
  win:{isDestroyed:()=>false,isFullScreen:()=>full},htmlFullscreen:{active:false},
  paneFocus:{enter:()=>calls.push('pane-enter'),leave:()=>calls.push('pane-leave')},
  exitController:{isClosing:()=>false,request:()=>calls.push('quit')},setWindowFullscreen:value=>{calls.push(value);full=value;},
  toggleWindowFullscreen:()=>{calls.push('toggle');full=!full;},require:sourceRequire};
 vm.runInNewContext(main.slice(start,end),context);
 const args={homeShell:{ticket}};assert.equal(handler({},'enter-fullscreen',args),true);assert.equal(handler({},'enter-fullscreen',args),true);assert.deepEqual(calls,[true]);
 state.live=false;assert.throws(()=>handler({},'exit-fullscreen',args));assert.deepEqual(calls,[true]);state.live=true;
 state.command='window:app-restore';handler({},'exit-fullscreen',args);assert.deepEqual(calls,[true,false]);
 state.command='window:fullscreen';const original=state.value.verify;
 state.value.verify=(key,id,detail)=>{if(detail?.id!=='source'||detail?.pane!=='p1')throw Error('Wrong pane');return original(key,id,detail);};
 assert.throws(()=>handler({},'pane-fullscreen',{...args,id:'other',pane:'p2'}),/Wrong pane/);
 handler({},'pane-fullscreen',{...args,id:'source',pane:'p1'});handler({},'pane-restore',{...args,id:'source',pane:'p1'});
 assert.deepEqual(calls,[true,false,'pane-enter','pane-leave']);
 assert.throws(()=>handler({},'quit',args));handler({},'quit');assert.equal(calls.at(-1),'quit');
 state.value.verify=original;state.command='window:app-fullscreen';privateMode.current={};assert.throws(()=>handler({},'enter-fullscreen',args));
 assert.equal(full,false);
});

async function capture(t,command='capture:save'){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-native-export-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const state=owner(command),output=path.join(directory,'chosen.png'),copies=[],recorded=[],dialogs=[];
 state.value.captureExport=async(key,data)=>{state.value.verify(key,'capture:copy');assert.deepEqual(data,png);return false;};
 const electron={nativeImage:{createFromBuffer:()=>({isEmpty:()=>false})},clipboard:{write:async items=>{copies.push(items);}},
  ClipboardItem:class{constructor(data){this.data=data;}},dialog:{showSaveDialog:async(_parent,options)=>{dialogs.push(options);return{canceled:false,filePath:output};}}};
 const module={exports:{}};
 vm.runInNewContext(syncFS.readFileSync(path.join(__dirname,'mouse-shell.cjs'),'utf8'),{module,exports:module.exports,Buffer,Blob,Uint8Array,URL,AbortSignal,
  require:id=>id==='electron'?electron:id==='./mouse-local-captures.cjs'?{recordExport:async data=>{recorded.push(Buffer.from(data));}}:sourceRequire(id)});
 return{directory,output,state,electron,copies,recorded,dialogs,
  run:(action,args={src:'data:image/png;base64,'+png.toString('base64'),homeShell:{ticket}})=>module.exports.exportPNG(action,args,{}, {homeShell:()=>state.current})};
}

test('native PNG copy uses the guarded immutable PNG and rejects a revoked or swapped owner before dispatch',async t=>{
 const f=await capture(t,'capture:copy');
 f.state.live=false;await assert.rejects(f.run('copy'));assert.equal(f.copies.length,0);
 f.state.live=true;assert.deepEqual(JSON.parse(JSON.stringify(await f.run('copy'))),{ok:true});
 assert.deepEqual(Buffer.from(await f.copies[0][0].data['image/png'].arrayBuffer()),png);assert.deepEqual(f.recorded,[png]);
 f.state.current={verify:()=>false};await assert.rejects(f.run('copy'));assert.equal(f.copies.length,1);
});

test('native PNG save cannot write a late dialog choice after grant revocation or owner replacement',async t=>{
 for(const change of ['revoked','replaced']){
  const f=await capture(t),entered=deferred(),release=deferred();await fs.writeFile(f.output,'original selected file');
  f.electron.dialog.showSaveDialog=async()=>{entered.resolve();await release.promise;return{canceled:false,filePath:f.output};};
  const pending=f.run('save');await entered.promise;
  if(change==='revoked')f.state.live=false;else f.state.current={verify:()=>true};
  release.resolve();await assert.rejects(pending);
  assert.equal(await fs.readFile(f.output,'utf8'),'original selected file');assert.equal(f.recorded.length,0);
  assert.deepEqual(await fs.readdir(f.directory),['chosen.png']);
 }
});

test('native PNG save rechecks after temp creation and before atomic commit, retaining the chosen original',async t=>{
 for(const boundary of ['open','close']){
  const f=await capture(t);await fs.writeFile(f.output,'original selected file');
  const open=fs.open;let writes=0;
  const mock=t.mock.method(fs,'open',async(...args)=>{
   const handle=await open(...args);
   if(!path.basename(args[0]).startsWith('.mouse-capture-'))return handle;
   if(boundary==='open')f.state.live=false;
   return{writeFile:async(...values)=>{writes++;return handle.writeFile(...values);},sync:()=>handle.sync(),close:async()=>{await handle.close();if(boundary==='close')f.state.live=false;}};
  });
  await assert.rejects(f.run('save'));mock.mock.restore();
  assert.equal(writes,boundary==='open'?0:1);assert.equal(await fs.readFile(f.output,'utf8'),'original selected file');
  assert.equal(f.recorded.length,0);assert.deepEqual(await fs.readdir(f.directory),['chosen.png']);
 }
});

test('native PNG save commits exact bytes with a live ticket and preserves the ordinary manual save path',async t=>{
 const f=await capture(t);assert.deepEqual(JSON.parse(JSON.stringify(await f.run('save'))),{ok:true});assert.deepEqual(await fs.readFile(f.output),png);
 assert.deepEqual(await fs.readdir(f.directory),['chosen.png']);assert.deepEqual(f.recorded,[png]);
 f.state.live=false;await f.run('save',{src:'data:image/png;base64,'+png.toString('base64')});assert.deepEqual(await fs.readFile(f.output),png);assert.equal(f.recorded.length,2);
});
