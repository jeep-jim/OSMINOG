'use strict';
// Owned loopback IdentityService for the installed65 continuity gate. Credentials
// live only in its private temp descriptor; the archived ledger records no body,
// query, cookie, Authorization header, account key, recovery code or bearer.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const assert=require('node:assert/strict');
const {randomBytes,generateKeyPairSync,createHash}=require('node:crypto');
const sha=value=>createHash('sha256').update(value).digest('hex');
function createResponseRecorder(requests,persist){
 const order=new WeakMap();let sequence=0;
 return(req,res,pathname,denied)=>{
  let sent=null;const writeHead=res.writeHead;
  res.writeHead=function(...args){
   // A client can consume the response before the independent fixture's
   // finish callback runs. Observe header commitment before handing bytes off;
   // keep it only when the actual writeHead succeeds, including implicit end.
   const at=Date.now(),result=Reflect.apply(writeHead,this,args);
   if(sent===null&&this.headersSent)sent={at,status:this.statusCode,order:++sequence};
   return result;
  };
  res.once('finish',()=>{
   assert.ok(sent,'A finished fixture response must have committed headers');
   const row={method:req.method,pathname,status:sent.status,at:sent.at,denied};
   order.set(row,sent.order);requests.push(row);
   // Completion callbacks can run in another order. Preserve header order,
   // including equal milliseconds; never sort away a backwards wall clock.
   requests.sort((a,b)=>order.get(a)-order.get(b));persist();
  });
 };
}
async function main(){
 const [root,descriptor,output]=process.argv.slice(2).map(value=>path.resolve(value));
 assert.equal(process.env.CI,'true');
 assert.ok(root.startsWith(path.resolve(process.env.RUNNER_TEMP)+path.sep));
 for(const directory of [root,output]){assert.ok(fs.statSync(directory).isDirectory());assert.equal(fs.lstatSync(directory).isSymbolicLink(),false);}
 assert.equal(path.dirname(descriptor),root);
 const {IdentityService}=require('../services/mouse-identity/service.cjs');
 const service=new IdentityService({directory:path.join(root,'Identity'),issuerPrivateKey:generateKeyPairSync('ed25519').privateKey,ownerBootstrapSecret:randomBytes(32).toString('base64url')});
 const server=require('../services/mouse-identity/http.cjs').createIdentityServer({service,allowInsecureLoopback:true});
 const handlers=server.listeners('request');server.removeAllListeners('request');
 const controls=[],requests=[];let deny=false,closed=false;
 const token=randomBytes(32).toString('base64url');
 const receipt={schema:1,version:'6.0.65',fixtureOnly:true,pid:process.pid,issuerSha256:sha(service.serverPublicKey),persistentDeviceSessions:service.info().persistentDeviceSessions??null,startedAt:Date.now(),requests,controls,completed:false};
 const persist=()=>fs.writeFileSync(path.join(output,'owner-fixture.json'),JSON.stringify(receipt,null,2)+'\n',{mode:0o600});
 const recordResponse=createResponseRecorder(requests,persist);
 server.on('request',(req,res)=>{
  const parsed=new URL(req.url,'http://127.0.0.1');
  if(parsed.pathname==='/__mouse665/finish'){
   if(req.method!=='POST'||req.headers.authorization!=='Bearer '+token){res.writeHead(403);res.end();return;}
   let raw='';req.on('data',chunk=>{raw+=chunk;if(raw.length>1024)req.destroy();});
   req.on('end',()=>{try{assert.deepEqual(JSON.parse(raw),{});res.once('finish',()=>finish().catch(()=>process.exit(1)));res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({ok:true,closing:true}));}catch{res.writeHead(400);res.end();}});return;
  }
  if(parsed.pathname==='/__mouse665/control'){
   // Authenticated read-only clock barrier. A HEAD cannot toggle denial.
   if(req.method==='HEAD'&&req.headers.authorization==='Bearer '+token){
    res.writeHead(204,{'cache-control':'no-store','x-mouse-fixture-at':String(Date.now())});res.end();return;
   }
   if(req.method!=='POST'||req.headers.authorization!=='Bearer '+token){res.writeHead(403);res.end();return;}
   let raw='';req.on('data',chunk=>{raw+=chunk;if(raw.length>1024)req.destroy();});
   req.on('end',()=>{try{const value=JSON.parse(raw);assert.deepEqual(Object.keys(value),['deny']);assert.equal(typeof value.deny,'boolean');deny=value.deny;controls.push({at:Date.now(),deny});persist();res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({ok:true,deny}));}catch{res.writeHead(400);res.end();}});return;
  }
  if(parsed.pathname==='/fixture/chat'&&/^[0-3]$/.test(parsed.searchParams.get('i')||'')){
   const i=Number(parsed.searchParams.get('i'));res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
   res.end('<!doctype html><meta charset="utf-8"><title>Mouse65 chat '+i+'</title><style>body{font:22px system-ui;background:#e8eff7;color:#203650;padding:36px}textarea{width:70%;height:180px}</style><h1>Owned Mouse65 chat '+i+'</h1><textarea id="mouse665-draft"></textarea><script>window.mouse665ChatFixture=true;</script>');return;
  }
  if(parsed.pathname==='/fixture/upgrade-login'){
   res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
   res.end('<!doctype html><meta charset="utf-8"><title>Owned Mouse65 upgrade login</title><style>body{font:22px system-ui;background:#e8eff7;color:#203650;padding:36px}input,button{display:block;margin:18px;padding:12px}</style><h1>Owned password upgrade fixture</h1><form id="owned65-form"><input id="owned65-user" name="username" autocomplete="username"><input id="owned65-password" name="password" type="password" autocomplete="current-password"><button id="owned65-submit" type="submit">Sign in</button></form><script>globalThis.mouse665UpgradeLogin=true;document.querySelector("form").addEventListener("submit",event=>event.preventDefault());</script>');return;
  }
  if(/^\/page\/[1-4]$/.test(parsed.pathname)){
   const n=parsed.pathname.at(-1);res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
   res.end('<!doctype html><meta charset="utf-8"><title>Mouse65 owned room '+n+'</title><style>body{font:22px system-ui;background:#e8eff7;color:#203650;padding:36px}textarea{width:70%;height:180px}</style><h1>Owned Mouse65 continuity page '+n+'</h1><textarea id="draft"></textarea><script>globalThis.mouse665OwnedPage='+n+';document.cookie="mouse665page='+n+'; SameSite=Lax; path=/";</script>');return;
  }
  // The browser requests this static page resource independently of account traffic.
  if(req.method==='GET'&&parsed.pathname==='/favicon.ico'){
   res.writeHead(204,{'cache-control':'no-store'});res.end();return;
  }
  if(requests.length>=8192){res.writeHead(429);res.end();return;}
  const requestDenied=deny;recordResponse(req,res,parsed.pathname,requestDenied);
  if(deny){res.writeHead(503,{'content-type':'application/json','cache-control':'no-store'});res.end(JSON.stringify({ok:false,error:{code:'OWNED_NETWORK_DENIAL'}}));return;}
  for(const handle of handlers)handle.call(server,req,res);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 receipt.origin=origin;persist();
 fs.writeFileSync(descriptor,JSON.stringify({schema:1,version:'6.0.65',fixtureOnly:true,pid:process.pid,origin,browserOrigin:origin,pageOrigin:origin,publicKey:service.serverPublicKey,controlURL:origin+'/__mouse665/control',finishURL:origin+'/__mouse665/finish',controlToken:token,password:randomBytes(20).toString('base64url').slice(0,15),name:'Mouse65 owned native fixture',email:'mouse665@example.invalid'}),{flag:'wx',mode:0o600});
 async function finish(){if(closed)return;closed=true;server.closeAllConnections();await new Promise(resolve=>server.close(resolve));receipt.completed=true;receipt.completedAt=Date.now();receipt.activeSessions=service.get('SELECT count(*) AS n FROM sessions WHERE revoked_at IS NULL').n;receipt.revokedSessions=service.get('SELECT count(*) AS n FROM sessions WHERE revoked_at IS NOT NULL').n;persist();service.close();process.exit(0);}
 process.once('SIGTERM',()=>finish().catch(()=>process.exit(1)));process.once('SIGINT',()=>finish().catch(()=>process.exit(1)));
}
if(require.main===module)main().catch(error=>{console.error(error.name+': '+error.message);process.exitCode=1;});
module.exports={createResponseRecorder};
