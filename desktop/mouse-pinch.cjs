if(process.isMainFrame&&/^https?:$/.test(location.protocol)){const {ipcRenderer}=require('electron');const figma=/(^|\.)figma\.com\.?$/i.test(location.hostname);
if(figma||process.platform!=='darwin'){
let chrome=false;
function outsideCanvas(el){
 if(!el||el===document.body||el===document.documentElement)return false;
 // A panel can overlay a canvas that fills the entire viewport.
 for(let n=el;n;n=n.parentElement){
  if(n.matches('aside,nav,header,[role="toolbar"],[role="dialog"],[role="complementary"],[data-testid*="sidebar" i],[class*="panel" i]'))return true;
  if(n.matches('canvas,#fullscreen-root .canvas-container,#canvas-container,[data-testid="canvas"],[data-testid="canvas-container"],[class*="canvas_viewport"],[class*="canvas-container"]'))return false;
 }
 return true;
}
if(figma&&process.platform==='darwin'){
 ipcRenderer.on('mouse:figma-pinch',(_, {x,y,delta})=>{
  if(outsideCanvas(document.elementFromPoint(x,y)))ipcRenderer.send('mouse:desktop-wheel',{scope:'pinch',delta,figmaChrome:true});
 });
}
let physicalControl=false,pinchAt=-Infinity,pinchDelta=0,pinchFired=false;
window.addEventListener('keydown',e=>{if(e.isTrusted&&e.key==='Control')physicalControl=true;},true);
window.addEventListener('keyup',e=>{if(e.isTrusted&&e.key==='Control')physicalControl=false;},true);
window.addEventListener('blur',()=>{physicalControl=false;pinchAt=-Infinity;});
window.addEventListener('wheel',e=>{
 if(!e.isTrusted||!e.ctrlKey||physicalControl||e.deltaMode!==0||e.altKey||e.shiftKey||!e.deltaY||Math.abs(e.deltaY)>=100)return;
 if(e.timeStamp-pinchAt>300){pinchDelta=0;pinchFired=false;chrome=figma&&outsideCanvas(e.composedPath()[0]);}
 pinchAt=e.timeStamp;
 if(figma){
  if(!chrome)return;
  if(e.cancelable)e.preventDefault();
  e.stopImmediatePropagation();
 }
 if(process.platform==='darwin'||pinchFired)return;
 pinchDelta-=e.deltaY;if(Math.abs(pinchDelta)<14)return;
 pinchFired=true;ipcRenderer.send('mouse:desktop-wheel',{scope:'pinch',delta:pinchDelta,figmaChrome:chrome});
},{capture:true,passive:!figma});}}