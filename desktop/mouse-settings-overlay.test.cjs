'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {install}=require('./mouse-settings-overlay.cjs');
function fixture(material=()=>false,passiveWheelOverlay=()=>false){
 const win=new EventEmitter(),wc=new EventEmitter(),handlers=new Map(),calls=[],colors=[],shellColors=[],cornerPaints=[],normalBrowser={id:'normal'},privateBrowser={id:'private'};let dark=false,fail=false,failAfterMove=false,destroyed=false,active=normalBrowser,currentFrame=true;
 const shell={id:'shell',setBackgroundColor:value=>shellColors.push(value)},first={id:'page-a',bounds:{x:0,y:68,width:600,height:700},webContents:{id:2}},second={id:'page-b',bounds:{x:600,y:68,width:680,height:700},webContents:{id:3}};
 const root={children:[shell,first,second],addChildView(view,index){if(fail)throw Error('Owned compositor unavailable');calls.push({view,index});const old=this.children.indexOf(view);if(old>=0)this.children.splice(old,1);this.children.splice(index===undefined?this.children.length:index,0,view);if(failAfterMove){failAfterMove=false;throw Error('Owned compositor failed after move');}},removeChildView(view){const at=this.children.indexOf(view);if(at>=0)this.children.splice(at,1);}};
 Object.assign(win,{webContents:wc,mouseShellView:shell,contentView:root,isDestroyed:()=>destroyed,getContentSize:()=>[1280,900],setBackgroundColor:value=>{colors.push(value);shell.setBackgroundColor(value);}});
 const add=root.addChildView,api=install({win,ipcMain:{handle:(name,handler)=>handlers.set(name,handler),removeHandler:name=>handlers.delete(name)},trusted:event=>{if(event!==wc||!currentFrame)throw Error('Untrusted frame');},theme:()=>dark?'dark':'light',material,paintCorners:rects=>{cornerPaints.push(structuredClone(rects));return rects.length;},activeBrowser:()=>active,passiveWheelOverlay});
 return{win,wc,api,root,shell,first,second,add,calls,colors,shellColors,cornerPaints,normalBrowser,privateBrowser,handlers,call:(value,event=wc)=>handlers.get('mouse:settings-overlay')(event,value),mask:(rects,owner=active)=>api.cornerMask(rects,owner),owner:value=>{active=value;},dark:()=>{dark=true;},destroy:()=>{destroyed=true;},invalidateFrame:()=>{currentFrame=false;},fail:()=>{fail=true;},failAfterMoving:()=>{failAfterMove=true;}};
}
const open={open:true,anchor:{x:1240,y:880}};
test('document readiness authenticates immediately and again after native load without changing surfaces',async()=>{
 const f=fixture(),ready=f.handlers.get('mouse:settings-ready');assert.throws(()=>ready({}),/Untrusted frame/);assert.equal(ready(f.wc),true);
 f.wc.emit('did-start-navigation',{},'file://shell',false,true);const pending=ready(f.wc);f.invalidateFrame();f.wc.emit('did-finish-load');
 await assert.rejects(pending,/Untrusted frame/);assert.deepEqual(f.calls,[]);assert.deepEqual(f.colors,[]);assert.deepEqual(f.root.children,[f.shell,f.first,f.second]);
 f.win.emit('closed');for(const name of ['did-start-navigation','did-finish-load','did-fail-load','render-process-gone'])assert.equal(f.wc.listenerCount(name),0,name+' listener cleanup');assert.equal(f.handlers.size,0);
});
test('a committed shell request before DOM readiness waits without changing live pages or waiting for full load',async()=>{
 const f=fixture(),before=[f.first,f.second].map(page=>({page,wc:page.webContents,bounds:{...page.bounds}}));
 f.wc.emit('did-start-navigation',{},'file://shell',false,true);
 f.wc.emit('dom-ready');
 assert.throws(()=>f.call(open),/navigating/,'The outgoing document cannot queue an opening before the next commit');
 f.wc.emit('did-navigate',{},'file://shell',-1,'');
 let settled=false;const opening=f.call(open).then(value=>{settled=true;return value;}),repeated=f.call(open);
 await Promise.resolve();assert.equal(settled,false);assert.equal(f.api.opened,false);assert.deepEqual(f.calls,[]);
 assert.throws(()=>f.api.set(open),/navigating/,'Direct callers do not bypass the existing navigation guard');
 f.wc.emit('did-fail-load',{},-2,'owned subframe failure','https://frame.invalid',false);await Promise.resolve();assert.equal(settled,false);
 f.wc.emit('dom-ready');assert.equal(await opening,true);assert.equal(await repeated,true);assert.equal(f.api.opened,true);assert.deepEqual(f.root.children,[f.first,f.second,f.shell]);assert.equal(f.calls.length,1,'Repeated pending layouts elevate the existing shell only once');
 for(const item of before){assert.equal(item.page.webContents,item.wc);assert.deepEqual(item.page.bounds,item.bounds);}
 const writes=f.calls.length;f.wc.emit('did-finish-load');assert.equal(f.calls.length,writes,'Late image/resource completion does not repeat compositor work');
});
test('a committed DOM can open its first overlay before full load even when the request follows DOM readiness',()=>{
 const f=fixture();f.wc.emit('did-start-navigation',{},'file://shell',false,true);f.wc.emit('did-navigate',{},'file://shell',-1,'');f.wc.emit('dom-ready');
 assert.equal(f.call(open),true);assert.equal(f.api.opened,true);
});
test('pending document openings are cancelled by a new navigation, renderer loss, main load failure or window close',async()=>{
 for(const change of ['navigation','crash','load-failure','close']){
  const f=fixture();f.wc.emit('did-start-navigation',{},'file://shell',false,true);f.wc.emit('did-navigate',{},'file://shell',-1,'');
  const opening=f.call(open),rejected=assert.rejects(opening,/changed|gone|failed|closed/),ready=f.handlers.get('mouse:settings-ready')(f.wc),readyRejected=assert.rejects(ready,/changed|gone|failed|closed/);
  if(change==='navigation')f.wc.emit('did-start-navigation',{},'file://shell',false,true);
  else if(change==='crash')f.wc.emit('render-process-gone');
  else if(change==='load-failure')f.wc.emit('did-fail-load',{},-2,'owned main failure','file://shell',true);
  else f.win.emit('closed');
  await Promise.all([rejected,readyRejected]);assert.equal(f.api.opened,false);assert.deepEqual(f.calls,[]);
  if(change!=='close'){f.wc.emit('did-navigate',{},'file://shell',-1,'');f.wc.emit('dom-ready');assert.equal(f.api.opened,false,'An obsolete request cannot open in a later document');assert.equal(f.call(open),true);}
  else for(const event of ['did-start-navigation','did-navigate','dom-ready','did-finish-load','did-fail-load','render-process-gone'])assert.equal(f.wc.listenerCount(event),0,'Disposed readiness listeners are removed');
 }
});
test('an explicit close cancels a pending first opening before DOM readiness',async()=>{
 const f=fixture();f.wc.emit('did-start-navigation',{},'file://shell',false,true);f.wc.emit('did-navigate',{},'file://shell',-1,'');
 const opening=f.call(open),rejected=assert.rejects(opening,/cancelled/);assert.equal(f.call({open:false}),true);await rejected;
 f.wc.emit('dom-ready');assert.equal(f.api.opened,false);assert.deepEqual(f.calls,[]);
});
test('document readiness revalidates the original sender before applying a pending overlay',async()=>{
 const f=fixture();f.wc.emit('did-start-navigation',{},'file://shell',false,true);f.wc.emit('did-navigate',{},'file://shell',-1,'');
 const opening=f.call(open),rejected=assert.rejects(opening,/Untrusted frame/);f.invalidateFrame();f.wc.emit('dom-ready');await rejected;
 assert.equal(f.api.opened,false);assert.deepEqual(f.calls,[]);assert.deepEqual(f.colors,[]);
});
test('opening and closing a quick overlay preserves active Glass and the live guest Views',()=>{
 let glass=true;const f=fixture(()=>glass),before=[f.first,f.second].map(view=>({view,bounds:{...view.bounds},wc:view.webContents}));
 f.api.backgroundChanged();assert.equal(f.colors.at(-1),'#00000000');assert.equal(f.shellColors.at(-1),'#00000000');
 f.call(open);assert.deepEqual(f.root.children,[f.first,f.second,f.shell]);f.call({open:false});assert.deepEqual(f.root.children,[f.shell,f.first,f.second]);assert.equal(f.colors.at(-1),'#00000000');assert.equal(f.shellColors.at(-1),'#00000000');
 f.call(open);glass=false;f.dark();f.api.backgroundChanged();assert.equal(f.colors.at(-1),'#10151e');assert.equal(f.shellColors.at(-1),'#00000000','Accessibility fallback keeps an open overlay transparent over live pages');
 f.call({open:false});assert.equal(f.shellColors.at(-1),'#10151e');for(const item of before){assert.equal(item.view.webContents,item.wc);assert.deepEqual(item.view.bounds,item.bounds);}
});
test('untrusted frames and malformed/off-window anchors cannot reorder native surfaces',()=>{
 const f=fixture();assert.throws(()=>f.call(open,{}),/Untrusted/);
 for(const value of [{open:true,anchor:{x:NaN,y:880}},{open:true,anchor:{x:20,y:900}},{open:true,anchor:{x:-1,y:30}},{open:'true'}])assert.throws(()=>f.call(value),/Invalid/);
 assert.deepEqual(f.calls,[]);assert.deepEqual(f.colors,[]);
});
test('same shell is raised through the compositor; live guest identity and geometry are unchanged',()=>{
 const f=fixture(),before=[f.first,f.second].map(p=>({page:p,wc:p.webContents,bounds:{...p.bounds}}));
 assert.equal(f.call({open:false}),true);assert.equal(f.calls.length,0);
 f.call(open);assert.equal(f.api.opened,true);assert.deepEqual(f.root.children,[f.first,f.second,f.shell]);assert.equal(f.colors.at(-1),'#f3f5f9');assert.equal(f.shellColors.at(-1),'#00000000');
 const colorWrites=f.shellColors.length;f.call(open);assert.equal(f.calls.length,1,'Settled sync does not reorder any native surface again');assert.equal(f.shellColors.length,colorWrites,'Settled sync does not toggle a live shell through an opaque background');
 f.dark();f.api.backgroundChanged();assert.equal(f.colors.at(-1),'#10151e');assert.equal(f.shellColors.at(-1),'#00000000');f.call({open:false});assert.equal(f.api.opened,false);assert.equal(f.colors.at(-1),'#10151e');assert.equal(f.shellColors.at(-1),'#10151e');assert.ok(f.colors.every(value=>value!=='#00000000'),'The native host remains opaque beneath the transparent shell');
 assert.deepEqual(f.root.children,[f.shell,f.first,f.second]);for(const item of before){assert.equal(item.page.webContents,item.wc);assert.deepEqual(item.page.bounds,item.bounds);}
});
test('a new native guest or Flash attaches below the open shell and retains guest order on close',()=>{
 const f=fixture(),flash={id:'flash'};f.call(open);f.root.addChildView(flash);assert.deepEqual(f.root.children,[f.first,f.second,flash,f.shell]);
 f.root.removeChildView(f.first);f.call({open:false});assert.deepEqual(f.root.children,[f.shell,f.second,flash]);
 f.win.emit('closed');assert.equal(f.root.addChildView,f.add);assert.equal(f.handlers.size,0);
});
test('main-document navigation and renderer failure restore ordering; subframe/in-place navigation does not',()=>{
 const f=fixture();f.call(open);f.wc.emit('did-start-navigation',{},'https://example.invalid',false,false);f.wc.emit('did-start-navigation',{},'file://shell#hash',true,true);assert.equal(f.calls.length,1);
 f.wc.emit('did-start-navigation',{},'file://shell',false,true);assert.equal(f.api.opened,false);assert.deepEqual(f.root.children,[f.shell,f.first,f.second]);
 assert.throws(()=>f.call(open),/navigating/);f.wc.emit('did-finish-load');f.call(open);f.wc.emit('render-process-gone');assert.equal(f.api.opened,false);
 f.win.emit('closed');assert.equal(f.handlers.size,0);assert.equal(f.wc.listenerCount('did-start-navigation'),0);
});
test('first-run avatar can raise the owned shell after top-level DOM readiness before the load event',()=>{
 const f=fixture(),before=[f.first,f.second].map(view=>({view,wc:view.webContents,bounds:{...view.bounds}}));
 f.wc.emit('did-start-navigation',{},'file://shell',false,true);
 assert.throws(()=>f.call(open),/navigating/,'A previous document cannot raise the shell during navigation');
 f.wc.emit('did-frame-finish-load',{},false);
 assert.throws(()=>f.call(open),/navigating/,'A subframe load does not make the shell document ready');
 f.wc.emit('did-navigate',{},'file://shell',-1,'');
 f.wc.emit('dom-ready');
 assert.equal(f.call(open),true,'Renderer startup may request its first-run dialog before did-finish-load');
 assert.equal(f.api.opened,true);assert.deepEqual(f.root.children,[f.first,f.second,f.shell]);
 assert.throws(()=>f.call(open,{}),/Untrusted/);assert.throws(()=>f.call({open:true,anchor:{x:-1,y:30}}),/Invalid/);
 const count=f.calls.length;f.wc.emit('did-finish-load');assert.equal(f.calls.length,count,'Finishing dependent loads does not repeat or dismiss the opening');
 f.call({open:false});assert.deepEqual(f.root.children,[f.shell,f.first,f.second]);
 for(const item of before){assert.equal(item.view.webContents,item.wc);assert.deepEqual(item.view.bounds,item.bounds);}
 for(const reset of [()=>f.wc.emit('did-start-navigation',{},'file://next-shell',false,true),()=>f.wc.emit('render-process-gone')]){
  f.call(open);reset();assert.equal(f.api.opened,false);assert.throws(()=>f.call(open),/navigating/);
  f.wc.emit('did-navigate',{},'file://shell',-1,'');
  f.wc.emit('dom-ready');assert.equal(f.call(open),true);f.call({open:false});
 }
 f.win.emit('closed');assert.equal(f.wc.listenerCount('dom-ready'),0);assert.equal(f.wc.listenerCount('did-finish-load'),0);
});
test('a failed compositor elevation is reported and never leaves a transparent background',()=>{
 const f=fixture();f.fail();assert.throws(()=>f.call(open),/compositor unavailable/);assert.equal(f.api.opened,false);assert.equal(f.colors.at(-1),'#f3f5f9');assert.equal(f.shellColors.at(-1),'#f3f5f9');assert.deepEqual(f.root.children,[f.shell,f.first,f.second]);
});
test('closing after a shrink or crash ignores an obsolete footer coordinate',()=>{
 const f=fixture();f.call(open);f.win.getContentSize=()=>[640,480];f.wc.emit('render-process-gone');assert.equal(f.api.opened,false);assert.deepEqual(f.root.children,[f.shell,f.first,f.second]);assert.equal(f.colors.at(-1),'#f3f5f9');
});
test('detached shell is rejected before the window background can change',()=>{
 const f=fixture();f.root.removeChildView(f.shell);assert.throws(()=>f.call(open),/not attached/);assert.deepEqual(f.colors,[]);
});
const corners=(x=20)=>[{x,y:68,width:580,height:700,color:'#c7cfdf',gradient:{x0:0,y0:40,x1:1280,y1:850,start:'#c7cfdf',end:'#263348'}}];
test('open hands corner painting to the shell; close restores only the latest cloned native geometry',()=>{
 const f=fixture(),before=corners(),next=corners(600),expected=structuredClone(next);
 assert.equal(f.mask(before),1);assert.deepEqual(f.cornerPaints,[before]);
 f.call(open);assert.deepEqual(f.cornerPaints.at(-1),[]);const writes=f.cornerPaints.length;
 assert.equal(f.mask(next),1);next[0].x=999;next[0].gradient.start='#000000';next.push(...corners(300));
 f.call(open);f.dark();f.api.backgroundChanged();assert.equal(f.cornerPaints.length,writes,'Repeated layouts/theme sync cannot re-add a native trim above Settings');
 f.call({open:false});assert.deepEqual(f.cornerPaints.at(-1),expected);assert.deepEqual(f.root.children,[f.shell,f.first,f.second]);
 assert.deepEqual([f.first.bounds,f.second.bounds],[{x:0,y:68,width:600,height:700},{x:600,y:68,width:680,height:700}]);
});
test('an empty active layout while open replaces the cache and cannot resurrect hidden page corners',()=>{
 const f=fixture();f.mask(corners());f.call(open);const writes=f.cornerPaints.length;
 assert.equal(f.mask([]),0);assert.equal(f.cornerPaints.length,writes);f.call({open:false});assert.deepEqual(f.cornerPaints.at(-1),[]);
});
test('inactive normal layouts cannot erase or overwrite the current private corner cache',()=>{
 const f=fixture(),privateCorners=corners(600);f.mask(corners(),f.normalBrowser);f.call(open);f.owner(f.privateBrowser);f.mask(privateCorners,f.privateBrowser);
 const writes=f.cornerPaints.length;assert.equal(f.mask([],f.normalBrowser),false);assert.equal(f.mask(corners(300),f.normalBrowser),false);assert.equal(f.cornerPaints.length,writes);
 f.call({open:false});assert.deepEqual(f.cornerPaints.at(-1),privateCorners);const restored=f.cornerPaints.length;
 assert.equal(f.mask([],f.normalBrowser),false);assert.equal(f.cornerPaints.length,restored);
});
test('ordinary close discards a cache whose owner changed or was disposed without a fresh layout',()=>{
 for(const change of [f=>f.owner(f.privateBrowser),f=>{f.normalBrowser.disposed=true;}]){
  const f=fixture();f.mask(corners());f.call(open);change(f);f.call({open:false});assert.deepEqual(f.cornerPaints.at(-1),[]);
 }
});
test('a disposed active private workspace can clear its trim but cannot submit nonempty corners',()=>{
 const f=fixture();f.owner(f.privateBrowser);f.mask(corners(600));f.privateBrowser.disposed=true;
 const writes=f.cornerPaints.length;assert.equal(f.mask(corners(300)),false);assert.equal(f.cornerPaints.length,writes);
 assert.equal(f.mask([]),0);assert.deepEqual(f.cornerPaints.at(-1),[]);assert.equal(f.mask([],f.normalBrowser),false);
});
test('main navigation and renderer failure discard old corner geometry before a new document can reopen Settings',()=>{
 for(const event of ['navigation','crash']){
  const f=fixture();f.mask(corners());f.call(open);
  if(event==='navigation')f.wc.emit('did-start-navigation',{},'about:blank',false,true);else f.wc.emit('render-process-gone');
  assert.equal(f.api.opened,false);assert.deepEqual(f.cornerPaints.at(-1),[]);assert.deepEqual(f.root.children,[f.shell,f.first,f.second]);
  f.owner(f.privateBrowser);f.wc.emit('did-finish-load');f.call(open);f.call({open:false});assert.deepEqual(f.cornerPaints.at(-1),[],'Old normal geometry cannot enter the new private document');
  const next=corners(600);f.mask(next);f.call(open);f.call({open:false});assert.deepEqual(f.cornerPaints.at(-1),next,'A fresh actual layout restores native painting normally');
 }
});
test('navigation clears native corners even when Settings was already closed; in-place/subframe navigation preserves an open cache',()=>{
 const f=fixture();f.mask(corners());f.wc.emit('did-start-navigation',{},'about:blank',false,true);assert.deepEqual(f.cornerPaints.at(-1),[]);
 f.wc.emit('did-finish-load');const current=corners(600);f.mask(current);f.call(open);const writes=f.cornerPaints.length;
 f.wc.emit('did-start-navigation',{},'https://owned.invalid',false,false);f.wc.emit('did-start-navigation',{},'file://shell#hash',true,true);
 assert.equal(f.api.opened,true);assert.equal(f.cornerPaints.length,writes);f.call({open:false});assert.deepEqual(f.cornerPaints.at(-1),current);
});
test('resize callbacks during crash recovery cannot repopulate old corners before the new document is ready',()=>{
 for(const event of ['navigation','crash']){
  const f=fixture();f.mask(corners());
  if(event==='navigation')f.wc.emit('did-start-navigation',{},'about:blank',false,true);else f.wc.emit('render-process-gone');
  const writes=f.cornerPaints.length;assert.equal(f.mask(corners(300)),false);assert.equal(f.cornerPaints.length,writes,'An old resize callback cannot paint during document recovery');
  assert.equal(f.mask([]),0);assert.deepEqual(f.cornerPaints.at(-1),[],'An empty cleanup remains permitted');
  f.wc.emit('did-finish-load');f.call(open);f.call({open:false});assert.deepEqual(f.cornerPaints.at(-1),[],'The rejected resize did not enter the cache');
  const fresh=corners(600);assert.equal(f.mask(fresh),1);assert.deepEqual(f.cornerPaints.at(-1),fresh);
 }
});
test('failed first elevation rolls corner ownership back, including a compositor failure after moving the shell',()=>{
 for(const fail of [f=>f.fail(),f=>f.failAfterMoving()]){
  const f=fixture(),current=corners();f.mask(current);fail(f);assert.throws(()=>f.call(open),/compositor/);
  assert.equal(f.api.opened,false);assert.deepEqual(f.cornerPaints,[current,[],current]);assert.deepEqual(f.root.children,[f.shell,f.first,f.second]);assert.equal(f.shellColors.at(-1),'#f3f5f9');
 }
});
test('window disposal clears the corner cache and refuses late workspace callbacks',()=>{
 const f=fixture();f.mask(corners());f.call(open);f.win.emit('closed');assert.deepEqual(f.cornerPaints.at(-1),[]);assert.equal(f.api.opened,false);
 const writes=f.cornerPaints.length;assert.equal(f.mask(corners(600)),false);assert.equal(f.api.set(open),false);assert.equal(f.cornerPaints.length,writes);assert.equal(f.handlers.size,0);
 const dead=fixture();dead.mask(corners());dead.call(open);dead.destroy();const before=dead.cornerPaints.length;dead.win.emit('closed');assert.equal(dead.cornerPaints.length,before,'The native window close handler already removed trim; never call a destroyed window');assert.equal(dead.mask(corners()),false);
});
test('an oversized or absent corner payload cannot replace the last active geometry',()=>{
 const f=fixture(),current=corners();f.mask(current);f.call(open);assert.equal(f.mask(null),false);assert.equal(f.mask(Array.from({length:101},()=>corners()[0])),false);
 f.call({open:false});assert.deepEqual(f.cornerPaints.at(-1),current);
});

const vm=require('node:vm'),{settledSettingsViewport,assertSettingsViewport}=require('../tools/mouse-settings-overlay-ui-check.cjs');
function viewportFixture(stages,{failure}={}){
 const target={width:800,height:650},guest={id:'owned-a',x:0,y:74,width:440,height:541};
 const rect=values=>({...values,toJSON(){return{...values};}});
 let state={viewport:{width:1440,height:960},layoutCount:7,box:{x:640,y:46,width:800,height:880,right:1440},transform:'none',opacity:'1',animations:[],panels:[{...guest,width:1080}]};
 const model={slots:{p1:'owned-a'}},slot={id:'',closest:()=>({dataset:{pane:'p1'}}),getBoundingClientRect:()=>rect({x:guest.x,y:guest.y,width:guest.width,height:guest.height})};
 const panel={open:true,getBoundingClientRect:()=>rect(state.box),getAnimations:()=>state.animations.map(playState=>({playState}))};
 const context=vm.createContext({innerWidth:1440,innerHeight:960,MouseTest:{model},integration:{layouts:Array.from({length:7},()=>({panels:state.panels}))},document:{querySelector:selector=>{assert.equal(selector,'#settings-dialog');return panel;},querySelectorAll:selector=>{assert.equal(selector,'[data-settings-native-page]');return[slot];}},getComputedStyle:element=>{assert.equal(element,panel);return{transform:state.transform,opacity:state.opacity};}});
 const calls=[],observations=[];let disposed=0;
 const run=(fn,args)=>{context.args=args;return vm.runInContext('('+fn.toString()+')(args)',context);};
 const settled={viewport:target,layoutCount:8,box:{x:280,y:46,width:520,height:569,right:800},transform:'none',opacity:'1',animations:[],panels:[guest]};
 const page={
  async evaluate(fn){return structuredClone(run(fn));},
  async setViewportSize(value){calls.push(structuredClone(value));},
  async waitForFunction(fn,args,...options){
   assert.deepEqual(options,[],'Keep the existing page default 30s deadline without an override');if(failure)throw failure;
   for(const change of stages){
    state={...settled,...change};context.innerWidth=state.viewport.width;context.innerHeight=state.viewport.height;context.integration.layouts=Array.from({length:state.layoutCount},()=>({panels:state.panels}));
    const value=run(fn,args);observations.push(structuredClone(value));
    if(value)return{async jsonValue(){return structuredClone(value);},async dispose(){disposed++;}};
   }
   throw Error('Fixture has no settled viewport receipt');
  }
 };
 return{page,target,calls,observations,disposed:()=>disposed};
}
test('minimum Settings measurement waits for the requested viewport, fresh matching guest receipt and finished entrance',async()=>{
 const f=viewportFixture([
  {viewport:{width:1440,height:960},box:{x:640,y:46,width:800,height:880,right:1440}},
  {layoutCount:7},
  {panels:[{id:'owned-a',x:0,y:74,width:1080,height:541}]},
  {panels:[]},
  {transform:'matrix(1, 0, 0, 1, 0.4, 0)',opacity:'0.99',animations:['running']},
  {animations:['running']},
  {}
 ]);
 const observed=await settledSettingsViewport(f.page,f.target);assertSettingsViewport(observed,f.target);
 assert.deepEqual(f.calls,[f.target]);assert.deepEqual(f.observations.slice(0,-1),Array(6).fill(false));assert.equal(f.disposed(),1);
 assert.deepEqual(observed.box,{x:280,y:46,width:520,height:569,right:800});assert.equal(observed.layoutCount,8);
});
test('settled Settings overflow is returned for a strict assertion, never hidden by a wait-for-valid-bounds loop',async()=>{
 for(const box of [{x:-1,y:46,width:520,height:569,right:519},{x:0,y:46,width:800.01,height:569,right:800.01},{x:282,y:46,width:520,height:569,right:802}]){
  const f=viewportFixture([{box}]),observed=await settledSettingsViewport(f.page,f.target);
  assert.deepEqual(observed.box,box,'Keep the exact failing measurement for raw failure diagnostics');
  assert.throws(()=>assertSettingsViewport(observed,f.target),error=>error.code==='ERR_ASSERTION'&&error.message.includes(JSON.stringify(observed)));
  assert.equal(f.observations.length,1);assert.deepEqual(f.calls,[f.target]);assert.equal(f.disposed(),1);
 }
});
test('a missing minimum-window layout receipt propagates the existing deadline without resizing again',async()=>{
 const failure=new Error('page.waitForFunction: Timeout 30000ms exceeded.'),f=viewportFixture([],{failure});
 await assert.rejects(settledSettingsViewport(f.page,f.target),error=>error===failure);assert.deepEqual(f.calls,[f.target]);assert.equal(f.disposed(),0);
});

test('only passive feedback binds native hit testing after elevation and revokes before interactive ownership or close',()=>{
 let f;const route=[];f=fixture(()=>false,value=>route.push({value,order:f.root.children.map(view=>view.id),opened:f.api.opened}));
 const passive={...open,passiveWheel:true};f.call(passive);assert.deepEqual(route,[{value:true,order:['page-a','page-b','shell'],opened:true}]);
 f.call(open);assert.equal(route.at(-1).value,false);assert.equal(f.api.opened,true,'interactive controls keep their raised compositor and normal input');
 f.call(passive);f.call({open:false});assert.deepEqual(route.at(-1),{value:false,order:['page-a','page-b','shell'],opened:true});assert.deepEqual(f.root.children,[f.shell,f.first,f.second]);
 for(const value of ['true',1,null])assert.throws(()=>f.call({...open,passiveWheel:value}),/Invalid passive/);
 for(const invalid of ['navigation','gone','close']){
  f.call(passive);if(invalid==='navigation')f.wc.emit('did-start-navigation',{},'file://new',false,true);else if(invalid==='gone')f.wc.emit('render-process-gone');else f.win.emit('closed');
  assert.equal(route.at(-1).value,false,invalid);if(invalid!=='close')f.wc.emit('did-finish-load');
 }
});
