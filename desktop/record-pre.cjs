const {contextBridge,ipcRenderer}=require('electron');
let channel;
contextBridge.exposeInMainWorld('capture',{
 call:(op,arg)=>ipcRenderer.invoke('mouse:record-panel',op,arg),
 onAction:fn=>ipcRenderer.on('record-action',(_,action)=>fn(action))
});
