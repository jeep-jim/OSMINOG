'use strict';
// The shipped locale module runs against its real DOM traversal contract.
// Saved room state is read-only; these checks never rewrite a user profile.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {DesktopBank}=require('./mouse-desktops.cjs'),L=require('./mouse/layout.js');
const source=fs.readFileSync(path.join(__dirname,'mouse/i18n.js'),'utf8');
function fixture(platform='darwin'){
 const elements=[],document={title:'Technical bundle title',documentElement:{lang:'ru'},body:{contains:node=>elements.includes(node)||elements.some(e=>e.text===node)}};
 function element(text,attributes={}){
  const attrs={...attributes},e={attrs,parentElement:null,text:{nodeType:3,data:text,parentElement:null},setAttribute(k,v){attrs[k]=String(v);},getAttribute:k=>attrs[k]??null,hasAttribute:k=>Object.hasOwn(attrs,k),closest(selector){return selector.includes('[data-mouse-literal-text]')&&this.hasAttribute('data-mouse-literal-text')?this:null;}};
  Object.defineProperty(e,'textContent',{get:()=>e.text.data,set:v=>{e.text.data=String(v);}});e.text.parentElement=e;elements.push(e);return e;
 }
 document.createTreeWalker=()=>{const nodes=elements.map(e=>e.text);return{nextNode:()=>nodes.shift()||null};};
 document.querySelectorAll=()=>elements.filter(e=>['title','aria-label','placeholder'].some(k=>e.hasAttribute(k)));
 const context={document,MouseNative:{platform},NodeFilter:{SHOW_TEXT:4},MutationObserver:class{observe(){}},queueMicrotask};
 vm.runInNewContext(source,context);return{document,element,locale:context.MouseLocale};
}
test('Mac visible rooms and Home labels survive Russian-English-Russian changes',()=>{
 const f=fixture(),rooms=f.element('Рабочие столы'),controls=f.element('Управление браузером',{'aria-label':'Закрыть браузер'}),history=f.element('История сетки');
 f.locale.apply('ru');assert.equal(rooms.textContent,'Комнаты');assert.equal(controls.textContent,'Управление Домом');assert.equal(controls.getAttribute('aria-label'),'Закрыть Дом');assert.equal(history.textContent,'История окон');assert.equal(f.document.title,'Дом Mouse');
 f.locale.apply('en');assert.equal(rooms.textContent,'Rooms');assert.equal(controls.textContent,'Home controls');assert.equal(controls.getAttribute('aria-label'),'Quit Home');assert.equal(history.textContent,'Window history');assert.equal(f.document.title,'Mouse Home');
 f.locale.apply('ru');assert.equal(rooms.textContent,'Комнаты');assert.equal(controls.getAttribute('aria-label'),'Закрыть Дом');assert.equal(history.textContent,'История окон');
});
test('only the exact saved default for the matching room id gets a display alias',()=>{
 const f=fixture(),saved={items:Array.from({length:5},(_,i)=>({id:'desk-'+(i+1),name:'Стол '+(i+1),layout:{slots:{p1:'tab-'+i}}}))},before=JSON.stringify(saved);
 for(const [i,room]of saved.items.entries()){assert.equal(f.locale.roomName(room),'Комната '+(i+1));assert.equal(f.locale.roomName(room,{platform:'darwin',locale:'en'}),'Room '+(i+1));}
 for(const room of [{id:'desk-1',name:'Стол 2'},{id:'desk-1',name:'Стол 1 '},{id:'desk-6',name:'Стол 6'},{id:'desk-3',name:'Моя комната'},{id:'desk-4',name:'Rooms'}])assert.equal(f.locale.roomName(room,{platform:'darwin',locale:'en'}),room.name);
 assert.equal(JSON.stringify(saved),before,'Names, ids and layouts are not migrated or saved by localization');
});
test('a real partial Mac bank creates localizable missing rooms and preserves its saved room across reload',()=>{
 const f=fixture(),preferences={tree:L.preset(2),slots:{p1:'owned-one',p2:'owned-two'},tabOrder:['owned-two','owned-one'],active:'p2',theme:'dark'};
 const seed=new DesktopBank(null,preferences,'darwin');seed.assign('owned-one');seed.assign('owned-two');
 const saved=seed.snapshot();saved.items=saved.items.filter(room=>room.id==='desk-3');saved.items[0].name='Mouse59 preserved room';const before=structuredClone(saved);
 const bank=new DesktopBank(saved,preferences,'darwin');assert.deepEqual(saved,before);assert.equal(bank.active,'desk-3');assert.deepEqual({...bank.members},before.members);assert.deepEqual(bank.items[0],before.items[0]);
 assert.deepEqual(bank.items.map(room=>room.id),['desk-3','desk-1','desk-2','desk-4','desk-5']);
 for(const room of bank.items){const number=room.id.slice(5),expected=room.id==='desk-3'?room.name:null;
  assert.equal(f.locale.roomName(room,{platform:'darwin',locale:'ru'}),expected||'Комната '+number);
  assert.equal(f.locale.roomName(room,{platform:'darwin',locale:'en'}),expected||'Room '+number);
 }
 const snapshot=bank.snapshot(),reloaded=new DesktopBank(snapshot,bank.preferences(),'darwin');assert.deepEqual(reloaded.snapshot(),snapshot);assert.deepEqual(reloaded.preferences(),bank.preferences());
});
test('padding never renames existing default-looking custom names or changes Windows/Linux defaults',()=>{
 const seed=new DesktopBank(null,{},'darwin').snapshot();seed.items=seed.items.filter(room=>['desk-1','desk-3'].includes(room.id));seed.items[0].name='Стол 2';seed.items[1].name='Комнаты';const before=structuredClone(seed);
 for(const platform of ['darwin','win32','linux']){
  const bank=new DesktopBank(seed,{},platform),f=fixture(platform);assert.deepEqual(seed,before);assert.deepEqual(bank.items.slice(0,2),before.items);assert.equal(bank.active,seed.active);
  assert.equal(f.locale.roomName(bank.items[0],{platform,locale:'en'}),'Стол 2');assert.equal(f.locale.roomName(bank.items[1],{platform,locale:'en'}),'Комнаты');
  const added=bank.items.slice(2);assert.deepEqual(added.map(room=>room.id),['desk-2','desk-4','desk-5']);
  assert.deepEqual(added.map(room=>room.name),platform==='darwin'?['Стол 2','Стол 4','Стол 5']:['Стол 3','Стол 4','Стол 5']);
  if(platform==='darwin')assert.deepEqual(added.map(room=>f.locale.roomName(room,{platform,locale:'en'})),['Room 2','Room 4','Room 5']);
 }
});
test('custom room names are literal even when they match product labels',()=>{
 const f=fixture();for(const name of ['Рабочие столы','История сетки','Mouse Browser','Home','Комнаты']){const node=f.element('');f.locale.literalText(node,name);f.locale.literalAttribute(node,'aria-label',name+' — текущая комната');f.locale.apply('en');assert.equal(node.textContent,name);assert.equal(node.getAttribute('aria-label'),name+' — текущая комната');f.locale.apply('ru');assert.equal(node.textContent,name);}
});
test('Windows and Linux keep their existing vocabulary and technical window title',()=>{
 for(const platform of ['win32','linux']){const f=fixture(platform),rooms=f.element('Рабочие столы'),controls=f.element('Управление браузером');f.locale.apply('ru');assert.equal(rooms.textContent,'Рабочие столы');f.locale.apply('en');assert.equal(rooms.textContent,'Desktops');assert.equal(controls.textContent,'Browser controls');assert.equal(f.document.title,'Technical bundle title');assert.equal(f.locale.roomName({id:'desk-1',name:'Стол 1'}),'Стол 1');}
});
test('window history descriptions and new appearance labels have complete English text',()=>{
 const f=fixture(),label=text=>f.locale.label(text,{platform:'darwin',locale:'en'});
 assert.equal(label('Предыдущая сетка · Размеры окон'),'Previous window arrangement · Window sizes');
 assert.equal(label('Повторить изменение · Режим стола'),'Redo window arrangement · Room mode');
 assert.equal(label('Комнаты и окна'),'Rooms and windows');assert.equal(label('Фон комнаты'),'Room background');
 assert.equal(label('Общие'),'General');assert.equal(label('Тема Дома'),'Home theme');assert.equal(label('Стекло'),'Glass');assert.equal(label('Насыщенность цвета'),'Color saturation');
 assert.equal(label('Ваши закладки и пароли из другого браузера.'),'Your bookmarks and passwords from another browser.');
 assert.equal(label('Установщик открыт. Перетащите Mouse Browser в «Программы».'),'Installer opened. Drag Mouse Browser to Applications.');
});
test('the separate Flash window uses Mac-only room labels from the native UI config',()=>{
 const flash=fs.readFileSync(path.join(__dirname,'mouse/flash/flash.js'),'utf8'),start=flash.indexOf('  const roomText='),end=flash.indexOf('  let accountTimer=',start);assert.ok(start>=0&&end>start);
 for(const [platform,locale,expected]of [['darwin','ru','Показать текущую комнату'],['darwin','en','Share the current room'],['win32','en','existing']]){
  const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'existing',attrs:{},setAttribute(k,v){this.attrs[k]=v;}});return nodes.get(id);},context={config:{platform,locale},$};
  vm.runInNewContext(flash.slice(start,end)+'\nroomLabels();globalThis.mapRoomText=roomText;',context);
  assert.equal($('home-title').textContent,expected);
  assert.equal(context.mapRoomText('custom-Стол-1.txt'),'custom-Стол-1.txt','File names are never renamed');
  if(platform==='darwin'){assert.equal(context.mapRoomText('Вернись к текущему столу'),locale==='en'?'Return to the current room':'Вернись в текущую комнату');assert.equal($('home-session').attrs['aria-label'],locale==='en'?'Room sharing':'Показ комнаты');}
 }
});
