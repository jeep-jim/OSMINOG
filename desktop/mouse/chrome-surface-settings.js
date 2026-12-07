'use strict';
(function(root){
 const page=Object.freeze({id:'surfaces',title:'Панели и фон',description:'Свои цвета для верхней панели, нижней панели и пространства между окнами.',icon:'surfaces',tone:'pink'});
 const definitions=Object.freeze([
  {id:'top',title:'Верхняя панель',hint:'Панель навигации и вкладок',icon:'workspace',tone:'blue'},
  {id:'bottom',title:'Нижняя панель',hint:'Кнопки Дома и комнаты',icon:'settings',tone:'purple'},
  {id:'workspace',title:'Фон комнаты',hint:'Пространство между окнами Дома',icon:'appearance',tone:'pink'}
 ]);
 const presets=Object.freeze([
  {id:'slate',name:'Графит',light:['#E4E9F2','#C8D1E2'],dark:['#253144','#121B2A']},
  {id:'blue',name:'Океан',light:['#C5E4FF','#DCD9FF'],dark:['#174A70','#292754']},
  {id:'violet',name:'Лаванда',light:['#E9D8FF','#CCD9FF'],dark:['#51376B','#263C61']},
  {id:'rose',name:'Роза',light:['#FFE0E8','#F8D6C0'],dark:['#6C354D','#4B304B']},
  {id:'forest',name:'Лес',light:['#CFEBDC','#D7E8CE'],dark:['#1E5148','#243C42']},
  {id:'sand',name:'Песок',light:['#F3E6CA','#F2DCC8'],dark:['#594B30','#403C3D']}
 ]);
 const themePresets=Object.freeze([{id:'standard',label:'Стандартный',labelEn:'Standard'},{id:'lavender',label:'Сиреневый',labelEn:'Lavender'}]);
 function lavenderSurfaces(theme){
  const [panel,room]=theme==='dark'?['#222A3D','#3C3652']:['#CCD9FF','#E9D8FF'];
  return{top:{mode:'gradient',color:panel,endColor:room,angle:180,opacity:100},bottom:{mode:'gradient',color:panel,endColor:room,angle:0,opacity:100},workspace:{mode:'solid',color:room,endColor:room,angle:180,opacity:100}};
 }
 function parseHex(value){
  if(typeof value!=='string'||value.length>32)return null;
  const match=/^#?([a-f\d]{3}|[a-f\d]{6})$/i.exec(value.trim());
  return match?'#'+(match[1].length===3?Array.from(match[1],c=>c+c).join(''):match[1]).toUpperCase():null;
 }
 function markup({heading,platform}){
  const mac=['darwin','win32'].includes(platform);
  const colorControl=(def,field,label)=>{
   const suffix=field==='endColor'?'end-color':'color',id='surface-'+def.id+'-'+suffix,value=field==='endColor'?'#121B2A':'#253144',title=label+': '+def.title;
   return `<div class="surface-color-field" ${field==='endColor'?`data-surface-gradient="${def.id}"`:''}><label for="${id}-value" ${field==='color'?`data-surface-color-label="${def.id}"`:''}>${label}</label><div class="surface-color-control"><input type="color" id="${id}" data-surface="${def.id}" data-surface-field="${field}" value="${value}" aria-label="${title}"><input type="text" class="surface-color-code" id="${id}-value" data-surface="${def.id}" data-surface-hex="${field}" value="${value}" maxlength="32" spellcheck="false" autocomplete="off" autocapitalize="characters" aria-label="HEX · ${title}" aria-describedby="${id}-hint"><button type="button" class="surface-color-pick" data-surface="${def.id}" data-surface-pick="${field}" title="Взять цвет с экрана" aria-label="Пипетка · ${title}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 5 5 5M12 7l5 5-8 8H4v-5Z"/><path d="m15 6 3-3a2.1 2.1 0 0 1 3 3l-3 3"/></svg></button></div><div class="surface-color-actions"><button type="button" data-surface="${def.id}" data-surface-copy="${field}">Копировать</button><button type="button" data-surface="${def.id}" data-surface-paste="${field}">Вставить</button></div><small id="${id}-hint" class="surface-color-hint" aria-live="polite"></small></div>`;
  };
  const card=def=>`<section class="settings-card chrome-surface-card" data-settings-section="surface-${def.id}" data-pages="surfaces" data-keywords="${def.id} color gradient opacity цвет градиент прозрачность непрозрачность панель фон" hidden>
   ${heading(def.icon,def.tone,def.title,def.hint)}
   ${def.id==='workspace'?'':`<label class="settings-switch surface-glass-toggle" data-mac-glass><span class="settings-control-copy"><strong>Применить стекло</strong><small>Сохраняет выбранный цвет и добавляет прозрачность.</small></span><input id="surface-${def.id}-glass" type="checkbox" role="switch" data-surface-glass="${def.id}"></label>`}
   <div class="surface-mode" role="group" aria-label="Заливка: ${def.title}"><button type="button" data-surface="${def.id}" data-surface-mode="solid" aria-pressed="true">Один цвет</button><button type="button" data-surface="${def.id}" data-surface-mode="gradient" aria-pressed="false">Градиент</button></div>
   <div class="surface-presets" role="group" aria-label="Палитры: ${def.title}">${presets.map(p=>`<button type="button" class="surface-swatch" data-surface="${def.id}" data-surface-preset="${p.id}" aria-label="${p.name}: ${def.title}" title="${p.name}"><span aria-hidden="true"></span></button>`).join('')}</div>
   <div class="surface-colors">${mac?colorControl(def,'color','Цвет')+colorControl(def,'endColor','Второй цвет'):`<label for="surface-${def.id}-color"><span data-surface-color-label="${def.id}">Цвет</span><span class="surface-color-control"><input type="color" id="surface-${def.id}-color" data-surface="${def.id}" data-surface-field="color" value="#253144"><output id="surface-${def.id}-color-value" for="surface-${def.id}-color">#253144</output></span></label><label for="surface-${def.id}-end-color" data-surface-gradient="${def.id}"><span>Второй цвет</span><span class="surface-color-control"><input type="color" id="surface-${def.id}-end-color" data-surface="${def.id}" data-surface-field="endColor" value="#121B2A"><output id="surface-${def.id}-end-color-value" for="surface-${def.id}-end-color">#121B2A</output></span></label>`}</div>
   <div class="surface-slider" data-surface-gradient="${def.id}"><label for="surface-${def.id}-angle">Направление</label><output id="surface-${def.id}-angle-value" for="surface-${def.id}-angle">135°</output><input type="range" id="surface-${def.id}-angle" data-surface="${def.id}" data-surface-field="angle" min="0" max="359" step="1" value="135"></div>
   ${def.id==='workspace'?'':`<div class="surface-slider"><label for="surface-${def.id}-opacity" data-surface-opacity-label="${def.id}">Непрозрачность</label><output id="surface-${def.id}-opacity-value" for="surface-${def.id}-opacity">100%</output><input type="range" id="surface-${def.id}-opacity" data-surface="${def.id}" data-surface-field="opacity" min="0" max="100" step="1" value="100" aria-describedby="surface-${def.id}-opacity-hint"><small id="surface-${def.id}-opacity-hint">Прозрачность фона; текст и кнопки остаются читаемыми.</small></div>`}
  </section>`;
  return `<section class="settings-card surface-theme-card" data-settings-section="surface-theme" data-pages="surfaces" data-keywords="theme light dark темы светлая темная панели фон цвет" hidden>
   ${heading('surfaces','pink','Цвета для выбранной темы','Светлая и тёмная темы сохраняются отдельно.')}
   <div class="surface-theme-switch" role="group" aria-label="Тема для настройки"><button type="button" data-surface-theme="light" aria-pressed="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="4"></circle><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"></path></svg>Светлая</button><button type="button" data-surface-theme="dark" aria-pressed="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20.5 14A8.8 8.8 0 0 1 10 3.5 8.8 8.8 0 1 0 20.5 14Z"></path></svg>Тёмная</button><button type="button" data-surface-theme="glass" data-mac-glass aria-pressed="false">Стекло</button></div>
   ${mac?`<div class="surface-theme-presets" role="group" aria-label="Оформление выбранной темы">${themePresets.map(p=>`<button type="button" data-surface-theme-preset="${p.id}" aria-pressed="false">${p.label}</button>`).join('')}</div>`:''}
   <div class="surface-preview" aria-label="Предпросмотр оформления" role="img"><div class="surface-preview-top"><i></i><i></i><span></span></div><div class="surface-preview-workspace"><i></i><i></i><i></i></div><div class="surface-preview-bottom"><i></i><i></i><span></span><i></i></div></div>
   <div class="surface-theme-footer"><p id="surface-theme-note" class="hint">Изменения сразу видны в Доме.</p><button type="button" id="surface-theme-reset">Сбросить эту тему</button></div>
  </section>${definitions.map(card).join('')}`;
 }
 function create({dialog,model,setAppearance,setTheme,N={},status=()=>{}}){
  const A=root.MouseAppearance,$=selector=>dialog.querySelector(selector),$$=selector=>dialog.querySelectorAll(selector);
  const doc=dialog.ownerDocument||root.document,view=doc?.defaultView||root;
  let revision=0,picking=false;
  const theme=()=>model.theme==='dark'?'dark':'light';
  const surfaceOptions=name=>({platform:N.platform,workspace:doc?.querySelector('#workspace')?.getBoundingClientRect?.(),bounds:doc?.querySelector(name==='top'?'.toolbar':'#statusbar')?.getBoundingClientRect?.(),dpr:view.devicePixelRatio||1});
  const surface=(selected,name)=>A.getSurface(model.appearance,selected,name,surfaceOptions(name));
  function change(name,values){setAppearance(A.changeSurface(model.appearance,theme(),name,values,surfaceOptions(name)));sync();}
  function sync(){
   const selected=theme(),configured=!!model.appearance?.surfaces?.[selected];
   for(const button of $$('[data-surface-theme]'))button.setAttribute('aria-pressed',String(button.dataset.surfaceTheme===A.themeChoice(selected,model.appearance)));
   const lavender=lavenderSurfaces(selected),saved=model.appearance?.surfaces?.[selected];
   $('.surface-theme-presets')?.setAttribute('aria-label',model.locale==='en'?'Style for the selected theme':'Оформление выбранной темы');
   for(const button of $$('[data-surface-theme-preset]')){
    const p=themePresets.find(item=>item.id===button.dataset.surfaceThemePreset);
    button.textContent=model.locale==='en'?p.labelEn:p.label;
    const active=p.id==='standard'?!configured:definitions.every(({id})=>saved?.[id]&&Object.entries(lavender[id]).every(([key,value])=>saved[id][key]===value));
    button.setAttribute('aria-pressed',String(active));
   }
   const preview=$('.surface-preview');preview.dataset.theme=selected;
   for(const def of definitions){
    const name=def.id,value=surface(selected,name),glass=A.glassSettings(model.appearance)[name]===true;const material=$('#surface-'+name+'-glass');if(material)material.checked=glass;const opacityLabel=$('[data-surface-opacity-label="'+name+'"]');if(opacityLabel)opacityLabel.textContent=glass?'Насыщенность цвета':'Непрозрачность';
    for(const button of $$('[data-surface="'+name+'"][data-surface-mode]'))button.setAttribute('aria-pressed',String(button.dataset.surfaceMode===value.mode));
    for(const element of $$('[data-surface-gradient="'+name+'"]'))element.hidden=value.mode!=='gradient';
    $('[data-surface-color-label="'+name+'"]').textContent=value.mode==='gradient'?'Первый цвет':'Цвет';
    for(const field of ['color','endColor','angle','opacity']){
     const suffix=field==='endColor'?'end-color':field,input=$('#surface-'+name+'-'+suffix),output=$('#surface-'+name+'-'+suffix+'-value');if(!input)continue;
     const string=String(value[field]);if(input.value.toUpperCase()!==string.toUpperCase())input.value=string;
     if(output?.dataset?.surfaceHex){
      if(doc.activeElement!==output||output.dataset.colorTheme!==selected){output.value=string;output.setAttribute('aria-invalid','false');}
      output.dataset.colorTheme=selected;
     }else if(output)output.textContent=string+(field==='angle'?'°':field==='opacity'?'%':'');
    }
    for(const button of $$('[data-surface="'+name+'"][data-surface-preset]')){
     const p=presets.find(item=>item.id===button.dataset.surfacePreset),colors=p[selected];button.style.setProperty('--surface-swatch',A.surfaceCSS({...value,color:colors[0],endColor:colors[1],opacity:100}));button.setAttribute('aria-pressed',String(value.color===colors[0]&&(value.mode==='solid'||value.endColor===colors[1])));
    }
    let paint=glass?A.glassCSS(model.appearance,selected,name):A.surfaceCSS(value);
    if(['darwin','win32'].includes(N.platform)&&name!=='workspace'&&!glass&&!saved?.[name])paint=A.defaultChromeCSS(A.defaultChromePaint(model.appearance,selected,name,{workspace:{left:0,top:22,width:300,height:75},bounds:{left:0,width:300}}));
    preview.style.setProperty('--preview-'+name,paint);
   }
   $('#surface-theme-reset').disabled=!configured;
   $('#surface-theme-note').textContent=model.privateMode?'В инкогнито цвета действуют только в этой сессии.':configured?'Цвета настроены для этой темы.':'Используются стандартные цвета этой темы.';
   const material=model.materialState,glass=A.glassSettings(model.appearance);
   if(N.platform==='win32'&&(glass.top||glass.bottom)&&material&&!material.effective?.top&&!material.effective?.bottom)$('#surface-theme-note').textContent=material.reducedTransparency||material.highContrast?(model.locale==='en'?'Windows accessibility settings keep the panels opaque. Your colors are preserved.':'Настройки доступности Windows оставляют панели непрозрачными. Ваши цвета сохранены.'):(model.locale==='en'?'System glass is unavailable in this Windows session. Your colors are preserved.':'Системное стекло недоступно в этом сеансе Windows. Ваши цвета сохранены.');
  }
  for(const button of $$('[data-surface-theme]'))button.addEventListener('click',()=>{setTheme(button.dataset.surfaceTheme);sync();});
  for(const button of $$('[data-surface-theme-preset]'))button.addEventListener('click',()=>{
   const selected=theme(),id=button.dataset.surfaceThemePreset;
   setAppearance(id==='standard'?A.resetSurfaces(model.appearance,selected):{surfaces:{...model.appearance?.surfaces,[selected]:lavenderSurfaces(selected)}});sync();
  });
  for(const input of $$('[data-surface-glass]'))input.addEventListener('change',()=>{setAppearance({glass:{...A.glassSettings(model.appearance),[input.dataset.surfaceGlass]:input.checked}});sync();});
  for(const button of $$('[data-surface-mode]'))button.addEventListener('click',()=>change(button.dataset.surface,{mode:button.dataset.surfaceMode}));
  for(const button of $$('[data-surface-preset]'))button.addEventListener('click',()=>{const colors=presets.find(p=>p.id===button.dataset.surfacePreset)[theme()];change(button.dataset.surface,{color:colors[0],endColor:colors[1]});});
  for(const input of $$('[data-surface-field]'))input.addEventListener('input',()=>change(input.dataset.surface,{[input.dataset.surfaceField]:input.type==='range'?Number(input.value):input.value}));
  const code=(name,field)=>$('#surface-'+name+'-'+(field==='endColor'?'end-color':'color')+'-value');
  function notice(input,text,error=false){
   const hint=$('#'+input.id.replace(/-value$/,'-hint'));if(hint)hint.textContent=text;
   input.setAttribute('aria-invalid',String(error));
  }
  function commit(input,{final=false}={}){
   const value=parseHex(input.value);
   if(!value){if(final)notice(input,'Введите HEX: #A1B2C3',true);return false;}
   change(input.dataset.surface,{[input.dataset.surfaceHex]:value});notice(input,'');
   if(final)input.value=value;
   return true;
  }
  const context=()=>({theme:theme(),privateMode:model.privateMode,epoch:model.state?.snapshot?.epoch,revision});
  const current=saved=>saved.revision===revision&&saved.theme===theme()&&saved.privateMode===model.privateMode&&saved.epoch===model.state?.snapshot?.epoch&&dialog.open;
  for(const input of $$('[data-surface-hex]')){
   input.addEventListener('input',()=>commit(input));
   input.addEventListener('change',()=>commit(input,{final:true}));
   input.addEventListener('keydown',event=>{
    if(event.key==='Enter'){event.preventDefault();event.stopPropagation();commit(input,{final:true});}
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();input.value=surface(theme(),input.dataset.surface)[input.dataset.surfaceHex];notice(input,'');}
   });
  }
  async function clipboard(button,action){
   const field=button.dataset[action==='copy'?'surfaceCopy':'surfacePaste'],input=code(button.dataset.surface,field),saved=context(),draft=input.value;
   try{
    if(typeof N.colorClipboard!=='function')throw Error('Буфер обмена недоступен. Используйте '+(N.platform==='win32'?'Ctrl+C и Ctrl+V':'⌘C и ⌘V')+' в поле цвета.');
    if(action==='copy'&&!commit(input,{final:true}))return;
    const result=await N.colorClipboard(action,action==='copy'?parseHex(input.value):undefined);
    if(!current(saved)||action==='paste'&&input.value!==draft)return;
    if(action==='paste'){
     const value=parseHex(result?.color);if(!value)throw Error('В буфере нужен HEX: #A1B2C3');
     input.value=value;commit(input,{final:true});input.focus({preventScroll:true});input.select();
    }
    notice(input,action==='copy'?'Скопировано':'Цвет вставлен');
   }catch(error){if(current(saved)){notice(input,error.message,true);status(error.message);}}
  }
  for(const button of $$('[data-surface-copy]'))button.addEventListener('click',()=>void clipboard(button,'copy'));
  for(const button of $$('[data-surface-paste]'))button.addEventListener('click',()=>void clipboard(button,'paste'));
  async function pick(button){
   if(picking||typeof N.pickColor!=='function')return;
   const field=button.dataset.surfacePick,input=code(button.dataset.surface,field),saved=context(),main=$('.settings-main'),scrollTop=main?.scrollTop;
   picking=true;doc.body.classList.add('surface-color-picking');button.disabled=true;notice(input,'');
   const escape=event=>{if(event.key==='Escape')event.stopPropagation();};doc.addEventListener('keydown',escape,true);
   try{
    // Let the transparent shell paint once with Settings and its scrim absent.
    // Native sampling then sees the original page/chrome, without resizing it.
    await new Promise(resolve=>view.requestAnimationFrame(()=>view.requestAnimationFrame(resolve)));
    if(!current(saved))return;
    const result=await N.pickColor();
    if(!current(saved)||result?.cancelled)return;
    const value=parseHex(result?.color);if(!value)throw Error('Не удалось получить цвет.');
    input.value=value;commit(input,{final:true});notice(input,'Цвет выбран');
   }catch(error){if(current(saved)){notice(input,error.message,true);status(error.message);}}
   finally{
    doc.body.classList.remove('surface-color-picking');doc.removeEventListener('keydown',escape,true);button.disabled=false;picking=false;
    if(current(saved)){if(main)main.scrollTop=scrollTop;button.focus({preventScroll:true});}
   }
  }
  for(const button of $$('[data-surface-pick]')){button.disabled=typeof N.pickColor!=='function';button.addEventListener('click',()=>void pick(button));}
  $('#surface-theme-reset').addEventListener('click',()=>{setAppearance(A.resetSurfaces(model.appearance,theme()));sync();});
  sync();return Object.freeze({sync,cancel(){revision++;}});
 }
 const api=Object.freeze({page,definitions,presets,markup,create,parseHex});
 if(typeof module==='object'&&module.exports)module.exports=api;else root.MouseChromeSurfaceSettings=api;
})(globalThis);
