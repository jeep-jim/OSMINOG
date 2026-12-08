'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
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
test('each installed Mac typing driver enables only its matching native version opt-in',()=>{
 const source=fs.readFileSync(path.join(__dirname,'mouse-native-menu.mm'),'utf8');
 const guard=source.match(/static bool nativeTypingProbeAllowed\(\)\{([\s\S]*?)\n\}/)?.[1];
 assert.ok(guard,'Actual native typing guard must be present');
 const selector=guard.match(/const char\* typing=std::getenv\(([^;]+)\);/)?.[1];
 assert.ok(selector,'Actual native environment selector must be present');
 // Replay just the version-to-environment expression from the actual addon.
 // Objective-C string equality is the only substitution; no native input or
 // successful installed typing is simulated by this cross-platform regression.
 const expression=selector.replace(/\[NSBundle\.mainBundle\.infoDictionary\[@"CFBundleShortVersionString"\] isEqualToString:@"([0-9.]+)"\]/g,(_,version)=>`version===${JSON.stringify(version)}`);
 const select=new vm.Script(expression);
 for(const minor of [63,64,65]){
  const version='6.0.'+minor;
  const driver=fs.readFileSync(path.join(__dirname,'../tools/mouse6'+minor+'-notebook-native.py'),'utf8');
  const enabled=driver.match(/os\.environ\['(MOUSE_[0-9]+_NATIVE_TYPING)'\] = '1'/)?.[1];
  assert.ok(enabled,'Native driver must opt into typing for '+version);
  assert.equal(select.runInNewContext({version}),enabled,'Installed '+version+' must read the environment key its own driver enables');
  for(const other of [63,64,65].filter(value=>value!==minor))assert.notEqual(select.runInNewContext({version:'6.0.'+other}),enabled,'A foreign installed version must not inherit '+enabled);
 }
 for(const retained of ['nativeInputProbeAllowed()','std::strcmp(typing,"1")==0','--mouse-662-notebook-smoke','NSThread.isMainThread','NSApp.isActive','mouseWindow.isKeyWindow','NSApp.keyWindow==mouseWindow'])assert.ok(guard.includes(retained),'Retain native typing restriction: '+retained);
});
