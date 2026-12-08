#pragma once
// Passive owner-fixture observation. Read the existing root CALayer mask;
// never configure a view, layer, frame, window style, focus or screenshot.
static napi_value mouseClipRect(napi_env e,CGRect r){
 napi_value v;napi_create_object(e,&v);number(e,v,"x",r.origin.x);number(e,v,"y",r.origin.y);number(e,v,"width",r.size.width);number(e,v,"height",r.size.height);return v;
}
static napi_value mouseClipPoint(napi_env e,CGPoint p){
 napi_value v;napi_create_object(e,&v);number(e,v,"x",p.x);number(e,v,"y",p.y);return v;
}
static napi_value mouseClipTransform(napi_env e,CATransform3D t){
 const double values[]={t.m11,t.m12,t.m13,t.m14,t.m21,t.m22,t.m23,t.m24,t.m31,t.m32,t.m33,t.m34,t.m41,t.m42,t.m43,t.m44};
 napi_value result;napi_create_array_with_length(e,16,&result);for(uint32_t i=0;i<16;i++){napi_value v;napi_create_double(e,values[i],&v);napi_set_element(e,result,i,v);}return result;
}
static bool mouseWindowClipProbeAllowed(){
 return nativeInputProbeAllowed()&&NSThread.isMainThread&&
  [NSBundle.mainBundle.infoDictionary[@"CFBundleShortVersionString"] isEqualToString:@"6.0.65"]&&
  [NSProcessInfo.processInfo.arguments containsObject:@"--mouse-665-owner-write"];
}
static napi_value testWindowClip(napi_env e,napi_callback_info info){
 size_t count=1;napi_value argument;
 if(!mouseWindowClipProbeAllowed()||
    napi_get_cb_info(e,info,&count,&argument,nullptr,nullptr)!=napi_ok||count!=0||!mouseWindow||!mouseWindow.contentView){
  napi_throw_error(e,nullptr,"Root clipping observation is owned fullscreen CI-only on the main thread");return nullptr;
 }
 NSWindow* w=mouseWindow;NSView* content=w.contentView;NSView* root=content.superview?:content;CALayer* layer=root.layer;NSScreen* screen=w.screen;
 if(root.window!=w||!root.wantsLayer||!layer||!screen){napi_throw_error(e,nullptr,"Existing owned root clipping layer is unavailable");return nullptr;}
 const CGFloat primaryTop=NSScreen.screens.count?NSMaxY(NSScreen.screens.firstObject.frame):0;
 const NSRect contentScreen=[w convertRectToScreen:[content convertRect:content.bounds toView:nil]];
 const NSRect rootScreen=[w convertRectToScreen:[root convertRect:root.bounds toView:nil]];
 const auto topRect=[&](NSRect r){return CGRectMake(NSMinX(r),primaryTop-NSMaxY(r),NSWidth(r),NSHeight(r));};
 const auto mapped=[&](NSPoint p){const NSPoint s=[w convertPointToScreen:[root convertPoint:p toView:nil]];return CGPointMake(s.x-NSMinX(contentScreen),NSMaxY(contentScreen)-s.y);};
 napi_value result,source,curve,geometry;napi_create_object(e,&result);napi_create_object(e,&geometry);
 napi_create_string_utf8(e,"AppKit CALayer window clip",NAPI_AUTO_LENGTH,&source);napi_set_named_property(e,result,"source",source);
 number(e,result,"schema",1);number(e,result,"pid",NSProcessInfo.processInfo.processIdentifier);number(e,result,"windowNumber",w.windowNumber);
 number(e,result,"observedAt",NSDate.date.timeIntervalSince1970*1000);number(e,result,"displayId",[screen.deviceDescription[@"NSScreenNumber"] doubleValue]);number(e,result,"backingScaleFactor",w.backingScaleFactor);
 boolean(e,result,"fullscreen",(w.styleMask&NSWindowStyleMaskFullScreen)!=0);boolean(e,result,"visible",w.visible);boolean(e,result,"miniaturized",w.miniaturized);boolean(e,result,"appActive",NSApp.active);boolean(e,result,"keyWindow",w.keyWindow);
 napi_set_named_property(e,result,"contentBounds",mouseClipRect(e,topRect(contentScreen)));napi_set_named_property(e,result,"displayBounds",mouseClipRect(e,topRect(screen.frame)));
 napi_set_named_property(e,result,"rootInContent",mouseClipRect(e,CGRectMake(NSMinX(rootScreen)-NSMinX(contentScreen),NSMaxY(contentScreen)-NSMaxY(rootScreen),NSWidth(rootScreen),NSHeight(rootScreen))));
 napi_set_named_property(e,result,"rootBounds",mouseClipRect(e,root.bounds));napi_set_named_property(e,result,"rootFrame",mouseClipRect(e,root.frame));boolean(e,result,"rootFlipped",[root isFlipped]);
 napi_set_named_property(e,geometry,"origin",mouseClipPoint(e,mapped(root.bounds.origin)));
 napi_set_named_property(e,geometry,"unitX",mouseClipPoint(e,mapped(NSMakePoint(NSMinX(root.bounds)+1,NSMinY(root.bounds)))));
 napi_set_named_property(e,geometry,"unitY",mouseClipPoint(e,mapped(NSMakePoint(NSMinX(root.bounds),NSMinY(root.bounds)+1))));
 napi_set_named_property(e,result,"rootToContent",geometry);
 napi_set_named_property(e,result,"layerBounds",mouseClipRect(e,layer.bounds));napi_set_named_property(e,result,"layerFrame",mouseClipRect(e,layer.frame));
 napi_set_named_property(e,result,"layerPosition",mouseClipPoint(e,layer.position));napi_set_named_property(e,result,"layerAnchorPoint",mouseClipPoint(e,layer.anchorPoint));
 number(e,result,"layerAnchorPointZ",layer.anchorPointZ);number(e,result,"layerZPosition",layer.zPosition);number(e,result,"layerContentsScale",layer.contentsScale);
 number(e,result,"cornerRadius",layer.cornerRadius);number(e,result,"maskedCorners",layer.maskedCorners);boolean(e,result,"hasAdditionalMask",layer.mask!=nil);boolean(e,result,"masksToBounds",layer.masksToBounds);boolean(e,result,"layerHidden",layer.hidden);number(e,result,"layerOpacity",layer.opacity);boolean(e,result,"layerGeometryFlipped",layer.geometryFlipped);
 napi_create_string_utf8(e,layer.cornerCurve.UTF8String?:"",NAPI_AUTO_LENGTH,&curve);napi_set_named_property(e,result,"cornerCurve",curve);
 napi_set_named_property(e,result,"transform",mouseClipTransform(e,layer.transform));napi_set_named_property(e,result,"sublayerTransform",mouseClipTransform(e,layer.sublayerTransform));
 number(e,result,"animationCount",layer.animationKeys.count);return result;
}
