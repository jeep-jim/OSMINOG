'use strict';
const {Tray,Menu,nativeImage,BrowserWindow,screen,app}=require('electron');
const {spawn}=require('node:child_process');
const path=require('node:path');
function icon(paused){
 const buf=Buffer.alloc(16*16*4);
 for(let y=0;y<16;y++)for(let x=0;x<16;x++)
 if(paused?(x>=3&&x<=12&&Math.abs(x-7.5)>1&&y>1&&y<14):Math.hypot(x-7.5,y-7.5)<7)
 buf.set([55,paused?190:53,255,255],4*(16*y+x));
 return nativeImage.createFromBitmap(buf,{width:16,height:16});
}
exports.controls=async w=>{
 let ready=false,marker,tray,child,paused=false,closed=false;
 const send=action=>{if(!w.isDestroyed())w.webContents.send('record-action',action)};
 function clock(value){if(!closed&&process.platform==='darwin')tray.setTitle(value.startsWith('00:')?value.slice(3):value,{fontType:'monospacedDigit'})}
 function update(){
  tray.setImage(icon(paused));tray.setToolTip(paused?'Mouse · Пауза':'Mouse · Запись экрана');
  tray.setContextMenu(Menu.buildFromTemplate([
   {label:paused?'Продолжить запись':'Пауза',click:()=>send('pause')},
   {label:'Стоп и сохранить…',click:()=>send('stop')},
   ...(process.platform==='darwin'?[]:[{label:'Открыть панель записи',click:()=>{w.restore();w.show()}}])
  ]));
 }
 function close(){closed=true;child?.kill();tray?.destroy();if(marker&&!marker.isDestroyed())marker.destroy()}
 try{
  tray=new Tray(icon(false));update();
  if(process.platform==='darwin'){
   // No always-on-top helper window or global button monitor for normal recording.
   return {clock,close,pause(value){paused=value;marker?.hide();update()},point(displayId,p){
    if(!p){marker?.hide();return}
    const bounds=screen.getAllDisplays().find(d=>String(d.id)===displayId)?.bounds;
    if(!bounds||paused||closed)throw Error('Экран недоступен');
    if(!marker){
     marker=new BrowserWindow({width:74,height:74,show:false,transparent:true,frame:false,focusable:false,skipTaskbar:true,hasShadow:false,resizable:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
     marker.setIgnoreMouseEvents(true);marker.setAlwaysOnTop(true,'floating');
     void marker.loadURL('data:text/html,'+encodeURIComponent('<body style="margin:6px;border:4px solid #ffbd00;border-radius:50%;background:#ffd40048;box-sizing:border-box;height:62px"></body>')).catch(()=>{});
    }
    marker.setPosition(Math.round(bounds.x+bounds.width*p[0]/100)-37,Math.round(bounds.y+bounds.height*p[1]/100)-37);marker.showInactive()
   }};
  }
  if(process.platform==='win32')tray.on('click',()=>tray.popUpContextMenu());
  marker=new BrowserWindow({width:74,height:74,show:false,transparent:true,frame:false,focusable:false,skipTaskbar:true,hasShadow:false,resizable:false,enableLargerThanScreen:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  marker.setIgnoreMouseEvents(true);marker.setAlwaysOnTop(true,'screen-saver');
  if(process.platform==='darwin')marker.setVisibleOnAllWorkspaces(true,{visibleOnFullScreen:true});
  await marker.loadURL('data:text/html,'+encodeURIComponent('<body style="margin:6px;border:4px solid #ffbd00;border-radius:50%;background:#ffd40048;box-shadow:0 0 0 2px #34210089;box-sizing:border-box;height:62px"></body>'));
  child=spawn(path.join(process.resourcesPath,process.platform==='win32'?'mouse-buttons.exe':'mouse-buttons'),[],{stdio:['ignore','pipe','ignore'],windowsHide:true});
  await new Promise((ok,fail)=>{
   const timeout=setTimeout(()=>fail(Error('Нет ответа от маркера')),4000);
   child.once('error',e=>{clearTimeout(timeout);fail(e)});
   child.once('exit',()=>{clearTimeout(timeout);if(!closed){fail(Error('Маркер недоступен'));if(ready)send('marker-error')}});
   require('node:readline').createInterface({input:child.stdout}).on('line',line=>{
    if(closed)return;
    if(line==='ready'){ready=true;clearTimeout(timeout);ok();return}
    if(line==='clear')marker.hide();
    if(line==='mark'&&!paused){const {x,y}=screen.getCursorScreenPoint();marker.setPosition(x-37,y-37);marker.showInactive()}
   });
  });
  return {clock,point(displayId,p){
   if(!p){marker.hide();return}
   const bounds=screen.getAllDisplays().find(d=>String(d.id)===displayId)?.bounds;
   if(!bounds||paused)throw Error('Экран недоступен или запись приостановлена.');
   marker.setPosition(Math.round(bounds.x+bounds.width*p[0]/100)-37,Math.round(bounds.y+bounds.height*p[1]/100)-37);
   marker.showInactive();
  },pause(value){paused=value;marker.hide();update()},close};
 }catch(e){
  // The status menu remains a valid way to pause and stop without the optional marker.
  if(process.platform==='darwin'&&tray&&!tray.isDestroyed()&&!ready){
   if(marker&&!marker.isDestroyed())marker.destroy();
   child?.kill();update();
   return {clock,pause(value){paused=value;update()},point(){throw Error('Маркер недоступен.')},close};
  }
  close();throw e
 }
};
