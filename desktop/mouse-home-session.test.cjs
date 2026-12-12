'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createSession}=require('./mouse-home-session.cjs');
test('lease starts once after pairing and never extends, even after a clock change',()=>{
  let time=300000,ticks=0;
  const s=createSession({control:true,minutes:1,mode:'timed',now:()=>time,steady:()=>ticks});
  assert.equal(s.allows('scroll'),false);time+=100000;s.start();time+=4000;s.start();
  assert.equal(s.state().expiresAt,460000);assert.equal(s.allows('scroll'),true);
  for(const op of ['send','click','copy','type','download','close_window','draw','navigate'])assert.equal(s.allows(op),false);
  time-=70000;ticks=60000;assert.equal(s.valid(),false);s.start();assert.equal(s.valid(),false);
});
test('read-only or manual session grants no automatic actions, invalid durations fail closed',()=>{
  for(const minutes of [0,1.2,-3,'1',61,Infinity])assert.throws(()=>createSession({control:true,minutes}));
  for(const control of [true,false]){
    const s=createSession({control});s.start();assert.equal(s.allows('scroll'),false);s.stop();assert.equal(s.valid(),false);
  }
});
