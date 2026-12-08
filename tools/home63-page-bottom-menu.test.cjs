'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const script=fs.readFileSync(path.join(__dirname,'../desktop/home-android/app/src/main/assets/filter/page-bottom-menu.js'),'utf8');
function fixture(){
 const events=new Map(),tasks=new Map(),observers=[],resizers=[],ports=[];let now=100,id=0,calls=0,hits=0;
 class Element{
  constructor(tag='DIV',style={},rect={left:0,top:0,right:360,bottom:700}){
   this.tagName=tag;this.style=Object.assign({position:'static',bottom:'auto',display:'block',visibility:'visible',opacity:'1',pointerEvents:'auto',
    transform:'none',translate:'none',rotate:'none',scale:'none',perspective:'none',filter:'none',backdropFilter:'none',contain:'none',willChange:'auto',contentVisibility:'visible',containerType:'normal',overflowY:'visible'},style);
   this.rect=rect;this.children=[];this.parentElement=null;this.isConnected=true;this.inline='';
  }
  append(e){e.parentElement=this;this.children.push(e);return e;}
  get lastElementChild(){return this.children.at(-1)||null;}
  get previousElementSibling(){const a=this.parentElement?.children||[];return a[a.indexOf(this)-1]||null;}
  getBoundingClientRect(){return {...this.rect};}
  getAttribute(name){return name==='style'?this.inline:null;}
  matches(selector){return selector.includes('nav,')?(this.tagName==='NAV'||['navigation','tablist','toolbar'].includes(this.role)):
   ['A','BUTTON'].includes(this.tagName)||['button','tab'].includes(this.role);}
  contains(other){for(let p=other;p;p=p.parentElement)if(p===this)return true;return false;}
 }
 const root=new Element('HTML'),body=root.append(new Element('BODY'));
 let hit=body;
 const document={documentElement:root,body,hidden:false,elementFromPoint(){hits++;return hit;}};
 const viewport={width:360,height:700,offsetLeft:0,offsetTop:0,addEventListener(name,fn){add('visual-'+name,fn);}};
 function add(name,fn){if(!events.has(name))events.set(name,[]);events.get(name).push(fn);}
 const schedule=(fn,delay=0)=>{const n=++id;tasks.set(n,{fn,time:now+delay});return n;};
 const sandbox={document,innerWidth:360,innerHeight:700,visualViewport:viewport,performance:{now:()=>now},
  addEventListener:add,setTimeout:schedule,clearTimeout:n=>tasks.delete(n),requestAnimationFrame:fn=>schedule(fn,16),cancelAnimationFrame:n=>tasks.delete(n),
  MutationObserver:class{constructor(fn){this.fn=fn;this.active=false;observers.push(this);}observe(){this.active=true;}disconnect(){this.active=false;}},
  ResizeObserver:class{constructor(fn){this.fn=fn;this.active=false;resizers.push(this);}observe(){this.active=true;}disconnect(){this.active=false;}},
  getComputedStyle(e){calls++;return e.style;},matchMedia:()=>({addEventListener:(name,fn)=>add('theme-'+name,fn)}),
   browser:{runtime:{connectNative(name){assert.equal(name,'mouse_page_geometry');const p={sent:[],receive:null,disconnected:false,disconnectCalls:0,
   onMessage:{addListener:fn=>p.receive=fn},onDisconnect:{addListener:fn=>p.onDisconnect=fn},
    postMessage(value){p.sent.push(JSON.parse(JSON.stringify(value)));},disconnect(){p.disconnectCalls++;p.disconnected=true;p.onDisconnect?.();}};ports.push(p);return p;}}}
 };
 sandbox.window=sandbox;sandbox.top=sandbox;
 vm.runInNewContext(script,sandbox,{filename:'page-bottom-menu.js'});
 const flush=()=>{let count=0;while(tasks.size){assert.ok(++count<100,'observer must settle without an idle loop');const [key,t]=[...tasks].sort((a,b)=>a[1].time-b[1].time)[0];tasks.delete(key);now=Math.max(now,t.time);t.fn();}return count;};
 const configure=(revision=1,enabled=true)=>{ports.at(-1).receive({type:'observe-bottom-menu',revision,enabled,width:1080,height:2400,bottom:300});flush();};
 const event=(name,target=sandbox,flushNow=true)=>{for(const fn of events.get(name)||[])fn({target});if(flushNow)flush();};
 const mutate=(target,attributeName='class',oldValue='')=>{for(const o of observers)if(o.active)o.fn([{type:'attributes',target,attributeName,oldValue}]);flush();};
 const nav=(style={},rect={left:0,top:636,right:360,bottom:700},parent=body)=>{const n=parent.append(new Element('NAV',{position:'fixed',bottom:'0px',...style},rect));hit=n.append(new Element('BUTTON',{},rect));return n;};
 return{Element,root,body,viewport,document,sandbox,ports,nav,configure,flush,event,mutate,hit:e=>{hit=e;},report:()=>ports.at(-1).sent.at(-1),tasks,calls:()=>calls,hits:()=>hits};
}
test('only an enabled native observation emits bounded numeric top-frame menu geometry',()=>{
 const f=fixture();const menu=f.nav();assert.equal(f.flush(),0);assert.equal(f.ports[0].sent.length,0);
 const before=JSON.stringify(menu.style);f.configure();
 assert.deepEqual(f.report(),{type:'bottom-menu',revision:1,found:true,width:360,height:700,left:0,top:636,right:360,bottom:700});
 assert.equal(JSON.stringify(menu.style),before);assert.equal(f.tasks.size,0);
 assert.equal(f.hits(),30);
});
test('ordinary footer content and viewport-sized overlays do not lift native chrome',()=>{
 const f=fixture();f.configure();assert.equal(f.report().found,false);
 const menu=f.nav({}, {left:0,top:0,right:360,bottom:700});f.event('resize');assert.equal(f.report().found,false);
 menu.style.position='static';menu.rect.top=636;f.mutate(menu);assert.equal(f.report().found,false);
});
test('covered, hidden and translated-out menus revoke the current measurement',()=>{
 const f=fixture();const menu=f.nav();f.configure();assert.equal(f.report().found,true);
 f.hit(f.body);f.mutate(menu);assert.equal(f.report().found,false);
 f.hit(menu);menu.style.display='none';f.mutate(menu);assert.equal(f.report().found,false);
 menu.style.display='block';menu.rect={left:0,top:700,right:360,bottom:764};f.mutate(menu);assert.equal(f.report().found,false);
 menu.rect={left:0,top:636,right:360,bottom:700};f.mutate(menu);assert.equal(f.report().found,true);
});
test('only actually bottom-anchored root sticky navigation qualifies',()=>{
 const f=fixture();const menu=f.nav({position:'sticky'});f.configure();assert.equal(f.report().found,true);
 menu.rect={left:0,top:200,right:360,bottom:264};f.event('scroll');assert.equal(f.report().found,false);
 menu.rect={left:0,top:636,right:360,bottom:700};f.event('scroll');assert.equal(f.report().found,true);
 const local=f.body.append(new f.Element('DIV',{overflowY:'auto'}));local.append(menu);f.mutate(local);assert.equal(f.report().found,false);
});
test('fixed navigation in a transformed local container is preserved without claiming viewport ownership',()=>{
 const f=fixture();const local=f.body.append(new f.Element('DIV',{transform:'matrix(1,0,0,1,0,0)'}));f.nav({},undefined,local);f.configure();assert.equal(f.report().found,false);
});
test('inline interaction and containing-block changes invalidate menu geometry',()=>{
 const f=fixture();const menu=f.nav();f.configure();assert.equal(f.report().found,true);
 menu.inline='pointer-events:none';menu.style.pointerEvents='none';f.mutate(menu,'style','');assert.equal(f.report().found,false);
 menu.inline='pointer-events:auto';menu.style.pointerEvents='auto';f.mutate(menu,'style','pointer-events:none');assert.equal(f.report().found,true);
 f.body.inline='filter:blur(0px)';f.body.style.filter='blur(0px)';f.mutate(f.body,'style','');assert.equal(f.report().found,false);
 f.body.inline='';f.body.style.filter='none';f.mutate(f.body,'style','filter:blur(0px)');assert.equal(f.report().found,true);
});
test('zoom reports the real visual viewport and relative menu rectangle without devicePixelRatio assumptions',()=>{
 const f=fixture();f.viewport.width=180;f.viewport.height=350;f.viewport.offsetLeft=90;f.viewport.offsetTop=150;
 f.nav({}, {left:90,top:450,right:270,bottom:500});f.configure(7);
 assert.deepEqual(f.report(),{type:'bottom-menu',revision:7,found:true,width:180,height:350,left:0,top:300,right:180,bottom:350});
});
test('rotation and resize use fresh dimensions and preserve authored menu size',()=>{
 const f=fixture();const menu=f.nav();f.configure();f.viewport.width=700;f.viewport.height=360;menu.rect={left:0,top:296,right:700,bottom:360};
 f.event('resize');assert.equal(f.report().width,700);assert.equal(f.report().height,360);assert.equal(f.report().bottom-f.report().top,64);
});
test('a wide fixed wrapper can contain semantic navigation, with bounded local descendant inspection',()=>{
 const f=fixture();const wrapper=f.body.append(new f.Element('DIV',{position:'fixed',bottom:'0px'}, {left:0,top:636,right:360,bottom:700}));
 const nav=wrapper.append(new f.Element('NAV'));const button=nav.append(new f.Element('BUTTON'));f.hit(button);f.configure();assert.equal(f.report().found,true);
 assert.ok(f.calls()<30);assert.equal(f.hits(),30);
});
test('ordinary color animation causes no layout pass and scroll events coalesce',()=>{
 const f=fixture();f.nav();f.configure();const calls=f.calls(),hits=f.hits();
 for(let i=0;i<120;i++){const old=f.body.inline;f.body.inline='background-color:rgb('+i+',0,0)';f.mutate(f.body,'style',old);}
 assert.equal(f.calls(),calls);assert.equal(f.hits(),hits);
 for(let i=0;i<120;i++)f.event('scroll',f.sandbox,false);
 assert.equal(f.tasks.size,1);f.flush();assert.equal(f.hits(),hits+30);assert.equal(f.tasks.size,0);
});
test('pause and pagehide stop observations; BFCache pageshow opens a fresh native port',()=>{
 const f=fixture();const menu=f.nav();f.configure();const first=f.ports[0],count=first.sent.length;
 f.configure(2,false);f.mutate(menu);f.event('scroll');assert.equal(first.sent.length,count);
 f.event('pagehide');assert.equal(first.disconnected,true);f.event('pageshow');assert.equal(f.ports.length,2);assert.equal(f.ports[1].sent.length,0);
 f.configure(3,true);assert.equal(f.report().revision,3);assert.equal(f.report().found,true);
});
test('native retirement and pagehide close a port once in either order, without closing a replacement',()=>{
 for(const nativeFirst of [true,false]){
  const f=fixture();f.nav();f.configure();const first=f.ports[0];
  if(nativeFirst)first.receive({type:'close-bottom-menu'});
  f.event('pagehide');first.receive({type:'close-bottom-menu'});
  assert.equal(first.disconnectCalls,1);assert.equal(f.tasks.size,0);
  const sent=first.sent.length;f.event('pageshow');const current=f.ports[1];
  first.receive({type:'close-bottom-menu'});assert.equal(current.disconnectCalls,0);
  f.configure(3);assert.equal(f.report().revision,3);assert.equal(first.sent.length,sent);
 }
});
test('theme-dependent visibility changes are remeasured without rewriting the site',()=>{
 const f=fixture();const menu=f.nav();f.configure();assert.equal(f.report().found,true);
 menu.style.visibility='hidden';f.event('theme-change');assert.equal(f.report().found,false);
 menu.style.visibility='visible';f.event('theme-change');assert.equal(f.report().found,true);
});
test('unknown native commands and invalid generation cannot enable observation',()=>{
 const f=fixture();f.nav();for(const value of [{type:'settings',enabled:true},{type:'observe-bottom-menu',revision:'1',enabled:true,width:1080,height:2400,bottom:300}])f.ports[0].receive(value);
 assert.equal(f.flush(),0);assert.equal(f.ports[0].sent.length,0);
});
test('script has no site writes, URL/text collection, storage or network requests',()=>{
 assert.doesNotMatch(script,/\b(fetch|XMLHttpRequest|WebSocket|localStorage|sessionStorage|innerText|textContent|innerHTML|outerHTML|location|documentURI)\b/);
 assert.doesNotMatch(script,/\.(setProperty|removeProperty|setAttribute|removeAttribute|appendChild|removeChild)\s*\(/);
});
