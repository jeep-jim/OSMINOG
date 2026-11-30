'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const {EventEmitter} = require('node:events');
const {PortService} = require('./mouse-port.cjs');
const {inputCommand,controlState,inputResult} = require('./mouse-port-input.cjs');
const {PortLan,ScreenFrames} = require('./mouse-port-lan.cjs');
const enabled = {type:'control-state',available:true,consent:true,enabled:true,locked:false,screenReady:true,needsScreenPermission:false,keepAwake:false};
const gesture = {kind:'gesture',points:[{x:0,y:0},{x:1,y:1}],durationMs:400,width:486,height:1080};

test('input schemas bound coordinates, UTF-8, keys and claimed phone grants',()=>{
  assert.deepEqual(inputCommand(gesture,{normalized:true}).points,[{x:0,y:0},{x:10000,y:10000}]);
  assert.equal(inputCommand({kind:'text',text:'Привет 🐭'}).text,'Привет 🐭');
  for(const v of [{...gesture,points:[{x:-1,y:0}]},{...gesture,durationMs:3001},{...gesture,width:0},{kind:'text',text:'🙂'.repeat(1025)},{kind:'text',text:'\ud800'},{kind:'key',key:'arbitrary-command'},{kind:'key',key:'home',shell:'x'}]) assert.throws(()=>inputCommand(v,{normalized:true}));
  assert.throws(()=>controlState({...enabled,consent:false}));
  assert.throws(()=>inputResult({type:'input-result',id:'a'.repeat(32),ok:true,reason:'locked'}));
});

function fixture(t) {
  const contents=new EventEmitter(),win=new EventEmitter(),sent=[];
  Object.assign(contents,{isDestroyed:()=>false,getURL:()=> 'file:///owned/index.html',send:(...v)=>sent.push(v)});
  Object.assign(win,{isDestroyed:()=>false,webContents:contents});
  let serial=0,privateMode=false;
  const service=new PortService({electron:{},win,entry:'file:///owned/index.html',trusted(){},platform:'darwin',uuid:()=> 'capture-'+(++serial),isPrivate:()=>privateMode});
  const lan=service.lanAdapter(),inputs=[];
  lan.ready=()=>{};lan.input=async command=>{inputs.push(command);return {ok:true,reason:'ok'};};lan.resume=()=>({requested:true});
  function connect() {
    lan.emit('screen',{type:'screen-config',codec:'h264',width:486,height:1080});
    const args={id:service.session.id,captureId:service.session.captureId};
    service.lanVideoReady(args);lan.emit('screen',{type:'frame',data:Buffer.from('owned controller fixture, not video'),pts:0,keyFrame:true});
    service.captureStarted({...args,width:486,height:1080});
    lan.emit('control',{...enabled});return args;
  }
  t.after(()=>{service.clearDeadline();lan.dispose();});
  return {service,lan,inputs,sent,connect,setPrivate:v=>{privateMode=v;}};
}
test('main controller binds input to current drawn frame and honors local opt-out through new phone states',async t=>{
  const f=fixture(t),args=f.connect();
  await f.service.command('lan-input',{...args,sequence:1,...gesture});
  assert.deepEqual(f.inputs[0].points,[{x:0,y:0},{x:10000,y:10000}]);
  await assert.rejects(f.service.command('lan-input',{...args,sequence:1,kind:'key',key:'home'}));
  await assert.rejects(f.service.command('lan-input',{...args,sequence:2,...gesture,width:480}));
  f.service.consent({...args,name:'input',enabled:false});f.lan.emit('control',{...enabled});
  await assert.rejects(f.service.command('lan-input',{...args,sequence:3,kind:'key',key:'home'}));
  f.service.consent({...args,name:'input',enabled:true});
  await f.service.command('lan-input',{...args,sequence:4,kind:'text',text:'Привет'});
  f.setPrivate(true);await assert.rejects(f.service.command('lan-input',{...args,sequence:5,kind:'key',key:'home'}));
  assert.equal(f.inputs.length,2);
});
test('phone lock pauses only media and the same pane resumes with a new capture identity',async t=>{
  const f=fixture(t),old=f.connect();
  f.lan.emit('control',{...enabled,enabled:false,locked:true,screenReady:false});
  assert.equal(f.service.session.status,'paused');assert.equal(f.service.lan,f.lan);assert.equal(f.service.session.id,old.id);
  await assert.rejects(f.service.command('lan-input',{...old,sequence:1,kind:'key',key:'home'}));
  assert.deepEqual(f.service.captureEnded({...old,reason:'paused'}),{ok:true});
  assert.deepEqual(f.service.lanResume(old),{requested:true});
  const current=f.connect();assert.equal(current.id,old.id);assert.notEqual(current.captureId,old.captureId);
  await assert.rejects(f.service.command('lan-input',{...old,sequence:2,kind:'key',key:'home'}));
  await f.service.command('lan-input',{...current,sequence:1,kind:'key',key:'home'});
});
test('late input results cannot become success after local revocation or capture replacement',async t=>{
  const f=fixture(t),args=f.connect();let reply;
  f.lan.input=()=>new Promise(resolve=>{reply=resolve;});
  const request=f.service.command('lan-input',{...args,sequence:1,kind:'key',key:'home'}),denied=assert.rejects(request,/приостановлено/);
  f.service.consent({...args,name:'input',enabled:false});reply({ok:true,reason:'ok'});await denied;
});
test('paused LAN drops partial old media and accepts a fresh configuration without losing its pair',()=>{
  const companion=new EventEmitter();Object.assign(companion,{state:()=>({status:'ready'}),stop(){},dispose(){}});
  const lan=new PortLan({companion});lan.active=true;lan.frames=new ScreenFrames();const packets=[];lan.on('screen',v=>packets.push(v));
  companion.emit('screen',{type:'screen-config',codec:'h264',width:486,height:1080});
  const part={type:'screen-frame',sequence:1,pts:0,key:true,config:false,parts:2,part:0,data:Buffer.from('a').toString('base64url')};
  companion.emit('screen',part);companion.emit('screen-state',{type:'screen-state',state:'locked',needsPermission:false});
  companion.emit('screen',{...part,part:1});assert.equal(lan.active,true);assert.equal(packets.length,1);
  companion.emit('screen',{type:'screen-config',codec:'h264',width:486,height:1080});
  companion.emit('screen',{...part,parts:1});assert.equal(packets.at(-1).type,'frame');assert.equal(lan.active,true);lan.dispose();
});
