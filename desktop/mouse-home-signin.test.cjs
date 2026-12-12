'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const http=require('node:http');
const {createSignIn}=require('./mouse-home-signin.cjs');
const {publicKey,privateKey}=crypto.generateKeyPairSync('rsa',{modulusLength:2048});
const issuer='https://auth.openai.com';
const b64=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
function sign(claims,alg='RS256'){
  const body=b64({kid:'test',alg})+'.'+b64(claims);
  return body+'.'+crypto.sign('RSA-SHA256',Buffer.from(body),privateKey).toString('base64url');
}
function callback(url,observe){
  assert.equal(new URL(url).hostname,'127.0.0.1');
  return new Promise((resolve,reject)=>{
    http.get(url,{agent:false},r=>{
      let text='';
      r.setEncoding('utf8').on('data',part=>{text+=part;});
      r.on('end',()=>{observe?.(text);resolve(r.statusCode);}).on('error',reject);
    }).on('error',reject);
  });
}
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-login-test-'));
  const original=global.fetch, key=crypto.randomBytes(32);
  const f={dir,urls:[],refresh:0,revokes:0,issued:'oaiapp_mock1',connected:true,
    claims:{},lifetime:3600,visible:true,alg:'RS256',errors:[],focuses:0,exchanges:0,code:'fake-code'};
  const safeStorage={
    isEncryptionAvailable:()=>f.connected,
    encryptString:s=>{
      const iv=crypto.randomBytes(12),cipher=crypto.createCipheriv('aes-256-gcm',key,iv);
      const data=Buffer.concat([cipher.update(s,'utf8'),cipher.final()]);
      return Buffer.concat([iv,cipher.getAuthTag(),data]);
    },
    decryptString:data=>{
      const cipher=crypto.createDecipheriv('aes-256-gcm',key,data.subarray(0,12));
      cipher.setAuthTag(data.subarray(12,28));
      return Buffer.concat([cipher.update(data.subarray(28)),cipher.final()]).toString();
    }
  };
  const shell={openExternal:async url=>{
    const uri=new URL(url), p=uri.searchParams;f.urls.push(p);f.p=p;
    try{
      assert.equal(uri.origin+uri.pathname,issuer+'/api/accounts/authorize');
      assert.equal(p.get('code_challenge_method'),'S256');
      assert.match(p.get('ext_agent_host_id'),/^urn:uuid:/);
      assert.equal(p.get('agent_name_hint'),p.get('client_id')==='dynamic_agent_client'?'Mouse':null);
      const dest=new URL(p.get('redirect_uri'));
      assert.match(dest.href,/^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
      f.dest=dest.origin;
      if(f.hold){f.hold();return;}
      if(f.badStateFirst)assert.equal(await callback(dest.href+'?state=wrong&code=fake'),400);
      dest.searchParams.set('state',p.get('state'));
      if(f.denied){
        dest.searchParams.set('error','access_denied');
        dest.searchParams.set('error_description','private detail');
        if(f.malformed)dest.searchParams.set('code',f.code);
      }
      else {
        dest.searchParams.set('code',f.code);
        if(p.get('client_id')==='dynamic_agent_client'||f.forceID)dest.searchParams.set('client_id',f.issued);
      }
      f.beforeReturn?.();
      f.returned=callback(dest.href,text=>{f.text=text;});
      assert.equal(await f.returned,200);
    }catch(e){f.errors.push(e);throw e;}
  }};
  global.fetch=async (url,options)=>{
    assert.equal(options.redirect,'error');
    if(url===issuer+'/.well-known/jwks.json')return Response.json({keys:[{...publicKey.export({format:'jwk'}),kid:'test',alg:'RS256'}]});
    if(url===issuer+'/.well-known/openid-configuration')return Response.json({issuer,revocation_endpoint:issuer+'/api/accounts/oauth/revoke'});
    const body=options.body;
    if(url===issuer+'/api/accounts/oauth/revoke'){
      f.revokes++;f.revoked=body.get('token');return new Response(null,{status:f.failRevoke?503:200});
    }
    assert.equal(url,issuer+'/api/accounts/oauth/token');
    assert.equal(body.get('client_id'),f.issued);
    assert.equal(body.get('resource'),'https://api.openai.com/v1');
    if(body.get('grant_type')==='refresh_token'){
      f.refresh++;
      assert.equal(body.has('scope'),false);
      assert.equal(body.get('refresh_token'),'fake-refresh-0');
      if(f.refreshError)return Response.json({error:f.refreshError},{status:400});
      return Response.json({token_type:'Bearer',access_token:'fake-access-1',refresh_token:'fake-refresh-1',expires_in:3600});
    }
    assert.equal(body.get('redirect_uri'),f.p.get('redirect_uri'));
    assert.equal(body.get('code'),f.code);
    assert.equal(crypto.createHash('sha256').update(body.get('code_verifier')).digest('base64url'),f.p.get('code_challenge'));
    f.exchanges++;
    if(f.loginError)return Response.json({error:f.loginError},{status:400});
    const claims={iss:issuer,sub:'user',aud:f.issued,nonce:f.p.get('nonce'),exp:Math.floor(Date.now()/1000)+60,email:'fake@test.invalid',...f.claims};
    return Response.json({scope:f.scope??f.p.get('scope'),token_type:'Bearer',expires_in:f.lifetime,
      access_token:'fake-access-0',refresh_token:'fake-refresh-0',id_token:sign(claims,f.alg)+(f.invalidSig?'bad':'')});
  };
  const win={isDestroyed:()=>!!f.destroyed,isVisible:()=>!f.hidden,isMinimized:()=>!!f.minimized,
    focus(){f.focuses++;if(f.failFocus)throw Error('focus unavailable');}};
  f.saved=()=>JSON.parse(safeStorage.decryptString(fs.readFileSync(path.join(dir,'mouse-chatgpt-local.bin'))));
  f.init=()=>createSignIn({electron:{safeStorage,shell,app:{getPath:()=>dir}},win,valid:()=>f.visible});
  f.api=f.init();
  t.after(async()=>{
    f.api.cancel();global.fetch=original;
    await new Promise(r=>setImmediate(r));
    fs.rmSync(dir,{recursive:true,force:true});
    assert.deepEqual(f.errors,[]);
  });
  return f;
}
test('registration, loopback state, PKCE, secure store, reauth, multiple profiles, logout',async t=>{
  const f=fixture(t);f.badStateFirst=true;
  const a=await f.api.login('');
  assert.equal(a.welcome,true);
  assert.deepEqual(Object.keys(a).sort(),['connected','id','label','signedIn','welcome']);
  assert.equal(await f.init().token(a.id),'fake-access-0');
  const file=path.join(f.dir,fs.readdirSync(f.dir)[0]);
  assert.equal(fs.readFileSync(file).includes('fake-access'),false);
  if(process.platform!=='win32')assert.equal(fs.statSync(file).mode&0o777,0o600);
  assert.equal((await f.init().login(a.id)).welcome,false);
  assert.equal(f.p.get('client_id'),f.issued);assert.ok(f.p.has('id_token_hint'));
  assert.equal(f.p.get('ext_agent_host_id'),f.urls[0].get('ext_agent_host_id'));
  f.issued='oaiapp_mock2';
  const b=await f.api.login('');
  assert.notEqual(a.label,b.label);
  await f.api.logout(b.id);
  assert.equal(f.revoked,'fake-refresh-0');
  assert.deepEqual((await f.api.list()).map(r=>r.connected),[true,false]);
  await f.api.login(b.id);
  assert.equal(f.p.has('id_token_hint'),false);
  f.forceID=true;f.issued='oaiapp_mock1';
  await assert.rejects(f.api.login(b.id),{code:'auth'});
  await assert.rejects(callback(f.dest+'/auth/callback'),{code:'ECONNREFUSED'});
});
test('invalid grant waits for an explicit retry with a fresh request and the same issued client',async t=>{
  const f=fixture(t);f.loginError='invalid_grant';
  await assert.rejects(f.api.login(''),error=>{
    assert.deepEqual({...error},{code:'retry'});
    assert.equal(error.message,'ChatGPT retry');
    return true;
  });
  await f.returned;
  assert.equal(f.urls.length,1);assert.equal(f.exchanges,1);
  const first=f.p;
  assert.deepEqual(f.saved(),{host:first.get('ext_agent_host_id'),profiles:[]});
  assert.deepEqual(await f.api.list(),[]);
  await assert.rejects(callback(f.dest+'/auth/callback'),{code:'ECONNREFUSED'});
  f.loginError=null;f.code='new-code';
  const result=await f.api.login('');
  assert.equal(result.connected,true);
  assert.equal(f.urls.length,2);assert.equal(f.exchanges,2);
  assert.equal(f.p.get('client_id'),f.issued);
  assert.equal(f.p.get('ext_agent_host_id'),first.get('ext_agent_host_id'));
  for(const key of ['state','nonce','code_challenge'])assert.notEqual(f.p.get(key),first.get(key));
});
test('a second invalid grant ends the retry and unrelated failures do not arm it',async t=>{
  const f=fixture(t);f.loginError='invalid_grant';
  await assert.rejects(f.api.login(''),{code:'retry'});
  await assert.rejects(f.api.login(''),{code:'auth'});
  assert.equal(f.urls.length,2);assert.equal(f.p.get('client_id'),f.issued);
  f.loginError='temporarily_unavailable';
  await assert.rejects(f.api.login(''),{code:'auth'});
  assert.equal(f.p.get('client_id'),'dynamic_agent_client');
  f.loginError=null;
  await f.api.login('');
  assert.equal(f.p.get('client_id'),'dynamic_agent_client');assert.equal(f.urls.length,4);
});
test('overlapping clicks and a stale room cannot launch or schedule another login',async t=>{
  const f=fixture(t),ready=new Promise(resolve=>{f.hold=resolve;});
  const first=f.api.login('');
  await ready;
  await assert.rejects(f.api.login(''),{code:'cancel'});
  assert.equal(f.urls.length,1);
  f.api.cancel();
  await assert.rejects(first,{code:'cancel'});
  f.hold=null;f.loginError='invalid_grant';
  await assert.rejects(f.api.login('',undefined,()=>false),{code:'cancel'});
  assert.equal(f.urls.length,1);
  f.beforeReturn=()=>{f.stale=true;};
  await assert.rejects(f.api.login('',undefined,()=>!f.stale),{code:'cancel'});
  assert.equal(f.focuses,0);assert.equal(f.urls.length,2);
  f.loginError=null;f.beforeReturn=null;
  await f.api.login('');
  assert.equal(f.p.get('client_id'),'dynamic_agent_client');
});
test('explicit retry for an existing profile keeps the consent request and identity binding',async t=>{
  const f=fixture(t);f.scope='openid email';
  await assert.rejects(f.api.login(''),{code:'scope'});
  const [account]=await f.api.list();
  f.scope=null;f.loginError='invalid_grant';
  await assert.rejects(f.api.login(account.id),{code:'retry'});
  assert.equal(f.urls.length,2);assert.equal(f.p.get('prompt'),'consent');
  f.loginError=null;
  const result=await f.api.login(account.id);
  assert.equal(result.id,account.id);assert.equal(result.connected,true);
  assert.equal(f.urls.length,3);assert.equal(f.p.get('prompt'),'consent');
  assert.equal(f.p.get('client_id'),f.issued);assert.ok(f.p.has('id_token_hint'));
});
test('cancel, another profile, and logout discard the in-memory retry',async t=>{
  const f=fixture(t),saved=await f.api.login('');
  for(const action of ['cancel','switch','logout']){
    f.issued='oaiapp_mock2';f.loginError='invalid_grant';
    await assert.rejects(f.api.login(''),{code:'retry'});
    assert.equal(f.p.get('client_id'),'dynamic_agent_client');
    f.loginError=null;
    if(action==='cancel')f.api.cancel();
    if(action==='switch'){
      f.issued='oaiapp_mock1';
      await f.api.login(saved.id);
      assert.equal(f.p.get('client_id'),f.issued);
    }
    if(action==='logout')await f.api.logout(saved.id);
    f.denied=true;
    await assert.rejects(f.api.login(''),{code:'denied'});
    assert.equal(f.p.get('client_id'),'dynamic_agent_client');
    f.denied=false;
  }
});
test('callback guides the user back to Mouse without claiming success or reflecting parameters',async t=>{
  const f=fixture(t);f.badStateFirst=true;f.failFocus=true;
  const a=await f.api.login('');
  await f.returned;
  assert.equal(f.focuses,1);assert.equal(a.connected,true);
  assert.match(f.text,/Вернитесь в Mouse, чтобы завершить вход/);
  assert.match(f.text,/повторно нажимать .* не нужно/);
  assert.doesNotMatch(f.text,/успешно|выполнен|вошли/i);
  for(const value of [f.code,f.issued,f.p.get('state'),f.dest])assert.ok(!f.text.includes(value));
  f.denied=true;
  await assert.rejects(f.api.login(a.id),{code:'denied'});
  await f.returned;
  assert.equal(f.focuses,2);assert.match(f.text,/отказано/);assert.doesNotMatch(f.text,/private detail/);
  assert.equal(f.exchanges,1);
  f.malformed=true;
  await assert.rejects(f.api.login(a.id),{code:'auth'});
  await f.returned;
  assert.equal(f.focuses,2);assert.match(f.text,/Не удалось/);
  f.denied=false;f.forceID=true;f.issued='wrong_client';
  await assert.rejects(f.api.login(a.id),{code:'auth'});
  await f.returned;
  assert.equal(f.focuses,2);assert.match(f.text,/Не удалось/);
});
test('callback never forces focus on a hidden, minimized, stale, locked or destroyed window',async t=>{
  const f=fixture(t);f.denied=true;
  for(const reason of ['hidden','minimized','stale','locked','destroyed']){
    f.beforeReturn=()=>{if(reason==='locked')f.visible=false;else f[reason]=true;};
    await assert.rejects(f.api.login('',undefined,()=>!f.stale),{code:'denied'});
    await f.returned;
    assert.equal(f.focuses,0);
    f[reason]=false;f.visible=true;
  }
});
test('OIDC signature, algorithm, subject, nonce, issuer, audience and expiry',async t=>{
  const f=fixture(t),a=await f.api.login('');
  for(const claims of [{iss:'other'},{sub:'guest'},{nonce:'old'},{aud:'x'},{exp:0}]){
    f.claims=claims;await assert.rejects(f.api.login(a.id),{code:'auth'});
  }
  f.claims={};f.alg='none';await assert.rejects(f.api.login(a.id),{code:'auth'});
  f.alg='RS256';f.invalidSig=true;await assert.rejects(f.api.login(a.id),{code:'auth'});
  assert.equal(await f.api.token(a.id),'fake-access-0');
});
test('absence of plan permission, denial, storage failure',async t=>{
  const f=fixture(t);f.scope='openid email';
  await assert.rejects(f.api.login(''),{code:'scope'});
  const [a]=await f.api.list();assert.equal(a.connected,false);assert.equal(a.signedIn,true);
  await assert.rejects(f.api.token(a.id),{code:'scope'});
  f.denied=true;await assert.rejects(f.api.login(a.id),{code:'denied'});
  assert.equal(f.p.get('prompt'),'consent');
  await f.api.logout(a.id);
  assert.equal((await f.api.list())[0].signedIn,false);
  f.connected=false;await assert.rejects(f.api.login(''),{code:'storage'});
});
test('serialized refresh and local logout even on remote failure',async t=>{
  const f=fixture(t);f.lifetime=30;
  const a=await f.api.login('');
  assert.deepEqual(await Promise.all([f.api.token(a.id),f.init().token(a.id)]),['fake-access-1','fake-access-1']);
  assert.equal(f.refresh,1);f.failRevoke=true;
  await assert.rejects(f.api.logout(a.id),{code:'auth',localLogout:true});
  assert.equal(f.revokes,2);assert.equal(f.revoked,'fake-refresh-1');
  await assert.rejects(f.api.token(a.id),{code:'auth'});
});
test('temporary errors preserve credentials, invalid refresh clears credentials',async t=>{
  const f=fixture(t);f.lifetime=30;
  const a=await f.api.login('');f.refreshError='temporarily_unavailable';
  await assert.rejects(f.api.token(a.id),{code:'auth'});
  assert.equal((await f.api.list())[0].connected,true);
  f.refreshError='invalid_grant';
  await assert.rejects(f.api.token(a.id),{code:'auth'});
  assert.equal((await f.api.list())[0].connected,false);
});
test('cancel on demand, signal or timeout, closed listener',async t=>{
  const f=fixture(t);
  for(const mode of ['cancel','abort','timeout']){
    const controller=new AbortController();
    const ready=new Promise(resolve=>{f.hold=resolve;});
    const attempt=f.api.login('',controller.signal);
    await ready;
    if(mode==='cancel')f.api.cancel();
    else if(mode==='abort')controller.abort();
    else controller.abort(new DOMException('','TimeoutError'));
    await assert.rejects(attempt,{code:mode==='timeout'?'timeout':'cancel'});
    await assert.rejects(callback(f.dest+'/auth/callback'),{code:'ECONNREFUSED'});
  }
  f.visible=false;await assert.rejects(f.api.login(''),{code:'cancel'});
});
