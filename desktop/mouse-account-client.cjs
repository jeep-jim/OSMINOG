'use strict';

// Native-only account transport. No bearer, refresh token, password or recovery
// code is placed in renderer storage, a Chromium session, a URL or a log.
const https=require('node:https'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const {randomBytes,createHash}=require('node:crypto');
const {isDeepStrictEqual:equal}=require('node:util');
const proof=require('./mouse-account-proof.cjs');
const {profileName,avatarHash}=require('./mouse-profile.cjs');
const {accountId,readPrivateJSON,writePrivateJSON}=require('./mouse-profile-context.cjs');
const TOKEN=/^[A-Za-z0-9_-]{43}$/;
const MAX_RESPONSE=3*1024*1024;
function failure(code,message,status){const error=Error(message);error.code=code;if(status)error.status=status;return error;}
const messages={AUTH_FAILED:'Неверный Mouse ID, пароль или код восстановления.',AUTH_REQUIRED:'Войдите в Mouse ID.',SESSION_EXPIRED:'Войдите в Mouse ID ещё раз.',DEVICE_REVOKED:'Это устройство отключено от Mouse ID.',PASSWORD_WEAK:'Нужен пароль от 15 до 128 символов. Выберите менее распространённый пароль.',PASSWORD_POLICY:'Нужен пароль от 15 до 128 символов.',PASSWORD_TOO_COMMON:'Этот пароль слишком распространён. Выберите длинную личную фразу.',INVALID_PASSWORD:'Нужен пароль от 15 до 128 символов.',RECOVERY_FAILED:'Проверьте Mouse ID и код восстановления.',RATE_LIMITED:'Слишком много попыток. Подождите и повторите вход.',SERVICE_BUSY:'Сервис занят. Повторите через минуту.',AUTH_BUSY:'Сервис входа занят. Повторите через минуту.',ACCOUNT_CAPACITY:'Сервис Mouse ID временно достиг лимита хранения. Локальные данные сохранены.',DEVICE_LIMIT:'Достигнут лимит устройств. Отключите ненужное устройство в Mouse ID.',REGISTRATION_RETRY:'Регистрация уже обрабатывается. Повторите с теми же данными.',AVATAR_INVALID:'Не удалось принять фото. Выберите его заново в настройках.',AVATAR_MISMATCH:'Фото изменилось во время регистрации. Повторите попытку.'};
Object.assign(messages,{ID_REQUESTS_CODE_ONLY:'После отказов подключение по Mouse ID временно приостановлено. Используйте код приглашения.',CONNECTION_REQUEST_EXPIRED:'Запрос подключения истёк. Создайте новый.',CONNECTION_REQUEST_CONFLICT:'По запросу подключения уже принято другое решение.'});
Object.assign(messages,{AVATAR_PRESET_INVALID:'Такого Мауса нет в коллекции.',AVATAR_LOCKED:'Войдите в один Mouse ID на двух устройствах, чтобы открыть этого Мауса.',AVATAR_CATALOG_UNAVAILABLE:'Коллекция Маусов пока недоступна. Твой прежний аватар сохранён.'});
function nativeJSON({origin,pathname,method,body,bearer,signal,allowLoopback=false,timeout=12000}){
 const url=new URL(pathname,origin),base=new URL(origin);
 if(url.origin!==base.origin||url.username||url.password||url.hash||url.search||!/^\/v1\/accounts\/[a-z0-9/-]+$/i.test(url.pathname)&&!/^\/v1\/accounts\/connections\/requests\/[A-Za-z0-9_-]{43}(?:\/(?:decision|cancel))?$/.test(url.pathname))throw failure('ACCOUNT_ORIGIN','Недопустимый адрес сервиса Mouse ID.');
 const local=allowLoopback&&['127.0.0.1','[::1]','localhost'].includes(url.hostname);
 if(url.protocol!=='https:'&&!(local&&url.protocol==='http:'))throw failure('ACCOUNT_HTTPS','Для Mouse ID нужен HTTPS.');
 const bytes=body===undefined?null:Buffer.from(JSON.stringify(body));if(bytes?.length>MAX_RESPONSE)throw failure('ACCOUNT_SIZE','Данные Mouse ID слишком велики.');
 return new Promise((resolve,reject)=>{
  let done=false,total=0,timer;const chunks=[];
  const finish=(err,value)=>{if(done)return;done=true;clearTimeout(timer);if(bytes)bytes.fill(0);if(err)reject(err);else resolve(value);};
  const req=(url.protocol==='https:'?https:http).request(url,{method,agent:false,signal,headers:{Accept:'application/json',...(bytes?{'Content-Type':'application/json','Content-Length':bytes.length}:{}),...(bearer?{Authorization:'Bearer '+bearer}:{})}},res=>{
   if(res.statusCode>=300&&res.statusCode<400){res.destroy();return finish(failure('ACCOUNT_REDIRECT','Сервис Mouse ID вернул недопустимый переход.'));}
   if(Number(res.headers['content-length']||0)>MAX_RESPONSE){res.destroy();return finish(failure('ACCOUNT_SIZE','Ответ Mouse ID слишком велик.'));}
   res.on('data',chunk=>{total+=chunk.length;if(total>MAX_RESPONSE){res.destroy();finish(failure('ACCOUNT_SIZE','Ответ Mouse ID слишком велик.'));}else chunks.push(chunk);});
   res.on('end',()=>{let value;try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,total)));}catch{return finish(failure('ACCOUNT_RESPONSE','Некорректный ответ сервиса Mouse ID.'));}
    if(!value||typeof value!=='object'||Array.isArray(value))return finish(failure('ACCOUNT_RESPONSE','Некорректный ответ сервиса Mouse ID.'));
    if(res.statusCode<200||res.statusCode>=300){const code=typeof value.error==='string'?value.error:'ACCOUNT_REQUEST';const e=failure(code,messages[code]||'Не удалось выполнить запрос Mouse ID.',res.statusCode);if(res.statusCode===409)e.current=value;return finish(e);}finish(null,value);
   });res.on('error',()=>finish(failure('ACCOUNT_NETWORK','Связь с Mouse ID прервалась. Повторите попытку.')));
  });
  timer=setTimeout(()=>req.destroy(failure('ACCOUNT_TIMEOUT','Сервис Mouse ID не ответил. Повторите попытку.')),timeout);timer.unref?.();
  req.on('error',e=>finish(e.name==='AbortError'?failure('ACCOUNT_CANCELLED','Действие отменено.'):e.code?.startsWith('ACCOUNT_')?e:failure('ACCOUNT_NETWORK','Не удалось соединиться с Mouse ID. Локальные данные сохранены.')));
  if(bytes)req.end(bytes);else req.end();
 });
}
class MouseAccountClient{
 constructor({directory,origin,serverPublicKey,getIdentity,protect,unprotect,keychain=null,canUse=()=>true,onState=()=>{},onActivate=async()=>{},beforeAuthenticate=async()=>{},onPrepareActivation=async()=>{},onPasswordAuthenticated=async()=>{},beforeLogout=async()=>true,onLogout=async()=>{},allowLoopback=false,transport=nativeJSON,now=Date.now}){
  Object.assign(this,{directory,origin,serverPublicKey,getIdentity,protect,unprotect,keychain,canUse,onState,onActivate,beforeAuthenticate,onPrepareActivation,onPasswordAuthenticated,beforeLogout,onLogout,allowLoopback,transport,now});
  this.filename=path.join(directory,'session.json');this.registrationFile=path.join(directory,'registration.json');this.signoutFile=path.join(directory,'signed-out.json');this.rejectedFile=path.join(directory,'session-rejected.json');this.tokens=null;this.record=null;this.phase='guest';this.touchIdEnabled=false;this.touchIdFailed=false;this.recoveryKey=null;this.recoveryPending=false;this.activationRegistration=false;this.epoch=0;this.logoutSerial=0;this.storageQueue=Promise.resolve();this.loggingOut=null;this.busy=false;this.refreshing=null;this.requests=new Set();this.sync={phase:'idle',lastSyncedAt:null,error:''};this.sessionIssue='';this.restoreError=null;this.initializationError=null;this.startupAttempted=false;this.ready=this.initialize().catch(error=>{this.initializationError=error;throw error;});this.ready.catch(()=>{});
 }
 configured(){try{return !!this.origin&&!!proof.publicKey(this.serverPublicKey);}catch{return false;}}
 touchAvailable(){try{return !this.touchIdFailed&&!!this.keychain?.available();}catch{return false;}}
 async initialize(){
  const serial=this.logoutSerial,epoch=this.epoch,current=()=>{if(serial!==this.logoutSerial||epoch!==this.epoch)throw failure('ACCOUNT_CANCELLED','Действие отменено.');};
  await fs.mkdir(this.directory,{recursive:true,mode:0o700});const s=await fs.lstat(this.directory);if(!s.isDirectory()||s.isSymbolicLink())throw failure('ACCOUNT_STORAGE','Недоступно хранилище Mouse ID.');await fs.chmod(this.directory,0o700);
  // Presence is intentionally sufficient: even a damaged marker must never
  // restore credentials left behind by a failed unlink during logout.
  if(await fs.lstat(this.signoutFile).then(()=>true,error=>{if(error.code==='ENOENT')return false;throw error;}))return;
  const saved=await readPrivateJSON(this.filename);if(!saved)return;
  if(saved.v!==1||!saved.account||!Number.isSafeInteger(saved.account.id)||saved.account.id<1||!['os','keychain'].includes(saved.storage))throw failure('ACCOUNT_STORAGE','Повреждены локальные данные входа Mouse ID.');
  if(saved.account.id===1)throw failure('ACCOUNT_PROOF_INVALID','Профиль Mouse ID не совпадает с подписью сервера.'); // ID 1 never restores as an ordinary profile.
  // Local ownership survives network credential/certificate expiry. It still
  // comes from this device's pinned, signed account proof; Flash and HTTP keep
  // their separate fresh-proof/access-token checks.
  const identity=await this.getIdentity();this.verifyOwn(saved,identity,{allowExpired:true});
  current();this.record=saved;this.phase='authenticated';this.touchIdEnabled=saved.storage==='keychain';
  const rejected=await readPrivateJSON(this.rejectedFile,2048);
  if(rejected){
   if(rejected.v!==1||!Number.isSafeInteger(rejected.accountId)||typeof rejected.digest!=='string'||!/^[a-f0-9]{64}$/.test(rejected.digest)||!Number.isSafeInteger(rejected.at))throw failure('ACCOUNT_STORAGE','Повреждена запись блокировки сессии Mouse ID.');
   current();if(rejected.accountId===saved.account.id&&rejected.digest===sessionDigest(saved)){this.sessionIssue='authentication';return;}
  }
  if(!this.touchIdEnabled&&saved.ciphertext&&this.configured()){
   try{const raw=await this.unprotect(Buffer.from(saved.ciphertext,'base64')),tokens=this.tokenValue(JSON.parse(raw),{allowExpired:true});current();this.tokens=tokens;this.restoreRecovery(this.tokens);
    this.sessionIssue='';
    if(this.tokens.accessExpiresAt>this.now()&&saved.certificate.claims.expiresAt>this.now())this.phase='authenticated';
   }catch(error){current();this.tokens=null;this.sessionIssue=error.reason==='expired'?'expired':'storage';}
  }
 }
 tokenValue(v,{allowExpired=false}={}){if(!v||!TOKEN.test(v.accessToken)||!TOKEN.test(v.refreshToken)||![v.accessExpiresAt,v.refreshExpiresAt].every(Number.isSafeInteger))throw failure('ACCOUNT_SESSION','Недействительная сессия Mouse ID.');if(!allowExpired&&v.refreshExpiresAt<=this.now())throw Object.assign(failure('ACCOUNT_SESSION','Срок сетевой сессии Mouse ID истёк.'),{reason:'expired'});const value={accessToken:v.accessToken,refreshToken:v.refreshToken,accessExpiresAt:v.accessExpiresAt,refreshExpiresAt:v.refreshExpiresAt};if(v.pendingRecoveryCode!==undefined){if(!TOKEN.test(v.pendingRecoveryCode)||typeof v.pendingRegistration!=='boolean')throw failure('ACCOUNT_SESSION','Недействительная запись восстановления Mouse ID.');value.pendingRecoveryCode=v.pendingRecoveryCode;value.pendingRegistration=v.pendingRegistration;}return value;}
 restoreRecovery(value){this.recoveryKey=this.record?.recoveryPending===false?null:value.pendingRecoveryCode||null;this.recoveryPending=!!this.recoveryKey;this.activationRegistration=this.recoveryPending&&value.pendingRegistration===true;}
 verifyCertificate(certificate,expected={},options={}){
  const now=this.now(),expires=certificate?.claims?.expiresAt;
  if(options.allowExpired&&(!Number.isSafeInteger(expires)||certificate.claims.issuedAt>now+60000))throw failure('ACCOUNT_PROOF_INVALID','Некорректный срок подписи Mouse ID.');
  const deviceId=expected.deviceId||certificate?.claims?.deviceId,result=proof.verifyAccountCertificate({certificate,serverPublicKey:this.serverPublicKey,deviceId,now:options.allowExpired?Math.min(now,expires-1):now});
  if(expected.publicKey&&result.claims.publicKey!==expected.publicKey)throw failure('ACCOUNT_PROOF_INVALID','Ключ устройства не совпадает.');return result.claims;
 }
 verifyOwn(value,identity,options){const claims=this.verifyCertificate(value.certificate,{deviceId:identity.identity.deviceId,publicKey:identity.identity.publicKey},options);
  if(claims.v!==2||claims.encryptionKey!==identity.encryptionKey||claims.accountId!==value.account.id||claims.name!==value.account.name||claims.avatarHash!==avatarHash(value.account.avatar??null))throw failure('ACCOUNT_PROOF_INVALID','Профиль Mouse ID не совпадает с подписью сервера.');return claims;}
 snapshot(){if(this.phase!=='authenticated'||!this.record||!this.tokens)return null;try{const claims=this.verifyCertificate(this.record.certificate);return{accountId:claims.accountId,name:claims.name,avatar:this.record.account.avatar??null,certificate:clone(this.record.certificate)};}catch{return null;}}
 localIdentity(){if(this.phase!=='authenticated'||!this.record)return null;try{const claims=this.verifyCertificate(this.record.certificate,{}, {allowExpired:true});return{accountId:claims.accountId,name:claims.name,avatar:this.record.account.avatar??null,certificate:clone(this.record.certificate)};}catch{return null;}}
 state(){const current=this.localIdentity(),known=this.record?.account;return{available:this.configured(),phase:this.phase,accountId:current?.accountId||known?.id||null,name:current?.name||known?.name||'',avatar:current?.avatar||known?.avatar||null,deviceName:this.deviceName||'',touchIdAvailable:this.touchAvailable(),touchIdReason:this.keychain?.reason||'',touchIdEnabled:this.touchIdEnabled,recoveryPending:this.recoveryPending,...(this.recoveryPending&&this.recoveryKey?{recoveryKey:this.recoveryKey}:{}),connection:networkFailure(this.restoreError)?'offline':'unknown',networkAuthenticated:!!this.snapshot()&&this.tokens.accessExpiresAt>this.now(),sessionIssue:this.sessionIssue,sync:{...this.sync},busy:this.busy};}
 emit(){this.onState(this.state());}
 setSync(value){this.sync={...value};this.emit();}
 async raw(method,endpoint,body,bearer,{signal}={}){const controller=new AbortController(),cancel=()=>controller.abort();if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});this.requests.add(controller);try{return await this.transport({origin:this.origin,pathname:'/v1/accounts'+endpoint,method,body,bearer,signal:controller.signal,allowLoopback:this.allowLoopback});}finally{this.requests.delete(controller);signal?.removeEventListener('abort',cancel);}}
 async challenge(action,{id,profile,registrationId}={}){
  const identity=await this.getIdentity();this.deviceName=identity.identity.name;
  const request={action,identity:identity.identity,encryptionKey:identity.encryptionKey,...(id?{accountId:id}:{}),...(profile?{profile}:{}),...(registrationId?{registrationId}:{})};
  const challenge=await this.raw('POST','/challenge',request),hash=proof.authChallengeTranscript(challenge);
  if(challenge.action!==action||challenge.issuerKeyId!==proof.publicKey(this.serverPublicKey).keyId||!equal(challenge.identity,identity.identity)||challenge.encryptionKey!==identity.encryptionKey||challenge.accountId!==(id||null)||!equal(challenge.profile,profile||null)||challenge.expiresAt<=this.now()||challenge.issuedAt>this.now()+60000||challenge.registrationId!==(registrationId||null))throw failure('ACCOUNT_PROOF_INVALID','Некорректный запрос подписи Mouse ID.');
  return{identity,challengeId:challenge.challengeId,signature:identity.sign(hash).signature};
 }
 serializeStorage(callback){const pending=this.storageQueue.then(callback);this.storageQueue=pending.catch(()=>{});return pending;}
 async persist({clearSignoutIntent=false,keychainWrite=false,guard=()=>{}}={}){
  if(!this.record||!this.tokens)throw failure('ACCOUNT_SESSION','Нет сессии Mouse ID.');
  const t=this.tokens,secret=JSON.stringify({accessToken:t.accessToken,refreshToken:t.refreshToken,accessExpiresAt:t.accessExpiresAt,refreshExpiresAt:t.refreshExpiresAt,
   ...(this.recoveryPending&&this.recoveryKey?{pendingRecoveryCode:this.recoveryKey,pendingRegistration:this.activationRegistration}:{})}),serial=this.logoutSerial,touch=keychainWrite===true,wasTouch=this.touchIdEnabled;let saved={...this.record,v:1,storage:touch?'keychain':'os',recoveryPending:this.recoveryPending};delete saved.ciphertext;
  return this.serializeStorage(async()=>{
   guard();
   if(serial!==this.logoutSerial)throw failure('ACCOUNT_CANCELLED','Действие отменено.');
   if(touch)await this.keychain.put(saved.account.id,secret);
   else{const encrypted=await this.protect(secret);if(!Buffer.isBuffer(encrypted)||!encrypted.length)throw failure('ACCOUNT_STORAGE','Защищённое хранилище Mouse ID недоступно.');saved.ciphertext=encrypted.toString('base64');}
   guard();if(serial!==this.logoutSerial)throw failure('ACCOUNT_CANCELLED','Действие отменено.');
   await writePrivateJSON(this.filename,saved,{guard});
   if(serial!==this.logoutSerial)throw failure('ACCOUNT_CANCELLED','Действие отменено.');
   // Only a new password/recovery/registration proof may remove a previous
   // sign-out intent, and only after its replacement protected session is durable.
   if(clearSignoutIntent){await fs.unlink(this.signoutFile).catch(error=>{if(error.code!=='ENOENT')throw error;});await syncDirectory(this.directory);}
   if(serial!==this.logoutSerial)throw failure('ACCOUNT_CANCELLED','Действие отменено.');this.record=saved;this.touchIdEnabled=touch;
   // Network persistence never invokes the biometric keychain write API.
   // A legacy secret can migrate only when it is already legitimately present
   // in memory (an explicit unlock/login); startup never reads that keychain.
   if(wasTouch&&!touch)await this.keychain?.remove(saved.account.id).catch(()=>{});
  });
 }
 async accept(value,{identity,expectedId,recovery=false,registration=false,preserveRecovery=false,persist=true,clearSignoutIntent=false,serial=this.logoutSerial}={}){
  const tokens=this.tokenValue(value),claims=this.verifyOwn(value,identity||await this.getIdentity());if(claims.accountId===1||(expectedId&&claims.accountId!==expectedId))throw failure('ACCOUNT_PROOF_INVALID','Сервер вернул другой Mouse ID.');
  if(serial!==this.logoutSerial)throw failure('ACCOUNT_CANCELLED','Действие отменено.');
  if(recovery&&!TOKEN.test(value.recoveryCode))throw failure('ACCOUNT_RESPONSE','Сервис не вернул код восстановления.');
  this.tokens=tokens;this.record={v:1,account:clone(value.account),certificate:clone(value.certificate),storage:this.touchIdEnabled?'keychain':'os'};this.phase='authenticated';
  if(recovery){this.recoveryKey=value.recoveryCode;this.recoveryPending=true;this.activationRegistration=registration;}
  else if(!preserveRecovery){this.recoveryKey=null;this.recoveryPending=false;this.activationRegistration=false;}
  if(persist){await this.persist({clearSignoutIntent});await this.serializeStorage(async()=>{if(serial!==this.logoutSerial)throw failure('ACCOUNT_CANCELLED','Действие отменено.');await fs.unlink(this.rejectedFile).catch(error=>{if(error.code!=='ENOENT')throw error;});await syncDirectory(this.directory);});}if(serial!==this.logoutSerial)throw failure('ACCOUNT_CANCELLED','Действие отменено.');this.sessionIssue='';this.restoreError=null;this.initializationError=null;this.ready=Promise.resolve();this.emit();return this.state();
 }
 async rejectSession(error,serial,id,expectedTokens){
  if(serial!==this.logoutSerial||this.record?.account?.id!==id||this.tokens!==expectedTokens)return;
  const digest=sessionDigest(this.record);this.tokens=null;this.sessionIssue='authentication';this.restoreError=error;this.emit();
  // A definitive server rejection must not be forgotten by a cold/offline
  // restart. Keep the encrypted session and all profile data for recovery;
  // bind this fence to precisely that record so a newer login is unaffected.
  await this.serializeStorage(async()=>{if(serial!==this.logoutSerial||this.record?.account?.id!==id||sessionDigest(this.record)!==digest)return;await writePrivateJSON(this.rejectedFile,{v:1,accountId:id,digest,at:this.now()});});
 }
 async refresh(){
  if(this.refreshing)return this.refreshing;if(!this.tokens||!this.record)throw failure('AUTH_REQUIRED',messages.AUTH_REQUIRED,401);
  const epoch=this.epoch,serial=this.logoutSerial,id=this.record.account.id,tokens=this.tokens;
  this.refreshing=(async()=>{const signed=await this.challenge('refresh',{id});const value=await this.raw('POST','/refresh',{challengeId:signed.challengeId,signature:signed.signature,refreshToken:tokens.refreshToken});
   // An explicit login/recovery may replace this device's session while its
   // earlier successful refresh is still in transit. Never overwrite that
   // newer family, even when the account ID and logout epoch are unchanged.
   if(epoch!==this.epoch||serial!==this.logoutSerial||this.record?.account?.id!==id||this.tokens?.refreshToken!==tokens.refreshToken){await this.raw('POST','/logout',{},value.accessToken).catch(()=>{});throw failure('ACCOUNT_CANCELLED','Действие отменено.');}await this.accept(value,{identity:signed.identity,expectedId:id,serial,preserveRecovery:true});return this.state();
  })().catch(async error=>{if(error.status===401)await this.rejectSession(error,serial,id,tokens);if(serial===this.logoutSerial&&this.record?.account?.id===id&&(!this.tokens||this.tokens===tokens)){this.restoreError=error;this.emit();}throw error;}).finally(()=>{this.refreshing=null;});return this.refreshing;
 }
 async request(method,endpoint,body,{expectedAccountId,signal}={}){
  await this.ready;if(!this.configured())throw failure('ACCOUNT_UNAVAILABLE','Mouse ID пока недоступен.');if(!this.canUse())throw failure('ACCOUNT_PRIVATE','Mouse ID недоступен в этом режиме.');if(!this.tokens)throw failure('AUTH_REQUIRED',messages.AUTH_REQUIRED,401);
  const serial=this.logoutSerial,id=this.record?.account?.id;
  const current=()=>{if(signal?.aborted||serial!==this.logoutSerial||this.record?.account?.id!==id||!this.tokens||expectedAccountId!==undefined&&id!==expectedAccountId||!this.canUse())throw failure('ACCOUNT_CANCELLED','Действие отменено.');};current();
  if(this.tokens.accessExpiresAt<=this.now()+30000)await abortable(this.refresh(),signal);current();
  const tokens=this.tokens;
  try{const value=await this.raw(method,endpoint,body,tokens.accessToken,{signal});current();return value;}
  catch(error){
   if(error.status!==401)throw error;current();
   // A committed refresh whose response was lost invalidates the old access
   // token while its local deadline is still fresh. Prove device possession
   // once before treating that stale bearer as a rejected device session.
   // A separate login has a different family; an older request must not use
   // or reject it. Concurrent refreshes in this family share refresh().
   if(this.tokens.refreshToken!==tokens.refreshToken)throw error;
   if(this.tokens===tokens){try{await abortable(this.refresh(),signal);}catch(refreshError){throw refreshError.status===401?error:refreshError;}}current();
   const retryTokens=this.tokens;if(retryTokens.refreshToken!==tokens.refreshToken)throw error;
   try{const value=await this.raw(method,endpoint,body,retryTokens.accessToken,{signal});current();return value;}
   catch(retryError){if(retryError.status===401){current();await this.rejectSession(retryError,serial,id,retryTokens);}throw retryError;}
  }
 }
 // Background/manual synchronization also refreshes signed presentation from
 // another device. startupAccess() stays entirely local and never waits here.
 async restore(){await this.ready;if(this.tokens){try{await this.refresh();}catch{} }return this.state();}
 async startupAccess(activeId,{retry=false}={}){
  if(activeId!==null)accountId(activeId);
  const serial=this.logoutSerial,epoch=this.epoch;
  const decision=(allowed,reason,retryable=false)=>({allowed,accountId:activeId,reason,retryable,offline:networkFailure(this.restoreError)});
  // Local ownership is independent of an online session. This path never
  // contacts the service or opens a biometric/password prompt at startup.
  if(activeId===null)return decision(true,'guest');
  if(retry&&(this.initializationError||this.sessionIssue==='storage')){
   this.initializationError=null;this.sessionIssue='';this.restoreError=null;this.startupAttempted=false;
   this.ready=this.initialize().catch(error=>{this.initializationError=error;throw error;});this.ready.catch(()=>{});
  }
  try{await this.ready;}catch{return this.initializationError?.code==='ACCOUNT_PROOF_INVALID'?decision(false,'authentication'):decision(false,'storage',true);}
  if(serial!==this.logoutSerial||epoch!==this.epoch)return decision(false,'authentication');
  if(this.record?.account?.id!==activeId)return decision(false,this.record?'mismatch':'authentication');
  return this.localIdentity()?.accountId===activeId?decision(true,'verified'):decision(false,'authentication');
 }
 async unlockStoredSession(){
  await this.ready;if(!this.canUse())throw failure('ACCOUNT_PRIVATE','Mouse ID недоступен в этом режиме.');
  if(!this.touchIdEnabled||!this.record||!this.touchAvailable())throw failure('MOUSE_TOUCH_ID_UNAVAILABLE','Touch ID недоступен.');
  const serial=this.logoutSerial,epoch=this.epoch,id=this.record.account.id,secret=await this.keychain.get(id);
  if(serial!==this.logoutSerial||epoch!==this.epoch||this.record?.account?.id!==id)throw failure('ACCOUNT_CANCELLED','Действие отменено.');
  if(!secret)throw failure('ACCOUNT_SESSION','Войдите с паролем и включите Touch ID заново.');
  this.tokens=this.tokenValue(JSON.parse(secret),{allowExpired:true});this.restoreRecovery(this.tokens);
  this.phase='authenticated';
  await this.persist();
  await this.refresh();if(serial!==this.logoutSerial||epoch!==this.epoch||this.record?.account?.id!==id)throw failure('ACCOUNT_CANCELLED','Действие отменено.');
  return this.state();
 }
 // A native-only reauthentication for local-vault binding. It does not activate
 // another profile, disclose tokens, or call the general post-login hook.
 async verifyPassword(password,{expectedAccountId,guard=()=>{}}={}){
  await this.ready;guard();
  if(!this.canUse()||!this.configured())throw failure('ACCOUNT_PRIVATE','Mouse ID недоступен в этом режиме.');
  const id=accountId(expectedAccountId);
  if(this.record?.account?.id!==id||!this.tokens)throw failure('AUTH_REQUIRED',messages.AUTH_REQUIRED,401);
  if(this.busy||this.loggingOut)throw failure('ACCOUNT_BUSY','Дождитесь предыдущего действия Mouse ID.');
  const normalized=typeof password==='string'?password.normalize('NFC'):'';
  if([...normalized].length<15||[...normalized].length>128||normalized.includes('\0'))throw failure('INVALID_PASSWORD',messages.INVALID_PASSWORD);
  const epoch=this.epoch,serial=this.logoutSerial;
  const current=()=>{guard();if(epoch!==this.epoch||serial!==this.logoutSerial||this.record?.account?.id!==id||!this.canUse())throw failure('ACCOUNT_CANCELLED','Действие отменено.');};
  this.busy=true;this.emit();
  try{
   const signed=await this.challenge('login',{id});current();
   const request={challengeId:signed.challengeId,signature:signed.signature,password:normalized};let value;
   try{value=await this.raw('POST','/login',request);}finally{delete request.password;}
   try{current();}catch(error){await this.raw('POST','/logout',{},value.accessToken).catch(()=>{});throw error;}
   await this.accept(value,{identity:signed.identity,expectedId:id,serial,preserveRecovery:true});current();
   return{accountId:id};
  }finally{this.busy=false;this.emit();}
 }
 async operation(action,payload={},localProfile={}){
  if(action==='cancel'){this.epoch++;return this.state();}
  if(action==='logout')return this.logout();
  try{await this.ready;}catch(error){if(!['state','login','recover'].includes(action))throw error;}
  if(action==='state')return this.state();
  if(action==='benefits'){
    const id=this.snapshot()?.accountId;
    if(!id||!this.canUse()||id===1)throw failure('AUTH_REQUIRED',messages.AUTH_REQUIRED);
    const reply=await this.request('GET','/benefits',undefined,{expectedAccountId:id});
    if(reply.id!==id||this.snapshot()?.accountId!==id)throw failure('AUTH_REQUIRED',messages.AUTH_REQUIRED);
    return reply;
  }
  if(!this.canUse())throw failure('ACCOUNT_PRIVATE','Mouse ID недоступен в инкогнито или при завершении работы.');
  if(!this.configured())throw failure('ACCOUNT_UNAVAILABLE','Сервис Mouse ID ещё не подключён.');
  if(this.busy||this.loggingOut)throw failure('ACCOUNT_BUSY','Дождитесь предыдущего действия Mouse ID.');
  this.busy=true;const epoch=this.epoch,serial=this.logoutSerial;this.emit();
  try{
   if(action==='devices'){const value=await this.request('GET','/devices');return value;}
   if(action==='revoke-device'){if(typeof payload.deviceId!=='string'||!/^([a-f0-9]{32})$/.test(payload.deviceId))throw Error('Некорректное устройство');const value=await this.request('DELETE','/devices/'+payload.deviceId);const own=await this.getIdentity();if(payload.deviceId===own.identity.deviceId)return this.logout();return value;}
   if(action==='set-touch-id'){
    if(typeof payload.enabled!=='boolean')throw Error('Некорректная настройка Touch ID');if(!this.tokens||!this.record)throw failure('AUTH_REQUIRED',messages.AUTH_REQUIRED);
    if(payload.enabled){if(!this.touchAvailable())throw failure('MOUSE_TOUCH_ID_UNAVAILABLE','Touch ID недоступен на этом устройстве или в этой сборке.');this.touchIdEnabled=true;try{await this.persist({keychainWrite:true});}catch(error){if(serial===this.logoutSerial)this.touchIdEnabled=false;this.touchIdFailed=true;throw error;}}
    else{const id=this.record.account.id;this.touchIdEnabled=false;await this.persist();await this.serializeStorage(()=>this.keychain?.remove(id));}this.emit();return this.state();
   }
   if(action==='ack-recovery'){if(!this.recoveryPending||!this.recoveryKey)throw failure('ACCOUNT_RECOVERY','Код уже подтверждён.');const registration=this.activationRegistration;this.recoveryKey=null;this.recoveryPending=false;this.activationRegistration=false;delete this.tokens.pendingRecoveryCode;delete this.tokens.pendingRegistration;await this.persist();await this.serializeStorage(()=>fs.unlink(this.registrationFile).catch(e=>{if(e.code!=='ENOENT')throw e;}));if(serial!==this.logoutSerial)throw failure('ACCOUNT_CANCELLED','Действие отменено.');await this.onActivate(this.record.account.id,{registration});this.emit();return this.state();}
   if(action==='unlock'&&payload.touchId){
    await this.unlockStoredSession();if(epoch!==this.epoch)throw failure('ACCOUNT_CANCELLED','Действие отменено.');if(!this.recoveryPending)await this.onActivate(this.record.account.id,{registration:false});return this.state();
   }
   if(!['register','login','unlock','recover'].includes(action))throw failure('ACCOUNT_ACTION','Неизвестное действие Mouse ID.');
   const password=String(payload.password||'').normalize('NFC');if([...password].length<15||[...password].length>128)throw failure('INVALID_PASSWORD',messages.INVALID_PASSWORD);
   const registration=action==='register',recovery=action==='recover',id=registration?null:accountId(action==='unlock'?this.record?.account?.id:Number(payload.accountId));
   if(id===1||Object.hasOwn(payload,'ownerActivationCode')||Object.hasOwn(payload,'ownerBootstrapSecret'))throw failure('AUTH_FAILED',messages.AUTH_FAILED);
   await this.beforeAuthenticate(id,{registration,recovery});
   let registrationId,profile;
   if(registration){
    const pending=await readPrivateJSON(this.registrationFile,4096);registrationId=TOKEN.test(pending?.registrationId)?pending.registrationId:randomBytes(32).toString('base64url');
    profile={name:profileName(payload.name),avatarHash:avatarHash(localProfile.avatar??null)};await this.serializeStorage(async()=>{if(serial!==this.logoutSerial)throw failure('ACCOUNT_CANCELLED','Действие отменено.');await writePrivateJSON(this.registrationFile,{v:1,registrationId});});
   }
   const operation=registration?'register':recovery?'recover':'login';
   const signed=await this.challenge(operation,{id,profile,registrationId});
   if(epoch!==this.epoch)throw failure('ACCOUNT_CANCELLED','Действие отменено.');
   const request={challengeId:signed.challengeId,signature:signed.signature,...(recovery?{recoveryCode:payload.recoveryKey,newPassword:password}:{password}),...(registration?{avatar:localProfile.avatar??null}:{})};
   const value=await this.raw('POST','/'+operation,request);
   if(serial!==this.logoutSerial||epoch!==this.epoch&&!registration&&!recovery){await this.raw('POST','/logout',{},value.accessToken).catch(()=>{});throw failure('ACCOUNT_CANCELLED','Действие отменено.');}
   // A registration that completed while its panel closed remains pending
   // acknowledgement; its new ID/recovery key are not silently abandoned.
   await this.accept(value,{identity:signed.identity,expectedId:id,recovery:registration||recovery,registration,clearSignoutIntent:true,serial});
   await this.onPrepareActivation(this.record.account.id,{registration,recovery});
   // No account password is persisted. The local vault consumes it while this
   // verified login is still in memory, after its live directory is bound.
   await this.onPasswordAuthenticated({accountId:this.record.account.id,password,registration,recovery});
   if(serial!==this.logoutSerial||!this.canUse()||epoch!==this.epoch&&!registration&&!recovery)throw failure('ACCOUNT_CANCELLED','Действие отменено.');
   if(!this.recoveryPending)await this.onActivate(this.record.account.id,{registration:false});
   return{state:this.state(),...(this.recoveryKey?{recoveryKey:this.recoveryKey}:{})};
  }finally{this.busy=false;this.emit();}
 }
 async updateProfile(value){const serial=this.logoutSerial,id=this.record?.account?.id,response=await this.request('PUT','/profile',{name:profileName(value.name),avatar:value.avatar??null},{expectedAccountId:id});const claims=this.verifyOwn(response,await this.getIdentity());if(claims.accountId!==id||response.account.id!==id)throw failure('ACCOUNT_PROOF_INVALID','Сервер вернул другой Mouse ID.');if(serial!==this.logoutSerial||this.record?.account?.id!==id)throw failure('ACCOUNT_CANCELLED','Действие отменено.');this.record={...this.record,account:clone(response.account),certificate:clone(response.certificate)};await this.persist();this.emit();return this.state();}
 async selectAvatarPreset(presetId,{expectedAvatarHash}={}){
  if(typeof presetId!=='string'||!/^mouse-[mf]\d{2}-[a-z]+$/.test(presetId)||!/^[a-f0-9]{64}$/.test(expectedAvatarHash||''))throw failure('AVATAR_PRESET_INVALID',messages.AVATAR_PRESET_INVALID);
  if(this.busy||this.loggingOut)throw failure('ACCOUNT_BUSY','Дождитесь предыдущего действия Mouse ID.');
  const epoch=this.epoch,serial=this.logoutSerial,id=this.record?.account?.id;
  if(!Number.isSafeInteger(id)||!this.snapshot())throw failure('AUTH_REQUIRED',messages.AUTH_REQUIRED,401);
  const current=()=>{if(epoch!==this.epoch||serial!==this.logoutSerial||this.record?.account?.id!==id||!this.canUse())throw failure('ACCOUNT_CANCELLED','Действие отменено.');};current();
  const response=await this.request('PUT','/profile/avatar-preset',{presetId},{expectedAccountId:id});current();
  const identity=await this.getIdentity();current();const claims=this.verifyOwn(response,identity);
  if(claims.accountId!==id||response.account.id!==id||claims.avatarHash!==expectedAvatarHash)throw failure('ACCOUNT_PROOF_INVALID','Сервис вернул другого Мауса или другой Mouse ID.');
  const previous=this.record;this.record={...previous,account:clone(response.account),certificate:clone(response.certificate)};
  try{await this.persist({guard:current});current();}catch(error){if(serial===this.logoutSerial&&this.record?.account?.id===id)this.record=previous;throw error;}
  this.emit();return this.snapshot();
 }
 async logout(){if(this.loggingOut)return this.loggingOut;this.loggingOut=this.performLogout().finally(()=>{this.loggingOut=null;});return this.loggingOut;}
 async performLogout(){
  await this.ready.catch(()=>{});
  // A document-save/final-sync gate can take seconds. Invalidate older auth
  // responses before entering it so they cannot activate/relaunch a profile
  // while logout is pending. A cancelled gate keeps the current credentials.
  this.epoch++;this.logoutSerial++;this.invalidateConnections();this.connectionPresence=null;for(const c of this.requests)c.abort();
  if(await this.beforeLogout()===false)throw failure('ACCOUNT_CANCELLED','Выход отменён.');
  const token=this.tokens?.accessToken,id=this.record?.account?.id,removeKeychain=this.touchIdEnabled||this.record?.storage==='keychain';
  // Keep authentication intact if neither durable intent nor durable deletion
  // can be established. The caller must treat this as a cancelled logout.
  await this.serializeStorage(async()=>{
   try{await writePrivateJSON(this.signoutFile,{v:1,signedOutAt:this.now()});}
   catch{try{await fs.unlink(this.filename).catch(error=>{if(error.code!=='ENOENT')throw error;});await syncDirectory(this.directory);}
    catch{throw failure('ACCOUNT_SIGNOUT_BLOCKED','Не удалось сохранить выход из Mouse ID. Аккаунт остаётся открыт. Проверьте доступ к папке профиля и повторите выход.');}}
  });
  this.tokens=null;this.record=null;this.phase='guest';this.recoveryKey=null;this.recoveryPending=false;this.activationRegistration=false;this.touchIdEnabled=false;this.sync={phase:'idle',lastSyncedAt:null,error:''};
  // Clearing local credentials is unconditional even when the network is down.
  let storageFailure;
  await this.serializeStorage(async()=>{
   for(const filename of [this.filename,this.registrationFile])await fs.unlink(filename).catch(e=>{if(e.code!=='ENOENT')storageFailure=e;});
   if(id&&removeKeychain)await this.keychain?.remove(id).catch(()=>{this.touchIdFailed=true;});
  });
  this.emit();
  // onLogout may relaunch the app, whose shutdown aborts native requests. Give
  // an online server a bounded chance to revoke before that callback, while an
  // offline server can never hold the cleared local profile open indefinitely.
  try{
   if(token){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),2500);timer.unref?.();
    try{await abortable(this.raw('POST','/logout',{},token,{signal:controller.signal}),controller.signal);}catch{}finally{clearTimeout(timer);}
   }
  }finally{await this.onLogout();}
  if(storageFailure)throw failure('ACCOUNT_STORAGE','Не удалось удалить локальную запись входа. Перезапустите Mouse после проверки доступа к профилю.');return this.state();
 }
 async devices(id){accountId(id);return this.request('GET','/flash/devices/'+id);}
 connectionScope(){return[this.epoch,this.logoutSerial,this.phase,this.record?.account?.id||0,this.record?.certificate?.claims?.deviceId||''].join(':');}
 invalidateConnections(){this.connectionRevision=(this.connectionRevision||0)+1;this.connectionRead=null;}
 async presence(value={}){
  if(!this.canUse())throw failure('ACCOUNT_PRIVATE','Mouse ID недоступен в этом режиме.');
  const scope=this.connectionScope(),key=scope+':'+JSON.stringify(value),previous=this.connectionPresence;
  if(previous?.key===key&&(previous.pending||this.now()-previous.at<30000))return clone(await previous.promise);
  const state={key,pending:true,at:this.now()},promise=this.request('PUT','/flash/presence',value).then(result=>{if(scope!==this.connectionScope())throw failure('ACCOUNT_CANCELLED','Действие отменено.');state.pending=false;state.at=this.now();return result;}).catch(error=>{if(this.connectionPresence===state)this.connectionPresence=null;throw error;});
  state.promise=promise;this.connectionPresence=state;return clone(await promise);
 }
 async sendInvitation(value){return this.request('POST','/flash/invitations',value);}
 async invitations(){return this.request('GET','/flash/invitations');}
 async createConnectionRequest(value){this.invalidateConnections();try{return await this.request('POST','/connections/requests',value);}finally{this.invalidateConnections();}}
 async connectionRequests(){
  if(!this.canUse())throw failure('ACCOUNT_PRIVATE','Mouse ID недоступен в этом режиме.');
  const scope=this.connectionScope(),revision=this.connectionRevision||0,previous=this.connectionRead;
  if(previous?.scope===scope&&previous.revision===revision&&(previous.pending||this.now()-previous.at<2000))return clone(await previous.promise);
  const state={scope,revision,pending:true,at:this.now()},promise=this.request('GET','/connections/requests').then(async value=>{
   if(scope!==this.connectionScope())throw failure('ACCOUNT_CANCELLED','Действие отменено.');
   if(revision!==(this.connectionRevision||0))return this.connectionRequests();
   state.pending=false;state.at=this.now();return value;
  }).catch(error=>{if(this.connectionRead===state)this.connectionRead=null;throw error;});
  state.promise=promise;this.connectionRead=state;return clone(await promise);
 }
 async connectionRequest(id){if(!/^[A-Za-z0-9_-]{43}$/.test(id))throw failure('ACCOUNT_REQUEST','Некорректное подключение.');return this.request('GET','/connections/requests/'+id);}
 async decideConnectionRequest(id,value){if(!/^[A-Za-z0-9_-]{43}$/.test(id))throw failure('ACCOUNT_REQUEST','Некорректное подключение.');this.invalidateConnections();try{return await this.request('POST','/connections/requests/'+id+'/decision',value);}finally{this.invalidateConnections();}}
 async cancelConnectionRequest(id){if(!/^[A-Za-z0-9_-]{43}$/.test(id))throw failure('ACCOUNT_REQUEST','Некорректное подключение.');this.invalidateConnections();try{return await this.request('POST','/connections/requests/'+id+'/cancel',{});}finally{this.invalidateConnections();}}
 dispose(){this.epoch++;this.invalidateConnections();this.connectionPresence=null;for(const c of this.requests)c.abort();this.tokens=null;this.recoveryKey=null;}
}
function clone(value){return structuredClone(value);}
function networkFailure(error){return !!error&&(['ACCOUNT_NETWORK','ACCOUNT_TIMEOUT','SERVICE_BUSY','AUTH_BUSY','RATE_LIMITED'].includes(error.code)||error.status>=500);}
function sessionDigest(record){return createHash('sha256').update(JSON.stringify({accountId:record.account.id,storage:record.storage,ciphertext:record.ciphertext||null,certificate:record.certificate})).digest('hex');}
async function syncDirectory(directory){
 if(process.platform==='win32'){
  // Windows does not permit directory fsync via fs.open. File content was
  // already persisted before rename/unlink; reject a substituted directory.
  const stat=await fs.lstat(directory);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw failure('ACCOUNT_STORAGE','Недоступно хранилище Mouse ID.');
  return;
 }
 const handle=await fs.open(directory,'r');
 try{await handle.sync();}finally{await handle.close();}
}
function abortable(promise,signal){
 if(!signal)return promise;if(signal.aborted){promise.catch(()=>{});return Promise.reject(failure('ACCOUNT_CANCELLED','Действие отменено.'));}
 return new Promise((resolve,reject)=>{const cancel=()=>reject(failure('ACCOUNT_CANCELLED','Действие отменено.'));signal.addEventListener('abort',cancel,{once:true});promise.then(resolve,reject).finally(()=>signal.removeEventListener('abort',cancel)).catch(()=>{});});
}
module.exports={MouseAccountClient,nativeJSON};
