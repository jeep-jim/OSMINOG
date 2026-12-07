'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),A=require('./mouse/appearance.js'),schema=require('./mouse-sync-schema.cjs'),sync=require('./mouse-config-sync.cjs'),{create}=require('./mouse/chrome-glass.js');
const target=()=>{const values=new Map();return{dataset:{theme:'dark'},style:{getPropertyValue:key=>values.get(key)||'',setProperty:(key,value)=>values.set(key,value),removeProperty:key=>values.delete(key)}};};
const memory=()=>{const values=new Map();return{getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};};
test('Glass persists independently from colors, survives reload and remains private in incognito',()=>{
 const storage=memory(),node=target();let value=A.update(A.DEFAULTS,A.changeSurface(A.DEFAULTS,'dark','top',{color:'#C50A83',opacity:100}),{storage,target:node}).settings;
 const surfaces=structuredClone(value.surfaces);value=A.update(value,{glass:{top:true,bottom:true}},{storage,target:node}).settings;
 assert.equal(A.themeChoice('dark',value),'glass');assert.deepEqual(value.surfaces,surfaces);assert.deepEqual(A.read(storage),value);assert.match(A.glassCSS(value,'dark','top'),/0\.72\)/);
 const saved=storage.getItem(A.KEY);const privateValue=A.update(value,{glass:{top:false,bottom:true}},{storage,target:node,privateMode:true}).settings;
 assert.deepEqual(A.glassSettings(privateValue),{top:false,bottom:true});assert.equal(storage.getItem(A.KEY),saved);
 const normal=A.update(value,{glass:{top:false,bottom:false}},{storage,target:node}).settings;assert.equal(normal.glass,undefined);assert.deepEqual(normal.surfaces,surfaces);
});
test('invalid material values are refused before changing saved settings or native input',()=>{
 const storage=memory(),node=target();storage.setItem(A.KEY,'preserve');
 for(const glass of [true,[],{top:1,bottom:true},{top:true},{top:true,bottom:false,source:'remote'},{top:false,bottom:'false'}])assert.throws(()=>A.update(A.DEFAULTS,{glass},{storage,target:node}));
 assert.equal(storage.getItem(A.KEY),'preserve');
 assert.throws(()=>schema.appearance({...A.DEFAULTS,glass:{top:true,bottom:true}}));
 assert.deepEqual(schema.appearance({...A.DEFAULTS,glass:{top:true,bottom:false}},{local:true}).glass,{top:true,bottom:false});
});
test('native material stays local while the existing sync document remains compatible and incoming colors preserve it',()=>{
 const local={mouseAppearance:{...A.DEFAULTS,glass:{top:true,bottom:true}},quadroPreferences:{theme:'dark'}};
 const wire=sync.exportWorkspace(local);assert.equal(wire.appearance.glass,undefined);schema.validateSyncState(wire);
 wire.appearance.whiteTone=90;const imported=sync.importWorkspace(local,wire);
 assert.equal(imported.mouseAppearance.whiteTone,90);assert.deepEqual(imported.mouseAppearance.glass,{top:true,bottom:true});assert.deepEqual(imported.quadroPreferences.appearance,imported.mouseAppearance);
 assert.equal(sync.exportWorkspace(imported).appearance.glass,undefined);
});
function fixture(platform='darwin'){
 let changed;const calls=[],pending=[],node=target(),model={theme:'dark',locale:'en',appearance:{...A.DEFAULTS,glass:{top:true,bottom:true}}},failures=[];
 const ui=create({N:{platform,theme:(theme,flags)=>new Promise(resolve=>{calls.push({theme,flags});pending.push(resolve);}),onMaterial:fn=>changed=fn},model,document:{documentElement:node},onFailure:text=>failures.push(text)});
 const state=(flags={top:true,bottom:true},reduced=false)=>({theme:'dark',colorScheme:'dark',requested:flags,effective:reduced?{top:false,bottom:false}:flags,reducedTransparency:reduced,material:!reduced&&(flags.top||flags.bottom)?(platform==='win32'?'acrylic':'under-window'):null});
 return{ui,model,node,calls,pending,failures,state,emit:value=>changed(value)};
}
for(const platform of ['darwin','win32']) test('late native material replies cannot restore stale bars, while OS reduced transparency preserves the requested choice'+' · '+platform,async()=>{
 const f=fixture(platform),first=f.ui.sync();f.model.appearance.glass={top:false,bottom:true};const second=f.ui.sync();
 f.pending[1](f.state({top:false,bottom:true}));await second;f.pending[0](f.state());await first;
 assert.equal(f.node.dataset.glassTop,'false');assert.equal(f.node.dataset.glassBottom,'true');
 f.emit(f.state({top:false,bottom:true},true));assert.equal(f.node.dataset.nativeGlass,'false');assert.equal(f.node.dataset.reducedTransparency,'true');assert.deepEqual(f.model.appearance.glass,{top:false,bottom:true});
 f.emit(f.state({top:false,bottom:true}));assert.equal(f.node.dataset.nativeGlass,'true');assert.equal(f.node.dataset.glassBottom,'true');assert.equal(f.failures.length,0);
});
for(const platform of ['darwin','win32']) test('missing or inconsistent native material never paints simulated glass as a successful result'+' · '+platform,async()=>{
 const f=fixture(platform),run=f.ui.sync();f.pending[0](true);await run;assert.equal(f.node.dataset.nativeGlass,'false');assert.equal(f.failures.length,1);
 const before=structuredClone(f.model.materialState);assert.equal(f.ui.apply({...f.state(),material:null}),false);assert.deepEqual(f.model.materialState,before);
 assert.equal(f.ui.apply({...f.state(),reducedTransparency:true}),false);assert.equal(f.node.dataset.glassTop,'false');
});

test('Windows rejects a Mac material report and keeps its saved colors during opaque fallback',async()=>{
 const f=fixture('win32'),run=f.ui.sync();const value={...f.state(),effective:{top:false,bottom:false},material:null,highContrast:false};f.pending[0](value);await run;
 assert.equal(f.node.dataset.nativeGlass,'false');assert.equal(f.failures.length,0);assert.deepEqual(f.model.appearance.glass,{top:true,bottom:true});
 assert.equal(f.ui.apply({...f.state(),material:'under-window'}),false);assert.equal(f.ui.apply({...f.state(),highContrast:true}),false);assert.equal(f.node.dataset.nativeGlass,'false');
 f.emit(f.state());assert.equal(f.node.dataset.nativeGlass,'true');assert.equal(f.model.materialState.material,'acrylic');
});

function nativeThemeFixture({base='light',top=false,bottom=false,privateMode=false,platform='win32',version='6.0.64',clickMs=80,phaseRemaining=Infinity,change,receiptChange,readChange}={}){
 const fs=require('node:fs'),vm=require('node:vm'),browser=fs.readFileSync(require.resolve('./mouse/browser.js'),'utf8'),node=target(),storage=memory(),rows=[],clicks=[],waits=[];
 let now=1000,reads=0;node.dataset.theme=base;
 const model={theme:base,appearance:{...A.DEFAULTS,glass:{top,bottom}},privateMode,focusAI:false,ready:false};
 const document={documentElement:node,querySelectorAll:()=>[],querySelector:()=>({})};
 const noop=()=>{},ui={sync:noop,close:noop},context=vm.createContext({m:model,MouseTest:{model},document,N:{platform:'win32',appearance:async()=>{}},
  MouseAppearance:{...A,apply:value=>A.apply(value,node),update:(previous,changes,options)=>A.update(previous,changes,{...options,storage,target:node})},
  roomSurfaceUI:ui,settingsUI:ui,toneUI:ui,roomTabsUI:ui,chromeControls:null,glassUI:{sync:async()=>{}},requestLayout:noop,save:noop,setStatus:message=>{throw Error(message);}});
 const sourceFunction=(begin,end)=>{const start=browser.indexOf(begin),finish=browser.indexOf(end,start);assert.ok(start>=0&&finish>start);return browser.slice(start,finish);};
 // These are the actual shipped action, setTheme and appearance mutations,
 // not a second implementation of the three-state UI cycle.
 vm.runInContext(sourceFunction('function setAppearance(','\n function controlSettings(')+'\n'+sourceFunction('function setTheme(','\n function renderUpdate(')+'\n'+sourceFunction('async function action(','\n document.querySelectorAll(\'[data-action]\')'),context);
 const module={exports:{}};
 new Function('require','module','process','Date',fs.readFileSync(require.resolve('./mouse-664-windows-native-theme.cjs'),'utf8'))(require,module,{platform,pid:2468},{now:()=>now});
 const read=async script=>{reads++;const value=structuredClone(vm.runInContext(script,context));return readChange?readChange(value,reads):value;};
 const click=async selector=>{
  assert.equal(selector,'#theme-button');clicks.push({selector,planned:structuredClone(rows.at(-1)?.plan),at:now});now+=clickMs;
  if(change)await change(context,clicks.length);else await vm.runInContext('action("theme")',context);
  const result={selector,pid:2468,source:'User32',at:now,point:{x:40,y:50},events:[{type:'click',trusted:true,matches:true}]};receiptChange?.(result);return result;
 };
 const until=async(check,label,ms)=>{waits.push({label,ms});if(await check())return;now+=ms;assert.equal(await check(),true,'Native theme acknowledgement did not arrive');};
 const options={app:{getVersion:()=>version},read,click,until,record:row=>rows.push(row),phase:'write',label:'native-theme-regression',remainingMs:()=>phaseRemaining};
 return{rows,clicks,waits,context,node,model,read,nativeOptions:options,action:()=>vm.runInContext('action("theme")',context),select:(theme,extra={})=>module.exports.select(theme,{...options,...extra}),time:()=>now,advance:ms=>{now+=ms;},readCount:()=>reads};
}
test('Windows64 native theme selection follows the actual shipped cycle from every base/material state',async()=>{
 for(const base of ['light','dark'])for(const top of [false,true])for(const bottom of [false,true])for(const requested of ['light','dark']){
  const f=nativeThemeFixture({base,top,bottom}),value=await f.select(requested);
  assert.equal(value.ok,true);assert.deepEqual(value.after,{theme:requested,domTheme:requested,choice:requested,glass:{top:false,bottom:false}});
  assert.equal(value.transitions.length,value.plan.length);assert.equal(f.clicks.length,value.plan.length);assert.ok(f.clicks.length<=3);
  for(const click of f.clicks)assert.deepEqual(click.planned,value.plan,'The complete plan exists before the first posted input');
  if(base===requested&&top!==bottom)assert.equal(f.clicks.length,3,'Partial glass needs the complete fixed cycle');
  if(base===requested&&!top&&!bottom)assert.equal(f.clicks.length,0,'An already exact opaque choice needs no input');
  assert.equal(f.model.theme,requested);assert.equal(f.node.dataset.theme,requested);
 }
});
test('the old one-click light-to-dark assumption reaches real glass and leaves the base theme light',async()=>{
 const f=nativeThemeFixture();await f.action();
 assert.equal(f.model.theme,'light');assert.deepEqual(A.glassSettings(f.model.appearance),{top:true,bottom:true});assert.equal(A.themeChoice(f.model.theme,f.model.appearance),'glass');
 assert.notEqual(f.model.theme,'dark');
 const fixed=nativeThemeFixture(),result=await fixed.select('dark');assert.deepEqual(result.plan.map(state=>state.choice),['glass','dark']);
});
test('an undelivered or unexpected native transition fails once without extra clicks or a new plan',async()=>{
 const missing=nativeThemeFixture({change:async()=>{}});await assert.rejects(missing.select('dark'),/deadline|acknowledgement/);assert.equal(missing.clicks.length,1);assert.equal(missing.rows[0].ok,false);
 const wrong=nativeThemeFixture({change:async context=>{await require('node:vm').runInContext('action("theme");action("theme")',context);}});
 await assert.rejects(wrong.select('dark'),/outside its planned native transition/);assert.equal(wrong.clicks.length,1);assert.equal(wrong.rows[0].transitions.length,1);
});
test('wrong PID, untrusted delivery and a different control are refused before the next planned input',async()=>{
 for(const alter of [row=>{row.pid++;},row=>{row.events[0].trusted=false;},row=>{row.events[0].matches=false;},row=>{row.source='DOM';},row=>{row.selector='#other';}]){
  const f=nativeThemeFixture({receiptChange:alter});await assert.rejects(f.select('dark'),/actual owned native button click/);assert.equal(f.clicks.length,1);assert.equal(f.rows[0].ok,false);
 }
});
test('native theme selection includes input and read time in the original aggregate and phase deadlines',async()=>{
 const f=nativeThemeFixture({clickMs:6000});await assert.rejects(f.select('dark'),/original aggregate deadline/);assert.equal(f.clicks.length,2);assert.equal(f.waits[0].ms,4000);assert.equal(f.rows[0].budgetMs,10000);
 const phase=nativeThemeFixture({clickMs:80,phaseRemaining:120});await assert.rejects(phase.select('dark'),/original aggregate deadline/);assert.equal(phase.clicks.length,2);assert.equal(phase.waits[0].ms,40);
 const slowRead=nativeThemeFixture({readChange:value=>{slowRead.advance(10000);return value;}});await assert.rejects(slowRead.select('dark'),/original aggregate deadline/);assert.equal(slowRead.clicks.length,0);
 const workspace=nativeThemeFixture();const row=await workspace.select('dark',{budgetMs:12000});assert.equal(row.budgetMs,12000);assert.ok(workspace.waits.every(wait=>wait.ms<=12000));
});
test('inconsistent model/document/material observations never become a successful theme receipt',async()=>{
 for(const change of [value=>({...value,domTheme:'dark'}),value=>({...value,choice:'glass'}),value=>({...value,glass:{top:'false',bottom:false}})]){
  const f=nativeThemeFixture({readChange:change});await assert.rejects(f.select('dark'));assert.equal(f.clicks.length,0);assert.equal(f.rows[0].ok,false);
 }
});
test('the helper keeps current private routing and never changes the preserved normal model',async()=>{
 const f=nativeThemeFixture(),normal=f.model;await f.select('dark');const saved=structuredClone(normal);
 const privateModel={...structuredClone(normal),privateMode:true,theme:'light',appearance:{...A.DEFAULTS,glass:{top:true,bottom:false}}};
 f.context.m=privateModel;f.context.MouseTest.model=privateModel;f.node.dataset.theme='light';const value=await f.select('light',{phase:'read',label:'private-current-document'});
 assert.equal(value.phase,'read');assert.equal(value.plan.length,3);assert.deepEqual(normal,saved);assert.equal(privateModel.theme,'light');assert.deepEqual(A.glassSettings(privateModel.appearance),{top:false,bottom:false});
});
test('the native helper is limited to the current Windows package before any read or input',async()=>{
 for(const options of [{platform:'darwin'},{platform:'linux'},{version:'6.0.56'}]){const f=nativeThemeFixture(options);await assert.rejects(f.select('dark'));assert.equal(f.readCount(),0);assert.equal(f.clicks.length,0);}
 const f=nativeThemeFixture();await assert.rejects(f.select('dark',{budgetMs:20000}));assert.equal(f.readCount(),0);
});

function captureThemeRouteFixture(options={}){
 const fs=require('node:fs'),vm=require('node:vm'),f=nativeThemeFixture(options),saved=[],observed=[],legacyClicks=[],stop=Error('Reached unchanged native capture geometry');
 const parent=fs.readFileSync(require.resolve('./mouse-664-windows-retained-636-retained-smoke.cjs'),'utf8'),shared=fs.readFileSync(require.resolve('./mouse-634-capture-corners.cjs'),'utf8'),module={exports:{}};
 const html=fs.readFileSync(require.resolve('./mouse/index.html'),'utf8'),footer=html.match(/<footer\b[^>]*\bid="statusbar"[^>]*>([\s\S]*?)<\/footer>/);
 assert.ok(footer);assert.match(footer[1],/<button\b(?=[^>]*\bid="theme-button")(?=[^>]*\bdata-action="theme")[^>]*>/,'The footer selector remains an existing alias of the current native theme button');
 new Function('require','module',shared)(id=>id==='electron'?{nativeImage:{}}:id==='node:fs/promises'?{writeFile:async(name,bytes)=>saved.push({name,value:JSON.parse(bytes)})}:require(id),module);
 vm.runInContext('MouseTest.capture={isOpen:()=>false};MouseTest.setTheme=setTheme',f.context);
 const fixture={records:[{id:'owned'}],until:async(check,label,ms=10000)=>{try{return await f.nativeOptions.until(check,label,ms);}catch(error){error.message=label+': '+error.message;throw error;}},frame:async()=>{},js:async script=>{
  if(script.startsWith('(function captureReadback(')){observed.push({theme:f.model.theme,glass:A.glassSettings(f.model.appearance)});throw stop;}
  return f.read(script);
 }};
 const click=async selector=>{
  if(selector==='#statusbar [data-action="theme"]'){
   legacyClicks.push(selector);await f.action();return{selector,source:options.platform==='darwin'?'CGEvent':options.platform==='linux'?'XTest':'User32',events:[{type:'click',trusted:true,matches:true}]};
  }
  return f.nativeOptions.click(selector);
 };
 const facts={themeSequences:f.rows},app={getVersion:()=>options.version||'6.0.64'},platform=options.platform||'win32';
 const declaration=parent.match(/^ const selectCaptureTheme=.*;$/m)?.[0],invocation=parent.match(/^   facts\.captureCorners=await stage\('capture-rounded-corners'.*;$/m)?.[0];
 assert.ok(declaration&&invocation,'The actual retained owner must opt in its current native theme callback');
 const select=new Function('process','app','fixture','click','facts','started','budgetMs','Date','require',declaration+'\nreturn selectCaptureTheme;')({platform},app,fixture,click,facts,1000,240000,{now:f.time},id=>{assert.equal(id,'./mouse-664-windows-native-theme.cjs');return{select:(value,extra)=>f.select(value,extra)};});
 const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
 const invoke=new AsyncFunction('facts','stage','require','win','browser','globalCapture','overlayGate','fixture','click','screenCapture','targets','selectCaptureTheme',invocation);
 const run=(selected=select)=>invoke(facts,async(_name,work)=>work(),id=>{assert.equal(id,'./mouse-634-capture-corners.cjs');return module.exports;},{},{},{},{blocked:false},fixture,click,()=>{throw Error('Capture started before geometry validation');},[{id:'owned'}],selected);
 // Exercise both real scene-selection prefixes without inventing a successful
 // screenshot or bypassing a production selector. The full-entry tests above
 // stop at the unchanged geometry boundary; pixels remain an installed gate.
 const begin=shared.indexOf("   const scene={theme,stage:'before'};"),end=shared.indexOf('   assert.equal(overlayGate.blocked,false)',begin);assert.ok(begin>=0&&end>begin);
 const selectScene=new AsyncFunction('theme','facts','fixture','click','selectTheme',shared.slice(begin,end)+'\nreturn scene;');
 return{f,select,run,scene:(theme,selected=select)=>selectScene(theme,{scenes:[]},fixture,click,selected),saved,observed,legacyClicks,stop,facts};
}
test('the actual current636 owner selects its opaque capture theme before any native geometry or pixels',async()=>{
 for(const [options,clicks]of [[{base:'dark'},1],[{base:'light',top:true},3],[{base:'light'},0]]){
  const r=captureThemeRouteFixture(options);await assert.rejects(r.run(),error=>error===r.stop);
  assert.equal(r.f.clicks.length,clicks);assert.deepEqual(r.legacyClicks,[]);assert.deepEqual(r.observed,[{theme:'light',glass:{top:false,bottom:false}}]);
  const selection=r.f.rows[0],scene=r.saved[0].value.scenes[0];assert.equal(selection.label,'636-capture-corners');assert.equal(selection.phase,'write');assert.equal(selection.budgetMs,10000);assert.equal(selection.pid,2468);
  assert.deepEqual(scene.themeSelection,selection);assert.equal(scene.themeInput,undefined);assert.equal(selection.ok,true);
 }
});
test('shared capture waits for the opted-in native selection and never validates pixels after a refused receipt',async()=>{
 const r=captureThemeRouteFixture({base:'dark'});let release;const gate=new Promise(resolve=>{release=resolve;});
 const pending=r.run(async theme=>{await gate;return r.select(theme);}).then(()=>null,error=>error);
 await new Promise(setImmediate);assert.deepEqual(r.observed,[]);assert.equal(r.f.clicks.length,0);release();assert.equal(await pending,r.stop);assert.equal(r.observed.length,1);
 const denied=captureThemeRouteFixture({base:'dark',receiptChange:row=>{row.pid++;}});await assert.rejects(denied.run(),/actual owned native button click/);
 assert.equal(denied.observed.length,0);assert.equal(denied.f.clicks.length,1);assert.equal(denied.f.rows[0].ok,false);assert.equal(denied.saved[0].value.scenes[0].themeSelection,undefined);
});
test('the existing footer alias enters real glass from light, while both current capture scenes reach their requested opaque themes',async()=>{
 const old=captureThemeRouteFixture({base:'light'});await assert.rejects(old.scene('dark',null),/634 capture theme dark/);
 assert.deepEqual(old.legacyClicks,['#statusbar [data-action="theme"]']);assert.equal(old.f.model.theme,'light');assert.deepEqual(A.glassSettings(old.f.model.appearance),{top:true,bottom:true});assert.equal(old.f.waits.at(-1).ms,10000);
 const fixed=captureThemeRouteFixture({base:'light'}),light=await fixed.scene('light'),dark=await fixed.scene('dark');
 assert.equal(light.themeSelection.plan.length,0);assert.deepEqual(dark.themeSelection.plan.map(state=>state.choice),['glass','dark']);assert.equal(fixed.f.clicks.length,2);assert.deepEqual(fixed.legacyClicks,[]);
 assert.equal(dark.themeSelection,fixed.f.rows[1]);assert.equal(fixed.f.model.theme,'dark');assert.equal(fixed.f.node.dataset.theme,'dark');assert.deepEqual(A.glassSettings(fixed.f.model.appearance),{top:false,bottom:false});
});
test('the capture opt-in keeps other platforms and retained versions on their unchanged legacy route',async()=>{
 for(const options of [{platform:'darwin'},{platform:'linux'},{platform:'win32',version:'6.0.56'}]){
  const r=captureThemeRouteFixture({...options,base:'dark'});assert.equal(r.select,null);await assert.rejects(r.run(),error=>error===r.stop);
  assert.deepEqual(r.legacyClicks,['#statusbar [data-action="theme"]']);assert.equal(r.f.rows.length,0);assert.equal(r.f.clicks.length,0);assert.equal(r.saved[0].value.scenes[0].themeSelection,undefined);
  assert.equal(r.saved[0].value.scenes[0].themeInput.selector,'#statusbar [data-action="theme"]');
 }
});
