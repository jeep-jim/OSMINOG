'use strict';
globalThis.MouseTranslation=(()=>{
 const live=new WeakMap();
 function sync(pane,tab,locale,N,layout){
  const target=locale==='en'?'en':'ru',en=target==='en';
  const lang=en?tab?.translationEn:tab?.translationRu;
  const prior=live.get(pane);
  const show=!!tab?.translationId&&!tab.internal&&!tab.error&&!tab.loading&&typeof N.translatePage==='function'&&
   typeof lang==='string'&&/^[a-z]{2,3}$/.test(lang)&&lang!==target;
  const key=show?JSON.stringify([tab.id,tab.translationId,target,lang]):'';
  if((prior?.key||'')===key)return;
  if(prior){live.delete(pane);prior.row.remove();}
  if(!show){layout();return;}
  const make=(tag,cls,text)=>{
   const element=document.createElement(tag);element.className=cls;
   if(text)element.textContent=text;
   if(tag==='button')element.type='button';
   return element;
  };
  let language=lang.toUpperCase();
  try{const label=new Intl.DisplayNames([target],{type:'language'}).of(lang);
   if(label)language=label[0].toLocaleUpperCase(target)+label.slice(1);
  }catch{}
  const row=make('div','page-translation');
  row.setAttribute('role','group');row.setAttribute('data-mouse-literal-text','');
  row.setAttribute('aria-label',en?'Google Translate · '+language:'Google Переводчик · '+language);
  const source=make('span','page-translation-source',language);
  const translate=make('button','page-translation-action',en?'Translate to English':'Перевести на русский');
  const dismiss=make('button','page-translation-dismiss','×');
  dismiss.title=en?'Dismiss for this page':'Скрыть для этой страницы';
  dismiss.setAttribute('aria-label',dismiss.title);
  translate.title=en?'Open this page in Google Translate in a new tab. Google will receive its URL.':
    'Открыть перевод в новой вкладке. Google Переводчик получит адрес страницы.';
  translate.setAttribute('aria-description',translate.title);
  const entry={row,key};live.set(pane,entry);
  let busy=false;
  async function choose(event,action){
   event.stopPropagation();
   if(busy||!row.isConnected||live.get(pane)!==entry)return;
   busy=true;translate.disabled=dismiss.disabled=true;
   try{
    const accepted=await N.translatePage({action,id:tab.id,token:tab.translationId,target});
    if(accepted&&live.get(pane)===entry){row.remove();live.delete(pane);layout();}
   }catch{/* Navigation or a profile change invalidates the offer. */}
   finally{busy=false;translate.disabled=dismiss.disabled=false;}
  }
  translate.addEventListener('click',e=>void choose(e,'translate'));
  dismiss.addEventListener('click',e=>void choose(e,'dismiss'));
  row.append(source,translate,dismiss);
  pane.querySelector('.page-slot').before(row);
  layout();
 }
 return Object.freeze({sync});
})();
