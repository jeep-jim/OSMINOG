'use strict';
globalThis.createMouseConnectionInbox=({N,model,show,status,changed})=>{
 if(N.platform!=='darwin'||typeof N.connectionInbox!=='function')return null;
 const d=document.createElement('dialog');d.id='connection-inbox-dialog';d.setAttribute('aria-labelledby','connection-inbox-title');
 d.innerHTML='<header><strong id="connection-inbox-title">Запрос на подключение</strong><button type="button" id="connection-inbox-close" aria-label="Закрыть">×</button></header><ul id="connection-inbox-list"></ul><p id="connection-inbox-status" role="status"></p>';
 document.body.append(d);
 const button=document.createElement('button');button.type='button';button.id='connection-requests-button';button.hidden=true;button.setAttribute('aria-haspopup','dialog');button.setAttribute('aria-controls',d.id);button.innerHTML=MouseChromeIcons.svg('port')+'<span class="connection-request-count"></span>';document.querySelector('#footer-right').prepend(button);
 const list=d.querySelector('ul'),message=d.querySelector('#connection-inbox-status'),seen=new Set();let incoming=[],busy=false,opening=false,alive=true;
 function paint(){
  button.hidden=!incoming.length||!!model.privateMode;button.title=model.locale==='en'?'Connection requests':'Запросы на подключение';button.setAttribute('aria-label',button.title+': '+incoming.length);button.querySelector('span').textContent=String(incoming.length);
  d.querySelector('#connection-inbox-title').textContent=model.locale==='en'?'Connection requests':'Запросы на подключение';
  list.replaceChildren();
  for(const item of incoming){
   const li=document.createElement('li'),name=document.createElement('strong'),detail=document.createElement('p'),actions=document.createElement('div'),open=document.createElement('button'),decline=document.createElement('button');
   name.textContent=item.peer.name;detail.textContent='Mouse ID '+item.peer.accountId+' · '+(item.purpose==='screen'?(model.locale==='en'?'Home sharing':'Показ Дома'):(model.locale==='en'?'Files':'Файлы'));
   open.type=decline.type='button';open.textContent=item.purpose==='screen'?(model.locale==='en'?'Open Port':'Открыть Порт'):(model.locale==='en'?'Open Flash':'Открыть Флэш');decline.textContent=model.locale==='en'?'Decline':'Отклонить';open.disabled=decline.disabled=busy;
   open.addEventListener('click',()=>void act(async()=>{d.close();await N.connectionInbox('open-surface',{surface:item.purpose==='screen'?'port':'files'});}));
   decline.addEventListener('click',()=>void act(async()=>{await N.connectionInbox('decline',{requestId:item.requestId});apply(await N.connectionInbox('state',{}));}));
   actions.append(open,decline);li.append(name,detail,actions);list.append(li);
  }
  if(!incoming.length&&d.open)d.close();
 }
 async function act(fn){if(busy)return;busy=true;message.textContent='';paint();try{await fn();}catch(error){message.textContent=error.message;status(error.message);}finally{busy=false;paint();}}
 async function open(){if(opening||d.open||!incoming.length||model.privateMode)return;opening=true;try{for(const item of incoming)seen.add(item.requestId);await show(d);}catch(error){status(error.message);}finally{opening=false;}}
 function maybeShow(){if(model.ready&&!model.privateMode&&document.hasFocus()&&!document.querySelector('dialog[open]')&&incoming.some(item=>!seen.has(item.requestId)))void open();}
 function apply(state){
  if(!alive)return;incoming=state?.available&&!model.privateMode?(state.incoming||[]).filter(item=>item&&['files','screen'].includes(item.purpose)&&item.expiresAt>Date.now()).slice(0,10):[];
  if(seen.size>100){seen.clear();for(const item of incoming)seen.add(item.requestId);}
  paint();maybeShow();
 }
 button.addEventListener('click',()=>void open());d.querySelector('#connection-inbox-close').addEventListener('click',()=>d.close());d.addEventListener('close',changed);
 d.addEventListener('click',event=>{if(event.target!==d)return;const r=d.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)d.close();});
 const remove=N.onConnectionRequests?.(apply);window.addEventListener('focus',maybeShow);
 void N.connectionInbox('state',{}).then(apply).catch(()=>{});
 return{sync(){paint();maybeShow();},destroy(){alive=false;remove?.();window.removeEventListener('focus',maybeShow);d.remove();button.remove();}};
};
