'use strict';
// Standalone real-model check on the development runner. No user data or API keys.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {startRuntime}=require('./runtime.cjs'),{localModel}=require('./loopback.cjs'),{runAgent}=require('./agent.cjs');
(async()=>{const root=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-ci-local-model-'));const ac=new AbortController();let runtime;
 try{runtime=await startRuntime({root,modelId:process.env.MOUSE_TEST_MODEL||'tiny',signal:ac.signal,ciCpuFixture:process.env.MOUSE_TEST_CI_CPU_FIXTURE==='1',onProgress:p=>{if(p.phase!=='download')console.log(p.phase);}});
 const reply=await localModel(runtime).complete([{role:'system',content:'Return a JSON object.'},{role:'user',content:'Return exactly {"kind":"answer","text":"Mouse"}.'}],{signal:ac.signal});
 assert.deepEqual(JSON.parse(reply),{kind:'answer',text:'Mouse'});console.log('LOCAL_TEXT_INFERENCE_OK');
 // A tiny fixed red PNG fixture must be decoded via the image path, not OCR or DOM.
 const png=await fs.readFile(process.argv[2]);const visual=await localModel(runtime).complete([{role:'system',content:'Return JSON only.'},{role:'user',content:[{type:'text',text:'What is the predominant color of this image? Answer as {"color":"one English color"}.'},{type:'image_url',image_url:{url:'data:image/png;base64,'+png.toString('base64')}}]}],{signal:ac.signal});
 assert.match(String(JSON.parse(visual).color),/^red$/i);console.log('LOCAL_IMAGE_INFERENCE_OK');
 // The real model must select the existing Home tool sequence; no real messages/files.
 const calls=[];let clicked=false;const llm=localModel(runtime);const model={complete:async(...args)=>{const raw=await llm.complete(...args);console.log('FIXTURE_PROPOSAL',raw.slice(0,350));return raw;}};
 const result=await runAgent({task:'In window w1, click the button named Test. Use window_controls w1 first, then click the returned control ID, then read_window w1. Confirm the changed text in your answer.',model,valid:()=>true,signal:ac.signal,maxSteps:9,vision:true,
  invoke:async(name,args)=>{calls.push(name);if(name==='list_windows')return {failed:false,text:'w1: Test window'};
   if(name==='visual_context')return {failed:false,text:'Shared window w1. The current frame is red; semantic controls are available via window_controls for w1.',preview:{mimeType:'image/png',data:png.toString('base64')}};
   if(name==='window_controls'&&args.window==='w1')return {failed:false,text:'Window w1 controls: c1 button "Test".'};
   if(name==='act_on_window'&&args.window==='w1'&&args.target==='c1'&&args.action==='click'&&!clicked){clicked=true;return {failed:false,text:'Click delivered.'};}
   if(name==='read_window'&&args.window==='w1')return {failed:false,text:clicked?'Success: state changed to READY.':'State: not ready.'};
   return {failed:true,text:'Unavailable test operation.'};}});
 console.log('FIXTURE_OUTCOME',JSON.stringify({calls,status:result.status,text:result.text}));
 assert.equal(clicked,true,'Real model selected expected local action');
 assert.equal(result.status,'observed','Real model checked action outcome');
 assert.equal(calls.filter(x=>x==='act_on_window').length,1);assert.match(result.text,/ready/i);
 console.log('LOCAL_AGENT_TOOL_SEQUENCE_OK');

 }finally{ac.abort();runtime?.stop();await new Promise(r=>setTimeout(r,500));await fs.rm(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
