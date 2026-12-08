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
test('Windows Electron logical a with an empty physical code is accepted only with the exact native chord and selection',()=>{
 const logical={...event,code:'',key:'a',control:true};
 assert.equal(nativeSelectAllObserved([logical],selection,'win32'),true);
 assert.equal(nativeSelectAllObserved([{...logical,key:'A'}],selection,'win32'),true);
 for(const changed of [{key:'q'},{code:'KeyQ'},{code:undefined},{control:false},{meta:true},{alt:true},{shift:true},{type:'keyUp'}])assert.equal(nativeSelectAllObserved([{...logical,...changed}],selection,'win32'),false);
 assert.equal(nativeSelectAllObserved([{...logical,control:false,meta:true}],selection,'darwin'),false);
 assert.equal(nativeSelectAllObserved([logical],{...selection,end:11},'win32'),false);
});
