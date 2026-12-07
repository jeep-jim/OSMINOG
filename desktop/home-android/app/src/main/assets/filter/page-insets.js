/* Edge-to-edge presentation: reserve scrollable document ends and protect
 * viewport-anchored top controls without shortening Gecko's painted surface.
 * This script has no nativeMessagingFromContent permission or outbound data.
 */
(()=>{
 'use strict';
 if(window.top!==window)return;
 const properties=['padding-top','padding-bottom','scroll-padding-top','scroll-padding-bottom'];
 const anchored=new Map(),pending=new Set(),subtrees=new Set(),walks=[];
 let geometry={top:0,bottom:0,width:1},original=null,owned=new Map(),scheduled=0,port=null,fullScan=true;
 function layoutSignature(value,descendants=false){
  const relevant=descendants?
   /^\s*(--[\w-]+|position|display|visibility|(?:min-|max-)?(?:width|height)|box-sizing|overflow(?:-[xy])?|transform|translate|rotate|scale|perspective|filter|backdrop-filter|contain|will-change|content-visibility|container-type|padding(?:-[\w-]+)?|margin(?:-[\w-]+)?)\s*:/i:
   /^\s*(--[\w-]+|position|display|visibility|inset(?:-[\w-]+)?|top|right|bottom|left|(?:min-|max-)?(?:width|height)|box-sizing|overflow(?:-[xy])?|transform|translate|rotate|scale|perspective|filter|backdrop-filter|contain|will-change|content-visibility|container-type|padding(?:-[\w-]+)?|margin(?:-[\w-]+)?|scroll-padding(?:-[\w-]+)?)\s*:/i;
  return String(value||'').split(';').filter(part=>relevant.test(part)).join(';');
 }
 const observer=new MutationObserver(records=>{
  let changed=false;
  for(const record of records){
   if(record.type==='attributes'){
    if(record.attributeName==='style'){
     const before=record.oldValue,after=record.target.getAttribute('style');
     // Ordinary color/background animation cannot affect anchored geometry.
     // Do not start a subtree walk or a layout pass for each animated frame.
     if(layoutSignature(before)===layoutSignature(after))continue;
     pending.add(record.target);
     if(layoutSignature(before,true)!==layoutSignature(after,true))subtrees.add(record.target);
    }else subtrees.add(record.target);
    if(record.target===document.documentElement&&record.attributeName==='style'){
     const style=record.target.style;
     if(properties.some(key=>owned.has(key)&&
       (style.getPropertyValue(key)!==owned.get(key)||style.getPropertyPriority(key)!=='important')))fullScan=true;
    }
    changed=true;
   }else{
    if(record.target.nodeName==='STYLE')fullScan=true;
    for(const node of record.addedNodes){
     if(node.nodeType===1){subtrees.add(node);if(node.nodeName==='STYLE'||node.nodeName==='LINK')fullScan=true;}
    }
    // Detached controls must release their saved author declarations as well.
    changed=true;
   }
  }
  if(changed)schedule();
 });
 function schedule(){if(!scheduled)scheduled=requestAnimationFrame(apply);}
 function restoreAnchors(){
  const previous=Array.from(anchored.keys());
  for(const [element,saved] of anchored){
   const style=element.style;
   // A subsequent site-owned inline top replaces our previous declaration.
   if(style.getPropertyValue('top')===saved.owned&&style.getPropertyPriority('top')==='important'){
    if(saved.value)style.setProperty('top',saved.value,saved.priority);else style.removeProperty('top');
   }
  }
  anchored.clear();return previous;
 }
 function establishesFixedContainer(style){
  return ['transform','translate','rotate','scale','perspective','filter','backdropFilter'].some(key=>{
   const value=style[key];return value&&value!=='none';
  })||/\b(layout|paint|strict|content)\b/.test(style.contain)||
   /\b(transform|translate|rotate|scale|perspective|filter)\b/.test(style.willChange)||
   style.contentVisibility==='auto'||(style.containerType&&style.containerType!=='normal');
 }
 function viewportTopControl(element,style,cssTop,cssHeight,styles){
  if(!element.isConnected||!['fixed','sticky'].includes(style.position))return false;
  const top=parseFloat(style.top);
  // Keep intentional hidden positions and already-safe author offsets.
  if(!Number.isFinite(top)||top<0||top>=cssTop)return false;
  // Viewport-sized layers are page/video surfaces, not top bars. CSSOM may
  // return a used pixel bottom even for authored auto, so it cannot identify
  // top-and-bottom constraints; a later size check handles those separately.
  const box=element.getBoundingClientRect();
  if(box.width<=0||box.height<=0||box.height>cssHeight-cssTop)return false;
  for(let parent=element.parentElement;parent;parent=parent.parentElement){
   const ancestor=styles(parent);
   if(establishesFixedContainer(ancestor))return false;
   if(style.position==='sticky'&&(ancestor.position==='fixed'||
      (parent!==document.body&&parent!==document.documentElement&&/^(auto|scroll|hidden|overlay)$/.test(ancestor.overflowY))))return false;
  }
  return box;
 }
 function queueSubtree(root,refresh=false){
  if(root.nodeType!==1||!root.isConnected)return;
  for(const walk of walks){
   if(walk.root===root||walk.root.contains(root)){
    // One deferred repeat covers changes behind an active cursor. Repeated
    // mutations never enqueue duplicate walks or restart its forward progress.
    if(refresh)walk.repeat=true;
    return;
   }
  }
  for(let index=walks.length-1;index>=0;index--)if(root.contains(walks[index].root))walks.splice(index,1);
  walks.push({root,next:root,repeat:false});
 }
 function discover(){
  const walk=walks[0];if(!walk)return null;
  const element=walk.next;
  if(!walk.root.isConnected||!element?.isConnected||!walk.root.contains(element)){
   walks.shift();if(walk.root.isConnected)queueSubtree(walk.root);return null;
  }
  let next=element.firstElementChild,cursor=element;
  if(!next){
   while(cursor&&cursor!==walk.root&&!cursor.nextElementSibling)cursor=cursor.parentElement;
   next=cursor&&cursor!==walk.root?cursor.nextElementSibling:null;
  }
  walk.next=next;
  if(!next){walks.shift();if(walk.repeat)queueSubtree(walk.root);}
  return element;
 }
 function apply(){
  scheduled=0;const root=document.documentElement;if(!root)return;
  observer.disconnect();
  try{
   const previous=restoreAnchors(),style=root.style;
   if(!original||owned.size===0)original=new Map(properties.map(key=>[key,[style.getPropertyValue(key),style.getPropertyPriority(key)]]));
   for(const key of properties){
    if(owned.has(key)&&(style.getPropertyValue(key)!==owned.get(key)||style.getPropertyPriority(key)!=='important'))original.set(key,[style.getPropertyValue(key),style.getPropertyPriority(key)]);
    const [value,priority]=original.get(key);if(value)style.setProperty(key,value,priority);else style.removeProperty(key);
   }
   owned.clear();
   if(geometry.top===0&&geometry.bottom===0){pending.clear();subtrees.clear();walks.length=0;fullScan=true;return;}
   const cssWidth=window.visualViewport?.width||window.innerWidth;
   const cssHeight=window.visualViewport?.height||window.innerHeight;
   if(!Number.isFinite(cssWidth)||cssWidth<=0||!Number.isFinite(cssHeight)||cssHeight<=0)return;
   const scale=cssWidth/geometry.width,cssTop=geometry.top*scale;
   const computed=getComputedStyle(root);
   const base=properties.map(key=>parseFloat(computed.getPropertyValue(key))||0);
   properties.forEach((key,index)=>{
    const inset=(index%2===0?geometry.top:geometry.bottom)*scale;
    const value=`${Math.max(0,base[index]+inset)}px`;
    style.setProperty(key,value,'important');owned.set(key,style.getPropertyValue(key));
   });
   if(fullScan){pending.clear();walks.length=0;queueSubtree(root);fullScan=false;}
   else for(const subtree of subtrees)queueSubtree(subtree,true);
   subtrees.clear();
   // Discovery is bounded per frame. Existing anchors are reconsidered on an
   // author mutation/resize; there is no scroll listener or idle scan timer.
   const candidates=new Set(previous);
   for(let count=0;count<256&&(pending.size||walks.length);count++){
    if(pending.size&&(count%2===0||!walks.length)){
     const element=pending.values().next().value;pending.delete(element);candidates.add(element);
    }else{const element=discover();if(element)candidates.add(element);}
   }
   const cache=new WeakMap();
   const styles=element=>{if(!cache.has(element))cache.set(element,getComputedStyle(element));return cache.get(element);};
   const changes=[];
   for(const element of candidates){
    if(element===root||element===document.body||!element.isConnected)continue;
    const computed=styles(element);
    const box=viewportTopControl(element,computed,cssTop,cssHeight,styles);
    if(box)changes.push({element,box});
   }
   // Resolve all author styles before writing so a candidate's offset does not
   // become another candidate's input, and nested local sticky bars stay local.
   for(const {element} of changes){
    const style=element.style;
    const saved={value:style.getPropertyValue('top'),priority:style.getPropertyPriority('top')};
    style.setProperty('top',`${cssTop}px`,'important');saved.owned=style.getPropertyValue('top');anchored.set(element,saved);
   }
   // Top-and-bottom stretched panels must retain their actual dimensions.
   // Resolve these after the batched writes, not one layout flush per header.
   for(const {element,box} of changes){
    const next=element.getBoundingClientRect();
    if(Math.abs(next.height-box.height)>.5||Math.abs(next.width-box.width)>.5){
     const saved=anchored.get(element),style=element.style;
     if(saved.value)style.setProperty('top',saved.value,saved.priority);else style.removeProperty('top');
     anchored.delete(element);
    }
   }
  }finally{
   observer.observe(root,{attributes:true,attributeOldValue:true,attributeFilter:['style','class','hidden'],childList:true,subtree:true});
   if(pending.size||walks.length)schedule();
  }
 }
 function rescan(){fullScan=true;schedule();}
 function connect(){
  try{
   port=browser.runtime.connect({name:'mouse-page-insets'});
   port.onMessage.addListener(value=>{
    if(value?.type==='page-insets'&&['top','bottom','width'].every(k=>Number.isSafeInteger(value[k])&&value[k]>=0&&value[k]<=32768)&&value.width>0){geometry=value;rescan();}
   });
   port.onDisconnect.addListener(()=>{port=null;});
  }catch{port=null;}
 }
 addEventListener('DOMContentLoaded',rescan,{once:true});
 addEventListener('load',rescan,{once:true});
 addEventListener('load',event=>{if(event.target?.nodeName==='LINK')rescan();},true);
 addEventListener('resize',rescan,{passive:true});
 addEventListener('pageshow',()=>{if(!port)connect();rescan();});
 window.visualViewport?.addEventListener('resize',rescan,{passive:true});
 connect();schedule();
})();
