'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

// The actual renderer delegates run against an owned event/modal DOM model.
// This checks activation ordering; native CGEvent, hit and pixels remain CI proof.
const production=fs.readFileSync(path.join(__dirname,'mouse/overlays.js'),'utf8');
function deferred(){let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};}
function fixture({language=false,disabled=false}={}){
 const listeners=new Map(),prepareGate=deferred(),nativeGate=deferred(),calls=[],errors=[];let prepares=0,restores=0,document;
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 function matches(node,selector){return selector.split(',').some(part=>{
  part=part.trim();if(part==='dialog[open]:not([data-nonmodal])')return node.localName==='dialog'&&node.open&&node.dataset.nonmodal===undefined;
  if(part.startsWith('#'))return node.id===part.slice(1);
  const attribute=/^\[([\w-]+)(?:=([^\]]+))?\]$/.exec(part);
  if(attribute)return attribute[2]===undefined?node.getAttribute(attribute[1])!==null:node.getAttribute(attribute[1])===attribute[2].replace(/^['"]|['"]$/g,'');
  return node.localName===part;
 });}
 class Element{
  constructor(tag){this.nodeType=1;this.localName=tag;this.children=[];this.parentNode=null;this.dataset={};this.style={};this.attributes=new Map();this.events=new Map();this.open=false;this.disabled=false;this.className='';this.value='';this.textContent='';this.showCount=0;}
  get isConnected(){return this===document.body||!!this.parentNode?.isConnected;}
  get classList(){return{contains:name=>this.className.split(/\s+/).includes(name),toggle:(name,on)=>{const values=new Set(this.className.split(/\s+/).filter(Boolean));if(on??!values.has(name))values.add(name);else values.delete(name);this.className=[...values].join(' ');},add:name=>{this.className+=' '+name;}};}
  append(...children){for(const child of children){child.parentNode=this;this.children.push(child);}}
  replaceChildren(...children){for(const child of this.children)child.parentNode=null;this.children=[];this.append(...children);}
  querySelectorAll(selector){return descendants(this).filter(node=>matches(node,selector));}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  getAttribute(name){if(name==='open')return this.open?'':null;return this.attributes.get(name)??null;}
  setAttribute(name,value){this.attributes.set(name,String(value));}
  addEventListener(name,callback){if(!this.events.has(name))this.events.set(name,[]);this.events.get(name).push(callback);}
  dispatchEvent(event){event.target??=this;for(const callback of this.events.get(event.type)||[])callback(event);return!event.defaultPrevented;}
  focus(){document.activeElement=this;}
  getBoundingClientRect(){return{x:40,y:90,left:40,top:90,right:240,bottom:122,width:200,height:32};}
  showModal(){assert.equal(this.isConnected,true);this.showCount++;this.open=true;}
  close(){this.open=false;this.dispatchEvent({type:'close'});}
 }
 class Select extends Element{constructor(){super('select');this.options=[{value:'one',textContent:'First',selected:true},{value:'two',textContent:'Second',selected:false}];}}
 document={body:new Element('body'),documentElement:Object.assign(new Element('html'),{lang:'en'}),activeElement:null,
  createElement:tag=>tag==='select'?new Select():new Element(tag),querySelector:selector=>document.body.querySelector(selector),querySelectorAll:selector=>document.body.querySelectorAll(selector),
  addEventListener(name,callback,capture=false){if(!listeners.has(name))listeners.set(name,[]);listeners.get(name).push({callback,capture});},
 };
 const context={document,HTMLSelectElement:Select,MutationObserver:class{observe(){}},innerWidth:1200,innerHeight:800,Event:class{constructor(type,options={}){Object.assign(this,{type,...options});}}};
 vm.createContext(context);vm.runInContext(production,context);
 const overlays=context.createMouseOverlays({prepare:()=>{prepares++;return prepareGate.promise;},N:{overlay:state=>{calls.push({...state});return state.blocked?nativeGate.promise:Promise.resolve();}},restore:()=>{restores++;},error:message=>errors.push(message)});
 const select=new Select();select.id=language?'settings-language':'owned-select';select.value=language?'ru':'one';select.disabled=disabled;document.body.append(select);
 const chooser=document.querySelector('#choice-dialog');
 function emit(type,target=select,details={}){
  const event={type,target,button:0,bubbles:true,isTrusted:false,defaultPrevented:false,propagationStopped:false,
   preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.propagationStopped=true;},...details};
  for(const {callback,capture} of listeners.get(type)||[])if(capture)callback(event);
  if(!event.propagationStopped)target.dispatchEvent(event);
  for(const {callback,capture} of listeners.get(type)||[])if(!capture&&!event.propagationStopped)callback(event);
  return event;
 }
 async function flush(){for(let i=0;i<12;i++)await Promise.resolve();assert.deepEqual(errors,[]);}
 return{document,select,chooser,overlays,calls,prepareGate,nativeGate,emit,flush,counts:()=>({prepares,restores})};
}

for(const language of [false,true])test((language?'Settings language':'generic select')+' waits for completed click, preparation and native overlay ACK',async()=>{
 const f=fixture({language}),clicked=[];f.select.addEventListener('click',event=>clicked.push({target:event.target,modalOpen:f.chooser.open}));
 const down=f.emit('pointerdown');await f.flush();
 assert.equal(down.defaultPrevented,true,'Keep the native select popup suppressed');
 assert.equal(f.counts().prepares,0,'Pressing down must not run asynchronous modal preparation');
 assert.equal(f.calls.length,0);assert.equal(f.chooser.open,false);assert.equal(f.overlays.active(),false);
 f.emit('pointerup');await f.flush();assert.equal(f.counts().prepares,0);assert.equal(f.chooser.open,false);
 const click=f.emit('click');await f.flush();
 assert.equal(click.defaultPrevented,true);assert.equal(clicked.length,1);assert.equal(clicked[0].target,f.select);assert.equal(clicked[0].modalOpen,false,'The completed click reaches its original select before opening');
 assert.equal(f.counts().prepares,1);assert.equal(f.calls.length,0);assert.equal(f.chooser.open,false);
 f.prepareGate.resolve();await f.flush();assert.deepEqual(f.calls,[{sequence:1,blocked:true}]);assert.equal(f.overlays.active(),true);assert.equal(f.chooser.open,false,'Wait for the native barrier acknowledgement');
 f.nativeGate.resolve();await f.flush();assert.equal(f.chooser.open,true);assert.equal(f.chooser.showCount,1);assert.equal(f.chooser.dataset.select,f.select.id);
});

test('repeated clicks cannot duplicate preparation, the native hold or an open chooser',async()=>{
 const f=fixture();f.emit('click');f.emit('click');await f.flush();assert.equal(f.counts().prepares,1);assert.equal(f.calls.length,0);
 f.prepareGate.resolve();await f.flush();f.emit('click');await f.flush();assert.equal(f.counts().prepares,1);assert.equal(f.calls.length,1);assert.equal(f.chooser.open,false);
 f.nativeGate.resolve();await f.flush();f.emit('click');await f.flush();assert.equal(f.counts().prepares,1);assert.equal(f.calls.length,1);assert.equal(f.chooser.showCount,1);
 f.chooser.close();await f.flush();assert.equal(f.overlays.active(),false);assert.equal(f.calls.at(-1).blocked,false);
 f.emit('click');await f.flush();assert.equal(f.counts().prepares,2);assert.equal(f.chooser.showCount,2,'A subsequent completed gesture can reopen the chooser');
});

test('cancelled or abandoned pointer gestures never prepare or open the chooser',async()=>{
 for(const finish of ['pointercancel','release-elsewhere']){
  const f=fixture(),outside=f.document.createElement('button');f.document.body.append(outside);
  f.emit('pointerdown');await f.flush();
  if(finish==='pointercancel')f.emit('pointercancel');else f.emit('pointerup',outside);
  f.prepareGate.resolve();f.nativeGate.resolve();await f.flush();
  assert.equal(f.counts().prepares,0,finish);assert.equal(f.calls.length,0,finish);assert.equal(f.chooser.open,false,finish);assert.equal(f.overlays.active(),false,finish);
 }
});

test('disabled selects, nonprimary buttons and nonselect targets do not activate',async()=>{
 for(const kind of ['disabled','middle','secondary','nonselect']){
  const f=fixture({disabled:kind==='disabled'}),target=kind==='nonselect'?f.document.createElement('button'):f.select,button=kind==='middle'?1:kind==='secondary'?2:0;
  f.emit('pointerdown',target,{button});f.emit('pointerup',target,{button});f.emit('click',target,{button});
  f.prepareGate.resolve();f.nativeGate.resolve();await f.flush();
  assert.equal(f.counts().prepares,0,kind);assert.equal(f.calls.length,0,kind);assert.equal(f.chooser.open,false,kind);
 }
});

test('Space, Enter and both arrow keys retain select activation with the same native barrier',async()=>{
 for(const key of [' ','Enter','ArrowDown','ArrowUp']){
  const f=fixture(),event=f.emit('keydown',f.select,{key});await f.flush();
  assert.equal(event.defaultPrevented,true,key);assert.equal(f.counts().prepares,1,key);assert.equal(f.calls.length,0,key);assert.equal(f.chooser.open,false,key);
  f.prepareGate.resolve();await f.flush();assert.equal(f.calls.length,1,key);assert.equal(f.chooser.open,false,key);
  f.nativeGate.resolve();await f.flush();assert.equal(f.chooser.open,true,key);assert.equal(f.chooser.showCount,1,key);
 }
 for(const key of ['Tab','Escape','a']){
  const f=fixture(),event=f.emit('keydown',f.select,{key});await f.flush();
  assert.equal(event.defaultPrevented,false,key);assert.equal(f.counts().prepares,0,key);assert.equal(f.calls.length,0,key);
 }
});
