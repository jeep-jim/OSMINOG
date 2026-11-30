'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const helpers={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse-631-smoke-helpers.cjs'),'utf8'),{module:helpers,require:name=>name.startsWith('node:')?require(name):{},setTimeout,clearTimeout});
const smoke={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse-624-smoke.cjs'),'utf8'),{module:smoke,require:name=>name.startsWith('node:')?require(name):name==='./mouse-631-smoke-helpers.cjs'?helpers.exports:name==='./mouse-smoke-hit-target.cjs'?require(name):{}});
const bounds={x:8,y:33,width:1008,height:668};
const readySample=()=>({leftFullscreen:true,fullscreen:false,maximized:false,bounds:{...bounds},renderer:{focusPane:'',focusAI:false,settingsOpen:true,dialog:{open:true,hidden:false}}});
test('624 settings rejects renderer-ready states until the native fullscreen exit and restored bounds agree',()=>{
 const changes=[s=>{s.leftFullscreen=false;},s=>{s.fullscreen=true;},s=>{s.maximized=true;},s=>{s.bounds={x:0,y:0,width:1024,height:768};},s=>{s.bounds.x++;},s=>{s.bounds.y++;},s=>{s.bounds.width++;},s=>{s.bounds.height++;},s=>{s.renderer.focusPane='p3';},s=>{s.renderer.focusAI=true;},s=>{s.renderer.settingsOpen=false;},s=>{s.renderer.dialog.open=false;},s=>{s.renderer.dialog.hidden=true;}];
 for(const change of changes){const barrier=smoke.exports.settingsRestoreBarrier(bounds),sample=readySample();change(sample);for(let i=0;i<8;i++){const state=barrier(sample);assert.equal(state.ready,false);assert.equal(state.stable,0);}}
});
test('624 settings needs six consecutive restored observations and restarts the count when native geometry moves',()=>{
 const barrier=smoke.exports.settingsRestoreBarrier(bounds);
 for(let i=1;i<6;i++){const state=barrier(readySample());assert.equal(state.ready,false);assert.equal(state.stable,i);}
 const moving=readySample();moving.bounds.width=1024;const reset=barrier(moving);assert.equal(reset.ready,false);assert.equal(reset.stable,0);
 for(let i=1;i<=6;i++){const state=barrier(readySample());assert.equal(state.ready,i===6);assert.equal(state.stable,i);}
 const stale=readySample();stale.renderer.focusPane='p3';assert.equal(barrier(stale).ready,false);
});
test('624 overlay compatibility is restricted to the exact Mac47 runtime',()=>{
 for(const platform of ['darwin','win32','linux'])for(const version of ['6.0.46','6.0.47','6.0.48',undefined]){
  assert.equal(smoke.exports.settingsOverlay47(platform,version),platform==='darwin'&&version==='6.0.47');
 }
});
test('624 explicit restore still requires six native exit samples with Settings closed',()=>{
 const barrier=smoke.exports.settingsRestoreBarrier(bounds,{settingsOpen:false}),sample=readySample();
 sample.renderer.settingsOpen=false;sample.renderer.dialog.open=false;
 for(let i=1;i<=6;i++)assert.equal(barrier(sample).ready,i===6);
 for(const change of [s=>{s.leftFullscreen=false;},s=>{s.fullscreen=true;},s=>{s.bounds.width++;},
  s=>{s.renderer.focusPane='p3';},s=>{s.renderer.settingsOpen=true;},s=>{s.renderer.dialog.open=true;}]){
  const bad=structuredClone(sample);change(bad);assert.equal(barrier(bad).ready,false);assert.equal(barrier(bad).stable,0);
 }
 // The retained default continues to demand the old open-Settings state.
 assert.equal(smoke.exports.settingsRestoreBarrier(bounds)(sample).ready,false);
});
function overlaySample(open=false){
 return{bounds:{x:0,y:0,width:1600,height:900},contentBounds:{x:0,y:0,width:1600,height:900},normal:{...bounds},
  fullscreen:true,maximized:false,leftFullscreen:false,
  renderer:{viewport:{width:1600,height:900},timeOrigin:1000,focusPane:'p3',focusAI:false,settingsOpen:open,
   settingsOverlayEnabled:true,dialog:{open,hidden:false}},
  pages:[{tabId:'owned-page',webContentsId:31,navigationEpoch:2,bounds:{x:2,y:70,width:600,height:700},
   viewBounds:{x:0,y:0,width:600,height:700},clipBounds:{x:2,y:70,width:600,height:700},visible:false,parentVisible:false,attached:false,
   document:{identity:.123,timeOrigin:500,viewport:{width:600,height:700}}}]};
}
test('624 Settings overlay requires unchanged native window, renderer and every guest before open and close',()=>{
 for(const open of [true,false]){
  smoke.exports.assertSettingsOverlayUnchanged(overlaySample(),overlaySample(open),open);
  const changes=[s=>{s.fullscreen=false;},s=>{s.leftFullscreen=true;},s=>{s.maximized=true;},s=>{s.bounds.x++;},
   s=>{s.contentBounds.height--;},s=>{s.normal.width++;},s=>{s.renderer.viewport.width--;},s=>{s.renderer.timeOrigin++;},
   s=>{s.renderer.focusPane='';},s=>{s.renderer.focusAI=true;},s=>{s.renderer.settingsOverlayEnabled=false;},
   s=>{s.renderer.settingsOpen=!open;},s=>{s.renderer.dialog.open=!open;},s=>{s.renderer.dialog.hidden=true;},
   s=>{s.pages[0].webContentsId++;},s=>{s.pages[0].navigationEpoch++;},s=>{s.pages[0].viewBounds.height--;},
   s=>{s.pages[0].clipBounds.x++;},s=>{s.pages[0].visible=true;},s=>{s.pages[0].attached=true;},
   s=>{s.pages[0].document.viewport.width--;},s=>{s.pages[0].document.identity++;},s=>{s.pages[0].document.timeOrigin++;},s=>{s.pages=[];}];
  for(const change of changes){const bad=overlaySample(open);change(bad);assert.throws(()=>smoke.exports.assertSettingsOverlayUnchanged(overlaySample(),bad,open));}
 }
 const absent=overlaySample();absent.pages=[];assert.throws(()=>smoke.exports.assertSettingsOverlayUnchanged(absent,{...absent,renderer:{...absent.renderer,settingsOpen:true,dialog:{open:true,hidden:false}}},true));
});
test('624 closes the unchanged47 overlay before exactly one ordinary native restore action',async()=>{
 const actions=[],snapshots=[];let open=true;
 await smoke.exports.closeSettingsOverlayAndRestore(overlaySample(),{
  snapshot:async()=>overlaySample(open),snapshots,closed:()=>!open,
  until:async(check,label,...extra)=>{assert.deepEqual(extra,[]);assert.equal(label,'browser settings closes');assert.equal(await check(),true);},
  click:async(selector,label)=>{actions.push({selector,label});if(label==='close-settings')open=false;else assert.equal(open,false);}
 });
 assert.deepEqual(actions,[{selector:'#settings-dialog [data-close-dialog]',label:'close-settings'},
  {selector:'.pane[data-pane="p3"] [data-pane-action="fullscreen"]',label:'restore-focused-pane'}]);
 assert.equal(snapshots.length,2);assert.equal(snapshots[0].fullscreen,true);assert.equal(snapshots[1].fullscreen,true);
});
test('624 does not restore or repeat input after a changed overlay or a failed native restore',async()=>{
 for(const failure of ['open-geometry','close-viewport','native-restore']){
  const calls=[],snapshots=[],original=Error('owned native restore failed');let open=true;
  await assert.rejects(smoke.exports.closeSettingsOverlayAndRestore(overlaySample(),{
   snapshots,closed:()=>!open,until:async check=>assert.equal(await check(),true),
   snapshot:async()=>{const sample=overlaySample(open);if(failure==='open-geometry'&&open)sample.bounds.width--;if(failure==='close-viewport'&&!open)sample.pages[0].document.viewport.width--;return sample;},
   click:async(_selector,label)=>{calls.push(label);if(label==='close-settings')open=false;else throw original;}
  }),error=>failure==='native-restore'?error===original:!!error);
  assert.deepEqual(calls,failure==='open-geometry'?[]:failure==='close-viewport'?['close-settings']:['close-settings','restore-focused-pane']);
 }
});
test('624 failed diagnostic read/write retains the original input error, while required success proof errors reject',async()=>{
 const original=Error('actual native click failed'),write=Error('proof write failed'),errors=[];
 await assert.rejects(async()=>{try{throw original;}finally{await smoke.exports.settingsDiagnostic(()=>Promise.reject(write),'save failed click',original,errors);}},error=>error===original);
 assert.equal(errors.length,1);assert.equal(errors[0].message,write.message);
 await assert.rejects(smoke.exports.settingsDiagnostic(()=>Promise.reject(write),'save successful click'),error=>error===write);
});
test('624 hung diagnostics terminate at the existing1500ms bound and a required hung proof still fails',{timeout:5000},async()=>{
 const original=Error('actual receipt timeout'),errors=[];
 const results=await Promise.allSettled([smoke.exports.settingsDiagnostic(()=>new Promise(()=>{}),'failure renderer snapshot',original,errors),smoke.exports.settingsDiagnostic(()=>new Promise(()=>{}),'required proof write')]);
 assert.equal(results[0].status,'fulfilled');assert.match(results[0].value.error,/1500 ms/);assert.equal(errors.length,1);
 assert.equal(results[1].status,'rejected');assert.match(results[1].reason.message,/1500 ms/);
});
function snapshotRenderer(selector,state='visible'){
 const targetBounds={x:554,y:322,width:125,height:28,left:554,top:322,right:679,bottom:350},dialogBounds={x:480,y:160,width:360,height:400},queries=[];
 const target={ownerDocument:null,parentElement:null,disabled:false,tagName:'BUTTON',className:'',getBoundingClientRect:()=>targetBounds,getClientRects:()=>[targetBounds],matches:()=>false,contains:node=>node===target};
 const dialog={open:true,hidden:false,getBoundingClientRect:()=>dialogBounds,querySelector:name=>name==='.dialog-content'?{scrollTop:17}:null};
 const document={defaultView:{innerWidth:1008,innerHeight:668,getComputedStyle:()=>({pointerEvents:'auto',visibility:state==='hidden'?'hidden':'visible',display:'block',opacity:'1'})},querySelector:name=>{queries.push(name);return name==='#settings-dialog'?dialog:name===selector&&state!=='missing'?target:null;},elementFromPoint:()=>target};target.ownerDocument=document;
 return{queries,targetBounds,context:{document,innerWidth:1008,innerHeight:668,performance:{now:()=>1234,timeOrigin:100000},MouseTest:{model:{focusPane:'',focusAI:false,settingsOpen:true}}}};
}
for(const selector of ['#settings-button','#settings-dialog [data-close-dialog]']){
 test('624 actual serialized snapshot resolves '+selector+' without ambient main-process variables',()=>{
  const fixture=snapshotRenderer(selector);assert.equal(Object.hasOwn(fixture.context,'selector'),false);
  const snapshot=vm.runInNewContext(smoke.exports.settingsSnapshotScript(selector),fixture.context);
  assert.equal(snapshot.target.selector,selector);assert.equal(snapshot.target.hit.ready,true);assert.equal(snapshot.target.hit.x,617);assert.equal(snapshot.target.hit.y,336);
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot.target.bounds)),{x:554,y:322,width:125,height:28});
  assert.equal(snapshot.at,1234);assert.equal(snapshot.timeOrigin,100000);assert.equal(snapshot.viewport.width,1008);assert.equal(snapshot.viewport.height,668);
  assert.equal(snapshot.focusPane,'');assert.equal(snapshot.focusAI,false);assert.equal(Object.hasOwn(snapshot,'agentOpen'),false);assert.equal(Object.hasOwn(snapshot,'agentHidden'),false);assert.equal(snapshot.settingsOpen,true);
  assert.equal(snapshot.dialog.open,true);assert.equal(snapshot.dialog.hidden,false);assert.equal(snapshot.dialog.scrollTop,17);assert.deepEqual(fixture.queries,['#settings-dialog',selector]);
 });
 test('624 actual serialized snapshot preserves '+selector+' when its target is missing or hidden',()=>{
  for(const state of ['missing','hidden']){
   const fixture=snapshotRenderer(selector,state),snapshot=vm.runInNewContext(smoke.exports.settingsSnapshotScript(selector),fixture.context);
   assert.equal(snapshot.target.selector,selector);assert.equal(snapshot.target.hit.ready,false);assert.equal(snapshot.target.hit.reason,state==='missing'?'missing':'hidden or disabled');
   if(state==='missing')assert.equal(snapshot.target.bounds,null);else assert.equal(snapshot.target.bounds.width,125);
   assert.equal(snapshot.settingsOpen,true);assert.equal(snapshot.dialog.open,true);
  }
 });
}
