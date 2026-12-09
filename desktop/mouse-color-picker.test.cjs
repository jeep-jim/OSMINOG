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


test('sampler click diagnosis tags only the existing point-bound posts and observes actual button state without changing input',()=>{
 const fs=require('node:fs'),path=require('node:path');
 const native=fs.readFileSync(path.join(__dirname,'mouse-native-menu.mm'),'utf8'),observer=fs.readFileSync(path.join(__dirname,'mouse-native/test-sampler-escape-observer.h'),'utf8');
 const click=native.slice(native.indexOf('static napi_value testClick('),native.indexOf('static napi_value testRightClick('));
 assert.equal(click.split('markMouseSamplerSelectionPost(event)').length-1,1);
 assert.match(click,/for\(CGEventType type : \{kCGEventMouseMoved,kCGEventLeftMouseDown,kCGEventLeftMouseUp\}\)/);
 assert.ok(click.indexOf('CGEventSetIntegerValueField(event,kCGMouseEventClickState,1)')<click.indexOf('markMouseSamplerSelectionPost(event)'));
 assert.ok(click.indexOf('markMouseSamplerSelectionPost(event)')<click.indexOf('CGEventPost(kCGHIDEventTap,event)'));
 assert.equal(click.split('CGEventPost(').length-1,1);
 assert.doesNotMatch(click,/dispatch_(?:async|after)\s*\(|sleep\s*\(|setTimeout\s*\(|makeKey|\.focus\s*\(|CGEventSetTimestamp|CGEventSetFlags/);
 assert.match(observer,/const bool click=std::strcmp\(action,"click"\)==0,begin=std::strcmp\(action,"begin"\)==0\|\|click/);
 assert.match(observer,/if\(!mouseSamplerEscape.armed\|\|!mouseSamplerEscape.selectionClick\|\|!event\)return/);
 assert.match(observer,/postClick\(mouseColorSamplerRequestSerial,CGEventGetType\(event\),point.x,point.y/);
 assert.match(observer,/mouseSamplerEscape.phase\(serial,phase,samplerEscapeWallTime\(\),samplerEscapeUptime\(\),NSEvent.pressedMouseButtons/);
 assert.match(observer,/CGEventSourceButtonState\(kCGEventSourceStateCombinedSessionState,kCGMouseButtonLeft\)/);
 assert.match(observer,/boolean\(e,result,"stateObserved",row.stateObserved\);if\(row.stateObserved\)/,'unmeasured post fields are not presented as measured state');
});

test('actual sampler policy preserves Escape and bounds click correlation, point, request, routes and passive state',
 {skip:process.platform==='win32'},()=>{
 const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process');
 const policy=fs.readFileSync(path.join(__dirname,'mouse-native/sampler-escape-policy.h'),'utf8');
 const checks=String.raw`
#include <cassert>
#include <limits>
int main(){
 MouseSamplerEscapePolicy escape;
 assert(escape.arm(1,2,100,200,1000));
 assert(!escape.selectionClick&&escape.postClick(2,5,88,193,0,1,1000,1001)==0);
 assert(escape.post(2,10,53,0,11,1001,1001)==1);
 assert(escape.post(2,11,53,0,12,1002,1002)==1);
 assert(escape.post(2,11,53,0,13,1003,1003)==0&&escape.extraPost==1&&escape.postCount==2);
 MouseSamplerEscapeRow key;key.type=10;key.keyCode=53;key.timestamp=11;key.sourcePid=100;key.targetPid=200;
 assert(escape.observe(1,2,1,key,1004));
 assert(std::string(escape.classification(1,key))=="observed-bound-route");
 auto badKey=key;badKey.keyCode=0;assert(!escape.observe(1,2,1,badKey,1005)&&escape.taggedOtherKey==1);
 assert(escape.expires==16001&&escape.live(2,16001)&&!escape.live(2,16002));

 MouseSamplerEscapePolicy click;
 assert(!click.arm(2,3,100,100,1000,true,88,193));
 assert(!click.arm(2,3,100,200,1000,true,std::numeric_limits<double>::quiet_NaN(),193));
 assert(click.arm(2,3,100,200,1000,true,88,193));
 assert(click.post(3,10,53,0,1,1000,1000)==0&&click.postCount==0);
 assert(click.postClick(3,5,89,193,0,1,1001,1001)==0&&click.pointMismatch==1);
 assert(click.postClick(3,1,88,193,0,1,1001,1001)==0&&click.extraPost==1);
 for(int i=0;i<3;i++){
  const int types[3]={5,1,2};assert(click.postClick(3,types[i],88,193,0,20+i,1002+i,1002+i)==2);
 }
 assert(click.postCount==3&&click.expires==16002);
 assert(click.postClick(3,2,88,193,0,24,1005,1005)==0&&click.extraPost==2);
 MouseSamplerEscapeRow row;row.type=1;row.timestamp=21;row.sourcePid=100;row.targetPid=200;row.screenX=88;row.screenY=193;
 row.stateObserved=true;row.pressedMouseButtons=1;row.primaryDown=true;row.appActive=true;row.keyWindow=false;
 assert(!click.observe(1,3,999,row,1006)&&click.eventCount[1]==0);
 assert(click.observe(1,3,2,row,1006)&&click.eventCount[1]==1);
 assert(std::string(click.classification(1,row))=="observed-bound-route");
 assert(click.events[1][0].stateObserved&&click.events[1][0].primaryDown&&click.events[1][0].pressedMouseButtons==1&&!click.events[1][0].keyWindow);
 auto differentTimestamp=row;differentTimestamp.timestamp=123456;
 assert(std::string(click.classification(1,differentTimestamp))=="original-fields-differ");
 auto unset=row;unset.targetPid=0;assert(click.observe(1,3,2,unset,1007));
 assert(std::string(click.classification(1,unset))=="unknown-pid");
 for(int kind=0;kind<6;kind++){
  auto copy=click;auto bad=row;uint64_t request=3;double at=1008;
  if(kind==0)bad.sourcePid=999;
  if(kind==1)bad.targetPid=999;
  if(kind==2)bad.screenX=87;
  if(kind==3)bad.type=10;
  if(kind==4)request=4;
  if(kind==5)at=16003;
  assert(!copy.observe(1,request,2,bad,at)&&copy.eventCount[1]==click.eventCount[1]);
 }
 auto bounded=click;for(int i=0;i<6;i++)assert(bounded.observe(1,3,2,row,1010+i));
 assert(!bounded.observe(1,3,2,row,1020)&&bounded.truncated&&bounded.overflow==1);
 click.phase(3,0,1009,1009,1,true,true,true);
 click.phase(3,1,1010,1010,0,false,true,true);
 click.phase(3,2,1011,1011,0,false,true,false);
 assert(click.phaseCount==3&&click.phases[0].primaryDown&&click.phases[0].pressedMouseButtons==1);
 assert(!click.phases[1].primaryDown&&!click.phases[2].keyWindow);
 assert(click.live(3,16002)&&!click.live(3,16003)&&click.expired);
}
`;
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-sampler-input-')),file=path.join(directory,'test.cc'),binary=path.join(directory,'test');
 try{fs.writeFileSync(file,'#include <string>\n'+policy+checks);cp.execFileSync('c++',['-std=c++17','-Wall','-Wextra','-Werror',file,'-o',binary],{stdio:'pipe',timeout:30000});cp.execFileSync(binary,[],{stdio:'pipe',timeout:5000});}
 finally{fs.rmSync(directory,{recursive:true,force:true});}
});
