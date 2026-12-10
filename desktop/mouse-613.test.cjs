'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {ordered,swapOrder,swapSlots,insertAtRoomBoundary,headerTabs,tabstripFit,tabstripScrollPosition,moveLibraryControls,tabstripAvailableWidth}=require('./mouse/mouse-613-ui.js');
test('actual classic-tab transition captures only the still-visible prior page and rejects a stale room/request',async()=>{
 const vm=require('node:vm'),source=fs.readFileSync(require('node:path').join(__dirname,'mouse/browser.js'),'utf8'),line=source.split('\n').find(line=>line.includes('async function showClassic('));
 for(const stale of ['', 'room', 'request', 'visible']){
  let release;const events=[],m={classicTabId:'old',desktopId:'room-a',viewRequest:1},tabs=[{id:'old'},{id:'next'}];
  const scope={m,tab:id=>tabs.find(tab=>tab.id===id),rememberClassicPreview:()=>{events.push({action:'capture',visible:m.classicTabId});return new Promise(resolve=>release=resolve);},renderTree:()=>events.push({action:'render',visible:m.classicTabId}),applySide(){},restorePane(){},N:{window:async()=>{}}};
  vm.runInNewContext(line+';globalThis.go=showClassic;',scope);const pending=scope.go('next');assert.equal(m.classicTabId,'old');assert.deepEqual(events,[{action:'capture',visible:'old'}]);
  if(stale==='room')m.desktopId='room-b';if(stale==='request')m.viewRequest++;if(stale==='visible')m.classicTabId='another';release();
  assert.equal(await pending,!stale);assert.equal(events.filter(row=>row.action==='render').length,stale?0:1);if(!stale)assert.equal(m.classicTabId,'next');
 }
});
test('single-window headers keep all 13 or 100 live tabs with placed windows first around the existing new-tab boundary',()=>{
 const L=require('./mouse/layout.js');
 for(const count of [13,100]){
  const tabs=Array.from({length:count},(_,index)=>({id:'tab-'+index,lane:'main',document:'unchanged-'+index})),tree=L.preset(12),leaves=L.leaves(tree),slots=Object.fromEntries(leaves.map((pane,index)=>[pane,tabs[(index*7)%count].id]));
  const model={tree,slots,desktopId:'room',state:{desktopId:'room'},classicTabId:tabs.at(-1).id},before=structuredClone({model,tabs}),ids=new Set(Object.values(slots));
  for(const focus of ['classicTabId','focusPane','focusAI']){
   const m={...model,classicTabId:'',focusPane:'',focusAI:false,[focus]:focus==='focusPane'?leaves[0]:focus==='focusAI'?true:tabs.at(-1).id},header=headerTabs(m,L,tabs,true);
   assert.equal(header.tabs.length,count);assert.equal(new Set(header.tabs.map(tab=>tab.id)).size,count);assert.ok(header.tabs.includes(tabs.at(-1)));
   const placed=tabs.filter(tab=>ids.has(tab.id)),outside=tabs.filter(tab=>!ids.has(tab.id));assert.deepEqual(header.tabs,[...placed,...outside]);assert.equal(header.firstOutside,outside[0].id);assert.deepEqual(header.placedIds,placed.map(tab=>tab.id));
   assert.ok(header.tabs.every(tab=>tabs.includes(tab)),'Header keeps the existing tab objects');
  }
  const grid=headerTabs({...model,classicTabId:''},L,tabs,true);assert.equal(grid.tabs.length,12);assert.equal(grid.firstOutside,'');assert.equal(L.leaves(model.tree).length,12);assert.deepEqual({model,tabs},before);
  assert.equal(headerTabs({...model,desktopId:'other'},L,tabs,true).tabs.length,0,'Old room state cannot leak into a new room header');
 }
});
test('single-window fitting retains real favicon width and scrolls overflow instead of hiding the 100th tab',()=>{
 const thirteen=tabstripFit(1000,13,{single:true,newTabWidth:28}),hundred=tabstripFit(1000,100,{single:true,newTabWidth:28});
 assert.equal(thirteen.overflow,false);assert.ok(thirteen.tabWidth>55);assert.equal(hundred.width,1000);assert.equal(hundred.minWidth,28);assert.equal(hundred.tabWidth,28);assert.equal(hundred.density,'icons');assert.equal(hundred.overflow,true);
 assert.equal(tabstripFit(1000,12,{roomGrid:true}).minWidth,0);assert.equal(tabstripFit(1000,12,{roomGrid:true}).gap,1);
 const grid=tabstripFit(1000,12,{roomGrid:true,newTabWidth:28});assert.equal(grid.tabWidth,(1000-28-12)/12);assert.equal(tabstripFit(1000,0,{newTabWidth:28}).width,28);
 const pair=tabstripFit(1000,2,{newTabWidth:28});assert.equal(pair.width,2*230+28+2*pair.gap);assert.equal(pair.tabWidth,230);
});
function headerNode(_tag,kind='',text=''){
  const n={dataset:{},children:[],textContent:text,kind,parent:null,setAttribute(){},style:{removeProperty(){},getPropertyValue(){return '';},setProperty(){}},classList:{toggle(name,value){n[name]=value;}}};
  n.remove=()=>{if(n.parent){n.parent.children.splice(n.parent.children.indexOf(n),1);n.parent=null;}};
  n.insertBefore=(child,before)=>{if(child===before)return;child.remove();const index=before?n.children.indexOf(before):n.children.length;assert.ok(index>=0);n.children.splice(index,0,child);child.parent=n;};
  n.append=(...children)=>children.forEach(child=>n.insertBefore(child,null));n.before=child=>n.parent.insertBefore(child,n);
  n.querySelector=selector=>{for(const child of n.children){if(selector==='[data-tab-mute]'?Object.hasOwn(child.dataset,'tabMute'):child.kind===selector.slice(1))return child;const found=child.querySelector(selector);if(found)return found;}return null;};return n;
 }
test('actual header renderer retains the existing + and places it between room and outside tabs',()=>{
 const source=fs.readFileSync('mouse/browser.js','utf8'),start=source.indexOf(' function renderTabs(){'),end=source.indexOf('\n const paneBindings',start),L=require('./mouse/layout.js');
 const node=headerNode;
 for(const count of [13,100]){
  const tabs=Array.from({length:count},(_,i)=>({id:'t'+i,lane:'main',url:'https://owned.test/'+i})),tree=L.preset(12),slots=Object.fromEntries(L.leaves(tree).map((pane,i)=>[pane,tabs[i].id]));
  const m={tree,slots,state:{tabs,desktopId:'room'},desktopId:'room',classicTabId:tabs.at(-1).id,active:'p1',pinnedPanes:{},tabOrder:tabs.map(tab=>tab.id)},strip=node('nav'),plus=node('button');plus.onclick=()=>42;strip.append(plus);const click=plus.onclick;
  const iconHelpers=source.slice(source.indexOf(' function iconContext(){'),source.indexOf(' function favicon('));
  const render=new Function('m','L','MouseTabOrder','$','mainTabs','roomTabsUI','el','favicon','arrangement','safe','showClassic','N','tab','globalThis','const iconCache=new Map();'+iconHelpers+source.slice(start,end)+';return renderTabs;')(
   m,L,require('./mouse/mouse-613-ui.js'),selector=>selector==='#tabstrip'?strip:selector==='#new-tab'?plus:null,()=>ordered(tabs,m.tabOrder),{sync(){}},node,()=>node('img','favicon'),null,fn=>fn(),()=>{}, {},id=>tabs.find(tab=>tab.id===id),{MouseTabAccent:require('./mouse/tab-accent.js')});
  const expected=[...tabs.slice(0,12).map(tab=>tab.id),'+',...tabs.slice(12).map(tab=>tab.id)],read=()=>strip.children.map(child=>child===plus?'+':child.dataset.tab);
  render();assert.deepEqual(read(),expected);const existing=[...strip.children];render();assert.deepEqual(strip.children,existing);assert.equal(plus.onclick,click);assert.equal(strip.children.filter(child=>child===plus).length,1);
  m.classicTabId='';render();assert.deepEqual(read(),[...expected.slice(0,12),'+']);m.classicTabId=tabs.at(-1).id;render();assert.deepEqual(read(),expected);assert.equal(m.state.tabs,tabs);assert.equal(L.leaves(m.tree).length,12);
 }
});
test('a pointer opening a tab only defers the label displaced under it after header fitting',async()=>{
 const source=fs.readFileSync('mouse/browser.js','utf8'),L=require('./mouse/layout.js'),vm=require('node:vm');
 const render=source.slice(source.indexOf(' function renderTabs(){'),source.indexOf('\n const paneBindings'));
 const bind=source.slice(source.indexOf(" document.querySelectorAll('[data-action]').forEach(b=>b.onclick="),source.indexOf("$('#layout-select').onchange"));
 const icons=source.slice(source.indexOf(' function iconContext(){'),source.indexOf(' function favicon('));
 for(const mode of ['hit','moved','miss','keyboard','blur','removed','stale','foreign','darwin','linux']){
  const tabs=[{id:'a',url:'First'},{id:'b',url:'Second'}],strip=headerNode('nav'),plus=headerNode('button'),frames=[],events=[];
  plus.id='new-tab';plus.dataset.action='new-tab';plus.title='New tab';strip.append(plus);
  const m={tree:L.preset(1),slots:{p1:'a'},state:{tabs,desktopId:'desk'},desktopId:'desk',active:'p1',classicTabId:'a',pinnedPanes:{}};
  const window=new EventTarget(),document=new EventTarget(),signal=(name,data={})=>window.dispatchEvent(Object.assign(new Event(name),data));
  let fitted=false,hit=null;
  // A child blur reaches only capture listeners on window. A real window blur still reaches window.
  const listen=window.addEventListener.bind(window),capture=new EventTarget();
  window.addEventListener=(type,fn,options)=>{listen(type,fn,options);if(options?.capture)capture.addEventListener(type,fn,options);};
  document.querySelectorAll=selector=>{assert.equal(selector,'[data-action]');return[plus];};
  document.elementFromPoint=(x,y)=>{assert.equal(fitted,true);assert.deepEqual([x,y],[651,20]);return hit;};
  strip.contains=target=>strip.children.some(box=>box.children.includes(target));
  const context={m,L,window,document,AbortController,MouseTabOrder:require('./mouse/mouse-613-ui.js'),MouseTabAccent:require('./mouse/tab-accent.js'),
   $:selector=>selector==='#tabstrip'?strip:selector==='#new-tab'?plus:null,mainTabs:()=>tabs,roomTabsUI:{sync(){}},el:headerNode,favicon:()=>headerNode('img','favicon'),
   arrangement:null,safe:fn=>Promise.resolve().then(fn),tab:id=>tabs.find(t=>t.id===id),N:{platform:['darwin','linux'].includes(mode)?mode:'win32'},
   requestAnimationFrame:fn=>frames.push(fn),action:name=>{events.push(name);capture.dispatchEvent(new Event('blur'));m.classicTabId='b';frames.push(()=>{fitted=true;if(mode==='stale')m.classicTabId='a';});return{id:'b'};}};
  vm.runInNewContext('const iconCache=new Map();'+icons+render+bind,context);context.renderTabs();
  const box=strip.children.find(node=>node.dataset.tab==='b'),label=box.querySelector('.tab-title'),other=strip.querySelector('.tab-title');
  label.parentElement=box;other.parentElement=strip.children[0];
  for(const node of [label,other])node.closest=selector=>selector.includes('.tab-title')?node:null;
  hit=mode==='miss'?null:mode==='foreign'?other:label;
  const click=plus.onclick({isTrusted:true,detail:mode==='keyboard'?0:1,button:0,clientX:651,clientY:20});
  if(mode==='moved')signal('pointermove',{clientX:650,clientY:20});
  assert.equal((await click).id,'b');for(const frame of frames)frame();
  assert.deepEqual(events,['new-tab']);assert.equal(plus.title,'New tab');assert.equal(other.title,'First');
  assert.equal(label.textContent,'Second');assert.equal(box.title,'Second');
  const held=['hit','blur','removed'].includes(mode);
  assert.equal(label.title,held?'':'Second');
  signal('pointermove',{clientX:651,clientY:20});tabs[1].title='Updated';context.renderTabs();
  assert.equal(label.title,held?'':'Updated');assert.equal(label.textContent,'Updated');assert.equal(box.title,'Updated');
  if(mode==='removed'){tabs.pop();m.classicTabId='a';context.renderTabs();}
  else if(mode==='blur')signal('blur');
  else signal('pointermove',{clientX:651,clientY:19});
  assert.equal(label.title,'Updated');
 }
});
test('moving only a newly created tab to the boundary preserves existing order, side tabs and live objects',()=>{
 const tabs=['a','outside','side','b','new'].map(id=>({id,lane:id==='side'?'side':'main'})),before=structuredClone(tabs),order=tabs.map(tab=>tab.id);
 assert.deepEqual(insertAtRoomBoundary(tabs,order,'new',['a','b','new']),['a','outside','side','b','new']);
 assert.deepEqual(insertAtRoomBoundary(tabs,order,'new',['a','b']),['a','new','outside','side','b']);
 assert.deepEqual(insertAtRoomBoundary(tabs,order,'side',['a','b']),order);assert.deepEqual(insertAtRoomBoundary(tabs,order,'missing',['a','b']),order);assert.deepEqual(tabs,before);
});
test('installed fullscreen neutral-fade fixture keeps a monochrome favicon while a colored favicon still selects site paint',()=>{
 const path=require('node:path'),vm=require('node:vm'),A=require('./mouse/tab-accent.js'),source=fs.readFileSync(path.join(__dirname,'mouse-665-windows-fullscreen-smoke.cjs'),'utf8');
 const callback=source.match(/server=http\.createServer\(([\s\S]*?)\);\n  await new Promise/)?.[1];assert.ok(callback);
 const handler=vm.runInNewContext('('+callback+')',{fullscreenPage(){assert.fail('Icon request must use its actual separate response');}}),headers={};let body;
 handler({url:'/icon.svg'},{setHeader(name,value){headers[name]=value;},end(value){body=value;},writeHead(){assert.fail('Actual fixture icon must exist');}});
 assert.equal(headers['Content-Type'],'image/svg+xml');assert.equal(headers['Cache-Control'],'no-store');assert.equal(typeof body,'string');
 const palette=svg=>{const fills=[...svg.matchAll(/\bfill="([^"]+)"/g)].map(match=>match[1]==='white'?[255,255,255]:A.rgb(match[1]));assert.equal(fills.length,2);assert.ok(fills.every(Boolean));return A.palette(new Uint8ClampedArray(Array.from({length:24*24},(_,index)=>[...fills[index%fills.length],255]).flat()));};
 const neutral=svg=>assert.equal(palette(svg),'','Neutral fade fixture icon must have no chromatic palette');neutral(body);assert.equal(A.choose('',palette(body)),null);
 const previous=body.replace('#686868','#236ca8');assert.notEqual(previous,body);assert.throws(()=>neutral(previous),/no chromatic palette/);assert.equal(A.choose('',palette(previous)).source,'favicon');
});
test('Source15 fractional final edge receives real end space and an outward scroll target; original visibility guard still rejects it',()=>{
 const path=require('node:path'),fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../tools/fixtures/mouse665-header-source15.json'),'utf8'));
 const original=fs.readFileSync(path.join(__dirname,'../docs/desktop/evidence/mouse665-source15-owner-header/mouse665-fullscreen.json'));
 assert.equal(require('node:crypto').createHash('sha256').update(original).digest('hex'),fixture.originalReceiptSha256);assert.deepEqual(fixture.hundred,JSON.parse(original).tabs.hundred);assert.equal(fixture.originalOwnerAccepted,false);
 const value=fixture.hundred,active=value.tabs.find(tab=>tab.active),bounds={left:value.bounds.x,right:value.bounds.right},tab={left:active.bounds.x,right:active.bounds.right};
 assert.equal(active.bounds.right-value.bounds.right,.859375);assert.equal(value.scrollLeft,value.scrollWidth-value.clientWidth);
 const source=fs.readFileSync(path.join(__dirname,'mouse-665-windows-fullscreen-smoke.cjs'),'utf8'),guard=source.match(/function assertHeader\([\s\S]*?\n\}/)?.[0];assert.ok(guard);
 const assertHeader=new(require('node:vm').Script)('('+guard+')').runInNewContext({assert});
 assert.throws(()=>assertHeader(value,100),/already visible/);
 const fit=tabstripFit(value.bounds.width,100,{single:true,newTabWidth:28}),target=tabstripScrollPosition(value.scrollLeft,bounds,tab);
 assert.equal(fit.endSpace,1);assert.equal(fit.minWidth,28);assert.equal(fit.tabWidth,28);assert.equal(target,2227);
 const actualEnd=active.bounds.right+value.scrollLeft-value.bounds.x,newMaximum=Math.round(actualEnd+fit.endSpace)-value.clientWidth;
 assert.equal(newMaximum,2227);assert.ok(active.bounds.right-(Math.min(target,newMaximum)-value.scrollLeft)<=value.bounds.right);
 assert.equal(tabstripFit(1000,12,{roomGrid:true}).endSpace,0);assert.equal(tabstripFit(1000,0,{single:true}).endSpace,0);
});
test('automatic tab reveal rounds toward the hidden edge and leaves already visible/manual positions unchanged',()=>{
 const bounds={left:207.390625,right:903};
 assert.equal(tabstripScrollPosition(2226,bounds,{left:875.859375,right:903.859375}),2227);
 assert.equal(tabstripScrollPosition(100,bounds,{left:207.25,right:235.25}),99);
 assert.equal(tabstripScrollPosition(5.5,bounds,{left:220,right:248}),5.5);
 for(let fractional=1;fractional<64;fractional++){
  const delta=fractional/64;
  assert.equal(tabstripScrollPosition(200,bounds,{left:875+delta,right:903+delta}),201);
  assert.equal(tabstripScrollPosition(200,bounds,{left:bounds.left-delta,right:bounds.left+28-delta}),199);
 }
});
test('actual fitter reveals each side of the sticky + and notices reordered active tabs without resetting manual scroll',()=>{
 const source=fs.readFileSync('mouse/mouse-613-ui.js','utf8'),start=source.indexOf('  function fit(){'),end=source.indexOf('\n  function refresh()',start),props={},m={classicTabId:'t99'},strip={children:[],scrollLeft:0,dataset:{},style:{setProperty:(key,value)=>props[key]=value},getBoundingClientRect:()=>({left:0,right:1000})};let frame;
 const gap=()=>parseFloat(props['--mouse-tab-gap'])||0,plus={getBoundingClientRect:()=>({width:28})},items=Array.from({length:100},(_,i)=>({dataset:{tab:'t'+i},classList:{contains:()=>m.classicTabId==='t'+i},getBoundingClientRect(){const left=strip.children.indexOf(this)*(28+gap())-strip.scrollLeft;return{left,right:left+28,width:28};}}));
 strip.children=[...items.slice(0,12),plus,...items.slice(12)];strip.querySelectorAll=()=>items;
 const fit=new Function('strip','m','N','$','getComputedStyle','requestAnimationFrame','tabstripAvailableWidth','tabstripFit','tabstripScrollPosition','let sizeFrame=0,fitSignature="";'+source.slice(start,end)+';return fit;')(
  strip,m,{platform:'darwin'},selector=>selector==='#new-tab'?plus:{},()=>({display:'flex'}),fn=>{frame=fn;return 1;},()=>1000,tabstripFit,tabstripScrollPosition),run=()=>{fit();frame();};
 run();assert.ok(strip.scrollLeft>1900);assert.ok(items[99].getBoundingClientRect().right<=1000);
 m.classicTabId='t12';run();assert.ok(items[12].getBoundingClientRect().left>=28+gap()-.01,'The first outside tab must not hide under +');
 m.classicTabId='t11';run();assert.ok(items[11].getBoundingClientRect().left>=0);assert.ok(items[11].getBoundingClientRect().right<=1000-28-gap());
 m.classicTabId='t99';run();strip.scrollLeft-=40;const manual=strip.scrollLeft;run();assert.equal(strip.scrollLeft,manual);
 strip.children.splice(strip.children.indexOf(items[99]),1);strip.children.splice(13,0,items[99]);run();assert.ok(items[99].getBoundingClientRect().left>=28+gap()-.01);assert.ok(items[99].getBoundingClientRect().right<=1000);
});
test('saved tab order uses live IDs and appends new tabs without duplication',()=>{const tabs=['a','b','c'].map(id=>({id}));assert.deepEqual(ordered(tabs,['b','missing','b']).map(t=>t.id),['b','a','c']);assert.deepEqual(ordered(tabs,null).map(t=>t.id),['a','b','c']);assert.deepEqual(swapOrder(tabs,[],'a','c'),['c','b','a']);assert.deepEqual(swapOrder(tabs,[],'a','unknown'),['a','b','c']);assert.deepEqual(tabs.map(t=>t.id),['a','b','c']);});
test('pane drop exchanges occupied or empty slots without altering original layout',()=>{const slots={p1:'a',p2:'b',p3:''};assert.deepEqual(swapSlots(slots,'p1','p2'),{p1:'b',p2:'a',p3:''});assert.deepEqual(swapSlots(slots,'p1','p3'),{p1:'',p2:'b',p3:'a'});assert.deepEqual(slots,{p1:'a',p2:'b',p3:''});});
test('tab fitting reserves the drag grip, sibling margins and gaps while ignoring overlays and display-none controls',()=>{
 const node=(width,style={})=>({width,style:{display:'block',position:'static',marginLeft:'0px',marginRight:'0px',...style},getBoundingClientRect(){return{width:this.width};}});
 const strip=node(1,{marginLeft:'2px',marginRight:'3px'}),grip=node(26,{marginLeft:'3px',marginRight:'5px'}),plus=node(28,{marginLeft:'1px',marginRight:'2px'}),hidden=node(40,{display:'none'}),absolute=node(80,{position:'absolute'}),fixed=node(60,{position:'fixed'});
 const toolbar={clientWidth:800,style:{paddingLeft:'12px',paddingRight:'8px',columnGap:'4px'},children:[absolute,hidden,grip,strip,plus,fixed]},available=()=>tabstripAvailableWidth(toolbar,strip,e=>e.style);
 // 800px toolbar, 20px padding, 34px grip, 31px plus, two 4px gaps,
 // and 5px strip margins leave a 702px interval for tabs.
 assert.equal(available(),702);assert.equal(grip.width,26);
 grip.style.visibility='hidden';assert.equal(available(),702,'Invisible in-flow chrome still occupies its space');
 grip.style.display='none';assert.equal(available(),740,'Removing the grip frees its outer width and one gap');
 hidden.style.display='block';assert.equal(available(),696,'A newly shown control consumes its width and another gap');
 const counter=node(30,{marginLeft:'260px',marginRight:'3px'});counter.id='room-tabs-button';toolbar.children.push(counter);
 assert.equal(available(),659,'The far-right room counter reserves its size but not its automatic spacer');
 toolbar.clientWidth=1000;counter.style.marginLeft='460px';assert.equal(available(),859,'More toolbar space remains available to grow the strip');
 toolbar.clientWidth=50;assert.equal(available(),0,'Fixed chrome cannot produce a negative tab width');
});
test('chrome-only changes preserve capture, wallet, privacy and fixed Dock controls',()=>{const ui=fs.readFileSync('mouse/mouse-613-ui.js','utf8'),css=fs.readFileSync('mouse/mouse-613.css','utf8'),app=fs.readFileSync('mouse/browser.js','utf8');assert.doesNotMatch(ui,/loadURL|\.reload\(|location\s*=|innerHTML\s*=|require\(['"]electron|wallet|clearStorage/);assert.match(ui,/pointercancel/);assert.match(ui,/swapSlots\(m.slots,a,b\)/);assert.match(app,/m\.swapDrag\|\|otherModal\|\|\(!noraHeld&&overlays\.blocksPages\(\)\)/);assert.doesNotMatch(app,/Mouse Browser готов/);assert.match(css,/:is\(#ai-panel,#ai-chat-pane\)>\.ai-controls\{height:28px;min-height:28px/);assert.match(css,/\.pane-head\.address-editing/);assert.match(fs.readFileSync('mouse/index.html','utf8'),/mouse\.black/);});
test('history bookmarks downloads and screenshot move intact into their separate footer group, without duplicates on reload',()=>{const ai={name:'ai'},history={name:'history',onclick:()=>1},bookmarks={name:'bookmarks'},downloads={name:'downloads'},screenshot={name:'screenshot'},nodes={'#ai-toggle':ai,'#history-button':history,'[data-action="bookmarks"]':bookmarks,'#downloads-button':downloads,'#screenshot-button':screenshot};const children=[],right={insertBefore(node,before){const previous=children.indexOf(node);if(previous>=0)children.splice(previous,1);children.splice(before===null?children.length:children.indexOf(before),0,node);}};nodes['#footer-library']=right;const doc={querySelector:s=>nodes[s]||null};const click=history.onclick;moveLibraryControls(doc);moveLibraryControls(doc);assert.deepEqual(children,[history,bookmarks,downloads,screenshot]);assert.equal(history.onclick,click);assert.doesNotThrow(()=>moveLibraryControls({querySelector:()=>null}));});
test('normalizing existing footer controls keeps Flash after downloads without replacing nodes or click handlers',()=>{
 const selectors=['#emoji-button','#global-zoom-button','#history-button','[data-action="bookmarks"]','#downloads-button','#flash-button','#screenshot-button'];
 const nodes=Object.fromEntries(selectors.map(selector=>[selector,{selector,onclick:()=>selector}]));
 const children=[nodes['#emoji-button'],nodes['#global-zoom-button'],nodes['#flash-button'],nodes['#history-button'],nodes['[data-action="bookmarks"]'],nodes['#downloads-button'],nodes['#screenshot-button']];
 const right={insertBefore(node,before){const index=children.indexOf(node);if(index>=0)children.splice(index,1);children.splice(before===null?children.length:children.indexOf(before),0,node);}};
 const doc={querySelector:selector=>selector==='#footer-library'?right:nodes[selector]||null},click=nodes['#flash-button'].onclick;
 moveLibraryControls(doc);moveLibraryControls(doc);
 assert.deepEqual(children,selectors.map(selector=>nodes[selector]));assert.equal(new Set(children).size,7);assert.equal(nodes['#flash-button'].onclick,click);
});
test('native screenshot requests the complete display including system menu and desktop without changing permission policy',()=>{const native=fs.readFileSync('mouse-screen-capture.mm','utf8').replace(/\/\/[^\n]*/g,'');assert.match(native,/filter\.style!=SCShareableContentStyleDisplay/);assert.match(native,/if\(@available\(macOS 14\.2,\*\)\)\{filter\.includeMenuBar=YES;\}/);assert.match(native,/c\.sourceRect=CGRectZero/);assert.match(native,/getShareableContentExcludingDesktopWindows:NO/);assert.match(native,/initWithDisplay:chosen excludingWindows:@\[\]/);assert.match(native,/800\*NSEC_PER_MSEC/);assert.match(native,/if\(!self\.finished\)\[self captureFilter:filter\]/);assert.match(native,/SCContentSharingPickerModeSingleDisplay/);assert.doesNotMatch(native,/workArea|visibleFrame|tccutil|CGRequestScreenCaptureAccess/);});
