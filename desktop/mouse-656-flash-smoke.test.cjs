'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {hiddenPaneState,assertUnissuedCaptureGrant,appendPixelObservation,pixelObservationBudget,sourceGeometryConsistent,peerPixelObservation,clickTargetReadback,nativeClickPoint,focusOwnedWindow,stableClickPreparation,observeOwnedFocus,observeClickTarget,recordClickConsole,indicatorLayoutReady}=require('./mouse-656-flash-smoke.cjs');
function fixture({clipped=false,laidOut=false}={}){
 const view={getBounds:()=>({x:0,y:0,width:1000,height:800}),getVisible:()=>false,webContents:{id:23,isDestroyed:()=>false}};
 const clip=clipped?{children:[view],getBounds:()=>({x:30,y:74,width:500,height:560}),getVisible:()=>false}:null;
 const page={id:'hidden-page',visible:false,view,...(clip?{clipView:clip}:{})},record={id:page.id,index:2,page},bank={active:'current',members:{[page.id]:'other'}};
 if(laidOut)page.bounds={x:clipped?30:0,y:clipped?74:0,width:1000,height:800};
 const context={browser:{get:id=>{assert.equal(id,page.id);return page;}},win:{contentView:{children:[clip||view]}},bank,desk:'other'};
 return{record,page,view,clip,context,read:()=>hiddenPaneState(record,context)};
}
test('a never-laid-out other-desk page proves native invisibility without invented layout bounds',()=>{
 const f=fixture(),row=f.read();assert.equal(f.page.bounds,undefined);assert.equal(row.bounds,null);assert.deepEqual(row.actualBounds,{x:0,y:0,width:1000,height:800});assert.equal(row.visible,false);assert.equal(row.cachedVisible,false);assert.equal(row.attached,true);assert.equal(row.desk,'other');
 for(const clipped of [false,true]){const laid=fixture({clipped,laidOut:true});assert.deepEqual(laid.read().actualBounds,laid.page.bounds);}
});
test('hidden proof refuses native visibility, stale flags, wrong desk, detached ownership and changed declared geometry',()=>{
 for(const mutate of [f=>{f.view.getVisible=()=>true;},f=>{f.page.visible=true;},f=>{f.context.bank.active='other';},f=>{f.context.bank.members[f.page.id]='wrong';},f=>{f.context.win.contentView.children=[];},f=>{f.context.browser.get=()=>({...f.page});},f=>{f.view.webContents.isDestroyed=()=>true;},f=>{f.page.bounds={x:0,y:0,width:999,height:800};}]){const f=fixture();mutate(f);assert.throws(f.read);}
 for(const mutate of [f=>{f.clip.getVisible=()=>true;},f=>{f.clip.children=[];}]){const f=fixture({clipped:true,laidOut:true});mutate(f);assert.throws(f.read);}
});
test('receiving-only acceptance requires an absent grant, not an issued, stopped or malformed capability',()=>{
 assertUnissuedCaptureGrant({closed:false,lastFrame:-Infinity});
 for(const grantId of [undefined,null,false,0,'','5'.repeat(32)])assert.throws(()=>assertUnissuedCaptureGrant({grantId}));
 assert.throws(()=>assertUnissuedCaptureGrant(Object.create({grantId:'5'.repeat(32)})));
 for(const home of [undefined,null,false])assert.throws(()=>assertUnissuedCaptureGrant(home));
});
function geometryFixture(rectangles){
 const panes=rectangles.map((bounds,index)=>({tabId:'page'+index,index,desk:'desk',webContentsId:index+2,zoom:1,bounds:{...bounds},clip:{...bounds},actualBounds:{...bounds},visible:true,parentVisible:true,cachedVisible:true,attached:true,childAttached:true,destroyed:false}));
 return{window:{visible:true,focused:true,minimized:false,zoom:1},browser:{desktopId:'desk',held:false,privateMode:false,disposed:false},homeShare:{active:true,allowed:true,snapshotEligible:true,snapshotPanes:panes.map(p=>({tabId:p.tabId,webContentsId:p.webContentsId,bounds:p.bounds,clip:p.clip}))},panes};
}
const fullRects=[{x:0,y:74,width:505,height:561},{x:511,y:74,width:505,height:561}],shortRects=[{x:0,y:74,width:295,height:561},{x:301,y:74,width:295,height:561}];
const shellFixture=rectangles=>({ready:true,flashOpen:false,privateMode:false,indicatorVisible:true,desktopId:'desk',panes:rectangles.map((bounds,index)=>({tabId:'page'+index,bounds}))});
const pageFixtures=rectangles=>rectangles.map(r=>({viewport:{width:r.width,height:r.height},regions:['a','b'].map(part=>({part,bounds:{x:40,y:78,width:180,height:34},rgb:[40,55,65]}))}));
function indicatorCase(width=1016){
 const height=669,rectangles=[{x:0,y:74,width:width/2-3,height:561},{x:width/2+3,y:74,width:width/2-3,height:561}],native=geometryFixture(rectangles);native.window.contentBounds={x:4,y:35,width,height};native.windowBounds={x:4,y:35,width,height};
 const dom={ready:true,viewport:{width,height},fit:'label',footer:{x:0,y:641,width,height:28},holder:{x:248,y:642,width:80,height:26},panes:rectangles.map((bounds,index)=>({tabId:'page'+index,bounds})),
  blockers:[{id:'footer-left',bounds:{x:8,y:644,width:232,height:22}},{id:'footer-right',bounds:{x:width-345,y:644,width:337,height:22}},{id:'desktops-button',bounds:{x:width/2-18,y:646,width:36,height:23}}],
  buttons:[{action:'open',visible:true,disabled:false,centerHit:true,overflow:false,label:'Показываю стол. Открыть Флэш',bounds:{x:249,y:643,width:47,height:24}},{action:'stop',visible:true,disabled:false,centerHit:true,overflow:false,label:'Остановить мой показ',bounds:{x:297,y:643,width:30,height:24}}]};
 return{before:structuredClone(native),dom,after:structuredClone(native)};
}
test('indicator geometry rejects the actual Source11 center overlap and stale native resize state',()=>{
 const ready=f=>indicatorLayoutReady(f.before,f.dom,f.after);for(const width of [800,1000,1016,1440])assert.equal(ready(indicatorCase(width)),true);
 for(const mutate of [f=>{f.dom.holder={x:469.9375,y:640,width:137.78125,height:28};},f=>{f.dom.holder.y=620;},f=>{delete f.after.browser;},f=>{f.after.browser.privateMode=undefined;},f=>{f.before.panes[0].actualBounds.width--;},f=>{f.dom.panes[0].bounds.width--;},f=>{f.dom.viewport.width--;},f=>{f.dom.buttons[1].centerHit=false;},f=>{f.dom.buttons[1].visible=false;},f=>{f.dom.footer.height=30;},f=>{f.after.windowBounds.width--;},f=>{f.dom.blockers.pop();}]){const f=indicatorCase();mutate(f);assert.equal(ready(f),false);}
 const crowded=indicatorCase(800);crowded.dom.fit='stop';crowded.dom.holder.width=26;crowded.dom.buttons[0].visible=false;crowded.dom.buttons[1].bounds={x:249,y:643,width:24,height:24};assert.equal(ready(crowded),true,'Crowded footer keeps the visible explicit stop');crowded.dom.buttons[1].disabled=true;assert.equal(ready(crowded),false);
});
test('console input observation stamps the real main receipt and does not trust a renderer clock or receivedAt field',()=>{
 const row={events:[],pointerEvents:[]},message=(ticket,at,extra={})=>'MOUSE_656_INPUT '+JSON.stringify({ticket,selector:'#owned',type:'click',trusted:true,matches:true,at,...extra});
 recordClickConsole(row,'ticket',100,[{message:message('other',50000)}]);assert.equal(row.events.length,0);
 recordClickConsole(row,'ticket',101,[{},3,message('ticket',50000,{receivedAt:-1,rendererAt:-2})]);assert.equal(row.events.length,1);assert.equal(row.events[0].rendererAt,50000);assert.equal(row.events[0].receivedAt,101);assert.equal(Object.hasOwn(row.events[0],'at'),false);assert.equal(row.events[0].trusted,true);
 for(let i=0;i<50;i++)recordClickConsole(row,'ticket',102+i,[{message:message('ticket',-50000)}]);assert.equal(row.events.length,32);
 recordClickConsole(row,'ticket',200,[{message:'MOUSE_656_POINTER '+JSON.stringify({ticket:'ticket',type:'pointerup',at:99})}]);assert.equal(row.pointerEvents[0].rendererAt,99);assert.equal(row.pointerEvents[0].receivedAt,200);
});
test('shipped Flash close and scheduled native IPC can expose closed flags before source geometry agrees',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),createDOM=require('./testfixtures/mouse-account-dom.cjs'),document=createDOM();
 document.body.innerHTML='<main id="workspace"><div class="pane" data-pane="p1"><div class="page-slot"></div></div><div class="pane" data-pane="p2"><div class="page-slot"></div></div></main><button id="flash-button"></button>';
 const $=selector=>document.querySelector(selector),m={theme:'dark',locale:'ru',privateMode:false,flashOpen:false,appearance:{paneMode:'square'},slots:{p1:'page0',p2:'page1'}},rects=()=>m.flashOpen?shortRects:fullRects;
 document.querySelectorAll('.pane').forEach((pane,index)=>{pane.querySelector('.page-slot').getBoundingClientRect=()=>({...rects()[index]});});$('#workspace').getBoundingClientRect=()=>({x:0,y:40,width:1016,height:595});
 const frames=new Map(),timers=new Map(),scheduled=[],events=[];let serial=0,delay=false,apply,native=structuredClone(shortRects);
 const context={document,m,$,roomTabsUI:null,notebookUI:null,progressUI:null,snapPaneLayout(){},chromeControls:null,MouseAppearance:require('./mouse/appearance.js'),MouseDesktopSlide:{trace:event=>events.push(event)},getComputedStyle:()=>({getPropertyValue:()=> '#c7cfdf'}),paneTabId:id=>m.slots[id],tab:()=>({internal:false}),desktopUI:{holdsNative:false,bounds:()=>null},overlays:{active:()=>false,blocksPages:()=>false},addressTools:{bounds:()=>null},browsing:{bounds:()=>null},feedback:{bounds:()=>null},zoomUI:{bounds:()=>null},toneUI:{bounds:()=>null},inputLanguageUI:{bounds:()=>null},settingsOverlay:{enabled:true,sync:async()=>{}},requestAnimationFrame:fn=>{frames.set(++serial,fn);return serial;},cancelAnimationFrame:id=>frames.delete(id),setTimeout:fn=>{timers.set(++serial,fn);return serial;},clearTimeout:id=>timers.delete(id)};
 context.N={flashPanel:async()=>({}),browser(action,payload){assert.equal(action,'layout');const requested=payload.panels.map(({x,y,width,height})=>({x,y,width,height}));if(!delay){native=JSON.parse(JSON.stringify(requested));return Promise.resolve();}return new Promise(resolve=>{apply=()=>{native=JSON.parse(JSON.stringify(requested));resolve();};});}};
 context.safe=fn=>{const pending=Promise.resolve().then(fn);scheduled.push(pending);return pending;};vm.createContext(context);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'mouse/flash-sidebar.js'),'utf8'),context);const browserSource=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8'),begin=browserSource.indexOf(' let frame=0,layoutTimeout=0;function requestLayout()'),end=browserSource.indexOf('\n\n function restorePane()',begin);assert.ok(begin>=0&&end>begin);vm.runInContext(browserSource.slice(begin,end)+';globalThis.schedule=requestLayout;',context);
 context.flashUI=context.createMouseFlashSidebar({N:context.N,model:m,onSidebar:value=>{m.flashOpen=value;context.schedule();},restore:context.schedule,status:message=>assert.fail(message)});
 const flush=async()=>{const callback=frames.values().next().value;assert.ok(callback);callback(16);await Promise.resolve();},ready=()=>{const current=geometryFixture(native);return sourceGeometryConsistent(current,shellFixture(rects()),pageFixtures(native),current);};
 await context.flashUI.open();await flush();await Promise.all(scheduled.splice(0));assert.deepEqual(native,shortRects);
 events.length=0;delay=true;context.flashUI.close(false);assert.equal(m.flashOpen,false);assert.equal(ready(),false,'Closed flags cannot freeze the stale native source');
 await flush();assert.equal(events.includes('layout.native.ack'),false);assert.equal(ready(),false,'A pending native request is not an applied viewport');
 apply();await Promise.all(scheduled);assert.equal(events.includes('layout.native.ack'),true);assert.deepEqual(native,fullRects);assert.equal(ready(),true);
});
test('source oracle refuses unknown, changing, hidden, held, wrong-desk, wrong-viewport and clipped geometry',()=>{
 const fresh=()=>({before:geometryFixture(fullRects),shell:shellFixture(fullRects),pages:pageFixtures(fullRects),after:geometryFixture(fullRects)}),check=f=>sourceGeometryConsistent(f.before,f.shell,f.pages,f.after);assert.equal(check(fresh()),true);
 for(const mutate of [f=>{f.after={};},f=>{f.shell={};},f=>{f.before.panes[0].bounds.width--;},f=>{f.after.panes[0].visible=false;},f=>{f.after.panes[0].attached=false;},f=>{f.after.panes[0].zoom=2;},f=>{f.after.browser.held=true;},f=>{f.after.homeShare.snapshotEligible=false;},f=>{f.after.homeShare.snapshotPanes[0].webContentsId=100;},f=>{f.after.window.focused=false;},f=>{f.after.panes[0].desk='other';},f=>{f.pages[0].viewport.width=295;},f=>{f.after.panes[0].clip.height--;},f=>{f.shell.panes[1].tabId='page0';},f=>{f.pages[0].regions=[];}]){const f=fresh();mutate(f);assert.equal(check(f),false);}
});
test('settling and pixel observations consume one monotonic20s deadline with no reset or late allowance',()=>{
 let clock=100;const budget=pixelObservationBudget({now:()=>clock});assert.equal(budget.remaining(),20000);clock+=17500;assert.equal(budget.remaining(),2500);clock+=2500;assert.equal(budget.remaining(),0);clock+=1;assert.equal(budget.remaining(),0);
 const clipped=pixelObservationBudget({now:()=>clock,deadline:clock+300});clock+=301;assert.equal(clipped.remaining(),0);
 const diagnostic={observations:0,samples:[]};for(let i=0;i<100;i++)appendPixelObservation(diagnostic,{index:i});assert.equal(diagnostic.observations,100);assert.equal(diagnostic.samples.length,16);assert.deepEqual(diagnostic.samples.map(row=>row.index),[0,1,2,3,...Array.from({length:12},(_,i)=>i+88)]);
});
test('passive peer diagnostics retain wrong-size and hidden canvas states with bounded probes and no transport secrets',()=>{
 const vm=require('node:vm'),rgba=[40,55,65,255],canvas={hidden:false,width:400,height:300,getContext:()=>({getImageData:()=>({data:rgba})}),toDataURL:()=> 'data:image/png;base64,AA=='},local={hidden:true,width:1,height:1};
 const state={sentBinaryBytes:0,receivedBinaryBytes:400,sentFrames:0,receivedFrames:1,lastReceivedFrame:{width:400,height:300,byteLength:400,images:[{x:0,y:0,width:400,height:300,byteLength:400,secret:'not diagnostic'}],sdp:'not diagnostic'},pcs:Array.from({length:20},()=>({connectionState:'connected',iceConnectionState:'connected',signalingState:'stable',localDescription:{sdp:'not diagnostic'}})),channels:Array.from({length:20},()=>({readyState:'open',bufferedAmount:0,label:'not diagnostic'}))};
 const context={__mouse656RTC:state,document:{hidden:false,visibilityState:'visible',hasFocus:()=>true,getElementById:id=>id==='home-peer-canvas'?canvas:local}};
 const observe=()=>vm.runInNewContext('('+peerPixelObservation.toString()+')('+JSON.stringify(Array.from({length:40},()=>({x:30,y:40,expectedRGB:[40,55,65],tolerance:18})))+',{width:640,height:353})',context);
 let result=observe();assert.equal(result.observed,null);assert.equal(result.diagnostic.peerCanvas.width,400);assert.equal(result.diagnostic.points.length,20);assert.equal(result.diagnostic.connections.length,8);assert.equal(result.diagnostic.channels.length,8);assert.ok(result.png);assert.doesNotMatch(JSON.stringify(result.diagnostic),/not diagnostic|sdp|localDescription/);
 canvas.hidden=true;result=observe();assert.equal(result.observed,null);assert.equal(result.png,null);assert.equal(result.diagnostic.peerCanvas.hidden,true);assert.equal(result.diagnostic.receivedFrames,1);
 canvas.hidden=false;canvas.width=10000;result=observe();assert.equal(result.observed,null);assert.equal(result.png,null);assert.equal(result.diagnostic.points.length,0);
});
function clickGeometry(){
 return{dom:{ready:true,x:109,y:629,target:{connected:true,disabled:false},documentFocused:true,hidden:false,viewport:{width:1016,height:637}},native:{owned:true,visible:true,surfaceVisible:true,surfaceAttached:true,focused:true,contentsFocused:true,minimized:false,contentBounds:{x:4,y:67,width:1016,height:637},surfaceBounds:{x:0,y:0,width:1016,height:637},zoom:1}};
}
test('scrollable Flash input requires an owned focused target inset from the native content edge',()=>{
 const f=clickGeometry();assert.equal(nativeClickPoint(f.dom,f.native).ready,false,'Source8 peer point only8px from content bottom cannot be posted');f.dom.y=318;assert.deepEqual(nativeClickPoint(f.dom,f.native),{ready:true,point:{x:113,y:385},inset:16});
 for(const mutate of [g=>{g.native.owned=false;},g=>{g.native.surfaceVisible=false;},g=>{g.native.surfaceAttached=false;},g=>{g.native.focused=false;},g=>{g.native.contentsFocused=false;},g=>{g.native.minimized=true;},g=>{g.dom.documentFocused=false;},g=>{g.dom.target.connected=false;},g=>{g.dom.target.disabled=true;},g=>{g.dom.hidden=true;},g=>{g.dom.viewport.width--;g.dom.viewport.width--;},g=>{g.dom.x=3;},g=>{g.dom.viewport=null;}]){const g=clickGeometry();g.dom.y=318;mutate(g);assert.equal(nativeClickPoint(g.dom,g.native).ready,false);}
 // The actual fixed main-shell footer center is14px above its bottom. That
 // existing hit path cannot be moved by scrolling the Flash document.
 const footer=clickGeometry();footer.dom.y=655;footer.dom.viewport.height=669;footer.native.contentBounds={x:4,y:35,width:1016,height:669};footer.native.surfaceBounds.height=669;
 assert.equal(nativeClickPoint(footer.dom,footer.native,0).ready,true);assert.equal(nativeClickPoint(footer.dom,footer.native,16).ready,false);
});
test('serialized target and passive event diagnostics exclude input values and preserve the required trusted click',()=>{
 const vm=require('node:vm'),listeners=new Map(),messages=[],bounds={x:100,y:300,width:18,height:18},label={id:'confirm-code-label',getBoundingClientRect:()=>({x:100,y:300,width:600,height:24})};
 const element={id:'confirm-code',tagName:'INPUT',type:'checkbox',isConnected:true,disabled:false,checked:false,value:'secret invitation must never be read',getBoundingClientRect:()=>bounds,closest:()=>label,contains:target=>target===element};
 const document={querySelector:()=>element,hasFocus:()=>true,visibilityState:'visible',hidden:false,activeElement:element,addEventListener:(type,listener)=>listeners.set(type,listener),removeEventListener:(type,listener)=>{assert.equal(listeners.get(type),listener);listeners.delete(type);}};
 const context={document,innerWidth:1016,innerHeight:637,scrollX:0,scrollY:100,console:{info:message=>messages.push(message)}};vm.createContext(context);
 const value=vm.runInContext('('+clickTargetReadback.toString()+')("#confirm-code",()=>({ready:true,x:109,y:309}))',context);assert.equal(value.target.contextId,'confirm-code-label');assert.doesNotMatch(JSON.stringify(value),/secret invitation|"value"/);
 vm.runInContext('('+observeClickTarget.toString()+')("#confirm-code","owned-ticket")',context);
 for(const type of ['pointerdown','pointerup','mousedown','mouseup','click'])listeners.get(type)({type,isTrusted:true,target:element,clientX:109,clientY:309,button:0});
 assert.equal(messages.filter(message=>message.startsWith('MOUSE_656_INPUT ')).length,1);assert.equal(messages.filter(message=>message.startsWith('MOUSE_656_POINTER ')).length,4);
 const click=JSON.parse(messages.at(-1).slice('MOUSE_656_INPUT '.length));assert.equal(click.type,'click');assert.equal(click.trusted,true);assert.equal(click.matches,true);assert.doesNotMatch(messages.join(''),/secret invitation|"value"/);
 vm.runInContext('globalThis.__mouse656ClickObservers.get("owned-ticket")()',context);assert.equal(listeners.size,0);
});
function focusFixture(active=true){
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{EventEmitter}=require('node:events'),app=new EventEmitter(),windows=[],pending=[],events=[];let requests=0;
 function make(id){const window=new EventEmitter();Object.assign(window,{id,visible:true,focused:false,contentFocused:false,isDestroyed:()=>false,isMinimized:()=>false,isVisible(){return this.visible;},restore(){this.visible=true;},show(){this.visible=true;this.focus();},focus(){for(const other of windows)if(other!==this&&other.focused){other.focused=false;other.contentFocused=false;other.emit('blur');}if(!this.focused){this.focused=true;this.emit('focus');}events.push('focus-'+id);},isFocused(){return this.focused;}});window.webContents={focus(){window.contentFocused=true;},isFocused:()=>window.focused&&window.contentFocused};windows.push(window);return window;}
 const win=make(1),peer=make(2);win.focus();app.isActive=()=>active;app.focus=()=>{requests++;pending.push(()=>{active=true;events.push('activate');app.emit('activate');});};
 const until=async predicate=>{if(predicate())return true;assert.ok(pending.length,'Only the controlled pending activation can satisfy this wait');pending.shift()();assert.equal(predicate(),true);return true;};
 const source=fs.readFileSync(path.join(__dirname,'mouse-main.cjs'),'utf8'),start=source.indexOf('function show(){'),end=source.indexOf('\nfunction trusted(',start),registration=source.split('\n').find(line=>line==="app.on('second-instance',show);app.on('activate',show);");assert.ok(start>=0&&end>start&&registration);
 vm.runInNewContext(source.slice(start,end)+'\n'+registration,{app,win,welcomeWindow:null,accountProfileLocked:false});
 return{app,win,peer,windows,pending,events,until,requests:()=>requests,options:{app,window:peer,contents:peer.webContents,ownedWindows:windows,platform:'darwin',until}};
}
test('actual main activate handler can revoke first-true peer focus; active-app preparation does not enqueue that redundant activation',async()=>{
 const old=focusFixture();
 // Exact Source9 helper sequence, whose deferred-notification reproduction
 // is distinct from an unproven explanation of the native Source9 failure.
 async function previousFocus(window,contents){old.app.focus({steal:true});window.show();window.focus();contents.focus();await old.until(()=>window.isFocused()&&contents.isFocused(),'656 native focus');}
 await previousFocus(old.peer,old.peer.webContents);assert.equal(old.peer.isFocused(),true);assert.equal(old.pending.length,1);old.pending.shift()();assert.equal(old.win.isFocused(),true);assert.equal(old.peer.isFocused(),false);
 const current=focusFixture(),result=await focusOwnedWindow(current.options);assert.equal(result.appActive,true);assert.equal(result.requestedActivation,false);assert.equal(current.requests(),0);assert.equal(current.pending.length,0);assert.equal(current.peer.isFocused(),true);assert.equal(current.peer.webContents.isFocused(),true);
 const inactive=focusFixture(false),activated=await focusOwnedWindow(inactive.options);assert.equal(activated.requestedActivation,true);assert.equal(inactive.requests(),1);assert.equal(inactive.pending.length,0);assert.ok(inactive.events.indexOf('activate')<inactive.events.indexOf('focus-2'));assert.equal(inactive.peer.isFocused(),true);
 const windows=focusFixture();windows.app.isActive=()=>assert.fail('Mac-only app.isActive must not be called on Windows');assert.equal((await focusOwnedWindow({...windows.options,platform:'win32'})).requestedActivation,false);assert.equal(windows.requests(),0);assert.equal(windows.peer.isFocused(),true);
});
function clickFrame(animationFrame){const value=clickGeometry();value.dom.y=318;value.dom.animationFrame=animationFrame;value.native.appActive=true;return{dom:value.dom,beforeNative:structuredClone(value.native),native:value.native};}
test('click preparation needs two later renderer frames with unchanged native geometry and continuous active focus',()=>{
 const before=clickFrame(16),after=clickFrame(32);assert.equal(stableClickPreparation(before,after),true);
 for(const mutate of [v=>{v.dom.animationFrame=16;},v=>{delete v.dom.animationFrame;},v=>{v.native.appActive=false;},v=>{v.beforeNative.appActive=false;},v=>{v.native.focused=false;},v=>{v.beforeNative.contentsFocused=false;},v=>{v.dom.documentFocused=false;},v=>{v.native.contentBounds.x++;},v=>{v.dom.x++;},v=>{v.dom.target.disabled=true;},v=>{v.native.surfaceAttached=false;}]){const changed=clickFrame(32);mutate(changed);assert.equal(stableClickPreparation(before,changed),false);}
});
test('actual frame observation and preparation cannot accept a late pair or extend the preparation deadline',async()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),source=fs.readFileSync(path.join(__dirname,'mouse-656-flash-smoke.cjs'),'utf8');
 const expression=source.split('\n').find(line=>line.trim().startsWith('const frameScript='));assert.ok(expression);const frames=[],context={script:'({ready:true,secretFree:true})',requestAnimationFrame:callback=>frames.push(callback)};vm.createContext(context);vm.runInContext(expression+'\nglobalThis.observeFrame=()=>eval(frameScript);',context);
 const frame=context.observeFrame();assert.equal(frames.length,1);frames.shift()(72);const observed=await frame;assert.equal(observed.animationFrame,72);assert.equal(observed.ready,true);
 const start=source.indexOf('   async function prepare(){'),end=source.indexOf('\n   await prepare();',start);assert.ok(start>=0&&end>start);
 let clock=0,samples=0;const row={},checkContext={row,service:{},selector:'#receive-mode',prepareDeadline:100,performance:{now:()=>clock},nativeClickPoint,stableClickPreparation,frameRead:async()=>{samples++;clock=samples===1?40:101;return clickFrame(samples*16);},fixture:{until:async(check,_label,remaining)=>{assert.equal(remaining,100);assert.equal(await check(),false,'A stable pair after the absolute deadline must be refused');throw Error('original preparation deadline exhausted');}}};vm.createContext(checkContext);vm.runInContext(source.slice(start,end)+'\nglobalThis.prepareNow=prepare;',checkContext);await assert.rejects(checkContext.prepareNow(),/original preparation deadline/);assert.equal(samples,2);assert.equal(row.preparation.stable,true);
});
test('passive owned-focus trace is bounded, contains no window titles, and removes only its own listeners',()=>{
 const f=focusFixture(),events=[],baseline=f.app.listenerCount('activate');f.win.title='private-title-must-not-be-read';const stop=observeOwnedFocus({app:f.app,windows:f.windows,platform:'darwin',events,now:()=>100});
 for(let i=0;i<40;i++){f.peer.focus();f.app.emit('activate');}assert.equal(events.length,32);assert.ok(events.some(value=>value.type==='app-activate'));assert.ok(events.some(value=>value.type==='window-blur'));assert.ok(events.every(value=>value.appActive===true&&value.windows.length===2));assert.doesNotMatch(JSON.stringify(events),/private-title|title/);stop();assert.equal(f.app.listenerCount('activate'),baseline);assert.equal(f.win.listenerCount('focus'),0);assert.equal(f.peer.listenerCount('blur'),0);
});
