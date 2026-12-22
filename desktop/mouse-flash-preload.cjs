'use strict';
const {contextBridge, ipcRenderer, webUtils} = require('electron');
const channel = process.argv.find(value => value.startsWith('--mouse-flash-channel='))?.slice('--mouse-flash-channel='.length);
const actions = new Set(['dismiss-panel','share-qr','qr-arrival','qr-history','config', 'choose-source', 'choose-folder', 'resume-source', 'choose-destination', 'read-block', 'source-hash', 'bind-peer', 'write-block', 'complete-file', 'finish', 'pause', 'list-resumable', 'list-completed', 'forget-transfer', 'list-contacts', 'remove-contact', 'identity-sign', 'identity-verify', 'signal', 'copy-invite']);
if (process.platform === 'darwin') actions.add('open-received-folder');
if (process.platform === 'darwin') actions.add('open-surface');
for (const action of ['account-devices', 'account-send', 'account-presence', 'account-incoming', 'account-verify']) actions.add(action);
for (const action of ['account-request-create','account-requests','account-request-decision','account-request-cancel','account-request-bind','account-policy']) actions.add(action);
let dropped=null;
if (process.isMainFrame) contextBridge.exposeInMainWorld('MouseFlashNative', Object.freeze({
  ...(process.platform === 'darwin' ? {onPause(callback) {
    if (typeof callback !== 'function' || !/^mouse:flash-native:[a-f0-9]{32}$/.test(channel || '')) throw Error('Invalid Flash pause listener');
    const listener = (_event, value) => callback(value); ipcRenderer.on(channel + ':pause', listener);
    return () => ipcRenderer.removeListener(channel + ':pause', listener);
  }} : {}),
  onHide(callback) {
    ipcRenderer.on(channel+':hide',()=>callback());
  },
  onDrop(ready) {
    window.addEventListener('dragover',e=>{e.preventDefault();if(e.dataTransfer)e.dataTransfer.dropEffect='copy'});
    window.addEventListener('drop',event=>{
      event.preventDefault();
      if(!event.isTrusted||!document.querySelector('#choose-source:enabled')?.getClientRects().length)return;
      const paths=Array.from(event.dataTransfer.files,file=>webUtils.getPathForFile(file));
      if(!paths.length||paths.length>1000||paths.some(p=>!p))return;
      dropped=paths;ready();setTimeout(()=>{if(dropped===paths)dropped=null},10000);
    });
  },
  call(action, payload = {}) {
    if(action==='drop-source'&&dropped){
      const paths=dropped;dropped=null;return ipcRenderer.invoke(channel,action,{paths});
    }
    if (!actions.has(action)) return Promise.reject(new Error('Unsupported Flash action'));
    if (!/^mouse:flash-native:[a-f0-9]{32}$/.test(channel || '')) return Promise.reject(new Error('Flash window is not configured'));
    return ipcRenderer.invoke(channel, action, payload);
  },
  onAppearance(callback) {
    if (typeof callback !== 'function' || !/^mouse:flash-native:[a-f0-9]{32}$/.test(channel || '')) throw Error('Invalid Flash appearance listener');
    const listener = (_event, value) => { if (value && ['light', 'dark'].includes(value.theme)) callback({theme: value.theme}); };
    ipcRenderer.on(channel + ':appearance', listener);
    return () => ipcRenderer.removeListener(channel + ':appearance', listener);
  }
}));
