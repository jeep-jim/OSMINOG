'use strict';
// Portable product tests. These exercise the real selector and exit controller;
// they do not stand in for installed Electron, macOS cookies or Keychain proof.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),syncFS=require('node:fs'),os=require('node:os'),path=require('node:path'),{EventEmitter}=require('node:events');
const {randomBytes,createCipheriv,createDecipheriv}=require('node:crypto');
const {MouseProfileContext}=require('./mouse-profile-context.cjs');
const {MouseWorkspaceRestore,createWorkspaceRestoreTransition}=require('./mouse-665-workspace-restore.cjs');
const {install}=require('./mouse-lifecycle.cjs');
const read=async filename=>JSON.parse(await fs.readFile(filename,'utf8'));
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{resolve,reject,promise};};
async function temporary(t){const base=await fs.mkdtemp(path.join(os.tmpdir(),'mouse65-restore-'));t.after(()=>fs.rm(base,{recursive:true,force:true}));return base;}
async function writeData(directory,label){for(const [name,value]of Object.entries({'workspace.json':JSON.stringify({rooms:[label+'-one',label+'-two']}),'Cookies':label+'-synthetic-cookie-bytes','mouse-credentials.enc':label+'-synthetic-vault-bytes'}))await fs.writeFile(path.join(directory,name),value);}
async function data(directory){const output={};for(const name of ['workspace.json','Cookies','mouse-credentials.enc']){const filename=path.join(directory,name),stat=await fs.stat(filename,{bigint:true});output[name]={bytes:(await fs.readFile(filename)).toString('hex'),ino:String(stat.ino),mtimeNs:String(stat.mtimeNs)};}return output;}
async function chain(t,{firstGuest=false}={}){
 const base=await temporary(t);let original=new MouseProfileContext(base);
 if(firstGuest){await original.select(null,{freshGuest:true});original=new MouseProfileContext(base);}
 await writeData(original.directory,'A-original');await original.activate(11);const a=original.directory;
 await original.select(null,{freshGuest:true});const bob=new MouseProfileContext(base);await writeData(bob.directory,'B');await bob.activate(22);const b=bob.directory;
 await bob.select(null,{freshGuest:true});const current=new MouseProfileContext(base);await writeData(current.directory,'A-current');const directory=current.directory;await current.activate(11);
 return{base,a,b,directory,current,before:{a:await data(a),b:await data(b),current:await data(directory)}};
}
function client(id=11){return{epoch:0,logoutSerial:0,busy:false,loggingOut:null,recoveryPending:false,localIdentity:()=>({accountId:id}),snapshot:()=>{throw Error('History must not request a network session');}};}
function service(context,options={}){
 const confirmations=[],account=options.account||client(),actions=[];
 const instance=new MouseWorkspaceRestore({context,account,confirm:async value=>{confirmations.push(value);return{response:0};},transition:async commit=>{actions.push('transition');await commit();return{switching:true};},...options});
 return{instance,account,confirmations,actions};
}
function lifecycle(options={}){
 const events=[],win=new EventEmitter(),app=new EventEmitter();let locked=false;
 Object.assign(win,{isDestroyed:()=>false,isFullScreen:()=>false,isSimpleFullScreen:()=>false,show:()=>events.push('show'),focus:()=>events.push('focus')});
 app.quit=()=>{const event={prevented:false,preventDefault(){this.prevented=true;}};app.emit('before-quit',event);if(!event.prevented)events.push('quit');};
 const controller=install({app,win,prepare:async()=>{events.push('documents');await options.prepare?.();},flush:async()=>{events.push('flush');await options.flush?.();},canShowOnError:()=>!locked,onError:error=>events.push('failed:'+error.message)});
 const transition=createWorkspaceRestoreTransition({exitController:controller,canSwitch:()=>!locked,lock:()=>{locked=true;events.push('lock');},stop:async()=>{events.push('sync-stop');await options.stop?.();},relaunch:()=>{events.push('relaunch');return options.relaunch?.();},resume:async()=>{locked=false;events.push('resume');}});
 return{events,controller,transition,locked:()=>locked};
}

test('A logout B logout A keeps the new current directory; read-only history exposes only old A',async t=>{
 const f=await chain(t),marker=await fs.readFile(f.current.marker),entries=await fs.readdir(f.base,{recursive:true});
 assert.equal(f.current.directory,f.directory);assert.equal(new MouseProfileContext(f.base).directory,f.directory);
 const rows=f.current.history(11);assert.equal(rows.length,1);assert.equal(rows[0].storage,'base');assert.equal(rows[0].accountId,11);assert.ok(Number.isSafeInteger(rows[0].savedAt));
 assert.throws(()=>f.current.history(22),{code:'ACCOUNT_PROFILE_CHANGED'});
 assert.deepEqual(await fs.readFile(f.current.marker),marker);assert.deepEqual(await fs.readdir(f.base,{recursive:true}),entries);
 assert.deepEqual(await data(f.a),f.before.a);assert.deepEqual(await data(f.b),f.before.b);assert.deepEqual(await data(f.directory),f.before.current);
});

test('explicit history selection is durable without rebinding live objects or deleting a newer binding',async t=>{
 const f=await chain(t),choice=f.current.history(11)[0],before=await read(f.current.marker);
 await f.current.selectHistory(choice);assert.equal(f.current.directory,f.directory);assert.equal(f.current.directoryFor(11),f.directory);
 const selected=await read(f.current.marker);assert.equal(selected.v,5);assert.equal(selected.selectedStorage,'base');assert.deepEqual(selected.bindings,before.bindings);assert.notEqual(selected.bindings.findLast(row=>row.accountId===11).storage,'base');
 const restored=new MouseProfileContext(f.base);assert.equal(restored.active,11);assert.equal(restored.directory,f.a);assert.equal(restored.directoryFor(11),f.a);
 const newer=restored.history(11);assert.equal(newer.length,1);assert.equal(newer[0].storage,path.relative(f.base,f.directory).split(path.sep).join('/'));await restored.selectHistory(newer[0]);assert.equal(new MouseProfileContext(f.base).directory,f.directory);
 assert.deepEqual(await data(f.a),f.before.a);assert.deepEqual(await data(f.b),f.before.b);assert.deepEqual(await data(f.directory),f.before.current);
});

test('ordinary reauthentication of restored A preserves its exact selected historical binding',async t=>{
 const f=await chain(t);await f.current.selectHistory(f.current.history(11)[0]);const restored=new MouseProfileContext(f.base),marker=await fs.readFile(restored.marker);
 assert.deepEqual(await restored.activate(11),{accountId:11,directory:f.a,adopted:false});assert.deepEqual(await fs.readFile(restored.marker),marker);await restored.select(11);assert.deepEqual(await fs.readFile(restored.marker),marker);assert.equal(new MouseProfileContext(f.base).directory,f.a);
 await restored.select(null,{freshGuest:true});const guest=new MouseProfileContext(f.base);assert.equal(guest.active,null);assert.notEqual(guest.directory,f.a);assert.notEqual(guest.directory,f.b);assert.notEqual(guest.directory,f.directory);assert.deepEqual(await fs.readdir(guest.directory),[]);
 assert.deepEqual(await data(f.b),f.before.b);
});

test('v1-v4 inputs keep their exact directory on read and retain it in history after a new login',async t=>{
 for(const version of [1,2,3,4]){
  const base=await temporary(t),seed=new MouseProfileContext(base),original=seed.directoryFor(11);await writeData(original,'legacy-v'+version);
  const value={v:version,accountId:11,...(version>=2?{guestIsolated:true}:{}),...(version>=3?{guestGeneration:null}:{}),...(version>=4?{bindings:[]}:{} )};await fs.writeFile(seed.marker,JSON.stringify(value));
  const old=new MouseProfileContext(base);assert.equal(old.directory,original);assert.deepEqual(await read(seed.marker),value);assert.deepEqual(old.history(11),[]);assert.deepEqual(await read(seed.marker),value,'history does not migrate a selector');
  await old.select(null,{freshGuest:true});const guest=new MouseProfileContext(base),directory=guest.directory;await guest.activate(11);assert.equal(guest.directory,directory);const rows=guest.history(11);assert.equal(rows.length,1);assert.equal(rows[0].storage,'mouse-accounts/11');await guest.selectHistory(rows[0]);assert.equal(new MouseProfileContext(base).directory,original);
 }
});

test('v4 adoption discovers only the existing same-owner legacy directory without creating any path',async t=>{
 const base=await temporary(t),seed=new MouseProfileContext(base),legacy=seed.directoryFor(11);await writeData(legacy,'legacy');const foreign=seed.directoryFor(22);await writeData(foreign,'foreign');await seed.activate(11);
 const value=await read(seed.marker);delete value.selectedStorage;value.v=4;await fs.writeFile(seed.marker,JSON.stringify(value));const current=new MouseProfileContext(base),before=await fs.readdir(base,{recursive:true}),record=await fs.readFile(seed.marker),foreignBytes=await data(foreign);
 const rows=current.history(11);assert.equal(rows.length,1);assert.equal(rows[0].storage,'mouse-accounts/11');assert.deepEqual(await fs.readdir(base,{recursive:true}),before);assert.deepEqual(await fs.readFile(seed.marker),record);await current.selectHistory(rows[0]);assert.equal(new MouseProfileContext(base).directory,legacy);assert.deepEqual(await data(foreign),foreignBytes);
});

test('v5 rejects foreign bindings, path aliases, extra fields and an unbound selected target',async t=>{
 const f=await chain(t),original=await read(f.current.marker);
 const invalid=[{...original,selectedStorage:original.bindings.find(row=>row.accountId===22).storage},{...original,selectedStorage:'../outside'},{...original,selectedStorage:'base/.'},{...original,selectedStorage:'mouse-guests\\'+'a'.repeat(32)},{...original,selectedStorage:'mouse-accounts/11'},{...original,selectedStorage:null},{...original,accountId:null},{...original,unrecognized:true},{...original,bindings:[...original.bindings,{accountId:11,storage:'mouse-accounts/22'}]}];
 for(const value of invalid){await fs.writeFile(f.current.marker,JSON.stringify(value));assert.throws(()=>new MouseProfileContext(f.base));}
 await fs.writeFile(f.current.marker,JSON.stringify(original));assert.equal(new MouseProfileContext(f.base).directory,f.directory);
});

test('missing history is skipped without mkdir; a missing selected v5 directory fails closed on startup',async t=>{
 const f=await chain(t,{firstGuest:true});await fs.rename(f.a,f.a+'-retained');const before=await fs.readdir(f.base,{recursive:true});assert.deepEqual(f.current.history(11),[]);assert.deepEqual(await fs.readdir(f.base,{recursive:true}),before);
 const record=await read(f.current.marker);record.selectedStorage=path.relative(f.base,f.a).split(path.sep).join('/');await fs.writeFile(f.current.marker,JSON.stringify(record));assert.throws(()=>new MouseProfileContext(f.base),{code:'ENOENT'});await assert.rejects(fs.stat(f.a),{code:'ENOENT'});
});

test('history rejects symbolic links at the previous directory and its workspace metadata',async t=>{
 const f=await chain(t,{firstGuest:true}),outside=await temporary(t);await fs.rename(f.a,f.a+'-retained');await fs.symlink(outside,f.a,process.platform==='win32'?'junction':'dir');assert.throws(()=>f.current.history(11),/Unsafe/);
 await fs.unlink(f.a);await fs.rename(f.a+'-retained',f.a);const file=path.join(f.a,'workspace.json');await fs.rename(file,file+'.retained');await fs.symlink(path.join(outside,'missing'),file);assert.throws(()=>f.current.history(11),/Unsafe/);assert.deepEqual(await fs.readdir(outside),[]);
});

test('a replaced directory, changed selector or foreign choice cannot commit a stale offer',async t=>{
 const f=await chain(t,{firstGuest:true}),choice=f.current.history(11)[0],marker=await fs.readFile(f.current.marker);await fs.rename(f.a,f.a+'-retained');await fs.mkdir(f.a);
 await assert.rejects(f.current.selectHistory(choice),/изменилась/);assert.deepEqual(await fs.readFile(f.current.marker),marker);
 await fs.rmdir(f.a);await fs.rename(f.a+'-retained',f.a);await assert.rejects(f.current.selectHistory({...choice,storage:path.relative(f.base,f.b).split(path.sep).join('/')}),/изменилась/);
 await f.current.select(null,{freshGuest:true});const guestMarker=await fs.readFile(f.current.marker);await assert.rejects(f.current.selectHistory(choice),{code:'ACCOUNT_PROFILE_CHANGED'});assert.deepEqual(await fs.readFile(f.current.marker),guestMarker);
});

test('history and a pending offer expose only expiring opaque IDs, and local ownership works offline',async t=>{
 const f=await chain(t),s=service(f.current),result=s.instance.list();assert.equal(result.accountId,11);assert.equal(result.choices.length,1);
 assert.deepEqual(Object.keys(result.choices[0]).sort(),['id','savedAt']);assert.match(result.choices[0].id,/^[a-f0-9]{48}$/);assert.equal(JSON.stringify(result).includes(f.base),false);assert.equal(JSON.stringify(result).includes('storage'),false);
 assert.equal(s.instance.state({phase:'authenticated',networkAuthenticated:false}).workspaceRestore.supported,true);assert.deepEqual(await s.instance.request({choiceId:result.choices[0].id,locale:'ru'}),{canceled:true});assert.equal(s.actions.length,0);
 assert.equal(s.confirmations[0].defaultId,0);assert.equal(s.confirmations[0].cancelId,0);assert.equal(s.confirmations[0].buttons[0],'Отмена');assert.match(s.confirmations[0].detail,/окна закроются/);assert.match(s.confirmations[0].detail,/черновики могут быть потеряны/);
});

test('cancel and Later behavior never writes the selector, calls a transition or changes either profile',async t=>{
 const f=await chain(t),s=service(f.current),before=await fs.readFile(f.current.marker),choice=s.instance.list().choices[0];assert.deepEqual(await s.instance.request({choiceId:choice.id,locale:'en'}),{canceled:true});assert.equal(s.confirmations[0].buttons[0],'Cancel');assert.equal(s.actions.length,0);assert.deepEqual(await fs.readFile(f.current.marker),before);assert.deepEqual(await data(f.b),f.before.b);assert.deepEqual(await data(f.directory),f.before.current);
});

test('foreign or malformed renderer payloads never resolve a path or show confirmation',async t=>{
 const f=await chain(t),s=service(f.current),id=s.instance.list().choices[0].id;
 for(const payload of [null,[],{}, {choiceId:id,locale:'ru',path:f.b},{choiceId:id,locale:'xx'},{choiceId:'../'+id,locale:'ru'},{choiceId:'f'.repeat(48),locale:'ru'}])await assert.rejects(s.instance.request(payload));assert.equal(s.confirmations.length,0);assert.equal(s.actions.length,0);
 const b=service(f.current,{account:client(22)});assert.throws(()=>b.instance.list(),{code:'WORKSPACE_OWNER_CHANGED'});
});

test('a late native confirmation cannot survive logout, reauthentication, private mode or owner change',async t=>{
 for(const mutation of ['epoch','logoutSerial','invalidate','owner','private','recovery']){
  const f=await chain(t),reply=deferred(),account=client();let allowed=true;const s=service(f.current,{account,canUse:()=>allowed,confirm:()=>reply.promise}),before=await fs.readFile(f.current.marker),choice=s.instance.list().choices[0],pending=s.instance.request({choiceId:choice.id,locale:'ru'});
  if(mutation==='epoch')account.epoch++;else if(mutation==='logoutSerial')account.logoutSerial++;else if(mutation==='invalidate')s.instance.invalidate();else if(mutation==='owner')account.localIdentity=()=>({accountId:22});else if(mutation==='private')allowed=false;else account.recoveryPending=true;
  reply.resolve({response:1});await assert.rejects(pending,{code:'WORKSPACE_OWNER_CHANGED'});assert.equal(s.actions.length,0);assert.deepEqual(await fs.readFile(f.current.marker),before);
 }
});

test('duplicate selection shares one native confirmation; another selection is blocked until it settles',async t=>{
 const f=await chain(t),reply=deferred();let confirms=0;const s=service(f.current,{confirm:()=>{confirms++;return reply.promise;}}),id=s.instance.list().choices[0].id,payload={choiceId:id,locale:'ru'},first=s.instance.request(payload),second=s.instance.request(payload);
 assert.equal(first,second);await assert.rejects(s.instance.request({choiceId:'f'.repeat(48),locale:'ru'}),{code:'WORKSPACE_BUSY'});assert.equal(confirms,1);reply.resolve({response:0});await first;assert.equal(s.actions.length,0);
});

test('expired or refreshed offers fail before confirmation and expiry during a dialog fails before switching',async t=>{
 const f=await chain(t);let time=1000;const s=service(f.current,{now:()=>time}),id=s.instance.list().choices[0].id;time+=300001;await assert.rejects(s.instance.request({choiceId:id,locale:'ru'}),{code:'WORKSPACE_CHOICE_EXPIRED'});assert.equal(s.confirmations.length,0);
 const renewed=s.instance.list().choices[0].id;s.instance.list();await assert.rejects(s.instance.request({choiceId:renewed,locale:'ru'}),{code:'WORKSPACE_CHOICE_EXPIRED'});
 const reply=deferred(),waiting=service(f.current,{now:()=>time,confirm:()=>reply.promise}),fresh=waiting.instance.list().choices[0].id,pending=waiting.instance.request({choiceId:fresh,locale:'ru'});time+=300001;reply.resolve({response:1});await assert.rejects(pending,{code:'WORKSPACE_CHOICE_EXPIRED'});assert.equal(waiting.actions.length,0);
});

test('the actual exit controller orders document decisions and flush before the selector and relaunch',async t=>{
 const f=await chain(t),gate=lifecycle(),originalSelect=f.current.selectHistory.bind(f.current);f.current.selectHistory=async(...args)=>{gate.events.push('selector');return originalSelect(...args);};
 const s=service(f.current,{confirm:async()=>({response:1}),transition:gate.transition}),id=s.instance.list().choices[0].id;assert.deepEqual(await s.instance.request({choiceId:id,locale:'ru'}),{switching:true});
 assert.deepEqual(gate.events,['lock','sync-stop','documents','flush','selector','relaunch','quit']);assert.equal(gate.locked(),true);assert.equal(f.current.directory,f.directory);assert.equal(new MouseProfileContext(f.base).directory,f.a);assert.equal(s.instance.state({}).workspaceRestore.supported,false);assert.deepEqual(await data(f.b),f.before.b);
});

test('document cancellation preserves selection and sync is resumed without relaunch',async t=>{
 const f=await chain(t),before=await fs.readFile(f.current.marker),gate=lifecycle({prepare:()=>{throw Object.assign(Error('cancel document'),{code:'MOUSE_DOCUMENT_CANCEL'});}}),s=service(f.current,{confirm:async()=>({response:1}),transition:gate.transition}),id=s.instance.list().choices[0].id;
 assert.deepEqual(await s.instance.request({choiceId:id,locale:'ru'}),{canceled:true});assert.deepEqual(gate.events,['lock','sync-stop','documents','failed:cancel document','resume']);assert.equal(gate.locked(),false);assert.deepEqual(await fs.readFile(f.current.marker),before);
});

test('flush or sync-stop failures surface their cause and cannot select or restart',async t=>{
 for(const stage of ['flush','stop']){
  const f=await chain(t),before=await fs.readFile(f.current.marker),error=Error(stage+' disk failure'),gate=lifecycle({[stage]:()=>{throw error;}}),s=service(f.current,{confirm:async()=>({response:1}),transition:gate.transition}),id=s.instance.list().choices[0].id;
  await assert.rejects(s.instance.request({choiceId:id,locale:'ru'}),caught=>caught===error);assert.equal(gate.locked(),false);assert.ok(!gate.events.includes('relaunch'));assert.ok(!gate.events.includes('quit'));assert.equal(gate.events.at(-1),'resume');assert.deepEqual(await fs.readFile(f.current.marker),before);
 }
});

test('selector commit failures leave current selection and all saved data unchanged',async t=>{
 const f=await chain(t),before=await fs.readFile(f.current.marker),rename=fs.rename;let fail=true;
 t.mock.method(fs,'rename',async(...args)=>{if(args[1]===f.current.marker&&fail){fail=false;throw Object.assign(Error('selector disk failure'),{code:'EIO'});}return rename(...args);});
 const gate=lifecycle(),s=service(f.current,{confirm:async()=>({response:1}),transition:gate.transition}),id=s.instance.list().choices[0].id;await assert.rejects(s.instance.request({choiceId:id,locale:'ru'}),{code:'EIO'});assert.ok(!gate.events.includes('relaunch'));assert.ok(!gate.events.includes('quit'));assert.deepEqual(await fs.readFile(f.current.marker),before);assert.deepEqual(await data(f.b),f.before.b);assert.deepEqual(await data(f.directory),f.before.current);
});

test('a changed owner during selector I/O rolls back even after atomic publication',async t=>{
 const f=await chain(t),before=await fs.readFile(f.current.marker),rename=fs.rename,account=client();let changed=false;
 t.mock.method(fs,'rename',async(...args)=>{const value=await rename(...args);if(args[1]===f.current.marker&&!changed){changed=true;account.epoch++;}return value;});
 const gate=lifecycle(),s=service(f.current,{account,confirm:async()=>({response:1}),transition:gate.transition}),id=s.instance.list().choices[0].id;await assert.rejects(s.instance.request({choiceId:id,locale:'ru'}),{code:'WORKSPACE_OWNER_CHANGED'});assert.deepEqual(await fs.readFile(f.current.marker),before);assert.ok(!gate.events.includes('relaunch'));assert.ok(!gate.events.includes('quit'));
});

test('relaunch failures roll back the exact selector and keep both account directories',async t=>{
 for(const mode of ['throw','false']){
  const f=await chain(t),before=await fs.readFile(f.current.marker),gate=lifecycle({relaunch:()=>{if(mode==='throw')throw Error('relaunch refused');return false;}}),s=service(f.current,{confirm:async()=>({response:1}),transition:gate.transition}),id=s.instance.list().choices[0].id;
  await assert.rejects(s.instance.request({choiceId:id,locale:'ru'}),mode==='throw'?/relaunch refused/:/перезапуск/);assert.ok(!gate.events.includes('quit'));assert.equal(gate.locked(),false);assert.deepEqual(await fs.readFile(f.current.marker),before);assert.equal(new MouseProfileContext(f.base).directory,f.directory);assert.deepEqual(await data(f.a),f.before.a);assert.deepEqual(await data(f.b),f.before.b);
 }
});

test('rollback cannot overwrite a later completed selection',async t=>{
 const f=await chain(t),selected=await f.current.selectHistory(f.current.history(11)[0]);await f.current.select(null,{freshGuest:true});const newer=await fs.readFile(f.current.marker);await assert.rejects(selected.rollback(),/другим действием/);assert.deepEqual(await fs.readFile(f.current.marker),newer);
});

test('restoring the original namespace reopens the real account-bound vault without copying ciphertext',async t=>{
 const f=await chain(t,{firstGuest:true}),{PasswordVault}=require('./mouse-password-vault.cjs'),key=randomBytes(32),instances=[];
 const safeStorage={isEncryptionAvailable:()=>true,getSelectedStorageBackend:()=> 'gnome_libsecret',encryptString(value){const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);return Buffer.concat([iv,cipher.update(value,'utf8'),cipher.final(),cipher.getAuthTag()]);},decryptString(bytes){const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));cipher.setAuthTag(bytes.subarray(-16));return Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString('utf8');}};
 const create=(directory,id,extra={})=>{const vault=new PasswordVault({file:path.join(directory,'mouse-credentials.enc'),namespace:directory,accountId:id,safeStorage,deviceSave:true,...extra});instances.push(vault);return vault;};
 t.after(async()=>{for(const vault of instances)vault.dispose();await Promise.all(instances.map(vault=>vault.flush()));key.fill(0);});
 await fs.unlink(path.join(f.a,'mouse-credentials.enc'));const original=create(f.a,11,{deviceSave:false});await original.init();await original.configureAccount({accountId:11,password:'OwnedWorkspaceKey123'});const saved=await original.upsert({origin:'https://restore.example',username:'old-A',password:'old-A-site-secret',title:'Original A'});original.lock();await original.flush();const originalBytes=await fs.readFile(path.join(f.a,'mouse-credentials.enc'));
 await f.current.selectHistory(f.current.history(11)[0]);const restarted=new MouseProfileContext(f.base),restored=create(restarted.directory,11);await restored.init();assert.equal(restored.state().unlocked,false);await restored.unlock({password:'OwnedWorkspaceKey123'});assert.equal((await restored.list()).items[0].id,saved.item.id);await restored.authorize({id:saved.item.id,purpose:'reveal'});assert.equal(await restored.reveal(saved.item.id),'old-A-site-secret');
 assert.deepEqual(await fs.readFile(path.join(f.a,'mouse-credentials.enc')),originalBytes);assert.deepEqual(await data(f.b),f.before.b);assert.deepEqual(await data(f.directory),f.before.current);
 const foreign=create(f.a,22);await assert.rejects(foreign.init());assert.deepEqual(await fs.readFile(path.join(f.a,'mouse-credentials.enc')),originalBytes);
});
