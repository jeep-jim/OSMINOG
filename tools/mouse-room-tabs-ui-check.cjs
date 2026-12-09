'use strict';
// Run the shipped shell with real Chromium input and the production DesktopBank.
// The host transport owns fixture pages only. Native macOS elevation/compositing
// must also pass in an installed-app gate; this check does not claim that proof.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),vm=require('node:vm'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const rendererPlatform=process.env.MOUSE_UI_PLATFORM||'darwin';assert.ok(['darwin','win32'].includes(rendererPlatform),'unsupported renderer fixture platform');
const root=path.resolve(__dirname,'../desktop/mouse');
const {DesktopBank}=require('../desktop/mouse-desktops.cjs');
const L=require('../desktop/mouse/layout.js');
const capacity=require('../desktop/mouse-665-room-capacity-smoke.cjs').fixtures;
const clone=value=>structuredClone(value);
const output=path.resolve(process.env.MOUSE_ROOM_TABS_UI_OUTPUT||path.join(os.tmpdir(),'mouse-room-tabs-ui'));

class RoomHost {
 constructor({placed=12,panes=placed,extra=3,foreignExtra=4,pinned=[],platform=rendererPlatform,roomName,saved}={}){
  this.platform=platform;this.epoch=crypto.randomUUID();this.revision=0;this.sequence=0;this.calls=[];this.frames=new Map();this.previewJPEG='';this.holdOpens=false;this.pendingOpens=[];
  if(saved){this.tabs=clone(saved.tabs);this.bank=new DesktopBank(clone(saved.bank),clone(saved.preferences),platform);this.bank.reconcile(this.tabs);return;}
  this.tabs=[];this.bank=new DesktopBank(undefined,{theme:'light',locale:'ru'},platform);
  const make=(id,title,internal=false,lane='main')=>({id,title,url:internal?'mouse://start':'https://'+id+'.invalid/',internal,lane,loading:false,back:false,forward:false,favicon:'',audible:false,muted:false});
  for(const [desk,prefix,count,slots,extras]of [['desk-3','room-a',placed,panes,extra],['desk-4','room-b',2,2,foreignExtra]]){
   this.bank.select(desk);const own=[];
   for(let i=1;i<=count;i++)own.push(make(prefix+'-tab-'+i,'Окно '+prefix+' '+i,i===1));
   for(let i=1;i<=extras;i++)own.push(make(prefix+'-extra-'+i,'Вкладка вне комнаты '+prefix+' '+i));
   own.push(make(prefix+'-side','Боковой ИИ '+prefix,false,'side'));
   this.tabs.push(...own);for(const tab of own)this.bank.assign(tab.id,desk);
   const tree=L.preset(slots),values={};L.leaves(tree).forEach((pane,index)=>{if(index<count)values[pane]=prefix+'-tab-'+(index+1);});
   this.bank.savePreferences({...this.bank.preferences(),tree,slots:values,active:'p1',tabOrder:own.map(tab=>tab.id),aiOpen:false,aiId:'',aiSessions:{}},{reason:'fixture-initial'},this.tabs);
   if(desk==='desk-3')for(const pane of pinned)this.bank.pinPane(pane,true,values[pane]||'');
  }
  this.bank.select('desk-3');if(roomName)this.bank.items.find(room=>room.id==='desk-3').name=roomName;this.bank.reconcile(this.tabs);
 }
 state(){this.bank.reconcile(this.tabs);return{project:'mouse',providers:[],tabs:clone(this.tabs.filter(tab=>this.bank.members[tab.id]===this.bank.active)),desktopId:this.bank.active,desktops:this.bank.describe(this.tabs),snapshot:{epoch:this.epoch,revision:++this.revision}};}
 preferences(){return this.bank.preferences();}
 saved(){return{bank:this.bank.snapshot(),preferences:this.preferences(),tabs:clone(this.tabs)};}
 add({desk=this.bank.active,id,title,lane='main',internal=false}={}){
  id||='fixture-new-'+(++this.sequence);if(this.tabs.some(tab=>tab.id===id))throw Error('Fixture tab already exists');
  this.tabs.push({id,title:title||id,url:internal?'mouse://start':'https://'+id+'.invalid/',lane,internal,loading:false,back:false,forward:false,favicon:'',audible:false,muted:false});this.bank.assign(id,desk);return{id};
 }
 close(id){this.bank.assertTabUnpinned(id);this.tabs=this.tabs.filter(tab=>tab.id!==id);this.bank.reconcile(this.tabs);}
 async invoke(operation,args={}){
  this.calls.push({operation,args:clone(args)});
  if(operation==='init')return{value:{privateMode:false,state:this.state(),preferences:this.preferences()}};
  if(operation==='save')return{value:this.bank.savePreferences(args.preferences,args.history||{},this.tabs)};
  if(operation==='browser'){
   const {action,payload={}}=args;
   if(action==='state')return{value:this.state()};
   if(action==='open'){const value=this.add({internal:payload.url==='mouse://start',lane:payload.lane}),reply={value,state:this.state(),emit:true};return this.holdOpens?new Promise(resolve=>this.pendingOpens.push({id:value.id,resolve:()=>resolve(reply)})):reply;}
   if(action==='close'){if(this.bank.members[payload.id]!==this.bank.active)throw Error('Fixture rejected cross-room close');this.close(payload.id);return{value:true,state:this.state(),emit:true};}
   if(action==='mute'){const tab=this.tabs.find(item=>item.id===payload.id);if(tab)tab.muted=payload.muted===true;return{value:true,state:this.state(),emit:true};}
   return{value:this.state()};
  }
  if(operation==='desktops'){
   const {action,payload={}}=args;
   if(action==='state')return{value:this.bank.describe(this.tabs)};
   if(action==='thumbnail'){
    const tab=this.tabs.find(item=>item.id===payload.id&&this.bank.members[item.id]===this.bank.active&&!item.internal);
    if(tab&&this.previewJPEG)this.frames.set(tab.id,{src:this.previewJPEG,url:tab.url,capturedAt:123});
    return{value:this.frames.get(payload.id)||{src:''}};
   }
   if(action==='room-thumbnail'){
    const tab=this.tabs.find(item=>item.id===payload.id&&item.lane==='main'&&this.bank.members[item.id]===payload.desk&&payload.desk===this.bank.active);
    return{value:tab&&!Object.values(this.bank.preferences().slots).includes(tab.id)?this.frames.get(tab.id)||{src:'',url:'',capturedAt:0}:{src:'',url:'',capturedAt:0}};
   }
   if(action==='previews'||action==='remember-preview')return{value:{}};
   if(payload.from&&payload.from!==this.bank.active)throw Error('Fixture rejected stale room request');
   if(payload.preferences)this.bank.savePreferences(payload.preferences,{},this.tabs);
   if(action==='switch')this.bank.select(payload.id);
   else if(action==='pin-pane')this.bank.pinPane(payload.pane,payload.pinned,payload.id);
   else if(action==='move-tab')this.bank.move(payload.id,payload.desk,payload.before,this.tabs,payload.placement);
   else if(action==='close-tab'){this.close(payload.id);if(payload.afterClosePreferences)this.bank.savePreferences(payload.afterClosePreferences,{},this.tabs);}
   else throw Error('Unexpected room fixture action: '+action);
   const state=this.state();return{value:{state,preferences:this.preferences(),previews:{}},state,emit:true};
  }
  if(operation==='fixture-add'){const value=this.add(args);return{value,state:this.state(),emit:true};}
  if(operation==='fixture-pending-opens')return{value:this.pendingOpens.map(row=>row.id)};
  if(operation==='fixture-snapshot')return{value:{state:this.state(),preferences:this.preferences(),saved:this.saved()}};
  throw Error('Unexpected room host operation: '+operation);
 }
}

function fixtureSource(){
 const old=fs.readFileSync(path.join(__dirname,'mouse-port-ui-check.cjs'),'utf8');
 const begin=old.indexOf('const integrationScript = String.raw`'),end=old.indexOf('\n`;',begin)+3;
 assert.ok(begin>=0&&end>begin,'Existing complete-shell transport fixture must be available');
 const base=vm.runInNewContext(old.slice(begin,end)+'\nintegrationScript')
  .replace('window.integration = {calls, layouts, streams, mediaRequests, browserState};','window.integration = {calls, layouts, streams, mediaRequests, browserState, emit};')
  .replace("if (typeof key === 'string' && /^on[A-Z]/.test(key))","if (['port','onPort','onPortVideo','openPort','homeShare','onHomeShare'].includes(key)) return undefined; if (typeof key === 'string' && /^on[A-Z]/.test(key))");
 return base+String.raw`
(() => {
 const native=MouseNative;
 delete native.port;delete native.homeShare;delete native.openPort;
 native.platform=new URLSearchParams(location.search).get('platform')||'darwin';native.version='6.0.62';
 const call=async(operation,args={})=>{const reply=await window.__mouseRoomHost(operation,args);if(reply.emit)integration.emit('onState',reply.state);return reply.value;};
 native.init=()=>call('init');native.save=(preferences,history)=>{integration.calls.push({method:'save',value:structuredClone(preferences)});return call('save',{preferences,history});};
 integration.openReplies=[];
 native.browser=(action,payload={})=>{integration.calls.push({method:'browser',action,args:structuredClone(payload)});if(action==='layout'){integration.layouts.push(structuredClone(payload));return Promise.resolve(true);}return call('browser',{action,payload}).then(value=>{if(action==='open')integration.openReplies.push(value.id);return value;});};
 native.desktops=(action,payload={})=>call('desktops',{action,payload});
 native.theme=async(theme,flags={top:false,bottom:false})=>({theme,colorScheme:theme,requested:{...flags},effective:{...flags},reducedTransparency:false,material:flags.top||flags.bottom?(native.platform==='win32'?'acrylic':'under-window'):null});
 native.settingsOverlay=async value=>{integration.calls.push({method:'settingsOverlay',value:structuredClone(value)});return true;};
 native.connectionInbox=async()=>({available:false,incoming:[],policy:null,error:''});
 native.import=async()=>({available:true,items:[],total:0});native.onboarding=async()=>({locale:'ru'});
 integration.roomHost=call;
})();`;
}

const geometry=panels=>(panels||[]).map(({id,x,y,width,height,clip,roundBottom})=>({id,x,y,width,height,clip,roundBottom}));
async function grid(page){return page.evaluate(()=>({tree:structuredClone(MouseTest.model.tree),slots:structuredClone(MouseTest.model.slots),pins:structuredClone(MouseTest.model.pinnedPanes),active:MouseTest.model.active,desktopId:MouseTest.model.desktopId}));}
async function settle(page){await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));}
async function headerGeometry(page){
 await settle(page);
 const value=await page.evaluate(()=>{
  const toolbar=document.querySelector('.toolbar'),button=document.querySelector('#room-tabs-button'),handle=toolbar.querySelector('.mouse-window-drag-handle'),windows=document.documentElement.dataset.platform==='win32',controls=toolbar.querySelector('.traffic-space');
  const rect=node=>node.getBoundingClientRect().toJSON(),style=getComputedStyle(button);return{toolbar:rect(toolbar),button:rect(button),handle:rect(handle),strip:rect(document.querySelector('#tabstrip')),paddingRight:parseFloat(getComputedStyle(toolbar).paddingRight)||0,last:windows?[...toolbar.children].filter(node=>node!==controls).at(-1)===button:toolbar.lastElementChild===button,controls:windows?rect(controls):null,viewport:innerWidth,border:{style:style.borderTopStyle,width:parseFloat(style.borderTopWidth)}};
 });
 assert.equal(value.last,true,'Outside-room counter is the final header control');
 assert.deepEqual(value.border,{style:'dashed',width:1},'The outlined room counter remains visible above general borderless toolbar rules');
 assert.ok(value.handle.right<=value.button.left+.5,'Counter follows the window drag handle');
 assert.ok(value.toolbar.right-value.button.right>=-.5&&value.toolbar.right-value.button.right<=value.paddingRight+8,'Counter remains at the right edge even with a short tab strip');
 if(value.controls){assert.equal(value.controls.width,126);assert.ok(Math.abs(value.controls.right-value.toolbar.right)<=.5&&value.button.right<=value.controls.left+.5,'Windows counter stays before the separate native window-control area');}
 assert.ok(value.button.right<=value.viewport+.5,'Counter remains inside the viewport');
 return value;
}
async function count(page,value){await page.waitForFunction(value=>document.querySelector('#room-tabs-button .room-tabs-count')?.textContent===value,String(value));}
async function openPanel(page){if(!await page.locator('#room-tabs-panel').evaluate(node=>node.open))await page.locator('#room-tabs-button').click();await page.waitForFunction(()=>document.querySelector('#room-tabs-panel')?.open);await settle(page);}
async function closePanel(page){if(await page.locator('#room-tabs-panel').evaluate(node=>node.open))await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#room-tabs-panel')?.open);await settle(page);}
const row=(page,id)=>page.locator('.room-tab-row[data-tab="'+id+'"]');

async function drawerSurfaceReadback(page,expectedIds){
 const value=await page.evaluate(()=>{const panel=document.querySelector('#room-tabs-panel'),s=getComputedStyle(panel),ordinary=getComputedStyle(document.querySelector('#website-dialog')),ordinaryButton=getComputedStyle(document.querySelector('#website-dialog button')),rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};return{open:panel.open,theme:document.documentElement.dataset.theme,themeChoice:document.documentElement.dataset.themeChoice,backgroundColor:s.backgroundColor,backgroundImage:s.backgroundImage,backdropFilter:s.backdropFilter,webkitBackdropFilter:s.getPropertyValue('-webkit-backdrop-filter'),webkitBackdropFilterSupported:CSS.supports('-webkit-backdrop-filter','none'),borderRadius:s.borderRadius,ordinaryDialogBackdrop:ordinary.backdropFilter,ordinaryButtonBackdrop:ordinaryButton.backdropFilter,ordinaryButtonWebkitBackdrop:ordinaryButton.getPropertyValue('-webkit-backdrop-filter'),rowIds:[...panel.querySelectorAll('.room-tab-row')].map(row=>row.dataset.tab),
  controls:{source:'getComputedStyle',selector:'#room-tabs-panel :is(button,select)',webkitBackdropFilterSupported:CSS.supports('-webkit-backdrop-filter','none'),items:[...panel.querySelectorAll('button,select')].map((control,index)=>{const style=getComputedStyle(control);return{index,tagName:control.tagName,id:control.id,rowId:control.closest('.room-tab-row')?.dataset.tab||'',kind:control.id==='room-tabs-close'?'drawer-close':control.dataset.roomView?'view-'+control.dataset.roomView:control.hasAttribute('data-room-tab-open')?'open':control.hasAttribute('data-room-tab-place')?'place':control.hasAttribute('data-room-tab-close')?'close':'',bounds:rect(control),backdropFilter:style.backdropFilter,webkitBackdropFilter:style.getPropertyValue('-webkit-backdrop-filter')};})}};});
 assert.equal(value.open,true);assert.equal(value.backgroundImage,'none');assert.equal(value.backdropFilter,'none');assert.equal(typeof value.webkitBackdropFilterSupported,'boolean');assert.equal(value.webkitBackdropFilter,value.webkitBackdropFilterSupported?'none':'');assert.equal(value.borderRadius,'17px');assert.equal(value.controls.webkitBackdropFilterSupported,value.webkitBackdropFilterSupported);
 const color=/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/.exec(value.backgroundColor);assert.ok(color&&color.slice(1).every(channel=>Number(channel)<=255),'Room drawer stays opaque in the selected appearance');
 assert.equal(value.ordinaryDialogBackdrop,'blur(22px) saturate(1.15)','The opaque drawer override does not remove other dialogs’ material');assert.equal(value.ordinaryButtonBackdrop,'blur(14px) saturate(1.15)');assert.equal(value.ordinaryButtonWebkitBackdrop,value.webkitBackdropFilterSupported?'blur(14px) saturate(1.15)':'');
 assert.deepEqual([...value.rowIds],[...expectedIds],'Every outside tab from the preceding actual model transition has a drawer card');
 const expected=[['','view-list'],['','view-grid'],['','drawer-close'],...value.rowIds.flatMap(id=>['open','place','close'].map(kind=>[id,kind]))];assert.equal(value.controls.items.length,expected.length);
 for(const [index,control]of value.controls.items.entries()){assert.equal(control.index,index);assert.equal(control.tagName,'BUTTON');assert.deepEqual([control.rowId,control.kind],expected[index]);assert.equal(control.id,control.kind==='drawer-close'?'room-tabs-close':'');assert.equal(control.backdropFilter,'none');assert.equal(control.webkitBackdropFilter,value.controls.webkitBackdropFilterSupported?'none':'');}return value;
}

async function drawerScrollReadback(page){
 const value=await page.evaluate(()=>{
  const list=document.querySelector('.room-tabs-list'),bounds=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
  return{scrollHeight:list.scrollHeight,clientHeight:list.clientHeight,scrollWidth:list.scrollWidth,clientWidth:list.clientWidth,
   overflowY:getComputedStyle(list).overflowY,rows:[...list.querySelectorAll('.room-tab-row')].map(card=>({id:card.dataset.tab,
    card:bounds(card),actions:bounds(card.querySelector('.room-tab-actions')),close:bounds(card.querySelector('.room-tab-close'))}))};
 });
 assert.ok(value.scrollHeight>value.clientHeight,'Long outside list scrolls vertically instead of compressing cards');
 assert.equal(value.overflowY,'auto');assert.ok(value.scrollWidth<=value.clientWidth+1,'No sideways clipped action buttons');
 for(const item of value.rows){
  assert.ok(item.close.width>=28&&item.close.height>=28,'Every card retains its complete close target');
  for(const name of ['actions','close']){const box=item[name],card=item.card;
   assert.ok(box.x>=card.x-.5&&box.y>=card.y-.5&&box.right<=card.right+.5&&box.bottom<=card.bottom+.5,
    'All '+item.id+' '+name+' controls remain inside their unclipped card');
  }
 }
 return value;
}

async function classicHeaderReadback(page,total){
 await settle(page);
 const value=await page.evaluate(()=>{
  const strip=document.querySelector('#tabstrip'),plus=document.querySelector('#new-tab'),rect=node=>node.getBoundingClientRect().toJSON(),button=rect(plus);
  return{single:strip.dataset.singleWindow,density:strip.dataset.density,scrollWidth:strip.scrollWidth,clientWidth:strip.clientWidth,scrollLeft:strip.scrollLeft,bounds:rect(strip),
   newTab:{count:document.querySelectorAll('#new-tab').length,action:plus.dataset.action,label:plus.getAttribute('aria-label'),bounds:button,order:[...strip.children].map(node=>node===plus?'+':node.dataset.tab||''),gap:parseFloat(getComputedStyle(strip).columnGap)||0,hit:plus.contains(document.elementFromPoint(button.x+button.width/2,button.y+button.height/2))},
   tabs:[...strip.querySelectorAll('.tab-item')].map(tab=>({id:tab.dataset.tab,group:tab.dataset.roomGroup,active:tab.classList.contains('active'),bounds:rect(tab),iconDisplay:getComputedStyle(tab.querySelector('.favicon')).display}))};
 });
 assert.equal(value.single,'true');assert.equal(value.tabs.length,total);
 const placed=value.tabs.filter(tab=>tab.group==='placed'),outside=value.tabs.filter(tab=>tab.group==='outside');
 assert.deepEqual(value.tabs.map(tab=>tab.id),[...placed,...outside].map(tab=>tab.id),'Placed tabs lead, followed by all outside tabs');
 const selected=value.tabs.find(tab=>tab.active);assert.ok(selected&&selected.bounds.left>=value.bounds.left-.5&&selected.bounds.right<=value.bounds.right+.5,'Active/new tab is visible inside the scrollable header');
 assert.ok(value.tabs.every(tab=>tab.bounds.width>=28-.5&&tab.iconDisplay!=='none'),'Dense single-window tabs retain actual favicon targets');
 const plus=value.newTab;assert.equal(plus.count,1);assert.equal(plus.action,'new-tab');assert.ok(plus.label);assert.equal(plus.hit,true);
 assert.deepEqual(plus.order,[...placed.map(tab=>tab.id),'+',...outside.map(tab=>tab.id)],'Only the existing + separates room tabs from outside tabs');
 assert.ok(plus.bounds.width>=27.5&&plus.bounds.left>=value.bounds.left-.5&&plus.bounds.right<=value.bounds.right+.5,'The boundary + remains visible after scrolling');
 if(placed.length&&outside.length)assert.ok(Math.abs(outside[0].bounds.left-placed.at(-1).bounds.right-plus.bounds.width-2*plus.gap)<.6,'No additional separator or spacer divides the groups');
 assert.ok(selected.bounds.right<=plus.bounds.left+.5||selected.bounds.left>=plus.bounds.right-.5,'The boundary + does not cover the active tab');
 return value;
}

async function headerDragSource(page,id){
 const selector='#tabstrip .tab-item[data-tab="'+id+'"] .tab-title';
 const bounds=await page.locator(selector).boundingBox();assert.ok(bounds,'The existing tab title has a pointer target');
 // The ordinary favicon centre must remain a real title target after hover.
 // The separate corner-close must not intercept selection or drag initiation.
 // Observe trusted pointer input without dispatching DOM events or changing
 // arrangement state to make the check pass.
 const point={x:bounds.x+bounds.width/2,y:bounds.y+bounds.height/2};
 await page.mouse.move(point.x,point.y);await settle(page);
 const observed=await page.evaluate(({id,point})=>{
  const hit=document.elementFromPoint(point.x,point.y),item=hit?.closest('.tab-item');
  const close=document.querySelector('#tabstrip .tab-item[data-tab="'+id+'"] .tab-close');
  const closeBounds=close?.getBoundingClientRect().toJSON();
  return{point,id:item?.dataset.tab||'',title:!!hit?.closest('.tab-title'),control:!!hit?.closest('.tab-close,[data-tab-mute]'),closeBounds};
 },{id,point});
 assert.equal(observed.id,id,'The actual pointer hit belongs to the intended existing tab');
 assert.equal(observed.title,true,'The drag starts on the actual tab title');
 assert.equal(observed.control,false,'The drag does not press Close or Mute');
 await page.evaluate(()=>{integration.headerDragDown=null;document.addEventListener('pointerdown',event=>{
  integration.headerDragDown={trusted:event.isTrusted,button:event.button,id:event.target.closest('.tab-item')?.dataset.tab||'',title:!!event.target.closest('.tab-title'),control:!!event.target.closest('.tab-close,[data-tab-mute]')};
 },{capture:true,once:true});});
 await page.mouse.down();
 const down=await page.evaluate(()=>integration.headerDragDown);
 assert.deepEqual(down,{trusted:true,button:0,id,title:true,control:false},'A real primary pointer press reaches the checked title');
 return{...observed,down};
}

async function prepareLiteralRoomLocale(page){
 // Keep the host task owned by the page until its outcome has been read. The
 // affected scenario must not leave a CDP-awaited async evaluation spanning
 // both the exposed host binding and the synchronous locale DOM rewrite.
 await page.evaluate(()=>{
  if(integration.literalLocaleFixture)throw Error('Literal room fixture is already pending');
  const task=integration.literalLocaleFixture={status:'pending',value:null,error:null};
  task.promise=Promise.resolve().then(()=>integration.roomHost('fixture-add',{id:'room-a-literal',title:'Настройки'})).then(
   value=>{task.value=value;task.status='fulfilled';},
   error=>{task.error={name:error?.name||'Error',message:error?.message||String(error),stack:error?.stack||''};task.status='rejected';}
  );
 });
 await page.waitForFunction(()=>['fulfilled','rejected'].includes(integration.literalLocaleFixture?.status));
 const outcome=await page.evaluate(()=>{const {status,value,error}=integration.literalLocaleFixture;return{status,value,error};});
 if(outcome.status==='rejected'){
  const error=new Error(outcome.error.message);error.name=outcome.error.name;if(outcome.error.stack)error.stack=outcome.error.stack;throw error;
 }
 assert.equal(outcome.status,'fulfilled');assert.deepEqual(outcome.value,{id:'room-a-literal'});
 await page.waitForFunction(()=>MouseTest.model.state.tabs.some(tab=>tab.id==='room-a-literal'&&tab.title==='Настройки'));
 await page.evaluate(()=>{delete integration.literalLocaleFixture;MouseTest.setLocale('en');});
}

async function main(){
 const modulePath=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright');
 const {chromium}=require(modulePath),reports=[],errors=[];let browser,page,host=new RoomHost(),caseNumber=0;
 fs.mkdirSync(output,{recursive:true});
 const fixture=fixtureSource(),html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace('<script src="ai-icons.js">','<script src="room-tabs-fixture.js"></script><script src="ai-icons.js">');
 const server=http.createServer((request,response)=>{
  const name=decodeURIComponent((request.url||'/').split('?')[0]);
  if(name==='/'){response.setHeader('Content-Type','text/html');response.end(html);return;}
  if(name==='/room-tabs-fixture.js'){response.setHeader('Content-Type','text/javascript');response.end(fixture);return;}
  const file=path.resolve(root,'.'+name);
  if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){response.writeHead(404);response.end();return;}
  response.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.json':'application/json'})[path.extname(file)]||'application/octet-stream');fs.createReadStream(file).pipe(response);
 });
 const record=(name,detail={})=>{reports.push({name,...detail});fs.writeFileSync(path.join(output,'progress.json'),JSON.stringify({reports,at:new Date().toISOString()},null,2)+'\n');};
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE||undefined});
  const previewPage=await browser.newPage({viewport:{width:400,height:250}});
  await previewPage.setContent('<body style="margin:0;background:#eef3fa;color:#21324a;font:18px system-ui"><header style="padding:24px;background:#ccdff6;font-weight:650">Owned preview fixture</header><main style="padding:24px"><h2 style="margin:0 0 14px">Window outside the room</h2><p style="font-size:15px">A local, rendered page used only by this UI check.</p></main></body>');
  const previewJPEG='data:image/jpeg;base64,'+(await previewPage.screenshot({type:'jpeg',quality:75})).toString('base64');
  await previewPage.close();
  const fresh=async seed=>{
   await page?.close();host=new RoomHost(seed);host.previewJPEG=previewJPEG;page=await browser.newPage({viewport:{width:1440,height:960},reducedMotion:'reduce'});page.setDefaultTimeout(20000);
   page.on('pageerror',error=>errors.push(error.message));await page.exposeFunction('__mouseRoomHost',(operation,args)=>host.invoke(operation,args));
   await page.goto('http://127.0.0.1:'+server.address().port+'/?case='+(++caseNumber)+'&platform='+host.platform);
   await page.waitForFunction(()=>document.documentElement.dataset.mouseReady==='true');await settle(page);
  };
  const newRoomTab=async()=>{
   const before=await page.evaluate(capacity.readback);await page.locator('#new-tab').click();
   await page.waitForFunction(ids=>{const m=MouseTest.model;return !ids.includes(m.classicTabId)&&m.state.tabs.some(t=>t.id===m.classicTabId)&&!!document.querySelector('#stage .pane[data-pane="p0"] .home-page');},before.ids);
   await page.evaluate(()=>MouseFlush());const after=await page.evaluate(capacity.readback),id=after.classic;
   const placement=capacity.assertTransition(before,after,id);assert.equal(host.bank.members[id],before.desktopId);
   assert.deepEqual(host.preferences().tree,after.tree);assert.deepEqual(host.preferences().slots,after.slots);assert.equal(host.preferences().active,after.active);
   return{before,after,id,placement};
  };

  await fresh({placed:0,panes:1,extra:8});const zero=await page.evaluate(capacity.readback),growth=[];
  assert.equal(zero.placed.length,0);assert.equal(zero.outside.length,8);const retained=clone(host.tabs);
  for(let i=1;i<=13;i++){const value=await newRoomTab();growth.push(value);assert.equal(value.after.placed.length,Math.min(i,12));assert.equal(value.after.outside.length,i<=12?8:9);}
  assert.deepEqual(host.tabs.filter(tab=>retained.some(old=>old.id===tab.id)),retained,'Every earlier outside, side and foreign room tab remains unchanged');
  await page.screenshot({path:path.join(output,'room-capacity-thirteen.png'),scale:'css'});
  record('ordinary-plus-zero-in-eight-outside-through-twelve-and-thirteenth-outside',{initial:zero,growth});
  const twelfth=growth[11].id;await page.evaluate(id=>MouseTest.mutateDesktopTabs('close-tab',{id}),twelfth);
  const emptyTwelfth=await newRoomTab();assert.equal(L.leaves(emptyTwelfth.before.tree).length,12);assert.equal(emptyTwelfth.before.placed.length,11);assert.equal(emptyTwelfth.placement.placed,true);
  record('ordinary-plus-reuses-empty-twelfth-pane',{case:emptyTwelfth});

  await fresh({placed:2,extra:8,pinned:['p1','p2']});const allPinned=await newRoomTab();assert.equal(allPinned.placement.placed,false);
  await page.evaluate(()=>MouseTest.pinPane('p2',false));const sibling=await newRoomTab();assert.equal(sibling.placement.placed,true);
  assert.equal(L.preservesPins({tree:sibling.before.tree,slots:sibling.before.slots,pinnedPanes:sibling.before.pins},{tree:sibling.after.tree,slots:sibling.after.slots}),true);
  record('ordinary-plus-preserves-all-pins-and-splits-only-unpinned-sibling',{allPinned,sibling});

  await fresh({placed:0,panes:1,extra:8});host.holdOpens=true;
  const rapidBefore=await page.evaluate(capacity.readback);for(let i=0;i<5;i++)await page.locator('#new-tab').click();
  await page.waitForFunction(async()=> (await integration.roomHost('fixture-pending-opens')).length===5);
  const pending=[...host.pendingOpens],newestId=pending[4].id;
  for(const [order,index]of [4,1,0,3,2].entries()){
   pending[index].resolve();await page.waitForFunction(count=>Object.values(MouseTest.model.slots).filter(Boolean).length===count,order+1);
  }
  await page.waitForFunction(id=>MouseTest.model.classicTabId===id,newestId);await page.evaluate(()=>MouseFlush());
  const rapidAfter=await page.evaluate(capacity.readback);assert.deepEqual(rapidAfter.outside,rapidBefore.outside);assert.equal(rapidAfter.classic,newestId);assert.equal(rapidAfter.slots[rapidAfter.active],newestId);
  assert.deepEqual(rapidAfter.placed,[...pending.map(value=>value.id)].sort());assert.deepEqual(rapidAfter.header.slice().sort(),rapidAfter.main);assert.deepEqual(host.preferences().slots,rapidAfter.slots);
  record('five-real-plus-clicks-with-out-of-order-host-replies-retain-every-placement-and-latest-focus',{before:rapidBefore,after:rapidAfter,creationOrder:pending.map(value=>value.id),replyOrder:await page.evaluate(()=>integration.openReplies.slice()),resolutionOrder:[4,1,0,3,2]});

  await fresh({placed:2,extra:8});host.holdOpens=true;await page.locator('#new-tab').click();
  await page.waitForFunction(async()=> (await integration.roomHost('fixture-pending-opens')).length===1);
  const oldOpen=host.pendingOpens[0];await page.evaluate(()=>MouseTest.switchDesktop('desk-4'));const foreignBefore=await page.evaluate(capacity.readback);
  oldOpen.resolve();await page.waitForFunction(id=>integration.openReplies.includes(id),oldOpen.id);await settle(page);await page.evaluate(()=>MouseFlush());
  const foreignAfter=await page.evaluate(capacity.readback);assert.deepEqual(foreignAfter,foreignBefore,'A delayed old-room open cannot alter the newly selected room');assert.equal(host.bank.members[oldOpen.id],'desk-3');
  assert.equal(host.tabs.some(tab=>tab.id===oldOpen.id),true,'The real created tab keeps its native room membership');
  record('pending-new-tab-cannot-cross-room-switch',{pendingId:oldOpen.id,owner:host.bank.members[oldOpen.id],otherRoom:foreignBefore,after:foreignAfter});

  await fresh({placed:12,extra:3});
  assert.equal(await page.locator('#room-tabs-button').isVisible(),true);await count(page,3);
  await headerGeometry(page);
  const original=await grid(page),initialIds=host.tabs.filter(tab=>host.bank.members[tab.id]==='desk-3').map(tab=>tab.id);
  assert.equal(await page.locator('#tabstrip .tab-item').count(),12);
  assert.deepEqual(await page.locator('#tabstrip .tab-item').evaluateAll(nodes=>nodes.map(node=>node.dataset.tab)),Array.from({length:12},(_,i)=>'room-a-tab-'+(i+1)));
  assert.deepEqual((await page.evaluate(()=>MouseTest.prefs().tabOrder)).slice().sort(),initialIds.slice().sort(),'Saved tab order includes every outside tab and side session');
  const nativeBefore=geometry(await page.evaluate(()=>integration.layouts.at(-1)?.panels));
  await openPanel(page);assert.equal(await page.locator('.room-tab-row').count(),3);
  assert.deepEqual(await page.locator('.room-tab-row').evaluateAll(nodes=>nodes.map(node=>node.dataset.tab)),['room-a-extra-1','room-a-extra-2','room-a-extra-3']);
  assert.equal(await page.locator('[data-room-tab-place]:enabled').count(),0,'All twelve occupied panes block placement');
  await page.waitForFunction(()=>integration.calls.filter(call=>call.method==='settingsOverlay').at(-1)?.value.open===true);
  assert.deepEqual(geometry(await page.evaluate(()=>integration.layouts.at(-1)?.panels)),nativeBefore,'Panel opening preserves native viewport descriptors');
  assert.deepEqual(await grid(page),original,'Panel opening keeps the complete saved grid');
  await row(page,'room-a-extra-1').locator('[data-room-tab-open]').click();
  await page.waitForFunction(()=>MouseTest.model.classicTabId==='room-a-extra-1');await count(page,3);
  assert.deepEqual(await grid(page),original,'Viewing an outside tab does not move it onto the table');
  assert.equal(await page.locator('#tabstrip .tab-item').count(),15,'Single-window header includes placed and outside tabs');
  await openPanel(page);await row(page,'room-a-extra-2').locator('[data-room-tab-close]').click();await count(page,2);
  assert.equal(host.tabs.some(tab=>tab.id==='room-a-extra-2'),false);assert.equal(host.tabs.some(tab=>tab.id==='room-b-extra-2'),true);
  assert.deepEqual(await grid(page),original);
  await page.waitForFunction(()=>document.querySelector('.room-tab-row[data-tab="room-a-extra-1"] .room-tab-image')?.naturalWidth===400);
  assert.equal(await row(page,'room-a-extra-1').locator('.room-tab-image').getAttribute('src'),previewJPEG);
  assert.equal(await page.locator('#room-tabs-inside-label').textContent(),'В комнате');
  assert.equal(await page.locator('#room-tabs-inside-count').textContent(),'12');
  assert.equal(await page.locator('#room-tabs-outside-label').textContent(),'За комнатой');
  assert.equal(await page.locator('#room-tabs-outside-count').textContent(),'2');
  assert.equal(await page.locator('#room-tabs-panel').evaluate(node=>/на стол|со стола|столе/i.test(node.textContent)),false);
  assert.equal(await row(page,'room-a-extra-1').locator('[data-room-tab-place]').textContent(),'В комнату');
  const views=[];
  for(const mode of ['list','grid']){
   await page.locator('[data-room-view="'+mode+'"]').click();
   assert.equal(await page.locator('.room-tabs-list').getAttribute('data-view'),mode);
   assert.equal(await page.locator('[data-room-view="'+mode+'"]').getAttribute('aria-pressed'),'true');
   assert.deepEqual(await grid(page),original,'Changing the drawer view preserves window membership and placement');
   const dimensions=await page.locator('.room-tab-row').evaluateAll(nodes=>nodes.map(node=>({width:node.getBoundingClientRect().width,height:node.getBoundingClientRect().height,overflow:node.scrollWidth>node.clientWidth+1})));
   assert.ok(dimensions.every(row=>row.width>100&&!row.overflow));views.push({mode,dimensions});
  }
  record('cached-page-preview-list-grid-and-room-wording',{fixturePreview:true,views});
  await closePanel(page);await page.waitForFunction(()=>integration.calls.filter(call=>call.method==='settingsOverlay').at(-1)?.value.open===false);
  record('twelve-visible-panes-outside-preview-close-and-native-viewport-preservation',{initial:3,afterClose:2,visibleHeaderTabs:14,roomPaneLimit:12});

  await page.evaluate(()=>MouseTest.returnToGrid());
  const windowsDrawerBefore=rendererPlatform==='win32'?await page.evaluate(capacity.readback):null;
  await page.locator('#new-tab').click();await count(page,3);
  const windowsDrawerOpened=rendererPlatform==='win32'?await page.evaluate(capacity.readback):null;
  if(rendererPlatform==='win32'){assert.equal(windowsDrawerOpened.classic,'fixture-new-1');assert.deepEqual(windowsDrawerOpened.main,[...windowsDrawerBefore.main,windowsDrawerOpened.classic].sort());assert.deepEqual(windowsDrawerOpened.placed,windowsDrawerBefore.placed);}
  assert.deepEqual(await grid(page),original,'The ordinary plus keeps twelve occupied panes and creates an outside tab');
  assert.equal(await page.locator('#tabstrip .tab-item').count(),15,'The newly opened outside tab stays in the complete single-window header');
  assert.equal(await page.evaluate(()=>MouseTest.model.state.tabs.find(tab=>tab.id===MouseTest.model.classicTabId)?.internal),true);
  await page.evaluate(()=>MouseTest.returnToGrid());await openPanel(page);
  const outside=await page.locator('.pane .page-slot').first().boundingBox();assert.ok(outside);
  await page.mouse.click(outside.x+20,outside.y+20);await page.waitForFunction(()=>!document.querySelector('#room-tabs-panel')?.open);
  assert.deepEqual(await grid(page),original,'Outside dismissal does not activate or rearrange a page underneath');
  let windowsDrawerMembership;
  if(rendererPlatform==='win32'){
   windowsDrawerMembership={source:'existing RoomHost and production DesktopBank after the ordinary plus',before:windowsDrawerBefore,opened:windowsDrawerOpened,afterDismiss:await page.evaluate(capacity.readback),host:{desktopId:host.bank.active,main:host.tabs.filter(tab=>host.bank.members[tab.id]===host.bank.active&&tab.lane!=='side').map(tab=>tab.id).sort(),slots:clone(host.preferences().slots)}};
   assert.deepEqual(windowsDrawerMembership.opened.outside,['fixture-new-1','room-a-extra-1','room-a-extra-3']);assert.deepEqual(windowsDrawerMembership.afterDismiss.outside,windowsDrawerMembership.opened.outside);assert.deepEqual(windowsDrawerMembership.host.main,windowsDrawerMembership.opened.main);assert.deepEqual(windowsDrawerMembership.host.slots,original.slots);
  }
  record('ordinary-new-tab-and-outside-dismissal-preserve-table',rendererPlatform==='win32'?{drawerMembership:windowsDrawerMembership}:{});
  const windowsDrawerSurfaces=[];
  for(const theme of ['light','dark']){
   await page.evaluate(theme=>MouseTest.setTheme(theme),theme);await openPanel(page);
   if(rendererPlatform==='win32'){windowsDrawerSurfaces.push(await drawerSurfaceReadback(page,windowsDrawerMembership.opened.outside));await page.evaluate(()=>MouseTest.setTheme('glass'));await settle(page);windowsDrawerSurfaces.push(await drawerSurfaceReadback(page,windowsDrawerMembership.opened.outside));await page.evaluate(theme=>MouseTest.setTheme(theme),theme);await settle(page);}
   const bounds=await page.locator('#room-tabs-panel').boundingBox();assert.ok(bounds&&bounds.x>=0&&bounds.x+bounds.width<=1441&&bounds.y>=0&&bounds.y+bounds.height<=961);
   assert.equal(await page.locator('#room-tabs-button').getAttribute('aria-expanded'),'true');
   assert.equal(await page.locator('#room-tabs-panel').evaluate(node=>node.scrollWidth<=node.clientWidth+1),true);
   for(const mode of ['list','grid']){
    await page.locator('[data-room-view="'+mode+'"]').click();await settle(page);
    await page.screenshot({path:path.join(output,'room-tabs-'+theme+'-'+mode+'.png'),scale:'css'});
   }
   await page.screenshot({path:path.join(output,'room-tabs-'+theme+'.png'),scale:'css'});await closePanel(page);
  }
  record('light-dark-sidebar-screenshots-and-bounded-layout',rendererPlatform==='win32'?{drawerSurfaces:windowsDrawerSurfaces}:{});

  await fresh({placed:1,extra:0});await count(page,0);await openPanel(page);assert.equal(await page.locator('.room-tab-row').count(),0);
  assert.equal(await page.locator('.room-tabs-empty strong').textContent(),'За комнатой пока нет окон');
  await page.screenshot({path:path.join(output,'room-tabs-empty.png'),scale:'css'});await closePanel(page);
  const rightEdges=[];for(const width of [1440,900,1440]){await page.setViewportSize({width,height:960});rightEdges.push(await headerGeometry(page));}
  record('right-edge-counter-with-one-tab-and-window-resize',{widths:rightEdges.map(value=>value.viewport),rightGaps:rightEdges.map(value=>value.toolbar.right-value.button.right)});
  await fresh({placed:1,extra:99});await count(page,99);
  await page.evaluate(()=>integration.roomHost('fixture-add',{id:'room-a-extra-100'}));await count(page,'99+');await openPanel(page);
  assert.equal(await page.locator('.room-tab-row').count(),100,'99+ caps the label, never the accessible tab list');
  assert.equal(await page.locator('#tabstrip .tab-item').count(),1);
  record('zero-ninety-nine-one-hundred-counter-boundaries',{counts:[0,99,100],lastLabel:'99+',lastRows:100});

  for(const theme of ['light','dark']){
   await fresh({placed:7,extra:16});await page.evaluate(theme=>MouseTest.setTheme(theme),theme);const before=await grid(page);await openPanel(page);
   const geometry=await drawerScrollReadback(page);assert.equal(geometry.rows.length,16);
   await page.screenshot({path:path.join(output,'room-tabs-scroll-'+theme+'-top.png'),scale:'css'});
   await page.locator('.room-tabs-list').hover();await page.mouse.wheel(0,geometry.scrollHeight);
   await page.waitForFunction(()=>{const list=document.querySelector('.room-tabs-list');return list.scrollTop+list.clientHeight>=list.scrollHeight-2;});
   const last=row(page,'room-a-extra-16');await last.locator('[data-room-tab-close]').click();await count(page,15);
   assert.equal(host.tabs.some(tab=>tab.id==='room-a-extra-16'),false,'The last scrolled card has a usable close button');
   assert.deepEqual(await grid(page),before,'Closing an outside card preserves all placed windows');
   await drawerScrollReadback(page);await page.screenshot({path:path.join(output,'room-tabs-scroll-'+theme+'-bottom.png'),scale:'css'});
   record('outside-card-scroll-keeps-close-actions-'+theme,{initialRows:16,afterClose:15,geometry});
  }

  await fresh({placed:2,panes:3,extra:2});const emptyBefore=await grid(page),shortHeader=await headerGeometry(page);await openPanel(page);
  await row(page,'room-a-extra-1').locator('[data-room-tab-place]').click();
  await page.waitForFunction(()=>Object.values(MouseTest.model.slots).includes('room-a-extra-1'));await count(page,1);await page.evaluate(()=>MouseFlush());
  const emptyAfter=await grid(page);assert.deepEqual(emptyAfter.tree,emptyBefore.tree);assert.equal(emptyAfter.slots.p1,emptyBefore.slots.p1);assert.equal(emptyAfter.slots.p2,emptyBefore.slots.p2);assert.equal(emptyAfter.slots.p3,'room-a-extra-1');
  assert.equal(host.bank.preferences().slots.p3,'room-a-extra-1','Placement persists through the production DesktopBank');
  assert.ok((await headerGeometry(page)).strip.width>shortHeader.strip.width,'Adding a placed tab grows the strip without reserving the counter auto margin');
  record('explicit-placement-fills-empty-pane-without-replacing-occupants');

  await fresh({placed:2,extra:1,pinned:['p1']});const splitBefore=await grid(page);await openPanel(page);
  await row(page,'room-a-extra-1').locator('[data-room-tab-place]').click();
  await page.waitForFunction(()=>Object.values(MouseTest.model.slots).includes('room-a-extra-1'));await count(page,0);await page.evaluate(()=>MouseFlush());
  const splitAfter=await grid(page);assert.equal(L.leaves(splitAfter.tree).length,3);assert.deepEqual(splitAfter.pins,splitBefore.pins);assert.equal(L.preservesPins({tree:splitBefore.tree,slots:splitBefore.slots,pinnedPanes:splitBefore.pins},{tree:splitAfter.tree,slots:splitAfter.slots,pinnedPanes:splitAfter.pins}),true);
  assert.equal(splitAfter.slots.p1,splitBefore.slots.p1);assert.equal(splitAfter.slots.p2,splitBefore.slots.p2);assert.ok(Object.values(host.preferences().slots).includes('room-a-extra-1'));
  await fresh({placed:2,extra:1,pinned:['p1','p2']});await openPanel(page);assert.equal(await row(page,'room-a-extra-1').locator('[data-room-tab-place]').isDisabled(),true);
  record('explicit-placement-adds-one-pane-under-twelve-and-preserves-pins');

  await fresh({placed:12,extra:2,foreignExtra:4});const firstRoom=await grid(page),oldState=host.state();await openPanel(page);
  await page.evaluate(()=>MouseTest.switchDesktop('desk-4'));await count(page,4);assert.equal(await page.locator('#room-tabs-panel').evaluate(node=>node.open),false);
  const otherRoom=await grid(page);await openPanel(page);assert.equal(await page.locator('.room-tab-row').count(),4);
  assert.equal(await page.locator('.room-tab-row').evaluateAll(nodes=>nodes.every(node=>node.dataset.tab.startsWith('room-b-'))),true);
  await page.evaluate(state=>{integration.emit('onState',state);integration.emit('onActivateTab',{desk:'desk-3',id:'room-a-extra-1',sourceId:'room-a-tab-1'});},oldState);await settle(page);await count(page,4);
  assert.deepEqual(await grid(page),otherRoom);assert.equal(await page.evaluate(()=>MouseTest.model.classicTabId),'');
  await page.evaluate(()=>integration.roomHost('fixture-add',{desk:'desk-3',id:'room-a-background-child'}));await count(page,4);
  await page.evaluate(()=>MouseTest.switchDesktop('desk-3'));await count(page,3);assert.deepEqual(await grid(page),firstRoom);
  await page.evaluate(async()=>{const child=await integration.roomHost('fixture-add',{desk:'desk-3',id:'room-a-popup-child'});integration.emit('onActivateTab',{desk:'desk-3',id:child.id,sourceId:'room-a-tab-1'});});
  await page.waitForFunction(()=>MouseTest.model.classicTabId==='room-a-popup-child');await count(page,4);assert.deepEqual(await grid(page),firstRoom);
  record('room-ownership-background-popup-and-stale-event-boundaries');

  await page.evaluate(()=>MouseFlush());const saved=host.saved(),expectedOrder=await page.evaluate(()=>MouseTest.prefs().tabOrder),expectedGrid=await grid(page);
  host=new RoomHost({saved});await page.reload();await page.waitForFunction(()=>document.documentElement.dataset.mouseReady==='true');await count(page,4);
  assert.deepEqual(await grid(page),expectedGrid);assert.deepEqual(await page.evaluate(()=>MouseTest.prefs().tabOrder),expectedOrder);
  assert.deepEqual({...host.bank.members},saved.bank.members);assert.equal(host.tabs.length,saved.tabs.length);await openPanel(page);assert.equal(await page.locator('.room-tab-row').count(),4);
  record('serialized-production-room-bank-and-all-tab-ids-survive-shell-relaunch',{tabs:saved.tabs.length,roomOrder:expectedOrder.length});

  await fresh({placed:1,extra:0,roomName:'Настройки'});
  await prepareLiteralRoomLocale(page);
  await openPanel(page);await settle(page);
  assert.equal(await page.locator('#room-tabs-title').textContent(),'Outside this room');
  assert.equal(await page.locator('#room-tabs-room').textContent(),'Настройки','Custom room name is literal in English UI');
  assert.equal(await row(page,'room-a-literal').locator('.room-tab-name').textContent(),'Настройки');
  assert.equal(await row(page,'room-a-literal').locator('[data-room-tab-open]').getAttribute('title'),'Настройки');
  assert.equal(await row(page,'room-a-literal').locator('[data-room-tab-open]').getAttribute('aria-label'),'Open window: Настройки');
  assert.equal(await row(page,'room-a-literal').locator('[data-room-tab-place]').textContent(),'Into room');
  await page.evaluate(()=>{MouseTest.setLocale('ru');MouseTest.setLocale('en');});await settle(page);
  assert.equal(await row(page,'room-a-literal').locator('.room-tab-name').textContent(),'Настройки');
  assert.equal(await page.locator('#room-tabs-room').textContent(),'Настройки');
  record('english-controls-preserve-user-tab-title-and-custom-room-name');

  await fresh({placed:12,extra:88});const hundredGrid=await grid(page),hundredIds=host.tabs.map(tab=>tab.id),dragId='room-a-extra-88';
  await page.evaluate(id=>MouseTest.showClassic(id),dragId);
  const hundred=await classicHeaderReadback(page,100);assert.equal(hundred.density,'icons');assert.ok(hundred.scrollWidth>hundred.clientWidth);
  assert.equal(hundred.tabs.filter(tab=>tab.group==='placed').length,12);assert.equal(hundred.tabs.filter(tab=>tab.group==='outside').length,88);
  const fractionalWidths=[];
  const checkHeaderWidths=async total=>{
   for(const width of [1000,1015,1016,1017,1024,1440]){
    await page.setViewportSize({width,height:669});const value=await classicHeaderReadback(page,total),selected=value.tabs.find(tab=>tab.active);
    const endPadding=await page.locator('#tabstrip').evaluate(node=>parseFloat(getComputedStyle(node).paddingInlineEnd));
    assert.equal(endPadding,1,'Scrollable header retains actual layout padding after its final tab');
    assert.ok(selected.bounds.left>=value.bounds.left-.01&&selected.bounds.right<=value.bounds.right+.01,'Fractional active/new tab is fully visible after ordinary resize, without fixture scrolling');
    fractionalWidths.push({total,width,endPadding,strip:value.bounds,active:selected.bounds,scrollLeft:value.scrollLeft,scrollWidth:value.scrollWidth,clientWidth:value.clientWidth});
   }
   await page.setViewportSize({width:1440,height:960});await settle(page);
  };
  await checkHeaderWidths(100);
  await page.screenshot({path:path.join(output,'room-tabs-hundred-classic.png'),scale:'css'});
  await page.locator('#new-tab').click();await page.waitForFunction(()=>MouseTest.model.classicTabId.startsWith('fixture-new-'));
  const newest=await classicHeaderReadback(page,101);assert.equal(newest.tabs.find(tab=>tab.active).id,await page.evaluate(()=>MouseTest.model.classicTabId));assert.equal(newest.tabs[12].id,newest.tabs.find(tab=>tab.active).id,'A new outside tab sits immediately after +');
  await checkHeaderWidths(101);
  assert.deepEqual(await grid(page),hundredGrid,'Opening the 101st tab preserves all twelve room placements');
  const newTabId=await page.evaluate(()=>MouseTest.model.classicTabId);
  const dragTitle=page.locator('#tabstrip .tab-item[data-tab="'+dragId+'"] .tab-title');await dragTitle.scrollIntoViewIfNeeded();
  const source=await dragTitle.boundingBox();assert.ok(source);
  await page.mouse.move(source.x+source.width/2,source.y+source.height/2);
  const iconHit=await page.evaluate(({x,y})=>{const hit=document.elementFromPoint(x,y);return{id:hit?.closest('.tab-item')?.dataset.tab,close:!!hit?.closest('.tab-close'),title:!!hit?.closest('.tab-title')};},{x:source.x+source.width/2,y:source.y+source.height/2});
  assert.deepEqual(iconHit,{id:dragId,close:false,title:true},'Hovering a compressed favicon must leave its centre available for selection and dragging');
  await page.mouse.click(source.x+source.width/2,source.y+source.height/2);await page.waitForFunction(id=>MouseTest.model.classicTabId===id,dragId);await classicHeaderReadback(page,101);
  const newTab=page.locator('#tabstrip .tab-item[data-tab="'+newTabId+'"]');await newTab.hover();
  const close=await newTab.locator('.tab-close').boundingBox();assert.ok(close&&close.width>=14&&close.height>=14,'Compressed tabs retain a separate close target');
  await page.mouse.click(close.x+close.width/2,close.y+close.height/2);await classicHeaderReadback(page,100);
  assert.equal(host.tabs.some(tab=>tab.id===newTabId),false,'An explicit corner-close removes only the new tab');assert.equal(await page.evaluate(()=>MouseTest.model.classicTabId),dragId);
  await dragTitle.scrollIntoViewIfNeeded();const dragSource=await headerDragSource(page,dragId);
  await page.mouse.move(dragSource.point.x,dragSource.point.y+12,{steps:2});await page.waitForFunction(()=>MouseTest.model.swapDrag&&!MouseTest.model.classicTabId);
  const destination=await page.locator('.pane[data-pane="p1"] .page-slot').boundingBox();assert.ok(destination);
  await page.mouse.move(destination.x+destination.width/2,destination.y+destination.height/2,{steps:12});await page.mouse.up();
  await page.waitForFunction(id=>MouseTest.model.slots.p1===id&&!MouseTest.model.swapDrag,dragId);await page.evaluate(()=>MouseFlush());
  assert.equal(await page.locator('#tabstrip .tab-item').count(),12,'Only the room view retains the twelve-tab limit');
  assert.equal(host.preferences().slots.p1,dragId,'Real pointer drag places the outside header tab through DesktopBank');
  assert.deepEqual(host.tabs.filter(tab=>hundredIds.includes(tab.id)).map(tab=>tab.id),hundredIds,'Header navigation and dragging preserve every original tab');
  record('hundred-tab-header-placement-groups-favicon-compression-new-tab-reveal-and-real-drag',{hundred,newest,fractionalWidths,iconHit,explicitlyClosedNewTab:newTabId,drag:{id:dragId,pane:'p1',source:dragSource},roomPaneLimit:12});

  await fresh({placed:2,extra:3,platform:'linux'});
  assert.equal(await page.locator('#room-tabs-button').isVisible(),false);assert.equal(await page.locator('#room-tabs-panel').isVisible(),false);
  assert.equal(await page.locator('#tabstrip .tab-item').count(),5,'Unsupported platforms retain their previous complete tab strip');
  record('unsupported-platform-tab-strip-preserved');
  assert.deepEqual(errors,[],'Complete shipped shell must not emit uncaught page errors');
  const summary={schema:1,pass:true,rendererPlatform,actualNative:false,source:process.env.GITHUB_SHA?{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT}:null,browser:await browser.version(),sandbox:true,reports,pageErrors:errors,limitations:['Native desktop elevation and page rendering are host fixtures; installed-app proof is separate','Fixture pages contain no live websites; production DesktopBank handles ownership, pins and serialization'],sourceHashes:Object.fromEntries(['browser.js','room-tabs.js','room-tabs.css','index.html','mouse-613-ui.js','mouse-613.css','mac-workspace-polish.css','browser.css','chrome-glass.css','layout.js',...(rendererPlatform==='win32'?['mac-polish.css']:[])].map(name=>[name,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest('hex')]))};
  if(rendererPlatform==='win32')summary.producerSha256=crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex');
  fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(summary,null,2)+'\n');console.log('MOUSE_ROOM_TABS_UI_PASS '+reports.length);
 }catch(error){await page?.screenshot({path:path.join(output,'failure.png')}).catch(()=>{});fs.writeFileSync(path.join(output,'failure.json'),JSON.stringify({pass:false,message:error.message,stack:error.stack,errors,reports},null,2)+'\n');throw error;}
 finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
}
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
module.exports={RoomHost,fixtureSource,prepareLiteralRoomLocale,drawerSurfaceReadback};
