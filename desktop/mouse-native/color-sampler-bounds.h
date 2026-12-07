#pragma once
#include <cstddef>
#include <cstdint>
#include <limits>

// Screen positions are signed physical pixels, including monitors to the left
// or above the primary one. Reject oversized or overflowing DIBs before GDI.
namespace mouse_color {
struct CapturePlan { int32_t x=0,y=0,width=0,height=0; size_t bytes=0; };
inline bool plan(int64_t x,int64_t y,int64_t width,int64_t height,CapturePlan& out){
 constexpr int64_t limit=std::numeric_limits<int32_t>::max(),low=std::numeric_limits<int32_t>::min();
 if(width<=0||height<=0||width>32768||height>32768||x<low||y<low||x>limit-width||y>limit-height)return false;
 const uint64_t bytes=uint64_t(width)*uint64_t(height)*4;
 if(bytes>256ull*1024*1024||bytes>std::numeric_limits<size_t>::max())return false;
 out={int32_t(x),int32_t(y),int32_t(width),int32_t(height),size_t(bytes)};return true;
}
inline bool offset(const CapturePlan& p,int64_t x,int64_t y,size_t& at){
 if(p.width<=0||p.height<=0||x<p.x||y<p.y||x>=int64_t(p.x)+p.width||y>=int64_t(p.y)+p.height)return false;
 const int64_t localX=x-p.x,localY=y-p.y;
 const uint64_t byte=(uint64_t(localY)*uint64_t(p.width)+uint64_t(localX))*4;
 if(byte+4>p.bytes)return false;
 at=size_t(byte);return true;
}
struct Gesture {
 bool ready=false,pressed=false,finished=false;
 bool down(){if(!ready||finished)return false;pressed=true;return true;}
 bool up(){if(!ready||!pressed||finished)return false;pressed=false;finished=true;return true;}
 bool cancel(){if(finished)return false;finished=true;pressed=false;return true;}
};
}
