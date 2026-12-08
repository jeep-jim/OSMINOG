 'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('mouse/browser.js','utf8'),L=require('./mouse/layout.js'),MouseTabOrder=require('./mouse/mouse-613-ui.js');
const clone=value=>structuredClone(value),flush=()=>new Promise(resolve=>setImmediate(resolve));
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a+start.length);assert.ok(a>=0&&b>a,'Production renderer section exists: '+start);return source.slice(a,b);}
const closeActions=[
 section(' let arrangement,','\n const settingsOverlay'),
 section(' const tab=id=>','\n const feedback='),
 section(' const prefs=','\n function selected'),
 section(' function reconcile(','\n function setActive'),
 section(' function acceptDesktopResult(','\n async function removePane'),
 section(' function restorePane(','\n async function togglePaneFullscreen'),
 section(' async function action(','\n document.querySelectorAll(\'[data-action]\')')
].join('\n');
function closeFixture(){
 let now=0,sequence=0,resolveResponse;const timers=new Map(),delays=[],native={windowed:false,destroyed:false},requests=[],renders=[],layouts=[];
 const setTimeout=(fn,ms)=>{const id=++sequence;timers.set(id,{fn,at:now+ms});delays.push(ms);return id;},clearTimeout=id=>timers.delete(id);
 const time={async advance(ms){const end=now+ms;for(;;){await flush();const next=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];if(!next)break;timers.delete(next[0]);now=next[1].at;next[1].fn();}now=end;await flush();}};
 const id='selected-ai',pages=[{id:'main',lane:'main'},{id:'other-ai',lane:'side'},{id,lane:'side'}],browser={tabs:new Map(pages.map(p=>[p.id,p]))},webContents={isDestroyed:()=>native.destroyed};
 const initial={desktopId:'desk-3',tree:L.preset(1),slots:{p1:'main'},active:'p1',tabOrder:pages.map(p=>p.id),aiOpen:true,aiId:id,aiWidth:389,aiSessions:{'https://other.test/':'other-ai','https://selected.test/':id}};
 // Transport fixtures describe a delayed, already persisted close result. The
 // renderer actions and their acceptance/reconciliation below are production code.
 const result={state:{tabs:clone(pages.filter(p=>p.id!==id)),desktopId:'desk-3',snapshot:{epoch:'unit-close',revision:2}},preferences:{...clone(initial),tabOrder:['main','other-ai'],aiOpen:false,aiId:'',aiSessions:{'https://other.test/':'other-ai'}}};
 const response=new Promise(resolve=>resolveResponse=resolve);
 const N={window:async command=>{assert.equal(command,'pane-restore');native.windowed=true;},desktops:async(command,args)=>{assert.equal(command,'close-tab');assert.equal(args.id,id);assert.equal(args.afterClosePreferences.aiOpen,false);requests.push(clone(args));browser.tabs.delete(id);native.destroyed=true;return response;},save:async()=>{throw Error('Unexpected renderer normalization write');},browser:async()=>{throw Error('Unexpected renderer browser command');}};
 const ctx=vm.createContext({N,L,MouseAppearance:require('./mouse/appearance.js'),MouseTabOrder,structuredClone,setTimeout,clearTimeout,requestLayout:()=>layouts.push('layout'),renderTree:()=>renders.push('tree'),renderTabs:()=>renders.push('tabs'),syncPaneLabels:()=>renders.push('labels'),renderAISites:()=>renders.push('ai'),applySide:()=>renders.push('side')});
 vm.runInContext(closeActions+'\nglobalThis.api={m,action,stateReceiver};globalThis.MouseTest={model:m};',ctx,{filename:'mouse/browser.js close action fixture',timeout:1000});
 Object.assign(ctx.api.m,clone(initial),{ready:true,switching:false,focusAI:true,state:{tabs:clone(pages),desktopId:'desk-3',snapshot:{epoch:'unit-close',revision:1}}});ctx.api.stateReceiver.init(ctx.api.m.state,'desk-3');
 const module={exports:{}};vm.runInNewContext(fs.readFileSync('mouse-614-smoke.cjs','utf8'),{module,exports:module.exports,require,setTimeout,clearTimeout},{filename:'mouse-614-smoke.cjs'});
 const js=async text=>vm.runInContext(text,ctx),windowed=()=>native.windowed;
 return{...ctx.api,browser,webContents,native,requests,renders,layouts,time,delays,id,windowed,js,respond:()=>resolveResponse(clone(result)),wait:()=>module.exports.waitForAIClosed({js,windowed,browser,id,webContents})};
}
test('AI fullscreen replaces only duplicate header plus, custom provider remains available',()=>{
 const h=fs.readFileSync('mouse/index.html','utf8'),head=h.match(/<div class="ai-controls">(.*?)<div id="ai-slot">/s)[1];
 assert.equal((head.match(/data-action="ai-fullscreen"/g)||[]).length,1);assert.doesNotMatch(head,/data-action="ai-settings"/);assert.match(h,/data-action="ai-settings">Добавить ссылку/);
 const ui=fs.readFileSync('mouse/browser.js','utf8');assert.match(ui,/custom\.value='custom'/);assert.match(ui,/if\(name==='ai-fullscreen'\)return toggleAIFullscreen/);
});
test('AI focus is transient and reuses native fullscreen ownership without navigation',()=>{
 const ui=fs.readFileSync('mouse/browser.js','utf8'),prefs=ui.slice(ui.indexOf('const prefs='),ui.indexOf('function save'));
 assert.doesNotMatch(prefs,/focusAI|focusPane/);
 const enter=ui.slice(ui.indexOf('async function toggleAIFullscreen'),ui.indexOf('async function openPage'));
 assert.match(enter,/N\.window\('pane-fullscreen'\)/);assert.match(enter,/N\.window\('pane-restore'\)/);assert.doesNotMatch(enter,/navigate|reload|m\.tree=|m\.slots=|m\.aiWidth=|loadURL/);
 assert.match(ui,/if\(!m\.focusPane&&!m\.focusAI\)return;m\.focusPane='';m\.focusAI=false/);
 assert.match(ui,/e\.key==='Escape'&&\(m\.focusPane\|\|m\.focusAI\)/);
 assert.match(ui,/for\(const pane of m\.focusAI\?\[\]:document\.querySelectorAll/);
 assert.match(fs.readFileSync('mouse/mouse-614.css','utf8'),/body\.ai-focused #stage/);
});
test('the installed fullscreen card predicate retains all ordinary providers in normal and private modes',()=>{
 const {assertVisibleAIPresets}=require('./mouse-614-smoke.cjs'),external=['https://chatgpt.com/','https://claude.ai/','https://gemini.google.com/','https://chat.deepseek.com/'],retired=['mouse://agent',...external];
 assert.equal(assertVisibleAIPresets({privateMode:false,urls:external},'normal'),true);assert.equal(assertVisibleAIPresets({privateMode:true,urls:external},'private'),true);
 assert.throws(()=>assertVisibleAIPresets({privateMode:false,urls:retired},'normal'),'The removed Agent cannot remain in normal mode');
 assert.throws(()=>assertVisibleAIPresets({privateMode:true,urls:retired},'private'),'Private mode must not leak the Agent entry');
 assert.throws(()=>assertVisibleAIPresets({privateMode:true,urls:[external[0],external[1],external[1],external[3]]},'private'),'A matching card count cannot substitute a provider');
 assert.throws(()=>assertVisibleAIPresets({privateMode:false,urls:external},'private'),'The caller scope cannot substitute the real renderer privacy state');
});
test('AI close smoke waits for the real renderer transaction after native removal',async()=>{
 const f=closeFixture(),original=clone({tree:f.m.tree,slots:f.m.slots,active:f.m.active,aiWidth:f.m.aiWidth});const closing=f.action('close-ai');await flush();
 assert.equal(f.windowed()&&!f.m.focusAI&&!f.browser.tabs.has(f.id),true,'The previous predicate passes before the IPC result arrives');assert.equal(f.webContents.isDestroyed(),true);assert.equal(f.m.aiOpen,true);assert.equal(f.m.switching,true);assert.equal(f.requests.length,1);
 let settled=false;const waiting=f.wait().then(()=>{settled=true;});await f.time.advance(180);assert.equal(settled,false,'Native tab removal must not substitute for renderer completion');
 f.respond();await closing;assert.equal(f.m.aiOpen,false);assert.equal(f.m.focusAI,false);assert.equal(f.m.switching,false);await f.time.advance(60);await waiting;
 assert.deepEqual(clone({tree:f.m.tree,slots:f.m.slots,active:f.m.active,aiWidth:f.m.aiWidth}),original);assert.ok(f.browser.tabs.has('other-ai'));assert.ok(f.m.state.tabs.some(t=>t.id==='other-ai'));assert.ok(!f.m.state.tabs.some(t=>t.id===f.id));assert.deepEqual(f.renders,['tree','side','tabs','labels','ai','side']);assert.deepEqual(f.layouts,['layout']);
});
test('AI close smoke retains native window and WebContents completion in the full contract',async()=>{
 for(const pending of ['windowed','destroyed']){
  const f=closeFixture(),closing=f.action('close-ai');await flush();f.native[pending]=false;f.respond();await closing;assert.equal(f.m.aiOpen,false);assert.equal(f.m.switching,false);
  let settled=false;const waiting=f.wait().then(()=>{settled=true;});await f.time.advance(120);assert.equal(settled,false,pending+' must complete too');f.native[pending]=true;await f.time.advance(60);await waiting;
 }
});
test('AI close smoke still times out within240×60ms when the renderer IPC response never arrives',async()=>{
 const f=closeFixture();void f.action('close-ai');await flush();assert.equal(f.browser.tabs.has(f.id),false);assert.equal(f.webContents.isDestroyed(),true);assert.equal(f.m.aiOpen,true);assert.equal(f.m.switching,true);
 const rejected=assert.rejects(f.wait(),/Mouse614 timeout: close destroys AI and returns layout/);await f.time.advance(14399);assert.equal(f.m.aiOpen,true);await f.time.advance(1);await rejected;
 assert.equal(f.delays.length,240);assert.ok(f.delays.every(ms=>ms===60));assert.equal(f.m.switching,true);assert.ok(f.browser.tabs.has('other-ai'));
});

const {available}=require('./mouse/mouse-update-badge.js'),{UpdateWatch}=require('./mouse-update-watch.cjs');
test('green indicator requires a validated strictly newer version, persists through download errors, clears on current',()=>{
 for(const s of [{},{phase:'error'},{phase:'available',latestVersion:'6.0.15'},{availableVersion:'6.0.14'},{availableVersion:'6.0.9'},{availableVersion:'bad'}])assert.equal(available('6.0.14',s),false);
 for(const phase of ['available','downloading','ready','opened','installing','error','checking'])assert.equal(available('6.0.14',{phase,availableVersion:'6.0.15'}),true);
});
test('automatic update watcher checks metadata only in ordinary mode and stops cleanly',async()=>{
 let scheduled=[],calls=[],normal=false;const clock={setTimeout(fn,ms){const t={fn,ms};scheduled.push(t);return t},clearTimeout(t){scheduled=scheduled.filter(x=>x!==t)}};const updates={task:null,state:{phase:'idle'},async run(action){calls.push(action)}};
 const w=new UpdateWatch({updates,canCheck:()=>normal,clock});w.start();w.start();assert.equal(scheduled.length,1);assert.equal(scheduled[0].ms,1800);
 await w.tick();assert.deepEqual(calls,[]);normal=true;await w.tick();assert.deepEqual(calls,['check']);updates.state.phase='ready';await w.tick();assert.deepEqual(calls,['check']);w.stop();await w.tick();assert.deepEqual(calls,['check']);
});
test('burrow remains the same accessible new-tab action without changing mascot assets',()=>{const h=fs.readFileSync('mouse/index.html','utf8');assert.match(h,/id="new-tab" data-action="new-tab"[^>]*aria-label="Новая вкладка"><svg class="burrow-plus"/);assert.match(h,/viewBox="0 0 20 20"/);assert.match(h,/class="burrow-plus"/);});

test('new-tab smoke waits beyond the emitted browser state for selection and the active home mount',async()=>{
 const {waitForNewStartTab}=require('./mouse-614-badge-smoke.cjs'),beforeIds=['main','outside'],m={desktopId:'desk-3',tree:{id:'p1'},pinnedPanes:{},active:'p1',slots:{p1:'main'},tabOrder:[...beforeIds],state:{tabs:[{id:'main',url:'https://example.test/'},{id:'outside',url:'https://outside.test/'}],desktopId:'desk-3',snapshot:{epoch:'unit-start',revision:1}}};
 let replyOpen,replyState,homeMounted=false,renders=0,saves=0;const requests=[],ticks=[],delays=[],persisted=[];
 const opened=new Promise(resolve=>replyOpen=resolve),state=new Promise(resolve=>replyState=resolve),tabs=[...m.state.tabs,{id:'new-home',internal:true}];
 const N={browser:(action,args)=>{requests.push({action,args});if(action==='open'){m.state={tabs,desktopId:'desk-3',snapshot:{epoch:'unit-start',revision:2}};return opened;}if(action==='state')return state;throw Error('Unexpected browser action: '+action);}};
 const pane={dataset:{pane:'p0'},querySelector:selector=>{assert.equal(selector,'.home-page');return homeMounted?{}:null;}},document={querySelector:selector=>{if(selector==='#stage')return{getBoundingClientRect:()=>({width:1000,height:700})};assert.equal(selector,'.pane.active');return pane;}};
 // The Mac room UI is present; this extracted action reads only its availability.
 // Boundary insertion, placement and persisted order use the actual production modules.
 const ctx=vm.createContext({m,N,L:require('./mouse/layout.js'),MouseRoomTabs:require('./mouse/room-tabs.js'),MouseTabOrder,roomTabsUI:{},MouseAppearance:require('./mouse/appearance.js'),document,$:selector=>document.querySelector(selector),rememberClassicPreview:async()=>{},searchUI:null,tab:id=>m.state.tabs.find(t=>t.id===id),renderTree:()=>{renders++;homeMounted=true;},save:reason=>{saves++;persisted.push({reason,order:clone(m.tabOrder),slots:clone(m.slots)});},applySide:()=>{},setStatus:value=>assert.equal(value,'')});
 vm.runInContext(section(' function createStateReceiver(','\n const settingsOverlay')+'\nstateReceiver.init(m.state,m.desktopId);\n'+section(' function placementPane(','\n function setActive')+'\n'+section(' async function showClassic(','\n function returnToGrid')+'\n'+section(' async function openPage(','\n async function navigateStart')+'\nglobalThis.openPage=openPage;globalThis.MouseTest={model:m};',ctx,{filename:'mouse/browser.js new tab fixture',timeout:1000});
 const opening=ctx.openPage('mouse://start');await flush();
 assert.equal(m.state.tabs.length,beforeIds.length+1,'The former count-only wait already passes');assert.equal(m.slots.p1,'main');assert.equal(homeMounted,false);assert.deepEqual(m.tabOrder,beforeIds);
 const js=async text=>vm.runInContext(text,ctx),sleep=ms=>new Promise(resolve=>{delays.push(ms);ticks.push(resolve);});let settled=false;
 const waiting=waitForNewStartTab({js,sleep,beforeIds}).then(()=>{settled=true;});await flush();
 const tick=async()=>{assert.ok(ticks.length,'The wait remains pending');ticks.shift()();await flush();};
 await tick();assert.equal(settled,false,'Early browser state must not substitute for the openPage result');
 replyOpen({id:'new-home'});await flush();assert.equal(m.slots.p1,'main');assert.equal(homeMounted,false);assert.deepEqual(m.tabOrder,beforeIds);
 await tick();assert.equal(settled,false,'Opening without an accepted state and active home DOM is still incomplete');
 replyState({tabs,desktopId:'desk-3',snapshot:{epoch:'unit-start',revision:3}});await opening;await tick();await waiting;
 assert.equal(homeMounted,true);assert.equal(renders,1);assert.equal(saves,1);assert.equal(m.classicTabId,'new-home');assert.deepEqual(m.slots,{p1:'main',p2:'new-home'});assert.equal(m.active,'p2');assert.deepEqual(m.state.tabs.map(t=>t.id),['main','outside','new-home']);assert.deepEqual(requests.map(r=>r.action),['open','state']);assert.ok(delays.every(ms=>ms===30));
 assert.deepEqual(m.tabOrder,['main','new-home','outside'],'The new room tab is inserted beside the boundary, before the retained outside tab');
 assert.deepEqual(persisted,[{reason:'new-tab',order:['main','new-home','outside'],slots:{p1:'main',p2:'new-home'}}]);
 const header=MouseTabOrder.headerTabs(m,L,MouseTabOrder.ordered(m.state.tabs,m.tabOrder),true);
 assert.deepEqual(header.placedIds,['main','new-home']);assert.equal(header.firstOutside,'outside');assert.deepEqual(header.tabs.map(t=>t.id),m.tabOrder);
});

test('private Escape is attached to owned workspace pages without relying on reparented window lookup',()=>{const main=fs.readFileSync('mouse-main.cjs','utf8'),p=fs.readFileSync('mouse-private.cjs','utf8');assert.match(main,/globalCapture,paneFocus,test/);assert.match(p,/const makePrivate=browser.make.bind\(browser\)/);assert.match(p,/this.paneFocus\?\.active/);assert.match(p,/event.preventDefault\(\);this.paneFocus.leave\(\)/);});
