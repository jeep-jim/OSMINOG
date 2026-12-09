'use strict';
const assert=require('node:assert/strict');

// Compare actual opaque foreground only. Glass backgrounds can legitimately
// differ between renderer readback and the OS compositor; glyph ink cannot.
function matchForeground({reference,native,viewport,regions}){
 const bitmap=value=>assert.ok(value&&Number.isInteger(value.width)&&value.width>0&&Number.isInteger(value.height)&&value.height>0
  &&Buffer.isBuffer(value.data)&&value.data.length===value.width*value.height*4,'Complete actual bitmap required');
 bitmap(reference);bitmap(native);
 assert.ok(viewport&&Number.isFinite(viewport.width)&&viewport.width>0&&Number.isFinite(viewport.height)&&viewport.height>0);
 assert.ok(Array.isArray(regions)&&regions.length===2);
 const scale={referenceX:reference.width/viewport.width,referenceY:reference.height/viewport.height,nativeX:native.width/viewport.width,nativeY:native.height/viewport.height};
 assert.ok(Math.abs(scale.referenceX-scale.referenceY)<.00001&&Math.abs(scale.nativeX-scale.nativeY)<.00001,'Pixel scale must agree on both axes');
 const pixel=(image,x,y)=>{assert.ok(x>=0&&y>=0&&x<image.width&&y<image.height);const i=(y*image.width+x)*4;return[image.data[i+2],image.data[i+1],image.data[i],image.data[i+3]];};
 const close=(a,b,tolerance=2)=>a.slice(0,3).every((v,i)=>Math.abs(v-b[i])<=tolerance);
 const rows=regions.map(region=>{
  const {bounds:r,foreground:rgb}=region;
  assert.ok(r&&['x','y','width','height'].every(k=>Number.isFinite(r[k]))&&r.x>=0&&r.y>=0&&r.width>0&&r.height>0&&r.x+r.width<=viewport.width+.01&&r.y+r.height<=viewport.height+.01);
  assert.ok(Array.isArray(rgb)&&rgb.length===4&&rgb.every(n=>Number.isInteger(n)&&n>=0&&n<=255)&&rgb[3]===255,'Opaque computed foreground required');
  const row={selector:region.selector,bounds:{...r},foreground:rgb.slice(),minimumInk:16,minimumContrast:16,referenceInk:0,missingInk:0,contrastSamples:0,contrastMismatches:0};
  for(let y=Math.ceil(r.y*scale.referenceY);y<Math.floor((r.y+r.height)*scale.referenceY);y++)for(let x=Math.ceil(r.x*scale.referenceX);x<Math.floor((r.x+r.width)*scale.referenceX);x++){
   const a=pixel(reference,x,y),b=pixel(native,Math.floor((x+.5)/scale.referenceX*scale.nativeX),Math.floor((y+.5)/scale.referenceY*scale.nativeY));
   if(a[3]===255&&close(a,rgb)){row.referenceInk++;if(b[3]!==255||!close(b,a))row.missingInk++;}
   else if(!close(a,rgb,32)){row.contrastSamples++;if(b[3]===255&&close(b,rgb))row.contrastMismatches++;}
  }
  row.matched=row.referenceInk>=row.minimumInk&&row.contrastSamples>=row.minimumContrast&&row.missingInk===0&&row.contrastMismatches===0;
  return row;
 });
 return{schema:1,source:'first native frame compared with later opaque shell foreground',matched:rows.every(row=>row.matched),tolerance:2,viewport:{...viewport},scale,regions:rows};
}

// Ordering is deliberate: renderer capture may wake paint. The immutable first
// OS image is the only candidate, even when the subsequent readback differs.
async function captureFirstNativePair({scene,frames,native,shell,record={},now=()=>performance.now(),timeoutMs=5000,framesSource='renderer requestAnimationFrame after settled drawer'}){
 const started=now(),deadline=started+timeoutMs;record.clock='node performance.now milliseconds';record.startedAt=started;record.budgetMs=timeoutMs;
 const run=async(label,operation)=>{let timer;const remaining=deadline-now();assert.ok(remaining>0,'Owned Glass capture deadline');try{
  const value=await Promise.race([Promise.resolve().then(operation),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Owned Glass capture timeout: '+label)),remaining);})]);
  assert.ok(now()<deadline,'Owned Glass capture deadline');return value;
 }finally{clearTimeout(timer);}};
 record.before=await run('native scene',scene);
 record.framesSource=framesSource;record.framesStartedAt=now();
 record.rendererFrames=await run('two settled renderer frames',frames);record.framesCompletedAt=now();
 assert.ok(Array.isArray(record.rendererFrames)&&record.rendererFrames.length===2&&record.rendererFrames.every(Number.isFinite)&&record.rendererFrames[1]>record.rendererFrames[0],'Two actual renderer frame boundaries required');
 record.afterFrames=await run('native scene after renderer frames',scene);assert.deepEqual(record.afterFrames,record.before,'Owned scene changed while waiting for renderer frames');
 record.nativeStartedAt=now();const candidate=await run('first native image',()=>native(Math.max(1,deadline-now())));record.nativeCompletedAt=now();
 record.afterNative=await run('native scene after capture',scene);assert.deepEqual(record.afterNative,record.before,'Owned scene changed during native capture');
 record.shellStartedAt=now();const reference=await run('later shell readback',shell);record.shellCompletedAt=now();
 record.afterShell=await run('native scene after shell readback',scene);assert.deepEqual(record.afterShell,record.before,'Owned scene changed during shell readback');
 record.finishedAt=now();
 return{candidate,reference};
}
module.exports={matchForeground,captureFirstNativePair};

