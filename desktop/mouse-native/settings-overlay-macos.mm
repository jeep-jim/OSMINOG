#import <Cocoa/Cocoa.h>
#include <node_api.h>
#include <cstring>
#include <cmath>

// Reorder this window's existing shell surface, without changing a guest's
// frame, parent, viewport, visibility or document. Electron 44's NativeViewHost
// does not clip embedded NSViews to an Electron View's smaller bounds.
@interface MouseShellOrder : NSObject
@property(nonatomic,weak) NSView* view;
@property(nonatomic,weak) NSView* parent;
@property(nonatomic,weak) NSView* next;
@property(nonatomic) NSUInteger originalIndex;
@end
@implementation MouseShellOrder
@end
static NSMutableArray<MouseShellOrder*>* shellOrder;
static __weak NSWindow* shellWindow;
static __weak NSView* shellSurface;

static void restoreShellOrder(){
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
 [shellOrder removeAllObjects];shellSurface=nil;shellWindow=nil;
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
  NSView* root=window.contentView;if(!root||x<0||y<0||x>=NSWidth(root.bounds)||y>=NSHeight(root.bounds))return answer(false);
  if(shellWindow&&shellWindow!=window)restoreShellOrder();
  NSView* surface=shellSurface;
  if(!surface||surface.window!=window){
   NSPoint local=NSMakePoint(x,root.isFlipped?y:NSHeight(root.bounds)-y);
   NSView* hit=[root hitTest:[root convertPoint:local toView:root.superview]];
   surface=renderSurface(hit,root);
   // The anchor is the shell's own footer. Never elevate a partial guest.
   if(!surface||NSWidth(surface.bounds)<NSWidth(root.bounds)-2||NSHeight(surface.bounds)<NSHeight(root.bounds)-2)return answer(false);
   shellSurface=surface;shellWindow=window;if(!shellOrder)shellOrder=[NSMutableArray new];
  }
  for(NSView* view=surface;view&&view!=root;){
   NSView* parent=view.superview;if(!parent)break;
   if(parent.subviews.lastObject!=view){
    BOOL saved=NO;for(MouseShellOrder* item in shellOrder)if(item.view==view&&item.parent==parent){saved=YES;break;}
    if(!saved){NSArray* siblings=parent.subviews;NSUInteger at=[siblings indexOfObjectIdenticalTo:view];MouseShellOrder* item=[MouseShellOrder new];item.view=view;item.parent=parent;item.originalIndex=at==NSNotFound?0:at;if(at!=NSNotFound&&at+1<siblings.count)item.next=siblings[at+1];[shellOrder addObject:item];}
    [parent addSubview:view positioned:NSWindowAbove relativeTo:nil];
   }
   view=parent;
  }
  return answer(true);
 }@catch(NSException* error){restoreShellOrder();return answer(false);}
}
void installMouseSettingsOverlay(napi_env env,napi_value exports){
 napi_property_descriptor property={"settingsOverlay",0,settingsOverlay,0,0,0,napi_default,0};napi_define_properties(env,exports,1,&property);
}
