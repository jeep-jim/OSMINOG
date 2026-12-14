'use strict';
// Exercise the real renderer router and pane ordering with a local room model.
// Window, layout IPC and navigation are simulated; no site is contacted.
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const L=require('./mouse/layout.js');
const source=fs.readFileSync(require.resolve('./mouse/voice-route.js'),'utf8');
const vk='https://vk.com',tg='https://web.telegram.org',ai='https://chatgpt.com';
function setup(){
 const calls=[];
 const rooms=[{id:'home'},{id:'two'}];
 const tabs=[
  {id:'t',url:tg+'/k/'},{id:'music',url:vk+'/audio55'},{id:'feed',url:vk+'/feed'},
  {id:'side',url:ai+'/c/1',lane:'side'}
 ];
 // Deliberately out of dictionary and numeric order after a split.
 const tree={axis:'x',ratio:.5,a:{id:'p9'},b:{id:'p3'}};
 const m={ready:true,desktopId:'home',state:{tabs,desktops:{items:rooms}},tree,
  slots:{p3:'music',p9:'t'},active:'p9',aiOpen:true,aiId:'side',pinnedPanes:{}};
 let handle,reply;
 const ctx={URL,document:{querySelector:()=>m.modal}};
 vm.runInNewContext(source,ctx);
 const tab=id=>m.state.tabs.find(t=>t.id===id);
 const selected=()=>tab(m.classicTabId||m.slots[m.active]);
 function restore(){m.classicTabId='';m.focusPane='';m.focusAI=false;}
 ctx.installMouseVoiceRoute({m,tab,selected,leaves:L.leaves,
  N:{onVoiceHomeRequest:fn=>handle=fn,voiceHome:async(action,data)=>{assert.equal(action,'route');reply=data;}},
  setActive:p=>{m.active=p;},layoutNow:async()=>{m.afterLayout?.();},canChangeView:()=>!m.fullscreen,
  switchDesktop:async id=>{
   calls.push('room '+id);restore();m.desktopId=id;m.tree=L.preset(2);m.slots={p1:'local',p2:''};m.active='p1';
   m.state.tabs=[{id:'local',url:tg+'/a/'}];m.afterSwitch?.();
  },
  activateDesktopTab:async({desk,id})=>{
   calls.push('show '+desk+' '+id);restore();
   if(tab(id).lane==='side'){m.aiId=id;m.aiOpen=true;}else m.classicTabId=id;
  },
  returnToWindows:async()=>{calls.push('grid');restore();m.afterReturn?.();},
  expandAI:async()=>{calls.push('expand AI');m.focusAI=true;},
  prepareCompanion:async()=>{calls.push('prepare companion');m.libraryOpen=false;m.flashOpen=false;},
  openAI:async url=>{calls.push('open AI '+url);const item={id:'new-side',url,lane:'side'};m.state.tabs.push(item);m.aiId=item.id;m.aiOpen=true;m.aiFolded=null;},
  openPage:async(url,slot,available)=>{
   if(slot&&!available())return null;
   calls.push('open '+url+' '+(slot||''));const item={url,id:'new'};m.state.tabs.push(item);
   if(slot){m.slots[slot]=item.id;m.active=slot;}else m.classicTabId=item.id;
   return item;
  }
 });
 async function run(kind,opts={}){
  reply=null;await handle({kind,id:'query',until:Date.now()+5000,...opts});
  assert.equal(reply.id,'query');return reply;
 }
 return {m,run,calls,tab};
}
test('focus and back preserve the grid, including native pane and AI focus',async()=>{
 const {m,run,calls}=setup(),before=JSON.stringify([m.tree,m.slots]);
 assert.equal((await run('focus')).tabId,'t');assert.equal(m.classicTabId,'t');
 await run('focus');assert.equal(calls.length,1);
 assert.equal((await run('grid',{slot:2})).ok,false);assert.equal(m.classicTabId,'t');
 assert.equal((await run('grid')).ok,true);assert.equal(m.classicTabId,'');
 m.focusPane='p3';assert.equal((await run('grid')).tabId,'music');assert.equal(m.focusPane,'');
 assert.equal((await run('focus',{origin:ai})).tabId,'side');assert.equal(m.focusAI,true);
 assert.equal((await run('grid')).ok,true);assert.equal(m.focusAI,false);
 assert.equal((await run('focus',{slot:2})).tabId,'music');
 assert.equal(JSON.stringify([m.tree,m.slots]),before);
});
test('room switch resolves the destination layout; slot placement never evicts an unrelated or pinned tab',async()=>{
 const {m,run,calls}=setup();
 assert.equal((await run('focus',{room:2,slot:1,origin:tg})).tabId,'local');
 assert.deepEqual(calls,['room two','show two local']);
 assert.equal((await run('open',{slot:1,url:vk+'/'})).ok,false);
 m.pinnedPanes.p2='';assert.equal((await run('open',{slot:2,url:vk+'/'})).ok,false);
 delete m.pinnedPanes.p2;
 assert.equal((await run('open',{slot:2,url:vk+'/audio'})).tabId,'new');
 assert.deepEqual(m.slots,{p1:'local',p2:'new'});
 assert.equal((await run('open',{slot:1,url:tg+'/'})).tabId,'local');
 assert.equal(m.active,'p1');assert.equal(calls.filter(c=>c.startsWith('open')).length,1);
});
test('distinct media pages, ambiguous service names and empty music choices stay separate',async()=>{
 const {run,tab,calls}=setup();
 assert.equal((await run('locate',{origin:vk})).missing,undefined);
 assert.equal((await run('locate',{origin:vk})).ok,false);
 assert.equal((await run('locate',{origin:vk,music:true})).tabId,'music');
 assert.equal((await run('locate',{origin:vk,music:true,slot:1})).missing,undefined);
 tab('music').audible=true;assert.equal((await run('locate')).tabId,'music');
 tab('t').audible=true;assert.equal((await run('locate')).ok,false);
 assert.equal((await run('locate',{slot:1})).tabId,'t');
 assert.equal(calls.length,0);
 assert.equal((await run('open',{url:vk+'/audio',matchOrigin:false})).tabId,'music');
 tab('music').url=vk+'/audio-settings';
 assert.equal((await run('locate',{origin:vk,music:true})).missing,true);
 assert.equal((await run('open',{url:vk+'/audio'})).tabId,'new');
 assert.equal(tab('feed').url,vk+'/feed');
});
test('room, private, dialog, placement, and deadline checks reject stale commands',async()=>{
 const {run,m,calls}=setup();
 for(const opts of [{room:0},{room:3},{slot:0},{slot:3},{slot:1.5},{origin:'https://vk.com.evil.test'},{until:0}]){
  assert.equal((await run('focus',opts)).ok,false);
 }
 for(const flag of ['modal','drag','swapDrag','fullscreen','privateMode','switching']){
  m[flag]=true;assert.equal((await run('focus')).ok,false);m[flag]=false;
 }
 assert.deepEqual(calls,[]);
 m.afterSwitch=()=>{m.privateMode=true;};
 assert.equal((await run('open',{room:2,url:vk+'/audio'})).ok,false);
 assert.deepEqual(calls,['room two']);
 const b=setup();b.m.classicTabId='t';b.m.slots.p3='';
 b.m.afterReturn=()=>{b.m.slots.p3='feed';};
 assert.equal((await b.run('open',{slot:2,url:tg+'/'})).ok,false);
 assert.deepEqual(b.calls,['grid']);
 const c=setup();c.m.afterLayout=()=>{c.m.desktopId='other';};
 assert.equal((await c.run('locate',{slot:1})).ok,false);
});
test('companion restores the saved 13th-window ChatGPT without navigating either chat or touching the room grid',async()=>{
 const f=setup(),before=JSON.stringify([f.m.tree,f.m.slots]);f.m.state.tabs.push({id:'other-ai',url:'https://claude.ai/new',lane:'side'},{id:'ordinary-chat',url:ai+'/c/ordinary'});
 f.m.aiId='other-ai';f.m.aiSessions={[ai+'/']:'side'};f.m.classicTabId='ordinary-chat';f.m.libraryOpen=true;f.m.flashOpen=true;
 assert.equal((await f.run('companion')).tabId,'side');assert.equal(f.m.aiId,'side');assert.equal(f.tab('side').url,ai+'/c/1');assert.equal(f.tab('ordinary-chat').url,ai+'/c/ordinary');
 assert.equal(JSON.stringify([f.m.tree,f.m.slots]),before);assert.deepEqual(f.calls,['prepare companion','grid','show home side']);
 assert.equal(f.m.libraryOpen,false);assert.equal(f.m.flashOpen,false);
});
test('companion refuses ambiguous side chats and never adopts an ordinary ChatGPT or a mismatched saved service',async()=>{
 const qualified=setup();for(const options of [{room:2},{slot:1},{origin:ai},{pin:'side'}])assert.equal((await qualified.run('companion',options)).ok,false);assert.deepEqual(qualified.calls,[]);
 const ambiguous=setup();ambiguous.m.state.tabs.push({id:'side-two',url:ai+'/c/two',lane:'side'});ambiguous.m.aiId='';
 assert.equal((await ambiguous.run('companion')).ok,false);assert.deepEqual(ambiguous.calls,[]);
 ambiguous.m.aiSessions={[ai+'/']:'side-two'};assert.equal((await ambiguous.run('companion')).tabId,'side-two');
 const fresh=setup();fresh.m.state.tabs=fresh.m.state.tabs.filter(t=>t.lane!=='side');fresh.m.state.tabs.push({id:'ordinary-chat',url:ai+'/c/ordinary'});fresh.m.aiId='';
 assert.equal((await fresh.run('companion')).tabId,'new-side');assert.equal(fresh.tab('ordinary-chat').url,ai+'/c/ordinary');assert.ok(fresh.calls.includes('open AI https://chatgpt.com/'));
 const mismatch=setup();mismatch.tab('side').url='https://claude.ai/new';mismatch.m.aiSessions={[ai+'/']:'side'};
 assert.equal((await mismatch.run('companion')).ok,false);assert.deepEqual(mismatch.calls,[]);
});
test('real DOM and shipped openAI/activateDesktopTab preserve the saved conversation when another AI is selected',
 {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async t=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),browser=await chromium.launch({headless:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE});t.after(()=>browser.close());
 const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.route('**/*',route=>route.abort());
 await page.setContent('<!doctype html><html><body><select id="ai-select"></select><section id="side"></section></body></html>');await page.addScriptTag({content:source});
 const shell=fs.readFileSync(require.resolve('./mouse/browser.js'),'utf8'),a=shell.indexOf(' async function openAI('),b=shell.indexOf('\n const aiIcons=',a),activate=shell.match(/ async function activateDesktopTab\([^\n]+/)[0];assert.ok(a>=0&&b>a);
 await page.evaluate(({openCode,activate})=>{
  window.events=[];window.reply=null;window.handler=null;
  window.m={ready:true,locale:'ru',desktopId:'room',aiOpen:true,aiId:'claude',aiSessions:{'https://chatgpt.com/':'saved'},aiSites:[],tree:{id:'p1'},slots:{p1:'ordinary'},classicTabId:'ordinary',libraryOpen:true,flashOpen:true,state:{tabs:[
   {id:'saved',lane:'side',url:'https://chatgpt.com/c/keep-this-conversation'},{id:'claude',lane:'side',url:'https://claude.ai/new'},{id:'ordinary',url:'https://chatgpt.com/c/ordinary'}],desktops:{items:[{id:'room'}]}}};
  window.tab=id=>m.state.tabs.find(t=>t.id===id);window.$=s=>document.querySelector(s);window.presets=[];
  window.desktopUI={close(){}};window.setStatus=()=>{};window.renderAISites=()=>{};window.renderTree=()=>{};window.syncAIIcon=()=>{};window.save=()=>{};
  window.applySide=()=>{$('#side').textContent=tab(m.aiId)?.url||'';};
  window.returnToGrid=async()=>{m.classicTabId='';m.focusPane='';m.focusAI=false;};window.switchDesktop=()=>{throw Error('unexpected room switch');};window.showClassic=()=>{throw Error('unexpected ordinary chat selection');};
  window.stateReceiver={refresh:()=>true};window.N={onVoiceHomeRequest:fn=>handler=fn,voiceHome:async(_action,value)=>{reply=value;},browser:async(action,args)=>{
   events.push({action,args});if(action==='state')return m.state;
   if(action!=='open')throw Error('Unexpected navigation');const item={id:'new-side',url:args.url,lane:args.lane};m.state.tabs.push(item);return item;
  }};
  (0,eval)(openCode);(0,eval)(activate);
  installMouseVoiceRoute({N,m,tab,selected:()=>tab(m.slots.p1),openAI,activateDesktopTab,switchDesktop,leaves:()=>['p1'],setActive(){},layoutNow:async()=>{},canChangeView:()=>true,returnToWindows:returnToGrid,prepareCompanion:async()=>{m.libraryOpen=false;m.flashOpen=false;}});
  window.voiceRoute=async()=>{reply=null;await handler({id:'fixture',kind:'companion',until:Date.now()+5000});return reply;};
 },{openCode:shell.slice(a,b),activate});
 const before=await page.evaluate(()=>JSON.stringify([m.tree,m.slots]));assert.equal((await page.evaluate(()=>voiceRoute())).tabId,'saved');
 assert.equal(await page.locator('#side').innerText(),'https://chatgpt.com/c/keep-this-conversation');assert.equal(await page.evaluate(()=>events.length),0);
 await page.evaluate(async()=>{m.aiId='claude';await openAI('https://chatgpt.com/');});assert.equal(await page.locator('#side').innerText(),'https://chatgpt.com/c/keep-this-conversation');assert.equal(await page.evaluate(()=>events.length),0);
 await page.evaluate(()=>{m.aiId='claude';m.aiSessions={};m.state.tabs.push({id:'duplicate',lane:'side',url:'https://chatgpt.com/c/another'});});assert.equal((await page.evaluate(()=>voiceRoute())).ok,false);assert.equal(await page.evaluate(()=>m.aiId),'claude');
 await page.evaluate(()=>{m.state.tabs=m.state.tabs.filter(t=>!['saved','duplicate'].includes(t.id));});assert.equal((await page.evaluate(()=>voiceRoute())).tabId,'new-side');
 assert.equal(await page.evaluate(()=>tab('ordinary').url),'https://chatgpt.com/c/ordinary');assert.equal(await page.evaluate(()=>events.filter(e=>e.action==='open').length),1);
 assert.equal(await page.evaluate(()=>JSON.stringify([m.tree,m.slots])),before);assert.deepEqual(errors,[]);
});
