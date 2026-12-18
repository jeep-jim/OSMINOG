'use strict';
const {BrowserWindow,session,desktopCapturer,dialog,ipcMain,app}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),{pathToFileURL}=require('node:url');
let panel;
let remote;
exports.command=async (owner,download,id,check,value)=>{
 check();
 if(['system','mic','both','silent'].includes(id)){
  if(panel&&!panel.isDestroyed()&&panel.isMinimized())throw Error('Панель записи уже открыта.');
  await exports.open(owner,download);check();
 }
 if(!remote)throw Error('Запись не запущена.');
 return remote(id,check,value);
};
exports.open=async (owner,download)=>{
 if(panel&&!panel.isDestroyed()){panel.restore();panel.show();return}
 const partition='mouse-local-record',ses=session.fromPartition(partition);
 const url=pathToFileURL(path.join(__dirname,'record.html')).href;
 const w=panel=new BrowserWindow({width:420,height:440,minWidth:380,minHeight:335,autoHideMenuBar:true,title:'Запись экрана',backgroundColor:'#192331',webPreferences:{partition,preload:path.join(__dirname,'record-pre.cjs'),backgroundThrottling:false,sandbox:true,contextIsolation:true,nodeIntegration:false}});
 const wc=w.webContents;
 wc.setWindowOpenHandler(()=>({action:'deny'}));wc.on('will-navigate',e=>e.preventDefault());
 let displayId;let delegated=false,controls,screen,handle,file,busy=false,writing=false,choosing=false;
 const local=f=>!w.isDestroyed()&&f===wc.mainFrame&&f.url===url;
 const permit=(c,p,d)=>c===wc&&local(c.mainFrame)&&busy&&(p==='display-capture'||(p==='media'&&!d?.mediaTypes?.includes('video')));
 ses.setPermissionCheckHandler((c,p,o,d)=>permit(c,p,d));
 ses.setPermissionRequestHandler((c,p,cb,d)=>cb(permit(c,p,d)));
 const picker=process.platform==='darwin'&&Number(require('node:os').release().split('.')[0])>=24;
 const setSource=useSystemPicker=>ses.setDisplayMediaRequestHandler((req,cb)=>{
  if(!local(req.frame)||!screen||!busy)return cb({});
  const video=screen;screen=null;cb(req.audioRequested?{video,audio:'loopback'}:{video});
 },{useSystemPicker});
 setSource(false);
 const channel='mouse:record-panel';
 const list=()=>desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:0,height:0}});
 async function finish(){
  controls?.close();controls=null;delegated=false;const h=handle;handle=null;screen=null;
  try{await h?.close()}finally{busy=false;if(!w.isDestroyed()){w.setTitle('Запись экрана');w.show()}}
 }
 ipcMain.handle(channel,async(e,op,arg)=>{
  if(!local(e.senderFrame))throw Error('Access denied');
  if(op==='list'){
   let options=[];
   try{options=(await list()).map(({id,name})=>({id,name}))}catch(err){if(!picker)throw err}
   if(picker)options.push({id:'system-picker',name:'Выбрать через macOS…'});
   return options;
  }
  if(op==='begin'&&!busy&&!choosing){
   choosing=true;
   try{
    const system=picker&&arg==='system-picker';
    const src=system?null:(await list()).find(x=>x.id===arg);if(!system&&!src)throw Error('Выберите доступный экран');
    file=path.join(app.getPath('temp'),'Mouse-'+require('node:crypto').randomUUID()+'.webm');
    handle=await fs.open(file,'wx',0o600);setSource(system);displayId=src?.display_id;screen=src;busy=true;return true;
   }finally{choosing=false}
  }
  if(!busy)throw Error('No recording');
  if(op==='pause'){controls?.pause(arg);return}
  if(op==='active'){try{controls=await require('./record-controls.cjs').controls(w)}catch{controls=null;w.setTitle('● Запись экрана — управление в панели');w.show();return false}w.setTitle('● Запись экрана — открыть для остановки');w.minimize();return}
  if(op==='chunk'&&arg instanceof Uint8Array&&!writing){
   writing=true;try{await handle.writeFile(arg)}finally{writing=false}return
  }
  if(op==='end'&&!writing){const size=(await handle.stat().catch(()=>null))?.size;await finish();if(!size){if(size===0)await fs.unlink(file).catch(()=>{});return ''}
   const name='Mouse-'+new Date().toISOString().slice(0,19).replace(/:/g,'-')+'.webm';
   for(;;){
    const result=await dialog.showSaveDialog(w,{title:'Сохранить запись',defaultPath:path.join(app.getPath('downloads'),name),filters:[{name:'WebM',extensions:['webm']}]});
    if(result.canceled){
     const {response}=await dialog.showMessageBox(w,{message:'Удалить несохранённое видео?',buttons:['Вернуться к сохранению','Удалить'],cancelId:0});
     if(!response)continue;
     await fs.unlink(file);return '';
    }
    const dest=/\.webm$/i.test(result.filePath)?result.filePath:result.filePath+'.webm';
    try{await fs.copyFile(file,dest,require('node:fs').constants.COPYFILE_EXCL)}
    catch{await dialog.showMessageBox(w,{message:'Файл уже существует или папка недоступна. Выберите другое имя или папку.'});continue}
    await fs.unlink(file).catch(()=>{});
    try{download({source:'recording',id:'recording:'+require('node:crypto').randomUUID(),path:dest,name:path.basename(dest),totalBytes:size,receivedBytes:size,state:'completed'})}catch{}
    return dest
   }}
  throw Error('Invalid recording state');
 });
 w.on('close',e=>{if(busy&&!wc.isCrashed()){e.preventDefault();w.minimize()}});
 w.on('closed',()=>{remote=null;ses.setPermissionRequestHandler(null);ses.setPermissionCheckHandler(null);ses.setDisplayMediaRequestHandler(null);ipcMain.removeHandler(channel);void finish().catch(()=>{});owner.off('closed',dispose)});
 function dispose(){if(!w.isDestroyed())w.destroy()}
 wc.on('render-process-gone',()=>w.destroy());owner.once('closed',dispose);
 await w.loadURL(url);
 remote=async(id,check,value)=>{
  check();
  if(!local(wc.mainFrame))throw Error('Запись недоступна.');
  if(delegated&&['system','mic','both','silent'].includes(id))throw Error('Запись уже запущена.');
  if(!delegated){
   const audio={system:'системный звук',mic:'микрофон',both:'системный звук и микрофон',silent:'без звука'}[id];
   if(!audio||busy)throw Error('Нет записи из 13-го окна.');
   const {response}=await dialog.showMessageBox(w,{message:'Записать весь первый экран?',detail:'Будут видны все приложения и уведомления. Звук — '+audio+'. Видео останется на устройстве.',buttons:['Отмена','Начать запись'],defaultId:0,cancelId:0});
   if(!response){w.close();return 'Запись отменена.'}
   check();if(busy)return 'Панель уже используется.';
   delegated=true;
  }
  check();
  if(id==='clear'||id==='mark'){
   if(!controls)throw Error('Запись ещё не началась.');
   controls.point(displayId,id==='mark'?JSON.parse(value):null);
   return id==='mark'?'Точка подсвечена.':'Подсветка снята.';
  }
  const result=await wc.executeJavaScript('window.recordCommand('+JSON.stringify(id)+')',true);
  if(id==='stop'||result==='Нет активной записи.'||result==='Экран недоступен.')delegated=false;
  return result;
 };
};
