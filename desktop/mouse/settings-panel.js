'use strict';
globalThis.createMouseSettings=({N,siteIcon=()=>null,model:m,action,openPage,setTheme,setLocale,setAppearance,changeLayout,applySide,save,zoom,onSidebar,status,show,onHomeAccess,refreshHomeAccess,onOrchestration,onVoiceHome})=>{
 const d=document.querySelector('#settings-dialog'),body=d.querySelector('.dialog-content');
 const supportsHome=['darwin','win32'].includes(N.platform)&&typeof N.homeAccess==='function'&&typeof N.onHomeAccess==='function'&&typeof onHomeAccess==='function';
 const supportsVoice=['darwin','win32'].includes(N.platform)&&typeof N.voiceHome==='function'&&typeof N.onVoiceHome==='function'&&typeof onVoiceHome==='function';
 const adBlockInfoUrls=new Set(['https://creativecommons.org/licenses/by-sa/3.0/','https://creativecommons.org/licenses/by/3.0/','https://support.google.com/youtube/answer/14129599','https://www.youtube.com/static?template=terms']);
 const shapes={
  voice:'<rect x="9" y="2" width="6" height="13" rx="3"></rect><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3"></path>',
  overview:'<rect x="3" y="3" width="7" height="7" rx="2"></rect><rect x="14" y="3" width="7" height="7" rx="2"></rect><rect x="3" y="14" width="7" height="7" rx="2"></rect><rect x="14" y="14" width="7" height="7" rx="2"></rect>',
  surfaces:'<path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"></path>',
  appearance:'<path d="M20.8 13.4A9 9 0 1 1 10.6 3.2a7 7 0 0 0 10.2 10.2Z"></path><path d="m17 3 .5 1.5L19 5l-1.5.5L17 7l-.5-1.5L15 5l1.5-.5Z"></path>',
  workspace:'<rect x="3" y="4" width="18" height="16" rx="3"></rect><path d="M3 9h18M12 9v11"></path><path d="M6 6.5h.01M9 6.5h.01"></path>',
  privacy:'<path d="m12 3 8 3v5c0 5-4.3 8.5-8 10-3.7-1.5-8-5-8-10V6Z"></path><path d="m8.5 12 2.3 2.3 4.7-4.6"></path>',
  imports:'<rect x="4" y="12" width="16" height="8" rx="2.5"></rect><path d="M12 3v12m-4-4 4 4 4-4M7 17h.01"></path>',
  capture:'<path d="M8 5.5 9.5 3h5L16 5.5h3a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2Z"></path><circle cx="12" cy="12.5" r="4"></circle>',
  downloads:'<path d="M12 3v12m-4-4 4 4 4-4M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"></path>',
  documents:'<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9Z"></path><path d="M14 3v6h6M8 13h8M8 17h5"></path>',
  about:'<circle cx="12" cy="12" r="9"></circle><path d="M12 11v6M12 7h.01"></path>',
  settings:'<path d="M4 6h16M4 12h16M4 18h16"></path><circle cx="8" cy="6" r="2" fill="currentColor"></circle><circle cx="16" cy="12" r="2" fill="currentColor"></circle><circle cx="10" cy="18" r="2" fill="currentColor"></circle>',
  search:'<circle cx="10.5" cy="10.5" r="6.5"></circle><path d="m16 16 4 4"></path>',
  close:'<path d="m6 6 12 12M18 6 6 18"></path>',
  chevron:'<path d="m9 5 7 7-7 7"></path>',
  check:'<path d="m5 12 4 4L19 6"></path>',
  key:'<circle cx="8" cy="9" r="5"></circle><path d="m12 13 8 8m-3-3 3-3m-6 0 3-3"></path>',
  update:'<path d="M20 7v5h-5M4 17v-5h5"></path><path d="M6 6a8 8 0 0 1 13 1l1 2M4 15l1 2a8 8 0 0 0 13 1"></path>'
 };
 const svg=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${shapes[name]||shapes.settings}</svg>`;
 const icon=(name,tone)=>`<span class="settings-icon" data-icon="${name}" data-tone="${tone}">${svg(name)}</span>`;
 const pages=[
  {id:'overview',title:'Общие',description:'Главные настройки — всегда под рукой.',icon:'overview',tone:'blue'},
  {id:'appearance',title:'Оформление',description:'Тема, цвета и детали интерфейса.',icon:'appearance',tone:'purple'},
  MouseChromeSurfaceSettings.page,
  {id:'workspace',title:'Комнаты и окна',description:'Удобное пространство для ваших задач.',icon:'workspace',tone:'blue'},
  {id:'privacy',title:'Приватность',description:'Реклама, инкогнито и история просмотра.',icon:'privacy',tone:'green'},
  {id:'imports',title:'Пароли и перенос',description:'Ваши закладки и пароли из другого браузера.',icon:'key',tone:'amber'},
  {id:'capture',title:'Снимки и архив',description:'Скриншоты, сочетания клавиш и локальный архив.',icon:'capture',tone:'pink'},
  {id:'downloads',title:'Загрузки',description:'Уведомления о скачанных файлах.',icon:'downloads',tone:'cyan'},
  {id:'documents',title:'Документы',description:'Просмотр файлов внутри Mouse.',icon:'documents',tone:'orange'},
  {id:'about',title:'О Доме',description:'Версия, обновления и полезные сочетания.',icon:'about',tone:'slate'}
 ];
 const heading=(name,tone,title,hint='')=>`<div class="settings-card-heading">${icon(name,tone)}<div><h3>${title}</h3>${hint?`<p>${hint}</p>`:''}</div></div>`;
 const toggle=(key,label,hint='',featured=false)=>`<label class="settings-switch${featured?' settings-switch-feature':''}"><span class="settings-control-copy"><strong>${label}</strong>${hint?'<small>'+hint+'</small>':''}</span><input type="checkbox" role="switch" data-setting="${key}"></label>`;
 const quick=(id,hint)=>{const p=pages.find(x=>x.id===id);return `<button type="button" class="settings-quick-link" data-settings-page="${id}">${icon(p.icon,p.tone)}<span><strong>${p.title}</strong><small>${hint}</small></span>${svg('chevron')}</button>`;};
 d.dataset.nonmodal='true';d.setAttribute('aria-label','Настройки');
 d.querySelector('header').innerHTML=`<span class="settings-heading-icon">${icon('settings','slate')}</span><div><strong>Настройки</strong></div><button type="button" class="settings-close" data-close-dialog aria-label="Закрыть настройки">${svg('close')}</button>`;
 body.innerHTML=`<div class="settings-layout">
  <aside class="settings-sidebar">
   <label class="settings-search">${svg('search')}<span class="library-sr">Найти настройку</span><input id="settings-search" type="search" placeholder="Поиск настроек" autocomplete="off"><button id="settings-search-clear" type="button" aria-label="Очистить поиск" hidden>${svg('close')}</button></label>
   <nav class="settings-navigation" aria-label="Разделы настроек">${pages.map(p=>`<button type="button" class="settings-nav-item" data-settings-page="${p.id}" aria-current="${p.id==='overview'?'page':'false'}">${icon(p.icon,p.tone)}<span class="settings-nav-label">${p.title}</span></button>`).join('')}</nav>
   <div class="settings-sidebar-footer">
    <div id="settings-profile" class="settings-profile" hidden>
     <button id="settings-profile-open" type="button" class="settings-profile-card" aria-label="Редактировать профиль" aria-expanded="false" aria-controls="settings-profile-editor">
      <span class="settings-profile-avatar" aria-hidden="true"><img id="settings-profile-photo" alt="" hidden><span id="settings-profile-initials">М</span></span>
      <span class="settings-profile-copy"><strong><code id="settings-profile-name">Твой профиль</code></strong><small id="settings-profile-id"></small><small id="settings-cheese"></small></span>
     </button>
     <button id="settings-profile-flash" type="button" class="settings-profile-flash" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m14 2-9 12h7l-2 8 9-12h-7z"></path></svg><span id="settings-profile-flash-label">Флэш — передать файлы</span></button>
    </div>
    <div id="settings-sidebar-release" class="settings-sidebar-release"><span id="settings-sidebar-version"></span><button id="settings-sidebar-update" type="button" data-settings-action="updates">Проверить</button></div>
   </div>
  </aside>
  <div class="settings-main" role="region" aria-labelledby="settings-page-title" tabindex="-1">
   <div class="settings-page-heading"><h2 id="settings-page-title">Общие</h2><p id="settings-page-description">Главные настройки — всегда под рукой.</p></div>
   <p id="settings-private-note" class="settings-notice" hidden>Инкогнито. Часть настроек недоступна; изменения оформления действуют только в этой сессии.</p>
   <p id="settings-message" role="status" aria-live="polite" hidden></p>
   <div id="settings-empty" hidden>${icon('search','slate')}<h3>Ничего не найдено</h3><p>Попробуйте «реклама», «тема» или «снимки».</p><button type="button" id="settings-search-reset">Сбросить поиск</button></div>
   <section id="settings-account-panel" hidden></section>
   <div id="settings-profile-editor" class="settings-profile-editor" data-account-profile-editor hidden>
    <label id="settings-profile-name-label" for="settings-profile-name-input">Имя</label><input id="settings-profile-name-input" type="text" maxlength="80" autocomplete="nickname" placeholder="Твоё имя">
    <div class="settings-profile-avatar-actions"><button id="settings-profile-mouse-choose" type="button">Выбрать Мауса</button><button id="settings-profile-avatar-choose" type="button">Выбрать фото</button><button id="settings-profile-avatar-remove" type="button" hidden>Убрать фото</button></div>
    <p id="settings-profile-local-note">Имя и фото сохраняются на этом устройстве.</p>
    <div class="settings-profile-editor-actions"><button id="settings-profile-save" type="button">Сохранить</button><button id="settings-profile-cancel" type="button">Отмена</button></div>
   </div>
   <div class="settings-sections">
    <section class="settings-card" data-settings-section="happ" data-pages="privacy" data-keywords="VPN Happ Xray TUN DirectSites исключения маршрутизация VK ВК музыка Admitad рег ру reg.ru">
     ${heading('privacy','green','Happ · VPN')}
     <div id="happ-editor" data-mouse-literal-text></div>
    </section>
    <section class="settings-card settings-adblock-card" data-settings-section="privacy" data-pages="overview privacy" data-keywords="adblock ad block ads реклама реклам вк vk фильтр защита privacy">
     ${heading('privacy','green','Реклама и фильтры')}
     ${toggle('blockAds','Блокировать рекламу','Блокирует рекламные запросы. После изменения при необходимости обновите страницу.',true)}
     <div class="settings-status-row" data-state="off"><span class="settings-status-dot" aria-hidden="true"></span><strong id="settings-blockads-label">Выключена</strong><small id="settings-adblock-state" role="status" aria-live="polite" hidden></small></div><button type="button" class="settings-exceptions-link" data-settings-page="privacy" data-settings-target="adblock-exclusions">Исключения сайтов ${svg('chevron')}</button>
     <details class="settings-details" id="settings-adblock-details">
      <summary>Как устроено</summary>
      <p class="hint">Mouse на компьютере проверяет запросы на вашем устройстве и отменяет те, которые совпадают с включёнными правилами блокировки рекламы.</p>
      <p class="hint">Этот блокировщик не переписывает ответы сайтов и не меняет исходный код на их серверах. Он не обходит DRM и не открывает платные видео без необходимого доступа.</p>
      <p class="hint"><span>Встроенные списки</span> — <a href="https://creativecommons.org/licenses/by-sa/3.0/" data-settings-adblock-info>EasyList (CC BY-SA 3.0)</a>, <a href="https://creativecommons.org/licenses/by/3.0/" data-settings-adblock-info>RU AdList (CC BY 3.0)</a>. <span>Авторы и источники указаны в настройках списков.</span></p>
      <p class="hint"><span>У сайтов есть собственные условия использования. YouTube указывает, что блокировка рекламы нарушает его условия, и может ограничивать воспроизведение при включённом блокировщике.</span> <a href="https://www.youtube.com/static?template=terms" data-settings-adblock-info>Условия YouTube</a> · <a href="https://support.google.com/youtube/answer/14129599" data-settings-adblock-info>Разъяснение YouTube</a></p>
      <p class="hint">Блокировку можно выключить целиком или добавить отдельный сайт в исключения. После изменения настройки при необходимости обновите страницу.</p>
      <button type="button" class="settings-exceptions-link" data-settings-page="privacy" data-settings-target="adblock-subscriptions">Списки и лицензии ${svg('chevron')}</button>
     </details>
    </section>
    ${supportsHome?`
    <section class="settings-card" data-settings-section="home-access" data-pages="overview privacy" data-mouse-literal-text
      data-keywords="ChatGPT ИИ Дом Дому показать доступ подключение подключить управление чат 13 13-е окно код ИИ маус ChatGPT GPT AI Home connection connect access chat window Mouse" hidden>
     ${heading('workspace','green','Доступ ИИ к Дому')}
     <label class="settings-switch settings-switch-feature">
      <span class="settings-control-copy"><strong id="settings-home-label"></strong><small id="settings-home-hint"></small></span>
      <input id="settings-home-switch" type="checkbox" role="switch" aria-labelledby="settings-home-label" aria-describedby="settings-home-hint" autocomplete="off" disabled>
     </label>
     <button id="settings-orchestration" type="button" hidden></button>
     <button id="settings-home-open" type="button" hidden></button>
    </section>`:''}
    ${supportsVoice?`
    <section class="settings-card" data-settings-section="voice-home" data-pages="overview privacy" data-mouse-literal-text hidden
      data-keywords="Маус я дома голос микрофон команды имя даты напоминания приложения voice microphone commands name dates reminders apps">
     ${heading('voice','blue','Маус, я дома!')}
     <button id="settings-voice-open" type="button"></button>
    </section>`:''}
    <section class="settings-overview-links" data-settings-section="overview-links" data-pages="overview" data-settings-searchable="false">
     <h3>Настройте под себя</h3><div class="settings-quick-grid">${quick('appearance','Тема, цвета и масштаб')}${quick('workspace','Комнаты и расположение окон')}${quick('capture','Снимки и горячие клавиши')}${quick('imports','Закладки и пароли')}</div>
     <p class="settings-autosave">${svg('check')}<span>Изменения сохраняются автоматически.</span></p>
    </section>
    <section class="settings-card" data-settings-section="appearance" data-pages="overview appearance" data-keywords="theme dark light color white black temperature тёмная темная светлая цвет белый чёрный черный оттенок температура теплый тёплый холодный apple стекло" hidden>
     ${heading('appearance','purple','Тема и цвета')}
     <div class="settings-theme-switch" role="group" aria-label="Тема Дома"><button type="button" data-settings-theme="light" aria-pressed="false">Светлая</button><button type="button" data-settings-theme="dark" aria-pressed="false">Тёмная</button><button type="button" data-settings-theme="glass" data-mac-glass aria-pressed="false">Стекло</button></div><p id="settings-material-note" class="hint" data-mac-glass>Стекло сохраняет выбранные цвета верхней и нижней панелей.</p>
     ${toggle('syncWebsiteTheme','Синхронизировать тему сайтов','Сайты следуют теме Mouse через системное предпочтение и поддерживаемые переключатели оформления. Настройки аккаунтов не меняются.')}
     <label class="settings-switch"><span class="settings-control-copy"><strong>Прямоугольная сетка</strong><small>Без скруглений, с тонкими разделителями между окнами.</small></span><input id="settings-square-grid" type="checkbox" role="switch"></label>
     <div class="mouse-tone-controls">${MouseToneControls.markup('settings')}</div>
     <p id="settings-appearance-private" class="hint" hidden>В инкогнито изменения действуют только до выхода.</p>
    </section>
    ${MouseChromeSurfaceSettings.markup({heading,platform:N.platform})}
    <section class="settings-card" data-settings-section="interface" data-pages="appearance" data-keywords="язык русский english language logo favicon" hidden>
     ${heading('settings','blue','Детали интерфейса')}
     <label class="settings-field"><span>Язык интерфейса</span><select id="settings-language"><option value="ru">Русский</option><option value="en">English</option></select></label>
     ${toggle('showFavicons','Значки сайтов в окнах')}
     <div class="dialog-actions"><button type="button" data-settings-action="start-settings">Фон и закладки нового окна</button><button type="button" data-settings-action="fullscreen">Полный экран</button></div>
    </section>
    <section class="settings-card" data-settings-section="scale" data-pages="appearance" data-keywords="zoom scale размер шрифт масштаб" hidden>
     ${heading('search','cyan','Масштаб страниц')}
     <div class="settings-scale"><label for="settings-scale">Масштаб всех страниц</label><output id="settings-scale-value">100%</output><input id="settings-scale" type="range" min="25" max="500" step="5" value="100"><button type="button" id="settings-scale-reset">100%</button><small>Изменения сразу видны в открытых окнах.</small></div>
    </section>
    <section class="settings-card" data-settings-section="workspace" data-pages="workspace" data-keywords="окна рабочий стол сетка layout grid ai ии жест gesture" hidden>
     ${heading('workspace','blue','Рабочее пространство')}
     <label class="settings-field"><span>Окон в комнате</span><select id="settings-layout"><option>1</option><option>2</option><option>3</option><option>4</option><option>6</option><option>8</option><option>9</option><option>12</option></select></label>
     <label class="settings-field"><span>Ширина панели ИИ</span><input id="settings-ai-width" type="range" min="240" max="800" step="10"></label>
     ${toggle('desktopGestures','Переключать комнаты жестом','Два пальца по горизонтали или колесо в Норе.')}
     <div class="dialog-actions"><button type="button" data-settings-action="desktops">Комнаты</button><button type="button" data-settings-action="new-desktop">Добавить комнату</button></div>
    </section>
    <section class="settings-card" data-settings-section="imports" data-pages="imports" data-keywords="import chrome chromium safari html json csv перенос закладк пароль password" hidden>
     ${heading('imports','amber','Перенос данных','Из другого браузера в Mouse')}
     <p class="hint">Выберите файл экспорта из другого браузера. Исходные данные остаются на месте.</p>
     <div class="dialog-actions"><button type="button" id="settings-import-bookmarks">Импорт закладок</button><button type="button" id="settings-import-passwords">Импорт паролей CSV</button></div>
     <p id="settings-import-state" class="hint"></p>
     <details class="settings-details"><summary>Форматы и хранение данных</summary><p class="hint" id="settings-import-password-help">Закладки: HTML или Chromium JSON. Пароли: CSV. Войдите в Mouse ID и откройте сохранённые пароли тем же паролем Mouse ID. Импортированные записи останутся только на этом устройстве.</p></details>
    </section>
    <section class="settings-card" data-settings-section="passwords" data-pages="imports" data-keywords="password credential пароль пароли логин copy" hidden>
     ${heading('key','amber','Ваши пароли')}
     <div id="settings-local-passwords" hidden><p class="hint">Пароли сайтов хранятся только на этом устройстве. Их открывает тот же пароль, который вы указали при регистрации Mouse ID.</p><button id="settings-password-manager" type="button" data-settings-action="passwords">Управлять паролями</button></div>
     <details id="settings-passwords" class="settings-details"><summary>Сохранённые пароли</summary><input id="settings-password-query" type="search" placeholder="Поиск паролей" autocomplete="off" aria-label="Найти сохранённый пароль"><div id="settings-password-list"></div><button type="button" id="settings-password-more" hidden>Показать ещё</button></details>
    </section>
    <section class="settings-card" data-settings-section="adblock-subscriptions" data-pages="privacy" data-keywords="adblock subscriptions easylist ruadlist фильтры списки обновление подписки url реклама" hidden></section>
    <section class="settings-card" data-settings-section="adblock-exclusions" data-pages="privacy" data-keywords="adblock exception allowlist сайт исключения домен адрес url www реклама" hidden></section>
    <section class="settings-card" data-settings-section="private-browsing" data-pages="privacy" data-keywords="private incognito history bookmarks инкогнито приватность история закладки" hidden>
     ${heading('privacy','slate','История и приватный режим')}
     <div class="dialog-actions"><button type="button" id="mouse-site-rules">Разрешения сайтов</button></div>
     <div class="dialog-actions" data-vault-entry hidden><button type="button" data-settings-action="passwords">Пароли и защита на этом компьютере</button></div>
     <div class="dialog-actions"><button type="button" data-settings-action="privacy">Открыть инкогнито</button><button type="button" data-settings-action="history">История</button><button type="button" data-settings-action="bookmarks">Закладки</button></div>
     <p class="hint">В истории можно найти и удалить выбранные записи. Данные обычного профиля не переносятся в инкогнито.</p>
    </section>
    <section class="settings-card" data-settings-section="capture" data-pages="capture" data-keywords="screenshot screen capture archive control ctrl снимок снимки скриншот экран архив буфер горячие клавиши" hidden>
     ${heading('capture','pink','Снимки и локальный архив')}
     <label class="settings-switch"><span class="settings-control-copy"><strong>Автосбор снимков и текста</strong><small>Из буфера и выбранной папки, пока Дом открыт.</small></span><input id="settings-archive" type="checkbox" role="switch"></label>
     <p id="settings-archive-state" class="hint"></p><div class="dialog-actions"><button type="button" data-settings-action="captures">Открыть архив</button><button type="button" id="settings-archive-folder">Папка скриншотов</button><button type="button" data-settings-action="screenshot">Сделать снимок</button></div>
    </section>
    <section class="settings-card" data-settings-section="downloads" data-pages="downloads" data-keywords="download скачивание файлы уведомления" hidden>
     ${heading('downloads','cyan','Завершение загрузки')}${toggle('downloadBounce','Подскок стрелки после скачивания')}${toggle('downloadBadge','Число новых файлов у стрелки','Сбрасывается при открытии загрузок.')}<div class="dialog-actions"><button type="button" data-settings-action="downloads">Открыть загрузки</button></div>
    </section>
    <section class="settings-card" data-settings-section="documents" data-pages="documents" data-keywords="pdf doc docx word excel xlsx txt документ файл office" hidden>
     ${heading('documents','orange','Открыть документ')}<p class="hint">PDF, Word, Excel и текст открываются в окнах только для просмотра.</p><div class="dialog-actions" id="settings-document-actions"></div>
    </section>
    <section class="settings-card" data-settings-section="updates" data-pages="about" data-keywords="update version обновление версия установить" hidden>
     ${heading('update','blue','Обновления')}<p>Версия <strong id="settings-version"></strong></p><p id="settings-update-state" class="hint"></p><progress id="settings-update-progress" max="100" hidden></progress><div class="dialog-actions"><button type="button" data-settings-update="check">Проверить обновления</button><button type="button" data-settings-update="download" hidden>Скачать</button><button type="button" data-settings-update="install" hidden>Установить и перезапустить</button><button type="button" data-settings-update="open" hidden>Открыть установщик</button></div>
    </section>
    <section class="settings-card" data-settings-section="about" data-pages="about" data-keywords="mouse browser сайт website shortcuts сочетания клавиш" hidden>
     ${heading('about','slate','О Доме')}<p><strong>mouse.black</strong></p><p class="hint" id="settings-shortcuts"></p><div class="dialog-actions"><button type="button" data-settings-action="website">Открыть сайт</button></div>
    </section>
   </div>
  </div>
 </div>`;
 document.querySelector('#workspace').append(d);
 const $=s=>d.querySelector(s);let opened=false,serial=0,queryTimer,credentialOffset=0,adBlockSerial=0,selectedPage='overview',lastAdBlockState;
 let profileState=null,profileSerial=0,profileBusy=false,profileEditing=false,profilePrivate=!!m.privateMode,avatarPrompted=false;
 $('[data-setting="blockAds"]').setAttribute('aria-describedby','settings-adblock-state');
 const surfaceSettingsUI=MouseChromeSurfaceSettings.create({dialog:d,model:m,setAppearance,setTheme,N,status});
 const toneControls=MouseToneControls.create({container:$('.mouse-tone-controls'),prefix:'settings',model:m,setAppearance});
 const adBlockExceptionsUI=globalThis.createMouseAdBlockExceptions?.({N,model:m,container:$('[data-settings-section=adblock-exclusions]'),status});
 const adBlockSubscriptionsUI=globalThis.createMouseAdBlockSubscriptions?.({N,model:m,container:$('[data-settings-section=adblock-subscriptions]'),status});
 const message=(value,error=false)=>{const node=$('#settings-message');node.hidden=!value;node.textContent=value;node.dataset.error=String(error);};
 const run=fn=>Promise.resolve().then(fn).catch(e=>{message(e.message,true);status(e.message);});
 const accountUI=typeof N.account==='function'?globalThis.createMouseAccountUI?.({N,model:m,container:$('#settings-account-panel'),status,onProfile:options=>{if(options?.avatar)return openAvatar();if(options?.edit){profileEditing=true;renderProfile();$('#settings-profile-name-input').focus({preventScroll:true});}else void refreshProfile();}}):null;
 const avatarPicker=globalThis.createMouseAvatarPicker?.({N,model:m,show,status,onChange:value=>{if(m.privateMode)return;profileState=profileValue(value);renderProfile();}});
 if(accountUI)$('#mouse-account-profile-slot').append($('#settings-profile-editor'));
 const profileText=(ru,en)=>m.locale==='en'?en:ru;
 function directDomains(value){
  const hosts=new Set();
  for(const entry of value.split(/[\s,;]+/).filter(Boolean)){
   const name=entry.replace(/^domain:/i,'').replace(/\.$/,'');
   if(!name||/[\\/@:?#*%]/.test(name))throw Error();
   const host=new URL('https://'+name).hostname;
   if(host.length>253||!host.includes('.')||/\.\d+$/.test(host)||host.split('.').some(s=>!/^([a-z0-9]|[a-z0-9][a-z0-9-]{0,61}[a-z0-9])$/.test(s)))throw Error();
   hosts.add(host);
  }
  if(!hosts.size||hosts.size>100)throw Error();
  return [...hosts];
 }
 function happRoute(hosts){
  const profile={Name:'Mouse Direct',GlobalProxy:'true',DirectSites:hosts.map(h=>'domain:'+h),
   DirectIp:['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16','169.254.0.0/16','224.0.0.0/4','255.255.255.255'],
   ProxySites:[],ProxyIp:[],BlockSites:[],BlockIp:[],DomainStrategy:'AsIs',FakeDNS:'false',
   RemoteDNSType:'DoH',RemoteDNSDomain:'https://cloudflare-dns.com/dns-query',RemoteDNSIP:'1.1.1.1',
   DomesticDNSType:'DoH',DomesticDNSDomain:'https://dns.google/dns-query',DomesticDNSIP:'8.8.8.8',
   DnsHosts:{'cloudflare-dns.com':'1.1.1.1','dns.google':'8.8.8.8'},Geoipurl:'',Geositeurl:''};
  return 'happ://routing/onadd/'+btoa(JSON.stringify(profile));
 }
 function setupHapp(){
  const box=$('#happ-editor'),key='mouse.happ.domains.v1';
  if(!box||m.privateMode||box.dataset.lang===m.locale)return;
  box.dataset.lang=m.locale;
  const tr=(ru,en)=>m.locale==='ru'?ru:en;
  const make=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
  const presets=['admitad.ru admitad.com','reg.ru','vk.com vk.ru userapi.com vkuseraudio.net vkuseraudio.ru vk-cdn.net vkuser.net'];
  const intro=make('p',tr('Сайты без VPN · все приложения','Sites outside VPN · all apps'));
  const note=make('p',tr('После импорта эти домены и поддомены увидят ваш обычный IP. Остальные сайты останутся в туннеле.','After import these domains and subdomains see your real IP. Other sites stay in the tunnel.'));
  const form=make('div');form.className='settings-profile-editor-actions';
  const field=make('textarea');field.rows=5;field.maxLength=6000;field.spellcheck=false;field.dir='ltr';
  field.setAttribute('aria-label',tr('Домены без VPN','Domains outside VPN'));
  field.style.cssText='box-sizing:border-box;width:100%;resize:vertical;padding:12px;border-radius:12px;background:transparent;color:inherit;border:1px solid currentColor;font:inherit;line-height:1.5;margin:12px 0';
  field.value=presets.join(' ').split(' ').join('\n');
  try{field.value=localStorage.getItem(key)??field.value;}catch{}
  const result=make('p');result.setAttribute('role','status');
  const actions=make('div');actions.className='settings-profile-editor-actions';
  const btn=(parent,title,fn)=>{const b=make('button',title);b.type='button';b.onclick=fn;parent.append(b);return b;};
  function edit(){result.replaceChildren();try{localStorage.setItem(key,field.value);}catch{}}
  field.oninput=edit;
  presets.forEach((group,i)=>btn(form,['+ Admitad','+ REG.RU','+ VK'][i],()=>{try{field.value=directDomains(field.value+' '+group).join('\n');edit();}catch{invalid();}}));
  btn(form,tr('Очистить','Clear'),()=>{field.value='';edit();field.focus();});
  function invalid(){result.textContent=tr('Введите от 1 до 100 доменов без https:// и путей, например reg.ru.','Enter 1–100 domains without https:// or paths, e.g. reg.ru.');}
  async function copy(profile){
   let hosts;try{hosts=directDomains(field.value);}catch{return invalid();}
   const data=profile?happRoute(hosts):hosts.map(h=>'domain:'+h).join('\n');
   field.value=hosts.join('\n');edit();
   try{await navigator.clipboard.writeText(data);result.textContent=profile?tr('Скопировано. В Happ откройте Маршрутизацию и импортируйте из буфера. Выберите Mouse Direct и переподключитесь.','Copied. Import from clipboard in Happ Routing, select Mouse Direct and reconnect.'):tr('Скопировано для DirectSites вашего профиля.','Copied for DirectSites in your profile.');}
   catch{const out=make('textarea');out.readOnly=true;out.value=data;result.replaceChildren(tr('Скопируйте вручную','Copy manually'),out);out.focus();out.select();}
  }
  btn(actions,tr('Копировать профиль Happ','Copy Happ profile'),()=>copy(true));
  btn(actions,tr('Только правила','Rules only'),()=>copy(false));
  const detail=make('small',tr('Импорт обновляет Mouse Direct. DNS профиля — Cloudflare и Google. Чтобы сохранить текущие правила и DNS, добавьте только правила в DirectSites. Для отмены выберите прежний профиль в Happ.','Import updates Mouse Direct. DNS uses Cloudflare and Google. To keep existing rules and DNS, add rules only to DirectSites. Select your previous Happ profile to undo.'));
  box.replaceChildren(intro,note,form,field,actions,result,detail);
 }
 const voiceSection=$('[data-settings-section=voice-home]');
 if(voiceSection)$('#settings-voice-open').onclick=()=>{if(!m.privateMode){close();onVoiceHome();}};
 // This preference controls the panel only. Consent and its lifetime belong to that panel.
 const homeSection=$('[data-settings-section=home-access]'),homeSwitch=$('#settings-home-switch'),homeOpen=$('#settings-home-open');
 let homeBusy=false;
 function syncHomeAccess(){
  if(!homeSection)return;
  if(m.privateMode){homeSection.hidden=true;homeSwitch.disabled=homeOpen.disabled=true;homeSwitch.checked=false;return;}
  const known=typeof m.homeAccessEnabled==='boolean',enabled=m.homeAccessEnabled===true;
  homeSection.querySelector('h3').textContent=profileText('Доступ ИИ к Дому','AI access to Home');
  $('#settings-home-label').textContent=profileText('Показывать подключение в окне ИИ','Show connection controls in the AI window');
  $('#settings-home-hint').textContent=known?
   profileText('Включите, чтобы открыть 13-е окно и выбрать, что показать ИИ. Выключение завершит сеанс.','Turn on to open window 13 and choose what to share with AI. Turning off ends the session.'):
   homeBusy?profileText('Проверяем подключение…','Checking connection…'):profileText('Не удалось проверить подключение.','Could not check the connection.');
  homeSwitch.checked=enabled;homeSwitch.indeterminate=!known;
  homeSwitch.disabled=homeBusy||!known;
  const manager=$('#settings-orchestration');
  if(manager&&onOrchestration){
   manager.hidden=!enabled;manager.disabled=homeBusy;
   manager.textContent=profileText('Доступ ИИ к Дому','AI access to Home');
   manager.onclick=()=>{if(enabled&&!m.privateMode){close();onOrchestration();}};
   $('#settings-home-hint').textContent=profileText('В 13-м окне выберите область и права, затем включите «Показать мой Дом ИИ» в шапке чата. Выключение завершит сеанс.','In window 13, choose the scope and permissions, then turn on “Show my Home to AI” in the chat header. Turning off ends the session.');
  }
  homeOpen.hidden=known?!enabled:typeof refreshHomeAccess!=='function';
  homeOpen.disabled=homeBusy||homeOpen.hidden;
  homeOpen.textContent=known?profileText('Открыть подключение','Open connection settings'):profileText('Проверить снова','Check again');
 }
 async function changeHomeAccess(value){
  if(!homeSection||!opened||m.privateMode||homeBusy)return;
  const refresh=value===undefined;
  if(refresh?typeof refreshHomeAccess!=='function':typeof m.homeAccessEnabled!=='boolean')return;
  homeBusy=true;syncHomeAccess();
  try{
   if(refresh){await refreshHomeAccess();return;}
   if(value)close();
   await onHomeAccess(value);
  }catch{
   const error=profileText('Не удалось обновить подключение ИИ. Повторите попытку.','Could not update the AI connection. Try again.');
   if(!m.privateMode){if(opened)message(error,true);status(error);}
  }finally{homeBusy=false;syncHomeAccess();}
 }
 if(homeSection){
  homeSwitch.onchange=()=>changeHomeAccess(homeSwitch.checked);
  homeOpen.onclick=()=>changeHomeAccess(m.homeAccessEnabled===true?true:undefined);
 }
 function profileValue(value){
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const name=typeof value.name==='string'?value.name.trim().slice(0,80):'';
  const avatar=typeof value.avatar==='string'&&value.avatar.length<=2*1024*1024&&/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value.avatar)?value.avatar:null;
  return{name,avatar,avatarPresetId:typeof value.avatarPresetId==='string'?value.avatarPresetId:null,avatarChoicePending:value.avatarChoicePending===true,mouseId:(value.verified===true||value.localSignedIn===true)&&Number.isSafeInteger(value.mouseId)&&value.mouseId>0?value.mouseId:null,verified:value.verified===true,localSignedIn:value.localSignedIn===true,flashAvailable:value.flashAvailable===true};
 }
 function renderProfile(){
  const available=typeof N.profile==='function',privateMode=!!m.privateMode,state=privateMode?null:profileState;
  $('#settings-profile').hidden=!available;
  const name=privateMode?profileText('Инкогнито','Incognito'):state?.name||profileText('Твой профиль','Your profile');
  // A name is user content. <code> keeps it outside the global label translator.
  $('#settings-profile-name').textContent=name;
  $('#settings-profile-id').textContent=!available?'':privateMode?profileText('Профиль скрыт','Profile is hidden'):!state?'':state.mouseId!==null?profileText('Твой Mouse ID: ','Your Mouse ID: ')+state.mouseId:profileText('Mouse ID ещё не назначен','Mouse ID not assigned yet');
  const cheese=$('#settings-cheese'),owner=available&&!privateMode&&state?.mouseId;
  cheese.textContent='';cheese.dataset.owner=String(owner);
  if(owner){
   let cached;try{cached=JSON.parse(localStorage.getItem('mouse.store.v1.'+owner))}catch{}
   cheese.textContent='🧀 '+(cached?.cheese??0)+(cached?profileText(' · сохранено',' · cached'):'');
   N.catalog?.({op:'status',owner:Number(owner)}).then(data=>{if(cheese.dataset.owner===String(owner))cheese.textContent='🧀 '+data.cheese}).catch(()=>{});
  }

  const photo=$('#settings-profile-photo'),initials=$('#settings-profile-initials'),avatar=state?.avatar;
  const icon=document.querySelector('#settings-button .profile-avatar');
  if(icon){
   const src=state?.mouseId&&avatar;
   if(src&&icon.getAttribute('src')!==src){icon.onerror=()=>icon.hidden=true;icon.src=src;}
   if(!src)icon.removeAttribute('src');
   icon.hidden=!src;
  }
  if(avatar){if(photo.getAttribute('src')!==avatar)photo.src=avatar;photo.hidden=false;initials.hidden=true;}else{photo.removeAttribute?.('src');photo.hidden=true;initials.hidden=false;}
  initials.textContent=privateMode?'•':state?.name?state.name.split(/\s+/).filter(Boolean).slice(0,2).map(part=>Array.from(part)[0]).join('').toUpperCase():'М';
  $('#settings-profile-open').disabled=!available||privateMode||(!state&&!accountUI)||profileBusy;
  $('#settings-profile-open').setAttribute('aria-label',accountUI?profileText('Открыть Mouse ID','Open Mouse ID'):profileText('Редактировать профиль','Edit profile'));
  $('#settings-profile-open').setAttribute('aria-controls',accountUI?'settings-account-panel':'settings-profile-editor');
  $('#settings-profile-open').setAttribute('aria-expanded',String((profileEditing||accountUI?.isOpen())&&!privateMode));
  $('#settings-profile-editor').hidden=!opened||!profileEditing||privateMode||!state;
  $('#mouse-account-edit-profile')?.setAttribute('aria-expanded',String(profileEditing&&!privateMode));
  if(!profileEditing)$('#settings-profile-name-input').value=state?.name||'';
  for(const id of ['settings-profile-name-input','settings-profile-mouse-choose','settings-profile-avatar-choose','settings-profile-avatar-remove','settings-profile-save','settings-profile-cancel'])$('#'+id).disabled=profileBusy||privateMode||!state;
  $('#settings-profile-mouse-choose').hidden=!avatarPicker;$('#settings-profile-mouse-choose').textContent=profileText('Выбрать Мауса','Choose a Mouse');
  $('#settings-profile-avatar-remove').hidden=!avatar;
  $('#settings-profile-name-label').textContent=profileText('Имя','Name');$('#settings-profile-name-input').setAttribute('placeholder',profileText('Твоё имя','Your name'));
  $('#settings-profile-avatar-choose').textContent=profileText('Выбрать фото','Choose photo');$('#settings-profile-avatar-remove').textContent=profileText('Убрать фото','Remove photo');
  $('#settings-profile-save').textContent=profileText('Сохранить','Save');$('#settings-profile-cancel').textContent=profileText('Отмена','Cancel');
  $('#settings-profile-local-note').textContent=accountUI&&state?.mouseId?profileText('Имя и фото сохраняются в твоём Mouse ID.','Your name and photo are saved in your Mouse ID.'):profileText('Имя и фото сохраняются на этом устройстве.','Your name and photo are saved on this device.');
  const flash=$('#settings-profile-flash');flash.hidden=privateMode||!state?.flashAvailable||typeof N.openFlash!=='function'&&typeof N.flashPanel!=='function';flash.disabled=profileBusy||privateMode;
  $('#settings-profile-flash-label').textContent=profileText('Флэш','Flash');flash.setAttribute('aria-label',profileText('Флэш — передать файлы','Flash — send files'));
 }
 function syncProfile(){
  if(profilePrivate!==!!m.privateMode){profilePrivate=!!m.privateMode;profileSerial++;profileBusy=false;profileEditing=false;profileState=null;if(opened&&!profilePrivate)queueMicrotask(()=>void refreshProfile());}
  avatarPicker?.sync();renderProfile();
 }
 async function openAvatar(){
  if(!opened||m.privateMode||profileBusy||!avatarPicker)return false;
  if(!profileState)await refreshProfile();if(!profileState||m.privateMode)return false;
  return avatarPicker.open({profile:profileState});
 }
 async function promptAvatar(){
  if(avatarPrompted||m.privateMode||!m.ready||!avatarPicker)return false;
  avatarPrompted=true;const ticket=profileSerial;
  try{const value=profileValue(await N.profile('state'));if(ticket!==profileSerial||m.privateMode)return false;profileState=value;renderProfile();if(!value?.avatarChoicePending||value.avatar)return false;return await avatarPicker.open({profile:value,firstRun:true});}
  catch{return false;}
 }
 async function refreshProfile(){
  if(!opened||m.privateMode||typeof N.profile!=='function'){renderProfile();return;}
  const ticket=++profileSerial;
  try{const value=await N.profile('state');if(ticket!==profileSerial||!opened||m.privateMode)return;const next=profileValue(value);if(profileState&&profileState.mouseId!==next?.mouseId)profileEditing=false;profileState=next;renderProfile();}
  catch{if(ticket===profileSerial&&opened&&!m.privateMode){profileState=null;renderProfile();}}
 }
 function focusProfile(){const button=accountUI?$('#mouse-account-edit-profile'):$('#settings-profile-open');if(button&&!button.disabled)button.focus({preventScroll:true});}
 function closeProfileEditor(focus=false){profileEditing=false;renderProfile();if(focus)focusProfile();}
 async function editProfile(action,payload={}){
  if(!opened||m.privateMode||profileBusy||!profileState||typeof N.profile!=='function')return;
  const ticket=++profileSerial;profileBusy=true;renderProfile();
  try{
   const value=await N.profile(action,payload);if(ticket!==profileSerial||!opened||m.privateMode)return;
   profileState=profileValue(value);if(action==='set'){profileEditing=false;message(profileText('Профиль сохранён.','Profile saved.'));}
  }catch{if(ticket===profileSerial&&opened&&!m.privateMode){const text=profileText('Не удалось сохранить профиль. Попробуй ещё раз.','Could not save your profile. Please try again.');message(text,true);status(text);}}
  finally{if(ticket===profileSerial){profileBusy=false;renderProfile();if(action==='set'&&!profileEditing)focusProfile();}}
 }
 function sync(){
  $('#settings-local-passwords').hidden=typeof N.passwords!=='function'||m.privateMode;for(const entry of d.querySelectorAll('[data-vault-entry]'))entry.hidden=typeof N.passwords!=='function'||m.privateMode;$('#settings-passwords').hidden=typeof N.passwords==='function';
  $('#settings-local-passwords').querySelector('p').textContent=profileText('Пароли сайтов хранятся только на этом устройстве. Их открывает тот же пароль, который вы указали при регистрации Mouse ID.','Website passwords stay on this device. Unlock them with the same password you chose when creating your Mouse ID.');
  $('#settings-import-password-help').textContent=profileText('Закладки: HTML или Chromium JSON. Пароли: CSV. Войдите в Mouse ID и откройте сохранённые пароли тем же паролем Mouse ID. Импортированные записи останутся только на этом устройстве.','Bookmarks: HTML or Chromium JSON. Passwords: CSV. Sign in to Mouse ID and unlock saved passwords with that same Mouse ID password. Imported entries stay on this device.');
  for(const button of d.querySelectorAll('[data-settings-action="passwords"]')){button.textContent=profileText('Управлять паролями','Manage passwords');button.disabled=!!m.privateMode;}

  if(m.privateMode&&selectedPage==='account')selectPage('overview');
  for(const button of d.querySelectorAll('[data-settings-theme]'))button.setAttribute('aria-pressed',String(button.dataset.settingsTheme===MouseAppearance.themeChoice(m.theme,m.appearance)));$('#settings-language').value=m.locale;const glass=MouseAppearance.glassSettings(m.appearance);$('#settings-material-note').textContent=m.materialState?.reducedTransparency&&(glass.top||glass.bottom)?profileText('В macOS включено уменьшение прозрачности. Цвета сохранены.','Reduce transparency is enabled in macOS. Your colors are preserved.'):profileText('Стекло сохраняет выбранные цвета верхней и нижней панелей.','Glass keeps your chosen top and bottom bar colors.');
  const appearance=MouseAppearance.normalize(m.appearance);$('#settings-square-grid').checked=appearance.paneMode==='square';toneControls.sync();$('#settings-appearance-private').hidden=!m.privateMode;
  const count=String(MouseLayout.leaves(m.tree).length),select=$('#settings-layout');if(![...select.options].some(option=>option.value===count)){const option=document.createElement('option');option.value=count;option.textContent=count;select.append(option);}select.value=count;$('#settings-ai-width').max=Math.max(240,document.querySelector('#workspace').clientWidth-280);$('#settings-ai-width').value=m.aiWidth;
  for(const input of d.querySelectorAll('[data-setting]')){const key=input.dataset.setting;input.checked=key==='blockAds'?m.controlSettings?.[key]===true:m.controlSettings?.[key]!==false;input.disabled=!!m.privateMode;}
  const rulesButton=d.querySelector('#mouse-site-rules');
  rulesButton.hidden=!!m.privateMode||!N.sitePermissions;
  rulesButton.textContent=profileText('Разрешения сайтов','Site permissions');
  rulesButton.onclick=()=>void run(()=>N.sitePermissions());
  d.querySelector('[data-settings-action="privacy"]').textContent=m.privateMode?'Вернуться в обычный режим':'Открыть инкогнито';
  for(const input of d.querySelectorAll('#settings-import-bookmarks,#settings-import-passwords,#settings-archive,#settings-archive-folder'))input.disabled=!!m.privateMode;
  $('#settings-version').textContent=N.version;$('#settings-sidebar-version').textContent='v'+N.version;$('#settings-private-note').hidden=!m.privateMode;$('#settings-blockads-label').textContent=m.controlSettings?.blockAds===true?'Включена':'Выключена';$('[data-settings-section=privacy]').dataset.enabled=String(m.controlSettings?.blockAds===true);if(!lastAdBlockState)$('.settings-status-row').dataset.state=m.controlSettings?.blockAds===true?'unknown':'off';const mod=N.platform==='darwin'?'⌘':'Ctrl+';
  $('#settings-shortcuts').textContent=`${mod}T — новое окно · ${mod}L — адрес · ${mod}O — документ · ${mod}W — закрыть окно · Esc — закрыть панель.`;
  document.querySelector('#settings-button')?.setAttribute('aria-expanded',String(opened));
  if(voiceSection){
   if(m.privateMode)voiceSection.hidden=true;
   $('#settings-voice-open').textContent=profileText('Голосовые команды и напоминания','Voice commands and reminders');
  }
  syncHomeAccess();surfaceSettingsUI?.sync();adBlockExceptionsUI?.sync();adBlockSubscriptionsUI?.sync();syncProfile();accountUI?.sync();globalThis.MouseLocale?.apply(m.locale);
 }
 function zoomState(s){if(!Number.isFinite(s?.factor))return;$('#settings-scale-value').textContent=Math.round(s.factor*100)+'%';$('#settings-scale').value=Math.round(s.factor*100);}
 function adBlockState(s){
  const node=$('#settings-adblock-state'),labels={off:'Блокировка рекламы выключена',loading:'Загружаем списки фильтров…',ready:'Локальные списки фильтров готовы',fallback:'Базовые правила · списки недоступны'};
  lastAdBlockState=s;node.hidden=!s;node.textContent=s?(s.enabled&&s.phase==='fallback'&&s.lists>0?'Резервные списки фильтров готовы':labels[s.enabled?s.phase:'off']||'Статус фильтров недоступен'):'';$('.settings-status-row').dataset.state=s?(s.enabled?s.phase:'off'):'unknown';globalThis.MouseLocale?.apply(m.locale);
 }
 async function refreshAdBlockState(){
  if(!N.adBlockState)return;const ticket=++adBlockSerial;
  try{const state=await N.adBlockState();if(ticket===adBlockSerial)adBlockState(state);}
  catch{if(ticket===adBlockSerial)adBlockState({enabled:true,phase:'unknown'});}
 }
 function updateState(s){
  if(!s)return;const labels={idle:'Проверка ещё не выполнялась',checking:'Проверяем…',current:'Установлена актуальная версия',available:'Доступна версия '+s.latestVersion,downloading:'Скачивание: '+Math.floor(s.percent||0)+'%',ready:'Файл скачан и проверен',opened:'Установщик открыт',installing:'Сохраняем профиль и устанавливаем…',error:s.error};$('#settings-update-state').textContent=labels[s.phase]||'';
  const footer=$('#settings-sidebar-update');footer.textContent=s.phase==='checking'?profileText('Проверяем…','Checking…'):['available','ready','opened'].includes(s.phase)?profileText('Обновить','Update'):s.phase==='downloading'?Math.floor(s.percent||0)+'%':s.phase==='installing'?profileText('Установка…','Installing…'):profileText('Проверить','Check');footer.disabled=!!m.privateMode||s.phase==='installing';footer.title=labels[s.phase]||profileText('Проверить обновление','Check for updates');
  const progress=$('#settings-update-progress');progress.hidden=s.phase!=='downloading';progress.value=s.percent||0;
  for(const b of d.querySelectorAll('[data-settings-update]')){const a=b.dataset.settingsUpdate;b.hidden=a==='download'?s.phase!=='available':a==='install'?!['ready','opened'].includes(s.phase)||!s.canInstall:a==='open'?!['ready','opened'].includes(s.phase):false;b.disabled=['checking','downloading','installing'].includes(s.phase);}
 }
 async function archiveState(){if(m.privateMode){$('#settings-archive').checked=false;$('#settings-archive-state').textContent='Архив недоступен в инкогнито.';return;}const s=await N.archive('state');$('#settings-archive').checked=s.enabled;$('#settings-archive-state').textContent=s.error||`${s.count} записей · ${s.enabled?'Сбор включён':'Сбор выключен'}`;}
 async function importState(){if(m.privateMode){$('#settings-import-state').textContent='Перенос данных доступен в обычном режиме.';$('#settings-password-list').replaceChildren();return;}const s=await N.import('state');$('#settings-import-passwords').disabled=!s.passwords.available;$('#settings-import-state').textContent=`Закладок: ${s.bookmarksCount}.`+(s.passwords.available?' Паролей: '+s.passwords.count+'.':' '+s.passwords.reason);}
 const normalized=value=>String(value).toLocaleLowerCase().replaceAll('ё','е').trim();
 function filter(){
  setupHapp();
  const query=normalized($('#settings-search').value),terms=query.split(/\s+/).filter(Boolean);let count=0;
  const accountPage=selectedPage==='account'&&!query&&!!accountUI;$('.settings-sections').hidden=accountPage;if(!accountPage&&accountUI?.isOpen())accountUI.close();else if(accountPage&&!accountUI.isOpen())void accountUI.open();
  for(const section of d.querySelectorAll('[data-settings-section]')){
   if((section.dataset.settingsSection==='happ'||section===homeSection||section===voiceSection)&&m.privateMode){section.hidden=true;continue;}
   const walk=document.createTreeWalker(section,NodeFilter.SHOW_TEXT),parts=[];let textNode;while((textNode=walk.nextNode()))parts.push(textNode.data);
   const haystack=normalized(parts.join(' ')+' '+(section.dataset.keywords||'')),words=haystack.match(/[\p{L}\p{N}]+/gu)||[];
   const visible=query?section.dataset.settingsSearchable!=='false'&&terms.every(term=>/^[\p{L}\p{N}]+$/u.test(term)?words.some(word=>term.length<=2?word===term:word.startsWith(term)):haystack.includes(term)):section.dataset.pages.split(' ').includes(selectedPage);
   section.hidden=!visible;if(visible)count++;
  }
  $('#settings-search-clear').hidden=!query;$('#settings-empty').hidden=!query||count>0;
  const page=accountPage?{title:'Mouse ID',description:profileText('Твои устройства и настройки.','Your devices and settings.')}:pages.find(p=>p.id===selectedPage)||pages[0];
  $('#settings-page-title').textContent=query?'Результаты поиска':page.title;
  $('#settings-page-description').textContent=query?'Настройки из всех разделов.':page.description;
  for(const button of d.querySelectorAll('.settings-nav-item'))button.setAttribute('aria-current',!query&&button.dataset.settingsPage===selectedPage?'page':'false');
  d.dataset.searching=String(!!query);globalThis.MouseLocale?.apply(m.locale);
 }
 function clearSearch(){ $('#settings-search').value='';filter();$('.settings-main').scrollTop=0;$('#settings-search').focus({preventScroll:true}); }
 function selectPage(id){
  if(!pages.some(p=>p.id===id))return;selectedPage=id;
  if(id==='imports'&&!m.privateMode&&typeof N.passwords!=='function'){
   const section=$('#settings-passwords');if(section.open)void run(()=>passwords());else section.open=true;
  }
  $('#settings-search').value='';filter();$('.settings-main').scrollTop=0;$('.settings-nav-item[data-settings-page='+id+']')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
 }

 async function passwords(append=false){
  if(m.privateMode)return;const ticket=++serial;if(!append)credentialOffset=0;const result=await N.import('credentials/list',{query:$('#settings-password-query').value,offset:credentialOffset});if(ticket!==serial)return;
  const list=$('#settings-password-list');if(!append)list.replaceChildren();
  if(!result.available){const p=document.createElement('p');p.className='hint';p.textContent=result.reason;list.append(p);return;}
  while(ticket===serial&&!m.privateMode&&result.items.length&&credentialOffset+result.items.length<result.total){
   const next=await N.import('credentials/list',{query:$('#settings-password-query').value,offset:credentialOffset+result.items.length});
   if(!next.items?.length||next.total!==result.total)break;
   result.items.push(...next.items);
  }
  if(ticket!==serial||m.privateMode)return;
  const groups=new Map();
  for(const item of result.items){const row=document.createElement('article');row.className='settings-credential';const labels=document.createElement('div'),site=document.createElement('strong'),user=document.createElement('span');site.textContent=item.origin;user.textContent=item.username;const badge=document.createElement("div");badge.className="pw-badge";badge.append(siteIcon(item.origin)||new URL(item.origin).hostname.replace(/^www\./,"").charAt(0).toUpperCase());labels.className="pw-title";labels.append(badge,site,user);row.append(labels);
   for(const [name,label]of [['copy','Копировать'],['remove','Удалить']]){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>run(async()=>{const out=await N.import('credentials/'+name,{id:item.id});if(name==='copy'&&out.copied)message('Пароль скопирован на '+out.clearAfterSeconds+' секунд.');if(name==='remove'&&out.removed){await passwords();await importState();}});row.append(b);}const host=new URL(item.origin).hostname;
   if(!groups.has(host))groups.set(host,[]);groups.get(host).push(row);}
  for(const [host,rows] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
   const group=document.createElement('details'),head=document.createElement('summary'),icon=document.createElement('span'),count=document.createElement('small'),arrow=document.createElement('span');
   icon.className='pw-badge';icon.append(siteIcon('https://'+host)||host[0].toUpperCase());
   head.style.cssText='display:flex;align-items:center;gap:12px;padding:12px 6px;border-bottom:1px solid var(--line);cursor:pointer';
   const n=rows.length;
   count.textContent=n>1?n+' '+(n%100>=11&&n%100<=14?'аккаунтов':n%10===1?'аккаунт':n%10>=2&&n%10<=4?'аккаунта':'аккаунтов'):'';
   arrow.style.marginLeft='auto';arrow.textContent='›';group.ontoggle=()=>arrow.textContent=group.open?'⌄':'›';
   head.append(icon,host,count,arrow);group.append(head,...rows);list.append(group);
  }
  credentialOffset+=result.items.length;$('#settings-password-more').hidden=credentialOffset>=result.total;
  if(!result.total){const p=document.createElement('p');p.className='hint';p.textContent=$('#settings-password-query').value.trim()?'Нет совпадений.':'Паролей пока нет. Активный сеанс на сайте не сохраняет пароль автоматически.';list.append(p);}
 }
 async function open(){if(opened)return close();opened=true;message('');if(selectedPage==='account'&&!m.privateMode)filter();else selectPage('overview');sync();if(!d.open)d.show();onSidebar(true);document.querySelector('#settings-button')?.setAttribute('aria-expanded','true');$('#settings-search').focus({preventScroll:true});await Promise.allSettled([m.homeAccessEnabled===undefined?changeHomeAccess(undefined):undefined,N.zoom('state').then(zoomState),N.update('state').then(updateState),archiveState(),importState(),refreshAdBlockState(),adBlockExceptionsUI?.refresh(),adBlockSubscriptionsUI?.refresh(),refreshProfile()]);}
 async function openAccount(mode){
  if(m.privateMode||!accountUI||!['login','register'].includes(mode))return false;
  if(!opened)await open();if(!opened||m.privateMode)return false;
  selectedPage='account';$('#settings-search').value='';filter();$('.settings-main').scrollTop=0;
  await accountUI.open({mode});return opened&&!m.privateMode;
 }
 function close(){opened=false;surfaceSettingsUI.cancel();serial++;profileSerial++;profileBusy=false;if(m.privateMode)profileEditing=false;avatarPicker?.close();accountUI?.close();renderProfile();clearTimeout(queryTimer);if(d.open)d.close();onSidebar(false);document.querySelector('#settings-button')?.setAttribute('aria-expanded','false');document.querySelector('#settings-button')?.focus({preventScroll:true});}
 d.querySelector('[data-close-dialog]').onclick=close;// A close event can arrive after a new open in the same frame.
 d.addEventListener('close',()=>{if(opened&&!d.open)close();});
 d.addEventListener('click',e=>{const info=e.target.closest('a[data-settings-adblock-info]');if(info){e.preventDefault();const url=info.getAttribute('href');if(adBlockInfoUrls.has(url)&&typeof openPage==='function')void run(async()=>{close();return openPage(url);});}});
  d.addEventListener('click',e=>{const page=e.target.closest('[data-settings-page]');if(page){selectPage(page.dataset.settingsPage);if(page.dataset.settingsTarget)$('[data-settings-section='+page.dataset.settingsTarget+']')?.scrollIntoView({block:'start',behavior:'instant'});return;}const a=e.target.closest('[data-settings-action]');if(a)void run(async()=>{if(['privacy','desktops','new-desktop','history','bookmarks','downloads','captures','start-settings','website'].includes(a.dataset.settingsAction))close();return action(a.dataset.settingsAction);});});
 for(const button of d.querySelectorAll('[data-settings-theme]'))button.onclick=()=>{setTheme(button.dataset.settingsTheme);sync();};$('#settings-language').onchange=e=>{setLocale(e.target.value);sync();};
 $('#settings-square-grid').onchange=e=>setAppearance({paneMode:e.target.checked?'square':'rounded'});
 $('#settings-layout').onchange=e=>run(()=>changeLayout(Number(e.target.value)));$('#settings-ai-width').oninput=e=>{m.aiWidth=Number(e.target.value);applySide();save();};
 for(const input of d.querySelectorAll('[data-setting]'))input.onchange=()=>run(async()=>{try{m.controlSettings=await N.settings('set',{[input.dataset.setting]:input.checked});}finally{sync();}});
 $('#settings-scale').oninput=e=>zoom('set',Number(e.target.value)/100);$('#settings-scale-reset').onclick=()=>zoom('reset');
 $('#settings-search').oninput=()=>{filter();$('.settings-main').scrollTop=0;};$('#settings-search-clear').onclick=clearSearch;$('#settings-search-reset').onclick=clearSearch;$('#settings-search').onkeydown=e=>{if(e.key==='Escape'&&$('#settings-search').value){e.preventDefault();e.stopPropagation();clearSearch();}};$('#settings-password-query').oninput=()=>{clearTimeout(queryTimer);queryTimer=setTimeout(()=>void run(()=>passwords()),180);};$('#settings-passwords').ontoggle=()=>{if($('#settings-passwords').open)void run(()=>passwords());};$('#settings-password-more').onclick=()=>run(()=>passwords(true));
 for(const kind of ['bookmarks','passwords'])$('#settings-import-'+kind).onclick=()=>run(async()=>{const result=await N.import(kind);if(!result.canceled){message(`Импортировано: ${result.imported}. Уже есть: ${result.duplicates}. Пропущено: ${result.skipped}${result.conflicts?' · Различающихся записей без замены: '+result.conflicts:''}.`);await importState();if($('#settings-passwords').open)await passwords();}});
 $('#settings-archive').onchange=e=>run(async()=>{await N.archive('toggle',{enabled:e.target.checked});await archiveState();});$('#settings-archive-folder').onclick=()=>run(async()=>{await N.archive('folder');await archiveState();});
 for(const b of d.querySelectorAll('[data-settings-update]'))b.onclick=()=>run(async()=>updateState(await N.update(b.dataset.settingsUpdate)));
 $('#settings-profile-open').onclick=()=>{if(m.privateMode||profileBusy||!profileState&&!accountUI)return;if(accountUI){selectedPage='account';$('#settings-search').value='';filter();$('.settings-main').scrollTop=0;renderProfile();return;}profileEditing=!profileEditing;renderProfile();if(profileEditing)$('#settings-profile-name-input').focus({preventScroll:true});};
 $('#settings-profile-save').onclick=()=>editProfile('set',{name:$('#settings-profile-name-input').value});$('#settings-profile-cancel').onclick=()=>closeProfileEditor(true);
 $('#settings-profile-mouse-choose').onclick=()=>openAvatar();$('#settings-profile-avatar-choose').onclick=()=>editProfile('choose-avatar');$('#settings-profile-avatar-remove').onclick=()=>editProfile('remove-avatar');
 $('#settings-profile-photo').onerror=()=>{$('#settings-profile-photo').hidden=true;$('#settings-profile-initials').hidden=false;};
 $('#settings-profile-editor').onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(!profileBusy)closeProfileEditor(true);}else if(e.key==='Enter'&&e.target===$('#settings-profile-name-input')){e.preventDefault();void editProfile('set',{name:e.target.value});}};
 $('#settings-profile-flash').onclick=()=>run(async()=>{if(m.privateMode||!profileState?.flashAvailable)return;if(typeof N.flashPanel==='function'){close();return action('flash');}if(typeof N.openFlash==='function'){await N.openFlash();close();}});
 N.onZoom(zoomState);N.onUpdate(updateState);N.onSettings?.(sync);N.onAdBlockState?.(s=>{adBlockSerial++;adBlockState(s);});N.onLibrary(()=>{if(opened)void run(archiveState);});
 return{open,close,openAccount,promptAvatar,selectPage,sync,syncHomeAccess,isOpen:()=>opened,filter,account:accountUI,avatarPicker};
};
