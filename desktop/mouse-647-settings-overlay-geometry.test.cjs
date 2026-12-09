'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {nativePanelGeometry,panelHolePath,createMouseSettingsOverlay}=require('./mouse/settings-overlay.js');
const plain=value=>JSON.parse(JSON.stringify(value));
class View{
 constructor(){this.children=[];this.visible=false;this.bounds={};this.webContents={isDestroyed:()=>false};}
 addChildView(view){this.removeChildView(view);this.children.push(view);}
 removeChildView(view){this.children=this.children.filter(value=>value!==view);}
 setBounds(value){this.bounds={...value};}setVisible(value){this.visible=value;}getVisible(){return this.visible;}
 setBorderRadius(){}
}
const loaded={exports:{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'browser.cjs'),'utf8'),{module:loaded,exports:loaded.exports,require:id=>id==='electron'?{View,WebContentsView:View}:id.startsWith('node:')?require(id):{}});
function actualLayout(panel){
 const viewport={width:1000,height:760},view=new View(),page={id:'owned',project:'mouse',view,lane:'main',visible:false};let native=[];
 const browser=Object.assign(Object.create(loaded.exports.BrowserWorkspace.prototype),{project:'mouse',disposed:false,mouseRoundedPanes:true,
  win:{isDestroyed:()=>false,getContentSize:()=>[viewport.width,viewport.height],contentView:new View()},tabs:new Map([['owned',page]]),providers:new Map(),ai:page,mouseCornerMask:rects=>{native=plain(rects);}});
 const descriptor={id:'owned',roundBottom:12,...panel},before=plain(descriptor);browser.layout([descriptor]);
 assert.deepEqual(plain(descriptor),before,'Real native layout cannot mutate its renderer descriptor');
 const dom=nativePanelGeometry(descriptor,viewport);
 if(!page.visible){assert.equal(dom,null);return{dom,page,native};}
 // The native addon declines titlebar/small trims after BrowserWorkspace has
 // produced the actual clip. This is its documented native paint boundary.
 const painted=native.filter(rect=>rect.y>=20&&rect.width>=24&&rect.height>=24);
 assert.deepEqual(dom,{...plain(page.captureGeometry.clip),roundBottom:painted.length?12:0});
 return{dom,page,native};
}
test('DOM holes follow actual BrowserWorkspace endpoint snapping and top/side clips, including AI',()=>{
 for(const id of ['owned','ai']){
  const full=actualLayout({id,x:17.51,y:74.49,width:300.1,height:400.2});
  assert.deepEqual(full.dom,{x:18,y:74,width:300,height:401,roundBottom:12});
  const clipped=actualLayout({id,x:17.51,y:74.49,width:300.1,height:400.2,clip:{x:30.4,y:111.51,width:240.2,height:500}});
  assert.deepEqual(clipped.dom,{x:30,y:112,width:241,height:363,roundBottom:12});
  assert.deepEqual(plain(clipped.page.bounds),plain(full.page.bounds),'Clipping keeps the actual website viewport');
 }
});
test('bottom truncation, square panes and native minimum bounds use rectangular holes',()=>{
 const cases=[
  {x:0,y:74,width:597,height:686},
  {x:0,y:74,width:597,height:686,clip:{x:0,y:74,width:597,height:680}},
  {x:-20.49,y:74,width:620.1,height:700},
  {x:40,y:10,width:300,height:300},
  {x:40,y:20,width:23,height:100},
  {x:40,y:20,width:100,height:23},
  {x:40,y:20,width:24,height:24},
  {x:40,y:20,width:300,height:300,roundBottom:0},
  {x:40,y:20,width:300,height:300,roundBottom:'12'},
  {x:40,y:20,width:300,height:300,clip:{x:NaN,y:20,width:30,height:30}}
 ];
 assert.deepEqual(cases.map(panel=>actualLayout(panel).dom.roundBottom),[12,0,0,0,0,0,12,0,12,12]);
 for(const panel of [{x:1100,y:74,width:200,height:200},{x:0,y:74,width:0,height:200},{x:NaN,y:74,width:200,height:200},{x:0,y:74,width:200,height:200,clip:{x:0,y:74,width:0,height:100}}])assert.equal(actualLayout(panel).dom,null);
});
test('the hole has square top edges and exact 12px circular bottom arcs in workspace coordinates',()=>{
 const geometry=actualLayout({x:603,y:74,width:597,height:686}).dom;
 assert.equal(panelHolePath(geometry,{x:0,y:40}),'M603 34H1000V708A12 12 0 0 1 988 720H615A12 12 0 0 1 603 708Z');
 const square={...geometry,roundBottom:0};
 assert.equal(panelHolePath(square,{x:0,y:40}),'M603 34h397v686h-397Z');
});
test('the shipped overlay uses normalized holes without changing panel descriptors or the Flash rectangle',async()=>{
 const created=[],calls=[],classes=new Map(),workspace={getBoundingClientRect:()=>({x:0,y:40,width:1000,height:720}),prepend:node=>created.push(node)},flash={getBoundingClientRect:()=>({x:750.25,y:60.5,width:249.5,height:600.25})};
 const doc={defaultView:{innerWidth:1000,innerHeight:760},body:{classList:{toggle:(key,value)=>classes.set(key,value)}},createElement:()=>({style:{},setAttribute(){}}),querySelectorAll:()=>[],querySelector:selector=>selector==='#workspace'?workspace:selector==='#settings-button'?{getBoundingClientRect:()=>({x:950,y:900,width:30,height:30})}:selector==='#flash-native-slot'?flash:null};
 const model={settingsOpen:true,flashOpen:true,state:{tabs:[]}},overlay=createMouseSettingsOverlay({N:{settingsOverlay:async value=>{calls.push(value);return true;}},model,document:doc});
 const panels=[{id:'owned',x:0.4,y:74.4,width:597.1,height:685.5,roundBottom:12},{id:'empty',x:1001,y:80,width:100,height:100}],before=plain(panels);
 await overlay.sync(panels);
 assert.equal(created[0].style.clipPath,'path(evenodd, "M0 0H1000V720H0ZM0 34H598V708A12 12 0 0 1 586 720H12A12 12 0 0 1 0 708ZM750.25 20.5h249.5v600.25h-249.5Z")');
 assert.deepEqual(panels,before);assert.equal(classes.get('settings-overlay-open'),true);assert.equal(calls.at(-1).open,true);
 model.settingsOpen=false;await overlay.sync(panels);assert.equal(classes.get('settings-overlay-open'),false);assert.equal(calls.at(-1).open,false);
 const quick={x:610,y:400,width:375,height:310};
 await overlay.sync(panels,quick);
 assert.equal(classes.get('quick-overlay-open'),true);assert.equal(classes.get('settings-overlay-open'),false,'A quick panel must not enable the Settings scrim');
 assert.deepEqual(calls.at(-1),{open:true,passiveWheel:false,anchor:{x:797.5,y:555}});assert.deepEqual(panels,before);
 model.settingsOpen=true;await overlay.sync(panels);assert.equal(classes.get('quick-overlay-open'),false);assert.equal(classes.get('settings-overlay-open'),true);assert.equal(calls.at(-1).open,true,'Switching owners retains the existing shell composition');
 model.settingsOpen=false;await overlay.sync(panels);assert.equal(calls.at(-1).open,false);assert.equal(classes.get('quick-overlay-open'),false);
});

test('avatar preparation shares the actual page holes before showModal and restores the existing Settings owner',async()=>{
 const calls=[],classes=new Map(),underlay={style:{},setAttribute(){}},workspace={getBoundingClientRect:()=>({x:0,y:40,width:1000,height:720}),prepend:node=>assert.equal(node,underlay)};
 let avatar=false;
 const doc={defaultView:{innerWidth:1000,innerHeight:760},body:{classList:{toggle:(key,value)=>classes.set(key,value)}},createElement:()=>underlay,querySelectorAll:()=>[],querySelector:selector=>selector==='#workspace'?workspace:selector==='#settings-button'?{getBoundingClientRect:()=>({x:950,y:720,width:30,height:30})}:selector==='#mouse-avatar-picker[data-native-page-overlay]'&&avatar?{}:null};
 const model={settingsOpen:false,flashOpen:false,state:{tabs:[]}},overlay=createMouseSettingsOverlay({N:{settingsOverlay:async value=>{calls.push(value);return true;}},model,document:doc});
 const panels=[{id:'external',x:0,y:74,width:70,height:686,roundBottom:12},{id:'partial',x:76,y:74,width:924,height:686,roundBottom:12}],before=plain(panels);
 avatar=true;await overlay.sync(panels);const holes=underlay.style.clipPath;
 assert.equal(classes.get('avatar-overlay-open'),true);assert.equal(classes.get('settings-overlay-open'),false);assert.equal(calls.at(-1).open,true,'First-run avatar can raise the shell without opening Settings');
 assert.equal(holes,'path(evenodd, "M0 0H1000V720H0ZM0 34H70V708A12 12 0 0 1 58 720H12A12 12 0 0 1 0 708ZM76 34H1000V708A12 12 0 0 1 988 720H88A12 12 0 0 1 76 708Z")');
 model.settingsOpen=true;await overlay.sync(panels);assert.equal(underlay.style.clipPath,holes);assert.equal(classes.get('settings-overlay-open'),true);
 avatar=false;await overlay.sync(panels);assert.equal(classes.get('avatar-overlay-open'),false);assert.equal(classes.get('settings-overlay-open'),true);assert.equal(calls.at(-1).open,true,'Closing the picker leaves the original Settings composition open');assert.equal(underlay.style.clipPath,holes);
 model.settingsOpen=false;await overlay.sync(panels);assert.equal(calls.at(-1).open,false);assert.deepEqual(panels,before);
});

test('live Nora and held room peek reuse exact native page holes and restore the prior compositor owner',async()=>{
 const calls=[],classes=new Map(),underlay={style:{},setAttribute(){}},workspace={getBoundingClientRect:()=>({x:0,y:40,width:1000,height:720}),prepend:node=>assert.equal(node,underlay)};let nora=false;
 const doc={defaultView:{innerWidth:1000,innerHeight:760},body:{dataset:{},classList:{toggle:(key,value)=>classes.set(key,value)}},createElement:()=>underlay,querySelectorAll:()=>[],querySelector:selector=>selector==='#workspace'?workspace:selector==='#settings-button'?{getBoundingClientRect:()=>({x:950,y:720,width:30,height:30})}:selector==='#desktop-tray[data-native-page-overlay]'&&nora?{}:null};
 const panels=[{id:'first',x:0,y:74,width:498,height:686,roundBottom:12},{id:'second',x:504,y:74,width:496,height:686,roundBottom:12}],before=plain(panels),model={settingsOpen:false,flashOpen:false,state:{tabs:[]}};
 const overlay=createMouseSettingsOverlay({N:{settingsOverlay:async value=>{calls.push(value);return true;}},model,document:doc});
 nora=true;await overlay.sync(panels);assert.equal(classes.get('desktop-overlay-open'),true);assert.equal(calls.at(-1).open,true);const holes=underlay.style.clipPath;
 for(const panel of panels){const native=actualLayout({...panel,id:'owned'});assert.ok(native.page.visible);assert.ok(holes.includes(panelHolePath(native.dom,workspace.getBoundingClientRect())));}
 nora=false;doc.body.dataset.desktopGestureHeld='true';await overlay.sync(panels);assert.equal(underlay.style.clipPath,holes);assert.equal(calls.at(-1).open,true,'the held peek keeps identical native geometry');
 delete doc.body.dataset.desktopGestureHeld;await overlay.sync(panels);assert.equal(classes.get('desktop-overlay-open'),false);assert.equal(calls.at(-1).open,false);assert.deepEqual(panels,before);
 model.settingsOpen=true;await overlay.sync(panels);nora=true;await overlay.sync(panels);nora=false;await overlay.sync(panels);assert.equal(calls.at(-1).open,true,'closing Nora never releases a still-open Settings owner');
});

test('a held peek grants passive wheel scope only when no interactive overlay owns the shell',async()=>{
 const calls=[],underlay={style:{},setAttribute(){}},box={x:0,y:40,width:1000,height:720},workspace={getBoundingClientRect:()=>box,prepend(){}},owners=new Set();
 const doc={defaultView:{innerWidth:1000,innerHeight:760},body:{dataset:{desktopGestureHeld:'true'},classList:{toggle(){}}},createElement:()=>underlay,querySelectorAll:()=>[],querySelector:selector=>selector==='#workspace'?workspace:selector==='#settings-button'?{getBoundingClientRect:()=>({x:950,y:720,width:30,height:30})}:owners.has(selector)?{}:null};
 const model={settingsOpen:false,flashOpen:false,state:{tabs:[]}},overlay=createMouseSettingsOverlay({N:{settingsOverlay:async value=>calls.push(value)},model,document:doc});
 await overlay.sync();assert.equal(calls.at(-1).passiveWheel,true);
 model.settingsOpen=true;await overlay.sync();assert.equal(calls.at(-1).passiveWheel,false);model.settingsOpen=false;
 for(const selector of ['#mouse-avatar-picker[data-native-page-overlay]','#desktop-tray[data-native-page-overlay]']){owners.add(selector);await overlay.sync();assert.equal(calls.at(-1).passiveWheel,false,selector);owners.delete(selector);}
 await overlay.sync([],box);assert.equal(calls.at(-1).passiveWheel,false,'quick panels and sidebars remain interactive');
 delete doc.body.dataset.desktopGestureHeld;await overlay.sync();assert.equal(calls.at(-1).passiveWheel,false);assert.equal(calls.at(-1).open,false);
});
