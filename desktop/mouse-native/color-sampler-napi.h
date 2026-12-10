// A user-initiated AppKit sampler. AppKit owns the pixel magnifier and the
// selection/cancellation UI; no screen image or continuous capture is exposed.
// https://developer.apple.com/documentation/appkit/nscolorsampler
#include <memory>
struct MouseColorSample {
 bool cancelled=true,failed=false;
 char hex[8]={};
};
struct MouseColorRequest { napi_deferred deferred; bool finishScheduled=false; };
static void mouseColorResult(napi_env env,napi_value,void* context,void* raw){
 auto* sample=static_cast<MouseColorSample*>(raw);
 if(env&&context&&sample){
  auto* request=static_cast<MouseColorRequest*>(context);
  napi_value result;napi_create_object(env,&result);
  if(sample->failed){
   napi_value message,error;napi_create_string_utf8(env,"Не удалось получить цвет экрана",NAPI_AUTO_LENGTH,&message);
   napi_create_error(env,nullptr,message,&error);napi_reject_deferred(env,request->deferred,error);
  }else{
   napi_value value;
   if(sample->cancelled){napi_get_boolean(env,true,&value);napi_set_named_property(env,result,"cancelled",value);}
   else{napi_create_string_utf8(env,sample->hex,NAPI_AUTO_LENGTH,&value);napi_set_named_property(env,result,"color",value);}
   napi_resolve_deferred(env,request->deferred,result);
  }
 }
 delete sample;
}
static napi_value pickColor(napi_env env,napi_callback_info){
 if(!NSThread.isMainThread||!mouseWindow||!mouseWindow.keyWindow||!NSApp.active||mouseColorSamplerActive){
  napi_throw_error(env,nullptr,"Пипетка доступна в активном окне Mouse");return nullptr;
 }
 auto request=std::make_shared<MouseColorRequest>();napi_value promise,name;
 if(napi_create_promise(env,&request->deferred,&promise)!=napi_ok)return nullptr;
 napi_create_string_utf8(env,"MouseColorSampler",NAPI_AUTO_LENGTH,&name);
 napi_threadsafe_function completion=nullptr;
 // The queued Node-API callback also handles environment teardown: env may
 // be null, in which case only memory is released and no JS is entered.
 auto* owner=new std::shared_ptr<MouseColorRequest>(request);
 if(napi_create_threadsafe_function(env,nullptr,nullptr,name,1,1,owner,
  [](napi_env,void* data,void*){delete static_cast<std::shared_ptr<MouseColorRequest>*>(data);},
  request.get(),mouseColorResult,&completion)!=napi_ok){delete owner;napi_throw_error(env,nullptr,"Не удалось открыть пипетку");return nullptr;}
 bool reusedInstance=false;
 NSColorSampler* sampler=mouseColorSamplerForWindow(mouseWindow,reusedInstance);mouseActiveColorSampler=sampler;mouseColorSamplerActive=YES;
 __weak NSColorSampler* requestSampler=sampler;
 const uint64_t serial=++mouseColorSamplerRequestSerial;mouseColorSamplerDisposition="pending";
 const bool observeLifetime=colorSamplerLifetimeProbeAllowed();
 if(observeLifetime){
  mouseObservedColorSampler=sampler;mouseColorSamplerLifetime={serial,false,false,false};
  mouseColorSamplerLifetime.instanceSerial=mouseColorSamplerCacheObservation.instanceSerial;
  mouseColorSamplerLifetime.ownerWindowNumber=mouseColorSamplerCacheObservation.ownerWindowNumber;mouseColorSamplerLifetime.reusedInstance=reusedInstance;
 }
 // A pending handler keeps only a weak sampler identity. At callback entry,
 // promote that same instance through the handler and the entire existing
 // queued completion, including TSFN release. AppKit on macOS Tahoe can leave
 // its loupe behind when a sampler dies inside its selection handler:
 // https://crbug.com/509627745
 // This bounded ownership does not prove that the visible helper has gone.
 void(^finish)(MouseColorSample*,NSColorSampler*)=^(MouseColorSample* sample,NSColorSampler* keepAlive){
  if(request->finishScheduled){delete sample;return;}request->finishScheduled=true;
  dispatch_async(dispatch_get_main_queue(),^{
   NS_VALID_UNTIL_END_OF_SCOPE NSColorSampler* samplerKeepalive=keepAlive;
   if(mouseColorSamplerRequestSerial==serial){mouseActiveColorSampler=nil;mouseColorSamplerActive=NO;}
   if(observeLifetime&&mouseColorSamplerLifetime.requestSerial==serial)mouseColorSamplerLifetime.releaseTurnReached=true;
   if(observeLifetime)noteMouseSamplerEscapePhase(serial,2);
   mouseColorSamplerCompletedSerial=serial;mouseColorSamplerDisposition=sample->failed?"error":sample->cancelled?"cancelled":"selected";
   mouseColorSamplerCompletedAt=NSDate.date.timeIntervalSince1970*1000;
   if(napi_call_threadsafe_function(completion,sample,napi_tsfn_nonblocking)!=napi_ok)delete sample;
   napi_release_threadsafe_function(completion,napi_tsfn_release);
  });
  if(observeLifetime&&mouseColorSamplerLifetime.requestSerial==serial)mouseColorSamplerLifetime.releaseQueued=true;
  if(observeLifetime)noteMouseSamplerEscapePhase(serial,1);
 };
 @try{
  [sampler showSamplerWithSelectionHandler:^(NSColor* color){
   NS_VALID_UNTIL_END_OF_SCOPE NSColorSampler* callbackSampler=requestSampler;
   if(observeLifetime&&mouseColorSamplerLifetime.requestSerial==serial)mouseColorSamplerLifetime.callbackEntered=true;
   if(observeLifetime)noteMouseSamplerEscapePhase(serial,0);
   auto* sample=new MouseColorSample();
   if(color){
    NSColor* rgb=[color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
    if(rgb){
     const auto byte=[](CGFloat value){return (unsigned)std::round(std::clamp((double)value,0.0,1.0)*255.0);};
     snprintf(sample->hex,sizeof(sample->hex),"#%02X%02X%02X",byte(rgb.redComponent),byte(rgb.greenComponent),byte(rgb.blueComponent));
     sample->cancelled=false;
    }else sample->failed=true;
   }
   finish(sample,callbackSampler);
  }];
 }@catch(NSException* exception){
  (void)exception;auto* sample=new MouseColorSample();sample->failed=true;finish(sample,sampler);
 }@finally{
  // Release only our invocation's owners, also if show throws. A rebound
  // window's distinct sampler must survive this original invocation's return.
  if(mouseCachedColorSampler==sampler)clearMouseColorSamplerCache("show-returned");
  sampler=nil;
 }
 return promise;
}
