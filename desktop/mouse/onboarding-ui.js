'use strict';

(function () {
 function createMouseOnboardingUI({N, show, locale = () => 'ru', setLocale = () => {},
   onContinue = () => {}, onClose = () => {}, document: doc = globalThis.document} = {}) {
  if (!N?.onboarding || !doc) return {open: async () => false, close() {}, sync() {}, dispose() {}};
  const standalone = doc.body.hasAttribute('data-mouse-welcome');
  const host = doc.createElement(standalone ? 'section' : 'dialog');
  host.className = 'mouse-onboarding'; host.id = 'mouse-onboarding'; host.hidden = true;
  host.tabIndex = -1;
  host.setAttribute('aria-labelledby', 'mouse-onboarding-title');
  host.innerHTML = `
   <div class="onboarding-shell">
    
    <div class="onboarding-main">
     <button type="button" class="onboarding-close" data-ob="dismiss">×</button>
     <section data-page="language" id="pick">
      <h1 id="mouse-onboarding-title">Choose your language</h1>
      <label class="picker"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="10"/><ellipse cx="12" cy="12" rx="4" ry="10"/><path d="M2 12H22"/></svg>
      <select aria-label="Choose your language" data-ob="picker"></select><span aria-hidden="true">⌄</span></label>
      <button type="button" class="onboarding-primary" data-ob="language-next">Continue <span aria-hidden="true">→</span></button>
     </section>
     <section data-page="intro" hidden><img data-ob="runner" width="600" height="400" alt=""></section>
     <section data-page="hello" hidden>
      <h1 id="greet" data-copy="hello"></h1><p data-copy="about"></p>
      <h2 data-copy="setup"></h2>
      <button type="button" class="onboarding-primary" data-ob="create" data-copy="create"></button>
      <button type="button" class="secondary" data-ob="skip" data-copy="skip"></button>
      <button type="button" class="onboarding-link" data-ob="signin" data-copy="signIn"></button>
     </section>
     <section data-page="signup" hidden>
      <h1 data-copy="create"></h1>
      <form class="onboarding-form" data-ob="registration">
       <label><span data-copy="name"></span><input data-ob="username" autocomplete="name" maxlength="64" required></label>
       <label><span data-copy="passwordLabel"></span><input data-ob="pw" autocomplete="new-password" data-secret type="password" required minlength="15" maxlength="128"><small data-copy="pwHint"></small></label>
       <label><span data-copy="confirm"></span><input data-ob="repeat" autocomplete="new-password" data-secret type="password" required minlength="15" maxlength="128"></label>
       <button class="onboarding-primary" data-copy="create" type="submit"></button>
       <button type="button" class="onboarding-link" data-ob="return" data-copy="back"></button>
      </form>
     </section>
     <section data-page="account" hidden>
      <p class="onboarding-eyebrow" data-copy="accountEyebrow"></p><h1 id="mouse-onboarding-account-title" data-copy="accountTitle"></h1>
      <p class="onboarding-description" data-copy="accountBody"></p>
      <div class="onboarding-account-card" data-ob="identity"><div class="onboarding-avatar" data-ob="avatar" aria-hidden="true">M</div><div><strong data-ob="name"></strong><span data-ob="id"></span></div><span class="onboarding-account-badge" data-ob="badge"></span></div>
      <div class="onboarding-access" data-ob="access" role="status"></div>
      <div class="onboarding-entry-actions" data-ob="entry-actions">
       <button type="button" class="onboarding-primary onboarding-wide" data-ob="continue"><span data-copy="continue"></span><span aria-hidden="true">→</span></button>
       <button type="button" class="onboarding-primary onboarding-wide" data-ob="show-login" data-copy="signIn"></button>
       <button type="button" class="onboarding-secondary" data-ob="retry" data-copy="retry"></button>
       <button type="button" class="onboarding-link" data-ob="switch-user" data-copy="switchUser"></button><button type="button" class="onboarding-link" data-ob="logout"></button>
      </div>
      <form class="onboarding-form" data-ob="login-form" autocomplete="off" hidden>
       <label for="onboarding-id"><span data-copy="idLabel"></span><input id="onboarding-id" name="username" type="text" inputmode="numeric" autocomplete="username" pattern="[1-9][0-9]{0,14}" required maxlength="15" placeholder="2"></label>
       <label for="onboarding-password"><span data-copy="passwordLabel"></span><span class="onboarding-password-wrap"><input id="onboarding-password" type="password" data-secret autocomplete="off" required minlength="15" maxlength="128"><button type="button" data-ob="reveal-password" aria-controls="onboarding-password" aria-pressed="false">◉</button></span></label>
       <button type="submit" class="onboarding-primary onboarding-wide" data-copy="signIn"></button>
       <div class="onboarding-form-links"><button type="button" class="onboarding-link" data-ob="forgot" data-copy="forgot"></button><button type="button" class="onboarding-link" data-ob="back" data-copy="back"></button></div>
      </form>
      <form class="onboarding-form" data-ob="recover-form" autocomplete="off" hidden>
       <label for="onboarding-recover-id"><span data-copy="idLabel"></span><input id="onboarding-recover-id" type="text" inputmode="numeric" autocomplete="username" pattern="[1-9][0-9]{0,14}" required maxlength="15"></label>
       <label for="onboarding-recovery-code"><span data-copy="recoveryCode"></span><input id="onboarding-recovery-code" type="password" data-secret autocomplete="off" required maxlength="256"></label>
       <label for="onboarding-new-password"><span data-copy="newPassword"></span><input id="onboarding-new-password" type="password" data-secret autocomplete="off" required minlength="15" maxlength="128"></label>
       <label for="onboarding-confirm-password"><span data-copy="confirmPassword"></span><input id="onboarding-confirm-password" type="password" data-secret autocomplete="off" required minlength="15" maxlength="128"></label>
       <button type="submit" class="onboarding-primary onboarding-wide" data-copy="recover"></button>
       <button type="button" class="onboarding-link" data-ob="back" data-copy="back"></button>
      </form>
      <section class="onboarding-recovery" data-ob="recovery" hidden><h2 data-copy="saveCode"></h2><p data-copy="saveCodeBody"></p><code data-ob="new-code"></code><div class="onboarding-recovery-actions"><button type="button" data-ob="copy-recovery" data-copy="copy"></button><button type="button" data-ob="download-recovery" data-copy="download"></button></div><label class="onboarding-checkbox"><input type="checkbox" data-ob="saved-code"><span data-copy="savedCode"></span></label><button type="button" class="onboarding-primary onboarding-wide" data-ob="ack-recovery" data-copy="openProfile"></button></section>
      <div class="onboarding-guest" data-ob="guest-section"><button type="button" class="onboarding-link" data-ob="guest" data-copy="guest"></button><small data-ob="guest-note"></small></div>
     </section>
     <p class="onboarding-notice" data-ob="notice" role="status" aria-live="polite" hidden></p>
     <footer class="onboarding-footer"><button type="button" class="onboarding-link" data-ob="language"></button><span data-copy="privateNote"></span></footer>
    </div>
   </div>`;
  (standalone ? doc.querySelector('#mouse-welcome-root') || doc.body : doc.body).append(host);
  const $ = selector => host.querySelector(selector), field = name => $('[data-ob="' + name + '"]');
  const words = {
   ru: {spaceTitle:'Ваше пространство — с вами',spaceBody:'Вкладки, рабочие столы и настройки сохраняются на этом устройстве.',languageEyebrow:'Mouse',languageTitle:'Выберите язык',languageBody:'Язык можно изменить в настройках.',next:'Продолжить',accountEyebrow:'MOUSE ID · 2 ИЗ 2',accountTitle:'Добро пожаловать в Mouse',accountBody:'Войдите в своё пространство или начните без аккаунта.',continue:'Продолжить в своём профиле',signIn:'Войти с Mouse ID',retry:'Повторить проверку',switchUser:'Войти с другим Mouse ID',idLabel:'Mouse ID — ваш номер',passwordLabel:'Пароль',forgot:'Не помню пароль',back:'Назад',recoveryCode:'Код восстановления',newPassword:'Новый пароль',confirmPassword:'Повторите новый пароль',recover:'Восстановить доступ',saveCode:'Сохраните новый код',saveCodeBody:'Предыдущий код больше не действует. Этот код нужен, если вы забудете пароль.',copy:'Скопировать',download:'Сохранить TXT',savedCode:'Я сохранил новый код восстановления',openProfile:'Открыть мой профиль',guest:'Продолжить без аккаунта',changeLanguage:'Язык: Русский',privateNote:'Mouse ID необязателен',close:'Продолжить без изменения существующих данных',hidePassword:'Скрыть пароль',showPassword:'Показать пароль',guestTitle:'Ваш локальный профиль',guestId:'Без аккаунта',ready:'Готово',locked:'Защищён',guestNote:'Существующие данные сохранятся. Откроется отдельный локальный профиль.',localNote:'Можно войти в Mouse ID позже в настройках.',checking:'Проверяем доступ…',opening:'Открываем профиль…',copied:'Код скопирован.',downloaded:'Код сохранён в Загрузки.',invalidId:'Введите свой числовой Mouse ID.',passwordLength:'Пароль должен содержать от 15 до 128 символов.',passwordMismatch:'Пароли не совпадают.',recoveryInvalid:'Введите код восстановления Mouse ID.',failure:'Не удалось выполнить действие. Попробуйте ещё раз.',saveFirst:'Сначала сохраните код восстановления.',network:'Нет связи с Mouse ID. Сохранённый аккаунт и данные остались на месте. Повторите проверку после подключения к сети.',storage:'Не удалось открыть защищённую запись входа. Данные профиля сохранены. Разрешите доступ в системном окне macOS, если оно появится, затем повторите проверку.',expired:'Срок входа истёк. Войдите снова, чтобы открыть сохранённый профиль.',authentication:'Подтвердите вход в Mouse ID. Сохранённый профиль останется закрытым до проверки.',mismatch:'На этом устройстве выбран другой защищённый профиль. Войдите в нужный Mouse ID.',recovery:'Доступ восстановлен. Сначала сохраните новый код восстановления.',verified:'Ваш вход подтверждён. Откроется прежний профиль со всеми локальными данными.'},
   en: {spaceTitle:'Your space stays with you',spaceBody:'Tabs, desktops and settings stay saved on this device.',languageEyebrow:'Mouse',languageTitle:'Choose your language',languageBody:'You can change this later in Settings.',next:'Continue',accountEyebrow:'MOUSE ID · 2 OF 2',accountTitle:'Welcome to Mouse',accountBody:'Sign in to your space or continue without an account.',continue:'Continue to my profile',signIn:'Sign in with Mouse ID',retry:'Check again',switchUser:'Use a different Mouse ID',idLabel:'Mouse ID — your number',passwordLabel:'Password',forgot:'Forgot your password?',back:'Back',recoveryCode:'Recovery code',newPassword:'New password',confirmPassword:'Confirm new password',recover:'Recover access',saveCode:'Save your new code',saveCodeBody:'The previous code no longer works. Keep this code in case you forget your password.',copy:'Copy code',download:'Save TXT',savedCode:'I saved my new recovery code',openProfile:'Open my profile',guest:'Continue without an account',changeLanguage:'Language: English',privateNote:'Mouse ID is optional',close:'Continue without changing existing data',hidePassword:'Hide password',showPassword:'Show password',guestTitle:'Your local profile',guestId:'No account',ready:'Ready',locked:'Protected',guestNote:'Existing data stays saved. A separate local profile will open.',localNote:'You can sign in later in Settings.',checking:'Checking access…',opening:'Opening your profile…',copied:'Code copied.',downloaded:'Code saved to Downloads.',invalidId:'Enter your numeric Mouse ID.',passwordLength:'Use a password with 15 to 128 characters.',passwordMismatch:'The passwords do not match.',recoveryInvalid:'Enter your Mouse ID recovery code.',failure:'Could not complete the action. Please try again.',saveFirst:'Save the recovery code first.',network:'Mouse ID is offline. Your saved account and data are still here. Reconnect and check again.',storage:'The protected sign-in record could not be opened. Your profile data is saved. Allow access in the macOS system prompt, if shown, then check again.',expired:'Your sign-in has expired. Sign in again to open your saved profile.',authentication:'Confirm your Mouse ID sign-in. The saved profile stays closed until verification.',mismatch:'Another protected profile is selected on this device. Sign in to the Mouse ID you want to use.',recovery:'Access recovered. Save your new recovery code first.',verified:'Your sign-in is verified. Your existing profile and local data will open.'}
  };
  if (N.platform === 'win32') {
   words.ru.storage = 'Windows не смогла открыть защищённую запись входа. Данные профиля сохранены. Повторите проверку или подтвердите вход в Mouse ID.';
   words.en.storage = 'Windows could not open the protected sign-in record. Your profile data is saved. Retry the check or confirm your Mouse ID sign-in.';
  }
  const catalog=globalThis.MouseLanguages?.languages||[['en','English'],['ru','Русский']];
  Object.assign(words,globalThis.WelcomeLocales||{});
  Object.assign(words.en,{"hello":"Hi! Welcome to your home on the internet.","setup":"Let’s set up Mouse","about":"Keep work and personal browsing in separate rooms. Open several sites side by side in each room.","create":"Create a Mouse ID","skip":"Skip","name":"Your name","confirm":"Confirm password","pwHint":"Use 15 to 128 characters.","language":"Language","saveCodeBody":"Keep this code in a safe place. You will need it if you forget your password.","accountEyebrow":"Mouse ID","storage":"Could not open your saved profile. Check your system permissions and try again."});
  Object.assign(words.ru,{"hello":"Привет! Это твой дом в интернете.","setup":"Давай настроим Mouse","about":"Создай отдельные комнаты для работы и отдыха. В каждой можно открыть несколько сайтов рядом.","create":"Создать Mouse ID","skip":"Пропустить","name":"Твоё имя","confirm":"Повтори пароль","pwHint":"От 15 до 128 символов.","language":"Язык","accountEyebrow":"Mouse ID","signIn":"Войти в Mouse ID","saveCodeBody":"Сохрани код в надёжном месте. Он понадобится, если ты забудешь пароль."});
  for(const [code,name] of [...catalog].sort((a,b)=>a[1].localeCompare(b[1],'en'))){
   const opt=doc.createElement('option');opt.value=code;opt.lang=code;opt.textContent=name;field('picker').append(opt);
  }
  field('picker').value='en';
  let introTimer;
  let state = null, selectedLocale = 'en', page = 'language', mode = 'entry';
  let opened = false, disposed = false, busy = false, ticket = 0, stateVersion = 0, recoveryKey = '', recoveryPending = false;
  const tr = key => words[selectedLocale]?.[key]||words.en[key];
  function notice(message = '', failed = false) { field('notice').textContent = message; field('notice').hidden = !message; field('notice').dataset.error = String(failed); }
  function clearSecrets() { for (const input of host.querySelectorAll('[data-secret]')) { input.value = ''; input.type = 'password'; } field('reveal-password').setAttribute('aria-pressed', 'false'); }
  function clearRecovery() { recoveryKey = ''; recoveryPending = false; field('new-code').textContent = ''; field('saved-code').checked = false; }
  function apply(next, {initial = false} = {}) {
   if (!next || next.v !== 1 || !catalog.some(([code])=>code===next.locale)) throw Error(tr('failure'));
   state = next;
   if (initial || page !== 'language') selectedLocale = state.languageChosen ? state.locale : 'en';
   if(initial){page=next.blocked||next.account?.accountId||next.account?.recoveryPending?'account':next.languageChosen?'hello':'language';field('picker').value=selectedLocale;}
   if(next.blocked||next.account?.recoveryPending||next.account?.accountId&&page!=='account')page='account';
   setLocale(state.locale); render();
  }
  function render() {
   if (disposed) return;
   doc.documentElement.lang = page==='language'?'en':selectedLocale; host.dataset.stage=page;
   doc.documentElement.dir=page!=='language'&&['ar','fa','he','ur'].includes(selectedLocale)?'rtl':'ltr';
   field('picker').disabled=busy;
   field('language').textContent=catalog.find(([c])=>c===selectedLocale)?.[1];
   for (const node of host.querySelectorAll('[data-copy]')) node.textContent = tr(node.dataset.copy);
   for (const node of host.querySelectorAll('[data-page]')) node.hidden = node.dataset.page !== page;
   for (const node of host.querySelectorAll('[data-step]')) node.dataset.active = String(node.dataset.step === page);
   for (const node of host.querySelectorAll('[data-language]')) node.setAttribute('aria-pressed', String(node.dataset.language === selectedLocale));
   host.setAttribute('aria-labelledby', page === 'language' ? 'mouse-onboarding-title' : page==='hello'?'greet':'mouse-onboarding-account-title');
   field('dismiss').setAttribute('aria-label', tr('close'));
   field('reveal-password').setAttribute('aria-label', tr($('#onboarding-password').type === 'password' ? 'showPassword' : 'hidePassword'));
   const account = state?.account || {}, known = Number.isSafeInteger(account.accountId), blocked = state?.blocked === true;
   field('name').textContent = known ? account.name || 'Mouse ID' : blocked ? (selectedLocale === 'en' ? 'Saved protected profile' : 'Сохранённый профиль') : tr('guestTitle');
   field('id').textContent = known ? 'Mouse ID ' + account.accountId : blocked ? (selectedLocale === 'en' ? 'Sign-in required' : 'Нужен вход в Mouse ID') : tr('guestId');
   field('avatar').textContent = known && account.name ? Array.from(account.name.trim())[0]?.toUpperCase() || 'M' : 'M';
   field('badge').textContent = known ? tr(blocked ? 'locked' : 'ready') : '';
   field('badge').hidden = !known && !blocked; if (blocked) field('badge').textContent = tr('locked'); field('badge').dataset.locked = String(blocked);
   field('access').textContent = known || blocked ? tr(state?.access?.reason) || tr('authentication') : '';
   field('access').hidden = !field('access').textContent; field('access').dataset.blocked = String(blocked);
   const recovery = recoveryPending || account.recoveryPending === true;
   field('identity').hidden = mode !== 'entry' || recovery;
   field('entry-actions').hidden = mode !== 'entry' || recovery;
   field('continue').hidden = blocked || !known;
   field('show-login').hidden = !blocked && known;
   field('switch-user').hidden = true;
   field('logout').hidden = !known && !blocked; field('logout').textContent = selectedLocale === 'en' ? 'Sign out of Mouse ID' : 'Выйти из Mouse ID';
   field('guest-section').hidden = known || blocked || recovery;
   field('retry').hidden = !blocked || state?.access?.retryable !== true;
   field('login-form').hidden = mode !== 'login' || recovery;
   field('recover-form').hidden = mode !== 'recover' || recovery;
   field('recovery').hidden = !recovery;
   field('new-code').textContent = recoveryKey;
   field('guest-note').textContent = known || blocked ? tr('guestNote') : tr('localNote');
   for (const button of host.querySelectorAll('button')) button.disabled = busy || state?.busy === true;
   for (const input of host.querySelectorAll('input')) input.disabled = busy || state?.busy === true;
   // The user can always close/cancel a pending network operation. Native main
   // decides whether the current profile is available; close never signs out.
   field('dismiss').disabled = false;
   for (const key of ['show-login','switch-user']) field(key).disabled ||= account.available !== true;
   for (const form of [field('login-form'),field('recover-form')]) form.querySelector('button[type="submit"]').disabled ||= account.available !== true;
   field('ack-recovery').disabled ||= !recoveryKey || !field('saved-code').checked;
   field('copy-recovery').disabled ||= !recoveryKey; field('download-recovery').disabled ||= !recoveryKey;
  }
  async function native(action, payload = {}) {
   if (disposed || !opened || busy) return;
   const current = ++ticket, version = stateVersion; busy = true; notice(); render();
   try {
    const result = await N.onboarding(action, payload);
    if (disposed || !opened || current !== ticket) return;
    if (version === stateVersion || action === 'set-language') apply(result);
    if(action==='set-language'){
     selectedLocale=result.locale;mode='entry';
     if(result.blocked||result.account?.accountId||result.account?.recoveryPending)page='account';
     else if(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)page='hello';
     else{
      page='intro';
      const finish=()=>{if(opened&&page==='intro'){page='hello';render();field('create').focus();}};
      const img=field('runner');img.onerror=finish;img.src='welcome-mouse.gif';
      clearTimeout(introTimer);introTimer=setTimeout(finish,2450);
     }
     render();
    }
    if (result.closed) { clearSecrets(); clearRecovery(); close(); onContinue(result); }
    return result;
   } catch (error) { if (opened && current === ticket) notice(error.message || tr('failure'), true); }
   finally { if (current === ticket) { busy = false; if (state) state.busy = false; render(); } }
  }
  function accountValue(value) {
   const next = value?.state || value;
   if (!next || !['guest','locked','authenticated'].includes(next.phase)) return;
   if (state) state = {...state, account: {...state.account, phase: next.phase, accountId: next.accountId, name: next.name,
    available: next.available === true, recoveryPending: next.recoveryPending === true}};
   if(next.recoveryPending||next.accountId)page='account';
   const key = value?.recoveryKey || next.recoveryKey;
   if (typeof key === 'string' && /^[A-Za-z0-9_-]{43}$/.test(key)) { if (recoveryKey !== key) field('saved-code').checked = false; recoveryKey = key; recoveryPending = true; }
   else if (!next.recoveryPending) clearRecovery();
   render();
  }
  async function accountAction(action, payload = {}) {
   if (disposed || !opened || busy || !N.account) return;
   const current = ++ticket; busy = true; clearSecrets(); notice(); render();
   try {
    const result = await N.account(action, payload);
    if (disposed || !opened || current !== ticket) return;
    if (action === 'copy-recovery' || action === 'download-recovery') {
     if (result?.ok !== true) throw Error(tr('failure'));
     notice(tr(action === 'copy-recovery' ? 'copied' : 'downloaded'));
    } else {
     accountValue(result);
     if (action === 'ack-recovery') { clearRecovery(); notice(tr('opening')); }
     else if (!recoveryPending && (result?.state || result)?.phase === 'authenticated') notice(tr('opening'));
    }
   } catch (error) { if (opened && current === ticket) notice(error.message || tr('failure'), true); }
   finally { if (current === ticket) { busy = false; render(); } }
  }
  async function dismiss() {
   if (disposed || !opened) return;
   ++ticket; busy = false; clearSecrets(); clearRecovery();
   // Invalidate a late auth reply before the native guest/current transition.
   try { await N.account?.('cancel', {}); } catch { /* Main still owns the close boundary. */ }
   return native('dismiss');
  }
  function showLogin({different = false} = {}) {
   clearSecrets(); notice(); mode = 'login';
   $('#onboarding-id').value = different ? '' : state?.account?.accountId ? String(state.account.accountId) : '';
   render(); ($('#onboarding-id').value ? $('#onboarding-password') : $('#onboarding-id')).focus();
  }
  function numericId(input) { const raw = input.value.trim(); if (!/^[1-9]\d{0,14}$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw Error(tr('invalidId')); return Number(raw); }
  function password(input) { const value = input.value.normalize('NFC'); if (Array.from(value).length < 15 || Array.from(value).length > 128) throw Error(tr('passwordLength')); return value; }
  for (const button of host.querySelectorAll('[data-language]')) button.onclick = () => { selectedLocale = button.dataset.language; render(); };
  field('language-next').onclick = () => native('set-language',{locale:field('picker').value});
  field('skip').onclick=()=>native('continue');
  field('create').onclick=()=>{page='signup';notice();render();field('username').focus();};
  field('return').onclick=()=>{clearSecrets();notice();page='hello';render();};
  field('signin').onclick=()=>{page='account';showLogin();};
  field('registration').onsubmit=e=>{
   e.preventDefault();
   try{
    const name=field('username').value.trim(),pw=password(field('pw'));
    if(!name){field('username').focus();return;}
    if(pw!==field('repeat').value.normalize('NFC'))throw Error(tr('passwordMismatch'));
    void accountAction('register',{name,password:pw});
   }catch(err){notice(err.message,true);}
  };
  field('language').onclick = () => { clearSecrets(); mode = 'entry'; field('picker').value=selectedLocale; page = 'language'; notice(); render(); };
  field('continue').onclick = () => native('continue');
  field('guest').onclick = () => native(state?.blocked || state?.account?.accountId ? 'guest' : 'continue');
  field('retry').onclick = () => native('retry'); field('dismiss').onclick = dismiss;
  field('logout').onclick = () => accountAction('logout');
  field('show-login').onclick = () => showLogin(); field('switch-user').onclick = () => showLogin({different: true});
  field('forgot').onclick = () => { clearSecrets(); $('#onboarding-recover-id').value = $('#onboarding-id').value; mode = 'recover'; notice(); render(); $('#onboarding-recovery-code').focus(); };
  for (const button of host.querySelectorAll('[data-ob="back"]')) button.onclick = () => { clearSecrets(); mode = 'entry'; if(!state?.blocked&&!state?.account?.accountId)page='hello';notice();render(); };
  field('reveal-password').onclick = () => { const input = $('#onboarding-password'); input.type = input.type === 'password' ? 'text' : 'password'; field('reveal-password').setAttribute('aria-pressed', String(input.type === 'text')); render(); input.focus(); };
  field('login-form').onsubmit = event => { event.preventDefault(); try { const payload = {accountId: numericId($('#onboarding-id')), password: password($('#onboarding-password'))}; void accountAction('login', payload); } catch (error) { notice(error.message, true); } };
  field('recover-form').onsubmit = event => { event.preventDefault(); try {
   const payload = {accountId: numericId($('#onboarding-recover-id')), password: password($('#onboarding-new-password')), recoveryKey: $('#onboarding-recovery-code').value.trim()};
   if ($('#onboarding-new-password').value.normalize('NFC') !== $('#onboarding-confirm-password').value.normalize('NFC')) throw Error(tr('passwordMismatch'));
   if (!/^[A-Za-z0-9_-]{43}$/.test(payload.recoveryKey)) throw Error(tr('recoveryInvalid'));
   void accountAction('recover', payload);
  } catch (error) { notice(error.message, true); } };
  field('copy-recovery').onclick = () => accountAction('copy-recovery'); field('download-recovery').onclick = () => accountAction('download-recovery');
  field('saved-code').onchange = render;
  field('ack-recovery').onclick = () => { if (field('saved-code').checked && recoveryKey) void accountAction('ack-recovery'); };
  host.addEventListener('cancel', event => { event.preventDefault(); void dismiss(); });
  host.addEventListener('keydown', event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); void dismiss(); } });
  const offState = N.onOnboarding?.(value => { if (!opened || disposed) return; stateVersion++; try { apply(value); } catch { notice(tr('failure'), true); } });
  const offAccount = N.onAccount?.(value => { if (opened && !disposed) accountValue(value); });
  async function open(initialState) {
   if (disposed) return false;
   const current = ++ticket; opened = true; host.hidden = false; clearSecrets(); clearRecovery(); notice();
   if (!standalone) { if (show) await show(host); else if (!host.open) host.showModal(); }
   try {
    const value = initialState || await N.onboarding('state');
    if (!opened || disposed || current !== ticket) return false;
    apply(value, {initial: true});
    if (value.account?.recoveryPending && N.account) { const account = await N.account('state'); if (opened && current === ticket) accountValue(account); }
    if (opened && current === ticket) host.focus({preventScroll: true});
    return true;
   } catch (error) { if (opened && current === ticket) notice(error.message || tr('failure'), true); return false; }
  }
  function close() { clearTimeout(introTimer); if (!opened) return; opened = false; ++ticket; busy = false; clearSecrets(); clearRecovery(); if (!standalone && host.open) host.close(); host.hidden = true; onClose(); }
  function sync() { if (opened) render(); }
  function dispose() { if (disposed) return; close(); disposed = true; offState?.(); offAccount?.(); host.remove(); }
  return {open, close, sync, dispose, isOpen: () => opened};
 }
 globalThis.createMouseOnboardingUI = createMouseOnboardingUI;
 if (typeof module !== 'undefined' && module.exports) module.exports = {createMouseOnboardingUI};
 if (typeof document !== 'undefined' && document.body?.hasAttribute('data-mouse-welcome')) {
  const ui = createMouseOnboardingUI({N: globalThis.MouseNative});
  globalThis.MouseWelcome = ui;
  void ui.open();
  globalThis.addEventListener?.('pagehide', () => ui.dispose(), {once: true});
 }
})();
