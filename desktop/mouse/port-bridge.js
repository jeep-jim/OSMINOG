'use strict';
globalThis.createMousePortBridgeUI=({N,model:m,openAI,openPage,status,layout,document:doc=document})=>{
 if(typeof N.portBridge!=='function')return{clear(){}};
 const root=doc.createElement('section');root.id='port-ai-draft';root.hidden=true;root.innerHTML='<header><strong></strong><button type="button" data-port-draft="close" aria-label="Закрыть">×</button></header><textarea readonly></textarea><p></p><div><select aria-label="ИИ"><option value="deepseek">DeepSeek</option><option value="qwen">Qwen</option></select><button type="button" data-port-draft="insert"></button></div>';
 doc.querySelector('#ai-panel').prepend(root);let draft=null,busy=false;
 const tr=(ru,en)=>m.locale==='en'?en:ru,providers={deepseek:'https://chat.deepseek.com/',qwen:'https://chat.qwen.ai/'};
 function clear(){draft=null;root.querySelector('textarea').value='';root.hidden=true;layout();}
 globalThis.MousePortOpenLink=async url=>{if(m.privateMode)throw Error('Порт недоступен в инкогнито.');await openPage(url);return true;};
 globalThis.MousePortOpenAIDraft=async value=>{
  if(m.privateMode||!value||typeof value.text!=='string'||!providers[value.site])throw Error('Черновик Порта недоступен.');
  m.portSidebarId='';await openAI(providers[value.site]);if(m.privateMode)throw Error('Профиль изменился.');draft={id:value.id};root.querySelector('strong').textContent=tr('Текст с телефона','Text from your phone');root.querySelector('textarea').value=value.text;root.querySelector('select').value=value.site;
  root.querySelector('p').textContent=tr('Нажмите поле сообщения в ИИ и вставьте текст. Отправку подтвердите на сайте.','Click the AI message field, then insert. Submit on the website.');root.querySelector('[data-port-draft=insert]').textContent=tr('Вставить в сообщение','Insert into message');root.hidden=false;layout();return{draftOpened:true};
 };
 root.querySelector('select').onchange=event=>void openAI(providers[event.target.value]).catch(error=>status(error.message));
 root.querySelector('[data-port-draft=close]').onclick=()=>{clear();void N.portBridge('clear').catch(()=>{});};
 root.querySelector('[data-port-draft=insert]').onclick=async()=>{if(busy||!draft)return;busy=true;try{await N.portBridge('insert',{id:draft.id,tabId:m.aiId});clear();status(tr('Текст вставлен. Отправьте сообщение в ИИ.','Text inserted. Send the message in the AI chat.'));}catch(error){status(error.message);}finally{busy=false;}};
 return{clear};
};
