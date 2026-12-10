// Diagnostic only. Builds an owned AppKit window, without Electron or Mouse
// renderer/window-chrome code. The current arm includes the unchanged production
// sampler header and exact cache slice. The reference arm compiles those and the
// Node-API adapter out, using a local public NSColorSampler without callback/cache
// ownership as in WebKit platformPickColorFromScreen, commit 03c2777325c25eba.
#import <AppKit/AppKit.h>
#import <ApplicationServices/ApplicationServices.h>
#import <CommonCrypto/CommonDigest.h>
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <libproc.h>
#include <unistd.h>

static NSMutableDictionary *report, *requestRow;
static NSMutableArray *requests;
static NSString *outputDirectory, *helperExecutable;
static __weak NSWindow *mouseWindow;
static double wall(){ return NSDate.date.timeIntervalSince1970 * 1000; }
static double monotonic(){ return NSProcessInfo.processInfo.systemUptime * 1000; }
static NSDictionary *pointJSON(CGPoint p){ return @{ @"x":@(p.x), @"y":@(p.y) }; }
static NSDictionary *rectJSON(CGRect r){ return @{ @"x":@(r.origin.x), @"y":@(r.origin.y), @"width":@(r.size.width), @"height":@(r.size.height) }; }
static void save(){
 NSError *error=nil; NSData *data=[NSJSONSerialization dataWithJSONObject:report options:NSJSONWritingPrettyPrinted error:&error];
 if(!data || ![data writeToFile:[outputDirectory stringByAppendingPathComponent:@"report.json"] options:NSDataWritingAtomic error:&error]){
  fprintf(stderr,"Cannot preserve diagnostic receipt\n"); exit(3);
 }
}
static void finishFailure(NSString *message){
 report[@"status"]=@"FAILED"; report[@"failure"]=message; report[@"finishedAt"]=@(wall());
 if(requestRow){ requestRow[@"failure"]=message; requestRow[@"failedAt"]=@(wall()); }
 save(); fprintf(stderr,"SAMPLER_DIAGNOSTIC_FAILED %s\n",message.UTF8String); exit(1);
}
#ifndef MOUSE_SAMPLER_REFERENCE
#error The diagnostic runner must select one explicit ownership arm
#endif
#if !MOUSE_SAMPLER_REFERENCE
static bool colorSamplerLifetimeProbeAllowed(){ return true; }
static void noteMouseSamplerEscapePhase(uint64_t serial,int phase){
 if(!requestRow)return;
 [requestRow[@"phases"] addObject:@{ @"serial":@(serial), @"phase":@(phase), @"at":@(wall()), @"monotonicMs":@(monotonic()),
  @"appActive":@(NSApp.active), @"keyWindow":@(mouseWindow.keyWindow), @"pressedMouseButtons":@(NSEvent.pressedMouseButtons) }];
}
#include "sampler-cache.inc"

// This adapter does not manufacture a native result: the exact production
// NSColorSampler callback supplies every selected color or cancellation.
using napi_env=void*; using napi_value=id; using napi_callback_info=void*; using napi_deferred=uint64_t*;
static constexpr int napi_ok=0,napi_tsfn_nonblocking=0,napi_tsfn_release=0;
static constexpr size_t NAPI_AUTO_LENGTH=static_cast<size_t>(-1);
struct DiagnosticTSFN {
 void *finalizeData=nullptr,*context=nullptr;
 void (*finalize)(napi_env,void*,void*)=nullptr;
 void (*call)(napi_env,napi_value,void*,void*)=nullptr;
};
using napi_threadsafe_function=DiagnosticTSFN*;
static int napi_create_promise(napi_env,napi_deferred *deferred,napi_value *value){ *deferred=new uint64_t(mouseColorSamplerRequestSerial+1);*value=[NSMutableDictionary dictionary];return napi_ok; }
static int napi_create_object(napi_env,napi_value *value){ *value=[NSMutableDictionary dictionary];return napi_ok; }
static int napi_create_string_utf8(napi_env,const char *text,size_t,napi_value *value){ *value=[NSString stringWithUTF8String:text];return napi_ok; }
static int napi_get_boolean(napi_env,bool boolean,napi_value *value){ *value=@(boolean);return napi_ok; }
static int napi_set_named_property(napi_env,napi_value object,const char *key,napi_value value){ [(NSMutableDictionary*)object setObject:value forKey:[NSString stringWithUTF8String:key]];return napi_ok; }
static int napi_create_error(napi_env,napi_value,napi_value message,napi_value *value){ *value=@{ @"message":message };return napi_ok; }
static int napi_throw_error(napi_env,const char*,const char *message){ finishFailure([NSString stringWithUTF8String:message]);return 1; }
static int deliver(napi_deferred deferred,napi_value value,bool rejected){
 if(!requestRow || [requestRow[@"serial"] unsignedLongLongValue]!=*deferred)finishFailure(@"Result crossed request identity");
 requestRow[@"result"]=value;requestRow[@"rejected"]=@(rejected);requestRow[@"resultAt"]=@(wall());requestRow[@"resultMonotonicMs"]=@(monotonic());delete deferred;return napi_ok;
}
static int napi_resolve_deferred(napi_env,napi_deferred deferred,napi_value value){return deliver(deferred,value,false);}
static int napi_reject_deferred(napi_env,napi_deferred deferred,napi_value value){return deliver(deferred,value,true);}
static int napi_create_threadsafe_function(napi_env,napi_value,napi_value,napi_value,size_t,size_t,void *data,
 void (*finalize)(napi_env,void*,void*),void *context,void (*call)(napi_env,napi_value,void*,void*),napi_threadsafe_function *result){
 auto *function=new DiagnosticTSFN;function->finalizeData=data;function->finalize=finalize;function->context=context;function->call=call;*result=function;return napi_ok;
}
static int napi_call_threadsafe_function(napi_threadsafe_function function,void *value,int){
 dispatch_async(dispatch_get_main_queue(),^{ function->call(reinterpret_cast<void*>(1),nil,function->context,value); });return napi_ok;
}
static int napi_release_threadsafe_function(napi_threadsafe_function function,int){
 dispatch_async(dispatch_get_main_queue(),^{ function->finalize(reinterpret_cast<void*>(1),function->finalizeData,nullptr);delete function; });return napi_ok;
}
#include "color-sampler-napi.h"
static NSString *ownershipMode(){return @"current";}
static uint64_t requestSerial(){return mouseColorSamplerRequestSerial;}
static uint64_t completedSerial(){return mouseColorSamplerCompletedSerial;}
static BOOL requestActive(){return mouseColorSamplerActive;}
static BOOL callbackEntered(){return mouseColorSamplerLifetime.callbackEntered;}
static BOOL releaseTurnReached(){return mouseColorSamplerLifetime.releaseTurnReached;}
static NSString *disposition(){return [NSString stringWithUTF8String:mouseColorSamplerDisposition];}
static double completedAt(){return mouseColorSamplerCompletedAt;}
static NSDictionary *lifetime(){
 return @{ @"policy":@"Source48 cache and request ownership", @"weakAlive":@(mouseObservedColorSampler!=nil), @"activeReference":@(mouseActiveColorSampler!=nil),
  @"cacheReference":@(mouseCachedColorSampler!=nil), @"instanceSerial":@(mouseColorSamplerLifetime.instanceSerial),
  @"reusedInstance":@(mouseColorSamplerLifetime.reusedInstance), @"releaseTurnReached":@(mouseColorSamplerLifetime.releaseTurnReached),
  @"cacheReleaseReason":[NSString stringWithUTF8String:mouseColorSamplerCacheObservation.lastReleaseReason] };
}
static void invokeSampler(){pickColor(reinterpret_cast<void*>(1),nullptr);}
static void bindSamplerWindow(NSWindow *window){bindMouseColorSamplerWindow(window);}
#else
// This branch has no NAPI, cached sampler, request-retained sampler, deferred
// Mouse finish block, or strong reference captured by the AppKit callback.
// The local variable is explicitly cleared after show returns, equivalent to
// WebKit's local adoptNS RetainPtr reaching the end of platformPickColorFromScreen.
// Only the weak diagnostic reference observes AppKit's actual object lifetime.
static __weak NSColorSampler *referenceObserved=nil;
static uint64_t referenceSerial=0,referenceCompletedSerial=0;
static BOOL referenceActive=NO,referenceCallbackEntered=NO;
static double referenceCompletedAt=0;
static NSString *referenceDisposition=@"none";
static NSString *ownershipMode(){return @"reference";}
static uint64_t requestSerial(){return referenceSerial;}
static uint64_t completedSerial(){return referenceCompletedSerial;}
static BOOL requestActive(){return referenceActive;}
static BOOL callbackEntered(){return referenceCallbackEntered;}
static BOOL releaseTurnReached(){return NO;}
static NSString *disposition(){return referenceDisposition;}
static double completedAt(){return referenceCompletedAt;}
static NSDictionary *lifetime(){
 return @{ @"policy":@"Local public sampler; no callback or cache ownership", @"weakAlive":@(referenceObserved!=nil),
  @"activeReference":@NO, @"cacheReference":@NO, @"instanceSerial":@(referenceSerial), @"reusedInstance":@NO,
  @"releaseTurnReached":@NO, @"deferredReleaseUsed":@NO, @"cacheReleaseReason":@"no-cache" };
}
static void invokeSampler(){
 if(!NSThread.isMainThread||!mouseWindow.keyWindow||!NSApp.active||referenceActive)finishFailure(@"Reference sampler requires an idle owned foreground window");
 const uint64_t serial=++referenceSerial;referenceActive=YES;referenceCallbackEntered=NO;referenceDisposition=@"pending";
 NSColorSampler *sampler=[[NSColorSampler alloc] init];referenceObserved=sampler;
 if(!sampler)finishFailure(@"Reference sampler allocation failed");
 [sampler showSamplerWithSelectionHandler:^(NSColor *selectedColor){
  if(!NSThread.isMainThread||serial!=referenceSerial||[requestRow[@"serial"] unsignedLongLongValue]!=serial||referenceCallbackEntered)finishFailure(@"Reference callback crossed its original request");
  referenceCallbackEntered=YES;referenceActive=NO;referenceCompletedSerial=serial;referenceCompletedAt=wall();
  NSMutableDictionary *result=[NSMutableDictionary dictionary];BOOL rejected=NO;
  if(!selectedColor){result[@"cancelled"]=@YES;referenceDisposition=@"cancelled";}
  else{
   NSColor *rgb=[selectedColor colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
   if(!rgb){result[@"message"]=@"Reference color conversion failed";rejected=YES;referenceDisposition=@"error";}
   else{
    const auto byte=[](CGFloat value){return (unsigned)std::round(std::clamp((double)value,0.0,1.0)*255.0);};
    result[@"color"]=[NSString stringWithFormat:@"#%02X%02X%02X",byte(rgb.redComponent),byte(rgb.greenComponent),byte(rgb.blueComponent)];referenceDisposition=@"selected";
   }
  }
  [requestRow[@"phases"] addObject:@{ @"serial":@(serial), @"phase":@"public-reference-callback", @"at":@(wall()), @"monotonicMs":@(monotonic()),
   @"appActive":@(NSApp.active), @"keyWindow":@(mouseWindow.keyWindow), @"pressedMouseButtons":@(NSEvent.pressedMouseButtons) }];
  requestRow[@"result"]=result;requestRow[@"rejected"]=@(rejected);requestRow[@"resultAt"]=@(wall());requestRow[@"resultMonotonicMs"]=@(monotonic());
 }];
 requestRow[@"showReturnedAt"]=@(wall());
 sampler=nil;
 requestRow[@"localOwnershipEndedAt"]=@(wall());requestRow[@"weakAliveAfterLocalRelease"]=@(referenceObserved!=nil);
}
static void bindSamplerWindow(NSWindow*){}
#endif

@interface DiagnosticWindow:NSWindow
@end
@implementation DiagnosticWindow
- (BOOL)canBecomeKeyWindow{return YES;}
- (BOOL)canBecomeMainWindow{return YES;}
@end
@interface DiagnosticView:NSView
@property BOOL dark;
@end
@implementation DiagnosticView
- (BOOL)isOpaque{return YES;}
- (void)drawRect:(NSRect)dirty{
 (void)dirty;[(self.dark?[NSColor colorWithSRGBRed:.08 green:.10 blue:.13 alpha:1]:NSColor.whiteColor) setFill];NSRectFill(self.bounds);
 [[NSColor colorWithSRGBRed:57.0/255 green:122.0/255 blue:197.0/255 alpha:1] setFill];NSRectFill(NSMakeRect(24,self.bounds.size.height-152,128,128));
}
@end

static CGRect ownBounds(){
 NSRect viewRect=[mouseWindow.contentView convertRect:mouseWindow.contentView.bounds toView:nil];
 NSRect screenRect=[mouseWindow convertRectToScreen:viewRect];CGFloat top=NSScreen.screens.firstObject.frame.size.height;
 return CGRectMake(screenRect.origin.x,top-NSMaxY(screenRect),screenRect.size.width,screenRect.size.height);
}
static NSString *processExecutable(pid_t pid){ char path[PROC_PIDPATHINFO_MAXSIZE]={};int size=proc_pidpath(pid,path,sizeof(path));return size>0?[NSString stringWithUTF8String:path]:@""; }
static NSArray *helpers(){
 NSArray *windows=CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly|kCGWindowListExcludeDesktopElements,kCGNullWindowID));
 if(!windows || windows.count>512)finishFailure(@"WindowServer observation unavailable or unbounded");
 NSMutableArray *found=[NSMutableArray array];
 for(NSDictionary *item in windows){
  pid_t pid=[item[(__bridge NSString*)kCGWindowOwnerPID] intValue];if(pid<=0 || pid==getpid())continue;
  NSString *path=processExecutable(pid);if(![path isEqualToString:helperExecutable])continue;
  NSNumber *alpha=item[(__bridge NSString*)kCGWindowAlpha],*number=item[(__bridge NSString*)kCGWindowNumber];CGRect bounds;
  if(![item[(__bridge NSString*)kCGWindowIsOnscreen] boolValue] || alpha.doubleValue<=0 || !CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)item[(__bridge NSString*)kCGWindowBounds],&bounds))continue;
  [found addObject:@{ @"pid":@(pid), @"windowNumber":number, @"alpha":alpha, @"bounds":rectJSON(bounds), @"executable":path, @"onScreen":@YES }];
 }
 if(found.count>16)finishFailure(@"Unexpected helper count");return found;
}
static NSDictionary *observation(){
 CGEventRef event=CGEventCreate(nullptr);CGPoint pointer=event?CGEventGetLocation(event):CGPointMake(NAN,NAN);if(event)CFRelease(event);
 return @{ @"at":@(wall()), @"monotonicMs":@(monotonic()), @"pid":@(getpid()), @"windowNumber":@(mouseWindow.windowNumber),
  @"styleMask":@((unsigned long long)mouseWindow.styleMask), @"appActive":@(NSApp.active), @"keyWindow":@(mouseWindow.keyWindow),
  @"ownBounds":rectJSON(ownBounds()), @"pointer":pointJSON(pointer), @"active":@(requestActive()),
  @"requestSerial":@(requestSerial()), @"completedSerial":@(completedSerial()),
  @"disposition":disposition(), @"completedAt":@(completedAt()), @"lifetime":lifetime(), @"helpers":helpers() };
}
struct Observer {CFMachPortRef tap=nullptr;CFRunLoopSourceRef source=nullptr;pid_t pid=0;};
static Observer observers[2];static int64_t token=0;static BOOL keyUpPending=NO;
static NSDictionary *eventFacts(CGEventRef event,NSString *kind,pid_t observer=0){
 return @{ @"kind":kind, @"at":@(wall()), @"monotonicMs":@(monotonic()), @"type":@(CGEventGetType(event)),
  @"keyCode":@(CGEventGetIntegerValueField(event,kCGKeyboardEventKeycode)), @"timestampNs":[NSString stringWithFormat:@"%llu",(unsigned long long)CGEventGetTimestamp(event)],
  @"flags":[NSString stringWithFormat:@"%llu",(unsigned long long)CGEventGetFlags(event)], @"point":pointJSON(CGEventGetLocation(event)),
  @"sourcePid":@(CGEventGetIntegerValueField(event,kCGEventSourceUnixProcessID)), @"targetPid":@(CGEventGetIntegerValueField(event,kCGEventTargetUnixProcessID)),
  @"observerPid":@(observer), @"appActive":@(NSApp.active), @"keyWindow":@(mouseWindow.keyWindow),
  @"callbackEntered":@(callbackEntered()), @"releaseTurnReached":@(releaseTurnReached()) };
}
static CGEventRef observeEvent(CGEventTapProxy,CGEventType type,CGEventRef event,void *context){
 Observer *observer=static_cast<Observer*>(context);
 if(type==kCGEventTapDisabledByTimeout||type==kCGEventTapDisabledByUserInput){[requestRow[@"tapFailures"] addObject:@{ @"pid":@(observer->pid), @"type":@(type), @"at":@(wall()) }];return event;}
 if(event && CGEventGetIntegerValueField(event,kCGEventSourceUserData)==token && [requestRow[@"events"] count]<64)[requestRow[@"events"] addObject:eventFacts(event,@"observed",observer->pid)];
 return event;
}
static void closeObservers(){
 for(auto &observer:observers){if(observer.source){CFRunLoopRemoveSource(CFRunLoopGetMain(),observer.source,kCFRunLoopCommonModes);CFRelease(observer.source);observer.source=nullptr;}
  if(observer.tap){CFMachPortInvalidate(observer.tap);CFRelease(observer.tap);observer.tap=nullptr;}}
}
static void openObservers(pid_t helper){
 closeObservers();pid_t pids[2]={getpid(),helper};CGEventMask mask=CGEventMaskBit(kCGEventKeyDown)|CGEventMaskBit(kCGEventKeyUp)|CGEventMaskBit(kCGEventLeftMouseDown)|CGEventMaskBit(kCGEventLeftMouseUp)|CGEventMaskBit(kCGEventMouseMoved);
 for(int i=0;i<2;i++){auto &observer=observers[i];observer.pid=pids[i];observer.tap=CGEventTapCreateForPid(observer.pid,kCGTailAppendEventTap,kCGEventTapOptionListenOnly,mask,observeEvent,&observer);
  if(!observer.tap)finishFailure(@"Listen-only event tap unavailable");observer.source=CFMachPortCreateRunLoopSource(kCFAllocatorDefault,observer.tap,0);if(!observer.source)finishFailure(@"Event tap runloop source unavailable");
  CFRunLoopAddSource(CFRunLoopGetMain(),observer.source,kCFRunLoopCommonModes);if(!CGEventTapIsEnabled(observer.tap))finishFailure(@"Event tap is disabled");}
}
static void post(CGEventRef event){
 if(!event)finishFailure(@"Native input allocation failed");CGEventSetIntegerValueField(event,kCGEventSourceUserData,token);
 [requestRow[@"posts"] addObject:eventFacts(event,@"posted")];CGEventPost(kCGHIDEventTap,event);
}
static void pointer(CGPoint point){
 CGError error=CGWarpMouseCursorPosition(point);if(error!=kCGErrorSuccess)finishFailure(@"Owned pointer warp failed");
 CGEventRef event=CGEventCreateMouseEvent(nullptr,kCGEventMouseMoved,point,kCGMouseButtonLeft);post(event);CFRelease(event);
}
static void click(CGPoint point){
 if(CGWarpMouseCursorPosition(point)!=kCGErrorSuccess)finishFailure(@"Owned click warp failed");
 for(CGEventType type:{kCGEventMouseMoved,kCGEventLeftMouseDown,kCGEventLeftMouseUp}){CGEventRef event=CGEventCreateMouseEvent(nullptr,type,point,kCGMouseButtonLeft);CGEventSetIntegerValueField(event,kCGMouseEventClickState,1);post(event);CFRelease(event);}
}
static void escape(int duration){
 CGEventRef down=CGEventCreateKeyboardEvent(nullptr,53,true),up=CGEventCreateKeyboardEvent(nullptr,53,false);if(!down||!up)finishFailure(@"Escape allocation failed");
 CGEventSetFlags(down,0);CGEventSetFlags(up,0);requestRow[@"createdKeyEvents"]=@[eventFacts(down,@"created"),eventFacts(up,@"created")];
 post(down);CFRelease(down);
 if(duration==0){post(up);CFRelease(up);}
 else{keyUpPending=YES;dispatch_after(dispatch_time(DISPATCH_TIME_NOW,50*NSEC_PER_MSEC),dispatch_get_main_queue(),^{post(up);CFRelease(up);keyUpPending=NO;});}
}
static NSString *digest(NSData *data){unsigned char bytes[CC_SHA256_DIGEST_LENGTH];CC_SHA256(data.bytes,(CC_LONG)data.length,bytes);NSMutableString *text=[NSMutableString string];for(unsigned char byte:bytes)[text appendFormat:@"%02x",byte];return text;}
static void capture(NSString *name,void(^continuation)(void)){
 CGRect own=ownBounds();CGPoint point=CGPointMake(own.origin.x+88,own.origin.y+88);
 CGRect region=CGRectIntersection(own,CGRectMake(point.x-128,point.y-128,256,256));region=CGRectIntegral(region);
 if(!CGRectContainsRect(own,region)||region.size.width<=0||region.size.height<=0)finishFailure(@"Capture escaped the owned content");
 NSString *path=[outputDirectory stringByAppendingPathComponent:[name stringByAppendingString:@".png"]];
 NSMutableDictionary *row=[@{ @"name":path.lastPathComponent, @"region":rectJSON(region), @"ownBounds":rectJSON(own), @"startedAt":@(wall()), @"startedMonotonicMs":@(monotonic()) } mutableCopy];
 [report[@"captures"] addObject:row];save();
 NSTask *task=[NSTask new];task.executableURL=[NSURL fileURLWithPath:@"/usr/sbin/screencapture"];
 task.arguments=@[@"-x",@"-R",[NSString stringWithFormat:@"%.0f,%.0f,%.0f,%.0f",region.origin.x,region.origin.y,region.size.width,region.size.height],@"-t",@"png",path];
 task.standardOutput=NSFileHandle.fileHandleWithNullDevice;task.standardError=NSFileHandle.fileHandleWithNullDevice;
 task.terminationHandler=^(NSTask *child){dispatch_async(dispatch_get_main_queue(),^{
  row[@"endedAt"]=@(wall());row[@"endedMonotonicMs"]=@(monotonic());row[@"exitCode"]=@(child.terminationStatus);
  NSData *data=[NSData dataWithContentsOfFile:path];if(child.terminationStatus!=0||data.length<24)finishFailure(@"Owned display-region capture failed");
  row[@"bytes"]=@(data.length);row[@"sha256"]=digest(data);save();continuation();
 });};
 NSError *error=nil;if(![task launchAndReturnError:&error])finishFailure(@"Could not launch display capture");
}

static int requestIndex=0,keyDuration=0,cycleCount=1;static BOOL capturing=NO,neutralMoved=NO;static double stageDeadline=0,inputDeadline=0,initialFocusDeadline=0;
static NSString *stage;static DiagnosticView *content;
static BOOL selectedColorMatches(NSString *color){
 if(![color isKindOfClass:NSString.class]||color.length!=7||![color hasPrefix:@"#"])return NO;
 unsigned red=0,green=0,blue=0;
 return std::sscanf(color.UTF8String,"#%2x%2x%2x",&red,&green,&blue)==3
  &&std::abs(static_cast<int>(red)-57)<=2&&std::abs(static_cast<int>(green)-122)<=2&&std::abs(static_cast<int>(blue)-197)<=2;
}
static void startRequest(){
 if(requestIndex==cycleCount*4){closeObservers();report[@"status"]=@"OBSERVED_ALL_REQUEST_COMPLETIONS";report[@"finishedAt"]=@(wall());save();fprintf(stdout,"SAMPLER_DIAGNOSTIC_COMPLETE\n");exit(0);}
 BOOL dark=requestIndex%4<2;content.dark=dark;content.needsDisplay=YES;[content displayIfNeeded];
 mouseWindow.appearance=[NSAppearance appearanceNamed:dark?NSAppearanceNameDarkAqua:NSAppearanceNameAqua];
 requestRow=[@{ @"serial":@(requestSerial()+1), @"cycle":@(requestIndex/4+1), @"theme":dark?@"dark":@"light", @"action":requestIndex%2?@"cancel":@"select", @"phases":[NSMutableArray array], @"posts":[NSMutableArray array], @"events":[NSMutableArray array], @"tapFailures":[NSMutableArray array] } mutableCopy];
 [requests addObject:requestRow];requestRow[@"baseline"]=observation();if([requestRow[@"baseline"][@"helpers"] count])finishFailure(@"A sampler helper is present before this request");
 if(!NSApp.active||!mouseWindow.keyWindow)finishFailure(@"Owned window lost focus before sampler invocation");
 token=0x4d53616d00000000LL+requestSerial()+1;neutralMoved=NO;stage=@"presentation";stageDeadline=monotonic()+15000;
 requestRow[@"invokedAt"]=@(wall());invokeSampler();save();
}
static void tick(){
 if(capturing)return;
 if([stage isEqualToString:@"initial-focus"]){
  NSDictionary *observed=observation();report[@"initialFocus"][@"lastObserved"]=observed;
  if(NSApp.active&&mouseWindow.keyWindow){report[@"initialFocus"][@"ready"]=observed;save();startRequest();}
  else if(monotonic()>initialFocusDeadline)finishFailure(@"Owned initial application/window focus was not observed within five seconds");
  return;
 }
 if(!requestRow)return;
 NSDictionary *observed=observation();requestRow[@"lastObserved"]=observed;
 if([stage isEqualToString:@"presentation"]){
  NSArray *windows=observed[@"helpers"];
  if(windows.count){
   requestRow[@"presented"]=observed;openObservers([windows.firstObject[@"pid"] intValue]);CGRect own=ownBounds();CGPoint point=CGPointMake(own.origin.x+88,own.origin.y+88);
   pointer(point);stage=@"point";save();
  }else if(monotonic()>stageDeadline)finishFailure(@"System sampler did not present within 15 seconds");
 }else if([stage isEqualToString:@"point"]){
  CGRect own=ownBounds();CGPoint point=CGPointMake(own.origin.x+88,own.origin.y+88);BOOL contains=NO;
  for(NSDictionary *helper in observed[@"helpers"]){NSDictionary *r=helper[@"bounds"];CGRect bounds=CGRectMake([r[@"x"] doubleValue],[r[@"y"] doubleValue],[r[@"width"] doubleValue],[r[@"height"] doubleValue]);contains|=CGRectContainsPoint(bounds,point);}
  if(contains){
   capturing=YES;NSString *name=[NSString stringWithFormat:@"request-%d-before",requestIndex+1];capture(name,^{
    capturing=NO;requestRow[@"beforeInput"]=observation();if(!requestActive()||[requestRow[@"beforeInput"][@"helpers"] count]==0)finishFailure(@"Sampler disappeared before the one original input");
    requestRow[@"postedAt"]=@(wall());requestRow[@"postedMonotonicMs"]=@(monotonic());inputDeadline=monotonic()+15000;stage=@"completion";
    if(requestIndex%2)escape(keyDuration);else click(point);save();
   });
  }else if(monotonic()>stageDeadline)finishFailure(@"Sampler did not reach the owned sample point");
 }else if([stage isEqualToString:@"completion"]){
  if(requestRow[@"result"]&&!keyUpPending){
   NSDictionary *result=requestRow[@"result"];BOOL cancelled=[result[@"cancelled"] boolValue];
   if(!(requestIndex%2))requestRow[@"colorComparison"]=@{ @"expected":@"#397AC5", @"tolerancePerChannel":@2, @"matched":@(selectedColorMatches(result[@"color"])) };
   if([requestRow[@"rejected"] boolValue] || cancelled!=(requestIndex%2==1) || (!(requestIndex%2)&&!selectedColorMatches(result[@"color"])))finishFailure(@"Original callback result differed from the selected action/color");
   if(!neutralMoved){requestRow[@"callbackObserved"]=observed;CGRect own=ownBounds();CGPoint point=CGPointMake(own.origin.x+8,own.origin.y+8);pointer(point);neutralMoved=YES;requestRow[@"neutralPoint"]=pointJSON(point);save();return;}
   if(!requestActive()&&[observed[@"helpers"] count]==0&&[observed[@"pointer"] isEqual:requestRow[@"neutralPoint"]]){
    requestRow[@"completed"]=observed;stage=@"captured";capturing=YES;closeObservers();capture([NSString stringWithFormat:@"request-%d-after",requestIndex+1],^{capturing=NO;requestIndex++;dispatch_after(dispatch_time(DISPATCH_TIME_NOW,150*NSEC_PER_MSEC),dispatch_get_main_queue(),^{startRequest();});});
   }
  }
  if([stage isEqualToString:@"completion"]&&monotonic()>inputDeadline){
   requestRow[@"beforeFailureCapture"]=observed;capturing=YES;closeObservers();capture([NSString stringWithFormat:@"request-%d-failed",requestIndex+1],^{finishFailure(@"One original input did not complete and remove the visible helper within 15 seconds");});
  }
 }
}

int main(int argc,const char **argv){@autoreleasepool{
 if(argc!=6||strcmp(getenv("CI")?:"","true")||strcmp(getenv("GITHUB_REPOSITORY")?:"","jeep-jim/OSMINOG")){fprintf(stderr,"Owned macOS CI diagnostic only\n");return 2;}
 outputDirectory=[NSString stringWithUTF8String:argv[1]];keyDuration=atoi(argv[2]);NSString *style=[NSString stringWithUTF8String:argv[3]];
 if((keyDuration!=0&&keyDuration!=50)||(![style isEqualToString:@"frameless14"]&&![style isEqualToString:@"titled32783"]))return 2;
 cycleCount=atoi(argv[4]);if(cycleCount<1||cycleCount>3||![ownershipMode() isEqualToString:[NSString stringWithUTF8String:argv[5]]])return 2;
 requests=[NSMutableArray array];report=[@{ @"schema":@1,@"diagnosticOnly":@YES,@"releaseAcceptance":@NO,@"status":@"RUNNING",@"pid":@(getpid()),@"startedAt":@(wall()),
  @"operatingSystem":NSProcessInfo.processInfo.operatingSystemVersionString,@"nominalEscapeMilliseconds":@(keyDuration),@"windowStyle":style,
  @"source":[NSString stringWithUTF8String:getenv("GITHUB_SHA")?:""],@"requests":requests,@"captures":[NSMutableArray array], @"cycles":@(cycleCount), @"maximumRequests":@(cycleCount*4),
  @"ownershipMode":ownershipMode(), @"referenceSource":@"https://chromium.googlesource.com/external/github.com/WebKit/webkit/+/03c2777325c25eba032e6adf5e4fc7b889848abf/Source/WebKit/UIProcess/Inspector/mac/WebInspectorUIProxyMac.mm#727",
  @"adapter":MOUSE_SAMPLER_REFERENCE?@"Public NSColorSampler with only local ownership through show return, no NAPI or Mouse completion path":@"Unchanged Source48 header and cache; diagnostic Node-API result delivery via a later main-queue turn",
  @"electronOrRendererPresent":@NO } mutableCopy];save();
 [NSApplication sharedApplication];[NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
 NSDictionary *permissions=@{ @"postAlreadyAllowed":@(CGPreflightPostEventAccess()),@"listenAlreadyAllowed":@(CGPreflightListenEventAccess()),@"captureAlreadyAllowed":@(CGPreflightScreenCaptureAccess()) };report[@"permissions"]=permissions;save();
 if(![permissions[@"postAlreadyAllowed"] boolValue]||![permissions[@"listenAlreadyAllowed"] boolValue]||![permissions[@"captureAlreadyAllowed"] boolValue])finishFailure(@"Required permissions unavailable; no permission was requested or changed");
 NSBundle *appKit=[NSBundle bundleForClass:NSColorSampler.class];NSString *appKitExecutable=appKit.executableURL.path.stringByResolvingSymlinksInPath;
 NSBundle *helper=[NSBundle bundleWithPath:[[appKitExecutable stringByDeletingLastPathComponent] stringByAppendingPathComponent:@"XPCServices/ColorSampler.xpc"]];helperExecutable=helper.executableURL.path.stringByResolvingSymlinksInPath;
 NSString *appKitRoot=appKit.bundleURL.path.stringByResolvingSymlinksInPath;
 if(!helperExecutable.length||![helperExecutable hasPrefix:[appKitRoot stringByAppendingString:@"/"]]||![NSFileManager.defaultManager isExecutableFileAtPath:helperExecutable])finishFailure(@"Installed AppKit helper identity unavailable");
 report[@"helperExecutable"]=helperExecutable;report[@"appKitBundle"]=appKitRoot;
 NSWindowStyleMask mask=[style isEqualToString:@"frameless14"]?static_cast<NSWindowStyleMask>(14):static_cast<NSWindowStyleMask>(32783);
 NSRect screen=NSScreen.screens.firstObject.frame;CGFloat width=std::min<CGFloat>(900,screen.size.width-80),height=std::min<CGFloat>(620,screen.size.height-100);
 if(width<300||height<300)finishFailure(@"Owned display is too small for the bounded fixture");
 DiagnosticWindow *window=[[DiagnosticWindow alloc] initWithContentRect:NSMakeRect(40,40,width,height) styleMask:mask backing:NSBackingStoreBuffered defer:NO];mouseWindow=window;
 window.title=@"Owned AppKit sampler diagnostic";window.titleVisibility=NSWindowTitleHidden;window.titlebarAppearsTransparent=YES;window.releasedWhenClosed=NO;
 content=[[DiagnosticView alloc] initWithFrame:NSMakeRect(0,0,width,height)];window.contentView=content;[window makeKeyAndOrderFront:nil];[NSApp activateIgnoringOtherApps:YES];bindSamplerWindow(window);
 report[@"window"]=observation();initialFocusDeadline=monotonic()+5000;stage=@"initial-focus";
 report[@"initialFocus"]=[@{ @"startedAt":@(wall()), @"startedMonotonicMs":@(monotonic()), @"deadlineMonotonicMs":@(initialFocusDeadline) } mutableCopy];save();
 [NSTimer scheduledTimerWithTimeInterval:.035 repeats:YES block:^(NSTimer*){tick();}];
 dispatch_after(dispatch_time(DISPATCH_TIME_NOW,150*NSEC_PER_SEC),dispatch_get_main_queue(),^{finishFailure(@"Whole diagnostic deadline reached");});
 [NSApp run];return 2;
}}
