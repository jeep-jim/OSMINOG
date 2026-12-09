#ifndef MOUSE_PASSIVE_WHEEL_OWNER_H
#define MOUSE_PASSIVE_WHEEL_OWNER_H
#include <cstdint>

// The Cocoa adapter supplies actual view/window/hit-test facts. This lease
// cannot claim a scroll: only the main process's accepted page owner may arm it.
struct MousePassiveWheelOwner {
 uint64_t gesture=0,ownerSerial=0,acceptedSerial=0;
 bool passive=false;
 void clear(){gesture=ownerSerial=acceptedSerial=0;passive=false;}
 bool arm(uint64_t expectedGesture,uint64_t expectedSerial,uint64_t expectedOwner,
          uint64_t actualGesture,uint64_t actualSerial,uint64_t actualOwner,
          bool focused,bool held,bool originalHit,bool attached,bool visible,bool inside){
  clear();
  if(!expectedGesture||!expectedOwner||expectedOwner>expectedSerial||expectedGesture!=actualGesture||expectedSerial!=actualSerial||expectedOwner!=actualOwner||!focused||!held||!originalHit||!attached||!visible||!inside)return false;
  gesture=actualGesture;ownerSerial=actualOwner;acceptedSerial=actualSerial;return true;
 }
 bool show(bool onlyPassive,uint64_t actualGesture,uint64_t actualOwner,bool focused,
           bool held,bool attached,bool visible,bool inside,bool distinctHit){
  if(!onlyPassive||!gesture||gesture!=actualGesture||ownerSerial!=actualOwner||!focused||!held||!attached||!visible||!inside||!distinctHit){clear();return false;}
  passive=true;return true;
 }
 bool changed(uint64_t actualGesture,uint64_t actualOwner,bool physicalChanged,
              bool focused,bool held,bool attached,bool visible,bool inside,bool exactPassiveHit){
  // End/cancel/begin/momentum must retain Chromium's original monitor chain.
  if(!held){clear();return false;}
  if(!physicalChanged)return false;
  if(!passive||!gesture||gesture!=actualGesture||ownerSerial!=actualOwner||!focused||!held||!attached||!visible||!inside||!exactPassiveHit){clear();return false;}
  return true;
 }
};
#endif
