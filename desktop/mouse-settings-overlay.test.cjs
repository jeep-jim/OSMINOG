'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {install}=require('./mouse-settings-overlay.cjs');
function fixture(){
 const win=new EventEmitter(),wc=new EventEmitter(),handlers=new Map(),calls=[],colors=[],shellColors=[];let dark=false,fail=false;
 const shell={id:'shell',setBackgroundColor:value=>shellColors.push(value)},first={id:'page-a',bounds:{x:0,y:68,width:600,height:700},webContents:{id:2}},second={id:'page-b',bounds:{x:600,y:68,width:680,height:700},webContents:{id:3}};
 const root={children:[shell,first,second],addChildView(view,index){if(fail)throw Error('Owned compositor unavailable');calls.push({view,index});const old=this.children.indexOf(view);if(old>=0)this.children.splice(old,1);this.children.splice(index===undefined?this.children.length:index,0,view);},removeChildView(view){const at=this.children.indexOf(view);if(at>=0)this.children.splice(at,1);}};
 Object.assign(win,{webContents:wc,mouseShellView:shell,contentView:root,isDestroyed:()=>false,getContentSize:()=>[1280,900],setBackgroundColor:value=>{colors.push(value);shell.setBackgroundColor(value);}});
 const add=root.addChildView,api=install({win,ipcMain:{handle:(name,handler)=>handlers.set(name,handler),removeHandler:name=>handlers.delete(name)},trusted:event=>{if(event!==wc)throw Error('Untrusted frame');},theme:()=>dark?'dark':'light'});
 return{win,wc,api,root,shell,first,second,add,calls,colors,shellColors,handlers,call:(value,event=wc)=>handlers.get('mouse:settings-overlay')(event,value),dark:()=>{dark=true;},fail:()=>{fail=true;}};
}
const open={open:true,anchor:{x:1240,y:880}};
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
