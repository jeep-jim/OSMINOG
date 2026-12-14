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
 const m=state.model={...desktopService.preferences(),ready:true,privateMode:false,switching:false,drag:null,theme:'light',appearance:{paneMode:'rounded',whiteTone:55},locale:'ru',tree:L.preset(2),slots:{p1:'one',p2:'two'},pinnedPanes:{},active:'p1',aiWidth:360,controlSettings:{},state:{tabs:pages.map(({id,lane,url})=>({id,lane,url}))}};
 const call=(channel,...args)=>handlers.get('mouse:'+channel)({trusted:true},...args);
 const N={platform:'darwin',save:(...args)=>call('save',...args),init:()=>call('init'),settings:(...args)=>call('settings',...args),zoom:(...args)=>call('zoom',...args),
  appearance:async()=>{if(state.nativeAppearanceFailure)throw Error('Native theme failed');},
  onboarding:async(action,{locale})=>{assert.equal(action,'set-language');if(state.localeFailure)throw Error('Language save failed');await store.set({testLanguage:locale});state.onboardingLocale=locale;},
  desktops:async(action,args)=>{
   if(action==='pin-pane'){state.pinArgs=copy(args);return call('desktops',action,args);}
   assert.equal(args.ticket,'fixture-ticket');
   if(action==='home-shell-take')return copy(state.command);
   if(action==='home-shell-check'){state.checks++;await state.onCheck?.(state.checks);return state.allowed;}
   if(action==='home-shell-finished'){receipts.push(args.ok);return;}
   throw Error('Unexpected shell operation: '+action);
  }
 };
 browser.mouseDesktops.homeShell={verify(ticket,id,detail){assert.equal(ticket,'fixture-ticket');assert.equal(id,state.command.id);assert.equal(detail.id,state.command.windowTarget.id);assert.equal(detail.pane,state.command.windowTarget.pane);if(!state.allowed)throw Error('Revoked');return true;}};
 const context={m,N,L,document,MouseHomeShell:commands,MouseChromeSurfaceSettings:require('./mouse/chrome-surface-settings.js'),MouseAppearance:{...A,apply:value=>A.apply(value,document.documentElement),update:(current,changes,options)=>A.update(current,changes,{...options,target:document.documentElement,storage:{setItem:(key,value)=>storage.set(key,value)}})},
  settingsUI:{sync(){}},roomSurfaceUI:null,chromeControls:null,toneUI:null,roomTabsUI:null,glassUI:{sync:async()=>{}},notebookUI:null,privateArtwork:()=>'',
  requestLayout(){},layoutNow:async()=>{},overlays:{sync:async()=>{}},applySide(){},renderTree(){},reconcile(){},save(){},setStatus:message=>events.push(['status',message]),clearTimeout,setTimeout,Date,
  tab:id=>m.state.tabs.find(row=>row.id===id),arrangement:null,endDrag(){},desktopUI:null,deskSwitch:Promise.resolve(),
  stateReceiver:{accept:value=>{m.state=value;return true;}},
  controlSettings:value=>{m.controlSettings=value;},setLocale:locale=>{m.locale=locale;document.documentElement.lang=locale;}
 };
 const preferences=()=>Object.fromEntries(['desktopId','theme','appearance','locale','tree','slots','pinnedPanes','active','aiWidth','aiId','aiOpen','tabOrder','aiSites','aiSessions'].map(key=>[key,m[key]]));context.prefs=preferences;
 context.MouseFlush=async()=>{state.flushes++;if(state.flushFailure&&state.flushes>1)throw Error('Disk write failed');if(state.rejectSave&&state.flushes>1)return false;return N.save(copy(preferences()));};
 const start=source.indexOf(' async function applyHomeShell('),end=source.indexOf('\n N.onActivateTab?.(',start);assert.ok(start>0&&end>start);
 const pinStart=source.indexOf(' async function pinPane('),pinEnd=source.indexOf('\n async function mutateDesktopTabs(',pinStart);
 vm.runInNewContext([line('setAppearance'),line('setTheme'),line('changeLayout'),line('split'),line('restorePane'),line('acceptDesktopResult'),source.slice(pinStart,pinEnd),source.slice(start,end),'globalThis.applyCommand=applyHomeShell;'].join('\n'),context);
 const run=async(id,value='',proof={})=>{state.command={...commands.request(id,value),...proof};state.checks=0;state.flushes=0;return context.applyCommand({ticket:'fixture-ticket',from:m.desktopId});};
 return{...state,state,m,N,run,store,directory,events,receipts,pageZoom,browser,document,desktopService,context};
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

test('advanced shell commands accept exact safe schemas and reject arbitrary fields, ranges and native operation aliases',async()=>{
 const seen=[],api=Object.fromEntries(['tone','surface','window','ai','document','notebook','capture','inputLanguage','panel'].map(name=>[name,async(...args)=>{seen.push([name,...args]);return true;}]));
 const pairs=[['tone:set',{theme:'glass',whiteTone:77,blackTemperature:-20}],['tone:preset',{theme:'dark',family:'white',preset:'warm'}],
  ['surface:set',{theme:'light',surface:'top',mode:'gradient',color:'#112233',endColor:'#445566',opacity:70,angle:90,glass:true}],
  ['surface:preset',{theme:'dark',surface:'all',preset:'lavender'}],['capture:region',[0,0,50,100]],
  ['capture:draw',{tool:'text',points:[[10,20]],text:'Подпись\nВторая строка',font:24,color:'#ffffff'}]];
 for(const [id,value]of pairs)assert.equal(await commands.apply({id,value:JSON.stringify(value)},api),true);
 for(const [id,value]of [['input-language:select','Русская'],['window:pin',''],['ai:show',''],['document:open',''],['notebook:rename','План'],['notebook:replace','Новый\nтекст'],['notebook:copy',''],['capture:tool','rect'],['capture:copy','']])assert.equal(await commands.apply({id,value},api),true);
 assert.deepEqual(seen[0],['tone','set',pairs[0][1]]);assert.deepEqual(seen[3],['surface','preset',pairs[3][1]]);
 assert.deepEqual(seen.at(-1),['capture','copy','']);
 for(const [id,value]of [
  ['tone:set',{theme:'dark',blackTone:-1}],['tone:set',{theme:'dark',whiteTemperature:101}],['tone:set',{theme:'system',whiteTone:55}],['tone:set',{theme:'dark',homeAccess:true}],
  ['tone:preset',{theme:'dark',family:'constructor',preset:'warm'}],['tone:preset',{theme:'glass',family:'black',preset:'pure'}],
  ['surface:set',{theme:'dark',surface:'workspace',glass:true}],['surface:set',{theme:'dark',surface:'top',color:'url(secret)'}],['surface:set',{theme:'dark',surface:'top',opacity:101}],
  ['surface:set',{theme:'dark',surface:'top',angle:360}],['surface:set',{theme:'dark',surface:'top',appearance:{}}],['surface:preset',{theme:'light',surface:'all',preset:'forest'}],
  ['capture:region',[50,0,51,100]],['capture:draw',{tool:'text',points:[[1,1]],text:'bad\u0000text'}],['capture:draw',{tool:'rect',points:[[0,0],[100,100]],path:'/tmp/file'}],
  ['capture:draw',{tool:'line',points:[[0,0],[1,1]],width:17}],['capture:draw',{tool:'text',points:[[1,1],[2,2]],text:'text'}]
 ])assert.throws(()=>commands.request(id,JSON.stringify(value)),id+' '+JSON.stringify(value));
 for(const id of ['window:close-app','capture:eval','notebook:read-all','inputLanguage:accept','document:execute'])assert.throws(()=>commands.request(id,''));
 for(const id of ['notebook:copy','notebook:export-md','notebook:export-txt','capture:copy','capture:save','document:open']){
  const entry=commands.catalogue.find(row=>row.id===id);assert.ok(['native_file','native_clipboard'].includes(entry.action));
  const lease=require('./mouse-home-session.cjs').createSession({control:true,mode:'session'});lease.start();assert.equal(lease.allows('apply_setting'),true);assert.equal(lease.allows(entry.action),false);
 }
});

test('advanced tone and panel settings preserve other themes and durably read back exact colors, gradients and presets',async t=>{
 const f=await fixture(t),run=async(id,value)=>{await f.run(id,JSON.stringify(value));assert.equal(f.receipts.at(-1),true,id);};
 const oldLight=A.toneSettings(f.m.appearance,'light');
 await run('tone:set',{theme:'dark',whiteTone:76,blackTemperature:-27});
 assert.deepEqual(A.toneSettings(f.m.appearance,'light'),oldLight);
 await run('tone:preset',{theme:'glass',family:'black',preset:'warm'});
 assert.equal(A.toneSettings(f.m.appearance,'glass').blackTemperature,75);assert.equal(A.toneSettings(f.m.appearance,'dark').whiteTone,76);
 await run('surface:set',{theme:'dark',surface:'top',mode:'gradient',color:'#123456',endColor:'#654321',angle:234,opacity:81,glass:true});
 await run('surface:preset',{theme:'light',surface:'all',preset:'lavender'});
 await run('surface:preset',{theme:'dark',surface:'bottom',preset:'forest'});
 const saved=(await new Store(f.directory).get('mouseAppearance')).mouseAppearance;
 assert.deepEqual(saved.surfaces.dark.top,{mode:'gradient',color:'#123456',endColor:'#654321',angle:234,opacity:81});
 assert.equal(saved.surfaces.dark.bottom.color,'#1E5148');assert.deepEqual(saved.surfaces.light,require('./mouse/chrome-surface-settings.js').lavenderSurfaces('light'));
 assert.equal(saved.glass.top,true);assert.equal(saved.glass.bottom,false);assert.equal(A.toneSettings(saved,'dark').whiteTone,76);
 await run('surface:preset',{theme:'dark',surface:'top',preset:'standard'});assert.equal(f.m.appearance.surfaces.dark.top,undefined);assert.equal(f.m.appearance.surfaces.dark.bottom.color,'#1E5148');
 await run('tone:preset',{theme:'dark',family:'white',preset:'reset'});assert.equal(A.toneSettings(f.m.appearance,'dark').whiteTone,55);assert.equal(A.toneSettings(f.m.appearance,'dark').blackTemperature,-27);
});

test('shell delegates file, clipboard, notebook and capture operations with their authoritative target and ticket',async t=>{
 const f=await fixture(t),seen=[];
 f.context.notebookUI={homeAction:async(kind,value,options)=>{seen.push({kind,value,options});assert.equal(await options.check(),true);return true;}};
 f.context.capture={homeAction:async(kind,value,options)=>{seen.push({kind,value,options});assert.equal(await options.check(),true);return true;}};
 // The native bridge attaches target identities after request validation.
 const run=async(id,targetKey,target,value='')=>{f.state.command={...commands.request(id,value),[targetKey]:target};await f.context.applyCommand({ticket:'fixture-ticket',from:f.m.desktopId});assert.equal(f.receipts.at(-1),true);};
 await run('notebook:export-md','noteTarget',{id:'owned',revision:3,version:1});
 await run('capture:save','captureTarget',{session:4,revision:2,width:800,height:600});
 assert.equal(seen[0].options.ticket,'fixture-ticket');assert.deepEqual(copy(seen[0].options.target),{id:'owned',revision:3,version:1});
 assert.equal(seen[1].options.ticket,'fixture-ticket');assert.deepEqual(copy(seen[1].options.target),{session:4,revision:2,width:800,height:600});
});

test('window commands retain the approved source pane while another pane is active and read back durable pins and splits',async t=>{
 const f=await fixture(t),windowTarget={id:'one',desk:f.m.desktopId,pane:'p1'},native=[];
 f.m.active='p2';f.N.window=async(action,args)=>{native.push([action,copy(args)]);};
 f.N.library=async(action,args)=>{native.push([action,copy(args)]);return{url:f.context.tab(args.id).url};};
 const run=async id=>{await f.run(id,'',{windowTarget});assert.equal(f.receipts.at(-1),true,id);};
 await run('window:pin');
 assert.deepEqual(copy(f.m.pinnedPanes),{p1:'one'});assert.equal(f.m.active,'p2');
 assert.equal(f.state.pinArgs.id,'one');assert.equal(f.state.pinArgs.pane,'p1');assert.deepEqual(f.state.pinArgs.homeShell,{ticket:'fixture-ticket'});
 assert.deepEqual((await new Store(f.directory).get(desktops.KEY))[desktops.KEY].items.find(row=>row.id===f.m.desktopId).layout.pinnedPanes,{p1:'one'});
 await run('window:unpin');assert.deepEqual(copy(f.m.pinnedPanes),{});
 await run('window:fullscreen');assert.equal(f.m.focusPane,'p1');assert.equal(f.m.active,'p1');
 assert.deepEqual(native.at(-1),['pane-fullscreen',{homeShell:{ticket:'fixture-ticket'},id:'one',pane:'p1'}]);
 await run('window:restore');assert.equal(f.m.focusPane,'');
 f.m.active='p2';await run('window:bookmark');assert.deepEqual(native.at(-1),['bookmark',{id:'one',homeShell:{ticket:'fixture-ticket'}}]);
 await run('window:split-x');assert.equal(L.leaves(f.m.tree).length,3);assert.equal(f.m.slots.p1,'one');assert.equal(f.m.slots.p2,'two');assert.equal(Object.values(f.m.slots).filter(value=>value==='').length,1);
 const saved=(await new Store(f.directory).get(desktops.KEY))[desktops.KEY].items.find(row=>row.id===f.m.desktopId).layout;
 assert.deepEqual(saved.tree,copy(f.m.tree));for(const id of L.leaves(f.m.tree))assert.equal(saved.slots[id]||'',f.m.slots[id]||'');assert.deepEqual([...f.browser.tabs.keys()],['one','two']);
});

test('window commands reject a changed pane before mutation and never acknowledge a target that changed during native input',async t=>{
 const f=await fixture(t),windowTarget={id:'one',desk:f.m.desktopId,pane:'p1'},native=[];
 f.N.window=async(action,args)=>{native.push([action,copy(args)]);f.m.slots={p1:'two',p2:'one'};};
 f.state.onCheck=async n=>{if(n===1)f.m.slots={p1:'two',p2:'one'};};
 await f.run('window:fullscreen','',{windowTarget});assert.equal(f.receipts.at(-1),false);assert.deepEqual(native,[]);
 f.state.onCheck=null;f.m.slots={p1:'one',p2:'two'};
 await f.run('window:fullscreen','',{windowTarget});assert.equal(f.receipts.at(-1),false);assert.equal(native.length,1);
 await f.run('window:bookmark','',{windowTarget:{...windowTarget,id:'two',pane:'p2'}});assert.equal(f.receipts.at(-1),false);
});

test('blank split refuses pinned and twelve-pane limits and cannot acknowledge a no-op implementation',async t=>{
 const f=await fixture(t),windowTarget={id:'one',desk:f.m.desktopId,pane:'p1'};
 await f.run('window:pin','',{windowTarget});assert.equal(f.receipts.at(-1),true);
 let before=JSON.stringify(f.m.tree);await f.run('window:split-x','',{windowTarget});assert.equal(f.receipts.at(-1),false);assert.equal(JSON.stringify(f.m.tree),before);
 await f.run('window:unpin','',{windowTarget});assert.equal(f.receipts.at(-1),true);
 const split=f.context.split;f.context.split=()=>{};await f.run('window:split-x','',{windowTarget});assert.equal(f.receipts.at(-1),false);f.context.split=split;
 await f.run('layout:12');assert.equal(f.receipts.at(-1),true);before=JSON.stringify(f.m.tree);
 await f.run('window:split-y','',{windowTarget});assert.equal(f.receipts.at(-1),false);assert.equal(JSON.stringify(f.m.tree),before);assert.equal(L.leaves(f.m.tree).length,12);
});

test('reopen cannot create a tab after Stop during preview capture and forwards the native ticket when still allowed',async t=>{
 const f=await fixture(t),calls=[];f.m.state.desktopId=f.m.desktopId;f.m.state.snapshot={epoch:1};
 const start=source.indexOf(' async function openPage('),end=source.indexOf('\n async function navigateStart(',start);
 Object.assign(f.context,{rememberClassicPreview:async()=>{f.state.allowed=false;},MouseRoomTabs:{newPlacement:()=>null},$ :()=>({getBoundingClientRect:()=>({width:1000,height:600})}),showClassic:async id=>{f.m.classicTabId=id;return true;}});
 vm.runInNewContext(source.slice(start,end),f.context);
 f.N.library=async()=>({url:'https://reopened.fixture/'});
 f.N.browser=async(action,args)=>{calls.push([action,copy(args)]);if(action==='open'){f.m.state.tabs.push({id:'new-fixture',lane:'main',url:args.url});return{id:'new-fixture'};}if(action==='state')return f.m.state;throw Error(action);};
 f.context.stateReceiver.refresh=(state,desk)=>state.desktopId===desk;
 await f.run('window:reopen');assert.equal(f.receipts.at(-1),false);assert.deepEqual(calls,[]);
 f.state.allowed=true;f.context.rememberClassicPreview=async()=>{};await f.run('window:reopen');assert.equal(f.receipts.at(-1),true);
 assert.deepEqual(calls[0],['open',{url:'https://reopened.fixture/',lane:'main',homeShell:{ticket:'fixture-ticket'}}]);assert.equal(f.m.classicTabId,'new-fixture');
});

test('close panels waits for native layout dismissal and verifies every newly exposed dialog is closed',async t=>{
 const f=await fixture(t),document=require('./testfixtures/mouse-account-dom.cjs')();
 document.body.innerHTML='<dialog id="start-settings-dialog" open></dialog><dialog id="temperature-panel" open></dialog><dialog id="input-language-menu" open></dialog><dialog id="mouse-voice-home" open></dialog><button id="layout-menu-button" aria-expanded="true"></button>';
 const empty={close(){},isOpen:()=>false};let captured=true,closed;
 Object.assign(f.context,{$:selector=>document.querySelector(selector),settingsUI:empty,browsing:empty,flashUI:empty,desktopUI:{isOpen:false,close:async()=>{}},notebookUI:{minimize:async()=>{},isOpen:()=>false},
  toneUI:{close:()=>document.querySelector('#temperature-panel').close()},inputLanguageUI:{close:async()=>document.querySelector('#input-language-menu').close()},zoomUI:null,capture:{isOpen:()=>captured,cancel:()=>{captured=false;}}});
 f.N.contextMenu=async args=>{closed=copy(args);document.querySelector('#layout-menu-button').setAttribute('aria-expanded','false');return{closed:true};};
 await f.run('panel:close');assert.equal(f.receipts.at(-1),true);assert.deepEqual(closed,{kind:'home-close',homeShell:{ticket:'fixture-ticket'}});assert.equal(document.querySelectorAll('dialog[open]').length,0);
 document.querySelector('#input-language-menu').show();f.context.inputLanguageUI.close=async()=>{};await f.run('panel:close');assert.equal(f.receipts.at(-1),false);
});

test('Stop during the first awaited panel close prevents every subsequent UI effect',async t=>{
 const f=await fixture(t),effects=[];let enter,release;
 const entered=new Promise(resolve=>{enter=resolve;}),paused=new Promise(resolve=>{release=resolve;});
 Object.assign(f.context,{settingsUI:{close:()=>effects.push('settings')},browsing:{close:()=>effects.push('library')},flashUI:{close:()=>effects.push('flash')},
  desktopUI:{close:async()=>{effects.push('desktop');enter();await paused;}},notebookUI:{minimize:async()=>effects.push('notebook')},
  roomTabsUI:{close:()=>effects.push('room-tabs')},toneUI:{close:()=>effects.push('tone')},zoomUI:{close:async()=>effects.push('zoom')},inputLanguageUI:{close:async()=>effects.push('input-language')},
  $:id=>({open:true,close:()=>effects.push(id),getAttribute:()=> 'true'}),capture:{isOpen:()=>true,cancel:()=>effects.push('capture')}});
 f.N.contextMenu=async()=>{effects.push('native-menu');return{closed:true};};
 const work=f.run('panel:close');await entered;f.state.allowed=false;release();await work;
 assert.equal(f.receipts.at(-1),false);assert.deepEqual(effects,['settings','library','flash','desktop']);
});

test('close acknowledgement waits for overlay and native layout acknowledgements and rechecks Stop at both boundaries',async t=>{
 for(const mode of ['ready','stop-overlay','stop-layout','layout-error']){
  const f=await fixture(t),document=require('./testfixtures/mouse-account-dom.cjs')(),effects=[];
  document.body.innerHTML='<button id="layout-menu-button" aria-expanded="false"></button>';
  const empty={close(){},isOpen:()=>false};
  let overlayEntered,overlayRelease,layoutEntered,layoutRelease,nativeVisible=false;
  const enteringOverlay=new Promise(resolve=>{overlayEntered=resolve;}),pendingOverlay=new Promise(resolve=>{overlayRelease=resolve;});
  const enteringLayout=new Promise(resolve=>{layoutEntered=resolve;}),pendingLayout=new Promise(resolve=>{layoutRelease=resolve;});
  Object.assign(f.context,{$:selector=>document.querySelector(selector),settingsUI:empty,browsing:empty,flashUI:empty,
   desktopUI:{isOpen:false,close:async()=>{}},zoomUI:null,inputLanguageUI:null,capture:{isOpen:()=>false},
   overlays:{sync:async()=>{effects.push('overlay');overlayEntered();await pendingOverlay;}},
   layoutNow:async()=>{effects.push('layout');layoutEntered();await pendingLayout;if(mode==='layout-error')throw Error('Native layout failed');nativeVisible=true;}});
  const work=f.run('panel:close');work.catch(()=>{});
  await Promise.race([enteringOverlay,work.then(()=>assert.fail('Close returned before overlay acknowledgement'))]);
  assert.deepEqual(f.receipts,[]);assert.equal(nativeVisible,false);assert.deepEqual(effects,['overlay']);
  if(mode==='stop-overlay')f.state.allowed=false;
  overlayRelease();
  if(mode==='stop-overlay'){
   await work;assert.deepEqual(f.receipts,[false]);assert.deepEqual(effects,['overlay']);continue;
  }
  await Promise.race([enteringLayout,work.then(()=>assert.fail('Close returned before native layout acknowledgement'))]);
  assert.deepEqual(f.receipts,[]);assert.equal(nativeVisible,false);
  if(mode==='stop-layout')f.state.allowed=false;
  layoutRelease();
  if(mode==='layout-error'){await assert.rejects(work,/Native layout failed/);assert.equal(nativeVisible,false);}
  else await work;
  assert.deepEqual(f.receipts,[mode==='ready']);
  assert.deepEqual(effects,['overlay','layout']);
 }
});

async function inputFixture(){
 const document=require('./testfixtures/mouse-account-dom.cjs')(),stored=[],commands=[],model={locale:'ru',privateMode:false},state={allowed:true,currentId:'us',layouts:[{id:'us',label:'English',language:'en-US'},{id:'ru',label:'Русская',language:'ru-RU'}]};
 document.body.innerHTML='<button id="input-language-button"></button><button id="input-language-more"></button>';document.addEventListener=()=>{};
 const context={document,window:{addEventListener(){}},innerWidth:1200,innerHeight:800,localStorage:{getItem(){return '';},setItem:(...args)=>stored.push(args)}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse/input-language-ui.js'),'utf8'),context);
 const N={platform:'darwin',inputLanguage:async(action,args)=>{commands.push([action,copy(args)]);await state.beforeNative?.(action);if(action==='select'&&!state.noSwitch)state.currentId=args.id;return{available:true,currentId:state.currentId,layouts:copy(state.layouts),ok:true};}};
 const ui=context.createMouseInputLanguageUI({N,model,layout(){},status(){},beforeOpen:async()=>state.beforeOpen?.()});await new Promise(setImmediate);
 return{ui,document,stored,commands,model,state,options:{check:async()=>state.allowed,ticket:'fixture-ticket'}};
}

test('actual input-language UI opens once, selects an exact installed layout with its ticket and rejects ambiguity, cancellation and false success',async()=>{
 const f=await inputFixture();assert.equal(await f.ui.homeAction('open','',f.options),true);assert.equal(await f.ui.homeAction('open','',f.options),true);
 assert.equal(f.document.querySelector('#input-language-menu').open,true);
 assert.equal(await f.ui.homeAction('select','ru',f.options),true);
 assert.deepEqual(f.commands.find(row=>row[0]==='select'),['select',{id:'ru',homeShell:{ticket:'fixture-ticket'}}]);
 assert.equal(f.ui.state.currentId,'ru');assert.equal(f.document.querySelector('#input-language-menu').hidden,true);assert.equal(f.model.locale,'ru');assert.deepEqual(f.stored,[['mousePreferredInputLayout','ru']]);
 f.state.layouts.push({id:'uk',label:'British',language:'en-GB'});const before=f.commands.filter(row=>row[0]==='select').length;
 assert.equal(await f.ui.homeAction('select','en',f.options),false);assert.equal(f.commands.filter(row=>row[0]==='select').length,before);
 f.state.noSwitch=true;assert.equal(await f.ui.homeAction('select','English',f.options),false);assert.equal(f.ui.state.currentId,'ru');
 f.state.beforeNative=async action=>{if(action==='state')f.state.allowed=false;};
 assert.equal(await f.ui.homeAction('select','Русская',f.options),false);assert.equal(f.commands.filter(row=>row[0]==='select').length,before+1);
 f.state.allowed=true;f.state.beforeNative=null;f.state.beforeOpen=()=>{f.state.allowed=false;};
 assert.equal(await f.ui.homeAction('open','',f.options),false);assert.equal(f.document.querySelector('#input-language-menu').hidden,true);
});

test('document UI waits for actual selected and loaded document and refuses cancelled activation or a revoked dialog result',async()=>{
 const document=require('./testfixtures/mouse-account-dom.cjs')(),calls=[],state={allowed:true,selected:'',accepted:true},info={id:'document-one',name:'Owned fixture.txt',kind:'text',revision:0};
 document.body.innerHTML='<div id="settings-document-actions"></div>';document.addEventListener=()=>{};document.createTextNode=data=>({nodeType:3,data,children:[],parentElement:null});
 const context={document,TextDecoder,setTimeout,clearTimeout};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse/documents.js'),'utf8'),context);
 const ui=context.createMouseDocumentsUI({N:{platform:'darwin',documents:async(action,args)=>{calls.push([action,copy(args)]);if(action==='state')return{documents:[]};if(action==='open'){await state.onOpen?.();return info;}if(action==='read')return{...info,bytes:Buffer.from('Owned read-only document')};throw Error(action);}},active:()=>state.selected,activate:async(id,pin)=>{assert.equal(pin.desktopId,'room');if(state.accepted)state.selected=id;return state.accepted;},status(){}});
 await new Promise(setImmediate);const options={ticket:'fixture-ticket',check:async()=>state.allowed,context:{desktopId:'room',private:false}};
 assert.equal((await ui.openFile(options)).id,info.id);assert.equal(ui.records.get(info.id).host.querySelector('textarea').value,'Owned read-only document');
 assert.deepEqual(calls.find(row=>row[0]==='open'),['open',{homeShell:{ticket:'fixture-ticket'}}]);
 state.accepted=false;state.selected='other';assert.equal(await ui.openFile(options),undefined);
 state.onOpen=()=>{state.allowed=false;};const reads=calls.filter(row=>row[0]==='read').length;assert.equal(await ui.openFile(options),undefined);assert.equal(calls.filter(row=>row[0]==='read').length,reads);
});
