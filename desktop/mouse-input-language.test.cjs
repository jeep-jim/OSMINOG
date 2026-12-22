'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),fs=require('node:fs'),vm=require('node:vm');
const I=require('./mouse-input-language.cjs'),C=require('./mouse/input-correction.js'),F=require('./mouse-input-language-fixture.cjs');
const token='44b5536c-a89c-4487-80ee-224ad61f88c0';
const value=()=>({token,original:'ghbdtn',replacement:'привет',from:'en',to:'ru'});
const sources=current=>({available:true,currentId:current,layouts:[{id:'en',label:'English',language:'en-US'},{id:'ru',label:'Русская',language:'ru-RU'}]});
function fixture({platform='linux'}={}){
 let time=1000,focused=true,transition=false,currentBrowser;const calls=[],messages=[],handlers=new Map(),timers=new Map();let nextTimer=0;
 const ipc=new EventEmitter();ipc.handle=(channel,fn)=>handlers.set(channel,fn);ipc.removeHandler=channel=>handlers.delete(channel);
 function contents(id,url){const wc=new EventEmitter();wc.id=id;wc.url=url;wc.dead=false;wc.mainFrame={url,detached:false,send:(channel,data)=>calls.push({kind:'frame',id,channel,data})};wc.isDestroyed=()=>wc.dead;wc.getURL=()=>wc.url;wc.focus=()=>calls.push({kind:'focus',id});wc.send=(channel,data)=>messages.push({id,channel,data});return wc;}
 const shell=contents(1,'file:///owned/mouse/index.html'),wc=contents(2,'https://example.test/form');shell.getZoomFactor=wc.getZoomFactor=()=>1;wc.isFocused=()=>true;
 const win=new EventEmitter();win.webContents=shell;win.isDestroyed=()=>false;win.isFocused=()=>focused;win.getNativeWindowHandle=()=>Buffer.alloc(8);win.focus=()=>{focused=true;};
 const page={id:'page-a',project:'owned',visible:true,navigationEpoch:1,view:{webContents:wc,getVisible:()=>true}};
 page.view.getBounds=()=>({x:400,y:100,width:400,height:300});win.contentView={children:[page.view]};win.getContentSize=()=>[1200,800];const powerMonitor=new EventEmitter(),repeats=new Map();
 const browser={project:'owned',tabs:new Map([[page.id,page]]),providers:new Map(),mouseDesktops:{bank:{active:'desk-a',members:{'page-a':'desk-a'}}}};currentBrowser=browser;
 let nativeCurrent='en';const adapter={state:()=>I.cleanState(sources(nativeCurrent),'darwin'),select:async id=>{calls.push({kind:'select',id});nativeCurrent=id;return{...adapter.state(),ok:true};}};
 const setTimer=(fn,ms)=>{const key=++nextTimer;timers.set(key,{fn,ms});return key;},clearTimer=key=>timers.delete(key);
 const service=I.install({win,ipcMain:ipc,trusted:event=>{if(event.sender!==shell||event.senderFrame!==shell.mainFrame)throw Error('Untrusted frame');},getBrowser:()=>currentBrowser,isTransition:()=>transition,platform,powerMonitor,adapter,convert:C.convert,now:()=>time,setTimer,clearTimer,setRepeat:(fn,ms)=>{const id=++nextTimer;repeats.set(id,{fn,ms});return id;},clearRepeat:id=>repeats.delete(id)});
 const event={sender:wc,senderFrame:wc.mainFrame},trusted={sender:shell,senderFrame:shell.mainFrame};
 return{service,ipc,handlers,win,shell,wc,page,browser,event,trusted,calls,messages,timers,powerMonitor,repeats,advance:ms=>{time+=ms;},transition:value=>{transition=value;},focused:value=>{focused=value;},browserChanged:()=>{currentBrowser={...browser,tabs:new Map()};},command:(action,args)=>handlers.get(I.CONTROL)(trusted,action,args),proposal:(input=value())=>ipc.emit(I.PROPOSAL,event,input)};
}
test('OS metadata is independent from UI locale and current state cannot be fabricated',()=>{
 assert.deepEqual(I.cleanState({available:true,currentId:'ru',layouts:[{id:'en',label:'English',language:'en'}]},'darwin'),{available:false,platform:'darwin',currentId:'',layouts:[{id:'en',label:'English',language:'en',active:false}],reason:'input-sources-unavailable'});
 const state=I.cleanState({...sources('ru'),layouts:[...sources('ru').layouts,{id:'ru',label:'Duplicate'},{id:'\0bad'}]},'win32');assert.equal(state.currentId,'ru');assert.equal(state.layouts.length,2);assert.deepEqual(state.layouts.map(x=>x.active),[false,true]);
});
test('native selection must read back the requested actual source',async()=>{
 let selected='en',reads=0,requested=0;
 const adapter=I.createAdapter({platform:'darwin',native:{inputLanguageState:()=>{reads++;return sources(selected);},selectInputLanguage:(_handle,id)=>{requested++;selected=id;return true;}},wait:async()=>{}});
 assert.equal((await adapter.select('ru')).ok,true);assert.equal(requested,1);assert.ok(reads>=2);
 assert.equal((await adapter.select('not-installed')).reason,'input-source-not-installed');assert.equal(requested,1);
 const stale=I.createAdapter({platform:'win32',native:{inputLanguageState:()=>sources('en'),selectInputLanguage:()=>true},wait:async()=>{}});
 const result=await stale.select('ru');assert.equal(result.ok,false);assert.equal(result.currentId,'en');assert.equal(result.reason,'input-source-selection-unconfirmed');
});
test('missing native modules and Wayland remain explicitly unavailable',()=>{
 const missing=I.createAdapter({platform:'darwin',load:()=>{throw Error('missing');}}).state();assert.equal(missing.available,false);assert.equal(missing.reason,'native-service-unavailable');
 let called=false;const wayland=I.createAdapter({platform:'linux',env:{WAYLAND_DISPLAY:'wayland-0'},load:()=>{called=true;}}).state();assert.equal(wayland.reason,'wayland-unavailable');assert.equal(called,false);
});
test('bounded proposals must equal the local keyboard mapping',()=>{
 assert.deepEqual(I.proposal(value(),C.convert),value());
 for(const input of [{...value(),replacement:'unexpected'},{...value(),to:'en'},{...value(),token:'forged'},{...value(),original:'x'.repeat(241)},{...value(),extra:'secret'},{...value(),original:'ghbdtn\n'}])assert.equal(I.proposal(input,C.convert),null);
});
test('only the trusted shell can request a native selection',async()=>{
 const f=fixture();await assert.rejects(f.handlers.get(I.CONTROL)(f.event,'select',{id:'ru'}),/Untrusted frame/);assert.equal(f.calls.length,0);
 const result=await f.command('select',{id:'ru'});assert.equal(result.ok,true);assert.equal(f.calls.filter(x=>x.kind==='select').length,1);f.service.dispose();
});
test('94 input selection requires an exact live shell ticket and does not focus an unrelated previous field',async()=>{
 const f=fixture({platform:'darwin'});try{
  let valid=true;
  f.browser.mouseDesktops.homeShell={verify(key,id){return valid&&key==='owned-ticket'&&id==='input-language:select';}};
  f.ipc.emit(I.FOCUS,f.event);
  await assert.rejects(f.command('select',{id:'ru',homeShell:{ticket:'foreign'}}));assert.equal(f.calls.length,0);
  const result=await f.command('select',{id:'ru',homeShell:{ticket:'owned-ticket'}});
  assert.equal(result.ok,true);assert.deepEqual(f.calls,[{kind:'select',id:'ru'}]);
  valid=false;await assert.rejects(f.command('select',{id:'en',homeShell:{ticket:'owned-ticket'}}));assert.equal(f.calls.length,1);
 }finally{f.service.dispose();}
});
test('94 native layout adapter rechecks cancellation after asynchronous OS observation without resending input',async()=>{
 let valid=true,requested=0,waits=0;
 const check=()=>{if(!valid)throw Error('revoked fixture');};
 const adapter=I.createAdapter({platform:'darwin',native:{inputLanguageState:()=>sources('en'),selectInputLanguage:()=>{requested++;return true;}},wait:async()=>{waits++;valid=false;}});
 await assert.rejects(adapter.select('ru',{check}),/revoked fixture/);assert.equal(requested,1);assert.equal(waits,1);
 await assert.rejects(adapter.select('ru',{check}),/revoked fixture/);assert.equal(requested,1);
});
test('native observation never steals focus, explicit select restores the current field only',async()=>{
 const f=fixture();f.ipc.emit(I.FOCUS,f.event);f.service.refresh();assert.equal(f.calls.length,0);
 await f.command('select',{id:'ru'});assert.deepEqual(f.calls.slice(0,2),[{kind:'focus',id:2},{kind:'select',id:'ru'}]);
 f.calls.length=0;f.page.navigationEpoch++;await f.command('select',{id:'en'});assert.deepEqual(f.calls,[{kind:'select',id:'en'}]);f.service.dispose();
});
test('foreign, child, hidden, obsolete and background page proposals are rejected',()=>{
 for(const alter of [f=>{f.event.senderFrame={};},f=>{f.page.visible=false;},f=>{f.page.project='foreign';},f=>{f.page.managedExtension='extension';},f=>{f.browser.mouseDesktops.bank.active='elsewhere';},f=>f.browserChanged(),f=>f.focused(false),f=>f.transition(true)]){
  const f=fixture();alter(f);f.proposal();assert.equal(f.messages.some(x=>x.channel===I.SUGGESTION&&x.data),false);f.service.dispose();
 }
});
test('accept is one-use, bound to exact main frame and requires matching acknowledgement',async()=>{
 const f=fixture();f.proposal();assert.equal(f.messages.at(-1).data.replacement,'привет');assert.equal(f.calls.length,0);
 const pending=f.command('accept',{token});const command=f.calls.find(x=>x.kind==='frame').data;
 assert.equal(command.action,'accept');assert.equal(typeof command.requestId,'string');assert.equal((await f.command('accept',{token})).ok,false);
 let settled=false;pending.then(()=>{settled=true;});
 f.ipc.emit(I.RESULT,{...f.event,senderFrame:{}},{...command,result:{ok:true,from:'en',to:'ru',undoPreserved:true}});await Promise.resolve();assert.equal(settled,false);
 f.ipc.emit(I.RESULT,f.event,{...command,result:{ok:true,from:'en',to:'ru',undoPreserved:true}});assert.deepEqual(await pending,{ok:true,from:'en',to:'ru',undoPreserved:true});
 assert.equal((await f.command('accept',{token})).ok,false);f.proposal();assert.equal(f.messages.at(-1).data,null);f.service.dispose();
});
test('a controller clearing its consumed proposal cannot cancel its in-flight acknowledgement',async()=>{
 const f=fixture();f.proposal();const answer=f.command('accept',{token}),command=f.calls.find(x=>x.kind==='frame').data;
 f.proposal(null);f.ipc.emit(I.RESULT,f.event,{...command,result:{ok:true,from:'en',to:'ru',undoPreserved:true}});assert.equal((await answer).ok,true);f.service.dispose();
});
test('rejection, navigation and profile change never apply text',async()=>{
 for(const alter of [f=>f.command('reject',{token}),f=>f.wc.emit('did-start-navigation'),f=>f.service.clear(),f=>{f.browserChanged();f.service.refresh();}]){
  const f=fixture();f.proposal();await alter(f);const result=await f.command('accept',{token});assert.equal(result.ok,false);assert.equal(f.calls.some(x=>x.kind==='frame'&&x.data.action==='accept'),false);f.service.dispose();
 }
});
test('navigation while consent is pending resolves as stale without accepting a later frame',async()=>{
 const f=fixture();f.proposal();const answer=f.command('accept',{token});f.wc.emit('did-start-navigation');assert.deepEqual(await answer,{ok:false,reason:'stale-target'});f.service.dispose();
});
test('guest factory is lexical and the bundled preload exposes no language API to pages',()=>{
 const source=I.bundlePagePreload('globalThis.testFactory=typeof MouseInputCorrection.listen;'),context={};vm.runInNewContext(source,context);assert.equal(context.testFactory,'function');assert.equal(context.MouseInputCorrection,undefined);
 const preload=fs.readFileSync(require.resolve('./mouse-page-preload.cjs'),'utf8');assert.doesNotMatch(preload,/exposeInMainWorld\([^\n]*(?:[Ii]nput|[Ll]anguage)/);assert.doesNotMatch(preload,/eval\(|executeJavaScript/);
});
test('CI fixture cannot enable or install layouts in an ordinary product process',()=>{
 assert.equal(F.allowed({platform:'darwin',env:{CI:'true',MOUSE_TEST_PROFILE:'/tmp/fixture'},argv:['--mouse-642-controls-smoke']}),true);
 for(const runtime of [{platform:'darwin',env:{},argv:['--mouse-642-controls-smoke']},{platform:'darwin',env:{CI:'true',MOUSE_TEST_PROFILE:'relative'},argv:['--mouse-642-controls-smoke']},{platform:'darwin',env:{CI:'true',MOUSE_TEST_PROFILE:'/tmp/fixture'},argv:['--mouse-642-controls-read']}])assert.equal(F.allowed(runtime),false);
});
test('CI cleanup retries a temporarily in-use source and still restores the exact original set',async()=>{
 let added=false,restores=0;const state=()=>({...sources('en'),layouts:sources('en').layouts.filter(item=>item.id==='en'||added)});
 const native={inputLanguageState:state,testInputLanguageSources:(_handle,action)=>{if(action==='prepare')added=true;else if(++restores===2)added=false;return state();},selectInputLanguage:()=>true};
 const win={isDestroyed:()=>false,isFocused:()=>true,getNativeWindowHandle:()=>Buffer.alloc(8),focus(){}};
 const prepared=await F.prepare({win,native,runtime:{platform:'darwin',env:{CI:'true',MOUSE_TEST_PROFILE:'/tmp/owned'},argv:['--mouse-642-controls-smoke']},wait:async()=>{}});
 assert.equal(prepared.before.layouts.length,1);assert.equal(prepared.state.layouts.length,2);const restored=await prepared.restore();assert.equal(restores,2);assert.deepEqual(restored,prepared.before);
});
test('CI cleanup rejects unrelated source drift and persists exact before/after IDs and native reason',async()=>{
 let added=false,unrelated=false,restores=0;
 const state=()=>({...sources('en'),layouts:[...sources('en').layouts.filter(item=>item.id==='en'||added),...(unrelated?[{id:'ain',label:'Ainu',language:'ain'}]:[])]});
 const native={inputLanguageState:state,testInputLanguageSources:(_handle,action)=>{if(action==='prepare'){added=true;unrelated=true;}else{restores++;added=false;}return{...state(),reason:action==='restore'?'input-source-fixture-restoration-unconfirmed':''};},selectInputLanguage:()=>true};
 const win={isDestroyed:()=>false,isFocused:()=>true,getNativeWindowHandle:()=>Buffer.alloc(8),focus(){}};
 const prepared=await F.prepare({win,native,runtime:{platform:'darwin',env:{CI:'true',MOUSE_TEST_PROFILE:'/tmp/owned'},argv:['--mouse-642-controls-smoke']},wait:async()=>{}});
 await assert.rejects(prepared.restore(),error=>{
  assert.match(error.message,/did not restore the exact installed source set/);assert.match(error.message,/inputSourceFixture=/);
  assert.deepEqual(error.inputSourceFixture.before.ids,['en']);assert.deepEqual(error.inputSourceFixture.after.ids,['ain','en']);assert.equal(error.inputSourceFixture.after.currentId,'en');
  assert.equal(error.inputSourceFixture.native.reason,'input-source-fixture-restoration-unconfirmed');return true;
 });
 assert.equal(restores,20);assert.equal(unrelated,true,'The fixture must not remove an unrelated input method to force its equality gate');
});
test('Linux map changes select actual group zero first and then restore the original selected group',async()=>{
 for(const originalLayouts of [['us'],['us','de','fr']]){
  let layouts=[...originalLayouts],group=originalLayouts.length-1;const originalGroup=group,trace=[];
  const languages={us:'en',ru:'ru',de:'de',fr:'fr'},state=()=>({available:group<layouts.length,currentId:group<layouts.length?'xkb:'+group+':'+layouts[group]+':':'',layouts:layouts.map((layout,index)=>({id:'xkb:'+index+':'+layout+':',label:layout,language:languages[layout]})),reason:group<layouts.length?'':'input-sources-unavailable'});
  if(originalLayouts.length===1){group=1;assert.equal(state().available,false,'Restoring one group while group1 remains active reproduces the observed unavailable state');group=originalGroup;}
  const native={inputLanguageState:state,selectInputLanguage:(_handle,id)=>{const index=state().layouts.findIndex(source=>source.id===id);if(index<0)return false;group=index;trace.push(['select',id]);return true;}};
  const map='xkb_keymap { owned original map; }';
  const execFileSync=(command,args,options)=>{
   if(command==='/usr/bin/setxkbmap'&&args[0]==='-query')return'rules: evdev\nmodel: pc105\nlayout: '+originalLayouts.join(',')+'\nvariant: '+originalLayouts.map(()=>'').join(',')+'\noptions: \n';
   if(command==='/usr/bin/xkbcomp'&&args[0]==='-xkb')return map;
   assert.equal(group,0,'Every map replacement must begin on the observed common group0');trace.push(['map',command]);
   if(command==='/usr/bin/setxkbmap')layouts=args[args.indexOf('-layout')+1].split(',');else{assert.equal(options.input,map);layouts=[...originalLayouts];}
   return'';
  };
  const win={isDestroyed:()=>false,isFocused:()=>true,getNativeWindowHandle:()=>Buffer.alloc(8),focus(){}};
  const prepared=await F.prepare({win,native,execFileSync,runtime:{platform:'linux',env:{CI:'true',MOUSE_TEST_PROFILE:'/tmp/owned',DISPLAY:':91'},argv:['--mouse-642-controls-smoke']},wait:async()=>{}});
  assert.deepEqual(layouts,['us','ru']);group=1;const restored=await prepared.restore();
  assert.deepEqual(restored,prepared.before);assert.deepEqual(layouts,originalLayouts);assert.equal(group,originalGroup);
  if(originalGroup>0)assert.ok(trace.findIndex(row=>row[0]==='select'&&row[1]==='xkb:0:us:')<trace.findIndex(row=>row[0]==='map'));
 }
});


test('a visible proposal has no timer dismissal and survives window blur and shell focus',async()=>{
 const f=fixture();f.proposal();const count=f.messages.filter(x=>x.channel===I.SUGGESTION).length;f.advance(24*60*60*1000);f.focused(false);f.win.emit('blur');f.service.refresh();f.focused(true);f.ipc.emit(I.FOCUS,f.trusted);f.service.refresh();
 assert.equal(f.messages.filter(x=>x.channel===I.SUGGESTION).length,count);assert.equal(f.timers.size,0);assert.equal((await f.command('reject',{token})).ok,true);assert.equal(f.messages.at(-1).data,null);f.service.dispose();
});
test('successive trusted proposals replace the visible value without a null IPC flash',()=>{
 const f=fixture();f.proposal();const next={...value(),token:'54b5536c-a89c-4487-80ee-224ad61f88c0',original:'ghbdtn vbh',replacement:'привет мир'};f.proposal(next);const notifications=f.messages.filter(x=>x.channel===I.SUGGESTION);assert.deepEqual(notifications.map(x=>x.data?.replacement),['привет','привет мир']);f.service.dispose();
});
const rawAnchor=()=>({x:40,y:160,width:220,height:40,viewportWidth:400,viewportHeight:300,offsetX:0,offsetY:0,scale:1});
test('Mac anchor conversion uses real clipped view, guest zoom and shell CSS coordinates',()=>{
 const raw=rawAnchor(),shape={view:{x:-20,y:-50,width:800,height:600},parent:{x:400,y:100,width:760,height:500},viewport:{x:0,y:0,width:1600,height:900},zoom:2,shellZoom:1.25};
 assert.deepEqual(I.projectAnchor(raw,shape),{field:{x:368,y:296,width:352,height:64},viewport:{x:320,y:80,width:608,height:400}});
 assert.equal(I.projectAnchor({...raw,viewportWidth:399},shape)?.field.x,368);
 for(const anchor of [{...raw,viewportWidth:350},{...raw,x:2000},{...raw,width:0},{...raw,x:NaN},{...raw,extra:1}])assert.equal(I.projectAnchor(anchor,shape),null);
 assert.deepEqual(I.projectAnchor({...raw,x:100,offsetX:60,scale:1.5},shape)?.field,{x:400,y:424,width:528,height:56});
});
test('Mac page geometry moves a one-use offer without changing its token or another pane',async()=>{
 const f=fixture({platform:'darwin'}),raw=rawAnchor();f.proposal({...value(),anchor:raw});const first=f.messages.at(-1).data;
 assert.equal(first.pageId,'page-a');assert.equal(first.desktopId,'desk-a');assert.deepEqual(first.anchor,{field:{x:440,y:260,width:220,height:40},viewport:{x:400,y:100,width:400,height:300}});
 f.ipc.emit(I.GEOMETRY,f.event,{token,anchor:{...raw,y:100}});assert.equal(f.messages.at(-1).data.anchor.field.y,200);assert.equal(f.messages.at(-1).data.token,token);
 const count=f.messages.length;f.ipc.emit(I.GEOMETRY,{...f.event,senderFrame:{}},{token,anchor:raw});f.ipc.emit(I.GEOMETRY,f.event,{token:'54b5536c-a89c-4487-80ee-224ad61f88c0',anchor:raw});assert.equal(f.messages.length,count);
 f.page.view.getBounds=()=>({x:20,y:400,width:400,height:300});for(const item of f.repeats.values())if(item.ms===100)item.fn();assert.equal(f.messages.at(-1).data.anchor.field.x,60);assert.equal(f.messages.at(-1).data.anchor.field.y,500);
 // The shell may own native focus for Apply; DOM authority remains the same.
 f.wc.isFocused=()=>false;const pending=f.command('accept',{token}),command=f.calls.find(x=>x.kind==='frame'&&x.data.action==='accept').data;f.ipc.emit(I.RESULT,f.event,{...command,result:{ok:true,from:'en',to:'ru',undoPreserved:true}});assert.equal((await pending).ok,true);assert.equal([...f.repeats.values()].some(item=>item.ms===100),false);f.service.dispose();
});
test('Mac stale/offscreen geometry hides its own offer and cannot be accepted at the footer',async()=>{
 const f=fixture({platform:'darwin'});f.proposal({...value(),anchor:rawAnchor()});f.ipc.emit(I.GEOMETRY,f.event,{token,anchor:{...rawAnchor(),y:-500}});assert.equal(f.messages.at(-1).data,null);assert.equal((await f.command('accept',{token})).ok,false);assert.equal(f.calls.some(x=>x.kind==='frame'&&x.data.action==='accept'),false);f.service.dispose();
 const g=fixture({platform:'darwin'});g.proposal({...value(),anchor:rawAnchor()});g.proposal({...value(),token:'54b5536c-a89c-4487-80ee-224ad61f88c0',anchor:{...rawAnchor(),y:5000}});assert.equal(g.messages.at(-1).data,null,'An offscreen successor cannot leave the earlier offer painted');g.service.dispose();
});
test('Mac disallows detached/background fields and invalidates consent on lock, account or room changes',async()=>{
 for(const change of [f=>{f.wc.isFocused=()=>false;},f=>{f.win.contentView.children=[];},f=>{f.page.clipView={children:[],getVisible:()=>true};f.win.contentView.children=[f.page.clipView];}]){const f=fixture({platform:'darwin'});change(f);f.proposal({...value(),anchor:rawAnchor()});assert.equal(f.messages.some(row=>row.channel===I.SUGGESTION&&row.data),false);f.service.dispose();}
 for(const [blocked,change]of [[true,f=>f.powerMonitor.emit('lock-screen')],[true,f=>f.transition(true)],[false,f=>{f.browser.mouseDesktops.bank.active='another';}]]){const f=fixture({platform:'darwin'});f.proposal({...value(),anchor:rawAnchor()});change(f);f.service.refresh();assert.equal(f.messages.filter(row=>row.channel===I.SUGGESTION).at(-1).data,null);if(blocked)await assert.rejects(f.command('accept',{token}),/unavailable/);else assert.equal((await f.command('accept',{token})).ok,false);f.service.dispose();}
});
test('Mac bubble is ten CSS pixels above its own field or stays inside its own pane',()=>{
 const {placeMouseInputBubble:place}=require('./mouse/input-language-ui.js'),viewport={x:500,y:50,width:420,height:500},screen={width:1200,height:800},size={width:360,height:160};
 const above=place({field:{x:550,y:330,width:300,height:40},viewport},size,screen);assert.equal(above.y+size.height,320);assert.equal(above.placement,'above');
 const below=place({field:{x:550,y:70,width:300,height:40},viewport},size,screen);assert.equal(below.y,120);assert.equal(below.placement,'below');
 for(const y of [50,180,480]){const p=place({field:{x:510,y,width:80,height:50},viewport:{...viewport,height:200}},size,screen);if(y>250){assert.equal(p,null);continue;}assert.ok(p.x>=508&&p.x+p.width<=912&&p.y>=58&&p.y+Math.min(size.height,p.maxHeight)<=242);}
 assert.equal(place({field:{x:0,y:200,width:100,height:40},viewport},size,screen),null);
});
test('Mac forwards a bubble wheel only into the exact current visible page without focusing it',async()=>{
 const f=fixture({platform:'darwin'}),posted=[];f.wc.sendInputEvent=value=>posted.push(value);f.proposal({...value(),anchor:rawAnchor()});
 assert.equal((await f.command('scroll',{token,x:450,y:350,deltaX:0,deltaY:60})).ok,true);assert.deepEqual(posted,[{type:'mouseWheel',x:50,y:250,deltaX:-0,deltaY:-60}]);assert.equal(f.calls.length,0);
 for(const patch of [{x:200},{token:'54b5536c-a89c-4487-80ee-224ad61f88c0'}])assert.equal((await f.command('scroll',{token,x:450,y:350,deltaX:0,deltaY:60,...patch})).ok,false);
 await assert.rejects(f.command('scroll',{token,x:450,y:350,deltaX:0,deltaY:Infinity}),/Invalid/);f.page.visible=false;assert.equal((await f.command('scroll',{token,x:450,y:350,deltaX:0,deltaY:60})).ok,false);assert.equal(posted.length,1);f.service.dispose();
 const zoomed=fixture({platform:'darwin'}),events=[];zoomed.wc.getZoomFactor=()=>2;zoomed.wc.sendInputEvent=value=>events.push(value);zoomed.proposal({...value(),anchor:{...rawAnchor(),viewportWidth:200,viewportHeight:150,y:60,width:100}});assert.equal((await zoomed.command('scroll',{token,x:750,y:350,deltaX:0,deltaY:60})).ok,true);assert.deepEqual(events,[{type:'mouseWheel',x:350,y:250,deltaX:-0,deltaY:-60}]);zoomed.service.dispose();
});

test('Windows inline suggestion presents in the existing page without focusing a sibling and applies once',async()=>{
 const f=fixture({platform:'win32'});
 f.proposal({...value(),anchor:rawAnchor(),inline:true,editorActive:true});
 assert.equal(await f.command('present-correction',{token,en:false}),true);
 assert.deepEqual(f.calls.at(-1).data,{action:'present',token,en:false});
 assert.equal(f.calls.some(x=>x.kind==='focus'),false);
 f.ipc.emit('mouse:layout-inline-choice',{...f.event,senderFrame:{}},token,true,true);
 f.ipc.emit('mouse:layout-inline-choice',f.event,token,true,false);
 assert.equal(f.calls.filter(x=>x.data?.action==='accept').length,0);
 f.ipc.emit('mouse:layout-inline-choice',f.event,token,true,true);
 const command=f.calls.find(x=>x.data?.action==='accept').data;
 f.ipc.emit('mouse:layout-inline-choice',f.event,token,true,true);
 assert.equal(f.calls.filter(x=>x.data?.action==='accept').length,1);
 f.ipc.emit(I.RESULT,f.event,{...command,result:{ok:true,from:'en',to:'ru',undoPreserved:true}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.messages.at(-1).data.nativeResult.ok,true);
 assert.equal(f.calls.some(x=>x.kind==='focus'),false);
 f.service.dispose();
});
test('Windows inline correction is invalidated when the room changes',async()=>{
 const f=fixture({platform:'win32'});
 f.proposal({...value(),anchor:rawAnchor(),inline:true,editorActive:true});
 f.browser.mouseDesktops.bank.active='elsewhere';f.service.refresh();
 f.ipc.emit('mouse:layout-inline-choice',f.event,token,true,true);
 assert.equal(f.calls.some(x=>x.data?.action==='accept'),false);
 assert.equal(f.messages.filter(x=>x.channel===I.SUGGESTION).at(-1).data,null);f.service.dispose();
});
