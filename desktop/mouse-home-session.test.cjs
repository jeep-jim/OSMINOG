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

test('unlimited is explicit, nonpersistent, has no time cutoff, and never grants ordinary send',()=>{
 let wall=7777,steadyTime=813;
 const opts={minutes:undefined,control:true,mode:'timed',unlimited:true,now:()=>wall,steady:()=>steadyTime};
 const s=createSession(opts);
 assert.equal(s.allows('scroll'),false);
 s.start();wall+=365*86400000;steadyTime+=365*86400000;
 assert.equal(s.deadline(),Infinity);assert.equal(s.valid(),true);
 assert.equal(s.allows('scroll'),true);
 for(const act of ['send','type','talk','click','draw','download','copy'])assert.equal(s.allows(act),false);
 assert.deepEqual(JSON.parse(JSON.stringify(s.state())),{unlimited:true,expiresAt:0,mode:'timed',actions:0});
 s.stop();s.start();assert.equal(s.valid(),false);assert.equal(s.allows('scroll'),false);
 for(const extra of [{minutes:1},{control:false},{unlimited:1},{unlimited:'true'}])assert.throws(()=>createSession({...opts,...extra}));
 const next=createSession({control:true});next.start();assert.ok(Number.isFinite(next.deadline()));
});
