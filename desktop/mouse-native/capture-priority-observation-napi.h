// Included inside mouse_capture_native after its state/owned()/now(). All input
// reads are confined to the original own-app dequeue, during one Mouse65 CI
// notebook case. No event monitor, Carbon handler, tap, post, or input mutation.
static mouse_capture_observation::Recorder captureObservation;
static uint64_t captureObservationSerial=0;
static bool captureObservationAllowed(){
 return nativeInputProbeAllowed()&&NSThread.isMainThread&&
  [NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] isEqualToString:@"6.0.65"]&&
  [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-662-notebook-smoke"];
}
static bool captureObservationCheck(double at){
 return captureObservation.checkOwnershipInterval(NSProcessInfo.processInfo.processIdentifier,
  mouseWindow?mouseWindow.windowNumber:0,menuBeganAt,installed&&owned(),at);
}
struct CaptureDequeueObservation {
 mouse_capture_observation::Row row;
 uint64_t token=0;
 bool record=false;
 CaptureDequeueObservation(id app,NSEvent* event,NSEventMask mask,NSRunLoopMode mode,BOOL dequeue){
  if(!NSThread.isMainThread||app!=NSApp||!captureObservation.active)return;
  @try {
   const double at=now();if(!captureObservationCheck(at))return;
   token=captureObservation.token;captureObservation.returns++;
   if(!event){captureObservation.irrelevant++;return;}
   const bool key=event.type==NSEventTypeKeyDown||event.type==NSEventTypeKeyUp;
   if(!key&&event.type!=NSEventTypeSystemDefined){captureObservation.irrelevant++;return;}
   NSWindow* eventWindow=event.window;
   if(eventWindow&&eventWindow!=mouseWindow){captureObservation.foreignWindow++;return;}
   if(key&&event.keyCode!=shortcutLease.key&&(!held.key||event.keyCode!=held.keyCode)){captureObservation.irrelevant++;return;}
   // No characters, key text, data1/data2, or foreign-window data is read.
   record=true;row.at=at;row.timestamp=event.timestamp;row.mask=mask;row.flags=event.modifierFlags;
   row.type=static_cast<int>(event.type);row.key=key?event.keyCode:-1;row.subtype=key?0:static_cast<int>(event.subtype);
   row.mode=[mode isEqualToString:NSEventTrackingRunLoopMode]?1:[mode isEqualToString:NSDefaultRunLoopMode]?2:[mode isEqualToString:NSModalPanelRunLoopMode]?3:0;
   row.dequeue=dequeue;row.nilWindow=!eventWindow;row.eventWindow=eventWindow?eventWindow.windowNumber:0;
   row.repeat=key&&event.isARepeat;row.captureBusy=captureBusy;row.deliveryReady=delivery!=nullptr;
   row.before=mouse_capture_observation::heldBits(held);
   // Public read-only NSEvent.eventRef is valid for every event type. Reading
   // metadata does not install/consume a Carbon handler or change its target.
   // https://developer.apple.com/documentation/appkit/nsevent/eventref
   if(!key){
    EventRef carbon=static_cast<EventRef>(const_cast<void*>(event.eventRef));row.carbonAvailable=carbon!=nullptr;
    if(carbon){row.carbonClass=GetEventClass(carbon);row.carbonKind=GetEventKind(carbon);
     if(row.carbonClass==kEventClassKeyboard&&(row.carbonKind==kEventHotKeyPressed||row.carbonKind==kEventHotKeyReleased)){
      EventHotKeyID id{};row.hotKeyIDRead=true;row.hotKeyStatus=GetEventParameter(carbon,kEventParamDirectObject,typeEventHotKeyID,nullptr,sizeof(id),nullptr,&id);
      if(row.hotKeyStatus==noErr){row.hotKeySignature=id.signature;row.hotKeyID=id.id;}
     }
    }
   }
  } @catch(NSException* exception){(void)exception;record=false;captureObservation.errors++;}
 }
 void policy(const mouse_capture_priority::Event& event,const mouse_capture_priority::Scope& scope,const mouse_capture_priority::Held& before,mouse_capture_priority::Decision result){
  if(!record)return;row.decision=static_cast<int>(result);row.active=scope.active;row.menu=scope.menu;row.ready=scope.ready;row.shortcutEnabled=scope.shortcutEnabled;
  row.reason=mouse_capture_observation::policyReason(result,event,scope,before);
 }
 void queued(napi_status result,uint64_t request){
  if(!record)return;row.queueStatus=result;row.requestSerial=request;
  row.reason=result==napi_ok?mouse_capture_observation::Reason::queued:mouse_capture_observation::Reason::queueFailed;
 }
 ~CaptureDequeueObservation(){if(record){row.after=mouse_capture_observation::heldBits(held);captureObservation.append(token,row);}}
};
static void captureObservationString(napi_env env,napi_value value,const char* key,const char* text){
 napi_value item;napi_create_string_utf8(env,text,NAPI_AUTO_LENGTH,&item);napi_set_named_property(env,value,key,item);
}
static void captureObservationUnsigned(napi_env env,napi_value value,const char* key,uint64_t numberValue){
 // Preserve full NSEventMask/flags even when NSUInteger exceeds JSON's exact
 // integer range. No address or pointer value is exported.
 char text[24];std::snprintf(text,sizeof(text),"%llu",static_cast<unsigned long long>(numberValue));captureObservationString(env,value,key,text);
}
static napi_value captureObservationSnapshot(napi_env env,double at){
 napi_value value,rows;napi_create_object(env,&value);napi_create_array_with_length(env,captureObservation.count,&rows);
 captureObservationString(env,value,"schema","mouse65-native-capture-dequeue/v1");captureObservationString(env,value,"clock","NSDate.timeIntervalSince1970*1000");
 captureObservationString(env,value,"source","original NSApplication.nextEventMatchingMask return");captureObservationString(env,value,"stopReason",mouse_capture_observation::stopName(captureObservation.stop));
 boolean(env,value,"diagnosticOnly",true);boolean(env,value,"fixtureOnly",true);boolean(env,value,"active",captureObservation.active);
 number(env,value,"pid",captureObservation.pid);number(env,value,"windowNumber",captureObservation.window);number(env,value,"token",captureObservation.token);
 number(env,value,"startedAt",captureObservation.startedAt);number(env,value,"deadlineAt",captureObservation.deadlineAt);number(env,value,"menuBeganAt",captureObservation.menuBeganAt);number(env,value,"stoppedAt",captureObservation.stoppedAt);number(env,value,"observedAt",at);
 number(env,value,"eventLimit",mouse_capture_observation::limit);number(env,value,"returns",captureObservation.returns);number(env,value,"irrelevant",captureObservation.irrelevant);number(env,value,"foreignWindow",captureObservation.foreignWindow);number(env,value,"omitted",captureObservation.omitted);number(env,value,"errors",captureObservation.errors);
 boolean(env,value,"captureBusy",captureBusy);boolean(env,value,"deliveryReady",delivery!=nullptr);boolean(env,value,"pending",held.pending);boolean(env,value,"heldKey",held.key);boolean(env,value,"heldButton",held.button);
 boolean(env,value,"owned",owned());number(env,value,"menuCount",menus.count);number(env,value,"currentMenuBeganAt",menuBeganAt);number(env,value,"currentWindowNumber",mouseWindow?mouseWindow.windowNumber:0);
 for(std::size_t i=0;i<captureObservation.count;i++){
  const auto& row=captureObservation.rows[i];napi_value item;napi_create_object(env,&item);
  number(env,item,"at",row.at);number(env,item,"timestamp",row.timestamp);number(env,item,"type",row.type);number(env,item,"keyCode",row.key);number(env,item,"subtype",row.subtype);number(env,item,"mode",row.mode);number(env,item,"eventWindowNumber",row.eventWindow);
  captureObservationUnsigned(env,item,"mask",row.mask);captureObservationUnsigned(env,item,"flags",row.flags);
  boolean(env,item,"dequeue",row.dequeue);boolean(env,item,"nilWindow",row.nilWindow);boolean(env,item,"repeat",row.repeat);boolean(env,item,"captureBusy",row.captureBusy);boolean(env,item,"deliveryReady",row.deliveryReady);
  number(env,item,"decision",row.decision);captureObservationString(env,item,"reason",mouse_capture_observation::reasonName(row.reason));number(env,item,"requestSerial",row.requestSerial);number(env,item,"queueStatus",row.queueStatus);
  boolean(env,item,"scopeActive",row.active);boolean(env,item,"scopeMenu",row.menu);boolean(env,item,"scopeReady",row.ready);boolean(env,item,"shortcutEnabled",row.shortcutEnabled);number(env,item,"heldBefore",row.before);number(env,item,"heldAfter",row.after);
  boolean(env,item,"carbonAvailable",row.carbonAvailable);number(env,item,"carbonClass",row.carbonClass);number(env,item,"carbonKind",row.carbonKind);boolean(env,item,"hotKeyIDRead",row.hotKeyIDRead);number(env,item,"hotKeyStatus",row.hotKeyStatus);number(env,item,"hotKeySignature",row.hotKeySignature);number(env,item,"hotKeyID",row.hotKeyID);
  napi_set_element(env,rows,static_cast<uint32_t>(i),item);
 }
 napi_set_named_property(env,value,"events",rows);return value;
}
static napi_value testCapturePriorityObservation(napi_env env,napi_callback_info info){
 if(!captureObservationAllowed()){napi_throw_error(env,nullptr,"Capture dequeue observer is installed Mouse65 notebook CI-only");return nullptr;}
 size_t count=2,length=0;napi_value args[2];char action[8];napi_get_cb_info(env,info,&count,args,nullptr,nullptr);
 if(count<1||napi_get_value_string_utf8(env,args[0],action,sizeof(action),&length)!=napi_ok||length==0||length>=sizeof(action)){
  napi_throw_error(env,nullptr,"Invalid capture dequeue observer action");return nullptr;
 }
 const bool begin=std::strcmp(action,"begin")==0,read=std::strcmp(action,"read")==0,end=std::strcmp(action,"end")==0;
 if(!begin&&!read&&!end){napi_throw_error(env,nullptr,"Unsupported capture dequeue observer action");return nullptr;}
 double expectedToken=0;
 if((begin&&count!=1)||(!begin&&(count!=2||napi_get_value_double(env,args[1],&expectedToken)!=napi_ok||!captureObservation.ownsToken(expectedToken)))){
  napi_throw_error(env,nullptr,"Capture dequeue observer token is missing or changed");return nullptr;
 }
 const double at=now();
 if(begin){
  if(!installed||!owned()||!menus.count||!captureObservation.begin(captureObservationSerial+1,NSProcessInfo.processInfo.processIdentifier,mouseWindow.windowNumber,menuBeganAt,at)){
   napi_throw_error(env,nullptr,"Capture dequeue observer requires the current own menu and no active observation");return nullptr;
  }
  captureObservationSerial++;
 }else if(!captureObservation.token){napi_throw_error(env,nullptr,"Capture dequeue observer was not started");return nullptr;}
 else captureObservationCheck(at);
 if(end)captureObservation.end(mouse_capture_observation::Stop::ended,at);
 return captureObservationSnapshot(env,at);
}
