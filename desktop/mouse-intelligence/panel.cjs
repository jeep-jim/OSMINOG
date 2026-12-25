'use strict';
const path=require('node:path'),{pathToFileURL}=require('node:url'),{randomBytes}=require('node:crypto');
const {runNativeTask}=require('./native.cjs');
const {probe,statusText,startSystem,listVoices,voiceSettings,createSystemSpeech}=require('./apple-system.cjs');
function isPanelOwner(e,panel,url,access,visible=true){
 if(!access||!panel||panel.isDestroyed()||(visible&&!panel.isVisible()))return false;
 const wc=panel.webContents;
 return wc.getURL()===url&&e.sender===wc&&!!e.senderFrame&&e.senderFrame===wc.mainFrame&&e.senderFrame.url===url;
}
function install({electron,win,browser,trusted,available}){
 const {app,BrowserWindow,ipcMain,dialog,powerMonitor,systemPreferences}=electron;
 const url=pathToFileURL(path.join(__dirname,'panel.html')).href;
 let panel=null,sessionAbort=null,taskAbort=null,runtime=null,busy=false,disposed=false,speech=null,speechAbort=null,voicePrefs={voice:"",language:"ru",spokenReplies:true},mic=null,micTimer=null;
 let cache=null, probePending=null, voices=[];
 async function systemState(force=false){
  if(!force&&cache&&Date.now()-cache.at<30000)return cache;
  if(probePending)return probePending;
  probePending=(async()=>{const signal=AbortSignal.timeout(20000);
   const [cap,availableVoices]=await Promise.all([probe(signal),listVoices(signal)]);
   voices=availableVoices;
   if(!voices.some(v=>v.id===voicePrefs.voice&&v.language===voicePrefs.language)){
    const first=voices.find(v=>v.language==='ru')||voices.find(v=>v.language==='en');if(first)voicePrefs={...voicePrefs,voice:first.id,language:first.language};
   }
   return cache={...cap,at:Date.now()};
  })().finally(()=>{probePending=null;});
  return probePending;
 }
 async function prepareVoice(){
  if(!voicePrefs.voice)return false;
  stopSpeech();speechAbort=new AbortController();
  speech=await createSystemSpeech({settings:voicePrefs,voices,capabilities:await systemState(),signal:speechAbort.signal});return true;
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
 function own(e,visible=true){if(!isPanelOwner(e,panel,url,!disposed&&available()===true&&!win.isDestroyed(),visible))throw Error('Нет разрешения Mouse');}
 async function op(e,action,value){own(e,action!=='state');
  if(action==='state'){const cap=await systemState();own(e,false);return {capabilities:cap,statusText:cap.status==='available'?'Системная модель готова.':statusText(cap.status),running:runtime?.isAlive()===true,busy,voiceReady:!!speech,micReady:speech?.canRecognize===true,voicePrefs,voices};}
  if(action==='stop'){stop();return true;}if(action==='cancel'){stopTask();return true;}
  if(action==='mic-cancel'){stopMic();return true;}
  if(action==='voice-settings'){if(busy||mic)throw Error('Сначала завершите текущую операцию');await systemState();const v=await voiceSettings(value,voices);own(e);voicePrefs=v;if(runtime?.isAlive())await prepareVoice();return true;}
  if(action==='mic-start'){
   if(busy||mic||!speech?.canRecognize||!runtime?.isAlive()||!panel.isFocused())throw Error('Локальное распознавание речи этого языка недоступно');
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
   if(action==='voice-preview'){
    if(!speech)throw Error('Нет выбранного установленного голоса');
    taskAbort=new AbortController();return await speech.preview(taskAbort.signal);
   }
   if(action==='start'){
    if(runtime?.isAlive())return true;
    const cap=await systemState(true);own(e);
    if(cap.status!=='available')throw Error(statusText(cap.status));
    stopTask();sessionAbort?.abort();runtime?.stop();runtime=null;sessionAbort=new AbortController();
    try{runtime=await startSystem({signal:sessionAbort.signal,capabilities:cap});own(e);
     if(voicePrefs.voice)try{await prepareVoice();}catch{stopSpeech();}return true;
    }catch(err){stop();throw err;}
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
    const result=await runNativeTask({browser,win,electron,policy:{scope:'home',shell:true,control:true,minutes:15},ownerValid,approve,signal,task:value,runtime:session,visualTask:/экран|слепок|скриншот|картинк|что.*видишь|screen|image|picture|visual/i.test(value),onProgress:announce});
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
module.exports={install,isPanelOwner};
