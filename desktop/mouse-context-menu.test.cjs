'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {install,iconBitmap,args}=require('./mouse-context-menu.cjs'),{Library}=require('./mouse-library.cjs'),Layout=require('./mouse/layout.js');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function fixture(t,{privateMode=false,platform='darwin',dispose,isAvailable=()=>true}={}){
 const sent=[],handlers=new Map(),token={},saved={},store={get:async keys=>Object.fromEntries((Array.isArray(keys)?keys:[keys]).map(key=>[key,structuredClone(saved[key])])),set:async value=>Object.assign(saved,structuredClone(value))},library=await new Library(store).init();
 const wc=new EventEmitter();Object.assign(wc,{mainFrame:{processId:1,routingId:2},send:(...values)=>sent.push(values),isDestroyed:()=>false});const win=Object.assign(new EventEmitter(),{webContents:wc,isDestroyed:()=>false,getContentBounds:()=>({x:3,y:4,width:800,height:600})});
 const prefs={locale:'ru',tree:Layout.preset(2),slots:{p1:'a',p2:'home'},active:'p1'},bank={active:'desk',members:{a:'desk',b:'desk',side:'desk',home:'desk',doc:'desk',other:'other'}};
 const descriptors=new Map([['a',{id:'a',lane:'main',url:'https://a.test/',title:'Owned page'}],['b',{id:'b',lane:'main',url:'https://b.test/',title:'Unplaced page'}],['side',{id:'side',lane:'side',url:'https://ai.test/',title:'AI'}],['home',{id:'home',lane:'main',url:'mouse://start',title:'Home',internal:true}],['doc',{id:'doc',lane:'main',url:'mouse://document/doc',title:'Document',internal:true}],['other',{id:'other',lane:'main',url:'https://other.test/',title:'Other desk'}]]);
 const browser={tabs:new Map(),providers:new Map(),privateMode,project:'mouse',disposed:false,emit:()=>sent.push(['browser:state']),mouseDesktops:{bank,preferences:()=>prefs},state:()=>({desktopId:bank.active,tabs:[...descriptors.values()].filter(row=>bank.members[row.id]===bank.active)}),dispose:dispose||function(){this.disposed=true;}};
 for(const id of ['a','b','side','other']){const row=descriptors.get(id),contents={audioMuted:false,isAudioMuted:()=>contents.audioMuted,setAudioMuted:value=>{contents.audioMuted=value;},getURL:()=>row.url,isDestroyed:()=>!!contents.dead,close(options){contents.dead=true;contents.closeOptions=options;}},page={...row,project:'mouse',visible:id!=='b',navigationEpoch:1,view:{webContents:contents,getVisible:()=>page.visible}};browser.tabs.set(id,page);}
 class FakeMenu extends EventEmitter{constructor(items){super();this.items=items;}popup(options){this.options=options;this.shown=true;this.emit('menu-will-show');}closePopup(){this.shown=false;this.emit('menu-will-close');}getMenuItemById(id){const find=items=>{for(const row of items){if(row.id===id)return row;if(row.submenu){const hit=find(row.submenu);if(hit)return hit;}}};return find(this.items);}static buildFromTemplate(items){return new FakeMenu(items);}}
 const images=[],nativeImage={createFromBitmap:(data,options)=>{const image={data:Buffer.from(data),...options,template:false,setTemplateImage(value){this.template=value;}};images.push(image);return image;}},ipcMain={handle:(name,fn)=>handlers.set(name,fn),removeHandler:name=>handlers.delete(name)};
 const service=await install({win,browser,store,library,ipcMain,trusted:event=>{assert.equal(event,token,'trusted shell required');},notify:()=>sent.push(['library-changed']),isAvailable,Menu:FakeMenu,nativeImage,platform,cursorPoint:()=>({x:205,y:135})});
 t.after(()=>{browser.dispose();clearTimeout(library.timer);});return{service,browser,library,store,saved,bank,prefs,descriptors,win,wc,sent,images,handlers,open:value=>handlers.get('mouse:context-menu')(token,value),guest:(id,legacy=[])=>browser.mouseContextMenu(browser.tabs.get(id),{},legacy),item:id=>service.lastMenu.getMenuItemById(id)};
}
test('native Mouse menu adds current-page favorites and retains legacy link/image/edit callbacks',async t=>{
 const f=await fixture(t),calls=[],legacy=require('./context-menu.cjs').template({copyImageAt:(x,y)=>calls.push(['image',x,y]),downloadURL:url=>calls.push(['download',url]),paste:()=>calls.push(['paste'])},{linkURL:'https://a.test/file',mediaType:'image',srcURL:'https://a.test/image',x:4,y:7,isEditable:true,editFlags:{canPaste:true}},{clipboard:{writeText:value=>calls.push(['clipboard',value])},open:url=>calls.push(['open',url])});
 assert.deepEqual(f.guest('a',legacy),{shown:true,id:'a',pane:'p1'});assert.deepEqual(f.service.lastTarget,{id:'a',pane:'p1',desk:'desk',source:'guest'});
 assert.deepEqual(f.service.lastMenu.items.slice(0,8).map(item=>item.id||item.type),['mouse-context-bookmark','mouse-context-mute','mouse-context-tray-notifications','separator','mouse-context-pin','mouse-context-split-x','mouse-context-split-y','mouse-context-grid']);
 f.item('mouse-context-bookmark').click();await f.library.flush();await settle();assert.equal(f.saved.quadroLibrary.bookmarks[0].url,'https://a.test/');assert.equal(f.saved.quadroLibrary.bookmarks[0].title,'Owned page');assert.ok(f.sent.some(row=>row[0]==='library-changed'));
 f.service.lastMenu.items.find(row=>row.label==='Копировать изображение').click();f.service.lastMenu.items.find(row=>row.label==='Вставить').click();f.service.lastMenu.items.find(row=>row.label==='Открыть ссылку в новой вкладке').click();await settle();assert.deepEqual(calls,[['image',4,7],['paste'],['open','https://a.test/file']]);
 f.guest('a');assert.equal(f.item('mouse-context-bookmark').enabled,false);assert.equal(f.item('mouse-context-bookmark').label,'Уже в избранном');assert.ok(f.images.every(image=>image.template));
});
test('home, document and empty panes offer targeted split/grid with both two-pane orientations',async t=>{
 const f=await fixture(t);assert.equal(f.open({id:'home',pane:'p2',x:42,y:90}).shown,true);assert.equal(f.item('mouse-context-bookmark').enabled,false);f.item('mouse-context-split-y').click();await settle();assert.deepEqual(f.sent.at(-1),['mouse:context-action',{desk:'desk',id:'home',pane:'p2',action:'split-y'}]);
 f.prefs.slots.p2='doc';f.open({id:'doc',pane:'p2',x:42,y:90});f.item('mouse-context-layout-2-y').click();await settle();assert.deepEqual(f.sent.at(-1),['mouse:context-action',{desk:'desk',id:'doc',pane:'p2',action:'layout',count:2,axis:'y'}]);assert.equal(f.item('mouse-context-grid').submenu.length,10);
 f.prefs.slots.p2='';f.open({pane:'p2',x:799.9,y:599.9});assert.equal(f.item('mouse-context-bookmark').enabled,false);assert.equal(f.service.lastMenu.options.x,799);f.item('mouse-context-split-x').click();await settle();assert.deepEqual(f.sent.at(-1),['mouse:context-action',{desk:'desk',id:'',pane:'p2',action:'split-x'}]);
});
test('unplaced tabs remain actionable; AI side lane cannot split or replace the main layout',async t=>{
 const f=await fixture(t);assert.equal(f.open({id:'b',x:30,y:10}).shown,true);f.item('mouse-context-split-x').click();await settle();assert.deepEqual(f.sent.at(-1),['mouse:context-action',{desk:'desk',id:'b',pane:'',action:'split-x'}]);
 f.guest('side');for(const id of ['mouse-context-split-x','mouse-context-split-y','mouse-context-grid'])assert.equal(f.item(id).enabled,false);assert.equal(f.item('mouse-context-bookmark').enabled,true);f.prefs.locale='en';f.guest('a');assert.equal(f.item('mouse-context-bookmark').label,'Add to favorites');assert.equal(f.item('mouse-context-layout-2-y').label,'2 panes · stacked');
});
test('a stale native menu cannot affect another desktop, removed tab, navigation or reloaded private shell',async t=>{
 const f=await fixture(t);f.guest('a');let favorite=f.item('mouse-context-bookmark');f.bank.active='other';favorite.click();await settle();assert.equal(f.library.data.bookmarks.length,0);
 f.bank.active='desk';f.guest('a');favorite=f.item('mouse-context-bookmark');f.descriptors.delete('a');favorite.click();await settle();assert.equal(f.library.data.bookmarks.length,0);f.descriptors.set('a',{id:'a',lane:'main',url:'https://a.test/',title:'Owned page'});
 f.guest('a');favorite=f.item('mouse-context-bookmark');f.browser.tabs.get('a').navigationEpoch++;favorite.click();await settle();assert.equal(f.library.data.bookmarks.length,0);
 f.guest('a');const old=f.service.lastMenu;favorite=f.item('mouse-context-bookmark');f.wc.emit('did-start-navigation',{},'about:blank',false,true);favorite.click();await settle();assert.equal(old.shown,false);assert.equal(f.library.data.bookmarks.length,0);
});
test('trusted IPC rejects invalid coordinates and foreign tabs; private favorites use only their own Library',async t=>{
 const normal=await fixture(t),privateWindow=await fixture(t,{privateMode:true,platform:'win32'});for(const value of [null,[],{x:-1,y:3},{x:900,y:3},{x:NaN,y:3},{x:3,y:4,pane:'../../p1'},{x:3,y:4,url:'https://injected.test'}])assert.throws(()=>normal.open(value));assert.throws(()=>normal.handlers.get('mouse:context-menu')({}, {x:1,y:2}));assert.equal(normal.open({id:'other',x:1,y:2}).shown,false);assert.equal(normal.open({id:'a',pane:'p2',x:1,y:2}).shown,false);
 privateWindow.guest('a');privateWindow.item('mouse-context-bookmark').click();await privateWindow.library.flush();assert.equal(privateWindow.saved.quadroLibrary.bookmarks.length,1);assert.equal(normal.library.data.bookmarks.length,0);assert.ok(privateWindow.images.every(image=>!image.template));
 for(const url of ['file:///owned/document.pdf','mouse://document/doc','javascript:alert(1)','https://user:secret@example.test/']){privateWindow.descriptors.get('a').url=url;privateWindow.guest('a');assert.equal(privateWindow.item('mouse-context-bookmark').enabled,false);}
 normal.browser.dispose();assert.equal(normal.handlers.has('mouse:context-menu'),false);assert.equal(normal.wc.listenerCount('did-start-navigation'),0);
});
test('menu icons are small grayscale coverage bitmaps with distinct visible grid orientations',()=>{
 const x=iconBitmap('grid',{count:2,axis:'x'}),y=iconBitmap('grid',{count:2,axis:'y'}),star=iconBitmap('star');assert.deepEqual([x.width,x.height,x.scaleFactor],[32,32,2]);assert.notDeepEqual(x.data,y.data);
 for(const image of [x,y,star]){let solid=0,edge=0,clear=0;for(let at=0;at<image.data.length;at+=4){assert.equal(image.data[at],image.data[at+1]);assert.equal(image.data[at+1],image.data[at+2]);const alpha=image.data[at+3];assert.ok(image.data[at]<=alpha,'native bitmap RGB must be premultiplied');if(alpha===255){solid++;assert.equal(image.data[at],128);}else if(alpha)edge++;else{clear++;assert.equal(image.data[at],0,'transparent pixels must not carry gray');}}assert.ok(solid>15&&edge>15&&clear>100);}
 assert.deepEqual(args({id:'a',pane:'p1',x:0,y:0},{width:800,height:600}),{id:'a',pane:'p1',x:0,y:0});
});
test('layout-only popup reports its actual preset, preserves tab order and settles only when native menu closes',async t=>{
 const f=await fixture(t);let settled=false;const result=f.open({kind:'layout',x:40,y:560}).then(value=>{settled=true;return value;});await settle();assert.equal(settled,false);
 assert.equal(f.service.lastTarget.kind,'layout');assert.equal(f.service.lastMenu.items.length,10);assert.ok(f.service.lastMenu.items.every(item=>item.id.startsWith('mouse-context-layout-')));assert.deepEqual(f.service.lastMenu.items.filter(item=>item.checked).map(item=>item.id),['mouse-context-layout-2-x']);
 f.item('mouse-context-layout-2-y').click();await settle();assert.deepEqual(f.sent.at(-1),['mouse:context-action',{desk:'desk',id:'',pane:'p1',action:'layout',count:2,axis:'y',preserveOrder:true}]);f.service.lastMenu.closePopup();assert.deepEqual(await result,{shown:true,closed:true});
 f.prefs.tree.ratio=.42;const custom=f.open({kind:'layout',x:40,y:560});assert.deepEqual(f.service.lastMenu.items.filter(item=>item.checked).map(item=>item.id),['mouse-context-layout-custom']);assert.equal(f.item('mouse-context-layout-custom').label,'Своя сетка');assert.equal(f.item('mouse-context-layout-custom').enabled,false);f.service.lastMenu.closePopup();await custom;
 for(const value of [{kind:'unknown',x:1,y:2},{kind:'layout',id:'a',x:1,y:2},{kind:'layout',pane:'p1',x:1,y:2}])assert.throws(()=>f.open(value),/Некорректная/);
});
test('native pin command follows the selected pane and disables actions that would change its geometry',async t=>{
 const f=await fixture(t);f.guest('a');assert.equal(f.item('mouse-context-pin').label,'Закрепить окно');assert.equal(f.item('mouse-context-pin').enabled,true);f.item('mouse-context-pin').click();await settle();assert.deepEqual(f.sent.at(-1),['mouse:context-action',{desk:'desk',id:'a',pane:'p1',action:'pin'}]);
 f.prefs.pinnedPanes={p1:'a'};f.guest('a');assert.equal(f.item('mouse-context-pin').label,'Открепить окно');assert.equal(f.item('mouse-context-split-x').enabled,false);assert.equal(f.item('mouse-context-layout-4').enabled,false);assert.equal(f.item('mouse-context-layout-2-x').enabled,true);f.item('mouse-context-pin').click();await settle();assert.equal(f.sent.at(-1)[1].action,'unpin');
 f.open({id:'b',x:2,y:2});assert.equal(f.item('mouse-context-pin').enabled,false,'Unplaced tab has no pane to pin');f.guest('side');assert.equal(f.item('mouse-context-pin').enabled,false);
 assert.notDeepEqual(iconBitmap('pin').data,iconBitmap('pin',{filled:true}).data);
});
test('closed native window cleanup avoids its destroyed getter and still closes every guest through BrowserWorkspace.dispose',async t=>{
 const fs=require('node:fs'),vm=require('node:vm'),module={exports:{}};
 vm.runInNewContext(fs.readFileSync(require.resolve('./browser.cjs'),'utf8'),{module,exports:module.exports,require:id=>id==='electron'?{}:require(id),clearTimeout});
 const f=await fixture(t,{dispose:module.exports.BrowserWorkspace.prototype.dispose}),pages=[...f.browser.tabs.values()];
 const provider=f.browser.tabs.get('side');f.browser.tabs.delete('side');f.browser.providers.set('provider',provider);
 f.guest('a');const menu=f.service.lastMenu;f.win.once('closed',()=>f.browser.dispose());f.win.isDestroyed=()=>true;f.wc.isDestroyed=()=>true;
 Object.defineProperty(f.win,'webContents',{get(){throw Error('Native BrowserWindow has been destroyed');}});
 assert.doesNotThrow(()=>f.win.emit('closed'));assert.equal(f.browser.disposed,true);assert.equal(f.browser.tabs.size,0);assert.equal(f.browser.providers.size,0);
 assert.ok(pages.every(page=>page.view.webContents.dead&&page.view.webContents.closeOptions.waitForBeforeUnload===false),'The original workspace disposer closes every native guest');
 assert.equal(f.handlers.has('mouse:context-menu'),false);assert.equal(f.wc.listenerCount('did-start-navigation'),0);assert.equal(menu.shown,false);
 assert.doesNotThrow(()=>f.browser.dispose(),'Repeated disposal remains safe after native destruction');
});

test('tab mute changes only its live WebContents and a stale menu cannot mute a newly navigated page',async t=>{const f=await fixture(t);f.guest('a');const control=f.item('mouse-context-mute'),wc=f.browser.tabs.get('a').view.webContents;assert.equal(control.checked,false);control.click();await settle();assert.equal(wc.isAudioMuted(),true);assert.equal(f.browser.tabs.get('b').view.webContents.isAudioMuted(),false);f.guest('a');const stale=f.item('mouse-context-mute');f.descriptors.get('a').url='https://next.test/';stale.click();await settle();assert.equal(wc.isAudioMuted(),true);f.guest('a');f.item('mouse-context-mute').click();await settle();assert.equal(wc.isAudioMuted(),false);});
for(const platform of ['darwin','win32']) test('Desktop tray checkbox persists per site beside mute and does not alter audio or another profile'+' · '+platform,async t=>{
 const f=await fixture(t,{platform}),privateWindow=await fixture(t,{platform,privateMode:true}),{KEY}=require('./mouse-tray-notifications.cjs');f.guest('a');const control=f.item('mouse-context-tray-notifications');assert.equal(control.type,'checkbox');assert.equal(control.checked,true);assert.equal(control.label,'Показывать уведомления в трее');control.click();await f.service.flush();
 assert.equal(f.browser.mouseTrayNotifications.enabled('https://a.test/another'),false);assert.deepEqual(f.saved[KEY],{schema:1,disabledSites:['a.test']});assert.equal(f.browser.tabs.get('a').view.webContents.isAudioMuted(),false);assert.ok(f.sent.some(row=>row[0]==='browser:state'));
 f.guest('a');assert.equal(f.item('mouse-context-tray-notifications').checked,false);f.descriptors.get('b').url='https://a.test/second-window';f.open({id:'b',x:30,y:10});assert.equal(f.item('mouse-context-tray-notifications').checked,false);
 privateWindow.guest('a');assert.equal(privateWindow.item('mouse-context-tray-notifications').checked,true);assert.equal(privateWindow.saved[KEY],undefined);f.prefs.locale='en';f.guest('a');assert.equal(f.item('mouse-context-tray-notifications').label,'Show notifications in tray');f.item('mouse-context-tray-notifications').click();await f.service.flush();assert.equal(f.browser.mouseTrayNotifications.enabled('https://a.test/'),true);
});
for(const platform of ['darwin','win32']) test('Desktop tray checkbox refuses stale URL, room, shell and privacy targets and is absent for internal pages or other platforms'+' · '+platform,async t=>{
 let available=true;const f=await fixture(t,{platform,isAvailable:()=>available}),{KEY}=require('./mouse-tray-notifications.cjs');
 for(const mutate of [()=>{f.descriptors.get('a').url='https://changed.test/';},()=>{f.bank.active='other';},()=>{f.wc.emit('did-start-navigation',{},'about:blank',false,true);},()=>{available=false;}]){
  f.bank.active='desk';f.descriptors.get('a').url='https://a.test/';available=true;f.guest('a');const item=f.item('mouse-context-tray-notifications');mutate();item.click();await settle();assert.equal(f.saved[KEY],undefined);
 }
 assert.equal(f.browser.mouseTrayNotifications.enabled('https://a.test/'),false);available=true;assert.equal(f.browser.mouseTrayNotifications.enabled('https://a.test/'),true);
 f.bank.active='desk';f.open({id:'home',pane:'p2',x:2,y:2});assert.equal(f.item('mouse-context-tray-notifications'),undefined);f.prefs.slots.p2='doc';f.open({id:'doc',pane:'p2',x:2,y:2});assert.equal(f.item('mouse-context-tray-notifications'),undefined);
 for(const platform of ['linux']){const other=await fixture(t,{platform});other.guest('a');assert.equal(other.item('mouse-context-tray-notifications'),undefined);assert.equal(other.browser.mouseTrayNotifications,undefined);assert.equal(other.item('mouse-context-layout-custom'),undefined);assert.equal(other.item('mouse-context-grid').submenu.length,9);assert.equal(other.saved[KEY],undefined);}
});
for(const platform of ['darwin','win32']) test('Desktop grid selection follows actual preset geometry and orientation regardless of leaf IDs, with one custom indicator'+' · '+platform,async t=>{
 const f=await fixture(t,{platform}),{GRID}=require('./mouse-context-menu.cjs');
 for(const preset of GRID){let serial=70;const rename=node=>node.id?{id:'p'+(++serial)}:{...node,a:rename(node.a),b:rename(node.b)};const tree=Layout.preset(preset.count);if(preset.count===2)tree.axis=preset.axis;f.prefs.tree=rename(tree);f.prefs.slots={};f.prefs.active=Layout.leaves(f.prefs.tree)[0];
  const menu=f.open({kind:'layout',x:40,y:560});assert.deepEqual(f.service.lastMenu.items.filter(item=>item.checked).map(item=>item.id),['mouse-context-layout-'+preset.count+(preset.axis?'-'+preset.axis:'')]);assert.equal(f.item('mouse-context-layout-custom').enabled,false);f.service.lastMenu.closePopup();await menu;
 }
 for(const tree of [{axis:'x',ratio:.42,a:{id:'p71'},b:{id:'p72'}},Layout.preset(5)]){f.prefs.tree=tree;f.prefs.active=Layout.leaves(tree)[0];const menu=f.open({kind:'layout',x:40,y:560});assert.deepEqual(f.service.lastMenu.items.filter(item=>item.checked).map(item=>item.id),['mouse-context-layout-custom']);assert.equal(f.item('mouse-context-layout-custom').click,undefined);f.service.lastMenu.closePopup();await menu;}
});

// Run the installed retained observers against the actual production menu
// builders. Only Electron's object defaults are represented by this test host;
// native input, popup rendering and persistence remain separate CI gates.
function retainedMenuObserver(name){
 const fs=require('node:fs'),filename=require.resolve(name),module={exports:{}};
 const source=fs.readFileSync(filename,'utf8');
 Function('require','module','exports',source)(id=>id==='electron'||['./mouse-631-smoke-helpers.cjs','./mouse-633-smoke-helpers.cjs'].includes(id)?{}:require(id),module,module.exports);
 return module.exports;
}
const retained633=retainedMenuObserver('./mouse-633-context-smoke.cjs'),retained635=retainedMenuObserver('./mouse-635-layout-smoke.cjs'),retainedMenu=require('./mouse-664-windows-retained-menu-contract.cjs');
const WIN64_MENU=Object.freeze({platform:'win32',version:'6.0.64'});
function nativeMenuItems(templates){return templates.map(item=>{
 const image=item.icon;
 return{...item,id:item.id||'',type:item.type||(item.submenu?'submenu':'normal'),enabled:item.enabled!==false,visible:item.visible!==false,role:item.role||'',...(item.type==='checkbox'?{checked:item.checked===true}:{}),...(image?{icon:{isEmpty:()=>false,getSize:()=>({width:image.width/image.scaleFactor,height:image.height/image.scaleFactor})}}:{}),...(item.submenu?{submenu:{items:nativeMenuItems(item.submenu)}}:{})};
});}
function retainedGuestRows(items){return items.map(item=>({...retained633.menuItemReadback(item),...(item.icon?{icon:{logicalSize:item.icon.getSize()}}:{}),...(item.submenu?{submenu:retainedGuestRows(item.submenu.items)}:{})}));}
async function retainedMenuFixture(t,{platform='win32',privateMode=false}={}){
 const state={available:true,globalEnabled:false,back:false,forward:false},f=await fixture(t,{platform,privateMode,isAvailable:()=>state.available});
 const {AdBlockExceptions}=require('./mouse-adblock-exceptions.cjs');f.browser.mouseAdBlockExceptions=await new AdBlockExceptions({store:f.store,isPrivate:()=>f.browser.privateMode}).initialize();f.browser.mouseAdBlockEnabled=()=>state.globalEnabled;
 const wc=f.browser.tabs.get('a').view.webContents;wc.navigationHistory={canGoBack:()=>state.back,canGoForward:()=>state.forward};
 const scope={platform,version:'6.0.64'};
 function guest(){const legacy=require('./context-menu.cjs').template(wc,{});assert.equal(f.guest('a',legacy).shown,true);return{items:retainedGuestRows(nativeMenuItems(f.service.lastMenu.items)),controls:retained633.contextControls(f.browser,wc,scope)};}
 async function footer(){const closed=f.open({kind:'layout',x:40,y:560}),row={target:f.service.lastTarget,items:nativeMenuItems(f.service.lastMenu.items).map(item=>retained635.layoutMenuReadback(item,scope)),controls:retainedMenu.layoutControls(f.browser,{preserveOrder:true})};f.service.lastMenu.closePopup();await closed;return row;}
 return{...f,state,wc,scope,guest,footer};
}
test('Windows64 retained guest inventory follows the complete production menu and independent live controls',async t=>{
 const f=await retainedMenuFixture(t),check=()=>{const value=f.guest();retained633.assertGuestMenu(value.items,value.controls,f.scope);return value;};
 let value=check();assert.equal(value.items.length,13);assert.deepEqual(value.items.slice(9).map(item=>item.label),['','Назад','Вперёд','Обновить']);assert.equal(value.items[2].checked,true);assert.equal(value.items[3].checked,false);assert.equal(value.items[3].enabled,false);
 f.item('mouse-context-bookmark').click();await f.library.flush();value=check();assert.equal(value.items[0].enabled,false);assert.equal(value.items[0].label,'Уже в избранном');
 f.item('mouse-context-tray-notifications').click();await f.service.flush();f.wc.audioMuted=true;f.state.globalEnabled=true;value=check();assert.equal(value.items[1].checked,true);assert.equal(value.items[2].checked,false);assert.equal(value.items[3].checked,true);
 await f.browser.mouseAdBlockExceptions.add('https://a.test/other');value=check();assert.equal(value.items[3].checked,false);assert.equal(value.items[3].enabled,true);
 f.state.available=false;value=check();assert.equal(value.items[2].checked,false);assert.equal(value.items[2].enabled,false);f.state.available=true;
 f.prefs.locale='en';f.state.back=true;f.state.forward=true;value=check();assert.deepEqual(value.items.slice(10).map(item=>item.label),['Back','Forward','Reload']);assert.deepEqual(value.items.slice(10).map(item=>item.enabled),[true,true,true]);
 const privateWindow=await retainedMenuFixture(t,{privateMode:true});privateWindow.state.globalEnabled=true;const privateValue=privateWindow.guest();retained633.assertGuestMenu(privateValue.items,privateValue.controls,privateWindow.scope);assert.equal(privateValue.items[2].checked,true);assert.equal(privateValue.items[3].checked,true);assert.equal(privateValue.items[3].enabled,false);assert.equal(privateValue.controls.adBlock.privateMode,true);assert.equal(f.browser.mouseTrayNotifications.enabled('https://a.test/'),false);
});
test('Windows64 retained guest inventory refuses missing, reordered, stale or malformed current menu evidence',async t=>{
 const f=await retainedMenuFixture(t),value=f.guest(),reject=change=>{const altered=structuredClone(value);change(altered);assert.throws(()=>retained633.assertGuestMenu(altered.items,altered.controls,f.scope),assert.AssertionError);};
 for(const change of [
  v=>v.items.splice(2,1),v=>v.items.push({...v.items[12]}),v=>[v.items[2],v.items[3]]=[v.items[3],v.items[2]],v=>v.items[2].id='mouse-context-mute',
  v=>v.items[2].checked=false,v=>v.items[2].enabled=false,v=>delete v.items[2].checked,v=>v.items[2].type='normal',v=>v.items[2].visible=false,v=>v.items[2].role='copy',
  v=>v.items[1].checked=true,v=>v.items[3].checked=true,v=>v.items[3].enabled=true,v=>v.items[4].type='normal',v=>delete v.items[0].icon,v=>v.items[5].icon.logicalSize.width=32,
  v=>v.items[8].submenu.pop(),v=>v.items[8].submenu[0].id='mouse-context-layout-2-x',v=>v.items[8].submenu[1].checked=false,v=>v.items[8].submenu[2].checked=true,
  v=>v.items[8].submenu[9].checked=true,v=>v.items[8].submenu[9].enabled=true,v=>v.items[8].submenu[9].icon={logicalSize:{width:16,height:16}},v=>v.items[8].submenu[9].type='normal',
  v=>delete v.items[8].submenu[3].icon,v=>v.items[8].submenu[3].icon.logicalSize.height=32,v=>v.controls.layout.preferences.tree.ratio=.53,
  v=>v.items[9].type='normal',v=>v.items[10].enabled=true,v=>[v.items[10],v.items[11]]=[v.items[11],v.items[10]]
 ])reject(change);
});
test('Windows64 retained footer and guest readers follow all actual presets, custom resize and pin geometry',async t=>{
 const f=await retainedMenuFixture(t),presets=[{count:1},{count:2,axis:'x'},{count:2,axis:'y'},{count:3},{count:4},{count:6},{count:8},{count:9},{count:12}];
 const setTree=tree=>{f.prefs.tree=tree;const panes=Layout.leaves(tree);f.prefs.slots=Object.fromEntries(panes.map((id,n)=>[id,n===0?'a':n===1?'home':'']));f.prefs.active=panes[0];f.prefs.pinnedPanes={};};
 for(const preset of presets){let serial=40;const rename=node=>node.id?{id:'p'+(++serial)}:{...node,a:rename(node.a),b:rename(node.b)},tree=Layout.preset(preset.count);if(preset.axis)tree.axis=preset.axis;setTree(rename(tree));const footer=await f.footer();retained635.assertFooterMenu(footer,f.scope);assert.deepEqual(footer.items.filter(item=>item.checked).map(item=>item.id),['mouse-context-layout-'+preset.count+(preset.axis?'-'+preset.axis:'')]);assert.ok(footer.items.slice(0,9).every(item=>item.hasIcon));assert.equal(footer.items[9].hasIcon,false);const guest=f.guest();retained633.assertGuestMenu(guest.items,guest.controls,f.scope);}
 for(const tree of [{axis:'x',ratio:.53,a:{id:'p1'},b:{id:'p2'}},Layout.preset(5)]){setTree(tree);const footer=await f.footer();retained635.assertFooterMenu(footer,f.scope);assert.deepEqual(footer.items.filter(item=>item.checked).map(item=>item.id),['mouse-context-layout-custom']);assert.equal(footer.items[9].enabled,false);const guest=f.guest();retained633.assertGuestMenu(guest.items,guest.controls,f.scope);const forged=structuredClone(footer);forged.items[9].checked=false;assert.throws(()=>retained635.assertFooterMenu(forged,f.scope),assert.AssertionError);}
 setTree(Layout.preset(2));f.prefs.pinnedPanes={p1:'a'};const pinned=await f.footer();retained635.assertFooterMenu(pinned,f.scope);assert.equal(pinned.items[1].enabled,true);assert.equal(pinned.items[4].enabled,false);const guest=f.guest();retained633.assertGuestMenu(guest.items,guest.controls,f.scope);assert.equal(guest.items[6].enabled,false);assert.equal(guest.items[7].enabled,false);
 for(const change of [v=>v.items.pop(),v=>v.items[9].enabled=true,v=>v.items[9].hasIcon=true,v=>v.items[0].hasIcon=false,v=>v.items[4].enabled=true,v=>v.items[0].role='copy',v=>v.items[0].visible=false]){const forged=structuredClone(pinned);change(forged);assert.throws(()=>retained635.assertFooterMenu(forged,f.scope),assert.AssertionError);}
});
test('Windows64 retained menu routing preserves historical inventories outside the exact platform and version',async t=>{
 const f=await retainedMenuFixture(t,{platform:'linux'}),value=f.guest(),footer=await f.footer();
 assert.equal(value.items.length,12);assert.equal(value.items[7].submenu.length,9);assert.equal(footer.items.length,9);
 for(const scope of [undefined,{platform:'win32',version:'6.0.63'},{platform:'darwin',version:'6.0.64'},{platform:'linux',version:'6.0.64'}]){assert.deepEqual(retained633.contextControls(f.browser,f.wc,scope),value.controls);retained633.assertGuestMenu(value.items,value.controls,scope);retained635.assertFooterMenu(footer,scope);}
 assert.throws(()=>retained633.assertGuestMenu(value.items,value.controls,WIN64_MENU),assert.AssertionError);assert.throws(()=>retained635.assertFooterMenu(footer,WIN64_MENU),assert.AssertionError);
});

test('only real safe guest links offer the guarded adjacent action beside the original new-tab command',async t=>{
 const f=await fixture(t),page=f.browser.tabs.get('a'),url='https://example.test/read?q=1#mark';
 const show=linkURL=>{
  const legacy=require('./context-menu.cjs').template(page.view.webContents,{linkURL,selectionText:"Selected"},{open:()=>{}});
  f.browser.mouseContextMenu(page,{linkURL},legacy);return f.item('mouse-context-open-adjacent');
 };
 for(const unsafe of [undefined,'','javascript:alert(1)','file:///tmp/a','https://name:pw@host.test/','https://bad.test/\n','https://long.test/'+'x'.repeat(8192)])assert.equal(show(unsafe),undefined);
 for(const [locale,title] of [['ru','Открыть ссылку в окне рядом'],['en','Open link in an adjacent pane']]){
  f.prefs.locale=locale;
  const item=show(url),rows=f.service.lastMenu.items;
  assert.equal(item.label,title);assert.ok(item.icon);assert.equal(rows[rows.indexOf(item)-1].label,locale==='en'?'Open link in new tab':'Открыть ссылку в новой вкладке');
  item.click();assert.deepEqual(f.sent.at(-1),['mouse:context-action',{action:'open-adjacent',desk:'desk',pane:'p1',id:'a',url}]);
  const count=f.sent.length;page.navigationEpoch++;item.click();assert.equal(f.sent.length,count);
 }
 assert.notDeepEqual(iconBitmap('target').data,iconBitmap('grid').data);
});

test('live link menu sends labels only, cannot replay a click or act after navigation',async t=>{
 const f=await fixture(t,{platform:process.platform==='win32'?'win32':'darwin'});
 f.win.mouseShellView={};
 assert.equal(await f.open({kind:'page-menu-ready'}),true);
 let copies=0,focused=0;f.wc.focus=()=>{focused++;};
 const a=f.browser.tabs.get('a'),legacy=[{label:'Копировать адрес ссылки',click:()=>copies++}];
 const present=()=>{
  const before=focused;f.browser.mouseContextMenu(a,{linkURL:'https://example.org/no-secret-in-descriptor'},legacy);
  assert.equal(focused,before+1);
  const [channel,msg]=f.sent.at(-1);
  assert.equal(channel,'mouse:context-action');assert.equal(msg.action,'page-menu');
  assert.equal(JSON.stringify(msg).includes('no-secret-in-descriptor'),false);
  assert.ok(msg.rows.some(row=>row.label==='Открыть ссылку в окне рядом'));
  assert.ok(msg.rows.some(row=>row.children?.length>=9));
  return{kind:'page-menu',serial:msg.serial,command:msg.rows.find(row=>row.label==='Копировать адрес ссылки').command};
 };
 const first=present();
 f.wc.emit('did-start-navigation',{},'about:blank',false,false);
 f.wc.emit('did-start-navigation',{},'about:blank#anchor',true,true);
 assert.equal(await f.open(first),true);assert.equal(copies,1);
 assert.equal(await f.open(first),false);
 const next=present();a.navigationEpoch++;assert.equal(await f.open(next),false);
 const cancelled=present();assert.equal(await f.open({...cancelled,command:null}),true);assert.equal(await f.open(cancelled),false);
 const wrong=present();assert.equal(await f.open({...wrong,command:-1}),false);
 const old=present(),fresh=present();assert.equal(await f.open(old),false);assert.equal(await f.open(fresh),true);assert.equal(copies,2);
});
test('Google Translate page command follows Mouse locale, the actual right-clicked page and the signed default',async t=>{
 const {createPageTranslation}=require('./mouse-page-translation.cjs');
 for(const platform of ['darwin','win32']){
  const f=await fixture(t,{platform}),page=f.browser.tabs.get('a'),opens=[];
  f.descriptors.get('a').url='https://www.example.org/doc?q=hello#paragraph';
  let enabled=true;
  const reads=[];
  f.browser.pageStateChanged=()=>{};
  page.view.webContents.executeJavaScriptInIsolatedWorld=async (world,js)=>{reads.push([world,js[0].code]);return {texts:[]};};
  f.browser.mouseOpenFrom=(owner,to)=>opens.push({owner,to});
  f.browser.mouseTranslation=createPageTranslation({browser:f.browser,available:()=>true,locale:()=>f.prefs.locale,
   extensions:{chromiumId:id=>enabled?id:null}});
  f.guest('a');
  const row=f.item('mouse-context-translate');
  assert.equal(row.label,'Перевести страницу на русский');assert.equal(opens.length,0);
  page.navigationEpoch++;row.click();assert.equal(opens.length,0);
  f.prefs.locale='en';f.guest('a');
  assert.equal(f.item('mouse-context-translate').label,'Translate page to English');
  f.item('mouse-context-translate').click();await settle();
  assert.deepEqual(opens,[]);
  assert.equal(reads[0][0],1492);assert.match(reads[0][1],/collect/);
  assert.ok(row.icon);assert.equal(row.icon.template,platform==='darwin');
  const mute=f.item('mouse-context-mute');
  assert.ok(mute.icon);assert.notDeepEqual(row.icon.data,mute.icon.data);
  mute.click();await settle();f.guest('a');
  const unmute=f.item('mouse-context-mute');
  assert.equal(unmute.checked,true);assert.equal(unmute.label,'Unmute tab');
  assert.notDeepEqual(mute.icon.data,unmute.icon.data);
  enabled=false;f.guest('a');assert.ok(!f.item('mouse-context-translate'));
 }
});

test('connector switch in a live context menu belongs only to the clicked chat and one current navigation',async t=>{
 const f=await fixture(t);
 f.win.mouseShellView={};
 assert.equal(await f.open({kind:'page-menu-ready'}),true);
 let enabled=false;
 f.browser.mouseAIContextItem=id=>id==='a'?{id:'mouse-context-ai-access',label:'Доступ коннектора ИИ',type:'checkbox',checked:enabled,click:()=>{enabled=!enabled;}}:null;
 const menu=id=>{
  f.browser.mouseContextMenu(f.browser.tabs.get(id),{},[]);
  const msg=f.sent.at(-1)[1],row=msg.rows.find(r=>r.aiSwitch);
  return row&&{checked:row.checked,run:()=>f.open({kind:'page-menu',serial:msg.serial,command:row.command})};
 };
 assert.equal(menu('side'),undefined);
 const a=menu('a');assert.equal(a.checked,false);assert.equal(await a.run(),true);
 assert.equal(enabled,true);assert.equal(await a.run(),false);
 const stale=menu('a');assert.equal(stale.checked,true);
 f.browser.tabs.get('a').navigationEpoch=5;
 assert.equal(await stale.run(),false);assert.equal(enabled,true);
 assert.equal(await menu('a').run(),true);assert.equal(enabled,false);
});
