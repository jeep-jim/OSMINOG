// App-local observation of ordinary scroll phases, never a system swipe or an
// event tap. Return the original event unchanged. DOM ownership is checked in
// mouse-gesture.cjs before these lifetime facts can produce any room feedback.
// https://developer.apple.com/documentation/appkit/nsevent/phase-swift.property
static id mouseScrollMonitor=nil;
static NSEventPhase mouseScrollPhase=NSEventPhaseNone,mouseScrollMomentum=NSEventPhaseNone;
static bool mouseScrollHeld=false;
static uint64_t mouseScrollSerial=0,mouseScrollGesture=0;
static double mouseScrollAt=0,mouseScrollTimestamp=0,mouseScrollReleasedAt=0;
static const char* scrollPhaseName(NSEventPhase phase){
 if(phase&NSEventPhaseCancelled)return "cancelled";if(phase&NSEventPhaseEnded)return "ended";
 if(phase&NSEventPhaseBegan)return "began";if(phase&NSEventPhaseChanged)return "changed";
 if(phase&NSEventPhaseStationary)return "stationary";if(phase&NSEventPhaseMayBegin)return "may-begin";return "none";
}
static void cancelMouseScroll(){mouseScrollHeld=false;mouseScrollPhase=NSEventPhaseCancelled;mouseScrollMomentum=NSEventPhaseNone;mouseScrollAt=NSDate.date.timeIntervalSince1970*1000;mouseScrollReleasedAt=mouseScrollAt;mouseScrollSerial++;}
static void clearMouseScroll(){
 if(mouseScrollMonitor)[NSEvent removeMonitor:mouseScrollMonitor];mouseScrollMonitor=nil;mouseScrollHeld=false;mouseScrollPhase=NSEventPhaseNone;mouseScrollMomentum=NSEventPhaseNone;mouseScrollAt=mouseScrollReleasedAt=0;
}
static void observeMouseScroll(){
 clearMouseScroll();mouseScrollMonitor=[NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskScrollWheel handler:^NSEvent*(NSEvent* event){
  if(!mouseWindow||event.window!=mouseWindow||!NSApp.active||!mouseWindow.keyWindow)return event;
  const NSEventPhase phase=event.phase,momentum=event.momentumPhase;
  if((phase&(NSEventPhaseBegan|NSEventPhaseMayBegin))&&!mouseScrollHeld){mouseScrollGesture++;mouseScrollReleasedAt=0;}
  if(phase&(NSEventPhaseBegan|NSEventPhaseMayBegin|NSEventPhaseChanged|NSEventPhaseStationary))mouseScrollHeld=true;
  if(phase&(NSEventPhaseEnded|NSEventPhaseCancelled)||phase==NSEventPhaseNone)mouseScrollHeld=false;
  mouseScrollPhase=phase;mouseScrollMomentum=momentum;mouseScrollAt=NSDate.date.timeIntervalSince1970*1000;
  if(!mouseScrollReleasedAt&&(phase&(NSEventPhaseEnded|NSEventPhaseCancelled)||momentum!=NSEventPhaseNone))mouseScrollReleasedAt=mouseScrollAt;mouseScrollTimestamp=event.timestamp;mouseScrollSerial++;
  return event;
 }];
}
static napi_value wheelState(napi_env e,napi_callback_info){
 napi_value result,value;napi_create_object(e,&result);
 const bool attached=NSThread.isMainThread&&mouseWindow&&mouseScrollMonitor&&NSApp.active&&mouseWindow.keyWindow;
 boolean(e,result,"attached",attached);boolean(e,result,"held",attached&&mouseScrollHeld);number(e,result,"serial",mouseScrollSerial);number(e,result,"gesture",mouseScrollGesture);number(e,result,"at",mouseScrollAt);number(e,result,"timestamp",mouseScrollTimestamp);number(e,result,"releasedAt",mouseScrollReleasedAt);number(e,result,"windowNumber",mouseWindow?mouseWindow.windowNumber:0);
 napi_create_string_utf8(e,scrollPhaseName(mouseScrollPhase),NAPI_AUTO_LENGTH,&value);napi_set_named_property(e,result,"phase",value);
 napi_create_string_utf8(e,scrollPhaseName(mouseScrollMomentum),NAPI_AUTO_LENGTH,&value);napi_set_named_property(e,result,"momentum",value);return result;
}
static napi_value testScroll(napi_env e,napi_callback_info info){
 if(!nativeInputProbeAllowed()||![NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] isEqualToString:@"6.0.65"]||!NSThread.isMainThread||!NSApp.active||!mouseWindow||!mouseWindow.keyWindow){napi_throw_error(e,nullptr,"Scroll probe requires the focused installed65 CI owner");return nullptr;}
 size_t n=6;napi_value args[6];napi_get_cb_info(e,info,&n,args,nullptr,nullptr);double values[4]={};char phase[20]={},momentum[20]={};size_t length=0;
 bool valid=n==6;for(size_t i=0;i<4&&valid;i++)valid=napi_get_value_double(e,args[i],&values[i])==napi_ok&&std::isfinite(values[i]);
 valid=valid&&std::abs(values[2])<=256&&std::abs(values[3])<=256&&napi_get_value_string_utf8(e,args[4],phase,sizeof(phase),&length)==napi_ok&&length>0&&length<sizeof(phase)-1&&napi_get_value_string_utf8(e,args[5],momentum,sizeof(momentum),&length)==napi_ok&&length>0&&length<sizeof(momentum)-1;
 CGGesturePhase scroll=kCGGesturePhaseNone;CGMomentumScrollPhase inertia=kCGMomentumScrollPhaseNone;
 if(!std::strcmp(phase,"began"))scroll=kCGGesturePhaseBegan;else if(!std::strcmp(phase,"changed"))scroll=kCGGesturePhaseChanged;else if(!std::strcmp(phase,"ended"))scroll=kCGGesturePhaseEnded;else if(!std::strcmp(phase,"cancelled"))scroll=kCGGesturePhaseCancelled;else if(std::strcmp(phase,"none"))valid=false;
 if(!std::strcmp(momentum,"began"))inertia=kCGMomentumScrollPhaseBegin;else if(!std::strcmp(momentum,"changed"))inertia=kCGMomentumScrollPhaseContinue;else if(!std::strcmp(momentum,"ended"))inertia=kCGMomentumScrollPhaseEnd;else if(std::strcmp(momentum,"none"))valid=false;
 if(!valid||!CGPreflightPostEventAccess()){napi_throw_error(e,nullptr,"Invalid scroll probe or event access unavailable");return nullptr;}
 if(CGWarpMouseCursorPosition(CGPointMake(values[0],values[1]))!=kCGErrorSuccess){napi_throw_error(e,nullptr,"Native scroll pointer unavailable");return nullptr;}
 CGEventRef event=CGEventCreateScrollWheelEvent(nullptr,kCGScrollEventUnitPixel,2,(int32_t)std::round(values[3]),(int32_t)std::round(values[2]));
 if(!event){napi_throw_error(e,nullptr,"Native scroll event unavailable");return nullptr;}
 CGEventSetLocation(event,CGPointMake(values[0],values[1]));CGEventSetIntegerValueField(event,kCGScrollWheelEventIsContinuous,1);
 CGEventSetIntegerValueField(event,kCGScrollWheelEventScrollPhase,scroll);CGEventSetIntegerValueField(event,kCGScrollWheelEventMomentumPhase,inertia);CGEventPost(kCGHIDEventTap,event);CFRelease(event);
 napi_value result;napi_get_boolean(e,true,&result);return result;
}
