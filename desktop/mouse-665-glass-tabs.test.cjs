'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assertTabs,points,cssColor,ditherByte,paintColor,assertPixels}=require('./mouse-665-glass-tabs.cjs');
const clone=value=>structuredClone(value);
function tabs(){return[
 {index:0,active:true,hovered:false,background:'rgba(0, 0, 0, 0)',image:'linear-gradient(rgba(25, 37, 50, 0.16) 50%, rgba(0, 0, 0, 0) calc(100% - 1px))',
  alpha:0,opacity:1,backgroundRGBA:[0,0,0,0],paintRGBA:[25,37,50,41],fadeEndRGBA:[0,0,0,0],origin:'padding-box',borderTop:1,borderBottom:1,bounds:{x:10,y:4,width:200,height:32},foreground:[]},
 {index:1,active:false,hovered:false,background:'rgba(25, 37, 50, 0.16)',image:'none',alpha:41/255,opacity:1,backgroundRGBA:[25,37,50,41]}
 ];}
function proof(tab,scale=1,scrim=null){
 const value={viewport:{width:300,height:60},paint:{width:300*scale,height:60*scale},scrim,samples:{}},height=tab.bounds.height-tab.borderTop-tab.borderBottom,color=paintColor(tab,scrim);
 for(const [key,point]of Object.entries(points(tab,value.viewport,value.paint.width,value.paint.height))){
  const y=(point.y+.5)/scale-tab.bounds.y-tab.borderTop,factor=Math.max(0,Math.min(1,(height-1-y)/(height-1-height*.5))),alpha=tab.paintRGBA[3]/255*factor,under=[50,60,70,180];
  const outAlpha=Math.round((alpha+under[3]/255*(1-alpha))*255);
  const actual=[...color.map((n,i)=>Math.round((n*alpha+under[i]*under[3]/255*(1-alpha))*255/outAlpha)),outAlpha];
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
  for(const key of ['upper','fade','lower','bottom']){const bad=clone(row.tabPaint);bad.samples[key].actual[0]+=5;assert.throws(()=>assertPixels(tab,bad),/fade color/);}
 }
});
test('the fixed Skia dither LUT repeats every eight device pixels without changing alpha or tolerance',()=>{
 assert.equal(ditherByte({x:160,y:28}),10/255-.5);
 assert.equal(ditherByte({x:160,y:32}),2/255-.5);
 let sum=0;for(let y=0;y<8;y++)for(let x=0;x<8;x++){const value=ditherByte({x,y});assert.equal(value,ditherByte({x:x+8,y:y+16}));assert.ok(Math.abs(value)<.5);sum+=value;}
 assert.ok(Math.abs(sum)<1e-12);
});
