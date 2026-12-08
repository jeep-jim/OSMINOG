'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),{readFileSync}=require('node:fs'),{join}=require('node:path');
const read=file=>readFileSync(join(__dirname,file),'utf8');
test('the puzzle and pins sit before the window layout controls',()=>{
 const markup=read('mouse/index.html');
 const tray=markup.indexOf('id="mouse-extensions-tray"'),layout=markup.indexOf('id="layout-control-title"');
 assert.ok(tray>markup.indexOf('id="footer-left"')&&tray<layout);
 assert.match(markup,/aria-controls="mouse-extensions-dialog"/);
 const ui=read('mouse/extensions.js');
 assert.match(ui,/Открыть Chrome Web Store/);
 assert.match(ui,/store\.onclick=.*run\('open-store'\)/);
 assert.match(ui,/entries\.filter\(e=>e\.enabled&&e\.pinned\)/);
 assert.match(ui,/privateMode\(\)\)\{tray\.hidden=true/);
 assert.match(ui,/showDialog\(modal\)/);
});
test('build and IPC isolate the manager to the persistent page session and trusted shell',()=>{
 const main=read('mouse-main.cjs'),preload=read('mouse-preload.cjs'),build=read('mouse-build.cjs');
 assert.match(main,/createMouseExtensions\(\{session:browser\.session,dialog,win/);
 assert.match(main,/ipcMain\.handle\('mouse:extensions',async\(e,action,args=\{\}\)=>\{\s*trusted\(e\);\s*if\(!extensionsAvailable\(\)\)/);
 assert.match(main,/await extensionRestore;\s*if\(!extensionsAvailable\(\)\)/);
 assert.match(preload,/extensions:\(action,args\)=>ipcRenderer\.invoke\('mouse:extensions',action,args\)/);
 assert.match(build,/'mouse-extensions\.cjs'/);
});
function storeManagerFixture({platform='linux',loadState,privateMode=false}={}){
 const vm=require('node:vm');
 class Element{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attributes={};this.textContent='';this.className='';this.isConnected=true;this.listeners={};this.open=false;}
  append(...children){this.children.push(...children)}replaceChildren(...children){this.children=[...children]}after(...children){this.afterElements=children}
  setAttribute(name,value){this.attributes[name]=value}addEventListener(event,fn){this.listeners[event]=fn}focus(){}cloneNode(){return new Element(this.tagName)}
  close(){this.open=false;this.listeners.close?.()}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null}
  getBoundingClientRect(){return{x:40,y:50,width:100,height:30}}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(/^[a-z]+$/.test(selector)?child.tagName===selector.toUpperCase():child.className.split(' ').includes(selector.slice(1)))?[child]:[],...child.querySelectorAll(selector)])}
 }
 const nodes=new Map(['tray','button','pins','dialog','list','install','status','title','note'].map(id=>['mouse-extensions-'+id,new Element()]));
 nodes.get('mouse-extensions-button').append(new Element('svg'));
 nodes.get('mouse-extensions-tray').hidden=/id="mouse-extensions-tray"[^>]*\shidden/.test(read('mouse/index.html'));
 const root={lang:'ru',dataset:privateMode===null?{}:{private:String(privateMode)}},document={documentElement:root,getElementById:id=>nodes.get(id),createElement:tag=>new Element(tag)},calls=[];
 let observer;
 const f={nodes,root,calls,loadState,tabId:'owned-tab',entries:[],page:{tabId:'owned-tab',extensionId:'a'.repeat(32),url:'https://chromewebstore.google.com/detail/fixture/'+'a'.repeat(32)},
  result:{result:'user_cancelled',extensions:[]},flush:()=>new Promise(resolve=>setImmediate(resolve)),observe:()=>observer()};
 const context=vm.createContext({document,MutationObserver:class{constructor(fn){observer=fn}observe(){}}});
 vm.runInContext(read('mouse/extensions.js'),context);
 context.createMouseExtensionsUI({currentTab:()=>f.tabId,showDialog:async modal=>{modal.open=true},N:{platform,extensions:async(action,args)=>{
  calls.push({action,args});if(action==='store-page')return typeof f.page==='function'?f.page(args):f.page;
  if(action==='install-store-page')return typeof f.result==='function'?f.result(args):f.result;
  if(action==='state'&&f.loadState)return f.loadState();
  return f.entries;
 }}});
 f.install=nodes.get('mouse-extensions-note').afterElements.find(el=>el.id==='mouse-extensions-install-page');
 f.open=async()=>{nodes.get('mouse-extensions-button').onclick();await f.flush()};
 return f;
}
test('extensions entry waits for bootstrap privacy classification before showing normal loading UI',async()=>{
 for(const platform of ['darwin','win32']){
  let answer;const f=storeManagerFixture({platform,privateMode:null,loadState:()=>new Promise(resolve=>{answer=resolve;})});
  assert.equal(Object.hasOwn(f.root.dataset,'private'),false);assert.equal(f.nodes.get('mouse-extensions-tray').hidden,true,platform);
  await f.open();f.nodes.get('mouse-extensions-install').onclick();await f.flush();
  assert.equal(f.nodes.get('mouse-extensions-dialog').open,false);assert.equal(f.calls.length,0,'Unclassified bootstrap must not request extension state or actions');
  f.root.dataset.private='false';f.observe();await f.open();
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false);assert.equal(f.nodes.get('mouse-extensions-dialog').open,true);
  assert.equal(f.nodes.get('mouse-extensions-list').children[0].textContent,'Загрузка расширений…');
  assert.equal(f.nodes.get('mouse-extensions-install').disabled,true,'The normal entry is available while its state IPC is still pending');
  f.loadState=()=>f.entries;answer([]);await f.flush();
  assert.equal(f.nodes.get('mouse-extensions-list').children[0].textContent,'Расширений пока нет');assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false);
 }
});
test('extensions entry remains closed when bootstrap classifies the shell as private',async()=>{
 for(const platform of ['darwin','win32']){
  const f=storeManagerFixture({platform,privateMode:null});
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,true,platform);
  f.root.dataset.private='true';f.observe();await f.open();f.nodes.get('mouse-extensions-install').onclick();await f.flush();
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,true);assert.equal(f.nodes.get('mouse-extensions-dialog').open,false);assert.equal(f.calls.length,0);
 }
});
test('extensions entry remains visible and opens while the initial state is still loading on Mac and Windows',async()=>{
 for(const platform of ['darwin','win32']){
  let answer;const f=storeManagerFixture({platform,loadState:()=>new Promise(resolve=>{answer=resolve;})});
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false,platform);
  await f.open();assert.equal(f.nodes.get('mouse-extensions-dialog').open,true,platform);
  assert.equal(f.nodes.get('mouse-extensions-install').disabled,true);assert.equal(f.nodes.get('mouse-extensions-list').children[0].textContent,'Загрузка расширений…');
  f.loadState=()=>f.entries;answer([]);await f.flush();
  assert.equal(f.nodes.get('mouse-extensions-list').children[0].textContent,'Расширений пока нет');assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false);
 }
});
test('extensions entry survives a failed initial state and retries when reopened on Mac and Windows',async()=>{
 for(const platform of ['darwin','win32']){
  const f=storeManagerFixture({platform,loadState:()=>Promise.reject(Error('Fixture unavailable'))});await f.flush();
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false,platform);
  await f.open();assert.equal(f.nodes.get('mouse-extensions-dialog').open,true);assert.match(f.nodes.get('mouse-extensions-list').children[0].textContent,/Не удалось/);
  f.nodes.get('mouse-extensions-dialog').close();f.loadState=()=>f.entries;await f.open();
  assert.equal(f.nodes.get('mouse-extensions-list').children[0].textContent,'Расширений пока нет');assert.equal(f.nodes.get('mouse-extensions-install').disabled,false);
  assert.equal(f.calls.filter(c=>c.action==='state').length,3);assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false);
 }
});
test('extensions entry stays private and refreshes after a private transition overlaps an unfinished state on Mac and Windows',async()=>{
 for(const platform of ['darwin','win32']){
  let reject;const f=storeManagerFixture({platform,privateMode:true,loadState:()=>new Promise((_,no)=>{reject=no;})});
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,true);assert.equal(f.calls.length,0);
  f.root.dataset.private='false';f.observe();await f.open();assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false);
  f.root.dataset.private='true';f.observe();assert.equal(f.nodes.get('mouse-extensions-tray').hidden,true);assert.equal(f.nodes.get('mouse-extensions-dialog').open,false);
  const count=f.calls.length;f.nodes.get('mouse-extensions-install').onclick();f.nodes.get('mouse-extensions-button').onclick();await f.flush();assert.equal(f.calls.length,count);
  f.loadState=()=>f.entries;f.root.dataset.private='false';f.observe();reject(Error('Fixture private transition'));await f.flush();
  assert.equal(f.nodes.get('mouse-extensions-tray').hidden,false,platform);assert.equal(f.calls.filter(c=>c.action==='state').length,2);assert.equal(f.nodes.get('mouse-extensions-list').children[0].textContent,'Расширений пока нет');
 }
});
for(const platform of ['darwin','win32']) test('Desktop installed cards retain a named icon and a separate action row; pinned icons use the same safe resource'+' · '+platform,async()=>{
 const f=storeManagerFixture({platform}),icon='data:image/png;base64,'+'A'.repeat(50000);
 f.entries.push({id:'a'.repeat(32),name:'Long extension name with visible identity',version:'12.3',source:'chrome-web-store',enabled:true,pinned:true,browserAction:true,optionsPage:true,icon});
 await f.flush();await f.open();
 const row=f.nodes.get('mouse-extensions-list').children[0],heading=row.querySelector('.mouse-extension-heading'),actions=row.querySelector('.mouse-extension-actions');
 assert.ok(heading);assert.notEqual(heading,actions);assert.equal(heading.querySelector('strong').textContent,f.entries[0].name);
 assert.equal(heading.querySelector('img').src,icon);assert.match(heading.querySelector('.mouse-extension-detail').textContent,/12\.3 · Chrome Web Store · Включено/);
 const pin=f.nodes.get('mouse-extensions-pins').children[0];assert.equal(pin.querySelector('img').src,icon);assert.equal(pin.attributes['aria-label'],f.entries[0].name);
 const options=actions.children.find(b=>b.dataset.action==='options');assert.ok(options);options.onclick();await f.flush();
 const call=f.calls.find(c=>c.action==='open-page');assert.equal(call.args.id,f.entries[0].id);assert.equal(call.args.kind,'options');
});
for(const platform of ['darwin','win32']) test('Desktop icons fail to an explicit puzzle when a verified resource cannot decode, while remote image URLs never load'+' · '+platform,async()=>{
 const f=storeManagerFixture({platform});f.entries.push({id:'a'.repeat(32),name:'Owned image fallback',enabled:true,pinned:true,icon:'https://untrusted.example/icon.png'});
 await f.flush();await f.open();
 let icon=f.nodes.get('mouse-extensions-list').children[0].querySelector('.mouse-extension-icon');assert.equal(icon.querySelector('img'),null);assert.equal(icon.dataset.fallback,'true');assert.ok(icon.querySelector('svg'));
 f.nodes.get('mouse-extensions-dialog').close();f.entries[0].icon='data:image/png;base64,AAAA';await f.open();
 icon=f.nodes.get('mouse-extensions-list').children[0].querySelector('.mouse-extension-icon');assert.ok(icon.querySelector('img'));icon.querySelector('img').onerror();assert.equal(icon.querySelector('img'),null);assert.equal(icon.dataset.fallback,'true');
});
for(const platform of ['darwin','win32']) test('Desktop disabled and failed extensions keep identity but cannot open or expose settings'+' · '+platform,async()=>{
 const f=storeManagerFixture({platform});f.entries.push({id:'a'.repeat(32),name:'Owned disabled extension',version:'1',enabled:false,pinned:true,browserAction:true,optionsPage:true,source:'chrome-web-store'});
 await f.flush();await f.open();const row=f.nodes.get('mouse-extensions-list').children[0],actions=row.querySelector('.mouse-extension-actions').children;
 assert.equal(f.nodes.get('mouse-extensions-pins').children.length,0);assert.equal(row.querySelector('.mouse-extension-name').textContent,f.entries[0].name);
 assert.equal(actions.some(b=>['options','activate'].includes(b.dataset.action)),false);assert.equal(actions.find(b=>b.dataset.action==='set-pinned').disabled,true);
});
test('the browser install control appears only for a verified current store page and reports the real result',async()=>{
 const f=storeManagerFixture();await f.flush();assert.equal(f.install.hidden,true);
 f.page=null;await f.open();assert.equal(f.install.hidden,true);
 f.nodes.get('mouse-extensions-dialog').close();
 f.page={tabId:f.tabId,extensionId:'a'.repeat(32)};await f.open();
 assert.equal(f.install.hidden,false);assert.equal(f.install.disabled,false);assert.equal(f.install.textContent,'Установить в Mouse');
 f.install.onclick();await f.flush();
 const request=f.calls.find(c=>c.action==='install-store-page');
 assert.equal(request.args.tabId,f.tabId);assert.deepEqual(Object.keys(request.args),['tabId'],'The renderer never chooses an extension ID or download URL');
 assert.equal(f.nodes.get('mouse-extensions-status').textContent,'Установка отменена.');assert.equal(f.install.disabled,false);
 f.result={result:'install_error',message:'Поддерживаются расширения Chrome Manifest V3.',extensions:[]};f.install.onclick();await f.flush();
 assert.equal(f.nodes.get('mouse-extensions-status').textContent,f.result.message);assert.equal(f.nodes.get('mouse-extensions-status').dataset.result,'install_error');assert.equal(f.install.disabled,false);
 f.result={result:'success',extensions:[{id:'a'.repeat(32),name:'Installed extension',enabled:true,pinned:false}]};
 f.install.onclick();await f.flush();assert.equal(f.install.disabled,true);assert.equal(f.install.textContent,'Установлено в Mouse');assert.equal(f.nodes.get('mouse-extensions-status').dataset.result,'success');
 f.root.lang='en';f.observe();assert.equal(f.install.textContent,'Installed in Mouse');
 assert.match(f.nodes.get('mouse-extensions-note').textContent,/return to this menu/);
});
test('store installation consumes one UI request while busy and rejects a stale selected tab',async()=>{
 const f=storeManagerFixture();await f.flush();await f.open();let finish;
 f.result=()=>new Promise(resolve=>{finish=resolve});f.install.onclick();f.install.onclick();
 assert.equal(f.install.disabled,true);assert.equal(f.calls.filter(c=>c.action==='install-store-page').length,1);
 finish({result:'user_cancelled',extensions:[]});await f.flush();
 f.tabId='another-tab';f.install.onclick();await f.flush();
 assert.equal(f.install.hidden,true);assert.equal(f.calls.filter(c=>c.action==='install-store-page').length,1);
});
test('late store context cannot reopen a closed manager or reappear in private mode',async()=>{
 const f=storeManagerFixture();await f.flush();let answer;
 f.page=()=>new Promise(resolve=>{answer=resolve});await f.open();
 f.nodes.get('mouse-extensions-dialog').close();answer({tabId:f.tabId,extensionId:'a'.repeat(32)});await f.flush();
 assert.equal(f.install.hidden,true);
 await f.open();f.root.dataset.private='true';f.observe();answer({tabId:f.tabId,extensionId:'a'.repeat(32)});await f.flush();
 assert.equal(f.install.hidden,true);assert.equal(f.nodes.get('mouse-extensions-dialog').open,false);
 f.install.onclick();assert.equal(f.calls.some(c=>c.action==='install-store-page'),false);
});
test('restoration errors remain distinct from disabled extensions and explain reinstall in RU and EN',async()=>{
 const vm=require('node:vm'),flush=()=>new Promise(resolve=>setImmediate(resolve));
 class Element{
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.attributes={};this.textContent='';this.className='';this.isConnected=true;this.listeners={}}
  append(...children){this.children.push(...children)}replaceChildren(...children){this.children=[...children]}after(...children){this.afterElements=children;}
  setAttribute(name,value){this.attributes[name]=value}addEventListener(event,fn){this.listeners[event]=fn}
  focus(){}cloneNode(){return new Element(this.tagName)}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(selector==='svg'?child.tagName==='SVG':child.className.split(' ').includes(selector.slice(1)))?[child]:[],...child.querySelectorAll(selector)])}
 }
 const ids=['tray','button','pins','dialog','list','install','status','title','note'];
 const nodes=new Map(ids.map(id=>['mouse-extensions-'+id,new Element()]));nodes.get('mouse-extensions-button').append(new Element('svg'));
 const root={lang:'ru',dataset:{private:'false'}},document={documentElement:root,getElementById:id=>nodes.get(id),createElement:tag=>new Element(tag)};
 let observe,entries=[{id:'disabled',name:'Disabled fixture',enabled:false,pinned:false},{id:'broken',name:'Failed fixture',enabled:false,pinned:true,error:'load_failed'}];
 const calls=[],context=vm.createContext({document,MutationObserver:class{constructor(callback){observe=callback}observe(){}}});
 vm.runInContext(read('mouse/extensions.js'),context);
 context.createMouseExtensionsUI({N:{extensions:async(action,args)=>{calls.push([action,args]);if(action==='remove')entries=entries.filter(e=>e.id!==args.id);return entries}},showDialog:async()=>{}});
 await flush();
 const rows=()=>nodes.get('mouse-extensions-list').children;
 let [disabled,failed]=rows();
 assert.equal(disabled.dataset.state,'disabled');assert.equal(failed.dataset.state,'restore-error');
 assert.equal(disabled.querySelector('.mouse-extension-restore-error'),null);
 assert.match(failed.querySelector('.mouse-extension-restore-error').textContent,/Не удалось восстановить.*заново.*папки/);
 assert.equal(nodes.get('mouse-extensions-pins').children.length,0,'A failed pinned extension must not appear usable');
 observe();assert.equal(rows()[0],disabled,'Same-value locale/private mutations must not rebuild the body');assert.equal(rows()[1],failed);
 root.lang='en';observe();[disabled,failed]=rows();
 assert.match(failed.querySelector('.mouse-extension-restore-error').textContent,/Could not restore.*reinstall.*folder/);
 const remove=failed.querySelector('.mouse-extension-actions').children.find(b=>b.textContent==='Remove from Mouse');
 remove.onclick();await flush();
 assert.equal(rows().length,1);assert.equal(rows()[0].dataset.state,'disabled');
 assert.equal(calls.at(-1)[0],'remove');assert.equal(calls.at(-1)[1].id,'broken');
});
test('trusted managed extension guest reuses a pane tab and cannot persist, navigate or grant permissions',async()=>{
 const {EventEmitter}=require('node:events'),vm=require('node:vm');
 const {retainExtensionPage}=require('./mouse-664-extensions-smoke.cjs').fixtures;
 const ext='a'.repeat(32),url='chrome-extension://'+ext+'/ui/page.html',persisted=[];
 const session={extensions:{getExtension:id=>id===ext?{id}:undefined},setPermissionCheckHandler(){},
  setPermissionRequestHandler(handler){this.permission=handler},on(){}};
 let nextContentsId=1;
 class Guest extends EventEmitter{
  constructor(){super();this.id=nextContentsId++;this.navigationHistory={canGoBack:()=>false,canGoForward:()=>false};this.url='';}
  async loadURL(url){this.url=url}
  getURL(){return this.url} isDestroyed(){return !!this.closed} close(){this.closed=true}
  setWindowOpenHandler(handler){this.popup=handler}
 }
 class View{
  constructor(options){this.options=options;this.contents=new Guest();}
  get webContents(){return this.contents.isDestroyed()?undefined:this.contents;}
  setBounds(){}setVisible(){}
 }
 const win=new EventEmitter();
 win.webContents=new EventEmitter();win.webContents.send=()=>{};win.isDestroyed=()=>false;
 win.contentView={addChildView(){},removeChildView(){}};
 const module={exports:{}};
 const deps={electron:{WebContentsView:View,session:{fromPartition:()=>session}},'./page-context.cjs':{},'./network.cjs':{},'./connection-diagnostics.cjs':{ConnectionDiagnostics:class{attach(){}}}};
 vm.runInNewContext(read('browser.cjs'),{URL,module,require:id=>deps[id]??require(id),__dirname,clearTimeout,setTimeout});
 const {BrowserWorkspace,address}=module.exports;
 const b=new BrowserWorkspace(win,{set:v=>persisted.push(v)});
 b.project='owned';b.restored.add(b.project);
 assert.throws(()=>address(url),/HTTP/);
 assert.throws(()=>b.openManagedExtension({url:'https://example.com/ui/page.html',extensionId:ext}),/адрес/);
 const result=b.openManagedExtension({url,extensionId:ext});
 const tab=b.tabs.get(result.id),wc=tab.view.webContents,retained=retainExtensionPage(tab,'owned-room');
 assert.equal(retained.webContents,wc);assert.equal(retained.webContentsId,wc.id);assert.equal(retained.webContents.isDestroyed(),false);
 assert.equal(b.openManagedExtension({url,extensionId:ext}).id,result.id);
 assert.equal(tab.view.options.webPreferences.session,session);
 assert.equal(tab.view.options.webPreferences.sandbox,true);
 assert.equal(tab.view.options.webPreferences.contextIsolation,true);
 assert.equal(tab.view.options.webPreferences.nodeIntegration,false);
 assert.equal(Object.hasOwn(tab.view.options.webPreferences,'preload'),false);
 assert.equal(wc.popup({url:'https://example.com'}).action,'deny');
 for(const [event,target] of [['will-navigate','https://example.com'],['will-redirect','https://example.com'],['will-frame-navigate',{isMainFrame:false}]]){
  let denied=false;wc.emit(event,{preventDefault(){denied=true}},target);assert.equal(denied,true);
 }
 let granted;await session.permission(wc,'clipboard-read',v=>{granted=v},{});assert.equal(granted,false);
 await assert.rejects(b.command('navigate',{id:result.id,url:'https://example.com'}),/изменить нельзя/);
 await b.save();assert.equal(JSON.stringify(persisted).includes('chrome-extension:'),false);
 b.closeManagedExtension(ext);assert.equal(b.tabs.size,0);assert.equal(wc.closed,true);
 assert.equal(tab.view.webContents,undefined,'The real close path invalidates the view getter in this regression fixture');
 assert.throws(()=>tab.view.webContents.isDestroyed(),TypeError,'The previous acceptance expression fails after closing');
 assert.equal(retained.webContents.isDestroyed(),true,'Destruction is observed on the same object retained while alive');
 assert.equal(retained.webContentsId,wc.id);
 const second=b.openManagedExtension({url,extensionId:ext}),secondRecord=retainExtensionPage(b.tabs.get(second.id),'owned-room');
 assert.notEqual(secondRecord.id,retained.id);assert.notEqual(secondRecord.webContentsId,retained.webContentsId);
 assert.equal(secondRecord.webContents.isDestroyed(),false);b.closeManagedExtension(ext);
 assert.equal(secondRecord.page.view.webContents,undefined);assert.equal(secondRecord.webContents.isDestroyed(),true);
 assert.equal(b.tabs.size,0);
 const privateBrowser=new BrowserWorkspace(win,null,{session,privateMode:true});privateBrowser.project='owned';
 assert.throws(()=>privateBrowser.openManagedExtension({url,extensionId:ext}),/недоступно/);
});

test('a missing extension view getter alone never proves destruction of its retained WebContents',()=>{
 const {retainExtensionPage}=require('./mouse-664-extensions-smoke.cjs').fixtures;
 let exposed=true,destroyed=false;
 const contents={id:17,isDestroyed:()=>destroyed},page={id:'owned-extension',view:{get webContents(){return exposed?contents:undefined;}}};
 const record=retainExtensionPage(page,'owned-room');exposed=false;
 assert.equal(page.view.webContents,undefined);assert.equal(record.webContents.isDestroyed(),false);
 assert.throws(()=>retainExtensionPage(page,'owned-room'),/exposes its live WebContents/);
 destroyed=true;assert.equal(record.webContents.isDestroyed(),true);
 exposed=true;assert.throws(()=>retainExtensionPage(page,'owned-room'),assert.AssertionError);
});

function windowsExtensionCaptureFixture(){
 const vm=require('node:vm'),source=read('mouse-664-windows-tools-smoke.cjs');
 const start=source.indexOf(' const capture=async('),end=source.indexOf('\n const chooseTheme=',start);
 assert.ok(start>=0&&end>start,'Use the actual shared installed-Windows capture wrapper');
 const bounds={x:20,y:30,width:1100,height:800},png=Buffer.from('owned acquisition fixture bytes'),nativeWindow={hwnd:'42',pid:123};
 const f={acquisitions:0,writes:[],saves:0,facts:{screenshots:[]},png,nativeWindow};
 const win={getContentBounds:()=>({...bounds}),webContents:{getZoomFactor:()=>1}},globalCapture={fixture:true};
 const context=vm.createContext({assert,process:{pid:123},path:require('node:path'),config:{output:'/owned/windows-controls-proof'},win,globalCapture,facts:f.facts,
  sha:bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex'),save:async()=>{f.saves++;},
  fs:{async writeFile(file,bytes,options){assert.equal(options.flag,'wx');f.writes.push({file,bytes});}},
  require(name){assert.equal(name,'./mouse-664-windows-window-capture.cjs');return{async captureOwnClient(owner,service){
   assert.equal(owner,win);assert.equal(service,globalCapture);f.acquisitions++;if(f.fail)throw f.fail;
   return{png,width:1100,height:800,source:'owned native acquisition fixture',window:nativeWindow};
  }};}});
 f.capture=vm.runInContext('(()=>{'+source.slice(start,end)+'return capture;})()',context);
 const extensions=read('mouse-664-windows-extensions-smoke.cjs');
 const card=extensions.match(/output\.captures\.push\((await capture\([^\n]+)\);/),pin=extensions.match(/output\.pinCapture=(await capture\([^\n]+);/);
 assert.ok(card&&pin,'Exercise both actual extension screenshot call sites');
 Object.assign(context,{capture:f.capture,id:'00000000-0000-4000-8000-000000000664'});
 f.run=(kind,theme)=>{context.theme=theme;return vm.runInContext('(async()=>'+(kind==='card'?card[1]:pin[1])+')()',context);};
 return f;
}

test('Windows extension card and pin calls use the strict native capture wrapper and its common ledger',async()=>{
 // This is a caller/wrapper contract fixture. The actual User32, screen-pixel
 // and image gates remain in the installed suite; this test does not claim them.
 const f=windowsExtensionCaptureFixture(),names=[];
 for(const [kind,theme,name]of [['card','dark','mouse-664-extensions-dark.png'],['card','light','mouse-664-extensions-light.png'],['pin',null,'mouse-664-extensions-pinned.png']]){
  const row=await f.run(kind,theme);names.push(name);
  assert.equal(row,f.facts.screenshots.at(-1));assert.equal(row.name,name);assert.equal(row.nativeCapture,f.nativeWindow);
  assert.equal(row.source,'owned native acquisition fixture');assert.equal(row.pid,123);assert.equal(row.hwnd,'42');assert.equal(row.permissionRequested,false);
  assert.equal(row.size,f.png.length);assert.equal(row.sha256,require('node:crypto').createHash('sha256').update(f.png).digest('hex'));
  assert.equal(f.writes.at(-1).bytes,f.png);assert.equal(f.writes.at(-1).file,join('/owned/windows-controls-proof',name));
 }
 assert.deepEqual(f.facts.screenshots.map(row=>row.name),names);assert.equal(f.acquisitions,3);assert.equal(f.writes.length,3);assert.equal(f.saves,3);
});

test('Windows extension capture keeps option refusals and propagates native acquisition failure without evidence',async()=>{
 const f=windowsExtensionCaptureFixture();
 for(const options of [{meta:{kind:'owned-extension-card',theme:'dark',id:'00000000-0000-4000-8000-000000000664'}},{bounds:{x:0,y:0,width:1,height:1}},{permissionRequested:true}]){
  await assert.rejects(f.capture('mouse-664-extensions-dark.png',options),assert.AssertionError);
 }
 assert.equal(f.acquisitions,0);assert.equal(f.writes.length,0);assert.equal(f.facts.screenshots.length,0);
 f.fail=Error('Owned native acquisition refused');await assert.rejects(f.run('card','dark'),error=>error===f.fail);
 assert.equal(f.acquisitions,1);assert.equal(f.writes.length,0);assert.equal(f.facts.screenshots.length,0);assert.equal(f.saves,0);
});

test('installed default proof binds the signed packaged bytes to the actual persistent-session identity',async()=>{
 // A portable helper regression, never an installed native acceptance receipt.
 const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
 const {packagedGoogleReadback}=require('./mouse-665-windows-extensions-smoke.cjs').fixtures;
 const {GOOGLE_TRANSLATE:g,readPackagedGoogleTranslate}=require('./mouse-extension-defaults.cjs');
 const crx=await readPackagedGoogleTranslate(),files=require('./mouse-extension-crx.cjs').runtimeFiles(crx);
 const profile=await fs.mkdtemp(path.join(os.tmpdir(),'mouse665-default-proof-'));
 try{
  const registry=[{id:g.id,package:'01234567-89ab-cdef-0123-456789abcdef',crxSha256:g.sha256,version:g.version,enabled:true,pinned:true}];
  const root=path.join(profile,'mouse-local-extensions','web-store'),directory=path.join(root,'packages',registry[0].package,'extension');
  await fs.mkdir(path.join(directory,'icons'),{recursive:true});
  await fs.writeFile(path.join(root,'registry.json'),JSON.stringify(registry));await fs.writeFile(path.join(root,'defaults-v1.json'),JSON.stringify({schema:1,googleTranslate:g.id}));
  await fs.writeFile(path.join(path.dirname(directory),'extension.crx'),crx.bytes);
  for(const name of ['icons/32.png','popup.html','popup_compiled.js'])await fs.writeFile(path.join(directory,...name.split('/')),files.get(name));
  const entry={id:g.id,name:'Google Translate',version:g.version,source:'chrome-web-store',enabled:true,pinned:true,actionPopup:true,browserAction:true,icon:'data:image/png;base64,'+files.get('icons/32.png').toString('base64')};
  const actual={id:g.id,path:directory,version:g.version,manifest:JSON.parse(files.get('manifest.json').toString())};
  const evidence={...crx.evidence,version:g.version,installedFilesVerified:files.size};
  const extensions={state:()=>[structuredClone(entry)],storeEvidence:()=>structuredClone(evidence),getStoreExtension:()=>actual,chromiumId:()=>g.id};
  const context={app:{getPath:key=>{assert.equal(key,'userData');return profile;}},browser:{session:{extensions:{getExtension:id=>{assert.equal(id,g.id);return actual;}}}},extensions};
  const result=await packagedGoogleReadback(context);assert.equal(result.session.id,g.id);assert.equal(result.resources.length,3);assert.equal(result.translationVerified,false);
  for(const changes of [{state:()=>[]},{state:()=>[{...entry,pinned:false}]},{chromiumId:()=> 'b'.repeat(32)},
   {storeEvidence:()=>({...evidence,publisherVerified:false})},{getStoreExtension:()=>undefined}])
   await assert.rejects(packagedGoogleReadback({...context,extensions:{...extensions,...changes}}),assert.AssertionError);
  await assert.rejects(packagedGoogleReadback({...context,browser:{session:{extensions:{getExtension:()=>({...actual,path:path.join(profile,'foreign')})}}}}),assert.AssertionError);
  await fs.writeFile(path.join(directory,'popup.html'),'altered');await assert.rejects(packagedGoogleReadback(context),/resource matches signed package/);
 }finally{await fs.rm(profile,{recursive:true,force:true});}
});

test('Google popup observation only reads the real extension runtime and packaged DOM',()=>{
 const vm=require('node:vm'),{googlePopupReadback}=require('./mouse-665-windows-extensions-smoke.cjs').fixtures;
 const id='aapbdbdomjkkjkaonfhkkikfgjllcleb',nodes=new Map(['text-input','help','options-link','translate-link'].map(id=>[id,{tagName:id==='text-input'?'INPUT':'A',getAttribute:name=>name==='type'?'text':null,getBoundingClientRect:()=>({x:2,y:3,width:30,height:20}),textContent:id}]));
 const document={readyState:'complete',body:{className:'gtx-content',innerText:'2024 Google'},getElementById:id=>nodes.get(id)};
 const result=vm.runInNewContext('('+googlePopupReadback.toString()+')()',{document,location:{href:'chrome-extension://'+id+'/popup.html'},performance:{timeOrigin:123456},chrome:{runtime:{id,getManifest:()=>({version:'2.0.18'})}}});
 assert.equal(result.id,id);assert.equal(result.version,'2.0.18');assert.equal(result.nodes.length,4);assert.equal(result.nodes[0].tag,'INPUT');
 nodes.delete('help');assert.equal(vm.runInNewContext('('+googlePopupReadback.toString()+')()',{document,location:{href:'chrome-extension://'+id+'/popup.html'},performance:{timeOrigin:123456},chrome:{runtime:{id,getManifest:()=>({version:'2.0.18'})}}}).nodes[1].missing,true);
});
