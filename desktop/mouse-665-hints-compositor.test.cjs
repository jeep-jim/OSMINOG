'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{EventEmitter}=require('node:events');
const {createMouseSettingsOverlay,panelHolePath}=require('./mouse/settings-overlay.js');
const {install}=require('./mouse-settings-overlay.cjs');
const plain=value=>JSON.parse(JSON.stringify(value));
const rect=(x,y,width,height)=>({x,y,width,height,left:x,top:y,right:x+width,bottom:y+height});
const deferred=()=>{let resolve;const promise=new Promise(done=>{resolve=done;});return{promise,resolve};};

// Only Electron's OS View is doubled. The renderer layout, page layout, DOM
// compositor and main-process shell reorder are the actual shipped methods.
class View{
 constructor(){this.children=[];this.visible=false;this.bounds={};this.webContents=Object.assign(new EventEmitter(),{isDestroyed:()=>false});}
 addChildView(view,index){this.removeChildView(view);this.children.splice(index===undefined?this.children.length:index,0,view);}
 removeChildView(view){this.children=this.children.filter(item=>item!==view);}
 setBounds(bounds){this.bounds={...bounds};}getBounds(){return{...this.bounds};}
 setVisible(value){this.visible=value;}getVisible(){return this.visible;}
 setBorderRadius(){}setBackgroundColor(value){this.background=value;}
}
const nativeModule={exports:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'browser.cjs'),'utf8'),{module:nativeModule,exports:nativeModule.exports,require:id=>id==='electron'?{View,WebContentsView:View}:id.startsWith('node:')?require(id):{}});
const source=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8'),start=source.indexOf(' async function layoutNow(){'),end=source.indexOf('\n\n function restorePane()',start);
assert.ok(start>=0&&end>start,'The test executes the complete shipped layoutNow');
function fixture({platform='darwin',compositor=true,single=false}={}){
 const width=1024,height=677,root=new View(),shell=new View(),win=Object.assign(new EventEmitter(),{contentView:root,mouseShellView:shell,webContents:shell.webContents,isDestroyed:()=>false,getContentSize:()=>[width,height],setBackgroundColor:value=>shell.setBackgroundColor(value)});
 root.addChildView(shell);shell.setBounds({x:0,y:0,width,height});shell.setVisible(true);
 const tabs=new Map(),slots={},rects=single?[rect(0,74,1024,569)]:[rect(0,74,509,569),rect(515,74,509,569)];
 const panes=rects.map((bounds,index)=>{
  const id='page-'+index,view=new View(),attributes=new Map(),slot={getBoundingClientRect:()=>bounds,setAttribute:(name,value)=>attributes.set(name,value),removeAttribute:name=>attributes.delete(name),attributes};
  root.addChildView(view);tabs.set(id,{id,project:'mouse',view,lane:'main',visible:false});slots[id]=id;
  return{dataset:{pane:id},style:{getPropertyValue:()=> '12'},querySelector:()=>slot};
 });
 const browser=Object.assign(Object.create(nativeModule.exports.BrowserWorkspace.prototype),{win,project:'mouse',disposed:false,mouseRoundedPanes:true,tabs,providers:new Map()});
 const m={slots,state:{tabs:[...tabs.values()].map(page=>({id:page.id,internal:false}))}},classes=new Map(),created=[],handlers=new Map(),calls=[];
 const workspace={getBoundingClientRect:()=>rect(0,40,width,height-40),prepend:node=>created.push(node)},settingsButton={getBoundingClientRect:()=>rect(978,645,28,28)};
 const document={defaultView:{innerWidth:width,innerHeight:height},documentElement:{},body:{dataset:{},classList:{toggle:(name,value)=>classes.set(name,value),remove:(...names)=>names.forEach(name=>classes.delete(name))}},createElement:()=>({style:{},setAttribute(){}}),
  querySelector:selector=>selector==='#workspace'?workspace:selector==='#settings-button'?settingsButton:null,
  querySelectorAll:selector=>selector==='.pane'?panes:selector==='[data-settings-native-page]'?panes.map(pane=>pane.querySelector()).filter(slot=>slot.attributes.has('data-settings-native-page')):[]};
 const nativeOverlay=install({win,ipcMain:{handle:(name,handler)=>handlers.set(name,handler),removeHandler:name=>handlers.delete(name)},trusted:event=>assert.equal(event,win.webContents),activeBrowser:()=>browser});
 let hint=null,address=null,nextAck=null;
 const N={platform,browser:async(action,args)=>{assert.equal(action,'layout');browser.layout(args.panels);const ack=nextAck;nextAck=null;if(ack)await ack.promise;}};
 if(compositor)N.settingsOverlay=async value=>{calls.push(plain(value));return handlers.get('mouse:settings-overlay')(win.webContents,value);};
 const settingsOverlay=createMouseSettingsOverlay({N,model:m,document}),context={htmlFullscreen:false,m,N,document,settingsOverlay,MouseAppearance:{},progressUI:null,chromeControls:null,snapPaneLayout(){},overlays:{blocksPages:()=>false},desktopUI:null,roomTabsUI:null,zoomUI:null,toneUI:null,inputLanguageUI:null,notebookUI:null,flashUI:null,
  addressTools:{bounds:()=>address},browsing:{bounds:()=>hint},feedback:{bounds:()=>null},getComputedStyle:()=>({getPropertyValue:()=> '#43536b'}),$:()=>workspace,paneTabId:id=>slots[id],tab:id=>tabs.get(id)};
 const layout=vm.runInNewContext(source.slice(start,end)+'\nlayoutNow',context);
 return{layout,browser,win,root,shell,tabs,rects,panes,m,classes,calls,nativeOverlay,created,setHint:value=>{hint=value;},setAddress:value=>{address=value;},holdNextAck:()=>{const ack=deferred();nextAck=ack;return ack;}};
}
const hints=rect(8,75,501,61);
const pageState=f=>[...f.tabs.values()].map(page=>({page,view:page.view,contents:page.view.webContents,bounds:plain(page.bounds),viewport:plain(page.view.bounds)}));
function unchanged(f,before){
 for(const [index,page]of [...f.tabs.values()].entries()){
  const previous=before[index];assert.equal(page,previous.page);assert.equal(page.view,previous.view);assert.equal(page.view.webContents,previous.contents);
  assert.deepEqual(plain(page.bounds),previous.bounds,'The live guest keeps its original viewport');assert.deepEqual(plain(page.view.bounds),previous.viewport);
  assert.equal(page.visible,true);assert.equal(page.view.getVisible(),true);assert.deepEqual(plain(page.captureGeometry.clip),previous.bounds);
 }
}
test('Mac hints raise the existing shell over unchanged live native pages in single and split rooms',async()=>{
 for(const single of [false,true])for(const retainedClip of [false,true]){
  const f=fixture({single});await f.layout();
  if(retainedClip){const [page]=f.tabs.values();f.browser.layout([...f.tabs.values()].map(item=>({id:item.id,...plain(item.bounds),roundBottom:12,...(item===page?{clip:{...plain(item.bounds),y:136,height:507}}:{})})));await f.layout();}
  const before=pageState(f),model=plain(f.m),clip=[...f.tabs.values()].map(page=>page.clipView);
  f.setHint(hints);await f.layout();
  assert.equal(f.nativeOverlay.opened,true);assert.equal(f.root.children.at(-1),f.shell);assert.equal(f.classes.get('quick-overlay-open'),true);
  assert.deepEqual(f.calls.at(-1),{open:true,passiveWheel:false,anchor:{x:258.5,y:105.5}});unchanged(f,before);assert.deepEqual(f.m,model);
  for(const [index,page]of [...f.tabs.values()].entries()){
   assert.equal(page.clipView,clip[index],'Opening hints neither reparents nor recreates a page');
   assert.ok(f.created[0].style.clipPath.includes(panelHolePath({...plain(page.captureGeometry.clip),roundBottom:12},{x:0,y:40})));
   assert.equal(f.panes[index].querySelector().attributes.get('data-settings-native-page'),'true');
  }
  f.setHint(null);await f.layout();
  assert.equal(f.nativeOverlay.opened,false);assert.equal(f.root.children[0],f.shell);assert.equal(f.classes.get('quick-overlay-open'),false);unchanged(f,before);
  assert.ok(f.panes.every(pane=>!pane.querySelector().attributes.has('data-settings-native-page')));
 }
});
test('Windows, Linux and unavailable Mac compositor retain the original hint clip path',async()=>{
 for(const options of [{platform:'win32'},{platform:'linux',compositor:false},{platform:'darwin',compositor:false}]){
  const f=fixture(options);await f.layout();const before=pageState(f);f.setHint(hints);await f.layout();
  const [left,right]=f.tabs.values();assert.equal(f.nativeOverlay.opened,false);assert.deepEqual(f.calls,[]);assert.equal(f.root.children[0],f.shell);
  assert.deepEqual(plain(left.view.bounds),{x:0,y:-62,width:509,height:569});assert.deepEqual(plain(left.clipView.bounds),{x:0,y:136,width:509,height:507});
  assert.equal(right.clipView,undefined);assert.deepEqual(plain(right.view.bounds),before[1].viewport);
  f.setHint(null);await f.layout();for(const [index,page]of [...f.tabs.values()].entries()){assert.equal(page.view,before[index].view);assert.deepEqual(plain(page.bounds),before[index].bounds);assert.deepEqual(plain(page.captureGeometry.clip),before[index].bounds);}
 }
});
test('Windows address menus retain their existing compositor independently of the hint clip',async()=>{
 const f=fixture({platform:'win32'});await f.layout();const before=pageState(f);
 f.setAddress(rect(520,75,490,220));await f.layout();
 assert.equal(f.nativeOverlay.opened,true);assert.equal(f.root.children.at(-1),f.shell);
 assert.deepEqual(f.calls.at(-1),{open:true,passiveWheel:false,anchor:{x:765,y:185}});unchanged(f,before);
 f.setAddress(null);await f.layout();
 assert.equal(f.nativeOverlay.opened,false);assert.equal(f.root.children[0],f.shell);unchanged(f,before);
});
test('an older native layout ACK cannot raise hints after the current owner closes them',async()=>{
 for(const alreadyOpen of [false,true]){
  const f=fixture();await f.layout();if(alreadyOpen){f.setHint(hints);await f.layout();}
  const before=pageState(f),ack=f.holdNextAck();f.setHint(hints);const pending=f.layout();
  f.setHint(null);await f.layout();assert.equal(f.nativeOverlay.opened,false);const count=f.calls.length;
  ack.resolve();await pending;
  assert.equal(f.nativeOverlay.opened,false);assert.equal(f.root.children[0],f.shell);assert.equal(f.calls.length,count,'An obsolete hint rectangle issues no new open');unchanged(f,before);
 }
});
test('the shell uses current hint bounds after the native ACK and preserves a different open owner',async()=>{
 const f=fixture();await f.layout();const ack=f.holdNextAck();f.setHint(hints);const pending=f.layout();
 const moved=rect(520,75,490,101);f.setHint(moved);ack.resolve();await pending;
 assert.deepEqual(f.calls.at(-1),{open:true,passiveWheel:false,anchor:{x:765,y:125.5}});assert.equal(f.root.children.at(-1),f.shell);
 f.setHint(null);const address=rect(520,75,490,220);f.setAddress(address);await f.layout();
 assert.equal(f.nativeOverlay.opened,true);assert.deepEqual(f.calls.at(-1),{open:true,passiveWheel:false,anchor:{x:765,y:185}});
 f.setAddress(null);f.m.settingsOpen=true;await f.layout();assert.equal(f.nativeOverlay.opened,true);assert.equal(f.classes.get('settings-overlay-open'),true);
 f.m.settingsOpen=false;await f.layout();assert.equal(f.nativeOverlay.opened,false);
});
