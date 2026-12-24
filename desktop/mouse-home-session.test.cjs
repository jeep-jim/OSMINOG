'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createSession,createTalk}=require('./mouse-home-session.cjs');
test('lease starts once after pairing and never extends, even after a clock change',()=>{
  let time=300000,ticks=0;
  const s=createSession({control:true,minutes:1,mode:'timed',now:()=>time,steady:()=>ticks});
  assert.equal(s.allows('scroll'),false);time+=100000;s.start();time+=4000;s.start();
  assert.equal(s.state().expiresAt,460000);assert.equal(s.allows('scroll'),true);
  for(const op of ['send','click','copy','type','download','close_window','draw','navigate'])assert.equal(s.allows(op),false);
  time-=70000;ticks=60000;assert.equal(s.valid(),false);s.start();assert.equal(s.valid(),false);
});
test('read-only or manual session grants no automatic actions, invalid durations fail closed',()=>{
  for(const minutes of [0,1.2,-3,'1',61,Infinity])assert.throws(()=>createSession({control:true,minutes}));
  for(const control of [true,false]){
    const s=createSession({control});s.start();assert.equal(s.allows('scroll'),false);s.stop();assert.equal(s.valid(),false);
  }
});

test('unlimited is explicit, nonpersistent, has no time cutoff, and never grants ordinary send',()=>{
 let wall=7777,steadyTime=813;
 const opts={minutes:undefined,control:true,mode:'timed',unlimited:true,now:()=>wall,steady:()=>steadyTime};
 const s=createSession(opts);
 assert.equal(s.allows('scroll'),false);
 s.start();wall+=365*86400000;steadyTime+=365*86400000;
 assert.equal(s.deadline(),Infinity);assert.equal(s.valid(),true);
 assert.equal(s.allows('scroll'),true);
 for(const act of ['send','type','talk','click','draw','download','copy'])assert.equal(s.allows(act),false);
 assert.deepEqual(JSON.parse(JSON.stringify(s.state())),{unlimited:true,expiresAt:0,mode:'timed',actions:0});
 s.stop();s.start();assert.equal(s.valid(),false);assert.equal(s.allows('scroll'),false);
 for(const extra of [{minutes:1},{control:false},{unlimited:1},{unlimited:'true'}])assert.throws(()=>createSession({...opts,...extra}));
 const next=createSession({control:true});next.start();assert.ok(Number.isFinite(next.deadline()));
});

test('session consent is explicit, finite or until Stop, never a blanket grant for future operations',()=>{
 const ops='scroll back forward reload focus_window switch_room type click send navigate open_room open_adjacent close_window copy search download draw talk'.split(' ');
 assert.throws(()=>createSession({mode:'session',control:false}));
 assert.throws(()=>createSession({mode:'everything',control:true}));
 for(const unlimited of [false,true]){
  let tick=0;
  const lease=createSession({control:true,mode:'session',unlimited,...(unlimited?{}:{minutes:1}),steady:()=>tick});
  assert.ok(ops.every(action=>!lease.allows(action)));
  lease.start();
  assert.ok(ops.every(action=>lease.allows(action)));
  assert.equal(lease.state().mode,'session');
  for(const action of ['unknown','enable','grant','eval','exec','login',null])assert.equal(lease.allows(action),false);
  tick=60000;
  assert.equal(lease.allows('send'),unlimited);
  lease.stop();lease.start();
  assert.ok(ops.every(action=>!lease.allows(action)));
 }
});

const flush=()=>new Promise(resolve=>setImmediate(resolve));
function dialogueFixture(t,{mode='timed',control=true,sourceURL='https://chat.deepseek.com/a/chat/s/source',
  targetURL='https://chatgpt.com/c/peer',decide=()=>1,io={}}={}){
 const {EventEmitter}=require('node:events');
 const session={},room={id:'room',name:'Стол 1',layout:{aiId:'source',aiOpen:true,slots:{p1:'peer'}}};
 const bank={active:'room',items:[room],members:{source:'room',peer:'room'}};
 const browser={privateMode:false,project:'main',session,tabs:new Map(),mouseDesktops:{bank,previews:{}}};
 function add(id,url,lane){
  const wc=Object.assign(new EventEmitter(),{session,mainFrame:{processId:1,routingId:id==='source'?1:2},
   getURL:()=>url,getTitle:()=>id==='peer'?'Рабочий\u202e  чат https://private.invalid/token':'source',
   isDestroyed:()=>false,isLoadingMainFrame:()=>false});
  const tab={id,project:'main',lane,siteColorDocument:url,navigationEpoch:0,view:{webContents:wc}};
  browser.tabs.set(id,tab);return {tab,wc};
 }
 const source=add('source',sourceURL,'side'),peer=add('peer',targetURL,'main');
 const lease=createSession({control,minutes:1,mode});lease.start();
 const abort=new AbortController(),turns=[],states=[],dialogs=[],finishes=[];
 let talk;
 talk=createTalk({browser,source,lease,valid:()=>true,signal:abort.signal,win:{},
  t:(ru,_en)=>ru,emit:()=>states.push(talk.status()),finish:(...args)=>finishes.push(args),
  electron:{dialog:{showMessageBox:async(_win,options)=>{dialogs.push(options);return {response:await decide({browser,source,peer})};}}},
  io:{execute:async(_p,op)=>['ready','check','release'].includes(op),sleep:async()=>{},
   exchange:args=>new Promise(resolve=>{turns.push({...args,resolve});args.echo?.();}),...io}});
 const row=()=>require('./mouse-home-reader.cjs').availableWindows(browser,{live:true}).find(r=>r.id==='peer');
 t.after(()=>{abort.abort();for(const turn of turns)turn.resolve('changed');});
 return {talk,browser,source,peer,lease,abort,turns,states,dialogs,finishes,row};
}

test('90 sidebar DeepSeek starts one approved, pinned AI exchange and reports only participant labels',async t=>{
 const f=dialogueFixture(t);
 assert.equal(await f.talk.startPeer(f.row(),'Короткий разговор'),true);await flush();
 assert.equal(f.dialogs.length,1);assert.equal(f.dialogs[0].defaultId,0);
 assert.equal(f.turns.length,1);assert.equal(f.turns[0].peer.wc,f.source.wc);
 assert.deepEqual(f.talk.status(),{site:'chatgpt.com',sourceName:'DeepSeek',peerName:'Рабочий чат [link]',sent:1,turn:'source'});
 const text='Ответ текущего собеседника';
 f.turns[0].resolve({answer:text});await flush();
 assert.equal(f.turns.length,2);assert.equal(f.turns[1].peer.wc,f.peer.wc);assert.equal(f.turns[1].text,text);
 assert.ok(!JSON.stringify(f.states).includes(text));
 assert.equal(await f.talk.startPeer(f.row(),'Повторный старт'),false);
 f.source.wc.emit('did-start-navigation',{isMainFrame:true});
 f.turns[1].resolve({answer:'Поздний ответ'});await flush();
 assert.equal(f.talk.status(),null);assert.equal(f.turns.length,2);
});

test('90 sidebar startPeer keeps read-only, rejection, document pins and existing session consent',async t=>{
 for(const scenario of ['readonly','reject','navigate','abort','unsupported','session']){
  const f=dialogueFixture(t,{control:scenario!=='readonly',mode:scenario==='session'?'session':'timed',
   sourceURL:scenario==='unsupported'?'https://chat.deepseek.com/login':undefined,
   decide:({peer})=>{
    if(scenario==='navigate')peer.tab.navigationEpoch++;
    if(scenario==='abort')f.abort.abort();
    return scenario==='reject'?0:1;
   }});
  assert.equal(await f.talk.startPeer(f.row(),'Обсуждение'),scenario==='session');await flush();
  assert.equal(f.turns.length,scenario==='session'?1:0);
  assert.equal(f.dialogs.length,['reject','navigate','abort'].includes(scenario)?1:0);
 }
});

test('90 messenger source may be DeepSeek but recipient name appears only after binding and consent remains explicit',async t=>{
 const f=dialogueFixture(t,{mode:'timed',targetURL:'https://web.telegram.org/k/#143'});
 f.peer.wc.executeJavaScriptInIsolatedWorld=async(world,[{code}])=>{
  assert.equal(world,1494);
  if(code.includes('"kind":"inspect"'))return {identity:'fixture',name:'Verified\nPerson'};
  if(code.includes('"kind":"init"'))return new Promise(()=>{});
  return true;
 };
 const pair=await f.talk.messengerOffer(f.row(),f.peer.wc);
 assert(pair);assert.equal(f.talk.status(),null);
 const topic='Короткий разговор';
 assert.equal(f.talk.start(pair,topic),false);
 assert(await f.talk.confirm(pair,topic,f.abort.signal));
 assert.equal(f.dialogs.length,1);assert.match(f.dialogs[0].detail,/deepseek/i);
 assert.match(f.dialogs[0].detail,/Verified Person/);
 assert(f.talk.start(pair,topic));await flush();
 assert.equal(f.talk.status().peerName,'Verified Person');
 assert.equal(f.talk.status().sourceName,'DeepSeek');assert.equal(f.turns.length,0);
 f.talk.stopConversation();assert.equal(f.talk.status(),null);
});
