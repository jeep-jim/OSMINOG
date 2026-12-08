'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const channel=process.argv.find(value=>value.startsWith('--mouse-port-channel='))?.slice('--mouse-port-channel='.length);
const valid=()=>/^mouse:port-native:[a-f0-9]{32}$/.test(channel||'');
const actions=new Set(['config','open-surface','list-contacts','remove-contact','identity-sign','identity-verify','signal','copy-invite','viewer-state','viewer-fullscreen',
 'account-devices','account-send','account-presence','account-incoming','account-verify','account-request-create','account-requests','account-request-decision','account-request-cancel','account-request-bind','account-policy',
 'home-share-ready','home-share-confirmed','home-share-start','home-share-frame','home-share-stop','home-share-end']);
function on(suffix,callback){if(!valid()||typeof callback!=='function')throw Error('Invalid Port listener');const listener=(_event,value)=>callback(value);ipcRenderer.on(channel+':'+suffix,listener);return()=>ipcRenderer.removeListener(channel+':'+suffix,listener);}
if(process.isMainFrame)contextBridge.exposeInMainWorld('MousePortNative',Object.freeze({
 call(action,payload={}){if(!valid())return Promise.reject(Error('Port window is not configured'));if(!actions.has(action))return Promise.reject(Error('Unsupported Port action'));return ipcRenderer.invoke(channel,action,payload);},
 onAppearance:callback=>on('appearance',value=>{if(value&&['light','dark'].includes(value.theme))callback({theme:value.theme});}),
 onPause:callback=>on('pause',callback),
 onViewerState:callback=>on('viewer-state',value=>{if(typeof value?.fullscreen==='boolean')callback({fullscreen:value.fullscreen});})
}));
