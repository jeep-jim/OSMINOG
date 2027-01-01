'use strict';
// This object lives in the trusted main process only. Control never calls
// accept(), selects a workspace, touches the vault, or obtains a refresh token.
const {createPrivateKey,sign} = require('node:crypto');
const {performance} = require('node:perf_hooks');
const token = /^[\w-]{43}$/;
const fail = () => { throw Error('Проверь данные входа и попробуй ещё раз.'); };
function keyProof(key,id) {
  if(typeof key!=='string'||!token.test(key)||!token.test(id)) fail();
  const raw=Buffer.from(key,'base64url');
  const der=Buffer.concat([Buffer.from('302e020100300506032b657004220420','hex'),raw]);
  try {
    if(raw.length!==32||raw.toString('base64url')!==key) fail();
    const privateKey=createPrivateKey({format:'der',type:'pkcs8',key:der});
    return sign(null,Buffer.from('MouseControl/v1:'+id),privateKey).toString('base64');
  } finally { raw.fill(0);der.fill(0); }
}
const routes=new Map([['control-renew',['POST','/renew']],['control-regions',['POST','/regions']],
  ['control-overview',['GET','/overview']],['control-dashboard',['GET','/dashboard']],
  ['control-user',['POST','/user']],['control-operate',['POST','/operate']],
  ['control-profile',['PUT','/profile']],['control-revoke-others',['POST','/revoke-others']]
]);
const readActions=new Set(['control-dashboard','control-overview','control-user','control-tiles']);
const ended=()=>Error('Сеанс завершён. Войди снова.');
class ControlClient {
  #session=null;
  #epoch=0;
  constructor(account,{allowed=()=>true,published=()=>{}}={}) {
    this.account=account;this.allowed=allowed;this.published=published;
  }
  available(){return this.allowed()&&this.account.canUse()&&this.account.configured()&&!this.account.loggingOut;}
  ownerActive(){return this.#session?.role==='owner'&&this.current(this.#session)}
  current(session){
    return this.available()&&performance.now()<session.deadline&&
      (session.role!=='viewer'||this.account.localIdentity()?.accountId===session.id&&this.account.logoutSerial===session.serial);
  }
  revoke(bearer){
    if(bearer) void this.account.raw('POST','/control/logout',{},bearer).catch(()=>{});
  }
  close(){
    this.#epoch++;
    const previous=this.#session;this.#session=null;
    if(previous){clearTimeout(previous.timer);this.revoke(previous.token);}
    return {ok:true};
  }
  async login(payload){
    this.close();
    const epoch=this.#epoch,start=performance.now();
    let reply;
    try {
      if(payload.id!==1||typeof payload.password!=='string'||payload.password.length<15||payload.password.length>256||
        typeof payload.key!=='string'||!token.test(payload.key)||!this.available()) fail();
      const {challengeId,signature}=await this.account.challenge('login',{id:1});
      if(epoch!==this.#epoch||!this.available()) fail();
      const keySignature=keyProof(payload.key,challengeId);
      const request={challengeId,signature,keySignature,password:payload.password};
      try {reply=await this.account.raw('POST','/control/login',request);} finally {delete request.password;}
      const d=reply?.dashboard;
      if(!token.test(reply?.accessToken)||d?.accountId!==1||d.role!==undefined&&d.role!=='owner'||epoch!==this.#epoch||!this.available()) fail();
      const ttl=d.expiresAt-d.serverTime;
      const deadline=start+ttl;
      if(!Number.isSafeInteger(ttl)||ttl>300000||deadline<=performance.now()) fail();
      const timer=setTimeout(()=>this.close(),deadline-performance.now());timer.unref?.();
      this.#session={role:'owner',token:reply.accessToken,timer,deadline};
      return {...d,role:'owner'};
    } catch(error) {
      if(token.test(reply?.accessToken))this.revoke(reply.accessToken);
      if(error?.status===429)throw Error('Слишком много попыток. Попробуй позже.');
      fail();
    }
  }
  async viewLogin(payload){
    this.close();
    const epoch=this.#epoch,start=performance.now(),id=this.account.localIdentity()?.accountId,serial=this.account.logoutSerial;
    if(Object.keys(payload).length||!Number.isSafeInteger(id)||id<2||!this.available())throw ended();
    try {
      const d=await this.account.request('GET','/control-view/dashboard',undefined,{expectedAccountId:id});
      const ttl=d?.expiresAt-d?.serverTime,deadline=start+ttl;
      if(d?.accountId!==1||d.role!=='viewer'||d.viewerId!==id||!Number.isSafeInteger(ttl)||ttl>300000||
        deadline<=performance.now()||epoch!==this.#epoch||!this.available()||this.account.localIdentity()?.accountId!==id||this.account.logoutSerial!==serial)throw ended();
      const timer=setTimeout(()=>this.close(),deadline-performance.now());timer.unref?.();
      this.#session={role:'viewer',id,serial,timer,deadline};
      return d;
    } catch(e) {
      if(e.status===401||e.status===403)throw Error('Доступ к просмотру панели не предоставлен или отозван.');
      throw Error('Не удалось открыть просмотр панели. Попробуй ещё раз.');
    }
  }
  async run(action,payload={}){
    if(action==='control-logout')return this.close();
    if(action==='control-login')return this.login(payload);
    if(action==='control-view-login')return this.viewLogin(payload);
    const current=this.#session;
    if(!current||!this.current(current)){this.close();throw ended();}
    if(current.role==='viewer'&&!readActions.has(action))throw Error('Доступен только просмотр панели. Изменения разрешены владельцу.');
    let route=routes.get(action),body=payload;
    if(action==='control-tiles'||action==='control-edit'){
      const {country,...args}=payload;
      if(typeof country!=='string'||!/^(\*|[A-Z]{2})$/.test(country))fail();
      route=[action==='control-tiles'?'GET':'PUT','/recommendations/'+(country==='*'?'global':country.toLowerCase())];
      body=args;
    }
    if(!route)fail();
    const [method,path]=route,started=performance.now();
    try {
      const value=current.role==='viewer'
        ?await this.account.request(method,'/control-view'+path,method==='GET'?undefined:body,{expectedAccountId:current.id})
        :await this.account.raw(method,'/control'+path,method==='GET'?undefined:body,current.token);
      if(this.#session!==current||!this.current(current))throw ended();
      if(action==='control-renew'){
        const ttl=value?.expiresAt-value?.serverTime,deadline=started+ttl;
        if(value?.accountId!==1||value.role!=='owner'||!Number.isSafeInteger(ttl)||ttl>300000||deadline<=performance.now())throw ended();
        clearTimeout(current.timer);current.deadline=deadline;
        current.timer=setTimeout(()=>{if(this.#session===current)this.close();},deadline-performance.now());current.timer.unref?.();
      }
      if(action==='control-regions'&&body.publish||action==='control-edit'&&['publish','inherit','rollback'].includes(body.action)){
        void Promise.resolve().then(()=>this.published()).catch(()=>{});
      }
      return value;
    } catch(e) {
      if(this.#session!==current||!this.current(current)){if(this.#session===current)this.close();throw ended();}
      if(e.status===401||e.status===403){if(current===this.#session)this.close();throw ended();}
      if(e.status===409)throw Error('Данные изменились или операция недоступна. Обнови сведения.');
      if(e.status===404)throw Error('Такой Mouse ID не найден.');
      if(e.status===400)throw Error('Проверь поля и формат данных.');
      if(e.status===429)throw Error('Слишком много запросов. Попробуй позже.');
      if(e.status>=500)throw Error('Сервис временно недоступен. Попробуй обновить данные позже.');
      if(e.code==='ACCOUNT_TIMEOUT')throw Error('Сервис не успел ответить. Попробуй обновить данные ещё раз.');
      throw Error('Ответ не получен. Обнови данные перед повтором.');
    }
  }
}
module.exports={ControlClient,keyProof};
