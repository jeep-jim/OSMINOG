#include <stdio.h>
#ifdef _WIN32
#include <windows.h>
static int pressed(int right){return (GetAsyncKeyState(right?VK_RBUTTON:VK_LBUTTON)&0x8000)!=0;}
static void wait_tick(void){Sleep(10);}
#else
#include <ApplicationServices/ApplicationServices.h>
#include <unistd.h>
static int pressed(int right){return CGEventSourceButtonState(kCGEventSourceStateCombinedSessionState,right?kCGMouseButtonRight:kCGMouseButtonLeft);}
static void wait_tick(void){usleep(10000);}
#endif
int main(void){
 int l=pressed(0),r=pressed(1);
 setvbuf(stdout,NULL,_IONBF,0);
 if(puts("ready")<0)return 1;
 for(;;){
  wait_tick();
  int a=pressed(0),b=pressed(1);
  if(a&&!l&&puts("clear")<0)return 1;
  if(b&&!r&&puts("mark")<0)return 1;
  l=a;r=b;
 }
}
