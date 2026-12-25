'use strict';
// Native offline ASR and VITS. Only signed/pinned publisher archives are fetched;
// only trusted Mouse code chooses binaries, flags, model files, and output paths.
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {execFile}=require('node:child_process'),{promisify}=require('node:util');
const {download}=require('./runtime.cjs'),{runtime,linuxRuntime,asr,russianAsr,voices}=require('./speech-assets.cjs'),{pcmInfo}=require('./voice.cjs');
const exec=promisify(execFile);
const check=s=>{if(!s||s.aborted)throw Error('Голос остановлен');};
function voiceSettings(settings={}){
 if(!settings||typeof settings!=='object'||Array.isArray(settings))throw Error('Некорректные настройки голоса');
 const voice=voices.find(v=>v.id===(settings.voice??'dmitri'));if(!voice)throw Error('Неподдерживаемый голос');
 const language=settings.language??voice.language;if(!['ru','en','auto'].includes(language))throw Error('Неподдерживаемый язык');
 if(settings.spokenReplies!==undefined&&typeof settings.spokenReplies!=='boolean')throw Error('Некорректные настройки голоса');
 return {voice,language,spokenReplies:settings.spokenReplies===true};
}
async function inspect(p,dir=false){const st=await fs.lstat(p);if(st.isSymbolicLink()||!(dir?st.isDirectory():st.isFile()))throw Error('Неверный файл речевого пакета');return p;}
async function find(root,name,dir=false,depth=0){if(depth>6)return null;for(const e of await fs.readdir(root,{withFileTypes:true})){const p=path.join(root,e.name);if(e.name===name&&(dir?e.isDirectory():e.isFile()))return p;if(e.isDirectory()){const f=await find(p,name,dir,depth+1);if(f)return f;}}return null;}
async function requireAsset(root,name,dir=false){const f=await find(root,name,dir);if(!f)throw Error('В пакете нет '+name);return inspect(f,dir);}
async function unpack(archive,dest,signal){check(signal);await fs.mkdir(dest,{recursive:true,mode:0o700});await exec('/usr/bin/tar',['-xjf',archive,'-C',dest],{signal,timeout:90000,maxBuffer:1024*1024});check(signal);}
async function withJob(fn){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-speech-'));try{return await fn(dir);}finally{await fs.rm(dir,{recursive:true,force:true});}}
function parseASR(out){const found=[];for(const line of String(out).split(/\r?\n/)){const pos=line.indexOf('{');if(pos<0)continue;try{const r=JSON.parse(line.slice(pos));if(typeof r.text==='string'&&r.text.trim())found.push(r.text.trim());}catch{}}
 if(found.length!==1||found[0].length>12000)throw Error('Не удалось получить однозначное распознавание речи');return found[0];}
function hasSpeech(wav){let sum=0,n=0,peak=0;for(let i=12;i+8<=wav.length;){const len=wav.readUInt32LE(i+4),end=i+8+len;if(wav.toString('ascii',i,i+4)==='data'){for(let j=i+8;j+1<end;j+=2){const x=wav.readInt16LE(j);sum+=x*x;n++;peak=Math.max(peak,Math.abs(x));}break;}i=end+(len%2);}return n>=4800&&peak>=200&&Math.sqrt(sum/Math.max(n,1))>=45;}
async function createLocalSpeech({root,settings,signal,onProgress=()=>{},platform=process.platform,arch=process.arch}={}){
 check(signal);const isMac=platform==='darwin'&&arch==='arm64',isLinux=platform==='linux'&&arch==='x64';if(!isMac&&!isLinux)throw Error('Голосовой пакет пока для Apple Silicon');
 const p=voiceSettings(settings);await fs.mkdir(root,{recursive:true,mode:0o700});await inspect(root,true);
 const russian=p.language==='ru';const files=[isMac?runtime:linuxRuntime,russian?russianAsr:asr,p.voice.asset],stats=await fs.statfs(root);if(stats.bavail*stats.bsize<3*1024**3)throw Error('Освободите 3 ГиБ на диске для голосового пакета');
 onProgress({phase:'voice-prepare'});const archives=[];for(const f of files)archives.push(await download(root,f,signal,onProgress));
 const area=await fs.mkdtemp(path.join(root,'speech-'));let stopped=false,busy=false;
 const close=async()=>{stopped=true;await fs.rm(area,{recursive:true,force:true});};
 try{
  for(let i=0;i<archives.length;i++)await unpack(archives[i],path.join(area,String(i)),signal);
  const engine=path.join(area,'0'),asrDir=path.join(area,'1'),ttsDir=path.join(area,'2');
  const recognizer=await requireAsset(engine,'sherpa-onnx-offline'),synth=await requireAsset(engine,'sherpa-onnx-offline-tts');
  const asrArgs=russian?['--nemo-ctc-model='+await requireAsset(asrDir,'model.int8.onnx'),'--tokens='+await requireAsset(asrDir,'tokens.txt')]:['--whisper-encoder='+await requireAsset(asrDir,'small-encoder.int8.onnx'),'--whisper-decoder='+await requireAsset(asrDir,'small-decoder.int8.onnx'),'--tokens='+await requireAsset(asrDir,'small-tokens.txt'),'--whisper-language='+(p.language==='auto'?'':p.language),'--whisper-task=transcribe'];
  const model=await requireAsset(ttsDir,p.voice.base+'.onnx'),vitsTokens=await requireAsset(ttsDir,'tokens.txt'),data=await requireAsset(ttsDir,'espeak-ng-data',true);
  const lib=path.join(path.dirname(recognizer),'..','lib');
  const env={HOME:os.homedir(),PATH:'/usr/bin:/bin',TMPDIR:os.tmpdir(),...(isMac?{DYLD_LIBRARY_PATH:lib}:{LD_LIBRARY_PATH:lib}),OMP_NUM_THREADS:'2'};
  async function one(s,fn){check(s);if(stopped||busy)throw Error('Голосовой движок недоступен');busy=true;try{return await withJob(fn);}finally{busy=false;}}
  async function run(exe,args,s){check(s);try{return await exec(exe,args,{signal:s,timeout:120000,maxBuffer:1024**2,cwd:path.dirname(exe),env});}catch(e){check(s);throw Error('Локальный голосовой движок не завершил обработку');}}
  async function transcribe(wav,{settings={},signal:s}={}){
   const info=pcmInfo(wav,{input:true});if(info.seconds>30||!hasSpeech(wav))throw Error('Речь не обнаружена. Повторите запись.');
   const next=voiceSettings({...settings,voice:p.voice.id});if(next.language!==p.language)throw Error('Сначала загрузите пакет для выбранного языка');
   return one(s,async dir=>{const src=path.join(dir,'speech.wav');await fs.writeFile(src,wav,{mode:0o600,flag:'wx'});
    const r=await run(recognizer,['--num-threads=2','--provider=cpu',...asrArgs,src],s);
    check(s);return parseASR(r.stdout+'\n'+r.stderr);
   });
  }
  async function speak(text,{signal:s}={}){
   if(typeof text!=='string'||!text.trim()||text.length>1600||text.includes('\u0000'))throw Error('Недопустимый текст озвучки');
   return one(s,async dir=>{const file=path.join(dir,'reply.wav');await run(synth,['--num-threads=2','--provider=cpu','--vits-model='+model,'--vits-tokens='+vitsTokens,'--vits-data-dir='+data,'--output-filename='+file,' '+text],s);check(s);
    const st=await fs.lstat(file);if(!st.isFile()||st.isSymbolicLink()||st.size>32*1024**2)throw Error('Некорректная озвучка');const wav=await fs.readFile(file);pcmInfo(wav);return wav;});
  }
  return Object.freeze({voice:p.voice.id,language:p.language,transcribe,speak,preview:s=>speak(p.voice.sample,{signal:s}),close});
 }catch(e){await close();throw e;}
}
module.exports={createLocalSpeech,voiceSettings,parseASR,hasSpeech,voices};
