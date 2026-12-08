'use strict';
const assert=require('node:assert/strict');
function assertEscapeObserved({platform,pid,input,events,tabId,webContentsId}){
 assert.equal(input.action,'key');assert.equal(input.key,'ESC');assert.equal(input.posted,true);
 assert.equal(input.pid,pid);assert.equal(input.tabId,tabId);assert.equal(input.webContentsId,webContentsId);
 const leave=events.find(event=>event.event==='leave-html-full-screen'&&event.tabId===tabId&&event.webContentsId===webContentsId&&event.at>=input.at);
 assert.ok(leave,'The original native Escape must precede the actual owning HTML fullscreen exit');
 if(platform!=='darwin'){
  assert.ok(events.some(event=>event.event==='before-input-event'&&event.type==='keyDown'&&event.key==='Escape'&&event.tabId===tabId&&event.webContentsId===webContentsId&&event.at>=input.at));return;
 }
 const trace=input.nativeKey;
 assert.equal(trace?.source,'NSEvent local monitor');assert.equal(trace.pid,pid);assert.equal(trace.stopped,true);
 assert.ok(Number.isSafeInteger(trace.windowNumber)&&trace.windowNumber>0);assert.ok(Number.isSafeInteger(trace.token)&&trace.token>0);
 assert.ok(trace.startedAt<=input.at+1&&trace.observedAt>=input.at&&trace.observedAt<=input.observedAt+1);
 assert.equal(trace.posts.length,2);assert.equal(trace.events.length,2);
 for(let i=0;i<2;i++){
  const post=trace.posts[i],event=trace.events[i],type=10+i;
  assert.equal(post.type,type);assert.equal(post.keyCode,53);assert.equal(post.token,trace.token);assert.equal(post.flags,0);
  assert.equal(event.type,type);assert.equal(event.quartzType,type);assert.equal(event.keyCode,53);assert.equal(event.token,trace.token);assert.equal(event.flags,0);
  assert.equal(event.windowNumber,trace.windowNumber);assert.equal(event.matchesMouseWindow,true);assert.equal(event.quartzAvailable,true);assert.equal(event.isRepeat,false);
  assert.ok(post.at>=input.at&&event.at>=post.at&&event.at<=trace.observedAt);
  if(i===0){assert.equal(event.matchesFirstResponder,true);assert.equal(event.appActive,true);assert.equal(event.keyWindow,true);assert.ok(event.at<=leave.at+1);}
  else assert.ok(event.timestamp>=trace.events[0].timestamp&&event.at>=trace.events[0].at);
 }
 assert.ok(events.some(event=>event.event==='before-input-event'&&event.type==='keyUp'&&event.key==='Escape'&&event.tabId===tabId&&event.webContentsId===webContentsId&&event.at>=input.at&&event.at<=input.observedAt+1000),'The matching original Escape release must reach the owning WebContents');
}
module.exports={assertEscapeObserved};
