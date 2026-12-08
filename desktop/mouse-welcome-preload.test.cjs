'use strict';
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const code = fs.readFileSync(path.join(__dirname, 'mouse-welcome-preload.cjs'), 'utf8');
function fixture(isMainFrame = true) {
 const calls = [], listeners = new Map(); let api;
 const electron = {contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'MouseNative');api=value;}},
  ipcRenderer:{invoke:async(...args)=>{calls.push(args);return {ok:true};},on:(name,fn)=>listeners.set(name,fn),removeListener:(name,fn)=>{assert.equal(listeners.get(name),fn);listeners.delete(name);}}};
 vm.runInNewContext(code, {require:name=>{assert.equal(name,'electron');return electron;},process:{isMainFrame,platform:'darwin'}});
 return {get api(){return api;},calls,listeners};
}
test('welcome exposes only its native onboarding and account capabilities to the main frame',()=>{
 const f=fixture();assert.deepEqual(Object.keys(f.api).sort(),['account','onAccount','onOnboarding','onboarding','platform']);assert.equal(Object.isFrozen(f.api),true);
 assert.equal(fixture(false).api,undefined);
});
test('welcome action allowlists permit explicit logout and reject unrelated browser, vault and device operations before IPC',async()=>{
 const f=fixture();for(const action of ['register','devices','set-touch-id','sync-now','shell','get-password'])await assert.rejects(f.api.account(action));
 for(const action of ['profile','login','open-page','delete'])await assert.rejects(f.api.onboarding(action));
 assert.equal(f.calls.length,0);
 await f.api.account('login',{accountId:7,password:'owned synthetic phrase'});await f.api.onboarding('set-language',{locale:'en'});
 assert.equal(f.calls[0][0],'mouse:account');assert.equal(f.calls[1][0],'mouse:onboarding');
 await f.api.account('logout');assert.equal(JSON.stringify(f.calls[2]),JSON.stringify(['mouse:account','logout',{}]));
});
test('welcome subscriptions strip the Electron event and are actually removable',()=>{
 const f=fixture();let received;
 const off=f.api.onOnboarding((...args)=>{received=args;});f.listeners.get('mouse:onboarding-state')({sender:'must never cross'}, {v:1});
 assert.equal(received.length,1);assert.equal(received[0].v,1);off();assert.equal(f.listeners.size,0);
});
