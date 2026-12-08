'use strict';
const assert=require('node:assert/strict');

function nativeOwnerScope(app,platform,provided){
 assert.ok(app&&typeof app.getVersion==='function','The room route needs the actual installed app');
 const actual={platform,version:app.getVersion()};
 assert.ok(typeof actual.platform==='string'&&actual.platform&&typeof actual.version==='string'&&actual.version,'Native room owner identity is required');
 if(provided!==undefined)assert.deepEqual(provided,actual,'The supplied room owner must equal the installed app and platform');
 return actual;
}
const isCurrentRoomOwner=scope=>scope?.platform==='win32'&&scope?.version==='6.0.65';

// Read-only renderer observation. The actual current controller owns the room
// partition; this helper never places, removes or selects a tab through JS.
function readCurrentRoomState(scope){
 const N=globalThis.MouseNative,m=globalThis.MouseTest?.model,ui=globalThis.MouseTest?.roomTabsUI;
 if(scope?.platform!=='win32'||scope?.version!=='6.0.65'||N?.platform!==scope.platform||N?.version!==scope.version)throw Error('Current room route renderer does not match its native owner');
 if(!m||typeof ui?.snapshot!=='function'||typeof MouseTest.prefs!=='function')throw Error('Current room controller is unavailable');
 const partition=ui.snapshot(),panel=document.querySelector('#room-tabs-panel'),button=document.querySelector('#room-tabs-button'),prefs=MouseTest.prefs();
 if(!panel||!button||document.querySelectorAll('#room-tabs-panel').length!==1||document.querySelectorAll('#room-tabs-button').length!==1)throw Error('Current room controls must be unique');
 const grid={};
 for(const key of ['mode','presetTabs','tree','slots','active','aiId','aiSessions','aiOpen','aiWidth','aiPreviewRatio','aiSites'])if(Object.prototype.hasOwnProperty.call(prefs,key))grid[key]=prefs[key];
 grid.pinnedPanes=m.pinnedPanes||{};
 return{renderer:{platform:N.platform,version:N.version},desktopId:m.desktopId,stateDesktopId:m.state?.desktopId,switching:!!m.switching,
  grid,tabOrder:prefs.tabOrder,ids:m.state.tabs.map(tab=>tab.id).sort(),placed:partition.placed.map(tab=>tab.id).sort(),outside:partition.outside.map(tab=>tab.id).sort(),classicId:m.classicTabId||'',
  panel:{open:panel.open,hidden:panel.hidden,expanded:button.getAttribute('aria-expanded'),rows:[...panel.querySelectorAll('.room-tab-row')].map(row=>{
   const opens=row.querySelectorAll('[data-room-tab-open]'),closes=row.querySelectorAll('[data-room-tab-close]');
   return{id:row.dataset.tab,connected:row.isConnected,openCount:opens.length,closeCount:closes.length,openDisabled:opens[0]?.disabled===true,closeDisabled:closes[0]?.disabled===true};
  })}};
}
function assertSnapshot(value,ownerScope){
 assert.deepEqual(value.renderer,ownerScope,'Actual renderer stays with the installed current room owner');
 assert.ok(typeof value.desktopId==='string'&&value.desktopId);assert.equal(value.stateDesktopId,value.desktopId,'Current room uses its own desktop snapshot');assert.equal(typeof value.switching,'boolean');
 for(const key of ['ids','placed','outside','tabOrder']){assert.ok(Array.isArray(value[key]),'Actual room '+key+' is available');assert.ok(value[key].every(id=>typeof id==='string'&&id));assert.equal(new Set(value[key]).size,value[key].length,'Actual room '+key+' has no duplicate IDs');}
 assert.ok(value.placed.every(id=>value.ids.includes(id)&&!value.outside.includes(id)));assert.ok(value.outside.every(id=>value.ids.includes(id)));
 assert.equal(new Set(value.panel.rows.map(row=>row.id)).size,value.panel.rows.length,'Current room rows are unique');
}
function assertPreserved(before,after,id,action){
 assert.equal(after.desktopId,before.desktopId,'The native action stays in its original room');
 assert.deepEqual(after.grid,before.grid,'The outside-window action preserves the complete saved grid');
 const remove=list=>action==='close'?list.filter(value=>value!==id):list;
 assert.deepEqual(after.ids,remove(before.ids),'Only the requested outside window may close');
 assert.deepEqual(after.tabOrder,remove(before.tabOrder),'Original tab order is preserved');
 assert.deepEqual(after.placed,before.placed,'No window is placed or displaced by the room action');
 assert.deepEqual(after.outside,remove(before.outside),'Other outside windows are preserved');
}
async function currentRoomAction({js,click,until,ownerScope,id,action}){
 assert.equal(isCurrentRoomOwner(ownerScope),true,'The current room route is Windows65 only');
 assert.ok(typeof id==='string'&&id.length>0&&id.length<=200&&!/[\x00-\x1f\x7f]/.test(id),'An exact owned tab ID is required');
 assert.ok(action==='open'||action==='close','Only native outside-window open/close are supported');
 const read=async()=>{const value=await js('('+readCurrentRoomState.toString()+')('+JSON.stringify(ownerScope)+')');assertSnapshot(value,ownerScope);return value;};
 const before=await read(),selectors=[];assert.equal(before.switching,false,'The native room action starts from a settled desktop');assert.equal(before.outside.filter(value=>value===id).length,1,'The requested window is actually outside this room');assert.equal(before.placed.includes(id),false);
 const input=async selector=>{selectors.push(selector);return click(selector);};
 if(!before.panel.open||before.panel.hidden)await input('#room-tabs-button');
 let opened;
 await until(async()=>{opened=await read();const row=opened.panel.rows.find(row=>row.id===id);return !opened.switching&&opened.panel.open&&!opened.panel.hidden&&opened.panel.expanded==='true'&&row?.connected&&row.openCount===1&&row.closeCount===1&&!row.openDisabled&&!row.closeDisabled;},'the exact outside window is exposed by its current room panel');
 assertPreserved(before,opened,id,'open');
 const selector='#room-tabs-panel .room-tab-row[data-tab='+JSON.stringify(id)+'] [data-room-tab-'+action+']';
 await input(selector);
 let after;
 await until(async()=>{after=await read();return !after.switching&&(action==='open'?after.classicId===id&&!after.panel.open&&after.panel.hidden&&after.panel.expanded==='false':!after.ids.includes(id)&&after.classicId!==id);},action==='open'?'the native room action opens the exact retained window':'the native room action closes only its requested window');
 if(action==='close'&&(after.panel.open||!after.panel.hidden)){
  await input('#room-tabs-close');
  await until(async()=>{after=await read();return!after.panel.open&&after.panel.hidden&&after.panel.expanded==='false';},'the current room panel closes after its native window action');
 }
 assert.equal(after.panel.open,false);assert.equal(after.panel.hidden,true);assert.equal(after.panel.expanded,'false');
 assertPreserved(before,after,id,action);
 if(action==='open')assert.equal(after.classicId,id);else assert.notEqual(after.classicId,id,'The closed window cannot remain selected');
 return{owner:ownerScope,id,action,selectors,before,opened,after,savedGridPreserved:true,otherWindowsPreserved:true};
}
const openCurrentRoomTab=options=>currentRoomAction({...options,action:'open'});
const closeCurrentRoomTab=options=>currentRoomAction({...options,action:'close'});
async function openRetainedRoomTab(options){
 const {js,click,until,ownerScope,id}=options;assert.equal(isCurrentRoomOwner(ownerScope),true);
 const read=async()=>{const value=await js('('+readCurrentRoomState.toString()+')('+JSON.stringify(ownerScope)+')');assertSnapshot(value,ownerScope);return value;};
 const before=await read();assert.equal(before.switching,false);
 if(before.outside.includes(id))return currentRoomAction({...options,action:'open'});
 assert.equal(before.placed.filter(value=>value===id).length,1,'The retained start tab must be actually placed or outside its current room');
 assert.equal(before.panel.open,false);assert.equal(before.panel.hidden,true);
 const selector='#tabstrip .tab-item[data-tab='+JSON.stringify(id)+'] .tab-title';await click(selector);let after;
 await until(async()=>{after=await read();return !after.switching&&after.classicId===id;},'the real room header opens its placed retained start tab');
 assertPreserved(before,after,id,'open');assert.equal(after.panel.open,false);assert.equal(after.panel.hidden,true);
 return{owner:ownerScope,id,action:'open',route:'placed-header',selectors:[selector],before,after,savedGridPreserved:true,otherWindowsPreserved:true};
}
module.exports={nativeOwnerScope,isCurrentRoomOwner,readCurrentRoomState,currentRoomAction,openCurrentRoomTab,closeCurrentRoomTab,openRetainedRoomTab};
