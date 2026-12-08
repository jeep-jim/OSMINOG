'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {nativeSelectAllObserved}=require('./mouse-665-notebook-smoke.cjs').fixtures;
const event={type:'keyDown',code:'KeyA',meta:false,control:false,alt:false,shift:false};
const selection={focused:true,start:0,end:12,length:12};
test('actual Windows Ctrl+A and Mac Cmd+A retain their own native modifier contract',()=>{
 for(const platform of ['win32','darwin']){
  const active=platform==='darwin'?'meta':'control',foreign=platform==='darwin'?'control':'meta';
  assert.equal(nativeSelectAllObserved([{...event,[active]:true}],selection,platform),true);
  assert.equal(nativeSelectAllObserved([{...event,[foreign]:true}],selection,platform),false);
  assert.equal(nativeSelectAllObserved([{...event,[active]:true,[foreign]:true}],selection,platform),false);
  for(const key of ['alt','shift'])assert.equal(nativeSelectAllObserved([{...event,[active]:true,[key]:true}],selection,platform),false);
 }
});
test('successful Select All requires keyDown KeyA and the actual complete focused selection',()=>{
 const proper={...event,control:true};
 for(const changed of [{type:'keyUp'},{code:'KeyQ'}])assert.equal(nativeSelectAllObserved([{...proper,...changed}],selection,'win32'),false);
 for(const changed of [{focused:false},{start:1},{end:11},{length:-1}])assert.equal(nativeSelectAllObserved([proper],{...selection,...changed},'win32'),false);
 assert.equal(nativeSelectAllObserved([],selection,'win32'),false);
});
