'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assertTabs,points,paintColor,assertPixels}=require('./mouse-665-glass-tabs.cjs');
const clone=value=>structuredClone(value);
function tabs(){return[
 {index:0,active:true,hovered:false,background:'rgba(0, 0, 0, 0)',image:'linear-gradient(rgba(25, 37, 50, 0.16) 50%, rgba(0, 0, 0, 0) calc(100% - 1px))',
  alpha:0,opacity:1,backgroundRGBA:[0,0,0,0],paintRGBA:[25,37,50,41],fadeEndRGBA:[0,0,0,0],origin:'padding-box',borderTop:1,borderBottom:1,bounds:{x:10,y:4,width:200,height:32},foreground:[]},
 {index:1,active:false,hovered:false,background:'rgba(25, 37, 50, 0.16)',image:'none',alpha:41/255,opacity:1,backgroundRGBA:[25,37,50,41]}
 ];}
function proof(tab,scale=1,scrim=null){
 const value={viewport:{width:300,height:60},paint:{width:300*scale,height:60*scale},scrim,samples:{}},height=tab.bounds.height-tab.borderTop-tab.borderBottom,color=[25,37,50].map(n=>scrim?n*.5:n);
 for(const [key,point]of Object.entries(points(tab,value.viewport,value.paint.width,value.paint.height))){
  const y=(point.y+.5)/scale-tab.bounds.y-tab.borderTop,factor=Math.max(0,Math.min(1,(height-1-y)/(height-1-height*.5))),alpha=.16*factor,under=[50,60,70,180];
  const outAlpha=Math.round((alpha+under[3]/255*(1-alpha))*255);
  // The fixture represents an 8-bit compositor surface encoded as straight PNG.
  const actual=[...color.map((n,i)=>Math.round(Math.round(n*alpha+Math.round(under[i]*under[3]/255)*(1-alpha))*255/outAlpha)),outAlpha];
  if(factor===0)actual.splice(0,4,...under);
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
test('original failed native PNGs retain their fixed witnesses and one-byte compositor limit',()=>{
 const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
 const {decodePNG,pixel}=require('./mouse-660-avatar-pixels.cjs');
 const recorded=JSON.parse(fs.readFileSync(path.join(__dirname,'../tools/fixtures/mouse665-glass-quantization.json'),'utf8'));
 assert.equal(recorded.source,'50c75ef2f89255d0b113bad7c91be3b14a817415');assert.equal(recorded.nativeAcceptance,false);
 assert.equal(recorded.archiveSha256,'c3d3bcb6bb741937d58e7f7332de6da4617f064c362f3473881ec60c6d627a14');
 const tab=recorded.case.tabs.find(row=>row.active),value=recorded.case.tabPaint;
 for(const phase of ['paint','under']){
  const bytes=Buffer.from(recorded.pngs[phase],'base64');assert.equal(bytes.length,value[phase].size);assert.equal(createHash('sha256').update(bytes).digest('hex'),value[phase].sha256);
  const bitmap=decodePNG(bytes);assert.equal(bitmap.width,1024);assert.equal(bitmap.height,678);
  for(const sample of Object.values(value.samples))assert.deepEqual(pixel(bitmap,sample.point.x,sample.point.y),sample[phase==='paint'?'actual':'under']);
 }
 assert.deepEqual(points(tab,value.viewport,1024,678),{upper:{x:160,y:12},fade:{x:160,y:28},lower:{x:160,y:32},bottom:{x:160,y:35}});
 const row=value.samples.fade,a=41/255*((31-24.5)/15),oldError=Math.abs(row.actual[0]*row.actual[3]/255-(25*a+row.under[0]*row.under[3]/255*(1-a)));
 assert.ok(oldError>1,'The previous fractional reverse multiplication reproduces the actual native refusal');
 assertPixels(tab,value);
 const outlier=clone(value);outlier.samples.fade.actual[0]+=5;assert.throws(()=>assertPixels(tab,outlier),/actual fade color/);
 const bottom=clone(value);bottom.samples.bottom.actual[0]++;assert.throws(()=>assertPixels(tab,bottom),/exactly the unchanged transparent/);
});
test('65 native entry uses its successor while the65 package excludes its test modules',()=>{
 const fs=require('node:fs'),path=require('node:path'),build=require('./mouse665-build.cjs');
 assert.ok(build.files.includes('mouse-665-*.cjs')&&build.files.includes('!mouse-665-*.test.cjs'));
 const source=fs.readFileSync(path.join(__dirname,'mouse-665-ui-smoke.cjs'),'utf8');assert.match(source,/require\('\.\/mouse-665-glass-smoke\.cjs'\)/);assert.doesNotMatch(source,/require\('\.\/mouse-660-glass-smoke\.cjs'\)/);
});
