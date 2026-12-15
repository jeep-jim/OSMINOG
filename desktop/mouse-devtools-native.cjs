'use strict';
// Native Electron input/inspector test. Every page is an in-memory fixture;
// this process has a fresh profile and never opens a user's website or account.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {setTimeout:delay}=require('node:timers/promises');
const {app,BrowserWindow,Menu,session}=require('electron');
const {BrowserWorkspace}=require('./browser.cjs');
const {installShell,menuItem}=require('./mouse-devtools.cjs');
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-devtools-native-'));
app.setPath('userData',profile);app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('host-resolver-rules','MAP * ~NOTFOUND');app.disableHardwareAcceleration();
let win,browser,keys,finished=false,stage='startup',menuInvocations=0,nativeMenuInput='none';
const detachedCycles=[],readyTools=new WeakSet();
function focusState(){
 const state={stage,platform:process.platform,electron:process.versions.electron,menuInvocations,nativeMenuInput,detachedCycles};
 try{
  const item=Menu.getApplicationMenu()?.getMenuItemById('mouse-developer-tools');
  state.menuModel={present:!!item,enabled:item?.enabled,visible:item?.visible,accelerator:item?.accelerator};
  state.windowFocused=!!win&&!win.isDestroyed()&&win.isFocused();
  state.pages=[...(browser?.tabs.values()||[])].map((page,index)=>{
   const wc=page.view.webContents;if(wc.isDestroyed())return {index,destroyed:true};
   const tools=wc.devToolsWebContents;
   return {index,pageFocused:wc.isFocused(),toolsOpened:wc.isDevToolsOpened(),toolsFocused:wc.isDevToolsFocused(),
    toolsContentsFocused:!!tools&&!tools.isDestroyed()&&tools.isFocused(),toolsOwnerIsMain:!!tools&&BrowserWindow.fromWebContents(tools)===win};
  });
 }catch{state.unavailable=true;}
 return state;
}
function finish(code,error){
 if(finished)return;finished=true;clearTimeout(watchdog);
 if(error){console.error('MOUSE_DEVTOOLS_NATIVE_STATE',JSON.stringify(focusState()));console.error('MOUSE_DEVTOOLS_NATIVE_FAILED',error.stack||error);}
 try{keys?.dispose();browser?.dispose();if(win&&!win.isDestroyed())win.destroy();}catch{}
 app.exit(code);
}
const watchdog=setTimeout(()=>finish(1,Error('Native developer tools fixture timed out')),90000);
app.on('window-all-closed',()=>{});app.once('quit',()=>{try{fs.rmSync(profile,{recursive:true,force:true});}catch{}});
process.on('uncaughtException',error=>finish(1,error));process.on('unhandledRejection',error=>finish(1,error));
async function until(check,label,ms=15000){stage=label;const start=Date.now();while(Date.now()-start<ms){if(await check())return;await delay(50);}throw Error('Timed out: '+label);}
async function bounded(promise,label,ms=15000){
 stage=label;let timer;
 try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Timed out: '+label)),ms);})]);}
 finally{clearTimeout(timer);}
}
async function toolsReady(wc,label){
 await until(()=>{const tools=wc.devToolsWebContents;return !!tools&&!tools.isDestroyed()&&tools.getURL().startsWith('devtools://')&&!tools.isLoadingMainFrame();},label);
 // Chromium 152's frontend loadCompleted notification precedes target setup.
 // Its exported test promise resolves after that setup and initial UI work.
 // Pin: devtools-frontend 04db1f5240b636511ec4e9058a78f8274a7f65ee.
 assert.equal(await bounded(wc.devToolsWebContents.executeJavaScript(`(async()=>{
  const main=globalThis.Main?.Main?.instanceForTest;
  if(typeof main?.readyForTest!=='function')throw Error('Pinned DevTools readyForTest is unavailable');
  await main.readyForTest();return true;
 })()`),label+' frontend initialization'),true);
 readyTools.add(wc.devToolsWebContents);
}
async function toolsFocused(wc,label){await until(()=>{const tools=wc.devToolsWebContents;return !!tools&&!tools.isDestroyed()&&tools.isFocused();},label);}
async function toolsClosed(wc,label){await until(()=>!wc.isDevToolsOpened()&&!wc.devToolsWebContents,label);}
async function focusPage(wc,label){win.focus();wc.focus();await until(()=>win.isFocused()&&wc.isFocused(),label);}
function key(wc,keyCode='F12',modifiers=[]){wc.sendInputEvent({type:'keyDown',keyCode,modifiers});if(!wc.isDestroyed())wc.sendInputEvent({type:'keyUp',keyCode,modifiers});}
async function detachedF12(owner){
 const tools=owner.devToolsWebContents,before=menuInvocations;
 assert.ok(readyTools.has(tools),'Wait for the complete pinned frontend before dispatching F12');
 assert.ok(tools&&!tools.isDestroyed());assert.equal(owner.isDevToolsFocused(),true);assert.equal(tools.isFocused(),true);
 if(process.platform!=='darwin'){nativeMenuInput='sendInputEvent';key(tools);return;}
 // Match Electron 44.5.0 spec/api-web-contents.spec.ts's native macOS menu
 // test. sendInputEvent lacks the NSEvent key data required by NSMenu.
 // F12: kVK_F12=0x6f, NSF12FunctionKey=U+F70F, Windows VKEY_F12=123.
 nativeMenuInput='cdp-native-f12';tools.debugger.attach();
 const input={key:'F12',code:'F12',windowsVirtualKeyCode:123,nativeVirtualKeyCode:0x6f};
 try{
  await tools.debugger.sendCommand('Input.dispatchKeyEvent',{...input,type:'rawKeyDown',text:'\uF70F'});
  if(!tools.isDestroyed())await tools.debugger.sendCommand('Input.dispatchKeyEvent',{...input,type:'keyUp'});
 }catch(error){
  // Successful menu dispatch destroys its own DevTools transport. Accept a
  // lost reply only after exactly one real menu invocation and native close.
  if(menuInvocations!==before+1)throw error;
  await toolsClosed(owner,'menu closes during native key reply');
  if(!tools.isDestroyed())throw error;
  nativeMenuInput='cdp-native-f12-closed-before-reply';
 }finally{if(!tools.isDestroyed()&&tools.debugger.isAttached())tools.debugger.detach();}
}
async function closeWithDetachedF12(owner,label){
 const tools=owner.devToolsWebContents,before=menuInvocations;
 const cycle={label,frontendReady:readyTools.has(tools),nativeInputs:[],closed:false};detachedCycles.push(cycle);
 const observe=(_event,input)=>{if(cycle.nativeInputs.length<8)cycle.nativeInputs.push({type:input.type,key:input.key,code:input.code,modifiers:input.modifiers});};
 tools.on('input-event',observe);
 try{
  cycle.frontendBefore=await bounded(tools.executeJavaScript(`(()=>{
   globalThis.__mouseNativeKeys=[];
   addEventListener('keydown',event=>{
    if(event.key!=='F12'||globalThis.__mouseNativeKeys.length>=8)return;
    const key={key:event.key,code:event.code,keyCode:event.keyCode,trusted:event.isTrusted,prevented:event.defaultPrevented};
    globalThis.__mouseNativeKeys.push(key);
    setTimeout(()=>{key.prevented=event.defaultPrevented;},0);
   },true);
   return {readyState:document.readyState,visibility:document.visibilityState,focused:document.hasFocus(),activeTag:document.activeElement?.tagName};
  })()`),label+' passive input observation');
  await toolsFocused(owner,label+' native focus');
  await detachedF12(owner);await toolsClosed(owner,label);
  assert.equal(menuInvocations,before+1,'One native F12 must invoke the production menu exactly once');
  cycle.closed=true;cycle.menuInvocations=menuInvocations-before;
 }catch(error){
  const failedStage=stage;
  cycle.menuInvocations=menuInvocations-before;
  if(!tools.isDestroyed())try{cycle.frontendAfter=await bounded(tools.executeJavaScript('({keys:globalThis.__mouseNativeKeys,readyState:document.readyState,visibility:document.visibilityState,focused:document.hasFocus(),activeTag:document.activeElement?.tagName})'),label+' input disposition',2000);}catch(observationError){cycle.observationError=String(observationError.message||observationError);}
  stage=failedStage;
  throw error;
 }finally{tools.removeListener('input-event',observe);}
}

async function main(){
 assert.equal(process.versions.electron,'44.5.0');assert.ok(fs.existsSync(path.join(__dirname,'page-pointer-preload.cjs')),'Build the production page preload before this fixture');
 // Match Mouse startup: install the menu before loading the browser.
 // Electron's macOS implementation schedules NSApp.setMainMenu on the next
 // default native run-loop pass, rather than completing it synchronously.
 const inspectorMenu=menuItem({getBrowser:()=>browser}),invokeMenu=inspectorMenu.click;
 inspectorMenu.click=(...args)=>{menuInvocations++;return invokeMenu(...args);};
 Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'View',submenu:[inspectorMenu]}]));
 const ses=session.fromPartition('mouse-devtools-native',{cache:false}),requests=[];
 let paused=false;
 await ses.protocol.handle('https',async request=>{
  if(request.url.endsWith('/paused')){paused=true;await delay(8000);}
  requests.push(request.url);assert.ok(request.url.startsWith('https://devtools-fixture.example/'));
  return new Response('<!doctype html><meta charset="utf-8"><title>Developer tools fixture</title><link rel="icon" href="data:,"><style>body{margin:0}#inspect-target{position:absolute;left:20px;top:20px;width:160px;height:100px;background:#ace}</style><div id="inspect-target">Inspect this fixture</div><script>window.keys=[];addEventListener("keydown",e=>window.keys.push(e.key));</script>',{headers:{'content-type':'text/html'}});
 });
 win=new BrowserWindow({width:900,height:700,show:true,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
 await win.loadURL('data:text/html,<input id="address" value="Local shell fixture">');
 browser=new BrowserWorkspace(win,null,{session:ses});browser.mouseRoundedPanes=true;browser.project='fixture';
 const rawDestroy=browser.destroy;require('./mouse-stability.cjs').installWorkspace(browser);
 assert.notEqual(browser.destroy,rawDestroy,'Use the production workspace destruction path');
 const a=browser.make('https://devtools-fixture.example/a','fixture'),b=browser.make('https://devtools-fixture.example/b','fixture');
 await until(()=>!a.loading&&!b.loading,'fixture pages');assert.equal(a.error,'');assert.equal(b.error,'');
 browser.layout([{id:a.id,x:0,y:60,width:440,height:560},{id:b.id,x:450,y:60,width:430,height:560}]);
 const bank={active:'room',members:{[a.id]:'room',[b.id]:'room'},preferences:()=>({active:'p1',slots:{p1:a.id}})};browser.mouseDesktops={bank};
 keys=installShell({win,getBrowser:()=>browser});
 win.show();
 const wc=a.view.webContents,other=b.view.webContents;await focusPage(wc,'focus page before F12');key(wc);
 await toolsReady(wc,'page F12 opens native tools');
 await toolsFocused(wc,'initial docked tools focus');
 const site=a.view.getBounds(),dock=a.mouseDock.panel.getBounds();
 assert.equal(site.width+dock.width,440);assert.equal(site.x+site.width,dock.x);
 assert.ok(site.width>0&&dock.width>0);
 assert.equal(wc.devToolsWebContents,a.mouseDock.panel.webContents);
 assert.ok(wc.devToolsWebContents.isFocused()&&a.mouseDock.panel.getVisible());
 key(wc.devToolsWebContents,'F11');await until(()=>a.mouseDock.panel.getBounds().width===440,'expand inspector');
 key(wc.devToolsWebContents,'F11');await until(()=>a.mouseDock.panel.getBounds().width===dock.width,'restore inspector');
 assert.equal(other.isDevToolsOpened(),false);assert.equal(win.webContents.isDevToolsOpened(),false);
 assert.deepEqual(await wc.executeJavaScript('window.keys'),[]);
 assert.equal(menuInvocations,0,'Page input is consumed before the menu');
 key(wc.devToolsWebContents);await toolsClosed(wc,'docked F12');assert.equal(a.view.getBounds().width,440);
 await focusPage(win.webContents,'focus shell before F12');await win.webContents.executeJavaScript('document.querySelector("#address").focus()');key(win.webContents);
 await toolsReady(wc,'F12 from shell address opens selected page');assert.equal(win.webContents.isDevToolsOpened(),false);assert.equal(menuInvocations,0);
 key(wc.devToolsWebContents);await toolsClosed(wc,'address dock F12');
 let menu=null;browser.mouseContextMenu=(page,params,rows)=>{menu={page,params,rows};};
 await focusPage(wc,'focus page before native context click');wc.sendInputEvent({type:'mouseDown',button:'right',clickCount:1,x:45,y:55});wc.sendInputEvent({type:'mouseUp',button:'right',clickCount:1,x:45,y:55});
 await until(()=>menu,'native right-click context');assert.equal(menu.page,a);
 const {x,y}=menu.params;assert.equal(await wc.executeJavaScript('document.elementFromPoint('+x+','+y+').id'),'inspect-target');
 const nativeInspect=wc.inspectElement.bind(wc),inspected=[];wc.inspectElement=(px,py)=>{inspected.push({x:px,y:py});nativeInspect(px,py);};
 const inspect=menu.rows.find(item=>item.id==='mouse-context-inspect');assert.ok(inspect);assert.equal(inspect.click(),true);
 await toolsReady(wc,'context action opens native tools');assert.deepEqual(inspected,[{x,y}]);
 assert.equal(other.isDevToolsOpened(),false);assert.equal(win.webContents.isDevToolsOpened(),false);
 const ui=a.mouseDock.panel.webContents;
 await until(()=>ui.executeJavaScript("!!document.getElementById('mouse-close-tools')"),'close control');
 const point=await ui.executeJavaScript("(()=>{const b=document.getElementById('mouse-close-tools'),r=b.getBoundingClientRect(),x=Math.floor(r.x+r.width/2),y=Math.floor(r.y+r.height/2);return {x,y,visible:document.elementFromPoint(x,y)===b}})()");
 assert.ok(point.visible,'X is reachable');ui.focus();
 for(const type of ['mouseDown','mouseUp'])ui.sendInputEvent({type,x:point.x,y:point.y,button:'left',clickCount:1});
 await toolsClosed(wc,'tools close before owner change');assert.equal(a.view.getBounds().width,440);
 a.navigationEpoch=(a.navigationEpoch||0)+1;assert.equal(inspect.click(),false);assert.equal(wc.isDevToolsOpened(),false);
 const original=wc.getURL();
 const load=wc.loadURL('https://devtools-fixture.example/paused').catch(e=>e.code);
 await until(()=>paused&&a.loading&&wc.isLoading(),'slow page starts');
 await browser.command('stop',{id:a.id});
 await until(()=>!a.loading&&!wc.isLoading(),'stop ends loading');
 assert.ok(['ERR_ABORTED','ERR_FAILED'].includes(await bounded(load,'cancel navigation',2500)));assert.equal(wc.getURL(),original);
 assert.equal(other.getURL(),'https://devtools-fixture.example/b');
 await browser.command('reload',{id:a.id});await until(()=>!wc.isLoading(),'reload after stop');
 console.log('MOUSE96_STOP_RELOAD_PASS');
 browser.layout([{id:b.id,x:0,y:60,width:850,height:560}]);assert.equal(browser.mouseDevTools.toggle(a),false);
 assert.equal(browser.mouseDevTools.toggle(b),true);await toolsReady(other,'second page tools');await browser.command('close',{id:b.id});
 await until(()=>other.isDestroyed(),'closing owner closes native renderer');assert.equal(browser.tabs.has(b.id),false);
 assert.equal(other.listenerCount('before-input-event'),0,'Native destruction removes developer-tools input routing');
 const preferences=wc.getLastWebPreferences();assert.equal(preferences.sandbox,true);assert.equal(preferences.contextIsolation,true);assert.equal(preferences.nodeIntegration,false);
 console.log('MOUSE_DEVTOOLS_NATIVE_OK',JSON.stringify({electron:process.versions.electron,platform:process.platform,pageF12:true,dockedF12:true,detachedMenuInvocations:menuInvocations,nativeMenuInput,detachedCycles,addressF12:true,nativeContextInspect:{x,y,element:'inspect-target'},staleMenuRejected:true,hiddenPageRejected:true,ownerClosed:true,workspaceSafety:!!browser.mouseSafety,ownerContentsReleased:b.view.webContents==null,shellInspectorOpened:false,requests:requests.length}));
 finish(0);
}
app.whenReady().then(main).catch(error=>finish(1,error));
