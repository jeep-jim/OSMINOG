'use strict';
// Native main process only. No browser cookie access, renderer tokens or Mouse server.
// https://developers.openai.com/siwc/token-sharing-open-source/sign-in
const crypto = require('node:crypto');
const http = require('node:http');
const path = require('node:path');
const fs = require('node:fs');
const {setTimeout: wait} = require('node:timers/promises');

const issuer = 'https://auth.openai.com';
const authorize = issuer+'/api/accounts/authorize';
const endpoint = issuer+'/api/accounts/oauth/token';
const jwks = issuer+'/.well-known/jwks.json';
const resource = 'https://api.openai.com/v1';
const dynamic = 'dynamic_agent_client';
const permission = 'chatgpt.tokens.use.direct';
const scope = 'openid profile email offline_access resource.invoke '+permission;
const terminal = new Set(['invalid_grant','invalid_refresh_token','token_expired',
  'refresh_token_expired','refresh_token_invalidated','refresh_token_reused']);
const random = () => crypto.randomBytes(32).toString('base64url');
const digest = data => crypto.createHash('sha256').update(data).digest();
const opaque = value => typeof value==='string' && /^[!-~]{1,32768}$/.test(value);
const issued = id => typeof id==='string' && /^[A-Za-z0-9._~-]{1,256}$/.test(id) && id!==dynamic;

class SignInError extends Error {
  constructor(code){super('ChatGPT '+code);this.code=code;}
}
function check(ok,code='auth'){if(!ok)throw new SignInError(code);}
function errorOf(e,signal){
  if(signal?.aborted)return new SignInError(signal.reason?.name==='TimeoutError'?'timeout':'cancel');
  if(e instanceof SignInError)return e;
  return new SignInError(e?.name==='TimeoutError'?'timeout':'auth');
}
function canUse(r){return r.scopes.includes(permission)&&r.scopes.includes('resource.invoke');}
function account(r){
  return {id:r.id,label:r.label,signedIn:!!(r.id_token||r.access_token||r.refresh_token),connected:!!(canUse(r)&&r.access_token&&
    (r.expires>Date.now()||r.refresh_token))};
}
function disconnected(r){
  const {id,label,issuer,subject,client_id,welcomed}=r;
  return {id,label,issuer,subject,client_id,welcomed,scopes:[]};
}

function storage(electron){
  const safe=electron.safeStorage, file=path.join(electron.app.getPath('userData'),'mouse-chatgpt-local.bin');
  function guarded(task){
    try{
      check(safe.isEncryptionAvailable() && (process.platform!=='linux'||safe.getSelectedStorageBackend?.()!=='basic_text'),'storage');
      return task();
    }catch{throw new SignInError('storage');}
  }
  function read(){
    return guarded(()=>{
      let data;
      try{data=fs.readFileSync(file);}catch(e){if(e.code==='ENOENT')return null;throw e;}
      const state=JSON.parse(safe.decryptString(data));
      check(/^urn:uuid:[a-f0-9-]{36}$/.test(state.host)&&Array.isArray(state.profiles),'storage');
      return state;
    });
  }
  function save(state){
    guarded(()=>{
      const temporary=file+'.'+random();
      let fd;
      try{
        const data=safe.encryptString(JSON.stringify(state));
        fd=fs.openSync(temporary,'wx',0o600);
        fs.writeFileSync(fd,data);
        fs.fsyncSync(fd);
        fs.closeSync(fd);fd=undefined;
        fs.renameSync(temporary,file);
      }finally{
        if(fd!==undefined)fs.closeSync(fd);
        try{fs.unlinkSync(temporary);}catch{}
      }
    });
  }
  // Serialize refresh, login commits and logout across windows/processes.
  async function edit(signal,fn){
    const lock=file+'.lock', deadline=Date.now()+30000;
    while(true){
      signal.throwIfAborted();
      try{fs.mkdirSync(lock,{mode:0o700});break;}
      catch(e){
        check(e.code==='EEXIST','storage');
        // A stale, empty lock can remain after a crash. Network operations in
        // one transaction have shorter deadlines. Never remove a live lock.
        try{
          const pid=Number(fs.readFileSync(path.join(lock,'pid'),'utf8'));
          if(Number.isSafeInteger(pid)&&pid>0){
            try{process.kill(pid,0);}catch(ex){
              if(ex.code==='ESRCH' && Number(fs.readFileSync(path.join(lock,'pid'),'utf8'))===pid)fs.unlinkSync(path.join(lock,'pid'));
            }
          }
        }catch{}
        try{if(Date.now()-fs.statSync(lock).mtimeMs>2000)fs.rmdirSync(lock);}catch{}
        check(Date.now()<deadline,'storage');
        await wait(50,undefined,{signal});
      }
    }
    try{
      try{fs.writeFileSync(path.join(lock,'pid'),String(process.pid),{flag:'wx',mode:0o600});}
      catch{throw new SignInError('storage');}
      return await fn(read(),save);
    }finally{
      try{fs.unlinkSync(path.join(lock,'pid'));fs.rmdirSync(lock);}catch{}
    }
  }
  return {read,edit};
}

async function request(url,signal,fields){
  const timeout=AbortSignal.timeout(12000);
  const abort=AbortSignal.any([signal,timeout]);
  try{
    const response=await fetch(url,{redirect:'error',credentials:'omit',cache:'no-store',signal:abort,
      ...(fields?{method:'POST',body:new URLSearchParams(fields)}:{})});
    const body=await response.json();
    if(response.status!==200){
      const error=new SignInError('auth');
      const reason=typeof body?.error==='string'?body.error:body?.error?.code;
      if(terminal.has(reason))error.terminal=reason;
      throw error;
    }
    return body;
  }catch(e){throw errorOf(e,abort);}
}

function decode(part){return JSON.parse(Buffer.from(part,'base64url').toString('utf8'));}
async function verifyIdentity(jwt,client,nonce,signal,refresh=false){
  check(opaque(jwt));
  const pieces=jwt.split('.');
  check(pieces.length===3 && pieces.every(p=>/^[A-Za-z0-9_-]+$/.test(p)));
  const [head,body,signature]=pieces;
  const header=decode(head);
  check(header.alg==='RS256' && opaque(header.kid) && !header.crit);
  const keys=(await request(jwks,signal)).keys.filter(k=>k.kid===header.kid&&k.kty==='RSA'&&
    (!k.use||k.use==='sig')&&(!k.alg||k.alg==='RS256'));
  check(keys.length===1);
  const key=crypto.createPublicKey({key:keys[0],format:'jwk'});
  check(key.asymmetricKeyDetails.modulusLength>=2048 &&
    crypto.verify('RSA-SHA256',Buffer.from(head+'.'+body),key,Buffer.from(signature,'base64url')));
  const claims=decode(body);
  const aud=Array.isArray(claims.aud)?claims.aud:[claims.aud];
  const now=Date.now()/1000;
  check(claims.iss===issuer && aud.includes(client) && (aud.length===1||claims.azp===client) &&
    (claims.azp===undefined||claims.azp===client) && opaque(claims.sub) &&
    Number.isSafeInteger(claims.exp)&&claims.exp>now &&
    (claims.nbf===undefined||Number.isSafeInteger(claims.nbf)&&claims.nbf<=now+30) &&
    (claims.iat===undefined||Number.isSafeInteger(claims.iat)&&claims.iat<=now+60) &&
    (refresh&&claims.nonce===undefined || claims.nonce===nonce));
  return claims;
}

function openLogin(shell,host,record,signal,returnToMouse){
  const state=random(), nonce=random(), verifier=random();
  return new Promise((resolve,reject)=>{
    let redirect,finished=false;
    const stop=()=>finish(errorOf(null,signal));
    const server=http.createServer({requestTimeout:8000,headersTimeout:8000},(req,res)=>{
      const headers={'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'",'Referrer-Policy':'no-referrer',
        'X-Content-Type-Options':'nosniff','Connection':'close'};
      try{
        check(!finished&&req.method==='GET'&&req.socket.remoteAddress==='127.0.0.1'&&
          req.headers.host===new URL(redirect).host&&req.url.startsWith('/auth/callback?'));
        const p=new URL(req.url,redirect).searchParams;
        check(p.getAll('state').length===1 && p.get('state')===state);
        const failed='Не удалось завершить вход. Вернитесь в Mouse, чтобы проверить результат.';
        if(p.has('error')){
          if(p.getAll('error').length!==1||!p.get('error')||p.has('code')){
            res.writeHead(200,headers).end(failed);
            return finish(new SignInError('auth'));
          }
          const denied=p.get('error')==='access_denied';
          res.writeHead(200,headers).end(denied?'В доступе отказано. Вернитесь в Mouse.':failed);
          finish(new SignInError(denied?'denied':'auth'));
          returnToMouse();
          return;
        }
        const client=p.get('client_id')??record?.client_id;
        const code=p.get('code');
        if(!issued(client)||record&&record.client_id!==client||p.getAll('client_id').length>1||
           !opaque(code)||p.getAll('code').length!==1){
          res.writeHead(200,headers).end(failed);
          return finish(new SignInError('auth'));
        }
        res.writeHead(200,headers).end('Вернитесь в Mouse, чтобы завершить вход. Пока Mouse проверяет ответ, повторно нажимать «Продолжить с ChatGPT» не нужно.');
        finish(null,{client,code,verifier,redirect,nonce});
        returnToMouse();
      }catch{res.writeHead(400,headers).end('Invalid callback');}
    });
    server.maxConnections=12;
    server.setTimeout(8000,s=>s.destroy());
    function finish(error,result){
      if(finished)return;
      finished=true;
      signal.removeEventListener('abort',stop);
      server.close();
      server.closeAllConnections();
      if(error)reject(error);else resolve(result);
    }
    if(signal.aborted)return stop();
    signal.addEventListener('abort',stop,{once:true});
    server.on('error',()=>finish(new SignInError('auth')));
    server.listen({host:'127.0.0.1',port:0,exclusive:true,signal},()=>{
      if(finished){server.close();return;}
      redirect='http://127.0.0.1:'+server.address().port+'/auth/callback';
      const params=new URLSearchParams({client_id:record?.client_id||dynamic,
        ext_agent_host_id:host,redirect_uri:redirect,response_type:'code',scope,resource,
        state,nonce,code_challenge_method:'S256',code_challenge:digest(verifier).toString('base64url')});
      if(!record)params.set('agent_name_hint','Mouse');
      if(record?.id_token)params.set('id_token_hint',record.id_token);
      if(record?.consentNeeded)params.set('prompt','consent');
      Promise.resolve().then(()=>{signal.throwIfAborted();return shell.openExternal(authorize+'?'+params);})
        .catch(()=>finish(new SignInError('auth')));
    });
  });
}

function tokens(record,body,nonce,refresh=false){
  check(/^bearer$/i.test(body.token_type)&&opaque(body.access_token)&&
    Number.isSafeInteger(body.expires_in)&&body.expires_in>0&&body.expires_in<=86400);
  const scopes=refresh&&body.scope===undefined?record.scopes:
    typeof body.scope==='string'?body.scope.split(/\s+/).filter(Boolean):[];
  check(!refresh||opaque(body.refresh_token));
  const saved=Date.now();
  let earliest=0;
  if(typeof body.earliest_refresh_at==='number')earliest=body.earliest_refresh_at*(body.earliest_refresh_at<1e12?1000:1);
  else if(typeof body.earliest_refresh_at==='string')earliest=Date.parse(body.earliest_refresh_at)||0;
  const next={...record,nonce,scopes,access_token:body.access_token,
    refresh_token:opaque(body.refresh_token)?body.refresh_token:undefined,
    id_token:body.id_token??record.id_token,expires:saved+body.expires_in*1000,earliest,saved};
  next.consentNeeded=!canUse(next);
  return next;
}

async function revoke(record,signal){
  if(!record.refresh_token)return true;
  const fields={token:record.refresh_token,token_type_hint:'refresh_token',client_id:record.client_id};
  for(let n=0;n<2&&!signal.aborted;n++){
    try{
      if(n)await wait(400,undefined,{signal});
      const abort=AbortSignal.any([signal,AbortSignal.timeout(4500)]);
      const config=await request(issuer+'/.well-known/openid-configuration',abort);
      check(config.issuer===issuer && config.revocation_endpoint===issuer+'/api/accounts/oauth/revoke');
      const r=await fetch(config.revocation_endpoint,{method:'POST',body:new URLSearchParams(fields),
        redirect:'error',cache:'no-store',credentials:'omit',signal:abort});
      await r.body?.cancel();
      if(r.status===200)return true;
      if(r.status<500)return false;
    }catch{}
  }
  return false;
}

function createSignIn({electron,win,valid}){
  const store=storage(electron);
  const active=new Set();
  let loginPending=false,retry=null;
  const live=()=>!win?.isDestroyed?.() && valid();
  function cancel(){retry=null;for(const controller of active)controller.abort();}
  async function run(external,fn){
    const controller=new AbortController();
    active.add(controller);
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(300000),...(external?[external]:[])]);
    const checkLive=()=>{signal.throwIfAborted();check(live(),'cancel');};
    const watch=setInterval(()=>{if(!live())controller.abort();},300);
    watch.unref?.();
    try{checkLive();const result=await fn(signal,checkLive);checkLive();return result;}
    catch(e){throw errorOf(e,signal);}
    finally{clearInterval(watch);active.delete(controller);}
  }
  async function list(){
    check(live(),'cancel');
    return (store.read()?.profiles||[]).map(account);
  }
  async function login(id='',external,current=()=>true){
    check(!loginPending,'cancel');
    loginPending=true;
    // Consume the hint once, even if this click chooses a different account.
    const previous=retry;
    retry=null;
    try{return await run(external,async(signal,liveNow)=>{
      const state=await store.edit(signal,(state,save)=>{
        if(!state){state={host:'urn:uuid:'+crypto.randomUUID(),profiles:[]};save(state);}
        return state;
      });
      const existing=state.profiles.find(r=>r.id===id);
      check(id===''||existing);
      const retrying=previous?.id===id&&previous.host===state.host&&
        (existing?existing.client_id===previous.client:!state.profiles.some(r=>r.client_id===previous.client));
      const pending=retrying&&!existing?{client_id:previous.client}:existing;
      liveNow();
      check(current(),'cancel');
      const attempt=await openLogin(electron.shell,state.host,pending,signal,()=>{
        // Focus is best effort. Never show, restore or activate another room.
        try{
          if(!signal.aborted&&live()&&current()&&win.isVisible?.()!==false&&!win.isMinimized?.())win.focus();
        }catch{}
      });
      liveNow();
      let body;
      try{
        body=await request(endpoint,signal,{grant_type:'authorization_code',client_id:attempt.client,
          code:attempt.code,code_verifier:attempt.verifier,redirect_uri:attempt.redirect,resource});
      }catch(e){
        if(retrying||e.terminal!=='invalid_grant')throw e;
        liveNow();
        check(current(),'cancel');
        // Only the issued client ID and its local binding survive this call.
        // The next explicit login generates fresh state, nonce and PKCE.
        retry={id,host:state.host,client:attempt.client};
        throw new SignInError('retry');
      }
      const claims=await verifyIdentity(body.id_token,attempt.client,attempt.nonce,signal);
      check(!existing||existing.subject===claims.sub);
      return store.edit(signal,(current,save)=>{
        liveNow();
        check(current.host===state.host,'storage');
        const profile=current.profiles.find(r=>r.client_id===attempt.client);
        check(existing?profile?.id===id&&profile.subject===claims.sub:!profile);
        let label=typeof claims.email==='string'?claims.email.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,160):'';
        const record=profile||{id:crypto.randomUUID(),issuer,subject:claims.sub,client_id:attempt.client,
          label:(label||'ChatGPT')+' · '+(current.profiles.length+1)};
        const next=tokens(record,body,attempt.nonce);
        const welcome=canUse(next)&&!record.welcomed;
        next.welcomed=!!record.welcomed||welcome;
        if(profile)Object.assign(profile,next);else current.profiles.push(next);
        save(current);
        check(canUse(next),'scope');
        return {...account(next),welcome};
      });
    });}finally{loginPending=false;}
  }
  async function token(id,external){
    return run(external,(signal,liveNow)=>store.edit(signal,async(state,save)=>{
      liveNow();
      const i=state?.profiles.findIndex(r=>r.id===id);
      check(i>=0);
      const record=state.profiles[i];
      check(record.access_token);
      check(canUse(record),'scope');
      const now=Date.now();
      if(record.expires>now && (record.expires-now>60000 || now<record.earliest || !record.refresh_token))return record.access_token;
      check(record.refresh_token && now>=record.earliest);
      let data;
      try{
        data=await request(endpoint,signal,{grant_type:'refresh_token',client_id:record.client_id,
          refresh_token:record.refresh_token,resource});
      }catch(e){
        if(e.terminal){state.profiles[i]=disconnected(record);save(state);}
        throw e;
      }
      if(data.id_token!==undefined){
        const fresh=await verifyIdentity(data.id_token,record.client_id,record.nonce,signal,true);
        check(fresh.sub===record.subject);
      }
      const next=tokens(record,data,record.nonce,true);
      state.profiles[i]=next;
      save(state);
      liveNow();
      check(canUse(next),'scope');
      return next.access_token;
    }));
  }
  async function logout(id){
    cancel();
    check(live(),'cancel');
    return run(null,(signal,liveNow)=>store.edit(signal,async(state,save)=>{
      liveNow();
      const i=state?.profiles.findIndex(r=>r.id===id);
      check(i>=0);
      const record=state.profiles[i];
      const ok=await revoke(record,signal);
      state.profiles[i]=disconnected(record);
      save(state);
      if(!ok)throw Object.assign(new SignInError('auth'),{localLogout:true});
    }));
  }
  return {list,login,token,logout,cancel};
}
module.exports={createSignIn};
