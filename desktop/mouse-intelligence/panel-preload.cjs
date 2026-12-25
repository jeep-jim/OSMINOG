'use strict';
const {contextBridge,ipcRenderer}=require('electron');
if(process.isMainFrame)contextBridge.exposeInMainWorld('mouseAI',Object.freeze({
 state:()=>ipcRenderer.invoke('mouse:intelligence','state'),
 start:id=>ipcRenderer.invoke('mouse:intelligence','start',id),
 stop:()=>ipcRenderer.invoke('mouse:intelligence','stop'),
 cancel:()=>ipcRenderer.invoke('mouse:intelligence','cancel'),
 task:text=>ipcRenderer.invoke('mouse:intelligence','task',text),
 progress:cb=>{const fn=(_e,value)=>cb(value);ipcRenderer.on('mouse:intelligence-progress',fn);return ()=>ipcRenderer.removeListener('mouse:intelligence-progress',fn);}
}));
