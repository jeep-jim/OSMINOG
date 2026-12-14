'use strict';
// One catalogue is shared by the main process and its trusted renderer. A
// command names an existing Mouse feature; it never contains script or IPC.
(function(root){
 const rows=[];
 const add=(id,label,action='open_panel',kind='click',textPolicy)=>rows.push(Object.freeze({id,label,action,kind,...(textPolicy?{textPolicy}:{})}));
 for(const [id,label]of Object.entries({overview:'Настройки',appearance:'Настройки оформления',surfaces:'Цвета панелей',workspace:'Комнаты и окна',privacy:'Приватность',imports:'Пароли и перенос',capture:'Настройки снимков',downloads:'Настройки загрузок',documents:'Настройки документов',about:'О Mouse'}))add('settings:'+id,label);
 for(const [id,label]of Object.entries({home:'Дом и комнаты',notebook:'Блокнот',history:'История окон',searches:'История поиска',bookmarks:'Закладки',downloads:'Загрузки',captures:'Снимки и текст',flash:'Флэш',layout:'Меню раскладки окон',voice:'Настройки голосовых команд'}))add('panel:'+id,'Открыть · '+label);
 add('panel:close','Закрыть открытые панели Mouse');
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
 add('notebook:create','Новая заметка · текст','write_note','type','note');
 add('notebook:append','Дополнить открытую заметку · текст','write_note','type','note');
 add('notebook:save','Сохранить открытую заметку','write_note');
 add('notebook:preview','Предпросмотр открытой заметки');
 add('notebook:edit','Редактор открытой заметки');
 add('notebook:list','Список заметок');
 const byId=new Map(rows.map(row=>[row.id,row]));
 function request(id,value=''){
  const item=byId.get(id);
  if(!item||typeof value!=='string')throw Error('Неизвестная функция Mouse.');
  if(item.kind==='click'&&value||item.kind==='type'&&(!value.trim()||value.length>20000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)))throw Error('Недопустимые параметры функции Mouse.');
  if(id==='aiWidth:set'&&(!/^\d{3}$/.test(value)||Number(value)<240||Number(value)>800||Number(value)%10!==0)||id==='zoom:set'&&(!/^[1-9]\d{1,2}$/.test(value)||Number(value)<25||Number(value)>500||Number(value)%5!==0))throw Error('Значение настройки вне допустимого диапазона или шага.');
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
  if(kind==='notebook')return api.notebook(target,value);
  if(kind==='capture')return api.capture();
  return api.panel(target);
 }
 const api=Object.freeze({catalogue:Object.freeze(rows),request,apply});
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.MouseHomeShell=api;
})(globalThis);
