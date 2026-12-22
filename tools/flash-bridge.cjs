'use strict';
const vm=require('node:vm'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict');
(async()=>{
const dir=fs.mkdtempSync(os.tmpdir()+'/mouse-test-');
try{
for(const platform of ['darwin','linux','win32']){
let api,notice,opened=false,paths,drop;
const electron={ipcMain:{handle(){}},contextBridge:{exposeInMainWorld(n,x){api=x}},webUtils:{getPathForFile:f=>f.path},Notification:class{
 static isSupported(){return true}
 constructor(x){notice=x}
 on(event,fn){notice.click=fn}
 show(){}
}};
const context={window:{parentWindow:{},visible:false,isDestroyed:()=>false},active:true,provenPeers:new Map(),sourceIds:new Set(),receiveIds:new Set(),files:{prepareSource:async x=>{paths=x;return {sourceId:'one'}}}};
const mocks={'./mouse-flash-files.cjs':{},'./mouse-flash-contacts.cjs':{FlashContacts:class{}},'./trust.cjs':{},electron};
function load(file){
 const module={exports:{}};
 vm.runInNewContext(fs.readFileSync('desktop/'+file,'utf8'),{module,require:n=>mocks[n]||require(n),__dirname:dir,performance,process:{isMainFrame:true,platform,argv:['--mouse-flash-channel=mouse:flash-native:'+'a'.repeat(32)]},document:{querySelector:()=>({getClientRects:()=>[{}]})},window:{addEventListener:(event,fn)=>{if(event==='drop')drop=fn}},setTimeout:(fn,ms)=>setTimeout(fn,ms).unref()});
 return module.exports;
}
const {FlashService}=load('mouse-flash.cjs');
const service=new FlashService({electron,directory:dir,openSurface:()=>opened=true});
service.context=context;
electron.ipcRenderer={invoke:(channel,a,p)=>service.dispatch(context,a,p)};
load('mouse-flash-preload.cjs');
let result;api.onDrop(()=>result=api.call('drop-source'));
const event={preventDefault(){},target:{closest(){return null}},dataTransfer:{files:[{path:'/tmp/picture.png'},{path:'/tmp/file.zip'}]}};
drop(event);assert(!result);drop({...event,isTrusted:true});await result;assert.deepEqual([...paths],['/tmp/picture.png','/tmp/file.zip']);
await assert.rejects(api.call('drop-source'));
const peer={deviceId:'e'.repeat(32),name:'Phone',sending:true};
await assert.rejects(api.call('qr-arrival',peer));context.provenPeers.set(peer.deviceId,'key');
await api.call('qr-arrival',peer);assert.match(notice.body,/Phone/);notice.click();assert(opened);
await api.call('qr-history',peer);await api.call('qr-history',peer);assert.equal((await api.call('qr-history')).length,1);await api.call('qr-history',{remove:peer.deviceId});assert.equal((await api.call('qr-history')).length,0);
console.log(platform,'bridge fixture passed')
}
}finally{fs.rmSync(dir,{recursive:true,force:true})}
})()
