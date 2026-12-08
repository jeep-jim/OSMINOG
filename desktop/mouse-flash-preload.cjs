'use strict';
const {contextBridge, ipcRenderer} = require('electron');
const channel = process.argv.find(value => value.startsWith('--mouse-flash-channel='))?.slice('--mouse-flash-channel='.length);
const actions = new Set(['config', 'choose-source', 'choose-folder', 'resume-source', 'choose-destination', 'read-block', 'source-hash', 'bind-peer', 'write-block', 'complete-file', 'finish', 'pause', 'list-resumable', 'list-completed', 'forget-transfer', 'list-contacts', 'remove-contact', 'identity-sign', 'identity-verify', 'signal', 'copy-invite']);
if (['darwin','win32'].includes(process.platform)) actions.add('open-received-folder');
if (['darwin','win32'].includes(process.platform)) actions.add('open-surface');
for (const action of ['account-devices', 'account-send', 'account-presence', 'account-incoming', 'account-verify']) actions.add(action);
if (['darwin','win32'].includes(process.platform)) for (const action of ['account-request-create','account-requests','account-request-decision','account-request-cancel','account-request-bind','account-policy']) actions.add(action);
if (process.isMainFrame) contextBridge.exposeInMainWorld('MouseFlashNative', Object.freeze({
  ...(['darwin','win32'].includes(process.platform) ? {onPause(callback) {
    if (typeof callback !== 'function' || !/^mouse:flash-native:[a-f0-9]{32}$/.test(channel || '')) throw Error('Invalid Flash pause listener');
    const listener = (_event, value) => callback(value); ipcRenderer.on(channel + ':pause', listener);
    return () => ipcRenderer.removeListener(channel + ':pause', listener);
  }} : {}),
  call(action, payload = {}) {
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
