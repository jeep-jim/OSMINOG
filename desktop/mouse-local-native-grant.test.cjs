'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createNativeLocalGrant}=require('./mouse-local-native-grant.cjs');
const {randomBytes}=require('node:crypto');
function fixture(overrides={}){
 let phase='waiting',calls=[],stops=0,owner=true,time=10,params,approval=0;
 const abort=new AbortController(),browser={project:'p',session:{},mouseDesktops:{bank:{}}};
 const createGrant=opts=>{
  params=opts;
  return {status:()=>({phase,count:2,total:3}),usable:()=>phase!=='off'&&opts.valid(),stop(){stops++;phase='off';},
   async run(job){calls.push(job);
    if(job.name==='connect_mouse'){phase='confirm';return {text:'Код подключения Mouse — 123456. Введите эти 6 цифр только в панели Mouse на Mac.',failed:false};}
    return {text:phase==='connected'?'shared data':'pair required',failed:phase!=='connected'};
   },
   confirm(code){if(code!=='123456')return false;phase='connected';return true;}
  };
 };
 const args={browser,options:{scope:'room',control:true,minutes:5},signal:abort.signal,ownerValid:()=>owner,
  approve:async()=>{approval++;return true;},now:()=>time,createGrant,...overrides};
 const g=createNativeLocalGrant(args);
 return {g,browser,abort,calls,get stops(){return stops;},get params(){return params;},get approval(){return approval;},
  revoke(){owner=false;},advance(ms){time+=ms;}};
}
const bind=()=>randomBytes(32).toString('base64');
test('local native factory uses separate receiver, fixed binding and native pairing',async()=>{
 const f=fixture(),b=bind();
 assert.equal(f.params.options.aiId,'@native-local');assert.equal(f.params.options.shell,false);
 assert.equal((await f.g.run({name:'list_windows',binding:b})).failed,true);assert.equal(f.calls.length,0);
 assert.match((await f.g.run({name:'connect_mouse',binding:b})).text,/123456.*локального подключения/);
 assert.equal((await f.g.run({name:'connect_mouse',binding:bind()})).failed,true);
 assert.equal((await f.g.run({name:'list_windows',binding:b})).failed,true);
 assert.equal(f.g.confirm('123456'),true);assert.equal(f.g.state().phase,'connected');
 assert.equal((await f.g.run({name:'list_windows',binding:b})).text,'shared data');
 f.advance(5*60000);assert.equal(f.g.usable(),false);
 assert.equal((await f.g.run({name:'list_windows',binding:b})).failed,true);
 f.g.stop();assert.equal(f.stops,1);
});
test('owner revoke, profile change and abort invalidate only the local grant',async()=>{
 for(const revoke of [f=>f.revoke(),f=>{f.browser.session={};},f=>{f.browser.project='new';},f=>{f.browser.privateMode=true;},f=>f.abort.abort()]){
  const f=fixture(),b=bind();await f.g.run({name:'connect_mouse',binding:b});f.g.confirm('123456');
  revoke(f);assert.equal(f.g.usable(),false);assert.equal((await f.g.run({name:'read_window',binding:b})).failed,true);
  assert.equal(await f.params.approve({},new AbortController().signal),false);f.g.stop();assert.equal(f.stops,1);
 }
});
test('read only never approves a mutation, control always delegates to the native approver',async()=>{
 const a=fixture({options:{scope:'room'}});assert.equal(a.params.options.control,false);
 assert.equal(await a.params.approve({},undefined),false);assert.equal(a.approval,0);a.g.stop();
 const b=fixture();assert.equal(await b.params.approve({},undefined),true);assert.equal(b.approval,1);b.g.stop();
});
test('rejects scope or control without a trustworthy native consent / approver',()=>{
 assert.throws(()=>fixture({ownerValid:()=>false}),/consent/);
 assert.throws(()=>fixture({approve:undefined}),/permissions/);
 assert.throws(()=>fixture({options:{scope:'selected',ids:['x','x']}}),/selection/);
});
test('persistent room outlives 15 minutes, pauses outside room and revokes on stop',async()=>{
 const f=fixture({options:{scope:'room',control:true,persistentRoom:true}}),binding=bind();
 const bank=f.browser.mouseDesktops.bank;
 await f.g.run({name:'connect_mouse',binding});
 assert.ok(f.g.confirm('123456'));
 f.advance(86_400_000);
 assert.ok(f.g.usable());assert.ok(f.params.sessionConsent());
 bank.active='elsewhere';
 assert.equal(f.params.sessionConsent(),false);
 assert.ok((await f.g.run({name:'list_windows',binding})).failed);
 bank.active=undefined;
 assert.equal((await f.g.run({name:'list_windows',binding})).text,'shared data');
 f.g.stop();assert.equal(f.g.usable(),false);
});
