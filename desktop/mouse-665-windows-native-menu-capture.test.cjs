'use strict';
// Controlled N-API/Win32/acquisition boundaries, never native acceptance.
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {GlobalCapture}=require('./mouse-global-capture.cjs');
const {createWindowsCapturePriority}=require('./mouse-windows-capture-priority.cjs');
const {menuPixels,assertMenuState,menuChild}=require('./mouse-665-windows-native-menu-capture-smoke.cjs').fixtures;
const turn=()=>new Promise(setImmediate);

// Execute the actual passive producer body with the two clock traces recorded
// by diagnostic48485431087. No global clock or production receipt is changed.
function clockProducerFixture(){
 const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require.resolve('./mouse-665-windows-native-menu-capture-smoke.cjs'),'utf8');
 const start=source.indexOf(' const oldPopup='),end=source.indexOf('\n globalCapture.acquire=',start);assert.ok(start>=0&&end>start);
 const clockLine=source.split('\n').find(line=>line.includes('const wallNow=()=>'))||'';
 let jsTime=1796883440558,nativeTime=1796883440564,nativeCompleted=0,observations=0,acquisitions=0;const menus=new Set();
 const win={getNativeWindowHandle:()=>Buffer.alloc(8),getContentBounds:()=>({x:0,y:0,width:1280,height:860})},owner={pid:7704,hwnd:'327894'};
 class Menu extends EventEmitter{constructor(){super();this.items=[{id:'mouse-context-layout-12',enabled:true,visible:true}];}popup(options){this.options=options;this.emit('menu-will-show');}closePopup(){this.emit('menu-will-close');this.options.callback?.();}}
 const state=()=>({source:'User32-WH_GETMESSAGE',installed:true,owned:true,pid:7704,windowNumber:327894,threadId:5360,currentThreadId:5360,menuCount:menus.size,captureWindow:721520,buttonRegion:true,screenAlreadyAllowed:true,shortcutEnabled:true,menuEpoch:1,menuBeganAt:1796883440564,pending:true,pendingSerial:1,delivered:1,deliveredAt:1796883442183});
 const napi={capturePriorityInstall(){},capturePriorityMenu(id,open){if(open)menus.add(id);else menus.delete(id);},capturePriorityState:state,capturePriorityClock:()=>nativeTime,capturePriorityFinish(){nativeCompleted=nativeTime;return{owned:true,completionAccepted:true};}};
 const priority=createWindowsCapturePriority({native:napi,Menu,window:win});priority.capturePriorityInstall(()=>{});
 const display={id:1,bounds:{x:0,y:0,width:1440,height:900},scaleFactor:1},bytes=Buffer.alloc(24);bytes.writeUInt32BE(1440,16);bytes.writeUInt32BE(900,20);
 const globalCapture={enabled:true,acquire:async()=>{acquisitions++;jsTime=1796883442466;nativeTime=1796883442471;return{kind:'screen',backend:'desktopCapturer',width:1440,height:900,base:'data:image/png;base64,'+bytes.toString('base64')};}};
 const observedState={hwnd:owner.hwnd,pid:owner.pid,menu:{capture:{hwnd:'721520'}}};
 const context={assert,Buffer,Menu,win,owner,priority,globalCapture,assertMenuState,Date:{now:()=>jsTime},screen:{dipToScreenRect:(_win,rect)=>({...rect})},menuChild:async(_action,request)=>{if(++observations===2){jsTime=1796883442636;nativeTime=1796883442641;}return{report:{request,state:observedState}};}};
 vm.runInNewContext(clockLine+'\n'+source.slice(start,end)+'\nglobalThis.producer={acquireMenu,setRow:value=>{row=value;}};',context,{filename:'actual Windows menu evidence producer',timeout:1000});
 const row={target:{physicalPoint:{x:1071,y:846}},menuState:null};context.producer.setRow(row);const menu=new Menu();menu.popup({window:win});row.menuState=state();
 return{row,acquire:async()=>{jsTime=1796883442178;nativeTime=1796883442183;return context.producer.acquireMenu(display,false,{preserveNativeMenu:true});},close:()=>{jsTime=1796883442637;nativeTime=1796883442641;priority.capturePriorityFinish(1,true);},nativeCompleted:()=>nativeCompleted,acquisitions:()=>acquisitions};
}

test('actual menu acquisition producer preserves delivery order with the recorded 5ms Date clock skew',async()=>{
 const f=clockProducerFixture(),value=await f.acquire();assert.equal(value.record.before.deliveredAt,1796883442183);
 assert.ok(value.record.before.deliveredAt<=value.record.startedAt,'The actual producer must not place acquisition before its delivered serial');assert.equal(value.record.startedAt,1796883442183);assert.equal(f.acquisitions(),1);
});

test('actual menu close producer preserves completion order with the recorded 4ms Date clock skew',async()=>{
 const f=clockProducerFixture();await f.acquire();f.close();assert.equal(f.nativeCompleted(),1796883442641);
 assert.ok(f.nativeCompleted()<=f.row.menu.closedAt,'The actual close listener must not precede the native completion that closed it');assert.equal(f.row.menu.closedAt,1796883442641);assert.equal(f.acquisitions(),1);
});

function captureFixture(){
 const events=[],menus=new Set();let callback,resolve,reject,owned=true;
 const main=new EventEmitter();Object.assign(main,{isDestroyed:()=>false,getNativeWindowHandle:()=>Buffer.alloc(8),webContents:{getZoomFactor:()=>1,send:(name,value)=>events.push({name,value})}});
 class Menu extends EventEmitter{
  popup(options){this.options=options;this.emit('menu-will-show');}
  closePopup(window){assert.equal(window,main);events.push({name:'menu-close'});this.emit('menu-will-close');this.options.callback?.();}
 }
 const napi={capturePriorityInstall(handle,fn){callback=fn;events.push({name:'native-install'});},capturePriorityMenu(id,open){if(open)menus.add(id);else menus.delete(id);},
  capturePriorityConfigure:()=>{},capturePriorityBusy:value=>events.push({name:'native-busy',value}),capturePriorityDispose:()=>{},
  capturePriorityState:()=>({owned,menuCount:menus.size,screenAlreadyAllowed:true,windowNumber:12,menuBeganAt:1000}),
  capturePriorityFinish(serial,captured){events.push({name:'finish',serial,captured});return{owned,completionAccepted:serial===1};}};
 const adapter=createWindowsCapturePriority({native:napi,Menu,window:main});
 const service=new GlobalCapture({electron:{screen:{getCursorScreenPoint:()=>({x:10,y:10}),getDisplayNearestPoint:()=>({id:1})},dialog:{showMessageBox:()=>assert.fail('Native source failure must not open a modal over its menu')}},app:{},mainWindow:main,store:{},trusted(){},entryDirectory:__dirname,test:true,platform:'win32'});
 service.registered=true;service.installNativePriority(adapter);
 service.acquire=async(_display,_choose,options)=>{events.push({name:'acquire',options});const frame=await new Promise((yes,no)=>{resolve=yes;reject=no;});events.push({name:'original-frame'});return frame;};
 service.openEditor=async()=>{events.push({name:'editor-open'});owned=false;service.editor={isDestroyed:()=>false,destroy(){}};};
 const menu=new Menu();menu.popup({window:main});
 return{service,events,menus,invoke:()=>callback({serial:1,owned:true,tracking:true}),resolve:()=>resolve({kind:'screen',backend:'desktopCapturer',base:'declared controlled frame'}),reject:()=>reject(Error('declared capture failure'))};
}

test('actual Windows adapter and GlobalCapture keep the native popup until its original acquisition resolves',async()=>{
 const f=captureFixture();assert.equal(f.events[0].name,'native-install');assert.equal(f.menus.size,1);f.invoke();await turn();
 assert.equal(f.service.busy,true);assert.equal(f.menus.size,1);assert.deepEqual(f.events.find(e=>e.name==='acquire').options,{preserveNativeMenu:true});
 assert.equal(f.events.some(e=>e.name==='menu-close'||e.name==='editor-open'),false);
 f.resolve();await turn();assert.equal(f.service.requests,1);assert.equal(f.service.busy,false);assert.equal(f.menus.size,0);
 const order=f.events.map(e=>e.name);assert.ok(order.indexOf('original-frame')<order.indexOf('menu-close'));assert.ok(order.indexOf('menu-close')<order.indexOf('editor-open'));
 assert.deepEqual(f.events.filter(e=>e.name==='finish'),[{name:'finish',serial:1,captured:true}]);
});

test('actual Windows native capture failure returns ownership to the unchanged menu and no editor',async()=>{
 const f=captureFixture();f.invoke();await turn();f.reject();await turn();
 assert.equal(f.service.busy,false);assert.equal(f.menus.size,1);assert.equal(f.service.editor,null);assert.equal(f.service.pending,null);
 assert.equal(f.events.some(e=>e.name==='menu-close'||e.name==='editor-open'),false);
 assert.deepEqual(f.events.filter(e=>e.name==='finish'),[{name:'finish',serial:1,captured:false}]);
 assert.ok(f.events.some(e=>e.name==='browser:error'&&e.value==='declared capture failure'));
});

test('a passive popup close listener precedes the actual production native-menu lifecycle callback',()=>{
 const events=[],window={getNativeWindowHandle:()=>Buffer.alloc(8)};let clock=1000;
 class Menu extends EventEmitter{
  popup(options){this.options=options;this.emit('menu-will-show');}
  closePopup(){this.emit('menu-will-close');this.options.callback?.();}
 }
 const native={capturePriorityInstall(){},capturePriorityState:()=>({}),capturePriorityMenu(_id,open){if(!open)events.push({name:'native-end',at:++clock});}};
 const adapter=createWindowsCapturePriority({native,Menu,window});adapter.capturePriorityInstall(()=>{});
 const previous=Menu.prototype.popup;
 Menu.prototype.popup=function(options){this.once('menu-will-close',()=>events.push({name:'passive-close',at:++clock}));return Reflect.apply(previous,this,[options]);};
 const menu=new Menu();menu.popup({window});menu.closePopup();events.push({name:'readback',at:++clock});
 assert.deepEqual(events,[{name:'passive-close',at:1001},{name:'native-end',at:1002},{name:'readback',at:1003}]);
 assert.ok(events[0].at<events[1].at,'The close-event timestamp is not an upper bound for the later native callback');
});

test('native menu pixels use measured physical bounds and unchanged stable-difference thresholds',()=>{
 const image=color=>({width:50,height:40,data:Buffer.from(Array.from({length:2000},()=>[...color,255]).flat())}),closed=image([10,20,30]),first=image([10,20,30]);
 const region={x:5,y:5,width:30,height:20};for(let y=5;y<25;y++)for(let x=5;x<35;x++){const i=(y*50+x)*4;first.data.set([70,100,130,255],i);}
 const second={...first,data:Buffer.from(first.data)},actual={...first,data:Buffer.from(first.data)},good=menuPixels(closed,first,second,actual,region);
 assert.equal(good.stable,600);assert.equal(good.missing,0);assert.equal(good.matched,true);assert.equal(good.differenceTolerance,8);assert.equal(good.frameTolerance,2);
 actual.data[(8*50+8)*4]+=3;assert.equal(menuPixels(closed,first,second,actual,region).matched,false);
 assert.equal(menuPixels(closed,first,second,closed,region).missing,600);
 assert.equal(menuPixels(closed,first,second,second,{...region,width:20}).matched,false);
 assert.throws(()=>menuPixels(closed,first,second,{...actual,width:40,height:50},region));
 assert.throws(()=>menuPixels(closed,first,second,second,{...region,x:-1}));
});

test('source-menu state binds the actual process UI thread HWND and unchanged menu epoch',()=>{
 const owner={pid:42,hwnd:'12'},state={source:'User32-WH_GETMESSAGE',installed:true,owned:true,pid:42,windowNumber:12,threadId:77,currentThreadId:77,menuCount:1,captureWindow:13,buttonRegion:true,screenAlreadyAllowed:true,shortcutEnabled:true,menuEpoch:3,menuBeganAt:1000};
 assert.equal(assertMenuState(state,owner),state);
 for(const [key,value]of [['pid',99],['windowNumber',13],['currentThreadId',78],['menuCount',0],['owned',false],['captureWindow',0],['buttonRegion',false],['source','DOM']])assert.throws(()=>assertMenuState({...state,[key]:value},owner));
 for(const key of ['captureWindow','menuEpoch','menuBeganAt'])assert.throws(()=>assertMenuState({...state,[key]:state[key]+1},owner,state));
});

test('native menu sidecar is invoked once with structured arguments and refuses mixed or failed output',async()=>{
 const runtime={platform:'win32',pid:42,argv:['--mouse-662-notebook-smoke'],env:{CI:'true',MOUSE_WINDOWS_TEST_PYTHON:'C:\\Python\\python.exe',MOUSE_665_MENU_CAPTURE_DRIVER:'C:\\source\\tools\\mouse665-windows-menu-capture.py'}},request={pid:42};let calls=0;
 const execFile=(exe,args,options,callback)=>{calls++;assert.equal(exe,runtime.env.MOUSE_WINDOWS_TEST_PYTHON);assert.deepEqual(args,[runtime.env.MOUSE_665_MENU_CAPTURE_DRIVER,'--input','shortcut',JSON.stringify(request)]);assert.equal(options.timeout,8000);assert.equal(options.shell,undefined);callback(null,'{"passed":true}\n','');};
 const row=await menuChild('shortcut',request,{runtime,execFile});assert.equal(calls,1);assert.deepEqual(row.report,{passed:true});assert.equal(row.raw.toString(),'{"passed":true}\n');
 for(const [error,stdout,stderr]of [[null,'{}\n{}\n',''],[null,'{}','unexpected'],[Error('exit 1'),'{"passed":false}\n','']])await assert.rejects(()=>menuChild('shortcut',request,{runtime,execFile:(_exe,_args,_options,done)=>done(error,stdout,stderr)}));
 await assert.rejects(()=>menuChild('shortcut',{pid:99},{runtime,execFile}));assert.equal(calls,1);
});
