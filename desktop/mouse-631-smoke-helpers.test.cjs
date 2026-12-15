'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {fixtureWindowBounds,containsRect,pageHTML,captureAttempts,closeFixtureServer,recordFixtureResponse,observeFixtureLoad}=require('./mouse-631-smoke-helpers.cjs');

test('fixture teardown closes an unused Chromium-style preconnection without waiting for its HTTP timeout',async t=>{
 const http=require('node:http'),net=require('node:net'),{once}=require('node:events');
 const server=http.createServer((req,res)=>res.end('owned fixture'));
 server.listen(0,'127.0.0.1');await once(server,'listening');
 const connected=once(server,'connection'),socket=net.connect(server.address().port,'127.0.0.1');
 t.after(()=>{socket.destroy();server.closeAllConnections();if(server.listening)server.close();});
 await Promise.all([once(socket,'connect'),connected]);
 // No HTTP request is sent: this is the socket left alive by native Chromium.
 let closed=false;const stopping=closeFixtureServer(server).then(()=>{closed=true;});
 let timeoutFired=false;const timeout=setTimeout(()=>{timeoutFired=true;socket.destroy();},1000);timeout.unref();
 try{await stopping;assert.equal(closed,true);assert.equal(server.listening,false);assert.equal(timeoutFired,false,'the cleanup must not depend on a socket timeout');}
 finally{clearTimeout(timeout);}
});

test('fixture teardown propagates a server close error',async()=>{
 const failure=Error('owned server close failed');let connectionsClosed=false;
 await assert.rejects(closeFixtureServer({close:callback=>queueMicrotask(()=>callback(failure)),closeAllConnections:()=>{connectionsClosed=true;}}),failure);
 assert.equal(connectionsClosed,true);
});

test('fixture fits a work area below the old heuristic without changing the actual native minimum',()=>{
 const work={x:-1024,y:24,width:1024,height:672},minimum=[800,600],before=structuredClone({work,minimum});
 const actual=fixtureWindowBounds(work,minimum);
 assert.deepEqual(actual,{x:-1020,y:28,width:1016,height:664});
 assert.ok(containsRect(work,actual));assert.ok(actual.width>=minimum[0]&&actual.height>=minimum[1]);
 assert.deepEqual({work,minimum},before);
});

test('fixture drops only the optional margin when the native minimum exactly fills the work area',()=>{
 assert.deepEqual(fixtureWindowBounds({x:0,y:24,width:800,height:600},[800,600]),{x:0,y:24,width:800,height:600});
 assert.deepEqual(fixtureWindowBounds({x:.25,y:-.25,width:800.75,height:600.75},[800,600]),{x:1,y:0,width:800,height:600});
 assert.throws(()=>fixtureWindowBounds({x:0,y:0,width:799,height:600},[800,600]),/actual BrowserWindow minimum/);
 assert.throws(()=>fixtureWindowBounds({x:0,y:0,width:1200,height:599},[800,600]),/actual BrowserWindow minimum/);
 assert.throws(()=>fixtureWindowBounds({x:0,y:0,width:1000,height:900},[1100,700]),/actual BrowserWindow minimum/);
});

test('fixture keeps the preferred size on large displays and rejects invalid or offscreen geometry',()=>{
 assert.deepEqual(fixtureWindowBounds({x:0,y:0,width:1920,height:1080},[800,600]),{x:4,y:4,width:1200,height:820});
 for(const work of [{x:0,y:0,width:NaN,height:700},{x:0,y:0,width:1000,height:0},{x:Infinity,y:0,width:1000,height:700}])assert.throws(()=>fixtureWindowBounds(work,[800,600]),/finite and positive/);
 assert.throws(()=>fixtureWindowBounds({x:0,y:0,width:1000,height:700},[800,NaN]),/minimum is available/);
 const outer={x:4,y:28,width:1016,height:664};
 assert.ok(containsRect(outer,{...outer}));
 assert.equal(containsRect(outer,{...outer,y:27}),false);assert.equal(containsRect(outer,{...outer,height:665}),false);
});

test('the unchanged page color regions remain fully visible above the derived native viewport boundary',()=>{
 const css=pageHTML(0).match(/\.region\{([^}]+)\}/)[1],top=Number(css.match(/top:(\d+)px/)[1]),height=Number(css.match(/height:(\d+)px/)[1]);
 assert.equal(top+height,112);assert.equal(height,34);assert.match(css,/width:36%/);
 const region={x:8,y:top,width:36,height};
 assert.ok(containsRect({x:0,y:0,width:100,height:112},region));
 assert.equal(containsRect({x:0,y:0,width:100,height:111},region),false);
});

async function observeCaptures({fadeAt=Infinity,captureMs=100,waitOvershoot=0}={}){
 let time=10000;const begin=time,frames=[],waits=[];
 const clock={now:()=>time,wait:async ms=>{waits.push({at:time-begin,ms});time+=ms+waitOvershoot;}};
 for await(const sequence of captureAttempts(begin,clock)){
  // Each real acquisition takes time and samples the current display. The
  // simulated native overlay remains a mismatch until its fade has ended.
  const at=time-begin,accepted=at>=fadeAt;time+=captureMs;
  frames.push({sequence,at,accepted});if(accepted)break;
 }
 return{frames,waits,elapsed:time-begin};
}

test('a passing first native frame completes without a pacing delay',async()=>{
 const result=await observeCaptures({fadeAt:0});
 assert.deepEqual(result,{frames:[{sequence:1,at:0,accepted:true}],waits:[],elapsed:100});
});

test('native tooltip fade can finish within the existing start window before a later frame passes',async()=>{
 const result=await observeCaptures({fadeAt:1500});
 assert.deepEqual(result.frames.map(frame=>frame.at),[0,400,800,1200,1600]);
 assert.deepEqual(result.frames.map(frame=>frame.accepted),[false,false,false,false,true]);
 assert.equal(result.elapsed,1700);assert.equal(result.waits.length,4);
});

test('a permanent native mismatch exhausts exactly ten attempts without a final wait',async()=>{
 const result=await observeCaptures();
 assert.deepEqual(result.frames.map(frame=>frame.at),[0,400,800,1200,1600,2000,2400,2800,3200,3600]);
 assert.ok(result.frames.every(frame=>frame.accepted===false));assert.equal(result.waits.length,9);
 assert.equal(result.elapsed,3700);
});

test('slow native acquisitions receive no added delay and cannot start another frame after 4000ms',async()=>{
 const result=await observeCaptures({captureMs:1600});
 assert.deepEqual(result.frames.map(frame=>frame.at),[0,1600,3200]);
 assert.deepEqual(result.waits,[]);assert.equal(result.elapsed,4800);
 // The existing limit bounds acquisition starts, not an in-flight operation.
 const boundary=await observeCaptures({captureMs:4000});
 assert.equal(boundary.frames.length,1);assert.deepEqual(boundary.waits,[]);
});

test('a delayed pacing timer cannot start an acquisition beyond the existing deadline',async()=>{
 const result=await observeCaptures({waitOvershoot:4000});
 assert.deepEqual(result.frames,[{sequence:1,at:0,accepted:false}]);
 assert.deepEqual(result.waits,[{at:100,ms:300}]);assert.equal(result.elapsed,4400);
});

function loadFixture({loading=false,error='ERR_CONNECTION_REFUSED',currentURL,failCommand=false,emitFailure=false,creationEvent='captured'}={}){
 const {EventEmitter}=require('node:events'),app=new EventEmitter(),url='http://127.0.0.1:8123/page/1/',events=[],created=[];
 const failure=Error('Owned original load failure'),session={},native={url:currentURL||url,loading,dead:false},wc=new EventEmitter();
 Object.assign(wc,{id:17,session,getURL:()=>native.url,isDestroyed:()=>native.dead,isLoading:()=>native.loading,isLoadingMainFrame:()=>native.loading,
  executeJavaScript:()=>assert.fail('Diagnostic must never read page DOM')});
 const foreign=new EventEmitter();Object.assign(foreign,{id:999,session});
 const unrelated=()=>{};app.on('web-contents-created',unrelated);wc.on('did-fail-load',unrelated);
 const browser={session,project:'owned-project',tabs:new Map(),make(next,project,ai){
  assert.equal(this,browser);assert.equal(next,url);assert.equal(project,browser.project);assert.equal(ai,false);
  app.emit('web-contents-created',{},foreign);foreign.emit('preload-error',{},'private-file',Error('foreign secret'));
  if(creationEvent==='session-unavailable')delete wc.session;
  if(creationEvent!=='missed')app.emit('web-contents-created',{},wc);
  wc.session=session;wc.emit('did-start-loading');wc.emit('did-start-navigation',{},next,false,true);
  const page={id:'owned-page',view:{webContents:wc},loading,error};browser.tabs.set(page.id,page);
  if(error)wc.emit('did-fail-load',{},-102,error,native.url,true);
  else{wc.emit('did-navigate',{},next,200,'OK');wc.emit('did-finish-load');wc.emit('did-stop-loading');}
  return page;
 },async command(action,args){assert.equal(action,'open');if(failCommand)throw failure;return{id:this.make(args.url,this.project,false).id};},get(id){return this.tabs.get(id);}};
 const original=Object.getOwnPropertyDescriptor(browser,'make');
 const source=require('node:fs').readFileSync(require.resolve('./mouse-631-smoke-helpers.cjs'),'utf8');
 const start=source.indexOf(' async function open('),end=source.indexOf('\n async function setLayout(',start);
 assert.ok(start>=0&&end>start);
 const open=new Function('scope','const {app,browser,bank,created,until,preparePage,observeFixtureLoad}=scope;return ('+source.slice(start,end).trim()+');')({
  app,browser,bank:{active:'owned-room'},created,observeFixtureLoad,
  until:async(check,label,ms)=>{assert.equal(ms,15000);assert.equal(label,'HTTP page 1 loads');if(!await check())throw failure;return true;},
  preparePage:()=>assert.fail('This diagnostic test ends before page preparation')
 });
 const diagnostics={requests:()=>({requests:2,finished:1,aborted:1,status:200}),emit:row=>{if(emitFailure)throw Error('Owned diagnostic output failure');events.push(row);}};
 const stopped=()=>{
  assert.deepEqual(Object.getOwnPropertyDescriptor(browser,'make'),original);
  assert.deepEqual(app.listeners('web-contents-created'),[unrelated]);
  assert.deepEqual(wc.listeners('did-fail-load'),[unrelated]);
  for(const name of ['did-start-loading','did-stop-loading','did-navigate','preload-error','render-process-gone']){
   assert.equal(wc.listenerCount(name),0,name);assert.equal(foreign.listenerCount(name),0,name);
  }
 };
 return{open,diagnostics,events,failure,url,created,browser,app,wc,native,stopped};
}

test('owned load diagnostic records the actual failed predicate and an error emitted inside browser.command, preserving failure and cleanup',async()=>{
 const f=loadFixture();await assert.rejects(f.open(f.url,1,{prepare:false,diagnostics:f.diagnostics}),error=>error===f.failure);
 const report=f.events.at(-1);assert.equal(report.phase,'failed');assert.equal(report.loading,false);assert.equal(report.errorPresent,true);
 assert.equal(report.errorCode,'ERR_CONNECTION_REFUSED');assert.equal(report.urlMatches,true);
 assert.equal(report.webContentsId,17);assert.equal(report.resultMatchesCreated,true);assert.equal(report.samePage,true);
 assert.equal(report.creationEventObserved,true);
 assert.equal(report.failedLoad.code,-102);assert.equal(report.failedLoad.errorCode,'ERR_CONNECTION_REFUSED');
 assert.deepEqual(report.http,{requests:2,finished:1,aborted:1,status:200});assert.equal(report.preloadError,null);
 assert.equal(f.created.length,1);f.stopped();
});

test('owned load snapshot falls back to the exact returned contents when its creation event is missed or its session was unavailable',async()=>{
 for(const creationEvent of ['missed','session-unavailable']){
  const f=loadFixture({creationEvent});
  await assert.rejects(f.open(f.url,1,{prepare:false,diagnostics:f.diagnostics}),error=>error===f.failure);
  const report=f.events.at(-1);
  assert.equal(report.contentsObserved,true);assert.equal(report.creationEventObserved,false);assert.equal(report.webContentsId,17);
  assert.equal(report.resultMatchesCreated,true);assert.equal(report.sameContents,true);assert.equal(report.samePage,true);
  assert.equal(report.loading,false);assert.equal(report.errorPresent,true);assert.equal(report.errorCode,'ERR_CONNECTION_REFUSED');
  assert.equal(report.nativeLoading,false);assert.equal(report.urlMatches,true);
  assert.deepEqual(report.events,[]);assert.equal(report.failedLoad,null);assert.equal(report.preloadError,null);
  assert.doesNotMatch(JSON.stringify(f.events),/foreign secret|private-file|999/);f.stopped();
 }
});

test('owned load diagnostic distinguishes pending load and wrong URL without changing the exact 15 second predicate',async()=>{
 for(const options of [{loading:true,error:''},{error:'',currentURL:'https://private.invalid/secret?token=private-token'}]){
  const f=loadFixture(options);await assert.rejects(f.open(f.url,1,{prepare:false,diagnostics:f.diagnostics}),error=>error===f.failure);
  const report=f.events.at(-1);assert.equal(report.loading,!!options.loading);assert.equal(report.errorPresent,false);
  assert.equal(report.urlMatches,!options.currentURL);assert.equal(report.nativeLoading,!!options.loading);
  assert.doesNotMatch(JSON.stringify(f.events),/private-token|private\.invalid/);f.stopped();
 }
});

test('owned load diagnostic remains default-off and its optional output cannot mask a command failure',async()=>{
 const off=loadFixture();await assert.rejects(off.open(off.url,1,{prepare:false}),error=>error===off.failure);
 assert.deepEqual(off.events,[]);off.stopped();
 const failing=loadFixture({failCommand:true,emitFailure:true});
 await assert.rejects(failing.open(failing.url,1,{prepare:false,diagnostics:failing.diagnostics}),error=>error===failing.failure);
 assert.equal(failing.created.length,0);failing.stopped();
});

test('owned load diagnostic preserves a successful open and cleans up every temporary observer',async()=>{
 const f=loadFixture({error:''}),record=await f.open(f.url,1,{prepare:false,diagnostics:f.diagnostics});
 assert.equal(record.page,f.browser.tabs.get(record.id));assert.equal(f.events.at(-1).phase,'loaded');
 assert.equal(f.events.at(-1).nativeMainFrameLoading,false);assert.equal(f.events.at(-1).urlMatches,true);f.stopped();
});

test('owned load diagnostic caps events and counters, redacts native faults, and keeps captured contents after view destruction',()=>{
 const f=loadFixture({error:''}),events=[];
 const observed=observeFixtureLoad({app:f.app,browser:f.browser,url:f.url,index:1,
  requests:()=>({requests:100000,finished:100000,aborted:-9,status:9999,secret:'private-token'}),emit:row=>events.push(row)});
 try{
  const page=f.browser.make(f.url,f.browser.project,false);observed.bind(page);
  for(let i=0;i<40;i++)f.wc.emit('did-start-navigation',{},'https://private.invalid/?token=private-token',false,true);
  f.wc.emit('preload-error',{},'/private/file/path',Object.assign(Error('private-token'),{code:'ERR_FAILED'}));
  f.wc.emit('render-process-gone',{}, {reason:'crashed',exitCode:9,private:'private-token'});
  f.native.dead=true;page.view.webContents=null;f.wc.emit('destroyed');observed.report('failed');
  const report=events.at(-1),serialized=JSON.stringify(report);
  assert.equal(report.events.length,16);assert.equal(report.destroyed,true);assert.equal(report.webContentsId,17);assert.equal(report.sameContents,false);
  assert.deepEqual(report.preloadError,{errorCode:'ERR_FAILED',name:'Error'});assert.deepEqual(report.rendererGone,{reason:'crashed',exitCode:9});
  assert.deepEqual(report.http,{requests:99,finished:99,aborted:0,status:null});
  assert.ok(serialized.length<6000);assert.doesNotMatch(serialized,/private-token|private\.invalid|private\/file|foreign secret/);
 }finally{observed.stop();observed.stop();}
 f.stopped();
});

test('owned load diagnostic rejects non-fixture URLs before installing observers',()=>{
 for(const url of ['https://127.0.0.1:8123/page/1/','http://example.invalid:8123/page/1/','http://127.0.0.1:8123/page/1/?secret=x']){
  const f=loadFixture();assert.throws(()=>observeFixtureLoad({app:f.app,browser:f.browser,url,index:1}),assert.AssertionError);f.stopped();
 }
});

test('fixture HTTP receipt observes a real owned response finishing and separately records an aborted response',async t=>{
 const http=require('node:http'),{once,EventEmitter}=require('node:events'),receipt={};
 const server=http.createServer((_req,res)=>{recordFixtureResponse(receipt,res);res.writeHead(200);res.end('Owned fixture response');});
 t.after(()=>server.listening?closeFixtureServer(server):undefined);server.listen(0,'127.0.0.1');await once(server,'listening');
 await new Promise((resolve,reject)=>http.get({hostname:'127.0.0.1',port:server.address().port,path:'/page/1/'},res=>{res.resume();res.on('end',resolve);res.on('error',reject);}).on('error',reject));
 assert.deepEqual(receipt,{requests:1,finished:1,status:200});
 const aborted={},response=new EventEmitter();recordFixtureResponse(aborted,response);response.emit('close');response.emit('close');
 assert.deepEqual(aborted,{requests:1,aborted:1});
});
