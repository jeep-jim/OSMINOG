'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const Room=require('./mouse/room-tabs.js'),L=require('./mouse/layout.js'),createDOM=require('./testfixtures/mouse-account-dom.cjs');
const vm=require('node:vm'),{prepareLiteralRoomLocale}=require('../tools/mouse-room-tabs-ui-check.cjs');

function windowsDrawerSurfaceFixture({color='rgb(25, 33, 46)',opacity='1',backdrop='none',prefixed=false,prefixedValue=prefixed?'none':'',controlBackdrop='none',controlPrefixedValue=prefixed?'none':'',rowIds=Array.from({length:12},(_,i)=>String(i)),scrollTop=0,theme='dark',themeChoice=theme}={}){
 const fs=require('node:fs'),path=require('node:path'),source=fs.readFileSync(path.join(__dirname,'mouse-665-windows-fullscreen-smoke.cjs'),'utf8');
 const begin=source.indexOf('function drawerReadback(){'),end=source.indexOf('\n\nmodule.exports=async function fullscreenSmoke',begin);assert.ok(begin>=0&&end>begin);
 const rect=(x,y,width,height)=>({x,y,width,height,right:x+width,bottom:y+height});
 const controls=[],makeControl=(kind,card,bounds)=>{const item={tagName:'BUTTON',id:kind==='drawer-close'?'room-tabs-close':'',dataset:kind.startsWith('view-')?{roomView:kind.slice(5)}:{},getBoundingClientRect:()=>bounds,closest(selector){assert.equal(selector,'.room-tab-row');return card;},hasAttribute(name){return name==='data-room-tab-'+kind;}};controls.push(item);return item;};
 for(const kind of ['view-list','view-grid','drawer-close'])makeControl(kind,null,rect(controls.length*32,-36,28,28));
 const cards=rowIds.map((id,i)=>{const y=i*90-scrollTop,card={dataset:{tab:id},getBoundingClientRect:()=>rect(0,y,300,88)},open=makeControl('open',card,rect(2,y+2,220,84)),place=makeControl('place',card,rect(232,y+22,28,36)),close=makeControl('close',card,rect(266,y+20,32,40));card.querySelector=selector=>selector==='.room-tab-close'?close:{getBoundingClientRect:()=>rect(230,y+20,68,40)};return card;});
 const panel={open:true,tagName:'DIALOG',querySelectorAll(selector){assert.ok(['button,select','.room-tab-row'].includes(selector));return selector==='button,select'?controls:cards;}},list={scrollHeight:1080,clientHeight:400,scrollWidth:300,clientWidth:300,scrollTop,getBoundingClientRect:()=>rect(0,0,300,400),querySelectorAll(selector){assert.equal(selector,'.room-tab-row');return cards;}},ordinary={},ordinaryButton={},reads=[];
 const document={documentElement:{dataset:{theme,themeChoice}},querySelector(selector){const elements={'#room-tabs-panel':panel,'.room-tabs-list':list,'#website-dialog':ordinary,'#website-dialog button':ordinaryButton};assert.ok(Object.hasOwn(elements,selector));return elements[selector];}};
 const getComputedStyle=node=>{reads.push(node===panel?'panel':node===list?'list':node===ordinary?'ordinary':node===ordinaryButton?'ordinary-button':'control-'+controls.indexOf(node));assert.ok([panel,list,ordinary,ordinaryButton].includes(node)||controls.includes(node));return node===list?{overflowY:'auto'}:{backgroundColor:color,backgroundImage:'none',opacity,borderRadius:'17px',backdropFilter:node===panel?backdrop:node===ordinary?'blur(22px) saturate(1.15)':node===ordinaryButton?'blur(14px) saturate(1.15)':controlBackdrop,getPropertyValue(name){assert.equal(name,'-webkit-backdrop-filter');return node===panel?prefixedValue:node===ordinaryButton?(prefixed?'blur(14px) saturate(1.15)':''):controlPrefixedValue;}};};
 const CSS={supports(name,value){assert.equal(name,'-webkit-backdrop-filter');assert.equal(value,'none');return prefixed;}};
 const api=vm.runInNewContext(source.slice(begin,end)+'\n({drawerReadback,assertDrawer})',{document,getComputedStyle,CSS,assert});
 return{api,expectedIds:cards.map(card=>card.dataset.tab),reads,controls,environment:{document,getComputedStyle,CSS}};
}

async function windowsDrawerRendererFixture({prefixed=false,binding={sha:'a'.repeat(40),runId:'123',attempt:'1'}}={}){
 const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{RoomHost,drawerSurfaceReadback}=require('../tools/mouse-room-tabs-ui-check.cjs'),capacity=require('./mouse-665-room-capacity-smoke.cjs').fixtures,A=require('./mouse/appearance.js');
 const css=fs.readFileSync(path.join(__dirname,'mouse/room-tabs.css'),'utf8'),shared=fs.readFileSync(path.join(__dirname,'mouse/mac-polish.css'),'utf8');
 assert.match(css,/:root\[data-platform=win32\] #room-tabs-panel :is\(button,select\)\{backdrop-filter:none;-webkit-backdrop-filter:none\}/);
 assert.match(shared,/button,select\{[^}]*backdrop-filter:blur\(14px\) saturate\(1\.15\);-webkit-backdrop-filter:blur\(14px\) saturate\(1\.15\)/);
 assert.match(shared,/dialog\{[^}]*backdrop-filter:blur\(22px\) saturate\(1\.15\)/);
 const host=new RoomHost({platform:'win32'});host.close('room-a-extra-2');
 // Production ownership/model/readback execute; DOM delivery and styles are
 // controlled fixture inputs, not Chromium, User32 or an installed receipt.
 const observed=classic=>{
  const state=host.state(),preferences=host.preferences(),m={...preferences,state,desktopId:host.bank.active,pinnedPanes:preferences.pinnedPanes||{},classicTabId:classic,appearance:A.normalize({})};
  const partition=Room.partition(m,L,state.tabs),document={documentElement:{dataset:{viewMode:classic?'classic':'grid'}},querySelector(selector){
   if(selector==='#stage')return{getBoundingClientRect:()=>({width:1440,height:840})};
   if(selector==='#room-tabs-button')return{dataset:{count:String(partition.outside.length)}};
   if(selector==='#stage .pane[data-pane="p0"] .home-page')return classic?{}:null;
   assert.fail('Unexpected capacity observer selector '+selector);
  },querySelectorAll(selector){assert.equal(selector,'#tabstrip .tab-item');return state.tabs.filter(tab=>tab.lane!=='side').map(tab=>({dataset:{tab:tab.id}}));}};
  return JSON.parse(JSON.stringify(vm.runInNewContext('('+capacity.readback.toString()+')()',{MouseTest:{model:m},MouseAppearance:A,document})));
 };
 const windowsDrawerBefore=observed('');assert.deepEqual(host.add({internal:true}),{id:'fixture-new-1'});const windowsDrawerOpened=observed('fixture-new-1');
 const filename=path.join(__dirname,'../tools/mouse-room-tabs-ui-check.cjs'),source=fs.readFileSync(filename,'utf8'),begin=source.indexOf('  let windowsDrawerMembership;'),end=source.indexOf('\n  const windowsDrawerSurfaces=[];',begin);
 assert.ok(begin>=0&&end>begin);const reports=[],record=(name,value)=>reports.push({name,...value});
 const build=new Function('host','windowsDrawerBefore','windowsDrawerOpened','original','page','clone','assert','record','capacity','rendererPlatform','return (async()=>{'+source.slice(begin,end)+'})();');
 await build(host,windowsDrawerBefore,windowsDrawerOpened,{slots:windowsDrawerBefore.slots},{evaluate:async fn=>{assert.equal(fn,capacity.readback);return observed('');}},structuredClone,assert,record,capacity,'win32');
 const membership=reports[0].drawerMembership,page=f=>({evaluate:async fn=>JSON.parse(JSON.stringify(vm.runInNewContext('('+fn.toString()+')()',f.environment)))}),surfaces=[];
 for(const [theme,themeChoice]of [['light','light'],['light','glass'],['dark','dark'],['dark','glass']]){
  const f=windowsDrawerSurfaceFixture({rowIds:windowsDrawerOpened.outside,theme,themeChoice,prefixed});surfaces.push(await drawerSurfaceReadback(page(f),windowsDrawerOpened.outside));
 }
 const appearanceRecord=source.split('\n').filter(line=>line.startsWith("  record('light-dark-sidebar-screenshots-and-bounded-layout',"));assert.equal(appearanceRecord.length,1);
 new Function('record','rendererPlatform','windowsDrawerSurfaces',appearanceRecord[0])(record,'win32',surfaces);
 // Keep the current producer's summary/hash construction too. The version
 // label explicitly prevents this controlled transport from posing as Chromium.
 const summaryBegin=source.indexOf('  const summary={schema:1,'),summaryEnd=source.indexOf("\n  fs.writeFileSync(path.join(output,'summary.json')",summaryBegin);assert.ok(summaryBegin>=0&&summaryEnd>summaryBegin);
 const summarize=new Function('fs','path','crypto','root','__filename','rendererPlatform','process','browser','reports','errors','return (async()=>{'+source.slice(summaryBegin,summaryEnd)+'\nreturn summary;})();');
 const summary=await summarize(fs,path,crypto,path.join(__dirname,'mouse'),filename,'win32',{env:{GITHUB_SHA:binding.sha,GITHUB_RUN_ID:binding.runId,GITHUB_RUN_ATTEMPT:binding.attempt}},{version:async()=> 'controlled Node fixture; no Chromium'},reports,[]);
 return{membership,surfaces,summary,boundary:'actual RoomHost/DesktopBank, capacity observer, producer membership/summary and surface observer; controlled DOM and transport; no browser/native acceptance'};
}

function deferred(){let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};}
function model(){return{ready:true,desktopId:'desk-3',locale:'ru',theme:'dark',tree:L.preset(1),slots:{p1:'placed'},pinnedPanes:{},active:'p1',state:{desktopId:'desk-3',tabs:[{id:'placed',lane:'main',url:'https://placed.test'},{id:'outside',lane:'main',url:'https://outside.test'},{id:'side',lane:'side',url:'https://side.test'}],desktops:{items:[{id:'desk-3',name:'Стол 3'}]}}};}
function fixture({requestThumbnail,platform='darwin'}={}){
 const document=createDOM();document.addEventListener=()=>{};document.defaultView={addEventListener(){}};
 // Only the DOM operations the real drawer adds to the shared controller fixture.
 const prototype=Object.getPrototypeOf(document.body);
 prototype.contains=function(node){for(let current=node;current;current=current.parentElement)if(current===this)return true;return false;};
 prototype.remove=function(){if(this.parentElement){this.parentElement.children=this.parentElement.children.filter(child=>child!==this);this.parentElement=null;}};
 prototype.insertBefore=function(node,anchor){node.remove?.();const at=anchor?this.children.indexOf(anchor):this.children.length;node.parentElement=this;this.children.splice(at<0?this.children.length:at,0,node);};
 prototype.prepend=function(...nodes){for(let index=nodes.length-1;index>=0;index--)this.insertBefore(nodes[index],this.children[0]||null);};
 document.body.innerHTML='<button id="room-tabs-button"><span class="room-tabs-count"></span></button><div id="workspace"></div>';
 Object.defineProperty(prototype,'src',{configurable:true,get(){return this.getAttribute('src')||'';},set(value){this.setAttribute('src',value);}});
 const m=model(),started=deferred(),finish=deferred(),calls=[],errors=[];let clearPreviews;

 const api=Room.create({N:{platform,desktops:requestThumbnail,onPreviewsCleared:fn=>{clearPreviews=fn;}},model:m,L,tabs:()=>m.state.tabs,document,
  favicon:()=>{const image=document.createElement('img');image.className='favicon';return image;},
  openTab:async(id,desk)=>{calls.push({id,desk});started.resolve();await finish.promise;},
  placeTab(){assert.fail('Opening a row must not place it on the table');},closeTab(){assert.fail('Opening a row must not close its live tab');},
  beforeOpen:async()=>{},layout(){},status:message=>errors.push(message)});
 return{api,m,started,finish,calls,errors,clearPreviews:()=>clearPreviews(),document,panel:document.querySelector('#room-tabs-panel'),button:document.querySelector('#room-tabs-button')};
}

for(const platform of ['darwin','win32']) test('ordinary outside-tab preview closes its drawer without changing the saved table'+' · '+platform,async()=>{
 const f=fixture({platform}),before=structuredClone({tree:f.m.tree,slots:f.m.slots});await f.api.open();
 const action=f.panel.querySelector('[data-room-tab-open]').onclick();await f.started.promise;
 assert.equal(f.panel.open,true);f.finish.resolve();await action;
 assert.equal(f.panel.open,false);assert.equal(f.panel.hidden,true);assert.equal(f.button.getAttribute('aria-expanded'),'false');
 assert.deepEqual(f.calls,[{id:'outside',desk:'desk-3'}]);assert.deepEqual({tree:f.m.tree,slots:f.m.slots},before);assert.deepEqual(f.errors,[]);
});
for(const platform of ['darwin','win32']) test('a pending old row preview cannot close a newly reopened drawer in the same room'+' · '+platform,async()=>{
 const f=fixture({platform});await f.api.open();const action=f.panel.querySelector('[data-room-tab-open]').onclick();await f.started.promise;
 f.api.close();await f.api.open();assert.equal(f.panel.open,true);assert.equal(f.panel.hidden,false);
 f.finish.resolve();await action;
 assert.equal(f.panel.open,true);assert.equal(f.panel.hidden,false);assert.equal(f.button.getAttribute('aria-expanded'),'true');assert.deepEqual(f.errors,[]);
});
test('room count uses 99+ at one hundred and partition excludes side tabs and stale foreign-room snapshots',()=>{
 for(const [count,label]of [[0,'0'],[99,'99'],[100,'99+'],[150,'99+']])assert.equal(Room.countLabel(count),label);
 const m=model(),before=structuredClone(m),current=Room.partition(m,L,m.state.tabs);
 assert.deepEqual(current.placed.map(tab=>tab.id),['placed']);assert.deepEqual(current.outside.map(tab=>tab.id),['outside']);assert.deepEqual(m,before);
 m.state.desktopId='desk-2';assert.deepEqual(Room.partition(m,L,m.state.tabs),{placed:[],outside:[]});
});
test('placement fills empty unpinned panes, respects pins and cannot split beyond twelve',()=>{
 const m=model();m.tree=L.preset(2);m.slots={p1:'placed',p2:''};
 assert.deepEqual(Room.placement(m,L),{pane:'p2',split:false});
 m.pinnedPanes={p2:''};assert.deepEqual(Room.placement(m,L),{pane:'p1',split:true});
 m.pinnedPanes={p1:'placed',p2:''};assert.equal(Room.placement(m,L),null);
 m.tree=L.preset(12);m.slots=Object.fromEntries(L.leaves(m.tree).map((pane,index)=>[pane,'tab-'+index]));m.pinnedPanes={};m.state.tabs=Object.values(m.slots).map(id=>({id,lane:'main'}));
 assert.equal(Room.placement(m,L),null);
 const last=L.leaves(m.tree).at(-1);m.slots[last]='';assert.deepEqual(Room.placement(m,L),{pane:last,split:false});
 m.pinnedPanes={[last]:''};assert.equal(Room.placement(m,L),null);
});

async function installedPlacedTabFlow({insertionMode='placed-tab-reorder',platform='win32',version='6.0.64',renderer={platform,version},ownerScope=null,caller65=false,flowSource=null}={}){
 // Execute the shipped installed flow across a controlled input boundary. The
 // visible source is selected by the actual production room partition; split
 // and drop use the real layout model. Native OS delivery remains a CI gate.
 const fs=require('node:fs'),module={exports:{}},document=createDOM(),events=new Map(),actions=[];
 document.addEventListener=(type,fn)=>{if(!events.has(type))events.set(type,new Set());events.get(type).add(fn);};
 document.removeEventListener=(type,fn)=>events.get(type)?.delete(fn);
 const records=[{id:'a',index:0},{id:'b',index:1}],third={id:'c',index:4},all=[...records,third];
 const m={...model(),tree:L.preset(2),slots:{p1:'a',p2:'b'},active:'p1',classicTabId:'',swapDrag:false,drag:false,switching:false};
 m.state.tabs=all.map(record=>({...record,lane:'main'}));let down=false,sourceId=null,sourceNode=null;
 document.body.classList={contains:()=>m.swapDrag};
 document.body.innerHTML='<div id="tabstrip"></div><div id="mouse-drag-label"></div><div id="mouse-insert-indicator" data-axis="x"><span class="insert-badge"><svg></svg>Insert</span></div><div class="mouse-drop-insert" data-pane="p2" data-insert-edge="left"></div><div class="mouse-drop-neighbor" data-pane="p1"></div>';
 const render=()=>{document.querySelector('#tabstrip').innerHTML=Room.partition(m,L,m.state.tabs).placed.map(row=>'<div class="tab-item" data-tab="'+row.id+'"><button class="tab-title">'+row.id+'</button></div>').join('');};render();
 const context=vm.createContext({document,MouseNative:renderer,MouseTest:{model:m},getComputedStyle:()=>({visibility:'visible'}),Date});
 const js=async script=>structuredClone(vm.runInContext(script,context));
 const grid=async()=>({...structuredClone(m),panes:L.pixelLayout(m.tree,1200,700).panes.map(pane=>({id:pane.id,bounds:pane,home:{visible:!m.slots[pane.id],search:true,favorites:true,tabs:all.map(row=>({id:row.id,visible:true}))}}))});
 const input=(selector,action='click')=>({selector,action,events:[{type:action==='click'?'click':'pointerdown',trusted:true,matches:true}]});
 const click=async selector=>{
  actions.push(selector);let match;
  if((match=/^\.pane\[data-pane="(p[12])"\] \.pane-address input$/.exec(selector)))m.active=match[1];
  else if(selector==='#footer-left [data-action="split-x"]'){const next=L.split(m.tree,m.active,'x');m.tree=next.tree;m.slots[next.id]='';m.active=next.id;}
  else if((match=/^\.pane\[data-pane="(p\d+)"\] \[data-home-tab="c"\]$/.exec(selector))){assert.equal(m.slots[match[1]],'');m.slots[match[1]]=third.id;}
  else assert.fail('Unexpected action before the held insertion: '+selector);
  render();return input(selector);
 };
 const emit=type=>{for(const listener of events.get(type)||[])listener({type,isTrusted:true,target:sourceNode,clientX:500,clientY:20});};
 const nativeInput={async testMouse(x,y,phase){
  actions.push({phase,x,y});
  if(phase===0){down=true;emit('pointerdown');}
  else if(phase===1){assert.equal(down,true);m.swapDrag=true;emit('pointermove');}
  else{assert.equal(phase,2);assert.equal(down,true);emit('pointerup');Object.assign(m,L.place(m,sourceId,'p2','left'));m.swapDrag=false;down=false;render();}
  return true;
 }};
 const native={primaryDown:()=>down},stop=new Error('Insertion segment completed');
 new Function('require','module','process','setTimeout',flowSource||fs.readFileSync(require.resolve('./mouse-641-layout-flow.cjs'),'utf8'))(
  name=>name==='./mouse-platform.node'?native:name==='./mouse/layout.js'?L:require(name),module,{platform,pid:864},fn=>{queueMicrotask(fn);});
 const identity=async record=>({id:record.id,index:record.index,webContentsId:100+record.index,url:'http://owned/page/'+record.index,navigationEpoch:1,identity:'live-'+record.id,timeOrigin:1000+record.index,field:'saved-'+record.id,scrollX:0,scrollY:20,cookie:'cookie-'+record.id,desk:m.desktopId});
 const fixture={open:async()=>third,identity,assertIdentity:(before,after)=>assert.deepEqual(after,before),frame:async()=>{},async setLayout(value){actions.push('setLayout');m.tree=L.preset(value.length);m.slots=Object.fromEntries(value.map((record,index)=>['p'+(index+1),record.id]));render();}};
 const part={origin:'http://owned',inputs:[]},until=async(check,label)=>assert.equal(await check(),true,label);
 const args={ctx:{app:{getVersion:()=> version,focus(){}},win:{focus(){},webContents:{focus(){}},getContentBounds:()=>({x:0,y:0})},browser:{}},fixture,records,part,grid,click,nativeInput,source:'User32',until,js,
  inputProbe:require('./mouse-664-windows-retained-641-workspace-smoke.cjs').fixtures.inputProbe,
  async hit(selector){sourceNode=document.querySelector(selector);assert.ok(sourceNode,'The shipped room strip has no placed drag source: '+selector);sourceId=sourceNode.parentElement.dataset.tab;actions.push({hit:selector,placed:Room.partition(m,L,m.state.tabs).placed.map(row=>row.id)});return{x:500,y:20};},
  capture:async name=>{if(name==='insert-gap-held')assert.equal(down,true);return name;},stage:name=>{if(name==='blank-drag-setup')throw stop;},insertionMode,ownerScope};
 let error;try{
  if(caller65){
   const caller=fs.readFileSync(require.resolve('./mouse-665-windows-retained-641-workspace-smoke.cjs'),'utf8');
   const line=caller.split('\n').find(value=>value.includes("facts.stage='gap-insertion-and-empty-pane'"));
   const dispatch=line.match(/part\.layout=await (require\('\.\/mouse-641-layout-flow\.cjs'\)\(\{.+\}\));$/);assert.ok(dispatch,'Exact installed65 dispatch remains observable');
   const scope={...args,app:args.ctx.app,layoutStage:args.stage,startedAt:Date.now(),budgetMs:15000,theme:()=>assert.fail('Theme stage follows this tested insertion segment')};
   const keys=[...Object.keys(scope),'key'];
   await new Function(...keys,'require','process','return '+dispatch[1])(...keys.map(key=>scope[key]),name=>{assert.equal(name,'./mouse-641-layout-flow.cjs');return module.exports;},{platform});
  }else await module.exports(args);
 }catch(cause){error=cause;}
 return{actions,part,error,stop,model:m};
}
test('the Windows64 installed drag retains the native chooser placement so its source remains in the real room strip',async()=>{
 const f=await installedPlacedTabFlow();assert.equal(f.error,f.stop);
 const {empty,chooser,insertion}=f.part.layout;
 assert.deepEqual(f.actions.filter(row=>typeof row==='string'),['.pane[data-pane="p2"] .pane-address input','#footer-left [data-action="split-x"]','.pane[data-pane="p3"] [data-home-tab="c"]']);
 const order=value=>L.leaves(value.tree).map(id=>value.slots[id]||'');
 assert.deepEqual(order(empty.before),['a','b']);assert.deepEqual(order(empty.after),['a','b','']);assert.deepEqual(order(chooser.after),['a','b','c']);
 assert.deepEqual(f.actions.find(row=>row.hit)?.placed,['a','b','c']);assert.deepEqual(insertion.before,chooser.after);
 assert.equal(insertion.mode,'placed-tab-reorder');assert.deepEqual(insertion.beforeOrder,['a','b','c']);assert.deepEqual(insertion.afterOrder,['a','c','b']);
 assert.deepEqual(insertion.identitiesBefore.map(row=>row.id),['a','b','c']);assert.deepEqual(insertion.identitiesAfter,insertion.identitiesBefore);
 assert.equal(insertion.input.released,true);assert.equal(insertion.whileHeld.active,true);assert.ok(insertion.input.events.some(row=>row.type==='pointerdown'&&row.trusted&&row.matches));
 const caller=require('node:fs').readFileSync(require.resolve('./mouse-664-windows-retained-641-workspace-smoke.cjs'),'utf8');assert.match(caller,/insertionMode:'placed-tab-reorder'/);
});
test('the legacy fixture reset reproduces the missing drag source under the current placed-only room strip',async()=>{
 const f=await installedPlacedTabFlow({insertionMode:'unplaced-tab'});
 assert.match(f.error?.message||'',/no placed drag source/);assert.equal(f.part.layout.insertion,undefined);
 assert.equal(f.actions.includes('setLayout'),true);assert.equal(f.actions.some(row=>row.phase===0),false,'Missing targets never receive native down');
 assert.deepEqual(Room.partition(f.model,L,f.model.state.tabs).outside.map(row=>row.id),['c']);
});

test('the actual Windows65 installed caller reaches native split, chooser and held insertion with matching renderer ownership',async()=>{
 const f=await installedPlacedTabFlow({version:'6.0.65',caller65:true});assert.equal(f.error,f.stop);
 const {empty,chooser,insertion,owner}=f.part.layout;
 assert.deepEqual(owner,{platform:'win32',version:'6.0.65',renderer:{platform:'win32',version:'6.0.65'}});
 assert.deepEqual(L.leaves(empty.before.tree).map(id=>empty.before.slots[id]),['a','b']);
 assert.deepEqual(L.leaves(empty.after.tree).map(id=>empty.after.slots[id]),['a','b','']);
 assert.deepEqual(insertion.before,chooser.after);assert.deepEqual(insertion.beforeOrder,['a','b','c']);assert.deepEqual(insertion.afterOrder,['a','c','b']);
 assert.deepEqual(insertion.identitiesAfter,insertion.identitiesBefore);assert.equal(f.actions.includes('setLayout'),false);
 assert.equal(insertion.input.released,true);assert.equal(insertion.whileHeld.active,true);assert.ok(insertion.input.events.some(row=>row.type==='pointerdown'&&row.trusted&&row.matches));
});

test('the exact failed Source2 layout flow rejects its actual65 caller before any split or native input',async()=>{
 const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
 const flowSource=fs.readFileSync(path.join(__dirname,'../docs/desktop/evidence/mouse665-windows-source2-failure/layout-flow-original.cjs'),'utf8');
 assert.equal(crypto.createHash('sha256').update(flowSource).digest('hex'),'89b3ec1a6c681c78b936fe0b1f971dda67208260f1b3e4194e4df41360bf9ac2');
 const f=await installedPlacedTabFlow({version:'6.0.65',caller65:true,flowSource});
 assert.equal(f.error?.code,'ERR_ASSERTION');assert.equal(f.error.actual,'6.0.65');assert.equal(f.error.expected,'6.0.64');assert.deepEqual(f.actions,[]);assert.equal(f.part.layout,undefined);
});

test('current placed insertion rejects unscoped65, mismatched renderer and unsupported callers before touching layout',async()=>{
 for(const options of [
  {version:'6.0.65'},
  {version:'6.0.64',caller65:true},
  {version:'6.0.650',caller65:true},
  {platform:'darwin',version:'6.0.65',caller65:true},
  {version:'6.0.65',caller65:true,renderer:{platform:'win32',version:'6.0.64'}},
  {version:'6.0.65',caller65:true,renderer:{platform:'darwin',version:'6.0.65'}},
  {version:'6.0.65',caller65:true,renderer:{}},
  {version:'6.0.65',ownerScope:{platform:'win32',version:'6.0.64'}},
  {version:'6.0.64',ownerScope:false},
 ]){
  const f=await installedPlacedTabFlow(options);assert.equal(f.error?.code,'ERR_ASSERTION',JSON.stringify(options));assert.deepEqual(f.actions,[]);assert.equal(f.part.layout,undefined);
 }
});

const microtasks=()=>new Promise(resolve=>setImmediate(resolve));
const cachedFrame=url=>({url,capturedAt:123,src:'data:image/jpeg;base64,YQ=='});
for(const platform of ['darwin','win32']) test('late cached frames cannot repopulate a closed, navigated or privacy-cleared room drawer'+' · '+platform,async()=>{
 const requests=[],f=fixture({platform,requestThumbnail:async(action,args)=>{assert.equal(action,'room-thumbnail');const pending=deferred();requests.push({args,...pending});return pending.promise;}});
 await f.api.open();await microtasks();assert.equal(requests.length,1);
 const oldImage=f.panel.querySelector('.room-tab-image');f.api.close();await f.api.open();await microtasks();
 assert.equal(requests.length,2);const currentImage=f.panel.querySelector('.room-tab-image');
 requests[0].resolve(cachedFrame('https://outside.test'));await microtasks();
 assert.equal(oldImage.src,'');assert.equal(currentImage.src,'');
 requests[1].resolve(cachedFrame('https://outside.test'));await microtasks();
 assert.equal(currentImage.src,cachedFrame('').src);assert.equal(currentImage.hidden,false);
 f.m.state.tabs.find(tab=>tab.id==='outside').url='https://changed.test';f.api.sync();await microtasks();
 assert.equal(currentImage.src,'');assert.equal(requests.length,3);
 requests[2].resolve(cachedFrame('https://outside.test'));await microtasks();assert.equal(currentImage.src,'');
 f.api.setView('list');f.api.setView('grid');await microtasks();assert.equal(requests.length,4);
 f.clearPreviews();assert.equal(f.panel.open,false);requests[3].resolve(cachedFrame('https://changed.test'));await microtasks();
 assert.equal(currentImage.src,'');assert.equal(f.panel.querySelectorAll('.room-tab-image').length,0);assert.deepEqual(f.errors,[]);
});
for(const platform of ['darwin','win32']) test('list view reads no frames and tile requests remain bounded without changing room membership or placement'+' · '+platform,async()=>{
 const requests=[],f=fixture({platform,requestThumbnail:async(action,args)=>{const pending=deferred();requests.push({action,args,...pending});return pending.promise;}});
 for(let i=0;i<20;i++)f.m.state.tabs.push({id:'extra-'+i,lane:'main',url:'https://extra-'+i+'.test'});
 const before=structuredClone(f.m);f.api.setView('list');await f.api.open();await microtasks();
 assert.equal(requests.length,0);assert.equal(f.panel.querySelectorAll('.room-tab-row').length,21);
 assert.equal(f.panel.querySelector('#room-tabs-inside-label').textContent,'В комнате');
 assert.equal(f.panel.querySelector('#room-tabs-outside-label').textContent,'За комнатой');
 assert.equal(f.panel.querySelector('[data-room-tab-place]').textContent,'В комнату');
 f.api.setView('grid');await microtasks();assert.equal(requests.length,2);
 f.api.setView('list');requests[0].resolve(cachedFrame('https://outside.test'));requests[1].resolve(cachedFrame('https://extra-0.test'));await microtasks();
 assert.equal(requests.length,2);assert.equal(f.panel.querySelectorAll('.room-tab-image').every(image=>image.src===''),true);
 assert.deepEqual(f.m,before);f.api.close();assert.deepEqual(f.errors,[]);
});

function literalLocalePage({host,localeError,waitError}={}){
 const calls=[],model={locale:'ru',state:{tabs:[]}},integration={roomHost(operation,args){calls.push({operation,args:structuredClone(args)});return host();}};
 const context=vm.createContext({integration,MouseTest:{model,setLocale(locale){calls.push({locale});if(localeError)throw localeError;model.locale=locale;}}});
 const run=fn=>vm.runInContext('('+fn.toString()+')()',context);
 const page={
  async evaluate(fn){const value=run(fn);assert.ok(!value||typeof value.then!=='function','The driver must observe plain values rather than return an async task to CDP');return structuredClone(value);},
  async waitForFunction(fn,...options){
   assert.deepEqual(options,[],'The driver retains the page default timeout without overrides');if(waitError)throw waitError;
   for(let turn=0;turn<100;turn++){if(run(fn))return;await microtasks();}
   throw Error('Test fixture predicate did not settle');
  }
 };
 return{page,calls,model,integration};
}
test('locale fixture driver retains its pending host task and waits for the exact tab before changing locale once',async()=>{
 const gate=deferred(),f=literalLocalePage({host:()=>gate.promise}),action=prepareLiteralRoomLocale(f.page);
 await microtasks();assert.equal(f.integration.literalLocaleFixture.status,'pending');assert.equal(typeof f.integration.literalLocaleFixture.promise.then,'function');
 assert.deepEqual(f.calls,[{operation:'fixture-add',args:{id:'room-a-literal',title:'Настройки'}}]);assert.equal(f.model.locale,'ru');
 gate.resolve({id:'room-a-literal'});await microtasks();assert.equal(f.integration.literalLocaleFixture.status,'fulfilled');assert.equal(f.model.locale,'ru');
 f.model.state.tabs.push({id:'room-a-literal',title:'Wrong title'});await microtasks();assert.equal(f.model.locale,'ru');
 f.model.state.tabs[0].title='Настройки';await action;
 assert.deepEqual(f.calls,[{operation:'fixture-add',args:{id:'room-a-literal',title:'Настройки'}},{locale:'en'}]);
 assert.equal(f.model.locale,'en');assert.equal(f.integration.literalLocaleFixture,undefined);
});
test('locale fixture driver propagates a delayed host rejection without retrying or changing locale',async()=>{
 let reject;const pending=new Promise((resolve,no)=>{reject=no;}),failure=new Error('Owned host rejected fixture'),f=literalLocalePage({host:()=>pending});
 const action=prepareLiteralRoomLocale(f.page),rejected=assert.rejects(action,{name:failure.name,message:failure.message,stack:failure.stack});
 await microtasks();reject(failure);await rejected;
 assert.equal(f.calls.length,1);assert.equal(f.model.locale,'ru');assert.equal(f.integration.literalLocaleFixture.status,'rejected');
 assert.equal(f.integration.literalLocaleFixture.error.message,failure.message);
});
test('locale fixture driver propagates synchronous host and locale errors without retrying',async()=>{
 const hostError=new Error('Owned host threw'),host=literalLocalePage({host:()=>{throw hostError;}});
 await assert.rejects(prepareLiteralRoomLocale(host.page),{message:hostError.message,stack:hostError.stack});assert.equal(host.calls.length,1);assert.equal(host.model.locale,'ru');
 const localeError=new Error('Owned locale threw'),locale=literalLocalePage({host:()=>({id:'room-a-literal'}),localeError});
 locale.model.state.tabs.push({id:'room-a-literal',title:'Настройки'});
 await assert.rejects(prepareLiteralRoomLocale(locale.page),error=>error===localeError);
 assert.deepEqual(locale.calls,[{operation:'fixture-add',args:{id:'room-a-literal',title:'Настройки'}},{locale:'en'}]);assert.equal(locale.model.locale,'ru');
});
test('locale fixture driver cannot treat a pending task timeout or wrong host acknowledgement as success',async()=>{
 const waitError=new Error('page.waitForFunction: Timeout 20000ms exceeded.'),pending=literalLocalePage({host:()=>new Promise(()=>{}),waitError});
 await assert.rejects(prepareLiteralRoomLocale(pending.page),error=>error===waitError);assert.equal(pending.calls.length,1);assert.equal(pending.model.locale,'ru');assert.equal(pending.integration.literalLocaleFixture.status,'pending');
 const wrong=literalLocalePage({host:()=>({id:'another-tab'})});
 await assert.rejects(prepareLiteralRoomLocale(wrong.page),{name:'AssertionError'});assert.equal(wrong.calls.length,1);assert.equal(wrong.model.locale,'ru');
});


// This models the host/input boundary only. The drawer, its handlers, the saved
// preference reader and classic-window selection are the actual shipped code;
// User32 delivery, live webContents and rendered geometry remain native gates.
function currentRetainedRoomFixture({renderer={platform:'win32',version:'6.0.64'},afterOpen,afterClose}={}){
 const fs=require('node:fs'),route=require('./mouse-664-windows-retained-room-route.cjs'),document=createDOM();
 document.addEventListener=()=>{};document.defaultView={addEventListener(){}};
 const proto=Object.getPrototypeOf(document.body);
 proto.contains=function(node){for(let p=node;p;p=p.parentElement)if(p===this)return true;return false;};
 proto.remove=function(){if(this.parentElement){this.parentElement.children=this.parentElement.children.filter(node=>node!==this);this.parentElement=null;}};
 proto.insertBefore=function(node,anchor){node.remove?.();const index=anchor?this.children.indexOf(anchor):this.children.length;node.parentElement=this;this.children.splice(index<0?this.children.length:index,0,node);};
 proto.prepend=function(...nodes){for(const node of [...nodes].reverse())this.insertBefore(node,this.children[0]||null);};
 document.body.innerHTML='<button id="room-tabs-button"><span class="room-tabs-count"></span></button><div id="tabstrip"></div><div id="workspace"></div>';
 const m={...model(),mode:'custom',presetTabs:{1:['placed']},tabOrder:['side','outside','other','placed'],pinnedPanes:{p1:'placed'},classicTabId:'',switching:false,focusPane:'',focusAI:false,aiId:'side',aiSessions:{side:'owned'},aiOpen:true,aiWidth:360,aiPreviewRatio:.4,aiSites:[]};
 m.state.tabs.push({id:'other',lane:'main',url:'https://other.test'});m.state.tabs.find(tab=>tab.id==='outside').internal=true;
 const source=fs.readFileSync(require.resolve('./mouse/browser.js'),'utf8'),lines=source.split('\n'),calls=[],errors=[],N={...renderer,window:async()=>{throw Error('Unexpected fullscreen restoration');}};
 const prefsLine=lines.find(line=>line.startsWith(' const prefs=()=>')),classicLine=lines.find(line=>line.startsWith(' async function showClassic(')),visibleLine=lines.find(line=>line.startsWith('  const header=MouseTabOrder.headerTabs('));
 assert.ok(prefsLine&&classicLine&&visibleLine,'Actual browser preference, classic selection and tab-strip population functions exist');
 const context=vm.createContext({document,MouseNative:N,m,N,L,MouseRoomTabs:Room,roomTabsUI:true,MouseTabOrder:require('./mouse/mouse-613-ui.js'),tab:id=>m.state.tabs.find(tab=>tab.id===id),mainTabs:()=>m.state.tabs.filter(tab=>tab.lane!=='side'),renderTree(){},applySide(){},restorePane(){throw Error('Unexpected fullscreen restoration');}});
 vm.runInContext(source.match(/ async function rememberClassicPreview\(\)\{[\s\S]*?\n \}/)[0]+'\n'+prefsLine+'\n'+classicLine+'\nglobalThis.actualPrefs=prefs;globalThis.actualShowClassic=showClassic;',context);
 const visible=vm.runInContext('(()=>{'+visibleLine+';return visible;})()',context);
 document.querySelector('#tabstrip').innerHTML=visible.map(tab=>'<div class="tab-item" data-tab="'+tab.id+'"><button class="tab-title"></button></div>').join('');
 const api=Room.create({N,model:m,L,tabs:()=>m.state.tabs,document,favicon:()=>{const node=document.createElement('img');node.className='favicon';return node;},
  openTab:async(id,desk)=>{calls.push({action:'open',id,desk});if(desk===m.desktopId)await context.actualShowClassic(id);afterOpen?.({m,document});},
  closeTab:async(id,desk)=>{calls.push({action:'close',id,desk});assert.equal(desk,m.desktopId);m.switching=true;try{await Promise.resolve();m.state.tabs=m.state.tabs.filter(tab=>tab.id!==id);m.tabOrder=m.tabOrder.filter(value=>value!==id);if(m.classicTabId===id)m.classicTabId='';afterClose?.({m,document});}finally{m.switching=false;}},
  placeTab(){assert.fail('The native outside-window route cannot place a tab');},beforeOpen:async()=>{},layout(){},status:message=>errors.push(message)});
 context.MouseTest={model:m,roomTabsUI:api,prefs:context.actualPrefs};
 const js=async script=>structuredClone(vm.runInContext(script,context));
 const selectors=[],click=async selector=>{
  selectors.push(selector);const node=document.querySelector(selector);
  assert.ok(node?.isConnected,'A current visible native target must exist: '+selector);
  for(let own=node;own;own=own.parentElement)assert.equal(own.hidden,false,'The requested native target is exposed');
  assert.equal(node.disabled,false);assert.equal(typeof node.onclick,'function');
  await node.onclick();assert.deepEqual(errors,[]);
 };
 const until=async(predicate,label)=>{for(let turn=0;turn<30;turn++){if(await predicate())return;await Promise.resolve();}throw Error('Controlled room wait failed: '+label);};
 const controlsSource=fs.readFileSync(require.resolve('./mouse-632-controls-smoke.cjs'),'utf8');
 const runControlsRoute=async(nativeScope={platform:'win32',version:'6.0.64'},id='outside',actualSource=controlsSource)=>{
  const marker=actualSource.indexOf('//641 keeps New Tab outside the saved grid.'),end=actualSource.indexOf("  await until(()=>js(",marker),start=actualSource.indexOf('\n  ',actualSource.indexOf('// through',marker));
  assert.ok(marker>=0&&start>marker&&end>start,'Installed return route has a bounded extraction');
  const body=actualSource.slice(start,end);
  const run=vm.runInNewContext('(async()=>{let roomReturn;'+body+';return roomReturn;})',{roomRoute:route,nativeScope,startId:id,js,click,until});
  return run();
 };
 return{route,document,m,N,api,context,js,click,until,calls,selectors,errors,runControlsRoute,controlsSource};
}
test('Windows64 installed footer returns through the actual room drawer and preserves its saved grid',async()=>{
 const f=currentRetainedRoomFixture(),scope={platform:'win32',version:'6.0.64'};
 assert.equal(f.document.querySelector('#tabstrip .tab-item[data-tab="outside"] .tab-title'),null,'The actual current tab-strip partition excludes this new outside window');
 const row=await f.runControlsRoute();
 assert.equal(row.action,'open');assert.equal(row.id,'outside');assert.equal(f.m.classicTabId,'outside');
 assert.deepEqual(row.before.grid,row.after.grid);assert.deepEqual(row.before.ids,row.after.ids);assert.deepEqual(row.before.tabOrder,row.after.tabOrder);
 assert.deepEqual(f.selectors,['#room-tabs-button','#room-tabs-panel .room-tab-row[data-tab="outside"] [data-room-tab-open]']);
 assert.deepEqual(f.calls,[{action:'open',id:'outside',desk:'desk-3'}]);
 const closed=await f.route.currentRoomAction({...f,ownerScope:scope,id:'outside',action:'close'});
 assert.equal(closed.after.ids.includes('outside'),false);assert.deepEqual(closed.after.ids,closed.before.ids.filter(id=>id!=='outside'));assert.deepEqual(closed.after.grid,closed.before.grid);
 assert.deepEqual(f.selectors.slice(2),['#room-tabs-button','#room-tabs-panel .room-tab-row[data-tab="outside"] [data-room-tab-close]','#room-tabs-close']);
 assert.equal(f.document.querySelector('#room-tabs-panel').open,false);assert.equal(f.document.querySelector('#room-tabs-panel').hidden,true);assert.deepEqual(f.errors,[]);
 // The exact preserved noncurrent branch still uses its historical tab strip.
 const old=f.controlsSource.replace(/if\(nativeScope\.platform==='win32'&&nativeScope\.version==='6\.0\.65'\)roomReturn=await roomRoute\.openRetainedRoomTab\([^;\n]+\);\s*else /,'').replace(/if\(roomRoute\.isCurrentRoomOwner\(nativeScope\)\)roomReturn=await roomRoute\.currentRoomAction\([^;\n]+\);\s*else /,'');
 const counter=currentRetainedRoomFixture();
 await assert.rejects(counter.runControlsRoute(scope,'outside',old),/A current visible native target must exist: #tabstrip/);
 assert.deepEqual(counter.calls,[]);assert.equal(counter.m.classicTabId,'');
});
test('Windows65 retained footer reopens an automatically placed start tab through its actual header',async()=>{
 const scope={platform:'win32',version:'6.0.65'},f=currentRetainedRoomFixture({renderer:scope}),route=require('./mouse-665-windows-retained-room-route.cjs');
 const button=f.document.querySelector('#tabstrip .tab-item[data-tab="placed"] .tab-title');assert.ok(button);
 button.onclick=()=>f.context.actualShowClassic('placed');
 const before=structuredClone(await f.js('('+route.readCurrentRoomState.toString()+')('+JSON.stringify(scope)+')'));
 const row=await route.openRetainedRoomTab({...f,ownerScope:scope,id:'placed'});
 assert.equal(row.route,'placed-header');assert.equal(row.id,'placed');assert.equal(f.m.classicTabId,'placed');
 assert.deepEqual(row.before.grid,before.grid);assert.deepEqual(row.after.grid,before.grid);assert.deepEqual(row.after.ids,before.ids);
 assert.deepEqual(row.selectors,['#tabstrip .tab-item[data-tab="placed"] .tab-title']);assert.deepEqual(f.selectors,row.selectors);
 await assert.rejects(()=>route.currentRoomAction({...f,ownerScope:scope,id:'placed',action:'open'}),/actually outside/,'The original outside-only action remains strict');
 await assert.rejects(()=>route.openRetainedRoomTab({...f,ownerScope:scope,id:'missing'}),/actually placed or outside/);
 const changed=currentRetainedRoomFixture({renderer:scope});changed.document.querySelector('#tabstrip .tab-item[data-tab="placed"] .tab-title').onclick=async()=>{await changed.context.actualShowClassic('placed');changed.m.slots.p1='other';};
 await assert.rejects(()=>route.openRetainedRoomTab({...changed,ownerScope:scope,id:'placed'}),/saved grid/);
});
test('Windows64 retained room route refuses foreign scope, missing controls and unrelated state changes',async()=>{
 const scope={platform:'win32',version:'6.0.64'};
 for(const renderer of [{platform:'darwin',version:'6.0.64'},{platform:'win32',version:'6.0.63'},{platform:'win32',version:'6.0.640'},{}]){
  const f=currentRetainedRoomFixture({renderer});await assert.rejects(f.runControlsRoute(),/renderer does not match/);assert.deepEqual(f.selectors,[]);
 }
 for(const change of [
  f=>{f.m.state.desktopId='another-desk';},
  f=>{f.m.switching=true;},
  f=>{f.m.state.tabs=f.m.state.tabs.filter(tab=>tab.id!=='outside');},
  f=>{f.m.slots.p1='outside';},
  f=>{f.context.MouseTest.roomTabsUI=null;},
  f=>{f.document.querySelector('#room-tabs-button').remove();}
 ]){
  const f=currentRetainedRoomFixture();change(f);await assert.rejects(f.runControlsRoute());assert.deepEqual(f.selectors,[]);
 }
 for(const mutate of [
  ({m})=>{m.tree=L.preset(2);},
  ({m})=>{m.slots.p1='other';},
  ({m})=>{m.pinnedPanes={};},
  ({m})=>{m.tabOrder.reverse();},
  ({m})=>{m.state.tabs=m.state.tabs.filter(tab=>tab.id!=='other');},
  ({m})=>{m.classicTabId='other';}
 ]){
  const f=currentRetainedRoomFixture({afterOpen:mutate});await assert.rejects(f.runControlsRoute());assert.equal(f.calls.length,1);
 }
 const extraClose=currentRetainedRoomFixture({afterClose:({m})=>{m.state.tabs=m.state.tabs.filter(tab=>tab.id!=='other');}});
 await assert.rejects(extraClose.route.currentRoomAction({...extraClose,ownerScope:scope,id:'outside',action:'close'}),/Only the requested outside window may close/);
 assert.deepEqual(extraClose.calls,[{action:'close',id:'outside',desk:'desk-3'}]);
});
test('the installed native app selects the current room contract without a renderer fallback',()=>{
 const route=require('./mouse-664-windows-retained-room-route.cjs'),app={getVersion:()=> '6.0.64'};
 assert.deepEqual(route.nativeOwnerScope(app,'win32',{platform:'win32',version:'6.0.64'}),{platform:'win32',version:'6.0.64'});
 for(const provided of [{platform:'darwin',version:'6.0.64'},{platform:'win32',version:'6.0.63'},{platform:'win32'},null])
  assert.throws(()=>route.nativeOwnerScope(app,'win32',provided),/supplied room owner/);
 assert.throws(()=>route.nativeOwnerScope(null,'win32'),/actual installed app/);
 for(const scope of [{platform:'darwin',version:'6.0.64'},{platform:'linux',version:'6.0.64'},{platform:'win32',version:'6.0.63'},{}])assert.equal(route.isCurrentRoomOwner(scope),false);
 assert.equal(route.isCurrentRoomOwner(route.nativeOwnerScope(app,'win32')),true);
});

test('Windows installed drawer readback records actual computed paint and unsupported prefixed properties without normalizing them',()=>{
 for(const color of ['rgb(255, 255, 255)','rgb(25, 33, 46)','rgb(34, 42, 61)'])for(const prefixed of [false,true]){
  const f=windowsDrawerSurfaceFixture({color,prefixed}),row=f.api.drawerReadback();f.api.assertDrawer(row,f.expectedIds);
  assert.equal(row.surface.backgroundColor,color);assert.equal(row.surface.webkitBackdropFilterSupported,prefixed);assert.equal(row.surface.webkitBackdropFilter,prefixed?'none':'');assert.deepEqual(f.reads,['panel','list',...f.controls.map((_,i)=>'control-'+i)]);assert.equal(row.controls.items.length,3+3*12);assert.equal(row.controls.items.at(-3).rowId,'11');assert.equal(row.controls.items.at(-3).bounds.y,992,'Offscreen controls are observed too');
 }
 const entering=windowsDrawerSurfaceFixture({opacity:'0.25'}),row=entering.api.drawerReadback();entering.api.assertDrawer(row,entering.expectedIds);assert.equal(row.surface.opacity,'0.25','Passive paint proof preserves the existing opening animation');
});

test('Windows drawer control guard refuses the remaining generic button blur and incomplete or foreign control receipts',()=>{
 for(const options of [{controlBackdrop:'blur(14px) saturate(1.15)'},{prefixed:true,controlPrefixedValue:'blur(14px)'},{prefixed:false,controlPrefixedValue:'none'}]){const f=windowsDrawerSurfaceFixture(options);assert.throws(()=>f.api.assertDrawer(f.api.drawerReadback(),f.expectedIds));}
 const f=windowsDrawerSurfaceFixture(),original=f.api.drawerReadback();
 for(const change of [row=>delete row.controls,row=>row.controls.items.pop(),row=>row.controls.items[0].index=false,row=>row.controls.items[5].rowId='foreign',row=>row.controls.items[3].kind='close',row=>row.controls.webkitBackdropFilterSupported=0,row=>row.controls.items[3].bounds.right+=1,row=>row.controls.items[3].bounds.x=-10,row=>row.controls.items[5].bounds.y+=1,row=>{row.rows.pop();row.controls.items.splice(-3);},row=>{row.rows[0].id='foreign';for(const item of row.controls.items)if(item.rowId==='0')item.rowId='foreign';}]){const row=JSON.parse(JSON.stringify(original));change(row);assert.throws(()=>f.api.assertDrawer(row,f.expectedIds));}
});

test('Windows only opaque drawer and its controls override the shared button material',()=>{
 const fs=require('node:fs'),path=require('node:path'),css=fs.readFileSync(path.join(__dirname,'mouse/room-tabs.css'),'utf8'),shared=fs.readFileSync(path.join(__dirname,'mouse/mac-polish.css'),'utf8');
 const rule=css.match(/:root\[data-platform=win32\] #room-tabs-panel :is\(button,select\)\{([^}]+)\}/);assert.ok(rule);assert.equal(rule[1],'backdrop-filter:none;-webkit-backdrop-filter:none');
 const root=css.match(/:root\[data-platform=win32\] #room-tabs-panel\{([^}]+)\}/);assert.ok(root);assert.equal(root[1],'backdrop-filter:none;-webkit-backdrop-filter:none');
 assert.equal([...css.matchAll(/:root\[data-platform=win32\] #room-tabs-panel(?: :is\(button,select\))?\{([^}]+)\}/g)].length,2,'Exactly the Windows panel and its controls receive scoped overrides');
 assert.match(shared,/button,select\{[^}]*backdrop-filter:blur\(14px\) saturate\(1\.15\);-webkit-backdrop-filter:blur\(14px\) saturate\(1\.15\)/);assert.match(shared,/dialog\{[^}]*backdrop-filter:blur\(22px\) saturate\(1\.15\)/);
});

test('Windows existing renderer appearance probe observes every drawer control and retains the ordinary button material',async()=>{
 const fs=require('node:fs'),path=require('node:path'),source=fs.readFileSync(path.join(__dirname,'../tools/mouse-room-tabs-ui-check.cjs'),'utf8'),begin=source.indexOf('async function drawerSurfaceReadback(page,expectedIds){'),end=source.indexOf('\nasync function drawerScrollReadback',begin);assert.ok(begin>=0&&end>begin);const expectedIds=Array.from({length:12},(_,i)=>String(i));
 for(const prefixed of [false,true]){const f=windowsDrawerSurfaceFixture({prefixed}),read=vm.runInNewContext(source.slice(begin,end)+'\ndrawerSurfaceReadback',{...f.environment,assert}),value=await read({evaluate:async fn=>fn()},expectedIds);assert.equal(value.controls.items.length,39);assert.equal(value.ordinaryButtonBackdrop,'blur(14px) saturate(1.15)');assert.equal(f.reads.filter(name=>name.startsWith('control-')).length,39);}
 for(const options of [{controlBackdrop:'blur(14px) saturate(1.15)'},{prefixed:0}]){const f=windowsDrawerSurfaceFixture(options),read=vm.runInNewContext(source.slice(begin,end)+'\ndrawerSurfaceReadback',{...f.environment,assert});await assert.rejects(()=>read({evaluate:async fn=>fn()},expectedIds));}
 const f=windowsDrawerSurfaceFixture(),read=vm.runInNewContext(source.slice(begin,end)+'\ndrawerSurfaceReadback',{...f.environment,assert});for(const ids of [[],expectedIds.slice(1),expectedIds.map(id=>id==='0'?'foreign':id)])await assert.rejects(()=>read({evaluate:async fn=>fn()},ids));
});

test('Windows installed drawer guard refuses the original generic dialog blur and altered opaque surface evidence',()=>{
 for(const options of [{backdrop:'blur(22px) saturate(1.15)'},{prefixed:true,prefixedValue:'blur(22px)'},{prefixed:false,prefixedValue:'none'},{prefixed:0},{color:'rgba(25, 33, 46, 0.9)'},{color:'rgb(256, 33, 46)'},{opacity:1},{opacity:''}]){
  const f=windowsDrawerSurfaceFixture(options);assert.throws(()=>f.api.assertDrawer(f.api.drawerReadback(),f.expectedIds));
 }
 const f=windowsDrawerSurfaceFixture(),row=f.api.drawerReadback();delete row.surface;assert.throws(()=>f.api.assertDrawer(row,f.expectedIds));
});

test('installed Windows drawer close waits for native teardown and the exact surviving renderer rows',async()=>{
 const fs=require('node:fs'),path=require('node:path'),source=fs.readFileSync(path.join(__dirname,'mouse-665-windows-fullscreen-smoke.cjs'),'utf8'),browserSource=fs.readFileSync(path.join(__dirname,'browser.cjs'),'utf8');
 const begin=source.indexOf('  const last=facts.sidebar.end.rows.at(-1),target=browser.get(last.id)'),end=source.indexOf('\n  for(const [id,old]of originalPages)',begin);assert.ok(begin>=0&&end>begin);
 const closeLine=browserSource.split('\n').find(line=>line.startsWith("   case 'close':{")),destroyLine=browserSource.split('\n').find(line=>line.startsWith(' destroy(t){'));assert.ok(closeLine&&destroyLine);
 for(const mode of ['released-view','delayed-destruction','missing-destruction','foreign-current-contents','still-listed','delayed-renderer','stale-renderer','foreign-renderer','reordered-renderer']){
  let destroyed=false,released=false,closeCalls=0,clicks=0,polls=0,reads=0;const calls=[],keys=[],foreign={id:108,isDestroyed:()=>true};
  const contents={id:107,isDestroyed:()=>destroyed,close(options){assert.deepEqual({...options},{waitForBeforeUnload:false});closeCalls++;released=true;destroyed=['released-view','still-listed','delayed-renderer','stale-renderer','foreign-renderer','reordered-renderer'].includes(mode);}};
  // Source19's actual post-close property access was undefined. Model that
  // native-view lifetime while keeping the original WebContents object alive.
  const view={get webContents(){return released?(mode==='foreign-current-contents'?foreign:undefined):contents;}},page={id:'outside-last',project:'owned',view};
  const kept=Array.from({length:11},(_,index)=>({id:index?'kept-'+index:'kept-account',project:'account',view:{webContents:{id:109+index,isDestroyed:()=>false,getURL:()=>'https://kept-'+index+'.test'}}}));
  const browser={tabs:new Map([[page.id,page],...kept.map(other=>[other.id,other])]),get(id){return this.tabs.get(id);},win:{contentView:{removeChildView(value){assert.equal(value,view);calls.push('detach');}}},layoutPages:new Set([page]),save(){calls.push('save');},emit(){calls.push('emit');},state(){return{ids:[...this.tabs.keys()]};}};
  browser.destroy=vm.runInNewContext('({'+destroyLine+'}).destroy');
  const close=vm.runInNewContext('(function(args){switch("close"){'+closeLine+'}})');
  const survivingIds=kept.map(other=>other.id),drawerExpectedIds=[...survivingIds,page.id],surface=windowsDrawerSurfaceFixture({rowIds:drawerExpectedIds,scrollTop:680});
  const facts={sidebar:{before:windowsDrawerSurfaceFixture({rowIds:drawerExpectedIds}).api.drawerReadback(),end:surface.api.drawerReadback()}},receipt={source:'fixture-boundary',selector:'.room-tab-row[data-tab="outside-last"] .room-tab-close'};
  let rendererIds=['delayed-renderer','stale-renderer'].includes(mode)?drawerExpectedIds:mode==='foreign-renderer'?[page.id,...survivingIds.slice(1)]:mode==='reordered-renderer'?[...survivingIds].reverse():survivingIds;
  const hundredIds=[...browser.tabs.keys()],hundredPages=new Map(kept.map(other=>[other.id,{page:other,wc:other.view.webContents,url:other.view.webContents.getURL(),epoch:0}]));
  const click=async selector=>{assert.equal(selector,receipt.selector);clicks++;close.call(browser,{id:page.id});if(mode==='still-listed')browser.tabs.set(page.id,page);return receipt;};
  const until=async(check,label,...options)=>{assert.equal(label,'only the native-clicked last outside tab closes');assert.deepEqual(options,[],'Keep the existing fixture deadline');for(let n=0;n<2;n++){polls++;if(await check())return;if(mode==='delayed-destruction')destroyed=true;if(mode==='delayed-renderer')rendererIds=survivingIds;}throw Error('fixture close remains incomplete');};
  // Execute the installed close path and actual drawer readback/assertions.
  // Native destruction can finish before renderer delivery; stale, foreign or
  // reordered cards must not pass just because their native target is gone.
  const js=async code=>{reads++;const renderer=windowsDrawerSurfaceFixture({rowIds:rendererIds,scrollTop:680});return vm.runInNewContext(code,renderer.environment);};
  const {drawerReadback,assertDrawer}=surface.api,press=async key=>keys.push(key),nativeIdentities=()=>[...browser.tabs.keys()];
  const run=vm.runInNewContext('(async()=>{'+source.slice(begin,end)+'})',{facts,browser,click,until,js,drawerReadback,assertDrawer,press,hundredIds,hundredPages,drawerExpectedIds,nativeIdentities,assert:{...assert,deepEqual:(a,b,message)=>assert.deepEqual(structuredClone(a),structuredClone(b),message)}});
  const passes=['released-view','delayed-destruction','delayed-renderer'].includes(mode);
  if(passes){await run();assert.deepEqual([...facts.sidebar.after.rows].map(row=>row.id),survivingIds);assert.equal(facts.sidebar.exactlyOneClosed,true);assert.deepEqual(keys,['ESC']);}
  else await assert.rejects(run,/fixture close remains incomplete/);
  assert.deepEqual({...facts.sidebar.closed},{id:page.id,webContentsId:107});assert.equal(facts.sidebar.closeInput,receipt);assert.equal(clicks,1);assert.equal(closeCalls,1);assert.deepEqual(calls,['detach','save','emit']);for(const other of kept)assert.equal(browser.tabs.get(other.id),other);assert.equal(browser.layoutPages.has(page),false);
  assert.equal(polls,mode==='released-view'?1:2);
  assert.equal(reads,['delayed-renderer','stale-renderer','foreign-renderer','reordered-renderer'].includes(mode)?2:passes?1:0);
 }
});

test('Windows drawer producer bridge carries actual host membership through all four surface observations',async()=>{
 const {drawerSurfaceReadback}=require('../tools/mouse-room-tabs-ui-check.cjs'),ids=['fixture-new-1','room-a-extra-1','room-a-extra-3'];
 for(const prefixed of [false,true]){
  const value=await windowsDrawerRendererFixture({prefixed});assert.deepEqual(value.membership.opened.outside,ids);assert.equal(value.membership.host.desktopId,'desk-3');assert.equal(value.summary.browser,'controlled Node fixture; no Chromium');assert.equal(value.summary.actualNative,false);
  for(const row of value.surfaces){assert.deepEqual(row.rowIds,ids);assert.equal(row.controls.items.length,12);assert.equal(row.ordinaryButtonBackdrop,'blur(14px) saturate(1.15)');assert.equal(row.webkitBackdropFilterSupported,prefixed);}
 }
 const page=f=>({evaluate:async fn=>JSON.parse(JSON.stringify(vm.runInNewContext('('+fn.toString()+')()',f.environment)))});
 for(const rowIds of [[],ids.slice(0,1),ids.slice().reverse(),['foreign',...ids.slice(1)]]){
  const f=windowsDrawerSurfaceFixture({rowIds});await assert.rejects(()=>drawerSurfaceReadback(page(f),ids),/Every outside tab/);
 }
});
