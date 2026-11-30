'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {install,webURL}=require('./mouse-port-bridge.cjs');
function fixture(){
 const win=new EventEmitter(),entry='file:///owned/mouse/index.html',handlers=new Map(),insertions=[],shellCalls=[];let allowed=true,time=1000,probe=async()=>true;
 const ai={id:8,project:'owned',lane:'side',navigationEpoch:0,view:{webContents:{mainFrame:{processId:11,routingId:12,detached:false},isDestroyed:()=>false,getURL:()=> 'https://chat.deepseek.com/a/chat',executeJavaScriptInIsolatedWorld:async(...args)=>probe(...args),focus(){},insertText:async text=>insertions.push(text)}}};
 const browser={project:'owned',tabs:new Map([[8,ai]]),mouseDesktops:{bank:{active:'desk-a',members:{8:'desk-a'}}}};
 const wc={isDestroyed:()=>false,getURL:()=>entry,executeJavaScript:async source=>{shellCalls.push({method:source.slice(0,source.indexOf('(')),args:JSON.parse(source.slice(source.indexOf('(')+1,-1))});return{opened:true};}};
 Object.assign(win,{webContents:wc,isDestroyed:()=>false});const api=install({win,entry,browser,ipcMain:{handle:(name,call)=>handlers.set(name,call),removeHandler:name=>handlers.delete(name)},trusted:event=>{if(event!==wc)throw Error('Untrusted');},isAllowed:()=>allowed,now:()=>time});
 return{api,ai,browser,insertions,shellCalls,handlers,wc,win,probe:value=>{probe=value;},revoke:()=>{allowed=false;api.clear();},expire:()=>{time+=600001;},draft:async()=>{await api.sendToAI({text:'Owned selected phone text'});return shellCalls.at(-1).args.id;}};
}
test('phone URLs accept only bounded HTTP links without embedded credentials',()=>{
 assert.equal(webURL('https://example.test/path?q=1'),'https://example.test/path?q=1');
 for(const url of ['javascript:alert(1)','file:///private','https://user:secret@example.test/','https://example.test/'+ 'x'.repeat(8200)])assert.throws(()=>webURL(url));
});
test('a selected phone draft reaches only an explicit provider composer and never submits it',async()=>{
 const f=fixture(),id=await f.draft();assert.equal(f.shellCalls[0].method,'globalThis.MousePortOpenAIDraft');assert.equal(f.shellCalls[0].args.url,'https://chat.deepseek.com/');
 assert.deepEqual(await f.api.call('insert',{id,tabId:8}),{inserted:true});assert.deepEqual(f.insertions,['Owned selected phone text']);await assert.rejects(f.api.call('insert',{id,tabId:8}),/истёк/);
 await assert.rejects(f.api.sendToAI({text:'x',site:'arbitrary'}),/DeepSeek/);assert.throws(()=>f.handlers.get('mouse:port-bridge')({},'clear'),/Untrusted/);
});
test('wrong desktop, expiry, wrong site and missing composer cannot receive selected text',async()=>{
 for(const mutate of [f=>{f.browser.mouseDesktops.bank.active='desk-b';},f=>f.expire(),f=>{f.ai.view.webContents.getURL=()=> 'https://attacker.invalid/';},f=>f.probe(async()=>false)]){
  const f=fixture(),id=await f.draft();mutate(f);await assert.rejects(f.api.call('insert',{id,tabId:8}));assert.deepEqual(f.insertions,[]);
 }
});
test('same-URL reload or account/desktop changes during the composer probe revoke the insert',async()=>{
 for(const mutate of [f=>{f.ai.navigationEpoch++;},f=>{f.ai.view.webContents.mainFrame.routingId++;},f=>{f.browser.project='other';},f=>f.revoke()]){
  const f=fixture();let release;f.probe(()=>new Promise(resolve=>{release=resolve;}));const id=await f.draft(),pending=f.api.call('insert',{id,tabId:8});mutate(f);release(true);await assert.rejects(pending);assert.deepEqual(f.insertions,[]);
 }
});
test('an in-flight draft has one insert owner and clears on window close',async()=>{
 const f=fixture();let release;f.probe(()=>new Promise(resolve=>{release=resolve;}));const id=await f.draft(),first=f.api.call('insert',{id,tabId:8});await assert.rejects(f.api.call('insert',{id,tabId:8}),/уже выполняется/);release(true);await first;assert.equal(f.insertions.length,1);f.win.emit('closed');assert.equal(f.handlers.size,0);
});
