#pragma once
#include <array>
#include <cstdint>
#include "capture-priority-policy.h"

// Bounded numeric CI evidence only. This class neither decides input delivery
// nor owns an event/handler. Its lifetime is one explicitly armed menu case.
namespace mouse_capture_observation {
constexpr std::size_t limit=16;
constexpr double budgetMS=20000;
enum class Stop { none, ended, expired, ownerChanged, menuChanged, disposed };
enum class Reason { nativeGuard, noTrackedMenu, outsidePolicy, inactive, noMenu,
 notReady, pending, disabled, modifiers, repeat, unpairedRelease, noMatch,
 consumed, shortcut, button, queued, queueFailed };
struct Row {
 double at=0,timestamp=0;
 uint64_t mask=0,flags=0,requestSerial=0;
 int type=0,key=-1,subtype=0,mode=0,decision=-1,queueStatus=0;
 int64_t eventWindow=0;
 bool dequeue=false,nilWindow=false,repeat=false,captureBusy=false,deliveryReady=false;
 bool active=false,menu=false,ready=false,shortcutEnabled=false;
 unsigned before=0,after=0;
 bool carbonAvailable=false,hotKeyIDRead=false;
 uint32_t carbonClass=0,carbonKind=0,hotKeySignature=0,hotKeyID=0;
 int32_t hotKeyStatus=0;
 Reason reason=Reason::nativeGuard;
};
inline unsigned heldBits(const mouse_capture_priority::Held& value){
 return (value.button?1u:0u)|(value.key?2u:0u)|(value.pending?4u:0u);
}
inline Reason policyReason(mouse_capture_priority::Decision result,
 const mouse_capture_priority::Event& event,const mouse_capture_priority::Scope& scope,
 const mouse_capture_priority::Held& before){
 using namespace mouse_capture_priority;
 if(result==Decision::consume)return Reason::consumed;
 if(result==Decision::shortcut)return Reason::shortcut;
 if(result==Decision::button)return Reason::button;
 if(!scope.active)return Reason::inactive;
 if(!scope.menu)return Reason::noMenu;
 if(!scope.ready)return Reason::notReady;
 if(before.pending)return Reason::pending;
 if(event.kind==Kind::keyUp)return Reason::unpairedRelease;
 if(event.kind==Kind::keyDown&&event.key==scope.shortcutKey){
  if(event.modifiers!=control)return Reason::modifiers;
  if(!scope.shortcutEnabled)return Reason::disabled;
  if(event.repeat)return Reason::repeat;
 }
 return Reason::noMatch;
}
class Recorder {
 public:
 bool active=false;
 uint64_t token=0,returns=0,irrelevant=0,foreignWindow=0,omitted=0,errors=0;
 int64_t pid=0,window=0;
 double startedAt=0,deadlineAt=0,menuBeganAt=0,stoppedAt=0;
 Stop stop=Stop::none;
 std::size_t count=0;
 std::array<Row,limit> rows{};
 bool begin(uint64_t next,int64_t process,int64_t owner,double epoch,double at){
  if(active||next==0||process<=1||owner<=0||!std::isfinite(at)||!std::isfinite(epoch)||epoch<=0||at<epoch)return false;
  *this=Recorder{};active=true;token=next;pid=process;window=owner;menuBeganAt=epoch;startedAt=at;deadlineAt=at+budgetMS;return true;
 }
 void end(Stop reason,double at){if(active){active=false;stop=reason;stoppedAt=at;}}
 bool ownsToken(double value) const {
  return std::isfinite(value)&&value>0&&value<=9007199254740991.0&&std::floor(value)==value&&token==static_cast<uint64_t>(value);
 }
 bool checkOwnershipInterval(int64_t process,int64_t owner,double epoch,bool owned,double at){
  if(!active)return false;
  if(!std::isfinite(at)||at<startedAt||at>=deadlineAt){end(Stop::expired,at);return false;}
  if(!owned||process!=pid||owner!=window){end(Stop::ownerChanged,at);return false;}
  if(epoch!=menuBeganAt){end(Stop::menuChanged,at);return false;}
  return true;
 }
 void append(uint64_t sourceToken,const Row& row){
  if(!active||sourceToken!=token||!std::isfinite(row.at)||row.at<startedAt||row.at>=deadlineAt)return;
  if(count<limit)rows[count++]=row;else omitted++;
 }
};
inline const char* reasonName(Reason reason){
 switch(reason){
  case Reason::nativeGuard:return "native-guard";case Reason::noTrackedMenu:return "no-tracked-menu-or-held-pair";
  case Reason::outsidePolicy:return "event-type-outside-policy";case Reason::inactive:return "policy-inactive-owner";
  case Reason::noMenu:return "policy-no-menu";case Reason::notReady:return "policy-not-ready";
  case Reason::pending:return "policy-pending";case Reason::disabled:return "policy-shortcut-disabled";
  case Reason::modifiers:return "policy-modifiers";case Reason::repeat:return "policy-repeat";
  case Reason::unpairedRelease:return "policy-unpaired-release";case Reason::noMatch:return "policy-no-match";
  case Reason::consumed:return "policy-consumed-pair";case Reason::shortcut:return "policy-shortcut";
  case Reason::button:return "policy-button";case Reason::queued:return "native-request-enqueued";
  case Reason::queueFailed:return "native-request-enqueue-failed";
 }
 return "unknown";
}
inline const char* stopName(Stop reason){
 switch(reason){case Stop::none:return "active";case Stop::ended:return "ended";case Stop::expired:return "expired";
  case Stop::ownerChanged:return "owner-changed";case Stop::menuChanged:return "menu-changed";case Stop::disposed:return "disposed";}
 return "unknown";
}
}
