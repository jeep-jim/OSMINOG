'use strict';
// These portable refusal contracts do not produce native restore acceptance.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{createHash}=require('node:crypto');
const {sameLive,fileFacts,syncJSON,assertDialogObservation,validateDialogClick,createNativeDialogBridge,readReceiptAtExit,captureModalClient}=require('./mouse-665-windows-workspace-restore-smoke.cjs').helpers;
const sha=data=>createHash('sha256').update(data).digest('hex');
function facts(directory){return fs.readdirSync(directory).sort().map(relative=>{const file=path.join(directory,relative),stat=fs.statSync(file,{bigint:true}),bytes=fs.readFileSync(file);return{relative,size:bytes.length,sha256:sha(bytes),inode:String(stat.ino),mtimeNs:String(stat.mtimeNs)};});}
test('current login/Later/Cancel witness rejects changes to document identity, draft, cookie, room, process and storage',()=>{
 const original={pid:11,directory:'/owned/current',userData:'/owned/current',sessionStoragePath:'/owned/current/Partitions/mouse',pages:[{tabId:'one',webContentsId:7,timeOrigin:123,draft:'unsent',navigationEpoch:1}],cookies:[{valueHash:'a'.repeat(64)}],rooms:{active:'one'}};
 assert.doesNotThrow(()=>sameLive(original,structuredClone(original)));
 for(const change of [v=>v.pid++,v=>v.directory='/owned/old',v=>v.pages[0].webContentsId++,v=>v.pages[0].draft='',v=>v.pages[0].timeOrigin++,v=>v.cookies[0].valueHash='b'.repeat(64),v=>v.rooms.active='two']){const after=structuredClone(original);change(after);assert.throws(()=>sameLive(original,after));}
});
test('closed profile preservation independently rereads bytes, inode, timestamp and the entire file set',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-closed-proof-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.writeFileSync(path.join(root,'workspace.json'),'owned fixture');fs.writeFileSync(path.join(root,'vault'),'encrypted fixture bytes');const before=facts(root);
 assert.deepEqual(fileFacts(root,before),before);
 fs.writeFileSync(path.join(root,'extra'),'unexpected');assert.throws(()=>fileFacts(root,before));fs.unlinkSync(path.join(root,'extra'));
 const file=path.join(root,'workspace.json'),data=fs.readFileSync(file);fs.writeFileSync(file,'changed');assert.throws(()=>fileFacts(root,before));fs.writeFileSync(file,data);assert.throws(()=>fileFacts(root,before));
 const current=facts(root);fs.renameSync(file,file+'.old');fs.writeFileSync(file,data);fs.unlinkSync(file+'.old');assert.throws(()=>fileFacts(root,current));
});
test('closed profile read refuses a symlink even when it resolves to identical bytes',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-closed-link-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));fs.writeFileSync(path.join(root,'source'),'same');const before=facts(root);fs.symlinkSync('source',path.join(root,'other'));assert.throws(()=>fileFacts(root,before));
});

// OS calls and NativeImage are explicit boundaries below. No portable test
// result is written as a Windows native acceptance receipt.
const PROCESS_SOURCE='Win32 OpenProcess/QueryFullProcessImageNameW/GetProcessTimes/WaitForSingleObject/GetExitCodeProcess';
const executable='C:\\owned\\Mouse Browser.exe',creation='134449500000000000',pid=42,mainHwnd='9';
const identity={pid,mainHwnd,creation,executable};
function observation({modal=true}={}){
 const buttons=[{handle:'12',window:'11',pid,title:'Отмена',controlId:2,defaultButton:true,enabled:true,bounds:{x:60,y:90,width:40,height:20}},
  {handle:'13',window:'11',pid,title:'Восстановить и перезапустить',controlId:1,defaultButton:false,enabled:true,bounds:{x:110,y:90,width:60,height:20}}];
 return{schema:1,source:'User32 owned restore dialog',pid,mainHwnd,clientBounds:{x:20,y:16,width:200,height:140},
  dialog:modal?{hwnd:'11',ownerHwnd:mainHwnd,foreground:'11',bounds:{x:50,y:40,width:140,height:80},className:'#32770',buttons,defaultResult:(0x534b<<16)|2}:null,
  process:{source:PROCESS_SOURCE,pid,executable,imagePath:executable,creationTime100ns:creation,exitTime100ns:'0',waitResult:258,exitCode:259,terminated:false,observedAt:1000},
  zOrder:{limit:512,above:modal?1:0,allowedDialogOverlaps:modal?1:0,foreignOverlaps:0,reachedOwner:true},dpiAwareness:'PER_MONITOR_AWARE_V2',observedAt:1001};
}
function dispatch(expected=observation(),title='Отмена'){
 const chosen=expected.dialog.buttons.find(row=>row.title===title),point={x:chosen.bounds.x+Math.floor(chosen.bounds.width/2),y:chosen.bounds.y+Math.floor(chosen.bounds.height/2)};
 return{schema:1,source:'User32 SendInput native dialog',pid,mainHwnd,before:structuredClone(expected),beforePost:structuredClone(expected),chosen:structuredClone(chosen),point,cursor:{...point},hitWindow:chosen.handle,sent:2,posted:true,at:1002,observedAt:1003,process:structuredClone(expected.process)};
}
function temporary(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'mouse65-windows-dialog-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;}
const runtime={platform:'win32',arch:'x64',pid,execPath:executable,argv:['--mouse-665-owner-read'],env:{CI:'true',MOUSE_TEST_PROFILE:'C:\\owned\\profile',MOUSE_WINDOWS_TEST_PYTHON:'C:\\Python\\python.exe',MOUSE_WINDOWS_TEST_DRIVER:'C:\\owned\\tools\\mouse665-windows-retained.py'}};
const packet=value=>'MOUSE_665_WORKSPACE_DIALOG '+JSON.stringify(value)+'\nMOUSE_WINDOWS_INPUT_OK\n';

test('Windows native confirmation requires the actual default Cancel, exact foreground HWND and retained process creation',()=>{
 const value=observation();assert.doesNotThrow(()=>assertDialogObservation(value,{...identity,modal:true}));assert.doesNotThrow(()=>assertDialogObservation(observation({modal:false}),{...identity,modal:false}));
 for(const mutate of [v=>v.dialog.ownerHwnd='22',v=>v.dialog.foreground='22',v=>v.process.creationTime100ns='134449500000000001',v=>v.process.exitCode=0,v=>v.zOrder.foreignOverlaps=1,v=>v.dialog.buttons[0].defaultButton=false,v=>v.dialog.defaultResult=(0x534b<<16)|1,v=>v.dialog.buttons[1].pid++,v=>v.dialog.buttons[0].enabled=false]){
  const changed=structuredClone(value);mutate(changed);assert.throws(()=>assertDialogObservation(changed,{...identity,modal:true}));
 }
});

function taskDialog(){
 const value=observation(),[cancel,restore]=value.dialog.buttons;
 value.dialog.defaultResult=0x534b0001;
 Object.assign(cancel,{controlId:0,controlError:0,windowId:0,buttonStyle:0x50000001,dialogCode:0x2013});
 Object.assign(restore,{controlId:0,controlError:0,windowId:0,buttonStyle:0x50000000,dialogCode:0x2023});
 return value;
}
test('two zero-ID TaskDialog buttons require both observed roles, independent HWNDs and explicit owned input',()=>{
 const expected=taskDialog();expected.dialog.buttons.reverse();
 for(const chosen of expected.dialog.buttons){
  const row=dispatch(expected,chosen.title);
  assert.doesNotThrow(()=>validateDialogClick(row,expected,chosen,identity));
  for(const mutate of [v=>v.beforePost.dialog.buttons[0].buttonStyle^=0x10000,v=>v.before.dialog.buttons[0].dialogCode^=1,
   v=>v.hitWindow=expected.dialog.buttons.find(button=>button!==chosen).handle,v=>v.sent=1]){
   const changed=structuredClone(row);mutate(changed);assert.throws(()=>validateDialogClick(changed,expected,chosen,identity));
  }
 }
 for(const mutate of [d=>d.defaultResult=0x534b0000,d=>d.defaultResult=0x534b0002,d=>d.buttons[1].handle=d.buttons[0].handle,
  d=>d.buttons[0].title=d.buttons[1].title,d=>d.buttons[1].title='unrecognized',d=>d.buttons[1].window='91',
  d=>d.buttons.push({...d.buttons[1],title:'other',handle:'14'}),d=>d.buttons[0].defaultButton=false,d=>d.buttons[1].defaultButton=true]){
  const changed=taskDialog();mutate(changed.dialog);assert.throws(()=>assertDialogObservation(changed,identity));
 }
 for(const index of [0,1]){
  for(const mutate of [b=>b.pid++,b=>b.enabled=false,b=>b.controlId=1,b=>b.controlId=false,b=>b.controlId=-1,
   b=>b.controlError=5,b=>b.controlError=false,b=>b.windowId=1,b=>b.windowId=false,b=>b.buttonStyle^=1,
   b=>b.buttonStyle^=0x10000000,b=>b.buttonStyle^=0x40000000,b=>b.buttonStyle|=0x08000000,
   b=>b.buttonStyle+=0x100000000,b=>b.buttonStyle-=0x100000000,b=>b.buttonStyle+=0.5,
   b=>b.dialogCode^=0x30,b=>b.dialogCode|=0x30,b=>b.dialogCode^=0x2000,b=>b.dialogCode+=0x10000,
   b=>b.dialogCode-=0x10000,b=>b.dialogCode+=0.5,...['controlId','controlError','windowId','dialogCode','buttonStyle'].map(key=>b=>delete b[key])]){
   const changed=taskDialog();mutate(changed.dialog.buttons[index]);assert.throws(()=>assertDialogObservation(changed,identity));
  }
 }
 for(const key of ['controlId','handle']){
  const duplicate=observation();duplicate.dialog.buttons[1][key]=duplicate.dialog.buttons[0][key];
  assert.throws(()=>assertDialogObservation(duplicate,identity));
 }
});

test('a rejected observation reports only bounded numeric controls and title roles, then preserves the original refusal',async t=>{
 const value=taskDialog(),lines=[];
 const bridge=createNativeDialogBridge({output:temporary(t),...identity,creation:()=>creation,runtime,
  execFile:(_file,args,_options,done)=>{assert.equal(args[1],'--observe');done(null,packet(value),'');}});
 const previous=console.log;
 try{
  console.log=(...args)=>lines.push(args);await bridge.observe();assert.equal(lines.length,0);
  value.dialog.buttons.push({title:'private sample',handle:'14',window:'11',pid,enabled:true,defaultButton:false,
   controlId:'private sample',bounds:{x:0,y:0,width:1,height:1},buttonStyle:'private sample'});
  await assert.rejects(bridge.observe(),{code:'ERR_ASSERTION'});
  assert.deepEqual(lines,[['MOUSE_665_WORKSPACE_DIALOG_REFUSAL '+JSON.stringify({defaultResult:0x534b0001,buttons:[
   {controlId:0,title:'cancel',defaultButton:true,enabled:true,buttonStyle:0x50000001,dialogCode:0x2013},
   {controlId:0,title:'restore',defaultButton:false,enabled:true,buttonStyle:0x50000000,dialogCode:0x2023},
   {controlId:null,title:'other',defaultButton:false,enabled:true,buttonStyle:null}
  ]})]]);
  console.log=()=>{throw Error('diagnostic sink failed');};
  await assert.rejects(bridge.observe(),{code:'ERR_ASSERTION'});
 }finally{console.log=previous;}
});

test('explicit native input checks its exact chosen control, covered point, queued pair and before-post observation',()=>{
 const expected=observation(),row=dispatch(expected),chosen=expected.dialog.buttons[0];assert.doesNotThrow(()=>validateDialogClick(row,expected,chosen,identity));
 for(const mutate of [v=>v.sent=1,v=>v.sent=true,v=>v.posted=false,v=>v.hitWindow='14',v=>v.point.x++,v=>v.cursor.y++,v=>v.chosen=expected.dialog.buttons[1],v=>v.beforePost.dialog.hwnd='14',v=>v.beforePost.process.creationTime100ns='134449500000000001',v=>v.at=1000,v=>v.source='CGEvent']){
  const changed=structuredClone(row);mutate(changed);assert.throws(()=>validateDialogClick(changed,expected,chosen,identity));
 }
});

test('dialog observation is async so the owning main thread can answer native default-control messages',async t=>{
 const output=temporary(t),calls=[];let eventLoopRan=false;
 const bridge=createNativeDialogBridge({output,...identity,creation:()=>creation,runtime,execFile:(file,args,options,callback)=>{calls.push({file,args,options});setImmediate(()=>{eventLoopRan=true;callback(null,packet(observation()),'');});return{};}});
 const result=await bridge.observe();assert.equal(eventLoopRan,true);assert.equal(result.dialog.hwnd,'11');assert.equal(calls.length,1);
 assert.equal(calls[0].file,runtime.env.MOUSE_WINDOWS_TEST_PYTHON);assert.equal(calls[0].args[0],'C:\\owned\\tools\\mouse665-windows-workspace-dialog.py');assert.equal(calls[0].args[1],'--observe');
 assert.deepEqual(JSON.parse(calls[0].args[2]),{schema:1,pid,mainHwnd});assert.ok(calls[0].options.timeout<=5000);
});

test('a late stdout callback can use only the original completed input file during the actual exit seal',async t=>{
 const output=temporary(t),expected=observation(),row=dispatch(expected,'Восстановить и перезапустить'),chosen=row.chosen;let callback,calls=0;
 const bridge=createNativeDialogBridge({output,...identity,creation:()=>creation,runtime,execFile:(_file,args,_options,done)=>{calls++;callback=done;assert.equal(args[1],'--click');return{};}});
 const pending=bridge.click(expected,chosen),file=path.join(output,'workspace65-native-restore-input.json');fs.writeFileSync(file,JSON.stringify(row));
 const sealed=bridge.readAtExit(expected,chosen);assert.equal(sealed.nativeReceipt.sha256,sha(fs.readFileSync(file)));assert.equal(sealed.sent,2);assert.equal(calls,1);
 callback(null,packet(row),'');assert.deepEqual(await pending,sealed);
});

test('missing or incomplete native input has one one-second read budget and never becomes a fabricated click',t=>{
 const output=temporary(t),file=path.join(output,'workspace65-native-restore-input.json'),expected=observation(),row=dispatch(expected,'Восстановить и перезапустить');let clock=0,reads=0;
 const options={now:()=>clock,wait:ms=>{clock+=ms;},io:{...fs,readFileSync(...args){reads++;return fs.readFileSync(...args);}}};
 assert.throws(()=>readReceiptAtExit(file,()=>{throw Error('no receipt');},options),/not available/);assert.equal(clock,1000);assert.equal(reads,0);
 fs.writeFileSync(file,'{');clock=0;reads=0;assert.throws(()=>readReceiptAtExit(file,()=>{throw Error('partial');},options),/not available/);assert.equal(clock,1000);assert.ok(reads<=101);
 clock=0;const published=readReceiptAtExit(file,value=>validateDialogClick(value,expected,row.chosen,identity),{...options,wait:ms=>{clock+=ms;if(clock===20)fs.writeFileSync(file,JSON.stringify(row));}});assert.equal(clock,20);assert.equal(published.sent,2);
 const wrong={...row,sent:1};fs.writeFileSync(file,JSON.stringify(wrong));clock=0;assert.throws(()=>readReceiptAtExit(file,value=>validateDialogClick(value,expected,row.chosen,identity),options));assert.equal(clock,0);
});

test('a success stdout packet cannot replace or differ from the original native input bytes',async t=>{
 const output=temporary(t),expected=observation(),row=dispatch(expected),file=path.join(output,'workspace65-native-cancel-input.json');fs.writeFileSync(file,JSON.stringify({...row,sent:1}));
 const bridge=createNativeDialogBridge({output,...identity,creation:()=>creation,runtime,execFile:(_file,_args,_options,callback)=>{setImmediate(()=>callback(null,packet(row),''));return{};}});
 await assert.rejects(bridge.click(expected,row.chosen));
});

test('atomic reservation replacement between lstat and open is reread by stable descriptor within the same exit budget',t=>{
 const output=temporary(t),file=path.join(output,'workspace65-native-restore-input.json'),temporaryFile=file+'.pending',expected=observation(),row=dispatch(expected,'Восстановить и перезапустить');
 fs.writeFileSync(file,'');fs.writeFileSync(temporaryFile,JSON.stringify(row));const old=fs.statSync(file,{bigint:true});let replaced=false,clock=0,opens=0,closed=0;
 const io={...fs,openSync(name,...args){opens++;if(!replaced){replaced=true;fs.renameSync(temporaryFile,file);}return fs.openSync(name,...args);},closeSync(fd){closed++;return fs.closeSync(fd);}};
 const receipt=readReceiptAtExit(file,value=>validateDialogClick(value,expected,row.chosen,identity),{io,now:()=>clock,wait:ms=>{clock+=ms;}});
 assert.notEqual(fs.statSync(file,{bigint:true}).ino,old.ino);assert.equal(receipt.sent,2);assert.equal(opens,2);assert.equal(closed,2);assert.equal(clock,10);assert.equal(receipt.nativeReceipt.sha256,sha(fs.readFileSync(file)));
});

test('a complete native receipt read after the fixed exit-read deadline is rejected',t=>{
 const output=temporary(t),file=path.join(output,'workspace65-native-restore-input.json'),expected=observation(),row=dispatch(expected,'Восстановить и перезапустить');fs.writeFileSync(file,JSON.stringify(row));let clock=0;
 const io={...fs,readFileSync(...args){const bytes=fs.readFileSync(...args);clock=1001;return bytes;}};
 assert.throws(()=>readReceiptAtExit(file,value=>validateDialogClick(value,expected,row.chosen,identity),{io,now:()=>clock,wait:()=>{}}),/unchanged exit budget/);
});

test('Windows exit JSON flushes the file and atomically publishes it without trying to open a directory',t=>{
 const output=temporary(t),filename=path.join(output,'exit.json'),opened=[];const io={...fs,openSync(file,...rest){opened.push(file);assert.notEqual(file,output);return fs.openSync(file,...rest);}};
 syncJSON(filename,{code:0,completed:true},{io,platform:'win32'});assert.deepEqual(JSON.parse(fs.readFileSync(filename)),{code:0,completed:true});assert.equal(opened.length,1);
});

function imageHeader(width,height){const value=Buffer.alloc(24);Buffer.from('89504e470d0a1a0a','hex').copy(value);value.write('IHDR',12,'ascii');value.writeUInt32BE(width,16);value.writeUInt32BE(height,20);return value;}
function captureFixture({mutateAfter,mutateBefore,alpha=255}={}){
 let clock=0,observations=0,acquisitions=0;const expected=observation(),display={id:1,bounds:{x:0,y:0,width:120,height:90},scaleFactor:2},content={x:10,y:8,width:100,height:70},nativeHandle=Buffer.alloc(8);nativeHandle.writeBigUInt64LE(9n);
 const win={isDestroyed:()=>false,webContents:{isDestroyed:()=>false},isVisible:()=>true,isMinimized:()=>false,getNativeWindowHandle:()=>nativeHandle,getContentBounds:()=>({...content})};
 const screen={getDisplayMatching:()=>display,dipToScreenRect:(_win,r)=>Object.fromEntries(Object.entries(r).map(([key,value])=>[key,value*2]))};
 const full=imageHeader(240,180),cropped=imageHeader(200,140),data=Buffer.alloc(200*140*4,0);for(let i=3;i<data.length;i+=4)data[i]=alpha;
 const nativeImage={createFromBuffer(bytes){assert.deepEqual(bytes,full);return{isEmpty:()=>false,getScaleFactors:()=>[1],getSize:()=>({width:240,height:180}),crop(rect){assert.deepEqual(rect,{x:20,y:16,width:200,height:140});return{isEmpty:()=>false,getScaleFactors:()=>[1],getSize:()=>({width:200,height:140}),toPNG:()=>cropped,toBitmap:()=>data};}};}};
 const observe=async()=>{observations++;const row=structuredClone(expected);if(observations===1)mutateBefore?.(row);else mutateAfter?.(row);return row;};
 const globalCapture={platform:'win32',permission:()=> 'not-required',acquire:async()=>{acquisitions++;return{kind:'screen',backend:'desktopCapturer',width:120,height:90,base:'data:image/png;base64,'+full.toString('base64')};}};
 return{win,globalCapture,args:{observe,expected,creation,runtime,screen,nativeImage,now:()=>clock},stats:()=>({observations,acquisitions}),elapse:ms=>{clock+=ms;}};
}

test('owned modal capture retains full screen pixels and both actual dialog/root observations with exact DPI crop',async()=>{
 const fixture=captureFixture(),value=await captureModalClient(fixture.win,fixture.globalCapture,fixture.args);
 assert.equal(value.source,'Windows desktopCapturer owned modal screen crop');assert.equal(value.window.sourceSha256,sha(value.displayPng));assert.equal(value.window.hwnd,'9');
 assert.equal(value.window.before.dialog.hwnd,'11');assert.equal(value.window.after.dialog.hwnd,'11');assert.equal(value.window.scaleX,2);assert.equal(value.window.scaleY,2);assert.deepEqual(fixture.stats(),{observations:2,acquisitions:1});
});

test('foreign, missing, moved, covered or transparent modal captures fail without weakening the ordinary root capture guard',async()=>{
 for(const options of [{mutateBefore:row=>{row.zOrder.foreignOverlaps=1;}},{mutateAfter:row=>{row.dialog=null;}},{mutateAfter:row=>{row.dialog.bounds.x++;}},{mutateAfter:row=>{row.process.creationTime100ns='134449500000000001';}},{alpha:254}]){
  const fixture=captureFixture(options);await assert.rejects(captureModalClient(fixture.win,fixture.globalCapture,fixture.args));assert.ok(fixture.stats().acquisitions<=1);
 }
});

test('modal capture shares the existing 3500ms deadline and never retries an expired screen acquisition',async()=>{
 const fixture=captureFixture(),original=fixture.globalCapture.acquire;fixture.globalCapture.acquire=async()=>{const value=await original();fixture.elapse(3501);return value;};
 await assert.rejects(captureModalClient(fixture.win,fixture.globalCapture,fixture.args),/deadline/);assert.equal(fixture.stats().acquisitions,1);
});

test('restored pointer leaves the pane action through one move into the actual visible chat, keeping the original client',async()=>{
 const {parkOnChat}=require('./mouse-665-windows-workspace-restore-smoke.cjs').helpers;
 const calls=[],cursor={x:708,y:447},bounds={x:0,y:0,width:1440,height:860},area={x:4,y:69,width:704,height:342};
 const win={getContentBounds:()=>bounds,isFocused:()=>true,webContents:{getZoomFactor:()=>1}};
 const native={testPointer:(x,y)=>{calls.push({x,y});Object.assign(cursor,{x,y});return{warpResult:0,postAccess:true};}};
 const screen={getCursorScreenPoint:()=>({...cursor})},js=async()=>({titled:true,remove:true});
 const view={getBounds:()=>area,getVisible:()=>true,webContents:{executeJavaScript:async()=>true}};
 const run=()=>parkOnChat({win,native,js,screen,views:[{...view,getVisible:()=>false},view]});
 const proof=await run();assert.deepEqual(proof.before,{x:708,y:447});assert.deepEqual(proof.actual,{x:356,y:240});
 assert.deepEqual(calls,[proof.target]);assert.deepEqual(proof.bounds,bounds);
 view.webContents.executeJavaScript=async()=>false;await assert.rejects(run());view.getVisible=()=>false;
 await assert.rejects(run());assert.equal(calls.length,1);
});

function restoredFixture(sequence,ms=100){
 const {captureRestoredClient}=require('./mouse-665-windows-workspace-restore-smoke.cjs').helpers;
 const f=captureFixture(),proof={},timeline=[],timeouts=[],{EventEmitter}=require('node:events');
 const win=Object.assign(new EventEmitter(),f.win,{isFocused:()=>true,webContents:Object.assign(new EventEmitter(),f.win.webContents)});
 function execFile(file,args,options,done){
  assert.equal(args[1],'--input');assert.equal(args[2],'window-observe');assert.equal(options.env.MOUSE_664_WINDOWS_CAPTURE,'1');
  const clientBounds={x:20,y:16,width:200,height:140};assert.deepEqual(JSON.parse(args[3]),{schema:1,pid,hwnd:mainHwnd,clientBounds});
  const step=sequence.shift();assert.ok(step);timeline.push(step);timeouts.push(options.timeout);f.elapse(ms);
  if(step==='overlap'||step==='error')return done({code:1},'',step==='overlap'?'MOUSE_665_COVER tooltip 1\r\nRuntimeError: Visible window above Mouse overlaps the owned capture client\r\n':'unrelated error');
  const value={schema:1,source:'User32 client geometry and bounded Z-order',dpiAwareness:'PER_MONITOR_AWARE_V2',ownershipChecks:2,elapsedMs:42,
   state:{hwnd:mainHwnd,pid,foreground:mainHwnd,visible:true,minimized:false,cloaked:false,cloakedHresult:0,clientBounds},
   zOrder:{limit:512,above:0,visibleAbove:0,cloakedAbove:0,overlapping:step==='invalid'?1:0,reachedOwner:true}};
  done(null,'MOUSE_664_WINDOWS_WINDOW_OBSERVATION '+JSON.stringify(value)+'\nMOUSE_WINDOWS_INPUT_OK\n','');
 }
 const acquire=f.globalCapture.acquire;f.globalCapture.acquire=async()=>{timeline.push('screen');return acquire();};
 const run=()=>captureRestoredClient(win,f.globalCapture,{...f.args,mainHwnd,proof,secretFree:async()=>{timeline.push('secrets');f.elapse(10);},execFile});
 return {run,proof,timeline,timeouts,stats:f.stats};
}
test('restored A waits for a clear native client before its one secret-free capture with both ordinary observations',async()=>{
 const f=restoredFixture(['overlap','clear','before','after']),shot=await f.run();
 assert.deepEqual(f.timeline,['overlap','clear','secrets','before','screen','after']);
 assert.deepEqual(f.timeouts,[3500,3400,3290,3190]);assert.equal(f.proof.overlaps,1);assert.deepEqual(f.proof.cover,{kind:'tooltip',sameProcess:true});assert.equal(f.stats().acquisitions,1);
 assert.equal(shot.window.before.zOrder.overlapping,0);assert.equal(shot.window.after.zOrder.overlapping,0);
});
test('restored A never accepts persistent overlap, malformed readiness, another error or an obscured frame',async()=>{
 for(const [sequence,ms,pattern,frames] of [
  [['overlap','overlap'],1750,/deadline/,0],[['error'],100,/unrelated error/,0],[['invalid'],100,/strictly equal/,0],
  [['clear','overlap'],100,/overlaps the owned capture client/,0],[['clear','before','overlap'],100,/overlaps the owned capture client/,1]
 ]){
  const f=restoredFixture(sequence,ms);await assert.rejects(f.run(),pattern);assert.equal(f.stats().acquisitions,frames);assert.equal(sequence.length,0);
 }
});
