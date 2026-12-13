'use strict';
globalThis.MouseTranslation=(()=>{
 const live=new WeakMap();
 const targets='en ru uk hi fa tr pt kk uz ar ur id es it fr de zh-CN ms ja ko zh-TW az hy ka ky tg mn be pl cs sk ro hu bg sr hr sl lt lv et fi sv da no nl el he sw vi th bn ta te mr gu ml pa ne my km lo tl ca eu gl af sq mk is ga cy ps am'.split(' ');
 const names=new Map();
 function native(code){
  if(!names.has(code)){
   let name=code;
   try{
    const tag=code==='tl'?'fil':code;
    name=new Intl.DisplayNames([tag],{type:'language'}).of(tag)||code;
    name=name[0].toLocaleUpperCase(tag)+name.slice(1);
   }catch{}
   names.set(code,name);
  }
  return names.get(code);
 }
 function sync(pane,tab,locale,N,layout){
  const target=locale==='en'?'en':'ru',en=target==='en';
  const lang=en?tab?.translationEn:tab?.translationRu;
  const status=tab?.translationStatus;
  const labels={
   working:en?['Translating…','Cancel','original']:['Переводим…','Отменить','original'],
   done:en?['Translated','Show original','original']:['Переведено','Показать оригинал','original'],
   partial:en?['Partly translated','Show original','original']:['Переведено частично','Показать оригинал','original'],
   empty:en?['No translatable text','Try again','translate']:['Нет текста для перевода','Повторить','translate'],
   error:en?['Translation failed','Try again','translate']:['Перевод недоступен','Повторить','translate']
  };
  const mode=Object.hasOwn(labels,status)?labels[status]:null;
  const prior=live.get(pane);
  const show=!!tab?.translationId&&!tab.internal&&!tab.error&&!tab.loading&&typeof N.translatePage==='function'&&
   (mode||typeof lang==='string'&&/^[a-z]{2,3}$/.test(lang)&&lang!==target);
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
  let language=mode?mode[0]:lang.toUpperCase();
  if(!mode)try{const label=new Intl.DisplayNames([target],{type:'language'}).of(lang);
   if(label)language=label[0].toLocaleUpperCase(target)+label.slice(1);
  }catch{}
  const row=make('div','page-translation');
  row.setAttribute('role','group');row.setAttribute('data-mouse-literal-text','');
  row.setAttribute('aria-label',en?'Page translation · '+language:'Перевод страницы · '+language);
  const source=make('span','page-translation-source',language);
  const translate=make('button','page-translation-action',mode?mode[1]:en?'Translate to English':'Перевести на русский');
  const current=targets.includes(tab.translationTarget)?tab.translationTarget:target;
  const picker=make('select','page-translation-language');
  picker.setAttribute('aria-label',en?'Translate to':'Язык перевода');
  picker.title=(en?'Translate to ':'Язык перевода — ')+native(current);
  picker.disabled=status==='working';
  for(const code of [target,...targets.filter(c=>c!==target)]){
   const option=make('option','',native(code));option.value=code;option.dir='auto';option.lang=code;
   option.selected=code===current;picker.append(option);
  }
  const refresh=make('button','page-translation-refresh','↻');
  refresh.title=en?'Translate newly loaded text':'Перевести новый текст';
  refresh.setAttribute('aria-label',refresh.title);
  const dismiss=make('button','page-translation-dismiss','×');
  dismiss.title=en?'Dismiss for this page':'Скрыть для этой страницы';
  dismiss.setAttribute('aria-label',dismiss.title);
  translate.title=mode?.[2]==='original'?mode[1]:en?
    'Translate here. Google or GTranslate receives page text without the URL or input values.':
    'Перевести на месте. Google или GTranslate получит текст страницы без её адреса и содержимого полей ввода.';
  if(mode){row.dataset.state=status;row.setAttribute('aria-live','polite');source.title=language;}
  translate.setAttribute('aria-description',translate.title);
  const entry={row,key};live.set(pane,entry);
  let busy=false;
  async function choose(event,action,selected){
   event.stopPropagation();
   if(busy||!row.isConnected||live.get(pane)!==entry)return;
   busy=true;translate.disabled=dismiss.disabled=picker.disabled=refresh.disabled=true;
   try{
    const accepted=await N.translatePage({action,id:tab.id,token:tab.translationId,target,...(selected?{language:selected}:{})});
    if(accepted&&live.get(pane)===entry){row.remove();live.delete(pane);layout();}
   }catch{/* Navigation or a profile change invalidates the offer. */}
   finally{busy=false;translate.disabled=dismiss.disabled=refresh.disabled=false;picker.disabled=status==='working';picker.value=current;}
  }
  translate.addEventListener('click',e=>void choose(e,mode?mode[2]:'translate'));
  dismiss.addEventListener('click',e=>void choose(e,'dismiss'));
  picker.addEventListener('change',e=>void choose(e,'language',picker.value));
  refresh.addEventListener('click',e=>void choose(e,'refresh'));
  row.append(source,picker);
  if(status==='done'||status==='partial')row.append(refresh);
  row.append(translate,dismiss);
  pane.querySelector('.page-slot').before(row);
  layout();
 }
 return Object.freeze({sync});
})();
