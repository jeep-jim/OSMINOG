'use strict';
// Disposable synthetic service only. No real user session or files.
const {webChannel}=require('../desktop/mouse-claude-web.cjs'),assert=require('node:assert/strict');
(async()=>{
 const ctl=new AbortController();
 const ch=await webChannel({resources:process.env.RUNNER_TEMP,signal:ctl.signal,createGrant:()=>{throw Error('no access')}});
 try{
  let sid;
  const hostname=new URL(ch.url).hostname;
  console.log('Temporary hostname label length',hostname.split('.')[0].length,'word count',hostname.split('.')[0].split('-').length);
  const dns=require('node:dns').promises;
  const check=async()=>{console.log('System resolver',await dns.resolve4(hostname).then(a=>a.length,e=>e.code),'open',ch.isOpen());};
  await new Promise(r=>setTimeout(r,60000));await check();
  async function call(method,params){
   const r=await fetch(ch.url,{method:'POST',headers:{'content-type':'application/json',Accept:'application/json, text/event-stream',...(sid?{'Mcp-Session-Id':sid}:{})},
   body:JSON.stringify({jsonrpc:'2.0',id:1,method,params}),signal:AbortSignal.timeout(8000)});
   if(!r.ok){console.log('HTTP',r.status);return;}
   if(!sid)sid=r.headers.get('mcp-session-id');return (await r.json()).result;
  }
  for(let i=0;i<36&&!sid;i++){await new Promise(r=>setTimeout(r,2500));await call('initialize',{protocolVersion:'2025-06-18'}).catch(e=>console.log('Discovery retry',e.cause?.code||e.name));}
  await check();assert.ok(sid);console.log('HTTPS init OK');const tools=await call('tools/list',{});
  assert.ok(tools.tools.some(x=>x.name==='connect_mouse'));
  assert.ok((await call('tools/call',{name:'list_windows',arguments:{}})).isError);
  console.log('Public MCP initialize, tools/list and refusal before pairing PASS');
 }finally{ctl.abort();ch.close();}
})().catch(e=>{console.error('Tunnel preflight failed',e.code||e.name);process.exitCode=1});
