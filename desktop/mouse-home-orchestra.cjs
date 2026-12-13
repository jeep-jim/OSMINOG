'use strict';
// The registry is profile-local. Only site names, HTTPS origins and denials
// survive restart. Each grant belongs to a specific live document.
const {randomUUID}=require('node:crypto');
const {availableWindows}=require('./mouse-home-reader.cjs');
const {eligibleReceiver,googleAI,googleSearchHost}=require('./mouse-home-web.cjs');
const {createSession}=require('./mouse-home-session.cjs');
const {grant}=require('./mouse-home-mcp.cjs');
const {runTask,shareWindows,sharePage,safeText,exactDestination}=require('./mouse-home-chat-runner.cjs');
const KEY='mouseAIOrchestrationV1';
const presets=[
 ['chatgpt.com','ChatGPT'],['chat.deepseek.com','DeepSeek'],['claude.ai','Claude'],
 ['gemini.google.com','Gemini'],['alice.yandex.ru','Алиса'],['alisa.yandex.ru','Алиса'],
 ['chat.qwen.ai','Qwen'],['chat.qwenlm.ai','Qwen'],['copilot.microsoft.com','Copilot'],
 ['chat.mistral.ai','Le Chat'],['grok.com','Grok'],['www.perplexity.ai','Perplexity'],
 ['perplexity.ai','Perplexity'],['kimi.com','Kimi'],['www.kimi.com','Kimi'],['poe.com','Poe']
];
const providerHost={chatgpt:'chatgpt.com',openai:'chatgpt.com',deepseek:'chat.deepseek.com',
 claude:'claude.ai',gemini:'gemini.google.com',alice:'alice.yandex.ru'};
function siteOf(provider,source){
 try{return provider?'https://'+providerHost[provider]:new URL(source.wc.getURL()).origin;}catch{return '';}
}
function originOf(value){
 try{
  if(typeof value!=='string'||value.length>8192||/[\s\\\p{Cc}\p{Cf}]/u.test(value)||!/^https:\/\//i.test(value))return '';
  const u=new URL(value);
  if(googleSearchHost(u)?u.port:value.length>2048)return '';
  return !u.username&&!u.password&&!u.hostname.endsWith('.')&&eligibleReceiver(u)?u.origin:'';
 }catch{return '';}
}
const display=(s,n)=>typeof s==='string'?s.replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,n):'';
function createOrchestra({browser,store,win,electron,ready,native=()=>null,off,notify,attach,configured,run=runTask}){
 const sites=new Map(),grants=new Map(),pins=new WeakMap();
 // Search hosts must not enter the origin-wide registry (including voice).
 // Keep the receiving origin visible, with one denial across Google aliases.
 const google={origin:'https://www.google.com',name:'Google AI Mode',custom:false,blocked:false};
 function provider(origin){
  if(sites.has(origin))return sites.get(origin);
  try{
   const url=new URL(origin);
   if(url.origin===origin&&url.protocol==='https:'&&!url.port&&googleSearchHost(url))return google;
  }catch{}
 }
 const sameSite=(a,b)=>a===b||provider(a)===google&&provider(b)===google;
 let watch,serial=Promise.resolve();
 function register(origin,name,custom){
  if(!origin||!name||provider(origin)||sites.size>=116)return false;
  sites.set(origin,{origin,name,custom,blocked:false});return true;
 }
 for(const [host,name] of presets)register('https://'+host,name,false);
 function restore(saved){
  if(!Array.isArray(saved))return;
  for(const row of saved.slice(0,117)){
   const origin=originOf(row?.origin);
   if(!origin||origin!==row.origin)continue;
   if(row.custom===true)register(origin,display(row.name,48),true);
   const site=provider(origin);
   if(row.blocked===true&&site)site.blocked=true;
  }
 }
 const blocked=origin=>provider(origin)?.blocked===true;
 const nativeSite=item=>siteOf(item.provider,item.source);
 function matchesNative(item,origin){
  return sameSite(nativeSite(item),origin)||(item.provider==='alice'&&origin==='https://alisa.yandex.ru');
 }
 function denyNative(provider,source){
  return blocked(siteOf(provider,source))||provider==='alice'&&blocked('https://alisa.yandex.ru')||
   !!(source.tab&&grants.has(source.tab.id));
 }
 function snapshot(tab){
  try{
   if(!ready()||!tab||tab.project!==browser.project||browser.tabs.get(tab.id)!==tab||
      tab.privateMode||tab.previewOf||tab.ephemeral||tab.internal||tab.provider||tab.error||tab.managedExtension||
      (tab.lane&&tab.lane!=='main'&&tab.lane!=='side'))return;
   const {bank,previews}=browser.mouseDesktops,wc=tab.view.webContents;
   const side=tab.lane==='side',room=bank.items.find(d=>d.id===bank.members[tab.id]);
   if(!room||previews?.locked||previews?.disposed||!bank.active||wc.isDestroyed()||
      wc.session!==browser.session||wc.isLoadingMainFrame()||(!side&&tab.siteColorPending))return;
   if(side&&(room.layout.aiId!==tab.id||!room.layout.aiOpen))return;
   const url=wc.getURL(),origin=originOf(url),site=provider(origin),frame=wc.mainFrame;
   if(site===google&&!googleAI(new URL(url))){pins.delete(tab);return;}
   if(!site||!frame||frame.detached||!Number.isInteger(frame.processId)||!Number.isInteger(frame.routingId)||
      (!side&&tab.siteColorDocument!==url))return;
   const old=pins.get(tab),epoch=tab.navigationEpoch;
   const same=old&&old.wc===wc&&old.frame===frame&&old.url===url&&old.epoch===epoch&&old.site===site&&
    old.bank===bank&&old.pid===frame.processId&&old.rid===frame.routingId&&old.side===side;
   if(same)return old;
   const value={tab,wc,frame,bank,side,url,origin,site,epoch,pid:frame.processId,rid:frame.routingId,pin:randomUUID()};
   pins.set(tab,value);return value;
  }catch{return undefined;}
 }
 function stop(g){
  if(!g||grants.get(g.id)!==g)return;
  grants.delete(g.id);g.controller.abort();g.remote?.stop();g.lease.stop();g.access?.stop();
  for(const [k,fn] of g.events)g.source.wc.removeListener(k,fn);
  pins.delete(g.source.tab);
  if(!grants.size){clearInterval(watch);watch=null;}
  notify();
 }
 function cancel(){
  for(const g of grants.values())stop(g);
 }
 function prune(){
  for(const g of grants.values()){
   if(!g.valid())stop(g);
   else if(g.remote&&!g.remote.usable())g.link?.detach();
  }
 }
 function nativeRow(){
  const item=native();if(!item)return null;
  const origin=nativeSite(item),id=item.options.aiId||'@native-api';
  const {mode,expiresAt}=item.lease.state();
  const bank=browser.mouseDesktops.bank;
  const site=provider(origin),room=bank.items.findIndex(d=>d.id===bank.members[id])+1;
  return {id,origin,room,side:true,pin:item.orchestraPin,name:site?.name||new URL(origin).host,
   title:item.provider?'API':item.draft?'Web':'@Mouse',mode:item.options.control?(mode==='session'?'session':'confirm'):'read',
   scope:item.options.scope,scopeRoom:bank.items.findIndex(d=>d.id===item.source.room)+1,ids:item.options.ids||[],busy:!!item.pending,expiresAt:expiresAt||0,active:true,native:true};
 }
 function row(source){
  const {bank,site,tab,pin,side}=source,id=tab.id,g=grants.get(id);
  let title=display(source.wc.getTitle(),96);
  if(!title||title.includes('://'))title=new URL(source.url).host;
  return {id,origin:source.origin,name:site.name,title,room:bank.items.findIndex(d=>d.id===bank.members[id])+1,
   side,pin,scopeRoom:bank.items.findIndex(d=>d.id===g?.roomId)+1,active:!!g,mode:g?.mode||'read',scope:g?.scope||'room',ids:g?.ids||[],
   connector:g?.link?.phase(),busy:!!g?.busy||g?.remote?.status().phase==='reading',shared:g?.shared===true,shareFailed:g?.shareFailed===true,expiresAt:g?.end||0,answer:g?.answer||'',error:g?.error||''};
 }
 const empty=()=>({enabled:false,chats:[],providers:[],windows:[]});
 function list(){
  if(!ready())return empty();
  prune();
  const chats=[],existing=nativeRow(),bank=browser.mouseDesktops.bank;
  if(existing)chats.push(existing);
  for(const tab of browser.tabs.values()){
   if(tab.id===existing?.id)continue;
   const source=snapshot(tab);
   if(source)chats.push(row(source));
  }
  const windows=availableWindows(browser,{live:true}).map(w=>({...w,room:bank.items.findIndex(d=>d.id===w.roomId)+1}));
  const providers=Array.from(sites.values(),p=>({...p}));
  const origins=new Set(chats.filter(c=>provider(c.origin)===google).map(c=>c.origin));
  if(!origins.size)origins.add(google.origin);
  for(const origin of origins)providers.push({...google,origin});
  return {enabled:true,providers,chats,windows};
 }
 function start(source,opt){
  const {scope,mode,minutes}=opt,ids=scope==='selected'?opt.ids:[],id=source.tab.id;
  if(scope==='room'&&opt.roomId!==browser.mouseDesktops.bank.active||!['read','confirm','session'].includes(mode)||!['selected','room','home'].includes(scope)||
     !Number.isInteger(minutes)||minutes<1||minutes>60||!Array.isArray(ids)||ids.includes(id)||ids.length>60||
     native()?.options.aiId===id||grants.has(id)||blocked(source.origin))throw Error();
  const control=mode!=='read',t=(ru,en)=>opt.locale==='en'?en:ru;
  const lease=createSession({control,mode:mode==='session'?'session':'each',minutes});
  const controller=new AbortController(),signal=controller.signal,clock=performance.now()+minutes*60000;
  const g={id,mode,scope,source,roomId:browser.mouseDesktops.bank.active,ids:[...ids],controller,lease,end:Date.now()+minutes*60000,events:[],t};
  const valid=g.valid=()=>grants.get(id)===g&&!signal.aborted&&lease.valid()&&Date.now()<g.end&&performance.now()<clock&&
    !blocked(source.origin)&&snapshot(source.tab)===source;
  const approve=g.approve=async({action,site,title,target,value},other,remote=false)=>{
   const running=()=>remote?g.remote?.status().phase==='reading'&&!g.busy:g.busy===true;
   if(!valid()||!control||!running()||other?.aborted)return false;
   if(!remote&&['navigate','open_room','open_adjacent','download'].includes(action)&&!exactDestination(g.taskText,value))return false;
   if(lease.allows(action))return true;
   const stop=AbortSignal.any([signal,...(other?[other]:[]),AbortSignal.timeout(45000)]);
   const details=[source.origin,site,title,action,target,value].filter(Boolean).map(v=>display(v,810)).join('\n');
   const result=await electron.dialog.showMessageBox(win,{title:'Mouse',type:'question',message:t('Разрешить действие ИИ?','Allow this AI action?'),
    detail:details,buttons:[t('Отмена','Cancel'),t('Разрешить один раз','Allow once')],defaultId:0,cancelId:0,noLink:true,signal:stop});
   return result.response===1&&!stop.aborted&&valid()&&running();
  };
  grants.set(id,g);
  try{
   const extras=control?require('./mouse-home-extras.cjs').createExtras({browser,win,electron,scope,lease,signal}):null;
   const indicate=require('./mouse-home-indicator.cjs').createIndicator({browser,win,electron,signal});
   g.access=grant({browser,options:{aiId:id,scope,ids:g.ids,control},valid,live:true,direct:true,emit:()=>{},approve,extras,indicate,
    sessionConsent:()=>lease.allows('send')});
   if(attach&&configured?.()&&source.origin==='https://chatgpt.com'&&
        /^\/(?:g\/[^/]+\/)?c\/[\w-]+\/?$/.test(new URL(source.url).pathname)){
    // A web task and a remote call must never share stale controls or
    // race a second action. The remote grant follows the original scope.
    g.reconnect=()=>{
     if(!valid()||source.bank.active!==g.roomId||g.busy)return false;
     g.link?.detach();g.remote?.stop();
     let remote;remote=g.remote=grant({browser,options:{aiId:id,scope,ids:g.ids,control},
      valid:()=>valid()&&(!remote||g.remote===remote),live:true,emit:notify,indicate,
      extras:control?require('./mouse-home-extras.cjs').createExtras({browser,win,electron,scope,lease,signal}):null,
      sessionConsent:()=>lease.allows('send'),
      approve:(request,other)=>approve(request,other,true)});
     const connection={...remote,run:async(job,cancel)=>{
      if(g.busy)return {failed:true,text:'Дождитесь окончания задачи в этом окне.'};
      return remote.run(job,cancel);
     }};
     g.link=attach(connection,signal,()=>{remote.stop();if(valid())notify();});
     return true;
    };
    if(!g.reconnect())throw Error();
   }
   const revoke=()=>stop(g);
   g.events=[['destroyed',revoke],['render-process-gone',revoke],
    ['did-start-navigation',(event,url,inPage,main)=>{if(event?.isMainFrame??main)revoke();}]];
   for(const [name,fn] of g.events)source.wc.on(name,fn);
   lease.start();
   if(!watch){watch=setInterval(prune,500);watch.unref?.();}
  }catch{stop(g);throw Error();}
 }
 function reason(g,e){
  const t=g.t;
  switch(e?.code){
   case 'NO_TEXT':return t('Не удалось прочитать текст выбранного окна. Проверьте загрузку страницы.','Could not read the selected window. Check that the page has loaded.');
   case 'NO_WINDOWS':return t('Нет других доступных окон. Проверьте выбранные окна и комнату.','No other windows are available. Check your selection and room.');
   case 'DRAFT':return t('В чате остался черновик. Сохраните его и освободите поле ввода.','The chat has a draft. Save it and clear the input.');
   case 'NO_INPUT':return t('Не найдено поле сообщения. Откройте беседу и проверьте вход на сайт.','No message field found. Open the conversation and check sign-in.');
   case 'NO_SEND':return t('Кнопка отправки недоступна. Проверьте поле сообщения в чате.','Send is unavailable. Check the message field in the chat.');
   case 'BUSY':return t('Дождитесь завершения ответа в этой беседе.','Wait for this chat to finish replying.');
   case 'NO_ECHO':return t('Сайт не подтвердил отправку. Проверьте историю чата перед повтором.','No delivery confirmation. Check the chat before retrying.');
   case 'NO_REPLY':return t('Не удалось прочитать полный ответ. Проверьте беседу перед повтором.','Could not read the full reply. Check the chat before retrying.');
   case 'BLOCKED':return t('Проверьте вложения, режим редактирования и доступность чата.','Check attachments, edit mode and chat availability.');
   default:return '';
  }
 }
 async function sendList(g,page=false){
  const signal=AbortSignal.any([g.controller.signal,AbortSignal.timeout(30000)]);
  g.busy=true;g.shareFailed=false;g.shared=false;g.error=g.answer='';
  try{
   await (page?sharePage:shareWindows)({source:g.source,signal,valid:g.valid,invoke:g.access.invoke,t:g.t});
   if(g.valid()&&!signal.aborted){
    g.shared=true;
    g.answer=page?g.t('Фрагмент появился в этой беседе.','The excerpt appeared in this conversation.'):g.t('Список появился в этой беседе. Для действий используйте «Поручить».','The list appeared in this chat. Use Ask for actions.');
   }
  }catch(e){
   if(g.valid()){
    g.shareFailed=true;
    g.error=reason(g,e)||g.t('Не удалось подтвердить передачу. Проверьте чат, свободно ли поле ввода и есть ли доступные окна.','Could not verify delivery. Check the chat for a sent list, a draft or no available windows.');
   }
  }finally{g.busy=false;if(g.valid())notify();else stop(g);}
 }
 async function task(g,text){
  const {source,scope,mode,approve,valid}=g;
  const signal=AbortSignal.any([g.controller.signal,AbortSignal.timeout(180000)]);
  g.busy=true;g.taskText=text;g.error=g.answer='';
  try{
   const answer=await run({source,signal,valid,mode,scope,text,invoke:g.access.invoke,
    visit:args=>require('./mouse-home-rooms.cjs').visitRoom({...args,scope,approve,browser,win,valid,signal})});
   if(valid()&&!signal.aborted)g.answer=answer;
  }catch(e){
   if(valid())g.error=reason(g,e)||g.t('Задача остановлена. Проверьте чат, поле ввода и результат перед повтором.','Task stopped. Check the chat, editor and outcome before retrying.');
  }finally{g.taskText='';g.busy=false;if(valid())notify();else stop(g);}
 }
 function endAll(origin){
  for(const g of grants.values())if(!origin||sameSite(g.source.origin,origin))stop(g);
  const item=native();if(item&&(!origin||matchesNative(item,origin)))off();
 }
 // The shell menu only offers setup. An existing matching grant can be
 // revoked here immediately; opening the menu can never grant permission.
 function contextItem(id,en){
  if(!ready())return;
  prune();
  const legacy=nativeRow(),entry=legacy?.id===id?legacy:null,s=snapshot(browser.tabs.get(id));
  if(!s&&!entry)return;
  const current=entry||row(s),g=grants.get(id);
  return {id:'mouse-context-ai-access',type:'checkbox',label:en?'AI connector access':'Доступ коннектора ИИ',
   checked:current.active,click(){
    if(!ready())return;
    if(entry){if(nativeRow()?.pin===entry.pin)off();return;}
    if(g){stop(g);return;}
    if(snapshot(s.tab)===s)win.webContents.send('mouse:home-access-state',{orchestra:true,open:id});
   }};
 }
 async function request(opt){
  if(!ready())return empty();
  const fail=(ru,en)=>({...list(),error:opt?.locale==='en'?en:ru});
  const error=()=>fail('Окно или права изменились. Обновите выбор.','Window or permission changed. Review your selection.');
  if(!opt||typeof opt!=='object'||JSON.stringify(opt).length>16384)return error();
  const {op,id,pin,origin}=opt;
  if(op==='list')return list();
  if(op==='strip'){
   const result=list();
   return {enabled:result.enabled,providers:result.providers,chats:result.chats.map(({answer,error,ids,title,...summary})=>summary)};
  }
  if(op==='stopAll'){endAll();notify();return list();}
  if(['add','block','remove'].includes(op)){
   const p=provider(origin);
   if(op==='add'){
    const key=originOf(typeof opt.url==='string'?opt.url.trim():''),name=display(opt.name,48);
    if(!key||!register(key,name||new URL(key).host,true))return fail('Проверьте адрес HTTPS. Возможно, сайт уже добавлен.','Check the HTTPS address. The site may already be listed.');
   }else if(op==='remove'&&p?.custom){endAll(origin);sites.delete(origin);}
   else if(op==='block'&&p&&typeof opt.blocked==='boolean'){p.blocked=opt.blocked;if(p.blocked)endAll(origin);}
   else return error();
   const values=[...sites.values(),google].filter(s=>s.custom||s.blocked).map(s=>({...s}));
   notify();
   const write=serial.then(()=>store.set({[KEY]:values}));
   serial=write.catch(()=>{});
   try{await write;}catch{return fail('Изменение действует до закрытия Mouse. Запись на диск не удалась.','Change applies until Mouse closes. Could not save settings.');}
   return list();
  }
  const original=nativeRow();
  if(op==='revoke'&&original&&original.id===id&&pin===original.pin){off();return list();}
  const g=grants.get(id);
  if(op==='revoke'&&g&&g.source.pin===pin){stop(g);return list();}
  const s=snapshot(browser.tabs.get(id));
  if(!s||pin!==s.pin||s.site.blocked)return error();
  if(op==='grant'){
   if(opt.share===true&&[...grants.values()].some(v=>v.busy||v.remote?.status().phase==='reading'))return fail('Дождитесь текущей задачи ИИ.','Wait for the other AI task.');
   try{start(s,opt);}catch{return error();}
   // The explicitly labelled combined button is the only grant that sends.
   if(opt.share===true)void sendList(grants.get(id));
  }else if(op==='pair'&&g?.valid()&&g.link?.phase()==='confirm'){
   if(!g.remote.confirm(opt.code))return fail('Код не совпал. Проверьте код из этой беседы.','Code did not match. Check the code from this chat.');
  }else if(op==='reconnect'&&g?.valid()&&g.link?.phase()==='error'){
   try{if(!g.reconnect())return error();}catch{return error();}
  }else if((op==='shareWindows'||op==='sharePage')&&g&&g.valid()&&!g.busy){
   if(op==='sharePage'&&(g.scope!=='selected'||g.ids.length!==1||g.ids[0]!==opt.windowId))return error();
   if([...grants.values()].some(v=>v.busy||v.remote?.status().phase==='reading'))return fail('Дождитесь текущей задачи ИИ.','Wait for the other AI task.');
   void sendList(g,op==='sharePage');
  }else if(op==='task'&&g&&g.valid()&&!g.busy&&safeText(opt.text,1500)){
   if([...grants.values()].some(v=>v.busy||v.remote?.status().phase==='reading'))return fail('Дождитесь текущей задачи ИИ или остановите её.','Wait for the other AI task or stop it first.');
   void task(g,opt.text.trim());
  }else return error();
  notify();return list();
 }
 return {request,restore,contextItem,cancel,denyNative,providers:()=>Array.from(sites.values(),p=>({...p}))};
}
module.exports={createOrchestra,KEY,originOf};
