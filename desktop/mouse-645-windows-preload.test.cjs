'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const preload=fs.readFileSync(path.join(__dirname,'mouse-preload.cjs'),'utf8');
function expose(platform,isMainFrame=true){
 const invoked=[],listeners=new Map();let native;
 const electron={
  contextBridge:{exposeInMainWorld:(key,value)=>{assert.equal(key,'MouseNative');native=value;}},
  ipcRenderer:{invoke:(...args)=>{invoked.push(args);return Promise.resolve({ok:true});},on:(channel,fn)=>listeners.set(channel,fn),removeListener:(channel,fn)=>{assert.equal(listeners.get(channel),fn);listeners.delete(channel);}}
 };
 const context={process:{platform,arch:'x64',isMainFrame,argv:[]},require:name=>{assert.equal(name,'electron');return electron;}};
 vm.runInNewContext(preload,context,{filename:'mouse-preload.cjs'});
 return{native,invoked,listeners};
}
test('Mouse 645 offers matching native Mouse ID, profile and Flash APIs to Mac and Windows',async()=>{
 const names=['profile','account','onAccount','flashPanel','openFlash','settingsOverlay','settingsReady','passwords','onPasswords','onboarding','onOnboarding'];
 for(const platform of ['darwin','win32']){
  const {native,invoked}=expose(platform);assert.equal(native.platform,platform);
  for(const name of names)assert.equal(typeof native[name],'function',platform+' missing '+name);
  await native.account('state');await native.profile('state');await native.flashPanel('open',{visible:true});await native.openFlash();await native.settingsReady();
  assert.deepEqual(invoked.map(args=>args[0]),['mouse:account','mouse:profile','mouse:flash-panel','mouse:open-flash','mouse:settings-ready']);assert.deepEqual(invoked.at(-1),['mouse:settings-ready']);
 }
 const linux=expose('linux').native;
 for(const name of names)assert.equal(linux[name],undefined,'Linux unchanged: '+name);
});
test('all platforms omit retired Port APIs while supported desktops keep their explicit Files inbox and removable event subscription',async()=>{
 const retired=['openPort','homeShare','onHomeShare','portBridge','port','onPort','onPortVideo','onPortEvent','portDropFiles'];
 for(const platform of ['darwin','win32','linux']){
  const {native,invoked,listeners}=expose(platform);
  for(const name of retired)assert.equal(Object.hasOwn(native,name),false,platform+' exposed '+name);
  if(['darwin','win32'].includes(platform)){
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

test('both desktop shells expose precise Notebook, color and material bridges without exposing them to subframes or Linux',async()=>{
 const names=['notebook','onNotebook','pickColor','colorClipboard','onMaterial'];
 for(const platform of ['darwin','win32']){
  const {native,invoked,listeners}=expose(platform);const payload={id:'owned-note',revision:2,text:'owned local note'};
  for(const name of names)assert.equal(typeof native[name],'function');
  await native.notebook('save',payload);await native.pickColor();await native.colorClipboard('copy','#AABBCC');
  assert.deepEqual(invoked,[['mouse:notebook','save',payload],['mouse:pick-color'],['mouse:color-clipboard','copy','#AABBCC']]);
  const seen=[],unsubscribe=native.onNotebook(value=>seen.push(value)),unmaterial=native.onMaterial(value=>seen.push(value));
  const note={revision:3},material={platform,material:platform==='win32'?'acrylic':'under-window'};
  listeners.get('mouse:notebook-event')({},note);listeners.get('mouse:material-state')({},material);assert.deepEqual(seen,[note,material]);
  unsubscribe();unmaterial();assert.equal(listeners.size,0);
  const child=expose(platform,false);assert.equal(child.native,undefined);assert.deepEqual(child.invoked,[]);assert.equal(child.listeners.size,0);
 }
 for(const name of names)assert.equal(expose('linux').native[name],undefined,'Unsupported Linux bridge '+name);
});
