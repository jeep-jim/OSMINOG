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
