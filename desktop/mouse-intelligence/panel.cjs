'use strict';
const path=require('node:path'),{pathToFileURL}=require('node:url'),{randomBytes}=require('node:crypto');
const {runNativeTask}=require('./native.cjs'),{startRuntime}=require('./runtime.cjs'),{assets,G}=require('./models.cjs');
function install({electron,win,browser,trusted,available}){
 const {app,BrowserWindow,ipcMain,dialog,powerMonitor}=electron;
 const url=pathToFileURL(path.join(__dirname,'panel.html')).href;
 let panel=null,sessionAbort=null,taskAbort=null,runtime=null,busy=false,disposed=false;
 const usable=()=>!disposed&&available()===true&&!win.isDestroyed()&&panel&&!panel.isDestroyed()&&panel.isVisible()&&panel.webContents.getURL()===url;
 const announce=data=>{if(panel&&!panel.isDestroyed()&&panel.webContents.getURL()===url)panel.webContents.send('mouse:intelligence-progress',data);};
 const stopTask=()=>{taskAbort?.abort();};
 const stop=()=>{stopTask();sessionAbort?.abort();runtime?.stop();runtime=null;};
 const close=()=>{stop();if(panel&&!panel.isDestroyed())panel.close();};
 const timer=setInterval(()=>{if(panel&&!panel.webContents.isLoading()&&!usable())close();},750);timer.unref();
 async function open(e){trusted(e);if(!available()||process.platform!=='darwin'||process.arch!=='arm64')return false;
  if(panel&&!panel.isDestroyed()){panel.show();panel.focus();return true;}
  panel=new BrowserWindow({parent:win,modal:false,width:460,height:640,minWidth:360,minHeight:480,title:'Mouse Intelligence',backgroundColor:'#161d27',show:false,webPreferences:{preload:path.join(__dirname,'panel-preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,partition:'mouse-intelligence-'+randomBytes(12).toString('hex')}});
  const current=panel,wc=panel.webContents;
  wc.session.setPermissionRequestHandler((_wc,_permission,cb)=>cb(false));wc.session.setPermissionCheckHandler(()=>false);
  wc.setWindowOpenHandler(()=>({action:'deny'}));wc.on('will-navigate',event=>event.preventDefault());
  wc.on('render-process-gone',close);current.on('hide',stop);current.on('closed',()=>{stop();if(panel===current)panel=null;});
  await current.loadURL(url);if(current.isDestroyed()||!available()){close();return false;}current.show();return true;
 }
 function own(e){if(!usable()||e.sender!==panel.webContents||e.senderFrame!==panel.webContents.mainFrame||e.senderFrame.url!==url)throw Error('Нет разрешения Mouse');}
 async function op(e,action,value){own(e);
  if(action==='state')return {running:runtime?.isAlive()===true,busy,models:Object.entries(assets).map(([id,m])=>({id,label:m.label,minMemory:Math.ceil(m.memory/G),downloadGiB:Math.ceil(m.files.reduce((n,f)=>n+f.maxBytes,0)/G)}))};
  if(action==='stop'){stop();return true;}if(action==='cancel'){stopTask();return true;}if(busy)throw Error('Mouse выполняет задачу');
  busy=true;
  try{
   if(action==='start'){
    if(typeof value!=='string'||!Object.hasOwn(assets,value))throw Error('Выберите модель');
    if(runtime?.isAlive())throw Error('Сначала остановите текущую модель');
    const model=assets[value],choice=await dialog.showMessageBox(panel,{type:'question',buttons:['Загрузить и запустить','Отмена'],defaultId:1,cancelId:1,title:'Локальный ИИ Mouse',message:model.label,detail:'Модель и движок будут загружены на ваш компьютер из официальных источников. Используются память, диск и вычисления этого Mac. Рабочие данные не отправляются в облако.'});
    own(e);if(choice.response!==0)return false;
    stop();sessionAbort=new AbortController();const signal=sessionAbort.signal;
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
    return await runNativeTask({browser,win,electron,policy:{scope:'home',shell:true,control:true,minutes:15},ownerValid,approve,signal,task:value,runtime:session,visualTask:true,onProgress:announce});
   }
   throw Error('Неизвестная команда');
  }finally{busy=false;taskAbort=null;}
 }
 ipcMain.handle('mouse:intelligence-open',open);ipcMain.handle('mouse:intelligence',op);
 const dispose=()=>{if(disposed)return;disposed=true;clearInterval(timer);close();ipcMain.removeHandler('mouse:intelligence-open');ipcMain.removeHandler('mouse:intelligence');powerMonitor.removeListener('lock-screen',close);powerMonitor.removeListener('suspend',close);};
 powerMonitor.on('lock-screen',close);powerMonitor.on('suspend',close);win.once('closed',dispose);app.once('will-quit',dispose);return {dispose};
}
module.exports={install};
