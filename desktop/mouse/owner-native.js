'use strict';
globalThis.MouseCountries=["AD","AE","AF","AG","AI","AL","AM","AO","AQ","AR","AS","AT","AU","AW","AX","AZ","BA","BB","BD","BE","BF","BG","BH","BI","BJ","BL","BM","BN","BO","BQ","BR","BS","BT","BV","BW","BY","BZ","CA","CC","CD","CF","CG","CH","CI","CK","CL","CM","CN","CO","CR","CU","CV","CW","CX","CY","CZ","DE","DJ","DK","DM","DO","DZ","EC","EE","EG","EH","ER","ES","ET","FI","FJ","FK","FM","FO","FR","GA","GB","GD","GE","GF","GG","GH","GI","GL","GM","GN","GP","GQ","GR","GS","GT","GU","GW","GY","HK","HM","HN","HR","HT","HU","ID","IE","IL","IM","IN","IO","IQ","IR","IS","IT","JE","JM","JO","JP","KE","KG","KH","KI","KM","KN","KP","KR","KW","KY","KZ","LA","LB","LC","LI","LK","LR","LS","LT","LU","LV","LY","MA","MC","MD","ME","MF","MG","MH","MK","ML","MM","MN","MO","MP","MQ","MR","MS","MT","MU","MV","MW","MX","MY","MZ","NA","NC","NE","NF","NG","NI","NL","NO","NP","NR","NU","NZ","OM","PA","PE","PF","PG","PH","PK","PL","PM","PN","PR","PS","PT","PW","PY","QA","RE","RO","RS","RU","RW","SA","SB","SC","SD","SE","SG","SH","SI","SJ","SK","SL","SM","SN","SO","SR","SS","ST","SV","SX","SY","SZ","TC","TD","TF","TG","TH","TJ","TK","TL","TM","TN","TO","TR","TT","TV","TW","TZ","UA","UG","UM","US","UY","UZ","VA","VC","VE","VG","VI","VN","VU","WF","WS","YE","YT","ZA","ZM","ZW"];
(async()=>{
 const N=window.ownerAPI,$=s=>document.querySelector(s),panel=$('#mouse-control'),m={locale:await N.account('locale')};
 const tr=(ru,en)=>MouseLocale.label(m.locale==='en'?en:ru,{locale:m.locale});
 const control={active:false,role:'owner',mounted:new Set(),disposers:[],until:Infinity};
 const controlAllowed=(s,a)=>s===control&&s.role==="owner"&&a.startsWith("control-"),current=s=>s===control&&panel.isConnected,ended=()=>tr('Сеанс завершён. Чтобы продолжить, войди снова.','Session ended. Sign in again to continue.'),leaveControl=()=>N.account('quit').catch(()=>window.close());
  function openSection(session,section){
  if(!current(session))return;
  const names=['overview','people','tiles'];
  for(const name of names){
   const chosen=name===section;
   $('#mouse-control-'+name).hidden=!chosen;
   $('#mouse-control-tab-'+name).setAttribute('aria-pressed',String(chosen));
  }
  const target=section==='overview'?'ops':section;
  if(session.mounted.has(target))return;
  const module=section==='tiles'?globalThis.MouseTilesEditor:globalThis.MouseOps;
  const mount=section==='people'?module?.people:module?.mount;
  const host=$('#mouse-control-'+target);
  const call=async(action,payload={})=>{
   if(!current(session))throw Error(ended());
    if(!controlAllowed(session,action))throw Error(tr('Доступ только для просмотра.','View-only access.'));
   try{
    const result=await N.account(action,payload);
    if(!current(session))throw Error(ended());
    return result;
   }catch(error){
    if(control===session&&String(error?.message).includes('Сеанс завершён'))leaveControl(ended());
    throw error;
   }
  };
  try{
   if(typeof mount!=='function')throw Error();
    const dispose=mount.call(module,host,call,{role:session.role});
   if(typeof dispose==='function')session.disposers.push(dispose);
   session.mounted.add(target);
  }catch{host.textContent=tr('Этот раздел сейчас недоступен.','This section is currently unavailable.');}
 }
 function mountControl(session){
   const viewer=session.role==='viewer';
  panel.innerHTML=
   '<div class="mc-header"><h2 tabindex="-1">Mouse Control</h2><button type="button" id="mouse-control-exit">'+tr('Выйти','Sign out')+'</button></div>'+
    (viewer?'<p class="mc-caption" id="mouse-control-role">'+tr('Доступ для просмотра · изменения доступны владельцу.','View-only access · the owner manages changes.')+'</p>':'')+
   '<div class="mc-sections"><button type="button" id="mouse-control-tab-overview">'+tr('Обзор','Overview')+'</button>'+
   '<button type="button" id="mouse-control-tab-people">'+tr('Пользователи','Users')+'</button>'+
   '<button type="button" id="mouse-control-tab-tiles">'+tr('Офферы','Offers')+'</button></div>'+
   '<section id="mouse-control-overview">'+
    '<div class="mc-summary">'+
     '<div class="mc-stat"><span>'+tr('Аккаунты','Accounts')+'</span><strong id="mouse-control-accounts"></strong></div>'+
     '<div class="mc-stat"><span>'+tr('Устройства','Devices')+'</span><strong id="mouse-control-devices"></strong></div>'+
     '<div class="mc-stat"><span>'+tr('Сеансы Mouse','Mouse sessions')+'</span><strong id="mouse-control-sessions"></strong></div>'+
     '<div class="mc-stat"><span>'+tr('Сеансы владельца','Owner sessions')+'</span><strong id="mouse-control-controlSessions"></strong></div>'+
    '</div>'+
    '<p class="mc-caption">'+tr('Статистика по ID от 2. Устройства с действующей привязкой и неотозванные сеансы включают тех, кто сейчас офлайн.','Figures cover IDs 2 and up. Linked devices and unrevoked sessions include users who are offline.')+'</p>'+
    '<div class="mc-row"><small id="mouse-control-asof"></small><button type="button" id="mouse-control-refresh">'+tr('Обновить','Refresh')+'</button></div>'+
    '<div id="mouse-control-ops"></div>'+
    '<section class="mouse-account-card"><h3>Mouse ID 1</h3>'+
     (viewer?'<p id="mouse-control-name"></p>':'<form id="mouse-control-profile" autocomplete="off"><label for="mouse-control-name">'+tr('Имя','Name')+'<input id="mouse-control-name" type="text" maxlength="80" required autocomplete="off"></label><button type="submit" data-primary>'+tr('Сохранить','Save')+'</button></form>')+
     '<p id="mouse-control-status" role="status" aria-live="polite"></p>'+
     (viewer?'':'<button id="mouse-control-revoke" type="button">'+tr('Завершить другие сеансы панели','End other Control sessions')+'</button>'+
     '<div id="mouse-control-confirm" hidden><p>'+tr('Останется только текущий сеанс Mouse Control.','Only this Mouse Control session will remain.')+'</p>'+
      '<div class="mc-row"><button type="button" id="mouse-control-cancel">'+tr('Отмена','Cancel')+'</button><button type="button" id="mouse-control-accept">'+tr('Завершить','End sessions')+'</button></div></div>')+
    '</section>'+
    '<section class="mouse-account-card"><h3>'+tr('Журнал доступа','Access log')+'</h3><ol id="mouse-control-audit"></ol></section>'+
   '</section><section id="mouse-control-people" hidden></section><section id="mouse-control-tiles" hidden></section>';

  panel.hidden=false;session.active=true;
  for(const section of ['overview','people','tiles'])$('#mouse-control-tab-'+section).onclick=()=>openSection(session,section);
  $('#mouse-control-exit').onclick=()=>{if(control===session)leaveControl();};
  $('#mouse-control-refresh').onclick=()=>controlAction(session,'control-dashboard');
   if(!viewer){$('#mouse-control-profile').onsubmit=e=>{
   e.preventDefault();
   const name=$('#mouse-control-name').value.trim();
   if(!name||/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(name)){
    $('#mouse-control-status').textContent=tr('Проверь имя.','Check the name.');return;
   }
   return controlAction(session,'control-profile',{name});
  };
  const confirm=visible=>{$('#mouse-control-confirm').hidden=!visible;$('#mouse-control-revoke').hidden=visible;};
  $('#mouse-control-revoke').onclick=()=>confirm(true);
  $('#mouse-control-cancel').onclick=()=>confirm(false);
  $('#mouse-control-accept').onclick=()=>{confirm(false);return controlAction(session,'control-revoke-others');};
   }
  panel.querySelector('h2').hidden=true;
 }
 function showDashboard(session,data,started,action){
  if(!current(session))return;
   if(data?.accountId!==1||(data.role||'owner')!==session.role||
      session.role==='viewer'&&(data.viewerId!==session.viewerId||state?.accountId!==session.viewerId)||
      !Number.isSafeInteger(data.serverTime)||!Number.isSafeInteger(data.expiresAt)||typeof data.name!=='string'){
   leaveControl(ended());return;
  }
  session.until=Math.min(session.until,started+(data.expiresAt-data.serverTime));
  if(!current(session))return;
  const first=!session.active;
  if(first){mountControl(session);}
  const locale=m.locale,number=new Intl.NumberFormat(locale),date=new Intl.DateTimeFormat(locale,{dateStyle:'short',timeStyle:'medium'});
  for(const key of ['accounts','devices','sessions','controlSessions']){
   $('#mouse-control-'+key).textContent=Number.isSafeInteger(data[key])&&data[key]>=0?number.format(data[key]):'—';
  }
  $('#mouse-control-asof').textContent=tr('Данные на ','Updated ')+date.format(data.serverTime);
  const name=$('#mouse-control-name');
   if(session.role==='viewer')name.textContent=data.name;
   else if(first||action==='control-profile'||name.value===session.name)name.value=data.name;
  session.name=data.name;
   if(session.role!=='viewer')$('#mouse-control-revoke').disabled=!(data.controlSessions>1);
  const events=new Map([['login',tr('Вход','Sign-in')],['logout',tr('Выход','Sign-out')],['rename',tr('Смена имени','Name changed')],['revoke-others',tr('Завершение других сеансов','Other sessions ended')],['denied',tr('Отказ в доступе','Access denied')]]);
  const log=$('#mouse-control-audit');log.replaceChildren();
  if(Array.isArray(data.audit))for(const row of data.audit){
   if(!Number.isSafeInteger(row?.at)||Math.abs(row.at)>8640000000000000)continue;
   const item=document.createElement('li'),label=document.createElement('span'),timestamp=document.createElement('time');
   label.textContent=events.get(row.event)||tr('Событие','Event');timestamp.textContent=date.format(row.at);item.append(label,timestamp);log.append(item);
  }
  if(!log.children.length)log.textContent=tr('Нет записей.','No entries.');
  
  if(first)openSection(session,session.role==='viewer'?'overview':'tiles');
 }
 async function controlAction(session,action,payload={}){
   if(!current(session)||session.saving||!controlAllowed(session,action))return;
  session.saving=true;
  const controls=panel.querySelectorAll('#mouse-control-refresh,#mouse-control-profile button,#mouse-control-name,#mouse-control-accept');
  for(const item of controls)item.disabled=true;
  $('#mouse-control-status').textContent='';
  try{
   const started=Date.now(),data=await N.account(action,payload);
   showDashboard(session,data,started,action);
   if(current(session)&&action!=='control-dashboard')$('#mouse-control-status').textContent=action==='control-profile'?tr('Имя сохранено.','Name saved.'):tr('Другие сеансы завершены.','Other sessions ended.');
  }catch{if(current(session))$('#mouse-control-status').textContent=ended();}
  finally{session.saving=false;for(const item of controls)item.disabled=false;}
 }

 MouseLocale.apply(m.locale);
 N.locale(l=>{m.locale=l;MouseLocale.apply(l)});
 const start=Date.now();
 showDashboard(control,await N.account('control-dashboard'),start,'control-dashboard');
})().catch(e=>{document.body.textContent=e.message});