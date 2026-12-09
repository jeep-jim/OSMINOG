from pathlib import Path
import subprocess, hashlib, json
root=Path('/tmp/mouse65-windows-four-direction-proof')
p=root/'desktop/mouse-665-windows-owner.test.cjs'
text=p.read_text()
assert hashlib.sha256(p.read_bytes()).hexdigest()=='ad691c8f2f960ae3c8aabcc8cc40ea2a7a3371a324675b8d565261448de53978'
old="row={direction,originRoom:'b',classicTabId:'normal'}"
assert text.count(old)==1
text=text.replace(old,"row={...H.singleGridCase(direction),originRoom:'b',classicTabId:'normal'}")
old_source=subprocess.check_output(['git','-C',str(root),'show','e2dd2982c661eca9ef7b356be68dd6dca47c57c7:desktop/mouse-665-windows-gesture-smoke.cjs']).decode()
begin=old_source.index('function assertSingleGridRequest(');end=old_source.index('function assertSingleGridInputStage(',begin)
old_function=old_source[begin:end]
addition=r"""

// The exact e2/80 installed predicate refused the supported control branch.
// This literal is historical source, not a fabricated native receipt.
const originalTwoDirectionRequest=OLD_FUNCTION;
test('single-grid installed guards cover actual control up and down, tail ownership and the next grid gesture',async()=>{
 const H=installedSingleGrid(),{uiFixture,tick}=actualGestureFixtures(),L=require('./mouse/layout.js'),oldRequest=new Function('assert','HORIZONTAL_THRESHOLD','return ('+originalTwoDirectionRequest+');')(assert,112);
 assert.equal(require('node:crypto').createHash('sha256').update(originalTwoDirectionRequest).digest('hex'),'OLD_SHA');
 for(const inputDirection of ['up','down']){
  const spec=H.singleGridCase(inputDirection),f=await uiFixture({open:false,classicTabId:'normal',rooms:spec.direction==='left'?['b','c']:['a','b']});
  try{
   const saved={tree:L.preset(4),slots:{p1:'normal',p2:'second',p3:'third',p4:'fourth'},pinnedPanes:{},active:'p1',tabOrder:['normal','second','third','fourth'],focusPane:'',focusAI:false};Object.assign(f.model,structuredClone(saved));assert.equal(await f.ui.sync(),true);
   const dy=spec.direction==='left'?32:-32;f.windowInput({deltaY:dy});f.advance(40);f.windowInput({deltaY:dy});await tick();await tick();
   const request={at:f.now(),packet:f.latest()},row={...spec,originRoom:'b',classicTabId:'normal'};
   assert.equal(request.packet.surface,'control');assert.equal(request.packet.tabId,'');assert.equal(request.packet.gesture.axis,'y');H.assertSingleGridRequest(row,[request]);assert.throws(()=>oldRequest(row,[request]));
   assert.equal(f.returns(),1);assert.equal(f.ui.diagnostics().lastResult.returnedToGrid,true);assert.equal(f.ui.diagnostics().lastResult.completed,false);assert.equal(f.model.classicTabId,'');assert.equal(f.active(),'b');for(const key of Object.keys(saved))assert.deepEqual(f.model[key],saved[key]);
   for(let n=0;n<9;n++){f.advance(80);f.windowInput({deltaY:dy});await tick();assert.equal(f.active(),'b');assert.equal(f.calls(),0);}
   assert.equal(f.sent.filter(value=>value.channel==='mouse:desktop-swipe').length,1);
   for(const change of [p=>p.surface='page',p=>p.tabId='normal',p=>p.to=spec.direction==='left'?'c':'a',p=>p.from='other',p=>p.returnToGrid=false,p=>p.classicTabId='other',p=>p.direction=spec.direction==='left'?'right':'left',p=>p.gesture.axis='x',p=>p.gesture.distance=63,p=>p.gesture.count=0]){
    const bad=structuredClone(request);change(bad.packet);assert.throws(()=>H.assertSingleGridRequest(row,[bad]));
   }
   assert.throws(()=>H.assertSingleGridRequest({...row,inputDirection:'left'},[request]));assert.throws(()=>H.assertSingleGridRequest(row,[]));assert.throws(()=>H.assertSingleGridRequest(row,[request,request]));
   f.advance(281);f.windowInput({deltaY:dy});f.advance(40);f.windowInput({deltaY:dy});await tick();assert.equal(f.calls(),1,'A fresh control gesture in the restored grid must still reach its actual neighbor');f.finish();await tick();await tick();assert.equal(f.active(),spec.direction==='left'?'c':'a');
  }finally{f.dispose();}
 }
});

test('single-grid control posts bind actual shell observation, fresh button hit geometry and native shell ownership',()=>{
 const H=installedSingleGrid(),f=singleGridNativeHost(),native=H.singleGridNativeState(f.win,f.records,f.bank),owner={webContentsId:5,timeOrigin:1000},point={x:40,y:25};
 const element={disabled:false,getBoundingClientRect:()=>({x:20,y:10,width:60,height:30}),contains:hit=>hit===element};
 const document={querySelector:selector=>selector==='#desktops-button'?element:null,elementFromPoint:()=>element},style={display:'block',visibility:'visible',opacity:'1'};
 // Execute the shipped renderer observation with an explicit controlled DOM.
 // OS delivery is not simulated or claimed by this portable control.
 const read=new Function('document','getComputedStyle','performance','Date','return ('+H.readSingleGridControl.toString()+');')(document,()=>style,{timeOrigin:1000},{now:()=>1500});
 const observation=read(point,5),row=H.singleGridCase('up'),target={selector:'#desktops-button',tabId:null,webContentsId:5,contentBounds:structuredClone(native.content),viewOffset:{x:0,y:0},zoom:1,clientPoint:point,point:{x:native.content.x+point.x,y:native.content.y+point.y}};
 H.assertSingleGridTarget(row,target,native,owner,observation);
 for(const change of [v=>v.webContentsId=6,v=>v.timeOrigin=999,v=>v.selector='#desks-close',v=>v.source='declared',v=>v.enabled=false,v=>v.visible=false,v=>v.hitOwned=false,v=>v.point.x++,v=>v.bounds.x=100]){
  const bad=structuredClone(observation);change(bad);assert.throws(()=>H.assertSingleGridTarget(row,target,native,owner,bad));
 }
 for(const change of [v=>v.tabId='page-1',v=>v.webContentsId=101,v=>v.selector='#gesture-pad',v=>v.viewOffset.x=1,v=>v.contentBounds.width--]){
  const bad=structuredClone(target);change(bad);assert.throws(()=>H.assertSingleGridTarget(row,bad,native,owner,observation));
 }
 const covered=structuredClone(native);covered.shellLast=false;assert.throws(()=>H.assertSingleGridTarget(row,target,covered,owner,observation));
 element.disabled=true;assert.equal(read(point,5).enabled,false);element.disabled=false;style.visibility='hidden';assert.equal(read(point,5).visible,false);style.visibility='visible';document.elementFromPoint=()=>null;assert.equal(read(point,5).hitOwned,false);
});

function singleGridPartitionFixture(){
 // Only object membership/order are modeled here. Full User32/DOM/time/owner
 // receipt validation stays with the installed helper and independent reader.
 const facts={nativeInputs:[],singleViewReturns:{inputBegin:0,cases:[]}},post=(action='wheel')=>{const row={action,observedOrdinal:facts.nativeInputs.length};facts.nativeInputs.push(row);return row;};
 for(const inputDirection of ['left','right','up','down']){
  const row={inputDirection,calibration:{inputIndex:facts.nativeInputs.length},posts:[]};post();
  for(let n=0;n<10;n++){row.posts.push({index:facts.nativeInputs.length});post();}
  facts.singleViewReturns.cases.push(row);
 }
 facts.singleViewReturns.inputEnd=facts.nativeInputs.length;facts.pageGesture={inputBegin:facts.nativeInputs.length,calibrationInput:post(),small:post(),cadence:Array.from({length:20},()=>post())};
 facts.nora={click:post('click'),close:post('click')};facts.noraWheel={open:post('click'),calibrationInput:post(),input:post(),close:post('click')};
 facts.lock={inputIndex:facts.nativeInputs.length,input:post()};facts.privacy={inputIndex:facts.nativeInputs.length,open:post('click')};return facts;
}
test('single-grid installed input partition starts at zero, binds the old calibration and consumes every original suffix input',()=>{
 const H=installedSingleGrid(),facts=singleGridPartitionFixture(),partition=H.assertSingleGridInputPartition(facts);
 assert.equal(partition.complete,true);assert.deepEqual(partition.rows.map(row=>row.index),Array.from({length:facts.nativeInputs.length},(_,i)=>i));assert.equal(partition.rows[partition.legacyBegin].label,'page:calibration');
 for(const change of [
  f=>f.nativeInputs.push({action:'click'}),
  f=>f.nativeInputs.splice(f.singleViewReturns.inputEnd,0,{action:'click'}),
  f=>f.singleViewReturns.cases[0].calibration.inputIndex=1,
  f=>f.singleViewReturns.cases[1].posts[3].index++,
  f=>f.pageGesture.inputBegin++,
  f=>f.pageGesture.calibrationInput=f.pageGesture.small,
  f=>f.pageGesture.cadence.splice(5,1),
  f=>f.nora.click=f.nora.close,
  f=>f.lock.input=f.privacy.open,
  f=>f.singleViewReturns.cases.reverse()
 ]){
  const bad=singleGridPartitionFixture();change(bad);assert.throws(()=>H.assertSingleGridInputPartition(bad));assert.equal(bad.inputPartition.complete,false,'The refused observed partition remains in facts');
 }
 const gap=singleGridPartitionFixture(),position=gap.singleViewReturns.cases[1].calibration.inputIndex;gap.nativeInputs.splice(position,0,{action:'click'});
 for(const row of gap.singleViewReturns.cases){if(row.calibration.inputIndex>=position)row.calibration.inputIndex++;for(const p of row.posts)if(p.index>=position)p.index++;}
 gap.singleViewReturns.inputEnd++;gap.pageGesture.inputBegin++;
 assert.throws(()=>H.assertSingleGridInputPartition(gap),/contiguous scenario partition/,'Even consistently shifted per-case indices cannot hide an extra owned click between cases');
});
"""
addition=addition.replace('OLD_FUNCTION',json.dumps(old_function,ensure_ascii=False)).replace('OLD_SHA',hashlib.sha256(old_function.encode()).hexdigest())
p.write_text(text+addition)
print(p,len(p.read_bytes()),hashlib.sha256(p.read_bytes()).hexdigest(), 'oldFunction',len(old_function.encode()),hashlib.sha256(old_function.encode()).hexdigest())
