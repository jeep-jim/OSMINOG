'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createShell}=require('./mouse-home-shell.cjs');
const commands=require('./mouse/home-shell.js');
const {createSession}=require('./mouse-home-session.cjs');

function fixture({enabled=true,reply=true}={}){
 const abort=new AbortController(),lease=createSession({control:true,mode:'session'});lease.start();
 const f={allowed:true,received:[],tasks:[],replayed:[],errors:[],note:{id:'fixture-note',revision:1,version:0}};
 const wc={mainFrame:{detached:false},getURL:()=> 'https://example.org/chat',isDestroyed:()=>false,isLoadingMainFrame:()=>false};
 const page={id:'one',navigationEpoch:1,view:{webContents:wc}};
 const browser={privateMode:false,tabs:new Map([[page.id,page]]),mouseDesktops:{bank:{active:'room'},previews:{}}};
 const win={isDestroyed:()=>false,isVisible:()=>true,webContents:{executeJavaScript:async(code)=>{
  assert.equal(code,'globalThis.MouseHomeNoteTarget?.()');return f.note&&{...f.note};
 },send(name,{homeShell}){
  assert.equal(name,'mouse:activate-tab');f.received.push(homeShell);
  const pending=browser.mouseDesktops.homeShell;
  queueMicrotask(()=>{
   try{
    f.before?.();
    const task=pending.take(homeShell.ticket);f.tasks.push(task);
    assert.throws(()=>pending.take(homeShell.ticket));
    assert.equal(pending.verify(homeShell.ticket),true);
    if(reply)pending.finish(homeShell.ticket,true);else pending.finish(homeShell.ticket,false);
   }catch(error){f.errors.push(error);abort.abort();}
  });
 }}};
 const bridge=createShell({browser,win,lease,signal:abort.signal,enabled});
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
 assert.deepEqual(seen,[['settings','appearance'],['theme','glass'],['language','en'],['notebook','create','a\nb'],['capture'],['panel','home']]);
});
