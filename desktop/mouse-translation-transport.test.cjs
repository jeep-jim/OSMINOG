'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {createPageExecutor}=require('./mouse-page-translation.cjs');
const URL='https://news.example.org/article',TOKEN='a'.repeat(32);
function fixture(t){
 t.mock.timers.enable({apis:['setTimeout']});
 const sent=[],announcements=[],wc=new EventEmitter();
 Object.assign(wc,{ipc:new EventEmitter(),raw:URL,isDestroyed:()=>!!wc.dead,getURL:()=>wc.raw,
  isLoadingMainFrame:()=>true,executeJavaScriptInIsolatedWorld:()=>assert.fail('The full-load wrapper must not be used')});
 wc.mainFrame={send:(channel,packet)=>sent.push({channel,packet})};
 let allowed=true;
 const client=createPageExecutor(wc,{timeout:50,acceptDocument:()=>allowed,onDocument:changed=>announcements.push(changed)});
 t.after(()=>client.dispose());
 const event=(frame=wc.mainFrame,sender=wc)=>({sender,senderFrame:frame});
 const announce=(packet={},from=event())=>wc.ipc.emit('mouse:translation-document',from,{url:wc.raw,documentToken:TOKEN,...packet});
 const reply=(request,packet={},from=event())=>wc.ipc.emit('mouse:translation-result',from,
  {requestId:request.requestId,documentToken:request.documentToken,url:request.url,ok:true,value:{text:'visible words',declared:'en'},...packet});
 return {wc,sent,announcements,client,event,announce,reply,allow:value=>{allowed=value;}};
}
test('private frame transport runs while loading and accepts only its exact request, document and sender',async t=>{
 const f=fixture(t);f.client.probe();assert.equal(f.sent[0].channel,'mouse:translation-probe');
 f.announce({},f.event({}));assert.equal(f.client.document,null);
 f.announce({documentToken:'invalid'});assert.equal(f.client.document,null);
 f.allow(false);f.announce();assert.equal(f.client.document,null);
 f.allow(true);f.announce();const owner=f.client.document;assert.equal(owner.documentToken,TOKEN);
 let completed=false;const result=f.client.run(owner,{kind:'sample'}).then(value=>{completed=true;return value;});
 const {channel,packet}=f.sent.at(-1);assert.equal(channel,'mouse:translation-evaluate');
 assert.deepEqual(Object.keys(packet).sort(),['documentToken','op','requestId','url']);assert.deepEqual(packet.op,{kind:'sample'});
 assert.equal(f.wc.isLoadingMainFrame(),true);
 f.reply(packet,{},f.event({}));f.reply(packet,{},f.event(f.wc.mainFrame,{}));
 for(const mutation of [{requestId:'unknown'},{documentToken:'b'.repeat(32)},{url:URL+'?next'}])f.reply(packet,mutation);
 await Promise.resolve();assert.equal(completed,false);
 f.reply(packet);assert.deepEqual(await result,{text:'visible words',declared:'en'});
 f.announce();assert.deepEqual(f.announcements,[true,false]);
});
test('same-URL replacement invalidates pending work and rejects the previous document nonce',async t=>{
 const f=fixture(t);f.announce();const before=f.client.document;
 const pending=f.client.run(before,{kind:'sample'}),oldPacket=f.sent.at(-1).packet;
 const rejected=assert.rejects(pending,/document unavailable/);
 f.announce({documentToken:'b'.repeat(32)});await rejected;
 await assert.rejects(f.client.run(before,{kind:'sample'}),/document unavailable/);
 const next=f.client.run(f.client.document,{kind:'sample'}),packet=f.sent.at(-1).packet;
 f.reply(oldPacket);f.reply(packet,{documentToken:TOKEN});
 f.reply(packet);assert.equal((await next).declared,'en');
});
test('navigation invalidation and destroyed frames cancel pending work; a stalled preload has a deadline',async t=>{
 const f=fixture(t);f.announce();
 let pending=f.client.run(f.client.document,{kind:'sample'}),rejected=assert.rejects(pending,/document unavailable/);
 f.client.invalidate();await rejected;assert.equal(f.client.document,null);
 f.announce();pending=f.client.run(f.client.document,{kind:'sample'});rejected=assert.rejects(pending,/document unavailable/);
 t.mock.timers.tick(50);await rejected;
 pending=f.client.run(f.client.document,{kind:'sample'});rejected=assert.rejects(pending,/document unavailable/);
 f.wc.dead=true;f.wc.emit('destroyed');await rejected;
 assert.equal(f.wc.ipc.listenerCount('mouse:translation-document'),0);
 assert.equal(f.wc.ipc.listenerCount('mouse:translation-result'),0);
});
test('only undo may follow a same-document URL change and it still requires the original frame and nonce',async t=>{
 const f=fixture(t);f.announce();const owner=f.client.document;
 f.wc.raw=URL+'#section';
 await assert.rejects(f.client.run(owner,{kind:'collect',id:'job',url:URL}),/document unavailable/);
 const restored=f.client.run(owner,{kind:'restore',id:'job',url:URL}),packet=f.sent.at(-1).packet;
 assert.equal(packet.url,f.wc.raw);assert.equal(packet.op.url,f.wc.raw);
 f.reply(packet,{value:true});assert.equal(await restored,true);
 f.wc.mainFrame={};await assert.rejects(f.client.run(owner,{kind:'restore',id:'job',url:URL}),/document unavailable/);
});
test('same-document navigation restores original text after the URL commits, even when preload IPC is queued',async t=>{
 for(const working of [false,true])await t.test(working?'a late batch during navigation':'a completed translation',async child=>{
 const vm=require('node:vm'),{createPageTranslation}=require('./mouse-page-translation.cjs'),{install}=require('./mouse-translation-page.cjs');
 const next=URL+'#details',location={protocol:'https:',href:URL};
 const parent={isContentEditable:false,closest:()=>null,checkVisibility:()=>true};
 const original='The city has opened a new public library for people in the area.'.repeat(working?40:1);
 const originals=working?[original,original.replaceAll('city','town')]:[original];
 const nodes=originals.map(data=>({data,parentElement:parent,isConnected:true})),node=nodes[0];
 const document=Object.assign(new EventEmitter(),{body:{},contentType:'text/html',designMode:'off',documentElement:{lang:'en'},querySelector:()=>null,
  createTreeWalker:()=>{let index=0;return {nextNode:()=>nodes[index++]||null};}});
 const window=new EventEmitter();
 for(const target of [document,window]){target.addEventListener=target.on.bind(target);target.removeEventListener=target.removeListener.bind(target);}
 const context=vm.createContext({location,document,NodeFilter:{SHOW_TEXT:4},getComputedStyle:()=>({webkitTextSecurity:'none'})});
 const queue=[],ipcRenderer=new EventEmitter(),wc=Object.assign(new EventEmitter(),{raw:URL,session:{},ipc:new EventEmitter(),isDestroyed:()=>false,getURL:()=>wc.raw,
  mainFrame:{send:(channel,packet)=>queue.push({channel,packet})}});
 const browser={session:wc.session,project:'p',tabs:new Map(),pageStateChanged:()=>{}};
 const tab={id:'one',project:'p',visible:true,navigationEpoch:1,view:{webContents:wc}};browser.tabs.set(tab.id,tab);
 let batches=0,release;
 const service=createPageTranslation({browser,extensions:{chromiumId:id=>id},available:()=>true,locale:()=> 'ru',delay:100000,
  translate:async texts=>{if(working&&++batches===2)await new Promise(resolve=>{release=resolve;});return texts.map(()=> 'Переведённый текст');}});service.attach(tab);
 ipcRenderer.send=(channel,packet)=>wc.ipc.emit(channel,{sender:wc,senderFrame:wc.mainFrame},packet);
 const dispose=install({ipcRenderer,webFrame:{executeJavaScriptInIsolatedWorld:async(world,steps)=>{assert.equal(world,1492);return vm.runInContext(steps[0].code,context);}},
  window,document,location,crypto:{getRandomValues:bytes=>bytes.fill(4)}});
 child.after(()=>{release?.();dispose();wc.emit('destroyed');});
 async function flush(){for(let i=0;i<8;i++){for(const item of queue.splice(0))for(const fn of ipcRenderer.listeners(item.channel))await fn({},item.packet);await new Promise(resolve=>setImmediate(resolve));}}
 await flush();assert.equal(service.contextItem(tab).click(),true);await flush();
 assert.equal(service.snapshot(tab).translationStatus,working?'working':'done');assert.equal(node.data,'Переведённый текст');
 tab.navigationEpoch++;wc.emit('did-start-navigation',{},next,true,true);
 assert.equal(service.contextItem(tab),null,'No new action may use the document while its URL changes');
 if(working){assert.equal(typeof release,'function');release();await new Promise(resolve=>setImmediate(resolve));}
 location.href=next;wc.raw=next;wc.emit('did-navigate-in-page',{},next,true);await flush();
 assert.deepEqual(nodes.map(item=>item.data),originals);assert.deepEqual(service.snapshot(tab),{});
 });
});
