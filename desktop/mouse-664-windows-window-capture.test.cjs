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
 const theme=extract(source,'function polishThemeProbe(','\nfunction polishCaptureRegion('),region=extract(source,'function polishCaptureRegion(','\nfunction chromeReadback('),home=extract(source,'function polishHomeMark(','\nfunction schemeReadback('),oldTheme=extract(frames,'function staticThemeProbe(','\nfunction nativeStaticFrameMatch(');
 return{source,theme:vm.runInNewContext('('+theme+')'),region:vm.runInNewContext('('+region+')'),home:vm.runInNewContext('('+home+')'),oldTheme:vm.runInNewContext('('+oldTheme+')')};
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
 const nodes=[strip,...tabs,title,close,traffic,...buttons,newTab],controls=[...tabs,title,close,...buttons,newTab],document={documentElement:root,body,querySelector(selector){return selector==='.toolbar'?toolbar:selector==='.toolbar #tabstrip'?strip:selector==='.traffic-space'?traffic:selector==='.toolbar>#new-tab'?newTab:selector==='.toolbar #tabstrip .tab-item.active'?tabs[0]:null;},elementFromPoint(x,y){const hit=[...nodes].reverse().find(e=>e.style.display!=='none'&&e.style.visibility==='visible'&&e.style.pointerEvents!=='none'&&x>=e.bounds.x&&y>=e.bounds.y&&x<e.bounds.x+e.bounds.width&&y<e.bounds.y+e.bounds.height);return hit||toolbar;}};
 toolbar.querySelectorAll=selector=>selector==='*'?nodes:controls;traffic.querySelectorAll=()=>buttons;
 const scope={document,MouseNative:{platform:'win32',version:'6.0.64'},MouseTest:{model:{theme,appearance}},innerWidth:1200,innerHeight:820,getComputedStyle(e,pseudo){return pseudo?{...base,...(e.pseudo||{})}:e.style;}};
 const host={scope,root,body,toolbar,strip,tabs,controls,nodes,node,appearance};fitPolishPaintHost(host);return host;
}


function fitPolishPaintHost(host){
 const fs=require('node:fs'),vm=require('node:vm'),arrangement=fs.readFileSync(require.resolve('./mouse/mouse-613-ui.js'),'utf8'),css=fs.readFileSync(require.resolve('./mouse/mouse-613.css'),'utf8'),{tabstripAvailableWidth}=require('./mouse/mouse-613-ui.js'),start=arrangement.indexOf('  function fit(){'),end=arrangement.indexOf('\n  function refresh(){',start);
 assert.ok(start>=0&&end>start);assert.match(css,/\.toolbar #tabstrip\{flex:0 1 auto;min-width:0;/);assert.match(css,/\.toolbar #tabstrip \.tab-item\{flex:0 1 230px;min-width:0;max-width:230px;/);
 const {toolbar,strip,tabs,scope}=host,frames=[];toolbar.clientWidth=toolbar.bounds.width;toolbar.style={...toolbar.style,paddingLeft:'8px',paddingRight:'126px',columnGap:'6px'};toolbar.children=host.nodes.filter(e=>e.parentElement===toolbar);host.nodes.find(e=>e.id==='traffic').style.position='absolute';
 strip.querySelectorAll=selector=>selector==='.tab-item'?tabs:[];strip.style.setProperty=(name,value)=>strip.style[name]=value;Object.defineProperty(strip.style,'width',{configurable:true,get:()=>strip.bounds.width+'px',set:value=>strip.bounds.width=parseFloat(value)});
 const context={sizeFrame:0,strip,$:selector=>selector==='.toolbar'?toolbar:null,N:scope.MouseNative,m:scope.MouseTest.model,getComputedStyle:scope.getComputedStyle,tabstripAvailableWidth:(...args)=>tabstripAvailableWidth(...args,scope.getComputedStyle),requestAnimationFrame(fn){frames.push(fn);return frames.length;}};
 vm.runInNewContext(arrangement.slice(start,end)+';fit();',context);assert.equal(frames.length,1);frames[0]();
 // Only CSS flex geometry is modeled here. The sizing callback and available
 // width calculation above are the literal shipped production functions.
 const gap=parseFloat(strip.style['--mouse-tab-gap']),width=Math.min(230,(strip.bounds.width-gap*(tabs.length-1))/tabs.length);tabs.forEach((tab,i)=>{tab.bounds.x=strip.bounds.x+i*(width+gap);tab.bounds.width=width;});
 return{stripWidth:strip.bounds.width,lastTabRight:tabs.at(-1).bounds.x+tabs.at(-1).bounds.width,gap};
}

const SOURCE28_THEME_PROBE="function polishThemeProbe(ownerScope,scope=globalThis){\n if(!ownerScope||ownerScope.platform!=='win32'||ownerScope.version!=='6.0.64'||scope.MouseNative?.platform!==ownerScope.platform||scope.MouseNative?.version!==ownerScope.version)throw Error('643 toolbar paint requires the actual installed Windows64 owner and renderer');\n const doc=scope.document,root=doc.documentElement,theme=root.dataset.theme,top=scope.MouseTest?.model?.appearance?.surfaces?.[theme]?.top,expected=theme==='light'?'#EACB92':theme==='dark'?'#1D4B5C':null;\n if(root.dataset.platform!=='win32'||scope.MouseTest?.model?.theme!==theme||root.dataset.surfaceTop!=='custom'||root.dataset.glassTop==='true'||!expected||!top||top.mode!=='solid'||top.color!==expected||top.endColor!==expected||top.opacity!==100||top.angle!==0)throw Error('643 toolbar paint must be the unchanged current custom solid surface');\n const toolbar=doc.querySelector('.toolbar'),strip=doc.querySelector('.toolbar #tabstrip');\n if(!toolbar||!strip||strip.parentElement!==toolbar||!toolbar.isConnected||!strip.isConnected)throw Error('643 toolbar paint owner is missing');\n const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},valid=r=>Object.values(r).every(Number.isFinite)&&r.width>0&&r.height>0,inside=(a,b)=>a.x>=b.x&&a.y>=b.y&&a.x+a.width<=b.x+b.width&&a.y+a.height<=b.y+b.height,intersects=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;\n const elementBounds=rect(toolbar),stripBounds=rect(strip),viewport={x:0,y:0,width:scope.innerWidth,height:scope.innerHeight};\n if(!valid(elementBounds)||!valid(stripBounds)||!valid(viewport)||!inside(elementBounds,viewport)||!inside(stripBounds,elementBounds))throw Error('643 toolbar paint geometry is invalid');\n const ts=scope.getComputedStyle(toolbar),ss=scope.getComputedStyle(strip),alpha=css=>{const m=/^rgba?\\(\\s*(\\d+(?:\\.\\d+)?)\\s*,\\s*(\\d+(?:\\.\\d+)?)\\s*,\\s*(\\d+(?:\\.\\d+)?)(?:\\s*,\\s*(\\d+(?:\\.\\d+)?))?\\s*\\)$/i.exec(String(css));return m&&m.slice(1,4).every(v=>Number.isInteger(+v)&&+v>=0&&+v<=255)?{rgb:m.slice(1,4).map(Number),alpha:m[4]===undefined?1:+m[4]}:null;};\n const paint=alpha(ts.backgroundColor),transparent=alpha(ss.backgroundColor),rgb=expected.slice(1).match(/../g).map(v=>parseInt(v,16));\n if(!paint||paint.alpha!==1||!paint.rgb.every((v,i)=>v===rgb[i])||ts.backgroundImage!=='none'||!transparent||transparent.alpha!==0||ss.backgroundImage!=='none'||ss.boxShadow!=='none')throw Error('643 toolbar paint is not the measured opaque solid under a transparent strip');\n for(const e of [root,doc.body,toolbar,strip]){\n  const s=scope.getComputedStyle(e);if(s.display==='none'||s.visibility!=='visible'||Number(s.opacity)!==1||s.filter!=='none')throw Error('643 toolbar paint is hidden, filtered or translucent');\n }\n for(const e of [toolbar,strip])for(const pseudo of ['::before','::after']){const s=scope.getComputedStyle(e,pseudo);if(s.content!=='none'&&s.content!=='normal'&&s.display!=='none')throw Error('643 toolbar paint has a generated overlay');}\n const observed=[...toolbar.querySelectorAll('*')].filter(e=>e!==strip).map(e=>({e,bounds:rect(e),style:scope.getComputedStyle(e)})).filter(r=>valid(r.bounds)&&r.style.display!=='none'&&r.style.visibility==='visible'&&Number(r.style.opacity)>0);\n const inset=8,last=Math.max(stripBounds.x,...observed.filter(r=>strip.contains(r.e)).map(r=>r.bounds.x+r.bounds.width)),bounds={x:last+inset,y:stripBounds.y+(stripBounds.height-8)/2,width:16,height:8};\n if(!inside(bounds,{x:stripBounds.x+inset,y:stripBounds.y+4,width:stripBounds.width-inset*2,height:stripBounds.height-8})||observed.some(r=>intersects(r.bounds,bounds)))throw Error('643 toolbar has no unpainted owned gap');\n const points=[[bounds.x+.5,bounds.y+.5],[bounds.x+bounds.width-.5,bounds.y+.5],[bounds.x+.5,bounds.y+bounds.height-.5],[bounds.x+bounds.width-.5,bounds.y+bounds.height-.5],[bounds.x+bounds.width/2,bounds.y+bounds.height/2]];\n if(!points.every(([x,y])=>doc.elementFromPoint(x,y)===strip))throw Error('643 toolbar gap is covered or clipped');\n return{source:'computed opaque custom toolbar through its empty tab strip',selector:'.toolbar #tabstrip',theme,renderer:{platform:scope.MouseNative.platform,version:scope.MouseNative.version},surface:{...top},elementBounds,stripBounds,inset,bounds,css:ts.backgroundColor,hitCount:points.length,observed:observed.map(r=>({tag:r.e.tagName,id:r.e.id||'',bounds:r.bounds}))};\n}";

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
test('current643 finds actual toolbar space after the production tabstrip fit, preserving Source28 counterexample',()=>{
 const {theme}=polishSourceFunctions(),vm=require('node:vm'),old=vm.runInNewContext('('+SOURCE28_THEME_PROBE+')'),owner={platform:'win32',version:'6.0.64'};
 for(const color of ['light','dark'])for(const mode of ['rounded','square']){
  const f=polishPaintHost(color,mode),fit=fitPolishPaintHost(f),before=JSON.stringify({appearance:f.appearance,rectangles:f.nodes.map(e=>e.bounds)});
  assert.equal(fit.stripWidth,461);assert.equal(fit.gap,1);assert.equal(fit.lastTabRight,f.strip.bounds.x+f.strip.bounds.width);
  assert.throws(()=>old(owner,f.scope),/643 toolbar has no unpainted owned gap/);
  const actual=theme(owner,f.scope);assert.equal(actual.selector,'.toolbar');assert.equal(actual.bounds.x,fit.lastTabRight+8);assert.equal(actual.hitCount,5);assert.ok(actual.observed.some(e=>e.id==='tabstrip'));
  assert.equal(before,JSON.stringify({appearance:f.appearance,rectangles:f.nodes.map(e=>e.bounds)}));
 }
 const f=polishPaintHost(),first=theme(owner,f.scope),overlay=f.node('SVG','pointer-transparent',first.bounds,f.toolbar,{pointerEvents:'none'});f.nodes.push(overlay);const after=theme(owner,f.scope);assert.ok(after.bounds.x>=overlay.bounds.x+overlay.bounds.width+8);assert.equal(after.hitCount,5);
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
  f=>f.toolbar.bounds.x=-1,f=>f.scope.innerWidth=100,f=>f.strip.bounds.width=1032,f=>f.strip.bounds.height=7,f=>f.strip.pseudo={content:'""',display:'block'},
  f=>f.nodes.push(f.node('SVG','painted-pointer-transparent',{x:503,y:16,width:571,height:8},f.toolbar,{pointerEvents:'none'})),f=>f.scope.document.elementFromPoint=()=>f.tabs[0]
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
function polishHomeHost(theme='light'){
 const fs=require('node:fs'),css=fs.readFileSync(require.resolve('./mouse/start.css'),'utf8'),base=':root:not([data-private=true]) .favicon.mouse-logo',dark=':root:is([data-platform=darwin],[data-platform=win32])[data-theme=dark]:not([data-private=true]) .favicon.mouse-logo';
 const normalRule=css.slice(css.indexOf(base+'{')+base.length+1).split('}',1)[0],darkRule=css.slice(css.indexOf(dark+',')+dark.length+1).split('{')[1].split('}',1)[0];
 assert.ok(css.includes(base+'{')&&css.includes(dark+','));assert.equal(normalRule,'filter:none!important');assert.equal(darkRule,'filter:invert(1)!important');
 // This explicit CSS-cascade fixture is not a native/Chromium observation.
 // Both declarations are important; the dark selector is more specific.
 const img={src:'mouse-head.svg',isConnected:true,getAttribute(name){assert.equal(name,'src');return this.src;},filter:(theme==='dark'?darkRule:normalRule).slice('filter:'.length,-'!important'.length)},root={dataset:{platform:'win32',theme,private:'false'}},model={theme,privateMode:false};
 const scope={MouseNative:{platform:'win32',version:'6.0.64'},MouseTest:{model},document:{documentElement:root,querySelector(selector){assert.equal(selector,'.pane.active .pane-icon .favicon.mouse-logo');return img;}},getComputedStyle(node){assert.equal(node,img);return{filter:img.filter};}};
 return{scope,img,root,model};
}
test('current643 home mark observes the shipped dark cascade and reproduces Source28 black-only rejection',()=>{
 const {home,source}=polishSourceFunctions(),owner={platform:'win32',version:'6.0.64'},vm=require('node:vm');
 for(const theme of ['light','dark']){
  const f=polishHomeHost(theme),row={homeMark:{src:f.img.src,filter:f.img.filter}},before=JSON.stringify({root:f.root,model:f.model,mark:row.homeMark}),original=()=>vm.runInNewContext('const row='+JSON.stringify(row)+";assert.deepEqual(row.homeMark,{src:'mouse-head.svg',filter:'none'});",{assert});
  if(theme==='dark')assert.throws(original,/invert\(1\)/);else assert.doesNotThrow(original);
  const result=JSON.parse(JSON.stringify(home(owner,theme,f.scope)));assert.deepEqual(result,{...row.homeMark,renderer:owner,theme});
  assert.equal(before,JSON.stringify({root:f.root,model:f.model,mark:{src:f.img.src,filter:f.img.filter}}));
 }
 assert.ok(source.includes('(${polishHomeMark.toString()})(${JSON.stringify(ownerScope)},${JSON.stringify(color)})'));
});
test('current643 home mark refuses mismatched owners, themes, private state and artwork while retaining legacy scope',()=>{
 const {home}=polishSourceFunctions(),owner={platform:'win32',version:'6.0.64'},changes=[
  f=>f.scope.MouseNative.platform='darwin',f=>f.scope.MouseNative.version='6.0.63',f=>delete f.scope.MouseNative,
  f=>f.root.dataset.platform='darwin',f=>f.root.dataset.theme='light',f=>f.model.theme='light',f=>f.root.dataset.private='true',f=>f.model.privateMode=true,
  f=>f.img.src='mouse-head-private.svg',f=>f.img.filter='none',f=>f.img.filter='invert(0.5)',f=>f.img.isConnected=false,f=>f.scope.document.querySelector=()=>null
 ];
 for(const change of changes){const f=polishHomeHost('dark');change(f);assert.throws(()=>home(owner,'dark',f.scope));}
 const f=polishHomeHost('dark');assert.throws(()=>home(owner,'system',f.scope));
 for(const other of [null,{platform:'win32',version:'6.0.63'},{platform:'darwin',version:'6.0.64'}]){
  assert.throws(()=>home(other,'dark',f.scope),/retained contract/);
  const legacy=polishHomeHost();assert.deepEqual(JSON.parse(JSON.stringify(home(other,'light',legacy.scope))),{src:'mouse-head.svg',filter:'none'});
 }
});
function polishThemeRoute(source){
 const route=source.match(/const ownerScope=\{platform:process\.platform,version:app\.getVersion\(\)\},currentWindows=[^\n]+;\n const readRenderer=[^\n]+;\n const readThemeProbe=[^\n]+;/);
 assert.ok(route,'The installed current-owner paint and diagnostic route is present');return route[0];
}
test('current643 owns its WRITE and READ callbacks while shared631 keeps its original default and pixel checks',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),{source}=polishSourceFunctions(),shared=fs.readFileSync(require.resolve('./mouse-631-smoke-helpers.cjs'),'utf8'),route=polishThemeRoute(source),option=source.match(/\.\.\.\((currentWindows\?\{shellThemeProbe:readThemeProbe\}:\{\})\)/);
 assert.ok(option);const owner={platform:'win32',version:'6.0.64'};
 for(const [platform,version,read,expected] of [['win32','6.0.64',false,true],['win32','6.0.64',true,true],['darwin','6.0.64',false,false],['darwin','6.0.64',true,false],['win32','6.0.63',false,false],['win32','6.0.63',true,false]]){
  const calls=[],ctx={process:{platform},app:{getVersion:()=>version},read,fixture:{js:async expression=>{calls.push(expression);return expression;}},polishThemeProbe:function owned(){},staticThemeProbe:function original(){},polishRendererFailure:polishDiagnosticFunctions().failure},run=vm.runInNewContext('(()=>{'+route+'return{currentWindows,readThemeProbe};})()',ctx);
  assert.equal(run.currentWindows,expected);await run.readThemeProbe();assert.equal(calls.length,1);assert.equal(calls[0].includes('function owned'),expected);if(expected)assert.ok(calls[0].includes(JSON.stringify(owner)));
  const options=vm.runInNewContext('('+option[1]+')',run);assert.equal(options.shellThemeProbe,expected?run.readThemeProbe:undefined);assert.equal(calls[0].includes('function polishRendererFailure'),expected);
 }
 const signature=shared.match(/async function captureContent\([^\n]+\)\{\n\s+if\(shellThemeProbe!==undefined\)[^\n]+;/);assert.ok(signature);
 const validate=vm.runInNewContext('('+signature[0]+'return true;})',{assert});for(const value of [null,{},false,1])await assert.rejects(validate('x',[],{shellThemeProbe:value}),/must be a function/);assert.equal(await validate('x',[],{}),true);
 const select=shared.match(/const themeProbe=shellRegions\.length\?[^\n]+;/);assert.ok(select);
 for(const callback of [undefined,async()=>({source:'actual-custom'})]){let calls=0;const pick=vm.runInNewContext('(async()=>{'+select[0]+'return themeProbe;})',{shellRegions:[{}],shellThemeProbe:callback,staticThemeProbe:function original(){},js:async()=>{calls++;return{source:'original'};}});const value=await pick();assert.equal(value.source,callback?'actual-custom':'original');assert.equal(calls,callback?0:1);}
 assert.match(source,/\.\.\.\(currentWindows\?\{shellThemeProbe:readThemeProbe\}:\{\}\)/);assert.match(source,/probe=await readThemeProbe\(\),background=\{\.\.\.probe,\.\.\.cornerBackground\(probe\.css\)\}/);assert.match(shared,/background=themeProbe\?\{\.\.\.themeProbe,\.\.\.cornerBackground\(themeProbe\.css\)\}:null/);
 assert.match(shared,/nativeStaticFrameMatch\(/);assert.match(source,/nativeStaticFrameMatch\(/);
});

const SOURCE29_THEME_ROUTE="const ownerScope={platform:process.platform,version:app.getVersion()},currentWrite=ownerScope.platform==='win32'&&ownerScope.version==='6.0.64'&&!read;\n const readThemeProbe=()=>fixture.js(currentWrite?`(${polishThemeProbe.toString()})(${JSON.stringify(ownerScope)})`:`(${staticThemeProbe.toString()})()`);";
test('current643 READ uses the actual restored custom paint and rejects the original Source29 default probe route',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),A=require('./mouse/appearance.js'),{source,theme,oldTheme}=polishSourceFunctions(),{failure}=polishDiagnosticFunctions(),shared=fs.readFileSync(require.resolve('./mouse-631-smoke-helpers.cjs'),'utf8'),route=polishThemeRoute(source),select=shared.match(/const themeProbe=shellRegions\.length\?[^\n]+;/);
 assert.ok(select);const owner={platform:'win32',version:'6.0.64'};
 function routed(text,host){const renderer=vm.createContext(host.scope),context={process:{platform:'win32'},app:{getVersion:()=>owner.version},read:true,fixture:{js:async expression=>vm.runInContext(expression,renderer)},polishThemeProbe:theme,staticThemeProbe:oldTheme,polishRendererFailure:failure};return vm.runInNewContext('(()=>{'+text+'return{readThemeProbe};})()',context);}
 for(const color of ['light','dark']){
  const f=polishPaintHost(color),baseline=A.normalize(),values=new Map(),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};
  const write=A.update(baseline,{surfaces:f.appearance.surfaces},{storage,target:null});assert.equal(write.persisted,true);
  // Actual Appearance operations reproduce renderer-local persistence across
  // cleanup/restart. DOM/CSS geometry remains the explicit existing host.
  A.apply(baseline,null);const loaded=A.read(storage),restarted=A.update(loaded,A.normalize(baseline),{storage,target:null}).settings;
  assert.deepEqual(restarted.surfaces,write.settings.surfaces);assert.equal(restarted.paneMode,'rounded');assert.equal(restarted.whiteTone,55);
  f.appearance=restarted;f.scope.MouseTest.model.appearance=restarted;f.toolbar.style.backgroundColor=A.surfaceCSS(restarted.surfaces[color].top);
  const before=JSON.stringify({appearance:restarted,rectangles:f.nodes.map(e=>e.bounds),stored:[...values]});
  const old=routed(SOURCE29_THEME_ROUTE,f);await assert.rejects(old.readThemeProbe(),/Static theme button must be visible opaque chrome/);
  const current=routed(route,f),capture=vm.runInNewContext('(async()=>{'+select[0]+'return themeProbe;})',{shellRegions:[{}],shellThemeProbe:current.readThemeProbe,staticThemeProbe:oldTheme,js:async()=>{throw Error('Current READ fell back to the old shared probe');}});
  const observed=await capture();assert.equal(observed.selector,'.toolbar');assert.equal(observed.css,A.surfaceCSS(restarted.surfaces[color].top));assert.equal(observed.theme,color);assert.deepEqual(JSON.parse(JSON.stringify(observed.renderer)),owner);
  assert.equal(observed.hitCount,5);assert.equal(observed.bounds.width,16);assert.equal(observed.bounds.height,8);assert.ok(observed.bounds.x>f.strip.bounds.x+f.strip.bounds.width);
  assert.equal(before,JSON.stringify({appearance:restarted,rectangles:f.nodes.map(e=>e.bounds),stored:[...values]}));assert.equal(Object.hasOwn(f.scope,'__mouse643RendererFailure'),false);
 }
 for(const change of [f=>f.scope.MouseNative.version='6.0.63',f=>delete f.scope.MouseNative,f=>f.root.dataset.surfaceTop='default',f=>f.toolbar.style.backgroundColor='rgb(1, 2, 3)',f=>f.scope.document.elementFromPoint=()=>f.tabs[0]]){
  const f=polishPaintHost();change(f);await assert.rejects(routed(route,f).readThemeProbe(),/643 toolbar/);assert.equal(f.scope.__mouse643RendererFailure.diagnosticOnly,true);
 }
});


// Diagnostic-only renderer snapshots must preserve the original failure. The
// same installed functions run here with the existing controlled DOM host.
function polishDiagnosticFunctions(){
 const {source}=polishSourceFunctions(),vm=require('node:vm'),start=source.indexOf('function polishRendererFailure('),end=source.indexOf('\nfunction polishThemeProbe(',start);
 assert.ok(start>=0&&end>start);
 return{source,failure:vm.runInNewContext('('+source.slice(start,end)+')')};
}
test('current643 renderer failure diagnostics preserve success and the exact thrown capture error',()=>{
 const {failure}=polishDiagnosticFunctions(),{region}=polishSourceFunctions(),value={owned:'unchanged'},untouched=new Proxy({},{get(){throw Error('Success must not read diagnostic state');},set(){throw Error('Success must not write diagnostic state');}});
 let reads=0;assert.equal(failure('success',()=>{reads++;return value;},untouched),value);assert.equal(reads,1);
 const previous={diagnosticOnly:true,label:'previous'},scope={__mouse643RendererFailure:previous};assert.equal(failure('success',()=>17,scope),17);assert.equal(scope.__mouse643RendererFailure,previous);
 const f=polishPaintHost('light','square'),owner={platform:'win32',version:'6.0.64'};f.controls[0].bounds.y=-.5;
 for(const node of f.nodes){node.matches=()=>f.controls.includes(node);node.getAttribute=name=>name==='class'&&f.tabs.includes(node)?'tab-item':null;}
 let original;assert.throws(()=>failure('capture-region:.toolbar',()=>{try{return region('.toolbar',f.scope,owner);}catch(error){original=error;throw error;}},f.scope),error=>{assert.equal(error,original);assert.match(error.message,/clip a visible control/);return true;});
 const record=f.scope.__mouse643RendererFailure;assert.equal(record.schema,1);assert.equal(record.diagnosticOnly,true);assert.equal(record.label,'capture-region:.toolbar');
 assert.equal(record.error.name,original.name);assert.equal(record.error.message,original.message);assert.equal(record.error.stack,original.stack);assert.equal(record.error.truncated,false);
 assert.deepEqual(JSON.parse(JSON.stringify(record.renderer)),owner);assert.deepEqual(JSON.parse(JSON.stringify(record.viewport)),{width:1200,height:820});
 assert.deepEqual(JSON.parse(JSON.stringify(record.elements.toolbar.bounds)),f.toolbar.bounds);assert.deepEqual(JSON.parse(JSON.stringify(record.elements.strip.bounds)),f.strip.bounds);
 assert.equal(record.toolbarNodeCount,f.nodes.length);assert.equal(record.toolbarNodes.length,f.nodes.length);assert.equal(record.nodesTruncated,false);
 assert.ok(record.toolbarNodes.some(node=>node.control&&node.bounds.y===-.5));assert.equal(record.model.top.color,f.appearance.surfaces.light.top.color);
 for(const key of ['ok','pass','accepted','sourceAccepted','nativeVerified'])assert.equal(Object.hasOwn(record,key),false);
});
test('current643 renderer failure diagnostics keep bounded fields, nodes and escaped total bytes',()=>{
 const {failure}=polishDiagnosticFunctions(),f=polishPaintHost(),original=new Error('M'.repeat(5000));original.name='N'.repeat(160);original.stack='S'.repeat(14000);
 f.nodes.splice(0,f.nodes.length,...Array.from({length:100},(_,i)=>{const node=f.node('DIV','id'+i+'I'.repeat(200),{x:i,y:0,width:1,height:1},f.toolbar);node.getAttribute=()=> 'C'.repeat(300);for(const key of Object.keys(node.style))node.style[key]='V'.repeat(2048);return node;}));
 assert.throws(()=>failure('L'.repeat(140),()=>{throw original;},f.scope),error=>error===original);
 const record=f.scope.__mouse643RendererFailure;assert.equal(record.label.length,96);assert.equal(record.error.name.length,128);assert.equal(record.error.message.length,4096);assert.equal(record.error.stack.length,12288);assert.equal(record.error.truncated,true);
 assert.equal(record.toolbarNodeCount,100);assert.ok(record.toolbarNodes.length>0&&record.toolbarNodes.length<=64);assert.equal(record.nodesTruncated,true);
 for(const node of record.toolbarNodes){assert.ok(node.id.length<=96);assert.ok(node.className.length<=128);for(const text of Object.values(node.style))assert.ok(text.length<=256);}
 assert.ok(JSON.stringify(record).length<=98304);assert.equal(original.message.length,5000);assert.equal(original.stack.length,14000);
 const escaped=polishPaintHost(),huge=new Error('\u0000'.repeat(5000));huge.name='\u0000'.repeat(160);huge.stack='\u0000'.repeat(14000);
 assert.throws(()=>failure('\u0000'.repeat(140),()=>{throw huge;},escaped.scope),error=>error===huge);
 const compact=escaped.scope.__mouse643RendererFailure;assert.equal(compact.diagnosticOnly,true);assert.equal(compact.snapshotTruncated,true);assert.equal(compact.error.truncated,true);assert.ok(compact.serializedLength>98304);
 assert.ok(compact.error.name.length<=64&&compact.error.message.length<=1024&&compact.error.stack.length<=4096);assert.ok(JSON.stringify(compact).length<=98304);
 assert.deepEqual(JSON.parse(JSON.stringify(compact.renderer)),{platform:'win32',version:'6.0.64'});
});
test('current643 renderer failure diagnostics never mask an error when snapshot reads or storage fail',()=>{
 const {failure}=polishDiagnosticFunctions(),original=new Error('owned original failure'),unreadable={get document(){throw Error('DOM snapshot unavailable');}};
 assert.throws(()=>failure('theme-probe',()=>{throw original;},unreadable),error=>error===original);
 assert.equal(unreadable.__mouse643RendererFailure.error.message,original.message);assert.equal(unreadable.__mouse643RendererFailure.snapshotError,'DOM snapshot unavailable');
 const blocked=polishPaintHost().scope;Object.defineProperty(blocked,'__mouse643RendererFailure',{set(){throw Error('Diagnostic storage denied');}});
 assert.throws(()=>failure('theme-probe',()=>{throw original;},blocked),error=>error===original);
 const unreadableError={get name(){throw Error('Error properties unavailable');}},other=polishPaintHost().scope;
 assert.throws(()=>failure('theme-probe',()=>{throw unreadableError;},other),error=>error===unreadableError);assert.equal(Object.hasOwn(other,'__mouse643RendererFailure'),false);
 const child=polishPaintHost();child.tabs[0].getBoundingClientRect=()=>{throw Error('Individual rectangle unavailable');};
 assert.throws(()=>failure('capture-region:.toolbar',()=>{throw original;},child.scope),error=>error===original);
 assert.equal(child.scope.__mouse643RendererFailure.elements.active.snapshotError,'Individual rectangle unavailable');assert.equal(child.scope.__mouse643RendererFailure.error.message,original.message);
});
test('current643 renderer failure report readback keeps the original error, capture and phase deadline',async()=>{
 const {source}=polishDiagnosticFunctions(),vm=require('node:vm'),start=source.indexOf('}catch(cause){error=cause;facts.error='),end=source.indexOf('\n finally{',start);assert.ok(start>=0&&end>start);const body=source.slice(start,end);
 async function run({elapsed=100,budget=270000,marker=null,closed=false,rendererClosed=false,readError=null,ownerScope={platform:'win32',version:'6.0.64'}}={}){
  const original=Object.assign(new Error('Original executeJavaScript rejection'),{capture:{filename:'owned-original-capture.png'}}),calls=[],started=1000,context={original,ownerScope,budget,started,Date:{now:()=>started+elapsed},
   win:{isDestroyed:()=>closed,webContents:{isDestroyed:()=>rendererClosed,executeJavaScript:async expression=>{calls.push({kind:'read',expression});if(readError)throw readError;return marker;}}},
   bounded:async(promise,timeout,label)=>{calls.push({kind:'bounded',timeout,label});return promise;}};
  const result=await vm.runInNewContext('(async()=>{let error;const facts={stage:"native-theme-and-custom-header",captures:[]};try{throw original;'+body+'return{error,facts};})()',context);
  assert.equal(result.error,original);assert.equal(result.facts.error.message,original.message);assert.equal(result.facts.error.stack,original.stack);assert.equal(result.facts.error.stage,'native-theme-and-custom-header');assert.equal(result.facts.captures[0],original.capture);
  assert.equal(Object.hasOwn(result.facts,'ok'),false);return{...result,calls};
 }
 const marker={schema:1,diagnosticOnly:true,label:'capture-region:.toolbar'};
 for(const budget of [90000,270000])for(const remaining of [250,5000]){
  const result=await run({budget,elapsed:budget-remaining,marker});assert.equal(result.facts.rendererFailure,marker);assert.equal(result.calls[0].expression,'globalThis.__mouse643RendererFailure||null');assert.equal(result.calls[1].timeout,Math.min(1000,remaining));assert.equal(result.calls[1].label,'643 renderer failure diagnostic');
 }
 for(const input of [{elapsed:270000},{elapsed:270001},{closed:true},{rendererClosed:true}]){const result=await run(input);assert.equal(result.calls.length,0);assert.equal(result.facts.rendererFailure,null);assert.equal(result.facts.rendererFailureUnavailable,'original deadline elapsed or renderer closed');}
 const absent=await run();assert.equal(absent.facts.rendererFailure,null);
 const failed=await run({readError:new Error('R'.repeat(2000))});assert.equal(failed.facts.rendererFailure,null);assert.equal(failed.facts.rendererFailureReadError.message.length,1024);
 const legacy=await run({ownerScope:{platform:'darwin',version:'6.0.64'}});assert.equal(legacy.calls.length,0);assert.equal(Object.hasOwn(legacy.facts,'rendererFailure'),false);
});
