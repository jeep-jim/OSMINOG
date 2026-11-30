'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {mouseInterfaceLanguages,mouseLanguageSearch}=require('./mouse/overlays.js');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');

// Run the shipped chooser against a small event/DOM boundary. This proves when
// the native barrier is acquired; trusted OS targeting remains the native gate.
function activationFixture({hold=false,refuse=false}={}){
 const calls=[],errors=[],trace=[];let pending,restores=0,opened=0;
 class Element{
  constructor(tag){this.nodeType=1;this.localName=tag;this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.style={};this.attributes=new Map();this.listeners=new Map();this.disabled=false;this.open=false;this.isConnected=true;this.classList={toggle(){},add(){}};}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(name,value){this.attributes.set(name,String(value));}
  getAttribute(name){return this.attributes.get(name)??null;}
  addEventListener(type,fn){const list=this.listeners.get(type)||[];list.push(fn);this.listeners.set(type,list);}
  dispatch(type,details={}){const event={type,target:this,button:0,defaultPrevented:false,...details,preventDefault(){this.defaultPrevented=true;},stopPropagation(){}};for(const fn of this.listeners.get(type)||[])fn(event);return event;}
  querySelectorAll(selector){const all=this.children.flatMap(child=>[child,...child.querySelectorAll('*')]);if(selector==='*')return all;return all.filter(child=>selector.split(',').some(part=>part.trim()===child.localName||part.trim()==='[aria-selected=true]'&&child.getAttribute('aria-selected')==='true'));}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  getBoundingClientRect(){return{x:200,y:100,left:200,top:100,right:400,bottom:132,width:200,height:32};}
  focus(){document.activeElement=this;}
  showModal(){this.open=true;opened++;trace.push('showModal');}
  close(){this.open=false;this.dispatch('close');}
 }
 class Select extends Element{
  constructor(){super('select');this.id='owned-select';this.value='first';this.options=[{value:'first',textContent:'First',selected:true},{value:'second',textContent:'Second',selected:false}];}
 }
 const document={body:new Element('body'),documentElement:{lang:'en'},listeners:new Map(),createElement:tag=>new Element(tag),addEventListener:Element.prototype.addEventListener,querySelectorAll(selector){return this.body.querySelectorAll(selector);},querySelector(selector){if(selector==='dialog[open]:not([data-nonmodal])')return this.querySelectorAll('dialog').find(node=>node.open&&node.dataset.nonmodal===undefined)||null;return this.querySelectorAll(selector)[0]||null;}};
 const context=vm.createContext({document,HTMLSelectElement:Select,innerWidth:1200,innerHeight:794,MutationObserver:class{observe(){}},Event:class{constructor(type,options){Object.assign(this,{type,...options});}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'mouse/overlays.js'),'utf8'),context);
 context.createMouseOverlays({N:{overlay:async value=>{calls.push({...value});trace.push(value.blocked?'barrier':'release');if(value.blocked&&refuse)throw Error('Owned native refusal');if(value.blocked&&hold)return new Promise(resolve=>{pending=resolve;});return true;}},restore(){restores++;},error:message=>errors.push(message)});
 const select=new Select();document.body.append(select);const chooser=document.querySelector('dialog');
 const dispatch=(type,target=select,details={})=>{trace.push(type);return Element.prototype.dispatch.call(document,type,{target,...details});};
 return{calls,errors,trace,select,chooser,document,dispatch,flush:()=>new Promise(resolve=>setImmediate(resolve)),resolve(){assert.ok(pending);pending(true);pending=null;},unhold(){hold=false;refuse=false;},counts:()=>({opened,restores})};
}

test('a primary select press suppresses the native popup but opens only after its completed click',async()=>{
 const f=activationFixture();const down=f.dispatch('pointerdown');await f.flush();
 assert.equal(down.defaultPrevented,true);assert.equal(f.chooser.open,false);assert.deepEqual(f.calls,[],'Pointerdown cannot acquire a modal barrier before mouseup');
 f.dispatch('pointerup');const click=f.dispatch('click');await f.flush();
 assert.equal(click.defaultPrevented,true);assert.equal(f.chooser.open,true);assert.equal(f.counts().opened,1);
 assert.ok(f.trace.indexOf('barrier')>f.trace.indexOf('click'),'The original target receives its click before the modal can change hit testing');
});

test('the chooser still waits for the actual native ACK and opens once across repeated clicks',async()=>{
 const f=activationFixture({hold:true});f.dispatch('pointerdown');f.dispatch('pointerup');f.dispatch('click');await f.flush();
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].blocked,true);assert.equal(f.chooser.open,false);
 f.dispatch('click');await f.flush();assert.equal(f.calls.length,1,'Pending activation cannot acquire a second barrier');
 f.resolve();await f.flush();assert.equal(f.chooser.open,true);assert.equal(f.counts().opened,1);
 f.dispatch('click');await f.flush();assert.equal(f.counts().opened,1,'An already-open chooser is not reopened');
});

test('dragging or cancelling a select press never opens the chooser without a matching click',async()=>{
 for(const release of ['pointerup','pointercancel']){
  const f=activationFixture();f.dispatch('pointerdown');f.dispatch(release,f.document.body);f.dispatch('click',f.document.body);await f.flush();
  assert.equal(f.chooser.open,false,release);assert.deepEqual(f.calls,[],release+' must not acquire the native barrier');
 }
});

test('disabled selects, nonprimary buttons and unrelated controls cannot activate the chooser',async()=>{
 const disabled=activationFixture();disabled.select.disabled=true;disabled.dispatch('pointerdown');disabled.dispatch('click');await disabled.flush();assert.deepEqual(disabled.calls,[]);
 for(const button of [1,2]){const f=activationFixture();const down=f.dispatch('pointerdown',f.select,{button}),click=f.dispatch('click',f.select,{button});await f.flush();assert.equal(down.defaultPrevented,false);assert.equal(click.defaultPrevented,false);assert.deepEqual(f.calls,[]);}
 const other=activationFixture();const down=other.dispatch('pointerdown',other.document.body),click=other.dispatch('click',other.document.body);await other.flush();assert.equal(down.defaultPrevented,false);assert.equal(click.defaultPrevented,false);assert.deepEqual(other.calls,[]);
});

test('a completed primary touch activation opens once while touch down alone does not',async()=>{
 const f=activationFixture();f.dispatch('pointerdown',f.select,{pointerType:'touch'});await f.flush();assert.deepEqual(f.calls,[]);
 f.dispatch('pointerup',f.select,{pointerType:'touch'});f.dispatch('click',f.select,{pointerType:'touch'});await f.flush();assert.equal(f.chooser.open,true);assert.equal(f.counts().opened,1);
});

test('Enter, Space and both arrow activations preserve keyboard behavior and pending-open deduplication',async()=>{
 for(const key of ['Enter',' ','ArrowDown','ArrowUp']){
  const f=activationFixture({hold:true}),event=f.dispatch('keydown',f.select,{key});await f.flush();assert.equal(event.defaultPrevented,true,key);assert.equal(f.calls.length,1,key);assert.equal(f.chooser.open,false,key);
  f.dispatch('keydown',f.select,{key});await f.flush();assert.equal(f.calls.length,1,key+' repeat');f.resolve();await f.flush();assert.equal(f.chooser.open,true,key);assert.equal(f.counts().opened,1,key);
 }
 const f=activationFixture();f.dispatch('keydown',f.select,{key:'Tab'});await f.flush();assert.deepEqual(f.calls,[]);
});

test('closing restores the original select and permits a later distinct activation',async()=>{
 const f=activationFixture();f.dispatch('click');await f.flush();f.chooser.close();await f.flush();assert.equal(f.document.activeElement,f.select);assert.equal(f.counts().restores,1);assert.equal(f.calls.at(-1).blocked,false);
 f.dispatch('click');await f.flush();assert.equal(f.chooser.open,true);assert.equal(f.counts().opened,2);
});

test('a refused native barrier never opens the chooser and releases the pending activation',async()=>{
 const f=activationFixture({refuse:true});f.dispatch('click');await f.flush();assert.equal(f.chooser.open,false);assert.ok(f.errors.length>0);assert.ok(f.errors.every(message=>message==='Owned native refusal'));assert.equal(f.counts().restores,1);assert.equal(f.calls.at(-1).blocked,false);
 f.unhold();f.dispatch('click');await f.flush();assert.equal(f.chooser.open,true);assert.equal(f.counts().opened,1);
});
test('existing interface locales remain the only selectable choices',()=>{
 const all=mouseInterfaceLanguages();
 assert.deepEqual(all.filter(x=>x.available).map(x=>x.code),['ru','en']);
 assert.equal(new Set(all.map(x=>x.code)).size,all.length);
 assert.ok(all.length>=70);
 assert.ok(all.every(x=>x.label&&x.english));
});
test('includes both common script and region variants',()=>{
 const codes=mouseInterfaceLanguages().map(x=>x.code);
 for(const code of ['zh-Hans','zh-Hant','pt-BR','pt-PT','ar','hi','bn','ja','ko','he','uk','kk','uz','vi','fa','am'])assert.ok(codes.includes(code),code);
});
test('filters by endonym, current English name and tag without touching locale state',()=>{
 assert.equal(mouseLanguageSearch('  Français ')[0].code,'fr');
 assert.equal(mouseLanguageSearch('Francais')[0].code,'fr');
 assert.equal(mouseLanguageSearch('japanese')[0].code,'ja');
 assert.equal(mouseLanguageSearch('العربية')[0].code,'ar');
 assert.equal(mouseLanguageSearch('zh-hant')[0].code,'zh-Hant');
 assert.deepEqual(mouseLanguageSearch('!missing!'),[]);
 assert.ok(mouseInterfaceLanguages().find(x=>x.code==='ja').available===false);
});
test('Russian language names find both Chinese scripts without enabling untranslated locales',()=>{
 assert.deepEqual(mouseLanguageSearch('  КИТАЙСКИЙ  ').map(x=>x.code),['zh-Hans','zh-Hant']);
 assert.deepEqual(mouseLanguageSearch('китайский').map(x=>x.available),[false,false]);
 for(const [name,code]of [['английский','en'],['русский','ru'],['японский','ja'],['французский','fr']])
  assert.equal(mouseLanguageSearch(name)[0]?.code,code,name);
 assert.deepEqual(mouseInterfaceLanguages().filter(x=>x.available).map(x=>x.code),['ru','en']);
});
