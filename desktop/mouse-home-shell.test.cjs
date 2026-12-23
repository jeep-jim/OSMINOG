'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createShell}=require('./mouse-home-shell.cjs');
const commands=require('./mouse/home-shell.js');
const {createSession}=require('./mouse-home-session.cjs');

function fixture({enabled=true,reply=true,scope}={}){
 const abort=new AbortController(),lease=createSession({control:true,mode:'session'});lease.start();
 const f={allowed:true,received:[],tasks:[],replayed:[],errors:[],reads:[],note:{id:'fixture-note',revision:1,version:0},
  capture:{session:1,revision:1,width:1200,height:800},layout:{slots:{p1:'one'}}};
 const wc={mainFrame:{detached:false},getURL:()=> 'https://example.org/chat',isDestroyed:()=>false,isLoadingMainFrame:()=>false};
 const page={id:'one',navigationEpoch:1,view:{webContents:wc}};
 const browser={privateMode:false,tabs:new Map([[page.id,page]]),mouseDesktops:{bank:{active:'room',current:()=>({layout:f.layout})},previews:{}}};
 const win={isDestroyed:()=>false,isVisible:()=>true,webContents:{executeJavaScript:async(code)=>{
  f.reads.push(code);
  return require('node:vm').runInNewContext(code,{MouseHomeNoteTarget:(kind,value)=>{
   if(kind==='select')f.selector=value;return f.note&&{...f.note};
  },MouseHomeCaptureTarget:()=>f.capture&&{...f.capture}});
 },send(name,{homeShell}){
  assert.equal(name,'mouse:activate-tab');f.received.push(homeShell);
  const pending=browser.mouseDesktops.homeShell;
  queueMicrotask(async()=>{
   try{
    f.before?.();
    const task=pending.take(homeShell.ticket);f.tasks.push(task);
    assert.throws(()=>pending.take(homeShell.ticket));
    assert.equal(pending.verify(homeShell.ticket),true);
    await f.onTask?.(task,pending,homeShell.ticket);
    if(reply)pending.finish(homeShell.ticket,true,f.report);else pending.finish(homeShell.ticket,false);
   }catch(error){f.errors.push(error);abort.abort();}
  });
 }}};
 const bridge=createShell({browser,win,lease,signal:abort.signal,enabled,scope});
 return Object.assign(f,{browser,win,page,wc,abort,lease,bridge,
  run:(target,value='',shellProof)=>bridge.perform({id:'one'},{target,value,shellProof,action:commands.catalogue.find(x=>x.id===target)?.action},()=>f.allowed)});
}

test('native controls require their own explicit grant, not webpage session consent',async()=>{
 const f=fixture({enabled:false});assert.deepEqual(f.bridge.list(),[]);
 assert.equal(await f.bridge.prepare({target:'theme:dark',action:'apply_setting',kind:'click'},''),null);
 await assert.rejects(f.run('theme:dark'));assert.deepEqual(f.received,[]);
 assert.equal(f.lease.allows('apply_setting'),true);
 assert.equal(f.lease.allows('open_capture'),false);
});

test('notebook target is pinned before approval and changed notes cannot receive an append',async()=>{
 for(const change of [f=>{f.note.id='other-note';},f=>{f.note.revision++;},f=>{f.note.version++;},f=>{f.note=null;}]){
  const f=fixture(),item={target:'notebook:append',action:'write_note',kind:'type'};
  assert.equal(await f.bridge.prepare(item,'New text'),'New text');
  assert.deepEqual(item.shellProof,{id:'fixture-note',revision:1,version:0});
  change(f);
  await assert.rejects(f.run('notebook:append','New text',item.shellProof));
  assert.deepEqual(f.received,[]);
 }
 const f=fixture(),item={target:'notebook:append',action:'write_note',kind:'type'};
 assert.equal(await f.bridge.prepare(item,'New text'),'New text');
 assert.match(await f.run('notebook:append','New text',item.shellProof),/подтвердил/);
 assert.deepEqual(f.tasks[0].noteTarget,item.shellProof);
 await assert.rejects(f.run('notebook:append','New text'));
});

test('trusted shell receives a one-use command and acknowledgement before a success receipt',async()=>{
 const f=fixture();assert.match(await f.run('theme:dark'),/подтвердил/);
 assert.deepEqual(f.tasks,[{id:'theme:dark',value:''}]);
 assert.equal(f.browser.mouseDesktops.homeShell,undefined);
 assert.deepEqual(Object.keys(f.received[0]).sort(),['from','ticket']);
 assert.deepEqual(f.errors,[]);
 const failed=fixture({reply:false});assert.match(await failed.run('panel:notebook'),/не подтвердил/);
});

test('existing-note selection stays literal and all note edits and exports retain the reviewed target',async()=>{
 for(const [target,value] of [['notebook:select','A "quoted" note'],['notebook:rename','Renamed'],['notebook:replace','Changed\ntext'],
  ['notebook:copy',''],['notebook:export-md',''],['notebook:export-txt','']]){
  const f=fixture(),descriptor=commands.catalogue.find(x=>x.id===target),item={...descriptor,target};
  assert.equal(await f.bridge.prepare(item,value),value);
  assert.deepEqual(item.shellProof,{id:'fixture-note',revision:1,version:0});
  if(target==='notebook:select')assert.equal(f.selector,value);
  f.note.version++;
  await assert.rejects(f.run(target,value,item.shellProof));assert.equal(f.tasks.length,0);
 }
 const f=fixture(),item={target:'notebook:copy',action:'native_clipboard',kind:'click'};
 await f.bridge.prepare(item,'');
 f.onTask=(task,pending,ticket)=>{
  assert.equal(pending.verify(ticket,'notebook:copy',{id:task.noteTarget.id}),true);
  assert.throws(()=>pending.verify(ticket,'notebook:export-md',{id:task.noteTarget.id}));
  assert.throws(()=>pending.verify(ticket,'notebook:copy',{id:'other-note'}));
  assert.throws(()=>pending.verify(ticket,'notebook:copy'));
 };
 assert.match(await f.run(item.target,'',item.shellProof),/подтвердил/);assert.deepEqual(f.errors,[]);
 assert.equal(f.lease.allows('native_clipboard'),false);assert.equal(f.lease.allows('native_file'),false);
});

test('capture actions bind the open editor snapshot before approval and native effects bind an exact command',async()=>{
 for(const change of [f=>{f.capture.session++;},f=>{f.capture.revision++;},f=>{f.capture.width++;},f=>{f.capture=null;}]){
  const f=fixture(),item={target:'capture:undo',action:'apply_setting',kind:'click'};
  assert.equal(await f.bridge.prepare(item,''),'');change(f);
  await assert.rejects(f.run(item.target,'',item.shellProof));assert.equal(f.tasks.length,0);
 }
 const f=fixture(),item={target:'capture:copy',action:'native_clipboard',kind:'click'};
 await f.bridge.prepare(item,'');
 f.onTask=async(task,pending,ticket)=>{
  assert.deepEqual(task.captureTarget,{session:1,revision:1,width:1200,height:800});
  assert.equal(pending.verify(ticket,'capture:copy'),true);
  assert.throws(()=>pending.verify(ticket,'capture:save'));
  // A manually opened editor may still copy locally, but never seeds an AI
  // transfer without the grant's approved native capture source.
  assert.equal(await pending.captureExport(ticket,Buffer.alloc(0),null),false);
  await assert.rejects(pending.captureExport(ticket,Buffer.alloc(0),null));
 };
 assert.match(await f.run(item.target,'',item.shellProof),/подтвердил/);assert.deepEqual(f.errors,[]);
});

test('window commands keep the original source pane through approval and verify native id and pane',async()=>{
 const prepare=async f=>{const item={target:'window:pin',action:'apply_setting',kind:'click'};
  assert.equal(await f.bridge.prepare(item,'',{id:'one',roomId:'room'}),'');return item;};
 for(const during of ['approval','take']){
  const f=fixture(),item=await prepare(f);
  const moved=()=>{f.layout={slots:{p2:'one'}};};
  if(during==='approval')moved();else f.before=moved;
  await f.run(item.target,'',item.shellProof).catch(()=>{});assert.equal(f.tasks.length,0);
 }
 const f=fixture(),item=await prepare(f);
 f.onTask=(task,pending,ticket)=>{
  assert.deepEqual(task.windowTarget,{id:'one',desk:'room',pane:'p1'});
  assert.equal(pending.verify(ticket,'window:pin',{id:'one',pane:'p1'}),true);
  for(const target of [{id:'other',pane:'p1'},{id:'one',pane:'p2'},{id:'one'}])assert.throws(()=>pending.verify(ticket,'window:pin',target));
  assert.throws(()=>pending.verify(ticket,'window:unpin',{id:'one',pane:'p1'}));
 };
 assert.match(await f.run(item.target,'',item.shellProof),/подтвердил/);assert.deepEqual(f.errors,[]);
});

test('native fullscreen and restore refuse a source pane moved after the command was taken',async()=>{
 for(const target of ['window:fullscreen','window:restore']){
  const f=fixture(),item={target,action:'apply_setting',kind:'click'};
  assert.equal(await f.bridge.prepare(item,'',{id:'one',roomId:'room'}),'');
  f.onTask=(task,pending,ticket)=>{
   const detail={id:task.windowTarget.id,pane:task.windowTarget.pane};
   assert.equal(pending.verify(ticket,target,detail),true);
   assert.throws(()=>pending.verify(ticket,target,{id:detail.id}));
   f.layout={slots:{p2:'one'}};
   assert.throws(()=>pending.verify(ticket,target,detail));
   f.layout={slots:{p1:'one'}};
   assert.equal(pending.verify(ticket,target,detail),true);
  };
  assert.match(await f.run(target,'',item.shellProof),/подтвердил/);
  assert.deepEqual(f.errors,[]);
 }
});

async function reopenFixture(t,command='window:reopen',take=true){
 const f=fixture();let opened;
 const ready=new Promise(resolve=>{opened=resolve;});
 f.win.webContents.send=(_name,{homeShell})=>{
  const pending=f.browser.mouseDesktops.homeShell,key=homeShell.ticket;
  if(take)pending.take(key);
  opened({pending,key});
 };
 t.after(()=>f.abort.abort());
 const result=f.run(command),native=await ready;
 return Object.assign(f,native,{result});
}

test('native history alone registers one exact canonical reopen URL and only one opening consumes it',async t=>{
 const f=await reopenFixture(t),url='https://example.org/closed?q=1#part';
 assert.equal(f.pending.takeReopen(f.key,url),false);
 for(const value of ['file:///tmp/note','javascript:alert(1)','https://user:pass@example.org/',
  'HTTPS://example.org/','https://example.org',' https://example.org/','https://example.org/'+'x'.repeat(8192)])
  assert.equal(f.pending.allowReopen(f.key,value),false,value);
 assert.equal(f.pending.allowReopen('other-ticket',url),false);
 assert.equal(f.pending.allowReopen(f.key,url),true);
 assert.equal(f.pending.allowReopen(f.key,url),false);
 assert.equal(f.pending.allowReopen(f.key,'https://example.org/other'),false);
 assert.equal(f.pending.takeReopen(f.key,'https://example.org/other'),false);
 assert.equal(f.pending.takeReopen('other-ticket',url),false);
 assert.equal(f.pending.takeReopen(f.key,url),true);
 assert.equal(f.pending.takeReopen(f.key,url),false);
 f.pending.finish(f.key,true);assert.match(await f.result,/подтвердил/);
 assert.equal(f.pending.allowReopen(f.key,url),false);assert.equal(f.pending.takeReopen(f.key,url),false);
 const http=await reopenFixture(t);assert.equal(http.pending.allowReopen(http.key,'http://example.org/'),true);
 http.pending.finish(http.key,false);assert.equal(http.pending.takeReopen(http.key,'http://example.org/'),false);await http.result;
});

test('reopen capability requires a taken reopen command and expires with Stop, grant, owner or source context',async t=>{
 const url='https://example.org/closed';
 for(const [command,take] of [['theme:dark',true],['window:reopen',false]]){
  const f=await reopenFixture(t,command,take);
  assert.equal(f.pending.allowReopen(f.key,url),false);assert.equal(f.pending.takeReopen(f.key,url),false);
  f.abort.abort();await f.result;
 }
 const changes=[f=>f.abort.abort(),f=>f.lease.stop(),f=>{f.allowed=false;},
  f=>{f.browser.mouseDesktops.homeShell={};},f=>{f.browser.mouseDesktops={...f.browser.mouseDesktops};},
  f=>{f.browser.mouseDesktops.bank.active='other';},f=>{f.page.navigationEpoch++;},
  f=>{f.wc.mainFrame={detached:false};},f=>{f.wc.getURL=()=> 'https://example.org/changed';},
  f=>{f.browser.privateMode=true;},f=>{f.browser.mouseDesktops.previews.locked=true;}];
 for(const registerFirst of [false,true])for(const change of changes){
  const f=await reopenFixture(t);
  if(registerFirst)assert.equal(f.pending.allowReopen(f.key,url),true);
  change(f);
  assert.equal(f.pending.allowReopen(f.key,url),false);
  assert.equal(f.pending.takeReopen(f.key,url),false);
  f.abort.abort();await f.result;
 }
});

test('Stop, replaced document, wrong room and in-flight revocation prevent shell execution',async()=>{
 for(const change of [f=>f.abort.abort(),f=>{f.allowed=false;},f=>{f.page.navigationEpoch++;},f=>{f.browser.mouseDesktops.bank.active='other';},f=>{f.browser.privateMode=true;}]){
  const f=fixture();f.before=()=>change(f);
  await f.run('theme:light').catch(()=>{});
  assert.equal(f.tasks.length,0);assert.equal(f.browser.mouseDesktops.homeShell,undefined);
 }
});

test('catalogue rejects arbitrary commands, permission changes and unexpected values',async()=>{
 for(const id of ['homeAccess:enable','privacy:off','passwords:copy','shell','__proto__','constructor'])assert.throws(()=>commands.request(id,''));
 assert.throws(()=>commands.request('theme:dark','script'));
 assert.throws(()=>commands.request('notebook:create',' '));
 assert.throws(()=>commands.request('notebook:create','x'.repeat(20001)));
 assert.throws(()=>commands.request('notebook:create','a\u0000b'));
 assert.deepEqual(commands.request('notebook:create','# План\n\nПервый пункт\t😀'),{id:'notebook:create',value:'# План\n\nПервый пункт\t😀'});
 const f=fixture();await assert.rejects(f.run('unknown'));assert.equal(f.received.length,0);
});

test('catalogue routes only supported methods and preserves multiline note text',async()=>{
 const seen=[];
 const api=Object.fromEntries(['settings','theme','language','notebook','capture','panel'].map(name=>[name,async(...args)=>{seen.push([name,...args]);return true;}]));
 for(const [id,value]of [['settings:appearance',''],['theme:glass',''],['language:en',''],['notebook:create','a\nb'],['capture:editor',''],['panel:home','']])assert.equal(await commands.apply({id,value},api),true);
 assert.deepEqual(seen,[['settings','appearance'],['theme','glass'],['language','en'],['notebook','create','a\nb'],['capture','editor',''],['panel','home']]);
});

test('whole Home document ticket reports verified data only within the assigned scope',async()=>{
 for(const scope of ['selected','room','home']){
  const f=fixture({scope});f.report='{"page":1}';
  assert.equal(f.bridge.list().some(c=>c.target==='document:inspect'),scope==='home');
  if(scope==='home')assert.match(await f.run('document:inspect','{}'),/page/);
  else await assert.rejects(f.run('document:inspect','{}'));
  f.lease.stop();await assert.rejects(f.run('document:inspect','{}'));
 }
});
