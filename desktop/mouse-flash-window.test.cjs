'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const vm=require('node:vm');
const {EventEmitter}=require('node:events');
const {FlashService,stunOnly}=require('./mouse-flash.cjs');
const {assertUnissuedCaptureGrant}=require('./mouse-656-flash-smoke.cjs');
const gate=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{promise,resolve};};
function electronFixture(){
  const handlers=new Map(),windows=[],views=[],sessions=[],clipboard=[];
  class BrowserWindow extends EventEmitter{
    constructor(options){super();this.options=options;this.destroyed=false;this.bounds={x:40,y:50,width:options.width||900,height:options.height||830};this.full=false;this.webContents=new EventEmitter();this.webContents.mainFrame={processId:17,routingId:windows.length+1,url:'',detached:false};this.webContents.setWindowOpenHandler=handler=>this.openHandler=handler;this.webContents.send=(...args)=>{this.lastSend=args;};windows.push(this);}
    isDestroyed(){return this.destroyed;}
    async loadURL(url){this.loaded=url;this.webContents.mainFrame.url=url;}
    show(){this.shown=true;}
    focus(){this.focused=true;}
    isVisible(){return this.shown===true;}isFocused(){return this.focused===true;}isFullScreen(){return this.full;}
    getBounds(){return{...this.bounds};}setBounds(value){this.bounds={...value};}isMaximized(){return false;}setFullScreen(value){this.fullscreenRequested=value;}
    destroy(){if(this.destroyed)return;this.destroyed=true;this.emit('closed');}
  }
  class WebContentsView extends EventEmitter{
    constructor(options){super();this.options=options;this.destroyed=false;this.webContents=new EventEmitter();this.webContents.mainFrame={processId:18,routingId:1000+views.length,url:'',detached:false};
      this.webContents.isDestroyed=()=>this.destroyed;this.webContents.loadURL=async url=>{this.webContents.mainFrame.url=url;};this.webContents.setWindowOpenHandler=handler=>{this.openHandler=handler;};
      this.webContents.focus=()=>{this.focused=true;};this.webContents.send=(...args)=>{this.lastSend=args;};this.webContents.close=options=>{this.closeOptions=options;this.destroyed=true;this.webContents.emit('destroyed');};views.push(this);}
    setBounds(bounds){this.bounds={...bounds};}setVisible(value){this.visible=value;}setBackgroundColor(value){this.backgroundColor=value;}
  }
  const electron={BrowserWindow,WebContentsView,ipcMain:{handle:(key,handler)=>{assert.equal(handlers.has(key),false);handlers.set(key,handler);},removeHandler:key=>handlers.delete(key)},
    session:{fromPartition:(partition,options)=>{
      const session=new EventEmitter();Object.assign(session,{partition,options,webRequest:{onBeforeRequest:(filter,handler)=>{session.requestFilter=filter;session.requestHandler=handler;}},
        setPermissionCheckHandler:handler=>session.permissionCheck=handler,setPermissionRequestHandler:handler=>session.permissionRequest=handler});sessions.push(session);return session;
    }},clipboard:{writeText:text=>clipboard.push(text)},dialog:{showOpenDialog:async()=>({canceled:true,filePaths:[]})},powerSaveBlocker:{start:()=>1,stop:()=>{}}};
  return{electron,handlers,windows,views,sessions,clipboard};
}
async function setup(t,options={}){
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-flash-window-test-')),fixture=electronFixture();
  const device={identity:{deviceId:'a'.repeat(32),name:'Synthetic Mac',publicKey:'cHVibGlj'},sign:()=>({signature:'c2lnbmF0dXJl'})};
  let allowed=true;
  const Service=options.Service||FlashService;
  const service=new Service({electron:fixture.electron,directory,identity:device,canOpen:()=>allowed,receivedFiles:false,surface:'legacy',...options});
  t.after(async()=>{await service.dispose();await fs.rm(directory,{recursive:true,force:true});});
  const event=()=>({sender:service.window.webContents,senderFrame:{...service.window.webContents.mainFrame}});
  return{...fixture,directory,service,event,setAllowed:value=>allowed=value};
}

test('Flash window has separate ephemeral session, sandbox and denied navigation/network/permissions',async t=>{
  const f=await setup(t);await f.service.open();const win=f.service.window,prefs=win.options.webPreferences,ses=f.sessions[0];
  assert.equal(prefs.sandbox,true);assert.equal(prefs.contextIsolation,true);assert.equal(prefs.nodeIntegration,false);assert.equal(prefs.webSecurity,true);assert.equal(prefs.webviewTag,false);
  assert.match(prefs.partition,/^mouse-flash-[a-f0-9]{32}$/);assert.equal(prefs.partition.startsWith('persist:'),false);assert.equal(ses.options.cache,false);
  assert.equal(ses.permissionCheck(),false);let permission;ses.permissionRequest(null,'camera',v=>permission=v);assert.equal(permission,false);
  let prevented=0;for(const type of ['will-navigate','will-redirect','will-attach-webview'])win.webContents.emit(type,{preventDefault:()=>prevented++});ses.emit('will-download',{preventDefault:()=>prevented++});assert.equal(prevented,4);
  assert.deepEqual(win.openHandler(),{action:'deny'});let request;ses.requestHandler({url:'https://untrusted.invalid'},value=>request=value);assert.deepEqual(request,{cancel:true});
  assert.deepEqual(ses.requestFilter.urls,['http://*/*','https://*/*','ws://*/*','wss://*/*']);
  assert.match(prefs.additionalArguments[0],/^--mouse-flash-channel=mouse:flash-native:[a-f0-9]{32}$/);
  assert.match(win.loaded,/\/mouse\/flash\/index\.html$/);assert.equal(win.shown,true);
  await f.service.open();assert.equal(f.windows.length,1);assert.equal(win.focused,true);
});

test('only exact owning WebContents, main frame and local document can call native Flash',async t=>{
  const f=await setup(t);await f.service.open();const invoke=f.handlers.get(f.service.channel),valid=f.event();
  const config=await invoke(valid,'config',{});assert.equal(config.device.name,'Synthetic Mac');assert.equal(config.broker,null);assert.equal(config.freeLimitBytes,100000000000);assert.equal(config.blockBytes,1048576);
  const bad=[{...valid,sender:{}},{...valid,senderFrame:null},{...valid,senderFrame:{...valid.senderFrame,routingId:99}},{...valid,senderFrame:{...valid.senderFrame,processId:98}},
    {...valid,senderFrame:{...valid.senderFrame,detached:true}},{...valid,senderFrame:{...valid.senderFrame,url:'https://untrusted.invalid/'}},
    {...valid,senderFrame:{...valid.senderFrame,url:'file:///tmp/untrusted.html'}}];
  for(const event of bad)await assert.rejects(invoke(event,'copy-invite',{text:'mouse-flash://join#synthetic'}),/Untrusted Flash caller/);
  assert.equal(f.clipboard.length,0);await invoke(valid,'copy-invite',{text:'mouse-flash://join#synthetic'});assert.deepEqual(f.clipboard,['mouse-flash://join#synthetic']);
  await assert.rejects(invoke(valid,'arbitrary-read',{path:'/tmp/private'}),/Unsupported Flash action/);
  await assert.rejects(invoke(valid,'read-block',{sourceId:'foreign',fileId:'foreign',offset:0,length:1}),/Unknown source capability/);
  await assert.rejects(invoke(valid,'config',[]),/Invalid Flash request/);
});

test('private-mode guard blocks opening and all calls from an existing window',async t=>{
  const f=await setup(t);f.setAllowed(false);await assert.rejects(f.service.open(),/unavailable/);assert.equal(f.windows.length,0);
  f.setAllowed(true);await f.service.open();const event=f.event();f.setAllowed(false);
  await assert.rejects(f.service.handle(event,'config',{}),/unavailable/);await assert.rejects(f.service.handle(event,'identity-sign',{transcriptHash:'a'.repeat(64)}),/unavailable/);
  await f.service.pause();assert.equal(f.windows[0].isDestroyed(),true);assert.equal(f.service.context,null);
});

test('copy invitation waits for the native asynchronous clipboard and propagates write failure',async t=>{
  const f=await setup(t),written=gate();await f.service.open();const text='mouse-flash://join#synthetic';let settled=false;
  f.electron.clipboard.writeText=async value=>{await written.promise;f.clipboard.push(value);};
  const pending=f.service.handle(f.event(),'copy-invite',{text}).then(value=>{settled=true;return value;});
  await new Promise(setImmediate);assert.equal(settled,false);assert.equal(f.service.context.pending,1);assert.deepEqual(f.clipboard,[]);
  written.resolve();assert.deepEqual(await pending,{ok:true});assert.deepEqual(f.clipboard,[text]);assert.equal(f.service.context.pending,0);
  const denied=Error('Native clipboard denied');f.electron.clipboard.writeText=async()=>{throw denied;};
  await assert.rejects(f.service.handle(f.event(),'copy-invite',{text}),error=>error===denied);assert.equal(f.service.context.pending,0);assert.deepEqual(f.clipboard,[text]);
});

test('mode change while native file dialog is open rejects selection before creating a capability',async t=>{
  const selected=gate();const f=await setup(t,{choosePaths:()=>selected.promise});await f.service.open();const context=f.service.context;
  const pending=f.service.handle(f.event(),'choose-source',{});await new Promise(setImmediate);assert.equal(context.dialog,true);
  f.setAllowed(false);selected.resolve({canceled:false,filePaths:[path.join(f.directory,'must-not-be-opened')]});
  await assert.rejects(pending,/unavailable/);assert.equal(context.dialog,false);assert.equal(context.sourceIds.size,0);assert.equal(context.pending,0);
});

test('closing window revokes capabilities, retains selected transfer for explicit resume and removes handler on dispose',async t=>{
  let selected;const f=await setup(t,{choosePaths:async()=>({canceled:false,filePaths:[selected]})});
  selected=path.join(f.directory,'synthetic.txt');await fs.writeFile(selected,'Synthetic Flash file');await f.service.open();const event=f.event();
  const source=await f.service.handle(event,'choose-source',{});assert.equal(f.service.context.sourceIds.has(source.sourceId),true);
  const old=f.service.window;old.destroy();await f.service.stopping;assert.equal(f.service.context,null);
  await assert.rejects(f.service.handle(event,'read-block',{sourceId:source.sourceId,fileId:source.manifest.files[0].id,offset:0,length:1}),/Untrusted/);
  await f.service.open();assert.notEqual(f.service.window,old);const list=await f.service.handle(f.event(),'list-resumable',{});assert.equal(list.send.length,1);assert.equal(list.send[0].transferId,source.manifest.transferId);
  await f.service.dispose();assert.equal(f.handlers.has(f.service.channel),false);await assert.rejects(f.service.open(),/unavailable/);
});

test('native pause releases the receive capability only after the final durable disk block settles',async t=>{
  const {BLOCK_BYTES,hashManifest}=require('./mouse-flash-files.cjs'),crypto=require('node:crypto');
  const f=await setup(t),destination=path.join(f.directory,'received');await fs.mkdir(destination);
  f.service.getDownloadDirectory=()=>destination;await f.service.open();
  const context=f.service.context,event=f.event(),files=context.files;
  const manifest={v:1,transferId:'1'.repeat(32),files:[{id:'2'.repeat(32),path:'payload.bin',size:2*BLOCK_BYTES}],directories:[],totalBytes:2*BLOCK_BYTES};
  const receive=await f.service.handle(event,'choose-destination',{manifest,manifestHash:hashManifest(manifest),peerDeviceId:'3'.repeat(32),resume:false});
  const state=files.receiver(receive.receiveId),entered=gate(),release=gate(),journal=files.journal.bind(files);
  let reached=false,paused=false,pausing;
  files.journal=async(value,record)=>{if(record.type==='block'){reached=true;entered.resolve();await release.promise;}return journal(value,record);};
  const timer=setTimeout(()=>{entered.resolve();release.resolve();},5000);timer.unref();
  const bytes=Buffer.alloc(BLOCK_BYTES,37),sha256=crypto.createHash('sha256').update(bytes).digest('hex');
  const writing=f.service.handle(event,'write-block',{receiveId:receive.receiveId,fileId:manifest.files[0].id,offset:0,data:bytes,sha256});
  writing.catch(()=>entered.resolve());
  const durable=async()=>((await fs.readFile(path.join(state.partial,'blocks.jsonl'),'utf8')).trim().split('\n').filter(Boolean).map(JSON.parse))
    .filter(record=>record.type==='block').reduce((sum,record)=>sum+record.length,0);
  try{
    await entered.promise;assert.equal(reached,true,'The actual disk block must reach its journal latch');
    pausing=f.service.handle(event,'pause',{receiveId:receive.receiveId}).then(value=>{paused=true;return value;});
    assert.equal(files.receivers.size,0,'A revoked file map alone is not a completed pause');
    assert.equal(context.receiveIds.has(receive.receiveId),true);assert.equal(paused,false);assert.equal(await durable(),0);
    release.resolve();await Promise.all([writing,pausing]);
    assert.equal(context.receiveIds.size,0);assert.equal(paused,true);assert.equal(await durable(),BLOCK_BYTES);
    assert.deepEqual(await fs.readFile(path.join(state.partial,manifest.files[0].id+'.part')),bytes);
  }finally{clearTimeout(timer);release.resolve();await Promise.allSettled([writing,pausing]);}
});

test('late async results from a closed window are rejected and cannot escape to its renderer',async t=>{
  const f=await setup(t);await f.service.open();const event=f.event(),context=f.service.context,reply=gate();
  context.files.listResumable=()=>reply.promise;
  const pending=f.service.handle(event,'list-resumable',{});await new Promise(setImmediate);await f.service.pause();reply.resolve({send:[{synthetic:true}],receive:[]});
  await assert.rejects(pending,/unavailable/);assert.equal(context.pending,0);
});

test('two services use independent native channels and reject each other’s renderer',async t=>{
  const f=await setup(t);await f.service.open();
  const second=new FlashService({electron:f.electron,directory:path.join(f.directory,'second'),identity:{identity:{deviceId:'b'.repeat(32),name:'Second',publicKey:'cHVibGlj'},sign:()=>({signature:'c2ln'})}});
  t.after(()=>second.dispose());await second.open();assert.notEqual(second.channel,f.service.channel);assert.notEqual(second.window.options.webPreferences.partition,f.service.window.options.webPreferences.partition);
  await assert.rejects(second.handle(f.event(),'config',{}),/Untrusted/);assert.equal(f.handlers.size,2);
});

test('TURN and untrusted schemes are refused before window or network creation',()=>{
  assert.deepEqual(stunOnly(['stun:127.0.0.1:3478']),[{urls:'stun:127.0.0.1:3478'}]);
  for(const values of [['turn:relay.invalid:3478'],['turns:relay.invalid:443'],['https://server.invalid'],['stun:user@server.invalid'],['stun:server.invalid?credential=x']])assert.throws(()=>stunOnly(values));
});

test('sandbox preload exposes only allowlisted calls in main frame and keeps unique channel internal',async()=>{
  const code=await fs.readFile(path.join(__dirname,'mouse-flash-preload.cjs'),'utf8'),channel='mouse:flash-native:'+'a'.repeat(32),calls=[];
  function load(main,args,platform='linux'){
    let exposed;
    vm.runInNewContext(code,{process:{isMainFrame:main,argv:args,platform},require:name=>{
      assert.equal(name,'electron');
      return{contextBridge:{exposeInMainWorld:(name,api)=>exposed={name,api}},ipcRenderer:{invoke:(...values)=>{calls.push(values);return Promise.resolve({ok:true});}}};
    }});
    return exposed;
  }
  assert.equal(load(false,['--mouse-flash-channel='+channel]),undefined);
  const exposed=load(true,['--mouse-flash-channel='+channel]);assert.equal(exposed.name,'MouseFlashNative');assert.equal(Object.isFrozen(exposed.api),true);assert.deepEqual(Object.keys(exposed.api),['call','onAppearance']);
  await exposed.api.call('config');assert.equal(calls.length,1);assert.equal(calls[0][0],channel);assert.equal(calls[0][1],'config');
  await assert.rejects(exposed.api.call('read-any-path',{path:'/tmp/private'}),/Unsupported/);assert.equal(calls.length,1);
  await assert.rejects(load(true,[]).api.call('config'),/not configured/);assert.equal(calls.length,1);
  await assert.rejects(exposed.api.call('open-received-folder',{transferId:'b'.repeat(32)}),/Unsupported/);
  await load(true,['--mouse-flash-channel='+channel],'darwin').api.call('open-received-folder',{transferId:'b'.repeat(32)});assert.equal(calls.length,2);assert.equal(calls[1][1],'open-received-folder');
});

function parentWindow(f){
  const parent=new f.electron.BrowserWindow({});parent.size=[1200,900];parent.getContentSize=()=>parent.size;
  const children=[];parent.contentView={children,addChildView(view){const at=children.indexOf(view);if(at>=0)children.splice(at,1);children.push(view);},removeChildView(view){const at=children.indexOf(view);if(at>=0)children.splice(at,1);}};
  return parent;
}
test('sidebar uses its own sandboxed WebContentsView, bounded inside parent; hide retains active capability',async t=>{
  let chosen;const f=await setup(t,{choosePaths:async()=>({canceled:false,filePaths:[chosen]})}),parent=parentWindow(f);
  chosen=path.join(f.directory,'sidebar-source.txt');await fs.writeFile(chosen,'sidebar payload');
  await f.service.open({parentWindow:parent,bounds:{x:800.4,y:50.2,width:700,height:1000},theme:'light'});
  const host=f.service.window,view=f.views[0],prefs=view.options.webPreferences;
  assert.equal(f.windows.length,1);assert.equal(host.parentWindow,parent);assert.deepEqual(view.bounds,{x:800,y:50,width:400,height:850});
  assert.equal(view.visible,true);assert.deepEqual(parent.contentView.children,[view]);
  assert.equal(prefs.sandbox,true);assert.equal(prefs.contextIsolation,true);assert.equal(prefs.nodeIntegration,false);assert.equal(prefs.webviewTag,false);
  const config=await f.service.handle(f.event(),'config',{});assert.equal(config.panel,true);assert.equal(config.theme,'light');
  const selected=await f.service.handle(f.event(),'choose-source',{});const nonce=f.service.channel;
  f.service.setPanelVisible(false);assert.equal(view.visible,false);assert.equal(parent.contentView.children.length,0);assert.equal(f.service.context.sourceIds.has(selected.sourceId),true);
  assert.equal((await f.service.handle(f.event(),'config',{})).panel,true);
  await f.service.open({parentWindow:parent,bounds:{x:700,y:20,width:400,height:700},theme:'dark'});
  assert.equal(f.views.length,1);assert.equal(f.service.channel,nonce);assert.equal(view.focused,true);assert.equal(view.lastSend[0],nonce+':appearance');
  f.service.setPanelBounds({x:-20,y:40,width:300,height:500});assert.deepEqual(view.bounds,{x:0,y:40,width:280,height:500});
  assert.throws(()=>f.service.setPanelBounds({x:NaN,y:0,width:300,height:500}),/bounds/);
  await assert.rejects(f.service.handle({sender:parent.webContents,senderFrame:parent.webContents.mainFrame},'config',{}),/Untrusted/);
  await f.service.pause();assert.equal(view.destroyed,true);assert.deepEqual(view.closeOptions,{waitForBeforeUnload:false});assert.equal(parent.contentView.children.length,0);
  await f.service.open({parentWindow:parent,bounds:{x:700,y:20,width:400,height:700}});assert.notEqual(f.service.channel,nonce);assert.equal(f.handlers.has(nonce),false);
  parent.destroy();await f.service.stopping;assert.equal(f.service.context,null);assert.equal(f.views[1].destroyed,true);
});
test('closing a sidebar while its document loads cannot make a late view cover the browser',async t=>{
  const loaded=gate(),entered=gate(),f=await setup(t,{beforeLoad:async()=>{entered.resolve();await loaded.promise;}}),parent=parentWindow(f);
  const opening=f.service.open({parentWindow:parent,bounds:{x:700,y:20,width:400,height:700}});
  await entered.promise;f.service.setPanelVisible(false);loaded.resolve();await opening;
  assert.equal(f.views[0].visible,false);assert.equal(parent.contentView.children.length,0);
  f.service.setPanelVisible(true);assert.equal(f.views[0].visible,true);assert.equal(parent.contentView.children.length,1);
});

test('file and folder selection use separate unrestricted native dialogs on both desktop platforms',async t=>{
  const f=await setup(t),calls=[],filename=path.join(f.directory,'picture.png'),folder=path.join(f.directory,'folder');
  await fs.writeFile(filename,Buffer.from([137,80,78,71]));await fs.mkdir(folder);
  f.electron.dialog.showOpenDialog=async(_parent,options)=>{calls.push(options);return{canceled:false,filePaths:[options.properties.includes('openFile')?filename:folder]};};
  await f.service.open();const file=await f.service.handle(f.event(),'choose-source',{});
  assert.equal(file.manifest.files[0].path,'picture.png');assert.deepEqual(calls[0].properties,['openFile','multiSelections','dontAddToRecent']);assert.equal(calls[0].filters,undefined);
  await f.service.handle(f.event(),'pause',{sourceId:file.sourceId});
  const selectedFolder=await f.service.handle(f.event(),'choose-folder',{});
  assert.deepEqual(selectedFolder.manifest.directories,['folder']);assert.deepEqual(calls[1].properties,['openDirectory','multiSelections','dontAddToRecent']);
});

test('default downloads, hidden receive, native progress, safe resume and record deletion preserve actual received files',async t=>{
  const {hashManifest}=require('./mouse-flash-files.cjs'),crypto=require('node:crypto'),events=[];let destination,defaultReads=0;
  const f=await setup(t,{getDownloadDirectory:()=>{defaultReads++;return destination;},onDownload:event=>events.push(event)}),parent=parentWindow(f);
  destination=path.join(f.directory,'downloads');await fs.mkdir(destination);let dialogs=0;
  f.electron.dialog.showOpenDialog=async()=>{dialogs++;throw Error('Unexpected destination dialog');};
  await f.service.open({parentWindow:parent,bounds:{x:700,y:20,width:400,height:700}});
  const bytes=Buffer.from('synthetic image payload'),manifest={v:1,transferId:'b'.repeat(32),files:[{id:'c'.repeat(32),path:'image.png',size:bytes.length}],directories:[],totalBytes:bytes.length};
  const request={manifest,manifestHash:hashManifest(manifest),peerDeviceId:'d'.repeat(32)},sha256=crypto.createHash('sha256').update(bytes).digest('hex');
  let receive=await f.service.handle(f.event(),'choose-destination',request);
  assert.equal(defaultReads,1);assert.equal(dialogs,0);assert.equal(events[0].state,'progressing');assert.ok(events[0].id.length<100);
  const host=f.service.window;f.service.setPanelVisible(false);
  await f.service.handle(f.event(),'write-block',{receiveId:receive.receiveId,fileId:manifest.files[0].id,offset:0,data:bytes,sha256});
  assert.equal(f.service.window,host);assert.equal(f.service.context.receiveIds.has(receive.receiveId),true);
  await f.service.handle(f.event(),'pause',{receiveId:receive.receiveId});assert.equal(events.at(-1).state,'interrupted');
  destination=path.join(f.directory,'not-used-after-resume');
  receive=await f.service.handle(f.event(),'choose-destination',{...request,resume:true});
  assert.equal(defaultReads,1);assert.equal(dialogs,0);assert.equal(receive.offsets[0].offset,bytes.length);
  await f.service.handle(f.event(),'complete-file',{receiveId:receive.receiveId,fileId:manifest.files[0].id,sha256});
  assert.equal(events.at(-1).state,'completed');assert.equal(events.at(-1).receivedBytes,bytes.length);assert.equal(events.at(-1).source,'flash');
  const saved=events.at(-1).path;assert.deepEqual(await fs.readFile(saved),bytes);
  await f.service.handle(f.event(),'finish',{receiveId:receive.receiveId});
  await f.service.handle(f.event(),'forget-transfer',{transferId:manifest.transferId,role:'complete'});
  assert.equal((await f.service.handle(f.event(),'list-completed',{})).length,0);assert.deepEqual(await fs.readFile(saved),bytes);
  assert.deepEqual(await f.service.handle(f.event(),'list-contacts',{}),[],'Anonymous exchanges never create verified contacts');
});

test('contacts require native certificate binding, device-key possession and a successfully completed receive',async t=>{
  const crypto=require('node:crypto'),{hashManifest}=require('./mouse-flash-files.cjs'),{FlashContacts}=require('./mouse-flash-contacts.cjs');
  const keys=crypto.generateKeyPairSync('ed25519'),der=keys.publicKey.export({format:'der',type:'spki'}),identity={deviceId:crypto.createHash('sha256').update(der).digest('hex').slice(0,32),publicKey:der.toString('base64'),name:'Synthetic peer'};
  const claims={v:2,accountId:42,deviceId:identity.deviceId,publicKey:identity.publicKey,name:'Synthetic contact',avatarHash:null},certificate={testCertificate:true};
  const account={verifyCertificate:async(value,expected)=>{assert.equal(value,certificate);assert.equal(expected.publicKey,identity.publicKey);return{claims};}};
  let destination;const f=await setup(t,{account,getDownloadDirectory:()=>destination});destination=path.join(f.directory,'downloads');await fs.mkdir(destination);await f.service.open();
  const finish=async number=>{
    const manifest={v:1,transferId:number.toString(16).padStart(32,'0'),files:[],directories:['empty'],totalBytes:0};
    const receive=await f.service.handle(f.event(),'choose-destination',{manifest,manifestHash:hashManifest(manifest),peerDeviceId:identity.deviceId});
    assert.deepEqual(await f.service.handle(f.event(),'list-contacts',{}),[],'An in-progress exchange is not a saved contact');
    await f.service.handle(f.event(),'finish',{receiveId:receive.receiveId});
  };
  await f.service.handle(f.event(),'account-verify',{certificate,identity});await finish(91);
  assert.deepEqual(await f.service.handle(f.event(),'list-contacts',{}),[],'A certificate without possession proof is not enough');
  const transcriptHash='e'.repeat(64),signature=crypto.sign(null,Buffer.from('MouseFlashIdentity:v1:'+transcriptHash),keys.privateKey).toString('base64');
  await f.service.handle(f.event(),'identity-verify',{identity,transcriptHash,signature});await finish(92);
  const saved=await new FlashContacts({directory:f.directory}).list();assert.equal(saved.length,1);assert.equal(saved[0].accountId,42);assert.equal(saved[0].name,'Synthetic contact');
  await f.service.handle(f.event(),'remove-contact',{accountId:42});assert.deepEqual(await new FlashContacts({directory:f.directory}).list(),[]);
  await assert.rejects(f.service.handle(f.event(),'remember-contact',{accountId:99,name:'Unverified'}),/Unsupported/);
});

test('Home capture requires exact signed transcript, explicit visible owner action and a revocable native capability',async t=>{
  const crypto=require('node:crypto'),keys=crypto.generateKeyPairSync('ed25519'),der=keys.publicKey.export({format:'der',type:'spki'});
  const identity={deviceId:crypto.createHash('sha256').update(der).digest('hex').slice(0,32),publicKey:der.toString('base64'),name:'Home peer'};
  const transcriptHash='4'.repeat(64),sessionHash=crypto.createHash('sha256').update('MouseHomeShare:v1:'+transcriptHash).digest('hex');
  const auth={peerDeviceId:identity.deviceId,transcriptHash,sessionHash},calls=[];let visible=true;
  const homeShare={start(){calls.push('start');return{ok:true,grantId:'5'.repeat(32)};},stop(){calls.push('stop');},async frame(grant){calls.push(grant);return{ready:true};}};
  const f=await setup(t,{homeShare,showHome:()=>{calls.push('show-home');visible=false;}});await f.service.open();f.service.window.isVisible=()=>visible;f.service.window.isFocused=()=>visible;
  await assert.rejects(f.service.handle(f.event(),'home-share-ready',auth),/не подтвердило/);
  const signature=crypto.sign(null,Buffer.from('MouseFlashIdentity:v1:'+transcriptHash),keys.privateKey).toString('base64');
  await f.service.handle(f.event(),'identity-verify',{identity,transcriptHash,signature});
  for(const bad of [{...auth,sessionHash:'8'.repeat(64)},{...auth,transcriptHash:'9'.repeat(64)},{...auth,paneId:'hidden'}])
    await assert.rejects(f.service.handle(f.event(),'home-share-ready',bad));
  await f.service.handle(f.event(),'home-share-ready',auth);assert.deepEqual(calls,[],'Accepting the session never starts local capture');
  assertUnissuedCaptureGrant(f.service.context.homeSession);
  visible=false;await assert.rejects(f.service.handle(f.event(),'home-share-start',auth),/открытом Флэше/);assert.deepEqual(calls,[]);
  assertUnissuedCaptureGrant(f.service.context.homeSession);
  visible=true;const permission=await f.service.handle(f.event(),'home-share-start',auth);assert.deepEqual(calls,['start','show-home']);
  assert.equal(f.service.context.homeSession.grantId,permission.grantId);assert.throws(()=>assertUnissuedCaptureGrant(f.service.context.homeSession));
  assert.equal(visible,false,'The native show-home callback runs only after explicit authenticated start');
  visible=false;assert.equal((await f.service.handle(f.event(),'home-share-frame',{...auth,grantId:permission.grantId})).ready,true,'The source browser can remain foreground while Flash is hidden');
  await assert.rejects(f.service.handle(f.event(),'home-share-frame',{...auth,grantId:'6'.repeat(32)}),/не разрешён/);
  await f.service.handle(f.event(),'home-share-stop',auth);assert.equal(calls.at(-1),'stop');
  assert.equal(f.service.context.homeSession.grantId,null);assert.throws(()=>assertUnissuedCaptureGrant(f.service.context.homeSession));
  await assert.rejects(f.service.handle(f.event(),'home-share-frame',{...auth,grantId:permission.grantId}),/не разрешён/);
  await f.service.handle(f.event(),'home-share-end',auth);visible=true;
  await assert.rejects(f.service.handle(f.event(),'home-share-start',auth),/закрыт/);
  await assert.rejects(f.service.handle(f.event(),'home-share-ready',auth),/новое приглашение/);
});

test('a failed desk reveal or privacy change during reveal revokes the newly granted capture',async t=>{
  for(const boundary of ['failed-reveal','private-during-reveal']){
    const crypto=require('node:crypto'),keys=crypto.generateKeyPairSync('ed25519'),der=keys.publicKey.export({format:'der',type:'spki'});
    const identity={deviceId:crypto.createHash('sha256').update(der).digest('hex').slice(0,32),publicKey:der.toString('base64'),name:'Owned Home peer'};
    const transcriptHash='7'.repeat(64),auth={peerDeviceId:identity.deviceId,transcriptHash,
      sessionHash:crypto.createHash('sha256').update('MouseHomeShare:v1:'+transcriptHash).digest('hex')};
    let active=false,f;
    const homeShare={start(){active=true;return{ok:true,grantId:'5'.repeat(32)};},stop(){active=false;}};
    f=await setup(t,{homeShare,showHome:async()=>{if(boundary==='failed-reveal')throw Error('Owned reveal failed');f.setAllowed(false);}});
    await f.service.open();f.service.window.isVisible=()=>true;f.service.window.isFocused=()=>true;
    const signature=crypto.sign(null,Buffer.from('MouseFlashIdentity:v1:'+transcriptHash),keys.privateKey).toString('base64');
    await f.service.handle(f.event(),'identity-verify',{identity,transcriptHash,signature});
    await f.service.handle(f.event(),'home-share-ready',auth);
    await assert.rejects(f.service.handle(f.event(),'home-share-start',auth),boundary==='failed-reveal'?/Owned reveal failed/:/unavailable/);
    assert.equal(active,false);assert.equal(f.service.context.homeSession.grantId,null);
    f.setAllowed(true);
    await assert.rejects(f.service.handle(f.event(),'home-share-frame',{...auth,grantId:'5'.repeat(32)}),/не разрешён/);
  }
});

test('Port binds the exact negotiated capture profile to consent and grant, with a bounded adaptive budget',async t=>{
  const crypto=require('node:crypto'),{HOME_PERFORMANCE}=require('./mouse-home-share.cjs'),{HomePortService}=require('./mouse-port-home.cjs');
  const keys=crypto.generateKeyPairSync('ed25519'),der=keys.publicKey.export({format:'der',type:'spki'}),identity={deviceId:crypto.createHash('sha256').update(der).digest('hex').slice(0,32),publicKey:der.toString('base64'),name:'Port peer'};
  const transcriptHash='6'.repeat(64),auth={peerDeviceId:identity.deviceId,transcriptHash,sessionHash:crypto.createHash('sha256').update('MouseHomeShare:v1:'+transcriptHash).digest('hex')},selected={...auth,performance:{...HOME_PERFORMANCE}},calls=[];
  const f=await setup(t,{Service:HomePortService,homeShare:{start(profile){calls.push(['start',profile]);return{ok:true,grantId:'7'.repeat(32)};},stop(){},async frame(id,options){calls.push(['frame',id,options]);return{ready:true};}}});await f.service.open();f.service.window.focus();
  const config=await f.service.handle(f.event(),'config',{});assert.deepEqual(config.homeShare.performance,HOME_PERFORMANCE);
  const signature=crypto.sign(null,Buffer.from('MouseFlashIdentity:v1:'+transcriptHash),keys.privateKey).toString('base64');await f.service.handle(f.event(),'identity-verify',{identity,transcriptHash,signature});
  for(const value of [null,{...HOME_PERFORMANCE,fps:11},{...HOME_PERFORMANCE,extra:true}])await assert.rejects(f.service.handle(f.event(),'home-share-ready',{...auth,performance:value}));
  assert.equal(f.service.context.homeSession,null);await f.service.handle(f.event(),'home-share-ready',selected);
  await assert.rejects(f.service.handle(f.event(),'home-share-start',selected),/оба участника/);assert.deepEqual(calls,[]);
  for(const action of ['home-share-ready','home-share-confirmed','home-share-start'])await assert.rejects(f.service.handle(f.event(),action,auth),/Режим показа изменился/);
  await f.service.handle(f.event(),'home-share-confirmed',selected);const grant=await f.service.handle(f.event(),'home-share-start',selected);assert.deepEqual(calls,[['start',HOME_PERFORMANCE]]);
  for(const value of [32767,786433,32768.5,'32768',null])await assert.rejects(f.service.handle(f.event(),'home-share-frame',{...auth,grantId:grant.grantId,budgetBytes:value}),/размер кадра/);
  assert.equal((await f.service.handle(f.event(),'home-share-frame',{...auth,grantId:grant.grantId,budgetBytes:32768})).ready,true);assert.deepEqual(calls.at(-1),['frame',grant.grantId,{budgetBytes:32768}]);
  assert.equal((await f.service.handle(f.event(),'home-share-frame',{...auth,grantId:grant.grantId,budgetBytes:786432})).ready,false,'Native service also limits bursts to the selected profile');assert.equal(calls.length,2);
  f.service.context.homeSession.lastFrame=Date.now()-101;assert.equal((await f.service.handle(f.event(),'home-share-frame',{...auth,grantId:grant.grantId})).ready,true);assert.deepEqual(calls.at(-1),['frame',grant.grantId,{}]);
  await assert.rejects(f.service.handle(f.event(),'home-share-end',selected),/Некорректное действие/);await f.service.handle(f.event(),'home-share-end',auth);
  await assert.rejects(f.service.handle(f.event(),'home-share-start',selected),/закрыт/);
});

async function downloadFixture(t,{onCompleted=null}={}){
  const {Store}=require('./storage.cjs'),{Library}=require('./mouse-library.cjs'),{DownloadActivity}=require('./mouse-download-activity.cjs'),{create}=require('./mouse-646-downloads.cjs');
  let record,library,store,callbacks=0;
  const f=await setup(t,{receivedFiles:true,onDownload:event=>record(event),onReceivedFiles:async events=>{callbacks++;if(onCompleted)await onCompleted(events);await record.completed(events);}});
  const reopenLibrary=async()=>{store=new Store(path.join(f.directory,'library'));library=await new Library(store).init();record=create({library,activity:new DownloadActivity()});};
  await reopenLibrary();const destination=path.join(f.directory,'received');await fs.mkdir(destination);f.service.getDownloadDirectory=()=>destination;
  const opened=[];f.electron.shell={openPath:async folder=>{opened.push(folder);return '';}};
  t.after(()=>library.flush());
  return Object.assign(f,{reopenLibrary,opened,getLibrary:()=>library,getStore:()=>store,callbacks:()=>callbacks});
}
async function completeDownloadFile(f){
  const {hashManifest}=require('./mouse-flash-files.cjs'),crypto=require('node:crypto'),bytes=Buffer.from('Verified fixture: received through the real Flash file bridge.');
  const manifest={v:1,transferId:'a1'.repeat(16),files:[{id:'b2'.repeat(16),path:'received.txt',size:bytes.length}],directories:[],totalBytes:bytes.length};
  await f.service.open();const event=f.event(),native=(action,payload)=>f.service.handle(event,action,payload);
  const receive=await native('choose-destination',{manifest,manifestHash:hashManifest(manifest),peerDeviceId:'c3'.repeat(16),resume:false}),folder=f.service.context.files.receiver(receive.receiveId).folder,sha256=crypto.createHash('sha256').update(bytes).digest('hex');
  await native('write-block',{receiveId:receive.receiveId,fileId:manifest.files[0].id,offset:0,data:bytes,sha256});
  await native('complete-file',{receiveId:receive.receiveId,fileId:manifest.files[0].id,sha256});
  return{bytes,manifest,receive,folder,filename:path.join(folder,'received.txt'),native};
}

test('verified Mac Flash completion waits for persisted Downloads and survives native/Library reopen without duplicates',async t=>{
  const reached=gate(),release=gate(),f=await downloadFixture(t,{onCompleted:async()=>{reached.resolve();await release.promise;}});
  const timeout=setTimeout(()=>{reached.resolve();release.resolve();},5000);t.after(()=>{clearTimeout(timeout);release.resolve();});
  const received=await completeDownloadFile(f),{manifest,receive,folder,filename,native}=received;
  assert.equal(f.getLibrary().data.downloads[0].state,'progressing');assert.deepEqual(await fs.readFile(filename),received.bytes);
  let finished=false;const finishing=native('finish',{receiveId:receive.receiveId}).then(value=>{finished=true;return value;});await reached.promise;
  const receipts=await f.service.context.files.pendingDownloadReceipts(manifest.transferId);assert.equal(receipts.length,1);assert.equal(receipts[0].historyRecorded,false);assert.equal(finished,false);
  const opens=[f.service.open(),f.service.open()];release.resolve();await Promise.all([finishing,...opens]);assert.equal(f.callbacks(),1);assert.equal(finished,true);
  assert.equal(f.service.context.receiveIds.size,0);assert.equal(f.service.context.blocker,null);
  const expected={id:'flash:'+manifest.transferId+':'+manifest.files[0].id,source:'flash',filename:'received.txt',path:filename,state:'completed',received:received.bytes.length,total:received.bytes.length};
  for(const [key,value]of Object.entries(expected))assert.equal(f.getLibrary().data.downloads[0][key],value);
  assert.equal((await f.service.context.files.readReceipt(manifest.transferId)).historyRecorded,true);
  await native('open-received-folder',{transferId:manifest.transferId});assert.deepEqual(f.opened,[folder]);
  await assert.rejects(native('open-received-folder',{transferId:manifest.transferId,path:f.directory}),/Invalid received folder request/);
  await assert.rejects(native('open-received-folder',{transferId:'d4'.repeat(16)}),/Завершённая передача не найдена/);assert.equal(f.opened.length,1);
  await f.service.pause();await f.reopenLibrary();await f.service.open();assert.equal(f.callbacks(),1);assert.equal(f.getLibrary().data.downloads.length,1);
  for(const [key,value]of Object.entries(expected))assert.equal(f.getLibrary().data.downloads[0][key],value);
  f.getLibrary().remove('downloads',expected.id);await f.getLibrary().flush();await f.service.pause();await f.reopenLibrary();await f.service.open();
  assert.equal(f.getLibrary().data.downloads.length,0,'An explicitly removed history entry is not resurrected by a completed receipt');assert.equal(f.callbacks(),1);assert.deepEqual(await fs.readFile(filename),received.bytes);
  await fs.rename(folder,folder+'-moved');await fs.symlink(f.directory,folder,'dir');
  await assert.rejects(f.service.handle(f.event(),'open-received-folder',{transferId:manifest.transferId}),/directory|changed|substitut|folder/i);assert.equal(f.opened.length,1,'A replaced destination never opens an unrelated folder');
});

test('failed Mac Downloads flush recovers only history after reopen and never republishes completed bytes',async t=>{
  const f=await downloadFixture(t),received=await completeDownloadFile(f),{manifest,receive,filename,native}=received,store=f.getStore(),set=store.set.bind(store);
  let fail=true;store.set=async values=>{if(fail&&values.quadroLibrary?.downloads.some(row=>row.state==='completed'))throw Error('Fixture disk write failure');return set(values);};
  const before=await fs.stat(filename,{bigint:true});await assert.rejects(native('finish',{receiveId:receive.receiveId}),error=>error.code==='MOUSE_FLASH_DOWNLOAD_HISTORY'&&/повторная передача файлов не нужна/.test(error.message));
  assert.equal(f.callbacks(),1);assert.equal(f.service.context.receiveIds.size,0);assert.equal(f.service.context.blocker,null);assert.equal((await f.service.context.files.readReceipt(manifest.transferId)).historyRecorded,false);
  // Retry in the same running app must flush the already-completed in-memory
  // row, even though the normal duplicate callback deliberately returns false.
  fail=false;await f.service.open();assert.equal(f.callbacks(),2);assert.equal(f.getLibrary().data.downloads.length,1);assert.equal((await f.service.context.files.readReceipt(manifest.transferId)).historyRecorded,true);
  const after=await fs.stat(filename,{bigint:true});assert.equal(after.ino,before.ino);assert.equal(after.mtimeNs,before.mtimeNs);assert.deepEqual(await fs.readFile(filename),received.bytes);
  await f.service.pause();await f.reopenLibrary();await f.service.open();assert.equal(f.callbacks(),2);assert.equal(f.getLibrary().data.downloads[0].state,'completed');
});

test('an unrecorded durable receipt restores Downloads after a fresh file bridge and Store are created',async t=>{
  const f=await downloadFixture(t),received=await completeDownloadFile(f),{manifest,receive,filename,native}=received;
  const store=f.getStore(),set=store.set.bind(store);store.set=values=>values.quadroLibrary?.downloads.some(row=>row.state==='completed')?Promise.reject(Error('Fixture storage offline')):set(values);
  await assert.rejects(native('finish',{receiveId:receive.receiveId}),{code:'MOUSE_FLASH_DOWNLOAD_HISTORY'});
  await f.getLibrary().flush().catch(()=>{});const before=await fs.stat(filename,{bigint:true});
  await f.service.pause();await f.reopenLibrary();assert.equal(f.getLibrary().data.downloads.some(row=>row.state==='completed'),false);
  await f.service.open();assert.equal(f.callbacks(),2);assert.equal(f.getLibrary().data.downloads.length,1);assert.equal(f.getLibrary().data.downloads[0].source,'flash');assert.equal(f.getLibrary().data.downloads[0].path,filename);assert.equal(f.getLibrary().data.downloads[0].state,'completed');
  assert.equal((await f.service.context.files.readReceipt(manifest.transferId)).historyRecorded,true);const after=await fs.stat(filename,{bigint:true});assert.equal(after.ino,before.ino);assert.equal(after.mtimeNs,before.mtimeNs);assert.deepEqual(await fs.readFile(filename),received.bytes);
});

test('new Home Port owns a separate sandboxed viewer with no file capabilities; Files rejects screen actions',async t=>{
  const {HomePortService}=require('./mouse-port-home.cjs'),f=await setup(t,{Service:HomePortService});await f.service.open();const win=f.service.window,config=await f.service.handle(f.event(),'config',{});
  assert.equal(config.surface,'port');assert.equal(config.homeShare.confirmedReceipts,true);assert.equal(config.receivedFolder,undefined);assert.match(f.service.channel,/^mouse:port-native:[a-f0-9]{32}$/);assert.match(win.loaded,/\/mouse\/port\/index\.html$/);assert.match(win.options.webPreferences.preload,/mouse-port-home-preload\.cjs$/);
  assert.equal(win.options.webPreferences.sandbox,true);assert.equal(win.options.webPreferences.contextIsolation,true);assert.equal(win.options.webPreferences.nodeIntegration,false);assert.equal(win.options.fullscreenable,true);assert.ok(win.options.width>=1000&&win.options.height>=700);assert.equal('prepareReceive'in f.service.context.files,false);
  for(const action of ['choose-source','choose-folder','choose-destination','read-block','write-block','finish','open-received-folder','list-completed'])await assert.rejects(f.service.handle(f.event(),action,{}),/only in Flash/);
  const files=await setup(t,{surface:'files'});await files.service.open();assert.equal((await files.service.handle(files.event(),'config',{})).homeShare,null);
  for(const action of ['home-share-ready','home-share-start','home-share-frame','viewer-fullscreen'])await assert.rejects(files.service.handle(files.event(),action,{}),/только в Порте/);
  await assert.rejects(f.service.handle(files.event(),'viewer-state',{}),/Untrusted/);
});

test('Home Port fullscreen uses its own return frame, reports native events and Escape restores it',async t=>{
  const {HomePortService}=require('./mouse-port-home.cjs'),f=await setup(t,{Service:HomePortService});await f.service.open();const win=f.service.window,frame=win.getBounds(),native=(action,payload={})=>f.service.handle(f.event(),action,payload);
  assert.deepEqual(await native('viewer-state'),{fullscreen:false});await assert.rejects(native('viewer-fullscreen',{enabled:'yes'}),/Invalid/);
  await native('viewer-fullscreen',{enabled:true});assert.equal(win.fullscreenRequested,true);const saved=f.service.context.viewerFocus.windowReturnState;
  await native('viewer-fullscreen',{enabled:true});assert.equal(f.service.context.viewerFocus.windowReturnState,saved);
  win.emit('will-enter-full-screen');win.full=true;win.emit('enter-full-screen');assert.deepEqual(win.lastSend,[f.service.channel+':viewer-state',{fullscreen:true}]);
  let prevented=false;win.webContents.emit('before-input-event',{preventDefault(){prevented=true;}},{type:'keyDown',key:'Escape'});assert.equal(prevented,true);assert.equal(win.fullscreenRequested,false);
  win.bounds={x:-416,y:-192,width:1440,height:960};win.full=false;win.emit('leave-full-screen');await new Promise(setImmediate);assert.deepEqual(win.getBounds(),frame);assert.deepEqual(await native('viewer-state'),{fullscreen:false});
  // Native traffic-light entry also captures its own frame before AppKit moves it.
  win.emit('will-enter-full-screen');assert.deepEqual(f.service.context.viewerFocus.windowReturnState.bounds,frame);win.full=true;win.emit('enter-full-screen');await native('viewer-fullscreen',{enabled:false});win.full=false;win.emit('leave-full-screen');await new Promise(setImmediate);assert.deepEqual(win.getBounds(),frame);
});
