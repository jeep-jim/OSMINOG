'use strict';
const path=require('node:path');
const {openNativeLocalConnection}=require('./mouse-local-native.cjs');
const names=['ChatGPT','Claude','Gemini','DeepSeek','Qwen','Ollama','Blender / Python','Другой локальный клиент'];
const publishDescriptor=(...args)=>require('./mouse-local-discovery.cjs').publishDescriptor(...args);
function panel({webChannel=require("./mouse-claude-web.cjs").webChannel,browser,win,dialog,valid,resources=process.resourcesPath,platform=process.platform,publish=publishDescriptor,clipboard,update=(...args)=>require('./mouse-connector-update.cjs').updateConnector(...args),open=openNativeLocalConnection}){
 let current,updating=false;
 const config=()=>({command:path.join(resources,'mouse-mcp','mouse-connector'),args:['--auto']});
 function snapshot(){
  if(!current)return {phase:'off'};
  const state=current.link?.state();
  return {name:current.name,...(current.web?{web:true,ready:!!current.url}:{}),phase:state?.phase||'waiting',...(typeof state?.control==='boolean'?{control:state.control}:{}),...(state?.scope?{scope:state.scope}:{})};
 }
 function stop(){
  const previous=current;current=null;
  previous?.abort.abort();void previous?.link?.close().catch(()=>{});
 }
 async function request(action,args){
  if(action==='stop'){stop();return {phase:'off'};}
  if(!valid()){stop();return {phase:'off'};}
  if(current?.link?.state().phase==='off')stop();
  if(action==='copy-web'){
   if(!current?.web||!current.url||current.link?.state().phase!=='waiting'||!clipboard)return {...snapshot(),error:'Ссылка недоступна. Начните подключение заново.'};
   clipboard.writeText(current.url);
   return {...snapshot(),notice:'Ссылка скопирована. Вставьте её в настройках коннектора Claude, не в чат.'};
  }
  if(action==='copy'&&platform==='darwin'&&resources&&clipboard){clipboard.writeText(JSON.stringify({mcpServers:{mouse:config()}},null,2));return {...snapshot(),notice:'Настройки MCP скопированы'};}
  if(action==='update'&&platform==='darwin'){if(updating)return {...snapshot(),notice:'Обновление уже проверяется'};updating=true;try{const notice=await update({dialog,win,valid});return {...snapshot(),notice};}catch(e){return {...snapshot(),error:e.message};}finally{updating=false;}}
  if(action==='confirm'&&current?.link){
   if(!current.link.confirm(args.code))return {...snapshot(),error:'Проверьте код подключения'};
   current.confirmed=true;
  }
  if(action==='start'){
   const name=args.name;
   if(!names.includes(name)||current||!resources)return {phase:'error',error:'Проверьте выбранный клиент и завершите предыдущее подключение'};
   const web=args.web===true;
   const target=web&&browser.tabs?.get(args.aiId);
   const owns=(paired=false)=>{
    if(!web)return true;
    try{
     const bank=browser.mouseDesktops.bank,layout=bank.current().layout,wc=target.view.webContents;
     return ['darwin','linux','win32'].includes(platform)&&name==='Claude'&&browser.tabs.get(args.aiId)===target&&target.lane==='side'&&
      !target.previewOf&&!browser.privateMode&&!browser.disposed&&target.project===browser.project&&
      (paired||layout.aiOpen&&layout.aiId===args.aiId)&&!wc.isDestroyed()&&wc.session===browser.session&&new URL(wc.getURL()).origin==='https://claude.ai';
    }catch{return false;}
   };
   if(!owns())return {phase:'off',error:'Откройте Claude в 13-м окне.'};
   const item={name,web,abort:new AbortController(),room:browser.mouseDesktops.bank.active};
   current=item;
   const paired=()=>web&&item.confirmed===true;
   const ownerValid=()=>current===item&&valid()&&owns(paired())&&(paired()||browser.mouseDesktops.bank.active===item.room);
   try{
    const {response}=await dialog.showMessageBox(win,{type:'question',signal:item.abort.signal,buttons:['Отмена','Чтение','Чтение и управление'],cancelId:0,defaultId:0,
      message:web?'Claude в браузере · до отключения':name+' · Mouse Connector',detail:web?
      'Mouse откроет временный HTTPS-адрес через Cloudflare. После подтверждения кода Claude сможет запрашивать данные разрешённых окон этой комнаты. Данные проходят через Cloudflare и Anthropic. Подключение доступно на уровне коннектора, не только одного чата. При выборе управления Mouse не будет повторно спрашивать разрешение в этой комнате. Отключить доступ можно в панели Mouse. Не передавайте ссылку другим людям.':'Доступ к разрешённым окнам текущей комнаты на 15 минут. Клиент может передать данные выбранной модели. Каждое действие управления требует подтверждения. Название модели задаёте вы, Mouse не проверяет приложение по имени.'});
    if(!ownerValid()||![1,2].includes(response)){if(current===item)stop();return {phase:'off'};}
    const link=await open({browser,ownerValid,
      ...(web?{channelFactory:async params=>{
       const channel=await webChannel({...params,resources});
       item.url=channel.url;return channel;
      }}:{}),signal:item.abort.signal,options:{scope:'room',control:response===2,webTools:response===2,...(web?{persistentRoom:true}:{minutes:15})},
      approve:async({site,title,action,target,value},signal)=>{
       if(!ownerValid()||signal?.aborted)return false;
       if(web)return response===2&&paired()&&browser.mouseDesktops.bank.active===item.room;
       const answer=await dialog.showMessageBox(win,{type:'question',buttons:['Отмена','Разрешить'],defaultId:0,cancelId:0,
         message:name+' · '+action+' · '+site,detail:[title,target,value].filter(Boolean).join('\n')});
       return ownerValid()&&!signal?.aborted&&answer.response===1;
      }});
    if(!ownerValid()){await link.close();return {phase:'off'};}
    item.link=link;
    if(web)return snapshot();
    // macOS uses a stable local command. The one-use descriptor remains
    // private and is discovered only on connect_mouse, never on tools/list.
    if(platform==='darwin'){
     await publish(link.descriptorPath);
     if(!ownerValid()){await link.close();return {phase:'off'};}
     if(name!=='Claude')await dialog.showMessageBox(win,{type:'info',message:'Mouse Connector · '+name,
      detail:name==='Blender / Python'?'Python SDK: '+path.join(resources,'mouse-mcp','mouse_connector.py')+'\nУкажите путь к Mouse Connector в SDK. Вызовите connect_mouse и подтвердите код в Mouse.':
       'Один раз добавьте эту конфигурацию в совместимый локальный MCP-клиент. Node.js отдельно не нужен. Вызовите connect_mouse и подтвердите код в Mouse. Название клиента не означает, что его веб-версия поддерживает MCP.\n'+JSON.stringify({mcpServers:{mouse:config()}},null,2)});
    }else{
     await dialog.showMessageBox(win,{type:'info',message:'Настройка локального клиента MCP · '+name,
       detail:'Добавьте сервер stdio в совместимый локальный клиент с Node.js. Вызовите connect_mouse и введите код в Mouse. Не отправляйте настройки в чат.\n'+
        JSON.stringify({command:'node',args:[path.join(resources,'mouse-mcp','mouse-local-stdio.cjs'),'--descriptor',link.descriptorPath]},null,2)});
    }
   }catch(e){if(current===item)stop();return {phase:'error',error:web&&e?.httpStatus===530?'Cloudflare HTTP 530. Публичный адрес MCP недоступен. Ссылка не выдана.':web?'Не удалось открыть временный адрес Cloudflare. Проверьте сеть или VPN и повторите.':'Локальное подключение недоступно'};}
  }
  return snapshot();
 }
 return {request,stop,busy:()=>!!current};
}
module.exports={panel};
