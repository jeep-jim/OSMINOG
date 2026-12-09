// Installed65 notebook diagnosis only. Two public listen-only, per-PID taps
// observe just the original tagged Escape pair or selection move/down/up.
// A process-route observation does not establish that AppKit's helper handled
// an event or tore down its loupe. This never changes the original event timing.
#include "sampler-escape-policy.h"
#include <string>
static MouseSamplerEscapePolicy mouseSamplerEscape;
struct MouseSamplerEscapeTap {
 unsigned role=0;pid_t pid=0;CFMachPortRef tap=nullptr;CFRunLoopSourceRef source=nullptr;
 bool created=false,enabledAtStart=false,enabledAtStop=false,disabledTimeout=false,disabledUserInput=false;
};
static MouseSamplerEscapeTap mouseSamplerEscapeTaps[2];
static bool mouseSamplerEscapeBegun=false,mouseSamplerEscapeStopped=true,mouseSamplerEscapeListenAllowed=false;
static bool mouseSamplerEscapeRecordingActive(){return mouseSamplerEscapeBegun&&!mouseSamplerEscapeStopped;}
static const char* mouseSamplerEscapeStatus="not-started",*mouseSamplerEscapeStopReason="not-started";
static uint64_t mouseSamplerEscapeCounter=0;
static NSInteger mouseSamplerEscapeWindow=0,mouseSamplerEscapeHelperWindow=0;
static double mouseSamplerEscapeStartedAt=0,mouseSamplerEscapeStoppedAt=0;
static NSString* mouseSamplerEscapeHelperExecutable=nil;
static double samplerEscapeUptime(){return NSProcessInfo.processInfo.systemUptime*1000;}
static double samplerEscapeWallTime(){return NSDate.date.timeIntervalSince1970*1000;}
static void clearMouseSamplerEscape(const char* reason){
 if(!mouseSamplerEscapeBegun||mouseSamplerEscapeStopped)return;
 for(auto& observer:mouseSamplerEscapeTaps){
  observer.enabledAtStop=observer.tap&&CGEventTapIsEnabled(observer.tap);
  if(observer.source)CFRunLoopRemoveSource(CFRunLoopGetMain(),observer.source,kCFRunLoopCommonModes);
  if(observer.tap)CFMachPortInvalidate(observer.tap);
  if(observer.source){CFRelease(observer.source);observer.source=nullptr;}
  if(observer.tap){CFRelease(observer.tap);observer.tap=nullptr;}
 }
 mouseSamplerEscape.armed=false;mouseSamplerEscapeStopped=true;mouseSamplerEscapeStopReason=reason;mouseSamplerEscapeStoppedAt=samplerEscapeWallTime();
}
static void expireMouseSamplerEscape(){
 if(!mouseSamplerEscapeBegun||mouseSamplerEscapeStopped||!mouseSamplerEscape.armed)return;
 if(!mouseWindow||mouseWindow.windowNumber!=mouseSamplerEscapeWindow){clearMouseSamplerEscape("window-context-changed");return;}
 if(!mouseSamplerEscape.live(mouseColorSamplerRequestSerial,samplerEscapeUptime()))clearMouseSamplerEscape(mouseSamplerEscape.contextChanged?"request-context-changed":"capture-bound-expired");
}
static void noteMouseSamplerEscapePhase(uint64_t serial,int phase){
 if(!mouseSamplerEscape.armed||serial!=mouseColorSamplerRequestSerial)return;
 mouseSamplerEscape.phase(serial,phase,samplerEscapeWallTime(),samplerEscapeUptime(),NSEvent.pressedMouseButtons,
  CGEventSourceButtonState(kCGEventSourceStateCombinedSessionState,kCGMouseButtonLeft),NSApp.active,mouseWindow&&mouseWindow.keyWindow);
}
static CGEventRef observeMouseSamplerEscape(CGEventTapProxy,CGEventType type,CGEventRef event,void* context){
 auto* observer=static_cast<MouseSamplerEscapeTap*>(context);
 if(type==kCGEventTapDisabledByTimeout){observer->disabledTimeout=true;return event;}
 if(type==kCGEventTapDisabledByUserInput){observer->disabledUserInput=true;return event;}
 expireMouseSamplerEscape();
 if(!mouseSamplerEscape.armed||!event)return event;
 // Check the unique tag before looking at any key, point or raw PID fields.
 // No text, unrelated events, window titles or other-process data are retained.
 const uint64_t token=static_cast<uint64_t>(CGEventGetIntegerValueField(event,kCGEventSourceUserData));
 if(token!=mouseSamplerEscape.token)return event;
 MouseSamplerEscapeRow row;row.type=type;
 if(mouseSamplerEscape.selectionClick){const CGPoint point=CGEventGetLocation(event);row.screenX=point.x;row.screenY=point.y;}
 else row.keyCode=static_cast<int>(CGEventGetIntegerValueField(event,kCGKeyboardEventKeycode));
 row.timestamp=CGEventGetTimestamp(event);row.flags=CGEventGetFlags(event);
 row.sourcePid=CGEventGetIntegerValueField(event,kCGEventSourceUnixProcessID);row.targetPid=CGEventGetIntegerValueField(event,kCGEventTargetUnixProcessID);
 row.at=samplerEscapeWallTime();row.callbackEntered=mouseColorSamplerLifetime.callbackEntered;row.releaseQueued=mouseColorSamplerLifetime.releaseQueued;
 row.releaseTurnReached=mouseColorSamplerLifetime.releaseTurnReached;row.samplerActive=mouseColorSamplerActive;
 row.stateObserved=true;row.pressedMouseButtons=NSEvent.pressedMouseButtons;row.primaryDown=CGEventSourceButtonState(kCGEventSourceStateCombinedSessionState,kCGMouseButtonLeft);row.appActive=NSApp.active;row.keyWindow=mouseWindow&&mouseWindow.keyWindow;
 mouseSamplerEscape.observe(observer->role,mouseColorSamplerRequestSerial,token,row,samplerEscapeUptime());return event;
}
// This hook runs inside the existing two-event testKey loop. It only adds the
// correlation field to those same objects; it does not allocate/post events,
// set timestamps/flags, dispatch, sleep or insert another input operation.
static void markMouseSamplerEscapePost(CGEventRef event){
 if(!mouseSamplerEscape.armed||!event)return;
 const uint64_t token=mouseSamplerEscape.post(mouseColorSamplerRequestSerial,CGEventGetType(event),static_cast<int>(CGEventGetIntegerValueField(event,kCGKeyboardEventKeycode)),CGEventGetFlags(event),CGEventGetTimestamp(event),samplerEscapeWallTime(),samplerEscapeUptime());
 if(!token)return;
 auto& row=mouseSamplerEscape.posts[mouseSamplerEscape.postCount-1];
 row.sourcePid=CGEventGetIntegerValueField(event,kCGEventSourceUnixProcessID);row.targetPid=CGEventGetIntegerValueField(event,kCGEventTargetUnixProcessID);
 CGEventSetIntegerValueField(event,kCGEventSourceUserData,static_cast<int64_t>(token));
}
// The click hook is called only from testClick's existing three-event loop.
// It tags those same objects and records immutable post fields; no event is
// allocated, delayed, retried, redirected, or otherwise modified.
static void markMouseSamplerSelectionPost(CGEventRef event){
 if(!mouseSamplerEscape.armed||!mouseSamplerEscape.selectionClick||!event)return;
 const CGPoint point=CGEventGetLocation(event);
 const uint64_t token=mouseSamplerEscape.postClick(mouseColorSamplerRequestSerial,CGEventGetType(event),point.x,point.y,CGEventGetFlags(event),CGEventGetTimestamp(event),samplerEscapeWallTime(),samplerEscapeUptime());
 if(!token)return;
 auto& row=mouseSamplerEscape.posts[mouseSamplerEscape.postCount-1];
 row.sourcePid=CGEventGetIntegerValueField(event,kCGEventSourceUnixProcessID);row.targetPid=CGEventGetIntegerValueField(event,kCGEventTargetUnixProcessID);
 CGEventSetIntegerValueField(event,kCGEventSourceUserData,static_cast<int64_t>(token));
}
static pid_t samplerEscapeHelperPid(CGWindowID window,CGRect region){
 // Derive the expected executable from the installed public AppKit resource,
 // then bind the exact already-observed window ID to its live executable.
 NSBundle* appKit=[NSBundle bundleForClass:NSColorSampler.class];
 NSString* appKitPath=appKit.bundleURL.path.stringByResolvingSymlinksInPath;
 NSString* appKitExecutable=appKit.executableURL.path.stringByResolvingSymlinksInPath;
 NSString* resource=appKitExecutable.length?[[appKitExecutable stringByDeletingLastPathComponent] stringByAppendingPathComponent:@"XPCServices/ColorSampler.xpc"]:nil;
 NSBundle* helper=resource?[NSBundle bundleWithPath:resource]:nil;
 NSString* helperPath=helper.bundleURL.path.stringByResolvingSymlinksInPath;
 NSString* expected=helper.executableURL.path.stringByResolvingSymlinksInPath;
 if(!appKitPath.length||!helperPath.length||!expected.length||![helperPath hasPrefix:[appKitPath stringByAppendingString:@"/"]]||![expected hasPrefix:[helperPath stringByAppendingString:@"/"]]||![NSFileManager.defaultManager isExecutableFileAtPath:expected])return 0;
 @try{
  NSArray* rows=CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionIncludingWindow,window));
  if(rows.count!=1)return 0;NSDictionary* row=rows.firstObject;
  if(![row isKindOfClass:NSDictionary.class])return 0;
  NSNumber* number=row[(__bridge NSString*)kCGWindowNumber],*pid=row[(__bridge NSString*)kCGWindowOwnerPID],*alpha=row[(__bridge NSString*)kCGWindowAlpha],*onScreen=row[(__bridge NSString*)kCGWindowIsOnscreen];
  NSDictionary* bounds=row[(__bridge NSString*)kCGWindowBounds];CGRect frame;
  if(![number isKindOfClass:NSNumber.class]||number.unsignedLongLongValue!=window||![pid isKindOfClass:NSNumber.class]||pid.intValue<=0||pid.intValue==NSProcessInfo.processInfo.processIdentifier||![alpha isKindOfClass:NSNumber.class]||!std::isfinite(alpha.doubleValue)||alpha.doubleValue<=0||![onScreen isKindOfClass:NSNumber.class]||!onScreen.boolValue||![bounds isKindOfClass:NSDictionary.class]||!CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)bounds,&frame))return 0;
  if(!std::isfinite(frame.origin.x)||!std::isfinite(frame.origin.y)||!std::isfinite(frame.size.width)||!std::isfinite(frame.size.height)||frame.size.width<=0||frame.size.height<=0||!CGRectIntersectsRect(frame,region))return 0;
  NSString* actual=colorSamplerProcessExecutable(pid.intValue);if(!actual.length||![actual isEqualToString:expected])return 0;
  mouseSamplerEscapeHelperExecutable=actual;return pid.intValue;
 }@catch(NSException* error){return 0;}
}
static void samplerEscapeString(napi_env e,napi_value object,const char* key,const char* text){napi_value value;napi_create_string_utf8(e,text,NAPI_AUTO_LENGTH,&value);napi_set_named_property(e,object,key,value);}
static napi_value samplerEscapeRow(napi_env e,const MouseSamplerEscapeRow& row){
 napi_value result;napi_create_object(e,&result);number(e,result,"order",row.order);number(e,result,"type",row.type);number(e,result,"keyCode",row.keyCode);
 samplerEscapeString(e,result,"quartzTimestamp",std::to_string(row.timestamp).c_str());samplerEscapeString(e,result,"flags",std::to_string(row.flags).c_str());
 number(e,result,"sourcePid",row.sourcePid);number(e,result,"targetPid",row.targetPid);number(e,result,"at",row.at);
 boolean(e,result,"callbackEntered",row.callbackEntered);boolean(e,result,"releaseQueued",row.releaseQueued);boolean(e,result,"releaseTurnReached",row.releaseTurnReached);boolean(e,result,"samplerActive",row.samplerActive);
 if(mouseSamplerEscape.selectionClick){number(e,result,"screenX",row.screenX);number(e,result,"screenY",row.screenY);}
 boolean(e,result,"stateObserved",row.stateObserved);if(row.stateObserved){number(e,result,"pressedMouseButtons",row.pressedMouseButtons);boolean(e,result,"primaryDown",row.primaryDown);boolean(e,result,"appActive",row.appActive);boolean(e,result,"keyWindow",row.keyWindow);}return result;
}
static napi_value samplerEscapeReceipt(napi_env e){
 napi_value result,posts,taps,phases,refusals;napi_create_object(e,&result);
 number(e,result,"schema",1);boolean(e,result,"diagnosticOnly",true);samplerEscapeString(e,result,"source",mouseSamplerEscape.selectionClick?"CGEventTapCreateForPid listen-only original selection click":"CGEventTapCreateForPid listen-only original Escape");
 samplerEscapeString(e,result,"mode",mouseSamplerEscape.selectionClick?"selection-click":"escape");
 if(mouseSamplerEscape.selectionClick){napi_value point;napi_create_object(e,&point);number(e,point,"x",mouseSamplerEscape.pointX);number(e,point,"y",mouseSamplerEscape.pointY);napi_set_named_property(e,result,"point",point);}
 samplerEscapeString(e,result,"status",mouseSamplerEscapeStatus);samplerEscapeString(e,result,"stopReason",mouseSamplerEscapeStopReason);
 number(e,result,"pid",NSProcessInfo.processInfo.processIdentifier);number(e,result,"windowNumber",mouseSamplerEscapeWindow);number(e,result,"helperWindowNumber",mouseSamplerEscapeHelperWindow);number(e,result,"helperPid",mouseSamplerEscape.helperPid);
 samplerEscapeString(e,result,"helperExecutablePath",mouseSamplerEscapeHelperExecutable.UTF8String?:"");
 number(e,result,"requestSerial",mouseSamplerEscape.request);samplerEscapeString(e,result,"token",std::to_string(mouseSamplerEscape.token).c_str());
 number(e,result,"startedAt",mouseSamplerEscapeStartedAt);number(e,result,"stoppedAt",mouseSamplerEscapeStoppedAt);number(e,result,"observedAt",samplerEscapeWallTime());
 boolean(e,result,"listenAccessAlreadyAllowed",mouseSamplerEscapeListenAllowed);boolean(e,result,"stopped",mouseSamplerEscapeStopped);boolean(e,result,"expired",mouseSamplerEscape.expired);boolean(e,result,"contextChanged",mouseSamplerEscape.contextChanged);boolean(e,result,"truncated",mouseSamplerEscape.truncated);
 boolean(e,result,"resourcesReleased",!mouseSamplerEscapeTaps[0].tap&&!mouseSamplerEscapeTaps[1].tap&&!mouseSamplerEscapeTaps[0].source&&!mouseSamplerEscapeTaps[1].source);
 number(e,result,"maxPosts",mouseSamplerEscape.selectionClick?3:2);number(e,result,"maxEventsPerTap",8);number(e,result,"maxArmMilliseconds",30000);number(e,result,"maxCaptureMilliseconds",15000);
 napi_create_array_with_length(e,mouseSamplerEscape.postCount,&posts);for(size_t i=0;i<mouseSamplerEscape.postCount;i++)napi_set_element(e,posts,i,samplerEscapeRow(e,mouseSamplerEscape.posts[i]));napi_set_named_property(e,result,"posts",posts);
 napi_create_array_with_length(e,2,&taps);for(unsigned role=0;role<2;role++){
  const auto& observer=mouseSamplerEscapeTaps[role];napi_value tap,events;napi_create_object(e,&tap);
  samplerEscapeString(e,tap,"role",role?"helper":"mouse");number(e,tap,"tapBoundRecipientPid",observer.pid);
  boolean(e,tap,"created",observer.created);boolean(e,tap,"enabledAtStart",observer.enabledAtStart);boolean(e,tap,"enabledNow",observer.tap&&CGEventTapIsEnabled(observer.tap));boolean(e,tap,"enabledAtStop",observer.enabledAtStop);
  boolean(e,tap,"disabledTimeout",observer.disabledTimeout);boolean(e,tap,"disabledUserInput",observer.disabledUserInput);
  napi_create_array_with_length(e,mouseSamplerEscape.eventCount[role],&events);for(size_t i=0;i<mouseSamplerEscape.eventCount[role];i++){const auto& row=mouseSamplerEscape.events[role][i];napi_value value=samplerEscapeRow(e,row);samplerEscapeString(e,value,"classification",mouseSamplerEscape.classification(role,row));napi_set_element(e,events,i,value);}
  napi_set_named_property(e,tap,"events",events);napi_set_element(e,taps,role,tap);
 }napi_set_named_property(e,result,"taps",taps);
 napi_create_array_with_length(e,mouseSamplerEscape.phaseCount,&phases);for(size_t i=0;i<mouseSamplerEscape.phaseCount;i++){
  const auto& phase=mouseSamplerEscape.phases[i];napi_value value;napi_create_object(e,&value);number(e,value,"order",phase.order);number(e,value,"at",phase.at);samplerEscapeString(e,value,"phase",phase.phase==0?"callback-entered":phase.phase==1?"release-queued":"release-turn-reached");number(e,value,"pressedMouseButtons",phase.pressedMouseButtons);boolean(e,value,"primaryDown",phase.primaryDown);boolean(e,value,"appActive",phase.appActive);boolean(e,value,"keyWindow",phase.keyWindow);napi_set_element(e,phases,i,value);
 }napi_set_named_property(e,result,"phases",phases);
 napi_create_object(e,&refusals);number(e,refusals,"foreignSource",mouseSamplerEscape.foreignSource);number(e,refusals,"foreignTarget",mouseSamplerEscape.foreignTarget);number(e,refusals,"taggedOtherKey",mouseSamplerEscape.taggedOtherKey);number(e,refusals,"taggedOtherType",mouseSamplerEscape.taggedOtherType);number(e,refusals,"extraPost",mouseSamplerEscape.extraPost);number(e,refusals,"overflow",mouseSamplerEscape.overflow);number(e,refusals,"pointMismatch",mouseSamplerEscape.pointMismatch);napi_set_named_property(e,result,"refusals",refusals);return result;
}
static napi_value testSamplerEscapeTrace(napi_env e,napi_callback_info info){
 if(!colorSamplerLifetimeProbeAllowed()||!nativeInputProbeAllowed()||!NSThread.isMainThread){napi_throw_error(e,nullptr,"Sampler Escape observer is installed Mouse65 notebook CI-only");return nullptr;}
 size_t count=6,length=0;napi_value args[6];char action[8];napi_get_cb_info(e,info,&count,args,nullptr,nullptr);
 if(!count||napi_get_value_string_utf8(e,args[0],action,sizeof(action),&length)!=napi_ok||length==0||length>=sizeof(action)){napi_throw_error(e,nullptr,"Invalid sampler Escape observer action");return nullptr;}
 const bool click=std::strcmp(action,"click")==0,begin=std::strcmp(action,"begin")==0||click,read=std::strcmp(action,"read")==0,end=std::strcmp(action,"end")==0;
 if((begin&&count!=5)||((read||end)&&count!=1)||(!begin&&!read&&!end)){napi_throw_error(e,nullptr,"Invalid sampler Escape observer arguments");return nullptr;}
 if(begin){
  double request=0,window=0,x=0,y=0;
  if(napi_get_value_double(e,args[1],&request)!=napi_ok||napi_get_value_double(e,args[2],&window)!=napi_ok||napi_get_value_double(e,args[3],&x)!=napi_ok||napi_get_value_double(e,args[4],&y)!=napi_ok||!std::isfinite(request)||request<=0||request>9007199254740991.0||std::floor(request)!=request||!std::isfinite(window)||window<=0||window>UINT32_MAX||std::floor(window)!=window||!std::isfinite(x)||!std::isfinite(y)){napi_throw_error(e,nullptr,"Invalid sampler Escape observer binding");return nullptr;}
  if(mouseSamplerEscapeBegun&&!mouseSamplerEscapeStopped){napi_throw_error(e,nullptr,"Sampler Escape observer already active");return nullptr;}
  mouseSamplerEscape={};mouseSamplerEscapeTaps[0]={};mouseSamplerEscapeTaps[1]={};mouseSamplerEscapeBegun=true;mouseSamplerEscapeStopped=false;mouseSamplerEscapeListenAllowed=false;
  mouseSamplerEscapeStartedAt=samplerEscapeWallTime();mouseSamplerEscapeStoppedAt=0;mouseSamplerEscapeStopReason="active";mouseSamplerEscapeStatus="context-unavailable";
  mouseSamplerEscapeHelperExecutable=nil;mouseSamplerEscapeWindow=mouseWindow?mouseWindow.windowNumber:0;mouseSamplerEscapeHelperWindow=static_cast<NSInteger>(window);mouseSamplerEscape.request=static_cast<uint64_t>(request);
  mouseSamplerEscape.selectionClick=click;mouseSamplerEscape.pointX=x;mouseSamplerEscape.pointY=y;
  do{
   if(!mouseWindow||!mouseWindow.contentView||!mouseColorSamplerActive||!mouseActiveColorSampler||mouseColorSamplerRequestSerial!=static_cast<uint64_t>(request)||mouseColorSamplerLifetime.requestSerial!=static_cast<uint64_t>(request)||mouseColorSamplerLifetime.callbackEntered||mouseEscapeMonitor)break;
   const CGFloat top=NSScreen.screens.count?NSMaxY(NSScreen.screens.firstObject.frame):0;const NSRect screen=[mouseWindow convertRectToScreen:[mouseWindow.contentView convertRect:mouseWindow.contentView.bounds toView:nil]];
   const CGRect ownBounds=CGRectMake(NSMinX(screen),top-NSMaxY(screen),NSWidth(screen),NSHeight(screen));
   if(!CGRectContainsPoint(ownBounds,CGPointMake(x,y)))break;
   const CGRect region=CGRectIntersection(ownBounds,CGRectMake(x-128,y-128,256,256));
   const pid_t own=NSProcessInfo.processInfo.processIdentifier,helper=samplerEscapeHelperPid(static_cast<CGWindowID>(window),region);
   mouseSamplerEscapeStatus="helper-identity-unavailable";if(!helper)break;
   mouseSamplerEscape.mousePid=own;mouseSamplerEscape.helperPid=helper;
   mouseSamplerEscapeTaps[0].pid=own;mouseSamplerEscapeTaps[1].pid=helper;mouseSamplerEscapeTaps[1].role=1;
   mouseSamplerEscapeListenAllowed=CGPreflightListenEventAccess();mouseSamplerEscapeStatus="listen-access-unavailable";if(!mouseSamplerEscapeListenAllowed)break;
   const CGEventMask mask=click?(CGEventMaskBit(kCGEventMouseMoved)|CGEventMaskBit(kCGEventLeftMouseDown)|CGEventMaskBit(kCGEventLeftMouseUp)):(CGEventMaskBit(kCGEventKeyDown)|CGEventMaskBit(kCGEventKeyUp));
   bool ready=true;for(auto& observer:mouseSamplerEscapeTaps){
    observer.tap=CGEventTapCreateForPid(observer.pid,kCGTailAppendEventTap,kCGEventTapOptionListenOnly,mask,observeMouseSamplerEscape,&observer);
    observer.created=observer.tap!=nullptr;mouseSamplerEscapeStatus="tap-unavailable";if(!observer.tap){ready=false;break;}
    observer.source=CFMachPortCreateRunLoopSource(kCFAllocatorDefault,observer.tap,0);mouseSamplerEscapeStatus="runloop-source-unavailable";if(!observer.source){ready=false;break;}
    CFRunLoopAddSource(CFRunLoopGetMain(),observer.source,kCFRunLoopCommonModes);observer.enabledAtStart=CGEventTapIsEnabled(observer.tap);mouseSamplerEscapeStatus="tap-not-enabled";if(!observer.enabledAtStart){ready=false;break;}
   }
   if(!ready)break;
   // Namespace and monotonically increasing process-local counter are distinct
   // from the fullscreen observer. Never recycle a token within this process.
   mouseSamplerEscapeStatus="token-exhausted";if(mouseSamplerEscapeCounter>=0xffffffffULL)break;
   if(!mouseSamplerEscape.arm(0x4d53450000000000ULL|++mouseSamplerEscapeCounter,static_cast<uint64_t>(request),own,helper,samplerEscapeUptime(),click,x,y))break;
   mouseSamplerEscapeStatus="installed";
  }while(false);
  if(!mouseSamplerEscape.armed)clearMouseSamplerEscape("unavailable");
 }else if(!mouseSamplerEscapeBegun){napi_throw_error(e,nullptr,"Sampler Escape observer has not begun");return nullptr;}
 expireMouseSamplerEscape();if(end)clearMouseSamplerEscape("end");return samplerEscapeReceipt(e);
}
