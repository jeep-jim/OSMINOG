// Main-process Node-API bridge. Keychain userPresence ACL protects the vault
// key itself. No system password is requested, received or retained by Mouse.
// https://developer.apple.com/documentation/Technotes/tn3137-on-mac-keychains
// https://developer.apple.com/documentation/security/secaccesscontrolcreateflags/userpresence
#import <Foundation/Foundation.h>
#import <Security/Security.h>
#import <Security/SecTask.h>
#import <LocalAuthentication/LocalAuthentication.h>
#include <node_api.h>
#include <algorithm>
#include <cstring>
#include <memory>
#include <string>
#include <vector>

namespace {
constexpr const char* kPrefix="black.mouse.browser.passwords.v1.";
enum class Operation {Probe,Put,Get,Remove};
void wipe(std::vector<unsigned char>& bytes){volatile unsigned char* p=bytes.data();for(size_t i=0;i<bytes.size();++i)p[i]=0;bytes.clear();}
NSMutableDictionary* registry(){static NSMutableDictionary* value;static dispatch_once_t once;dispatch_once(&once,^{value=[NSMutableDictionary new];});return value;}
NSMutableDictionary* entry(NSString* service){NSMutableDictionary* item=registry()[service];if(!item){item=[@{@"epoch":@0,@"contexts":[NSMutableSet new]} mutableCopy];registry()[service]=item;}return item;}
uint64_t epoch(NSString* service){@synchronized(registry()){return [entry(service)[@"epoch"] unsignedLongLongValue];}}
struct Work {
 napi_async_work work=nullptr;napi_deferred deferred=nullptr;Operation operation;std::string service,keyId;
 std::vector<unsigned char> secret,result;uint64_t epoch=0;OSStatus status=errSecSuccess;const char* code=nullptr;bool available=false,touch=false,inserted=false;
 ~Work(){wipe(secret);wipe(result);}
};
NSString* text(const std::string& value){return [[NSString alloc] initWithBytes:value.data() length:value.size() encoding:NSUTF8StringEncoding];}
bool stringValue(napi_env env,napi_value value,std::string& out,size_t maximum){
 napi_valuetype type;size_t length=0;if(napi_typeof(env,value,&type)!=napi_ok||type!=napi_string||napi_get_value_string_utf8(env,value,nullptr,0,&length)!=napi_ok||!length||length>maximum)return false;
 std::vector<char> bytes(length+1);if(napi_get_value_string_utf8(env,value,bytes.data(),bytes.size(),&length)!=napi_ok)return false;out.assign(bytes.data(),length);return out.find('\0')==std::string::npos;
}
bool validService(const std::string& value){const size_t n=std::strlen(kPrefix);return value.size()==n+64&&value.compare(0,n,kPrefix)==0&&std::all_of(value.begin()+n,value.end(),[](char c){return(c>='0'&&c<='9')||(c>='a'&&c<='f');});}
bool validId(const std::string& value){if(value.size()!=36)return false;for(size_t i=0;i<value.size();i++){if(i==8||i==13||i==18||i==23){if(value[i]!='-')return false;}else if(!((value[i]>='0'&&value[i]<='9')||(value[i]>='a'&&value[i]<='f')))return false;}return true;}
bool entitled(){
 SecTaskRef task=SecTaskCreateFromSelf(kCFAllocatorDefault);if(!task)return false;bool allowed=false;
 for(CFStringRef key:{CFSTR("com.apple.application-identifier"),CFSTR("application-identifier"),CFSTR("keychain-access-groups")}){
  CFTypeRef value=SecTaskCopyValueForEntitlement(task,key,nullptr);if(value){if(CFGetTypeID(value)==CFStringGetTypeID())allowed=CFStringGetLength((CFStringRef)value)>0;else if(CFGetTypeID(value)==CFArrayGetTypeID())allowed=CFArrayGetCount((CFArrayRef)value)>0;CFRelease(value);if(allowed)break;}
 }
 CFRelease(task);return allowed;
}
const char* authenticationCode(NSError* error){switch(error.code){case LAErrorUserCancel:case LAErrorAppCancel:case LAErrorSystemCancel:return "MOUSE_LOCAL_AUTH_CANCELLED";case LAErrorPasscodeNotSet:case LAErrorBiometryNotAvailable:case LAErrorBiometryNotEnrolled:case LAErrorBiometryLockout:case LAErrorNotInteractive:return "MOUSE_LOCAL_AUTH_NOT_READY";default:return "MOUSE_LOCAL_AUTH_FAILED";}}
void statusCode(Work* data){if(data->code||data->status==errSecSuccess)return;switch(data->status){case errSecUserCanceled:data->code="MOUSE_LOCAL_AUTH_CANCELLED";break;case errSecMissingEntitlement:data->code="MOUSE_LOCAL_AUTH_ENTITLEMENT";break;case errSecAuthFailed:data->code="MOUSE_LOCAL_AUTH_FAILED";break;case errSecInteractionNotAllowed:data->code="MOUSE_LOCAL_AUTH_NOT_READY";break;case errSecNotAvailable:data->code="MOUSE_LOCAL_AUTH_UNAVAILABLE";break;default:data->code="MOUSE_LOCAL_AUTH_KEYCHAIN";}}
NSMutableDictionary* query(NSString* service,NSString* accountId){return [@{(__bridge id)kSecClass:(__bridge id)kSecClassGenericPassword,(__bridge id)kSecAttrService:service,(__bridge id)kSecAttrAccount:accountId,(__bridge id)kSecUseDataProtectionKeychain:@YES,(__bridge id)kSecAttrSynchronizable:@NO} mutableCopy];}
bool discardCreated(NSString* service,NSString* accountId){
 @try{NSMutableDictionary* item=query(service,accountId);item[(__bridge id)kSecUseAuthenticationUI]=(__bridge id)kSecUseAuthenticationUIFail;const OSStatus status=SecItemDelete((__bridge CFDictionaryRef)item);return status==errSecSuccess||status==errSecItemNotFound;}@catch(NSException* exception){return false;}
}
SecAccessControlRef accessControl(){return SecAccessControlCreateWithFlags(kCFAllocatorDefault,kSecAttrAccessibleWhenUnlockedThisDeviceOnly,kSecAccessControlUserPresence,nullptr);}
bool authenticate(LAContext* context,Work* data){
 dispatch_semaphore_t done=dispatch_semaphore_create(0);__block BOOL accepted=NO;__block NSError* error=nil;
 [context evaluatePolicy:LAPolicyDeviceOwnerAuthentication localizedReason:@"Разрешить системное подтверждение доступа к паролям сайтов" reply:^(BOOL success,NSError* failure){accepted=success;error=failure;dispatch_semaphore_signal(done);}];
 if(dispatch_semaphore_wait(done,dispatch_time(DISPATCH_TIME_NOW,120LL*NSEC_PER_SEC))!=0){[context invalidate];data->code="MOUSE_LOCAL_AUTH_CANCELLED";return false;}
 if(!accepted)data->code=authenticationCode(error);return accepted;
}
void execute(napi_env,void* pointer){
 Work* data=static_cast<Work*>(pointer);
 @autoreleasepool{
  NSString* service=text(data->service);LAContext* context=nil;dispatch_source_t timer=nil;
  @try{
   if(epoch(service)!=data->epoch){data->code="MOUSE_LOCAL_AUTH_CANCELLED";return;}
   if(!entitled()){data->code="MOUSE_LOCAL_AUTH_ENTITLEMENT";return;}
   context=[LAContext new];context.localizedReason=@"Открыть сохранённый пароль сайта";context.localizedCancelTitle=@"Отмена";context.touchIDAuthenticationAllowableReuseDuration=0;
   context.interactionNotAllowed=data->operation==Operation::Probe||data->operation==Operation::Remove;
   @synchronized(registry()){if([entry(service)[@"epoch"] unsignedLongLongValue]!=data->epoch){data->code="MOUSE_LOCAL_AUTH_CANCELLED";return;}[entry(service)[@"contexts"] addObject:context];}
   timer=dispatch_source_create(DISPATCH_SOURCE_TYPE_TIMER,0,0,dispatch_get_global_queue(QOS_CLASS_USER_INITIATED,0));
   dispatch_source_set_timer(timer,dispatch_time(DISPATCH_TIME_NOW,120LL*NSEC_PER_SEC),DISPATCH_TIME_FOREVER,0);
   LAContext* timeoutContext=context;dispatch_source_set_event_handler(timer,^{[timeoutContext invalidate];});dispatch_resume(timer);
   NSError* policyError=nil;
   if(data->operation!=Operation::Remove&&![context canEvaluatePolicy:LAPolicyDeviceOwnerAuthentication error:&policyError]){data->code=authenticationCode(policyError);return;}
   if(data->operation==Operation::Probe){
    LAContext* biometric=[LAContext new];NSError* error=nil;data->touch=[biometric canEvaluatePolicy:LAPolicyDeviceOwnerAuthenticationWithBiometrics error:&error]&&biometric.biometryType==LABiometryTypeTouchID;[biometric invalidate];
    NSString* probe=[service stringByAppendingFormat:@".probe.%@",NSUUID.UUID.UUIDString];NSMutableDictionary* add=query(probe,@"capability");SecAccessControlRef acl=accessControl();if(!acl){data->code="MOUSE_LOCAL_AUTH_UNAVAILABLE";return;}
    add[(__bridge id)kSecAttrAccessControl]=(__bridge id)acl;add[(__bridge id)kSecUseAuthenticationContext]=context;add[(__bridge id)kSecValueData]=[NSData data];data->status=SecItemAdd((__bridge CFDictionaryRef)add,nullptr);CFRelease(acl);
    if(data->status==errSecSuccess){
     NSMutableDictionary* read=query(probe,@"capability");read[(__bridge id)kSecUseAuthenticationContext]=context;read[(__bridge id)kSecUseAuthenticationUI]=(__bridge id)kSecUseAuthenticationUIFail;read[(__bridge id)kSecReturnData]=@YES;read[(__bridge id)kSecMatchLimit]=(__bridge id)kSecMatchLimitOne;CFTypeRef value=nullptr;
     const OSStatus withoutPresence=SecItemCopyMatching((__bridge CFDictionaryRef)read,&value);if(value)CFRelease(value);
     NSMutableDictionary* remove=query(probe,@"capability");remove[(__bridge id)kSecUseAuthenticationUI]=(__bridge id)kSecUseAuthenticationUIFail;data->status=SecItemDelete((__bridge CFDictionaryRef)remove);
     data->available=data->status==errSecSuccess&&(withoutPresence==errSecInteractionNotAllowed||withoutPresence==errSecAuthFailed);if(data->status==errSecSuccess&&!data->available)data->code="MOUSE_LOCAL_AUTH_UNAVAILABLE";
    }
   }else{
    NSMutableDictionary* item=query(service,text(data->keyId));item[(__bridge id)kSecUseAuthenticationContext]=context;
    if(data->operation==Operation::Remove){item[(__bridge id)kSecUseAuthenticationUI]=(__bridge id)kSecUseAuthenticationUIFail;data->status=SecItemDelete((__bridge CFDictionaryRef)item);if(data->status==errSecItemNotFound)data->status=errSecSuccess;}
    else if(data->operation==Operation::Put){
     if(!authenticate(context,data))return;if(epoch(service)!=data->epoch){data->code="MOUSE_LOCAL_AUTH_CANCELLED";return;}
     SecAccessControlRef acl=accessControl();if(!acl){data->code="MOUSE_LOCAL_AUTH_UNAVAILABLE";return;}
     item[(__bridge id)kSecAttrAccessControl]=(__bridge id)acl;item[(__bridge id)kSecAttrLabel]=@"Mouse — локальные пароли сайтов";item[(__bridge id)kSecValueData]=[NSData dataWithBytesNoCopy:data->secret.data() length:data->secret.size() freeWhenDone:NO];
     // Each enable uses a new random item ID. Never overwrite an existing ACL.
     data->status=SecItemAdd((__bridge CFDictionaryRef)item,nullptr);data->inserted=data->status==errSecSuccess;CFRelease(acl);
    }else{
     item[(__bridge id)kSecReturnData]=@YES;item[(__bridge id)kSecMatchLimit]=(__bridge id)kSecMatchLimitOne;CFTypeRef value=nullptr;
     data->status=SecItemCopyMatching((__bridge CFDictionaryRef)item,&value);
     if(data->status==errSecSuccess){if(value&&CFGetTypeID(value)==CFDataGetTypeID()&&CFDataGetLength((CFDataRef)value)==32){const auto* bytes=CFDataGetBytePtr((CFDataRef)value);data->result.assign(bytes,bytes+32);}else data->status=errSecDecode;}
     if(value)CFRelease(value);
    }
   }
   statusCode(data);
  }@catch(NSException* exception){data->code="MOUSE_LOCAL_AUTH_KEYCHAIN";}
  @finally{if(timer)dispatch_source_cancel(timer);if(context){[context invalidate];@synchronized(registry()){[entry(service)[@"contexts"] removeObject:context];}}if(epoch(service)!=data->epoch){data->code="MOUSE_LOCAL_AUTH_CANCELLED";wipe(data->result);if(data->inserted&&discardCreated(service,text(data->keyId)))data->inserted=false;}}
 }
}
napi_value errorValue(napi_env env,const char* code){napi_value value,message,key;napi_create_string_utf8(env,"Mouse local authentication failed",NAPI_AUTO_LENGTH,&message);napi_create_string_utf8(env,code?code:"MOUSE_LOCAL_AUTH_KEYCHAIN",NAPI_AUTO_LENGTH,&key);napi_create_error(env,key,message,&value);return value;}
void complete(napi_env env,napi_status status,void* pointer){
 std::unique_ptr<Work> data(static_cast<Work*>(pointer));napi_value value;if(status!=napi_ok||epoch(text(data->service))!=data->epoch)data->code="MOUSE_LOCAL_AUTH_CANCELLED";
 // A cancellation may land after the worker added its unique item, but before
 // completion reaches JS. Roll back only that newly-created item off the UI thread.
 if(data->code&&data->inserted){NSString* service=text(data->service);NSString* id=text(data->keyId);dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY,0),^{@autoreleasepool{discardCreated(service,id);}});}
 if(data->operation==Operation::Probe){napi_create_object(env,&value);napi_value available,touch,reason;napi_get_boolean(env,data->available&&!data->code,&available);napi_get_boolean(env,data->available&&!data->code&&data->touch,&touch);napi_create_string_utf8(env,data->code?data->code:"",NAPI_AUTO_LENGTH,&reason);napi_set_named_property(env,value,"available",available);napi_set_named_property(env,value,"touchIdAvailable",touch);napi_set_named_property(env,value,"reason",reason);napi_resolve_deferred(env,data->deferred,value);}
 else if(data->code)napi_reject_deferred(env,data->deferred,errorValue(env,data->code));
 else{if(data->operation==Operation::Get){if(napi_create_buffer_copy(env,data->result.size(),data->result.data(),nullptr,&value)!=napi_ok){napi_reject_deferred(env,data->deferred,errorValue(env,"MOUSE_LOCAL_AUTH_KEYCHAIN"));napi_delete_async_work(env,data->work);return;}}else napi_get_undefined(env,&value);napi_resolve_deferred(env,data->deferred,value);}
 napi_delete_async_work(env,data->work);
}
napi_value queue(napi_env env,napi_callback_info info,Operation operation){
 size_t count=3;napi_value args[3];napi_get_cb_info(env,info,&count,args,nullptr,nullptr);const size_t wanted=operation==Operation::Probe?1:operation==Operation::Put?3:2;auto data=std::make_unique<Work>();data->operation=operation;
 if(count!=wanted||!stringValue(env,args[0],data->service,160)||!validService(data->service)||(operation!=Operation::Probe&&(!stringValue(env,args[1],data->keyId,36)||!validId(data->keyId)))){napi_throw_error(env,"MOUSE_LOCAL_AUTH_INPUT","Invalid Mouse authentication arguments");return nullptr;}
 if(operation==Operation::Put){bool buffer=false;void* bytes=nullptr;size_t size=0;if(napi_is_buffer(env,args[2],&buffer)!=napi_ok||!buffer||napi_get_buffer_info(env,args[2],&bytes,&size)!=napi_ok||size!=32){napi_throw_error(env,"MOUSE_LOCAL_AUTH_INPUT","Invalid Mouse vault key");return nullptr;}const auto* first=static_cast<unsigned char*>(bytes);data->secret.assign(first,first+size);}
 data->epoch=epoch(text(data->service));napi_value promise,name;if(napi_create_promise(env,&data->deferred,&promise)!=napi_ok)return nullptr;napi_create_string_utf8(env,"MouseLocalAuth",NAPI_AUTO_LENGTH,&name);
 if(napi_create_async_work(env,nullptr,name,execute,complete,data.get(),&data->work)!=napi_ok){napi_reject_deferred(env,data->deferred,errorValue(env,"MOUSE_LOCAL_AUTH_KEYCHAIN"));return promise;}
 if(napi_queue_async_work(env,data->work)!=napi_ok){napi_delete_async_work(env,data->work);napi_reject_deferred(env,data->deferred,errorValue(env,"MOUSE_LOCAL_AUTH_KEYCHAIN"));return promise;}data.release();return promise;
}
napi_value probe(napi_env env,napi_callback_info info){return queue(env,info,Operation::Probe);}napi_value put(napi_env env,napi_callback_info info){return queue(env,info,Operation::Put);}napi_value get(napi_env env,napi_callback_info info){return queue(env,info,Operation::Get);}napi_value remove(napi_env env,napi_callback_info info){return queue(env,info,Operation::Remove);}
napi_value cancel(napi_env env,napi_callback_info info){
 size_t count=1;napi_value args[1];napi_get_cb_info(env,info,&count,args,nullptr,nullptr);std::string service;
 if(count!=1||!stringValue(env,args[0],service,160)||!validService(service)){napi_throw_error(env,"MOUSE_LOCAL_AUTH_INPUT","Invalid Mouse authentication arguments");return nullptr;}
 @autoreleasepool{NSArray* contexts;@synchronized(registry()){NSMutableDictionary* item=entry(text(service));item[@"epoch"]=@([item[@"epoch"] unsignedLongLongValue]+1);contexts=[item[@"contexts"] allObjects];}for(LAContext* context in contexts)[context invalidate];}
 napi_value value;napi_get_undefined(env,&value);return value;
}
napi_value init(napi_env env,napi_value exports){napi_property_descriptor p[]={{"probe",nullptr,probe,nullptr,nullptr,nullptr,napi_default,nullptr},{"put",nullptr,put,nullptr,nullptr,nullptr,napi_default,nullptr},{"get",nullptr,get,nullptr,nullptr,nullptr,napi_default,nullptr},{"remove",nullptr,remove,nullptr,nullptr,nullptr,napi_default,nullptr},{"cancel",nullptr,cancel,nullptr,nullptr,nullptr,napi_default,nullptr}};napi_define_properties(env,exports,5,p);return exports;}
}
NAPI_MODULE(mouse_local_auth,init)
