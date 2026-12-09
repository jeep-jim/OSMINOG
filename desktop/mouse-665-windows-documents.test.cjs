'use strict';
// Portable refusal fixtures exercise the installed driver's guards. They are
// not presented as an actual Windows Explorer or installed viewer execution.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
const {configValid,nativeDropReady,IMAGES,DROPS}=require('./mouse-665-windows-documents-smoke.cjs').fixtures;
function fixture(){
 const source={sha:'a'.repeat(40),runId:'123',attempt:'1'},profile='C:\\ci\\Profile';
 const config={schema:1,version:'6.0.65',fixtureOnly:true,source,execution:{...source},profile,output:'C:\\ci\\evidence',driver:'C:\\ci\\evidence\\mouse665-windows-document-drop.ps1',driverSha256:'b'.repeat(64),powershell:'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',executable:'C:\\apps\\Mouse Browser.exe',explorerExecutable:'C:\\Windows\\explorer.exe',imageDirectory:'C:\\source\\tools\\fixtures',url:'http://127.0.0.1:12345/owned-profile',pageId:'owned',package:{name:'Mouse-Browser-6.0.65-Windows-x64.exe',size:123456789,sha256:'c'.repeat(64)}};
 const runtime={platform:'win32',arch:'x64',argv:['Mouse Browser.exe','--mouse-665-windows-documents-smoke'],env:{CI:'true',MOUSE_TEST_PROFILE:profile,GITHUB_SHA:source.sha,GITHUB_RUN_ID:source.runId,GITHUB_RUN_ATTEMPT:source.attempt}};
 const expected={pid:42,hwnd:100,executable:'C:\\apps\\Mouse Browser.exe',file:profile+'\\DropFiles-owned\\DropFiles-owned-01\\portrait.heic',original:{size:40499,sha256:'d'.repeat(64)},point:{x:1100,y:150}};
 const driver={schema:1,ok:true,fixtureOnly:true,source:'Windows Explorer',coordinateSpace:'physical-screen-pixels',startedAt:110,finishedAt:1000,deadlineUnixMs:30100,target:{pid:42,hwnd:100,executable:expected.executable,x:1100,y:150},
  file:{path:expected.file,name:'portrait.heic',size:40499,sha256:'d'.repeat(64),folderItems:1},
  explorer:{pid:57,hwnd:200,executable:'C:\\Windows\\explorer.exe',newWindow:true,selectedCount:1,selectedPath:expected.file,item:{processId:57,offscreen:false,enabled:true}},
  input:{backend:'User32',gesture:'one Explorer OLE drag',mouseDowns:1,mouseUps:1,pointerMoves:33,posted:2,mouseReleased:true,beforeInputRemaining:29000,targetBefore:100,targetBeforeRelease:100,to:expected.point,pointer:expected.point,path:Array.from({length:32},()=>expected.point)},ownedExplorerClosed:true,originalUnchanged:true};
 return{config,runtime,expected,driver};
}
test('documents keep the exact Windows installed flag, profile and source/execution boundary',()=>{
 const f=fixture();assert.equal(configValid(f.config,f.runtime),f.config);
 for(const mutate of [f=>f.runtime.platform='linux',f=>f.runtime.argv=['--mouse-662-documents-smoke'],f=>f.runtime.env.CI='false',f=>f.config.profile='C:\\another-profile',f=>f.config.execution.sha='e'.repeat(40),f=>f.config.driver='relative.ps1',f=>f.config.powershell='C:\\tool\\other.exe',f=>f.config.url='https://example.com/file']){
  const f=fixture();mutate(f);assert.throws(()=>configValid(f.config,f.runtime));
 }
});
test('Explorer acceptance needs the actual selected owned file, native complete gesture and released button',()=>{
 const f=fixture();assert.equal(nativeDropReady(f.driver,f.expected),true);
 for(const mutate of [v=>v.source='DOM',v=>v.target.pid=99,v=>v.target.hwnd=200,v=>v.file.path='C:\\foreign\\portrait.heic',v=>v.file.sha256='e'.repeat(64),v=>v.file.folderItems=2,
  v=>v.explorer.newWindow=false,v=>v.explorer.selectedCount=2,v=>v.explorer.selectedPath='C:\\foreign\\portrait.heic',v=>v.explorer.item.offscreen=true,v=>v.explorer.item.processId=99,
  v=>v.input.backend='WM_DROPFILES',v=>v.input.mouseDowns=2,v=>v.input.mouseUps=0,v=>v.input.mouseReleased=false,v=>v.input.targetBeforeRelease=999,v=>v.input.path.pop(),v=>v.input.pointer={x:1099,y:150},v=>v.input.beforeInputRemaining=6000,v=>v.finishedAt=30101,v=>v.emergencyRelease=true,v=>v.ownedExplorerClosed=false,v=>v.originalUnchanged=false,v=>v.error={message:'real failure'}]){
  const f=fixture();mutate(f.driver);assert.throws(()=>nativeDropReady(f.driver,f.expected));
 }
});
test('pinned image formats retain real dimensions and the six existing shell/guest viewers',()=>{
 assert.deepEqual(Object.keys(IMAGES),['portrait.png','landscape.png','oriented.jpg','portrait.tiff','portrait.heic']);
 assert.deepEqual(IMAGES['oriented.jpg'],[1920,1080,6,180,320]);assert.deepEqual(IMAGES['portrait.heic'],IMAGES['portrait.png']);
 assert.deepEqual(DROPS.map(row=>row[2]),['guest','shell','guest','shell','guest','shell']);
 const directory=path.join(__dirname,'../tools/fixtures/mouse664-windows-images'),manifest=JSON.parse(fs.readFileSync(path.join(directory,'documents-manifest.json'),'utf8'));
 assert.equal(manifest.fixtureOnly,true);assert.deepEqual(Object.keys(manifest.files),Object.keys(IMAGES));
 for(const [name,value]of Object.entries(manifest.files)){const raw=fs.readFileSync(path.join(directory,name));assert.equal(raw.length,value.size);assert.equal(require('node:crypto').createHash('sha256').update(raw).digest('hex'),value.sha256);assert.deepEqual([value.sourceWidth,value.sourceHeight,value.orientation],IMAGES[name].slice(0,3));}
});
test('the Windows PowerShell driver parses and its public native ABI compiles',{skip:process.platform!=='win32'},()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mouse64-documents-parser-'));
 try{
  const script=path.join(directory,'parse.ps1');fs.writeFileSync(script,[
   'param([string]$Source)',"$ErrorActionPreference='Stop'",'$tokens=$null;$errors=$null',
   '[System.Management.Automation.Language.Parser]::ParseFile($Source,[ref]$tokens,[ref]$errors) | Out-Null',
   'if($errors.Count){throw ($errors | Out-String)}','$text=[IO.File]::ReadAllText($Source)',
   '$match=[regex]::Match($text,"(?s)Add-Type -TypeDefinition @\'\\r?\\n(.*?)\\r?\\n\'@")',
   'if(-not $match.Success){throw "Native ABI body missing"}','Add-Type -TypeDefinition $match.Groups[1].Value',
   '[Console]::WriteLine("MOUSE_664_EXPLORER_DRIVER_COMPILES")'].join('\n'));
  const actual=cp.execFileSync(path.join(process.env.SystemRoot,'System32/WindowsPowerShell/v1.0/powershell.exe'),['-NoLogo','-NoProfile','-NonInteractive','-STA','-File',script,'-Source',path.join(__dirname,'../tools/mouse665-windows-document-drop.ps1')],{encoding:'utf8',timeout:30000});
  assert.ok(actual.split(/\r?\n/).includes('MOUSE_664_EXPLORER_DRIVER_COMPILES'));
 }finally{fs.rmSync(directory,{recursive:true,force:true});}
});


// Execute the installed room/document routes and the shipped room/arrangement
// controllers. Only geometry and OS delivery are modeled here; the installed
// Windows job must still supply actual User32 input, viewers and captures.
function documentRouteExports(source){
 const local={exports:{}},unavailable=()=>{throw Error('This portable route test cannot enter native viewer setup');};
 new Function('require','module','process',source)(name=>{
  if(name==='electron')return{webContents:{getAllWebContents:unavailable}};
  if(name==='./mouse-631-smoke-helpers.cjs')return{createFixture:unavailable,pageHTML:unavailable,bounded:unavailable,sleep:async()=>{}};
  if(name==='./mouse-665-windows-retained-632-native-sidebar.cjs')return{};
  if(name==='./mouse-document-fixtures.cjs')return{createFixtures:unavailable,hash:unavailable};
  return require(name);
 },local,process);
 return local.exports.fixtures;
}
async function documentRoomFixture(options={}){
 const vm=require('node:vm'),createDOM=require('./testfixtures/mouse-account-dom.cjs'),L=require('./mouse/layout.js'),Room=require('./mouse/room-tabs.js'),TabOrder=require('./mouse/mouse-613-ui.js'),route=require('./mouse-665-windows-retained-room-route.cjs');
 const source=fs.readFileSync(require.resolve('./mouse-665-windows-retained-632-documents-smoke.cjs'),'utf8'),api=documentRouteExports(source),document=createDOM(),events=new Map(),frames=[],actions=[],errors=[],nativeInputs=[];
 const prototype=Object.getPrototypeOf(document.body),rect=(x,y,width,height)=>({x,y,width,height,left:x,top:y,right:x+width,bottom:y+height});
 Object.defineProperty(prototype,'ownerDocument',{get:()=>document});
 Object.defineProperty(prototype,'classList',{get(){const node=this;return{contains:name=>node.className.split(/\s+/).includes(name),add(...names){node.className=[...new Set([...node.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove(...names){node.className=node.className.split(/\s+/).filter(name=>!names.includes(name)).join(' ');},toggle(name,force){const had=this.contains(name),on=force===undefined?!had:force;on?this.add(name):this.remove(name);return on;}};}});
 prototype.contains=function(node){for(let current=node;current;current=current.parentElement)if(current===this)return true;return false;};
 prototype.remove=function(){if(this.parentElement){this.parentElement.children=this.parentElement.children.filter(node=>node!==this);this.parentElement=null;}};
 prototype.insertBefore=function(node,anchor){node.remove?.();const index=anchor?this.children.indexOf(anchor):this.children.length;node.parentElement=this;this.children.splice(index<0?this.children.length:index,0,node);};
 prototype.prepend=function(...nodes){for(let i=nodes.length-1;i>=0;i--)this.insertBefore(nodes[i],this.children[0]||null);};
 prototype.before=function(node){this.parentElement.insertBefore(node,this);};
 prototype.matches=function(selector){if(selector.startsWith(':'))return false;return(this.parentElement||document.body).querySelectorAll(selector).includes(this);};
 prototype.getClientRects=function(){return this.hidden?[]:[this.getBoundingClientRect()];};
 prototype.setPointerCapture=function(id){document.captured=id;};prototype.hasPointerCapture=function(id){return document.captured===id;};prototype.releasePointerCapture=function(){document.captured=null;};
 prototype.scrollIntoView=function(){};prototype.blur=function(){if(document.activeElement===this)document.activeElement=null;};
 document.createElementNS=(_ns,tag)=>document.createElement(tag);
 document.addEventListener=(type,fn)=>{if(!events.has(type))events.set(type,[]);events.get(type).push(fn);};
 document.removeEventListener=(type,fn)=>{events.set(type,(events.get(type)||[]).filter(value=>value!==fn));};
 document.documentElement.dataset.mouseReady='true';document.hasFocus=()=>true;
 const style=node=>({display:node.hidden?'none':'block',visibility:'visible',pointerEvents:'auto',opacity:'1',overflowX:'visible',overflowY:'visible',position:'static',marginLeft:'0',marginRight:'0',paddingLeft:'0',paddingRight:'0',columnGap:'0'});
 document.defaultView={innerWidth:1200,innerHeight:800,getComputedStyle:style,addEventListener(){},removeEventListener(){}};
 const page=id=>({id,lane:'main',url:'https://owned/'+id,identity:{id,document:false}}),doc=id=>({id,lane:'main',url:'mouse-document://'+id,documentId:id,documentKind:'text',identity:{id,document:true}});
 const m={ready:true,desktopId:'desk-3',locale:'en',theme:'light',privateMode:false,tree:L.preset(2),slots:{p1:'a',p2:'b'},pinnedPanes:{},active:'p1',classicTabId:'',swapDrag:false,drag:false,switching:false,focusPane:'',focusAI:false,tabOrder:['a','b','pdf','word','sheet'],state:{desktopId:'desk-3',tabs:[page('a'),page('b'),doc('pdf'),doc('word'),doc('sheet')],desktops:null}};
 m.tree.ratio=.42;m.state.desktops={items:[{id:m.desktopId,name:'Owned room'}]};
 const baseline=structuredClone({tree:m.tree,slots:m.slots,active:m.active}),objects=new Map(m.state.tabs.map(row=>[row.id,row]));
 const prefs=()=>({desktopId:m.desktopId,tree:m.tree,slots:m.slots,pinnedPanes:m.pinnedPanes,active:m.active,tabOrder:m.tabOrder,aiOpen:false,aiWidth:360,aiId:'',aiSessions:{}});
 const html=fs.readFileSync(path.join(__dirname,'mouse/index.html'),'utf8'),template=/<template id="pane-template">([\s\S]*?)<\/template>/.exec(html),newTabTemplate=/<button id="new-tab"[\s\S]*?<\/button>/.exec(html);assert.ok(template);assert.ok(newTabTemplate);
 document.body.innerHTML='<div class="toolbar"><div id="tabstrip">'+newTabTemplate[0]+'</div><button id="room-tabs-button"><span class="room-tabs-count"></span></button></div><button id="return-to-grid"></button><div id="workspace"><div id="stage"></div></div>';
 const plus=document.querySelector('#new-tab');
 document.querySelector('#workspace').rect=rect(10,100,1000,660);document.querySelector('.toolbar').rect=rect(0,0,1200,40);document.querySelector('#tabstrip').rect=rect(10,0,1000,40);
 let room,arrangement,clock=1000,down=false,capturedSource=null,pointer={x:0,y:0},probeEvents=[];
 const hit=(x,y)=>{
  const inside=node=>{const r=node.getBoundingClientRect();return x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom;};
  if(!document.querySelector('#room-tabs-panel')?.hidden)return document.querySelector('#room-tabs-panel');
  if(options.coverSource&&m.classicTabId)return document.querySelector('.toolbar');
  const panes=[...document.querySelectorAll('#stage .pane')];
  for(const pane of panes){if(!inside(pane))continue;const icon=pane.querySelector('.pane-icon'),head=pane.querySelector('.pane-head');if(inside(icon))return options.interactiveSource?pane.querySelector('.pane-address input'):icon;if(inside(head))return head;return pane.querySelector('.page-slot');}
  return document.querySelectorAll('#tabstrip .tab-title').find(node=>inside(node))||document.body;
 };
 document.elementFromPoint=hit;
 function closeTab(id){
  actions.push({close:id});m.state.tabs=m.state.tabs.filter(row=>row.id!==id);m.tabOrder=m.tabOrder.filter(value=>value!==id);for(const pane of Object.keys(m.slots))if(m.slots[pane]===id)m.slots[pane]='';if(m.classicTabId===id)m.classicTabId='';render();
 }
 function renderTabs(){
  // The shipped renderer keeps this one button at the room boundary. Its
  // real arrangement controller measures the button when fitting the strip.
  const strip=document.querySelector('#tabstrip'),header=TabOrder.headerTabs(m,L,TabOrder.ordered(m.state.tabs,m.tabOrder),true),boundary=header.placedIds.length;strip.replaceChildren(plus);plus.rect=rect(20+boundary*210,5,28,28);
  for(const [index,row]of header.tabs.entries()){
   const x=20+index*210+(index>=boundary?28:0),item=document.createElement('div');item.className='tab-item';item.dataset.tab=row.id;item.title=row.id;item.innerHTML='<button class="tab-title"></button><button class="tab-close"></button>';const title=item.querySelector('.tab-title');title.textContent=row.id;title.rect=rect(x,5,180,28);item.rect=rect(x,5,200,28);item.querySelector('.tab-close').onclick=()=>closeTab(row.id);if(index<boundary)strip.insertBefore(item,plus);else strip.append(item);
  }
  room?.sync();
 }
 function render(){
  const stage=document.querySelector('#stage');stage.replaceChildren();
  const panes=m.classicTabId?[{id:'p0',x:0,y:0,width:1000,height:660}]:L.pixelLayout(m.tree,1000,660,6).panes;
  for(const row of panes){const holder=document.createElement('div');holder.innerHTML=template[1];const pane=holder.querySelector('.pane');pane.dataset.pane=row.id;pane.rect=rect(10+row.x,100+row.y,row.width,row.height);const head=pane.querySelector('.pane-head');head.rect=rect(pane.rect.x,pane.rect.y,pane.rect.width,28);pane.querySelector('.pane-icon').rect=rect(pane.rect.x+76,pane.rect.y+6,16,16);pane.querySelector('.pane-address input').rect=rect(pane.rect.x+120,pane.rect.y+4,100,20);pane.querySelector('.page-slot').rect=rect(pane.rect.x,pane.rect.y+28,pane.rect.width,pane.rect.height-28);stage.append(pane);
   const original=pane.getBoundingClientRect.bind(pane);pane.getBoundingClientRect=()=>{if(down&&!m.classicTabId)actions.push({measureTarget:row.id,held:m.swapDrag,classic:m.classicTabId});return original();};
  }
  renderTabs();arrangement?.refresh();
 }
 const N={platform:'win32',version:'6.0.65',test:true,window:async()=>assert.fail('No native window mode substitution'),desktops:async()=>({src:'',capturedAt:0,url:''})};
 const ctx=vm.createContext({document,window:document.defaultView,MouseLayout:L,MouseNative:{platform:options.rendererPlatform??'win32',version:Object.hasOwn(options,'rendererVersion')?options.rendererVersion:'6.0.65'},MouseTest:{model:m,prefs},m,N,
  tab:id=>m.state.tabs.find(row=>row.id===id),renderTree:render,applySide(){},restorePane(){assert.fail('No fullscreen fixture bypass');},performance:{now:()=>++clock},innerWidth:1200,innerHeight:800,getComputedStyle:style,
  requestAnimationFrame:fn=>{frames.push(fn);return frames.length;},cancelAnimationFrame(){},ResizeObserver:class{observe(){}disconnect(){}},MutationObserver:class{observe(){}disconnect(){}},setTimeout:()=>1,clearTimeout(){},console});
 const browserSource=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8'),functionLine=name=>{const line=browserSource.split('\n').find(line=>new RegExp('^ (?:async )?function '+name+'\\(').test(line));assert.ok(line,name);return line.trim();};
 vm.runInContext(browserSource.match(/ async function rememberClassicPreview\(\)\{[\s\S]*?\n \}/)[0]+';globalThis.__returnToGrid='+functionLine('returnToGrid')+';globalThis.__showClassic='+functionLine('showClassic')+';',ctx);
 const frame=async()=>{for(const fn of frames.splice(0))fn();await Promise.resolve();};
 const js=async script=>{const result=await vm.runInContext(script,ctx);return result===undefined?undefined:structuredClone(result);};
 const until=async(check,label)=>{for(let i=0;i<30;i++){if(await check())return true;await Promise.resolve();}throw Error('Portable document route wait refused: '+label);};
 room=Room.create({N,model:m,L,tabs:()=>m.state.tabs,document,favicon:()=>document.createElement('span'),openTab:async id=>{await ctx.__showClassic(id);if(options.changeGridOnOpen)m.slots.p1='word';},placeTab:()=>assert.fail('Room placement would change the saved pane count'),closeTab:async id=>closeTab(id),beforeOpen:async()=>{},layout(){},status:message=>errors.push(message)});
 ctx.MouseTest.roomTabsUI=room;
 vm.runInContext(fs.readFileSync(path.join(__dirname,'mouse/mouse-613-ui.js'),'utf8'),ctx);
 arrangement=ctx.createMouseArrangement({N,model:m,tabs:()=>m.state.tabs,renderTabs,renderTree:render,layout(){},save(){},hideHints(){},returnToGrid:()=>{actions.push({productionReturn:m.classicTabId,held:down});return ctx.__returnToGrid();},
  transfer:async args=>{actions.push({placement:structuredClone(args),held:down});assert.equal(args.sourceDesk,m.desktopId);assert.equal(args.desk,m.desktopId);Object.assign(m,L.place(m,args.id,args.placement.pane,args.placement.edge));m.classicTabId='';render();},error:message=>errors.push(message)});
 ctx.MouseTest.arrangement=arrangement;
 ctx.__mouse632DocumentInput={begin(){probeEvents=[];return{};},snapshot(){return{events:structuredClone(probeEvents)};}};
 const click=async selector=>{actions.push({click:selector});const node=document.querySelector(selector);assert.ok(node,'Missing owned native click target: '+selector);assert.equal(node.hidden,false);assert.equal(node.disabled,false);if(typeof node.onclick!=='function')assert.fail('Current native target lacks its production handler: '+selector);await node.onclick();await frame();};
 const emit=(type,target)=>{const event={type,target,button:0,buttons:down?1:0,pointerType:'mouse',pointerId:11,isPrimary:true,isTrusted:true,clientX:pointer.x,clientY:pointer.y,preventDefault(){},stopImmediatePropagation(){}};probeEvents.push({phase:'capture',type,trusted:!options.untrusted,x:pointer.x,y:pointer.y});for(const fn of events.get(type)||[])fn(event);};
 const native={testMouse(x,y,phase){
  pointer={x:x-4,y:y-6};actions.push({phase,point:{...pointer},classic:m.classicTabId,held:down});
  if(phase===0){assert.equal(down,false);down=true;capturedSource=hit(pointer.x,pointer.y);emit('pointerdown',capturedSource);}
  else if(phase===1){assert.equal(down,true);if(options.failMove)return false;emit('pointermove',capturedSource);}
  else{assert.equal(phase,2);assert.equal(down,true);down=false;emit('pointerup',capturedSource);}
  return true;
 }};
 const win={isFocused:()=>!options.unfocused,getContentBounds:()=>({x:4,y:6,width:1200,height:800})},ownerScope={platform:'win32',version:'6.0.65'},facts={nativeInputs};
 render();await frame();
 return{api,route,document,ctx,m,L,Room,js,click,until,frame,native,win,facts,ownerScope,baseline,objects,actions,errors,get down(){return down;},args(id,pane){return{ownerScope,id,pane,js,click,until,frame,native,win,facts,roomAction:route.currentRoomAction,delay:async()=>{}};}};
}
test('Windows65 documents use the actual outside-room close and held classic-header drag, then restore displaced pages',async()=>{
 const f=await documentRoomFixture(),before=structuredClone(f.baseline);
 const plus=f.document.querySelector('#new-tab'),strip=f.document.querySelector('#tabstrip');assert.equal(plus.dataset.action,'new-tab');assert.equal(plus.getBoundingClientRect().width,28);assert.equal(strip.style.width,'490px');assert.deepEqual(strip.children.map(node=>node.dataset.tab||node.id),['a','b','new-tab']);
 assert.equal(f.document.querySelector('#tabstrip .tab-item[data-tab="pdf"]'),null);
 await f.api.closeCurrentDocument(f.args('pdf','p1'));assert.equal(f.m.state.tabs.some(row=>row.id==='pdf'),false);assert.deepEqual({tree:f.m.tree,slots:f.m.slots,active:f.m.active},before);
 const word=await f.api.dragOutsideDocument(f.args('word','p1')),sheet=await f.api.dragOutsideDocument(f.args('sheet','p2'));
 assert.deepEqual(f.m.slots,{p1:'word',p2:'sheet'});assert.deepEqual(f.m.tree,before.tree);
 for(const row of [word,sheet]){assert.equal(row.released,true);assert.equal(row.held.drag,true);assert.equal(row.held.classicTabId,'');assert.ok(row.events.some(event=>event.type==='pointerdown'&&event.trusted));assert.ok(row.events.some(event=>event.type==='pointerup'&&event.trusted));}
 await f.api.closeCurrentDocument(f.args('word','p1'));await f.api.closeCurrentDocument(f.args('sheet','p2'));
 await f.api.dragOutsideDocument(f.args('a','p1'));await f.api.dragOutsideDocument(f.args('b','p2'));
 assert.deepEqual(f.m.tree,before.tree);assert.deepEqual(f.m.slots,before.slots);assert.deepEqual(f.m.state.tabs.map(row=>row.id),['a','b']);
 for(const row of f.m.state.tabs)assert.equal(row,f.objects.get(row.id),'The existing live tab object survives displacement and restoration');
 assert.equal(f.actions.filter(row=>row.productionReturn).length,4);assert.ok(f.actions.filter(row=>row.productionReturn).every(row=>row.held));
 assert.ok(f.actions.filter(row=>row.measureTarget).every(row=>row.held&&!row.classic),'Every destination measurement follows the actual return to grid while held');
 assert.equal(f.actions.filter(row=>row.phase===0).length,4);assert.equal(f.actions.filter(row=>row.phase===2).length,4);assert.equal(f.down,false);assert.deepEqual(f.errors,[]);
 assert.equal(f.document.querySelectorAll('#new-tab').length,1);assert.equal(f.document.querySelector('#new-tab'),plus);assert.deepEqual(strip.children.map(node=>node.dataset.tab||node.id),['a','b','new-tab']);
});
test('Windows65 document room routes refuse foreign scope, missing identity, covered headers and synthetic pointer receipts',async()=>{
 for(const [options,pattern]of [[{rendererPlatform:'darwin'},/exact Windows65 owner and renderer/],[{rendererVersion:'6.0.63'},/exact Windows65 owner and renderer/],[{rendererVersion:undefined},/exact Windows65 owner and renderer/],[{coverSource:true},/visible native drag target/],[{interactiveSource:true},/visible native drag target/],[{unfocused:true},/owned window focus/],[{changeGridOnOpen:true},/preserves the complete saved grid/]]){
  const f=await documentRoomFixture(options);await assert.rejects(f.api.dragOutsideDocument(f.args('word','p1')),pattern);assert.equal(f.actions.some(row=>row.phase===0),false,'A refused source never receives native down');assert.equal(f.down,false);
 }
 for(const [change,pattern]of [[f=>f.m.state.desktopId='foreign',/lost its live room tab/],[f=>f.m.state.tabs.find(row=>row.id==='word').lane='side',/lost its live room tab/],[f=>f.m.pinnedPanes.p1='a',/destination is not pinned/],[f=>f.m.state.tabs=f.m.state.tabs.filter(row=>row.id!=='word'),/lost its live room tab/],[f=>f.m.state.tabs.push({...f.m.state.tabs.find(row=>row.id==='word')}),/lost its live room tab/]]){
  const f=await documentRoomFixture();change(f);await assert.rejects(f.api.dragOutsideDocument(f.args('word','p1')),pattern);assert.equal(f.actions.some(row=>row.phase===0),false);
 }
 const untrusted=await documentRoomFixture({untrusted:true});await assert.rejects(untrusted.api.dragOutsideDocument(untrusted.args('word','p1')),/Actual trusted pointerdown/);assert.equal(untrusted.down,false);
 const refusedMove=await documentRoomFixture({failMove:true});await assert.rejects(refusedMove.api.dragOutsideDocument(refusedMove.args('word','p1')),error=>error.name==='AssertionError'&&error.actual===false&&error.expected===true);assert.equal(refusedMove.actions.filter(row=>row.phase===2).length,1);assert.equal(refusedMove.down,false);
});

const source23DocumentActivate="  async function activateTab(id,pane=baseline.active){\n   //641 top-tab clicks open a single-page view. Explicit placement uses the\n   // same native drag a user uses, retaining the two-document grid contract.\n   await returnToGrid();if(await js('MouseTest.model.slots['+JSON.stringify(pane)+']==='+JSON.stringify(id)))return;\n   const selector='#tabstrip .tab-item[data-tab=\"'+id+'\"] .tab-title';\n   await js('document.querySelector('+JSON.stringify(selector)+').scrollIntoView({block:\"nearest\",inline:\"nearest\"})');await frame();\n   const from=await js('('+nativeHitTarget.toString()+')(document.querySelector('+JSON.stringify(selector)+'))');assert.equal(from.ready,true);\n   const to=await js('(()=>{const r=document.querySelector('+JSON.stringify('.pane[data-pane=\"'+pane+'\"]')+').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()'),origin=win.getContentBounds();\n   const input={selector,action:'drag-tab-into-pane',pane,id,source:process.platform==='darwin'?'CGEvent':process.platform==='win32'?'User32':'XTest',from,to,origin};facts.nativeInputs.push(input);\n   assert.equal(native.testMouse(Math.round(origin.x+from.x),Math.round(origin.y+from.y),0),true);\n   try{for(let n=1;n<=10;n++){assert.equal(native.testMouse(Math.round(origin.x+from.x+(to.x-from.x)*n/10),Math.round(origin.y+from.y+(to.y-from.y)*n/10),1),true);await sleep(25);}}\n   finally{assert.equal(native.testMouse(Math.round(origin.x+to.x),Math.round(origin.y+to.y),2),true);}\n   await until(()=>js('!MouseTest.model.swapDrag&&MouseTest.model.slots['+JSON.stringify(pane)+']==='+JSON.stringify(id)),'native document tab is placed in '+pane);await frame();input.after=await js('MouseTest.prefs()');\n  }\n";
const source23DocumentClose="  async function close(id){await click('#tabstrip .tab-item[data-tab=\"'+id+'\"] .tab-close');await until(()=>!describe(id),'clean viewer closes without a prompt');ownedDocuments.delete(id);assert.equal(dialogCalls.message,0);}";

test('the exact Source23 top-strip routes refuse outside documents while the current route retains legacy code',async()=>{
 const f=await documentRoomFixture(),same=(value,expected)=>assert.equal(require('node:crypto').createHash('sha256').update(value).digest('hex'),expected);
 same(source23DocumentActivate,'825dc0792b4084c57cc35eeddc94f3393d5ef35772836e2eb3a7517f4840d18c');same(source23DocumentClose,'1c254020dbc833f75d1b1a701a4a26ea14a9a7c184c34eef1048bce6db655ea7');
 const nativeHitTarget=require('./mouse-smoke-hit-target.cjs').nativeHitTarget;
 const oldActivate=new Function('returnToGrid','js','frame','nativeHitTarget','win','facts','native','sleep','until','baseline','assert','process','return ('+source23DocumentActivate.trim()+');')(
  async()=>f.ctx.__returnToGrid(),f.js,f.frame,nativeHitTarget,f.win,f.facts,f.native,async()=>{},f.until,f.baseline,assert,process);
 const oldClose=new Function('click','until','describe','ownedDocuments','dialogCalls','assert','return ('+source23DocumentClose.trim()+');')(
  f.click,f.until,id=>f.m.state.tabs.find(row=>row.id===id),new Set(['pdf']),{message:0},assert);
 assert.equal(f.document.querySelector('#tabstrip .tab-item[data-tab="word"]'),null);
 await assert.rejects(oldActivate('word','p1'),error=>error.name==='TypeError'&&/scrollIntoView/.test(error.message));
 await assert.rejects(oldClose('pdf'),/Missing owned native click target: #tabstrip/);
 assert.equal(f.actions.some(row=>row.phase===0),false);assert.deepEqual(f.m.slots,f.baseline.slots);
 const current=fs.readFileSync(require.resolve('./mouse-665-windows-retained-632-documents-smoke.cjs'),'utf8'),start=current.indexOf('  async function activateTab('),end=current.indexOf('  async function restorePages(',start),installed=current.slice(start,end);
 const line=installed.split('\n').filter(value=>value.includes('return dragOutsideDocument('));assert.equal(line.length,1);
 assert.equal(installed.replace(line[0]+'\n',''),source23DocumentActivate,'Only the exact current outside route precedes the unchanged legacy drag');
 for(const ownerScope of [{platform:'darwin',version:'6.0.65'},{platform:'win32',version:'6.0.63'},{platform:'win32',version:'6.0.650'}]){
  assert.equal(f.route.isCurrentRoomOwner(ownerScope),false);
  const v=await documentRoomFixture(),actualClose=current.split('\n').find(line=>line.startsWith('  async function close(id)'));
  const legacyClose=new Function('isCurrentRoomOwner','ownerScope','facts','closeCurrentDocument','js','click','until','currentRoomAction','describe','ownedDocuments','dialogCalls','assert','return ('+actualClose.trim()+');')(
   f.route.isCurrentRoomOwner,ownerScope,v.facts,()=>assert.fail('The current route cannot run for a historical owner'),v.js,v.click,v.until,()=>assert.fail('No room substitution for legacy close'),id=>v.m.state.tabs.find(row=>row.id===id),new Set(['a']),{message:0},assert);
  await legacyClose('a');assert.deepEqual(v.actions.filter(row=>row.click).map(row=>row.click),['#tabstrip .tab-item[data-tab="a"] .tab-close']);assert.equal(v.m.state.tabs.some(row=>row.id==='a'),false);
 }
});

function documentContentsFixture(){
 const {EventEmitter}=require('node:events'),api=documentRouteExports(fs.readFileSync(require.resolve('./mouse-665-windows-retained-632-documents-smoke.cjs'),'utf8'));
 const app=new EventEmitter(),registry=new Set(),session={storagePath:'C:\\owned-fixture'},runtime={platform:'win32',arch:'x64',pid:42,env:{GITHUB_SHA:'a'.repeat(40),GITHUB_RUN_ID:'123',GITHUB_RUN_ATTEMPT:'1'}};
 let tick=0,readCount=0,readHook=null;app.getVersion=()=> '6.0.65';
 function make(id){const wc=new EventEmitter();Object.assign(wc,{id,session,dead:false,getType:()=> 'window',getURL:()=> 'https://owned.invalid/'+id,isDestroyed(){return this.dead;},destroy(){this.dead=true;registry.delete(this);this.emit('destroyed');}});registry.add(wc);return wc;}
 const shell=make(1),page=make(2),provider=make(3),unowned=make(9),win={webContents:shell},browser={tabs:new Map([['page',{id:'page',view:{webContents:page}}]]),providers:new Map([['provider',{id:'provider-tab',view:{webContents:provider}}]])};
 const webContents={getAllWebContents(){readCount++;readHook?.(readCount);return[...registry];}};
 const create=id=>{const wc=make(id);app.emit('web-contents-created',{},wc);return wc;};
 return{api,app,registry,shell,page,provider,unowned,win,browser,create,make,runtime,
  hook(fn){readHook=fn;},start(){return api.observeDocumentWebContents({app,webContents,win,browser,runtime,now:()=>++tick});}};
}

test('retained632 observes actual object ownership and permits only recorded pre-existing unowned retirement',()=>{
 for(const retire of [false,true]){
  const f=documentContentsFixture(),other=()=>{};f.app.on('web-contents-created',other);f.page.on('destroyed',other);
  const probe=f.start();if(retire)f.unowned.destroy();const value=probe.finish('two-panes');f.api.assertDocumentWebContents(value);
  assert.equal(value.created.length,0);assert.equal(value.retired.length,Number(retire));assert.equal(value.objectReferencesRetained,true);
  assert.deepEqual(value.before.owned,value.after.owned);assert.equal(value.after.registry.length,retire?3:4);
  if(retire){assert.equal(value.retired[0].contents.id,9);assert.deepEqual(value.retired[0].contents,value.before.registry.find(row=>row.id===9));}
  assert.equal(f.app.listenerCount('web-contents-created'),1);assert.equal(f.page.listenerCount('destroyed'),1);
  const saved=JSON.stringify(value);f.create(20).destroy();assert.equal(JSON.stringify(value),saved,'disposed observation excludes later fixture cleanup');
 }
});

test('retained632 observes transient creation during baseline, document work and final snapshot',()=>{
 for(const where of ['baseline','work','after']){
  const f=documentContentsFixture();if(where!=='work')f.hook(count=>{if(count===(where==='baseline'?1:2))f.create(20).destroy();});
  const probe=f.start();if(where==='work')f.create(20).destroy();const value=probe.finish('two-panes');
  assert.equal(value.created.length,1);assert.equal(value.retired.length,1);assert.deepEqual(value.after.registry.map(row=>row.id),value.before.registry.map(row=>row.id));
  assert.throws(()=>f.api.assertDocumentWebContents(value),/transient/);assert.equal(f.app.listenerCount('web-contents-created'),0);
 }
 const f=documentContentsFixture(),probe=f.start(),bad=f.make(20);bad.getType=()=>{throw Error('metadata unavailable');};
 assert.doesNotThrow(()=>f.app.emit('web-contents-created',{},bad),'diagnostic listeners cannot interrupt native creation');
 const value=probe.finish('two-panes');assert.ok(value.readErrors.some(error=>error.includes('metadata unavailable')));assert.throws(()=>f.api.assertDocumentWebContents(value));assert.equal(value.disposed,true);
});

test('retained632 rejects owned disappearance and same-ID replacements and disposes before error cleanup',()=>{
 const mutations=[f=>f.page.destroy(),f=>f.provider.destroy(),f=>f.shell.destroy(),f=>f.browser.tabs.delete('page'),
  f=>f.browser.tabs.set('page',{id:'page',view:{webContents:f.page}}),
  f=>{const old=f.page;f.browser.tabs.get('page').view.webContents=f.make(old.id);f.registry.delete(old);},
  f=>{f.win.webContents=f.make(f.shell.id);f.registry.delete(f.shell);}];
 for(const mutate of mutations){const f=documentContentsFixture(),probe=f.start();mutate(f);const value=probe.finish('two-panes');assert.throws(()=>f.api.assertDocumentWebContents(value));assert.equal(value.disposed,true);assert.equal(f.app.listenerCount('web-contents-created'),0);}
 const f=documentContentsFixture(),probe=f.start();f.unowned.destroy();const value=probe.finish('error');assert.equal(value.boundary,'error');assert.equal(value.retired.length,1);assert.throws(()=>f.api.assertDocumentWebContents(value));
 const saved=JSON.stringify(value);f.page.destroy();f.provider.destroy();assert.equal(JSON.stringify(probe.finish('error')),saved,'cleanup retirement never replaces the failed phase');
 for(const when of ['initial','finish']){
  const v=documentContentsFixture();let observed;
  if(when==='initial')Object.defineProperty(v.win,'webContents',{get(){throw Error('initial owner read failed');}});
  assert.doesNotThrow(()=>observed=v.start());
  if(when==='finish')v.shell.isDestroyed=()=>{throw Error('final owner read failed');};
  let raw;assert.doesNotThrow(()=>raw=observed.finish('error'));assert.equal(raw.disposed,true);assert.ok(raw.readErrors.length>0);assert.equal(v.app.listenerCount('web-contents-created'),0);assert.throws(()=>v.api.assertDocumentWebContents(raw));
 }
});
