'use strict';
// Controlled N-API/Win32/acquisition boundaries, never native acceptance.
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {GlobalCapture}=require('./mouse-global-capture.cjs');
const {createWindowsCapturePriority}=require('./mouse-windows-capture-priority.cjs');
const {menuPixels,assertMenuState,menuChild}=require('./mouse-665-windows-native-menu-capture-smoke.cjs').fixtures;
const turn=()=>new Promise(setImmediate);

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
