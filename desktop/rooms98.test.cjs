const test=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),L=require('./mouse/layout.js'),MouseRoomTabs=require('./mouse/room-tabs.js'),MouseTabOrder=require('./mouse/mouse-613-ui.js');
const source=fs.readFileSync(__dirname+'/mouse/browser.js','utf8');
function scenario(){
 const m={state:{tabs:[{id:'a'},{id:'b'}],desktopId:'d',snapshot:{epoch:'e'}},desktopId:'d',tree:L.preset(2),slots:{p1:'a',p2:'b'},active:'p1',classicTabId:'a',pinnedPanes:{},tabOrder:['a','b']};
 let serial=0;
 const N={window:async()=>{},browser:async(action,{id}={})=>{if(action==='open'){const t={id:'n'+ ++serial};m.state.tabs.push(t);return t}
 if(action==='close'){m.state.tabs=m.state.tabs.filter(t=>t.id!==id);return {id}}return m.state}};
 const fns=['showClassic','returnToGrid','placeRoomTab','openPage','closeTab'].map(name=>{
 const start=source.search(new RegExp('^ (async )?function '+name+'\\(','m'));assert(start>=0);
 return source.slice(start,source.indexOf('\n }',start)+3).split(/\n (?=(?:async )?function )/)[0];
 });
 const api=Function('m','N','L','MouseRoomTabs','MouseTabOrder',`
 const tab=id=>m.state.tabs.find(t=>t.id===id),mainTabs=()=>m.state.tabs, roomTabsUI={sync(){}},stateReceiver={refresh:()=>true},MouseAppearance={gap:()=>6},$=()=>({getBoundingClientRect:()=>({width:1400,height:800})});
 const restorePane=()=>{m.focusPane=""},renderTree=()=>{},applySide=()=>{},save=()=>{},setStatus=()=>{},afterClose=()=>{},rememberClassicPreview=()=>{},reconcile=()=>{};
 let classicClosePending=false;
 ${fns.join('\n')}
 return {openPage,closeTab,returnToGrid,placeRoomTab}`)(m,N,L,MouseRoomTabs,MouseTabOrder);
 return {m,...api}
}
test('classic open and close leaves grid and selection intact',async()=>{
 const {m,openPage,closeTab,returnToGrid}=scenario(),before=JSON.stringify([m.tree,m.slots]);
 const a=await openPage('mouse://start'),b=await openPage('mouse://start');
 await closeTab(b.id);assert.equal(m.classicTabId,a.id);await closeTab(a.id);await returnToGrid();
 assert.equal(JSON.stringify([m.tree,m.slots]),before);assert.equal(m.state.tabs.length,2);
});
test('drop displaces tab without closing, stale or pinned destinations rejected',async()=>{
 const {m,openPage,placeRoomTab}=scenario(),a=await openPage('mouse://start');
 const drop={pane:'p2',before:'b'};m.pinnedPanes.p2='b';await assert.rejects(placeRoomTab(a.id,'d',drop));delete m.pinnedPanes.p2;
 await assert.rejects(placeRoomTab(a.id,'d',{...drop,before:'z'}));
 await placeRoomTab(a.id,'d',drop);assert.equal(m.slots.p2,a.id);assert.deepEqual(MouseRoomTabs.partition(m,L,m.state.tabs).outside.map(t=>t.id),['b']);
});

test('a dragged chip targets the actual preview cell and suppresses activation',()=>{
 const events={},calls=[],flags=new Set();
 const cell={dataset:{pane:'p2',tab:'b',position:'1'},classList:{add:x=>flags.add(x),remove:(...xs)=>xs.forEach(x=>flags.delete(x))}};
 const tray={getBoundingClientRect:()=>({left:0,top:0}),append(){}};
 const document={addEventListener:(name,listener)=>events[name]=listener,elementFromPoint:()=>({closest:s=>s.includes('.desk-cell')?cell:null})};
 const peek={querySelector:()=>({getBoundingClientRect:()=>({top:400,bottom:450})})};
 const code=fs.readFileSync(__dirname+'/mouse/desktops.js','utf8');
 const begin=Function('document','tray','peek','dropRoomTab',`let chipDrag=null,peekId='d',suppressChipClick=0;
 ${code.slice(code.indexOf(' function clearChipDrag'),code.indexOf(" document.addEventListener('pointercancel',clearChipDrag"))}
 return beginChipDrag;`)(document,tray,peek,async(...args)=>calls.push(args));
 const node={setPointerCapture(){},classList:{add(){},remove(){}},cloneNode:()=>({style:{},removeAttribute(){},setAttribute(){},remove(){}})};
 const event={button:0,target:{closest:()=>null},pointerId:5,clientX:70,clientY:420,preventDefault(){}};
 begin(event,'n','d',node);
 events.pointermove({...event,clientY:70});assert(flags.has('desk-drop-target'));
 events.pointerup({...event,clientY:70});assert(!flags.size);
 assert.deepEqual(calls,[['n','d',{pane:'p2',before:'b',position:1}]]);
});

for(const focus of ['', 'p1'])test('header + keeps free cells and room layout unchanged, focus='+focus,async()=>{
 const {m,openPage,closeTab,returnToGrid,placeRoomTab}=scenario();
 m.classicTabId='';m.focusPane=focus;m.slots.p2='';
 const grid=()=>JSON.stringify([m.tree,m.slots,m.active,m.pinnedPanes]),before=grid();
 const a=await openPage('mouse://start');assert.equal(m.classicTabId,a.id);await returnToGrid();assert.equal(grid(),before);
 const b=await openPage('mouse://start');await closeTab(b.id);await returnToGrid();assert.equal(grid(),before);
 assert.ok(!m.state.tabs.some(t=>t.id===b.id));assert.ok(MouseRoomTabs.partition(m,L,m.state.tabs).outside.some(t=>t.id===a.id));
 await placeRoomTab(a.id,'d',{pane:'p2',before:''});assert.equal(m.slots.p2,a.id);
});
