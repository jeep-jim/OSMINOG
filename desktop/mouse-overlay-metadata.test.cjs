'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {OverlayGate}=require('./mouse-overlays.cjs');

// Match the browser's same-value class writes: DOMTokenList.add still queues
// an attribute mutation when its token already exists. This model drives the
// shipped decorator's real body observer, rather than calling a copied rule.
function chromeMetadataFixture(platform){
 const document=require('./testfixtures/mouse-account-dom.cjs')(),icons=require('./mouse/chrome-icons.js'),observers=[];
 const proto=Object.getPrototypeOf(document.body),contains=(parent,node)=>{for(let at=node;at;at=at.parentElement)if(at===parent)return true;return false;};
 function notify(record){for(const observer of observers){
  const options=observer.options;if(!options||!(observer.target===record.target||options.subtree&&contains(observer.target,record.target)))continue;
  if(!options[record.type]||record.type==='attributes'&&options.attributeFilter&&!options.attributeFilter.includes(record.attributeName))continue;
  observer.records.push(record);if(observer.queued)continue;observer.queued=true;queueMicrotask(()=>{observer.queued=false;const batch=observer.records.splice(0);if(batch.length){observer.deliveries++;observer.callback(batch);}});
 }}
 const setAttribute=proto.setAttribute,append=proto.append,querySelector=proto.querySelector;
 proto.setAttribute=function(name,value){const oldValue=this.getAttribute(name);setAttribute.call(this,name,value);notify({type:'attributes',target:this,attributeName:name,oldValue});};
 proto.append=function(...nodes){append.apply(this,nodes);if(nodes.length)notify({type:'childList',target:this,addedNodes:nodes,removedNodes:[]});};
 proto.replaceChildren=function(...nodes){const removedNodes=this.children.slice();for(const node of removedNodes)node.parentElement=null;this.children=[];append.apply(this,nodes);notify({type:'childList',target:this,addedNodes:nodes,removedNodes});};
 proto.prepend=function(node){if(node.parentElement)node.parentElement.children=node.parentElement.children.filter(child=>child!==node);node.parentElement=this;this.children.unshift(node);notify({type:'childList',target:this,addedNodes:[node],removedNodes:[]});};
 proto.querySelector=function(selector){if(selector===':scope>svg')return this.children.find(node=>node.tagName==='SVG')||null;if(selector===':scope>.library-glyph>svg')return this.children.find(node=>node.className==='library-glyph')?.children.find(node=>node.tagName==='SVG')||null;return querySelector.call(this,selector);};
 Object.defineProperty(proto,'firstElementChild',{get(){return this.children.find(node=>node.nodeType===1)||null;}});
 Object.defineProperty(proto,'classList',{get(){const node=this;return{contains:name=>node.className.split(/\s+/).includes(name),add(...names){node.setAttribute('class',[...new Set([...node.className.split(/\s+/).filter(Boolean),...names])].join(' '));},remove(...names){node.setAttribute('class',node.className.split(/\s+/).filter(name=>name&&!names.includes(name)).join(' '));}};}});
 class MutationObserver{constructor(callback){this.callback=callback;this.records=[];this.deliveries=0;observers.push(this);}observe(target,options){Object.assign(this,{target,options});}takeRecords(){return this.records.splice(0);}disconnect(){this.options=null;this.records.length=0;}}
 document.getElementById=id=>document.querySelector('#'+id);
 document.body.innerHTML='<main id="stage">'+[1,2,3,4].map(index=>'<section class="pane" data-pane="p'+index+'"><span class="pane-title">Track '+index+'</span><button data-pane-action="reload"><svg><path d="M0 0"/></svg></button></section>').join('')+'</main>';
 const context=vm.createContext({document,MouseNative:{platform,version:'6.0.64'},MouseChromeIcons:icons,MutationObserver,queueMicrotask});
 vm.runInContext(fs.readFileSync('mouse/chrome-icons-ui.js','utf8'),context);
 const mutations=[],observer=new MutationObserver(batch=>mutations.push(...batch));observer.observe(document.getElementById('stage'),{subtree:true,childList:true,attributes:true,characterData:true});
 return{document,icons,context,mutations,deliveries:()=>observers[0].deliveries,async flush(){for(let i=0;i<24;i++)await Promise.resolve();},clear(){mutations.length=0;}};
}

for(const platform of ['win32','darwin'])test('title-only metadata never writes another pane through the actual chrome icon observer · '+platform,async()=>{
 const f=chromeMetadataFixture(platform);await f.flush();const panes=f.document.querySelectorAll('.pane'),buttons=panes.map(pane=>pane.querySelector('button')),svgs=buttons.map(button=>button.querySelector('svg')),paths=svgs.map(svg=>svg.querySelector('path'));
 for(const svg of svgs){assert.equal(svg.dataset.mingcute,'reload');assert.equal(svg.classList.contains('mouse-reload-glyph'),true);}
 f.clear();panes[0].querySelector('.pane-title').textContent='Mouse632 Track 1 · local artist';await f.flush();
 assert.ok(f.mutations.some(record=>record.type==='childList'&&record.target===panes[0].querySelector('.pane-title')));
 assert.deepEqual(f.mutations.filter(record=>record.target.closest('.pane')!==panes[0]),[],'Unrelated panes receive zero mutations from title-triggered decoration');
 for(const [index,button]of buttons.entries()){assert.equal(button.querySelector('svg'),svgs[index]);assert.equal(svgs[index].querySelector('path'),paths[index]);}
 f.clear();f.context.MouseChromeIconsUI.apply();await f.flush();assert.deepEqual(f.mutations,[],'An identical decoration pass performs zero DOM writes');
 // The guard must still repair a missing class on the next observed update.
 svgs[2].classList.remove('mouse-reload-glyph');await f.flush();f.clear();panes[0].querySelector('.pane-title').textContent='Mouse632 Track 2';await f.flush();
 assert.equal(svgs[2].classList.contains('mouse-reload-glyph'),true);assert.equal(f.mutations.filter(record=>record.type==='attributes'&&record.attributeName==='class'&&record.target===svgs[2]).length,1);
 assert.ok(f.mutations.every(record=>[panes[0],panes[2]].includes(record.target.closest('.pane'))));
 // A replacement SVG and a newly inserted control retain the first-use path.
 const replacement=f.document.createElement('svg');buttons[1].replaceChildren(replacement);await f.flush();assert.equal(buttons[1].querySelector('svg'),replacement);assert.equal(replacement.dataset.mingcute,'reload');assert.equal(replacement.classList.contains('mouse-reload-glyph'),true);assert.ok(replacement.querySelector('path'));
 const added=f.document.createElement('button');added.setAttribute('data-pane-action','reload');panes[3].append(added);await f.flush();assert.equal(added.querySelector('svg').dataset.mingcute,'reload');assert.equal(added.querySelector('svg').classList.contains('mouse-reload-glyph'),true);
 const fullscreen=f.document.createElement('svg');fullscreen.setAttribute('data-fullscreen-icon','expand');panes[3].append(fullscreen);await f.flush();assert.equal(fullscreen.dataset.mingcute,'expand');fullscreen.setAttribute('data-fullscreen-icon','restore');await f.flush();assert.equal(fullscreen.dataset.mingcute,'restore');
 assert.deepEqual(fullscreen.querySelectorAll('path').map(node=>node.getAttribute('d')),[...f.icons.paths.restore.matchAll(/\bd="([^"]+)"/g)].map(match=>match[1]));
});

for(const platform of ['win32','darwin'])test('chrome icon decoration drains its own echo and preserves later external work · '+platform,async()=>{
 const f=chromeMetadataFixture(platform);await f.flush();const panes=f.document.querySelectorAll('.pane'),buttons=panes.map(pane=>pane.querySelector('button'));
 const added=f.document.createElement('button');added.setAttribute('data-pane-action','reload');let before=f.deliveries();panes[0].append(added);await f.flush();
 assert.equal(added.querySelector('svg').dataset.mingcute,'reload');assert.equal(added.querySelector('svg').classList.contains('mouse-reload-glyph'),true);
 assert.equal(f.deliveries()-before,1,'One external control insertion must not trigger another full scan for its own SVG insertion');
 assert.ok(f.mutations.some(record=>record.type==='childList'&&record.target===added),'Other observers still receive the real SVG mutation');
 // Queue an external microtask from inside the next real decoration pass.
 // It executes after takeRecords and must create another observer delivery.
 const fullscreen=f.document.createElement('svg');fullscreen.setAttribute('data-fullscreen-icon','expand');panes[1].append(fullscreen);await f.flush();
 const next=f.document.createElement('button');next.setAttribute('data-pane-action','reload');const replacement=f.document.createElement('svg'),proto=Object.getPrototypeOf(next),prepend=proto.prepend;let queued=false;
 proto.prepend=function(node){prepend.call(this,node);if(this===next&&!queued){queued=true;queueMicrotask(()=>{buttons[2].replaceChildren(replacement);fullscreen.setAttribute('data-fullscreen-icon','restore');});}};
 before=f.deliveries();try{panes[1].append(next);await f.flush();}finally{proto.prepend=prepend;}
 assert.equal(queued,true);assert.equal(f.deliveries()-before,2,'A later external microtask receives its own full pass');
 assert.equal(buttons[2].querySelector('svg'),replacement);assert.equal(replacement.dataset.mingcute,'reload');assert.equal(replacement.classList.contains('mouse-reload-glyph'),true);
 assert.equal(fullscreen.dataset.mingcute,'restore');assert.deepEqual(fullscreen.querySelectorAll('path').map(node=>node.getAttribute('d')),[...f.icons.paths.restore.matchAll(/\bd="([^"]+)"/g)].map(match=>match[1]));
 before=f.deliveries();queueMicrotask(()=>{replacement.classList.remove('mouse-reload-glyph');panes[3].querySelector('.pane-title').textContent='Later unrelated title';});await f.flush();
 assert.equal(f.deliveries()-before,1);assert.equal(replacement.classList.contains('mouse-reload-glyph'),true,'The existing metadata-triggered global repair remains active');
});

test('the installed media scenario saves bounded failure evidence before enforcing full DOM isolation',async()=>{
 const source=fs.readFileSync('mouse-632-media-smoke.cjs','utf8'),begin=source.indexOf('  async function scenario('),end=source.indexOf("  await scenario('native site next-button'",begin);assert.ok(begin>=0&&end>begin);
 const records=[1,2,3,4].map(index=>({id:'tab-'+index})),music=records[0],facts={scenarios:[]},saved=[];music.page={title:'Mouse632 Track 1 · local artist'};
 const mutations=Array.from({length:257},()=>({pane:'p1',type:'childList',attribute:null,tag:'SPAN'}));mutations.push({pane:'p4',type:'attributes',attribute:'class',tag:'svg'});
 let advanced=false;const context=vm.createContext({assert,facts,records,music,mutations,activeScenario:null,titleEvents:0,settle:async()=>{},mediaState:async()=>({track:advanced?1:0,paused:false,events:[{source:'site-button'}]}),save:async()=>saved.push(JSON.parse(JSON.stringify(facts)))});context.operations=vm.runInContext('[]',context);
 context.fixture={identity:async record=>({id:record.id,token:'same-'+record.id}),nativeState:record=>({id:record.id,visible:true}),assertIdentity:(before,after)=>assert.deepEqual(after,before),js:async script=>script==='__mouse632Media.records.slice()'?mutations:script.startsWith('Object.keys(')?'p1':null,until:async predicate=>assert.equal(await predicate(),true)};
 context.trigger=async()=>{advanced=true;context.titleEvents++;};
 await assert.rejects(vm.runInContext('(async()=>{'+source.slice(begin,end)+'\nawait scenario("owned failing scenario",trigger);})()',context),/Unrelated pane subtrees receive no media-title DOM mutations/);
 assert.equal(saved.length,1);const pending=saved[0].pendingScenario;assert.equal(pending.diagnosticOnly,true);assert.equal(pending.musicPane,'p1');assert.equal(pending.mutationCount,258);assert.equal(pending.mutationLimit,256);assert.equal(pending.mutations.length,256);assert.equal(pending.mutationsTruncated,true);assert.deepEqual(pending.identitiesAfter,pending.identitiesBefore);assert.deepEqual(pending.nativeAfter,pending.nativeBefore);assert.equal(pending.identitiesBefore.length,4);assert.deepEqual(facts.scenarios,[]);
 assert.equal(mutations.length,258,'The bounded diagnostic must not truncate the array examined by the original gate');
 mutations.splice(0,mutations.length,{pane:'p1',type:'childList',attribute:null,tag:'SPAN'});advanced=false;context.titleEvents=0;await vm.runInContext('(async()=>{'+source.slice(begin,end)+'\nawait scenario("owned successful scenario",trigger);})()',context);assert.equal(facts.scenarios.length,1);assert.equal(Object.hasOwn(facts,'pendingScenario'),false);assert.equal(saved.at(-1).scenarios[0].mutations.length,1);
});

// Real renderer observer and host gate with a small DOM mutation model. Native
// installed stress remains the OS frame/latency proof; this checks causality.
function fixture(options={}){
 const observers=[],mutations=[],calls=[],errors=[];let restores=0,layouts=0,metadataRenders=0;
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 function matches(node,selector){
  return selector.split(',').some(value=>{
   const parts=value.trim().split(/\s+/);let current=node;
   function simple(element,part){
    if(part==='dialog[open]:not([data-nonmodal])')return element.localName==='dialog'&&element.open&&element.dataset.nonmodal===undefined;
    const has=/:has\(([^)]+)\)/.exec(part);if(has&&!descendants(element).some(child=>matches(child,has[1])))return false;
    part=part.replace(/:has\([^)]+\)/g,'');if(part.includes(':enabled')&&(!['button','select','input'].includes(element.localName)||element.disabled))return false;part=part.replace(/:enabled/g,'');
    const tag=/^[a-z][\w-]*/i.exec(part);if(tag&&element.localName!==tag[0])return false;
    for(const match of part.matchAll(/([.#])([\w-]+)/g))if(match[1]==='#'?element.id!==match[2]:!element.classList.contains(match[2]))return false;
    for(const match of part.matchAll(/\[([\w-]+)(?:="([^"]*)")?\]/g))if(match[2]===undefined?element.getAttribute(match[1])===null:element.getAttribute(match[1])!==match[2])return false;
    return true;
   }
   if(!simple(current,parts.pop()))return false;
   while(parts.length){const part=parts.pop();current=current.parentNode;while(current&&!simple(current,part))current=current.parentNode;if(!current)return false;}
   return true;
  });
 }
 function notify(record){mutations.push(record);for(const observer of observers){
  if(!observer.options||!(observer.target===record.target||observer.options.subtree&&observer.target.contains(record.target)))continue;
  if(record.type==='attributes'&&!observer.options.attributeFilter.includes(record.attributeName))continue;
  observer.records.push(record);if(observer.queued)continue;observer.queued=true;
  queueMicrotask(()=>{observer.queued=false;const records=observer.records.splice(0);observer.callback(records);});
 }}
 class Element{
  constructor(tag){this.nodeType=1;this.localName=tag;this.children=[];this.parentNode=null;this.dataset={};this.style={};this.attributes=new Map();this.events=new Map();this.open=false;this.disabled=false;this.className='';this.value='';this._text='';}
  get classList(){return this._classList||{contains:name=>this.className.split(/\s+/).includes(name),toggle:(name,on)=>{const values=new Set(this.className.split(/\s+/).filter(Boolean));if(on??!values.has(name))values.add(name);else values.delete(name);this.className=[...values].join(' ');}};}
  set classList(value){this._classList=value;}
  get isConnected(){return this===document.body||!!this.parentNode?.isConnected;}
  get textContent(){return this._text;}
  set textContent(value){this._text=String(value);notify({type:'childList',target:this,addedNodes:[{nodeType:3}],removedNodes:[{nodeType:3}]});}
  append(...nodes){for(const node of nodes){node.remove();this.children.push(node);node.parentNode=this;notify({type:'childList',target:this,addedNodes:[node],removedNodes:[]});}}
  replaceChildren(...nodes){for(const child of [...this.children])child.remove();this._text='';this.append(...nodes);}
  remove(){if(!this.parentNode)return;const parent=this.parentNode;parent.children=parent.children.filter(node=>node!==this);this.parentNode=null;notify({type:'childList',target:parent,addedNodes:[],removedNodes:[this]});}
  contains(node){for(let current=node;current;current=current.parentNode)if(current===this)return true;return false;}
  querySelectorAll(selector){return descendants(this).filter(node=>matches(node,selector));}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  getAttribute(name){if(name==='id')return this.id||null;if(name==='class')return this.className||null;if(name==='lang')return this.lang||null;if(name==='open')return this.open?'':null;if(name.startsWith('data-'))return this.dataset[name.slice(5).replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase())]??this.attributes.get(name)??null;return this.attributes.get(name)??null;}
  setAttribute(name,value){this.attributes.set(name,String(value));if(name==='open')this.open=true;notify({type:'attributes',target:this,attributeName:name});}
  removeAttribute(name){if(!this.attributes.has(name))return;this.attributes.delete(name);if(name==='open')this.open=false;notify({type:'attributes',target:this,attributeName:name});}
  addEventListener(name,fn){if(!this.events.has(name))this.events.set(name,[]);this.events.get(name).push(fn);}
  emit(name,details={}){const event={target:this,...details};for(const fn of this.events.get(name)||[])fn(event);return event;}
  dispatchEvent(event){this.emit(event.type,event);}
  focus(){document.activeElement=this;}
  getBoundingClientRect(){return{x:10,y:100,left:10,top:100,width:300,height:32,right:310,bottom:132};}
  showModal(){assert.ok(this.isConnected);this.setAttribute('open','');}
  close(){this.removeAttribute('open');this.emit('close');}
 }
 const document={body:new Element('body'),documentElement:Object.assign(new Element('html'),{lang:'ru'}),createElement:tag=>new Element(tag),querySelector:selector=>document.body.querySelector(selector),querySelectorAll:selector=>document.body.querySelectorAll(selector),addEventListener(){}};
 class MutationObserver{constructor(callback){this.callback=callback;this.records=[];observers.push(this);}observe(target,options){Object.assign(this,{target,options});}}
 const view={visible:true,getVisible(){return this.visible;},setVisible(value){this.visible=value;}};
 const page={id:'a',view,visible:true},win={contentView:{children:[view],addChildView(node){if(!this.children.includes(node))this.children.push(node);},removeChildView(node){this.children=this.children.filter(child=>child!==node);}},webContents:{focus(){}}};
 const panels=[{id:'a',x:0,y:50,width:400,height:300}],browser={tabs:new Map([['a',page]]),providers:new Map(),make(){},layout(next){layouts++;page.visible=next.some(panel=>panel.id==='a');view.setVisible(page.visible);}};
 const gate=new OverlayGate(browser,win);browser.layout(panels);
 const N={platform:options.platform||'darwin',overlay:async state=>{calls.push({...state});return gate.set(state);}},context={document,MutationObserver,HTMLSelectElement:class{},innerWidth:1200,innerHeight:800,Event:class{constructor(type,options={}){Object.assign(this,{type,...options});}}};vm.createContext(context);vm.runInContext(fs.readFileSync('mouse/overlays.js','utf8'),context);
 const overlays=context.createMouseOverlays({N,restore(){restores++;browser.layout(panels);},error:error=>errors.push(error),prepare:options.prepare,preservePages:options.preservePages});
 const labels={tab:document.createElement('span'),pane:document.createElement('span'),progress:document.createElement('span')};document.body.append(...Object.values(labels));
 const model={ready:true,desktopId:'desk-3',switching:false,state:{tabs:[{id:'a',title:'First',loading:false,internal:false}]},slots:{p1:'a'},aiId:'',aiPreviewId:''};
 const previewNodes=new Map(['#ai-preview-pane','#ai-panel','#ai-preview-title','[data-action=ai-preview-back]','[data-action=ai-preview-forward]'].map(selector=>[selector,document.createElement('span')])),previewClasses=new Set();previewNodes.get('#ai-panel').classList={toggle(name,on){if(previewClasses.has(name)===on)return;on?previewClasses.add(name):previewClasses.delete(name);previewNodes.get('#ai-panel').setAttribute('class',[...previewClasses].join(' '));}};document.body.append(...previewNodes.values());
 Object.assign(context,{addressTools:null,m:model,$:selector=>previewNodes.get(selector),pendingState:null,aiPreviewUI:null,tab:id=>model.state.tabs.find(tab=>tab.id===id),prefs:()=>({slots:model.slots}),reconcile(){},renderTabs(){metadataRenders++;labels.tab.textContent=model.state.tabs[0].title;},syncPaneLabels(){labels.pane.textContent=model.state.tabs[0].title;},syncAIIcon(){},applySide(){browser.layout(panels);},desktopUI:{render(){}},progressUI:{render(){labels.progress.textContent=model.state.tabs[0].loading?'Loading':'Idle';}},save(){}});
 let revision=1;model.state={...model.state,desktopId:'desk-3',snapshot:{epoch:'unit-overlay',revision}};
 const source=fs.readFileSync('mouse/browser.js','utf8'),begin=source.indexOf('function receiveState('),end=source.indexOf('N.onState(receiveState)',begin),preview=source.indexOf('function syncAIPreview('),previewEnd=source.indexOf('function applySide(',preview),receiver=source.slice(source.indexOf('function createStateReceiver('),source.indexOf('\n const settingsOverlay'));assert.ok(begin>=0&&end>begin&&preview>=0&&previewEnd>preview);vm.runInContext(receiver+'\nstateReceiver.init(m.state,m.desktopId);\n'+source.slice(preview,previewEnd)+'\n'+source.slice(begin,end),context);context.syncAIPreview();
 async function flush(){for(let i=0;i<12;i++)await Promise.resolve();assert.deepEqual(errors,[]);}
 function reset(){calls.length=0;mutations.length=0;restores=layouts=metadataRenders=0;}
 return{context,document,view,page,win,gate,overlays,model,labels,calls,mutations,receive:state=>context.receiveState({...state,snapshot:{epoch:'unit-overlay',revision:++revision}}),js:script=>vm.runInContext(script,context),flush,reset,counts:()=>({restores,layouts,metadataRenders}),async ready(){await flush();reset();}};
}

test('the retained Settings language loop selects the real production RU and EN rows and preserves the native barrier',async()=>{
 const f=fixture();await f.ready();const select=f.document.createElement('select');select.id='settings-language';select.value='ru';f.document.body.append(select);await f.flush();
 const changes=[],clicks=[];let modalChecks=0;select.addEventListener('change',()=>{changes.push(select.value);f.document.documentElement.lang=select.value;});
 const source=fs.readFileSync('mouse-start-smoke.cjs','utf8'),begin=source.indexOf(" for(const [select,value] of [['#settings-language','en']"),end=source.indexOf(' const nativeInput=',begin);assert.ok(begin>=0&&end>begin);
 // Execute the retained fixture's own loop against the actual overlays.js DOM.
 // This models input dispatch only; native OS hit/pixel proof remains installed CI.
 const run=new Function('click','until','js','noGuestAboveModal','overlayGate','assert','return(async()=>{'+source.slice(begin,end)+'})();');
 const click=async selector=>{
  const target=f.document.querySelector(selector);assert.ok(target,'Actual fixture click target exists: '+selector);clicks.push(selector);
  if(target===select){
   await f.overlays.choose(select);await f.flush();const dialog=f.document.querySelector('#choice-dialog'),rows=dialog.querySelectorAll('.language-chooser-row');
   assert.equal(dialog.open,true);assert.equal(dialog.dataset.select,'settings-language');
   assert.deepEqual(rows.filter(row=>row.localName==='button').map(row=>row.querySelector('bdi').lang),['ru','en']);
   assert.ok(rows.length>=70);for(const row of rows)if(!['ru','en'].includes(row.querySelector('bdi').lang))assert.equal(row.localName,'div','Untranslated languages remain noninteractive');
   assert.equal(dialog.querySelector('button[data-value="en"]'),null,'The old generic selector is absent from real language rows');
   assert.equal(dialog.querySelector('button[data-value="ru"]'),null);
  }else{assert.equal(target.localName,'button');assert.equal(target.disabled,false);assert.equal(typeof target.onclick,'function');target.onclick();await f.flush();}
 };
 const wait=async predicate=>{await f.flush();assert.ok(await predicate());};
 await run(click,wait,async script=>f.js(script),()=>{modalChecks++;assert.equal(f.gate.blocked,true);assert.equal(f.view.visible,false);assert.equal(f.win.contentView.children.includes(f.view),false);},f.gate,assert);
 assert.equal(modalChecks,2);assert.deepEqual(changes,['en','ru']);assert.equal(select.value,'ru');assert.equal(f.document.documentElement.lang,'ru');assert.equal(f.gate.blocked,false);assert.equal(f.view.visible,true);assert.equal(f.win.contentView.children.includes(f.view),true);
 assert.equal(clicks.length,4);assert.deepEqual(f.calls.map(call=>call.blocked),[true,false,true,false]);
});

test('the actual generic chooser still creates and selects data-value rows for AI preview pane targets',async()=>{
 const f=fixture();await f.ready();const select=f.document.createElement('select');select.id='ai-preview-target';select.value='p1';
 select.options=[{value:'p1',textContent:'First pane',selected:true},{value:'p2',textContent:'Second pane'},{value:'locked',textContent:'Unavailable pane',disabled:true},{value:'hidden',textContent:'Hidden pane',hidden:true}].map(option=>({selected:false,disabled:false,hidden:false,...option}));
 f.document.body.append(select);await f.flush();const changes=[];select.addEventListener('change',()=>changes.push(select.value));await f.overlays.choose(select);await f.flush();
 const chooser=f.document.querySelector('#choice-dialog'),row=f.document.querySelector('#choice-dialog button[data-value="p2"]');
 assert.equal(chooser.dataset.select,'ai-preview-target');assert.equal(chooser.classList.contains('language-chooser'),false);assert.equal(f.gate.blocked,true);assert.equal(f.view.visible,false);
 assert.ok(row,'The unchanged generic selector resolves a row created by production overlays.js');assert.equal(row.getAttribute('data-value'),'p2');assert.equal(row.getAttribute('role'),'option');assert.equal(row.getAttribute('aria-selected'),'false');assert.equal(row.disabled,false);
 assert.equal(chooser.querySelector('button[data-value="locked"]').disabled,true);assert.equal(chooser.querySelector('button[data-value="hidden"]'),null);
 row.onclick();await f.flush();assert.equal(select.value,'p2');assert.deepEqual(changes,['p2']);assert.equal(chooser.open,false);assert.equal(f.gate.blocked,false);assert.equal(f.view.visible,true);assert.equal(f.win.contentView.children.includes(f.view),true);assert.deepEqual(f.calls.map(call=>call.blocked),[true,false]);
});

test('background and active label metadata never turn childList notifications into native layout',async()=>{
 const f=fixture();await f.ready();
 for(let i=0;i<50;i++)f.receive({desktopId:'desk-3',tabs:f.model.state.tabs.map(tab=>({...tab})),desktops:{unread:i}});
 await f.flush();assert.deepEqual(f.counts(),{restores:0,layouts:0,metadataRenders:0});assert.equal(f.calls.length,0);
 for(let i=0;i<50;i++){f.receive({desktopId:'desk-3',tabs:[{...f.model.state.tabs[0],title:'Title '+i,loading:i%2===0}]});await f.flush();}
 assert.equal(f.labels.tab.textContent,'Title 49');assert.equal(f.labels.pane.textContent,'Title 49');assert.equal(f.labels.progress.textContent,'Idle');assert.ok(f.mutations.some(record=>record.type==='childList'));
 assert.deepEqual(f.counts(),{restores:0,layouts:0,metadataRenders:50});assert.equal(f.calls.length,0);assert.equal(f.view.visible,true);assert.equal(f.win.contentView.children.includes(f.view),true);
});

test('direct modal open and close still detach and restore native pages exactly across the barrier',async()=>{
 const f=fixture();await f.ready();const dialog=f.document.createElement('dialog');f.document.body.append(dialog);await f.flush();assert.equal(f.calls.length,0);
 dialog.showModal();await f.flush();assert.equal(f.gate.blocked,true);assert.equal(f.view.visible,false);assert.equal(f.win.contentView.children.includes(f.view),false);
 const before=f.counts().layouts;const label=f.document.createElement('span');dialog.append(label);label.textContent='New modal content';await f.flush();assert.equal(f.counts().layouts,before,'Changing content does not change modal ownership');
 dialog.close();await f.flush();assert.equal(f.gate.blocked,false);assert.equal(f.view.visible,true);assert.equal(f.win.contentView.children.includes(f.view),true);assert.deepEqual(f.calls.map(call=>call.blocked),[true,false]);assert.equal(f.counts().restores,1);
});

test('nested dialog insertion/removal and removal of an owned open attribute release native views',async()=>{
 for(const removal of ['subtree','open']){
  const f=fixture();await f.ready();const parent=f.document.createElement('section'),dialog=f.document.createElement('dialog');parent.append(dialog);f.document.body.append(parent);await f.flush();await f.overlays.show(dialog);await f.flush();assert.equal(f.view.visible,false);assert.equal(f.overlays.active(),true);
  if(removal==='subtree')parent.remove();else dialog.removeAttribute('open');await f.flush();assert.equal(f.overlays.active(),false,removal);assert.equal(f.gate.blocked,false,removal);assert.equal(f.view.visible,true,removal);assert.equal(f.counts().restores,1,removal);
 }
});

test('moving an open dialog subtree or closing one of two modals never exposes native pages',async()=>{
 const f=fixture();await f.ready();const first=f.document.createElement('dialog'),second=f.document.createElement('dialog'),parent=f.document.createElement('section');f.document.body.append(first,second,parent);await f.flush();await f.overlays.show(first);await f.overlays.show(second);await f.flush();f.reset();
 parent.append(first);await f.flush();assert.equal(f.view.visible,false);assert.equal(f.counts().restores,0);first.close();await f.flush();assert.equal(f.view.visible,false);assert.equal(f.counts().restores,0);assert.equal(f.calls.length,0);
 second.close();await f.flush();assert.equal(f.view.visible,true);assert.equal(f.gate.blocked,false);assert.equal(f.counts().restores,1);assert.deepEqual(f.calls.map(call=>call.blocked),[false]);
});

test('inserting and immediately showing a dialog retains its pre-open native barrier',async()=>{
 const f=fixture();await f.ready();const dialog=f.document.createElement('dialog');f.document.body.append(dialog);const opening=f.overlays.show(dialog);await opening;await f.flush();
 assert.equal(dialog.open,true);assert.equal(f.gate.blocked,true);assert.equal(f.view.visible,false);assert.deepEqual(f.calls.map(call=>call.blocked),[true],'Insertion before the showModal acknowledgement must not clear a pending owned hold');
 dialog.close();await f.flush();assert.equal(f.view.visible,true);
});

test('one Escape dismisses a searched chooser and releases its native hold without reaching the workspace',async()=>{
 const f=fixture();await f.ready();const chooser=f.document.querySelectorAll('dialog').find(d=>d.id==='choice-dialog'),search=f.document.createElement('input');
 search.type='search';search.value='японский';chooser.append(search);await f.overlays.show(chooser);await f.flush();const originalPage=f.page;assert.equal(f.view.visible,false);f.reset();
 const key=extra=>chooser.emit('keydown',{target:search,key:'Escape',defaultPrevented:false,isComposing:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.propagationStopped=true;},...extra});
 for(const extra of [{isComposing:true},{defaultPrevented:true}]){const event=key(extra);await f.flush();assert.equal(chooser.open,true);assert.equal(f.view.visible,false);assert.equal(event.propagationStopped,undefined);}
 const event=key();await f.flush();assert.equal(chooser.open,false);assert.equal(event.defaultPrevented,true,'Cancel the search field clear-only default');assert.equal(event.propagationStopped,true,'Do not close underlying settings or exit fullscreen');
 assert.equal(search.value,'японский');assert.equal(f.overlays.active(),false);assert.equal(f.view.visible,true);assert.equal(f.page,originalPage);assert.deepEqual(f.calls.map(call=>call.blocked),[false]);assert.equal(f.counts().restores,1);
});

const deferred=()=>{let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};};
for(const platform of ['darwin','win32']) test('Desktop avatar waits for the raised live shell before modal input and keeps native pages through content changes'+' · '+platform,async()=>{
 const surface=deferred(),f=fixture({platform,preservePages:()=>surface.promise});await f.ready();
 const dialog=f.document.createElement('dialog');dialog.id='mouse-avatar-picker';f.document.body.append(dialog);await f.flush();
 const roots=f.win.contentView.children.slice(),page=f.page,showing=f.overlays.show(dialog);await f.flush();
 assert.equal(dialog.open,false,'No modal is displayed before native shell elevation is acknowledged');
 assert.equal(f.overlays.active(),true,'Pending and shown avatars retain the general modal input guard');assert.equal(f.overlays.blocksPages(),false);
 assert.equal(dialog.getAttribute('data-native-page-overlay'),'true');assert.equal(f.view.visible,true);assert.deepEqual(f.win.contentView.children,roots);assert.equal(f.calls.length,0);
 surface.resolve();assert.equal(await showing,true);await f.flush();assert.equal(dialog.open,true);f.reset();
 const grid=f.document.createElement('section');dialog.append(grid);
 for(let i=0;i<30;i++){const card=f.document.createElement('button');grid.replaceChildren(card);card.textContent='Avatar '+i;card.setAttribute('aria-selected',String(i%2===0));await f.flush();}
 assert.deepEqual(f.counts(),{restores:0,layouts:0,metadataRenders:0});assert.equal(f.calls.length,0);assert.equal(f.overlays.active(),true);assert.equal(f.overlays.blocksPages(),false);
 assert.equal(f.page,page);assert.equal(f.view.visible,true);assert.deepEqual(f.win.contentView.children,roots);
 dialog.close();await f.flush();assert.equal(f.overlays.active(),false);assert.equal(dialog.getAttribute('data-native-page-overlay'),null);assert.equal(f.counts().restores,1);assert.equal(f.calls.length,0);assert.equal(f.view.visible,true);
});

for(const platform of ['darwin','win32']) test('avatar live composition requires a supported desktop and cannot release another ordinary modal barrier'+' · '+platform,async()=>{
 for(const options of [{platform:'linux'},{platform:'darwin',id:'ordinary-dialog'},{platform:'win32',id:'ordinary-dialog'}]){
  let surfaces=0;const f=fixture({...options,preservePages:async()=>{surfaces++;}});await f.ready();const dialog=f.document.createElement('dialog');dialog.id=options.id||'mouse-avatar-picker';f.document.body.append(dialog);
  await f.overlays.show(dialog);await f.flush();assert.equal(surfaces,0);assert.equal(dialog.getAttribute('data-native-page-overlay'),null);assert.equal(f.overlays.blocksPages(),true);assert.equal(f.view.visible,false);
  dialog.close();await f.flush();assert.equal(f.view.visible,true);
 }
 const f=fixture({platform,preservePages:async()=>{}});await f.ready();const avatar=f.document.createElement('dialog'),other=f.document.createElement('dialog');avatar.id='mouse-avatar-picker';f.document.body.append(avatar,other);
 await f.overlays.show(avatar);await f.overlays.show(other);await f.flush();assert.equal(f.view.visible,false);assert.equal(f.overlays.blocksPages(),true);f.reset();
 other.close();await f.flush();assert.equal(avatar.open,true);assert.equal(f.overlays.active(),true);assert.equal(f.overlays.blocksPages(),false);assert.equal(f.view.visible,true);assert.equal(f.counts().restores,1,'The remaining live avatar needs its page holes restored after the other modal');
 avatar.close();await f.flush();assert.equal(f.overlays.active(),false);
});

for(const platform of ['darwin','win32']) test('cancelled, detached or failed avatar preparation cannot display a stale modal or leave a live-shell marker'+' · '+platform,async()=>{
 for(const mode of ['cancel','remove','failure']){
  const surface=deferred(),f=fixture({platform,preservePages:()=>surface.promise});await f.ready();const dialog=f.document.createElement('dialog');dialog.id='mouse-avatar-picker';f.document.body.append(dialog);let current=true;
  const showing=f.overlays.show(dialog,{isCurrent:()=>current});await f.flush();const roots=f.win.contentView.children.slice();
  if(mode==='cancel')current=false;if(mode==='remove'){dialog.remove();await f.flush();}
  if(mode==='failure'){const error=Error('Owned compositor unavailable');surface.reject(error);await assert.rejects(showing,value=>value===error);}else{surface.resolve();assert.equal(await showing,false);}
  await f.flush();assert.equal(dialog.open,false);assert.equal(dialog.getAttribute('data-native-page-overlay'),null);assert.equal(f.overlays.active(),false);assert.equal(f.overlays.blocksPages(),false);
  assert.equal(f.view.visible,true);assert.deepEqual(f.win.contentView.children,roots);assert.ok(f.calls.every(call=>call.blocked===false));assert.equal(f.counts().restores,1);
 }
});

for(const platform of ['darwin','win32']) test('a superseded avatar preparation cannot release the newer modal owner'+' · '+platform,async()=>{
 const first=deferred(),second=deferred();let calls=0;const f=fixture({platform,preservePages:()=>++calls===1?first.promise:second.promise});await f.ready();
 const dialog=f.document.createElement('dialog');dialog.id='mouse-avatar-picker';f.document.body.append(dialog);const old=f.overlays.show(dialog);await f.flush();const next=f.overlays.show(dialog);await f.flush();
 first.resolve();assert.equal(await old,false);await f.flush();assert.equal(dialog.open,false);assert.equal(f.overlays.active(),true);assert.equal(dialog.getAttribute('data-native-page-overlay'),'true');assert.equal(f.counts().restores,0);
 second.resolve();assert.equal(await next,true);await f.flush();assert.equal(dialog.open,true);assert.equal(f.view.visible,true);assert.equal(f.calls.length,0);
 dialog.close();await f.flush();assert.equal(f.overlays.active(),false);assert.equal(f.counts().restores,1);
});

test('Mac and Windows Nora wait for the existing transparent compositor ACK while the real native modal gate retains live pages',async()=>{
 for(const platform of ['darwin','win32']){
  const surface=deferred(),f=fixture({platform,preservePages:()=>surface.promise});await f.ready();const dialog=f.document.createElement('dialog');dialog.id='desktop-tray';f.document.body.append(dialog);const roots=f.win.contentView.children.slice(),page=f.page;
  const opening=f.overlays.show(dialog);await f.flush();assert.equal(dialog.open,false,'no initial blank modal can cover the native pages');assert.equal(dialog.getAttribute('data-native-page-overlay'),'true');assert.equal(f.overlays.blocksPages(),false);assert.equal(f.view.visible,true);assert.deepEqual(f.win.contentView.children,roots);
  surface.resolve();assert.equal(await opening,true);await f.flush();assert.equal(dialog.open,true);assert.equal(f.overlays.active(),true);assert.equal(f.overlays.blocksPages(),false);assert.equal(f.view.visible,true);assert.equal(f.page,page);assert.ok(f.calls.every(call=>call.blocked===false));
  dialog.close();await f.flush();assert.equal(dialog.getAttribute('data-native-page-overlay'),null);assert.equal(f.view.visible,true);assert.deepEqual(f.win.contentView.children,roots);assert.equal(f.overlays.active(),false);
 }
});


// Execute the production Nora opening and production overlay service together.
// A showLive spy cannot expose awaits before the real preservePages request.
async function noraOpeningOrderFixture(platform,{throwRender=false}={}){
 const prepare=deferred(),native=deferred(),motion=deferred(),calls=[],errors=[];
 const f=fixture({platform,prepare:()=>{calls.push('prepare');return prepare.promise;},preservePages:()=>{calls.push('native-request');return native.promise.then(value=>{calls.push('native-ack');return value;});}});await f.ready();
 const tray=f.document.createElement('dialog'),content=f.document.createElement('section'),button=f.document.createElement('button');tray.id='desktop-tray';tray.hidden=true;content.inert=true;tray.append(content);f.document.body.append(tray,button);await f.flush();f.reset();
 const original={page:f.page,view:f.view,roots:f.win.contentView.children.slice()};
 const ctx={opening:false,closeReady:true,epoch:0,livePresentation:true,beforeOpen:null,gesture:{ready:Promise.resolve()},tray,content,button,m:{state:{desktops:{name:'before'}}},state:{items:[]},previewState:null,peekId:'',creatingRoomWindow:false,
  showLive:(dialog,options)=>f.overlays.show(dialog,options),
  motion:{prepareLive(){calls.push('prepare-cards');assert.equal(tray.open,false);assert.equal(content.inert,true);let held=true;return(commit=false)=>{if(held){held=false;calls.push(commit?'commit-cards':'cancel-cards');}};},open(){calls.push('motion');assert.equal(tray.open,true);return motion.promise;}},
  render(next,options){assert.equal(options.nativeLayout,false);calls.push('render '+next.name);if(throwRender)throw Error('Card render failed');content.textContent=next.name;},
  refreshPreviews:()=>calls.push('previews'),backdrop:{show(){assert.fail('Live Nora must not capture pages');}},
  close:async()=>{calls.push('close');f.context.epoch++;f.context.opening=false;tray.hidden=true;content.inert=true;if(tray.open)tray.close();},
  status:message=>errors.push(message)};
 Object.assign(f.context,ctx);
 const source=fs.readFileSync('mouse/desktops.js','utf8'),start=source.indexOf(' async function open(){'),end=source.indexOf('\n function clearPreviewDOM',start);assert.ok(start>=0&&end>start);
 f.js(source.slice(start,end)+'\nglobalThis.openNoraForOrderTest=open;');
 return{...f,tray,content,button,calls,errors,original,prepare,native,motion,open:()=>f.context.openNoraForOrderTest()};
}
function assertOpeningPages(f){
 assert.equal(f.page,f.original.page);assert.equal(f.view,f.original.view);assert.equal(f.page.visible,true);assert.equal(f.view.visible,true);assert.deepEqual(f.win.contentView.children,f.original.roots);assert.equal(f.gate.blocked,false);
}
test('Nora card preparation starts after the actual native request and retains the full ACK and fresh render',async()=>{
 for(const platform of ['darwin','win32']){
  const f=await noraOpeningOrderFixture(platform),opening=f.open();await f.flush();
  assert.deepEqual(f.calls,['prepare'],'The awaited overlay preparation must precede both native layout and card work');
  assert.equal(f.tray.open,false);assert.equal(f.content.inert,true);assertOpeningPages(f);
  f.prepare.resolve();await f.flush();
  assert.deepEqual(f.calls,['prepare','native-request','prepare-cards','render before']);
  assert.equal(f.overlays.active(),true);assert.equal(f.overlays.blocksPages(),false);assert.equal(f.tray.getAttribute('data-native-page-overlay'),'true');
  assert.equal(f.tray.open,false,'Starting native layout is not its acknowledgement');assert.equal(f.calls.includes('motion'),false);assertOpeningPages(f);
  f.context.m.state.desktops={name:'latest during ACK'};f.native.resolve();await f.flush();
  assert.deepEqual(f.calls,['prepare','native-request','prepare-cards','render before','native-ack','commit-cards','render latest during ACK','motion']);
  assert.equal(f.content.textContent,'latest during ACK');assert.equal(f.tray.open,true);assert.equal(f.button.getAttribute('aria-expanded'),'true');assert.equal(f.calls.includes('previews'),false);assertOpeningPages(f);
  f.motion.resolve(true);await opening;await f.flush();assert.equal(f.calls.at(-1),'previews');assert.equal(f.context.opening,false);
  f.tray.close();await f.flush();assert.equal(f.overlays.active(),false);assert.equal(f.tray.getAttribute('data-native-page-overlay'),null);assertOpeningPages(f);
 }
});
test('Nora preparation cancellation, native rejection and card throws release the existing owner without late modal motion',async()=>{
 for(const platform of ['darwin','win32'])for(const outcome of ['cancel-before-native','cancel','detach','reject','render-throw','render-throw-late-reject']){
  const f=await noraOpeningOrderFixture(platform,{throwRender:outcome.startsWith('render-throw')}),opening=f.open();await f.flush();
  assert.deepEqual(f.calls,['prepare']);
  if(outcome==='cancel-before-native'){f.context.epoch++;f.context.opening=false;f.tray.hidden=true;}
  f.prepare.resolve();await f.flush();
  if(outcome==='cancel-before-native'){
   await opening;assert.deepEqual(f.calls,['prepare']);assert.equal(f.overlays.active(),false);assertOpeningPages(f);continue;
  }
  assert.equal(f.calls.includes('native-request'),true);assert.equal(f.calls.includes('prepare-cards'),true);assert.equal(f.tray.open,false);
  if(outcome==='cancel'){f.context.epoch++;f.context.opening=false;f.tray.hidden=true;}
  if(outcome==='detach'){f.tray.remove();await f.flush();}
  if(outcome==='reject')f.native.reject(Error('Native compositor failed'));else if(!outcome.startsWith('render-throw'))f.native.resolve();
  await opening;await f.flush();
  assert.equal(f.calls.includes('motion'),false);assert.equal(f.calls.includes('commit-cards'),false);assert.equal(f.calls.includes('previews'),false);assert.equal(f.calls.filter(value=>value==='cancel-cards').length,1);
  assert.equal(f.tray.open,false);assert.equal(f.tray.getAttribute('data-native-page-overlay'),null);assert.equal(f.overlays.active(),false);assert.equal(f.overlays.blocksPages(),false);assertOpeningPages(f);
  assert.deepEqual(f.errors,outcome==='reject'?['Native compositor failed']:outcome.startsWith('render-throw')?['Card render failed']:[]);
  // The card throw can reject show() while its original native request is still
  // pending. Its eventual acknowledgement cannot recreate a released owner.
  if(outcome.startsWith('render-throw')){if(outcome==='render-throw-late-reject')f.native.reject(Error('Late native rejection'));else f.native.resolve();await f.flush();assert.equal(f.tray.open,false);assert.equal(f.overlays.active(),false);assert.equal(f.calls.includes('motion'),false);assertOpeningPages(f);}
 }
});
test('ordinary overlays ignore Nora preparation and unrelated live avatars keep their existing ACK path',async()=>{
 for(const platform of ['darwin','win32','linux']){
  let native=0,prepared=0;const f=fixture({platform,preservePages:async()=>{native++;}});await f.ready();const dialog=f.document.createElement('dialog');dialog.id='ordinary-dialog';f.document.body.append(dialog);
  await f.overlays.show(dialog,{prepareContent:()=>prepared++});await f.flush();assert.equal(prepared,0);assert.equal(native,0);assert.equal(dialog.open,true);assert.equal(f.gate.blocked,true);assert.equal(f.view.visible,false);
  dialog.close();await f.flush();assert.equal(f.view.visible,true);
 }
 const native=deferred();let requests=0;const f=fixture({platform:'darwin',preservePages:()=>{requests++;return native.promise;}});await f.ready();const avatar=f.document.createElement('dialog');avatar.id='mouse-avatar-picker';f.document.body.append(avatar);
 const opening=f.overlays.show(avatar);await f.flush();assert.equal(requests,1);assert.equal(avatar.open,false);assert.equal(f.view.visible,true);
 native.resolve();assert.equal(await opening,true);await f.flush();assert.equal(avatar.open,true);assert.equal(f.view.visible,true);avatar.close();await f.flush();assert.equal(f.overlays.active(),false);
});
