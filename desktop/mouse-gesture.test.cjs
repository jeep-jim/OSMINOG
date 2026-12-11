'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {install,KEY,CHANNEL,EVENT,PAGE_CHANNEL,PAGE_RECOGNIZER}=require('./mouse-gesture.cjs');
const {installIPCSwitch}=require('./mouse-private-core.cjs');
const {createMouseDesktopGesture}=require('./mouse/desktop-gesture.js');
const Wheel=require('./mouse/desktop-wheel.js');
const Feedback=require('./mouse-gesture-feedback.cjs');

async function fixture({directRooms=false,completed=false,retiredCompleted=false,enabled=()=>true,readNativePhase=()=>null,retainNativeWheelOwner=()=>false,powerMonitor=null}={}){
 const handlers=new Map(),writes=[],sent=[],timers=new Map(),data={[KEY]:{completed},mouseDesktopGestureHintV1:{completed:retiredCompleted},unrelated:{keep:true}};
 const ipcMain=new EventEmitter();ipcMain.handle=(name,handler)=>handlers.set(name,handler);
 const win=new EventEmitter();win.webContents=new EventEmitter();win.isDestroyed=win.webContents.isDestroyed=()=>false;win.isFocused=()=>true;
 win.webContents.send=(channel,packet)=>{sent.push({channel,packet});win.webContents.emit(channel,packet);};
 const event={sender:win.webContents},router=installIPCSwitch(ipcMain,()=>win.webContents);
 let active='b',privateMode=null,busy=false,time=1000,nextTimer=0;
 const store={get:async key=>({[key]:structuredClone(data[key])}),set:async value=>{writes.push(structuredClone(value));Object.assign(data,structuredClone(value));}};
 const normalPage={id:'normal',visible:true,nativeVisible:true,view:{webContents:{mainFrame:{},isDestroyed:()=>false,getURL:()=> 'https://fixture.example/'}}};normalPage.view.getVisible=()=>normalPage.nativeVisible;
 const normalBrowser={tabs:new Map([[normalPage.id,normalPage]]),mouseDesktops:{bank:{members:{normal:'b'}}}};let browser=normalBrowser;
 const service={state:()=>({desktopId:active,desktops:{active,items:['a','b','c'].map(id=>({id,active:id===active}))}})};
 const controller=await install({win,store,ipcMain,enabled,directRooms,readNativePhase,retainNativeWheelOwner,powerMonitor,trusted:e=>{if(e!==event)throw Error('Untrusted frame');},getContext:()=>({privateMode,busy,desktopService:service,browser}),now:()=>time,setTimer:fn=>{const id=++nextTimer;timers.set(id,fn);return id;},clearTimer:id=>timers.delete(id)});
 const command=(action,args)=>handlers.get(CHANNEL)(event,action,args);
 const wheel=direction=>command('wheel',{direction});
 const latest=()=>sent.filter(item=>item.channel===EVENT).at(-1)?.packet;
 const closedWheel=async(direction='left',scope='panel')=>{const deltaX=direction==='left'?56:-56;await command('wheel',{scope,deltaX,deltaY:0});time+=20;await command('wheel',{scope,deltaX,deltaY:0});};
 const pageWheel=(p=normalPage,args={deltaX:56,deltaY:0},frame=p.view.webContents.mainFrame)=>ipcMain.emit(PAGE_CHANNEL,{sender:p.view.webContents,senderFrame:frame},{scope:'page',...args});
 return{win,store,handlers,event,router,controller,command,wheel,closedWheel,pageWheel,normalPage,normalBrowser,ipcMain,latest,service,now:()=>time,sent,writes,timers,data,advance:ms=>{time+=ms;},active:()=>active,setActive:id=>{active=id;},setBusy:value=>{busy=value;},privateSession:value=>{privateMode=value;if(value){const p={id:'private',visible:true,view:{webContents:{mainFrame:{},isDestroyed:()=>false,getURL:()=> 'https://fixture.example/'},getVisible:()=>true}};browser={tabs:new Map([[p.id,p]]),mouseDesktops:{bank:{members:{private:'b'}}}};}else browser=normalBrowser;router.use(value?new Map([[CHANNEL,router.normal.get(CHANNEL)]]):null);return browser;}};
}

test('only trusted wheel requests while Nora is open dispatch the adjacent desktop',async()=>{
 const f=await fixture();
 f.wheel('left');assert.equal(f.sent.length,0);
 await f.command('context',{open:true});await assert.rejects(f.command('wheel',{direction:'up'}),/направление/);f.win.emit('swipe',{},'left');f.win.emit('wheel',{deltaX:400});assert.equal(f.sent.length,0,'system swipes and out-of-panel wheels are not registered');
 f.wheel('right');assert.deepEqual(f.latest(),{id:'wheel-1',direction:'right',from:'b',to:'a',source:'nora-wheel'});
 f.wheel('right');f.wheel('left');assert.equal(f.sent.length,1,'one outstanding wheel request may produce only one switch');
 const unchanged=await f.command('finish',{id:f.latest().id,changed:true});assert.equal(unchanged.completed,false);assert.equal(f.writes.length,0);
 f.advance(200);f.wheel('left');assert.equal(f.latest().to,'c');f.setActive('c');
 const done=await f.command('finish',{id:f.latest().id,changed:true});assert.equal(done.completed,true);assert.equal(done.learned,true);
 assert.deepEqual(f.writes,[{[KEY]:{completed:true}}]);assert.deepEqual(f.data.unrelated,{keep:true});f.controller.dispose();
});

test('an animation acknowledgement cannot learn the gesture unless the actual bank selected its exact target',async()=>{
 const f=await fixture();await f.command('context',{open:true});f.wheel('left');const id=f.latest().id;
 f.setActive('a');const wrongTarget=await f.command('finish',{id,changed:true});assert.equal(wrongTarget.completed,false);assert.equal(wrongTarget.learned,false);
 const forged=await f.command('finish',{id:'ordinary-button-click',changed:true});assert.equal(forged.accepted,false);assert.equal(f.writes.length,0);f.controller.dispose();
});

test('desktop edges, closed Nora, privacy transitions and unfocused windows do not dispatch',async()=>{
 const f=await fixture();await f.command('context',{open:true});f.setActive('a');f.wheel('right');assert.equal(f.sent.length,0);
 f.setActive('c');f.wheel('left');assert.equal(f.sent.length,0);
 f.setActive('b');f.setBusy(true);f.wheel('left');f.setBusy(false);f.win.isFocused=()=>false;f.wheel('left');assert.equal(f.sent.length,0);
 f.win.isFocused=()=>true;await f.command('context',{open:false});f.wheel('left');assert.equal(f.sent.length,0);f.controller.dispose();
});

test('completion expires or is invalidated by closing Nora and main-frame navigation',async()=>{
 const f=await fixture();await f.command('context',{open:true});f.wheel('left');let id=f.latest().id;f.setActive('c');f.advance(5001);
 assert.equal((await f.command('finish',{id,changed:true})).completed,false);
 f.setActive('b');f.wheel('left');id=f.latest().id;await f.command('context',{open:false});f.setActive('c');assert.equal((await f.command('finish',{id,changed:true})).completed,false);
 f.advance(200);f.setActive('b');await f.command('context',{open:true});f.wheel('left');id=f.latest().id;f.win.webContents.emit('did-start-navigation',{},'file:///shell',false,true);f.setActive('c');
 assert.equal((await f.command('finish',{id,changed:true})).completed,false);assert.equal(f.writes.length,0);assert.equal(f.timers.size,0);f.controller.dispose();
});

test('private completion stays in that session and never writes the normal profile',async()=>{
 const f=await fixture();const first={};f.privateSession(first);await f.command('context',{open:true});f.wheel('left');f.setActive('c');
 assert.equal((await f.command('finish',{id:f.latest().id,changed:true})).learned,true);assert.equal(f.writes.length,0);
 await f.command('context',{open:false});await f.command('context',{open:true});assert.equal((await f.command('state')).learned,true);
 f.privateSession({});assert.equal((await f.command('state')).learned,false);f.privateSession(null);assert.equal((await f.command('state')).learned,false);assert.equal(f.writes.length,0);f.controller.dispose();
});

test('fresh and already learned normal profiles keep their pre-private baseline through private completion',async()=>{
 for(const completed of [false,true]){
  const f=await fixture({completed}),expectedWrites=completed?0:1;
  try{
   const initial=structuredClone(f.data[KEY]);assert.equal((await f.command('state')).learned,completed);
   await f.closedWheel();const normalRequest=f.latest();f.setActive(normalRequest.to);
   const normal=await f.command('finish',{id:normalRequest.id,changed:true});assert.equal(normal.completed,true);assert.equal(normal.learned,true);
   const beforePrivate=structuredClone((await f.store.get(KEY))[KEY]);assert.deepEqual(beforePrivate,{completed:true});
   if(completed)assert.deepEqual(beforePrivate,initial);else assert.notDeepEqual(beforePrivate,initial);assert.equal(f.writes.length,expectedWrites);
   f.advance(500);f.setActive('b');f.privateSession({});assert.equal((await f.command('state')).learned,false);
   await f.closedWheel();const privateRequest=f.latest();assert.notEqual(privateRequest.id,normalRequest.id);f.setActive(privateRequest.to);
   const privateResult=await f.command('finish',{id:privateRequest.id,changed:true});assert.equal(privateResult.completed,true);assert.equal(privateResult.learned,true);
   assert.equal(f.writes.length,expectedWrites);assert.deepEqual((await f.store.get(KEY))[KEY],beforePrivate);
   f.privateSession(null);assert.equal((await f.command('state')).learned,true);assert.deepEqual((await f.store.get(KEY))[KEY],beforePrivate);assert.equal(f.writes.length,expectedWrites);
  }finally{f.controller.dispose();}
 }
});

test('a stale wheel request cannot mark completion in a different privacy session',async()=>{
 const f=await fixture();await f.command('context',{open:true});f.wheel('left');const id=f.latest().id;
 f.privateSession({});f.setActive('c');assert.equal((await f.command('finish',{id,changed:true})).completed,false);assert.equal(f.writes.length,0);f.controller.dispose();
});

test('trusted IPC, disposal and persisted normal completion retain their boundaries',async()=>{
 const f=await fixture({completed:true});assert.equal((await f.command('state')).learned,true);
 await assert.rejects(f.handlers.get(CHANNEL)({sender:{}},'state'),/Untrusted/);
 await assert.rejects(f.command('context',{open:'yes'}),/Некорректное/);
 await assert.rejects(f.command('invented'),/Неизвестная/);
 await f.command('context',{open:true});f.wheel('left');f.setActive('c');assert.equal((await f.command('finish',{id:f.latest().id,changed:true})).completed,true);assert.equal(f.writes.length,0,'completed profiles are not rewritten');
 f.controller.dispose();assert.equal(f.win.listenerCount('swipe'),0);assert.equal(f.timers.size,0);await assert.rejects(f.command('state'),/недоступны/);
 const other=await fixture({retiredCompleted:true});assert.equal((await other.command('state')).learned,false,'retired three-finger training does not suppress the corrected two-finger hint');assert.equal((await other.command('state')).supported,true);assert.equal(other.win.listenerCount('swipe'),0);other.controller.dispose();
});

test('window destruction clears gesture listeners and pending completion without reading its native getter',async()=>{
 const f=await fixture(),shell=f.win.webContents;
 await f.command('context',{open:true});f.wheel('left');assert.equal(f.timers.size,1);
 assert.equal(shell.listenerCount('did-start-navigation'),1);assert.equal(shell.listenerCount('render-process-gone'),1);
 let invalidReads=0;f.win.isDestroyed=()=>true;
 Object.defineProperty(f.win,'webContents',{get(){invalidReads++;throw Error('Object has been destroyed');}});
 let laterCleanup=false;f.win.once('closed',()=>{laterCleanup=true;});
 assert.doesNotThrow(()=>f.win.emit('closed'));assert.doesNotThrow(()=>f.controller.dispose());
 assert.equal(invalidReads,0);assert.equal(laterCleanup,true);assert.equal(f.win.listenerCount('swipe'),0);assert.equal(f.timers.size,0);
 assert.equal(shell.listenerCount('did-start-navigation'),0);assert.equal(shell.listenerCount('render-process-gone'),0);assert.equal(f.writes.length,0);
});

class Element{
 constructor(){this.children=[];this.listeners=new Map();this.hidden=false;this.open=false;this.inert=false;this.attributes=new Map();this.parent=null;}
 setAttribute(key,value){this.attributes.set(key,String(value));}
 set innerHTML(value){this.markup=value;this.details=new Element();}
 querySelector(selector){return selector==='details'?this.details:null;}
 append(node){this.children.push(node);node.parent=this;}
 remove(){if(this.parent)this.parent.children=this.parent.children.filter(node=>node!==this);}
 addEventListener(name,fn){this.listeners.set(name,fn);}
 removeEventListener(name){this.listeners.delete(name);}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function uiFixture({changeBank=true,fail=false,open=true,disabled=false,classicTabId='',rooms=null,nativeOptions={}}={}){
 const native=await fixture(nativeOptions),observers=[],oldDocument=global.document,oldObserver=global.MutationObserver,oldWindow=global.window,windowListeners=new Map();
 if(rooms)native.service.state=()=>({desktopId:native.active(),desktops:{active:native.active(),items:rooms.map(id=>({id}))}});
 global.document={createElement:()=>new Element()};global.MutationObserver=class{constructor(fn){this.fn=fn;observers.push(this);}observe(){}disconnect(){this.disconnected=true;}};
 global.window={document:global.document,innerHeight:800,performance:{now:native.now},getComputedStyle:node=>node.style||{overflowX:'visible',overflowY:'visible'},addEventListener:(name,fn)=>windowListeners.set(name,fn),removeEventListener:name=>windowListeners.delete(name)};
 const tray=new Element(),content=new Element(),model={desktopId:'b',state:{desktopId:'b'},classicTabId},errors=[];tray.open=open;tray.hidden=!open;
 let calls=0,returns=0,resolveSwitch,changed=0,ui;
 let settingsChanged;const windows=[],N={test:true,platform:nativeOptions.directRooms?'win32':undefined,onSettings:callback=>{settingsChanged=callback;return()=>{settingsChanged=null;};},window:async action=>{windows.push(action);},desktopGesture:native.command,onDesktopSwipe:fn=>{native.win.webContents.on(EVENT,fn);return()=>native.win.webContents.removeListener(EVENT,fn);}};
 const switchTarget=async(id,wasOpen)=>{calls++;assert.equal(tray.open,wasOpen);assert.equal(tray.hidden,!wasOpen);await new Promise(resolve=>{resolveSwitch=resolve;});if(fail)throw Error('switch failed');model.desktopId=id;if(changeBank)native.setActive(id);return true;};
 const browserSource=require('node:fs').readFileSync(require('node:path').join(__dirname,'mouse/browser.js'),'utf8'),returnSource=browserSource.match(/^ function returnToGrid\(\)\{[^\n]+\}$/m)?.[0];assert.ok(returnSource,'Use the actual classic-to-grid handler');
 const restore=new Function('m','N','renderTree','applySide','setStatus','return ('+returnSource+');')(model,N,()=>{void ui?.sync();},()=>{},error=>errors.push(error));
 ui=createMouseDesktopGesture({N,tray,content,model,returnToGrid:()=>{returns++;return restore();},disabled:()=>disabled,now:native.now,changed:()=>changed++,status:error=>errors.push(error),switchBehind:id=>switchTarget(id,true),switchClosed:id=>switchTarget(id,false)});
 await ui.ready;
 const target={closest:selector=>selector==='.desktop-list,.desktop-gesture-hint'?target:null};
 const input=(values={})=>{const event={isTrusted:true,target,cancelable:true,defaultPrevented:false,deltaX:0,deltaY:0,deltaMode:0,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},...values};content.listeners.get('wheel')?.(event);return event;};
 const wheel=direction=>input({deltaX:direction==='left'?72:-72});
 const control={nodeType:1,matches:selector=>selector==='#desktops-button'};
 const windowInput=(values={})=>{const event={isTrusted:true,target:control,cancelable:true,defaultPrevented:false,deltaX:0,deltaY:0,deltaMode:0,composedPath:()=>[control],preventDefault(){this.defaultPrevented=true;},...values};windowListeners.get('wheel')?.(event);return event;};
 return{...native,N,ui,settings:value=>settingsChanged?.(value),tray,content,model,errors,input,wheel,windowInput,windowListeners,windows,returns:()=>returns,setDisabled:value=>{disabled=value;},calls:()=>calls,changes:()=>changed,finish:()=>resolveSwitch(),dispose:()=>{ui.dispose();native.controller.dispose();global.document=oldDocument;global.MutationObserver=oldObserver;global.window=oldWindow;}};
}

function noraWheelObserverFixture({bubbleOnly=false}={}){
 const vm=require('node:vm'),source=require('node:fs').readFileSync(require.resolve('./mouse-665-windows-gesture-smoke.cjs'),'utf8'),moduleScope={module:{exports:{}},require:()=>({})};
 vm.runInNewContext(source,moduleScope);const helpers=moduleScope.module.exports.noraWheelObservation,registrations=[],removals=[];
 const scope={addEventListener(type,listener,options){assert.equal(type,'wheel');registrations.push({listener,capture:bubbleOnly?false:options===true||options?.capture===true,passive:options?.passive===true});},removeEventListener(type,listener,capture){assert.equal(type,'wheel');removals.push({listener,capture});const index=registrations.findIndex(row=>row.listener===listener);if(index>=0)registrations.splice(index,1);}};
 scope.window=scope;vm.createContext(scope);const js=async code=>vm.runInContext(code,scope);
 const poll=source.match(/async\(\)=>\{observed=\(await js\('__mouse665ShellWheels'\)\)\.find\([^;]+;return observed;\}/)?.[0];assert.ok(poll,'Run the installed smoke driver\'s unchanged trusted calibration predicate');
 const sample=new Function('js','let observed;return ('+poll+');')(js);
 // Model DOM phase ordering around the actual product handler. This portable
 // harness does not claim browser dispatch or native Windows input delivery.
 function dispatch(onWheel,values={}){
  const target={closest:selector=>selector==='.desktop-list,.desktop-gesture-hint'?target:null};let product=false;
  const event={isTrusted:true,target,cancelable:true,defaultPrevented:false,deltaX:0,deltaY:2,deltaMode:0,stopped:false,preventDefault(){assert.equal(product,true,'The passive observer cannot cancel an event');this.defaultPrevented=true;},stopPropagation(){assert.equal(product,true,'The observer cannot stop propagation');this.stopped=true;},...values};
  for(const row of [...registrations])if(row.capture)row.listener(event);
  product=true;onWheel(event);product=false;
  if(!event.stopped)for(const row of [...registrations])if(!row.capture)row.listener(event);
  return event;
 }
 return{...helpers,scope,js,registrations,removals,sample,dispatch};
}

test('installed65 Nora wheel observes the actual product stopPropagation boundary in passive capture',async()=>{
 for(const bubbleOnly of [true,false]){
  const f=await uiFixture(),probe=noraWheelObserverFixture({bubbleOnly});
  try{
   probe.installNoraWheelObserver(probe.scope);assert.equal(probe.registrations[0].passive,true);
   const event=probe.dispatch(f.content.listeners.get('wheel'));assert.equal(event.stopped,true);assert.equal(event.defaultPrevented,true);
   assert.equal(f.ui.diagnostics().lastInput.delta,2);assert.equal(f.ui.diagnostics().lastInput.trusted,true);assert.equal(f.calls(),0,'Calibration remains below the real selection threshold');
   const sample=await probe.sample();if(bubbleOnly)assert.equal(sample,undefined,'The former bubble phase cannot observe this handled event');else{assert.equal(sample.trusted,true);assert.equal(sample.deltaY,2);assert.equal(probe.scope.__mouse665ShellWheels.length,1);}
   probe.scope.__mouse665NoraWheelObserver.stop();
  }finally{f.dispose();}
 }
});

test('installed65 Nora wheel keeps the actual trusted nonzero predicate and preserves bounded raw events',async()=>{
 const f=await uiFixture(),probe=noraWheelObserverFixture();
 try{
  probe.installNoraWheelObserver(probe.scope);const onWheel=f.content.listeners.get('wheel');
  probe.dispatch(onWheel,{isTrusted:false,deltaY:2});probe.dispatch(onWheel,{deltaY:0});assert.equal(await probe.sample(),undefined);
  probe.dispatch(onWheel,{deltaY:2});assert.equal((await probe.sample()).trusted,true);assert.equal((await probe.sample()).deltaY,2);
  for(let index=3;index<70;index++)probe.dispatch(onWheel,{isTrusted:false,deltaY:index});
  const value=probe.scope.__mouse665NoraWheelObserver.stop();assert.equal(value.active,false);assert.equal(value.total,70);assert.equal(value.limit,64);assert.equal(value.events.length,64);assert.equal(value.dropped,6);
  assert.equal(value.events[0].trusted,false);assert.equal(value.events[0].deltaY,2);assert.equal(value.events[1].deltaY,0);assert.equal(value.events[63].deltaY,63);assert.equal(probe.removals.length,1);assert.equal(probe.removals[0].capture,true);
  probe.dispatch(onWheel,{deltaY:2});assert.equal(probe.scope.__mouse665NoraWheelObserver.read().total,70);assert.equal(probe.scope.__mouse665NoraWheelObserver.stop().stoppedAt,value.stoppedAt);assert.equal(probe.removals.length,1);
 }finally{f.dispose();}
});

test('installed65 Nora wheel scope saves actual events and removes its observer on success and failure',async()=>{
 for(const fail of [false,true]){
  const f=await uiFixture(),probe=noraWheelObserverFixture(),receipt={},original=new Error('original Nora stage failure');
  try{
   const task=probe.withNoraWheelObservation({js:probe.js,receipt},async()=>{probe.dispatch(f.content.listeners.get('wheel'));if(fail)throw original;return 17;});
   if(fail)await assert.rejects(task,error=>error===original);else assert.equal(await task,17);
   assert.equal(receipt.events.length,1);assert.equal(receipt.events[0].trusted,true);assert.equal(receipt.events[0].deltaY,2);assert.equal(receipt.observation.active,false);assert.equal(receipt.observation.dropped,0);assert.equal(probe.registrations.length,0);assert.equal(probe.removals.length,1);
   const count=receipt.observation.total;probe.dispatch(f.content.listeners.get('wheel'));assert.equal(probe.scope.__mouse665NoraWheelObserver.read().total,count);
  }finally{f.dispose();}
 }
});

test('installed65 Nora wheel cleanup handles a lost setup response without replacing the original error',async()=>{
 const f=await uiFixture(),probe=noraWheelObserverFixture(),receipt={},original=new Error('setup response failed');let ran=false;
 try{
  const js=async code=>{const result=await probe.js(code);if(code.startsWith('(function installNoraWheelObserver'))throw original;return result;};
  await assert.rejects(probe.withNoraWheelObservation({js,receipt},async()=>{ran=true;}),error=>error===original);assert.equal(ran,false);assert.equal(receipt.observation.active,false);assert.equal(probe.registrations.length,0);assert.equal(probe.removals.length,1);
  const failedCleanup={},cleanup=new Error('cleanup readback unavailable');
  await assert.rejects(probe.withNoraWheelObservation({js:code=>code.startsWith('globalThis.')?Promise.reject(cleanup):probe.js(code),receipt:failedCleanup},async()=>{throw original;}),error=>error===original);
  assert.equal(failedCleanup.observationError,cleanup.message);assert.equal(failedCleanup.observation.active,true,'Do not claim removal when cleanup cannot be observed');probe.scope.__mouse665NoraWheelObserver.stop();
 }finally{f.dispose();}
});

test('installed65 Windows Nora observer preserves deltaMode for the actual bounded User32 unit calculation',async()=>{
 const source=require('node:fs').readFileSync(require.resolve('./mouse-665-windows-gesture-smoke.cjs'),'utf8'),start=source.indexOf('  const shellScale=observed.deltaMode'),end=source.indexOf(';wheel.input=',start);assert.ok(start>=0&&end>start);
 const calculate=new Function('observed','js','assert','return(async()=>{'+source.slice(start,end)+';return{shellScale,verticalUnits};})()');
 for(const [deltaY,deltaMode,shellScale,verticalUnits] of [[2,0,1,80],[2,1,16,5],[2,2,480,1],[.25,0,1,640]]){
  const probe=noraWheelObserverFixture(),receipt={};let modeRead=false;
  await probe.withNoraWheelObservation({js:probe.js,receipt},async()=>{
   probe.dispatch(()=>{},{deltaY,deltaMode});const sample=await probe.sample();assert.equal(sample.deltaY,deltaY);assert.equal(sample.deltaMode,deltaMode);
   const value=await calculate(sample,async code=>{assert.equal(code,'document.querySelector("#desktop-tray .desk-content").clientWidth');modeRead=true;return 480;},assert);
   assert.deepEqual(value,{shellScale,verticalUnits});
  });
  assert.equal(modeRead,deltaMode===2);assert.equal(receipt.events[0].deltaMode,deltaMode);assert.equal(receipt.observation.active,false);
 }
 await assert.rejects(calculate({deltaY:.1,deltaMode:0},async()=>480,assert),error=>error.code==='ERR_ASSERTION','The unchanged native-unit ceiling still refuses an excessive request');
});

test('the hint stays until a panel wheel really changes the bank, then stays hidden after reopening Nora',async()=>{
 const f=await uiFixture();assert.equal(f.ui.diagnostics().hintVisible,true);
 f.content.children[0].details.listeners.get('toggle')();await tick();assert.equal(f.writes.length,0,'opening help or watching animation does not complete onboarding');
 f.wheel('left');await tick();assert.equal(f.calls(),1);assert.equal(f.ui.diagnostics().hintVisible,true);
 const packet=f.latest();f.win.webContents.emit(EVENT,packet);await tick();assert.equal(f.calls(),1);
 f.finish();await tick();await tick();assert.equal(f.ui.diagnostics().learned,true);assert.equal(f.ui.diagnostics().hintVisible,false);assert.equal(f.tray.open,true);assert.equal(f.writes.length,1);
 f.tray.hidden=true;f.tray.open=false;await f.ui.sync();f.tray.hidden=false;f.tray.open=true;await f.ui.sync();assert.equal(f.ui.diagnostics().hintVisible,false);assert.equal(f.writes.length,1);f.dispose();
});

test('a renderer-only change or failed switch leaves the hint available for another real attempt',async()=>{
 for(const options of [{changeBank:false},{fail:true}]){
  const f=await uiFixture(options);f.wheel('left');await tick();f.finish();await tick();await tick();
  assert.equal(f.ui.diagnostics().learned,false);assert.equal(f.ui.diagnostics().hintVisible,true);assert.equal(f.writes.length,0);assert.equal(f.tray.open,true);
  if(options.fail)assert.deepEqual(f.errors,['switch failed']);f.dispose();
 }
});

test('ordinary desktop selection, a hidden Nora and inert controls never count as gesture training',async()=>{
 const f=await uiFixture();f.model.desktopId='c';f.setActive('c');await f.ui.sync();assert.equal(f.ui.diagnostics().learned,false);assert.equal(f.writes.length,0);
 f.content.inert=true;f.wheel('right');await tick();assert.equal(f.calls(),0);assert.equal(f.writes.length,0);
 f.content.inert=false;f.tray.hidden=true;f.tray.open=false;await f.ui.sync();f.advance(200);f.wheel('right');await tick();assert.equal(f.calls(),0);f.dispose();
});

test('first-use content has its intrinsic height ready before Nora opens',async()=>{
 const f=await uiFixture({open:false});
 assert.equal(f.ui.diagnostics().hintVisible,false);
 assert.equal(f.content.children[0].hidden,false,'the closed parent hides an intrinsically ready hint');
 const changes=f.changes();f.tray.hidden=false;f.tray.open=true;await f.ui.sync();
 assert.equal(f.ui.diagnostics().hintVisible,true);assert.equal(f.changes(),changes,'opening does not reveal extra height during the panel animation');
 f.dispose();
});

test('completion in one normal profile does not train another normal profile',async()=>{
 const first=await fixture({completed:true}),second=await fixture();
 assert.equal((await first.command('state')).learned,true);assert.equal((await second.command('state')).learned,false);
 first.controller.dispose();second.controller.dispose();
});

test('small horizontal trackpad deltas accumulate and a momentum tail cannot skip desks',async()=>{
 const f=await uiFixture();
 for(let i=0;i<3;i++){assert.equal(f.input({deltaX:12}).defaultPrevented,true);f.advance(16);}
 await tick();assert.equal(f.calls(),0);
 f.input({deltaX:12});await tick();assert.equal(f.calls(),1);assert.equal(f.latest().to,'c');
 f.advance(350);f.input({deltaX:100});await tick();assert.equal(f.calls(),1,'the busy animation keeps the stream latched even after a gap');
 f.finish();await tick();await tick();
 for(const deltaX of [24,14,7,3]){f.advance(150);f.input({deltaX});await tick();assert.equal(f.calls(),1,'momentum after animation completion stays in the original gesture');}
 f.advance(281);f.input({deltaX:-60});await tick();assert.equal(f.calls(),2);assert.equal(f.latest().to,'b','a new gesture can move back after the wheel stream is idle');
 f.finish();await tick();await tick();assert.equal(f.active(),'b');assert.equal(f.writes.length,1);f.dispose();
});

test('vertical mouse wheel line and page units select neighboring desks over the picker',async()=>{
 const f=await uiFixture();
 const line=f.input({deltaY:3,deltaMode:1});await tick();assert.equal(line.defaultPrevented,true);assert.equal(f.calls(),1);assert.equal(f.latest().to,'c');assert.deepEqual(f.ui.diagnostics().lastInput,{axis:'y',delta:48,deltaMode:1,trusted:true,at:1000});
 f.finish();await tick();await tick();f.advance(300);
 f.input({deltaY:-1,deltaMode:2});await tick();assert.equal(f.calls(),2);assert.equal(f.latest().to,'b');
 f.finish();await tick();await tick();f.dispose();
});

test('synthetic, pinch, modified and already handled wheel events preserve their original behavior',async()=>{
 const f=await uiFixture();
 for(const options of [{isTrusted:false},{ctrlKey:true},{metaKey:true},{altKey:true},{defaultPrevented:true},{deltaMode:9},{deltaX:NaN},{deltaX:Infinity}]){
  const event=f.input({deltaX:160,...options});await tick();assert.equal(event.defaultPrevented,options.defaultPrevented===true);assert.equal(event.stopped,undefined);
 }
 assert.equal(f.calls(),0);assert.equal(f.sent.length,0);assert.equal(f.writes.length,0);f.dispose();
});

test('fields and the independently scrollable history and tab rows never become desktop gestures',async()=>{
 const f=await uiFixture();
 for(const name of ['input','textarea','select','contenteditable','desk-history-list','desk-peek-tabs']){
  const target={closest:selector=>selector.includes(name)?target:null};
  const event=f.input({target,deltaX:150,deltaY:10});await tick();assert.equal(event.defaultPrevented,false);assert.equal(f.calls(),0);
 }
 const header={closest:()=>null};assert.equal(f.input({target:header,deltaY:120}).defaultPrevented,false,'vertical wheel over non-picker controls is preserved');
 f.input({target:header,deltaX:120});await tick();assert.equal(f.calls(),1,'horizontal two-finger input can begin elsewhere within Nora');
 f.finish();await tick();await tick();f.dispose();assert.equal(f.content.listeners.has('wheel'),false);
});

test('diagonal jitter and a reversed incomplete swipe do not select the wrong desktop',async()=>{
 const f=await uiFixture();
 assert.equal(f.input({deltaX:80,deltaY:80}).defaultPrevented,false);await tick();assert.equal(f.calls(),0);
 f.input({deltaX:30});f.advance(16);f.input({deltaX:-30});await tick();assert.equal(f.calls(),0);
 f.advance(16);f.input({deltaX:-18});await tick();assert.equal(f.calls(),1);assert.equal(f.latest().to,'a');
 f.finish();await tick();await tick();f.dispose();
});

test('closed Nora, system swipes and busy controls do not consume a new desktop gesture',async()=>{
 const f=await uiFixture({open:false});
 assert.equal(f.input({deltaX:120}).defaultPrevented,false);f.win.emit('swipe',{},'left');await tick();assert.equal(f.calls(),0);assert.equal(f.win.listenerCount('swipe'),0);
 f.tray.open=true;f.tray.hidden=false;await f.ui.sync();f.model.switching=true;f.input({deltaX:120});await tick();assert.equal(f.calls(),0);assert.equal(f.sent.length,0);assert.equal(f.ui.diagnostics().learned,false);
 f.model.switching=false;f.advance(100);f.input({deltaX:70});await tick();assert.equal(f.calls(),0,'the tail of a gesture begun while busy cannot trigger a late switch');
 f.advance(300);f.input({deltaX:70});await tick();assert.equal(f.calls(),1);f.finish();await tick();await tick();f.dispose();
});

test('closed-Nora guest wheel authenticates the actual visible main frame, desktop and privacy session',async()=>{
 const f=await fixture();f.pageWheel();f.advance(20);f.pageWheel();assert.equal(f.latest().source,'trusted-wheel');assert.equal(f.latest().surface,'page');assert.equal(f.latest().tabId,'normal');assert.equal(f.latest().to,'c');assert.equal(f.latest().gesture.count,2);await f.command('finish',{id:f.latest().id,changed:false});f.advance(500);const count=f.sent.length;
 f.normalPage.visible=false;f.pageWheel();f.pageWheel();f.normalPage.visible=true;f.normalPage.nativeVisible=false;f.pageWheel();f.pageWheel();f.normalPage.nativeVisible=true;
 f.pageWheel(f.normalPage,undefined,{});f.pageWheel(f.normalPage,undefined,{});f.normalBrowser.mouseDesktops.bank.members.normal='a';f.pageWheel();f.pageWheel();f.normalBrowser.mouseDesktops.bank.members.normal='b';assert.equal(f.sent.length,count);
 const current=f.privateSession({}),privatePage=current.tabs.get('private');f.pageWheel();f.pageWheel();assert.equal(f.sent.length,count,'A normal guest cannot steer the private desktop bank');f.pageWheel(privatePage);f.advance(20);f.pageWheel(privatePage);assert.equal(f.latest().tabId,'private');f.setActive('c');assert.equal((await f.command('finish',{id:f.latest().id,changed:true})).learned,true);assert.equal(f.writes.length,0);f.privateSession({});assert.equal((await f.command('state')).learned,false);f.controller.dispose();assert.equal(f.ipcMain.listenerCount(PAGE_CHANNEL),0);
});
test('closed-shell intent has its own thresholds and preserves the accepted Nora tutorial key',async()=>{
 const f=await fixture();assert.equal(KEY,'mouseDesktopWheelHintV2');assert.equal((await f.command('state')).recognizer,'two-finger-or-wheel');assert.equal(PAGE_RECOGNIZER,'horizontal-wheel-and-desktop-controls');
 await f.command('wheel',{scope:'panel',deltaX:111,deltaY:0});assert.equal(f.sent.length,0);f.advance(16);await f.command('wheel',{scope:'panel',deltaX:4,deltaY:0});assert.equal(f.latest().gesture.axis,'x');assert.equal(f.latest().gesture.distance,115);f.setActive('c');assert.equal((await f.command('finish',{id:f.latest().id,changed:true})).completed,true);assert.deepEqual(f.writes,[{[KEY]:{completed:true}}]);
 for(let i=0;i<15;i++){f.advance(40);await f.command('wheel',{scope:'control',deltaX:-64,deltaY:0});}assert.equal(f.sent.length,1,'The whole momentum tail remains in one burst');
 f.advance(500);await f.command('wheel',{scope:'control',deltaX:0,deltaY:-64});assert.equal(f.latest().to,'b');assert.equal(f.latest().gesture.axis,'y');f.controller.dispose();
});
test('page input is blocked while Nora owns the modal route and rejects forged shell scopes',async()=>{
 const f=await fixture();await f.command('context',{open:true});f.pageWheel();f.advance(20);f.pageWheel();await f.closedWheel();assert.equal(f.sent.length,0);
 await assert.rejects(f.command('wheel',{scope:'page',deltaX:120,deltaY:0}),/область/);await f.command('context',{open:false});await f.command('wheel',{scope:'panel',deltaX:Infinity,deltaY:0});assert.equal(f.sent.length,0);
 await f.closedWheel();const id=f.latest().id;await f.command('context',{open:true});f.setActive('c');assert.equal((await f.command('finish',{id,changed:true})).completed,false);assert.equal(f.writes.length,0);f.controller.dispose();
});
test('closed-shell controller switches without opening Nora and restores its listener on disposal',async()=>{
 const f=await uiFixture({open:false});assert.equal(f.windowInput({deltaY:64}).defaultPrevented,true);await tick();assert.equal(f.calls(),1);assert.equal(f.latest().surface,'control');f.finish();await tick();await tick();assert.equal(f.tray.open,false);assert.equal(f.ui.diagnostics().lastResult.completed,true);assert.equal(f.ui.diagnostics().learned,true);f.dispose();assert.equal(f.windowListeners.size,0);
});
test('opening/closing and open Nora cannot consume closed-shell wheel',async()=>{
 const f=await uiFixture({open:false,disabled:true});assert.equal(f.windowInput({deltaY:80}).defaultPrevented,false);await tick();assert.equal(f.calls(),0);f.setDisabled(false);f.tray.open=true;f.tray.hidden=false;await f.ui.sync();assert.equal(f.windowInput({deltaY:80}).defaultPrevented,false);await tick();assert.equal(f.calls(),0);f.dispose();
});

test('classic single view returns to the same saved room in every supported direction, even at an edge or the only room',async()=>{
 for(const rooms of [['a','b','c'],['b','c'],['a','b'],['b']])for(const route of ['page-left','page-right','control-up','control-down','panel-left','panel-right','nora-left','nora-right','nora-up','nora-down']){
  const open=route.startsWith('nora'),f=await uiFixture({open,classicTabId:'normal',rooms});
  try{
   const saved={tree:{axis:'x',ratio:.4,a:{id:'p1'},b:{id:'p2'}},slots:{p1:'normal',p2:'second'},pinnedPanes:{p2:'second'},active:'p2',tabOrder:['second','normal'],focusPane:''};Object.assign(f.model,saved);
   const before=structuredClone(saved),page=f.normalPage,wc=page.view.webContents;
   if(route.startsWith('page')){const deltaX=route.endsWith('left')?56:-56;f.pageWheel(page,{deltaX,deltaY:0});f.advance(20);f.pageWheel(page,{deltaX,deltaY:0});}
   else if(route.startsWith('panel'))await f.closedWheel(route.endsWith('left')?'left':'right');
   else if(route.startsWith('control'))f.windowInput({deltaY:route.endsWith('down')?64:-64});
   else f.input(route.endsWith('up')?{deltaY:-48}:route.endsWith('down')?{deltaY:48}:{deltaX:route.endsWith('left')?48:-48});
   await tick();await tick();
   assert.equal(f.returns(),1,route+' '+rooms);assert.equal(f.calls(),0);assert.equal(f.model.classicTabId,'');assert.equal(f.model.desktopId,'b');assert.equal(f.active(),'b');
   for(const key of Object.keys(saved)){assert.deepEqual(f.model[key],before[key],key);assert.equal(f.model[key],saved[key],key+' reference');}
   assert.equal(f.normalBrowser.tabs.get('normal'),page);assert.equal(page.view.webContents,wc);assert.equal(f.tray.open,open);assert.equal(f.writes.length,0);assert.equal(f.ui.diagnostics().learned,false);
   assert.equal(f.latest().from,'b');assert.equal(f.latest().to,'b');assert.equal(f.latest().returnToGrid,true);assert.equal(f.ui.diagnostics().lastResult.returnedToGrid,true);assert.equal(f.ui.diagnostics().lastResult.completed,false);assert.deepEqual(f.errors,[]);
  }finally{f.dispose();}
 }
});

test('classic return keeps the whole phaseless wheel tail in the same room and the next gesture still changes rooms',async()=>{
 const f=await uiFixture({open:false,classicTabId:'normal'});
 try{
  f.windowInput({deltaY:64});await tick();await tick();assert.equal(f.returns(),1);assert.equal(f.calls(),0);
  for(let n=0;n<8;n++){f.advance(150);f.windowInput({deltaY:n%2?80:-80});await tick();}
  assert.equal(f.returns(),1);assert.equal(f.calls(),0);assert.equal(f.active(),'b');assert.equal(f.sent.filter(row=>row.channel===EVENT).length,1);
  f.advance(Wheel.QUIET_MS+1);f.windowInput({deltaY:64});await tick();assert.equal(f.calls(),1);assert.equal(f.latest().to,'c');assert.equal(f.latest().returnToGrid,undefined);
  f.finish();await tick();await tick();assert.equal(f.active(),'c');assert.equal(f.writes.length,1);
 }finally{f.dispose();}
});

test('classic wheel return suppresses previews for the whole tail, then accepts a fresh burst after quiet',async()=>{
 for(const axis of ['x','y'])for(const sign of [-1,1])for(const tail of [false,true]){
  const f=await fixture();let peeks=0;
  f.service.previews={peek:()=>{peeks++;return null;}};
  const pulse=()=>axis==='x'?f.pageWheel(f.normalPage,{deltaX:sign*56,deltaY:0}):f.command('wheel',{scope:'control',deltaX:0,deltaY:sign*64});
  const burst=async()=>{await pulse();if(axis==='x'){f.advance(20);await pulse();}};
  try{
   await f.command('feedback',{enabled:true});
   await f.command('context',{open:false,desktopId:'b',classicTabId:'normal'});
   await burst();assert.equal(f.latest().returnToGrid,true);
   const id=f.latest().id;
   await f.command('context',{open:false,desktopId:'b',classicTabId:''});
   if(tail){f.advance(65);await pulse();} // Input may arrive before the renderer acknowledges the return.
   assert.equal((await f.command('finish',{id,returnedToGrid:true})).returnedToGrid,true);
   if(tail)for(const gap of [65,65,65,65,65,65,65,65,Wheel.QUIET_MS]){f.advance(gap);await pulse();}
   assert.equal(peeks,0);assert.deepEqual(f.sent.map(row=>row.channel),[EVENT]);
   f.advance(Wheel.QUIET_MS+1);await burst();
   assert.equal(peeks,1);assert.ok(f.sent.some(row=>row.channel===Feedback.EVENT&&row.packet.state==='held'));
   assert.notEqual(f.latest().id,id);assert.equal(f.latest().to,sign>0?'c':'a');
  }finally{f.controller.dispose();}
 }
});

test('classic return keeps a physical gesture through a stale held pause, native end and all momentum before a new gesture',async()=>{
 let phase={attached:true,held:true,gesture:1,serial:1,phase:'began',momentum:'none',at:1000};
 const f=await uiFixture({open:false,classicTabId:'normal',nativeOptions:{readNativePhase:()=>({...phase})}});
 const input=deltaX=>f.pageWheel(f.normalPage,{deltaX,deltaY:0});
 try{
  await f.command('feedback',{enabled:true});
  input(56);f.advance(20);phase.at=f.now();input(56);await tick();await tick();assert.equal(f.returns(),1);assert.equal(f.calls(),0);
  f.advance(2400);input(200);await tick();assert.equal(f.calls(),0,'last native timestamp can be stale while the same fingers are still held');
  phase={...phase,held:false,phase:'ended',serial:2,at:f.now()};for(const [id,run]of [...f.timers]){f.timers.delete(id);run();}
  for(let n=0;n<4;n++){f.advance(700);phase={...phase,phase:'none',momentum:'changed',serial:phase.serial+1,at:f.now()};input(200);await tick();}
  assert.equal(f.calls(),0);assert.equal(f.active(),'b');assert.equal(f.sent.filter(row=>row.channel===EVENT).length,1);
  assert.equal(f.sent.some(row=>row.channel===Feedback.EVENT),false);
  f.advance(500);phase={...phase,held:true,phase:'began',momentum:'none',gesture:2,serial:phase.serial+1,at:f.now()};input(56);f.advance(20);phase.at=f.now();input(56);await tick();assert.equal(f.calls(),1);assert.equal(f.latest().to,'c');f.finish();await tick();await tick();assert.equal(f.active(),'c');
  assert.ok(f.sent.some(row=>row.channel===Feedback.EVENT&&row.packet.state==='held'));
 }finally{f.dispose();}
});

test('classic Nora return consumes its existing physical wheel lifetime without an adjacent-room preview',async()=>{
 let phase={attached:true,held:true,gesture:1,serial:1,phase:'began',momentum:'none',at:1000};
 const f=await uiFixture({open:true,classicTabId:'normal',nativeOptions:{readNativePhase:()=>({...phase})}});
 try{
  let peeks=0;f.service.previews={peek:()=>{peeks++;throw Error('A same-room return must not look up neighboring pixels');}};await f.command('feedback',{enabled:true});
  f.input({deltaY:48});await tick();await tick();assert.equal(f.returns(),1);assert.equal(f.calls(),0);assert.equal(peeks,0);assert.equal(f.sent.filter(row=>row.channel===Feedback.EVENT&&row.packet.state==='held').length,0);
  f.advance(2400);f.input({deltaY:80});await tick();assert.equal(f.calls(),0);
  phase={...phase,held:false,phase:'ended',serial:2,at:f.now()};for(const [id,run]of [...f.timers]){f.timers.delete(id);run();}
  f.advance(1500);phase={...phase,phase:'none',momentum:'changed',serial:3,at:f.now()};f.input({deltaY:80});await tick();assert.equal(f.calls(),0);
  f.advance(500);phase={...phase,held:true,phase:'began',momentum:'none',gesture:2,serial:4,at:f.now()};f.input({deltaY:80});await tick();assert.equal(f.calls(),1);f.finish();await tick();await tick();assert.equal(f.active(),'c');
 }finally{f.dispose();}
});

test('classic internal start page returns through the shell route without requiring a native Page',async()=>{
 const f=await uiFixture({open:false});
 try{
  const original=f.normalBrowser.tabs.get('normal');f.normalBrowser.mouseDesktops.bank.members.start='b';let reads=0;
  f.normalBrowser.state=()=>{reads++;return{tabs:[{id:'start',internal:true,url:'mouse://start'}]};};
  f.model.classicTabId='start';await f.ui.sync();assert.equal(reads,1);
  await f.closedWheel('right');await tick();await tick();assert.equal(f.returns(),1);assert.equal(f.calls(),0);assert.equal(f.active(),'b');assert.equal(f.model.classicTabId,'');assert.equal(f.normalBrowser.tabs.has('start'),false);assert.equal(f.normalBrowser.tabs.get('normal'),original);assert.equal(reads,1,'release polling must not clone the logical tab list');
 }finally{f.dispose();}
});

test('classic stale packets for another room or another single tab cannot restore or switch this view',async()=>{
 const f=await uiFixture({open:false,classicTabId:'normal'});
 try{
  for(const patch of [{from:'a',to:'a'},{classicTabId:'old-tab'},{returnToGrid:false,to:'c'}]){
   f.win.webContents.emit(EVENT,{id:'stale-'+JSON.stringify(patch),source:'trusted-wheel',direction:'left',from:'b',to:'b',returnToGrid:true,classicTabId:'normal',...patch});await tick();
  }
  assert.equal(f.returns(),0);assert.equal(f.calls(),0);assert.equal(f.model.classicTabId,'normal');assert.equal(f.active(),'b');assert.equal(f.writes.length,0);
 }finally{f.dispose();}
});

test('classic return preserves native fullscreen ownership and rejects untrusted, scrolling and hidden guest input',async()=>{
 const f=await uiFixture({open:false,classicTabId:'normal'});
 try{
  const page=f.normalPage,input=()=>{f.pageWheel();f.advance(20);f.pageWheel();};
  f.normalBrowser.mouseHtmlFullscreen={owns:()=>true};input();assert.equal(f.returns(),0);assert.equal(f.sent.filter(row=>row.channel===EVENT).length,0);delete f.normalBrowser.mouseHtmlFullscreen;
  f.win.isFocused=()=>false;input();f.win.isFocused=()=>true;f.setBusy(true);input();f.setBusy(false);page.visible=false;input();page.visible=true;f.pageWheel(page,undefined,{});f.pageWheel(page,undefined,{});
  for(const patch of [{isTrusted:false},{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{defaultPrevented:true}])f.windowInput({deltaY:80,...patch});
  const scroll={nodeType:1,scrollWidth:800,clientWidth:200,scrollHeight:2000,clientHeight:100,style:{overflowX:'auto',overflowY:'auto'},matches:selector=>selector==='#desktops-button'};f.windowInput({deltaY:80,composedPath:()=>[scroll]});
  await tick();assert.equal(f.returns(),0);assert.equal(f.calls(),0);assert.equal(f.model.classicTabId,'normal');assert.equal(f.sent.filter(row=>row.channel===EVENT).length,0);
  f.advance(500);f.model.focusPane='p0';input();await tick();await tick();assert.equal(f.returns(),1);assert.equal(f.model.focusPane,'');assert.deepEqual(f.windows,['pane-restore']);assert.equal(f.active(),'b');
 }finally{f.dispose();}
});

test('classic trusted context is bound to its current room and privacy session',async()=>{
 const f=await fixture();
 try{
  await assert.rejects(f.command('context',{open:false,desktopId:'b',classicTabId:true}),/одной вкладки/);
  await assert.rejects(f.handlers.get(CHANNEL)({sender:{}},'context',{open:false,desktopId:'b',classicTabId:'normal'}),/Untrusted/);
  await f.command('context',{open:false,desktopId:'b',classicTabId:'normal'});const privateBrowser=f.privateSession({});
  f.pageWheel();f.advance(20);f.pageWheel();assert.equal(f.latest(),undefined);
  const privatePage=privateBrowser.tabs.get('private');f.pageWheel(privatePage);f.advance(20);f.pageWheel(privatePage);assert.equal(f.latest().returnToGrid,undefined,'normal classic context cannot route a private gesture');assert.equal(f.latest().to,'c');await f.command('finish',{id:f.latest().id,changed:false});
  f.advance(500);await f.command('context',{open:false,desktopId:'b',classicTabId:'private'});f.pageWheel(privatePage);f.advance(20);f.pageWheel(privatePage);assert.equal(f.latest().returnToGrid,true);assert.equal(f.latest().classicTabId,'private');assert.equal(f.latest().to,'b');assert.equal(f.writes.length,0);
 }finally{f.controller.dispose();}
});

test('classic grid return awaits the existing in-flight context before acknowledging it',async()=>{
 const f=await uiFixture({open:false,classicTabId:'normal'}),command=f.N.desktopGesture,finished=[];let release;
 f.N.desktopGesture=(action,args)=>{
  if(action==='context'&&args.classicTabId==='')return new Promise(resolve=>{release=()=>resolve(command(action,args));});
  if(action==='finish')finished.push(args);return command(action,args);
 };
 try{
  f.windowInput({deltaY:64});await tick();assert.equal(typeof release,'function');const premature=finished.length;
  release();await tick();await tick();assert.equal(premature,0,'finish must await the context already sent by actual returnToGrid/renderTree');
  assert.equal(finished.length,1);assert.equal(finished[0].returnedToGrid,true);assert.equal(f.ui.diagnostics().lastResult.returnedToGrid,true);assert.equal(f.active(),'b');assert.equal(f.returns(),1);assert.equal(f.calls(),0);
 }finally{f.dispose();}
});

test('classic grid return reports a rejected pending context without claiming an acknowledged return',async()=>{
 const f=await uiFixture({open:false,classicTabId:'normal'}),command=f.N.desktopGesture,finished=[];let rejectContext;
 f.N.desktopGesture=(action,args)=>{
  if(action==='context'&&args.classicTabId==='')return new Promise((_resolve,reject)=>{rejectContext=reject;});
  if(action==='finish')finished.push(args);return command(action,args);
 };
 try{
  f.windowInput({deltaY:64});await tick();const premature=finished.length;rejectContext(Error('context rejected'));await tick();await tick();
  assert.equal(premature,0);assert.equal(finished.length,1);assert.equal(finished[0].returnedToGrid,false);assert.equal(f.ui.diagnostics().lastResult.returnedToGrid,false);assert.ok(f.errors.includes('context rejected'));assert.equal(f.active(),'b');assert.equal(f.calls(),0);assert.equal(f.writes.length,0);
 }finally{f.dispose();}
});

test('classic renderer context is cleared by navigation, renderer loss and explicit session reset',async()=>{
 for(const reason of ['navigation','renderer-gone','reset']){
  const f=await fixture();
  try{
   await f.command('context',{open:false,desktopId:'b',classicTabId:'normal'});
   if(reason==='navigation')f.win.webContents.emit('did-start-navigation',{},'file:///replacement',false,true);
   else if(reason==='renderer-gone')f.win.webContents.emit('render-process-gone',{},{});
   else f.controller.reset();
   await f.closedWheel();assert.equal(f.latest().returnToGrid,undefined,reason+' must not reuse the old renderer classic binding');assert.equal(f.latest().to,'c');assert.equal(f.writes.length,0);
  }finally{f.controller.dispose();}
 }
});

test('classic current view survives ordinary blur and lock/unlock while their pending gesture is cleared',async()=>{
 const power=new EventEmitter(),f=await fixture({powerMonitor:power});
 try{
  await f.command('context',{open:false,desktopId:'b',classicTabId:'normal'});await f.closedWheel();const old=f.latest().id;
  f.win.emit('blur');power.emit('lock-screen');power.emit('unlock-screen');assert.equal((await f.command('finish',{id:old,returnedToGrid:true})).accepted,false);
  f.advance(500);await f.closedWheel();assert.equal(f.latest().returnToGrid,true);assert.equal(f.latest().classicTabId,'normal');assert.equal(f.latest().to,'b');assert.equal(f.writes.length,0);
 }finally{f.controller.dispose();}
});

test('wheel normalization accepts only actual trusted unmodified finite input',()=>{
 const event={isTrusted:true,deltaMode:0,deltaX:18,deltaY:1};assert.deepEqual(Wheel.normalize(event),{deltaX:18,deltaY:1});assert.deepEqual(Wheel.normalize({...event,deltaMode:1}),{deltaX:288,deltaY:16});for(const patch of [{isTrusted:false},{defaultPrevented:true},{ctrlKey:true},{metaKey:true},{altKey:true},{shiftKey:true},{deltaX:NaN},{deltaMode:9}])assert.equal(Wheel.normalize({...event,...patch}),null);
});
test('scrollable ancestors, editable controls and page handlers retain input, including a scroller edge',()=>{
 const handlers=new Map(),sent=[],win={document:{},innerHeight:800,performance:{now:()=>0},addEventListener:(name,fn)=>handlers.set(name,fn),removeEventListener:name=>handlers.delete(name),getComputedStyle:node=>node.style||{overflowX:'visible',overflowY:'visible'}},tools=Wheel.listen({window:win,scope:()=> 'page',send:value=>sent.push(value)});let prevented=0;
 const dispatch=(path,extra={})=>handlers.get('wheel')({isTrusted:true,deltaMode:0,deltaX:80,deltaY:0,cancelable:true,preventDefault(){prevented++;},composedPath:()=>path,...extra});
 const scroll={nodeType:1,scrollWidth:800,clientWidth:200,scrollLeft:600,scrollHeight:100,clientHeight:100,style:{overflowX:'auto',overflowY:'hidden'},matches:()=>false};dispatch([scroll]);dispatch([scroll]);assert.equal(sent.length,0);assert.equal(prevented,0);
 tools.reset();dispatch([],{deltaX:0,deltaY:80});assert.equal(sent.length,0);tools.reset();dispatch([],{defaultPrevented:true});assert.equal(sent.length,0);tools.reset();dispatch([{nodeType:1,isContentEditable:true}]);assert.equal(sent.length,0);tools.reset();dispatch([]);assert.equal(sent.length,1);assert.equal(prevented,1);tools.dispose();assert.equal(handlers.size,0);
});

const {wheelPreparationBudget,wheelTargetProblems,prepareWheelTarget}=require('./mouse-630-gesture-smoke.cjs');
function wheelReadySnapshot(){
 return{timeOrigin:100,dom:{timeOrigin:100,readyState:'complete',visibilityState:'visible',focused:true,connected:true,hit:true,viewport:{width:200,height:100},point:{x:30,y:20},observerCount:0},native:{contextMatches:true,contentsMatches:true,pageMatches:true,epochMatches:true,urlMatches:true,desktopMatches:true,destroyed:false,busy:false,loading:false,shell:false,contentsFocused:true,window:{visible:true,focused:true,minimized:false,contentBounds:{x:0,y:0,width:500,height:300}},browserMatchesWindow:true,cachedVisible:true,viewVisible:true,hasClip:true,clipVisible:true,viewBounds:{x:-20,y:-10,width:200,height:100},rootBounds:{x:200,y:100,width:100,height:60},rootAttached:true,rootIndex:1,childAttached:true,surfaceHeld:false}};
}
function controlledWheelBudget(){
 let time=0,serial=0;const timers=new Map();
 const budget=wheelPreparationBudget({now:()=>time,setTimer:callback=>{const id=++serial;timers.set(id,callback);return id;},clearTimer:id=>timers.delete(id)});
 return{budget,expire(){time=budget.deadlineAt+1;const due=[...timers.values()];timers.clear();for(const callback of due)callback();}};
}
async function wheelMicrotasksUntil(predicate){for(let n=0;n<100&&!predicate();n++)await Promise.resolve();assert.equal(predicate(),true,'The controlled asynchronous stage was reached');}
test('native wheel preparation waits for window focus and attached placement before focusing contents',async()=>{
 const calls=[],report={};let windowFocused=false,contentsFocused=false,reads=0,attached=false;
 const ready=await prepareWheelTarget({budget:wheelPreparationBudget(),report,
  read:async()=>{const value=wheelReadySnapshot();reads++;attached=reads>=3;value.native.window.focused=windowFocused;value.native.rootAttached=attached;value.native.contentsFocused=contentsFocused;value.dom.focused=contentsFocused;value.dom.point.x=contentsFocused?45:30;calls.push('read');return value;},
  focusWindow:()=>{calls.push('focus-window');setTimeout(()=>{windowFocused=true;},1);},
  windowReady:()=>{calls.push(windowFocused?'window-ready':'window-pending');return windowFocused;},
  focusContents:()=>{assert.equal(windowFocused,true);assert.equal(attached,true);calls.push('focus-contents');contentsFocused=true;}
 });
 assert.ok(calls.indexOf('window-ready')<calls.indexOf('focus-contents'));assert.equal(calls.filter(x=>x==='focus-contents').length,1);assert.equal(report.before.native.window.focused,false);assert.equal(report.placement.native.rootAttached,true);assert.equal(report.placement.native.contentsFocused,false);assert.equal(ready.dom.point.x,45,'The returned target point is measured after contents focus');assert.equal(report.ready,ready);assert.deepEqual(report.waitingFor,[]);
});
test('native wheel hit testing intersects child, clip parent and window bounds without trusting cached visibility',()=>{
 const ready=wheelReadySnapshot();assert.deepEqual(wheelTargetProblems(ready,true),[]);
 for(const [key,value]of [['viewVisible',false],['viewVisible',null],['clipVisible',false],['rootAttached',false],['childAttached',false],['surfaceHeld',true],['browserMatchesWindow',false]]){const changed=structuredClone(ready);changed.native[key]=value;assert.ok(wheelTargetProblems(changed,true).includes('native-target-not-visible-attached'),key);}
 const clipped=structuredClone(ready);clipped.dom.point.x=10;assert.ok(wheelTargetProblems(clipped,true).includes('native-clip-hit-test'),'A point inside the guest but outside its clipped visible part is rejected');
 const outside=structuredClone(ready);outside.native.rootBounds.x=490;assert.ok(wheelTargetProblems(outside,true).includes('native-clip-hit-test'),'A guest point outside the native content bounds is rejected');
 const changed=structuredClone(ready);changed.nativeBefore=structuredClone(changed.native);changed.native.rootBounds.x++;assert.ok(wheelTargetProblems(changed,true).includes('native-geometry-changing'));
});
test('shell control readiness uses the shell document without requiring a guest view or clip parent',()=>{
 const value=wheelReadySnapshot();Object.assign(value.native,{shell:true,browserMatchesWindow:false,cachedVisible:null,viewVisible:null,hasClip:false,clipVisible:null,viewBounds:null,rootBounds:null,rootAttached:false,childAttached:false});assert.deepEqual(wheelTargetProblems(value,true),[]);
 value.dom.hit=false;assert.ok(wheelTargetProblems(value,true).includes('target-hit-test'));value.dom.hit=true;value.dom.focused=false;assert.ok(wheelTargetProblems(value,true).includes('target-not-focused'));
});
test('a changed wheel owner, document, navigation epoch or desktop fails before target focus',async()=>{
 for(const key of ['contextMatches','contentsMatches','pageMatches','epochMatches','urlMatches','desktopMatches','timeOrigin']){
  const value=wheelReadySnapshot();if(key==='timeOrigin')value.dom.timeOrigin++;else value.native[key]=false;let focused=0;
  await assert.rejects(prepareWheelTarget({budget:controlledWheelBudget().budget,report:{},read:async()=>value,focusWindow(){},windowReady:()=>true,focusContents(){focused++;}}),/target identity changed/);assert.equal(focused,0,key);
 }
});
test('wheel readiness cannot use window focus alone when the target document remains unfocused',async()=>{
 const value=wheelReadySnapshot(),report={},clock=controlledWheelBudget();value.dom.focused=false;let focused=0;
 const pending=prepareWheelTarget({budget:clock.budget,report,read:async()=>value,focusWindow(){},windowReady:()=>true,focusContents(){focused++;}});
 await wheelMicrotasksUntil(()=>focused===1&&report.waitingFor?.includes('target-not-focused')===true);clock.expire();
 await assert.rejects(pending,/readiness timeout: native wheel target focus/);
 assert.equal(focused,1);assert.deepEqual(report.waitingFor,['target-not-focused']);assert.equal(report.ready,undefined);
});
test('a late target snapshot cannot continue focus preparation or overwrite recorded state after the deadline',async()=>{
 let resolveRead;const calls=[],report={},clock=controlledWheelBudget();
 const pending=prepareWheelTarget({budget:clock.budget,report,read:()=>new Promise(resolve=>{resolveRead=resolve;}),focusWindow:()=>calls.push('window'),windowReady:()=>true,focusContents:()=>calls.push('contents')});
 await wheelMicrotasksUntil(()=>typeof resolveRead==='function');clock.expire();
 await assert.rejects(pending,/readiness timeout: initial target snapshot/);resolveRead(wheelReadySnapshot());await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(calls,[]);assert.equal(report.last,undefined);assert.equal(report.before,undefined);
});
test('one monotonic wheel preparation deadline survives synchronous clock overrun and is never reset',async()=>{
 let time=0,ran=false;const budget=wheelPreparationBudget({timeoutMs:12,now:()=>time});
 await assert.rejects(budget.run(()=>{time=13;return true;},'first'),/readiness timeout: first/);
 await assert.rejects(budget.run(()=>{ran=true;},'second'),/readiness timeout: second/);assert.equal(ran,false);assert.equal(budget.deadlineAt,12);
});
test('wheel preparation preserves the original sampling error instead of replacing it with a readiness timeout',async()=>{
 const original=Error('original renderer failure');let focused=false;
 await assert.rejects(prepareWheelTarget({budget:wheelPreparationBudget(),report:{},read:async()=>{throw original;},focusWindow(){focused=true;},windowReady:()=>true,focusContents(){focused=true;}}),error=>error===original);assert.equal(focused,false);
});


test('control-center gesture switch disables both open-Nora and closed-page dispatch',async()=>{
 let allowed=true;const f=await fixture({enabled:()=>allowed});await f.command('context',{open:true});allowed=false;assert.equal((await f.command('state')).supported,false);assert.equal((await f.wheel('left')).accepted,false);await f.command('context',{open:false});await f.closedWheel();f.pageWheel();f.advance(25);f.pageWheel();assert.equal(f.sent.length,0);allowed=true;await f.command('context',{open:true});assert.equal((await f.wheel('left')).accepted,true);assert.equal(f.latest().to,'c');f.controller.dispose();
});

test('an accepted page drag holds room feedback through stationary fingers, switches once, then fades from native end despite momentum',async()=>{
 let phase={attached:true,held:true,gesture:1,serial:1,phase:'began',momentum:'none',at:1000,timestamp:1};
 const f=await fixture({readNativePhase:()=>({...phase})});await f.command('feedback',{enabled:true});
 const rows=()=>f.sent.filter(item=>item.channel===Feedback.EVENT).map(item=>item.packet),fire=()=>{const [id,run]=f.timers.entries().next().value;f.timers.delete(id);run();};
 f.normalPage.nativeVisible=false;f.pageWheel();assert.equal(rows().length,0,'native phase alone cannot authorize an invisible guest');f.normalPage.nativeVisible=true;
 f.pageWheel(f.normalPage,{deltaX:8,deltaY:0});assert.equal(f.latest(),undefined,'the first small delta previews before the original switch threshold');assert.equal(rows().at(-1).state,'held');assert.equal(rows().at(-1).physical,true);assert.equal(rows().at(-1).progress,8/112);
 f.advance(2400);fire();assert.equal(rows().at(-1).state,'held','2.4 seconds with stationary fingers is not physical release');
 phase={...phase,phase:'changed',serial:2,at:f.now()};f.pageWheel();f.advance(20);phase.at=f.now();f.pageWheel();const request=f.latest();assert.equal(request.to,'c');f.setActive('c');assert.equal((await f.command('finish',{id:request.id,changed:true})).completed,true);
 const selected=f.sent.filter(item=>item.channel===EVENT).length;f.advance(1500);phase.at=f.now();await f.command('wheel',{scope:'panel',deltaX:200,deltaY:0});assert.equal(f.sent.filter(item=>item.channel===EVENT).length,selected,'a held slow gesture cannot re-arm after the wheel quiet/cooldown intervals');
 phase={...phase,held:false,phase:'ended',serial:3,at:f.now()};fire();const ended=rows().at(-1);assert.equal(ended.state,'released');assert.equal(ended.reason,'native-end');assert.equal(ended.releasedAt,f.now());
 f.advance(700);phase={...phase,phase:'none',momentum:'changed',serial:4,at:f.now()};await f.command('wheel',{scope:'panel',deltaX:200,deltaY:0});assert.equal(rows().at(-1).releasedAt,ended.releasedAt,'inertia cannot restart the fade');assert.equal(f.sent.filter(item=>item.channel===EVENT).length,selected);
 f.advance(300);fire();assert.equal(rows().at(-1).state,'hidden');assert.equal(f.now()-ended.releasedAt,1000);f.controller.dispose();
});

test('closed room button feedback uses current numbered room names before selection and quiet release only for a phaseless wheel',async()=>{
 const f=await fixture();f.service.state=()=>({desktopId:f.active(),desktops:{active:f.active(),items:[{id:'a',name:'Личное'},{id:'b',name:'Проект'},{id:'c',name:'Видео'}]}});await f.command('feedback',{enabled:true});await f.command('context',{open:false});
 await f.command('wheel',{scope:'control',deltaX:0,deltaY:12});const rows=()=>f.sent.filter(item=>item.channel===Feedback.EVENT).map(item=>item.packet);assert.deepEqual(rows().at(-1).rooms,[{id:'b',number:2,name:'Проект'},{id:'c',number:3,name:'Видео'}]);assert.equal(rows().at(-1).physical,false);assert.equal(f.latest(),undefined);
 f.advance(200);await f.command('wheel',{scope:'control',deltaX:0,deltaY:52});assert.equal(f.latest().to,'c');f.setActive('c');await f.command('finish',{id:f.latest().id,changed:true});
 f.advance(279);const fire=()=>{const [id,run]=f.timers.entries().next().value;f.timers.delete(id);run();};fire();assert.equal(rows().at(-1).state,'held');f.advance(1);fire();assert.equal(rows().at(-1).reason,'wheel-quiet');
 f.controller.dispose();assert.equal(f.timers.size,0);
});

test('privacy, lock, focus loss and a renderer replacement clear the owned gesture before later native end can publish it',async()=>{
 for(const reason of ['private','lock','blur','navigation']){
  const power=new EventEmitter(),phase={attached:true,held:true,gesture:1,serial:1,phase:'began',momentum:'none',at:1000};
  const f=await fixture({readNativePhase:()=>phase,powerMonitor:power});await f.command('feedback',{enabled:true});f.pageWheel(f.normalPage,{deltaX:8,deltaY:0});
  if(reason==='private'){f.privateSession({});const [id,run]=f.timers.entries().next().value;f.timers.delete(id);run();}
  else if(reason==='lock')power.emit('lock-screen');else if(reason==='blur')f.win.emit('blur');else f.win.webContents.emit('did-start-navigation',{},'file:///replacement',false,true);
  assert.equal(f.sent.filter(item=>item.channel===Feedback.EVENT).at(-1).packet.state,'hidden',reason);assert.equal(f.timers.size,0,reason);assert.equal(f.sent.some(item=>item.channel===EVENT),false,reason);f.controller.dispose();assert.equal(power.listenerCount('lock-screen'),0);
 }
});

test('the actual feedback DOM keeps named labels and peek for a held pause, releases native overlay immediately, and hides at one second',async()=>{
 const {createMouseDesktopGestureFeedback}=require('./mouse/desktop-gesture-feedback.js'),prior={document:global.document,window:global.window};
 class Node extends Element{
  constructor(){super();this.dataset={};this.style={setProperty:(name,value)=>{this.style[name]=value;}};this.classList={toggle(){}};this.value='';}
  append(...nodes){for(const node of nodes)super.append(node);}
  replaceChildren(...nodes){this.children=[];this.append(...nodes);}
  set textContent(value){this.value=value;this.children=[];}get textContent(){return this.value+this.children.map(node=>node.textContent).join('');}
 }
 const body=new Node(),documentListeners=new Map(),windowListeners=new Map(),timers=new Map();let time=1000,serial=0,receive,cleared,changed=0;
 global.document={body,createElement:()=>new Node(),querySelector:()=>({getBoundingClientRect:()=>({x:0,y:46,width:1000,height:700})}),addEventListener:(key,run)=>documentListeners.set(key,run),removeEventListener:key=>documentListeners.delete(key)};
 global.window={addEventListener:(key,run)=>windowListeners.set(key,run),removeEventListener:key=>windowListeners.delete(key)};
 const N={test:true,platform:'darwin',desktopGesture:async()=>({}),onDesktopGestureFeedback:fn=>{receive=fn;return()=>{};},onPreviewsCleared:fn=>{cleared=fn;return()=>{};}};
 const ui=createMouseDesktopGestureFeedback({N,tray:new Node(),model:{desktopId:'b',locale:'ru'},changed:()=>changed++,now:()=>time,setTimer:(run,delay)=>{const id=++serial;timers.set(id,{run,at:time+delay});return id;},clearTimer:id=>timers.delete(id)});
 const advance=ms=>{time+=ms;for(const [id,row]of [...timers])if(row.at<=time){timers.delete(id);row.run();}};
 const packet={id:'owned',state:'held',from:'b',to:'c',current:'b',direction:'left',physical:true,progress:.25,rooms:[{id:'b',number:2,name:'Проект'},{id:'c',number:3,name:'Видео'}]};
 try{
  receive(packet);assert.equal(ui.diagnostics().text,'2 · Проект→3 · Видео');assert.equal(ui.diagnostics().held,true);assert.equal(ui.diagnostics().peekVisible,true);assert.equal(body.children[1].style['--gesture-peek'],'19px');assert.equal(changed,1);
  advance(2400);assert.equal(ui.diagnostics().visible,true);assert.equal(ui.diagnostics().state,'held');assert.equal(timers.size,0,'a held label has no UI expiry timer');
  receive({...packet,state:'released',releasedAt:time,fadeMs:1000});assert.equal(ui.diagnostics().held,false);assert.equal(ui.diagnostics().peekVisible,false);assert.equal(changed,2,'native overlay is released at physical end, before the label fades');
  advance(799);assert.equal(ui.diagnostics().state,'released');advance(1);assert.equal(ui.diagnostics().state,'fading');advance(199);assert.equal(ui.diagnostics().visible,true);advance(1);assert.equal(ui.diagnostics().visible,false);
  receive({...packet,id:'next'});cleared();assert.equal(ui.diagnostics().visible,false);assert.equal(body.children[1].children[1].children.length,0,'privacy clearing removes cached neighboring pixels');
 }finally{ui.dispose();global.document=prior.document;global.window=prior.window;}
});

test('only the accepted visible physical page arms its exact native owner before the held packet',async()=>{
 const calls=[],phase={attached:true,held:true,gesture:5,serial:50,ownerSerial:49,phase:'changed',momentum:'none',at:1000};let f;
 f=await fixture({readNativePhase:()=>({...phase}),retainNativeWheelOwner:value=>{calls.push({value:value?{...value}:null,packets:f?.sent.length||0});return false;}});
 await f.command('feedback',{enabled:true});f.pageWheel(f.normalPage,{deltaX:8,deltaY:0});
 assert.deepEqual(calls.filter(row=>row.value),[{value:phase,packets:0}]);assert.equal(f.sent.at(-1).packet.state,'held','A refused native lease never fabricates input or suppresses actual UI feedback');
 f.advance(2400);phase.at=f.now();f.pageWheel(f.normalPage,{deltaX:56,deltaY:0});f.advance(20);phase.at=f.now();f.pageWheel(f.normalPage,{deltaX:56,deltaY:0});
 assert.equal(calls.filter(row=>row.value).length,1,'HUD updates and later deltas cannot retry arming');assert.equal(f.latest().gesture.count,2);assert.equal(f.latest().gesture.distance,112);
 f.controller.dispose();assert.equal(calls.at(-1).value,null);
 for(const invalid of ['hidden','native-hidden','frame','room','private','busy','disabled','detached','momentum','ordinary','control','Nora','classic']){
  const seen=[],native={...phase,at:1000},g=await fixture({enabled:()=>invalid!=='disabled',readNativePhase:()=>native,retainNativeWheelOwner:value=>seen.push(value)});
  try{
   await g.command('feedback',{enabled:true});
   if(invalid==='hidden')g.normalPage.visible=false;if(invalid==='native-hidden')g.normalPage.nativeVisible=false;if(invalid==='room')g.normalBrowser.mouseDesktops.bank.members.normal='a';if(invalid==='private')g.privateSession({});if(invalid==='busy')g.setBusy(true);
   if(invalid==='detached')native.attached=false;if(invalid==='momentum')Object.assign(native,{held:false,phase:'none',momentum:'changed'});if(invalid==='ordinary')Object.assign(native,{held:false,phase:'none'});
   if(invalid==='Nora')await g.command('context',{open:true});if(invalid==='classic')await g.command('context',{open:false,classicTabId:'normal',desktopId:'b'});
   if(invalid==='control')await g.command('wheel',{scope:'control',deltaX:8,deltaY:0});else g.pageWheel(g.normalPage,{deltaX:8,deltaY:0},invalid==='frame'?{}:g.normalPage.view.webContents.mainFrame);
   assert.equal(seen.filter(Boolean).length,0,invalid+' cannot grant the native page lease');
  }finally{g.controller.dispose();}
 }
});

test('page owner lease is revoked before feedback reset on lock, focus, context, renderer, release and disposal',async()=>{
 for(const invalid of ['lock','blur','context','renderer','release','dispose']){
  const power=new EventEmitter(),calls=[],phase={attached:true,held:true,gesture:5,serial:50,ownerSerial:49,phase:'changed',momentum:'none',at:1000};let f;
  f=await fixture({powerMonitor:power,readNativePhase:()=>phase,retainNativeWheelOwner:value=>calls.push({value,packets:f?.sent.length||0})});await f.command('feedback',{enabled:true});f.pageWheel(f.normalPage,{deltaX:8,deltaY:0});const before=f.sent.length;
  if(invalid==='lock')power.emit('lock-screen');else if(invalid==='blur')f.win.emit('blur');else if(invalid==='context')await f.command('context',{open:true});else if(invalid==='renderer')f.win.webContents.emit('render-process-gone');else if(invalid==='dispose')f.controller.dispose();else {Object.assign(phase,{held:false,phase:'ended',serial:51});const [id,run]=f.timers.entries().next().value;f.timers.delete(id);run();}
  assert.equal(calls.at(-1).value,null,invalid);assert.equal(calls.at(-1).packets,before,invalid+' clears native permission before publishing the UI state');f.controller.dispose();
 }
});


function retainedNoraGeometryTools({document,performance,MouseTest,MouseDesktopSlide}){
 const source=require('node:fs').readFileSync(require('node:path').join(__dirname,'mouse-665-windows-retained-628-ui-smoke.cjs'),'utf8'),start=source.indexOf('function noraSwitchReadback(){'),end=source.indexOf('function nativeCornerPaintReady(',start);
 assert.ok(start>=0&&end>start,'Use the actual installed Windows65 Nora readback and verifier');
 return new Function('assert','document','performance','MouseTest','MouseDesktopSlide',source.slice(start,end)+'return {read:noraSwitchReadback,verify:assertNoraSwitchGeometry};')(assert,document,performance,MouseTest,MouseDesktopSlide);
}
async function actualCompletedNoraGeometry({completed=false}={}){
 const f=await uiFixture({nativeOptions:{completed}});
 try{
  // Native box/ResizeObserver adapters are controlled. Hint visibility, its
  // completion receipt and paint callback come from the production controller.
  const hint=f.content.children[0],slide={last:null};let fitted=completed;
  const contentHeight=()=>hint.hidden?455:543,boxHeight=()=>fitted?contentHeight():543;
  f.tray.dataset={motion:'open'};f.tray.matches=selector=>selector===':modal'&&f.tray.open;
  f.tray.getBoundingClientRect=()=>({x:100,y:792-boxHeight(),width:1000,height:boxHeight()});
  f.content.getBoundingClientRect=()=>({height:contentHeight()});
  const query=f.tray.querySelector.bind(f.tray);f.tray.querySelector=selector=>selector==='.desk-content'?f.content:selector==='.desktop-gesture-hint'?hint:query(selector);
  const document={querySelector:selector=>selector==='#desktop-tray'?f.tray:selector==='#statusbar'?{getBoundingClientRect:()=>({top:792})}:selector==='.toolbar'?{getBoundingClientRect:()=>({bottom:40})}:null};
  // Match the real desktop UI container without replacing its gesture methods.
  const MouseTest={model:f.model,desktopUI:{gesture:f.ui}};
  const actualTools=retainedNoraGeometryTools({document,performance:{now:f.now},MouseTest,MouseDesktopSlide:slide});
  const actualRead=()=>actualTools.read(),actualFrame=()=>{const value=actualRead();return{...value,...value.nora,rafTime:value.at};};
  const before=actualRead(),states=[actualFrame()],changes=f.changes();f.advance(10);f.wheel('left');await tick();
  const packet=f.latest();assert.equal(f.calls(),1);assert.equal(f.ui.diagnostics().running,true);assert.equal(hint.hidden,completed);assert.equal(f.changes(),changes);
  f.model.switching=true;f.model.desktopSliding=true;states.push(actualFrame());f.advance(20);
  slide.last={strategy:'live',phase:'complete',startedAt:before.at+10,totalDurationMs:20,direction:1,layoutCalls:1,snapshotCaptures:0};
  f.model.switching=false;f.model.desktopSliding=false;f.finish();await tick();await tick();
  assert.equal(f.ui.diagnostics().lastResult.id,packet.id);assert.equal(f.ui.diagnostics().lastResult.completed,true);assert.equal(f.ui.diagnostics().learned,true);assert.equal(hint.hidden,true);assert.equal(f.changes(),changes+(completed?0:1),'The actual completion paint removes only the fresh hint');
  // Observe the completed hint before and after its controlled ResizeObserver
  // fit, with no permission for a geometry change during the pending switch.
  states.push(actualFrame());fitted=true;f.advance(16);states.push(actualFrame());const after=actualRead();
  return{proof:structuredClone({before,after,states,packet,last:slide.last}),verify:actualTools.verify};
 }finally{f.dispose();}
}
test('retained Windows65 Nora keeps the active switch stationary and fits the actual completed first-use hint',async()=>{
 const {proof,verify}=await actualCompletedNoraGeometry(),result=verify(proof);
 assert.equal(proof.before.gesture.learned,false);assert.equal(proof.after.gesture.learned,true);assert.equal(proof.before.nora.height,543);assert.equal(proof.after.nora.height,455);
 assert.equal(result.firstUse,true);assert.equal(result.reflowSeen,true);assert.ok(result.beforeCompletion>=2);assert.ok(result.afterCompletion>=2);assert.equal(result.tolerance,1);
});
test('retained Windows65 Nora rejects motion before completion and unrelated post-completion geometry',async()=>{
 const {proof,verify}=await actualCompletedNoraGeometry(),refuse=change=>{const bad=structuredClone(proof);change(bad);assert.throws(()=>verify(bad),{code:'ERR_ASSERTION'});};
 refuse(p=>{p.states[1].x+=2;});
 refuse(p=>{p.states[1].height-=2;p.states[1].y+=2;});
 refuse(p=>{p.states[1].gesture.learned=true;p.states[1].gesture.hintVisible=false;p.states[1].hintHidden=true;});
 refuse(p=>{p.states[2].gesture.lastResult.id='another-gesture';});
 refuse(p=>{p.states[2].switching=true;});
 refuse(p=>{p.states[2].sliding=true;});
 refuse(p=>{p.states[2].slide.startedAt-=100;});
 refuse(p=>{p.states[3].x+=2;});
 refuse(p=>{p.states[3].width+=2;});
 refuse(p=>{p.states[3].height-=3;p.states[3].y+=3;});
 refuse(p=>{p.states[3].height-=3;p.states[3].y+=3;p.states[3].fit.contentHeight-=3;});
 refuse(p=>{p.states[3].height=p.before.nora.height+2;p.states[3].y=p.before.nora.y-2;});
 refuse(p=>{p.states.push({...structuredClone(p.states[3]),...p.before.nora});});
 refuse(p=>{p.states[1].modal=false;});
 refuse(p=>{p.states=[];});
});
test('retained Windows65 already-trained switches retain the original full stationary geometry guard',async()=>{
 const {proof,verify}=await actualCompletedNoraGeometry({completed:true}),result=verify(proof);assert.equal(result.firstUse,false);assert.equal(result.reflowSeen,false);
 const bad=structuredClone(proof);bad.states[3].height-=3;bad.states[3].y+=3;bad.states[3].fit.contentHeight-=3;assert.throws(()=>verify(bad),{code:'ERR_ASSERTION'});
});

// Run the shipped scroll, adjacent-room block, failure catch and poller with
// controlled delivery and persistence. No native input is simulated as proof.
async function installedPageBurstFixture({delivery='at-post',rejectRoom=false,missingAck=0,postError=null,saveError=null}={}){
 const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require.resolve('./mouse-665-gesture-smoke.cjs'),'utf8'),helpers=fs.readFileSync(require.resolve('./mouse-631-smoke-helpers.cjs'),'utf8');
 const scrollSource=source.slice(source.indexOf('  async function scroll('),source.indexOf('  async function click('));
 const burstSource=source.slice(source.indexOf("  gesture.capture=await capture('held'"),source.indexOf("  await readGridDelivery('selected')"));
 const catchStart=source.indexOf(' }catch(error){failure=error;facts.error='),catchSource=source.slice(catchStart,source.indexOf('\n finally{',catchStart));
 const untilStart=helpers.indexOf(' async function until(check,label,ms=10000){'),untilSource=helpers.slice(untilStart,helpers.indexOf(' const frame=()=>',untilStart));
 assert.ok(scrollSource.startsWith('  async function scroll(')&&burstSource.includes("'one adjacent room selected'")&&catchSource.includes('failure=error')&&untilSource.includes('const limit=Math.min(deadline,performance.now()+ms)'));
 let state={attached:true,held:true,serial:50,gesture:5,ownerSerial:49,phase:'changed',momentum:'none',at:1000};
 const f=await fixture({readNativePhase:()=>({...state})});await f.command('feedback',{enabled:true});f.pageWheel(f.normalPage,{deltaX:8,deltaY:0});f.advance(2400);
 const facts={nativeInputs:[],pageGesture:{delivery:{}}},gesture=facts.pageGesture,where={selector:'#gesture-pad',tabId:'normal',webContentsId:109,point:{x:415,y:324}},events=[],posts=[],saved=[],queued=[];
 const copy=value=>JSON.parse(JSON.stringify(value)),deliver=packet=>{events.push('page-wheel');f.pageWheel(f.normalPage,{deltaX:-packet.dx,deltaY:-packet.dy});};
 const native={wheelState:()=>({...state}),testScroll(x,y,dx,dy,phase,momentum){
  const packet={x,y,dx,dy,phase,momentum};posts.push(packet);events.push('native-post');f.advance(10);
  if(postError)throw postError;
  if(posts.length!==missingAck){state={...state,serial:state.serial+1,phase,momentum,at:f.now()};if(delivery==='after-second-ack'&&posts.length===2)queued.push(packet);else deliver(packet);}
  return true;
 }};
 const untilCalls=[],actualUntil=new Function('performance','deadline','sleep','name',untilSource+'\nreturn until;')({now:()=>f.now()},f.now()+240000,async ms=>{f.advance(ms);},'665-gestures');
 const until=async(check,label,...args)=>{const call={label,args,startedAt:f.now()};untilCalls.push(call);try{return await actualUntil(check,label,...args);}finally{call.completedAt=f.now();events.push(label==='one adjacent room selected'?'room-wait-finished':'native-wait-finished');}};
 const js=async code=>{
  while(queued.length)deliver(queued.shift());
  const request=f.latest();if(request&&!rejectRoom&&f.active()!==request.to){f.setActive(request.to);const result=await f.command('finish',{id:request.id,changed:true});assert.equal(result.completed,true);events.push('room-ack');}
  return vm.runInNewContext(code,{MouseTest:{model:{switching:false,desktopId:f.active()}}});
 };
 const save=async()=>{saved.push({at:f.now(),active:f.active(),facts:copy(facts)});events.push('save');f.advance(Wheel.QUIET_MS+7);if(saveError)throw saveError;};
 const readGridDelivery=async label=>{facts.pageGesture.delivery[label]={observed:true};};
 const runFactory=new Function('assert','facts','gesture','where','sign','rooms','native','until','js','capture','save','Date','process','readGridDelivery',
  scrollSource+'\nreturn {scroll,run:async()=>{let failure;try{\n'+burstSource+'\n'+catchSource+'\nif(failure)throw failure;}};');
 const driver=runFactory(assert,facts,gesture,where,-1,['b','c'],native,until,js,async()=>{events.push('held-capture');return 'original-held.png';},save,{now:()=>f.now()},{pid:45919},readGridDelivery);
 return{...driver,f,facts,gesture,where,events,posts,saved,untilCalls,source,dispose:()=>f.controller.dispose()};
}

test('installed65 adjacent-room burst persists only after both original changes produce the actual room ACK',async()=>{
 for(const delivery of ['at-post','after-second-ack']){
  const h=await installedPageBurstFixture({delivery});
  try{
   try{await h.run();}catch(error){
    console.log('CONTROLLED_PAGE_BURST '+JSON.stringify({delivery,error:error.message,nativePosts:h.posts,requests:h.f.sent.filter(row=>row.channel===EVENT).length,fullSaves:h.saved.length,room:h.f.active(),until:h.untilCalls}));throw error;
   }
   const requests=h.f.sent.filter(row=>row.channel===EVENT);assert.equal(requests.length,1);assert.equal(requests[0].packet.to,'c');assert.equal(requests[0].packet.gesture.distance,112);assert.equal(requests[0].packet.gesture.count,2);
   assert.deepEqual(h.posts,Array.from({length:2},()=>({x:415,y:324,dx:-56,dy:0,phase:'changed',momentum:'none'})));
   assert.equal(h.f.active(),'c');assert.equal(h.facts.nativeInputs.length,2);assert.equal(h.gesture.changes.length,2);
   h.gesture.changes.forEach((row,index)=>{assert.equal(row,h.facts.nativeInputs[index]);assert.equal(row.posted,true);assert.equal(row.nativeAfter.serial,row.nativeBefore.serial+1);assert.equal(row.nativeAfter.phase,'changed');assert.equal(row.nativeAfter.momentum,'none');});
   assert.equal(h.saved.length,1,'Full persistence is outside both posts and the pending room IPC');assert.equal(h.saved[0].active,'c');assert.equal(h.saved[0].facts.pageGesture.changes.length,2);
   assert.ok(h.events.indexOf('room-ack')<h.events.indexOf('save'));assert.deepEqual(h.untilCalls.map(row=>[row.label,row.args]),[['AppKit observes actual scroll phase',[]],['AppKit observes actual scroll phase',[]],['one adjacent room selected',[]]]);
  }finally{h.dispose();}
 }
});

test('installed65 page burst preserves native ACK and room refusal receipts without extra posts or a new deadline',async()=>{
 for(const control of [{missingAck:2,label:'AppKit observes actual scroll phase'},{rejectRoom:true,label:'one adjacent room selected'}]){
  const h=await installedPageBurstFixture(control);
  try{
   await assert.rejects(h.run(),error=>error.message==='Mouse631 665-gestures timeout: '+control.label);
   assert.equal(h.posts.length,2);assert.equal(h.facts.nativeInputs.length,2);assert.equal(h.saved.length,1);assert.equal(h.saved[0].facts.nativeInputs.length,2);assert.equal(h.saved[0].facts.pageGesture.delivery.failure.observed,true);
   assert.equal(h.facts.error.message,'Mouse631 665-gestures timeout: '+control.label);assert.equal(h.saved[0].facts.error.message,h.facts.error.message);
   const waited=h.untilCalls.at(-1);assert.equal(waited.label,control.label);assert.deepEqual(waited.args,[]);assert.equal(waited.completedAt-waited.startedAt,10000,'Run the unchanged existing 10-second until budget');assert.equal(h.f.active(),'b');
   if(control.missingAck){assert.equal(h.f.latest(),undefined);assert.equal(h.gesture.changes,undefined);assert.equal(h.facts.nativeInputs[1].nativeAfter.serial,h.facts.nativeInputs[1].nativeBefore.serial);}
   else{assert.equal(h.f.latest().gesture.distance,112);assert.equal(h.gesture.changes.length,2,'A request alone cannot replace the existing room predicate');}
  }finally{h.dispose();}
 }
 const original=Error('original Quartz post failure'),h=await installedPageBurstFixture({postError:original,saveError:Error('secondary persistence failure')});
 try{
  await assert.rejects(h.run(),error=>error===original);assert.equal(h.posts.length,1);assert.equal(h.facts.nativeInputs.length,1);assert.equal(h.facts.nativeInputs[0].posted,false);assert.equal(h.saved.length,1);assert.equal(h.facts.error.message,original.message);
 }finally{h.dispose();}
});

test('installed65 scroll keeps default persistence and permits only the original end or exact adjacent-room changes to defer it',async()=>{
 const h=await installedPageBurstFixture();
 try{
  await h.scroll(h.where,-8,0,'changed');assert.equal(h.saved.length,1);
  await h.scroll(h.where,0,0,'ended','none',true);assert.equal(h.saved.length,1);
  await h.scroll(h.where,-56,0,'changed','none',true);await h.scroll(h.where,56,0,'changed','none',true);assert.equal(h.saved.length,1);assert.equal(h.posts.length,4);
  for(const args of [[-8,0,'changed','none'],[-56,1,'changed','none'],[-56,0,'began','none'],[-56,0,'changed','changed'],[1,0,'ended','none'],[0,1,'ended','none']]){
   await assert.rejects(h.scroll(h.where,...args,true),/Only the physical end or the two adjacent-room changes defer persistence/);assert.equal(h.posts.length,4,'Refused deferral cannot post another input');assert.equal(h.facts.nativeInputs.length,4);
  }
 }finally{h.dispose();}
});

// Exercise the same renderer/controller boundary as Mouse with the feedback
// bridge present. A native sample describes presentation timing, not whether
// a trusted wheel delta counts toward a normal grid switch.
for(const [route,first,last] of [
 ['open picker',8,40],['open horizontal',8,40],['button',8,56],['page',56,56],['panel',56,56]
]){
 test('room scrolling keeps the 6.0.64 threshold and one switch per burst on '+route,async()=>{
  for(const mode of ['release','phaseless','held']){
   let phase=mode==='phaseless'?null:{attached:true,held:true,gesture:7,serial:1,phase:'began',momentum:'none',at:1000};
   const open=route.startsWith('open'),f=await uiFixture({open,rooms:['a','b','c','d'],nativeOptions:{readNativePhase:()=>phase&&{...phase}}});
   try{
    let peeks=0,progress=0;
    f.service.previews={peek:()=>{peeks++;return null;}};
    f.N.desktopGesture=(action,value)=>{if(action==='progress')progress++;return f.command(action,value);};
    f.N.onDesktopGestureFeedback=()=>{};await f.command('feedback',{enabled:true});
    const send=async delta=>{
     if(route==='button')f.windowInput({deltaY:delta});
     else if(route==='page')f.pageWheel(f.normalPage,{deltaX:delta,deltaY:0});
     else if(route==='panel')await f.command('wheel',{scope:'panel',deltaX:delta,deltaY:0});
     else f.input(route==='open picker'?{deltaY:delta}:{deltaX:delta});
     await tick();
    };
    await send(first);assert.equal(f.calls(),0,mode+' below threshold');
    f.advance(16);
    if(mode==='release')phase={...phase,held:false,phase:'none',momentum:'began',serial:2,at:f.now()};
    await send(last);assert.equal(f.calls(),1,mode+' exact threshold');assert.equal(f.latest().to,'c');
    f.finish();await tick();await tick();assert.equal(f.active(),'c');assert.equal(f.ui.diagnostics().lastResult.completed,true);
    if(!open&&mode==='release'){
     const packets=f.sent.filter(row=>row.channel===Feedback.EVENT).map(row=>row.packet);
     const released=packets.findIndex(packet=>packet.state==='released');
     assert.ok(released>0,'release follows the first drag sample');
     assert.equal(packets.slice(released).some(packet=>packet.state==='held'),false,'a switch must not re-arm a released overlay');
    }
    f.normalBrowser.mouseDesktops.bank.members.normal='c';
    for(const delta of [first,last]){f.advance(40);await send(delta);}
    assert.equal(f.calls(),1,mode+' tail must not enter the fourth room');
    // The next independent burst uses the original picker/closed thresholds,
    // even while the prior animation or an old held sample is still present.
    f.advance(open?281:421);
    if(mode==='release')phase={...phase,held:true,phase:'began',momentum:'none',gesture:8,serial:3,at:f.now()};
    await send(-first);assert.equal(f.calls(),1);f.advance(16);await send(-last);
    assert.equal(f.calls(),2,mode+' next independent burst');assert.equal(f.latest().to,'b');
    f.finish();await tick();await tick();assert.equal(f.active(),'b');assert.equal(f.tray.open,open);
    assert.equal(f.writes.length,1);assert.deepEqual(f.errors,[]);
    if(open){
     assert.equal(progress,0,'the picker must not send per-delta progress IPC');
     assert.equal(peeks,0,'the open picker already shows the neighboring rooms');
     assert.equal(f.sent.some(row=>row.channel===Feedback.EVENT&&row.packet.state==='held'),false);
    }
   }finally{f.dispose();}
  }
 });
}

test('Windows direct room input never captures the wheel, polls a phase, mounts a peek or reads previews',async()=>{
 let polled=0,leased=0,peeked=0;
 const original=global.createMouseDesktopGestureFeedback;
 global.createMouseDesktopGestureFeedback=()=>{throw Error('Windows must not mount a preview');};
 const f=await uiFixture({open:false,nativeOptions:{directRooms:true,readNativePhase:()=>{polled++;},retainNativeWheelOwner:()=>{leased++;}}});
 try{
  await f.command('feedback',{enabled:true});
  f.service.previews={peek(){peeked++;}};
  f.pageWheel(f.normalPage,{deltaX:48,deltaY:0});f.advance(18);
  assert.equal(f.calls(),0);assert.equal(f.timers.size,0);
  f.pageWheel(f.normalPage,{deltaX:64,deltaY:0});await tick();
  assert.equal(f.calls(),1);assert.equal(f.latest().to,'c');f.finish();await tick();await tick();
  assert.equal(f.ui.diagnostics().lastResult.completed,true);
  f.advance(510);f.windowInput({deltaY:-64});await tick();
  assert.equal(f.calls(),2);assert.equal(f.latest().to,'b');f.finish();await tick();await tick();
  assert.equal(f.active(),'b');
  assert.deepEqual([polled,leased,peeked,f.timers.size],[0,0,0,0]);
  assert.equal(f.sent.some(row=>row.channel===Feedback.EVENT),false);
 }finally{f.dispose();global.createMouseDesktopGestureFeedback=original;}
});
test('direct room switch keeps one wheel burst when its remaining events reach another guest',async()=>{
 const f=await uiFixture({open:false,rooms:['a','b','c','d'],nativeOptions:{directRooms:true}});
 try{
  f.pageWheel();f.advance(18);f.pageWheel();await tick();
  assert.equal(f.calls(),1);assert.equal(f.latest().to,'c');f.finish();await tick();await tick();
  const next={id:'next',visible:true,view:{getVisible:()=>true,webContents:{...f.normalPage.view.webContents,mainFrame:{}}}};
  f.normalPage.visible=false;f.normalBrowser.tabs.set(next.id,next);f.normalBrowser.mouseDesktops.bank.members[next.id]='c';
  await f.ui.sync();
  for(let i=0;i<32;i++){f.advance(80);f.pageWheel(next);await tick();}
  assert.equal(f.calls(),1);assert.equal(f.active(),'c');
  f.advance(Wheel.QUIET_MS+1);f.pageWheel(next);await tick();assert.equal(f.calls(),1);
  f.advance(18);f.pageWheel(next);await tick();
  assert.equal(f.calls(),2);assert.equal(f.latest().tabId,next.id);assert.equal(f.latest().to,'d');
  f.finish();await tick();await tick();assert.equal(f.active(),'d');
 }finally{f.dispose();}
});
test('gestures re-enable immediately from Settings without relaunch or reopening Home',async()=>{
 let enabled=false;
 const f=await uiFixture({open:false,nativeOptions:{directRooms:true,enabled:()=>enabled}});
 try{
  assert.equal(f.ui.diagnostics().supported,false);
  enabled=true;f.settings({desktopGestures:true});await tick();
  assert.equal(f.ui.diagnostics().supported,true);
  f.pageWheel();f.advance(20);f.pageWheel();await tick();
  assert.equal(f.calls(),1);f.finish();await tick();await tick();assert.equal(f.active(),'c');
  enabled=false;f.settings({desktopGestures:false});await tick();f.advance(750);
  f.windowInput({deltaY:-72});await tick();assert.equal(f.calls(),1);
  assert.equal(f.ui.diagnostics().supported,false);
 }finally{f.dispose();}
});

test('turning gestures off clears a partly accumulated wheel stream on the visible grid',async()=>{
 let enabled=true;
 const f=await uiFixture({open:false,nativeOptions:{directRooms:true,enabled:()=>enabled}});
 try{
  f.pageWheel();f.advance(20);enabled=false;f.settings({desktopGestures:false});await tick();
  f.pageWheel();f.advance(20);enabled=true;f.settings({desktopGestures:true});await tick();
  f.pageWheel();await tick();assert.equal(f.calls(),0);
  f.advance(20);f.pageWheel();await tick();assert.equal(f.calls(),1);
  f.finish();await tick();await tick();assert.equal(f.active(),'c');
 }finally{f.dispose();}
});
