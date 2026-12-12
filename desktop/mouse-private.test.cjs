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

const {PrivateMode}=require('./mouse-private.cjs');
function privateFixture(){
 const state={tabs:[],desktops:{items:[{count:0},{count:0}]}};
 const session={browser:{state:()=>state}};
 const mode=new PrivateMode({});
 mode.current=session;
 return {state,mode,session};
}
test('automatic exit requires a completed close and no tabs across all rooms',async()=>{
 const {state,mode,session}=privateFixture();
 const calls=[];mode.enter=()=>calls.push('enter');mode.leave=expected=>{assert.equal(expected,session);mode.current=null;calls.push('leave');};
 state.desktops.items[1].count=1;await mode.toggle(session);
 state.desktops.items[1].count=0;state.tabs.push({id:'start'});await mode.toggle(session);
 state.tabs=[];await mode.toggle({});assert.deepEqual(calls,[]);
 await Promise.all([mode.toggle(session),mode.toggle(session)]);
 await mode.toggle(session);await mode.toggle(null);
 assert.deepEqual(calls,['leave']);
 await mode.toggle();assert.deepEqual(calls,['leave','enter']);
});
test('new private content while preparing exit keeps the active session',async()=>{
 for(const step of ['prepareDocuments','onPrivacyChange']){
  const {state,mode,session}=privateFixture();
  mode[step]=async()=>{state.desktops.items[0].count=1;};
  await assert.rejects(mode.toggle(session),{code:'MOUSE_DOCUMENT_CANCEL'});
  assert.equal(mode.current,session);assert.equal(mode.busy,false);
 }
});
test('private exit request respects cancellation, pins and non-private windows',async()=>{
 const code=fs.readFileSync(require.resolve('./mouse/browser.js'),'utf8');
 const source=code.slice(code.indexOf(' async function afterClose('),code.indexOf(' async function removePane('));
 const m={privateMode:false,pinnedPanes:{}},requests=[];
 const close=require('node:vm').runInNewContext(source+';closeTab',{m,N:{browser:async(_,args)=>({cancelled:args.id==='cancel'}),leaveEmptyPrivate:()=>requests.push('empty')}});
 await close('normal');m.privateMode=true;await close('cancel');m.pinnedPanes.p1='tab';await close('other');
 assert.deepEqual(requests,[]);delete m.pinnedPanes.p1;await close('last');assert.deepEqual(requests,['empty']);
});
test('expansion returns to the saved room and preserves Windows native pane fullscreen',async()=>{
 const code=fs.readFileSync(require.resolve('./mouse/browser.js'),'utf8');
 const source=code.slice(code.indexOf(' function toggleRoomWindow('),code.indexOf(' async function togglePaneFullscreen('));
 const calls=[],N={platform:'darwin'},m={slots:{p2:'page'},classicTabId:''};
 const toggle=require('node:vm').runInNewContext(source+';toggleRoomWindow',{m,N,tab:id=>id==='page',showClassic:id=>{m.classicTabId=id;calls.push('open '+id)},returnClassicWithPreview:()=>calls.push('grid'),togglePaneFullscreen:()=>calls.push('native')});
 await toggle('p2');await toggle('p0');assert.deepEqual(calls,['open page','grid']);
 N.platform='win32';m.classicTabId='';calls.length=0;
 await toggle('p2');m.focusPane='p2';await toggle('p2');
 m.focusPane='';m.classicTabId='page';await toggle('p0');
 assert.deepEqual(calls,['native','native','native']);
 assert.equal(m.classicTabId,'page','Native fullscreen retains the active single tab');
});

test('private start centres its artwork, text and every favourites row on search in wide and narrow panes',
 {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 const page=await host.newPage({reducedMotion:'reduce'});
 const read=file=>fs.readFileSync(require('node:path').join(__dirname,'mouse',file),'utf8');
 const sheets=['browser.css','start.css','mouse-final.css','mouse-620.css','mouse-621.css','appearance.css'];
 const css=[...read('index.html').matchAll(/<link rel="stylesheet" href="([^"]+)"/g)]
  .map(m=>m[1]).filter(file=>sheets.includes(file));
 assert.deepEqual(css,sheets);
 await page.setContent('<!doctype html><html lang="ru" data-platform="win32" data-private="true"><body style="display:block"><main style="position:relative;width:100%;height:100%"></main></body></html>');
 await page.addStyleTag({content:css.map(read).join('\n')});
 await page.addScriptTag({content:read('start.js')});
 const svg=file=>'data:image/svg+xml;base64,'+Buffer.from(read(file)).toString('base64');
 // Mount the same start component used by Mouse. Only native services and remote icons are stubbed.
 await page.evaluate(async artwork=>{
  window.MouseIcons={};
  window.MouseStartIcons={create:()=>({site(){},provider(){},refresh(){}})};
  window.MouseSearchSuggestions={attach:()=>({sync(){}})};
  const data={bookmarks:{items:[],total:0},preferences:{background:'plain'},recent:[]};
  const N={platform:'win32',start:async()=>data,onStart(){},onLibrary(){}};
  const home=window.createMouseStart({N,locale:()=>'ru',status:message=>{throw Error(message)}});
  await home.refresh();
  home.mount(document.querySelector('main'),'p1',true);
  const images=[document.querySelector('.private-mascot'),document.querySelector('.private-pixel-title img')];
  await Promise.all(images.map((img,i)=>{img.src=artwork[i];return img.decode()}));
  window.populate=async count=>{
   const items=Array.from({length:count},(_,i)=>({id:String(i),url:'https://example.org/'+i,title:'Сайт '+i}));
   data.bookmarks={items,total:count};
   await home.refresh();
  };
 },[svg('mouse-private.svg'),svg('incognito-title.svg')]);
 for(const width of [2048,720,320,280]){
  await page.setViewportSize({width,height:1284});
  for(const theme of ['dark','light'])for(const count of [0,10]){
   const result=await page.evaluate(async({theme,count})=>{
    document.documentElement.dataset.theme=theme;
    await window.populate(count);
    const rect=selector=>document.querySelector(selector).getBoundingClientRect();
    const row=rect('.home-search-row'),logo=rect('.private-mascot'),title=rect('.private-pixel-title img');
    const center=(row.left+row.right)/2;
    const offsets=[center-innerWidth/2,(logo.left+title.right)/2-center];
    const lines=[...document.querySelectorAll('.private-welcome p,.home-favorites-title')];
    for(const line of lines){
     const r=line.getBoundingClientRect();
     offsets.push((r.left+r.right)/2-center);
    }
    const rows=new Map();
    for(const icon of document.querySelectorAll('.favorites-grid .home-site-icon')){
     const r=icon.getBoundingClientRect(),y=Math.round(r.top);
     if(!rows.has(y))rows.set(y,[]);
     rows.get(y).push(r);
    }
    for(const group of rows.values())offsets.push((group[0].left+group.at(-1).right)/2-center);
    const home=document.querySelector('.home-page');
    return {offsets,rows:rows.size,total:[...rows.values()].flat().length,overflow:home.scrollWidth-home.clientWidth,
     fits:logo.width>0&&title.width>0&&logo.right<=title.left&&logo.left>=row.left-1&&title.right<=row.right+1,
     centered:lines.length===3&&lines.every(line=>getComputedStyle(line).textAlign==='center'),
     add:rect('.favorite-add .home-site-icon').width>0};
   },{theme,count});
   const info=JSON.stringify({width,theme,count,...result});
   assert.ok(result.add&&result.fits&&result.centered&&result.overflow<=1,info);
   assert.equal(result.total,count+1,info);
   assert.ok(count?result.rows>1:result.rows===1,info);
   assert.ok(result.offsets.every(n=>Math.abs(n)<=1.5),info);
  }
 }
 assert.equal(await page.evaluate(()=>{
  document.documentElement.dataset.private='false';
  return getComputedStyle(document.querySelector('.private-welcome')).display;
 }),'none');
});
