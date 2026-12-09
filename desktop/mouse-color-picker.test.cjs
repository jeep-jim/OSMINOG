'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {hex,install}=require('./mouse-color-picker.cjs');
function fixture(){
 const state={focused:true,visible:true,minimized:false,destroyed:false,available:true,owner:{},text:'#223149',calls:0};
 const win=Object.assign(new EventEmitter(),{isFocused:()=>state.focused,isVisible:()=>state.visible,isMinimized:()=>state.minimized,isDestroyed:()=>state.destroyed});
 const handlers=new Map(),ipcMain={handle:(name,fn)=>handlers.set(name,fn),removeHandler:name=>handlers.delete(name)};
 let resolve;
 const service=install({win,ipcMain,trusted:event=>{if(event!=='shell')throw Error('Untrusted sender');},available:()=>state.available,context:()=>state.owner,
  clipboard:{readText:async()=>state.text,writeText:async value=>state.text=value},pickColor:()=>{state.calls++;return new Promise(done=>resolve=done);}});
 return{state,win,service,handlers,finish:value=>resolve(value),pick:()=>handlers.get('mouse:pick-color')('shell'),clip:(a,v)=>handlers.get('mouse:color-clipboard')('shell',a,v)};
}
test('color values accept conventional HEX input and reject clipboard payloads',()=>{
 for(const [raw,color]of [['#abc','#AABBCC'],['223149','#223149'],['  #Ff00aA\n','#FF00AA']])assert.equal(hex(raw),color);
 for(const raw of [null,12,'#12345','#12345678','rgb(1,2,3)','<script>','#xyz','x'.repeat(100000)])assert.throws(()=>hex(raw));
});
test('trusted explicit copy/paste exposes only normalized colors',async()=>{
 const f=fixture();assert.deepEqual(await f.clip('copy','#abc'),{color:'#AABBCC',copied:true});assert.equal(f.state.text,'#AABBCC');
 assert.deepEqual(await f.clip('paste'),{color:'#AABBCC'});f.state.text='private unrelated clipboard text';await assert.rejects(f.clip('paste'),/HEX/);
 await assert.rejects(f.handlers.get('mouse:color-clipboard')('guest','paste'),/Untrusted/);await assert.rejects(f.clip('read-all'));
});
test('native selection is single flight, can cancel, and normalizes successful color',async()=>{
 const f=fixture(),first=f.pick();assert.equal(f.service.busy,true);await assert.rejects(f.pick(),/уже открыта/);assert.equal(f.state.calls,1);
 f.finish({cancelled:true});assert.deepEqual(await first,{cancelled:true});assert.equal(f.service.busy,false);
 const next=f.pick();f.finish({color:'#a1b2c3'});assert.deepEqual(await next,{color:'#A1B2C3'});assert.equal(f.service.busy,false);
});
test('foreground, availability and sender gates reject before native/clipboard access',async()=>{
 for(const [key,value]of [['focused',false],['visible',false],['minimized',true],['destroyed',true],['available',false]]){
  const f=fixture();f.state[key]=value;await assert.rejects(f.pick());await assert.rejects(f.clip('copy','#abc'));assert.equal(f.state.calls,0);
 }
 const f=fixture();await assert.rejects(f.handlers.get('mouse:pick-color')('guest'),/Untrusted/);assert.equal(f.state.calls,0);
});
test('completion after workspace change or close cannot deliver a color',async()=>{
 for(const change of [f=>f.state.owner={},f=>f.state.available=false,f=>{f.state.destroyed=true;f.win.emit('closed');}]){
  const f=fixture(),pending=f.pick();change(f);f.finish({color:'#123456'});assert.deepEqual(await pending,{cancelled:true});assert.equal(f.service.busy,false);
 }
 const f=fixture();f.win.emit('closed');assert.equal(f.handlers.size,0);
});

test('native sampler presentation refuses non-CI, unrelated and inexact fixture contexts',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const code=fs.readFileSync(path.join(__dirname,'mouse-native-menu.mm'),'utf8');
 const guard=code.match(/static bool colorSamplerPresentationProbeAllowed\(\)\{([\s\S]*?)\n\}/)[1];
 // Execute the actual guard expression with only Objective-C syntax replaced.
 // This is a permission-boundary contract, not a claim of running AppKit here.
 const expression=guard.match(/return ([\s\S]*?);/)[1].replace('std::strcmp(ci,"true")==0','ci==="true"')
  .replace(/\[NSProcessInfo\.processInfo\.arguments containsObject:@"([^"]+)"\]/g,(_,flag)=>'args.includes('+JSON.stringify(flag)+')');
 const allowed=vm.runInNewContext('(ci,profile,args)=>!!('+expression+')'),flag='--mouse-662-notebook-smoke';
 assert.equal(allowed('true','/owned/profile',[flag]),true);
 for(const ci of [null,'','false','TRUE','1'])assert.equal(allowed(ci,'/owned/profile',[flag]),false);
 for(const profile of [null,'','relative/profile','C:\\profile'])assert.equal(allowed('true',profile,[flag]),false);
 for(const args of [[],['--mouse-662-notebook-read'],['--mouse-660-ui-smoke'],['--mouse-645-account-smoke'],[flag+'-extra'],[flag+'=1'],['prefix'+flag]])assert.equal(allowed('true','/owned/profile',args),false);
 const body=code.match(/static napi_value testColorSamplerPresentation\([^\n]+\{([\s\S]*?)\n\}/)[1];
 assert.match(body,/!colorSamplerPresentationProbeAllowed\(\)\|\|!NSThread.isMainThread\|\|!mouseWindow\|\|!mouseWindow.contentView/);
 assert.match(body,/n!=2\|\|napi_get_value_double\(e,args\[0\],&x\)!=napi_ok\|\|napi_get_value_double\(e,args\[1\],&y\)!=napi_ok\|\|!std::isfinite\(x\)\|\|!std::isfinite\(y\)/);
 assert.match(body,/if\(!CGRectContainsPoint\(ownBounds,CGPointMake\(x,y\)\)\)\{napi_throw_error/);
 assert.ok(body.indexOf('CGRectContainsPoint')<body.indexOf('windowNumberAtPoint:'),'Reject an outside point before observing its owner');
});

test('AppKit completion is owned through callback return and has a single deferred result path',()=>{
 const fs=require('node:fs'),path=require('node:path'),source=fs.readFileSync(path.join(__dirname,'mouse-native/color-sampler-napi.h'),'utf8');
 const finish=source.slice(source.indexOf('void(^finish)'),source.indexOf('\n @try{'));
 assert.match(finish,/if\(request->finishScheduled\)\{delete sample;return;\}request->finishScheduled=true/);
 assert.ok(finish.indexOf('dispatch_async(dispatch_get_main_queue()')<finish.indexOf('mouseActiveColorSampler=nil'));
 assert.ok(finish.indexOf('mouseActiveColorSampler==sampler')<finish.indexOf('napi_call_threadsafe_function'));
 assert.equal((source.match(/napi_call_threadsafe_function\(/g)||[]).length,1);assert.equal((source.match(/napi_release_threadsafe_function\(/g)||[]).length,1);
 assert.match(source,/std::make_shared<MouseColorRequest>/);assert.match(source,/request.get\(\),mouseColorResult/);
 assert.match(source,/delete static_cast<std::shared_ptr<MouseColorRequest>\*>\(data\)/);
 assert.match(finish,/mouseColorSamplerCompletedSerial=serial/);assert.match(finish,/sample->failed\?"error":sample->cancelled\?"cancelled":"selected"/);
 assert.doesNotMatch(source,/dispatch_after|sleep|usleep|CGEventPost|performSelector|kill\s*\(/);
 const code=fs.readFileSync(path.join(__dirname,'mouse-native-menu.mm'),'utf8'),probe=code.match(/static napi_value testColorSamplerPresentation\([^\n]+\{([\s\S]*?)\n\}/)[1];
 for(const field of ['completion','requestSerial','completedSerial','disposition','at'])assert.ok(probe.includes('"'+field+'"'),field);
});

test('sampler lifetime diagnosis is weak, request-bound and limited to installed65 notebook CI',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const native=fs.readFileSync(path.join(__dirname,'mouse-native-menu.mm'),'utf8'),source=fs.readFileSync(path.join(__dirname,'mouse-native/color-sampler-napi.h'),'utf8');
 const match=native.match(/static bool colorSamplerLifetimeProbeAllowed\(\)\{([\s\S]*?)\n\}/);assert.ok(match,'CI-only lifetime observation must be declared');const guard=match[1];
 const expression=guard.match(/return ([\s\S]*?);/)[1].replace('colorSamplerPresentationProbeAllowed()','presentationAllowed')
  .replace('[NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] isEqualToString:@"6.0.65"]','version==="6.0.65"');
 const allowed=vm.runInNewContext('(presentationAllowed,version)=>!!('+expression+')');
 assert.equal(allowed(true,'6.0.65'),true);
 for(const [permission,version] of [[false,'6.0.65'],[true,'6.0.64'],[true,'6.0.66'],[true,null]])assert.equal(allowed(permission,version),false);
 assert.match(native,/static __weak NSColorSampler\* mouseObservedColorSampler=nil/);
 assert.match(source,/const bool observeLifetime=colorSamplerLifetimeProbeAllowed\(\)/);
 assert.match(source,/if\(observeLifetime\)\{mouseObservedColorSampler=sampler;mouseColorSamplerLifetime=\{serial,false,false,false\};\}/);
 const fields=['callbackEntered','releaseQueued','releaseTurnReached'];
 for(const field of fields){
  const line=source.split('\n').find(line=>line.includes('mouseColorSamplerLifetime.'+field+'=true'));
  assert.ok(line,field);assert.match(line,/if\(observeLifetime&&mouseColorSamplerLifetime.requestSerial==serial\)/);
  // Execute the actual guarded assignments: stale requests and non-CI calls
  // cannot annotate the currently observed request.
  for(const [observeLifetime,serial,expected] of [[true,2,true],[false,2,false],[true,1,false],[true,3,false]]){
   const trace={requestSerial:2,callbackEntered:false,releaseQueued:false,releaseTurnReached:false};
   vm.runInNewContext(line,{observeLifetime,serial,mouseColorSamplerLifetime:trace});
   assert.equal(trace[field],expected);for(const other of fields.filter(key=>key!==field))assert.equal(trace[other],false);
  }
 }
 const release=source.indexOf('mouseColorSamplerLifetime.releaseTurnReached=true');
 assert.ok(source.indexOf('sampler=nil;')<release&&release<source.indexOf('mouseColorSamplerCompletedSerial=serial'));
 assert.ok(source.indexOf('napi_release_threadsafe_function(completion,napi_tsfn_release)')<source.indexOf('mouseColorSamplerLifetime.releaseQueued=true'));
 assert.ok(source.indexOf('showSamplerWithSelectionHandler:')<source.indexOf('mouseColorSamplerLifetime.callbackEntered=true'));
 const probe=native.match(/static napi_value testColorSamplerPresentation\([^\n]+\{([\s\S]*?)\n\}/)[1];
 assert.match(probe,/if\(colorSamplerLifetimeProbeAllowed\(\)\)\{/);assert.match(probe,/const BOOL weakAlive=mouseObservedColorSampler!=nil/);
 for(const field of ['diagnosticOnly','requestSerial',...fields,'activeReferencePresent','weakAlive'])assert.ok(probe.includes('"'+field+'"'),field);
 assert.doesNotMatch(probe,/mouseObservedColorSampler\s*=|mouseColorSamplerLifetime\.[a-zA-Z]+\s*=(?!=)|callbackReturned|callbackExited|deallocated/);
 for(const file of ['mouse-665-appearance-smoke.cjs','../tools/mouse665-controls-evidence.py'])assert.doesNotMatch(fs.readFileSync(path.join(__dirname,file),'utf8'),/mouseColorSamplerLifetime|weakAlive|activeReferencePresent|releaseTurnReached/,'lifetime is diagnostic, not acceptance');
});

test('sampler presentation retains only the actual installed AppKit helper without requesting access or posting input',()=>{
 const fs=require('node:fs'),path=require('node:path'),code=fs.readFileSync(path.join(__dirname,'mouse-native-menu.mm'),'utf8');
 const body=code.match(/static napi_value testColorSamplerPresentation\([^\n]+\{([\s\S]*?)\n\}/)[1];
 assert.match(body,/windowNumberAtPoint:NSMakePoint\(x,primaryTop-y\) belowWindowWithWindowNumber:0/);
 assert.match(body,/target=presentationWindowMetadata\(e,targetWindowNumber\)/);
 assert.match(body,/napi_get_named_property\(e,target,"ownerPID",&owner\)/);
 assert.match(body,/if\(ownerPID!=NSProcessInfo.processInfo.processIdentifier\)\{napi_create_object\(e,&target\)/);
 assert.match(body,/actual=ownerPID==NSProcessInfo.processInfo.processIdentifier\?colorSamplerProcessExecutable\(ownerPID\):nil/);
 const identity=code.match(/static NSString\* colorSamplerProcessExecutable\([^\n]+\{([\s\S]*?)\n\}/)[1];
 assert.match(identity,/\[NSRunningApplication runningApplicationWithProcessIdentifier:pid\]/);
 assert.match(identity,/!application\|\|application.processIdentifier!=pid\|\|application.terminated\|\|!application.executableURL.isFileURL/);
 assert.match(identity,/application.executableURL.path.stringByResolvingSymlinksInPath/);
 assert.doesNotMatch(code,/\blibproc\b|\bproc_pidpath\b/);
 assert.match(body,/\[NSBundle bundleForClass:NSColorSampler.class\]/);
 assert.match(body,/appKit.executableURL.path.stringByResolvingSymlinksInPath/);
 assert.match(body,/\[appKitExecutable stringByDeletingLastPathComponent\] stringByAppendingPathComponent:@"XPCServices\/ColorSampler.xpc"/);
 assert.match(body,/helper=resource\?\[NSBundle bundleWithPath:resource\]:nil/);
 assert.match(body,/expected=helper.executableURL.path.stringByResolvingSymlinksInPath/);
 assert.match(body,/helperPath hasPrefix:\[appKitPath stringByAppendingString:@"\/"\]/);
 assert.match(body,/expected hasPrefix:\[helperPath stringByAppendingString:@"\/"\]/);
 assert.match(body,/exists=insideAppKit&&insideHelper&&\[NSFileManager.defaultManager isExecutableFileAtPath:expected\]/);
 assert.match(body,/CGWindowListCopyWindowInfo\(kCGWindowListOptionOnScreenOnly\|kCGWindowListExcludeDesktopElements,kCGNullWindowID\)/);
 assert.match(body,/rows.count<=512/);assert.match(body,/if\(count>=16\)/);
 assert.match(body,/if\(!executablePath.length\|\|!\[executablePath isEqualToString:expected\]\)continue/);
 assert.ok(body.indexOf('isEqualToString:expected')<body.indexOf('napi_create_object(e,&item)'),'Filter helper identity before retaining any enumerated window metadata');
 assert.match(body,/!onScreen.boolValue\|\|alpha.doubleValue<=0/);
 assert.match(body,/!std::isfinite\(frame.origin.x\).*frame.size.height<=0/);
 assert.doesNotMatch(body,/kCGWindowName|kCGWindowOwnerName|application\.localizedName/);
 for(const field of ['appKitBundlePath','appKitBundleIdentifier','appKitExecutablePath','expectedBundlePath','expectedBundleIdentifier','expectedExecutablePath','expectedExecutableExists','expectedResourceWithinAppKit','ownerExecutablePath','ownerExecutableQuerySucceeded','helpers','helpersQuerySucceeded','helpersTruncated'])assert.ok(body.includes('"'+field+'"'),field);
 assert.doesNotMatch(body,/CGEventPost|CGWarpMouseCursorPosition|CGEventTapCreate|CGRequest\w*Access|\b(?:state|suppressTitleChrome|sleep|usleep)\s*\(|dispatch_after|sendEvent:|makeKeyAndOrderFront|makeFirstResponder:|xpc_connection|kill\s*\(|launchApplication|\bloadAndReturnError/);
 assert.doesNotMatch(body,/"ready"|"delivered"|"eventTapReady"/,'Only presentation facts are emitted, never an input-readiness claim');
 for(const file of ['mouse-main.cjs','mouse-preload.cjs','mouse-color-picker.cjs','mouse-native/color-sampler-napi.h'])assert.equal(fs.readFileSync(path.join(__dirname,file),'utf8').includes('testColorSamplerPresentation'),false,'CI observation is not part of ordinary '+file);
 assert.match(code,/samplerProbe=\{"testColorSamplerPresentation",0,testColorSamplerPresentation,0,0,0,napi_default,0\}/);
});

test('sampler Escape diagnosis is exact65 notebook-only, passive, identity-bound and part of the native source fingerprint',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8');
 const source=read('mouse-native/test-sampler-escape-observer.h'),native=read('mouse-native-menu.mm');
 const guard=source.match(/static napi_value testSamplerEscapeTrace[^\n]+\{\n if\(([^\n]+)\)\{napi_throw_error/)[1];
 const refused=vm.runInNewContext('(lifetime,input,main)=>'+guard.replace('colorSamplerLifetimeProbeAllowed()','lifetime').replace('nativeInputProbeAllowed()','input').replace('NSThread.isMainThread','main'));
 for(const lifetime of [true,false])for(const input of [true,false])for(const main of [true,false])assert.equal(refused(lifetime,input,main),!(lifetime&&input&&main));
 assert.ok(source.indexOf('if(!colorSamplerLifetimeProbeAllowed()')<source.indexOf('napi_get_cb_info('));
 assert.match(source,/mouseColorSamplerRequestSerial!=static_cast<uint64_t>\(request\)/);assert.match(source,/mouseColorSamplerLifetime.requestSerial!=static_cast<uint64_t>\(request\)/);
 assert.match(source,/mouseColorSamplerLifetime.callbackEntered\|\|mouseEscapeMonitor/);
 assert.match(source,/CGWindowListCopyWindowInfo\(kCGWindowListOptionIncludingWindow,window\)/);
 assert.match(source,/!onScreen.boolValue/);assert.match(source,/!CGRectIntersectsRect\(frame,region\)/);assert.match(source,/!\[actual isEqualToString:expected\]/);
 assert.match(source,/CGPreflightListenEventAccess\(\)/);assert.match(source,/if\(!mouseSamplerEscapeListenAllowed\)break/);
 assert.match(source,/CGEventTapCreateForPid\(observer.pid,kCGTailAppendEventTap,kCGEventTapOptionListenOnly,CGEventMaskBit\(kCGEventKeyDown\)\|CGEventMaskBit\(kCGEventKeyUp\),observeMouseSamplerEscape,&observer\)/);
 assert.ok(source.indexOf('if(token!=mouseSamplerEscape.token)return event;')<source.indexOf('row.keyCode='),'Unrelated keys are not read into rows');
 assert.doesNotMatch(source,/CGEventTapEnable\s*\(|CGRequest\w*Access\s*\(|CGEventPost\s*\(|CGEventSetTimestamp\s*\(|CGEventSetFlags\s*\(|CGEventCreate|dispatch_async|dispatch_after|sleep\s*\(|sendEvent:|kill\s*\(|xpc_connection|kCGWindowName|kCGWindowOwnerName/);
 assert.match(source,/"tapBoundRecipientPid",observer.pid/);assert.match(source,/"sourcePid",row.sourcePid/);assert.match(source,/"targetPid",row.targetPid/);
 assert.match(source,/"quartzTimestamp",std::to_string\(row.timestamp\)/);assert.match(source,/"disabledTimeout",observer.disabledTimeout/);assert.match(source,/"disabledUserInput",observer.disabledUserInput/);
 assert.match(source,/if\(!mouseSamplerEscape.armed\)clearMouseSamplerEscape\("unavailable"\)/);assert.match(source,/if\(end\)clearMouseSamplerEscape\("end"\)/);
 assert.match(native,/clearMouseSamplerEscape\("window-closed"\)/);assert.match(native,/samplerEscapeProbe=\{"testSamplerEscapeTrace",0,testSamplerEscapeTrace,0,0,0,napi_default,0\}/);
 assert.match(read('mouse-native-build.cjs'),/'testSamplerEscapeTrace'/);
 const fingerprint=read('../tools/mouse665-macos-native.py');
 for(const file of ['test-sampler-escape-observer.h','sampler-escape-policy.h'])assert.equal(fingerprint.split("'desktop/mouse-native/"+file+"'").length-1,2,'compiled input must be fingerprinted and excluded from runtime ASAR');
 for(const file of ['mouse-main.cjs','mouse-preload.cjs','mouse-color-picker.cjs','../tools/mouse665-controls-evidence.py'])assert.equal(read(file).includes('testSamplerEscapeTrace'),false,'diagnostic API is not UI or a functional acceptance shortcut');
 const lifecycle=read('mouse-native/color-sampler-napi.h');for(const [flag,phase] of [['callbackEntered',0],['releaseQueued',1],['releaseTurnReached',2]])assert.match(lifecycle,new RegExp('mouseColorSamplerLifetime\\.'+flag+'=true;\\n +if\\(observeLifetime\\)noteMouseSamplerEscapePhase\\(serial,'+phase+'\\);'));
});

test('the two CI Escape observers refuse coexistence in either begin order before any token can be replaced',()=>{
 const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
 const sampler=fs.readFileSync(path.join(__dirname,'mouse-native/test-sampler-escape-observer.h'),'utf8');
 const fullscreen=fs.readFileSync(path.join(__dirname,'mouse-native/test-escape-observer.h'),'utf8');
 const active=sampler.match(/static bool mouseSamplerEscapeRecordingActive\(\)\{return ([^;]+);\}/)[1];
 const fullscreenGuard=fullscreen.match(/if\((mouseEscapeMonitor\|\|[^\n]+)\)\{/)[1];
 const samplerGuard=sampler.match(/if\((!mouseWindow\|\|!mouseWindow.contentView[^\n]+)\)break;/)[1].replaceAll('static_cast<uint64_t>(request)','request');
 const window={contentView:{},windowNumber:123,isKeyWindow:true,firstResponder:{}};
 const context={mouseWindow:window,NSApp:{isActive:true,keyWindow:window},mouseEscapeMonitor:null,mouseSamplerEscapeBegun:false,mouseSamplerEscapeStopped:true,mouseColorSamplerActive:true,mouseActiveColorSampler:{},mouseColorSamplerRequestSerial:2,mouseColorSamplerLifetime:{requestSerial:2,callbackEntered:false},request:2};
 context.mouseSamplerEscapeRecordingActive=()=>vm.runInNewContext(active,context);
 const refused=guard=>!!vm.runInNewContext(guard,context);
 assert.equal(refused(fullscreenGuard),false);assert.equal(refused(samplerGuard),false);
 context.mouseSamplerEscapeBegun=true;context.mouseSamplerEscapeStopped=false;
 assert.equal(refused(fullscreenGuard),true,'sampler first blocks fullscreen begin');
 context.mouseSamplerEscapeStopped=true;assert.equal(refused(fullscreenGuard),false,'stopped diagnostic no longer owns a token');
 context.mouseEscapeMonitor={};assert.equal(refused(samplerGuard),true,'fullscreen first blocks sampler begin');
 assert.ok(fullscreen.indexOf(fullscreenGuard)<fullscreen.indexOf('mouseEscapeSerial++;'),'refusal occurs before assigning a fullscreen token');
 assert.ok(sampler.indexOf(samplerGuard)<sampler.indexOf('CGEventTapCreateForPid(observer.pid'),'refusal occurs before creating either sampler tap');
});
