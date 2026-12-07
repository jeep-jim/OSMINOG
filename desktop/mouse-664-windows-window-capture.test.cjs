'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {captureOwnClient,SOURCE}=require('./mouse-664-windows-window-capture.cjs');
function header(width,height){const png=Buffer.alloc(24);Buffer.from('89504e470d0a1a0a','hex').copy(png);png.write('IHDR',12);png.writeUInt32BE(width,16);png.writeUInt32BE(height,20);return png;}
function fixture(){
 const f={calls:[],events:[],focus:true,hwnd:12n,content:{x:-96,y:4,width:20,height:12},display:{id:77,bounds:{x:-100,y:0,width:100,height:80},scaleFactor:2}};
 const win=new EventEmitter(),wc=new EventEmitter();win.webContents=wc;wc.isDestroyed=()=>false;
 Object.assign(win,{isDestroyed:()=>false,isVisible:()=>true,isMinimized:()=>false,isFocused:()=>f.focus,getContentBounds:()=>({...f.content}),getNativeWindowHandle:()=>{const b=Buffer.alloc(8);b.writeBigUInt64LE(f.hwnd);return b;},capturePage(){throw Error('Renderer pixels forbidden');},focus(){throw Error('Capture must not focus');}});
 const screen={getDisplayMatching:()=>structuredClone(f.display),dipToScreenRect:(_win,rect)=>Object.fromEntries(Object.entries(rect).map(([k,n])=>[k,n*2]))};
 const nativeImage={createFromBuffer(bytes){const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);return{isEmpty:()=>false,getScaleFactors:()=>[1],getSize:()=>({width,height}),crop(rect){f.events.push('crop');f.crop=rect;return{isEmpty:()=>false,getScaleFactors:()=>[1],getSize:()=>({width:rect.width,height:rect.height}),toPNG:()=>header(rect.width,rect.height),toBitmap:()=>Buffer.alloc(rect.width*rect.height*4,255)};},resize(){throw Error('Rescaling forbidden');}};}};
 const runtime={platform:'win32',pid:42,argv:['--mouse-windows-smoke'],env:{CI:'true',MOUSE_TEST_PROFILE:'C:/Owned/Mouse',MOUSE_WINDOWS_TEST_PYTHON:'C:/Python/python.exe',MOUSE_WINDOWS_TEST_DRIVER:'C:/Source/tools/mouse664-windows-retained.py'}};
 const execFile=(file,args,options,callback)=>{f.events.push('observe');f.calls.push({file,args,options});const r=JSON.parse(args.at(-1)),packet={schema:1,source:'User32 client geometry and bounded Z-order',state:{hwnd:r.hwnd,pid:r.pid,foreground:r.hwnd,visible:true,minimized:false,cloaked:false,cloakedHresult:0,clientBounds:r.clientBounds},dpiAwareness:'PER_MONITOR_AWARE_V2',ownershipChecks:2,zOrder:{limit:512,above:2,visibleAbove:1,cloakedAbove:1,overlapping:0,reachedOwner:true},elapsedMs:1};f.change?.(packet,f.calls.length);queueMicrotask(()=>callback(null,'MOUSE_664_WINDOWS_WINDOW_OBSERVATION '+JSON.stringify(packet)+'\nMOUSE_WINDOWS_INPUT_OK\n',''));return{kill(){f.killed=true;}};};
 const globalCapture={platform:'win32',permission:()=>'not-required',async acquire(display){f.events.push('screen');assert.equal(display.id,77);f.onAcquire?.();return f.frame||{kind:'screen',backend:'desktopCapturer',width:100,height:80,base:'data:image/png;base64,'+header(200,160).toString('base64')};}};
 f.options={runtime,screen,nativeImage,execFile};f.win=win;f.globalCapture=globalCapture;f.run=(extra={})=>captureOwnClient(win,globalCapture,{...f.options,...extra});return f;
}
test('passive capture brackets one screen acquisition with actual own-window observations and preserves physical crop',async()=>{
 const f=fixture(),shot=await f.run();assert.deepEqual(f.events,['observe','screen','crop','observe']);assert.equal(shot.source,SOURCE);assert.deepEqual(f.crop,{x:8,y:8,width:40,height:24});
 assert.equal(shot.width,40);assert.equal(shot.height,24);assert.equal(shot.window.scaleX,2);assert.equal(shot.window.sourcePixelSize.width,200);assert.equal(shot.window.display.bounds.x,-100);
 for(const call of f.calls){assert.deepEqual(call.args.slice(1,3),['--input','window-observe']);assert.equal(call.options.env.MOUSE_664_WINDOWS_CAPTURE,'1');assert.equal(call.options.shell,undefined);assert.ok(call.options.timeout<=3500);}
 assert.equal(f.win.listenerCount('closed'),0);assert.equal(f.win.webContents.listenerCount('destroyed'),0);
});
test('foreign owner, overlap, cloaked or changed own client fail before any accepted screenshot',async()=>{
 for(const change of [(p)=>p.state.pid++,(p)=>p.state.foreground='99',(p)=>p.state.cloaked=true,(p)=>p.zOrder.overlapping=1,(p)=>p.zOrder.reachedOwner=false,(p)=>p.state.clientBounds.x++,(p)=>p.elapsedMs=1001]){
  const f=fixture();f.change=change;await assert.rejects(f.run());assert.deepEqual(f.events,['observe']);
 }
 const moved=fixture();moved.change=(p,n)=>{if(n===2)p.state.clientBounds.x++;};await assert.rejects(moved.run());assert.deepEqual(moved.events,['observe','screen','crop','observe']);
});
test('window thumbnails, scaled frames, switched display, lost focus and relaxed deadlines are refused without fallback',async()=>{
 for(const change of [f=>f.frame={kind:'window',backend:'desktopCapturer'},f=>f.frame={kind:'screen',backend:'PrintWindow'},f=>f.frame={kind:'screen',backend:'desktopCapturer',width:100,height:80,base:'data:image/png;base64,'+header(100,80).toString('base64')},f=>f.onAcquire=()=>{f.focus=false;},f=>f.onAcquire=()=>{f.display.id++;}]){
  const f=fixture();change(f);await assert.rejects(f.run());assert.equal(f.events.filter(x=>x==='screen').length,1);
 }
 const late=fixture();let clock=0;late.onAcquire=()=>{clock=2001;};await assert.rejects(late.run({timeoutMs:2000,now:()=>clock}),/deadline/);
 const unbounded=fixture();await assert.rejects(unbounded.run({timeoutMs:3501}));assert.equal(unbounded.calls.length,0);
});
test('ordinary runtime and missing fixture scope cannot invoke passive screen acquisition',async()=>{
 for(const change of [r=>r.platform='darwin',r=>r.env.CI='false',r=>r.argv=[],r=>r.env.MOUSE_TEST_PROFILE='relative']){const f=fixture();change(f.options.runtime);await assert.rejects(f.run());assert.deepEqual(f.events,[]);}
});
test('installed appearance observer accepts the actual Windows UI reparenting and rejects inherited Mac order',async()=>{
 const vm=require('node:vm'),fs=require('node:fs'),{windowsControlsState,validateWindowsControls}=require('./mouse-664-windows-appearance-smoke.cjs').fixtures;
 const buttons=['quit','minimize','zoom'].map(action=>({dataset:{window:action},disabled:false,attributes:{'aria-label':action},getBoundingClientRect:()=>({width:46,height:30}),getAttribute(name){return this.attributes[name];},setAttribute(name,value){this.attributes[name]=value;}}));
 const controls={children:[...buttons],matches:()=>false,querySelector(selector){return buttons.find(button=>selector.includes('"'+button.dataset.window+'"'));},querySelectorAll(){return this.children;},append(button){this.children=this.children.filter(value=>value!==button);this.children.push(button);}};
 const hints=[{},{}],document={documentElement:{dataset:{}},querySelector(selector){return selector==='.traffic-space'?controls:selector==='.toolbar'?{append(value){assert.equal(value,controls);}}:{};},querySelectorAll(){return hints;}};
 const context={document,MouseNative:{platform:'win32',onChrome(){},chrome:async()=>({maximized:false})},getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1',color:'rgb(1,2,3)'})};
 vm.runInNewContext(fs.readFileSync(require.resolve('./mouse/windows-ui.js'),'utf8'),context);
 const observe=()=>JSON.parse(JSON.stringify(vm.runInNewContext('('+windowsControlsState.toString()+')()',context)));
 assert.deepEqual(validateWindowsControls(observe()).buttons.map(value=>value.action),['minimize','zoom','quit']);controls.children=[...buttons];assert.throws(()=>validateWindowsControls(observe()));
});
