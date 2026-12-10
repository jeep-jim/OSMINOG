'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

// Run the real extension UI continuation, renderer state receiver/view changes,
// and installed fixture layout/wait functions with explicitly deferred IPC.
// Native layout/input delivery below is a unit fixture, not an OS acceptance.
const read=file=>fs.readFileSync(path.join(__dirname,file),'utf8');
const smoke=read('mouse-637-features-smoke.cjs'),browser=read('mouse/browser.js'),extensions=read('mouse/extensions.js'),helpers=read('mouse-631-smoke-helpers.cjs');
function between(source,start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start+' extraction');return source.slice(a,b).trim();}
function oneLine(source,start){const line=source.split('\n').find(value=>value.trim().startsWith(start));assert.ok(line,start+' extraction');return line.trim();}
const placement=between(smoke,'async function placeExtensionInGrid(','async function prepareDialogs(');
const layout=between(helpers,'async function setLayout(','async function identity(');
const wait=between(helpers,'async function until(','const frame=');
const contains=between(helpers,'function containsRect(','function fixtureWindowBounds(');
const receiver=between(browser,'function createStateReceiver(','const stateReceiver=');
const pinRun=between(extensions,'async function run(','function render(');
const placeTab=between(browser,'placeTab:async ({id,desk})=>{','\n }});').slice('placeTab:'.length)+'\n }';
const viewFunctions=['function syncView(','async function showClassic(','function returnToGrid(','async function activateDesktopTab('].map(start=>oneLine(browser,start))
 .concat(between(browser,'async function rememberClassicPreview(','async function returnClassicWithPreview(')).join('\n');
const L=require('./mouse/layout.js'),plain=value=>value===undefined?value:JSON.parse(JSON.stringify(value));
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};

test('a newly revealed Windows return control waits for pointer movement without losing its accessible name',()=>{
 for(const platform of ['win32','darwin','linux']){
  const span={},attributes=new Map(),button={hidden:true,querySelector:selector=>{assert.equal(selector,'span');return span;},
   setAttribute:(key,value)=>attributes.set(key,value),getAttribute:key=>attributes.get(key)};
  const document={body:{dataset:{}},documentElement:{dataset:{}}},m={classicTabId:'',locale:'ru'};
  const {syncView}=vm.runInNewContext(viewFunctions+'\n;({syncView})',{document,m,N:{platform},desktopUI:null,$:selector=>{assert.equal(selector,'#return-to-grid');return button;}});
  syncView();assert.equal(button.hidden,true);
  m.classicTabId='new-home';syncView();syncView();
  const ru='Вернуться к расположению окон · Esc',en='Return to your saved window arrangement · Escape';
  assert.equal(document.body.dataset.viewMode,'classic');assert.equal(button.hidden,false);
  assert.equal(button.getAttribute('aria-label'),ru);assert.equal(span.textContent,'К окнам');
  assert.equal(button.title,platform==='win32'?'':ru);
  button.onpointermove?.({movementX:0,movementY:0});m.locale='en';syncView();
  assert.equal(button.getAttribute('aria-label'),en);assert.equal(span.textContent,'Windows');
  assert.equal(button.title,platform==='win32'?'':en);
  button.onpointermove?.({movementX:1,movementY:0});assert.equal(button.title,en);
  syncView();assert.equal(button.title,en);
  m.classicTabId='';syncView();assert.equal(button.hidden,true);
  m.classicTabId='next-home';syncView();assert.equal(button.title,platform==='win32'?'':en);
  button.onpointermove?.({movementX:0,movementY:-1});assert.equal(button.title,en);
 }
});

async function fixture(options={}){
 const desk='owned-desk',id='owned-extension',url='chrome-extension://'+'a'.repeat(32)+'/panel.html';
 let now=0,stateResolve,layoutAt=Infinity,openingFinished=false;
 const deadline=500,trace=[],clicks=[],layouts=[],registry=new Map();
 const make=(id,index)=>({id,index,desk,page:{id,url:'http://127.0.0.1/owned/'+index,loading:false,error:null,visible:true,bounds:{x:index*400,y:0,width:400,height:600}}});
 const original=[make('original-one',0),make('original-two',1)];
 for(const record of original)registry.set(record.id,record.page);
 const wc={isDestroyed:()=>options.destroyed===true,getURL:()=>options.wrongURL?'chrome-extension://'+'b'.repeat(32)+'/panel.html':page.loading?'about:blank':url};
 const page={id,url,managedExtension:'a'.repeat(32),loading:true,error:null,visible:false,bounds:null,view:{webContents:wc}};
 const record={id,index:2,desk,page},button={hidden:true,setAttribute(){},querySelector:()=>({textContent:''})};
 const document={body:{dataset:{viewMode:'grid'}},documentElement:{dataset:{viewMode:'grid'}},querySelector:selector=>{assert.equal(selector,'#return-to-grid');return options.missingButton?null:button;}};
 const initial={desktopId:desk,snapshot:{epoch:'owned-epoch',revision:1},tabs:original.map(row=>({id:row.id,lane:'main'}))};
 const model={ready:true,privateMode:false,switching:false,desktopId:desk,state:initial,classicTabId:'',viewRequest:0,focusPane:'',focusAI:false,locale:'ru',mode:'saved-preset',tree:L.preset(2),slots:{p1:original[0].id,p2:original[1].id}};
 function requestLayout(){if(layoutAt===Infinity)layoutAt=now+100;}
 const renderer=vm.createContext({m:model,document,$:selector=>document.querySelector(selector),N:{
  async extensions(action,args){assert.equal(action,'open-page');assert.equal(args.id,'installed-owned-id');registry.set(id,page);trace.push({phase:'main-record',at:now});return{id:options.otherTab?'original-one':id,desk};},
  browser(action){assert.equal(action,'state');trace.push({phase:'state-request',at:now});return new Promise(resolve=>{stateResolve=resolve;});},
  async window(){throw Error('Unexpected native window mutation');}
 },tab:id=>model.state.tabs.find(tab=>tab.id===id),desktopUI:{close(){}},renderTree(){renderer.syncView();requestLayout();},applySide:requestLayout,requestLayout,renderAISites(){},save(){},restorePane(){throw Error('Unexpected pane restore');},setStatus(){},switchDesktop(){throw Error('Unexpected desktop switch');},
  busy:false,statePending:false,privateMode:()=>false,install:{},store:{},status:{dataset:{}},modal:{open:false},renderStorePage(){},render(){},copy:()=>({error:'extension open failed'}),list:{querySelectorAll:()=>[]}
 });
 vm.runInContext(receiver+'\nconst stateReceiver=createStateReceiver(m);stateReceiver.init(m.state,m.desktopId);\n'+viewFunctions+'\nconst placeTab='+placeTab+';\n'+pinRun,renderer);
 renderer.MouseTest={model,renderTree:renderer.renderTree,renderAISites:renderer.renderAISites,applySide:renderer.applySide,requestLayout,save(){}};
 async function advance(ms){
  now+=ms;
  if(stateResolve&&now>=(options.stateAt??50)){
   const resolve=stateResolve;stateResolve=null;
   resolve({desktopId:options.foreignDesk?'foreign-desk':desk,snapshot:{epoch:options.foreignEpoch?'foreign-epoch':'owned-epoch',revision:2},tabs:[...initial.tabs,{id,lane:options.sideLane?'side':'main'}]});
   trace.push({phase:'state-reply',at:now});
  }
  if(now>=(options.loadAt??75)&&options.loading!==true){page.loading=false;page.error=options.loadError?'owned load failed':null;}
  await flush();
  if(layoutAt<=now){
   layoutAt=Infinity;
   const ids=model.classicTabId?[model.classicTabId]:Object.values(model.slots);
   for(const value of registry.values()){value.visible=ids.includes(value.id);if(value.visible)value.bounds={x:ids.indexOf(value.id)*400,y:0,width:400,height:600};}
   trace.push({phase:'native-layout',at:now,ids:[...ids]});
  }
 }
 const until=vm.runInNewContext('('+wait+')',{deadline,performance:{now:()=>now},sleep:advance,name:'features637-write'});
 const fixtureAPI={async js(script){return plain(vm.runInContext(script,renderer));},async until(...args){assert.equal(args.length,2,'No wait timeout override');return until(...args);},frame:()=>advance(32)};
 const geometry={contentBounds:{width:1200,height:800}};
 const setLayout=vm.runInNewContext('('+layout+')',{assert,require,JSON,bank:{active:desk},js:fixtureAPI.js,until:fixtureAPI.until,frame:fixtureAPI.frame,geometry,recordGeometry:async()=>{},nativeState:r=>({...r.page.bounds,bounds:r.page.bounds}),pageRegion:{top:78,height:34},containsRect:vm.runInNewContext('('+contains+')')});
 fixtureAPI.setLayout=async records=>{layouts.push({at:now,ids:Array.from(records,row=>row.id)});return setLayout(records);};
 const click=async selector=>{
  assert.equal(selector,'#return-to-grid');assert.equal(button.hidden,false);assert.equal(model.classicTabId,id);
  clicks.push({selector,at:now});
  if(options.clickError)throw options.clickError;
  if(!options.keepClassic)await renderer.returnToGrid();
  if(options.staleGridDOM)document.body.dataset.viewMode='classic';
 };
 const place=vm.runInNewContext('('+placement+')',{fixture:fixtureAPI,click,JSON});
 const opening=renderer.run('open-page',{id:'installed-owned-id'}).then(()=>{openingFinished=true;trace.push({phase:'renderer-open-complete',at:now});});
 await flush();
 assert.equal(registry.get(id),page);assert.ok(stateResolve,'The actual renderer waits for its browser state IPC after the main record exists');assert.equal(model.classicTabId,'');
 return{run:()=>place(record,original[1]),old:()=>fixtureAPI.setLayout([record,original[1]]),record,model,document,trace,clicks,layouts,opening,openingFinished:()=>openingFinished,now:()=>now,deadline,original};
}

test('the previous direct setLayout ordering is overwritten by the real deferred extension placeTab continuation',async()=>{
 const f=await fixture();
 await assert.rejects(f.old(),/Mouse631 features637-write timeout: native split panes appear/);
 assert.equal(f.openingFinished(),true);assert.equal(f.model.classicTabId,f.record.id);assert.equal(f.document.body.dataset.viewMode,'classic');
 assert.equal(f.record.page.visible,true);assert.equal(f.original[1].page.visible,false);assert.deepEqual(f.clicks,[]);
 assert.ok(f.trace.find(row=>row.phase==='state-reply').at>f.layouts[0].at);
});

for(const times of [{stateAt:50,loadAt:75},{stateAt:100,loadAt:25}])test('extension waits for both public renderer completion and native loading before one grid return '+JSON.stringify(times),async()=>{
 const f=await fixture(times),page=f.record.page,wc=page.view.webContents;
 await f.run();await f.opening;
 assert.equal(f.openingFinished(),true);assert.equal(f.clicks.length,1);assert.equal(f.clicks[0].selector,'#return-to-grid');assert.ok(f.clicks[0].at>=Math.max(times.stateAt,times.loadAt));
 assert.ok(f.trace.find(row=>row.phase==='renderer-open-complete').at<=f.clicks[0].at);
 assert.deepEqual(f.layouts,[{at:f.clicks[0].at,ids:[f.record.id,f.original[1].id]}]);
 assert.equal(f.model.classicTabId,'');assert.equal(f.model.viewRequest,2);assert.equal(f.model.mode,'saved-preset');
 assert.equal(f.document.body.dataset.viewMode,'grid');assert.equal(f.document.documentElement.dataset.viewMode,'grid');
 assert.equal(f.record.page,page);assert.equal(f.record.page.view.webContents,wc);assert.equal(page.visible,true);assert.equal(f.original[1].page.visible,true);assert.ok(f.now()<f.deadline);
});

for(const [name,options]of Object.entries({missingReply:{stateAt:Infinity},otherTab:{otherTab:true},foreignDesk:{foreignDesk:true},foreignEpoch:{foreignEpoch:true},sideLane:{sideLane:true},loading:{loading:true},loadError:{loadError:true},wrongURL:{wrongURL:true},destroyed:{destroyed:true}}))test('extension opening rejects '+name+' without a grid click or forced layout',async()=>{
 const f=await fixture(options);
 await assert.rejects(f.run(),/Mouse631 features637-write timeout: managed extension public opening completes/);
 assert.deepEqual(f.clicks,[]);assert.deepEqual(f.layouts,[]);assert.ok(f.now()>=f.deadline&&f.now()<f.deadline+25);
});

for(const options of [{keepClassic:true},{staleGridDOM:true}])test('a click without the exact renderer grid readback cannot proceed '+JSON.stringify(options),async()=>{
 const f=await fixture(options);
 await assert.rejects(f.run(),/Mouse631 features637-write timeout: managed extension returned to saved grid/);
 assert.equal(f.clicks.length,1);assert.deepEqual(f.layouts,[]);assert.ok(f.now()>=f.deadline&&f.now()<f.deadline+25);
});

test('the existing native click failure is propagated once without a forced grid or layout',async()=>{
 const error=new Error('637 trusted click #return-to-grid'),f=await fixture({clickError:error});
 await assert.rejects(f.run(),actual=>actual===error);assert.equal(f.clicks.length,1);assert.deepEqual(f.layouts,[]);assert.equal(f.model.classicTabId,f.record.id);
});
