'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {MemoryStore,installIPCSwitch,clearPrivateSession}=require('./mouse-private-core.cjs');
test('private store is cloned, memory-only, and rejects late retention after destruction',async()=>{
 const source={preferences:{theme:'dark'}},s=new MemoryStore(source);source.preferences.theme='wrong';assert.equal((await s.get('preferences')).preferences.theme,'dark');
 await s.set({secret:'private-marker'});s.destroy();await s.set({secret:'late'});assert.deepEqual(await s.get('secret'),{});assert.deepEqual(s.data,{});
 assert.doesNotMatch(fs.readFileSync(require.resolve('./mouse-private-core.cjs'),'utf8'),/require\(['"](?:node:)?fs/);
});
test('private host routes do not fall through into normal privileged storage handlers',async()=>{
 const callbacks=new Map(),ipc={handle:(name,fn)=>callbacks.set(name,fn)},shell={},guest={};
 const router=installIPCSwitch(ipc,()=>shell);ipc.handle('save',()=> 'normal');ipc.handle('wallet',()=> 'secret-normal-vault');
 router.use(new Map([['save',()=> 'memory']]));assert.equal(callbacks.get('save')({sender:shell}),'memory');assert.throws(()=>callbacks.get('wallet')({sender:shell}),/инкогнито/);
 router.use(null);assert.equal(callbacks.get('save')({sender:shell}),'normal');
});
test('private cleanup clears storage, cache, auth, resolver and network; no silent success',async()=>{
 const names=['clearStorageData','clearCache','clearAuthCache','clearHostResolverCache','closeAllConnections'],seen=[];
 await clearPrivateSession(Object.fromEntries(names.map(n=>[n,async()=>seen.push(n)])));assert.deepEqual(seen.sort(),names.sort());
 await assert.rejects(()=>clearPrivateSession(Object.fromEntries(names.map(n=>[n,async()=>{if(n==='clearCache')throw Error('fixture');}]))),/очистить/);
});
test('incognito page exposes only the frozen browser task API and excludes wallet, file and wallpaper authority',async()=>{
 const preload=fs.readFileSync(require.resolve('./mouse-page-preload.cjs'),'utf8');assert.doesNotMatch(preload,/ethereum|wallet|executeJavaScript|eval\(/);
 for(const isMainFrame of [true,false]){
  const bridges=[],listeners=[],calls=[];
  const electron={contextBridge:{exposeInMainWorld:(name,api)=>bridges.push({name,api})},ipcRenderer:{invoke:(channel,args)=>{calls.push({channel,args:structuredClone(args)});return Promise.resolve(channel==='mouse:page-progress-context'?{documentToken:'owned-document'}:{accepted:true});}}};
  require('node:vm').runInNewContext(preload,{process:{isMainFrame},require(name){assert.equal(name,'electron');return electron;},document:{addEventListener:name=>listeners.push(name)}},{timeout:1000});
  assert.deepEqual(bridges.map(b=>b.name),isMainFrame?['browser']:[]);assert.deepEqual(listeners,isMainFrame?['dragstart']:[]);
  if(isMainFrame){
   for(const [index,method]of ['setProgress'].entries()){
    const api=bridges[index].api;assert.deepEqual(Object.keys(api),[method]);assert.equal(Object.isFrozen(api),true);const descriptor=Object.getOwnPropertyDescriptor(api,method);assert.equal(descriptor.writable,false);assert.equal(descriptor.configurable,false);
    await api[method](null,'Waiting',{taskId:'own-task',sourceId:'another-page',privateMode:false,channel:'mouse:save',file:'/private/path',command:'forged',wallet:'forged'});
   }
   const report={channel:'mouse:page-progress',args:{percent:null,statusText:'Waiting',taskId:'own-task',phase:undefined,etaSeconds:undefined,documentToken:'owned-document'}};
   assert.deepEqual(calls,[{channel:'mouse:page-progress-context',args:undefined},report]);
  }else assert.deepEqual(calls,[]);
 }
 assert.match(fs.readFileSync(require.resolve('./mouse-start.cjs'),'utf8'),/if\(privateMode\)throw Error/);
 const s=fs.readFileSync(require.resolve('./mouse-private.cjs'),'utf8');assert.match(s,/cache:false/);assert.match(s,/ses.isPersistent/);assert.match(s,/loadURL\('about:blank'\)/);
});
test('owner mascot keeps exact source, has no invented name; capture flash is not painted into PNG',()=>{
 assert.equal(require('./mouse-brand.cjs').mascot,'маскот');const script=fs.readFileSync(require.resolve('./mouse/capture.js'),'utf8');assert.match(script,/if\(kind!=='initial'\)feedback/);assert.match(script,/dataset.captured/);assert.doesNotMatch(script,/ctx.fill.*flash/i);
 const svg=fs.readFileSync(require.resolve('./mouse/mouse-private.svg'),'utf8');assert.match(svg,/shape-rendering="crispEdges"/);assert.doesNotMatch(svg,/<script|https?:\/\/[^w]/);
});

test('privacy completion notifies observers only after the transition is no longer busy, including failure',async()=>{
 const {PrivateMode}=require('./mouse-private.cjs'),states=[];const mode=new PrivateMode({onPrivacySettled:()=>states.push({busy:mode.busy,private:!!mode.current})});
 mode.enter=async()=>{assert.equal(mode.busy,true);mode.current={};};mode.leave=async()=>{assert.equal(mode.busy,true);mode.current=null;};
 await mode.toggle();await mode.toggle();assert.deepEqual(states,[{busy:false,private:true},{busy:false,private:false}]);
 mode.enter=async()=>{throw Error('Fixture transition failed');};await assert.rejects(mode.toggle(),/Fixture transition failed/);assert.deepEqual(states.at(-1),{busy:false,private:false});assert.equal(mode.busy,false);
});
test('privacy entry and exit wait for pending secret cleanup before navigating, and stay put if cleanup fails',async()=>{
 const {PrivateMode}=require('./mouse-private.cjs');
 for(const leaving of [false,true])for(const fail of [false,true]){
  const events=[];let resolve,reject;const cleanup=new Promise((a,b)=>{resolve=a;reject=b;});
  const reached=()=>{events.push('native navigation');throw Error('Stopped at native fixture boundary');};
  const mode=new PrivateMode({win:{webContents:{executeJavaScript:reached},loadURL:reached},prepareDocuments:async()=>events.push('prepared'),onPrivacyChange:()=>{events.push('cleanup pending');return cleanup;}});
  if(leaving)mode.current={emit(){}};const original=mode.current,transition=mode.toggle();
  await new Promise(setImmediate);assert.deepEqual(events,['prepared','cleanup pending']);assert.equal(mode.busy,true);assert.equal(mode.current,original);
  if(fail){reject(Error('Cleanup failed'));await assert.rejects(transition,/Cleanup failed/);assert.deepEqual(events,['prepared','cleanup pending']);}
  else{events.push('cleanup complete');resolve();await assert.rejects(transition,/Stopped at native fixture boundary/);assert.deepEqual(events,['prepared','cleanup pending','cleanup complete','native navigation']);}
  assert.equal(mode.busy,false);assert.equal(mode.current,original);
 }
});

for(const platform of ['darwin','win32'])test('private workspace binds its own compositor owner before installing native surfaces · '+platform,async()=>{
 const vm=require('node:vm'),{EventEmitter}=require('node:events'),source=fs.readFileSync(require.resolve('./mouse-private.cjs'),'utf8');
 const module={exports:{}},calls=[],stop=Error('Reached surface installation boundary');let browser;
 class Workspace{constructor(){browser=this;}}
 vm.runInNewContext(source,{module,exports:module.exports,process:{platform},require(name){
  if(name==='node:crypto')return require(name);if(name==='./mouse-private-core.cjs')return require(name);
  if(name==='./browser.cjs')return{BrowserWorkspace:Workspace};
  if(['./mouse-page-tone.cjs','./mouse-page-theme.cjs'].includes(name))return{install(){}};
  if(name==='./mouse-stability.cjs')return{installWorkspace(){throw stop;}};
  assert.fail('The supplied compositor must own native corner painting: '+name);
 }});
 const win=new EventEmitter();win.webContents=new EventEmitter();win.webContents.executeJavaScript=async()=>{};win.loadURL=async()=>{};
 const normalBrowser={save:async()=>{},saveQueue:Promise.resolve(),emit(){}},normalGate={hide(){}},store=new MemoryStore({});
 const mode=new module.exports.PrivateMode({win,normalBrowser,normalGate,normalStore:store,e:{session:{fromPartition:()=>({isPersistent:()=>false})}},cornerMask:(rects,owner)=>{calls.push({rects,owner});return'owned-painted';}});
 await assert.rejects(mode.enter(),error=>error===stop);
 const rects=[{x:7,y:13,width:201,height:111}];assert.equal(browser.mouseCornerMask(rects),'owned-painted');
 assert.equal(calls.length,1);assert.equal(calls[0].rects,rects);assert.equal(calls[0].owner,browser);assert.notEqual(calls[0].owner,normalBrowser);
});
