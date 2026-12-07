'use strict';
// Electron owns the setter. The current process's HWND is read back through
// public DWM APIs before the renderer may expose the requested Acrylic bars.
const {panels}=require('./mouse-chrome-material.cjs');
function nativeState(value,pid=process.pid){
 if(!value||value.pid!==pid||typeof value.windowHandle!=='string'||!/^0x[\da-f]+$/i.test(value.windowHandle)
  ||typeof value.compositionEnabled!=='boolean'||typeof value.backdropSupported!=='boolean'
  ||!Number.isInteger(value.compositionHresult)||!Number.isInteger(value.backdropHresult)
  ||!(value.backdropType===null||Number.isInteger(value.backdropType)&&value.backdropType>=0&&value.backdropType<=4))return null;
 return{pid:value.pid,windowHandle:value.windowHandle,compositionEnabled:value.compositionEnabled,compositionHresult:value.compositionHresult,
  backdropSupported:value.backdropSupported,backdropType:value.backdropType,backdropHresult:value.backdropHresult};
}
function install({win,nativeTheme,readMaterial,backgroundChanged=()=>{},notify=()=>{},report=()=>{},systemVersion=()=>process.getSystemVersion?.()||''}){
 let requested={top:false,bottom:false},material=null,observed=null,disposed=false,published='',failure=null;
 const read=()=>{try{return nativeState(readMaterial?.());}catch{return null;}};
 const restricted=()=>nativeTheme.prefersReducedTransparency===true||nativeTheme.shouldUseHighContrastColors===true||nativeTheme.inForcedColorsMode===true;
 const state=()=>{
  const theme=nativeTheme.shouldUseDarkColors?'dark':'light',active=material==='acrylic';
  return{theme,colorScheme:theme,requested:{...requested},effective:{top:active&&requested.top,bottom:active&&requested.bottom},
   reducedTransparency:nativeTheme.prefersReducedTransparency===true,highContrast:nativeTheme.shouldUseHighContrastColors===true||nativeTheme.inForcedColorsMode===true,
   material,platform:'win32',systemVersion:systemVersion(),native:observed&&{...observed},...(failure?{failure}:{})};
 };
 function publish(){backgroundChanged();const value=state(),key=JSON.stringify(value);if(key!==published){published=key;notify(value);}return value;}
 function refresh(){
  if(disposed||win.isDestroyed())return state();
  observed=read();failure=null;
  const supported=typeof win.setBackgroundMaterial==='function'&&observed?.backdropSupported===true&&observed.backdropHresult===0;
  const composed=observed?.compositionHresult===0&&observed.compositionEnabled===true;
  const wanted=supported&&composed&&!restricted()&&(requested.top||requested.bottom)?'acrylic':'none';
  const desired=wanted==='acrylic'?3:1;
  if(supported&&observed.backdropType!==desired){
   try{win.setBackgroundMaterial(wanted);}catch(error){material=null;failure='apply-failed';observed=read();publish();throw error;}
   observed=read();
  }
  material=wanted==='acrylic'&&observed?.backdropSupported===true&&observed.backdropHresult===0
   &&observed.compositionHresult===0&&observed.compositionEnabled===true&&observed.backdropType===3?'acrylic':null;
  return publish();
 }
 function set(theme,value){
  if(!['dark','light'].includes(theme))throw Error('Unsupported theme');
  const next=panels(value);if(disposed||win.isDestroyed())throw Error('Window is closed');
  requested=next;nativeTheme.themeSource=theme;return refresh();
 }
 const updated=()=>{try{refresh();}catch(error){report('MOUSE_WINDOWS_CHROME_MATERIAL_FAILED',error);}};
 nativeTheme.on('updated',updated);
 win.once('closed',()=>{disposed=true;material=null;nativeTheme.removeListener('updated',updated);});
 return{set,state,get active(){return material==='acrylic';}};
}
module.exports={install,nativeState};
