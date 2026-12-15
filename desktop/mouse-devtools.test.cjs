'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {create,installShell,menuItem,shortcut}=require('./mouse-devtools.cjs');

function fixture(){
 const events=[],all=[];let focused=null,active=true,allowed=true,selection='a';
 function contents(id,url='https://fixture.example/'+id){
  const wc=new EventEmitter();all.push(wc);
  Object.assign(wc,{id,url,destroyed:false,opened:false,mainFrame:{id},getURL:()=>wc.url,isDestroyed:()=>wc.destroyed,
   isFocused:()=>focused===wc,focus:()=>{focused=wc;wc.emit('focus');},
   isDevToolsOpened:()=>wc.opened,isDevToolsFocused:()=>!!wc.devToolsWebContents&&focused===wc.devToolsWebContents,
   openDevTools:options=>{events.push(['open',id,options]);if(!wc.opened){wc.opened=true;wc.devToolsWebContents=contents('tools-'+id,'devtools://devtools/');wc.emit('devtools-opened');}wc.devToolsWebContents.focus();},
   closeDevTools:()=>{events.push(['close',id]);wc.opened=false;const tools=wc.devToolsWebContents;wc.devToolsWebContents=null;wc.emit('devtools-closed');if(tools){tools.destroyed=true;tools.emit('destroyed');}},
   inspectElement:(x,y)=>events.push(['inspect',id,x,y])});return wc;
 }
 const shell=contents('shell','file:///mouse/index.html'),win=Object.assign(new EventEmitter(),{webContents:shell,isDestroyed:()=>!active,focus:()=>{events.push(['focus-window']);}});
 const browser={win,tabs:new Map(),providers:new Map(),project:'home',mouseRoundedPanes:true,mouseDevToolsAvailable:()=>allowed};
 const bank={active:'room-a',members:{},preferences:()=>({active:'p1',slots:{p1:selection}})};browser.mouseDesktops={bank};
 const controller=create(browser,{platform:'darwin'});browser.mouseDevTools=controller;
 function page(id,{provider=false,...values}={}){
  const wc=contents(id),t={id,project:'home',visible:true,view:{webContents:wc,getVisible:()=>t.visible},...values};
  bank.members[id]=bank.active;(provider?browser.providers:browser.tabs).set(id,t);controller.track(t);return t;
 }
 function key(wc,input={type:'keyDown',key:'F12'}){let prevented=0;wc.emit('before-input-event',{preventDefault:()=>prevented++},input);return prevented;}
 const shellKeys=installShell({win,getBrowser:()=>browser,isAvailable:()=>allowed});
 const menu=menuItem({getBrowser:()=>browser,isAvailable:()=>allowed});
 return{events,browser,bank,controller,shell,win,page,key,menu,select:id=>{selection=id;},allow:value=>{allowed=value;},focus:wc=>wc.focus(),dispose:()=>{controller.dispose();shellKeys.dispose();active=false;},all};
}

test('page F12 opens its own inspector and the application menu closes the focused detached inspector',t=>{
 const f=fixture();t.after(f.dispose);const a=f.page('a'),b=f.page('b');f.select('b');a.view.webContents.focus();
 assert.equal(f.key(a.view.webContents),1);assert.equal(a.view.webContents.opened,true);assert.equal(b.view.webContents.opened,false);
 assert.equal(f.key(a.view.webContents,{type:'keyDown',key:'F12',isAutoRepeat:true}),1);assert.equal(a.view.webContents.opened,true);
 const tools=a.view.webContents.devToolsWebContents;
 assert.equal(tools.listenerCount('before-input-event'),0);
 assert.equal(f.menu.accelerator,'F12');assert.equal(f.menu.click(),true);assert.equal(a.view.webContents.opened,false);
 assert.equal(f.key(a.view.webContents),1);assert.equal(a.view.webContents.opened,true);
 assert.equal(a.view.webContents.devToolsWebContents.listenerCount('before-input-event'),0);
 assert.deepEqual(f.events.filter(e=>e[0]==='open').map(e=>e.slice(1)),[['a',{mode:'detach'}],['a',{mode:'detach'}]]);
});

test('the shared menu resolves the current browser and refuses unavailable application state',t=>{
 const normal=fixture(),privateMode=fixture();t.after(normal.dispose);t.after(privateMode.dispose);
 const a=normal.page('a'),b=privateMode.page('b');normal.select('a');privateMode.select('b');
 normal.controller.toggle(a);privateMode.controller.toggle(b);
 let current=normal.browser,allowed=false;
 const menu=menuItem({getBrowser:()=>current,isAvailable:()=>allowed});
 assert.equal(menu.click(),false);assert.equal(a.view.webContents.opened,true);assert.equal(b.view.webContents.opened,true);
 allowed=true;current=privateMode.browser;
 assert.equal(menu.click(),true);assert.equal(b.view.webContents.opened,false);assert.equal(a.view.webContents.opened,true);
 current=null;assert.equal(menu.click(),false);assert.equal(a.view.webContents.opened,true);
 current=normal.browser;assert.equal(menu.click(),true);assert.equal(a.view.webContents.opened,false);
});

test('F12 from the shell uses the current room selection rather than the shell or a formerly selected page',t=>{
 const f=fixture();t.after(f.dispose);const a=f.page('a'),b=f.page('b');a.view.webContents.focus();f.shell.focus();f.select('b');
 assert.equal(f.key(f.shell),1);assert.equal(b.view.webContents.opened,true);assert.equal(a.view.webContents.opened,false);assert.equal(f.shell.opened,false);
 f.controller.closeAll();b.visible=false;f.bank.active='room-b';f.shell.focus();
 assert.equal(f.key(f.shell),0);assert.equal(f.events.filter(e=>e[0]==='open').length,1);
});

test('a visible side page remains the address-bar target, and the application menu closes its focused inspector',t=>{
 const f=fixture();t.after(f.dispose);f.page('a');const side=f.page('chat',{lane:'side',provider:true});
 side.view.webContents.focus();f.shell.focus();assert.equal(f.key(f.shell),1);assert.equal(side.view.webContents.opened,true);
 side.visible=false;assert.equal(f.menu.click(),true);assert.equal(side.view.webContents.opened,false);
});

test('Inspect element keeps guest coordinates and rejects stale navigation, frame, room and ownership',t=>{
 const f=fixture();t.after(f.dispose);const a=f.page('a'),wc=a.view.webContents;
 const item=f.controller.contextItem(a,{x:41,y:73});assert.equal(item.id,'mouse-context-inspect');f.shell.focus();assert.equal(item.click(),true);
 assert.deepEqual(f.events.filter(e=>e[0]==='inspect'),[['inspect','a',41,73]]);
 f.controller.closeAll();
 for(const change of [()=>a.navigationEpoch=1,()=>wc.mainFrame={},()=>wc.url+='?changed',()=>f.bank.active='room-b',()=>f.browser.tabs.delete(a.id)]){
  a.navigationEpoch=0;wc.mainFrame={id:'frame'};wc.url='https://fixture.example/a';f.bank.active='room-a';f.browser.tabs.set(a.id,a);
  const stale=f.controller.contextItem(a,{x:41,y:73});change();assert.equal(stale.click(),false);assert.equal(wc.opened,false);
 }
 assert.equal(f.events.filter(e=>e[0]==='inspect').length,1);
});

test('private/profile transitions, non-web pages and hidden targets cannot open an inspector',t=>{
 const f=fixture();t.after(f.dispose);const a=f.page('a');
 for(const mutate of [()=>a.visible=false,()=>a.project='other',()=>a.managedExtension='extension',()=>a.documentId='document',()=>a.ephemeral=true,()=>a.view.webContents.url='mouse://start']){
  a.visible=true;a.project='home';delete a.managedExtension;delete a.documentId;delete a.ephemeral;a.view.webContents.url='https://fixture.example/a';
  mutate();assert.equal(f.controller.toggle(a),false);assert.equal(f.controller.contextItem(a,{x:1,y:1}),null);
 }
 a.view.webContents.url='https://fixture.example/a';assert.equal(f.controller.toggle(a),true);f.controller.closeAll();f.allow(false);
 assert.equal(f.key(a.view.webContents),0);assert.equal(f.key(f.shell),0);assert.equal(a.view.webContents.opened,false);
});

test('closing a page removes its inspector handlers and disposing shell routing preserves other listeners',()=>{
 const f=fixture(),a=f.page('a'),wc=a.view.webContents,other=()=>{};
 f.shell.on('before-input-event',other);f.controller.toggle(a);const tools=wc.devToolsWebContents;
 f.controller.forget(a);assert.equal(wc.opened,false);assert.equal(wc.listenerCount('before-input-event'),0);assert.equal(tools.listenerCount('before-input-event'),0);
 f.dispose();assert.equal(f.shell.listenerCount('before-input-event'),1);assert.equal(f.shell.listeners('before-input-event')[0],other);
});

test('destroyed cleanup uses the tracked contents after the native view releases its reference',()=>{
 const f=fixture(),a=f.page('a'),wc=a.view.webContents,other=()=>{};
 wc.on('before-input-event',other);
 let current=wc;Object.defineProperty(a.view,'webContents',{get:()=>current});
 // Production mouse-stability unlinks first, then native destruction clears
 // WebContentsView's weak contents reference before emitting destroyed.
 f.browser.tabs.delete(a.id);wc.destroyed=true;current=undefined;
 assert.doesNotThrow(()=>wc.emit('destroyed'));
 assert.deepEqual(wc.listeners('before-input-event'),[other]);
 assert.equal(wc.listenerCount('focus'),0);assert.equal(wc.listenerCount('devtools-opened'),0);assert.equal(wc.listenerCount('destroyed'),0);
 assert.doesNotThrow(()=>f.controller.forget(a));assert.doesNotThrow(f.dispose);
});

test('only F12 and the separate Mac inspector shortcut are consumed; existing AI shortcuts remain intact',()=>{
 for(const platform of ['darwin','win32','linux']){
  assert.equal(shortcut({type:'keyDown',key:'F12'},platform),true);
  for(const value of [{type:'keyUp',key:'F12'},{type:'keyDown',key:'F12',shift:true},{type:'keyDown',key:'F12',isComposing:true},{type:'keyDown',key:'I',control:true,shift:true},{type:'keyDown',key:'I',meta:true,shift:true}])assert.equal(shortcut(value,platform),false);
 }
 assert.equal(shortcut({type:'keyDown',key:'I',meta:true,alt:true},'darwin'),true);
 assert.equal(shortcut({type:'keyDown',key:'I',meta:true,alt:true},'win32'),false);
});
