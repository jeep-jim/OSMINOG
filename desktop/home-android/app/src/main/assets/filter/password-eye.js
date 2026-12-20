'use strict';
// Mouse password visibility: never read, copy or transmit field contents.
function installMousePasswordEye(){
 let remove=()=>{};
 document.addEventListener('focusin',event=>{
  remove();
  const input=event.target;
  if(!event.isTrusted||input.localName!=='input'||input.type!=='password'||input.disabled||input.readOnly)return;
  const parent=input.parentElement;
  if(!parent||parent.querySelector('[aria-label*="password" i]:not(input),[aria-label*="парол" i]:not(input),[class*="eye" i],button[aria-pressed]'))return;
  const rect=input.getBoundingClientRect();
  if(rect.width<96||rect.height<24||!document.documentElement)return;
  const host=document.createElement('div');
  const shadow=host.attachShadow({mode:'closed'}),button=document.createElement('button');
  button.type='button';button.tabIndex=-1;
  button.title=navigator.language.startsWith('ru')?'Удерживайте, чтобы показать пароль':'Hold to show password';
  button.setAttribute('aria-label',button.title);
  button.style.cssText='touch-action:none;all:initial;display:grid;place-items:center;width:100%;height:100%;cursor:pointer;color:inherit';
  button.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  shadow.append(button);
  const size=Math.min(30,rect.height-2);
  host.style.cssText='all:initial;position:fixed;z-index:2147483646;display:block;width:'+size+'px;height:'+size+'px;color:'+getComputedStyle(input).color;
  const original=input.style.getPropertyValue('padding-right'),priority=input.style.getPropertyPriority('padding-right');
  const pad=getComputedStyle(input).boxSizing==='border-box'&&parseFloat(getComputedStyle(input).paddingRight)<42;
  if(pad)input.style.setProperty('padding-right','42px','important');
  let timer,visible=false,frame,observer;
  function hide(){
   clearTimeout(timer);
   if(visible&&input.type==='text')input.type='password';
   visible=false;
  }
  const abort=new AbortController(),options={capture:true,signal:abort.signal};
  remove=()=>{
   hide();abort.abort();observer?.disconnect();cancelAnimationFrame(frame);host.remove();
   if(pad&&input.style.paddingRight==='42px')input.style.setProperty('padding-right',original,priority);
   remove=()=>{};
  };
  function position(){
   if(!input.isConnected||document.activeElement!==input||(!visible&&input.type!=='password'))return remove();
   const r=input.getBoundingClientRect(),x=r.right-size-10,y=r.top+(r.height-size)/2;
   host.style.left=x+'px';host.style.top=y+'px';
   const top=document.elementFromPoint(x-1,y+size/2);
   host.style.visibility=top===input?'visible':'hidden';
   if(top!==input)hide();
  }
  function schedule(){
   cancelAnimationFrame(frame);frame=requestAnimationFrame(position);
  }
  button.addEventListener('pointerdown',e=>{
   position();
   if(!host.isConnected||host.style.visibility==='hidden')return;
   if(!e.isTrusted||e.button!==0||document.activeElement!==input||input.type!=='password')return;
   e.preventDefault();button.setPointerCapture(e.pointerId);
   visible=true;input.type='text';timer=setTimeout(hide,5000);
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture','keydown','beforeinput'])window.addEventListener(name,hide,options);
  for(const name of ['blur','pagehide','visibilitychange'])window.addEventListener(name,remove,options);
  input.addEventListener('blur',remove,options);
  observer=new ResizeObserver(schedule);observer.observe(input);
  for(const name of ['resize','scroll','transitionend','animationend'])window.addEventListener(name,schedule,options);
  document.documentElement.append(host);position();
 },true);
}
if(window.top===window && location.protocol==='https:')installMousePasswordEye();
