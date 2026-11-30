#import <Cocoa/Cocoa.h>
#import <QuartzCore/QuartzCore.h>
#import <objc/runtime.h>
#include <node_api.h>
#include <cstring>
#include <cmath>

// Elevate this window's existing shell without changing a guest's frame,
// parent, viewport, visibility or document. Electron 44 maintains separate
// Views hit-testing and Core Animation ordering: NSView sibling order alone
// neither routes real input to the shell nor puts its pixels above guests.
@interface MouseShellOrder : NSObject
@property(nonatomic,weak) NSView* view;
@property(nonatomic,weak) NSView* parent;
@property(nonatomic,weak) NSView* next;
@property(nonatomic) NSUInteger originalIndex;
@end
@implementation MouseShellOrder
@end
@interface MouseShellLayerOrder : NSObject
@property(nonatomic,weak) CALayer* layer;
@property(nonatomic) CGFloat originalZ;
@end
@implementation MouseShellLayerOrder
@end
static NSMutableArray<MouseShellOrder*>* shellOrder;
static NSMutableArray<MouseShellLayerOrder*>* shellLayers;
static __weak NSWindow* shellWindow;
static __weak NSView* shellSurface;
static __weak NSView* shellRoot;
static id closeObserver;
static Class originalRootClass;
static Class overlayRootClass;
using MouseHitTest = NSView* (*)(id,SEL,NSPoint);
static MouseHitTest originalRootHitTest;
static BOOL overlayActive=NO;

static void restoreShellOrder(){
 overlayActive=NO;
 NSView* root=shellRoot;
 // Only our owned instance changes class. Chromium's original class and every
 // other window remain untouched, including native menus and capture windows.
 if(root&&object_getClass(root)==overlayRootClass)object_setClass(root,originalRootClass);
 if(closeObserver){[NSNotificationCenter.defaultCenter removeObserver:closeObserver];closeObserver=nil;}
 [CATransaction begin];[CATransaction setDisableActions:YES];
 @try{
 for(MouseShellLayerOrder* item in shellLayers.reverseObjectEnumerator){
  CALayer* layer=item.layer;if(layer)layer.zPosition=item.originalZ;
 }
 for(MouseShellOrder* item in shellOrder.reverseObjectEnumerator){
  NSView* view=item.view;NSView* parent=item.parent;
  if(!view||!parent||view.superview!=parent)continue;
  NSView* next=item.next;
  // A guest may have closed or been replaced while the overlay was open.
  // The original bottom shell plane must remain below all surviving guests.
  if(item.originalIndex==0)[parent addSubview:view positioned:NSWindowBelow relativeTo:nil];
  else if(next&&next.superview==parent)[parent addSubview:view positioned:NSWindowBelow relativeTo:next];
  else{
   NSMutableArray<NSView*>* siblings=[parent.subviews mutableCopy];[siblings removeObjectIdenticalTo:view];
   if(item.originalIndex<siblings.count)[parent addSubview:view positioned:NSWindowBelow relativeTo:siblings[item.originalIndex]];
   else [parent addSubview:view positioned:NSWindowAbove relativeTo:siblings.lastObject];
  }
 }
 }@finally{[CATransaction commit];[shellLayers removeAllObjects];[shellOrder removeAllObjects];shellSurface=nil;shellWindow=nil;shellRoot=nil;}
}
static NSView* overlayHitTest(id object,SEL selector,NSPoint point){
 NSView* root=(NSView*)object;
 if(overlayActive&&root==shellRoot){
  NSView* surface=shellSurface;NSWindow* window=shellWindow;
  NSPoint local=[root convertPoint:point fromView:root.superview];
  if(NSPointInRect(local,root.bounds)){
   // A stale/lost shell never exposes a website through the open overlay.
   if(!window||root.window!=window||window.contentView!=root||!surface||surface.window!=window||
      ![surface isDescendantOf:root]||surface.hiddenOrHasHiddenAncestor)return nil;
   // hitTest: receives its SUPERview's coordinate, not its own. Let the real
   // RenderWidgetHostViewCocoa receive the original AppKit event unchanged.
   NSPoint shellPoint=[surface.superview convertPoint:point fromView:root.superview];
   NSView* hit=[surface hitTest:shellPoint];
   return hit&&(hit==surface||[hit isDescendantOf:surface])?hit:nil;
  }
 }
 return originalRootHitTest?originalRootHitTest(object,selector,point):nil;
}
static bool prepareRootClass(NSView* root){
 Class actual=object_getClass(root);
 if(overlayRootClass)return actual==originalRootClass||(root==shellRoot&&actual==overlayRootClass);
 // Fail closed on an unknown Electron host instead of replacing a different
 // framework's routing. This is the exact host observed in Electron 44.5.0.
 if(std::strcmp(class_getName(actual),"BridgedContentView")!=0)return false;
 Method method=class_getInstanceMethod(actual,@selector(hitTest:));if(!method)return false;
 Class created=objc_allocateClassPair(actual,"MouseSettingsOverlayContentView647",0);if(!created)return false;
 if(!class_addMethod(created,@selector(hitTest:),(IMP)overlayHitTest,method_getTypeEncoding(method))){objc_disposeClassPair(created);return false;}
 originalRootClass=actual;originalRootHitTest=(MouseHitTest)method_getImplementation(method);
 objc_registerClassPair(created);overlayRootClass=created;return true;
}
static bool elevateLayers(NSView* surface,NSView* root){
 CALayer* ceiling=root.layer;CALayer* layer=surface.layer;
 if(!ceiling||!layer||layer==ceiling)return false;
 if(!shellLayers)shellLayers=[NSMutableArray new];
 // Follow the actual backing-layer chain, which need not have the same parent
 // at every level as NSView. Never replace AppKit's sublayers array.
 for(unsigned depth=0;layer&&layer!=ceiling&&depth<64;depth++){
  CALayer* parent=layer.superlayer;if(!parent)return false;
  const CGFloat previous=layer.zPosition;if(!std::isfinite(previous)||std::abs(previous)>32768)return false;
  CGFloat highest=0;
  for(CALayer* sibling in parent.sublayers){if(sibling==layer)continue;CGFloat z=sibling.zPosition;if(!std::isfinite(z)||std::abs(z)>32768)return false;highest=MAX(highest,z);}
  BOOL saved=NO;for(MouseShellLayerOrder* item in shellLayers)if(item.layer==layer){saved=YES;break;}
  if(!saved){if(shellLayers.count>=64)return false;MouseShellLayerOrder* item=[MouseShellLayerOrder new];item.layer=layer;item.originalZ=previous;[shellLayers addObject:item];}
  layer.zPosition=highest+1;layer=parent;
 }
 return layer==ceiling;
}
static NSView* renderSurface(NSView* hit,NSView* root){
 for(NSView* view=hit;view&&view!=root;view=view.superview)
  if([NSStringFromClass(view.class) containsString:@"RenderWidgetHostViewCocoa"])return view;
 return nil;
}
static napi_value settingsOverlay(napi_env env,napi_callback_info info){
 size_t count=4;napi_value args[4],result;napi_get_cb_info(env,info,&count,args,nullptr,nullptr);
 bool open=false,buffer=false;void* bytes=nullptr;size_t size=0;double x=0,y=0;
 auto answer=[&](bool value){napi_get_boolean(env,value,&result);return result;};
 if(count!=4||!NSThread.isMainThread||napi_is_buffer(env,args[0],&buffer)!=napi_ok||!buffer||napi_get_buffer_info(env,args[0],&bytes,&size)!=napi_ok||size!=sizeof(void*)||napi_get_value_bool(env,args[1],&open)!=napi_ok||napi_get_value_double(env,args[2],&x)!=napi_ok||napi_get_value_double(env,args[3],&y)!=napi_ok||!std::isfinite(x)||!std::isfinite(y))return answer(false);
 void* raw=nullptr;std::memcpy(&raw,bytes,sizeof(raw));NSView* handle=(__bridge NSView*)raw;NSWindow* window=handle.window;
 if(!window)return answer(false);
 @try{
  if(!open){if(shellWindow==window)restoreShellOrder();return answer(true);}
  NSView* root=window.contentView;if(!root||x<0||y<0||x>=NSWidth(root.bounds)||y>=NSHeight(root.bounds)){if(shellWindow==window)restoreShellOrder();return answer(false);}
  if(shellWindow&&shellWindow!=window)restoreShellOrder();
  if(shellRoot&&shellRoot!=root)restoreShellOrder();
  if(shellRoot&&(!shellSurface||shellSurface.window!=window||![shellSurface isDescendantOf:root]))restoreShellOrder();
  if(!prepareRootClass(root)){if(shellWindow==window)restoreShellOrder();return answer(false);}
  NSView* surface=shellSurface;
  if(!surface||surface.window!=window){
   NSPoint local=NSMakePoint(x,root.isFlipped?y:NSHeight(root.bounds)-y);
   NSView* hit=[root hitTest:[root convertPoint:local toView:root.superview]];
   surface=renderSurface(hit,root);
   // The anchor is the shell's own footer. Never elevate a partial guest.
   if(!surface||NSWidth(surface.bounds)<NSWidth(root.bounds)-2||NSHeight(surface.bounds)<NSHeight(root.bounds)-2)return answer(false);
   shellSurface=surface;shellWindow=window;shellRoot=root;if(!shellOrder)shellOrder=[NSMutableArray new];
   closeObserver=[NSNotificationCenter.defaultCenter addObserverForName:NSWindowWillCloseNotification object:window queue:nil usingBlock:^(NSNotification* note){if(note.object==shellWindow)restoreShellOrder();}];
  }
  [CATransaction begin];[CATransaction setDisableActions:YES];
  bool painted=false;
  @try{
  for(NSView* view=surface;view&&view!=root;){
   NSView* parent=view.superview;if(!parent)break;
   if(parent.subviews.lastObject!=view){
    BOOL saved=NO;for(MouseShellOrder* item in shellOrder)if(item.view==view&&item.parent==parent){saved=YES;break;}
    if(!saved){NSArray* siblings=parent.subviews;NSUInteger at=[siblings indexOfObjectIdenticalTo:view];MouseShellOrder* item=[MouseShellOrder new];item.view=view;item.parent=parent;item.originalIndex=at==NSNotFound?0:at;if(at!=NSNotFound&&at+1<siblings.count)item.next=siblings[at+1];[shellOrder addObject:item];}
    [parent addSubview:view positioned:NSWindowAbove relativeTo:nil];
   }
   view=parent;
  }
  painted=elevateLayers(surface,root);
  }@finally{[CATransaction commit];}
  if(!painted){restoreShellOrder();return answer(false);}
  if(object_getClass(root)!=originalRootClass&&object_getClass(root)!=overlayRootClass){restoreShellOrder();return answer(false);}
  object_setClass(root,overlayRootClass);overlayActive=YES;
  return answer(true);
 }@catch(NSException* error){restoreShellOrder();return answer(false);}
}
void installMouseSettingsOverlay(napi_env env,napi_value exports){
 napi_property_descriptor property={"settingsOverlay",0,settingsOverlay,0,0,0,napi_default,0};napi_define_properties(env,exports,1,&property);
}
