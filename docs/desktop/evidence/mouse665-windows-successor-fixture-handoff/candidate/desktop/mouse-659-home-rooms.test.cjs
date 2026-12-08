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
for(const platform of ['darwin','win32']) test('Desktop visible rooms and Home labels survive Russian-English-Russian changes'+' · '+platform,()=>{
 const f=fixture(platform),rooms=f.element('Рабочие столы'),controls=f.element('Управление браузером',{'aria-label':'Закрыть браузер'}),history=f.element('История сетки');
 f.locale.apply('ru');assert.equal(rooms.textContent,'Комнаты');assert.equal(controls.textContent,'Управление Домом');assert.equal(controls.getAttribute('aria-label'),'Закрыть Дом');assert.equal(history.textContent,'История окон');assert.equal(f.document.title,platform==='win32'?'Mouse':'Дом Mouse');
 f.locale.apply('en');assert.equal(rooms.textContent,'Rooms');assert.equal(controls.textContent,'Home controls');assert.equal(controls.getAttribute('aria-label'),'Quit Home');assert.equal(history.textContent,'Window history');assert.equal(f.document.title,platform==='win32'?'Mouse':'Mouse Home');
 f.locale.apply('ru');assert.equal(rooms.textContent,'Комнаты');assert.equal(controls.getAttribute('aria-label'),'Закрыть Дом');assert.equal(history.textContent,'История окон');
});
for(const platform of ['darwin','win32']) test('only the exact saved default for the matching room id gets a display alias'+' · '+platform,()=>{
 const f=fixture(platform),saved={items:Array.from({length:5},(_,i)=>({id:'desk-'+(i+1),name:'Стол '+(i+1),layout:{slots:{p1:'tab-'+i}}}))},before=JSON.stringify(saved);
 for(const [i,room]of saved.items.entries()){assert.equal(f.locale.roomName(room),'Комната '+(i+1));assert.equal(f.locale.roomName(room,{platform,locale:'en'}),'Room '+(i+1));}
 for(const room of [{id:'desk-1',name:'Стол 2'},{id:'desk-1',name:'Стол 1 '},{id:'desk-6',name:'Стол 6'},{id:'desk-3',name:'Моя комната'},{id:'desk-4',name:'Rooms'}])assert.equal(f.locale.roomName(room,{platform,locale:'en'}),room.name);
 assert.equal(JSON.stringify(saved),before,'Names, ids and layouts are not migrated or saved by localization');
});
for(const platform of ['darwin','win32']) test('a real partial Desktop bank creates localizable missing rooms and preserves its saved room across reload'+' · '+platform,()=>{
 const f=fixture(platform),preferences={tree:L.preset(2),slots:{p1:'owned-one',p2:'owned-two'},tabOrder:['owned-two','owned-one'],active:'p2',theme:'dark'};
 const seed=new DesktopBank(null,preferences,platform);seed.assign('owned-one');seed.assign('owned-two');
 const saved=seed.snapshot();saved.items=saved.items.filter(room=>room.id==='desk-3');saved.items[0].name='Mouse59 preserved room';const before=structuredClone(saved);
 const bank=new DesktopBank(saved,preferences,platform);assert.deepEqual(saved,before);assert.equal(bank.active,'desk-3');assert.deepEqual({...bank.members},before.members);assert.deepEqual(bank.items[0],before.items[0]);
 assert.deepEqual(bank.items.map(room=>room.id),['desk-3','desk-1','desk-2','desk-4','desk-5']);
 for(const room of bank.items){const number=room.id.slice(5),expected=room.id==='desk-3'?room.name:null;
  assert.equal(f.locale.roomName(room,{platform,locale:'ru'}),expected||'Комната '+number);
  assert.equal(f.locale.roomName(room,{platform,locale:'en'}),expected||'Room '+number);
 }
 const snapshot=bank.snapshot(),reloaded=new DesktopBank(snapshot,bank.preferences(),platform);assert.deepEqual(reloaded.snapshot(),snapshot);assert.deepEqual(reloaded.preferences(),bank.preferences());
});
test('padding preserves all saved names and retains legacy Linux defaults',()=>{
 const seed=new DesktopBank(null,{},'darwin').snapshot();seed.items=seed.items.filter(room=>['desk-1','desk-3'].includes(room.id));seed.items[0].name='Стол 2';seed.items[1].name='Комнаты';const before=structuredClone(seed);
 for(const platform of ['darwin','win32','linux']){
  const bank=new DesktopBank(seed,{},platform),f=fixture(platform);assert.deepEqual(seed,before);assert.deepEqual(bank.items.slice(0,2),before.items);assert.equal(bank.active,seed.active);
  assert.equal(f.locale.roomName(bank.items[0],{platform,locale:'en'}),'Стол 2');assert.equal(f.locale.roomName(bank.items[1],{platform,locale:'en'}),'Комнаты');
  const added=bank.items.slice(2);assert.deepEqual(added.map(room=>room.id),['desk-2','desk-4','desk-5']);
  assert.deepEqual(added.map(room=>room.name),['darwin','win32'].includes(platform)?['Стол 2','Стол 4','Стол 5']:['Стол 3','Стол 4','Стол 5']);
  if(['darwin','win32'].includes(platform))assert.deepEqual(added.map(room=>f.locale.roomName(room,{platform,locale:'en'})),['Room 2','Room 4','Room 5']);
 }
});
for(const platform of ['darwin','win32']) test('custom room names are literal even when they match product labels'+' · '+platform,()=>{
 const f=fixture(platform);for(const name of ['Рабочие столы','История сетки','Mouse Browser','Home','Комнаты']){const node=f.element('');f.locale.literalText(node,name);f.locale.literalAttribute(node,'aria-label',name+' — текущая комната');f.locale.apply('en');assert.equal(node.textContent,name);assert.equal(node.getAttribute('aria-label'),name+' — текущая комната');f.locale.apply('ru');assert.equal(node.textContent,name);}
});
test('Linux keeps its existing vocabulary and technical window title',()=>{
 for(const platform of ['linux']){const f=fixture(platform),rooms=f.element('Рабочие столы'),controls=f.element('Управление браузером');f.locale.apply('ru');assert.equal(rooms.textContent,'Рабочие столы');f.locale.apply('en');assert.equal(rooms.textContent,'Desktops');assert.equal(controls.textContent,'Browser controls');assert.equal(f.document.title,'Technical bundle title');assert.equal(f.locale.roomName({id:'desk-1',name:'Стол 1'}),'Стол 1');}
});
for(const platform of ['darwin','win32']) test('window history descriptions and new appearance labels have complete English text'+' · '+platform,()=>{
 const f=fixture(platform),label=text=>f.locale.label(text,{platform,locale:'en'});
 assert.equal(label('Предыдущая сетка · Размеры окон'),'Previous window arrangement · Window sizes');
 assert.equal(label('Повторить изменение · Режим стола'),'Redo window arrangement · Room mode');
 assert.equal(label('Комнаты и окна'),'Rooms and windows');assert.equal(label('Фон комнаты'),'Room background');
 assert.equal(label('Общие'),'General');assert.equal(label('Тема Дома'),'Home theme');assert.equal(label('Стекло'),'Glass');assert.equal(label('Насыщенность цвета'),'Color saturation');
 assert.equal(label('Ваши закладки и пароли из другого браузера.'),'Your bookmarks and passwords from another browser.');
 assert.equal(label('Установщик открыт. Перетащите Mouse Browser в «Программы».'),'Installer opened. Drag Mouse Browser to Applications.');
});
test('Files markup no longer loads a room-sharing viewer or capture controls',()=>{
 const flash=fs.readFileSync(path.join(__dirname,'mouse/flash/flash.js'),'utf8'),html=fs.readFileSync(path.join(__dirname,'mouse/flash/index.html'),'utf8');
 const scripts=[...html.matchAll(/<script\b[^>]*src="([^"]+)"/g)].map(match=>match[1]);
 assert.ok(scripts.includes('flash.js'));assert.ok(scripts.includes('transfer.js'));assert.equal(scripts.some(value=>/home-share|port-viewer/.test(value)),false);
 assert.doesNotMatch(html,/id="(?:home-mode|home-panel|home-session|port-toolbar)"/);assert.doesNotMatch(flash,/MouseHomeShare|MousePortNative|createHomeOutgoing|roomLabels\(/);
});
function roomPreview(){const context={MouseLayout:L};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse/desktop-previews.js'),'utf8'),context);return context.MouseDesktopPreview;}
test('Home capacity keeps irregular leaf order and holes, with only outside main windows below',()=>{
 const preview=roomPreview(),tree={axis:'x',ratio:.23,a:{id:'p7'},b:{axis:'y',ratio:.76,a:{id:'p2'},b:{id:'p9'}}};
 const desk={id:'desk-2',tree,slots:{p7:'first',p9:'last'},tabs:[{id:'first',url:'https://first.test/',placed:false},{id:'outside',url:'https://outside.test/',placed:true},{id:'last',url:'https://last.test/'},{id:'side',lane:'side'},{id:'child',lane:'side',previewOf:'side'}],preview:{panes:[{pane:'p7',id:'first',url:'https://first.test/',src:'data:image/jpeg;base64,AA==',capturedAt:10},{pane:'p9',id:'last',url:'https://previous.test/',src:'data:image/jpeg;base64,AQ==',capturedAt:9}]}};
 const before=JSON.stringify(desk),result=preview.roomSlots(desk),positions=Array.from(result.positions,entry=>({position:entry.position,pane:entry.pane,id:entry.tab?.id||''}));
 assert.equal(positions.length,12);assert.deepEqual(positions.slice(0,3),[{position:0,pane:'p7',id:'first'},{position:1,pane:'p2',id:''},{position:2,pane:'p9',id:'last'}]);assert.ok(positions.slice(3).every(entry=>entry.pane===''&&entry.id===''));
 assert.deepEqual(Array.from(result.outside,tab=>tab.id),['outside']);assert.equal(result.positions[0].tab.src,'data:image/jpeg;base64,AA==');assert.equal(result.positions[2].tab.src,'','Changed page URLs cannot reuse an old image');assert.equal(JSON.stringify(desk),before,'Opening the overview does not rewrite a saved layout or tab');
});
test('Home empty capacity never promotes background windows and a full room does not duplicate them',()=>{
 const preview=roomPreview(),outside={id:'outside',url:'https://outside.test/'},empty={id:'desk-1',tree:L.preset(1),slots:{},tabs:[outside]},before=JSON.stringify(empty),result=preview.roomSlots(empty);
 assert.equal(result.positions.length,12);assert.ok(result.positions.every(position=>position.tab===null));assert.equal(result.positions[0].pane,'p1');assert.ok(result.positions.slice(1).every(position=>position.pane===''));assert.deepEqual(Array.from(result.outside,tab=>tab.id),['outside']);assert.equal(JSON.stringify(empty),before);
 const tree=L.preset(12),tabs=Array.from({length:12},(_,i)=>({id:'placed-'+i,url:'https://placed.test/'+i})),slots=Object.fromEntries(L.leaves(tree).map((pane,i)=>[pane,tabs[i].id])),full=preview.roomSlots({id:'desk-2',tree,slots,tabs:[...tabs,outside]});
 assert.equal(full.positions.filter(position=>position.tab).length,12);assert.deepEqual(Array.from(full.outside,tab=>tab.id),['outside']);assert.ok(full.positions.every(position=>position.tab.id!=='outside'));
});


const currentSearchOracles=[
 ['google','Google','https://www.google.com/','https://www.google.com/search?q='],
 ['bing','Bing','https://www.bing.com/','https://www.bing.com/search?q='],
 ['duckduckgo','DuckDuckGo','https://duckduckgo.com/','https://duckduckgo.com/?q='],
 ['yandex','Яндекс','https://yandex.ru/','https://yandex.ru/search/?text='],
 ['baidu','Baidu · 百度','https://www.baidu.com/','https://www.baidu.com/s?ie=utf-8&wd='],
 ['naver','Naver · 네이버','https://www.naver.com/','https://search.naver.com/search.naver?where=nexearch&ie=utf-8&query='],
 ['seznam','Seznam','https://www.seznam.cz/','https://search.seznam.cz/?q='],
 ['coccoc','Cốc Cốc','https://coccoc.com/search','https://coccoc.com/search?query='],
 ['ecosia','Ecosia','https://www.ecosia.org/','https://www.ecosia.org/search?q='],
 ['brave','Brave Search','https://search.brave.com/','https://search.brave.com/search?q='],
 ['yahoo','Yahoo','https://search.yahoo.com/','https://search.yahoo.com/search?p='],
 ['yahoo-jp','Yahoo! JAPAN','https://search.yahoo.co.jp/','https://search.yahoo.co.jp/search?ei=UTF-8&p=']
];
function installedSearchExports(input){
 const local={exports:{}};
 new Function('require','module','exports',input)(name=>name==='electron'?{screen:new Proxy({}, {get(){throw Error('Portable picker regression cannot inspect a native display');}})}:require(name),local,local.exports);
 return local.exports;
}
async function currentSearchPickerFixture({privateMode=false,initialEngine='google',renderer={platform:'win32',version:'6.0.64'}}={}){
 const Search=require('./mouse-search.cjs'),document=require('./testfixtures/mouse-account-dom.cjs')(),errors=[],calls=[],saved={mouseSearch:{engine:initialEngine}},writes=[];
 const store={async get(){return structuredClone(saved);},async set(value){writes.push(structuredClone(value));Object.assign(saved,structuredClone(value));}};
 const service=await Search.create({store,privateMode,inheritedEngine:initialEngine}),state=()=>service.state(),source=fs.readFileSync(path.join(__dirname,'mouse-625-search-smoke.cjs'),'utf8'),api=installedSearchExports(source);
 const prototype=Object.getPrototypeOf(document.body);Object.defineProperty(prototype,'ownerDocument',{get:()=>document});prototype.contains=function(node){for(let current=node;current;current=current.parentElement)if(current===this)return true;return false;};
 prototype.removeEventListener=function(type,fn){this.events.set(type,(this.events.get(type)||[]).filter(value=>value!==fn));};
 document.addEventListener=()=>{};document.removeEventListener=()=>{};document.defaultView={addEventListener(){},removeEventListener(){}};document.documentElement.dataset.theme='light';
 document.body.innerHTML='<div class="pane"><div class="page-slot"></div></div>';
 const N={...renderer,onStart(){},onLibrary(){},async start(action,args={}){
  calls.push({action,args:structuredClone(args)});
  if(action==='get')return{search:state(),preferences:{background:'plain',showRecent:false},bookmarks:{items:[],total:0},recent:[]};
  if(action==='preferences'){assert.deepEqual(Object.keys(args),['searchEngine']);return service.set(args.searchEngine);}
   if(action==='search-icon'){assert.deepEqual(Object.keys(args),['engine']);assert.ok(Search.ENGINES.some(engine=>engine.id===args.engine));return '';}
  if(action==='cancel-suggest')return null;
  throw Error('Unexpected start service request in picker proof: '+action);
 }};
  const context=vm.createContext({document,MouseNative:N,MouseSearchSuggestions:require('./mouse/search-suggestions.js'),innerWidth:1200,innerHeight:900,setTimeout,clearTimeout,console,URL});
  // Execute the shipped icon dependencies; unavailable host favicons retain their real neutral fallback.
  for(const name of ['icon-contrast.js','start-icons.js','start.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'mouse',name),'utf8'),context,{filename:name});
 const ui=context.createMouseStart({N,overlays:{async show(dialog){dialog.show();}},navigate(){assert.fail('Catalog regression must not navigate');},locale:()=> 'ru',status:message=>errors.push(message)});
 ui.mount(document.querySelector('.page-slot'),'p0',true);await ui.refresh();
 const picker=document.querySelector('#start-search-engine-dialog'),button=document.querySelector('.home-search-engine'),ownerScope=api.searchOwnerScope({getVersion:()=> '6.0.64'},'win32');
 const js=async script=>structuredClone(vm.runInContext(script,context)),open=async()=>{if(!picker.open)await button.onclick();assert.deepEqual(errors,[]);assert.equal(picker.open,true);};
 const read=()=>js('('+api.searchPickerReadback.toString()+')('+JSON.stringify(ownerScope)+')');
 async function installed(input=source){
  const selection=input.indexOf(' async function selectWithKeyboard(engine){'),start=input.indexOf('  const state=await js(',selection),end=input.indexOf('  const moves=',start);assert.ok(selection>=0&&start>selection&&end>start);
  const facts={search:{}},run=new Function('js','searchState','assert','ownerScope','searchPickerReadback','assertSearchPicker','isCurrentSearchOwner','facts','return(async()=>{'+input.slice(start,end)+'return{state,facts};})()');
  return run(js,async()=>state(),assert,ownerScope,api.searchPickerReadback,api.assertSearchPicker,api.isCurrentSearchOwner,facts);
 }
 await open();return{Search,document,N,service,state,saved,writes,calls,picker,button,ownerScope,context,api,source,js,open,read,installed,errors};
}

test('current installed Windows64 picker is the exact shipped twelve-provider catalog with real selection and private state',async()=>{
 const f=await currentSearchPickerFixture(),expected=currentSearchOracles.map(([id,name])=>({id,name})),value=await f.installed();
 assert.deepEqual(value.state.values,expected.map(row=>row.id));assert.deepEqual(f.service.state().engines,expected);assert.deepEqual(f.api.CURRENT_SEARCH_CATALOG,expected);
 assert.equal(value.facts.currentWindows64Pickers.length,1);assert.deepEqual(value.facts.search,{},'Catalog diagnostics stay outside the frozen six-key final search verdict');
 // Exact retired picker block from source e96a54df, blob 84dff6d4c861839e95807553abe594725fd4ed65.
 const oldPickerBlock="  const state=await js('({values:[...document.querySelectorAll(\"#start-search-engine-dialog [data-search-engine]\")].map(e=>e.dataset.searchEngine),focused:document.activeElement.dataset.searchEngine})');\n  assert.deepEqual(state.values,['google','bing','duckduckgo','yandex']);assert.equal(state.focused,(await searchState()).engine,'Opening the picker focuses the selected engine');";
 const oldPicker=new Function('js','searchState','assert','return(async()=>{'+oldPickerBlock+'})()');
 await assert.rejects(()=>oldPicker(f.js,async()=>f.state(),assert),error=>error.code==='ERR_ASSERTION'&&JSON.stringify(error.actual)===JSON.stringify(expected.map(row=>row.id))&&JSON.stringify(error.expected)===JSON.stringify(['google','bing','duckduckgo','yandex']));
 const key=key=>f.picker.dispatch('keydown',{key,preventDefault(){}});
 key('End');assert.equal(f.document.activeElement.dataset.searchEngine,'yahoo-jp');key('ArrowDown');assert.equal(f.document.activeElement.dataset.searchEngine,'google');key('ArrowUp');assert.equal(f.document.activeElement.dataset.searchEngine,'yahoo-jp');
 await f.document.activeElement.onclick();assert.equal(f.state().engine,'yahoo-jp');assert.equal(f.picker.open,false);assert.equal(f.document.activeElement,f.button);
 assert.deepEqual(f.saved.mouseSearch,{engine:'yahoo-jp',syncEngine:'google'},'Added providers retain the actual device-local shadow, not an expanded sync schema');
 await f.open();await f.installed();
 const privateFixture=await currentSearchPickerFixture({privateMode:true,initialEngine:'bing'});await privateFixture.installed();
 await privateFixture.document.querySelector('#start-search-engine-dialog [data-search-engine="duckduckgo"]').onclick();
 assert.equal(privateFixture.state().engine,'duckduckgo');assert.equal(privateFixture.state().private,true);assert.deepEqual(privateFixture.writes,[]);assert.deepEqual(privateFixture.saved.mouseSearch,{engine:'bing'});await privateFixture.open();await privateFixture.installed();
});

test('all twelve shipped providers resolve to independent exact HTTPS destinations without changing the four-provider sync wire',async()=>{
 const Search=require('./mouse-search.cjs'),expected=currentSearchOracles.map(([id,name,home,search])=>({id,name,home,search}));
 assert.deepEqual(Search.ENGINES,expected);assert.deepEqual(Search.SYNC_ENGINES,['google','bing','duckduckgo','yandex']);assert.equal(Search.DEFAULT,'google');
 const query='Mouse64 чай & coffee + / ? #';
 const saved={mouseSearch:{engine:'google'}},service=await Search.create({store:{async get(){return structuredClone(saved);},async set(value){Object.assign(saved,value);}}});
 for(const [id,,home,prefix]of currentSearchOracles){
  assert.equal(Search.resolve(query,id),prefix+encodeURIComponent(query),id+' exact query route');
  assert.equal(Search.resolve('',id),home,id+' exact empty-input home');
  await service.set(id);assert.equal(service.resolve(query),prefix+encodeURIComponent(query),id+' selected real service route');
  assert.equal(Search.isSearchURL(query,service.resolve(query)),true);
 }
 assert.throws(()=>Search.resolve(query,'unknown-provider'));assert.throws(()=>Search.resolve(query,'Google'));assert.equal(Search.ENGINES.length,12);
});

test('current picker refuses an arbitrary, reordered, incomplete or foreign renderer catalog while legacy four stay strict',async()=>{
 const f=await currentSearchPickerFixture(),first=f.picker.querySelector('[data-search-engine="google"]'),list=first.parentElement,originalChildren=[...list.children],service=f.state();
 const checks=[
  [()=>{first.dataset.searchEngine='foreign';},()=>{first.dataset.searchEngine='google';}],
  [()=>{list.children=list.children.filter(node=>node!==first);first.parentElement=null;},()=>{list.children=[...originalChildren];for(const node of list.children)node.parentElement=list;}],
  [()=>list.append(first),()=>{list.children=[...originalChildren];for(const node of list.children)node.parentElement=list;}],
  [()=>{first.disabled=true;},()=>{first.disabled=false;}],
  [()=>first.setAttribute('role','button'),()=>first.setAttribute('role','option')],
  [()=>{first.querySelector('.home-search-provider-icon').dataset.provider='bing';},()=>{first.querySelector('.home-search-provider-icon').dataset.provider='google';}],
  [()=>{first.querySelector('.home-search-provider-label').textContent='Foreign';},()=>{first.querySelector('.home-search-provider-label').textContent='Google';}],
  [()=>{f.picker.querySelector('[data-search-engine="bing"]').focus();},()=>first.focus()],
  [()=>{f.N.platform='darwin';},()=>{f.N.platform='win32';}],
  [()=>{f.N.version='6.0.63';},()=>{f.N.version='6.0.64';}]
 ];
 for(const [mutate,restore]of checks){mutate();await assert.rejects(f.installed());restore();await f.installed();}
 const value=await f.read();
 for(const engines of [service.engines.slice(0,4),[...service.engines,{id:'foreign',name:'Foreign'}],[...service.engines].reverse(),service.engines.map(row=>row.id==='bing'?{...row,name:'Foreign'}:row)])assert.throws(()=>f.api.assertSearchPicker(value,f.ownerScope,{...service,engines}));
 const legacy={values:['google','bing','duckduckgo','yandex'],focused:'bing'};
 for(const scope of [{platform:'darwin',version:'6.0.64'},{platform:'win32',version:'6.0.56'},{platform:'linux',version:'6.0.64'}]){f.api.assertSearchPicker(legacy,scope,{engine:'bing'});assert.throws(()=>f.api.assertSearchPicker(value,scope,service));}
 assert.throws(()=>f.api.assertSearchPicker(legacy,f.ownerScope,{engine:'bing'}));assert.throws(()=>f.api.searchOwnerScope(null,'win32'));assert.throws(()=>f.api.assertSearchPicker(value,null,service));
});
