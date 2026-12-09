// Installed Mouse65 CI only. Observe the original Escape pair at AppKit's
// dispatch boundary, before Chromium's exclusive-access handler consumes its
// keyDown. Return every identical NSEvent; never handle or repost input.
static id mouseEscapeMonitor=nil;
static __weak NSResponder* mouseEscapeResponder=nil;
static NSMutableArray<NSDictionary*>* mouseEscapeEvents=nil;
static NSMutableArray<NSDictionary*>* mouseEscapePosts=nil;
static uint64_t mouseEscapeSerial=0;
static double mouseEscapeStartedAt=0;
static NSInteger mouseEscapeWindowNumber=0;
static bool mouseEscapeProbeAllowed(){
 return nativeInputProbeAllowed()&&NSThread.isMainThread&&
  [NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] isEqualToString:@"6.0.65"]&&
  ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-665-owner-write"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-665-fullscreen-smoke"]);
}
static void clearMouseEscapeMonitor(){
 if(mouseEscapeMonitor){[NSEvent removeMonitor:mouseEscapeMonitor];mouseEscapeMonitor=nil;}
 mouseEscapeResponder=nil;
}
static void markMouseEscapePost(CGEventRef event){
 markMouseSamplerEscapePost(event);
 if(!mouseEscapeMonitor||!event||CGEventGetIntegerValueField(event,kCGKeyboardEventKeycode)!=53)return;
 // This test-only tag correlates the received pair with this one native post;
 // it does not change the key, flags, timestamp, target or dispatch path.
 CGEventSetIntegerValueField(event,kCGEventSourceUserData,static_cast<int64_t>(mouseEscapeSerial));
 if(mouseEscapePosts.count<8)[mouseEscapePosts addObject:@{
  @"type":@(CGEventGetType(event)),@"keyCode":@(CGEventGetIntegerValueField(event,kCGKeyboardEventKeycode)),
  @"token":@(CGEventGetIntegerValueField(event,kCGEventSourceUserData)),@"flags":@(CGEventGetFlags(event)),
  @"at":@(NSDate.date.timeIntervalSince1970*1000)}];
}
static napi_value mouseEscapeRows(napi_env e,NSArray<NSDictionary*>* values){
 napi_value rows;napi_create_array_with_length(e,values.count,&rows);uint32_t index=0;
 for(NSDictionary* source in values){napi_value row;napi_create_object(e,&row);
  for(NSString* key in source){NSNumber* value=source[key];
   if([@[@"matchesMouseWindow",@"matchesFirstResponder",@"appActive",@"keyWindow",@"isRepeat",@"quartzAvailable"] containsObject:key])boolean(e,row,key.UTF8String,value.boolValue);
   else number(e,row,key.UTF8String,value.doubleValue);
  }napi_set_element(e,rows,index++,row);
 }return rows;
}
static napi_value testEscapeTrace(napi_env e,napi_callback_info info){
 if(!mouseEscapeProbeAllowed()){napi_throw_error(e,nullptr,"Escape observer is installed Mouse65 fullscreen CI-only");return nullptr;}
 size_t count=1,length=0;napi_value args[1];char action[8];napi_get_cb_info(e,info,&count,args,nullptr,nullptr);
 if(count!=1||napi_get_value_string_utf8(e,args[0],action,sizeof(action),&length)!=napi_ok||length==0||length>=sizeof(action)){
  napi_throw_error(e,nullptr,"Invalid Escape observer action");return nullptr;
 }
 const bool begin=std::strcmp(action,"begin")==0,read=std::strcmp(action,"read")==0,end=std::strcmp(action,"end")==0;
 if(!begin&&!read&&!end){napi_throw_error(e,nullptr,"Unsupported Escape observer action");return nullptr;}
 if(begin){
  if(mouseEscapeMonitor||mouseSamplerEscapeRecordingActive()||!mouseWindow||!NSApp.isActive||NSApp.keyWindow!=mouseWindow||!mouseWindow.isKeyWindow||!mouseWindow.firstResponder){
   napi_throw_error(e,nullptr,"Escape observer requires the already focused Mouse window");return nullptr;
  }
  mouseEscapeSerial++;mouseEscapeWindowNumber=mouseWindow.windowNumber;mouseEscapeStartedAt=NSDate.date.timeIntervalSince1970*1000;
  mouseEscapeResponder=mouseWindow.firstResponder;mouseEscapeEvents=[NSMutableArray new];mouseEscapePosts=[NSMutableArray new];
  mouseEscapeMonitor=[NSEvent addLocalMonitorForEventsMatchingMask:(NSEventMaskKeyDown|NSEventMaskKeyUp) handler:^NSEvent*(NSEvent* event){
   if(event.keyCode==53&&event.window==mouseWindow&&mouseEscapeEvents.count<8){
    CGEventRef quartz=event.CGEvent;
    [mouseEscapeEvents addObject:@{@"type":@(event.type),@"keyCode":@(event.keyCode),@"windowNumber":@(event.windowNumber),
     @"at":@(NSDate.date.timeIntervalSince1970*1000),@"timestamp":@(event.timestamp),@"flags":@(event.modifierFlags&NSEventModifierFlagDeviceIndependentFlagsMask),@"rawFlags":@(event.modifierFlags),
     @"matchesMouseWindow":@(event.window==mouseWindow),@"matchesFirstResponder":@(mouseEscapeResponder&&mouseWindow.firstResponder==mouseEscapeResponder),
     @"appActive":@(NSApp.isActive),@"keyWindow":@(NSApp.keyWindow==mouseWindow&&mouseWindow.isKeyWindow),@"isRepeat":@(event.isARepeat),
     @"quartzAvailable":@(quartz!=nullptr),@"quartzType":@(quartz?static_cast<int64_t>(CGEventGetType(quartz)):-1),
     @"token":@(quartz?CGEventGetIntegerValueField(quartz,kCGEventSourceUserData):-1)}];
   }return event;
  }];
  if(!mouseEscapeMonitor){mouseEscapeResponder=nil;napi_throw_error(e,nullptr,"AppKit Escape observer unavailable");return nullptr;}
 }else if(!mouseEscapeMonitor){napi_throw_error(e,nullptr,"Escape observer is not active");return nullptr;}
 napi_value result,source;napi_create_object(e,&result);napi_create_string_utf8(e,"NSEvent local monitor",NAPI_AUTO_LENGTH,&source);napi_set_named_property(e,result,"source",source);
 number(e,result,"pid",NSProcessInfo.processInfo.processIdentifier);number(e,result,"windowNumber",mouseEscapeWindowNumber);number(e,result,"token",mouseEscapeSerial);number(e,result,"startedAt",mouseEscapeStartedAt);number(e,result,"observedAt",NSDate.date.timeIntervalSince1970*1000);
 boolean(e,result,"stopped",end);napi_set_named_property(e,result,"posts",mouseEscapeRows(e,mouseEscapePosts));napi_set_named_property(e,result,"events",mouseEscapeRows(e,mouseEscapeEvents));
 if(end)clearMouseEscapeMonitor();return result;
}
