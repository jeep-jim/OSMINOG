'use strict';
// Explicit, one-shot owner submission from the trusted Mouse renderer only.
// No background listener, pairing changes, server, API key or page-origin IPC.
const allowedOrigin=url=>{
 try{
  const u=new URL(url);
  if(u.protocol!=='https:'||u.port||u.username||u.password)return false;
  if(u.hostname==='chat.deepseek.com')return /^\/a\/chat\/s\/[\w-]+\/?$/.test(u.pathname);
  if(['alice.yandex.ru','alisa.yandex.ru'].includes(u.hostname))return /^\/chat\/[\w-]+\/?$/.test(u.pathname);
  if(u.hostname==='gemini.google.com')return /^\/(?:u\/\d+\/)?app\/[\w-]+\/?$/.test(u.pathname);
  if(u.hostname==='chatgpt.com')return /^\/(?:g\/[^/]+\/)?c\/[\w-]+\/?$/.test(u.pathname);
  return require('./mouse-home-web.cjs').googleAI(u);
 }catch{return false}
};
function sourceFor(browser,id){
 try{
  const bank=browser.mouseDesktops.bank,room=bank.current(),tab=browser.tabs.get(id),wc=tab?.view?.webContents;
  if(browser.privateMode!==false||browser.disposed||bank.active!==room.id||room.layout.aiId!==id||!room.layout.aiOpen||
    bank.members[id]!==room.id||tab?.lane!=='side'||tab.project!==browser.project||tab.previewOf||tab.error||
    !wc||wc.isDestroyed()||wc.session!==browser.session||wc.isLoadingMainFrame()||!allowedOrigin(wc.getURL()))return null;
  return {id,tab,wc,frame:wc.mainFrame,room:room.id,url:wc.getURL()};
 }catch{return null}
}
function allowedAction({action,target}){
 // Scope of the first experiment is deliberately smaller than ChatGPT's
 // personal connector. Never send messages, open payment/file dialogs,
 // record audio/video, alter settings or edit existing notes via this path.
 if(['click','type','scroll','back','forward','reload','focus_window'].includes(action))return true;
 if(action==='open_panel')return /^Mouse · (?:Открыть · Блокнот|Прочитать открытую заметку)/u.test(target||'');
 if(action==='write_note')return /^Mouse · (?:Новая заметка · текст|Сохранить открытую заметку)/u.test(target||'');
 return action==='open_capture';
}
function experiment({browser,win,electron,valid,canStart,runner,makeGrant,makeExtras,windows}){
 let current=null;
 const busy=()=>!!current;
 function stop(){const item=current;if(item){current=null;item.controller.abort();item.grant?.stop();}return {phase:'off'};}
 async function start(options){
  const fail=error=>({phase:'error',error});
  if(current||!valid()||!canStart())return fail('Сначала завершите другое подключение ИИ.');
  const source=sourceFor(browser,options.aiId);
  if(!source)return fail('Откройте поддерживаемую беседу в 13-м окне и дождитесь загрузки.');
  const text=typeof options.text==='string'?options.text.trim():'';
  if(!text||text.length>1500)return fail('Введите задачу до 1500 символов.');
  const run=runner||require('./mouse-home-chat-runner.cjs').runTask;
  const rows=(windows||require('./mouse-home-reader.cjs').availableWindows)(browser,{live:true})
    .filter(r=>r.roomId===source.room&&r.placed&&r.id!==source.id);
  if(!rows.length)return fail('В текущей комнате нет доступных окон. Откройте тестовое окно.');
  const controller=new AbortController(),item={controller,grant:null,source},signal=AbortSignal.any([controller.signal,AbortSignal.timeout(300000)]);
  current=item;
  const alive=()=>{const next=sourceFor(browser,source.id);return current===item&&!signal.aborted&&valid()&&next&&
    next.tab===source.tab&&next.wc===source.wc&&next.frame===source.frame&&next.url===source.url&&next.room===source.room;};
  const clean=v=>String(v||'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu,' ').slice(0,500);
  const watch=setInterval(()=>{if(!alive())controller.abort();},300);watch.unref?.();
  try{
   const host=new URL(source.url).hostname;
   const consent=await electron.dialog.showMessageBox(win,{type:'question',title:'Mouse · эксперимент',
    message:'Передать задачу веб-чату '+host+'?',
    detail:'Только выбранные сейчас окна этой комнаты (без других комнат): '+rows.map(r=>clean(r.site)).join(', ')+
      '. Текст задачи, разрешённых страниц и результаты могут быть переданы этому облачному сервису. Не используйте личные данные. Каждое действие управления подтверждается. Сессия до 5 минут.',
    buttons:['Отмена','Начать тест'],defaultId:0,cancelId:0,noLink:true,signal});
   if(!alive()||consent.response!==1)return {phase:'off',notice:'Тест отменён.'};
   const lease=require('./mouse-home-session.cjs').createSession({control:true,mode:'each',minutes:5});lease.start();
   const approve=async(details,commandSignal)=>{
    if(!alive()||!allowedAction(details)||commandSignal?.aborted)return false;
    const combined=AbortSignal.any([signal,AbortSignal.timeout(30000),...(commandSignal?[commandSignal]:[])]);
    const r=await electron.dialog.showMessageBox(win,{type:'question',title:'Mouse · '+host,
     message:'Разрешить одно действие веб-ИИ?',detail:[details.site,details.title,details.action,details.target,details.value].map(clean).filter(Boolean).join('\n'),
     buttons:['Отмена','Разрешить один раз'],defaultId:0,cancelId:0,noLink:true,signal:combined});
    return !combined.aborted&&!!alive()&&r.response===1;
   };
   const extras=(makeExtras||require('./mouse-home-extras.cjs').createExtras)({browser,win,electron,scope:'selected',lease,signal,shellEnabled:true});
   item.grant=(makeGrant||require('./mouse-home-mcp.cjs').grant)({browser,options:{aiId:source.id,scope:'selected',ids:rows.map(r=>r.id),control:true,shell:true},
    valid:()=>!!alive()&&lease.valid(),emit:()=>{},live:true,direct:true,approve,extras});
   const result=await run({source,signal,valid:()=>!!alive()&&lease.valid(),mode:'confirm',scope:'selected',text,invoke:item.grant.invoke});
   return alive()?{phase:'done',notice:'Ответ ИИ (проверьте действия): '+String(result).slice(0,2500)}:{phase:'off',notice:'Тест остановлен.'};
  }catch{return controller.signal.aborted||signal.aborted?{phase:'off',notice:'Тест остановлен.'}:fail('Не удалось подтвердить очередной шаг. Проверьте чат и состояние окна. Повторная отправка не выполнялась.');}
  finally{clearInterval(watch);item.grant?.stop();controller.abort();if(current===item)current=null;}
 }
 function request(action,options){
  if(action==='stop')return !current||current.source.id===options.aiId?stop():{phase:'error',error:'Задача выполняется в другом чате.'};
  if(action==='start')return start(options);
  return {phase:busy()?'reading':'off'};
 }
 return {request,stop,busy};
}
module.exports={experiment,sourceFor,allowedOrigin,allowedAction};
