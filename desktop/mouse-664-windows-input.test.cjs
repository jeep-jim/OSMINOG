'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createWindowsInput64}=require('./mouse-664-windows-input.cjs');
function fixture(){const calls=[],runtime={platform:'win32',pid:77,argv:['Mouse Browser.exe','--mouse-662-notebook-smoke'],env:{CI:'true',MOUSE_TEST_PROFILE:'C:\\runner\\owned',MOUSE_WINDOWS_TEST_PYTHON:'C:\\Python\\python.exe',MOUSE_WINDOWS_TEST_DRIVER:'C:\\source\\tools\\mouse664-windows-retained.py',MOUSE_664_NATIVE_TYPING:'1'}};
 const options={runtime,screen:{dipToScreenPoint:p=>({x:p.x*2,y:p.y*2})},spawnSync:(file,args,opts)=>{calls.push({file,args,opts});return{status:0,stdout:'MOUSE_WINDOWS_INPUT_OK\r\n'};}};return{calls,runtime,options};}
test('Windows64 field edit aliases use actual Control chords and one DIP conversion',()=>{const f=fixture(),input=createWindowsInput64(f.options);for(const key of ['SELECT_ALL','PASTE','COPY','SAVE','FIND'])assert.equal(input.testKey(key),true);input.testClick(12,15);assert.deepEqual(f.calls.map(row=>row.args.slice(1)),[['--input','key','CTRL+A'],['--input','key','CTRL+V'],['--input','key','CTRL+C'],['--input','key','CTRL+S'],['--input','key','CTRL+F'],['--input','click','24','30']]);});
test('one-character fixture refuses scope expansion and incomplete driver delivery',()=>{const f=fixture(),input=createWindowsInput64(f.options);assert.equal(input.testCharacter('g'),true);assert.equal(input.testCharacter(' '),true);for(const value of ['','abc','Г','\n'])assert.throws(()=>input.testCharacter(value));f.runtime.argv=[];assert.throws(()=>input.testCharacter('g'));f.runtime.argv=['--mouse-662-notebook-smoke'];f.runtime.env.MOUSE_664_NATIVE_TYPING='0';assert.throws(()=>input.testCharacter('g'));f.runtime.env.MOUSE_664_NATIVE_TYPING='1';assert.throws(()=>createWindowsInput64({...f.options,spawnSync:()=>({status:1,stdout:'MOUSE_WINDOWS_INPUT_OK'})}).testCharacter('g'));});
test('ordinary runtime and unowned paths cannot invoke Windows64 fixture input',()=>{for(const change of [r=>r.platform='darwin',r=>r.env.CI='false',r=>r.env.MOUSE_TEST_PROFILE='relative',r=>r.env.MOUSE_WINDOWS_TEST_DRIVER='relative']){const f=fixture();change(f.runtime);assert.throws(()=>createWindowsInput64(f.options));}});

// The native key below is copied from Source31 a99d59858094bed392537ff090c7672cde224f90,
// mouse64-native/retained/mouse-windows-smoke-write.json (40,036 bytes,
// SHA256 bc708ce45f6cd311ce8d828d698cfb8835331c2eb354c4f8348adab3a1ee14e1).
// It is an actual address-input receipt, not missing Notebook failure evidence.
const SOURCE31_ADDRESS_CTRL_A={webContentsId:2,currentShell:true,type:'keyDown',key:'a',code:'',control:true,alt:false,meta:false,shift:false,isAutoRepeat:false,at:1796693983364};
const SOURCE31_NOTEBOOK_KEY="  const key=async(name,selector)=>{\n   assert.equal(win.isFocused(),true);assert.equal(win.webContents.isFocused(),true);await js('__mouse633Input.begin('+JSON.stringify(selector)+')');\n   // The shell deliberately consumes Ctrl+A in before-input-event. Windows can\n   // likewise deliver Paste through its menu role without a DOM keydown.\n   // Observe their real effect and native receipt instead of demanding an\n   // event the product intentionally prevents from reaching the document.\n   const nativeEvents=[],observe=(_event,input)=>{if(nativeEvents.length<12)nativeEvents.push({type:input.type,key:input.key,code:input.code,meta:input.meta===true,control:input.control===true,alt:input.alt===true,shift:input.shift===true});};\n   win.webContents.on('before-input-event',observe);\n   try{\n    const posted=native.testKey(name);assert.equal(posted,true);\n    const observed=await until(async()=>{\n     const events=await js('__mouse633Input.read()');\n     if(name==='SELECT_ALL'){\n      const selection=await js(`(()=>{const input=document.querySelector(${JSON.stringify(selector)});return{focused:document.activeElement===input,start:input.selectionStart,end:input.selectionEnd,length:input.value.length}})()`);\n      return nativeEvents.some(event=>event.type==='keyDown'&&event.code==='KeyA'&&event.control&&!event.meta&&!event.alt&&!event.shift)&&selection.focused&&selection.start===0&&selection.end===selection.length?{events,selection}:null;\n     }\n     return events.some(event=>event.type===(name==='PASTE'?'input':'keydown')&&event.trusted&&event.matches)?{events}:null;\n    },'native key '+name+' reaches '+selector);\n    const value={name,selector,source:'User32',posted,pid:process.pid,nativeEvents,...observed};report.keys.push(value);return value;\n   }finally{win.webContents.removeListener('before-input-event',observe);}\n  };\n";

const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{EventEmitter}=require('node:events');
function installedNotebookKeySource(){
 const source=fs.readFileSync(path.join(__dirname,'mouse-664-windows-notebook-smoke.cjs'),'utf8'),start=source.indexOf('  const key=async(name,selector)=>{'),end=source.indexOf('  const paste=',start);
 assert.ok(start>=0&&end>start,'installed key-function boundaries remain explicit');return source.slice(start,end);
}
function notebookKeyFixture(options={}){
 // Actual shell and installed observer bodies run here. The Electron event
 // transport and DOM selection acknowledgment are modeled, not native evidence.
 const selector=options.selector??'#mouse-notebook .notebook-title',value=options.value??'http://localhost:56630/second';
 const target={id:'',tagName:'INPUT',value,selectionStart:value.length,selectionEnd:value.length,contains(node){return node===this;}};
 const listeners=new Map(),document={activeElement:target,querySelector:s=>s===selector?target:null,
  addEventListener(type,fn){const set=listeners.get(type)||new Set();set.add(fn);listeners.set(type,set);},
  removeEventListener(type,fn){listeners.get(type)?.delete(fn);}};
 const realm=vm.createContext({document,Date}),inputProbe=require('./mouse-633-smoke-helpers.cjs').installInputProbe;
 vm.runInContext('('+inputProbe.toString()+')()',realm);
 const report={keys:[]},state={posts:0,polls:0,selectionCommands:0,pending:false,jsCalls:[],untilCalls:[],prevented:[]};
 const wc=new EventEmitter();wc.isFocused=()=>options.shellFocused!==false;
 wc.selectAll=()=>{state.selectionCommands++;state.pending=true;};
 const win={webContents:wc,isFocused:()=>options.windowFocused!==false};
 const shell=fs.readFileSync(path.join(__dirname,'mouse-shell.cjs'),'utf8').split('\n'),isA=shell.filter(line=>line.includes('const isA=input=>')),handler=shell.filter(line=>line.includes("win.webContents.on('before-input-event'")&&line.includes('win.webContents.selectAll()'));
 assert.equal(isA.length,1);assert.equal(handler.length,1);
 new Function('win','reuseChrome','process',isA[0]+'\n'+handler[0])(win,false,{platform:'win32'});
 const dispatchDOM=event=>{for(const fn of listeners.get(event.type)||[])fn(event);};
 const deliver=event=>{
  const before={defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};
  wc.emit('before-input-event',before,event);state.prevented.push({key:event.key,prevented:before.defaultPrevented});
  if(!before.defaultPrevented&&event.type==='keyDown')dispatchDOM({type:'keydown',isTrusted:true,target,key:event.key});
 };
 const f=fixture(),native=createWindowsInput64({...f.options,spawnSync:(file,args,opts)=>{
  f.calls.push({file,args,opts});state.posts++;assert.equal(file,f.runtime.env.MOUSE_WINDOWS_TEST_PYTHON);
  assert.deepEqual(args.slice(1),['--input','key','CTRL+A']);
  if(options.nativeError)throw options.nativeError;
  for(let i=0;i<(options.extraNative||0);i++)deliver({type:'keyDown',key:options.padding||'Noise',code:options.padding||'',control:false,meta:false,alt:false,shift:false});
  deliver({type:'keyDown',key:'Control',code:'',control:true,meta:false,alt:false,shift:false});
  if(!options.omitCommand)deliver({...SOURCE31_ADDRESS_CTRL_A,...options.event});
  for(let i=0;i<(options.extraDOM||0);i++)dispatchDOM({type:'keydown',isTrusted:false,target,key:options.padding||'noise'});
  return{status:0,stdout:'MOUSE_WINDOWS_INPUT_OK\r\n'};
 }});
 const originalTimeout=options.timeout||Error('owned original key deadline');
 const js=async source=>{
  state.jsCalls.push(source);if(options.readError&&source==='__mouse633Input.read()')throw options.readError;
  const result=vm.runInContext(source,realm);return result===undefined?undefined:JSON.parse(JSON.stringify(result));
 };
 const until=async(check,label,limit)=>{
  state.untilCalls.push({label,limit});
  for(let i=0;i<4;i++){state.polls++;
   if(state.pending&&state.polls>(options.selectionDelay||0)){
    state.pending=false;if(options.selectionEffect)options.selectionEffect({target,document});else{target.selectionStart=0;target.selectionEnd=target.value.length;}
   }
   const result=await check();if(result)return result;
  }
  throw originalTimeout;
 };
 const key=new Function('assert','win','js','native','until','report','process',(options.keySource||installedNotebookKeySource())+'\nreturn key;')(assert,win,js,native,until,report,{pid:f.runtime.pid});
 return{key,selector,report,state,target,document,wc,native,originalTimeout,calls:f.calls};
}
test('installed Notebook accepts the actual Source31 Control+A representation and awaits actual selection',async()=>{
 for(const [event,value]of [[SOURCE31_ADDRESS_CTRL_A,'http://localhost:56630/second'],[{...SOURCE31_ADDRESS_CTRL_A,at:1796693984219},'http://127.0.0.1:56630/first']]){
  const f=notebookKeyFixture({event,value,selectionDelay:2}),row=await f.key('SELECT_ALL',f.selector);
  assert.deepEqual(row.selection,{focused:true,start:0,end:value.length,length:value.length});
  assert.equal(row.source,'User32');assert.equal(row.pid,77);assert.equal(row.posted,true);
  assert.equal(row.nativeEvents.find(event=>event.key==='a').code,'');
  assert.equal(f.state.selectionCommands,1);assert.equal(f.state.posts,1);assert.equal(f.state.polls,3);
  assert.deepEqual(f.state.untilCalls,[{label:'native key SELECT_ALL reaches '+f.selector,limit:undefined}]);
  assert.equal(f.state.prevented.find(event=>event.key==='a').prevented,true);
  assert.equal(row.events.some(event=>event.key==='a'),false,'actual shell prevents the A DOM event');
  assert.equal(f.report.keys.length,1);assert.equal(f.report.failedKey,undefined);
  assert.equal(f.wc.listenerCount('before-input-event'),1,'only the actual shell listener remains');
 }
 const old=notebookKeyFixture({keySource:SOURCE31_NOTEBOOK_KEY});
 let failure;try{await old.key('SELECT_ALL',old.selector);}catch(error){failure=error;}
 assert.equal(failure,old.originalTimeout,'exact Source31 key body rejects this real successful command representation');
 assert.equal(old.target.selectionStart,0);assert.equal(old.target.selectionEnd,29);assert.equal(old.state.selectionCommands,1);
 assert.equal(old.report.keys.length,0);assert.equal(old.state.posts,1);
});
test('Notebook Select All still requires the exact native chord and focused complete selection',async()=>{
 for(const event of [{code:'KeyA',key:'ф'},{code:'',key:'A'}]){
  const f=notebookKeyFixture({event});await f.key('SELECT_ALL',f.selector);assert.equal(f.report.keys.length,1);
 }
 for(const change of [
  {event:{type:'keyUp'}},{event:{key:'x',code:''}},{event:{key:'x',code:'KeyX'}},
  {event:{control:false}},{event:{meta:true}},{event:{alt:true}},{event:{shift:true}},
  {event:{control:'true'}},{omitCommand:true,value:''},
  {selectionEffect:({target})=>{target.selectionStart=1;target.selectionEnd=target.value.length;}},
  {selectionEffect:({target})=>{target.selectionStart=0;target.selectionEnd=target.value.length-1;}},
  {selectionEffect:({target,document})=>{target.selectionStart=0;target.selectionEnd=target.value.length;document.activeElement={};}}
 ]){
  const f=notebookKeyFixture(change);let failure;try{await f.key('SELECT_ALL',f.selector);}catch(error){failure=error;}
  assert.equal(failure,f.originalTimeout,JSON.stringify(change));assert.equal(f.report.keys.length,0);assert.equal(f.state.posts,1);
  assert.equal(f.report.failedKey.diagnosticOnly,true);assert.equal(f.report.failedKey.name,'SELECT_ALL');assert.equal(f.report.failedKey.selector,f.selector);
  assert.equal(f.wc.listenerCount('before-input-event'),1);
 }
 for(const option of [{windowFocused:false},{shellFocused:false}]){
  const f=notebookKeyFixture(option);await assert.rejects(f.key('SELECT_ALL',f.selector),{code:'ERR_ASSERTION'});
  assert.equal(f.state.posts,0);assert.equal(f.report.keys.length,0);
 }
});
test('failed Notebook keys retain bounded passive diagnostics and rethrow the original failure',async()=>{
 const padding='\0'.repeat(2000),f=notebookKeyFixture({event:{key:'x'},extraNative:30,extraDOM:350,padding});
 let error;try{await f.key('SELECT_ALL',f.selector);}catch(value){error=value;}
 assert.equal(error,f.originalTimeout);assert.equal(f.state.posts,1);assert.equal(f.state.polls,4);
 assert.equal(f.state.jsCalls.length,9,'failure snapshot performs no new renderer reads');
 const row=f.report.failedKey;
 assert.equal(row.diagnosticOnly,true);assert.equal(row.source,'User32');assert.equal(row.pid,77);assert.equal(row.posted,true);
 assert.equal(row.nativeEventCount,32);assert.equal(row.nativeEvents.length,12);assert.equal(row.nativeTruncated,true);
 assert.equal(row.eventCount,300);assert.equal(row.events.length,32);assert.equal(row.eventsTruncated,true);
 assert.ok(row.nativeEvents.every(event=>event.key.length<=128&&event.code.length<=64));
 assert.ok(row.events.every(event=>event.key.length<=128));
 assert.ok(JSON.stringify(row).length<65536,'worst escaped captured strings remain bounded');
 assert.deepEqual(row.selection,{focused:true,start:29,end:29,length:29});assert.equal(f.report.keys.length,0);
 assert.equal('passed' in row,false);assert.equal(f.wc.listenerCount('before-input-event'),1);
 for(const name of ['nativeError','readError']){
  const original=Error('owned '+name),item=notebookKeyFixture({[name]:original});let observed;
  try{await item.key('SELECT_ALL',item.selector);}catch(value){observed=value;}
  assert.equal(observed,original);assert.equal(item.state.posts,1);assert.equal(item.report.keys.length,0);
  assert.equal(item.report.failedKey.diagnosticOnly,true);assert.equal(item.report.failedKey.selection,null);
  assert.equal(item.wc.listenerCount('before-input-event'),1);
 }
});

// Exact Source32 controls64.key body. The modeled field below uses its actual
// HEX selector; Source31's address receipt supplies only the real native event.
const SOURCE32_TOOLS_KEY=" const key=async(name,selector)=>{\n  await js('__mouse633Input.begin('+JSON.stringify(selector)+');');assert.equal(win.isFocused(),true);assert.equal(win.webContents.isFocused(),true);\n  const nativeEvents=[],observe=(_event,input)=>nativeEvents.push({type:input.type,code:input.code,meta:input.meta,control:input.control,alt:input.alt,shift:input.shift});win.webContents.on('before-input-event',observe);\n  try{\n   const posted=native.testKey(name);assert.equal(posted,true);\n   const observed=await until(async()=>{const events=await js('__mouse633Input.read()');\n    if(name==='SELECT_ALL'){\n     const selection=await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return{focused:document.activeElement===e,start:e.selectionStart,end:e.selectionEnd,length:e.value.length}})()`);\n     return nativeEvents.some(e=>e.type==='keyDown'&&e.code==='KeyA'&&e.control&&!e.meta&&!e.alt&&!e.shift)&&selection.focused&&selection.start===0&&selection.end===selection.length?{events,selection}:null;\n    }\n    return events.some(row=>row.trusted&&row.matches&&row.type===(name==='PASTE'?'input':'keydown'))?{events}:null;\n   },'native key '+name);\n   const row={selector,name,pid:process.pid,source:'User32',posted,nativeEvents,...observed};facts.keys.push(row);return row;\n  }finally{win.webContents.removeListener('before-input-event',observe);}\n };\n";

function installedToolsKeySource(){
 const source=fs.readFileSync(path.join(__dirname,'mouse-664-windows-tools-smoke.cjs'),'utf8'),a=source.indexOf('const key=async(name,selector)=>{'),b=source.indexOf('const paste=',a);
 assert.ok(a>=0&&b>a,'installed Tools key-function boundaries remain explicit');
 return source.slice(source.lastIndexOf('\n',a)+1,source.lastIndexOf('\n',b)+1);
}
function toolsKeyFixture(options={}){
 const keySource='const facts=report;\n'+(options.keySource||installedToolsKeySource());
 return notebookKeyFixture({...options,selector:'#surface-top-color-value',value:options.value??'#253149',keySource});
}
test('installed Tools records the actual logical Ctrl+A key and waits for full HEX selection',async()=>{
 const f=toolsKeyFixture({selectionDelay:2}),row=await f.key('SELECT_ALL',f.selector);
 assert.equal(f.selector,'#surface-top-color-value');assert.equal(row.selector,f.selector);
 assert.deepEqual(row.selection,{focused:true,start:0,end:7,length:7});
 assert.equal(row.source,'User32');assert.equal(row.pid,77);assert.equal(row.posted,true);
 const command=row.nativeEvents.find(event=>event.key==='a');
 assert.ok(command);assert.equal(command.code,'');assert.equal(command.control,true);
 assert.equal(command.alt,false);assert.equal(command.meta,false);assert.equal(command.shift,false);
 assert.equal(f.state.selectionCommands,1);assert.equal(f.state.posts,1);assert.equal(f.state.polls,3);
 assert.deepEqual(f.state.untilCalls,[{label:'native key SELECT_ALL',limit:undefined}]);
 assert.equal(f.state.prevented.find(event=>event.key==='a').prevented,true);
 assert.equal(row.events.some(event=>event.key==='a'),false,'the unchanged product handler consumes the A DOM event');
 assert.equal(f.report.keys.length,1);assert.equal(f.report.failedKey,undefined);
 assert.equal(f.wc.listenerCount('before-input-event'),1);
 const old=toolsKeyFixture({keySource:SOURCE32_TOOLS_KEY});
 let failure;try{await old.key('SELECT_ALL',old.selector);}catch(error){failure=error;}
 assert.equal(failure,old.originalTimeout,'exact Source32 Tools rejects the actual logical native command');
 assert.equal(old.target.selectionStart,0);assert.equal(old.target.selectionEnd,7);
 assert.equal(old.state.selectionCommands,1);assert.equal(old.state.posts,1);assert.equal(old.report.keys.length,0);
 assert.equal(old.wc.listenerCount('before-input-event'),1);
 for(const event of [{code:'KeyA',key:'ф'},{code:'',key:'A'}]){
  const current=toolsKeyFixture({event});await current.key('SELECT_ALL',current.selector);assert.equal(current.report.keys.length,1);
 }
 // Keep the original producer's empty-input behavior. The independent controls
 // reader, exercised by its mandatory Python suite, still requires length > 0.
 for(const keySource of [SOURCE32_TOOLS_KEY,installedToolsKeySource()]){
  const empty=toolsKeyFixture({keySource,value:'',event:{code:'KeyA',key:''}});
  const accepted=await empty.key('SELECT_ALL',empty.selector);
  assert.deepEqual(accepted.selection,{focused:true,start:0,end:0,length:0});
 }
});
test('Tools logical Ctrl+A retains command, modifier, focus and selection refusals without retry',async()=>{
 for(const change of [
  {event:{type:'keyUp'}},{event:{key:'x',code:''}},{event:{key:'x',code:'KeyX'}},
  {event:{key:'А',code:''}},{event:{key:null,code:''}},{event:{key:'a ',code:''}},
  {event:{control:false}},{event:{meta:true}},{event:{alt:true}},{event:{shift:true}},
  {omitCommand:true},{selectionEffect:({target})=>{target.selectionStart=1;target.selectionEnd=7;}},
  {selectionEffect:({target})=>{target.selectionStart=0;target.selectionEnd=6;}},
  {selectionEffect:({target,document})=>{target.selectionStart=0;target.selectionEnd=7;document.activeElement={};}}
 ]){
  const f=toolsKeyFixture(change);let error;try{await f.key('SELECT_ALL',f.selector);}catch(value){error=value;}
  assert.equal(error,f.originalTimeout,JSON.stringify(change));assert.equal(f.report.keys.length,0);
  assert.equal(f.report.failedKey,undefined,'Tools adds no diagnostic behavior');
  assert.equal(f.state.posts,1);assert.equal(f.state.polls,4);
  assert.deepEqual(f.state.untilCalls,[{label:'native key SELECT_ALL',limit:undefined}]);
  assert.equal(f.wc.listenerCount('before-input-event'),1);
 }
 for(const option of [{windowFocused:false},{shellFocused:false}]){
  const f=toolsKeyFixture(option);await assert.rejects(f.key('SELECT_ALL',f.selector),{code:'ERR_ASSERTION'});
  assert.equal(f.state.posts,0);assert.equal(f.report.keys.length,0);
 }
 const original=Error('owned Tools native post failure'),f=toolsKeyFixture({nativeError:original});let failure;
 try{await f.key('SELECT_ALL',f.selector);}catch(error){failure=error;}
 assert.equal(failure,original);assert.equal(f.state.posts,1);assert.equal(f.report.keys.length,0);
 assert.equal(f.wc.listenerCount('before-input-event'),1);
});
