'use strict';

// Stage 1a: one explicitly selected receiver window, video only. The transport
// is intentionally separate from desktop/tab placement and ADB pairing.
const {EventEmitter} = require('node:events');
const {randomUUID} = require('node:crypto');

const CAPABILITIES = Object.freeze({
  video: true, input: false, notifications: false,
  clipboard: false, files: false, links: false, ai: false
});
const SOURCE_TTL = 60_000;
const GRANT_TTL = 8_000;
const FIRST_FRAME_TTL = 20_000;

function capturePermission(permission, details) {
  // Electron 44 reports display capture as media with an EMPTY mediaTypes
  // list. Electron 45+ reports display-capture. Never authorize camera/mic.
  if (permission === 'display-capture') return !details.mediaTypes?.includes('audio');
  return permission === 'media' && Array.isArray(details.mediaTypes) && details.mediaTypes.length === 0;
}

function dimension(value) {
  return Number.isInteger(value) && value > 0 && value <= 32768;
}

class PortService extends EventEmitter {
  constructor({electron, win, entry, trusted, platform = process.platform,
    isPrivate = () => false, isClosing = () => false,
    pairing, now = Date.now, uuid = randomUUID,
    setTimer = setTimeout, clearTimer = clearTimeout}) {
    super();
    Object.assign(this, {e: electron, win, entry, trusted, platform, isPrivate,
      isClosing, pairing, now, uuid, setTimer, clearTimer});
    this.contents = win.webContents;
    this.session = null;
    this.sources = new Map();
    this.sourcesAt = 0;
    this.epoch = 0;
    this.grant = null;
    this.pendingDisplays = new Set();
    this.deadline = null;
    this.locked = false;
    this.suspended = false;
    this.disposed = false;
    this.installed = false;
  }

  available() {
    return this.platform === 'darwin' && !this.disposed && !this.win.isDestroyed() && !this.isClosing();
  }

  allowed() { return this.available() && !this.isPrivate() && !this.locked && !this.suspended; }

  assertAllowed() {
    if (!this.allowed()) throw Error('Порт доступен на Mac в обычном режиме при разблокированном экране.');
  }

  snapshot() {
    const hidden = this.isPrivate() || this.locked || this.suspended;
    return {
      available: this.available(), private: !!this.isPrivate(), locked: this.locked || this.suspended,
      sessions: hidden || !this.session ? [] : [structuredClone(this.session)],
      pairing: hidden ? {available: false, status: 'stopped', qrPayload: null, expiresAt: 0,
        message: 'Подключение приостановлено.'} : this.pairing?.state() ||
        {available: false, status: 'unavailable', qrPayload: null, expiresAt: 0, message: 'Android ADB недоступен.'}
    };
  }

  publish() {
    const state = this.snapshot();
    if (!this.win.isDestroyed() && !this.contents.isDestroyed() && this.contents.getURL() === this.entry) {
      this.contents.send('mouse:port-state', state);
    }
    this.emit('change', state);
    return state;
  }

  descriptor() {
    if (!this.session) return null;
    return {id: this.session.id, portId: this.session.id, lane: 'main',
      url: 'mouse://port', title: 'Порт', internal: true, loading: false,
      back: false, forward: false, favicon: '', portStatus: this.session.status};
  }

  ensureSession() {
    if (!this.session) this.session = {
      id: 'port-' + this.uuid(), title: 'Порт', status: 'idle',
      adapter: 'mac-window', sourceName: '', captureId: '',
      capabilities: {...CAPABILITIES}, stats: {fps: null, width: null, height: null, rttMs: null},
      message: '', notificationCount: 0
    };
    return this.session;
  }

  clearDeadline() {
    if (this.deadline !== null) this.clearTimer(this.deadline);
    this.deadline = null;
  }

  invalidate(reason = 'stopped') {
    this.epoch++;
    for (const complete of [...this.pendingDisplays]) complete(null);
    this.grant = null;
    this.sources.clear();
    this.sourcesAt = 0;
    this.clearDeadline();
    if (this.session) {
      this.session.status = 'stopped';
      this.session.captureId = '';
      this.session.sourceName = '';
      this.session.stats = {fps: null, width: null, height: null, rttMs: null};
      this.session.message = reason === 'locked' ? 'Трансляция остановлена при блокировке Mac.' : '';
    }
    this.pairing?.stop(reason);
    return this.publish();
  }

  closeSession() {
    this.invalidate('closed');
    this.session = null;
    return this.publish();
  }

  ownSourceId() {
    try { return this.win.getMediaSourceId?.() || ''; } catch { return ''; }
  }

  validSource(source) {
    return source && typeof source.id === 'string' && /^window:[0-9]+:[0-9]+$/.test(source.id) &&
      source.id !== this.ownSourceId();
  }

  async listSources() {
    this.assertAllowed();
    const ticket = this.epoch;
    const list = await this.e.desktopCapturer.getSources({types: ['window'],
      thumbnailSize: {width: 240, height: 160}, fetchWindowIcons: false});
    if (ticket !== this.epoch || !this.allowed()) throw Error('Выбор окна отменён.');
    this.sources.clear();
    this.sourcesAt = this.now();
    const sources = [];
    for (const source of list.filter(source => this.validSource(source)).slice(0, 80)) {
      const name = String(source.name || 'Окно').slice(0, 240);
      this.sources.set(source.id, {id: source.id, name});
      const image = source.thumbnail?.toDataURL?.() || '';
      sources.push({id: source.id, name,
        thumbnailDataUrl: image.startsWith('data:image/png;base64,') && image.length <= 300_000 ? image : ''});
    }
    const permission = this.e.systemPreferences?.getMediaAccessStatus?.('screen') || 'unknown';
    return {sources, permission};
  }

  selectSource(sourceId) {
    this.assertAllowed();
    const source = typeof sourceId === 'string' && this.sources.get(sourceId);
    if (!source || this.now() - this.sourcesAt > SOURCE_TTL) throw Error('Список окон изменился. Обновите его и выберите окно снова.');
    // Replace a previous capture only on an explicit selection. Reparenting a
    // pane, hiding it or switching desks never calls this method.
    this.epoch++;
    for (const complete of [...this.pendingDisplays]) complete(null);
    this.clearDeadline();
    const record = this.ensureSession();
    const captureId = this.uuid();
    this.grant = {source, captureId, epoch: this.epoch, expiresAt: this.now() + GRANT_TTL, consumed: false};
    Object.assign(record, {captureId, sourceName: source.name, status: 'connecting', message: '',
      stats: {fps: null, width: null, height: null, rttMs: null}});
    const ticket = this.epoch;
    this.deadline = this.setTimer(() => {
      if (ticket !== this.epoch || this.session?.captureId !== captureId || this.session.status !== 'connecting') return;
      this.invalidate('timeout');
      this.session.status = 'error';
      this.session.message = 'Окно не передало видеокадры. Проверьте разрешение записи экрана и повторите подключение.';
      this.publish();
    }, FIRST_FRAME_TTL);
    this.deadline?.unref?.();
    this.publish();
    return {session: structuredClone(record), captureId};
  }

  activeGrant() {
    const grant = this.grant;
    return this.allowed() && grant && !grant.consumed &&
      grant.epoch === this.epoch && this.now() <= grant.expiresAt ? grant : null;
  }

  permissionAllowed(wc, permission, details = {}) {
    return !!this.activeGrant() && wc === this.contents && !wc.isDestroyed() &&
      wc.getURL() === this.entry && details.isMainFrame === true &&
      details.requestingUrl === this.entry && capturePermission(permission, details);
  }

  async displayRequest(request, callback) {
    let completed = false;
    const complete = streams => {
      if (completed) return;
      completed = true;
      this.pendingDisplays.delete(complete);
      // Chromium may destroy the requesting frame while discovery is pending.
      // Its once callback must still never be invoked a second time.
      try { callback(streams); } catch { /* Request owner has gone away. */ }
    };
    const ownsFrame = () => {
      try {
        return !this.contents.isDestroyed() && this.contents.getURL() === this.entry &&
          request.frame === this.contents.mainFrame && request.frame?.detached !== true && request.frame?.url === this.entry;
      } catch { return false; }
    };
    this.pendingDisplays.add(complete);
    const grant = this.activeGrant();
    if (!grant || !ownsFrame() ||
        request.videoRequested !== true || request.audioRequested || !request.userGesture) {
      complete(null);
      return;
    }
    // Consume before awaiting discovery. A second concurrent request cannot
    // reuse this authorization; any stop/privacy change invalidates the first.
    grant.consumed = true;
    try {
      const list = await this.e.desktopCapturer.getSources({types: ['window'],
        thumbnailSize: {width: 0, height: 0}, fetchWindowIcons: false});
      if (!this.allowed() || this.grant !== grant || grant.epoch !== this.epoch ||
          this.now() > grant.expiresAt || !ownsFrame()) {
        complete(null);
        return;
      }
      const source = list.find(source => this.validSource(source) && source.id === grant.source.id);
      if (!source) { complete(null); return; }
      grant.granted = true;
      complete({video: {id: source.id, name: String(source.name || 'Окно').slice(0, 240)}});
    } catch {
      complete(null);
    }
  }

  currentCapture(args) {
    return this.session && args && args.id === this.session.id &&
      typeof args.captureId === 'string' && args.captureId !== '' && args.captureId === this.session.captureId;
  }

  captureStarted(args) {
    this.assertAllowed();
    if (!this.currentCapture(args) || !this.grant?.granted || this.grant.epoch !== this.epoch ||
        !dimension(args.width) || !dimension(args.height)) throw Error('Сеанс трансляции уже изменился.');
    this.clearDeadline();
    this.session.status = 'live';
    this.session.stats.width = args.width;
    this.session.stats.height = args.height;
    this.publish();
    return {ok: true};
  }

  captureEnded(args) {
    if (!this.currentCapture(args)) return {ok: false, stale: true};
    this.invalidate('ended');
    return {ok: true};
  }

  captureStats(args) {
    if (!this.allowed() || !this.currentCapture(args) || this.session.status !== 'live') return {ok: false, stale: true};
    if (!dimension(args.width) || !dimension(args.height) ||
        args.fps !== null && (!Number.isFinite(args.fps) || args.fps < 0 || args.fps > 240)) throw Error('Недействительные показатели трансляции.');
    this.session.stats = {width: args.width, height: args.height, fps: args.fps, rttMs: null};
    // Measurements are not browser-tab mutations. The local media controller
    // renders them; state() still returns the latest values when opened again.
    return {ok: true};
  }

  async command(action, args = {}) {
    if (!args || typeof args !== 'object' || Array.isArray(args)) throw Error('Недействительный запрос Порта.');
    if (action === 'state') return this.snapshot();
    if (action === 'capture-ended') return this.captureEnded(args);
    if (action === 'pairing-stop') { this.pairing?.stop('cancelled'); return this.publish(); }
    if (action === 'disconnect') {
      if (args.captureId && !this.currentCapture(args)) return {ok: false, stale: true};
      return this.invalidate('disconnected');
    }
    this.assertAllowed();
    switch (action) {
      case 'sources': return this.listSources();
      case 'select-source': return this.selectSource(args.sourceId);
      case 'capture-started': return this.captureStarted(args);
      case 'capture-stats': return this.captureStats(args);
      case 'pairing-check':
        await this.pairing.check();
        if (!this.allowed()) this.pairing.stop('cancelled');
        return this.publish();
      case 'pairing-start':
        await this.pairing.start();
        if (!this.allowed()) this.pairing.stop('cancelled');
        return this.publish();
      case 'pairing-state': return this.snapshot();
      default: throw Error('Неизвестное действие Порта.');
    }
  }

  install(ipcMain) {
    if (this.installed || this.disposed) throw Error('Port already installed or disposed');
    this.installed = true;
    this.ipcMain = ipcMain;
    this.shellSession = this.contents.session;
    ipcMain.handle('mouse:port', (event, action, args) => {
      this.trusted(event);
      return this.command(action, args);
    });
    this.shellSession.setPermissionRequestHandler((wc, permission, callback, details) =>
      callback(this.permissionAllowed(wc, permission, details)));
    this.shellSession.setPermissionCheckHandler((wc, permission, _origin, details) =>
      this.permissionAllowed(wc, permission, details));
    this.shellSession.setDisplayMediaRequestHandler((request, callback) => {
      void this.displayRequest(request, callback);
    }, {useSystemPicker: false});
    this.onLock = () => { this.locked = true; this.invalidate('locked'); };
    this.onUnlock = () => { this.locked = false; this.publish(); };
    this.onSuspend = () => { this.suspended = true; this.invalidate('suspended'); };
    this.onResume = () => { this.suspended = false; this.publish(); };
    this.onNavigation = (_event, _url, inPlace, isMainFrame) => {
      if (isMainFrame && !inPlace) this.invalidate('navigation');
    };
    this.onRenderGone = () => this.invalidate('renderer-gone');
    this.onClosed = () => this.dispose();
    this.e.powerMonitor.on('lock-screen', this.onLock);
    this.e.powerMonitor.on('suspend', this.onSuspend);
    this.e.powerMonitor.on('unlock-screen', this.onUnlock);
    this.e.powerMonitor.on('resume', this.onResume);
    this.contents.on('did-start-navigation', this.onNavigation);
    this.contents.on('render-process-gone', this.onRenderGone);
    this.win.once('closed', this.onClosed);
    return this;
  }

  dispose() {
    if (this.disposed) return;
    this.invalidate('disposed');
    this.disposed = true;
    this.pairing?.dispose();
    this.session = null;
    if (this.installed) {
      this.ipcMain.removeHandler?.('mouse:port');
      this.shellSession.setDisplayMediaRequestHandler(null);
      this.shellSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
      this.shellSession.setPermissionCheckHandler(() => false);
      this.e.powerMonitor.removeListener('lock-screen', this.onLock);
      this.e.powerMonitor.removeListener('suspend', this.onSuspend);
      this.e.powerMonitor.removeListener('unlock-screen', this.onUnlock);
      this.e.powerMonitor.removeListener('resume', this.onResume);
      this.contents.removeListener('did-start-navigation', this.onNavigation);
      this.contents.removeListener('render-process-gone', this.onRenderGone);
      this.win.removeListener('closed', this.onClosed);
    }
    this.removeAllListeners();
  }
}

module.exports = {PortService, CAPABILITIES, capturePermission, SOURCE_TTL, GRANT_TTL, FIRST_FRAME_TTL};
