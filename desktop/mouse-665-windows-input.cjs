'use strict';
// Installed65 fixtures only. Keep User32 input and DPI conversion in the
// existing Windows driver; command names map to actual Windows accelerators.
const assert=require('node:assert/strict'),path=require('node:path');
const CHORDS=Object.freeze({SELECT_ALL:'CTRL+A',PASTE:'CTRL+V',COPY:'CTRL+C',SAVE:'CTRL+S',FIND:'CTRL+F'});
function createWindowsInput65(options={}){
 const runtime=options.runtime||process;
 assert.equal(runtime.platform,'win32');assert.equal(runtime.env.CI,'true');assert.ok(path.win32.isAbsolute(runtime.env.MOUSE_TEST_PROFILE||''));
 const base=require('./mouse-windows-input.cjs').createWindowsInput(options);
 function welcomeInput(win,x,y,action){
  assert.equal(runtime.arch,'x64');assert.ok(runtime.argv.includes('--mouse-windows-smoke'));
  assert.ok(Number.isInteger(runtime.pid)&&runtime.pid>0&&path.win32.basename(runtime.env.MOUSE_WINDOWS_TEST_DRIVER)==='mouse665-windows-retained.py');
  assert.ok(win.isVisible()&&!win.isMinimized()&&win.isFocused()&&win.webContents.isFocused());
  const handle=win.getNativeWindowHandle();assert.ok(Buffer.isBuffer(handle)&&handle.length===8);
  const hwnd=handle.readBigUInt64LE().toString();assert.notEqual(hwnd,'0');
  const p=(options.screen||require('electron').screen).dipToScreenPoint({x,y});
  assert.ok([p.x,p.y].every(Number.isSafeInteger));
  const spawn=options.spawnSync||require('node:child_process').spawnSync;
  const result=spawn(runtime.env.MOUSE_WINDOWS_TEST_PYTHON,[runtime.env.MOUSE_WINDOWS_TEST_DRIVER,'--input',action,String(p.x),String(p.y),String(runtime.pid),hwnd],
   {env:runtime.env,encoding:'utf8',windowsHide:true,timeout:7000,maxBuffer:65536});
  if(result.error||result.status!==0||result.stdout?.trim()!=='MOUSE_WINDOWS_INPUT_OK')throw Error('Windows65 welcome target rejected: '+(result.error?.message||result.stderr||'code '+result.status));
  return true;
 }
 function wheelRequest(win,x,y,deltaX,deltaY){
  assert.equal(runtime.arch,'x64');assert.ok(runtime.argv.some(flag=>['--mouse-665-owner-write','--mouse-665-gesture-smoke'].includes(flag)));
  assert.ok(Number.isInteger(runtime.pid)&&runtime.pid>0&&path.win32.isAbsolute(runtime.env.MOUSE_665_OWNER_CONFIG||''));
  assert.ok([x,y].every(Number.isFinite)&&[deltaX,deltaY].every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=1200)&&(deltaX===0)!==(deltaY===0));
  assert.equal(win.isDestroyed(),false);assert.equal(win.isVisible(),true);assert.equal(win.isMinimized(),false);assert.equal(win.isFocused(),true);
  const display=options.screen||require('electron').screen,handle=win.getNativeWindowHandle();assert.ok(Buffer.isBuffer(handle)&&handle.length===8);
  const owner={schema:1,pid:runtime.pid,hwnd:handle.readBigUInt64LE().toString(),clientBounds:display.dipToScreenRect(win,win.getContentBounds())};assert.notEqual(owner.hwnd,'0');
  const point=display.dipToScreenPoint({x:Math.round(x),y:Math.round(y)}),box=owner.clientBounds;
  assert.ok([...Object.values(box),point.x,point.y].every(Number.isSafeInteger)&&box.width>0&&box.height>0&&point.x>=box.x&&point.y>=box.y&&point.x<box.x+box.width&&point.y<box.y+box.height);
  return{schema:1,owner,point,deltaX,deltaY};
 }
 function testWheel(...args){
  const request=wheelRequest(...args),spawn=options.spawnSync||require('node:child_process').spawnSync;
  const result=spawn(runtime.env.MOUSE_WINDOWS_TEST_PYTHON,[runtime.env.MOUSE_WINDOWS_TEST_DRIVER,'--input','wheel',JSON.stringify(request)],{env:runtime.env,encoding:'utf8',windowsHide:true,timeout:7000,maxBuffer:65536});
  if(result.error||result.status!==0)throw Error('Windows65 owned wheel driver failed: '+(result.error?.message||result.stderr||'code '+result.status));
  return receiptFor(request,result.stdout);
 }
 function receiptFor(request,stdout){
  const {point,owner}=request,box=owner.clientBounds;
  const lines=String(stdout).trim().split(/\r?\n/);assert.equal(lines.length,2);assert.equal(lines[1],'MOUSE_WINDOWS_INPUT_OK');assert.ok(lines[0].startsWith('MOUSE_665_WINDOWS_WHEEL '));
  const receipt=JSON.parse(lines[0].slice('MOUSE_665_WINDOWS_WHEEL '.length));assert.equal(receipt.schema,1);assert.equal(receipt.source,'User32 SendInput mouse wheel');assert.equal(receipt.physical,false);assert.equal(receipt.phaseSource,'none');assert.equal(receipt.sent,1);assert.deepEqual(receipt.request,request);assert.deepEqual(receipt.cursor,point);
  assert.ok(Number.isSafeInteger(receipt.postedAt)&&Number.isSafeInteger(receipt.completedAt)&&receipt.completedAt>=receipt.postedAt);
  const {validateObservation}=require('./mouse-665-windows-window-capture.cjs');for(const phase of ['before','beforePost','after'])validateObservation(receipt.observations[phase],{pid:runtime.pid,hwnd:owner.hwnd,physicalBounds:box});
  return receipt;
 }
 async function openWheelCadence(win,x,y,dx){
  const request=wheelRequest(win,x,y,dx,0),spawn=options.spawn||require('node:child_process').spawn;
  const child=spawn(runtime.env.MOUSE_WINDOWS_TEST_PYTHON,[runtime.env.MOUSE_WINDOWS_TEST_DRIVER,'--input','wheel-cadence',JSON.stringify(request)],
   {env:runtime.env,windowsHide:true,stdio:['pipe','pipe','pipe'],timeout:25000});
  const lines=require('node:readline').createInterface({input:child.stdout,crlfDelay:Infinity})[Symbol.asyncIterator]();
  let error=null,errors='',index=0,busy=false,closed=false;
  const fail=cause=>{error??=cause;child.kill();};
  child.on('error',fail);child.stdin.on('error',fail);
  child.stderr.on('data',data=>{errors=(errors+data).slice(0,2048);});
  const exit=new Promise(resolve=>child.once('close',resolve));
  async function read(){
   const line=await lines.next();
   if(error)throw error;
   if(line.done||line.value.length>65536)throw Error('Windows65 wheel stream lost its bounded receipt: '+errors);
   return line.value;
  }
  try{assert.equal(await read(),'MOUSE_665_WINDOWS_READY');}
  catch(cause){child.kill();throw cause;}
  return{
   async post(){
    assert.ok(!busy&&!closed&&index<250);assert.deepEqual(wheelRequest(win,x,y,dx,0),request);busy=true;
    try{
     child.stdin.write('next '+index+'\n');
     const receipt=receiptFor(request,await read()+'\n'+await read());index++;return receipt;
    }catch(cause){child.kill();throw cause;}finally{busy=false;}
   },
   async close(){
    assert.ok(!busy&&!closed);closed=true;
    if(child.killed)return;
    try{
     child.stdin.end('done '+index+'\n');
     assert.equal(await read(),'MOUSE_665_WINDOWS_DONE '+index);assert.equal((await lines.next()).done,true);
     assert.equal(await exit,0);if(error)throw error;assert.equal(errors.trim(),'');
    }finally{if(child.exitCode===null)child.kill();}
   }
  };
 }
 return{...base,testWelcomeClick:(win,x,y)=>welcomeInput(win,x,y,'welcome-click'),
  testWelcomePoint:(win,x,y)=>welcomeInput(win,x,y,'welcome-point'),testKey:name=>base.testKey(CHORDS[name]||name),testWheel,openWheelCadence};
}
module.exports={createWindowsInput65,CHORDS};
