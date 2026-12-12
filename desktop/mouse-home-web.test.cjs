'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {DesktopBank}=require('./mouse-desktops.cjs');
const {install}=require('./mouse-home-access.cjs');
const {parseProposal}=require('./mouse-home-web.cjs');
const binding=Buffer.alloc(32,42).toString('base64');
const gpt='https://chatgpt.com/c/owned-fixture';
function fixture(url=gpt){
 const bank=new DesktopBank(null,{},'darwin'),session={};bank.followPanel=true;
 const browser={privateMode:false,project:'main',tabs:new Map(),session,mouseDesktops:{bank,previews:{}}};
 const room=bank.active,dest='desk-1',other=bank.items.find(d=>d.id===dest);
 const f={browser,bank,room,dest,web:[],reads:0,writes:0,decisions:0,approved:false};
 function add(id,lane,url,desk=room){
  const wc=Object.assign(new EventEmitter(),{session,getURL:()=>url,getTitle:()=>id,isDestroyed:()=>false,isLoadingMainFrame:()=>false,
   mainFrame:{processId:10,routingId:20},async executeJavaScriptInIsolatedWorld(world,[{code}]){
    if(world===1491){f.web.push(code);return code.includes('"op":"insert"')?true:f.proposal;}
    if(world===1488){
     if(code.includes('"command":"list"'))return [{kind:'click',caption:'Next'}];
     if(code.includes('"command":"run"'))f.writes++;
     return true;
    }
    f.reads++;return {text:'Ответ из '+id+' — победа!',truncated:false};
   }});
  const page={id,lane,project:'main',view:{webContents:wc},siteColorDocument:url};
  browser.tabs.set(id,page);bank.assign(id,desk);return page;
 }
 const ai=add('ai','side',url),page=add('deep','main','https://chat.deepseek.com/a/chat/s/id');
 add('preview','side','https://preview.test/').previewOf='ai';
 add('foreign','main','https://another.test/',dest);add('other','side',url,dest);
 Object.assign(bank.current().layout,{slots:{p1:'deep'},aiOpen:true,aiId:'ai',aiSessions:{[url]:'ai'},aiWidth:410,aiPreviewRatio:.61});
 Object.assign(other.layout,{slots:{p1:'foreign'},aiOpen:true,aiId:'other',aiSessions:{[url]:'other'}});
 const tabs=()=>[...browser.tabs.values()];
 bank.reconcile(tabs());
 const win=Object.assign(new EventEmitter(),{isDestroyed:()=>false,webContents:Object.assign(new EventEmitter(),{isDestroyed:()=>false,send(){}})});
 const powerMonitor=new EventEmitter();
 let handle;
 const service=install({electron:{powerMonitor,ipcMain:{handle:(_,fn)=>{handle=fn;},removeHandler(){}},
  dialog:{showMessageBox:async()=>{f.decisions++;return {response:Number(f.approved)};}}},
  win,browser,trusted:event=>assert.equal(event,win),available:()=>true,webAvailable:true,apiAvailable:true,
  transport:async(_,signal,access)=>{f.access=access;await new Promise(resolve=>signal.addEventListener('abort',resolve));}});
 return Object.assign(f,{ai,page,url,powerMonitor,service,add,request:(action,args={})=>handle(win,action,{aiId:'ai',receiver:url,ids:['deep'],...args}),
  switchTo(id){bank.carryPanel(id,tabs());bank.select(id);},run:(name,args={})=>f.access.run({binding,name,args})});
}
for(const scope of ['room','home','selected'])test('active '+scope+' follows only the same receiver and preserves the originally allowed sources',async t=>{
 const f=fixture();t.after(()=>f.service.dispose());
 const wc=f.ai.view.webContents;
 assert.equal(f.request('enable',{scope}).phase,'waiting');
 const code=(await f.run('connect_mouse')).text.match(/\d{6}/)[0];
 f.switchTo(f.dest);
 assert.equal(f.request('confirm',{code}).phase,'connected');
 for(const id of [f.dest,f.room,f.dest,f.room]){
  f.switchTo(id);
  const list=await f.run('list_windows');
  assert.match(list.text,/chat.deepseek.com/);
  assert.equal(list.text.includes('another.test'),scope==='home');
  assert.equal(f.bank.members.preview,id);
  assert.equal(f.bank.members.other,f.dest);
  const p=f.bank.preferences();
  assert.equal(p.aiId,'ai');assert.equal(p.aiWidth,410);assert.equal(p.aiSessions[f.url],'ai');
  assert.deepEqual(p.slots,{p1:id===f.room?'deep':'foreign'});
  assert.equal(f.browser.tabs.get('ai').view.webContents,wc);
  assert.equal(f.request('state').roomId,f.room);
  assert.match((await f.run('read_window',{window:'w1'})).text,/победа!/);
 }
 assert.equal(f.bank.items.find(d=>d.id===f.dest).layout.aiSessions[f.url],'other');
 assert.equal(f.request('state').phase,'connected');
 wc.emit('did-start-navigation',{},'https://chatgpt.com/c/someone-else',true,true);
 assert.equal(f.request('state').phase,'off');
});
test('a closed panel never travels and receiver membership alone cannot unlock a replacement window',async t=>{
 const f=fixture();t.after(()=>f.service.dispose());
 f.request('enable',{scope:'home'});
 f.bank.current().layout.aiOpen=false;f.switchTo(f.dest);
 assert.equal(f.bank.members.ai,f.room);
 assert.equal(f.request('state').phase,'off');
});
test('web snapshots are preview only, never auto-send, and commands are unique and separately approved',async t=>{
 for(const url of [gpt,'https://claude.ai/chat/abc','https://gemini.google.com/app/1','https://chat.deepseek.com/a/chat/s/me','https://custom.test/chat']){
  const f=fixture(url);t.after(()=>f.service.dispose());
  const list=f.request('draft-list');
  assert.equal(f.reads,0);assert.equal(f.web.length,0);
  assert.ok(list.windows.find(x=>x.id==='deep'));
  const draft=await f.request('draft-prepare',{control:true});
  assert.match(draft.preview,/победа!/);assert.equal(f.web.length,0);assert.equal(f.reads,1);
  assert.doesNotMatch(draft.preview,/another.test/);
  f.switchTo(f.dest);
  assert.equal((await f.request('draft-insert')).inserted,true);
  assert.ok((await f.request('draft-insert')).error);
  assert.equal(f.web.length,1);
  f.proposal=JSON.stringify({action:'click',target:'c1',mouse:'wrong'});
  assert.ok((await f.request('draft-act')).error);assert.equal(f.decisions,0);
  f.proposal=JSON.stringify({action:'click',target:'c1',mouse:draft.preview.match(/mouse="([a-f0-9]+)"/)[1]});
  f.approved=url===gpt;
  const acted=await f.request('draft-act');
  assert.equal(!!acted.receipt,f.approved);assert.equal(f.decisions,1);assert.equal(f.writes,Number(f.approved));
  assert.ok((await f.request('draft-act')).error);assert.equal(f.decisions,1);
 }
});
test('no snapshots for login, credential, private, hidden, or changed documents',async t=>{
 for(const url of ['https://chatgpt.com/auth/login','https://evil.test/?access_token=example','http://any.test','https://name:pass@chat.deepseek.com/']){
  const f=fixture(url);t.after(()=>f.service.dispose());
  assert.ok((await f.request('draft-prepare')).error);assert.equal(f.reads,0);
 }
 for(const change of [f=>f.powerMonitor.emit('lock-screen'),f=>f.page.navigationEpoch=2,f=>f.browser.privateMode=true,
  f=>f.ai.view.webContents.getURL=()=>gpt+'-different',f=>f.bank.current().layout.aiOpen=false]){
  const f=fixture();t.after(()=>f.service.dispose());
  assert.ok((await f.request('draft-prepare')).preview);
  change(f);assert.ok(!(await f.request('draft-insert')).inserted);assert.equal(f.web.length,0);
 }
 assert.equal(parseProposal('{"mouse":"id","action":"click","target":"c1","extra":true}','id'),null);
});
function roomSelection(f,count){
 const ids=['deep'];
 for(let i=2;i<=count;i++){
  const id='window-'+i;
  f.add(id,'main','https://example.org/'+i);
  f.bank.current().layout.slots['p'+i]=id;
  ids.push(id);
 }
 return {scope:'room',roomId:f.room,ids,control:false};
}
test('room handoff previews up to 12 placed windows, marks truncation and inserts just once without actions',async t=>{
 const f=fixture();t.after(()=>f.service.dispose());
 const choice=roomSelection(f,12);
 f.add('outside','main','https://outside.test/');
 f.page.view.webContents.executeJavaScriptInIsolatedWorld=async()=>{
  f.reads++;return {text:'A'.repeat(12000),truncated:false};
 };
 const draft=await f.request('draft-prepare',choice);
 assert.equal(f.reads,12);assert.equal(f.web.length,0);assert.equal(f.access,undefined);
 assert.ok(draft.preview.length<=12000);assert.equal(draft.truncated,true);
 assert.match(draft.preview,/Текст сокращён/);assert.match(draft.preview,/window-12/);
 assert.doesNotMatch(draft.preview,/outside|foreign|another\.test|mouse="/);
 assert.equal((await f.request('draft-insert',choice)).inserted,true);
 assert.ok((await f.request('draft-insert',choice)).error);
 assert.ok((await f.request('draft-act',{...choice,control:true})).error);
 assert.equal(f.web.length,1);assert.equal(f.writes,0);assert.equal(f.decisions,0);
});
test('the room selection cannot be widened, redirected or used for control, even with one source',async t=>{
 for(const bad of [{control:true},{roomId:'elsewhere'},{ids:['foreign']},{ids:[]},{ids:['deep','deep']}]){
  const f=fixture();t.after(()=>f.service.dispose());
  assert.ok((await f.request('draft-prepare',{...roomSelection(f,1),...bad})).error);
  assert.equal(f.reads,0);assert.equal(f.web.length,0);
 }
 for(const [url,count] of [[gpt,13],['https://chatgpt.com.evil.test/c/a',1],['https://chatgpt.com/settings',1]]){
  const f=fixture(url);t.after(()=>f.service.dispose());
  assert.ok((await f.request('draft-prepare',roomSelection(f,count))).error);
  assert.equal(f.reads,0);
 }
});
test('room read or insertion is cancelled on changed selection, room, source, chat or lock',async t=>{
 for(const change of [f=>f.switchTo(f.dest),f=>f.powerMonitor.emit('lock-screen'),
    f=>f.browser.tabs.get('window-2').navigationEpoch=1,f=>f.ai.view.webContents.getURL=()=>gpt+'-different',
    f=>delete f.bank.current().layout.slots.p2,
    f=>{f.add('new','main','https://extra.test/');f.bank.current().layout.slots.p3='new';}]){
  const f=fixture();t.after(()=>f.service.dispose());
  const choice=roomSelection(f,2);
  assert.ok((await f.request('draft-prepare',choice)).preview);
  change(f);assert.ok(!(await f.request('draft-insert',choice)).inserted);assert.equal(f.web.length,0);
 }
 const f=fixture('https://chatgpt.com/');t.after(()=>f.service.dispose());
 const choice=roomSelection(f,1);
 assert.ok((await f.request('draft-prepare',choice)).preview);
 f.request('draft-stop');roomSelection(f,2);
 assert.ok((await f.request('draft-prepare',choice)).error);
 assert.equal(f.reads,1);assert.equal(f.web.length,0);
});
test('real isolated composer appends text without submission and rejects ambiguous or sensitive forms',
 {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
  const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
  const host=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE});
  t.after(()=>host.close());const page=await host.newPage();
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<form><textarea>draft</textarea></form><script>window.sent=0; document.forms[0].onsubmit=e=>{e.preventDefault();window.sent++};</script>'}));
  await page.goto(gpt);
  const cdp=await page.context().newCDPSession(page);
  const {frameTree}=await cdp.send('Page.getFrameTree');
  const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'mouse-web-fixture'});
  const f=fixture();t.after(()=>f.service.dispose());
  f.ai.view.webContents.executeJavaScriptInIsolatedWorld=async(world,[{code}])=>{
   assert.equal(world,1491);
   const reply=await cdp.send('Runtime.evaluate',{expression:code,contextId:executionContextId,returnByValue:true});
   assert.equal(reply.exceptionDetails,undefined);return reply.result.value;
  };
  const draft=await f.request('draft-prepare');
  assert.equal(await page.locator('textarea').inputValue(),'draft');
  assert.equal((await f.request('draft-insert')).inserted,true);
  assert.equal(await page.locator('textarea').inputValue(),'draft\n'+draft.preview+'\n');
  assert.equal(await page.evaluate(()=>window.sent),0);
  for(const html of ['<textarea></textarea><textarea></textarea>','<textarea></textarea><input type="password">']){
   await page.evaluate(value=>{document.body.innerHTML=value;},html);
   await f.request('draft-prepare');assert.ok((await f.request('draft-insert')).error);
   assert.equal(await page.locator('textarea').first().inputValue(),'');
  }
 });
