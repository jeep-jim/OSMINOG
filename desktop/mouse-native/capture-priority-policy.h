#pragma once
#include <cmath>

// Decisions over this application's dequeued events only. No event tap,
// system keyboard state, characters, or foreign-window information is read.
namespace mouse_capture_priority {
enum class Kind { other, leftDown, leftUp, leftDrag, keyDown, keyUp };
struct Rect { double x=0,y=0,width=0,height=0,viewportWidth=0,viewportHeight=0; };
struct Event { Kind kind=Kind::other; double x=0,y=0; unsigned key=0,modifiers=0; bool repeat=false; };
struct Scope { bool active=false,menu=false,ready=false,buttonUncovered=false,shortcutEnabled=false; double width=0,height=0; };
enum class Decision { pass, button, shortcut, consume };
struct Held { bool button=false,key=false,pending=false; };
constexpr unsigned control=1,shift=2,option=4,command=8;
inline bool valid(const Rect& r){
 return std::isfinite(r.x)&&std::isfinite(r.y)&&std::isfinite(r.width)&&std::isfinite(r.height)&&std::isfinite(r.viewportWidth)&&std::isfinite(r.viewportHeight)
  &&r.x>=0&&r.y>=0&&r.width>=4&&r.height>=4&&r.width<=160&&r.height<=160
  &&r.viewportWidth>=100&&r.viewportHeight>=100&&r.x+r.width<=r.viewportWidth+1&&r.y+r.height<=r.viewportHeight+1
  &&r.y>=r.viewportHeight-160;
}
inline Decision decide(const Event& e,const Scope& s,const Rect& r,Held& h){
 // Release only the pair whose initiating event was consumed. These releases
 // can arrive after the menu has ended, so they precede the tracking guard.
 if(h.button&&(e.kind==Kind::leftUp||e.kind==Kind::leftDrag)){if(e.kind==Kind::leftUp)h.button=false;return Decision::consume;}
 if(h.key&&e.kind==Kind::keyUp&&e.key==0){h.key=false;return Decision::consume;}
 if(h.key&&e.kind==Kind::keyDown&&e.key==0&&e.repeat)return Decision::consume;
 if(!s.active||!s.menu||!s.ready||h.pending)return Decision::pass;
 if(e.kind==Kind::keyDown&&e.key==0&&e.modifiers==control&&s.shortcutEnabled&&!e.repeat){h.key=true;return Decision::shortcut;}
 if(e.kind==Kind::leftDown&&e.modifiers==0&&s.buttonUncovered&&valid(r)&&std::abs(r.viewportWidth-s.width)<=1&&std::abs(r.viewportHeight-s.height)<=1
  &&e.x>=r.x&&e.x<r.x+r.width&&e.y>=r.y&&e.y<r.y+r.height){h.button=true;return Decision::button;}
 return Decision::pass;
}
}
