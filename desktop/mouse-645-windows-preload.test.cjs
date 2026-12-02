'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const preload=fs.readFileSync(path.join(__dirname,'mouse-preload.cjs'),'utf8');
function expose(platform){
 const invoked=[];let native;
 const electron={
  contextBridge:{exposeInMainWorld:(key,value)=>{assert.equal(key,'MouseNative');native=value;}},
  ipcRenderer:{invoke:(...args)=>{invoked.push(args);return Promise.resolve({ok:true});},on:()=>{},removeListener:()=>{}}
 };
 const context={process:{platform,arch:'x64',isMainFrame:true,argv:[]},require:name=>{assert.equal(name,'electron');return electron;}};
 vm.runInNewContext(preload,context,{filename:'mouse-preload.cjs'});
 return{native,invoked};
}
test('Mouse 645 offers matching native Mouse ID, profile and Flash APIs to Mac and Windows',async()=>{
 const names=['profile','account','onAccount','flashPanel','openFlash','settingsOverlay','passwords','onPasswords','onboarding','onOnboarding','portBridge','port','onPort','onPortVideo','onPortEvent','portDropFiles'];
 for(const platform of ['darwin','win32']){
  const {native,invoked}=expose(platform);assert.equal(native.platform,platform);
  for(const name of names)assert.equal(typeof native[name],'function',platform+' missing '+name);
  await native.account('state');await native.profile('state');await native.flashPanel('open',{visible:true});await native.openFlash();
  assert.deepEqual(invoked.map(args=>args[0]),['mouse:account','mouse:profile','mouse:flash-panel','mouse:open-flash']);
 }
 const linux=expose('linux').native;
 for(const name of names)assert.equal(linux[name],undefined,'Linux unchanged: '+name);
});
