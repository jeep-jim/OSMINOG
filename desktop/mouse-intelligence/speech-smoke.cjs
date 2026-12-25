'use strict';
// Real offline synthesis and transcription; synthetic speech only, no private data.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {createLocalSpeech}=require('./speech-local.cjs'),{pcmInfo}=require('./voice.cjs'),{encodeMouseWav}=require('./pcm.js');
function inputWav(wav){
 const {sampleRate}=pcmInfo(wav);
 for(let i=12;i+8<=wav.length;){const len=wav.readUInt32LE(i+4);if(wav.toString('ascii',i,i+4)==='data'){const samples=Float32Array.from({length:len/2},(_,j)=>wav.readInt16LE(i+8+j*2)/32768);return Buffer.from(encodeMouseWav([samples],sampleRate));}i+=8+len+len%2;}
 throw Error('No PCM data');
}
(async()=>{const root=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-speech-ci-'));const ac=new AbortController();let speech;
 try{
  for(const [voice,language,phrase,expected] of [['lessac','en','Hello Mouse. Open the browser.',/open\s+(the\s+)?browser/i],['dmitri','ru','Привет, Маус. Открой браузер.',/открой[а-яё]*\s+(?:[а-яё]+\s+)?браузер/i]]){
   speech=await createLocalSpeech({root,settings:{voice,language},signal:ac.signal,onProgress:p=>{if(p.phase!=='download')console.log(p.phase);}});
   const wav=await speech.speak(phrase,{signal:ac.signal});assert.ok(pcmInfo(wav).seconds>0.5);console.log('LOCAL_TTS_OK',voice);
   const transcript=await speech.transcribe(inputWav(wav),{settings:{language},signal:ac.signal});assert.match(transcript,expected);console.log('LOCAL_ASR_OK',language);
   await speech.close();speech=null;
  }
 }finally{ac.abort();await speech?.close();await fs.rm(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e.message);process.exitCode=1;});
