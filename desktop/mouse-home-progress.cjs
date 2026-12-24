'use strict';
// Local event labels only. No page text, prompts, URLs, credentials or replies.
const names={
 visual_context:['Визуальный кадр','Visual context'],
 access:['Доступ к Дому','Home access'],stop:['Доступ отключён','Access disconnected'],
 task:['Поручение в 13-м окне','Task in window 13'],reply:['Ответ ИИ получен','AI reply received'],
 dialogue:['Диалог','Conversation'],peer:['Собеседник выбран','Conversation selected'],
 list_windows:['Список доступных окон','List shared windows'],read_window:['Чтение окна','Read window'],
 search_windows:['Поиск по окнам','Search windows'],window_controls:['Элементы окна','Window controls'],
 act_on_window:['Действие в окне','Window action'],switch_room:['Переход в комнату','Switch room'],
 preview_room:['Просмотр комнаты','Preview room'],connect_mouse:['Подключение ChatGPT','Connect ChatGPT']
};
function createProgress({now=Date.now,notify=()=>{}}={}){
 const entries=[];let sequence=0;
 function record({action,phase}){
  if(!Object.hasOwn(names,action)||!['working','done','error','stopped'].includes(phase))return;
  const last=entries.at(-1);
  // A task can contain several read/control events. Its terminal result
  // belongs to the latest unfinished task, not necessarily the last row.
  let previous=-1;
  if(phase!=='working')for(let i=entries.length-1;i>=0;i--){
   if(entries[i].action===action&&entries[i].phase==='working'){previous=i;break;}
  }
  if(previous<0&&last?.action===action&&last.phase===phase)return;
  const row={id:previous>=0?entries[previous].id:++sequence,at:now(),action,phase};
  if(previous>=0)entries[previous]=row;else entries.push(row);
  if(entries.length>60)entries.splice(0,entries.length-60);
  notify();
 }
 function settle(phase='stopped'){
  if(!['stopped','error'].includes(phase))return;
  const at=now();let changed=false;
  for(let i=0;i<entries.length;i++)if(entries[i].phase==='working'){
   entries[i]={...entries[i],at,phase};changed=true;
  }
  if(changed)notify();
 }
 return {record,settle,clear(){entries.length=0;notify();},read(locale='ru'){
  return entries.map(({action,...row})=>({...row,label:names[action][locale==='en'?1:0]}));
 }};
}
module.exports={createProgress};
