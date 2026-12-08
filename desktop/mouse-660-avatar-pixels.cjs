'use strict';
// Fixture-only pixel evidence. The PNG decoder follows the bounded reader in
// tools/mouse658-flash-native.cjs. Both canonical and captured PNGs are decoded
// as straight-alpha pixels; NativeImage's premultiplied bitmap is not an oracle.
const zlib=require('node:zlib'),{isDeepStrictEqual}=require('node:util');
const RECIPE=Object.freeze({schema:1,algorithm:'opaque-bilinear-v1',grid:64,minAlpha:250,radius:.45,minSamples:512,maxMeanAbsoluteError:8,maxP95MaxChannelError:20});
const BUDGET_MS=15000;
const need=(value,message)=>{if(!value)throw Error('Avatar paint: '+message);};
const int=(value,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
function crc32(bytes){let value=0xffffffff;for(const byte of bytes){value^=byte;for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);}return(value^0xffffffff)>>>0;}
function decodePNG(bytes){
 need(Buffer.isBuffer(bytes)&&bytes.length<=16*1024*1024&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),'bounded PNG required');
 let at=8,header=null,ended=false;const compressed=[];
 while(at<bytes.length){
  need(at+12<=bytes.length,'truncated PNG chunk');const length=bytes.readUInt32BE(at),end=at+12+length,kind=bytes.toString('ascii',at+4,at+8);need(end<=bytes.length,'truncated PNG payload');const chunk=bytes.subarray(at+8,at+8+length);
  need(crc32(bytes.subarray(at+4,at+8+length))===bytes.readUInt32BE(at+8+length),'PNG CRC differs');need(header||kind==='IHDR','PNG must start with IHDR');
  if(kind==='IHDR'){need(!header&&length===13,'ambiguous PNG header');const width=chunk.readUInt32BE(0),height=chunk.readUInt32BE(4),channels=chunk[9]===2?3:chunk[9]===6?4:0;need(channels&&chunk[8]===8&&chunk[10]===0&&chunk[11]===0&&chunk[12]===0&&int(width,1,8192)&&int(height,1,8192)&&width*height*4<=64*1024*1024,'unsupported PNG format');header={width,height,channels};}
  else if(kind==='IDAT')compressed.push(chunk);
  else if(kind==='IEND'){need(length===0&&end===bytes.length,'invalid PNG end');ended=true;break;}
  else need(kind!=='tRNS'&&(kind==='PLTE'||(kind.charCodeAt(0)&32)!==0),'unsupported PNG critical chunk');
  at=end;
 }
 need(ended&&header&&compressed.length,'incomplete PNG');const {width,height,channels}=header,stride=width*channels,expected=(stride+1)*height;
 const encoded=Buffer.concat(compressed),inflated=zlib.inflateSync(encoded,{maxOutputLength:expected+1,info:true});need(inflated.buffer.length===expected&&inflated.engine.bytesWritten===encoded.length,'invalid PNG deflate length');
 const raw=inflated.buffer,rows=Buffer.alloc(stride*height),data=Buffer.alloc(width*height*4);
 for(let y=0;y<height;y++){const offset=y*(stride+1),filter=raw[offset];need(filter<=4,'invalid PNG row filter');for(let x=0;x<stride;x++){const a=x>=channels?rows[y*stride+x-channels]:0,b=y?rows[(y-1)*stride+x]:0,c=y&&x>=channels?rows[(y-1)*stride+x-channels]:0;let predictor=0;if(filter===1)predictor=a;else if(filter===2)predictor=b;else if(filter===3)predictor=Math.floor((a+b)/2);else if(filter===4){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);predictor=pa<=pb&&pa<=pc?a:pb<=pc?b:c;}rows[y*stride+x]=(raw[offset+1+x]+predictor)&255;}}
 for(let index=0;index<width*height;index++){data[index*4]=rows[index*channels+2];data[index*4+1]=rows[index*channels+1];data[index*4+2]=rows[index*channels];data[index*4+3]=channels===4?rows[index*channels+3]:255;}
 return{width,height,channels,data};
}
function pixel(image,x,y){need(int(x,0,image.width-1)&&int(y,0,image.height-1),'pixel outside PNG');const at=(y*image.width+x)*4;return[image.data[at+2],image.data[at+1],image.data[at],image.data[at+3]];}
function matchAvatarPixels({canonical,capture,rect,viewport}){
 const bitmap=value=>value&&int(value.width,1,8192)&&int(value.height,1,8192)&&value.width*value.height*4<=64*1024*1024&&Buffer.isBuffer(value.data)&&value.data.length===value.width*value.height*4;
 need(bitmap(canonical)&&canonical.width===256&&canonical.height===256&&canonical.channels===4,'canonical RGBA256 PNG required');need(bitmap(capture),'bounded captured bitmap required');
 need(viewport&&Object.keys(viewport).sort().join(',')==='height,width'&&['width','height'].every(k=>finite(viewport[k])&&viewport[k]>=1&&viewport[k]<=8192),'invalid captured viewport');
 need(rect&&Object.keys(rect).sort().join(',')==='height,width,x,y'&&Object.values(rect).every(finite)&&rect.width>=64&&rect.width===rect.height&&rect.x>=0&&rect.y>=0&&rect.x+rect.width<=viewport.width&&rect.y+rect.height<=viewport.height,'preview rectangle lies outside its viewport');
 const sx=capture.width/viewport.width,sy=capture.height/viewport.height;need(sx>=.25&&sx<=4&&sy>=.25&&sy<=4&&Math.abs(sx-sy)<=1/Math.min(viewport.width,viewport.height),'captured pixels do not map uniformly to the viewport');
 const seen=new Set(),errors=[];let absoluteRgbErrorSum=0,nonOpaqueSamples=0;
 for(let gy=0;gy<RECIPE.grid;gy++)for(let gx=0;gx<RECIPE.grid;gx++){
  const x=Math.floor((rect.x+(gx+.5)*rect.width/RECIPE.grid)*sx),y=Math.floor((rect.y+(gy+.5)*rect.height/RECIPE.grid)*sy),key=y*capture.width+x;if(seen.has(key))continue;seen.add(key);
  const u=((x+.5)/sx-rect.x)/rect.width,v=((y+.5)/sy-rect.y)/rect.height;if((u-.5)**2+(v-.5)**2>=RECIPE.radius**2)continue;
  const fx=u*canonical.width-.5,fy=v*canonical.height-.5,ix=Math.floor(fx),iy=Math.floor(fy),dx=fx-ix,dy=fy-iy;
  const corners=[pixel(canonical,ix,iy),pixel(canonical,ix+1,iy),pixel(canonical,ix,iy+1),pixel(canonical,ix+1,iy+1)];if(corners.some(c=>c[3]<RECIPE.minAlpha))continue;
  const expected=[0,1,2].map(k=>Math.floor((corners[0][k]*(1-dx)*(1-dy)+corners[1][k]*dx*(1-dy)+corners[2][k]*(1-dx)*dy+corners[3][k]*dx*dy)+.5)),actual=pixel(capture,x,y),difference=expected.map((value,k)=>Math.abs(value-actual[k]));
  absoluteRgbErrorSum+=difference.reduce((sum,value)=>sum+value,0);errors.push(Math.max(...difference));if(actual[3]!==255)nonOpaqueSamples++;
 }
 errors.sort((a,b)=>a-b);const sampleCount=errors.length,p95MaxChannelError=sampleCount?errors[Math.ceil(.95*sampleCount)-1]:255;
 // Source alpha>=250 limits a backdrop's contribution to at most 5/255,
 // before rounding. These are not claimed to be fully opaque source pixels.
 const accepted=sampleCount>=RECIPE.minSamples&&nonOpaqueSamples===0&&absoluteRgbErrorSum<=sampleCount*3*RECIPE.maxMeanAbsoluteError&&p95MaxChannelError<=RECIPE.maxP95MaxChannelError;
 return{...RECIPE,rect:{...rect},viewport:{...viewport},capture:{width:capture.width,height:capture.height},sampleCount,absoluteRgbErrorSum,p95MaxChannelError,nonOpaqueSamples,accepted};
}
async function captureAvatarPaint({observe,qualifies,prepare,capture,canonical,presetId,canonicalSha256,time={}}){
 need([observe,qualifies,prepare,capture].every(value=>typeof value==='function'),'read-only capture callbacks required');need(/^mouse-[mf]\d{2}-[a-z]+$/.test(presetId)&&/^[a-f0-9]{64}$/.test(canonicalSha256),'canonical identity required');
 const now=time.now||Date.now,schedule=time.setTimeout||setTimeout,cancel=time.clearTimeout||clearTimeout,wait=time.wait||(ms=>new Promise(resolve=>setTimeout(resolve,ms)));
 const startedAt=now(),deadlineAt=startedAt+BUDGET_MS,observations=[];let timer,finished=false,lastFrame=null,attempts=0,dropped=0;
 const readiness=()=>({schema:1,clock:'Date.now milliseconds',startedAt,deadlineAt,budgetMs:BUDGET_MS,completedAt:now(),attempts,dropped,observations:observations.slice()});
 const failure=message=>Object.assign(Error('Avatar paint: '+message),{captureReadiness:readiness(),lastFrame});
 const live=()=>{if(finished||now()>=deadlineAt)throw failure('canonical painted preview did not arrive within the existing 15000ms budget');};
 const run=async()=>{
  for(;;){
   live();const before=await observe();live();
   if(!qualifies(before)){await wait(50);continue;}
   await prepare(before,live);live();const prepared=await observe();live();
   if(!qualifies(prepared)||!isDeepStrictEqual(before,prepared)){await wait(50);continue;}
   const captureStartedAt=now(),png=await capture(),captureEndedAt=now();
   // Keep received bytes even if the deadline or PNG decoder rejects them.
   // A continuation after cancellation must not rewrite the failure evidence.
   if(!finished&&Buffer.isBuffer(png))lastFrame={png,rendered:prepared,paint:null,captureStartedAt,captureEndedAt};
   live();const pixels=decodePNG(png),paint={...matchAvatarPixels({canonical,capture:pixels,rect:prepared.previewRect,viewport:prepared.viewport}),presetId,canonicalSha256};live();lastFrame={png,rendered:prepared,paint,captureStartedAt,captureEndedAt};
   const after=await observe();live();const stable=qualifies(after)&&isDeepStrictEqual(prepared,after),accepted=stable&&paint.accepted;
   attempts++;
   observations.push({sequence:attempts,captureStartedAt,captureEndedAt,sampleCount:paint.sampleCount,absoluteRgbErrorSum:paint.absoluteRgbErrorSum,p95MaxChannelError:paint.p95MaxChannelError,nonOpaqueSamples:paint.nonOpaqueSamples,stable,accepted});if(observations.length>32){observations.shift();dropped++;}
   if(accepted){live();return{...lastFrame,captureReadiness:readiness()};}
   await wait(50);
  }
 };
 try{return await Promise.race([run(),new Promise((_,reject)=>{timer=schedule(()=>{finished=true;reject(failure('canonical painted preview timed out after the existing 15000ms budget'));},BUDGET_MS);})]);}
 catch(error){if(!error.captureReadiness)Object.assign(error,{captureReadiness:readiness(),lastFrame});throw error;}
 finally{finished=true;cancel(timer);}
}
module.exports={RECIPE,BUDGET_MS,decodePNG,pixel,matchAvatarPixels,captureAvatarPaint};

