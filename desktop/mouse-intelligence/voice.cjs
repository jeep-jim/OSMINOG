'use strict';
// Trusted main-process entry point. All speech stays on this device.
// No system-voice fallback, cloud endpoints, user supplied executables or voice cloning.
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {spawn}=require('node:child_process');
const LANG=Object.freeze({ru:'Russian',en:'English',zh:'Chinese',ja:'Japanese',ko:'Korean',de:'German',fr:'French',pt:'Portuguese',es:'Spanish',it:'Italian'});
const SAMPLES=Object.freeze({
 ru:'Привет! Я Маус. Готов помочь тебе с любыми задачами в твоём Доме.',
 en:"Hi! I'm Mouse. Ready to help you with your workspace.",
 zh:'你好，我是 Mouse。随时准备帮助你。',ja:'こんにちは、Mouse です。いつでもお手伝いします。',
 ko:'안녕하세요, Mouse입니다. 도와드릴 준비가 되어 있습니다.',de:'Hallo, ich bin Mouse. Ich helfe dir gerne.',
 fr:'Bonjour, je suis Mouse. Je suis prêt à vous aider.',pt:'Olá, sou o Mouse. Estou aqui para ajudar.',
 es:'Hola, soy Mouse. Estoy listo para ayudarte.',it:'Ciao, sono Mouse. Sono pronto ad aiutarti.'
});
const VOICES=Object.freeze([
 ['Ryan','Динамичный мужской','en'],['Aiden','Мягкий мужской','en'],['Serena','Спокойный женский','zh'],
 ['Vivian','Яркий женский','zh'],['Uncle_Fu','Низкий мужской','zh'],['Dylan','Молодой мужской','zh'],
 ['Eric','Энергичный мужской','zh'],['Ono_Anna','Лёгкий женский','ja'],['Sohee','Тёплый женский','ko']
].map(([id,label,nativeLanguage])=>Object.freeze({id,label,nativeLanguage})));
function preferences(value={}){
 if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Invalid voice settings');
 const language=value.language??'auto',voice=value.voice??'Ryan';
 if(language!=='auto'&&!Object.hasOwn(LANG,language)||!VOICES.some(v=>v.id===voice))throw Error('Unsupported language or voice');
 if(value.spokenReplies!==undefined&&typeof value.spokenReplies!=='boolean')throw Error('Invalid spoken replies');
 return Object.freeze({language,voice,spokenReplies:value.spokenReplies===true});
}
function sample(p={}){const x=preferences(p);return SAMPLES[x.language==='auto'?'ru':x.language];}
const MAX_WAV=32*1024*1024;
function pcmInfo(buf,{input=false}={}){
 if(!Buffer.isBuffer(buf)||buf.length<44||buf.length>MAX_WAV||buf.toString('ascii',0,4)!=='RIFF'||buf.readUInt32LE(4)!==buf.length-8||buf.toString('ascii',8,12)!=='WAVE')throw Error('Invalid WAV');
 let fmt=null,data=null;
 for(let i=12;i+8<=buf.length;){
  const type=buf.toString('ascii',i,i+4),n=buf.readUInt32LE(i+4),end=i+8+n;
  if(end>buf.length)throw Error('Truncated WAV');
  if(type==='fmt '){if(fmt||n<16)throw Error('Invalid PCM header');fmt={format:buf.readUInt16LE(i+8),channels:buf.readUInt16LE(i+10),rate:buf.readUInt32LE(i+12),bps:buf.readUInt32LE(i+16),align:buf.readUInt16LE(i+20),bits:buf.readUInt16LE(i+22)};}
  if(type==='data'){if(data!==null)throw Error('Duplicate WAV data');data=n;}
  i=end+(n%2);
  if(i>buf.length)throw Error('Invalid WAV padding');
 }
 if(!fmt||!data||fmt.format!==1||fmt.channels!==1||fmt.bits!==16||fmt.align!==2||fmt.bps!==2*fmt.rate||fmt.rate<8000||fmt.rate>48000||data%2||data/fmt.bps>300||input&&(fmt.rate!==16000||data/fmt.bps>90))throw Error('Unsupported PCM format or duration');
 return Object.freeze({sampleRate:fmt.rate,seconds:data/fmt.bps});
}
function stop(signal){if(!signal||signal.aborted)throw Error('Speech stopped');}
async function withJob(fn){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-voice-'));try{return await fn(dir);}finally{await fs.rm(dir,{recursive:true,force:true});}}
async function nonLinkFile(p,{directory=false}={}){
 if(typeof p!=='string'||!path.isAbsolute(p))throw Error('Local runtime path required');
 const s=await fs.lstat(p);if(s.isSymbolicLink()||!(directory?s.isDirectory():s.isFile()))throw Error('Invalid local runtime path');
 return p;
}
async function boundedRead(p,max){const st=await fs.lstat(p);if(!st.isFile()||st.isSymbolicLink()||st.size<1||st.size>max)throw Error('Invalid speech output');return fs.readFile(p);}
function runLocal(exe,args,{input='',signal,timeoutMs=180000}={}){
 stop(signal);
 return new Promise((resolve,reject)=>{
  // Deliberately no inherited environment containing API keys or tokens.
  const env={PATH:path.dirname(exe),HOME:os.homedir(),USERPROFILE:os.homedir(),TMPDIR:os.tmpdir(),TEMP:os.tmpdir(),TMP:os.tmpdir(),
   ...(process.platform==='win32'?{SystemRoot:process.env.SystemRoot??'C:\\Windows'}:{}),
   HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1',DO_NOT_TRACK:'1',PYTHONUTF8:'1',PYTHONNOUSERSITE:'1',OMP_NUM_THREADS:'4'};
  const child=spawn(exe,args,{env,shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']});
  let failure=null,bytes=0,done=false;
  const fail=message=>{if(!failure)failure=Error(message);child.kill('SIGKILL');};
  const abort=()=>fail('Speech stopped');
  const timer=setTimeout(()=>fail('Local speech timeout'),timeoutMs);
  signal.addEventListener('abort',abort,{once:true});
  if(signal.aborted)abort();
  const finish=error=>{if(done)return;done=true;clearTimeout(timer);signal.removeEventListener('abort',abort);error?reject(error):resolve();};
  for(const stream of [child.stdout,child.stderr])stream.on('data',b=>{bytes+=b.length;if(bytes>2*1024*1024)fail('Excessive speech process output');});
  child.on('error',()=>finish(Error('Local speech runtime could not start')));
  child.on('close',code=>finish(failure||(code===0&&!signal.aborted?null:Error('Local speech runtime failed'))));
  child.stdin.on('error',()=>{});child.stdin.end(input);
 });
}
// The runtime installer must authenticate and verify executable/model digests before it
// supplies this configuration. Never take this object from renderer IPC or a webpage.
async function createSpeechRuntime(config){
 if(config?.verified!==true||!['cpu','mps','cuda:0'].includes(config.device))throw Error('Verified local speech runtime required');
 const whisper=await nonLinkFile(config.whisperBinary),whisperModel=await nonLinkFile(config.whisperModel);
 const python=await nonLinkFile(config.python),qwenModel=await nonLinkFile(config.qwenModel,{directory:true});
 const worker=await nonLinkFile(path.join(__dirname,'qwen-tts-worker.py'));
 let busy=false;
 async function exclusive(signal,fn){stop(signal);if(busy)throw Error('Speech runtime busy');busy=true;try{return await withJob(fn);}finally{busy=false;}}
 async function transcribe(wav,{settings={},signal}={}){
  pcmInfo(wav,{input:true});const p=preferences(settings);
  return exclusive(signal,async dir=>{
   const src=path.join(dir,'speech.wav'),out=path.join(dir,'transcript');
   await fs.writeFile(src,wav,{mode:0o600,flag:'wx'});
   await runLocal(whisper,['-m',whisperModel,'-f',src,'-l',p.language,'-t','4','-otxt','-of',out,'-nt'],{signal});
   stop(signal);const result=(await boundedRead(out+'.txt',48000)).toString('utf8').trim();stop(signal);
   if(!result||result.length>12000)throw Error('No usable transcript');return result;
  });
 }
 async function speak(text,{settings={},signal}={}){
  const p=preferences(settings);if(typeof text!=='string'||!text.trim()||text.length>1600)throw Error('Speech text outside supported bound');
  return exclusive(signal,async dir=>{
   const out=path.join(dir,'reply.wav');
   await runLocal(python,[worker,qwenModel,config.device,out],{input:JSON.stringify({text,language:p.language==='auto'?'Auto':LANG[p.language],speaker:p.voice}),signal,timeoutMs:240000});
   stop(signal);const wav=await boundedRead(out,MAX_WAV);pcmInfo(wav);stop(signal);return wav;
  });
 }
 return Object.freeze({transcribe,speak,preview:(settings,signal)=>speak(sample(settings),{settings,signal})});
}
// Existing native agent remains sole action authority. Only a confirmed transcript
// becomes a task; previews never execute actions; speech errors preserve text.
async function voiceTurn({wav,settings={},speech,approveTranscript,runTask,signal}={}){
 const p=preferences(settings);stop(signal);
 if(typeof approveTranscript!=='function'||typeof runTask!=='function'||typeof speech?.transcribe!=='function')throw Error('Explicit speech task consent required');
 const transcript=await speech.transcribe(wav,{settings:p,signal});stop(signal);
 if(typeof transcript!=='string'||!transcript.trim()||transcript.length>12000)throw Error('Invalid transcript');
 if(await approveTranscript(transcript)!==true)return {status:'cancelled',transcript};
 stop(signal);const answer=await runTask(transcript,signal);stop(signal);
 if(!answer||typeof answer.text!=='string')throw Error('Invalid agent reply');
 if(!p.spokenReplies)return {status:'text',transcript,answer};
 try{const audio=await speech.speak(answer.text.slice(0,1600),{settings:p,signal});stop(signal);pcmInfo(audio);return {status:'spoken',transcript,answer,audio,spokenTextTruncated:answer.text.length>1600};}
 catch{stop(signal);return {status:'text',transcript,answer,speechUnavailable:true};}
}
module.exports={LANG,VOICES,preferences,sample,pcmInfo,createSpeechRuntime,voiceTurn};
