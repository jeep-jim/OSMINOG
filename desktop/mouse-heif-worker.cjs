'use strict';
const {parentPort,workerData}=require('node:worker_threads');
try{
 const result=require('./mouse-heif-decode.cjs').decodeHeif(Buffer.from(workerData));
 // Transfer an exact, unpooled allocation; no unrelated Buffer bytes leave the worker.
 const png=Uint8Array.from(result.png);parentPort.postMessage({...result,png},[png.buffer]);
}catch(error){parentPort.postMessage({error:String(error?.message||'HEIF decoding failed').slice(0,300)});}
