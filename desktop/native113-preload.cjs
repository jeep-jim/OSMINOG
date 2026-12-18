const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('MouseNative',{documents:(action,args)=>ipcRenderer.invoke('mouse:documents',action,args)});
