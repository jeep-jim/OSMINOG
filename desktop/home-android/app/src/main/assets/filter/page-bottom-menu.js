/* Read-only, top-frame geometry. The site cannot access this isolated native port.
 * No text, URL, pixels, storage or network data is sent or changed here. */
(()=>{
 'use strict';
 if(window.top!==window)return;
 let port=null,config=null,timer=0,frame=0,lastRun=0,lastSent='',tracked=null,settling=0;
 const layoutKeys=/^\s*(?:--[\w-]+|position|display|visibility|opacity|pointer-events|box-sizing|filter|backdrop-filter|will-change|container-type|inset(?:-[\w-]+)?|top|right|bottom|left|(?:min-|max-)?(?:width|height)|overflow(?:-[xy])?|transform|translate|rotate|scale|perspective|contain|content-visibility|padding(?:-[\w-]+)?|margin(?:-[\w-]+)?)\s*:/i;
 const signature=value=>String(value||'').split(';').filter(part=>layoutKeys.test(part)).join(';');
 const mutations=new MutationObserver(records=>{
  if(records.some(record=>record.type!=='attributes'||record.attributeName!=='style'||
     signature(record.oldValue)!==signature(record.target.getAttribute('style'))))schedule();
 });
 const sizes=new ResizeObserver(()=>schedule());
 function stop(){
  config=null;mutations.disconnect();sizes.disconnect();tracked=null;settling=0;lastSent='';
  if(timer)clearTimeout(timer);if(frame)cancelAnimationFrame(frame);timer=frame=0;
 }
 function disconnect(next){
  if(!next||port!==next)return;
  port=null;stop();try{next.disconnect();}catch{}
 }
 function schedule(){
  if(!config?.enabled||document.hidden||timer||frame)return;
  timer=setTimeout(()=>{timer=0;frame=requestAnimationFrame(measure);},Math.max(0,80-(performance.now()-lastRun)));
 }
 function containingBlock(style){
  return ['transform','translate','rotate','scale','perspective','filter','backdropFilter'].some(key=>style[key]&&style[key]!=='none')||
   /\b(layout|paint|strict|content)\b/.test(style.contain)||/\b(transform|translate|rotate|scale|perspective|filter)\b/.test(style.willChange)||
   style.contentVisibility==='auto'||(style.containerType&&style.containerType!=='normal');
 }
 function navigation(element){
  // At most48 descendants of a bottom-hit ancestor; never a document-wide walk.
  const stack=[element];let controls=0;
  for(let count=0;stack.length&&count<48;count++){
   const node=stack.pop();
   if(node.matches('nav,[role="navigation"],[role="tablist"],[role="toolbar"]'))return true;
   if(node.matches('a[href],button,[role="button"],[role="tab"]')&&++controls>=2)return true;
   for(let child=node.lastElementChild;child&&stack.length<48;child=child.previousElementSibling)stack.push(child);
  }
  return false;
 }
 function measure(){
  frame=0;lastRun=performance.now();
  if(!config?.enabled||!port||document.hidden||!document.documentElement)return;
  const viewport=window.visualViewport;
  const width=viewport?.width||window.innerWidth,height=viewport?.height||window.innerHeight;
  const offsetX=viewport?.offsetLeft||0,offsetY=viewport?.offsetTop||0;
  if(![width,height,offsetX,offsetY].every(Number.isFinite)||width<=0||height<=0||width>32768||height>32768)return;
  const cache=new WeakMap(),seen=new Set();let checked=0,best=null;
  const styles=element=>{if(!cache.has(element))cache.set(element,getComputedStyle(element));return cache.get(element);};
  function candidate(element){
   if(!element.isConnected||element===document.body||element===document.documentElement)return null;
   const style=styles(element);
   if(!['fixed','sticky'].includes(style.position)||style.display==='none'||style.visibility!=='visible'||
      Number(style.opacity)===0||style.pointerEvents==='none')return null;
   const bottom=parseFloat(style.bottom);if(!Number.isFinite(bottom)||bottom<0)return null;
   const box=element.getBoundingClientRect();
   const rect={left:box.left-offsetX,top:box.top-offsetY,right:box.right-offsetX,bottom:box.bottom-offsetY};
   if(!Object.values(rect).every(Number.isFinite)||rect.left< -1||rect.right>width+1||rect.right-rect.left<width*.6||rect.bottom>height+1||
      rect.top<height*.5||rect.bottom-rect.top<=0||rect.bottom-rect.top>height/3||height-rect.bottom>32)return null;
   // A local scrollport/transformed container is not the page's bottom menu.
   let depth=0;
   for(let parent=element.parentElement;parent;parent=parent.parentElement){
    if(++depth>24)return null;
    const ancestor=styles(parent);
    if(ancestor.display==='none'||ancestor.visibility!=='visible'||Number(ancestor.opacity)===0||containingBlock(ancestor))return null;
    if(style.position==='sticky'&&(ancestor.position==='fixed'||
       (parent!==document.body&&parent!==document.documentElement&&/^(auto|scroll|hidden|overlay)$/.test(ancestor.overflowY))))return null;
   }
   return navigation(element)?rect:null;
  }
  //30 hit-tests, <=128 distinct ancestors, <=12 ancestors per hit. A hidden or
  // covered menu is not selected, and a scrolling page never triggers a DOM walk.
  for(const depth of [1,8,24,48,80,128])for(const fraction of [.1,.3,.5,.7,.9]){
   let element=document.elementFromPoint(offsetX+width*fraction,offsetY+Math.max(0,height-depth));
   for(let level=0;element&&level<12&&checked<128;level++,element=element.parentElement){
    if(seen.has(element))continue;seen.add(element);checked++;
    const rect=candidate(element);
    if(rect&&(!best||rect.top<best.rect.top))best={element,rect};
   }
  }
  if(tracked!==best?.element){sizes.disconnect();tracked=best?.element||null;if(tracked)sizes.observe(tracked);}
  const clean=value=>Math.round(Math.max(0,value)*64)/64;
  const report={type:'bottom-menu',revision:config.revision,found:!!best,width,height,
   left:best?clean(best.rect.left):0,top:best?clean(best.rect.top):0,
   right:best?Math.min(width,clean(best.rect.right)):0,bottom:best?Math.min(height,clean(best.rect.bottom)):0};
  const serialized=JSON.stringify(report);
  if(serialized!==lastSent){try{port.postMessage(report);lastSent=serialized;}catch{stop();}}
  if(settling>0){settling--;schedule();}
 }
 function connect(){
  if(port)return;
  try{
   const next=browser.runtime.connectNative('mouse_page_geometry');port=next;
   next.onMessage.addListener(value=>{
     if(port!==next)return;
     if(value?.type==='close-bottom-menu'){disconnect(next);return;}
     if(value?.type!=='observe-bottom-menu'||typeof value.enabled!=='boolean'||
       !Number.isSafeInteger(value.revision)||value.revision<1||
       !['width','height','bottom'].every(key=>Number.isSafeInteger(value[key])&&value[key]>=0&&value[key]<=32768)||
       value.width<1||value.height<1)return;
    stop();config=value;
    if(value.enabled){
     if(document.documentElement)mutations.observe(document.documentElement,{attributes:true,attributeOldValue:true,
      attributeFilter:['style','class','hidden'],childList:true,subtree:true});
     schedule();
    }
   });
   next.onDisconnect.addListener(()=>{if(port===next){port=null;stop();}});
  }catch{port=null;stop();}
 }
 addEventListener('DOMContentLoaded',()=>{connect();schedule();},{once:true});
 addEventListener('load',()=>{connect();schedule();},{once:true});
 addEventListener('load',event=>{if(event.target?.nodeName==='LINK')schedule();},true);
 addEventListener('pageshow',()=>{connect();schedule();});
  addEventListener('pagehide',()=>disconnect(port));
 addEventListener('resize',schedule,{passive:true});
 addEventListener('scroll',schedule,{passive:true,capture:true});
 addEventListener('focus',()=>{connect();schedule();});
 addEventListener('visibilitychange',()=>{if(!document.hidden){connect();schedule();}});
 window.visualViewport?.addEventListener('resize',schedule,{passive:true});
 window.visualViewport?.addEventListener('scroll',schedule,{passive:true});
 window.matchMedia?.('(prefers-color-scheme: dark)')?.addEventListener('change',schedule);
 for(const type of ['transitionrun','transitionend','animationstart','animationend'])addEventListener(type,event=>{
  if(tracked&&(event.target===tracked||event.target?.contains?.(tracked))){settling=type.endsWith('end')?0:8;schedule();}
 },true);
 connect();
})();
