'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assertTabs,points,cssColor,ditherByte,premulBytes,assertPixels}=require('./mouse-665-glass-tabs.cjs');
const clone=value=>structuredClone(value);
// Encode integer compositor storage as straight RGBA8 without using the reader.
const encodePixel=(channels,alpha)=>[...channels.map(value=>Math.floor((510*value+alpha)/(2*alpha))),alpha];
function storedChannels(rgba){
 return rgba.slice(0,3).map(channel=>{
  const matches=Array.from({length:rgba[3]+1},(_,n)=>n).filter(n=>Math.floor((510*n+rgba[3])/(2*rgba[3]))===channel);
  assert.equal(matches.length,1);return matches[0];
 });
}
function tabs(){return[
 {index:0,active:true,hovered:false,background:'rgba(0, 0, 0, 0)',image:'linear-gradient(rgba(25, 37, 50, 0.16) 50%, rgba(0, 0, 0, 0) calc(100% - 1px))',
  alpha:0,opacity:1,backgroundRGBA:[0,0,0,0],paintRGBA:[25,37,50,41],fadeEndRGBA:[0,0,0,0],origin:'padding-box',borderTop:1,borderBottom:1,bounds:{x:10,y:4,width:200,height:32},foreground:[]},
 {index:1,active:false,hovered:false,background:'rgba(25, 37, 50, 0.16)',image:'none',alpha:41/255,opacity:1,backgroundRGBA:[25,37,50,41]}
 ];}
function proof(tab,scale=1,scrim=null){
 const value={viewport:{width:300,height:60},paint:{width:300*scale,height:60*scale},scrim,samples:{}},height=tab.bounds.height-tab.borderTop-tab.borderBottom;
 for(const [key,point]of Object.entries(points(tab,value.viewport,value.paint.width,value.paint.height))){
  const y=(point.y+.5)/scale-tab.bounds.y-tab.borderTop,factor=Math.max(0,Math.min(1,(height-1-y)/(height-1-height*.5))),alpha=.16*factor,under=encodePixel([35,42,49],180);
  const outAlpha=Math.round((alpha+under[3]/255*(1-alpha))*255);
  const stored=[25,37,50].map((n,i)=>Math.round(n*alpha*(scrim ? .5 : 1)+[35,42,49][i]*(1-alpha)));
  const actual=encodePixel(stored,outAlpha);
  value.samples[key]={point,actual,under};
 }
 return value;
}
test('the retained660 installed helper reproduces the exact65 alpha failure before any native-material inspection',async()=>{
 const raw=tabs(),pageState={width:600,height:500,scrollX:0,scrollY:160,token:'owned',marker:'owned'};
 const page={bounds:{x:0,y:40,width:600,height:500},view:{webContents:{id:9,executeJavaScript:async code=>code.startsWith('({width:')?pageState:true},getBounds:()=>({x:0,y:40,width:600,height:500}),getVisible:()=>true}};
 const legacy=require('./mouse-660-glass-smoke.cjs')({mode:'read',win:{},page,js:async code=>code.includes('context.getImageData')?raw:{state:{},dataset:{}},click:async()=>{},until:async fn=>fn(),nativeInput:{testMaterial(){assert.fail('The old alpha assertion fails first');}},output:'/unused',marker:'owned',report:{}});
 await assert.rejects(legacy.startup({mouseAppearance:{glass:{top:true,bottom:true}}}),/Each visible top tab uses a translucent Glass tint/);
 assertTabs(raw);
});
test('foreground observations avoid visible close/title controls and refuse an obstructed tab',()=>{
 const tab=tabs()[0],viewport={width:300,height:60};tab.foreground=[{kind:'element',bounds:{x:193,y:7,width:14,height:14}},{kind:'text',bounds:{x:40,y:12,width:120,height:14}}];
 const point=points(tab,viewport,300,60).upper;assert.ok(point.x<191&&point.x>162);
 tab.foreground=[{kind:'element',bounds:tab.bounds}];assert.throws(()=>points(tab,viewport,300,60),/clear of title/);
});
test('paint composition includes the actual Settings scrim above the tab without widening tolerance',()=>{
 const tab=tabs()[0],scrim={background:'rgba(0, 0, 0, 0.5)',rgba:[0,0,0,128],image:'none',opacity:1,position:'fixed',top:'0px',right:'0px',bottom:'0px',left:'0px',backdrop:'none'};
 const value=proof(tab,1,scrim);assertPixels(tab,value);
 const wrong=clone(value);wrong.scrim=null;assert.throws(()=>assertPixels(tab,wrong),/fade color/);
 wrong.scrim={...scrim,backdrop:'blur(6px)'};assert.throws(()=>assertPixels(tab,wrong));
});
test('65 distinguishes an active midpoint fade from inactive translucent cards without dimming foreground',()=>{
 const value=tabs();assertTabs(value);
 for(const change of [v=>v[0].image=v[0].image.replace('50%','40%'),v=>v[0].image='none',v=>v[0].alpha=.5,
  v=>v[0].fadeEndRGBA=[0,0,0,1],v=>v[0].paintRGBA=[255,255,255,41],v=>v[1].alpha=1,v=>v[1].image=value[0].image,v=>v[1].opacity=.5,v=>v[0].active=false]){
  const bad=clone(value);change(bad);assert.throws(()=>assertTabs(bad));
 }
});
test('actual paint samples obey the same midpoint and transparent last row at DPR1 and DPR2',()=>{
 for(const scale of [1,2]){const tab=tabs()[0],value=proof(tab,scale);assertPixels(tab,value);assert.deepEqual(value.samples.bottom.actual,value.samples.bottom.under);
  for(const key of ['upper','fade','lower','bottom']){const bad=clone(value);bad.samples[key].actual[3]-=8;assert.throws(()=>assertPixels(tab,bad));}
  const misplaced=clone(value);misplaced.samples.fade.point.y++;assert.throws(()=>assertPixels(tab,misplaced));
  const flat=clone(value);flat.samples.bottom.actual=clone(value.samples.upper.actual);assert.throws(()=>assertPixels(tab,flat));
 }
});
test('65 native entry uses its successor while the65 package excludes its test modules',()=>{
 const fs=require('node:fs'),path=require('node:path'),build=require('./mouse665-build.cjs');
 assert.ok(build.files.includes('mouse-665-*.cjs')&&build.files.includes('!mouse-665-*.test.cjs'));
 const source=fs.readFileSync(path.join(__dirname,'mouse-665-ui-smoke.cjs'),'utf8');assert.match(source,/require\('\.\/mouse-665-glass-smoke\.cjs'\)/);assert.doesNotMatch(source,/require\('\.\/mouse-660-glass-smoke\.cjs'\)/);
});
test('Source8 and Source9 original failure samples retain the one-byte bound with device-coordinate dithering',()=>{
 const raw=require('../tools/fixtures/mouse665-glass-source8-source9.json');
 assert.deepEqual(raw.cases.map(row=>row.sourceNumber),[8,9]);
 for(const row of raw.cases){
  const tab=row.tabs.find(tab=>tab.active);assertTabs(row.tabs);assertPixels(tab,row.tabPaint);
  assert.deepEqual(tab.paintRGBA,[25,31,44,41],'Original low-alpha Canvas readback remains unchanged');
  const exact=cssColor(tab.image.match(/(color\(srgb [^)]+\))/)[1]);assert.ok(Math.abs(exact[1]-33)<.001);assert.equal(exact[3],40.800000000000004);
  // A real beyond-bound paint change still fails; these historical samples
  // exercise the observer and do not convert either failed run to acceptance.
  for(const key of ['upper','fade','lower','bottom']){const bad=clone(row.tabPaint),sample=bad.samples[key],stored=storedChannels(sample.actual);stored[0]+=5;sample.actual=encodePixel(stored,sample.actual[3]);assert.throws(()=>assertPixels(tab,bad),/fade color/);}
 }
});
test('Source15 original complete scrim PNGs replay at the unchanged four coordinates and one-byte bound',()=>{
 const raw=require('../tools/fixtures/mouse665-glass-source15-scrim.json'),{createHash}=require('node:crypto'),{decodePNG,pixel}=require('./mouse-660-avatar-pixels.cjs');
 assert.equal(raw.original.source.sha,'2c7708b3149533c07d11645795cb6e005ec77911');
 assert.equal(raw.original.source.runId,'48010608593');assert.equal(raw.original.source.attempt,'1');assert.equal(raw.original.passed,false);
 assert.deepEqual(raw.original.conditions,{top:true,bottom:false});assert.equal(raw.original.failure.message,'fade actual fade color differs');
 const value=raw.case.tabPaint,tab=raw.case.tabs.find(row=>row.active),expected={
  paint:[164564,'98d2c0bf86993c21594f9050b2b39922b4c5a8723aaa051a284c1fb024e0eb66'],
  under:[164364,'3c6179aa9fb70c19d0bcf72990ab1708ae1352e93d0cacd8addfa8db0a9ac258']};
 for(const phase of ['paint','under']){
  assert.equal(raw.pngs[phase].encoding,'base64');const bytes=Buffer.from(raw.pngs[phase].data,'base64'),image=decodePNG(bytes);
  assert.deepEqual([bytes.length,createHash('sha256').update(bytes).digest('hex')],expected[phase]);
  assert.deepEqual([value[phase].size,value[phase].sha256],expected[phase]);assert.deepEqual([image.width,image.height],[1024,678]);
  for(const sample of Object.values(value.samples))assert.deepEqual(pixel(image,sample.point.x,sample.point.y),sample[phase==='paint'?'actual':'under']);
 }
 assert.deepEqual(Object.values(value.samples).map(row=>row.point),[{x:160,y:12},{x:160,y:28},{x:160,y:32},{x:160,y:35}]);
 assertTabs(raw.case.tabs);assertPixels(tab,value);
 // The original failed run stays failed. This is a portable replay of its bytes.
 const sample=value.samples.fade,alpha=.16*13/30,source=(33.00006*alpha+(10/255-.5))*.5;
 const oldError=Math.abs(sample.actual[1]*217/255-(source+sample.under[1]*214/255*(1-alpha)));
 assert.ok(oldError>1&&oldError<1.07);
 assert.deepEqual(value.samples.bottom.actual,value.samples.bottom.under);
});
test('Source15 rejects changed visible color and alpha even with compatible integer PNG encodings',()=>{
 const raw=require('../tools/fixtures/mouse665-glass-source15-scrim.json'),tab=raw.case.tabs.find(row=>row.active);
 for(const key of ['upper','fade','lower','bottom']){
  const color=clone(raw.case.tabPaint),sample=color.samples[key],stored=storedChannels(sample.actual);stored[1]+=5;
  sample.actual=encodePixel(stored,sample.actual[3]);assert.throws(()=>assertPixels(tab,color),/fade color/);
  const alpha=clone(raw.case.tabPaint),changed=alpha.samples[key];changed.actual=encodePixel(storedChannels(changed.actual),changed.actual[3]-8);
  assert.throws(()=>assertPixels(tab,alpha),/fade alpha/);
 }
 const impossible=clone(raw.case.tabPaint);impossible.samples.fade.actual[1]=10;
 assert.throws(()=>assertPixels(tab,impossible),/no compatible integer premultiplied byte/);
});
test('Source15 zero-factor endpoint requires all four original RGBA bytes',async t=>{
 const raw=require('../tools/fixtures/mouse665-glass-source15-scrim.json'),tab=raw.case.tabs.find(row=>row.active);
 assert.deepEqual(raw.case.tabPaint.samples.bottom.actual,[7,8,13,214]);
 assert.deepEqual(raw.case.tabPaint.samples.bottom.actual,raw.case.tabPaint.samples.bottom.under);
 for(const [name,rgba]of [['one-premultiplied-byte',[7,10,13,214]],['one-alpha-byte',[7,8,13,215]]]){
  await t.test(name,()=>{
   const changed=clone(raw.case.tabPaint);changed.samples.bottom.actual=rgba;
   assert.doesNotThrow(()=>premulBytes(rgba));
   assert.throws(()=>assertPixels(tab,changed),/transparent endpoint/);
  });
 }
});
test('integer reconstruction accepts pinned ARM64 encoder boundaries and rejects impossible straight bytes',()=>{
 // Skia e8efd15f, src/opts/SkSwizzler_opts.inc: separate float32 operations,
 // then vcvtn nearest-even. This equation replay is not ARM64 execution.
 const f=Math.fround,even=value=>{const low=Math.floor(value);return value-low===.5?low+(low%2):Math.round(value);};
 const arm=(p,a)=>even(f(f(f(1/f(a*f(1/255)))*f(p*f(1/255)))*255));
 const fast=(p,a)=>Math.trunc(Math.min(255,f(f(p*f(255/a))+.5)));
 assert.equal(arm(1,6),42);assert.equal(arm(5,6),212);
 for(let a=1;a<=255;a++)for(let p=0;p<=a;p++)for(const encode of [arm,fast]){
  const c=encode(p,a);assert.deepEqual(premulBytes([c,c,c,a]),[p,p,p,a]);
 }
 for(const [rgba,stored]of [[[9,9,9,217],[8,8,8,217]],[[10,10,10,214],[8,8,8,214]],[[127,128,127,2],[1,1,1,2]],[[255,0,0,1],[1,0,0,1]],[[25,37,50,255],[25,37,50,255]],[[0,0,0,0],[0,0,0,0]]])assert.deepEqual(premulBytes(rgba),stored);
 for(const value of [[1,0,0,128],[1,0,0,1],[1,0,0,0],[true,0,0,255],[0,0,0,true],[0,0,0,256],[.5,0,0,255]])assert.throws(()=>premulBytes(value));
});
test('the fixed Skia dither LUT repeats every eight device pixels without changing alpha or tolerance',()=>{
 assert.equal(ditherByte({x:160,y:28}),10/255-.5);
 assert.equal(ditherByte({x:160,y:32}),2/255-.5);
 let sum=0;for(let y=0;y<8;y++)for(let x=0;x<8;x++){const value=ditherByte({x,y});assert.equal(value,ditherByte({x:x+8,y:y+16}));assert.ok(Math.abs(value)<.5);sum+=value;}
 assert.ok(Math.abs(sum)<1e-12);
});

// Additive site-color cases do not replace any retained neutral Glass check.
require('./mouse-665-tab-accent.test.cjs');
require('./mouse-665-site-accent-smoke.test.cjs');
