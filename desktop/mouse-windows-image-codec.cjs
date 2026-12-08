'use strict';
const path=require('node:path'),{Worker}=require('node:worker_threads');
const {heifBytes,MAX_BYTES,MAX_EDGE}=require('./mouse-heif-decode.cjs');
const MAX_PENDING_BYTES=64*1024*1024,MAX_PENDING=8,TIMEOUT=15000;
let pendingBytes=0,active=false;const queue=[];
function runNext(){
 if(active||!queue.length)return;active=true;const item=queue.shift();let worker,timer,settled=false;
 const finish=(error,result)=>{if(settled)return;settled=true;clearTimeout(timer);const stopped=worker?worker.terminate():Promise.resolve();stopped.catch(()=>{}).finally(()=>{pendingBytes-=item.size;active=false;if(error)item.reject(error);else item.resolve(result);runNext();});};
 try{
  // Electron's archive loader can resolve dependencies, while the Worker entry
  // itself must use the ordinary unpacked path shipped alongside app.asar.
  const filename=path.join(__dirname,'mouse-heif-worker.cjs').replace(/([\\/])app\.asar([\\/])/,'$1app.asar.unpacked$2');
  worker=new Worker(filename,{workerData:item.bytes.buffer,transferList:[item.bytes.buffer],resourceLimits:{maxOldGenerationSizeMb:128,stackSizeMb:4}});
  timer=setTimeout(()=>finish(Error('HEIF decoding timed out')),TIMEOUT);timer.unref?.();
  worker.once('error',error=>finish(error));worker.once('exit',code=>{if(!settled)finish(Error('HEIF decoder stopped before returning pixels ('+code+')'));});
  worker.once('message',result=>{
   if(result?.error)return finish(Error(result.error));
   if(!(result?.png instanceof Uint8Array)||!result.png.length||result.png.length>MAX_BYTES||!Number.isInteger(result.width)||!Number.isInteger(result.height))return finish(Error('Invalid HEIF decoder result'));
   finish(null,{...result,png:Buffer.from(result.png.buffer,result.png.byteOffset,result.png.byteLength)});
  });
 }catch(error){finish(error);}
}
function decodeFallback(bytes){
 if(!heifBytes(bytes))return Promise.reject(Error('A bounded HEIF image Buffer is required'));
 if(queue.length+(active?1:0)>=MAX_PENDING||pendingBytes+bytes.length>MAX_PENDING_BYTES)return Promise.reject(Error('Finish opening the current images before opening another HEIF image'));
 const owned=Buffer.allocUnsafeSlow(bytes.length);bytes.copy(owned);pendingBytes+=owned.length;
 return new Promise((resolve,reject)=>{queue.push({bytes:owned,size:owned.length,resolve,reject});runNext();});
}
function createDecoder(nativeDecode){
 if(typeof nativeDecode!=='function')throw TypeError('A native image decoder is required');
 return async function decodeImage(bytes,bounds={}){
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX_BYTES)throw Error('A bounded image Buffer is required');
  if(!bounds||typeof bounds!=='object'||Array.isArray(bounds))throw Error('Invalid image bounds');
  for(const name of ['maxWidth','maxHeight'])if(name in bounds&&(!Number.isInteger(bounds[name])||bounds[name]<1||bounds[name]>MAX_EDGE))throw Error('Image bounds must be integer pixels from 1 to 16384');
  try{return nativeDecode(bytes,bounds);}catch(error){if(!heifBytes(bytes))throw error;}
  const decoded=await decodeFallback(bytes),result=nativeDecode(decoded.png,bounds);
  if(!result||!Buffer.isBuffer(result.png)||!result.png.length||result.png.length>MAX_BYTES)throw Error('Cannot finish HEIF color conversion');
  return{...result,sourceWidth:decoded.sourceWidth,sourceHeight:decoded.sourceHeight,orientation:1,decoder:decoded.decoder};
 };
}
let decode;
async function decodeImage(bytes,bounds){decode??=createDecoder(require('./mouse-platform.node').decodeImage);return decode(bytes,bounds);}
module.exports={decodeImage,createDecoder};
