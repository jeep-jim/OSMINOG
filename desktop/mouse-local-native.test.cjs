'use strict';
// Real local socket and real existing Mouse grant/reader with fake Electron
// webContents. No account, website, model API, or private data involved.
const test=require('node:test'),assert=require('node:assert/strict');
const {openNativeLocalConnection}=require('./mouse-local-native.cjs');
const {connectLocal}=require('./mouse-local-client.cjs');
function fixture(){
 const session={},room={id:'room',name:'Room 1',layout:{aiId:'source',slots:{p1:'peer',p2:'other'}}};
 const bank={active:'room',items:[room],members:{source:'room',peer:'room',other:'room'}};
 const browser={privateMode:false,project:'main',session,tabs:new Map(),mouseDesktops:{bank,previews:{}}};
 for(const [id,lane] of [['source','side'],['peer','main'],['other','main']]){
  const url='https://example.com/'+id;
  const wc={session,mainFrame:{processId:1,routingId:browser.tabs.size+1},getURL:()=>url,getTitle:()=>id,
   isDestroyed:()=>false,isLoadingMainFrame:()=>false,
   executeJavaScriptInIsolatedWorld:async()=>({text:id+' fixture content',truncated:false})};
  browser.tabs.set(id,{id,lane,project:'main',siteColorDocument:url,navigationEpoch:0,view:{webContents:wc}});
 }
 return browser;
}
test('new local connection uses existing native Mouse grant, selected scope and private shutdown',async t=>{
 const browser=fixture(),abort=new AbortController();
 const session=await openNativeLocalConnection({browser,options:{scope:'selected',ids:['peer'],control:false},
  signal:abort.signal,ownerValid:()=>!browser.privateMode});
 t.after(()=>session.close());
 const client=await connectLocal(session.descriptorPath);t.after(client.close);
 assert.equal((await client.call('list_windows')).isError,true);
 const pair=await client.call('connect_mouse');
 assert.equal(pair.isError,false);const code=pair.content[0].text.match(/\b\d{6}\b/)[0];
 assert.equal(session.state().phase,'confirm');assert.equal(session.confirm(code),true);
 const rows=await client.call('list_windows');assert.equal(rows.isError,false);
 assert.match(rows.content[0].text,/peer/);assert.doesNotMatch(rows.content[0].text,/other|source/);
 const read=await client.call('read_window',{window:'w1'});assert.equal(read.isError,false);
 assert.match(read.content[0].text,/peer fixture content/);
 assert.equal((await client.call('act_on_window',{window:'w1',action:'reload'})).isError,true);
 abort.abort();await session.close();assert.equal(session.state().phase,'off');
 await assert.rejects(client.call('list_windows'));
});
test('Claude Web MCP: connection is scoped to confirmed session, native room and revocation',async t=>{
 const {webChannel}=require('./mouse-claude-web.cjs'),{panel}=require('./mouse-local-panel.cjs');
 const browser=fixture(),bank=browser.mouseDesktops.bank;bank.current=()=>bank.items[0];bank.current().layout.aiOpen=true;
 browser.tabs.get('source').view.webContents.getURL=()=> 'https://claude.ai/new';
 let port,url;const host='fixture.trycloudflare.com';
 const p=panel({browser,resources:'/test',platform:'darwin',valid:()=>true,dialog:{showMessageBox:async()=>({response:1})},
  clipboard:{writeText:s=>url=new URL(s)},publish:()=>assert.fail(),webChannel:opts=>webChannel({...opts,probe:async()=>{},tunnel:async x=>{port=x.port;return 'https://'+host}})});
 t.after(p.stop);
 assert.equal((await p.request('start',{web:true,name:'Claude',aiId:'other'})).phase,'off');
 const r=await p.request('start',{web:true,name:'Claude',aiId:'source'});
 assert.equal(r.ready,true);assert.equal(r.phase,'waiting');assert.ok(!JSON.stringify(r).includes('https'));
 await p.request('copy-web',{});assert.equal(url.hostname,host);
 function post(method,params={},id,extra={},path=url.pathname){
  return new Promise((ok,fail)=>{
   const req=require('node:http').request({host:'127.0.0.1',port,path,method:'POST',headers:{host,'content-type':'application/json',...(id?{'Mcp-Session-Id':id}:{}),...extra}},res=>{
    let data='';res.on('data',s=>data+=s);res.on('end',()=>ok({status:res.statusCode,id:res.headers['mcp-session-id'],result:data?JSON.parse(data).result:null}));
   });req.on('error',fail);req.end(JSON.stringify({id:1,jsonrpc:'2.0',method,params}));
  });
 }
 assert.equal((await post('initialize',{},null,{origin:'https://evil.invalid'})).status,404);
 assert.equal((await post('initialize',{},null,{},'/mcp')).status,404);
 const a=(await post('initialize')).id,b=(await post('initialize')).id;
 const call=async(name,args={},sid=a)=>(await post('tools/call',{name,arguments:args},sid)).result;
 assert.equal((await post('tools/list',{},a)).result.tools.length,6);
 assert.ok((await call('list_windows')).isError);
 const code=(await call('connect_mouse')).content[0].text.match(/\b\d{6}\b/)[0];
 assert.ok((await call('list_windows')).isError);
 assert.equal((await p.request('confirm',{code})).phase,'connected');
 assert.ok((await call('list_windows',{},b)).isError);
 const list=await call('list_windows');assert.match(list.content[0].text,/peer/);assert.doesNotMatch(list.content[0].text,/source/);
 assert.match((await call('read_window',{window:'w1'})).content[0].text,/fixture content/);
 assert.ok((await call('act_on_window',{window:'w1',action:'reload'})).isError);
 for(let i=0;i<28;i++)assert.equal((await post('initialize')).status,200);
 bank.active='other';assert.ok((await call('list_windows')).isError);
 bank.active=bank.items[0].id;assert.match((await call('list_windows')).content[0].text,/peer/);
 p.stop();await assert.rejects(post('initialize'));
});
test('public probe retries 530 and validates the session returned by this server',async()=>{
 const {waitForMcp}=require('./mouse-claude-web.cjs');
 const sessions=new Set(),ctl=new AbortController();
 let attempts=0;
 const unavailable=async()=>new Response(null,{status:530});
 await assert.rejects(waitForMcp('unused',ctl.signal,sessions,unavailable,0,1),{httpStatus:530});
 await waitForMcp('unused',ctl.signal,sessions,async(_,opts)=>{
  if(++attempts===1)return unavailable();
  sessions.add('fixture');
  return Response.json({id:JSON.parse(opts.body).id,result:{capabilities:{tools:{}}}},{headers:{'mcp-session-id':'fixture'}});
 },0,2);
 assert.equal(attempts,2);assert.equal(sessions.size,0);
 ctl.abort();await assert.rejects(waitForMcp('unused',ctl.signal,sessions,unavailable),{name:'AbortError'});
});
