'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const {storeReadback,installControlReadback,popupReadback,navigateStoreDetail}=require('./mouse-638-webstore-smoke.cjs').fixtures;

function fixture(){
 const nodes=[];
 const element=(localName,parentElement=null,textContent='')=>{
  const node={nodeType:1,localName,parentElement,children:[],textContent,disabled:false,attributes:{},visibility:'visible',bounds:{x:20,y:30,width:120,height:32},
   getAttribute(name){return this.attributes[name]??null;},getBoundingClientRect(){return{...this.bounds};}};
  parentElement?.children.push(node);nodes.push(node);return node;
 };
 // In a real document the root's parentElement is null. Child indexes also
 // count non-button siblings, so the native input selector must retain them.
 const html=element('html');element('head',html);const body=element('body',html);element('header',body);
 const main=element('main',body);element('h1',main,'Dark Reader');const section=element('section',main);
 element('span',section,'Details');const unrelated=element('button',section,'Share');
 const install=element('button',section,' Add to Chrome ');
 const document={documentElement:html,title:'Dark Reader - Chrome Web Store',querySelectorAll(selector){assert.equal(selector,'button,[role="button"]');return nodes.filter(n=>n.localName==='button'||n.getAttribute('role')==='button');}};
 const context={document,location:{href:'https://chromewebstore.google.com/detail/dark-reader/eimadpbcbfnmbkopoojfekhnkhdbieeh?hl=en'},
  chrome:{webstorePrivate:{beginInstallWithManifest3(){}}},navigator:{userAgent:'MouseBrowser/6.0.38 Chrome/152.0.7936.0',userAgentData:{brands:[{brand:'Chromium',version:'152'},{brand:'Not_A Brand',version:'99'}],mobile:false,platform:'Linux'}},getComputedStyle:node=>({visibility:node.visibility})};
 // Execute the same closed-over-free serialization used in the installed
 // Web Store renderer, rather than a second implementation of the readback.
 const read=()=>JSON.parse(JSON.stringify(vm.runInNewContext('('+storeReadback.toString()+')()',context)));
 return{html,install,unrelated,read,navigator:context.navigator};
}

test('serialized live Store readback creates a rooted install selector without an impossible root child index',()=>{
 const f=fixture(),before=f.install.getBoundingClientRect(),value=f.read();
 assert.equal(f.html.parentElement,null);
 assert.equal(value.button.selector,'html > body:nth-child(2) > main:nth-child(2) > section:nth-child(2) > button:nth-child(3)');
 assert.doesNotMatch(value.button.selector,/:nth-child\(0\)/);
 assert.deepEqual(value.button.bounds,before);assert.equal(value.button.text,'Add to Chrome');assert.equal(value.button.disabled,false);
 assert.equal(value.api,'function');assert.equal(value.url,'https://chromewebstore.google.com/detail/dark-reader/eimadpbcbfnmbkopoojfekhnkhdbieeh?hl=en');
 assert.equal(f.install.textContent,' Add to Chrome ');assert.deepEqual(f.install.getBoundingClientRect(),before);
});

test('live Store readback retains disabled controls and supports the actual role button without substituting another control',()=>{
 const f=fixture();f.install.localName='div';f.install.attributes.role='button';f.install.textContent='Add to Mouse Browser';f.install.attributes['aria-disabled']='true';
 let value=f.read();assert.equal(value.button.text,'Add to Mouse Browser');assert.equal(value.button.disabled,true);assert.match(value.button.selector,/ > div:nth-child\(3\)$/);
 delete f.install.attributes['aria-disabled'];f.install.disabled=true;assert.equal(f.read().button.disabled,true);
 f.install.visibility='hidden';value=f.read();assert.equal(value.button,null);assert.deepEqual(value.buttons,['Share']);
});

test('serialized Store diagnostics preserve the real user agent and client hint brands without advertising Chrome',()=>{
 const f=fixture(),before=JSON.parse(JSON.stringify(f.navigator)),value=f.read();
 assert.equal(value.userAgent,before.userAgent);assert.deepEqual(value.userAgentData,before.userAgentData);
 assert.deepEqual(f.navigator,before);assert.equal(value.userAgentData.brands.some(value=>value.brand==='Google Chrome'),false);
 delete f.navigator.userAgentData;assert.equal(f.read().userAgentData,null);
});

function shellFixture(){
 const button={hidden:false,disabled:false,textContent:' Установить в Mouse ',style:{display:'inline-block',visibility:'visible'},bounds:{x:140,y:170,width:230,height:34},getBoundingClientRect(){return{...this.bounds};}},manager={open:true},model={active:'p1',slots:{p1:'owned-store-tab'}};
 const context={MouseTest:{model},getComputedStyle:node=>node.style,document:{querySelector(selector){if(selector==='#mouse-extensions-install-page')return button;if(selector==='#mouse-extensions-dialog')return manager;throw Error('Unexpected shell selector '+selector);}}};
 const read=()=>JSON.parse(JSON.stringify(vm.runInNewContext('('+installControlReadback.toString()+')()',context)));
 return{button,manager,model,context,read};
}

test('serialized Mouse install control observes the actual shell button and owning tab independently of Google eligibility',()=>{
 const f=shellFixture(),before=JSON.stringify({button:f.button,model:f.model}),value=f.read();
 assert.deepEqual(value,{selector:'#mouse-extensions-install-page',tabId:'owned-store-tab',managerOpen:true,text:'Установить в Mouse',disabled:false,visible:true,bounds:{x:140,y:170,width:230,height:34}});
 assert.equal(JSON.stringify({button:f.button,model:f.model}),before);
 f.model.active='p2';f.model.slots.p2='another-tab';assert.equal(f.read().tabId,'another-tab');
 f.button.textContent='Install in Mouse';assert.equal(f.read().text,'Install in Mouse');
});

test('serialized Mouse install readback retains unavailable and hidden states instead of manufacturing readiness',()=>{
 const f=shellFixture();f.button.disabled=true;assert.equal(f.read().disabled,true);
 for(const hide of [()=>{f.button.hidden=true;},()=>{f.button.style.display='none';},()=>{f.button.style.visibility='hidden';},()=>{f.button.bounds.width=0;}]){
  f.button.hidden=false;f.button.style.display='inline-block';f.button.style.visibility='visible';f.button.bounds.width=230;hide();assert.equal(f.read().visible,false);
 }
 f.manager.open=false;assert.equal(f.read().managerOpen,false);delete f.model.slots.p1;assert.equal(f.read().tabId,null);
 f.context.document.querySelector=()=>null;assert.equal(f.read(),null);
});

test('popup readback records loader diagnostics while real controls proceed to the independent OS pixel gate',()=>{
 let loader={className:'loader',hidden:false},style={display:'block',visibility:'visible',opacity:'1',backgroundColor:'rgb(20, 30, 36)'};
 const context={location:{href:'chrome-extension://owned/ui/popup/index.html'},chrome:{runtime:{id:'owned',getManifest:()=>({version:'4.9.135'})}},getComputedStyle:element=>{assert.equal(element,loader);return style;},document:{title:'Dark Reader settings',body:{innerText:'Loading, please wait\nDark Reader\n'+ 'actual control '.repeat(8)},fonts:{status:'loaded'},querySelector:selector=>{assert.equal(selector,'.loader');return loader;},querySelectorAll:selector=>{assert.equal(selector,'button');return Array.from({length:25});}}};
 const read=()=>JSON.parse(JSON.stringify(vm.runInNewContext('('+popupReadback.toString()+')()',context))),before=JSON.stringify({loader,style});
 let value=read();assert.equal(value.buttons,25);assert.equal(value.ready,true,'The native frame gate decides whether the visible controls have painted');assert.equal(JSON.stringify({loader,style}),before);assert.equal(value.loader.opacity,'1');assert.equal(value.loader.backgroundColor,'rgb(20, 30, 36)');
 loader.className='loader loader--complete';style.backgroundColor='rgba(20, 30, 36, 0)';value=read();assert.equal(value.ready,true,'A transparent service loader does not need an optional transitionend marker');assert.equal(value.loader.display,'block');assert.equal(value.loader.visibility,'visible');assert.equal(value.loader.backgroundColor,'rgba(20, 30, 36, 0)');
 style.display='none';value=read();assert.equal(value.ready,true);assert.equal(value.loader.display,'none');assert.equal(value.fontsStatus,'loaded');assert.equal(value.id,'owned');assert.equal(value.version,'4.9.135');
 style.display='block';style.visibility='hidden';assert.equal(read().ready,true);style.visibility='visible';loader.hidden=true;assert.equal(read().ready,true);loader=null;assert.equal(read().ready,true);
 context.document.querySelectorAll=()=>[];assert.equal(read().ready,false);context.document.querySelectorAll=()=>[{}];context.document.body.innerText='Loading';assert.equal(read().ready,false);
});

function navigationFixture(){
 const {EventEmitter}=require('node:events'),root='https://chromewebstore.google.com/',target=root+'detail/dark-reader/eimadpbcbfnmbkopoojfekhnkhdbieeh?hl=en';
 const wc=new EventEmitter(),frame={url:root,detached:false,parent:null},page={url:root,loading:true,view:{webContents:wc}},record={id:'owned-store',page};
 const f={root,target,wc,frame,page,record,clock:0,url:root,loading:true,destroyed:false,reads:0,shown:0,saves:0,commands:0,out:{},document:{url:target,readyState:'complete',timeOrigin:1796196777500},emitFailure:true};
 Object.assign(wc,{id:638,mainFrame:frame,getURL:()=>f.url,isDestroyed:()=>f.destroyed,isLoadingMainFrame:()=>f.loading});
 f.browser={tabs:new Map([[record.id,page]]),command:async(action,args)=>{
  f.commands++;assert.equal(action,'navigate');assert.deepEqual(args,{id:record.id,url:target});page.url=target;
  wc.emit('did-start-navigation',{},target,false,true);
  if(f.error&&f.emitFailure){const observed=f.observedError||f.error;wc.emit('did-fail-load',{},observed.errno,observed.code,observed.url,f.mainFailure!==false);}
  f.url=frame.url=target;f.loading=page.loading=false;f.afterNavigation?.();wc.emit('did-finish-load');
  if(f.error)throw f.error;return{};
 }};
 f.fixture={until:async(check,_label,ms)=>{f.readinessBudget=ms;for(let i=0;i<2;i++)if(await check())return;throw Error('current document did not become ready');},pageJS:async(input,source)=>{
  assert.equal(input,record);f.reads++;const value=vm.runInNewContext(source,{location:{href:f.document.url},document:{readyState:f.document.readyState},performance:{timeOrigin:f.document.timeOrigin}});f.afterRead?.();return value;
 }};
 f.run=()=>navigateStoreDetail({browser:f.browser,record,fixture:f.fixture,show:async input=>{assert.equal(input,record);f.shown++;f.afterShow?.();},out:f.out,save:async()=>{f.saves++;},now:()=>f.clock});
 f.errorFor=(errno=-3,code='',url=root)=>Object.assign(Error(`${code} (${errno}) loading '${url}'`),{errno,code,url});
 f.assertClean=()=>{for(const event of ['did-start-navigation','did-fail-load','did-finish-load'])assert.equal(wc.listenerCount(event),0);assert.equal(f.saves,1);assert.equal(f.commands,1);};
 return f;
}

test('Store navigation requires the current owned native frame and complete document before installation',async()=>{
 const f=navigationFixture();await f.run();f.assertClean();assert.equal(f.reads,1);assert.equal(f.shown,1);
 const value=f.out.navigation;assert.equal(value.requestedURL,f.target);assert.equal(value.priorRequestedURL,f.root);assert.equal(value.webContentsId,638);assert.equal(value.current.url,f.target);assert.equal(value.current.frameURL,f.target);assert.equal(value.document.url,f.target);assert.equal(value.document.readyState,'complete');assert.equal(value.rejection,undefined);assert.equal(typeof value.completedAt,'number');assert.equal(f.readinessBudget,45000);
});

test('the observed initial Store root cancellation may finish only at the real requested detail document',async()=>{
 for(const code of ['', 'ERR_ABORTED']){
  const f=navigationFixture();f.error=f.errorFor(-3,code);await f.run();f.assertClean();assert.equal(f.reads,1);assert.equal(f.out.navigation.observedInitialLoadAbort,true);assert.equal(f.out.navigation.rejection.code,code);assert.equal(f.out.navigation.rejection.url,f.root);assert.equal(f.out.navigation.document.url,f.target);assert.equal(typeof f.out.navigation.completedAt,'number');
 }
});

test('Store navigation never converts another error or an unobserved cancellation into readiness',async()=>{
 for(const configure of [
  f=>{f.error=f.errorFor(-105);},f=>{f.error=f.errorFor(-3,'ERR_FAILED');},f=>{f.error=f.errorFor(-3,undefined);delete f.error.code;},
  f=>{f.error=f.errorFor(-3,'',f.target);},f=>{f.error=f.errorFor(-3,'','https://example.com/');},
  f=>{f.error=f.errorFor();f.emitFailure=false;},f=>{f.error=f.errorFor();f.mainFailure=false;},
  f=>{f.error=f.errorFor();f.observedError=f.errorFor(-3,'ERR_ABORTED');},f=>{f.error=f.errorFor();f.observedError=f.errorFor(-3,'',f.target);},
  f=>{f.error=f.errorFor();f.afterNavigation=()=>f.browser.tabs.delete(f.record.id);}
 ]){
  const f=navigationFixture();configure(f);await assert.rejects(f.run(),error=>error===f.error);f.assertClean();assert.equal(f.reads,0);assert.equal(f.shown,0);assert.equal(f.out.navigation.completedAt,undefined);
 }
});

test('a root cancellation cannot bypass final URL, main frame, loading, document or ownership guards',async()=>{
 for(const configure of [
  f=>{f.afterNavigation=()=>{f.url=f.frame.url='http://chromewebstore.google.com/detail/'+ 'eimadpbcbfnmbkopoojfekhnkhdbieeh';};},
  f=>{f.afterNavigation=()=>{f.url=f.frame.url='https://chromewebstore.google.com.evil.test/detail/eimadpbcbfnmbkopoojfekhnkhdbieeh';};},
  f=>{f.afterNavigation=()=>{f.url=f.frame.url=f.root+'detail/'+'a'.repeat(32);};},
  f=>{f.afterNavigation=()=>{f.frame.url=f.root;};},f=>{f.afterNavigation=()=>{f.frame.parent={};};},f=>{f.afterNavigation=()=>{f.frame.detached=true;};},
  f=>{f.afterNavigation=()=>{f.page.loading=true;};},f=>{f.afterNavigation=()=>{f.loading=true;};},
  f=>{f.document.url=f.root;},f=>{f.document.readyState='loading';},f=>{f.document.timeOrigin=0;},
  f=>{f.afterRead=()=>f.browser.tabs.delete(f.record.id);},f=>{f.afterRead=()=>{f.wc.mainFrame={...f.frame};};},
  f=>{f.afterRead=()=>{f.url=f.root;};},f=>{f.afterRead=()=>{f.frame.detached=true;};},f=>{f.afterRead=()=>{f.page.loading=true;};},
  f=>{f.afterRead=()=>{f.destroyed=true;};},f=>{f.afterRead=()=>{f.page.view.webContents=new (require('node:events').EventEmitter)();};}
 ]){
  const f=navigationFixture();f.error=f.errorFor();configure(f);await assert.rejects(f.run());f.assertClean();assert.equal(f.out.navigation.completedAt,undefined);
 }
});

test('navigation, visibility and document read share one unchanged 45 second Store deadline',async()=>{
 for(const phase of ['navigate','show','document']){
  const f=navigationFixture();f.error=f.errorFor();f.afterNavigation=()=>{f.clock=phase==='navigate'?45000:44000;};
  if(phase==='show')f.afterShow=()=>{f.clock=45000;};
  if(phase==='document')f.afterRead=()=>{f.clock=45001;};
  await assert.rejects(f.run(),/existing 45 second budget/);f.assertClean();assert.equal(f.out.navigation.completedAt,undefined);
  if(phase==='navigate')assert.equal(f.shown,0);
 }
 const f=navigationFixture();f.error=f.errorFor();f.afterNavigation=()=>{f.clock=43000;};f.afterShow=()=>{f.clock=44000;};f.afterRead=()=>{f.clock=44999;};
 await f.run();f.assertClean();assert.equal(f.readinessBudget,1000);assert.equal(f.out.navigation.elapsedMs,44999);
});
