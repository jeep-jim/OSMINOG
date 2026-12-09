#ifndef MOUSE_SAMPLER_ESCAPE_POLICY_H
#define MOUSE_SAMPLER_ESCAPE_POLICY_H
#include <array>
#include <algorithm>
#include <cmath>
#include <cstddef>
#include <cstdint>

// Fixed-size bookkeeping for two already-created, original Escape events.
// The Cocoa adapter supplies public identity/permission facts and owns taps.
struct MouseSamplerEscapeRow {
 uint64_t order=0,timestamp=0,flags=0;int64_t sourcePid=0,targetPid=0;
 int type=0,keyCode=0;double at=0;
 bool callbackEntered=false,releaseQueued=false,releaseTurnReached=false,samplerActive=false;
};
struct MouseSamplerEscapePhase {uint64_t order=0;int phase=0;double at=0;};
struct MouseSamplerEscapePolicy {
 bool armed=false,expired=false,contextChanged=false,truncated=false;
 uint64_t token=0,request=0,order=0;
 int64_t mousePid=0,helperPid=0;
 double started=0,expires=0;
 std::array<MouseSamplerEscapeRow,2> posts{};
 std::array<std::array<MouseSamplerEscapeRow,8>,2> events{};
 std::array<MouseSamplerEscapePhase,3> phases{};
 size_t postCount=0,phaseCount=0;
 std::array<size_t,2> eventCount{};
 uint32_t foreignSource=0,foreignTarget=0,taggedOtherKey=0,taggedOtherType=0,extraPost=0,overflow=0;
 static void increment(uint32_t& value){if(value<65535)value++;}
 bool arm(uint64_t nextToken,uint64_t serial,int64_t own,int64_t helper,double uptime){
  *this={};
  if(!nextToken||!serial||own<=0||helper<=0||own==helper||!std::isfinite(uptime)||uptime<0)return false;
  token=nextToken;request=serial;mousePid=own;helperPid=helper;started=uptime;expires=uptime+30000;armed=true;return true;
 }
 bool live(uint64_t serial,double uptime){
  if(!armed)return false;
  if(serial!=request){contextChanged=true;return false;}
  if(!std::isfinite(uptime)||uptime<started||uptime>expires){expired=true;return false;}
  return !expired&&!contextChanged;
 }
 uint64_t post(uint64_t serial,int type,int key,uint64_t flags,uint64_t timestamp,double at,double uptime){
  if(!live(serial,uptime)||key!=53)return 0;
  if(postCount>=2||type!=(postCount==0?10:11)){increment(extraPost);return 0;}
  if(!postCount)expires=std::min(expires,uptime+15000);
  posts[postCount++]={++order,timestamp,flags,0,0,type,key,at,false,false,false,true};return token;
 }
 bool observe(unsigned role,uint64_t serial,uint64_t observedToken,MouseSamplerEscapeRow row,double uptime){
  if(role>1||!live(serial,uptime)||observedToken!=token)return false;
  if(row.type!=10&&row.type!=11){increment(taggedOtherType);return false;}
  if(row.keyCode!=53){increment(taggedOtherKey);return false;}
  // An unset PID is retained verbatim. Positive out-of-scope identities yield
  // only a bounded refusal count, never another application's event record.
  if(row.sourcePid>0&&row.sourcePid!=mousePid){increment(foreignSource);return false;}
  if(row.targetPid>0&&row.targetPid!=mousePid&&row.targetPid!=helperPid){increment(foreignTarget);return false;}
  if(eventCount[role]>=events[role].size()){truncated=true;increment(overflow);return false;}
  row.order=++order;events[role][eventCount[role]++]=row;return true;
 }
 void phase(uint64_t serial,int phase,double at,double uptime){
  if(!live(serial,uptime)||phase<0||phase>2)return;
  if(phaseCount>=phases.size()){truncated=true;increment(overflow);return;}
  phases[phaseCount++]={++order,phase,at};
 }
 const char* classification(unsigned role,const MouseSamplerEscapeRow& row)const{
  if(role>1)return "refused";
  if(row.sourcePid<=0||row.targetPid<=0)return "unknown-pid";
  if(row.sourcePid!=mousePid||row.targetPid!=(role==0?mousePid:helperPid))return "mismatched-pid";
  const size_t index=row.type==10?0:1;
  if(index>=postCount||row.type!=posts[index].type||row.timestamp!=posts[index].timestamp||row.flags!=posts[index].flags)return "original-fields-differ";
  return "observed-bound-route";
 }
};
#endif
