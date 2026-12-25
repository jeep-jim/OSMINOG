'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {LANG,VOICES,preferences,sample,pcmInfo,createSpeechRuntime,voiceTurn}=require('./voice.cjs');
function wav(rate=16000,n=3200){
 const b=Buffer.alloc(44+n);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
 b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);
 b.write('data',36);b.writeUInt32LE(n,40);return b;
}
const active=()=>new AbortController().signal;
test('catalog exposes exactly documented languages and selectable preset voices, no cloud fallback',()=>{
 assert.equal(Object.keys(LANG).length,10);assert.equal(VOICES.length,9);
 assert.deepEqual(preferences({language:'ru',voice:'Aiden',spokenReplies:true}),{language:'ru',voice:'Aiden',spokenReplies:true});
 assert.match(sample({language:'ru'}),/Маус/);assert.match(sample({language:'en'}),/Mouse/);
 assert.throws(()=>preferences({voice:'clone-anyone'}));assert.throws(()=>preferences({language:'invalid'}));
 assert.throws(()=>preferences({spokenReplies:'yes'}));assert.equal(preferences().spokenReplies,false);
});
test('strict audio format and input duration validation',()=>{
 assert.equal(pcmInfo(wav(),{input:true}).sampleRate,16000);assert.equal(pcmInfo(wav(24000)).sampleRate,24000);
 assert.throws(()=>pcmInfo(wav(24000),{input:true}));assert.throws(()=>pcmInfo(Buffer.from('webm')));
 const broken=wav();broken.writeUInt32LE(0xffffffff,40);assert.throws(()=>pcmInfo(broken));
 assert.throws(()=>pcmInfo(wav(16000,16000*2*91),{input:true}));
});
test('rejects unverified local engine',async()=>{await assert.rejects(createSpeechRuntime({verified:false,device:'cpu'}),/Verified/);});
test('transcript confirmation is required before native task; preview is not a command',async()=>{
 let calls=0;const result=await voiceTurn({wav:wav(),speech:{transcribe:async()=> 'Открой блокнот'},approveTranscript:async()=>false,runTask:async()=>{calls++;},signal:active()});
 assert.equal(result.status,'cancelled');assert.equal(calls,0);
});
test('confirmed transcript reaches agent exactly once and returns neural audio',async()=>{
 let calls=0;const result=await voiceTurn({wav:wav(),settings:{language:'ru',voice:'Ryan',spokenReplies:true},
 speech:{transcribe:async()=> 'Открой блокнот',speak:async(text,{settings})=>{assert.equal(text,'Готово');assert.equal(settings.voice,'Ryan');return wav(24000);}},
 approveTranscript:async()=>true,runTask:async text=>{calls++;assert.equal(text,'Открой блокнот');return {status:'observed',text:'Готово'};},signal:active()});
 assert.equal(calls,1);assert.equal(result.status,'spoken');assert(Buffer.isBuffer(result.audio));
});
test('speech synthesis failure preserves text and never retries actions',async()=>{
 let calls=0;const result=await voiceTurn({wav:wav(),settings:{spokenReplies:true},speech:{transcribe:async()=> 'test',speak:async()=>{throw Error('engine unavailable');}},approveTranscript:async()=>true,runTask:async()=>{calls++;return {text:'Result'};},signal:active()});
 assert.equal(calls,1);assert.equal(result.status,'text');assert.equal(result.speechUnavailable,true);
});
test('stop before action suppresses task and stop during speech suppresses playback',async()=>{
 const c=new AbortController();let calls=0;
 await assert.rejects(voiceTurn({wav:wav(),speech:{transcribe:async()=> 'test'},approveTranscript:async()=>{c.abort();return true;},runTask:async()=>{calls++;},signal:c.signal}),/stopped/);assert.equal(calls,0);
 const d=new AbortController();await assert.rejects(voiceTurn({wav:wav(),settings:{spokenReplies:true},speech:{transcribe:async()=> 'test',speak:async()=>{d.abort();return wav();}},approveTranscript:async()=>true,runTask:async()=>({text:'ok'}),signal:d.signal}),/stopped/);
});
test('subprocess protocol: real local processes, mocked inference, no secrets in environment, file cleanup and stop',{skip:process.platform==='win32'},async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-speech-test-'));
 const saved=process.env.MOUSE_TEST_SECRET;process.env.MOUSE_TEST_SECRET='do not propagate';
 try{
  const exe=await fs.realpath(process.execPath),whisper=path.join(dir,'mock-whisper'),python=path.join(dir,'mock-python'),model=path.join(dir,'whisper.bin'),qwen=path.join(dir,'qwen');
  await fs.writeFile(model,'fixture');await fs.mkdir(qwen);
  await fs.writeFile(whisper,'#!'+exe+'\n'+
   'const fs=require("node:fs");const a=process.argv.slice(2);if(process.env.MOUSE_TEST_SECRET||process.env.HF_HUB_OFFLINE!=="1"||a[a.indexOf("-l")+1]!=="ru"||!fs.existsSync(a[a.indexOf("-f")+1]))process.exit(2);fs.writeFileSync(a[a.indexOf("-of")+1]+".txt","Привет");',{mode:0o700});
  await fs.writeFile(python,'#!'+exe+'\n'+
   'const fs=require("node:fs");const args=process.argv.slice(2),x=JSON.parse(fs.readFileSync(0,"utf8"));if(x.speaker!=="Ryan"||x.language!=="Russian"||process.env.MOUSE_TEST_SECRET||process.env.TRANSFORMERS_OFFLINE!=="1")process.exit(2);if(x.text==="WAIT"){setTimeout(()=>{},10000);return;}fs.writeFileSync(args[3],Buffer.from("'+wav(24000).toString('base64')+'","base64"));',{mode:0o700});
  const r=await createSpeechRuntime({verified:true,device:'cpu',whisperBinary:whisper,whisperModel:model,python,qwenModel:qwen});
  const settings={language:'ru',voice:'Ryan'};
  assert.equal(await r.transcribe(wav(),{settings,signal:active()}),'Привет');
  assert.equal(pcmInfo(await r.preview(settings,active())).sampleRate,24000);
  const c=new AbortController();const work=r.speak('WAIT',{settings,signal:c.signal});setTimeout(()=>c.abort(),100);
  await assert.rejects(work,/stopped/);assert.equal(pcmInfo(await r.speak('OK',{settings,signal:active()})).sampleRate,24000);
 }finally{if(saved===undefined)delete process.env.MOUSE_TEST_SECRET;else process.env.MOUSE_TEST_SECRET=saved;await fs.rm(dir,{recursive:true,force:true});}
});
