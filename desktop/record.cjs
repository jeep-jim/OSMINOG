'use strict';
const {BrowserWindow,session,desktopCapturer,dialog,ipcMain,app}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),{pathToFileURL}=require('node:url');
let panel;
let remote;
exports.action=(owner,action)=>{
 if(!panel||panel.isDestroyed()||panel.recordOwner!==owner||!panel.mouseRecording||!['pause','stop'].includes(action))return false;
 panel.webContents.send('record-action',action);return true;
};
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
 if(panel&&!panel.isDestroyed()){if(panel.mouseRecording||panel.preparing)return;panel.restore();panel.show();return}
 const partition='mouse-local-record',ses=session.fromPartition(partition);
 const url=pathToFileURL(path.join(__dirname,'record.html')).href;
 const w=panel=new BrowserWindow({...(process.platform==='darwin'?{parent:owner}:{}),width:360,height:194,useContentSize:true,resizable:false,maximizable:false,fullscreenable:false,show:false,alwaysOnTop:true,autoHideMenuBar:true,title:'Запись экрана',backgroundColor:'#192331',webPreferences:{partition,preload:path.join(__dirname,'record-pre.cjs'),backgroundThrottling:false,sandbox:true,contextIsolation:true,nodeIntegration:false}});
 w.recordOwner=owner;
 const state=value=>{if(owner.webContents&&!owner.isDestroyed()&&!owner.webContents.isDestroyed())owner.webContents.send('mouse:record-state',value)};
 const back=()=>{if(owner.webContents&&!owner.isDestroyed()&&!owner.isMinimized()&&owner.isVisible()){app.focus();owner.focus()}};
 const wc=w.webContents;
 const monitor=()=>require('electron').screen.getDisplayMatching(owner.getBounds());
 function compact(active){
  const {x,y,width,height}=monitor().workArea;
  w.setResizable(true);
  w.setContentSize(active?314:360,active?58:194);
  w.setResizable(false);w.setMaximizable(false);
  const b=w.getBounds();
  w.setPosition(Math.round(x+(active?width-b.width-16:(width-b.width)/2)),Math.round(y+(active?16:(height-b.height)/2)));
 }
 compact(false);w.once('ready-to-show',()=>{if(!w.isDestroyed()){compact(false);w.show()}});
 wc.setWindowOpenHandler(()=>({action:'deny'}));wc.on('will-navigate',e=>e.preventDefault());
 let displayId;let delegated=false,controls,screen,handle,file,busy=false,writing=false,choosing=false;
 const local=f=>!w.isDestroyed()&&f===wc.mainFrame&&f.url===url;
 const permit=(c,p,d)=>c===wc&&local(c.mainFrame)&&busy&&(p==='display-capture'||(p==='media'&&!d?.mediaTypes?.includes('video')));
 ses.setPermissionCheckHandler((c,p,o,d)=>permit(c,p,d));
 ses.setPermissionRequestHandler((c,p,cb,d)=>cb(permit(c,p,d)));
 const picker=process.platform==='darwin'&&Number(require('node:os').release().split('.')[0])>=24;
 const setSource=useSystemPicker=>ses.setDisplayMediaRequestHandler((req,cb)=>{
  if(!local(req.frame)||!screen||!busy)return cb({});
  const target=screen;screen=null;
  const grant=video=>{
   if(!video||!local(req.frame)||!busy||target.file&&target.file!==file)return cb({});
   displayId=video.display_id;cb(req.audioRequested?{video,audio:'loopback'}:{video});
  };
  if(target.lookup)list().then(items=>grant(items.find(s=>String(s.display_id)===target.id)||(items.length===1?items[0]:null)),()=>cb({}));
  else grant(target);
 },{useSystemPicker});
 setSource(false);
 const channel='mouse:record-panel';
 const list=()=>desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:0,height:0}});
 async function displayForAudio(id){
  // Resolve the actual display before requesting a paired screen + loopback
  // stream. Never guess between displays or silently substitute a microphone.
  let timeout;
  try{
   const items=await Promise.race([list(),new Promise((_,reject)=>{
    timeout=setTimeout(()=>reject(Error('macOS не вернула список экранов. Повторите запись.')),8000)
   })]);
   const match=items.find(item=>String(item.display_id)===id)||(items.length===1?items[0]:null);
   if(!match)throw Error(items.length?'Переместите Mouse на экран для записи и повторите.':'macOS не предоставила экран для записи.');
   return match;
  }finally{clearTimeout(timeout)}
 }
 async function finish(saving=false){
  if(w.mouseRecording)state(null);
  controls?.close();controls=null;delegated=false;const h=handle;handle=null;screen=null;
  try{await h?.close()}finally{busy=false;if(!w.isDestroyed()){w.mouseRecording=false;w.preparing=saving;if(!saving||process.platform!=='darwin'){if(process.platform==='darwin'){w.setFocusable?.(true);w.setIgnoreMouseEvents(false);w.setOpacity(1)}compact(false);w.setTitle('Запись экрана');w.show()}}}
 }
 ipcMain.handle(channel,async(e,op,arg)=>{
  if(!local(e.senderFrame))throw Error('Access denied');
  if(op==='pickerSupported')return picker;
  if(op==='microphone'&&!busy&&!choosing){
   if(process.platform!=='darwin')return true;
   const prefs=require('electron').systemPreferences;
   const status=prefs.getMediaAccessStatus('microphone');
   if(status==='granted')return true;
   choosing=true;w.hide();
   try{return (status==='not-determined'||status==='unknown')&&await prefs.askForMediaAccess('microphone')}finally{choosing=false;if(!w.isDestroyed())w.show()}
  }
  if(op==='begin'&&!busy&&!choosing){
   choosing=true;
   try{
    const id=String(monitor().id);
    const access=process.platform==='darwin'?require('electron').systemPreferences.getMediaAccessStatus('screen'):'granted';
    const permitted=access==='granted';
    let src;
    if(process.platform==='darwin'){
     if(access==='restricted')throw Error('Запись экрана ограничена политикой macOS.');
     if(arg==='system'||arg!=='picker'&&(!picker||access!=='denied')){
      if(arg==='system')src=await displayForAudio(id);
      else src={lookup:true,id};
     }
    }
    else if(!picker){
     let timer;try{
     const items=await Promise.race([list(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Экран не отвечает")),5000)})]).catch(err=>{if(!picker)throw err;return []});
     src=items.find(s=>String(s.display_id)===id)||(items.length===1?items[0]:null);
     }finally{clearTimeout(timer)}
    }
    const system=!src&&picker;
    if(!system&&!src)throw Error('Нет доступа к экрану. Разрешите запись экрана для Mouse и полностью перезапустите приложение.');
    setSource(system);
    file=path.join(app.getPath('temp'),'Mouse-'+require('node:crypto').randomUUID()+'.webm');
    handle=await fs.open(file,'wx',0o600);displayId=src?.display_id;screen=src?.lookup?{...src,file}:src;busy=true;w.preparing=process.platform==='darwin';if(process.platform==='darwin'){w.setIgnoreMouseEvents(true);w.setOpacity(0)}return system?"picker":"direct";
   }finally{choosing=false}
  }
  if(!busy)throw Error('No recording');
  if(op==='clock'&&w.mouseRecording&&typeof arg==='string'&&/^[●Ⅱ] [0-9]{2}:[0-9]{2}:[0-9]{2}$/.test(arg)){
   state(arg);controls?.clock?.(arg.slice(2));return true;
  }
  if(op==='pause'){controls?.pause(arg);return}
  if(op==='active'){
   compact(true);
   try{controls=await require('./record-controls.cjs').controls(w)}
   catch{
    if(process.platform==='darwin')throw Error('Не удалось открыть управление записью в строке меню.');
    controls=null;w.setTitle('● Запись экрана — управление в панели');w.show();return false;
   }
   w.setTitle('● Запись экрана');
   if(process.platform==='darwin'){
    w.mouseRecording=true;w.preparing=false;w.hide();w.setFocusable(false);back();
    await new Promise(resolve=>setTimeout(resolve,350));
    if(w.isDestroyed()||w.isVisible())throw Error('Не удалось скрыть панель записи.');
   }else w.showInactive();
   return true;
  }
  if(op==='chunk'&&arg instanceof Uint8Array&&!writing){
   writing=true;try{await handle.writeFile(arg)}finally{writing=false}return
  }
  if(op==='end'&&!writing){const size=(await handle.stat().catch(()=>null))?.size;const macSave=process.platform==='darwin'&&!!size;await finish(macSave);if(!size){if(size===0)await fs.unlink(file).catch(()=>{});return ''}
   const parent=macSave?owner:w;
   try{
   const name='Mouse-'+new Date().toISOString().slice(0,19).replace(/:/g,'-')+'.webm';
   for(;;){
    const fixture=process.env.CI==='true'&&process.env.MOUSE_TEST_MINIMIZE==='yes'&&process.env.MOUSE_TEST_PROFILE&&path.isAbsolute(process.env.MOUSE_TEST_PROFILE);
    const result=fixture?{filePath:path.join(process.env.MOUSE_TEST_PROFILE,'capture-'+require('node:crypto').randomUUID()+'.webm')}:await dialog.showSaveDialog(parent,{title:'Сохранить запись',defaultPath:path.join(app.getPath('downloads'),name),filters:[{name:'WebM',extensions:['webm']}]});
    if(result.canceled){
     const {response}=await dialog.showMessageBox(parent,{message:'Удалить несохранённое видео?',buttons:['Вернуться к сохранению','Удалить'],cancelId:0});
     if(!response)continue;
     await fs.unlink(file);return '';
    }
    const dest=/\.webm$/i.test(result.filePath)?result.filePath:result.filePath+'.webm';
    try{await fs.copyFile(file,dest,require('node:fs').constants.COPYFILE_EXCL)}
    catch{await dialog.showMessageBox(parent,{message:'Файл уже существует или папка недоступна. Выберите другое имя или папку.'});continue}
    await fs.unlink(file).catch(()=>{});
    try{download({source:'recording',id:'recording:'+require('node:crypto').randomUUID(),path:dest,name:path.basename(dest),totalBytes:size,receivedBytes:size,state:'completed'})}catch{}
    if(fixture)await require('./record-player.cjs').open(dest);
    return dest
   }
   }finally{if(macSave&&!w.isDestroyed()){back();setImmediate(()=>{if(!w.isDestroyed()&&!busy)w.destroy()})}}
  }
  throw Error('Invalid recording state');
 });
 w.on('close',e=>{if(busy&&!wc.isCrashed()){e.preventDefault();wc.send('record-action','stop')}});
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
   const {response}=await dialog.showMessageBox(w,{message:'Записать весь экран с окном Mouse?',detail:'Будут видны все приложения и уведомления. Звук — '+audio+'. Видео останется на устройстве.',buttons:['Отмена','Начать запись'],defaultId:0,cancelId:0});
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
