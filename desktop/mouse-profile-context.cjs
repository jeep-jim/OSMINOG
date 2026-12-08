'use strict';

const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path');
const {randomBytes,createHash}=require('node:crypto');
const selections=new Map();
const GENERATION=/^[a-f0-9]{32}$/;
function accountId(value){if(!Number.isSafeInteger(value)||value<1||value>999999999999999)throw Error('Некорректный Mouse ID');return value;}
function directorySync(value){fs.mkdirSync(value,{recursive:true,mode:0o700});const s=fs.lstatSync(value);if(!s.isDirectory()||s.isSymbolicLink())throw Error('Unsafe Mouse profile directory');}
function guestGeneration(value){if(value!==null&&(typeof value!=='string'||!GENERATION.test(value)))throw Error('Invalid Mouse guest generation');return value;}
function profileBindings(value){
 if(!Array.isArray(value))throw Error('Invalid Mouse profile bindings');
 const seen=new Set();
 return value.map(binding=>{
  if(!binding||typeof binding!=='object'||Array.isArray(binding)||Object.keys(binding).sort().join(',')!=='accountId,storage')throw Error('Invalid Mouse profile binding');
  accountId(binding.accountId);
  if(typeof binding.storage!=='string'||!(/^(base|mouse-guest)$/.test(binding.storage)||/^mouse-guests\/[a-f0-9]{32}$/.test(binding.storage))||seen.has(binding.storage))throw Error('Invalid Mouse profile binding storage');
  seen.add(binding.storage);return{accountId:binding.accountId,storage:binding.storage};
 });
}
async function syncDirectory(value){
 // Node cannot fsync a directory on Windows. Persist the file before rename;
 // still reject symlink/reparse-point directory replacements.
 if(process.platform==='win32'){
  const stat=await fsp.lstat(value);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Unsafe Mouse profile directory');
  return;
 }
 const h=await fsp.open(value,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
 try{if(!(await h.stat()).isDirectory())throw Error('Unsafe Mouse profile directory');await h.sync();}
 finally{await h.close();}
}
function readSelector(filename){
 let descriptor;
 try{
  const before=fs.lstatSync(filename,{bigint:true});if(before.isSymbolicLink())throw Error('Unsafe Mouse profile selector');
  descriptor=fs.openSync(filename,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));const stat=fs.fstatSync(descriptor);
  const opened=fs.fstatSync(descriptor,{bigint:true}),after=fs.lstatSync(filename,{bigint:true});
  if(after.isSymbolicLink()||before.dev!==opened.dev||before.ino!==opened.ino||after.dev!==opened.dev||after.ino!==opened.ino)throw Error('Mouse profile selector changed while opening');
  if(!stat.isFile()||stat.size>1024*1024)throw Error('Invalid active Mouse profile');
  const value=JSON.parse(fs.readFileSync(descriptor,'utf8'));
  if(!value||typeof value!=='object'||Array.isArray(value)||![1,2,3,4].includes(value.v)||value.v<4&&stat.size>1024)throw Error('Invalid Mouse profile selector');
  const fields=value.v===1?['v','accountId']:value.v===2?['v','accountId','guestIsolated']:value.v===3?['v','accountId','guestIsolated','guestGeneration']:['v','accountId','guestIsolated','guestGeneration','bindings'];
  if(Object.keys(value).length!==fields.length||Object.keys(value).some(key=>!fields.includes(key)))throw Error('Invalid Mouse profile selector');
  if(value.accountId!==null)accountId(value.accountId);
  if(value.v>=2&&(typeof value.guestIsolated!=='boolean'||value.accountId!==null&&!value.guestIsolated))throw Error('Invalid isolated Mouse guest selector');
  const generation=value.v>=3?guestGeneration(value.guestGeneration):null;
  if(value.v>=3&&!value.guestIsolated&&generation!==null)throw Error('Invalid unisolated Mouse guest generation');
  const bindings=value.v===4?profileBindings(value.bindings):[];
  if(bindings.length&&!value.guestIsolated)throw Error('Invalid owned Mouse guest selector');
  if(value.accountId===null&&bindings.some(binding=>binding.storage===(value.guestIsolated?(generation===null?'mouse-guest':'mouse-guests/'+generation):'base')))throw Error('Owned Mouse storage cannot be selected as a guest');
  // V1 account profiles keep their exact directory. Their existence already
  // means authentication happened, so future logout must use the clean guest.
  return{accountId:value.accountId,guestIsolated:value.v>=2?value.guestIsolated:value.accountId!==null,guestGeneration:generation,bindings};
 }catch(error){if(error.code==='ENOENT')return{accountId:null,guestIsolated:false,guestGeneration:null,bindings:[]};throw error;}
 finally{if(descriptor!==undefined)fs.closeSync(descriptor);}
}
function queueSelection(marker,action){
 const previous=selections.get(marker)||Promise.resolve(),work=previous.catch(()=>{}).then(action);selections.set(marker,work);
 const release=()=>{if(selections.get(marker)===work)selections.delete(marker);};void work.then(release,release);return work;
}
async function readPrivateJSON(filename,limit=1024*1024){
 let h;try{
  const before=await fsp.lstat(filename,{bigint:true});if(before.isSymbolicLink())throw Error('Unsafe private Mouse record');
  h=await fsp.open(filename,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  const opened=await h.stat({bigint:true}),after=await fsp.lstat(filename,{bigint:true});
  if(after.isSymbolicLink()||before.dev!==opened.dev||before.ino!==opened.ino||after.dev!==opened.dev||after.ino!==opened.ino)throw Error('Private Mouse record changed while opening');
  const s=await h.stat();if(!s.isFile()||s.size>limit)throw Error('Invalid private Mouse record');return JSON.parse(await h.readFile('utf8'));
 }catch(e){if(e.code==='ENOENT')return null;throw e;}finally{if(h)await h.close();}
}
async function writePrivateJSON(filename,value,{platform=process.platform,guard=()=>{}}={}){
 guard();
 const dir=path.dirname(filename);directorySync(dir);const temporary=path.join(dir,'.mouse-'+randomBytes(16).toString('hex')+'.tmp');let h;
 try{
  h=await fsp.open(temporary,'wx',0o600);await h.writeFile(JSON.stringify(value));await h.sync();await h.close();h=null;
  // Windows can temporarily refuse replacement of an observed record. Retry
  // only the atomic rename; keep both the old record and the fsynced temporary.
  // The existing caller deadline still applies, with at most one second here.
  const deadline=performance.now()+1000;
  for(let attempt=0;;attempt++){
   guard();
   try{await fsp.rename(temporary,filename);break;}
   catch(error){const remaining=deadline-performance.now();if(platform!=='win32'||!['EPERM','EBUSY'].includes(error.code)||attempt>=25||remaining<=0)throw error;await new Promise(resolve=>setTimeout(resolve,Math.min(40,remaining)));}
  }
  await syncDirectory(dir);
 }
 finally{if(h)await h.close();await fsp.unlink(temporary).catch(e=>{if(e.code!=='ENOENT')throw e;});}
}
// Electron 44's Windows safeStorage uses the key in sessionData/Local State.
// Account pages keep separate sessionData directories, while the device key and
// account credential live at base. Seed only the still-DPAPI-protected key before
// Chromium starts; never copy cookies, preferences or an unrelated profile key.
const LOCAL_STATE_LIMIT=8*1024*1024;
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
function sameEntry(a,b){return a.dev===b.dev&&a.ino===b.ino;}
function protectionDirectory(filename,native,leases){
 const before=fs.lstatSync(filename,{bigint:true});if(!before.isDirectory()||before.isSymbolicLink())throw Error('Unsafe Windows protection directory');
 // The packaged Windows addon rejects every FILE_ATTRIBUTE_REPARSE_POINT tag,
 // including tags that Node does not classify as symbolic links.
 if(native){const descriptor=native.openRoot(filename,true);let retained=false;try{
  const opened=fs.fstatSync(descriptor,{bigint:true});if(!sameEntry(before,opened))throw Error('Windows protection directory changed');
  if(leases){
   leases.push(descriptor);retained=true;
   // A sharing lock denies rename but not FILE_WRITE_ATTRIBUTES. A native
   // descriptor-relative, no-delete-share leaf keeps this directory nonempty,
   // which also rejects an attribute-only in-place reparse mutation. Its own
   // delete-on-close handle is released before the parent; never unlink by path.
   leases.push(native.holdDirectory(descriptor,'.mouse-key-guard-'+randomBytes(16).toString('hex')));
  }
 }finally{if(!retained)fs.closeSync(descriptor);}}
 return before;
}
function encryptionDirectories(base,directory,native){
 if(!path.isAbsolute(base)||!path.isAbsolute(directory)||path.resolve(base)!==base||path.resolve(directory)!==directory)throw Error('Native absolute Mouse profile paths required');
 const relative=path.relative(base,directory),parts=relative.split(path.sep);
 if(relative&&!((parts.length===2&&parts[0]==='mouse-accounts'&&/^[1-9]\d{0,14}$/.test(parts[1]))||(parts.length===1&&parts[0]==='mouse-guest')||(parts.length===2&&parts[0]==='mouse-guests'&&GENERATION.test(parts[1]))))throw Error('Windows protection target is not an owned Mouse profile');
 const entries=[base];for(let i=1;i<=parts.length&&relative;i++)entries.push(path.join(base,...parts.slice(0,i)));
 const leases=[],close=()=>{let failure;while(leases.length)try{fs.closeSync(leases.pop());}catch(error){failure||=error;}if(failure)throw failure;};
 try{
  const snapshots=entries.map(filename=>({filename,stat:protectionDirectory(filename,native,leases)}));
  const check=()=>{for(const {filename,stat}of snapshots){const current=protectionDirectory(filename,native);if(!sameEntry(stat,current))throw Error('Windows protection directory changed');}};
  check.close=close;return check;
 }catch(error){close();throw error;}
}
function readLocalState(filename,native){
 let before;try{before=fs.lstatSync(filename,{bigint:true});}catch(error){if(error.code==='ENOENT')return null;throw error;}
 if(!before.isFile()||before.isSymbolicLink()||before.nlink!==1n)throw Error('Unsafe Windows Local State');
 let descriptor,parent;try{
  if(native){parent=native.openRoot(path.dirname(filename));descriptor=native.openRead(parent,path.basename(filename));}
  else descriptor=fs.openSync(filename,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
  const opened=fs.fstatSync(descriptor,{bigint:true}),after=fs.lstatSync(filename,{bigint:true});
  if(!opened.isFile()||opened.nlink!==1n||after.isSymbolicLink()||!sameEntry(before,opened)||!sameEntry(after,opened)||opened.size>BigInt(LOCAL_STATE_LIMIT))throw Error('Windows Local State changed while opening');
  const bytes=Buffer.alloc(Number(opened.size)+1);let length=0;
  while(length<bytes.length){const count=fs.readSync(descriptor,bytes,length,bytes.length-length,length);if(!count)break;length+=count;}
  const ended=fs.fstatSync(descriptor,{bigint:true}),last=fs.lstatSync(filename,{bigint:true});
  if(length!==Number(opened.size)||ended.size!==opened.size||ended.mtimeNs!==opened.mtimeNs||last.isSymbolicLink()||!sameEntry(last,opened))throw Error('Windows Local State changed while reading');
  const raw=bytes.subarray(0,length),value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));
  if(!object(value)||value.os_crypt!==undefined&&!object(value.os_crypt))throw Error('Invalid Windows Local State');
  return{value,raw,stat:opened};
 }finally{if(descriptor!==undefined)fs.closeSync(descriptor);if(parent!==undefined)fs.closeSync(parent);}
}
function sameLocalState(a,b){return a===null?b===null:b!==null&&sameEntry(a.stat,b.stat)&&a.raw.equals(b.raw);}
function prepareWindowsEncryption(base,directory,native=null){
 const checkDirectories=encryptionDirectories(base,directory,native);
 try{
 if(directory===base)return{prepared:false,reason:'base'};
 const sourceName=path.join(base,'Local State'),targetName=path.join(directory,'Local State'),source=readLocalState(sourceName,native),target=readLocalState(targetName,native);
 const key=source?.value.os_crypt?.encrypted_key;
 if(typeof key!=='string'||key.length>32768||!key.length||Buffer.from(key,'base64').toString('base64')!==key||!Buffer.from(key,'base64').subarray(0,5).equals(Buffer.from('DPAPI'))||Buffer.from(key,'base64').length<=5)throw Error('Shared Windows protection key is unavailable');
 // Copy its true audit provenance too. Without it Chromium rewraps the same
 // key on startup, producing a different ciphertext on the next launch.
 if(source.value.os_crypt.audit_enabled!==true)throw Error('Shared Windows protection key audit is unavailable');
 const crypt=target?.value.os_crypt||{};
 if(Object.hasOwn(crypt,'encrypted_key')){
  if(crypt.encrypted_key!==key)throw Error('Existing Windows profile uses a different protection key');
  if(crypt.audit_enabled!==true)throw Error('Existing Windows protection key audit differs');
  checkDirectories();return{prepared:false,reason:'same-key'};
 }
 // A normal new account/guest has never launched Chromium, so it has no Local
 // State. Never replace an existing file, including one without a key: this
 // preserves all its fields and makes a raced foreign target fail atomically.
 if(target!==null)throw Error('Existing Windows Local State has no shared protection key');
 const value={os_crypt:{encrypted_key:key,audit_enabled:true}};
 const temporary=path.join(directory,'.mouse-local-state-'+randomBytes(16).toString('hex')+'.tmp');let descriptor,temporaryStat;
 try{
  checkDirectories();descriptor=fs.openSync(temporary,'wx',0o600);temporaryStat=fs.fstatSync(descriptor,{bigint:true});
  fs.writeFileSync(descriptor,JSON.stringify(value));fs.fsyncSync(descriptor);
  const saved=fs.lstatSync(temporary,{bigint:true});if(saved.isSymbolicLink()||!saved.isFile()||saved.nlink!==1n||!sameEntry(saved,temporaryStat))throw Error('Windows protection temporary file changed');
  checkDirectories();if(!sameLocalState(source,readLocalState(sourceName,native))||!sameLocalState(target,readLocalState(targetName,native)))throw Error('Windows protection state changed before commit');
  fs.closeSync(descriptor);descriptor=undefined;fs.linkSync(temporary,targetName);checkDirectories();
  return{prepared:true,reason:'seeded-key'};
 }finally{
  if(descriptor!==undefined)fs.closeSync(descriptor);
  // Only remove the temporary entry created by this operation, never a raced
  // replacement or any existing Local State/cookie data.
  if(temporaryStat)try{const current=fs.lstatSync(temporary,{bigint:true});if(sameEntry(current,temporaryStat)&&!current.isSymbolicLink())fs.unlinkSync(temporary);}catch(error){if(error.code!=='ENOENT')throw error;}
 }
 }finally{checkDirectories.close();}
}
class MouseProfileContext{
 constructor(base){
  if(!path.isAbsolute(base))throw Error('Absolute Mouse profile root required');directorySync(base);
  this.base=base;this.control=path.join(base,'mouse-account');directorySync(this.control);
  this.marker=path.join(this.control,'active-profile.json');this.active=null;
  this.namespace=createHash('sha256').update(path.resolve(base)).digest('hex').slice(0,24);
  const selected=readSelector(this.marker);this.active=selected.accountId;this._guestIsolated=selected.guestIsolated;this._guestGeneration=selected.guestGeneration;this._bindings=selected.bindings;
  this.directory=this.directoryFor(this.active);
 }
 get guestIsolated(){return this._guestIsolated;}
 get guestGeneration(){return this._guestGeneration;}
 _directoryFor(id,isolated,generation){
  if(id===null){if(!isolated)return this.base;guestGeneration(generation);let guest;
   // Null is the retained v2 guest, never a newly allocated guest generation.
   if(generation===null)guest=path.join(this.base,'mouse-guest');
   else{const guests=path.join(this.base,'mouse-guests');directorySync(guests);guest=path.join(guests,generation);}
   directorySync(guest);return guest;
  }
  accountId(id);const profiles=path.join(this.base,'mouse-accounts');directorySync(profiles);const dir=path.join(profiles,String(id));directorySync(dir);return dir;
 }
 _boundDirectory(id,bindings=this._bindings){
  const binding=bindings.findLast(value=>value.accountId===id);if(!binding)return null;
  const directory=binding.storage==='base'?this.base:path.join(this.base,...binding.storage.split('/'));
  if(binding.storage.startsWith('mouse-guests/'))directorySync(path.dirname(directory));directorySync(directory);return directory;
 }
 directoryFor(id){if(id!==null){accountId(id);const bound=this._boundDirectory(id);if(bound)return bound;}return this._directoryFor(id,this.guestIsolated,this.guestGeneration);}
 assertActivation(id){
  if(id!==null)accountId(id);
  if(this.active!==null&&this.active!==id)throw Object.assign(Error('Сначала выйдите из текущего Mouse ID. Открытые страницы сохранены.'),{code:'ACCOUNT_PROFILE_OWNED'});
 }
 async activate(id){
  accountId(id);this.assertActivation(id);
  return queueSelection(this.marker,async()=>{
   const selected=readSelector(this.marker),bindings=selected.bindings;
   if(selected.accountId!==null&&selected.accountId!==id)throw Object.assign(Error('Этот профиль уже принадлежит другому Mouse ID.'),{code:'ACCOUNT_PROFILE_OWNED'});
   const selectedDirectory=selected.accountId===null?this._directoryFor(null,selected.guestIsolated,selected.guestGeneration):(this._boundDirectory(selected.accountId,bindings)||this._directoryFor(selected.accountId,true,selected.guestGeneration));
   if(selectedDirectory!==this.directory)throw Object.assign(Error('Выбранный профиль изменился. Открытые страницы сохранены.'),{code:'ACCOUNT_PROFILE_CHANGED'});
   if(selected.accountId===id){this.active=id;this._bindings=bindings;return{accountId:id,directory:this.directory,adopted:false};}
   const storage=this.directory===this.base?'base':path.relative(this.base,this.directory).split(path.sep).join('/');
   const owner=bindings.find(value=>value.storage===storage);
   if(owner&&owner.accountId!==id)throw Object.assign(Error('Этот каталог принадлежит другому Mouse ID.'),{code:'ACCOUNT_PROFILE_OWNED'});
   // Claim the already-open, unowned directory. Chromium's paths, partitions,
   // stores and WebContents stay exactly where they are; no bytes are moved.
   const next=owner?bindings:[...bindings,{accountId:id,storage}];profileBindings(next);
   await writePrivateJSON(this.marker,{v:4,accountId:id,guestIsolated:true,guestGeneration:selected.guestGeneration,bindings:next});
   this.active=id;this._guestIsolated=true;this._guestGeneration=selected.guestGeneration;this._bindings=next;
   return{accountId:id,directory:this.directory,adopted:true};
  });
 }
 async _newGuestGeneration(){
  const guests=path.join(this.base,'mouse-guests');directorySync(guests);
  for(let attempt=0;attempt<8;attempt++){
   const generation=randomBytes(16).toString('hex'),dir=path.join(guests,generation);
   try{await fsp.mkdir(dir,{mode:0o700});}catch(error){if(error.code==='EEXIST')continue;throw error;}
   // Publish only an exclusively created empty directory. Sync its parent
   // entries before the selector can become durable; retain all older guests.
   await syncDirectory(dir);await syncDirectory(guests);await syncDirectory(this.base);return generation;
  }
  throw Error('Unable to allocate a fresh Mouse guest profile');
 }
 async select(id,options={}){
  if(id!==null)accountId(id);
  if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(key=>!['isolateGuest','freshGuest'].includes(key))||['isolateGuest','freshGuest'].some(key=>options[key]!==undefined&&typeof options[key]!=='boolean')||options.freshGuest===true&&(id!==null||options.isolateGuest===false))throw Error('Invalid Mouse profile selection options');
  const freshRequested=options.freshGuest===true,isolateRequested=options.isolateGuest===true||freshRequested;
  return queueSelection(this.marker,async()=>{
   // A stale context must not undo isolation committed by another selection.
   // The app holds its single-instance lock on base for the process lifetime.
   const persisted=readSelector(this.marker),previouslyIsolated=this.guestIsolated||persisted.guestIsolated,isolated=previouslyIsolated||isolateRequested||id!==null;
   let generation=persisted.guestIsolated?persisted.guestGeneration:this.guestGeneration;
   // Every account-to-guest transition rotates even if a caller omits the
   // explicit flag. Plain guest restarts retain the most recently committed
   // generation, including when invoked by a stale in-process context.
   if(isolated&&(freshRequested||!previouslyIsolated||id===null&&persisted.accountId!==null))generation=await this._newGuestGeneration();
   if(id===null||!this._boundDirectory(id,persisted.bindings))this._directoryFor(id,isolated,generation);if(isolated)this._directoryFor(null,true,generation);
   await writePrivateJSON(this.marker,{v:persisted.bindings.length?4:3,accountId:id,guestIsolated:isolated,guestGeneration:generation,...(persisted.bindings.length?{bindings:persisted.bindings}:{})});
   this._guestIsolated=isolated;this._guestGeneration=generation;this._bindings=persisted.bindings;
   // Chromium still owns this.active/this.directory until the relaunch. Never
   // make existing pages or writes adopt the next account in the same process.
  });
 }
 async seed(id,snapshot){
  accountId(id);const dir=this.directoryFor(id),Store=require('./storage.cjs').Store,store=new Store(dir);
  const current=await store.get(null);if(Object.keys(current).length)return{directory:dir,created:false};
  const safe=require('./mouse-config-sync.cjs').importWorkspace({},snapshot);await store.set(safe);return{directory:dir,created:true};
 }
}
module.exports={MouseProfileContext,accountId,readPrivateJSON,writePrivateJSON,prepareWindowsEncryption};
