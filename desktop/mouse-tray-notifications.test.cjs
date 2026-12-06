'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {TrayNotifications,KEY,MAX_SITES,storedSites}=require('./mouse-tray-notifications.cjs'),{MemoryStore}=require('./mouse-private-core.cjs');
test('tray preferences apply to an exact website host and never retain page paths or credentials',async()=>{
 const store=new MemoryStore(),service=await new TrayNotifications({store}).initialize();
 assert.equal(service.enabled('https://Messages.Example.test/chat?private=query'),true);await service.setEnabled('https://Messages.Example.test/chat?private=query',false);
 assert.equal(service.enabled('https://messages.example.test/another'),false);assert.equal(service.enabled('http://messages.example.test:8080/'),false);assert.equal(service.enabled('https://other.messages.example.test/'),true);
 assert.deepEqual((await store.get(KEY))[KEY],{schema:1,disabledSites:['messages.example.test']});
 for(const url of ['mouse://start','file:///private.pdf','javascript:alert(1)','https://name:secret@example.test/','//example.test','not a URL']){assert.equal(service.enabled(url),false);await assert.rejects(service.setEnabled(url,false),/Некорректная/);}
 await assert.rejects(service.setEnabled('https://example.test/','false'),/Некорректная/);await service.setEnabled('https://messages.example.test/',true);assert.deepEqual((await store.get(KEY))[KEY],{schema:1,disabledSites:[]});
});
test('tray notification preferences survive a real profile Store restart and remain separate from another profile and private MemoryStore',async t=>{
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'mouse-tray-prefs-'));t.after(()=>fs.rm(directory,{recursive:true,force:true}));const {Store}=require('./storage.cjs'),one=new Store(path.join(directory,'one')),two=new Store(path.join(directory,'two'));
 const normal=await new TrayNotifications({store:one}).initialize();await normal.setEnabled('https://mail.example.test/inbox',false);await normal.flush();
 const reloaded=await new TrayNotifications({store:new Store(path.join(directory,'one'))}).initialize(),other=await new TrayNotifications({store:two}).initialize(),memory=new MemoryStore(),privateService=await new TrayNotifications({store:memory}).initialize();
 assert.equal(reloaded.enabled('https://mail.example.test/'),false);assert.equal(other.enabled('https://mail.example.test/'),true);assert.equal(privateService.enabled('https://mail.example.test/'),true);
 await privateService.setEnabled('https://chat.example.test/',false);assert.equal(normal.enabled('https://chat.example.test/'),true);assert.equal(other.enabled('https://chat.example.test/'),true);privateService.dispose();memory.destroy();
 const nextPrivate=await new TrayNotifications({store:new MemoryStore()}).initialize();assert.equal(nextPrivate.enabled('https://chat.example.test/'),true);assert.equal(nextPrivate.enabled('https://mail.example.test/'),true);assert.equal(reloaded.enabled('https://mail.example.test/'),false);
 const disk=await fs.readFile(path.join(directory,'one','workspace.json'),'utf8');assert.ok(!disk.includes('inbox'));assert.ok(!disk.includes('chat.example.test'));
});
test('a failed tray preference write preserves policy and queued stale-menu changes are rejected before writing',async()=>{
 const store=new MemoryStore(),events=[],service=await new TrayNotifications({store,notify:()=>events.push(service.revision)}).initialize(),write=store.set.bind(store);store.set=async()=>{throw Error('Disk unavailable');};
 await assert.rejects(service.setEnabled('https://a.test/',false),/Disk unavailable/);assert.equal(service.enabled('https://a.test/'),true);assert.deepEqual(events,[]);assert.equal((await store.get(KEY))[KEY],undefined);
 let release,started;const gate=new Promise(resolve=>release=resolve),began=new Promise(resolve=>started=resolve);store.set=async value=>{started();await gate;return write(value);};
 const first=service.setEnabled('https://a.test/',false);await began;let valid=true;const stale=service.setEnabled('https://b.test/',false,{guard:()=>valid}),rejected=assert.rejects(stale,/Страница изменилась/);valid=false;release();await first;await rejected;
 assert.equal(service.enabled('https://a.test/'),false);assert.equal(service.enabled('https://b.test/'),true);assert.deepEqual(events,[1]);assert.deepEqual((await store.get(KEY))[KEY].disabledSites,['a.test']);await service.flush();
 service.dispose();await assert.rejects(service.setEnabled('https://a.test/',true),/Страница изменилась/);assert.equal(service.enabled('https://a.test/'),false);
});
test('tray preference records are bounded, validated and malformed records are not rewritten during initialization',async()=>{
 assert.deepEqual(storedSites(undefined),[]);for(const value of [null,[],{schema:2,disabledSites:[]},{schema:1,disabledSites:['https://a.test/path']},{schema:1,disabledSites:['a.test','a.test']},{schema:1,disabledSites:Array.from({length:MAX_SITES+1},(_,i)=>i+'.test')}])assert.throws(()=>storedSites(value));
 const malformed={schema:1,disabledSites:['a.test','a.test']},store=new MemoryStore({[KEY]:malformed}),reports=[],service=await new TrayNotifications({store,report:value=>reports.push(value)}).initialize();assert.equal(service.enabled('https://a.test/'),true);assert.deepEqual((await store.get(KEY))[KEY],malformed);assert.equal(reports.length,1);
 const hosts=Array.from({length:MAX_SITES},(_,i)=>'site'+i+'.test'),full=await new TrayNotifications({store:new MemoryStore({[KEY]:{schema:1,disabledSites:hosts}})}).initialize();await assert.rejects(full.setEnabled('https://one-more.test/',false),/предел/);assert.equal(full.enabled('https://one-more.test/'),true);await full.setEnabled('https://site0.test/',true);await full.setEnabled('https://one-more.test/',false);assert.equal(full.enabled('https://one-more.test/'),false);
});
