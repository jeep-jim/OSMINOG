'use strict';
// Execute the actual native guard expressions after translating Objective-C's
// argument-membership syntax. AppKit/CGEvent execution still requires macOS CI.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'mouse-native-menu.mm'),'utf8');
const flags=['--mouse-659-avatar-smoke','--mouse-659-avatar-read'];
function guard(name){
 const body=code.match(new RegExp('static bool '+name+'\\(\\)\\{([\\s\\S]*?)\\n\\}'))?.[1];assert.ok(body);
 const expression=body.match(/return ([\s\S]*?);/)[1].replace('std::strcmp(ci,"true")==0','ci==="true"')
  .replace(/\[NSProcessInfo\.processInfo\.arguments containsObject:@"([^"]+)"\]/g,(_,flag)=>'args.includes('+JSON.stringify(flag)+')');
 return vm.runInNewContext('(ci,profile,args)=>!!('+expression+')');
}
test('avatar write/read use exact existing CI/profile input and observation boundaries',()=>{
 for(const name of ['nativeInputProbeAllowed','nativePresentationProbeAllowed']){
  const allowed=guard(name);
  for(const flag of flags){
   assert.equal(allowed('true','/owned/avatar-fixture',[flag]),true);
   for(const ci of [null,'','false','TRUE','1'])assert.equal(allowed(ci,'/owned/avatar-fixture',[flag]),false);
   for(const profile of [null,'','relative/profile','C:\\profile'])assert.equal(allowed('true',profile,[flag]),false);
   for(const changed of [flag+'=1',flag+'-extra','prefix'+flag])assert.equal(allowed('true','/owned/avatar-fixture',[changed]),false);
  }
  assert.equal(allowed('true','/owned/avatar-fixture',[]),false);assert.equal(allowed('true','/owned/avatar-fixture',['--mouse-659-avatar']),false);
 }
});
test('avatar native fixture retains packaged own-profile checks and its source/binary is fingerprinted',()=>{
 const fixture=fs.readFileSync(path.join(__dirname,'mouse-659-avatar-smoke.cjs'),'utf8'),host=fs.readFileSync(path.join(__dirname,'../tools/mouse659-avatar-native.py'),'utf8');
 assert.match(fixture,/assert\.equal\(app\.isPackaged,true\)/);assert.match(fixture,/path\.resolve\(profileContext\.base\),path\.resolve\(process\.env\.MOUSE_TEST_PROFILE\)/);
 assert.match(host,/FILES = \[[^\n]*'mouse-native-menu\.mm'/);assert.match(host,/'nativeAddon': identity\(native\)/);assert.match(host,/'mouse-native-menu\.mm': digest\(tree \/ 'desktop\/mouse-native-menu\.mm'\)/);
 assert.match(fixture,/nativeAddonSha256/);assert.doesNotMatch(fixture,/CGRequest|AXIsProcessTrustedWithOptions|tccutil|defaults write|testClick\([^)]*\).*testClick/);
});
test('avatar native input never posts outside its visible focused owned window and actual work area',()=>{
 const {guardedNativeInput}=require('./mouse-659-avatar-smoke.cjs'),calls=[];
 let destroyed=false,visible=true,focused=true,shellFocused=true,bounds={x:10,y:20,width:800,height:600};
 const win={isDestroyed:()=>destroyed,isVisible:()=>visible,isFocused:()=>focused,getContentBounds:()=>bounds,webContents:{isFocused:()=>shellFocused}};
 const native=Object.freeze({testPointer:(x,y)=>{calls.push(['move',x,y]);return{posted:true};},testClick:(x,y)=>{calls.push(['click',x,y]);return true;},testWindowPresentation:()=>({owned:true})});
 const guarded=guardedNativeInput({win,nativeInput:native,workArea:{x:0,y:0,width:1024,height:768}});
 assert.equal(guarded.testWindowPresentation,native.testWindowPresentation,'Passive native diagnostics remain available on readonly addon exports');
 assert.deepEqual(guarded.testPointer(40,50),{posted:true});assert.equal(guarded.testClick(40,50),true);
 for(const name of ['testPointer','testClick']){
  for(const point of [[9,50],[810,50],[40,19],[40,620],[NaN,50],[Infinity,50],['40',50]])assert.throws(()=>guarded[name](...point));
  bounds={x:0,y:0,width:1440,height:960};assert.throws(()=>guarded[name](1100,50));assert.throws(()=>guarded[name](40,800));bounds={x:10,y:20,width:800,height:600};
  destroyed=true;assert.throws(()=>guarded[name](40,50));destroyed=false;
  visible=false;assert.throws(()=>guarded[name](40,50));visible=true;
  focused=false;assert.throws(()=>guarded[name](40,50));focused=true;
  shellFocused=false;assert.throws(()=>guarded[name](40,50));shellFocused=true;
 }
 assert.deepEqual(calls,[['move',40,50],['click',40,50]],'Rejected coordinates and focus states never reach native input');
});
test('avatar host keeps accepted source and actual publisher execution separate on exact repository refs',()=>{
 const script=String.raw`
import importlib.util, pathlib
spec=importlib.util.spec_from_file_location('avatar_host', pathlib.Path('tools/mouse659-avatar-native.py'))
module=importlib.util.module_from_spec(spec); spec.loader.exec_module(module)
binding={'sha':'a'*40,'runId':'11','attempt':'1'}
base={'GITHUB_REPOSITORY':'jeep-jim/OSMINOG','GITHUB_REF':'refs/heads/mouse/home-avatar-collection','GITHUB_SHA':binding['sha'],'GITHUB_RUN_ID':'11','GITHUB_RUN_ATTEMPT':'1'}
assert module.execution_identity(binding, base)==binding
assert module.execution_identity(binding, {**base,'GITHUB_REF':'refs/heads/mouse/tv59-remote-desktop-off'})==binding
publisher={**base,'GITHUB_REPOSITORY':'jeep-jim/OSMINOG-Releases','GITHUB_REF':'refs/heads/mouse/publish59-tv-only','GITHUB_SHA':'b'*40,'GITHUB_RUN_ID':'22','GITHUB_RUN_ATTEMPT':'2'}
execution={'sha':'b'*40,'runId':'22','attempt':'2'}
before=dict(publisher); assert module.execution_identity(binding,publisher)==execution; assert publisher==before
for bad in [{**base,'GITHUB_REF':'refs/heads/main'}, {**base,'GITHUB_SHA':'b'*40}, {**base,'GITHUB_RUN_ID':'22'}, {**base,'GITHUB_RUN_ATTEMPT':'2'},
            {**publisher,'GITHUB_REF':'refs/heads/main'}, {**publisher,'GITHUB_REF':'refs/heads/mouse/publish59-tv-only-extra'},
            {**publisher,'GITHUB_REPOSITORY':'someone/OSMINOG-Releases'}, {**publisher,'GITHUB_SHA':'invalid'}, {**publisher,'GITHUB_RUN_ID':''}]:
    try: module.execution_identity(binding,bad)
    except ValueError: pass
    else: raise AssertionError('unexpected workflow admitted')
# Reject a source/publisher receipt substitution before any package is read.
module.read=lambda _: {'passed':True,'source':binding,'execution':execution}
for expected_source, expected_execution in [(execution,execution),(binding,binding),(binding,{})]:
    try: module.verify(pathlib.Path('/owned/evidence'),pathlib.Path('/owned/package'),pathlib.Path('/owned/source'),expected_source,expected_execution)
    except ValueError: pass
    else: raise AssertionError('incorrect expected source or execution admitted')
print('AVATAR_SOURCE_PUBLISHER_BOUNDARY_PASS')
`;
 const result=require('node:child_process').execFileSync('python3',['-B','-c',script],{cwd:path.join(__dirname,'..'),encoding:'utf8'});
 assert.match(result,/AVATAR_SOURCE_PUBLISHER_BOUNDARY_PASS/);
});
