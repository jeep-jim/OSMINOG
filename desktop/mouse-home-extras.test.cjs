'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createExtras,points}=require('./mouse-home-extras.cjs');
const {createControls}=require('./mouse-home-controls.cjs');
const {createSession}=require('./mouse-home-session.cjs');
function setup(){
 const events=[],prompts=[],row={id:'test',title:'Test',placed:true,site:'chat.deepseek.com'};
 const wc={getURL:()=>'https://chat.deepseek.com/a/chat/s/fixture',isDestroyed:()=>false,isLoadingMainFrame:()=>false,
  mainFrame:{processId:1,routingId:1},executeJavaScriptInIsolatedWorld:async(_,[{code}])=>code.includes('"command":"list"')?[{kind:'type',caption:'Message'}]:true,
  downloadURL:url=>events.push(url)};
 const browser={mouseDesktops:{bank:{items:[1,2]}}},lease=createSession({control:true});lease.start();
 const extras=createExtras({browser,lease,scope:'home',signal:new AbortController().signal,
  send:async data=>{events.push(data.text);return 'sent';},rooms:async(_,d)=>{events.push(d);return 'done';},
  electron:{clipboard:{writeText:t=>events.push(t)}}});
 const controls=createControls({extras,resolve:()=>wc,approve:async p=>{prompts.push(p);return true;}});
 const list=()=>controls.list(row);
 const call=async(label,value='')=>{
  const [target,action]=(await list()).split('\n').find(l=>l.includes(label)).split(' · ');
  return controls.perform(row,{action,target,value});
 };
 return {call,list,events,prompts};
}
test('no implicit send, exact pending text needs a fresh send approval and cannot be replayed',async()=>{
 const f=setup();
 assert.doesNotMatch(await f.list(),/Отправить/);
 await f.call('Message','Привет');assert.equal(f.events.length,0);
 assert.match(await f.call('Отправить'),/истории/);assert.deepEqual(f.events,['Привет']);
 assert.equal(f.prompts.at(-1).action,'send');assert.equal(f.prompts.at(-1).value,'Привет');
 assert.doesNotMatch(await f.list(),/Отправить/);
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
