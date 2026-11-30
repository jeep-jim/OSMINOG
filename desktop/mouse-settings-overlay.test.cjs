'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {install}=require('./mouse-settings-overlay.cjs');
function fixture(){
 const win=new EventEmitter(),wc=new EventEmitter(),handlers=new Map(),calls=[],colors=[];let dark=false,nativeOK=true,nativeError=null;
 Object.assign(win,{webContents:wc,isDestroyed:()=>false,getContentSize:()=>[1280,900],getNativeWindowHandle:()=>Buffer.alloc(8),setBackgroundColor:value=>colors.push(value)});
 const api=install({win,native:{settingsOverlay:(_handle,...args)=>{calls.push(args);if(nativeError)throw nativeError;return nativeOK;}},ipcMain:{handle:(name,handler)=>handlers.set(name,handler),removeHandler:name=>handlers.delete(name)},trusted:event=>{if(event!==wc)throw Error('Untrusted frame');},theme:()=>dark?'dark':'light'});
 return{win,wc,api,calls,colors,handlers,call:(value,event=wc)=>handlers.get('mouse:settings-overlay')(event,value),dark:()=>{dark=true;},fail:()=>{nativeOK=false;},throwNative:()=>{nativeError=Error('owned native layer rejected');}};
}
test('untrusted frames and malformed/off-window anchors cannot reorder native surfaces',()=>{
 const f=fixture();for(const value of [{open:true,anchor:{x:20,y:880}},{open:true,anchor:{x:NaN,y:880}},{open:true,anchor:{x:20,y:900}},{open:true,anchor:{x:-1,y:30}}]){
  if(Number.isFinite(value.anchor.x)&&value.anchor.x>=0&&value.anchor.y<900)assert.throws(()=>f.call(value,{}),/Untrusted/);
  else assert.throws(()=>f.call(value),/Invalid/);
 }
 assert.deepEqual(f.calls,[]);assert.deepEqual(f.colors,[]);
});
test('opening, theme change and closing preserve the same native window and restore its opaque background',()=>{
 const f=fixture(),anchor={x:1240,y:880};assert.equal(f.call({open:false}),true);assert.equal(f.calls.length,0);
 f.call({open:true,anchor});assert.equal(f.api.opened,true);assert.deepEqual(f.calls,[[true,1240,880]]);assert.equal(f.colors.at(-1),'#00000000');
 f.dark();f.api.backgroundChanged();assert.equal(f.colors.at(-1),'#00000000');f.call({open:false,anchor});assert.equal(f.api.opened,false);assert.equal(f.colors.at(-1),'#10151e');
});
test('main-document navigation and renderer failure restore ordering; subframe/in-place navigation does not',()=>{
 const f=fixture(),value={open:true,anchor:{x:1240,y:880}};f.call(value);
 f.wc.emit('did-start-navigation',{},'https://example.invalid',false,false);f.wc.emit('did-start-navigation',{},'file://shell#hash',true,true);assert.equal(f.calls.length,1);
 f.wc.emit('did-start-navigation',{},'file://shell',false,true);assert.equal(f.api.opened,false);assert.deepEqual(f.calls.at(-1),[false,0,0]);
 assert.throws(()=>f.call(value),/navigating/);f.wc.emit('did-finish-load');
 f.call(value);f.wc.emit('render-process-gone');assert.equal(f.api.opened,false);f.win.emit('closed');assert.equal(f.handlers.size,0);assert.equal(f.wc.listenerCount('did-start-navigation'),0);
});
test('a failed native elevation is reported and never leaves a transparent background',()=>{
 const f=fixture();f.fail();assert.throws(()=>f.call({open:true,anchor:{x:1240,y:880}}),/Не удалось/);assert.equal(f.api.opened,false);assert.equal(f.colors.at(-1),'#f3f5f9');
 assert.deepEqual(f.calls,[[true,1240,880],[false,0,0]]);
});
test('resize restores old ownership and accepts a fresh footer anchor before remaining open',()=>{
 const f=fixture();f.call({open:true,anchor:{x:1240,y:880}});f.win.getContentSize=()=>[900,650];f.win.emit('resize');
 assert.equal(f.api.opened,false);assert.deepEqual(f.calls.at(-1),[false,0,0]);assert.equal(f.colors.at(-1),'#f3f5f9');
 f.call({open:true,anchor:{x:880,y:630}});assert.equal(f.api.opened,true);assert.deepEqual(f.calls.at(-1),[true,880,630]);assert.equal(f.colors.at(-1),'#00000000');
 f.win.emit('close');assert.equal(f.api.opened,false);assert.deepEqual(f.calls.at(-1),[false,0,0]);
 f.win.emit('closed');assert.equal(f.win.listenerCount('resize'),0);assert.equal(f.win.listenerCount('close'),0);assert.equal(f.handlers.size,0);
});
test('a native exception after opening requests rollback and clears JS ownership even if rollback also throws',()=>{
 const f=fixture();f.call({open:true,anchor:{x:1240,y:880}});f.throwNative();
 assert.throws(()=>f.call({open:true,anchor:{x:1230,y:870}}),/owned native layer rejected/);
 assert.equal(f.api.opened,false);assert.deepEqual(f.calls.slice(-2),[[true,1230,870],[false,0,0]]);assert.equal(f.colors.at(-1),'#f3f5f9');
 const calls=f.calls.length;f.wc.emit('render-process-gone');f.win.emit('resize');assert.equal(f.calls.length,calls);
});

test('closing after a shrink or crash ignores an obsolete footer coordinate',()=>{
 const f=fixture();f.call({open:true,anchor:{x:1240,y:880}});f.win.getContentSize=()=>[640,480];f.wc.emit('render-process-gone');assert.equal(f.api.opened,false);assert.deepEqual(f.calls.at(-1),[false,0,0]);assert.equal(f.colors.at(-1),'#f3f5f9');
});
