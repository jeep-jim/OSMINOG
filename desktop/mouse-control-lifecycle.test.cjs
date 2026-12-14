'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {installControlLifecycle}=require('./mouse-control-lifecycle.cjs');
function fixture(){
  const win=new EventEmitter(),wc=new EventEmitter(),powerMonitor=new EventEmitter(),app=new EventEmitter();
  let active=true,dead=false,url='file:///mouse/index.html',closes=0;
  const messages=[];
  Object.assign(wc,{isDestroyed:()=>dead,getURL:()=>url,send:(...args)=>messages.push(args)});
  Object.assign(win,{webContents:wc,isDestroyed:()=>dead});
  const lifecycle=installControlLifecycle({control:{close(){active=false;closes++;}},win,powerMonitor,app,entry:url});
  return {win,wc,powerMonitor,app,messages,lifecycle,get active(){return active;},get closes(){return closes;},destroy(){dead=true;},navigate(){url='https://example.invalid/';}};
}
test('fullscreen, resize and blur preserve an active Control session; native lock revokes it and clears its shell',()=>{
  const f=fixture();
  for(const event of ['resize','enter-full-screen','leave-full-screen','maximize','unmaximize','blur'])f.win.emit(event);
  assert.equal(f.active,true);assert.deepEqual(f.messages,[]);
  f.powerMonitor.emit('lock-screen');assert.equal(f.active,false);assert.deepEqual(f.messages,[['mouse:control-closed']]);
});
test('suspend and explicit privacy boundary close Control without sending credentials',()=>{
  const f=fixture();f.powerMonitor.emit('suspend');f.lifecycle.close();
  assert.equal(f.closes,2);assert.deepEqual(f.messages,[['mouse:control-closed'],['mouse:control-closed']]);
});
test('only actual main document replacement clears Control, never subframe or hash navigation',()=>{
  const f=fixture();f.wc.emit('did-start-navigation',{},'https://example.invalid',false,false);
  f.wc.emit('did-start-navigation',{},'file:///mouse/index.html#x',true,true);assert.equal(f.active,true);
  f.wc.emit('did-start-navigation',{},'file:///mouse/index.html',false,true);assert.equal(f.active,false);
});
test('window teardown removes native listeners and a foreign or destroyed renderer receives no event',()=>{
  const f=fixture();f.navigate();f.wc.emit('render-process-gone');assert.deepEqual(f.messages,[]);
  f.destroy();f.win.emit('closed');assert.equal(f.closes,2);
  for(const event of ['suspend','lock-screen'])assert.equal(f.powerMonitor.listenerCount(event),0);
  assert.equal(f.app.listenerCount('will-quit'),0);assert.equal(f.wc.listenerCount('did-start-navigation'),0);
  f.powerMonitor.emit('suspend');assert.equal(f.closes,2);
});
