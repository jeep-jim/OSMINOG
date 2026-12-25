'use strict';
const path=require('node:path'),{pathToFileURL}=require('node:url'),{randomBytes}=require('node:crypto');
const os=require('node:os');
const {runNativeTask}=require('./native.cjs'),{startRuntime,availableMemory}=require('./runtime.cjs'),{assets,G}=require('./models.cjs');
const {createLocalSpeech,voiceSettings,voices}=require('./speech-local.cjs');
function install({electron,win,browser,trusted,available}){
 const {app,BrowserWindow,ipcMain,dialog,powerMonitor,systemPreferences}=electron;
 const url=pathToFileURL(path.join(__dirname,'panel.html')).href;
 let panel=null,sessionAbort=null,taskAbort=null,runtime=null,busy=false,disposed=false,speech=null,speechAbort=null,voicePrefs={voice:"dmitri",language:"ru",spokenReplies:true},mic=null,micTimer=null;
 let hardwareCache=null;
 async function hardware(){
  if(hardwareCache&&Date.now()-hardwareCache.at<8000)return hardwareCache;
  const total=os.totalmem(),available=await availableMemory(AbortSignal.timeout(3500));
  const fits=id=>available>=assets[id].memory&&total>=assets[id].memory+G;
  return hardwareCache={at:Date.now(),totalGiB:Math.round(total/G),availableGiB:Math.floor(available/G),suggested:fits('qwen')?'qwen':fits('tiny')?'tiny':null,fit:Object.fromEntries(Object.keys(assets).map(id=>[id,fits(id)]))};
 }
 const usable=()=>!disposed&&available()===true&&!win.isDestroyed()&&panel&&!panel.isDestroyed()&&panel.isVisible()&&panel.webContents.getURL()===url;
 const announce=data=>{if(panel&&!panel.isDestroyed()&&panel.webContents.getURL()===url)panel.webContents.send('mouse:intelligence-progress',data);};
 const stopMic=()=>{clearTimeout(micTimer);micTimer=null;mic=null;announce({phase:"mic-stop"});};
 const stopSpeech=()=>{stopMic();speechAbort?.abort();const old=speech;speech=null;if(old)void old.close().catch(()=>{});};
 const stopTask=()=>{taskAbort?.abort();stopMic();announce({phase:"audio-stop"});};
 const stop=()=>{stopTask();stopSpeech();sessionAbort?.abort();runtime?.stop();runtime=null;};
 const close=()=>{stop();if(panel&&!panel.isDestroyed())panel.close();};
 const timer=setInterval(()=>{if(panel&&!panel.webContents.isLoading()&&!usable())close();},750);timer.unref();
 async function open(e){trusted(e);if(!available()||process.platform!=='darwin'||process.arch!=='arm64')return false;
  if(panel&&!panel.isDestroyed()){panel.show();panel.focus();return true;}
  panel=new BrowserWindow({parent:win,modal:false,width:460,height:640,minWidth:360,minHeight:480,title:'Mouse Intelligence',backgroundColor:'#161d27',show:false,webPreferences:{preload:path.join(__dirname,'panel-preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,partition:'mouse-intelligence-'+randomBytes(12).toString('hex')}});
  const current=panel,wc=panel.webContents;
  const allowedMic=(request,permission,d)=>usable()&&mic&&Date.now()<mic.until&&request===wc&&permission==='media'&&d?.isMainFrame===true&&d.requestingUrl===url;
  wc.session.setPermissionRequestHandler((request,permission,cb,d)=>cb(!!(allowedMic(request,permission,d)&&Array.isArray(d.mediaTypes)&&d.mediaTypes.length===1&&d.mediaTypes[0]==='audio')));
  wc.session.setPermissionCheckHandler((request,permission,_origin,d)=>!!(allowedMic(request,permission,d)&&d.mediaType==='audio'));
  wc.setWindowOpenHandler(()=>({action:'deny'}));wc.on('will-navigate',event=>event.preventDefault());
  wc.on('render-process-gone',close);current.on('hide',stop);current.on('closed',()=>{stop();if(panel===current)panel=null;});
  await current.loadURL(url);if(current.isDestroyed()||!available()){close();return false;}current.show();return true;
 }
 function own(e){if(!usable()||e.sender!==panel.webContents||e.senderFrame!==panel.webContents.mainFrame||e.senderFrame.url!==url)throw Error('Нет разрешения Mouse');}
 async function op(e,action,value){own(e);
  if(action==='state')return {hardware:await hardware(),running:runtime?.isAlive()===true,busy,voiceReady:!!speech,voicePrefs,voices:voices.map(v=>({id:v.id,label:v.label,language:v.language})),models:Object.entries(assets).map(([id,m])=>({id,label:m.label,minMemory:Math.ceil(m.memory/G),downloadGiB:Math.ceil(m.files.reduce((n,f)=>n+f.maxBytes,0)/G)}))};
  if(action==='stop'){stop();return true;}if(action==='cancel'){stopTask();return true;}
  if(action==='mic-cancel'){stopMic();return true;}
  if(action==='voice-settings'){if(busy||mic)throw Error('Сначала завершите текущую операцию');const v=voiceSettings(value);if(speech&&(speech.voice!==v.voice.id||speech.language!==v.language))stopSpeech();voicePrefs={voice:v.voice.id,language:v.language,spokenReplies:v.spokenReplies};return true;}
  if(action==='mic-start'){
   if(busy||mic||!speech||!runtime?.isAlive()||!panel.isFocused())throw Error('Сначала запустите модель и голос');
   if(systemPreferences.getMediaAccessStatus('microphone')!=='granted'&&!await systemPreferences.askForMediaAccess('microphone'))throw Error('Разрешите микрофон в настройках macOS');
   own(e);if(busy||mic||!speech||!runtime?.isAlive())throw Error('Голос остановлен');
   mic={token:randomBytes(24).toString('hex'),until:Date.now()+36000};micTimer=setTimeout(stopMic,36000);return mic.token;
  }
  if(action==='mic-end'){
   if(!mic||!value||value.token!==mic.token||Date.now()>=mic.until||busy||!speech)throw Error('Запись не разрешена или истекла');
   const data=value.wav;stopMic();
   if(!(data instanceof ArrayBuffer)&&!ArrayBuffer.isView(data))throw Error('Неверная запись');
   const wav=Buffer.from(data instanceof ArrayBuffer?data:new Uint8Array(data.buffer,data.byteOffset,data.byteLength));
   if(wav.length>1000000)throw Error('Запись слишком длинная');
   busy=true;taskAbort=new AbortController();try{return await speech.transcribe(wav,{settings:voicePrefs,signal:taskAbort.signal});}finally{busy=false;taskAbort=null;}
  }
  if(busy||mic)throw Error('Mouse выполняет задачу');
  busy=true;
  try{
   if(action==='voice-prepare'){
    const v=voiceSettings(value);voicePrefs={voice:v.voice.id,language:v.language,spokenReplies:v.spokenReplies};
    if(speech?.voice===v.voice.id&&speech.language===v.language)return true;
    const consent=await dialog.showMessageBox(panel,{type:'question',buttons:['Загрузить голос','Отмена'],defaultId:1,cancelId:1,title:'Локальный голос Mouse',message:v.voice.label,detail:'Распознавание и нейронная озвучка работают только на этом Mac. Первый запуск потребует до 750 МБ загрузки. Микрофон будет включён только по кнопке записи.'});
    own(e);if(consent.response!==0)return false;
    stopSpeech();speechAbort=new AbortController();const signal=speechAbort.signal;
    try{speech=await createLocalSpeech({root:path.join(app.getPath('userData'),'Mouse-AI-НЕ-УДАЛЯТЬ','speech'),settings:voicePrefs,signal,onProgress:announce});own(e);return true;}catch(err){stopSpeech();throw err;}
   }
   if(action==='voice-preview'){
    if(!speech)throw Error('Сначала загрузите голосовой пакет');
    taskAbort=new AbortController();return await speech.preview(taskAbort.signal);
   }
   if(action==='start'){
    if(typeof value!=='string'||!Object.hasOwn(assets,value))throw Error('Выберите модель');
    if(runtime?.isAlive())throw Error('Сначала остановите текущую модель');
    const model=assets[value],choice=await dialog.showMessageBox(panel,{type:'question',buttons:['Загрузить и запустить','Отмена'],defaultId:1,cancelId:1,title:'Локальный ИИ Mouse',message:model.label,detail:'Модель и движок будут загружены на ваш компьютер из официальных источников. Используются память, диск и вычисления этого Mac. Рабочие данные не отправляются в облако.'});
    own(e);if(choice.response!==0)return false;
    stopTask();sessionAbort?.abort();runtime?.stop();runtime=null;sessionAbort=new AbortController();const signal=sessionAbort.signal;
    try{runtime=await startRuntime({root:path.join(app.getPath('userData'),'Mouse-AI-НЕ-УДАЛЯТЬ'),modelId:value,signal,onProgress:announce});own(e);return true;}catch(err){stop();throw err;}
   }
   if(action==='task'){
    if(typeof value!=='string'||!value.trim()||value.length>12000||runtime?.isAlive()!==true)throw Error('Сначала запустите модель и введите задачу');
    const session=runtime;
    const consent=await dialog.showMessageBox(panel,{type:'question',buttons:['Выполнить','Отмена'],defaultId:1,cancelId:1,title:'Доступ к Дому',message:'Разрешить Mouse выполнить эту задачу?',detail:value.slice(0,2000)+'\n\nДоступ только к разрешённым окнам и внутренним инструментам. Приватные страницы исключены. Действия подтверждаются отдельно.'});
    own(e);if(consent.response!==0)return {status:'cancelled',text:'Отменено'};
    if(session!==runtime||!session.isAlive())throw Error('Модель остановлена');
    taskAbort=new AbortController();const signal=taskAbort.signal;
    const ownerValid=()=>usable()&&runtime===session&&session.isAlive()&&!signal.aborted;
    const approve=async(details,cancel)=>{
     if(!ownerValid()||cancel?.aborted)return false;
     const safe=v=>String(v??'').slice(0,600);
     const answer=await dialog.showMessageBox(panel,{type:'question',buttons:['Разрешить','Отмена'],defaultId:1,cancelId:1,title:'Действие Mouse',message:'Разрешить действие: '+safe(details.action),detail:[details.site,details.title,details.target,details.value].map(safe).filter(Boolean).join('\n')});
     if(answer.response!==0||!ownerValid()||cancel?.aborted)return false;win.focus();return ownerValid()&&!cancel?.aborted;
    };
    win.focus();
    const result=await runNativeTask({browser,win,electron,policy:{scope:'home',shell:true,control:true,minutes:15},ownerValid,approve,signal,task:value,runtime:session,visualTask:true,onProgress:announce});
    if(speech&&voicePrefs.spokenReplies&&ownerValid()&&result?.text){
     try{announce({phase:'voice-speak'});const audio=await speech.speak(result.text.slice(0,1600),{signal});if(ownerValid())return {...result,audio};}catch{if(ownerValid())return {...result,speechUnavailable:true};}
    }
    return result;
   }
   throw Error('Неизвестная команда');
  }finally{busy=false;taskAbort=null;}
 }
 ipcMain.handle('mouse:intelligence-open',open);ipcMain.handle('mouse:intelligence',op);
 const dispose=()=>{if(disposed)return;disposed=true;clearInterval(timer);close();ipcMain.removeHandler('mouse:intelligence-open');ipcMain.removeHandler('mouse:intelligence');powerMonitor.removeListener('lock-screen',close);powerMonitor.removeListener('suspend',close);};
 powerMonitor.on('lock-screen',close);powerMonitor.on('suspend',close);win.once('closed',dispose);app.once('will-quit',dispose);return {dispose};
}
module.exports={install};
