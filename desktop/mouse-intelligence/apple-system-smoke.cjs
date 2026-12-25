'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const {probe,startSystem,listVoices,createSystemSpeech,call}=require('./apple-system.cjs');
const {pcmInfo}=require('./voice.cjs'),{encodeMouseWav}=require('./pcm.js');
const {runAgent}=require('./agent.cjs');
function resample(wav){const {sampleRate}=pcmInfo(wav);for(let i=12;i+8<=wav.length;){const n=wav.readUInt32LE(i+4);if(wav.toString('ascii',i,i+4)==='data'){const samples=Float32Array.from({length:n/2},(_,j)=>wav.readInt16LE(i+8+j*2)/32768);return Buffer.from(encodeMouseWav([samples],sampleRate));}i+=8+n+n%2;}throw Error('No PCM');}
(async()=>{
 const ac=new AbortController();const direct=await call({op:'probe'},ac.signal,20000);assert.ok(['available','deviceNotEligible','appleIntelligenceNotEnabled','modelNotReady','unavailable'].includes(direct.status));const cap=await probe(ac.signal);
 console.log('APPLE_SYSTEM_CAPABILITIES',JSON.stringify(cap));
 assert.ok(cap.bundledRussian,'Existing bundled Russian Vosk is required');
 const voices=await listVoices(ac.signal),voice=voices.find(v=>v.language==='ru');
 assert.ok(voice,'No installed Russian voice on runner: cannot prove Russian playback without download');
 const speech=await createSystemSpeech({settings:{voice:voice.id,language:'ru',spokenReplies:true},voices,capabilities:cap,signal:ac.signal});
 try{
  const wav=await speech.speak('Открой блокнот.',{signal:ac.signal});assert.ok(pcmInfo(wav).seconds>0.4);
  console.log('BUNDLED_RUSSIAN_TTS_OK',voice.id);
  const transcript=await speech.transcribe(resample(wav),{signal:ac.signal});
  console.log('BUNDLED_RUSSIAN_TRANSCRIPT',transcript);
  assert.match(transcript,/открой\s+блокнот/i);
  console.log('BUNDLED_RUSSIAN_ASR_OK');
 }finally{await speech.close();}
 if(cap.status!=='available'){
  // Native model can be unavailable on unattended runners. An ordinary app
  // update can still expose the opt-in panel, but never fake model readiness.
  await assert.rejects(startSystem({capabilities:cap,signal:ac.signal}));
  console.log('APPLE_MODEL_NOT_AVAILABLE_ON_RUNNER',cap.status);
  return;
 }
 const runtime=await startSystem({capabilities:cap,signal:ac.signal});let clicked=false,calls=[];
 try{
  const r=await runAgent({task:'In shared window w1, click the Test button. First obtain window_controls for w1, click exact control c1, then verify READY from the current state.',model:runtime.modelAdapter,valid:()=>true,signal:ac.signal,ocrOnly:true,maxSteps:10,invoke:async(name,args)=>{
   calls.push(name);if(name==='list_windows')return {failed:false,text:'w1: Test window'};
   if(name==='window_controls'&&args.window==='w1')return {failed:false,text:'w1 control c1 button Test'};
   if(name==='act_on_window'&&args.window==='w1'&&args.action==='click'&&args.target==='c1'&&!clicked){clicked=true;return {failed:false,text:'Click delivered'};}
   if(name==='read_window'&&args.window==='w1')return {failed:false,text:clicked?'State: READY':'State: initial'};
   return {failed:true,text:'Unsupported fixture operation'};
  }});
  assert.ok(clicked);assert.equal(r.status,'observed');assert.equal(calls.filter(n=>n==='act_on_window').length,1);assert.match(r.text,/ready/i);
  console.log('APPLE_REAL_MODEL_TOOL_SEQUENCE_OK');
 }finally{runtime.stop();ac.abort();}
})().catch(e=>{console.error(e.message);process.exitCode=1});
