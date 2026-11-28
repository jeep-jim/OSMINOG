'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {install,DesktopBank,KEY}=require('./mouse-desktops.cjs'),{MemoryStore}=require('./mouse-private-core.cjs'),L=require('./mouse/layout.js');
const fsp=require('node:fs/promises'),os=require('node:os'),{Store}=require('./storage.cjs');
const {appearance}=require('./mouse-sync-schema.cjs'),{exportWorkspace}=require('./mouse-config-sync.cjs');

async function workspace(file,{store=new MemoryStore()}={}){
 const tabs=new Map(['local','chat-service'].map(id=>[id,{id,lane:'main',url:'http://localhost:3000/'+id,view:{webContents:{}}}]));
 const browser={tabs,providers:new Map(),state:()=>({tabs:[...tabs.values()].map(({id,lane,url})=>({id,lane,url}))}),make(){throw Error('Saving preferences cannot create a page');},command(){throw Error('Saving preferences cannot navigate or close pages');},save:async()=>{},layout(){},dispose(){},emit(){return this.state();}};
 const handlers=new Map(),register={handle:(channel,handler)=>handlers.set(channel,handler)},trusted=event=>{assert.equal(event.trusted,true,'Only the trusted shell saves a profile');};
 const service=await install({browser,store,ipcMain:register,trusted,win:{isDestroyed:()=>false,webContents:{send(){}}}});
 // Execute the real registered handler, including the normal profile's field
 // whitelist, instead of calling the downstream bank directly.
 const source=fs.readFileSync(path.join(__dirname,file),'utf8').split('\n').find(line=>/\.handle\('mouse:save',/.test(line));assert.ok(source);
 vm.runInNewContext(source,{ipcMain:register,register,trusted,desktopService:service,store,isMac:true,require});
 return{store,browser,service,save:(preferences,event={trusted:true})=>handlers.get('mouse:save')(event,preferences,{reason:'ai-preview-resize'})};
}

test('actual normal and private save handlers strip retired panel metadata while retaining preview geometry, live web presets and profile isolation',async()=>{
 const normal=await workspace('mouse-main.cjs'),privateSpace=await workspace('mouse-private.cjs');
 try{
  const page=normal.browser.tabs.get('local'),settings={...normal.service.preferences(),tree:L.preset(1),slots:{p1:'local'},aiPreviewRatio:.68,mode:'agents',agentOpen:true,agentPreviewId:'local',presetTabs:{agents:['local'],support:['chat-service','local']}};
  await normal.save(settings);await normal.service.flush();
  const check=(value,ratio)=>{assert.equal(value.aiPreviewRatio,ratio);assert.equal(value.mode,'');assert.equal(Object.hasOwn(value,'agentOpen'),false);assert.equal(Object.hasOwn(value,'agentPreviewId'),false);assert.deepEqual(value.presetTabs,{support:['chat-service','local']});};
  check(normal.service.preferences(),.68);assert.equal(normal.browser.tabs.get('local'),page);
  const durable=await normal.store.get([KEY,'quadroPreferences']),reopened=new DesktopBank(durable[KEY],durable.quadroPreferences);check(reopened.preferences(),.68);
  normal.service.bank.select('desk-1');await normal.save({...normal.service.preferences(),aiPreviewRatio:.31});assert.equal(normal.service.preferences().aiPreviewRatio,.31);assert.equal(normal.service.preferences().agentPreviewId,undefined);assert.equal(normal.service.preferences().presetTabs,undefined);
  normal.service.bank.select('desk-3');check(normal.service.preferences(),.68);
  const normalBefore=structuredClone(normal.store.data);
  await privateSpace.save({...settings,aiPreviewRatio:.37});await privateSpace.service.flush();check(privateSpace.service.preferences(),.37);assert.deepEqual(normal.store.data,normalBefore);
  privateSpace.store.destroy();assert.deepEqual(await privateSpace.store.get([KEY,'quadroPreferences']),{});assert.deepEqual(normal.store.data,normalBefore);check(normal.service.preferences(),.68);
 }finally{normal.browser.dispose();privateSpace.browser.dispose();}
});

const colors=()=>appearance({paneMode:'rounded',whiteTone:73,tones:{whiteTemperature:35,blackTone:22,blackTemperature:41},surfaces:{light:{workspace:{mode:'gradient',color:'#123456',endColor:'#ABCDEF',angle:125,opacity:80}}}});
async function durableWorkspace(t){
 const directory=await fsp.mkdtemp(path.join(os.tmpdir(),'mouse-preference-save-'));
 t.after(()=>fsp.rm(directory,{recursive:true,force:true}));
 const store=new Store(directory);await store.set({mouseAppearance:colors(),unrelated:{keep:'local-only'}});
 const f=await workspace('mouse-main.cjs',{store});t.after(()=>f.browser.dispose());
 const preferences={...f.service.preferences(),theme:'light',locale:'ru',libraryWidth:380,settingsWidth:760,flashWidth:420,aiSites:[],appearance:colors()};
 await f.save(preferences);await f.service.flush();await store.queue;
 const writes=[],set=store.set.bind(store);
 t.mock.method(store,'set',value=>{writes.push(structuredClone(value));return set(value);});
 return{...f,directory,preferences,writes,appearanceWrites:()=>writes.filter(value=>Object.hasOwn(value,'mouseAppearance'))};
}

test('actual normal handler skips full workspace rewrites for already-saved equal appearance, including concurrent repeated saves',async t=>{
 const f=await durableWorkspace(t),before=await fsp.readFile(f.store.file),stat=await fsp.stat(f.store.file,{bigint:true});
 const same={...f.preferences,appearance:{surfaces:structuredClone(f.preferences.appearance.surfaces),tones:structuredClone(f.preferences.appearance.tones),whiteTone:73,paneMode:'rounded'}};
 await f.save(same);await f.save(same);await Promise.all(Array.from({length:4},()=>f.save(same)));await f.service.flush();
 assert.equal(f.appearanceWrites().length,0);assert.equal(f.writes.length,0,'The downstream desktop signature and appearance guard both skip unchanged data');
 assert.deepEqual(await fsp.readFile(f.store.file),before);
 const after=await fsp.stat(f.store.file,{bigint:true});assert.equal(after.ino,stat.ino);assert.equal(after.mtimeNs,stat.mtimeNs,'Equal saves must not replace workspace.json');
});

test('changed appearance persists once, remains in fresh sync export, and does not suppress other preference changes',async t=>{
 const f=await durableWorkspace(t),next=appearance({...colors(),paneMode:'square',whiteTone:31});
 const preferences={...f.preferences,theme:'dark',libraryWidth:490,flashWidth:530,appearance:next};
 await Promise.all(Array.from({length:3},()=>f.save(preferences)));await f.save(preferences);
 assert.equal(f.appearanceWrites().length,1,'Concurrent equal new values share the fresh persisted result');
 let reopened=await new Store(f.directory).get(null);assert.deepEqual(reopened.mouseAppearance,next);assert.deepEqual(exportWorkspace(reopened).appearance,next);
 assert.equal(reopened.quadroPreferences.theme,'dark');assert.equal(reopened.quadroPreferences.libraryWidth,490);assert.equal(reopened.quadroPreferences.flashWidth,530);assert.deepEqual(reopened.unrelated,{keep:'local-only'});
 await f.save({...preferences,locale:'en',libraryWidth:510});
 assert.equal(f.appearanceWrites().length,1,'An unrelated preference change must not rewrite the equal appearance separately');
 reopened=await new Store(f.directory).get(null);assert.equal(reopened.quadroPreferences.locale,'en');assert.equal(reopened.quadroPreferences.libraryWidth,510);assert.deepEqual(exportWorkspace(reopened).appearance,next);
 // A separately committed update invalidates Store's cache. The next save
 // compares that actual value, not the last value remembered by this handler.
 await new Store(f.directory).set({mouseAppearance:appearance({...next,whiteTone:52})});
 await f.save(preferences);assert.equal(f.appearanceWrites().length,2);assert.deepEqual(exportWorkspace(await new Store(f.directory).get(null)).appearance,next);
});

test('awaiting the latest actual save drains an earlier appearance write before fresh export, as MouseFlush requires',async t=>{
 const f=await durableWorkspace(t),first=appearance({...colors(),whiteTone:20}),last=appearance({...colors(),whiteTone:90});
 const set=f.store.set.bind(f.store);let enter,release;
 const entered=new Promise(resolve=>enter=resolve),gate=new Promise(resolve=>release=resolve);let held=false;
 t.mock.method(f.store,'set',async value=>{if(Object.hasOwn(value,'mouseAppearance')&&!held){held=true;enter();await gate;}return set(value);});
 const firstSave=f.save({...f.preferences,appearance:first});await entered;
 let settled=false;const finalSave=f.save({...f.preferences,appearance:last}).then(value=>{settled=true;return value;});
 await new Promise(resolve=>setImmediate(resolve));assert.equal(settled,false,'The flush save cannot finish ahead of the queued appearance write');
 release();await Promise.all([firstSave,finalSave]);assert.equal(settled,true);
 assert.deepEqual(exportWorkspace(await new Store(f.directory).get(null)).appearance,last);assert.equal(f.appearanceWrites().length,2);
});

test('a failed appearance write remains visible and a later actual save retries without poisoning the queue',async t=>{
 const f=await durableWorkspace(t),next=appearance({...colors(),whiteTone:44}),set=f.store.set.bind(f.store);let fail=true,attempts=0;
 t.mock.method(f.store,'set',async value=>{if(Object.hasOwn(value,'mouseAppearance')){attempts++;if(fail){fail=false;throw Object.assign(Error('injected appearance write failure'),{code:'EIO'});}}return set(value);});
 await assert.rejects(f.save({...f.preferences,appearance:next}),{code:'EIO'});
 assert.deepEqual((await new Store(f.directory).get(null)).mouseAppearance,colors());
 await f.save({...f.preferences,appearance:next});await f.save({...f.preferences,appearance:next});assert.equal(attempts,2);
 assert.deepEqual(exportWorkspace(await new Store(f.directory).get(null)).appearance,next);
});

test('appearance save retains trusted-frame, schema, stale-desktop and private-profile boundaries',async t=>{
 const f=await durableWorkspace(t),before=await fsp.readFile(f.store.file);
 await assert.rejects(f.save({...f.preferences,appearance:{...colors(),whiteTone:101}}));
 await assert.rejects(f.save(f.preferences,{trusted:false}));
 const other=f.service.bank.items.find(row=>row.id!==f.service.bank.active).id;
 assert.equal(await f.save({...f.preferences,desktopId:other,appearance:appearance({...colors(),whiteTone:11})}),false);
 assert.equal(f.writes.length,0);assert.deepEqual(await fsp.readFile(f.store.file),before);
 const without={...f.preferences};delete without.appearance;await f.save(without);for(const value of [null,false,0,''])await f.save({...without,appearance:value});assert.equal(f.writes.length,0);
 const privateSpace=await workspace('mouse-private.cjs');t.after(()=>privateSpace.browser.dispose());
 await privateSpace.save({...privateSpace.service.preferences(),appearance:appearance({...colors(),whiteTone:5}),theme:'dark'});
 assert.equal((await privateSpace.store.get('mouseAppearance')).mouseAppearance,undefined);assert.equal(privateSpace.service.preferences().theme,'dark');
 assert.deepEqual(await fsp.readFile(f.store.file),before,'Private appearance cannot reach the normal profile');
});
