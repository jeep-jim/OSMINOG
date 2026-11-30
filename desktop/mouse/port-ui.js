'use strict';

(function (root) {
  const COPY = {
    ru: {
      title: 'Телефон в вашем пространстве', subtitle: 'Подключите экран телефона и разместите его рядом с вкладками.', close: 'Закрыть меню Port',
      android: 'Android', iphone: 'iPhone', pairingTitle: 'Сопряжение по Wi-Fi', pairingHint: 'Android 11 и новее: для сопряжения включите «Беспроводную отладку» в настройках разработчика.',
      pairingStart: 'Показать QR для Android', pairingStop: 'Скрыть QR', pairingUnavailable: 'QR-сопряжение недоступно', pairingUnavailableHint: 'Для этого способа нужен ADB на Mac. Окно уже подключённого телефона можно выбрать ниже.',
      pairingScan: 'На телефоне выберите «Подключить устройство с помощью QR-кода».', pairingOnly: 'QR выполняет сопряжение Android. Для видео откройте экран телефона в приложении-приёмнике.',
      pairingExpired: 'Код истёк. Создайте новый, когда будете готовы.', pairingWorking: 'Подготавливаем сопряжение…', pairingPaired: 'Android сопряжён. Теперь откройте окно приёмника.', qrUnavailable: 'Не удалось показать QR. Остановите сопряжение и повторите попытку.',
      methodAndroid: 'Откройте экран Android на Mac, например в scrcpy. Можно использовать уже подключённое по USB устройство.',
      methodIphone: 'Подключите iPhone по USB и откройте его экран в QuickTime Player. Затем выберите окно, если macOS предлагает его для захвата.',
      sources: 'Окно для трансляции', refresh: 'Обновить список', select: 'Показать в сетке', empty: 'Откройте окно с экраном телефона и обновите список.', permission: 'Разрешите Mouse запись экрана в системных настройках macOS, затем повторите выбор окна.',
      example: 'Пример размещения', previewTitle: 'Телефон — одно из окон', previewText: 'Переносите панель по сетке. Меняйте размер. Сворачивайте в нижний трей без отключения.', tabs: 'Ваши вкладки', previewPhone: 'Телефон',
      viewOnly: 'Только просмотр', noAudio: 'Без звука', receiverOnly: 'Первый этап показывает выбранное окно приёмника на Mac. Управление телефоном пока недоступно.',
      privacy: 'Захватывается только выбранное окно Mac.', notifications: 'Звонки и уведомления', notificationsLater: 'Пока недоступны. Включение будет только по вашему выбору.',
      sessions: 'Экраны Port', live: 'Трансляция', connecting: 'Ожидание видео…', stopped: 'Трансляция остановлена', show: 'В сетку', disconnect: 'Отключить', hide: 'В трей', hideHint: 'Свернуть в нижний трей без отключения',
      back: 'Назад', home: 'Главный экран', recent: 'Открытые приложения', lock: 'Заблокировать телефон', inputUnavailable: 'Управление требует прямого адаптера телефона; в этом этапе доступен просмотр.',
      latency: 'Задержка: —', latencyHint: 'Сквозная задержка телефона не измеряется этим оконным адаптером.', fps: 'кадр/с', fpsHint: 'Измеренная частота отображения; последнее доступное измерение.',
      initial: 'Выберите окно с экраном телефона.', starting: 'Выбранное окно подключается…', connected: 'Экран подключён. Его можно перемещать и сворачивать без отключения.',
      blocked: 'Port недоступен в инкогнито или при блокировке.', unavailable: 'Port доступен только на поддерживаемом Mac.', captureMissing: 'Захват окна недоступен в этом окружении.',
      sourceEnded: 'Источник прекратил трансляцию.', source: 'Окно Mac', port: 'Port — телефон в сетке', connectedCount: 'подключено',
    },
    en: {
      title: 'Your phone, in your workspace', subtitle: 'Connect your phone screen and place it beside your tabs.', close: 'Close Port menu',
      android: 'Android', iphone: 'iPhone', pairingTitle: 'Pair over Wi-Fi', pairingHint: 'Android 11 or later: enable Wireless debugging in Developer options to pair.',
      pairingStart: 'Show Android pairing QR', pairingStop: 'Hide QR', pairingUnavailable: 'QR pairing is unavailable', pairingUnavailableHint: 'This method needs ADB on your Mac. You can still choose an already connected phone window below.',
      pairingScan: 'On your phone, choose Pair device with QR code.', pairingOnly: 'The QR code pairs Android. Open the phone screen in a receiver app to show video.',
      pairingExpired: 'This code has expired. Create another when you are ready.', pairingWorking: 'Preparing pairing…', pairingPaired: 'Android paired. Now open the receiver window.', qrUnavailable: 'The QR code could not be displayed. Stop pairing and try again.',
      methodAndroid: 'Open your Android screen on your Mac, for example with scrcpy. You can use a device already connected over USB.',
      methodIphone: 'Connect your iPhone over USB and open its screen in QuickTime Player. Then choose that window if macOS offers it for capture.',
      sources: 'Window to display', refresh: 'Refresh windows', select: 'Show in grid', empty: 'Open the phone receiver window, then refresh this list.', permission: 'Allow Mouse to record your screen in macOS System Settings, then choose the window again.',
      example: 'Example arrangement', previewTitle: 'Your phone is a grid pane', previewText: 'Move the pane around the grid. Resize it. Hide it in the bottom tray while staying connected.', tabs: 'Your tabs', previewPhone: 'Phone',
      viewOnly: 'View only', noAudio: 'No audio', receiverOnly: 'This first stage displays a selected receiver window on your Mac. Phone control is not available yet.',
      privacy: 'Only the selected Mac window is captured.', notifications: 'Calls and notifications', notificationsLater: 'Not available yet. Enabling them will be your choice.',
      sessions: 'Port screens', live: 'Streaming', connecting: 'Waiting for video…', stopped: 'Stream stopped', show: 'Show in grid', disconnect: 'Disconnect', hide: 'Hide in tray', hideHint: 'Hide in the bottom tray without disconnecting',
      back: 'Back', home: 'Home', recent: 'Recent apps', lock: 'Lock phone', inputUnavailable: 'Phone control needs a direct phone adapter; this stage is view only.',
      latency: 'Latency: —', latencyHint: 'This window adapter does not measure end-to-end phone latency.', fps: 'fps', fpsHint: 'Measured presentation rate; latest available measurement.',
      initial: 'Choose the window showing your phone.', starting: 'Connecting the selected window…', connected: 'Screen connected. Move or hide it without disconnecting.',
      blocked: 'Port is unavailable in private mode or while locked.', unavailable: 'Port is available on supported Macs only.', captureMissing: 'Window capture is unavailable in this environment.',
      sourceEnded: 'The source stopped streaming.', source: 'Mac window', port: 'Port — phone in the grid', connectedCount: 'connected',
    },
  };

  function createMousePortUI({N, show, activate = async () => {}, hide, status = () => {}, locale = () => 'ru', mediaDevices = root.navigator?.mediaDevices, document: doc = root.document} = {}) {
    if (typeof N?.port !== 'function' || N.platform && N.platform !== 'darwin') {
      const unavailableButton = doc?.querySelector?.('#port-button');
      if (unavailableButton) unavailableButton.hidden = true;
      const noop = () => {};
      return {open: async () => false, close: noop, sync: async () => null, mount: noop, destroy: async () => {}, disconnect: async () => false, sessions: null};
    }
    const c = () => COPY[(typeof locale === 'function' ? locale() : locale) === 'en' ? 'en' : 'ru'];
    const make = (tag, className, text) => { const node = doc.createElement(tag); if (className) node.className = className; if (text) node.textContent = text; return node; };
    const button = doc.querySelector('#port-button');
    const dialog = make('dialog', 'port-dialog');
    dialog.id = 'port-dialog';
    dialog.setAttribute('aria-labelledby', 'port-title');
    dialog.innerHTML = `
      <div class="port-dialog-head"><div class="port-brand"><span class="port-brand-mark" aria-hidden="true">P</span><span>Port</span><span class="port-platform">macOS</span></div><button type="button" class="port-close" data-port-action="close">×</button></div>
      <div class="port-intro"><h1 id="port-title" data-port-copy="title"></h1><p data-port-copy="subtitle"></p></div>
      <div class="port-dialog-body">
        <section class="port-connect" aria-label="Подключение телефона">
          <div class="port-methods" role="tablist" aria-label="Телефон"><button type="button" role="tab" id="port-method-android" aria-controls="port-method-content" data-port-method="android">Android</button><button type="button" role="tab" id="port-method-iphone" aria-controls="port-method-content" data-port-method="iphone">iPhone</button></div>
          <div id="port-method-content" role="tabpanel">
            <div class="port-pairing"><div class="port-qr" role="img" aria-label="Сопряжение Android"><span class="port-qr-placeholder" aria-hidden="true"><svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2"><rect x="21" y="11" width="23" height="42" rx="6"/><path d="M29 46h7M17 22a24 24 0 0 0-5 13m37-13a24 24 0 0 1 5 13M12 16a32 32 0 0 0-7 20m49-20a32 32 0 0 1 7 20" stroke-linecap="round"/></svg></span></div><div class="port-pairing-copy"><strong data-port-copy="pairingTitle"></strong><p class="port-pairing-hint"></p><button type="button" class="port-pairing-action" data-port-action="pairing"></button></div></div>
            <p class="port-pairing-note"></p><p class="port-method-note"></p>
          </div>
          <div class="port-source-head"><h2 data-port-copy="sources"></h2><button type="button" class="port-refresh" data-port-action="refresh"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16.5 7.5A7 7 0 1 0 17 12M16.5 3v4.5H12"/></svg><span data-port-copy="refresh"></span></button></div>
          <div class="port-sources"></div>
          <p class="port-local-note"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m10 2 6 2.5v5c0 4-6 8-6 8s-6-4-6-8v-5Z"/><path d="m7 9 2 2 4-4"/></svg><span data-port-copy="privacy"></span></p>
        </section>
        <section class="port-preview" aria-label="Пример размещения телефона">
          <span class="port-example-label" data-port-copy="example"></span>
          <div class="port-example-window" aria-hidden="true"><div class="port-example-toolbar"><i></i><i></i><i></i><span>Mouse</span><b>+</b></div><div class="port-example-grid"><div class="port-example-page"><span class="port-example-page-title" data-port-copy="tabs"></span><div class="port-example-landscape"><i></i></div><span class="port-example-line"></span><span class="port-example-line short"></span></div><div class="port-example-page port-example-notes"><span class="port-example-dot"></span><span class="port-example-line"></span><span class="port-example-line short"></span><span class="port-example-line"></span></div><div class="port-example-phone-pane"><div class="port-example-phone"><span class="port-example-island"></span><span class="port-example-time">9:41</span><div class="port-example-orbit"></div><div class="port-example-apps"><i></i><i></i><i></i><i></i></div><span class="port-example-home"></span></div><span class="port-example-phone-title" data-port-copy="previewPhone"></span></div></div><div class="port-example-footer"><span>●</span><i></i><i></i><i></i><b>Port</b></div></div>
          <h2 data-port-copy="previewTitle"></h2><p class="port-preview-description" data-port-copy="previewText"></p>
          <div class="port-capabilities"><span data-port-copy="viewOnly"></span><span data-port-copy="noAudio"></span></div>
          <p class="port-receiver-note" data-port-copy="receiverOnly"></p>
          <div class="port-alert-option"><div><strong data-port-copy="notifications"></strong><small data-port-copy="notificationsLater"></small></div><input type="checkbox" disabled aria-label="Звонки и уведомления пока недоступны"></div>
        </section>
      </div>
      <section class="port-connected" hidden><h2 data-port-copy="sessions"></h2><div class="port-session-list"></div></section>
      <div class="port-dialog-status" role="status" aria-live="polite"></div>`;
    doc.body.append(dialog);
    const parking = make('div', 'port-parking');
    parking.setAttribute('aria-hidden', 'true');
    parking.inert = true;
    doc.body.append(parking);
    const $ = selector => dialog.querySelector(selector);
    const views = new Map(), rows = new Map();
    let state = {available: false, private: false, locked: false, sessions: [], pairing: {available: false, status: 'idle'}};
    let method = 'android', busy = false, pairingBusy = false, opening = false, destroyed = false, observed = 0, lifecycle = 0, qrKey = '', expiryTimer = null;
    let bindings = [], sources = [], notice = '', unsubscribe, selection = null;
    const blocked = () => state.private || state.locked || !state.available;
    const safe = operation => Promise.resolve().then(operation).catch(error => { if (!destroyed) report(error?.message || String(error)); });
    function report(message) { notice = String(message || '').slice(0, 700); $('.port-dialog-status').textContent = notice; status(notice); }
    const call = (action, args) => N.port(action, args);

    const sessions = root.createMousePortSessions({
      capture: options => { if (!mediaDevices?.getDisplayMedia) throw Error(c().captureMissing); return mediaDevices.getDisplayMedia(options); },
      createVideo: () => { const video = make('video', 'port-video'); video.setAttribute('aria-label', c().viewOnly); return video; },
      notify: call,
      onChange: record => {
        if (destroyed) return;
        if (record.error) report(record.error.message);
        else if (record.status === 'live' && !record.announced) { record.announced = true; report(c().connected); }
        else if (record.reason === 'source-ended') report(c().sourceEnded);
        mount(bindings); render();
      },
    });

    function formatMetrics(record) {
      const s = record?.stats;
      if (!s || !s.width || !s.height) return '—';
      return `${s.width} × ${s.height}${Number.isFinite(s.fps) ? ` · ${s.fps} ${c().fps}` : ''}`;
    }

    function makePane(id) {
      if (views.has(id)) return views.get(id);
      const node = make('section', 'port-pane');
      node.dataset.portId = id;
      node.innerHTML = '<div class="port-pane-head"><span class="port-live-dot" aria-hidden="true"></span><strong class="port-pane-name"></strong><span class="port-view-only"></span><button type="button" class="port-hide"></button></div><div class="port-media"><div class="port-media-placeholder"><span class="port-wait-mark" aria-hidden="true">P</span><span class="port-wait-text"></span></div></div><div class="port-pane-bottom"><div class="port-phone-navigation"><button type="button" disabled>‹</button><button type="button" disabled>○</button><button type="button" disabled>□</button><button type="button" disabled><svg viewBox="0 0 20 20" aria-hidden="true"><rect x="5" y="8" width="10" height="9" rx="2"/><path d="M7 8V5a3 3 0 0 1 6 0v3"/></svg></button></div><span class="port-pane-metrics"></span><span class="port-latency"></span><button type="button" class="port-disconnect">×</button></div>';
      const view = {id, node, mounted: false};
      views.set(id, view);
      node.querySelector('.port-hide').onclick = () => void safe(async () => { if (hide) await hide(id); });
      node.querySelector('.port-disconnect').onclick = () => void safe(() => disconnect(id));
      parking.append(node);
      return view;
    }

    function drawPane(view, info) {
      const record = sessions.get(view.id), live = record?.status === 'live';
      const node = view.node;
      node.dataset.live = String(live);
      node.setAttribute('aria-label', `${info?.title || c().previewPhone} · ${c().viewOnly}`);
      node.querySelector('.port-pane-name').textContent = info?.title || info?.sourceName || c().previewPhone;
      node.querySelector('.port-view-only').textContent = c().viewOnly;
      const hideButton = node.querySelector('.port-hide');
      hideButton.textContent = c().hide; hideButton.title = c().hideHint; hideButton.disabled = !hide;
      const media = node.querySelector('.port-media');
      if (record?.video && record.video.parentNode !== media) media.prepend(record.video);
      record?.video.setAttribute('aria-label', c().viewOnly);
      node.querySelector('.port-media-placeholder').hidden = !!live;
      node.querySelector('.port-wait-text').textContent = record ? c().connecting : c().stopped;
      node.querySelector('.port-pane-metrics').textContent = formatMetrics(record);
      node.querySelector('.port-pane-metrics').title = c().fpsHint;
      node.querySelector('.port-latency').textContent = c().latency;
      node.querySelector('.port-latency').title = c().latencyHint;
      const nav = node.querySelectorAll('.port-phone-navigation button');
      [c().back, c().home, c().recent, c().lock].forEach((label, i) => { nav[i].setAttribute('aria-label', label); nav[i].title = `${label}. ${c().inputUnavailable}`; });
      node.querySelector('.port-disconnect').title = c().disconnect;
      node.querySelector('.port-disconnect').setAttribute('aria-label', c().disconnect);
    }

    function mount(nextBindings = []) {
      if (destroyed) return;
      bindings = nextBindings;
      const infoById = new Map(state.sessions.map(info => [info.id, info]));
      for (const view of views.values()) view.mounted = false;
      for (const {slot, item} of bindings) {
        if (!item?.portId || !slot || !infoById.has(item.portId) && !sessions.get(item.portId)) continue;
        const view = makePane(item.portId);
        view.mounted = true;
        if (view.node.parentNode !== slot) slot.append(view.node);
        const empty = slot.querySelector(':scope > .empty');
        if (empty) empty.hidden = true;
        drawPane(view, infoById.get(item.portId) || item);
      }
      for (const view of views.values()) {
        if (!view.mounted && view.node.parentNode !== parking) parking.append(view.node);
        drawPane(view, infoById.get(view.id));
      }
    }

    function renderRows() {
      const list = $('.port-session-list'), wanted = new Set(state.sessions.map(info => info.id));
      for (const [id, row] of rows) if (!wanted.has(id)) { row.remove(); rows.delete(id); }
      for (const info of state.sessions) {
        let row = rows.get(info.id);
        if (!row) {
          row = make('div', 'port-session-row');
          row.innerHTML = '<span class="port-live-dot" aria-hidden="true"></span><div class="port-session-caption"><strong></strong><small></small></div><button type="button" class="port-session-show"></button><button type="button" class="port-session-end"></button>';
          row.querySelector('.port-session-show').onclick = () => void safe(async () => { await activate(info.id); close(); });
          row.querySelector('.port-session-end').onclick = () => void safe(() => disconnect(info.id));
          rows.set(info.id, row); list.append(row);
        }
        const record = sessions.get(info.id), live = record?.status === 'live';
        row.dataset.live = String(live);
        row.querySelector('strong').textContent = info.title || info.sourceName || c().previewPhone;
        row.querySelector('small').textContent = (live ? c().live : record ? c().connecting : c().stopped) + (live ? ' · ' + formatMetrics(record) : '');
        row.querySelector('.port-session-show').textContent = c().show;
        row.querySelector('.port-session-show').disabled = blocked();
        row.querySelector('.port-session-end').textContent = c().disconnect;
      }
      $('.port-connected').hidden = !state.sessions.length;
    }

    function clearQR() {
      qrKey = '';
      const qr = $('.port-qr');
      for (const node of qr.querySelectorAll('canvas,img')) node.remove();
      qr.querySelector('.port-qr-placeholder').hidden = false;
    }

    function renderQR() {
      const pairing = state.pairing || {}, statusName = String(pairing.status || 'idle');
      const expires = typeof pairing.expiresAt === 'number' ? pairing.expiresAt : Date.parse(pairing.expiresAt || '');
      const expired = statusName === 'expired' || !!(pairing.qrPayload || pairing.qrDataUrl) && Number.isFinite(expires) && expires <= Date.now();
      const active = !blocked() && pairing.available !== false && !expired && ['awaiting', 'connecting'].includes(statusName);
      const payload = active && typeof pairing.qrPayload === 'string' && pairing.qrPayload.length <= 4096 ? pairing.qrPayload : '';
      const dataUrl = active && typeof pairing.qrDataUrl === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(pairing.qrDataUrl) && pairing.qrDataUrl.length < 2_000_000 ? pairing.qrDataUrl : '';
      const key = dialog.open && method === 'android' ? payload || dataUrl : '';
      if (key !== qrKey) {
        clearQR();
        if (key) {
          const qr = $('.port-qr');
          if (payload && root.qrcodegen?.QrCode) {
            try {
              const code = root.qrcodegen.QrCode.encodeText(payload, root.qrcodegen.QrCode.Ecc.MEDIUM), border = 4, scale = 4;
              const canvas = make('canvas');
              canvas.width = canvas.height = (code.size + border * 2) * scale;
              canvas.setAttribute('aria-hidden', 'true');
              const context = canvas.getContext('2d');
              context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); context.fillStyle = '#111';
              for (let y = 0; y < code.size; y++) for (let x = 0; x < code.size; x++) if (code.getModule(x, y)) context.fillRect((x + border) * scale, (y + border) * scale, scale, scale);
              qr.append(canvas); qrKey = key;
            } catch (_) { /* Never replace a failed encoder with a decorative QR. */ }
          } else if (dataUrl) {
            const image = make('img'); image.src = dataUrl; image.alt = ''; qr.append(image); qrKey = key;
          }
          qr.querySelector('.port-qr-placeholder').hidden = !!qrKey;
        }
      }
      const ready = !!qrKey;
      $('.port-pairing-hint').textContent = expired ? c().pairingExpired : statusName === 'paired' ? c().pairingPaired : ready ? c().pairingScan : active ? c().qrUnavailable : pairingBusy ? c().pairingWorking : pairing.available === false ? c().pairingUnavailableHint : c().pairingHint;
      $('.port-pairing-note').textContent = pairing.message ? String(pairing.message).slice(0, 500) : c().pairingOnly;
      const action = $('.port-pairing-action');
      action.textContent = active ? c().pairingStop : pairingBusy ? c().pairingWorking : pairing.available === false ? c().pairingUnavailable : c().pairingStart;
      action.disabled = pairingBusy || busy || blocked() || pairing.available === false;
      action.dataset.running = String(active);
    }

    function render() {
      if (destroyed) return;
      for (const node of dialog.querySelectorAll('[data-port-copy]')) node.textContent = c()[node.dataset.portCopy] || '';
      $('.port-close').title = c().close; $('.port-close').setAttribute('aria-label', c().close);
      $('.port-connect').setAttribute('aria-label', c().title);
      $('.port-preview').setAttribute('aria-label', c().example);
      $('.port-methods').setAttribute('aria-label', c().previewPhone);
      $('.port-qr').setAttribute('aria-label', c().pairingTitle);
      $('.port-alert-option input').setAttribute('aria-label', `${c().notifications}. ${c().notificationsLater}`);
      for (const tab of dialog.querySelectorAll('[data-port-method]')) {
        const selected = tab.dataset.portMethod === method;
        tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1;
      }
      $('#port-method-content').setAttribute('aria-labelledby', 'port-method-' + method);
      $('.port-pairing').hidden = method !== 'android'; $('.port-pairing-note').hidden = method !== 'android';
      $('.port-method-note').textContent = method === 'iphone' ? c().methodIphone : c().methodAndroid;
      $('.port-refresh').disabled = busy || blocked();
      for (const sourceButton of dialog.querySelectorAll('.port-source-choice')) {
        sourceButton.disabled = busy || blocked();
        sourceButton.querySelector('.port-source-caption small').textContent = c().select;
      }
      for (const empty of dialog.querySelectorAll('[data-port-empty]')) empty.textContent = c()[empty.dataset.portEmpty];
      renderQR(); renderRows();
      const live = [...sessions.records.values()].filter(record => record.status === 'live').length;
      if (button) {
        button.hidden = !state.available || !!state.private;
        button.disabled = !!state.locked;
        button.setAttribute('aria-expanded', String(dialog.open)); button.setAttribute('aria-controls', dialog.id);
        button.dataset.connected = String(live > 0);
        const label = c().port + (live ? ` · ${live} ${c().connectedCount}` : '');
        button.title = label; button.setAttribute('aria-label', label);
        const dot = button.querySelector('.port-tray-dot'); if (dot) dot.hidden = !live;
      }
      if (!notice) $('.port-dialog-status').textContent = blocked() ? state.private || state.locked ? c().blocked : c().unavailable : c().initial;
      for (const view of views.values()) drawPane(view, state.sessions.find(info => info.id === view.id));
    }

    function applyState(value) {
      if (destroyed || !value || !Array.isArray(value.sessions)) return state;
      state = value;
      sessions.reconcile(state);
      const wanted = new Set(state.sessions.map(info => info.id));
      for (const [id, view] of views) if (!wanted.has(id) && !sessions.get(id)) { view.node.remove(); views.delete(id); }
      if (blocked()) {
        lifecycle++;
        notice = state.private || state.locked ? c().blocked : c().unavailable;
        sources = []; $('.port-sources').replaceChildren(); clearQR();
        if (dialog.open) dialog.close();
      }
      mount(bindings); render();
      return state;
    }

    async function sync(value) {
      if (destroyed) return state;
      if (value) { observed++; return applyState(value); }
      const before = observed;
      const response = await call('state');
      // A newer pushed state (privacy/lock included) wins over an in-flight GET.
      if (!destroyed && before === observed) { observed++; applyState(response); }
      return state;
    }

    async function stateCommand(action) {
      const before = observed;
      const response = await call(action);
      // Pairing can finish while a window is being selected. Its older IPC
      // reply must not replace a newer pushed capture or privacy generation.
      if (!destroyed && before === observed && response) await sync(response);
      return state;
    }

    async function refreshSources() {
      if (busy || blocked()) return;
      const intent = lifecycle;
      busy = true; render();
      try {
        const response = await call('sources');
        if (destroyed || blocked() || intent !== lifecycle || !dialog.open) return;
        sources = Array.isArray(response?.sources) ? response.sources : [];
        const list = $('.port-sources'); list.replaceChildren();
        if (!sources.length) {
          const empty = make('p', 'port-source-empty'); empty.dataset.portEmpty = ['denied', 'restricted'].includes(response?.permission) ? 'permission' : 'empty';
          empty.textContent = c()[empty.dataset.portEmpty]; list.append(empty);
        }
        for (const source of sources) {
          const choice = make('button', 'port-source-choice'); choice.type = 'button';
          const thumbnail = make('span', 'port-source-thumbnail');
          if (typeof source.thumbnailDataUrl === 'string' && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(source.thumbnailDataUrl) && source.thumbnailDataUrl.length < 2_000_000) {
            const image = make('img'); image.alt = ''; image.src = source.thumbnailDataUrl; thumbnail.append(image);
          } else thumbnail.textContent = '▱';
          const caption = make('span', 'port-source-caption'); caption.append(make('strong', '', source.name || c().source), make('small', '', c().select));
          choice.append(thumbnail, caption, make('span', 'port-source-arrow', '↗'));
          choice.onclick = () => void safe(() => chooseSource(source.id)); list.append(choice);
        }
      } finally { busy = false; render(); }
    }

    async function chooseSource(sourceId) {
      if (busy || blocked() || destroyed) return;
      const intent = lifecycle, observation = observed;
      const attempt = {info: null, committed: false, cancelled: false};
      selection = attempt;
      busy = true; report(c().starting); render();
      let info;
      try {
        const result = await call('select-source', {sourceId});
        info = {...result?.session, captureId: result?.captureId || result?.session?.captureId};
        attempt.info = info;
        if (!info.id || !info.captureId) throw Error(c().captureMissing);
        const latest = state.sessions.find(session => session.id === info.id);
        // select-source publishes its new captureId before replying. That
        // matching push is expected; a later removal/replacement is not.
        const replaced = latest ? latest.captureId !== info.captureId : observed !== observation;
        if (destroyed || blocked() || !dialog.open || attempt.cancelled || intent !== lifecycle || replaced) { await call('capture-ended', {id: info.id, captureId: info.captureId, reason: 'cancelled'}).catch(() => {}); return; }
        if (!latest) state = {...state, sessions: [...state.sessions, info]};
        const record = await sessions.start(info);
        if (!record || sessions.get(info.id) !== record) return;
        if (destroyed || blocked() || !dialog.open || attempt.cancelled || intent !== lifecycle) { await sessions.stop(info.id, 'cancelled'); return; }
        await activate(info.id);
        if (sessions.get(info.id) === record) {
          if (attempt.cancelled || intent !== lifecycle || !dialog.open) await sessions.stop(info.id, 'cancelled');
          else { attempt.committed = true; close(); }
        }
      } catch (error) {
        if (info?.id && sessions.get(info.id)?.captureId === info.captureId) await sessions.stop(info.id, 'capture-failed');
        if (attempt.cancelled || destroyed || intent !== lifecycle) return;
        throw error;
      } finally { if (selection === attempt) selection = null; busy = false; render(); }
    }

    async function disconnect(id) {
      const info = state.sessions.find(session => session.id === id);
      // Dispatch the explicit disconnect before waiting for old end receipts.
      // A future selection must not be cancelled by this operation resuming.
      await Promise.all([sessions.stop(id, 'user'), call('disconnect', {id, captureId: info?.captureId})]);
    }

    async function togglePairing() {
      if (busy || pairingBusy || blocked()) return;
      pairingBusy = true; render();
      try { await stateCommand($('.port-pairing-action').dataset.running === 'true' ? 'pairing-stop' : 'pairing-start'); }
      finally { pairingBusy = false; render(); }
    }

    async function checkPairing() {
      if (destroyed || blocked() || pairingBusy || method !== 'android' || !dialog.open) return;
      pairingBusy = true; render();
      try {
        await stateCommand('pairing-check');
      } finally { pairingBusy = false; render(); }
    }

    function chooseMethod(next) {
      method = next; render();
      if (method === 'android') void safe(checkPairing);
      else void safe(() => stateCommand('pairing-stop'));
    }

    async function open() {
      if (destroyed || dialog.open || opening) return;
      opening = true;
      try {
        await sync();
        if (destroyed) return;
        if (blocked()) { report(state.private || state.locked ? c().blocked : c().unavailable); return; }
        notice = ''; render();
        if (show) await show(dialog); else dialog.showModal();
        if (destroyed || blocked()) { if (dialog.open) dialog.close(); return; }
        render();
        expiryTimer = setInterval(() => { if (!destroyed && dialog.open) renderQR(); }, 1000);
        void safe(checkPairing);
        await refreshSources();
      } finally { opening = false; }
    }

    function cancelSelection() {
      lifecycle++;
      if (!selection || selection.committed || selection.cancelled) return;
      selection.cancelled = true;
      const info = selection.info;
      if (info?.id && sessions.get(info.id)?.captureId === info.captureId) void sessions.stop(info.id, 'cancelled');
    }
    function close() { if (dialog.open) { cancelSelection(); dialog.close(); } }
    function onClosed() {
      // A direct dialog.close() also cancels a pending picker operation. Closing
      // an already mounted stream's menu never owns that stream's lifetime.
      if (dialog.open) return;
      cancelSelection();
      clearInterval(expiryTimer); expiryTimer = null;
      clearQR(); sources = []; $('.port-sources').replaceChildren();
      if (!destroyed) {
        void safe(() => stateCommand('pairing-stop'));
        button?.focus(); render();
      }
    }
    const onButton = () => void safe(open);
    // The integrated browser delegates data-action=port through its ordinary
    // command routing. A standalone injected host may use the button directly.
    const ownsButton = !!button && button.dataset.action !== 'port';
    if (ownsButton) button.addEventListener('click', onButton);
    dialog.addEventListener('close', onClosed);
    dialog.addEventListener('click', event => {
      const action = event.target.closest?.('[data-port-action]')?.dataset.portAction;
      if (action === 'close') close();
      else if (action === 'refresh') void safe(() => Promise.all([refreshSources(), checkPairing()]));
      else if (action === 'pairing') void safe(togglePairing);
      const next = event.target.closest?.('[data-port-method]')?.dataset.portMethod;
      if (next) chooseMethod(next);
      if (event.target === dialog) { const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close(); }
    });
    dialog.addEventListener('keydown', event => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
      if (event.target.matches?.('[data-port-method]') && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
        event.preventDefault(); chooseMethod(event.key === 'Home' ? 'android' : event.key === 'End' ? 'iphone' : method === 'android' ? 'iphone' : 'android'); $(`[data-port-method="${method}"]`).focus();
      }
    });
    unsubscribe = N.onPort?.(value => { if (!destroyed) void sync(value); });
    void safe(() => sync());
    render();

    async function destroy() {
      if (destroyed) return;
      destroyed = true;
      lifecycle++;
      clearInterval(expiryTimer);
      if (typeof unsubscribe === 'function') unsubscribe();
      if (ownsButton) button.removeEventListener('click', onButton);
      dialog.removeEventListener('close', onClosed);
      close();
      await sessions.destroy();
      await call('pairing-stop').catch(() => {});
      views.clear(); rows.clear(); dialog.remove(); parking.remove();
    }
    return {open, close, sync, mount, destroy, disconnect, sessions};
  }
  root.createMousePortUI = createMousePortUI;
  if (typeof module === 'object' && module.exports) module.exports = {createMousePortUI};
})(globalThis);
