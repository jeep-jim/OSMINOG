'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),fsSync=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm'),crypto=require('node:crypto');
const CRX=require('./mouse-extension-crx.cjs'),{packageZip}=require('./mouse-document-fixtures.cjs');
const {EventEmitter}=require('node:events'),{Readable}=require('node:stream');
const {inspectStoreManifest}=require('./mouse-web-store-manager.cjs');
const iconPNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jCSsAAAAASUVORK5CYII=','base64');
for(const platform of ['darwin','win32']) test('Desktop Store icons try verified action resources and valid fallback sizes without accepting outside paths'+' · '+platform,()=>{
 const manifest={manifest_version:3,name:'Owned icon fixture',version:'1',icons:{32:'missing.png',48:'safe.png'},action:{default_icon:{32:'../outside.png',48:'action.png'}}},files=new Map([['safe.png',iconPNG],['action.png',Buffer.from('not PNG')],['../outside.png',iconPNG]]);
 assert.equal(inspectStoreManifest(manifest,files,{platform}).icon,'data:image/png;base64,'+iconPNG.toString('base64'));
 assert.equal(inspectStoreManifest(manifest,files,{platform:'linux'}).icon,undefined,'Unsupported desktop icon selection remains unchanged');
 files.set('action.png',Buffer.concat([iconPNG,Buffer.alloc(25000)]));assert.equal(inspectStoreManifest(manifest,files,{platform}).icon,'data:image/png;base64,'+files.get('action.png').toString('base64'));
 for(const bad of ['https://example.com/icon.png','file:///private/icon.png','/icon.png','a/../icon.png','a\\icon.png']){
  assert.equal(inspectStoreManifest({...manifest,icons:{},action:{default_icon:bad}},new Map([[bad,iconPNG]]),{platform}).icon,undefined);
 }
 const oversized=Buffer.concat([iconPNG,Buffer.alloc(128*1024)]);assert.equal(inspectStoreManifest({...manifest,icons:{32:'huge.png'},action:{}},new Map([['huge.png',oversized]]),{platform}).icon,undefined);
});
// Only this unit harness admits a private developer signature. Production has
// no injected verifier, no publisher bypass, and the native acceptance downloads
// a real Google-signed CRX. These tests cover manager transactions, not CWS trust.
function privatePackage(extraFiles={}){
 const varint=value=>{const out=[];do{let b=value&127;value=Math.floor(value/128);if(value)b|=128;out.push(b);}while(value);return Buffer.from(out);},field=(n,b)=>Buffer.concat([varint(n*8+2),varint(b.length),b]);
 const {publicKey,privateKey}=crypto.generateKeyPairSync('ec',{namedCurve:'prime256v1'}),pub=publicKey.export({type:'spki',format:'der'}),hash=crypto.createHash('sha256').update(pub).digest(),id=hash.subarray(0,16).toString('hex').replace(/[\da-f]/g,c=>String.fromCharCode(97+parseInt(c,16))),header=field(1,hash.subarray(0,16)),size=Buffer.alloc(4);size.writeUInt32LE(header.length);
 const archive=packageZip({'manifest.json':JSON.stringify({manifest_version:3,name:'Owned manager unit fixture',version:'1.2.3',permissions:['storage'],host_permissions:['https://owned.example/*'],action:{default_popup:'popup.html'},background:{service_worker:'background.js'}}),'popup.html':'<title>Owned fixture</title>','background.js':'void 0;',...extraFiles}),signature=crypto.sign('SHA256',Buffer.concat([Buffer.from('CRX3 SignedData\0'),size,header,archive]),privateKey),protobuf=Buffer.concat([field(3,Buffer.concat([field(1,pub),field(2,signature)])),field(10000,header)]),prefix=Buffer.alloc(12);prefix.write('Cr24');prefix.writeUInt32LE(3,4);prefix.writeUInt32LE(protobuf.length,8);return{id,bytes:Buffer.concat([prefix,protobuf,archive])};
}
async function fixture(t,{files={},cleanupMetadata=false,platform=process.platform}={}){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'mouse638-manager-'));t.after(()=>fs.rm(root,{recursive:true,force:true}));const unit=privatePackage(files),module={exports:{}},calls=[],loaded=new Map();let available=true,response=1,valid=true,onConfirm=()=>{},onRegistryWrite=()=>{},onChanged=()=>{},loadId=unit.id;
 const shim={...CRX,verifyCrx:(bytes,id)=>CRX.verifyCrx(bytes,id,{requirePublisher:false}),downloadCrx:async({fetch,id,chromeVersion,signal})=>{calls.push(['download']);const response=await fetch(CRX.downloadURL(id,chromeVersion),{redirect:'manual',credentials:'omit',cache:'no-store',signal}),parts=[];assert.equal(response.status,200);for await(const part of response.body)parts.push(Buffer.from(part));const bytes=Buffer.concat(parts);assert.deepEqual(bytes,unit.bytes);const result=CRX.verifyCrx(bytes,unit.id,{requirePublisher:false});return{...result,bytes,evidence:{...result.evidence,requestedURL:'https://clients2.google.com/owned-unit-only',downloadURL:'https://clients2.googleusercontent.com/owned-unit-only',downloadedAt:new Date().toISOString()}};}};
 const storeFS={...fs,rename:async(...args)=>{const result=await fs.rename(...args);if(args[1]===path.join(root,'web-store','registry.json'))await onRegistryWrite();return result;}};
 vm.runInNewContext('(function(require,module,exports){'+fsSync.readFileSync(path.join(__dirname,'mouse-web-store-manager.cjs'),'utf8')+'\n})',{Buffer,Map,Set,Promise,structuredClone,process,Date})(name=>name==='./mouse-extension-crx.cjs'?shim:name==='node:fs/promises'?storeFS:require(name),module,module.exports);
 const session={fetch:async()=>assert.fail('Manager must use the manual Chromium transport'),extensions:{loadExtension:async(folder,options)=>{calls.push(['load',folder,options]);if(cleanupMetadata)await fs.rm(path.join(folder,'_metadata'),{recursive:true,force:true});const ext={id:loadId,path:folder,manifest:JSON.parse(await fs.readFile(path.join(folder,'manifest.json'),'utf8'))};loaded.set(loadId,ext);return ext;},getExtension:id=>loaded.get(id),removeExtension:id=>{calls.push(['unload',id]);loaded.delete(id);}}},dialog={showMessageBox:async(_win,options)=>{calls.push(['consent',options]);await onConfirm();return{response};}};
 const requests=[],request=options=>{requests.push(options);const req=new EventEmitter();req.abort=()=>req.emit('abort');req.end=()=>queueMicrotask(()=>{const body=Readable.from([unit.bytes]);Object.assign(body,{statusCode:200,headers:{'content-length':String(unit.bytes.length)}});req.emit('response',body);});return req;};
 const create=()=>module.exports.createStoreManager({session,dialog,storage:root,isAvailable:()=>available,onChanged:()=>onChanged(),chromeVersion:'152.0.0.0',request,platform});
 return{root,id:unit.id,bytes:unit.bytes,calls,loaded,create,requests,session,guard:()=>valid,set available(v){available=v;},set response(v){response=v;},set valid(v){valid=v;},set onConfirm(v){onConfirm=v;},set onRegistryWrite(v){onRegistryWrite=v;},set onChanged(v){onChanged=v;},set loadId(v){loadId=v;}};
}
for(const platform of ['darwin','win32']) test('Desktop options action opens only the declared verified options resource and preserves popup defaults'+' · '+platform,async t=>{
 const manifest={manifest_version:3,name:'Owned settings fixture',version:'1.0',action:{default_popup:'popup.html',default_icon:'icon.png'},options_ui:{page:'settings/options.html'}};
 const f=await fixture(t,{platform,files:{'manifest.json':JSON.stringify(manifest),'settings/options.html':'<title>Owned extension settings</title>','icon.png':iconPNG}}),manager=f.create();
 const [entry]=await manager.installStore(f.id);assert.equal(entry.optionsPage,true);assert.equal(entry.icon,'data:image/png;base64,'+iconPNG.toString('base64'));
 assert.equal((await manager.openPage(f.id,value=>value)).url,'chrome-extension://'+f.id+'/popup.html');
 assert.equal((await manager.openPage(f.id,value=>value,{kind:'options'})).url,'chrome-extension://'+f.id+'/settings/options.html');
 await manager.setEnabled(f.id,false);await assert.rejects(manager.openPage(f.id,value=>value,{kind:'options'}),/включите/);
 const [restored]=await f.create().restore();assert.equal(restored.optionsPage,true);assert.equal(restored.icon,entry.icon);assert.equal(restored.enabled,false);
 await manager.setEnabled(f.id,true);await fs.writeFile(path.join(f.loaded.get(f.id).path,'settings/options.html'),'tampered');await assert.rejects(manager.openPage(f.id,value=>value,{kind:'options'}),/изменились/);
});
test('store install shows the signed manifest, uses the verified ID and restores pin/disable state',async t=>{
 const f=await fixture(t),manager=f.create();assert.equal((await manager.restore()).length,0);const rows=await manager.installStore(f.id),row=rows[0];assert.equal(row.id,f.id);assert.equal(row.name,'Owned manager unit fixture');assert.equal(row.source,'chrome-web-store');assert.equal(row.enabled,true);
 assert.deepEqual(f.calls.map(c=>c[0]),['download','consent','load']);assert.match(f.calls[1][1].message,/Owned manager unit fixture 1.2.3/);assert.match(f.calls[1][1].detail,/https:\/\/owned.example\/\*/);assert.deepEqual(JSON.parse(JSON.stringify(f.calls[2][2])),{allowFileAccess:false});assert.equal(manager.storeEvidence(f.id).installedFilesVerified,3);
 assert.equal(f.requests.length,1);assert.equal(f.requests[0].session,f.session);assert.equal(f.requests[0].redirect,'manual');assert.equal(f.requests[0].credentials,'omit');assert.equal(f.requests[0].useSessionCookies,false);
 await manager.setPinned(f.id,true);await manager.setEnabled(f.id,false);const restored=f.create(),saved=(await restored.restore())[0];assert.equal(saved.pinned,true);assert.equal(saved.enabled,false);assert.equal(saved.error,undefined);assert.equal(f.calls.filter(c=>c[0]==='load').length,1);
 await restored.setEnabled(f.id,true);assert.equal(restored.chromiumId(f.id),f.id);const page=await restored.openPage(f.id,value=>value);assert.equal(page.url,'chrome-extension://'+f.id+'/popup.html');const directory=f.loaded.get(f.id).path;
 await restored.remove(f.id);assert.equal(restored.state().length,0);assert.ok((await fs.stat(path.join(directory,'manifest.json'))).isFile(),'User-owned package bytes survive removing the active registry entry');
});
test('cancel, page navigation and privacy transition after consent never execute an extension',async t=>{
 const f=await fixture(t),manager=f.create();f.response=0;await assert.rejects(manager.installStore(f.id),/отменена/);f.response=1;f.onConfirm=()=>{f.valid=false;};await assert.rejects(manager.installStore(f.id,{valid:f.guard}),/Страница установки/);
 f.valid=true;f.onConfirm=()=>{f.available=false;};await assert.rejects(manager.installStore(f.id),/обычном режиме/);assert.equal(f.calls.filter(c=>c[0]==='load').length,0);assert.equal(manager.state().length,0);
});
test('Chromium ID mismatch removes the rejected extension and leaves no active registry',async t=>{
 const f=await fixture(t),manager=f.create();f.loadId='b'.repeat(32);await assert.rejects(manager.installStore(f.id),/ID загруженного/);assert.equal(f.loaded.size,0);assert.equal(manager.state().length,0);assert.deepEqual(await fs.readdir(path.join(f.root,'web-store','packages')),[]);
});
test('restoration re-verifies signed bytes and every unpacked byte before loading',async t=>{
 const f=await fixture(t),manager=f.create();await manager.installStore(f.id);const registry=path.join(f.root,'web-store','registry.json'),saved=await fs.readFile(registry,'utf8'),folder=f.loaded.get(f.id).path,original=await fs.readFile(path.join(folder,'background.js'));
 await fs.writeFile(path.join(folder,'background.js'),'changed');const after=f.calls.filter(c=>c[0]==='load').length,failed=(await f.create().restore())[0];assert.equal(failed.enabled,false);assert.equal(failed.error,'load_failed');assert.equal(f.calls.filter(c=>c[0]==='load').length,after);assert.equal(await fs.readFile(registry,'utf8'),saved);
 await fs.writeFile(path.join(folder,'background.js'),original);await fs.writeFile(path.join(folder,'unexpected.js'),'untrusted extra file');assert.equal((await f.create().restore())[0].error,'load_failed');await fs.unlink(path.join(folder,'unexpected.js'));
 const crx=path.join(path.dirname(folder),'extension.crx'),bytes=await fs.readFile(crx);bytes[bytes.length-30]^=1;await fs.writeFile(crx,bytes);assert.equal((await f.create().restore())[0].error,'load_failed');assert.equal(f.calls.filter(c=>c[0]==='load').length,after);
});

test('Electron metadata deletion during load keeps disable/enable and restart integrity stable',async t=>{
 const metadata=JSON.stringify({unitOnly:'signed Store metadata'}),f=await fixture(t,{files:{'_metadata/verified_contents.json':metadata},cleanupMetadata:true}),manager=f.create();
 await manager.installStore(f.id);await manager.setPinned(f.id,true);const folder=f.loaded.get(f.id).path,original=path.join(path.dirname(folder),'extension.crx');
 await assert.rejects(fs.stat(path.join(folder,'_metadata')),{code:'ENOENT'});assert.deepEqual(await fs.readFile(original),f.bytes);
 await manager.setEnabled(f.id,false);await manager.setEnabled(f.id,true);assert.equal(manager.state()[0].enabled,true);
 const restored=f.create(),[row]=await restored.restore();assert.equal(row.enabled,true);assert.equal(row.pinned,true);assert.equal(row.error,undefined);
 assert.equal(restored.storeEvidence(f.id).installedFilesVerified,3);assert.deepEqual(await fs.readFile(original),f.bytes);
 const archive=CRX.archiveFiles(CRX.verifyCrx(f.bytes,f.id,{requirePublisher:false}).archive);assert.equal(archive.size,4);assert.equal(archive.get('_metadata/verified_contents.json').toString(),metadata);
});

test('metadata normalization never permits missing code/resources or injected runtime metadata',async t=>{
 for(const defect of ['background.js','popup.html','unexpected-metadata']){
  const f=await fixture(t,{files:{'_metadata/verified_contents.json':'{"unitOnly":true}'},cleanupMetadata:true}),manager=f.create();await manager.installStore(f.id);const folder=f.loaded.get(f.id).path;await manager.setEnabled(f.id,false);
  if(defect==='unexpected-metadata'){await fs.mkdir(path.join(folder,'_metadata'));await fs.writeFile(path.join(folder,'_metadata','verified_contents.json'),'{"injected":true}');}
  else await fs.unlink(path.join(folder,defect));
  const count=f.calls.filter(c=>c[0]==='load').length;await assert.rejects(manager.setEnabled(f.id,true),/файлы расширения|Файлы расширения/);
  const [failed]=await f.create().restore();assert.equal(failed.enabled,false);assert.equal(failed.error,'load_failed');assert.equal(f.calls.filter(c=>c[0]==='load').length,count);
 }
});
test('failed atomic registry commit unloads the new extension instead of reporting an installed success',async t=>{
 const f=await fixture(t),manager=f.create();await manager.restore();await fs.mkdir(path.join(f.root,'web-store','registry.json'));await assert.rejects(manager.installStore(f.id));assert.equal(manager.state().length,0);assert.equal(f.loaded.size,0);assert.deepEqual(await fs.readdir(path.join(f.root,'web-store','packages')),[]);
});

test('navigation, privacy or abort during the real registry rename rolls back disk, loaded state and package before completion',async t=>{
 for(const reason of ['navigation','privacy','abort']){
  const f=await fixture(t),manager=f.create(),controller=new AbortController();await manager.restore();let commits=0;const persisted=[];
  f.onRegistryWrite=async()=>{persisted.push(JSON.parse(await fs.readFile(path.join(f.root,'web-store','registry.json'),'utf8')).length);if(reason==='navigation')f.valid=false;else if(reason==='privacy')f.available=false;else controller.abort();};
  await assert.rejects(manager.installStore(f.id,{valid:f.guard,signal:controller.signal,onCommit:()=>{commits++;}}),reason==='privacy'?/обычном режиме/:/Страница установки/);
  assert.equal(commits,0);assert.deepEqual(persisted,[1,0]);assert.equal(f.loaded.size,0);assert.equal(manager.chromiumId(f.id),null);assert.deepEqual(JSON.parse(await fs.readFile(path.join(f.root,'web-store','registry.json'),'utf8')),[]);assert.deepEqual(await fs.readdir(path.join(f.root,'web-store','packages')),[]);
  f.available=true;f.valid=true;assert.equal(manager.state().length,0);assert.equal((await f.create().restore()).length,0);
 }
});

test('a rejected final commit restores the previous disabled pinned registry and keeps its original package',async t=>{
 const f=await fixture(t),manager=f.create();await manager.installStore(f.id);await manager.setPinned(f.id,true);await manager.setEnabled(f.id,false);
 const registry=path.join(f.root,'web-store','registry.json'),before=await fs.readFile(registry,'utf8'),packages=await fs.readdir(path.join(f.root,'web-store','packages'));let commitCalls=0;
 await assert.rejects(manager.installStore(f.id,{onCommit:()=>{commitCalls++;assert.equal(f.loaded.size,1);throw Error('Owned final context changed');}}),/Owned final context changed/);
 assert.equal(commitCalls,1);assert.equal(await fs.readFile(registry,'utf8'),before);assert.deepEqual(await fs.readdir(path.join(f.root,'web-store','packages')),packages);assert.equal(f.loaded.size,0);assert.equal(manager.state()[0].enabled,false);assert.equal(manager.state()[0].pinned,true);
});

test('Store completion observes the actual loaded ID and persisted registry before later owner changes, including already loaded entries',async t=>{
 const f=await fixture(t),manager=f.create();await manager.restore();const order=[];
 f.onChanged=()=>{order.push('changed');f.valid=false;};
 await manager.installStore(f.id,{valid:f.guard,onCommit:()=>{order.push('commit');assert.equal(f.guard(),true);assert.equal(manager.chromiumId(f.id),f.id);assert.equal(JSON.parse(fsSync.readFileSync(path.join(f.root,'web-store','registry.json'),'utf8'))[0].id,f.id);}});
 assert.deepEqual(order,['commit','changed']);assert.equal(f.loaded.size,1);assert.equal(manager.state()[0].enabled,true);f.valid=true;
 let alreadyLoaded=0;await manager.installStore(f.id,{valid:f.guard,onCommit:()=>{alreadyLoaded++;assert.equal(manager.chromiumId(f.id),f.id);}});assert.equal(alreadyLoaded,1);assert.equal(f.calls.filter(call=>call[0]==='download').length,1);
});
