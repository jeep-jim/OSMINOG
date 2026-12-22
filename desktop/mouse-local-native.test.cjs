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
