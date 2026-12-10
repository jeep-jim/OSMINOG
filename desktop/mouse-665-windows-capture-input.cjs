'use strict';
// Installed CI driver only. Each phase is acknowledged after Mouse's real
// event loop processes it; never post an entire chord through spawnSync.
const path=require('node:path'),{createHash}=require('node:crypto');
const ORDERS={
 'fullscreen-escape':[['ESC',true],['ESC',false]],
 'system-menu-escape':[['ESC',true],['ESC',false]],
 'alt-space':[['ALT',true],['SPACE',true],['SPACE',false],['ALT',false]],
 'ctrl-alt-s':[['CTRL',true],['ALT',true],['S',true],['S',false],['ALT',false],['CTRL',false]],
 'alt-ctrl-s':[['ALT',true],['CTRL',true],['S',true],['S',false],['CTRL',false],['ALT',false]],
 'alt-repeat-ctrl-s':[['ALT',true],['ALT',true],['CTRL',true],['S',true],['S',false],['CTRL',false],['ALT',false]],
 'alt-only':[['ALT',true],['ALT',false]],
 'ctrl-alt-no-s':[['CTRL',true],['ALT',true],['ALT',false],['CTRL',false]]
};
async function runKeySequence({window,native,order,onPhase,runtime=process,spawn=require('node:child_process').spawn,wallNow=Date.now}){
 const notebook=runtime.argv?.includes('--mouse-662-notebook-smoke')===true,write=runtime.argv?.includes('--mouse-665-owner-write')===true;
 const fullscreen=runtime.argv?.includes('--mouse-665-fullscreen-smoke')===true,escape=order==='fullscreen-escape';
 const menuEscape=order==='system-menu-escape';
 if(menuEscape&&(!write||fullscreen||notebook))throw Error('System menu Escape requires the isolated owner scope');
 if((fullscreen&&(!escape||write))||(escape&&notebook))throw Error('Fullscreen Escape requires the isolated owner scope');
 const owner=write||fullscreen;
 const context=owner?'owner':'notebook',configuration=runtime.env[owner?'MOUSE_665_OWNER_CONFIG':'MOUSE_662_NOTEBOOK_CONFIG'];
 if(runtime.platform!=='win32'||runtime.env.CI!=='true'||owner===notebook||!path.win32.isAbsolute(runtime.env.MOUSE_TEST_PROFILE||'')||!path.win32.isAbsolute(configuration||'')||!Object.hasOwn(ORDERS,order)||typeof onPhase!=='function')throw Error('Owned Windows65 capture sequence required');
 const python=runtime.env.MOUSE_WINDOWS_TEST_PYTHON,driver=runtime.env.MOUSE_WINDOWS_TEST_DRIVER;
 if(!path.win32.isAbsolute(python||'')||!path.win32.isAbsolute(driver||''))throw Error('Windows native capture driver paths are missing');
 const bytes=window.getNativeWindowHandle(),state=native.capturePriorityState();
 if(!Buffer.isBuffer(bytes)||bytes.length!==8||bytes.readBigUInt64LE()===0n||!state.installed||!state.owned||state.pid!==runtime.pid||!Number.isSafeInteger(state.threadId)||state.threadId<1||state.currentThreadId!==state.threadId||!Number.isSafeInteger(state.windowNumber)||BigInt(state.windowNumber)!==bytes.readBigUInt64LE())throw Error('Exact installed Mouse UI-thread/HWND is required');
 if(menuEscape&&(state.systemMenuLive!==true||state.menuCount!==1||state.nativeMenuOwner!==state.windowNumber||state.pending!==false))throw Error('System menu Escape requires the current owned menu after a completed request');
 if(['controlDown','altDown','sDown',...(order==='alt-space'||menuEscape?['spaceDown']:[]),...(escape||menuEscape?['escapeDown']:[])].some(key=>state[key]!==false))throw Error('Capture input refuses already held shortcut keys');
 const request={schema:1,pid:runtime.pid,hwnd:String(bytes.readBigUInt64LE()),threadId:state.threadId,order};
 const script=path.win32.join(path.win32.dirname(driver),'mouse665-windows-capture-input.py');
 const child=spawn(python,[script,'--sequence',JSON.stringify(request)],{env:{...runtime.env,MOUSE_665_CAPTURE_INPUT_CONTEXT:context},windowsHide:true,stdio:['pipe','pipe','pipe']});
 return new Promise((resolve,reject)=>{
  let ready=null,done=null,pending='',errors='',failure=null,chain=Promise.resolve(),size=0;const chunks=[];
  const phases=[];let expected=0;
  const receipt=()=>{const bytes=Buffer.concat(chunks);return{source:'User32 SendInput acknowledged phases',request,ready,phases,done,driverOutput:{encoding:'utf8',text:bytes.toString('utf8'),size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')}};};
  const abort=error=>{if(!failure){failure=error;try{child.stdin.end('abort\n');}catch{}}};
  const timer=setTimeout(()=>abort(Error('Actual Windows key-phase acknowledgement exceeded its deadline')),60000);
  const parse=async line=>{
   if(!line.startsWith('MOUSE_665_CAPTURE_INPUT '))throw Error('Unexpected native capture driver output');
   const value=JSON.parse(line.slice('MOUSE_665_CAPTURE_INPUT '.length));
   if(value.type==='ready'){
    if(ready||JSON.stringify(value.request)!==JSON.stringify(request))throw Error('Native capture input owner differs');
    ready=value;child.stdin.write('next 0\n');return;
   }
   if(value.type==='phase'){
    const plan=ORDERS[order][expected];
    if(!ready||done||!plan||value.index!==expected||value.key!==plan[0]||value.down!==plan[1]||value.sent!==1)throw Error('Native capture key phases differ');
    const observed=await onPhase(value);phases.push({native:value,observed,checkedAt:wallNow()});expected++;
    child.stdin.write((expected<ORDERS[order].length?'next ':'done ')+expected+'\n');return;
   }
   if(value.type==='done'){if(done)throw Error('Duplicate native capture completion');done=value;return;}
   throw Error('Unknown native capture key-phase receipt');
  };
  child.stdout.on('data',chunk=>{
   size+=chunk.length;if(size>131072){abort(Error('Native capture input output exceeded its bound'));return;}chunks.push(Buffer.from(chunk));
   pending+=chunk.toString('utf8');let at;
   while((at=pending.indexOf('\n'))>=0){const line=pending.slice(0,at).replace(/\r$/,'');pending=pending.slice(at+1);chain=chain.then(()=>{if(!failure)return parse(line);}).catch(abort);}
  });
  child.stderr.on('data',chunk=>{if(errors.length<8192)errors+=chunk.toString('utf8').slice(0,8192-errors.length);});
  child.stdin.on('error',abort);
  child.on('error',abort);
  child.on('close',code=>{void chain.then(()=>{
   clearTimeout(timer);
   if(failure){failure.receipt=receipt();reject(failure);return;}
   if(code!==0||pending.trim()||errors.trim()||!ready||!done||done.passed!==true||done.phaseCount!==ORDERS[order].length||done.cleanup?.length!==0||phases.length!==ORDERS[order].length){const error=Error('Actual native capture input did not complete: '+errors);error.receipt=receipt();reject(error);return;}
   resolve(receipt());
  }).catch(reject);});
 });
}
// Chromium can consume the fullscreen Escape press before before-input-event.
// Require a real down state in Mouse's UI queue and the owning HTML leave
// before authorizing release. The release must reach that same WebContents.
async function runFullscreenEscape({window,native,tabId,webContents,events,until,runtime=process,spawn}){
 const webContentsId=webContents.id,initial=window.mouseHtmlFullscreen.state(),start=events.length;
 if(!window.isFocused()||!webContents.isFocused()||initial?.tabId!==tabId||initial.webContentsId!==webContentsId)throw Error('Focused HTML fullscreen owner required');
 const wallNow=()=>native.capturePriorityClock();
 return runKeySequence({window,native,runtime,spawn,order:'fullscreen-escape',wallNow,onPhase:async phase=>{
  let state,event;
  await until(()=>{
   state=native.capturePriorityState();
   if(state.escapeDown!==phase.down||window.mouseHtmlFullscreen.active)return false;
   event=events.slice(start).find(e=>e.tabId===tabId&&e.webContentsId===webContentsId&&(phase.down
    ?e.event==='leave-html-full-screen':e.event==='before-input-event'&&e.type==='keyUp'&&e.key==='Escape'));
   return !!event;
  },'owned fullscreen Escape '+(phase.down?'press and HTML leave':'release'),5000);
  const checked=wallNow();
  if(!state.installed||!state.owned||state.menuCount!==0||!window.isFocused()||!webContents.isFocused()||
    !Number.isSafeInteger(event.wallAt)||event.wallAt+1<phase.postedAt||event.wallAt>checked)throw Error('Fullscreen Escape ownership or timing changed');
  return{native:state,event,focused:true,tabId,webContentsId};
 }});
}
module.exports={runKeySequence,runFullscreenEscape,ORDERS};
