'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {install}=require('./mouse-settings-overlay.cjs');
function fixture(material=()=>false){
 const win=new EventEmitter(),wc=new EventEmitter(),handlers=new Map(),calls=[],colors=[],shellColors=[],cornerPaints=[],normalBrowser={id:'normal'},privateBrowser={id:'private'};let dark=false,fail=false,failAfterMove=false,destroyed=false,active=normalBrowser;
 const shell={id:'shell',setBackgroundColor:value=>shellColors.push(value)},first={id:'page-a',bounds:{x:0,y:68,width:600,height:700},webContents:{id:2}},second={id:'page-b',bounds:{x:600,y:68,width:680,height:700},webContents:{id:3}};
 const root={children:[shell,first,second],addChildView(view,index){if(fail)throw Error('Owned compositor unavailable');calls.push({view,index});const old=this.children.indexOf(view);if(old>=0)this.children.splice(old,1);this.children.splice(index===undefined?this.children.length:index,0,view);if(failAfterMove){failAfterMove=false;throw Error('Owned compositor failed after move');}},removeChildView(view){const at=this.children.indexOf(view);if(at>=0)this.children.splice(at,1);}};
 Object.assign(win,{webContents:wc,mouseShellView:shell,contentView:root,isDestroyed:()=>destroyed,getContentSize:()=>[1280,900],setBackgroundColor:value=>{colors.push(value);shell.setBackgroundColor(value);}});
 const add=root.addChildView,api=install({win,ipcMain:{handle:(name,handler)=>handlers.set(name,handler),removeHandler:name=>handlers.delete(name)},trusted:event=>{if(event!==wc)throw Error('Untrusted frame');},theme:()=>dark?'dark':'light',material,paintCorners:rects=>{cornerPaints.push(structuredClone(rects));return rects.length;},activeBrowser:()=>active});
 return{win,wc,api,root,shell,first,second,add,calls,colors,shellColors,cornerPaints,normalBrowser,privateBrowser,handlers,call:(value,event=wc)=>handlers.get('mouse:settings-overlay')(event,value),mask:(rects,owner=active)=>api.cornerMask(rects,owner),owner:value=>{active=value;},dark:()=>{dark=true;},destroy:()=>{destroyed=true;},fail:()=>{fail=true;},failAfterMoving:()=>{failAfterMove=true;}};
}
const open={open:true,anchor:{x:1240,y:880}};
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
