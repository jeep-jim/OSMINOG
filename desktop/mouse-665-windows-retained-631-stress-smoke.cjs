'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const http=require('node:http');
const {createHash}=require('node:crypto');
const {types}=require('node:util');
const {createMotionTrace,MARKER_PREFIX}=require('./mouse-smoke-trace.cjs');
const distribution=values=>{const sorted=values.slice().sort((a,b)=>a-b);return{count:values.length,min:sorted[0]??0,p50:sorted[Math.floor((sorted.length-1)*.5)]??0,p95:sorted[Math.floor((sorted.length-1)*.95)]??0,max:sorted.at(-1)??0};};

// Observe the existing motion clock and capture calls without requesting a
// frame or changing the post-animation preview refresh.
function noraMotionEvidence(){
 const value=MouseTest.desktopUI.motion.diagnostics(),current=value.current;
 const pick=event=>event?Object.fromEntries(['event','to','generation','performanceNow','clock'].map(key=>[key,event[key]])):null;
 return{enabled:value.enabled,generation:current.generation,goal:current.goal,phase:current.phase,clock:current.clock,
  request:pick(value.events.findLast(event=>event.event==='request'&&event.to===1&&event.generation===current.generation)),
  complete:pick(value.events.findLast(event=>event.event==='complete'&&event.to===1&&event.generation===current.generation))};
}
function noraCaptureClock(){const performanceBefore=performance.now(),wallAt=Date.now(),performanceAfter=performance.now();return{wallAt,performanceBefore,performanceAfter,timeOrigin:performance.timeOrigin};}
async function observeNoraRenderer(read,clock=noraCaptureClock){
 const start=clock(),value=await read();return{value,observation:{start,end:clock()}};
}
function assertNoraNativeGeometry(native,total){
 const rectangle=value=>value&&['x','y','width','height'].every(key=>Number.isFinite(value[key]))&&value.width>0&&value.height>0;
 assert.ok(rectangle(native.viewBounds));assert.ok(native.parentBounds===null||rectangle(native.parentBounds));
 const view=native.viewBounds,parent=native.parentBounds,actual={x:view.x+(parent?.x||0),y:view.y+(parent?.y||0),width:view.width,height:view.height};
 assert.deepEqual(native.actualBounds,actual);
 for(const key of ['visible','parentVisible','cachedVisible','attached'])assert.equal(typeof native[key],'boolean');
 if(parent===null)assert.equal(native.parentVisible,true);
 if(native.neverPlaced===true){
  assert.equal(total,50);assert.ok(Number.isSafeInteger(native.index)&&native.index>=20&&native.index<50);
  assert.equal(native.bounds,null);assert.equal(parent,null);assert.equal(native.visible,false);assert.equal(native.cachedVisible,false);
 }else{assert.equal(native.neverPlaced,undefined);assert.deepEqual(native.bounds,actual,'Placed page retains its exact model geometry');}
}
function noraNativeState(fixture,record,neverPlacedIds){
 const page=record.page;
 if(page.bounds!==undefined)return fixture.nativeState(record);
 // Only the additional stage50 pages were never offered to setLayout(first4).
 // Browser.make leaves their actual hidden View at its original native bounds;
 // no model bounds exist until a real layout selects that same page.
 assert.ok(neverPlacedIds.has(record.id)&&record.index>=20&&record.index<50);
 assert.equal(page.layoutSignature,undefined);assert.equal(page.captureGeometry,undefined);assert.equal(page.clipView,undefined);
 const viewBounds=page.view.getBounds(),visible=page.view.getVisible();
 assert.equal(visible,false);assert.equal(page.visible,false);
 const native={tabId:page.id,index:record.index,desk:fixture.bank.members[page.id],webContentsId:page.view.webContents.id,
  bounds:null,viewBounds,parentBounds:null,actualBounds:{...viewBounds},visible,parentVisible:true,
  cachedVisible:false,attached:fixture.win.contentView.children.includes(page.view),neverPlaced:true};
 assertNoraNativeGeometry(native,50);return native;
}
function createNoraCaptureLedger(count,clock=noraCaptureClock){
 let active;
 const freeze=value=>{if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;};
 return{
  begin(owner){assert.equal(active,undefined);active={schema:1,source:'actual guest WebContents.capturePage',limit:64,records:[],dropped:0,requests:[],droppedRequests:0,...owner,countBefore:count(),start:clock(),closed:false};return active;},
  request(event,marker){
   if(!active)return null;const received=clock();if(active.requests.length===active.limit){active.droppedRequests++;return null;}
   let renderer=null;try{const encoded=JSON.stringify(marker);if(encoded&&encoded.length<=4096)renderer=JSON.parse(encoded);}catch{}
   const frame=event?.senderFrame,context=freeze({schema:1,source:'actual mouse:desktops previews IPC',sequence:active.requests.length+1,pid:active.pid,
    senderWebContentsId:event?.sender?.id??null,senderMainFrame:!!frame&&frame===event?.sender?.mainFrame,
    frame:{processId:frame?.processId??null,routingId:frame?.routingId??null},received,renderer});
   active.requests.push(context);return context;
  },
  reference(context){return active&&context&&active.requests[context.sequence-1]===context?context.sequence:null;},
  record(read){if(!active)return;if(active.records.length===active.limit){active.dropped++;return;}active.records.push({sequence:active.records.length+1,clock:clock(),...read()});},
  end(){if(!active)return;active.countAfter=count();active.end=clock();active.closed=true;const value=active;active=undefined;return value;}
 };
}
function assertNoraCapturePhase(nora,stage,facts){
 const ledger=nora.captureLedger,before=nora.beforeMotion,opened=nora.opened.ui.motionEvidence,remained=nora.remained.ui.motionEvidence,request=opened.request,complete=opened.complete;
 const integer=(value,min=0)=>Number.isSafeInteger(value)&&value>=min;
 const clock=(value,anchor)=>{assert.ok(value&&integer(value.wallAt,1)&&['performanceBefore','performanceAfter','timeOrigin'].every(key=>Number.isFinite(value[key]))&&value.timeOrigin>0&&value.performanceBefore>=0&&value.performanceAfter>=value.performanceBefore&&value.performanceAfter-value.performanceBefore<=5,'Bounded paired actual Nora clock');if(anchor){assert.equal(value.timeOrigin,anchor.timeOrigin);assert.ok(value.performanceBefore>=anchor.performanceAfter);assert.ok(Math.max(anchor.wallAt-anchor.performanceAfter,value.wallAt-value.performanceAfter)-Math.min(anchor.wallAt+1-anchor.performanceBefore,value.wallAt+1-value.performanceBefore)<=5,'Nora clock stays bound to its observed anchor');}return value;};
 assert.equal(ledger.schema,1);assert.equal(ledger.source,'actual guest WebContents.capturePage');assert.equal(ledger.limit,64);assert.ok(ledger.records.length<=64);
 assert.ok(integer(facts.pid,1)&&integer(facts.shellWebContentsId,1));assert.equal(ledger.pid,facts.pid);assert.equal(ledger.shellWebContentsId,facts.shellWebContentsId);assert.equal(ledger.stage,stage.ownedPageCount);
 assert.ok(integer(ledger.countBefore)&&integer(ledger.countAfter)&&integer(nora.captureCalls));assert.equal(ledger.countBefore,stage.countsBefore.capturePage);assert.equal(nora.captureCalls,stage.counts.capturePage);
 assert.equal(ledger.closed,true);assert.equal(ledger.dropped,0);assert.equal(ledger.countAfter-ledger.countBefore,ledger.records.length);assert.equal(nora.captureCalls,ledger.records.length);
 assert.equal(before.enabled,true);assert.equal(opened.enabled,true);assert.equal(remained.enabled,true);assert.equal(opened.phase,'open');assert.equal(remained.phase,'open');
 assert.ok(integer(before.generation)&&integer(opened.generation,1)&&integer(remained.generation,1));assert.equal(before.goal,0);assert.equal(opened.goal,1);assert.equal(remained.goal,1);
 assert.ok(request&&complete&&request.event==='request'&&complete.event==='complete'&&request.to===1&&complete.to===1);
 assert.ok(complete.generation>before.generation);assert.equal(request.generation,complete.generation);assert.equal(opened.generation,complete.generation);assert.equal(remained.generation,complete.generation);
 assert.deepEqual(remained.request,request);assert.deepEqual(remained.complete,complete);
 const start=clock(ledger.start),end=clock(ledger.end,start),first=clock(before.clock),requested=clock(request.clock,first),completed=clock(complete.clock,first),last=clock(opened.clock,first),settled=clock(remained.clock,first);
 assert.ok(Number.isFinite(stage.startedAt)&&Number.isFinite(stage.elapsedMs)&&stage.startedAt<=start.performanceBefore&&end.performanceAfter<=stage.startedAt+stage.elapsedMs);
 assert.equal(request.performanceNow,requested.performanceBefore);assert.equal(complete.performanceNow,completed.performanceBefore);
 assert.ok(requested.performanceAfter<=completed.performanceBefore&&completed.performanceAfter<=last.performanceBefore&&last.performanceBefore<=settled.performanceBefore);
 // Main and renderer Date.now readings can have different epoch offsets.
 // Bind the existing awaited reads to their actual main-process interval;
 // retain each process's paired-clock integrity without a cross-clock slack.
 const readInterval=(value,anchor)=>{const readStart=clock(value?.start,anchor),readEnd=clock(value?.end,readStart);return{start:readStart,end:readEnd};};
 const beforeRead=readInterval(nora.beforeObservation);clock(start,beforeRead.end);
 const openedRead=readInterval(nora.opened.observation,start),remainedRead=readInterval(nora.remained.observation,openedRead.end);clock(end,remainedRead.end);
 assert.ok(stage.startedAt<=beforeRead.start.performanceBefore);
 assert.ok(Array.isArray(ledger.requests)&&ledger.requests.length>=1&&ledger.requests.length<=ledger.limit);assert.equal(ledger.droppedRequests,0);
 assert.ok(facts.shellFrame&&integer(facts.shellFrame.processId,1)&&integer(facts.shellFrame.routingId));
 let previousRequest=start;
 for(const [index,receipt]of ledger.requests.entries()){
  assert.equal(receipt.schema,1);assert.equal(receipt.source,'actual mouse:desktops previews IPC');assert.equal(receipt.sequence,index+1);assert.equal(receipt.pid,facts.pid);
  assert.equal(receipt.senderWebContentsId,facts.shellWebContentsId);assert.equal(receipt.senderMainFrame,true);assert.deepEqual(receipt.frame,facts.shellFrame);
  const received=clock(receipt.received,previousRequest);assert.ok(received.performanceAfter<=end.performanceBefore);previousRequest=received;
  const marker=receipt.renderer;assert.ok(marker&&marker.schema===1&&marker.enabled===true);assert.deepEqual(marker.request,request);assert.deepEqual(marker.complete,complete);
  const sent=marker.current;assert.ok(sent&&sent.generation===complete.generation&&sent.goal===1&&sent.phase==='open');const sentClock=clock(sent.clock,first);
  assert.equal(sent.performanceNow,sentClock.performanceBefore);assert.ok(completed.performanceAfter<=sentClock.performanceBefore&&sentClock.performanceAfter<=settled.performanceBefore,'The same renderer sent this preview after completion and before its settled observation');
 }
 for(const native of nora.nativeBefore){const page=stage.beforePages.find(value=>value.id===native.tabId);assert.ok(page&&integer(native.webContentsId,1)&&integer(native.index));for(const key of ['webContentsId','index','desk'])assert.equal(native[key],page[key]);assertNoraNativeGeometry(native,stage.ownedPageCount);}
 let previous=start;
 for(const [index,row]of ledger.records.entries()){
  const observed=clock(row.clock,start);assert.equal(row.sequence,index+1);assert.ok(previous.performanceAfter<=observed.performanceBefore&&observed.performanceAfter<=end.performanceBefore&&observed.wallAt<=end.wallAt+2);previous=observed;
  const native=nora.nativeBefore.find(value=>value.tabId===row.native.tabId);assert.ok(native);assert.deepEqual(row.native,native);
  for(const key of ['visible','parentVisible','cachedVisible','attached'])assert.equal(native[key],true);assert.equal(row.activeDesk,native.desk);assert.equal(row.previewPending,true);
  assert.deepEqual(row.capture,{argumentCount:2,rectangleUndefined:true,optionKeys:['stayAwake','stayHidden'],stayHidden:true,stayAwake:false});
  const observation=row.previewObservation;assert.ok(observation&&integer(observation.requestSequence,1));assert.equal(observation.tabId,native.tabId);assert.equal(observation.webContentsId,native.webContentsId);
  const receipt=ledger.requests[observation.requestSequence-1];assert.ok(receipt&&receipt.sequence===observation.requestSequence);
  assert.ok(receipt.received.performanceAfter<=observed.performanceBefore,'The original preview request was received before this native capture');
 }
}

// Optional diagnostics for synchronous main-process calls in the existing
// measured switch only. Parent spans include their children: do not sum them.
// These times do not measure renderer DOM work or isolate IPC queue latency.
function createSwitchTimings(now=()=>performance.now()){
 let active=null,parentId=null;
 // Outer command promises are independent of the synchronous native stack.
 // A settlement callback observes completion; it cannot identify native calls
 // across await. Closed windows keep late promises pending and never mutate.
 function settled(scope,row,outcome){try{if(scope.layoutCommands.closed)return;row.settledAt=now();row.outcome=outcome;}catch{}}
 return{
  begin(stage,switchSequence){if(active)active.layoutCommands.closed=true;parentId=null;return active={schema:1,clock:'main.performance.now',stage,switchSequence,calls:[],layoutCommands:{limit:32,records:[],dropped:0,closed:false}};},
  end(endedAt){if(active){active.endedAt=endedAt;active.layoutCommands.closed=true;}active=null;parentId=null;},
  stop(){if(active)active.layoutCommands.closed=true;active=null;parentId=null;},
  command(original,receiver,args){
   const scope=active;if(!scope||args[0]!=='layout')return original.apply(receiver,args);
   let row;
   try{const commands=scope.layoutCommands;if(commands.records.length<commands.limit){row={id:commands.records.length+1,enteredAt:now(),outcome:'pending'};commands.records.push(row);}else commands.dropped++;}catch{row=null;}
   let result;
   try{result=original.apply(receiver,args);}catch(error){if(row)settled(scope,row,'threw');throw error;}
   if(row)try{
    if(types.isPromise(result))void Promise.prototype.then.call(result,()=>settled(scope,row,'fulfilled'),()=>settled(scope,row,'rejected'));
    else settled(scope,row,'returned');
   }catch{}
   return result;
  },
  call(method,original,receiver,args,pageIndex,describe){
   if(!active)return original.apply(receiver,args);
   const calls=active.calls,parent=parentId,row={id:calls.length+1,parentId:parent,method};
   if(pageIndex!==undefined)row.pageIndex=pageIndex;
   if(describe)try{row.context=describe();}catch(error){row.contextError=String(error?.message||error).slice(0,256);}
   calls.push(row);parentId=row.id;row.startedAt=now();
   try{return original.apply(receiver,args);}
   catch(error){row.threw=true;throw error;}
   finally{row.elapsedMs=now()-row.startedAt;parentId=parent;}
  }
 };
}

// The caller supplies the existing 25 ms sample: no new timer or clock read.
function recordMainLoopTick(diagnostics,previousAt,at,gapMs){
 try{if(diagnostics.samples.length<diagnostics.limit)diagnostics.samples.push({previousAt,at,gapMs});else diagnostics.dropped++;}catch{}
}

// A separate diagnostic artifact for the five existing Mac20 switches. Reuse
// the bounded/sanitized transport; its stream is never embedded in the 8 MiB raw.
function createStressTimeline(debug,{platform=process.platform,identity,makeTrace=createMotionTrace}={}){
 const enabled=platform==='darwin',receipt={file:'mouse-631-stage20-timeline.json',stage:20,switchCount:5,markerPrefix:MARKER_PREFIX+'stress20.',started:false,complete:false,errors:[]};
 let trace,startPromise,stopPromise;
 const note=(stage,error)=>{if(receipt.errors.length<4)receipt.errors.push({stage,message:String(error?.message||error).replace(/\b(?:https?|file|data):\S+/gi,'[redacted]').slice(0,240)});};
 return{enabled,receipt,
  start(){if(startPromise)return startPromise;return startPromise=(async()=>{
   if(!enabled||stopPromise)return false;
   try{receipt.identity=identity();trace=makeTrace(debug,{file:receipt.file,versions:receipt.identity});await trace.start();receipt.started=trace.active===true;return receipt.started;}
   catch(error){note('start',error);return false;}
  })();},
  stop(reason){if(stopPromise)return stopPromise;return stopPromise=(async()=>{
   if(!enabled)return receipt;if(startPromise)await startPromise;
   if(trace)try{
    const {mouseMotionTrace:meta,traceEvents}=await trace.stop(reason);for(const key of ['complete','reason','dataLossOccurred','bytes','eventCount','droppedEvents','limitedEvents','limits'])receipt[key]=meta[key];for(const error of meta.errors||[])note(error.stage,error.message);
    receipt.switchAnchors=Array.from({length:5},(_,index)=>{const sequence=index+1,name=receipt.markerPrefix+sequence+'.switch.';return{sequence,begin:traceEvents.filter(event=>event.pid===receipt.identity.shellPid&&event.name===name+'begin'&&event.cat?.split(',').includes('blink.user_timing')).length,end:traceEvents.filter(event=>event.pid===receipt.identity.shellPid&&event.name===name+'end'&&event.cat?.split(',').includes('blink.user_timing')).length};});
    receipt.allSwitchAnchorsRetained=receipt.switchAnchors.every(row=>row.begin===1&&row.end===1);
   }catch(error){receipt.complete=false;note('stop',error);}
   return receipt;
  })();}
 };
}

// Serialized into the existing installed-renderer monitor. These optional
// observations use its existing callbacks and never request another frame.
function rendererMonitorInPage(start,timelinePrefix=''){
 if(start){
  const diagnostics={schema:1,clock:'renderer.performance.now',frameTimeSource:'requestAnimationFrame callback timestamp',frameIntervals:[],droppedFrameIntervals:0,longAnimationFrames:{supported:false,observeError:null,entries:[],truncated:{frames:0,scripts:0,strings:0}}};
  const s=globalThis.__mouse631Frames={running:true,count:0,gaps:[],max:0,longTasks:[],diagnostics};let last;
  // Only real switch hooks can start a trace. Old installed builds without the
  // hooks leave it absent. No payloads, URLs, frame requests or geometry reads.
  const phases=new Set(['switch.begin','switch.select','switch.selected','switch.end','state.begin','state.queue','state.reject','state.same','state.changed','state.end','render.begin','render.end','side.begin','side.end','layout.begin','layout.progress','layout.snapped','layout.hidden','layout.rounded','layout.geometry','layout.native.ack','layout.flash.begin','layout.flash.end','layout.end','request.schedule','request.sliding','request.queued','request.raf','request.timer','present.raf1','present.raf2','locale.begin','locale.end']);
  let activeTrace=null,lastTrace=null,traceSequence=0;
  s.switchTrace={
   record(phase,frameTime){
    if(!s.running||!globalThis.MouseNative?.test||!phases.has(phase))return;
    if(phase==='switch.begin'){activeTrace={schema:1,clock:'renderer.performance.now',sequence:++traceSequence,limit:512,records:[],dropped:0,closed:false};if(timelinePrefix){activeTrace.timelineMarkers=[];activeTrace.timelineMarkerErrors=0;}lastTrace=null;}
    if(!activeTrace)return;const trace=activeTrace;
    try{
     const now=trace.records.length<512||phase==='switch.end'?performance.now():null;
     if(phase==='switch.begin')trace.startedAt=now;
     if(trace.records.length<512){const row={phase,at:now};if((phase==='present.raf1'||phase==='present.raf2')&&Number.isFinite(frameTime)){row.frameTime=frameTime;row.callbackNow=now;}trace.records.push(row);}else trace.dropped++;
     if(timelinePrefix&&(phase==='switch.begin'||phase==='switch.end')){
      const name=timelinePrefix+trace.sequence+'.'+phase;
      try{const mark=performance.mark(name);if(Number.isFinite(mark?.startTime))trace.timelineMarkers.push({name,startTime:mark.startTime});else trace.timelineMarkerErrors++;}
      catch{trace.timelineMarkerErrors++;}finally{try{performance.clearMarks(name);}catch{}}
     }
     if(phase==='switch.end'){trace.endedAt=now;trace.closed=true;}
    }finally{if(phase==='switch.end'){lastTrace=trace;activeTrace=null;}}
   },
   snapshot(){return activeTrace||lastTrace;},
   stop(){const trace=activeTrace||lastTrace;activeTrace=null;return trace;}
  };
  const tick=t=>{
   if(!s.running)return;
   if(last!==undefined){
    const gap=t-last;s.gaps.push(gap);if(s.gaps.length>4096)s.gaps.shift();s.max=Math.max(s.max,gap);
    const row={startTime:last,endTime:t,duration:gap};
    if(diagnostics.frameIntervals.length<4096)diagnostics.frameIntervals.push(row);
    else{diagnostics.frameIntervals[4095]=row;diagnostics.droppedFrameIntervals++;}
   }
   last=t;s.count++;s.raf=requestAnimationFrame(tick);
  };
  s.raf=requestAnimationFrame(tick);
  s.observer=new PerformanceObserver(list=>{for(const task of list.getEntries()){s.longTasks.push({startTime:task.startTime,duration:task.duration});if(s.longTasks.length>128)s.longTasks.shift();}});
  s.observer.observe({type:'longtask',buffered:false});
  // Two fully populated stages must fit the existing 8 MiB raw-report reader,
  // including pretty JSON, six-byte escaped UTF-16 units and legacy evidence.
  const maxLoafFrames=64,maxLoafScripts=8,maxLoafText=64;
  const loaf=diagnostics.longAnimationFrames,number=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
  loaf.textTruncation={strategy:'head+ellipsis+tail',maxUTF16Units:maxLoafText};
  const text=value=>{if(typeof value!=='string')return null;if(value.length<=maxLoafText)return value;loaf.truncated.strings++;const head=Math.floor((maxLoafText-1)/2);return value.slice(0,head)+'…'+value.slice(-(maxLoafText-1-head));};
  const record=entries=>{
   try{for(const entry of entries){
    const row={};for(const key of ['startTime','duration','renderStart','styleAndLayoutStart','blockingDuration'])row[key]=number(entry[key]);
    const scripts=entry.scripts,amount=Number.isSafeInteger(scripts?.length)&&scripts.length>=0?scripts.length:0;row.scripts=[];loaf.truncated.scripts+=Math.max(0,amount-maxLoafScripts);
    for(let i=0;i<Math.min(amount,maxLoafScripts);i++){
     const script=scripts[i],value={};
     for(const key of ['startTime','duration','executionStart','forcedStyleAndLayoutDuration','sourceCharPosition'])value[key]=number(script[key]);
     for(const key of ['invokerType','invoker','sourceURL','sourceFunctionName','windowAttribution'])value[key]=text(script[key]);
     row.scripts.push(value);
    }
    if(loaf.entries.length<maxLoafFrames)loaf.entries.push(row);else{loaf.entries[maxLoafFrames-1]=row;loaf.truncated.frames++;}
   }}catch(error){loaf.observeError=String(error?.message||error).slice(0,512);}
  };
  try{
   loaf.supported=Array.isArray(PerformanceObserver.supportedEntryTypes)&&PerformanceObserver.supportedEntryTypes.includes('long-animation-frame');
   if(loaf.supported){s.loafObserver=new PerformanceObserver(list=>record(list.getEntries()));s.loafObserver.observe({type:'long-animation-frame',buffered:false});s.recordLoaf=record;}
  }catch(error){loaf.observeError=String(error?.message||error).slice(0,512);try{s.loafObserver?.disconnect();}catch{}s.loafObserver=null;}
  return true;
 }
 const s=globalThis.__mouse631Frames;s.running=false;cancelAnimationFrame(s.raf);s.observer.disconnect();
 if(s.loafObserver){
  try{s.recordLoaf(s.loafObserver.takeRecords());}catch(error){s.diagnostics.longAnimationFrames.observeError=String(error?.message||error).slice(0,512);}
  finally{try{s.loafObserver.disconnect();}catch(error){s.diagnostics.longAnimationFrames.observeError=String(error?.message||error).slice(0,512);}}
 }
 const switchTrace=s.switchTrace?.stop();
 return{frames:s.count,gaps:s.gaps,maxGapMs:s.max,longTasks:s.longTasks,diagnostics:s.diagnostics,...(switchTrace?{switchTrace}:{})};
}

module.exports=async ctx=>{
 const {createFixture,pageHTML,bounded,sleep}=require('./mouse-631-smoke-helpers.cjs');
 const facts={version:ctx.app.getVersion(),platform:process.platform,arch:process.arch,pid:process.pid,source:'installed native pages and local HTTP streams',budgetMs:200000,stages:[],captures:[],renderFailures:[],restored:false,ok:false,baselineComparison:{performed:false,reason:'This process records candidate timings only. The separate mouse-636-performance.json binds both installed runs and compares their raw workloads.'}};
 const save=()=>fs.writeFile('mouse-631-stress.json',JSON.stringify(facts,null,2)+'\n');
 let fixture,server,verificationError,cleanupError,currentStage='setup',operation='setup',interval,frameMonitorStarted=false,motionDebug,motionAttached=false,stageTimeline;
 const requests=[],streams=new Map(),restorers=[],captureCalls=[],counts={capturePage:0,getVisible:0,setVisible:0,setBounds:0,nativeCorners:0,state:0},mainGaps=[];
 const switchTimings=createSwitchTimings();
 const noraCaptures=createNoraCaptureLedger(()=>counts.capturePage);
 let lastTick=performance.now(),liveNora=false;
 function wrap(object,name,wrapper){const original=object[name];assert.equal(typeof original,'function',name+' is callable');object[name]=wrapper(original);restorers.push(()=>{object[name]=original;});}
 function instrument(record){
  const wc=record.page.view.webContents;
  wrap(wc,'capturePage',original=>function(...args){counts.capturePage++;noraCaptures.record(()=>{const previews=fixture.browser.mouseDesktops.previews,observation=previews.captureObservation;return{native:fixture.nativeState(record),activeDesk:fixture.bank.active,previewPending:previews.pending.has(record.id),previewObservation:{requestSequence:noraCaptures.reference(observation?.context),tabId:observation?.tabId??null,webContentsId:observation?.webContentsId??null},capture:{argumentCount:args.length,rectangleUndefined:args[0]===undefined,optionKeys:Object.keys(args[1]||{}).sort(),stayHidden:args[1]?.stayHidden,stayAwake:args[1]?.stayAwake}};});return original.apply(this,args);});
  for(const name of ['getVisible','setVisible','setBounds'])wrap(record.page.view,name,original=>function(...args){counts[name]++;return switchTimings.call(name,original,this,args,record.index);});
  const failure=(_event,details)=>facts.renderFailures.push({tabId:record.id,index:record.index,event:'render-process-gone',details,stage:currentStage});wc.on('render-process-gone',failure);restorers.push(()=>wc.removeListener('render-process-gone',failure));
 }
 async function readAll(records){return Promise.all(records.map(record=>fixture.identity(record)));}
 async function progressUI(){
  return fixture.js(`(()=>{const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};return{desk:MouseTest.model.desktopId,panes:[...document.querySelectorAll('.pane')].map(p=>{const dock=p.querySelector('.mouse-pane-progress');return{pane:p.dataset.pane,tabId:MouseTest.model.slots[p.dataset.pane]||'',header:rect(p.querySelector('.pane-head')),slot:rect(p.querySelector('.page-slot')),dock:dock?{hidden:dock.hidden,bounds:rect(dock)}:null,pills:dock?[...dock.querySelectorAll('.mouse-progress-pill')].filter(e=>!dock.hidden&&!e.hidden&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0).map(e=>({id:e.dataset.progressId,taskId:e.dataset.taskId,tabId:e.dataset.tabId,desk:e.dataset.desk,phase:e.dataset.phase,kind:e.dataset.kind,indeterminate:e.dataset.indeterminate,value:e.querySelector('.mouse-progress-value').textContent,bounds:rect(e)})):[]};})};})()`);
 }
 async function switchProgress(total,owner,running,visible,entry){
  const state=await fixture.js('MouseNative.progress("state")'),ui=await progressUI();
  entry.progress={streamId:owner.id,state,ui};
  assert.equal(ui.desk,owner.desk);assert.equal(state.tasks.length,5,'Exactly the five real HTTP stream tasks remain running');
  for(const stream of running){const found=state.tasks.filter(task=>task.tabId===stream.tabId&&task.taskId==='stream-'+stream.id);assert.equal(found.length,1);assert.equal(found[0].phase,'running');assert.equal(found[0].desk,stream.desk);}
  assert.deepEqual(ui.panes.map(p=>p.tabId).sort(),visible.map(record=>record.id).sort());
  const pills=ui.panes.flatMap(pane=>pane.pills.map(pill=>({pane,pill}))),regions=[];
  assert.equal(pills.length,total===20?1:0,'Only a visible stream owner may display its task pill');
  if(total===20){
   const {pane,pill}=pills[0],task=state.tasks.find(task=>task.tabId===owner.tabId&&task.taskId==='stream-'+owner.id),native=fixture.nativeState(visible.find(record=>record.id===owner.tabId));
   assert.equal(pane.tabId,owner.tabId);assert.equal(pill.tabId,owner.tabId);assert.equal(pill.id,task.id);assert.equal(pill.taskId,task.taskId);assert.equal(pill.desk,owner.desk);assert.equal(pill.phase,'running');assert.equal(pill.indeterminate,'true');assert.equal(pill.value,'…');
   assert.equal(pane.dock.hidden,false);const box=pill.bounds,dock=pane.dock.bounds;
   assert.ok(box.width>0&&box.height>0&&box.x>=dock.x&&box.y>=dock.y&&box.x+box.width<=dock.x+dock.width&&box.y+box.height<=dock.y+dock.height,'The complete task pill belongs to its actual dock');
   assert.ok(Math.abs(dock.y-(pane.header.y+pane.header.height))<=1&&Math.abs(pane.slot.y-(dock.y+dock.height))<=1,'The task dock is between its own address row and page');
   assert.ok(Math.abs(native.bounds.y-pane.slot.y)<=1&&native.bounds.y>=box.y+box.height-1,'The actual native page cannot cover its task pill');
   regions.push({label:'Actual running HTTP stream task '+owner.id,bounds:box});
  }
  return{evidence:{streamId:owner.id,state,ui},regions};
 }
 async function rendererMonitor(start,timeline=false){
  if(start){await fixture.js(`(${rendererMonitorInPage.toString()})(true,${JSON.stringify(timeline?MARKER_PREFIX+'stress20.':'')})`);frameMonitorStarted=true;return;}
  const result=await fixture.js(`(${rendererMonitorInPage.toString()})(false)`);frameMonitorStarted=false;result.gapDistribution=distribution(result.gaps);return result;
 }
 async function startStream(record,id){
  await fixture.pageJS(record,`void mouse631Stream(${JSON.stringify(id)});true`);
  await fixture.until(async()=>{const state=await fixture.pageJS(record,'mouse631.stream');return state&&state.chunks.length>=2&&!state.error;},'actual HTTP stream '+id+' begins');
  return{id,tabId:record.id,index:record.index,desk:record.desk,before:await fixture.pageJS(record,'mouse631.stream')};
 }
 async function finishStreams(records){
  const expected=[];
  for(const record of records){const stream=streams.get(record.id);assert.ok(stream&&!stream.closed);clearInterval(stream.timer);stream.done=true;stream.res.end(JSON.stringify({done:true,count:stream.values.length})+'\n');expected.push({id:record.id,requestCount:stream.requests,values:stream.values.slice(),sentAt:stream.sentAt.slice(),digest:createHash('sha256').update(stream.values.join('\n')).digest('hex')});}
  const result=[];
  for(let i=0;i<records.length;i++){
   const owner=fixture.created.find(page=>page.id===records[i].tabId);let actual;
   await fixture.until(async()=>{actual=await fixture.pageJS(owner,'mouse631.stream');return actual.done||actual.error;},'background HTTP stream '+records[i].id+' completes',10000);
   assert.equal(actual.error,null);assert.equal(actual.done,true);assert.equal(actual.requests,1);assert.deepEqual(actual.chunks,expected[i].values);assert.ok(actual.chunks.length>records[i].before.chunks.length);
   assert.equal(createHash('sha256').update(actual.chunks.join('\n')).digest('hex'),expected[i].digest);
   result.push({...records[i],server:expected[i],after:actual});
  }
  return result;
 }
 try{
  fixture=await createFixture(ctx,'stress',facts.budgetMs);
  // The inherited accessibility preference may intentionally bypass a slide.
  // Keep the predecessor accessibility preference and real stream workload; 65 Nora uses live native pages.
  facts.motionMedia={before:await fixture.js('matchMedia("(prefers-reduced-motion:reduce)").matches')};
  motionDebug=fixture.win.webContents.debugger;assert.equal(motionDebug.isAttached(),false);motionDebug.attach('1.3');motionAttached=true;
  await bounded(motionDebug.sendCommand('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]}),3000,'Enable stress fixture motion');
  facts.motionMedia.normal=await fixture.js('matchMedia("(prefers-reduced-motion:reduce)").matches');assert.equal(facts.motionMedia.normal,false);
  const {browser,win,bank}=fixture,desks=bank.items.map(item=>item.id);assert.equal(desks.length,5);facts.desks=desks;facts.shellWebContentsId=win.webContents.id;facts.shellFrame={processId:win.webContents.mainFrame.processId,routingId:win.webContents.mainFrame.routingId};
  server=http.createServer((req,res)=>{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname==='/favicon.ico'){res.writeHead(204);res.end();return;}
   const page=url.pathname.match(/^\/page\/(\d+)\/$/);
   if(page){requests.push({path:url.pathname,index:Number(page[1]),at:performance.now(),stage:currentStage});res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(pageHTML(Number(page[1])));return;}
   const stream=url.pathname.match(/^\/stream\/([a-z0-9-]+)$/);
   if(stream){
    const id=stream[1];if(streams.has(id)){streams.get(id).requests++;res.writeHead(409);res.end('No stream restart');return;}
    res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store'});res.flushHeaders();
    const state={id,res,requests:1,values:[],sentAt:[],timer:null,done:false,closed:false};streams.set(id,state);
    const send=()=>{const value=id+'-chunk-'+state.values.length+'-данные';state.values.push(value);state.sentAt.push({at:performance.now(),activeDesk:bank.active,noraLive:liveNora,noraHeld:!!browser.mouseSurfaceHold});res.write(JSON.stringify({value})+'\n');};send();state.timer=setInterval(send,200);res.on('close',()=>{state.closed=true;clearInterval(state.timer);});return;
   }
   res.writeHead(404);res.end();
  });await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
  const surfaces=browser.mouseDesktops.surfaces,previews=browser.mouseDesktops.previews;surfaces.enableDiagnostics();previews.enableDiagnostics({observeRequest:(event,marker)=>noraCaptures.request(event,marker)});
  wrap(surfaces,'capture',original=>async function(...args){const start=performance.now(),stage=currentStage,kind=operation;let result,error;try{result=await original.apply(this,args);return result;}catch(reason){error=String(reason.message);throw reason;}finally{captureCalls.push({stage,operation:kind,args:structuredClone(args),startedAt:start,elapsedMs:performance.now()-start,error:error||null,diagnostics:surfaces.diagnostics()});}});
  wrap(browser,'state',original=>function(...args){counts.state++;return switchTimings.call('browser.state',original,this,args);});
  wrap(browser,'layout',original=>function(...args){return switchTimings.call('browser.layout',original,this,args,undefined,()=>({activeDesk:bank.active,requestedPanelIds:Array.isArray(args[0])?args[0].slice(0,100).map(panel=>typeof panel?.id==='string'?panel.id:''):[]}));});
  wrap(browser,'command',original=>function(...args){return switchTimings.command(original,this,args);});
  if(browser.mouseCornerMask)wrap(browser,'mouseCornerMask',original=>function(...args){counts.nativeCorners++;return switchTimings.call('nativeCorners',original,this,args);});
  const shellGone=(_event,details)=>facts.renderFailures.push({event:'shell-render-process-gone',details,stage:currentStage});win.webContents.on('render-process-gone',shellGone);restorers.push(()=>win.webContents.removeListener('render-process-gone',shellGone));
  const groups=desks.map(()=>[]);let nextIndex=0;
  for(let d=0;d<5;d++){
   await fixture.switchDesk(desks[d]);const indices=Array.from({length:4},()=>nextIndex++);
   const added=await Promise.all(indices.map(index=>fixture.open(base+'/page/'+index+'/',index)));for(const record of added)instrument(record);groups[d].push(...added);await fixture.setLayout(groups[d].slice(0,4));
  }
  for(const [target,switchCount]of [[20,5],[50,10]]){
   if(target===50){currentStage='setup50';for(let d=0;d<5;d++){await fixture.switchDesk(desks[d]);const indices=Array.from({length:6},()=>nextIndex++);const added=await Promise.all(indices.map(index=>fixture.open(base+'/page/'+index+'/',index)));for(const record of added)instrument(record);groups[d].push(...added);await fixture.setLayout(groups[d].slice(0,4));}}
   currentStage=String(target);operation='prepare';await fixture.switchDesk(desks[0]);
   const owned=fixture.created.slice().sort((a,b)=>a.index-b.index);assert.equal(owned.length,target);assert.equal(new Set(owned.map(record=>record.page.view.webContents.id)).size,target);
   assert.ok(owned.every(record=>!record.page.view.webContents.isDestroyed()));
   const row={ownedPageCount:target,totalBrowserPages:browser.tabs.size,deskCount:5,pagesPerDesk:groups.map(group=>group.length),switchCount,switches:[],beforePages:await readAll(owned),layoutCallsBefore:browser.mouseLayoutCalls||0,countsBefore:{...counts},previewsBefore:previews.diagnostics(),memoryBefore:process.memoryUsage(),processesBefore:ctx.app.getAppMetrics(),startedAt:performance.now()};facts.stages.push(row);await save();
   await Promise.all(owned.map(record=>fixture.pageJS(record,`mouse631.metadataTicks=0;mouse631.metadataTimer=setInterval(()=>{document.title='Mouse631 page ${record.index} · '+(++mouse631.metadataTicks);},250);true`)));
   const running=[];for(let d=0;d<5;d++)running.push(await startStream(groups[d][target===20?0:4],'stage'+target+'-desk'+d));
   row.streamsBefore=running;let timeline=false;
   if(target===20&&process.platform==='darwin'){stageTimeline=createStressTimeline(motionDebug,{identity:()=>({mouse:ctx.app.getVersion(),platform:process.platform,arch:process.arch,mainPid:process.pid,shellPid:win.webContents.getOSProcessId(),stage:20,switchCount:5,...Object.fromEntries(['electron','chrome','node','v8'].map(key=>[key,process.versions[key]]))})});row.nativeTimeline=stageTimeline.receipt;timeline=await stageTimeline.start();}
   await rendererMonitor(true,timeline);row.mainEventLoopDiagnostics={schema:1,clock:'main.performance.now',limit:512,samples:[],dropped:0};mainGaps.length=0;lastTick=performance.now();interval=setInterval(()=>{const now=performance.now(),gapMs=now-lastTick;mainGaps.push(gapMs);recordMainLoopTick(row.mainEventLoopDiagnostics,lastTick,now,gapMs);lastTick=now;},25);
   for(let n=0;n<switchCount;n++){
    const d=(n+1)%5,id=desks[d],callsBefore=captureCalls.length,countsBefore={...counts},layoutBefore=browser.mouseLayoutCalls||0,mainCallTimings=switchTimings.begin(target,n+1),start=performance.now();operation='switch-'+n;mainCallTimings.startedAt=start;
    let elapsedMs;
    try{await fixture.switchDesk(id);elapsedMs=performance.now()-start;}
    catch(error){row.failedSwitchMainCallTimings=mainCallTimings;throw error;}
    finally{switchTimings.end(elapsedMs===undefined?performance.now():start+elapsedMs);}
    assert.ok(elapsedMs<12000);
    const observed=await fixture.js('({slide:structuredClone(MouseDesktopSlide.last),rendererTrace:globalThis.__mouse631Frames?.switchTrace?.snapshot()})'),slide=observed.slide;assert.equal(slide.phase,'complete');
    if(Number(ctx.app.getVersion().split('.')[2])>=36){assert.equal(slide.strategy,'live');assert.equal(slide.presented,true);assert.equal(slide.snapshotCaptures,0);assert.equal(slide.animated,false);assert.equal(slide.decoded,false);assert.equal(captureCalls.length,callsBefore);assert.equal(counts.capturePage,countsBefore.capturePage,'A normal switch performs no native image readback');}
    else{assert.equal(slide.animated,true);assert.equal(slide.decoded,true);}
    const visible=groups[d].slice(0,4),entry={sequence:n+1,from:desks[n%5],to:id,elapsedMs,slide,mainCallTimings,counts:Object.fromEntries(Object.keys(counts).map(key=>[key,counts[key]-countsBefore[key]])),layoutCalls:(browser.mouseLayoutCalls||0)-layoutBefore,surfaceCalls:captureCalls.slice(callsBefore),visiblePageIds:visible.map(record=>record.id)};row.switches.push(entry);
    if(observed.rendererTrace)entry.rendererTrace=observed.rendererTrace;
    const progress=await switchProgress(target,running[d],running,visible,entry);
    entry.capture=await fixture.captureContent('mouse-631-stress-'+target+'-switch-'+(n+1)+'.png',visible,{shellRegions:progress.regions});facts.captures.push(entry.capture.filename);await save();
   }
   operation='nora';const neverPlacedIds=new Set(target===50?groups.flatMap(group=>group.slice(4).map(record=>record.id)):[]),readNative=()=>owned.map(record=>noraNativeState(fixture,record,neverPlacedIds));
   const nativeBeforeNora=readNative(),capturesBeforeNora=counts.capturePage,surfaceCallsBeforeNora=captureCalls.length;
   const nora=row.nora={presentation:'live-overlay',nativeBefore:nativeBeforeNora},beforeNora=await observeNoraRenderer(()=>fixture.js('('+noraMotionEvidence.toString()+')()'));
   nora.beforeMotion=beforeNora.value;nora.beforeObservation=beforeNora.observation;
   nora.captureLedger=noraCaptures.begin({stage:target,pid:process.pid,shellWebContentsId:win.webContents.id});
   await fixture.js('MouseTest.desktopUI.open()');await fixture.until(()=>fixture.js('MouseTest.desktopUI.isOpen&&MouseTest.desktopUI.usesLivePages&&MouseTest.desktopUI.presentation==="live-overlay"&&!MouseTest.desktopUI.holdsNative&&!MouseTest.desktopUI.isPreparing&&MouseTest.desktopUI.motion.isSettled'),'Nora opens over unchanged live background streams');
   const readNora=async()=>{const at=performance.now(),read=await observeNoraRenderer(()=>fixture.js('({open:MouseTest.desktopUI.isOpen,presentation:MouseTest.desktopUI.presentation,usesLivePages:MouseTest.desktopUI.usesLivePages,holdsNative:MouseTest.desktopUI.holdsNative,motion:document.querySelector("#desktop-tray").dataset.motion,snapshotCount:document.querySelectorAll(".mouse-floating-snapshot").length,motionEvidence:('+noraMotionEvidence.toString()+')()})'));return{at,ui:read.value,observation:read.observation,native:readNative(),shellLast:win.contentView.children.at(-1)===win.mouseShellView,held:!!browser.mouseSurfaceHold};};
   const opened=nora.opened=await readNora();assert.deepEqual(opened.native,nativeBeforeNora);assert.equal(opened.shellLast,true);assert.equal(opened.held,false);assert.equal(opened.ui.snapshotCount,0);liveNora=true;
   const noraBefore=nora.before=await Promise.all(running.map(stream=>fixture.pageJS(owned.find(record=>record.id===stream.tabId),'mouse631.stream.chunks.length')));await sleep(650);
   const noraAfter=nora.after=await Promise.all(running.map(stream=>fixture.pageJS(owned.find(record=>record.id===stream.tabId),'mouse631.stream.chunks.length')));assert.ok(noraAfter.every((value,i)=>value>noraBefore[i]),'Every HTTP consumer advances while Nora displays the live native pages');
   const remained=nora.remained=await readNora();noraCaptures.end();nora.captureCalls=counts.capturePage-capturesBeforeNora;nora.surfaceCalls=captureCalls.slice(surfaceCallsBeforeNora);
   assert.deepEqual(remained.native,nativeBeforeNora);assert.equal(remained.shellLast,true);assert.equal(remained.held,false);assertNoraCapturePhase(nora,{...row,counts:{capturePage:counts.capturePage-row.countsBefore.capturePage},elapsedMs:performance.now()-row.startedAt},facts);assert.equal(captureCalls.length,surfaceCallsBeforeNora);
   liveNora=false;await fixture.js('MouseTest.desktopUI.close({immediate:true})');await fixture.until(()=>fixture.js('!MouseTest.desktopUI.isOpen&&!MouseTest.desktopUI.holdsNative'),'Nora restores the original native page ordering');row.nora.restored=readNative();assert.deepEqual(row.nora.restored,nativeBeforeNora);
   row.afterNoraCapture=await fixture.captureContent('mouse-631-stress-'+target+'-after-nora.png',groups[0].slice(0,4));facts.captures.push(row.afterNoraCapture.filename);
   operation='complete-streams';row.streams=await finishStreams(running);
   row.afterPages=await readAll(owned);for(let i=0;i<row.beforePages.length;i++)fixture.assertIdentity(row.beforePages[i],row.afterPages[i]);
   assert.equal(facts.renderFailures.length,0,'No guest or shell renderer was replaced or crashed');
   clearInterval(interval);interval=null;row.mainEventLoopSamplesMs=mainGaps.slice();row.mainEventLoop=distribution(mainGaps);const {diagnostics,switchTrace,...renderer}=await rendererMonitor(false);row.renderer=renderer;row.rendererDiagnostics=diagnostics;assert.ok(row.renderer.frames>=2,'The real shell renderer continued presenting frames');
   row.layoutCalls=(browser.mouseLayoutCalls||0)-row.layoutCallsBefore;row.counts=Object.fromEntries(Object.keys(counts).map(key=>[key,counts[key]-row.countsBefore[key]]));row.previewsAfter=previews.diagnostics();row.surfaces=surfaces.diagnostics();row.memoryAfter=process.memoryUsage();row.processesAfter=ctx.app.getAppMetrics();row.elapsedMs=performance.now()-row.startedAt;row.switchLatencyMs=distribution(row.switches.map(item=>item.elapsedMs));
   row.metadata=await Promise.all(owned.map(record=>fixture.pageJS(record,'clearInterval(mouse631.metadataTimer);({index:mouse631.index,updates:mouse631.metadataTicks})')));assert.ok(row.metadata.every(item=>item.updates>0),'Every live page produced real title metadata');
   row.requests=requests.filter(request=>owned.some(record=>record.index===request.index));for(const record of owned)assert.equal(row.requests.filter(request=>request.index===record.index).length,1,'Each live document was loaded exactly once');
   if(target===20&&stageTimeline)await stageTimeline.stop('stage20-complete');
   await save();
  }
  facts.surfaceCalls=captureCalls;facts.elapsedMs=performance.now()-fixture.started;
 }catch(error){verificationError=error;noraCaptures.end();facts.error={message:error.message,stack:error.stack};if(error.capture)facts.failureCapture=error.capture;facts.surfaceCalls=captureCalls;await save();}
 finally{
  switchTimings.stop();
  clearInterval(interval);for(const stream of streams.values()){clearInterval(stream.timer);if(!stream.res.writableEnded)stream.res.end();}
  if(frameMonitorStarted&&fixture)await rendererMonitor(false).then(result=>{if(result.switchTrace)facts.lastSwitchRendererTrace=result.switchTrace;}).catch(error=>{facts.rendererCleanupError=error.message;});
  if(stageTimeline)await stageTimeline.stop(verificationError?'verification-error':'cleanup');
  for(const restore of restorers.reverse())try{restore();}catch(error){facts.wrapperCleanupError=error.message;}
  if(fixture)try{facts.cleanup=await bounded(fixture.cleanup(),22000,'stress cleanup');facts.restored=true;}catch(error){cleanupError=error;facts.cleanupError={message:error.message,stack:error.stack};}
  if(motionAttached)try{
   try{await bounded(motionDebug.sendCommand('Emulation.setEmulatedMedia',{media:'',features:[]}),3000,'Restore stress fixture motion');}finally{motionDebug.detach();motionAttached=false;}
   facts.motionMedia.restored=await fixture.js('matchMedia("(prefers-reduced-motion:reduce)").matches');assert.equal(facts.motionMedia.restored,facts.motionMedia.before,'Stress fixture restores the inherited motion preference');
  }catch(error){cleanupError??=error;facts.motionCleanupError={message:error.message,stack:error.stack};}
  if(server){server.closeAllConnections();await bounded(new Promise(resolve=>server.close(resolve)),2000,'fixture HTTP shutdown').catch(error=>{cleanupError??=error;facts.serverCleanupError=error.message;});}
  facts.ok=!verificationError&&!cleanupError&&facts.restored;await save();
 }
 if(verificationError)throw verificationError;if(cleanupError)throw cleanupError;
 console.log('MOUSE_631_FIFTY_TABS_FIVE_DESKTOPS_NATIVE_PASS');return facts;
};
module.exports.noraCaptureFixtures={noraMotionEvidence,observeNoraRenderer,noraNativeState,assertNoraNativeGeometry,createNoraCaptureLedger,assertNoraCapturePhase};
