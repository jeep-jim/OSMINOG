'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{PassThrough,Writable}=require('node:stream');
const {runKeySequence,runFullscreenEscape,ORDERS}=require('./mouse-665-windows-capture-input.cjs');
function fixture({onPhase=async()=>({}),failAt=-1,owner=false,wallNow}={}){
 const phases=[],commands=[];let completed=-1;
 const runtime={platform:'win32',pid:101,argv:['--mouse-662-notebook-smoke'],env:{CI:'true',MOUSE_TEST_PROFILE:'C:\\fixture\\Profile',MOUSE_662_NOTEBOOK_CONFIG:'C:\\fixture\\notebook.json',MOUSE_WINDOWS_TEST_PYTHON:'C:\\Python\\python.exe',MOUSE_WINDOWS_TEST_DRIVER:'C:\\source\\tools\\mouse665-windows-input.py'}};
 if(owner){runtime.argv=['--mouse-665-owner-write'];delete runtime.env.MOUSE_662_NOTEBOOK_CONFIG;runtime.env.MOUSE_665_OWNER_CONFIG='C:\\fixture\\owner.json';}
 const bytes=Buffer.alloc(8);bytes.writeBigUInt64LE(303n);
 const window={getNativeWindowHandle:()=>bytes},native={capturePriorityState:()=>({installed:true,owned:true,pid:101,threadId:202,currentThreadId:202,windowNumber:303,controlDown:false,altDown:false,sDown:false,spaceDown:false})};
 function spawn(_executable,args,options){
  assert.equal(options.env.MOUSE_665_CAPTURE_INPUT_CONTEXT,owner?'owner':'notebook');
  const request=JSON.parse(args[2]),child=new EventEmitter();child.stdout=new PassThrough();child.stderr=new PassThrough();
  const emit=value=>child.stdout.write('MOUSE_665_CAPTURE_INPUT '+JSON.stringify(value)+'\n');
  child.stdin=new Writable({write(chunk,_encoding,done){
   const command=String(chunk).trim();commands.push(command);
   if(command==='abort'){queueMicrotask(()=>{emit({type:'done',passed:false,phaseCount:phases.length,cleanup:[{key:'ALT',down:false,sent:1}]});child.emit('close',1);});done();return;}
   if(command==='done '+ORDERS[request.order].length){assert.equal(completed,ORDERS[request.order].length-1);queueMicrotask(()=>{emit({type:'done',passed:true,phaseCount:phases.length,cleanup:[]});child.emit('close',0);});done();return;}
   const index=Number(command.slice(5));assert.equal(index,completed+1,'no next key can be sent before the previous onPhase resolves');
   const [key,down]=ORDERS[request.order][index],phase={type:'phase',index,key,down,sent:1,postedAt:100+index*10};phases.push(phase);
   queueMicrotask(()=>emit(phase));done();
  }});
  queueMicrotask(()=>emit({type:'ready',request,at:Date.now()}));return child;
 }
 return{runtime,window,native,phases,commands,spawn,ack:index=>{completed=index;},run:order=>runKeySequence({runtime,window,native,order,spawn,wallNow,onPhase:async phase=>{
  if(phase.index===failAt)throw Error('source menu closed');
  await onPhase(phase);completed=phase.index;return{processed:true};
 }})};
}
test('async real-input driver waits for the application acknowledgement before each next key',async()=>{
 const observed=[];const f=fixture({onPhase:phase=>new Promise(resolve=>setTimeout(()=>{observed.push(phase.index);resolve();},5))});
 const receipt=await f.run('alt-ctrl-s');assert.equal(receipt.source,'User32 SendInput acknowledged phases');
 assert.deepEqual(observed,[0,1,2,3,4,5]);assert.deepEqual(f.commands,['next 0','next 1','next 2','next 3','next 4','next 5','done 6']);assert.equal(receipt.phases.length,6);
 const raw=Buffer.from(receipt.driverOutput.text,'utf8');assert.equal(receipt.driverOutput.size,raw.length);assert.equal(receipt.driverOutput.sha256,require('node:crypto').createHash('sha256').update(raw).digest('hex'));
 const original=receipt.driverOutput.text.trim().split('\n').map(line=>JSON.parse(line.slice('MOUSE_665_CAPTURE_INPUT '.length)));assert.deepEqual(original,[receipt.ready,...receipt.phases.map(row=>row.native),receipt.done]);
});
test('failed modifier observation aborts without sending S and keeps the native child cleanup path',async()=>{
 const f=fixture({failAt:1});await assert.rejects(f.run('ctrl-alt-s'),/source menu closed/);
 assert.deepEqual(f.phases.map(row=>row.key),['CTRL','ALT']);assert.deepEqual(f.commands,['next 0','next 1','abort']);
});

test('acknowledged key phases sample the supplied wall clock after each actual phase callback',async()=>{
 let current=-1;const events=[],f=fixture({onPhase:phase=>{current=phase.index;events.push('phase'+current);},wallNow:()=>{events.push('clock'+current);return 1796883442183+current*20;}});
 const receipt=await f.run('ctrl-alt-s');assert.deepEqual(receipt.phases.map(row=>row.checkedAt),[1796883442183,1796883442203,1796883442223,1796883442243,1796883442263,1796883442283]);
 assert.deepEqual(events,[0,1,2,3,4,5].flatMap(index=>['phase'+index,'clock'+index]));assert.deepEqual(f.commands,['next 0','next 1','next 2','next 3','next 4','next 5','done 6']);
 const original=receipt.driverOutput.text.trim().split('\n').map(line=>JSON.parse(line.slice('MOUSE_665_CAPTURE_INPUT '.length)));assert.deepEqual(original,[receipt.ready,...receipt.phases.map(row=>row.native),receipt.done]);
});
test('helper refuses a different HWND and invalid scope before launching native input',async()=>{
 const f=fixture();f.native.capturePriorityState=()=>({installed:true,owned:true,pid:101,threadId:202,currentThreadId:202,windowNumber:304});
 await assert.rejects(f.run('ctrl-alt-s'),/Exact installed Mouse/);assert.deepEqual(f.commands,[]);
 await assert.rejects(f.run('__proto__'),/Owned Windows65/);assert.deepEqual(f.commands,[]);
});

test('input does not take ownership of an already held shortcut key or another smoke scope',async()=>{
 const f=fixture(),original=f.native.capturePriorityState;
 for(const key of ['controlDown','altDown','sDown']){f.native.capturePriorityState=()=>({...original(),[key]:true});await assert.rejects(f.run('ctrl-alt-s'),/already held/);}
 f.native.capturePriorityState=original;f.runtime.argv=['--mouse-665-owner-write'];await assert.rejects(f.run('ctrl-alt-s'),/Owned Windows65/);assert.deepEqual(f.commands,[]);
});

test('isolated owner Alt+Space uses the same acknowledged original-output protocol and refuses an ambiguous route',async()=>{
 const f=fixture({owner:true}),receipt=await f.run('alt-space');
 assert.deepEqual(f.phases.map(row=>[row.key,row.down]),[['ALT',true],['SPACE',true],['SPACE',false],['ALT',false]]);
 assert.deepEqual(f.commands,['next 0','next 1','next 2','next 3','done 4']);assert.equal(receipt.done.passed,true);
 const held=fixture({owner:true}),read=held.native.capturePriorityState;held.native.capturePriorityState=()=>({...read(),spaceDown:true});await assert.rejects(held.run('alt-space'),/already held/);assert.deepEqual(held.commands,[]);
 const ambiguous=fixture({owner:true});ambiguous.runtime.argv.push('--mouse-662-notebook-smoke');await assert.rejects(ambiguous.run('alt-space'),/Owned Windows65/);assert.deepEqual(ambiguous.commands,[]);
});

function escapeFixture(fault){
 const f=fixture({owner:true}),read=f.native.capturePriorityState,events=[],id={tabId:'video',webContentsId:10};
 f.window.isFocused=()=>true;
 f.window.mouseHtmlFullscreen={state:()=>id,active:true};
 f.native.capturePriorityClock=()=>100+f.phases.length*10;
 f.native.capturePriorityState=()=>({...read(),menuCount:0,escapeDown:f.phases.length===1&&fault!=='queue'});
 const until=async(check,label)=>{
  const {index,down,postedAt}=f.phases.at(-1);assert.equal(check(),false);
  const event=down?{event:'leave-html-full-screen'}:{event:'before-input-event',key:'Escape',type:'keyUp'};
  if(fault!=='no exit')f.window.mouseHtmlFullscreen.active=false;
  events.push({...event,...id,webContentsId:fault==='foreign'&&!down?11:10,wallAt:postedAt+(fault==='stale'?-2:1)});
  if(!check())throw Error(label);
  f.ack(index);
 };
 return{...f,events,run:()=>runFullscreenEscape({...f,events,until,tabId:id.tabId,webContents:{id:10,isFocused:()=>true}})};
}
test('fullscreen Escape requires UI-thread down and HTML leave before authorizing the original keyUp',async()=>{
 const f=escapeFixture(),proof=await f.run();
 assert.deepEqual(f.commands,['next 0','next 1','done 2']);
 assert.deepEqual(proof.phases.map(p=>[p.native.key,p.native.down,p.observed.native.escapeDown]),[['ESC',true,true],['ESC',false,false]]);
 assert.deepEqual(proof.phases.map(p=>p.observed.event),f.events);
 assert.equal(f.events.some(e=>e.type==='keyDown'),false);
});
test('fullscreen Escape rejects another scope, stale or foreign delivery, absent down and absent exit',async()=>{
 await assert.rejects(fixture().run('fullscreen-escape'),/isolated owner/);
 const held=escapeFixture(),read=held.native.capturePriorityState;held.native.capturePriorityState=()=>({...read(),escapeDown:true});
 await assert.rejects(held.run(),/already held/);assert.deepEqual(held.commands,[]);
 for(const fault of ['foreign','stale','queue','no exit']){
  const f=escapeFixture(fault);await assert.rejects(f.run(),/fullscreen Escape/i);
  assert.deepEqual(f.commands,fault==='foreign'?['next 0','next 1','abort']:['next 0','abort']);
 }
});

function retainedCaptureClick({emit=true,alter=event=>event,ordinaryTrusted=true}={}){
 const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require.resolve('./mouse-665-windows-retained-636-retained-smoke.cjs'),'utf8');
 const actual=source.match(/ async function click\([\s\S]*?\n \}/)?.[0];assert.ok(actual);
 let clock=1000,opened=0,documentEvents=[],begun='';const listeners=new Map(),posts=[],facts={nativeInputs:[]},FakeDate={now:()=>clock};
 const button={id:'screenshot-button',disabled:false,hidden:false,contains:node=>node===button},other={id:'ordinary-control'};
 const win={addEventListener(type,listener){listeners.set(type,listener);},removeEventListener(type){listeners.delete(type);}},doc={activeElement:null,querySelector:selector=>selector==='#screenshot-button'?button:other,defaultView:win};
 const create=require('./mouse/capture-priority.js').createMouseCapturePriority,priority=vm.runInNewContext('('+create.toString()+')',{Date:FakeDate})({N:{test:true},open:()=>{opened++;},document:doc,window:win});
 function dispatch(type,target){const event={type,target,button:0,isPrimary:true,isTrusted:true,pointerId:7,detail:1,clientX:35,clientY:80,preventDefault(){this.prevented=true;},stopImmediatePropagation(){this.stopped=true;}};listeners.get(type)?.(event);if(type==='click'&&!event.stopped)documentEvents.push({type:'click',trusted:ordinaryTrusted,matches:target===doc.querySelector(begun),selector:begun});return event;}
 // A real old priority event must not satisfy the next single native post.
 dispatch('pointerdown',button);dispatch('click',button);opened=0;clock=2000;
 const fixture={frame:async()=>{},until:async(read,label)=>{const value=await read();if(!value)throw Error('controlled timeout: '+label);return value;},js:async code=>{
  if(code.startsWith('document.querySelector('))return true;
  if(code.startsWith('(function nativeHitTarget'))return{ready:true,x:35.25,y:80.25};
  if(code.startsWith('__mouse633Input.begin(')){begun=JSON.parse(code.slice('__mouse633Input.begin('.length,-1));documentEvents=[];return;}
  if(code==='MouseCapturePriority.test.read().length')return priority.test.read().length;
  const slice=code.match(/^MouseCapturePriority\.test\.read\(\)\.slice\((\d+)\)$/);if(slice)return priority.test.read().slice(Number(slice[1])).map(alter);
  if(code==='__mouse633Input.read()')return documentEvents;
  throw Error('Unexpected actual retained fixture evaluation: '+code);
 }};
 const click=vm.runInNewContext('('+actual+')',{app:{getVersion:()=> '6.0.65'},process:{platform:'win32',pid:1420},assert,Date:FakeDate,fixture,focus:async()=>{},nativeHitTarget:function nativeHitTarget(){},win:{getContentBounds:()=>({x:10,y:20})},facts,inputSource:()=> 'User32',nativeInput:{testClick:async(x,y)=>{posts.push({x,y});clock++;if(emit){const target=begun==='#screenshot-button'?button:other;dispatch('pointerdown',target);dispatch('click',target);}clock++;return true;}}});
 return{click,posts,facts,priority,opened:()=>opened,documentEvents:()=>documentEvents};
}
test('retained636 accepts the actual consumed capture-priority press from one Windows post',async()=>{
 const f=retainedCaptureClick(),row=await f.click('#screenshot-button');
 assert.equal(f.posts.length,1);assert.equal(f.opened(),1);assert.deepEqual(f.documentEvents(),[]);
 assert.equal(row.source,'User32');assert.equal(row.pid,1420);assert.equal(row.selector,'#screenshot-button');assert.equal(row.posted,true);assert.equal(row.eventSource,'MouseCapturePriority.test');assert.equal(row.eventsBefore,1);
 assert.equal(row.at,2000);assert.equal(row.events.length,1);assert.equal(row.events[0].at,2001);assert.equal(row.events[0].type,'pointerdown');assert.equal(row.events[0].trusted,true);
 assert.equal(row.clientPoint.x,35);assert.equal(row.clientPoint.y,80);f.priority.dispose();
});
test('retained636 refuses stale missing foreign-point and untrusted capture-priority receipts',async()=>{
 const missing=retainedCaptureClick({emit:false});await assert.rejects(missing.click('#screenshot-button'),/trusted screenshot-button press/);assert.equal(missing.posts.length,1);missing.priority.dispose();
 for(const change of [e=>({...e,trusted:false}),e=>({...e,type:'click'}),e=>({...e,route:'keyboard-click'}),e=>({...e,button:2}),e=>({...e,x:e.x+2}),e=>({...e,y:e.y+2}),e=>({...e,at:1999}),e=>({...e,at:'2001'}),e=>({...e,x:'35'})]){
  const f=retainedCaptureClick({alter:change});await assert.rejects(f.click('#screenshot-button'),/trusted screenshot-button press/);assert.equal(f.posts.length,1);f.priority.dispose();
 }
});
test('retained636 ordinary controls still require their original trusted document click',async()=>{
 const f=retainedCaptureClick(),row=await f.click('#ordinary-control');assert.equal(f.posts.length,1);assert.equal(f.opened(),0);assert.equal(row.eventSource,undefined);assert.equal(row.events.length,1);assert.equal(row.events[0].type,'click');assert.equal(row.events[0].matches,true);f.priority.dispose();
 const bad=retainedCaptureClick({ordinaryTrusted:false});await assert.rejects(bad.click('#ordinary-control'),/634 trusted click #ordinary-control/);assert.equal(bad.posts.length,1);bad.priority.dispose();
});

test('Windows65 real system-menu button leaves the window thread free for dispatch, and requires an owned press + release',async()=>{
 const {systemButton}=require('./mouse-665-windows-system-menu-capture-smoke.cjs').fixtures;
 const {runtime}=fixture({owner:true}),request={schema:1,pid:101,hwnd:'303',point:{x:90,y:97}},
  reference={request,state:{pid:101,hwnd:'303',menu:{hwnd:'505'}}};
 let calls=0,change=()=>{};
 const execFile=(python,args,opts,done)=>{
  calls++;assert.equal(python,runtime.env.MOUSE_WINDOWS_TEST_PYTHON);
  assert.ok(args[0].endsWith('mouse665-windows-system-menu-button.py'));assert.equal(args[1],'--button');
  assert.deepEqual(JSON.parse(args[2]),request);assert.equal(opts.timeout,10000);assert.equal(opts.windowsHide,true);
  const result=structuredClone({schema:1,source:'User32 SendInput',trigger:'button',physicalUserDeviceVerified:false,request,
   cursorBefore:request.point,observations:{before:reference},passed:true,cleanup:[],released:true,
   phases:[{name:'buttonDown',key:'LBUTTON',down:true,sent:1},{name:'buttonUp',key:'LBUTTON',down:false,sent:1}]});
  change(result);setImmediate(()=>done(null,JSON.stringify(result)+'\r\n',''));
 };
 const press=()=>systemButton(reference,{runtime,execFile});
 assert.equal((await press()).passed,true);
 for(change of [r=>r.phases.pop(),r=>r.phases.reverse(),r=>r.phases[0].sent=0,r=>r.cleanup.push('LBUTTON'),r=>r.released=false,
                r=>r.cursorBefore.x++,r=>r.observations.before.state.menu.hwnd='909',r=>r.passed=false]){
  await assert.rejects(press());
 }
 const previous=calls;runtime.argv=[];await assert.rejects(press());assert.equal(calls,previous);
});

test('system Escape is a separate paired owner action, refusing absent, busy, held or foreign menus',async()=>{
 await assert.rejects(fixture().run('system-menu-escape'),/isolated owner/);
 const f=fixture({owner:true}),read=f.native.capturePriorityState;
 const menu={systemMenuLive:true,menuCount:1,nativeMenuOwner:303,pending:false,escapeDown:false};
 for(const bad of [{systemMenuLive:false},{menuCount:0},{pending:true},{nativeMenuOwner:505},{escapeDown:true},{spaceDown:true}]){
  f.native.capturePriorityState=()=>({...read(),...menu,...bad});await assert.rejects(f.run('system-menu-escape'));
 }
 assert.deepEqual(f.commands,[]);f.native.capturePriorityState=()=>({...read(),...menu});
 const receipt=await f.run('system-menu-escape');assert.equal(receipt.done.passed,true);
 assert.deepEqual(f.commands,['next 0','next 1','done 2']);assert.deepEqual(f.phases.map(p=>[p.key,p.down]),[['ESC',true],['ESC',false]]);
});

test('menu refusal Escape stops on actual exit and never crosses into another menu',async()=>{
 const {dismissRefusedMenu}=require('./mouse-665-windows-system-menu-capture-smoke.cjs').fixtures;
 const owner={pid:101,hwnd:'303'};
 for(const scenario of [1,2,'replaced','stuck','programmatic']){
  const start={installed:true,owned:true,systemMenu:true,systemMenuLive:true,pid:101,windowNumber:303,nativeMenuOwner:303,
   threadId:202,currentThreadId:202,menuCount:1,nativeMenuFlags:20,menuEpoch:15,menuBeganAt:30,nativeMenuEnterCount:8,
   nativeMenuExitCount:7,nativeMenuCancelCount:4,pending:false,escapeDown:false};
  let calls=0,state={...start};const row={menuState:start,menu:{closedAt:null},refusalObservedAt:100};
  const post=async()=>{
   calls++;
   if(scenario==='replaced')state.menuEpoch+=2;
   if(calls===scenario||scenario==='programmatic'){
    row.menu.closedAt=115;
    state={...state,menuCount:0,systemMenuLive:false,menuEndedAt:115,menuEpoch:16,nativeMenuExitCount:8};
    if(scenario==='programmatic')state.nativeMenuCancelCount++;
   }
   return{done:{passed:true,cleanup:[]}};
  };
  const outcome=dismissRefusedMenu({row,owner,status:()=>state,post});
  if(typeof scenario==='number'){assert.deepEqual(await outcome,{source:'User32',pid:101,key:'ESC',posted:true});assert.equal(row.escapeSequences.length,scenario);assert.equal(calls,scenario);}
  else{await assert.rejects(outcome);assert.equal(calls,scenario==='stuck'?2:1);}
 }
});
