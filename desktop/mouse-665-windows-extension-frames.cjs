'use strict';
// Installed Windows65 extension evidence only. DOM decode is not an acknowledgement
// that the native desktop presents that frame. Retain every bounded readback/attempt.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const {decodePNG,pixel}=require('./mouse-660-avatar-pixels.cjs');
const {staticShellReadback,acquireFreshNativeFrame}=require('./mouse-smoke-frames.cjs');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const POINTS=[[.22,.25],[.5,.5],[.78,.75]],GOOGLE_POINTS=[[.25,.15],[.81,.25],[.30,.70]],GOOGLE_ID='aapbdbdomjkkjkaonfhkkikfgjllcleb',TIMEOUT_MS=4000,MAX_FRAMES=20,CLEANUP_MS=3500;

function extensionPresentationReadback(ids,pinned,webContentsId){
 const rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 const modal=document.querySelector('#mouse-extensions-dialog');
 const entries=ids.map(id=>{
  const target=[...document.querySelectorAll(pinned?'.mouse-extension-pin':'.mouse-extension-row')].find(node=>node.dataset.id===id),img=target?.querySelector('img');
  if(!target||!img)throw Error('Actual extension presentation is missing');
  const styles=[];for(let node=img;node&&styles.length<16;node=node.parentElement){const s=getComputedStyle(node);styles.push({tag:node.tagName,id:node.id,display:s.display,visibility:s.visibility,opacity:s.opacity,filter:s.filter,mixBlendMode:s.mixBlendMode});}
  return{id,rect:rect(target),image:{complete:img.complete,width:img.naturalWidth,height:img.naturalHeight,src:img.src,rect:rect(img)},styles};
 });
 return{schema:1,webContentsId,timeOrigin:performance.timeOrigin,url:location.href,theme:document.documentElement.dataset.theme,
  private:document.documentElement.dataset.private,visibility:document.visibilityState,viewport:{width:innerWidth,height:innerHeight},pinned,open:modal.open,entries};
}

function iconSamples(image,capture,record,google=false){
 const b=capture.bounds,c=capture.contentBounds,r=record.rect,z=capture.shellZoom;
 for(const box of [b,c,r])assert.ok(box&&['x','y','width','height'].every(k=>Number.isFinite(box[k]))&&box.width>0&&box.height>0);
 assert.ok(Number.isFinite(z)&&z>=.25&&z<=5);
 const sx=image.width/b.width,sy=image.height/b.height;assert.ok(sx>=.5&&sx<=4&&sy>=.5&&sy<=4&&Math.abs(sx-sy)<=1/Math.min(b.width,b.height));
 const area={x:Math.ceil((c.x-b.x+r.x*z)*sx),y:Math.ceil((c.y-b.y+r.y*z)*sy),width:Math.floor(r.width*z*sx)-2,height:Math.floor(r.height*z*sy)-2};
 assert.ok(area.x>=0&&area.y>=0&&area.width>0&&area.height>0&&area.x+area.width<=image.width&&area.y+area.height<=image.height);
 assert.match(record.src,/^data:image\/png;base64,/);const source=decodePNG(Buffer.from(record.src.split(',')[1],'base64'));assert.equal(source.width,32);assert.equal(source.height,32);
 const probes=(google?GOOGLE_POINTS:POINTS).map(([u,v])=>{const x=google?Math.floor((c.x-b.x+(r.x+r.width*u)*z)*sx):area.x+Math.trunc(area.width*u),y=google?Math.floor((c.y-b.y+(r.y+r.height*v)*z)*sy):area.y+Math.trunc(area.height*v),actual=[...pixel(image,x,y)],expected=[...pixel(source,Math.trunc(32*u),Math.trunc(32*v))];return{x,y,actual,expected,accepted:actual[3]>=250&&(!google||expected[3]===255)&&actual.slice(0,3).every((n,i)=>Math.abs(n-expected[i])<=12)};});
 return{area,probes,accepted:probes.every(p=>p.accepted)};
}

function matchExtensionPresentation(reference,native,capture,dom){
 const bounds={x:0,y:0,...dom.viewport},shell={bounds,contentBounds:bounds,shellZoom:1};
 const icons=dom.entries.map(entry=>{
  const rendered=iconSamples(reference,shell,entry.image,entry.id===GOOGLE_ID),observed=iconSamples(native,capture,entry.image,entry.id===GOOGLE_ID);
  const same=rendered.probes.every((p,index)=>p.actual[3]>=250&&observed.probes[index].actual[3]>=250&&p.actual.slice(0,3).every((n,i)=>Math.abs(n-observed.probes[index].actual[i])<=2));
  return{id:entry.id,shell:rendered,native:observed,same,accepted:rendered.accepted&&observed.accepted&&same};
 });
 return{accepted:icons.length===2&&icons.every(icon=>icon.accepted),canonicalTolerance:12,shellNativeTolerance:2,icons};
}

async function captureExtensionPresentation({name,meta,expected,win,js,capture,directory,facts,ledger,save,readShell=staticShellReadback}){
 assert.match(name,/^mouse-664-extensions-(dark|light|pinned)\.png$/);assert.equal(expected.length,2);
 const pinned=name.endsWith('-pinned.png'),ids=expected.map(row=>row.id),prefix=name.slice(0,-4);
 const owner=()=>{assert.equal(win.isDestroyed(),false);assert.equal(win.webContents.isDestroyed(),false);assert.equal(win.isVisible(),true);assert.equal(win.isMinimized(),false);assert.equal(win.isFocused(),true);
  const handle=win.getNativeWindowHandle();assert.ok(Buffer.isBuffer(handle)&&handle.length===8);const hwnd=handle.readBigUInt64LE().toString();assert.notEqual(hwnd,'0');
  const contentBounds=win.getContentBounds();return{pid:process.pid,webContentsId:win.webContents.id,hwnd,bounds:{...contentBounds},contentBounds,shellZoom:win.webContents.getZoomFactor()};};
 const measure=()=>js(`(${extensionPresentationReadback.toString()})(${JSON.stringify(ids)},${pinned},${win.webContents.id})`),initialOwner=owner(),initial=await measure();
 assert.equal(initial.webContentsId,initialOwner.webContentsId);assert.equal(initial.visibility,'visible');assert.equal(initial.private,'false');assert.equal(initial.pinned,pinned);assert.equal(initial.open,!pinned);
 if(meta.theme)assert.equal(initial.theme,meta.theme);
 assert.deepEqual(initial.entries.map(({id,rect,image})=>({id,rect,image})),expected);
 const startedAt=performance.now();
 const proof={schema:1,scope:'installed-extension-presentation',source:'current shell readback and original native client capture',name,timeoutMs:TIMEOUT_MS,maxFrames:MAX_FRAMES,
  startedAt,startedWallAt:Date.now(),owner:initialOwner,initial,attempts:[],observations:[],operations:[],passed:false};ledger.push(proof);
 let attempt,stage=0,inFlight;
 // The retained acquisition rejects at4000ms. A public readback or the
 // original3500ms passive capture may already be in flight. Track it separately;
 // failure cleanup may collect its actual bytes but can never select a frame.
 const requireLive=()=>assert.ok(!proof.error&&performance.now()-startedAt<TIMEOUT_MS,'Fresh native UI capture timed out before operation launch');
 const track=(phase,sequence,action)=>{
  const row={phase,sequence,startedAt:performance.now(),state:'pending'};proof.operations.push(row);
  const entry={row};inFlight=entry;
  entry.work=(async()=>{try{requireLive();const value=await action();row.state='completed';return value;}
   catch(error){row.state='rejected';row.error={message:error.message};throw error;}
   finally{row.completedAt=performance.now();if(inFlight===entry)inFlight=null;if(proof.error)await save();}})();
  return entry.work;
 };
 const write=async(filename,bytes,source)=>{await fs.writeFile(path.join(directory,filename),bytes,{flag:'wx'});return{name:filename,size:bytes.length,sha256:sha(bytes),width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),source};};
 const preserveIncompleteNative=async filename=>{
  try{const file=path.join(directory,filename),stat=await fs.lstat(file);assert.ok(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=32*1024*1024);
   const bytes=await fs.readFile(file);attempt.incompleteNative={name:filename,size:bytes.length,sha256:sha(bytes),source:'original native capture bytes after failure; not accepted'};
  }catch(error){attempt.incompleteNative={name:filename,unavailable:true,error:{message:error.message}};}
 };
 try{
  proof.acquisitionTimeoutMs=TIMEOUT_MS-(performance.now()-startedAt);assert.ok(proof.acquisitionTimeoutMs>0);
  const result=await acquireFreshNativeFrame({timeoutMs:proof.acquisitionTimeoutMs,maxFrames:MAX_FRAMES,
   assertStable:()=>track(['before-shell','before-native','after-native'][stage%3],Math.floor(stage/3)+1,async()=>{const at=performance.now(),actualOwner=owner(),dom=await measure(),phase=['before-shell','before-native','after-native'][stage%3];
    proof.observations.push({sequence:Math.floor(stage/3)+1,phase,at,completedAt:performance.now(),owner:actualOwner,dom});stage++;
    assert.deepEqual(actualOwner,initialOwner);assert.deepEqual(dom,initial);
   }),
   reference:()=>{attempt={sequence:proof.attempts.length+1,shellStartedAt:performance.now()};proof.attempts.push(attempt);
    attempt.shellName=prefix+'-attempt-'+String(attempt.sequence).padStart(2,'0')+'-shell.png';
    return track('shell',attempt.sequence,async()=>{await save();
     requireLive();
     attempt.shellRequestedAt=performance.now();const reference=await readShell(win.webContents);attempt.shellCompletedAt=performance.now();
     attempt.shell=await write(attempt.shellName,reference.png,'installed shell WebContents.capturePage');assert.equal(reference.source,'capturePage');return decodePNG(reference.png);});
   },
   capture:()=>{attempt.nativeStartedAt=performance.now();attempt.nativeName=prefix+'-attempt-'+String(attempt.sequence).padStart(2,'0')+'.png';
    return track('native',attempt.sequence,async()=>{try{attempt.native=await capture(attempt.nativeName,{extensionAttempt:true});attempt.nativeCompletedAt=performance.now();
     const bytes=await fs.readFile(path.join(directory,attempt.native.name));assert.equal(bytes.length,attempt.native.size);assert.equal(sha(bytes),attempt.native.sha256);return{bytes,pixels:decodePNG(bytes),proof:attempt.native};
    }catch(error){await preserveIncompleteNative(attempt.nativeName);throw error;}});
   },
   select:(frame,reference)=>{const match=matchExtensionPresentation(reference,frame.pixels,frame.proof,initial);attempt.match=match;attempt.selectedAt=performance.now();return match;},
   onAttempt:readiness=>{proof.readiness=readiness;}
  });
  assert.ok(performance.now()-startedAt<TIMEOUT_MS,'Extension presentation stays inside its original readiness bound');
  const selected={...result.frame.proof,name};await fs.writeFile(path.join(directory,name),result.frame.bytes,{flag:'wx'});
  assert.ok(performance.now()-startedAt<TIMEOUT_MS,'Extension presentation publication stays inside its readiness bound');
  facts.screenshots.push(selected);proof.selectedSequence=proof.attempts.length;proof.acceptedCapture=selected;proof.completedAt=performance.now();proof.completedWallAt=Date.now();proof.passed=true;return selected;
 }catch(error){proof.error={message:error.message};proof.acquisitionFinishedAt=performance.now();if(error.readiness)proof.readiness=error.readiness;
  const pending=inFlight;proof.cleanup={timeoutMs:CLEANUP_MS,startedAt:performance.now(),initialPending:pending?{...pending.row}:null,status:'settled'};
  if(pending){let timer;try{const settled=await Promise.race([pending.work.then(()=>true,()=>true),new Promise(resolve=>{timer=setTimeout(()=>resolve(false),CLEANUP_MS);})]);
    proof.cleanup.status=settled?'settled':'pending';proof.cleanup.pending=settled?null:{...pending.row};
   }finally{clearTimeout(timer);}}
  proof.cleanup.completedAt=performance.now();throw error;}
 finally{proof.finishedAt=performance.now();await save();}
}
module.exports={extensionPresentationReadback,iconSamples,matchExtensionPresentation,captureExtensionPresentation,TIMEOUT_MS,MAX_FRAMES};
