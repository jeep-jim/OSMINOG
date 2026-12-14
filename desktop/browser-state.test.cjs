'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Module=require('node:module'),{EventEmitter}=require('node:events');
const load=Module._load;
class View{constructor(){this.webContents=new EventEmitter();Object.assign(this.webContents,{navigationHistory:{canGoBack:()=>false,canGoForward:()=>false},setWindowOpenHandler(){},loadURL:async url=>{this.url=url},getURL:()=>this.url,isDestroyed:()=>false,close:()=>{this.closed=true},executeJavaScript:async()=>({text:'page'})});}addChildView(){}removeChildView(){}setBounds(x){this.bounds=x}setVisible(x){this.visible=x}}
Module._load=function(id,...args){if(id==='electron')return{View,WebContentsView:View,session:{fromPartition:()=>({setPermissionCheckHandler(){},setPermissionRequestHandler(){},on(){}})},clipboard:{writeText(){}},dialog:{}};return load.call(this,id,...args)};
const {BrowserWorkspace,address}=require('./browser.cjs');Module._load=load;
const host=()=>Object.assign(new EventEmitter(),{webContents:Object.assign(new EventEmitter(),{send(){}}),contentView:{addChildView(){},removeChildView(){}},isDestroyed:()=>false,getContentSize:()=>[1440,900]});
const storage=()=>{let data={};return{get:async()=>structuredClone(data),set:async x=>Object.assign(data,structuredClone(x))}};
test('94 native reopen creates exactly the history-authorized URL once',async()=>{
 const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});
 const calls=[],approved='https://history.example/saved?x=1';let taken=false;
 b.mouseDesktops={homeShell:{verify:(ticket,id)=>ticket==='reopen-ticket'&&id==='window:reopen',takeReopen(ticket,url){calls.push({ticket,url});if(taken||ticket!=='reopen-ticket'||url!==approved)return false;taken=true;return true;}}};
 const homeShell={ticket:'reopen-ticket'};
 await assert.rejects(b.command('open',{url:'https://other.example/',lane:'main',homeShell}));assert.equal(b.tabs.size,0);
 const result=await b.command('open',{url:approved,lane:'main',homeShell});assert.equal(b.get(result.id).url,approved);assert.equal(b.tabs.size,1);
 await assert.rejects(b.command('open',{url:approved,lane:'main',homeShell}));assert.equal(b.tabs.size,1);
 assert.deepEqual(calls.map(x=>x.url),['https://other.example/',approved,approved]);
});
test('94 native reopen checks Stop after an asynchronous wrapper and before creating a view',async()=>{
 const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});let live=true,receipts=0,release,entered;
 b.mouseDesktops={homeShell:{verify:()=>live,takeReopen(){receipts++;return true;}}};
 const waiting=new Promise(resolve=>{entered=resolve;}),barrier=new Promise(resolve=>{release=resolve;}),original=b.command.bind(b);
 b.command=async(action,args)=>{entered();await barrier;return original(action,args);};
 const opening=b.command('open',{url:'https://history.example/',lane:'main',homeShell:{ticket:'reopen-ticket'}});
 await waiting;live=false;release();await assert.rejects(opening);assert.equal(b.tabs.size,0);assert.equal(receipts,0);
});
test('94 native reopen rejects malformed tickets and side panes while ordinary open stays available',async()=>{
 const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});let receipts=0;
 b.mouseDesktops={homeShell:{verify:(ticket,id)=>ticket==='reopen-ticket'&&id==='window:reopen',takeReopen(){receipts++;return true;}}};
 for(const args of [{homeShell:null},{homeShell:{ticket:'wrong'}},{homeShell:{ticket:'reopen-ticket',url:'https://other.example/'}},{homeShell:{ticket:'reopen-ticket'},lane:'side'}])await assert.rejects(b.command('open',{url:'https://history.example/',lane:'main',...args}));
 assert.equal(b.tabs.size,0);assert.equal(receipts,0);
 const ordinary=await b.command('open',{url:'https://manual.example/',lane:'side'});assert.equal(b.get(ordinary.id).lane,'side');assert.equal(receipts,0);
});
test('94 browser IPC rejects a scoped marker on unrelated commands before wrapper effects',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require.resolve('./mouse-main.cjs'),'utf8');
 const start=source.indexOf(" ipcMain.handle('mouse:browser',"),end=source.indexOf(' if(signedUpgradeProbeAllowed())',start);assert.ok(start>=0&&end>start);
 let handler;const calls=[],browser={mouseDesktops:{homeShell:{verify:(ticket,id)=>ticket==='reopen-ticket'&&id==='window:reopen'}},command:(action,args)=>{calls.push({action,args});return true;}};
 vm.runInNewContext(source.slice(start,end),{ipcMain:{handle:(_name,fn)=>{handler=fn;}},trusted:event=>assert.equal(event.trusted,true),allowed:new Set(['open','navigate','reload']),browser,require});
 const event={trusted:true},homeShell={ticket:'reopen-ticket'};
 for(const action of ['navigate','reload'])assert.throws(()=>handler(event,action,{homeShell}));
 assert.throws(()=>handler(event,'open',{url:'https://history.example/',lane:'side',homeShell}));assert.equal(calls.length,0);
 assert.equal(handler(event,'open',{url:'https://history.example/',lane:'main',homeShell}),true);assert.equal(calls.length,1);
 assert.equal(handler(event,'reload',{id:'manual'}),true);assert.equal(calls.length,2);
});
test('restores local browser lanes and provider conversations; rejects another project',async()=>{
 const store=storage(),b=new BrowserWorkspace(host(),store);await b.command('project',{id:'work'});const tab=b.open({url:'https://example.com'}),side=b.open({url:'https://example.org',lane:'side'});const ai=b.selectProvider('chatgpt','draft-1');await b.save();
 const restored=new BrowserWorkspace(host(),store);await restored.command('project',{id:'work'});assert.deepEqual(restored.state().tabs.map(t=>t.lane),['main','side']);assert.equal(restored.state().sessions.length,1);
 await b.command('project',{id:'other'});await assert.rejects(b.command('capture',{id:tab.id}),/проект/);await assert.rejects(b.command('activate-provider',{id:ai.id}),/проект/);assert.equal(b.state().sessions.length,0);b.layout([{id:ai.id,x:0,y:0,width:100,height:100}]);assert.equal(ai.view.visible,false);
 await b.command('project',{id:'work'});await b.command('close',{id:side.id});await b.command('close-provider',{id:ai.id});await b.save();const again=new BrowserWorkspace(host(),store);await again.command('project',{id:'work'});assert.equal(again.state().tabs.length,1);assert.equal(again.state().sessions.length,0);
});
test('tab changes preserve live view identity; validates URLs and clamps native bounds',async()=>{
 const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});const a=b.open({url:'example.com'}),view=b.get(a.id).view;b.layout([{id:a.id,x:1400,y:880,width:500,height:100}]);assert.deepEqual(view.bounds,{x:1400,y:880,width:40,height:20});b.layout([]);assert.equal(view.visible,false);b.layout([{id:a.id,x:0,y:0,width:800,height:500}]);assert.equal(b.get(a.id).view,view);assert.equal(view.visible,true);for(const url of ['file:///etc/passwd','javascript:alert(1)','https://name:password@example.com'])assert.throws(()=>address(url));
});

test('fresh context includes hidden main tabs, isolates projects, and only shares peer AI with explicit scope',async()=>{
 const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});
 const a=b.open({url:'https://example.com'}),hidden=b.open({url:'https://example.org'}),ai=b.selectProvider('chatgpt','peer'),ordinaryAI=b.open({url:'https://claude.ai','lane':'side'});
 await b.command('context-scope',{all:true});let text='first';b.get(hidden.id).view.webContents.executeJavaScript=async()=>({text});
 b.layout([{id:a.id,x:0,y:0,width:100,height:100}]);
 let pages=await b.command('context',{all:true});assert.deepEqual(pages.map(p=>p.id),[a.id,hidden.id]);assert.equal(pages[1].text,'first');text='changed';pages=await b.command('context',{all:true});assert.equal(pages[1].text,'changed');
 pages=await b.command('context',{all:true,includeChats:true,excludeId:ai.id});assert.equal(pages.some(p=>p.id===ordinaryAI.id),true);assert.equal(pages.some(p=>p.id===ai.id),false);
 await b.command('project',{id:'other'});assert.deepEqual(await b.command('context',{all:true,includeChats:true}),[]);
});
test('provider tabs navigate in place and normal pages cannot enable the original-chat connector',async()=>{
 const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});const ai=b.selectProvider('chatgpt','peer'),wc=ai.view.webContents;wc.send=()=>{};
 await b.command('context-enable',{id:ai.id,enabled:true});assert.equal(ai.contextOrigin,undefined);
 await b.command('navigate',{id:ai.id,url:'https://example.com'});assert.equal(b.get(ai.id).view.webContents,wc);
 assert.equal((await b.command('context-enable',{id:ai.id,enabled:true})).enabled,false);
 await b.command('context-enable',{id:ai.id,enabled:false});assert.equal(ai.contextOrigin,undefined);
});
test('project switch while reading rejects stale context',async()=>{
 const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});const t=b.open({url:'https://example.com'});b.get(t.id).view.webContents.executeJavaScript=async()=>{await b.command('project',{id:'other'});return{text:'private old project'}};
 await b.command('context-scope',{all:true});await assert.rejects(b.command('context',{all:true}),/Проект.*изменился/);
});

test('unchanged layouts do not hide/show views or reset their bounds',async()=>{
 const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});
 const t=b.open({url:'https://example.com'}),view=b.get(t.id).view;
 let visibility=0,bounds=0;const visible=view.setVisible.bind(view),resize=view.setBounds.bind(view);
 view.setVisible=x=>{visibility++;visible(x)};view.setBounds=x=>{bounds++;resize(x)};
 const panels=[{id:t.id,x:20,y:40,width:400,height:600}];b.layout(panels);
 for(let i=0;i<100;i++)b.layout(panels);
 assert.equal(visibility,1);assert.equal(bounds,1);assert.equal(view.visible,true);
 b.layout([{...panels[0],width:500}]);assert.equal(visibility,1);assert.equal(bounds,2);
 b.layout([]);b.layout([]);assert.equal(visibility,2);assert.equal(view.visible,false);
});

test('late provider requests cannot switch the visible project',async()=>{
 const {Providers}=require('./provider.cjs');let switches=0;
 const browser={project:'current-project',command:async()=>{switches++}};
 const result=await Providers.prototype.runtime.call({browser},{type:'BC_PROVIDER_DISCOVER',provider:'gpt'},'previous-project');
 assert.equal(result.ok,false);assert.match(result.error,/Проект изменился/);assert.equal(switches,0);assert.equal(browser.project,'current-project');
});

test('eye scope excludes unselected pages and includes explicitly selected peer chat',async()=>{const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});const a=b.open({url:'https://example.com'}),peer=b.open({url:'https://chat.deepseek.com/'});await b.command('context-scope',{ids:[peer.id,'@canvas']});assert.deepEqual((await b.command('context',{all:true,includeChats:true})).map(x=>x.id),[peer.id]);await b.command('context-scope',{ids:[]});assert.deepEqual(await b.command('context',{all:true}),[])});
test('scroll clips native content without resizing its document',async()=>{const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});const a=b.open({url:'https://example.com'});b.layout([{id:a.id,x:100,y:-100,width:500,height:600,clip:{x:100,y:80,width:500,height:420}}]);const t=b.get(a.id);assert.deepEqual(t.view.bounds,{x:0,y:-180,width:500,height:600});assert.deepEqual(t.clipView.bounds,{x:100,y:80,width:500,height:420});b.layout([]);assert.equal(t.clipView.visible,false)});

test('background execution sessions never replace visible AI, persist or appear as duplicate tabs',async()=>{const store=storage(),b=new BrowserWorkspace(host(),store);await b.command('project',{id:'work'});const visible=b.selectProvider('chatgpt','main'),service=b.selectProvider('claude','workspace:turn',{background:true});assert.equal(b.ai,visible);assert.equal(service.visible,false);assert.equal(b.state().sessions.length,1);await b.save();assert.equal((await store.get()).browserSessions.work.length,1);b.releaseService('workspace:turn');assert(service.view.closed);assert.equal(b.providers.size,1)});

test('workspace context is available by default; explicit revocation survives project switches',async()=>{
 const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});const a=b.open({url:'https://example.com'});
 assert.equal(b.contextScope,null);assert.deepEqual((await b.command('context',{all:true,automatic:true})).map(x=>x.id),[a.id]);
 await b.command('context-scope',{ids:[]});assert.deepEqual(await b.command('context',{all:true,automatic:true}),[]);
 const revision=b.contextRevision;await b.command('project',{id:'other'});assert.equal(b.contextScope,null);assert(b.contextRevision>revision);assert.deepEqual(await b.command('context',{all:true}),[]);
 await b.command('project',{id:'work'});assert.deepEqual(b.contextScope,[]);assert.deepEqual(await b.command('context',{all:true}),[]);
 await b.command('context-scope',{all:true});b.open({url:'https://example.org'});assert.equal((await b.command('context',{all:true})).length,2);
 await b.command('project',{id:'other'});await b.command('project',{id:'work'});assert.equal(b.contextScope,null);
});

test('code iframe navigation leaves native chat visible; host navigation hides it',async()=>{
 const win=host(),b=new BrowserWorkspace(win,storage());await b.command('project',{id:'work'});const t=b.open({url:'https://example.com',lane:'side'});b.layout([{id:t.id,x:900,y:100,width:400,height:600}]);
 win.webContents.emit('did-start-navigation',{},'osminog-code://project/index.html',false,false);win.webContents.emit('did-start-loading');assert.equal(b.get(t.id).view.visible,true);
 win.webContents.emit('did-start-navigation',{},'file:///editor.html',false,true);assert.equal(b.get(t.id).view.visible,false);
});

test('a lower AI preview retains its chat relation on disk and closes with that chat only',async()=>{
 const store=storage(),b=new BrowserWorkspace(host(),store);await b.command('project',{id:'work'});
 const main=b.open({url:'https://main.example'}),chat=b.open({url:'https://chat.example',lane:'side'}),preview=b.open({url:'https://source.example',lane:'side',previewOf:chat.id});
 await b.save();const restored=new BrowserWorkspace(host(),store);await restored.command('project',{id:'work'});
 assert.equal(restored.get(preview.id).previewOf,chat.id);assert.equal(restored.state().tabs.find(t=>t.id===preview.id).lane,'side');
 const mainView=restored.get(main.id).view,chatView=restored.get(chat.id).view,previewView=restored.get(preview.id).view;
 await restored.command('close',{id:chat.id});assert.equal(chatView.closed,true);assert.equal(previewView.closed,true);
 assert.deepEqual(restored.state().tabs.map(t=>t.id),[main.id]);assert.equal(restored.get(main.id).view,mainView);assert.equal(mainView.closed,undefined);
});

test('AI outbound same-window links call the preview route without navigating the chat or main pages',async()=>{
 const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});
 const chat=b.get(b.open({url:'https://chat.example/conversation',lane:'side'}).id),main=b.get(b.open({url:'https://main.example'}).id),opened=[];
 b.mousePreviewNavigation=require('./mouse-ai-preview.cjs').outboundNavigation;b.mouseOpenFrom=(parent,url)=>opened.push({parent:parent.id,url});
 let prevented=0;const event={preventDefault(){prevented++}};
 chat.view.webContents.emit('will-navigate',event,'https://source.example/article');assert.equal(prevented,1);assert.deepEqual(opened,[{parent:chat.id,url:'https://source.example/article'}]);assert.equal(chat.view.webContents.getURL(),'https://chat.example/conversation');
 chat.view.webContents.emit('will-navigate',event,'https://chat.example/next');main.view.webContents.emit('will-navigate',event,'https://source.example/normal');assert.equal(prevented,1);assert.equal(opened.length,1);
});

test('navigation retains a known favicon when Electron suppresses the same URL set',async()=>{
 const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});
 const page=b.get(b.open({url:'https://first.example/page/3/'}).id),wc=page.view.webContents,icon='https://assets.example/shared.png';
 wc.emit('page-favicon-updated',{},[icon]);
 for(const url of ['https://first.example/page/4/','https://second.example/page/1/']){
  wc.emit('did-start-navigation',{},url,false,true);await b.command('navigate',{id:page.id,url});
  // Electron 44 deduplicates the same favicon URL set for this WebContents,
  // including when a different origin legitimately uses that shared icon.
  wc.emit('did-navigate',{},url,200,'OK');
  const actual=b.state().tabs.find(t=>t.id===page.id);
  assert.equal(actual.url,url);assert.equal(actual.favicon,icon);assert.equal(b.get(page.id).view.webContents,wc);
 }
});

test('changed and empty favicon events replace metadata before or after a navigation commit',async()=>{
 for(const beforeCommit of [true,false])for(const icons of [['https://second.example/new.png'],[]]){
  const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});
  const page=b.get(b.open({url:'https://first.example/'}).id),wc=page.view.webContents,url='https://second.example/';
  wc.emit('page-favicon-updated',{},['https://first.example/old.png']);
  wc.emit('did-start-navigation',{},url,false,true);await b.command('navigate',{id:page.id,url});
  if(beforeCommit)wc.emit('page-favicon-updated',{},icons);
  wc.emit('did-navigate',{},url,200,'OK');
  if(!beforeCommit)wc.emit('page-favicon-updated',{},icons);
  assert.equal(b.state().tabs.find(t=>t.id===page.id).favicon,icons[0]||'',`${beforeCommit?'before':'after'} commit: ${icons.length?'changed':'empty'} set`);
 }
});

test('a failed main navigation keeps its error and last favicon until an actual empty update',async()=>{
 const b=new BrowserWorkspace(host(),storage());await b.command('project',{id:'work'});
 const page=b.get(b.open({url:'https://first.example/'}).id),wc=page.view.webContents,icon='https://first.example/icon.png';
 wc.emit('page-favicon-updated',{},[icon]);wc.emit('did-start-navigation',{},'https://unavailable.example/',false,true);
 wc.emit('did-start-loading');wc.emit('did-fail-load',{},-105,'ERR_NAME_NOT_RESOLVED','https://unavailable.example/',true);
 let actual=b.state().tabs.find(t=>t.id===page.id);
 assert.equal(actual.error,'ERR_NAME_NOT_RESOLVED');assert.equal(actual.loading,false);assert.equal(actual.favicon,icon);
 wc.emit('page-favicon-updated',{},[]);actual=b.state().tabs.find(t=>t.id===page.id);
 assert.equal(actual.favicon,'');assert.equal(actual.error,'ERR_NAME_NOT_RESOLVED');
});
