'use strict';
// Portable dependency regression. Actual product constructors and installed
// helper bodies execute; DOM/layout/User32 delivery remain controlled hosts.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),zlib=require('node:zlib'),Module=require('node:module');
const root=path.resolve(process.argv[2]),desktop=path.join(root,'desktop'),scope65={platform:'win32',version:'6.0.65'},scope64={platform:'win32',version:'6.0.64'},results=[],inputs=new Map(),counterexamples=[];
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex'),copy=value=>structuredClone(value);
function source(name){const file=path.join(root,name),bytes=fs.readFileSync(file);inputs.set(name,{bytes:bytes.length,sha256:sha(bytes)});return bytes.toString('utf8');}
const noTest=()=>{};for(const key of ['skip','todo','only','before','after','beforeEach','afterEach'])noTest[key]=noTest;
function modifyFunction(text,name,changes){
 const expression=new RegExp('(?:async )?function '+name+'\\('),match=expression.exec(text);assert.ok(match,'existing controlled fixture '+name);
 const end=text.indexOf('\n}',match.index)+2;assert.ok(end>match.index);const original=text.slice(match.index,end);let next=original;
 for(const [before,after,count=1]of changes){assert.equal(next.split(before).length-1,count,'bounded fixture identity adaptation '+name);next=next.split(before).join(after);}
 return text.slice(0,match.index)+next+text.slice(end);
}
function host(name,exports,transforms=[]){
 const file=path.join(desktop,name),owned=Module.createRequire(file);let text=source('desktop/'+name);
 for(const [fn,changes]of transforms)text=modifyFunction(text,fn,changes);
 const load=id=>id==='node:test'?noTest:owned(id);load.resolve=owned.resolve;
 return new Function('require','module','exports','__filename','__dirname',text+'\nreturn {'+exports.join(',')+'};')(load,{exports:{}},{},file,desktop);
}
function original(name){const record=OLD[name];assert.ok(record,'closed original helper');const bytes=zlib.gunzipSync(Buffer.from(record.gzip,'base64'));assert.equal(bytes.length,record.bytes);assert.equal(sha(bytes),record.sha256);return bytes.toString('utf8');}
function proof(name,old=false){
 const file=path.join(desktop,name),owned=Module.createRequire(file),text=old?original(name):source('desktop/'+name),module={exports:{}};
 const load=id=>id==='electron'?{}:['./mouse-631-smoke-helpers.cjs','./mouse-633-smoke-helpers.cjs'].includes(id)?{sha256:sha,sleep:async()=>{}}:owned(id);load.resolve=owned.resolve;
 new Function('require','module','exports','__dirname','__filename',text)(load,module,module.exports,desktop,file);return module.exports;
}
function oldRefusal(name,fn,check){let caught;try{fn();}catch(error){caught=error;}assert.ok(caught,'Exact original must refuse '+name);if(check)assert.ok(check(caught),name+' must fail at the intended old predicate: '+caught.message);counterexamples.push({name,message:String(caught.message).slice(0,400)});}
async function oldReject(name,fn,check){let caught;try{await fn();}catch(error){caught=error;}assert.ok(caught,'Exact original must refuse '+name);if(check)assert.ok(check(caught),name+' must fail at the intended old predicate: '+caught.message);counterexamples.push({name,message:String(caught.message).slice(0,400)});}
async function owned(fn){const callbacks=[];let error;try{return await fn({after:callback=>callbacks.push(callback)});}catch(e){error=e;throw e;}finally{for(const callback of callbacks.reverse())try{await callback();}catch(e){if(!error)throw e;}}}
async function group(name,fn){const start=Date.now();const value=await fn();results.push({name,status:'PASS',elapsedMs:Date.now()-start,...value});}

async function searchGroup(){
 const h=host('mouse-659-home-rooms.test.cjs',['currentSearchPickerFixture','currentSearchOracles'],[['currentSearchPickerFixture',[["getVersion:()=> '6.0.64'","getVersion:()=> renderer.version"]]]]);
 const f=await h.currentSearchPickerFixture({renderer:scope65}),now=await f.installed(),old=proof('mouse-625-search-smoke.cjs',true);
 assert.equal(now.facts.currentWindows65Pickers.length,1);assert.equal(Object.hasOwn(now.facts,'currentWindows64Pickers'),false);assert.deepEqual(now.facts.search,{});
 oldRefusal('625 exact65 falls into old four-provider inventory',()=>old.assertSearchPicker(now.state,scope65,f.state()),e=>e.code==='ERR_ASSERTION'&&e.expected.length===4&&e.actual.length===12);
 let refused=0;for(const change of [v=>v.values.pop(),v=>[v.values[0],v.values[1]]=[v.values[1],v.values[0]],v=>v.options[0].name='Wrong',v=>v.options[0].disabled=true,v=>v.options[0].selected='false',v=>v.renderer.version='6.0.64',v=>delete v.renderer,v=>v.focused='foreign']){const bad=copy(now.state);change(bad);assert.throws(()=>f.api.assertSearchPicker(bad,scope65,f.state()));refused++;}
 for(const identity of [{platform:'darwin',version:'6.0.65'},{platform:'win32',version:'6.0.650'},{platform:'win32',version:undefined}]){Object.assign(f.N,identity);await assert.rejects(()=>f.read(),/renderer/);refused++;}Object.assign(f.N,scope65);
 f.picker.dispatch('keydown',{key:'End',preventDefault(){}});assert.equal(f.document.activeElement.dataset.searchEngine,'yahoo-jp');await f.document.activeElement.onclick();await f.open();await f.installed();
 const query='Mouse65 чай & / ? #';for(const [id,,home,prefix]of h.currentSearchOracles){assert.equal(f.Search.resolve(query,id),prefix+encodeURIComponent(query));assert.equal(f.Search.resolve('',id),home);}
 assert.deepEqual(f.Search.SYNC_ENGINES,['google','bing','duckduckgo','yandex']);
 const privateUI=await h.currentSearchPickerFixture({privateMode:true,initialEngine:'bing',renderer:scope65});await privateUI.installed();await privateUI.document.querySelector('[data-search-engine="duckduckgo"]').onclick();assert.deepEqual(privateUI.writes,[]);
 const retained=await h.currentSearchPickerFixture({renderer:scope64}),same=await retained.installed();assert.equal(same.facts.currentWindows64Pickers.length,1);old.assertSearchPicker(same.state,scope64,retained.state());
 for(const scope of [undefined,{platform:'darwin',version:'6.0.65'},{platform:'win32',version:'6.0.650'}]){assert.equal(f.api.isCurrentSearchOwner(scope),false);assert.throws(()=>f.api.assertSearchPicker(now.state,scope,f.state()));}
 return{providers:12,privateWrites:0,refusals:refused,nativeSearchCapturesChanged:false};
}

async function menuGroup(){return owned(async t=>{
 const h=host('mouse-context-menu.test.cjs',['retainedMenuFixture'],[['retainedMenuFixture',[["const scope={platform,version:'6.0.64'};","const scope={platform,version:'6.0.65'};"]]]]),guest=proof('mouse-633-context-smoke.cjs'),layout=proof('mouse-635-layout-smoke.cjs'),oldGuest=proof('mouse-633-context-smoke.cjs',true),oldLayout=proof('mouse-635-layout-smoke.cjs',true),f=await h.retainedMenuFixture(t),row=f.guest();
 guest.assertGuestMenu(row.items,row.controls,scope65);assert.equal(row.items.length,13);assert.equal(row.items[8].submenu.length,10);
 oldRefusal('633 exact65 falls into old guest prefix',()=>oldGuest.assertGuestMenu(row.items,row.controls,scope65),e=>e.code==='ERR_ASSERTION');
 let footer=await f.footer();layout.assertFooterMenu(footer,scope65);oldRefusal('635 exact65 falls into old nine-layout menu',()=>oldLayout.assertFooterMenu(footer,scope65),e=>e.code==='ERR_ASSERTION'&&e.actual===10&&e.expected===9);
 let refused=0;for(const change of [v=>v.items.splice(2,1),v=>v.items[2].checked=false,v=>v.items[2].enabled=false,v=>v.items[8].submenu.pop(),v=>v.items[8].submenu[9].enabled=true,v=>v.items[8].submenu[9].icon={logicalSize:{width:16,height:16}},v=>v.controls.layout.preferences.tree.ratio=.53]){const bad=copy(row);change(bad);assert.throws(()=>guest.assertGuestMenu(bad.items,bad.controls,scope65));refused++;}
 f.prefs.tree={axis:'x',ratio:.53,a:{id:'p1'},b:{id:'p2'}};f.prefs.slots={p1:'a',p2:'home'};f.prefs.active='p2';footer=await f.footer();layout.assertFooterMenu(footer,scope65);assert.deepEqual(footer.items.filter(x=>x.checked).map(x=>x.id),['mouse-context-layout-custom']);assert.equal(footer.items[9].hasIcon,false);assert.equal(footer.items[9].enabled,false);
 for(const change of [v=>v.items[9].checked=false,v=>v.items[9].hasIcon=true,v=>v.items[0].hasIcon=false,v=>v.items.reverse(),v=>v.controls.preferences.tree.ratio=.5]){const bad=copy(footer);change(bad);assert.throws(()=>layout.assertFooterMenu(bad,scope65));refused++;}
 guest.assertGuestMenu(row.items,row.controls,scope64);oldGuest.assertGuestMenu(row.items,row.controls,scope64);layout.assertFooterMenu(footer,scope64);oldLayout.assertFooterMenu(footer,scope64);
 const p=await h.retainedMenuFixture(t,{privateMode:true}),privateRow=p.guest();guest.assertGuestMenu(privateRow.items,privateRow.controls,scope65);assert.equal(privateRow.controls.adBlock.privateMode,true);
 for(const scope of [undefined,{platform:'darwin',version:'6.0.65'},{platform:'win32',version:'6.0.650'}]){assert.throws(()=>guest.assertGuestMenu(row.items,row.controls,scope));assert.throws(()=>layout.assertFooterMenu(footer,scope));}
 return{guestItems:13,layoutItems:10,refusals:refused,actualProductionMenu:true};
});}

async function previewGroup(){
 const h=host('mouse-library-ui.test.cjs',['currentPreview64Fixture'],[['currentPreview64Fixture',[["version:'6.0.64'","version:'6.0.65'"]]]]),old=proof('mouse-635-library-smoke.cjs',true);let refused=0;
 for(const view of ['list','grid']){
  const f=await h.currentPreview64Fixture(view),after=await f.release();assert.deepEqual(f.scope,scope65);f.proof.assertStablePlaceholderGeometry(f.before,after,['copy'],scope65);assert.equal(after.previewContract.name,'windows65-natural-image-in-stable-slot');
  oldRefusal('635 '+view+' old65 preview requires unchanged decoded image',()=>old.assertStablePlaceholderGeometry(f.before,after,['copy'],scope65),e=>e.code==='ERR_ASSERTION'&&/ image [xy]/.test(e.message));
  for(const change of [v=>v.rows[0].visual.x+=2,v=>v.rows[0].row.width+=2,v=>v.rows[0].checkbox.y+=2,v=>v.rows[0].naturalSize.width++,v=>v.rows[0].decoded=false,v=>v.rows[0].image.x+=2,v=>v.scrollTop+=2,v=>v.previewContract.version='6.0.64']){const bad=copy(after);change(bad);assert.throws(()=>f.proof.assertStablePlaceholderGeometry(f.before,bad,['copy'],scope65));refused++;}
  f.native.version='6.0.64';assert.throws(()=>f.read(),/renderer/);f.native.version='6.0.65';
  for(const scope of [undefined,{platform:'darwin',version:'6.0.65'},{platform:'win32',version:'6.0.650'}])assert.throws(()=>f.proof.assertStablePlaceholderGeometry(f.before,after,['copy'],scope),/ image [xy]/);
 }
 const legacy=host('mouse-library-ui.test.cjs',['currentPreview64Fixture']),f=await legacy.currentPreview64Fixture('list'),after=await f.release();f.proof.assertStablePlaceholderGeometry(f.before,after,['copy'],scope64);old.assertStablePlaceholderGeometry(f.before,after,['copy'],scope64);
 return{views:2,refusals:refused,actualBrowsingNodes:true,geometry:'source-bound controlled CSS layout'};
}

async function archiveGroup(){return owned(async t=>{
 const h=host('mouse-662-archive-edit.test.cjs',['fixture','CurrentMenuHost','openedArchiveMenu','PNG']),api=proof('mouse-637-library-actions-smoke.cjs'),old=proof('mouse-637-library-actions-smoke.cjs',true);let count=0,refused=0;
 for(const locale of ['en','ru']){
  const f=await h.fixture(t,'win32',{Menu:h.CurrentMenuHost,locale});
  for(const type of ['text','image']){
   const row=await f.service.archive.add({type,data:type==='image'?h.PNG:Buffer.from('owned text'),title:'owned.'+(type==='text'?'txt':'png')}),view=await h.openedArchiveMenu(f,row,locale),file={...row,kind:'captures'};
   api.assertFileMenu(view.entry,file,scope65);assert.equal(view.entry.items.length,8);oldRefusal('637 '+locale+'/'+type+' old65 menu omits edit',()=>old.assertFileMenu(view.entry,file,scope65),e=>e.code==='ERR_ASSERTION');
   for(const change of [v=>v.items.splice(5,1),v=>v.items[5].enabled=false,v=>v.items[5].visible=false,v=>[v.items[4],v.items[5]]=[v.items[5],v.items[4]]]){const bad=copy(view.entry);change(bad);assert.throws(()=>api.assertFileMenu(bad,file,scope65));refused++;}
   api.assertFileMenu(view.entry,file,scope64);old.assertFileMenu(view.entry,file,scope64);for(const scope of [undefined,{platform:'darwin',version:'6.0.65'},{platform:'win32',version:'6.0.650'}])assert.throws(()=>api.assertFileMenu(view.entry,file,scope));
   view.close();await view.pending;count++;
  }
 }
 return{menus:count,refusals:refused,actualArchiveServiceAndMenu:true};
});}

async function notebookGroup(){return owned(async t=>{
 const h=host('mouse-library-ui.test.cjs',['currentNotebook64Fixture','tick'],[['fixture',[["N.version='6.0.64'","N.version='6.0.65'"]]],['currentNotebook64Fixture',[["version:'6.0.64'","version:'6.0.65'"]]]]),old=proof('mouse-637-library-actions-smoke.cjs',true);let refused=0;
 for(const open of [false,true]){
  const f=await h.currentNotebook64Fixture(t,{open,delayed:true}),pending=f.openText();await h.tick();const saved=f.installed.until;let first;
  f.installed.until=async(predicate,label)=>{first=await predicate();assert.equal(first,false);f.held.resolve();await pending;return saved(predicate,label);};
  const result=await f.proof.waitForOwnedNotebook(f.installed,f.file,scope65);await pending;assert.equal(result.state.route,'windows65-notebook');f.proof.assertNotebookText(result.state,f.file,result.note,scope65);
  assert.equal(old.currentWindows64(scope65),false);assert.equal(f.proof.currentWindows64(scope65),true);
  const oldSource=original('mouse-637-library-actions-smoke.cjs'),legacy=oldSource.match(/else\{await fixture\.until\(\(\)=>fixture\.js\('([^']+)'\),'single click text preview'\)/);assert.ok(legacy,'exact old selected legacy preview predicate');
  await oldReject('637 old65 native text route waits for obsolete preview dialog',()=>new Function('fixture','source','return fixture.until(()=>fixture.js(source),"single click text preview");')({js:f.installed.js,until:async predicate=>assert.equal(await predicate(),true,'Exact old preview predicate stays false after actual Notebook opening')},legacy[1]),e=>e.code==='ERR_ASSERTION'&&e.actual===false);
  for(const change of [v=>v.note.sourceId='foreign',v=>v.state.text+='changed',v=>v.state.version='6.0.64',v=>v.state.route='windows64-notebook',v=>v.state.close.hit.ready=false,v=>v.state.nested=1]){const bad=copy(result);change(bad);assert.throws(()=>f.proof.assertNotebookText(bad.state,f.file,bad.note,scope65));refused++;}
  f.f.N.version='6.0.64';assert.throws(()=>f.read(),/owner mismatch/);f.f.N.version='6.0.65';
  await f.f.$('#mouse-notebook [data-note-command=close]').onclick();const restored=await f.proof.restoreOwnedNotebook(f.installed,f.before,f.file);assert.equal(restored.restored,true);assert.equal(restored.restoredOpen,open);assert.deepEqual(await f.service.book.state(),f.before.state);assert.deepEqual(f.f.errors,[]);
 }
 return{originalOpenStates:2,refusals:refused,actualNotebookAndDiskLifecycle:true,delayedArchiveRead:true};
});}

async function roomGroup(){
 const h=host('mouse-room-tabs.test.cjs',['currentRetainedRoomFixture']),route64=require(path.join(desktop,'mouse-664-windows-retained-room-route.cjs')),route65=require(path.join(desktop,'mouse-665-windows-retained-room-route.cjs'));
 function run(f,text,provided=scope65,id='outside'){
  const entry=text.split('\n').find(line=>line.startsWith(' const nativeScope='));assert.ok(entry);
  const marker=text.indexOf('//641 keeps New Tab outside the saved grid.'),end=text.indexOf('  await until(()=>js(',marker),start=text.indexOf('\n  ',text.indexOf('// through',marker));assert.ok(marker>=0&&start>marker&&end>start);
  const load=name=>name==='electron'?{app:{getVersion:()=> '6.0.65'}}:name==='./mouse-665-windows-retained-room-route.cjs'?route65:assert.fail('Unexpected selected route '+name);
  return new Function('roomRoute64','legacyRoute','require','process','ownerScope','js','click','until','startId','return(async()=>{'+(entry.includes('roomRoute64.')?'':'const roomRoute=legacyRoute;')+entry+'\nlet roomReturn;'+text.slice(start,end)+'\nreturn roomReturn;})()')(route64,route64,load,{platform:'win32'},provided,f.js,f.click,f.until,id);
 }
 const installed=source('desktop/mouse-632-controls-smoke.cjs'),oldSource=original('mouse-632-controls-smoke.cjs'),f=h.currentRetainedRoomFixture({renderer:scope65});
 assert.equal(f.document.querySelector('#tabstrip .tab-item[data-tab="outside"] .tab-title'),null);
 await oldReject('632 actual65 old selected route clicks absent outside top tab',()=>run(f,oldSource),e=>/visible native target must exist/.test(e.message));
 const before=JSON.stringify(f.context.actualPrefs()),result=await run(f,installed);assert.equal(result.action,'open');assert.equal(f.m.classicTabId,'outside');assert.equal(JSON.stringify(f.context.actualPrefs()),before);assert.deepEqual(result.before.grid,result.after.grid);assert.deepEqual(result.before.ids,result.after.ids);assert.deepEqual(result.before.tabOrder,result.after.tabOrder);
 const foreign=h.currentRetainedRoomFixture({renderer:scope65});await assert.rejects(()=>run(foreign,installed,scope64),/supplied room owner/);
 const stale=h.currentRetainedRoomFixture({renderer:scope64});await assert.rejects(()=>run(stale,installed),/renderer/);
 const displaced=h.currentRetainedRoomFixture({renderer:scope65,afterOpen:({m})=>m.slots.p1='other'});await assert.rejects(()=>run(displaced,installed),/grid|saved|layout/i);
 const legacy=h.currentRetainedRoomFixture();await legacy.runControlsRoute();assert.equal(legacy.m.classicTabId,'outside');
 return{entryLevelNativeOwnerSelection:true,actualRoomConstructorAndBrowserFunctions:true,refusals:3};
}

async function chromeGroup(){
 const h=host('mouse-659-glass-ui.test.cjs',['chromeReference64Fixture']),A=require(path.join(desktop,'mouse/appearance.js')),R=require(path.join(desktop,'mouse/room-surface.js')),old=proof('mouse-634-chrome-reference.cjs',true);let refused=0;
 for(const theme of ['light','dark'])for(const [headerHeight,footerHeight]of [[40,28],[48,40]]){
  const f=h.chromeReference64Fixture({theme,headerHeight,footerHeight,scope:scope65});f.context.MouseNative=scope65;
  const top=A.defaultChromePaint(A.DEFAULTS,theme,'top'),bottom=R.canonicalPaint(A,A.DEFAULTS,theme,{platform:'win32'});assert.equal(top.angle,180);assert.equal(bottom.angle,0);assert.match(A.defaultChromeCSS(top),/^linear-gradient\(180deg in srgb,/);assert.match(R.footerCSS(bottom).image,/^linear-gradient\(0deg in srgb,/);
  const value=f.read();assert.equal(value.contract,'windows65-default-workspace-edges');f.reference.assertChromeReference(value,[.5,1.5,2.5],scope65);
  const oldValue=JSON.parse(JSON.stringify(vm.runInNewContext('('+old.chromeGradientReference.toString()+')(offsets,scope)',{...f.context,offsets:[.5,1.5,2.5],scope:scope65})));oldRefusal('634 '+theme+'/'+headerHeight+' old65 requires identical gradients',()=>old.assertChromeReference(oldValue,[.5,1.5,2.5],scope65),e=>e.code==='ERR_ASSERTION'&&e.actual!==e.expected);
  const sampled=f.reference.sampleChromeReference(f.image,f.viewport,value),reused=f.reference.reusePreModalChromeReference(sampled,copy(value),{open:true,hidden:false,phase:'open'},[.5,1.5,2.5],scope65);assert.deepEqual(reused,sampled);
  for(const change of [v=>v.renderer.version='6.0.64',v=>delete v.renderer,v=>v.footer.backgroundImage=v.header.backgroundImage,v=>v.header.opacity='.9',v=>v.references[0].point.y++,v=>v.references.pop(),v=>v.header.occluders[0].bounds.width++]){const bad=copy(value);change(bad);assert.throws(()=>f.reference.assertChromeReference(bad,[.5,1.5,2.5],scope65));refused++;}
  f.context.MouseNative={platform:'win32',version:'6.0.64'};assert.throws(()=>f.read(),/renderer/);
 }
 const legacy=h.chromeReference64Fixture(),row=legacy.read();legacy.reference.assertChromeReference(row,[.5,1.5,2.5],scope64);old.assertChromeReference(row,[.5,1.5,2.5],scope64);assert.equal(Object.hasOwn(row,'renderer'),false);
 return{paintCases:4,refusals:refused,actualAppearanceAndRoomSurfacePaint:true,bitmap:'controlled source-derived pixels; not a native screenshot'};
}

async function updateGroup(){
 const h=host('mouse-659-glass-ui.test.cjs',['currentUpdate64Fixture']),f=h.currentUpdate64Fixture('win32','6.0.65'),old=proof('mouse-637-update-ui-smoke.cjs',true).fixtures;let states=0,refused=0;
 f.dialog.open=true;for(const theme of ['light','dark'])for(const phase of f.api.PHASES){f.set(phase,theme);const row=await f.observe();f.api.assertPresentation(row,phase,theme);assert.equal(row.controls.length,7);assert.equal(row.version,'6.0.65');states++;}
 f.set('available','light');const value=await f.observe();oldRefusal('637 old65 update presentation expects six controls',()=>old.assertPresentation(value,'available','light'),e=>e.code==='ERR_ASSERTION');
 for(const change of [v=>v.controls.pop(),v=>v.controls.find(x=>x.selector==='#update-details-toggle').hit.ready=false,v=>v.controls.find(x=>x.selector==='#update-details-toggle').bounds.x=v.bounds.x+v.bounds.width+2,v=>v.controls.find(x=>x.selector==='#update-details-toggle').svgCount=0]){const bad=copy(value);change(bad);assert.throws(()=>f.api.assertPresentation(bad,'available','light'));refused++;}
 await f.click('#update-details-toggle');const description=await f.observe();f.api.assertDescription(description);await f.click('#update-details-toggle');f.api.assertPresentation(await f.observe(),'available','light');
 for(const identity of [{platform:'darwin',version:'6.0.65'},{platform:'win32',version:'6.0.64'},{platform:'win32',version:undefined}]){Object.assign(f.context.MouseNative,identity);await assert.rejects(()=>f.observe(),/renderer/);refused++;}
 const retained=h.currentUpdate64Fixture('win32','6.0.64');retained.dialog.open=true;retained.set('available','light');const keep=await retained.observe();retained.api.assertPresentation(keep,'available','light');old.assertPresentation(keep,'available','light');
 assert.equal(f.api.annularControls({platform:'darwin',version:'6.0.65'}),true);assert.equal(f.api.annularControls({platform:'win32',version:'6.0.650'}),false);assert.equal(f.api.annularControls({platform:'linux',version:'6.0.65'}),false);
 return{states,refusals:refused,actualUpdateConstructorAndPhaseRenderer:true,infoAndBack:true};
}

(async()=>{
 await group('search625',searchGroup);await group('menus633_635',menuGroup);await group('naturalPreview635',previewGroup);await group('archiveMenu637',archiveGroup);await group('notebook637',notebookGroup);await group('room632',roomGroup);await group('chrome634',chromeGroup);await group('update637',updateGroup);
 process.stdout.write(JSON.stringify({schema:1,status:'PASS',groups:results,counterexamples,sourceInputs:[...inputs].map(([name,value])=>({name,...value})),limits:{domGeometryAndInput:'controlled existing portable hosts',nativeExecuted:false,physicalUserDeviceVerified:false,sourceAccepted:false,publicationAllowed:false}})+'\n');
})().catch(error=>{process.stderr.write(JSON.stringify({status:'FAIL',completedGroups:results,counterexamples,error:{message:error.message,stack:error.stack}})+'\n');process.exitCode=1;});
