'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),createDOM=require('./testfixtures/mouse-account-dom.cjs');
const source=fs.readFileSync(path.join(__dirname,'mouse/flash-sidebar.js'),'utf8'),tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(native){const document=createDOM();document.body.innerHTML='<main id="workspace"></main><button id="flash-button"></button>';const calls=[],states=[],errors=[],model={theme:'dark',locale:'ru',privateMode:false},N={flashPanel:async(action,payload)=>{calls.push({action,payload});return native?native(action,payload):{};}};const context={document};vm.createContext(context);vm.runInContext(source,context);const ui=context.createMouseFlashSidebar({N,model,onSidebar:value=>states.push(value),restore(){},status:value=>errors.push(value)});return{ui,document,model,calls,states,errors,$:s=>document.querySelector(s)};}
test('Flash opens in the existing workspace sidebar and sends a native slot rectangle, then hides on close',async()=>{const f=fixture();await f.ui.open();assert.equal(f.$('#flash-dialog').parentElement.id,'workspace');assert.equal(f.$('#flash-dialog').dataset.nonmodal,'true');assert.equal(f.$('#flash-button').getAttribute('aria-expanded'),'true');assert.equal(f.calls[0].action,'open');assert.deepEqual(JSON.parse(JSON.stringify(f.calls[0].payload)),{bounds:{x:600,y:100,width:420,height:650},theme:'dark',visible:true});f.ui.close();await tick();assert.equal(f.calls.at(-1).action,'close');assert.equal(f.$('#flash-button').getAttribute('aria-expanded'),'false');assert.deepEqual(f.states,[true,false]);});
test('modals and overlapping native controls hide Flash, and unchanged rectangles do not flood IPC',async()=>{const f=fixture();await f.ui.open();const count=f.calls.length;await f.ui.layout();await f.ui.layout();assert.equal(f.calls.length,count);await f.ui.layout({exclusions:[{left:650,right:900,top:300,bottom:500}]});assert.equal(f.calls.at(-1).payload.visible,false);await f.ui.layout();assert.equal(f.calls.at(-1).payload.visible,true);const modal=f.document.createElement('dialog');f.document.body.append(modal);modal.show();await f.ui.layout();assert.equal(f.calls.at(-1).payload.visible,false);});
test('closing before native open finishes cannot resurrect a hidden Flash panel',async()=>{let finish;const wait=new Promise(resolve=>finish=resolve);const f=fixture(action=>action==='open'?wait:{}),pending=f.ui.open();await tick();f.ui.close();finish({});await pending;await tick();assert.deepEqual(f.calls.map(x=>x.action),['open','close']);assert.equal(f.$('#flash-dialog').open,false);assert.equal(f.ui.isOpen(),false);});
test('native failure is recoverable and private mode never opens the transfer host',async()=>{const f=fixture(()=>{throw Error('Handshake is unavailable');});await f.ui.open();assert.equal(f.$('#flash-sidebar-retry').hidden,false);assert.equal(f.$('#flash-sidebar-message').textContent,'Handshake is unavailable');f.ui.close();await tick();f.model.privateMode=true;f.ui.sync();const count=f.calls.length;await f.ui.open();assert.equal(f.calls.length,count);assert.equal(f.$('#flash-button').disabled,true);assert.equal(f.ui.isOpen(),false);});

function layoutFixture({open=false,modal=false,native,flash,overlay,once=false}={}){
 const browserSource=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8'),start=browserSource.indexOf(' async function layoutNow(){'),end=browserSource.indexOf('\n\n function restorePane()',start);
 assert.ok(start>=0&&end>start);
 const reads={},events=[],nativeCalls=[],flashCalls=[],overlayCalls=[],model={theme:'light',appearance:{paneMode:'rounded',whiteTone:55},flashOpen:open,slots:{p1:'owned'}};
 const regions={address:{left:0,right:600,top:40,bottom:100},hint:null,feedback:null,desktop:null,zoom:null,tone:null,language:null};
 const bounds=name=>()=>{reads[name]=(reads[name]||0)+1;if(once)assert.ok(reads[name]<=(['zoom','tone','language'].includes(name)?2:1),'Only quick-panel visibility is reread after the native acknowledgement: '+name);return regions[name];};
 const pane={dataset:{pane:'p1'},style:{getPropertyValue:()=> '12'},querySelector:()=>({getBoundingClientRect:()=>({x:0,y:68,width:600,height:600})})};
 const context={m:model,progressUI:null,roomTabsUI:null,notebookUI:null,snapPaneLayout(){},chromeControls:null,MouseAppearance:require('./mouse/appearance.js'),MouseDesktopSlide:{trace:phase=>events.push(phase)},
  document:{documentElement:{},querySelector:()=>modal?{}:null,querySelectorAll:()=>[pane]},getComputedStyle:()=>({getPropertyValue:()=> '#c7cfdf'}),$:()=>({getBoundingClientRect:()=>({x:0,y:40,width:1000,height:760})}),paneTabId:id=>model.slots[id],tab:()=>({internal:false}),
  desktopUI:{holdsNative:false,bounds:bounds('desktop')},overlays:{active:()=>false,blocksPages:()=>false},addressTools:{bounds:bounds('address')},browsing:{bounds:bounds('hint')},feedback:{bounds:bounds('feedback')},zoomUI:{bounds:bounds('zoom')},toneUI:{bounds:bounds('tone')},inputLanguageUI:{bounds:bounds('language')},
  N:{browser(action,args){assert.equal(action,'layout');events.push('native-call');nativeCalls.push(JSON.parse(JSON.stringify(args)));return native?native():Promise.resolve();}},
  flashUI:{layout(args){events.push('flash-call');flashCalls.push(JSON.parse(JSON.stringify(args)));return flash?flash():Promise.resolve();}},
  settingsOverlay:{enabled:true,sync(panels){overlayCalls.push(JSON.parse(JSON.stringify(panels)));return overlay?overlay():Promise.resolve();}}
 };
 const layout=vm.runInNewContext(browserSource.slice(start,end)+';layoutNow',context);
 return{layout,model,regions,reads,events,nativeCalls,flashCalls,overlayCalls};
}
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no});return{promise,resolve,reject};}

test('closed Flash adds no bounds reads, layout calls or pending promise to ordinary native layout',async()=>{
 const f=layoutFixture({once:true,flash:()=>assert.fail('A closed sidebar must not enter Flash layout')});await f.layout();
 assert.deepEqual(f.reads,{address:1,hint:1,feedback:1,desktop:1,zoom:2,tone:2,language:2});assert.equal(f.flashCalls.length,0);assert.equal(f.nativeCalls.length,1);
 const panel=f.nativeCalls[0].panels[0];assert.deepEqual({x:panel.x,y:panel.y,width:panel.width,height:panel.height},{x:0,y:102,width:600,height:566});assert.equal(panel.roundBottom,0,'The actual address exclusion still shapes the native viewport');
 assert.deepEqual(f.events.slice(-3),['native-call','layout.native.ack','layout.end']);assert.ok(!f.events.some(phase=>phase.startsWith('layout.flash.')));
 assert.deepEqual(f.overlayCalls,[f.nativeCalls[0].panels]);
});
test('open Flash retains its geometry and waits after the real native layout acknowledgement',async()=>{
 const native=deferred(),flash=deferred(),f=layoutFixture({open:true,native:()=>native.promise,flash:()=>flash.promise});let settled=false;
 const pending=f.layout().then(()=>{settled=true;});await tick();assert.equal(f.flashCalls.length,0);assert.equal(f.overlayCalls.length,0);assert.equal(f.events.includes('layout.native.ack'),false);assert.equal(settled,false);
 native.resolve();await tick();assert.equal(settled,false);assert.deepEqual(f.flashCalls,[{visible:true,exclusions:[f.regions.address,null,null,null]}]);
 assert.deepEqual(f.reads,{address:1,hint:1,feedback:2,desktop:2,zoom:1,tone:1,language:1});assert.equal(f.nativeCalls[0].panels[0].sidebarDim,undefined);assert.equal(f.nativeCalls[0].panels[0].sidebarDismiss,'flash');
 assert.deepEqual(f.events.slice(-3),['layout.native.ack','layout.flash.begin','flash-call']);assert.equal(f.overlayCalls.length,0);flash.resolve();await pending;
 assert.deepEqual(f.reads,{address:1,hint:1,feedback:2,desktop:2,zoom:2,tone:2,language:2},'Quick-panel visibility is refreshed only after the active native sidebar settles');
 assert.deepEqual(f.events.slice(-2),['layout.flash.end','layout.end']);assert.equal(settled,true);
 assert.deepEqual(f.overlayCalls,[f.nativeCalls[0].panels]);
});
test('modal layout hides an open Flash before native panels and never touches a closed Flash',async()=>{
 for(const open of [false,true]){
  const native=deferred(),flash=deferred(),overlay=deferred(),f=layoutFixture({open,modal:true,native:()=>native.promise,flash:()=>flash.promise,overlay:()=>overlay.promise});let settled=false;
  const pending=f.layout().then(()=>{settled=true;});await tick();assert.deepEqual(f.reads,{});
  if(open){assert.deepEqual(f.flashCalls,[{visible:false}]);assert.equal(f.nativeCalls.length,0);flash.resolve();await tick();}
  else assert.equal(f.flashCalls.length,0);
  assert.deepEqual(f.nativeCalls,[{panels:[]}]);assert.equal(settled,false);assert.equal(f.events.at(-1),'native-call','Hidden layout must wait before synchronizing the elevated settings surface');assert.equal(f.events.includes('layout.native.ack'),false,'Hidden layout does not emit the ordinary visible-layout acknowledgement');assert.equal(f.overlayCalls.length,0);
  native.resolve();await tick();assert.deepEqual(f.overlayCalls,[[]]);assert.equal(settled,false);assert.equal(f.events.includes('layout.end'),false,'Completion must also wait for settings surface synchronization');
  overlay.resolve();await pending;assert.equal(settled,true);assert.equal(f.events.at(-1),'layout.end');
 }
});
test('closing Flash while native layout is pending skips all later Flash geometry and work',async()=>{
 const native=deferred(),f=layoutFixture({open:true,once:true,native:()=>native.promise,flash:()=>assert.fail('Closed pending sidebar must not be laid out')});const pending=f.layout();await tick();f.model.flashOpen=false;native.resolve();await pending;
 assert.equal(f.flashCalls.length,0);assert.deepEqual(f.reads,{address:1,hint:1,feedback:1,desktop:1,zoom:2,tone:2,language:2});assert.deepEqual(f.events.slice(-2),['layout.native.ack','layout.end']);
});
test('a rejected native layout never records an acknowledgement or starts Flash post-processing',async()=>{
 const failure=Error('native layout failed'),f=layoutFixture({open:true,native:()=>Promise.reject(failure)});
 await assert.rejects(f.layout(),error=>error===failure);assert.equal(f.flashCalls.length,0);assert.equal(f.overlayCalls.length,0);assert.equal(f.events.includes('layout.native.ack'),false);assert.equal(f.events.at(-1),'layout.end');
});

test('settings surface rejection propagates after native layout without hiding an unsuccessful completion',async()=>{
 for(const modal of [false,true]){
  const failure=Error('settings surface failed'),f=layoutFixture({modal,overlay:()=>Promise.reject(failure)});
  await assert.rejects(f.layout(),error=>error===failure);assert.equal(f.nativeCalls.length,1);assert.deepEqual(f.overlayCalls,[f.nativeCalls[0].panels]);assert.equal(f.events.at(-1),'layout.end');
 }
});
