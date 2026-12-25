'use strict';
// Standalone real-model check on the development runner. No user data or API keys.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {startRuntime}=require('./runtime.cjs'),{localModel}=require('./loopback.cjs');
(async()=>{const root=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-ci-local-model-'));const ac=new AbortController();let runtime;
 try{runtime=await startRuntime({root,modelId:'qwen',signal:ac.signal,onProgress:p=>{if(p.phase!=='download')console.log(p.phase);}});
 const reply=await localModel(runtime).complete([{role:'system',content:'Return a JSON object.'},{role:'user',content:'Return exactly {"kind":"answer","text":"Mouse"}.'}],{signal:ac.signal});
 assert.deepEqual(JSON.parse(reply),{kind:'answer',text:'Mouse'});console.log('LOCAL_TEXT_INFERENCE_OK');
 // A tiny fixed red PNG fixture must be decoded via the image path, not OCR or DOM.
 const png=await fs.readFile(process.argv[2]);const visual=await localModel(runtime).complete([{role:'system',content:'Return JSON only.'},{role:'user',content:[{type:'text',text:'What is the predominant color of this image? Answer as {"color":"one English color"}.'},{type:'image_url',image_url:{url:'data:image/png;base64,'+png.toString('base64')}}]}],{signal:ac.signal});
 assert.match(String(JSON.parse(visual).color),/^red$/i);console.log('LOCAL_IMAGE_INFERENCE_OK');
 }finally{ac.abort();runtime?.stop();await new Promise(r=>setTimeout(r,500));await fs.rm(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
