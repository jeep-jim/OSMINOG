'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {captureOwnClient,SOURCE}=require('./mouse-665-windows-window-capture.cjs');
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
 const vm=require('node:vm'),fs=require('node:fs'),{windowsControlsState,validateWindowsControls}=require('./mouse-665-windows-appearance-smoke.cjs').fixtures;
 const buttons=['quit','minimize','zoom'].map(action=>({dataset:{window:action},disabled:false,attributes:{'aria-label':action},getBoundingClientRect:()=>({width:46,height:30}),getAttribute(name){return this.attributes[name];},setAttribute(name,value){this.attributes[name]=value;}}));
 const controls={children:[...buttons],matches:()=>false,querySelector(selector){return buttons.find(button=>selector.includes('"'+button.dataset.window+'"'));},querySelectorAll(){return this.children;},append(button){this.children=this.children.filter(value=>value!==button);this.children.push(button);}};
 const hints=[{},{}],document={documentElement:{dataset:{}},querySelector(selector){return selector==='.traffic-space'?controls:selector==='.toolbar'?{append(value){assert.equal(value,controls);}}:{};},querySelectorAll(){return hints;}};
 const context={document,MouseNative:{platform:'win32',onChrome(){},chrome:async()=>({maximized:false})},getComputedStyle:()=>({display:'block',visibility:'visible',opacity:'1',color:'rgb(1,2,3)'})};
 vm.runInNewContext(fs.readFileSync(require.resolve('./mouse/windows-ui.js'),'utf8'),context);
 const observe=()=>JSON.parse(JSON.stringify(vm.runInNewContext('('+windowsControlsState.toString()+')()',context)));
 assert.deepEqual(validateWindowsControls(observe()).buttons.map(value=>value.action),['minimize','zoom','quit']);controls.children=[...buttons];assert.throws(()=>validateWindowsControls(observe()));
});

// Portable regression of the retained643 observer against the current65 layout.
// Its historical64 owner/version guards and Source28/29 counterexamples remain
// literal code tests; this does not turn any recorded64 capture into65 evidence.
function polishSourceFunctions(){
 const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require.resolve('./mouse-665-windows-retained-643-polish-smoke.cjs'),'utf8'),frames=fs.readFileSync(require.resolve('./mouse-smoke-frames.cjs'),'utf8');
 const extract=(text,start,end)=>{const a=text.indexOf(start),b=text.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return text.slice(a,b);};
 const theme=extract(source,'function polishThemeProbe(','\nfunction polishCaptureRegion('),region=extract(source,'function polishCaptureRegion(','\nfunction chromeReadback('),home=extract(source,'function polishHomeMark(','\nfunction schemeReadback(');
 // The exported function supplies its exact boundary even when shared helpers
 // are inserted after it. Keep executing the unchanged literal body in the VM.
 const oldTheme=Function.prototype.toString.call(require('./mouse-smoke-frames.cjs').staticThemeProbe);
 assert.ok(frames.includes(oldTheme),'Exported staticThemeProbe must be exact text from the current shared source');
 const canonical=vm.runInNewContext('('+extract(source,'function polishCanonicalReadback(','\nasync function polishCanonicalSnapshot(')+')'),oldProbe=vm.runInNewContext('('+oldTheme+')');
 const snapshot=vm.runInNewContext('('+extract(source,'async function polishCanonicalSnapshot(','\nfunction polishRestoredThemeProbe(')+')',{assert,polishCanonicalReadback:canonical});
 const restored=vm.runInNewContext('('+extract(source,'function polishRestoredThemeProbe(','\nmodule.exports=async ctx=>')+')',{polishCanonicalReadback:canonical,staticThemeProbe:oldProbe});
 return{source,theme:vm.runInNewContext('('+theme+')'),region:vm.runInNewContext('('+region+')'),home:vm.runInNewContext('('+home+')'),oldTheme:oldProbe,canonical,snapshot,restored};
}
function polishPaintHost(theme='light',mode='rounded'){
 const A=require('./mouse/appearance.js'),surfaces={light:{top:{mode:'solid',color:'#EACB92',endColor:'#EACB92',angle:0,opacity:100}},dark:{top:{mode:'solid',color:'#1D4B5C',endColor:'#1D4B5C',angle:0,opacity:100}}},appearance=A.normalize({surfaces,paneMode:mode}),y=mode==='square'?0:4,h=40-y*2;
 // This host models DOM rectangles and computed styles; actual native capture
 // remains in the installed fixture. Appearance supplies the real solid CSS.
 const base={display:'block',visibility:'visible',opacity:'1',filter:'none',backgroundColor:'rgba(0, 0, 0, 0)',backgroundImage:'none',boxShadow:'none',content:'none'};
 function node(tag,id,bounds,parent=null,style={}){return{tagName:tag,id,parentElement:parent,isConnected:true,bounds:{...bounds},style:{...base,...style},dataset:{},classList:{contains:()=>false},getBoundingClientRect(){const b=this.bounds;return{...b,left:b.x,top:b.y,right:b.x+b.width,bottom:b.y+b.height};},contains(other){for(let e=other;e;e=e.parentElement)if(e===this)return true;return false;},querySelectorAll(){return[];}};}
 const root=node('HTML','',{x:0,y:0,width:1200,height:820}),body=node('BODY','',{x:0,y:0,width:1200,height:820},root),toolbar=node('HEADER','',{x:0,y:0,width:1200,height:40},body,{backgroundColor:A.surfaceCSS(appearance.surfaces[theme].top)}),strip=node('DIV','tabstrip',{x:8,y,width:1066,height:h},toolbar);
 root.dataset={platform:'win32',theme,paneMode:mode,viewMode:'grid',surfaceTop:'custom',glassTop:'false'};body.classList={contains:()=>false};
 const tabs=[node('DIV','',{x:8,y,width:230,height:h},strip),node('DIV','',{x:239,y,width:230,height:h},strip)],title=node('BUTTON','',{x:52,y,width:186,height:h},tabs[0]),close=node('BUTTON','',{x:3,y,width:20,height:h},tabs[0]),traffic=node('DIV','traffic',{x:1074,y:4,width:126,height:32},toolbar),buttons=[0,1,2].map((v)=>node('BUTTON','window-'+v,{x:1077+v*40,y:4,width:40,height:32},traffic)),newTab=node('BUTTON','new-tab',{x:470,y:4,width:28,height:32},strip,{backgroundColor:'rgba(255, 255, 255, 0.16)'});
 tabs[0].style.backgroundImage='linear-gradient(180deg in srgb, rgb(240, 242, 247) 50%, rgba(0, 0, 0, 0) calc(100% - 1px))';tabs[0].classList.contains=name=>name==='active';
 const nodes=[strip,...tabs,title,close,traffic,...buttons,newTab],controls=[...tabs,title,close,...buttons,newTab],document={documentElement:root,body,querySelector(selector){return selector==='.toolbar'?toolbar:selector==='.toolbar #tabstrip'?strip:selector==='.traffic-space'?traffic:selector==='.toolbar #new-tab'?newTab:selector==='.toolbar #tabstrip .tab-item.active'?tabs[0]:null;},elementFromPoint(x,y){const hit=[...nodes].reverse().find(e=>e.style.display!=='none'&&e.style.visibility==='visible'&&e.style.pointerEvents!=='none'&&x>=e.bounds.x&&y>=e.bounds.y&&x<e.bounds.x+e.bounds.width&&y<e.bounds.y+e.bounds.height);return hit||toolbar;}};
 toolbar.querySelectorAll=selector=>selector==='*'?nodes:controls;traffic.querySelectorAll=()=>buttons;
 const scope={document,MouseNative:{platform:'win32',version:'6.0.65'},MouseTest:{model:{theme,appearance}},innerWidth:1200,innerHeight:820,getComputedStyle(e,pseudo){return pseudo?{...base,...(e.pseudo||{})}:e.style;}};
 const host={scope,root,body,toolbar,strip,tabs,newTab,controls,nodes,node,appearance};fitPolishPaintHost(host);return host;
}


function fitPolishPaintHost(host){
 const fs=require('node:fs'),vm=require('node:vm'),arrangement=fs.readFileSync(require.resolve('./mouse/mouse-613-ui.js'),'utf8'),css=fs.readFileSync(require.resolve('./mouse/mouse-613.css'),'utf8'),{tabstripAvailableWidth,tabstripFit,tabstripScrollPosition}=require('./mouse/mouse-613-ui.js'),start=arrangement.indexOf('  function fit(){'),end=arrangement.indexOf('\n  function refresh(){',start);
 assert.ok(start>=0&&end>start);assert.match(css,/\.toolbar #tabstrip\{flex:0 1 auto;min-width:0;/);assert.match(css,/\.toolbar #tabstrip \.tab-item\{flex:0 1 230px;min-width:var\(--mouse-tab-min-width,0px\);max-width:230px;/);
 const {toolbar,strip,tabs,newTab,scope}=host,frames=[],boundary=host.boundary??tabs.length;toolbar.clientWidth=toolbar.bounds.width;toolbar.style={...toolbar.style,paddingLeft:'8px',paddingRight:'126px',columnGap:'6px'};toolbar.children=host.nodes.filter(e=>e.parentElement===toolbar);host.nodes.find(e=>e.id==='traffic').style.position='absolute';
 strip.children=[...tabs.slice(0,boundary),newTab,...tabs.slice(boundary)];strip.scrollLeft=0;strip.querySelectorAll=selector=>selector==='.tab-item'?tabs:[];strip.style.setProperty=(name,value)=>strip.style[name]=value;Object.defineProperty(strip.style,'width',{configurable:true,get:()=>strip.bounds.width+'px',set:value=>strip.bounds.width=parseFloat(value)});
 const context={sizeFrame:0,fitSignature:'',strip,$:selector=>selector==='.toolbar'?toolbar:selector==='#new-tab'?newTab:null,N:scope.MouseNative,m:scope.MouseTest.model,getComputedStyle:scope.getComputedStyle,tabstripFit,tabstripScrollPosition,tabstripAvailableWidth:(...args)=>tabstripAvailableWidth(...args,scope.getComputedStyle),requestAnimationFrame(fn){frames.push(fn);return frames.length;}};
 vm.runInNewContext(arrangement.slice(start,end)+';fit();',context);assert.equal(frames.length,1);frames[0]();
 // Only CSS flex geometry is modeled here. The sizing callback and available
 // width calculation above are the literal shipped production functions.
 const gap=parseFloat(strip.style['--mouse-tab-gap']),minWidth=parseFloat(strip.style['--mouse-tab-min-width']),endSpace=parseFloat(strip.style['--mouse-tab-end-space']),width=Math.max(minWidth,Math.min(230,(strip.bounds.width-gap*tabs.length-newTab.bounds.width-endSpace)/tabs.length));let x=strip.bounds.x;
 for(const child of strip.children){child.bounds.x=x;if(child!==newTab)child.bounds.width=width;x+=child.bounds.width+gap;}
 return{stripWidth:strip.bounds.width,lastTabRight:tabs.at(-1).bounds.x+tabs.at(-1).bounds.width,contentRight:x-gap,gap,minWidth,endSpace,tabWidth:width,newTabWidth:newTab.bounds.width,singleWindow:strip.dataset.singleWindow,density:strip.dataset.density};
}

function restorePolishPaintHost(host,{oldStartup=false}={}){
 const fs=require('node:fs'),vm=require('node:vm'),A=require('./mouse/appearance.js'),model=host.scope.MouseTest.model,values=new Map([[A.KEY,JSON.stringify(model.appearance)]]),storage={getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};
 Object.assign(host.root.style,{getPropertyValue(key){return this[key]||'';},setProperty(key,value){this[key]=value;},removeProperty(key){delete this[key];}});
 host.root.dataset.private='false';model.privateMode=false;host.scope.MouseAppearance=A;
 const context={m:model,p:{appearance:{paneMode:'rounded',whiteTone:55}},MouseAppearance:{...A,update:(previous,changes,options)=>A.update(previous,changes,{...options,target:host.root,storage})}};
 const actual=fs.readFileSync(require.resolve('./mouse/browser.js'),'utf8').match(/if\(p\.appearance&&typeof p\.appearance==='object'\)m\.appearance=[^;]+;/)[0];
 // Exact pre-eb1 startup operand is the negative control. Real Appearance
 // merge/apply/storage code supplies the retained CUSTOM versus reset result.
 const code=oldStartup?actual.replace('MouseAppearance.update(MouseAppearance.DEFAULTS,','MouseAppearance.update(m.appearance,'):actual;
 if(oldStartup)assert.notEqual(code,actual);vm.runInNewContext(code,context);host.appearance=model.appearance;
 const css=fs.readFileSync(require.resolve('./mouse/browser.css'),'utf8'),rootRule=css.slice(css.indexOf(':root{')+6,css.indexOf('}',css.indexOf(':root{'))),panel=/--panel:(#[0-9a-f]{6})(?:;|$)/i.exec(rootRule)[1];
 const controls=fs.readFileSync(require.resolve('./mouse/mouse-621.css'),'utf8'),index=fs.readFileSync(require.resolve('./mouse/index.html'),'utf8');
 assert.match(controls,/:root\[data-theme\] \.toolbar #new-tab\{[^}]*background:var\(--panel\)!important/);assert.ok(index.includes('mouse-621.css'));
 // Computed CSS and rectangles are modeled, never a browser/pixel claim.
 // The new-tab control has the shipped root --panel only after default restore.
 if(!model.appearance.surfaces){const rgb=panel.slice(1).match(/../g).map(n=>parseInt(n,16));host.nodes.find(e=>e.id==='new-tab').style.backgroundColor='rgb('+rgb.join(', ')+')';}
 host.storage=storage;return host;
}

test('current65 Windows literal fit keeps classic tabs readable with the existing plus as their room boundary',()=>{
 const fs=require('node:fs'),css=fs.readFileSync(require.resolve('./mouse/mouse-613.css'),'utf8');
 assert.match(css,/\.toolbar #tabstrip\[data-single-window=true\]\{overflow-x:auto;overflow-y:hidden;/);assert.doesNotMatch(css,/data-room-gap/);
 for(const count of [13,100]){
  const f=polishPaintHost();f.scope.MouseTest.model.classicTabId='owned-selected';f.boundary=12;
  while(f.tabs.length<count){const tab=f.node('DIV','',{x:0,y:4,width:230,height:32},f.strip);f.tabs.push(tab);f.nodes.push(tab);f.controls.push(tab);}
  const fit=fitPolishPaintHost(f);assert.equal(fit.singleWindow,'true');assert.equal(fit.minWidth,28);assert.equal(fit.newTabWidth,28);assert.equal(fit.stripWidth,1066);assert.equal(fit.endSpace,1);assert.equal(f.strip.scrollLeft,0);assert.ok(fit.tabWidth>=28);assert.ok(fit.gap>0&&fit.gap<=4);
  assert.equal(f.strip.children[12],f.newTab);assert.ok(Math.abs(f.tabs[12].bounds.x-(f.tabs[11].bounds.x+f.tabs[11].bounds.width)-2*fit.gap-fit.newTabWidth)<1e-9);
  if(count===100){assert.equal(fit.tabWidth,28);assert.equal(fit.density,'icons');assert.ok(fit.lastTabRight>f.strip.bounds.x+fit.stripWidth,'Long classic lists retain icon widths and use the shipped horizontal scroll');}
  else{assert.equal(fit.density,'compact');assert.ok(Math.abs(fit.lastTabRight+fit.endSpace-f.strip.bounds.x-fit.stripWidth)<1e-9);}
 }
});

const SOURCE28_THEME_PROBE="function polishThemeProbe(ownerScope,scope=globalThis){\n if(!ownerScope||ownerScope.platform!=='win32'||ownerScope.version!=='6.0.64'||scope.MouseNative?.platform!==ownerScope.platform||scope.MouseNative?.version!==ownerScope.version)throw Error('643 toolbar paint requires the actual installed Windows64 owner and renderer');\n const doc=scope.document,root=doc.documentElement,theme=root.dataset.theme,top=scope.MouseTest?.model?.appearance?.surfaces?.[theme]?.top,expected=theme==='light'?'#EACB92':theme==='dark'?'#1D4B5C':null;\n if(root.dataset.platform!=='win32'||scope.MouseTest?.model?.theme!==theme||root.dataset.surfaceTop!=='custom'||root.dataset.glassTop==='true'||!expected||!top||top.mode!=='solid'||top.color!==expected||top.endColor!==expected||top.opacity!==100||top.angle!==0)throw Error('643 toolbar paint must be the unchanged current custom solid surface');\n const toolbar=doc.querySelector('.toolbar'),strip=doc.querySelector('.toolbar #tabstrip');\n if(!toolbar||!strip||strip.parentElement!==toolbar||!toolbar.isConnected||!strip.isConnected)throw Error('643 toolbar paint owner is missing');\n const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},valid=r=>Object.values(r).every(Number.isFinite)&&r.width>0&&r.height>0,inside=(a,b)=>a.x>=b.x&&a.y>=b.y&&a.x+a.width<=b.x+b.width&&a.y+a.height<=b.y+b.height,intersects=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;\n const elementBounds=rect(toolbar),stripBounds=rect(strip),viewport={x:0,y:0,width:scope.innerWidth,height:scope.innerHeight};\n if(!valid(elementBounds)||!valid(stripBounds)||!valid(viewport)||!inside(elementBounds,viewport)||!inside(stripBounds,elementBounds))throw Error('643 toolbar paint geometry is invalid');\n const ts=scope.getComputedStyle(toolbar),ss=scope.getComputedStyle(strip),alpha=css=>{const m=/^rgba?\\(\\s*(\\d+(?:\\.\\d+)?)\\s*,\\s*(\\d+(?:\\.\\d+)?)\\s*,\\s*(\\d+(?:\\.\\d+)?)(?:\\s*,\\s*(\\d+(?:\\.\\d+)?))?\\s*\\)$/i.exec(String(css));return m&&m.slice(1,4).every(v=>Number.isInteger(+v)&&+v>=0&&+v<=255)?{rgb:m.slice(1,4).map(Number),alpha:m[4]===undefined?1:+m[4]}:null;};\n const paint=alpha(ts.backgroundColor),transparent=alpha(ss.backgroundColor),rgb=expected.slice(1).match(/../g).map(v=>parseInt(v,16));\n if(!paint||paint.alpha!==1||!paint.rgb.every((v,i)=>v===rgb[i])||ts.backgroundImage!=='none'||!transparent||transparent.alpha!==0||ss.backgroundImage!=='none'||ss.boxShadow!=='none')throw Error('643 toolbar paint is not the measured opaque solid under a transparent strip');\n for(const e of [root,doc.body,toolbar,strip]){\n  const s=scope.getComputedStyle(e);if(s.display==='none'||s.visibility!=='visible'||Number(s.opacity)!==1||s.filter!=='none')throw Error('643 toolbar paint is hidden, filtered or translucent');\n }\n for(const e of [toolbar,strip])for(const pseudo of ['::before','::after']){const s=scope.getComputedStyle(e,pseudo);if(s.content!=='none'&&s.content!=='normal'&&s.display!=='none')throw Error('643 toolbar paint has a generated overlay');}\n const observed=[...toolbar.querySelectorAll('*')].filter(e=>e!==strip).map(e=>({e,bounds:rect(e),style:scope.getComputedStyle(e)})).filter(r=>valid(r.bounds)&&r.style.display!=='none'&&r.style.visibility==='visible'&&Number(r.style.opacity)>0);\n const inset=8,last=Math.max(stripBounds.x,...observed.filter(r=>strip.contains(r.e)).map(r=>r.bounds.x+r.bounds.width)),bounds={x:last+inset,y:stripBounds.y+(stripBounds.height-8)/2,width:16,height:8};\n if(!inside(bounds,{x:stripBounds.x+inset,y:stripBounds.y+4,width:stripBounds.width-inset*2,height:stripBounds.height-8})||observed.some(r=>intersects(r.bounds,bounds)))throw Error('643 toolbar has no unpainted owned gap');\n const points=[[bounds.x+.5,bounds.y+.5],[bounds.x+bounds.width-.5,bounds.y+.5],[bounds.x+.5,bounds.y+bounds.height-.5],[bounds.x+bounds.width-.5,bounds.y+bounds.height-.5],[bounds.x+bounds.width/2,bounds.y+bounds.height/2]];\n if(!points.every(([x,y])=>doc.elementFromPoint(x,y)===strip))throw Error('643 toolbar gap is covered or clipped');\n return{source:'computed opaque custom toolbar through its empty tab strip',selector:'.toolbar #tabstrip',theme,renderer:{platform:scope.MouseNative.platform,version:scope.MouseNative.version},surface:{...top},elementBounds,stripBounds,inset,bounds,css:ts.backgroundColor,hitCount:points.length,observed:observed.map(r=>({tag:r.e.tagName,id:r.e.id||'',bounds:r.bounds}))};\n}";

const SOURCE27_CAPTURE_REGION="function polishCaptureRegion(selector,scope=globalThis){\n const node=scope.document.querySelector(selector);if(!node)throw Error('643 capture region is missing: '+selector);\n const windows=scope.MouseNative?.platform==='win32'||scope.document.documentElement?.dataset?.platform==='win32';\n const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},box=rect(node),chrome=selector==='.toolbar'||selector==='.traffic-space',insetX=selector==='.toolbar'?(windows?2:8):selector==='.traffic-space'?(windows?3:6):2,insetY=windows&&selector==='.traffic-space'?0:2;\n if(!Object.values(box).every(Number.isFinite)||box.width<=insetX*2||box.height<=insetY*2)throw Error('643 capture region has invalid bounds');\n // Native Mac root corners have a12px mask. The observed pixel(3,3) is\n // exterior antialiasing, absent from the DOM readback. Keep the full controls\n // inside one measured rectangle; Windows retains all three full40x32 controls.\n // Reference/native pixel equality is identical on both platforms.\n const bounds={x:box.x+insetX,y:box.y+insetY,width:box.width-insetX*2,height:box.height-insetY*2},region={label:selector,bounds};\n if(chrome){\n  region.controls=[...node.querySelectorAll('button,input,select,.tab-item,.mouse-window-drag-handle')].map(e=>({e,bounds:rect(e),style:scope.getComputedStyle(e)})).filter(row=>row.bounds.width>0&&row.bounds.height>0&&row.style.display!=='none'&&row.style.visibility==='visible').map(({e,bounds})=>({tag:e.tagName,id:e.id||'',action:e.dataset?.window||e.dataset?.action||'',tab:e.dataset?.tab||'',bounds}));\n  if(!region.controls.length)throw Error('643 capture region has no visible controls');\n  for(const control of region.controls){const r=control.bounds;if(!Object.values(r).every(Number.isFinite)||r.x<bounds.x-.01||r.y<bounds.y-.01||r.x+r.width>bounds.x+bounds.width+.01||r.y+r.height>bounds.y+bounds.height+.01)throw Error('643 capture region would clip a visible control: '+(control.id||control.action||control.tag));}\n }\n return region;\n}";
test('current643 custom toolbar probe reads real appearance paint and rejects the original fading-tab witness',()=>{
 const {theme,oldTheme}=polishSourceFunctions(),fs=require('node:fs'),css=fs.readFileSync(require.resolve('./mouse/mac-workspace-polish.css'),'utf8'),appearanceCSS=fs.readFileSync(require.resolve('./mouse/appearance.css'),'utf8'),owner={platform:'win32',version:'6.0.65'};
 assert.match(css,/--mouse-active-tab-surface:var\(--bg\)/);assert.match(css,/\[data-surface-top=custom\] \.toolbar\{--mouse-active-tab-surface:var\(--panel\)\}/);assert.match(css,/background:linear-gradient\(180deg in srgb,var\(--mouse-active-tab-surface\) 50%,transparent calc\(100% - 1px\)\)!important/);assert.match(appearanceCSS,/:root\[data-surface-top=custom\] \.toolbar[\s\S]*?background:var\(--mouse-top-background\)!important/);
 for(const color of ['light','dark'])for(const mode of ['rounded','square']){
  const f=polishPaintHost(color,mode),before=JSON.stringify({appearance:f.appearance,toolbar:f.toolbar.bounds,strip:f.strip.bounds}),observed=theme(owner,f.scope);
  assert.equal(observed.css,require('./mouse/appearance.js').surfaceCSS(f.appearance.surfaces[color].top));assert.equal(observed.theme,color);assert.deepEqual(JSON.parse(JSON.stringify(observed.renderer)),owner);assert.equal(observed.hitCount,5);
  assert.equal(observed.bounds.width,16);assert.equal(observed.bounds.height,8);assert.ok(observed.bounds.x>f.tabs[1].bounds.x+f.tabs[1].bounds.width);assert.equal(before,JSON.stringify({appearance:f.appearance,toolbar:f.toolbar.bounds,strip:f.strip.bounds}));
  assert.throws(()=>oldTheme(f.scope),/Static theme button must be visible opaque chrome/);
 }
});
test('current643 finds actual toolbar space after the production tabstrip fit, preserving Source28 counterexample',()=>{
 const {theme}=polishSourceFunctions(),vm=require('node:vm'),old=vm.runInNewContext('('+SOURCE28_THEME_PROBE+')'),owner={platform:'win32',version:'6.0.65'};
 for(const color of ['light','dark'])for(const mode of ['rounded','square']){
  const f=polishPaintHost(color,mode),fit=fitPolishPaintHost(f),before=JSON.stringify({appearance:f.appearance,rectangles:f.nodes.map(e=>e.bounds)});
  assert.equal(fit.stripWidth,490);assert.equal(fit.gap,1);assert.equal(fit.contentRight,f.strip.bounds.x+f.strip.bounds.width);
  assert.throws(()=>old({platform:'win32',version:'6.0.64'},{...f.scope,MouseNative:{platform:'win32',version:'6.0.64'}}),/643 toolbar has no unpainted owned gap/);
  const actual=theme(owner,f.scope);assert.equal(actual.selector,'.toolbar');assert.equal(actual.bounds.x,fit.contentRight+8);assert.equal(actual.hitCount,5);assert.ok(actual.observed.some(e=>e.id==='tabstrip'));
  assert.equal(before,JSON.stringify({appearance:f.appearance,rectangles:f.nodes.map(e=>e.bounds)}));
 }
 const f=polishPaintHost(),first=theme(owner,f.scope),overlay=f.node('SVG','pointer-transparent',first.bounds,f.toolbar,{pointerEvents:'none'});f.nodes.push(overlay);const after=theme(owner,f.scope);assert.ok(after.bounds.x>=overlay.bounds.x+overlay.bounds.width+8);assert.equal(after.hitCount,5);
});
test('current643 opaque gap refuses foreign owners, stale/custom paint changes and even pointer-transparent overlays',()=>{
 const {theme}=polishSourceFunctions(),owner={platform:'win32',version:'6.0.65'};
 for(const bad of [null,{platform:'darwin',version:'6.0.65'},{platform:'win32',version:'6.0.63'}])assert.throws(()=>theme(bad,{get document(){throw Error('DOM accessed before scope validation');}}),/actual installed Windows65/);
 for(const bad of [{platform:'darwin',version:'6.0.65'},{platform:'win32',version:'6.0.63'},{}])assert.throws(()=>theme(owner,{MouseNative:bad,get document(){throw Error('DOM accessed before renderer validation');}}),/actual installed Windows65/);
 const cases=[
  f=>f.root.dataset.platform='darwin',f=>f.scope.MouseTest.model.theme='dark',f=>f.root.dataset.surfaceTop='default',f=>f.root.dataset.glassTop='true',
  f=>f.appearance.surfaces.light.top.mode='gradient',f=>f.appearance.surfaces.light.top.opacity=99,f=>f.appearance.surfaces.light.top.color='#1D4B5C',f=>f.appearance.surfaces.light.top.endColor='#000000',f=>f.appearance.surfaces.light.top.angle=1,
  f=>f.toolbar.style.backgroundColor='rgba(234, 203, 146, 0.5)',f=>f.toolbar.style.backgroundColor='rgb(29, 75, 92)',f=>f.toolbar.style.backgroundImage='linear-gradient(red, blue)',
  f=>f.strip.style.backgroundColor='rgb(0, 0, 0)',f=>f.strip.style.boxShadow='inset 0 0 20px red',f=>f.strip.style.filter='blur(1px)',f=>f.body.style.opacity='.5',f=>f.body.style.filter='blur(1px)',
  f=>f.toolbar.style.visibility='hidden',f=>f.strip.style.display='none',f=>f.toolbar.isConnected=false,f=>f.strip.parentElement=f.body,
  f=>f.toolbar.bounds.x=-1,f=>f.scope.innerWidth=100,f=>f.strip.bounds.width=1066,f=>f.strip.bounds.height=7,f=>f.strip.pseudo={content:'""',display:'block'},
  f=>f.nodes.push(f.node('SVG','painted-pointer-transparent',{x:503,y:16,width:571,height:8},f.toolbar,{pointerEvents:'none'})),f=>f.scope.document.elementFromPoint=()=>f.tabs[0]
 ];
 for(const change of cases){const f=polishPaintHost();change(f);assert.throws(()=>theme(owner,f.scope));}
});
test('current643 square/grid capture includes complete controls with the original rounding and legacy boundaries',()=>{
 const {region}=polishSourceFunctions(),vm=require('node:vm'),fs=require('node:fs'),old=vm.runInNewContext('('+SOURCE27_CAPTURE_REGION+')'),owner={platform:'win32',version:'6.0.65'},css=fs.readFileSync(require.resolve('./mouse/mac-workspace-polish.css'),'utf8'),refinements=fs.readFileSync(require.resolve('./mouse/refinements.css'),'utf8'),chrome=fs.readFileSync(require.resolve('./mouse-mac-chrome.cjs'),'utf8');
 assert.match(refinements,/body\{--chrome-inset:0px;grid-template-rows:calc\(40px \+ var\(--chrome-inset\)\)/);assert.match(css,/\[data-pane-mode=square\]\[data-view-mode=grid\] \.toolbar\{padding-top:var\(--chrome-inset\);padding-bottom:0;border-bottom:0!important\}/);assert.match(css,/\.toolbar #tabstrip\{align-self:stretch;height:auto;margin-block:0;padding-block:0;gap:var\(--mouse-tab-gap,1px\)\}/);assert.match(chrome,/inset:0/);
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
 const scope={MouseNative:{platform:'win32',version:'6.0.65'},MouseTest:{model},document:{documentElement:root,querySelector(selector){assert.equal(selector,'.pane.active .pane-icon .favicon.mouse-logo');return img;}},getComputedStyle(node){assert.equal(node,img);return{filter:img.filter};}};
 return{scope,img,root,model};
}
test('current643 home mark observes the shipped dark cascade and reproduces Source28 black-only rejection',()=>{
 const {home,source}=polishSourceFunctions(),owner={platform:'win32',version:'6.0.65'},vm=require('node:vm');
 for(const theme of ['light','dark']){
  const f=polishHomeHost(theme),row={homeMark:{src:f.img.src,filter:f.img.filter}},before=JSON.stringify({root:f.root,model:f.model,mark:row.homeMark}),original=()=>vm.runInNewContext('const row='+JSON.stringify(row)+";assert.deepEqual(row.homeMark,{src:'mouse-head.svg',filter:'none'});",{assert});
  if(theme==='dark')assert.throws(original,/invert\(1\)/);else assert.doesNotThrow(original);
  const result=JSON.parse(JSON.stringify(home(owner,theme,f.scope)));assert.deepEqual(result,{...row.homeMark,renderer:owner,theme});
  assert.equal(before,JSON.stringify({root:f.root,model:f.model,mark:{src:f.img.src,filter:f.img.filter}}));
 }
 assert.ok(source.includes('(${polishHomeMark.toString()})(${JSON.stringify(ownerScope)},${JSON.stringify(color)})'));
});
test('current643 home mark refuses mismatched owners, themes, private state and artwork while retaining legacy scope',()=>{
 const {home}=polishSourceFunctions(),owner={platform:'win32',version:'6.0.65'},changes=[
  f=>f.scope.MouseNative.platform='darwin',f=>f.scope.MouseNative.version='6.0.63',f=>delete f.scope.MouseNative,
  f=>f.root.dataset.platform='darwin',f=>f.root.dataset.theme='light',f=>f.model.theme='light',f=>f.root.dataset.private='true',f=>f.model.privateMode=true,
  f=>f.img.src='mouse-head-private.svg',f=>f.img.filter='none',f=>f.img.filter='invert(0.5)',f=>f.img.isConnected=false,f=>f.scope.document.querySelector=()=>null
 ];
 for(const change of changes){const f=polishHomeHost('dark');change(f);assert.throws(()=>home(owner,'dark',f.scope));}
 const f=polishHomeHost('dark');assert.throws(()=>home(owner,'system',f.scope));
 for(const other of [null,{platform:'win32',version:'6.0.63'},{platform:'darwin',version:'6.0.65'}]){
  assert.throws(()=>home(other,'dark',f.scope),/retained contract/);
  const legacy=polishHomeHost();assert.deepEqual(JSON.parse(JSON.stringify(home(other,'light',legacy.scope))),{src:'mouse-head.svg',filter:'none'});
 }
});
test('current643 owns phase-specific callbacks while shared631 keeps its original default and pixel checks',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),{source}=polishSourceFunctions(),shared=fs.readFileSync(require.resolve('./mouse-631-smoke-helpers.cjs'),'utf8'),route=source.match(/const ownerScope=\{platform:process\.platform,version:app\.getVersion\(\)\},currentWindows65=[^\n]+;\n(?:[^\n]*\n)*? const readThemeProbe=[^\n]+;/);
 assert.ok(route);const owner={platform:'win32',version:'6.0.65'};
 for(const [platform,version,read,expected] of [['win32','6.0.65',false,true],['win32','6.0.65',true,true],['darwin','6.0.65',false,false],['darwin','6.0.65',true,false],['win32','6.0.63',false,false],['win32','6.0.63',true,false]]){
  const calls=[],ctx={process:{platform},app:{getVersion:()=>version},read,fixture:{js:async expression=>{calls.push(expression);return expression;}},polishThemeProbe:function owned(){},polishRestoredThemeProbe:function restored(){},polishCanonicalReadback:function canonical(){},staticThemeProbe:function original(){}},run=vm.runInNewContext('(()=>{'+route[0]+'return{currentWindows65,readThemeProbe};})()',ctx);
  assert.equal(run.currentWindows65,expected);await run.readThemeProbe();assert.equal(calls.length,1);assert.equal(calls[0].includes('function owned'),expected&&!read);assert.equal(calls[0].includes('function restored'),expected&&read);assert.equal(calls[0].includes('function canonical'),expected&&read);if(expected)assert.ok(calls[0].includes(JSON.stringify(owner)));
 }
 const signature=shared.match(/async function captureContent\([^\n]+\)\{\n\s+if\(shellThemeProbe!==undefined\)[^\n]+;/);assert.ok(signature);
 const validate=vm.runInNewContext('('+signature[0]+'return true;})',{assert});for(const value of [null,{},false,1])await assert.rejects(validate('x',[],{shellThemeProbe:value}),/must be a function/);assert.equal(await validate('x',[],{}),true);
 const select=shared.match(/const themeProbe=shellRegions\.length\?[^\n]+;/);assert.ok(select);
 for(const callback of [undefined,async()=>({source:'actual-custom'})]){let calls=0;const pick=vm.runInNewContext('(async()=>{'+select[0]+'return themeProbe;})',{shellRegions:[{}],shellThemeProbe:callback,staticThemeProbe:function original(){},js:async()=>{calls++;return{source:'original'};}});const value=await pick();assert.equal(value.source,callback?'actual-custom':'original');assert.equal(calls,callback?0:1);}
 assert.match(source,/\.\.\.\(currentWindows65\?\{shellThemeProbe:readThemeProbe\}:\{\}\)/);assert.match(source,/probe=await readThemeProbe\(\),background=\{\.\.\.probe,\.\.\.cornerBackground\(probe\.css\)\}/);assert.match(shared,/background=themeProbe\?\{\.\.\.themeProbe,\.\.\.cornerBackground\(themeProbe\.css\)\}:null/);
 assert.match(shared,/nativeStaticFrameMatch\(/);assert.match(source,/nativeStaticFrameMatch\(/);
});
test('current643 capture preserves the old custom-paint counterexample and binds restored canonical appearance before native acquisition',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),parts=polishSourceFunctions(),shared=fs.readFileSync(require.resolve('./mouse-631-smoke-helpers.cjs'),'utf8'),corners=fs.readFileSync(require.resolve('./mouse-628-ui-smoke.cjs'),'utf8');
 const extract=(text,start,end)=>{const a=text.indexOf(start),b=text.indexOf(end,a+start.length);assert.ok(a>=0&&b>a);return text.slice(a,b);};
 const route=parts.source.match(/const ownerScope=\{platform:process\.platform,version:app\.getVersion\(\)\},currentWindows65=[^\n]+;\n(?:[^\n]*\n)*? const readThemeProbe=[^\n]+;/)[0];
 const capture=extract(parts.source,' async function capture(','\n async function drag('),restart=parts.source.match(/facts\.restart\.capture=await capture\('restored','\.toolbar',records\);/)[0];
 const prefix=extract(shared,' async function captureContent(','  const attempts=[],begin=performance.now();');
 const containsRect=vm.runInNewContext('('+extract(shared,'function containsRect(','\nfunction fixtureWindowBounds(')+')');
 const cornerBackground=vm.runInNewContext('('+extract(corners,'function cornerBackground(','\n// Current Windows64')+')',{assert});
 // Exact pre-tone route from da5d: the historical Source29 variant adds !read.
 const priorRoute="const ownerScope={platform:process.platform,version:app.getVersion()},currentWindows65=ownerScope.platform==='win32'&&ownerScope.version==='6.0.65';\n const readThemeProbe=()=>fixture.js(currentWindows65?`(${polishThemeProbe.toString()})(${JSON.stringify(ownerScope)})`:`(${staticThemeProbe.toString()})()`);";
 function host({read=true,originalPhaseScope=false,canonical=false,oldStartup=false,change}={}){
  const paint=polishPaintHost('light','rounded'),records=[0,1].map(index=>({id:'page-'+index,index,before:{identity:'owned-'+index}})),facts={captures:[],restart:{}},calls={parked:0,boundary:0,saved:0};
  if(canonical)restorePolishPaintHost(paint,{oldStartup});
  change?.(paint);assert.equal(paint.strip.bounds.width,490);
  const js=async expression=>vm.runInNewContext(expression,paint.scope),checkpoint=Error('Portable test stops before actual native acquisition');
  const sharedContext={assert,process:{platform:'win32'},globalCapture:{permission:()=> 'not-required'},win:{getContentBounds:()=>({x:0,y:0,width:1200,height:820}),getBounds:()=>({})},screen:{getDisplayMatching:()=>({workArea:{x:0,y:0,width:1200,height:820}})},geometry:{},
   nativeState:()=>({visible:true,parentVisible:true,cachedVisible:true,attached:true}),recordGeometry:async()=>({fixture:true}),containsRect,
   pageJS:async record=>({index:record.index,identity:record.before.identity,regions:[]}),parkPointerForShellCapture:async()=>{calls.parked++;return{fixture:true};},js,staticThemeProbe:parts.oldTheme,cornerBackground,
   stopBeforeAcquisition(value){calls.boundary++;checkpoint.observed=value;return checkpoint;}};
  // Execute the original shared code through its selected theme/material
  // boundary. Do not create a synthetic screenshot or a passing native receipt.
  const captureContent=vm.runInNewContext('('+prefix+'throw stopBeforeAcquisition({filename,records,shellWindowCapture,shellRegions,background});\n })',sharedContext);
  const context={assert,process:{platform:'win32',pid:730},app:{getVersion:()=> '6.0.65'},read,records,facts,
   fixture:{js,frame:async()=>{},captureContent},polishThemeProbe:parts.theme,polishRestoredThemeProbe:parts.restored,polishCanonicalReadback:parts.canonical,polishCaptureRegion:parts.region,staticThemeProbe:parts.oldTheme,save:async()=>{calls.saved++;}};
  // Restore Source29's exact phase predicate as the negative control. The
  // measured DOM, real fit() and capture/shared callback code stay identical.
  const selected=originalPhaseScope?priorRoute.replace("version==='6.0.65';","version==='6.0.65'&&!read;"):route;
  if(originalPhaseScope)assert.notEqual(selected,route);
  return{paint,records,facts,calls,checkpoint,run:()=>vm.runInNewContext('(async()=>{'+selected+'\n'+capture+'\n'+restart+'})()',context)};
 }
 const originalRead=host({originalPhaseScope:true});await assert.rejects(originalRead.run(),/Static theme button must be visible opaque chrome/);assert.equal(originalRead.calls.boundary,0);assert.equal(originalRead.calls.parked,1);
 for(const options of [{read:false,originalPhaseScope:true},{read:false},{read:true,canonical:true}]){
  const f=host(options),before=JSON.stringify({appearance:f.paint.appearance,rectangles:f.paint.nodes.map(e=>e.bounds)});
  await assert.rejects(f.run(),error=>{assert.equal(error,f.checkpoint);return true;});
  const value=f.checkpoint.observed;assert.equal(value.filename,'mouse-643-restored.png');assert.equal(value.records,f.records);assert.equal(value.shellWindowCapture,true);assert.equal(value.shellRegions[0].label,'.toolbar');
  assert.equal(value.background.source,options.canonical?'computed opaque toolbar button':'computed opaque custom toolbar between its fitted controls');assert.equal(value.background.theme,'light');
  if(options.canonical){assert.deepEqual(JSON.parse(JSON.stringify(value.background.canonicalAppearance)),{paneMode:'rounded',whiteTone:55});assert.equal(value.background.selector,'.toolbar #new-tab');}
  else{assert.equal(value.background.bounds.x,f.paint.strip.bounds.x+f.paint.strip.bounds.width+8);assert.equal(value.background.hitCount,5);}
  assert.deepEqual(JSON.parse(JSON.stringify(value.background.rgb)),options.canonical?[255,255,255]:[234,203,146]);assert.deepEqual(JSON.parse(JSON.stringify(value.background.renderer)),{platform:'win32',version:'6.0.65'});
  assert.equal(f.calls.boundary,1);assert.equal(f.calls.parked,1);assert.equal(f.calls.saved,0);assert.equal(f.facts.captures.length,0);assert.equal(f.facts.restart.capture,undefined);
  assert.equal(before,JSON.stringify({appearance:f.paint.appearance,rectangles:f.paint.nodes.map(e=>e.bounds)}));
 }
 for(const options of [{read:true},{read:true,canonical:true,oldStartup:true},...[
  f=>f.scope.MouseNative.version='6.0.63',f=>f.root.dataset.surfaceTop='default',f=>f.toolbar.style.backgroundColor='rgb(0, 0, 0)'
 ].map(change=>({read:false,change})),...[
  f=>f.scope.MouseNative.version='6.0.63',f=>f.scope.MouseTest.model.appearance.whiteTone=56,f=>f.nodes.find(e=>e.id==='new-tab').style.backgroundColor='rgba(255, 255, 255, 0.5)'
 ].map(change=>({read:true,canonical:true,change}))]){
  const f=host(options);await assert.rejects(f.run(),error=>{assert.notEqual(error,f.checkpoint);return true;});assert.equal(f.calls.boundary,0);assert.equal(f.facts.captures.length,0);
 }
});

test('current643 canonical snapshots reject stale cache, profile changes and foreign renderer before restart capture',async()=>{
 const vm=require('node:vm'),parts=polishSourceFunctions(),owner={platform:'win32',version:'6.0.65'},copy=value=>JSON.parse(JSON.stringify(value));
 async function observe(host,stored){
  if(arguments.length===1)stored={paneMode:'rounded',whiteTone:55};
  let settled=false,gets=0;const store={queue:Promise.resolve().then(()=>{settled=true;}),async get(key){assert.equal(key,'mouseAppearance');assert.equal(settled,true);gets++;return{mouseAppearance:stored};}};
  const value=await parts.snapshot(async expression=>copy(vm.runInNewContext(expression,host.scope)),store,owner);assert.equal(gets,1);return copy(value);
 }
 const f=restorePolishPaintHost(polishPaintHost()),expected={renderer:owner,theme:'light',privateMode:false,appearance:{paneMode:'rounded',whiteTone:55},nativeAppearance:{paneMode:'rounded',whiteTone:55}},before=await observe(f);
 assert.deepEqual(before,expected);assert.deepEqual(JSON.parse(f.storage.getItem('mouseAppearance')),expected.appearance);
 const readLine=parts.source.match(/  if\(read&&currentWindows65\)\{facts\.restart\.canonicalAppearance=[^\n]+/)[0],finalLine=parts.source.match(/if\(currentWindows65\)\{const restored=facts\.write\.canonicalAppearance;[^}]+\}/)[0];
 assert.ok(parts.source.indexOf(readLine)<parts.source.indexOf("fixture=await createFixture"),'cold read is measured before createFixture saves any renderer state');
 const record={write:{canonicalAppearance:{before}},restart:{}},js=async expression=>copy(vm.runInNewContext(expression,f.scope)),store={queue:Promise.resolve(),get:async()=>({mouseAppearance:copy(expected.appearance)})};
 const context={assert,read:true,currentWindows65:true,ownerScope:owner,facts:record,polishCanonicalSnapshot:async(...args)=>copy(await parts.snapshot(...args)),win:{webContents:{executeJavaScript:js}},fixture:{js},store};
 await vm.runInNewContext('(async()=>{'+finalLine+'})()',context);assert.deepEqual(copy(record.write.canonicalAppearance.after),before);
 await vm.runInNewContext('(async()=>{'+readLine+'})()',context);assert.deepEqual(copy(record.restart.canonicalAppearance),before);
 record.write.canonicalAppearance.after.appearance.whiteTone=56;await assert.rejects(vm.runInNewContext('(async()=>{'+readLine+'})()',context),/saved canonical baseline/);
 const mutations=[
  f=>f.scope.MouseNative.platform='darwin',f=>f.scope.MouseNative.version='6.0.64',f=>delete f.scope.MouseNative,
  f=>f.root.dataset.platform='darwin',f=>f.root.dataset.theme='dark',f=>f.scope.MouseTest.model.theme='dark',
  f=>f.root.dataset.private='true',f=>f.scope.MouseTest.model.privateMode=true,
  f=>f.scope.MouseTest.model.appearance.paneMode='square',f=>f.scope.MouseTest.model.appearance.whiteTone=56,
  f=>f.scope.MouseTest.model.appearance.whiteTone='55',f=>f.scope.MouseTest.model.appearance.themeTones={},
  f=>f.scope.MouseTest.model.appearance.surfaces={},f=>f.root.dataset.surfaceTop='custom',f=>f.root.dataset.glassTop='true'
 ];
 for(const mutate of mutations){const host=restorePolishPaintHost(polishPaintHost());mutate(host);await assert.rejects(observe(host));}
 for(const stored of [undefined,null,{paneMode:'rounded',whiteTone:56},{paneMode:'rounded',whiteTone:55,surfaces:{}},{paneMode:'square',whiteTone:55}])await assert.rejects(observe(restorePolishPaintHost(polishPaintHost()),stored));
 const stale=restorePolishPaintHost(polishPaintHost(),{oldStartup:true});assert.ok(stale.appearance.surfaces);await assert.rejects(observe(stale),/canonical appearance was not restored/);
 for(const foreign of [null,{platform:'darwin',version:'6.0.65'},{platform:'win32',version:'6.0.64'}])assert.throws(()=>parts.canonical(foreign,f.scope),/actual ordinary Windows65/);
});
