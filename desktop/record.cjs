'use strict';
const {BrowserWindow,session,desktopCapturer,dialog,ipcMain,app}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),{pathToFileURL}=require('node:url');
const mac=process.platform==='darwin';
let panel;
exports.shutdown=async owner=>{
 const w=panel;
 if(!w||w.recordOwner!==owner||w.isDestroyed())return;
 if(w.nativeStop){w.quitting=true;w.nativeStop();await Promise.race([new Promise(r=>w.once("closed",r)),new Promise(r=>setTimeout(r,3000))]);}
 if(w.isDestroyed())return;
 if(w.mouseRecording){
  w.quitting=true;
  await new Promise(resolve=>{
   const timeout=setTimeout(resolve,3000);
   w.once('closed',()=>{clearTimeout(timeout);resolve()});
   try{w.webContents.send('record-action','stop')}catch{clearTimeout(timeout);resolve()}
  });
 }
 if(!w.isDestroyed())w.destroy();
};
// The application menu remains reachable when the capture renderer is stuck.
exports.recover=owner=>{
 if(!mac||!owner||owner.isDestroyed())return;
 app.show();if(owner.isMinimized())owner.restore();owner.show();owner.focus();
 const w=panel;
 if(!w||w.isDestroyed()||w.recordOwner!==owner)return;
 if(w.nativeStop){w.nativeStop();return}
 if(!w.mouseRecording){w.destroy();return}
 try{w.webContents.send('record-action','stop')}catch{}
 const timer=setTimeout(()=>{if(!w.isDestroyed())w.destroy()},3000);
 w.once('closed',()=>clearTimeout(timer));
};
let remote;
exports.action=(owner,action)=>{
 if(panel&&!panel.isDestroyed()&&panel.recordOwner===owner&&action==='stop'){
  if(panel.nativeStop){panel.nativeStop();return true}
  if(panel.preparing&&!panel.mouseRecording){panel.destroy();return true}
 }
 if(panel?.nativeStop)return false;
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
exports.open=async (owner,download,quick=false)=>{
 if(panel&&!panel.isDestroyed()){if(panel.mouseRecording)return;if(panel.preparing)return;panel.restore();panel.show();return}
 const partition='mouse-local-record',ses=session.fromPartition(partition);
 const url=pathToFileURL(path.join(__dirname,'record.html')).href;
 const w=panel=new BrowserWindow({width:360,height:194,useContentSize:true,resizable:false,maximizable:false,fullscreenable:false,show:false,alwaysOnTop:!mac,autoHideMenuBar:true,title:'Запись экрана',backgroundColor:'#192331',webPreferences:{partition,preload:path.join(__dirname,'record-pre.cjs'),backgroundThrottling:false,sandbox:true,contextIsolation:true,nodeIntegration:false}});
 w.recordOwner=owner;
 if(quick)w.preparing=true;
 const state=value=>{if(owner.webContents&&!owner.isDestroyed()&&!owner.webContents.isDestroyed())owner.webContents.send('mouse:record-state',value)};
 const back=()=>{if(owner.webContents&&!owner.isDestroyed()&&!owner.isMinimized()&&!app.isHidden?.()){
  if(!owner.isVisible())owner.show();
  owner.focus();
 }};
 let watchdog;
 function arm(ms){
  clearTimeout(watchdog);
  if(mac&&owner.webContents)watchdog=setTimeout(()=>{
   if(w.isDestroyed()||w.quitting)return;
   w.destroy();back();
   if(!owner.isDestroyed())owner.webContents.send('browser:error','Запись не отвечает и остановлена. Проверьте файл в Загрузках.');
  },ms);
 }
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
 compact(false);w.once('ready-to-show',()=>{if(!w.isDestroyed()&&!quick&&!w.preparing){compact(false);w.show()}});
 wc.setWindowOpenHandler(()=>({action:'deny'}));wc.on('will-navigate',e=>e.preventDefault());
 let displayId;let delegated=false,controls,screen,handle,file,busy=false,writing=false,choosing=false;
 const local=f=>!w.isDestroyed()&&f===wc.mainFrame&&f.url===url;
 const permit=(c,p,d)=>c===wc&&local(c.mainFrame)&&busy&&(p==='display-capture'||(p==='media'&&!d?.mediaTypes?.includes('video')));
 ses.setPermissionCheckHandler((c,p,o,d)=>permit(c,p,d));
 ses.setPermissionRequestHandler((c,p,cb,d)=>cb(permit(c,p,d)));
 const configure=useSystemPicker=>ses.setDisplayMediaRequestHandler((req,cb)=>{
  if(!local(req.frame)||!busy||!screen||!!req.audioRequested!==screen.audio)return cb({});
  const {video,audio}=screen;
  screen=null;
  cb(audio?{video,audio:'loopback'}:{video});
 },{useSystemPicker});
 configure(false);
 let nativePoll,ownedNative=false,endingNative=false;
 const startNative=async(mode,direct)=>{
  if(w.isDestroyed()||endingNative||ownedNative)return false;
  if(owner.isDestroyed()||owner.isMinimized()||!owner.isVisible()||app.isHidden?.())throw Error('Для записи вернитесь в Mouse.');
  const addon=require('./mouse-screen-capture.node');
  if(typeof addon.movie143!=='function')throw Error('Системная запись недоступна.');
  const name='Mouse-'+new Date().toISOString().slice(0,19).replace(/:/g,'-')+'-'+require('node:crypto').randomUUID().slice(0,8)+'.mp4';
  const fixture=process.env.CI==='true'&&process.env.MOUSE_TEST_MINIMIZE==='yes'&&process.env.MOUSE_TEST_PROFILE&&path.isAbsolute(process.env.MOUSE_TEST_PROFILE);
  const path143=path.join(fixture?process.env.MOUSE_TEST_PROFILE:app.getPath('downloads'),name);
  const system=mode==='both'||mode==='system',mic=mode==='both'||mode==='mic';
  if(mic&&require('electron').systemPreferences.getMediaAccessStatus('microphone')!=='granted')throw Error('Микрофон недоступен.');
  clearTimeout(watchdog);
  w.preparing=true;w.hide();back();state('pending');
  const id=direct?monitor().id:0;
  addon.movie143(path143,system,mic,id);
  ownedNative=true;
  let began=0,deadline=Date.now()+90000,previous='';
  function send(value){if(value!==previous){previous=value;state(value)}}
  function stopNative(){
   if(!ownedNative||endingNative)return;
   endingNative=true;deadline=Date.now()+8000;
   addon.movie143(false);send('saving');
  }
  w.nativeStop=stopNative;
  nativePoll=setInterval(async()=>{
   if(!ownedNative||w.isDestroyed())return;
   let result=addon.movie143();
   if(Date.now()>deadline){addon.movie143(true);result='Превышено время ожидания записи.'}
   if(result==='waiting')return;
   if(result==='live'&&!endingNative){
    if(!began){began=Date.now();deadline=Infinity;w.mouseRecording=true;w.preparing=false}
    send('◆ '+new Date(Date.now()-began).toISOString().slice(11,19));return;
   }
   if(result==='live'||result==='saving'){if(!endingNative){endingNative=true;deadline=Date.now()+8000;send('saving')}return}
   clearInterval(nativePoll);ownedNative=false;w.nativeStop=null;state(null);
   try{
    const size=(await fs.stat(path143).catch(()=>null))?.size;
    if(size&&result!=='cancel')await download({source:'recording',id:'recording:'+require('node:crypto').randomUUID(),path:path143,name,totalBytes:size,receivedBytes:size,state:'completed'});
    if(result==='done'&&size&&fixture)await require('./record-player.cjs').open(path143);
    if(result==='done'&&!size)result='Не удалось сохранить запись.';
    if(!['cancel','done'].includes(result)&&!owner.isDestroyed())owner.webContents.send('browser:error',result);
   }catch{if(!owner.isDestroyed())owner.webContents.send('browser:error','Проверьте видео в папке «Загрузки».')}
   finally{if(!w.isDestroyed())w.destroy()}
  },200);
  return 'native';
 };
 const channel='mouse:record-panel';
 const list=()=>desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:0,height:0}});
 async function resolveDisplay(id){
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
  clearTimeout(watchdog);
  if(w.mouseRecording||w.preparing)state(null);
  controls?.close();controls=null;delegated=false;const h=handle;handle=null;screen=null;
  try{await h?.close()}finally{busy=false;if(!w.isDestroyed()){w.mouseRecording=false;w.preparing=saving;if(!saving||process.platform!=='darwin'){compact(false);w.setTitle('Запись экрана');w.show()}}}
 }
 ipcMain.handle(channel,async(e,op,arg)=>{
  if(!local(e.senderFrame))throw Error('Access denied');

  if(op==='native'&&mac&&!busy&&!choosing&&w.preparing&&['system','both','mic','silent'].includes(arg))return startNative(arg,false);
  if(op==='dismiss143'&&!busy&&!ownedNative){state(null);w.preparing=false;compact(false);w.show();return}
  if(op==='microphone'&&!busy&&!choosing){
   if(process.platform!=='darwin')return true;
   const prefs=require('electron').systemPreferences;
   const status=prefs.getMediaAccessStatus('microphone');
   if(status==='granted')return true;
   choosing=true;
   try{return (status==='not-determined'||status==='unknown')&&await prefs.askForMediaAccess('microphone')}finally{choosing=false}
  }
  if(op==='begin'&&!busy&&!choosing){
   choosing=true;
   try{
    const id=String(monitor().id);
    const picker=false;
    if(mac&&owner.webContents){w.preparing=true;state('pending')}
    const system=arg==='system'||arg?.system===true;
    if(mac&&!picker&&Number(require('node:os').release().split('.')[0])>=24){
     const status=require('electron').systemPreferences.getMediaAccessStatus('screen');
     if(status==='restricted')throw Error('Запись запрещена настройками macOS.');
     if(status==='denied')return 'choose';
    }
    let video;
    if(!picker)try{video=await resolveDisplay(id)}catch(error){
     if(mac&&Number(require('node:os').release().split('.')[0])>=24)return 'choose';
     throw error;
    }
    if(!local(e.senderFrame))throw Error('Запись отменена.');
    const fixture=process.env?.CI==='true'&&process.env.MOUSE_TEST_MINIMIZE==='yes'&&process.env.MOUSE_TEST_PROFILE&&path.isAbsolute(process.env.MOUSE_TEST_PROFILE);
    const uuid=require('node:crypto').randomUUID();
    file=mac&&fixture?path.join(process.env.MOUSE_TEST_PROFILE,'capture-'+uuid+'.webm'):
     path.join(app.getPath(mac?'downloads':'temp'),'Mouse-'+uuid+'.webm');
    const fd=await fs.open(file,'wx',0o600);
    if(!local(e.senderFrame)){await fd.close();await fs.unlink(file);throw Error('Запись отменена.')}
    handle=fd;displayId=video?.display_id;screen=video?{video,audio:system}:null;busy=true;w.preparing=true;
    configure(picker);arm(picker?90000:45000);

    return 'direct';
   }finally{choosing=false}
  }
  if(!busy)throw Error('No recording');
  if(op==='clock'&&w.mouseRecording&&typeof arg==='string'&&/^[●Ⅱ] [0-9]{2}:[0-9]{2}:[0-9]{2}$/.test(arg)){
   arm(20000);state(arg);controls?.clock?.(arg.slice(2));return true;
  }
  if(op==='pause'){controls?.pause(arg);return}
  if(op==='active'){
   if(!mac)compact(true);
   try{
    const next=await require('./record-controls.cjs').controls(w);
    if(w.isDestroyed()){next.close();return false}
    controls=next;
   }
   catch{
    if(process.platform==='darwin')throw Error('Не удалось открыть управление записью в строке меню.');
    controls=null;w.setTitle('● Запись экрана — управление в панели');w.show();return false;
   }
   w.setTitle('● Запись экрана');
   if(process.platform==='darwin'){
    if(owner.isDestroyed()||owner.isMinimized()||!owner.isVisible()||app.isHidden?.())throw Error('Вернитесь в окно Mouse перед началом записи.');
    w.mouseRecording=true;w.preparing=false;w.hide();back();
    await new Promise(resolve=>setTimeout(resolve,350));
    if(!owner.isDestroyed()&&!owner.isMinimized()&&!owner.isVisible())back();
    if(w.isDestroyed()||w.isVisible()||owner.isDestroyed()||!owner.isVisible())throw Error('Не удалось скрыть панель записи.');
   }else w.showInactive();
   return true;
  }
  if(op==='chunk'&&arg instanceof Uint8Array&&!writing){
   writing=true;try{await handle.writeFile(arg)}finally{writing=false}return
  }
  if(op==='fallback143'&&mac&&!writing&&handle&&!w.mouseRecording&&['system','both'].includes(arg)){
   const h=handle;handle=null;screen=null;busy=false;
   await h.close();await fs.unlink(file).catch(()=>{});
   if(!local(e.senderFrame))return false;
   return startNative(arg,true);
  }
  if(op==='end'&&!writing){const size=(await handle.stat().catch(()=>null))?.size;const macSave=process.platform==='darwin'&&!!size;await finish(macSave);if(!size){if(size===0)await fs.unlink(file).catch(()=>{});return ''}
   if(macSave){
    try{
     try{download({source:'recording',id:'recording:'+require('node:crypto').randomUUID(),path:file,name:path.basename(file),totalBytes:size,receivedBytes:size,state:'completed'})}catch{}
     if(!w.quitting&&process.env.CI==='true'&&process.env.MOUSE_TEST_MINIMIZE==='yes'&&path.dirname(file)===process.env.MOUSE_TEST_PROFILE)await require('./record-player.cjs').open(file);
     return file;
    }finally{setImmediate(()=>{if(!w.isDestroyed())w.destroy()})}
   }
   const parent=w;
   const name='Mouse-'+new Date().toISOString().slice(0,19).replace(/:/g,'-')+'.webm';
   for(;;){
    const fixture=process.env?.CI==='true'&&process.env.MOUSE_TEST_MINIMIZE==='yes'&&process.env.MOUSE_TEST_PROFILE&&path.isAbsolute(process.env.MOUSE_TEST_PROFILE);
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

  }
  throw Error('Invalid recording state');
 });
 if(!mac)w.on('close',e=>{if(busy&&!wc.isCrashed()){e.preventDefault();wc.send('record-action','stop')}});
 w.on('closed',()=>{clearTimeout(watchdog);remote=null;clearInterval(nativePoll);
  if(ownedNative){ownedNative=false;require('./mouse-screen-capture.node').movie143(true)}
  if(mac)state(null);
  if(mac&&handle&&file){const partial=file;void fs.stat(partial).then(st=>st.size?null:fs.unlink(partial)).catch(()=>{})}
  ses.setPermissionRequestHandler(null);ses.setPermissionCheckHandler(null);ses.setDisplayMediaRequestHandler(null);ipcMain.removeHandler(channel);void finish().catch(()=>{});owner.off('closed',dispose)});
 function dispose(){if(!w.isDestroyed())w.destroy()}
 const failed=()=>{dispose();if(mac&&!w.quitting)back()};
 wc.on('render-process-gone',failed);w.on('unresponsive',failed);owner.once('closed',dispose);
 await w.loadURL(url);
 if(quick&&!w.isDestroyed()){
  if(mac&&Number(require('node:os').release().split('.')[0])>=24){
   try{await startNative('system',true);return}
   catch(err){w.destroy();back();if(!owner.isDestroyed())owner.webContents.send('browser:error',err.message);return}
  }
  w.preparing=false;compact(false);w.show();
 }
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
