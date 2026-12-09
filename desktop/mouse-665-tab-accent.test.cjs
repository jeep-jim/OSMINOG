'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{EventEmitter}=require('node:events');
const Accent=require('./mouse/tab-accent.js'),renderer=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8');
const rgba=(color,count=1,alpha=255)=>Array.from({length:count},()=>[...Accent.rgb(color),alpha]).flat();
const tick=async()=>{await Promise.resolve();await Promise.resolve();};
function element(tag,kind='',text=''){
 const classes=new Set(kind.split(' ').filter(Boolean)),properties=new Map(),listeners=new Map();
 const node={tag,kind,dataset:{},children:[],textContent:text,parent:null,root:false,complete:false,naturalWidth:0,currentSrc:'',pixels:[],
  style:{setProperty:(key,value)=>properties.set(key,value),getPropertyValue:key=>properties.get(key)||'',removeProperty:key=>properties.delete(key)},
  classList:{toggle(key,value){if(value)classes.add(key);else classes.delete(key);},contains:key=>classes.has(key),add:key=>classes.add(key)},
  setAttribute(key,value){this[key]=String(value);},addEventListener(key,fn){listeners.set(key,fn);},dispatch(key){listeners.get(key)?.();}};
 Object.defineProperty(node,'isConnected',{get(){return node.root||!!node.parent?.isConnected;}});
 node.remove=()=>{if(node.parent){node.parent.children.splice(node.parent.children.indexOf(node),1);node.parent=null;}};
 node.insertBefore=(child,before)=>{if(child===before)return;child.remove();const at=before?node.children.indexOf(before):node.children.length;assert.ok(at>=0);node.children.splice(at,0,child);child.parent=node;};
 node.append=(...children)=>children.forEach(child=>node.insertBefore(child,null));node.before=child=>node.parent.insertBefore(child,node);node.replaceChildren=(...children)=>{for(const child of [...node.children])child.remove();node.append(...children);};
 const matches=(child,selector)=>selector==='[data-tab-mute]'?Object.hasOwn(child.dataset,'tabMute'):selector.startsWith('.')&&child.classList.contains(selector.slice(1));
 node.querySelector=selector=>{for(const child of node.children){if(matches(child,selector))return child;const next=child.querySelector(selector);if(next)return next;}return null;};
 node.closest=selector=>{for(let current=node;current;current=current.parent)if(matches(current,selector))return current;return null;};
 return node;
}
function tab(id,theme=''){return{id,url:'https://owned.test/'+id,title:id,favicon:'https://owned.test/icon-'+id+'.png',lane:'main',siteColorEpoch:1,siteColorPending:false,siteThemeColor:theme,siteFaviconReady:true};}
function rendererFixture(tabs=[tab('a'),tab('b')]){
 const L=require('./mouse/layout.js'),m={state:{tabs,snapshot:{epoch:'normal-session'},desktopId:'room'},desktopId:'room',privateMode:false,theme:'light',locale:'en',tree:L.preset(2),slots:{p1:tabs[0]?.id,p2:tabs[1]?.id},active:'p1',classicTabId:'',pinnedPanes:{},tabOrder:tabs.map(t=>t.id)};
 const strip=element('nav'),plus=element('button'),pending=[],counts={bitmap:0,layout:0};strip.root=true;strip.append(plus);
 const document={createElement(tag){assert.equal(tag,'canvas');let image;return{getContext(){return{drawImage(value){image=value;},getImageData(){counts.bitmap++;return{data:image.pixels};}};}};}};
 const context=vm.createContext({m,L,URL,MouseTabAccent:Accent,MouseTabOrder:require('./mouse/mouse-613-ui.js'),document,
  $:selector=>selector==='#tabstrip'?strip:selector==='#new-tab'?plus:null,mainTabs:()=>m.state.tabs,roomTabsUI:null,el:element,arrangement:null,safe:fn=>fn(),showClassic(){},tab:id=>m.state.tabs.find(t=>t.id===id),
  N:{favicon:id=>new Promise(resolve=>pending.push({id,resolve})),browser(){assert.fail('Tab paint must not invoke a page command');}},requestLayout(){counts.layout++;}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'mouse/icon-contrast.js'),'utf8'),context);
 const start=renderer.indexOf(' const iconCache=new Map();'),end=renderer.indexOf(' function syncLayoutControl()',start),renderStart=renderer.indexOf(' function renderTabs(){'),renderEnd=renderer.indexOf('\n const paneBindings',renderStart);
 assert.ok(start>0&&end>start&&renderStart>end&&renderEnd>renderStart);
 const paneLine=renderer.split('\n').find(line=>line.includes("const slot=p.querySelector('.pane-icon'),key="));assert.ok(paneLine);
 vm.runInContext(renderer.slice(start,end)+renderer.slice(renderStart,renderEnd)+'\nfunction paneIcon(p,item){'+paneLine+'}\nglobalThis.api={renderTabs,favicon,iconCache,paneIcon};',context);
 const box=id=>strip.children.find(node=>node.dataset.tab===id),image=id=>box(id).querySelector('.favicon');
 const load=(im,color)=>{im.currentSrc=im.src;im.complete=true;im.naturalWidth=20;im.pixels=rgba(color,24*24);im.dispatch('load');};
 return{m,strip,plus,pending,counts,box,image,load,...context.api};
}
function browserFixture(privateMode=false){
 let sequence=0;const writes=[],queries=[];
 class WebContents extends EventEmitter{
  constructor(){super();this.id=++sequence;this.url='';this.dead=false;this.navigationHistory={canGoBack:()=>false,canGoForward:()=>false};}
  setWindowOpenHandler(){}getURL(){return this.url;}isDestroyed(){return this.dead;}send(){}
  async loadURL(value){this.url=value;}close(){this.dead=true;this.emit('destroyed');}
  executeJavaScript(){queries.push('executeJavaScript');assert.fail('Accent must not query a guest page');}
  capturePage(){queries.push('capturePage');assert.fail('Accent must not capture a guest page');}
 }
 class View{constructor(){this.webContents=new WebContents();}setBounds(){}setVisible(){}setBorderRadius(){}}
 const session=Object.assign(new EventEmitter(),{setPermissionCheckHandler(){},setPermissionRequestHandler(){}}),electron={WebContentsView:View,View,session:{fromPartition:()=>session},dialog:{},clipboard:{},Menu:{}};
 const module={exports:{}},local=require('node:module').createRequire(path.join(__dirname,'browser.cjs'));
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'browser.cjs'),'utf8'),{module,exports:module.exports,require:id=>id==='electron'?electron:local(id),URL,Buffer,process,__dirname,setTimeout,clearTimeout},{filename:'actual-browser.cjs'});
 const win=Object.assign(new EventEmitter(),{contentView:{addChildView(){},removeChildView(){}},webContents:Object.assign(new EventEmitter(),{send(){}}),isDestroyed:()=>false,getContentSize:()=>[1000,800]});
 const browser=new module.exports.BrowserWorkspace(win,{get:async()=>({}),set:async data=>writes.push(data)},{privateMode,session});browser.project='room';browser.restored.add('room');
 const t=browser.make('https://a.test/one','room'),wc=t.view.webContents,state=()=>browser.state().tabs.find(row=>row.id===t.id);
 const start=(url,inPlace=false,main=true)=>wc.emit('did-start-navigation',{},url,inPlace,main);
 const commit=url=>{wc.url=url;wc.emit('did-navigate',{},url);};
 return{browser,t,wc,state,start,commit,writes,queries};
}
test('site accent uses bounded chromatic favicon pixels and ignores neutral or transparent artwork',()=>{
 assert.equal(Accent.palette([...rgba('#FFFFFF',200),...rgba('#999999',200),...rgba('#FF0000',100,0),...rgba('#D93025',40),...rgba('#2460DA',8)]),'#D93025');
 for(const pixels of [[],rgba('#FFFFFF',12),rgba('#101010',12),rgba('#CC2222',12,63),rgba('#CC2222',577),[255,0,0],[-1,0,0,255]])assert.equal(Accent.palette(pixels),'');
 assert.equal(Accent.choose('#69CE27','#D93025').source,'theme');assert.equal(Accent.choose('#FFFFFF','#D93025').source,'favicon');assert.equal(Accent.choose(null,'#999999'),null);
 for(const bad of ['red','#123','#000000;position:fixed','#12345678','url(foo)'])assert.equal(Accent.colors(bad),null);
});
test('site accent foreground and control hover retain WCAG text contrast across the bounded RGB grid',()=>{
 let checked=0;for(let r=0;r<=255;r+=17)for(let g=0;g<=255;g+=17)for(let b=0;b<=255;b+=17){const color='#'+[r,g,b].map(x=>x.toString(16).padStart(2,'0')).join(''),value=Accent.colors(color);if(!value)continue;checked++;assert.ok(value.contrast>=4.5,color);assert.ok(Accent.contrast(Accent.rgb(value.hover),Accent.rgb(value.foreground))>=value.contrast,color);}
 assert.ok(checked>3500);
});
test('actual native metadata handlers reset cross-document color, reject pending events and bind retained favicon to its origin',async()=>{
 const f=browserFixture();f.wc.emit('did-change-theme-color',{},'#00CC44');assert.equal(f.state().siteThemeColor,'');
 f.start('https://a.test/one');f.commit('https://a.test/one');f.wc.emit('did-change-theme-color',{},'#00cc44');f.wc.emit('page-favicon-updated',{},['https://assets.test/brand.png']);
 assert.equal(f.state().siteThemeColor,'#00CC44');assert.equal(f.state().siteFaviconReady,true);const epoch=f.state().siteColorEpoch;
 f.start('https://a.test/frame',false,false);assert.equal(f.state().siteColorEpoch,epoch);
 f.start('https://a.test/one#part',true);f.wc.url='https://a.test/one#part';f.wc.emit('did-navigate-in-page',{},f.wc.url,true);assert.equal(f.state().siteColorEpoch,epoch);assert.equal(f.state().siteThemeColor,'#00CC44');
 f.start('https://a.test/two');assert.equal(f.state().siteColorPending,true);f.wc.emit('did-change-theme-color',{},'#FF0000');f.commit('https://a.test/two');
 assert.equal(f.state().siteThemeColor,'','The native same-color event can be deduplicated; no old theme is invented');assert.equal(f.state().siteFaviconReady,true,'A retained same-origin favicon remains an honest fallback');
 f.start('https://b.test/next');f.wc.emit('page-favicon-updated',{},['https://assets.test/brand.png']);f.commit('https://b.test/next');assert.equal(f.state().siteFaviconReady,false);
 f.wc.emit('page-favicon-updated',{},['https://assets.test/brand.png']);assert.equal(f.state().siteFaviconReady,true,'A fresh primary favicon event can bind the same URL to its new owner');
 for(const invalid of [null,'red','#123','#AABBCCDD']){f.wc.emit('did-change-theme-color',{},'#1234AB');f.wc.emit('did-change-theme-color',{},invalid);assert.equal(f.state().siteThemeColor,'');}
 await f.browser.save();assert.equal(JSON.stringify(f.writes).includes('siteColor'),false);assert.equal(JSON.stringify(f.writes).includes('siteThemeColor'),false);assert.deepEqual(f.queries,[]);f.browser.dispose();
});
test('actual native theme ownership rejects replaced, crashed and destroyed tabs and isolates a private workspace',()=>{
 const normal=browserFixture(),privateView=browserFixture(true);for(const f of [normal,privateView]){f.start('https://a.test/one');f.commit('https://a.test/one');}
 normal.wc.emit('did-change-theme-color',{},'#AA2200');privateView.wc.emit('did-change-theme-color',{},'#0066DD');assert.equal(normal.state().siteThemeColor,'#AA2200');assert.equal(privateView.state().siteThemeColor,'#0066DD');
 normal.wc.emit('render-process-gone');assert.equal(normal.state().siteColorPending,true);normal.wc.emit('did-change-theme-color',{},'#00FF00');assert.equal(normal.state().siteThemeColor,'');
 const replacement={...normal.t,siteThemeColor:'#BB2200'};normal.browser.tabs.set(normal.t.id,replacement);normal.wc.emit('did-change-theme-color',{},'#0011FF');normal.wc.emit('did-navigate',{},normal.wc.url);assert.equal(normal.t.siteColorPending,true);assert.equal(replacement.siteThemeColor,'#BB2200');
 privateView.wc.close();privateView.wc.emit('did-change-theme-color',{},'#FF0000');privateView.wc.emit('did-navigate',{},privateView.wc.url);assert.equal(privateView.t.siteColorPending,true);assert.equal(privateView.t.siteThemeColor,'');normal.browser.dispose();privateView.browser.dispose();
});
test('actual renderTabs paints only the selected classic/grid tab using its loaded icon and current native theme',async()=>{
 const f=rendererFixture([tab('a','#68CE25'),tab('b')]);f.renderTabs();const a=f.box('a'),b=f.box('b');assert.equal(a.dataset.siteAccent,'theme');assert.equal(a.style.getPropertyValue('--mouse-tab-site-surface'),'#68CE25');assert.equal(b.dataset.siteAccent,undefined);
 f.load(f.image('b'),'#D93025');assert.equal(f.image('b').dataset.siteColor,undefined,'The globe never supplies a site palette');
 for(const request of f.pending)request.resolve('data:image/png;base64,'+request.id);await tick();f.load(f.image('a'),'#D93025');f.load(f.image('b'),'#D93025');assert.equal(a.dataset.siteAccent,'theme');
 f.m.active='p2';f.renderTabs();assert.equal(a.dataset.siteAccent,undefined);assert.equal(a.style.getPropertyValue('--mouse-tab-site-surface'),'');assert.equal(b.dataset.siteAccent,'favicon');assert.equal(b.style.getPropertyValue('--mouse-tab-site-surface'),'#D93025');
 f.m.classicTabId='a';f.renderTabs();assert.equal(a.dataset.siteAccent,'theme');assert.equal(b.dataset.siteAccent,undefined);assert.equal(f.counts.layout,0);assert.equal(f.counts.bitmap,3,'One existing bitmap readback per actual load event');
 f.m.state.tabs[0].siteThemeColor='#FFFFFF';f.renderTabs();assert.equal(a.dataset.siteAccent,'favicon','A neutral body/theme does not hide the observed brand color');
 f.m.state.tabs[0].siteColorPending=true;f.renderTabs();assert.equal(a.dataset.siteAccent,undefined);
});
test('actual favicon callbacks refuse late navigation, removal, session, desk and private-context responses',async()=>{
 const changes=[f=>f.m.state.tabs[0].siteColorEpoch++,f=>f.m.state.tabs[0].url='https://foreign.test/',f=>f.m.state.tabs.splice(0,1),f=>f.m.state.snapshot.epoch='another-session',f=>f.m.desktopId='another-room',f=>f.m.privateMode=true];
 for(const change of changes){const f=rendererFixture();f.renderTabs();const image=f.image('a');change(f);f.pending.find(item=>item.id==='a').resolve('data:image/png;base64,old');await tick();assert.equal(image.src,'globe.svg');f.load(image,'#FF0000');assert.equal(image.dataset.siteColor,undefined);assert.equal(f.box('a').dataset.siteAccent,undefined);}
 const f=rendererFixture();f.renderTabs();const image=f.image('a');f.pending[0].resolve('data:image/png;base64,old');await tick();image.remove();f.load(image,'#FF0000');assert.equal(image.dataset.siteColor,undefined);
});
test('actual renderer keeps internal/documents neutral and clears bounded icon promises when their owner leaves',()=>{
 const tabs=Array.from({length:105},(_,i)=>tab('tab-'+i,'#1188CC')),f=rendererFixture(tabs);f.m.classicTabId=tabs[0].id;f.renderTabs();assert.equal(f.iconCache.size,100);assert.equal(f.pending.length,105);
 const selected=tabs[0];selected.internal=true;f.renderTabs();assert.equal(f.box(selected.id).dataset.siteAccent,undefined);selected.internal=false;selected.documentId='doc';selected.documentKind='pdf';f.renderTabs();assert.equal(f.box(selected.id).dataset.siteAccent,undefined);
 f.m.state.tabs=[];f.renderTabs();assert.equal(f.iconCache.size,0);
});
test('site stylesheet is last, scoped to active site tabs and preserves opaque readable close hover in each theme',()=>{
 const index=fs.readFileSync(path.join(__dirname,'mouse/index.html'),'utf8'),sheets=[...index.matchAll(/<link rel="stylesheet" href="([^\"]+)">/g)].map(row=>row[1]);assert.equal(sheets.at(-1),'tab-accent.css');assert.ok(index.indexOf('src="tab-accent.js"')<index.indexOf('src="icon-contrast.js"'));
 const css=fs.readFileSync(path.join(__dirname,'mouse/tab-accent.css'),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');for(const block of css.split('}').map(x=>x.trim()).filter(Boolean)){const selectors=block.split('{')[0];assert.ok(selectors.split(',\n').every(selector=>selector.includes('.tab-item.active[data-site-')),selectors);}
 assert.match(css,/background:var\(--mouse-tab-site-hover\)!important;color:var\(--mouse-tab-site-ink\)!important;opacity:1/);assert.doesNotMatch(css,/--accent\s*:|\.toolbar\s*\{/);
});

test('actual pane icon update replaces a guarded same-URL promise on commit/reload and avoids palette work',async()=>{
 const t=tab('a'),f=rendererFixture([t]),pane=element('section'),slot=element('span','pane-icon');pane.root=true;pane.append(slot);t.siteColorPending=true;
 f.paneIcon(pane,t);const pendingImage=slot.children[0],old=f.pending[0];t.siteColorPending=false;f.paneIcon(pane,t);const currentImage=slot.children[0];assert.notEqual(currentImage,pendingImage);assert.equal(pendingImage.isConnected,false);
 old.resolve('data:image/png;base64,pending');await tick();assert.equal(pendingImage.src,'globe.svg');f.pending[1].resolve('data:image/png;base64,current');await tick();assert.equal(currentImage.src,'data:image/png;base64,current');f.load(currentImage,'#CC2233');assert.equal(currentImage.dataset.ink,'color');assert.equal(currentImage.dataset.siteColor,undefined);
 t.siteColorEpoch++;t.siteColorPending=true;f.paneIcon(pane,t);const reloadPending=f.pending.at(-1);t.siteColorPending=false;f.paneIcon(pane,t);const reloaded=slot.children[0];reloadPending.resolve('data:image/png;base64,old-reload');f.pending.at(-1).resolve('data:image/png;base64,reloaded');await tick();assert.equal(reloaded.src,'data:image/png;base64,reloaded');
 f.paneIcon(pane,undefined);assert.equal(slot.children[0].src,'globe.svg');assert.equal(slot.dataset.key,'');
});
