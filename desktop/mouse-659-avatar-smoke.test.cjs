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
