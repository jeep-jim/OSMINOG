from pathlib import Path
import hashlib

root=Path('/tmp/mouse65-windows-four-direction-proof')
p=root/'desktop/mouse-665-windows-gesture-smoke.cjs'
original=p.read_text()
assert hashlib.sha256(p.read_bytes()).hexdigest()=='40285f563a33e5aa446a8e638307c8f09a6d7a4f8f7b0a26aeadb3ada521943c'
new=r"""function singleGridCase(inputDirection){
 assert.ok(['left','right','up','down'].includes(inputDirection),'Only the four supported input directions are proof cases');
 const axis=['up','down'].includes(inputDirection)?'y':'x',surface=axis==='x'?'page':'control',direction=['left','down'].includes(inputDirection)?'left':'right';
 return{inputDirection,axis,surface,direction,index:direction==='left'?0:1};
}
function readSingleGridControl(point,webContentsId){
 const element=document.querySelector('#desktops-button'),r=element?.getBoundingClientRect(),hit=document.elementFromPoint(point.x,point.y),style=element&&getComputedStyle(element);
 return{at:Date.now(),source:'actual shell DOM hit test',selector:'#desktops-button',webContentsId,timeOrigin:performance.timeOrigin,
  point:{x:point.x,y:point.y},bounds:r?{x:r.x,y:r.y,width:r.width,height:r.height}:null,enabled:!!element&&!element.disabled,
  visible:!!r&&r.width>0&&r.height>0&&style.display!=='none'&&style.visibility==='visible'&&Number(style.opacity)>0,
  hitOwned:!!element&&(hit===element||element.contains(hit))};
}
function assertSingleGridTarget(row,target,native,controlOwner,control){
 assert.deepEqual(target.contentBounds,native.content);assert.equal(native.shellLast,true);assert.equal(native.shellVisible,true);
 if(row.surface==='page'){
  const selected=native.pages.find(page=>page.tabId===row.classicTabId);
  assert.ok(selected?.visible&&selected.parentVisible&&selected.cachedVisible&&selected.attached);assert.equal(target.selector,'#gesture-pad');assert.equal(target.tabId,row.classicTabId);assert.equal(selected.webContentsId,target.webContentsId);
  assert.deepEqual(target.viewOffset,selected.actualBounds,'Each native post uses its actual current Page view');
 }else{
  assert.equal(row.surface,'control');assert.equal(target.selector,'#desktops-button');assert.equal(target.tabId,null);assert.equal(target.webContentsId,controlOwner.webContentsId);assert.deepEqual(target.viewOffset,{x:0,y:0});
  assert.equal(control.source,'actual shell DOM hit test');assert.equal(control.selector,target.selector);assert.equal(control.webContentsId,controlOwner.webContentsId);assert.equal(control.timeOrigin,controlOwner.timeOrigin);assert.deepEqual(control.point,target.clientPoint);
  assert.equal(control.enabled,true);assert.equal(control.visible,true);assert.equal(control.hitOwned,true);const b=control.bounds;
  assert.ok(b&&[b.x,b.y,b.width,b.height].every(Number.isFinite)&&b.width>0&&b.height>0);
  assert.ok(target.clientPoint.x>=b.x&&target.clientPoint.x<b.x+b.width&&target.clientPoint.y>=b.y&&target.clientPoint.y<b.y+b.height,'The native control point must remain inside its fresh actual button');
 }
}
function assertSingleGridRequest(row,requests){
 const spec=singleGridCase(row.inputDirection);for(const key of ['axis','surface','direction'])assert.equal(row[key],spec[key]);
 assert.equal(requests.length,1,'Exactly one actual main-process return request owns this stream');const {packet}=requests[0];
 assert.ok(typeof packet.id==='string'&&packet.id);assert.equal(packet.source,'trusted-wheel');assert.equal(packet.surface,row.surface);assert.equal(packet.direction,row.direction);
 assert.equal(packet.from,row.originRoom);assert.equal(packet.to,row.originRoom);assert.equal(packet.returnToGrid,true);assert.equal(packet.classicTabId,row.classicTabId);assert.equal(packet.tabId,row.surface==='page'?row.classicTabId:'');
 assert.equal(packet.gesture.direction,row.direction);assert.equal(packet.gesture.axis,row.axis);assert.ok(packet.gesture.count>=(row.axis==='x'?2:1)&&packet.gesture.distance>=(row.axis==='x'?HORIZONTAL_THRESHOLD:CONTROL_THRESHOLD));
 return packet;
}
function assertSingleGridInputStage(row,post,stage){
 const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),classic=same(post.preInput.native.pages,row.before.native.pages),grid=same(post.preInput.native.pages,row.baseline.native.pages);
 assert.ok(classic||grid,'Input uses the measured classic or saved-grid layout');assert.ok(stage.posts!==0||classic,'The first tested input starts in one actual native view');assert.ok(!stage.grid||grid,'A returned native grid cannot become classic again in this stream');
 stage.grid=stage.grid||grid;stage.posts++;
}
function assertSingleGridInputPartition(facts){
 const inputs=facts.nativeInputs,proof=facts.singleViewReturns,gesture=facts.pageGesture,nora=facts.nora,wheel=facts.noraWheel;
 const partition=facts.inputPartition={schema:1,begin:0,singleViewEnd:proof.inputEnd,legacyBegin:gesture.inputBegin,end:inputs.length,rows:[],complete:false};let next=0;
 const take=(label,index,value)=>{partition.rows.push({label,index});assert.equal(index,next,'Every native input belongs to the exact contiguous scenario partition');assert.equal(inputs[index],value,'The scenario must retain its original posted input object');next++;};
 assert.equal(proof.inputBegin,0);assert.deepEqual(proof.cases.map(row=>row.inputDirection),['left','right','up','down']);
 for(const row of proof.cases){
  take(row.inputDirection+':calibration',row.calibration.inputIndex,inputs[row.calibration.inputIndex]);
  for(const [index,post]of row.posts.entries())take(row.inputDirection+':post:'+index,post.index,inputs[post.index]);
 }
 assert.equal(proof.inputEnd,next);assert.equal(gesture.inputBegin,next);
 const suffix=[['page:calibration',gesture.calibrationInput],['page:first',gesture.small],...gesture.cadence.map((value,index)=>['page:cadence:'+index,value]),
  ['nora:open',nora.click],['nora:close',nora.close],['nora-wheel:open',wheel.open],['nora-wheel:calibration',wheel.calibrationInput],['nora-wheel:input',wheel.input],['nora-wheel:close',wheel.close],
  ['lock:wheel',facts.lock.input],['privacy:open',facts.privacy.open]];
 for(const [label,value]of suffix)take(label,next,value);
 assert.equal(next,inputs.length,'No extra native input may be hidden before, between or after the existing scenarios');assert.ok(inputs.length<=300);partition.complete=true;return partition;
}
async function singleGridProof({facts,fixture,win,browser,records,rooms,focus,target,scroll,save}){
 const {js,pageJS,until,frame,bank}=fixture,references=new Map([...browser.tabs].map(([id,page])=>[id,{page,wc:page.view.webContents}]));
 const proof=facts.singleViewReturns={schema:1,scope:{platform:facts.platform,version:facts.version,pid:facts.pid,shellWebContentsId:win.webContents.id},phaseSource:'wheel-quiet',physicalReleaseObserved:false,quietMs:QUIET_MS,inputBegin:facts.nativeInputs.length,before:{},cases:[],complete:false};
 assert.equal(proof.inputBegin,0);observeSingleGridNative(browser,bank,records,references,proof.before);proof.before.sequence=0;assertSingleGridNative(null,proof.before);let previousNative=proof.before,sequence=0;
 const observe=value=>{observeSingleGridNative(browser,bank,records,references,value);value.sequence=++sequence;assertSingleGridNative(previousNative,value);previousNative=value;return value;};
 const capture=async value=>{
  value.startedAt=Date.now();value.retention={};observe(value.retention);value.native=singleGridNativeState(win,records,bank);value.pages=[];
  await Promise.all(records.map(async(record,index)=>{value.pages[index]={...await fixture.identity(record),viewport:await pageJS(record,'({width:innerWidth,height:innerHeight})')};}));
  value.ui=await js('('+readUI.toString()+')()');value.completedAt=Date.now();value.retentionAfter={};observe(value.retentionAfter);assert.equal(value.retentionAfter.activeRoom,value.ui.desktop);return value;
 };
 const samePages=(before,after)=>{assert.equal(after.length,8);before.forEach((value,index)=>fixture.assertIdentity(value,after[index]));};
 proof.controlOwner=await js('({webContentsId:'+win.webContents.id+',identity:'+JSON.stringify('shell:'+win.webContents.id)+',timeOrigin:performance.timeOrigin})');
 await js("window.__mouse665ReturnWheels=[];window.__mouse665ReturnListener=e=>{if(e.target.closest?.('#desktops-button'))__mouse665ReturnWheels.push({at:Date.now(),trusted:e.isTrusted,deltaX:e.deltaX,deltaY:e.deltaY,deltaMode:e.deltaMode,target:'desktops-button',clientX:e.clientX,clientY:e.clientY});};addEventListener('wheel',__mouse665ReturnListener)");
 try{
 for(const inputDirection of ['left','right','up','down']){
  const {axis,surface,direction,index}=singleGridCase(inputDirection),originRoom=rooms[index],record=records[index*4],row={inputDirection,axis,surface,direction,originRoom,adjacentRoom:rooms[1-index],classicTabId:record.id,startedAt:Date.now(),stage:'prepare',calibration:{},baseline:{},entry:{},before:{},posts:[],requestsStart:facts.swipeRequests.length,complete:false};proof.cases.push(row);
  const selectedRecord=surface==='page'?record:undefined,evaluate=surface==='page'?source=>pageJS(record,source):js,eventArray=surface==='page'?'mouse665Wheels':'__mouse665ReturnWheels',owner=surface==='page'?{id:record.id,webContentsId:record.page.view.webContents.id}: {...proof.controlOwner,id:null},selector=surface==='page'?'#gesture-pad':'#desktops-button',eventTarget=surface==='page'?'gesture-pad':'desktops-button';
  const eventRead=async start=>({...await evaluate('({at:Date.now(),identity:'+(surface==='page'?'mouse631.identity':JSON.stringify(owner.identity))+',timeOrigin:performance.timeOrigin,start:'+start+',count:'+eventArray+'.length,events:'+eventArray+'.slice('+start+')})'),tabId:owner.id,webContentsId:owner.webContentsId});
  const preInput=async value=>{
   value.at=Date.now();value.native=singleGridNativeState(win,records,bank);value.retention={};observe(value.retention);
   if(surface==='control')value.control=await js('('+readSingleGridControl.toString()+')('+JSON.stringify(value.target.clientPoint)+','+win.webContents.id+')');
   assertSingleGridTarget(row,value.target,value.native,proof.controlOwner,value.control);
  };
  await fixture.switchDesk(originRoom);await frame();await focus(selectedRecord);
  let cursor=await evaluate(eventArray+'.length');row.calibration.beforeCount=cursor;row.calibration.target=await target(selector,selectedRecord);row.calibration.inputIndex=facts.nativeInputs.length;row.calibration.preInput={target:row.calibration.target};await preInput(row.calibration.preInput);
  await scroll(row.calibration.target,axis==='x'?2:0,axis==='y'?2:0);await until(async()=>{row.calibration.ack=await eventRead(cursor);return row.calibration.ack.events.length>0;},'trusted single-view wheel calibration');
  const calibration=row.calibration.ack.events,deltaKey=axis==='x'?'deltaX':'deltaY',otherDelta=axis==='x'?'deltaY':'deltaX';assert.equal(calibration.length,1);assert.equal(calibration[0].trusted,true);assert.equal(calibration[0].target,eventTarget);assert.ok(Number.isFinite(calibration[0][deltaKey])&&calibration[0][deltaKey]!==0);assert.equal(calibration[0][otherDelta],0);cursor++;
  await until(async()=>{row.calibration.quiet=await js('('+readUI.toString()+')()');return row.calibration.quiet.at-calibration[0].at>QUIET_MS&&row.calibration.quiet.hud.hidden;},'calibration quiet before actual classic entry');
  const scale=calibration[0].deltaMode===1?16:calibration[0].deltaMode===2?Math.max(120,Math.min(800,await evaluate('innerHeight'))):1,units=Math.max(1,Math.ceil(12/(Math.abs(calibration[0][deltaKey])*scale/2))),delta=(direction==='left'?1:-1)*Math.sign(calibration[0][deltaKey])*units;assert.ok(units<=1200);
  await js('MouseFlush()');await capture(row.baseline);assertSingleGridRoom(row.baseline.ui,row.baseline.ui,'');assertSingleGridViews(row.baseline.native,records.slice(index*4,index*4+4).map(record=>record.id));
  row.stage='classic-entry';row.entry.requestedAt=Date.now();row.entry.shown=await js('MouseTest.showClassic('+JSON.stringify(record.id)+')');assert.equal(row.entry.shown,true);
  // The actual renderer IPC acknowledges the classic context before any input.
  row.entry.context={startedAt:Date.now()};row.entry.context.accepted=await js('MouseTest.desktopUI.gesture.sync()');row.entry.context.completedAt=Date.now();assert.equal(row.entry.context.accepted,true);
  await until(()=>{row.entry.native=singleGridNativeState(win,records,bank);return row.entry.native.pages.filter(page=>page.visible&&page.parentVisible&&page.cachedVisible&&page.attached).map(page=>page.tabId).join()===record.id;},'one actual native classic view');
  await frame();await focus(row.surface==='control'?undefined:record);await capture(row.before);assertSingleGridRoom(row.baseline.ui,row.before.ui,record.id);assertSingleGridViews(row.before.native,[record.id]);samePages(row.baseline.pages,row.before.pages);
  row.requestsStart=facts.swipeRequests.length;row.stage='native-stream';let returned=null,returnedError=null,tail=0,firstTailAt=0,lastEventAt=0;const inputStage={posts:0,grid:false};
  await until(async()=>{
   assert.ok(row.posts.length<48&&facts.nativeInputs.length<300,'The additional ordinary wheel stream stays bounded');
   const post={index:facts.nativeInputs.length,target:null,ack:null,state:null,retention:{}};row.posts.push(post);
   observe(post.retention);assert.equal(post.retention.activeRoom,originRoom);post.target=await target(selector,selectedRecord);
   post.preInput={target:post.target};await preInput(post.preInput);assertSingleGridInputStage(row,post,inputStage);
   await scroll(post.target,axis==='x'?delta:0,axis==='y'?delta:0);
   await until(async()=>{post.ack=await eventRead(cursor);return post.ack.events.length>0;},'actual trusted single-view wheel delivery');
   assert.equal(post.ack.events.length,1);const event=post.ack.events[0];cursor++;assert.equal(event.trusted,true);assert.equal(event.target,eventTarget);assert.ok((direction==='left'?1:-1)*event[deltaKey]>0&&event[otherDelta]===0);
   assert.ok(event.at>=facts.nativeInputs[post.index].at&&event.at<=post.ack.at);assert.equal(post.ack.identity,surface==='page'?row.before.pages[index*4].identity:proof.controlOwner.identity);assert.equal(post.ack.timeOrigin,surface==='page'?row.before.pages[index*4].timeOrigin:row.before.ui.timeOrigin);
   if(surface==='control')for(const [key,pointKey]of [['clientX','x'],['clientY','y']])assert.ok(Number.isFinite(event[key])&&Math.abs(event[key]-post.target.clientPoint[pointKey])<=2);
   if(lastEventAt)assert.ok(event.at>=lastEventAt&&event.at-lastEventAt<=QUIET_MS,'No gap may turn the tail into a fresh gesture');lastEventAt=event.at;
   post.state=await js('('+readUI.toString()+')()');post.native=singleGridNativeState(win,records,bank);post.bankActive=bank.active;post.requestsEnd=facts.swipeRequests.length;
   if(JSON.stringify(post.native.pages)===JSON.stringify(row.baseline.native.pages))inputStage.grid=true;
   assert.equal(post.state.desktop,originRoom);assert.equal(post.bankActive,originRoom);assert.ok(['',record.id].includes(post.state.room.classicTabId));assertSingleGridRoom(row.baseline.ui,post.state,post.state.room.classicTabId);
   if(post.state.gesture.lastResult?.returnedToGrid===true&&post.state.gesture.lastResult?.id!==row.before.ui.gesture.lastResult?.id&&!returned&&JSON.stringify(post.native.pages)===JSON.stringify(row.baseline.native.pages)){
    row.returned={};returned=capture(row.returned).then(()=>{row.returned.complete=true;}).catch(error=>{returnedError=error;});
   }
   if(returnedError)throw returnedError;
   if(row.returned?.complete&&event.at>=row.returned.ui.at){
    assertSingleGridRoom(row.baseline.ui,post.state,'');assertSingleGridViews(post.native,records.slice(index*4,index*4+4).map(record=>record.id));
    assert.deepEqual(post.native.pages,row.baseline.native.pages);post.afterReturn=true;if(!firstTailAt)firstTailAt=event.at;tail++;
   }
   return tail>=8&&event.at-firstTailAt>=QUIET_MS*2;
  },'four-direction same-room native return and continuing wheel tail');
  await returned;if(returnedError)throw returnedError;row.streamStoppedAt=Date.now();row.stage='quiet';row.requestsEnd=facts.swipeRequests.length;
  row.request=assertSingleGridRequest(row,facts.swipeRequests.slice(row.requestsStart,row.requestsEnd));assert.equal(row.returned.ui.gesture.lastResult.id,row.request.id);assert.equal(row.returned.ui.gesture.lastResult.returnedToGrid,true);assert.equal(row.returned.ui.gesture.lastResult.completed,false);
  assertSingleGridRoom(row.baseline.ui,row.returned.ui,'');assertSingleGridViews(row.returned.native,records.slice(index*4,index*4+4).map(record=>record.id));assert.deepEqual(row.returned.native.pages,row.baseline.native.pages);samePages(row.baseline.pages,row.returned.pages);row.baseline.pages.forEach((page,index)=>assert.deepEqual(row.returned.pages[index].viewport,page.viewport));
  row.quiet={};await until(async()=>{row.quiet.ack=await eventRead(cursor);row.quiet.observedAt=Date.now();return row.quiet.ack.at-lastEventAt>=QUIET_MS;},'actual wheel-quiet after the last trusted event');assert.deepEqual(row.quiet.ack.events,[]);
  row.after={};await capture(row.after);assertSingleGridRoom(row.baseline.ui,row.after.ui,'');assertSingleGridViews(row.after.native,records.slice(index*4,index*4+4).map(record=>record.id));assert.deepEqual(row.after.native.pages,row.baseline.native.pages);samePages(row.baseline.pages,row.after.pages);row.baseline.pages.forEach((page,index)=>assert.deepEqual(row.after.pages[index].viewport,page.viewport));
  assert.equal(facts.swipeRequests.length,row.requestsEnd,'Quiet cannot dispatch a delayed adjacent-room switch');assert.equal(row.after.ui.gesture.lastResult.id,row.request.id);assert.equal(row.after.ui.gesture.lastResult.returnedToGrid,true);
  row.stage='complete';row.complete=true;row.completedAt=Date.now();await save();
 }
 proof.after={};observe(proof.after);await fixture.switchDesk(rooms[0]);await frame();
 // Preserve every new row before clearing the old page diagnostic observer.
 proof.observerReset=await pageJS(records[0],'(()=>{const before=mouse665Wheels.length,at=Date.now();mouse665Wheels.length=0;return{at,before,after:mouse665Wheels.length}})()');proof.observerReset.tabId=records[0].id;
 assert.equal(proof.observerReset.before,proof.cases[0].quiet.ack.count);assert.equal(proof.observerReset.after,0);proof.inputEnd=facts.nativeInputs.length;proof.complete=true;proof.completedAt=Date.now();
 }finally{
  proof.controlObserverRemoved=await js("(()=>{removeEventListener('wheel',window.__mouse665ReturnListener);delete window.__mouse665ReturnListener;return true;})()");assert.equal(proof.controlObserverRemoved,true);
 }
}
"""
a=original.index('function assertSingleGridRequest(');b=original.index('function observeOpening(',a)
s=original[:a]+new+original[b:]
def once(old,new):
 global s
 assert s.count(old)==1,old
 s=s.replace(old,new)
once('const {QUIET_MS,HORIZONTAL_THRESHOLD}=','const {QUIET_MS,HORIZONTAL_THRESHOLD,CONTROL_THRESHOLD}=')
once('const gesture=facts.pageGesture={before:await snapshot(),','const gesture=facts.pageGesture={inputBegin:facts.nativeInputs.length,before:await snapshot(),')
once("const clearPoint=await target('#gesture-pad',records[0]);await scroll(clearPoint,sign*units,0);","const clearPoint=await target('#gesture-pad',records[0]);facts.lock={inputIndex:facts.nativeInputs.length};facts.lock.input=await scroll(clearPoint,sign*units,0);")
once("facts.lock={before:await snapshot(),source:'Electron powerMonitor lock-screen notification dispatch'};","facts.lock.before=await snapshot();facts.lock.source='Electron powerMonitor lock-screen notification dispatch';")
once("assert.ok(ctx.privateMode);await click('#desktops-button');","assert.ok(ctx.privateMode);facts.privacy={inputIndex:facts.nativeInputs.length};facts.privacy.open=await click('#desktops-button');")
once("facts.privacy={before:await snapshot()};","facts.privacy.before=await snapshot();")
once('for(const release of restore.splice(0).reverse())release();facts.cleanup=await fixture.cleanup();','assertSingleGridInputPartition(facts);for(const release of restore.splice(0).reverse())release();facts.cleanup=await fixture.cleanup();')
once('module.exports.singleGrid={observeSingleGridNative,','module.exports.singleGrid={singleGridCase,readSingleGridControl,assertSingleGridTarget,assertSingleGridInputPartition,observeSingleGridNative,')
p.write_text(s)
print(p,len(p.read_bytes()),hashlib.sha256(p.read_bytes()).hexdigest())
