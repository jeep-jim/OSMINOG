 'use strict';
(function(root){
 // Draw both states explicitly. Font-dependent diagonal arrow characters can
 // render nearly identically, particularly at the compact pane button size.
 function fullscreenGlyph(active,traffic=false){
  const path=traffic?(active?'M1.8 6.4h4.6V1.8ZM10.2 5.6H5.6v4.6Z':'M1.8 1.8h4.6L1.8 6.4ZM10.2 10.2H5.6l4.6-4.6Z'):(active?'M4 10h6V4m0 6L4 4m16 10h-6v6m0-6 6 6':'M10 4H4v6m0-6 6 6m4 10h6v-6m0 6-6-6');
  return '<svg class="mouse-fullscreen-glyph" data-fullscreen-icon="'+(active?'restore':'expand')+'" viewBox="0 0 '+(traffic?'12 12':'24 24')+'" width="16" height="16" aria-hidden="true" '+(traffic?'fill="currentColor"':'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"')+'><path d="'+path+'"/></svg>';
 }
 function renderFullscreen(button,active){
  const state=active?'restore':'expand',traffic=button.dataset.window==='zoom';
  if(button.dataset.fullscreenIcon!==state){button.innerHTML=fullscreenGlyph(active,traffic);button.dataset.fullscreenIcon=state;}
 }
 root.MouseWindowIcons=Object.freeze({renderFullscreen});
 function paneCorners({focused=false,paneMode='rounded'}={}){return paneMode==='square'?{top:0,bottom:0}:{top:12,bottom:focused?0:12};}
 function install({model,tab,stop,doc=document,clock=()=>performance.now()}){
  const labels=new WeakMap();
  const prop=(node,key,value)=>{if(node[key]!==value)node[key]=value;},attribute=(node,key,value)=>{if(node.getAttribute(key)!==value)node.setAttribute(key,value);};
  const all=()=>[...doc.querySelectorAll('[data-pane-action="reload"],[data-action="reload"],[data-action="ai-reload"],[data-action="ai-preview-reload"]')];
  if(root.MouseNative?.platform==='darwin')for(const action of ['quit','minimize']){
   const button=doc.querySelector('[data-window="'+action+'"]');if(!button)continue;
   button.innerHTML='<svg viewBox="0 0 12 12" width="9" height="9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><path d="'+(action==='quit'?'m3 3 6 6m0-6-6 6':'M2.5 6h7')+'"/></svg>';
  }
  function state(b){if(b.dataset.action==='ai-preview-reload')return tab(model.aiPreviewId);if(b.dataset.action==='ai-reload')return tab(model.aiId);const p=b.closest('.pane');return tab(p?.dataset.pane==='p0'?model.classicTabId:model.classicTabId||model.slots[p?.dataset.pane||model.active]);}
  function sync(){
   for(const b of all()){
    if(!b.querySelector('.mouse-reload-glyph')){const glyph=doc.createElement('span');glyph.className='mouse-reload-glyph';glyph.setAttribute('aria-hidden','true');glyph.textContent='↻';b.replaceChildren(glyph);}
    const item=state(b),busy=!!item?.loading;
    if(!busy&&labels.has(b)){
     const old=labels.get(b);labels.delete(b);
     for(const [key,value] of Object.entries(old))value==null?b.removeAttribute(key):attribute(b,key,value);
    }
    if(busy){
     if(!labels.has(b))labels.set(b,{title:b.getAttribute('title'),'aria-label':b.getAttribute('aria-label')});
     const label=model.locale==='en'?'Stop loading':'Остановить загрузку';
     attribute(b,'title',label);attribute(b,'aria-label',label);
    }
    prop(b,'disabled',!item);prop(b.dataset,'loading',String(busy));attribute(b,'aria-busy',String(busy));
   }
  }
  function feedback(event){const b=event.target.closest?.('[data-pane-action="reload"],[data-action="reload"],[data-action="ai-reload"],[data-action="ai-preview-reload"]');if(!b||b.disabled)return;const item=state(b);
   if(b.dataset.loading!=='true'&&!item?.loading)return;
   event.preventDefault();event.stopImmediatePropagation();
   if(item?.loading)stop?.(item.id);sync();}
  doc.addEventListener('click',feedback,true);
  function fullscreen(active){
   const nativeMaximize=['win32','linux'].includes(root.MouseNative?.platform),selector='[data-action="fullscreen"],[data-settings-action="fullscreen"]',caption=active?'Выйти из полного экрана':'Полный экран';
   for(const b of doc.querySelectorAll(nativeMaximize?selector:'[data-window="zoom"],'+selector)){
    if(b.dataset.settingsAction==='fullscreen')prop(b,'textContent',caption);else renderFullscreen(b,active);
    attribute(b,'aria-pressed',String(!!active));prop(b,'title',caption+' · '+(nativeMaximize?'F11':'⌃⌘F'));attribute(b,'aria-label',b.title);
   }
  }
  function round(){for(const p of doc.querySelector('#stage').querySelectorAll('.pane')){const c=paneCorners({focused:!!model.focusPane,paneMode:model.appearance?.paneMode});for(const edge of ['top','bottom']){const name='--pane-round-'+edge,value=c[edge]+'px';if(p.style.getPropertyValue(name)!==value)p.style.setProperty(name,value);}}}
  sync();fullscreen(false);return{sync,fullscreen,round,dispose(){doc.removeEventListener('click',feedback,true);}};
 }
 root.createMouseChromeControls=install;
 if(typeof module!=='undefined')module.exports={paneCorners,fullscreenGlyph};
})(typeof globalThis!=='undefined'?globalThis:this);
