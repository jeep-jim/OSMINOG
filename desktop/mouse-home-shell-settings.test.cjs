'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),fsp=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const commands=require('./mouse/home-shell.js'),L=require('./mouse/layout.js'),A=require('./mouse/appearance.js');
const {Store}=require('./storage.cjs'),settings=require('./mouse-settings.cjs'),zoom=require('./mouse-zoom.cjs'),desktops=require('./mouse-desktops.cjs');
const source=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8');
const copy=value=>structuredClone(value);
const line=name=>source.split('\n').find(value=>value.startsWith(' function '+name+'('));

test('shell exposes only fixed setting commands with exact numeric ranges and steps',async()=>{
 const seen=[],api=Object.fromEntries(['control','paneMode','layout','aiWidth','zoom'].map(name=>[name,async(...args)=>{seen.push([name,...args]);return true;}]));
 for(const key of ['blockAds','syncWebsiteTheme','showFavicons','desktopGestures','downloadBounce','downloadBadge'])for(const state of ['on','off'])assert.equal(await commands.apply({id:'control:'+key+':'+state,value:''},api),true);
 for(const mode of ['square','rounded'])await commands.apply({id:'pane:'+mode,value:''},api);
 for(const n of [1,2,3,4,6,8,9,12])await commands.apply({id:'layout:'+n,value:''},api);
 for(const n of [240,360,800])await commands.apply({id:'aiWidth:set',value:String(n)},api);
 for(const n of [25,100,500])await commands.apply({id:'zoom:set',value:String(n)},api);
 assert.deepEqual(seen.slice(0,2),[['control','blockAds',true],['control','blockAds',false]]);
 assert.deepEqual(seen.slice(-6),[['aiWidth',240],['aiWidth',360],['aiWidth',800],['zoom',25],['zoom',100],['zoom',500]]);
 for(const id of ['control:homeAccess:on','control:microphone:on','control:archive:on','control:blockAds:toggle','pane:custom','layout:5','layout:13','zoom:100','aiWidth:360','control:constructor:on'])assert.throws(()=>commands.request(id,''));
 for(const value of ['239','810','245','0240','240.0','2.4e2',' 240','240\n','Infinity','NaN','-240'])assert.throws(()=>commands.request('aiWidth:set',value));
 for(const value of ['20','505','101','025','100.0','1e2','100 ','100\n','+100'])assert.throws(()=>commands.request('zoom:set',value));
 for(const id of ['control:blockAds:on','pane:square','layout:4'])assert.throws(()=>commands.request(id,'extra'));
});

// Run the shipped renderer bridge, setters and native persistence handlers.
// DOM painting/WebContents zoom are narrow boundary spies; durable profile
// writes and reopened reads use the real filesystem Store.
async function fixture(t){
 const directory=await fsp.mkdtemp(path.join(os.tmpdir(),'mouse94-shell-settings-'));t.after(()=>fsp.rm(directory,{recursive:true,force:true}));
 const store=new Store(directory),handlers=new Map(),events=[],receipts=[],pageZoom=new Map(),styles=new Map(),storage=new Map();
 const document={documentElement:{dataset:{platform:'darwin',theme:'light'},lang:'ru',style:{getPropertyValue:key=>styles.get(key)||'',setProperty:(key,value)=>styles.set(key,value),removeProperty:key=>styles.delete(key)}},querySelectorAll:()=>[],querySelector:()=>({})};
 const pages=['one','two'].map(id=>({id,lane:'main',url:'https://fixture.example/'+id,view:{webContents:{isDestroyed:()=>false,setZoomMode(){},setZoomFactor:factor=>pageZoom.set(id,factor),on(){}}}}));
 const browser={tabs:new Map(pages.map(page=>[page.id,page])),providers:new Map(),state:()=>({tabs:pages.map(({id,lane,url})=>({id,lane,url}))}),make(){throw Error('A setting cannot create a tab');},command(){throw Error('A setting cannot navigate');},save:async()=>{},layout(){},dispose(){},emit(){}};
 const win={isDestroyed:()=>false,webContents:{send:(...args)=>events.push(args)}},ipcMain={handle:(name,fn)=>handlers.set(name,fn)},trusted=event=>assert.equal(event.trusted,true);
 const state={allowed:true,applyFailure:false,nativeAppearanceFailure:false,checks:0,flushes:0,onboardingLocale:'ru'};
 const desktopService=await desktops.install({browser,store,win,ipcMain,trusted});t.after(()=>browser.dispose());
 await settings.install({store,win,ipcMain,trusted,isPrivate:()=>state.model?.privateMode===true,onChange:async()=>{if(state.applyFailure)throw Error('Apply failed');}});
 await zoom.install({browser,store,win,ipcMain,trusted});
 const mainSource=fs.readFileSync(path.join(__dirname,'mouse-main.cjs'),'utf8');
 for(const channel of ['save','init']){
  const handler=mainSource.split('\n').find(value=>value.includes("ipcMain.handle('mouse:"+channel+"',"));assert.ok(handler);
  vm.runInNewContext(handler,{ipcMain,trusted,desktopService,store,isMac:true,test:false,onboardingService:{state:()=>({locale:state.onboardingLocale})},browser,require});
 }
 const m=state.model={...desktopService.preferences(),ready:true,privateMode:false,switching:false,drag:null,theme:'light',appearance:{paneMode:'rounded',whiteTone:55},locale:'ru',tree:L.preset(2),slots:{p1:'one',p2:'two'},active:'p1',aiWidth:360,controlSettings:{},state:{tabs:pages.map(({id,lane,url})=>({id,lane,url}))}};
 const call=(channel,...args)=>handlers.get('mouse:'+channel)({trusted:true},...args);
 const N={platform:'darwin',save:(...args)=>call('save',...args),init:()=>call('init'),settings:(...args)=>call('settings',...args),zoom:(...args)=>call('zoom',...args),
  appearance:async()=>{if(state.nativeAppearanceFailure)throw Error('Native theme failed');},
  onboarding:async(action,{locale})=>{assert.equal(action,'set-language');if(state.localeFailure)throw Error('Language save failed');await store.set({testLanguage:locale});state.onboardingLocale=locale;},
  desktops:async(action,args)=>{
   assert.equal(args.ticket,'fixture-ticket');
   if(action==='home-shell-take')return copy(state.command);
   if(action==='home-shell-check'){state.checks++;await state.onCheck?.(state.checks);return state.allowed;}
   if(action==='home-shell-finished'){receipts.push(args.ok);return;}
   throw Error('Unexpected shell operation: '+action);
  }
 };
 const context={m,N,L,document,MouseHomeShell:commands,MouseAppearance:{...A,apply:value=>A.apply(value,document.documentElement),update:(current,changes,options)=>A.update(current,changes,{...options,target:document.documentElement,storage:{setItem:(key,value)=>storage.set(key,value)}})},
  settingsUI:{sync(){}},roomSurfaceUI:null,chromeControls:null,toneUI:null,roomTabsUI:null,glassUI:{sync:async()=>{}},notebookUI:null,privateArtwork:()=>'',
  requestLayout(){},applySide(){},renderTree(){},reconcile(){},save(){},setStatus:message=>events.push(['status',message]),
  controlSettings:value=>{m.controlSettings=value;},setLocale:locale=>{m.locale=locale;document.documentElement.lang=locale;}
 };
 const preferences=()=>Object.fromEntries(['desktopId','theme','appearance','locale','tree','slots','active','aiWidth','aiId','aiOpen','tabOrder','aiSites','aiSessions'].map(key=>[key,m[key]]));
 context.MouseFlush=async()=>{state.flushes++;if(state.flushFailure&&state.flushes>1)throw Error('Disk write failed');if(state.rejectSave&&state.flushes>1)return false;return N.save(copy(preferences()));};
 const start=source.indexOf(' async function applyHomeShell('),end=source.indexOf('\n N.onActivateTab?.(',start);assert.ok(start>0&&end>start);
 vm.runInNewContext([line('setAppearance'),line('setTheme'),line('changeLayout'),source.slice(start,end),'globalThis.applyCommand=applyHomeShell;'].join('\n'),context);
 const run=async(id,value='')=>{state.command=commands.request(id,value);state.checks=0;state.flushes=0;return context.applyCommand({ticket:'fixture-ticket',from:m.desktopId});};
 return{...state,state,m,N,run,store,directory,events,receipts,pageZoom,browser,document,desktopService};
}

test('renderer acknowledges fixed settings only after actual durable save/readback, retaining tabs and unrelated settings',async t=>{
 const f=await fixture(t);await f.store.set({unrelated:{keep:true}});
 const run=async(id,value='')=>{await f.run(id,value);assert.equal(f.receipts.at(-1),true,id+' '+JSON.stringify({tree:f.m.tree,slots:f.m.slots,saved:f.desktopService.preferences()}));};
 await run('theme:dark');await run('language:en');await run('pane:square');
 for(const key of ['blockAds','syncWebsiteTheme','showFavicons','desktopGestures','downloadBounce','downloadBadge'])await run('control:'+key+':off');
 await run('control:blockAds:on');await run('layout:4');await run('aiWidth:set','740');await run('zoom:set','135');
 const reopened=await new Store(f.directory).get(null);
 assert.equal(reopened.quadroPreferences.theme,'dark');assert.equal(reopened.quadroPreferences.locale,'en');assert.equal(reopened.testLanguage,'en');assert.equal(reopened.mouseAppearance.paneMode,'square');
 assert.equal(L.leaves(reopened.quadroPreferences.tree).length,4);assert.equal(reopened.quadroPreferences.slots.p1,'one');assert.equal(reopened.quadroPreferences.slots.p2,'two');
 assert.equal(reopened.quadroPreferences.aiWidth,740);assert.equal(reopened.mouseGlobalZoom,1.35);assert.deepEqual([...f.pageZoom.values()],[1.35,1.35]);
 assert.equal(reopened.mouseControlSettings.blockAds,true);assert.equal(reopened.mouseControlSettings.showFavicons,false);assert.equal(reopened.mouseControlSettings.desktopGestures,false);
 assert.deepEqual(reopened.unrelated,{keep:true});assert.deepEqual([...f.browser.tabs.keys()],['one','two']);
});

test('renderer rejects a room change while the native permission check is pending before setting mutation',async t=>{
 const f=await fixture(t);f.state.onCheck=async n=>{if(n===1)f.m.desktopId='other-room';};
 await f.run('control:blockAds:on');
 assert.equal(f.receipts.at(-1),false);assert.equal((await f.N.settings('state')).blockAds,false);
 assert.equal((await f.store.get(settings.KEY))[settings.KEY],undefined);
});

test('renderer never reports setting success after native application, language, disk or save-target failure',async t=>{
 const f=await fixture(t);
 f.state.applyFailure=true;await f.run('control:blockAds:on');assert.equal(f.receipts.at(-1),false);
 assert.equal((await f.N.settings('state')).applyFailed,true);assert.equal((await f.store.get(settings.KEY))[settings.KEY].applyFailed,undefined);
 f.state.applyFailure=false;await f.run('control:blockAds:off');assert.equal(f.receipts.at(-1),true);assert.equal((await f.N.settings('state')).applyFailed,undefined);
 f.state.nativeAppearanceFailure=true;await assert.rejects(f.run('theme:dark'),/Native theme failed/);assert.equal(f.receipts.at(-1),false);f.state.nativeAppearanceFailure=false;
 f.state.localeFailure=true;await assert.rejects(f.run('language:en'),/Language save failed/);assert.equal(f.receipts.at(-1),false);f.state.localeFailure=false;
 f.state.flushFailure=true;await assert.rejects(f.run('aiWidth:set','800'),/Disk write failed/);assert.equal(f.receipts.at(-1),false);f.state.flushFailure=false;
 f.state.rejectSave=true;await f.run('pane:square');assert.equal(f.receipts.at(-1),false);f.state.rejectSave=false;
 f.N.init=async()=>({preferences:{...f.desktopService.preferences(),aiWidth:240}});await f.run('aiWidth:set','700');assert.equal(f.receipts.at(-1),false);
});
