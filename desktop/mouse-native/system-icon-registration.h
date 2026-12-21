#import <CoreServices/CoreServices.h>
#include <memory>
#include <string>

namespace mouse_system_icon {
static NSString* const iconName=@"MouseSystem-v141.icns";
static NSString* const applicationId=@"com.osminog.desktop.preview";
struct Work {
 napi_async_work work=nullptr;
 napi_deferred deferred=nullptr;
 std::string path,bundleId,iconFile;
 OSStatus status=paramErr;
 bool attempted=false;
 int helperRegistrations=0;
 const char* bundleSelectionBefore="unresolved";
 const char* bundleSelection="unresolved";
};
static napi_value result(napi_env env,const Work& data){
 napi_value value,item;napi_create_object(env,&value);
 napi_get_boolean(env,data.attempted,&item);napi_set_named_property(env,value,"attempted",item);
 napi_get_boolean(env,data.attempted&&data.status==noErr,&item);napi_set_named_property(env,value,"registered",item);
 napi_create_int32(env,data.status,&item);napi_set_named_property(env,value,"status",item);
 napi_create_string_utf8(env,data.bundleId.c_str(),NAPI_AUTO_LENGTH,&item);napi_set_named_property(env,value,"bundleId",item);
 napi_create_string_utf8(env,data.iconFile.c_str(),NAPI_AUTO_LENGTH,&item);napi_set_named_property(env,value,"iconFile",item);
 napi_create_int32(env,data.helperRegistrations,&item);napi_set_named_property(env,value,"helperRegistrations",item);
 napi_create_string_utf8(env,data.bundleSelectionBefore,NAPI_AUTO_LENGTH,&item);napi_set_named_property(env,value,"bundleSelectionBefore",item);
 napi_create_string_utf8(env,data.bundleSelection,NAPI_AUTO_LENGTH,&item);napi_set_named_property(env,value,"bundleSelection",item);
 return value;
}
// A system lookup by bundle ID can select another copy even if the icon for
// the running PID is correct. Never log that path or change the other copy.
static const char* selection(NSURL* current){
 @try{
  NSURL* selected=[NSWorkspace.sharedWorkspace URLForApplicationWithBundleIdentifier:applicationId];
  if(!selected.isFileURL)return "unresolved";
  return [selected.URLByResolvingSymlinksInPath.path isEqualToString:current.path]?"current":"different";
 }@catch(NSException* exception){(void)exception;return "unresolved";}
}
static int registerHelpers(NSURL* current){
 int count=0;
 NSString* version=NSBundle.mainBundle.infoDictionary[@"CFBundleVersion"];
 NSURL* frameworks=[current URLByAppendingPathComponent:@"Contents/Frameworks" isDirectory:YES];
 for(NSString* kind in @[@"",@"Renderer",@"GPU",@"Plugin"]){
  @try{
   NSString* name=kind.length?[NSString stringWithFormat:@"Mouse Browser Helper (%@).app",kind]:@"Mouse Browser Helper.app";
   NSString* suffix=kind.length?[NSString stringWithFormat:@".helper.%@",kind]:@".helper";
   NSURL* url=[frameworks URLByAppendingPathComponent:name isDirectory:YES];
   if(![url.URLByResolvingSymlinksInPath.path isEqualToString:url.path])continue;
   NSBundle* helper=[NSBundle bundleWithURL:url];
   if(![helper.bundleIdentifier isEqualToString:[applicationId stringByAppendingString:suffix]]||
      ![helper.infoDictionary[@"CFBundleVersion"] isEqual:version]||
      ![helper.infoDictionary[@"CFBundleIconFile"] isEqual:iconName])continue;
   if(LSRegisterURL((__bridge CFURLRef)url,true)==noErr)++count;
  }@catch(NSException* exception){(void)exception;} // A helper cannot block main registration.
 }
 return count;
}
static void execute(napi_env,void* pointer){
 auto* data=static_cast<Work*>(pointer);
 @autoreleasepool{@try{
  NSString* file=[[NSString alloc] initWithBytes:data->path.data() length:data->path.size() encoding:NSUTF8StringEncoding];
  NSURL* url=[NSURL fileURLWithPath:file isDirectory:YES].URLByResolvingSymlinksInPath;
  data->bundleSelectionBefore=selection(url);
  data->helperRegistrations=registerHelpers(url);
  data->attempted=true;
  data->status=LSRegisterURL((__bridge CFURLRef)url,true);
  data->bundleSelection=selection(url);
  dispatch_async(dispatch_get_main_queue(),^{[[NSWorkspace sharedWorkspace] noteFileSystemChanged:url.path];});
 }@catch(NSException* exception){(void)exception;data->status=kLSUnknownErr;}}
}
static void complete(napi_env env,napi_status status,void* pointer){
 std::unique_ptr<Work> data(static_cast<Work*>(pointer));
 if(status!=napi_ok)data->status=kLSUnknownErr;
 napi_resolve_deferred(env,data->deferred,result(env,*data));
 napi_delete_async_work(env,data->work);
}
static napi_value registerApplicationIcon(napi_env env,napi_callback_info){
 auto data=std::make_unique<Work>();napi_value promise,name;
 if(napi_create_promise(env,&data->deferred,&promise)!=napi_ok)return nullptr;
 @autoreleasepool{@try{
  NSBundle* bundle=NSBundle.mainBundle;
  NSString* icon=[bundle objectForInfoDictionaryKey:@"CFBundleIconFile"];
  // No caller-supplied path, shell command or external application is accepted.
  if([bundle.bundleIdentifier isEqualToString:applicationId]&&
     [bundle.bundleURL.lastPathComponent isEqualToString:@"Mouse Browser.app"]&&
     [icon isKindOfClass:NSString.class]&&[icon isEqualToString:iconName]){
   data->path=bundle.bundlePath.UTF8String;data->bundleId=bundle.bundleIdentifier.UTF8String;data->iconFile=icon.UTF8String;
  }
 }@catch(NSException* exception){(void)exception;}}
 if(data->path.empty()){napi_resolve_deferred(env,data->deferred,result(env,*data));return promise;}
 napi_create_string_utf8(env,"MouseSystemIconRegistration",NAPI_AUTO_LENGTH,&name);
 if(napi_create_async_work(env,nullptr,name,execute,complete,data.get(),&data->work)!=napi_ok){napi_resolve_deferred(env,data->deferred,result(env,*data));return promise;}
 if(napi_queue_async_work(env,data->work)!=napi_ok){napi_delete_async_work(env,data->work);napi_resolve_deferred(env,data->deferred,result(env,*data));return promise;}
 data.release();return promise;
}
static void exports(napi_env env,napi_value target){
 napi_property_descriptor property={"registerApplicationIcon",nullptr,registerApplicationIcon,nullptr,nullptr,nullptr,napi_default,nullptr};
 napi_define_properties(env,target,1,&property);
}
}
