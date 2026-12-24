'use strict';
// This controller belongs only to Mouse's trusted desktop shell. A website
// cannot enable access or read the local picker. Native code verifies each grant.
globalThis.createMouseHomeAccess=({N,model:m,selected,layout})=>{
 if(N.platform!=='darwin'||typeof N.homeAccess!=='function'||typeof N.onHomeAccess!=='function')return;
 const slot=document.querySelector('#ai-slot'),start=slot.querySelector('.empty');
 const panel=document.createElement('section');
 panel.id='home-access';panel.hidden=true;panel.setAttribute('data-mouse-literal-text','');
 panel.setAttribute('data-mouse-input-correction','off');
 panel.innerHTML=`
  <div id="home-access-head" class="home-access-head">
   <input id="home-access-switch" type="checkbox" role="switch" aria-describedby="home-access-note home-access-control-note home-access-disclosure" disabled>
   <button type="button" id="home-access-toggle" aria-controls="home-access-hub" aria-expanded="false">
    <span class="home-access-dot" aria-hidden="true"></span>
    <span id="home-access-label" role="status" aria-live="polite" aria-atomic="true"><span id="home-access-status"></span><span id="home-access-target"></span></span>
    <span id="home-access-count" hidden></span>
    <span id="home-access-settings-label" hidden></span>
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
   </button>
  </div>
  <div id="home-access-choice" hidden>
   <button type="button" id="home-access-chat-mode"></button>
   <button type="button" id="home-access-app-mode"></button>
  </div>
  <details id="home-access-local" hidden>
    <summary>Mouse Connector · локальные приложения</summary>
    <p>Для совместимых MCP-клиентов и Python-приложений. Подключайте локально, без сервера Mouse. Доступ на 15 минут к текущей комнате. Каждое действие управления подтверждается.</p>
    <div hidden class="access-overview" id="home-access-overview"><strong id="home-access-benefit"></strong><span id="home-access-requirement"></span></div>
    <p id="home-access-local-guide" hidden></p>
    <select id="home-access-model" aria-label="Локальный клиент"><option>ChatGPT</option><option>Claude</option><option>Gemini</option><option>DeepSeek</option><option>Qwen</option><option>Ollama</option><option>Blender / Python</option><option>Другой локальный клиент</option></select>
    <button type="button" id="home-access-local-start">Подключить</button>
    <input id="home-access-local-code" aria-label="Код MCP" maxlength="6" inputmode="numeric" autocomplete="off" placeholder="Код MCP">
    <button type="button" id="home-access-local-confirm">Подтвердить</button>
    <button type="button" id="home-access-local-stop">Отключить MCP</button>
    <details id="home-access-local-advanced" hidden><summary>Настройки для разработчиков</summary>
    <p hidden id="home-access-desktop-help"></p>
    <button type="button" id="home-access-local-copy">Скопировать настройки MCP</button>
    <button type="button" id="home-access-local-update">Обновить коннектор</button>
    </details>
    <output id="home-access-local-status" aria-live="polite"></output>
   </details>
  <div id="home-access-hub" hidden>
   <p id="home-access-intro" hidden></p>
   <p id="home-access-error" role="alert" hidden></p>
   <p id="home-access-hub-current"></p>
   <p id="home-access-hub-guide"></p>
   <details id="home-access-log134" hidden><summary>Журнал автодиалога</summary><pre id="home-access-events134" style="white-space:pre-wrap;overflow:auto;max-height:180px;font:12px/1.5 system-ui"></pre></details>
   <div id="home-access-hub-dialogue" hidden><span id="home-access-hub-dialogue-status"></span><button type="button" id="home-access-hub-stop"></button></div>
  <div id="home-access-quick" hidden>
   <button id="home-access-rights" type="button"></button>
   <button id="home-access-end-dialog" type="button" hidden></button>
   <button id="home-access-mic" type="button"></button>
   <span id="home-access-clock" hidden></span>
   <button type="button" id="home-access-stop" hidden></button>
  </div>
  <div id="home-access-dialog-report" role="status" hidden></div>
  <div id="home-access-options" hidden>
   <fieldset id="home-access-scopes">
    <label><input type="radio" name="home-access-scope" value="home"><span id="home-access-all"></span></label>
    <label><input type="radio" name="home-access-scope" value="room" checked><span id="home-access-room"></span></label>
    <label id="home-access-selected"><input type="radio" name="home-access-scope" value="selected"><span id="home-access-pick"></span></label>
   </fieldset>
   <div id="home-access-windows" hidden></div>
   <label id="home-access-control-choice"><input id="home-access-control" type="checkbox" autocomplete="off"><span id="home-access-control-label"></span></label>
   <div id="home-access-lease" hidden>
    <label id="home-access-session-choice" hidden><span id="home-access-session-label"></span><input id="home-access-session" type="checkbox" role="switch" autocomplete="off" aria-describedby="home-access-control-note home-access-disclosure" disabled></label>
    <label id="home-access-unlimited-choice" hidden><span id="home-access-unlimited-label"></span><input id="home-access-unlimited" type="checkbox" role="switch" autocomplete="off" aria-describedby="home-access-control-note" disabled></label>
    <label id="home-access-minutes-choice"><span id="home-access-duration"></span><input id="home-access-minutes" type="number" min="1" max="60" step="1" value="5"></label>
    <label id="home-access-timed-choice"><input type="checkbox" id="home-access-timed" autocomplete="off"><span id="home-access-routine"></span></label>
   </div>
   <p id="home-access-note"><button type="button" id="home-access-explain" aria-controls="home-access-control-note home-access-disclosure" aria-expanded="false"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6l5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></button><span id="home-access-help"></span><strong id="home-access-command" hidden></strong></p>
   <div id="home-access-pair" hidden>
    <input type="text" id="home-access-code" inputmode="numeric" autocomplete="off" spellcheck="false" maxlength="6" placeholder="000000" aria-describedby="home-access-note home-access-disclosure">
    <button type="button" id="home-access-confirm" class="primary"></button>
   </div>
   <section id="home-access-permissions" hidden aria-labelledby="home-access-permissions-title">
    <strong id="home-access-permissions-title"></strong>
    <div id="home-access-permissions-rows"></div>
    <div id="home-access-permissions-list" hidden></div>
   </section>
   <div id="home-access-permission-actions" class="home-access-hub-actions" hidden>
    <button id="home-access-permission-apply" type="button" class="primary"></button>
    <button id="home-access-permission-cancel" type="button"></button>
   </div>
   <p id="home-access-control-note" hidden></p>
   <p id="home-access-disclosure" hidden></p>
   <button type="button" id="home-access-setup" hidden></button>
  </div>
   <details id="home-access-hub-progress" hidden>
    <summary id="home-access-hub-progress-label"></summary><div class="home-access-hub-actions"><button type="button" id="home-access-hub-clear"></button></div>
    <div id="home-access-hub-activity" role="log" aria-live="polite"></div>
   </details>
  </div>`;
 const dot=panel.querySelector('.home-access-dot'),plural=new Intl.PluralRules('ru');
 const $=id=>panel.querySelector('#home-access-'+id),switcher=$('switch'),toggle=$('toggle'),options=$('options'),
  picker=$('windows'),code=$('code'),confirm=$('confirm'),setup=$('setup'),radios=panel.querySelectorAll('input[type=radio]');
 const t=(ru,en)=>m.locale==='en'?en:ru;
 const explain=$('explain');
 if(explain){
  const style=document.createElement('style');
  style.textContent=`
   #home-access #home-access-intro{background:none!important;border:0!important;box-shadow:none!important;padding:0!important;margin:4px 12px 10px!important;width:auto!important}
   #home-access #home-access-note{position:relative;padding-right:34px!important;min-height:26px}
   #home-access #home-access-explain{position:absolute;right:0;top:0;display:grid;place-items:center;width:28px;height:26px;min-width:0;padding:0;cursor:pointer;background:none;border:0;color:inherit}
   #home-access #home-access-explain:hover{background:color-mix(in srgb,currentColor 9%,transparent)}
   #home-access #home-access-explain[aria-expanded=true] svg{transform:rotate(180deg)}
   #home-access:not([data-explained]) :is(#home-access-control-note,#home-access-disclosure){display:none!important}
   #home-access:not(:has(:is(#home-access-control-note,#home-access-disclosure):not([hidden]))) #home-access-explain{display:none!important}
  `;
  panel.append(style);
  const describe=()=>{
   const open=panel.hasAttribute('data-explained');
   explain.setAttribute('aria-expanded',String(open));
   explain.title=open?t('Свернуть пояснения','Hide details'):t('Показать пояснения о доступе','Show access details');
   explain.setAttribute('aria-label',explain.title);
  };
  describe();
  explain.onclick=e=>{e.preventDefault();e.stopPropagation();panel.toggleAttribute('data-explained');describe();layout();};
 }

 const control=$('control');
 // These names describe target windows; only ChatGPT can control the Home.
 const peerNames=new Map([['chatgpt.com','ChatGPT'],['claude.ai','Claude'],['gemini.google.com','Gemini'],
  ['chat.deepseek.com','DeepSeek'],['alice.yandex.ru','Алиса'],['alisa.yandex.ru','Алиса']]);
 // Preserve old fixture compatibility; future releases from this source must not
 // lose the native permission UI just because the patch version changes.
 const webClaude=Number(String(N.version).split('.')[2])>=158;
 const pairOnly=Number(String(N.version).split('.')[2])>=155;
 const currentPatch=/^6\.0\.(\d+)$/.exec(String(N.version||''));
 const simpleConnector=Number(currentPatch?.[1])>=152;
 const clearerAccess=!!currentPatch&&Number(currentPatch[1])>=148;
 const inspectRights=clearerAccess||['6.0.78','6.0.79','6.0.80','6.0.81','6.0.82','6.0.83','6.0.84','6.0.85','6.0.86','6.0.87','6.0.88','6.0.89','6.0.90','6.0.91','6.0.92','6.0.93','6.0.94','6.0.99','6.0.100','6.0.103','6.0.107','6.0.148'].includes(N.version);
 const editRights=clearerAccess||['6.0.94','6.0.99','6.0.100','6.0.103','6.0.107','6.0.148'].includes(N.version);
 const supportsSession=inspectRights||['6.0.76','6.0.77'].includes(N.version);
 const actions=supportsSession||['6.0.71','6.0.72','6.0.73','6.0.74','6.0.75'].includes(N.version);
 let clockTimer;
 const minutes=$('minutes'),timed=$('timed'),unlimited=$('unlimited'),session=$('session');
 const roomName=(id,name)=>globalThis.MouseLocale?.roomName?.({id,name},{platform:N.platform,locale:m.locale})||name||'';
 const granted=()=>['connected','reading'].includes(state.phase);
 const started=()=>granted()||state.phase==='waiting'||state.phase==='confirm';
 let hub={activity:[]},hubSerial=0,hubTimer;
 let view=null,state={phase:'off'},scope='room',chosen=new Set(),windows=[],expanded=false,busy='',message='',events=0,serial=0,editing=false;
 const chatSession=()=>(supportsSession||['6.0.73','6.0.74','6.0.75'].includes(N.version))&&view?.chat===true;
 const sessionAvailable=()=>supportsSession&&control.checked&&chatSession();
 const sessionMode=()=>sessionAvailable()&&session.checked;
 const sessionLabel=()=>t('Без повторных подтверждений Mouse','No repeat approvals in Mouse');
 const noLimit=()=> chatSession()&&control.checked&&unlimited.checked;
 const liveUnlimited=()=> chatSession()&&granted()&&state.unlimited===true;
 const liveTalk=()=> chatSession()&&granted()&&state.talk;
 // This is a display check. The main process independently validates the live
 // webContents URL and the connector session before issuing or using a grant.
 if(clearerAccess&&!simpleConnector&&$('local')){
  const box=$('local'),code=$('local-code'),status=$('local-status');
  box.hidden=false;$('local-advanced').hidden=false;$('local-advanced').open=true;
  let sequence=0,timer;
  async function local(operation){
   const id=++sequence;
   globalThis.clearTimeout?.(timer);
   const args={operation,name:$('model').value};
   if(operation==='confirm'){args.code=code.value;code.value='';}
   try{
    const result=await N.homeAccess('local-mcp',args);
    if(sequence!==id)return;
    const labels={connected:'подключён',reading:'выполняет команду',confirm:'введите код',waiting:'ожидание клиента',off:'отключён'};
    status.textContent=result.error||result.notice||[result.name,labels[result.phase]].filter(Boolean).join(' · ');
    if(box.open&&view&&result.phase!=='off')timer=globalThis.setTimeout?.(()=>local('status'),2000);
   }catch{status.textContent='Подключение недоступно';}
  }
  for(const op of ['start','confirm','stop','copy','update'])$('local-'+op).addEventListener('click',()=>local(op));
  box.addEventListener('toggle',()=>{if(box.open)void local('status');else{code.value='';globalThis.clearTimeout?.(timer);}});
 }
 // A single compact header; connection type is chosen only inside Settings.
 let localState={phase:'off'},localMode=false,localBusy='',localNotice='',localTimer,localSerial=0,localReady=false;
 const localActive=()=>['waiting','confirm','connected','reading'].includes(localState.phase)||localBusy==='start';
 const useLocal=()=>pairOnly?!!view?.localOnly:simpleConnector&&(view?.localOnly||(!started()&&busy!=='enable'&&(localMode||localActive())));
 function localUI(){
  if(!simpleConnector||!view)return;
  if(webClaude&&pairOnly&&!view.localOnly){
   $('local').hidden=true;$('local').open=false;$('choice').hidden=true;
   return;
  }
  const app=useLocal(),active=localActive(),phase=localBusy==='start'?'waiting':localState.phase;
  const online=['connected','reading'].includes(phase);
  panel.dataset.simpleConnector='true';
  $('choice').hidden=pairOnly||!expanded||started()||busy==='enable'||active||!localReady||!!view.localOnly;
  $('chat-mode').textContent=t('ChatGPT в этом окне','ChatGPT in this window');
  $('app-mode').textContent=t('Приложение на Mac','App on Mac');
  $('chat-mode').setAttribute('aria-pressed',String(!app));
  $('app-mode').setAttribute('aria-pressed',String(app));
  const box=$('local');box.hidden=!expanded||!app;
  if(!pairOnly||app)box.open=expanded&&app;
  $('local-advanced').hidden=!app;
  $('local-advanced').querySelector('summary').textContent=t('Настройки для разработчиков','Developer settings');
  $('local-start').hidden=active;
  $('local-start').disabled=!!localBusy||!localReady||(!pairOnly&&started())||!!busy;
  $('model').hidden=pairOnly||active;
  $('model').disabled=!!localBusy;
  $('local-code').hidden=phase!=='confirm';
  $('local-confirm').hidden=phase!=='confirm';
  $('local-confirm').disabled=!!localBusy||!/^\d{6}$/.test($('local-code').value);
  $('local-stop').hidden=!active;
  $('local-stop').disabled=localBusy==='stop';
  $('local-copy').disabled=!!localBusy;
  $('local-update').disabled=!!localBusy;
  $('local-start').textContent=t('Подключить','Connect');
  $('local-confirm').textContent=t('Подтвердить','Confirm');
  $('local-stop').textContent=t('Отключить','Disconnect');
  $('local-copy').textContent=t('Скопировать настройки клиента','Copy client setup');
  $('local-update').textContent=t('Проверить обновление коннектора','Check connector update');
  $('local-guide').hidden=false;
  $('local-guide').textContent=phase==='confirm'?t('Введите 6 цифр, которые показало приложение.','Enter the 6 digits shown by the app.'):
   online?t('Доступ к текущей комнате на 15 минут. ','Access to this room for 15 minutes. ')+(localState.control===true?t('Управление с подтверждением действий.','Control with action confirmations.'):localState.control===false?t('Только чтение.','Read only.'):''):
   active?t('Откройте настроенное приложение и вызовите connect_mouse. Затем введите полученный код здесь.','Open the configured app, invoke connect_mouse and enter the code here.'):
   t('Выберите совместимое приложение. Mouse выдаст настройки и попросит разрешение.','Choose a compatible app. Mouse supplies setup and asks for permission.');
  $('local-status').textContent=localNotice;
  if(webClaude&&pairOnly){
   box.querySelector('summary').hidden=true;
   box.hidden=!expanded||!app;box.open=!box.hidden;
   if(!app)return;
   $('local-advanced').hidden=true;
   $('local-update').hidden=true;
   const copy=$('local-copy');
   if(copy.parentElement!==box)box.insertBefore(copy,$('local-status'));
   copy.hidden=phase!=='waiting'||!localState.ready||!!localBusy;
   copy.textContent=t('Скопировать ссылку для Claude','Copy link for Claude');
   $('overview').hidden=active;
   $('benefit').textContent=t('Подключить Дом к этому веб-чату','Connect Mouse to Claude on the web');
   $('requirement').textContent=t('Сравнивайте страницы и работайте с окнами комнаты. Claude Desktop не нужен.\nДо отключения через Cloudflare. Данные проходят через Cloudflare и Anthropic. Для каждого запуска нужна новая ссылка.','Compare pages and work with windows. No desktop app required.\nUntil disconnected via Cloudflare and Anthropic. A new link is required each time.');
   $('local-start').hidden=active;
   $('local-start').textContent=t('Выбрать права и создать ссылку','Choose permissions and create link');
   $('local-guide').hidden=!active;
   if(localBusy==='start')$('local-guide').textContent=t('Подтвердите права. Проверяем доступность MCP через Cloudflare.','Choose access. Checking the MCP endpoint via Cloudflare.');
   else if(online)$('local-guide').textContent=t('Доступ до отключения. ','Access until disconnected. ')+(localState.control?t('Управление без повторных запросов Mouse.','Control without repeated Mouse prompts.'):t('Только чтение.','Read only.'));
   else if(phase==='waiting')$('local-guide').textContent=t('1. Скопируйте ссылку. В Claude откройте Настройки → Connectors → Add → Custom → Web.\n2. Имя — Mouse. Вставьте ссылку, выберите No sign in. Включите Mouse в чате.\n3. Напишите «Вызови connect_mouse и покажи код». Подтвердите его здесь в течение 5 минут.','1. Copy the link. In Claude open Settings → Connectors → Add → Custom → Web.\n2. Name it Mouse, paste the URL and choose No sign in. Enable Mouse in the chat.\n3. Ask Claude to call connect_mouse and show the code. Confirm it here within 5 minutes.');
   else if(phase==='confirm')$('local-guide').textContent=t('Введите 6 цифр, которые показал Claude после вызова connect_mouse.','Enter the six digits Claude returned from connect_mouse.');
   $('local-stop').textContent=online?t('Отключить','Disconnect'):t('Отменить','Cancel');
   $('local-status').textContent=localNotice;
  }else if(pairOnly){
   const advanced=$('local-advanced');
   if($('local-start').previousElementSibling!==advanced)advanced.after($('local-start'));
   box.querySelector('summary').hidden=true;
   box.hidden=!expanded||!app;
   box.open=!box.hidden;
   if(!app)return;
   $('overview').hidden=active;
   $('benefit').textContent=t('Что можно делать с Домом','What you can do with Mouse');
   $('requirement').textContent=t('Сравнить страницы, найти текст и управлять разрешёнными окнами комнаты.\nДля этого нужен Claude Desktop. Веб-чат работает без установки, но доступа к Дому у него нет.','Compare pages, find text and control permitted windows in this room.\nRequires Claude Desktop. Web chat works without installation but cannot access Mouse.');
   $('local-guide').hidden=!active;
   if(localBusy==='start')$('local-guide').textContent=t('Выберите права в окне Mouse или нажмите «Отмена».','Choose permissions in Mouse or cancel.');
   else if(phase==='waiting')$('local-guide').textContent=t('В Claude Desktop попросите вызвать connect_mouse. Код появится в приложении.','Ask Claude Desktop to run connect_mouse. The app will display a code.');
   else if(phase==='confirm')$('local-guide').textContent=t('Введите 6 цифр из Claude Desktop.','Enter the 6 digits from Claude Desktop.');
   advanced.querySelector('summary').textContent=t('Настроить Claude Desktop','Set up Claude Desktop');
   $('desktop-help').hidden=false;
   $('desktop-help').textContent=t('1. Скопируйте настройки Mouse. В Claude Desktop откройте настройки разработчика и добавьте запись mouse в mcpServers файла claude_desktop_config.json. Сохраните другие записи.\n2. Перезапустите только Claude Desktop. Затем выберите права в Mouse. Доступ действует 15 минут.','1. Copy the Mouse configuration. In Claude Desktop developer settings add the mouse entry to mcpServers in claude_desktop_config.json. Keep existing entries.\n2. Restart only Claude Desktop. Choose permissions in Mouse for 15 minutes.');
   $('local-copy').textContent=t('Скопировать JSON для Claude Desktop','Copy JSON for Claude Desktop');
   $('local-update').textContent=t('Проверить версию коннектора Mouse','Check Mouse connector version');
   $('local-start').hidden=active||!advanced.open;
   $('local-start').textContent=t('Выбрать права на 15 минут','Choose access for 15 minutes');
   $('local-stop').textContent=online?t('Отключить','Disconnect'):t('Отменить подключение','Cancel pairing');
   $('local-status').textContent=localBusy==='update'?t('Проверяем версию…','Checking version…'):localBusy==='copy'?t('Копируем…','Copying…'):localNotice;
  }
  if(!app){
   // Existing grants are never hidden, even if a legacy client is already active.
   if(active){$('local').hidden=!expanded;$('local').open=expanded;$('local-start').hidden=true;$('local-stop').hidden=false;}
   if(!started()&&!busy){$('switch').disabled=$('switch').disabled||!localReady||active;}
   return;
  }
  $('head').hidden=false;$('hub').hidden=true;options.hidden=true;
  panel.dataset.phase=phase;panel.dataset.start=String(!view.aiId);
  switcher.hidden=false;switcher.checked=active;switcher.disabled=localBusy==='stop'||!localReady||(!active&&!!localBusy);
  switcher.setAttribute('aria-label',t('Подключить приложение','Connect app'));
  $('status').textContent=phase==='confirm'?t('Введите код приложения','Enter app code'):
    online?t('Приложение подключено','App connected'):active?t('Ожидаем приложение','Waiting for app'):t('Подключить приложение','Connect app');
  if(pairOnly){
   switcher.hidden=true;
   $('intro').hidden=true;
   $('status').textContent=online?t('Дом подключён','Connected'):localBusy==='start'?t('Выбор прав','Permissions'):active?t('Подключение','Connecting'):t('Доступ к Дому','Access to Mouse');
  }
  $('target').textContent='';$('count').hidden=true;$('settings-label').hidden=false;
  $('settings-label').textContent=expanded?t('Свернуть','Collapse'):active?t('Настройки','Settings'):t('Подключения','Connections');
  toggle.title=$('status').textContent+' · '+$('settings-label').textContent;
  toggle.setAttribute('aria-label',toggle.title);toggle.setAttribute('aria-expanded',String(expanded));
 }
 async function localRequest(operation){
  if(!simpleConnector||!view||localBusy&&operation!=='stop')return;
  if(operation==='start'&&(!localReady||localActive()||(!pairOnly&&started())||busy))return;
  if(operation==='confirm'&&(localState.phase!=='confirm'||!/^\d{6}$/.test($('local-code').value)))return;
  const owner=view,id=++localSerial;
  const quiet=webClaude&&operation==='status'&&localReady;
  const previous=quiet?JSON.stringify(localState):'';
  const noticeBefore=localNotice;
  globalThis.clearTimeout?.(localTimer);
  const args={operation,name:$('model').value||'Другой локальный клиент'};
  if(webClaude&&view.localOnly){
   args.web=true;args.aiId=view.aiId;
   if(operation==='copy')args.operation='copy-web';
  }
  if(operation==='confirm')args.code=$('local-code').value;
  if(operation!=='status'){localBusy=operation;localNotice='';render();}
  try{
   const r=await N.homeAccess('local-mcp',args);
   if(id!==localSerial||owner!==view)return;
   if(webClaude&&operation==='status'&&localState.phase!==r?.phase){
    localNotice=r?.phase==='off'&&localActive()?t('Сеанс завершён. Создайте новую ссылку.','Session ended. Create a new link.'):'';
   }
   if(r?.phase&&r.phase!=='error')localState=r;
   localReady=true;
   if(operation!=='status'){
    localNotice=r?.error||r?.notice||'';
    if(!webClaude&&operation==='copy'&&r?.notice&&!r.error)localNotice=t('JSON скопирован. Добавьте запись mouse в настройки Claude Desktop.','JSON copied. Add the mouse entry in Claude Desktop settings.');
    if(operation==='start'&&r?.phase==='waiting')$('local-advanced').open=false;
    if(operation==='start'&&r?.phase==='off'&&!r.error)localNotice=t('Подключение отменено. Доступ не выдан.','Cancelled. No access granted.');
   }
   if(operation==='confirm'&&!r?.error)$('local-code').value='';
  }catch{
   if(id===localSerial&&owner===view){localNotice=t('Не удалось проверить подключение.','Could not check connection.');}
  }finally{
   if(id===localSerial&&owner===view){localBusy='';
    if(!quiet||previous!==JSON.stringify(localState)||noticeBefore!==localNotice)render();
    if(pairOnly&&view.localOnly&&operation!=='status'&&localNotice&&expanded)$('local-status').scrollIntoView?.({block:'nearest'});
    if(localActive()||!localReady)localTimer=globalThis.setTimeout?.(()=>localRequest('status'),1500);
   }
  }
 }
 if(simpleConnector){
  const box=$('local'),model=$('model');
  box.querySelector('summary').hidden=true;box.querySelector('p').hidden=true;
  model.replaceChildren();
  for(const [value,label] of [['Другой локальный клиент',t('Совместимый MCP-клиент','Compatible MCP client')],['Blender / Python','Blender / Python']]){
   const option=document.createElement('option');option.value=value;option.textContent=label;model.append(option);
  }
  model.value='Другой локальный клиент';
  if(pairOnly){
   const advanced=$('local-advanced');
   advanced.addEventListener('toggle',()=>{if(view?.localOnly){localUI();layout();}});
   if(typeof ResizeObserver==='function'){
    let last=-1;
    new ResizeObserver(()=>{const h=panel.offsetHeight;if(last!==h){last=h;layout();}}).observe(panel);
   }
  }
  for(const op of ['start','confirm','stop','copy','update'])$('local-'+op).addEventListener('click',()=>void localRequest(op));
  $('local-code').addEventListener('input',()=>{$('local-code').value=$('local-code').value.replace(/\D/g,'').slice(0,6);localUI();});
  $('local-code').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();void localRequest('confirm');}});
  for(const [id,app] of [['chat-mode',false],['app-mode',true]])$(id).addEventListener('click',()=>{
   if(!view||started()||busy||localActive()||localBusy||!localReady)return;
   localMode=app;expanded=true;render();
  });
 }
 function current(){
  if(m.homeAccessEnabled===false||m.privateMode||!m.desktopId||!m.aiOpen)return null;
  const tab=selected(),configured=m.homeConnectorConfigured!==false;
  const base=[m.desktopId,configured].join('|');
  if(!tab&&pairOnly)return null;
  if(!tab)return m.aiId?null:{desk:m.desktopId,key:base+'|start',aiId:'',web:true,chat:false,configured};
  if(tab.lane!=='side'||tab.previewOf||tab.id!==m.aiId||tab.privateMode||tab.internal)return null;
  let url;try{url=new URL(tab.url);}catch{return null;}
  if(pairOnly&&url.origin!=='https://chatgpt.com'){
   if(url.origin!=='https://claude.ai'||url.username||url.password)return null;
   return {desk:m.desktopId,key:base+'|claude|'+tab.id,aiId:tab.id,localOnly:true};
  }
  if(url.origin!=='https://chatgpt.com'||url.username||url.password)return Number(currentPatch?.[1])>=151?{desk:m.desktopId,key:[base,tab.id,'local'].join('|'),aiId:tab.id,localOnly:true}:null;
  const chat=/^\/(?:g\/[^/]+\/)?c\/[\w-]+\/?$/.test(url.pathname);
  const start=/^\/(?:g\/[^/]+\/?)?$/.test(url.pathname);
  if(!chat&&!start)return null;
  return{desk:m.desktopId,key:[base,tab.id,url.origin,url.pathname].join('|'),aiId:tab.id,chat,web:true,configured};
 }
 function resetHub(){
  ++hubSerial;globalThis.clearTimeout?.(hubTimer);hub={activity:[]};
 }
 async function refreshHub(){
  if(!view?.aiId||m.privateMode)return;
  globalThis.clearTimeout?.(hubTimer);
  const owner=view,ticket=++hubSerial;
  try{
   const next=await N.homeAccess('hub-state',{aiId:owner.aiId,locale:m.locale});
   if(owner!==view||ticket!==hubSerial||current()?.key!==owner.key)return;
   if(next&&Array.isArray(next.activity))hub=next;
   hubUI();
  }catch{if(owner===view&&ticket===hubSerial)$('hub-activity').textContent=t('Не удалось обновить ход задач.','Could not refresh progress.');}
  finally{
   if(owner===view&&ticket===hubSerial&&expanded&&globalThis.setTimeout)hubTimer=globalThis.setTimeout(refreshHub,1800);
  }
 }
 async function hubRequest(action,args={}){
  if(!view||busy||current()?.key!==view.key)return;
  const owner=view;
  try{
   const result=await N.homeAccess(action,{aiId:owner.aiId,...args});
   if(owner!==view||current()?.key!==owner.key)return;
   if(result?.error)message=result.error;
   else if(result&&Array.isArray(result.activity))hub=result;
   render();void refreshHub();
  }catch{if(owner===view){message=t('Не удалось сохранить выбор.','Could not save selection.');render();}}
 }
 function hubUI(){
  if(!view)return;
  const open=granted();
  $('hub').hidden=!expanded;
  $('hub-current').textContent='ChatGPT'+
   (cleanTitle(selected()?.title)?' · '+cleanTitle(selected()?.title):'');
  $('hub-current').hidden=simpleConnector&&!open;
  $('hub-guide').hidden=simpleConnector;
  $('hub-guide').textContent=t('После подключения задавайте поручения в чате ниже.',
   'Once connected, give tasks in the chat below.');
  const talk=liveTalk(),name=cleanTitle(talk?.peerName||talk?.site);
  const history=Array.isArray(state.journal134)?state.journal134:[];
  $('log134').hidden=!history.length&&!state.frames134;
  const perf=state.frames134;
  $('events134').textContent=[...(perf?['Комнат '+perf.rooms+' · ошибок '+perf.errors+' · кадров '+perf.frames+' · изменено '+perf.changed+' · пропусков '+perf.skipped+' · '+perf.ms+' мс · OCR '+perf.ocr]:[]),...history].join('\n');
  $('hub-dialogue').hidden=!talk;
  $('hub-dialogue-status').textContent=talk?t('Диалог: ','Conversation: ')+name:'';
  $('hub-stop').disabled=!!busy;$('hub-stop').textContent=t('Остановить диалог','Stop conversation');
  $('hub-progress-label').textContent=t('Ход задач','Progress');$('hub-clear').textContent=t('Очистить','Clear');
  $('hub-clear').disabled=!!busy||!hub.activity?.length;
  const events=(hub.activity||[]).slice(-40),log=$('hub-activity');
  $('hub-progress').hidden=!events.length;
  const stamp=JSON.stringify([events,m.locale]);
  if(log.dataset.key!==stamp){
   log.dataset.key=stamp;log.replaceChildren();
   if(!events.length)log.textContent=t('Задач пока нет. Здесь появятся этапы и результаты.','No tasks yet. Steps and results will appear here.');
   for(const entry of events){
    const item=document.createElement('div');item.className='home-access-activity';
    item.dataset.phase=['working','done','error','stopped'].includes(entry.phase)?entry.phase:'info';
    const time=document.createElement('time');
    const date=Number.isFinite(entry.at)?new Date(entry.at):null;
    time.textContent=date&&!Number.isNaN(date.getTime())?date.toLocaleTimeString(m.locale==='en'?'en-GB':'ru-RU',{hour:'2-digit',minute:'2-digit'}):'';
    const label=document.createElement('span');label.textContent=cleanTitle(entry.label);
    item.append(time,label);log.append(item);
   }
  }
  const footer=document.querySelector('#ai-toggle');
  if(footer){
   if(m.aiFolded&&open)footer.setAttribute('data-home-live','');else {
    if(footer.hasAttribute('data-home-live')&&m.aiFolded)footer.title=t('Развернуть ИИ','Expand AI');
    footer.removeAttribute('data-home-live');
   }
   if(m.aiFolded&&open)footer.title=t('Развернуть ИИ · Доступ к Дому активен','Expand AI · Home access is active');
  }
 }
 $('hub-stop').addEventListener('click',()=>{if(!$('hub-stop').disabled)void request('stop-talk');});
 $('hub-clear').addEventListener('click',()=>{if(!$('hub-clear').disabled)void hubRequest('hub-clear');});
 function resetControl(){
  control.checked=false;session.checked=false;timed.checked=false;unlimited.checked=false;minutes.value='5';
 }
 function clearLocal(){
  resetControl();code.value='';editing=false;
 }
 function place(){
  if(view.aiId)slot.before(panel);else start.append(panel);
  options.scrollTop=0;
 }
 function rebuildPicker(){
  picker.replaceChildren();const available=new Set(windows.map(row=>row.id));
  chosen=new Set([...chosen].filter(id=>available.has(id)));
  let roomId=null;
  for(const row of [...windows].sort((a,b)=>a.roomId.localeCompare(b.roomId))){
   if(roomId!==row.roomId){
    roomId=row.roomId;const heading=document.createElement('strong');
    heading.textContent=roomName(roomId,row.room);picker.append(heading);
   }
   const label=document.createElement('label'),input=document.createElement('input'),title=document.createElement('span'),site=document.createElement('small');
   input.type='checkbox';input.value=row.id;input.checked=chosen.has(row.id);
   title.textContent=row.title||row.site;
   title.title=[row.title,row.site].filter(Boolean).join(' · ');
   if(row.title&&row.title!==row.site){site.textContent=row.site;title.append(site);}
   label.append(input,title);picker.append(label);
   input.addEventListener('change',()=>{
    if(started()&&!editing||busy)return;
    if(input.checked)chosen.add(row.id);else chosen.delete(row.id);
    render();
   });
  }
  if(!windows.length)picker.textContent=t('Нет доступных окон','No available windows');
 }
 function clock(){
  const infinite=liveUnlimited();
  const end=infinite?0:state.expiresAt;
  const left=end?Math.max(0,Math.ceil((end-Date.now())/1000)):0;
  const el=$('clock');
  el.hidden=!end&&!infinite;
  el.textContent=infinite?t('Без лимита','No time limit'):end?Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'';
  if(end&&!clockTimer&&globalThis.setInterval)clockTimer=setInterval(clock,500);
  if(!end&&clockTimer){clearInterval(clockTimer);clockTimer=null;}
 }
 const isLimit=(field,max)=>Number.isInteger(+field.value)&&+field.value>=1&&+field.value<=max;
 const validTime=()=>!actions||!control.checked||noLimit()||isLimit(minutes,60);
 function toolsUI(live){
  const stop=!!(state.expiresAt||liveUnlimited()||liveTalk());
  const showTools=!!view.aiId&&expanded;
  $('quick').hidden=!actions||(!showTools&&!stop);
  if(!actions)return;
  $('rights').hidden=editRights?!view.chat||!granted()||!expanded||editing||!!liveTalk():
    inspectRights||!view.chat||!live||stop||!expanded;
  const end=$('end-dialog');
  end.hidden=!inspectRights||!liveTalk();
  end.disabled=!!busy;
  end.textContent=t('Завершить диалог','End conversation');
  const report=$('dialog-report');
  report.hidden=(!inspectRights||!granted()||!!liveTalk()||!state.talkNotice);
  const reportText=report.hidden?'':state.talkNotice;
  report.title=reportText;
  if(report.textContent!==reportText)report.textContent=reportText;
  $('rights').disabled=!!busy;
  $('rights').textContent=editRights?t('Изменить разрешения','Edit permissions'):t('Отключить и настроить','Disconnect and edit');
  $('mic').hidden=!showTools;
  $('mic').textContent=t('Микрофон…','Microphone…');
  $('stop').hidden=!stop;$('stop').textContent=inspectRights&&liveTalk()?t('Отключить всё','Disconnect all'):t('Стоп','Stop');
  $('stop').title=t('Отключить весь доступ к Дому','Disconnect all Home access');
  $('session-label').textContent=sessionLabel();
  const locked=live&&!editing;
  $('session-choice').hidden=locked||!sessionAvailable();
  session.disabled=$('session-choice').hidden||!!busy;
  $('timed-choice').hidden=sessionMode();
  timed.disabled=locked||!control.checked||!!busy||sessionMode();
  $('unlimited-label').textContent=t('Без ограничения времени','No time limit');
  $('unlimited-choice').hidden=locked||!control.checked||!chatSession();
  unlimited.disabled=$('unlimited-choice').hidden||!!busy;
  $('minutes-choice').hidden=minutes.hidden=noLimit();
  minutes.disabled=locked||!!busy||noLimit();
  $('duration').textContent=t('Время управления, мин (1–60)','Control time, min (1–60)');
  $('routine').textContent=t('Прокрутка и навигация без повторных вопросов','Scroll and navigate without repeated prompts');
  $('lease').hidden=locked||!control.checked;
  $('permission-actions').hidden=!editRights||!editing;
  $('permission-apply').textContent=t('Проверить и применить…','Review and apply…');
  $('permission-cancel').textContent=t('Отменить изменения','Cancel changes');
  $('permission-apply').disabled=!!busy||state.phase!=='connected'||!validTime()||scope==='selected'&&!chosen.size;
  $('permission-cancel').disabled=!!busy;
  clock();
 }
 function controlSummary(live){
  if(!control.checked)return t('Только чтение','Read only');
  if(!actions)return t('Перед каждым действием Mouse спросит разрешение. Вы сможете отказаться.','Mouse will ask before each action. You can decline.');
  const native=editRights&&(!live||state.shell===true)?t('Управление Mouse также включает панели, настройки оформления и языка, блокнот и скриншотер. Также доступны загрузки, запись в буфер обмена и файловые диалоги. В режиме «Весь Дом» доступны чтение и правка активного документа. ',
   'Mouse control also includes panels, appearance and language settings, notes, downloads, screenshots, clipboard writes and file dialogs. Whole Home also allows reading and editing the active document. '):'';
  const duration=!validTime()?t('Введите от 1 до 60 минут. ','Enter 1 to 60 minutes. '):
   noLimit()?t('До закрытия чата или остановки. ','Until you close the chat or stop. '):
   live&&state.expiresAt?t('Команд за сеанс — ','Commands this session — ')+(state.actions||0)+'. ':
    t('После подключения — ','Once connected — ')+minutes.value+t(' мин. ',' min. ');
  if(sessionMode())return duration+
   t('В разрешённых окнах ИИ сможет без подтверждений Mouse нажимать кнопки, вводить текст, отправлять сообщения от вашего имени, загружать файлы, копировать, рисовать и закрывать окна. ',
     'In shared windows AI can click, type, send messages on your behalf, download files, copy, draw and close windows without further Mouse prompts. ')+
   native+(chatSession()?t('По запросу ИИ также получит снимок видимых разрешённых окон. ','On request, AI can also receive a screenshot of visible shared windows. '):'')+
   (chatSession()?t('По вашей просьбе Mouse запустит диалог двух ИИ или будет передавать новые сообщения выбранных чатов ИИ и отправлять ответы до остановки или окончания доступа. Снимки разрешённых окон всех комнат каждую секунду в памяти при полном доступе до отключения. ','On request, Mouse can start an AI dialogue or relay new messages and AI replies in the selected chat until stopped or access expires, sampling shared windows across rooms in memory every second. '):'')+
   t('«Стоп» отключит доступ. Сам ИИ или сайт может запросить подтверждение.','Stop revokes access. The AI or site may still ask for confirmation.');
  return duration+native+[
   chatSession()?t('Снимок видимых разрешённых окон можно передать ИИ после вашего согласия. ','A screenshot of visible shared windows can be sent to AI with your approval. '):'',
   chatSession()?t('По запросу два ИИ могут поговорить. После одного подтверждения Mouse по очереди отправляет новые ответы в оба чата от вашего имени. ','On request, two AIs can talk. After one approval Mouse sends new replies to the two chats in turn on your behalf. '):'',
   timed.checked?t('Без запроса — прокрутка, назад, вперёд, обновление, показ окна и смена комнаты. ','Without asking — scrolling, history, reload, focusing windows and switching rooms. '):
    chatSession()?'':t('Перед каждым действием Mouse спросит разрешение. ','Mouse asks before each action. '),
   chatSession()?t('Для остальных действий Mouse спросит разрешение каждый раз.','Mouse asks before each other action.'):
    t('Ввод, отправка, ссылки, поиск, загрузка, копирование, штрихи и закрытие окна — только после вашего согласия.','Typing, sending, links, search, downloads, copying, strokes and closing a window need approval.')
  ].join('');
 }
 // Show the actual peer in the existing header. Never turn a title from a
 // page or a reason for stopping into HTML, a link or a control.
 const cleanTitle=value=>typeof value==='string'?value.replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,180):'';
 function compactStatus(){
  const talk=liveTalk();
  if(!talk){
   const notice=chatSession()&&state.phase==='off'&&!expanded&&cleanTitle(state.notice);
   if(notice){
    $('status').textContent=notice;
    toggle.title=notice+' · '+toggle.title;
   }
   return;
  }
  const site=cleanTitle(talk.site),speaker='ChatGPT';
  const peer=cleanTitle(talk.peerName)||peerNames.get(site.toLowerCase())||site||t('Собеседник','Peer');
  const turn=
   talk.turn==='source'?t('Отвечает '+speaker,speaker+' is replying'):
   talk.turn==='peer'?t('Отвечает собеседник','Peer is replying'):t('Ожидание','Waiting');
  const sent=Number.isSafeInteger(talk.sent)&&talk.sent>=0?talk.sent:0;
  $('status').textContent=peer+' ↔ '+speaker;
  $('target').textContent=' · '+turn;
  $('count').hidden=false;
  $('count').textContent='↑ '+sent;
  $('count').title=t('Отправлено реплик — ','Messages sent — ')+sent;
  toggle.title=[$('status').textContent,turn,$('count').title].join(' · ');
 }
 // Reflect the native grant. The expandable sheet never issues a new grant,
 // changes a time limit or edits the underlying selection.
 let permissionView='';
 function showPermissions(live,open,target,available){
  const sheet=$('permissions');
  sheet.hidden=!inspectRights||!live;
  if(sheet.hidden){
   if(permissionView){$('permissions-rows').replaceChildren();$('permissions-list').replaceChildren();permissionView='';}
   return;
  }
  const hasControl=state.control===true;
  const mode=state.mode,unlimitedNow=state.unlimited===true;
  const access=hasControl?(editRights?(state.shell===true?t('Управление Mouse','Mouse control'):t('Управление разрешёнными окнами','Control of shared windows')):
    t('Чтение и управление','Read and control')):t('Только чтение','Read only');
  const approvals=mode==='session'?t('Без повторных подтверждений Mouse','No repeat approvals in Mouse'):
   mode==='timed'?t('Без запроса только для прокрутки и навигации','Scroll and navigate without asking'):
   t('На каждое действие','Ask for every action');
  const duration=!hasControl?t('До отключения или смены беседы','Until disconnected or chat changes'):
   unlimitedNow?t('Без ограничения времени','No time limit'):
    state.minutes?String(state.minutes)+t(' мин',' min')+(open?'':t(' после подключения',' after pairing')):t('По таймеру','Timed');
  const rows=[
   [t('Область','Scope'),target],
   [t('Доступ','Access'),access],
   ...(hasControl?[[t('Подтверждение','Approval'),approvals]]:[]),
   [t('Срок','Duration'),duration],
   ...(available?[[t('Окна','Windows'),state.count+t(' из ',' of ')+state.total]]:[]),
   // A reported counter is evidence of collection, not a new permission.
   ...(clearerAccess&&open?[
    [t('Панели и инструменты Mouse','Mouse panels and tools'),liveTalk()?t('Приостановлены на время диалога','Paused during conversation'):
     state.shell===true&&hasControl?t('Доступны в рамках разрешений','Available within permissions'):t('Не разрешены','Not allowed')],
    [t('Наблюдение и OCR','Observation and OCR'),state.frames134&&Number.isSafeInteger(state.frames134.frames)?
     t('Кадров получено: ','Frames received: ')+state.frames134.frames+
      (Number.isSafeInteger(state.frames134.errors)?t(' · ошибок: ',' · errors: ')+state.frames134.errors:''):
     t('Нет подтверждённых кадров','No confirmed frames')],
    [t('Автодиалог','Automated dialogue'),liveTalk()?t('Идёт диалог','Conversation running'):t('Не запущен','Not running')]
   ]:[])
  ];
  const list=state.scope==='selected'?(state.selectedWindows||windows.filter(w=>(state.ids||[]).includes(w.id))):[];
  const caption=liveTalk()?t('Разрешения · действует только диалог','Permissions · conversation only'):
    open?t('Действующие разрешения','Current permissions'):t('После подключения','After pairing');
  const key=JSON.stringify([caption,rows,list,m.locale]);
  if(key===permissionView)return;
  permissionView=key;
  $('permissions-title').textContent=caption;
  const content=$('permissions-rows'),items=$('permissions-list');
  content.replaceChildren();items.replaceChildren();
  for(const [label,value] of rows){
   const line=document.createElement('div'),term=document.createElement('span'),answer=document.createElement('strong');
   term.textContent=label;answer.textContent=value;line.append(term,answer);content.append(line);
  }
  items.hidden=!list.length;
  for(const row of list){
   const entry=document.createElement('div');
   entry.textContent=[row.title===row.site?'':row.title,row.site,roomName(row.roomId,row.room)].filter(Boolean).join(' · ');
   items.append(entry);
  }
 }
 function render(){
  if(!view)return;
  if(view.localOnly&&!simpleConnector){$('head').hidden=true;$('hub').hidden=true;options.hidden=true;panel.dataset.phase='off';panel.dataset.start='false';layout();return;}
  if(useLocal()){localUI();layout();return;}
  const additionalPair=editRights&&state.contextPairPhase==='confirm';
  const enabling=busy==='enable',live=started()||enabling,open=granted(),pairing=state.phase==='confirm'||additionalPair,startPage=!view.aiId;
  $('head').hidden=false;switcher.hidden=false;
  if($('intro')){
   $('intro').hidden=live||!expanded;
   $('intro').textContent=t('Войдите в аккаунт ИИ. Проверьте, поддерживает ли ваш тариф внешние инструменты. Локальную модель можно подключить через совместимое приложение без облачной подписки.','Sign in to your AI service and check whether your plan supports external tools. A compatible app can use a local model without a cloud subscription.');
  }
  setup.hidden=live||(view.configured&&state.needsLogin!==true);
  setup.disabled=!!busy||setup.hidden;
  setup.textContent=view.configured?t('Войти в коннектор','Sign in to connector'):t('Подключить ChatGPT','Connect ChatGPT');
  if(clearerAccess&&!view.configured)setup.textContent=simpleConnector?t('Настроить личный коннектор ChatGPT','Set up personal ChatGPT connector'):t('ChatGPT · личный коннектор','ChatGPT · personal connector');
  toolsUI(live);
  const local=m.state.desktops?.items?.find(room=>room.id===m.desktopId);
  const name=roomName(live&&state.roomId||m.desktopId,live&&state.room||local?.name);
  const title=view.configured?(simpleConnector?t('Подключить ChatGPT','Connect ChatGPT'):t('Показать мой Дом ИИ','Show my Home to AI')):t('Подключить ChatGPT','Connect ChatGPT');
  const count=chosen.size;
  const nouns={one:'окно',few:'окна',many:'окон'};
  const displayedScope=live&&state.scope||scope;
  const target=displayedScope==='home'?t('Весь Дом','Entire Home'):displayedScope==='room'?(name||t('Текущая комната','Current room')):
   live?t('Выбранные окна','Selected windows'):count+' '+t(nouns[plural.select(count)],count===1?'window':'windows');
  const phase=enabling&&state.phase==='off'?'waiting':state.phase;
  const status=phase==='reading'?t('Читает','Reading'):phase==='connected'?t('Подключено','Connected'):
   phase==='confirm'?t('Шаг 2 · Введите код','Step 2 · Enter the code'):
   phase==='waiting'?t('Шаг 1 · Запросите код','Step 1 · Request a code'):phase==='error'?t('Ошибка подключения','Connection failed'):title;
  if(panel.dataset.phase!==phase&&(phase==='waiting'||pairing))options.scrollTop=0;
  panel.dataset.phase=phase;panel.dataset.start=String(startPage);
  // A collapsed selector must still show when the grant would cover the whole Home.
  const preview=scope==='home'?t('Показать ИИ весь Дом','Share entire Home'):
   t('Показать ИИ ','Share ')+target;
  const label=!expanded&&phase==='off'&&scope!=='room'?preview:status;
  // Reserve space for a live count even when a long room name is truncated.
  // Until the user confirms the code these are eligible windows, not a grant.
  const counted=live&&Number.isInteger(state.count)&&Number.isInteger(state.total);
  const fraction=counted?state.count+t(' из ',' of ')+state.total:'';
  const available=counted?t('Доступно окон — ','Available windows — ')+fraction:'';
  const automatic=t('Без подтверждений','No prompts');
  const displayedControl=(clearerAccess&&open)||editing?state.control===true:control.checked;
  const displayedSession=(clearerAccess&&open)||editing?state.control===true&&state.mode==='session':sessionMode();
  $('status').textContent=actions&&open?(displayedSession?automatic:displayedControl?t('Управление','Control'):t('Только чтение','Read only')):
   sessionMode()&&!live&&!expanded?automatic+' · '+target:label;
  $('target').textContent=open?' · '+target:'';
  $('count').hidden=!open||!counted;
  $('count').textContent=open?fraction:'';
  $('count').title=available;
  toggle.title=open?[sessionMode()?sessionLabel():label,target,available].filter(Boolean).join(' · '):$('status').textContent;
  showPermissions(started(),open,target,available);
  if(inspectRights&&started()&&!open){
   $('target').textContent=' · '+target;
   toggle.title=[label,target,available].filter(Boolean).join(' · ');
  }
  compactStatus();
  if(inspectRights&&started())toggle.title+=' · '+(expanded?t('Скрыть разрешения','Hide permissions'):t('Показать разрешения','Show permissions'));
  if(clearerAccess){
   const settings=$('settings-label');
   settings.hidden=false;
   settings.textContent=expanded?t('Свернуть','Collapse'):simpleConnector&&!live?t('Подключения','Connections'):t('Настройки','Settings');
   const summary=open?[displayedSession?t('Без повторных подтверждений Mouse','No repeat approvals in Mouse'):
    displayedControl?t('Управление','Control'):t('Только чтение','Read only'),target,available,
    state.unlimited===true?t('Без лимита','No time limit'):''].filter(Boolean).join(' · '):toggle.title;
   toggle.title=summary+' · '+settings.textContent;
   panel.dataset.clearerAccess='true';
   // A newly opened sheet must begin with the native grant, not a scrolled-away draft.
   if(open&&expanded&&!editing){
    $('permissions').hidden=false;
   }
  }
  toggle.setAttribute('aria-label',toggle.title);
  switcher.setAttribute('aria-label',title);switcher.checked=live;
  switcher.hidden=!view.configured;
  switcher.disabled=!live&&!validTime()||busy==='disable'||(!live&&(!view.chat||!!busy||scope==='selected'&&!chosen.size));
  toggle.setAttribute('aria-expanded',String(expanded));options.hidden=!expanded;
  $('all').textContent=t('Весь Дом','Entire Home');
  $('scopes').setAttribute('aria-label',t('Что показать ИИ','What to share with AI'));
  $('room').textContent=t('Текущая комната','Current room');$('room').title=name;
  $('pick').textContent=t('Выбрать окна','Choose windows')+(scope==='selected'&&chosen.size?' · '+chosen.size:'');
  const locked=live&&!editing||!!busy;
  $('control-choice').hidden=!view.configured||live&&!editing;
  control.disabled=locked||!view.chat;
  $('control-label').textContent=editRights?t('Управление Mouse','Mouse control'):t('Разрешить управление комнатами и окнами?','Allow control of rooms and windows?');
  $('control-note').hidden=!live&&!control.checked;
  $('control-note').textContent=controlSummary(live&&!editing);
  $('scopes').disabled=locked;$('scopes').hidden=!view.configured||live&&!editing;
  for(const radio of radios)radio.checked=radio.value===scope;
  picker.hidden=live&&!editing||scope!=='selected';
  for(const input of picker.querySelectorAll('input'))input.disabled=locked;
  $('pair').hidden=!pairing;
  if(!pairing)code.value='';
  code.setAttribute('aria-label',additionalPair?t('Код дополнительного подключения ChatGPT','Additional ChatGPT connection code'):t('Код из ChatGPT','Code from ChatGPT'));
  confirm.textContent=t('Подтвердить','Confirm');confirm.disabled=!!busy||!/^\d{6}$/.test(code.value)||additionalPair&&state.phase!=='connected';
  const waiting=phase==='waiting';
  $('note').hidden=false;
  $('help').textContent=!view.configured?t('Нажмите «Подключить ChatGPT», чтобы создать личный коннектор в своём аккаунте. Если сайт уже создан, скопируйте его адрес и нажмите ту же кнопку.','Select Connect ChatGPT to create a personal connector. If you already created the site, copy its address and select the same button.'):waiting?t('Скажите «Маус, дай код» или отправьте в этой беседе сообщение','Say “Маус, дай код” or send this message in this chat'):
   additionalPair?t('Введите 6 цифр из ответа нужной беседы ChatGPT. Это дополнительное подключение получит те же окна, права и срок; текущее продолжает работать. «Стоп» отключит их все. На подтверждение — 5 минут после запроса кода.',
    'Enter the 6 digits from the intended ChatGPT conversation. This additional connection shares the same windows, permissions and expiry; your existing connection stays active. Stop revokes all connections. Confirm within 5 minutes of requesting the code.'):
   pairing?t('Введите 6 цифр из ответа ChatGPT или скажите «Маус, скопируй код», затем «Маус, вставь код». Это подтверждает выбранный доступ. На подключение — 5 минут после включения.','Enter the 6 digits from ChatGPT’s reply, or say “Маус, скопируй код”, then “Маус, вставь код”. This confirms the selected access. Pair within 5 minutes of switching on access.'):
   open?(control.checked?t('Назовите окно и действие в этом чате.','Name the window and action in this chat.'):t('Спросите об открытом окне прямо в этом чате.','Ask about an open window here.')):
   !view.chat?t('Откройте беседу в ChatGPT или отправьте первое сообщение. Затем включите доступ.','Open a ChatGPT conversation or send your first message. Then turn on access.'):
   t('Включите переключатель сверху и напишите «@Mouse дай код подключения». Голосом: «Маус, подключи весь Дом с управлением» — затем скопируйте и вставьте код командами Маусу.','Turn on the switch above and send “@Mouse give me a pairing code”. By voice: “Маус, подключи весь Дом с управлением”, then ask Mouse to copy and paste the code.');
  if(clearerAccess&&!view.configured)$('help').textContent=t(
   'Доступен личный коннектор ChatGPT. Сохраните файл настройки или проверьте ссылку уже созданного личного сайта. Управление Домом включается только после отдельного подтверждения.',
   'A personal ChatGPT connector is available. Save its setup file or verify an existing private site URL. Home control requires a separate confirmation.');
  if(simpleConnector&&view.configured&&view.chat){
   if(waiting)$('help').textContent=t('Напишите в чате или скажите голосом:','Type in the chat or say aloud:');
   else if(pairing&&!additionalPair)$('help').textContent=t('Введите 6 цифр из ответа ChatGPT.','Enter the 6 digits from ChatGPT’s reply.');
   else if(!live)$('help').textContent=t('Выберите права доступа и включите переключатель. Затем получите код в чате.','Choose permissions and turn on the switch. Then request a code in the chat.');
  }
  $('command').hidden=!waiting;
  $('command').textContent=waiting?t('@Mouse дай код подключения','@Mouse give me a pairing code'):'';
  const coverage=scope==='selected'?
   t('только в выбранных окнах','only in selected windows'):
   scope==='home'?t('в открытых и новых окнах всего Дома','in current and new windows across your Home'):
   t('в открытых и новых окнах этой комнаты','in current and new windows in this room');
  $('disclosure').hidden=!view.configured||!view.chat;
  $('disclosure').textContent=view.chat?[
   live?[target,available].filter(Boolean).join(' · ')+'\n':'',
   'ChatGPT'+t(' по запросу читает текст сайтов и ИИ-чатов ',' can request text from sites and AI chats ')+coverage+
    t(', даже после перехода на другой сайт. ', ', even after you visit another site. '),
   t('Приватные окна и защищённые страницы исключены. ','Private windows and protected pages are excluded. '),
   t('До отключения, смены беседы или блокировки Mac. При переходе в другую комнату доступ остаётся в выбранных пределах.','Until you disconnect, switch chats or lock your Mac. Switching rooms keeps the original scope.'),
  ].join(''):'';
  if(liveTalk()){
   $('help').textContent=t('Смена комнаты не прервёт разговор. Кнопка «Стоп» завершит его и отключит доступ.','Switching rooms keeps this conversation going. Stop ends the conversation and disconnects access.');
   $('control-note').textContent=t('Mouse по очереди отправляет новые ответы в эти два чата от вашего имени.','Mouse sends new replies to these two chats in turn on your behalf.');
   $('disclosure').textContent=t('Доступ к остальным окнам приостановлен.','Access to other windows is paused.');
  }
  if(inspectRights&&liveTalk()){
   $('help').textContent=t('«Завершить диалог» остановит обмен и сохранит подключение. «Отключить всё» закроет доступ к Дому.','End conversation keeps the connection. Disconnect all revokes Home access.');
  }
  if(inspectRights&&started()&&!liveTalk()){
   $('disclosure').textContent='ChatGPT'+
    t(' сможет запрашивать текст страниц и ИИ-чатов в пределах выбранной области при смене сайта. Приватные окна и защищённые страницы исключены. Блокировка Mac или смена беседы закрывает доступ.',
      ' can request pages and AI chat text within the scope, including after navigation. Private windows and protected pages are excluded. Locking your Mac or switching chats revokes access.')+
    (scope==='selected'?'':t(' Новые окна этой области также доступны.',' New windows in this scope are included.'));
   if(!control.checked)$('control-note').hidden=true;
  }
  $('error').hidden=!message;$('error').textContent=message;
  hubUI();localUI();
  if(pairOnly&&!live&&phase==='off'){
   $('status').textContent=scope==='room'?t('Доступ к Дому','Access to Mouse'):label;
   $('intro').hidden=!expanded;
   $('intro').classList.add('access-overview');
   $('intro').textContent=t('Сравнивайте страницы, ищите текст и работайте с окнами по команде. Вы сами выбираете окна и права. Для подключения нужен личный коннектор Mouse в ChatGPT.','Compare pages, find text and act on windows. Choose windows and permissions. Requires your personal Mouse connector in ChatGPT.');
  }
  if(view.aiId)layout();
 }
 function receive(next){
  if(!view||view.localOnly||!next?.phase||next.aiId!=null&&next.aiId!==view.aiId)return;
  const active=next.phase!=='off'&&next.phase!=='error';
  if(active&&(busy==='disable'||!view.chat||!view.configured||next.api||next.web===true))return;
  const before=state.phase;
  if(editRights&&next.permissionsChanged===true)editing=false;
  if(!active&&(started()||busy==='disable'||busy==='enable')){
   clearLocal();
  }else if(active&&!editing&&typeof next.control==='boolean'){
   control.checked=next.control;
   session.checked=sessionAvailable()&&next.mode==='session';
  }
  if(inspectRights&&active&&!editing&&typeof next.control==='boolean'){
   unlimited.checked=next.control&&chatSession()&&next.unlimited===true;
   timed.checked=next.control&&next.mode==='timed';
  }
  if(active&&!editing&&(next.minutes||next.unlimited===true&&chatSession())){
   unlimited.checked=chatSession()&&next.unlimited===true;
   if(next.minutes)minutes.value=String(next.minutes);
   timed.checked=next.mode==='timed';
  }
  state={...next};
  if(started()&&!editing&&next.scope)scope=next.scope;
  if(started()&&!editing&&scope==='selected'&&Array.isArray(next.ids))chosen=new Set(next.ids);
  if(Array.isArray(next.windows)){
   // Drop a draft choice when its displayed title, host or room has changed.
   if(!started())for(const row of next.windows){
    if(!chosen.has(row.id))continue;
    const old=windows.find(item=>item.id===row.id);
    if(!old||old.roomId!==row.roomId||old.site!==row.site||old.title!==row.title)chosen.delete(row.id);
   }
   windows=next.windows;rebuildPicker();
  }
  if(next.phase!==before&&['confirm','waiting'].includes(next.phase)||next.error)expanded=true;
  if(granted()&&before!=='connected'&&before!=='reading'){expanded=editRights;if(clearerAccess)$('hub').scrollTop=0;}
  if(editRights&&next.contextPairPhase)expanded=true;
  if(chatSession()&&next.phase==='off'&&next.notice&&!next.error)expanded=false;
  message=next.error||'';
  render();
  // A real list query can finish between frames. Give that event one short
  // visual pulse without delaying the native status or faking a running call.
  if(next.phase==='reading'&&before!=='reading'&&globalThis.matchMedia?.('(prefers-reduced-motion:no-preference)').matches){
   dot.animate([{transform:'scale(1.65)'},{transform:'scale(1)'}],{duration:700,easing:'ease-out'});
  }
 }
 async function request(action,args={}){
  if(!view||busy&&action!=='disable')return;
  if(action==='disable')clearLocal();
  const owner=view,stamp=events,requestId=++serial;busy=action;message='';render();
  try{
   const result=await N.homeAccess(action,{aiId:owner.aiId,...args});
   if(view!==owner||requestId!==serial)return;
   // Native events may have advanced a session while a request was outstanding.
   if(events===stamp){
    if(result?.error&&!result.phase){message=result.error;expanded=true;}else receive(result);
   }
  }catch{
   if(view===owner&&requestId===serial){
    if(action==='enable'&&!started())resetControl();
    expanded=true;message=t('Mouse не смог выполнить запрос. Попробуйте ещё раз.','Mouse could not complete the request. Please try again.');
   }
  }finally{
   if(view===owner&&requestId===serial){busy='';render();}
  }
 }
 function sync(){
  const next=current();
  if(next?.key===view?.key)return;
  const previous=view;
  // Keep the same object while a request or pairing is pending. Native state
  // asserts continuity and the chat identity must remain identical.
  if(next&&previous&&m.state.followPanel===true&&next.desk!==previous.desk&&
     next.aiId===previous.aiId&&next.key.slice(next.desk.length)===previous.key.slice(previous.desk.length)){
   Object.assign(previous,next);
   if(!started()&&!busy&&scope!=='selected'){
    scope='room';
    if(session.checked)resetControl();
   }
   render();
   if(expanded&&!started()&&!busy)void request('state');
   return;
  }
  if(clockTimer){clearInterval(clockTimer);clockTimer=null;}
  if(previous&&(started()||busy==='enable')){
   void N.homeAccess('disable',{aiId:previous.aiId}).catch(()=>{});
  }
  // Carry an ungranted choice only from this room's launcher or new-chat
  // page into its first conversation. A conversation change always resets it.
  const draft=next&&previous&&previous.web&&next.web&&!previous.chat&&previous.desk===next.desk&&
   (!previous.aiId||previous.aiId===next.aiId);
  if(!draft){chosen.clear();windows=[];picker.replaceChildren();scope='room';}
  resetHub();view=next;state={phase:'off'};busy='';message='';clearLocal();
  if(simpleConnector){++localSerial;globalThis.clearTimeout?.(localTimer);localBusy='';localState={phase:'off'};localNotice='';localReady=false;localMode=!!view?.localOnly;$('local-code').value='';}
  if(pairOnly&&!view)panel.remove();
  if(pairOnly&&view){
   $('local-advanced').open=false;
   panel.dataset.assistant=view.localOnly?'claude':'chatgpt';
   $('model').replaceChildren(new Option('Claude','Claude'));$('model').hidden=true;
  }
  panel.hidden=!view;code.value='';switcher.checked=false;switcher.disabled=true;
  if(!view){globalThis.clearTimeout?.(hubTimer);hub={activity:[]};layout();return;}
  expanded=(pairOnly&&(!!view.localOnly||!view.configured||!view.chat))||!view.aiId||scope!=='room';
  place();
  render();
  if(!view.localOnly&&(view.chat||scope==='selected'&&view.web))void request('state');
  if(simpleConnector&&(!webClaude||view.localOnly))void localRequest('status');
 }
 N.onHomeAccess(next=>{
  if(typeof next?.configured==='boolean'){m.homeConnectorConfigured=next.configured;sync();}
  if(next?.hub){if(view&&expanded)void refreshHub();return;}
  if(next?.draft)return;
  if(!view||view.localOnly||!next?.phase||next.aiId!=null&&next.aiId!==view.aiId)return;
  events++;receive(next);
 });
 toggle.addEventListener('click',()=>{
  expanded=!expanded;
  if(expanded&&!useLocal())void refreshHub();else {++hubSerial;globalThis.clearTimeout?.(hubTimer);}
  if(expanded&&inspectRights){options.scrollTop=0;if(clearerAccess)$('hub').scrollTop=0;}render();
  if(expanded&&view&&!started()&&!useLocal())void request('state');
  if(simpleConnector&&(!pairOnly||view.localOnly)&&expanded&&!localBusy)void localRequest('status');
 });
 for(const radio of radios)radio.addEventListener('change',()=>{
  if(started()&&!editing||busy||!radio.checked)return;
  scope=radio.value;render();if(scope==='selected')void request('state');
 });
 const accessOptions=()=>({scope,locale:m.locale,ids:scope==='selected'?[...chosen]:[],control:control.checked===true,
  ...(editRights?{shell:control.checked===true}:{}),
  ...(actions&&control.checked?{...(noLimit()?{unlimited:true}:{minutes:+minutes.value}),mode:sessionMode()?'session':timed.checked?'timed':'each'}:{})});
 control.addEventListener('change',()=>{
  if(busy||started()&&!editing)return;
  if(!control.checked){unlimited.checked=false;session.checked=false;timed.checked=false;}
  render();
 });
 switcher.addEventListener('change',()=>{
  if(useLocal()){if(localActive())void localRequest('stop');else {expanded=true;render();void localRequest('start');}return;}
  if(simpleConnector&&!pairOnly&&(localActive()||!localReady)&&!started()){render();return;}
  if(started()||busy==='enable'){void request('disable');return;}
  if(view&&!view.configured){switcher.checked=false;expanded=true;render();void request('personal-setup',{locale:m.locale});return;}
  if(!view?.chat||!view.configured||current()?.key!==view.key||switcher.disabled){sync();render();return;}
  expanded=true;void request('enable',accessOptions());
 });
 if(actions){
  minutes.addEventListener('input',render);timed.addEventListener('change',render);
  session.addEventListener('change',()=>{
   if(session.disabled)return;
   if(session.checked)timed.checked=false;
   render();
  });
  unlimited.addEventListener('change',()=>{if(!unlimited.disabled)render();});
  $('mic').addEventListener('click',()=>void N.homeAccess('microphone',{}).catch(()=>{}));
  $('rights').addEventListener('click',async()=>{
   if(busy||!view?.chat||$('rights').hidden)return;
   const owner=view;
   if(editRights){
    if(!granted()||liveTalk())return;
    editing=true;expanded=true;render();options.scrollTop=0;
    await request('state');if(owner===view&&editing)control.focus();return;
   }
   if(started())await request('disable');
   if(owner!==view||started())return;
   expanded=true;render();options.scrollTop=0;control.focus();
  });
  $('end-dialog').addEventListener('click',()=>{
   if(inspectRights&&liveTalk()&&!busy&&current()?.key===view.key)void request('stop-talk');
  });
  $('stop').addEventListener('click',()=>void request('disable'));
 }
 $('permission-cancel').addEventListener('click',()=>{
  if(!editRights||!editing||busy)return;
  editing=false;receive({...state});rebuildPicker();render();
 });
 $('permission-apply').addEventListener('click',()=>{
  if(!editRights||!editing||$('permission-apply').disabled||current()?.key!==view?.key)return;
  void request('change-permissions',accessOptions());
 });
 const pair=()=>{
  if(!confirm.disabled&&(state.phase==='confirm'||editRights&&state.phase==='connected'&&state.contextPairPhase==='confirm')&&current()?.key===view?.key){
   const value=code.value;code.value='';void request('confirm',{code:value});
  }
 };
 code.addEventListener('input',()=>{code.value=code.value.replace(/\D/g,'').slice(0,6);confirm.disabled=!!busy||code.value.length!==6||editRights&&state.contextPairPhase==='confirm'&&state.phase!=='connected';});
 code.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();pair();}});
 confirm.addEventListener('click',pair);
 setup.addEventListener('click',()=>{if(!setup.disabled&&!setup.hidden)void request(view.configured?'setup':'personal-setup',{locale:m.locale});});
 globalThis.MouseLocale?.onChange?.(()=>{if(view){rebuildPicker();render();}});
 function reveal(){
  sync();
  if(!view||panel.hidden)return false;
  if(simpleConnector&&useLocal()){expanded=true;render();toggle.focus();return true;}
  if(view.localOnly){$('local').open=true;$('local').querySelector('summary')?.focus();layout();return true;}
  expanded=true;
  render();options.scrollTop=0;if(clearerAccess)$('hub').scrollTop=0;
  toggle.focus?.({preventScroll:true});void refreshHub();
  return true;
 }
 return{sync,reveal};
};
