'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {grant}=require('./mouse-home-mcp.cjs');
function fixture(options={}){
 const session={},room={id:'room',name:'Стол 1',layout:{aiId:'source',slots:{p1:'peer',p2:'other'}}};
 const bank={active:'room',items:[room],members:{source:'room',peer:'room',other:'room'}};
 const browser={privateMode:false,project:'main',session,tabs:new Map(),mouseDesktops:{bank,previews:{}}};
 const events=[];
 for(const [id,lane] of [['source','side'],['peer','main'],['other','main']]){
  const url=id==='source'?'https://chat.deepseek.com/a/chat/s/source':'https://chatgpt.com/c/'+id;
  const wc={session,mainFrame:{processId:1,routingId:browser.tabs.size+1},getURL:()=>url,getTitle:()=>id,
   isDestroyed:()=>false,isLoadingMainFrame:()=>false,
   executeJavaScriptInIsolatedWorld:async()=>({text:'Private fixture content',truncated:false})};
  browser.tabs.set(id,{id,lane,project:'main',siteColorDocument:url,navigationEpoch:0,view:{webContents:wc}});
 }
 const access=grant({browser,options:{aiId:'source',scope:'selected',ids:['peer'],control:true,...options.scope},
  live:true,direct:true,valid:()=>true,emit:()=>{},approve:async()=>true,progress:event=>events.push(event),...options.grant});
 return {browser,bank,access,events,peer:browser.tabs.get('peer')};
}

test('90 progress reports operation and outcome only, including invalid arguments and extraction failure',async()=>{
 const f=fixture();
 try{
  assert.equal((await f.access.invoke('list_windows',{})).failed,false);
  assert.equal((await f.access.invoke('read_window',{window:'w1'})).failed,false);
  assert.equal((await f.access.invoke('read_window',{window:'private argument'})).failed,true);
  f.peer.view.webContents.executeJavaScriptInIsolatedWorld=async()=>{throw Error('Private native error');};
  assert.equal((await f.access.invoke('search_windows',{query:'Private query'})).failed,true);
  assert.deepEqual(f.events,[
   {action:'list_windows',phase:'working'},{action:'list_windows',phase:'done'},
   {action:'read_window',phase:'working'},{action:'read_window',phase:'done'},
   {action:'read_window',phase:'working'},{action:'read_window',phase:'error'},
   {action:'search_windows',phase:'working'},{action:'search_windows',phase:'error'}]);
  assert.doesNotMatch(JSON.stringify(f.events),/Private|peer|query|w1/);
 }finally{f.access.stop();}
});

test('90 revoked, aborted and replaced document reads finish with error and never report done',async()=>{
 for(const scenario of ['revoke','abort','document']){
  const f=fixture(),abort=new AbortController();let release;
  f.peer.view.webContents.executeJavaScriptInIsolatedWorld=()=>new Promise(resolve=>{release=resolve;});
  const job=f.access.invoke('read_window',{window:'w1'},abort.signal);
  assert.deepEqual(f.events,[{action:'read_window',phase:'working'}]);
  if(scenario==='revoke')f.access.stop();
  if(scenario==='abort')abort.abort();
  if(scenario==='document')f.peer.navigationEpoch++;
  release({text:'Never return private content',truncated:false});
  const result=await job;assert.equal(result.failed,true);assert.doesNotMatch(result.text,/Never return/);
  assert.deepEqual(f.events,[{action:'read_window',phase:'working'},{action:'read_window',phase:'error'}]);
  f.access.stop();
 }
});

test('90 peer picker preserves selected scope, control and native-window pins for direct sidebar grants',()=>{
 const f=fixture();
 assert.deepEqual(f.access.peerWindows(),[{id:'peer',title:'peer',room:'Стол 1',roomId:'room',site:'chatgpt.com',placed:true}]);
 assert.equal(f.access.peerWindow('other'),undefined);assert.equal(f.access.peerWindow('source'),undefined);
 assert.equal(f.access.peerWindow('peer').id,'peer');
 f.peer.view={webContents:{...f.peer.view.webContents}};
 assert.deepEqual(f.access.peerWindows(),[]);assert.equal(f.access.peerWindow('peer'),undefined);
 f.access.stop();assert.deepEqual(f.access.peerWindows(),[]);
 const readOnly=fixture({scope:{control:false}});assert.deepEqual(readOnly.access.peerWindows(),[]);readOnly.access.stop();
 const unplaced=fixture();delete unplaced.bank.items[0].layout.slots.p1;
 assert.deepEqual(unplaced.access.peerWindows(),[]);unplaced.access.stop();
});

test('90 unauthorized calls do not add progress and observer failure does not alter the grant',async()=>{
 const f=fixture();
 assert.equal((await f.access.run({name:'read_window',binding:'unpaired',args:{window:'w1'}})).failed,true);
 assert.deepEqual(f.events,[]);f.access.stop();
 const noisy=fixture({grant:{progress:()=>{throw Error('UI observer unavailable');}}});
 assert.equal((await noisy.access.invoke('list_windows',{})).failed,false);noisy.access.stop();
});
