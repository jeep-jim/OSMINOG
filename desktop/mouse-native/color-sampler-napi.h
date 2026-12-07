// A user-initiated AppKit sampler. AppKit owns the pixel magnifier and the
// selection/cancellation UI; no screen image or continuous capture is exposed.
// https://developer.apple.com/documentation/appkit/nscolorsampler
struct MouseColorSample {
 bool cancelled=true,failed=false;
 char hex[8]={};
};
struct MouseColorRequest { napi_deferred deferred; };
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
 if(!NSThread.isMainThread||!mouseWindow||!mouseWindow.keyWindow||!NSApp.active||mouseActiveColorSampler){
  napi_throw_error(env,nullptr,"Пипетка доступна в активном окне Mouse");return nullptr;
 }
 auto* request=new MouseColorRequest();napi_value promise,name;
 if(napi_create_promise(env,&request->deferred,&promise)!=napi_ok){delete request;return nullptr;}
 napi_create_string_utf8(env,"MouseColorSampler",NAPI_AUTO_LENGTH,&name);
 napi_threadsafe_function completion=nullptr;
 // The queued Node-API callback also handles environment teardown: env may
 // be null, in which case only memory is released and no JS is entered.
 if(napi_create_threadsafe_function(env,nullptr,nullptr,name,1,1,request,
  [](napi_env,void* data,void*){delete static_cast<MouseColorRequest*>(data);},
  request,mouseColorResult,&completion)!=napi_ok){delete request;napi_throw_error(env,nullptr,"Не удалось открыть пипетку");return nullptr;}
 mouseActiveColorSampler=[NSColorSampler new];
 @try{
  [mouseActiveColorSampler showSamplerWithSelectionHandler:^(NSColor* color){
   auto* sample=new MouseColorSample();
   if(color){
    NSColor* rgb=[color colorUsingColorSpace:NSColorSpace.sRGBColorSpace];
    if(rgb){
     const auto byte=[](CGFloat value){return (unsigned)std::round(std::clamp((double)value,0.0,1.0)*255.0);};
     snprintf(sample->hex,sizeof(sample->hex),"#%02X%02X%02X",byte(rgb.redComponent),byte(rgb.greenComponent),byte(rgb.blueComponent));
     sample->cancelled=false;
    }else sample->failed=true;
   }
   mouseActiveColorSampler=nil;mouseColorSamplerActive=NO;
   if(napi_call_threadsafe_function(completion,sample,napi_tsfn_nonblocking)!=napi_ok)delete sample;
   napi_release_threadsafe_function(completion,napi_tsfn_release);
  }];
  mouseColorSamplerActive=YES;
 }@catch(NSException* exception){
  (void)exception;mouseActiveColorSampler=nil;mouseColorSamplerActive=NO;auto* sample=new MouseColorSample();sample->failed=true;
  if(napi_call_threadsafe_function(completion,sample,napi_tsfn_nonblocking)!=napi_ok)delete sample;
  napi_release_threadsafe_function(completion,napi_tsfn_release);
 }
 return promise;
}
