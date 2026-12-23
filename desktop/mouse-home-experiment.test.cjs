'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {experiment,allowedOrigin,allowedAction}=require('./mouse-home-experiment.cjs');
const build=({response=1,run}={})=>{
 let url='https://chat.deepseek.com/a/chat/s/demo',stops=0,grants=0,dialogs=0;
 const session={},wc={getURL:()=>url,isDestroyed:()=>false,isLoadingMainFrame:()=>false,session,mainFrame:{}};
 const tab={view:{webContents:wc},project:'p',lane:'side'},room={id:'r',layout:{aiId:'a',aiOpen:true}};
 const browser={privateMode:false,session,project:'p',tabs:new Map([['a',tab]]),mouseDesktops:{bank:{active:'r',current:()=>room,members:{a:'r'}}}};
 const p=experiment({browser,win:{},electron:{dialog:{showMessageBox:async()=>{dialogs++;return {response};}}},
 valid:()=>true,canStart:()=>true,windows:()=>[{id:'target',roomId:'r',placed:true,site:'example.org'},{id:'other',roomId:'other',placed:true,site:'other.org'}],
 makeExtras:()=>({}),makeGrant:opts=>{grants++;assert.deepEqual(opts.options.ids,['target']);assert.equal(opts.direct,true);return{invoke:async()=>({text:'ok'}),stop:()=>stops++};},
 runner:run|| (async opts=>{assert.equal(opts.mode,'confirm');assert.equal(opts.scope,'selected');assert.equal(opts.valid(),true);return 'test';})});
 return {p,counts:()=>[grants,stops,dialogs],setURL:v=>{url=v;}};
};
test('exact approved web conversation, never deceptive subdomains or login',()=>{
 assert.equal(allowedOrigin('https://chat.deepseek.com/a/chat/s/demo'),true);
 assert.equal(allowedOrigin('https://alice.yandex.ru/chat/demo'),true);
 assert.equal(allowedOrigin('https://gemini.google.com/app/demo'),true);
 assert.equal(allowedOrigin('https://chat.deepseek.com/a/chat/s/demo/extra'),false);
 assert.equal(allowedOrigin('https://chat.deepseek.com.evil.test/a/chat/s/demo'),false);
 assert.equal(allowedOrigin('http://alice.yandex.ru/chat/demo'),false);
 assert.equal(allowedOrigin('https://alice.yandex.ru/login'),false);
});
test('first test excludes messages, recording, native files, existing note rewrite',()=>{
 for(const action of ['send','native_file','apply_setting','download','mac_visual'])assert.equal(allowedAction({action}),false);
 assert.equal(allowedAction({action:'open_panel',target:'Mouse · Запись экрана · Начать · микрофон'}),false);
 assert.equal(allowedAction({action:'write_note',target:'Mouse · Заменить текст открытой заметки'}),false);
 assert.equal(allowedAction({action:'write_note',target:'Mouse · Новая заметка · текст'}),true);
});
test('owner denial opens no grant',async()=>{const {p,counts}=build({response:0});assert.equal((await p.request('start',{aiId:'a',text:'test'})).phase,'off');assert.deepEqual(counts(),[0,0,1]);});
test('approved task is scoped and revokes when finished',async()=>{const {p,counts}=build();assert.equal((await p.request('start',{aiId:'a',text:'test'})).phase,'done');assert.deepEqual(counts(),[1,1,1]);assert.equal(p.busy(),false);});
test('stop prevents pending reply and releases the grant',async()=>{let finish,entered;const ready=new Promise(r=>entered=r);const {p}=build({run:opts=>{entered();return new Promise(r=>finish=()=>{assert.equal(opts.valid(),false);r('late');});}});
 const task=p.request('start',{aiId:'a',text:'test'});await ready;assert.equal(p.busy(),true);p.request('stop',{aiId:'a'});finish();assert.equal((await task).phase,'off');});
