if(process.isMainFrame&&/^https?:$/.test(location.protocol)){const {ipcRenderer}=require('electron');let physicalControl=false,pinchAt=-Infinity,pinchDelta=0,pinchFired=false;
window.addEventListener('keydown',e=>{if(e.isTrusted&&e.key==='Control')physicalControl=true;},true);
window.addEventListener('keyup',e=>{if(e.isTrusted&&e.key==='Control')physicalControl=false;},true);
window.addEventListener('blur',()=>{physicalControl=false;pinchAt=-Infinity;});
window.addEventListener('wheel',e=>{
 if(!e.isTrusted||!e.ctrlKey||physicalControl||e.deltaMode!==0||e.altKey||e.shiftKey||!e.deltaY||Math.abs(e.deltaY)>=100)return;
 if(e.timeStamp-pinchAt>300){pinchDelta=0;pinchFired=false;}
 pinchAt=e.timeStamp;if(pinchFired)return;
 pinchDelta-=e.deltaY;if(Math.abs(pinchDelta)<14)return;
 pinchFired=true;ipcRenderer.send('mouse:desktop-wheel',{scope:'pinch',delta:pinchDelta});
},{capture:true,passive:true});}