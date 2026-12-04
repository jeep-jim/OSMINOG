'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {DesktopBank}=require('./mouse-desktops.cjs'),L=require('./mouse/layout.js');
test('58 profile reconciliation removes retired phone pane IDs without resetting rooms, live tabs, documents, pins or history',()=>{
 const phone='port-00112233-4455-6677-8899-aabbccddeeff',live=[{id:'web',url:'https://signed-in.example/profile',lane:'main'},{id:'doc',documentId:'document-1',internal:true,lane:'main'},{id:'other-room',url:'https://example.test/',lane:'main'},{id:'ai',url:'https://chat.example/',lane:'side'}],originals=structuredClone(live);
 const layout={tree:L.preset(3),slots:{p1:'web',p2:phone,p3:'doc'},pinnedPanes:{p1:'web',p2:phone},active:'p1',tabOrder:['web',phone,'doc','ai'],aiOpen:true,aiId:'ai',aiWidth:460,aiSessions:{'https://chat.example/':'ai'},presetTabs:{trader:['web',phone,'doc']}};
 const old={schema:2,active:'desk-3',members:{web:'desk-3',doc:'desk-3',ai:'desk-3',[phone]:'desk-3','other-room':'desk-1'},items:[{id:'desk-1',name:'Films',layout:{tree:L.preset(1),slots:{p1:'other-room'},active:'p1',tabOrder:['other-room']}},{id:'desk-3',name:'Work',layout,history:{schema:1,current:{id:'current',reason:'port-show',createdAt:10},past:[{id:'before',reason:'layout',createdAt:1,layout:{...layout,tree:L.preset(4)}}],future:[]}}]};
 const bank=new DesktopBank(old,{theme:'dark',locale:'en',flashWidth:600,libraryWidth:380});bank.reconcile(live);
 assert.equal(bank.active,'desk-3');assert.equal(bank.current().name,'Work');assert.equal(bank.items.find(d=>d.id==='desk-1').name,'Films');assert.equal(bank.members[phone],undefined);assert.equal(bank.members['other-room'],'desk-1');
 const prefs=bank.preferences();assert.deepEqual(prefs.tree,layout.tree);assert.deepEqual(prefs.slots,{p1:'web',p3:'doc'});assert.deepEqual(prefs.pinnedPanes,{p1:'web'});assert.deepEqual(prefs.tabOrder,['web','doc','ai']);assert.deepEqual(prefs.aiSessions,layout.aiSessions);assert.equal(prefs.aiId,'ai');assert.equal(prefs.flashWidth,600);assert.equal(prefs.theme,'dark');
 assert.ok(!JSON.stringify(bank.snapshot()).includes(phone));assert.equal(bank.historyState().canUndo,true);
 // Existing pins continue to protect geometry. A later explicit unpin lets
 // the owner restore the retained layout history with no retired phone ID.
 bank.pinPane('p1',false,'web');bank.stepHistory('undo',live);assert.equal(L.leaves(bank.preferences().tree).length,4);assert.ok(!JSON.stringify(bank.snapshot()).includes(phone));assert.deepEqual(live,originals);
 const restored=new DesktopBank(bank.snapshot(),bank.preferences());restored.reconcile(live);assert.equal(restored.members.web,'desk-3');assert.equal(restored.members.doc,'desk-3');assert.equal(restored.members.ai,'desk-3');assert.equal(restored.preferences().flashWidth,600);
});
test('Mac entry opens only the new Home Port while retired device/TV controls and runtime stay absent',()=>{
 const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8'),main=read('mouse-main.cjs'),preload=read('mouse-preload.cjs'),html=read('mouse/index.html'),browser=read('mouse/browser.js');
 const portRequires=[...main.matchAll(/require\(['"](\.\/mouse-port[^'"]+)['"]\)/g)].map(match=>match[1]);assert.deepEqual(portRequires,['./mouse-port-home.cjs']);
 assert.doesNotMatch(main,/allow-loopback-in-peer-connection|\bportBridge\b/);assert.doesNotMatch(preload,/mouse:port|onPort|portDropFiles/);assert.doesNotMatch(html,/port-ui\.js|port-session\.js|port-android\.js|port-webrtc\.js|port-bridge\.js|port-data\.js/);assert.doesNotMatch(browser,/createMousePort|portSidebarId|\.portId/);
 assert.match(html,/id="port-button"/);assert.match(preload,/mouse:open-port/);
 assert.doesNotMatch(main,/MouseTvService|\btvService\b|mouse:tv|send\(['"]port['"]\)/);assert.doesNotMatch(preload,/mouse:tv|onTv/);assert.doesNotMatch(html,/tv-ui\.js|tv\.css|id="tv-(?:button|dialog|send-current)"/);assert.doesNotMatch(browser,/createMouseTvUI|\btvUI\b/);assert.match(main,/mouse-flash/);assert.match(main,/mouse-desktops/);assert.match(main,/'Trader OS'/);assert.match(main,/mouse-global-capture/);assert.match(main,/mouse-local-captures/);
});
test('659 packaging admits only the new Home Port pair and excludes retired device/TV dependencies',()=>{
 const build=require('./mouse659-build.cjs');assert.equal(build.extraMetadata.version,'6.0.59');assert.equal(build.mac.extraResources.some(x=>x.to==='port-tools'),false);assert.deepEqual(build.files.filter(x=>x.startsWith('mouse-port')||x.startsWith('mouse-tv')),['mouse-port-home.cjs','mouse-port-home-preload.cjs']);assert.equal(build.mac.extendInfo.NSBonjourServices,undefined);assert.doesNotMatch(build.mac.extendInfo.NSLocalNetworkUsageDescription,/Mouse TV|Порт|телефон/);
 for(const item of ['!mouse/port-*.js','!mouse/port*.css','!mouse/port-vendor/**/*','!mouse-tv*.cjs','!mouse/tv*.js','!mouse/tv*.css'])assert.ok(build.files.includes(item));
 assert.ok(build.files.includes('mouse-flash*.cjs'));assert.ok(build.files.includes('mouse-screen-capture.node'));assert.doesNotMatch(build.afterPack.toString(),/adb|scrcpy|codesign/);
});

test('actual preload retains browser/Flash and exposes only the new Mac Home Port entry',()=>{
 const vm=require('node:vm'),source=fs.readFileSync(path.join(__dirname,'mouse-preload.cjs'),'utf8');
 for(const platform of ['darwin','win32']){
  let exposed;const calls=[],electron={contextBridge:{exposeInMainWorld:(name,value)=>{assert.equal(name,'MouseNative');exposed=value;}},ipcRenderer:{on(){},removeListener(){},invoke:(...args)=>{calls.push(args);return Promise.resolve({ok:true});}}};
  vm.runInNewContext(source,{require:name=>{assert.equal(name,'electron');return electron;},process:{isMainFrame:true,platform,arch:'arm64',argv:[]}});
  assert.ok(exposed);for(const key of ['tv','onTv','port','onPort','portDropFiles'])assert.equal(exposed[key],undefined);
  for(const key of ['openFlash','flashPanel','homeShare','browser','settings','privacy'])assert.equal(typeof exposed[key],'function');
  if(platform==='darwin'){assert.equal(typeof exposed.openPort,'function');exposed.openPort();assert.deepEqual(calls,[['mouse:open-port']]);}
  else assert.equal(exposed.openPort,undefined);
 }
});
