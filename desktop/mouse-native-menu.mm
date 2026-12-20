#import <Cocoa/Cocoa.h>
#import <CoreGraphics/CoreGraphics.h>
#import <ImageIO/ImageIO.h>
#include <node_api.h>
#include <cstring>
#include <cstdlib>
#include <cmath>
#include <cctype>
#include <algorithm>
#include <unistd.h>
#include "mouse-native/pane-corner-gradient-napi.h"
void installMouseInputLanguage(napi_env env,napi_value exports);
static void clearPaneTrim();
static void observeMouseScroll();
static void clearMouseScroll();
static void cancelMouseScroll();
static void clearMouseSamplerEscape(const char* reason);
static void expireMouseSamplerEscape();
static void markMouseSamplerEscapePost(CGEventRef event);
static void markMouseSamplerSelectionPost(CGEventRef event);
static bool mouseSamplerEscapeRecordingActive();
#include <initializer_list>
static __weak NSWindow* mouseWindow=nil;
static NSMutableArray* observers;
static BOOL hasSaved=NO,menuHeld=NO;
// AppKit owns the asynchronous sampler after show returns. This weak identity
// is diagnostic; the pending boolean, not object lifetime, gates another request.
static __weak NSColorSampler* mouseActiveColorSampler=nil;
static BOOL mouseColorSamplerActive=NO;
static uint64_t mouseColorSamplerRequestSerial=0,mouseColorSamplerCompletedSerial=0;
static const char* mouseColorSamplerDisposition="none";
static double mouseColorSamplerCompletedAt=0;
// Notebook CI diagnosis only: a weak reference never owns the sampler. These
// flags describe our callback/queue statements, not AppKit's internal teardown.
static __weak NSColorSampler* mouseObservedColorSampler=nil;
struct MouseColorSamplerLifetime {
 uint64_t requestSerial=0;bool callbackEntered=false,releaseQueued=false,releaseTurnReached=false;
 uint64_t instanceSerial=0;NSInteger ownerWindowNumber=0;bool reusedInstance=false;
};
static MouseColorSamplerLifetime mouseColorSamplerLifetime;
// Associate allocation with the installed window only through show invocation.
// pickColor clears this matching temporary cache when show returns or throws;
// neither it nor the callback retains a sampler across asynchronous sampling.
static NSColorSampler* mouseCachedColorSampler=nil;
static __weak NSWindow* mouseColorSamplerCacheWindow=nil;
struct MouseColorSamplerCacheObservation {
 uint64_t createdInstances=0,instanceSerial=0,lastReleasedInstanceSerial=0;
 NSInteger ownerWindowNumber=0,lastReleasedOwnerWindowNumber=0;
 const char* lastReleaseReason="none";
};
static MouseColorSamplerCacheObservation mouseColorSamplerCacheObservation;
static void clearMouseColorSamplerCache(const char* reason){
 if(mouseCachedColorSampler){
  mouseColorSamplerCacheObservation.lastReleasedInstanceSerial=mouseColorSamplerCacheObservation.instanceSerial;
  mouseColorSamplerCacheObservation.lastReleasedOwnerWindowNumber=mouseColorSamplerCacheObservation.ownerWindowNumber;
  mouseColorSamplerCacheObservation.lastReleaseReason=reason;
 }
 mouseCachedColorSampler=nil;mouseColorSamplerCacheObservation.instanceSerial=0;mouseColorSamplerCacheObservation.ownerWindowNumber=0;
}
static void bindMouseColorSamplerWindow(NSWindow* window){
 if(mouseColorSamplerCacheWindow==window)return;
 clearMouseColorSamplerCache("window-replaced");mouseColorSamplerCacheWindow=window;
}
static void closeMouseColorSamplerWindow(NSWindow* window){
 if(mouseColorSamplerCacheWindow!=window)return;
 clearMouseColorSamplerCache("window-closed");mouseColorSamplerCacheWindow=nil;
}
static NSColorSampler* mouseColorSamplerForWindow(NSWindow* window,bool& reused){
 bindMouseColorSamplerWindow(window);reused=mouseCachedColorSampler!=nil;
 if(!reused){
  mouseCachedColorSampler=[NSColorSampler new];
  if(mouseCachedColorSampler){
   mouseColorSamplerCacheObservation.instanceSerial=++mouseColorSamplerCacheObservation.createdInstances;
   mouseColorSamplerCacheObservation.ownerWindowNumber=window.windowNumber;
  }
 }
 return mouseCachedColorSampler;
}
static NSApplicationPresentationOptions savedOptions,hoverOptions;
static NSHashTable<NSView*>* hiddenTitleViews;
static NSHashTable<NSWindow*>* hiddenTitleWindows;
static bool nativePresentationProbeAllowed();
static BOOL titleDiagnosticsEnabled=NO;
static uint64_t titleUpdateNotifications=0,titleDispatchRuns=0;
static id accountMouseMonitor;
static NSMutableArray<NSDictionary*>* accountMouseEvents;
static NSMutableArray<NSDictionary*>* accountMousePosts;
static NSMutableArray<NSDictionary*>* accountQuartzEvents;
static CFMachPortRef accountQuartzTap=nullptr;
static CFRunLoopSourceRef accountQuartzSource=nullptr;
static BOOL accountQuartzListenAllowed=NO;
static const char* accountQuartzStatus="not-installed";
static CGEventRef observeAccountQuartz(CGEventTapProxy,CGEventType type,CGEventRef event,void*){
 if(type==kCGEventTapDisabledByTimeout){accountQuartzStatus="disabled-timeout";return event;}
 if(type==kCGEventTapDisabledByUserInput){accountQuartzStatus="disabled-user-input";return event;}
 if(event&&mouseWindow&&accountQuartzEvents.count<128&&(type==kCGEventLeftMouseDown||type==kCGEventLeftMouseUp)){
  CGPoint point=CGEventGetLocation(event);
  [accountQuartzEvents addObject:@{@"type":@(type),@"timestamp":@(CGEventGetTimestamp(event)),@"at":@(NSDate.date.timeIntervalSince1970*1000),@"screenX":@(point.x),@"screenY":@(point.y),@"flags":@(CGEventGetFlags(event)),@"sourcePid":@(CGEventGetIntegerValueField(event,kCGEventSourceUnixProcessID)),@"targetPid":@(CGEventGetIntegerValueField(event,kCGEventTargetUnixProcessID))}];
 }
 return event;
}
static void clearAccountMouseMonitor(){
 if(accountMouseMonitor){[NSEvent removeMonitor:accountMouseMonitor];accountMouseMonitor=nil;}
 if(accountQuartzSource)CFRunLoopRemoveSource(CFRunLoopGetMain(),accountQuartzSource,kCFRunLoopCommonModes);
 if(accountQuartzTap)CFMachPortInvalidate(accountQuartzTap);
 if(accountQuartzSource){CFRelease(accountQuartzSource);accountQuartzSource=nullptr;}
 if(accountQuartzTap){CFRelease(accountQuartzTap);accountQuartzTap=nullptr;}
 accountMouseEvents=nil;accountMousePosts=nil;accountQuartzEvents=nil;accountQuartzListenAllowed=NO;accountQuartzStatus="not-installed";
}
static void observeAccountMouse(){
 clearAccountMouseMonitor();
 if(!nativePresentationProbeAllowed())return;
 accountMouseEvents=[NSMutableArray new];accountMousePosts=[NSMutableArray new];accountQuartzEvents=[NSMutableArray new];
 // Account CI only: observe the original AppKit button events and return
 // each identical object. This never reads keys/text or injects input.
 accountMouseMonitor=[NSEvent addLocalMonitorForEventsMatchingMask:(NSEventMaskLeftMouseDown|NSEventMaskLeftMouseUp) handler:^NSEvent*(NSEvent* event){
  if(mouseWindow&&accountMouseEvents.count<128){
   // A local monitor sees this application only. Keep other-owned-window and
   // nil-window events as numeric diagnostics instead of silently discarding
   // them; no application/window title, key or form content is read.
   CGEventRef quartz=event.CGEvent;NSWindow* window=event.window;
   NSPoint point=window?[window convertPointToScreen:event.locationInWindow]:NSEvent.mouseLocation;
   CGFloat top=NSScreen.screens.count?NSMaxY(NSScreen.screens.firstObject.frame):0;
   CGPoint global=quartz?CGEventGetLocation(quartz):CGPointMake(point.x,top-point.y);
   [accountMouseEvents addObject:@{@"type":@(event.type),@"timestamp":@(event.timestamp),@"at":@(NSDate.date.timeIntervalSince1970*1000),@"windowNumber":@(event.windowNumber),@"button":@(event.buttonNumber),@"clickCount":@(event.clickCount),@"screenX":@(global.x),@"screenY":@(global.y),@"matchesMouseWindow":@(window==mouseWindow),@"nilWindow":@(window==nil),@"quartzAvailable":@(quartz!=nullptr),@"quartzType":@(quartz?static_cast<int64_t>(CGEventGetType(quartz)):-1),@"flags":@(event.modifierFlags),@"sourcePid":@(quartz?CGEventGetIntegerValueField(quartz,kCGEventSourceUnixProcessID):-1),@"targetPid":@(quartz?CGEventGetIntegerValueField(quartz,kCGEventTargetUnixProcessID):-1)}];
  }
  return event;
 }];
 // Observe only this CI process, only when listening is already authorized.
 // Never request access, enable a disabled tap, modify events or post input.
 accountQuartzListenAllowed=CGPreflightListenEventAccess();
 if(!accountQuartzListenAllowed){accountQuartzStatus="listen-access-unavailable";return;}
 accountQuartzTap=CGEventTapCreateForPid(NSProcessInfo.processInfo.processIdentifier,kCGTailAppendEventTap,kCGEventTapOptionListenOnly,CGEventMaskBit(kCGEventLeftMouseDown)|CGEventMaskBit(kCGEventLeftMouseUp),observeAccountQuartz,nullptr);
 if(!accountQuartzTap){accountQuartzStatus="tap-unavailable";return;}
 accountQuartzSource=CFMachPortCreateRunLoopSource(kCFAllocatorDefault,accountQuartzTap,0);
 if(!accountQuartzSource){CFMachPortInvalidate(accountQuartzTap);CFRelease(accountQuartzTap);accountQuartzTap=nullptr;accountQuartzStatus="runloop-source-unavailable";return;}
 CFRunLoopAddSource(CFRunLoopGetMain(),accountQuartzSource,kCFRunLoopCommonModes);accountQuartzStatus="installed";
}
// Hide ONLY chrome obtained from this window's standard traffic-light buttons.
// Electron adds Titled during native fullscreen for AppKit stability; removing
// that style mask can crash. Keep the style, but remove its redundant title view
// and make its auxiliary fullscreen title window non-interactive. The actual
// Apple menu/status window is not owned by these buttons and is never touched.
static BOOL suppressing=NO,titlePending=NO,windowClosing=NO;
static void suppressTitleChromeUnsafe(){
 NSWindow* w=mouseWindow;if(!w)return;
 if(w.titleVisibility!=NSWindowTitleHidden)w.titleVisibility=NSWindowTitleHidden;if(!w.titlebarAppearsTransparent)w.titlebarAppearsTransparent=YES;
 for(NSNumber* kind in @[@(NSWindowCloseButton),@(NSWindowMiniaturizeButton),@(NSWindowZoomButton)]){
  NSButton* button=[w standardWindowButton:(NSWindowButton)kind.integerValue];if(!button.hidden)button.hidden=YES;
  NSView* view=button.superview;
  while(view&&view!=w.contentView&&view!=w.contentView.superview){
   if(view.bounds.size.height>140)break;
   if(!view.hidden)view.hidden=YES;if(view.alphaValue!=0)view.alphaValue=0;
   [hiddenTitleViews addObject:view];
   NSWindow* chrome=view.window;
   if(chrome&&chrome!=w){
    // Never change a different application window, dialog, capture editor or
    // the system menu. The window must host the original standard buttons.
    if(button.window==chrome){chrome.ignoresMouseEvents=YES;chrome.alphaValue=0;[hiddenTitleWindows addObject:chrome];}
   }
   view=view.superview;
  }
 }
}

static void suppressTitleChrome(){
 if(!NSThread.isMainThread||suppressing||windowClosing||!mouseWindow)return;
 suppressing=YES;
 @try{suppressTitleChromeUnsafe();}@catch(NSException* ex){NSLog(@"Mouse title update rejected: %@",ex.name);}@finally{suppressing=NO;}
}
static void queueTitleChrome(){
 if(titlePending||windowClosing)return;titlePending=YES;
 dispatch_async(dispatch_get_main_queue(),^{if(titleDiagnosticsEnabled)titleDispatchRuns++;titlePending=NO;suppressTitleChrome();});
}
static NSWindow* windowFrom(napi_env env,napi_value v){
 void* data=nullptr;size_t size=0;bool isBuffer=false;
 napi_is_buffer(env,v,&isBuffer);if(!isBuffer||napi_get_buffer_info(env,v,&data,&size)!=napi_ok||size!=sizeof(void*))return nil;
 void* p=nullptr;memcpy(&p,data,sizeof(void*));NSView* view=(__bridge NSView*)p;return view.window;
}
static bool fullscreen(){return mouseWindow&&(mouseWindow.styleMask&NSWindowStyleMaskFullScreen);}
static void windowCorners(){NSView* root=mouseWindow.contentView.superview?:mouseWindow.contentView;root.wantsLayer=YES;root.layer.cornerRadius=fullscreen()?0:12;root.layer.masksToBounds=YES;}
static void restoreHover(){
 if(!menuHeld)return;menuHeld=NO;
 @try{NSApp.presentationOptions=hoverOptions;}@catch(NSException* e){NSLog(@"Mouse menu restore rejected: %@",e.name);}
}
static void ensureSystemMenu(){
 if(!fullscreen())return;
 NSApplicationPresentationOptions p=NSApp.presentationOptions;
 const bool wasHidden=(p&NSApplicationPresentationHideMenuBar)!=0;
 p&=~(NSApplicationPresentationHideMenuBar|NSApplicationPresentationDisableAppleMenu);
 if(wasHidden){p|=NSApplicationPresentationAutoHideMenuBar;if(!(p&NSApplicationPresentationHideDock))p|=NSApplicationPresentationAutoHideDock;}
 mouseWindow.level=NSNormalWindowLevel;windowCorners();suppressTitleChrome();
 if(p!=NSApp.presentationOptions)@try{NSApp.presentationOptions=p;}@catch(NSException* e){NSLog(@"Mouse menu presentation rejected: %@",e.name);}
}
static void boolean(napi_env e,napi_value o,const char* k,bool x){napi_value v;napi_get_boolean(e,x,&v);napi_set_named_property(e,o,k,v);}
static void number(napi_env e,napi_value o,const char* k,double x){napi_value v;napi_create_double(e,x,&v);napi_set_named_property(e,o,k,v);}
static napi_value state(napi_env e,napi_callback_info info){
 suppressTitleChrome();napi_value o;napi_create_object(e,&o);NSWindow* w=mouseWindow;auto p=NSApp.currentSystemPresentationOptions;
 boolean(e,o,"colorSamplerActive",mouseColorSamplerActive);boolean(e,o,"attached",w!=nil);boolean(e,o,"fullscreen",fullscreen());boolean(e,o,"appActive",NSApp.active);boolean(e,o,"keyWindow",w.keyWindow);boolean(e,o,"held",menuHeld);boolean(e,o,"titled",(w.styleMask&NSWindowStyleMaskTitled)!=0);number(e,o,"styleMask",w.styleMask);
 boolean(e,o,"menuVisible",NSMenu.menuBarVisible);boolean(e,o,"menuHidden",(p&NSApplicationPresentationHideMenuBar)!=0);boolean(e,o,"appleMenuDisabled",(p&NSApplicationPresentationDisableAppleMenu)!=0);
 boolean(e,o,"systemDark",[[NSUserDefaults.standardUserDefaults stringForKey:@"AppleInterfaceStyle"] isEqualToString:@"Dark"]);
 number(e,o,"presentation",NSApp.presentationOptions);number(e,o,"systemPresentation",p);number(e,o,"activationPolicy",NSApp.activationPolicy);
 number(e,o,"suppressedTitleViews",hiddenTitleViews.count);number(e,o,"suppressedTitleWindows",hiddenTitleWindows.count);number(e,o,"mainMenuItems",NSApp.mainMenu.numberOfItems);number(e,o,"windowLevel",w?w.level:0);
 NSScreen* s=w.screen?:NSScreen.mainScreen;double height=MAX(NSStatusBar.systemStatusBar.thickness,s.safeAreaInsets.top);
 double topGap=0;if(w&&s){NSRect r=[w convertRectToScreen:[w.contentView convertRect:w.contentView.bounds toView:nil]];topGap=MAX(0,NSMaxY(s.frame)-NSMaxY(r));}
 number(e,o,"menuHeight",height);number(e,o,"contentTopGap",topGap);number(e,o,"inset",fullscreen()&&NSMenu.menuBarVisible?MAX(0,height-topGap):0);return o;
}
static napi_value install(napi_env e,napi_callback_info info){
 size_t n=1;napi_value args[1];napi_get_cb_info(e,info,&n,args,nullptr,nullptr);
 if(!NSThread.isMainThread||n!=1){napi_throw_error(e,nullptr,"Main UI thread and native handle required");return nullptr;}
 NSWindow* w=windowFrom(e,args[0]);if(!w){napi_throw_error(e,nullptr,"Invalid native window");return nullptr;}
 for(id token in observers)[NSNotificationCenter.defaultCenter removeObserver:token];observers=nil;
 bindMouseColorSamplerWindow(w);clearPaneTrim();windowClosing=NO;mouseWindow=w;titleDiagnosticsEnabled=nativePresentationProbeAllowed();titleUpdateNotifications=0;titleDispatchRuns=0;observers=[NSMutableArray new];hiddenTitleViews=[NSHashTable weakObjectsHashTable];hiddenTitleWindows=[NSHashTable weakObjectsHashTable];windowCorners();suppressTitleChrome();
 observeAccountMouse();observeMouseScroll();
 NSNotificationCenter* c=NSNotificationCenter.defaultCenter;
 [observers addObject:[c addObserverForName:NSApplicationDidUpdateNotification object:NSApp queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification* note){if(titleDiagnosticsEnabled)titleUpdateNotifications++;queueTitleChrome();}]];

 [observers addObject:[c addObserverForName:NSWindowDidResignKeyNotification object:w queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification* note){cancelMouseScroll();}]];
 [observers addObject:[c addObserverForName:NSWindowWillEnterFullScreenNotification object:w queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification* note){savedOptions=NSApp.presentationOptions;hasSaved=YES;}]];
 [observers addObject:[c addObserverForName:NSWindowDidEnterFullScreenNotification object:w queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification* note){dispatch_async(dispatch_get_main_queue(),^{ensureSystemMenu();});}]];
 [observers addObject:[c addObserverForName:NSWindowDidBecomeKeyNotification object:w queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification* note){ensureSystemMenu();}]];
 [observers addObject:[c addObserverForName:NSWindowWillExitFullScreenNotification object:w queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification* note){restoreHover();}]];
 [observers addObject:[c addObserverForName:NSWindowDidExitFullScreenNotification object:w queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification* note){menuHeld=NO;windowCorners();if(hasSaved){@try{NSApp.presentationOptions=savedOptions;}@catch(NSException* e){}hasSaved=NO;}}]];
 [observers addObject:[c addObserverForName:NSWindowWillCloseNotification object:w queue:NSOperationQueue.mainQueue usingBlock:^(NSNotification* note){if(note.object!=mouseWindow)return;windowClosing=YES;closeMouseColorSamplerWindow(note.object);clearMouseSamplerEscape("window-closed");clearMouseScroll();clearAccountMouseMonitor();clearPaneTrim();restoreHover();for(id token in observers)[NSNotificationCenter.defaultCenter removeObserver:token];observers=nil;mouseWindow=nil;}]];
 return state(e,info);
}
static napi_value reveal(napi_env e,napi_callback_info info){
 if(fullscreen()&&NSApp.active){
  ensureSystemMenu();
  if(!menuHeld){
   hoverOptions=NSApp.presentationOptions;
   auto p=NSApp.currentSystemPresentationOptions;
   p&=~(NSApplicationPresentationHideMenuBar|NSApplicationPresentationAutoHideMenuBar|NSApplicationPresentationAutoHideToolbar|NSApplicationPresentationDisableAppleMenu);
   @try{NSApp.presentationOptions=p;menuHeld=YES;}@catch(NSException* ex){NSLog(@"Mouse menu reveal rejected: %@",ex.name);}
  }
  [NSMenu setMenuBarVisible:YES];suppressTitleChrome();
 }
 return state(e,info);
}
static napi_value release(napi_env e,napi_callback_info info){restoreHover();return state(e,info);}
// CI-only native pointer movement. Never exposed through IPC/preload or normal UI.
static bool nativeInputProbeAllowed(){
 const char* ci=std::getenv("CI"),*profile=std::getenv("MOUSE_TEST_PROFILE");
 // The isolated media regression runs after task/stress in its own process;
 // viewer and footer controls continue to run in the retained write process.
 // Owner feedback has its own isolated installed verification process.
 return ci&&std::strcmp(ci,"true")==0&&profile&&profile[0]=='/'&&
  ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-smoke-write"]||
   ([NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] isEqualToString:@"6.0.65"]&&
    ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-665-owner-write"]||
     [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-665-owner-read"]||
     [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-665-fullscreen-smoke"]))||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-645-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-645-read"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-645-account-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-647-welcome-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-656-flash-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-658-flash-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-662-notebook-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-662-notebook-read"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-662-documents-smoke"]||
   ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-659-tv-smoke"]||[NSProcessInfo.processInfo.arguments containsObject:@"--mouse-660-ui-smoke"])||
   ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-659-tv-read"]||[NSProcessInfo.processInfo.arguments containsObject:@"--mouse-660-ui-read"])||
   ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-659-connections-smoke"]||[NSProcessInfo.processInfo.arguments containsObject:@"--mouse-660-connections-smoke"])||
   ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-659-connections-read"]||[NSProcessInfo.processInfo.arguments containsObject:@"--mouse-660-connections-read"])||
   ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-659-avatar-smoke"]||[NSProcessInfo.processInfo.arguments containsObject:@"--mouse-660-avatar-smoke"])||
   ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-659-avatar-read"]||[NSProcessInfo.processInfo.arguments containsObject:@"--mouse-660-avatar-read"])||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-631-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-633-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-634-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-635-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-636-retained-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-636-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-637-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-637-features-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-637-features-restore-read"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-638-feedback-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-638-feedback-restore-read"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-639-adblock-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-639-adblock-read"]||
    [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-641-workspace-smoke"]||
    [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-641-workspace-read"]||
    [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-642-controls-smoke"]||
    [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-642-controls-read"]||
    [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-643-polish-smoke"]||
    [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-643-polish-read"]||
    [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-644-sync-smoke"]||
    [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-644-sync-read"]);
}
static bool nativePresentationProbeAllowed(){
 const char* ci=std::getenv("CI"),*profile=std::getenv("MOUSE_TEST_PROFILE");
 return ci&&std::strcmp(ci,"true")==0&&profile&&profile[0]=='/'&&
  ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-645-account-smoke"]||
   ([NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] isEqualToString:@"6.0.65"]&&
    ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-665-owner-write"]||
     [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-665-owner-read"]||
     [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-665-fullscreen-smoke"]))||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-660-ui-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-660-ui-read"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-662-notebook-smoke"]||
   [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-662-notebook-read"]||
   ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-659-avatar-smoke"]||[NSProcessInfo.processInfo.arguments containsObject:@"--mouse-660-avatar-smoke"])||
   ([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-659-avatar-read"]||[NSProcessInfo.processInfo.arguments containsObject:@"--mouse-660-avatar-read"]));
}
static void presentationViews(napi_env e,NSView* view,napi_value list,uint32_t& count,int depth,int parent){
 if(!view||depth>6||count>=64)return;
 const uint32_t index=count++;napi_value item,name;napi_create_object(e,&item);
 napi_create_string_utf8(e,NSStringFromClass(view.class).UTF8String?:"",NAPI_AUTO_LENGTH,&name);napi_set_named_property(e,item,"className",name);
 number(e,item,"index",index);number(e,item,"parent",parent);number(e,item,"depth",depth);
 boolean(e,item,"hidden",view.hidden);boolean(e,item,"hiddenAncestor",view.hiddenOrHasHiddenAncestor);boolean(e,item,"opaque",view.opaque);boolean(e,item,"inMouseWindow",view.window==mouseWindow);
 number(e,item,"alpha",view.alphaValue);number(e,item,"x",NSMinX(view.frame));number(e,item,"y",NSMinY(view.frame));number(e,item,"width",NSWidth(view.frame));number(e,item,"height",NSHeight(view.frame));
 boolean(e,item,"wantsLayer",view.wantsLayer);boolean(e,item,"hasLayer",view.layer!=nil);boolean(e,item,"layerHidden",view.layer.hidden);number(e,item,"layerOpacity",view.layer?view.layer.opacity:0);
 CALayer* layer=view.layer;NSUInteger layerIndex=layer.superlayer?[layer.superlayer.sublayers indexOfObjectIdenticalTo:layer]:NSNotFound;
 number(e,item,"layerZPosition",layer?layer.zPosition:0);number(e,item,"layerSiblingIndex",layerIndex==NSNotFound?-1:(double)layerIndex);
 napi_set_element(e,list,index,item);for(NSView* child in view.subviews)presentationViews(e,child,list,count,depth+1,(int)index);
}
static void materialViews(napi_env e,NSView* view,napi_value list,uint32_t& count,unsigned& visited,unsigned depth,bool& truncated){
 if(!view)return;if(depth>16||visited>=1024){truncated=true;return;}visited++;
 if([view isKindOfClass:NSVisualEffectView.class]){
  NSVisualEffectView* effect=(NSVisualEffectView*)view;napi_value item;napi_create_object(e,&item);
  boolean(e,item,"underWindow",effect.material==NSVisualEffectMaterialUnderWindowBackground);
  boolean(e,item,"behindWindow",effect.blendingMode==NSVisualEffectBlendingModeBehindWindow);
  boolean(e,item,"followsWindow",effect.state==NSVisualEffectStateFollowsWindowActiveState);
  boolean(e,item,"inMouseWindow",effect.window==mouseWindow);boolean(e,item,"hidden",effect.hiddenOrHasHiddenAncestor);
  number(e,item,"material",effect.material);number(e,item,"alpha",effect.alphaValue);
  number(e,item,"width",NSWidth(effect.bounds));number(e,item,"height",NSHeight(effect.bounds));
  napi_set_element(e,list,count++,item);
 }
 for(NSView* child in view.subviews)materialViews(e,child,list,count,visited,depth+1,truncated);
}
// Inspect only this application's attached window. No pixels, titles from
// other windows, permission request or UI mutation is involved.
static napi_value testMaterial(napi_env e,napi_callback_info info){
 if(!nativeInputProbeAllowed()||!NSThread.isMainThread||
    !(([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-659-tv-smoke"]||[NSProcessInfo.processInfo.arguments containsObject:@"--mouse-660-ui-smoke"])||([NSProcessInfo.processInfo.arguments containsObject:@"--mouse-659-tv-read"]||[NSProcessInfo.processInfo.arguments containsObject:@"--mouse-660-ui-read"]))){napi_throw_error(e,nullptr,"Material probe is installed Mac59 CI-only on the main thread");return nullptr;}
 napi_value result,views;napi_create_object(e,&result);napi_create_array(e,&views);uint32_t count=0;unsigned visited=0;bool truncated=false;
 boolean(e,result,"attached",mouseWindow!=nil);boolean(e,result,"reducedTransparency",NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceTransparency);boolean(e,result,"captureAlreadyAllowed",CGPreflightScreenCaptureAccess());
 number(e,result,"pid",NSProcessInfo.processInfo.processIdentifier);number(e,result,"windowNumber",mouseWindow.windowNumber);
 materialViews(e,mouseWindow.contentView,views,count,visited,0,truncated);napi_set_named_property(e,result,"views",views);boolean(e,result,"truncated",truncated);
 return result;
}
// Inspect only the two window IDs already observed by the own-window pointer
// probe. No other windows, titles or content are enumerated or captured here.
static napi_value presentationWindowMetadata(napi_env e,NSInteger windowNumber){
 napi_value result;napi_create_object(e,&result);number(e,result,"requestedWindowNumber",windowNumber);boolean(e,result,"querySucceeded",false);boolean(e,result,"found",false);
 if(windowNumber<=0||static_cast<unsigned long long>(windowNumber)>UINT32_MAX)return result;
 @try{
  NSArray* rows=CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionIncludingWindow,static_cast<CGWindowID>(windowNumber)));
  boolean(e,result,"querySucceeded",rows!=nil);number(e,result,"resultCount",rows.count);
  if(rows.count!=1)return result;
  NSDictionary* row=rows.firstObject;
  if(![row isKindOfClass:NSDictionary.class]||[row[(__bridge NSString*)kCGWindowNumber] integerValue]!=windowNumber)return result;
  boolean(e,result,"found",true);number(e,result,"windowNumber",windowNumber);
  for(NSString* key in @[@"ownerPID",@"layer",@"alpha"]){
   NSString* source=[@{@"ownerPID":(__bridge NSString*)kCGWindowOwnerPID,@"layer":(__bridge NSString*)kCGWindowLayer,@"alpha":(__bridge NSString*)kCGWindowAlpha} objectForKey:key];
   NSNumber* value=row[source];if([value isKindOfClass:NSNumber.class])number(e,result,key.UTF8String,value.doubleValue);
  }
  NSNumber* pid=row[(__bridge NSString*)kCGWindowOwnerPID];if([pid isKindOfClass:NSNumber.class])boolean(e,result,"ownedByCurrentProcess",pid.intValue==NSProcessInfo.processInfo.processIdentifier);
  NSNumber* onScreen=row[(__bridge NSString*)kCGWindowIsOnscreen];if([onScreen isKindOfClass:NSNumber.class])boolean(e,result,"onScreen",onScreen.boolValue);
  NSString* owner=row[(__bridge NSString*)kCGWindowOwnerName];
  if([owner isKindOfClass:NSString.class]){napi_value value;napi_create_string_utf8(e,[owner substringToIndex:MIN(owner.length,(NSUInteger)128)].UTF8String?:"",NAPI_AUTO_LENGTH,&value);napi_set_named_property(e,result,"ownerName",value);}
  NSDictionary* bounds=row[(__bridge NSString*)kCGWindowBounds];CGRect frame;
  if([bounds isKindOfClass:NSDictionary.class]&&CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)bounds,&frame)){
   napi_value value;napi_create_object(e,&value);number(e,value,"x",frame.origin.x);number(e,value,"y",frame.origin.y);number(e,value,"width",frame.size.width);number(e,value,"height",frame.size.height);napi_set_named_property(e,result,"bounds",value);
  }
 }@catch(NSException* error){boolean(e,result,"queryFailed",true);}
 return result;
}
static bool colorSamplerPresentationProbeAllowed(){
 const char* ci=std::getenv("CI"),*profile=std::getenv("MOUSE_TEST_PROFILE");
 return ci&&std::strcmp(ci,"true")==0&&profile&&profile[0]=='/'&&
  [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-662-notebook-smoke"];
}
static bool colorSamplerLifetimeProbeAllowed(){
 return colorSamplerPresentationProbeAllowed()&&
  [NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] isEqualToString:@"6.0.65"];
}
static NSString* colorSamplerProcessExecutable(pid_t pid){
 if(pid<=0)return nil;
 NSRunningApplication* application=[NSRunningApplication runningApplicationWithProcessIdentifier:pid];
 if(!application||application.processIdentifier!=pid||application.terminated||!application.executableURL.isFileURL)return nil;
 return application.executableURL.path.stringByResolvingSymlinksInPath;
}
// Installed notebook CI only. Observe one requested point inside our own
// content without moving the pointer. Only windows whose public executable
// identity matches the installed AppKit helper are retained from the on-screen
// list. Visibility is not an acknowledgement of input delivery.
static napi_value testColorSamplerPresentation(napi_env e,napi_callback_info info){
 if(!colorSamplerPresentationProbeAllowed()||!NSThread.isMainThread||!mouseWindow||!mouseWindow.contentView){napi_throw_error(e,nullptr,"Color sampler presentation probe is owned notebook CI-only on the main thread");return nullptr;}
 expireMouseSamplerEscape();
 size_t n=3;napi_value args[3];double x=0,y=0;
 if(napi_get_cb_info(e,info,&n,args,nullptr,nullptr)!=napi_ok||n!=2||napi_get_value_double(e,args[0],&x)!=napi_ok||napi_get_value_double(e,args[1],&y)!=napi_ok||!std::isfinite(x)||!std::isfinite(y)){napi_throw_error(e,nullptr,"Invalid color sampler presentation point");return nullptr;}
 NSWindow* w=mouseWindow;
 const CGFloat primaryTop=NSScreen.screens.count?NSMaxY(NSScreen.screens.firstObject.frame):0;
 const NSRect contentScreen=[w convertRectToScreen:[w.contentView convertRect:w.contentView.bounds toView:nil]];
 const CGRect ownBounds=CGRectMake(NSMinX(contentScreen),primaryTop-NSMaxY(contentScreen),NSWidth(contentScreen),NSHeight(contentScreen));
 if(!CGRectContainsPoint(ownBounds,CGPointMake(x,y))){napi_throw_error(e,nullptr,"Color sampler presentation point is outside the owned content");return nullptr;}
 napi_value result,point,bounds,pointer;napi_create_object(e,&result);napi_create_object(e,&point);napi_create_object(e,&bounds);napi_create_object(e,&pointer);
 number(e,result,"pid",NSProcessInfo.processInfo.processIdentifier);number(e,result,"windowNumber",w.windowNumber);number(e,result,"at",NSDate.date.timeIntervalSince1970*1000);
 boolean(e,result,"active",mouseColorSamplerActive);boolean(e,result,"captureAlreadyAllowed",CGPreflightScreenCaptureAccess());
 napi_value completion;napi_create_object(e,&completion);number(e,completion,"requestSerial",mouseColorSamplerRequestSerial);number(e,completion,"completedSerial",mouseColorSamplerCompletedSerial);
 napi_value disposition;napi_create_string_utf8(e,mouseColorSamplerDisposition,NAPI_AUTO_LENGTH,&disposition);napi_set_named_property(e,completion,"disposition",disposition);
 number(e,completion,"at",mouseColorSamplerCompletedAt);napi_set_named_property(e,result,"completion",completion);
 if(colorSamplerLifetimeProbeAllowed()){
  napi_value lifetime;napi_create_object(e,&lifetime);
  // The ARC weak load is scoped to this expression; no strong reference is
  // retained by the receipt or across observations. Alive is not an idle gate.
  const BOOL weakAlive=mouseObservedColorSampler!=nil;
  boolean(e,lifetime,"diagnosticOnly",true);number(e,lifetime,"requestSerial",mouseColorSamplerLifetime.requestSerial);
  boolean(e,lifetime,"callbackEntered",mouseColorSamplerLifetime.callbackEntered);
  boolean(e,lifetime,"releaseQueued",mouseColorSamplerLifetime.releaseQueued);
  boolean(e,lifetime,"releaseTurnReached",mouseColorSamplerLifetime.releaseTurnReached);
  boolean(e,lifetime,"activeReferencePresent",mouseActiveColorSampler!=nil);boolean(e,lifetime,"weakAlive",weakAlive);
  number(e,lifetime,"instanceSerial",mouseColorSamplerLifetime.instanceSerial);number(e,lifetime,"ownerWindowNumber",mouseColorSamplerLifetime.ownerWindowNumber);
  boolean(e,lifetime,"reusedInstance",mouseColorSamplerLifetime.reusedInstance);
  napi_value cache;napi_create_object(e,&cache);
  boolean(e,cache,"referencePresent",mouseCachedColorSampler!=nil);boolean(e,cache,"ownerAlive",mouseColorSamplerCacheWindow!=nil);
  boolean(e,cache,"ownerIsInstalledWindow",mouseColorSamplerCacheWindow!=nil&&mouseColorSamplerCacheWindow==w);
  boolean(e,cache,"requestInstanceRetained",mouseCachedColorSampler!=nil&&mouseColorSamplerLifetime.instanceSerial==mouseColorSamplerCacheObservation.instanceSerial);
  number(e,cache,"instanceSerial",mouseColorSamplerCacheObservation.instanceSerial);number(e,cache,"ownerWindowNumber",mouseColorSamplerCacheObservation.ownerWindowNumber);
  number(e,cache,"createdInstances",mouseColorSamplerCacheObservation.createdInstances);
  number(e,cache,"lastReleasedInstanceSerial",mouseColorSamplerCacheObservation.lastReleasedInstanceSerial);number(e,cache,"lastReleasedOwnerWindowNumber",mouseColorSamplerCacheObservation.lastReleasedOwnerWindowNumber);
  napi_value releaseReason;napi_create_string_utf8(e,mouseColorSamplerCacheObservation.lastReleaseReason,NAPI_AUTO_LENGTH,&releaseReason);napi_set_named_property(e,cache,"lastReleaseReason",releaseReason);
  napi_set_named_property(e,lifetime,"cache",cache);
  napi_set_named_property(e,result,"lifetime",lifetime);
 }
 number(e,point,"x",x);number(e,point,"y",y);napi_set_named_property(e,result,"point",point);
 number(e,bounds,"x",ownBounds.origin.x);number(e,bounds,"y",ownBounds.origin.y);number(e,bounds,"width",ownBounds.size.width);number(e,bounds,"height",ownBounds.size.height);napi_set_named_property(e,result,"ownBounds",bounds);
 const NSPoint current=NSEvent.mouseLocation;number(e,pointer,"x",current.x);number(e,pointer,"y",primaryTop-current.y);napi_set_named_property(e,result,"pointer",pointer);
 const NSInteger targetWindowNumber=[NSWindow windowNumberAtPoint:NSMakePoint(x,primaryTop-y) belowWindowWithWindowNumber:0];
 napi_value target=presentationWindowMetadata(e,targetWindowNumber);
 // Bind the process returned for this exact WindowServer window to its real
 // executable. A process name, a requested-active flag or an unrelated Apple
 // helper cannot substitute for this path readback.
 int32_t ownerPID=0;napi_value owner;napi_get_named_property(e,target,"ownerPID",&owner);napi_get_value_int32(e,owner,&ownerPID);
 // Retain the baseline's own target only. A different hit target may be an
 // unrelated application, whose identity is not part of this fixture.
 if(ownerPID!=NSProcessInfo.processInfo.processIdentifier){napi_create_object(e,&target);number(e,target,"requestedWindowNumber",targetWindowNumber);boolean(e,target,"found",false);boolean(e,target,"unrelatedOwner",true);}
 NSString* actual=ownerPID==NSProcessInfo.processInfo.processIdentifier?colorSamplerProcessExecutable(ownerPID):nil;
 napi_value actualPath;napi_create_string_utf8(e,actual.UTF8String?:"",NAPI_AUTO_LENGTH,&actualPath);napi_set_named_property(e,target,"ownerExecutablePath",actualPath);
 boolean(e,target,"ownerExecutableQuerySucceeded",actual.length>0);
 napi_set_named_property(e,result,"target",target);
 // Read the installed AppKit resource through NSBundle; never construct an
 // expected executable from a process name or assume a framework version.
 // A changed/missing resource produces false/empty diagnostics and fails the
 // caller's gate. This does not connect to, start, stop or message any service.
 NSBundle* appKit=[NSBundle bundleForClass:NSColorSampler.class];
 NSString* appKitPath=appKit.bundleURL.path.stringByResolvingSymlinksInPath;
 NSString* appKitExecutable=appKit.executableURL.path.stringByResolvingSymlinksInPath;
 NSString* resource=appKitExecutable.length?[[appKitExecutable stringByDeletingLastPathComponent] stringByAppendingPathComponent:@"XPCServices/ColorSampler.xpc"]:nil;
 NSBundle* helper=resource?[NSBundle bundleWithPath:resource]:nil;
 NSString* helperPath=helper.bundleURL.path.stringByResolvingSymlinksInPath;
 NSString* expected=helper.executableURL.path.stringByResolvingSymlinksInPath;
 const BOOL insideAppKit=appKitPath.length&&helperPath.length&&[helperPath hasPrefix:[appKitPath stringByAppendingString:@"/"]];
 const BOOL insideHelper=helperPath.length&&expected.length&&[expected hasPrefix:[helperPath stringByAppendingString:@"/"]];
 const BOOL exists=insideAppKit&&insideHelper&&[NSFileManager.defaultManager isExecutableFileAtPath:expected];
 NSDictionary* strings=@{@"appKitBundlePath":appKitPath?:@"",@"appKitBundleIdentifier":appKit.bundleIdentifier?:@"",@"appKitExecutablePath":appKitExecutable?:@"",@"expectedBundlePath":helperPath?:@"",@"expectedBundleIdentifier":helper.bundleIdentifier?:@"",@"expectedExecutablePath":expected?:@""};
 for(NSString* key in strings){napi_value value;napi_create_string_utf8(e,[strings[key] UTF8String]?:"",NAPI_AUTO_LENGTH,&value);napi_set_named_property(e,result,key.UTF8String,value);}
 boolean(e,result,"expectedExecutableExists",exists);boolean(e,result,"expectedResourceWithinAppKit",insideAppKit&&insideHelper);
 napi_value helpers;napi_create_array(e,&helpers);uint32_t count=0;boolean(e,result,"helpersQuerySucceeded",false);boolean(e,result,"helpersTruncated",false);
 if(exists){
  @try{
   // windowNumberAtPoint deliberately skips transparent/ignoresMouseEvents
   // windows. A sampler can use such a window, so its presentation must be
   // observed independently of hit testing. Never persist other owners,
   // window titles or pixel content from this metadata-only list.
   NSArray* rows=CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly|kCGWindowListExcludeDesktopElements,kCGNullWindowID));
   boolean(e,result,"helpersQuerySucceeded",rows!=nil);boolean(e,result,"helpersTruncated",rows.count>512);
   if(rows.count<=512)for(NSDictionary* row in rows){
    if(![row isKindOfClass:NSDictionary.class])continue;
    NSNumber* pid=row[(__bridge NSString*)kCGWindowOwnerPID];
    if(![pid isKindOfClass:NSNumber.class]||pid.intValue<=0||pid.intValue==NSProcessInfo.processInfo.processIdentifier)continue;
    NSString* executablePath=colorSamplerProcessExecutable(pid.intValue);
    if(!executablePath.length||![executablePath isEqualToString:expected])continue;
    NSNumber* window=row[(__bridge NSString*)kCGWindowNumber],*alpha=row[(__bridge NSString*)kCGWindowAlpha],*layer=row[(__bridge NSString*)kCGWindowLayer],*onScreen=row[(__bridge NSString*)kCGWindowIsOnscreen];
    NSDictionary* frameRow=row[(__bridge NSString*)kCGWindowBounds];CGRect frame;
    if(![window isKindOfClass:NSNumber.class]||window.longLongValue<=0||window.unsignedLongLongValue>UINT32_MAX||![alpha isKindOfClass:NSNumber.class]||![layer isKindOfClass:NSNumber.class]||![onScreen isKindOfClass:NSNumber.class]||!onScreen.boolValue||alpha.doubleValue<=0||![frameRow isKindOfClass:NSDictionary.class]||!CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)frameRow,&frame))continue;
    if(!std::isfinite(frame.origin.x)||!std::isfinite(frame.origin.y)||!std::isfinite(frame.size.width)||!std::isfinite(frame.size.height)||frame.size.width<=0||frame.size.height<=0)continue;
    if(count>=16){boolean(e,result,"helpersTruncated",true);break;}
    napi_value item,frameValue,pathValue;napi_create_object(e,&item);napi_create_object(e,&frameValue);
    number(e,item,"windowNumber",window.doubleValue);number(e,item,"ownerPID",pid.doubleValue);number(e,item,"alpha",alpha.doubleValue);number(e,item,"layer",layer.doubleValue);
    boolean(e,item,"onScreen",true);boolean(e,item,"ownerExecutableQuerySucceeded",true);
    napi_create_string_utf8(e,executablePath.UTF8String,NAPI_AUTO_LENGTH,&pathValue);napi_set_named_property(e,item,"ownerExecutablePath",pathValue);
    number(e,frameValue,"x",frame.origin.x);number(e,frameValue,"y",frame.origin.y);number(e,frameValue,"width",frame.size.width);number(e,frameValue,"height",frame.size.height);napi_set_named_property(e,item,"bounds",frameValue);
    napi_set_element(e,helpers,count++,item);
   }
  }@catch(NSException* error){boolean(e,result,"helpersQuerySucceeded",false);}
 }
 napi_set_named_property(e,result,"helpers",helpers);
 return result;
}
// CI account-fixture observation only. Unlike state(), this never alters title
// chrome, view geometry, focus, layers, scheduling or window presentation.
static napi_value testWindowPresentation(napi_env e,napi_callback_info info){
 if(!nativePresentationProbeAllowed()||!NSThread.isMainThread){napi_throw_error(e,nullptr,"Window presentation probe is account CI-only on the main thread");return nullptr;}
 napi_value result,views;napi_create_object(e,&result);napi_create_array(e,&views);NSWindow* w=mouseWindow;uint32_t count=0;
 boolean(e,result,"attached",w!=nil);boolean(e,result,"appActive",NSApp.active);boolean(e,result,"visible",w.visible);boolean(e,result,"keyWindow",w.keyWindow);boolean(e,result,"mainWindow",w.mainWindow);boolean(e,result,"miniaturized",w.miniaturized);boolean(e,result,"onActiveSpace",w.onActiveSpace);
 number(e,result,"occlusionState",w.occlusionState);boolean(e,result,"occlusionVisible",(w.occlusionState&NSWindowOcclusionStateVisible)!=0);number(e,result,"alpha",w.alphaValue);number(e,result,"windowLevel",w.level);
 number(e,result,"pid",NSProcessInfo.processInfo.processIdentifier);boolean(e,result,"opaque",w.opaque);boolean(e,result,"ignoresMouseEvents",w.ignoresMouseEvents);boolean(e,result,"captureAlreadyAllowed",CGPreflightScreenCaptureAccess());number(e,result,"parentWindowNumber",w.parentWindow?w.parentWindow.windowNumber:0);
 number(e,result,"titleUpdateNotifications",titleUpdateNotifications);number(e,result,"titleDispatchRuns",titleDispatchRuns);
 napi_value mouseEvents;napi_create_array(e,&mouseEvents);uint32_t eventIndex=0;
 for(NSDictionary* row in accountMouseEvents){
  napi_value item;napi_create_object(e,&item);
  for(NSString* key in @[@"type",@"timestamp",@"at",@"windowNumber",@"button",@"clickCount",@"screenX",@"screenY",@"quartzType",@"flags",@"sourcePid",@"targetPid"])number(e,item,key.UTF8String,[row[key] doubleValue]);
  for(NSString* key in @[@"matchesMouseWindow",@"nilWindow",@"quartzAvailable"])boolean(e,item,key.UTF8String,[row[key] boolValue]);
  napi_set_element(e,mouseEvents,eventIndex++,item);
 }
 napi_set_named_property(e,result,"appKitMouseEvents",mouseEvents);
 napi_value posts;napi_create_array(e,&posts);uint32_t postIndex=0;
 for(NSDictionary* row in accountMousePosts){
  napi_value item;napi_create_object(e,&item);
  for(NSString* key in @[@"requestedType",@"type",@"timestamp",@"at",@"warpResult",@"screenX",@"screenY",@"flags",@"sourcePid",@"targetPid",@"sourceStateId",@"clickCount"])number(e,item,key.UTF8String,[row[key] doubleValue]);
  for(NSString* key in @[@"created",@"postAttempted",@"postReturned"])boolean(e,item,key.UTF8String,[row[key] boolValue]);
  napi_set_element(e,posts,postIndex++,item);
 }
 napi_set_named_property(e,result,"quartzPostAttempts",posts);
 napi_value tap,tapStatus,tapEvents;napi_create_object(e,&tap);napi_create_array(e,&tapEvents);napi_create_string_utf8(e,accountQuartzStatus,NAPI_AUTO_LENGTH,&tapStatus);napi_set_named_property(e,tap,"status",tapStatus);
 boolean(e,tap,"listenAccessAlreadyAllowed",accountQuartzListenAllowed);boolean(e,tap,"installed",accountQuartzTap!=nullptr&&accountQuartzSource!=nullptr);boolean(e,tap,"enabled",accountQuartzTap&&CGEventTapIsEnabled(accountQuartzTap));number(e,tap,"pid",NSProcessInfo.processInfo.processIdentifier);
 uint32_t tapIndex=0;for(NSDictionary* row in accountQuartzEvents){
  napi_value item;napi_create_object(e,&item);for(NSString* key in @[@"type",@"timestamp",@"at",@"screenX",@"screenY",@"flags",@"sourcePid",@"targetPid"])number(e,item,key.UTF8String,[row[key] doubleValue]);napi_set_element(e,tapEvents,tapIndex++,item);
 }
 napi_set_named_property(e,tap,"events",tapEvents);napi_set_named_property(e,result,"quartzOwnProcessTap",tap);
 // These counters are global to the source-state table, not per process.
 // They locate an event-stream boundary; they never prove this click passed.
 napi_value counters;napi_create_array(e,&counters);uint32_t counterIndex=0;
 for(CGEventSourceStateID sourceState : {kCGEventSourceStateCombinedSessionState,kCGEventSourceStateHIDSystemState}){
  napi_value item;napi_create_object(e,&item);number(e,item,"sourceStateId",sourceState);
  number(e,item,"leftDown",CGEventSourceCounterForEventType(sourceState,kCGEventLeftMouseDown));number(e,item,"leftUp",CGEventSourceCounterForEventType(sourceState,kCGEventLeftMouseUp));number(e,item,"mouseMoved",CGEventSourceCounterForEventType(sourceState,kCGEventMouseMoved));
  boolean(e,item,"leftButtonDown",CGEventSourceButtonState(sourceState,kCGMouseButtonLeft));number(e,item,"flags",CGEventSourceFlagsState(sourceState));napi_set_element(e,counters,counterIndex++,item);
 }
 napi_set_named_property(e,result,"quartzGlobalStateCounters",counters);
 napi_value mode;napi_create_string_utf8(e,NSRunLoop.currentRunLoop.currentMode.UTF8String?:"",NAPI_AUTO_LENGTH,&mode);napi_set_named_property(e,result,"runLoopMode",mode);
 number(e,result,"currentEventType",NSApp.currentEvent?static_cast<NSInteger>(NSApp.currentEvent.type):-1);number(e,result,"keyWindowNumber",NSApp.keyWindow?NSApp.keyWindow.windowNumber:0);number(e,result,"mainWindowNumber",NSApp.mainWindow?NSApp.mainWindow.windowNumber:0);number(e,result,"modalWindowNumber",NSApp.modalWindow?NSApp.modalWindow.windowNumber:0);number(e,result,"attachedSheetWindowNumber",w.attachedSheet?w.attachedSheet.windowNumber:0);
 presentationViews(e,w.contentView.superview?:w.contentView,views,count,0,-1);napi_set_named_property(e,result,"views",views);number(e,result,"viewCount",count);
 // Read the OS pointer and its current native hit target. This observation
 // does not post input or ask any view/window to take focus. No page content,
 // field value, key text or other application's title is recorded.
 napi_value pointer,ancestors;napi_create_object(e,&pointer);napi_create_array(e,&ancestors);
 const NSPoint screenPoint=NSEvent.mouseLocation;
 const CGFloat primaryTop=NSScreen.screens.count?NSMaxY(NSScreen.screens.firstObject.frame):0;
 number(e,pointer,"screenX",screenPoint.x);number(e,pointer,"screenY",primaryTop-screenPoint.y);
 number(e,pointer,"windowNumber",w?w.windowNumber:0);
 const NSInteger targetWindowNumber=[NSWindow windowNumberAtPoint:screenPoint belowWindowWithWindowNumber:0];
 number(e,pointer,"frontWindowNumber",targetWindowNumber);
 napi_set_named_property(e,pointer,"windowServerOwn",presentationWindowMetadata(e,w?w.windowNumber:0));
 napi_set_named_property(e,pointer,"windowServerTarget",presentationWindowMetadata(e,targetWindowNumber));
 number(e,pointer,"pressedMouseButtons",NSEvent.pressedMouseButtons);
 @try{
  NSView* root=w.contentView;
  if(root){
   NSPoint windowPoint=[w convertPointFromScreen:screenPoint];
   NSPoint local=[root convertPoint:windowPoint fromView:nil];
   number(e,pointer,"contentX",local.x);number(e,pointer,"contentY",root.isFlipped?local.y:NSHeight(root.bounds)-local.y);
   boolean(e,pointer,"insideContent",NSPointInRect(local,root.bounds));
   NSView* hit=[root hitTest:[root convertPoint:local toView:root.superview]];
   boolean(e,pointer,"hasHit",hit!=nil);
   uint32_t depth=0;
   for(NSView* view=hit;view&&depth<8;view=view.superview){
    napi_value item,name;napi_create_object(e,&item);napi_create_string_utf8(e,NSStringFromClass(view.class).UTF8String?:"",NAPI_AUTO_LENGTH,&name);napi_set_named_property(e,item,"className",name);
    boolean(e,item,"inMouseWindow",view.window==w);boolean(e,item,"hidden",view.hiddenOrHasHiddenAncestor);
    number(e,item,"x",NSMinX(view.frame));number(e,item,"y",NSMinY(view.frame));number(e,item,"width",NSWidth(view.frame));number(e,item,"height",NSHeight(view.frame));
    napi_set_element(e,ancestors,depth++,item);if(view==root)break;
   }
  }
 }@catch(NSException* error){boolean(e,pointer,"hitTestFailed",true);}
 napi_set_named_property(e,pointer,"ancestors",ancestors);napi_set_named_property(e,result,"pointer",pointer);return result;
}
// Read the real native alert controls for installed CI acceptance. This does
// not choose or press a button; the existing native pointer path does that.
static void collectDialogButtons(napi_env e,NSView* view,napi_value result,uint32_t& count,unsigned depth,double primaryTop){
 if(!view||view.hidden||view.alphaValue<=0||depth>24||count>=128)return;
 if([view isKindOfClass:NSButton.class]){
  NSButton* button=(NSButton*)view;NSString* title=button.title;
  if(title.length&&button.window.visible){
   NSRect rect=[button.window convertRectToScreen:[button convertRect:button.bounds toView:nil]];
   if(rect.size.width>0&&rect.size.height>0){
    napi_value item,label,bounds,source,windowTitle;napi_create_object(e,&item);napi_create_object(e,&bounds);napi_create_string_utf8(e,title.UTF8String,NAPI_AUTO_LENGTH,&label);napi_set_named_property(e,item,"title",label);
    number(e,bounds,"x",NSMinX(rect));number(e,bounds,"y",primaryTop-NSMaxY(rect));number(e,bounds,"width",rect.size.width);number(e,bounds,"height",rect.size.height);napi_set_named_property(e,item,"bounds",bounds);boolean(e,item,"enabled",button.enabled);number(e,item,"pid",NSProcessInfo.processInfo.processIdentifier);
    number(e,item,"windowNumber",button.window.windowNumber);boolean(e,item,"defaultButton",button.window.defaultButtonCell==button.cell);number(e,item,"keyEquivalent",button.keyEquivalent.length?[button.keyEquivalent characterAtIndex:0]:0);
    napi_create_string_utf8(e,"Cocoa",NAPI_AUTO_LENGTH,&source);napi_set_named_property(e,item,"source",source);napi_create_string_utf8(e,button.window.title.UTF8String?:"",NAPI_AUTO_LENGTH,&windowTitle);napi_set_named_property(e,item,"windowTitle",windowTitle);
    napi_set_element(e,result,count++,item);
   }
  }
 }
 for(NSView* child in view.subviews)collectDialogButtons(e,child,result,count,depth+1,primaryTop);
}
// Passive CI readback for an owned file action's external Finder handoff.
// Classify only this process and Finder; never expose another app's identity.
static napi_value testWorkspaceFrontmost(napi_env e,napi_callback_info info){
 if(!nativeInputProbeAllowed()||!NSThread.isMainThread){napi_throw_error(e,nullptr,"Workspace frontmost probe is CI smoke-only on the main thread");return nullptr;}
 NSRunningApplication* front=NSWorkspace.sharedWorkspace.frontmostApplication;
 napi_value result;napi_create_object(e,&result);number(e,result,"at",NSDate.date.timeIntervalSince1970*1000);
 boolean(e,result,"appActive",NSApp.active);boolean(e,result,"selfFrontmost",front&&front.processIdentifier==getpid());
 boolean(e,result,"finderFrontmost",front&&[front.bundleIdentifier isEqualToString:@"com.apple.finder"]);return result;
}
static napi_value testDialogButtons(napi_env e,napi_callback_info info){
 if(!nativeInputProbeAllowed()||!NSThread.isMainThread){napi_throw_error(e,nullptr,"Dialog probe is CI smoke-only on the main thread");return nullptr;}
 napi_value result;napi_create_array(e,&result);uint32_t count=0;
 NSScreen* primary=NSScreen.screens.firstObject;double primaryTop=primary?NSMaxY(primary.frame):0;
 for(NSWindow* window in NSApp.windows){
  if(!window.visible||window==mouseWindow)continue;
  // NSAlert may be an attached sheet or a standalone modal window. All
  // candidates here belong to this process, never another application.
  collectDialogButtons(e,window.contentView,result,count,0,primaryTop);
 }
 return result;
}
static napi_value testPointer(napi_env e,napi_callback_info info){
 if(!nativeInputProbeAllowed()){napi_throw_error(e,nullptr,"Pointer probe is CI smoke-only");return nullptr;}
 size_t n=2;napi_value args[2];napi_get_cb_info(e,info,&n,args,nullptr,nullptr);double x=0,y=0;
 if(n!=2||napi_get_value_double(e,args[0],&x)!=napi_ok||napi_get_value_double(e,args[1],&y)!=napi_ok||!std::isfinite(x)||!std::isfinite(y)){napi_throw_error(e,nullptr,"Invalid pointer probe");return nullptr;}
 CGPoint point=CGPointMake(x,y);CGError result=CGWarpMouseCursorPosition(point);
 CGEventRef event=CGEventCreateMouseEvent(nullptr,kCGEventMouseMoved,point,kCGMouseButtonLeft);if(event){CGEventPost(kCGHIDEventTap,event);CFRelease(event);}
 napi_value o;napi_create_object(e,&o);number(e,o,"warpResult",result);boolean(e,o,"postAccess",CGPreflightPostEventAccess());return o;
}
static napi_value testClick(napi_env e,napi_callback_info info){
 if(!nativeInputProbeAllowed()){napi_throw_error(e,nullptr,"Click probe is CI smoke-only");return nullptr;}
 size_t n=2;napi_value args[2];napi_get_cb_info(e,info,&n,args,nullptr,nullptr);double x=0,y=0;
 if(n!=2||napi_get_value_double(e,args[0],&x)!=napi_ok||napi_get_value_double(e,args[1],&y)!=napi_ok||!std::isfinite(x)||!std::isfinite(y)){napi_throw_error(e,nullptr,"Invalid click probe");return nullptr;}
 CGPoint p=CGPointMake(x,y);CGError warpResult=CGWarpMouseCursorPosition(p);
 const bool observe=nativePresentationProbeAllowed()&&accountMousePosts&&accountMousePosts.count<=125;
 CGEventRef emitted[3]={nullptr,nullptr,nullptr};size_t emittedIndex=0;
 // Preserve the original source, three-event sequence and single post of
 // each event. Only retain immutable references here; format diagnostics
 // after the whole sequence, without a delay, retry or focus operation.
 for(CGEventType type : {kCGEventMouseMoved,kCGEventLeftMouseDown,kCGEventLeftMouseUp}){CGEventRef event=CGEventCreateMouseEvent(nullptr,type,p,kCGMouseButtonLeft);if(event){CGEventSetIntegerValueField(event,kCGMouseEventClickState,1);markMouseSamplerSelectionPost(event);CGEventPost(kCGHIDEventTap,event);if(observe)emitted[emittedIndex]=(CGEventRef)CFRetain(event);CFRelease(event);}emittedIndex++;}
 if(observe){
  size_t index=0;for(CGEventType requested : {kCGEventMouseMoved,kCGEventLeftMouseDown,kCGEventLeftMouseUp}){
   CGEventRef event=emitted[index++];CGPoint point=event?CGEventGetLocation(event):p;
   // Read the recorded field without creating/releasing a stateful event source.
   [accountMousePosts addObject:@{@"requestedType":@(requested),@"type":@(event?static_cast<int64_t>(CGEventGetType(event)):-1),@"timestamp":@(event?CGEventGetTimestamp(event):0),@"at":@(NSDate.date.timeIntervalSince1970*1000),@"warpResult":@(warpResult),@"screenX":@(point.x),@"screenY":@(point.y),@"flags":@(event?CGEventGetFlags(event):0),@"sourcePid":@(event?CGEventGetIntegerValueField(event,kCGEventSourceUnixProcessID):-1),@"targetPid":@(event?CGEventGetIntegerValueField(event,kCGEventTargetUnixProcessID):-1),@"sourceStateId":@(event?CGEventGetIntegerValueField(event,kCGEventSourceStateID):-999),@"clickCount":@(event?CGEventGetIntegerValueField(event,kCGMouseEventClickState):0),@"created":@(event!=nullptr),@"postAttempted":@(event!=nullptr),@"postReturned":@(event!=nullptr)}];
   if(event)CFRelease(event);
  }
 }
 napi_value value;napi_get_boolean(e,CGPreflightPostEventAccess(),&value);return value;
}
static napi_value testRightClick(napi_env e,napi_callback_info info){
 if(!nativeInputProbeAllowed()){napi_throw_error(e,nullptr,"Right-click probe is CI smoke-only");return nullptr;}
 size_t n=2;napi_value args[2];napi_get_cb_info(e,info,&n,args,nullptr,nullptr);double x=0,y=0;
 if(n!=2||napi_get_value_double(e,args[0],&x)!=napi_ok||napi_get_value_double(e,args[1],&y)!=napi_ok||!std::isfinite(x)||!std::isfinite(y)){napi_throw_error(e,nullptr,"Invalid right-click probe");return nullptr;}
 CGPoint p=CGPointMake(x,y);CGWarpMouseCursorPosition(p);
 for(CGEventType type : {kCGEventMouseMoved,kCGEventRightMouseDown,kCGEventRightMouseUp}){CGEventRef event=CGEventCreateMouseEvent(nullptr,type,p,kCGMouseButtonRight);if(event){CGEventSetIntegerValueField(event,kCGMouseEventClickState,1);CGEventPost(kCGHIDEventTap,event);CFRelease(event);}}
 napi_value value;napi_get_boolean(e,CGPreflightPostEventAccess(),&value);return value;
}
#include "mouse-native/test-escape-observer.h"
#include "mouse-native/test-sampler-escape-observer.h"
static napi_value testKey(napi_env e,napi_callback_info info){
 if(!nativeInputProbeAllowed()){napi_throw_error(e,nullptr,"Key probe is CI smoke-only");return nullptr;}
 size_t n=1,size=0;napi_value args[1];napi_get_cb_info(e,info,&n,args,nullptr,nullptr);char key[16];
 if(n!=1||napi_get_value_string_utf8(e,args[0],key,sizeof(key),&size)!=napi_ok||size==0||size>=sizeof(key)-1){napi_throw_error(e,nullptr,"Invalid native menu key");return nullptr;}
 CGKeyCode code=0;CGEventFlags modifiers=0;bool valid=true;
 if(!std::strcmp(key,"HOME"))code=115;else if(!std::strcmp(key,"END"))code=119;
 else if(!std::strcmp(key,"LEFT"))code=123;else if(!std::strcmp(key,"RIGHT"))code=124;
 else if(!std::strcmp(key,"DOWN"))code=125;else if(!std::strcmp(key,"UP"))code=126;
 else if(!std::strcmp(key,"ENTER"))code=36;else if(!std::strcmp(key,"ESC"))code=53;
 else if(!std::strcmp(key,"SELECT_ALL")){code=0;modifiers=kCGEventFlagMaskCommand;}
 else if(!std::strcmp(key,"CAPTURE")){code=0;modifiers=kCGEventFlagMaskControl;}
 else if(!std::strcmp(key,"PASTE")){code=9;modifiers=kCGEventFlagMaskCommand;}
 else if(!std::strcmp(key,"COPY")){code=8;modifiers=kCGEventFlagMaskCommand;}
 else if(!std::strcmp(key,"SAVE")){code=1;modifiers=kCGEventFlagMaskCommand;}
 else if(!std::strcmp(key,"NEW_TAB")){code=17;modifiers=kCGEventFlagMaskCommand;}
 else if(!std::strcmp(key,"FIND")){code=3;modifiers=kCGEventFlagMaskCommand;}else valid=false;
 if(!valid){napi_throw_error(e,nullptr,"Unsupported native menu key");return nullptr;}
 // Create the complete pair before posting: a failed allocation must never
 // leave a modifier-bearing key down without its matching release.
 CGEventRef events[2]={CGEventCreateKeyboardEvent(nullptr,code,true),CGEventCreateKeyboardEvent(nullptr,code,false)};
 if(!events[0]||!events[1]){for(CGEventRef event:events)if(event)CFRelease(event);napi_throw_error(e,nullptr,"Native key event unavailable");return nullptr;}
 for(size_t index=0;index<2;index++){CGEventSetFlags(events[index],index==0?modifiers:0);markMouseEscapePost(events[index]);CGEventPost(kCGHIDEventTap,events[index]);CFRelease(events[index]);}
 napi_value value;napi_get_boolean(e,CGPreflightPostEventAccess(),&value);return value;
}
static bool nativeTypingProbeAllowed(){
 const char* typing=std::getenv([NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] isEqualToString:@"6.0.65"]?"MOUSE_665_NATIVE_TYPING":[NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] isEqualToString:@"6.0.64"]?"MOUSE_664_NATIVE_TYPING":"MOUSE_663_NATIVE_TYPING");
 return nativeInputProbeAllowed()&&typing&&std::strcmp(typing,"1")==0&&
  [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-662-notebook-smoke"]&&
  NSThread.isMainThread&&NSApp.isActive&&mouseWindow&&mouseWindow.isKeyWindow&&NSApp.keyWindow==mouseWindow;
}
static napi_value testCharacter(napi_env e,napi_callback_info info){
 if(!nativeTypingProbeAllowed()){napi_throw_error(e,nullptr,"Character probe is Mac63 notebook CI-only in its focused window");return nullptr;}
 size_t n=1,size=0;napi_value args[1];napi_get_cb_info(e,info,&n,args,nullptr,nullptr);char text[3];
 if(n!=1||napi_get_value_string_utf8(e,args[0],text,sizeof(text),&size)!=napi_ok||size!=1||!(text[0]==' '||(text[0]>='a'&&text[0]<='z'))){napi_throw_error(e,nullptr,"Character probe requires one lowercase fixture letter or space");return nullptr;}
 if(!CGPreflightPostEventAccess()){napi_throw_error(e,nullptr,"Character event access was not previously granted");return nullptr;}
 static const CGKeyCode letters[26]={0,11,8,2,14,3,5,4,34,38,40,37,46,45,31,35,12,15,1,17,32,9,13,7,16,6};
 const CGKeyCode code=text[0]==' '?49:letters[text[0]-'a'];const UniChar character=static_cast<UniChar>(text[0]);
 CGEventRef events[2]={CGEventCreateKeyboardEvent(nullptr,code,true),CGEventCreateKeyboardEvent(nullptr,code,false)};
 if(!events[0]||!events[1]){for(CGEventRef event:events)if(event)CFRelease(event);napi_throw_error(e,nullptr,"Native character pair unavailable");return nullptr;}
 // A real Quartz key pair, never paste or a DOM InputEvent. Apple documents
 // that frameworks may translate the keycode themselves, so the fixture must
 // independently observe the actual trusted character and field readback.
 // https://developer.apple.com/documentation/coregraphics/cgevent/keyboardsetunicodestring(stringlength:unicodestring:)?language=objc
 for(CGEventRef event:events){CGEventSetFlags(event,0);CGEventKeyboardSetUnicodeString(event,1,&character);CGEventPost(kCGHIDEventTap,event);CFRelease(event);}
 napi_value value;napi_get_boolean(e,true,&value);return value;
}
// A noninteractive native chrome overlay paints only the tiny corner cut-outs.
// It sits above Chromium's compositor, not in the website DOM, and never changes
// the page viewport, scroll position, event routing or a hosted view's layers.
@interface MousePaneCornerTrim : NSView
@property(nonatomic,strong) NSArray<NSDictionary*>* panes;
@end
@implementation MousePaneCornerTrim
-(BOOL)isFlipped{return YES;}
-(BOOL)isOpaque{return NO;}
-(BOOL)acceptsFirstResponder{return NO;}
-(BOOL)isAccessibilityElement{return NO;}
-(NSView*)hitTest:(NSPoint)point{return nil;}
-(void)drawRect:(NSRect)dirty{
 // The layer is transparent: erase the previous geometry before repainting.
 // Otherwise resize/theme changes can leave stale rectangular corner fragments.
 CGContextRef context=NSGraphicsContext.currentContext.CGContext;
 CGContextClearRect(context,NSRectToCGRect(dirty));
 for(NSDictionary* item in self.panes){
  NSRect p=[item[@"rect"] rectValue];CGFloat radius=12,y=NSMaxY(p)-radius;
  NSColor* color=item[@"color"];
  for(int side=0;side<2;side++){
   CGFloat x=side?NSMaxX(p)-radius:NSMinX(p);
   // Renderer and guest share integer-DIP endpoints. Paint only inside this
   // pane: the old outer strip left square tails at split intersections.
   NSRect corner=NSMakeRect(x,y,radius,radius);
   if(!NSIntersectsRect(corner,dirty))continue;
   [NSGraphicsContext saveGraphicsState];NSRectClip(corner);
   NSBezierPath* path=[NSBezierPath bezierPathWithRect:corner];
   [path appendBezierPathWithOvalInRect:NSMakeRect(side?x-radius:x,y-radius,radius*2,radius*2)];
   path.windingRule=NSWindingRuleEvenOdd;
   NSArray* gradient=item[@"gradient"];
   if(gradient){
    [path addClip];NSGradient* paint=[[NSGradient alloc] initWithColors:@[gradient[4],gradient[5]] atLocations:nullptr colorSpace:NSColorSpace.sRGBColorSpace];
    [paint drawFromPoint:NSMakePoint([gradient[0] doubleValue],[gradient[1] doubleValue]) toPoint:NSMakePoint([gradient[2] doubleValue],[gradient[3] doubleValue]) options:NSGradientDrawsBeforeStartingLocation|NSGradientDrawsAfterEndingLocation];
   }else{[color setFill];[path fill];}
   [NSGraphicsContext restoreGraphicsState];
  }
 }
}
@end
static MousePaneCornerTrim* paneTrim;
static void clearPaneTrim(){[paneTrim removeFromSuperview];paneTrim=nil;}
static napi_value paneCorners(napi_env e,napi_callback_info info){
 size_t n=1;napi_value args[1],answer;napi_get_cb_info(e,info,&n,args,nullptr,nullptr);uint32_t count=0;bool array=false;
 // Stale resize/layout frames must not be able to crash the application.
 if(n!=1||!NSThread.isMainThread||napi_is_array(e,args[0],&array)!=napi_ok||!array||napi_get_array_length(e,args[0],&count)!=napi_ok||count>100){napi_get_boolean(e,false,&answer);return answer;}
 NSView* root=mouseWindow.contentView;NSMutableArray* panes=[NSMutableArray new];
 @try{
  if(root&&!windowClosing){
   for(uint32_t i=0;i<count;i++){
    napi_value v;napi_get_element(e,args[0],i,&v);double a[4]={};const char* keys[]={"x","y","width","height"};BOOL valid=YES;
    for(int k=0;k<4;k++){napi_value value;if(napi_get_named_property(e,v,keys[k],&value)!=napi_ok||napi_get_value_double(e,value,&a[k])!=napi_ok||!std::isfinite(a[k])){valid=NO;break;}}
    if(!valid||a[0]<0||a[1]<20||a[2]<24||a[3]<24||a[0]+a[2]>NSWidth(root.bounds)+1||a[1]+a[3]>NSHeight(root.bounds)+1)continue;
    napi_value colorValue;char hex[9]={};size_t len=0;
    if(napi_get_named_property(e,v,"color",&colorValue)!=napi_ok||napi_get_value_string_utf8(e,colorValue,hex,sizeof(hex),&len)!=napi_ok||len!=7||hex[0]!='#')continue;
    BOOL hexOK=YES;for(int k=1;k<7;k++)if(!std::isxdigit((unsigned char)hex[k]))hexOK=NO;if(!hexOK)continue;
    unsigned long rgb=std::strtoul(hex+1,nullptr,16);
    NSColor* color=[NSColor colorWithSRGBRed:((rgb>>16)&255)/255.0 green:((rgb>>8)&255)/255.0 blue:(rgb&255)/255.0 alpha:1];
    NSMutableDictionary* item=[@{@"rect":[NSValue valueWithRect:NSMakeRect(a[0],a[1],a[2],a[3])],@"color":color} mutableCopy];
    const auto gradient=mouse_corner_gradient::read(e,v);
    if(gradient.active){
     const auto nsColor=[](uint32_t value){return [NSColor colorWithSRGBRed:((value>>16)&255)/255.0 green:((value>>8)&255)/255.0 blue:(value&255)/255.0 alpha:1];};
     item[@"gradient"]=@[@(gradient.x0),@(gradient.y0),@(gradient.x1),@(gradient.y1),nsColor(gradient.start),nsColor(gradient.end)];
    }
    [panes addObject:item];
   }
  }
  if(!panes.count){clearPaneTrim();}
  else{
   if(!paneTrim){paneTrim=[[MousePaneCornerTrim alloc] initWithFrame:root.bounds];paneTrim.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;paneTrim.wantsLayer=YES;}
   BOOL changed=![paneTrim.panes isEqual:panes]||!NSEqualRects(paneTrim.frame,root.bounds);
   paneTrim.frame=root.bounds;paneTrim.panes=panes;
   if(paneTrim.superview!=root||root.subviews.lastObject!=paneTrim)[root addSubview:paneTrim positioned:NSWindowAbove relativeTo:nil];
   if(changed)[paneTrim setNeedsDisplay:YES];
  }
 }@catch(NSException* ex){clearPaneTrim();NSLog(@"Mouse corner trim skipped: %@",ex.name);}
 napi_create_uint32(e,(uint32_t)panes.count,&answer);return answer;
}

// Queried only while servicing an explicit image drag; no input capture or log.
static napi_value primaryDown(napi_env e,napi_callback_info info){napi_value value;napi_get_boolean(e,CGEventSourceButtonState(kCGEventSourceStateCombinedSessionState,kCGMouseButtonLeft),&value);return value;}
static napi_value testMouse(napi_env e,napi_callback_info info){
 if(!nativeInputProbeAllowed()){napi_throw_error(e,nullptr,"Mouse probe is CI smoke-only");return nullptr;}
 size_t n=3;napi_value a[3];napi_get_cb_info(e,info,&n,a,nullptr,nullptr);double x=0,y=0;int32_t kind=0;
 if(n!=3||napi_get_value_double(e,a[0],&x)!=napi_ok||napi_get_value_double(e,a[1],&y)!=napi_ok||napi_get_value_int32(e,a[2],&kind)!=napi_ok||!std::isfinite(x)||!std::isfinite(y)||kind<0||kind>2){napi_throw_error(e,nullptr,"Invalid mouse probe");return nullptr;}
 CGPoint p=CGPointMake(x,y);CGEventType type=kind==0?kCGEventLeftMouseDown:kind==1?kCGEventLeftMouseDragged:kCGEventLeftMouseUp;CGEventRef event=CGEventCreateMouseEvent(nullptr,type,p,kCGMouseButtonLeft);if(event){CGEventSetIntegerValueField(event,kCGMouseEventClickState,1);CGEventPost(kCGHIDEventTap,event);CFRelease(event);}napi_value value;napi_get_boolean(e,true,&value);return value;
}
// Byte-only image decoding for explicitly opened local documents/thumbnails.
// Header dimensions are bounded before ImageIO allocates decoded pixels. No
// paths, temporary files, IPC or renderer capability are exposed by this API.
static napi_value decodeImage(napi_env e,napi_callback_info info){
 size_t count=2,length=0;napi_value args[2];void* bytes=nullptr;bool buffer=false;
 if(napi_get_cb_info(e,info,&count,args,nullptr,nullptr)!=napi_ok||count<1||napi_is_buffer(e,args[0],&buffer)!=napi_ok||!buffer||napi_get_buffer_info(e,args[0],&bytes,&length)!=napi_ok||length==0||length>32*1024*1024){napi_throw_error(e,nullptr,"A bounded image Buffer is required");return nullptr;}
 double maxWidth=16384,maxHeight=16384;
 if(count==2){
  napi_valuetype type;if(napi_typeof(e,args[1],&type)!=napi_ok||type!=napi_object){napi_throw_error(e,nullptr,"Invalid image bounds");return nullptr;}
  for(const char* key : {"maxWidth","maxHeight"}){
   bool present=false;napi_value value;double limit;
   if(napi_has_named_property(e,args[1],key,&present)!=napi_ok){napi_throw_error(e,nullptr,"Invalid image bounds");return nullptr;}
   if(present){if(napi_get_named_property(e,args[1],key,&value)!=napi_ok||napi_get_value_double(e,value,&limit)!=napi_ok||!std::isfinite(limit)||limit<1||limit>16384||std::floor(limit)!=limit){napi_throw_error(e,nullptr,"Image bounds must be integer pixels from 1 to 16384");return nullptr;}if(std::strcmp(key,"maxWidth")==0)maxWidth=limit;else maxHeight=limit;}
  }
 }
 CFDataRef data=nullptr;CGImageSourceRef source=nullptr;CFDictionaryRef properties=nullptr;CGImageRef image=nullptr;CFMutableDataRef encoded=nullptr;CGImageDestinationRef destination=nullptr;
 napi_value result=nullptr;const char* failure=nullptr;
 @try{
  do{
   data=CFDataCreate(kCFAllocatorDefault,(const UInt8*)bytes,(CFIndex)length);if(!data){failure="Cannot allocate image input";break;}
   source=CGImageSourceCreateWithData(data,(__bridge CFDictionaryRef)@{(__bridge NSString*)kCGImageSourceShouldCache:@NO});
   if(!source||CGImageSourceGetCount(source)<1){failure="Unsupported or damaged image";break;}
   properties=CGImageSourceCopyPropertiesAtIndex(source,0,(__bridge CFDictionaryRef)@{(__bridge NSString*)kCGImageSourceShouldCache:@NO});
   if(!properties){failure="Image dimensions are unavailable";break;}
   NSDictionary* header=(__bridge NSDictionary*)properties;id widthValue=header[(__bridge NSString*)kCGImagePropertyPixelWidth],heightValue=header[(__bridge NSString*)kCGImagePropertyPixelHeight],orientationValue=header[(__bridge NSString*)kCGImagePropertyOrientation];
   if(![widthValue isKindOfClass:NSNumber.class]||![heightValue isKindOfClass:NSNumber.class]||(orientationValue&&![orientationValue isKindOfClass:NSNumber.class])){failure="Invalid image dimensions";break;}
   const double sourceWidth=[widthValue doubleValue],sourceHeight=[heightValue doubleValue],orientation=orientationValue?[orientationValue doubleValue]:1;
   if(!std::isfinite(sourceWidth)||!std::isfinite(sourceHeight)||sourceWidth<1||sourceHeight<1||sourceWidth>16384||sourceHeight>16384||std::floor(sourceWidth)!=sourceWidth||std::floor(sourceHeight)!=sourceHeight||sourceWidth*sourceHeight>40000000||!std::isfinite(orientation)||orientation<1||orientation>8||std::floor(orientation)!=orientation){failure="Image exceeds 40 million pixels or 16384 pixels per side";break;}
   const bool rotated=orientation>=5;const double displayWidth=rotated?sourceHeight:sourceWidth,displayHeight=rotated?sourceWidth:sourceHeight;
   const double scale=std::min({1.0,maxWidth/displayWidth,maxHeight/displayHeight});const size_t edge=(size_t)std::max(1.0,std::floor(std::max(displayWidth,displayHeight)*scale));
   NSDictionary* options=@{(__bridge NSString*)kCGImageSourceCreateThumbnailFromImageAlways:@YES,(__bridge NSString*)kCGImageSourceCreateThumbnailWithTransform:@YES,(__bridge NSString*)kCGImageSourceThumbnailMaxPixelSize:@(edge),(__bridge NSString*)kCGImageSourceShouldCacheImmediately:@YES};
   image=CGImageSourceCreateThumbnailAtIndex(source,0,(__bridge CFDictionaryRef)options);if(!image){failure="ImageIO cannot decode this image";break;}
   const size_t width=CGImageGetWidth(image),height=CGImageGetHeight(image);
   if(!width||!height||width>maxWidth||height>maxHeight||width>displayWidth||height>displayHeight||width*height>40000000){failure="Decoded image bounds differ";break;}
   encoded=CFDataCreateMutable(kCFAllocatorDefault,0);if(!encoded){failure="Cannot allocate image output";break;}
   destination=CGImageDestinationCreateWithData(encoded,CFSTR("public.png"),1,nullptr);if(!destination){failure="PNG encoder is unavailable";break;}
   CGImageDestinationAddImage(destination,image,(__bridge CFDictionaryRef)@{(__bridge NSString*)kCGImagePropertyOrientation:@1});
   if(!CGImageDestinationFinalize(destination)||CFDataGetLength(encoded)<1||CFDataGetLength(encoded)>32*1024*1024){failure="Decoded PNG exceeds 32 MiB";break;}
   napi_value png;if(napi_create_buffer_copy(e,(size_t)CFDataGetLength(encoded),CFDataGetBytePtr(encoded),nullptr,&png)!=napi_ok||napi_create_object(e,&result)!=napi_ok){failure="Cannot copy decoded image";break;}
   napi_set_named_property(e,result,"png",png);number(e,result,"width",width);number(e,result,"height",height);number(e,result,"sourceWidth",sourceWidth);number(e,result,"sourceHeight",sourceHeight);number(e,result,"orientation",orientation);
  }while(false);
 }@catch(NSException* exception){(void)exception;failure="Image decoder failed";}
 if(destination)CFRelease(destination);if(encoded)CFRelease(encoded);if(image)CGImageRelease(image);if(properties)CFRelease(properties);if(source)CFRelease(source);if(data)CFRelease(data);
 if(failure){napi_throw_error(e,nullptr,failure);return nullptr;}return result;
}
#include "mouse-native/color-sampler-napi.h"
#include "mouse-native/desktop-wheel-napi.h"
#include "mouse-native/capture-priority-napi.h"
#include "mouse-native/test-window-clip.h"
#include "mouse-native/system-icon-registration.h"
#include <cmath>
namespace mouse_choice {
static id monitor=nil;
static napi_threadsafe_function callback=nullptr;
static void stop(){
 if(monitor){[NSEvent removeMonitor:monitor];monitor=nil;}
 if(callback){napi_release_threadsafe_function(callback,napi_tsfn_abort);callback=nullptr;}
}
static void deliver(napi_env env,napi_value fn,void*,void* data){
 if(!env||!fn)return;
 napi_value value,receiver;
 napi_get_boolean(env,reinterpret_cast<uintptr_t>(data)==1,&value);
 napi_get_undefined(env,&receiver);
 napi_call_function(env,receiver,fn,1,&value,nullptr);
}
static napi_value watch(napi_env env,napi_callback_info info){
 napi_value args[10],result,label;size_t count=10;
 napi_get_cb_info(env,info,&count,args,nullptr,nullptr);napi_get_undefined(env,&result);
 stop();if(count!=10)return result;
 __weak NSWindow* target=windowFrom(env,args[0]);if(!target)return result;
 double r[8];for(int i=0;i<8;i++)if(napi_get_value_double(env,args[i+1],&r[i])!=napi_ok||!std::isfinite(r[i]))return result;
 const NSRect yes=NSMakeRect(r[0],r[1],r[2],r[3]),no=NSMakeRect(r[4],r[5],r[6],r[7]);
 napi_create_string_utf8(env,"MouseCorrectionChoice",NAPI_AUTO_LENGTH,&label);
 if(napi_create_threadsafe_function(env,args[9],nullptr,label,1,1,nullptr,nullptr,nullptr,deliver,&callback)!=napi_ok)return result;
 napi_unref_threadsafe_function(env,callback);
 __block int pressed=0;
 monitor=[NSEvent addLocalMonitorForEventsMatchingMask:(NSEventMaskLeftMouseDown|NSEventMaskLeftMouseUp) handler:^NSEvent*(NSEvent* ev){
   NSWindow* w=target;
   if(!w||ev.window!=w||!w.isKeyWindow||w.attachedSheet||!callback){pressed=0;return ev;}
   NSView* root=w.contentView;
   NSPoint p=[root convertPoint:ev.locationInWindow fromView:nil];
   if(!root.isFlipped)p.y=NSHeight(root.bounds)-p.y;
   const int hit=NSPointInRect(p,yes)?1:NSPointInRect(p,no)?2:0;
   if(ev.type==NSEventTypeLeftMouseDown){pressed=hit;return hit?nil:ev;}
   const int prior=pressed;pressed=0;
   if(!prior)return ev;
   if(hit==prior)napi_call_threadsafe_function(callback,reinterpret_cast<void*>(static_cast<uintptr_t>(hit)),napi_tsfn_nonblocking);
   return nil;
 }];
 return result;
}
}
struct MousePinchPoint {double x,y,delta;};
static id mousePinchObserver=nil;
static napi_threadsafe_function mousePinchFn=nullptr;
static void stopMousePinch(){
 if(mousePinchObserver){[NSEvent removeMonitor:mousePinchObserver];mousePinchObserver=nil;}
 if(mousePinchFn){napi_release_threadsafe_function(mousePinchFn,napi_tsfn_abort);mousePinchFn=nullptr;}
}
static void deliverMousePinch(napi_env env,napi_value cb,void*,void* raw){
 auto p=static_cast<MousePinchPoint*>(raw);
 if(env&&cb){napi_value args[3],receiver; napi_get_undefined(env,&receiver);
 napi_create_double(env,p->x,args);napi_create_double(env,p->y,args+1);napi_create_double(env,p->delta,args+2);
 napi_call_function(env,receiver,cb,3,args,nullptr);}
 delete p;
}
static napi_value watchMousePinch(napi_env e,napi_callback_info info){
 size_t count=2;napi_value args[2],result,label;napi_get_cb_info(e,info,&count,args,nullptr,nullptr);napi_get_undefined(e,&result);
 stopMousePinch();if(count!=2)return result;
 __weak NSWindow* target=windowFrom(e,args[0]);if(!target)return result;
 napi_create_string_utf8(e,"MousePinch",NAPI_AUTO_LENGTH,&label);
 if(napi_create_threadsafe_function(e,args[1],nullptr,label,2,1,nullptr,nullptr,nullptr,deliverMousePinch,&mousePinchFn)!=napi_ok)return result;
 napi_unref_threadsafe_function(e,mousePinchFn);
 __block double total=0,last=-1;__block bool sent=false;__block NSPoint start;
 mousePinchObserver=[NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskMagnify handler:^NSEvent*(NSEvent* ev){
 NSWindow* w=target;if(!w||ev.window!=w||![w isKeyWindow]||!mousePinchFn)return ev;
 if(ev.phase&NSEventPhaseCancelled){last=-1;return ev;}
 if(last<0||(ev.phase&NSEventPhaseBegan)||(ev.phase==NSEventPhaseNone&&ev.timestamp-last>0.35)){
 total=0;sent=false;NSView* view=w.contentView;start=[view convertPoint:ev.locationInWindow fromView:nil];if(![view isFlipped])start.y=NSHeight(view.bounds)-start.y;}
 last=ev.timestamp;total+=ev.magnification;
 if(!sent&&(total>=0.13||total<=-0.13)){sent=true;auto p=new MousePinchPoint{start.x,start.y,total};
 if(napi_call_threadsafe_function(mousePinchFn,p,napi_tsfn_nonblocking)!=napi_ok)delete p;}
 if(ev.phase&NSEventPhaseEnded)last=-1;
 return ev;
 }];return result;
}
#import <Vision/Vision.h>
#include <string>
struct MouseOCR134 {
 napi_async_work work;
 napi_deferred result;
 NSData * __strong data;
 std::string json="[]";
};
static napi_value mouseRead134(napi_env e,napi_callback_info info){
 napi_value arg,promise,name;size_t count=1,len=0;void *buf=nullptr;
 napi_get_cb_info(e,info,&count,&arg,nullptr,nullptr);
 if(count!=1||napi_get_buffer_info(e,arg,&buf,&len)!=napi_ok||len>8388608||len<24){napi_throw_type_error(e,nullptr,"Invalid guest bitmap");return nullptr;}
 auto *task=new MouseOCR134();
 task->data=[NSData dataWithBytes:buf length:len];
 napi_create_promise(e,&task->result,&promise);
 napi_create_string_utf8(e,"MouseVision",NAPI_AUTO_LENGTH,&name);
 auto run=[](napi_env,void *opaque){
  @autoreleasepool {
   auto *t=static_cast<MouseOCR134*>(opaque);
   @try{
    VNRecognizeTextRequest *r=[VNRecognizeTextRequest new];
    r.recognitionLevel=VNRequestTextRecognitionLevelAccurate;r.preferBackgroundProcessing=YES;
    r.recognitionLanguages=@[@"ru-RU",@"en-US"];r.usesLanguageCorrection=NO;
    VNImageRequestHandler *h=[[VNImageRequestHandler alloc]initWithData:t->data options:@{}];
    if(![h performRequests:@[r] error:nil])return;
    NSMutableArray *rows=[NSMutableArray array];
    for(VNRecognizedTextObservation *o in r.results){
     VNRecognizedText *v=[o topCandidates:1].firstObject;if(!v||v.confidence<0.55)continue;
     CGRect b=o.boundingBox;
     [rows addObject:@[v.string,@(b.origin.x),@(1-CGRectGetMaxY(b)),@(b.size.width),@(b.size.height)]];
     if(rows.count>=300)break;
    }
    NSData *encoded=[NSJSONSerialization dataWithJSONObject:rows options:0 error:nil];
    if(encoded)t->json.assign((const char*)encoded.bytes,encoded.length);
   }@catch(NSException *exception){}
  }
 };
 auto finish=[](napi_env env,napi_status,void *opaque){
  auto *t=static_cast<MouseOCR134*>(opaque);napi_value result;
  napi_create_string_utf8(env,t->json.data(),t->json.size(),&result);
  napi_resolve_deferred(env,t->result,result);napi_delete_async_work(env,t->work);delete t;
 };
 if(napi_create_async_work(e,nullptr,name,run,finish,task,&task->work)!=napi_ok){delete task;napi_throw_error(e,nullptr,"Vision unavailable");return nullptr;}
 if(napi_queue_async_work(e,task->work)!=napi_ok){napi_delete_async_work(e,task->work);delete task;napi_throw_error(e,nullptr,"Vision busy");return nullptr;}
 return promise;
}

static napi_value init(napi_env e,napi_value exports){
 napi_property_descriptor ocr={"readText134",0,mouseRead134,0,0,0,napi_default,0};
 napi_define_properties(e,exports,1,&ocr);
 mouse_system_icon::exports(e,exports);
 napi_property_descriptor choice={"watchCorrectionChoice",0,mouse_choice::watch,0,0,0,napi_default,0};
 napi_define_properties(e,exports,1,&choice);
 napi_property_descriptor clipProbe={"testWindowClip",0,testWindowClip,0,0,0,napi_default,0};napi_define_properties(e,exports,1,&clipProbe);
 napi_property_descriptor workspaceProbe={"testWorkspaceFrontmost",0,testWorkspaceFrontmost,0,0,0,napi_default,0};napi_define_properties(e,exports,1,&workspaceProbe);
 napi_property_descriptor escapeProbe={"testEscapeTrace",0,testEscapeTrace,0,0,0,napi_default,0};napi_define_properties(e,exports,1,&escapeProbe);
 napi_property_descriptor samplerEscapeProbe={"testSamplerEscapeTrace",0,testSamplerEscapeTrace,0,0,0,napi_default,0};napi_define_properties(e,exports,1,&samplerEscapeProbe);
 mouse_capture_native::exports(e,exports);
 napi_property_descriptor sampler={"pickColor",0,pickColor,0,0,0,napi_default,0};napi_define_properties(e,exports,1,&sampler);
 napi_property_descriptor samplerProbe={"testColorSamplerPresentation",0,testColorSamplerPresentation,0,0,0,napi_default,0};napi_define_properties(e,exports,1,&samplerProbe);
 napi_property_descriptor decoder={"decodeImage",0,decodeImage,0,0,0,napi_default,0};napi_define_properties(e,exports,1,&decoder);
 napi_property_descriptor d[]={{"watchMousePinch",0,watchMousePinch,0,0,0,napi_default,0},{"retainWheelOwner",0,retainWheelOwner,0,0,0,napi_default,0},{"passiveWheelOverlay",0,passiveWheelOverlay,0,0,0,napi_default,0},{"wheelState",0,wheelState,0,0,0,napi_default,0},{"testScroll",0,testScroll,0,0,0,napi_default,0},{"testMaterial",0,testMaterial,0,0,0,napi_default,0},{"testWindowPresentation",0,testWindowPresentation,0,0,0,napi_default,0},{"primaryDown",0,primaryDown,0,0,0,napi_default,0},{"testMouse",0,testMouse,0,0,0,napi_default,0},{"install",0,install,0,0,0,napi_default,0},{"state",0,state,0,0,0,napi_default,0},{"reveal",0,reveal,0,0,0,napi_default,0},{"release",0,release,0,0,0,napi_default,0},{"testPointer",0,testPointer,0,0,0,napi_default,0},{"testClick",0,testClick,0,0,0,napi_default,0},{"testRightClick",0,testRightClick,0,0,0,napi_default,0},{"testKey",0,testKey,0,0,0,napi_default,0},{"testCharacter",0,testCharacter,0,0,0,napi_default,0},{"testDialogButtons",0,testDialogButtons,0,0,0,napi_default,0},{"paneCorners",0,paneCorners,0,0,0,napi_default,0}};
 napi_define_properties(e,exports,sizeof(d)/sizeof(d[0]),d);installMouseInputLanguage(e,exports);return exports;
}
NAPI_MODULE(mouse_native_menu,init)
