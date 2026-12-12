'use strict';
// Run the shipped settings panel and locale code with a small DOM. Native
// geometry is outside this test; the checkbox, IPC replies and text are real.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const panel=fs.readFileSync(path.join(__dirname,'mouse/settings-panel.js'),'utf8'),surfaces=fs.readFileSync(path.join(__dirname,'mouse/chrome-surface-settings.js'),'utf8'),locale=fs.readFileSync(path.join(__dirname,'mouse/i18n.js'),'utf8');
const MouseAppearance=require('./mouse/appearance.js'),MouseLayout=require('./mouse/layout.js');require('./mouse/mouse-616-ui.js');const MouseWindowIcons=globalThis.MouseWindowIcons;
const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
function dom(){
 const document={},descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 function matches(node,selector){return node.nodeType===1&&selector.split(',').some(part=>{
  const plain=part.trim().replace(/\[[^\]]*\]/g,''),tag=/^[a-z][\w-]*/i.exec(plain);
  if(tag&&node.tagName!==tag[0].toUpperCase())return false;
  for(const match of plain.matchAll(/([.#])([\w-]+)/g))if(match[1]==='#'?node.id!==match[2]:!node.className.split(/\s+/).includes(match[2]))return false;
  for(const match of part.matchAll(/\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]/g))if(match[2]===undefined?!node.hasAttribute(match[1]):node.getAttribute(match[1])!==match[2])return false;
  return true;
 });}
 class Element{
  constructor(tag){this.nodeType=1;this.tagName=tag.toUpperCase();this.children=[];this.parentElement=null;this.attrs={};this.dataset={};this.id='';this.className='';this.hidden=false;this.disabled=false;this.checked=false;this.open=false;this.events=new Map();this.clientWidth=1200;const styles=new Map();this.style={setProperty:(name,value)=>styles.set(name,String(value)),getPropertyValue:name=>styles.get(name)||'',removeProperty:name=>styles.delete(name)};}
  setAttribute(key,value){this.attrs[key]=String(value);if(key==='id'||key==='class')this[key==='class'?'className':'id']=String(value);else if(['hidden','disabled','checked'].includes(key))this[key]=true;else if(key.startsWith('data-'))this.dataset[key.slice(5).replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase())]=String(value);else if(key==='value')this.value=String(value);}
  getAttribute(key){return this.attrs[key]??(key.startsWith('data-')?this.dataset[key.slice(5).replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase())]:undefined)??null;}hasAttribute(key){return this.getAttribute(key)!==null;}
  removeAttribute(key){delete this.attrs[key];if(['hidden','disabled','checked'].includes(key))this[key]=false;}
  get src(){return this.getAttribute('src')||'';}set src(value){this.setAttribute('src',value);}
  get firstElementChild(){return this.children.find(node=>node.nodeType===1)||null;}
  get classList(){return{contains:name=>this.className.split(/\s+/).includes(name),toggle:(name,force)=>{const names=new Set(this.className.split(/\s+/).filter(Boolean)),enabled=force??!names.has(name);if(enabled)names.add(name);else names.delete(name);this.className=[...names].join(' ');return enabled;}};}
  get tabIndex(){return Number(this.getAttribute('tabindex')||0);}set tabIndex(value){this.setAttribute('tabindex',String(value));}
  get isConnected(){for(let node=this;node;node=node.parentElement)if(node===document.body)return true;return false;}
  get options(){return this.children.filter(node=>node.tagName==='OPTION');}
  get value(){return this._value??(this.tagName==='OPTION'?this.textContent:'');}set value(value){this._value=String(value);}
  get textContent(){return this.children.map(node=>node.nodeType===3?node.data:node.textContent).join('');}
  set textContent(value){this.replaceChildren();this.append({nodeType:3,data:String(value),children:[],parentElement:null});}
  append(...nodes){for(const node of nodes){if(node.parentElement)node.parentElement.children=node.parentElement.children.filter(child=>child!==node);node.parentElement=this;this.children.push(node);}}
  before(...nodes){if(!this.parentElement)return;const parent=this.parentElement;for(const node of nodes){if(node.parentElement)node.parentElement.children=node.parentElement.children.filter(child=>child!==node);node.parentElement=parent;}parent.children.splice(parent.children.indexOf(this),0,...nodes);}
  cloneNode(deep=false){const clone=new Element(this.tagName);for(const [key,value]of Object.entries(this.attrs))clone.setAttribute(key,value);clone.id=this.id;clone.className=this.className;if(deep)clone.append(...this.children.map(node=>node.nodeType===1?node.cloneNode(true):{...node,children:[],parentElement:null}));return clone;}
  replaceChildren(...nodes){for(const node of this.children)node.parentElement=null;this.children=[];this.append(...nodes);}
  set innerHTML(value){this.replaceChildren();const stack=[this],voids=new Set(['input','br','img']);for(const token of String(value).match(/<[^>]*>|[^<]+/g)||[]){
   if(token.startsWith('</')){stack.pop();continue;}if(!token.startsWith('<')){stack.at(-1).append({nodeType:3,data:token,children:[],parentElement:null});continue;}
   const match=/^<([\w-]+)([^>]*)>/.exec(token);if(!match)continue;const element=new Element(match[1]);for(const attr of match[2].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s=]+)))?/g))element.setAttribute(attr[1],attr[2]??attr[3]??attr[4]??'');stack.at(-1).append(element);if(!voids.has(match[1]))stack.push(element);
  }}
  querySelectorAll(selector){return descendants(this).filter(node=>matches(node,selector));}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  closest(selector){for(let node=this;node;node=node.parentElement)if(matches(node,selector))return node;return null;}
  addEventListener(type,callback){if(!this.events.has(type))this.events.set(type,[]);this.events.get(type).push(callback);}
  focus(){document.activeElement=this;}show(){this.open=true;this.attrs.open='';}showModal(){this.show();}close(){this.open=false;delete this.attrs.open;for(const callback of this.events.get('close')||[])callback();}scrollIntoView(){}
 }
 document.body=new Element('body');document.documentElement=new Element('html');document.createElement=tag=>new Element(tag);
 document.querySelector=selector=>document.body.querySelector(selector);document.querySelectorAll=selector=>document.body.querySelectorAll(selector);
 document.createTreeWalker=root=>{const nodes=descendants(root).filter(node=>node.nodeType===3);return{nextNode:()=>nodes.shift()||null};};
 document.body.innerHTML='<main id="workspace"></main><button id="settings-button"></button><dialog id="settings-dialog"><header></header><div class="dialog-content"></div></dialog>';
 return document;
}
function fixture({home,settings={},readState,settingsSet,profile,account,openFlash,settingsReady,show,withoutAdBlock=false,withAvatarPicker=false,appearance=MouseAppearance.DEFAULTS}={}){
 const document=dom(),model={theme:'dark',locale:'ru',appearance:MouseAppearance.normalize(appearance),tree:MouseLayout.preset(1),aiWidth:300,privateMode:false,controlSettings:{...settings}},calls=[],toneCalls=[],errors=[],stored=new Map(),storage={getItem:key=>stored.get(key)||null,setItem:(key,value)=>stored.set(key,value)};let changed;
 const N={version:'6.0.38',platform:'darwin',zoom:async()=>({factor:1}),update:async()=>({phase:'idle'}),archive:async()=>({enabled:false,count:0}),import:async()=>({bookmarksCount:0,passwords:{available:true,count:0}}),onZoom(){},onUpdate(){},onSettings(){},onLibrary(){},settings:async(action,args)=>{calls.push({action,args:{...args}});if(settingsSet)return settingsSet(action,args);return{...model.controlSettings,...args};}};
 if(home){model.homeAccessEnabled=home.enabled;N.platform=home.platform||'darwin';N.homeAccess=async()=>{};N.onHomeAccess=()=>{};}
 if(profile)N.profile=profile;if(account){N.account=account;N.onAccount=()=>{};}if(openFlash)N.openFlash=openFlash;if(settingsReady)N.settingsReady=settingsReady;
 if(!withoutAdBlock){N.adBlockState=readState||(async()=>({enabled:false,phase:'off',lists:0,rules:0,updatedAt:null}));N.onAdBlockState=callback=>changed=callback;}
 document.documentElement.dataset.theme=model.theme;N.appearance=async value=>toneCalls.push(JSON.parse(JSON.stringify(value)));
 const context={document,MouseAppearance:{...MouseAppearance,update:(current,changes,options)=>MouseAppearance.update(current,changes,{...options,storage,target:document.documentElement})},MouseLayout,NodeFilter:{SHOW_TEXT:4},MutationObserver:class{observe(){}},queueMicrotask,setTimeout,clearTimeout,getComputedStyle:()=>({gridTemplateColumns:'90px 90px 90px 90px 90px'}),m:model,N,settingsUI:null,roomTabsUI:null,roomSurfaceUI:null,glassUI:{sync:async()=>{}},toneUI:null,chromeControls:null,requestLayout(){},setStatus:message=>errors.push(message)};vm.createContext(context);vm.runInContext(fs.readFileSync(path.join(__dirname,'mouse/temperature.js'),'utf8'),context);vm.runInContext(surfaces,context);if(withAvatarPicker)vm.runInContext(fs.readFileSync(path.join(__dirname,'mouse/avatar-picker.js'),'utf8'),context);vm.runInContext(fs.readFileSync(path.join(__dirname,'mouse/account-ui.js'),'utf8'),context);vm.runInContext(panel,context);vm.runInContext(locale,context);
 // Exercise the shipped controller so synchronization is not reimplemented by
 // the fixture. Native pages and geometry have their own installed-app gate.
 vm.runInContext(fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8').match(/ function setAppearance\(changes\)\{[^\n]+/)[0],context);
 const setAppearance=changes=>context.setAppearance(changes),ui=context.createMouseSettings({N,model,onHomeAccess:home?.change,refreshHomeAccess:home?.refresh,show:show||(async dialog=>dialog.showModal()),action(){},setTheme(){},setLocale(){},setAppearance,changeLayout(){},applySide(){},save(){},zoom(){},onSidebar(){},status:message=>errors.push(message)});context.settingsUI=ui;
 function quickControls(){const container=document.createElement('div');container.innerHTML=context.MouseToneControls.markup('quick');document.body.append(container);const controls=context.MouseToneControls.create({container,prefix:'quick',model,setAppearance});context.toneUI=controls;return controls;}
 return{ui,model,calls,toneCalls,errors,document,storage,quickControls,click:selector=>{const target=document.querySelector(selector);for(const callback of document.querySelector('#settings-dialog').events.get('click')||[])callback({target});},$:selector=>document.querySelector(selector),emit:state=>changed(state),locale:value=>context.MouseLocale.apply(value)};
}
function renderFixture(f){
 // Execute the complete shipped renderer function and pane template. Only
 // adjacent native/layout services are stubbed; settings use their real DOM.
 const source=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8'),start=source.indexOf(' function renderTree(){'),end=source.indexOf('\n function beginDrag(',start);
 assert.ok(start>=0&&end>start);
 const markup=fs.readFileSync(path.join(__dirname,'mouse/index.html'),'utf8').split('<template id="pane-template">')[1]?.split('</template>')[0];assert.ok(markup);
 const el=(tag,className='',text)=>{const node=f.document.createElement(tag);node.className=className;if(text!==undefined)node.textContent=text;return node;};
 const template=el('template');template.id='pane-template';template.content=el('div');template.content.innerHTML=markup;
 const stage=el('div');stage.id='stage';f.$('#workspace').append(stage);const select=el('select');select.id='layout-select';f.document.body.append(template,select);
 Object.assign(f.model,{pinnedPanes:{},slots:{},active:'p1'});let syncs=0,layouts=0;
 const context=vm.createContext({N:{platform:'win32'},document:f.document,$:f.$,m:f.model,L:MouseLayout,MouseWindowIcons,el,addressTools:{isOpen:()=>false,bind(){},sync(){},close(){}},browsing:{hideHints(){},bind(){}},reconcile(){},syncView(){},visibleTree:()=>f.model.tree,paneChromeBounds:{disconnect(){},observe(){}},portUI:null,syncLayoutControl(){},renderTabs(){},arrangement:null,syncPaneLabels(){},settingsUI:{isOpen:f.ui.isOpen,sync(){syncs++;f.ui.sync();}},snapPaneLayout(){},requestLayout(){layouts++;}});
 vm.runInContext(source.slice(start,end),context);
 return{render:()=>context.renderTree(),get syncs(){return syncs;},get layouts(){return layouts;},stage};
}
test('the new switch is opt-in, lives in Privacy and keeps the other switches default-on',async()=>{
 const f=fixture({withoutAdBlock:true});await f.ui.open();
 const input=f.$('[data-setting="blockAds"]');assert.equal(input.checked,false);assert.equal(input.disabled,false);assert.equal(input.closest('[data-settings-section]').dataset.settingsSection,'privacy');
 assert.equal(input.getAttribute('aria-describedby'),'settings-adblock-state');assert.equal(f.$('#settings-adblock-state').hidden,true);
 assert.equal(f.$('[data-setting="showBrandName"]'),null,'Brand caption control was retired with the redundant visible caption');
  for(const key of ['showFavicons','desktopGestures','downloadBounce','downloadBadge'])assert.equal(f.$('[data-setting="'+key+'"]').checked,true);
 f.model.controlSettings={blockAds:'true',showFavicons:false};f.ui.sync();assert.equal(input.checked,false);assert.equal(f.$('[data-setting="showFavicons"]').checked,false);
 f.model.controlSettings.blockAds=true;f.model.privateMode=true;f.ui.sync();assert.equal(input.checked,true);assert.equal(input.disabled,true);
});
test('the checkbox follows successful persistence and restores the committed value after a write failure',async()=>{
 const f=fixture();await f.ui.open();const input=f.$('[data-setting="blockAds"]');input.checked=true;await input.onchange();
 assert.equal(f.model.controlSettings.blockAds,true);assert.deepEqual(f.calls,[{action:'set',args:{blockAds:true}}]);
 const bad=fixture({settings:{blockAds:true},settingsSet:async()=>{throw Error('disk unavailable');}});await bad.ui.open();const other=bad.$('[data-setting="blockAds"]');other.checked=false;await other.onchange();
 assert.equal(other.checked,true);assert.equal(bad.model.controlSettings.blockAds,true);assert.deepEqual(bad.errors,['disk unavailable']);
});
test('filter progress is truthful and a late initial reply cannot replace a newer event',async()=>{
 const initial=deferred(),f=fixture({readState:()=>initial.promise}),opening=f.ui.open(),node=f.$('#settings-adblock-state');
 f.emit({enabled:true,phase:'loading'});assert.equal(node.textContent,'Загружаем списки фильтров…');
 f.emit({enabled:true,phase:'ready',lists:2,rules:100});assert.equal(node.textContent,'Локальные списки фильтров готовы');
 initial.resolve({enabled:false,phase:'off'});await opening;assert.equal(node.textContent,'Локальные списки фильтров готовы');
 f.emit({enabled:true,phase:'fallback',lists:0,rules:3});assert.equal(node.textContent,'Базовые правила · списки недоступны');
 f.emit({enabled:false,phase:'off'});assert.equal(node.textContent,'Блокировка рекламы выключена');assert.equal(node.hidden,false);
});
test('a failed status read does not claim that filter lists are ready',async()=>{
 const f=fixture({settings:{blockAds:true},readState:async()=>{throw Error('unavailable');}});await f.ui.open();
 assert.equal(f.$('[data-setting="blockAds"]').checked,true);assert.equal(f.$('#settings-adblock-state').textContent,'Статус фильтров недоступен');
});
test('the real locale layer translates the switch, reload hint and each filter status in both directions',async()=>{
 const f=fixture();await f.ui.open();f.locale('en');const label=f.$('[data-setting="blockAds"]').closest('label');
 assert.equal(label.textContent,'Block adsBlocks advertising requests. Reload the page after changing this setting if needed.');
 assert.equal(f.$('.settings-exceptions-link').textContent.trim(),'Site exceptions');
 for(const [phase,text]of [['off','Ad blocking is off'],['loading','Loading filter lists…'],['ready','Local filter lists are ready'],['fallback','Basic rules · filter lists unavailable']]){
  f.emit({enabled:phase!=='off',phase});f.locale('en');assert.equal(f.$('#settings-adblock-state').textContent,text);
 }
 f.locale('ru');assert.match(label.textContent,/Блокировать рекламу/);assert.equal(f.$('#settings-adblock-state').textContent,'Базовые правила · списки недоступны');
});

test('settings open on a visible ad control and navigation isolates each category',async()=>{
 const f=fixture();await f.ui.open();
 assert.equal(f.$('[data-settings-section=privacy]').hidden,false);
 assert.equal(f.$('[data-settings-section=appearance]').hidden,false);assert.equal(f.$('[data-settings-theme=glass]').textContent,'Стекло');
 assert.equal(f.$('.settings-nav-item[data-settings-page=overview]').getAttribute('aria-current'),'page');
 f.click('.settings-nav-item[data-settings-page=appearance]');
 assert.equal(f.$('[data-settings-section=privacy]').hidden,true);
 assert.equal(f.$('[data-settings-section=appearance]').hidden,false);
 assert.equal(f.$('[data-settings-section=interface]').hidden,false);
 assert.equal(f.$('[data-settings-section=scale]').hidden,false);
 assert.equal(f.$('[data-settings-section=capture]').hidden,true);
 f.ui.close();await f.ui.open();assert.equal(f.$('[data-settings-section=privacy]').hidden,false);
});
test('global search finds familiar words, has an empty state and restores the chosen section',async()=>{
 const f=fixture();await f.ui.open();f.click('.settings-nav-item[data-settings-page=appearance]');
 const input=f.$('#settings-search');
 for(const query of ['AdBlock','ВК','реклама','ads']){input.value=query;input.oninput();assert.equal(f.$('[data-settings-section=privacy]').hidden,false);assert.equal(f.$('[data-settings-section=appearance]').hidden,true);assert.equal(f.$('[data-settings-section=downloads]').hidden,true);assert.equal(f.$('[data-settings-section=capture]').hidden,true);assert.equal(f.$('#settings-empty').hidden,true);}
 input.value='Сбрасывается';input.oninput();assert.equal(f.$('[data-settings-section=downloads]').hidden,false);
 input.value='скриншот';input.oninput();assert.equal(f.$('[data-settings-section=capture]').hidden,false);
 input.value='unmatched-query-640';input.oninput();assert.equal(f.$('#settings-empty').hidden,false);
 f.$('#settings-search-clear').onclick();assert.equal(input.value,'');assert.equal(f.$('#settings-empty').hidden,true);assert.equal(f.$('[data-settings-section=appearance]').hidden,false);assert.equal(f.$('[data-settings-section=privacy]').hidden,true);
 input.value='AdBlock';input.oninput();let stopped=false,prevented=false;input.onkeydown({key:'Escape',stopPropagation(){stopped=true;},preventDefault(){prevented=true;}});
 assert.equal(input.value,'');assert.equal(f.ui.isOpen(),true);assert.equal(stopped,true);assert.equal(prevented,true);
});
test('the visible on/off label follows committed settings and keyboard focus returns on close',async()=>{
 const f=fixture({settings:{blockAds:true}});await f.ui.open();assert.equal(f.$('#settings-blockads-label').textContent,'Включена');
 f.model.controlSettings.blockAds=false;f.ui.sync();assert.equal(f.$('#settings-blockads-label').textContent,'Выключена');
 f.model.privateMode=true;f.ui.sync();assert.equal(f.$('#settings-private-note').hidden,false);assert.equal(f.$('[data-setting=blockAds]').disabled,true);
 f.ui.close();assert.equal(f.document.activeElement,f.$('#settings-button'));
});
test('shell dialog bindings retain owner cleanup before the asynchronous native close event',async()=>{
 const f=fixture({account:async()=>({phase:'guest',available:true}),profile:async()=>({name:'Fixture',verified:false,mouseId:null,avatar:null})});await f.ui.open();f.$('#settings-profile-open').onclick();await f.ui.account.refresh();
 f.$('[data-account-mode="register"]').onclick();const input=f.$('#mouse-register-password');input.value='Synthetic secret';input.type='password';f.$('[data-password-toggle="mouse-register-password"]').onclick();assert.equal(input.type,'text');
 const dialog=f.$('#settings-dialog'),button=dialog.querySelector('[data-close-dialog]'),owner=button.onclick;let closeQueued=false;
 dialog.close=()=>{dialog.open=false;closeQueued=true;};
 const ordinary=f.document.createElement('dialog'),ordinaryButton=f.document.createElement('button');ordinaryButton.setAttribute('data-close-dialog','');ordinary.append(ordinaryButton);f.document.body.append(ordinary);ordinary.show();
 const code=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8'),start=code.indexOf(" document.querySelectorAll('[data-close-dialog]')"),end=code.indexOf("document.querySelectorAll('dialog')",start);
 assert.ok(start>=0&&end>start);vm.runInNewContext(code.slice(start,end),{document:f.document});
 button.onclick();assert.equal(button.onclick,owner);assert.equal(closeQueued,true);assert.equal(f.ui.isOpen(),false);assert.equal(f.ui.account.isOpen(),false);assert.equal(input.value,'');assert.equal(input.type,'password');assert.equal(f.$('[data-password-toggle="mouse-register-password"]').getAttribute('aria-pressed'),'false');
 ordinaryButton.onclick();assert.equal(ordinary.open,false);for(const event of dialog.events.get('close')||[])event();assert.equal(f.ui.isOpen(),false);
});

test('profile card lives above version outside retained sections and gracefully hides without native profile API',async()=>{
 const f=fixture();await f.ui.open();
 assert.equal(f.$('#settings-profile').hidden,true);assert.equal(f.$('#settings-profile-id').textContent,'');assert.equal(f.errors.length,0);
 const footer=f.$('.settings-sidebar-footer');assert.deepEqual(footer.children.filter(node=>node.nodeType===1).map(node=>node.id),['settings-profile','settings-sidebar-release']);
 assert.equal(f.$('#settings-sidebar-version').parentElement.id,'settings-sidebar-release');assert.equal(f.$('#settings-sidebar-update').dataset.settingsAction,'updates');assert.equal(f.$('#settings-sidebar-update').hidden,false);
 assert.equal(f.$('#settings-profile').closest('[data-settings-section]'),null);assert.equal(f.document.querySelectorAll('[data-settings-section]').length,20);
});

test('Mouse ID is shown only from verified native state, never allocated to a local draft',async()=>{
 let state={name:'Владелец',avatar:null,mouseId:1,verified:false,deviceName:'Mac',flashAvailable:false},reads=0;
 const f=fixture({profile:async action=>{assert.equal(action,'state');reads++;return state;}});await f.ui.open();
 assert.equal(f.$('#settings-profile').hidden,false);assert.equal(f.$('#settings-profile-name').textContent,'Владелец');assert.equal(f.$('#settings-profile-id').textContent,'Mouse ID ещё не назначен');
 assert.equal(f.$('#settings-profile-flash').hidden,true);
 f.ui.sync();f.ui.sync();assert.equal(reads,1,'workspace sync does not refetch the identity');
 f.ui.close();state={...state,verified:true};await f.ui.open();assert.equal(f.$('#settings-profile-id').textContent,'Твой Mouse ID: 1');
 f.ui.close();state={...state,mouseId:2,name:'Другой профиль'};await f.ui.open();assert.equal(f.$('#settings-profile-id').textContent,'Твой Mouse ID: 2');
 f.ui.close();state={...state,mouseId:null};await f.ui.open();assert.equal(f.$('#settings-profile-id').textContent,'Mouse ID ещё не назначен');
});

test('name editing waits for native persistence and submits only the name',async()=>{
 const saved=deferred(),requests=[],state={name:'Анна',avatar:null,mouseId:null,verified:false,deviceName:'Mac',flashAvailable:false};
 const f=fixture({profile:async(action,args)=>{requests.push({action,args});return action==='state'?state:saved.promise;}});await f.ui.open();
 f.$('#settings-profile-open').onclick();assert.equal(f.$('#settings-profile-editor').hidden,false);assert.equal(f.document.activeElement,f.$('#settings-profile-name-input'));
 f.$('#settings-profile-name-input').value='Анна Петрова';const pending=f.$('#settings-profile-save').onclick();
 assert.equal(f.$('#settings-profile-name').textContent,'Анна');assert.equal(f.$('#settings-profile-save').disabled,true);
 assert.deepEqual(JSON.parse(JSON.stringify(requests.at(-1))),{action:'set',args:{name:'Анна Петрова'}});
 saved.resolve({...state,name:'Анна Петрова'});await pending;
 assert.equal(f.$('#settings-profile-name').textContent,'Анна Петрова');assert.equal(f.$('#settings-profile-initials').textContent,'АП');assert.equal(f.$('#settings-profile-editor').hidden,true);
 assert.equal(f.$('#settings-profile-id').textContent,'Mouse ID ещё не назначен');assert.equal(f.document.activeElement,f.$('#settings-profile-open'));
});

test('Mouse ID edits name and photo beside the triggering button while the rail stays a summary',async()=>{
 const requests=[];let profile={name:'Анна',avatar:null,mouseId:9,verified:true,flashAvailable:true};
 const f=fixture({account:async()=>({phase:'authenticated',available:true,accountId:9}),profile:async(action,args)=>{requests.push({action,args});if(action==='set')profile={...profile,name:args.name};if(action==='choose-avatar')profile={...profile,avatar:'data:image/png;base64,aQ=='};return profile;}});await f.ui.open();f.$('#settings-profile-open').onclick();await f.ui.account.refresh();
 const editor=f.$('#settings-profile-editor');assert.equal(editor.closest('#mouse-account-details'),f.$('#mouse-account-details'));assert.equal(editor.closest('.settings-sidebar-footer'),null);assert.equal(editor.hidden,true);
 f.$('#mouse-account-edit-profile').onclick();assert.equal(editor.hidden,false);assert.equal(f.document.activeElement,f.$('#settings-profile-name-input'));assert.equal(f.$('#mouse-account-edit-profile').getAttribute('aria-expanded'),'true');
 f.$('#settings-profile-name-input').value='Анна Петрова';await f.$('#settings-profile-avatar-choose').onclick();assert.equal(f.$('#settings-profile-name-input').value,'Анна Петрова');assert.equal(f.$('#settings-profile-name').textContent,'Анна');assert.equal(f.$('#settings-profile-photo').src,profile.avatar);
 f.ui.close();assert.equal(editor.hidden,true);await f.ui.open();await f.ui.account.refresh();assert.equal(f.ui.account.isOpen(),true);assert.equal(editor.hidden,false);assert.equal(f.$('#settings-profile-name-input').value,'Анна Петрова');
 await f.$('#settings-profile-save').onclick();assert.equal(f.$('#settings-profile-name').textContent,'Анна Петрова');assert.equal(editor.hidden,true);assert.equal(f.document.activeElement,f.$('#mouse-account-edit-profile'));assert.deepEqual(JSON.parse(JSON.stringify(requests.at(-1))),{action:'set',args:{name:'Анна Петрова'}});
});

test('a different verified Mouse ID discards the previous profile edit draft',async()=>{
 let state={name:'First user',avatar:null,mouseId:9,verified:true,flashAvailable:false};const f=fixture({account:async()=>({phase:'authenticated',available:true,accountId:state.mouseId}),profile:async()=>state});await f.ui.open();f.$('#settings-profile-open').onclick();await f.ui.account.refresh();f.$('#mouse-account-edit-profile').onclick();f.$('#settings-profile-name-input').value='First private draft';f.ui.close();state={...state,name:'Second user',mouseId:10};await f.ui.open();
 assert.equal(f.$('#settings-profile-editor').hidden,true);assert.equal(f.$('#settings-profile-name-input').value,'Second user');assert.equal(f.$('#settings-profile-name').textContent,'Second user');
});

test('avatar uses only native PNG data, canceled picker preserves draft and user name is not translated',async()=>{
 const png='data:image/png;base64,iVBORw0KGgo=',requests=[];let state={name:'Настройки',avatar:'https://untrusted.invalid/avatar.png',mouseId:null,verified:false,deviceName:'Mac',flashAvailable:false};
 const f=fixture({profile:async(action,args)=>{requests.push({action,args});if(action==='choose-avatar')return{...state,canceled:true};if(action==='remove-avatar'){state={...state,avatar:null};return state;}return state;}});await f.ui.open();
 assert.equal(f.$('#settings-profile-photo').hidden,true);assert.equal(f.$('#settings-profile-photo').src,'');
 f.model.locale='en';f.ui.sync();assert.equal(f.$('#settings-profile-name').textContent,'Настройки');assert.equal(f.$('#settings-profile-id').textContent,'Mouse ID not assigned yet');
 f.$('#settings-profile-open').onclick();f.$('#settings-profile-name-input').value='Draft name';await f.$('#settings-profile-avatar-choose').onclick();
 assert.equal(f.$('#settings-profile-name-input').value,'Draft name');assert.equal(f.$('#settings-profile-name').textContent,'Настройки');assert.equal(f.$('#settings-profile-editor').hidden,false);
 f.ui.close();state={...state,avatar:png};await f.ui.open();assert.equal(f.$('#settings-profile-photo').src,png);assert.equal(f.$('#settings-profile-photo').hidden,false);
 f.$('#settings-profile-open').onclick();await f.$('#settings-profile-avatar-remove').onclick();assert.equal(f.$('#settings-profile-photo').src,'');assert.equal(f.$('#settings-profile-photo').hidden,true);
 assert.deepEqual(requests.map(row=>row.action),['state','choose-avatar','state','remove-avatar']);
});

test('late profile reply cannot reveal name, avatar or ID after entering incognito',async()=>{
 const reply=deferred();let nativeCalls=0,flashCalls=0;
 const f=fixture({profile:async()=>{nativeCalls++;return reply.promise;},openFlash:async()=>flashCalls++});const opening=f.ui.open();
 f.model.privateMode=true;f.ui.sync();reply.resolve({name:'Private owner name',avatar:'data:image/png;base64,aQ==',mouseId:1,verified:true,deviceName:'Mac',flashAvailable:true});await opening;
 assert.equal(f.$('#settings-profile-name').textContent,'Инкогнито');assert.equal(f.$('#settings-profile-id').textContent,'Профиль скрыт');assert.equal(f.$('#settings-profile-photo').src,'');assert.equal(f.$('#settings-profile-photo').hidden,true);
 assert.equal(f.$('#settings-profile-open').disabled,true);assert.equal(f.$('#settings-profile-flash').hidden,true);
 f.$('#settings-profile-open').onclick();await f.$('#settings-profile-save').onclick();await f.$('#settings-profile-flash').onclick();
 assert.equal(f.$('#settings-profile-editor').hidden,true);assert.equal(nativeCalls,1);assert.equal(flashCalls,0);
});

test('Flash launch follows native availability and closes settings only after opening succeeds',async()=>{
 const launched=deferred();let flashCalls=0;
 const f=fixture({profile:async()=>({name:'Анна',avatar:null,mouseId:null,verified:false,deviceName:'Mac',flashAvailable:true}),openFlash:async()=>{flashCalls++;return launched.promise;}});await f.ui.open();
 assert.equal(f.$('#settings-profile-flash').hidden,false);const opening=f.$('#settings-profile-flash').onclick();await Promise.resolve();
 assert.equal(flashCalls,1);assert.equal(f.ui.isOpen(),true);launched.resolve({ok:true});await opening;assert.equal(f.ui.isOpen(),false);
 const unavailable=fixture({profile:async()=>({name:'Анна',mouseId:2,verified:true,flashAvailable:false}),openFlash:async()=>flashCalls++});await unavailable.ui.open();
 assert.equal(unavailable.$('#settings-profile-flash').hidden,true);await unavailable.$('#settings-profile-flash').onclick();assert.equal(flashCalls,1);
});

test('Escape closes only the profile editor and discards an unsaved name',async()=>{
 const f=fixture({profile:async()=>({name:'Анна',mouseId:null,verified:false,flashAvailable:false})});await f.ui.open();f.$('#settings-profile-open').onclick();
 f.$('#settings-profile-name-input').value='Unsaved';let prevented=false,stopped=false;
 f.$('#settings-profile-editor').onkeydown({key:'Escape',target:f.$('#settings-profile-name-input'),preventDefault(){prevented=true;},stopPropagation(){stopped=true;}});
 assert.equal(prevented,true);assert.equal(stopped,true);assert.equal(f.$('#settings-profile-editor').hidden,true);assert.equal(f.$('#settings-profile-name-input').value,'Анна');assert.equal(f.ui.isOpen(),true);
});

test('renderTree keeps rebuilding panes while syncing settings only when the panel is open',async()=>{
 const f=fixture(),renderer=renderFixture(f);await f.ui.open();f.ui.close();
 f.model.tree=MouseLayout.preset(4);f.model.aiWidth=430;renderer.render();renderer.render();
 assert.equal(renderer.syncs,0,'closed settings do no work during repeated workspace renders');
 assert.equal(renderer.stage.querySelectorAll('.pane').length,4);assert.equal(f.$('#layout-select').value,'4');assert.equal(renderer.layouts,2);
 assert.equal(f.$('#settings-layout').value,'1');assert.equal(f.$('#settings-ai-width').value,'300');
 await f.ui.open();assert.equal(f.$('#settings-layout').value,'4');assert.equal(f.$('#settings-ai-width').value,'430');
 f.model.tree=MouseLayout.preset(6);f.model.aiWidth=510;renderer.render();
 assert.equal(renderer.syncs,1);assert.equal(renderer.stage.querySelectorAll('.pane').length,6);assert.equal(f.$('#settings-layout').value,'6');assert.equal(f.$('#settings-ai-width').value,'510');
 f.ui.close();renderer.render();assert.equal(renderer.syncs,1,'closing stops only the renderer-driven settings sync');assert.equal(renderer.layouts,4);
});

test('opening settings applies hidden model changes before showing the panel',async()=>{
 const f=fixture(),renderer=renderFixture(f);await f.ui.open();f.ui.close();
 Object.assign(f.model,{tree:MouseLayout.preset(12),aiWidth:670,theme:'light',locale:'en',appearance:{paneMode:'square',whiteTone:90},privateMode:true,controlSettings:{blockAds:true,showFavicons:false}});
 renderer.render();assert.equal(renderer.syncs,0);
 const dialog=f.$('#settings-dialog'),show=dialog.show.bind(dialog);let shown=0;
 dialog.show=()=>{
  assert.equal(f.$('#settings-layout').value,'12');assert.equal(f.$('#settings-ai-width').value,'670');
  assert.equal(f.$('[data-settings-theme=light]').getAttribute('aria-pressed'),'true');assert.equal(f.$('[data-settings-theme=dark]').getAttribute('aria-pressed'),'false');assert.equal(f.$('#settings-language').value,'en');
  assert.equal(f.$('#settings-square-grid').checked,true);assert.equal(f.$('#settings-white-tone').value,'90');
  assert.equal(f.$('[data-setting=blockAds]').checked,true);assert.equal(f.$('[data-setting=blockAds]').disabled,true);assert.equal(f.$('[data-setting=showFavicons]').checked,false);
  shown++;show();
 };
 await f.ui.open();assert.equal(shown,1);assert.equal(f.ui.isOpen(),true);assert.equal(dialog.open,true);
 f.ui.close();f.model.aiWidth=720;f.ui.sync();assert.equal(f.$('#settings-ai-width').value,'720','the explicit sync API still works while closed');
});

test('quick and Settings tone controls share committed presets and sliders without replacing focused controls',async()=>{
 const f=fixture({appearance:{whiteTone:80,tones:{whiteTemperature:50,blackTone:85,blackTemperature:-40}}});await f.ui.open();f.quickControls();
 const warm=f.$('[data-tone-family=white][data-tone-preset=warm]');
 // These are native buttons: Enter/Space activation uses the same click
 // handler. This small DOM verifies that synchronization retains the focused
 // control, while native keyboard delivery is checked by installed smoke.
 for(const button of f.document.querySelectorAll('[data-tone-preset]'))assert.equal(button.getAttribute('type'),'button');
 const quickWarm=f.$('#quick-white-tone').closest('[data-tone-kind=white]').querySelector('[data-tone-preset=warm]');quickWarm.focus();quickWarm.onclick();
 assert.equal(f.document.activeElement,quickWarm);assert.equal(quickWarm.getAttribute('aria-pressed'),'true');assert.equal(warm.getAttribute('aria-pressed'),'true');
 assert.deepEqual(MouseAppearance.toneSettings(f.model.appearance,'dark'),{whiteTone:55,whiteTemperature:100,blackTone:85,blackTemperature:-40});
 assert.equal(f.$('#settings-white-temperature').value,'100');assert.equal(f.$('#settings-white-tone-value').textContent,'#D4C6B4');assert.equal(f.$('#quick-white-tone-value').textContent,'#D4C6B4');
 assert.deepEqual(MouseAppearance.read(f.storage),f.model.appearance);assert.deepEqual(f.toneCalls.at(-1),{theme:'dark',whiteTone:55,tones:{whiteTemperature:100,blackTone:85,blackTemperature:-40}});
 const deep=f.$('#settings-black-tone').closest('[data-tone-kind=black]').querySelector('[data-tone-preset=deep]');deep.focus();deep.onclick();
 assert.equal(f.document.activeElement,deep);assert.equal(f.$('#quick-black-tone').value,'0');assert.equal(f.$('#quick-black-temperature').value,'0');assert.equal(f.$('#quick-black-tone-value').textContent,'#000000');
 assert.deepEqual(MouseAppearance.toneSettings(f.model.appearance,'dark'),{whiteTone:55,whiteTemperature:100,blackTone:0,blackTemperature:0});
 const slider=f.$('#settings-white-tone');slider.focus();slider.value='30';slider.oninput();
 assert.equal(f.document.activeElement,slider);assert.equal(f.$('#quick-white-tone').value,'30');assert.equal(warm.getAttribute('aria-pressed'),'false');assert.equal(quickWarm.getAttribute('aria-pressed'),'false');assert.equal(deep.getAttribute('aria-pressed'),'true');
 assert.deepEqual(f.errors,[]);
});

test('white and black reset restore only the current theme while preserving the other themes',async()=>{
 const f=fixture({appearance:{whiteTone:100,tones:{whiteTemperature:80,blackTone:85,blackTemperature:75}}});await f.ui.open();f.quickControls();
 const original=MouseAppearance.toneSettings(f.model.appearance);
 f.$('#settings-white-tone-reset').onclick();
 assert.deepEqual(MouseAppearance.toneSettings(f.model.appearance,'dark'),{whiteTone:55,whiteTemperature:0,blackTone:85,blackTemperature:75});
 for(const prefix of ['settings','quick']){assert.equal(f.$('#'+prefix+'-white-tone').value,'55');assert.equal(f.$('#'+prefix+'-white-temperature').value,'0');assert.equal(f.$('#'+prefix+'-black-tone').value,'85');assert.equal(f.$('#'+prefix+'-black-temperature').value,'75');}
 f.$('#quick-black-tone-reset').onclick();assert.deepEqual(MouseAppearance.toneSettings(f.model.appearance,'dark'),MouseAppearance.toneSettings(MouseAppearance.DEFAULTS));assert.deepEqual(MouseAppearance.read(f.storage),f.model.appearance);
 for(const theme of ['light','glass'])assert.deepEqual(MouseAppearance.toneSettings(f.model.appearance,theme),original);
 assert.deepEqual(f.toneCalls.at(-1),{theme:'dark',whiteTone:55});
});

test('tone controls translate preset and range announcements without changing current values or focus',async()=>{
 const f=fixture({appearance:{whiteTone:80,tones:{whiteTemperature:-70,blackTemperature:75}}});await f.ui.open();const quick=f.quickControls(),input=f.$('#quick-white-temperature');input.focus();
 f.model.locale='en';f.ui.sync();quick.sync();
 assert.equal(f.document.activeElement,input);assert.equal(input.getAttribute('aria-valuetext'),'Cooler 70');assert.equal(f.$('#settings-black-temperature').getAttribute('aria-valuetext'),'Warmer 75');
 for(const group of f.document.querySelectorAll('[data-tone-kind=white]'))assert.equal(group.querySelector('[data-tone-preset=paper]').textContent,'Paper');
 assert.equal(input.value,'-70');assert.equal(f.$('#settings-white-tone').value,'80');assert.equal(f.toneCalls.length,0,'localization does not write appearance or notify pages');
 f.model.locale='ru';f.ui.sync();quick.sync();assert.equal(input.getAttribute('aria-valuetext'),'Холоднее 70');assert.equal(f.document.activeElement,input);
});

function avatarFixture({photo=false,skipped=false,fail=false,held,settingsReady,show}={}){
 const catalogue=JSON.parse(fs.readFileSync(path.join(__dirname,'../shared/mouse-avatars/manifest.json'),'utf8'));
 const original='data:image/png;base64,aGVsbG8=';let state={name:'Mouse Test',avatar:photo?original:null,avatarPresetId:null,avatarChoicePending:!photo&&!skipped,mouseId:7,verified:true},unlocked=false;const actions=[];
 const f=fixture({withAvatarPicker:true,settingsReady,show,profile:async(action,args={})=>{
  actions.push({action,args:JSON.parse(JSON.stringify(args))});
  if(action==='state')return {...state};
  if(action==='avatar-catalog')return {...catalogue,available:true,unlockedPresetIds:catalogue.items.filter(item=>item.rarity==='common'||unlocked).map(item=>item.presetId),achievements:[{id:'two-devices',unlocked,progress:unlocked?2:1,target:2}]};
  if(action==='skip-avatar'){state.avatarChoicePending=false;return {...state};}
  if(action==='select-avatar'){if(held)await held.promise;if(fail)throw Error('server refused');state={...state,avatar:original,avatarPresetId:args.presetId,avatarChoicePending:false};return {...state};}
  if(action==='choose-avatar'){state={...state,avatar:original,avatarPresetId:null,avatarChoicePending:false};return {...state};}
  throw Error('Unexpected owned fixture action '+action);
 }});
 f.model.ready=true;return {...f,actions,state:()=>({...state}),unlock:()=>unlocked=true};
}
// Real renderer prompt/picker plus the real native navigation guard. The window
// compositor and DOM are controlled fixtures; installed User32 input remains a
// separate required gate.
function loadingAvatarFixture(){
 const {EventEmitter}=require('node:events'),win=new EventEmitter(),wc=new EventEmitter(),handlers=new Map(),writes=[];
 const shell={setBackgroundColor:value=>writes.push(value)},page={id:'retained-page'},root={children:[shell,page],addChildView(view,index){this.children=this.children.filter(item=>item!==view);this.children.splice(index??this.children.length,0,view);}};
 Object.assign(win,{webContents:wc,mouseShellView:shell,contentView:root,isDestroyed:()=>false,getContentSize:()=>[1280,900],setBackgroundColor:value=>writes.push(value)});
 require('./mouse-settings-overlay.cjs').install({win,ipcMain:{handle:(name,handler)=>handlers.set(name,handler),removeHandler:name=>handlers.delete(name)},trusted:event=>{if(event!==wc)throw Error('Untrusted frame');}});
 const open={open:true,anchor:{x:20,y:20}},invoke=(channel,...args)=>handlers.get(channel)(wc,...args);
 wc.emit('did-start-navigation',{},'file://shell',false,true);
 const f=avatarFixture({settingsReady:()=>invoke('mouse:settings-ready'),show:async dialog=>{invoke('mouse:settings-overlay',open);dialog.showModal();}});
 return{...f,win,wc,handlers,writes,root,shell,page,forceOpen:()=>invoke('mouse:settings-overlay',open)};
}
test('automatic avatar offer waits for native did-finish-load and keeps the normal open guard',async()=>{
 const f=loadingAvatarFixture(),before=f.state(),first=f.ui.promptAvatar(),duplicate=f.ui.promptAvatar();
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.ui.avatarPicker.isOpen(),false);assert.deepEqual(f.actions,[]);assert.deepEqual(f.writes,[]);assert.deepEqual(f.root.children,[f.shell,f.page]);
 assert.throws(f.forceOpen,/Settings document is navigating/);
 f.wc.emit('did-start-navigation',{},'file://shell#hash',true,true);f.wc.emit('did-start-navigation',{},'https://owned.invalid',false,false);
 await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(f.actions,[]);
 f.wc.emit('did-finish-load');assert.equal(await first,true);assert.equal(await duplicate,false);
 assert.equal(f.ui.avatarPicker.isOpen(),true);assert.equal(f.$('#mouse-avatar-grid').querySelectorAll('[data-preset-id]').length,30);assert.deepEqual(f.state(),before,'Readiness and opening cannot choose or skip an avatar');
 assert.equal(f.actions.filter(call=>call.action==='avatar-catalog').length,1);assert.deepEqual(f.root.children,[f.page,f.shell]);assert.equal(await f.ui.promptAvatar(),false);
 f.win.emit('closed');assert.equal(f.handlers.size,0);
});
test('a cancelled document readiness wait cannot open or consume the pending avatar offer',async()=>{
 for(const reason of ['navigation','crash','load-failure','close','private']){
  const f=loadingAvatarFixture(),before=f.state(),opening=f.ui.promptAvatar();await new Promise(resolve=>setImmediate(resolve));
  if(reason==='navigation')f.wc.emit('did-start-navigation',{},'file://next-shell',false,true);
  else if(reason==='crash')f.wc.emit('render-process-gone');
  else if(reason==='load-failure')f.wc.emit('did-fail-load',{},-2,'Failed','file://shell',true);
  else if(reason==='close')f.win.emit('closed');
  else{f.model.privateMode=true;f.ui.sync();f.wc.emit('did-finish-load');}
  assert.equal(await opening,false,reason);f.wc.emit('did-finish-load');await new Promise(resolve=>setImmediate(resolve));
  assert.equal(f.ui.avatarPicker.isOpen(),false,reason);assert.deepEqual(f.actions,[],reason);assert.deepEqual(f.state(),before,reason);assert.deepEqual(f.writes,[],reason);
  if(reason==='navigation'){assert.equal(await f.ui.promptAvatar(),true,'A cancelled wait did not consume the one-shot offer');assert.equal(f.$('#mouse-avatar-grid').querySelectorAll('[data-preset-id]').length,30);}
  if(reason!=='close')f.win.emit('closed');assert.equal(f.handlers.size,0);
 }
});
test('first-run avatar choice shows all thirty characters, submits only the chosen ID, and does not repeat',async()=>{
 const f=avatarFixture();assert.equal(await f.ui.promptAvatar(),true);assert.equal(f.ui.avatarPicker.isOpen(),true);
 assert.equal(f.$('#mouse-avatar-grid').querySelectorAll('[data-preset-id]').length,30);
 assert.equal(f.$('#mouse-avatar-title').textContent,'Выбери своего Мауса.');assert.equal(f.$('#mouse-avatar-description').textContent,'Он будет жить в твоем Доме');
 f.$('[data-preset-id="mouse-m02-tobi"]').onclick();assert.equal(f.$('[data-preset-id="mouse-m02-tobi"]').getAttribute('aria-selected'),'true');
 await f.$('[data-avatar-action="choose"]').onclick();assert.equal(f.ui.avatarPicker.isOpen(),false);assert.equal(f.state().avatarPresetId,'mouse-m02-tobi');
 assert.deepEqual(f.actions.filter(call=>call.action==='select-avatar'),[{action:'select-avatar',args:{presetId:'mouse-m02-tobi'}}]);assert.equal(await f.ui.promptAvatar(),false);
});
test('rare avatars show the real requirement, cannot submit while locked, and refresh unlocks the selection',async()=>{
 const f=avatarFixture();await f.ui.promptAvatar();f.$('[data-preset-id="mouse-m10-lev"]').onclick();
 assert.equal(f.$('[data-avatar-action="choose"]').disabled,true);assert.match(f.$('#mouse-avatar-detail').textContent,/двух устройствах/);assert.equal(f.$('#mouse-avatar-progress').textContent,'Устройств: 1 / 2');
 await f.$('[data-avatar-action="choose"]').onclick();assert.equal(f.actions.some(call=>call.action==='select-avatar'),false);
 f.$('[data-avatar-filter="rare"]').onclick();assert.equal(f.$('#mouse-avatar-grid').querySelectorAll('[data-preset-id]').length,2);
 f.unlock();await f.$('[data-avatar-action="refresh"]').onclick();assert.equal(f.$('[data-avatar-action="choose"]').disabled,false);assert.equal(f.$('#mouse-avatar-rarity').textContent,'Редкий · открыт');
 await f.$('[data-avatar-action="choose"]').onclick();assert.equal(f.state().avatarPresetId,'mouse-m10-lev');
});
test('first-run skip persists once; existing custom photos and prior skips never auto-open the picker',async()=>{
 const f=avatarFixture();await f.ui.promptAvatar();await f.$('[data-avatar-action="cancel"]').onclick();assert.equal(f.state().avatarChoicePending,false);assert.equal(f.state().avatar,null);assert.equal(f.actions.filter(call=>call.action==='skip-avatar').length,1);
 for(const options of [{photo:true},{skipped:true}]){const old=avatarFixture(options);assert.equal(await old.ui.promptAvatar(),false);assert.equal(old.ui.avatarPicker.isOpen(),false);assert.equal(old.actions.some(call=>call.action==='avatar-catalog'),false);}
});
test('selection rejection leaves the dialog open and the previous avatar unchanged',async()=>{
 const f=avatarFixture({fail:true});await f.ui.promptAvatar();await f.$('[data-avatar-action="choose"]').onclick();
 assert.equal(f.ui.avatarPicker.isOpen(),true);assert.equal(f.state().avatar,null);assert.match(f.$('#mouse-avatar-notice').textContent,/Прежний аватар/);assert.equal(f.$('#mouse-avatar-notice').dataset.error,'true');assert.equal(f.$('[data-avatar-action="choose"]').disabled,false);
});
test('avatar keyboard navigation preserves one selected option and private mode discards a late reply',async()=>{
 const held=deferred(),f=avatarFixture({held});await f.ui.promptAvatar();const first=f.$('[data-preset-id="mouse-m01-erik"]');let prevented=false;
 for(const handler of f.$('#mouse-avatar-picker').events.get('keydown'))handler({key:'ArrowRight',target:first,preventDefault(){prevented=true;},stopPropagation(){}});
 assert.equal(prevented,true);assert.equal(f.document.activeElement.dataset.presetId,'mouse-m02-tobi');assert.equal(f.$('#mouse-avatar-grid').querySelectorAll('[aria-selected="true"]').length,1);
 const saving=f.$('[data-avatar-action="choose"]').onclick();f.model.privateMode=true;f.ui.sync();assert.equal(f.ui.avatarPicker.isOpen(),false);held.resolve();await saving;
 assert.equal(f.ui.avatarPicker.isOpen(),false);assert.equal(f.$('#settings-profile-photo').getAttribute('src'),null);assert.equal(f.$('#settings-profile-name').textContent,'Инкогнито');
});

test('Windows shell keeps the Mouse title across locales and preserves functional Home and custom names',()=>{
 const document=dom(),initialTitle=fs.readFileSync(path.join(__dirname,'mouse/index.html'),'utf8').match(/<title>([^<]*)<\/title>/)?.[1];
 assert.equal(initialTitle,'Mouse');document.title=initialTitle;
 const home=document.createElement('h2'),custom=document.createElement('span');home.textContent='О браузере';custom.className='pane-title';custom.textContent='Mouse Browser — мой Дом';document.body.append(home,custom);
 const context=vm.createContext({document,MouseNative:{platform:'win32'},NodeFilter:{SHOW_TEXT:4},MutationObserver:class{observe(){}},queueMicrotask});vm.runInContext(locale,context);
 for(const [value,label]of [['ru','О Доме'],['en','About Home'],['ru','О Доме']]){
  context.MouseLocale.apply(value);assert.equal(document.title,'Mouse');assert.equal(document.documentElement.lang,value);assert.equal(home.textContent,label);assert.equal(custom.textContent,'Mouse Browser — мой Дом');
 }
});

// Current Windows633 uses the shipped settings markup, handlers and browser
// controllers below. The click callback is a unit harness, not native proof.
function windows633ThemeFixture({theme='light',glass={top:false,bottom:false},clock=Date}={}){
 const document=dom(),originalQuery=document.querySelector.bind(document),brand=document.createElement('span'),icon=document.createElement('img'),favicon=document.createElement('link');brand.className='brand';brand.append(icon);favicon.setAttribute('rel','icon');document.body.append(brand,favicon);
 document.querySelector=selector=>selector==='.brand img'?icon:selector.startsWith('#settings-dialog ')?originalQuery('#settings-dialog').querySelector(selector.slice(17)):originalQuery(selector);
 const model={theme,locale:'ru',appearance:MouseAppearance.normalize({glass}),tree:MouseLayout.preset(1),aiWidth:300,privateMode:false,controlSettings:{}},errors=[],stored=new Map(),storage={getItem:key=>stored.get(key)||null,setItem:(key,value)=>stored.set(key,value)};
 const N={version:'6.0.64',platform:'win32',zoom:async()=>({factor:1}),update:async()=>({phase:'idle'}),archive:async()=>({enabled:false,count:0}),import:async()=>({bookmarksCount:0,passwords:{available:true,count:0}}),settings:async()=>({}),appearance:async()=>{},onZoom(){},onUpdate(){},onSettings(){},onLibrary(){}};
 document.documentElement.dataset.theme=theme;document.documentElement.dataset.platform='win32';
 const context={document,MouseAppearance:{...MouseAppearance,apply:(value,target=document.documentElement)=>MouseAppearance.apply(value,target),update:(current,changes,options)=>MouseAppearance.update(current,changes,{...options,storage,target:document.documentElement})},MouseLayout,NodeFilter:{SHOW_TEXT:4},MutationObserver:class{observe(){}},queueMicrotask,setTimeout,clearTimeout,getComputedStyle:()=>({gridTemplateColumns:'90px 90px 90px 90px 90px'}),m:model,N,MouseNative:N,settingsUI:null,roomTabsUI:null,roomSurfaceUI:null,glassUI:{sync:async()=>{}},toneUI:null,chromeControls:null,requestLayout(){},save(){},setStatus:value=>errors.push(value)};
 vm.createContext(context);for(const file of ['mouse/temperature.js','mouse/chrome-surface-settings.js','mouse/account-ui.js','mouse/settings-panel.js','mouse/i18n.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,file),'utf8'),context);
 const browser=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8');for(const name of ['setAppearance','setTheme'])vm.runInContext(browser.split('\n').find(line=>line.startsWith(' function '+name+'(')),context);
 const ui=context.createMouseSettings({N,model,show:async dialog=>dialog.show(),action(){},setTheme:theme=>context.setTheme(theme),setLocale(){},setAppearance:changes=>context.setAppearance(changes),changeLayout(){},applySide(){},save(){},zoom(){},onSidebar(){},status:value=>errors.push(value)});context.settingsUI=ui;context.MouseTest={model,settingsUI:ui};
 const file=path.join(__dirname,'mouse-664-windows-retained-633-smoke.cjs'),source=fs.readFileSync(file,'utf8'),module={exports:{}},processMock={platform:'win32',pid:63364};
 Function('require','module','exports','process','Date',source)(id=>id==='electron'||id.startsWith('./')?{}:require(id),module,module.exports,processMock,clock);const helpers=module.exports.fixtures,inputs=[],rows=[];
 const read=async expression=>JSON.parse(JSON.stringify(vm.runInContext(expression,context)));
 const click=async selector=>{const button=document.querySelector(selector);assert.ok(button,'Actual installed control is absent: '+selector);assert.equal(button.disabled,false);await button.onclick();const row={selector,pid:processMock.pid,source:'User32',navigates:false,point:{x:30,y:40},at:clock.now(),events:[{type:'click',trusted:true,matches:true,selector}]};inputs.push(row);return row;};
 const until=async(check,label,ms=10000)=>{assert.ok(ms>0&&ms<=10000);assert.equal(await check(),true,label);};
 return{document,model,ui,helpers,source,context,inputs,rows,errors,processMock,read,click,until,options:{app:{getVersion:()=>N.version},read,click,until,remainingMs:()=>240000,record:row=>rows.push(row)}};
}

test('Windows633 actual current driver uses explicit settings buttons and restores the base theme',async()=>{
 for(const [theme,glass]of [['light',{top:false,bottom:false}],['dark',{top:false,bottom:false}],['light',{top:true,bottom:true}],['dark',{top:true,bottom:false}]]){
  const f=windows633ThemeFixture({theme,glass});await f.ui.open();const initial={theme};
  const source=process.env.MOUSE_633_NATIVE_TEST_SOURCE?fs.readFileSync(process.env.MOUSE_633_NATIVE_TEST_SOURCE,'utf8'):f.source,start=source.indexOf("   await selectCategory('appearance');const themeBefore=initial.theme;"),end=source.indexOf('\n   const searchInput=',start);assert.ok(start>=0&&end>start);
  const facts={},captures=[],scope={process:f.processMock,app:f.options.app,initial,facts,selectSettingsTheme:f.helpers.selectSettingsTheme,remaining:f.options.remainingMs,click:f.click,fixture:{js:f.read,until:f.until},selectCategory:async page=>f.ui.selectPage(page),screenCapture:async(name,kind)=>{const state=await f.read('('+f.helpers.settingsThemeReadback.toString()+')()');f.helpers.checkedSettingsTheme(state);captures.push({name,kind,state});}};
  await Function(...Object.keys(scope),'return (async()=>{'+source.slice(start,end)+'})()')(...Object.values(scope));
  assert.equal(facts.settingsThemeSelections.length,3);assert.deepEqual(facts.settingsThemeSelections.map(row=>row.requested),['light','dark',theme]);assert.ok(facts.settingsThemeSelections.every(row=>row.ok&&row.budgetMs===10000));
  assert.deepEqual(captures.map(row=>[row.name,row.state.choice]),[['mouse-633-settings-light.png','light'],['mouse-633-settings-dark.png','dark']]);assert.equal(f.model.theme,theme);assert.deepEqual(MouseAppearance.glassSettings(f.model.appearance),{top:false,bottom:false});
  assert.ok(f.inputs.every(row=>/^#settings-dialog \[data-settings-theme="(?:light|dark)"\]$/.test(row.selector)));assert.equal(f.document.querySelector('#settings-dark'),null);assert.equal(f.errors.length,0);
 }
});

test('Windows633 native selection refuses mismatched controls, foreign input and original deadline overrun',async()=>{
 for(const mutation of ['pressed','pid','trusted','deadline']){
  let now=1000;const f=windows633ThemeFixture({clock:{now:()=>now}});await f.ui.open();f.ui.selectPage('appearance');const options={...f.options};
  if(mutation==='pressed')options.read=async expression=>{const value=await f.read(expression);value.controls[0].pressed='false';return value;};
  else options.click=async selector=>{const value=await f.click(selector);if(mutation==='pid')value.pid++;if(mutation==='trusted')value.events[0].trusted=false;if(mutation==='deadline')now+=10001;return value;};
  await assert.rejects(f.helpers.selectSettingsTheme('dark',options));assert.equal(f.rows.length,1);assert.equal(f.rows[0].ok,false);assert.ok(f.rows[0].error);
 }
});

test('Windows633 and640 exact overview contract follows the actual panel open and filter behavior',async()=>{
 const f=windows633ThemeFixture();await f.ui.open();const visible=()=>f.document.querySelector('#settings-dialog').querySelectorAll('[data-settings-section]').filter(section=>!section.hidden).map(section=>section.dataset.settingsSection);
 assert.deepEqual(visible(),['privacy','overview-links','appearance']);assert.deepEqual(f.helpers.overviewSections('win32','6.0.64'),visible());
 f.ui.selectPage('appearance');assert.ok(!visible().includes('privacy')&&visible().includes('appearance'));f.ui.selectPage('overview');assert.deepEqual(visible(),['privacy','overview-links','appearance']);
 for(const [platform,version]of [['darwin','6.0.64'],['win32','6.0.56'],['win32','6.0.64-beta'],[undefined,undefined]])assert.deepEqual(f.helpers.overviewSections(platform,version),['privacy','overview-links']);
 const {assertOverview,PAGES}=require('./mouse-664-windows-retained-640-settings-smoke.cjs').fixtures;
 const value={renderer:{platform:f.context.MouseNative.platform,version:f.context.MouseNative.version},theme:'light',open:true,selectedPage:'overview',query:'',sections:f.document.querySelector('#settings-dialog').querySelectorAll('[data-settings-section]').map(section=>({id:section.dataset.settingsSection,hidden:section.hidden})),main:{x:0,y:0,width:400,height:400,clientWidth:400,scrollWidth:400,scrollTop:0},navigation:PAGES.map((id,i)=>({id,label:id,icon:{tone:String(i),viewBox:'0 0 24 24',paths:1,background:'linear-gradient(unit)'}})),surface:{backdropFilter:'none',backgroundColor:'rgba(255,255,255,.9)'},toolbar:{backgroundColor:'rgb(216,216,216)'},overlay:{open:true,backdropFilter:'none',backgroundColor:'rgba(255, 255, 255, 0.5)'},adblock:{tag:f.document.querySelector('[data-setting="blockAds"]').tagName,type:f.document.querySelector('[data-setting="blockAds"]').getAttribute('type'),role:f.document.querySelector('[data-setting="blockAds"]').getAttribute('role'),visible:true,receivesPoint:true,bounds:{x:10,y:10,width:42,height:24},state:'off',fontSize:12}};
 assertOverview(value,true,'win32','6.0.64');assert.throws(()=>assertOverview(value,true,'darwin','6.0.64'));
 const hidden=structuredClone(value);hidden.sections.find(row=>row.id==='appearance').hidden=true;assert.throws(()=>assertOverview(hidden,true,'win32','6.0.64'));
 await assert.rejects(f.click('#settings-dark'),/actual installed control is absent/i);assert.equal(f.inputs.length,0);
});

// The actual settings constructor supplies the input and all navigation. This
// unit host models rectangles from the shipped switch rule; native pixels and
// User32 events remain the installed application's separate acceptance gate.
function windows640SwitchFixture(theme='light'){
 const f=windows633ThemeFixture({theme}),helpers=require('./mouse-664-windows-retained-640-settings-smoke.cjs').fixtures,scope={platform:'win32',version:'6.0.64'};
 const css=fs.readFileSync(path.join(__dirname,'mouse/settings-glass.css'),'utf8'),selector=':root:is([data-platform=darwin],[data-platform=win32]) input[role=switch] {',start=css.indexOf(selector);
 assert.ok(start>=0);assert.match(fs.readFileSync(path.join(__dirname,'mouse/index.html'),'utf8'),/href="settings-glass\.css"/);
 const block=css.slice(start+selector.length,css.indexOf('}',start)),declarations=Object.fromEntries(block.split(';').filter(row=>row.trim()).map(row=>{const colon=row.indexOf(':');return[row.slice(0,colon).trim(),row.slice(colon+1).trim()];}));
 const pixels=name=>{assert.match(declarations[name],/^\d+px$/);return Number(declarations[name].slice(0,-2));},size={width:pixels('--mouse-switch-width'),height:pixels('--mouse-switch-height')};
 assert.deepEqual(size,{width:42,height:24});assert.equal(declarations['box-sizing'],'border-box !important');
 for(const name of ['width','min-width','max-width'])assert.equal(declarations[name],'var(--mouse-switch-width) !important');
 for(const name of ['height','min-height','max-height'])assert.equal(declarations[name],'var(--mouse-switch-height) !important');
 assert.equal(declarations.flex,'0 0 var(--mouse-switch-width) !important');
 const panel=f.document.querySelector('#settings-dialog'),main=panel.querySelector('.settings-main'),sidebar=panel.querySelector('.settings-sidebar'),input=panel.querySelector('[data-setting="blockAds"]'),toolbar=f.document.createElement('header'),rect=(x,y,width,height)=>({x,y,width,height,top:y,left:x,right:x+width,bottom:y+height}),hidden=node=>{for(let e=node;e;e=e.parentElement)if(e.hidden)return true;return false;};
 toolbar.className='toolbar';f.document.body.append(toolbar);const geometry=new Map([[panel,rect(0,0,600,700)],[main,rect(180,50,400,600)],[sidebar,rect(0,50,170,600)]]);let blocked=false;
 for(const node of f.document.querySelectorAll('*'))node.getBoundingClientRect=()=>hidden(node)?rect(0,0,0,0):node===input?rect(520,100,size.width,size.height):geometry.get(node)||rect(10,10,30,30);
 Object.defineProperty(input,'type',{get:()=>input.getAttribute('type')});main.clientWidth=400;main.scrollWidth=400;main.scrollTop=0;
 f.document.body.classList.toggle('settings-overlay-open',true);f.document.elementFromPoint=()=>blocked?f.document.body:input;
 f.context.getComputedStyle=(node,pseudo)=>({visibility:hidden(node)?'hidden':'visible',fontSize:'12px',backgroundColor:node===f.document.body&&pseudo==='::after'?(theme==='light'?'rgba(255, 255, 255, 0.5)':'rgba(0, 0, 0, 0.5)'):node===panel?(theme==='light'?'rgba(255, 255, 255, 0.9)':'rgba(20, 30, 40, 0.9)'):'rgb(216, 216, 216)',backgroundImage:'linear-gradient(white, black)',backdropFilter:'none'});
 return{...f,helpers,scope,input,size,block:value=>blocked=value,readOverview:()=>f.read('('+helpers.readback.toString()+')('+JSON.stringify(scope)+')')};
}

test('Windows640 reads the actual labelled switch and shipped 42 by 24 rule in both themes',async()=>{
 for(const theme of ['light','dark']){
  const f=windows640SwitchFixture(theme);await f.ui.open();const value=await f.readOverview();
  assert.deepEqual(value.renderer,f.scope);assert.deepEqual([value.adblock.tag,value.adblock.type,value.adblock.role],['INPUT','checkbox','switch']);assert.deepEqual([value.adblock.bounds.width,value.adblock.bounds.height],[42,24]);
  assert.equal(f.input.closest('label').classList.contains('settings-switch-feature'),true);assert.equal(value.adblock.checked,false);assert.equal(value.adblock.disabled,false);
  f.helpers.assertOverview(value,true,'win32','6.0.64');assert.deepEqual(f.errors,[]);
 }
});

test('Windows640 refuses the retired width, hidden or blocked switches and foreign renderer identity',async()=>{
 const f=windows640SwitchFixture();await f.ui.open();const valid=await f.readOverview(),check=value=>f.helpers.assertOverview(value,true,'win32','6.0.64');
 for(const [width,height]of [[40,24],[44,24],[42,22],[42,26]]){Object.assign(f.size,{width,height});const value=await f.readOverview();assert.throws(()=>check(value),/42 by 24/);}Object.assign(f.size,{width:42,height:24});
 f.input.hidden=true;const hidden=await f.readOverview();assert.equal(hidden.adblock.visible,false);assert.throws(()=>check(hidden));f.input.hidden=false;
 f.block(true);const blocked=await f.readOverview();assert.equal(blocked.adblock.receivesPoint,false);assert.throws(()=>check(blocked));f.block(false);
 for(const mutate of [v=>delete v.renderer,v=>v.renderer.platform='darwin',v=>v.renderer.version='6.0.63',v=>v.adblock.tag='SPAN',v=>v.adblock.type='text',v=>v.adblock.role='checkbox',v=>v.main.scrollTop=1,v=>v.adblock.bounds.x=v.main.x-1]){const value=structuredClone(valid);mutate(value);assert.throws(()=>check(value));}
 for(const renderer of [{platform:'darwin',version:'6.0.64'},{platform:'win32',version:'6.0.63'},{platform:'win32',version:undefined}]){Object.assign(f.context.MouseNative,renderer);await assert.rejects(f.readOverview(),/renderer owner mismatch/);}Object.assign(f.context.MouseNative,f.scope);check(await f.readOverview());
 const legacy=structuredClone(valid);delete legacy.renderer;legacy.sections.find(row=>row.id==='appearance').hidden=true;legacy.adblock.bounds.width=44;
 f.helpers.assertOverview(legacy,true,'darwin','6.0.64');f.helpers.assertOverview(legacy,true,'win32','6.0.56');legacy.adblock.bounds.width=42;assert.throws(()=>f.helpers.assertOverview(legacy,true,'darwin','6.0.64'));
});

test('Windows65 removal acceptance keeps every settings section including the scoped Home controls',async()=>{
 const C=require('./mouse-637-agent-removal-contract.cjs'),owner={platform:'win32',version:'6.0.65'};
 const f=fixture({home:{platform:owner.platform,enabled:false,change:async()=>assert.fail('Unexpected request')}});
 await f.ui.open();
 const sections=f.document.querySelectorAll('[data-settings-section]').map(card=>card.dataset.settingsSection);
 const current={selectors:Object.fromEntries(C.SELECTORS.map(id=>[id,0])),preloadKeys:[],globals:[],modelKeys:[],
  modes:['content','design','support','trader'],presetKeys:[],aiOptions:[...C.AI_CATALOG,'custom'],settingsSections:sections};
 C.assertReadback(current,owner);
 for(const invalid of [C.SETTINGS_SECTIONS,sections.slice(1),[...sections,'agent'],[...sections,'home-access'],[sections[1],sections[0],...sections.slice(2)]]){
  assert.throws(()=>C.assertReadback({...current,settingsSections:invalid},owner),/Browser settings sections/);
 }
 for(const legacy of [{platform:'win32',version:'6.0.64'},{platform:'darwin',version:'6.0.65'}]){
  assert.throws(()=>C.assertReadback(current,legacy),/Browser settings sections/);
  C.assertReadback({...current,settingsSections:C.SETTINGS_SECTIONS},legacy);
 }
 assert.throws(()=>C.assertReadback({...current,preloadKeys:['agent']},owner),/Removed Agent runtime/);
});
test('Home connection follows ad blocking on Overview and Privacy and is searchable in both languages',async()=>{
 const f=fixture({home:{platform:'win32',enabled:true,change:async()=>assert.fail('Opening settings must not grant access')}});
 await f.ui.open();
 const home=f.$('[data-settings-section=home-access]'),input=f.$('#settings-home-switch'),button=f.$('#settings-home-open');
 const cards=f.document.querySelectorAll('[data-settings-section]');
 assert.equal(cards[cards.indexOf(f.$('[data-settings-section=privacy]'))+1],home);
 assert.equal(home.hidden,false);assert.equal(input.checked,true);assert.equal(input.disabled,false);
 assert.equal(input.getAttribute('role'),'switch');assert.equal(input.hasAttribute('data-setting'),false);
 assert.ok(input.closest('.settings-switch-feature'));assert.equal(button.hidden,false);
 assert.equal(button.textContent,'Открыть подключение');assert.equal(home.querySelector('h3').textContent,'Доступ ИИ к Дому');
 f.ui.selectPage('privacy');assert.equal(home.hidden,false);f.ui.selectPage('appearance');assert.equal(home.hidden,true);
 for(const query of ['ИИ','Показать Дом','подключение','13-е окно','ChatGPT','AI Home','connect']){
  const search=f.$('#settings-search');search.value=query;search.oninput();assert.equal(home.hidden,false,query);
 }
 f.model.locale='en';f.ui.sync();assert.equal(button.textContent,'Open connection settings');
 assert.equal(home.querySelector('h3').textContent,'AI access to Home');assert.match(f.$('#settings-home-hint').textContent,/ends the session/);
 f.model.locale='ru';f.ui.sync();assert.equal(button.textContent,'Открыть подключение');
 assert.deepEqual(f.calls,[]);
});

test('Home changes use the dedicated controller and close settings only when opening the AI panel',async()=>{
 const calls=[];
 const f=fixture({settings:{blockAds:true},home:{enabled:false,change:async enabled=>{
  calls.push([enabled,f.ui.isOpen()]);f.model.homeAccessEnabled=enabled;
 }}});
 await f.ui.open();
 const input=f.$('#settings-home-switch'),button=f.$('#settings-home-open');
 assert.equal(input.checked,false);assert.equal(button.hidden,true);
 input.checked=true;await input.onchange();assert.equal(input.checked,true);assert.equal(f.ui.isOpen(),false);
 await f.ui.open();assert.equal(button.hidden,false);await button.onclick();
 await f.ui.open();input.checked=false;await input.onchange();
 assert.equal(input.checked,false);assert.equal(f.ui.isOpen(),true);assert.equal(button.hidden,true);
 assert.deepEqual(calls,[[true,false],[true,false],[false,true]]);
 assert.deepEqual(f.calls,[]);assert.equal(f.$('[data-setting=blockAds]').checked,true);
});

test('Home retries an unknown status without activating access and shows only the current native setting',async()=>{
 let reads=0;
 const f=fixture({home:{change:async()=>{throw Error('private endpoint');},refresh:async()=>{if(++reads===2)f.model.homeAccessEnabled=true;}}});
 await f.ui.open();const input=f.$('#settings-home-switch'),button=f.$('#settings-home-open');
 assert.equal(reads,1);assert.equal(input.disabled,true);assert.equal(button.hidden,false);assert.equal(button.textContent,'Проверить снова');
 await button.onclick();assert.equal(reads,2);assert.equal(input.disabled,false);assert.equal(input.checked,true);
 input.checked=false;await input.onchange();assert.equal(input.checked,true);assert.equal(f.ui.isOpen(),true);
 assert.equal(f.errors.length,1);assert.doesNotMatch(f.errors[0],/private endpoint/);
 f.model.homeAccessEnabled=false;f.ui.syncHomeAccess();assert.equal(input.checked,false);
});

test('private mode and unsupported platforms never expose Home via Settings search or actions',async()=>{
 const home={enabled:true,change:async()=>assert.fail('No grants from private windows'),refresh:async()=>assert.fail('No private lookup')};
 for(const options of [{},{home:{...home,platform:'linux'}}]){
  const f=fixture(options);await f.ui.open();assert.equal(f.$('#settings-home-switch'),null);
 }
 const f=fixture({home});f.model.privateMode=true;f.model.homeAccessEnabled=undefined;await f.ui.open();
 const search=f.$('#settings-search');search.value='ChatGPT';search.oninput();
 assert.equal(f.$('[data-settings-section=home-access]').hidden,true);
 const input=f.$('#settings-home-switch'),button=f.$('#settings-home-open');assert.ok(input.disabled&&button.disabled);
 input.checked=true;await input.onchange();await button.onclick();assert.deepEqual(f.calls,[]);assert.deepEqual(f.errors,[]);
});
