'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Tray=require('./mouse/notification-tray.js'),createDOM=require('./testfixtures/mouse-account-dom.cjs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
const icon='data:image/png;base64,YQ==';
const tab=(id,count=1,extra={})=>({id,url:'https://mail.test/inbox/'+id,title:'('+count+') Mail '+id,favicon:'https://mail.test/icon.png',lane:'main',trayUnread:count,...extra});
const state=(tabs=[tab('one',4),tab('two',100)])=>({snapshot:{epoch:'normal-profile',revision:1},desktopId:'desk-1',desktops:{items:[{id:'desk-1',name:'Стол 1',tabs:[tabs[0]].filter(Boolean)},{id:'desk-2',name:'Работа <личное>',tabs:tabs.slice(1)}]}});
function fixture(t,{platform='darwin',load=async()=>icon,activate=async()=>{},width=1440}={}){
 const document=createDOM(),prototype=Object.getPrototypeOf(document.body),oldLocale=globalThis.MouseLocale,localeListeners=new Set(),events=new Map(),requests=[],activated=[],errors=[],observers=[];
 prototype.remove=function(){if(this.parentElement){this.parentElement.children=this.parentElement.children.filter(child=>child!==this);this.parentElement=null;}};
 prototype.insertBefore=function(node,anchor){if(node===anchor)return;node.remove();const index=anchor?this.children.indexOf(anchor):this.children.length;node.parentElement=this;this.children.splice(index,0,node);};
 prototype.after=function(...nodes){const parent=this.parentElement;if(!parent)return;const next=parent.children[parent.children.indexOf(this)+1]||null;for(const node of nodes)parent.insertBefore(node,next);};
 prototype.removeEventListener=function(type,handler){this.events.set(type,(this.events.get(type)||[]).filter(value=>value!==handler));};
 prototype.matches=function(selector){return selector===':popover-open'?this.popoverOpen===true:selector===':modal'?this.modal===true&&this.open:false;};
 prototype.showPopover=function(){assert.equal(this.getAttribute('popover'),'manual');this.popoverOpen=true;};
 prototype.hidePopover=function(){this.popoverOpen=false;};
 Object.defineProperty(prototype,'src',{configurable:true,get(){return this.getAttribute('src')||'';},set(value){this.setAttribute('src',value);}});
 document.defaultView={getComputedStyle:()=>({paddingRight:'8px'}),addEventListener:(name,fn)=>events.set(name,fn),removeEventListener:(name,fn)=>{if(events.get(name)===fn)events.delete(name);},MutationObserver:class{constructor(callback){this.callback=callback;observers.push(this);}observe(){this.active=true;}disconnect(){this.active=false;}}};
 document.body.innerHTML='<footer id="statusbar"><div id="footer-left"></div><div id="footer-right"><button>Tool</button></div><button id="desktops-button"></button></footer>';
 const footer=document.querySelector('#statusbar'),home=document.querySelector('#desktops-button'),tools=document.querySelector('#footer-right');
 footer.rect={left:0,right:width,width,top:772,bottom:800,height:28};home.rect={left:width/2-18,right:width/2+18,top:777,bottom:800,width:36,height:23};tools.rect={left:width-408,right:width-8,width:400,top:772,bottom:800,height:28};tools.scrollWidth=400;
 globalThis.MouseLocale={roomName:(room,{locale})=>room.id==='desk-1'&&room.name==='Стол 1'?(locale==='en'?'Room 1':'Комната 1'):room.name,onChange:listener=>{localeListeners.add(listener);return()=>localeListeners.delete(listener);}};
 const m={ready:true,locale:'ru',privateMode:false,switching:false,state:state()},api=Tray.create({button:home,model:m,native:{platform,favicon:async id=>{requests.push(id);return load(id);}},activate:async value=>{activated.push(value);return activate(value);},status:message=>errors.push(message),document});
 t.after(()=>{api?.dispose();globalThis.MouseLocale=oldLocale;});
 return{api,m,document,footer,home,tools,requests,activated,errors,events,localeListeners,observers,
  notifySurface(){for(const observer of observers)if(observer.active)observer.callback([{type:'attributes',target:{tagName:'DIALOG'}}]);},
  sync(){api.sync(m.state);},button:id=>api.element.querySelector('[data-tab="'+id+'"]'),locale(value){m.locale=value;for(const listener of localeListeners)listener();}};
}

test('tray reads one explicit count per HTTP(S) window, never aggregates a host or invents a title count',()=>{
 const data=state([tab('one',4),tab('two',2),tab('disabled',0),tab('plain',0,{title:'(77) Site'}),tab('invalid',NaN),tab('fraction',1.5),tab('side',8,{lane:'side'}),tab('preview',8,{previewOf:'one'}),tab('internal',8,{internal:true}),tab('local',8,{url:'file:///owned/report'}),tab('credential',8,{url:'https://user:secret@mail.test/'}),tab('one',91)]),before=structuredClone(data);
 const items=Tray.windows(data);assert.deepEqual(items.map(({id,desk,count})=>({id,desk,count})),[{id:'one',desk:'desk-1',count:4},{id:'two',desk:'desk-2',count:2}]);assert.deepEqual(data,before);
 for(const [number,label]of [[1,'1'],[99,'99'],[100,'99+'],[999999,'99+']])assert.equal(Tray.countLabel(number),label);
});
test('unsupported platform create mounts nothing and registers no locale, resize or favicon work',t=>{
 for(const platform of ['linux']){const f=fixture(t,{platform});assert.equal(f.api,null);assert.equal(f.document.querySelector('#mouse-notification-tray'),null);assert.equal(f.events.size,0);assert.equal(f.localeListeners.size,0);assert.deepEqual(f.requests,[]);}
});
for(const platform of ['darwin','win32']) test('window controls preserve identity across count changes and open their exact owning room'+' · '+platform,async t=>{
 const f=fixture(t,{platform});f.sync();await tick();const first=f.button('one'),second=f.button('two');
 assert.equal(f.home.parentElement.children.indexOf(f.api.element),f.home.parentElement.children.indexOf(f.home)+1);
 assert.equal(f.api.element.children.length,2);assert.equal(first.querySelector('.notification-tray-count').textContent,'4');assert.equal(second.querySelector('.notification-tray-count').textContent,'99+');
 assert.equal(second.dataset.count,'100');assert.match(first.getAttribute('aria-label'),/Открыть окно:.*Mail one\nКомната 1 · mail.test\nЧисло из заголовка сайта: 4/);
 assert.match(second.getAttribute('title'),/Работа <личное>.*\nЧисло из заголовка сайта: 100/);assert.equal(second.hasAttribute('data-mouse-literal-title'),true);
 assert.deepEqual(f.requests,['one','two']);assert.equal(first.querySelector('img').src,icon);
 f.m.state.desktops.items[0].tabs[0].trayUnread=7;f.sync();assert.equal(f.button('one'),first);assert.equal(first.querySelector('.notification-tray-count').textContent,'7');assert.deepEqual(f.requests,['one','two']);
 const before=structuredClone(f.m.state);await second.onclick();assert.deepEqual(f.activated,[{desk:'desk-2',id:'two'}]);assert.deepEqual(f.m.state,before);
 f.locale('en');assert.match(first.getAttribute('aria-label'),/Open window:.*\nRoom 1 · mail.test\nNumber from the site title: 7/);assert.match(second.getAttribute('title'),/Работа <личное>/);
});
for(const platform of ['darwin','win32']) test('removed, disabled-site and stale-workspace controls cannot activate a window'+' · '+platform,async t=>{
 const f=fixture(t,{platform});f.sync();const first=f.button('one'),second=f.button('two');
 f.m.ready=false;await first.onclick();f.m.ready=true;
 f.m.state.desktops.items[0].tabs[0].trayUnread=0;await first.onclick();f.sync();assert.equal(f.button('one'),null);
 f.m.privateMode=true;await second.onclick();assert.deepEqual(f.activated,[]);
 f.m.state=state([tab('private',2)]);f.m.state.snapshot.epoch='private-profile';f.sync();assert.deepEqual(f.api.element.children.map(node=>node.dataset.tab),['private']);await second.onclick();assert.deepEqual(f.activated,[]);
 await f.button('private').onclick();assert.deepEqual(f.activated,[{desk:'desk-1',id:'private'}]);
 f.api.clear();assert.equal(f.api.element.hidden,true);assert.equal(f.api.element.children.length,0);assert.equal(f.footer.dataset.notificationTray,undefined);assert.equal(f.footer.style.getPropertyValue('--notification-tools-max'),'');
});
for(const platform of ['darwin','win32']) test('a switch snapshot cannot strand buttons disabled when no later state event arrives'+' · '+platform,async t=>{
 const f=fixture(t,{platform});f.m.switching=true;f.sync();const control=f.button('two');assert.equal(control.disabled,false);
 f.m.switching=false;await control.onclick();assert.deepEqual(f.activated,[{desk:'desk-2',id:'two'}]);assert.equal(control.disabled,false);
});
for(const platform of ['darwin','win32']) test('late favicon replies cannot cross navigation, clear, private or profile boundaries'+' · '+platform,async t=>{
 const pending=[],f=fixture(t,{platform,load:id=>{const work=deferred();pending.push({id,...work});return work.promise;}});f.sync();await tick();assert.equal(pending.length,2);
 const original=f.button('one').querySelector('img');f.m.state.desktops.items[0].tabs[0].url='https://different.test/';f.sync();pending[0].resolve(icon);await tick();assert.equal(original.src,'globe.svg');
 f.api.clear();pending[1].resolve(icon);await tick();assert.equal(f.api.element.hidden,true);assert.equal(f.api.element.children.length,0);assert.equal(original.src,'');
 f.m.privateMode=true;f.m.state=state([tab('private',3)]);f.m.state.snapshot.epoch='private-profile';f.sync();await tick();const privateImage=f.button('private').querySelector('img'),last=pending.findLast(row=>row.id==='private');
 f.m.state.snapshot.epoch='another-account';last.resolve(icon);await tick();assert.equal(privateImage.src,'globe.svg');f.sync();assert.notEqual(f.button('private').querySelector('img'),privateImage);assert.equal(privateImage.src,'');
 for(const row of pending)row.resolve('');await tick();
});
for(const platform of ['darwin','win32']) test('icon requests are bounded and remote replies never become image sources'+' · '+platform,async t=>{
 const pending=[],f=fixture(t,{platform,load:id=>{const work=deferred();pending.push({id,...work});return work.promise;}});f.m.state=state(Array.from({length:12},(_,index)=>tab('window-'+index,index+1)));f.sync();await tick();assert.equal(pending.length,2);
 assert.equal(f.api.element.children.length,12);pending[0].resolve('https://not-a-data-icon.test/favicon.png');await tick();assert.equal(pending.length,3);assert.equal(f.button('window-0').querySelector('img').src,'globe.svg');
 f.api.clear();for(const work of pending)work.resolve(icon);await tick();assert.equal(pending.length,3,'Cleared queued icons never start');assert.equal(f.api.element.children.length,0);
});
for(const platform of ['darwin','win32']) test('one pending activation cannot be repeated and its late error stays in its original workspace'+' · '+platform,async t=>{
 const work=deferred(),f=fixture(t,{platform,activate:()=>work.promise});f.sync();const control=f.button('one'),first=control.onclick();await control.onclick();assert.deepEqual(f.activated,[{desk:'desk-1',id:'one'}]);assert.equal(control.disabled,true);
 f.api.clear();work.reject(Error('Old workspace error'));await first;assert.deepEqual(f.errors,[]);assert.equal(f.api.element.children.length,0);
});
for(const platform of ['darwin','win32']) test('footer allocation preserves Home centre and disjoint circles/tools at wide, narrow and zoomed sizes'+' · '+platform,()=>{
 for(const width of [800,1024,1440,1920])for(const count of [1,3,99])for(const toolsWidth of [310,400,560]){
  const home={left:width/2-18,right:width/2+18},before={...home},shape=Tray.geometry({bar:{left:0,width},home,toolsWidth,count});
  assert.deepEqual(home,before);assert.equal(shape.left,home.right+10);assert.ok(shape.width>=34&&shape.width<=Math.min(4,count)*34);
  assert.ok(shape.left+shape.width+8+shape.toolsMaxWidth<=width-8);assert.equal(shape.scrollingTools,toolsWidth>shape.toolsMaxWidth);
  if(width>=1440&&toolsWidth===400)assert.equal(shape.scrollingTools,false);
 }
 const offset=Tray.geometry({bar:{left:40,width:800},home:{right:458},toolsWidth:400,count:3});assert.equal(offset.left,428);
 assert.equal(Tray.geometry({bar:{left:0,width:0},home:{right:0},toolsWidth:400,count:3}),null);
});
for(const platform of ['darwin','win32']) test('clear restores footer allocation; dispose removes observers and locale subscriptions'+' · '+platform,t=>{
 const f=fixture(t,{platform,width:800});f.sync();assert.equal(f.footer.dataset.notificationTray,'true');assert.equal(f.api.element.style.getPropertyValue('--notification-tray-left'),'428px');assert.equal(f.api.element.style.getPropertyValue('--notification-tray-width'),'34px');
 assert.ok(Number.parseFloat(f.footer.style.getPropertyValue('--notification-tools-max'))<400);assert.equal(f.localeListeners.size,1);assert.equal(f.events.has('resize'),true);
 f.api.dispose();f.api.clear();assert.equal(f.localeListeners.size,0);assert.equal(f.events.size,0);assert.equal(f.document.querySelector('#mouse-notification-tray'),null);assert.equal(f.footer.dataset.notificationTray,undefined);
});
for(const platform of ['darwin','win32']) test('open Home hosts the same real tray buttons as a manual popover and restores them on close'+' · '+platform,async t=>{
 const f=fixture(t,{platform});f.sync();const element=f.api.element,control=f.button('two'),home=f.document.createElement('dialog');home.id='desktop-tray';home.modal=true;home.open=true;home.hidden=false;f.document.body.append(home);f.notifySurface();
 assert.equal(element.parentElement,home);assert.equal(element.matches(':popover-open'),true);assert.equal(element.dataset.homePopover,'true');assert.equal(element.style.getPropertyValue('--notification-tray-top'),'772px');assert.equal(f.button('two'),control);
 let stopped=0;element.dispatch('pointerdown',{stopPropagation(){stopped++;}});assert.equal(stopped,1);
 await control.onclick();assert.deepEqual(f.activated,[{desk:'desk-2',id:'two'}]);
 home.open=false;f.notifySurface();assert.equal(element.parentElement,f.footer);assert.equal(element.matches(':popover-open'),false);assert.equal(element.dataset.homePopover,undefined);assert.equal(f.button('two'),control);
 element.dispatch('pointerdown',{stopPropagation(){stopped++;}});assert.equal(stopped,1,'Ordinary footer events keep their existing propagation');
 home.open=true;f.notifySurface();f.api.clear();assert.equal(element.parentElement,f.footer);assert.equal(element.matches(':popover-open'),false);assert.equal(element.hidden,true);
});
for(const platform of ['darwin','win32']) test('the Home tray never remains above another modal and missing Popover support fails explicitly'+' · '+platform,t=>{
 const f=fixture(t,{platform});f.sync();const home=f.document.createElement('dialog');home.id='desktop-tray';home.modal=true;home.open=true;f.document.body.append(home);f.notifySurface();assert.equal(f.api.element.matches(':popover-open'),true);
 const account=f.document.createElement('dialog');account.id='account';account.modal=true;account.open=true;f.document.body.append(account);f.notifySurface();assert.equal(f.api.element.matches(':popover-open'),false);assert.equal(f.api.element.parentElement,f.footer);
 account.open=false;f.notifySurface();assert.equal(f.api.element.parentElement,home);assert.equal(f.api.element.matches(':popover-open'),true);
 home.open=false;f.notifySurface();f.api.element.showPopover=undefined;home.open=true;assert.throws(()=>f.notifySurface(),/requires the installed Popover API/);
});
