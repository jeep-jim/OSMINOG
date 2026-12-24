'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createExtras,points}=require('./mouse-home-extras.cjs');
const {createControls}=require('./mouse-home-controls.cjs');
const {createSession}=require('./mouse-home-session.cjs');
function setup({allow=true,result='sent',remember=true}={}){
 const events=[],prompts=[],row={id:'test',title:'Test',placed:true,site:'chat.deepseek.com'};
 const wc={getURL:()=>'https://chat.deepseek.com/a/chat/s/fixture',isDestroyed:()=>false,isLoadingMainFrame:()=>false,
  mainFrame:{processId:1,routingId:1},executeJavaScriptInIsolatedWorld:async(world,[{code}])=>{
    if(world===1493){assert.match(code,/"kind":"remember"/);return remember;}
    return code.includes('"command":"list"')?[{kind:'type',caption:'Message'},{kind:'click',caption:'Send message'},
      {kind:'click',caption:'Отправить сообщение'},{kind:'click',caption:'Search'}]:true;
  },
  downloadURL:url=>events.push(url)};
 const tab={id:row.id,view:{webContents:wc},navigationEpoch:13};
 const browser={tabs:new Map([[tab.id,tab]]),mouseDesktops:{bank:{items:[1,2]}}},lease=createSession({control:true});lease.start();
 const extras=createExtras({browser,lease,scope:'home',signal:new AbortController().signal,
  send:async data=>{
   assert.equal(data.prepared,true);assert.equal(data.reply,false);assert.equal(data.valid(),true);
   assert.equal(typeof data.draftId,'string');events.push(data.text);return result;
  },rooms:async(_,d)=>{events.push(d);return 'done';},
  electron:{clipboard:{writeText:t=>events.push(t)}}});
 const controls=createControls({extras,resolve:()=>wc,approve:async p=>{prompts.push(p);return p.action!=='send'||allow;}});
 const list=()=>controls.list(row);
 const call=async(label,value='')=>{
  const [target,action]=(await list()).split('\n').find(l=>l.includes(label)).split(' · ');
  return controls.perform(row,{action,target,value});
 };
 return {call,list,events,prompts,tab,wc,lease};
}
test('no implicit send, exact pending text needs a fresh send approval and cannot be replayed',async()=>{
 const f=setup();
 assert.doesNotMatch(await f.list(),/Отправить/);
 await f.call('Message','Привет');assert.equal(f.events.length,0);
 assert.match(await f.call('Отправить'),/истории/);assert.deepEqual(f.events,['Привет']);
 assert.equal(f.prompts.at(-1).action,'send');assert.equal(f.prompts.at(-1).value,'Привет');
 assert.doesNotMatch(await f.list(),/Отправить/);
});
test('recognized chat send is never exposed as a generic click, other controls stay usable',async()=>{
 const f=setup(),before=await f.list();
 assert.doesNotMatch(before,/Send message|Отправить/);assert.match(before,/click · Search/);
 const other=setup({remember:false});
 await other.call('Message','Query');
 assert.doesNotMatch(await other.list(),/Отправить/);
});
test('changing document identity or revoking the lease invalidates the single draft',async()=>{
 for(const change of [f=>f.tab.navigationEpoch++,f=>f.wc.mainFrame={...f.wc.mainFrame},
   f=>f.wc.getURL=()=> 'https://chat.deepseek.com/a/chat/s/other',f=>f.lease.stop()]){
   const f=setup();await f.call('Message','Привет');assert.match(await f.list(),/Отправить/);
   change(f);assert.doesNotMatch(await f.list(),/Отправить/);assert.equal(f.events.length,0);
 }
});
test('denial, changed editor or an uncertain receipt cannot be retried from the same draft',async()=>{
 for(const [options,reason] of [[{allow:false},/не подтвердил/],[{result:'editor'},/не отправлено/],
    [{result:'uncertain'},/Не повторяйте/],[{result:'changed'},/Не повторяйте/]]){
   const f=setup(options);await f.call('Message','Привет');
   await assert.rejects(f.call('Отправить'),reason);assert.doesNotMatch(await f.list(),/Отправить/);
   assert.equal(f.events.length,options.allow===false?0:1);
 }
});
test('copy is write-only, safe download, named adjacent placement, no code, invalid coordinates or credentials',async()=>{
 const f=setup();
 await f.call('Скопировать','Текст');await f.call('Скачать','https://example.org/p.pdf');
 await f.call('справа','https://example.org');
 assert.deepEqual(f.events,['Текст','https://example.org/p.pdf',{action:'open_adjacent',target:'right',value:'https://example.org/'}]);
 for(const [label,text] of [['Скачать','file:///local'],['слева','javascript:alert(1)'],['Искать','password=test'],['Штрих','[[1,1],[102,30]]']])await assert.rejects(f.call(label,text));
 assert.equal(f.prompts.length,3);
 assert.deepEqual(points('[[1,1],[20,20]]'),[[1,1],[20,20]]);
});

test('left and right room commands name exact neighbouring rooms and stay inside the Home grant',()=>{
 const bank={active:'b',items:[{id:'a'},{id:'b'},{id:'c'}]},browser={tabs:new Map(),mouseDesktops:{bank}};
 const wc={getURL:()=> 'https://example.org'},row={roomId:'b',placed:true};
 const make=scope=>createExtras({browser,scope,lease:{valid:()=>true},signal:new AbortController().signal,rooms:()=>{},electron:{}});
 const directions=scope=>make(scope).list(row,wc).filter(c=>/Комната (?:слева|справа)/.test(c.description));
 assert.deepEqual(directions('home').map(c=>[c.action,c.target]),[['switch_room','1'],['switch_room','3']]);
 assert.deepEqual(directions('room'),[]);assert.deepEqual(directions('selected'),[]);
 bank.active='c';assert.deepEqual(directions('home'),[]);
});
