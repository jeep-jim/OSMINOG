// A native menu tracks events before NSApplication.sendEvent: / NSEvent local
// monitors. Preserve the explicit screenshot event at the own-app dequeue
// boundary instead. The original Electron method is always called unchanged;
// only the exact owned capture press is consumed after it returns.
// https://developer.apple.com/documentation/appkit/nsapplication/nextevent(matching:until:inmode:dequeue:)
// https://developer.apple.com/documentation/appkit/nsmenu/didbegintrackingnotification
#import <objc/runtime.h>
#include <Carbon/Carbon.h>
#include <cstdio>
#include "capture-priority-policy.h"
#include "capture-priority-observation.h"
#include <memory>
namespace mouse_capture_native {
using namespace mouse_capture_priority;
using NextEvent=NSEvent*(*)(id,SEL,NSEventMask,NSDate*,NSRunLoopMode,BOOL);
static NextEvent original=nullptr;
static Class applicationClass=Nil;
static const char* methodTypes=nullptr;
static napi_threadsafe_function delivery=nullptr;
static napi_threadsafe_function shortcutStateDelivery=nullptr;
static bool shortcutStateQueued=false;
static uint64_t installEpoch=0;
static ShortcutLease shortcutLease;
static EventHotKeyRef shortcutRef=nullptr;
static EventHandlerRef shortcutHandler=nullptr;
static OSStatus shortcutHandlerStatus=eventNotHandledErr;
static constexpr OSType shortcutSignature=0x4d534350; // This process's Mouse capture lease only.
static UInt32 shortcutID=0;
static bool shortcutHeld=false;
static NSHashTable<NSMenu*>* menus=nil;
static NSMutableArray* tokens=nil;
static __weak NSWindow* owner=nil;
static mouse_capture_priority::Rect region;
static Held held;
static bool installed=false,shortcutEnabled=false,captureBusy=false;
static uint64_t serial=0,pendingSerial=0,delivered=0,completed=0;
static double queuedAt=0,deliveredAt=0,completedAt=0,menuBeganAt=0,menuEndedAt=0;
static unsigned lastTrigger=0;
static bool lastCaptured=false;
struct Request {uint64_t serial;unsigned trigger;double at,x,y;NSInteger window;NSUInteger flags;unsigned route=0;UInt32 registration=0;uint64_t epoch=0;};
static double now(){return NSDate.date.timeIntervalSince1970*1000;}
static bool owned(){return mouseWindow&&owner==mouseWindow&&!windowClosing&&NSApp.active&&mouseWindow.visible&&NSApp.mainWindow==mouseWindow&&!NSApp.modalWindow&&!mouseWindow.attachedSheet;}
static napi_value status(napi_env,napi_callback_info);
static unsigned resolveShortcutKey(){
 // Match Chromium's layout-aware VKEY_A registration. This reads public
 // keyboard-layout metadata, never typed characters or keyboard state.
 TISInputSourceRef input=TISCopyCurrentKeyboardLayoutInputSource();if(!input)return 0;
 CFTypeRef data=TISGetInputSourceProperty(input,kTISPropertyUnicodeKeyLayoutData);
 const UCKeyboardLayout* layout=data&&CFGetTypeID(data)==CFDataGetTypeID()?reinterpret_cast<const UCKeyboardLayout*>(CFDataGetBytePtr(static_cast<CFDataRef>(data))):nullptr;
 const unsigned key=shortcutKeyForLayout([&](unsigned candidate){
  if(!layout)return LayoutCharacter{};
  UInt32 dead=0;UniChar characters[4]={};UniCharCount length=0;
  const OSStatus result=UCKeyTranslate(layout,static_cast<UInt16>(candidate),kUCKeyActionDown,0,LMGetKbdLast(),kUCKeyTranslateNoDeadKeysBit,&dead,4,&length,characters);
  return result==noErr&&length?LayoutCharacter{characters[0],dead!=0}:LayoutCharacter{};
 });CFRelease(input);return key;
}
static OSStatus acquireShortcut(){
 if(!shortcutHandler)return shortcutHandlerStatus==noErr?paramErr:shortcutHandlerStatus;
 if(shortcutRef||shortcutID==UINT32_MAX)return paramErr;
 const EventHotKeyID id{shortcutSignature,++shortcutID};shortcutHeld=false;
 const OSStatus result=RegisterEventHotKey(shortcutLease.key,controlKey,id,GetApplicationEventTarget(),0,&shortcutRef);
 return result==noErr&&!shortcutRef?paramErr:result;
}
static OSStatus releaseShortcut(){
 if(!shortcutRef)return noErr;
 const OSStatus result=UnregisterEventHotKey(shortcutRef);
 if(result==noErr){shortcutRef=nullptr;shortcutHeld=false;}return result;
}
static void notifyShortcutState(){
 if(!installed||!shortcutStateDelivery||shortcutStateQueued)return;
 auto* epoch=new uint64_t(installEpoch);
 if(napi_call_threadsafe_function(shortcutStateDelivery,epoch,napi_tsfn_nonblocking)==napi_ok)shortcutStateQueued=true;else delete epoch;
}
static bool shortcutBlocked(){return (menus.count&&owned())||held.key;}
static void reconcileShortcut(){
 const bool registered=shortcutLease.registered,suspended=shortcutLease.suspended;const int result=shortcutLease.status;
 shortcutLease.reconcile(shortcutBlocked(),acquireShortcut,releaseShortcut);shortcutEnabled=shortcutLease.available();
 if(registered!=shortcutLease.registered||suspended!=shortcutLease.suspended||result!=shortcutLease.status)notifyShortcutState();
}
static void refreshShortcutLayout(){
 if(!installed||!NSThread.isMainThread)return;
 shortcutLease.rebind(resolveShortcutKey(),shortcutBlocked(),acquireShortcut,releaseShortcut);
 shortcutEnabled=shortcutLease.available();notifyShortcutState();
}
static OSStatus shortcutEvent(EventHandlerCallRef,EventRef event,void*){
 if(!installed||!NSThread.isMainThread||!event||GetEventClass(event)!=kEventClassKeyboard)return eventNotHandledErr;
 const UInt32 kind=GetEventKind(event);if(kind!=kEventHotKeyPressed&&kind!=kEventHotKeyReleased)return eventNotHandledErr;
 EventHotKeyID id{};if(GetEventParameter(event,kEventParamDirectObject,typeEventHotKeyID,nullptr,sizeof(id),nullptr,&id)!=noErr||id.signature!=shortcutSignature||id.id!=shortcutID||!shortcutRef||!shortcutLease.enabled||!shortcutLease.registered)return eventNotHandledErr;
 if(kind==kEventHotKeyReleased){shortcutHeld=false;return noErr;}
 if(shortcutHeld)return noErr;shortcutHeld=true;
 auto* value=new Request{0,2,now(),0,0,0,0,1,shortcutID,installEpoch};
 if(!delivery||napi_call_threadsafe_function(delivery,value,napi_tsfn_nonblocking)!=napi_ok)delete value;
 return noErr;
}
#include "capture-priority-observation-napi.h"
static SEL selector(){return @selector(nextEventMatchingMask:untilDate:inMode:dequeue:);}
static NSEvent* next(id app,SEL method,NSEventMask mask,NSDate* date,NSRunLoopMode mode,BOOL dequeue){
 NSEvent* event=original?original(app,method,mask,date,mode,dequeue):nil;
 CaptureDequeueObservation observation(app,event,mask,mode,dequeue);
 if(!installed||app!=NSApp||!dequeue||!event||!NSThread.isMainThread)return event;
 if(!menus.count&&!held.button&&!held.key){observation.row.reason=mouse_capture_observation::Reason::noTrackedMenu;return event;}
 Event input;switch(event.type){case NSEventTypeLeftMouseDown:input.kind=Kind::leftDown;break;case NSEventTypeLeftMouseUp:input.kind=Kind::leftUp;break;case NSEventTypeLeftMouseDragged:input.kind=Kind::leftDrag;break;case NSEventTypeKeyDown:input.kind=Kind::keyDown;break;case NSEventTypeKeyUp:input.kind=Kind::keyUp;break;default:observation.row.reason=mouse_capture_observation::Reason::outsidePolicy;return event;}
 const auto flags=event.modifierFlags;
 input.modifiers=((flags&NSEventModifierFlagControl)?control:0)|((flags&NSEventModifierFlagShift)?shift:0)|((flags&NSEventModifierFlagOption)?option:0)|((flags&NSEventModifierFlagCommand)?command:0);
 if(input.kind==Kind::keyDown||input.kind==Kind::keyUp){input.key=event.keyCode;input.repeat=event.isARepeat;}
 NSView* content=mouseWindow.contentView;NSPoint point=event.window?[event.window convertPointToScreen:event.locationInWindow]:NSEvent.mouseLocation;
 const NSRect contentScreen=mouseWindow?[mouseWindow convertRectToScreen:[content convertRect:content.bounds toView:nil]]:NSZeroRect;
 input.x=point.x-NSMinX(contentScreen);input.y=NSMaxY(contentScreen)-point.y;
 // Consent gates frame acquisition, not whether the explicit screenshot press
 // is allowed to dismiss its source menu. The main callback reports a denial
 // without opening consent UI or acquiring pixels while this menu is open.
 Scope scope;scope.active=owned();scope.menu=menus.count>0;scope.ready=delivery&&!captureBusy;scope.shortcutEnabled=shortcutEnabled;scope.shortcutKey=shortcutLease.key;
 scope.width=NSWidth(contentScreen);scope.height=NSHeight(contentScreen);
 // An open menu, another native window, or a sheet painted over the footer
 // must remain its own click target. The query reads no window content.
 scope.buttonUncovered=scope.active&&input.kind==Kind::leftDown&&[NSWindow windowNumberAtPoint:point belowWindowWithWindowNumber:0]==mouseWindow.windowNumber;
 const Held before=held;const Decision result=decide(input,scope,region,held);
 observation.policy(input,scope,before,result);
 // Keep the registration parked after menu dismissal until the initiating
 // local release is consumed. Carbon must not steal that paired key-up.
 if(before.key&&!held.key)reconcileShortcut();
 if(result==Decision::pass)return event;if(result==Decision::consume)return nil;
 const uint64_t request=++serial;const double at=now();const unsigned trigger=result==Decision::button?1u:2u;auto* value=new Request{request,trigger,at,input.x,input.y,mouseWindow.windowNumber,flags};
 const napi_status queued=napi_call_threadsafe_function(delivery,value,napi_tsfn_nonblocking);observation.queued(queued,request);
 if(queued!=napi_ok){delete value;held=before;return event;}
 held.pending=true;pendingSerial=request;queuedAt=at;lastTrigger=trigger;return nil;
}
static void callJS(napi_env env,napi_value callback,void*,void* raw){
 std::unique_ptr<Request> request(static_cast<Request*>(raw));if(!env||!callback||!request)return;
 if(request->route==1){
  if(!installed||request->epoch!=installEpoch||!shortcutLease.enabled||!shortcutLease.registered||request->registration!=shortcutID)return;
  napi_value value,kind,undefined,result;napi_create_object(env,&value);napi_create_string_utf8(env,"global-shortcut",NAPI_AUTO_LENGTH,&kind);napi_set_named_property(env,value,"kind",kind);
  napi_get_undefined(env,&undefined);napi_call_function(env,undefined,callback,1,&value,&result);return;
 }
 if(!installed||request->serial!=pendingSerial||!held.pending)return;
 delivered=request->serial;deliveredAt=now();napi_value result,value,undefined;
 napi_create_object(env,&value);number(env,value,"serial",request->serial);number(env,value,"at",request->at);number(env,value,"x",request->x);number(env,value,"y",request->y);number(env,value,"windowNumber",request->window);number(env,value,"pid",NSProcessInfo.processInfo.processIdentifier);number(env,value,"modifiers",request->flags);
 napi_value trigger;napi_create_string_utf8(env,request->trigger==1?"button":"shortcut",NAPI_AUTO_LENGTH,&trigger);napi_set_named_property(env,value,"trigger",trigger);boolean(env,value,"tracking",menus.count>0);boolean(env,value,"owned",owned());
 napi_get_undefined(env,&undefined);if(napi_call_function(env,undefined,callback,1,&value,&result)!=napi_ok){held.pending=false;pendingSerial=0;}
}
static void shortcutStateJS(napi_env env,napi_value callback,void*,void* raw){
 std::unique_ptr<uint64_t> epoch(static_cast<uint64_t*>(raw));if(!epoch||*epoch!=installEpoch)return;
 shortcutStateQueued=false;if(!env||!callback||!installed)return;
 // This notification carries no old menu state. JS rereads the current lease;
 // delayed begin/end notices cannot change native registration or ownership.
 napi_value value,kind,undefined,result;napi_create_object(env,&value);napi_create_string_utf8(env,"shortcut-state",NAPI_AUTO_LENGTH,&kind);napi_set_named_property(env,value,"kind",kind);
 napi_get_undefined(env,&undefined);napi_call_function(env,undefined,callback,1,&value,&result);
}
static napi_value status(napi_env env,napi_callback_info){
 const double observedAt=now();
 napi_value value;napi_create_object(env,&value);boolean(env,value,"installed",installed);boolean(env,value,"owned",owned());boolean(env,value,"pending",held.pending);boolean(env,value,"shortcutEnabled",shortcutEnabled);boolean(env,value,"screenAlreadyAllowed",CGPreflightScreenCaptureAccess());boolean(env,value,"buttonRegion",valid(region));number(env,value,"menuCount",menus.count);number(env,value,"windowNumber",mouseWindow?mouseWindow.windowNumber:0);number(env,value,"serial",serial);number(env,value,"pendingSerial",pendingSerial);number(env,value,"delivered",delivered);number(env,value,"completed",completed);number(env,value,"queuedAt",queuedAt);number(env,value,"deliveredAt",deliveredAt);number(env,value,"completedAt",completedAt);number(env,value,"menuBeganAt",menuBeganAt);number(env,value,"menuEndedAt",menuEndedAt);number(env,value,"lastTrigger",lastTrigger);boolean(env,value,"lastCaptured",lastCaptured);
 // A read-only clock witness shares the exact source and precision of native
 // delivery. JS Date.now() truncates milliseconds and cannot order that event.
 napi_value clock;napi_create_string_utf8(env,"NSDate.timeIntervalSince1970*1000",NAPI_AUTO_LENGTH,&clock);napi_set_named_property(env,value,"clock",clock);
 number(env,value,"observedAt",observedAt);number(env,value,"pid",NSProcessInfo.processInfo.processIdentifier);
 boolean(env,value,"shortcutRegistered",shortcutLease.registered);boolean(env,value,"shortcutSuspended",shortcutLease.suspended);boolean(env,value,"shortcutAvailable",shortcutLease.available());number(env,value,"shortcutRegistrationStatus",shortcutLease.status);
 number(env,value,"shortcutKeyCode",shortcutLease.key);
 return value;
}
static void clear(void*){
 if(captureObservation.active)captureObservation.end(mouse_capture_observation::Stop::disposed,now());
 installed=false;++installEpoch;shortcutStateQueued=false;shortcutLease.dispose(releaseShortcut);shortcutEnabled=false;
 if(shortcutHandler){RemoveEventHandler(shortcutHandler);shortcutHandler=nullptr;}
 captureBusy=false;held={};region={};owner=nil;menus=nil;
 for(id token in tokens)[NSNotificationCenter.defaultCenter removeObserver:token];tokens=nil;
 if(applicationClass&&original){Method method=class_getInstanceMethod(applicationClass,selector());if(method&&method_getImplementation(method)==(IMP)next)class_replaceMethod(applicationClass,selector(),(IMP)original,methodTypes);}
 // Keep the original IMP available if another own-app wrapper was installed
 // after ours and still calls us. The disabled wrapper remains a pass-through.
 if(delivery){auto current=delivery;delivery=nullptr;napi_release_threadsafe_function(current,napi_tsfn_abort);}
 if(shortcutStateDelivery){auto current=shortcutStateDelivery;shortcutStateDelivery=nullptr;napi_release_threadsafe_function(current,napi_tsfn_abort);}
}
static napi_value install(napi_env env,napi_callback_info info){
 size_t count=1;napi_value values[1];napi_get_cb_info(env,info,&count,values,nullptr,nullptr);napi_valuetype type;
 if(!NSThread.isMainThread||count!=1||napi_typeof(env,values[0],&type)!=napi_ok||type!=napi_function||!mouseWindow){napi_throw_error(env,nullptr,"Mouse screenshot callback and window required");return nullptr;}
 if(installed){napi_throw_error(env,nullptr,"Mouse screenshot priority already installed");return nullptr;}
 if(shortcutRef){napi_throw_error(env,nullptr,"Mouse screenshot shortcut could not be released");return nullptr;}
 napi_value name;napi_create_string_utf8(env,"MouseNativeCapturePriority",NAPI_AUTO_LENGTH,&name);
 if(napi_create_threadsafe_function(env,values[0],nullptr,name,1,1,nullptr,nullptr,nullptr,callJS,&delivery)!=napi_ok){napi_throw_error(env,nullptr,"Mouse screenshot callback unavailable");return nullptr;}
 napi_unref_threadsafe_function(env,delivery);napi_create_string_utf8(env,"MouseNativeCaptureShortcutState",NAPI_AUTO_LENGTH,&name);
 if(napi_create_threadsafe_function(env,values[0],nullptr,name,1,1,nullptr,nullptr,nullptr,shortcutStateJS,&shortcutStateDelivery)!=napi_ok){clear(nullptr);napi_throw_error(env,nullptr,"Mouse screenshot state callback unavailable");return nullptr;}
 napi_unref_threadsafe_function(env,shortcutStateDelivery);applicationClass=object_getClass(NSApp);Method method=class_getInstanceMethod(applicationClass,selector());
 if(!method){clear(nullptr);napi_throw_error(env,nullptr,"Mouse event dequeue unavailable");return nullptr;}
 original=(NextEvent)method_getImplementation(method);methodTypes=method_getTypeEncoding(method);
 if(!class_addMethod(applicationClass,selector(),(IMP)next,methodTypes))class_replaceMethod(applicationClass,selector(),(IMP)next,methodTypes);
 menus=[NSHashTable weakObjectsHashTable];tokens=[NSMutableArray new];shortcutLease={};shortcutLease.key=resolveShortcutKey();installed=true;++installEpoch;
 const EventTypeSpec shortcutTypes[]={{kEventClassKeyboard,kEventHotKeyPressed},{kEventClassKeyboard,kEventHotKeyReleased}};
 shortcutHandlerStatus=InstallApplicationEventHandler(NewEventHandlerUPP(shortcutEvent),2,shortcutTypes,nullptr,&shortcutHandler);
 auto center=NSNotificationCenter.defaultCenter;
 [tokens addObject:[center addObserverForName:NSMenuDidBeginTrackingNotification object:nil queue:nil usingBlock:^(NSNotification* note){
  if(!installed||!NSThread.isMainThread||![note.object isKindOfClass:NSMenu.class]||!mouseWindow||!NSApp.active||NSApp.keyWindow!=mouseWindow||NSApp.modalWindow||mouseWindow.attachedSheet)return;
  owner=mouseWindow;[menus addObject:note.object];menuBeganAt=now();reconcileShortcut();
 }]];
 [tokens addObject:[center addObserverForName:NSMenuDidEndTrackingNotification object:nil queue:nil usingBlock:^(NSNotification* note){if([menus containsObject:note.object]){[menus removeObject:note.object];menuEndedAt=now();if(!menus.count){captureObservation.end(mouse_capture_observation::Stop::ended,menuEndedAt);owner=nil;}reconcileShortcut();}}]];
 [tokens addObject:[center addObserverForName:NSApplicationDidResignActiveNotification object:NSApp queue:nil usingBlock:^(NSNotification* note){(void)note;held.key=false;held.button=false;reconcileShortcut();}]];
 [tokens addObject:[center addObserverForName:NSApplicationDidBecomeActiveNotification object:NSApp queue:nil usingBlock:^(NSNotification* note){(void)note;reconcileShortcut();}]];
 [tokens addObject:[center addObserverForName:NSWindowDidResignMainNotification object:mouseWindow queue:nil usingBlock:^(NSNotification* note){(void)note;held.key=false;held.button=false;reconcileShortcut();}]];
 [tokens addObject:[center addObserverForName:NSWindowDidBecomeMainNotification object:mouseWindow queue:nil usingBlock:^(NSNotification* note){(void)note;reconcileShortcut();}]];
 [tokens addObject:[center addObserverForName:NSTextInputContextKeyboardSelectionDidChangeNotification object:nil queue:nil usingBlock:^(NSNotification* note){(void)note;refreshShortcutLayout();}]];
 [tokens addObject:[center addObserverForName:NSWindowWillCloseNotification object:mouseWindow queue:nil usingBlock:^(NSNotification* note){(void)note;clear(nullptr);}]];
 napi_add_env_cleanup_hook(env,clear,nullptr);return status(env,nullptr);
}
static napi_value configure(napi_env env,napi_callback_info info){
 size_t count=2;napi_value values[2];napi_get_cb_info(env,info,&count,values,nullptr,nullptr);bool enabled=false;
 if(count!=2||!NSThread.isMainThread||napi_get_value_bool(env,values[1],&enabled)!=napi_ok){napi_throw_error(env,nullptr,"Invalid screenshot priority configuration");return nullptr;}
 shortcutEnabled=enabled&&shortcutLease.available();mouse_capture_priority::Rect nextRegion;const char* keys[]={"x","y","width","height","viewportWidth","viewportHeight"};double* target[]={&nextRegion.x,&nextRegion.y,&nextRegion.width,&nextRegion.height,&nextRegion.viewportWidth,&nextRegion.viewportHeight};bool validInput=true;
 for(size_t i=0;i<6;i++){napi_value value;if(napi_get_named_property(env,values[0],keys[i],&value)!=napi_ok||napi_get_value_double(env,value,target[i])!=napi_ok){validInput=false;break;}}
 region=validInput&&valid(nextRegion)?nextRegion:mouse_capture_priority::Rect{};return status(env,nullptr);
}
static napi_value configureShortcut(napi_env env,napi_callback_info info){
 size_t count=1;napi_value value;napi_get_cb_info(env,info,&count,&value,nullptr,nullptr);bool enabled=false;
 if(!installed||!NSThread.isMainThread||count!=1||napi_get_value_bool(env,value,&enabled)!=napi_ok){napi_throw_error(env,nullptr,"Invalid screenshot shortcut configuration");return nullptr;}
 // A preference change must still consume the release of an already consumed
 // press. Disabled leases never re-register when that release arrives.
 shortcutLease.configure(enabled,shortcutBlocked(),acquireShortcut,releaseShortcut);shortcutEnabled=shortcutLease.available();return status(env,nullptr);
}
static napi_value finish(napi_env env,napi_callback_info info){
 size_t count=2;napi_value values[2];napi_get_cb_info(env,info,&count,values,nullptr,nullptr);double numberValue=0;bool captured=false;
 if(!NSThread.isMainThread||count!=2||napi_get_value_double(env,values[0],&numberValue)!=napi_ok||napi_get_value_bool(env,values[1],&captured)!=napi_ok||!std::isfinite(numberValue)||numberValue<0||std::floor(numberValue)!=numberValue){napi_throw_error(env,nullptr,"Invalid screenshot completion");return nullptr;}
 if(held.pending&&(uint64_t)numberValue==pendingSerial){
  completed=pendingSerial;completedAt=now();lastCaptured=captured;held.pending=false;pendingSerial=0;
  // The source menu is dismissed ONLY after the unchanged OS frame has been
  // acquired. This releases AppKit tracking before the editor takes focus.
  if(captured&&owned())for(NSMenu* menu in menus.allObjects)[menu cancelTrackingWithoutAnimation];
 }
 else if(numberValue==0&&captured&&!held.pending&&owned()){
  // A registered OS shortcut can be handled before AppKit dequeues a key.
  // Its normal production path still reports completion only after acquire.
  completedAt=now();lastCaptured=true;for(NSMenu* menu in menus.allObjects)[menu cancelTrackingWithoutAnimation];
 }
 return status(env,nullptr);
}
static napi_value dispose(napi_env env,napi_callback_info){clear(nullptr);return status(env,nullptr);}
static napi_value busy(napi_env env,napi_callback_info info){
 size_t count=1;napi_value values[1];napi_get_cb_info(env,info,&count,values,nullptr,nullptr);bool value=false;
 if(!NSThread.isMainThread||count!=1||napi_get_value_bool(env,values[0],&value)!=napi_ok){napi_throw_error(env,nullptr,"Invalid screenshot activity");return nullptr;}
 captureBusy=value;return status(env,nullptr);
}
static void exports(napi_env env,napi_value target){
 napi_property_descriptor methods[]={{"capturePriorityInstall",0,install,0,0,0,napi_default,0},{"capturePriorityConfigure",0,configure,0,0,0,napi_default,0},{"capturePriorityShortcut",0,configureShortcut,0,0,0,napi_default,0},{"capturePriorityFinish",0,finish,0,0,0,napi_default,0},{"capturePriorityState",0,status,0,0,0,napi_default,0},{"capturePriorityBusy",0,busy,0,0,0,napi_default,0},{"capturePriorityDispose",0,dispose,0,0,0,napi_default,0},{"testCapturePriorityObservation",0,testCapturePriorityObservation,0,0,0,napi_default,0}};
 napi_define_properties(env,target,sizeof(methods)/sizeof(methods[0]),methods);
}
}
