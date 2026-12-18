'use strict';
// One catalogue is shared by the main process and its trusted renderer. A
// command names an existing Mouse feature; it never contains script or IPC.
(function(root){
 const rows=[];
 const add=(id,label,action='open_panel',kind='click',textPolicy)=>rows.push(Object.freeze({id,label,action,kind,...(textPolicy?{textPolicy}:{})}));
 for(const [id,label]of Object.entries({overview:'Настройки',appearance:'Настройки оформления',surfaces:'Цвета панелей',workspace:'Комнаты и окна',privacy:'Приватность',imports:'Пароли и перенос',capture:'Настройки снимков',downloads:'Настройки загрузок',documents:'Настройки документов',about:'О Mouse'}))add('settings:'+id,label);
 for(const [id,label]of Object.entries({home:'Дом и комнаты',notebook:'Блокнот',history:'История окон',searches:'История поиска',bookmarks:'Закладки',downloads:'Загрузки',captures:'Снимки и текст',flash:'Флэш',layout:'Меню раскладки окон',voice:'Настройки голосовых команд'}))add('panel:'+id,'Открыть · '+label);
 add('panel:close','Закрыть открытые панели Mouse');
 for(const [id,label] of Object.entries({system:'Начать · системный звук',mic:'Начать · микрофон',both:'Начать · система и микрофон',silent:'Начать без звука',pause:'Пауза',resume:'Продолжить',stop:'Стоп и сохранить',status:'Состояние'}))add('record:'+id,'Запись экрана · '+label,id==='stop'?'native_file':'open_panel');
 add('record:mark','Запись · подсветить точку экрана [x,y] в %','apply_setting','type');
 add('record:clear','Запись · убрать подсветку','apply_setting');
 add('capture:editor','Открыть штатный скриншотер · отдельное подтверждение','open_capture');
 for(const [id,label]of Object.entries({light:'Светлая',dark:'Тёмная',glass:'Стекло'}))add('theme:'+id,'Тема · '+label,'apply_setting');
 add('language:ru','Язык Mouse · Русский','apply_setting');
 add('language:en','Язык Mouse · English','apply_setting');
 for(const [key,label]of Object.entries({blockAds:'Блокировка рекламы',syncWebsiteTheme:'Тема сайтов вместе с Mouse',showFavicons:'Значки сайтов',desktopGestures:'Жесты комнат',downloadBounce:'Подскок стрелки загрузок',downloadBadge:'Число новых загрузок'}))for(const enabled of [true,false])add('control:'+key+':'+(enabled?'on':'off'),label+' · '+(enabled?'Включить':'Выключить'),'apply_setting');
 add('pane:square','Окна · Прямые углы','apply_setting');
 add('pane:rounded','Окна · Скруглённые углы','apply_setting');
 for(const count of [1,2,3,4,6,8,9,12])add('layout:'+count,'Раскладка · '+count+' окон в текущей комнате','apply_setting');
 add('aiWidth:set','Ширина панели ИИ · 240–800 px, шаг 10','apply_setting','type');
 add('zoom:set','Масштаб всех страниц · 25–500 %, шаг 5','apply_setting','type');
 add('panel:tone','Открыть · Оттенки белого и чёрного');
 add('panel:inputLanguage','Открыть · Язык ввода');
 add('panel:startSettings','Открыть · Фон и закладки нового окна');
 add('input-language:select','Язык ввода · ru, en, точное имя или ID раскладки','apply_setting','type');
 add('tone:set','Оттенки · JSON {theme:light|dark|glass, whiteTone/blackTone:0..100, whiteTemperature/blackTemperature:-100..100}','apply_setting','type');
 add('tone:preset','Оттенки · JSON {theme:light|dark|glass, family:white|black, preset:имя|reset}','apply_setting','type');
 add('surface:set','Панели · JSON {theme:light|dark, surface:top|bottom|workspace, color/endColor:#RRGGBB, mode:solid|gradient, angle:0..359, opacity:0..100, glass:true|false}','apply_setting','type');
 add('surface:preset','Панели · JSON {theme:light|dark, surface:top|bottom|workspace|all, preset:slate|blue|violet|rose|forest|sand|standard|lavender}','apply_setting','type');
 for(const [id,label]of Object.entries({pin:'Закрепить выбранное окно',unpin:'Открепить выбранное окно',fullscreen:'Развернуть выбранное окно',restore:'Восстановить выбранное окно','split-x':'Разделить выбранное окно справа','split-y':'Разделить выбранное окно снизу',bookmark:'Добавить выбранное окно в закладки'}))add('window:'+id,label,'apply_setting');
 add('window:reopen','Вернуть последнюю закрытое окно · отдельное подтверждение','native_file');
 add('window:app-fullscreen','Развернуть окно Mouse на весь экран','apply_setting');
 add('window:app-restore','Выйти из полного экрана Mouse','apply_setting');
 add('ai:show','Показать панель ИИ','apply_setting');
 add('ai:hide','Скрыть панель ИИ','apply_setting');
 add('document:open','Открыть документ · выбрать файл на этом Mac','native_file');
 add('notebook:create','Новая заметка · текст','write_note','type','note');
 add('notebook:append','Дополнить открытую заметку · текст','write_note','type','note');
 add('notebook:save','Сохранить открытую заметку','write_note');
 add('notebook:preview','Предпросмотр открытой заметки');
 add('notebook:edit','Редактор открытой заметки');
 add('notebook:list','Список заметок');
 add('notebook:select','Открыть существующую заметку · точный ID или уникальное название','open_panel','type');
 add('notebook:rename','Переименовать открытую заметку · новое название','write_note','type');
 add('notebook:replace','Заменить текст открытой заметки','write_note','type','note');
 add('notebook:copy','Скопировать открытую заметку · отдельное подтверждение','native_clipboard');
 add('notebook:export-md','Сохранить открытую заметку в Markdown…','native_file');
 add('notebook:export-txt','Сохранить открытую заметку в TXT…','native_file');
 add('capture:tool','Скриншотер · инструмент move/select/arrow/line/text/ellipse/rect/pencil/marker','apply_setting','type');
 add('capture:region','Скриншотер · область исходного снимка [x,y,ширина,высота] в %','apply_setting','type');
 add('capture:draw','Скриншотер · JSON {tool,points:[[x,y],...],color:#RRGGBB,width:1..16,font:12..96,text} в %','apply_setting','type');
 for(const [id,label]of Object.entries({all:'Весь исходный снимок',undo:'Отменить правку снимка',redo:'Повторить правку снимка'}))add('capture:'+id,'Скриншотер · '+label,'apply_setting');
 add('capture:copy','Скриншотер · Скопировать PNG · отдельное подтверждение','native_clipboard');
 add('capture:save','Скриншотер · Сохранить PNG…','native_file');
 const byId=new Map(rows.map(row=>[row.id,row]));
 const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
 const integer=(value,min,max)=>Number.isInteger(value)&&value>=min&&value<=max;
 const point=value=>Array.isArray(value)&&value.length===2&&value.every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100);
 function parameters(id,value){
  const fail=()=>{throw Error('Недопустимые параметры функции Mouse.');};
  if(['notebook:select','notebook:rename','input-language:select'].includes(id)){
   if(value!==value.trim()||value.length>200||/[\r\n\t]/.test(value))fail();return value;
  }
  if(id==='record:mark'){let p;try{p=JSON.parse(value)}catch{fail()}if(!Array.isArray(p)||p.length!==2||!p.every(n=>Number.isFinite(n)&&n>=0&&n<=100))fail();return p}
  if(id==='capture:tool'){if(!['move','select','arrow','line','text','ellipse','rect','pencil','marker'].includes(value))fail();return value;}
  if(!['tone:set','tone:preset','surface:set','surface:preset','capture:region','capture:draw'].includes(id))return value;
  let p;try{p=JSON.parse(value);}catch{fail();}
  if(id==='capture:region'){
   if(!Array.isArray(p)||p.length!==4||!p.every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100)||p[2]<=0||p[3]<=0||p[0]+p[2]>100||p[1]+p[3]>100)fail();return p;
  }
  if(!plain(p))fail();
  const keys=Object.keys(p),only=allowed=>keys.every(k=>allowed.includes(k));
  if(id==='tone:set'){
   const fields=['whiteTone','blackTone','whiteTemperature','blackTemperature'];
   if(!['light','dark','glass'].includes(p.theme)||!only(['theme',...fields])||keys.length<2||fields.some(k=>Object.hasOwn(p,k)&&!integer(p[k],k.endsWith('Temperature')?-100:0,100)))fail();
  }else if(id==='tone:preset'){
   const presets={white:['soft','pure','paper','warm','cool','reset'],black:['classic','deep','graphite','warm','cool','reset']};
   if(!only(['theme','family','preset'])||keys.length!==3||!['light','dark','glass'].includes(p.theme)||!Object.hasOwn(presets,p.family)||!presets[p.family].includes(p.preset))fail();
  }else if(id==='surface:set'){
   const fields=['mode','color','endColor','angle','opacity','glass'];
   if(!['light','dark'].includes(p.theme)||!['top','bottom','workspace'].includes(p.surface)||!only(['theme','surface',...fields])||keys.length<3||
      Object.hasOwn(p,'mode')&&!['solid','gradient'].includes(p.mode)||['color','endColor'].some(k=>Object.hasOwn(p,k)&&(typeof p[k]!=='string'||!/^#[\da-f]{6}$/i.test(p[k])))||
      Object.hasOwn(p,'angle')&&!integer(p.angle,0,359)||Object.hasOwn(p,'opacity')&&!integer(p.opacity,0,100)||
      Object.hasOwn(p,'glass')&&(typeof p.glass!=='boolean'||p.surface==='workspace'))fail();
  }else if(id==='surface:preset'){
   if(!only(['theme','surface','preset'])||keys.length!==3||!['light','dark'].includes(p.theme)||!['top','bottom','workspace','all'].includes(p.surface)||
      !(p.surface==='all'?['standard','lavender']:['slate','blue','violet','rose','forest','sand','standard']).includes(p.preset))fail();
  }else if(id==='capture:draw'){
   const brush=['pencil','marker'].includes(p.tool),text=p.tool==='text';
   if(!only(['tool','points','color','width','font','text'])||!['arrow','line','text','ellipse','rect','pencil','marker'].includes(p.tool)||!Array.isArray(p.points)||
      p.points.length<(text?1:2)||p.points.length>(brush?64:text?1:2)||!p.points.every(point)||
      Object.hasOwn(p,'color')&&(typeof p.color!=='string'||!/^#[\da-f]{6}$/i.test(p.color))||Object.hasOwn(p,'width')&&!integer(p.width,1,16)||
      Object.hasOwn(p,'font')&&(!text||!integer(p.font,12,96))||text&&(typeof p.text!=='string'||!p.text.trim()||p.text.length>500||p.text.split('\n').length>20||/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(p.text))||!text&&Object.hasOwn(p,'text'))fail();
  }
  return p;
 }
 function request(id,value=''){
  const item=byId.get(id);
  if(!item||typeof value!=='string')throw Error('Неизвестная функция Mouse.');
  if(item.kind==='click'&&value||item.kind==='type'&&(!value.trim()||value.length>20000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)))throw Error('Недопустимые параметры функции Mouse.');
  if(id==='aiWidth:set'&&(!/^\d{3}$/.test(value)||Number(value)<240||Number(value)>800||Number(value)%10!==0)||id==='zoom:set'&&(!/^[1-9]\d{1,2}$/.test(value)||Number(value)<25||Number(value)>500||Number(value)%5!==0))throw Error('Значение настройки вне допустимого диапазона или шага.');
  if(item.kind==='type'&&!item.textPolicy&&value.length>800)throw Error('Слишком длинные параметры функции Mouse.');
  parameters(id,value);
  return {id,value};
 }
 async function apply(task,api){
  const {id,value}=request(task.id,task.value);
  const [kind,target,choice]=id.split(':');
  if(kind==='settings')return api.settings(target);
  if(kind==='theme')return api.theme(target);
  if(kind==='language')return api.language(target);
  if(kind==='control')return api.control(target,choice==='on');
  if(kind==='pane')return api.paneMode(target);
  if(kind==='layout')return api.layout(Number(target));
  if(kind==='aiWidth')return api.aiWidth(Number(value));
  if(kind==='zoom')return api.zoom(Number(value));
  if(kind==='input-language')return api.inputLanguage(parameters(id,value));
  if(kind==='tone')return api.tone(target,parameters(id,value));
  if(kind==='surface')return api.surface(target,parameters(id,value));
  if(kind==='window')return api.window(target);
  if(kind==='ai')return api.ai(target);
  if(kind==='document')return api.document();
  if(kind==='notebook')return api.notebook(target,value);
  if(kind==='capture')return api.capture(target,value);
  return api.panel(target);
 }
 const api=Object.freeze({catalogue:Object.freeze(rows),request,apply});
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.MouseHomeShell=api;
})(globalThis);
