'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),fsSync=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),{EventEmitter}=require('node:events');
const {install,CHANNEL,OPENED}=require('./mouse-document-drop.cjs'),{DocumentService}=require('./mouse-documents.cjs');
function host(){
 const ipc=new EventEmitter(),power=new EventEmitter(),shell=new EventEmitter(),guest=new EventEmitter(),win=new EventEmitter(),sent=[],opened=[];
 Object.assign(shell,{mainFrame:{url:'file:///mouse/index.html'},isDestroyed:()=>false,send:(channel,value)=>sent.push({channel,value})});
 Object.assign(guest,{mainFrame:{url:'https://example.org/'},isDestroyed:()=>false,getURL:()=>guest.mainFrame.url});
 const view={webContents:guest,getVisible:()=>true},clip={children:[view],getVisible:()=>true},page={id:'page',project:'project',view,clipView:clip,visible:true,navigationEpoch:0},bank={active:'room',members:{page:'room'}},browser={project:'project',tabs:new Map([['page',page]]),mouseDesktops:{bank}};
 Object.assign(win,{webContents:shell,contentView:{children:[clip]},isDestroyed:()=>false,isVisible:()=>true,isMinimized:()=>false});
 const documents={epoch:0,isPrivate:()=>false,openDropped:async(paths,check)=>{check();opened.push(paths);return[{id:'opaque-id',name:'document.txt',kind:'text',private:false}];}};
 let current=browser,transition=false;
 const controller=install({win,ipcMain:ipc,powerMonitor:power,documents,getBrowser:()=>current,isTransition:()=>transition,trusted:event=>{if(event.sender!==shell||event.senderFrame!==shell.mainFrame)throw Error('Untrusted frame');},platform:'darwin'});
 return{ipc,power,shell,guest,win,view,clip,page,bank,browser,documents,controller,sent,opened,event:()=>({sender:guest,senderFrame:guest.mainFrame}),shellEvent:()=>({sender:shell,senderFrame:shell.mainFrame}),setBrowser:value=>current=value,setTransition:value=>transition=value};
}
test('Finder drop accepts the visible current main pane and trusted shell with opaque results',async()=>{
 for(const target of ['guest','shell']){const f=host();try{assert.equal(await f.controller.accept(target==='guest'?f.event():f.shellEvent(),['/selected/document.txt']),true);assert.deepEqual(f.opened,[['/selected/document.txt']]);assert.deepEqual(f.sent,[{channel:OPENED,value:{documents:[{id:'opaque-id',name:'document.txt',kind:'text',private:false}],desktopId:'room',private:false}}]);assert.equal(JSON.stringify(f.sent).includes('/selected/'),false);}finally{f.controller.dispose();}}
});
test('foreign, hidden, side, detached and transitioning guests never open a filesystem path',async()=>{
 for(const mutate of [f=>f.page.project='other',f=>f.page.lane='side',f=>f.page.provider=true,f=>f.page.ephemeral=true,f=>f.page.managedExtension='extension',f=>f.page.visible=false,f=>f.view.getVisible=()=>false,f=>f.clip.getVisible=()=>false,f=>f.win.contentView.children=[],f=>f.clip.children=[],f=>f.bank.active='other',f=>f.win.isVisible=()=>false,f=>f.setTransition(true),f=>f.guest.mainFrame.detached=true,f=>f.guest.mainFrame.url='file:///etc/passwd']){
  const f=host();try{mutate(f);assert.equal(await f.controller.accept(f.event(),['/selected/document.txt']),false);assert.deepEqual(f.opened,[]);}finally{f.controller.dispose();}
 }
 const f=host();try{assert.equal(await f.controller.accept({sender:f.guest,senderFrame:{url:'https://example.org/frame'}},['/selected/file.txt']),false);for(const paths of [['relative.txt'],['file:///tmp/a.txt'],['/tmp/\0bad'],[{}]])assert.equal(await f.controller.accept(f.event(),paths),false);assert.deepEqual(f.opened,[]);}finally{f.controller.dispose();}
});
test('an asynchronous drop cannot commit after room, navigation, privacy, lock or disposal changes',async()=>{
 for(const mutate of [f=>f.bank.active='other',f=>f.page.navigationEpoch++,f=>f.documents.epoch++,f=>f.setBrowser({...f.browser}),f=>f.power.emit('lock-screen'),f=>f.controller.dispose()]){
  const f=host();let release;f.documents.openDropped=async(_paths,check)=>{check();await new Promise(resolve=>{release=resolve;});check();f.opened.push('commit');return[];};
  const pending=f.controller.accept(f.event(),['/selected/document.txt']);assert.equal(typeof release,'function');mutate(f);release();assert.equal(await pending,false);assert.deepEqual(f.opened,[]);assert.equal(f.sent.some(item=>item.channel===OPENED),false);f.controller.dispose();
 }
});
test('the drop channel is absent outside macOS and all listeners are removed on close',()=>{
 const ipc=new EventEmitter();assert.doesNotThrow(()=>install({platform:'win32',ipcMain:ipc}));assert.equal(ipc.listenerCount(CHANNEL),0);const f=host();assert.equal(f.ipc.listenerCount(CHANNEL),1);f.win.emit('closed');assert.equal(f.ipc.listenerCount(CHANNEL),0);assert.equal(f.power.listenerCount('lock-screen'),0);
});
function preload(filename,platform='darwin',main=true){
 const windows=new Map(),documents=new Map(),sent=[],exposed={},nativeFile={},constructedFile={},ipcRenderer={send:(...args)=>sent.push(structuredClone(args)),on(){},removeListener(){},invoke:()=>Promise.resolve({})};
 const context={require:name=>{assert.equal(name,'electron');return{ipcRenderer,contextBridge:{exposeInMainWorld:(name,value)=>{exposed[name]=value;}},webUtils:{getPathForFile:file=>{if(file===nativeFile)return'/selected/document.txt';if(file===constructedFile)return'';throw Error('Not a File');}}};},process:{platform,isMainFrame:main,argv:[],arch:'arm64'},location:{protocol:'https:',href:'https://example.org/'},window:{addEventListener:(type,fn)=>{if(!windows.has(type))windows.set(type,[]);windows.get(type).push(fn);}},document:{readyState:'loading',addEventListener:(type,fn)=>{if(!documents.has(type))documents.set(type,[]);documents.get(type).push(fn);}},HTMLImageElement:class{}};
 vm.runInNewContext(fsSync.readFileSync(path.join(__dirname,filename),'utf8'),context,{filename});
 const event=(options={})=>({isTrusted:true,defaultPrevented:false,target:{},composedPath(){return[this.target];},dataTransfer:{files:[nativeFile],types:['Files']},preventDefault(){this.defaultPrevented=true;},...options});
 return{windows,sent,exposed,nativeFile,constructedFile,event,dispatch:(type,value)=>{for(const fn of windows.get(type)||[])fn(value);}};
}
test('guest preload resolves only genuine trusted files without exposing a filesystem bridge',()=>{
 const f=preload('mouse-page-preload.cjs');f.dispatch('drop',f.event());assert.deepEqual(f.sent,[[CHANNEL,['/selected/document.txt']]]);assert.equal(f.exposed.MouseNative,undefined);f.sent.length=0;
 for(const event of [f.event({isTrusted:false}),f.event({defaultPrevented:true}),f.event({target:{isContentEditable:true}}),f.event({target:{matches:()=>true}}),f.event({dataTransfer:{files:[f.constructedFile]}}),f.event({dataTransfer:{files:[{path:'/secret.txt'}]}})])f.dispatch('drop',event);
 assert.deepEqual(f.sent,[]);
 for(const [platform,main]of [['win32',true],['linux',true],['darwin',false]]){const other=preload('mouse-page-preload.cjs',platform,main);other.dispatch('drop',other.event());assert.deepEqual(other.sent,[]);}
});
test('shell bridge accepts native Files, rejects paths and constructed Files, and returns no path',()=>{
 const f=preload('mouse-preload.cjs');assert.equal(f.exposed.MouseNative.dropDocuments([f.nativeFile]),undefined);assert.deepEqual(f.sent,[[CHANNEL,['/selected/document.txt']]]);
 assert.throws(()=>f.exposed.MouseNative.dropDocuments(['/secret.txt']));assert.throws(()=>f.exposed.MouseNative.dropDocuments([f.constructedFile]));assert.equal(f.sent.length,1);assert.equal(preload('mouse-preload.cjs','win32').exposed.MouseNative.dropDocuments,undefined);
});
test('Mac drop reuses PDF/Word/Excel readers, commits one batch and preserves original files',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-file-drop-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));const fixture=await require('./mouse-document-fixtures.cjs').createFixtures(directory);let changed=0;
 const service=new DocumentService({platform:'darwin',readOnly:true,dialog:{showOpenDialog:()=>assert.fail('Drop cannot prompt for another file')},emit:()=>changed++});t.after(()=>service.dispose());
 const selected=['pdf','docx','xlsx'].map(kind=>fixture.paths[kind]),opened=await service.openDropped(selected,()=>{});assert.deepEqual(opened.map(info=>info.kind),['pdf','docx','xlsx']);assert.equal(changed,1);assert.equal(JSON.stringify(opened).includes(directory),false);
 for(const info of opened){const data=service.read(info.id);assert.equal(data.readOnly,true);assert.equal(data.kind,info.kind);if(info.kind==='pdf')assert.deepEqual(Buffer.from(data.bytes),fixture.bytes.pdf);else assert.equal(data.parts!==undefined,true);}
 for(const kind of ['pdf','docx','xlsx'])assert.deepEqual(await fs.readFile(fixture.paths[kind]),fixture.bytes[kind]);
 await assert.rejects(service.handle('open-path',{path:selected[0]}),/Неизвестное/);
 const bad=path.join(directory,'broken.pdf');await fs.writeFile(bad,'bad');await assert.rejects(service.openDropped([fixture.paths.private,bad],()=>{}));assert.equal(service.records.size,3,'A failed batch must not leave partly created document windows');
});
test('queued drop capabilities are cancelled by a privacy switch before any file is read',async()=>{
 const service=new DocumentService({platform:'darwin',dialog:{}});let release;service.queue=new Promise(resolve=>{release=resolve;});const pending=service.openDropped(['/does/not/exist.txt'],()=>{});service.clear();release();await assert.rejects(pending,{code:'MOUSE_DOCUMENT_STALE'});assert.equal(service.records.size,0);service.dispose();
 await assert.rejects(new DocumentService({platform:'win32',dialog:{}}).openDropped(['/file.txt'],()=>{}),/Некорректные/);
});
