'use strict';
const {BrowserWindow,session}=require('electron');
const path=require('node:path'),fs=require('node:fs/promises'),{pathToFileURL}=require('node:url');
const windows=new Set();
exports.open=async file=>{
 if(!path.isAbsolute(file)||!['.webm','.mp4','.mov'].includes(path.extname(file).toLowerCase())||!(await fs.stat(file)).isFile())throw Error('Выберите видео WebM, MP4 или MOV');
 const ses=session.fromPartition('mouse-local-webm');
 ses.setPermissionRequestHandler((wc,p,cb)=>cb(false));
 const w=new BrowserWindow({width:940,height:590,minWidth:360,minHeight:240,show:false,backgroundColor:'#10161f',title:path.basename(file),webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}});
 windows.add(w);w.once('closed',()=>windows.delete(w));
 w.webContents.setWindowOpenHandler(()=>({action:'deny'}));
 w.webContents.on('will-navigate',e=>e.preventDefault());
 try{
  await w.loadFile(path.join(__dirname,'record-player.html'));
  w.setTitle(path.basename(file));
  await w.webContents.executeJavaScript(`(()=>{const v=document.querySelector('video');v.onerror=()=>document.querySelector('p').hidden=false;v.src=${JSON.stringify(pathToFileURL(file).href)};v.play().catch(()=>{});})()`,true);
  w.show();w.focus();
 }catch(e){if(!w.isDestroyed())w.destroy();throw e}
};
