'use strict';
// Only the trusted Mouse shell has this API. Opening the panel never starts the microphone.
globalThis.createMouseVoiceHome=({N,model:m,show,status})=>{
 if(!['darwin','win32'].includes(N.platform)||typeof N.voiceHome!=='function'||typeof N.onVoiceHome!=='function')return;
 const text=(ru,en)=>m.locale==='en'?en:ru;
 const mic='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3"/></svg>';
 const indicator=document.createElement('div');
 indicator.id='mouse-voice-indicator';indicator.hidden=true;
 indicator.setAttribute('data-mouse-literal-text','');
 indicator.innerHTML=`
  <button type="button" aria-haspopup="dialog" aria-controls="mouse-voice-home">${mic}<span></span></button>
  <button type="button"><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="4" y="4" width="12" height="12" rx="2" fill="currentColor"/></svg></button>`;
 const [info,stop]=indicator.querySelectorAll('button');
 const toolbar=document.querySelector('.toolbar');
 toolbar?.insertBefore(indicator,toolbar.querySelector('#room-tabs-button'));
 const dialog=document.createElement('dialog');
 dialog.id='mouse-voice-home';
 dialog.setAttribute('aria-labelledby','voice-title');
 dialog.setAttribute('data-mouse-literal-text','');
 dialog.setAttribute('data-mouse-input-correction','off');
 dialog.innerHTML=`
  <header>${mic}<strong id="voice-title" lang="ru">Маус, я дома!</strong><button type="button" id="voice-close">×</button></header>
  <div class="voice-body">
   <section class="voice-intro">
    <label class="voice-switch">
     <span><strong id="voice-enable-label"></strong><small id="voice-phase" role="status"></small></span>
     <input id="voice-enable" type="checkbox" role="switch" aria-labelledby="voice-enable-label" aria-describedby="voice-permission" disabled autocomplete="off">
    </label>
    <p id="voice-permission"></p>
    <p id="voice-external"></p>
    <label class="voice-switch">
     <strong id="voice-chatgpt-label"></strong>
     <input id="voice-chatgpt" type="checkbox" role="switch" aria-labelledby="voice-chatgpt-label" aria-describedby="voice-chatgpt-hint" disabled autocomplete="off">
    </label>
    <p id="voice-chatgpt-hint"></p>
    <p id="voice-message" role="status" hidden></p>
    <button type="button" id="voice-resume" hidden></button>
   </section>
   <details>
    <summary id="voice-guide"></summary>
    <dl>
     <dt lang="ru">Маус, я дома!</dt><dd id="voice-wake"></dd>
     <dt lang="ru">Маус, открой GPT</dt><dd id="voice-open"></dd>
     <dt lang="ru">Маус, активируйся</dt><dd id="voice-activate"></dd>
     <dt lang="ru">Маус, голос</dt><dd id="voice-chat"></dd>
     <dt lang="ru">Маус, верни команды</dt><dd id="voice-return"></dd>
     <dt lang="ru">Маус, дай код</dt><dd id="voice-pair"></dd>
     <dt lang="ru">Маус, подключи весь Дом с управлением</dt><dd id="voice-connect"></dd>
     <dt lang="ru">Маус, скопируй код · Маус, вставь код</dt><dd id="voice-pair-confirm"></dd>
     <dt lang="ru">Маус, стоп</dt><dd id="voice-standby"></dd>
    </dl>
    <p id="voice-more"></p>
   </details>
   <section>
    <form id="voice-name-form" autocomplete="off">
     <label for="voice-name" id="voice-name-label"></label>
     <div class="voice-row">
      <input id="voice-name" maxlength="48" aria-labelledby="voice-name-label">
      <button id="voice-save" disabled></button>
     </div>
    </form>
    <p id="voice-profile"></p>
   </section>
   <section>
    <h3 id="voice-dates-label"></h3>
    <ul id="voice-dates" aria-labelledby="voice-dates-label"></ul>
    <form id="voice-date-form" autocomplete="off">
     <div class="voice-row">
      <input id="voice-date-title" required maxlength="80">
      <input id="voice-when" type="datetime-local" required step="60">
     </div>
     <div class="voice-row">
      <label class="voice-annual"><input id="voice-annual" type="checkbox"><span id="voice-repeat"></span></label>
      <button id="voice-add-date" disabled></button>
     </div>
    </form>
   </section>
   <section>
    <h3 id="voice-apps-label"></h3>
    <p id="voice-app-hint"></p>
    <ul id="voice-apps" aria-labelledby="voice-apps-label"></ul>
    <form id="voice-app-form" autocomplete="off">
     <div class="voice-row">
      <input id="voice-alias" required maxlength="36">
      <button id="voice-add-app" disabled></button>
     </div>
    </form>
   </section>
  </div>
  <div id="voice-error" role="alert" hidden></div>`;
 document.body.append(dialog);
 const get=id=>dialog.querySelector('#voice-'+id);
 const name=get('name'),title=get('date-title'),when=get('when'),annual=get('annual'),toggle=get('enable'),alias=get('alias');
 let state=null,dirty=false,pending='',revision=0,epoch=0,lists='';
 const label=(el,caption)=>{el.title=caption;el.setAttribute('aria-label',caption);};
 function translate(){
  label(get('close'),text('Закрыть','Close'));
  label(stop,text('Выключить голосовые команды Mouse','Turn off Mouse voice commands'));
  const captions={
   'enable-label':text('Слушать «Маус, я дома!»','Listen for “Маус, я дома!”'),
   permission:text('После «Маус, я дома!» начинайте каждую команду со слова «Маус». Mouse слушает локально, даже в Dock. Для паузы скажите «Маус, стоп».','After “Маус, я дома!” begin each command with “Маус”. Listening stays local, even in the Dock. Say “Маус, стоп” to return to standby.'),
   external:text('В чате ИИ команда «Маус, активируйся» отправляет текст, а «Маус, голос» может включить микрофон для сайта.','In an AI chat, “Маус, активируйся” sends a message and “Маус, голос” can enable the site’s microphone.'),
   'chatgpt-label':text('Микрофон для ChatGPT по команде «Маус, голос»','ChatGPT microphone on “Маус, голос”'),
   'chatgpt-hint':text('По этой команде выбранное окно chatgpt.com получит разовый доступ к микрофону без подтверждения. Команду может произнести любой, кто рядом.','Allow one microphone request from the selected chatgpt.com window per command without a prompt. Anyone nearby can say the command.'),
   resume:text('Снова слушать команды','Resume listening'),
   guide:text('Что сказать по-русски','What to say in Russian'),
   wake:text('Открывает сохранённый ChatGPT в 13-м окне и приветствует. Доступ к Дому включается отдельной командой. Каждую следующую команду начинайте со слова «Маус».','Opens your saved ChatGPT conversation in window 13 and greets you. Home access uses a separate command. Start each following command with “Маус”.'),
   open:text('Откройте нужный чат. Можно сказать «Маус, запусти Дипсик» или «Маус, открой ВК».','Choose a chat. You can also say “Маус, запусти Дипсик” or “Маус, открой ВК”.'),
   activate:text('В выбранном чате ИИ с пустым полем ввода Mouse отправит «Я дома. Поздоровайся и спроси, чем помочь.» Права на управление Домом задаются отдельно.','If the selected AI chat has no draft, Mouse sends “Я дома. Поздоровайся и спроси, чем помочь.” Home access is managed separately.'),
   chat:text('Нажимает кнопку голоса в чате и возобновляет локальные команды со словом «Маус». Микрофон сайта требует отдельного разрешения.','Presses the chat voice button and resumes local commands beginning with “Маус”. The site microphone has its own permission.'),
   return:text('Возвращает режим команд Mouse и пытается завершить голосовой чат по его отдельной кнопке.','Returns to Mouse commands and tries the chat’s explicit end-voice button.'),
   pair:text('Запрашивает код Mouse в ChatGPT. Сохраняет уже выданные права; для нового подключения предлагает чтение текущей комнаты. Пустую беседу начинает с приветствия.','Requests a Mouse code in ChatGPT. Keeps existing permissions; a new connection starts with read access to this room. Starts an empty conversation with a greeting.'),
   connect:text('Явно включает доступ ко всему Дому с управлением на сеанс. Уже выданные права не расширяет. «Маус, подключи Дом» включает только чтение всего Дома.','Explicitly enables whole-Home control for the session. Does not expand an existing grant. “Маус, подключи Дом” enables read-only access to the whole Home.'),
   'pair-confirm':text('Копирует только ожидаемый код подключения Mouse из последнего ответа ChatGPT и подтверждает его в Mouse. Не вставляет коды входа в сторонние поля.','Copies only the expected Mouse pairing code from ChatGPT’s latest response and confirms it in Mouse. Does not paste login codes into other fields.'),
   standby:text('Mouse снова ждёт фразу «Маус, я дома!». Чтобы выключить распознавание, скажите «Маус, выключи микрофон» или нажмите квадрат в верхней панели.','Mouse goes back to waiting for the wake phrase. To stop recognition, say “Маус, выключи микрофон” or press the square in the top bar.'),
   more:text('«Маус, сверни это» вернёт сетку окон. «Маус, сверни Дом» отправит весь браузер в Dock. Ещё примеры — «Маус, разверни второе окно», «Маус, сделай громче», «Маус, открой Телеграм в четвёртой комнате».','“Маус, сверни это” returns to the grid. “Маус, сверни Дом” minimises Mouse to the Dock. Try “Маус, разверни второе окно”, “Маус, сделай громче” or “Маус, открой Телеграм в четвёртой комнате”.'),
   'name-label':text('Как к вам обращаться?','What should Mouse call you?'),
   save:text('Сохранить','Save'),
   profile:text('Имя для приветствия, даты и список приложений хранятся на этом Mac.','Your greeting name, dates and app list stay on this Mac.'),
   'dates-label':text('Напоминания по местному времени','Reminders in local time'),
   repeat:text('Каждый год','Every year'),
   'add-date':text('Добавить','Add'),
   'apps-label':text('Приложения на Mac','Mac apps'),
   'app-hint':text('Дайте приложению имя из 1–3 русских слов без цифр. Скажите, например, «Маус, запусти калькулятор».','Give the app a name of 1–3 Russian words without digits. Try saying “Маус, запусти калькулятор”.'),
   'add-app':text('Выбрать приложение…','Choose app…')
  };
  for(const [id,value] of Object.entries(captions))get(id).textContent=value;
  title.placeholder=text('О чём напомнить?','What should I remind you about?');
  title.setAttribute('aria-label',title.placeholder);
  when.setAttribute('aria-label',text('Дата и время','Date and time'));
  alias.placeholder='калькулятор';
  alias.setAttribute('aria-label',text('Имя приложения для запуска голосом','Spoken app name'));
 }
 function list(kind,items){
  const dates=kind==='dates';
  get(kind).replaceChildren(...items.map(item=>{
   const row=document.createElement('li'),copy=document.createElement('div'),button=document.createElement('button');
   const value=dates?item.title:item.name;
   copy.textContent=value;
   if(dates){
    const detail=document.createElement('small'),date=new Date(item.when);
    const formatted=Number.isFinite(+date)?date.toLocaleString(m.locale==='en'?'en-GB':'ru-RU',{
     day:'numeric',month:'long',year:item.annual?undefined:'numeric',hour:'2-digit',minute:'2-digit'
    }):item.when;
    detail.textContent=formatted+(item.annual?text(' · каждый год',' · every year'):'');copy.append(detail);
   }
   button.type='button';button.textContent='×';label(button,text('Убрать ','Remove ')+value);
   button.onclick=()=>send(dates?'removeDate':'removeApp',{id:item.id});
   row.append(copy,button);return row;
  }));
 }
 function render(){
  const enabled=state?.enabled===true;
  const phase=state?.phase||(state?'off':'loading');
  const phases={
   off:text('Выключено','Off'),loading:text('Подготовка…','Starting…'),
   waiting:text('Жду фразу','On standby'),listening:text('Слушаю','Listening'),
   speaking:text('Говорю','Speaking'),handoff:text('Голос чата · команды','Chat voice · commands'),
   paused:text('Пауза','Paused'),error:text('Ошибка','Error')
  };
  const caption=phases[phase]||phases.error;
  indicator.hidden=!enabled||m.privateMode;
  indicator.dataset.phase=phase;info.querySelector('span').textContent=caption;
  label(info,text('Голосовые команды Mouse · ','Mouse voice commands · ')+caption);
  stop.disabled=pending==='disable';
  toggle.checked=enabled;
  get('chatgpt').checked=state?.chatgptMic===true;
  get('chatgpt').disabled=!state||!!pending;
  toggle.disabled=!state||!!pending&&!(enabled&&pending==='enable');
  get('phase').textContent=caption;
  get('message').textContent=state?.message||'';get('message').hidden=!state?.message;
  get('resume').hidden=!enabled||!['handoff','paused'].includes(phase);
  get('resume').disabled=!!pending;
  if(!dirty)name.value=state?.name||'';
  name.placeholder=state?.accountName||text('Без имени','No name');
  const dates=state?.dates||[],apps=state?.apps||[];
  const key=JSON.stringify([m.locale,dates,apps]);
  if(key!==lists){lists=key;list('dates',dates);list('apps',apps);}
  get('save').disabled=!state||!!pending||!dirty;
  get('add-date').disabled=!state||!!pending||dates.length>=64;
  get('add-app').disabled=!state||!!pending||apps.length>=20;
  for(const button of dialog.querySelectorAll('li button'))button.disabled=!!pending;
 }
 function error(value=''){
  get('error').textContent=value;get('error').hidden=!value;
  if(value&&!dialog.open)status?.(value);
 }
 function update(next){
  if(m.privateMode||typeof next?.enabled!=='boolean')return;
  revision++;state=next;render();
 }
 async function send(action,payload={}){
  const read=action==='state',interrupt=action==='disable'&&pending!=='disable';
  if(m.privateMode||(!read&&(!state||pending&&!interrupt)))return false;
  const before=revision,session=epoch;
  if(!read){pending=action;render();}
  error();
  try{
   const result=await N.voiceHome(action,payload);
   if(m.privateMode||session!==epoch||(!read&&pending!==action))return false;
   if(result?.error)throw new Error(result.error);
   if(typeof result?.enabled!=='boolean')throw new Error(text('Не удалось получить состояние Mouse.','Could not read Mouse status.'));
   // A pushed state supersedes a snapshot requested before that event.
   if(before===revision)update(result);
   return true;
  }catch(e){
   if(!m.privateMode&&session===epoch&&(read?before===revision:pending===action))error(e.message);
   return false;
  }finally{
   if(session===epoch&&!read&&pending===action){pending='';render();}
  }
 }
 function sync(){
  if(m.privateMode){
   epoch++;revision++;state=null;pending='';dirty=false;
   if(dialog.open)dialog.close();
   get('date-form').reset();get('app-form').reset();error();render();return;
  }
  translate();render();return send('state');
 }
 async function open(){
  if(m.privateMode||dialog.open)return;
  const session=epoch;
  dirty=false;get('date-form').reset();get('app-form').reset();
  dialog.querySelector('.voice-body').scrollTop=0;
  const ready=sync();
  try{await show(dialog,{isCurrent:()=>!m.privateMode&&session===epoch});}
  catch(e){if(!m.privateMode)status?.(e.message);}
  await ready;
 }
 get('close').onclick=()=>dialog.close();
 info.onclick=open;
 stop.onclick=()=>send('disable');
 toggle.onchange=()=>send(toggle.checked?'enable':'disable');
 get('chatgpt').onchange=event=>{
  if(!event.isTrusted||!dialog.open){render();return;}
  send('chatgptMic',{enabled:get('chatgpt').checked});
 };
 get('resume').onclick=()=>send('resume');
 name.oninput=()=>{dirty=true;get('save').disabled=!!pending||!state;};
 get('name-form').onsubmit=async e=>{
  e.preventDefault();
  const value=name.value;
  if(await send('rename',{name:value.trim()})&&value===name.value){dirty=false;render();}
 };
 get('date-form').onsubmit=async e=>{
  e.preventDefault();
  const date={title:title.value.trim(),when:when.value,annual:annual.checked};
  if(!date.title){title.focus();return;}
  if(await send('addDate',date)&&title.value.trim()===date.title&&when.value===date.when&&annual.checked===date.annual)get('date-form').reset();
 };
 get('app-form').onsubmit=async e=>{
  e.preventDefault();
  const value=alias.value.trim().replace(/\s+/g,' ');
  if(!/^[а-яё]{1,22}(?: [а-яё]{1,22}){0,2}$/iu.test(value)){
   error(text('Введите от одного до трёх русских слов без цифр.','Enter one to three Russian words without digits.'));
   alias.focus();return;
  }
  const count=state?.apps.length;
  if(await send('addApp',{name:value})&&state?.apps.length>count)alias.value='';
 };
 N.onVoiceHome(next=>{
  if(m.privateMode)return;
  update(next);
  // Let a new user try the wake phrase straight from Settings. Never discard edits.
  if(next?.awakened&&dialog.open&&!dirty&&!title.value&&!when.value&&!alias.value&&!annual.checked)dialog.close();
  if(typeof next?.reminder==='string')status?.(next.reminder);
 });
 return{sync,open};
};
