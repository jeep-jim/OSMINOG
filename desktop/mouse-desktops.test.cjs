'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {DesktopBank,install,unread,MAX_DESKS}=require('./mouse-desktops.cjs'),L=require('./mouse/layout.js');
test('five desks migrate the entire existing layout into the central third desk without loss',()=>{
 const p={tree:L.preset(4),slots:{p1:'one',p2:'two'},active:'p2',aiOpen:true,aiId:'ai',aiSessions:{'https://example.test/':'ai'},theme:'dark',tabOrder:['two','one']},b=new DesktopBank(null,p);b.sync([{id:'one'},{id:'two'},{id:'ai'}]);assert.equal(b.items.length,5);assert.equal(b.active,'desk-3');assert.deepEqual(b.preferences(),{...p,aiWidth:360,desktopId:'desk-3',mode:''});b.select('desk-1');assert.deepEqual(b.preferences().slots,{});assert.equal(b.preferences().theme,'dark');b.select('desk-3');assert.deepEqual(b.preferences().slots,p.slots);
});
test('independent layout, membership and order survive restart; stale shell save is rejected',()=>{
 const b=new DesktopBank(null,{});b.assign('original');b.savePreferences({desktopId:'desk-3',tree:L.preset(2),slots:{p1:'original'},active:'p1',theme:'dark'});b.select('desk-1');b.assign('second');b.savePreferences({desktopId:'desk-1',tree:L.preset(3),slots:{p2:'second'},active:'p2'});assert.equal(b.savePreferences({desktopId:'desk-3',tree:L.preset(1),slots:{}}),false);
 const re=new DesktopBank(b.snapshot(),b.preferences());assert.equal(re.active,'desk-1');assert.equal(re.members.original,'desk-3');assert.equal(re.members.second,'desk-1');assert.deepEqual(re.preferences().slots,{p2:'second'});re.select('desk-3');assert.deepEqual(re.preferences().slots,{p1:'original'});
});
test('settings and Flash widths are global across desktops and survive reload without changing library width',()=>{
 for(const key of ['settingsWidth','flashWidth']){
  const bank=new DesktopBank(null,{[key]:760,libraryWidth:380});
  bank.savePreferences({...bank.preferences(),[key]:908});
  bank.select('desk-1');assert.equal(bank.preferences()[key],908);assert.equal(bank.preferences().libraryWidth,380);
  bank.savePreferences({...bank.preferences(),[key]:442});bank.select('desk-3');
  assert.equal(bank.preferences()[key],442);assert.equal(bank.preferences().libraryWidth,380);
  const reloaded=new DesktopBank(bank.snapshot(),bank.preferences());reloaded.select('desk-1');
  assert.equal(reloaded.preferences()[key],442);assert.equal(reloaded.preferences().libraryWidth,380);
 }
});
test('badges use explicit website title numbers and private banks never share normal state',()=>{
 assert.equal(unread('(12) Telegram Web'),12);assert.equal(unread('Telegram Web'),0);assert.equal(unread('[4] Inbox'),4);assert.equal(unread('Browser 6.0.20'),0);
 const normal=new DesktopBank(),privateBank=new DesktopBank();normal.assign('a');normal.select('desk-1');const state=normal.describe([{id:'a',title:'(3) Telegram'}]);assert.equal(state.items[2].unread,3);assert.equal(state.items[0].unread,0);assert.equal(privateBank.describe([]).items[2].count,0);
});
test('malformed layouts are sanitized and missing desks padded, plus selects a vacancy without creating a sixth',()=>{
 const b=new DesktopBank({schema:1,items:[{id:'bad/../id',layout:{}},{id:'good',name:'Keep',layout:{tree:{evil:true}}}],active:'good'});assert.equal(b.items.length,MAX_DESKS);assert.deepEqual(b.current().layout.tree,L.preset(1));const ids=b.items.map(d=>d.id);for(let i=0;i<20;i++)assert.ok(ids.includes(b.add([])));assert.deepEqual(b.items.map(d=>d.id),ids);const tabs=ids.map((desk,i)=>{const id='tab-'+i;b.assign(id,desk);return{id};});assert.throws(()=>b.add(tabs),/пять столов заняты/);assert.equal(b.items[0].name,'Keep');
});
function fixture(){let seq=0;const handlers=new Map(),saved={},layouts=[],win={isDestroyed:()=>false,webContents:{send(){}}};const b={tabs:new Map(),providers:new Map(),state(){return{tabs:[...this.tabs.values()].map(t=>({id:t.id,title:t.title,lane:t.lane,internal:!!t.internal,url:t.url||'',...(t.previewOf?{previewOf:t.previewOf}:{})}))}},make(){const id='p'+(++seq),t={id,title:'Page',lane:'main',view:{webContents:{}}};this.tabs.set(id,t);return t},save:async()=>{},layout:p=>layouts.push(p),dispose(){this.disposed=true},emit(){return this.state()},command:async function(action,args){if(action==='open'){const t=this.make();t.url=args?.url||'';t.lane=args?.lane||'main';t.internal=t.url==='mouse://start';this.emit();return{id:t.id}}if(action==='state')return this.state();if(action==='layout')return this.layout(args.panels);if(action==='close'){this.tabs.delete(args.id);return this.state()}return true}};return{b,saved,layouts,handlers,win,store:{get:async()=>saved,set:async v=>Object.assign(saved,structuredClone(v))},ipcMain:{handle:(n,h)=>handlers.set(n,h)}};}
test('preview diagnostics observe the trusted IPC before serial work and never persist or return its context',async()=>{
 const f=fixture(),events=[],contexts=[];const service=await install({...f,browser:f.b,trusted:event=>{if(!event.trusted)throw Error('Untrusted frame');}}),handler=f.handlers.get('mouse:desktops');
 let release;const blocked=new Promise(resolve=>{release=resolve;});service.previews.capture=async context=>{contexts.push(context);if(contexts.length===1)await blocked;};
 const frame={processId:17,routingId:8},sender={id:2,mainFrame:frame},event={trusted:true,sender,senderFrame:frame};
 const first=handler(event,'previews',{});await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(contexts,[null]);
 service.previews.enableDiagnostics({observeRequest:(actual,marker)=>{assert.equal(actual,event);const context=Object.freeze({marker:structuredClone(marker),received:true});events.push(context);return context;}});
 const marker={diagnostic:'never-store-this-receipt'},second=handler(event,'previews',{noraObservation:marker});assert.equal(events.length,1,'Receipt precedes the queued operation');assert.equal(contexts.length,1);marker.diagnostic='mutated';
 await assert.rejects(handler({...event,trusted:false},'previews',{noraObservation:{}}),/Untrusted/);assert.equal(events.length,1);
 release();const replies=await Promise.all([first,second]);assert.equal(contexts[1],events[0]);assert.equal(contexts[1].marker.diagnostic,'never-store-this-receipt');
 assert.equal(JSON.stringify(f.saved).includes('never-store-this-receipt'),false);assert.equal(JSON.stringify(replies).includes('never-store-this-receipt'),false);
 service.previews.enableDiagnostics({observeRequest:()=>{throw Error('diagnostic only');}});await handler(event,'previews',{noraObservation:null});assert.equal(contexts.length,3);assert.equal(contexts[2],null,'A diagnostic failure preserves the original native operation');f.b.dispose();
});
async function roomSlotFixture({platform='darwin',configure=()=>{}}={}){
 const f=fixture();f.win.webContents=Object.assign(new EventEmitter(),{send(){}});f.allowed=true;configure(f);
 const service=await install({...f,browser:f.b,platform,canCreateRoomWindow:()=>f.allowed,trusted:event=>{if(!event.trusted)throw Error('Untrusted frame');}});
 const describe=desk=>service.state().desktops.items.find(item=>item.id===desk),request=(desk,position,extra={})=>({desk,from:service.bank.active,key:describe(desk)?.roomSlotKey,position,...extra}),call=args=>f.handlers.get('mouse:desktops')({trusted:true},'open-room-slot',args);
 return Object.assign(f,{service,describe,request,call});
}
test('Windows preview readiness only acknowledges the trusted visible current room and performs no capture',async()=>{
 const f=await roomSlotFixture({platform:'win32'}),from=f.service.bank.active;
 try{
  const ack=(args={from},event={trusted:true})=>f.handlers.get('mouse:desktops')(event,'preview-ready',args);
  let captures=0;f.service.previews.capture=async()=>{captures++;};
  const before=Date.now(),time=await ack();
  assert.ok(Number.isSafeInteger(time)&&time>=before&&time<=Date.now());
  await assert.rejects(ack({from},{trusted:false}),/Untrusted frame/);
  assert.equal(await ack({from:'desk-other'}),null);
  f.win.isVisible=()=>false;assert.equal(await ack(),null);
  f.win.isVisible=()=>true;f.service.previews.lock();assert.equal(await ack(),null);
  assert.equal(captures,0);
 }finally{f.b.dispose();}
 const mac=await roomSlotFixture();
 try{await assert.rejects(mac.handlers.get('mouse:desktops')({trusted:true},'preview-ready',{from:mac.service.bank.active}),/Unknown desktop action/);}
 finally{mac.b.dispose();}
});
for(const platform of ['darwin','win32']) test('Desktop Home slot keys ignore page titles and cached pixels but reject changed room, privacy and shell contexts'+' · '+platform,async()=>{
 const f=await roomSlotFixture({platform}),s=f.service,page=await f.b.command('open',{url:'https://owned.test/'}),initial=f.describe('desk-3').roomSlotKey,before=structuredClone(f.saved);
 assert.match(initial,/^[a-f0-9]{64}$/);f.b.tabs.get(page.id).title='Different title';f.b.tabs.get(page.id).favicon='different-icon';
 assert.equal(f.describe('desk-3').roomSlotKey,initial);s.previews.cache.set('irrelevant',{bytes:0});assert.equal(f.describe('desk-3').roomSlotKey,initial);assert.deepEqual(f.saved,before);assert.deepEqual(f.layouts,[]);
 const stale=f.request('desk-3',0);s.previews.clear();await assert.rejects(f.call(stale),/Комната уже изменилась/);
 const afterClear=f.describe('desk-3').roomSlotKey;assert.notEqual(afterClear,initial);f.win.webContents.emit('did-start-navigation',{},'file://shell',false,true);assert.notEqual(f.describe('desk-3').roomSlotKey,afterClear);
 const afterNavigation=f.describe('desk-3').roomSlotKey;await f.handlers.get('mouse:desktops')({trusted:true},'switch',{id:'desk-1',from:'desk-3'});await f.handlers.get('mouse:desktops')({trusted:true},'switch',{id:'desk-3',from:'desk-1'});assert.notEqual(f.describe('desk-3').roomSlotKey,afterNavigation);
 const privateRoom=await roomSlotFixture({platform});privateRoom.b.privateMode=true;assert.notEqual(privateRoom.describe('desk-3').roomSlotKey,f.describe('desk-3').roomSlotKey);await assert.rejects(privateRoom.call(f.request('desk-3',0)),/Комната уже изменилась/);privateRoom.b.dispose();f.b.dispose();
 for(const platform of ['linux']){const other=await roomSlotFixture({platform});assert.equal(other.describe('desk-3').roomSlotKey,undefined);await assert.rejects(other.call({desk:'desk-3',from:'desk-3',key:'a'.repeat(64),position:0}),/Unknown desktop action/);assert.equal(other.b.tabs.size,0);other.b.dispose();}
});
for(const platform of ['darwin','win32']) test('Desktop Home context cleanup retains its shell emitter after the native window getter is destroyed'+' · '+platform,async()=>{
 const f=await roomSlotFixture({platform}),shell=f.win.webContents;assert.ok(shell.listenerCount('did-start-navigation')>0);f.win.isDestroyed=()=>true;
 Object.defineProperty(f.win,'webContents',{get(){throw Error('Native BrowserWindow has been destroyed');}});
 assert.doesNotThrow(()=>f.b.dispose());assert.equal(f.b.disposed,true);assert.equal(shell.listenerCount('did-start-navigation'),0);assert.doesNotThrow(()=>f.b.dispose());
});
for(const platform of ['darwin','win32']) test('Desktop Home fills exactly the selected empty room leaf without selecting it or displacing live windows'+' · '+platform,async()=>{
 const f=await roomSlotFixture({platform}),s=f.service,current=await f.b.command('open',{url:'https://current.test/'}),placed=await f.b.command('open',{url:'https://placed.test/'}),outside=await f.b.command('open',{url:'https://outside.test/'}),side=await f.b.command('open',{url:'https://side.test/',lane:'side'});
 for(const page of [placed,outside,side])s.bank.members[page.id]='desk-1';s.state();const room=s.bank.items.find(d=>d.id==='desk-1');
 room.layout={...room.layout,tree:L.preset(3),slots:{p1:placed.id},pinnedPanes:{p1:placed.id},tabOrder:[outside.id,placed.id,side.id],active:'p1',aiOpen:true,aiId:side.id};await s.flush();
 const active=structuredClone(s.preferences()),tree=structuredClone(room.layout.tree),objects=new Map(f.b.tabs),emitted=[];f.b.emit=()=>{const state=f.b.state();emitted.push(state);return state;};
 const result=await f.call(f.request('desk-1',1,{preferences:s.preferences()}));assert.equal(result.preferences.desktopId,'desk-3');assert.equal(result.state.desktopId,'desk-3');assert.deepEqual(result.preferences,active);assert.equal(s.bank.active,'desk-3');
 assert.equal(result.created.desk,'desk-1');assert.equal(result.created.pane,'p2');assert.equal(result.created.position,1);assert.deepEqual(room.layout.tree,tree);assert.deepEqual(room.layout.slots,{p1:placed.id,p2:result.created.id});assert.deepEqual(room.layout.pinnedPanes,{p1:placed.id});assert.equal(room.layout.aiId,side.id);assert.equal(room.layout.aiOpen,true);assert.equal(f.b.tabs.size,objects.size+1);
 for(const [id,page]of objects)assert.equal(f.b.tabs.get(id),page);assert.deepEqual(room.layout.tabOrder,[outside.id,placed.id,side.id,result.created.id]);assert.ok(!Object.values(room.layout.slots).includes(outside.id));assert.deepEqual(f.layouts,[]);
 for(const state of emitted){const target=state.desktops.items.find(d=>d.id==='desk-1');if(target.tabs.some(tab=>tab.id===result.created.id))assert.equal(target.slots.p2,result.created.id,'No emitted intermediate tab exists outside its requested slot');}
 assert.ok(result.state.snapshot.revision>emitted.at(-1).snapshot.revision);const restarted=new DesktopBank(f.saved.mouseDesktopsV1,f.saved.quadroPreferences,'darwin');assert.equal(restarted.members[result.created.id],'desk-1');assert.equal(restarted.items.find(d=>d.id==='desk-1').layout.slots.p2,result.created.id);assert.ok(!JSON.stringify(f.saved).includes('roomSlotKey'));assert.equal(s.bank.members[current.id],'desk-3');f.b.dispose();
});
for(const platform of ['darwin','win32']) test('Desktop Home placeholder adds one leaf around an unpinned window and preserves all existing tree branches and outside tabs'+' · '+platform,async()=>{
 const f=await roomSlotFixture({platform}),s=f.service,one=await f.b.command('open',{url:'https://one.test/'}),two=await f.b.command('open',{url:'https://two.test/'}),outside=await f.b.command('open',{url:'https://outside.test/'});
 await s.savePreferences({...s.preferences(),tree:{axis:'x',ratio:.31,a:{id:'p1'},b:{id:'p2'}},slots:{p1:one.id,p2:two.id},tabOrder:[two.id,outside.id,one.id]});await f.handlers.get('mouse:desktops')({trusted:true},'pin-pane',{pane:'p1',id:one.id,pinned:true});const before=structuredClone(s.preferences());
 const result=await f.call(f.request('desk-3',11,{preferences:s.preferences()})),p=s.preferences();assert.equal(L.leaves(p.tree).length,3);assert.equal(p.tree.axis,before.tree.axis);assert.equal(p.tree.ratio,before.tree.ratio);assert.deepEqual(p.tree.a,before.tree.a);assert.equal(p.slots.p1,one.id);assert.equal(p.slots.p2,two.id);assert.equal(p.slots[result.created.pane],result.created.id);assert.equal(p.tabOrder.length,4);assert.deepEqual(p.tabOrder.slice(0,3),before.tabOrder);assert.equal(p.active,result.created.pane);assert.ok(L.preservesPins(before,p));assert.ok(!Object.values(p.slots).includes(outside.id));assert.equal(f.b.tabs.size,4);f.b.dispose();
});
for(const platform of ['darwin','win32']) test('Desktop Home rejects occupied, pinned, full, stale and forged slot requests without accepting side preferences'+' · '+platform,async()=>{
 const f=await roomSlotFixture({platform}),s=f.service,page=await f.b.command('open',{url:'https://owned.test/'});
 async function rejected(args,pattern){const before=s.bank.snapshot(),tabs=[...f.b.tabs.keys()],saved=structuredClone(f.saved);await assert.rejects(f.call(args),pattern);assert.deepEqual(s.bank.snapshot(),before);assert.deepEqual([...f.b.tabs.keys()],tabs);assert.deepEqual(f.saved,saved);}
 await s.savePreferences({...s.preferences(),slots:{p1:page.id}});await rejected(f.request('desk-3',0),/уже занято/);
 await s.savePreferences({...s.preferences(),slots:{}});await f.handlers.get('mouse:desktops')({trusted:true},'pin-pane',{pane:'p1',id:'',pinned:true});await rejected(f.request('desk-3',0),/открепите/);await rejected(f.request('desk-3',11),/нет свободного/);
 await f.handlers.get('mouse:desktops')({trusted:true},'pin-pane',{pane:'p1',id:'',pinned:false});const full=[page.id];while(full.length<12)full.push((await f.b.command('open',{url:'https://full.test/'+full.length})).id);
 await s.savePreferences({...s.preferences(),tree:L.preset(12),slots:Object.fromEntries(L.leaves(L.preset(12)).map((pane,index)=>[pane,full[index]]))});
 await rejected(f.request('desk-3',11),/уже занято/);await rejected(f.request('desk-3',12),/Некорректное/);assert.equal(f.b.tabs.size,12);assert.equal(L.leaves(s.preferences().tree).length,12);
 const stale=f.request('desk-1',0);await f.b.command('open',{url:'https://new.test/'});await rejected({...f.request('desk-3',0),key:stale.key},/Комната уже изменилась/);
 await rejected(f.request('desk-1',0,{from:'desk-4'}),/Комната уже изменилась/);await rejected(f.request('missing',0,{key:'a'.repeat(64)}),/Комната уже изменилась/);
 await rejected(f.request('desk-1',0,{preferences:{...s.preferences(),tree:L.preset(1),slots:{}}}),/Раскладка комнаты уже изменилась/);
 await rejected(f.request('desk-1',0,{position:1.5}),/Некорректное/);await rejected(f.request('desk-1',0,{key:'forged'}),/Некорректное/);
 await assert.rejects(f.handlers.get('mouse:desktops')({},'open-room-slot',f.request('desk-1',0)),/Untrusted/);f.b.dispose();
});
for(const platform of ['darwin','win32']) test('Desktop Home serializes duplicate clicks and refuses a queued private or locked context before creating a page'+' · '+platform,async()=>{
 const f=await roomSlotFixture({platform}),s=f.service,args=f.request('desk-1',0),results=await Promise.allSettled([f.call(args),f.call(args)]);assert.equal(results.filter(r=>r.status==='fulfilled').length,1);assert.match(results.find(r=>r.status==='rejected').reason.message,/Комната уже изменилась/);assert.equal(f.b.tabs.size,1);
 let release;const hold=new Promise(resolve=>release=resolve);s.previews.capture=()=>hold;const blocker=f.handlers.get('mouse:desktops')({trusted:true},'previews',{});await Promise.resolve();
 const queued=f.call(f.request('desk-2',0)),failure=assert.rejects(queued,/недоступно/);f.allowed=false;release();await blocker;await failure;assert.equal(f.b.tabs.size,1);assert.deepEqual(s.bank.items.find(d=>d.id==='desk-2').layout.slots,{});
 f.allowed=true;s.previews.lock();await assert.rejects(f.call(f.request('desk-2',0)),/недоступно/);s.previews.unlock();f.win.isVisible=()=>false;await assert.rejects(f.call(f.request('desk-2',0)),/недоступно/);f.b.dispose();
});
for(const platform of ['darwin','win32']) test('Desktop Home rolls back a failed durable write including pending layout history and permits a later retry'+' · '+platform,async()=>{
 const f=await roomSlotFixture({platform}),s=f.service,page=await f.b.command('open',{url:'https://owned.test/'});await s.savePreferences({...s.preferences(),tree:L.preset(2),slots:{p1:page.id}},{reason:'resize',group:'drag',commit:false});
 const before=s.bank.snapshot(),groups=structuredClone([...s.bank.historyGroups]),saved=structuredClone(f.saved),write=f.store.set;let fail=true;
 f.store.set=async value=>{if(fail){fail=false;throw Error('Disk unavailable');}return write(value);};await assert.rejects(f.call(f.request('desk-1',0,{preferences:s.preferences()})),/Disk unavailable/);
 assert.equal(f.b.tabs.size,1);assert.equal(f.b.tabs.get(page.id).url,'https://owned.test/');assert.deepEqual(s.bank.snapshot(),before);assert.deepEqual([...s.bank.historyGroups],groups);assert.deepEqual(f.saved,saved);const pending=s.bank.historyGroups.get('desk-3');assert.equal(pending.entry,s.bank.current().history.past.at(-1),'The restored gesture still points to its actual undo entry');
 const retry=await f.call(f.request('desk-1',0,{preferences:s.preferences()}));assert.equal(s.bank.items.find(room=>room.id==='desk-1').layout.slots.p1,retry.created.id);assert.equal(f.b.tabs.size,2);f.b.dispose();
});
for(const platform of ['darwin','win32']) test('Desktop Home rollback retains unrelated windows opened or closed while the blank-page save awaits a context change'+' · '+platform,async()=>{
 let release,started;const gate=new Promise(resolve=>release=resolve),began=new Promise(resolve=>started=resolve);
 const f=await roomSlotFixture({platform,configure:f=>{const old=f.b.command;f.b.command=async function(action,args){const result=await old.call(this,action,args);if(action==='open'&&args.url==='mouse://start'){started();await gate;}return result;};}}),s=f.service,closing=await f.b.command('open',{url:'https://close.test/'}),keep=await f.b.command('open',{url:'https://keep.test/'});
 await s.savePreferences({...s.preferences(),tree:L.preset(2),slots:{p1:keep.id}});const creation=f.call(f.request('desk-3',1,{preferences:s.preferences()})),failure=assert.rejects(creation,/недоступно|Комната уже изменилась/);await began;
 const pending=[...f.b.tabs.keys()].find(id=>![closing.id,keep.id].includes(id));await assert.rejects(f.b.command('navigate',{id:pending,url:'https://too-early.test/'}),/ещё выполняется/);await assert.rejects(f.b.command('close',{id:pending}),/ещё выполняется/);
 const concurrent=await f.b.command('open',{url:'https://concurrent.test/'});await f.b.command('close',{id:closing.id});f.allowed=false;s.previews.clear();release();await failure;
 assert.deepEqual(new Set(f.b.tabs.keys()),new Set([keep.id,concurrent.id]));assert.equal(s.bank.members[concurrent.id],'desk-3');assert.deepEqual(s.preferences().tree,L.preset(2));assert.deepEqual(s.preferences().slots,{p1:keep.id});assert.deepEqual(new Set(s.preferences().tabOrder),new Set([keep.id,concurrent.id]));assert.ok(!Object.values(s.preferences().slots).includes(concurrent.id));assert.equal(Object.keys(s.bank.members).length,2);f.b.dispose();
});
for(const platform of ['darwin','win32']) test('Desktop tray state exposes only each live website explicit title count and respects site, room, lock and privacy policy'+' · '+platform,async()=>{
 const {TrayNotifications}=require('./mouse-tray-notifications.cjs'),f=await roomSlotFixture({platform}),s=f.service;let available=true;f.b.mouseTrayNotifications=await new TrayNotifications({store:f.store,isAvailable:()=>available}).initialize();
 const rows=[['https://mail.test/inbox','(12) Inbox',12],['https://mail.test/other','[3] Other inbox',3],['http://chat.test/','Chat (100)',100],['https://plain.test/','2026 Messages',0],['https://user:secret@private.test/','(8) Invalid URL',0],['mouse://start','(9) Internal',0]];
 const ids=[];for(const [url,title]of rows){const opened=await f.b.command('open',{url});f.b.tabs.get(opened.id).title=title;ids.push(opened.id);}s.bank.members[ids[1]]='desk-1';const before=s.bank.snapshot(),read=()=>new Map(s.state().desktops.items.flatMap(room=>room.tabs.map(tab=>[tab.id,{desk:room.id,count:tab.trayUnread}])));
 let counts=read();for(let i=0;i<ids.length;i++)assert.equal(counts.get(ids[i]).count,rows[i][2]);assert.equal(counts.get(ids[1]).desk,'desk-1');await f.b.mouseTrayNotifications.setEnabled('https://mail.test/any',false);counts=read();assert.equal(counts.get(ids[0]).count,0);assert.equal(counts.get(ids[1]).count,0);assert.equal(counts.get(ids[2]).count,100);
 s.previews.lock();assert.ok([...read().values()].every(tab=>tab.count===0));s.previews.unlock();assert.equal(read().get(ids[2]).count,100);available=false;f.b.tabs.get(ids[2]).title='(101) Chat';assert.ok([...read().values()].every(tab=>tab.count===0));available=true;assert.equal(read().get(ids[2]).count,101);
 assert.deepEqual(s.bank.snapshot().items.map(room=>room.layout.tree),before.items.map(room=>room.layout.tree));assert.deepEqual(f.layouts,[]);f.b.dispose();
 for(const platform of ['linux']){const other=await roomSlotFixture({platform}),page=await other.b.command('open',{url:'https://mail.test/'});other.b.tabs.get(page.id).title='(4) Inbox';assert.ok(other.service.state().desktops.items.flatMap(room=>room.tabs).every(tab=>!Object.hasOwn(tab,'trayUnread')));other.b.dispose();}
});
for(const platform of ['darwin','win32']) test('Desktop room-thumbnail IPC reads only its owned cache and never mutates layout or profile state'+' · '+platform,async()=>{
 const f=fixture(),page=f.b.make();page.url='https://owned.test/';page.visible=false;
 const service=await install({...f,browser:f.b,platform,trusted:event=>{if(event.trusted!==true)throw Error('Untrusted frame');}});
 service.previews.fromBitmap=()=>({toJPEG:()=>Buffer.from('owned cached pixels')});
 service.previews.rememberImage(page.id,{getSize:()=>({width:8,height:6}),resize:()=>({toBitmap:()=>Buffer.alloc(8*6*4)})},{page,epoch:0,url:page.url,desk:'desk-3'});
 service.previews.capture=service.previews.captureOne=()=>assert.fail('Room thumbnails are cache-only');
 const before=structuredClone(f.saved),call=(payload,event={trusted:true})=>f.handlers.get('mouse:desktops')(event,'room-thumbnail',payload),empty={src:'',capturedAt:0,url:''};
 const result=await call({id:page.id,desk:'desk-3'});assert.match(result.src,/^data:image\/jpeg;base64,/);assert.ok(result.capturedAt>0);assert.equal(result.url,page.url);
 assert.deepEqual(Object.keys(result).sort(),['capturedAt','src','url']);assert.deepEqual(f.saved,before);assert.deepEqual(f.layouts,[]);assert.equal(page.visible,false);
 await assert.rejects(call({id:page.id,desk:'desk-3'},{}),/Untrusted/);
 await assert.rejects(call(null),/Invalid desktop request/);await assert.rejects(call({padding:'x'.repeat(120001)}),/Invalid desktop request/);
 assert.deepEqual(await call({id:page.id,desk:'desk-1'}),empty);assert.deepEqual(await call({id:page.id}),empty);
 f.win.isVisible=()=>false;assert.deepEqual(await call({id:page.id,desk:'desk-3'}),empty);f.win.isVisible=()=>true;
 assert.deepEqual(await call({id:page.id,desk:'desk-3'}),result);service.previews.lock();assert.deepEqual(await call({id:page.id,desk:'desk-3'}),empty);
 f.b.dispose();await assert.rejects(call({id:page.id,desk:'desk-3'}),/закрыто/);
});
for(const platform of ['darwin','win32']) test('room-thumbnail IPC stays unavailable on other platforms and private routing selects its own cache'+' · '+platform,async()=>{
 for(const platform of ['linux']){
  const f=fixture(),service=await install({...f,browser:f.b,platform,trusted:()=>{}});service.previews.roomThumbnail=()=>assert.fail('Only supported desktops enable this action');
  assert.deepEqual(await f.handlers.get('mouse:desktops')({},'room-thumbnail',{id:'p1',desk:'desk-3'}),{src:'',capturedAt:0,url:''});f.b.dispose();
 }
 const normal=fixture(),privateWorkspace=fixture(),nativeHandlers=new Map(),shell={},nativeIPC={handle:(name,handler)=>nativeHandlers.set(name,handler)},router=require('./mouse-private-core.cjs').installIPCSwitch(nativeIPC,()=>shell);
 const normalService=await install({...normal,browser:normal.b,platform,ipcMain:nativeIPC,trusted:()=>{}});
 privateWorkspace.b.privateMode=true;const privateService=await install({...privateWorkspace,browser:privateWorkspace.b,platform,trusted:()=>{}});
 normalService.previews.roomThumbnail=()=>({src:'normal',capturedAt:1,url:'normal'});privateService.previews.roomThumbnail=()=>({src:'private',capturedAt:2,url:'private'});
 const invoke=()=>nativeHandlers.get('mouse:desktops')({sender:shell},'room-thumbnail',{id:'same',desk:'desk-3'});
 assert.equal((await invoke()).src,'normal');router.use(privateWorkspace.handlers);assert.equal((await invoke()).src,'private');router.use(null);assert.equal((await invoke()).src,'normal');
 normal.b.dispose();privateWorkspace.b.dispose();
});
test('final desktop snapshots share one increasing transport sequence without persisting it or reading state twice',async()=>{
 const f=fixture(),sent=[],raw=f.b.state;let reads=0;f.b.state=function(){reads++;return raw.call(this);};f.b.win=f.win;f.b.emit=require('./browser.cjs').BrowserWorkspace.prototype.emit;f.win.webContents.send=(channel,state)=>{if(channel==='browser:state')sent.push(state);};
 const service=await install({...f,browser:f.b,trusted:()=>{}});reads=0;
 const first=service.state();assert.equal(reads,1);f.b.emit();assert.equal(reads,2);const invoked=await f.b.command('state');assert.equal(reads,3);
 assert.match(first.snapshot.epoch,/^[a-f0-9-]{36}$/);assert.equal(first.snapshot.revision,1);assert.equal(sent.at(-1).snapshot.revision,2);assert.equal(invoked.snapshot.revision,3);
 const result=await f.handlers.get('mouse:desktops')({},'apply-mode',{mode:'design',from:'desk-3',preferences:service.preferences()});
 assert.equal(result.state.snapshot.epoch,first.snapshot.epoch);assert.ok(result.state.snapshot.revision>sent.at(-1).snapshot.revision,'The invoke result follows the already emitted state in main, regardless of renderer delivery order');
 const revisions=sent.map(state=>state.snapshot.revision);assert.ok(revisions.every((value,index)=>index===0||value>revisions[index-1]));assert.ok(sent.every(state=>state.snapshot.epoch===first.snapshot.epoch));assert.equal(result.state.tabs.length,5);
 await service.flush();for(const value of [f.saved,service.preferences(),service.bank.snapshot()])assert.ok(!JSON.stringify(value).includes(first.snapshot.epoch),'Transport identity is not a profile/session preference');
 const other=fixture(),privateService=await install({...other,browser:other.b,trusted:()=>{}}),privateState=privateService.state();assert.notEqual(privateState.snapshot.epoch,first.snapshot.epoch);assert.equal(privateState.snapshot.revision,1);
 f.b.dispose();other.b.dispose();
});
test('live switches do not wait for thumbnails or disk and flush commits the latest complete bank',async()=>{
 const f=fixture(),page=f.b.make(),service=await install({...f,browser:f.b,trusted:()=>{}}),pending=[],writes=[];
 service.previews.capture=()=>{throw Error('Switch must not capture');};
 f.store.set=value=>new Promise(resolve=>{writes.push(structuredClone(value));pending.push(()=>{Object.assign(f.saved,structuredClone(value));resolve();});});
 const call=id=>f.handlers.get('mouse:desktops')({},'switch',{id,from:service.bank.active,preferences:service.preferences()});
 await call('desk-1');await call('desk-2');await call('desk-4');
 assert.equal(service.bank.active,'desk-4');assert.equal(f.b.tabs.get(page.id),page);assert.equal(writes.length,1,'The first disk write has not finished');
 let flushed=false;const flush=service.flush().then(()=>{flushed=true;});await Promise.resolve();assert.equal(flushed,false);
 pending.shift()();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(writes.length,2,'Intermediate pending desk snapshots are coalesced');assert.equal(writes[1].mouseDesktopsV1.active,'desk-4');
 pending.shift()();await flush;assert.equal(flushed,true);assert.equal(f.saved.mouseDesktopsV1.active,'desk-4');assert.equal(f.saved.mouseDesktopsV1.members[page.id],'desk-3');
 f.b.dispose();
});
test('deferred persistence failure is reported and the next switch can durably recover',async()=>{
 const f=fixture(),errors=[];f.win.webContents.send=(channel,message)=>errors.push({channel,message});
 const service=await install({...f,browser:f.b,trusted:()=>{}});const saved=f.store.set;
 f.store.set=async()=>{throw Error('Disk unavailable');};
 await f.handlers.get('mouse:desktops')({},'switch',{id:'desk-1'});await assert.rejects(()=>service.flush(),/Disk unavailable/);
 assert.ok(errors.some(e=>e.channel==='browser:error'&&e.message==='Disk unavailable'));
 f.store.set=saved;await f.handlers.get('mouse:desktops')({},'switch',{id:'desk-2'});await service.flush();assert.equal(f.saved.mouseDesktopsV1.active,'desk-2');f.b.dispose();
});
test('host switch preserves page objects, handles popups on source desk and denies hidden actions',async()=>{
 const f=fixture();f.b.make();const service=await install({...f,browser:f.b,trusted:()=>{}}),call=(a,v)=>f.handlers.get('mouse:desktops')({},a,v);const original=f.b.tabs.get('p1');await call('switch',{id:'desk-1',from:'desk-3',preferences:service.preferences()});const second=await f.b.command('open',{});assert.deepEqual(f.b.state().tabs.map(t=>t.id),[second.id]);assert.equal(f.b.tabs.get('p1'),original);await assert.rejects(()=>f.b.command('close',{id:'p1'}),/другому/);f.b.mouseOpenFrom(original,'https://example.test');await new Promise(r=>setImmediate(r));assert.equal(service.bank.members.p3,'desk-3');assert.deepEqual(f.b.state().tabs.map(t=>t.id),[second.id]);await call('switch',{id:'desk-3',from:'desk-1',preferences:service.preferences()});assert.equal(f.b.state().tabs.length,2);assert.equal(f.b.tabs.get('p1'),original);await assert.rejects(()=>call('switch',{id:'desk-2',from:'desk-1'}),/уже изменился/);await service.flush();assert.equal(f.saved.mouseDesktopsV1.active,'desk-3');
});
test('legacy overflow desks fold into fifth without losing pages and preserve the complete original snapshot',()=>{
 const old={schema:1,active:'desk-8',items:Array.from({length:8},(_,i)=>({id:'desk-'+(i+1),name:'Old '+(i+1),layout:{tree:L.preset(i===7?2:1),slots:{p1:'t'+i},tabOrder:['t'+i],active:'p1'}})),members:Object.fromEntries(Array.from({length:8},(_,i)=>['t'+i,'desk-'+(i+1)]))};
 const b=new DesktopBank(old),snap=b.snapshot();assert.equal(b.items.length,5);assert.equal(b.active,'desk-5');assert.equal(b.preferences().slots.p1,'t7');for(let i=4;i<8;i++)assert.equal(b.members['t'+i],'desk-5');assert.deepEqual(snap.recovery,old);assert.deepEqual(b.preferences().tabOrder,['t7','t4','t5','t6']);assert.equal(snap.schema,2);const re=new DesktopBank(snap);assert.deepEqual(re.snapshot().recovery,old);assert.equal(re.describe(Array.from({length:8},(_,i)=>({id:'t'+i}))).items.reduce((n,d)=>n+d.count,0),8);
});
test('four presets populate existing desks while retaining every main, internal and AI page object',async()=>{
 const Modes=require('./mouse/modes.js');assert.deepEqual(Modes.modes.map(m=>[m.id,L.leaves(m.tree).length]),[['trader',4],['support',5],['design',5],['content',12]]);
 for(const kind of ['main','side','internal']){
  const f=fixture(),t=f.b.make();t.lane=kind==='side'?'side':'main';t.internal=kind==='internal';const service=await install({...f,browser:f.b,trusted:()=>{}}),call=(a,args)=>f.handlers.get('mouse:desktops')({},a,args);let stops=0;f.b.mouseBeforeDesktopChange=async()=>{stops++;};
  const r=await call('apply-mode',{mode:'support',from:'desk-3',preferences:service.preferences()});assert.equal(r.preferences.mode,'support');assert.equal(L.leaves(r.preferences.tree).length,5);assert.equal(f.b.tabs.get(t.id),t);assert.equal(f.b.tabs.size,6);assert.ok(!Object.values(r.preferences.slots).includes(t.id));assert.equal(stops,1);
  assert.deepEqual(Object.values(r.preferences.slots).map(id=>f.b.tabs.get(id).url),Modes.get('support').sites);assert.equal(r.preferences.aiOpen,false);
  await assert.rejects(call('apply-mode',{mode:'invalid',from:'desk-3'}),/Неизвестный/);assert.equal(service.preferences().mode,'support');f.b.dispose();
 }
});
test('mode cycling reuses its live login-redirected pages and creates only missing services',async()=>{
 const Modes=require('./mouse/modes.js'),f=fixture(),urls=[],base=f.b.command;f.b.command=async function(action,args){if(action==='open')urls.push(args.url);return base.call(this,action,args);};const service=await install({...f,browser:f.b,trusted:()=>{}}),call=mode=>f.handlers.get('mouse:desktops')({},'apply-mode',{mode,from:'desk-3',preferences:service.preferences()});
 await call('support');assert.deepEqual(urls,Modes.get('support').sites);const pages=[...f.b.tabs.values()],selected=structuredClone(service.preferences().slots);for(const page of pages)page.url='https://signed-in.example/'+page.id;
 await call('design');assert.equal(urls.length,10);for(const page of pages)assert.equal(f.b.tabs.get(page.id),page);assert.equal(L.leaves(service.preferences().tree).length,5);assert.equal(service.preferences().tabOrder.length,10);
 await call('support');assert.deepEqual(service.preferences().slots,selected);assert.equal(urls.length,10,'Login redirects do not create duplicate preset tabs');
 const closed=selected.p2;await f.b.command('close',{id:closed});await call('support');assert.equal(urls.length,11);assert.equal(urls.at(-1),Modes.get('support').sites[1]);assert.notEqual(service.preferences().slots.p2,closed);assert.equal(service.preferences().slots.p1,selected.p1);
 await assert.rejects(f.handlers.get('mouse:desktops')({},'apply-mode',{mode:'trader',from:'desk-1'}),/уже изменился/);f.b.dispose();
});
test('loading a retired mode keeps native localhost, internal start and web AI identities while removing only its metadata',async()=>{
 const f=fixture(),local=f.b.make(),start=f.b.make(),ai=f.b.make();local.url='http://127.0.0.1:5173/editor';start.internal=true;start.url='mouse://start';ai.lane='side';ai.url='https://chat.example/';
 const old={tree:L.preset(2),slots:{p1:local.id,p2:start.id},pinnedPanes:{p2:start.id},active:'p1',tabOrder:[local.id,start.id,ai.id],aiOpen:true,aiWidth:420,aiId:ai.id,aiSessions:{'https://chat.example/':ai.id},mode:'agents',agentOpen:true,agentPreviewId:local.id,presetTabs:{agents:[local.id]},theme:'dark'};
 f.saved.quadroPreferences=structuredClone(old);f.saved.mouseDesktopsV1={schema:2,active:'desk-3',items:[{id:'desk-3',name:'Owned desk',layout:structuredClone(old)}],members:Object.fromEntries([local,start,ai].map(page=>[page.id,'desk-3']))};
 const originals=[...f.b.tabs.values()],effects=[],command=f.b.command;f.b.command=async function(action,args){effects.push(action);return command.call(this,action,args);};
 const service=await install({...f,browser:f.b,trusted:()=>{}}),next=service.preferences();
 assert.equal(next.mode,'');for(const key of ['agentOpen','agentPreviewId']){assert.equal(Object.hasOwn(next,key),false);assert.equal(Object.hasOwn(service.bank.global,key),false);}
 assert.equal(next.presetTabs,undefined);for(const key of ['tree','slots','pinnedPanes','active','tabOrder','aiOpen','aiWidth','aiId','aiSessions','theme'])assert.deepEqual(next[key],old[key]);
 assert.deepEqual([...f.b.tabs.values()],originals);assert.equal(f.b.tabs.get(local.id),local);assert.equal(local.url,'http://127.0.0.1:5173/editor');assert.equal(f.b.tabs.get(start.id),start);assert.equal(f.b.tabs.get(ai.id),ai);assert.deepEqual(effects,[]);
 await assert.rejects(f.handlers.get('mouse:desktops')({},'apply-mode',{mode:'agents',from:'desk-3'}),/Неизвестный/);assert.deepEqual(effects,[]);
 await service.flush();assert.equal(Object.hasOwn(f.saved.quadroPreferences,'agentOpen'),false);assert.equal(Object.hasOwn(f.saved.quadroPreferences,'agentPreviewId'),false);
 const restored=new DesktopBank(f.saved.mouseDesktopsV1,f.saved.quadroPreferences);assert.deepEqual(restored.preferences(),next);assert.deepEqual(restored.snapshot().members,Object.fromEntries(originals.map(page=>[page.id,'desk-3'])));f.b.dispose();
});

test('preset IDs are per-desktop, bounded and pruned after close or cross-desktop transfer',()=>{
 const b=new DesktopBank(),tabs=[{id:'local',lane:'main',url:'http://localhost:4321/'},{id:'chat',lane:'side'},{id:'foreign',lane:'main'}];b.assign('local','desk-3');b.assign('chat','desk-3');b.assign('foreign','desk-1');
 b.savePreferences({desktopId:'desk-3',tree:L.preset(1),slots:{p1:'local'},agentPreviewId:'local',presetTabs:{agents:['local'],support:['local','chat','foreign','gone','local','overflow'],unknown:['local']}});b.reconcile(tabs);
 assert.equal(b.preferences().agentPreviewId,undefined);assert.deepEqual(b.preferences().presetTabs,{support:['local','','','','local']});assert.equal(b.global.agentPreviewId,undefined);assert.equal(b.global.presetTabs,undefined);
 const restored=new DesktopBank(b.snapshot(),b.preferences());restored.reconcile(tabs);assert.equal(restored.preferences().agentPreviewId,undefined);restored.select('desk-1');assert.equal(restored.preferences().agentPreviewId,undefined);assert.equal(restored.preferences().presetTabs,undefined);restored.select('desk-3');
 restored.members.local='desk-1';restored.reconcile(tabs);assert.equal(restored.preferences().agentPreviewId,undefined);assert.equal(restored.preferences().presetTabs,undefined);assert.ok(restored.historyState('desk-3',true).entries.every(entry=>!entry.agentPreviewId&&!entry.presetTabs));
});
test('a preset cannot move pinned content and rejects before opening any services',async()=>{
 const f=fixture(),page=f.b.make(),service=await install({...f,browser:f.b,trusted:()=>{}});await service.savePreferences({...service.preferences(),slots:{p1:page.id}});service.bank.pinPane('p1',true,page.id);const before=[...f.b.tabs.values()];
 await assert.rejects(f.handlers.get('mouse:desktops')({},'apply-mode',{mode:'support',from:'desk-3',preferences:service.preferences()}),/закрепл/);assert.deepEqual([...f.b.tabs.values()],before);assert.equal(service.preferences().slots.p1,page.id);f.b.dispose();
});
test('authoritative reconciliation removes closed references while retaining all unplaced live tabs',()=>{
 const b=new DesktopBank(),tabs=Array.from({length:24},(_,i)=>({id:'tab-'+i,title:'Page '+i,url:'https://'+i+'.test/',favicon:'https://'+i+'.test/icon.png',lane:'main'}));b.sync(tabs);
 b.savePreferences({tree:L.preset(7),slots:Object.fromEntries(Array.from({length:7},(_,i)=>['p'+(i+1),'tab-'+i])),tabOrder:tabs.map(t=>t.id),aiId:'closed-ai',aiSessions:{'https://old.test/':'closed-ai'}});b.assign('closed-ai');
 b.reconcile(tabs);let d=b.describe(tabs).items[2];assert.equal(d.count,24);assert.equal(d.paneCount,7);assert.equal(d.hiddenCount,17);assert.equal(d.tabs.filter(t=>t.placed).length,7);assert.equal(d.tabs[0].favicon,tabs[0].favicon);assert.equal(b.members['closed-ai'],undefined);assert.equal(b.current().layout.aiId,'');assert.deepEqual(b.current().layout.aiSessions,{});
 tabs.splice(0,1);b.reconcile(tabs);d=b.describe(tabs).items[2];assert.equal(d.count,23);assert.equal(d.paneCount,6);assert.equal(d.hiddenCount,17);assert.equal(b.current().layout.slots.p1,undefined);assert.ok(!b.current().layout.tabOrder.includes('tab-0'));assert.ok(!d.tabs.some(t=>t.id==='tab-0'));
 const restored=new DesktopBank(b.snapshot(),b.preferences());assert.equal(restored.describe(tabs).items[2].hiddenCount,17);assert.equal(restored.members['tab-23'],'desk-3');
});
test('host prunes missing or destroyed native pages and excludes native services, retaining user start tabs',async()=>{
 const f=fixture(),gone=f.b.make(),dead=f.b.make(),servicePage=f.b.make(),start=f.b.make(),live=f.b.make();dead.view.webContents.isDestroyed=()=>true;servicePage.ephemeral=true;start.internal=true;
 const base=f.b.state;f.b.state=function(){return{...base.call(this),tabs:[...base.call(this).tabs,{id:'orphan',title:'Stale native record'}]};};
 const service=await install({...f,browser:f.b,trusted:()=>{}});assert.deepEqual(service.state().tabs.map(t=>t.id),[gone.id,start.id,live.id]);assert.equal(service.state().desktops.items[2].count,3);
 await f.b.command('close',{id:gone.id});assert.equal(service.bank.members[gone.id],undefined);assert.equal(service.state().desktops.items[2].count,2);assert.ok(!f.saved.mouseDesktopsV1.members[gone.id]);f.b.dispose();
});
test('trusted transfer and reorder retain the exact page object, active desk and destination order',async()=>{
 const f=fixture(),first=f.b.make(),second=f.b.make(),third=f.b.make(),service=await install({...f,browser:f.b,trusted:()=>{}}),call=(a,args)=>f.handlers.get('mouse:desktops')({},a,args);let stops=0;f.b.mouseBeforeDesktopChange=async()=>{stops++;};
 await service.savePreferences({...service.preferences(),tree:L.preset(2),slots:{p1:first.id,p2:second.id},tabOrder:[first.id,second.id,third.id]});
 let r=await call('move-tab',{id:third.id,desk:'desk-3',before:first.id,from:'desk-3'});assert.deepEqual(r.preferences.tabOrder,[third.id,first.id,second.id]);assert.equal(stops,0);assert.equal(f.b.tabs.get(third.id),third);
 r=await call('move-tab',{id:first.id,desk:'desk-1',from:'desk-3'});assert.equal(stops,1);assert.equal(r.state.desktopId,'desk-3');assert.equal(r.moved.from,'desk-3');assert.equal(r.moved.desk,'desk-1');assert.equal(service.bank.current().layout.slots.p1,undefined);assert.equal(service.bank.items[0].layout.slots.p1,first.id);assert.equal(f.b.tabs.get(first.id),first);assert.equal(r.previews.items[0].preview.tabs[0].id,first.id);assert.equal(r.state.desktops.items[2].count,2);assert.equal(r.state.desktops.items[0].count,1);
 await call('move-tab',{id:second.id,desk:'desk-1',before:first.id});assert.deepEqual(service.bank.items[0].layout.tabOrder,[second.id,first.id]);assert.equal(f.b.tabs.get(second.id),second);
 const snapshot=service.bank.snapshot();await assert.rejects(call('move-tab',{id:third.id,desk:'desk-2',before:first.id}),/Позиция/);await assert.rejects(call('move-tab',{id:'closed',desk:'desk-1'}),/закрыта/);await assert.rejects(call('move-tab',{id:third.id,desk:'desk-6'}),/не найден/);assert.deepEqual(service.bank.snapshot(),snapshot);
 await service.flush();const restored=new DesktopBank(f.saved.mouseDesktopsV1);assert.deepEqual(restored.items[0].layout.tabOrder,[second.id,first.id]);assert.equal(restored.active,'desk-3');f.b.dispose();
});
test('explicit preview close can close an inactive desk tab without switching or bypassing native IPC scope',async()=>{
 const f=fixture(),page=f.b.make(),service=await install({...f,browser:f.b,trusted:e=>{if(!e.trusted)throw Error('Untrusted frame');}}),call=(a,args)=>f.handlers.get('mouse:desktops')({trusted:true},a,args);
 await call('move-tab',{id:page.id,desk:'desk-1'});await assert.rejects(f.b.command('close',{id:page.id}),/другому/);await assert.rejects(f.handlers.get('mouse:desktops')({},'close-tab',{id:page.id}),/Untrusted/);assert.equal(f.b.tabs.get(page.id),page);
 const r=await call('close-tab',{id:page.id,from:'desk-3'});assert.deepEqual(r.closed,{id:page.id,desk:'desk-1'});assert.equal(r.state.desktopId,'desk-3');assert.equal(r.state.desktops.items[0].count,0);assert.deepEqual(r.previews.items[0].preview.tabs,[]);assert.equal(f.b.tabs.has(page.id),false);assert.equal(service.bank.members[page.id],undefined);assert.equal(service.bank.items[0].layout.slots.p1,undefined);assert.deepEqual(service.bank.items[0].layout.tabOrder,[]);f.b.dispose();
});
test('moving a chat carries every linked preview to the same desk while preserving their objects and order',()=>{
 const bank=new DesktopBank(),tabs=[{id:'chat',lane:'side'},{id:'preview-a',lane:'side',previewOf:'chat'},{id:'preview-b',lane:'side',previewOf:'chat'},{id:'anchor',lane:'main'}],original=tabs.slice();
 for(const page of tabs)bank.assign(page.id,page.id==='anchor'?'desk-1':'desk-3');
 bank.savePreferences({...bank.preferences(),aiOpen:true,aiId:'chat',tabOrder:['preview-b','chat','preview-a']},{},tabs);
 const destination=bank.items.find(d=>d.id==='desk-1');destination.layout.slots={p1:'anchor'};destination.layout.tabOrder=['anchor'];
 const result=bank.move('chat','desk-1','anchor',tabs);assert.deepEqual(result,{id:'chat',from:'desk-3',desk:'desk-1',linked:['preview-b','preview-a']});
 for(let i=0;i<tabs.length;i++)assert.equal(tabs[i],original[i]);assert.equal(tabs[1].previewOf,'chat');assert.equal(tabs[2].previewOf,'chat');
 assert.ok(['chat','preview-a','preview-b'].every(id=>bank.members[id]==='desk-1'));assert.equal(bank.current().layout.aiId,'');assert.deepEqual(bank.current().layout.tabOrder,[]);
 assert.equal(destination.layout.aiId,'chat');assert.deepEqual(destination.layout.tabOrder,['chat','preview-b','preview-a','anchor']);assert.deepEqual([...bank.placed('desk-1',tabs)].sort(),['anchor','chat','preview-a','preview-b']);
});
test('only a validated cross-desktop preview move detaches it into an ordinary main pane',()=>{
 const bank=new DesktopBank(),chat={id:'chat',lane:'side'},preview={id:'preview',lane:'side',previewOf:'chat'},anchor={id:'anchor',lane:'main'},tabs=[chat,preview,anchor];
 for(const page of tabs)bank.assign(page.id,page===anchor?'desk-1':'desk-3');bank.savePreferences({...bank.preferences(),aiOpen:true,aiId:'chat'},{},tabs);
 const destination=bank.items.find(d=>d.id==='desk-1');destination.layout.tree=L.preset(2);destination.layout.slots={p1:'anchor'};bank.reconcile(tabs);
 const snapshot=bank.snapshot();assert.throws(()=>bank.move('preview','missing',undefined,tabs),/не найден/);assert.throws(()=>bank.move('preview','desk-1','chat',tabs),/Позиция/);assert.deepEqual(bank.snapshot(),snapshot);assert.equal(preview.previewOf,'chat');assert.equal(preview.lane,'side');
 const reorder=bank.move('preview','desk-3','chat',tabs);assert.deepEqual(reorder,{id:'preview',from:'desk-3',desk:'desk-3'});assert.equal(preview.previewOf,'chat');assert.equal(preview.lane,'side');
 const moved=bank.move('preview','desk-1','anchor',tabs);assert.deepEqual(moved,{id:'preview',from:'desk-3',desk:'desk-1',detachedPreview:true});assert.equal(preview.previewOf,undefined);assert.equal(preview.lane,'main');assert.equal(destination.layout.slots.p2,'preview');assert.equal(bank.current().layout.aiId,'chat');
});
test('host preview transfer applies serialized relation changes to the same native page and persists its session',async()=>{
 const f=fixture(),chat=f.b.make(),preview=f.b.make();chat.lane=preview.lane='side';preview.previewOf=chat.id;const wc=preview.view.webContents;
 f.b.save=async()=>{f.saved.nativeSessions=[...f.b.tabs.values()].map(page=>({id:page.id,lane:page.lane,...(page.previewOf?{previewOf:page.previewOf}:{})}));};
 const service=await install({...f,browser:f.b,trusted:()=>{}}),call=(action,args)=>f.handlers.get('mouse:desktops')({},action,args);await service.savePreferences({...service.preferences(),aiOpen:true,aiId:chat.id});
 const together=await call('move-tab',{id:chat.id,desk:'desk-1'});assert.deepEqual(together.moved.linked,[preview.id]);assert.equal(service.bank.members[chat.id],'desk-1');assert.equal(service.bank.members[preview.id],'desk-1');assert.equal(f.b.tabs.get(preview.id),preview);assert.equal(preview.view.webContents,wc);assert.equal(preview.previewOf,chat.id);
 const snapshot=service.bank.snapshot();await assert.rejects(call('move-tab',{id:preview.id,desk:'desk-2',before:chat.id}),/Позиция/);assert.deepEqual(service.bank.snapshot(),snapshot);assert.equal(preview.previewOf,chat.id);
 const detached=await call('move-tab',{id:preview.id,desk:'desk-2'});assert.equal(detached.moved.detachedPreview,true);assert.equal(f.b.tabs.get(preview.id),preview);assert.equal(preview.view.webContents,wc);assert.equal(preview.lane,'main');assert.equal(preview.previewOf,undefined);assert.equal(service.bank.items.find(d=>d.id==='desk-2').layout.slots.p1,preview.id);
 assert.deepEqual(f.saved.nativeSessions.find(page=>page.id===preview.id),{id:preview.id,lane:'main'});await service.flush();assert.equal(f.saved.mouseDesktopsV1.members[preview.id],'desk-2');f.b.dispose();
});
test('identical shell preferences do not enqueue repeated desktop storage writes',async()=>{
 const f=fixture();f.b.make();let writes=0;const base=f.store.set;f.store.set=async v=>{writes++;return base(v);};const service=await install({...f,browser:f.b,trusted:()=>{}});assert.equal(writes,1);
 await Promise.all(Array.from({length:25},()=>service.savePreferences(service.preferences())));assert.equal(writes,1);await service.savePreferences({...service.preferences(),theme:'dark'});assert.equal(writes,2);f.b.dispose();
});
test('lower-site transfer replaces only a pane assignment and saves the same native page as a main tab',async()=>{
 const f=fixture(),chat=f.b.make(),preview=f.b.make(),displaced=f.b.make();chat.lane=preview.lane='side';preview.previewOf=chat.id;
 const wc=preview.view.webContents;wc.liveForm={value:'unsent fixture text'};wc.scrollY=412;const sessions=[];let saveBarrier,enteredSave;
 f.b.save=async()=>{sessions.push([...f.b.tabs.values()].map(({id,lane,previewOf})=>({id,lane,...(previewOf?{previewOf}:{})})));enteredSave?.();await saveBarrier;};
 const actions=[],command=f.b.command;f.b.command=async function(action,args){actions.push(action);return command.call(this,action,args);};
 const service=await install({...f,browser:f.b,trusted:()=>{}}),call=(action,args)=>f.handlers.get('mouse:desktops')({},action,args);
 await service.savePreferences({...service.preferences(),tree:L.preset(2),slots:{p1:displaced.id},aiOpen:true,aiId:chat.id,aiPreviewRatio:.63});
 let release,entered;saveBarrier=new Promise(resolve=>release=resolve);const saving=new Promise(resolve=>entered=resolve);enteredSave=entered;
 const moving=call('detach-preview',{id:preview.id,pane:'p1',from:'desk-3',preferences:service.preferences()});await saving;
 assert.equal(f.b.tabs.get(preview.id),preview);assert.equal(preview.view.webContents,wc);assert.equal(preview.lane,'main');assert.equal(preview.previewOf,undefined,'The native relation changes before the first awaited save');
 assert.deepEqual(wc.liveForm,{value:'unsent fixture text'});assert.equal(wc.scrollY,412);assert.equal(f.b.tabs.get(displaced.id),displaced);assert.equal(f.b.tabs.get(chat.id),chat);assert.deepEqual(actions,[]);
 release();const result=await moving;assert.equal(result.preferences.slots.p1,preview.id);assert.equal(result.preferences.aiId,chat.id);assert.equal(result.preferences.aiPreviewRatio,.63);assert.equal(result.moved.replaced,displaced.id);assert.ok(result.preferences.tabOrder.includes(displaced.id));
 assert.deepEqual(sessions.at(-1).find(page=>page.id===preview.id),{id:preview.id,lane:'main'});await service.flush();assert.equal(f.saved.mouseDesktopsV1.items[2].layout.slots.p1,preview.id);
 const undo=await call('undo',{from:'desk-3'});assert.equal(undo.preferences.slots.p1,displaced.id);assert.equal(preview.lane,'main');assert.equal(preview.previewOf,undefined,'Undo restores placement, not obsolete native ownership');assert.equal(f.b.tabs.get(preview.id),preview);
 const redo=await call('redo',{from:'desk-3'});assert.equal(redo.preferences.slots.p1,preview.id);assert.deepEqual(actions,[]);f.b.dispose();
});
test('invalid lower-site transfers reject accompanying edits before they change preferences or native ownership',async()=>{
 const f=fixture(),chat=f.b.make(),preview=f.b.make(),ordinary=f.b.make();chat.lane=preview.lane='side';preview.previewOf=chat.id;
 const service=await install({...f,browser:f.b,trusted:e=>{if(!e.trusted)throw Error('Untrusted frame');}}),call=(args,event={trusted:true})=>f.handlers.get('mouse:desktops')(event,'detach-preview',args);
 await service.savePreferences({...service.preferences(),tree:L.preset(2),slots:{p1:ordinary.id},aiOpen:true,aiId:chat.id,theme:'dark'});
 for(const change of [{id:'missing'},{id:ordinary.id},{pane:'missing'},{from:'desk-1'},{preferences:{...service.preferences(),aiId:'other'}},{preferences:{...service.preferences(),desktopId:'desk-1'}}]){
  const snapshot=service.bank.snapshot(),saved=structuredClone(f.saved),preferences=service.preferences();
  await assert.rejects(call({id:preview.id,pane:'p2',from:'desk-3',preferences:{...preferences,theme:'light',aiPreviewRatio:.8},...change}));
  assert.deepEqual(service.bank.snapshot(),snapshot);assert.deepEqual(service.preferences(),preferences);assert.deepEqual(f.saved,saved);assert.equal(preview.previewOf,chat.id);assert.equal(preview.lane,'side');
 }
 await assert.rejects(call({id:preview.id,pane:'p2'},{}),/Untrusted/);
 service.bank.pinPane('p1',true,ordinary.id);const snapshot=service.bank.snapshot(),pinned=service.preferences();
 await assert.rejects(call({id:preview.id,pane:'p1',preferences:{...pinned,theme:'light'}}),/открепите/);
 const forged={...pinned,theme:'light'};delete forged.pinnedPanes;await assert.rejects(call({id:preview.id,pane:'p1',preferences:forged}),/открепите|Закреп/);
 assert.deepEqual(service.bank.snapshot(),snapshot);assert.equal(service.preferences().theme,'dark');assert.equal(preview.previewOf,chat.id);f.b.dispose();
});
test('preview height is per desktop, restartable and undoable without changing older default checkpoints',()=>{
 const b=new DesktopBank();assert.equal(L.previewRatio(b.preferences().aiPreviewRatio),.5);const initial=b.historyState().currentId;
 b.savePreferences({...b.preferences(),aiPreviewRatio:.5},{reason:'ai-preview-resize'});assert.equal(b.historyState().currentId,initial);assert.equal(b.historyState().canUndo,false);
 b.savePreferences({...b.preferences(),aiPreviewRatio:.68},{reason:'ai-preview-resize'});assert.equal(b.historyState().undoReason,'ai-preview-resize');
 b.select('desk-1');assert.equal(L.previewRatio(b.preferences().aiPreviewRatio),.5);b.savePreferences({...b.preferences(),aiPreviewRatio:.31},{reason:'ai-preview-resize'});
 const restored=new DesktopBank(b.snapshot(),b.preferences());assert.equal(restored.preferences().aiPreviewRatio,.31);assert.equal(restored.global.aiPreviewRatio,undefined);
 restored.select('desk-3');assert.equal(restored.preferences().aiPreviewRatio,.68);assert.equal(restored.historyState('desk-3',true).entries.at(-1).aiPreviewRatio,.68);
 restored.stepHistory('undo',[]);assert.equal(L.previewRatio(restored.preferences().aiPreviewRatio),.5);restored.stepHistory('redo',[]);assert.equal(restored.preferences().aiPreviewRatio,.68);
 for(const [value,expected]of [[-9,.1],[4,.9],[null,.5],['.7',.5],[NaN,.5],[undefined,.5]])assert.equal(L.previewRatio(value),expected);
});
test('private lower-site transfer and height stay in its independent in-memory bank',async()=>{
 const {MemoryStore}=require('./mouse-private-core.cjs'),normal=fixture(),privateWorkspace=fixture();
 const normalService=await install({...normal,browser:normal.b,trusted:()=>{}});await normalService.savePreferences({...normalService.preferences(),aiPreviewRatio:.7,theme:'dark'});const before=structuredClone(normal.saved);
 const chat=privateWorkspace.b.make(),preview=privateWorkspace.b.make();chat.lane=preview.lane='side';preview.previewOf=chat.id;
 const store=new MemoryStore(),privateService=await install({...privateWorkspace,browser:privateWorkspace.b,store,trusted:()=>{}});
 await privateService.savePreferences({...privateService.preferences(),aiOpen:true,aiId:chat.id,aiPreviewRatio:.36});
 await privateWorkspace.handlers.get('mouse:desktops')({},'detach-preview',{id:preview.id,pane:'p1',from:'desk-3',preferences:privateService.preferences()});
 assert.equal(privateService.preferences().slots.p1,preview.id);assert.equal(privateService.preferences().aiPreviewRatio,.36);assert.deepEqual(normal.saved,before);assert.equal(normalService.preferences().aiPreviewRatio,.7);
 assert.equal((await store.get('quadroPreferences')).quadroPreferences.aiPreviewRatio,.36);privateWorkspace.b.dispose();store.destroy();assert.deepEqual(await store.get(['mouseDesktopsV1','quadroPreferences']),{});normal.b.dispose();
});
