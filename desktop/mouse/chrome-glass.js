'use strict';
(function(root){
 const A=typeof module==='object'&&module.exports?require('./appearance.js'):root.MouseAppearance;
 const same=(a,b)=>a?.top===b?.top&&a?.bottom===b?.bottom;
 function create({N,model,document:doc=root.document,onFailure=()=>{},onChange=()=>{}}){
  let revision=0;
  const nativeMaterial=N.platform==='darwin'?'under-window':N.platform==='win32'?'acrylic':null;
  const requested=()=>A.glassSettings(model.appearance);
  function apply(state){
   const flags=requested();
   if(!state||state.theme!==model.theme||!same(state.requested,flags)||!A.validGlass(state.requested)||!A.validGlass(state.effective)||typeof state.reducedTransparency!=='boolean'||![nativeMaterial,null].includes(state.material))return false;
   if((state.effective.top&&!flags.top)||(state.effective.bottom&&!flags.bottom)||(state.reducedTransparency||state.highContrast===true)&&(state.effective.top||state.effective.bottom))return false;
   if((state.effective.top||state.effective.bottom)!==(!!nativeMaterial&&state.material===nativeMaterial))return false;
   model.materialState=structuredClone(state);
   const data=doc.documentElement.dataset;data.nativeGlass=String(!!nativeMaterial&&state.material===nativeMaterial);data.glassTop=String(state.effective.top);data.glassBottom=String(state.effective.bottom);data.reducedTransparency=String(state.reducedTransparency);
   const soft=!state.material&&!state.reducedTransparency&&!state.highContrast&&!root.matchMedia?.("(forced-colors: active), (prefers-reduced-transparency: reduce)").matches;data.softwareGlass=String(soft);if(soft){data.glassTop=String(flags.top);data.glassBottom=String(flags.bottom);}onChange(state);return true;
  }
  function opaque(){return{theme:model.theme,colorScheme:model.theme,requested:requested(),effective:{top:false,bottom:false},reducedTransparency:false,material:null};}
  async function sync(){
   const ticket=++revision,flags=requested();
   try{
    const state=await N.theme(model.theme,flags);if(ticket!==revision)return;
    if(!nativeMaterial){apply(opaque());return state;}
    if(!apply(state)){apply(opaque());if(flags.top||flags.bottom)throw Error(model.locale==='en'?'Glass could not be applied.':'Не удалось применить стекло.');}
    return state;
   }catch(error){if(ticket===revision){apply(opaque());onFailure(error.message);}return undefined;}
  }
  N.onMaterial?.(state=>apply(state));
  return Object.freeze({sync,apply});
 }
 const api=Object.freeze({create});if(typeof module==='object'&&module.exports)module.exports=api;else root.MouseChromeGlass=api;
})(globalThis);
