'use strict';
const path=require('node:path');
const {openNativeLocalConnection}=require('./mouse-local-native.cjs');
const names=['ChatGPT','Claude','Gemini','DeepSeek','Qwen','Ollama','Blender / Python','Другой локальный клиент'];
const {publishDescriptor}=require('./mouse-local-discovery.cjs');
function panel({browser,win,dialog,valid,resources=process.resourcesPath,platform=process.platform,publish=publishDescriptor,clipboard,update=require('./mouse-connector-update.cjs').updateConnector,open=openNativeLocalConnection}){
 let current,updating=false;
 const config=()=>({command:path.join(resources,'mouse-mcp','mouse-connector'),args:['--auto']});
 function snapshot(){
  if(!current)return {phase:'off'};
  const state=current.link?.state();
  return {name:current.name,phase:state?.phase||'waiting',...(typeof state?.control==='boolean'?{control:state.control}:{}),...(state?.scope?{scope:state.scope}:{})};
 }
 function stop(){
  const previous=current;current=null;
  previous?.abort.abort();void previous?.link?.close().catch(()=>{});
 }
 async function request(action,args){
  if(action==='stop'){stop();return {phase:'off'};}
  if(!valid()){stop();return {phase:'off'};}
  if(current?.link?.state().phase==='off')stop();
  if(action==='copy'&&platform==='darwin'&&resources&&clipboard){clipboard.writeText(JSON.stringify({mcpServers:{mouse:config()}},null,2));return {...snapshot(),notice:'Настройки MCP скопированы'};}
  if(action==='update'&&platform==='darwin'){if(updating)return {...snapshot(),notice:'Обновление уже проверяется'};updating=true;try{const notice=await update({dialog,win,valid});return {...snapshot(),notice};}catch(e){return {...snapshot(),error:e.message};}finally{updating=false;}}
  if(action==='confirm'&&current?.link&&!current.link.confirm(args.code))return {...snapshot(),error:'Проверьте код подключения'};
  if(action==='start'){
   const name=args.name;
   if(!names.includes(name)||current||!resources)return {phase:'error',error:'Проверьте выбранный клиент и завершите предыдущее подключение'};
   const item={name,abort:new AbortController(),room:browser.mouseDesktops.bank.active};
   current=item;
   const ownerValid=()=>current===item&&valid()&&browser.mouseDesktops.bank.active===item.room;
   try{
    const {response}=await dialog.showMessageBox(win,{type:'question',signal:item.abort.signal,buttons:['Отмена','Чтение','Чтение и управление'],cancelId:0,defaultId:0,
      message:name+' · Mouse Connector',detail:'Доступ к разрешённым окнам текущей комнаты на 15 минут. Клиент может передать данные выбранной модели. Каждое действие управления требует подтверждения. Название модели задаёте вы, Mouse не проверяет приложение по имени.'});
    if(!ownerValid()||![1,2].includes(response)){if(current===item)stop();return {phase:'off'};}
    const link=await open({browser,ownerValid,signal:item.abort.signal,options:{scope:'room',control:response===2,webTools:response===2,minutes:15},
      approve:async({site,title,action,target,value},signal)=>{
       if(!ownerValid()||signal?.aborted)return false;
       const answer=await dialog.showMessageBox(win,{type:'question',buttons:['Отмена','Разрешить'],defaultId:0,cancelId:0,
         message:name+' · '+action+' · '+site,detail:[title,target,value].filter(Boolean).join('\n')});
       return ownerValid()&&!signal?.aborted&&answer.response===1;
      }});
    if(!ownerValid()){await link.close();return {phase:'off'};}
    item.link=link;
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
   }catch{if(current===item)stop();return {phase:'error',error:'Локальное подключение недоступно'};}
  }
  return snapshot();
 }
 return {request,stop,busy:()=>!!current};
}
module.exports={panel};
