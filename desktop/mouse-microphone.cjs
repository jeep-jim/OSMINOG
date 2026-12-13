'use strict';

// The OS authorizes Mouse. The user approves a document or opts into
// one request per addressed ChatGPT voice launch. AI control sessions never confer either permission.
const MICROPHONE_SETTINGS = 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone';
function secureOrigin(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.origin : '';
  } catch { return ''; }
}

function createMicrophone({electron, browser, win, available, platform = process.platform}) {
  const {dialog, systemPreferences, shell} = electron;
  const windows = platform === 'win32';
  const grants = new WeakMap();
  let busy = false;

  function status() {
    try { return systemPreferences.getMediaAccessStatus('microphone'); }
    catch { return 'unknown'; }
  }
  function ready() {
    return !browser.privateMode && !browser.disposed && !win.isDestroyed() && win.isVisible() &&
      !win.isMinimized() && available();
  }
  function tr(ru, en) {
    return browser.mouseDesktops?.bank?.preferences?.().locale === 'en' ? en : ru;
  }

  // Re-read the live tab after each dialog. A URL alone cannot identify a
  // document, even on a same-address reload or in two tabs on the same site.
  function page(wc) {
    if (!wc || !ready() || wc.isDestroyed() || wc.session !== browser.session || wc.isLoadingMainFrame()) return;
    const tab = [...browser.tabs.values(), ...browser.providers.values()].find(t => t.view.webContents === wc);
    if (!tab || tab.project !== browser.project || tab.ephemeral || tab.managedExtension || tab.previewOf ||
        tab.error || !tab.visible || !tab.view.getVisible() || tab.clipView?.getVisible() === false) return;
    const href = wc.getURL(), origin = secureOrigin(href), frame = wc.mainFrame;
    if (!origin || !frame || frame.detached || secureOrigin(frame.url) !== origin ||
        (frame.origin !== undefined && secureOrigin(frame.origin) !== origin)) return;
    return {wc, tab, origin, href, frame, epoch: tab.navigationEpoch};
  }
  function same(a, b) {
    return !!a && !!b && a.tab === b.tab && a.wc === b.wc && a.frame === b.frame &&
      a.href === b.href && a.epoch === b.epoch;
  }
  function current(p) { return same(p, page(p.wc)); }
  function matches(p, details) {
    // Electron 44 may include the top level's own embeddingOrigin for
    // navigator.permissions.query, even when this is the main frame.
    return !!p && details?.isMainFrame === true &&
      (details.embeddingOrigin === undefined || secureOrigin(details.embeddingOrigin) === p.origin) &&
      secureOrigin(details.requestingUrl) === p.origin &&
      (details.securityOrigin === undefined || secureOrigin(details.securityOrigin) === p.origin);
  }
  function check(wc, requestingOrigin, details) {
    try {
      if (details?.mediaType !== 'audio' || !grants.has(wc)) return false;
      const p = page(wc);
      return matches(p, details) && secureOrigin(requestingOrigin) === p.origin &&
        same(grants.get(wc), p) && status() === 'granted';
    } catch { return false; }
  }

  // getUserMedia can arrive before the isolated voice click returns.
  // The renderer and pages cannot issue or consume this decision directly.
  let voice;
  function cancelVoice() {
    if (!voice) return;
    const pending = voice;
    voice = undefined;
    clearTimeout(pending.timer);
    pending.resolve(false);
  }
  win.on('blur', cancelVoice);
  function prepareVoice(wc, allowed) {
    cancelVoice();
    const p = page(wc);
    if (busy || p?.origin !== 'https://chatgpt.com' || same(grants.get(wc), p)) return;
    const until = performance.now() + 8000;
    function valid() {
      try {
        return performance.now() < until && win.isFocused() && status() === 'granted' &&
          current(p) && allowed() === true;
      } catch { return false; }
    }
    if (!valid()) return;
    const pending = {p, valid};
    pending.clicked = new Promise(resolve => { pending.resolve = resolve; });
    voice = pending;
    pending.timer = setTimeout(cancelVoice, 8000);
    pending.timer.unref?.();
    return clicked => {
      if (voice !== pending) return;
      if (clicked !== true || !valid()) return cancelVoice();
      pending.resolve(true);
    };
  }

  async function ask(message, detail, action, cancel = tr('Отмена', 'Cancel')) {
    if (!ready()) return false;
    const result = await dialog.showMessageBox(win, {
      type: action ? 'question' : 'info', title: 'Mouse', message, detail,
      buttons: action ? [cancel, action] : ['OK'], cancelId: 0, defaultId: 0, noLink: true
    });
    return !!action && result.response === 1 && ready();
  }

  async function explainBlocked(state) {
    const message = windows
      ? tr('Проверьте доступ Mouse к микрофону в Windows', 'Check microphone access for Mouse in Windows')
      : state === 'denied'
      ? tr('В macOS выключен микрофон для Mouse', 'Microphone access for Mouse is off in macOS')
      : state === 'restricted'
        ? tr('macOS ограничивает доступ к микрофону', 'Microphone access is restricted by macOS')
        : tr('Не удалось запросить микрофон', 'Could not request microphone access');
    const detail = windows ? tr(
      'В параметрах Windows откройте «Конфиденциальность» или «Конфиденциальность и безопасность» → «Микрофон». Проверьте доступ к микрофону для классических приложений.',
      'Open Windows Settings → Privacy or Privacy & security → Microphone. Check microphone access for desktop apps.'
    ) : tr(
      'Откройте «Системные настройки» → «Конфиденциальность и безопасность» → «Микрофон». Включите Mouse и перезапустите его через ⌘Q. Если переключатель недоступен, проверьте ограничения Mac.',
      'Go to System Settings → Privacy & Security → Microphone. Enable Mouse, quit with ⌘Q and reopen. If you cannot change the switch, check restrictions on this Mac.'
    );
    if (await ask(message, detail, tr('Открыть настройки', 'Open Settings'), tr('Закрыть', 'Close'))) {
      try { await shell.openExternal(windows ? 'ms-settings:privacy-microphone' : MICROPHONE_SETTINGS); }
      catch { await ask(tr('Откройте настройки вручную', 'Open Settings manually'), detail); }
    }
  }

  async function ensureSystem(valid) {
    if (!valid()) return false;
    let state = status();
    if (!windows && state === 'not-determined') {
      try {
        const allowed = await systemPreferences.askForMediaAccess('microphone');
        if (!valid()) return false;
        state = status();
        if (!allowed && state === 'granted') return false;
      } catch { state = 'unknown'; }
    }
    if (state === 'granted') return true;
    if (valid()) await explainBlocked(state);
    return false;
  }

  async function request(wc, details) {
    if (busy) return false;
    busy = true;
    try {
      const types = details?.mediaTypes;
      if (!Array.isArray(types) || types.length !== 1 || types[0] !== 'audio') return false;
      const p = page(wc);
      if (!matches(p, details)) return false;
      if (same(grants.get(wc), p) && status() === 'granted') return true;
      const pending = voice;
      if (pending && same(pending.p, p)) {
        try {
          // Do not turn a single request into a reusable document grant.
          return await pending.clicked && voice === pending && pending.valid();
        } finally {
          if (voice === pending) cancelVoice();
        }
      }
      const ok = await ask(
        tr('Разрешить сайту ' + p.origin + ' использовать микрофон?', 'Allow ' + p.origin + ' to use the microphone?'),
        windows ? tr('Доступ действует только в этой вкладке до перехода или перезагрузки. Разрешение Windows проверяется отдельно.',
                     'This grant only applies to this tab until navigation or reload. Windows permission is checked separately.') :
        tr('Сайт сможет включать микрофон в этой вкладке до перехода или перезагрузки. Для первого запуска macOS отдельно запросит доступ для Mouse.',
           'This site can use your microphone in this tab until navigation or reload. On first use macOS will also ask for permission for Mouse.'),
        tr('Разрешить', 'Allow'), tr('Запретить', 'Deny')
      );
      if (!ok || !await ensureSystem(() => current(p)) || !current(p) || status() !== 'granted') return false;
      grants.set(wc, p);
      return true;
    } catch { return false; }
    finally { busy = false; }
  }

  // Some chat clients only inspect navigator.permissions before displaying the
  // voice button. Permit explicit opt-in for the visible chat, even in this case.
  function visibleChat() {
    const room = browser.mouseDesktops?.bank?.current();
    const tab = room?.layout?.aiOpen && browser.tabs.get(room.layout.aiId);
    if (tab?.lane === 'side') return page(tab.view.webContents);
  }

  async function settings() {
    if (busy) return status();
    busy = true;
    try {
      if (!ready()) return 'unavailable';
      if (!windows && status() === 'not-determined' && !await ask(
        tr('Запросить доступ Mouse к микрофону?', 'Request microphone access for Mouse?'),
        tr('macOS ещё не запрашивала разрешение. Сайт получит доступ только после вашего отдельного согласия.',
           'macOS has not asked yet. Each site needs your separate approval.'),
        tr('Запросить у macOS', 'Ask macOS')
      )) return status();
      if (!await ensureSystem(ready) || !ready()) return status();
      const chat = visibleChat();
      const offer = chat && !same(grants.get(chat.wc), chat);
      const hint = windows ? tr(
        'Проверьте устройство ввода и громкость в параметрах Windows в разделе «Система» → «Звук».',
        'Check the input device and volume under Windows Settings → System → Sound.'
      ) : tr(
        'В чате нажмите кнопку голоса. Если звука нет, проверьте устройство и уровень входа в «Системные настройки» → «Звук» → «Вход».',
        'Click the voice button in the chat. If there is no sound, check the input device and level under System Settings → Sound → Input.'
      );
      const optIn = offer ? tr(
        'Разрешить ' + chat.origin + ' использовать микрофон в боковой вкладке до перехода или перезагрузки?',
        'Allow ' + chat.origin + ' to use the microphone in the side tab until navigation or reload?'
      ) : '';
      const ok = await ask(
        windows ? tr('Windows разрешает Mouse использовать микрофон', 'Windows allows Mouse to use the microphone') :
        tr('macOS разрешила Mouse использовать микрофон', 'macOS allows Mouse to use the microphone'),
        optIn ? optIn + '\n\n' + hint : hint,
        offer ? tr('Разрешить сайту', 'Allow site') : null, tr('Закрыть', 'Close')
      );
      if (ok && offer && current(chat) && same(chat, visibleChat()) && status() === 'granted') grants.set(chat.wc, chat);
      return status();
    } catch { return 'unknown'; }
    finally { busy = false; }
  }

  return Object.freeze({settings, status, request, check, prepareVoice, cancelVoice});
}

module.exports = {createMicrophone};
