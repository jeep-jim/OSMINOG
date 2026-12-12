'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),fsSync=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),{EventEmitter}=require('node:events');
const {install,CHANNEL,OPENED}=require('./mouse-document-drop.cjs'),{DocumentService}=require('./mouse-documents.cjs');
function host(platform='darwin'){
 const ipc=new EventEmitter(),power=new EventEmitter(),shell=new EventEmitter(),guest=new EventEmitter(),win=new EventEmitter(),sent=[],opened=[];
 Object.assign(shell,{mainFrame:{url:'file:///mouse/index.html'},isDestroyed:()=>false,send:(channel,value)=>sent.push({channel,value})});
 Object.assign(guest,{mainFrame:{url:'https://example.org/'},isDestroyed:()=>false,getURL:()=>guest.mainFrame.url});
 const view={webContents:guest,getVisible:()=>true},clip={children:[view],getVisible:()=>true},page={id:'page',project:'project',view,clipView:clip,visible:true,navigationEpoch:0},bank={active:'room',members:{page:'room'}},browser={project:'project',tabs:new Map([['page',page]]),mouseDesktops:{bank}};
 Object.assign(win,{webContents:shell,contentView:{children:[clip]},isDestroyed:()=>false,isVisible:()=>true,isMinimized:()=>false});
 const documents={epoch:0,isPrivate:()=>false,openDropped:async(paths,check)=>{check();opened.push(paths);return[{id:'opaque-id',name:'document.txt',kind:'text',private:false}];}};
 let current=browser,transition=false;
 const controller=install({win,ipcMain:ipc,powerMonitor:power,documents,getBrowser:()=>current,isTransition:()=>transition,trusted:event=>{if(event.sender!==shell||event.senderFrame!==shell.mainFrame)throw Error('Untrusted frame');},platform});
 return{ipc,power,shell,guest,win,view,clip,page,bank,browser,documents,controller,sent,opened,event:()=>({sender:guest,senderFrame:guest.mainFrame}),shellEvent:()=>({sender:shell,senderFrame:shell.mainFrame}),setBrowser:value=>current=value,setTransition:value=>transition=value};
}
for(const platform of ['darwin','win32']) test('Native file drop accepts the visible current main pane and trusted shell with opaque results'+' · '+platform,async()=>{
 for(const target of ['guest','shell']){const f=host(platform);try{assert.equal(await f.controller.accept(target==='guest'?f.event():f.shellEvent(),['/selected/document.txt']),true);assert.deepEqual(f.opened,[['/selected/document.txt']]);assert.deepEqual(f.sent,[{channel:OPENED,value:{documents:[{id:'opaque-id',name:'document.txt',kind:'text',private:false}],desktopId:'room',private:false}}]);assert.equal(JSON.stringify(f.sent).includes('/selected/'),false);}finally{f.controller.dispose();}}
});
for(const platform of ['darwin','win32']) test('foreign, hidden, side, detached and transitioning guests never open a filesystem path'+' · '+platform,async()=>{
 for(const mutate of [f=>f.page.project='other',f=>f.page.lane='side',f=>f.page.provider=true,f=>f.page.ephemeral=true,f=>f.page.managedExtension='extension',f=>f.page.visible=false,f=>f.view.getVisible=()=>false,f=>f.clip.getVisible=()=>false,f=>f.win.contentView.children=[],f=>f.clip.children=[],f=>f.bank.active='other',f=>f.win.isVisible=()=>false,f=>f.setTransition(true),f=>f.guest.mainFrame.detached=true,f=>f.guest.mainFrame.url='file:///etc/passwd']){
  const f=host(platform);try{mutate(f);assert.equal(await f.controller.accept(f.event(),['/selected/document.txt']),false);assert.deepEqual(f.opened,[]);}finally{f.controller.dispose();}
 }
 const f=host(platform);try{assert.equal(await f.controller.accept({sender:f.guest,senderFrame:{url:'https://example.org/frame'}},['/selected/file.txt']),false);for(const paths of [['relative.txt'],['file:///tmp/a.txt'],['/tmp/\0bad'],[{}]])assert.equal(await f.controller.accept(f.event(),paths),false);assert.deepEqual(f.opened,[]);}finally{f.controller.dispose();}
});
for(const platform of ['darwin','win32']) test('an asynchronous drop cannot commit after room, navigation, privacy, lock or disposal changes'+' · '+platform,async()=>{
 for(const mutate of [f=>f.bank.active='other',f=>f.page.navigationEpoch++,f=>f.documents.epoch++,f=>f.setBrowser({...f.browser}),f=>f.power.emit('lock-screen'),f=>f.controller.dispose()]){
  const f=host(platform);let release;f.documents.openDropped=async(_paths,check)=>{check();await new Promise(resolve=>{release=resolve;});check();f.opened.push('commit');return[];};
  const pending=f.controller.accept(f.event(),['/selected/document.txt']);assert.equal(typeof release,'function');mutate(f);release();assert.equal(await pending,false);assert.deepEqual(f.opened,[]);assert.equal(f.sent.some(item=>item.channel===OPENED),false);f.controller.dispose();
 }
});
for(const platform of ['darwin','win32']) test('the drop channel is absent on unsupported platforms and all listeners are removed on close'+' · '+platform,()=>{
 const ipc=new EventEmitter();assert.doesNotThrow(()=>install({platform:'linux',ipcMain:ipc}));assert.equal(ipc.listenerCount(CHANNEL),0);const f=host(platform);assert.equal(f.ipc.listenerCount(CHANNEL),1);f.win.emit('closed');assert.equal(f.ipc.listenerCount(CHANNEL),0);assert.equal(f.power.listenerCount('lock-screen'),0);
});
function preload(filename,platform='darwin',main=true){
 const windows=new Map(),documents=new Map(),sent=[],exposed={},nativeFile={},constructedFile={},ipcRenderer={send:(...args)=>sent.push(structuredClone(args)),on(){},removeListener(){},invoke:()=>Promise.resolve({})};
 const context={require:name=>{assert.equal(name,'electron');return{ipcRenderer,contextBridge:{exposeInMainWorld:(name,value)=>{exposed[name]=value;}},webUtils:{getPathForFile:file=>{if(file===nativeFile)return'/selected/document.txt';if(file===constructedFile)return'';throw Error('Not a File');}}};},process:{platform,isMainFrame:main,argv:[],arch:'arm64'},location:{protocol:'https:',href:'https://example.org/'},window:{addEventListener:(type,fn)=>{if(!windows.has(type))windows.set(type,[]);windows.get(type).push(fn);}},document:{readyState:'loading',addEventListener:(type,fn)=>{if(!documents.has(type))documents.set(type,[]);documents.get(type).push(fn);}},HTMLImageElement:class{}};
 vm.runInNewContext(fsSync.readFileSync(path.join(__dirname,filename),'utf8'),context,{filename});
 const event=(options={})=>({isTrusted:true,defaultPrevented:false,target:{},composedPath(){return[this.target];},dataTransfer:{files:[nativeFile],types:['Files']},preventDefault(){this.defaultPrevented=true;},...options});
 return{windows,sent,exposed,nativeFile,constructedFile,event,dispatch:(type,value)=>{for(const fn of windows.get(type)||[])fn(value);}};
}
for(const platform of ['darwin','win32']) test('guest preload resolves only genuine trusted files without exposing a filesystem bridge'+' · '+platform,()=>{
 const f=preload('mouse-page-preload.cjs',platform);f.dispatch('drop',f.event());assert.deepEqual(f.sent,[[CHANNEL,['/selected/document.txt']]]);assert.equal(f.exposed.MouseNative,undefined);f.sent.length=0;
 for(const event of [f.event({isTrusted:false}),f.event({defaultPrevented:true}),f.event({target:{isContentEditable:true}}),f.event({target:{matches:()=>true}}),f.event({dataTransfer:{files:[f.constructedFile]}}),f.event({dataTransfer:{files:[{path:'/secret.txt'}]}})])f.dispatch('drop',event);
 assert.deepEqual(f.sent,[]);
 for(const [platform,main]of [['linux',true],['darwin',false],['win32',false]]){const other=preload('mouse-page-preload.cjs',platform,main);other.dispatch('drop',other.event());assert.deepEqual(other.sent,[]);}
});
for(const platform of ['darwin','win32']) test('shell bridge accepts native Files, rejects paths and constructed Files, and returns no path'+' · '+platform,()=>{
 const f=preload('mouse-preload.cjs',platform);assert.equal(f.exposed.MouseNative.dropDocuments([f.nativeFile]),undefined);assert.deepEqual(f.sent,[[CHANNEL,['/selected/document.txt']]]);
 assert.throws(()=>f.exposed.MouseNative.dropDocuments(['/secret.txt']));assert.throws(()=>f.exposed.MouseNative.dropDocuments([f.constructedFile]));assert.equal(f.sent.length,1);assert.equal(preload('mouse-preload.cjs','linux').exposed.MouseNative.dropDocuments,undefined);
});
function shellDropFixture(platform='darwin'){
 const bridge=preload('mouse-preload.cjs',platform),windowListeners=new Map(),documentListeners=new Map(),stripListeners=new Map();
 const listen=(map,type,fn,capture)=>{if(!map.has(type))map.set(type,[]);map.get(type).push({fn,capture:capture===true||capture?.capture===true});};
 const element=()=>({setAttribute(){},append(){},querySelectorAll:()=>[],addEventListener(){}}),strip={...element(),addEventListener:(type,fn,capture)=>listen(stripListeners,type,fn,capture)},toolbar=element(),actions=element();
 const document={createElement:element,createTextNode:text=>({textContent:text}),querySelector:selector=>({'#tabstrip':strip,'.toolbar':toolbar,'#settings-document-actions':actions}[selector]||null),querySelectorAll:()=>[],addEventListener:(type,fn,capture)=>listen(documentListeners,type,fn,capture)};
 const context=vm.createContext({document,window:{addEventListener:(type,fn,capture)=>listen(windowListeners,type,fn,capture)},requestAnimationFrame:()=>1,
  ResizeObserver:class{observe(){}},MutationObserver:class{observe(){}},clearTimeout(){},setTimeout,performance:{now:()=>0}});
 for(const filename of ['mouse/mouse-613-ui.js','mouse/documents.js'])vm.runInContext(fsSync.readFileSync(path.join(__dirname,filename),'utf8'),context,{filename});
 const N={...bridge.exposed.MouseNative,platform,documents:async()=>({documents:[]})};
 context.createMouseArrangement({N,model:{},tabs:()=>[]});
 context.createMouseDocumentsUI({N,active:()=>'',activate:async()=>{},status:message=>assert.fail(message)});
 return{...bridge,async drop(options={}){
  const event=bridge.event({target:{},...options});
  // Preserve browser propagation order: the strip target precedes the window
  // document-opening listener. Trust is a unit fixture; the native gate uses Finder.
  for(const [listeners,capture]of [[windowListeners,true],[documentListeners,true],[stripListeners,true],[stripListeners,false],[documentListeners,false],[windowListeners,false]])
   for(const row of listeners.get('drop')||[])if(row.capture===capture)row.fn(event);
  await new Promise(setImmediate);return event;
 }};
}
for(const platform of ['darwin','win32']) test('tabstrip native file drop reaches the actual desktop document listener and isolated bridge'+' · '+platform,async()=>{
 const f=shellDropFixture(platform);const event=await f.drop();
 assert.equal(event.defaultPrevented,true,'The document listener takes ownership of the native file');
 assert.deepEqual(f.sent,[[CHANNEL,['/selected/document.txt']]],'The strip must not consume the file before the document listener');
});
for(const platform of ['darwin','win32']) test('tabstrip native file routing preserves cancelled, editable, untrusted and unsupported drops'+' · '+platform,async()=>{
 for(const options of [{defaultPrevented:true},{isTrusted:false},{target:{isContentEditable:true}},
  {target:{matches:()=>true}},{dataTransfer:{files:[],types:['text/uri-list']}},
  {dataTransfer:{files:[],types:['application/x-mouse-pane']}}]){
  const f=shellDropFixture(platform),event=await f.drop(options);assert.deepEqual(f.sent,[]);
  if(options.defaultPrevented||options.isTrusted===false||options.dataTransfer)assert.equal(event.defaultPrevented,true);
 }
 for(const platform of ['linux']){const f=shellDropFixture(platform),event=await f.drop();assert.equal(event.defaultPrevented,true);assert.deepEqual(f.sent,[]);}
});
async function finderOriginals(t){
 const directory=await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(),'DropFiles-')));t.after(()=>fs.rm(directory,{recursive:true,force:true}));
 const fixture=await require('./mouse-document-fixtures.cjs').createFixtures(directory),images=['portrait.png','landscape.png','oriented.jpg','portrait.tiff','portrait.heic'];
 // Path isolation is exercised with distinct bytes; the installed ImageIO gate
 // remains responsible for generating and decoding the five actual image formats.
 for(const name of images)await fs.writeFile(path.join(directory,name),Buffer.from('original fixture bytes: '+name),{flag:'wx'});
 const files=[...Object.values(fixture.paths),...images.map(name=>path.join(directory,name))],before=new Map();
 for(const file of files)before.set(file,{bytes:await fs.readFile(file),stat:await fs.lstat(file)});
 return{directory,fixture,files,before};
}
test('Finder preparation moves all nine originals to distinct single-file folders before the byte ledger',async t=>{
 const {isolateFinderFixtures}=require('./mouse-662-documents-smoke.cjs').fixtures,f=await finderOriginals(t),isolated=await isolateFinderFixtures(f.directory,f.files);
 assert.equal(isolated.paths.size,9);assert.equal(new Set([...isolated.paths.values()].map(file=>path.dirname(file))).size,9);assert.equal((await fs.readdir(f.directory)).length,9);
 assert.equal(isolated.receipt.method,'rename');assert.equal(isolated.receipt.files.length,9);
 for(const [from,to]of isolated.paths){
  const original=f.before.get(from),stat=await fs.lstat(to);assert.equal(path.basename(to),path.basename(from));assert.equal(path.dirname(path.dirname(to)),f.directory);
  assert.equal(stat.isFile(),true);assert.equal(stat.isSymbolicLink(),false);assert.equal(stat.dev,original.stat.dev);assert.equal(stat.ino,original.stat.ino);assert.equal(stat.nlink,1);assert.deepEqual(await fs.readFile(to),original.bytes);
  await assert.rejects(fs.lstat(from),{code:'ENOENT'});assert.deepEqual(await fs.readdir(path.dirname(to)),[path.basename(to)]);
  assert.deepEqual(isolated.receipt.files.find(row=>row.name===path.basename(to)),{folder:path.basename(path.dirname(to)),name:path.basename(to),size:original.bytes.length,sha256:require('./mouse-document-fixtures.cjs').hash(original.bytes),sameFile:true,originalRemoved:true,entries:1});
 }
 // The relocated originals still pass the existing production readers; neither
 // the file name nor the underlying document bytes are regenerated for Finder.
 const service=new DocumentService({platform:'darwin',readOnly:true,dialog:{showOpenDialog:()=>assert.fail('No replacement selection')}});t.after(()=>service.dispose());
 const kinds=['pdf','docx','xlsx'],opened=await service.openDropped(kinds.map(kind=>isolated.paths.get(f.fixture.paths[kind])),()=>{});assert.deepEqual(opened.map(value=>value.kind),kinds);
 for(const kind of kinds)assert.deepEqual(await fs.readFile(isolated.paths.get(f.fixture.paths[kind])),f.fixture.bytes[kind]);
 assert.deepEqual(await fs.readFile(isolated.paths.get(f.fixture.paths.private)),f.fixture.bytes.private);
});
test('Finder isolation refuses symlinked originals, symlinked directories and preexisting destinations before moving files',async t=>{
 const {isolateFinderFixtures}=require('./mouse-662-documents-smoke.cjs').fixtures;
 for(const refusal of ['file-symlink','directory-symlink','existing-destination']){
  const f=await finderOriginals(t);let directory=f.directory,files=f.files;
  if(refusal==='file-symlink'){await fs.unlink(files[8]);await fs.symlink(files[0],files[8]);}
  if(refusal==='directory-symlink'){directory=f.directory+'-alias';await fs.symlink(f.directory,directory);t.after(()=>fs.unlink(directory));files=files.map(file=>path.join(directory,path.basename(file)));}
  if(refusal==='existing-destination'){const folder=path.join(directory,path.basename(directory)+'-09');await fs.mkdir(folder);await fs.writeFile(path.join(folder,'owned-sentinel'),'retain');}
  const entries=await fs.readdir(f.directory),before=new Map();for(const file of f.files)before.set(file,{bytes:await fs.readFile(file),stat:await fs.lstat(file)});
  await assert.rejects(isolateFinderFixtures(directory,files),{code:'ERR_ASSERTION'});assert.deepEqual(await fs.readdir(f.directory),entries);
  for(const [file,value]of before){const stat=await fs.lstat(file);assert.equal(stat.ino,value.stat.ino);assert.equal(stat.isSymbolicLink(),value.stat.isSymbolicLink());assert.deepEqual(await fs.readFile(file),value.bytes);}
  if(refusal==='existing-destination')assert.equal(await fs.readFile(path.join(directory,path.basename(directory)+'-09','owned-sentinel'),'utf8'),'retain');
 }
});
test('image readiness waits for the production onload draw and also accepts initialized 100% mode',()=>{
 const {validDocument}=require('./mouse-662-documents-smoke.cjs').fixtures;
 const element=()=>{const attributes=new Map();return{style:{},append(){},remove(){},setAttribute:(name,value)=>attributes.set(name,value),getAttribute:name=>attributes.get(name)??null,removeAttribute:name=>attributes.delete(name)};};
 const image=element(),node=element(),viewport={clientWidth:1024,clientHeight:434},stage=element(),fit=element(),original=element(),output=element(),smaller=element(),larger=element();
 node.querySelector=selector=>({'.document-image-scroll':viewport,'.document-image-stage':stage,'[data-image-fit]':fit,'[data-image-original]':original,output,'[data-image-out]':smaller,'[data-image-in]':larger}[selector]);
 let reader;const notices=[],context=vm.createContext({Uint8Array,Blob,document:{createElement:tag=>{assert.ok(['section','img'].includes(tag));return tag==='img'?image:node;}},FileReader:class{
  constructor(){reader=this;}readAsDataURL(bytes){assert.ok(bytes instanceof Blob);}abort(){assert.fail('No pending reader at disposal');}
 }});
 vm.runInContext(fsSync.readFileSync(path.join(__dirname,'mouse/document-image.js'),'utf8'),context,{filename:'mouse/document-image.js'});
 const viewer=context.createMouseDocumentImage({host:{append:value=>assert.equal(value,node)},document:{name:'portrait.heic',format:'HEIC',mime:'image/png',bytes:new Uint8Array([1,2,3])},status:value=>notices.push(value)});
 reader.result='data:image/png;base64,fixture';reader.onload();Object.assign(image,{complete:true,naturalWidth:1080,naturalHeight:1920});
 const readback=()=>({kind:'image',visible:true,readOnly:true,busy:'false',image:{complete:image.complete,naturalWidth:image.naturalWidth,naturalHeight:image.naturalHeight,fit:fit.getAttribute('aria-pressed'),pixels:[1,2,3,255]}});
 // Decoding can precede delivery of load. The original predicate accepted this
 // observed state before the real viewer initialized fit controls and geometry.
 assert.equal(readback().image.fit,null);assert.equal(validDocument(readback(),'image'),false);assert.equal(image.style.width,undefined);assert.deepEqual(notices,[]);
 image.onload();assert.equal(validDocument(readback(),'image'),true);assert.equal(readback().image.fit,'true');assert.equal(image.style.width,'226px');assert.equal(image.style.height,'402px');assert.equal(notices.length,1);
 original.onclick();assert.equal(readback().image.fit,'false');assert.equal(validDocument(readback(),'image'),true);assert.equal(image.style.width,'1080px');assert.equal(image.style.height,'1920px');
 fit.onclick();assert.equal(readback().image.fit,'true');assert.equal(validDocument(readback(),'image'),true);viewer.dispose();
});
test('native Finder driver nonzero exit retains its exact structured failure and rethrows once',async()=>{
 const {driverCommand}=require('./mouse-662-documents-smoke.cjs').fixtures,args=['--file','/owned/Profile/DropFiles-fixture/document.xlsx'],value={ok:false,fixtureOnly:true,error:'Exact owned Finder refusal',diagnostics:{stage:'validate-destination',finder:{bounds:{x:12,y:40,width:501,height:520}}}};
 const stdout=JSON.stringify(value)+'\n',stderr='MOUSE_662_DOCUMENT_DRIVER_STAGE '+JSON.stringify(value.diagnostics)+'\n',failure=Object.assign(Error('Command failed'),{code:1,signal:null,killed:false,stdout,stderr});let calls=0,observed;
 await assert.rejects(driverCommand('/owned/driver',args,{run:async(driver,passed,options)=>{calls++;assert.equal(driver,'/owned/driver');assert.deepEqual(passed,args);assert.deepEqual(options,{timeout:35000,maxBuffer:1024*1024});throw failure;},onFailure:row=>{observed=row;}}),error=>error===failure);
 assert.equal(calls,1);assert.deepEqual(observed.args,args);assert.notEqual(observed.args,args);assert.deepEqual(observed.driverJSON,value);assert.equal(observed.stdout.text,stdout);assert.equal(observed.stderr.text,stderr);assert.equal(observed.code,1);assert.equal(observed.signal,null);assert.equal(observed.killed,false);assert.equal(observed.timeoutReported,null);
});
test('killed Finder driver preserves its last stage without inventing final stdout or masking the first failure',async()=>{
 const {driverCommand}=require('./mouse-662-documents-smoke.cjs').fixtures,stage='MOUSE_662_DOCUMENT_DRIVER_STAGE {"stage":"finder-item"}\n';
 const failure=Object.assign(Error('Command failed'),{code:null,signal:'SIGTERM',killed:true,stdout:'',stderr:stage});let observed,calls=0,clock=0;
 await assert.rejects(driverCommand('/owned/driver',[],{now:()=>clock,run:async()=>{calls++;clock=35020;throw failure;},onFailure:row=>{observed=row;throw Error('Diagnostic sink failure');}}),error=>error===failure);
 assert.equal(calls,1);assert.equal(observed.driverJSON,null);assert.equal(observed.stderr.text,stage);assert.equal(observed.signal,'SIGTERM');assert.equal(observed.killed,true);assert.equal(observed.timeoutMs,35000);assert.equal(observed.elapsedMs,35020);assert.equal(observed.timeoutReported,null,'execFile does not identify the termination cause');
});
test('Finder failure diagnostics are bounded and preserve the final stderr stage without accepting malformed output',async()=>{
 const {driverCommand}=require('./mouse-662-documents-smoke.cjs').fixtures,limit=128*1024,last='MOUSE_662_DOCUMENT_DRIVER_STAGE {"stage":"release-check"}\n';
 const failure=Object.assign(Error('Command failed'),{stdout:'x'.repeat(limit+1),stderr:'y'.repeat(limit+1)+last,code:'ERR_CHILD_PROCESS_STDIO_MAXBUFFER'});let observed;
 await assert.rejects(driverCommand('/owned/driver',[],{run:async()=>{throw failure;},onFailure:row=>{observed=row;}}),error=>error===failure);
 assert.equal(observed.stdout.truncated,true);assert.equal(observed.stderr.truncated,true);assert.equal(Buffer.byteLength(observed.stdout.text),limit);assert.equal(Buffer.byteLength(observed.stderr.text),limit);assert.ok(observed.stderr.text.endsWith(last));assert.equal(observed.driverJSON,null);assert.equal(observed.code,'ERR_CHILD_PROCESS_STDIO_MAXBUFFER');
 const malformed=JSON.stringify({ok:false,fixtureOnly:true,error:'Zero exit must still fail'});let called=0;
 await assert.rejects(driverCommand('/owned/driver',[],{run:async()=>{called++;return{stdout:malformed,stderr:''};},onFailure:row=>{observed=row;}}),{code:'ERR_ASSERTION'});assert.equal(called,1);assert.equal(observed.driverJSON.ok,false);
});
test('document renderer diagnostics retain the failed guest script and console exception without replacing its rejection',async()=>{
 const {createRendererDiagnostics}=require('./mouse-662-documents-smoke.cjs').fixtures,wc=new EventEmitter(),source='__mouse662Drops.length',rejection=Error('Script failed to execute');let calls=0;
 Object.assign(wc,{id:73,executeJavaScript:async script=>{calls++;assert.equal(script,source);try{vm.runInNewContext(script);}catch(error){wc.emit('console-message',{level:'error',message:error.message,lineNumber:1,sourceId:'owned-drop-probe'});throw rejection;}}});
 const phase={stage:'trusted-drop-readback',input:'Mouse625-original.xlsx',surface:'guest'},probe=createRendererDiagnostics({phase:()=>phase});
 await assert.rejects(probe.evaluate(wc,source,'drop-probe-after','guest'),error=>error===rejection);assert.equal(calls,1);
 const record=probe.snapshot();assert.equal(record.failure.surface,'guest');assert.equal(record.failure.webContentsId,73);assert.equal(record.failure.label,'drop-probe-after');assert.deepEqual(record.failure.phase,phase);assert.equal(record.failure.script.text,source);assert.equal(record.failure.script.truncated,false);assert.equal(record.failure.error.message,rejection.message);
 assert.equal(record.console.length,1);assert.match(record.console[0].message.text,/__mouse662Drops is not defined/);assert.equal(record.console[0].level,'error');assert.equal(record.console[0].lineNumber,1);
 probe.dispose();assert.equal(wc.listenerCount('console-message'),0);probe.dispose();
});
test('document renderer diagnostics bound script and console retention while keeping the first failure',async()=>{
 const {createRendererDiagnostics}=require('./mouse-662-documents-smoke.cjs').fixtures,wc=new EventEmitter(),first=Error('first'),second=Error('second');let calls=0;
 Object.assign(wc,{id:2,executeJavaScript:async()=>{calls++;if(calls===1){for(let i=0;i<40;i++)wc.emit('console-message',{level:'error',message:String(i)+':'+ 'x'.repeat(9000),lineNumber:i,sourceId:'fixture'});throw first;}throw second;}});
 const probe=createRendererDiagnostics(),source='x'.repeat(70000);await assert.rejects(probe.evaluate(wc,source,'first-read','shell'),error=>error===first);await assert.rejects(probe.evaluate(wc,'second','second-read','shell'),error=>error===second);
 const record=probe.snapshot();assert.equal(record.failure.label,'first-read');assert.equal(record.failure.error.message,'first');assert.equal(record.last.label,'second-read');assert.equal(record.failure.script.bytes,70000);assert.equal(Buffer.byteLength(record.failure.script.text),65536);assert.equal(record.failure.script.truncated,true);
 assert.equal(record.console.length,32);assert.equal(record.droppedConsole,8);assert.equal(record.console[0].lineNumber,8);assert.ok(record.console.every(row=>row.message.truncated&&Buffer.byteLength(row.message.text)===8192));assert.equal(calls,2);probe.dispose();
});
function pendingNativeClose(){
 const text=fsSync.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8');
 const functions=[text.match(/ const safe=fn=>[^\n]+/)[0],text.match(/ async function showClassic\(id,[^\n]+/)[0],text.match(/ async function rememberClassicPreview\(\)\{[\s\S]*?\n \}/)[0],text.match(/ function returnToGrid\(\)\{[^\n]+/)[0],text.slice(text.indexOf(' async function afterClose(result){'),text.indexOf('\n async function activateDesktopTab'))].join('\n');
 let release,entered,originalResult;const pending=new Promise(resolve=>{release=resolve;}),started=new Promise(resolve=>{entered=resolve;}),records=new Set(['document']),calls=[];
 const model={classicTabId:'document',desktopId:'room',viewRequest:0,focusPane:'',focusAI:false,switching:false,state:{tabs:[{id:'page',lane:'main'},{id:'document',lane:'main'}]}};
 const button={},document={body:{dataset:{viewMode:'classic'}},querySelector:selector=>selector==='close'?button:selector.includes('data-pane=p0')&&model.classicTabId?{getBoundingClientRect:()=>({x:0,y:74,right:1024,bottom:643})}:null,querySelectorAll:()=>model.classicTabId==='document'?[{}]:[]};
 const renderTree=()=>{document.body.dataset.viewMode=model.classicTabId?'classic':'grid';};
 const context=vm.createContext({m:model,MouseTest:{model},tab:id=>model.state.tabs.find(tab=>tab.id===id),document,renderTree,applySide(){},setStatus:message=>assert.fail(message),N:{browser:async(action,{id})=>{
  assert.equal(action,'close');records.delete(id);model.state.tabs=model.state.tabs.filter(tab=>tab.id!==id);
  // The production state event can already reconcile the removed classic tab
  // while the close IPC still awaits persistence and its returnToGrid callback.
  model.classicTabId='';renderTree();entered();await pending;return{};
 }}});
 vm.runInContext(functions+'\nglobalThis.originalClose=()=>safe(()=>removePane("p0"));',context);
 button.onclick=function(event){calls.push({receiver:this,event});originalResult=context.originalClose();return originalResult;};
 const fixture=require('./mouse-662-documents-smoke.cjs').fixtures;
 for(const name of ['observeDocumentClose','readDocumentClose','readClassicSlot'])context[name]=vm.runInContext('('+fixture[name].toString()+')',context);
 return{context,button,model,records,started,release,calls,get originalResult(){return originalResult;},ready:()=>fixture.documentCloseReady(context.readDocumentClose(),{room:'room',tabs:['page']})};
}
test('the original close promise prevents a late returnToGrid from replacing the next Finder guest',async()=>{
 const old=pendingNativeClose(),event={isTrusted:true};const oldWork=old.button.onclick(event);await old.started;assert.equal(old.records.size,0);
 assert.equal(await old.context.showClassic('page'),true);assert.equal(old.model.classicTabId,'page');old.release();await oldWork;
 assert.equal(old.model.classicTabId,'','The original close still returns to the grid after early service deletion');
 assert.throws(()=>old.context.document.querySelector('#stage .pane[data-pane=p0] .page-slot').getBoundingClientRect(),/getBoundingClientRect/);
 const current=pendingNativeClose();current.context.observeDocumentClose('close');const work=current.button.onclick(event);assert.equal(work,current.originalResult);await current.started;
 assert.equal(current.records.size,0);assert.equal(current.model.classicTabId,'');assert.equal(current.context.document.body.dataset.viewMode,'grid');assert.equal(current.ready(),false,'Even restored model/DOM cannot bypass the pending original handler');assert.equal(current.context.readClassicSlot(),null);
 current.release();await work;assert.equal(current.ready(),true);assert.equal(current.calls.length,1);assert.equal(current.calls[0].receiver,current.button);assert.equal(current.calls[0].event,event);
 assert.equal(await current.context.showClassic('page'),true);await Promise.resolve();assert.equal(current.model.classicTabId,'page');assert.deepEqual(JSON.parse(JSON.stringify(current.context.readClassicSlot())),{x:0,y:74,width:1024,height:569});
 // isTrusted above is explicitly a unit-fixture value. Installed acceptance
 // still obtains the event from the existing CGEvent click and native ledger.
});
for(const platform of ['darwin','win32']) test('Desktop drop reuses PDF/Word/Excel readers, commits one batch and preserves original files'+' · '+platform,async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-file-drop-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));const fixture=await require('./mouse-document-fixtures.cjs').createFixtures(directory);let changed=0;
 const service=new DocumentService({platform,readOnly:true,dialog:{showOpenDialog:()=>assert.fail('Drop cannot prompt for another file')},emit:()=>changed++});t.after(()=>service.dispose());
 const selected=['pdf','docx','xlsx'].map(kind=>fixture.paths[kind]),opened=await service.openDropped(selected,()=>{});assert.deepEqual(opened.map(info=>info.kind),['pdf','docx','xlsx']);assert.equal(changed,1);assert.equal(JSON.stringify(opened).includes(directory),false);
 for(const info of opened){const data=service.read(info.id);assert.equal(data.readOnly,true);assert.equal(data.kind,info.kind);if(info.kind==='pdf')assert.deepEqual(Buffer.from(data.bytes),fixture.bytes.pdf);else assert.equal(data.parts!==undefined,true);}
 for(const kind of ['pdf','docx','xlsx'])assert.deepEqual(await fs.readFile(fixture.paths[kind]),fixture.bytes[kind]);
 await assert.rejects(service.handle('open-path',{path:selected[0]}),/Неизвестное/);
 const bad=path.join(directory,'broken.pdf');await fs.writeFile(bad,'bad');await assert.rejects(service.openDropped([fixture.paths.private,bad],()=>{}));assert.equal(service.records.size,3,'A failed batch must not leave partly created document windows');
});
for(const platform of ['darwin','win32']) test('queued drop capabilities are cancelled by a privacy switch before any file is read'+' · '+platform,async()=>{
 const service=new DocumentService({platform,dialog:{}});let release;service.queue=new Promise(resolve=>{release=resolve;});const pending=service.openDropped(['/does/not/exist.txt'],()=>{});service.clear();release();await assert.rejects(pending,{code:'MOUSE_DOCUMENT_STALE'});assert.equal(service.records.size,0);service.dispose();
 await assert.rejects(new DocumentService({platform:'linux',dialog:{}}).openDropped(['/file.txt'],()=>{}),/Некорректные/);
});

function documentsForegroundFixture(source,{automatic=false,rendererError=null}={}){
 const exported=require('./mouse-665-documents-smoke.cjs').fixtures,state={time:0,windowVisible:true,windowFocused:false,minimized:false,visibility:'hidden',hasFocus:false,loseFocusDuringRead:false},events=[],timers=[],report={},phase={stage:'show-guest'},bounds={x:0,y:74,width:509,height:569},bank={active:'desk-1'};
 const contents={id:2,focus(){events.push('shell-focus');},isFocused:()=>state.hasFocus,getBackgroundThrottling:()=>true},shellView={getVisible:()=>true},view={getVisible:()=>true,getBounds:()=>({...bounds})},guest={id:'guest',visible:true,view};
 const win={webContents:contents,mouseShellView:shellView,contentView:{children:[shellView,view]},isVisible:()=>state.windowVisible,isMinimized:()=>state.minimized,isFocused:()=>state.windowFocused,
  restore(){events.push('restore');state.minimized=false;},show(){events.push('show');},focus(){events.push('window-focus');}};
 const js=async(script,label)=>{
  if(label==='documents-foreground'){
   if(rendererError)throw rendererError;
   if(state.loseFocusDuringRead){state.windowFocused=false;state.loseFocusDuringRead=false;}
   return vm.runInNewContext(script,{document:{visibilityState:state.visibility,hasFocus:()=>state.hasFocus,documentElement:{dataset:{mouseReady:'true'}}},MouseDesktopSlide:{last:state.slide}});
  }
  if(script.startsWith('MouseTest.switchDesktop(')){events.push('switch');bank.active='desk-3';return true;}
  if(script.startsWith('MouseTest.showClassic(')){events.push('classic');return true;}
  if(script.includes('function readClassicSlot'))return{...bounds};
  throw Error('Unexpected actual document script: '+script);
 };
 const context=vm.createContext({...exported,app:{focus:options=>{assert.deepEqual(JSON.parse(JSON.stringify(options)),{steal:true});events.push('activate');}},win,js,report,phase,Date:{now:()=>state.time},
  setTimeout(fn,ms){assert.equal(ms,40);if(automatic){state.time+=ms;queueMicrotask(fn);}else timers.push({fn,ms});return timers.length;},
  mark(stage,details={}){Object.assign(phase,details,{stage});},desktopService:{bank},room:'desk-3',config:{pageId:'guest',url:'http://127.0.0.1/owned-profile'},browser:{panels:[{id:'guest'}]},guest,
  guestJS:async(script)=>script.includes('innerWidth')?{width:509,height:569,url:'http://127.0.0.1/owned-profile',ready:'complete'}:true});
 const start=source.indexOf(' const until=async('),end=source.indexOf('\n const command=',start),show=source.indexOf('async function showGuest(){'),drag=source.indexOf('async function drag(',show);
 assert.ok(start>=0&&end>start&&show>=0&&drag>show);
 vm.runInContext(source.slice(start,end)+'\n'+source.slice(show,drag)+'\nglobalThis.run=showGuest;',context);
 const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve();};
 return{state,events,report,win,run:()=>context.run(),flush,async tick(){assert.ok(timers.length,'The actual existing until must be waiting');const {fn,ms}=timers.shift();state.time+=ms;fn();await flush();}};
}
test('Mac65 document restore waits for actual foreground and visible shell before its original room switch',async()=>{
 const source=fsSync.readFileSync(path.join(__dirname,'mouse-665-documents-smoke.cjs'),'utf8'),f=documentsForegroundFixture(source),pending=f.run();
 await f.flush();assert.equal(f.events.includes('switch'),false,'A focus request alone must not start the actual room switch');assert.equal(f.events.includes('shell-focus'),false);
 f.state.windowFocused=true;await f.tick();assert.equal(f.events.filter(x=>x==='shell-focus').length,1);assert.equal(f.events.includes('switch'),false,'A foreground native window does not replace actual renderer visibility');
 f.state.visibility='visible';await f.tick();await pending;
 assert.equal(f.events.filter(x=>x==='activate').length,1);assert.equal(f.events.filter(x=>x==='window-focus').length,1);assert.equal(f.events.filter(x=>x==='shell-focus').length,1);assert.equal(f.events.filter(x=>x==='switch').length,1);
 const proof=f.report.foreground[0];assert.equal(proof.ready,true);assert.equal(proof.before.native.windowFocused,false);assert.equal(proof.first.shell.visibility,'hidden');assert.equal(proof.last.native.windowFocused,true);assert.equal(proof.last.shell.visibility,'visible');assert.equal(proof.last.shell.hasFocus,false,'Keyboard focus is diagnostic, not a replacement for actual visible foreground');assert.equal(proof.last.native.shellBackgroundThrottling,true,'The fixture does not alter the production throttle policy');
});
test('Mac65 foreground proof rechecks native focus after the awaited renderer observation',async()=>{
 const source=fsSync.readFileSync(path.join(__dirname,'mouse-665-documents-smoke.cjs'),'utf8'),f=documentsForegroundFixture(source);f.state.windowFocused=true;f.state.visibility='visible';f.state.loseFocusDuringRead=true;
 const pending=f.run();await f.flush();assert.equal(f.events.includes('switch'),false);assert.equal(f.report.foreground[0].last.beforeShell.windowFocused,true);assert.equal(f.report.foreground[0].last.native.windowFocused,false);assert.equal(f.report.foreground[0].ready,false);
 f.state.windowFocused=true;await f.tick();await pending;assert.equal(f.events.filter(x=>x==='shell-focus').length,1);assert.equal(f.events.filter(x=>x==='switch').length,1);
});
test('Mac65 document foreground uses the existing deadline and refuses a window that never becomes focused',async()=>{
 const source=fsSync.readFileSync(path.join(__dirname,'mouse-665-documents-smoke.cjs'),'utf8'),f=documentsForegroundFixture(source,{automatic:true});f.state.visibility='visible';
 await assert.rejects(f.run(),/Mac62 documents timeout: foreground Mouse shell after Finder/);
 assert.equal(f.state.time,18000);assert.equal(f.events.includes('switch'),false);assert.equal(f.events.includes('shell-focus'),false);assert.equal(f.events.filter(x=>x==='activate').length,1);
 const proof=f.report.foreground[0];assert.equal(proof.ready,false);assert.equal(proof.last.native.windowFocused,false);assert.match(proof.error.message,/foreground Mouse shell after Finder/);
});
test('Mac65 document foreground propagates the original renderer rejection and records measured slide state',async()=>{
 const source=fsSync.readFileSync(path.join(__dirname,'mouse-665-documents-smoke.cjs'),'utf8'),error=Error('Original foreground renderer rejection'),f=documentsForegroundFixture(source,{rendererError:error});f.state.windowFocused=true;f.state.visibility='visible';
 await assert.rejects(f.run(),actual=>actual===error);assert.equal(f.events.includes('switch'),false);assert.equal(f.events.filter(x=>x==='activate').length,1);assert.equal(f.report.foreground[0].error.message,error.message);
 const {readDocumentsForeground}=require('./mouse-665-documents-smoke.cjs').fixtures,slide={strategy:'live',phase:'failed',presented:false,totalDurationMs:1658,error:'original two-frame refusal',unrelated:'excluded'};
 const value=vm.runInNewContext('('+readDocumentsForeground.toString()+')()',{document:{visibilityState:'hidden',hasFocus:()=>false,documentElement:{dataset:{mouseReady:'true'}}},MouseDesktopSlide:{last:slide}});
 assert.deepEqual(JSON.parse(JSON.stringify(value)),{visibility:'hidden',hasFocus:false,ready:'true',slide:{strategy:'live',phase:'failed',presented:false,totalDurationMs:1658,error:'original two-frame refusal'}});
});
