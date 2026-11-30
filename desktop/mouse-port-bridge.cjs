'use strict';
const {randomUUID}=require('node:crypto');
const PROVIDERS=Object.freeze({deepseek:'https://chat.deepseek.com/',qwen:'https://chat.qwen.ai/'});
function webURL(value){const url=new URL(value);if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.href.length>8192)throw Error('Недопустимая ссылка Порта.');return url.href;}
function focusMessage(){
 const field=document.activeElement;if(!field||!field.isConnected||field.disabled||field.readOnly)return false;
 const bounds=field.getBoundingClientRect();if(bounds.width<10||bounds.height<10||getComputedStyle(field).visibility==='hidden')return false;
 if(field.localName==='textarea'){field.focus();field.setSelectionRange(field.value.length,field.value.length);return true;}
 if(field.isContentEditable&&field.getAttribute('contenteditable')!=='false'){
  field.focus();const selection=getSelection(),range=document.createRange();range.selectNodeContents(field);range.collapse(false);selection.removeAllRanges();selection.addRange(range);return true;
 }
 return false;
}
function install({win,entry,browser,ipcMain,trusted,isAllowed=()=>true,now=Date.now}){
 let draft=null,generation=0;
 function guard(ticket=generation){if(ticket!==generation||!isAllowed()||win.isDestroyed()||win.webContents.isDestroyed()||win.webContents.getURL()!==entry)throw Error('Порт больше не доступен в этом профиле.');}
 async function shell(method,args){const ticket=generation;guard(ticket);const result=await win.webContents.executeJavaScript('globalThis.'+method+'('+JSON.stringify(args)+')');guard(ticket);return result;}
 const clear=()=>{generation++;if(draft)draft.text='';draft=null;};
 const desk=()=>browser.mouseDesktops?.bank?.active;
 async function openLink(url){return shell('MousePortOpenLink',webURL(url));}
 async function sendToAI({text,site='deepseek'}){
  guard();if(typeof text!=='string'||!text.trim()||Buffer.byteLength(text)>262144)throw Error('Текст пустой или слишком большой.');
  if(!Object.hasOwn(PROVIDERS,site))throw Error('Выберите DeepSeek или Qwen.');
  clear();draft={id:randomUUID(),text,desk:desk(),expiresAt:now()+10*60*1000};
  try{return await shell('MousePortOpenAIDraft',{id:draft.id,text,site,url:PROVIDERS[site]});}catch(error){clear();throw error;}
 }
 async function call(action,args={}){
  guard();if(action==='clear'){clear();return{cleared:true};}
  if(action!=='insert'||!draft||args.id!==draft.id||draft.desk!==desk()||draft.expiresAt<=now())throw Error('Черновик Порта истёк. Выберите текст на телефоне снова.');
  if(draft.inserting)throw Error('Вставка уже выполняется.');
  const ticket=generation,ownedDraft=draft,tab=browser.tabs.get(args.tabId),wc=tab?.view?.webContents,bank=browser.mouseDesktops?.bank;
  if(!wc||wc.isDestroyed()||tab.project!==browser.project||tab.lane!=='side'||bank&&bank.members[tab.id]!==bank.active)throw Error('Откройте ИИ в правой панели.');
  const url=wc.getURL(),origin=new URL(url).origin;if(!Object.values(PROVIDERS).some(value=>new URL(value).origin===origin))throw Error('Этот черновик можно вставить только в DeepSeek или Qwen.');
  const epoch=tab.navigationEpoch||0,frame=wc.mainFrame,processId=frame?.processId,routingId=frame?.routingId;
  if(!frame||frame.detached)throw Error('Страница ИИ недоступна.');
  ownedDraft.inserting=true;
  try{
   if(!await wc.executeJavaScriptInIsolatedWorld(1296,[{code:'('+focusMessage.toString()+')()'}]))throw Error('Сначала нажмите поле сообщения в ИИ, затем «Вставить».');
   guard(ticket);if(wc.isDestroyed()||wc.getURL()!==url||ownedDraft.desk!==desk()||browser.tabs.get(tab.id)!==tab||tab.project!==browser.project||tab.lane!=='side'||bank&&bank.members[tab.id]!==bank.active||(tab.navigationEpoch||0)!==epoch||wc.mainFrame?.detached||wc.mainFrame?.processId!==processId||wc.mainFrame?.routingId!==routingId)throw Error('Страница ИИ изменилась. Повторите действие.');
   wc.focus();await wc.insertText(ownedDraft.text);guard(ticket);clear();return{inserted:true};
  }finally{ownedDraft.inserting=false;}
 }
 ipcMain.handle('mouse:port-bridge',(event,action,args)=>{trusted(event);return call(action,args);});
 win.once('closed',()=>{clear();ipcMain.removeHandler('mouse:port-bridge');});
 return{openLink,sendToAI,clear,call};
}
module.exports={install,PROVIDERS,webURL,focusMessage};
