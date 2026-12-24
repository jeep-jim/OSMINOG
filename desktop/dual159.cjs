'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {install}=require('./mouse-home-access.cjs');
const {grant}=require('./mouse-home-mcp.cjs');
const {DesktopBank}=require('./mouse-desktops.cjs');

function fixture(){
  const bank=new DesktopBank(null,{},'darwin'),session={};
  const browser={privateMode:false,project:'main',tabs:new Map(),session,mouseDesktops:{bank,previews:{}}};
  function add(id,url,chat=false){
    const wc=Object.assign(new EventEmitter(),{session,getURL:()=>url,getTitle:()=>id,isDestroyed:()=>false,
      isLoadingMainFrame:()=>false,mainFrame:{processId:1,routingId:14},
      executeJavaScriptInIsolatedWorld:async()=>({text:'Allowed content '+id,truncated:false})});
    const tab={id,project:'main',siteColorDocument:url,view:{webContents:wc},lane:chat?'side':'main'};
    bank.members[id]=bank.active;browser.tabs.set(id,tab);
    return wc;
  }
  bank.current().layout={aiId:'ai',aiOpen:true,slots:{p1:'first',p2:'second'}};
  const chat=add('ai','https://chatgpt.com/g/g-p-1234/c/test-conversation',true);
  const page=add('first','https://example.org/first');
  add('second','https://example.com/second');
  return {browser,bank,chat,page};
}
const a=Buffer.alloc(32,4).toString('base64'),b=Buffer.alloc(32,5).toString('base64');
const opts={aiId:'ai',scope:'selected',ids:['first']};
const {Client}=require('@modelcontextprotocol/sdk/client/index.js');
const {StdioClientTransport}=require('@modelcontextprotocol/sdk/client/stdio.js');
const {openNativeLocalConnection}=require('./mouse-local-native.cjs');
for(const first of ['claude','chatgpt'])test('159 simultaneous grants. Revoke '+first+' independently',async t=>{
  const {browser,chat,page,bank}=fixture();
  const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send(){}})});
  let handle,active,aborted=false,finish;
  const powerMonitor=new EventEmitter(),electron={powerMonitor,ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler:()=>{}}};
  const service=install({electron,win,browser,trusted:e=>assert.equal(e,win),available:()=>true,
    transport:async(_session,signal,access)=>{active=access;await new Promise(r=>signal.addEventListener('abort',()=>{aborted=true;r();}));}});
  assert.throws(()=>handle({},'enable',opts));
  assert.equal(handle(win,'state',{}).phase,'off');
  assert.equal(active,undefined);
  assert.equal(handle(win,'enable',opts).phase,'waiting');
  const code=(await active.run({name:'connect_mouse',binding:a})).text.match(/\d{6}/)[0];
  assert.equal(handle(win,'confirm',{aiId:'ai',code}).phase,'connected');
  t.after(()=>service.dispose());
  const session=await openNativeLocalConnection({browser,options:{scope:'selected',ids:['second'],control:false},ownerValid:()=>true});
  t.after(()=>session.close());
  const client=new Client({name:'mouse-compatibility',version:'1.0.0'});
  await client.connect(new StdioClientTransport({command:process.execPath,args:[require.resolve('./mouse-local-stdio.cjs'),'--descriptor',session.descriptorPath]}));
  t.after(()=>client.close());
  const request=(name,args={})=>client.callTool({name,arguments:args});
  const tools=await client.listTools();assert.ok(tools.tools.some(t=>t.name==='read_window'));
  const pair=await request('connect_mouse');
  assert.equal(session.confirm(pair.content[0].text.match(/\b\d{6}\b/)[0]),true);
  const verifyLocal=async()=>{
    const rows=await request('list_windows');assert.match(rows.content[0].text,/second/);assert.doesNotMatch(rows.content[0].text,/first/);
    const read=await request('read_window',{window:'w1'});assert.match(read.content[0].text,/Allowed content second/);
  };
  const verifyChat=async()=>{
    const read=await active.run({name:'read_window',binding:a,args:{window:'w1'}});
    assert.match(read.text,/Allowed content first/);
  };
  await Promise.all([verifyLocal(),verifyChat()]);
  if(first==='claude'){await session.close();await verifyChat();}
  handle(win,'disable',{aiId:'ai'});assert.equal(aborted,true);
  if(first==='chatgpt'){await verifyLocal();await session.close();}
  assert.equal(session.state().phase,'off');
});

test('MCP SDK over Streamable HTTP keeps the authorized session and denies a new one',async t=>{
 const {webChannel}=require('./mouse-claude-web.cjs');
 const {StreamableHTTPClientTransport}=require('@modelcontextprotocol/sdk/client/streamableHttp.js');
 const {browser}=fixture();
 let url;
 const link=await openNativeLocalConnection({browser,options:{scope:'room',persistentRoom:true,control:false},ownerValid:()=>true,
  channelFactory:async options=>{
   const ch=await webChannel({...options,tunnel:async({port})=>'http://127.0.0.1:'+port});
   url=new URL(ch.url);return ch;
  }});
 t.after(()=>link.close());
 async function connect(sessionId){
  const client=new Client({name:'test',version:'1'});
  const transport=new StreamableHTTPClientTransport(url,{sessionId});
  await client.connect(transport);t.after(()=>client.close());
  return {client,transport};
 }
 const {client,transport}=await connect();
 assert.ok((await client.listTools()).tools.some(x=>x.name==='connect_mouse'));
 const pair=await client.callTool({name:'connect_mouse',arguments:{}});
 assert.ok(link.confirm(pair.content[0].text.match(/[0-9]{6}/)[0]));
 const list={name:'list_windows',arguments:{}};
 assert.ok(!(await client.callTool(list)).isError);
 const other=await connect();
 assert.ok((await other.client.callTool(list)).isError);
 const sid=transport.sessionId;assert.ok(sid);
 await client.close();
 const resumed=await connect(sid);
 assert.ok(!(await resumed.client.callTool(list)).isError);
 await link.close();assert.equal(link.state().phase,'off');
});
