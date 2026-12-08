#pragma once
#include <cmath>

// Only decisions at Mouse's own UI-thread queue/menu dispatch boundary.
// The Win32 adapter supplies ownership, current menu, hit testing and key state.
namespace mouse_windows_capture {
enum class Kind { other, leftDown, leftUp, leftDrag, pointerAction, keyDown, keyUp, hotkey };
enum class Action { pass, consume, button, shortcut, deferAlt };
constexpr unsigned control=1, alt=2, shift=4, meta=8;
constexpr unsigned keyAlt=0x12, keyControl=0x11, keyS=0x53;
struct Rect {double x=0,y=0,width=0,height=0,viewportWidth=0,viewportHeight=0;};
struct Event {Kind kind=Kind::other;unsigned key=0,modifiers=0;bool repeat=false;double x=0,y=0;};
struct Scope {bool active=false,menu=false,ready=false,shortcutEnabled=false,buttonUncovered=false;double width=0,height=0;};
struct Held {bool button=false,key=false,pending=false,altDeferred=false,altConsumed=false;};
struct Decision {Action action=Action::pass;bool replayAlt=false;};
inline void loseOwnership(Held& held){
 // The matching physical releases may now go to another application. Do not
 // retain pairs that could consume a later unrelated Mouse input on return.
 const bool pending=held.pending;held={};held.pending=pending;
}
inline bool valid(const Rect& r){
 return std::isfinite(r.x)&&std::isfinite(r.y)&&std::isfinite(r.width)&&std::isfinite(r.height)&&std::isfinite(r.viewportWidth)&&std::isfinite(r.viewportHeight)
  &&r.x>=0&&r.y>=0&&r.width>=4&&r.height>=4&&r.width<=160&&r.height<=160
  &&r.viewportWidth>=100&&r.viewportHeight>=100&&r.x+r.width<=r.viewportWidth+1&&r.y+r.height<=r.viewportHeight+1&&r.y>=r.viewportHeight-160;
}
inline bool chord(const Event& e){
 return (e.kind==Kind::hotkey||(e.kind==Kind::keyDown&&!e.repeat))&&e.key==keyS&&e.modifiers==(control|alt);
}
inline Decision decide(const Event& e,const Scope& s,const Rect& region,Held& held){
 // A matching release may arrive after capture completed. Do not let it act
 // on the editor or another control after its down-message was consumed.
 if(held.button&&(e.kind==Kind::leftUp||e.kind==Kind::leftDrag)){
  if(e.kind==Kind::leftUp)held.button=false;
  return{Action::consume,false};
 }
 if(held.key&&e.key==keyS){
  if(e.kind==Kind::keyUp){held.key=false;return{Action::consume,false};}
  // WM_HOTKEY can precede the queued S-down message for the same press.
  if(e.kind==Kind::hotkey||e.kind==Kind::keyDown)return{Action::consume,false};
 }
 if(held.altConsumed&&e.key==keyAlt){
  if(e.kind==Kind::keyUp){held.altConsumed=false;return{Action::consume,false};}
  if(e.kind==Kind::keyDown)return{Action::consume,false};
 }
 if(e.kind==Kind::other)return{};
 // A repeated complete screenshot press during this own pending request is
 // coalesced, including its new release; it cannot dismiss the source before
 // the first frame. Other busy work without an own pending serial passes.
 const bool ready=s.active&&s.menu&&(s.ready||held.pending);
 if(held.altDeferred){
  if(!ready||!s.shortcutEnabled){held.altDeferred=false;return{Action::pass,true};}
  if(e.key==keyAlt&&e.kind==Kind::keyDown&&e.repeat)return{Action::consume,false};
  if(chord(e)){held.key=true;held.altConsumed=true;held.altDeferred=false;return{held.pending?Action::consume:Action::shortcut,false};}
  // Ctrl may precede or follow Alt. No other key or pointer action is held.
  if(e.key==keyControl&&e.kind==Kind::keyDown)return{};
  if(e.kind==Kind::keyDown||e.kind==Kind::keyUp||e.kind==Kind::hotkey||e.kind==Kind::leftDown||e.kind==Kind::leftUp||e.kind==Kind::pointerAction){
   held.altDeferred=false;return{Action::pass,true};
  }
  return{};
 }
 if(!ready)return{};
 if(s.shortcutEnabled&&chord(e)){held.key=true;held.altConsumed=true;return{held.pending?Action::consume:Action::shortcut,false};}
 // Chromium Views dismisses menus on Alt down, before S identifies the
 // registered chord. Defer only this one modifier while the own menu is open.
 // An unmatched Alt is dispatched once on release/the next actual input.
 if(s.shortcutEnabled&&e.kind==Kind::keyDown&&e.key==keyAlt&&!e.repeat&&(e.modifiers&~(control|alt))==0){
  held.altDeferred=true;return{Action::deferAlt,false};
 }
 if(e.kind==Kind::leftDown&&e.modifiers==0&&s.buttonUncovered&&valid(region)
    &&std::abs(region.viewportWidth-s.width)<=1&&std::abs(region.viewportHeight-s.height)<=1
    &&e.x>=region.x&&e.x<region.x+region.width&&e.y>=region.y&&e.y<region.y+region.height){
  held.button=true;return{held.pending?Action::consume:Action::button,false};
 }
 return{};
}
}
