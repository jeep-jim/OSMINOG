'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const rendererPlatform=process.env.MOUSE_UI_PLATFORM||'darwin';assert.ok(['darwin','win32'].includes(rendererPlatform),'unsupported renderer fixture platform');
const A=require('./mouse/appearance.js'),R=require('./mouse/room-surface.js');
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} != ${b}`);
function interpolate(stops,position){
 const right=stops.findIndex(stop=>stop.offset>=position),b=stops[Math.max(0,right)],a=stops[Math.max(0,right-1)];
 const t=b.offset===a.offset?0:(position-a.offset)/(b.offset-a.offset),alpha=a.rgba[3]*(1-t)+b.rgba[3]*t;
 return[...a.rgba.slice(0,3).map((v,i)=>alpha?(v*a.rgba[3]*(1-t)+b.rgba[i]*b.rgba[3]*t)/alpha:0),alpha];
}
// Independent geometry oracle: project all four footer corners and locate the
// sampled pixel between the extreme projections, then blend premultiplied sRGB.
function oracle(paint,width,height,x,y){
 const angle=paint.angle*Math.PI/180,vector=[Math.sin(angle),-Math.cos(angle)];
 const corners=[[0,0],[width,0],[0,height],[width,height]].map(([a,b])=>a*vector[0]+b*vector[1]);
 const low=Math.min(...corners),high=Math.max(...corners),t=Math.max(0,Math.min(1,(x*vector[0]+y*vector[1]-low)/(high-low)));
 const alpha=(1-t)*paint.start[3]+t*paint.end[3],channels=[0,1,2].map(i=>(1-t)*paint.start[i]*paint.start[3]+t*paint.end[i]*paint.end[3]);
 return paint.base?[...channels.map((v,i)=>v+paint.base[i]*(1-alpha)),1]:[...channels.map(v=>alpha?v/alpha:0),alpha];
}
test('drawer reproduces the complete first footer pixel row across angle, alpha, DPR and off-center widths',()=>{
 for(const angle of [0,1,35,90,135,179,180,225,270,315,359])for(const opacity of [0,.17,.72,1])for(const dpr of [1,1.25,2])for(const base of [null,[16,21,30]]){
  const paint={angle,start:[225,19,85,opacity],end:[13,177,246,opacity*.7],base};
  const footer={left:12,top:772,width:1100,height:28},drawer={left:183,width:617},edge=R.topEdge(paint,footer,drawer,dpr);
  for(const portion of [0,.1,.5,.9,1]){
   const expected=oracle(paint,footer.width,footer.height,drawer.left-footer.left+drawer.width*portion,edge.y),actual=interpolate(edge.stops,portion);
   actual.forEach((value,i)=>near(value,expected[i]));
  }
 }
 const horizontal=R.topEdge({angle:90,start:[255,0,0,1],end:[0,0,255,1],base:null},{left:0,top:772,width:1000,height:28},{left:200,width:600});
 assert.deepEqual(horizontal.stops.map(stop=>stop.rgba.map(Math.round)),[[204,0,51,1],[51,0,204,1]],'A horizontal gradient must not collapse to one average color');
});
test('footer and drawer share exact default and custom color/opacity definitions including glass tint',()=>{
 const normal=R.canonicalPaint(A,{},'dark',{bg:'#010203',panel:'#102030'});
 assert.deepEqual(normal,{angle:180,start:[16,32,48,.92],end:[1,2,3,.94],base:[1,2,3]});
 const settings={surfaces:{dark:{bottom:{mode:'solid',color:'#1A2B3C',endColor:'#EEFFAA',angle:71,opacity:37}}}};
 const solid=R.canonicalPaint(A,settings,'dark',{bg:'#010203',panel:'#102030'});
 assert.deepEqual(solid.start,[26,43,60,.37]);assert.deepEqual(solid.start,solid.end);assert.equal(solid.angle,180);
 const glass=R.canonicalPaint(A,settings,'dark',{bg:'#010203',panel:'#102030',glass:true});
 assert.equal(glass.base,null);near(glass.start[3],.37*.72);assert.deepEqual(glass.start,glass.end);
 const css=R.footerCSS(solid);assert.match(css.image,/^linear-gradient\(180deg in srgb, rgba\(/);assert.equal(css.base,'rgb(1, 2, 3)');
 settings.surfaces.dark.bottom.mode='gradient';const gradient=R.canonicalPaint(A,settings,'dark',{glass:true});assert.equal(gradient.angle,71);assert.deepEqual(gradient.end.slice(0,3),[238,255,170]);
});
test('default Mac bars join the complete workspace edge across gradient angle, alpha and display scale',()=>{
 const workspace={left:12.25,top:49.2,width:831.5,height:481.2},bounds={left:0,width:900},base=[11,22,33];
 for(const theme of ['light','dark'])for(const angle of [0,37,90,180,233,270])for(const opacity of [0,37,100])for(const dpr of [1,1.25,2])for(const name of ['top','bottom']){
  const surface={mode:'gradient',color:'#E11355',endColor:'#0DB1F6',angle,opacity},settings={surfaces:{[theme]:{workspace:surface}}};
  const paint=A.defaultChromePaint(settings,theme,name,{bg:'#0B1621',workspace,bounds,dpr});
  const y=name==='top'?(Math.ceil(workspace.top*dpr-1e-7)+.5)/dpr-workspace.top:(Math.ceil((workspace.top+workspace.height)*dpr-1e-7)-.5)/dpr-workspace.top;
  const original={angle,start:[225,19,85,opacity/100],end:[13,177,246,opacity/100],base};
  assert.equal(paint.angle,name==='top'?180:0);assert.equal(paint.start[3],1);
  for(const portion of [0,.06,.5,.94,1]){
   const expected=oracle(original,workspace.width,workspace.height,bounds.left+bounds.width*portion-workspace.left,y),actual=interpolate(paint.edge,portion);
   actual.forEach((value,i)=>near(value,expected[i]));
  }
 }
 const light=A.defaultChromePaint({},'light','top');assert.deepEqual(light.start,[255,255,255,1]);assert.deepEqual(light.edge[0].rgba,[216,216,216,1]);
 const dark=R.canonicalPaint(A,{},'dark',{platform:'darwin'});assert.equal(dark.angle,0);assert.deepEqual(dark.start,[25,33,46,1]);assert.deepEqual(dark.edge[0].rgba,[53,67,87,1]);
 assert.equal(R.footerCSS(dark).image,A.defaultChromeCSS(dark),'The footer and header share the same layered paint definition');
});

// The computed strings below are the actual neutral Windows64 contract from
// the shipped renderer. Native fullscreen and OS PNGs remain separate gates.
function windowsFocusedFixture(theme='light',headerHeight=40,footerHeight=28){
 const vm=require('node:vm'),fs=require('node:fs'),path=require('node:path'),file=process.env.MOUSE_634_FOCUSED_TEST_SOURCE||path.join(__dirname,'mouse-634-focused-chrome-smoke.cjs'),ownedRequire=require('node:module').createRequire(file),module={exports:{}};
 // Evaluate the real passive observer/assertion with unavailable native-only
 // dependencies isolated. No Electron runtime or native input is simulated.
 Function('require','module','exports',fs.readFileSync(file,'utf8'))(id=>id.startsWith('node:')||id==='./mouse-634-chrome-reference.cjs'||id==='./mouse-smoke-seam-palette.cjs'?ownedRequire(id):{},module,module.exports);const api=module.exports;
 const outer=theme==='light'?'255, 255, 255':'25, 33, 46',edge=theme==='light'?'216, 216, 216':'53, 67, 87',base=theme==='light'?'243, 245, 249':'16, 21, 30';
 const layer='rgb('+outer+') 1px, rgba('+outer+', 0) calc(100% - 1px)), linear-gradient(90deg, rgb('+edge+') 0%, rgb('+edge+') 100%)';
 const styles={header:{backgroundImage:'linear-gradient('+layer,backgroundColor:'rgb('+base+')',backdropFilter:'none',opacity:'1'},footer:{backgroundImage:'linear-gradient(0deg, '+layer,backgroundColor:'rgb('+base+')',backdropFilter:'none',opacity:'1'}};
 const rect=(x,y,width,height)=>({x,y,width,height,right:x+width,bottom:y+height}),node=(id,tagName,bounds)=>({id,tagName,getBoundingClientRect:()=>bounds,querySelectorAll:()=>[]});
 const header=node('toolbar','HEADER',rect(0,0,1200,headerHeight)),footer=node('statusbar','FOOTER',rect(0,800-footerHeight,1200,footerHeight)),workspace=node('workspace','MAIN',rect(0,headerHeight,1200,800-headerHeight-footerHeight)),scrim=node('mouse-dock-scrim','DIV',rect(0,0,1200,800-footerHeight)),tray={id:'desktop-tray',open:false,dataset:{motion:'closed'}},flow=node('flow','svg',rect(30,4,250,headerHeight-4));
 scrim.hidden=true;header.querySelectorAll=()=>[flow];
 const nodes={'.toolbar':header,'#statusbar':footer,'#workspace':workspace,'#mouse-dock-scrim':scrim,'#desktop-tray':tray};
 const document={querySelector:selector=>nodes[selector]||null,elementFromPoint:(x,y)=>tray.open?tray:y<headerHeight?header:footer};
 const getComputedStyle=node=>node===header?styles.header:node===footer?styles.footer:node===flow?{display:'block',visibility:'visible',opacity:'1'}:node===workspace?{paddingTop:'6px',paddingBottom:'6px',paddingLeft:'0px',paddingRight:'0px'}:node===scrim?{opacity:tray.open?'0.24':'0',backgroundColor:'rgb(0, 0, 0)'}:{content:'none'};
 const scope={platform:'win32',version:'6.0.64'},context={document,getComputedStyle,MouseTest:{model:{theme,slots:{}},progressUI:{panels:()=>[]}}};
 const read=(reference=null,selectedScope=scope)=>JSON.parse(JSON.stringify(vm.runInNewContext('('+api.focusedChromeReadback.toString()+')(reference,scope)',{...context,reference,scope:selectedScope})));
 return{api,scope,read,styles,tray,outer,edge,base};
}

test('Windows64 focused chrome follows actual opposite production ramps at both exposed levels',()=>{
 for(const theme of ['light','dark'])for(const [headerHeight,footerHeight]of [[40,28],[48,40],[60,24]]){
  const f=windowsFocusedFixture(theme,headerHeight,footerHeight),top=A.defaultChromePaint({},theme,'top'),bottom=R.canonicalPaint(A,{},theme,{platform:'win32'});
  const raw=angle=>'linear-gradient('+angle+'deg in srgb, rgba('+f.outer+', 1) 1px, rgba('+f.outer+', 0) calc(100% - 1px)), linear-gradient(90deg in srgb, rgba('+f.edge+', 1) 0%, rgba('+f.edge+', 1) 100%)';
  assert.equal(A.defaultChromeCSS(top),raw(180));assert.equal(R.footerCSS(bottom).image,raw(0));
  const actual=f.read();f.api.assertChromeSurfaces(actual,f.scope);assert.equal(actual.chromeContract,'windows64-default-workspace-edges');
  assert.deepEqual(actual.header.points.map(row=>row.fraction),[.1,.9]);assert.deepEqual(actual.footer.points.map(row=>row.fraction),[.1,.9]);
  for(const [index,p]of [.1,.9].entries()){
   const header=actual.header.points[index],footer=actual.footer.points[index];
   near((header.point.y-actual.header.bounds.y-1)/(headerHeight-2),p);
   near((footerHeight-1-(footer.point.y-actual.footer.bounds.y))/(footerHeight-2),p);
   assert.ok(header.point.x>282,'A painted pointer-events:none tab remains excluded');
   const channels=f.outer.split(', ').map(Number),workspace=f.edge.split(', ').map(Number),pixel=(which,row)=>{
    const bounds=actual[which].bounds,y=Math.floor(row.point.y)+.5-bounds.y;
    const alpha=Math.max(0,Math.min(1,(which==='header'?bounds.height-1-y:y-1)/(bounds.height-2)));
    return channels.map((channel,i)=>Math.round(alpha*channel+(1-alpha)*workspace[i]));
   };
   const a=pixel('header',header),b=pixel('footer',footer);assert.ok(Math.max(...a.map((value,i)=>Math.abs(value-b[i])))<=2);
   const oldA=pixel('header',{point:{y:actual.header.bounds.y+headerHeight*p}}),oldB=pixel('footer',{point:{y:actual.footer.bounds.y+footerHeight*p}});
   assert.ok(Math.max(...oldA.map((value,i)=>Math.abs(value-oldB[i])))>6,'Old same-height pairs must fail the unchanged native tolerance');
  }
 }
});

test('Windows64 focused chrome refuses reversed paint, custom edges and stale geometric references',()=>{
 for(const change of [
  value=>{value.footer.backgroundImage=value.header.backgroundImage;},
  value=>{value.header.backgroundImage=value.footer.backgroundImage;},
  value=>{value.footer.backgroundImage=value.footer.backgroundImage.replace('216, 216, 216','215, 216, 216');},
  value=>{value.header.backgroundImage=value.header.backgroundImage.replace(' 1px',' 2px');},
  value=>{value.header.backgroundColor='rgba(243, 245, 249, 0.9)';},
  value=>{value.footer.backdropFilter='blur(12px)';},
  value=>{value.footer.opacity='.9';},
  value=>{value.footer.points[0].point.y=value.footer.bounds.y+value.footer.bounds.height*.1;},
  value=>{value.header.points.pop();},
  value=>{delete value.chromeContract;},
 ]){
  const f=windowsFocusedFixture(),value=f.read();change(value);assert.throws(()=>f.api.assertChromeSurfaces(value,f.scope));
 }
 const f=windowsFocusedFixture(),value=f.read(),custom={surfaces:{light:{workspace:{mode:'gradient',color:'#91B8C4',endColor:'#CC9C8E',angle:37,opacity:63}}}};
 assert.notEqual(A.defaultChromePaint(custom,'light','top').edge[0].rgba.join(),A.defaultChromePaint({},'light','top').edge[0].rgba.join());
 value.footer.backgroundImage=value.footer.backgroundImage.replaceAll('216, 216, 216','181, 207, 216');assert.throws(()=>f.api.assertChromeSurfaces(value,f.scope));
});

test('Windows64 focused Nora retains pre-modal directional points while legacy routes retain their old geometry',()=>{
 const f=windowsFocusedFixture(),before=f.read();f.tray.open=true;f.tray.dataset.motion='open';
 const reference={name:'ai-restored-light',header:before.header,footer:before.footer},opened=f.read(reference);f.api.assertChromeSurfaces(opened,f.scope);
 for(const name of ['header','footer'])assert.deepEqual(opened[name].points,before[name].points.map(row=>({...row,actualModalHit:'desktop-tray'})));
 f.styles.footer.backgroundImage='none';assert.throws(()=>f.read(reference),/changed the measured underlying chrome/);
 for(const scope of [{platform:'darwin',version:'6.0.64'},{platform:'win32',version:'6.0.56'},{platform:'win32',version:'6.0.64-beta'},null]){
  const old=windowsFocusedFixture();old.styles.footer.backgroundImage=old.styles.header.backgroundImage;
  const value=old.read(null,scope);old.api.assertChromeSurfaces(value,scope);assert.equal(value.chromeContract,undefined);
  for(const name of ['header','footer'])for(const row of value[name].points)assert.equal(row.point.y,value[name].bounds.y+value[name].bounds.height*row.fraction);
 }
});

test('Nora continues the exact spatial default footer edge without replacing explicit bars or glass',()=>{
 const workspace={left:0,top:48,width:1000,height:724},footer={left:0,top:772,width:1000,height:28},drawer={left:183,width:617};
 const settings={surfaces:{light:{workspace:{mode:'gradient',color:'#F01020',endColor:'#1030E0',angle:90,opacity:63}}}};
 for(const dpr of [1,2]){
  const paint=R.canonicalPaint(A,settings,'light',{platform:'darwin',workspace,bounds:footer,dpr}),edge=R.topEdge(paint,footer,drawer,dpr);
  for(const portion of [0,.1,.5,.9,1]){
   const expected=interpolate(paint.edge,(drawer.left+drawer.width*portion-footer.left)/footer.width),actual=interpolate(edge.stops,portion);actual.forEach((value,i)=>near(value,expected[i]));
  }
 }
 settings.surfaces.light.bottom={mode:'gradient',color:'#112233',endColor:'#DDAABB',angle:73,opacity:37};
 for(const glass of [false,true])assert.deepEqual(R.canonicalPaint(A,settings,'light',{platform:'darwin',workspace,bounds:footer,glass}),R.canonicalPaint(A,settings,'light',{glass}));
 const valid=A.defaultChromePaint({},'light','bottom');for(const edge of [[],[{offset:0,rgba:[0,0,0,1]}],[{offset:0,rgba:[0,0,0,1]},{offset:1,rgba:[0,0,NaN,1]}]])assert.throws(()=>R.footerCSS({...valid,edge}));
});
test('clamped gradient ends and zero-opacity paints remain exact outside the footer span',()=>{
 const footer={left:0,top:100,width:100,height:28},drawer={left:-50,width:200},paint={angle:90,start:[255,0,0,1],end:[0,0,255,1],base:null};
 const edge=R.topEdge(paint,footer,drawer);assert.deepEqual(edge.stops.map(stop=>stop.offset),[0,.25,.75,1]);
 assert.deepEqual(interpolate(edge.stops,.1),[255,0,0,1]);assert.deepEqual(interpolate(edge.stops,.9),[0,0,255,1]);
 paint.start[3]=paint.end[3]=0;assert(R.topEdge(paint,footer,drawer).stops.every(stop=>stop.rgba.every(value=>value===0)));
 paint.base=[27,38,49];assert(R.topEdge(paint,footer,drawer).stops.every(stop=>JSON.stringify(stop.rgba)==='[27,38,49,1]'));
});
test('material masks follow the current SVG transform in recipient coordinates and reject unbounded geometry',()=>{
 const path='M0 272C0 200 30 0 80 0H520C570 0 600 200 600 272Z',bounds={left:10,top:40,width:1000,height:732};
 const open=R.cutoutGeometry(path,{a:1,b:0,c:0,d:1,e:200,f:500},bounds),moving=R.cutoutGeometry(path,{a:1,b:0,c:0,d:1,e:200,f:632},bounds);
 assert.equal(open.transform,'matrix(1 0 0 1 190 460)');assert.equal(moving.transform,'matrix(1 0 0 1 190 592)');assert.equal(open.path,path);assert.equal(open.width,1000);assert.equal(open.height,732);
 for(const candidate of [{...bounds,width:Infinity},{...bounds,height:0},{...bounds,width:40000}])assert.throws(()=>R.cutoutGeometry(path,{a:1,b:0,c:0,d:1,e:0,f:0},candidate));
 assert.throws(()=>R.cutoutGeometry('M0 0 '+ 'L1 1 '.repeat(1000),{a:1,b:0,c:0,d:1,e:0,f:0},bounds));
 assert.throws(()=>R.cutoutGeometry(path,{a:1,b:0,c:0,d:1,e:NaN,f:0},bounds));
 assert.throws(()=>R.topEdge({angle:Infinity,start:[0,0,0,1],end:[1,1,1,1],base:null},{left:0,top:0,width:10,height:10},{left:0,width:10}));
 assert.equal(R.MAX_MASKS,18);
});

function domFixture(){
 class Style{
  constructor(){this.values=new Map();}
  getPropertyValue(key){return this.values.get(key)?.value||'';}
  getPropertyPriority(key){return this.values.get(key)?.priority||'';}
  setProperty(key,value,priority=''){this.values.set(key,{value,priority});}
  removeProperty(key){this.values.delete(key);}
 }
 class Element{
  constructor(tag,id=''){this.tagName=tag;this.id=id;this.nodeType=1;this.style=new Style();this.attributes=new Map();this.children=[];this.parentNode=null;this.dataset={};this.hidden=false;this.open=false;this.classes=new Set();this.classList={add:value=>this.classes.add(value),contains:value=>this.classes.has(value)};}
  get isConnected(){return this===body||!!this.parentNode?.isConnected;}
  get ownerSVGElement(){return this.parentNode?.tagName==='svg'?this.parentNode:this.parentNode?.ownerSVGElement;}
  getAttribute(key){return key==='id'?this.id||null:this.attributes.get(key)??null;}
  setAttribute(key,value){if(key==='id')this.id=String(value);else this.attributes.set(key,String(value));}
  removeAttribute(key){this.attributes.delete(key);}
  append(...nodes){for(const node of nodes){node.remove();node.parentNode=this;this.children.push(node);}}
  prepend(node){node.remove();node.parentNode=this;this.children.unshift(node);}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(node=>node!==this);this.parentNode=null;}
  replaceChildren(...nodes){for(const node of [...this.children])node.remove();this.append(...nodes);}
  querySelector(selector){for(const node of this.children){if(selector[0]==='#'?node.id===selector.slice(1):node.tagName===selector)return node;const child=node.querySelector(selector);if(child)return child;}return null;}
  getBoundingClientRect(){return {...this.bounds,width:this.hidden?0:this.bounds.width,height:this.hidden?0:this.bounds.height};}
 }
 const body=new Element('body'),html=new Element('html'),footer=new Element('footer','statusbar'),tray=new Element('dialog','desktop-tray'),surface=new Element('svg'),defs=new Element('defs'),fill=new Element('path','mouse-dock-fill');
 const workspace=new Element('div','workspace'),snapshot=new Element('img'),scrim=new Element('div','mouse-dock-scrim');snapshot.classList.add('mouse-floating-snapshot');
 const recipients=[workspace,snapshot,scrim],frames=new Map(),observers=[];let nativeHold=false,nextFrame=0;
 Object.defineProperty(snapshot,'src',{get(){throw Error('Room material must never inspect a page image');}});
 footer.bounds={left:0,top:772,width:1000,height:28};tray.bounds={left:200,top:500,width:600,height:272};tray.hidden=true;
 for(const node of recipients)node.bounds={left:0,top:40,width:1000,height:732};
 fill.setAttribute('d','M0 272C0 200 30 0 80 0H520C570 0 600 200 600 272Z');
 const matrix={a:1,b:0,c:0,d:1,e:200,f:500};fill.getScreenCTM=()=>({...matrix});surface.append(defs,fill);tray.append(surface);body.append(workspace,snapshot,scrim,footer,tray);
 html.dataset={glassBottom:'true',nativeGlass:'true'};html.style.setProperty('--bg','#10151E');html.style.setProperty('--panel','#19212E');
 class Observer{constructor(callback){this.callback=callback;this.disconnected=false;observers.push(this);}observe(){}unobserve(){}disconnect(){this.disconnected=true;}}
 const win={devicePixelRatio:2,ResizeObserver:Observer,MutationObserver:Observer,getComputedStyle:node=>node.style,
  requestAnimationFrame(callback){const id=++nextFrame;frames.set(id,callback);return id;},cancelAnimationFrame:id=>frames.delete(id),addEventListener(){},removeEventListener(){}};
 const doc={documentElement:html,body,defaultView:win,visibilityState:'visible',createElementNS:(ns,tag)=>new Element(tag),
  querySelector:selector=>body.querySelector(selector),querySelectorAll:selector=>{assert.equal(selector,'#workspace,.mouse-floating-snapshot,#mouse-dock-scrim,#mouse-desktop-transition');return recipients.filter(node=>node.isConnected);},addEventListener(){},removeEventListener(){}};
 const model={theme:'dark',appearance:{}},api=R.create({document:doc,model,appearance:A,holdsNative:()=>nativeHold});
 return{api,doc,win,body,html,footer,tray,fill,recipients,matrix,model,frames,observers,hold:value=>nativeHold=value,Element,
  frame(){const [id,callback]=frames.entries().next().value||[];assert.ok(callback);frames.delete(id);callback(0);}};
}
test('glass cutouts require the real hold, follow animation geometry, and restore every owned surface on close, failure and destroy',()=>{
 const f=domFixture();assert.equal(f.api.sync().material,'glass');assert.equal(f.api.sync().maskCount,0);
 f.tray.hidden=false;f.tray.open=true;f.tray.dataset.motion='opening';
 assert.equal(f.api.sync().material,'opaque-fallback');assert(f.recipients.every(node=>node.getAttribute('data-room-cutout')===null));
 f.hold(true);assert.equal(f.api.sync().material,'glass');assert.equal(f.api.sync().maskCount,3);
 for(const node of f.recipients){
  assert.equal(node.getAttribute('data-room-cutout'),'true');const id=node.style.getPropertyValue('--mouse-room-cutout-mask').match(/#([^"\)]+)/)[1],mask=f.body.querySelector('#'+id);
  assert.equal(mask.getAttribute('mask-type'),'luminance');assert.equal(mask.children[0].getAttribute('fill'),'#fff');assert.equal(mask.children[1].getAttribute('fill'),'#000');assert.equal(mask.children[1].getAttribute('transform'),'matrix(1 0 0 1 200 460)');
 }
 const transition=new f.Element('div','mouse-desktop-transition');transition.bounds={left:0,top:40,width:1000,height:732};f.recipients.push(transition);f.body.append(transition);
 assert.equal(f.api.sync().maskCount,4,'The isolated room-switch compositor has the same material cutout');transition.remove();assert.equal(f.api.sync().maskCount,3);assert.equal(transition.getAttribute('data-room-cutout'),null);assert.equal(transition.style.getPropertyValue('--mouse-room-cutout-mask'),'');
 f.matrix.f=632;f.frame();
 const id=f.recipients[0].style.getPropertyValue('--mouse-room-cutout-mask').match(/#([^"\)]+)/)[1];assert.equal(f.body.querySelector('#'+id).children[1].getAttribute('transform'),'matrix(1 0 0 1 200 592)');
 f.tray.dataset.motion='open';f.frame();assert.equal(f.frames.size,0,'A settled drawer does not poll DOM geometry every frame');f.tray.dataset.motion='closing';f.api.sync();
 f.hold(false);f.frame();assert.equal(f.api.sync().material,'opaque-fallback');assert.equal(f.api.sync().maskCount,0);
 f.hold(true);f.api.sync();f.matrix.a=NaN;assert.equal(f.api.sync().material,'opaque-fallback');assert(f.recipients.every(node=>node.getAttribute('data-room-cutout')===null));
 f.matrix.a=1;f.api.sync();f.tray.open=false;f.tray.hidden=true;assert.equal(f.api.sync().maskCount,0);assert.equal(f.frames.size,0);assert.equal(f.api.sync().material,'glass');
 f.tray.open=true;f.tray.hidden=false;f.api.sync();f.doc.visibilityState='hidden';assert.equal(f.api.sync().maskCount,0);
 f.doc.visibilityState='visible';f.api.sync();f.api.destroy();assert.equal(f.frames.size,0);assert(f.observers.every(observer=>observer.disconnected));
 assert(f.recipients.every(node=>node.getAttribute('data-room-cutout')===null&&!node.style.getPropertyValue('--mouse-room-cutout-mask')));
 assert.equal(f.footer.getAttribute('data-room-surface'),null);assert.equal(f.footer.style.getPropertyValue('--mouse-room-footer-image'),'');assert.equal(f.tray.style.getPropertyValue('--mouse-room-fill'),'');
});

// The source CI explicitly enables this renderer gate after installing its
// pinned Chromium. This is an owned compositor fixture, not native-glass or
// user-page evidence; missing Chromium fails the requested gate, never skips.
if(process.env.MOUSE_ROOM_RASTER==='1')test('Chromium paints one continuous footer edge and cuts only the moving room silhouette', {timeout:180000}, async()=>{
 const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os');
 const modulePath=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright');
 const {chromium}=require(modulePath),root=path.join(__dirname,'mouse'),output=process.env.MOUSE_ROOM_RASTER_OUTPUT||path.join(os.tmpdir(),'mouse-room-raster');
 fs.mkdirSync(output,{recursive:true});
 const sheets=[...fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/<link rel="stylesheet" href="([\w-]+\.css)">/g)].map(match=>match[1]);
 assert.ok(sheets.includes('room-surface.css')&&sheets.indexOf('room-surface.css')>sheets.indexOf('chrome-glass.css'));
 const fixture=String.raw`
 :root{--bg:#10151e;--panel:#19212e;--line:#8a97a8}
 html,body{margin:0!important;padding:0!important;width:100%;height:100%;overflow:hidden}
 #owned-material-plane{position:fixed;inset:0;z-index:0;background:linear-gradient(90deg,rgb(33,79,149),rgb(228,171,49))}
 #workspace{position:fixed!important;inset:0 0 48px!important;width:auto!important;height:auto!important;display:block!important;padding:0!important;margin:0!important;background:#bd3245!important;z-index:1!important}
 .mouse-floating-snapshot{position:fixed;left:0;top:0;width:100%;height:calc(100% - 48px);object-fit:fill;z-index:2;pointer-events:none}
 #mouse-dock-scrim{position:fixed!important;inset:0 0 48px!important;background:rgba(0,0,0,.24)!important;opacity:1!important;z-index:3!important}
 #statusbar{position:fixed!important;inset:auto 0 0!important;height:48px!important;padding:0!important;margin:0!important;border:0!important;box-shadow:none!important;z-index:4!important}
 #desktop-tray{position:fixed!important;inset:auto auto 48px 170px!important;transform:none!important;width:660px!important;max-width:none!important;min-width:0!important;height:280px!important;min-height:0!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;box-shadow:none!important;background:transparent!important;overflow:hidden!important;z-index:5!important}
 #desktop-tray .desk-burrow-panel{transform:translate3d(0,0,0)}
 #mouse-dock-surface{display:block}
 `;
 function boot(){
  const tray=document.querySelector('#desktop-tray'),surface=document.querySelector('#mouse-dock-surface'),fill=document.querySelector('#mouse-dock-fill'),model={theme:'dark',appearance:{}};
  const shape=MouseBurrowGeometry.contour({width:660,height:280});surface.setAttribute('viewBox','0 0 660 280');fill.setAttribute('d',shape.closed);
  let hold=true;tray.show();tray.dataset.motion='open';
  const api=MouseRoomSurface.create({document,model,appearance:MouseAppearance,holdsNative:()=>hold});
  globalThis.roomFixture={api,model,set({theme='dark',glass=false,surface=null,held=true}){
   hold=held;model.theme=theme;model.appearance=MouseAppearance.normalize(surface?{surfaces:{[theme]:{bottom:surface}}}:{});
   const html=document.documentElement;html.dataset.theme=theme;html.dataset.glassBottom=String(glass);html.dataset.nativeGlass=String(glass);
   html.style.setProperty('--bg',theme==='dark'?'#10151e':'#f3f5f9');html.style.setProperty('--panel',theme==='dark'?'#19212e':'#ffffff');MouseAppearance.apply(model.appearance);
   return api.sync();
  },geometry(){const f=document.querySelector('#statusbar').getBoundingClientRect(),d=tray.getBoundingClientRect();return{footer:f.toJSON(),drawer:d.toJSON(),dpr:devicePixelRatio};}};
 }
 const html='<!doctype html><html data-platform="'+rendererPlatform+'" data-theme="dark"><head><meta charset="utf-8">'+sheets.map(name=>'<link rel="stylesheet" href="/'+name+'">').join('')+'<style>'+fixture+'</style></head><body><div id="owned-material-plane"></div><main id="workspace"></main><img class="mouse-floating-snapshot" alt="" src="data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%271%27 height=%271%27%3E%3Cpath fill=%27%2336bb68%27 d=%27M0 0H1V1H0Z%27/%3E%3C/svg%3E"><div id="mouse-dock-scrim"></div><footer id="statusbar"></footer><dialog id="desktop-tray"><div class="desk-burrow-panel"><svg id="mouse-dock-surface" class="desk-burrow-shape" preserveAspectRatio="none"><defs></defs><path id="mouse-dock-fill"></path></svg></div></dialog><script src="/appearance.js"></script><script src="/burrow-motion.js"></script><script src="/room-surface.js"></script><script src="/__fixture.js"></script></body></html>';
 const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname;
  if(name==='/'){res.setHeader('content-type','text/html');res.end(html);return;}
  if(name==='/__fixture.js'){res.setHeader('content-type','text/javascript');res.end('('+boot.toString()+')();');return;}
  if(!/^\/[\w.-]+\.(?:css|js|svg|png|woff2)$/.test(name)){res.writeHead(404).end();return;}
  const file=path.join(root,name.slice(1));if(!fs.existsSync(file)){res.writeHead(404).end();return;}
  res.setHeader('content-type',name.endsWith('.css')?'text/css':name.endsWith('.js')?'text/javascript':name.endsWith('.svg')?'image/svg+xml':'application/octet-stream');res.end(fs.readFileSync(file));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 const report={schema:1,fixtureOnly:true,rendererPlatform,actualNative:false,chromiumSandbox:true,source:{sha:process.env.GITHUB_SHA||'',runId:process.env.GITHUB_RUN_ID||'',attempt:process.env.GITHUB_RUN_ATTEMPT||''},nativeMaterialVerified:false,pass:false,cases:[],composition:[]};
 const pixels=async(page,buffer,points)=>page.evaluate(async({base64,points})=>{
  const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const context=canvas.getContext('2d');context.drawImage(image,0,0);
  return Object.fromEntries(Object.entries(points).map(([name,{x,y}])=>[name,Array.from(context.getImageData(x,y,1,1).data)]));
 },{base64:buffer.toString('base64'),points});
 const settled=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const same=(left,right,label)=>left.forEach((channel,i)=>assert.ok(Math.abs(channel-right[i])<=2,label+' '+JSON.stringify({left,right})));
 try{
  browser=await chromium.launch({headless:true,chromiumSandbox:true,...(process.env.PLAYWRIGHT_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE}:{})});
  for(const dpr of [1,2]){
   const context=await browser.newContext({viewport:{width:1000,height:600},deviceScaleFactor:dpr}),page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
   const origin='http://127.0.0.1:'+server.address().port;await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   await page.goto(origin);await page.waitForFunction(()=>globalThis.roomFixture);await page.locator('.mouse-floating-snapshot').evaluate(image=>image.decode());
   const geometry=await page.evaluate(()=>roomFixture.geometry()),row=Math.ceil(geometry.footer.top*dpr-1e-7),points={};
   for(const [i,part]of [.2,.5,.8].entries()){const x=Math.floor((geometry.drawer.left+geometry.drawer.width*part)*dpr);points['drawer'+i]={x,y:row-1};points['footer'+i]={x,y:row};}
   const definitions=[{name:'default',surface:null},{name:'solid',surface:{mode:'solid',color:'#E11355',endColor:'#0DB1F6',angle:0,opacity:37}},...[0,37,90,180,233,270].flatMap(angle=>[0,37,100].map(opacity=>({name:'gradient-'+angle+'-'+opacity,surface:{mode:'gradient',color:'#E11355',endColor:'#0DB1F6',angle,opacity}})))];
   for(const theme of ['light','dark'])for(const glass of [false,true])for(const definition of definitions){
    const state=await page.evaluate(options=>roomFixture.set(options),{theme,glass,surface:definition.surface});await settled(page);
    assert.equal(state.material,glass?'glass':'opaque');assert.equal(state.maskCount,glass?3:0);
    const name=theme+'-'+(glass?'glass':'opaque')+'-dpr'+dpr+'-'+definition.name;
    const buffer=await page.screenshot({scale:'device'}),actual=await pixels(page,buffer,points);
    try{for(let i=0;i<3;i++)same(actual['drawer'+i],actual['footer'+i],name+' edge sample '+i);}catch(error){fs.writeFileSync(path.join(output,name+'-failure.png'),buffer);throw error;}
    if(definition.name==='gradient-90-100'){
     assert.ok(actual.drawer0.slice(0,3).some((channel,i)=>Math.abs(channel-actual.drawer2[i])>=20),'The complete horizontal edge remains spatial, not one midpoint color');
     fs.writeFileSync(path.join(output,name+'.png'),buffer);
    }
    report.cases.push({name,...state,actual});
   }
   // At zero tint the only visible paint inside the cutout is the owned shared
   // plane. With that plane hidden, every interior pixel must be transparent.
   const transparent={mode:'solid',color:'#E11355',endColor:'#0DB1F6',angle:0,opacity:0};
   await page.evaluate(surface=>roomFixture.set({glass:true,surface}),transparent);await settled(page);
   const inside={x:500*dpr,y:400*dpr},outside={x:20*dpr,y:400*dpr};
   const visible=await pixels(page,await page.screenshot({scale:'device'}),{inside,outside,footer:{x:inside.x,y:row}});same(visible.inside,visible.footer,'One shared backdrop continues across the seam');assert.ok(visible.inside.some((value,i)=>i<3&&Math.abs(value-visible.outside[i])>20));
   await page.locator('#owned-material-plane').evaluate(node=>node.style.visibility='hidden');
   const clear=await pixels(page,await page.screenshot({scale:'device',omitBackground:true}),{inside,outside,footer:{x:inside.x,y:row}});assert.equal(clear.inside[3],0);assert.equal(clear.footer[3],0);assert.equal(clear.outside[3],255);
   const cloneMask=await page.evaluate(async()=>{
    const workspace=document.querySelector('#workspace'),overlay=document.createElement('div');overlay.id='mouse-desktop-transition';Object.assign(overlay.style,{position:'fixed',inset:'0 0 48px',zIndex:'2',contain:'layout paint',background:'#ef00e0'});
    const shadow=overlay.attachShadow({mode:'open'}),style=document.createElement('style');style.textContent=await(await fetch('/room-surface.css')).text();const clone=workspace.cloneNode(true);clone.dataset.transitionFrame='incoming';Object.assign(clone.style,{position:'absolute',inset:'0',width:'100%',height:'100%',background:'#ef00e0'});shadow.append(style,clone);document.body.append(overlay);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));return{mask:getComputedStyle(clone).maskImage,count:document.querySelectorAll('[data-room-cutout]').length};
   });assert.deepEqual(cloneMask,{mask:'none',count:4});
   const switching=await pixels(page,await page.screenshot({scale:'device',omitBackground:true}),{inside,outside});assert.equal(switching.inside[3],0);assert.equal(switching.outside[3],255);
   await page.locator('#mouse-desktop-transition').evaluate(node=>node.remove());await settled(page);assert.equal(await page.locator('[data-room-cutout]').count(),3);
   const motion=await page.evaluate(async()=>{
    const tray=document.querySelector('#desktop-tray'),panel=tray.querySelector('.desk-burrow-panel');tray.dataset.motion='closing';
    const animation=panel.animate([{transform:'translate3d(0,0,0)'},{transform:'translate3d(0,120px,0)'}],{duration:160,fill:'forwards'});await animation.finished;
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));tray.dataset.motion='open';
    const matrix=document.querySelector('#mouse-dock-fill').getScreenCTM(),workspace=document.querySelector('#workspace'),rect=workspace.getBoundingClientRect(),reference=workspace.style.getPropertyValue('--mouse-room-cutout-mask'),id=reference.match(/#([^"\)]+)/)[1],mask=document.getElementById(id);
    return{matrix:{a:matrix.a,b:matrix.b,c:matrix.c,d:matrix.d,e:matrix.e-rect.left,f:matrix.f-rect.top},transform:mask.querySelector('path').getAttribute('transform')};
   });
   const values=motion.transform.match(/matrix\(([^)]+)\)/)[1].split(/\s+/).map(Number);Object.values(motion.matrix).forEach((value,i)=>near(value,values[i]));
   const moved=await pixels(page,await page.screenshot({scale:'device',omitBackground:true}),{oldTop:{x:500*dpr,y:292*dpr},newInside:{x:500*dpr,y:412*dpr}});assert.equal(moved.oldTop[3],255);assert.equal(moved.newInside[3],0);
   await page.evaluate(()=>{const tray=document.querySelector('#desktop-tray');tray.close();tray.hidden=true;});await settled(page);
   const closed=await page.evaluate(()=>({count:document.querySelectorAll('[data-room-cutout]').length,masks:document.querySelectorAll('.mouse-room-mask-definitions').length}));assert.deepEqual(closed,{count:0,masks:0});
   const restored=await pixels(page,await page.screenshot({scale:'device',omitBackground:true}),{inside});assert.equal(restored.inside[3],255);
   await page.evaluate(()=>roomFixture.api.destroy());assert.equal(await page.locator('[data-room-surface]').count(),0);assert.deepEqual(errors,[]);
   report.composition.push({dpr,visible,clear,cloneMask,switching,motion,moved,closed,restored});await context.close();
  }
  report.pass=true;
 }finally{fs.writeFileSync(path.join(output,'room-surface-raster.json'),JSON.stringify(report,null,2)+'\n');await browser?.close();await new Promise(resolve=>server.close(resolve));}
});

// Use the shipped stylesheet order and real appearance/controller code. Only
// fixture geometry is supplied here; no fixture rule may provide bar paint.
if(process.env.MOUSE_ROOM_RASTER==='1')test('Chromium blends both bar edges and the selected tab into the actual workspace paint', {timeout:180000}, async()=>{
 const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),os=require('node:os'),crypto=require('node:crypto');
 const modulePath=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright');
 const {chromium}=require(modulePath),root=path.join(__dirname,'mouse'),output=process.env.MOUSE_ROOM_RASTER_OUTPUT||path.join(os.tmpdir(),'mouse-room-raster');
 fs.mkdirSync(output,{recursive:true});
 const sheets=[...fs.readFileSync(path.join(root,'index.html'),'utf8').matchAll(/<link rel="stylesheet" href="([\w-]+\.css)">/g)].map(match=>match[1]);
 const fixture=String.raw`
 html,body{margin:0!important;padding:0!important;width:100%;height:100%;overflow:hidden}
 .toolbar{position:absolute!important;inset:0 0 auto!important;width:100%!important;height:48px!important;box-sizing:border-box}
 #tabstrip{max-width:540px}
 #workspace{position:absolute!important;inset:48px 0 40px!important;width:auto!important;height:auto!important;margin:0!important;padding:0!important}
 #statusbar{position:absolute!important;inset:auto 0 0!important;width:100%!important;height:40px!important;box-sizing:border-box;margin:0!important}
 `;
 function boot(){
  const model={theme:'light',appearance:{}},retained=localStorage.getItem('mouseAppearance');
  const api=MouseRoomSurface.create({document,model,appearance:MouseAppearance});
  globalThis.chromeEdgeFixture={api,model,retained,set({theme,mode,appearance}){
   model.theme=theme;model.appearance=MouseAppearance.normalize({...appearance,paneMode:mode});
   const html=document.documentElement;html.dataset.theme=theme;html.dataset.viewMode='grid';
   html.dataset.glassTop='false';html.dataset.glassBottom='false';html.dataset.nativeGlass='false';
   MouseAppearance.apply(model.appearance);api.sync();
  },state(){
   const rect=selector=>document.querySelector(selector).getBoundingClientRect().toJSON();
   const active=document.querySelector('.tab-item.active'),inactive=document.querySelector('.tab-item:not(.active)');
   const activeStyle=getComputedStyle(active),inactiveStyle=getComputedStyle(inactive),canvas=document.createElement('canvas');canvas.width=canvas.height=1;const context=canvas.getContext('2d');context.fillStyle=inactiveStyle.backgroundColor;context.fillRect(0,0,1,1);
   return{toolbar:rect('.toolbar'),workspace:rect('#workspace'),footer:rect('#statusbar'),active:rect('.tab-item.active'),inactive:rect('.tab-item:not(.active)'),
    stored:localStorage.getItem('mouseAppearance'),appearance:model.appearance,
    activeOpacity:getComputedStyle(active).opacity,inactiveOpacity:getComputedStyle(inactive).opacity,
    activeWeight:getComputedStyle(active.querySelector('.tab-title')).fontWeight,
    tabPaint:{baseRGBA:Array.from(context.getImageData(0,0,1,1).data),inactiveBackground:inactiveStyle.backgroundColor,activeBackground:activeStyle.backgroundImage,origin:activeStyle.backgroundOrigin,borderTop:parseFloat(activeStyle.borderTopWidth),borderBottom:parseFloat(activeStyle.borderBottomWidth)},
    paint:{toolbar:getComputedStyle(document.querySelector('.toolbar')).background,workspace:getComputedStyle(document.querySelector('#workspace')).background,footer:getComputedStyle(document.querySelector('#statusbar')).background}};
  }};
 }
 const tabs='<nav id="tabstrip"><div class="tab-item active" data-tab="selected"><button class="tab-close">×</button><button class="tab-title">Selected tab</button><button class="tab-mute"></button></div><div class="tab-item" data-tab="retained"><button class="tab-close">×</button><button class="tab-title">Another tab</button><button class="tab-mute"></button></div></nav>';
 const html='<!doctype html><html data-platform="'+rendererPlatform+'" data-theme="light" data-view-mode="grid"><head><meta charset="utf-8">'+sheets.map(name=>'<link rel="stylesheet" href="/'+name+'">').join('')+'<style>'+fixture+'</style></head><body><header class="toolbar">'+tabs+'</header><main id="workspace"></main><footer id="statusbar"></footer><script src="/appearance.js"></script><script src="/room-surface.js"></script><script src="/__edges.js"></script></body></html>';
 const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname;
  if(name==='/'){res.setHeader('content-type','text/html');res.end(html);return;}
  if(name==='/__edges.js'){res.setHeader('content-type','text/javascript');res.end('('+boot.toString()+')();');return;}
  if(!/^\/[\w.-]+\.(?:css|js|svg|png|woff2)$/.test(name)){res.writeHead(404).end();return;}
  const file=path.join(root,name.slice(1));if(!fs.existsSync(file)){res.writeHead(404).end();return;}
  res.setHeader('content-type',name.endsWith('.css')?'text/css':name.endsWith('.js')?'text/javascript':name.endsWith('.svg')?'image/svg+xml':'application/octet-stream');res.end(fs.readFileSync(file));
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 const hash=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 const report={schema:1,fixtureOnly:true,rendererPlatform,actualNative:false,nativeMaterialVerified:false,chromiumSandbox:true,pass:false,
  source:{sha:process.env.GITHUB_SHA||'',runId:process.env.GITHUB_RUN_ID||'',attempt:process.env.GITHUB_RUN_ATTEMPT||''},
  sourceFiles:Object.fromEntries(['desktop/mouse-room-surface.test.cjs','desktop/mouse/index.html','desktop/mouse/appearance.js','desktop/mouse/room-surface.js',...sheets.map(name=>'desktop/mouse/'+name)].map(name=>[name,hash(path.join(__dirname,'..',name))])),cases:[],errors:[]};
 const settled=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
 const pixels=(page,buffer,points)=>page.evaluate(async({base64,points})=>{
  const image=new Image();image.src='data:image/png;base64,'+base64;await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const context=canvas.getContext('2d');context.drawImage(image,0,0);
  return Object.fromEntries(Object.entries(points).map(([name,{x,y}])=>[name,Array.from(context.getImageData(x,y,1,1).data)]));
 },{base64:buffer.toString('base64'),points});
 const same=(a,b,label)=>a.forEach((channel,i)=>assert.ok(Math.abs(channel-b[i])<=1,label+' '+JSON.stringify({a,b})));
 const difference=(a,b)=>Math.max(...a.slice(0,3).map((channel,i)=>Math.abs(channel-b[i])));
 const surface=(color,endColor=color,mode='solid',angle=180,opacity=100)=>({mode,color,endColor,angle,opacity});
 try{
  browser=await chromium.launch({headless:true,chromiumSandbox:true,...(process.env.PLAYWRIGHT_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE}:{})});
  for(const dpr of [1,2]){
   const context=await browser.newContext({viewport:{width:1000,height:600},deviceScaleFactor:dpr}),page=await context.newPage();
   page.on('pageerror',error=>report.errors.push(error.message));
   const origin='http://127.0.0.1:'+server.address().port;await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
   await page.addInitScript(()=>localStorage.setItem('mouseAppearance',JSON.stringify({paneMode:'rounded',whiteTone:55,surfaces:{dark:{workspace:{mode:'solid',color:'#765432',endColor:'#765432',angle:180,opacity:100}}}})));
   await page.goto(origin);await page.waitForFunction(()=>globalThis.chromeEdgeFixture);
   const retained=await page.evaluate(()=>chromeEdgeFixture.retained);
   for(const theme of ['light','dark'])for(const mode of ['rounded','square']){
    const first=theme==='light'?'#91B8C4':'#274F67',last=theme==='light'?'#CC9C8E':'#5F3658';
    const explicitTop=theme==='light'?'#D8DFE6':'#314657',explicitBottom=theme==='light'?'#D6DCD4':'#3B423C';
    const definitions=[{id:'default',appearance:{}},
     {id:'solid',appearance:{surfaces:{[theme]:{workspace:surface(first)}}}},
     {id:'horizontal',appearance:{surfaces:{[theme]:{workspace:surface(first,last,'gradient',90)}}}},
     {id:'angled-alpha',appearance:{surfaces:{[theme]:{workspace:surface(first,last,'gradient',37,63)}}}},
     {id:'tones',appearance:{tones:theme==='light'?{whiteTemperature:50}:{blackTone:85,blackTemperature:-70}}},
     {id:'explicit-bars',appearance:{surfaces:{[theme]:{workspace:surface(first,last,'gradient',37),top:surface(explicitTop),bottom:surface(explicitBottom)}}}}];
    for(const definition of definitions){
     const name='chrome-edges-'+theme+'-'+mode+'-dpr'+dpr+'-'+definition.id;
     await page.evaluate(options=>chromeEdgeFixture.set(options),{theme,mode,appearance:definition.appearance});await settled(page);
     const state=await page.evaluate(()=>chromeEdgeFixture.state());assert.equal(state.stored,retained,name+' retains saved appearance');
     assert.equal(state.activeOpacity,'1');assert.equal(state.inactiveOpacity,'1');assert.ok(Number(state.activeWeight)>=600,name+' selected label weight');
     assert.ok(state.active.width>40&&state.active.height>10&&state.inactive.width>40,name+' real visible tabs');
     const points={};
     for(const [i,portion]of [.06,.5,.94].entries()){
      const x=Math.floor(state.workspace.width*portion*dpr);
      points['topBar'+i]={x,y:Math.ceil(state.workspace.top*dpr)-1};points['topWorkspace'+i]={x,y:Math.ceil(state.workspace.top*dpr)};
      points['bottomWorkspace'+i]={x,y:Math.ceil(state.workspace.bottom*dpr)-1};points['bottomBar'+i]={x,y:Math.ceil(state.workspace.bottom*dpr)};
     }
     points.selectedTop={x:Math.floor((state.active.left+state.active.width/2)*dpr),y:Math.floor((state.active.top+3)*dpr)};
     points.selectedBottom={x:points.selectedTop.x,y:Math.ceil(state.active.bottom*dpr)-1};
     points.inactiveTop={x:Math.floor((state.inactive.left+state.inactive.width/2)*dpr),y:Math.floor((state.inactive.top+3)*dpr)};
     for(const [key,fraction]of [['selectedUpper',.25],['selectedFade',.75],['selectedLower',.9]])points[key]={x:Math.floor((state.active.right-12)*dpr),y:Math.floor((state.active.top+state.active.height*fraction)*dpr)};
     const buffer=await page.screenshot({scale:'device'});fs.writeFileSync(path.join(output,name+'.png'),buffer);
     const actual=await pixels(page,buffer,points);
     await page.locator('.tab-item.active').evaluate(node=>node.style.visibility='hidden');await settled(page);
     const underBuffer=await page.screenshot({scale:'device'});fs.writeFileSync(path.join(output,name+'-under-tab.png'),underBuffer);
     const under=await pixels(page,underBuffer,points);await page.locator('.tab-item.active').evaluate(node=>node.style.removeProperty('visibility'));await settled(page);
     const entry={name,theme,mode,dpr,definition:definition.id,state,points,actual,under,screenshot:name+'.png',underScreenshot:name+'-under-tab.png'};report.cases.push(entry);
     if(definition.id==='explicit-bars'){
      const rgb=hex=>hex.slice(1).match(/../g).map(value=>parseInt(value,16));
      same(actual.topBar2,[...rgb(explicitTop),255],name+' preserves explicit header');same(actual.bottomBar2,[...rgb(explicitBottom),255],name+' preserves explicit footer');
      assert.deepEqual(state.appearance.surfaces[theme],definition.appearance.surfaces[theme]);
     }else for(let i=0;i<3;i++){
      same(actual['topBar'+i],actual['topWorkspace'+i],name+' top edge '+i);same(actual['bottomBar'+i],actual['bottomWorkspace'+i],name+' bottom edge '+i);
     }
     same(actual.selectedBottom,under.selectedBottom,name+' selected tab fades to local header');
     assert.equal(state.tabPaint.origin,'padding-box');assert.match(state.tabPaint.activeBackground,/50%/);assert.equal(state.tabPaint.baseRGBA.length,4);
     const height=state.active.height-state.tabPaint.borderTop-state.tabPaint.borderBottom,start=height*.5,end=height-1;
     for(const key of ['selectedTop','selectedUpper','selectedFade','selectedLower']){
      const y=(points[key].y+.5)/dpr-state.active.top-state.tabPaint.borderTop,factor=Math.max(0,Math.min(1,(end-y)/(end-start))),alpha=state.tabPaint.baseRGBA[3]/255*factor;
      const expected=[...state.tabPaint.baseRGBA.slice(0,3).map((channel,i)=>Math.round(channel*alpha+under[key][i]*(1-alpha))),255];same(actual[key],expected,name+' shared tab paint and midpoint fade '+key);
     }
     if(definition.id==='default'){
      same(actual.selectedTop,actual.inactiveTop,name+' active tab has the same upper color as its neighbours');
      if(theme==='light')assert.ok(Math.max(...actual.topWorkspace1.slice(0,3))-Math.min(...actual.topWorkspace1.slice(0,3))<=4,name+' light default is neutral gray');
     }
     if(definition.id==='horizontal')assert.ok(difference(actual.topWorkspace0,actual.topWorkspace2)>=20,name+' preserves spatial workspace gradient');
    }
   }
   await page.evaluate(()=>chromeEdgeFixture.api.destroy());await context.close();
  }
  assert.deepEqual(report.errors,[]);assert.equal(report.cases.length,48);report.pass=true;
 }finally{fs.writeFileSync(path.join(output,'chrome-edges-raster.json'),JSON.stringify(report,null,2)+'\n');await browser?.close();await new Promise(resolve=>server.close(resolve));}
});


// The real room-surface factory creates every gradient and stop below. The
// portable host supplies DOM/CSS APIs; native compositor pixels remain the
// installed foreground and motion gates, never this modeled host.
function installedUniformRoomFillFixture({theme='light',appearance={},dpr=1}={}){
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),f=domFixture(),source=fs.readFileSync(path.join(__dirname,'mouse-628-ui-smoke.cjs'),'utf8'),module={exports:{}};
 Function('require','module','exports',source)(id=>id.startsWith('node:')?require(id):id==='./mouse/appearance.js'?A:id==='./mouse/room-surface.js'?R:{},module,module.exports);
 const api=module.exports,scope={platform:'win32',version:'6.0.64'},renderer={...scope},proto=f.Element.prototype,NS='http://www.w3.org/2000/svg';
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 const matches=(node,selector)=>{
  if(selector==='*')return true;
  if(selector[0]==='#')return node.id===selector.slice(1);
  const attr=/^\[([a-zA-Z-]+)(?:=["']([^"']*)["'])?\]$/.exec(selector);if(attr)return attr[2]===undefined?node.getAttribute(attr[1])!==null:node.getAttribute(attr[1])===attr[2];
  return node.tagName.toLowerCase()===selector.toLowerCase();
 };
 proto.querySelectorAll=function(selector){return descendants(this).filter(node=>selector.split(',').some(part=>matches(node,part.trim())));};
 proto.querySelector=function(selector){return this.querySelectorAll(selector)[0]||null;};
 proto.contains=function(node){for(let current=node;current;current=current.parentNode)if(current===this)return true;return false;};
 proto.closest=function(selector){for(let current=this;current;current=current.parentNode)if(matches(current,selector))return current;return null;};
 Object.defineProperties(proto,{localName:{get(){return ['svg','defs','lineargradient','stop','path','mask','rect'].includes(this.tagName.toLowerCase())?this.tagName:this.tagName.toLowerCase();}},parentElement:{get(){return this.parentNode;}},ownerDocument:{get:()=>f.doc},namespaceURI:{get(){return ['svg','defs','lineargradient','stop','path','mask','rect'].includes(this.tagName.toLowerCase())?NS:'http://www.w3.org/1999/xhtml';}}});
 const originalQueryAll=f.doc.querySelectorAll;
 f.doc.querySelectorAll=selector=>selector==='#workspace,.mouse-floating-snapshot,#mouse-dock-scrim,#mouse-desktop-transition'?originalQueryAll(selector):f.body.querySelectorAll(selector);
 f.doc.getElementById=id=>f.body.querySelector('#'+id);
 const surface=f.fill.ownerSVGElement;surface.id='mouse-dock-surface';surface.bounds={...f.tray.bounds};f.fill.bounds={...f.tray.bounds};
 f.html.dataset.platform='win32';f.html.dataset.theme=theme;f.html.dataset.glassBottom='false';f.html.dataset.nativeGlass='false';f.model.theme=theme;f.model.appearance=A.normalize(appearance);f.win.devicePixelRatio=dpr;
 f.html.style.setProperty('--bg',theme==='light'?'#F3F5F9':'#10151E');f.html.style.setProperty('--panel',theme==='light'?'#FFFFFF':'#19212E');f.html.style.setProperty('--mouse-grid-seam',theme==='light'?'#D8D8D8':'#354357');
 const originalStyle=f.win.getComputedStyle;
 f.win.getComputedStyle=node=>{
  if(node===f.html)return originalStyle(node);
  const computed={opacity:'1',fillOpacity:'1',stroke:'none',filter:'none',display:'inline',visibility:'visible',mixBlendMode:'normal',maskImage:'none',clipPath:'none',colorInterpolation:'srgb',
   fill:node===f.fill?f.tray.style.getPropertyValue('--mouse-room-fill'):'rgb(0, 0, 0)',stopColor:node.getAttribute('stop-color')||'rgb(0, 0, 0)',stopOpacity:node.getAttribute('stop-opacity')||'1',
   getPropertyValue(key){if(key==='color-interpolation')return this.colorInterpolation;if(key==='--mouse-room-fill')return f.tray.style.getPropertyValue(key);return node.style.getPropertyValue(key);}};
  return Object.assign(computed,node.paintOverride||{});
 };
 f.tray.open=true;f.tray.hidden=false;f.tray.dataset.motion='open';f.hold(true);const actualState=f.api.sync();
 const context=vm.createContext({document:f.doc,MouseNative:renderer,MouseTest:{model:f.model},MouseAppearance:A,MouseRoomSurface:R,getComputedStyle:node=>f.win.getComputedStyle(node)}),clone=value=>JSON.parse(JSON.stringify(value));
 const read=(owner=scope)=>clone(vm.runInContext('('+api.roomFillReadback.toString()+')(owner)',Object.assign(context,{owner})));
 const verify=(owner=scope,selectedTheme=theme)=>api.assertUniformRoomFill(read(owner),owner,selectedTheme);
 const gradient=surface.querySelector('linearGradient'),stops=()=>gradient.querySelectorAll('stop');
 return{...f,materialAPI:f.api,api,scope,renderer,surface,gradient,stops,actualState,read,verify,source,context,execute:script=>clone(vm.runInContext(script,context))};
}


test('current Windows64 Nora derives its uniform pixel oracle from the actual owned room gradient',()=>{
 for(const theme of ['light','dark'])for(const dpr of [1,2]){
  const f=installedUniformRoomFillFixture({theme,dpr}),expected=theme==='light'?[216,216,216]:[53,67,87],result=f.verify();
  assert.equal(f.actualState.material,'opaque');assert.equal(result.contract,'owned-uniform-room-fill-664');
  assert.match(result.css,/^url\(["']?#mouse-room-surface-\d+-edge["']?\)$/);assert.deepEqual(result.rgb,expected);
  assert.deepEqual(f.actualState.edge.stops.map(stop=>stop.rgba),[[...expected,1],[...expected,1]]);
  assert.deepEqual(f.stops().map(stop=>[stop.getAttribute('offset'),stop.getAttribute('stop-color'),stop.getAttribute('stop-opacity')]),[['0','rgb('+expected.join(', ')+')','1'],['1','rgb('+expected.join(', ')+')','1']]);
  // The unchanged historical parser demonstrates the actual reported failure:
  // a live SVG paint server is not an opaque CSS RGB literal.
  assert.throws(()=>f.api.cornerBackground(result.css),/must resolve to an opaque RGB/);
  assert.deepEqual(f.api.cornerBackground('rgb('+expected.join(', ')+')').rgb,expected);
  const oldNumericReadback=result.css.match(/[\d.]+/g).slice(0,3).map(Number);
  assert.notDeepEqual(oldNumericReadback,expected,'The former motion/629 regex reads the gradient ID, not its painted color');
  f.materialAPI.destroy();
 }
});

test('current Windows64 room fill rejects stale hidden paint until the real factory updates the newly opened theme',()=>{
 const f=installedUniformRoomFillFixture(),light=f.verify(),before=f.stops().map(stop=>stop.getAttribute('stop-color'));
 f.tray.open=false;f.tray.hidden=true;f.model.theme='dark';f.html.dataset.theme='dark';
 f.html.style.setProperty('--bg','#10151E');f.html.style.setProperty('--panel','#19212E');f.html.style.setProperty('--mouse-grid-seam','#354357');
 f.materialAPI.sync();assert.deepEqual(f.stops().map(stop=>stop.getAttribute('stop-color')),before,'A hidden drawer has no width and retains the old live paint server');
 assert.throws(()=>f.verify(f.scope,'dark'),error=>error.code==='MOUSE_ROOM_FILL_THEME_PENDING');
 f.tray.hidden=false;f.tray.open=true;
 assert.throws(()=>f.verify(f.scope,'dark'),error=>error.code==='MOUSE_ROOM_FILL_THEME_PENDING','A visible but not yet refreshed old-theme gradient is still stale');
 const current=f.materialAPI.sync(),dark=f.verify(f.scope,'dark');
 assert.equal(dark.css,light.css,'The same factory-owned gradient updates in place');assert.deepEqual(dark.rgb,[53,67,87]);
 assert.deepEqual(current.edge.stops.map(stop=>stop.rgba),[[53,67,87,1],[53,67,87,1]]);
 f.materialAPI.destroy();
});

test('current Windows64 room fill refuses spatial, translucent, foreign and broken paint instead of inventing a solid fallback',()=>{
 const spatial=installedUniformRoomFillFixture({appearance:{surfaces:{light:{bottom:{mode:'gradient',color:'#E11355',endColor:'#0DB1F6',angle:90,opacity:100}}}}});
 assert.notDeepEqual(spatial.actualState.edge.stops[0].rgba,spatial.actualState.edge.stops.at(-1).rgba);assert.throws(()=>spatial.verify());spatial.materialAPI.destroy();
 const glass=installedUniformRoomFillFixture();glass.html.dataset.glassBottom='true';glass.html.dataset.nativeGlass='true';glass.model.appearance=A.normalize({glass:{top:false,bottom:true}});
 const glassState=glass.materialAPI.sync();assert.equal(glassState.material,'glass');assert.ok(glassState.edge.stops.some(stop=>stop.rgba[3]<1));assert.throws(()=>glass.verify());glass.materialAPI.destroy();
 const f=installedUniformRoomFillFixture(),gradient=f.gradient,defs=gradient.parentNode,first=f.stops()[0],last=f.stops().at(-1),originalColor=first.getAttribute('stop-color');
 const attribute=(node,name,value)=>{const previous=node.getAttribute(name);return[()=>node.setAttribute(name,value),()=>previous===null?node.removeAttribute(name):node.setAttribute(name,previous)];};
 const cases=[
  [()=>{f.renderer.version='6.0.63';},()=>{f.renderer.version='6.0.64';}],
  [()=>{f.renderer.platform='darwin';},()=>{f.renderer.platform='win32';}],
  [()=>{delete f.renderer.version;},()=>{f.renderer.version='6.0.64';}],
  attribute(gradient,'gradientUnits','userSpaceOnUse'),attribute(gradient,'x1','1'),attribute(gradient,'y2','1'),
  attribute(gradient,'color-interpolation','linearRGB'),attribute(gradient,'gradientTransform','rotate(90)'),attribute(gradient,'spreadMethod','repeat'),
  attribute(gradient,'href','#foreign'),attribute(gradient,'xlink:href','#foreign'),
  attribute(first,'offset','.1'),attribute(last,'offset','.9'),attribute(first,'stop-opacity','.5'),attribute(last,'stop-color','rgb(1, 2, 3)'),
  [()=>{first.paintOverride={stopColor:'rgb(1, 2, 3)'};},()=>{delete first.paintOverride;}],
  [()=>{first.paintOverride={stopOpacity:'.5'};},()=>{delete first.paintOverride;}],
  [()=>{gradient.paintOverride={colorInterpolation:'linearRGB'};},()=>{delete gradient.paintOverride;}],
  [()=>{f.fill.paintOverride={opacity:'.5'};},()=>{delete f.fill.paintOverride;}],
  [()=>{f.fill.paintOverride={fillOpacity:'.5'};},()=>{delete f.fill.paintOverride;}],
  [()=>{f.fill.paintOverride={filter:'blur(1px)'};},()=>{delete f.fill.paintOverride;}],
  [()=>{f.fill.paintOverride={stroke:'rgb(1, 2, 3)'};},()=>{delete f.fill.paintOverride;}],
  [()=>{f.fill.paintOverride={fill:'url("https://foreign.invalid/#'+gradient.id+'")'};},()=>{delete f.fill.paintOverride;}],
  [()=>{f.fill.paintOverride={fill:'rgb(216, 216, 216)'};},()=>{delete f.fill.paintOverride;}],
  [()=>{first.setAttribute('stop-color','rgb(1, 2, 3)');last.setAttribute('stop-color','rgb(1, 2, 3)');},()=>{first.setAttribute('stop-color',originalColor);last.setAttribute('stop-color',originalColor);}],
  [()=>gradient.remove(),()=>defs.append(gradient)]
 ];
 for(const [mutate,restore]of cases){mutate();assert.throws(()=>f.verify());restore();assert.deepEqual(f.verify().rgb,[216,216,216]);}
 const duplicate=new f.Element('path','mouse-dock-fill');f.surface.append(duplicate);assert.throws(()=>f.verify());duplicate.remove();
 const duplicateGradient=new f.Element('linearGradient',gradient.id);defs.append(duplicateGradient);assert.throws(()=>f.verify());duplicateGradient.remove();
 const foreignSurface=new f.Element('svg','foreign-surface'),foreignDefs=new f.Element('defs');foreignSurface.append(foreignDefs);f.body.append(foreignSurface);foreignDefs.append(gradient);assert.throws(()=>f.verify());defs.append(gradient);foreignSurface.remove();
 assert.deepEqual(f.verify().rgb,[216,216,216]);
 for(const scope of [{platform:'darwin',version:'6.0.64'},{platform:'win32',version:'6.0.56'},{platform:'win32',version:'6.0.64-beta'},null])assert.throws(()=>f.verify(scope));
 assert.throws(()=>f.verify(f.scope,'dark'));assert.throws(()=>f.verify(f.scope,'unknown'));
 const query=f.doc.querySelector;f.doc.querySelector=()=>{throw Error('Foreign renderer must be rejected before DOM access');};f.renderer.version='6.0.63';assert.throws(()=>f.read(),/does not match its installed owner/);f.renderer.version='6.0.64';f.doc.querySelector=query;
 f.materialAPI.destroy();
});


test('installed motion measurement keeps stale prearm bytes unaccepted until real opening paint and propagates other failures',async()=>{
 const f=installedUniformRoomFillFixture(),light=f.verify(),sample={height:f.tray.bounds.height,width:f.tray.bounds.width,left:f.tray.bounds.left,baseline:f.footer.bounds.top};
 f.context.MouseTest.desktopUI={motion:{sample:()=>({...sample})}};
 f.tray.open=false;f.tray.hidden=true;f.tray.dataset.motion='closed';f.model.theme='dark';f.html.dataset.theme='dark';
 f.html.style.setProperty('--bg','#10151E');f.html.style.setProperty('--panel','#19212E');f.html.style.setProperty('--mouse-grid-seam','#354357');f.materialAPI.sync();
 const geometry={ready:true,fill:null,roomFillBefore:f.read()},armStart=f.source.indexOf('  if(currentRoomPaint){if(state===\'opening\')'),armEnd=f.source.indexOf('\n',armStart);
 assert.ok(armStart>=0&&armEnd>armStart);
 Function('currentRoomPaint','state','geometry','assertUniformRoomFill','chromeScope','theme',f.source.slice(armStart,armEnd))(true,'opening',geometry,f.api.assertUniformRoomFill,f.scope,'dark');
 assert.equal(geometry.ready,false);assert.equal(geometry.fill,null);
 const startToken='const armed={capture,geometry,async measure(){',start=f.source.indexOf(startToken),bodyStart=start+startToken.length,end=f.source.indexOf('},last:()=>last,clear:',bodyStart);
 assert.ok(start>=0&&end>bodyStart);const body=f.source.slice(bodyStart,end);
 const measured=Function('until','js','currentRoomPaint','roomFillReadback','assertUniformRoomFill','chromeScope','theme','geometry','return(async()=>{'+body+'})()');
 const execute=(until,current=true,target=geometry)=>measured(until,async script=>f.execute(script),current,f.api.roomFillReadback,f.api.assertUniformRoomFill,f.scope,'dark',target);
 const steps=[];await execute(async(check,label)=>{
  assert.equal(label,'content-sized opening geometry is measured');
  steps.push(await check());assert.equal(geometry.ready,false);assert.equal(geometry.fill,null);
  f.tray.open=true;f.tray.hidden=false;f.tray.dataset.motion='opening';
  steps.push(await check());assert.equal(geometry.roomPaintPending,1);assert.equal(geometry.ready,false);assert.equal(geometry.fill,null);
  f.materialAPI.sync();steps.push(await check());
  assert.deepEqual(steps,[false,false,true]);
 });
 assert.equal(geometry.roomFillBefore.css,light.css);assert.equal(geometry.roomFillBefore.gradient.stops[0].computedColor,'rgb(216, 216, 216)');
 assert.equal(geometry.roomFill.gradient.stops[0].computedColor,'rgb(53, 67, 87)');
 assert.deepEqual(geometry.fill,[53,67,87]);assert.equal(geometry.ready,true);assert.deepEqual(geometry.measuredAtOpening,sample);
 for(const stop of f.stops())stop.setAttribute('stop-color','rgb(1, 2, 3)');
 const invalid={ready:false,fill:null};let checks=0;
 await assert.rejects(()=>execute(async check=>{checks++;await check();},true,invalid),error=>error.code==='ERR_ASSERTION'&&/actual default room edge belongs to the requested theme/.test(error.message));
 assert.equal(checks,1);assert.equal(invalid.ready,false);assert.equal(invalid.fill,null);assert.equal(invalid.roomPaintPending,undefined);
 f.materialAPI.sync(); // The factory caches unchanged paint, so restore the
 // deliberately tampered DOM bytes before exercising the historical route.
 for(const stop of f.stops())stop.setAttribute('stop-color','rgb(53, 67, 87)');
 const legacy={ready:false,fill:[199,207,223]};let legacyChecks=0;
 await execute(async check=>{legacyChecks++;assert.equal(await check(),true);},false,legacy);
 assert.equal(legacyChecks,1);assert.deepEqual(legacy.fill,[199,207,223]);assert.equal(legacy.ready,true);assert.equal(legacy.roomFill,undefined);
 f.materialAPI.destroy();
});
