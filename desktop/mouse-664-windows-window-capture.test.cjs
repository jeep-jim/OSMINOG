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

// Source28: observe the actual opaque toolbar material after active tabs gained
// a vertical fade; do not replace its native screen/reference pixel checks.
function polishSourceFunctions(){
 const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require.resolve('./mouse-664-windows-retained-643-polish-smoke.cjs'),'utf8'),frames=fs.readFileSync(require.resolve('./mouse-smoke-frames.cjs'),'utf8');
 const extract=(text,start,end)=>{const a=text.indexOf(start),b=text.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return text.slice(a,b);};
 const theme=extract(source,'function polishThemeProbe(','\nfunction polishCaptureRegion('),region=extract(source,'function polishCaptureRegion(','\nfunction chromeReadback('),oldTheme=extract(frames,'function staticThemeProbe(','\nfunction nativeStaticFrameMatch(');
 return{source,theme:vm.runInNewContext('('+theme+')'),region:vm.runInNewContext('('+region+')'),oldTheme:vm.runInNewContext('('+oldTheme+')')};
}
function polishPaintHost(theme='light',mode='rounded'){
 const A=require('./mouse/appearance.js'),surfaces={light:{top:{mode:'solid',color:'#EACB92',endColor:'#EACB92',angle:0,opacity:100}},dark:{top:{mode:'solid',color:'#1D4B5C',endColor:'#1D4B5C',angle:0,opacity:100}}},appearance=A.normalize({surfaces,paneMode:mode}),y=mode==='square'?0:4,h=40-y*2;
 // This host models DOM rectangles and computed styles; actual native capture
 // remains in the installed fixture. Appearance supplies the real solid CSS.
 const base={display:'block',visibility:'visible',opacity:'1',filter:'none',backgroundColor:'rgba(0, 0, 0, 0)',backgroundImage:'none',boxShadow:'none',content:'none'};
 function node(tag,id,bounds,parent=null,style={}){return{tagName:tag,id,parentElement:parent,isConnected:true,bounds:{...bounds},style:{...base,...style},dataset:{},getBoundingClientRect(){return this.bounds;},contains(other){for(let e=other;e;e=e.parentElement)if(e===this)return true;return false;},querySelectorAll(){return[];}};}
 const root=node('HTML','',{x:0,y:0,width:1200,height:820}),body=node('BODY','',{x:0,y:0,width:1200,height:820},root),toolbar=node('HEADER','',{x:0,y:0,width:1200,height:40},body,{backgroundColor:A.surfaceCSS(appearance.surfaces[theme].top)}),strip=node('DIV','tabstrip',{x:42,y,width:1028,height:h},toolbar);
 root.dataset={platform:'win32',theme,paneMode:mode,viewMode:'grid',surfaceTop:'custom',glassTop:'false'};body.classList={contains:()=>false};
 const tabs=[node('DIV','',{x:42,y,width:230,height:h},strip),node('DIV','',{x:273,y,width:230,height:h},strip)],title=node('BUTTON','',{x:86,y,width:186,height:h},tabs[0]),close=node('BUTTON','',{x:37,y,width:20,height:h},tabs[0]),traffic=node('DIV','traffic',{x:1074,y:4,width:126,height:32},toolbar),buttons=[0,1,2].map((v)=>node('BUTTON','window-'+v,{x:1077+v*40,y:4,width:40,height:32},traffic)),newTab=node('BUTTON','new-tab',{x:8,y:4,width:28,height:32},toolbar,{backgroundColor:'rgba(255, 255, 255, 0.16)'});
 tabs[0].style.backgroundImage='linear-gradient(in srgb, color(srgb 0.818039 0.825098 0.84) calc(100% - 8px), rgba(0, 0, 0, 0) calc(100% - 1px))';
 const nodes=[strip,...tabs,title,close,traffic,...buttons,newTab],controls=[...tabs,title,close,...buttons,newTab],document={documentElement:root,body,querySelector(selector){return selector==='.toolbar'?toolbar:selector==='.toolbar #tabstrip'?strip:selector==='.traffic-space'?traffic:selector==='.toolbar>#new-tab'?newTab:selector==='.toolbar #tabstrip .tab-item.active'?tabs[0]:null;},elementFromPoint:()=>strip};
 toolbar.querySelectorAll=selector=>selector==='*'?nodes:controls;traffic.querySelectorAll=()=>buttons;
 const scope={document,MouseNative:{platform:'win32',version:'6.0.64'},MouseTest:{model:{theme,appearance}},innerWidth:1200,innerHeight:820,getComputedStyle(e,pseudo){return pseudo?{...base,...(e.pseudo||{})}:e.style;}};
 return{scope,root,body,toolbar,strip,tabs,controls,nodes,node,appearance};
}

const SOURCE27_CAPTURE_REGION="function polishCaptureRegion(selector,scope=globalThis){\n const node=scope.document.querySelector(selector);if(!node)throw Error('643 capture region is missing: '+selector);\n const windows=scope.MouseNative?.platform==='win32'||scope.document.documentElement?.dataset?.platform==='win32';\n const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},box=rect(node),chrome=selector==='.toolbar'||selector==='.traffic-space',insetX=selector==='.toolbar'?(windows?2:8):selector==='.traffic-space'?(windows?3:6):2,insetY=windows&&selector==='.traffic-space'?0:2;\n if(!Object.values(box).every(Number.isFinite)||box.width<=insetX*2||box.height<=insetY*2)throw Error('643 capture region has invalid bounds');\n // Native Mac root corners have a12px mask. The observed pixel(3,3) is\n // exterior antialiasing, absent from the DOM readback. Keep the full controls\n // inside one measured rectangle; Windows retains all three full40x32 controls.\n // Reference/native pixel equality is identical on both platforms.\n const bounds={x:box.x+insetX,y:box.y+insetY,width:box.width-insetX*2,height:box.height-insetY*2},region={label:selector,bounds};\n if(chrome){\n  region.controls=[...node.querySelectorAll('button,input,select,.tab-item,.mouse-window-drag-handle')].map(e=>({e,bounds:rect(e),style:scope.getComputedStyle(e)})).filter(row=>row.bounds.width>0&&row.bounds.height>0&&row.style.display!=='none'&&row.style.visibility==='visible').map(({e,bounds})=>({tag:e.tagName,id:e.id||'',action:e.dataset?.window||e.dataset?.action||'',tab:e.dataset?.tab||'',bounds}));\n  if(!region.controls.length)throw Error('643 capture region has no visible controls');\n  for(const control of region.controls){const r=control.bounds;if(!Object.values(r).every(Number.isFinite)||r.x<bounds.x-.01||r.y<bounds.y-.01||r.x+r.width>bounds.x+bounds.width+.01||r.y+r.height>bounds.y+bounds.height+.01)throw Error('643 capture region would clip a visible control: '+(control.id||control.action||control.tag));}\n }\n return region;\n}";
test('current643 custom toolbar probe reads real appearance paint and rejects the original fading-tab witness',()=>{
 const {theme,oldTheme}=polishSourceFunctions(),fs=require('node:fs'),css=fs.readFileSync(require.resolve('./mouse/mac-workspace-polish.css'),'utf8'),appearanceCSS=fs.readFileSync(require.resolve('./mouse/appearance.css'),'utf8'),owner={platform:'win32',version:'6.0.64'};
 assert.match(css,/--mouse-active-tab-surface:color-mix\(in srgb,var\(--panel\) 80%,var\(--text\) 20%\)/);assert.match(css,/background:linear-gradient\(180deg in srgb,var\(--mouse-active-tab-surface\) calc\(100% - 8px\),transparent calc\(100% - 1px\)\)!important/);assert.match(appearanceCSS,/:root\[data-surface-top=custom\] \.toolbar[\s\S]*?background:var\(--mouse-top-background\)!important/);
 for(const color of ['light','dark'])for(const mode of ['rounded','square']){
  const f=polishPaintHost(color,mode),before=JSON.stringify({appearance:f.appearance,toolbar:f.toolbar.bounds,strip:f.strip.bounds}),observed=theme(owner,f.scope);
  assert.equal(observed.css,require('./mouse/appearance.js').surfaceCSS(f.appearance.surfaces[color].top));assert.equal(observed.theme,color);assert.deepEqual(JSON.parse(JSON.stringify(observed.renderer)),owner);assert.equal(observed.hitCount,5);
  assert.equal(observed.bounds.width,16);assert.equal(observed.bounds.height,8);assert.ok(observed.bounds.x>f.tabs[1].bounds.x+f.tabs[1].bounds.width);assert.equal(before,JSON.stringify({appearance:f.appearance,toolbar:f.toolbar.bounds,strip:f.strip.bounds}));
  assert.throws(()=>oldTheme(f.scope),/Static theme button must be visible opaque chrome/);
 }
});
test('current643 opaque gap refuses foreign owners, stale/custom paint changes and even pointer-transparent overlays',()=>{
 const {theme}=polishSourceFunctions(),owner={platform:'win32',version:'6.0.64'};
 for(const bad of [null,{platform:'darwin',version:'6.0.64'},{platform:'win32',version:'6.0.63'}])assert.throws(()=>theme(bad,{get document(){throw Error('DOM accessed before scope validation');}}),/actual installed Windows64/);
 for(const bad of [{platform:'darwin',version:'6.0.64'},{platform:'win32',version:'6.0.63'},{}])assert.throws(()=>theme(owner,{MouseNative:bad,get document(){throw Error('DOM accessed before renderer validation');}}),/actual installed Windows64/);
 const cases=[
  f=>f.root.dataset.platform='darwin',f=>f.scope.MouseTest.model.theme='dark',f=>f.root.dataset.surfaceTop='default',f=>f.root.dataset.glassTop='true',
  f=>f.appearance.surfaces.light.top.mode='gradient',f=>f.appearance.surfaces.light.top.opacity=99,f=>f.appearance.surfaces.light.top.color='#1D4B5C',f=>f.appearance.surfaces.light.top.endColor='#000000',f=>f.appearance.surfaces.light.top.angle=1,
  f=>f.toolbar.style.backgroundColor='rgba(234, 203, 146, 0.5)',f=>f.toolbar.style.backgroundColor='rgb(29, 75, 92)',f=>f.toolbar.style.backgroundImage='linear-gradient(red, blue)',
  f=>f.strip.style.backgroundColor='rgb(0, 0, 0)',f=>f.strip.style.boxShadow='inset 0 0 20px red',f=>f.strip.style.filter='blur(1px)',f=>f.body.style.opacity='.5',f=>f.body.style.filter='blur(1px)',
  f=>f.toolbar.style.visibility='hidden',f=>f.strip.style.display='none',f=>f.toolbar.isConnected=false,f=>f.strip.parentElement=f.body,
  f=>f.toolbar.bounds.x=-1,f=>f.scope.innerWidth=100,f=>f.strip.bounds.width=470,f=>f.strip.bounds.height=7,f=>f.strip.pseudo={content:'""',display:'block'},
  f=>f.nodes.push(f.node('SVG','painted-pointer-transparent',{x:511,y:16,width:16,height:8},f.toolbar,{pointerEvents:'none'})),f=>f.scope.document.elementFromPoint=()=>f.tabs[0]
 ];
 for(const change of cases){const f=polishPaintHost();change(f);assert.throws(()=>theme(owner,f.scope));}
});
test('current643 square/grid capture includes complete controls with the original rounding and legacy boundaries',()=>{
 const {region}=polishSourceFunctions(),vm=require('node:vm'),fs=require('node:fs'),old=vm.runInNewContext('('+SOURCE27_CAPTURE_REGION+')'),owner={platform:'win32',version:'6.0.64'},css=fs.readFileSync(require.resolve('./mouse/mac-workspace-polish.css'),'utf8'),refinements=fs.readFileSync(require.resolve('./mouse/refinements.css'),'utf8'),chrome=fs.readFileSync(require.resolve('./mouse-mac-chrome.cjs'),'utf8');
 assert.match(refinements,/body\{--chrome-inset:0px;grid-template-rows:calc\(40px \+ var\(--chrome-inset\)\)/);assert.match(css,/\[data-pane-mode=square\]\[data-view-mode=grid\] \.toolbar\{padding-top:var\(--chrome-inset\);padding-bottom:0;border-bottom:0!important\}/);assert.match(css,/\.toolbar #tabstrip\{align-self:stretch;height:auto;margin-block:0;padding-block:0;gap:1px\}/);assert.match(chrome,/inset:0/);
 assert.match(fs.readFileSync(require.resolve('./mouse/windows.css'),'utf8'),/\.traffic-space\{[^}]*width:126px;height:32px;[^}]*padding:0 3px/);
 const square=polishPaintHost('light','square');assert.throws(()=>old('.toolbar',square.scope),/clip a visible control/);assert.throws(()=>region('.toolbar',square.scope),/clip a visible control/);
 const full=JSON.parse(JSON.stringify(region('.toolbar',square.scope,owner)));assert.deepEqual(full.bounds,{x:2,y:0,width:1196,height:40});assert.equal(full.controls.length,square.controls.length);assert.ok(full.controls.every(c=>c.bounds.y>=full.bounds.y&&c.bounds.y+c.bounds.height<=full.bounds.y+full.bounds.height));
 const rounded=polishPaintHost();assert.deepEqual(JSON.parse(JSON.stringify(region('.toolbar',rounded.scope,owner))),JSON.parse(JSON.stringify(old('.toolbar',rounded.scope))));assert.deepEqual(JSON.parse(JSON.stringify(region('.traffic-space',square.scope,owner))),JSON.parse(JSON.stringify(old('.traffic-space',square.scope))));
 square.scope.MouseNative.version='6.0.63';assert.throws(()=>region('.toolbar',square.scope,owner),/renderer differs/);
 const clipped=polishPaintHost('light','square');clipped.controls[0].bounds.y=-.5;assert.throws(()=>region('.toolbar',clipped.scope,owner),/clip a visible control/);
});
test('current643 owns only its WRITE callback while shared631 keeps its original default and pixel checks',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),{source}=polishSourceFunctions(),shared=fs.readFileSync(require.resolve('./mouse-631-smoke-helpers.cjs'),'utf8'),route=source.match(/const ownerScope=\{platform:process\.platform,version:app\.getVersion\(\)\},currentWrite=[^\n]+;\n const readThemeProbe=[^\n]+;/);
 assert.ok(route);const owner={platform:'win32',version:'6.0.64'};
 for(const [platform,version,read,expected] of [['win32','6.0.64',false,true],['win32','6.0.64',true,false],['darwin','6.0.64',false,false],['win32','6.0.63',false,false]]){
  const calls=[],ctx={process:{platform},app:{getVersion:()=>version},read,fixture:{js:async expression=>{calls.push(expression);return expression;}},polishThemeProbe:function owned(){},staticThemeProbe:function original(){}},run=vm.runInNewContext('(()=>{'+route[0]+'return{currentWrite,readThemeProbe};})()',ctx);
  assert.equal(run.currentWrite,expected);await run.readThemeProbe();assert.equal(calls.length,1);assert.equal(calls[0].includes('function owned'),expected);if(expected)assert.ok(calls[0].includes(JSON.stringify(owner)));
 }
 const signature=shared.match(/async function captureContent\([^\n]+\)\{\n\s+if\(shellThemeProbe!==undefined\)[^\n]+;/);assert.ok(signature);
 const validate=vm.runInNewContext('('+signature[0]+'return true;})',{assert});for(const value of [null,{},false,1])await assert.rejects(validate('x',[],{shellThemeProbe:value}),/must be a function/);assert.equal(await validate('x',[],{}),true);
 const select=shared.match(/const themeProbe=shellRegions\.length\?[^\n]+;/);assert.ok(select);
 for(const callback of [undefined,async()=>({source:'actual-custom'})]){let calls=0;const pick=vm.runInNewContext('(async()=>{'+select[0]+'return themeProbe;})',{shellRegions:[{}],shellThemeProbe:callback,staticThemeProbe:function original(){},js:async()=>{calls++;return{source:'original'};}});const value=await pick();assert.equal(value.source,callback?'actual-custom':'original');assert.equal(calls,callback?0:1);}
 assert.match(source,/\.\.\.\(currentWrite\?\{shellThemeProbe:readThemeProbe\}:\{\}\)/);assert.match(source,/probe=await readThemeProbe\(\),background=\{\.\.\.probe,\.\.\.cornerBackground\(probe\.css\)\}/);assert.match(shared,/background=themeProbe\?\{\.\.\.themeProbe,\.\.\.cornerBackground\(themeProbe\.css\)\}:null/);
 assert.match(shared,/nativeStaticFrameMatch\(/);assert.match(source,/nativeStaticFrameMatch\(/);
});
