'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{EventEmitter}=require('node:events');
const {PaneFocus}=require('./mouse-pane-focus.cjs'),{install}=require('./mouse-html-fullscreen.cjs'),{OverlayGate}=require('./mouse-overlays.cjs');
const tick=()=>new Promise(setImmediate),copy=value=>JSON.parse(JSON.stringify(value));
function fixture({preexisting=false,clip=false,modal=false}={}){
 let nextId=0,current,restores=0;
 class View{
  constructor(options){this.children=[];this.visible=true;this.bounds={x:0,y:0,width:1,height:1};if(options){
   const wc=this.webContents=new EventEmitter();Object.assign(wc,{id:++nextId,options,dead:false,loads:[],reloads:0,exits:0,identity:'document-'+nextId,input:'unsaved-'+nextId,
    navigationHistory:{canGoBack:()=>false,canGoForward:()=>false},setWindowOpenHandler(fn){this.openHandler=fn;},getURL(){return this.url||'';},isDestroyed(){return this.dead;},send(){},focus(){},
    async loadURL(url){this.url=url;this.loads.push(url);},reload(){this.reloads++;},close(){this.dead=true;this.emit('destroyed');},
    async executeJavaScriptInIsolatedWorld(world,sources){this.exits++;assert.equal(world,1335);assert.match(sources[0].code,/document\.exitFullscreen/);this.emit('leave-html-full-screen');return true;}});
  }}
  addChildView(view,index){this.removeChildView(view);this.children.splice(index===undefined?this.children.length:index,0,view);}
  removeChildView(view){const index=this.children.indexOf(view);if(index>=0)this.children.splice(index,1);}
  setBounds(value){this.bounds={...value};}getBounds(){return{...this.bounds};}setVisible(value){this.visible=value;}getVisible(){return this.visible;}setBorderRadius(){}
 }
 const shell=new View({}),win=new EventEmitter();Object.assign(win,{contentView:new View(),mouseShellView:shell,webContents:shell.webContents,dead:false,full:preexisting,bounds:{x:30,y:40,width:1320,height:860},requests:[],writes:[],
  isDestroyed(){return this.dead;},isFullScreen(){return this.full;},isSimpleFullScreen:()=>false,isMaximized:()=>false,getBounds(){return{...this.bounds};},getContentSize(){return[this.bounds.width,this.bounds.height];},
  setFullScreen(value){this.requests.push(value);},setBounds(value){this.bounds={...value};this.writes.push({...value});this.emit('resize');}});win.contentView.addChildView(shell);
 const sessions=[];
 const makeSession=()=>{const ses=new EventEmitter();ses.setPermissionCheckHandler=fn=>ses.check=fn;ses.setPermissionRequestHandler=fn=>ses.request=fn;sessions.push(ses);return ses;};
 const module={exports:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'browser.cjs'),'utf8'),{module,exports:module.exports,__dirname,URL,Set,Map,setTimeout,clearTimeout,require:id=>{
  if(id==='electron')return{View,WebContentsView:View,session:{fromPartition:makeSession},dialog:{showMessageBox:()=>assert.fail('Fullscreen must not request unrelated permission prompts')}};
  if(id==='./connection-diagnostics.cjs')return{ConnectionDiagnostics:class{attach(){}}};
  if(id==='./page-context.cjs')return{readPage:'',providerFor:()=>null};
  return require(id.startsWith('.')?path.join(__dirname,id):id);
 }},{filename:'actual BrowserWorkspace'});
 const Browser=module.exports.BrowserWorkspace,browser=new Browser(win,null);current=browser;browser.project='room-project';browser.mouseRoundedPanes=true;
 const paneFocus=new PaneFocus({win,restore:()=>restores++}),controller=install({win,browser,paneFocus,getBrowser:()=>current});
 const cornerCalls=[];browser.mouseCornerMask=rects=>cornerCalls.push(copy(rects));const gate=modal?new OverlayGate(browser,win):null;
 const pages=Array.from({length:4},(_,i)=>browser.make('https://fixture.test/page/'+i,browser.project));
 const panels=pages.map((page,i)=>({id:page.id,x:i%2*660,y:45+Math.floor(i/2)*380,width:654,height:370,roundBottom:12}));
 if(clip)panels[0].clip={x:0,y:65,width:654,height:350};browser.layout(panels);
 const baseline=pages.map(page=>({id:page.id,wcId:page.view.webContents.id,bounds:copy(page.bounds),capture:copy(page.captureGeometry),identity:page.view.webContents.identity,input:page.view.webContents.input}));
 return{win,browser,pages,panels,baseline,sessions,shell,controller,paneFocus,cornerCalls,gate,restores:()=>restores,
  enter(page=pages[0]){page.view.webContents.emit('enter-html-full-screen');},leave(page=pages[0]){page.view.webContents.emit('leave-html-full-screen');},
  native(value){win.full=value;if(value)win.bounds={x:0,y:0,width:1920,height:1080};win.emit(value?'enter-full-screen':'leave-full-screen');win.emit('resize');},
  privateBrowser(){const value=new Browser(win,null,{session:makeSession(),privateMode:true});value.project='private-project';value.mouseRoundedPanes=true;controller.attach(value);current=value;return value;},
  assertIdentities(){for(const [index,page]of pages.entries()){const wc=page.view.webContents,old=baseline[index];assert.equal(wc.id,old.wcId);assert.equal(wc.identity,old.identity);assert.equal(wc.input,old.input);assert.equal(wc.loads.length,1);assert.equal(wc.reloads,0);}},
  close(){win.dead=true;win.emit('closed');}};
}
test('real page factory permits HTML fullscreen only for a visible owned HTTP page and disables competing native transitions',async()=>{
 const f=fixture(),ses=f.sessions[0],wc=f.pages[0].view.webContents;
 assert.equal(wc.options.webPreferences.disableHtmlFullscreenWindowResize,true);assert.equal(ses.check(wc,'fullscreen'),true);assert.equal(ses.check(wc,'media'),false);assert.equal(ses.check({id:999},'fullscreen'),false);
 let allowed;await ses.request(wc,'fullscreen',value=>allowed=value,{});assert.equal(allowed,true);
 for(const change of [()=>{f.pages[0].visible=false;return()=>f.pages[0].visible=true;},()=>{f.browser.mouseSurfaceHold={};return()=>delete f.browser.mouseSurfaceHold;},()=>{f.pages[0].managedExtension='extension';return()=>delete f.pages[0].managedExtension;},()=>{wc.url='file:///local';return()=>wc.url='https://fixture.test/page/0';}]){const undo=change();assert.equal(ses.check(wc,'fullscreen'),false);undo();}
 f.close();
});
test('actual BrowserWorkspace layout fills the content area, hides every other view and restores four unchanged live pages',async()=>{
 const f=fixture({clip:true}),root=f.pages[0].clipView,order=[...f.win.contentView.children],normal=copy(f.browser.panels);f.enter();
 assert.equal(f.controller.state().tabId,f.pages[0].id);assert.equal(f.shell.getVisible(),false);assert.deepEqual(copy(f.pages[0].bounds),{x:0,y:0,width:1320,height:860});assert.deepEqual(f.pages[0].view.getBounds(),{x:0,y:0,width:1320,height:860});assert.deepEqual(root.getBounds(),{x:0,y:0,width:1320,height:860});assert.equal(f.pages[0].captureGeometry.roundBottom,0);assert.deepEqual(f.cornerCalls.at(-1),[]);
 assert.equal(f.pages.filter(page=>page.visible).length,1);assert.equal(f.pages.slice(1).some(page=>page.view.getVisible()),false);assert.deepEqual(copy(f.browser.panels),normal);assert.deepEqual(f.win.requests,[true]);
 f.native(true);f.browser.layout(normal);assert.deepEqual(copy(f.pages[0].bounds),{x:0,y:0,width:1920,height:1080});assert.equal(f.shell.getVisible(),false);
 f.leave();assert.equal(f.controller.active,false);assert.equal(f.shell.getVisible(),true);assert.deepEqual(f.win.requests,[true,false]);f.native(false);await tick();
 assert.deepEqual(f.win.getBounds(),{x:30,y:40,width:1320,height:860});assert.deepEqual(f.win.contentView.children,order);
 for(const [index,page]of f.pages.entries()){assert.equal(page.visible,true);assert.deepEqual(copy(page.bounds),f.baseline[index].bounds);assert.deepEqual(copy(page.captureGeometry),f.baseline[index].capture);}
 f.assertIdentities();f.close();
});
test('HTML exit inside preexisting window or focused-pane fullscreen does not exit that native mode or reset focus',async()=>{
 for(const focused of [false,true]){const f=fixture({preexisting:true});if(focused)f.paneFocus.enter();f.enter();assert.equal(f.controller.owner.ownsNative,false);await f.controller.requestExit();assert.equal(f.win.isFullScreen(),true);assert.deepEqual(f.win.requests,[]);assert.equal(f.paneFocus.active,focused);assert.equal(f.restores(),0);f.assertIdentities();f.close();}
});
test('Escape is delivered to the fullscreen website before ordinary and private pane/window escape handlers',()=>{
 const f=fixture({preexisting:true});f.paneFocus.enter();f.enter();let consumed=0;
 const main=fs.readFileSync(path.join(__dirname,'mouse-main.cjs'),'utf8'),start=main.indexOf(' const escapeFullscreen='),end=main.indexOf('\n',start),context={htmlFullscreen:f.controller,paneFocus:f.paneFocus,win:f.win,setWindowFullscreen:()=>assert.fail('HTML Escape must not exit native fullscreen')};
 vm.runInNewContext(main.slice(start,end)+'\nglobalThis.escape=escapeFullscreen;',context);context.escape({preventDefault(){consumed++;}},{type:'keyDown',key:'Escape'});
 const source=fs.readFileSync(path.join(__dirname,'mouse-private.cjs'),'utf8'),a=source.indexOf("page.view.webContents.on('before-input-event'"),b=source.indexOf('});return page;};',a);
 vm.runInNewContext(source.slice(a,b+3),{page:f.pages[0],browser:f.browser,paneFocus:f.paneFocus});f.pages[0].view.webContents.emit('before-input-event',{preventDefault(){consumed++;}},{type:'keyDown',key:'Escape'});
 assert.equal(consumed,0);assert.equal(f.paneFocus.active,true);assert.deepEqual(f.win.requests,[]);f.close();
});
test('HTML leave during asynchronous native entry requests one return and restores the saved frame after native ACK',async()=>{
 const f=fixture();f.enter();f.leave();assert.equal(f.controller.active,false);assert.equal(f.paneFocus.exitRequested,true);f.native(true);assert.equal(f.win.requests.at(-1),false);f.native(false);await tick();assert.equal(f.paneFocus.exitRequested,false);assert.deepEqual(f.win.getBounds(),{x:30,y:40,width:1320,height:860});f.assertIdentities();f.close();
});
test('external native exit, page navigation and destruction release fullscreen without touching other documents',async()=>{
 for(const reason of ['native','navigation','destroyed']){const f=fixture({preexisting:true});f.enter();if(reason==='native')f.native(false);else if(reason==='navigation')f.pages[0].view.webContents.emit('did-start-navigation',{},'https://fixture.test/next',false,true);else f.browser.command('close',{id:f.pages[0].id});await tick();assert.equal(f.controller.active,false);assert.equal(f.shell.getVisible(),true);assert.deepEqual(f.win.requests,[]);for(const page of f.pages.slice(1)){assert.equal(page.view.webContents.loads.length,1);assert.equal(page.view.webContents.reloads,0);assert.equal(page.view.webContents.dead,false);}f.close();}
});
test('a queued old leave cannot release a later fullscreen owner and denied hidden pages never take ownership',async()=>{
 const f=fixture({preexisting:true});f.enter();f.enter(f.pages[1]);assert.equal(f.controller.state().tabId,f.pages[0].id);assert.equal(f.pages[1].view.webContents.exits,1);f.leave();f.enter(f.pages[1]);f.leave(f.pages[0]);assert.equal(f.controller.state().tabId,f.pages[1].id);f.assertIdentities();f.close();
});
test('real modal gate keeps its native barrier while fullscreen returns the shell',async()=>{
 const f=fixture({preexisting:true,modal:true});f.enter();f.gate.set({sequence:1,blocked:true});await tick();assert.equal(f.controller.active,false);assert.equal(f.shell.getVisible(),true);assert.equal(f.pages.some(page=>page.visible||page.view.getVisible()),false);assert.equal(f.pages.some(page=>f.win.contentView.children.includes(page.clipView||page.view)),false);f.assertIdentities();f.close();
});
test('the real sidebar layer is removed for page fullscreen and restored with the original room layout',async()=>{
 const f=fixture({preexisting:true}),runs=[];
 const dim=require('./mouse-637-sidebar-dim.cjs').install(f.browser,{run:async(wc,enabled)=>{runs.push({id:wc.id,enabled});return{enabled};}});
 f.browser.layout(f.panels.map(panel=>({...panel,sidebarDim:true})));await dim.flush();assert.ok(f.pages.every(page=>dim.state(page).applied));
 f.enter();await dim.flush();assert.ok(f.pages.every(page=>dim.state(page).applied===false));assert.equal(f.pages[0].visible,true);
 f.leave();await dim.flush();assert.ok(f.pages.every(page=>dim.state(page).applied));assert.equal(f.browser.panels.every(panel=>panel.sidebarDim===true),true);f.assertIdentities();f.close();
});
test('private workspace has independent owner permissions and detaches its fullscreen listeners on disposal',async()=>{
 const f=fixture({preexisting:true});f.enter();f.win.webContents.emit('did-start-navigation',{},'about:blank',false,true);assert.equal(f.controller.active,false);
 const p=f.privateBrowser(),page=p.make('https://private.test/video',p.project);p.layout([{id:page.id,x:0,y:45,width:1320,height:770}]);assert.equal(f.sessions[0].check(f.pages[0].view.webContents,'fullscreen'),false);assert.equal(f.sessions[1].check(page.view.webContents,'fullscreen'),true);page.view.webContents.emit('enter-html-full-screen');assert.equal(f.controller.state().tabId,page.id);p.dispose();assert.equal(f.controller.active,false);assert.equal(page.view.webContents.listenerCount('enter-html-full-screen'),0);f.assertIdentities();f.close();
});
test('Windows chrome reports the actual HTML fullscreen owner and clears it on exit without reloading pages',()=>{
 const f=fixture({preexisting:true}),messages=[],module={exports:{}};
 f.win.webContents.send=(channel,value)=>messages.push({channel,value:copy(value)});
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'mouse-mac-chrome.cjs'),'utf8'),{module,exports:module.exports,process:{platform:'win32'},require:id=>{
  if(id==='electron')return{screen:{}};
  if(id==='./mouse/chrome-model.cjs')return{ChromeReveal:class{constructor(){assert.fail('Windows must not create an AppKit chrome model');}}};
  assert.fail('Windows chrome must not load '+id);
 }});
 const chrome=module.exports.install(f.win);
 f.enter();assert.deepEqual(messages,[{channel:'mouse:chrome',value:{fullscreen:true,maximized:false,inset:0,htmlFullscreen:{tabId:f.pages[0].id,webContentsId:f.pages[0].view.webContents.id}}}]);
 assert.deepEqual(copy(chrome.state()),messages[0].value);
 f.win.emit('mouse-html-fullscreen-changed');assert.equal(messages.length,1,'Unchanged ownership is not republished');
 f.leave();assert.equal(messages.length,2);assert.equal(messages[1].value.htmlFullscreen,null);assert.equal(messages[1].value.fullscreen,true);
 f.assertIdentities();f.close();
});
