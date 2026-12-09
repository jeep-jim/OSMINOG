#ifndef MOUSE_SAMPLER_ESCAPE_POLICY_H
#define MOUSE_SAMPLER_ESCAPE_POLICY_H
#include <array>
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>

// Fixed-size bookkeeping for the original Escape pair or selection click.
// The historical Escape API and its two-event semantics remain unchanged.
// The Cocoa adapter supplies public identity/permission facts and owns taps.
struct MouseSamplerEscapeRow {
 uint64_t order=0,timestamp=0,flags=0;int64_t sourcePid=0,targetPid=0;
 int type=0,keyCode=0;double at=0;
 bool callbackEntered=false,releaseQueued=false,releaseTurnReached=false,samplerActive=false;
 double screenX=0,screenY=0;uint64_t pressedMouseButtons=0;
 bool primaryDown=false,appActive=false,keyWindow=false,stateObserved=false;
};
struct MouseSamplerEscapePhase {
 uint64_t order=0;int phase=0;double at=0;
 uint64_t pressedMouseButtons=0;bool primaryDown=false,appActive=false,keyWindow=false;
};
struct MouseSamplerEscapePolicy {
 bool armed=false,expired=false,contextChanged=false,truncated=false,selectionClick=false;
 double pointX=0,pointY=0;
 uint64_t token=0,request=0,order=0;
 int64_t mousePid=0,helperPid=0;
 double started=0,expires=0;
 std::array<MouseSamplerEscapeRow,3> posts{};
 std::array<std::array<MouseSamplerEscapeRow,8>,2> events{};
 std::array<MouseSamplerEscapePhase,3> phases{};
 size_t postCount=0,phaseCount=0;
 std::array<size_t,2> eventCount{};
 uint32_t foreignSource=0,foreignTarget=0,taggedOtherKey=0,taggedOtherType=0,extraPost=0,overflow=0,pointMismatch=0;
 static void increment(uint32_t& value){if(value<65535)value++;}
 bool arm(uint64_t nextToken,uint64_t serial,int64_t own,int64_t helper,double uptime,bool click=false,double x=0,double y=0){
  *this={};
  if(!nextToken||!serial||own<=0||helper<=0||own==helper||!std::isfinite(uptime)||uptime<0||(click&&(!std::isfinite(x)||!std::isfinite(y))))return false;
  selectionClick=click;pointX=x;pointY=y;token=nextToken;request=serial;mousePid=own;helperPid=helper;started=uptime;expires=uptime+30000;armed=true;return true;
 }
 bool live(uint64_t serial,double uptime){
  if(!armed)return false;
  if(serial!=request){contextChanged=true;return false;}
  if(!std::isfinite(uptime)||uptime<started||uptime>expires){expired=true;return false;}
  return !expired&&!contextChanged;
 }
 uint64_t post(uint64_t serial,int type,int key,uint64_t flags,uint64_t timestamp,double at,double uptime){
  if(selectionClick||!live(serial,uptime)||key!=53)return 0;
  if(postCount>=2||type!=(postCount==0?10:11)){increment(extraPost);return 0;}
  if(!postCount)expires=std::min(expires,uptime+15000);
  posts[postCount++]={++order,timestamp,flags,0,0,type,key,at,false,false,false,true};return token;
 }
 uint64_t postClick(uint64_t serial,int type,double x,double y,uint64_t flags,uint64_t timestamp,double at,double uptime){
  if(!selectionClick||!live(serial,uptime))return 0;
  if(!std::isfinite(x)||!std::isfinite(y)||x!=pointX||y!=pointY){increment(pointMismatch);return 0;}
  const int expected[3]={5,1,2};
  if(postCount>=3||type!=expected[postCount]){increment(extraPost);return 0;}
  if(!postCount)expires=std::min(expires,uptime+15000);
  MouseSamplerEscapeRow row;row.order=++order;row.timestamp=timestamp;row.flags=flags;row.type=type;row.at=at;row.samplerActive=true;row.screenX=x;row.screenY=y;
  posts[postCount++]=row;return token;
 }
 bool observe(unsigned role,uint64_t serial,uint64_t observedToken,MouseSamplerEscapeRow row,double uptime){
  if(role>1||!live(serial,uptime)||observedToken!=token)return false;
  if(selectionClick){
   if(row.type!=5&&row.type!=1&&row.type!=2){increment(taggedOtherType);return false;}
   if(!std::isfinite(row.screenX)||!std::isfinite(row.screenY)||row.screenX!=pointX||row.screenY!=pointY){increment(pointMismatch);return false;}
  }else{
   if(row.type!=10&&row.type!=11){increment(taggedOtherType);return false;}
   if(row.keyCode!=53){increment(taggedOtherKey);return false;}
  }
  // An unset PID is retained verbatim. Positive out-of-scope identities yield
  // only a bounded refusal count, never another application's event record.
  if(row.sourcePid>0&&row.sourcePid!=mousePid){increment(foreignSource);return false;}
  if(row.targetPid>0&&row.targetPid!=mousePid&&row.targetPid!=helperPid){increment(foreignTarget);return false;}
  if(eventCount[role]>=events[role].size()){truncated=true;increment(overflow);return false;}
  row.order=++order;events[role][eventCount[role]++]=row;return true;
 }
 void phase(uint64_t serial,int phase,double at,double uptime,uint64_t pressed=0,bool down=false,bool active=false,bool key=false){
  if(!live(serial,uptime)||phase<0||phase>2)return;
  if(phaseCount>=phases.size()){truncated=true;increment(overflow);return;}
  phases[phaseCount++]={++order,phase,at,pressed,down,active,key};
 }
 const char* classification(unsigned role,const MouseSamplerEscapeRow& row)const{
  if(role>1)return "refused";
  if(row.sourcePid<=0||row.targetPid<=0)return "unknown-pid";
  if(row.sourcePid!=mousePid||row.targetPid!=(role==0?mousePid:helperPid))return "mismatched-pid";
  const size_t index=selectionClick?(row.type==5?0:row.type==1?1:row.type==2?2:3):(row.type==10?0:1);
  if(index>=postCount||row.type!=posts[index].type||row.timestamp!=posts[index].timestamp||row.flags!=posts[index].flags)return "original-fields-differ";
  return "observed-bound-route";
 }
};
#endif
