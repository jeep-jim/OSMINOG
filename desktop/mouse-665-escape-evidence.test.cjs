'use strict';
// Refusal contracts, not an installed AppKit or physical-key acceptance.
const test=require('node:test'),assert=require('node:assert/strict');
const {assertEscapeObserved}=require('./mouse-665-escape-evidence.cjs');
function fixture(){
 const nativeKey={source:'NSEvent local monitor',pid:42,windowNumber:7,token:1,startedAt:1000,observedAt:1010,stopped:true,
  posts:[10,11].map((type,i)=>({type,keyCode:53,flags:0,token:1,at:1001+i})),
  events:[10,11].map((type,i)=>({type,quartzType:type,keyCode:53,flags:0,token:1,at:1003+i,timestamp:22+i,windowNumber:7,matchesMouseWindow:true,matchesFirstResponder:true,appActive:true,keyWindow:true,isRepeat:false,quartzAvailable:true}))};
 return{platform:'darwin',pid:42,tabId:'video',webContentsId:9,
  input:{action:'key',key:'ESC',source:'CGEvent',posted:true,pid:42,tabId:'video',webContentsId:9,at:1001,observedAt:1011,nativeKey},
  events:[{event:'leave-html-full-screen',tabId:'video',webContentsId:9,at:1004},{event:'before-input-event',type:'keyUp',key:'Escape',tabId:'video',webContentsId:9,at:1005}]};
}
test('consumed fullscreen keyDown requires actual AppKit pair, owning keyUp and fullscreen exit',()=>assert.doesNotThrow(()=>assertEscapeObserved(fixture())));
test('a posted key or owning keyUp alone cannot stand in for real keyDown delivery',()=>{
 for(const change of [v=>delete v.input.nativeKey,v=>v.input.nativeKey.events.shift(),v=>v.input.nativeKey.posts.pop(),v=>v.input.nativeKey.events.push(v.input.nativeKey.events[0])]){
  const value=fixture();change(value);assert.throws(()=>assertEscapeObserved(value));
 }
});
test('foreign process, responder, window, event tag and changed key are refused',()=>{
 for(const change of [v=>v.input.nativeKey.pid++,v=>v.input.nativeKey.events[0].matchesFirstResponder=false,v=>v.input.nativeKey.events[0].keyWindow=false,v=>v.input.nativeKey.events[0].windowNumber++,v=>v.input.nativeKey.events[0].token++,v=>v.input.nativeKey.events[0].keyCode=36,v=>v.input.nativeKey.events[0].flags=1,v=>v.input.nativeKey.stopped=false]){
  const value=fixture();change(value);assert.throws(()=>assertEscapeObserved(value));
 }
});
test('delivery must precede the owning fullscreen exit and retain its real keyUp',()=>{
 for(const change of [v=>v.events[0].at=1001,v=>v.events.pop(),v=>v.events[1].webContentsId++,v=>v.input.nativeKey.events[1].timestamp=1]){
  const value=fixture();change(value);assert.throws(()=>assertEscapeObserved(value));
 }
});
