'use strict';
const {contextBridge,ipcRenderer}=require('electron');
if(process.isMainFrame)contextBridge.exposeInMainWorld('mouseAI',Object.freeze({
 state:()=>ipcRenderer.invoke('mouse:intelligence','state'),
 start:id=>ipcRenderer.invoke('mouse:intelligence','start',id),
 stop:()=>ipcRenderer.invoke('mouse:intelligence','stop'),
 cancel:()=>ipcRenderer.invoke('mouse:intelligence','cancel'),
 task:text=>ipcRenderer.invoke('mouse:intelligence','task',text),
 voiceSettings:settings=>ipcRenderer.invoke('mouse:intelligence','voice-settings',settings),
 voicePrepare:settings=>ipcRenderer.invoke('mouse:intelligence','voice-prepare',settings),
 voicePreview:()=>ipcRenderer.invoke('mouse:intelligence','voice-preview'),
 micStart:()=>ipcRenderer.invoke('mouse:intelligence','mic-start'),
 micCancel:()=>ipcRenderer.invoke('mouse:intelligence','mic-cancel'),
 micEnd:(token,wav)=>ipcRenderer.invoke('mouse:intelligence','mic-end',{token,wav}),
 progress:cb=>{const fn=(_e,value)=>cb(value);ipcRenderer.on('mouse:intelligence-progress',fn);return ()=>ipcRenderer.removeListener('mouse:intelligence-progress',fn);}
}));
