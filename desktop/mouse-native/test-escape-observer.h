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
static __weak NSWindow* mouseEscapeTargetWindow=nil;
static CGKeyCode mouseEscapeKeyCode=53;
static bool mouseEscapeDialog=false;
static bool mouseRestoreKeyProbeAllowed(){
 const char* restore=std::getenv("MOUSE_665_RESTORE_STATE"),*config=std::getenv("MOUSE_665_OWNER_CONFIG");
 return nativeInputProbeAllowed()&&NSThread.isMainThread&&restore&&*restore&&config&&*config&&
  [NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] isEqualToString:@"6.0.65"]&&
  [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-665-owner-read"];
}
static bool mouseEscapeProbeAllowed(){
 return nativeInputProbeAllowed()&&NSThread.isMainThread&&
  [NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] isEqualToString:@"6.0.65"]&&
  ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-665-owner-write"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-665-fullscreen-smoke"]);
}
static void clearMouseEscapeMonitor(){
 if(mouseEscapeMonitor){[NSEvent removeMonitor:mouseEscapeMonitor];mouseEscapeMonitor=nil;}
 mouseEscapeResponder=nil;mouseEscapeTargetWindow=nil;
}
static void markMouseEscapePost(CGEventRef event){
 markMouseSamplerEscapePost(event);
 if(!mouseEscapeMonitor||!event||CGEventGetIntegerValueField(event,kCGKeyboardEventKeycode)!=mouseEscapeKeyCode)return;
 if(mouseEscapeDialog&&(NSDate.date.timeIntervalSince1970*1000-mouseEscapeStartedAt>5000||mouseEscapePosts.count>=2))return;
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
   if([@[@"matchesMouseWindow",@"matchesTargetWindow",@"matchesFirstResponder",@"appActive",@"keyWindow",@"isRepeat",@"quartzAvailable"] containsObject:key])boolean(e,row,key.UTF8String,value.boolValue);
   else number(e,row,key.UTF8String,value.doubleValue);
  }napi_set_element(e,rows,index++,row);
 }return rows;
}
static napi_value testEscapeTrace(napi_env e,napi_callback_info info){
 if(!mouseEscapeProbeAllowed()&&!mouseRestoreKeyProbeAllowed()){napi_throw_error(e,nullptr,"Key observer is installed Mouse65 fullscreen/restore CI-only");return nullptr;}
 size_t count=3,length=0;napi_value args[3];char action[8];napi_get_cb_info(e,info,&count,args,nullptr,nullptr);
 if((count!=1&&count!=3)||napi_get_value_string_utf8(e,args[0],action,sizeof(action),&length)!=napi_ok||length==0||length>=sizeof(action)){
  napi_throw_error(e,nullptr,"Invalid Escape observer action");return nullptr;
 }
 const bool dialog=std::strcmp(action,"dialog")==0,begin=std::strcmp(action,"begin")==0||dialog,read=std::strcmp(action,"read")==0,end=std::strcmp(action,"end")==0;
 if(!begin&&!read&&!end){napi_throw_error(e,nullptr,"Unsupported Escape observer action");return nullptr;}
 if((dialog&&count!=3)||(!dialog&&count!=1)||(!mouseEscapeProbeAllowed()&&!dialog&&(!mouseEscapeDialog||begin))){napi_throw_error(e,nullptr,"Restore key observation requires its explicit owning dialog");return nullptr;}
 if(begin){
  NSWindow* target=mouseWindow;CGKeyCode code=53;
  if(!dialog){
   if(mouseEscapeMonitor||mouseSamplerEscapeRecordingActive()||!mouseWindow||!NSApp.isActive||NSApp.keyWindow!=mouseWindow||!mouseWindow.isKeyWindow||!mouseWindow.firstResponder){
   napi_throw_error(e,nullptr,"Escape observer requires the already focused Mouse window");return nullptr;
   }
  }else{
   // The only added mode observes one supplied Return/Escape pair in the
   // already attached, key restore sheet. It never focuses or changes it.
   char key[8];size_t size=0;double window=0;
   if(!mouseRestoreKeyProbeAllowed()||napi_get_value_string_utf8(e,args[1],key,sizeof(key),&size)!=napi_ok||size==0||size>=sizeof(key)||
      napi_get_value_double(e,args[2],&window)!=napi_ok||!std::isfinite(window)||window<=0||std::floor(window)!=window||
      (std::strcmp(key,"ENTER")!=0&&std::strcmp(key,"ESC")!=0)){
    napi_throw_error(e,nullptr,"Restore observer requires Return/Escape and an actual alert window");return nullptr;
   }
   target=mouseWindow.attachedSheet;code=std::strcmp(key,"ENTER")==0?36:53;
   if(mouseEscapeMonitor||mouseSamplerEscapeRecordingActive()||!mouseWindow||!target||target==mouseWindow||target.windowNumber!=window||
      !target.visible||!NSApp.isActive||NSApp.keyWindow!=target||!target.isKeyWindow||!target.firstResponder){
    napi_throw_error(e,nullptr,"Restore observer requires the already focused owning alert");return nullptr;
   }
  }
  mouseEscapeSerial++;mouseEscapeTargetWindow=target;mouseEscapeKeyCode=code;mouseEscapeDialog=dialog;mouseEscapeWindowNumber=target.windowNumber;mouseEscapeStartedAt=NSDate.date.timeIntervalSince1970*1000;
  mouseEscapeResponder=target.firstResponder;mouseEscapeEvents=[NSMutableArray new];mouseEscapePosts=[NSMutableArray new];
  mouseEscapeMonitor=[NSEvent addLocalMonitorForEventsMatchingMask:(NSEventMaskKeyDown|NSEventMaskKeyUp) handler:^NSEvent*(NSEvent* event){
   CGEventRef quartz=event.CGEvent;
   if(mouseEscapeDialog&&(NSDate.date.timeIntervalSince1970*1000-mouseEscapeStartedAt>5000||!quartz||CGEventGetIntegerValueField(quartz,kCGEventSourceUserData)!=static_cast<int64_t>(mouseEscapeSerial)))return event;
   if(event.keyCode==mouseEscapeKeyCode&&(mouseEscapeDialog||event.window==mouseWindow)&&mouseEscapeEvents.count<8){
    [mouseEscapeEvents addObject:@{@"type":@(event.type),@"keyCode":@(event.keyCode),@"windowNumber":@(event.windowNumber),
     @"at":@(NSDate.date.timeIntervalSince1970*1000),@"timestamp":@(event.timestamp),@"flags":@(event.modifierFlags&NSEventModifierFlagDeviceIndependentFlagsMask),@"rawFlags":@(event.modifierFlags),
     @"matchesMouseWindow":@(event.window==mouseWindow),@"matchesTargetWindow":@(event.window==mouseEscapeTargetWindow),@"matchesFirstResponder":@(mouseEscapeResponder&&mouseEscapeTargetWindow.firstResponder==mouseEscapeResponder),
     @"appActive":@(NSApp.isActive),@"keyWindow":@(event.window&&NSApp.keyWindow==event.window&&event.window.isKeyWindow),@"isRepeat":@(event.isARepeat),
     @"quartzAvailable":@(quartz!=nullptr),@"quartzType":@(quartz?static_cast<int64_t>(CGEventGetType(quartz)):-1),
     @"token":@(quartz?CGEventGetIntegerValueField(quartz,kCGEventSourceUserData):-1)}];
   }return event;
  }];
  if(!mouseEscapeMonitor){mouseEscapeResponder=nil;napi_throw_error(e,nullptr,"AppKit Escape observer unavailable");return nullptr;}
 }else if(!mouseEscapeMonitor){napi_throw_error(e,nullptr,"Escape observer is not active");return nullptr;}
 napi_value result,source;napi_create_object(e,&result);napi_create_string_utf8(e,"NSEvent local monitor",NAPI_AUTO_LENGTH,&source);napi_set_named_property(e,result,"source",source);
 number(e,result,"pid",NSProcessInfo.processInfo.processIdentifier);number(e,result,"windowNumber",mouseEscapeWindowNumber);number(e,result,"token",mouseEscapeSerial);number(e,result,"startedAt",mouseEscapeStartedAt);number(e,result,"observedAt",NSDate.date.timeIntervalSince1970*1000);
 number(e,result,"ownerWindowNumber",mouseWindow.windowNumber);number(e,result,"keyCode",mouseEscapeKeyCode);boolean(e,result,"dialog",mouseEscapeDialog);
 boolean(e,result,"stopped",end);napi_set_named_property(e,result,"posts",mouseEscapeRows(e,mouseEscapePosts));napi_set_named_property(e,result,"events",mouseEscapeRows(e,mouseEscapeEvents));
 if(end)clearMouseEscapeMonitor();return result;
}
