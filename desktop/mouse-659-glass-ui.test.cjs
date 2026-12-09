'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),A=require('./mouse/appearance.js'),schema=require('./mouse-sync-schema.cjs'),sync=require('./mouse-config-sync.cjs'),{create}=require('./mouse/chrome-glass.js');

function currentUpdate64Fixture(platform='win32',version='6.0.64'){
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),document=require('./testfixtures/mouse-account-dom.cjs')(),source=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
 const html=source('mouse/index.html'),begin=html.indexOf('<dialog id="update-dialog"'),end=html.indexOf('</dialog>',begin);assert.ok(begin>=0&&end>begin);
 document.body.innerHTML='<button id="version-button"></button><button id="settings-button"></button><dialog id="settings-dialog"><button data-close-dialog></button></dialog>'+html.slice(begin,end+9);
 const proto=Object.getPrototypeOf(document.body),oldQuery=proto.querySelectorAll,dialog=document.querySelector('#update-dialog'),settings=document.querySelector('#settings-dialog'),body=dialog.querySelector('.dialog-content');
 proto.querySelectorAll=function(selector){if(selector==='.dialog-content>.hint')return body.children.filter(node=>node.nodeType===1&&node.className==='hint');if(selector==='#update-status,.dialog-content>.hint')return[document.querySelector('#update-status'),...body.children.filter(node=>node.nodeType===1&&node.className==='hint')];return oldQuery.call(this,selector);};
 Object.defineProperty(proto,'classList',{get(){const node=this;return{contains:name=>node.className.split(/\s+/).includes(name),add:(...names)=>{node.className=[...new Set([...node.className.split(/\s+/).filter(Boolean),...names])].join(' ');},remove:(...names)=>{node.className=node.className.split(/\s+/).filter(value=>!names.includes(value)).join(' ');}};}});
 Object.defineProperty(proto,'ownerDocument',{get:()=>document});proto.contains=function(node){for(let item=node;item;item=item.parentElement)if(item===this)return true;return false;};
 proto.matches=function(selector){return selector===':modal'?this===dialog&&dialog.open:selector[0]==='.'?this.classList.contains(selector.slice(1)):false;};
 document.createElementNS=(_ns,tag)=>document.createElement(tag);document.documentElement.lang='ru';
 const model={theme:'dark',appearance:{paneMode:'square',whiteTone:0}},box=(x,y,width,height)=>({x,y,left:x,top:y,right:x+width,bottom:y+height,width,height});let covered=false;
 // Actual markup, SVG constructor, phase renderer and native hit observer run
 // below. The DOM host supplies geometry/CSS; native pixels stay CI gates.
 proto.getBoundingClientRect=function(){
  const details=dialog.dataset.details==='true';
  if(this===dialog)return box(300,100,600,600);
  if(this===body)return details?box(432,232,336,336):box(300,100,600,600);
  if(this.id==='update-mouse')return box(510,310,180,180);
  if(['update-status','update-guidance','update-platform-note'].includes(this.id)){const i=['update-status','update-guidance','update-platform-note'].indexOf(this.id);return details?box(432,310+70*i,336,40):box(426,508,348,40);}
  if(this.tagName==='BUTTON'&&this.style.width){return box(300+parseFloat(this.style.left)*6,100+parseFloat(this.style.top)*6,parseFloat(this.style.width)*6,parseFloat(this.style.height)*6);}
  return box(0,0,1200,820);
 };
 proto.getClientRects=function(){return[this.getBoundingClientRect()];};
 Object.defineProperties(body,{clientHeight:{get:()=>dialog.dataset.details==='true'?336:600},scrollHeight:{get:()=>dialog.dataset.details==='true'?336:600}});
 dialog.clientWidth=dialog.clientHeight=dialog.scrollWidth=dialog.scrollHeight=600;
 const logo=document.querySelector('#update-mouse');logo.complete=true;logo.naturalWidth=logo.naturalHeight=220;
 const progress=document.querySelector('#update-progress');let progressValue=0;Object.defineProperty(progress,'value',{get:()=>progressValue,set:value=>{progressValue=Number(value);}});
 const style=(node,pseudo)=>{
  const dark=model.theme==='dark',base={display:node.hidden?'none':'block',visibility:node===logo&&dialog.dataset.details==='true'?'hidden':'visible',opacity:node.disabled?'.42':'1',pointerEvents:'auto',overflowX:'visible',overflowY:'visible',borderTopLeftRadius:node===dialog?'50%':node.classList.contains('update-ring-action')?'0px':'50%',clipPath:node.style.clipPath||'none',color:dark?'rgb(160, 160, 160)':'rgb(36, 40, 49)',backgroundColor:dark?'rgb(34, 40, 50)':'rgb(230, 232, 236)'};
  if(pseudo==='::backdrop')return{...base,backgroundColor:'rgba(0, 0, 0, 0.82)'};
  if(pseudo==='::before')return{...base,backgroundColor:dark?'rgb(21, 26, 34)':'rgb(250, 250, 250)'};
  return base;
 };
 document.defaultView={innerWidth:1200,innerHeight:820,getComputedStyle:style};
 document.elementFromPoint=(x,y)=>{
  if(covered)return document.body;
  for(const button of dialog.querySelectorAll('button')){
   if(button.hidden)continue;const r=button.getBoundingClientRect();if(x<r.left||x>=r.right||y<r.top||y>=r.bottom)continue;
   const polygon=button.style.clipPath;if(!polygon)return button;
   const points=polygon.slice(8,-1).split(',').map(pair=>pair.trim().split(/\s+/).map(parseFloat));let inside=false;
   for(let i=0,j=points.length-1;i<points.length;j=i++){const [xi,yi]=points[i],[xj,yj]=points[j],px=(x-r.x)/r.width*100,py=(y-r.y)/r.height*100;if((yi>py)!==(yj>py)&&px<(xj-xi)*(py-yi)/(yj-yi)+xi)inside=!inside;}
   if(inside)return button;
  }
  return dialog;
 };
 const context=vm.createContext({document,MouseNative:{platform,version},MouseTest:{model,settingsUI:{close:()=>settings.close()}},MouseUpdateBadge:require('./mouse/mouse-update-badge.js'),ResizeObserver:class{observe(){}},innerWidth:1200,innerHeight:820,getComputedStyle:style});
 for(const file of ['mouse/update-burrow.js','mouse/mouse-620-ui.js'])vm.runInContext(source(file),context);
 const browser=source('mouse/browser.js'),renderBegin=browser.indexOf(' function renderUpdate(s){'),renderEnd=browser.indexOf("\n $('#update-install').onclick",renderBegin);assert.ok(renderBegin>=0&&renderEnd>renderBegin);
 context.$=selector=>document.querySelector(selector);context.N=context.MouseNative;vm.runInContext(browser.slice(renderBegin,renderEnd),context);
 const closeBegin=browser.indexOf(" document.querySelectorAll('[data-close-dialog]').forEach"),closeEnd=browser.indexOf("document.querySelectorAll('dialog').forEach",closeBegin);assert.ok(closeBegin>=0&&closeEnd>closeBegin);vm.runInContext(browser.slice(closeBegin,closeEnd),context);
 const loaded={exports:{}};new Function('require','module','process',source('mouse-637-update-ui-smoke.cjs'))(require,loaded,{platform});const verify=loaded.exports,api=verify.fixtures,scope={platform,version},hit=require('./mouse-smoke-hit-target.cjs').nativeHitTarget;
 const js=async script=>JSON.parse(JSON.stringify(vm.runInContext(script,context))),observe=(observer=api,selectedScope=scope)=>js('('+observer.readback.toString()+')('+hit.toString()+','+JSON.stringify(selectedScope)+')');
 const set=(phase,theme='dark')=>{model.theme=theme;context.renderUpdate(api.snapshot(phase,version));};
 const clicks=[],captures=[];const click=async selector=>{
  if(selector==='#settings-button')settings.open=true;
  else if(selector==='#settings-sidebar-update'){assert.equal(settings.open,true);dialog.open=true;}
  else{const node=document.querySelector(selector);assert.ok(node,'Actual update control exists: '+selector);if(node.closest('#update-dialog'))assert.equal(hit(node,{}).ready,true,'Controlled event requires the shipped native hit observer');node.dispatch('click');node.onclick?.();}
  const receipt={selector,source:'controlled unit event'};clicks.push(receipt);return receipt;
 };
 return{document,dialog,settings,model,source,context,verify,api,scope,observe,set,js,click,clicks,captures,cover:value=>{covered=value;},fixture:{js,frame:async()=>{},until:async(check,label)=>{assert.ok(await check(),label);},identity:async record=>({id:record.id,url:'https://owned.invalid/'}),assertIdentity:assert.deepEqual,nativeState:()=>({visible:true,parentVisible:true,cachedVisible:true,attached:true})}};
}

test('current Windows64 update observer follows the shipped annular constructor and phase renderer in both themes',async()=>{
 for(const platform of ['win32','darwin']){
  const f=currentUpdate64Fixture(platform);f.dialog.open=true;assert.equal(f.document.elementFromPoint(600,133).id,'update-minimize','The old top ring witness intersects the actual annular control');assert.equal(f.document.elementFromPoint(333,400),f.dialog,'The side witness clears the actual header and action sectors');
  for(const theme of ['light','dark'])for(const phase of f.api.PHASES){f.set(phase,theme);const row=await f.observe();f.api.assertPresentation(row,phase,theme);assert.equal(row.controls.length,7);assert.equal(row.textControls,true);assert.deepEqual(f.api.presentationWitnesses(row).map(value=>value.point),[{x:333,y:400},{x:450,y:400}]);assert.equal(row.controls.find(control=>control.selector==='#update-details-toggle').arcLabel,'Информация');}
  await f.click('#update-details-toggle');const details=await f.observe();f.api.assertDescription(details);assert.equal(details.controls.find(control=>control.selector==='#update-details-toggle').arcLabel,'Назад');assert.deepEqual(f.api.presentationWitnesses(details).map(value=>value.point),[{x:333,y:400},{x:792,y:400}]);
  await f.click('#update-details-toggle');f.api.assertPresentation(await f.observe(),'error','dark');
 }
 const f=currentUpdate64Fixture();f.dialog.open=true;f.set('ready');const current=await f.observe();
 for(const scope of [{platform:'win32',version:'6.0.63'},{platform:'win32',version:'6.0.640'},{platform:'linux',version:'6.0.64'},{platform:'darwin',version:'6.0.64'},{}]){const legacy=await f.observe(f.api,scope);assert.equal(legacy.controls.length,6);assert.equal(legacy.version,undefined);assert.equal(f.api.annularControls(legacy),false);assert.throws(()=>f.api.assertPresentation(legacy,'ready','dark'));}
 assert.equal(current.version,'6.0.64');assert.equal(f.api.annularControls({platform:'darwin'}),true);assert.equal(f.api.annularControls({platform:'linux',version:'6.0.64'}),false);
 for(const native of [{platform:'win32',version:'6.0.63'},{platform:'win32',version:'6.0.640'},{platform:'linux',version:'6.0.64'},{platform:'darwin',version:'6.0.64'},{platform:'win32'}]){f.context.MouseNative=native;await assert.rejects(f.observe(),/does not match its installed renderer/);}
 f.context.MouseNative={platform:'win32',version:'6.0.64'};f.api.assertPresentation(await f.observe(),'ready','dark');
});

test('current Windows64 annular observer refuses covered, displaced, icon-only and incomplete information controls',async()=>{
 const f=currentUpdate64Fixture();f.dialog.open=true;f.set('ready');const row=await f.observe(),info=value=>value.controls.find(control=>control.selector==='#update-details-toggle');
 for(const change of [value=>value.textControls=false,value=>value.controls.pop(),value=>info(value).arcLabel='',value=>info(value).text='',value=>info(value).svgCount=2,value=>info(value).segment=false,value=>info(value).radius='50%',value=>info(value).clipPath='none',value=>info(value).visible=false,value=>info(value).hit.ready=false,value=>Object.assign(info(value).hit,{x:600,y:400}),value=>info(value).bounds.x=-1,value=>value.logo.bounds.x+=8,value=>value.meter.dasharray='46 100',value=>value.surfaces.ring='rgb(230, 232, 236)']){const changed=structuredClone(row);change(changed);assert.throws(()=>f.api.assertPresentation(changed,'ready','dark'));}
 f.cover(true);const covered=await f.observe();assert.throws(()=>f.api.assertPresentation(covered,'ready','dark'));f.cover(false);
 await f.click('#update-details-toggle');const details=await f.observe();f.api.assertDescription(details);
 for(const change of [value=>value.platform='linux',value=>value.version='6.0.63',value=>value.description.paragraphs=2,value=>value.description.content.x+=8,value=>value.description.body.y+=8,value=>value.description.expanded='false',value=>value.logo.visible=true,value=>info(value).arcLabel='Информация',value=>info(value).hit.ready=false]){const changed=structuredClone(details);change(changed);assert.throws(()=>f.api.assertDescription(changed));}
});

test('installed update fixture includes actual information and Back events and restores updater state without transport',async()=>{
 const f=currentUpdate64Fixture(),original={phase:'idle',percent:0,currentVersion:'6.0.64',availableVersion:'',owned:'preserved'},saved=structuredClone(original),candidate={},file={},page={visible:true},record={id:'owned-page',page};
 const updates={state:original,candidate,file,task:null,set(value){Object.assign(this.state,value);f.context.renderUpdate(this.state);},run(){assert.fail('No updater transport from visual fixture');}};
 const facts={},report=await f.verify({app:{getVersion:()=> '6.0.64'},updates,browser:{get:id=>{assert.equal(id,record.id);return page;}},fixture:f.fixture,click:f.click,capture:async(name,witnesses)=>f.captures.push({name,witnesses}),theme:async color=>{f.model.theme=color;},facts,records:[record]});
 assert.equal(report.ok,true);assert.equal(report.restored,true);assert.equal(report.transportExercised,false);assert.equal(report.installationExercised,false);assert.equal(updates.state,original);assert.deepEqual(updates.state,saved);assert.equal(updates.candidate,candidate);assert.equal(updates.file,file);assert.equal(updates.task,null);
 assert.deepEqual(report.samples.map(sample=>sample.states.length),[6,6]);assert.deepEqual(report.samples.map(sample=>sample.dismissAction),['close','minimize']);assert.equal(f.clicks.filter(value=>value.selector==='#update-details-toggle').length,4);
 for(const sample of report.samples){assert.equal(sample.detailsInput.selector,'#update-details-toggle');assert.equal(sample.backInput.selector,'#update-details-toggle');f.api.assertDescription(sample.description);assert.deepEqual(sample.before.identities,sample.after.identities);assert.equal(sample.after.settingsOpen,false);}
 assert.deepEqual(f.captures.map(value=>value.name),['mouse-637-update-burrow-light.png','mouse-637-update-description-light.png','mouse-637-update-burrow-dark.png','mouse-637-update-description-dark.png']);assert.equal(f.dialog.open,false);assert.equal(f.settings.open,false);
});

async function currentFooter64Fixture(){
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),document=require('./testfixtures/mouse-account-dom.cjs')();
 const source=name=>fs.readFileSync(path.join(__dirname,name),'utf8'),html=source('mouse/index.html'),start=html.indexOf('<footer id="statusbar"'),end=html.indexOf('</footer>',start);assert.ok(start>=0&&end>start);
 // Use the shipped footer markup and controller construction. Only DOM host
 // primitives and geometry are modeled; installed geometry/pixels stay gated.
 document.body.innerHTML='<main id="workspace"></main><div id="settings-document-actions"></div><div class="pane"><div class="pane-address"><input></div></div>'+html.slice(start,end+9);
 const proto=Object.getPrototypeOf(document.body),oldQuery=proto.querySelectorAll;let covered=false;
 proto.querySelectorAll=function(selector){if(selector===':scope > button')return this.children.filter(node=>node.tagName==='BUTTON');if(selector===':scope>svg')return this.children.filter(node=>node.tagName==='SVG');if(selector===':scope>.library-glyph>svg')return this.children.find(node=>node.className==='library-glyph')?.children.filter(node=>node.tagName==='SVG')||[];return oldQuery.call(this,selector);};
 proto.insertBefore=function(node,before){if(node.parentElement)node.parentElement.children=node.parentElement.children.filter(child=>child!==node);node.parentElement=this;const at=before?this.children.indexOf(before):this.children.length;assert.ok(at>=0);this.children.splice(at,0,node);return node;};
 proto.after=function(node){const parent=this.parentElement;parent.insertBefore(node,parent.children[parent.children.indexOf(this)+1]||null);};proto.prepend=function(node){this.insertBefore(node,this.children[0]||null);};
 proto.contains=function(node){for(let item=node;item;item=item.parentElement)if(item===this)return true;return false;};proto.matches=function(selector){return selector[0]==='.'?this.className.split(/\s+/).includes(selector.slice(1)):false;};
 Object.defineProperty(proto,'ownerDocument',{get:()=>document});Object.defineProperty(proto,'firstElementChild',{get(){return this.children.find(node=>node.nodeType===1)||null;}});
 Object.defineProperty(proto,'classList',{get(){const node=this;return{contains:name=>node.className.split(/\s+/).includes(name),add:name=>{node.className=[...new Set([...node.className.split(/\s+/).filter(Boolean),name])].join(' ');},remove:name=>{node.className=node.className.split(/\s+/).filter(value=>value!==name).join(' ');}};}});
 const rect=(x,y,width,height)=>({x,y,left:x,top:y,right:x+width,bottom:y+height,width,height});
 proto.getBoundingClientRect=function(){if(this.id==='footer-library')return rect(200,860,224,28);if(this.id==='footer-left')return rect(0,860,80,28);if(this.id==='ai-toggle')return rect(442,860,28,28);if(this.id==='settings-button')return rect(752,860,28,28);if(this.parentElement?.id==='footer-library')return rect(200+28*this.parentElement.children.filter(node=>node.nodeType===1).indexOf(this),860,28,28);return rect(0,0,800,900);};proto.getClientRects=function(){return[this.getBoundingClientRect()];};
 document.defaultView={innerWidth:800,innerHeight:900,getComputedStyle:node=>({display:node.hidden?'none':'block',visibility:'visible',pointerEvents:'auto',opacity:'1',overflowX:'visible',overflowY:'visible'})};
 document.elementFromPoint=(x,y)=>covered?document.body:document.querySelectorAll('#footer-library button').find(button=>{const r=button.getBoundingClientRect();return x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom;})||document.body;
 document.getElementById=id=>document.querySelector('#'+id);document.createTextNode=data=>({nodeType:3,data,children:[],parentElement:null});document.addEventListener=()=>{};document.scripts=[];document.documentElement.dataset.private='false';document.documentElement.lang='ru';
 const footer=document.getElementById('statusbar');footer.scrollWidth=footer.clientWidth=800;
 const N={platform:'win32',version:'6.0.64',notebook:async()=>({notes:[],ui:{}}),zoom:async()=>({factor:1}),onZoom(){},onNotebook(){},documents:async()=>({documents:[]}),browser(){},start(){}};
 const context=vm.createContext({document,window:{addEventListener(){}},MouseNative:N,MouseTest:{},MouseChromeIcons:require('./mouse/chrome-icons.js'),MutationObserver:class{observe(){}takeRecords(){return[];}},queueMicrotask,setTimeout,clearTimeout,innerWidth:800,innerHeight:900});
 require('./mouse/mouse-613-ui.js').moveLibraryControls(document);
 for(const file of ['mouse/notebook-core.js','mouse/notebook.js','mouse/desktops.js','mouse/documents.js'])vm.runInContext(source(file),context);
 const notebook=context.createMouseNotebook({N});context.createMouseDocumentsUI({N,active:()=>'',activate:()=>{},status(){}});context.createMouseZoomUI({N,layout(){},status:message=>{throw Error(message);}});vm.runInContext(source('mouse/chrome-icons-ui.js'),context);await Promise.resolve();await Promise.resolve();
 const current=require('./mouse-664-windows-retained-footer.cjs'),hit=require('./mouse-smoke-hit-target.cjs').nativeHitTarget,removal=require('./mouse-664-windows-retained-636-search-removal-smoke.cjs'),scope={platform:'win32',version:'6.0.64'};
 const js=async script=>JSON.parse(JSON.stringify(vm.runInContext(script,context))),read=()=>js('('+current.readFooter.toString()+')('+hit.toString()+')');
 async function check615(input=source('mouse-664-windows-retained-615-smoke.cjs')){const begin=input.indexOf('    const g=await js('),end=input.indexOf('    const controls=',begin);assert.ok(begin>=0&&end>begin);const run=new Function('js','currentFooter','nativeHitTarget','footerScope','hasNotebook','tileSearchRemoved','hasFlash','assert','return(async()=>{'+input.slice(begin,end)+'return g;})()');return run(js,current,hit,scope,current.isCurrent(scope.platform,scope.version),true,true,assert);}
 const read636=()=>js('('+removal.uiReadback.toString()+')('+current.readFooter.toString()+','+hit.toString()+')');
 return{document,N,context,notebook,current,hit,removal,scope,source,js,read,check615,read636,cover:value=>{covered=value;}};
}

test('current Windows64 footer contracts read the actual post-arrangement Notebook and zoom construction',async()=>{
 const f=await currentFooter64Fixture(),buttons=f.document.querySelectorAll('#footer-library button');assert.equal(buttons.length,8);assert.deepEqual(buttons.map(button=>button.id||button.dataset.action),['emoji-button','global-zoom-button','notebook-button','history-button','bookmarks','downloads-button','flash-button','screenshot-button']);
 const value=await f.read();f.current.assertFooter(value,f.scope);assert.deepEqual((await f.check615()).actions,value.actions);f.removal.assertUI(await f.read636(),f.scope);
 assert.equal(value.label,'Эмодзи, масштаб, история, закладки, загрузки, Флэш и скриншот','Keep the actual production group name');
 const notebook=f.document.getElementById('notebook-button');assert.equal(notebook.querySelectorAll(':scope>svg').length,1);assert.equal(f.document.getElementById('global-zoom-button').querySelectorAll(':scope>svg').length,1);assert.equal(f.document.getElementById('global-zoom-button').querySelectorAll('svg').length,2,'T+ plus is nested, outside the original direct-child SVG geometry gate');
 notebook.title='Блокнот · 12';notebook.setAttribute('aria-label',notebook.title);f.current.assertFooter(await f.read(),f.scope);
 const panel=f.document.getElementById('mouse-notebook');panel.hidden=false;f.notebook.sync();const opened=await f.read();assert.equal(opened.notebook.expanded,'true');f.current.assertFooter(opened,f.scope);await f.check615();f.removal.assertUI(await f.read636(),f.scope);assert.throws(()=>f.current.assertFooter({...opened,notebook:{...opened.notebook,expanded:'false'}},f.scope));
});

test('current Windows64 footer refuses missing, reordered, duplicate, hidden, covered or unbound Notebook controls',async()=>{
 const f=await currentFooter64Fixture(),button=f.document.getElementById('notebook-button'),footer=button.parentElement;
 const cases=[
  [()=>{button.hidden=true;},()=>{button.hidden=false;}],
  [()=>{button.disabled=true;},()=>{button.disabled=false;}],
  [()=>f.cover(true),()=>f.cover(false)],
  [()=>{button.onclickSaved=button.onclick;button.onclick=null;},()=>{button.onclick=button.onclickSaved;}],
  [()=>{f.N.savedNotebook=f.N.notebook;delete f.N.notebook;},()=>{f.N.notebook=f.N.savedNotebook;}],
  [()=>footer.append(button),()=>footer.insertBefore(button,f.document.getElementById('history-button'))],
  [()=>{footer.children=footer.children.filter(node=>node!==button);button.parentElement=null;},()=>footer.insertBefore(button,f.document.getElementById('history-button'))],
  [()=>{const duplicate=f.document.createElement('button');duplicate.id='notebook-button';f.document.body.append(duplicate);},()=>{const duplicate=f.document.querySelectorAll('#notebook-button')[1];duplicate.parentElement.children=duplicate.parentElement.children.filter(node=>node!==duplicate);duplicate.parentElement=null;}]
 ];
 for(const [mutate,restore]of cases){mutate();const value=await f.read(),ui=await f.read636();assert.throws(()=>f.current.assertFooter(value,f.scope));await assert.rejects(f.check615());assert.throws(()=>f.removal.assertUI(ui,f.scope));restore();f.current.assertFooter(await f.read(),f.scope);}
});

test('the new footer contract is restricted to Windows64 and leaves historical636 inventories strict',async()=>{
 const f=await currentFooter64Fixture(),value=await f.read();for(const [platform,version]of [['darwin','6.0.64'],['win32','6.0.56'],['win32','6.0.46'],['linux','6.0.64'],['win32','6.0.640']]){assert.equal(f.current.isCurrent(platform,version),false);assert.throws(()=>f.current.assertFooter(value,{platform,version}));}
 const previous={ready:true,searchButton:false,workspace:false,script:false,style:false,api:false,onSearch:false,globalController:false,testController:false,bodyOpen:false,footer:[...f.removal.FOOTER],footerLabel:value.label,addressInputs:1};
 f.removal.assertUI(previous);f.removal.assertUI(previous,{platform:'darwin',version:'6.0.64'});f.removal.assertUI(previous,{platform:'win32',version:'6.0.56'});assert.throws(()=>f.removal.assertUI(previous,f.scope));assert.throws(()=>f.removal.assertUI({...previous,footer:value.actions}));
});
const target=()=>{const values=new Map();return{dataset:{theme:'dark'},style:{getPropertyValue:key=>values.get(key)||'',setProperty:(key,value)=>values.set(key,value),removeProperty:key=>values.delete(key)}};};
const memory=()=>{const values=new Map();return{getItem:key=>values.get(key)||null,setItem:(key,value)=>values.set(key,value)};};
test('Glass persists independently from colors, survives reload and remains private in incognito',()=>{
 const storage=memory(),node=target();let value=A.update(A.DEFAULTS,A.changeSurface(A.DEFAULTS,'dark','top',{color:'#C50A83',opacity:100}),{storage,target:node}).settings;
 const surfaces=structuredClone(value.surfaces);value=A.update(value,{glass:{top:true,bottom:true}},{storage,target:node}).settings;
 assert.equal(A.themeChoice('dark',value),'glass');assert.deepEqual(value.surfaces,surfaces);assert.deepEqual(A.read(storage),value);assert.match(A.glassCSS(value,'dark','top'),/0\.72\)/);
 const saved=storage.getItem(A.KEY);const privateValue=A.update(value,{glass:{top:false,bottom:true}},{storage,target:node,privateMode:true}).settings;
 assert.deepEqual(A.glassSettings(privateValue),{top:false,bottom:true});assert.equal(storage.getItem(A.KEY),saved);
 const normal=A.update(value,{glass:{top:false,bottom:false}},{storage,target:node}).settings;assert.equal(normal.glass,undefined);assert.deepEqual(normal.surfaces,surfaces);
});
test('invalid material values are refused before changing saved settings or native input',()=>{
 const storage=memory(),node=target();storage.setItem(A.KEY,'preserve');
 for(const glass of [true,[],{top:1,bottom:true},{top:true},{top:true,bottom:false,source:'remote'},{top:false,bottom:'false'}])assert.throws(()=>A.update(A.DEFAULTS,{glass},{storage,target:node}));
 assert.equal(storage.getItem(A.KEY),'preserve');
 assert.throws(()=>schema.appearance({...A.DEFAULTS,glass:{top:true,bottom:true}}));
 assert.deepEqual(schema.appearance({...A.DEFAULTS,glass:{top:true,bottom:false}},{local:true}).glass,{top:true,bottom:false});
});
test('native material stays local while the existing sync document remains compatible and incoming colors preserve it',()=>{
 const local={mouseAppearance:{...A.DEFAULTS,glass:{top:true,bottom:true}},quadroPreferences:{theme:'dark'}};
 const wire=sync.exportWorkspace(local);assert.equal(wire.appearance.glass,undefined);schema.validateSyncState(wire);
 wire.appearance.whiteTone=90;const imported=sync.importWorkspace(local,wire);
 assert.equal(imported.mouseAppearance.whiteTone,90);assert.deepEqual(imported.mouseAppearance.glass,{top:true,bottom:true});assert.deepEqual(imported.quadroPreferences.appearance,imported.mouseAppearance);
 assert.equal(sync.exportWorkspace(imported).appearance.glass,undefined);
});
function fixture(platform='darwin'){
 let changed;const calls=[],pending=[],node=target(),model={theme:'dark',locale:'en',appearance:{...A.DEFAULTS,glass:{top:true,bottom:true}}},failures=[];
 const ui=create({N:{platform,theme:(theme,flags)=>new Promise(resolve=>{calls.push({theme,flags});pending.push(resolve);}),onMaterial:fn=>changed=fn},model,document:{documentElement:node},onFailure:text=>failures.push(text)});
 const state=(flags={top:true,bottom:true},reduced=false)=>({theme:'dark',colorScheme:'dark',requested:flags,effective:reduced?{top:false,bottom:false}:flags,reducedTransparency:reduced,material:!reduced&&(flags.top||flags.bottom)?(platform==='win32'?'acrylic':'under-window'):null});
 return{ui,model,node,calls,pending,failures,state,emit:value=>changed(value)};
}
for(const platform of ['darwin','win32']) test('late native material replies cannot restore stale bars, while OS reduced transparency preserves the requested choice'+' · '+platform,async()=>{
 const f=fixture(platform),first=f.ui.sync();f.model.appearance.glass={top:false,bottom:true};const second=f.ui.sync();
 f.pending[1](f.state({top:false,bottom:true}));await second;f.pending[0](f.state());await first;
 assert.equal(f.node.dataset.glassTop,'false');assert.equal(f.node.dataset.glassBottom,'true');
 f.emit(f.state({top:false,bottom:true},true));assert.equal(f.node.dataset.nativeGlass,'false');assert.equal(f.node.dataset.reducedTransparency,'true');assert.deepEqual(f.model.appearance.glass,{top:false,bottom:true});
 f.emit(f.state({top:false,bottom:true}));assert.equal(f.node.dataset.nativeGlass,'true');assert.equal(f.node.dataset.glassBottom,'true');assert.equal(f.failures.length,0);
});
for(const platform of ['darwin','win32']) test('missing or inconsistent native material never paints simulated glass as a successful result'+' · '+platform,async()=>{
 const f=fixture(platform),run=f.ui.sync();f.pending[0](true);await run;assert.equal(f.node.dataset.nativeGlass,'false');assert.equal(f.failures.length,1);
 const before=structuredClone(f.model.materialState);assert.equal(f.ui.apply({...f.state(),material:null}),false);assert.deepEqual(f.model.materialState,before);
 assert.equal(f.ui.apply({...f.state(),reducedTransparency:true}),false);assert.equal(f.node.dataset.glassTop,'false');
});

test('Windows rejects a Mac material report and keeps its saved colors during opaque fallback',async()=>{
 const f=fixture('win32'),run=f.ui.sync();const value={...f.state(),effective:{top:false,bottom:false},material:null,highContrast:false};f.pending[0](value);await run;
 assert.equal(f.node.dataset.nativeGlass,'false');assert.equal(f.failures.length,0);assert.deepEqual(f.model.appearance.glass,{top:true,bottom:true});
 assert.equal(f.ui.apply({...f.state(),material:'under-window'}),false);assert.equal(f.ui.apply({...f.state(),highContrast:true}),false);assert.equal(f.node.dataset.nativeGlass,'false');
 f.emit(f.state());assert.equal(f.node.dataset.nativeGlass,'true');assert.equal(f.model.materialState.material,'acrylic');
});

function nativeThemeFixture({base='light',top=false,bottom=false,privateMode=false,platform='win32',version='6.0.64',clickMs=80,phaseRemaining=Infinity,change,receiptChange,readChange}={}){
 const fs=require('node:fs'),vm=require('node:vm'),browser=fs.readFileSync(require.resolve('./mouse/browser.js'),'utf8'),node=target(),storage=memory(),rows=[],clicks=[],waits=[];
 let now=1000,reads=0;node.dataset.theme=base;
 const model={theme:base,appearance:{...A.DEFAULTS,glass:{top,bottom}},privateMode,focusAI:false,ready:false};
 const document={documentElement:node,querySelectorAll:()=>[],querySelector:()=>({})};
 const noop=()=>{},ui={sync:noop,close:noop},context=vm.createContext({m:model,MouseTest:{model},document,N:{platform:'win32',appearance:async()=>{}},
  MouseAppearance:{...A,apply:value=>A.apply(value,node),update:(previous,changes,options)=>A.update(previous,changes,{...options,storage,target:node})},
  roomSurfaceUI:ui,settingsUI:ui,toneUI:ui,roomTabsUI:ui,chromeControls:null,glassUI:{sync:async()=>{}},requestLayout:noop,save:noop,setStatus:message=>{throw Error(message);}});
 const sourceFunction=(begin,end)=>{const start=browser.indexOf(begin),finish=browser.indexOf(end,start);assert.ok(start>=0&&finish>start);return browser.slice(start,finish);};
 // These are the actual shipped action, setTheme and appearance mutations,
 // not a second implementation of the three-state UI cycle.
 vm.runInContext(sourceFunction('function setAppearance(','\n function controlSettings(')+'\n'+sourceFunction('function setTheme(','\n function renderUpdate(')+'\n'+sourceFunction('async function action(','\n document.querySelectorAll(\'[data-action]\')'),context);
 const module={exports:{}};
 new Function('require','module','process','Date',fs.readFileSync(require.resolve('./mouse-664-windows-native-theme.cjs'),'utf8'))(require,module,{platform,pid:2468},{now:()=>now});
 const read=async script=>{reads++;const value=structuredClone(vm.runInContext(script,context));return readChange?readChange(value,reads):value;};
 const click=async selector=>{
  assert.equal(selector,'#theme-button');clicks.push({selector,planned:structuredClone(rows.at(-1)?.plan),at:now});now+=clickMs;
  if(change)await change(context,clicks.length);else await vm.runInContext('action("theme")',context);
  const result={selector,pid:2468,source:'User32',at:now,point:{x:40,y:50},events:[{type:'click',trusted:true,matches:true}]};receiptChange?.(result);return result;
 };
 const until=async(check,label,ms)=>{waits.push({label,ms});if(await check())return;now+=ms;assert.equal(await check(),true,'Native theme acknowledgement did not arrive');};
 const options={app:{getVersion:()=>version},read,click,until,record:row=>rows.push(row),phase:'write',label:'native-theme-regression',remainingMs:()=>phaseRemaining};
 return{rows,clicks,waits,context,node,model,read,nativeOptions:options,action:()=>vm.runInContext('action("theme")',context),select:(theme,extra={})=>module.exports.select(theme,{...options,...extra}),time:()=>now,advance:ms=>{now+=ms;},readCount:()=>reads};
}
test('Windows64 native theme selection follows the actual shipped cycle from every base/material state',async()=>{
 for(const base of ['light','dark'])for(const top of [false,true])for(const bottom of [false,true])for(const requested of ['light','dark']){
  const f=nativeThemeFixture({base,top,bottom}),value=await f.select(requested);
  assert.equal(value.ok,true);assert.deepEqual(value.after,{theme:requested,domTheme:requested,choice:requested,glass:{top:false,bottom:false}});
  assert.equal(value.transitions.length,value.plan.length);assert.equal(f.clicks.length,value.plan.length);assert.ok(f.clicks.length<=3);
  for(const click of f.clicks)assert.deepEqual(click.planned,value.plan,'The complete plan exists before the first posted input');
  if(base===requested&&top!==bottom)assert.equal(f.clicks.length,3,'Partial glass needs the complete fixed cycle');
  if(base===requested&&!top&&!bottom)assert.equal(f.clicks.length,0,'An already exact opaque choice needs no input');
  assert.equal(f.model.theme,requested);assert.equal(f.node.dataset.theme,requested);
 }
});
test('the old one-click light-to-dark assumption reaches real glass and leaves the base theme light',async()=>{
 const f=nativeThemeFixture();await f.action();
 assert.equal(f.model.theme,'light');assert.deepEqual(A.glassSettings(f.model.appearance),{top:true,bottom:true});assert.equal(A.themeChoice(f.model.theme,f.model.appearance),'glass');
 assert.notEqual(f.model.theme,'dark');
 const fixed=nativeThemeFixture(),result=await fixed.select('dark');assert.deepEqual(result.plan.map(state=>state.choice),['glass','dark']);
});
test('an undelivered or unexpected native transition fails once without extra clicks or a new plan',async()=>{
 const missing=nativeThemeFixture({change:async()=>{}});await assert.rejects(missing.select('dark'),/deadline|acknowledgement/);assert.equal(missing.clicks.length,1);assert.equal(missing.rows[0].ok,false);
 const wrong=nativeThemeFixture({change:async context=>{await require('node:vm').runInContext('action("theme");action("theme")',context);}});
 await assert.rejects(wrong.select('dark'),/outside its planned native transition/);assert.equal(wrong.clicks.length,1);assert.equal(wrong.rows[0].transitions.length,1);
});
test('wrong PID, untrusted delivery and a different control are refused before the next planned input',async()=>{
 for(const alter of [row=>{row.pid++;},row=>{row.events[0].trusted=false;},row=>{row.events[0].matches=false;},row=>{row.source='DOM';},row=>{row.selector='#other';}]){
  const f=nativeThemeFixture({receiptChange:alter});await assert.rejects(f.select('dark'),/actual owned native button click/);assert.equal(f.clicks.length,1);assert.equal(f.rows[0].ok,false);
 }
});
test('native theme selection includes input and read time in the original aggregate and phase deadlines',async()=>{
 const f=nativeThemeFixture({clickMs:6000});await assert.rejects(f.select('dark'),/original aggregate deadline/);assert.equal(f.clicks.length,2);assert.equal(f.waits[0].ms,4000);assert.equal(f.rows[0].budgetMs,10000);
 const phase=nativeThemeFixture({clickMs:80,phaseRemaining:120});await assert.rejects(phase.select('dark'),/original aggregate deadline/);assert.equal(phase.clicks.length,2);assert.equal(phase.waits[0].ms,40);
 const slowRead=nativeThemeFixture({readChange:value=>{slowRead.advance(10000);return value;}});await assert.rejects(slowRead.select('dark'),/original aggregate deadline/);assert.equal(slowRead.clicks.length,0);
 const workspace=nativeThemeFixture();const row=await workspace.select('dark',{budgetMs:12000});assert.equal(row.budgetMs,12000);assert.ok(workspace.waits.every(wait=>wait.ms<=12000));
});
test('inconsistent model/document/material observations never become a successful theme receipt',async()=>{
 for(const change of [value=>({...value,domTheme:'dark'}),value=>({...value,choice:'glass'}),value=>({...value,glass:{top:'false',bottom:false}})]){
  const f=nativeThemeFixture({readChange:change});await assert.rejects(f.select('dark'));assert.equal(f.clicks.length,0);assert.equal(f.rows[0].ok,false);
 }
});
test('the helper keeps current private routing and never changes the preserved normal model',async()=>{
 const f=nativeThemeFixture(),normal=f.model;await f.select('dark');const saved=structuredClone(normal);
 const privateModel={...structuredClone(normal),privateMode:true,theme:'light',appearance:{...A.DEFAULTS,glass:{top:true,bottom:false}}};
 f.context.m=privateModel;f.context.MouseTest.model=privateModel;f.node.dataset.theme='light';const value=await f.select('light',{phase:'read',label:'private-current-document'});
 assert.equal(value.phase,'read');assert.equal(value.plan.length,3);assert.deepEqual(normal,saved);assert.equal(privateModel.theme,'light');assert.deepEqual(A.glassSettings(privateModel.appearance),{top:false,bottom:false});
});
test('the native helper is limited to the current Windows package before any read or input',async()=>{
 for(const options of [{platform:'darwin'},{platform:'linux'},{version:'6.0.56'}]){const f=nativeThemeFixture(options);await assert.rejects(f.select('dark'));assert.equal(f.readCount(),0);assert.equal(f.clicks.length,0);}
 const f=nativeThemeFixture();await assert.rejects(f.select('dark',{budgetMs:20000}));assert.equal(f.readCount(),0);
});

function captureThemeRouteFixture(options={}){
 const fs=require('node:fs'),vm=require('node:vm'),f=nativeThemeFixture(options),saved=[],observed=[],legacyClicks=[],stop=Error('Reached unchanged native capture geometry');
 const parent=fs.readFileSync(require.resolve('./mouse-664-windows-retained-636-retained-smoke.cjs'),'utf8'),shared=fs.readFileSync(require.resolve('./mouse-634-capture-corners.cjs'),'utf8'),module={exports:{}};
 const html=fs.readFileSync(require.resolve('./mouse/index.html'),'utf8'),footer=html.match(/<footer\b[^>]*\bid="statusbar"[^>]*>([\s\S]*?)<\/footer>/);
 assert.ok(footer);assert.match(footer[1],/<button\b(?=[^>]*\bid="theme-button")(?=[^>]*\bdata-action="theme")[^>]*>/,'The footer selector remains an existing alias of the current native theme button');
 new Function('require','module',shared)(id=>id==='electron'?{nativeImage:{}}:id==='node:fs/promises'?{writeFile:async(name,bytes)=>saved.push({name,value:JSON.parse(bytes)})}:require(id),module);
 vm.runInContext('MouseTest.capture={isOpen:()=>false};MouseTest.setTheme=setTheme',f.context);
 const fixture={records:[{id:'owned'}],until:async(check,label,ms=10000)=>{try{return await f.nativeOptions.until(check,label,ms);}catch(error){error.message=label+': '+error.message;throw error;}},frame:async()=>{},js:async script=>{
  if(script.startsWith('(function captureReadback(')){observed.push({theme:f.model.theme,glass:A.glassSettings(f.model.appearance)});throw stop;}
  return f.read(script);
 }};
 const click=async selector=>{
  if(selector==='#statusbar [data-action="theme"]'){
   legacyClicks.push(selector);await f.action();return{selector,source:options.platform==='darwin'?'CGEvent':options.platform==='linux'?'XTest':'User32',events:[{type:'click',trusted:true,matches:true}]};
  }
  return f.nativeOptions.click(selector);
 };
 const facts={themeSequences:f.rows},app={getVersion:()=>options.version||'6.0.64'},platform=options.platform||'win32';
 const declaration=parent.match(/^ const selectCaptureTheme=.*;$/m)?.[0],invocation=parent.match(/^   facts\.captureCorners=await stage\('capture-rounded-corners'.*;$/m)?.[0];
 assert.ok(declaration&&invocation,'The actual retained owner must opt in its current native theme callback');
 const select=new Function('process','app','fixture','click','facts','started','budgetMs','Date','require',declaration+'\nreturn selectCaptureTheme;')({platform},app,fixture,click,facts,1000,240000,{now:f.time},id=>{assert.equal(id,'./mouse-664-windows-native-theme.cjs');return{select:(value,extra)=>f.select(value,extra)};});
 const AsyncFunction=Object.getPrototypeOf(async function(){}).constructor;
 const invoke=new AsyncFunction('facts','stage','require','win','browser','globalCapture','overlayGate','fixture','click','screenCapture','targets','selectCaptureTheme',invocation);
 const run=(selected=select)=>invoke(facts,async(_name,work)=>work(),id=>{assert.equal(id,'./mouse-634-capture-corners.cjs');return module.exports;},{},{},{},{blocked:false},fixture,click,()=>{throw Error('Capture started before geometry validation');},[{id:'owned'}],selected);
 // Exercise both real scene-selection prefixes without inventing a successful
 // screenshot or bypassing a production selector. The full-entry tests above
 // stop at the unchanged geometry boundary; pixels remain an installed gate.
 const begin=shared.indexOf("   const scene={theme,stage:'before'};"),end=shared.indexOf('   assert.equal(overlayGate.blocked,false)',begin);assert.ok(begin>=0&&end>begin);
 const selectScene=new AsyncFunction('theme','facts','fixture','click','selectTheme',shared.slice(begin,end)+'\nreturn scene;');
 return{f,select,run,scene:(theme,selected=select)=>selectScene(theme,{scenes:[]},fixture,click,selected),saved,observed,legacyClicks,stop,facts};
}
test('the actual current636 owner selects its opaque capture theme before any native geometry or pixels',async()=>{
 for(const [options,clicks]of [[{base:'dark'},1],[{base:'light',top:true},3],[{base:'light'},0]]){
  const r=captureThemeRouteFixture(options);await assert.rejects(r.run(),error=>error===r.stop);
  assert.equal(r.f.clicks.length,clicks);assert.deepEqual(r.legacyClicks,[]);assert.deepEqual(r.observed,[{theme:'light',glass:{top:false,bottom:false}}]);
  const selection=r.f.rows[0],scene=r.saved[0].value.scenes[0];assert.equal(selection.label,'636-capture-corners');assert.equal(selection.phase,'write');assert.equal(selection.budgetMs,10000);assert.equal(selection.pid,2468);
  assert.deepEqual(scene.themeSelection,selection);assert.equal(scene.themeInput,undefined);assert.equal(selection.ok,true);
 }
});
test('shared capture waits for the opted-in native selection and never validates pixels after a refused receipt',async()=>{
 const r=captureThemeRouteFixture({base:'dark'});let release;const gate=new Promise(resolve=>{release=resolve;});
 const pending=r.run(async theme=>{await gate;return r.select(theme);}).then(()=>null,error=>error);
 await new Promise(setImmediate);assert.deepEqual(r.observed,[]);assert.equal(r.f.clicks.length,0);release();assert.equal(await pending,r.stop);assert.equal(r.observed.length,1);
 const denied=captureThemeRouteFixture({base:'dark',receiptChange:row=>{row.pid++;}});await assert.rejects(denied.run(),/actual owned native button click/);
 assert.equal(denied.observed.length,0);assert.equal(denied.f.clicks.length,1);assert.equal(denied.f.rows[0].ok,false);assert.equal(denied.saved[0].value.scenes[0].themeSelection,undefined);
});
test('the existing footer alias enters real glass from light, while both current capture scenes reach their requested opaque themes',async()=>{
 const old=captureThemeRouteFixture({base:'light'});await assert.rejects(old.scene('dark',null),/634 capture theme dark/);
 assert.deepEqual(old.legacyClicks,['#statusbar [data-action="theme"]']);assert.equal(old.f.model.theme,'light');assert.deepEqual(A.glassSettings(old.f.model.appearance),{top:true,bottom:true});assert.equal(old.f.waits.at(-1).ms,10000);
 const fixed=captureThemeRouteFixture({base:'light'}),light=await fixed.scene('light'),dark=await fixed.scene('dark');
 assert.equal(light.themeSelection.plan.length,0);assert.deepEqual(dark.themeSelection.plan.map(state=>state.choice),['glass','dark']);assert.equal(fixed.f.clicks.length,2);assert.deepEqual(fixed.legacyClicks,[]);
 assert.equal(dark.themeSelection,fixed.f.rows[1]);assert.equal(fixed.f.model.theme,'dark');assert.equal(fixed.f.node.dataset.theme,'dark');assert.deepEqual(A.glassSettings(fixed.f.model.appearance),{top:false,bottom:false});
});
test('the capture opt-in keeps other platforms and retained versions on their unchanged legacy route',async()=>{
 for(const options of [{platform:'darwin'},{platform:'linux'},{platform:'win32',version:'6.0.56'}]){
  const r=captureThemeRouteFixture({...options,base:'dark'});assert.equal(r.select,null);await assert.rejects(r.run(),error=>error===r.stop);
  assert.deepEqual(r.legacyClicks,['#statusbar [data-action="theme"]']);assert.equal(r.f.rows.length,0);assert.equal(r.f.clicks.length,0);assert.equal(r.saved[0].value.scenes[0].themeSelection,undefined);
  assert.equal(r.saved[0].value.scenes[0].themeInput.selector,'#statusbar [data-action="theme"]');
 }
});

function chromeReference64Fixture({theme='light',headerHeight=40,footerHeight=28,scope={platform:'win32',version:'6.0.64'}}={}){
 const vm=require('node:vm'),reference=require('./mouse-634-chrome-reference.cjs'),width=400,height=800;
 const rect=(x,y,w,h)=>({x,y,left:x,top:y,width:w,height:h,right:x+w,bottom:y+h});
 const make=(id,tagName,bounds)=>({id,tagName,childNodes:[],getBoundingClientRect:()=>bounds,querySelectorAll:()=>[]});
 const header=make('toolbar','HEADER',rect(0,0,width,headerHeight)),footer=make('statusbar','FOOTER',rect(0,height-footerHeight,width,footerHeight)),flow=make('active-tab-flow','svg',rect(30,4,250,headerHeight-4)),tray={id:'desktop-tray',tagName:'DIALOG',open:false,hidden:true,dataset:{motion:'closed'},childNodes:[]};
 header.querySelectorAll=selector=>selector==='.mouse-tab-flow'?[flow]:[];
 const panel=theme==='light'?'255, 255, 255':'25, 33, 46',edge=theme==='light'?'216, 216, 216':'53, 67, 87',base=theme==='light'?'243, 245, 249':'16, 21, 30';
 const layer='rgb('+panel+') 1px, rgba('+panel+', 0) calc(100% - 1px)), linear-gradient(90deg, rgb('+edge+') 0%, rgb('+edge+') 100%)';
 const surface=angle=>({backgroundImage:'linear-gradient('+angle+layer,backgroundColor:'rgb('+base+')',backdropFilter:'none',opacity:'1',borderTopWidth:'0px',borderTopColor:'rgba(0, 0, 0, 0)',borderImageSource:'none',boxShadow:'none'});
 const styles=new Map([[header,surface('')],[footer,surface('0deg, ')],[flow,{display:'block',visibility:'visible',opacity:'1'}],[tray,{backgroundColor:'rgb(255, 255, 255)',backgroundImage:'none'}]]);
 const document={documentElement:{dataset:{theme}},querySelector:selector=>({'.toolbar':header,'#statusbar':footer,'#desktop-tray':tray})[selector],elementFromPoint:(_x,y)=>tray.open?tray:y<headerHeight?header:footer};
 const context={document,MouseTest:{model:{theme}},innerWidth:width,innerHeight:height,getComputedStyle:(node,pseudo)=>pseudo?{content:'none'}:styles.get(node)};
 const read=(offsets=[.5,1.5,2.5],requested=scope)=>JSON.parse(JSON.stringify(vm.runInNewContext('('+reference.chromeGradientReference.toString()+')(offsets,scope)',{...context,offsets,scope:requested})));
 // Paint an independent unit bitmap from the shipped Appearance paint model
 // at actual pixel centers. It is not an installed native screenshot verdict.
 const bitmap=Buffer.alloc(width*height*4,255);
 for(const [name,node]of [['top',header],['bottom',footer]]){
  const paint=A.defaultChromePaint(A.DEFAULTS,theme,name),bounds=node.getBoundingClientRect();
  assert.equal(paint.angle,name==='top'?180:0);assert.deepEqual(paint.base,base.split(', ').map(Number));assert.deepEqual(paint.edge.map(row=>row.rgba),[edge,edge].map(color=>[...color.split(', ').map(Number),1]));
  for(let local=0;local<bounds.height;local++){
   const depth=local+.5,progress=Math.max(0,Math.min(1,((name==='top'?depth:bounds.height-depth)-1)/(bounds.height-2))),rgb=paint.start.slice(0,3).map((n,c)=>Math.round(n+(paint.edge[0].rgba[c]-n)*progress));
   for(let x=0;x<width;x++)bitmap.set([rgb[2],rgb[1],rgb[0],255],((bounds.y+local)*width+x)*4);
  }
 }
 const png=Buffer.from('unit-only native-image stand-in; exact archived-byte binding'),image={getSize:()=>({width,height}),toBitmap:()=>bitmap,toPNG:()=>png};
 return{reference,read,scope,context,styles,header,footer,flow,tray,bitmap,image,png,viewport:{width,height}};
}
test('current Windows footer depths map to the opposite real 1px ramp without moving the footer probes',()=>{
 for(const theme of ['light','dark'])for(const [headerHeight,footerHeight]of [[40,28],[48,40]]){
  const f=chromeReference64Fixture({theme,headerHeight,footerHeight}),value=f.read();f.reference.assertChromeReference(value,[.5,1.5,2.5],f.scope);
  assert.equal(value.contract,'windows64-default-workspace-edges');assert.equal(value.theme,theme);assert.equal(value.domTheme,theme);
  assert.deepEqual(value.references.map(row=>row.offset),[.5,1.5,2.5]);assert.equal(value.references[0].point.y,headerHeight-1);
  assert.ok(value.references.every(row=>row.point.x===284&&row.point.y>headerHeight*.9),'Painted pointer-events:none tab-flow must be excluded even when hit testing returns HEADER');
  const sampled=f.reference.sampleChromeReference(f.image,f.viewport,value),bitmap=f.image.toBitmap();
  for(const row of sampled.references){const at=((800-footerHeight+Math.floor(row.offset))*400+8)*4,actual=[bitmap[at+2],bitmap[at+1],bitmap[at],bitmap[at+3]];assert.ok(actual.every((v,c)=>Math.abs(v-row.rgba[c])<=1));}
 }
});
test('the current chrome oracle rejects wrong direction, stops, neutral edge, base, blur and incomplete reference geometry',()=>{
 const f=chromeReference64Fixture(),original=f.read();
 for(const alter of [
  r=>{r.footer.backgroundImage=r.header.backgroundImage;},r=>{r.header.backgroundImage=r.footer.backgroundImage;},r=>{r.footer.backgroundImage=r.footer.backgroundImage.replace('1px','2px');},r=>{r.header.backgroundImage=r.header.backgroundImage.replaceAll('216, 216, 216','199, 207, 223');},
  r=>{r.footer.background='rgb(255, 255, 255)';},r=>{r.header.backdropFilter='blur(12px)';},r=>{r.footer.opacity='.99';},r=>{r.domTheme='dark';},r=>{r.scope.version='6.0.56';},
  r=>{r.references.pop();},r=>{r.references[1].point.y=r.header.bounds.height*r.references[1].fraction;},r=>{r.references[0].progress=.99;},r=>{r.references[0].point.x=100;},r=>{r.header.occluders[0].bounds.right++;}
 ]){const changed=structuredClone(original);alter(changed);assert.throws(()=>f.reference.assertChromeReference(changed,[.5,1.5,2.5],f.scope));}
 const explicit=structuredClone(original);explicit.header.backgroundImage=explicit.header.backgroundImage.replace('linear-gradient(','linear-gradient(180deg, ');f.reference.assertChromeReference(explicit,[.5,1.5,2.5],f.scope);
});
test('current references fail closed when every matching-ramp point is painted or the two gradient stops collapse',()=>{
 const f=chromeReference64Fixture();f.flow.getBoundingClientRect=()=>({x:0,y:0,width:400,height:40,right:400,bottom:40});assert.equal(f.read().references.length,0);assert.throws(()=>f.reference.assertChromeReference(f.read(),[.5,1.5,2.5],f.scope));
 for(const headerHeight of [1,2]){const small=chromeReference64Fixture({headerHeight});assert.throws(()=>small.read(),/two distinct 1px/);}
});
test('legacy platforms and retained versions preserve same-gradient relative-height references',()=>{
 for(const scope of [null,{platform:'darwin',version:'6.0.64'},{platform:'linux',version:'6.0.64'},{platform:'win32',version:'6.0.56'}]){
  const f=chromeReference64Fixture({scope});f.styles.set(f.footer,{...f.styles.get(f.header)});const value=f.read();f.reference.assertChromeReference(value,[.5,1.5,2.5],scope);
  assert.equal(value.contract,'toolbar-gradient');assert.equal(value.scope,undefined);assert.equal(value.header.occluders,undefined);assert.equal(value.references[0].progress,undefined);
  assert.deepEqual(value.references.map(row=>row.point.x),[100,100,100]);assert.deepEqual(value.references.map(row=>row.point.y),[40*(.5/28),40*(1.5/28),40*(2.5/28)]);
  assert.throws(()=>f.reference.assertChromeReference(value,[.5,1.5,2.5],{platform:'win32',version:'6.0.64'}));
 }
});
function retained628FooterFixture(options={}){
 const fs=require('node:fs'),vm=require('node:vm'),f=chromeReference64Fixture(options),source=fs.readFileSync(require.resolve('./mouse-628-ui-smoke.cjs'),'utf8'),saved=new Map(),borderlessFacts={};
 const declaration=source.match(/^ const chromeScope=.*;$/m)?.[0];assert.ok(declaration,'The installed628 caller must pass its actual process platform and app version');
 const scope=new Function('process','app',declaration+'\nreturn chromeScope;')({platform:f.scope?.platform||'darwin'},{getVersion:()=>f.scope?.version||'6.0.64'});
 const begin=source.indexOf(' async function footer(captured,baseline){'),end=source.indexOf(' async function captureTinyBurrow(',begin);assert.ok(begin>=0&&end>begin);
 const js=async script=>JSON.parse(JSON.stringify(vm.runInNewContext(script,f.context)));
 const api=new Function('chromeGradientReference','assertChromeReference','sampleChromeReference','reusePreModalChromeReference','chromeScope','assert','js','win','fs','createHash','borderlessFacts','painted',source.slice(begin,end)+'\nreturn {footer,footerBaseline};')(
  ...['chromeGradientReference','assertChromeReference','sampleChromeReference','reusePreModalChromeReference'].map(key=>f.reference[key]),scope,assert,js,{capturePage:async()=>f.image},{writeFile:async(name,bytes)=>saved.set(name,Buffer.from(bytes))},require('node:crypto').createHash,borderlessFacts,async()=>{});
 return{...f,api,saved,borderlessFacts};
}
test('the actual628 footer producer preserves exact archived references, original depths and tolerance of two per color channel',async()=>{
 const f=retained628FooterFixture(),result=await f.api.footerBaseline('light','motion');assert.equal(result.baseline.capture,'mouse-628-footer-reference-motion-light.png');assert.deepEqual(f.saved.get(result.baseline.capture),f.png);assert.equal(result.baseline.sha256,require('node:crypto').createHash('sha256').update(f.png).digest('hex'));
 assert.equal(f.borderlessFacts.footerReferences.length,1);assert.deepEqual(result.data.pixels[0].samples.map(row=>row.offset),[.5,1.5,2.5]);assert.equal(result.data.chromeReference.contract,'windows64-default-workspace-edges');
 const sample=result.data.pixels[0].samples[0],at=(sample.pixelY*400+sample.pixelX)*4;f.bitmap[at+2]=sample.rgba[0]+3;await assert.rejects(f.api.footer(f.image),/Footer edge matches the actual toolbar gradient/);
});
test('the actual628 modal footer reuses its decoded baseline while requiring identical current paint and scope',async()=>{
 const f=retained628FooterFixture(),{data,baseline}=await f.api.footerBaseline('light','motion');
 f.tray.open=true;f.tray.hidden=false;f.tray.dataset.motion='open';f.bitmap.fill(0,0,400*40*4);
 const opened=await f.api.footer(undefined,baseline);assert.deepEqual(opened,data,'The inert darkened toolbar cannot replace the original decoded reference');
 for(const alter of [v=>{v.context.MouseTest.model.theme='dark';},v=>{v.context.document.documentElement.dataset.theme='dark';},v=>{v.styles.get(v.header).backgroundImage='none';},v=>{v.flow.getBoundingClientRect=()=>({x:31,y:4,width:250,height:36,right:281,bottom:40});},v=>{v.tray.dataset.motion='opening';}]){
  const changed=retained628FooterFixture(),before=await changed.api.footerBaseline('light','motion');changed.tray.open=true;changed.tray.hidden=false;changed.tray.dataset.motion='open';alter(changed);await assert.rejects(changed.api.footer(undefined,before.baseline));
 }
});


async function currentFooterZoomGeometryFixture(){
 const f=await currentFooter64Fixture(),api=require('./mouse-664-windows-retained-615-smoke.cjs'),css=f.source('mouse/mac-workspace-polish.css');
 const rule=selector=>{const at=css.indexOf(selector+'{');assert.ok(at>=0,'The installed T+ CSS selector remains wired');const end=css.indexOf('}',at);return Object.fromEntries(css.slice(at+selector.length+1,end).split(';').filter(Boolean).map(value=>value.split(':').map(part=>part.trim())));};
 const prefix=':root:is([data-platform=darwin],[data-platform=win32]) #statusbar ',buttonRule=rule(prefix+'#footer-library>#global-zoom-button'),spanRule=rule(prefix+'#global-zoom-button>.mouse-text-plus'),svgRule=rule(prefix+'#global-zoom-button>.mouse-text-plus>svg');
 assert.ok(f.source('mouse/index.html').includes('href="mac-workspace-polish.css"'));
 assert.equal(buttonRule.display,'inline-flex');assert.equal(buttonRule['align-items'],'center');assert.equal(buttonRule['justify-content'],'center');assert.equal(buttonRule.gap,'0');assert.equal(buttonRule.width,'25px');assert.equal(buttonRule['min-width'],'25px');assert.equal(buttonRule.padding,'0');
 assert.equal(spanRule.display,'inline-flex');assert.equal(spanRule['align-items'],'center');assert.equal(spanRule.width,'8px');assert.equal(spanRule.height,'8px');assert.equal(spanRule['margin-left'],'-2px');assert.equal(spanRule['align-self'],'flex-start');assert.equal(spanRule['margin-top'],'3px');assert.equal(spanRule['pointer-events'],'none');
 assert.equal(svgRule.display,'block');assert.equal(svgRule.width,'8px');assert.equal(svgRule.height,'8px');assert.equal(svgRule.flex,'none');
 const button=f.document.getElementById('global-zoom-button'),main=button.querySelector(':scope>svg'),span=button.querySelector('.mouse-text-plus'),plus=span.querySelector('svg'),other=f.document.getElementById('history-button'),otherIcon=other.querySelector(':scope>svg');
 assert.equal(main.getAttribute('data-mingcute'),'text');assert.equal(plus.getAttribute('data-mingcute'),'add');assert.equal(typeof button.onclick,'function');
 const rect=(x,y,width,height)=>({x,y,left:x,top:y,width,height,right:x+width,bottom:y+height}),boxes=new Map(),set=(node,box)=>{boxes.set(node,box);node.getBoundingClientRect=()=>boxes.get(node);};
 // Model layout from the actual flex composition. This host does not claim
 // a Chromium/native measurement; the installed assertion records those.
 const b=rect(448.015625,875,Number.parseFloat(buttonRule.width),22),size=15,small=Number.parseFloat(svgRule.width),overlap=Number.parseFloat(spanRule['margin-left']),unionWidth=size+small+overlap;
 const m=rect(b.x+(b.width-unionWidth)/2,b.y+(b.height-size)/2,size,size),p=rect(m.right+overlap,b.y+Number.parseFloat(spanRule['margin-top']),small,small);
 set(button,b);set(main,m);set(span,p);set(plus,p);set(other,rect(600,875,22,22));set(otherIcon,rect(603.5,878.5,15,15));
 for(const [svg,box]of [[main,m],[plus,p]])for(const path of svg.querySelectorAll('path'))set(path,rect(box.x+1,box.y+1,box.width-2,box.height-2));
 const style=f.document.defaultView.getComputedStyle;f.document.defaultView.getComputedStyle=node=>({...style(node),fill:'rgb(42, 53, 70)',...(node===span?{pointerEvents:spanRule['pointer-events']}:{}),...(node.paintStyle||{})});
 const row=(node,svg)=>{const pick=r=>({x:r.x,y:r.y,width:r.width,height:r.height,right:r.right});return{id:node.id,action:node.getAttribute('data-action'),label:node.getAttribute('aria-label'),icon:pick(svg.getBoundingClientRect()),button:pick(node.getBoundingClientRect())};};
 const controls=()=>({icons:[row(button,main),row(other,otherIcon)]});
 async function installed(input=f.source('mouse-664-windows-retained-615-smoke.cjs'),scope=f.scope){
  const begin=input.indexOf('    try{',input.indexOf('    const controls=')),end=input.indexOf('\n    catch(error){',begin);assert.ok(begin>=0&&end>begin);
  const block=input.slice(begin,end);assert.ok(block.startsWith('    try{')&&block.endsWith('}'));
  const run=new Function('js','controls','hasNotebook','footerScope','theme','width','readZoomComposition','nativeHitTarget','assertFooterIcons','assert','return(async()=>{'+block.slice('    try{'.length,-1)+'return controls;})()');
  return run(f.js,controls(),f.current.isCurrent(scope.platform,scope.version),scope,'light',800,api.readZoomComposition,f.hit,api.assertFooterIcons,assert);
 }
 return{...f,api,button,main,span,plus,other,otherIcon,boxes,set,rect,controls,installed,read:()=>f.js('('+api.readZoomComposition.toString()+')('+f.hit.toString()+','+JSON.stringify(f.scope)+')')};
}

test('Windows64 installed footer centres the actual shipped T+ composition and retains the single-icon gate',async()=>{
 const f=await currentFooterZoomGeometryFixture(),value=await f.installed(),z=value.zoomComposition;
 assert.deepEqual(z.renderer,{platform:'win32',version:'6.0.64'});assert.equal(z.main.bounds.width,15);assert.equal(z.plus.bounds.width,8);assert.equal(z.plus.bounds.x-z.main.bounds.right,-2);assert.equal(z.union.width,21);assert.equal(z.hit.ready,true);
 assert.equal(z.main.bounds.x+z.main.bounds.width/2-z.button.x-z.button.width/2,-3,'The direct T is intentionally left of the complete T+ centre');
 assert.equal(z.union.x+z.union.width/2-z.button.x-z.button.width/2,0);assert.equal(z.main.paths[0].d, f.main.querySelector('path').getAttribute('d'));assert.equal(z.plus.paths[0].d,f.plus.querySelector('path').getAttribute('d'));
 const owner=f.api.footerOwnerScope({getVersion:()=> '6.0.64'},'win32');assert.deepEqual(owner,f.scope);assert.throws(()=>f.api.footerOwnerScope(null,'win32'));
 for(const scope of [{platform:'darwin',version:'6.0.64'},{platform:'win32',version:'6.0.56'}])await assert.rejects(f.installed(undefined,scope),/Footer icon is visually centred/,'Historical single-icon geometry remains strict');
 const controls=f.controls();for(const item of controls.icons){item.icon.x=item.button.x+(item.button.width-item.icon.width)/2;item.icon.right=item.icon.x+item.icon.width;}
 f.api.assertFooterIcons(controls,{platform:'darwin',version:'6.0.64'},'light',800);
 const original=f.boxes.get(f.otherIcon);f.set(f.otherIcon,f.rect(original.x+2,original.y,original.width,original.height));await assert.rejects(f.installed(),/Footer icon is visually centred/);
});

test('Windows64 T+ observer and installed geometry refuse missing, hidden, altered or unbound components',async()=>{
 const f=await currentFooterZoomGeometryFixture(),mainBox=f.boxes.get(f.main),plusBox=f.boxes.get(f.plus),spanBox=f.boxes.get(f.span),mainPath=f.main.querySelector('path'),plusPath=f.plus.querySelector('path');
 const cases=[
  [()=>f.set(f.main,f.rect(mainBox.x,mainBox.y,14,15)),()=>f.set(f.main,mainBox)],
  [()=>f.set(f.plus,f.rect(plusBox.x,plusBox.y,7,8)),()=>f.set(f.plus,plusBox)],
  [()=>{f.set(f.plus,f.rect(plusBox.x+2,plusBox.y,8,8));f.set(f.span,f.rect(spanBox.x+2,spanBox.y,8,8));},()=>{f.set(f.plus,plusBox);f.set(f.span,spanBox);}],
  [()=>{for(const node of [f.main,f.plus,f.span]){const b=f.boxes.get(node);f.set(node,f.rect(b.x+2,b.y,b.width,b.height));}},()=>{f.set(f.main,mainBox);f.set(f.plus,plusBox);f.set(f.span,spanBox);}],
  [()=>{f.span.hidden=true;},()=>{f.span.hidden=false;}],
  [()=>{f.plus.hidden=true;},()=>{f.plus.hidden=false;}],
  [()=>{plusPath.hidden=true;},()=>{plusPath.hidden=false;}],
  [()=>{mainPath.savedD=mainPath.getAttribute('d');mainPath.setAttribute('d','');},()=>mainPath.setAttribute('d',mainPath.savedD)],
  [()=>{plusPath.paintStyle={fill:'none'};},()=>{delete plusPath.paintStyle;}],
  [()=>{f.plus.setAttribute('data-mingcute','down');},()=>f.plus.setAttribute('data-mingcute','add')],
  [()=>{f.span.children=f.span.children.filter(node=>node!==f.plus);f.plus.parentElement=null;},()=>f.span.append(f.plus)],
  [()=>{f.button.children=f.button.children.filter(node=>node!==f.span);f.span.parentElement=null;},()=>f.button.append(f.span)],
  [()=>{f.button.savedClick=f.button.onclick;f.button.onclick=null;},()=>{f.button.onclick=f.button.savedClick;}],
  [()=>{f.button.disabled=true;},()=>{f.button.disabled=false;}],
  [()=>f.cover(true),()=>f.cover(false)],
  [()=>{f.N.platform='darwin';},()=>{f.N.platform='win32';}],
  [()=>{f.N.version='6.0.63';},()=>{f.N.version='6.0.64';}]
 ];
 for(const [mutate,restore]of cases){mutate();await assert.rejects(f.installed());restore();await f.installed();}
 const readBeforeDOM=f.api.readZoomComposition.toString();for(const owner of [{platform:'darwin',version:'6.0.64'},{platform:'win32',version:'6.0.56'}])await assert.rejects(f.js('('+readBeforeDOM+')('+f.hit.toString()+','+JSON.stringify(owner)+')'),/does not match its installed owner/);
});
