'use strict';
const {randomUUID,createHash}=require('node:crypto');
const {origin,cleanTitle,validCredential}=require('./mouse-credentials.cjs');
const {createPasswordPageTools}=require('./mouse-password-page.cjs');
const supported=createPasswordPageTools().supported;
const CHANNELS=['mouse:password-page-ready','mouse:password-focus','mouse:password-username','mouse:password-submit','mouse:password-filled'];
const token=value=>typeof value==='string'&&/^[a-zA-Z0-9-]{1,100}$/.test(value);
function cancelled(){const error=Error('Страница или доступ к паролям изменились. Повторите действие.');error.code='MOUSE_PASSWORD_CANCELLED';return error;}

class PasswordManager{
 constructor({vault,win,currentAccount=()=>null,browser,ipcMain,trusted,powerMonitor,clipboard,confirmLocalSave=null,bindAccount=null,isPrivate=()=>false,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout}){
  Object.assign(this,{vault,win,currentAccount,browser,ipcMain,trusted,powerMonitor,clipboard,confirmLocalSave,bindAccount,isPrivate,now,setTimer,clearTimer});
  this.disposed=false;this.systemLocked=false;this.suspended=false;this.generation=0;this.pages=new Map();this.pending=new Map();this.usernames=new Map();this.fills=new Map();this.handlers=new Map();this.cachedState=null;this.lastRecovery='';this.clipboardHash='';this.clipboardTimer=null;this.clipboardQueue=Promise.resolve();
  for(const channel of CHANNELS){const handler=(event,payload)=>{try{this.receive(channel,event,payload);}catch{}};this.handlers.set(channel,handler);ipcMain.on(channel,handler);}
  if(!confirmLocalSave)ipcMain.handle('mouse:passwords',(event,action,args={})=>{trusted(event);return this.call(action,args);});
  this.onLock=()=>{this.systemLocked=true;this.cancel('screen-lock');};this.onSleep=()=>{this.suspended=true;this.cancel('sleep');};this.onUnlock=()=>{this.systemLocked=false;void this.changed();};this.onResume=()=>{this.suspended=false;void this.changed();};this.onClosed=()=>this.dispose();
  powerMonitor?.on('lock-screen',this.onLock);powerMonitor?.on('suspend',this.onSleep);powerMonitor?.on('unlock-screen',this.onUnlock);powerMonitor?.on('resume',this.onResume);win.on('closed',this.onClosed);
 }
 allowed(){return !this.disposed&&!this.systemLocked&&!this.suspended&&!this.isPrivate()&&!this.browser.disposed&&!this.win.isDestroyed()&&!this.win.webContents.isDestroyed();}
 guard(epoch=this.generation){if(!this.allowed()||epoch!==this.generation)throw cancelled();}
 emit(value){if(this.allowed())this.win.webContents.send('mouse:password-event',value);}
 emitContext(){const context=this.context();this.emit({kind:'form',origin:context.origin,hasPassword:context.hasForm});}
 async changed(){
  const epoch=this.generation;let state;try{state=await this.vault.status();this.guard(epoch);}catch{return;}
  this.cachedState=state;for(const record of this.pages.values())this.policy(record);this.emit({kind:'state',state:{...state,accountLoginRequired:!!this.bindAccount&&!state.accountId,context:this.context()}});
 }
 track(wc,tab){
  if(this.disposed||!wc||this.pages.has(wc.id)||tab?.managedExtension)return;
  const record={wc,tab,epoch:0,nonce:'',documentId:'',targetId:'',focusedAt:0,hasPassword:false,origin:'',listeners:[]};this.pages.set(wc.id,record);
  const on=(event,fn)=>{wc.on(event,fn);record.listeners.push(()=>wc.removeListener(event,fn));};
  on('did-start-navigation',(_event,_url,inPlace,main)=>{if(main&&!inPlace){record.epoch++;record.nonce='';record.documentId='';record.targetId='';record.hasPassword=false;this.rejectFills(wc.id);this.emitContext();}});
  on('render-process-gone',()=>{record.nonce='';record.targetId='';this.rejectFills(wc.id);this.emitContext();});
  on('destroyed',()=>{this.rejectFills(wc.id);this.pages.delete(wc.id);for(const remove of record.listeners)remove();this.emitContext();});
 }
 owner(event,payload,{ready=false}={}){
  this.guard();const record=this.pages.get(event.sender?.id);
  if(!record||record.wc!==event.sender||record.wc.isDestroyed()||event.senderFrame!==record.wc.mainFrame||!payload||typeof payload!=='object'||Array.isArray(payload))throw cancelled();
  const href=event.senderFrame.url;if(!supported(href)||origin(href)!==origin(record.wc.getURL())||!token(payload.documentId))throw cancelled();
  if(!ready&&(payload.documentId!==record.documentId||payload.nonce!==record.nonce||!record.nonce))throw cancelled();
  return record;
 }
 policy(record){
  if(!this.allowed()||record.wc.isDestroyed()||!record.documentId)return;
  const settings=this.cachedState?.settings||{};
  record.wc.send('mouse:password-policy',{documentId:record.documentId,nonce:record.nonce,offerSave:settings.offerSave!==false,fill:settings.fill!==false});
 }
 receive(channel,event,payload){
  const record=this.owner(event,payload,{ready:channel==='mouse:password-page-ready'});
  if(channel==='mouse:password-page-ready'){
   // A BFCache activation receives a fresh main-owned nonce as well.
   this.rejectFills(record.wc.id);record.documentId=payload.documentId;record.nonce=randomUUID();record.origin=origin(event.senderFrame.url);record.targetId='';record.hasPassword=false;this.emitContext();this.policy(record);return;
  }
  if(channel==='mouse:password-filled'){
   const request=this.fills.get(payload.requestId);
   if(request&&request.wcId===record.wc.id&&request.nonce===record.nonce&&request.targetId===payload.targetId){this.fills.delete(payload.requestId);this.clearTimer(request.timer);request.resolve({filled:payload.ok===true});}return;
  }
  if(record.tab?.project!==this.browser.project||record.tab?.visible===false)return;
  if(channel==='mouse:password-focus'){
   if(!token(payload.targetId))return;record.targetId=payload.targetId;record.hasPassword=payload.hasPassword===true;record.focusedAt=this.now();
   // Policy refreshes can report a plain input from another visible pane.
   // The shell must display the same selected form that authorization uses.
   this.emitContext();if(payload.auto===true&&record.hasPassword)void this.fillClicked(record).catch(()=>{});return;
  }
  if(this.cachedState?.settings?.offerSave===false)return;
  if(channel==='mouse:password-username'){
   if(typeof payload.username!=='string'||!payload.username||payload.username.length>1024||/[\x00-\x1f\x7f]/.test(payload.username))return;
   if(this.usernames.size>=32)this.usernames.delete(this.usernames.keys().next().value);this.usernames.set(record.origin,{username:payload.username,at:this.now()});return;
  }
  if(channel!=='mouse:password-submit')return;
  const prior=this.usernames.get(record.origin),username=payload.username||(prior&&this.now()-prior.at<120000?prior.username:'');
  const credential={origin:record.origin,username,password:payload.password,title:cleanTitle(record.tab?.title)||record.origin};
  if(!validCredential(credential))return;
  if(this.bindAccount&&!this.vault.state().accountId){
   // A guest sees the account/local-storage explanation, not a second vault
   // setup. Keep no reusable site secret while the owner signs into Mouse ID.
   this.emit({kind:'save',id:randomUUID(),origin:credential.origin,username,title:credential.title,expiresAt:this.now()+120000,accountLoginRequired:true});credential.password='';return;
  }
  // Keep only one bounded, short-lived candidate per origin. No disk write or
  // logger receives the password until an explicit shell Save action.
  for(const [id,item]of this.pending)if(item.credential.origin===credential.origin)this.forget(id);
  if(this.pending.size>=8)this.forget(this.pending.keys().next().value);
  const id=randomUUID(),expiresAt=this.now()+120000,timer=this.setTimer(()=>this.forget(id,true),120000);timer?.unref?.();
  this.pending.set(id,{credential,expiresAt,timer});
  if(this.confirmLocalSave){void this.askLocal(id,credential.origin);return;}
  this.emit({kind:'save',id,origin:credential.origin,username,title:credential.title,expiresAt,accountLoginRequired:false});
 }
 async askLocal(id,origin){
  if(this.asking){this.forget(id);return;}
  this.asking=true;
  try{
   const epoch=this.generation;
   const accepted=await this.confirmLocalSave(origin);
   this.guard(epoch);
   if(accepted&&this.pending.has(id))await this.call('save',{id});
  }catch{if(this.allowed())this.win.webContents.send('browser:error','Пароль не сохранён. Проверьте системное хранилище ключей.');}
  finally{this.forget(id);this.asking=false;}
 }
 forget(id,notify=false){const item=this.pending.get(id);if(!item)return;this.clearTimer(item.timer);item.credential.password='';this.pending.delete(id);if(notify)this.emit({kind:'expired',id});}
 rejectFills(wcId){for(const [id,entry]of this.fills)if(wcId===undefined||entry.wcId===wcId){this.fills.delete(id);this.clearTimer(entry.timer);entry.reject(cancelled());}}
 current(){
  const bank=this.browser.mouseDesktops?.bank;
  const records=[...this.pages.values()].filter(r=>!r.wc.isDestroyed()&&r.tab?.project===this.browser.project&&(!bank||bank.members[r.tab.id]===bank.active)&&r.nonce&&r.targetId&&r.hasPassword&&origin(r.wc.getURL())===r.origin&&this.now()-r.focusedAt<300000);
  return records.sort((a,b)=>b.focusedAt-a.focusedAt)[0]||null;
 }
 context(){const r=this.current();return r?{origin:r.origin,hasForm:true}:{origin:'',hasForm:false};}
 async fillClicked(record){
  const {origin:site,documentId,nonce,targetId,focusedAt}=record,epoch=this.generation;
  const valid=()=>this.allowed()&&epoch===this.generation&&this.current()===record&&record.wc.isFocused()&&this.win.isFocused()&&
   record.nonce===nonce&&record.documentId===documentId&&record.targetId===targetId&&record.focusedAt===focusedAt&&this.now()-focusedAt<2400;
  if(!site.startsWith('https://')||!valid()||!this.vault.state().unlocked||this.cachedState?.settings?.fill===false)return;
  const result=await this.vault.list({query:site});
  if(!valid()||result.total!==result.items.length)return;
  const matches=result.items.filter(row=>row.origin===site);
  if(matches.length!==1)return;
  const id=matches[0].id;
  await this.vault.authorize({id,purpose:'fill',origin:site});
  if(valid())await this.fill(id,true);
 }
 async fill(id,auto=false){
  this.guard();const record=this.current();if(!record)throw Error('Сначала нажмите поле входа на нужном сайте.');
  const epoch=this.generation,nonce=record.nonce,documentId=record.documentId,targetId=record.targetId,expectedOrigin=record.origin;
  return this.vault.fill({id,origin:expectedOrigin},async credential=>{
   this.guard(epoch);if(record.wc.isDestroyed()||record.nonce!==nonce||record.documentId!==documentId||record.targetId!==targetId||origin(record.wc.getURL())!==expectedOrigin||record.tab.project!==this.browser.project||this.current()!==record)throw cancelled();
   if(!credential||credential.origin!==expectedOrigin||typeof credential.password!=='string'||typeof credential.username!=='string')throw Error('Неверная запись пароля.');
   const requestId=randomUUID();
   const result=await new Promise((resolve,reject)=>{
    const timer=this.setTimer(()=>{this.fills.delete(requestId);reject(Error('Форма больше не доступна. Выберите поле входа заново.'));},3500);timer?.unref?.();
    this.fills.set(requestId,{wcId:record.wc.id,nonce,targetId,timer,resolve,reject});
    try{record.wc.send('mouse:password-fill',{auto,documentId,nonce,targetId,requestId,origin:expectedOrigin,username:credential.username,password:credential.password});}catch(error){this.fills.delete(requestId);this.clearTimer(timer);reject(error);}
   });this.guard(epoch);if(!result.filled)throw Error('Форма изменилась. Выберите поле входа заново.');return result;
  });
 }
// Local domain catalogue only. No user names, row handles or credentials.
 async siteIndex(epoch,write){
  this.guard(epoch);
  const state=this.vault.state(),id=state.accountId;
  if(!state.accountBound||!id||id!==this.currentAccount?.())return [];
  const {app,safeStorage}=require('electron'),fs=require('node:fs/promises'),path=require('node:path');
  const valid=()=>{this.guard(epoch);if(id!==this.currentAccount?.()||id!==this.vault.state().accountId)throw cancelled();};
  if(!safeStorage?.isEncryptionAvailable()||process.platform==='linux'&&(!safeStorage.getSelectedStorageBackend||['basic_text','unknown'].includes(safeStorage.getSelectedStorageBackend())))return [];
  const file=path.join(app.getPath('userData'),'mouse-sites-'+createHash('sha256').update(String(id)).digest('hex')+'.enc');
  if(write){
   if(!state.unlocked||!state.recoveryAcknowledged)return [];
   const groups=new Map();
   for(let offset=0;offset<write.total;){
    const batch=offset===0?write:await this.vault.list({offset});
    valid();if(!batch.items.length||batch.total!==write.total||!this.vault.state().unlocked)return [];
    for(const item of batch.items){
     const host=new URL(item.origin).hostname;
     groups.set(host,(groups.get(host)||0)+1);
    }
    offset+=batch.items.length;
   }
   const sites=Array.from(groups,([host,count])=>({host,count})).sort((a,b)=>a.host.localeCompare(b.host));
   const tmp=file+'.'+randomUUID()+'.tmp';
   try{
    valid();await fs.writeFile(tmp,safeStorage.encryptString(JSON.stringify({id,sites})),{flag:'wx',mode:0o600});
    valid();await fs.rename(tmp,file);
   }finally{await fs.unlink(tmp).catch(()=>{});}
   return sites;
  }
  const stat=await fs.lstat(file);if(!stat.isFile()||stat.size>4000000)return [];
  const bytes=await fs.readFile(file);valid();
  const saved=JSON.parse(safeStorage.decryptString(bytes));
  return saved.id===id&&Array.isArray(saved.sites)?saved.sites:[];
 }
 async call(action,args={}){
  if(action==='state'&&!this.allowed())return{available:false,private:true,configured:false,unlocked:false};
  this.guard();if(typeof action!=='string'||!args||typeof args!=='object'||Array.isArray(args)||Buffer.byteLength(JSON.stringify(args))>40000)throw Error('Некорректный запрос к паролям.');
  const epoch=this.generation;let result;
  if(action==='state'){const state=await this.vault.status();result={...state,accountLoginRequired:!!this.bindAccount&&!state.accountId,context:this.context()};}
  else if(action==='configure'||action==='bind-account'){
   if(this.bindAccount)result=await this.bindAccount({password:args.password,auth:args.auth},()=>this.guard(epoch));
   else if(action==='configure')result=await this.vault.configure({password:args.password});
   else throw Error('Войдите в Mouse ID.');
  }
  else if(action==='unlock')result=await this.vault.unlock(args);
  else if(action==='lock-view'){this.lastRecovery='';const active=this.vault.state();if(!active.accountBound||!active.accountId||active.accountId!==this.currentAccount()||!this.allowed())this.vault.lock('view-closed');result=await this.vault.status();}
  else if(action==='lock'){this.cancel('user');return this.vault.status();}
  else if(action==='settings')result=await this.vault.setSettings(args);
  else if(action==='system-enabled')result=await this.vault.setSystemEnabled(args);
  else if(action==='change-password')result=await this.vault.changePassword(args);
  else if(action==='rotate-recovery')result=await this.vault.rotateRecovery(args);
  else if(action==='recover')result=await this.vault.recover(args);
  else if(action==='ack-recovery'){result=await this.vault.acknowledgeRecovery({recoveryCode:args.recoveryCode});this.lastRecovery='';}
  else if(action==='copy-recovery'){
   if(!this.lastRecovery||!this.clipboard)throw Error('Получите новый код восстановления после разблокировки.');
   return this.clipboardWork(async()=>{this.guard(epoch);await this.clearOwnedClipboard();this.guard(epoch);const code=this.lastRecovery;if(!code)throw cancelled();this.clipboardHash=createHash('sha256').update(code).digest('hex');try{await this.clipboard.writeText(code);this.guard(epoch);}catch(error){await this.clearOwnedClipboard();throw error;}this.clipboardTimer=this.setTimer(()=>void this.clearClipboard(),30000);this.clipboardTimer?.unref?.();return{copied:true,clearAfterSeconds:30};});
  }
  else if(action==='manual'){
   const state=this.vault.state();
   if(!state.unlocked||!state.accountBound||!state.accountId||!state.recoveryAcknowledged)throw cancelled();
   const site=String(args.site||'').trim();
   let url;try{url=new URL(/^https:\/\//i.test(site)?site:'https://'+site);}catch{}
   if(!url||url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash||site.includes('://')&&!/^https:\/\//i.test(site))throw Error('Укажите только HTTPS-адрес сайта без пути.');
   const record={origin:url.origin,title:url.hostname,username:args.username,password:args.password};
   if(!validCredential(record))throw Error('Проверьте сайт, логин и пароль.');
   try{result=await this.vault.upsert(record);}finally{record.password='';}
  }
  else if(action==='site-index'){result=await this.siteIndex(epoch,null).catch(()=>[]);}
  else if(action==='list'){
   result=await this.vault.list(args);
   if(!args.offset&&!args.query)await this.siteIndex(epoch,result).catch(()=>{});
  }
  else if(action==='authorize'){
   if(args.purpose==='fill'){const context=this.context();if(!context.hasForm)throw Error('Сначала выберите поле входа на сайте.');args={...args,origin:context.origin};}
   result=await this.vault.authorize(args);
  }
  else if(action==='fill')result=await this.fill(args.id);
  else if(action==='reveal')result={password:await this.vault.reveal(args.id)};
  else if(action==='remove')result=await this.vault.remove(args.id);
  else if(action==='save'){
   if(this.bindAccount&&!this.vault.state().accountId)throw Object.assign(Error('Войдите в Mouse ID, чтобы сохранять пароли только на этом устройстве.'),{code:'MOUSE_PASSWORD_ACCOUNT'});
   const candidate=this.pending.get(args.id);if(!candidate||candidate.expiresAt<=this.now())throw Error('Предложение сохранить пароль истекло. Введите его на сайте ещё раз.');
   const value={...candidate.credential};try{result=await this.vault.upsert(value,()=>this.guard(epoch));this.guard(epoch);this.forget(args.id);}finally{value.password='';}
  }
  else if(action==='dismiss'){this.forget(args.id);return{dismissed:true};}
  else throw Error('Неизвестное действие с паролями.');
  this.guard(epoch);if(typeof result?.recoveryCode==='string')this.lastRecovery=result.recoveryCode;if(!['site-index','list','authorize','fill','reveal'].includes(action))void this.changed();return result;
 }
 clipboardWork(work){const task=this.clipboardQueue.then(work);this.clipboardQueue=task.catch(()=>{});return task;}
 async clearOwnedClipboard(){this.clearTimer(this.clipboardTimer);this.clipboardTimer=null;const digest=this.clipboardHash;if(!digest)return;try{if(createHash('sha256').update(await this.clipboard.readText()).digest('hex')===digest)await this.clipboard.clear();if(this.clipboardHash===digest)this.clipboardHash='';}catch{}}
 clearClipboard(){return this.clipboardWork(()=>this.clearOwnedClipboard());}
 cancel(reason){
  this.generation++;this.lastRecovery='';void this.clearClipboard();for(const id of this.pending.keys())this.forget(id);this.usernames.clear();this.rejectFills();this.vault.lock(reason);
  for(const r of this.pages.values()){r.targetId='';r.hasPassword=false;if(!r.wc.isDestroyed()&&r.documentId)r.wc.send('mouse:password-policy',{documentId:r.documentId,nonce:r.nonce,offerSave:false,fill:false});}
  if(!this.win.isDestroyed()&&!this.win.webContents.isDestroyed())this.win.webContents.send('mouse:password-event',{kind:'locked',reason});
 }
 async flush(){await this.vault.flush?.();await this.clipboardQueue;}
 dispose(){if(this.disposed)return;this.cancel('dispose');this.disposed=true;for(const [channel,handler]of this.handlers)this.ipcMain.removeListener(channel,handler);if(!this.confirmLocalSave)this.ipcMain.removeHandler('mouse:passwords');for(const r of this.pages.values())for(const remove of r.listeners)remove();this.pages.clear();this.powerMonitor?.removeListener('lock-screen',this.onLock);this.powerMonitor?.removeListener('suspend',this.onSleep);this.powerMonitor?.removeListener('unlock-screen',this.onUnlock);this.powerMonitor?.removeListener('resume',this.onResume);this.win.removeListener('closed',this.onClosed);}
}
module.exports={PasswordManager};

