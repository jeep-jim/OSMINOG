'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {pageGuide}=require('./mouse-home-controls.cjs');

function fixture(){
 const events=new Map(),docEvents=new Map(),frames=new Map(),timers=new Map();
 let seq=0,now=1000,hit,host,clicked=0,focused=0;
 const hooks=map=>({
   addEventListener:(name,h)=>map.set(name,h),
   removeEventListener:(name,h)=>{if(map.get(name)===h)map.delete(name);}
 });
 const make=()=>({
   isConnected:false,style:{setProperty(k,v,p){this[k]=v;this[k+'!']=p;}},
   setAttribute(){},attachShadow(){return {appendChild(){}};},
   remove(){this.isConnected=false;},click(){clicked++;},focus(){focused++;}
 });
 const box={x:5,y:10,width:60,height:40};
 const node={isConnected:true,getBoundingClientRect:()=>({...box})};hit=node;
 const document={...hooks(docEvents),hidden:false,elementFromPoint:()=>hit,
   createElement:make,documentElement:{appendChild(el){host=el;el.isConnected=true;}}};
 const window={...hooks(events),requestAnimationFrame(h){frames.set(++seq,h);return seq;},
   cancelAnimationFrame(id){frames.delete(id);}, matchMedia:()=>({matches:true})};
 const context=vm.createContext({document,window,innerWidth:400,innerHeight:300,
   location:{href:'https://safe.invalid/'},Date:{now:()=>now},
   setTimeout:(h,d)=>{timers.set(++seq,{h,d});return seq;},clearTimeout:id=>timers.delete(id)});
 const show=(op={})=>vm.runInContext('('+pageGuide.toString()+')',context)({...{
   id:'v123',x:40,y:50,zoom:2,guideUntil:11000},...op},node);
 const tick=()=>{const list=[...frames.values()];frames.clear();list.forEach(f=>f());};
 return {show,tick,events,docEvents,frames,timers,box,node,document,context,
   get host(){return host;},get clicked(){return clicked;},get focused(){return focused;},
   changeHit(){hit={};},setNow(n){now=n;}};
}

test('guide shows only a fixed non-interactive marker at coordinates divided by zoom',()=>{
 const f=fixture();assert.equal(f.show(),true);
 assert.equal(f.host.style['pointer-events'],'none');
 assert.equal(f.host.style['pointer-events!'],'important');
 assert.equal(f.host.style.left,'20px');assert.equal(f.host.style.top,'25px');
 assert.equal(f.clicked,0);assert.equal(f.focused,0);
 assert.equal(f.show({clear:true,id:'wrong'}),true);assert.equal(f.host.isConnected,true);
 assert.equal(f.show({clear:true,id:'v123'}),true);assert.equal(f.host.isConnected,false);
 assert.equal(f.frames.size,0);assert.equal(f.events.size,0);assert.equal(f.docEvents.size,0);
});
test('guide refuses hidden, invalid, expired, or different target',()=>{
 for(const [prepare,op] of [
  [f=>{f.document.hidden=true;},{}],[f=>f.changeHit(),{}],
  [()=>{}, {x:Infinity}],[()=>{}, {x:-1}],[()=>{}, {zoom:0}],[()=>{}, {guideUntil:999}]]) {
  const f=fixture();prepare(f);assert.equal(f.show(op),false);assert.equal(f.host,undefined);
 }
});
test('guide is removed on scroll, resize, navigation, pointer input, or Escape',()=>{
 for(const event of ['scroll','resize','pagehide','popstate','hashchange','pointerdown']){
  const f=fixture();assert.equal(f.show(),true);f.events.get(event)();
  assert.equal(f.host.isConnected,false,event);assert.equal(f.frames.size,0,event);
 }
 const f=fixture();f.show();f.docEvents.get('keydown')({key:'Escape'});assert.equal(f.host.isConnected,false);
});
test('guide never retargets after geometry, URL, hit-test, visibility, or deadline changes',()=>{
 for(const mutate of [f=>{f.box.x+=4},f=>{f.context.location.href+='#new'},f=>f.changeHit(),
  f=>{f.node.isConnected=false},f=>{f.document.hidden=true},f=>f.setNow(11000)]){
  const f=fixture();assert.equal(f.show(),true);mutate(f);f.tick();
  assert.equal(f.host.isConnected,false);assert.equal(f.frames.size,0);
 }
});
test('a subsequent guide replaces its predecessor and expiry removes the current marker',()=>{
 const f=fixture();f.show();const first=f.host;f.show({id:'v456'});assert.equal(first.isConnected,false);
 assert.equal(f.host.isConnected,true);assert.equal(f.timers.size,1);
 [...f.timers.values()][0].h();assert.equal(f.host.isConnected,false);
});

test('Chromium isolated-world marker never intercepts a user click or moves focus',
 {skip:!process.env.PLAYWRIGHT_EXECUTABLE},async()=>{
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 try{
  const page=await browser.newPage({viewport:{width:800,height:600}});
  await page.setContent('<input id="editor"><button id="target" style="position:absolute;left:100px;top:100px;width:150px;height:60px">Target</button>');
  await page.evaluate(()=>{window.clicks=0;document.querySelector('#target').onclick=()=>window.clicks++;document.querySelector('#editor').focus();});
  const cdp=await page.context().newCDPSession(page);
  const {frameTree}=await cdp.send('Page.getFrameTree');
  const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:frameTree.frame.id,worldName:'mouse-guide-test'});
  const result=await cdp.send('Runtime.evaluate',{contextId:executionContextId,returnByValue:true,expression:
   '('+pageGuide.toString()+')({id:"v-test",x:150,y:125,zoom:1,guideUntil:Date.now()+5000},document.elementFromPoint(150,125))'});
  assert.equal(result.result.value,true);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'editor');
  assert.equal(await page.evaluate(()=>document.elementFromPoint(150,125).id),'target');
  assert.equal(await page.evaluate(()=>window.clicks),0);
  await page.mouse.click(150,125);
  assert.equal(await page.evaluate(()=>window.clicks),1);
  await page.waitForFunction(()=>!document.documentElement.querySelector(':scope > div[aria-hidden="true"]'));
 }finally{await browser.close();}
});

test('numbered frame is cleared without focus or click',()=>{
 const f=fixture();assert.equal(f.show({step:2,label:'Настройки',shape:'frame'}),true);
 f.events.get('scroll')();assert.equal(f.host.isConnected,false);assert.equal(f.focused+f.clicked,0);
});
