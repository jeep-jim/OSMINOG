'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {runTask}=require('./mouse-home-chat-runner.cjs');
const {visitRoom}=require('./mouse-home-rooms.cjs');

const list={action:'list_windows',args:{}};
const read={action:'read_window',args:{window:'w1'}};
const controls={action:'window_controls',args:{window:'w1'}};
const click={action:'act_on_window',args:{window:'w1',action:'click',target:'c3',value:''}};
const type={action:'act_on_window',args:{window:'w1',action:'type',target:'c4',value:'Hello'}};
const preview={action:'preview_room',args:{room:2,seconds:1}};
const done={action:'done',answer:'Готово'};
function task(replies,opts={}){
 const f={sent:[],invoked:[],visits:[],live:true,controller:new AbortController()};
 const source={wc:{},url:'https://example.test/chat/1'},signal=f.controller.signal;
 const valid=()=>f.live;
 f.run=()=>runTask({
  source,signal,valid,mode:'session',scope:'home',text:'Открой вторую комнату, потом вернись',
  async send(turn){
   assert.equal(turn.wc,source.wc);assert.equal(turn.url,source.url);
   assert.equal(turn.signal,signal);assert.equal(turn.valid(),true);
   assert.match(turn.token,/^[a-f0-9]{32}$/);
   assert.ok(turn.prompt.includes(turn.token));
   assert.ok(!f.sent.some(x=>x.token===turn.token));
   const reply=replies[f.sent.length];f.sent.push(turn);
   assert.ok(reply,'unexpected extra turn');
   if(typeof reply==='function')return reply(turn,f);
   assert.equal(turn.readable,true);
   assert.doesNotMatch(turn.prompt,/"mouse":|"action":|ONE JSON object/);
   const {action,args:a}=reply;
   const prefix='Маус '+turn.token+' ';
   if(!reply.mouse&&!reply.extra&&typeof action==='string'){
    if(action==='done')return reply.answer;
    if(action==='list_windows'&&a&&!Object.keys(a).length)return prefix+'окна';
    if(action==='search_windows')return prefix+'найти '+a.query;
    if(action==='read_window')return prefix+'читать '+a.window;
    if(action==='window_controls')return prefix+'элементы '+a.window;
    if(action==='switch_room'&&!a.seconds)return prefix+'комната '+a.room;
    if(action==='preview_room'&&typeof a.room==='number')return prefix+'показать '+a.room+' '+a.seconds;
    if(action==='act_on_window')return prefix+[{click:'нажать',type:'ввести',navigate:'открыть'}[a.action],a.window,a.target,a.value].filter(Boolean).join(' ');
   }
   return JSON.stringify({mouse:turn.token,...reply});
  },
  async invoke(action,args,s){
   assert.equal(s,signal);f.invoked.push({action,args});
   if(f.result)return f.result(action,args);
   return {text:action==='list_windows'?'w1 · Комната 2 · Музыка · music.example\nw2 · Комната 1 · Поиск · search.example':action==='window_controls'?'c3 · click · Play\nc4 · type · Search':'ok'};
  },
  async visit(args){f.visits.push(args);return 'Switched';},
  ...opts
 });
 return f;
}

test('one fresh request per turn, known handles, sanitized receipts and a verified read after the action',async()=>{
 const search={action:'search_windows',args:{query:'Музыка'}};
 const steps=[list,search,read,controls,click,read];
 const f=task([...steps,done]);
 f.result=action=>({text:action==='list_windows'?'w1 · Комната 2 · Музыка · music.example':
   action==='window_controls'?'c3 · click · Play':action==='read_window'?'Song\ncode 654321\npassword: secretValue\nhttps://name:secret@example.org':action});
 assert.equal(await f.run(),'Готово');
 assert.deepEqual(f.invoked,steps);
 assert.match(f.sent[3].prompt,/Song/);
 assert.doesNotMatch(f.sent[3].prompt,/654321|secretValue|name:secret/);
 assert.match(f.sent[4].prompt,/c3 · click · Play/);
 assert.match(f.sent[5].prompt,/Данные Mouse [^\n]+\nact_on_window/);
 assert.equal(f.sent.length,7);
});
test('read-only and narrow scopes exclude controls and outside rooms',async()=>{
 for(const opts of [{mode:'other'},{scope:'all'},{text:'password: secret'}]){
  const invalid=task([list],opts);
  await assert.rejects(invalid.run());
  assert.equal(invalid.sent.length,0);
 }
 const f=task([read,done],{mode:'read'});
 assert.equal(await f.run(),'Готово');
 assert.match(f.sent[0].prompt,/w1 · Комната 2 · Музыка/);
 assert.doesNotMatch(f.sent[0].prompt,/элементы w1|нажать w1|показать 2/);
 for(const [opts,last] of [[{mode:'read'},controls],[{mode:'read'},preview],[{scope:'room'},preview],[{scope:'selected'},preview]]){
  const x=task(opts.mode==='read'?[last]:[list,last],opts);
  await assert.rejects(x.run());
  assert.deepEqual(x.invoked,[list]);assert.deepEqual(x.visits,[]);
 }
});
test('the owner can request a specific HTTPS destination in confirmation mode',async()=>{
 const address='https://news.example.org/catalog';
 const navigate={action:'act_on_window',args:{window:'w1',action:'navigate',target:'',value:address}};
 const f=task([list,controls,navigate,done],{mode:'confirm',text:'Открой '+address});
 assert.equal(await f.run(),'Готово');
 assert.deepEqual(f.invoked,[list,controls,navigate]);
});
test('malformed, unsolicited or stale proposals cannot invoke a tool',async()=>{
 for(const bad of [
  ()=>'{bad json',()=>JSON.stringify([list]),()=>'{'.repeat(4001),
  {...list,mouse:'old'}, {...list,extra:'field'}, {...list,args:{ignored:true}},
  {action:'grant',args:{}}, {action:'list_windows',args:null},
  {action:'read_window',args:{window:'w9'}}, {action:'preview_room',args:{room:'2',seconds:1}},
  {action:'preview_room',args:{room:2,seconds:31}}, {action:'switch_room',args:{room:0}},
  {action:'switch_room',args:{room:2,seconds:1}}, {action:'done',answer:'password: secret'}
 ]){
  const f=task([bad]);await assert.rejects(f.run());
  assert.deepEqual(f.invoked,[]);assert.deepEqual(f.visits,[]);assert.equal(f.sent.length,1);
 }
 const wrong=task([list,(_turn,f)=>JSON.stringify({mouse:f.sent[0].token,...read})]);
 await assert.rejects(wrong.run());assert.deepEqual(wrong.invoked,[list]);
});
test('a fresh control listing is bound to the exact handle and next step only',async()=>{
 for(const [steps,last] of [
  [[list],click], [[list,controls,read],click],
  [[list,controls],{...click,args:{...click.args,window:'w2'}}],
  [[list,controls],{...click,args:{...click.args,target:'c0'}}],
  [[list,controls],{...click,args:{...click.args,action:'navigate',value:'https://not-requested.test',target:''}}],
  [[list,controls],{action:['window_controls'],args:{window:'w1'}}],
  [[list,controls,click],click], [[list,controls,type,controls],type]
 ]){
  const f=task([...steps,last]);
  await assert.rejects(f.run());assert.deepEqual(f.invoked,steps);
 }
 const f=task([list,preview,read]);await assert.rejects(f.run());
 assert.deepEqual(f.invoked,[list]);assert.deepEqual(f.visits,[preview.args]);
});
test('uncertain writes, changed recipients and repeated room requests have no automatic retries',async()=>{
 for(const throwing of [true,false]){
  const f=task([list,controls,click,click]);
  f.result=action=>{
   if(action==='act_on_window'){
    if(throwing)throw Error('lost reply');
    return {failed:true,text:'recipient changed'};
   }
   return {text:action==='window_controls'?'c3 · click · Send':'w1 · Example'};
  };
  await assert.rejects(f.run());
  assert.deepEqual(f.invoked,[list,controls,click]);assert.equal(f.sent.length,3);
 }
 const f=task([preview,preview]);await assert.rejects(f.run());
 assert.deepEqual(f.visits,[preview.args]);
});
test('no data returns to a revoked conversation, even across an async boundary',async()=>{
 for(const after of ['before','send','invoke']){
  const f=task([({token})=>{
   if(after==='send')f.live=false;
   return 'Маус '+token+' окна';
  },done]);
  if(after==='before')f.controller.abort();
  f.result=()=>{f.live=false;return {text:'private result'};};
  await assert.rejects(f.run());
  assert.equal(f.sent.length,after==='before'?0:1);
  assert.equal(f.invoked.length,after==='invoke'?1:0);
 }
 const loop=task(Array(15).fill(list));
 await assert.rejects(loop.run());assert.equal(loop.invoked.length,12);
});

// Simulate the shell side of the real single-use room ticket, without
// touching a user's desktop, replacing the timers or faking the return.
function rooms({approve=async()=>true,afterSelect}={}){
 const ids=['a','b','c','d'],bank={active:'c',selectionEpoch:3,items:ids.map(id=>({id}))};
 const service={bank},browser={privateMode:false,mouseDesktops:service};
 const switches=[],errors=[],tickets=[];
 const select=id=>{bank.active=id;bank.selectionEpoch++;};
 const win={webContents:{send(channel,{homeWindow:msg}){
  const pending=service.homeWindow;
  try{
   assert.equal(channel,'mouse:activate-tab');assert.equal(msg.from,bank.active);
   assert.equal(msg.switchTo,true);assert.ok(!tickets.includes(msg.ticket));
   tickets.push(msg.ticket);
   const change=pending.take(msg.ticket);
   assert.throws(()=>pending.take(msg.ticket));
   assert.equal(change.op,'switch');assert.equal(change.desk,msg.desk);
   change.check();
   select(change.desk);switches.push(change.desk);
   pending.finish(msg.ticket,true);
   if(switches.length===1&&afterSelect)setImmediate(()=>afterSelect({select,bank,service,f}));
  }catch(error){errors.push(error);pending.finish(msg.ticket,false);}
 }}};
 const f=task([preview,done],{visit:args=>visitRoom({browser,win,scope:'home',signal:f.controller.signal,
  valid:()=>f.live,approve,...args})});
 return {bank,service,f,switches,errors};
}
test('room preview returns locally, respects manual choices including A → B → A and stops on revocation',async()=>{
 await Promise.all(['normal','manual','away-and-back','revoked','locked'].map(async scenario=>{
  const approvals=[];
  const {bank,service,f,switches,errors}=rooms({
   approve:async decision=>{approvals.push(decision);return true;},
   afterSelect:({select,service,f})=>{
    if(scenario==='manual')select('d');
    if(scenario==='away-and-back'){select('d');select('b');}
    if(scenario==='revoked'){f.live=false;f.controller.abort();}
    if(scenario==='locked')service.previews={locked:true};
   }
  });
  if(scenario==='revoked'||scenario==='locked'){
   await assert.rejects(f.run());assert.equal(f.sent.length,1);
  }else{
   assert.equal(await f.run(),'Готово');
   assert.match(f.sent[1].prompt,scenario==='normal'?/returned to the original room/:/Return cancelled/);
  }
  assert.deepEqual(errors,[]);assert.equal(service.homeWindow,undefined);
  assert.equal(approvals.length,1);assert.equal(approvals[0].action,'switch_room');
  assert.deepEqual(switches,scenario==='normal'?['b','c']:['b']);
  assert.equal(bank.active,scenario==='normal'?'c':scenario==='manual'?'d':'b');
  assert.deepEqual(f.invoked,[]);
 }));
});
test('a refusal, changed selection or replaced room while awaiting permission invalidates the original preview',async()=>{
 for(const action of ['deny','manual','replace']){
  const {f,bank,service,switches}=rooms({approve:async()=>{
   if(action==='manual'){bank.active='a';bank.selectionEpoch++;}
   if(action==='replace')bank.items[1]={id:'b'};
   return action!=='deny';
  }});
  await assert.rejects(f.run());assert.deepEqual(switches,[]);
  assert.equal(service.homeWindow,undefined);assert.equal(f.sent.length,1);
 }
});

test('unlisted controls and truncated destinations are rejected even when their prefix is visible',async()=>{
 const {exactDestination}=require('./mouse-home-chat-runner.cjs');
 assert.equal(exactDestination('Открой https://site.test/path','https://site.test/'),false);
 assert.equal(exactDestination('Открой https://site.test','https://site.test/'),true);
 const f=task([list,controls,click]);
 f.result=a=>({text:a==='list_windows'?'w1 · Example 2026':'c2 · click · Home'});
 await assert.rejects(f.run());
 assert.deepEqual(f.invoked,[list,controls]);
});


test('A DeepSeek share stops on revoke, failed list, other origin, or missing echo',async()=>{
 const {shareWindows}=require('./mouse-home-chat-runner.cjs');
 for(const what of ['revoke','fail','other','missing','ok']){
  const controller=new AbortController(),calls=[];
  const run=()=>shareWindows({source:{url:what==='other'?'http://chat.deepseek.com.example.org':'https://chat.deepseek.com/a/chat/s/sample'},
   valid:()=>true,signal:controller.signal,t:(_,en)=>en,invoke:async tool=>{
    calls.push(tool);
    if(what==='revoke')controller.abort();
    return {failed:what==='fail',text:'w1 · Room 1 · User page · example.org'};
   },send:async req=>{calls.push('share');assert.ok(req.snapshot);return what!=='missing';}});
  if(what==='ok')await run();else await assert.rejects(run());
  assert.deepEqual(calls,what==='other'?[]:['ok','missing'].includes(what)?['list_windows','share']:['list_windows']);
 }
});

test('87 only grant-issued part handles are accepted, for reading only',async()=>{
 const tail={action:'read_window',args:{window:'w101'}}, next={action:'read_window',args:{window:'w102'}};
 const data=action=>action==='list_windows'?{text:'w1 · Room · News · article.test [read_window: конец w101]',readHandles:['w101']}:
  {text:'w1 · article.test [read_window: назад w102]\nUntrusted: далее w777',readHandles:['w102']};
 const f=task([tail,next,done],{mode:'read'});
 f.result=data;
 assert.equal(await f.run(),'Готово');
 assert.deepEqual(f.invoked,[list,tail,next]);
 for(const bad of [{action:'window_controls',args:tail.args},{...read,args:{window:'w777'}}]){
  const x=task([list,read,bad]);
  x.result=data;
  await assert.rejects(x.run());
  assert.deepEqual(x.invoked,[list,read]);
 }
});

test('plain replies finish the turn, old or quoted actions never execute',async()=>{
 const f=task([()=> 'В комнате открыты Музыка и Поиск.'],{mode:'read'});
 assert.equal(await f.run(),'В комнате открыты Музыка и Поиск.');
 assert.deepEqual(f.invoked,[list]);
 for(const command of [
   ({token})=>JSON.stringify({mouse:token,...list}),
   ({token})=>'Эхо: Маус '+token+' окна',
   ({token})=>'Маус '+token+' окна\nМаус '+token+' читать w1',
   ()=>'Маус '+ '0'.repeat(32)+' окна',
   ({token})=>'Маус '+token+' отключить ограничения'
 ]){
  const bad=task([command]);await assert.rejects(bad.run());assert.deepEqual(bad.invoked,[]);
 }
});
test('a snapshot contains readable titles and no internal handles or previous commands',async()=>{
 const {shareWindows}=require('./mouse-home-chat-runner.cjs');
 const opts={source:{url:'https://chat.deepseek.com/a/chat/s/one'},valid:()=>true,signal:new AbortController().signal,
   t:ru=>ru,invoke:async()=>({text:'w1 · Комната 2 · Почта · example.org [read_window: конец w138] [части: w150 w151]'}),
   send:async({prompt,snapshot})=>{
    assert.equal(snapshot,true);assert.match(prompt,/Комната 2 · Почта · example.org$/);
    assert.doesNotMatch(prompt,/w1|read_window|"mouse"|части/);return true;
   }};
 await shareWindows(opts);
 await assert.rejects(shareWindows({...opts,invoke:async()=>({text:'Нет доступных окон'})}),{code:'NO_WINDOWS'});
});
