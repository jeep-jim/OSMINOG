/* Edge-to-edge presentation: reserve scrollable space at the document ends,
 * without shortening Gecko's surface or stretching website pixels. This script
 * has no nativeMessagingFromContent permission and sends no page information.
 */
(()=>{
 'use strict';
 if(window.top!==window)return;
 const properties=['padding-top','padding-bottom','scroll-padding-top','scroll-padding-bottom'];
 let geometry={top:0,bottom:0,width:1},original=null,owned=new Map(),scheduled=0,port=null;
 const observer=new MutationObserver(()=>{
  const style=document.documentElement?.style;
  if(style&&properties.some(key=>owned.has(key)&&
    (style.getPropertyValue(key)!==owned.get(key)||style.getPropertyPriority(key)!=='important')))schedule();
 });
 function schedule(){if(!scheduled)scheduled=requestAnimationFrame(apply);}
 function apply(){
  scheduled=0;const root=document.documentElement;if(!root)return;
  const style=root.style;
  observer.disconnect();
  try{
  if(!original||owned.size===0)original=new Map(properties.map(key=>[key,[style.getPropertyValue(key),style.getPropertyPriority(key)]]));
  // Respect a site's subsequent inline changes. Restore its own declarations
  // while resolving responsive styles, then add only the measured end space.
  for(const key of properties){
   if(owned.has(key)&&(style.getPropertyValue(key)!==owned.get(key)||style.getPropertyPriority(key)!=='important'))original.set(key,[style.getPropertyValue(key),style.getPropertyPriority(key)]);
   const [value,priority]=original.get(key);if(value)style.setProperty(key,value,priority);else style.removeProperty(key);
  }
  owned.clear();
  if(geometry.top===0&&geometry.bottom===0)return;
  const cssWidth=window.visualViewport?.width||window.innerWidth;
  if(!Number.isFinite(cssWidth)||cssWidth<=0)return;
  const scale=cssWidth/geometry.width;
  const computed=getComputedStyle(root);
  const base=properties.map(key=>parseFloat(computed.getPropertyValue(key))||0);
  properties.forEach((key,index)=>{
   const inset=(index%2===0?geometry.top:geometry.bottom)*scale;
   const value=`${Math.max(0,base[index]+inset)}px`;
   style.setProperty(key,value,'important');owned.set(key,style.getPropertyValue(key));
  });
  }finally{observer.observe(root,{attributes:true,attributeFilter:['style']});}
 }
 function connect(){
  try{
   port=browser.runtime.connect({name:'mouse-page-insets'});
   port.onMessage.addListener(value=>{
    if(value?.type==='page-insets'&&['top','bottom','width'].every(k=>Number.isSafeInteger(value[k])&&value[k]>=0&&value[k]<=32768)&&value.width>0){geometry=value;schedule();}
   });
   port.onDisconnect.addListener(()=>{port=null;});
  }catch{port=null;}
 }
 addEventListener('DOMContentLoaded',schedule,{once:true});
 addEventListener('load',schedule,{once:true});
 addEventListener('resize',schedule,{passive:true});
 addEventListener('pageshow',()=>{if(!port)connect();schedule();});
 window.visualViewport?.addEventListener('resize',schedule,{passive:true});
 connect();schedule();
})();
