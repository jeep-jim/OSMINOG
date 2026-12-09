'use strict';
// Controlled regression fixtures, never installed-app or native-display proof.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(process.env.MOUSE_PALETTE_TEST_SOURCE||__dirname),load=name=>require(path.join(root,name)),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const A=load('mouse/appearance.js'),H=load('mouse-638-feedback-helpers.cjs');
const CURRENT={light:{hex:'#D8D8D8',rgb:[216,216,216]},dark:{hex:'#354357',rgb:[53,67,87]}};
const helpers=[['mouse-665-windows-retained-smoke-seam-palette.cjs',['6.0.37','6.0.38','6.0.44','6.0.46','6.0.47','6.0.65']]];
const plain=value=>JSON.parse(JSON.stringify(value));
const target=theme=>({dataset:{theme,platform:'win32'},style:{values:new Map(),getPropertyValue(name){return this.values.get(name)||'';},setProperty(name,value){this.values.set(name,value);},removeProperty(name){this.values.delete(name);}}});

test('only an explicit exact Windows65 identity selects the current neutral workspace palette',()=>{
 for(const [name,modern]of helpers){
  const {paletteForVersion}=load(name);
  for(const version of [undefined,'6.0.29','6.0.36','6.0.37','6.0.38','6.0.44','6.0.46','6.0.47','6.0.56','6.0.65','6.0.650','6.0.65-beta']){
   const old={light:{hex:'#c7cfdf',rgb:[199,207,223]},dark:modern.includes(version)?{hex:'#354357',rgb:[53,67,87]}:{hex:'#43536b',rgb:[67,83,107]}};
   for(const platform of [undefined,'darwin','linux','win32'])assert.deepEqual(paletteForVersion(version,platform),platform==='win32'&&version==='6.0.65'?CURRENT:old,name+' '+version+' '+platform);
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
  for(const [name]of helpers)assert.deepEqual(load(name).paletteForVersion('6.0.65','win32')[theme],CURRENT[theme]);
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
  ['mouse-634-download-widget-smoke.cjs','const lineRGB=paletteForVersion', 'lineRGB',{facts:{version:'6.0.65',platform:'win32'},snapshot:{theme:'light'}}],
  ['mouse-634-focused-chrome-smoke.cjs','const line=paletteForVersion','line',{facts:{version:'6.0.65',platform:'win32'},state:{theme:'dark'}}],
  ['mouse-665-windows-retained-629-ui-smoke.cjs','const PALETTE=paletteForVersion','PALETTE',{app:{getVersion:()=> '6.0.65'},process:{platform:'win32'}}]
 ];
 for(const [name,start,variable,scope]of cases){
  const source=read(name);new vm.Script(source,{filename:name});const at=source.indexOf(start);assert.ok(at>=0&&source.indexOf(start,at+1)===-1);
  const statement=source.slice(at,source.indexOf(';',at)+1),calls=[],value=vm.runInNewContext(statement+variable,{...scope,paletteForVersion:(...args)=>{calls.push(args);return CURRENT;}});
  assert.deepEqual(calls,[['6.0.65','win32']]);assert.deepEqual(plain(value),variable==='PALETTE'?CURRENT:CURRENT[scope.snapshot?.theme||scope.state.theme].rgb);
 }
});

async function actualGridCapture({platform='win32',version='6.0.65',theme='light',seam='#D8D8D8'}={}){
 const records=Array.from({length:8},(_,i)=>({id:'tab-'+(i+1),index:i+1})),panes=records.map((r,i)=>({id:'p'+(i+1),tabId:r.id,bounds:{x:10+i*166,y:10,width:160,height:160},slot:{x:10+i*166,y:10,width:160,height:160},radius:12}));
 records.forEach((r,i)=>{r.native={tabId:r.id,visible:true,parentVisible:true,cachedVisible:true,attached:true,bounds:panes[i].slot};});
 const state={theme,seam,appearance:{paneMode:'rounded',whiteTone:100},gap:6,radius:12,panes,dividers:panes.slice(0,7).map((p,i)=>({path:String(i),axis:'x',bounds:{x:p.bounds.x+160,y:10,width:6,height:160}}))},facts={grid:[]},captures=[];
 const colorFor=(index,part)=>[40+(index*47+part*101)%160,55+(index*71+part*37)%150,65+(index*29+part*83)%140];
 const scope={assert,app:{getVersion:()=>version},process:{platform},parkPointer:async()=>{},js:async expression=>{assert.equal(expression,'('+H.gridReadback.toString()+')()');return state;},gridReadback:H.gridReadback,assertGrid:H.assertGrid,rgb:H.rgb,colorFor,facts,win:{getContentBounds:()=>({width:1400,height:300})},save:async()=>{},capture:async(filename,options)=>{captures.push(options);return{filename};},fixture:{nativeState:r=>r.native,identity:async r=>({id:r.id}),pageJS:async r=>[0,1].map(part=>({id:part?'region-b':'region-a',bounds:{x:part?89.6:12.8,y:78,width:57.6,height:34},color:'rgb('+colorFor(r.index,part).join(', ')+')'}))}};
 const source=read('mouse-665-windows-retained-638-feedback-smoke.cjs'),start=source.indexOf(' async function gridCapture('),end=source.indexOf('\n async function drag(',start);assert.ok(start>=0&&end>start);
 const run=Function(...Object.keys(scope),'return ('+source.slice(start,end).trim()+')')(...Object.values(scope));await run(records,'unit-only');assert.equal(facts.grid.length,1);return captures[0].probes;
}

test('actual638 producer rejects the legacy light seam and retains every independent pixel target',async()=>{
 const probes=await actualGridCapture();assert.equal(probes.filter(p=>p.kind==='page').length,16);assert.equal(probes.filter(p=>p.kind==='seam').length,28);assert.ok(probes.length>=80);
 for(const probe of probes.filter(p=>p.kind!=='page'))assert.deepEqual(plain(probe.expectedRGB),[216,216,216]);
 await assert.rejects(actualGridCapture({seam:'#c7cfdf'}),/deep-equal/);
 const dark=await actualGridCapture({theme:'dark',seam:'#354357'});for(const probe of dark.filter(p=>p.kind!=='page'))assert.deepEqual(plain(probe.expectedRGB),[53,67,87]);
});

test('actual638 producer preserves non-Windows and nonexact-version palette decisions',async()=>{
 for(const options of [{platform:'darwin'},{platform:'linux'},{version:'6.0.65-beta'}]){
  const probes=await actualGridCapture({...options,seam:'#c7cfdf'});for(const probe of probes.filter(p=>p.kind!=='page'))assert.deepEqual(plain(probe.expectedRGB),[199,207,223]);
  await assert.rejects(actualGridCapture({...options,seam:'#D8D8D8'}),/deep-equal/);
 }
});

// Execute the installed focused caller's own import, target construction and
// pixel predicate. Electron image acquisition and native geometry are not run;
// the bitmap below is an explicitly modeled unit fixture using product paint.
const FOCUSED665='mouse-665-windows-retained-634-focused-chrome-smoke.cjs';
function focusedProbeProgram(source=read(FOCUSED665)){
 const imports=source.match(/^const \{paletteForVersion\}=require\('\.\/[^']+'\);$/gm);assert.equal(imports?.length,1);
 const begin=source.indexOf('async function capture('),body=source.indexOf('\n',begin)+1,end=source.indexOf('const result=',body);assert.ok(begin>=0&&body>begin&&end>body);
 const nativeRequire=name=>name==='electron'?{}:load(name.replace(/^\.\//,''));
 const targets=vm.runInNewContext(imports[0]+'\n(async function(facts,state,records,fixture,corners=true){\n'+source.slice(body,end)+'\nreturn expected;})',{assert,require:nativeRequire});
 const probeStart=source.indexOf('const probes=expected.map(',end),probeEnd=source.indexOf(',chromePairs=',probeStart);assert.ok(probeStart>end&&probeEnd>probeStart);
 const probes=vm.runInNewContext('(function(expected,bitmap,size,mapping,pixelAt,probeDelta){const source={mapping};'+source.slice(probeStart,probeEnd)+';return probes;})');
 const pixels=read('mouse-665-windows-retained-634-download-widget-smoke.cjs'),pixelStart=pixels.indexOf('function pixelAt('),pixelEnd=pixels.indexOf('\n\nfunction ownedDownloadURL(',pixelStart);assert.ok(pixelStart>=0&&pixelEnd>pixelStart);
 const sampler=vm.runInNewContext(pixels.slice(pixelStart,pixelEnd)+'\n({pixelAt,probeDelta})',{assert});
 return{targets,probes,sampler};
}
async function focusedUnitTargets(program,{theme='light',version='6.0.65',platform='win32',roundBottom=12,corners=true,background='rgb(243, 240, 232)'}={}){
 const record={id:'owned-unit-page'},bounds={x:10,y:12,width:100,height:80},state={theme,panels:[{tabId:record.id}],native:[{tabId:record.id,bounds,roundBottom}]};
 const fixture={pageJS:async(actual,expression)=>{assert.equal(actual,record);assert.equal(expression,'getComputedStyle(document.documentElement).backgroundColor');return background;}};
 const expected=await program.targets({version,platform},state,[record],fixture,corners);return plain(expected);
}
function modeledFocusedPixels(program,expected,workspaceRGB){
 const size={width:128,height:112},mapping={originX:0,originY:0,scaleX:1,scaleY:1},bitmap=Buffer.alloc(size.width*size.height*4);
 for(const probe of expected){const rgb=probe.kind==='native-bottom-corner'&&probe.roundBottom!==0?workspaceRGB:[243,240,232],at=(Math.floor(probe.point.y)*size.width+Math.floor(probe.point.x))*4;bitmap.set([rgb[2],rgb[1],rgb[0],255],at);}
 return{bitmap,size,mapping,probes:plain(program.probes(expected,bitmap,size,mapping,program.sampler.pixelAt,program.sampler.probeDelta))};
}
function productionWorkspaceRGB(theme){
 const settings={paneMode:'rounded',whiteTone:55},node=target(theme);A.apply(settings,node);
 const surface=A.getSurface(settings,theme,'workspace',{platform:'win32'}),rgb=surface.color.slice(1).match(/../g).map(value=>parseInt(value,16));
 assert.equal(surface.mode,'solid');assert.equal(surface.opacity,100);assert.deepEqual(rgb,CURRENT[theme].rgb);
 if(theme==='light')assert.equal(node.style.getPropertyValue('--mouse-grid-seam'),surface.color);
 const paint=load('mouse/room-surface.js').canonicalPaint(A,settings,theme,{platform:'win32'});
 assert.deepEqual(plain(paint.edge.map(stop=>stop.rgba)),[[...rgb,1],[...rgb,1]]);
 return rgb;
}
async function focusedDefaultContract(theme,source=read(FOCUSED665)){
 const program=focusedProbeProgram(source),expected=await focusedUnitTargets(program,{theme}),actual=productionWorkspaceRGB(theme),result=modeledFocusedPixels(program,expected,actual);
 assert.equal(expected.length,3);assert.equal(expected.filter(row=>row.kind==='native-bottom-corner').length,2);
 assert.ok(result.probes.every(row=>row.pass),'Focused Win65 target differs from actual default product paint: '+JSON.stringify({theme,actual,probes:result.probes.map(row=>({kind:row.kind,expected:row.expectedRGB,delta:row.maxChannelDelta,pass:row.pass}))}));
 assert.deepEqual(result.probes.map(row=>row.maxChannelDelta),[0,0,0]);return{program,expected,actual,result};
}

for(const theme of ['light','dark'])test('focused Win65 actual palette import matches production '+theme+' rounded corners',async()=>{
 await focusedDefaultContract(theme);
});

test('focused corner regression retains the exact old-import counterexample in both themes',async t=>{
 const currentImport="const {paletteForVersion}=require('./mouse-665-windows-retained-smoke-seam-palette.cjs');",oldImport="const {paletteForVersion}=require('./mouse-smoke-seam-palette.cjs');";
 const old=read(FOCUSED665).replace(currentImport,oldImport);
 assert.equal(require('node:crypto').createHash('sha256').update(old).digest('hex'),'6c7c0bbbd3797a6020ff34535ffa88198d8aa7ceb81b04e4743d53d1f56b19b8','The counterexample is the entire immutable old focused producer');
 for(const [theme,delta]of [['light',17],['dark',20]]){
  await assert.rejects(focusedDefaultContract(theme,old),/Focused Win65 target differs from actual default product paint/);
  const program=focusedProbeProgram(old),expected=await focusedUnitTargets(program,{theme}),result=modeledFocusedPixels(program,expected,productionWorkspaceRGB(theme));
  assert.deepEqual(result.probes.map(row=>row.maxChannelDelta),[delta,delta,0]);assert.deepEqual(result.probes.map(row=>row.pass),[false,false,true]);
  t.diagnostic(JSON.stringify({modeledOnly:true,theme,oldExpected:expected[0].expectedRGB,product:productionWorkspaceRGB(theme),maxChannelDelta:delta,tolerance:12}));
 }
});

test('focused expanded pages, Nora omission, sampling bounds and original twelve-channel limit remain strict',async()=>{
 const program=focusedProbeProgram();
 for(const theme of ['light','dark']){
  const expected=await focusedUnitTargets(program,{theme,roundBottom:0});assert.deepEqual(expected.map(row=>row.expectedRGB),Array.from({length:3},()=>[243,240,232]));
  assert.ok(modeledFocusedPixels(program,expected,[1,2,3]).probes.every(row=>row.pass));
  assert.deepEqual(await focusedUnitTargets(program,{theme,corners:false}),[]);
  const rounded=await focusedUnitTargets(program,{theme}),rgb=productionWorkspaceRGB(theme);
  assert.ok(modeledFocusedPixels(program,rounded,[rgb[0]-12,...rgb.slice(1)]).probes.every(row=>row.pass));
  const rejected=modeledFocusedPixels(program,rounded,[rgb[0]-13,...rgb.slice(1)]);assert.deepEqual(rejected.probes.map(row=>row.pass),[false,false,true]);
  const fixture=modeledFocusedPixels(program,rounded,rgb),bad=structuredClone(rounded);bad[0].point.x=fixture.size.width;
  assert.throws(()=>program.probes(bad,fixture.bitmap,fixture.size,fixture.mapping,program.sampler.pixelAt,program.sampler.probeDelta),/Probe is inside the actual captured content/);
  assert.throws(()=>program.probes(rounded,fixture.bitmap.subarray(4),fixture.size,fixture.mapping,program.sampler.pixelAt,program.sampler.probeDelta),/strictly equal/);
 }
 await assert.rejects(focusedUnitTargets(program,{background:'rgb(1, 2, 3)'}),/strictly equal/);
});

test('the unchanged generic focused caller and omitted or foreign palette owners retain historical decisions',async()=>{
 const historical=focusedProbeProgram(read('mouse-634-focused-chrome-smoke.cjs'));
 for(const theme of ['light','dark']){
  const current64=await focusedUnitTargets(historical,{theme,version:'6.0.64'});assert.deepEqual(current64[0].expectedRGB,CURRENT[theme].rgb);
  const legacy=await focusedUnitTargets(historical,{theme,version:'6.0.65'});assert.deepEqual(legacy[0].expectedRGB,theme==='light'?[199,207,223]:[67,83,107]);
  assert.equal(modeledFocusedPixels(historical,legacy,productionWorkspaceRGB(theme)).probes[0].pass,false);
 }
 const generic=load('mouse-smoke-seam-palette.cjs');
 for(const [version,platform]of [[undefined,undefined],['6.0.65',undefined],['6.0.65','darwin'],['6.0.65','linux'],['6.0.650','win32'],['6.0.65-beta','win32']])assert.deepEqual(generic.paletteForVersion(version,platform),{light:{hex:'#c7cfdf',rgb:[199,207,223]},dark:{hex:'#43536b',rgb:[67,83,107]}});
 assert.deepEqual(generic.paletteForVersion('6.0.56','win32'),{light:{hex:'#c7cfdf',rgb:[199,207,223]},dark:{hex:'#354357',rgb:[53,67,87]}});
});

function currentNewTabCollector(){
 const source=read('mouse-665-windows-retained-638-feedback-smoke.cjs'),start=source.indexOf('function newTabReadback(){');
 // An immutable parent executes its original imported collector for RED proof.
 return start<0?H.newTabReadback.toString():source.slice(start,source.indexOf('\n}',start)+2);
}
function startIconReadbackFixture(){
 // Actual current tile + icon constructors. DOM geometry and computed styles
 // are controlled here; native Windows paint remains the independent638 gate.
 const document=load('testfixtures/mouse-account-dom.cjs')(),make=(tag,cls,text)=>{const e=document.createElement(tag);e.className=cls||'';if(text!==undefined)e.textContent=text;return e;};
 Object.defineProperty(Object.getPrototypeOf(document.body),'classList',{get(){return{contains:name=>this.className.split(/\s+/).includes(name)};}});
 document.body.innerHTML='<main id="stage"><article class="pane active"><section class="home-page" data-background="aurora"><p class="home-welcome">New tab</p><h2 class="home-favorites-title">Favorites</h2></section></article></main>';
 const page=document.querySelector('.home-page');page.rect={x:0,y:0,width:300,height:350};
 const icons=load('mouse/start-icons.js').create({document,platform:'win32',request:async()=>''});
 const context={document,URL,make,button:(_text,_action,cls)=>make('button',cls),queueIcon:(item,box)=>icons.site(item,box),tr:(_ru,en)=>en,navigate(){},editBookmark(){}};
 const source=read('mouse/start.js'),start=source.indexOf(' function tile('),end=source.indexOf('\n function paintTabs(',start);assert.ok(start>=0&&end>start);
 const tile=vm.runInNewContext(source.slice(start,end)+'\ntile',context)({id:'owned-bookmark',url:'http://127.0.0.1:31001/page/1/',title:'Owned bookmark'},'p1');page.append(tile);
 const box=tile.querySelector('.home-site-icon'),svg=box.querySelector('svg'),circle=svg.querySelector('circle'),path=svg.querySelector('path');
 box.rect={x:20,y:70,width:52,height:52};svg.rect={x:32,y:82,width:28,height:28};
 circle.getBBox=()=>({x:3,y:3,width:18,height:18});path.getBBox=()=>({x:3,y:3,width:18,height:18});
 const labels=page.querySelectorAll('.home-welcome,.home-favorites-title,.home-site-label');labels.forEach((e,i)=>e.rect={x:20,y:10+i*24,width:180,height:18});
 document.createRange=()=>({selectNodeContents(e){this.element=e;},getBoundingClientRect(){return this.element.getBoundingClientRect();}});
 const style=e=>({display:'block',visibility:'visible',opacity:'1',fill:'none',fillOpacity:'1',stroke:'rgb(52, 71, 91)',strokeOpacity:'1',strokeWidth:'1.5px',color:e.className.includes('home-site-icon')?'rgb(52, 71, 91)':'rgb(255, 255, 255)',backgroundImage:'linear-gradient(rgb(48, 77, 95), rgb(77, 66, 110))',getPropertyValue:()=> '1',...e.computed});
 Object.assign(context,{getComputedStyle:style,MouseTest:{model:{theme:'light',appearance:{paneMode:'rounded',whiteTone:100}}}});
 const readback=(program=currentNewTabCollector())=>plain(vm.runInNewContext('('+program+')()',context));
 return{document,page,tile,box,svg,circle,path,labels,readback};
}

test('Windows65 retained new-tab readback includes the actual text-free inline globe fallback',()=>{
 const f=startIconReadbackFixture();assert.equal(f.box.textContent,'');assert.equal(f.box.querySelector('img'),null);
 assert.equal(f.svg.getAttribute('aria-hidden'),'true');assert.equal(f.circle.getAttribute('r'),'9');assert.match(f.path.getAttribute('d'),/^M3 12h18/);
 const before=f.readback(H.newTabReadback.toString()),after=f.readback();assert.equal(before.regions.filter(r=>r.kind==='icon').length,0);
 assert.deepEqual(after.regions.filter(r=>r.kind==='text'),before.regions);assert.equal(after.regions.filter(r=>r.kind==='icon').length,1);
 assert.deepEqual(after.regions.find(r=>r.kind==='icon'),{kind:'icon',className:'home-site-icon',text:'',bounds:f.box.rect,color:'rgb(52, 71, 91)'});
 for(const key of ['bounds','background','backgroundImage','theme','zoom','appearance'])assert.deepEqual(after[key],before[key]);
});

test('Windows65 new-tab SVG regions require visible geometry and actual fill or stroke',()=>{
 const mutations=[
  f=>f.svg.replaceChildren(),
  f=>f.svg.replaceChildren(Object.assign(f.document.createElement('title'),{textContent:'not a glyph'})),
  f=>{f.circle.getBBox=f.path.getBBox=()=>({x:0,y:0,width:0,height:0});},
  f=>{f.svg.rect.width=0;},
  f=>{f.svg.computed={display:'none'};},
  f=>{f.svg.computed={visibility:'hidden'};},
  f=>{f.svg.computed={opacity:'0'};},
  f=>{f.tile.computed={opacity:'0'};},
  f=>{f.tile.hidden=true;},
  f=>{f.box.rect.x=290;},
  f=>{for(const g of [f.circle,f.path])g.computed={fill:'none',stroke:'none'};},
  f=>{for(const g of [f.circle,f.path])g.computed={fill:'rgba(0, 0, 0, 0)',stroke:'transparent'};},
  f=>{for(const g of [f.circle,f.path])g.computed={fill:'rgb(1, 2, 3)',fillOpacity:'0',strokeOpacity:'0'};},
  f=>{for(const g of [f.circle,f.path])g.computed={strokeWidth:'0px'};},
  f=>{const defs=f.document.createElement('defs');defs.append(f.circle,f.path);f.svg.append(defs);}
 ];
 for(const [index,mutate]of mutations.entries()){const f=startIconReadbackFixture();mutate(f);assert.equal(f.readback().regions.filter(r=>r.kind==='icon').length,0,'nonpainted SVG case '+index);}
 for(const computed of [{fill:'rgb(52, 71, 91)',stroke:'none'},{fill:'rgb(0, 0, 0)',stroke:'none'},{fill:'none',stroke:'rgb(0, 0, 0)'},{fill:'none',stroke:'rgba(0, 0, 0, 1)'}]){
  const f=startIconReadbackFixture();for(const g of [f.circle,f.path])g.computed=computed;assert.equal(f.readback().regions.filter(r=>r.kind==='icon').length,1,JSON.stringify(computed));
 }
});

test('Windows65 collector preserves existing loaded images, text icons and clipped-region exclusions',()=>{
 for(const kind of ['image','text']){
  const f=startIconReadbackFixture();if(kind==='image'){const img=f.document.createElement('img');img.complete=true;img.naturalWidth=img.naturalHeight=32;f.box.replaceChildren(img);}else f.box.textContent='＋';
  const before=f.readback(H.newTabReadback.toString());assert.deepEqual(f.readback(),before);assert.equal(before.regions.filter(r=>r.kind==='icon').length,1);
  f.box.rect.y=340;assert.equal(f.readback().regions.filter(r=>r.kind==='icon').length,0);
 }
 const absent=startIconReadbackFixture();absent.document.body.replaceChildren();assert.equal(absent.readback(),null);
});
