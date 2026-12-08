'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),{PassThrough,Writable}=require('node:stream');
const {runKeySequence,ORDERS}=require('./mouse-665-windows-capture-input.cjs');
function fixture({onPhase=async()=>({}),failAt=-1,owner=false}={}){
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
   const [key,down]=ORDERS[request.order][index],phase={type:'phase',index,key,down,sent:1};phases.push(phase);
   queueMicrotask(()=>emit(phase));done();
  }});
  queueMicrotask(()=>emit({type:'ready',request,at:Date.now()}));return child;
 }
 return{runtime,window,native,phases,commands,run:order=>runKeySequence({runtime,window,native,order,spawn,onPhase:async phase=>{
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
