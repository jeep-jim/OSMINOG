/* ES5 startup: newer capabilities are tested before use. Nothing is uploaded. */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root && root.document) api.start(root);
}(typeof window === 'undefined' ? null : window, function () {
  'use strict';

  var BASE = '/tv/vidaa/';
  var PREFIX = 'mouse.tv.vidaa.check.v1.';
  var SENTINEL = 'mouse-tv-vidaa-worker/v1\n';

  /* The cleanup path must never unregister a root or another app's worker. */
  function isOwnRegistration(registration, scope, script) {
    if (!registration || registration.scope !== scope) return false;
    var names = ['active', 'waiting', 'installing'];
    var found = false;
    for (var i = 0; i < names.length; i += 1) {
      var worker = registration[names[i]];
      if (worker) {
        if (worker.scriptURL !== script) return false;
        found = true;
      }
    }
    return found;
  }

  /* Geometric movement keeps D-pad focus predictable without trapping Tab. */
  function directionalIndex(origin, candidates, direction) {
    var ox = (origin.left + origin.right) / 2;
    var oy = (origin.top + origin.bottom) / 2;
    var chosen = -1;
    var best = Infinity;
    for (var i = 0; i < candidates.length; i += 1) {
      var item = candidates[i];
      var dx = (item.left + item.right) / 2 - ox;
      var dy = (item.top + item.bottom) / 2 - oy;
      var primary = direction === 'left' ? -dx : direction === 'right' ? dx : direction === 'up' ? -dy : dy;
      if (primary <= 1) continue;
      var cross = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx);
      var score = primary + cross * 2.5;
      if (score < best) { best = score; chosen = i; }
    }
    return chosen;
  }

  var words = {
    ru: {
      eyebrow: 'Возможности твоего телевизора', title: 'Проверим VIDAA вместе.',
      intro: 'Это проверка совместимости. Mouse TV для VIDAA с блокировкой рекламы пока не выпущен.',
      results: 'Что удалось проверить', secureLabel: 'Защищённая страница', remoteLabel: 'Стрелки и OK',
      pointerLabel: 'Указатель', storageLabel: 'Данные после открытия', workerLabel: 'Тестовый запрос',
      videoLabel: 'Воспроизведение видео', fullscreenLabel: 'Полный экран', installLabel: 'Установка / плитка',
      scopeNote: 'Тестовый запрос относится только к этой странице. Его успех не означает, что PWA сможет блокировать рекламу на других сайтах.',
      actions: 'Начни с пульта', remoteHelp: 'Нажми стрелки и OK. Рамка показывает выбранную кнопку. Затем проверь видео и полный экран.',
      start: 'Начать проверку', checking: 'Проверяем…', startHelp: 'Кнопка проверит, может ли этот браузер обработать собственный запрос страницы через service worker.',
      playVideo: 'Проверить видео', pauseVideo: 'Пауза', resumeVideo: 'Продолжить видео', openFullscreen: 'Полный экран', closeFullscreen: 'Выйти из полного экрана',
      videoNote: 'Короткий тестовый ролик Mouse. Проверяем движение времени, а не только наличие видеоплеера.',
      install: 'Установить тест', pointerHelp: 'Если пульт уже умеет двигать указателем, поводить им тоже можно. Эта страница не добавляет пульту датчик движения.',
      tileTitle: 'А как открыть с главного экрана?',
      tileHelp: 'Открой меню браузера телевизора. Если там есть «Добавить на главный экран», «Установить» или добавление закладки — воспользуйся доступным пунктом. Названия и наличие пунктов зависят от браузера. Если такого пункта нет, этот тест не может его создать.',
      reopenHelp: 'Затем выйди на главный экран ТВ и открой сохранённую плитку или закладку. Счётчик выше покажет, сохранились ли данные между открытиями страницы. Сам счётчик не доказывает установку приложения или сохранение после перезагрузки телевизора.',
      showReport: 'Показать отчёт', hideReport: 'Скрыть отчёт', clear: 'Очистить этот тест', clearing: 'Очищаем…', downloads: 'К загрузкам Mouse',
      privacy: 'Отчёт остаётся на экране и автоматически никуда не отправляется. Можешь сфотографировать его и передать нам.',
      reportHelp: 'Это наблюдения в текущем браузере. Проверка на компьютере не подтверждает работу на физическом телевизоре.',
      lightTheme: 'Светлая тема', darkTheme: 'Тёмная тема', notChecked: 'Ещё не проверено',
      secureYes: 'Браузер сообщает защищённый контекст', secureNo: 'Браузер не считает этот контекст защищённым', secureUnknown: 'HTTPS открыт; признак защищённого контекста не сообщён',
      remoteWaiting: 'Нажми стрелки и OK на пульте', remoteSeen: 'Получены кнопки: {keys}',
      pointerWaiting: 'Движение и нажатие пока не получены', pointerMove: 'Получено движение указателя', pointerClick: 'Получено нажатие указателя', pointerBoth: 'Получены движение и нажатие',
      storageFirst: 'Запись и чтение работают. Открытий: 1; открой страницу повторно',
      storageAgain: 'Данные прочитаны повторно. Открытий страницы: {count}', storageFailed: 'Запись или чтение недоступны в этом браузере', storageCleared: 'Данные этого теста удалены',
      workerWaiting: 'Нажми «Начать проверку»', workerRunning: 'Ждём обработку собственного запроса…',
      workerPassed: 'Собственный запрос обработан service worker', workerUnavailable: 'Service worker API недоступен в текущем браузере / контексте',
      workerTimeout: 'За 12 секунд обработка не подтверждена', workerFailed: 'Обработка запроса не подтверждена; подробности в отчёте', workerWrongPath: 'Открой эту проверку по адресу /tv/vidaa/', workerCleared: 'Регистрация теста удалена. Закрой страницу и открой снова',
      videoRunning: 'Ждём движение времени в ролике…', videoPassed: 'Время воспроизведения движется', videoFailed: 'Воспроизведение не подтверждено; попробуй ещё раз', videoPaused: 'Ролик на паузе; движение времени ещё не подтверждено',
      fullscreenWaiting: 'Нажми «Полный экран»', fullscreenRunning: 'Ждём вход в полный экран…', fullscreenPassed: 'Вход в полный экран подтверждён', fullscreenUnavailable: 'Команда полного экрана недоступна в этом браузере', fullscreenFailed: 'Вход в полный экран не подтверждён',
      installWaiting: 'Приглашение к установке не получено; смотри меню браузера', installAvailable: 'Браузер предложил установку этого теста', installAccepted: 'Установка запрошена; открытие плитки проверь вручную', installDismissed: 'Приглашение закрыто пользователем', installObserved: 'Получено событие установки; проверь открытие плитки', installFailed: 'Приглашение не удалось открыть; проверь меню браузера', standalone: 'Сейчас открыт отдельный режим; плитку проверь вручную',
      cleanupDone: 'Данные теста очищены. Закрой эту страницу. Если добавлял плитку, удали её через меню телевизора.',
      cleanupPartial: 'Часть очистки не подтверждена. Подробности в отчёте; данные других приложений не изменялись.',
      policyNotice: 'Часть проверок заблокирована политикой безопасности сайта. Возможности телевизора по ним ещё не оценены.',
      workerPolicyBlocked: 'Запрос заблокирован политикой сайта; поддержка на ТВ не оценена',
      videoPolicyBlocked: 'Видео заблокировано политикой сайта; поддержка на ТВ не оценена',
      installPolicyBlocked: 'Манифест заблокирован политикой сайта; установка на ТВ не оценена'
    },
    en: {
      eyebrow: 'Your TV’s browser capabilities', title: 'Let’s check VIDAA together.',
      intro: 'This is a compatibility check. Mouse TV for VIDAA with ad blocking has not been released.',
      results: 'What we could verify', secureLabel: 'Secure page', remoteLabel: 'Arrow keys and OK',
      pointerLabel: 'Pointer', storageLabel: 'Data across page openings', workerLabel: 'Test request',
      videoLabel: 'Video playback', fullscreenLabel: 'Full screen', installLabel: 'Installation / home tile',
      scopeNote: 'The test request belongs only to this page. Success does not mean a PWA can block ads on other websites.',
      actions: 'Start with your remote', remoteHelp: 'Press the arrows and OK. The outline shows the selected button. Then test video and full screen.',
      start: 'Start check', checking: 'Checking…', startHelp: 'This button checks whether the browser can handle this page’s own request through a service worker.',
      playVideo: 'Test video', pauseVideo: 'Pause', resumeVideo: 'Resume video', openFullscreen: 'Full screen', closeFullscreen: 'Exit full screen',
      videoNote: 'A short Mouse test clip. We check that playback time advances, not just that a player exists.',
      install: 'Install this test', pointerHelp: 'If your remote already moves a pointer, try moving it too. This page cannot add a motion sensor to your remote.',
      tileTitle: 'Can I open it from the home screen?',
      tileHelp: 'Open your TV browser’s menu. If it offers Add to home screen, Install or a bookmark, use the available option. Names and availability depend on the browser. This test cannot create a menu option that is absent.',
      reopenHelp: 'Then go to the TV home screen and reopen the saved tile or bookmark. The counter above shows whether data survived between page openings. The counter alone does not prove app installation or persistence after restarting the TV.',
      showReport: 'Show report', hideReport: 'Hide report', clear: 'Clear this test', clearing: 'Clearing…', downloads: 'Mouse downloads',
      privacy: 'The report stays on this screen and is not sent automatically. You can take a photo and share it with us.',
      reportHelp: 'These are observations in the current browser. A check on a computer does not verify a physical television.',
      lightTheme: 'Light theme', darkTheme: 'Dark theme', notChecked: 'Not checked yet',
      secureYes: 'Browser reports a secure context', secureNo: 'Browser does not consider this context secure', secureUnknown: 'HTTPS is open; secure-context flag is not reported',
      remoteWaiting: 'Press the arrows and OK on your remote', remoteSeen: 'Received keys: {keys}',
      pointerWaiting: 'Movement and press not observed yet', pointerMove: 'Pointer movement received', pointerClick: 'Pointer press received', pointerBoth: 'Movement and press received',
      storageFirst: 'Write and read work. Page openings: 1; reopen this page',
      storageAgain: 'Stored data read again. Page openings: {count}', storageFailed: 'Storage write or read is unavailable in this browser', storageCleared: 'This test’s stored data was removed',
      workerWaiting: 'Press Start check', workerRunning: 'Waiting for our own request to be handled…',
      workerPassed: 'Our own request was handled by the service worker', workerUnavailable: 'Service worker API is unavailable in this browser / context',
      workerTimeout: 'Handling was not confirmed within 12 seconds', workerFailed: 'Request handling was not confirmed; see the report', workerWrongPath: 'Open this check at /tv/vidaa/', workerCleared: 'Test registration removed. Close this page and reopen it',
      videoRunning: 'Waiting for playback time to advance…', videoPassed: 'Playback time is advancing', videoFailed: 'Playback not confirmed; try again', videoPaused: 'Video paused; playback time progression not confirmed yet',
      fullscreenWaiting: 'Press Full screen', fullscreenRunning: 'Waiting to enter full screen…', fullscreenPassed: 'Entering full screen was confirmed', fullscreenUnavailable: 'Full-screen command is unavailable in this browser', fullscreenFailed: 'Entering full screen was not confirmed',
      installWaiting: 'No installation prompt received; check the browser menu', installAvailable: 'Browser offered to install this test', installAccepted: 'Installation requested; check the home tile manually', installDismissed: 'Installation prompt dismissed', installObserved: 'Installation event received; check the home tile', installFailed: 'Could not open installation prompt; check the browser menu', standalone: 'Currently in a separate display mode; check the home tile manually',
      cleanupDone: 'Test data cleared. Close this page. If you added a home tile, remove it through your TV’s menu.',
      cleanupPartial: 'Some cleanup could not be confirmed. See the report; other apps’ data was left untouched.',
      policyNotice: 'Some checks are blocked by the site’s security policy. The TV’s support for them has not been assessed.',
      workerPolicyBlocked: 'Request blocked by site policy; TV support not assessed',
      videoPolicyBlocked: 'Video blocked by site policy; TV support not assessed',
      installPolicyBlocked: 'Manifest blocked by site policy; TV installation support not assessed'
    }
  };

  function start(win) {
    var doc = win.document;
    var origin = win.location.protocol + '//' + win.location.host;
    var policyBlocks = [];
    var applyPolicyBlock = null;
    var assets = [
      { path: BASE + 'probe.txt', directive: 'connect-src', row: 'worker' },
      { path: BASE + 'sample.mp4', directive: 'media-src', row: 'video' },
      { path: BASE + 'manifest.json', directive: 'manifest-src', row: 'install' }
    ];
    /* This listener is installed in <head>, before the manifest can fail. */
    doc.addEventListener('securitypolicyviolation', function (event) {
      if (event.disposition === 'report') return;
      var directive = String(event.effectiveDirective || event.violatedDirective || '').split(/[\s;]/)[0];
      var blockedURL = String(event.blockedURI || '').split(/[?#]/)[0];
      for (var i = 0; i < assets.length; i += 1) {
        var asset = assets[i];
        if (blockedURL !== origin + asset.path || (directive !== asset.directive && directive !== 'default-src')) continue;
        var disposition = event.disposition || 'unknown';
        for (var j = 0; j < policyBlocks.length; j += 1) {
          if (policyBlocks[j].blockedPath === asset.path && policyBlocks[j].disposition === disposition) return;
        }
        var block = { blockedPath: asset.path, directive: directive, capability: asset.row, disposition: disposition };
        policyBlocks.push(block);
        if (applyPolicyBlock) applyPolicyBlock(block);
        return;
      }
    });
    function ready() { applyPolicyBlock = startUI(win, policyBlocks); }
    if (doc.readyState === 'loading' || !doc.getElementById('start-button')) doc.addEventListener('DOMContentLoaded', ready);
    else ready();
  }

  function startUI(win, policyBlocks) {
    var doc = win.document;
    if (!doc.getElementById('start-button')) return;
    var nav = win.navigator;
    var origin = win.location.protocol + '//' + win.location.host;
    var ownScope = origin + BASE;
    var ownScript = ownScope + 'sw.js';
    var explicitLanguage = /(?:\?|&)lang=(ru|en)(?:&|$)/i.exec(win.location.search);
    var language = explicitLanguage ? explicitLanguage[1].toLowerCase() : /^ru/i.test(nav.language || nav.userLanguage || '') ? 'ru' : 'en';
    var theme = 'dark';
    var states = {};
    var blockedRows = {};
    var deferredInstall = null;
    var reportOpen = false;
    var cleanupKey = '';
    var swToken = 0;
    var clearEpoch = 0;
    var swTimer = null;
    var pollTimer = null;
    var xhr = null;
    var videoTimer = null;
    var fullscreenTimer = null;
    var lastPlayingTime = null;
    var videoStarted = false;
    var video = doc.getElementById('test-video');
    var report = {
      schema: 'mouse-tv-vidaa-check/v1',
      purpose: 'Local compatibility observations; not a released VIDAA browser',
      physicalTVModelVerified: false,
      arbitrarySiteAdBlockingTested: false,
      homeTileLaunchVerified: false,
      automaticReportUpload: false,
      policyBlocks: policyBlocks,
      environment: {
        userAgent: nav.userAgent || '',
        browserLanguage: nav.language || nav.userLanguage || '',
        secureContext: typeof win.isSecureContext === 'boolean' ? win.isSecureContext : null,
        protocol: win.location.protocol,
        viewport: [doc.documentElement.clientWidth, doc.documentElement.clientHeight],
        standalone: !!(win.matchMedia && win.matchMedia('(display-mode: standalone)').matches),
        startURLMarkerPresent: /(?:\?|&)launch=icon(?:&|$)/.test(win.location.search)
      },
      keyboard: { observed: [], source: 'Keyboard events; remote hardware is not identified' },
      pointer: { movementObserved: false, pressObserved: false, motionSensorVerified: false },
      storage: { roundtrip: false, previousOpenings: null, openings: null },
      serviceWorker: { apiExposed: !!nav.serviceWorker, attempted: false, scope: ownScope, ownRequestIntercepted: false, cachesCreated: false },
      video: { attempted: false, timeProgressionObserved: false, greatestTime: 0, errorCode: null },
      fullscreen: { attempted: false, entered: false },
      install: { beforeInstallPromptObserved: false, promptOutcome: null, appInstalledEventObserved: false },
      cleanup: null
    };

    function el(id) { return doc.getElementById(id); }
    function text(key, values) {
      var value = words[language][key] || key;
      var args = values || {};
      return value.replace(/\{(\w+)\}/g, function (match, name) { return Object.prototype.hasOwnProperty.call(args, name) ? String(args[name]) : match; });
    }
    function show(node, visible) {
      if (visible) node.removeAttribute('hidden');
      else node.setAttribute('hidden', '');
    }
    function drawReport() {
      if (reportOpen) el('report-output').textContent = JSON.stringify(report, null, 2);
    }
    function status(id, key, tone, values) {
      if (blockedRows[id]) { key = id + 'PolicyBlocked'; tone = 'attention'; values = {}; }
      states[id] = { key: key, tone: tone || 'waiting', values: values || {} };
      el('status-' + id).textContent = text(key, values);
      el('row-' + id).setAttribute('data-state', tone || 'waiting');
      drawReport();
    }
    function isFullscreen() {
      return (doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement) === video || !!video.webkitDisplayingFullscreen;
    }
    function drawButtons() {
      el('theme-button').textContent = text(theme === 'dark' ? 'lightTheme' : 'darkTheme');
      el('start-button').textContent = text(el('start-button').disabled ? 'checking' : 'start');
      el('clear-button').textContent = text(el('clear-button').disabled ? 'clearing' : 'clear');
      el('video-button').textContent = text(!video.paused ? 'pauseVideo' : videoStarted && !video.ended ? 'resumeVideo' : 'playVideo');
      el('fullscreen-button').textContent = text(isFullscreen() ? 'closeFullscreen' : 'openFullscreen');
      el('report-button').textContent = text(reportOpen ? 'hideReport' : 'showReport');
      el('language-button').textContent = language === 'ru' ? 'EN' : 'RU';
      el('language-button').setAttribute('aria-label', language === 'ru' ? 'Switch to English' : 'Переключить на русский');
    }
    function translate() {
      doc.documentElement.lang = language;
      var nodes = doc.querySelectorAll('[data-i18n]');
      for (var i = 0; i < nodes.length; i += 1) nodes[i].textContent = text(nodes[i].getAttribute('data-i18n'));
      for (var id in states) if (Object.prototype.hasOwnProperty.call(states, id)) status(id, states[id].key, states[id].tone, states[id].values);
      video.setAttribute('aria-label', language === 'ru' ? 'Тестовое видео Mouse' : 'Mouse test video');
      if (cleanupKey) el('cleanup-message').textContent = text(cleanupKey);
      drawButtons();
    }
    function safeError(error) { return error && error.name ? String(error.name).slice(0, 80) : 'UnknownError'; }

    try { if (win.localStorage.getItem(PREFIX + 'theme') === 'light') theme = 'light'; } catch (ignoredTheme) {}
    doc.documentElement.setAttribute('data-theme', theme);
    status('secure', report.environment.secureContext === true ? 'secureYes' : report.environment.secureContext === false ? 'secureNo' : win.location.protocol === 'https:' ? 'secureUnknown' : 'secureNo', report.environment.secureContext === true ? 'pass' : 'attention');
    status('remote', 'remoteWaiting');
    status('pointer', 'pointerWaiting');
    status('worker', 'workerWaiting');
    status('video', 'notChecked');
    status('fullscreen', 'fullscreenWaiting');
    status('install', report.environment.standalone ? 'standalone' : 'installWaiting');

    try {
      var trial = PREFIX + 'roundtrip';
      var trialValue = String(new Date().getTime());
      win.localStorage.setItem(trial, trialValue);
      if (win.localStorage.getItem(trial) !== trialValue) throw new Error('StorageRoundtripFailed');
      win.localStorage.removeItem(trial);
      var previous = Number(win.localStorage.getItem(PREFIX + 'openings') || 0);
      if (!isFinite(previous) || previous < 0 || previous > 1000000 || previous % 1 !== 0) previous = 0;
      var openings = previous + 1;
      win.localStorage.setItem(PREFIX + 'openings', String(openings));
      if (win.localStorage.getItem(PREFIX + 'openings') !== String(openings)) throw new Error('StorageCountFailed');
      report.storage = { roundtrip: true, previousOpenings: previous, openings: openings };
      status('storage', previous > 0 ? 'storageAgain' : 'storageFirst', 'pass', { count: openings });
    } catch (storageError) {
      report.storage.error = safeError(storageError);
      status('storage', 'storageFailed', 'attention');
    }

    el('language-button').addEventListener('click', function () {
      language = language === 'ru' ? 'en' : 'ru';
      try { if (win.history.replaceState) win.history.replaceState(null, '', BASE + '?lang=' + language); } catch (ignoredHistory) {}
      translate();
    });
    el('theme-button').addEventListener('click', function () {
      theme = theme === 'dark' ? 'light' : 'dark';
      doc.documentElement.setAttribute('data-theme', theme);
      try { win.localStorage.setItem(PREFIX + 'theme', theme); } catch (ignoredSaveTheme) {}
      drawButtons();
    });

    function rememberKey(name) {
      var observed = report.keyboard.observed;
      if (observed.indexOf(name) === -1) observed.push(name);
      status('remote', 'remoteSeen', 'pass', { keys: observed.join(' ') });
    }
    function focusables() {
      var found = doc.querySelectorAll('button:not([disabled]), a[href], [tabindex="0"]');
      var visible = [];
      for (var i = 0; i < found.length; i += 1) {
        var rect = found[i].getBoundingClientRect();
        if (rect.right > rect.left && rect.bottom > rect.top) visible.push(found[i]);
      }
      return visible;
    }
    function moveFocus(direction) {
      var targets = focusables();
      var active = doc.activeElement;
      if (targets.indexOf(active) === -1) { el('start-button').focus(); return; }
      var rectangles = [];
      for (var i = 0; i < targets.length; i += 1) rectangles.push(targets[i].getBoundingClientRect());
      var next = directionalIndex(active.getBoundingClientRect(), rectangles, direction);
      if (next !== -1) targets[next].focus();
    }
    doc.addEventListener('keydown', function (event) {
      var code = event.which || event.keyCode;
      var directions = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
      var symbols = { 37: '←', 38: '↑', 39: '→', 40: '↓' };
      if (directions[code]) rememberKey(symbols[code]);
      if (code === 13 || code === 23) rememberKey('OK');
      if (isFullscreen() || event.target === video) return;
      if (event.target === el('report-output')) {
        if (code === 38 || code === 40) return;
        if (code === 37) { event.preventDefault(); el('report-button').focus(); return; }
      }
      if (directions[code]) { event.preventDefault(); moveFocus(directions[code]); }
      else if (code === 13 || code === 23) {
        var active = doc.activeElement;
        if (active && /^(BUTTON|A)$/.test(active.tagName)) {
          event.preventDefault();
          if (!event.repeat && !active.disabled) active.click();
        }
      } else if (code === 27 || code === 461 || code === 8) {
        if (reportOpen) { event.preventDefault(); toggleReport(false); el('report-button').focus(); }
        else if (!el('video-panel').hasAttribute('hidden')) {
          event.preventDefault(); video.pause(); show(el('video-panel'), false); el('video-button').focus();
        }
      }
    });
    function pointerObserved(kind, event) {
      if (event.isTrusted === false) return;
      if (kind === 'move') report.pointer.movementObserved = true;
      else report.pointer.pressObserved = true;
      status('pointer', report.pointer.movementObserved && report.pointer.pressObserved ? 'pointerBoth' : report.pointer.movementObserved ? 'pointerMove' : 'pointerClick', 'pass');
    }
    doc.addEventListener('mousemove', function (event) {
      if (!report.pointer.movementObserved) pointerObserved('move', event);
    });
    doc.addEventListener('mousedown', function (event) {
      if (!report.pointer.pressObserved) pointerObserved('press', event);
    });

    function stopWorkerWait() {
      win.clearTimeout(swTimer); win.clearTimeout(pollTimer);
      if (xhr) { xhr.onload = null; xhr.onerror = null; xhr.ontimeout = null; xhr.abort(); xhr = null; }
    }
    function workerFinished(token, key, tone, error) {
      if (token !== swToken) return;
      swToken += 1;
      stopWorkerWait();
      if (error) report.serviceWorker.error = error;
      el('start-button').disabled = false;
      status('worker', key, tone);
      drawButtons();
    }
    function unregisterIfOwned(registration) {
      if (isOwnRegistration(registration, ownScope, ownScript)) return registration.unregister();
      return null;
    }
    el('start-button').addEventListener('click', function () {
      if (el('start-button').disabled) return;
      report.serviceWorker.attempted = true;
      report.serviceWorker.ownRequestIntercepted = false;
      delete report.serviceWorker.error;
      if (win.location.pathname.indexOf(BASE) !== 0) { status('worker', 'workerWrongPath', 'attention'); return; }
      if (!nav.serviceWorker || typeof nav.serviceWorker.register !== 'function') { status('worker', 'workerUnavailable', 'attention'); return; }
      var token = ++swToken;
      var epoch = clearEpoch;
      el('start-button').disabled = true;
      status('worker', 'workerRunning', 'working');
      drawButtons();
      swTimer = win.setTimeout(function () { workerFinished(token, 'workerTimeout', 'attention', 'TimedOut'); }, 12000);
      function requestWhenControlled() {
        if (token !== swToken) return;
        var controller = nav.serviceWorker.controller;
        report.serviceWorker.controllerScript = controller ? controller.scriptURL : null;
        if (!controller || controller.scriptURL !== ownScript) {
          pollTimer = win.setTimeout(requestWhenControlled, 120);
          return;
        }
        xhr = new win.XMLHttpRequest();
        xhr.open('GET', BASE + 'probe.txt?check=' + new Date().getTime(), true);
        xhr.timeout = 6000;
        xhr.onload = function () {
          var current = nav.serviceWorker.controller;
          var passed = xhr.status === 200 && xhr.responseText === SENTINEL && current && current.scriptURL === ownScript;
          report.serviceWorker.ownRequestIntercepted = !!passed;
          workerFinished(token, passed ? 'workerPassed' : 'workerFailed', passed ? 'pass' : 'attention', passed ? null : 'SentinelNotIntercepted');
        };
        xhr.onerror = function () { workerFinished(token, 'workerFailed', 'attention', 'RequestFailed'); };
        xhr.ontimeout = function () { workerFinished(token, 'workerFailed', 'attention', 'RequestTimedOut'); };
        xhr.send();
      }
      try {
        nav.serviceWorker.register(BASE + 'sw.js', { scope: BASE }).then(function (registration) {
          if (epoch !== clearEpoch) {
            var lateCleanup = unregisterIfOwned(registration);
            if (lateCleanup && lateCleanup.then) lateCleanup.then(function () {}, function () {});
            return;
          }
          if (token !== swToken) return;
          if (!isOwnRegistration(registration, ownScope, ownScript)) {
            workerFinished(token, 'workerFailed', 'attention', 'UnexpectedRegistration'); return;
          }
          report.serviceWorker.registeredScope = registration.scope;
          requestWhenControlled();
        }, function (error) { workerFinished(token, 'workerFailed', 'attention', safeError(error)); });
      } catch (error) { workerFinished(token, 'workerFailed', 'attention', safeError(error)); }
    });

    function beginVideo() {
      show(el('video-panel'), true);
      videoStarted = true;
      report.video.attempted = true;
      report.video.errorCode = null;
      lastPlayingTime = null;
      if (!report.video.timeProgressionObserved) status('video', 'videoRunning', 'working');
      win.clearTimeout(videoTimer);
      videoTimer = win.setTimeout(function () {
        if (!report.video.timeProgressionObserved) status('video', 'videoFailed', 'attention');
      }, 10000);
      try {
        if (video.ended) video.currentTime = 0;
        var playing = video.play();
        if (playing && playing.then) playing.then(function () { drawButtons(); }, function (error) {
          win.clearTimeout(videoTimer); report.video.error = safeError(error); status('video', 'videoFailed', 'attention'); drawButtons();
        });
      } catch (error) { report.video.error = safeError(error); status('video', 'videoFailed', 'attention'); }
      drawButtons();
    }
    el('video-button').addEventListener('click', function () {
      if (!video.paused) video.pause();
      else beginVideo();
    });
    video.addEventListener('timeupdate', function () {
      var current = video.currentTime;
      if (isFinite(current)) report.video.greatestTime = Math.max(report.video.greatestTime, Math.round(current * 100) / 100);
      if (!video.paused && !video.seeking) {
        if (lastPlayingTime !== null && current - lastPlayingTime >= 0.1) {
          report.video.timeProgressionObserved = true; win.clearTimeout(videoTimer); status('video', 'videoPassed', 'pass');
        }
        if (lastPlayingTime === null || current < lastPlayingTime) lastPlayingTime = current;
      }
      drawReport();
    });
    video.addEventListener('seeking', function () { lastPlayingTime = null; });
    video.addEventListener('pause', function () {
      win.clearTimeout(videoTimer);
      if (!report.video.timeProgressionObserved) status('video', 'videoPaused');
      drawButtons();
    });
    video.addEventListener('play', drawButtons);
    video.addEventListener('ended', drawButtons);
    video.addEventListener('error', function () {
      win.clearTimeout(videoTimer); report.video.errorCode = video.error ? video.error.code : null;
      status('video', 'videoFailed', 'attention'); drawButtons();
    });

    function fullscreenChanged() {
      if (isFullscreen()) {
        report.fullscreen.entered = true; win.clearTimeout(fullscreenTimer); status('fullscreen', 'fullscreenPassed', 'pass');
      }
      drawButtons(); drawReport();
    }
    var fullEvents = ['fullscreenchange', 'webkitfullscreenchange', 'mozfullscreenchange', 'MSFullscreenChange'];
    for (var fe = 0; fe < fullEvents.length; fe += 1) doc.addEventListener(fullEvents[fe], fullscreenChanged);
    video.addEventListener('webkitbeginfullscreen', function () {
      report.fullscreen.entered = true; win.clearTimeout(fullscreenTimer); status('fullscreen', 'fullscreenPassed', 'pass'); drawButtons();
    });
    video.addEventListener('webkitendfullscreen', drawButtons);
    el('fullscreen-button').addEventListener('click', function () {
      if (isFullscreen()) {
        var exit = doc.exitFullscreen || doc.webkitExitFullscreen || doc.mozCancelFullScreen || doc.msExitFullscreen;
        if (exit) exit.call(doc);
        else if (video.webkitExitFullscreen) video.webkitExitFullscreen();
        return;
      }
      report.fullscreen.attempted = true;
      var request = video.requestFullscreen || video.webkitRequestFullscreen || video.mozRequestFullScreen || video.msRequestFullscreen || video.webkitEnterFullscreen;
      if (!request) { status('fullscreen', 'fullscreenUnavailable', 'attention'); return; }
      show(el('video-panel'), true);
      if (video.paused) beginVideo();
      status('fullscreen', 'fullscreenRunning', 'working');
      win.clearTimeout(fullscreenTimer);
      fullscreenTimer = win.setTimeout(function () {
        if (isFullscreen()) fullscreenChanged();
        else status('fullscreen', 'fullscreenFailed', 'attention');
      }, 4000);
      try {
        var result = request.call(video);
        if (result && result.then) result.then(fullscreenChanged, function (error) {
          win.clearTimeout(fullscreenTimer); report.fullscreen.error = safeError(error); status('fullscreen', 'fullscreenFailed', 'attention');
        });
      } catch (error) { report.fullscreen.error = safeError(error); status('fullscreen', 'fullscreenFailed', 'attention'); }
    });

    win.addEventListener('beforeinstallprompt', function (event) {
      event.preventDefault(); deferredInstall = event;
      report.install.beforeInstallPromptObserved = true;
      show(el('install-button'), true); status('install', 'installAvailable', 'pass');
    });
    win.addEventListener('appinstalled', function () {
      deferredInstall = null; show(el('install-button'), false);
      report.install.appInstalledEventObserved = true; status('install', 'installObserved', 'pass');
    });
    el('install-button').addEventListener('click', function () {
      if (!deferredInstall) return;
      var invitation = deferredInstall; deferredInstall = null; show(el('install-button'), false);
      try {
        var prompt = invitation.prompt();
        if (prompt && prompt.then) prompt.then(function () {}, function (error) {
          report.install.error = safeError(error); status('install', 'installFailed', 'attention');
        });
        if (invitation.userChoice && invitation.userChoice.then) invitation.userChoice.then(function (choice) {
          report.install.promptOutcome = choice.outcome;
          status('install', choice.outcome === 'accepted' ? 'installAccepted' : 'installDismissed', choice.outcome === 'accepted' ? 'pass' : 'waiting');
        }, function (error) { report.install.error = safeError(error); status('install', 'installFailed', 'attention'); });
      } catch (error) { report.install.error = safeError(error); status('install', 'installFailed', 'attention'); }
    });

    function toggleReport(open) {
      reportOpen = open; show(el('report-panel'), open);
      el('report-button').setAttribute('aria-expanded', String(open));
      drawButtons(); drawReport();
    }
    el('report-button').addEventListener('click', function () { toggleReport(!reportOpen); });
    el('clear-button').addEventListener('click', function () {
      clearEpoch += 1; swToken += 1; stopWorkerWait();
      el('start-button').disabled = false; el('clear-button').disabled = true;
      video.pause(); win.clearTimeout(videoTimer);
      report.cleanup = { storageCleared: false, worker: 'pending', otherRegistrationsTouched: false, cachesTouched: false };
      var storageCleared = true;
      try {
        var keys = ['theme', 'openings', 'roundtrip'];
        for (var k = 0; k < keys.length; k += 1) win.localStorage.removeItem(PREFIX + keys[k]);
        for (var j = 0; j < keys.length; j += 1) if (win.localStorage.getItem(PREFIX + keys[j]) !== null) storageCleared = false;
      } catch (error) { storageCleared = false; report.cleanup.storageError = safeError(error); }
      report.cleanup.storageCleared = storageCleared;
      if (storageCleared) status('storage', 'storageCleared');
      var finished = false;
      var cleanupTimer = win.setTimeout(function () { finishCleanup(false, 'TimedOut'); }, 8000);
      function finishCleanup(success, workerState) {
        if (finished) return;
        finished = true; win.clearTimeout(cleanupTimer);
        report.cleanup.worker = workerState;
        cleanupKey = success && storageCleared ? 'cleanupDone' : 'cleanupPartial';
        el('cleanup-message').textContent = text(cleanupKey);
        el('clear-button').disabled = false;
        drawButtons(); drawReport();
      }
      drawButtons();
      if (!nav.serviceWorker) { finishCleanup(true, 'APIUnavailable'); return; }
      if (typeof nav.serviceWorker.getRegistration !== 'function') { finishCleanup(false, 'RegistrationLookupUnavailable'); return; }
      try {
        nav.serviceWorker.getRegistration(ownScope).then(function (registration) {
          if (!registration || registration.scope !== ownScope) { finishCleanup(true, 'NoOwnRegistration; others preserved'); return; }
          if (!isOwnRegistration(registration, ownScope, ownScript)) { finishCleanup(false, 'UnknownWorkerPreserved'); return; }
          registration.unregister().then(function (removed) {
            if (removed) status('worker', 'workerCleared');
            finishCleanup(!!removed, removed ? 'Unregistered; current page may remain controlled until close' : 'UnregisterNotConfirmed');
          }, function (error) { finishCleanup(false, safeError(error)); });
        }, function (error) { finishCleanup(false, safeError(error)); });
      } catch (error) { finishCleanup(false, safeError(error)); }
    });

    function applyPolicyBlock(block) {
      /* Old browsers may omit disposition; record that event without inferring enforcement. */
      if (block.disposition === 'enforce') {
        blockedRows[block.capability] = true;
        show(el('policy-notice'), true);
        status(block.capability, block.capability + 'PolicyBlocked', 'attention');
      }
      drawReport();
    }

    for (var pb = 0; pb < policyBlocks.length; pb += 1) applyPolicyBlock(policyBlocks[pb]);
    translate();
    return applyPolicyBlock;
  }

  return { start: start, directionalIndex: directionalIndex, isOwnRegistration: isOwnRegistration };
}));
