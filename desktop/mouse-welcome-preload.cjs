'use strict';
const {contextBridge, ipcRenderer} = require('electron');
const onboardingActions = new Set(['state', 'set-language', 'retry', 'continue', 'guest', 'dismiss']);
const accountActions = new Set(['state', 'register', 'login', 'unlock', 'recover', 'cancel', 'ack-recovery', 'copy-recovery', 'download-recovery', 'logout']);
function invoke(channel, allowed, action, payload = {}) {
  if (!allowed.has(action)) return Promise.reject(new Error('Unsupported welcome action'));
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return Promise.reject(new Error('Invalid welcome payload'));
  return ipcRenderer.invoke(channel, action, payload);
}
function subscribe(channel, callback) {
  if (typeof callback !== 'function') throw new Error('A welcome callback is required');
  const listener = (_event, value) => callback(value); ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}
if (process.isMainFrame) contextBridge.exposeInMainWorld('MouseNative', Object.freeze({
  platform: process.platform,
  onboarding: (action, payload) => invoke('mouse:onboarding', onboardingActions, action, payload),
  onOnboarding: callback => subscribe('mouse:onboarding-state', callback),
  account: (action, payload) => invoke('mouse:account', accountActions, action, payload),
  onAccount: callback => subscribe('mouse:account-state', callback)
}));
