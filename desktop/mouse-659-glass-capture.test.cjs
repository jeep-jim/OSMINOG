'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {matchForeground,captureFirstNativePair}=require('./mouse-659-glass-capture.cjs');
function fixture(){
 const viewport={width:16,height:8},foreground=[230,235,240,255],regions=[0,8].map((x,i)=>({selector:'owned-'+i,bounds:{x,y:0,width:8,height:8},foreground}));
 const make=rgba=>{const data=Buffer.alloc(16*8*4);for(let i=0;i<data.length;i+=4)data.set([rgba[2],rgba[1],rgba[0],rgba[3]],i);return{width:16,height:8,data};};
 const ink=image=>{for(const r of regions)for(let y=2;y<6;y++)for(let x=r.bounds.x+2;x<r.bounds.x+6;x++)image.data.set([foreground[2],foreground[1],foreground[0],255],(y*16+x)*4);return image;};
 const reference=ink(make([50,70,90,128])),native=ink(make([80,100,120,255]));return{viewport,regions,reference,native,make,check:candidate=>matchForeground({reference,native:candidate,viewport,regions})};
}
test('opaque drawer glyphs match over independently different translucent backdrops',()=>{
 const f=fixture(),r=f.check(f.native);assert.equal(r.matched,true);assert.ok(r.regions.every(x=>x.referenceInk===16&&x.contrastSamples===48&&x.missingInk===0));
});
test('old native scene, blank glyph-colored image and transparent-only shell cannot supply drawer proof',()=>{
 const f=fixture();assert.equal(f.check(f.make([80,100,120,255])).matched,false);
 assert.equal(f.check(f.make([230,235,240,255])).matched,false);
 for(let i=3;i<f.reference.data.length;i+=4)f.reference.data[i]=128;
 assert.equal(f.check(f.native).matched,false);
});
test('insufficient opaque ink and invalid pixel mapping are rejected',()=>{
 const f=fixture();f.reference.data[(2*16+2)*4+3]=128;assert.equal(f.check(f.native).matched,false);
 assert.throws(()=>matchForeground({...f,native:f.native,viewport:{width:32,height:8}}),/scale/);
 assert.throws(()=>matchForeground({...f,native:f.native,regions:[{...f.regions[0],bounds:{x:-1,y:0,width:8,height:8}},f.regions[1]]}));
});
test('the single native image precedes shell readback and is not replaced when later pixels are newer',async()=>{
 const f=fixture(),old=f.make([80,100,120,255]),nativeFrames=[old,f.native],calls=[],record={};
 const pair=await captureFirstNativePair({record,scene:async()=>{calls.push('scene');return{window:46,bounds:[0,0,16,8]};},frames:async()=>{calls.push('frames');return[100,116];},
  native:async()=>{calls.push('native');return nativeFrames.shift();},shell:async()=>{calls.push('shell');return f.reference;}});
 assert.deepEqual(calls,['scene','frames','scene','native','scene','shell','scene']);assert.equal(nativeFrames.length,1);assert.equal(pair.candidate,old);
 assert.equal(matchForeground({reference:pair.reference,native:pair.candidate,viewport:f.viewport,regions:f.regions}).matched,false);
 assert.ok(record.nativeCompletedAt<=record.shellStartedAt);assert.equal(record.budgetMs,5000);
});
test('ownership refusal and changed geometry never fall through to a replacement capture',async()=>{
 let natives=0,shells=0,scenes=0;
 await assert.rejects(captureFirstNativePair({scene:async()=>{throw Error('foreign window');},native:async()=>{natives++;},shell:async()=>{shells++;}}),/foreign window/);
 assert.equal(natives,0);assert.equal(shells,0);
 await assert.rejects(captureFirstNativePair({scene:async()=>({width:++scenes<=2?1024:1440}),frames:async()=>[100,116],native:async()=>{natives++;return{};},shell:async()=>{shells++;}}),/scene changed/);
 assert.equal(natives,1);assert.equal(shells,0);
});
test('the existing absolute capture budget cannot be extended by a late native result',async()=>{
 let time=0,shells=0,natives=0;
 await assert.rejects(captureFirstNativePair({now:()=>time,scene:async()=>({window:46}),frames:async()=>[100,116],native:async()=>{natives++;time=5000;return{};},shell:async()=>{shells++;}}),/deadline/);
 assert.equal(natives,1);assert.equal(shells,0);
});
test('renderer frame observation is bounded and cannot masquerade as a native presentation acknowledgement',async()=>{
 for(const timestamps of [[],[100],[100,100],[116,100],[100,NaN]]){
  let natives=0;
  await assert.rejects(captureFirstNativePair({scene:async()=>({window:46}),frames:async()=>timestamps,native:async()=>{natives++;},shell:async()=>({})}),/frame boundaries/);
  assert.equal(natives,0);
 }
 let time=0,natives=0;
 await assert.rejects(captureFirstNativePair({now:()=>time,scene:async()=>({window:46}),frames:async()=>{time=5000;return[100,116];},native:async()=>{natives++;},shell:async()=>({})}),/deadline/);
 assert.equal(natives,0);
});
