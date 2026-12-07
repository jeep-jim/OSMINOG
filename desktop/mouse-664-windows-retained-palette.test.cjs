'use strict';
// Controlled regression fixtures, never installed-app or native-display proof.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(process.env.MOUSE_PALETTE_TEST_SOURCE||__dirname),load=name=>require(path.join(root,name)),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const A=load('mouse/appearance.js'),H=load('mouse-638-feedback-helpers.cjs');
const CURRENT={light:{hex:'#D8D8D8',rgb:[216,216,216]},dark:{hex:'#354357',rgb:[53,67,87]}};
const helpers=[['mouse-smoke-seam-palette.cjs',['6.0.37','6.0.38','6.0.44','6.0.46','6.0.47','6.0.56']],['mouse-664-windows-retained-smoke-seam-palette.cjs',['6.0.37','6.0.38','6.0.44','6.0.46','6.0.47','6.0.64']]];
const plain=value=>JSON.parse(JSON.stringify(value));
const target=theme=>({dataset:{theme,platform:'win32'},style:{values:new Map(),getPropertyValue(name){return this.values.get(name)||'';},setProperty(name,value){this.values.set(name,value);},removeProperty(name){this.values.delete(name);}}});

test('only an explicit exact Windows64 identity selects the current neutral workspace palette',()=>{
 for(const [name,modern]of helpers){
  const {paletteForVersion}=load(name);
  for(const version of [undefined,'6.0.29','6.0.36','6.0.37','6.0.38','6.0.44','6.0.46','6.0.47','6.0.56','6.0.64','6.0.640','6.0.64-beta']){
   const old={light:{hex:'#c7cfdf',rgb:[199,207,223]},dark:modern.includes(version)?{hex:'#354357',rgb:[53,67,87]}:{hex:'#43536b',rgb:[67,83,107]}};
   for(const platform of [undefined,'darwin','linux','win32'])assert.deepEqual(paletteForVersion(version,platform),platform==='win32'&&version==='6.0.64'?CURRENT:old,name+' '+version+' '+platform);
   assert.deepEqual(paletteForVersion(version),old,'Omitted platform preserves historical one-argument callers');
  }
 }
});

test('the independent default palette agrees with actual appearance code for white tone0,25,100',()=>{
 for(const paneMode of ['rounded','square'])for(const [whiteTone,text]of [[0,'#A0A0A0'],[25,'#B8B8B8'],[100,'#FFFFFF']])for(const theme of ['light','dark']){
  const value={paneMode,whiteTone},before=JSON.stringify(value),node=target(theme);A.apply(value,node);
  assert.equal(JSON.stringify(value),before);assert.equal(node.dataset.surfaceWorkspace,undefined);
  assert.equal(node.style.getPropertyValue('--text-primary'),text);
  assert.equal(A.getSurface(value,theme,'workspace',{platform:'win32'}).color,CURRENT[theme].hex);
  if(theme==='light')assert.equal(node.style.getPropertyValue('--mouse-grid-seam'),'#D8D8D8');
  for(const [name]of helpers)assert.deepEqual(load(name).paletteForVersion('6.0.64','win32')[theme],CURRENT[theme]);
 }
});

test('temperature and explicit workspace colors remain production settings, not neutral fixture constants',()=>{
 for(const [temperature,hex]of [[0,'#D8D8D8'],[25,'#D8D5D0'],[100,'#D8CAB8']]){
  const value={whiteTone:25,tones:{whiteTemperature:temperature}},node=target('light');A.apply(value,node);
  assert.equal(node.style.getPropertyValue('--mouse-grid-seam'),hex);
  assert.equal(A.getSurface(value,'light','workspace',{platform:'win32'}).color,hex);
 }
 for(const theme of ['light','dark'])for(const mode of ['solid','gradient']){
  const workspace={mode,color:'#112233',endColor:'#556677',angle:90,opacity:100},value={whiteTone:0,tones:{whiteTemperature:100},surfaces:{[theme]:{workspace}}},before=JSON.stringify(value),node=target(theme);A.apply(value,node);
  assert.equal(JSON.stringify(value),before);assert.equal(node.dataset.surfaceWorkspace,'custom');
  assert.deepEqual(A.getSurface(value,theme,'workspace',{platform:'win32'}),workspace);
  assert.equal(node.style.getPropertyValue('--mouse-grid-seam'),mode==='solid'?'#112233':'#334455');
 }
});

test('actual retained callers pass the measured application platform to both palette helpers',()=>{
 const cases=[
  ['mouse-634-download-widget-smoke.cjs','const lineRGB=paletteForVersion', 'lineRGB',{facts:{version:'6.0.64',platform:'win32'},snapshot:{theme:'light'}}],
  ['mouse-634-focused-chrome-smoke.cjs','const line=paletteForVersion','line',{facts:{version:'6.0.64',platform:'win32'},state:{theme:'dark'}}],
  ['mouse-664-windows-retained-629-ui-smoke.cjs','const PALETTE=paletteForVersion','PALETTE',{app:{getVersion:()=> '6.0.64'},process:{platform:'win32'}}]
 ];
 for(const [name,start,variable,scope]of cases){
  const source=read(name);new vm.Script(source,{filename:name});const at=source.indexOf(start);assert.ok(at>=0&&source.indexOf(start,at+1)===-1);
  const statement=source.slice(at,source.indexOf(';',at)+1),calls=[],value=vm.runInNewContext(statement+variable,{...scope,paletteForVersion:(...args)=>{calls.push(args);return CURRENT;}});
  assert.deepEqual(calls,[['6.0.64','win32']]);assert.deepEqual(plain(value),variable==='PALETTE'?CURRENT:CURRENT[scope.snapshot?.theme||scope.state.theme].rgb);
 }
});

async function actualGridCapture({platform='win32',version='6.0.64',theme='light',seam='#D8D8D8'}={}){
 const records=Array.from({length:8},(_,i)=>({id:'tab-'+(i+1),index:i+1})),panes=records.map((r,i)=>({id:'p'+(i+1),tabId:r.id,bounds:{x:10+i*166,y:10,width:160,height:160},slot:{x:10+i*166,y:10,width:160,height:160},radius:12}));
 records.forEach((r,i)=>{r.native={tabId:r.id,visible:true,parentVisible:true,cachedVisible:true,attached:true,bounds:panes[i].slot};});
 const state={theme,seam,appearance:{paneMode:'rounded',whiteTone:100},gap:6,radius:12,panes,dividers:panes.slice(0,7).map((p,i)=>({path:String(i),axis:'x',bounds:{x:p.bounds.x+160,y:10,width:6,height:160}}))},facts={grid:[]},captures=[];
 const colorFor=(index,part)=>[40+(index*47+part*101)%160,55+(index*71+part*37)%150,65+(index*29+part*83)%140];
 const scope={assert,app:{getVersion:()=>version},process:{platform},parkPointer:async()=>{},js:async expression=>{assert.equal(expression,'('+H.gridReadback.toString()+')()');return state;},gridReadback:H.gridReadback,assertGrid:H.assertGrid,rgb:H.rgb,colorFor,facts,win:{getContentBounds:()=>({width:1400,height:300})},save:async()=>{},capture:async(filename,options)=>{captures.push(options);return{filename};},fixture:{nativeState:r=>r.native,identity:async r=>({id:r.id}),pageJS:async r=>[0,1].map(part=>({id:part?'region-b':'region-a',bounds:{x:part?89.6:12.8,y:78,width:57.6,height:34},color:'rgb('+colorFor(r.index,part).join(', ')+')'}))}};
 const source=read('mouse-664-windows-retained-638-feedback-smoke.cjs'),start=source.indexOf(' async function gridCapture('),end=source.indexOf('\n async function drag(',start);assert.ok(start>=0&&end>start);
 const run=Function(...Object.keys(scope),'return ('+source.slice(start,end).trim()+')')(...Object.values(scope));await run(records,'unit-only');assert.equal(facts.grid.length,1);return captures[0].probes;
}

test('actual638 producer rejects the legacy light seam and retains every independent pixel target',async()=>{
 const probes=await actualGridCapture();assert.equal(probes.filter(p=>p.kind==='page').length,16);assert.equal(probes.filter(p=>p.kind==='seam').length,28);assert.ok(probes.length>=80);
 for(const probe of probes.filter(p=>p.kind!=='page'))assert.deepEqual(plain(probe.expectedRGB),[216,216,216]);
 await assert.rejects(actualGridCapture({seam:'#c7cfdf'}),/deep-equal/);
 const dark=await actualGridCapture({theme:'dark',seam:'#354357'});for(const probe of dark.filter(p=>p.kind!=='page'))assert.deepEqual(plain(probe.expectedRGB),[53,67,87]);
});

test('actual638 producer preserves non-Windows and nonexact-version palette decisions',async()=>{
 for(const options of [{platform:'darwin'},{platform:'linux'},{version:'6.0.64-beta'}]){
  const probes=await actualGridCapture({...options,seam:'#c7cfdf'});for(const probe of probes.filter(p=>p.kind!=='page'))assert.deepEqual(plain(probe.expectedRGB),[199,207,223]);
  await assert.rejects(actualGridCapture({...options,seam:'#D8D8D8'}),/deep-equal/);
 }
});
