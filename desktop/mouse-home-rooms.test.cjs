'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {install}=require('./mouse-desktops.cjs'),L=require('./mouse/layout.js');
const {createRooms}=require('./mouse-home-rooms.cjs');
const url='https://example.org/path?x=1';
const code=fs.readFileSync(require.resolve('./mouse/browser.js'),'utf8');
function section(a,b){
 const start=code.indexOf(a),end=code.indexOf(b,start+1);
 assert.ok(start>=0&&end>start,a);return code.slice(start,end);
}

// Exercise the real shell dispatch, serial desktop service, history and layout
// with only the WebContents, shell painting and disk replaced by local doubles.
async function fixture({scope='home',count=1,occupied=count,pin=false,lease}={}){
 const noop=()=>{},f={seq:0,handlers:{},saved:{},dialogs:[],received:[],errors:[],allowed:true};
 const b=f.browser={tabs:new Map(),session:{},project:'project',privateMode:false,layout:noop,dispose:noop,
  state(){return {tabs:[...this.tabs.values()].map(({id,lane,url})=>({id,lane,url}))};},
  make(address){const id='tab'+(++f.seq),t={id,project:this.project,lane:'main',url:address,view:{webContents:{
   isDestroyed:()=>!b.tabs.has(id),session:this.session,loadURL:async url=>f.searched=url}}};this.tabs.set(id,t);return t;},
  save:async()=>{},emit(){return this.state();},
  async command(action,args){
   if(action==='open'){const t=this.make(args.url);this.emit();return {id:t.id};}
   if(action==='close'){if(f.cancelClose)return {cancelled:true};this.tabs.delete(args.id);return this.state();}
   throw Error('unexpected command');
  }};
 const tree=L.preset(count),slots={};
 for(const p of L.leaves(tree).slice(0,occupied))slots[p]=b.make('https://example.com/').id;
 const row=f.row={id:'tab1',roomId:'desk-3'};
 const win={isDestroyed:()=>false,webContents:{send(name,payload){
  if(name!=='mouse:activate-tab')return;
  f.received.push(payload.homeWindow);f.beforeDispatch?.();
  void f.view.applyHomeWindow(payload.homeWindow).catch(e=>f.errors.push(e.message));
 }}};
 const service=f.service=await install({browser:b,win,platform:'darwin',
  trusted:e=>{if(!e.trusted)throw Error('not trusted');},
  ipcMain:{handle:(name,fn)=>{f.handlers[name]=fn;}},
  store:{get:async()=>f.saved,set:async data=>{if(f.fail){f.fail=false;throw Error('disk full');}Object.assign(f.saved,structuredClone(data));}}});
 await service.savePreferences({...service.preferences(),tree,slots});
 if(pin)service.bank.pinPane('p1',true,'tab1');
 const bank=f.bank=service.bank;
 const call=f.call=(op,args)=>f.handlers['mouse:desktops']({trusted:true},op,args);
 const m=f.model={...service.preferences(),ready:true,privateMode:false,state:service.state(),classicTabId:''};
 f.view={m,L,clearTimeout,deskSwitch:Promise.resolve(),N:{desktops:call,save:service.savePreferences,browser:async()=>service.state()},
  prefs:()=>({...service.preferences(),desktopId:m.desktopId,tree:m.tree,slots:m.slots,tabOrder:m.tabOrder}),
  MouseFlush:async()=>{},tab:id=>m.state.tabs.find(t=>t.id===id),arrangement:null,desktopUI:null,progressUI:null,
  requestLayout:noop,reconcile:noop,renderTree:noop,renderTabs:noop,syncPaneLabels:noop,applySide:noop,renderAISites:noop,
  showClassic:async id=>{m.classicTabId=id;return true;},returnToGrid:async()=>{m.classicTabId='';},
  MouseDesktopSlide:{run:async o=>o.change()},$:noop,layoutNow:noop,roomTabsUI:null,addressTools:null,zoomUI:null,
  overlays:{sync:noop},feedback:{hide:noop},browsing:{hideHints:noop,close:noop}};
 vm.runInNewContext(section('function createStateReceiver(','\n const settingsOverlay')+
  '\nstateReceiver.init(m.state,m.desktopId);\n'+section('function acceptDesktopResult(','\n async function moveAIPreview(')+
  section('async function switchDesktop(','\n async function applyMode(')+section('async function applyHomeWindow(','\n N.onActivateTab'),f.view);
 const electron={dialog:{showMessageBox:async(_,dialog)=>{f.dialogs.push(dialog);f.onDialog?.();return {response:f.choose||0};}}};
 const rooms=createRooms({browser:b,win,electron,scope,lease});
 f.run=(action,target='',value='',valid=()=>f.allowed)=>rooms(row,{action,target,value},valid);
 return f;
}
for(const edge of ['left','right','top','bottom'])test('opens adjacent '+edge+' with durable layout and one-use ticket',async()=>{
 const f=await fixture(),{bank,model:m}=f;
 m.classicTabId='tab1';
 assert.match(await f.run('open_adjacent',edge,url),/Создано/);
 const p=bank.current().layout,order=L.leaves(p.tree).map(pane=>p.slots[pane]);
 assert.deepEqual(order,['left','top'].includes(edge)?['tab2','tab1']:['tab1','tab2']);
 assert.equal(p.tree.axis,['left','right'].includes(edge)?'x':'y');
 assert.equal(f.browser.tabs.get('tab2').url,url);assert.equal(m.classicTabId,'');
 assert.deepEqual(m.slots,p.slots);assert.deepEqual(f.saved.quadroPreferences.slots,p.slots);
 assert.ok(bank.historyState().canUndo);assert.equal(f.dialogs.length,0);assert.deepEqual(f.errors,[]);
 await assert.rejects(f.call('home-window',f.received[0]));assert.equal(f.browser.tabs.size,2);
});
test('uses an empty neighbour at grid limit without splitting or moving pinned source',async()=>{
 const f=await fixture({count:12,occupied:1,pin:true}),before=f.bank.current().layout.tree;
 assert.match(await f.run('open_adjacent','bottom',url),/Создано/);
 assert.deepEqual(f.model.tree,before);assert.equal(f.model.slots.p2,'tab2');assert.equal(f.model.pinnedPanes.p1,'tab1');
 assert.equal(f.dialogs.length,0);
});
test('explicit room, switching, focus and close use real desktop service',async()=>{
 const f=await fixture();
 assert.match(await f.run('open_room','1',url),/№1/);
 assert.equal(f.bank.members.tab2,'desk-1');assert.equal(f.bank.items[0].layout.slots.p1,'tab2');
 assert.equal(f.bank.active,'desk-3');assert.equal(f.model.desktopId,'desk-3');
 assert.match(await f.run('switch_room','1'),/№1/);assert.equal(f.model.desktopId,'desk-1');assert.equal(f.bank.active,'desk-1');
 assert.match(await f.run('focus_window'),/№3/);assert.equal(f.model.desktopId,'desk-3');assert.equal(f.model.classicTabId,'tab1');
 f.cancelClose=true;assert.match(await f.run('close_window'),/не подтвердил/);assert.ok(f.browser.tabs.has('tab1'));
 f.cancelClose=false;assert.match(await f.run('close_window'),/закрыто/);assert.equal(f.browser.tabs.has('tab1'),false);assert.deepEqual(f.errors,[]);
});
test('full grid prompts locally, cancellation leaves no tab, outside opens classic and preserves slots',async()=>{
 const f=await fixture({count:12}),before={...f.model.slots};
 assert.match(await f.run('open_adjacent','right',url),/отменил/);assert.equal(f.browser.tabs.size,12);
 const dialog=f.dialogs[0];assert.equal(dialog.defaultId,0);assert.equal(dialog.cancelId,0);
 assert.match(dialog.buttons[1],/сеткой/);assert.match(dialog.buttons[2],/№1/);
 f.choose=1;assert.match(await f.run('open_adjacent','',url),/за сеткой/);
 assert.deepEqual(f.model.slots,before);assert.equal(f.model.classicTabId,'tab13');
 f.choose=2;assert.match(await f.run('open_adjacent','',url),/№1/);assert.equal(f.bank.members.tab14,'desk-1');
 assert.equal(f.bank.items[0].layout.slots.p1,'tab14');assert.deepEqual(f.model.slots,before);
});
test('narrow grants cannot name or enumerate another room, and pin cannot close',async()=>{
 for(const scope of ['room','selected']){
  const f=await fixture({pin:true,scope});
  await assert.rejects(f.run('open_room','1',url));await assert.rejects(f.run('switch_room','1'));await assert.rejects(f.run('close_window'));
  await f.run('open_adjacent','left',url);assert.equal(f.dialogs[0].buttons.length,2);assert.equal(f.browser.tabs.size,1);
 }
});
test('stale grants, visibility, document replacement, lock, busy and fabricated tickets fail closed',async()=>{
 const f=await fixture();
 for(const target of ['0','6','-1','03','1 '])await assert.rejects(f.run('open_room',target,url));
 for(const bad of ['file:///foo','javascript:alert(1)','http://example.com','https://example.com/?token=123','https://u:p@example.com'])await assert.rejects(f.run('open_adjacent','left',bad));
 await assert.rejects(f.run('open_adjacent','bad',url));await assert.rejects(f.run('open_adjacent','right',url,()=>false));
 await assert.rejects(f.call('home-window',{ticket:'guess'}));
 f.browser.privateMode=true;await assert.rejects(f.run('open_adjacent','right',url));f.browser.privateMode=false;
 f.service.previews.lock();await assert.rejects(f.run('open_adjacent','right',url));f.service.previews.unlock();
 f.model.switching=true;assert.match(await f.run('open_adjacent','right',url),/не подтвердил/);f.model.switching=false;
 f.beforeDispatch=()=>{f.browser.tabs.get('tab1').navigationEpoch=7;};
 assert.match(await f.run('open_adjacent','right',url),/не подтвердил/);assert.equal(f.browser.tabs.size,1);
});
test('expiry during dialog or queued close prevents mutations and partial save failures roll back',async()=>{
 const f=await fixture({count:12});f.onDialog=()=>{f.allowed=false;};f.choose=1;
 await assert.rejects(f.run('open_adjacent','left',url));assert.equal(f.browser.tabs.size,12);
 const g=await fixture();g.browser.mouseBeforeDesktopChange=()=>{g.allowed=false;};
 assert.match(await g.run('close_window'),/не подтвердил/);assert.ok(g.browser.tabs.has('tab1'));
 const h=await fixture();h.fail=true;assert.match(await h.run('open_adjacent','left',url),/не подтвердил/);
 assert.equal(h.browser.tabs.size,1);assert.deepEqual(h.bank.current().layout.slots,{p1:'tab1'});
});
test('search encodes query, preserves the selected window and never expands permissions',async()=>{
 const f=await fixture({scope:'selected'});
 const text='Ярис & Figma #1';assert.match(await f.run('search','',text),/Google/);
 const dest=new URL(f.searched);assert.equal(dest.origin,'https://www.google.com');assert.deepEqual([...dest.searchParams],[['q',text]]);
 assert.equal(f.browser.tabs.size,1);await assert.rejects(f.run('search','',text,()=>false));
});

test('session consent keeps an overflow tab in its requested room and never asks again or expands scope',async()=>{
 const lease=require('./mouse-home-session.cjs').createSession({control:true,mode:'session'});
 lease.start();
 const f=await fixture({count:12,scope:'selected',lease}),before={...f.model.slots};
 assert.match(await f.run('open_adjacent','right',url),/за сеткой.*№3.*не предоставлен/);
 assert.equal(f.dialogs.length,0);assert.deepEqual(f.model.slots,before);
 assert.equal(f.bank.members.tab13,'desk-3');
 await assert.rejects(f.run('open_room','1',url));
});
