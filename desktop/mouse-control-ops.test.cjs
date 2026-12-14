'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const createDOM=require('./testfixtures/mouse-account-dom.cjs');
const source=fs.readFileSync(path.join(__dirname,'mouse/control-ops.js'),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const now=1797206400000,day=86400000;
const overview=()=>({now,start:now,days:Array.from({length:30},(_,i)=>({day:now-(29-i)*day,registered:i===29?3:0,
 active:i===29?1:null,logins:i===29?2:null,refreshes:i===29?4:null})),recent:[{id:2,at:now}],
 plans:{cheese:17,pro:1,unlimited:0,blocked:0},downloads:null});
function fixture(){
 const document=createDOM(),create=document.createElement;
 document.documentElement.lang='ru';
 document.createElement=tag=>{
  const node=create(tag);
  node.add=option=>node.append(option);
  node.contains=child=>{for(let p=child;p;p=p.parentElement)if(p===node)return true;return false;};
  node.removeEventListener=(type,fn)=>node.events.set(type,(node.events.get(type)||[]).filter(f=>f!==fn));
  node.dispatchEvent=e=>node.dispatch(e.type,e);
  return node;
 };
 const panel=document.createElement('section');panel.id='mouse-control';
 const refresh=document.createElement('button');refresh.id='mouse-control-refresh';
 const host=document.createElement('div');panel.append(refresh,host);document.body.append(panel);
 const context={document,Intl,Date,Event,crypto:require('node:crypto').webcrypto,
  Option:function(text,value){const option=document.createElement('option');option.textContent=text;option.value=value;return option;}};
 vm.runInNewContext(source,context);
 return {host,context,document,$:s=>host.querySelector(s),buttons:()=>host.querySelectorAll('button')};
}
test('overview draws real response fields, distinguishes untracked days and switches to all 30 days',async()=>{
 const f=fixture(),calls=[];
 const dispose=f.context.MouseOps.mount(f.host,async action=>{calls.push(action);return overview();});
 await tick();
 assert.deepEqual(calls,['control-overview']);
 assert.equal(f.host.querySelectorAll('.ct-bar').length,7);
 assert.match(f.host.textContent,/Обновлено/);
 assert.match(f.host.textContent,/Сыр  17/);
 assert.match(f.host.textContent,/Нет свежих данных/);
 f.buttons().find(b=>b.textContent==='30 дн.').onclick();
 assert.equal(f.host.querySelectorAll('.ct-bar').length,30);
 const metric=f.$('select');metric.value='active';metric.onchange();
 assert.equal(f.host.querySelectorAll('.ct-bar .missing').length,29);
 dispose();assert.equal(f.host.children.length,0);
});
test('overview identifies request, malformed response and rendering failures without displaying server content',async()=>{
 for(const phase of ['request','response','render']){
  const f=fixture();
  if(phase==='render'){
   const create=f.document.createElement;
   f.document.createElement=tag=>{if(tag==='span')throw Error('synthetic rendering failure');return create(tag);};
  }
  f.context.MouseOps.mount(f.host,async()=>{if(phase==='request')throw Error('untrusted server details');return phase==='response'?{error:'untrusted server details'}:overview();});
  await tick();
  assert.equal(f.$('[data-failure]').dataset.failure,phase);
  assert.equal(f.host.textContent.includes('untrusted server details'),false);
 }
});
test('a stale failure cannot overwrite a newer overview and a detached panel ignores a late response',async()=>{
 const f=fixture();let reject,calls=0;
 const dispose=f.context.MouseOps.mount(f.host,()=>++calls===1?new Promise((_,no)=>{reject=no;}):Promise.resolve(overview()));
 f.buttons().find(b=>b.textContent==='Обновить данные').onclick();await tick();
 reject(Error('late failure'));await tick();
 assert.match(f.host.textContent,/Обновлено/);assert.equal(f.$('[data-failure]'),null);
 dispose();
 const g=fixture();let resolve;
 const close=g.context.MouseOps.mount(g.host,()=>new Promise(yes=>{resolve=yes;}));
 close();resolve(overview());await tick();assert.equal(g.host.children.length,0);
});
const user=()=>({id:2,revision:0,plan:'free',cheese:0,blocked:false,canViewControl:false,
 createdAt:now,lastAt:now,days:1,logins:1,refreshes:0,history:[]});
test('viewer sees account status and history while all account mutation controls are absent',async()=>{
 const f=fixture(),calls=[];
 f.context.MouseOps.people(f.host,async(action,body)=>{calls.push([action,body]);return user();},{role:'viewer'});
 f.$('#ct-user-id').value='2';await f.$('form').onsubmit({preventDefault(){}});
 assert.deepEqual(calls.map(c=>c[0]),['control-user']);
 assert.match(f.host.textContent,/Mouse ID 2/);
 assert.equal(f.host.querySelectorAll('input').length,1);
 assert.equal(f.host.querySelectorAll('textarea,select').length,0);
 assert.deepEqual(f.buttons().map(b=>b.textContent),['Найти']);
});
test('owner viewing grant requires confirmation and targets the displayed ID and revision',async()=>{
 const f=fixture(),calls=[];
 f.context.MouseOps.people(f.host,async(action,body)=>{calls.push([action,body]);return {...user(),canViewControl:action==='control-operate',revision:action==='control-operate'?1:0};});
 f.$('#ct-user-id').value='2';await f.$('form').onsubmit({preventDefault(){}});
 f.buttons().find(b=>b.textContent==='Дать доступ к просмотру').onclick();
 assert.equal(calls.length,1);
 f.buttons().find(b=>b.textContent==='Подтвердить').onclick();await tick();
 assert.equal(calls[1][0],'control-operate');
 assert.equal(calls[1][1].id,2);assert.equal(calls[1][1].revision,0);
 assert.equal(calls[1][1].action,'control-view');assert.equal(calls[1][1].value,true);
 assert.match(calls[1][1].request,/^[0-9a-f-]{36}$/);
 assert.ok(f.buttons().some(b=>b.textContent==='Отозвать просмотр'));
});
