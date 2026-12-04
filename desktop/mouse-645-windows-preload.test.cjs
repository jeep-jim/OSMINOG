'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const preload=fs.readFileSync(path.join(__dirname,'mouse-preload.cjs'),'utf8');
function expose(platform){
 const invoked=[],listeners=new Map();let native;
 const electron={
  contextBridge:{exposeInMainWorld:(key,value)=>{assert.equal(key,'MouseNative');native=value;}},
  ipcRenderer:{invoke:(...args)=>{invoked.push(args);return Promise.resolve({ok:true});},on:(channel,fn)=>listeners.set(channel,fn),removeListener:(channel,fn)=>{assert.equal(listeners.get(channel),fn);listeners.delete(channel);}}
 };
 const context={process:{platform,arch:'x64',isMainFrame:true,argv:[]},require:name=>{assert.equal(name,'electron');return electron;}};
 vm.runInNewContext(preload,context,{filename:'mouse-preload.cjs'});
 return{native,invoked,listeners};
}
test('Mouse 645 offers matching native Mouse ID, profile and Flash APIs to Mac and Windows',async()=>{
 const names=['profile','account','onAccount','flashPanel','openFlash','settingsOverlay','passwords','onPasswords','onboarding','onOnboarding'];
 for(const platform of ['darwin','win32']){
  const {native,invoked}=expose(platform);assert.equal(native.platform,platform);
  for(const name of names)assert.equal(typeof native[name],'function',platform+' missing '+name);
  await native.account('state');await native.profile('state');await native.flashPanel('open',{visible:true});await native.openFlash();
  assert.deepEqual(invoked.map(args=>args[0]),['mouse:account','mouse:profile','mouse:flash-panel','mouse:open-flash']);
 }
 const linux=expose('linux').native;
 for(const name of names)assert.equal(linux[name],undefined,'Linux unchanged: '+name);
});
test('all platforms omit retired Port APIs while Mac keeps its explicit Files inbox and removable event subscription',async()=>{
 const retired=['openPort','homeShare','onHomeShare','portBridge','port','onPort','onPortVideo','onPortEvent','portDropFiles'];
 for(const platform of ['darwin','win32','linux']){
  const {native,invoked,listeners}=expose(platform);
  for(const name of retired)assert.equal(Object.hasOwn(native,name),false,platform+' exposed '+name);
  if(platform==='darwin'){
   assert.equal(typeof native.connectionInbox,'function');assert.equal(typeof native.onConnectionRequests,'function');
   const payload={requestId:'owned-files-request'};await native.connectionInbox('open',payload);assert.deepEqual(invoked,[['mouse:connection-inbox','open',payload]]);
   const seen=[],remove=native.onConnectionRequests(state=>seen.push(state)),state={incoming:[{purpose:'files'}]};
   listeners.get('mouse:connection-requests')({sender:'native-event'},state);assert.deepEqual(seen,[state]);
   remove();assert.equal(listeners.has('mouse:connection-requests'),false);
  }else{
   assert.equal(Object.hasOwn(native,'connectionInbox'),false);assert.equal(Object.hasOwn(native,'onConnectionRequests'),false);assert.deepEqual(invoked,[]);assert.equal(listeners.size,0);
  }
 }
});
