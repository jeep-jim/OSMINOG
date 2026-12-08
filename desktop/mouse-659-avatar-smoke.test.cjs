'use strict';
// Execute the actual native guard expressions after translating Objective-C's
// argument-membership syntax. AppKit/CGEvent execution still requires macOS CI.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const code=fs.readFileSync(path.join(__dirname,'mouse-native-menu.mm'),'utf8');
const flags=['--mouse-659-avatar-smoke','--mouse-659-avatar-read'];
function guard(name){
 const body=code.match(new RegExp('static bool '+name+'\\(\\)\\{([\\s\\S]*?)\\n\\}'))?.[1];assert.ok(body);
 const expression=body.match(/return ([\s\S]*?);/)[1].replace('std::strcmp(ci,"true")==0','ci==="true"')
  .replace(/\[NSBundle\.mainBundle\.infoDictionary\[@"CFBundleShortVersionString"\] isEqualToString:@"([0-9.]+)"\]/g,(_,version)=>'version==='+JSON.stringify(version))
  .replace(/\[NSProcessInfo\.processInfo\.arguments containsObject:@"([^"]+)"\]/g,(_,flag)=>'args.includes('+JSON.stringify(flag)+')');
 return vm.runInNewContext('(ci,profile,args,version="6.0.65")=>!!('+expression+')');
}
test('avatar write/read use exact existing CI/profile input and observation boundaries',()=>{
 for(const name of ['nativeInputProbeAllowed','nativePresentationProbeAllowed']){
  const allowed=guard(name);
  for(const flag of flags){
   assert.equal(allowed('true','/owned/avatar-fixture',[flag]),true);
   for(const version of ['6.0.59','6.0.64','6.0.65'])assert.equal(allowed('true','/owned/avatar-fixture',[flag],version),true,'Retained avatar input remains available in '+version);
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

const paint=require('./mouse-659-avatar-pixels.cjs'),crypto=require('node:crypto');
const paintDirectory=path.join(__dirname,'testfixtures/mouse659-avatar-paint'),paintCases=JSON.parse(fs.readFileSync(path.join(paintDirectory,'manifest.json'))).cases;
const catalogue=JSON.parse(fs.readFileSync(path.join(__dirname,'mouse/avatars/manifest.json')));
const templates=new Map(catalogue.items.map(item=>{const bytes=fs.readFileSync(path.join(__dirname,'mouse/avatars',item.path));assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),item.sha256);return[item.presetId,{item,bitmap:paint.decodePNG(bytes)}];}));
function rawPaintCase(filename){const row=paintCases.find(value=>value.file===filename);assert.ok(row);const png=fs.readFileSync(path.join(paintDirectory,row.file));assert.equal(crypto.createHash('sha256').update(png).digest('hex'),row.sha256);return{row,png,bitmap:paint.decodePNG(png)};}
test('actual archived avatar PNGs identify only their painted character among all thirty canonical templates',()=>{
 for(const row of paintCases){
  const actual=rawPaintCase(row.file),accepted=[];
  for(const [id,{bitmap}]of templates){const result=paint.matchAvatarPixels({canonical:bitmap,capture:actual.bitmap,rect:row.rect,viewport:row.viewport});if(result.accepted)accepted.push(id);}
  assert.deepEqual(accepted,[row.actualPresetId],row.file+' must be decided by its actual pixels, never its former DOM success claim');
 }
 const bad=rawPaintCase('source9-finn-stale.png'),result=paint.matchAvatarPixels({canonical:templates.get(bad.row.expectedPresetId).bitmap,capture:bad.bitmap,rect:bad.row.rect,viewport:bad.row.viewport});
 assert.equal(result.accepted,false);assert.equal(result.absoluteRgbErrorSum,219276);assert.equal(result.sampleCount,1535);assert.equal(result.p95MaxChannelError,148);
 assert.equal(bad.row.expectedPresetId,'mouse-f15-kira');assert.equal(bad.row.actualPresetId,'mouse-m05-finn');
});
test('sample coverage is bounded for all thirty characters at the actual 125, 142 and 166 CSS portrait sizes',t=>{
 const actual=rawPaintCase('source8-kira-dark.png'),coverage={};
 for(const size of [125,142,166]){
  const counts=[];for(const {bitmap}of templates.values()){
   const result=paint.matchAvatarPixels({canonical:bitmap,capture:actual.bitmap,rect:{...actual.row.rect,width:size,height:size},viewport:actual.row.viewport});
   assert.ok(result.sampleCount>=512&&result.sampleCount<=4096);counts.push(result.sampleCount);
  }
  coverage[size]={minimum:Math.min(...counts),maximum:Math.max(...counts)};
 }
 t.diagnostic(JSON.stringify({coverage,scope:'canonical sample coverage only; altered rectangles do not claim a native painted result at those other sizes'}));
});
test('pixel evidence rejects changed bounds, distorted mappings, corrupt PNGs and transparent or insufficient samples',()=>{
 const actual=rawPaintCase('source8-kira-dark.png'),canonical=templates.get(actual.row.expectedPresetId).bitmap,base={canonical,capture:actual.bitmap,rect:actual.row.rect,viewport:actual.row.viewport};
 for(const rect of [{...base.rect,x:-1},{...base.rect,x:900},{...base.rect,width:165},{...base.rect,width:63,height:63},{...base.rect,x:NaN},{...base.rect,x:true}])assert.throws(()=>paint.matchAvatarPixels({...base,rect}));
 for(const viewport of [{width:0,height:677},{width:1024,height:340},{width:1024,height:Infinity},{width:1024,height:677,extra:true}])assert.throws(()=>paint.matchAvatarPixels({...base,viewport}));
 const transparent={...actual.bitmap,data:Buffer.from(actual.bitmap.data)};for(let at=3;at<transparent.data.length;at+=4)transparent.data[at]=0;
 const rejected=paint.matchAvatarPixels({...base,capture:transparent});assert.equal(rejected.accepted,false);assert.equal(rejected.nonOpaqueSamples,rejected.sampleCount);
 const empty={...canonical,data:Buffer.alloc(canonical.data.length)};const insufficient=paint.matchAvatarPixels({...base,canonical:empty});assert.equal(insufficient.accepted,false);assert.equal(insufficient.sampleCount,0);
 const corrupt=Buffer.from(actual.png);corrupt[corrupt.length-1]^=1;assert.throws(()=>paint.decodePNG(corrupt),/CRC/);assert.throws(()=>paint.decodePNG(Buffer.concat([actual.png,Buffer.from([0])])),/end/);
});
function paintedCaptureFixture(){
 const good=rawPaintCase('source8-kira-dark.png'),bad=rawPaintCase('source9-finn-stale.png'),template=templates.get(good.row.expectedPresetId);
 let now=1000,deadlineCallback=null,cleared=0,prepared=0,captured=0,observed=0;const delays=[];
 const value=()=>({presetId:template.item.presetId,name:template.item.name,previewRect:{...good.row.rect},viewport:{...good.row.viewport}});
 const options={canonical:template.bitmap,presetId:template.item.presetId,canonicalSha256:template.item.sha256,
  observe:async()=>{observed++;return value();},qualifies:row=>row.presetId===template.item.presetId&&row.name===template.item.name,
  prepare:async()=>{prepared++;},capture:async()=>{captured++;return good.png;},time:{now:()=>now,wait:async ms=>{delays.push(ms);now+=ms;},setTimeout:(callback,ms)=>{assert.equal(ms,15000);deadlineCallback=callback;return 1;},clearTimeout:id=>{assert.equal(id,1);cleared++;}}};
 return{good,bad,options,value,advance:ms=>{now+=ms;},expire:()=>{now=16000;deadlineCallback();},state:()=>({now,cleared,prepared,captured,observed,delays})};
}
test('paint acquisition rejects the unchanged Source9 frame then returns the original qualifying PNG without another action',async()=>{
 const f=paintedCaptureFixture();let captures=0;f.options.capture=async()=>++captures===1?f.bad.png:f.good.png;
 const result=await paint.captureAvatarPaint(f.options);
 assert.equal(result.png,f.good.png,'The accepted raw PNG is preserved without recomposition');assert.equal(captures,2);
 assert.equal(result.paint.accepted,true);assert.deepEqual(result.captureReadiness.observations.map(row=>row.accepted),[false,true]);
 assert.equal(result.captureReadiness.deadlineAt-result.captureReadiness.startedAt,15000);assert.equal(result.captureReadiness.completedAt,1050);assert.equal(f.state().cleared,1);
});
test('a continuously stale avatar fails the same deadline and retains its last actual failed PNG',async()=>{
 const f=paintedCaptureFixture();f.options.capture=async()=>{f.advance(4000);return f.bad.png;};let failure;
 await assert.rejects(paint.captureAvatarPaint(f.options),error=>{failure=error;return /15000ms budget/.test(error.message);});
 assert.equal(failure.lastFrame.png,f.bad.png);assert.equal(failure.lastFrame.paint,null,'The fourth returned frame exceeded the deadline and is preserved without acceptance');assert.equal(failure.captureReadiness.attempts,3);
 assert.equal(failure.captureReadiness.deadlineAt,16000);assert.ok(failure.captureReadiness.observations.every(row=>row.accepted===false));assert.equal(f.state().cleared,1);
});
test('a correct frame returned at the deadline is not accepted and a timed-out decode cannot later capture',async()=>{
 const late=paintedCaptureFixture();late.options.capture=async()=>{late.advance(15000);return late.good.png;};let failure;
 await assert.rejects(paint.captureAvatarPaint(late.options),error=>{failure=error;return /15000ms budget/.test(error.message);});assert.equal(late.state().cleared,1);
 assert.equal(failure.lastFrame.png,late.good.png);assert.equal(failure.lastFrame.paint,null);assert.equal(failure.lastFrame.captureEndedAt,failure.captureReadiness.deadlineAt);
 const pending=paintedCaptureFixture();let release,started=false;pending.options.prepare=()=>{started=true;return new Promise(resolve=>{release=resolve;});};
 const result=paint.captureAvatarPaint(pending.options);await new Promise(resolve=>setImmediate(resolve));assert.equal(started,true);pending.expire();
 await assert.rejects(result,/15000ms budget/);release();await new Promise(resolve=>setImmediate(resolve));assert.equal(pending.state().captured,0);assert.equal(pending.state().cleared,1);
});
test('a rejected PNG keeps its original Buffer and a capture resolving after cancellation cannot replace failure evidence',async()=>{
 const invalid=paintedCaptureFixture(),bytes=Buffer.from(invalid.good.png);bytes[bytes.length-1]^=1;invalid.options.capture=async()=>bytes;let failure;
 await assert.rejects(paint.captureAvatarPaint(invalid.options),error=>{failure=error;return /CRC/.test(error.message);});assert.equal(failure.lastFrame.png,bytes);assert.equal(failure.lastFrame.paint,null);
 const pending=paintedCaptureFixture();let release,started=false;pending.options.capture=()=>{started=true;return new Promise(resolve=>{release=resolve;});};
 const result=paint.captureAvatarPaint(pending.options);await new Promise(resolve=>setImmediate(resolve));assert.equal(started,true);pending.expire();
 await assert.rejects(result,error=>{failure=error;return /15000ms budget/.test(error.message);});assert.equal(failure.lastFrame,null);const receipt=JSON.stringify(failure.captureReadiness);
 release(pending.good.png);await new Promise(resolve=>setImmediate(resolve));assert.equal(failure.lastFrame,null);assert.equal(JSON.stringify(failure.captureReadiness),receipt);assert.equal(pending.state().observed,2);
});
test('painted identity never replaces the original stable canonical DOM requirement',async()=>{
 const f=paintedCaptureFixture();let observations=0;f.options.observe=async()=>{observations++;return observations===3?{...f.value(),presetId:'mouse-m05-finn'}:f.value();};
 const result=await paint.captureAvatarPaint(f.options);assert.equal(result.paint.accepted,true);assert.deepEqual(result.captureReadiness.observations.map(row=>[row.stable,row.accepted]),[[false,false],[true,true]]);
 const invalid=paintedCaptureFixture();invalid.options.qualifies=()=>false;
 await assert.rejects(paint.captureAvatarPaint(invalid.options),/15000ms budget/);assert.equal(invalid.state().captured,0);assert.equal(invalid.state().prepared,0);
});
