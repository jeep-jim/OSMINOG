// User-initiated native screen picker. Windows has no AppKit NSColorSampler;
// the foreground Win32 popup displays its immutable desktop DIB and owns the
// entire click. A small SetCapture-only window cannot safely select a pixel in
// another process (see the public SetCapture contract).
#include <node_api.h>
#include <windows.h>
#include <dwmapi.h>
#include <algorithm>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <cwchar>
#include <memory>
#include <new>
#include <string>
#include "color-sampler-bounds.h"

namespace {
constexpr wchar_t windowClass[]=L"Mouse.ScreenColorSampler.64";
double now(){return double(std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::system_clock::now().time_since_epoch()).count());}
struct DpiScope {
 DPI_AWARENESS_CONTEXT previous=SetThreadDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
 ~DpiScope(){if(previous)SetThreadDpiAwarenessContext(previous);}
};
struct Request {
 napi_env env=nullptr;napi_deferred deferred=nullptr;napi_threadsafe_function tsfn=nullptr;
 HWND owner=nullptr,window=nullptr,previousFocus=nullptr;DWORD thread=0;uint64_t serial=0;
 mouse_color::CapturePlan capture;mouse_color::Gesture gesture;
 HDC dc=nullptr;HBITMAP bitmap=nullptr;HGDIOBJ previousBitmap=nullptr;unsigned char* pixels=nullptr;
 HFONT font=nullptr;POINT point{};RECT loupe{};COLORREF color=0;
 double snapshotAt=0,presentedAt=0;unsigned downs=0,ups=0,escapes=0,paints=0;bool finishing=false,destroying=false;
 ~Request(){
  if(dc&&previousBitmap&&previousBitmap!=HGDI_ERROR)SelectObject(dc,previousBitmap);
  if(bitmap)DeleteObject(bitmap);if(dc)DeleteDC(dc);if(font)DeleteObject(font);
 }
};
struct Completion {
 uint64_t serial=0;HWND owner=nullptr,window=nullptr;DWORD thread=0;
 mouse_color::CapturePlan capture;POINT point{};COLORREF color=0;
 unsigned downs=0,ups=0,escapes=0,paints=0;double snapshotAt=0,presentedAt=0,completedAt=0,settledAt=0;
 std::string disposition="idle",reason;
};
struct Result {bool cancelled=false,failed=false;COLORREF color=0;std::string reason;uint64_t serial=0;};
std::shared_ptr<Request> active;
Completion completed;uint64_t requestedSerial=0;

napi_value fail(napi_env env,const char* message){napi_throw_error(env,nullptr,message);return nullptr;}
bool readWindow(napi_env env,napi_value value,HWND& window,bool existing=true){
 bool buffer=false;void* bytes=nullptr;size_t length=0;
 if(napi_is_buffer(env,value,&buffer)!=napi_ok||!buffer||napi_get_buffer_info(env,value,&bytes,&length)!=napi_ok||length!=sizeof(HWND))return false;
 std::memcpy(&window,bytes,sizeof(window));if(!window)return false;
 if(!existing)return true;DWORD pid=0;const DWORD thread=GetWindowThreadProcessId(window,&pid);
 return IsWindow(window)&&pid==GetCurrentProcessId()&&thread==GetCurrentThreadId()&&GetAncestor(window,GA_ROOT)==window;
}
std::string hex(COLORREF color){char text[8]{};std::snprintf(text,sizeof(text),"#%02X%02X%02X",unsigned(GetRValue(color)),unsigned(GetGValue(color)),unsigned(GetBValue(color)));return text;}
bool sample(Request& request){
 POINT point{};size_t offset=0;
 if(!GetPhysicalCursorPos(&point)||!MonitorFromPoint(point,MONITOR_DEFAULTTONULL)||!mouse_color::offset(request.capture,point.x,point.y,offset))return false;
 request.point=point;request.color=RGB(request.pixels[offset+2],request.pixels[offset+1],request.pixels[offset]);return true;
}
RECT loupeAt(const Request& request){
 const int scale=std::clamp(int(GetDpiForWindow(request.window))/96,1,3),width=146*scale,height=170*scale,gap=24*scale;
 MONITORINFO monitor{};monitor.cbSize=sizeof(monitor);RECT bounds{request.capture.x,request.capture.y,request.capture.x+request.capture.width,request.capture.y+request.capture.height};
 if(GetMonitorInfoW(MonitorFromPoint(request.point,MONITOR_DEFAULTTONEAREST),&monitor))bounds=monitor.rcMonitor;
 int x=request.point.x+gap,y=request.point.y+gap;
 if(x+width>bounds.right)x=request.point.x-gap-width;if(y+height>bounds.bottom)y=request.point.y-gap-height;
 x=std::clamp(x,int(bounds.left),std::max(int(bounds.left),int(bounds.right)-width));
 y=std::clamp(y,int(bounds.top),std::max(int(bounds.top),int(bounds.bottom)-height));
 return RECT{x-request.capture.x,y-request.capture.y,x-request.capture.x+width,y-request.capture.y+height};
}
void resultOnJS(napi_env env,napi_value,void* context,void* data){
 std::unique_ptr<Result> result(static_cast<Result*>(data));auto* request=static_cast<Request*>(context);
 if(!env||!result)return;
 napi_value value,field;napi_create_object(env,&value);
 if(result->failed){
  napi_value message,error;napi_create_string_utf8(env,result->reason.c_str(),NAPI_AUTO_LENGTH,&message);napi_create_error(env,nullptr,message,&error);
  napi_reject_deferred(env,request->deferred,error);
 }else{
  if(result->cancelled){napi_get_boolean(env,true,&field);napi_set_named_property(env,value,"cancelled",field);}
  else{const auto color=hex(result->color);napi_create_string_utf8(env,color.c_str(),NAPI_AUTO_LENGTH,&field);napi_set_named_property(env,value,"color",field);}
  napi_resolve_deferred(env,request->deferred,value);
 }
 if(completed.serial==result->serial)completed.settledAt=now();
}
void finish(const std::shared_ptr<Request>& request,bool cancelled,const char* reason,bool failed=false,bool abort=false){
 if(!request||request->finishing)return;request->finishing=true;request->gesture.cancel();
 const HWND popup=request->window;const bool restore=popup&&GetForegroundWindow()==popup;
 completed={};completed.serial=request->serial;completed.owner=request->owner;completed.window=popup;completed.thread=request->thread;
 completed.capture=request->capture;completed.point=request->point;completed.color=request->color;
 completed.downs=request->downs;completed.ups=request->ups;completed.escapes=request->escapes;completed.paints=request->paints;
 completed.snapshotAt=request->snapshotAt;completed.presentedAt=request->presentedAt;completed.completedAt=now();
 completed.disposition=failed?"error":cancelled?"cancelled":"selected";completed.reason=reason;
 // All native handles and capture are gone before the JavaScript promise can
 // restore Settings. finish is also entered by DestroyWindow's own messages.
 if(popup&&GetCapture()==popup)ReleaseCapture();
 if(popup&&!request->destroying&&IsWindow(popup))DestroyWindow(popup);request->window=nullptr;
 if(active==request)active.reset();
 if(restore&&!abort&&IsWindow(request->owner)&&IsWindowVisible(request->owner)&&!IsIconic(request->owner)){
  SetForegroundWindow(request->owner);HWND focus=request->previousFocus;
  if(!focus||!IsWindow(focus)||(focus!=request->owner&&!IsChild(request->owner,focus)))focus=request->owner;
  SetFocus(focus);
 }
 if(abort){napi_release_threadsafe_function(request->tsfn,napi_tsfn_abort);return;}
 auto* result=new(std::nothrow) Result{cancelled,failed,request->color,reason,request->serial};
 if(!result){napi_release_threadsafe_function(request->tsfn,napi_tsfn_abort);return;}
 if(napi_call_threadsafe_function(request->tsfn,result,napi_tsfn_nonblocking)!=napi_ok)delete result;
 napi_release_threadsafe_function(request->tsfn,napi_tsfn_release);
}
void paint(Request& request,HWND window){
 PAINTSTRUCT paint{};HDC dc=BeginPaint(window,&paint);if(!dc)return;
 const auto& clip=paint.rcPaint;
 BitBlt(dc,clip.left,clip.top,clip.right-clip.left,clip.bottom-clip.top,request.dc,clip.left,clip.top,SRCCOPY);
 const RECT box=request.loupe;const int scale=std::max(1,int((box.right-box.left)/146)),inset=10*scale,zoom=10*scale;
 HBRUSH background=CreateSolidBrush(RGB(24,28,36)),border=CreateSolidBrush(RGB(224,228,236));
 FillRect(dc,&box,background);FrameRect(dc,&box,border);
 const int sourceX=std::clamp(int(request.point.x-request.capture.x)-5,0,std::max(0,request.capture.width-11));
 const int sourceY=std::clamp(int(request.point.y-request.capture.y)-5,0,std::max(0,request.capture.height-11));
 const int sourceWidth=std::min(11,request.capture.width),sourceHeight=std::min(11,request.capture.height);
 SetStretchBltMode(dc,COLORONCOLOR);
 StretchBlt(dc,box.left+inset,box.top+inset,sourceWidth*zoom,sourceHeight*zoom,request.dc,sourceX,sourceY,sourceWidth,sourceHeight,SRCCOPY);
 const int selectedX=int(request.point.x-request.capture.x)-sourceX,selectedY=int(request.point.y-request.capture.y)-sourceY;
 RECT selected{box.left+inset+selectedX*zoom,box.top+inset+selectedY*zoom,box.left+inset+(selectedX+1)*zoom,box.top+inset+(selectedY+1)*zoom};
 FrameRect(dc,&selected,border);InflateRect(&selected,1,1);FrameRect(dc,&selected,background);
 const auto color=hex(request.color);wchar_t label[32]{};std::swprintf(label,32,L"%hs   Esc",color.c_str());
 RECT textBox{box.left+inset,box.top+128*scale,box.right-inset,box.bottom-inset};
 SetBkMode(dc,TRANSPARENT);SetTextColor(dc,RGB(245,247,250));HGDIOBJ oldFont=request.font?SelectObject(dc,request.font):nullptr;
 DrawTextW(dc,label,-1,&textBox,DT_LEFT|DT_VCENTER|DT_SINGLELINE|DT_NOPREFIX);if(oldFont)SelectObject(dc,oldFont);
 DeleteObject(background);DeleteObject(border);EndPaint(window,&paint);request.paints++;
}
LRESULT CALLBACK procedure(HWND window,UINT message,WPARAM wParam,LPARAM lParam){
 if(message==WM_NCCREATE){auto* create=reinterpret_cast<CREATESTRUCTW*>(lParam);SetWindowLongPtrW(window,GWLP_USERDATA,reinterpret_cast<LONG_PTR>(create->lpCreateParams));}
 auto* pointer=reinterpret_cast<Request*>(GetWindowLongPtrW(window,GWLP_USERDATA));
 const auto request=active&&active.get()==pointer?active:std::shared_ptr<Request>{};
 if(!request)return DefWindowProcW(window,message,wParam,lParam);
 if(message==WM_ERASEBKGND)return 1;
 if(message==WM_PAINT){paint(*request,window);return 0;}
 if(message==WM_SETCURSOR){SetCursor(LoadCursorW(nullptr,IDC_CROSS));return TRUE;}
 if(message==WM_MOUSEMOVE&&request->gesture.ready&&!request->finishing){
  const RECT before=request->loupe;
  if(!sample(*request)){finish(request,true,"screen-point-unavailable",true);return 0;}
  request->loupe=loupeAt(*request);InvalidateRect(window,&before,FALSE);InvalidateRect(window,&request->loupe,FALSE);return 0;
 }
 if(message==WM_LBUTTONDOWN&&request->gesture.ready&&!request->finishing){request->downs++;request->gesture.down();return 0;}
 if(message==WM_LBUTTONUP&&request->gesture.ready&&!request->finishing){
  request->ups++;if(request->gesture.up()){
   if(!sample(*request))finish(request,true,"screen-point-unavailable",true);else finish(request,false,"left-button-up");
  }return 0;
 }
 if(message==WM_KEYDOWN&&wParam==VK_ESCAPE&&request->gesture.ready&&!request->finishing){request->escapes++;finish(request,true,"escape");return 0;}
 if(!request->finishing&&request->gesture.ready&&
    ((message==WM_ACTIVATE&&LOWORD(wParam)==WA_INACTIVE)||message==WM_CANCELMODE||message==WM_CLOSE||message==WM_DISPLAYCHANGE||
     (message==WM_CAPTURECHANGED&&reinterpret_cast<HWND>(lParam)!=window)||message==WM_DESTROY)){
  if(message==WM_DESTROY)request->destroying=true;
  finish(request,true,message==WM_DISPLAYCHANGE?"display-changed":"native-session-ended");return 0;
 }
 if(message==WM_NCDESTROY)SetWindowLongPtrW(window,GWLP_USERDATA,0);
 return DefWindowProcW(window,message,wParam,lParam);
}
bool captureDesktop(Request& request){
 if(!mouse_color::plan(GetSystemMetrics(SM_XVIRTUALSCREEN),GetSystemMetrics(SM_YVIRTUALSCREEN),GetSystemMetrics(SM_CXVIRTUALSCREEN),GetSystemMetrics(SM_CYVIRTUALSCREEN),request.capture))return false;
 HDC screen=GetDC(nullptr);if(!screen)return false;
 BITMAPINFO info{};info.bmiHeader.biSize=sizeof(BITMAPINFOHEADER);info.bmiHeader.biWidth=request.capture.width;info.bmiHeader.biHeight=-request.capture.height;
 info.bmiHeader.biPlanes=1;info.bmiHeader.biBitCount=32;info.bmiHeader.biCompression=BI_RGB;
 request.dc=CreateCompatibleDC(screen);
 request.bitmap=CreateDIBSection(screen,&info,DIB_RGB_COLORS,reinterpret_cast<void**>(&request.pixels),nullptr,0);
 bool okay=false;
 if(request.dc&&request.bitmap&&request.pixels){
  request.previousBitmap=SelectObject(request.dc,request.bitmap);
  if(request.previousBitmap&&request.previousBitmap!=HGDI_ERROR)
   okay=BitBlt(request.dc,0,0,request.capture.width,request.capture.height,screen,request.capture.x,request.capture.y,SRCCOPY|CAPTUREBLT)&&GdiFlush();
 }
 ReleaseDC(nullptr,screen);if(okay)request.snapshotAt=now();return okay;
}
napi_value pick(napi_env env,napi_callback_info info){
 size_t count=2;napi_value args[2];HWND owner=nullptr;
 if(napi_get_cb_info(env,info,&count,args,nullptr,nullptr)!=napi_ok||count!=1||!readWindow(env,args[0],owner))return fail(env,"Color sampling requires the current process's native UI window");
 if(active)return fail(env,"The color sampler is already open");
 if(!IsWindowVisible(owner)||IsIconic(owner)||GetAncestor(GetForegroundWindow(),GA_ROOT)!=owner||GetCapture())return fail(env,"Open the active Mouse window before choosing a color");
 DpiScope dpi;if(!dpi.previous)return fail(env,"Physical screen coordinates are unavailable");
 std::shared_ptr<Request> request;
 try{request=std::make_shared<Request>();}catch(const std::bad_alloc&){return fail(env,"The color sampler could not allocate its request");}
 request->env=env;request->owner=owner;request->thread=GetCurrentThreadId();request->previousFocus=GetFocus();
 DwmFlush();if(!captureDesktop(*request))return fail(env,"The screen image could not be captured for color selection");
 if(!sample(*request))return fail(env,"The screen pointer is unavailable");
 napi_value promise,name;
 if(napi_create_promise(env,&request->deferred,&promise)!=napi_ok||napi_create_string_utf8(env,"MouseWindowsColorSampler",NAPI_AUTO_LENGTH,&name)!=napi_ok)return nullptr;
 auto* retained=new(std::nothrow) std::shared_ptr<Request>(request);if(!retained)return fail(env,"The color sampler could not retain its request");
 if(napi_create_threadsafe_function(env,nullptr,nullptr,name,1,1,retained,[](napi_env,void* data,void*){delete static_cast<std::shared_ptr<Request>*>(data);},request.get(),resultOnJS,&request->tsfn)!=napi_ok){delete retained;return nullptr;}
 request->serial=++requestedSerial;active=request;
 WNDCLASSEXW type{};type.cbSize=sizeof(type);type.lpfnWndProc=procedure;type.hInstance=GetModuleHandleW(nullptr);type.hCursor=LoadCursorW(nullptr,IDC_CROSS);type.lpszClassName=windowClass;
 if(!RegisterClassExW(&type)&&GetLastError()!=ERROR_CLASS_ALREADY_EXISTS){finish(request,true,"native-window-class-unavailable",true);return promise;}
 const auto& bounds=request->capture;
 request->window=CreateWindowExW(WS_EX_TOOLWINDOW|WS_EX_TOPMOST,windowClass,L"Mouse color sampler",WS_POPUP,bounds.x,bounds.y,bounds.width,bounds.height,owner,nullptr,type.hInstance,request.get());
 if(!request->window){finish(request,true,"native-window-unavailable",true);return promise;}
 const int fontSize=14*std::clamp(int(GetDpiForWindow(request->window))/96,1,3);
 request->font=CreateFontW(-fontSize,0,0,0,FW_NORMAL,FALSE,FALSE,FALSE,DEFAULT_CHARSET,OUT_DEFAULT_PRECIS,CLIP_DEFAULT_PRECIS,CLEARTYPE_QUALITY,DEFAULT_PITCH,L"Segoe UI");
 request->loupe=loupeAt(*request);ShowWindow(request->window,SW_SHOW);SetForegroundWindow(request->window);SetFocus(request->window);SetCapture(request->window);
 if(GetForegroundWindow()!=request->window||GetCapture()!=request->window){finish(request,true,"native-picker-focus-unavailable",true);return promise;}
 request->gesture.ready=true;request->presentedAt=now();InvalidateRect(request->window,nullptr,FALSE);UpdateWindow(request->window);return promise;
}
napi_value cancel(napi_env env,napi_callback_info info){
 size_t count=2;napi_value args[2];HWND owner=nullptr;
 if(napi_get_cb_info(env,info,&count,args,nullptr,nullptr)!=napi_ok||count!=1||!readWindow(env,args[0],owner,false))return fail(env,"Color cancellation requires an exact native window handle");
 const auto request=active;const bool matches=request&&request->owner==owner&&request->env==env&&request->thread==GetCurrentThreadId();
 if(matches)finish(request,true,"owner-lifecycle");napi_value value;napi_get_boolean(env,matches,&value);return value;
}
void cleanup(void* data){const auto request=active;if(request&&request->env==static_cast<napi_env>(data))finish(request,true,"environment-closed",false,true);}

bool probeAllowed(napi_env env){
 wchar_t ci[8]{},profile[32768]{};const DWORD length=GetEnvironmentVariableW(L"MOUSE_TEST_PROFILE",profile,32768);
 if(GetEnvironmentVariableW(L"CI",ci,8)!=4||std::wcscmp(ci,L"true")!=0||length<4||length>=32768||
    !((profile[0]>=L'A'&&profile[0]<=L'Z')||(profile[0]>=L'a'&&profile[0]<=L'z'))||profile[1]!=L':'||(profile[2]!=L'\\'&&profile[2]!=L'/'))return false;
 const DWORD attributes=GetFileAttributesW(profile);if(attributes==INVALID_FILE_ATTRIBUTES||!(attributes&FILE_ATTRIBUTE_DIRECTORY))return false;
 napi_value global,process,args;napi_get_global(env,&global);
 if(napi_get_named_property(env,global,"process",&process)!=napi_ok||napi_get_named_property(env,process,"argv",&args)!=napi_ok)return false;
 bool array=false;uint32_t count=0;if(napi_is_array(env,args,&array)!=napi_ok||!array||napi_get_array_length(env,args,&count)!=napi_ok||count>128)return false;
 for(uint32_t index=0;index<count;index++){
  napi_value arg;napi_valuetype type;size_t length=0;char text[128]{};
  if(napi_get_element(env,args,index,&arg)==napi_ok&&napi_typeof(env,arg,&type)==napi_ok&&type==napi_string&&
     napi_get_value_string_utf8(env,arg,nullptr,0,&length)==napi_ok&&length<sizeof(text)&&
     napi_get_value_string_utf8(env,arg,text,sizeof(text),&length)==napi_ok&&std::strcmp(text,"--mouse-windows-smoke")==0)return true;
 }
 return false;
}
void number(napi_env env,napi_value out,const char* key,double raw){napi_value value;napi_create_double(env,raw,&value);napi_set_named_property(env,out,key,value);}
void boolean(napi_env env,napi_value out,const char* key,bool raw){napi_value value;napi_get_boolean(env,raw,&value);napi_set_named_property(env,out,key,value);}
void string(napi_env env,napi_value out,const char* key,const std::string& raw){napi_value value;napi_create_string_utf8(env,raw.c_str(),raw.size(),&value);napi_set_named_property(env,out,key,value);}
void handle(napi_env env,napi_value out,const char* key,HWND raw){string(env,out,key,std::to_string(reinterpret_cast<uintptr_t>(raw)));}
void rectangle(napi_env env,napi_value out,const char* key,const RECT& raw){napi_value value;napi_create_object(env,&value);number(env,value,"x",raw.left);number(env,value,"y",raw.top);number(env,value,"width",raw.right-raw.left);number(env,value,"height",raw.bottom-raw.top);napi_set_named_property(env,out,key,value);}
napi_value probe(napi_env env,napi_callback_info info){
 size_t count=2;napi_value args[2];HWND owner=nullptr;
 if(!probeAllowed(env)||napi_get_cb_info(env,info,&count,args,nullptr,nullptr)!=napi_ok||count!=1||!readWindow(env,args[0],owner))return fail(env,"Native color sampler observation is owned Windows CI only");
 DpiScope dpi;if(!dpi.previous)return fail(env,"Physical sampler observation is unavailable");
 const auto request=active;const bool running=request&&request->owner==owner&&request->env==env;
 napi_value out,point;napi_create_object(env,&out);number(env,out,"schema",1);string(env,out,"source","Win32/GDI");string(env,out,"coordinateSpace","physical-screen-pixels");
 number(env,out,"pid",GetCurrentProcessId());number(env,out,"threadId",GetCurrentThreadId());number(env,out,"at",now());handle(env,out,"owner",owner);
 handle(env,out,"foreground",GetForegroundWindow());handle(env,out,"captureWindow",GetCapture());boolean(env,out,"active",running);number(env,out,"requestSerial",requestedSerial);
 RECT own{};if(!GetWindowRect(owner,&own))return fail(env,"Owned window bounds are unavailable");rectangle(env,out,"ownerBounds",own);
 HWND popup=running?request->window:completed.window;handle(env,out,"popup",popup);boolean(env,out,"popupExists",popup&&IsWindow(popup));boolean(env,out,"popupVisible",popup&&IsWindowVisible(popup));
 RECT popupBounds{};if(popup&&IsWindow(popup))GetWindowRect(popup,&popupBounds);rectangle(env,out,"popupBounds",popupBounds);
 RECT loupe{};if(running){loupe=request->loupe;OffsetRect(&loupe,request->capture.x,request->capture.y);}rectangle(env,out,"loupeBounds",loupe);
 boolean(env,out,"ready",running&&request->gesture.ready&&!request->finishing);number(env,out,"completedSerial",completed.serial);
 string(env,out,"disposition",completed.disposition);string(env,out,"reason",completed.reason);number(env,out,"completedAt",completed.completedAt);number(env,out,"settledAt",completed.settledAt);
 const auto& captured=running?request->capture:completed.capture;
 rectangle(env,out,"snapshotBounds",RECT{captured.x,captured.y,captured.x+captured.width,captured.y+captured.height});number(env,out,"snapshotBytes",double(captured.bytes));
 number(env,out,"snapshotAt",running?request->snapshotAt:completed.snapshotAt);number(env,out,"presentedAt",running?request->presentedAt:completed.presentedAt);
 number(env,out,"mouseDowns",running?request->downs:completed.downs);number(env,out,"mouseUps",running?request->ups:completed.ups);number(env,out,"escapeKeys",running?request->escapes:completed.escapes);number(env,out,"paints",running?request->paints:completed.paints);
 POINT cursor{};if(!GetPhysicalCursorPos(&cursor))return fail(env,"Native cursor observation is unavailable");napi_create_object(env,&point);number(env,point,"x",cursor.x);number(env,point,"y",cursor.y);napi_set_named_property(env,out,"pointer",point);
 const POINT selected=running?request->point:completed.point;napi_create_object(env,&point);number(env,point,"x",selected.x);number(env,point,"y",selected.y);napi_set_named_property(env,out,"samplePoint",point);
 string(env,out,"sampleHex",hex(running?request->color:completed.color));return out;
}
}

void installMouseColorSampler(napi_env env,napi_value exports){
 const napi_property_descriptor properties[]={
  {"pickColor",nullptr,pick,nullptr,nullptr,nullptr,napi_default,nullptr},
  {"cancelColorSampler",nullptr,cancel,nullptr,nullptr,nullptr,napi_default,nullptr},
  {"testColorSamplerState",nullptr,probe,nullptr,nullptr,nullptr,napi_default,nullptr}
 };
 napi_define_properties(env,exports,sizeof(properties)/sizeof(properties[0]),properties);
 napi_add_env_cleanup_hook(env,cleanup,env);
}
