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

test('sampler lifetime and cache diagnosis is request-bound and limited to installed65 notebook CI',()=>{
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
 assert.match(source,/if\(observeLifetime\)\{\s+mouseObservedColorSampler=sampler;mouseColorSamplerLifetime=\{serial,false,false,false\};/);
 assert.match(source,/mouseColorSamplerLifetime.instanceSerial=mouseColorSamplerCacheObservation.instanceSerial/);
 assert.match(source,/mouseColorSamplerLifetime.ownerWindowNumber=mouseColorSamplerCacheObservation.ownerWindowNumber;mouseColorSamplerLifetime.reusedInstance=reusedInstance/);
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
 for(const field of ['diagnosticOnly','requestSerial',...fields,'activeReferencePresent','weakAlive','instanceSerial','ownerWindowNumber','reusedInstance','cache','referencePresent','ownerAlive','ownerIsInstalledWindow','requestInstanceRetained','createdInstances','lastReleasedInstanceSerial','lastReleasedOwnerWindowNumber','lastReleaseReason'])assert.ok(probe.includes('"'+field+'"'),field);
 assert.doesNotMatch(probe,/mouseObservedColorSampler\s*=|mouseCachedColorSampler\s*=(?!=)|mouseColorSamplerCacheWindow\s*=(?!=)|mouseColorSampler(?:Lifetime|CacheObservation)\.[a-zA-Z]+\s*=(?!=)|callbackReturned|callbackExited|deallocated/);
 for(const file of ['mouse-665-appearance-smoke.cjs','../tools/mouse665-controls-evidence.py'])assert.doesNotMatch(fs.readFileSync(path.join(__dirname,file),'utf8'),/mouseColorSamplerLifetime|weakAlive|activeReferencePresent|releaseTurnReached|requestInstanceRetained|reusedInstance|lastReleasedInstanceSerial/,'lifetime and cache are diagnostic, not acceptance');
});

test('window sampler cache reuses only its owner and leaves active completion intact across close and replacement',
 {skip:process.platform==='win32'},()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process');
 const native=fs.readFileSync(path.join(__dirname,'mouse-native-menu.mm'),'utf8'),source=fs.readFileSync(path.join(__dirname,'mouse-native/color-sampler-napi.h'),'utf8');
 const storage=native.slice(native.indexOf('static NSColorSampler* mouseActiveColorSampler='),native.indexOf('static NSApplicationPresentationOptions savedOptions'));
 assert.match(storage,/static NSColorSampler\* mouseCachedColorSampler=nil/);assert.match(storage,/static __weak NSWindow\* mouseColorSamplerCacheWindow=nil/);
 const installed=native.match(/( for\(id token in observers\)\[NSNotificationCenter.defaultCenter removeObserver:token\];observers=nil;\n bindMouseColorSamplerWindow\(w\);clearPaneTrim\(\);windowClosing=NO;mouseWindow=w;)/)?.[1];assert.ok(installed);
 const closed=native.match(/NSWindowWillCloseNotification[^\n]+usingBlock:\^\(NSNotification\* note\)\{([^\n]+)\}\]\];/)?.[1];assert.ok(closed);
 assert.ok(closed.startsWith('if(note.object!=mouseWindow)return;'),'an old close cannot clear the replacement window');
 const guard=source.match(/static napi_value pickColor[^\n]+\{\n if\(([^\n]+)\)\{/)?.[1];assert.ok(guard);
 const start=source.match(/ bool reusedInstance=false;([\s\S]*?)\n \/\/ Keep the request/)?.[0]?.split('\n // Keep the request')[0];assert.ok(start);
 const finish=source.slice(source.indexOf('void(^finish)(MouseColorSample*)=^(MouseColorSample* sample){')+'void(^finish)(MouseColorSample*)=^(MouseColorSample* sample){'.length,source.indexOf('\n };\n @try{'));assert.ok(finish);
 // Execute the production cache, request-start, completion and close bodies.
 // Only Objective-C reference/block syntax and external AppKit/N-API calls are
 // adapted. shared_ptr/weak_ptr model reference lifetime, not AppKit teardown.
 const adapt=text=>text.replaceAll('static __weak NSColorSampler*','static Weak<Sampler>').replaceAll('static __weak NSWindow*','static Weak<Window>')
  .replaceAll('NSColorSampler*','SamplerRef').replaceAll('NSWindow*','WindowRef').replaceAll('__block ','')
  .replaceAll('[NSColorSampler new]','std::make_shared<Sampler>()').replaceAll('window.windowNumber','window->windowNumber')
  .replaceAll('for(id token in observers)[NSNotificationCenter.defaultCenter removeObserver:token];observers=nil;','for(int token:observers)removeObserver(token);observers.clear();')
  .replaceAll('NSDate.date.timeIntervalSince1970*1000','clockAt').replace(/\bBOOL\b/g,'bool').replace(/\bNSInteger\b/g,'long')
  .replace(/\bYES\b/g,'true').replace(/\bNO\b/g,'false').replace(/\bnil\b/g,'nullptr');
 const model=String.raw`
#include <cassert>
#include <cstdint>
#include <cstring>
#include <memory>
#include <functional>
#include <vector>
struct Window {long windowNumber;bool keyWindow=true;};using WindowRef=std::shared_ptr<Window>;
int samplersAlive=0,samplersCreated=0;
struct Sampler {Sampler(){samplersAlive++;samplersCreated++;}~Sampler(){samplersAlive--;}};using SamplerRef=std::shared_ptr<Sampler>;
template<class T>struct Weak {
 std::weak_ptr<T> value;Weak(std::nullptr_t=nullptr){};
 Weak& operator=(const std::shared_ptr<T>& ref){value=ref;return *this;}
 Weak& operator=(std::nullptr_t){value.reset();return *this;}
 operator std::shared_ptr<T>()const{return value.lock();}explicit operator bool()const{return !value.expired();}
 std::shared_ptr<T> lock()const{return value.lock();}
 friend bool operator==(const Weak& a,const std::shared_ptr<T>& b){return a.lock()==b;}
 friend bool operator!=(const Weak& a,const std::shared_ptr<T>& b){return !(a==b);}
 friend bool operator==(const std::shared_ptr<T>& a,const Weak& b){return a==b.lock();}
 friend bool operator!=(const std::shared_ptr<T>& a,const Weak& b){return !(a==b);}
 friend bool operator==(const Weak& a,std::nullptr_t){return a.value.expired();}
 friend bool operator!=(const Weak& a,std::nullptr_t){return !a.value.expired();}
};
Weak<Window> mouseWindow;bool windowClosing=false,mainThread=true,appActive=true,lifetimeAllowed=true;
std::vector<int> observers;int removed=0,cleanupCalls=0;double clockAt=1700000000000;
void removeObserver(int){removed++;}void clearPaneTrim(){cleanupCalls++;}
void clearMouseSamplerEscape(const char*){cleanupCalls++;}void clearMouseScroll(){cleanupCalls++;}
void clearAccountMouseMonitor(){cleanupCalls++;}void restoreHover(){cleanupCalls++;}
struct Notification{WindowRef object;};
bool colorSamplerLifetimeProbeAllowed(){return lifetimeAllowed;}
struct MouseColorRequest {bool finishScheduled=false;};
int samplesAlive=0;struct MouseColorSample {bool failed=false,cancelled=true;MouseColorSample(){samplesAlive++;}~MouseColorSample(){samplesAlive--;}};
struct Completion {int calls=0,releases=0;bool accept=true;};constexpr int napi_ok=0,napi_tsfn_nonblocking=1,napi_tsfn_release=2;
std::vector<std::function<void()>> turns;int dispatch_get_main_queue(){return 1;}
void dispatch_async(int queue,std::function<void()> body){assert(queue==1);turns.push_back(body);}
int napi_call_threadsafe_function(Completion* c,MouseColorSample* s,int mode){assert(mode==1);c->calls++;if(!c->accept)return 1;delete s;return napi_ok;}
void napi_release_threadsafe_function(Completion* c,int mode){assert(mode==2);c->releases++;}
void noteMouseSamplerEscapePhase(uint64_t,unsigned){}
void drain(){assert(turns.size()==1);auto next=turns.front();turns.clear();next();}
`;
 const actual=adapt(storage)+'\nvoid installWindow(WindowRef w){'+adapt(installed)+'}\nvoid closeWindow(Notification note){'+adapt(closed)+'}\n'
  +'bool unavailable(){return '+guard.replaceAll('NSThread.isMainThread','mainThread').replaceAll('NSApp.active','appActive').replaceAll('mouseWindow.keyWindow','mouseWindow.lock()->keyWindow')+';}\n'
  +'struct Started {std::shared_ptr<SamplerRef> sampler;uint64_t serial;bool observe,reused;};\nStarted start(){assert(!unavailable());'+adapt(start)+'return {std::make_shared<SamplerRef>(sampler),serial,observeLifetime,reusedInstance};}\n'
  +'auto finishFor(std::shared_ptr<MouseColorRequest> request,std::shared_ptr<SamplerRef> sampler,uint64_t serial,bool observeLifetime,Completion* completion){return [=](MouseColorSample* sample){'
  +adapt(finish).replace(/\bsampler\b/g,'(*sampler)').replace('dispatch_async(dispatch_get_main_queue(),^{','dispatch_async(dispatch_get_main_queue(),[=]{')+'};}\n';
 const checks=String.raw`
int main(){
 auto a=std::make_shared<Window>(Window{101}),b=std::make_shared<Window>(Window{202});
 assert(unavailable());installWindow(a);assert(!unavailable()&&!mouseCachedColorSampler&&samplersCreated==0);
 // The unchanged native refusal covers focus, app state, thread and in-flight requests.
 mainThread=false;assert(unavailable());mainThread=true;appActive=false;assert(unavailable());appActive=true;a->keyWindow=false;assert(unavailable());a->keyWindow=true;
 auto first=start();std::weak_ptr<Sampler> firstWeak=*first.sampler;assert(!first.reused&&unavailable()&&samplersAlive==1);
 assert(mouseColorSamplerLifetime.instanceSerial==1&&mouseColorSamplerLifetime.ownerWindowNumber==101&&!mouseColorSamplerLifetime.reusedInstance);
 Completion c1;auto r1=std::make_shared<MouseColorRequest>();auto finish1=finishFor(r1,first.sampler,first.serial,first.observe,&c1);
 auto* selected=new MouseColorSample;selected->cancelled=false;finish1(selected);finish1(new MouseColorSample);assert(turns.size()==1&&samplesAlive==1&&mouseColorSamplerActive&&c1.calls==0);
 drain();assert(c1.calls==1&&c1.releases==1&&samplesAlive==0&&!mouseActiveColorSampler&&!*first.sampler&&!unavailable());
 assert(mouseCachedColorSampler&&!firstWeak.expired()&&mouseObservedColorSampler!=nullptr&&samplersAlive==1&&mouseColorSamplerLifetime.releaseTurnReached);
 // Same-window reinstall removes old observers while retaining that same instance.
 observers={1,2};installWindow(a);assert(removed==2&&observers.empty()&&mouseColorSamplerCacheObservation.instanceSerial==1);
 auto second=start();assert(second.reused&&*second.sampler==firstWeak.lock()&&samplersCreated==1&&mouseColorSamplerLifetime.reusedInstance);
 assert(mouseColorSamplerLifetime.requestSerial==2&&mouseColorSamplerLifetime.instanceSerial==1);
 finish1(new MouseColorSample);assert(turns.empty()&&samplesAlive==0&&mouseActiveColorSampler==*second.sampler&&c1.calls==1);
 Completion c2;auto finish2=finishFor(std::make_shared<MouseColorRequest>(),second.sampler,second.serial,second.observe,&c2);
 // Replacing the installed window releases only the cache. The old active
 // request keeps its original object and still excludes a concurrent request.
 observers={3,4,5};installWindow(b);assert(removed==5&&observers.empty()&&!mouseCachedColorSampler&&unavailable()&&samplersAlive==1);
 assert(mouseColorSamplerCacheObservation.lastReleasedInstanceSerial==1&&mouseColorSamplerCacheObservation.lastReleasedOwnerWindowNumber==101);
 assert(std::strcmp(mouseColorSamplerCacheObservation.lastReleaseReason,"window-replaced")==0);
 const int cleanups=cleanupCalls;closeWindow({a});assert(mouseWindow==b&&!windowClosing&&cleanupCalls==cleanups&&unavailable());
 finish2(new MouseColorSample);drain();assert(c2.calls==1&&c2.releases==1&&!mouseActiveColorSampler&&firstWeak.expired()&&samplersAlive==0);
 // A new owner receives a new instance, never the previous window's cache.
 auto third=start();assert(!third.reused&&samplersCreated==2&&mouseColorSamplerLifetime.instanceSerial==2&&mouseColorSamplerLifetime.ownerWindowNumber==202);
 auto thirdWeak=std::weak_ptr<Sampler>(*third.sampler);Completion c3;auto finish3=finishFor(std::make_shared<MouseColorRequest>(),third.sampler,third.serial,third.observe,&c3);
 closeWindow({a});assert(mouseWindow==b&&mouseCachedColorSampler==*third.sampler&&mouseColorSamplerCacheObservation.instanceSerial==2);
 // Closing during an active request drops the cache but does not finish or
 // cancel the request. Its original completion releases the remaining owners.
 observers={6};closeWindow({b});assert(mouseWindow==nullptr&&windowClosing&&removed==6&&!mouseCachedColorSampler&&unavailable());
 assert(!thirdWeak.expired()&&mouseActiveColorSampler&&turns.empty()&&c3.calls==0&&samplersAlive==1);
 assert(mouseColorSamplerCacheObservation.lastReleasedInstanceSerial==2&&mouseColorSamplerCacheObservation.lastReleasedOwnerWindowNumber==202);
 assert(std::strcmp(mouseColorSamplerCacheObservation.lastReleaseReason,"window-closed")==0);
 finish3(new MouseColorSample);drain();assert(thirdWeak.expired()&&samplersAlive==0&&c3.calls==1&&c3.releases==1&&samplesAlive==0);
 // Cache ownership does not own the window. An idle close releases the only
 // sampler reference; a denied Node callback still releases its sample once.
 installWindow(b);auto fourth=start();Completion c4;c4.accept=false;
 auto finish4=finishFor(std::make_shared<MouseColorRequest>(),fourth.sampler,fourth.serial,fourth.observe,&c4);auto* undeliveredSelected=new MouseColorSample;undeliveredSelected->cancelled=false;finish4(undeliveredSelected);drain();
 assert(c4.calls==1&&c4.releases==1&&samplesAlive==0&&samplersAlive==1);
 closeWindow({b});assert(samplersAlive==0&&mouseObservedColorSampler==nullptr&&mouseColorSamplerCacheWindow==nullptr);
 auto weakWindow=std::weak_ptr<Window>(b);installWindow(b);b.reset();assert(weakWindow.expired()&&mouseColorSamplerCacheWindow==nullptr&&mouseWindow==nullptr);
 // Diagnostics remain optional and cannot annotate an earlier observed request.
 lifetimeAllowed=false;installWindow(a);const auto observedSerial=mouseColorSamplerLifetime.requestSerial;auto fifth=start();
 assert(!fifth.observe&&mouseColorSamplerLifetime.requestSerial==observedSerial);Completion c5;
 auto finish5=finishFor(std::make_shared<MouseColorRequest>(),fifth.sampler,fifth.serial,fifth.observe,&c5);finish5(new MouseColorSample);drain();
 closeWindow({a});assert(c5.calls==1&&c5.releases==1&&samplersAlive==0&&samplesAlive==0&&turns.empty());
 // Cancellation clears only the matching cache in the existing completion
 // turn. Until then, both the request and its cache still own the sampler.
 lifetimeAllowed=true;installWindow(a);auto cancelled=start();
 const auto cancelledInstance=mouseColorSamplerCacheObservation.instanceSerial;
 const int createdBeforeCancel=samplersCreated;
 std::weak_ptr<Sampler> cancelledWeak=*cancelled.sampler;Completion cancelledResult;
 auto cancelFinish=finishFor(std::make_shared<MouseColorRequest>(),cancelled.sampler,cancelled.serial,cancelled.observe,&cancelledResult);
 cancelFinish(new MouseColorSample);cancelFinish(new MouseColorSample);
 assert(turns.size()==1&&samplesAlive==1&&mouseCachedColorSampler==*cancelled.sampler&&mouseActiveColorSampler&&unavailable()&&cancelledResult.calls==0);
 drain();assert(cancelledWeak.expired()&&!mouseCachedColorSampler&&!*cancelled.sampler&&!mouseActiveColorSampler&&!unavailable());
 assert(cancelledResult.calls==1&&cancelledResult.releases==1&&samplesAlive==0&&samplersAlive==0&&mouseColorSamplerCacheWindow==a);
 assert(mouseColorSamplerCacheObservation.lastReleasedInstanceSerial==cancelledInstance&&mouseColorSamplerCacheObservation.lastReleasedOwnerWindowNumber==101);
 assert(std::strcmp(mouseColorSamplerCacheObservation.lastReleaseReason,"request-cancelled")==0);
 // The next same-window request receives a fresh instance. Failure also drops
 // that exact cache, including an error after a non-cancelled color conversion.
 auto failed=start();assert(!failed.reused&&samplersCreated==createdBeforeCancel+1);
 std::weak_ptr<Sampler> failedWeak=*failed.sampler;Completion failedResult;
 const auto failedInstance=mouseColorSamplerCacheObservation.instanceSerial;
 auto failFinish=finishFor(std::make_shared<MouseColorRequest>(),failed.sampler,failed.serial,failed.observe,&failedResult);
 auto* failedSample=new MouseColorSample;failedSample->cancelled=false;failedSample->failed=true;failFinish(failedSample);
 assert(mouseCachedColorSampler==*failed.sampler&&!failedWeak.expired()&&failedResult.calls==0);
 drain();assert(failedWeak.expired()&&!mouseCachedColorSampler&&samplersAlive==0&&samplesAlive==0&&mouseColorSamplerCacheWindow==a);
 assert(failedResult.calls==1&&failedResult.releases==1&&mouseColorSamplerCacheObservation.lastReleasedInstanceSerial==failedInstance);
 assert(std::strcmp(mouseColorSamplerCacheObservation.lastReleaseReason,"request-failed")==0);
 // A completion for the old owner cannot evict a different instance already
 // bound to a replacement window. The original active-request guard persists.
 b=std::make_shared<Window>(Window{202}); // The earlier weak-owner check reset b.
 auto old=start();std::weak_ptr<Sampler> oldWeak=*old.sampler;Completion oldResult;
 auto oldFinish=finishFor(std::make_shared<MouseColorRequest>(),old.sampler,old.serial,old.observe,&oldResult);
 oldFinish(new MouseColorSample);installWindow(b);assert(unavailable()&&!mouseCachedColorSampler);
 bool replacementReused=false;auto replacement=mouseColorSamplerForWindow(b,replacementReused);
 const auto replacementInstance=mouseColorSamplerCacheObservation.instanceSerial;
 assert(!replacementReused&&replacement!=*old.sampler&&samplersAlive==2);
 drain();assert(oldWeak.expired()&&mouseCachedColorSampler==replacement&&samplersAlive==1&&samplesAlive==0&&oldResult.calls==1&&oldResult.releases==1);
 assert(mouseColorSamplerCacheObservation.instanceSerial==replacementInstance&&mouseColorSamplerCacheObservation.ownerWindowNumber==202);
 assert(std::strcmp(mouseColorSamplerCacheObservation.lastReleaseReason,"window-replaced")==0);
 closeWindow({b});replacement.reset();assert(samplersAlive==0&&!mouseCachedColorSampler&&!mouseActiveColorSampler&&turns.empty());
}
`;
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-sampler-cache-')),file=path.join(directory,'test.cc'),binary=path.join(directory,'test');
 try{fs.writeFileSync(file,model+actual+checks);cp.execFileSync('c++',['-std=c++17','-Wall','-Wextra','-Werror',file,'-o',binary],{stdio:'pipe',timeout:30000});cp.execFileSync(binary,[],{stdio:'pipe',timeout:5000});}
 finally{fs.rmSync(directory,{recursive:true,force:true});}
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
 assert.match(source,/const CGEventMask mask=click\?\(CGEventMaskBit\(kCGEventMouseMoved\)\|CGEventMaskBit\(kCGEventLeftMouseDown\)\|CGEventMaskBit\(kCGEventLeftMouseUp\)\):\(CGEventMaskBit\(kCGEventKeyDown\)\|CGEventMaskBit\(kCGEventKeyUp\)\)/);
 assert.match(source,/CGEventTapCreateForPid\(observer.pid,kCGTailAppendEventTap,kCGEventTapOptionListenOnly,mask,observeMouseSamplerEscape,&observer\)/);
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
