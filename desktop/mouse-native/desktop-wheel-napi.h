// App-local ordinary scroll phases, never a system swipe or an event tap.
// A passive held peek may cover an already accepted page. Only that page's
// physical Changed events retain their original native responder; all other
// events keep AppKit/Chromium's original delivery and terminal monitor chain.
// https://developer.apple.com/documentation/appkit/nsevent/phase-swift.property
#include "passive-wheel-owner.h"
static id mouseScrollMonitor=nil;
static NSEventPhase mouseScrollPhase=NSEventPhaseNone,mouseScrollMomentum=NSEventPhaseNone;
static bool mouseScrollHeld=false;
static uint64_t mouseScrollSerial=0,mouseScrollGesture=0;
static double mousePullStart=0;
static double mouseScrollAt=0,mouseScrollTimestamp=0,mouseScrollReleasedAt=0;
static __weak NSView* mouseScrollOwner=nil;
static __weak NSView* mouseScrollLastHit=nil;
static __weak NSView* mouseScrollPassiveHit=nil;
static NSPoint mouseScrollPoint=NSZeroPoint;
static uint64_t mouseScrollOwnerSerial=0;
static MousePassiveWheelOwner mouseScrollRoute;
struct MouseScrollRouteObservation {uint64_t ownerSerial=0,acceptedSerial=0;bool passive=false,forwarded=false,originalHit=false,passiveHit=false,attached=false,visible=false,inside=false;};
static MouseScrollRouteObservation mouseScrollRouteObservation;
static bool scrollViewAttached(NSView* view){return view&&mouseWindow&&view.window==mouseWindow&&[view isDescendantOf:mouseWindow.contentView];}
static bool scrollViewVisible(NSView* view){return scrollViewAttached(view)&&!view.hiddenOrHasHiddenAncestor;}
static bool scrollPointInside(NSView* view,NSPoint point){return scrollViewVisible(view)&&[view mouse:[view convertPoint:point fromView:nil] inRect:view.visibleRect];}
static NSView* scrollHit(NSPoint point){NSView* root=mouseWindow.contentView;NSView* parent=root.superview;return parent&&root.window==mouseWindow?[root hitTest:[parent convertPoint:point fromView:nil]]:nil;}
static void clearPassiveScroll(){mouseScrollRoute.clear();mouseScrollPassiveHit=nil;}
static const char* scrollPhaseName(NSEventPhase phase){
 if(phase&NSEventPhaseCancelled)return "cancelled";if(phase&NSEventPhaseEnded)return "ended";
 if(phase&NSEventPhaseBegan)return "began";if(phase&NSEventPhaseChanged)return "changed";
 if(phase&NSEventPhaseStationary)return "stationary";if(phase&NSEventPhaseMayBegin)return "may-begin";return "none";
}
static void cancelMouseScroll(){clearPassiveScroll();mouseScrollOwner=mouseScrollLastHit=nil;mouseScrollOwnerSerial=0;mouseScrollRouteObservation={};mouseScrollHeld=false;mouseScrollPhase=NSEventPhaseCancelled;mouseScrollMomentum=NSEventPhaseNone;mouseScrollAt=NSDate.date.timeIntervalSince1970*1000;mouseScrollReleasedAt=mouseScrollAt;mouseScrollSerial++;}
static void clearMouseScroll(){
 if(mouseScrollMonitor)[NSEvent removeMonitor:mouseScrollMonitor];mouseScrollMonitor=nil;mouseScrollHeld=false;mouseScrollPhase=NSEventPhaseNone;mouseScrollMomentum=NSEventPhaseNone;mouseScrollAt=mouseScrollReleasedAt=0;
 clearPassiveScroll();mouseScrollOwner=mouseScrollLastHit=nil;mouseScrollOwnerSerial=0;mouseScrollRouteObservation={};
}
static void observeMouseScroll(){
 // Mac68 and Mac69 need phase identity only for a classic-to-grid return. Keep
 // AppKit's original responder for the entire stream, including inertia.
 const bool phaseOnly=[@[@"6.0.68", @"6.0.69", @"6.0.70", @"6.0.71", @"6.0.72", @"6.0.73", @"6.0.74", @"6.0.75", @"6.0.76", @"6.0.77", @"6.0.78", @"6.0.79", @"6.0.80", @"6.0.81", @"6.0.82", @"6.0.83", @"6.0.84", @"6.0.85", @"6.0.86", @"6.0.87", @"6.0.88", @"6.0.89", @"6.0.90", @"6.0.91", @"6.0.92", @"6.0.93", @"6.0.94"] containsObject:NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"]];
 clearMouseScroll();mouseScrollMonitor=[NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskScrollWheel handler:^NSEvent*(NSEvent* event){
  if(!mouseWindow||event.window!=mouseWindow||!NSApp.active||!mouseWindow.keyWindow){clearPassiveScroll();return event;}
  const NSEventPhase phase=event.phase,momentum=event.momentumPhase;
  if(!phaseOnly){mouseScrollPoint=event.locationInWindow;mouseScrollLastHit=scrollHit(mouseScrollPoint);}
  // Even a repeated Began with the same native gesture counter invalidates
  // the old lease. A delayed main-process arm must match this exact epoch.
  if(phase&(NSEventPhaseBegan|NSEventPhaseMayBegin)){clearPassiveScroll();mouseScrollOwner=mouseScrollLastHit;mouseScrollOwnerSerial=mouseScrollSerial+1;}
  if((phase&(NSEventPhaseBegan|NSEventPhaseMayBegin))&&!mouseScrollHeld){mouseScrollGesture++;mouseScrollReleasedAt=0;mousePullStart=NSDate.date.timeIntervalSince1970*1000;}
  if(phase&(NSEventPhaseBegan|NSEventPhaseMayBegin|NSEventPhaseChanged|NSEventPhaseStationary))mouseScrollHeld=true;
  if(phase&(NSEventPhaseEnded|NSEventPhaseCancelled)||phase==NSEventPhaseNone)mouseScrollHeld=false;
  mouseScrollPhase=phase;mouseScrollMomentum=momentum;mouseScrollAt=NSDate.date.timeIntervalSince1970*1000;
  if(!mouseScrollReleasedAt&&(phase&(NSEventPhaseEnded|NSEventPhaseCancelled)||momentum!=NSEventPhaseNone))mouseScrollReleasedAt=mouseScrollAt;mouseScrollTimestamp=event.timestamp;mouseScrollSerial++;
  if(phaseOnly)return event;
  NSView* owner=mouseScrollOwner;const bool attached=scrollViewAttached(owner),visible=scrollViewVisible(owner),inside=scrollPointInside(owner,mouseScrollPoint),hit=mouseScrollLastHit&&mouseScrollLastHit==mouseScrollPassiveHit&&scrollViewVisible(mouseScrollPassiveHit);
  mouseScrollRouteObservation={mouseScrollOwnerSerial,mouseScrollRoute.acceptedSerial,mouseScrollRoute.passive,false,owner&&mouseScrollLastHit==owner,hit,attached,visible,inside};
  const bool forward=mouseScrollRoute.changed(mouseScrollGesture,mouseScrollOwnerSerial,phase==NSEventPhaseChanged&&momentum==NSEventPhaseNone,true,mouseScrollHeld,attached,visible,inside,hit);
  if(!mouseScrollHeld||momentum!=NSEventPhaseNone)clearPassiveScroll();
  if(forward){mouseScrollRouteObservation.forwarded=true;[owner scrollWheel:event];return nil;}
  return event;
 }];
}
static napi_value wheelState(napi_env e,napi_callback_info){
 napi_value result,value;napi_create_object(e,&result);
 const bool attached=NSThread.isMainThread&&mouseWindow&&mouseScrollMonitor&&NSApp.active&&mouseWindow.keyWindow;
 boolean(e,result,"attached",attached);boolean(e,result,"held",attached&&mouseScrollHeld);number(e,result,"serial",mouseScrollSerial);number(e,result,"gesture",mouseScrollGesture);number(e,result,"at",mouseScrollAt);number(e,result,"timestamp",mouseScrollTimestamp);number(e,result,"releasedAt",mouseScrollReleasedAt);number(e,result,"windowNumber",mouseWindow?mouseWindow.windowNumber:0);
 napi_create_string_utf8(e,scrollPhaseName(mouseScrollPhase),NAPI_AUTO_LENGTH,&value);napi_set_named_property(e,result,"phase",value);
 napi_create_string_utf8(e,scrollPhaseName(mouseScrollMomentum),NAPI_AUTO_LENGTH,&value);napi_set_named_property(e,result,"momentum",value);
 number(e,result,"startedAt",mousePullStart);number(e,result,"ownerSerial",mouseScrollOwnerSerial);
 // Last-event facts are immutable between wheel observations; changing the
 // main-process lease never rewrites the previous input's native receipt.
 napi_value route;napi_create_object(e,&route);const auto& observed=mouseScrollRouteObservation;
 number(e,route,"ownerSerial",observed.ownerSerial);number(e,route,"acceptedSerial",observed.acceptedSerial);boolean(e,route,"passive",observed.passive);boolean(e,route,"forwarded",observed.forwarded);boolean(e,route,"originalHit",observed.originalHit);boolean(e,route,"passiveHit",observed.passiveHit);boolean(e,route,"attached",observed.attached);boolean(e,route,"visible",observed.visible);boolean(e,route,"inside",observed.inside);napi_set_named_property(e,result,"routing",route);return result;
}
static napi_value retainWheelOwner(napi_env e,napi_callback_info info){
 size_t n=3;napi_value args[3],result;napi_get_cb_info(e,info,&n,args,nullptr,nullptr);double values[3]={};bool valid=NSThread.isMainThread&&n==3;
 for(size_t i=0;i<3&&valid;i++)valid=napi_get_value_double(e,args[i],&values[i])==napi_ok&&std::isfinite(values[i])&&values[i]>=0&&values[i]<=9007199254740991.0&&std::floor(values[i])==values[i];
 if(!valid){napi_throw_error(e,nullptr,"Invalid native wheel owner");return nullptr;}
 NSView* owner=mouseScrollOwner;mouseScrollPassiveHit=nil;
 const bool accepted=mouseScrollRoute.arm(values[0],values[1],values[2],mouseScrollGesture,mouseScrollSerial,mouseScrollOwnerSerial,mouseWindow&&NSApp.active&&mouseWindow.keyWindow,mouseScrollHeld&&mouseScrollMomentum==NSEventPhaseNone,owner&&owner!=mouseWindow.contentView&&mouseScrollLastHit==owner,scrollViewAttached(owner),scrollViewVisible(owner),scrollPointInside(owner,mouseScrollPoint));
 napi_get_boolean(e,accepted,&result);return result;
}
static napi_value passiveWheelOverlay(napi_env e,napi_callback_info info){
 size_t n=1;napi_value args[1],result;napi_get_cb_info(e,info,&n,args,nullptr,nullptr);bool passive=false;
 if(!NSThread.isMainThread||n!=1||napi_get_value_bool(e,args[0],&passive)!=napi_ok){napi_throw_error(e,nullptr,"Invalid passive wheel overlay");return nullptr;}
 NSView* owner=mouseScrollOwner;NSView* hit=scrollHit(mouseScrollPoint);
 const bool accepted=mouseScrollRoute.show(passive,mouseScrollGesture,mouseScrollOwnerSerial,mouseWindow&&NSApp.active&&mouseWindow.keyWindow,mouseScrollHeld&&mouseScrollMomentum==NSEventPhaseNone,scrollViewAttached(owner),scrollViewVisible(owner),scrollPointInside(owner,mouseScrollPoint),hit&&hit!=owner&&hit!=mouseWindow.contentView&&![hit isDescendantOf:owner]&&![owner isDescendantOf:hit]&&scrollViewVisible(hit));
 mouseScrollPassiveHit=accepted?hit:nil;napi_get_boolean(e,accepted,&result);return result;
}
static napi_value testScroll(napi_env e,napi_callback_info info){
 // Restrict the additional test path to this one scroll probe and a
 // disposable CI profile. Other native input probes stay unchanged.
 NSDictionary* env=NSProcessInfo.processInfo.environment;
 NSString* profile=env[@"MOUSE_TEST_PROFILE"];
 const bool modernPhaseWheel=[@[@"6.0.68", @"6.0.69", @"6.0.70", @"6.0.71", @"6.0.72", @"6.0.73", @"6.0.74", @"6.0.75", @"6.0.76", @"6.0.77", @"6.0.78", @"6.0.79", @"6.0.80", @"6.0.81", @"6.0.82", @"6.0.83", @"6.0.84", @"6.0.85", @"6.0.86", @"6.0.87", @"6.0.88", @"6.0.89", @"6.0.90", @"6.0.91", @"6.0.92", @"6.0.93", @"6.0.94"] containsObject:NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"]]&&
   [env[@"CI"] isEqualToString:@"true"]&&[env[@"GITHUB_ACTIONS"] isEqualToString:@"true"]&&
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-668-gesture-smoke"]&&
   [profile isAbsolutePath]&&[profile.lastPathComponent hasPrefix:@"mouse-gesture-profile."]&&
   [profile.stringByDeletingLastPathComponent.stringByStandardizingPath isEqualToString:[env[@"RUNNER_TEMP"] stringByStandardizingPath]];
 const bool mac65=nativeInputProbeAllowed()&&[NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] isEqualToString:@"6.0.65"];
 if((!mac65&&!modernPhaseWheel)||!NSThread.isMainThread||!NSApp.active||!mouseWindow||!mouseWindow.keyWindow){napi_throw_error(e,nullptr,"Scroll probe requires a focused installed CI owner");return nullptr;}
 size_t n=7;napi_value args[7];napi_get_cb_info(e,info,&n,args,nullptr,nullptr);double values[4]={};char phase[20]={},momentum[20]={};size_t length=0;
 int32_t route=0;
 bool valid=n==6||(modernPhaseWheel&&n==7&&napi_get_value_int32(e,args[6],&route)==napi_ok&&route>=0&&route<=2);
 for(size_t i=0;i<4&&valid;i++)valid=napi_get_value_double(e,args[i],&values[i])==napi_ok&&std::isfinite(values[i]);
 valid=valid&&std::abs(values[2])<=256&&std::abs(values[3])<=256&&napi_get_value_string_utf8(e,args[4],phase,sizeof(phase),&length)==napi_ok&&length>0&&length<sizeof(phase)-1&&napi_get_value_string_utf8(e,args[5],momentum,sizeof(momentum),&length)==napi_ok&&length>0&&length<sizeof(momentum)-1;
 CGGesturePhase scroll=kCGGesturePhaseNone;CGMomentumScrollPhase inertia=kCGMomentumScrollPhaseNone;
 if(!std::strcmp(phase,"began"))scroll=kCGGesturePhaseBegan;else if(!std::strcmp(phase,"changed"))scroll=kCGGesturePhaseChanged;else if(!std::strcmp(phase,"ended"))scroll=kCGGesturePhaseEnded;else if(!std::strcmp(phase,"cancelled"))scroll=kCGGesturePhaseCancelled;else if(std::strcmp(phase,"none"))valid=false;
 if(!std::strcmp(momentum,"began"))inertia=kCGMomentumScrollPhaseBegin;else if(!std::strcmp(momentum,"changed"))inertia=kCGMomentumScrollPhaseContinue;else if(!std::strcmp(momentum,"ended"))inertia=kCGMomentumScrollPhaseEnd;else if(std::strcmp(momentum,"none"))valid=false;
 if(!valid||!CGPreflightPostEventAccess()){napi_throw_error(e,nullptr,"Invalid scroll probe or event access unavailable");return nullptr;}
 // The fallback is scoped to this running CI app. macOS still has to
 // deliver an actual scroll event to AppKit and the focused Chromium view.
 if(modernPhaseWheel){
  NSPoint screenPoint=NSMakePoint(values[0],NSMaxY(NSScreen.screens.firstObject.frame)-values[1]);
  NSInteger hit=[NSWindow windowNumberAtPoint:screenPoint belowWindowWithWindowNumber:0];
  fprintf(stderr,"MAC88_WHEEL route=%d ownHit=%d active=%d key=%d serial=%llu\n",
          (int)route,(int)(hit==mouseWindow.windowNumber),(int)NSApp.active,(int)mouseWindow.keyWindow,(unsigned long long)mouseScrollSerial);
  if(hit!=mouseWindow.windowNumber){napi_throw_error(e,nullptr,"The test point is not owned by the focused Mouse window");return nullptr;}
 }
 if(CGWarpMouseCursorPosition(CGPointMake(values[0],values[1]))!=kCGErrorSuccess){napi_throw_error(e,nullptr,"Native scroll pointer unavailable");return nullptr;}
 // A cursor warp alone does not deliver a mouse-moved event to the new
 // page. Let WindowServer establish the hit before the CI calibration.
 if(modernPhaseWheel&&(values[2]==2||values[3]==2)&&scroll!=kCGGesturePhaseChanged){
  CGEventRef move=CGEventCreateMouseEvent(nullptr,kCGEventMouseMoved,CGPointMake(values[0],values[1]),kCGMouseButtonLeft);
  if(move){CGEventPost(kCGHIDEventTap,move);CFRelease(move);}
 }
 CGEventRef event=CGEventCreateScrollWheelEvent(nullptr,kCGScrollEventUnitPixel,2,(int32_t)std::round(values[3]),(int32_t)std::round(values[2]));
 if(!event){napi_throw_error(e,nullptr,"Native scroll event unavailable");return nullptr;}
 CGEventSetLocation(event,CGPointMake(values[0],values[1]));CGEventSetIntegerValueField(event,kCGScrollWheelEventIsContinuous,1);
 CGEventSetIntegerValueField(event,kCGScrollWheelEventScrollPhase,scroll);CGEventSetIntegerValueField(event,kCGScrollWheelEventMomentumPhase,inertia);
 if(route==2){
  CGEventSetIntegerValueField(event,kCGMouseEventWindowUnderMousePointer,mouseWindow.windowNumber);
  CGEventSetIntegerValueField(event,kCGMouseEventWindowUnderMousePointerThatCanHandleThisEvent,mouseWindow.windowNumber);
  CGEventPostToPid(getpid(),event);
 }else CGEventPost(route==1?kCGSessionEventTap:kCGHIDEventTap,event);
 CFRelease(event);
 napi_value result;napi_get_boolean(e,true,&result);return result;
}
