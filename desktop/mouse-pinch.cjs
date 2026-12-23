if(process.isMainFrame&&/^https?:$/.test(location.protocol)){const {ipcRenderer}=require('electron');const figma=/(^|\.)figma\.com\.?$/i.test(location.hostname);
if(figma||process.platform!=='darwin'){
let chrome=false;
function onChrome(e){
 for(const el of e.composedPath()){
  if(!el.matches)continue;
  if(el.matches('canvas,[data-testid="canvas"],[data-testid="canvas-container"],[role="application"]'))return false;
  if(el.matches('aside,nav,[role="toolbar"],[role="navigation"],[role="complementary"],[data-testid*="sidebar"],[data-testid*="toolbar"],[class*="left_panel"],[class*="right_panel"]'))return true;
 }
 return false;
}
let physicalControl=false,pinchAt=-Infinity,pinchDelta=0,pinchFired=false;
window.addEventListener('keydown',e=>{if(e.isTrusted&&e.key==='Control')physicalControl=true;},true);
window.addEventListener('keyup',e=>{if(e.isTrusted&&e.key==='Control')physicalControl=false;},true);
window.addEventListener('blur',()=>{physicalControl=false;pinchAt=-Infinity;});
window.addEventListener('wheel',e=>{
 if(!e.isTrusted||!e.ctrlKey||physicalControl||e.deltaMode!==0||e.altKey||e.shiftKey||!e.deltaY||Math.abs(e.deltaY)>=100)return;
 if(e.timeStamp-pinchAt>300){pinchDelta=0;pinchFired=false;chrome=figma&&onChrome(e);}
 pinchAt=e.timeStamp;
 if(figma){
  if(!chrome)return;
  if(e.cancelable)e.preventDefault();
  e.stopImmediatePropagation();
 }
 if(pinchFired)return;
 pinchDelta-=e.deltaY;if(Math.abs(pinchDelta)<14)return;
 pinchFired=true;ipcRenderer.send('mouse:desktop-wheel',{scope:'pinch',delta:pinchDelta,figmaChrome:chrome});
},{capture:true,passive:!figma});}}