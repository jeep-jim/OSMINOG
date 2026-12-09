'use strict';
// Portable arithmetic/refusal tests. The explicitly synthetic owner/paint model
// below is never an installed observation and never repairs the Source16 FAIL.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const U=require('./mouse-665-sidebar-underlay.cjs'),{nativeStaticFrameMatch,premultipliedSourceOver}=require('./mouse-smoke-frames.cjs');
const {decodePNG}=require('./mouse-660-avatar-pixels.cjs'),{windowClipGeometry}=require('./mouse-665-window-clip.cjs');
const directory=path.join(__dirname,'../docs/desktop/evidence/mouse665-source16-sidebar-alpha'),raw=JSON.parse(fs.readFileSync(path.join(directory,'mouse665-fullscreen.json'))),capture=raw.captures.at(-1);
const model=JSON.parse(fs.readFileSync(path.join(__dirname,'../tools/fixtures/mouse665-sidebar-underlay-synthetic.json'))),sha=value=>crypto.createHash('sha256').update(value).digest('hex');
const clone=()=>structuredClone(model.snapshot),clip=()=>windowClipGeometry(capture.windowClip,{pid:raw.pid,contentBounds:capture.contentBounds,display:capture.display});
function bitmap(name,premultiplied=false){const value=decodePNG(fs.readFileSync(path.join(directory,name)));if(premultiplied)for(let i=0;i<value.data.length;i+=4)for(let j=0;j<3;j++)value.data[i+j]=Math.round(value.data[i+j]*value.data[i+3]/255);return value;}
function paint(bitmap,x,y,rgba){const i=(y*bitmap.width+x)*4;bitmap.data.set([rgba[2],rgba[1],rgba[0],rgba[3]],i);}
function solid(width,height,rgba){const value={width,height,data:Buffer.alloc(width*height*4)};for(let y=0;y<height;y++)for(let x=0;x<width;x++)paint(value,x,y,rgba);return value;}
function fixture(){
 const snapshot=clone(),reference=bitmap(capture.shell.filename,true),candidate=bitmap(capture.filename),geometry=clip(),samples=U.alphaSamples(reference,capture.shell.regions,capture.contentBounds,capture.mapping,geometry,snapshot);
 // This is conditional pixel arithmetic using an explicit unit model, not a
 // claimed new native underlay. Source16 did not capture this missing frame.
 const underlay=solid(candidate.width,candidate.height,[243,240,232,255]);underlay.fileSha256='a'.repeat(64);
 const ids=[...new Set(samples.map(s=>s.owner.tabId))],images=ids.map(id=>{const page=snapshot.pages.find(p=>p.tabId===id),b=page.native.actualBounds,value={...solid(b.width,b.height,[243,240,232,255]),page,source:'capturePage',encoding:U.ENCODING};for(const c of page.document.corners){const rgb=c.backgroundColor.match(/\d+/g).map(Number);for(let y=c.bounds.y;y<c.bounds.y+c.bounds.height;y++)for(let x=c.bounds.x;x<c.bounds.x+c.bounds.width;x++){paint(value,x,y,[...rgb,255]);paint(underlay,b.x+x,b.y+y,[...rgb,255]);}}return value;});
 return{snapshot,reference,candidate,samples,images,underlay,geometry,args:{reference,candidate,viewport:{width:capture.contentBounds.width,height:capture.contentBounds.height},mapping:capture.mapping,regions:capture.shell.regions,background:capture.shell.background,windowClip:geometry}};
}

test('the original Source16 archive members and 84-pixel rejection remain unchanged',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(directory,'original-archive-manifest.json')));assert.equal(manifest.artifact.sha256,'fab6e83e705034a1704bcbf53efc8ba782cd259e1f823b1b6c2e8c09557d2f45');
 for(const row of manifest.retained){const bytes=fs.readFileSync(path.join(directory,row.filename));assert.equal(bytes.length,row.size);assert.equal(sha(bytes),row.sha256);}
 assert.equal(raw.source.sha,'a72dcbd306abd3969b5366917fdba0dd3cb436fd');assert.equal(raw.passed,false);assert.equal(capture.underlay,undefined);assert.equal(model.actualNativeObservation,false);
 const f=fixture(),result=nativeStaticFrameMatch(f.args);assert.equal(result.accepted,false);assert.equal(result.regions[0].compared,243694);assert.equal(result.regions[0].mismatched,84);assert.equal(result.regions[0].clipped,0);
 const actual=capture.shell.match.regions[0].firstMismatch,png=bitmap(capture.shell.filename),offset=(actual.reference.y*png.width+actual.reference.x)*4;
 assert.deepEqual([png.data[offset+2],png.data[offset+1],png.data[offset],png.data[offset+3]],[47,54,65,184]);assert.deepEqual(actual.referenceRGBA,[34,39,47,184]);assert.deepEqual(result.regions[0].firstMismatch.referenceRGBA,actual.referenceRGBA);
 assert.equal(capture.attempts.length,10);assert.ok(capture.attempts.every(a=>a.accepted===false&&a.match.regions[0].mismatched===84));
 assert.deepEqual(result,capture.shell.match);
});

test('PNG straight-alpha roundtrip recovers every valid 8-bit premultiplied channel',()=>{
 for(let alpha=1;alpha<=255;alpha++)for(let channel=0;channel<=alpha;channel++)assert.equal(Math.round(Math.round(channel*255/alpha)*alpha/255),channel);
 assert.deepEqual(premultipliedSourceOver([34,39,47,184],[47,103,209,255]),[47,68,105,255]);
 assert.deepEqual(premultipliedSourceOver([0,0,0,0],[47,103,209,255]),[47,103,209,255]);
 assert.deepEqual(premultipliedSourceOver([47,54,65,255],[47,103,209,255]),[47,54,65,255]);
 for(const [a,b]of [[[255,0,0,184],[47,103,209,255]],[[34,39,47,184],[47,103,209,254]],[[true,39,47,184],[47,103,209,255]],[[34,39,47,184.5],[47,103,209,255]]])assert.throws(()=>premultipliedSourceOver(a,b));
});

test('explicit synthetic current-owner model checks all 84 alpha and 243610 opaque pixels',()=>{
 const f=fixture();U.validateSnapshot(f.snapshot,{panelOpen:false,pid:raw.pid,windowNumber:f.geometry.windowNumber});assert.equal(f.samples.length,84);assert.equal(new Set(f.samples.map(s=>s.owner.tabId)).size,2);
 const underlay=U.validatePaint(f.underlay,f.images,f.images,f.samples,f.snapshot,1),result=nativeStaticFrameMatch({...f.args,underlay});
 assert.equal(result.accepted,true);assert.equal(result.tolerance,2);assert.equal(result.regions[0].compared,243694);assert.equal(result.regions[0].mismatched,0);assert.equal(result.regions[0].clipped,0);
 assert.deepEqual(result.composition,{schema:U.SCHEMA,encoding:U.ENCODING,pixels:84,underlaySha256:'a'.repeat(64)});
 const other=clone();other.panel={open:true,hidden:false};other.observedAt++;U.sameSnapshot(f.snapshot,other);
});

test('an earlier hundred-tab frame is not a current native underlay witness',()=>{
 const f=fixture(),earlier=bitmap('mouse665-fullscreen-hundred.png');earlier.fileSha256='b'.repeat(64);
 assert.throws(()=>U.validatePaint(earlier,f.images,f.images,f.samples,f.snapshot,1),/Original before-open OS pixel/);
});

test('reload, foreign process/view, changed native geometry and moving paint are refused',()=>{
 const original=clone();
 for(const mutation of [
  v=>v.pid++,v=>v.windowNumber++,v=>v.pages[0].rendererPid++,v=>v.pages[0].webContentsId++,v=>v.pages[0].tabId='foreign',
  v=>v.pages[0].navigationEpoch++,v=>v.pages[0].document.identity+='reload',v=>v.pages[0].document.timeOrigin++,
  v=>v.pages[0].url+='foreign',v=>v.pages[0].native.actualBounds.x++,v=>v.pages[0].native.attached=false,
  v=>v.pages[0].zoom=1.25,v=>v.pages[0].captureGeometry.clip.width--,v=>v.pages[0].captureGeometry.roundBottom=8,v=>v.visibleTabIds.pop(),v=>v.room.slots.p1='foreign',v=>v.room.focusPane='p1',
  v=>v.pages[0].document.corners[0].effects.animations=1,v=>v.pages[0].document.corners[0].ancestors[1].transform='matrix(1, 0, 0, 1, 1, 0)',
  v=>v.pages[0].document.corners[0].effects.opacity='.9',v=>v.pages[0].document.corners[0].backgroundImage='url(x)',
  v=>v.pages[0].document.corners[0].bounds.width=95,
 ]){const changed=clone();mutation(changed);assert.throws(()=>U.sameSnapshot(original,changed));}
});

test('wrong native/guest paint, alpha owner, omitted alpha and channel encodings are refused',()=>{
 const f=fixture(),first=f.samples[0];
 const changed=f.images.map(v=>({...v,data:Buffer.from(v.data)})),owner=changed.find(v=>v.page.tabId===first.owner.tabId);paint(owner,first.owner.x,first.owner.y,[0,0,0,255]);
 assert.throws(()=>U.validatePaint(f.underlay,f.images,changed,f.samples,f.snapshot,1),/guest pixels changed/);
 const badNative={...f.underlay,data:Buffer.from(f.underlay.data)};paint(badNative,first.actual.x,first.actual.y,[0,0,0,255]);assert.throws(()=>U.validatePaint(badNative,f.images,f.images,f.samples,f.snapshot,1));
 const reassigned=structuredClone(f.samples);reassigned[0].owner.webContentsId++;assert.throws(()=>U.validatePaint(f.underlay,f.images,f.images,reassigned,f.snapshot,1));
 const underlay=U.validatePaint(f.underlay,f.images,f.images,f.samples,f.snapshot,1);
 assert.throws(()=>U.alphaSamples(f.reference,capture.shell.regions,capture.contentBounds,{...capture.mapping,originX:.5},f.geometry,f.snapshot),/unshifted native pixel lattice/);
 for(const field of [{encoding:'RGBA8-straight'},{source:'fixture inferred colors'},{fileSha256:'z'.repeat(64)}])assert.throws(()=>nativeStaticFrameMatch({...f.args,underlay:{...underlay,...field}}));
 const missing=new Set(underlay.allowedPixels);missing.delete(first.x+','+first.y);assert.throws(()=>nativeStaticFrameMatch({...f.args,underlay:{...underlay,allowedPixels:missing}}));
 assert.throws(()=>nativeStaticFrameMatch({...f.args,underlay:{...underlay,allowedPixels:new Set([...underlay.allowedPixels,'600,100'])}}));
 const straight=bitmap(capture.shell.filename);assert.equal(nativeStaticFrameMatch({...f.args,reference:straight,underlay}).accepted,false);
 const swapped={...f.reference,data:Buffer.from(f.reference.data)};for(const s of f.samples){const i=(s.y*swapped.width+s.x)*4;[swapped.data[i],swapped.data[i+2]]=[swapped.data[i+2],swapped.data[i]];}assert.equal(nativeStaticFrameMatch({...f.args,reference:swapped,underlay}).accepted,false);
});

test('one changed opaque pixel or one changed alpha-composited pixel still rejects the OS frame',()=>{
 const f=fixture(),underlay=U.validatePaint(f.underlay,f.images,f.images,f.samples,f.snapshot,1);
 for(const point of [{x:600,y:100},f.samples[0].actual]){const candidate={...f.candidate,data:Buffer.from(f.candidate.data)};paint(candidate,point.x,point.y,[0,0,0,255]);const result=nativeStaticFrameMatch({...f.args,candidate,underlay});assert.equal(result.accepted,false);assert.equal(result.regions[0].mismatched,1);assert.equal(result.regions[0].compared,243694);}
});
