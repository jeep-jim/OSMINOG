'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');

// Run the actual portable testKey body against an event-call ledger. This
// checks native allocation/post/release behavior, not actual AppKit delivery.
test('Mac fixture command keys post one guarded pair and release flags, without altering legacy keys',
  {skip: process.platform === 'win32'}, () => {
  const source = fs.readFileSync(path.join(__dirname, 'mouse-native-menu.mm'), 'utf8');
  const body = source.match(/static napi_value testKey\(napi_env e,napi_callback_info info\)\{[\s\S]*?\n\}/)?.[0];
  assert.ok(body);assert.match(body, /^static[^\n]+\n if\(!nativeInputProbeAllowed\(\)\)/);
  const observer=fs.readFileSync(path.join(__dirname,'mouse-native/test-sampler-escape-observer.h'),'utf8');
  const marker=observer.match(/static void markMouseSamplerEscapePost\(CGEventRef event\)\{[\s\S]*?\n\}/)?.[0];assert.ok(marker);
  const callback=observer.match(/static CGEventRef observeMouseSamplerEscape\([^\n]+\)\{[\s\S]*?\n\}/)?.[0];assert.ok(callback);
  const cleanup=observer.match(/static void clearMouseSamplerEscape\(const char\* reason\)\{[\s\S]*?\n\}/)?.[0];assert.ok(cleanup);
  assert.match(fs.readFileSync(path.join(__dirname,'mouse-native/test-escape-observer.h'),'utf8'),/static void markMouseEscapePost\(CGEventRef event\)\{\n markMouseSamplerEscapePost\(event\);/);
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse647-native-key-'));
  const file = path.join(directory, 'test.cc'), binary = path.join(directory, 'test');
  const model = String.raw`
#include <cassert>
#include <cstring>
#include <string>
#include <stdexcept>
#include <vector>
#include <utility>
#include <algorithm>
#include "sampler-escape-policy.h"
struct Value {std::string text; bool flag=false;};
using napi_env=void*;using napi_callback_info=void*;using napi_value=Value*;
using CGKeyCode=unsigned short;using CGEventFlags=unsigned long long;
struct Event {CGKeyCode code;bool down;uint64_t timestamp;CGEventFlags flags=~0ULL;int64_t tag=222,sourcePid=123,targetPid=0;double x=88,y=193;};
using CGEventRef=Event*;constexpr int napi_ok=0,kCGHIDEventTap=0;
using CGEventTapProxy=void*;using CGEventType=int;constexpr int kCGEventTapDisabledByTimeout=1000,kCGEventTapDisabledByUserInput=1001;
constexpr int kCGKeyboardEventKeycode=1,kCGEventSourceUserData=2,kCGEventSourceUnixProcessID=3,kCGEventTargetUnixProcessID=4;
constexpr CGEventFlags kCGEventFlagMaskCommand=1ULL<<20,kCGEventFlagMaskControl=1ULL<<18;
MouseSamplerEscapePolicy mouseSamplerEscape;uint64_t mouseColorSamplerRequestSerial=2;double clockAt=1700000000000,uptime=100;
struct Lifetime {bool callbackEntered=false,releaseQueued=false,releaseTurnReached=false;} mouseColorSamplerLifetime;
bool mouseColorSamplerActive=true;
// Scalar platform collaborators for the actual passive callback below. These
// model Apple property reads and never claim native delivery or button state.
struct CGPoint {double x,y;};
struct EventState {uint64_t pressedMouseButtons=0;} NSEvent;
struct AppState {bool active=true;} NSApp;
struct WindowState {bool present=true,keyWindow=true;explicit operator bool()const{return present;}} mouseWindow;
constexpr int kCGEventSourceStateCombinedSessionState=0,kCGMouseButtonLeft=0;
bool primaryButton=false;int buttonStateReads=0,locationReads=0,keyReads=0;
CGPoint CGEventGetLocation(CGEventRef event){locationReads++;return {event->x,event->y};}
bool CGEventSourceButtonState(int source,int button){assert(source==kCGEventSourceStateCombinedSessionState&&button==kCGMouseButtonLeft);buttonStateReads++;return primaryButton;}
struct Port {bool enabled=true;};struct RunLoopSource {};using CFMachPortRef=Port*;using CFRunLoopSourceRef=RunLoopSource*;
struct MouseSamplerEscapeTap {unsigned role=0;int pid=0;CFMachPortRef tap=nullptr;CFRunLoopSourceRef source=nullptr;bool created=false,enabledAtStart=false,enabledAtStop=false,disabledTimeout=false,disabledUserInput=false;};
MouseSamplerEscapeTap mouseSamplerEscapeTaps[2];bool mouseSamplerEscapeBegun=false,mouseSamplerEscapeStopped=true;const char* mouseSamplerEscapeStopReason="not-started";double mouseSamplerEscapeStoppedAt=0;
int removes=0,invalidates=0,portReleases=0,sourceReleases=0,sensitiveReads=0;constexpr int kCFRunLoopCommonModes=1;
int CFRunLoopGetMain(){return 10;}bool CGEventTapIsEnabled(CFMachPortRef tap){return tap->enabled;}
void CFRunLoopRemoveSource(int loop,CFRunLoopSourceRef source,int mode){assert(loop==10&&source&&mode==1);removes++;}
void CFMachPortInvalidate(CFMachPortRef tap){assert(tap);invalidates++;}
void CFRelease(CFMachPortRef tap){assert(tap);portReleases++;delete tap;}
void CFRelease(CFRunLoopSourceRef source){assert(source);sourceReleases++;delete source;}
static void clearMouseSamplerEscape(const char* reason);
void expireMouseSamplerEscape(){if(mouseSamplerEscape.armed&&!mouseSamplerEscape.live(mouseColorSamplerRequestSerial,uptime))clearMouseSamplerEscape("capture-bound-expired");}
double samplerEscapeWallTime(){return clockAt;}double samplerEscapeUptime(){return uptime;}
int CGEventGetType(CGEventRef event){return event->down?10:11;}
uint64_t CGEventGetTimestamp(CGEventRef event){return event->timestamp;}
uint64_t CGEventGetFlags(CGEventRef event){return event->flags;}
int64_t CGEventGetIntegerValueField(CGEventRef event,int field){if(field!=kCGEventSourceUserData)sensitiveReads++;if(field==kCGKeyboardEventKeycode)keyReads++;switch(field){case kCGKeyboardEventKeycode:return event->code;case kCGEventSourceUserData:return event->tag;case kCGEventSourceUnixProcessID:return event->sourcePid;case kCGEventTargetUnixProcessID:return event->targetPid;default:assert(false);return 0;}}
void CGEventSetIntegerValueField(CGEventRef event,int field,int64_t value){assert(field==kCGEventSourceUserData);event->tag=value;}
static void markMouseSamplerEscapePost(CGEventRef event);
Value argument,answer;bool allowed=true,postAccess=true;size_t argc=1;
int argumentReads=0,creates=0,releases=0,failCreate=0,observations=0;std::vector<Event> posts;
std::vector<CGEventRef> originals;
bool nativeInputProbeAllowed(){return allowed;}
void napi_throw_error(napi_env,void*,const char* message){throw std::runtime_error(message);}
void napi_get_cb_info(napi_env,napi_callback_info,size_t* n,napi_value* args,void*,void*){++argumentReads;*n=argc;args[0]=&argument;}
int napi_get_value_string_utf8(napi_env,napi_value value,char* buffer,size_t maximum,size_t* size){*size=value->text.size();size_t copy=std::min(*size,maximum-1);std::memcpy(buffer,value->text.data(),copy);buffer[copy]=0;return napi_ok;}
void napi_get_boolean(napi_env,bool value,napi_value* out){answer.flag=value;*out=&answer;}
CGEventRef CGEventCreateKeyboardEvent(void* source,CGKeyCode code,bool down){assert(!source);++creates;if(creates==failCreate)return nullptr;auto* event=new Event{code,down,10000000000000000ULL+creates};originals.push_back(event);return event;}
void CGEventSetFlags(CGEventRef event,CGEventFlags flags){event->flags=flags;}
void markMouseEscapePost(CGEventRef event){assert(event);++observations;markMouseSamplerEscapePost(event);}
void CGEventPost(int tap,CGEventRef event){assert(tap==kCGHIDEventTap&&creates==2&&event==originals[posts.size()]);posts.push_back(*event);}
void CFRelease(CGEventRef event){assert(event);++releases;delete event;}
bool CGPreflightPostEventAccess(){return postAccess;}
`;
  const checks = String.raw`
void reset(const std::string& key){argument.text=key;allowed=postAccess=true;argc=1;argumentReads=creates=releases=failCreate=observations=0;posts.clear();originals.clear();mouseSamplerEscape={};mouseColorSamplerRequestSerial=2;uptime=100;}
void rejects(const char* expected){bool failed=false;try{testKey(nullptr,nullptr);}catch(const std::runtime_error& error){failed=std::string(error.what()).find(expected)!=std::string::npos;}assert(failed);}
int main(){
 reset("CAPTURE");assert(testKey(nullptr,nullptr)->flag);assert(posts.size()==2&&releases==2&&posts[0].code==0&&posts[0].down&&posts[0].flags==kCGEventFlagMaskControl&&!posts[1].down&&posts[1].flags==0);
 for(const auto& entry:std::vector<std::pair<std::string,CGKeyCode>>{{"SELECT_ALL",0},{"PASTE",9},{"SAVE",1},{"FIND",3},{"NEW_TAB",17}}){
  reset(entry.first);assert(testKey(nullptr,nullptr)->flag);assert(posts.size()==2&&releases==2&&observations==2);
  assert(posts[0].code==entry.second&&posts[0].down&&posts[0].flags==kCGEventFlagMaskCommand);
  assert(posts[1].code==entry.second&&!posts[1].down&&posts[1].flags==0);
 }
 for(const auto& entry:std::vector<std::pair<std::string,CGKeyCode>>{{"HOME",115},{"END",119},{"LEFT",123},{"RIGHT",124},{"DOWN",125},{"UP",126},{"ENTER",36},{"ESC",53}}){
  reset(entry.first);assert(testKey(nullptr,nullptr)->flag);assert(posts.size()==2&&releases==2);
  assert(posts[0].code==entry.second&&posts[0].down&&posts[0].flags==0);
  assert(posts[1].code==entry.second&&!posts[1].down&&posts[1].flags==0);
 }
 for(const auto& key:std::vector<std::string>{"BACKSPACE","A","CTRL+A","SELECT_ALL;","select_all","PASTE;","paste","SAVE=1","find"}){reset(key);rejects("Unsupported native menu key");assert(creates==0&&posts.empty());}
 for(const auto& key:std::vector<std::string>{"",std::string(40,'A')}){reset(key);rejects("Invalid native menu key");assert(creates==0&&posts.empty());}
 reset("SELECT_ALL");argc=0;rejects("Invalid native menu key");assert(creates==0&&posts.empty());
 reset("SELECT_ALL");allowed=false;rejects("CI smoke-only");assert(argumentReads==0&&creates==0&&posts.empty());
 for(int failed: {1,2}){reset("SELECT_ALL");failCreate=failed;rejects("Native key event unavailable");assert(creates==2&&releases==1&&posts.empty());}
 reset("SELECT_ALL");postAccess=false;assert(!testKey(nullptr,nullptr)->flag);assert(posts.size()==2&&releases==2&&posts.back().flags==0);
 // The actual marker sees the same original objects and preserves all fields
 // except the documented user-data correlation tag. No timestamp truncation.
 const uint64_t token=0x4d53450000000001ULL;
 reset("ESC");assert(mouseSamplerEscape.arm(token,2,123,456,uptime));assert(testKey(nullptr,nullptr)->flag);
 assert(creates==2&&releases==2&&observations==2&&posts.size()==2&&mouseSamplerEscape.postCount==2);
 for(size_t i=0;i<2;i++){assert(posts[i].tag==static_cast<int64_t>(token)&&posts[i].timestamp==10000000000000001ULL+i&&posts[i].flags==0&&posts[i].code==53&&posts[i].down==(i==0));assert(posts[i].sourcePid==123&&posts[i].targetPid==0);assert(mouseSamplerEscape.posts[i].timestamp==posts[i].timestamp);}
 assert(mouseSamplerEscape.expires==15100);
 MouseSamplerEscapePolicy recorded=mouseSamplerEscape;
 for(const auto& key:{"SELECT_ALL","ENTER"}){reset(key);assert(mouseSamplerEscape.arm(token,2,123,456,uptime));testKey(nullptr,nullptr);assert(mouseSamplerEscape.postCount==0&&posts[0].tag==222&&posts[1].tag==222);}
 reset("ESC");mouseSamplerEscape=recorded;testKey(nullptr,nullptr);assert(mouseSamplerEscape.postCount==2&&mouseSamplerEscape.extraPost==2&&posts[0].tag==222&&posts[1].tag==222);
 reset("ESC");assert(mouseSamplerEscape.arm(token,2,123,456,uptime));mouseColorSamplerRequestSerial=3;testKey(nullptr,nullptr);assert(mouseSamplerEscape.contextChanged&&mouseSamplerEscape.postCount==0&&posts[0].tag==222);
 reset("ESC");assert(mouseSamplerEscape.arm(token,2,123,456,uptime));uptime=30101;testKey(nullptr,nullptr);assert(mouseSamplerEscape.expired&&posts[0].tag==222);
 // Exact token/type/key/request only. Unset raw PID fields remain raw rows;
 // other allowlisted targets remain mismatches, not delivery confirmations.
 auto row=recorded.posts[0];row.sourcePid=123;row.targetPid=456;row.at=clockAt+1;
 assert(recorded.observe(1,2,token,row,101));assert(std::string(recorded.classification(1,recorded.events[1][0]))=="observed-bound-route");
 row.sourcePid=0;row.targetPid=0;assert(recorded.observe(1,2,token,row,102));assert(recorded.events[1][1].sourcePid==0&&recorded.events[1][1].targetPid==0);assert(std::string(recorded.classification(1,recorded.events[1][1]))=="unknown-pid");
 row.sourcePid=-1;row.targetPid=456;assert(recorded.observe(1,2,token,row,103));assert(recorded.events[1][2].sourcePid==-1&&std::string(recorded.classification(1,row))=="unknown-pid");
 row.sourcePid=123;row.targetPid=123;assert(recorded.observe(1,2,token,row,104));assert(std::string(recorded.classification(1,row))=="mismatched-pid");
 row.targetPid=456;row.timestamp++;assert(recorded.observe(1,2,token,row,105));assert(std::string(recorded.classification(1,row))=="original-fields-differ");row.timestamp--;
 row.flags=1;assert(recorded.observe(1,2,token,row,106));assert(std::string(recorded.classification(1,row))=="original-fields-differ");row.flags=0;
 row.sourcePid=456;assert(!recorded.observe(1,2,token,row,107)&&recorded.foreignSource==1);row.sourcePid=123;
 row.targetPid=789;assert(!recorded.observe(1,2,token,row,108)&&recorded.foreignTarget==1);row.targetPid=456;
 const auto count=recorded.eventCount[1];assert(!recorded.observe(1,2,token+1,row,109)&&recorded.eventCount[1]==count);
 row.keyCode=36;assert(!recorded.observe(1,2,token,row,110)&&recorded.taggedOtherKey==1);row.keyCode=53;
 row.type=12;assert(!recorded.observe(1,2,token,row,111)&&recorded.taggedOtherType==1);row.type=10;
 assert(recorded.observe(1,2,token,row,112)&&recorded.observe(1,2,token,row,113));assert(!recorded.observe(1,2,token,row,114)&&recorded.truncated&&recorded.overflow==1&&recorded.eventCount[1]==8);
 for(int i=0;i<70000;i++){row.sourcePid=789;recorded.observe(0,2,token,row,115);}assert(recorded.foreignSource==65535&&recorded.eventCount[0]==0);row.sourcePid=123;
 recorded.phase(2,0,clockAt+2,116);recorded.phase(2,1,clockAt+3,117);recorded.phase(2,2,clockAt+4,118);assert(recorded.phaseCount==3&&recorded.phases[0].order<recorded.phases[2].order);
 assert(!recorded.observe(0,2,token,row,15101)&&recorded.expired);
 for(const auto invalid:{0,123}){MouseSamplerEscapePolicy p;assert(!p.arm(token,2,123,invalid,100));}
 // Run the real listen-only callback and cleanup bodies. Disabled callbacks
 // never inspect key data or re-enable a tap; every callback returns its input.
 reset("ESC");assert(mouseSamplerEscape.arm(token,2,123,456,uptime));testKey(nullptr,nullptr);
 mouseSamplerEscapeBegun=true;mouseSamplerEscapeStopped=false;mouseSamplerEscapeTaps[0]={};mouseSamplerEscapeTaps[1]={};
 for(unsigned i=0;i<2;i++){auto& tap=mouseSamplerEscapeTaps[i];tap.role=i;tap.pid=i?456:123;tap.tap=new Port;tap.source=new RunLoopSource;tap.created=tap.enabledAtStart=true;}
 Event event=posts[0];event.targetPid=456;const int before=sensitiveReads,beforeButtons=buttonStateReads,beforeLocation=locationReads;
 event.tag=222;assert(observeMouseSamplerEscape(nullptr,10,&event,&mouseSamplerEscapeTaps[1])==&event);assert(sensitiveReads==before&&mouseSamplerEscape.eventCount[1]==0);
 assert(buttonStateReads==beforeButtons&&locationReads==beforeLocation);
 NSEvent.pressedMouseButtons=1;primaryButton=true;mouseWindow.keyWindow=false;
 event.tag=static_cast<int64_t>(token);event.sourcePid=0;event.targetPid=0;assert(observeMouseSamplerEscape(nullptr,10,&event,&mouseSamplerEscapeTaps[1])==&event);
 assert(mouseSamplerEscape.eventCount[1]==1&&mouseSamplerEscape.events[1][0].sourcePid==0&&mouseSamplerEscape.events[1][0].targetPid==0);
 const auto observed=mouseSamplerEscape.events[1][0];assert(observed.stateObserved&&observed.pressedMouseButtons==1&&observed.primaryDown&&observed.appActive&&!observed.keyWindow);
 mouseSamplerEscapeTaps[1].tap->enabled=false;const int beforeDisabled=sensitiveReads;
 assert(observeMouseSamplerEscape(nullptr,kCGEventTapDisabledByTimeout,&event,&mouseSamplerEscapeTaps[1])==&event);assert(mouseSamplerEscapeTaps[1].disabledTimeout&&sensitiveReads==beforeDisabled);
 assert(observeMouseSamplerEscape(nullptr,kCGEventTapDisabledByUserInput,nullptr,&mouseSamplerEscapeTaps[1])==nullptr);assert(mouseSamplerEscapeTaps[1].disabledUserInput&&sensitiveReads==beforeDisabled);
 clearMouseSamplerEscape("end");assert(mouseSamplerEscapeStopped&&!mouseSamplerEscape.armed&&std::string(mouseSamplerEscapeStopReason)=="end"&&mouseSamplerEscapeStoppedAt==clockAt);
 assert(removes==2&&invalidates==2&&portReleases==2&&sourceReleases==2&&mouseSamplerEscapeTaps[0].enabledAtStop&&!mouseSamplerEscapeTaps[1].enabledAtStop);
 for(const auto& tap:mouseSamplerEscapeTaps){assert(!tap.tap&&!tap.source);}
 clearMouseSamplerEscape("again");assert(removes==2&&portReleases==2&&std::string(mouseSamplerEscapeStopReason)=="end");
 mouseSamplerEscapeStopped=false;mouseSamplerEscapeTaps[0].tap=new Port;clearMouseSamplerEscape("unavailable");assert(removes==2&&invalidates==3&&portReleases==3&&sourceReleases==2&&mouseSamplerEscapeStopped);
 // The same actual callback reads selection coordinates only after the tag,
 // never a keyboard field in click mode, and returns the original CGEvent.
 reset("ESC");assert(mouseSamplerEscape.arm(token,2,123,456,uptime,true,88,193));
 mouseSamplerEscapeBegun=true;mouseSamplerEscapeStopped=false;NSEvent.pressedMouseButtons=0;primaryButton=false;NSApp.active=false;mouseWindow.keyWindow=false;
 Event selected{};selected.tag=222;selected.sourcePid=123;selected.targetPid=456;selected.x=88;selected.y=193;
 const int clicksBefore=locationReads,keysBefore=keyReads,buttonsBefore=buttonStateReads;
 assert(observeMouseSamplerEscape(nullptr,1,&selected,&mouseSamplerEscapeTaps[1])==&selected);
 assert(locationReads==clicksBefore&&keyReads==keysBefore&&buttonStateReads==buttonsBefore);
 selected.tag=static_cast<int64_t>(token);
 assert(observeMouseSamplerEscape(nullptr,1,&selected,&mouseSamplerEscapeTaps[1])==&selected);
 assert(locationReads==clicksBefore+1&&keyReads==keysBefore&&mouseSamplerEscape.eventCount[1]==1);
 const auto selection=mouseSamplerEscape.events[1][0];assert(selection.screenX==88&&selection.screenY==193&&selection.stateObserved&&!selection.primaryDown&&!selection.appActive&&!selection.keyWindow);
 selected.x++;assert(observeMouseSamplerEscape(nullptr,1,&selected,&mouseSamplerEscapeTaps[1])==&selected);
 assert(mouseSamplerEscape.eventCount[1]==1&&mouseSamplerEscape.pointMismatch==1);
 clearMouseSamplerEscape("end");
}
`;
  try {
    fs.writeFileSync(file, model + cleanup + callback + marker + body + checks);
    cp.execFileSync('c++', ['-std=c++17', '-Wall', '-Wextra', '-Werror', '-I',path.join(__dirname,'mouse-native'),file, '-o', binary], {stdio: 'pipe', timeout: 30000});
    cp.execFileSync(binary, [], {stdio: 'pipe', timeout: 5000});
  } finally {fs.rmSync(directory, {recursive: true, force: true});}
});
