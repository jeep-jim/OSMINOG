'use strict';
// Controlled event ordering only. Execute both real sequence bodies and the
// real acknowledged input helper without claiming an installed User32 result.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {EventEmitter}=require('node:events'),{PassThrough,Writable}=require('node:stream');
const {runKeySequence,ORDERS}=require('./mouse-665-windows-capture-input.cjs');
const SOURCES={
 system:{file:'mouse-665-windows-system-menu-capture-smoke.cjs',assertion:'assertSystem',assertionEnd:'\nasync function systemObserver',wait:'until',end:'\n const cancel=',budget:8000},
 views:{file:'mouse-665-windows-native-menu-capture-smoke.cjs',assertion:'assertMenuState',assertionEnd:'\nasync function menuChild',wait:'phaseUntil',end:'\n async function inputFile',budget:6000}
};
function actualFunctions(kind){
 const spec=SOURCES[kind],source=fs.readFileSync(path.join(__dirname,spec.file),'utf8');
 const begin=source.indexOf(' async function sequence('),end=source.indexOf(spec.end,begin);
 const assertionStart=source.indexOf('function '+spec.assertion+'('),assertionEnd=source.indexOf(spec.assertionEnd,assertionStart);
 const wait=source.split('\n').find(line=>line.includes('const '+spec.wait+'=async('));
 assert.ok(begin>0&&end>begin&&assertionStart>0&&assertionEnd>assertionStart&&wait,'actual producer functions must be present');
 return wait+'\n'+source.slice(assertionStart,assertionEnd)+'\n'+source.slice(begin,end)+'\nglobalThis.run=(order,options)=>sequence(order,options);';
}
function sequenceFixture(kind,{effect='delayed',disabled=false,keyDelay=0}={}){
 const spec=SOURCES[kind],commands=[],posted=[],events=[];let clock=1000,pendingAlt=false,pendingKey=null,sentS=false;
 const state={source:'User32-WH_GETMESSAGE',installed:true,owned:true,pid:101,windowNumber:303,threadId:202,currentThreadId:202,
  menuCount:1,captureWindow:303,buttonRegion:true,screenAlreadyAllowed:true,shortcutEnabled:!disabled,
  systemMenu:true,systemMenuLive:true,nativeMenuOwner:303,nativeMenuFlags:20,menuEpoch:9,menuBeganAt:900,
  nativeMenuEnterCount:1,nativeMenuExitCount:0,nativeMenuCancelCount:0,altDeferredCount:0,altReplayedCount:0,
  controlDown:false,altDown:false,sDown:false,spaceDown:false,altDeferred:false};
 const row={menu:{closedAt:null},menuState:{...state}},owner={pid:101,hwnd:'303'};
 const globalCapture={editor:null,busy:false,requests:7,captureCount:16};
 const closeMenu=()=>{row.menu.closedAt=clock;state.systemMenuLive=false;state.menuCount=0;};
 function advance(ms){
  clock+=ms;events.push({kind:'wait',at:clock});
  if(pendingKey&&clock>=pendingKey.at){state[pendingKey.key]=true;pendingKey=null;}
  if(pendingAlt&&!pendingKey&&effect!=='missing'){
   pendingAlt=false;state.altDeferred=true;state.altDeferredCount++;events.push({kind:'deferred',at:clock});
   if(effect==='closed')closeMenu();
  }
 }
 const runtime={platform:'win32',pid:101,argv:[kind==='system'?'--mouse-665-owner-write':'--mouse-662-notebook-smoke'],
  env:{CI:'true',MOUSE_TEST_PROFILE:'C:\\fixture\\Profile',MOUSE_WINDOWS_TEST_PYTHON:'C:\\Python\\python.exe',MOUSE_WINDOWS_TEST_DRIVER:'C:\\source\\tools\\mouse665-windows-input.py'}};
 runtime.env[kind==='system'?'MOUSE_665_OWNER_CONFIG':'MOUSE_662_NOTEBOOK_CONFIG']='C:\\fixture\\config.json';
 const handle=Buffer.alloc(8);handle.writeBigUInt64LE(303n);
 const win={getNativeWindowHandle:()=>handle},priority={capturePriorityState:()=>({...state})};
 function spawn(_python,args){
  const request=JSON.parse(args[2]),child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();
  const emit=value=>child.stdout.write('MOUSE_665_CAPTURE_INPUT '+JSON.stringify(value)+'\n');
  child.stdin=new Writable({write(chunk,_encoding,done){
   const command=String(chunk).trim();commands.push(command);events.push({kind:command,at:clock});
   if(command==='abort'){
    const cleanup=[];
    for(const [key,field]of [['S','sDown'],['ALT','altDown'],['CTRL','controlDown']])if(state[field]){cleanup.push({key,down:false,sent:1});state[field]=false;}
    queueMicrotask(()=>{emit({type:'done',passed:false,phaseCount:posted.length,cleanup});child.emit('close',1);});done();return;
   }
   if(command==='done '+ORDERS[request.order].length){
    queueMicrotask(()=>{emit({type:'done',passed:true,phaseCount:posted.length,cleanup:[]});child.emit('close',0);});done();return;
   }
   const index=Number(command.slice(5));assert.equal(index,posted.length);
   const [key,down]=ORDERS[request.order][index],field={CTRL:'controlDown',ALT:'altDown',S:'sDown'}[key];
   state[field]=down;
   if(key==='ALT'&&down&&!disabled&&!state.altDeferred){
    pendingAlt=true;
    if(keyDelay){state.altDown=false;pendingKey={key:'altDown',at:clock+keyDelay};}
   }
   if(key==='ALT'&&disabled&&(kind==='views'?down:!down))closeMenu();
   if(key==='ALT'&&!down&&!disabled&&!sentS){state.altDeferred=false;closeMenu();}
   if(key==='S'&&down){
    sentS=true;
    if(!disabled){assert.equal(state.altDeferred,true,'S must follow the observed menu effect');state.altDeferred=false;closeMenu();globalCapture.editor={};globalCapture.requests++;globalCapture.captureCount++;}
   }
   const phase={type:'phase',index,key,down,sent:1,postedAt:clock};posted.push(phase);
   queueMicrotask(()=>emit(phase));done();
  }});
  queueMicrotask(()=>emit({type:'ready',request,at:clock}));return child;
 }
 const context={assert,Buffer,win,owner,row,globalCapture,platform:priority,priority,
  native:()=>({...state}),status:()=>({...state}),wallNow:()=>clock,Date:{now:()=>clock},
  delay:async ms=>{advance(ms);await Promise.resolve();},setTimeout:(resolve,ms)=>{advance(ms);queueMicrotask(resolve);},
  retainKeyPhaseFailure:()=>assert.fail('This fixture varies the menu effect, not a missing key state'),
  runKeySequence:options=>runKeySequence({...options,runtime,spawn})};
 vm.runInNewContext(actualFunctions(kind),context,{filename:spec.file+' actual sequence',timeout:1000});
 return{run:(order,options={})=>context.run(order,{positive:!disabled,disabled,...options}),commands,posted,events,state,row,globalCapture,elapsed:()=>clock-1000};
}
for(const [kind,spec]of Object.entries(SOURCES)){
 test(kind+' waits for the real modifier effect before acknowledging each staggered screenshot order',async()=>{
  for(const order of ['ctrl-alt-s','alt-ctrl-s','alt-repeat-ctrl-s']){
   const f=sequenceFixture(kind),receipt=await f.run(order);
   assert.equal(receipt.done.passed,true);assert.deepEqual(receipt.done.cleanup,[]);
   assert.deepEqual(receipt.phases.map(p=>[p.native.key,p.native.down]),ORDERS[order]);
   for(const phase of receipt.phases.filter(p=>p.native.key==='ALT'&&p.native.down))assert.equal(phase.observed.native.altDeferred,true);
   assert.equal(f.elapsed(),25);assert.equal(f.state.altDeferredCount,1);
   assert.equal(f.globalCapture.requests,8);assert.equal(f.globalCapture.captureCount,17);
   const deferred=f.events.findIndex(e=>e.kind==='deferred'),s=ORDERS[order].findIndex(([key,down])=>key==='S'&&down);
   assert.ok(deferred>=0&&deferred<f.events.findIndex(e=>e.kind==='next '+s));
  }
 });
 test(kind+' absent menu effect refuses S within the original phase deadline, including dequeue time',async()=>{
  for(const keyDelay of [0,50]){
   const f=sequenceFixture(kind,{effect:'missing',keyDelay});
   await assert.rejects(f.run('ctrl-alt-s'),/timed out: processed .*menu Alt deferral/);
   assert.equal(f.elapsed(),spec.budget);assert.deepEqual(f.commands,['next 0','next 1','abort']);
   assert.deepEqual(f.posted.map(p=>p.key),['CTRL','ALT']);assert.equal(f.globalCapture.requests,7);
  }
 });
 test(kind+' menu closure while the modifier is processing still refuses the next input',async()=>{
  const f=sequenceFixture(kind,{effect:'closed'});
  await assert.rejects(f.run('ctrl-alt-s'),error=>error.code==='ERR_ASSERTION');
  assert.equal(f.elapsed(),25);assert.deepEqual(f.commands,['next 0','next 1','abort']);
  assert.equal(f.state.altDeferredCount,1);assert.equal(f.globalCapture.requests,7);
 });
 test(kind+' ordinary Alt release still dismisses the menu without a screenshot',async()=>{
  for(const order of ['alt-only','ctrl-alt-no-s']){
   const f=sequenceFixture(kind),receipt=await f.run(order,{positive:false});
   assert.equal(receipt.done.passed,true);assert.ok(f.row.menu.closedAt!==null);
   assert.equal(f.state.systemMenuLive,false);assert.equal(f.elapsed(),25);
   assert.equal(f.globalCapture.requests,7);assert.equal(f.globalCapture.captureCount,16);assert.equal(f.globalCapture.editor,null);
   assert.equal(f.commands.at(-1),'done '+ORDERS[order].length);
  }
 });
 test(kind+' disabled shortcut keeps its ordinary dismissal path and never waits for deferral',async()=>{
  for(const order of ['alt-only','ctrl-alt-s']){
   const f=sequenceFixture(kind,{disabled:true,effect:'missing'}),receipt=await f.run(order);
   assert.equal(receipt.done.passed,true);assert.equal(f.elapsed(),0);assert.equal(f.state.altDeferredCount,0);
   assert.ok(f.row.menu.closedAt!==null);assert.equal(f.state.systemMenuLive,false);
   assert.equal(f.globalCapture.requests,7);assert.equal(f.globalCapture.captureCount,16);assert.equal(f.globalCapture.editor,null);
   assert.equal(f.commands.at(-1),'done '+ORDERS[order].length);
  }
 });
}
