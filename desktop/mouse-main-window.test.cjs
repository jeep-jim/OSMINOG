'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {createMainWindow,initialMacBounds}=require('./mouse-main-window.cjs');

function fixture({failView=false,failBounds=false}={}){
 const windows=[],views=[];
 class BaseWindow extends EventEmitter{
  constructor(options){
   super();windows.push(this);this.options=options;this.destroyed=false;
   this.size=[1200,794];this.position={x:4,y:7};this.boundsCalls=[];this.backgrounds=[options.backgroundColor];this.focusCalls=0;
   this.contentView={children:[],addChildView(view,index){
    const children=this.children,old=children.indexOf(view);
    if(old>=0)children.splice(old,1);
    children.splice(index===undefined?children.length:index,0,view);
   }};
  }
  isDestroyed(){return this.destroyed;}
  getContentSize(){return [...this.size];}
  getContentBounds(){return{x:this.position.x,y:this.position.y+22,width:this.size[0],height:this.size[1]};}
  getBounds(){return{...this.position,width:this.size[0],height:this.size[1]+22};}
  setBounds(bounds,...args){this.boundsCalls.push({bounds,args});this.position={x:bounds.x,y:bounds.y};this.size=[bounds.width,bounds.height-22];this.emit('resize');}
  getNativeWindowHandle(){return this.handle??=(Buffer.from('same native window'));}
  setBackgroundColor(color){this.backgrounds.push(color);return'native background';}
  focus(){this.focusCalls++;return'native focus';}
  close(){const event={defaultPrevented:false,preventDefault(){this.defaultPrevented=true;}};this.emit('close',event);if(!event.defaultPrevented)this.destroy();}
  destroy(){if(this.destroyed)return;this.destroyed=true;this.emit('closed');}
 }
 class WebContentsView{
  constructor(options){
   if(failView)throw Error('view creation failed');
   this.options=options;this.boundsWrites=[];this.backgrounds=[];views.push(this);
   const contents=this.webContents=new EventEmitter();
   contents.id=71;contents.destroyed=false;contents.calls=[];contents.closeCalls=[];contents.focusCalls=0;
   contents.isDestroyed=()=>contents.destroyed;
   contents.close=options=>{contents.closeCalls.push(options);contents.destroyed=true;contents.emit('destroyed');};
   contents.focus=()=>{contents.focusCalls++;};
   for(const method of ['loadURL','loadFile','reload','capturePage'])contents[method]=function(...args){
    assert.equal(this,contents);const result={method,args};this.calls.push(result);return result;
   };
  }
  setBounds(bounds){if(failBounds)throw Error('bounds failed');this.bounds={...bounds};this.boundsWrites.push({...bounds});}
  setBackgroundColor(color){this.backgrounds.push(color);}
 }
 const options={title:'Mouse',width:1440,height:960,minWidth:800,minHeight:600,show:false,frame:false,roundedCorners:false,backgroundColor:'#f3f5f9',webPreferences:{preload:'/owned/mouse-preload.cjs',additionalArguments:['--mouse-version=6.0.47'],nodeIntegration:false,contextIsolation:true,sandbox:true,webSecurity:true,webviewTag:false,partition:'persist:retained-profile'}};
 return{options,windows,views,BaseWindow,create:()=>createMainWindow({BaseWindow,WebContentsView},options)};
}

test('Mac shell has one stable owned WebContents with the same security/profile preferences and native window',()=>{
 const f=fixture(),before=structuredClone(f.options),win=f.create(),shell=f.views[0];
 assert.equal(f.windows.length,1);assert.equal(f.views.length,1);
 assert.equal(win.constructor,f.BaseWindow);assert.equal(win.constructor.name,'BaseWindow');
 assert.equal(win.webContents,shell.webContents);assert.equal(win.mouseShellView,shell);
 assert.deepEqual(shell.options.webPreferences,before.webPreferences);
 assert.deepEqual(f.options,before);assert.equal(Object.hasOwn(win.options,'webPreferences'),false);
 assert.equal(win.options.frame,false);assert.equal(win.options.roundedCorners,false);assert.equal(win.options.show,false);
 assert.throws(()=>{win.webContents={};},TypeError);assert.throws(()=>{win.mouseShellView={};},TypeError);
 assert.deepEqual(win.contentView.children,[shell]);
 assert.deepEqual(shell.bounds,{x:0,y:0,width:1200,height:794});
 assert.equal(win.getNativeWindowHandle(),win.getNativeWindowHandle());
 assert.equal(win.focus(),'native focus');assert.equal(win.focusCalls,1);assert.equal(win.webContents.focusCalls,0);
 assert.equal(Object.hasOwn(win,'focus'),false,'Native activation remains the real BaseWindow method');
});

test('content resize changes only the owned shell and preserves live guest bounds and overlay order',()=>{
 const f=fixture(),win=f.create(),shell=win.mouseShellView;
 const guestA={bounds:{x:0,y:68,width:600,height:698}},guestB={bounds:{x:600,y:68,width:600,height:698}};
 win.contentView.addChildView(guestA);win.contentView.addChildView(guestB);
 win.contentView.addChildView(shell); // The settings controller raises this same shell.
 const before=structuredClone([guestA,guestB]),identity=win.webContents;
 win.size=[1370,850];win.emit('resize');win.emit('resized');
 assert.deepEqual(shell.bounds,{x:0,y:0,width:1370,height:850});
 assert.equal(shell.boundsWrites.length,2,'Duplicate native resize notifications do not resize again');
 assert.deepEqual([guestA,guestB],before);assert.deepEqual(win.contentView.children,[guestA,guestB,shell]);
 assert.equal(win.webContents,identity);assert.deepEqual(identity.calls,[]);
 win.contentView.addChildView(shell,0);win.size=[900,640];win.emit('resized');
 assert.deepEqual(shell.bounds,{x:0,y:0,width:900,height:640});
 assert.deepEqual(win.contentView.children,[shell,guestA,guestB]);assert.deepEqual([guestA,guestB],before);
});

test('background and BrowserWindow shell aliases reach the same live shell with original arguments and return values',()=>{
 const f=fixture(),win=f.create(),shell=win.mouseShellView,contents=win.webContents;
 assert.deepEqual(shell.backgrounds,['#f3f5f9']);
 assert.equal(win.setBackgroundColor('#00000000'),'native background');win.setBackgroundColor('#10151e');
 assert.deepEqual(win.backgrounds,['#f3f5f9','#00000000','#10151e']);
 assert.deepEqual(shell.backgrounds,win.backgrounds);
 const cases=[['loadURL',['file:///owned/mouse/index.html',{extraHeaders:'X-Owned: 1'}]],['loadFile',['/owned/mouse/index.html',{query:{native:'true'}}]],['reload',[]],['capturePage',[{x:4,y:6,width:70,height:80},{stayHidden:true}]]];
 for(const [method,args]of cases){const result=win[method](...args);assert.equal(result,contents.calls.at(-1));assert.deepEqual(result,{method,args});}
 assert.equal(contents.calls.length,4);assert.equal(win.webContents,contents);
 const failure=Promise.reject(Error('navigation failed'));failure.catch(()=>{});
 contents.loadURL=()=>failure;assert.equal(win.loadURL('file:///missing'),failure,'Navigation rejection is preserved');
});

test('partial bounds preserve native position and unspecified dimensions while shell uses content geometry',()=>{
 const f=fixture(),win=f.create();
 win.setBounds({width:1000},true);
 assert.deepEqual(win.boundsCalls.at(-1),{bounds:{x:4,y:7,width:1000,height:816},args:[true]});
 assert.deepEqual(win.mouseShellView.bounds,{x:0,y:0,width:1000,height:794});
 win.setBounds({x:240,y:60});
 assert.deepEqual(win.boundsCalls.at(-1),{bounds:{x:240,y:60,width:1000,height:816},args:[]});
 assert.deepEqual(win.getContentBounds(),{x:240,y:82,width:1000,height:794});
 assert.equal(win.mouseShellView.boundsWrites.length,2,'Moving the native window does not resize the shell');
});

test('a cancelled close keeps the shell alive; completed native close releases it exactly once after the save barrier',()=>{
 const f=fixture(),win=f.create(),contents=win.webContents,shell=win.mouseShellView;
 const prevent=event=>event.preventDefault();win.on('close',prevent);
 win.close();assert.equal(win.isDestroyed(),false);assert.equal(contents.isDestroyed(),false);assert.deepEqual(contents.closeCalls,[]);
 win.removeListener('close',prevent);win.close();
 assert.equal(win.isDestroyed(),true);assert.equal(contents.isDestroyed(),true);
 assert.deepEqual(contents.closeCalls,[{waitForBeforeUnload:false}]);
 assert.equal(win.listenerCount('resize'),0);assert.equal(win.listenerCount('resized'),0);
 const writes=shell.boundsWrites.length;win.size=[500,500];win.emit('resize');win.emit('resized');win.emit('closed');
 assert.equal(shell.boundsWrites.length,writes);assert.equal(contents.closeCalls.length,1);
});

test('closing after an already destroyed shell neither closes it twice nor changes guest ownership',()=>{
 const f=fixture(),win=f.create(),contents=win.webContents,guest={closeCalls:0};win.contentView.addChildView(guest);
 contents.destroyed=true;win.close();
 assert.deepEqual(contents.closeCalls,[]);assert.equal(guest.closeCalls,0);
 assert.equal(win.listenerCount('resize'),0);assert.equal(win.listenerCount('resized'),0);
});

test('a failed window construction releases any shell and native window it already owns',()=>{
 const creation=fixture({failView:true});assert.throws(()=>creation.create(),/view creation failed/);
 assert.equal(creation.windows[0].isDestroyed(),true);assert.equal(creation.views.length,0);
 const sizing=fixture({failBounds:true});assert.throws(()=>sizing.create(),/bounds failed/);
 assert.equal(sizing.windows[0].isDestroyed(),true);
 assert.deepEqual(sizing.views[0].webContents.closeCalls,[{waitForBeforeUnload:false}]);
});

test('Mac constructor options fit the small work area before any later resizing',()=>{
 const work={x:0,y:30,width:1024,height:678},f=fixture();Object.assign(f.options,initialMacBounds(work));
 const original=structuredClone(f.options),win=f.create();
 assert.deepEqual(Object.fromEntries(['x','y','width','height','minWidth','minHeight'].map(key=>[key,win.options[key]])),
  {x:0,y:30,width:1024,height:678,minWidth:800,minHeight:600});
 assert.deepEqual(win.boundsCalls,[],'A fitted constructor does not resize a window after creation');
 assert.deepEqual(f.options,original);assert.deepEqual(win.mouseShellView.options.webPreferences,original.webPreferences);
});

test('Mac startup retains the established size on large displays and fits shifted or smaller work areas',()=>{
 const areas=[{x:0,y:30,width:2560,height:1370},{x:63,y:25,width:1857,height:1010},
  {x:-1024,y:30,width:1024,height:678},{x:10.25,y:30.5,width:1023.5,height:677.75},{x:0,y:30,width:640,height:450}];
 for(const area of areas){
  const before={...area},value=initialMacBounds(area);
  assert.deepEqual(area,before);assert.ok(Object.values(value).every(Number.isInteger));
  assert.ok(value.x>=area.x&&value.y>=area.y&&value.x+value.width<=area.x+area.width&&value.y+value.height<=area.y+area.height);
  assert.ok(value.minWidth<=value.width&&value.minHeight<=value.height);
  if(area.width>=1440&&area.height>=960){assert.equal(value.width,1440);assert.equal(value.height,960);assert.equal(value.minWidth,800);assert.equal(value.minHeight,600);}
 }
});

test('invalid Mac work areas fail before creating an unusable native frame',()=>{
 for(const work of [null,{}, {x:0,y:0,width:0,height:600},{x:0,y:0,width:800,height:Infinity},{x:NaN,y:0,width:800,height:600},{x:.5,y:.5,width:.1,height:.1}])
  assert.throws(()=>initialMacBounds(work),/usable Mac display/);
});
