'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{assignTasks,formatTaskTime,summarizeDownloads}=require('./mouse/progress-pill.js');
const {DownloadActivity}=require('./mouse-download-activity.cjs'),{task:downloadTask}=require('./mouse/activity-feedback.js');
const task=(id,extra={})=>({id,taskId:id,desk:'desk-1',source:'page',tabId:'a',kind:'reported',phase:'running',createdAt:1,...extra});
const panes=[{key:'left',kind:'page',tabId:'a'},{key:'right',kind:'page',tabId:'b'},{key:'ai',kind:'page',tabId:'chat'}];
const mapping=(tasks,panels=panes,extra={})=>assignTasks(tasks,{desk:'desk-1',privateMode:false,panels,...extra});
test('progress follows its tab through swaps, split panes and an AI sidebar',()=>{
 const tasks=[task('a'),task('b',{tabId:'b'}),task('chat',{tabId:'chat'}),task('hidden',{tabId:'hidden'}),task('foreign',{tabId:'a',desk:'desk-2'})];
 let result=mapping(tasks);assert.deepEqual([...result].map(([key,values])=>[key,values.map(t=>t.id)]),[['left',['a']],['right',['b']],['ai',['chat']]]);
 result=mapping(tasks,[{key:'top',kind:'page',tabId:'b'},{key:'bottom',kind:'page',tabId:'a'}]);assert.deepEqual(result.get('top').map(t=>t.id),['b']);assert.deepEqual(result.get('bottom').map(t=>t.id),['a']);assert.equal([...result.values()].flat().length,2);
 result=mapping(tasks,[{key:'fullscreen',kind:'page',tabId:'chat'}]);assert.deepEqual(result.get('fullscreen').map(t=>t.id),['chat']);
});
test('unbound tasks cannot occupy a page; private mode exposes no reported tasks',()=>{
 const tasks=[task('shell',{source:'shell',tabId:'b'}),task('unbound',{source:'shell',tabId:undefined})];
 const result=mapping(tasks);assert.deepEqual(result.get('right').map(t=>t.id),['shell']);assert.equal([...result.values()].flat().length,1);
 assert.equal([...mapping(tasks,panes,{privateMode:true}).values()].flat().length,0);
});
test('download tasks require the exact current privacy mode and retain their native tab and desk owner',()=>{
 const download=(id,extra={})=>task(id,{source:'download',kind:'download',privateMode:false,percent:31,...extra}),normal=download('normal'),privateTask=download('private',{privateMode:true}),unmarked=download('unmarked',{privateMode:undefined}),foreign=download('foreign',{desk:'desk-2'}),hidden=download('hidden',{tabId:'hidden'}),reported=task('reported');
 const tasks=[reported,normal,privateTask,unmarked,foreign,hidden];assert.deepEqual(mapping(tasks).get('left').map(task=>task.id),['normal','reported']);assert.deepEqual([...mapping(tasks,panes,{privateMode:true}).values()].flat().map(task=>task.id),['private']);
});
test('explicit tasks take priority over declared DOM tasks; obsolete navigation/completion metadata paints no pill',()=>{
 const tasks=[task('navigation',{kind:'navigation',percent:null,createdAt:0}),task('observed',{kind:'observed',percent:60,createdAt:1}),task('explicit',{percent:32,createdAt:2}),task('second',{percent:47,createdAt:3}),task('complete',{percent:100,phase:'completed',createdAt:0})],before=JSON.stringify(tasks);
 assert.deepEqual(mapping(tasks).get('left').map(t=>t.id),['explicit','second','observed']);assert.equal(JSON.stringify(tasks),before);
});

// Execute the shipped progress renderer, overlay MutationObserver callback and
// layout scheduler together. The DOM fixture models textContent's replace-all
// behavior even for equal text, plus the observer's actual subtree/filter rules.
// Installed Electron remains the native geometry/frame/count acceptance gate.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=name=>fs.readFileSync(path.join(__dirname,'mouse',name),'utf8');
const nativeLayoutSource=()=>{const script=source('browser.js'),start=script.indexOf(' async function layoutNow(){'),end=script.indexOf('\n\n function restorePane()',start);assert.ok(start>=0&&end>start,'Production native layout function exists');return script.slice(start,end);};
const microtasks=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};
function fixture(options={}){
 const observers=[],records=[],frames=new Map(),timers=new Map(),calls=[],progressCalls=[],errors=[];let sequence=0,restoreCount=0,clock=100000;
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 function matches(node,selector){
  if(node.nodeType!==1)return false;
  for(const match of selector.matchAll(/:not\(([^)]+)\)/g))if(matches(node,match[1]))return false;
  selector=selector.replace(/:not\([^)]+\)/g,'');
  const tag=/^[a-z][\w-]*/i.exec(selector);if(tag&&node.localName!==tag[0].toLowerCase())return false;
  for(const match of selector.matchAll(/([.#])([\w-]+)/g))if(match[1]==='#'?node.id!==match[2]:!node.className.split(/\s+/).includes(match[2]))return false;
  for(const match of selector.matchAll(/\[([\w-]+)(?:=["']?([^\]"']+)["']?)?\]/g))if(match[2]===undefined?node.getAttribute(match[1])===null:node.getAttribute(match[1])!==match[2])return false;
  return true;
 }
 function notify(record){for(const observer of observers){
  const options=observer.options;if(!options||!(observer.target===record.target||options.subtree&&observer.target.contains(record.target)))continue;
  if(record.type==='childList'?!options.childList:!options.attributes||options.attributeFilter&&!options.attributeFilter.includes(record.attributeName))continue;
  observer.pending.push(record);if(observer.queued)continue;observer.queued=true;
  queueMicrotask(()=>{observer.queued=false;const pending=observer.pending.splice(0);records.push(...pending);observer.callback(pending,observer);});
 }}
 class Element{
  constructor(tag){this.nodeType=1;this.localName=tag;this.childNodes=[];this.parentNode=null;this.attributes={};this.dataset={};this.id='';this.className='';this.hidden=false;this.open=false;this.style={setProperty(){}};this.events=new Map();}
  get children(){return this.childNodes.filter(node=>node.nodeType===1);}
  get isConnected(){return this===document.body||!!this.parentNode?.isConnected;}
  get textContent(){return this.childNodes.map(node=>node.textContent).join('');}
  set textContent(value){const removedNodes=this.childNodes;for(const node of removedNodes)node.parentNode=null;const text=String(value);this.childNodes=text?[{nodeType:3,textContent:text,parentNode:this}]:[];if(removedNodes.length||this.childNodes.length)notify({type:'childList',target:this,addedNodes:this.childNodes.slice(),removedNodes});}
  get classList(){return{contains:name=>this.className.split(/\s+/).includes(name),add:name=>{if(!this.classList.contains(name))this.className=(this.className+' '+name).trim();},remove:name=>{this.className=this.className.split(/\s+/).filter(value=>value!==name).join(' ');},toggle:(name,force)=>{const on=force??!this.classList.contains(name);if(on)this.classList.add(name);else this.classList.remove(name);return on;}};}
  setAttribute(name,value){value=String(value);this.attributes[name]=value;if(name==='id')this.id=value;if(name==='class')this.className=value;if(name.startsWith('data-'))this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=value;notify({type:'attributes',target:this,attributeName:name});}
  getAttribute(name){if(name==='id')return this.id||null;if(name==='class')return this.className||null;if(name.startsWith('data-'))return this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]??null;return this.attributes[name]??null;}
  removeAttribute(name){if(!Object.hasOwn(this.attributes,name))return;delete this.attributes[name];notify({type:'attributes',target:this,attributeName:name});}
  append(...nodes){for(let node of nodes){if(typeof node==='string')node={nodeType:3,textContent:node,parentNode:null};this.insertBefore(node,null);}}
  insertBefore(node,before){if(node.parentNode)node.parentNode.removeChild(node);const at=before?this.childNodes.indexOf(before):this.childNodes.length;assert.ok(at>=0);this.childNodes.splice(at,0,node);node.parentNode=this;notify({type:'childList',target:this,addedNodes:[node],removedNodes:[]});}
  removeChild(node){const at=this.childNodes.indexOf(node);assert.ok(at>=0);this.childNodes.splice(at,1);node.parentNode=null;notify({type:'childList',target:this,addedNodes:[],removedNodes:[node]});}
  remove(){this.parentNode?.removeChild(this);}
  replaceChildren(...nodes){this.textContent='';this.append(...nodes);}
  contains(node){for(let current=node;current;current=current.parentNode)if(current===this)return true;return false;}
  querySelectorAll(selector){return descendants(this).filter(node=>matches(node,selector));}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  addEventListener(name,listener){this.events.set(name,listener);}
  set innerHTML(value){
   this.replaceChildren();const stack=[this],voids=new Set(['img','input','br']);
   for(const token of String(value).match(/<[^>]*>|[^<]+/g)||[]){
    if(token.startsWith('</')){stack.pop();continue;}if(!token.startsWith('<')){stack.at(-1).append(token);continue;}
    const match=/^<([\w-]+)([^>]*)>/.exec(token);if(!match)continue;const node=new Element(match[1]);
    for(const attr of match[2].matchAll(/([\w:-]+)(?:="([^"]*)")?/g))node.setAttribute(attr[1],attr[2]??'');
    stack.at(-1).append(node);if(!voids.has(node.localName)&&!token.endsWith('/>'))stack.push(node);
   }
  }
 }
 const document={body:new Element('body'),createElement:tag=>new Element(tag),querySelector:selector=>document.body.querySelector(selector),querySelectorAll:selector=>document.body.querySelectorAll(selector),addEventListener(){}};
 for(const id of ['p1','p2']){const pane=document.createElement('section');pane.className='pane';pane.dataset.pane=id;pane.innerHTML='<header class="pane-head"></header><div class="page-slot"></div>';document.body.append(pane);}
 class MutationObserver{constructor(callback){this.callback=callback;this.pending=[];this.queued=false;observers.push(this);}observe(target,options){this.target=target;this.options=options;}}
 const model={ready:true,desktopId:'desk-1',privateMode:false,slots:{p1:'a',p2:'b'},active:'p1',desktopSliding:false};let emit;
 const N={overlay:async()=>({}),progress:async(action,args)=>{progressCalls.push({action,args});return{tasks:[]};},onProgress:fn=>{emit=fn;},browser:async(action,args)=>{calls.push({action,args});return true;}};
 const context={document,MutationObserver,HTMLSelectElement:class{},N,m:model,safe:fn=>Promise.resolve().then(fn).catch(error=>errors.push(error)),requestAnimationFrame:fn=>{const id=++sequence;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),setTimeout:(fn,delay=0)=>{const id=++sequence;timers.set(id,{fn,delay,at:clock+delay});return id;},clearTimeout:id=>timers.delete(id)};
 vm.createContext(context);vm.runInContext(source('overlays.js'),context);vm.runInContext(source('progress-pill.js'),context);
 const scheduler=source('browser.js').match(/let frame=0,layoutTimeout=0;function requestLayout\(\)\{[^\n]+\}/)?.[0];assert.ok(scheduler);
 vm.runInContext(scheduler+'\nasync function layoutNow(){progressUI.render();await N.browser("layout",{panels:[]});}',context);
 context.createMouseOverlays({N,restore:()=>{restoreCount++;context.requestLayout();},error:value=>errors.push(value)});
 context.progressUI=context.createMouseProgressPills({N,model,layout:context.requestLayout,status:()=>{},frozen:()=>model.desktopSliding,now:()=>clock,...options});
 async function flush(count=5){for(let i=0;i<count;i++){await microtasks();const pending=[...frames.values()];frames.clear();for(const fn of pending)fn();await microtasks();}assert.deepEqual(errors,[]);}
 const reset=()=>{calls.length=0;records.length=0;restoreCount=0;};
 async function advance(ms){const target=clock+ms;for(;;){const next=[...timers].filter(([,timer])=>timer.at<=target).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;clock=next[1].at;timers.delete(next[0]);next[1].fn();await microtasks();}clock=target;await flush();}
 return{model,document,ui:context.progressUI,browser:context.browser,retiredBridge:Object.hasOwn(context,'MouseAgent'),emit:value=>emit(value),flush,reset,advance,pendingTicks:()=>[...timers.values()].filter(timer=>timer.delay===1000).length,calls,progressCalls,records,observerOptions:()=>observers[0].options,restores:()=>restoreCount,async ready(){await flush();reset();}};
}
const renderTask=(extra={})=>({id:'a-task',taskId:'a-task',desk:'desk-1',source:'page',tabId:'a',kind:'reported',phase:'running',createdAt:100000,updatedAt:100000,label:'example.test',percent:35,statusText:'Обработка',estimated:true,...extra});
function idle(f){assert.equal(f.records.length,0,'No child replacement reaches the shipped overlay observer');assert.equal(f.restores(),0,'The unchanged DOM requests no overlay restoration');assert.equal(f.calls.length,0,'The feedback path schedules no native layout IPC');}
function replaceFixturePanes(f){
 for(const pane of f.document.querySelectorAll('.pane'))pane.remove();
 for(const id of ['p1','p2']){const pane=f.document.createElement('section');pane.className='pane';pane.dataset.pane=id;pane.innerHTML='<header class="pane-head"></header><div class="page-slot"></div>';pane.style.getPropertyValue=()=>'';f.document.body.append(pane);}
}
test('incoming ownership preparation mounts known docks before the shipped layout without thawing live updates',async()=>{
 const f=fixture();await f.ready();const incoming=renderTask({id:'incoming',taskId:'incoming',desk:'desk-2',tabId:'c'});
 f.emit({tasks:[renderTask(),incoming]});await f.flush();f.reset();
 Object.assign(f.model,{switching:true,desktopSliding:true,desktopId:'desk-2',slots:{p1:'c',p2:'d'}});replaceFixturePanes(f);f.ui.render();
 assert.equal(f.document.querySelectorAll('.mouse-progress-pill').length,0,'The normal renderer remains frozen after the incoming DOM replaces the outgoing panes');
 f.ui.prepareLayout();await f.flush();const pill=f.document.querySelector('.mouse-progress-pill'),dock=pill.parentNode;
 assert.equal(pill.dataset.progressId,'incoming');assert.equal(pill.dataset.tabId,'c');assert.equal(dock.parentNode.dataset.pane,'p1');assert.equal(dock.hidden,false);assert.equal(f.pendingTicks(),0);assert.equal(f.calls.length,0);assert.equal(f.restores(),0);
 // The slot model reports dock occupancy; the executed measurement is the
 // shipped layoutNow. Real DOM and OS pixel geometry stay native CI gates.
 for(const pane of f.document.querySelectorAll('.pane'))pane.querySelector('.page-slot').getBoundingClientRect=()=>{const occupied=!!pane.querySelector('.mouse-pane-progress')&&!pane.querySelector('.mouse-pane-progress').hidden;return{x:pane.dataset.pane==='p1'?0:511,y:occupied?96:68,width:505,height:occupied?245:273};};
 const calls=[],context={htmlFullscreen:false,roomTabsUI:null,notebookUI:null,settingsOverlay:{enabled:true,sync:async()=>{}},progressUI:f.ui,desktopUI:null,zoomUI:null,toneUI:null,inputLanguageUI:null,addressTools:null,flashUI:null,m:f.model,document:f.document,tab:id=>id?{internal:false}:null,overlays:{active:()=>false,blocksPages:()=>false},snapPaneLayout(){},chromeControls:{round(){}},getComputedStyle:()=>({getPropertyValue:()=> '#43536b'}),browsing:{bounds:()=>null},feedback:{bounds:()=>null},N:{browser:async(action,args)=>calls.push({action,args})}};
 context.$=()=>({getBoundingClientRect:()=>({x:0,y:0,width:1016,height:676})});context.MouseAppearance=require('./mouse/appearance.js');context.paneTabId=id=>id==='p0'?context.m.classicTabId:context.m.slots[id];
 const layoutNow=vm.runInNewContext(nativeLayoutSource()+'\nlayoutNow',context);
 await layoutNow();assert.equal(calls.length,1);assert.deepEqual(JSON.parse(JSON.stringify(calls[0].args.panels.map(p=>({id:p.id,y:p.y,height:p.height})))),[{id:'c',y:96,height:245},{id:'d',y:68,height:273}]);
 f.emit({tasks:[{...incoming,percent:67,statusText:'Новые данные'}]});f.ui.prepareLayout();await f.advance(1200);
 assert.equal(pill.querySelector('.mouse-progress-value').textContent,'35%','A repeated preparation cannot thaw queued updates during the same transition');assert.equal(f.pendingTicks(),0);assert.equal(f.calls.length,0);
 Object.assign(f.model,{switching:false,desktopSliding:false});await layoutNow();assert.equal(calls.length,2);assert.deepEqual(JSON.parse(JSON.stringify(calls[1].args.panels)),JSON.parse(JSON.stringify(calls[0].args.panels)),'Final layout uses exactly the prepared native viewport');
 assert.equal(pill.querySelector('.mouse-progress-value').textContent,'67%');assert.equal(pill.querySelector('.mouse-progress-status').textContent,'Новые данные');assert.equal(f.pendingTicks(),1);assert.equal(f.calls.length,0,'Final metadata paint needs no additional layout request');
});
test('incoming preparation is one explicit owner change while stationary Nora remains frozen',async()=>{
 let held=true;const f=fixture({frozen:()=>held});await f.ready();const incoming=renderTask({id:'nora-task',taskId:'nora-task',desk:'desk-2',tabId:'c'});
 f.emit({tasks:[incoming]});Object.assign(f.model,{desktopId:'desk-2',slots:{p1:'c',p2:'d'}});replaceFixturePanes(f);f.ui.prepareLayout();assert.equal(f.document.querySelectorAll('.mouse-progress-pill').length,0);
 Object.assign(f.model,{switching:true,desktopSliding:true});f.ui.prepareLayout();await f.flush();const pill=f.document.querySelector('.mouse-progress-pill');assert.equal(pill.dataset.progressId,'nora-task');assert.equal(f.pendingTicks(),0);assert.equal(f.calls.length,0);assert.equal(held,true);
 Object.assign(f.model,{switching:false,desktopSliding:false});f.emit({tasks:[{...incoming,percent:82}]});f.ui.prepareLayout();await f.advance(1500);assert.equal(pill.querySelector('.mouse-progress-value').textContent,'35%');assert.equal(f.calls.length,0);assert.equal(f.pendingTicks(),0);
 held=false;f.ui.render();await f.flush();assert.equal(pill.querySelector('.mouse-progress-value').textContent,'82%');assert.equal(f.calls.length,0,'Closing the hold updates metadata without resizing the prepared dock');
});
test('incoming preparation preserves page ownership and private download isolation',async()=>{
 const own=renderTask({id:'private-download',taskId:'private-download',desk:'desk-2',tabId:'c',source:'download',kind:'download',privateMode:true,downloadState:'downloading',received:35,total:100}),other={...own,id:'normal-download',privateMode:false};
 const f=fixture({extraTasks:()=>[own,other]});await f.ready();f.emit({tasks:[renderTask({id:'page-task',desk:'desk-2',tabId:'c'}),renderTask({id:'foreign-task',desk:'desk-3',tabId:'c'})]});await f.flush();f.reset();
 Object.assign(f.model,{privateMode:true,switching:true,desktopSliding:true,desktopId:'desk-2',slots:{p1:'c',p2:'d'}});replaceFixturePanes(f);f.ui.prepareLayout();await f.flush();
 const pills=f.document.querySelectorAll('.mouse-download-pill');assert.deepEqual(pills.map(p=>JSON.parse(p.dataset.downloadIds)),[['private-download']]);assert.equal(pills[0].parentNode.parentNode.dataset.pane,'p1');assert.equal(f.document.querySelectorAll('.mouse-progress-pill').length,0);assert.equal(f.calls.length,0);assert.equal(f.pendingTicks(),0);
});
test('incoming preparation never bypasses a hidden or unready document',async()=>{
 const f=fixture();await f.ready();f.emit({tasks:[renderTask({desk:'desk-2',tabId:'c'})]});await f.flush();f.reset();
 Object.assign(f.model,{switching:true,desktopSliding:true,desktopId:'desk-2',slots:{p1:'c',p2:'d'}});replaceFixturePanes(f);f.document.visibilityState='hidden';f.ui.prepareLayout();assert.equal(f.document.querySelectorAll('.mouse-progress-pill').length,0);assert.equal(f.pendingTicks(),0);
 f.document.visibilityState='visible';f.model.ready=false;f.ui.prepareLayout();assert.equal(f.document.querySelectorAll('.mouse-progress-pill').length,0);
 f.model.ready=true;f.ui.prepareLayout();await f.flush();assert.equal(f.document.querySelector('.mouse-progress-pill').dataset.tabId,'c');assert.equal(f.calls.length,0);assert.equal(f.pendingTicks(),0);
});
test('task time formatter derives only elapsed/remaining seconds from supplied timestamps, with negative-clock and expiry guards',()=>{
 const task=renderTask({createdAt:1000,updatedAt:1000,etaSeconds:90,percent:37}),before=JSON.stringify(task);
 assert.deepEqual(formatTaskTime(task,6000),{kind:'eta',seconds:85,text:'Осталось ≈85 с · оценка сайта'});
 assert.deepEqual(formatTaskTime(task,0),{kind:'eta',seconds:90,text:'Осталось ≈90 с · оценка сайта'});
 assert.deepEqual(formatTaskTime(task,91000),{kind:'expired',seconds:0,text:'Оценка истекла · ждём ответ'});assert.equal(JSON.stringify(task),before);
 assert.deepEqual(formatTaskTime({...task,etaSeconds:null},6000),{kind:'elapsed',seconds:5,text:'В работе 5 с'});assert.equal(formatTaskTime({...task,etaSeconds:null},0).seconds,0);
 assert.equal(formatTaskTime({...task,source:'shell'},6000).text,'Осталось ≈85 с · оценка задачи');assert.equal(formatTaskTime({...task,phase:'completed'},6000).text,'');assert.equal(formatTaskTime({...task,source:'download'},6000).text,'');
});
test('one time tick serves visible tasks and stops for hidden desktops, frozen Nora, completion and downloads',async()=>{
 let downloads=[];const f=fixture({extraTasks:()=>downloads});await f.ready();const tasks=[renderTask({etaSeconds:90}),renderTask({id:'b-task',taskId:'b-task',tabId:'b',etaSeconds:null})];f.emit({tasks});await f.flush();assert.equal(f.pendingTicks(),1);
 f.reset();await f.advance(1000);assert.equal(f.calls.length,0);assert.equal(f.pendingTicks(),1);
 f.model.desktopSliding=true;f.ui.render();assert.equal(f.pendingTicks(),0);await f.advance(4000);assert.equal(f.calls.length,0);
 f.model.desktopSliding=false;f.ui.render();await f.flush();assert.equal(f.pendingTicks(),1);assert.equal(f.document.querySelector('.mouse-progress-pill').dataset.remainingSeconds,'85');
 f.model.desktopId='desk-2';f.ui.render();await f.flush();assert.equal(f.pendingTicks(),0);f.model.desktopId='desk-1';f.emit({tasks:[]});await f.flush();assert.equal(f.pendingTicks(),0);
 downloads=[renderTask({source:'download',kind:'download',privateMode:false})];f.ui.render();await f.flush();assert.equal(f.pendingTicks(),0,'The task clock does not own native download UI');
});
test('the fiftieth independent page task is not truncated before its own desktop is displayed',async()=>{
 const f=fixture();await f.ready();f.model.desktopId='desk-5';f.model.slots={p1:'page-49',p2:''};
 f.emit({tasks:Array.from({length:50},(_,i)=>renderTask({id:'task-'+i,taskId:'task-'+i,desk:'desk-'+(1+Math.floor(i/10)),tabId:'page-'+i}))});await f.flush();
 const nodes=f.document.querySelectorAll('.mouse-progress-pill');assert.equal(nodes.length,1);assert.equal(nodes[0].dataset.progressId,'task-49');assert.equal(f.pendingTicks(),1);
});

test('empty per-pane progress renders settle without a childList-driven layout loop',async()=>{
 const f=fixture();await f.ready();assert.deepEqual(JSON.parse(JSON.stringify(f.observerOptions())),{subtree:true,childList:true,attributes:true,attributeFilter:['open']});
 assert.equal(f.document.querySelectorAll('.mouse-pane-progress').length,2);assert.ok(f.document.querySelectorAll('.mouse-pane-progress').every(node=>node.hidden));
 f.ui.render();await f.flush();idle(f);
});
test('page and web AI pills use a neutral browser icon before their own content without a Stop control',async()=>{
 const f=fixture();await f.ready();
 const ai=f.document.createElement('aside');ai.id='ai-panel';ai.innerHTML='<div class="ai-controls"></div><div id="ai-slot"></div>';f.document.body.append(ai);
 f.model.aiOpen=true;f.model.aiId='chat';const tasks=[renderTask(),renderTask({id:'chat-task',tabId:'chat'})];f.emit({tasks});await f.flush();
 const order=(element,header,content)=>{const dock=element.querySelector('.mouse-pane-progress');assert.ok(dock);assert.equal(element.children.indexOf(dock),element.children.indexOf(element.querySelector(header))+1);assert.equal(element.children.indexOf(element.querySelector(content)),element.children.indexOf(dock)+1);return dock;};
 for(const pane of f.document.querySelectorAll('.pane'))order(pane,'.pane-head','.page-slot');
 assert.equal(order(ai,'.ai-controls','#ai-slot').hidden,false);assert.equal(ai.querySelector('.mouse-progress-pill').dataset.tabId,'chat');
 for(const pill of f.document.querySelectorAll('.mouse-progress-pill')){const icon=pill.querySelector('.mouse-progress-mouse');assert.equal(icon.getAttribute('src'),'mouse-head.svg');assert.equal(icon.dataset.ink,'dark');assert.equal(icon.hidden,false);assert.equal(pill.querySelector('.mouse-progress-stop'),null);}
 ai.hidden=true;f.ui.render();await f.flush();assert.equal(ai.querySelector('.mouse-pane-progress'),null);assert.equal(f.document.querySelectorAll('.mouse-progress-pill').length,1);
 f.reset();f.ui.render();await f.flush();idle(f);
 f.model.privateMode=true;f.ui.render();await f.flush();assert.equal(f.document.querySelectorAll('.mouse-progress-pill').length,0);assert.ok(f.document.querySelectorAll('.mouse-pane-progress').every(dock=>dock.hidden));
});
test('the browser progress API keeps its active page owner without a retired global bridge',async()=>{
 const f=fixture();await f.ready();assert.equal(f.retiredBridge,false);assert.equal(typeof f.browser.setProgress,'function');
 await f.browser.setProgress(42,'Page operation',{taskId:'owned-page',etaSeconds:12});
 assert.deepEqual(JSON.parse(JSON.stringify(f.progressCalls.at(-1))),{action:'update',args:{percent:42,statusText:'Page operation',taskId:'owned-page',etaSeconds:12,tabId:'a'}});
 f.model.active='p2';await f.browser.setProgress(null,'Waiting',{taskId:'other-page'});assert.equal(f.progressCalls.at(-1).args.tabId,'b');
});
test('the native layout starts below the header pill and keeps the pane bottom corners',async()=>{
 const slot={x:8,y:104,width:420,height:360},calls=[],pane={dataset:{pane:'p1'},style:{getPropertyValue:()=> '12'},classList:{contains:name=>name==='has-pane-progress'},querySelector:()=>({getBoundingClientRect:()=>({...slot})})};
 let seam='';const reads=[];
 const context={htmlFullscreen:false,roomTabsUI:null,notebookUI:null,settingsOverlay:{enabled:true,sync:async()=>{}},progressUI:{render(){}},desktopUI:null,zoomUI:null,toneUI:null,inputLanguageUI:null,addressTools:null,flashUI:null,m:{slots:{p1:'page'}},document:{querySelector:()=>null,querySelectorAll:()=>[pane],documentElement:{}},tab:()=>({internal:false}),overlays:{active:()=>false,blocksPages:()=>false},snapPaneLayout(){},chromeControls:{round(){}},getComputedStyle:()=>({getPropertyValue:key=>{reads.push(key);if(key==='--mouse-grid-seam')return seam;assert.equal(key,'--line');return '#43536b';}}),browsing:{bounds:()=>null},feedback:{bounds:()=>null},N:{browser:async(action,args)=>calls.push({action,args})}};
 context.$=()=>({getBoundingClientRect:()=>({x:0,y:0,width:1016,height:676})});context.MouseAppearance=require('./mouse/appearance.js');context.paneTabId=id=>id==='p0'?context.m.classicTabId:context.m.slots[id];
 const layoutNow=vm.runInNewContext(nativeLayoutSource()+'\nlayoutNow',context);
 await layoutNow();seam='#354357';await layoutNow();
 assert.deepEqual(reads,['--mouse-grid-seam','--line','--mouse-grid-seam']);
 assert.deepEqual(JSON.parse(JSON.stringify(calls)),['#43536b','#354357'].map(roundColor=>({action:'layout',args:{panels:[{id:'page',...slot,roundBottom:12,roundColor}]}})));
});
test('download widgets reserve the bottom separately from task selection and byte-only updates do not schedule layout',async()=>{
 let downloads=[];const opened=[],f=fixture({extraTasks:()=>downloads,openDownloads:task=>opened.push(task.id)});await f.ready();f.emit({tasks:[renderTask(),renderTask({id:'second-task',createdAt:100001})]});await f.flush();
 const pane=f.document.querySelectorAll('.pane')[0],taskDock=pane.querySelector('.mouse-pane-progress'),selected=()=>taskDock.querySelectorAll('.mouse-progress-pill').find(node=>!node.hidden);
 taskDock.querySelector('.mouse-progress-next').onclick();await f.flush();assert.equal(selected().dataset.progressId,'second-task');
 const download=extra=>downloadTask({id:'native-id',tabId:'a',desk:'desk-1',filename:'report.pdf',state:'downloading',received:0,total:0,createdAt:2,...extra},false);
 f.reset();downloads=[download()];f.ui.render();await f.flush();const dock=pane.querySelector('.mouse-pane-downloads'),node=dock.querySelector('.mouse-download-pill'),meter=node.querySelector('[role="progressbar"]');
 assert.equal(pane.children.indexOf(dock),pane.children.indexOf(pane.querySelector('.page-slot'))+1);assert.equal(dock.hidden,false);assert.equal(pane.classList.contains('has-pane-downloads'),true);assert.equal(meter.getAttribute('aria-valuenow'),null);assert.equal(node.dataset.indeterminate,'true');assert.equal(selected().dataset.progressId,'second-task');assert.ok(f.calls.length>0);
 f.reset();downloads=[download({received:52,total:100})];f.ui.render();await f.flush();assert.equal(meter.getAttribute('aria-valuenow'),'52');assert.equal(selected().dataset.progressId,'second-task');assert.equal(f.calls.length,0);assert.equal(f.restores(),0);await node.onclick();assert.deepEqual(opened,['download:native-id']);
 f.reset();f.ui.render();await f.flush();idle(f);
 downloads=[download({received:100,total:100})];f.ui.render();await f.flush();assert.equal(dock.hidden,false,'Receiving every byte is still active until Electron reports done');assert.equal(meter.getAttribute('aria-valuenow'),'100');assert.equal(f.calls.length,0);
 downloads=[download({state:'completed',received:100,total:100})];f.ui.render();await f.flush();assert.equal(dock.hidden,true);assert.equal(pane.classList.contains('has-pane-downloads'),false);assert.equal(selected().dataset.progressId,'second-task');assert.ok(f.calls.length>0);assert.equal(f.progressCalls.filter(call=>call.action==='dismiss').length,0);
 f.reset();f.ui.render();await f.flush();idle(f);
});
test('native lifecycle aggregates same-origin bytes and restores each of two independent panes at its own terminal event',async()=>{
 let now=1000;const activity=new DownloadActivity({now:()=>++now}),row=(id,extra={})=>({id,filename:id+'.bin',state:'progressing',received:0,total:100,...extra});
 const f=fixture({extraTasks:()=>activity.snapshot().items.map(item=>downloadTask(item,false))});await f.ready();
 activity.start(row('large',{total:900}),{tabId:'a',desk:'desk-1'});activity.start(row('small'),{tabId:'a',desk:'desk-1'});activity.start(row('right'),{tabId:'b',desk:'desk-1'});activity.start(row('hidden'),{tabId:'offscreen',desk:'desk-1'});activity.start(row('foreign'),{tabId:'a',desk:'desk-2'});
 activity.update('large',row('large',{total:900,received:90}));activity.update('small',row('small',{received:50}));activity.update('right',row('right',{received:30}));f.model.active='p2';f.ui.render();await f.flush();
 const [left,right]=f.document.querySelectorAll('.pane'),dock=p=>p.querySelector('.mouse-pane-downloads'),bar=p=>dock(p).querySelector('.mouse-download-pill'),value=p=>Number(bar(p).querySelector('[role="progressbar"]').getAttribute('aria-valuenow'));
 assert.ok(Math.abs(value(left)-14)<1e-12);assert.equal(bar(left).dataset.downloadCount,'2');assert.equal(value(right),30);assert.equal(bar(right).dataset.downloadCount,'1');assert.equal(f.document.querySelectorAll('.mouse-download-pill').length,2);assert.equal(f.document.querySelectorAll('.mouse-progress-pill').length,0,'No download is placed in a task/header dock');
 f.reset();activity.update('small',row('small',{received:60,state:'paused'}));f.ui.render();await f.flush();assert.equal(value(left),15);assert.equal(bar(left).dataset.downloadState,'downloading');assert.equal(f.calls.length,0);
 activity.update('large',row('large',{received:900,total:900,state:'completed'}),{done:true});f.ui.render();await f.flush();assert.equal(value(left),60);assert.equal(bar(left).dataset.downloadState,'paused');assert.equal(dock(left).hidden,false);assert.equal(f.calls.length,0);assert.equal(activity.snapshot().unreadCount,1);
 activity.update('small',row('small',{received:60,state:'cancelled'}),{done:true});f.ui.render();await f.flush();assert.equal(dock(left),null);assert.equal(dock(right).hidden,false);assert.equal(value(right),30);assert.ok(f.calls.length>0);assert.equal(activity.snapshot().unreadCount,1,'Cancellation never becomes a completed download');
 f.reset();activity.update('right',row('right',{received:30,state:'interrupted'}),{done:true});f.ui.render();await f.flush();assert.equal(dock(right),null);assert.ok(f.calls.length>0);assert.equal(activity.snapshot().items.filter(item=>['completed','cancelled','error'].includes(item.state)).length,3,'Footer/library terminal state is retained independently of the bottom widget');
 f.reset();f.ui.render();await f.flush();idle(f);
});
test('one unknown-size origin makes only its own aggregate indeterminate and paused totals remain measured',()=>{
 const item=(id,extra={})=>downloadTask({id,filename:id,state:'downloading',received:25,total:100,...extra},false),known=item('known'),unknown=item('unknown',{received:5000,total:0});
 assert.equal(summarizeDownloads([known,unknown]).percent,null);assert.equal(summarizeDownloads([known]).percent,25);
 const paused=summarizeDownloads([item('paused',{state:'paused',received:42})]);assert.equal(paused.state,'paused');assert.equal(paused.percent,42);assert.equal(paused.count,1);
 for(const state of ['completed','cancelled','error'])assert.equal(summarizeDownloads([item('terminal',{state})]).count,0);
 assert.equal(summarizeDownloads([item('over',{received:200}),item('empty',{received:0})]).percent,50);
});
test('download widgets follow tab movement, hide offscreen and respect current private ownership',async()=>{
 const normal=downloadTask({id:'normal',filename:'normal.bin',state:'downloading',received:25,total:100,tabId:'a',desk:'desk-1'},false),privateTask=downloadTask({id:'private',filename:'private.bin',state:'downloading',received:80,total:100,tabId:'a',desk:'desk-1'},true);let downloads=[normal,privateTask];
 const f=fixture({extraTasks:()=>downloads});await f.ready();const bars=()=>f.document.querySelectorAll('.mouse-download-pill').filter(node=>!node.parentNode.hidden),ids=()=>bars().map(node=>JSON.parse(node.dataset.downloadIds));assert.deepEqual(ids(),[['normal']]);
 f.model.slots={p1:'b',p2:'a'};f.ui.render();await f.flush();assert.equal(bars()[0].parentNode.parentNode.dataset.pane,'p2');assert.deepEqual(ids(),[['normal']]);
 f.model.slots={p1:'b',p2:'c'};f.ui.render();await f.flush();assert.equal(bars().length,0);f.model.slots.p1='a';f.model.privateMode=true;f.ui.render();await f.flush();assert.deepEqual(ids(),[['private']]);assert.equal(f.document.querySelectorAll('.mouse-progress-pill').length,0);
 downloads=[];f.ui.render();await f.flush();assert.equal(bars().length,0);f.reset();f.ui.render();await f.flush();idle(f);
});
test('AI chat and its lower preview reserve independent bottom widgets from their own content slots',async()=>{
 const item=(id,tabId)=>downloadTask({id,filename:id,state:'downloading',received:25,total:100,tabId,desk:'desk-1'},false);let downloads=[item('chat-file','chat'),item('preview-file','preview')];
 const f=fixture({extraTasks:()=>downloads});await f.ready();const ai=f.document.createElement('aside');ai.id='ai-panel';ai.innerHTML='<section id="ai-chat-pane"><div class="ai-controls"></div><div id="ai-slot"></div></section><section id="ai-preview-pane"><header></header><div id="ai-preview-slot"></div></section>';f.document.body.append(ai);Object.assign(f.model,{aiOpen:true,aiId:'chat',aiPreviewId:'preview'});f.ui.render();await f.flush();
 for(const [key,id]of [['ai-chat-pane','chat'],['ai-preview-pane','preview']]){const panel=f.document.querySelector('#'+key),dock=panel.querySelector('.mouse-pane-downloads');assert.equal(dock.hidden,false);assert.equal(dock.querySelector('.mouse-download-pill').dataset.tabId,id);assert.equal(panel.children.indexOf(dock),panel.children.indexOf(panel.querySelector(id==='chat'?'#ai-slot':'#ai-preview-slot'))+1);}
 assert.equal(f.document.querySelectorAll('.pane').some(p=>p.classList.contains('has-pane-downloads')),false);f.reset();downloads=[{...downloads[0],phase:'completed',downloadState:'completed'},downloads[1]];f.ui.render();await f.flush();assert.equal(f.document.querySelector('#ai-chat-pane').classList.contains('has-pane-downloads'),false);assert.equal(f.document.querySelector('#ai-preview-pane').classList.contains('has-pane-downloads'),true);
 f.model.aiPreviewId='';f.document.querySelector('#ai-preview-pane').hidden=true;f.ui.render();await f.flush();assert.equal(f.document.querySelector('#ai-preview-pane').querySelector('.mouse-pane-downloads'),null);f.reset();f.ui.render();await f.flush();idle(f);
});
test('unchanged active progress settles, while new percentage/status still reaches the owning pane',async()=>{
 const f=fixture();await f.ready();f.emit({tasks:[renderTask()]});await f.flush();assert.equal(f.document.querySelector('.mouse-progress-value').textContent,'35%');
 f.reset();f.ui.render();await f.flush();idle(f);
 f.emit({tasks:[renderTask({percent:42,statusText:'Проверка'})]});await f.flush();assert.equal(f.document.querySelector('.mouse-progress-value').textContent,'42%');assert.equal(f.document.querySelector('.mouse-progress-status').textContent,'Проверка');assert.ok(f.records.length>0);assert.equal(f.calls.length,0,'Task text changes do not affect native geometry');
 f.reset();f.ui.render();await f.flush();idle(f);
});
test('the owning pill counts down a labelled provider estimate, never completes at zero, and100 hides it',async()=>{
 const f=fixture();await f.ready();f.emit({tasks:[renderTask({percent:37,etaSeconds:90})]});await f.flush();let node=f.document.querySelector('.mouse-progress-pill');
 assert.equal(node.dataset.etaSeconds,'90');assert.equal(node.querySelector('.mouse-progress-value').textContent,'37%');assert.equal(node.querySelector('.mouse-progress-label').textContent,'Осталось ≈90 с · оценка сайта · example.test');assert.match(node.title,/Осталось ≈90 с · оценка сайта/);
 f.reset();for(let i=0;i<4;i++)f.ui.render();await f.flush();idle(f);assert.equal(node.dataset.etaSeconds,'90');
 await f.advance(5000);assert.equal(node.dataset.etaSeconds,'90');assert.equal(node.dataset.remainingSeconds,'85');assert.equal(node.dataset.estimateUpdatedAt,'100000');assert.match(node.querySelector('.mouse-progress-label').textContent,/≈85 с · оценка сайта/);assert.equal(f.calls.length,0,'A local time tick never requests native layout');assert.equal(node.querySelector('.mouse-progress-value').textContent,'37%');assert.equal(f.pendingTicks(),1);
 f.emit({tasks:[renderTask({percent:null,etaSeconds:0})]});await f.flush();assert.equal(node.dataset.phase,'running');assert.equal(node.dataset.etaSeconds,'0');assert.equal(node.querySelector('.mouse-progress-value').textContent,'…');
 assert.equal(node.dataset.timeKind,'expired');assert.equal(node.dataset.remainingSeconds,'0');assert.match(node.querySelector('.mouse-progress-label').textContent,/Оценка истекла · ждём ответ/);
 f.emit({tasks:[renderTask({percent:37,phase:'cancelled',etaSeconds:null,statusText:'Запрос отменён'})]});await f.flush();assert.equal(node.dataset.etaSeconds,'');assert.equal(node.querySelector('.mouse-progress-value').textContent,'37%');assert.match(node.querySelector('.mouse-progress-status').textContent,/^Отменено/);assert.doesNotMatch(node.title,/Осталось/);
 assert.equal(f.pendingTicks(),0);f.emit({tasks:[renderTask({percent:null})]});await f.flush();assert.equal(node.dataset.elapsedSeconds,'5');assert.match(node.querySelector('.mouse-progress-label').textContent,/В работе 5 с/);assert.equal(f.pendingTicks(),1);
 f.emit({tasks:[renderTask({percent:100,phase:'completed'})]});await f.flush();assert.equal(f.document.querySelector('.mouse-progress-pill'),null);assert.ok(f.document.querySelectorAll('.mouse-pane-progress').every(dock=>dock.hidden));assert.equal(f.pendingTicks(),0);
});
test('ownership, unknown progress and removal still update DOM and geometry, then settle',async()=>{
 const f=fixture();await f.ready();f.emit({tasks:[renderTask()]});await f.flush();f.reset();f.model.slots={p1:'b',p2:'a'};f.ui.render();await f.flush();
 let node=f.document.querySelector('.mouse-progress-pill');assert.equal(node.parentNode.parentNode.dataset.pane,'p2');assert.equal(node.querySelector('.mouse-progress-value').textContent,'35%');assert.ok(f.calls.length>0);f.reset();f.ui.render();await f.flush();idle(f);
 f.emit({tasks:[renderTask({percent:null,statusText:'Жду данные'})]});await f.flush();node=f.document.querySelector('.mouse-progress-pill');assert.equal(node.querySelector('.mouse-progress-value').textContent,'…');assert.equal(node.querySelector('.mouse-progress-meter').getAttribute('aria-valuenow'),null);assert.equal(f.calls.length,0,'Changing a percentage to unknown retains the same dock geometry');f.reset();f.ui.render();await f.flush();idle(f);
 f.emit({tasks:[]});await f.flush();assert.equal(f.document.querySelectorAll('.mouse-progress-pill').length,0);assert.ok(f.document.querySelectorAll('.mouse-pane-progress').every(node=>node.hidden));assert.ok(f.calls.length>0);f.reset();f.ui.render();await f.flush();idle(f);
});

test('the native progress fixture selects a hidden live page task through its owning Next control',async()=>{
 const smoke={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse-624-smoke.cjs'),'utf8'),{module:smoke,require:name=>name.startsWith('node:')?require(name):{}});
 const f=fixture();await f.ready();const pane=f.document.querySelectorAll('.pane')[0];
 const previous=renderTask({id:'previous',taskId:'previous',percent:28,phase:'stopped',createdAt:1}),page=renderTask({id:'other-page',tabId:'b'});
 f.emit({tasks:[previous,page]});await f.flush();
 const target=renderTask({id:'selected-page',taskId:'selected-page',percent:36,createdAt:2}),queued=renderTask({id:'queued-page',percent:null,createdAt:3}),stopped=renderTask({id:'prior-stopped',phase:'stopped',createdAt:4});
 f.emit({tasks:[previous,page,target,queued,stopped]});await f.flush();
 const dock=pane.querySelector('.mouse-pane-progress'),next=dock.querySelector('.mouse-progress-next'),node=dock.querySelectorAll('.mouse-progress-pill').find(node=>node.dataset.progressId===target.id),pageNode=f.document.querySelectorAll('.mouse-progress-pill').find(node=>node.dataset.progressId===page.id);
 assert.equal(next.textContent,'3/4');assert.equal(node.hidden,true);assert.equal(node.querySelector('.mouse-progress-stop'),null);assert.equal(pageNode.hidden,false);
 // Read the shipped snapshot against the shipped renderer's selection state.
 // Deterministic boxes model only display:none ancestry; native hit geometry
 // remains the installed Electron gate, never a claim made by this unit test.
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]),all=[f.document.body,...descendants(f.document.body)];
 for(const e of all){e.closest=selector=>{for(let p=e;p;p=p.parentNode)if(p.classList.contains(selector.slice(1)))return p;return null;};e.getBoundingClientRect=()=>{for(let p=e;p;p=p.parentNode)if(p.hidden)return{x:0,y:0,width:0,height:0};const owner=e.closest('.mouse-pane-progress'),x=owner?.dataset.pane==='pane:p2'?400:0,isNext=e.classList.contains('mouse-progress-next');return{x:x+(isNext?300:0),y:10,width:isNext?25:e.classList.contains('mouse-pane-progress')?325:300,height:30};};}
 const doc={querySelector:selector=>{const id=JSON.parse(selector.match(/data-progress-id=("[^"]+")/)[1]);return f.document.querySelectorAll('.mouse-progress-pill').find(node=>node.dataset.progressId===id)||null;},elementFromPoint:(x,y)=>{if(y<10||y>=40)return null;const host=x>=400?pageNode.parentNode:dock;if(host.hidden||host.parentNode.hidden)return null;if(x>=(host===dock?300:700))return host.querySelector('.mouse-progress-next');return host.querySelectorAll('.mouse-progress-pill').find(node=>!node.hidden)||null;}};
 const snapshot=vm.runInNewContext('('+smoke.exports.progressPillState.toString()+')',{document:doc,getComputedStyle:()=>({display:'flex',visibility:'visible',opacity:'1'})});
 let pending,reads=0;const clicks=[],evidence={},read=async id=>{if(pending&&++reads===2){pending();pending=null;await f.flush();}return snapshot('.mouse-pane-progress .mouse-progress-pill[data-progress-id='+JSON.stringify(id)+']');},until=async(fn,label)=>{for(let i=0;i<5;i++)if(await fn())return;throw Error(label);},click=async selector=>{assert.equal(selector,'.mouse-pane-progress[data-pane="pane:p1"] > .mouse-progress-next');assert.equal(next.hidden,false);clicks.push(selector);reads=0;pending=()=>next.onclick();};
 const before=await read(target.id);assert.equal(before.visible,false);assert.equal(before.rect.width,0);assert.equal(before.stopAbsent,true);assert.equal(before.selectedId,previous.id);
 const selected=await smoke.exports.selectProgressPill(target.id,{read,click,until},evidence);
 assert.equal(clicks.length,2);assert.equal(evidence.clicks.length,2);assert.equal(selected.selectedId,target.id);assert.equal(selected.visible,true);assert.equal(selected.hit,true);assert.equal(selected.value,'36%');assert.equal(selected.stopAbsent,true);assert.equal(pageNode.hidden,false);assert.equal(next.textContent,'1/4');
 const after=await smoke.exports.selectProgressPill(target.id,{read,click,until});assert.equal(after.id,target.id);assert.equal(clicks.length,2,'An already selected task needs no Next click');
 pane.hidden=true;const hidden=await read(target.id);assert.equal(hidden.hidden,false);assert.equal(hidden.visible,false,'A selected article in a hidden ancestor remains unavailable');assert.equal(hidden.stopAbsent,true);
});

// Run the actual retained628 Nora boundary, actual DesktopUI open/close/getters
// and progress renderer together. Only native View/animation adapters and DOM
// boxes are controlled here; installed Windows owns the native acceptance.
function productionProgressNoraMotion(){
 const file=fs.readFileSync(path.join(__dirname,'mouse-burrow.test.cjs'),'utf8'),start=file.indexOf('function controllerFixture('),end=file.indexOf('\n\ntest(',start);
 assert.ok(start>=0&&end>start,'The existing controller fixture loads the actual shipped burrow-motion source');
 const create=new Function('assert','fs','vm','require',file.slice(start,end)+'\nreturn controllerFixture;')(assert,fs,vm,require);
 return create({trace:true,livePresentation:true});
}
async function progressNoraPhaseFixture(options={}){
 const driver=fs.readFileSync(path.join(__dirname,'mouse-628-progress-smoke.cjs'),'utf8'),smoke={exports:{}};
 new Function('require','module',driver)(name=>name.startsWith('node:')?require(name):{},smoke);
 const platform=options.platform||'win32',version=options.version||'6.0.65',live=options.live!==false,errors=[],saved=[];let f,held=false,images=0,snapshots=[];
 const actualMotion=options.productionMotion?productionProgressNoraMotion():null;
 const motion=actualMotion?Object.create(actualMotion.motion):{active:false,goal:0,isSettled:true,prepareLive:()=>()=>{},async open(){this.active=true;this.goal=1;return true;},release(){this.goal=0;this.active=false;this.isSettled=true;}};
 if(actualMotion)motion.open=async()=>{const opened=actualMotion.motion.open();await actualMotion.warm();await actualMotion.at(actualMotion.time+300);return opened;};
 const tray={open:false,hidden:true,overlay:false,focus(){},contains:()=>false,showModal(){this.open=true;},close(){this.open=false;},setAttribute(){this.overlay=true;},removeAttribute(){this.overlay=false;},hasAttribute(){return this.overlay;},querySelector:()=>({replaceChildren(){}})};
 const ctx={N:{platform,test:true},livePresentation:live,motion,tray,content:{inert:true},opening:false,closing:0,closeReady:true,epoch:0,chipDrag:null,peekId:'',modesOpen:false,previewState:null,beforeOpen:null,gesture:{ready:Promise.resolve()},state:{items:[]},
  button:{setAttribute(){},focus(){}},peek:{querySelector:()=>({replaceChildren(){}})},history:{hide(){}},clearChipDrag(){ctx.chipDrag=null;},closePeek(){ctx.peekId='';},showModes(value){ctx.modesOpen=value;},showPeek(){},choose(){},layout(){},render(){f?.ui.render();},refreshPreviews(){},status:message=>errors.push(message),
  backdrop:{held:()=>held,diagnostics:()=>({heldToken:held,images}),async show(){held=true;images=2;snapshots=records.map(record=>({tabId:record.id,roundBottom:'12',width:'397px',height:'464px'}));return true;},async hide(){held=false;images=0;snapshots=[];},lease(){}},
  async showLive(dialog,{isCurrent}){dialog.setAttribute('data-native-page-overlay','true');assert.equal(isCurrent(),true);root.children=[...root.children.filter(view=>view!==shell),shell];dialog.open=true;return true;},async restoreNative(){root.children=[shell,...records.map(record=>record.page.clipView||record.page.view)];}};
 const getter=source('desktops.js').split('\n').find(line=>line.startsWith(' return{button,render,open,close,'));assert.ok(getter);
 const desktopSource=source('desktops.js'),openStart=desktopSource.indexOf(' async function open(){'),openEnd=desktopSource.indexOf("\n tray.addEventListener('cancel'",openStart);assert.ok(openStart>=0&&openEnd>openStart);
 vm.createContext(ctx);vm.runInContext(desktopSource.slice(openStart,openEnd)+'\n;globalThis.desktopUI=(()=>{'+getter+'})();',ctx);
 const frozenExpression=source('browser.js').match(/frozen:\(\)=>m\.desktopSliding\|\|desktopUI\?\.isPreparing\|\|desktopUI\?\.holdsNative===true/)?.[0];assert.ok(frozenExpression);
 const frozen=vm.runInContext('(()=>'+frozenExpression.slice('frozen:()=>'.length)+')',ctx);
 f=fixture({frozen});ctx.m=f.model;ctx.m.state={desktops:{items:[]}};ctx.document=f.document;
 const query=f.document.querySelector.bind(f.document),queryAll=f.document.querySelectorAll.bind(f.document);
 f.document.querySelector=selector=>selector==='#desktop-tray'?tray:query(selector);f.document.querySelectorAll=selector=>selector==='.mouse-floating-snapshot'?snapshots.map(value=>({dataset:value,style:value})):queryAll(selector);
 ctx.MouseTest={desktopUI:ctx.desktopUI};ctx.MouseNative={platform,version,test:true,settingsOverlay(){}};
 const rect=(x,y,width,height)=>({x,y,width,height,right:x+width,bottom:y+height}),nativeBox=(x,y,width,height)=>({x,y,width,height});
 const records=['a','b'].map((id,index)=>{
  const identity={timeOrigin:1000+index,identity:.25+index},record={id,desk:'desk-1',name:id,identity:{...identity}},bounds=nativeBox(index?403:0,102,397,464),wc={id:101+index,isDestroyed:()=>false,getURL:()=> 'http://127.0.0.1/'+id,executeJavaScript:async()=>structuredClone(identity)},view={webContents:wc,bounds:{...bounds},getBounds(){return{...this.bounds};},visible:true,getVisible(){return this.visible;}};
  record.page={id,view,visible:true,bounds,navigationEpoch:0};if(options.clip){record.page.clipView={children:[view],getBounds:()=>({...bounds}),getVisible:()=>true};view.bounds.x=0;view.bounds.y=0;}record.documentIdentity=identity;return record;
 });
 const shellWC={id:99},shell={webContents:shellWC,getVisible:()=>true,getBounds:()=>nativeBox(0,0,800,600)},root={children:[shell,...records.map(record=>record.page.clipView||record.page.view)]},win={contentView:root,mouseShellView:shell,webContents:shellWC,getContentBounds:()=>nativeBox(30,40,800,600)},browser={tabs:new Map(records.map(record=>[record.id,record.page])),get(id){return this.tabs.get(id);},mouseDesktops:{bank:{members:{a:'desk-1',b:'desk-1'}}}};
 let tasks=records.map((record,index)=>renderTask({id:record.id+'-task',taskId:record.id+'-task',tabId:record.id,kind:'observed',percent:index?64:37}));
 await f.ready();f.emit({tasks});await f.flush();f.reset();
 const host={ctx,f,records,win,browser,root,shell,tray,motion,setHeld(value){held=value;},setSnapshots(value){snapshots=value;},setImages(value){images=value;}};
 const js=async script=>{const result=await vm.runInContext(script,ctx);if(script==='MouseTest.desktopUI.open()')options.fault?.('opened',host);if(script==='MouseTest.desktopUI.close({immediate:true})')options.fault?.('after',host);f.ui.render();await f.flush();return result;};
 const ui=async()=>({desk:'desk-1',privateMode:f.model.privateMode,viewport:{width:800,height:600,devicePixelRatio:1},footer:rect(0,572,800,28),bodyRows:'40px 532px 28px',globalRail:false,allPillTabs:f.document.querySelectorAll('.mouse-progress-pill').map(p=>p.dataset.tabId),panes:f.document.querySelectorAll('.pane').map((pane,index)=>{
  const id=f.model.slots[pane.dataset.pane],pill=pane.querySelector('.mouse-progress-pill'),dock=pane.querySelector('.mouse-pane-progress'),x=index?403:0;
  return{pane:pane.dataset.pane,tabId:id,bounds:rect(x,46,397,520),header:rect(x,46,397,28),roundBottom:12,slot:rect(x,102,397,464),dock:{hidden:dock.hidden,bounds:rect(x,74,397,28),parentPane:pane.dataset.pane,cssHeight:'28px'},pill:pill?{id:pill.dataset.progressId,tabId:pill.dataset.tabId,desk:pill.dataset.desk,kind:pill.dataset.kind,phase:pill.dataset.phase,estimated:pill.dataset.estimated,indeterminate:pill.dataset.indeterminate,value:pill.querySelector('.mouse-progress-value').textContent,status:pill.querySelector('.mouse-progress-status').textContent,ariaNow:pill.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'),stopAbsent:!pill.querySelector('.mouse-progress-stop'),bounds:rect(x+8,76,381,24),radius:12,borderWidth:'0px',shadow:'none',dismiss:{ready:!tray.open}}:null};
 })});
 const until=async(check,label)=>{for(let i=0;i<4;i++){if(await check())return;await f.flush();}throw Error('Mouse628 progress timeout: '+label);};
 const state=async()=>({tasks}),facts={},scope={...smoke.exports,app:{getVersion:()=>version},process:{platform},win,browser,first:records[0],second:records[1],js,ui,until,state,activeDesk:'desk-1',facts,save:async()=>saved.push(structuredClone(facts)),assert,
  insert:async(record,type,label,value)=>{const percent=type==='html'?value/2:value-20;tasks=tasks.map(task=>task.tabId===record.id?{...task,percent,statusText:label}:task);f.emit({tasks});await f.flush();if(record.id==='a'&&percent===45)options.fault?.('during',host);return{tag:type==='html'?'progress':'div',value,bounds:rect(12,36,180,22)};}};
 const localFunctions=driver.slice(driver.indexOf(' const taskFor='),driver.indexOf(' async function ui()'))+'\n'+driver.split('\n').find(line=>line.startsWith(' async function visible('))+'\n'+driver.slice(driver.indexOf(' function footerUnchanged('),driver.indexOf(' async function capture('));
 const start=driver.indexOf("  await insert(second,'aria','Mouse628 swap second',84);"),end=driver.indexOf("  await insert(first,'html','Mouse628 progress after Nora',74);",start);assert.ok(start>=0&&end>start);
 const run=()=>new Function(...Object.keys(scope),'return(async()=>{'+localFunctions+'\n'+driver.slice(start,end)+'\n})()')(...Object.values(scope));
 return{...host,run,facts,saved,errors,driver,smoke:smoke.exports};
}
test('Windows65 progress proof observes live Nora, 37 to45 renderer paint, unchanged neighbor and native ownership',async()=>{
 for(const clip of [false,true]){const f=await progressNoraPhaseFixture({clip});await f.run();const proof=f.facts.noraHold;
 assert.equal(proof.passed,true);assert.deepEqual(f.errors,[]);assert.deepEqual(Object.keys(proof.phases),['before','opened','during','after']);
 assert.equal(proof.phases.opened.nora.holdsNative,false);assert.equal(proof.phases.opened.nora.snapshotCount,0);assert.equal(proof.phases.opened.native.shellLast,true);
 assert.equal(proof.phases.during.nora.open,true);assert.equal(proof.phases.during.ui.panes[0].pill.ariaNow,'45');assert.equal(proof.phases.during.ui.panes[1].pill.ariaNow,'64');assert.equal(proof.inserted.value,90);
 assert.deepEqual(proof.phases.after.native,proof.phases.before.native);assert.equal(proof.phases.after.nora.open,false);assert.ok(f.saved.some(row=>row.noraHold.phase==='opening'&&!row.noraHold.passed));}
});
test('the retained progress verifier accepts the production settled-open layer lifecycle and its real release',async()=>{
 const f=await progressNoraPhaseFixture({productionMotion:true});await f.run();const proof=f.facts.noraHold;
 assert.equal(proof.passed,true);assert.deepEqual(f.errors,[]);
 for(const phase of ['opened','during']){
  assert.equal(proof.phases[phase].nora.active,true,'The actual production controller keeps its open layers active');
  assert.equal(proof.phases[phase].nora.goal,1);assert.equal(proof.phases[phase].nora.settled,true);assert.equal(proof.phases[phase].nora.preparing,false);
 }
 assert.equal(proof.phases.before.nora.active,false);assert.equal(proof.phases.after.nora.active,false);assert.equal(proof.phases.after.nora.goal,0);
 assert.ok(f.motion.diagnostics().events.some(event=>event.event==='complete'&&event.to===1),'The actual controller completed opening before live progress was verified');
 assert.ok(f.motion.diagnostics().events.some(event=>event.event==='release'),'Closing used the actual production release');
});
test('the live progress proof is exclusive to Windows65; older Windows, Mac and Linux keep the exact snapshot contract',async()=>{
 for(const [platform,version]of [['win32','6.0.64'],['darwin','6.0.65'],['linux','6.0.65']]){
  const f=await progressNoraPhaseFixture({platform,version,live:false});await f.run();const proof=f.facts.noraHold;
  assert.equal(proof.presentation,undefined);assert.equal(proof.snapshots.length,2);assert.equal(proof.during.panes[0].pill.ariaNow,'37','The legacy hold still freezes paint until close');assert.equal(proof.after.panes[0].pill.ariaNow,'45');assert.deepEqual(f.errors,[]);
 }
});
test('live Nora refuses missing ACK, stale paint, holds, snapshots and unsettled presentation with raw phase diagnostics',async()=>{
 const faults=[['native shell not topmost',h=>{h.root.children=[h.shell,...h.records.map(r=>r.page.view)];}],['snapshot mode',h=>{h.ctx.livePresentation=false;}],['preparing',h=>{h.ctx.opening=true;}],['unsettled',h=>{h.motion.isSettled=false;}],['inactive open layers',h=>{h.motion.active=false;}],['wrong open goal',h=>{h.motion.goal=0;}],['missing native overlay',h=>{h.tray.overlay=false;}],['native hold',h=>{h.browser.mouseSurfaceHold={token:'held'};}],['backdrop hold',h=>{h.setHeld(true);}],['floating snapshot',h=>{h.setSnapshots([{tabId:'a'}]);}],['backdrop images',h=>{h.setImages(1);}]];
 for(const [label,change]of faults){
  const f=await progressNoraPhaseFixture({fault(phase,host){if(phase==='opened')change(host);}});await assert.rejects(f.run(),undefined,label);assert.equal(f.facts.noraHold.passed,false,label);assert.ok(f.facts.noraHold.failed.nora,label);assert.ok(f.facts.noraHold.lastObservation.nora,label);assert.ok(f.saved.at(-1).noraHold.error,label);
 }
 const lostUpdate=await progressNoraPhaseFixture({fault(phase,host){if(phase==='during'){const pane=host.f.document.querySelectorAll('.pane')[0];pane.querySelector('[role="progressbar"]').setAttribute('aria-valuenow','37');}}});await assert.rejects(lostUpdate.run(),/paints only its own pane/);assert.equal(lostUpdate.facts.noraHold.failed.nora.open,true);assert.equal(lostUpdate.facts.noraHold.error.phase,'progress');
});
test('live progress rejects replaced page/view/WebContents, geometry/visibility changes and restarted documents before close',async()=>{
 const faults=[['page replacement',h=>{h.browser.tabs.set('a',{...h.records[0].page});}],['view replacement',h=>{h.records[0].page.view={...h.records[0].page.view};}],['WC replacement',h=>{h.records[0].page.view.webContents={...h.records[0].page.view.webContents};}],['native geometry',h=>{h.records[0].page.view.bounds.x++;}],['coherent model/native geometry',h=>{h.records[0].page.view.bounds.x++;h.records[0].page.bounds.x++;}],['native visibility',h=>{h.records[0].page.view.visible=false;}],['detach page',h=>{h.root.children=h.root.children.filter(view=>view!==h.records[0].page.view);}],['document restart',h=>{h.records[0].documentIdentity.timeOrigin++;}],['neighbor progress',h=>{h.f.document.querySelectorAll('.pane')[1].querySelector('[role="progressbar"]').setAttribute('aria-valuenow','65');}]];
 for(const [label,change]of faults){const f=await progressNoraPhaseFixture({fault(phase,host){if(phase==='during')change(host);}});await assert.rejects(f.run(),undefined,label);assert.equal(f.facts.noraHold.passed,false,label);assert.equal(f.facts.noraHold.error.phase,'progress',label);assert.equal(f.tray.open,true,'Rejection occurs before the fixture closes Nora');}
 const detachedChild=await progressNoraPhaseFixture({clip:true,fault(phase,host){if(phase==='during')host.records[0].page.clipView.children=[];}});await assert.rejects(detachedChild.run(),/childAttached/);assert.equal(detachedChild.facts.noraHold.passed,false);assert.equal(detachedChild.facts.noraHold.failed.native.pages[0].attached,true);assert.equal(detachedChild.facts.noraHold.failed.native.pages[0].childAttached,false);
 const after=await progressNoraPhaseFixture({fault(phase,host){if(phase==='after')host.root.children.reverse();}});await assert.rejects(after.run(),/stacking order/);assert.equal(after.facts.noraHold.error.phase,'closing');assert.equal(after.facts.noraHold.passed,false);
});
