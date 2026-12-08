'use strict';

// Electron's macOS material is an NSVisualEffectView below the existing Views.
// Renderer transparency exposes it only through the selected chrome panels.
function panels(value){
 if(value===undefined)return{top:false,bottom:false};
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==2||!Object.hasOwn(value,'top')||!Object.hasOwn(value,'bottom')||typeof value.top!=='boolean'||typeof value.bottom!=='boolean')throw Error('Invalid chrome material');
 return{top:value.top,bottom:value.bottom};
}
function install({win,nativeTheme,backgroundChanged=()=>{},notify=()=>{},report=()=>{}}){
 let requested={top:false,bottom:false},material=null,disposed=false,published='';
 const state=()=>{
  const theme=nativeTheme.shouldUseDarkColors?'dark':'light',active=material!==null;
  return{theme,colorScheme:theme,requested:{...requested},effective:{top:active&&requested.top,bottom:active&&requested.bottom},reducedTransparency:nativeTheme.prefersReducedTransparency===true,material};
 };
 function refresh(){
  if(disposed||win.isDestroyed())return state();
  const next=(requested.top||requested.bottom)&&nativeTheme.prefersReducedTransparency!==true&&typeof win.setVibrancy==='function'?'under-window':null;
  if(next!==material){win.setVibrancy(next);material=next;}
  backgroundChanged();
  const value=state(),key=JSON.stringify(value);if(key!==published){published=key;notify(value);}
  return value;
 }
 function set(theme,value){
  if(!['dark','light'].includes(theme))throw Error('Unsupported theme');
  const next=panels(value);if(disposed||win.isDestroyed())throw Error('Window is closed');
  requested=next;nativeTheme.themeSource=theme;return refresh();
 }
 const updated=()=>{try{refresh();}catch(error){report('MOUSE_CHROME_MATERIAL_FAILED',error);}};
 nativeTheme.on('updated',updated);
 win.once('closed',()=>{disposed=true;nativeTheme.removeListener('updated',updated);});
 return{set,state,get active(){return material!==null;}};
}
module.exports={install,panels};
