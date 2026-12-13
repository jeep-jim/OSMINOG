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
