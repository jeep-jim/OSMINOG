'use strict';

// Transport ownership is separate from desktop placement. Hiding a pane never
// grants input, changes consent or disconnects an owned phone connection.
const {EventEmitter} = require('node:events');
const {randomUUID} = require('node:crypto');
const path = require('node:path');
const {AndroidPort, QUALITY, safeURL, connectionFailure, connectionError, CONNECTION_STAGES} = require('./mouse-port-android.cjs');
const {PortCompanion} = require('./mouse-port-companion.cjs');
const {PortFiles} = require('./mouse-port-files.cjs');
const {installCompanion} = require('./mouse-port-install.cjs');
const {PortLan} = require('./mouse-port-lan.cjs');
const {inputCommand, inputError} = require('./mouse-port-input.cjs');
const {IPhoneMirroring} = require('./mouse-port-ios.cjs');
const {ScrcpyWebRTC} = require('./mouse-port-webrtc.cjs');

const CAPABILITIES = Object.freeze({
  video: true, input: false, notifications: false,
  clipboard: false, files: false, links: false, ai: false
});
const SOURCE_TTL = 60_000;
const GRANT_TTL = 8_000;
const FIRST_FRAME_TTL = 20_000;
const ANDROID_CONNECT_TTL = 45_000;
const ANDROID_CAPABILITIES = Object.freeze({...CAPABILITIES, input: true, clipboard: true, links: true, ai: true});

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
    pairing, android, companion, iphone, resourcesPath = process.resourcesPath, companionDirectory, signCompanion,
    openLink, sendToAI, now = Date.now, uuid = randomUUID,
    setTimer = setTimeout, clearTimer = clearTimeout}) {
    super();
    Object.assign(this, {e: electron, win, entry, trusted, platform, isPrivate,
      isClosing, pairing, resourcesPath, companionDirectory, signCompanion, openLink, sendToAI, now, uuid, setTimer, clearTimer});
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
    this.android = android || null;
    this.androidBound = false;
    this.devices = new Map();
    this.devicesAt = 0;
    this.androidGrant = null;
    this.androidStartup = null;
    this.androidSetupBusy = false;
    this.iphone = iphone || null;
    this.videoRtc = null;
    this.companion = companion || null; this.companionBound = false; this.companionCaptureId = null;
    this.installAbort = null; this.installBusy = false;
    this.notifications = new Map(); this.unread = new Set(); this.rtcSession = null; this.portFiles = null;
    this.lan = null; this.lanGrant = null; this.lanInputAllowed = true; this.lanResumeAt = 0;
  }

  available() {
    return ['darwin', 'win32'].includes(this.platform) && !this.disposed && !this.win.isDestroyed() && !this.isClosing();
  }

  allowed() { return this.available() && !this.isPrivate() && !this.locked && !this.suspended; }

  assertAllowed() {
    if (!this.allowed()) throw Error('Порт доступен на Mac и Windows в обычном режиме при разблокированном экране.');
  }

  snapshot() {
    const hidden = this.isPrivate() || this.locked || this.suspended;
    return {
      available: this.available(), private: !!this.isPrivate(), locked: this.locked || this.suspended,
      sessions: hidden || !this.session ? [] : [structuredClone(this.session)],
      lan: hidden ? {available:false,status:'idle',qrPayload:null,expiresAt:0,message:''} : this.lan?.state() || {available:this.available(),status:'idle',qrPayload:null,expiresAt:0,message:''},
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
      adapter: 'mac-window', sourceName: '', captureId: '', transport: null,
      capabilities: {...CAPABILITIES}, stats: {fps: null, width: null, height: null, rttMs: null},
      message: '', notificationCount: 0
    };
    return this.session;
  }

  clearDeadline() {
    if (this.deadline !== null) this.clearTimer(this.deadline);
    this.deadline = null;
  }

  settleAndroidStartup(error, value) {
    const pending = this.androidStartup;
    if (!pending) return;
    this.androidStartup = null;
    error ? pending.reject(error) : pending.resolve(value);
  }

  failAndroid(error, code, stage = this.session?.connectionStage || 'preparing') {
    const failure = connectionFailure(error?.failure?.stage || stage, code || error?.failure?.code || error?.code);
    return this.invalidate('android-error', {failure});
  }

  finishAndroidStartup() {
    const grant = this.androidGrant, pending = this.androidStartup, record = this.session;
    if (!pending || pending.grant !== grant || !this.allowed() || grant.epoch !== this.epoch ||
        record?.adapter !== 'android-direct' || record.captureId !== grant.captureId ||
        !grant.transportReady || !grant.rendered) return false;
    this.clearDeadline();
    record.status = 'live'; record.connectionStage = 'ready'; record.failure = null; record.message = '';
    record.stats.width = grant.rendered.width; record.stats.height = grant.rendered.height;
    this.publish();
    if (this.androidStartup !== pending || this.androidGrant !== grant) return false;
    this.settleAndroidStartup(null, {connected: true, firstFrame: true});
    return true;
  }

  invalidate(reason = 'stopped', {failure = null} = {}) {
    this.settleAndroidStartup(failure ? connectionError(failure.stage, {failure})
      : Object.assign(Error('Подключение Android отменено.'), {code: 'android-cancelled'}));
    this.epoch++;
    for (const complete of [...this.pendingDisplays]) complete(null);
    this.grant = null;
    this.androidGrant = null;
    if (this.videoRtc) { const rtc = this.videoRtc; this.videoRtc = null; void rtc.close(); }
    this.lanGrant = null; this.lanInputAllowed = true; this.lanResumeAt = 0; this.lan?.stop();
    this.companionCaptureId = null; this.rtcSession = null; this.installAbort?.abort();
    this.companion?.stop(reason); this.notifications.clear(); this.unread.clear();
    if (this.portFiles) { const files = this.portFiles; this.portFiles = null; void files.close().catch(() => {}); }
    this.sources.clear();
    this.sourcesAt = 0;
    this.clearDeadline();
    if (this.session) {
      this.session.status = failure ? 'error' : 'stopped';
      this.session.captureId = '';
      this.session.sourceName = '';
      this.session.transport = null;
      this.session.stats = {fps: null, width: null, height: null, rttMs: null};
      this.session.consents = {input: false, clipboard: false, notifications: false, calls: false, autoLinks: false};
      this.session.notificationCount = 0;
      this.session.events = [];
      this.session.call = null;
      this.session.data = {connected: false, rttMs: null};
      this.session.phoneControl = null; this.session.phoneDisplay = null; this.session.screenState = 'stopped';
      this.session.screenOff = false;
      this.session.companion = {status: 'stopped', sas: null, message: ''};
      this.session.requestedConsents = {notifications: false, calls: false};
      this.session.capabilities.notifications = false; this.session.capabilities.files = false;
      this.session.connectionStage = failure?.stage || null;
      this.session.failure = failure && {...failure};
      this.session.message = failure?.message || (reason === 'locked' ? 'Трансляция остановлена при блокировке компьютера.' : '');
    }
    void this.android?.stop(reason).catch(() => {});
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
    let list;
    try { list = await this.e.desktopCapturer.getSources({types: ['window'],
      thumbnailSize: {width: 240, height: 160}, fetchWindowIcons: false}); }
    catch {
      if (ticket !== this.epoch || !this.allowed()) throw Error('Выбор окна отменён.');
      try { list = await this.e.desktopCapturer.getSources({types:['window'],thumbnailSize:{width:0,height:0},fetchWindowIcons:false}); }
      catch {
        if (this.platform === 'win32') throw Error('Windows не вернула список окон. Откройте нужное окно и повторите выбор. Прямое подключение Android работает отдельно.');
        const permission = this.e.systemPreferences?.getMediaAccessStatus?.('screen');
        throw Error(permission === 'granted'
          ? 'macOS не вернула список окон, хотя доступ разрешён. Повторите запрос. Если доступ выдан только что, сохраните работу и перезапустите Mouse. Подключение Android по QR не требует этого доступа.'
          : 'Для показа окна Mac разрешите Mouse запись экрана в Системных настройках. Подключение Android по QR не требует этого доступа.');
      }
    }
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
    this.settleAndroidStartup(Object.assign(Error('Подключение Android отменено.'), {code: 'android-cancelled'}));
    this.epoch++;
    this.androidGrant = null;
    if (this.videoRtc) { const rtc = this.videoRtc; this.videoRtc = null; void rtc.close(); }
    this.lanGrant = null; this.lan?.stop();
    this.companionCaptureId = null; this.companion?.stop('replaced'); this.rtcSession = null; this.notifications.clear(); this.unread.clear();
    if (this.portFiles) { const files = this.portFiles; this.portFiles = null; void files.close().catch(() => {}); }
    void this.android?.stop('replaced').catch(() => {});
    for (const complete of [...this.pendingDisplays]) complete(null);
    this.clearDeadline();
    const record = this.ensureSession();
    const captureId = this.uuid();
    this.grant = {source, captureId, epoch: this.epoch, expiresAt: this.now() + GRANT_TTL, consumed: false};
    Object.assign(record, {captureId, sourceName: source.name, status: 'connecting', message: '', failure: null, connectionStage: null, adapter: 'mac-window',
      capabilities: {...CAPABILITIES}, consents: {input: false, clipboard: false, notifications: false, calls: false, autoLinks: false}, deviceId: null,
      companion: {status: 'stopped', sas: null, message: ''}, events: [], notificationCount: 0, call: null, data: {connected: false, rttMs: null},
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
    const grantReady = this.session?.adapter === 'android-lan'
      ? this.lanGrant?.epoch === this.epoch && this.lanGrant?.frameSeen === true
      : this.session?.adapter === 'android-direct'
      ? this.androidGrant?.epoch === this.epoch && this.androidGrant?.started === true && this.androidGrant?.frameSeen === true
      : this.grant?.granted && this.grant.epoch === this.epoch;
    if (!this.currentCapture(args) || !grantReady ||
        !dimension(args.width) || !dimension(args.height)) throw Error('Сеанс трансляции уже изменился.');
    if (this.session.adapter === 'android-direct' && this.session.status !== 'live') {
      // ACK the renderer independently of android-connect. A frame can arrive
      // before the adapter finishes opening its control socket.
      this.androidGrant.rendered = {width: args.width, height: args.height};
      this.finishAndroidStartup();
      return {ok: true};
    }
    this.clearDeadline();
    this.session.status = 'live';
    this.session.stats.width = args.width;
    this.session.stats.height = args.height;
    if (this.session.adapter === 'android-lan') this.syncLanControl();
    this.publish();
    return {ok: true};
  }

  captureEnded(args) {
    if (!this.currentCapture(args)) return {ok: false, stale: true};
    if (this.session.adapter === 'android-lan') {
      if (this.session.status === 'paused') return {ok:true};
      const message = args.reason === 'decoder-failed' ? 'Видео телефона не удалось показать. Откройте Port на телефоне и возобновите показ.' : 'Показ экрана приостановлен. Соединение с телефоном сохранено.';
      this.pauseLan('paused',message);
      try { this.lan.companion.screenPause(); } catch {}
      return {ok:true};
    }
    if (this.session.adapter === 'android-direct') {
      const code = {'decoder-failed': 'android-decoder-failed', 'video-channel-failed': 'android-video-channel-failed', 'startup-timeout': 'android-startup-timeout'}[args.reason];
      if (code) { this.failAndroid(null, code); return {ok: true}; }
    }
    this.invalidate('ended');
    if (args.reason === 'decoder-failed') { this.session.status = 'error'; this.session.message = 'Не удалось декодировать видео телефона. Подключите телефон снова.'; this.publish(); }
    return {ok: true};
  }

  lanAdapter() {
    if (this.lan) return this.lan;
    this.lan = new PortLan({resourcesPath:this.resourcesPath,directory:this.companionDirectory,sign:this.signCompanion,homeApp:this.platform==='darwin',isAllowed:()=>this.allowed()});
    this.lan.on('change',()=>this.publish());
    this.lan.on('control',control=>{
      if (this.session?.adapter !== 'android-lan') return;
      this.session.phoneControl = {...control};
      if (control.locked) this.pauseLan('locked','Телефон заблокирован. Разблокируйте его, чтобы продолжить. Подключение сохранено.');
      else { this.syncLanControl(); this.publish(); }
    });
    this.lan.on('display-state',state=>{
      if (this.session?.adapter !== 'android-lan') return;
      this.session.phoneDisplay = {...state}; this.publish();
    });
    this.lan.on('screen-state',state=>{
      if (this.session?.adapter !== 'android-lan') return;
      this.session.screenState = state.state;
      if (state.state !== 'streaming') {
        const message = state.state === 'locked' ? 'Телефон заблокирован. Разблокируйте его, чтобы продолжить. Подключение сохранено.'
          : state.needsPermission ? 'Соединение сохранено. Откройте Port на телефоне и снова разрешите показ экрана.'
          : 'Показ экрана приостановлен. Соединение с телефоном сохранено.';
        this.pauseLan(state.state,message);
      } else this.publish();
    });
    this.lan.on('ended',message=>{
      if (this.session?.adapter !== 'android-lan') return;
      this.lanGrant = null; this.clearDeadline(); this.session.status = 'error'; this.session.message = message; this.session.captureId = ''; this.session.phoneControl = null; this.session.phoneDisplay = null; this.session.screenState = 'stopped'; this.session.capabilities.input = false; this.session.consents.input = false; this.publish();
    });
    this.lan.on('screen', packet=>{
      if (!this.allowed()) return void this.lan.stop();
      if (packet.type === 'screen-stop') { if (this.session?.adapter === 'android-lan') this.pauseLan('paused','Показ экрана приостановлен. Соединение с телефоном сохранено.'); return; }
      if (packet.type === 'screen-config') {
        this.lan.companion.cancelInputs('Изображение телефона изменилось.');
        const record = this.ensureSession(), captureId = this.uuid();
        Object.assign(record,{captureId,adapter:'android-lan',deviceId:null,sourceName:'Android · Wi-Fi',title:'Android · Wi-Fi',status:'connecting',message:'Подключаем экран телефона…',
          capabilities:{...CAPABILITIES},consents:{input:false,clipboard:false,notifications:false,calls:false,autoLinks:false},events:[],notificationCount:0,
          phoneControl:this.lan.state().control || null,phoneDisplay:this.lan.state().display || null,screenState:'streaming',
          stats:{width:packet.width,height:packet.height,fps:null,rttMs:null}});
        this.lanGrant = {epoch:this.epoch,captureId,width:packet.width,height:packet.height,sequence:0,inputSequence:0,frameSeen:false,ready:false,pending:new Map(),bytes:0};
        this.clearDeadline(); this.deadline = this.setTimer(()=>{ if (this.session?.captureId === captureId && this.session.status === 'connecting') this.pauseLan('paused','Телефон не передал изображение. Откройте Port и возобновите показ экрана.'); },30000); this.deadline?.unref?.(); this.publish(); return;
      }
      const grant = this.lanGrant, record = this.session;
      if (record?.adapter === 'android-lan' && record.status === 'paused') return;
      if (!grant || !grant.ready || grant.epoch !== this.epoch || record?.captureId !== grant.captureId || record.adapter !== 'android-lan') return void this.lan.fail('Получено видео до готовности окна. Подключите телефон снова.');
      if (grant.pending.size >= 32 || grant.bytes + packet.data.length > 8388608) return void this.lan.fail('Компьютер не успевает показывать экран. Подключите телефон снова.');
      if (packet.type === 'frame') grant.frameSeen = true;
      this.sendLanVideo(packet);
    });
    return this.lan;
  }
  syncLanControl() {
    const record = this.session;
    if (record?.adapter !== 'android-lan') return;
    const control = record.phoneControl || this.lan?.state().control;
    const ready = !!control?.enabled && !control.locked && control.screenReady && record.status === 'live' && !!this.lanGrant;
    record.capabilities.input = ready;
    record.consents.input = ready && this.lanInputAllowed;
  }
  pauseLan(state, message) {
    const record = this.session;
    if (record?.adapter !== 'android-lan') return this.snapshot();
    this.clearDeadline(); this.lanGrant = null;
    this.lan?.companion.cancelInputs();
    record.status = 'paused'; record.screenState = state; record.message = message;
    record.capabilities.input = false; record.consents.input = false;
    record.stats.fps = null;
    return this.publish();
  }
  async lanInput(args) {
    this.assertAllowed();
    const record = this.session, grant = this.lanGrant;
    if (!this.currentCapture(args) || record.adapter !== 'android-lan' || record.status !== 'live' || !grant || grant.epoch !== this.epoch || !this.lanInputAllowed || !record.capabilities.input || !record.consents.input || record.phoneControl?.locked) throw Error('Управление доступно после разрешения в Port на разблокированном телефоне.');
    if (!Number.isSafeInteger(args.sequence) || args.sequence <= grant.inputSequence) throw Error('Команда относится к предыдущему состоянию экрана.');
    const {id,captureId,sequence,...raw} = args;
    const command = inputCommand(raw,{normalized:true});
    if (['gesture','touch'].includes(command.kind) && (command.width !== grant.width || command.height !== grant.height)) throw Error('Размер экрана телефона изменился. Повторите действие.');
    grant.inputSequence = sequence;
    const result = await this.lan.input(command);
    if (this.lanGrant !== grant || !this.currentCapture(args) || !this.allowed() || !record.consents.input) throw Error('Управление телефоном уже приостановлено.');
    if (!result.ok) throw Error(inputError(result.reason));
    return {ok:true};
  }
  lanResume(args) {
    this.assertAllowed();
    if (!this.currentCapture(args) || this.session.adapter !== 'android-lan' || this.session.status !== 'paused') throw Error('Сеанс телефона уже изменился.');
    if (this.lanResumeAt && this.now() - this.lanResumeAt < 2000) return {requested:true};
    const result = this.lan.resume(); this.lanResumeAt = this.now();
    this.session.message = this.session.phoneControl?.locked ? 'Разблокируйте телефон и откройте Port. Подключение сохранено.' : 'Откройте Port на телефоне и подтвердите продолжение показа экрана.';
    this.publish(); return result;
  }
  sendLanVideo(packet) {
    const grant = this.lanGrant, record = this.session;
    if (!grant || !record || !this.allowed() || this.contents.isDestroyed() || this.contents.getURL() !== this.entry) return;
    const sequence = ++grant.sequence, bytes = packet.data?.length || 0; grant.pending.set(sequence,bytes); grant.bytes += bytes;
    this.contents.send('mouse:port-video',{id:record.id,captureId:record.captureId,sequence,...packet});
  }
  lanVideoReady(args) {
    const grant = this.lanGrant;
    if (!this.currentCapture(args) || this.session.adapter !== 'android-lan' || !grant || grant.epoch !== this.epoch || grant.ready) throw Error('Подключение телефона уже изменилось.');
    grant.ready = true; this.sendLanVideo({type:'session',width:grant.width,height:grant.height}); this.lan.ready(); return {ok:true};
  }
  lanAck(args) {
    const grant = this.lanGrant;
    if (!grant || !this.currentCapture(args) || !grant.pending.has(args.sequence)) return {ok:false,stale:true};
    grant.bytes -= grant.pending.get(args.sequence); grant.pending.delete(args.sequence); return {ok:true};
  }

  captureStats(args) {
    if (!this.allowed() || !this.currentCapture(args) || this.session.status !== 'live') return {ok: false, stale: true};
    if (!dimension(args.width) || !dimension(args.height) ||
        args.fps !== null && (!Number.isFinite(args.fps) || args.fps < 0 || args.fps > 240)) throw Error('Недействительные показатели трансляции.');
    this.session.stats = {width: args.width, height: args.height, fps: args.fps, rttMs: this.session.data?.rttMs ?? null};
    // Measurements are not browser-tab mutations. The local media controller
    // renders them; state() still returns the latest values when opened again.
    return {ok: true};
  }

  androidAdapter() {
    if (!this.android) this.android = new AndroidPort({resourcesPath: this.resourcesPath,
      deviceStorePath: this.companionDirectory && path.join(this.companionDirectory, 'android-devices.json')});
    if (!this.androidBound) {
      this.androidBound = true;
      this.android.on('video', value => {
        const record = this.session;
        if (!this.allowed() || record?.adapter !== 'android-direct' || record.captureId !== value.captureId || this.androidGrant?.epoch !== this.epoch) return;
        if (value.type === 'frame') this.androidGrant.frameSeen = true;
        if (this.contents.isDestroyed() || this.contents.getURL() !== this.entry) return void this.invalidate('renderer-gone');
        if (this.videoRtc) {
          try { this.videoRtc.sendVideo({id: record.id, ...value}); }
          catch (error) { this.failAndroid(error, 'android-video-channel-failed', 'video'); }
        } else this.contents.send('mouse:port-video', {id: record.id, ...value});
      });
      this.android.on('stage', value => {
        if (this.session?.adapter !== 'android-direct' || this.session.captureId !== value.captureId ||
            this.session.status !== 'connecting' || !CONNECTION_STAGES.includes(value.stage)) return;
        this.session.connectionStage = value.stage; this.publish();
      });
      this.android.on('device', value => {
        if (this.session?.captureId !== value.captureId) return;
        this.session.sourceName = value.name || this.session.sourceName; this.session.title = this.session.sourceName; this.publish();
      });
      this.android.on('display', value => {
        if (!this.allowed() || this.session?.adapter !== 'android-direct' || this.session.captureId !== value.captureId) return;
        // scrcpy confirms transmission, not the physical panel state. Do not
        // advertise this requested setting as a hardware measurement.
        this.session.screenOff = value.screenOff === true;
        this.session.phoneDisplay = {requestedOff: value.screenOff === true, verified: false};
        this.publish();
      });
      this.android.on('ended', value => {
        if (this.session?.captureId !== value.captureId) return;
        if (value.failure || ['error', 'connect-failed'].includes(value.reason)) return void this.failAndroid(value);
        this.invalidate(value.reason);
      });
      this.android.on('fault', value => {
        if (!this.session || this.session.captureId !== value.captureId) return;
        this.failAndroid(value);
      });
    }
    return this.android;
  }

  async listDevices() {
    this.assertAllowed(); const ticket = this.epoch;
    const result = await this.androidAdapter().devices();
    if (ticket !== this.epoch || !this.allowed()) throw Error('Поиск Android отменён.');
    this.devices = new Map(result.devices.map(device => [device.id, device])); this.devicesAt = this.now();
    return result;
  }

  async wirelessAndroid(action, args) {
    this.assertAllowed();
    if (this.androidSetupBusy) throw Error('Дождитесь завершения подключения телефона.');
    if (typeof args.deviceId !== 'string' || !args.deviceId || args.deviceId.length > 200) throw Error('Выберите сохранённый или подключённый телефон.');
    if (action === 'setup') {
      const device = this.devices.get(args.deviceId);
      if (!device?.authorized || this.now() - this.devicesAt > SOURCE_TTL) throw Error('Обновите список и разрешите отладку на выбранном телефоне.');
    }
    // Changing an ADB transport while its scrcpy sockets are live would lose
    // display cleanup. Stop that owned session before changing the transport.
    this.invalidate('replaced');
    const ticket = this.epoch, adapter = this.androidAdapter();
    this.androidSetupBusy = true;
    try {
      const result = action === 'setup' ? await adapter.prepareWireless(args.deviceId)
        : action === 'reconnect' ? await adapter.reconnect(args.deviceId)
        : await adapter.forget(args.deviceId);
      if (ticket !== this.epoch || !this.allowed()) throw Error('Подключение телефона отменено.');
      if (Array.isArray(result.devices)) {
        this.devices = new Map(result.devices.map(device => [device.id, device])); this.devicesAt = this.now();
      }
      return result;
    } finally { this.androidSetupBusy = false; }
  }

  async androidDisplay(args) {
    const record = this.androidCapture(args, {input: true});
    if (typeof args.off !== 'boolean') throw Error('Выберите состояние дисплея телефона.');
    const result = await this.androidAdapter().displayPower({captureId: args.captureId, off: args.off});
    if (!this.currentCapture(args) || !this.allowed() || record.consents.input !== true) throw Error('Управление дисплеем отменено.');
    record.screenOff = args.off;
    record.phoneDisplay = {requestedOff: args.off, verified: false};
    this.publish(); return result;
  }

  iphoneAdapter() {
    if (!this.iphone) this.iphone = new IPhoneMirroring({platform: this.platform,
      openPath: target => this.e.shell.openPath(target), isAllowed: () => this.allowed()});
    return this.iphone;
  }

  async androidRtcOffer(args) {
    const record = this.androidCapture(args, {live: false}), grant = this.androidGrant;
    if (!grant || grant.epoch !== this.epoch || grant.started || this.videoRtc) throw Error('Видеоканал этого подключения уже подготовлен.');
    let rtc, fault = null;
    try {
      rtc = new ScrcpyWebRTC({id: record.id, captureId: record.captureId,
        command: (action, input) => this.command(action, input),
        isAllowed: () => this.allowed() && this.currentCapture(args) && this.videoRtc === rtc});
    } catch (error) {
      this.failAndroid(error, 'android-video-channel-failed', 'video');
      throw connectionError('video', {code: 'android-video-channel-failed'});
    }
    this.videoRtc = rtc;
    rtc.on('fault', () => {
      if (this.videoRtc !== rtc || !this.currentCapture(args)) return;
      fault = connectionError('video', {code: 'android-video-channel-failed'});
      this.failAndroid(null, 'android-video-channel-failed', 'video');
    });
    try {
      const offer = await rtc.offer();
      if (this.videoRtc !== rtc || !this.currentCapture(args) || !this.allowed()) throw Error('Подключение Android отменено.');
      record.videoTransport = 'webrtc-datachannel'; this.publish(); return offer;
    } catch (error) {
      const current = this.videoRtc === rtc && this.currentCapture(args);
      if (current) this.failAndroid(error, 'android-video-channel-failed', 'video');
      void rtc.close();
      if (fault) throw fault;
      if (!current) throw Object.assign(Error('Подключение Android отменено.'), {code: 'android-cancelled'});
      throw connectionError('video', {code: 'android-video-channel-failed'});
    }
  }

  async androidRtcAnswer(args) {
    this.androidCapture(args, {live: false});
    if (!this.videoRtc || this.videoRtc.captureId !== args.captureId) throw Error('Видеоканал Android уже изменился.');
    const rtc = this.videoRtc;
    try { return await rtc.answer(args.description); }
    catch (error) {
      if (this.videoRtc !== rtc || !this.currentCapture(args)) throw Object.assign(Error('Подключение Android отменено.'), {code: 'android-cancelled'});
      this.failAndroid(error, 'android-video-channel-failed', 'video');
      throw connectionError('video', {code: 'android-video-channel-failed'});
    }
  }

  selectAndroid(args) {
    this.assertAllowed();
    const device = this.devices.get(args.deviceId), quality = args.quality || 'balanced';
    if (!device?.authorized || this.now() - this.devicesAt > SOURCE_TTL || !Object.hasOwn(QUALITY, quality) || typeof args.allowInput !== 'boolean' || args.screenOff !== undefined && typeof args.screenOff !== 'boolean') throw Error('Обновите список и подтвердите подключение выбранного Android.');
    this.invalidate('replaced');
    const record = this.ensureSession(), captureId = this.uuid(), ticket = this.epoch;
    Object.assign(record, {captureId, adapter: 'android-direct', deviceId: device.id, sourceName: device.name, title: device.name,
      transport: ['usb', 'wifi', 'emulator'].includes(device.transport) ? device.transport : null,
      status: 'connecting', message: '', failure: null, connectionStage: 'preparing', quality, capabilities: {...ANDROID_CAPABILITIES, ai: typeof this.sendToAI === 'function'},
      videoTransport: 'local-ipc',
      screenOff: args.allowInput && args.screenOff !== false, phoneDisplay: {requestedOff: args.allowInput && args.screenOff !== false, verified: false},
      consents: {input: args.allowInput, clipboard: false, notifications: false, calls: false, autoLinks: false}, events: [], notificationCount: 0,
      stats: {fps: null, width: null, height: null, rttMs: null}});
    this.androidGrant = {captureId, epoch: ticket, started: false, frameSeen: false, transportReady: false, rendered: null};
    this.deadline = this.setTimer(() => {
      if (ticket !== this.epoch || this.session?.captureId !== captureId || this.session.status !== 'connecting') return;
      this.failAndroid(null, 'android-startup-timeout');
    }, ANDROID_CONNECT_TTL);
    this.deadline?.unref?.(); this.publish();
    return {session: structuredClone(record), captureId};
  }

  androidCapture(args, {live = true, input = false} = {}) {
    this.assertAllowed();
    if (!this.currentCapture(args) || this.session.adapter !== 'android-direct' || live && this.session.status !== 'live' || input && this.session.consents?.input !== true) throw Error('Для действия нужен текущий подключённый Android и разрешение управления.');
    return this.session;
  }

  async connectAndroid(args) {
    const record = this.androidCapture(args, {live: false}), grant = this.androidGrant;
    if (!grant || grant.epoch !== this.epoch || grant.started) throw Error('Подключение Android уже изменилось.');
    grant.started = true;
    // The public request is settled by the owned first-frame deadline, failure,
    // cancellation or finishAndroidStartup, even if an OS operation hangs.
    const completion = new Promise((resolve, reject) => { this.androidStartup = {grant, resolve, reject}; });
    void (async () => {
      try {
        if (this.videoRtc) {
          try { await this.videoRtc.waitReady(); }
          catch { throw connectionError('video', {code: 'android-video-channel-failed'}); }
        }
        if (!this.currentCapture(args) || this.androidGrant !== grant || !this.allowed()) return;
        await this.androidAdapter().connectDevice({deviceId: record.deviceId, captureId: record.captureId, quality: record.quality, screenOff: record.screenOff});
        if (!this.currentCapture(args) || this.androidGrant !== grant || !this.allowed()) return;
        grant.transportReady = true;
        record.connectionStage = 'first-frame';
        if (!this.finishAndroidStartup()) this.publish();
      } catch (error) {
        if (this.currentCapture(args) && this.androidGrant === grant) this.failAndroid(error);
      }
    })();
    return completion;
  }

  consent(args) {
    if (this.session?.adapter === 'android-lan') {
      if (!this.currentCapture(args) || args.name !== 'input' || typeof args.enabled !== 'boolean') throw Error('Недопустимое разрешение Порта.');
      const control = this.session.phoneControl;
      if (args.enabled && (!control?.available || !control.consent || control.locked)) throw Error('Сначала разрешите управление в Port на разблокированном телефоне.');
      this.lanInputAllowed = args.enabled;
      if (!args.enabled) this.lan?.companion.cancelInputs('Управление выключено в Mouse.',true);
      this.syncLanControl(); return this.publish();
    }
    const record = this.androidCapture(args);
    if (!['input', 'clipboard', 'autoLinks'].includes(args.name) || typeof args.enabled !== 'boolean') throw Error('Недопустимое разрешение Порта.');
    record.consents[args.name] = args.enabled;
    if (args.name === 'input' && !args.enabled && this.android?.session) {
      this.android._cancelTouch(this.android.session);
      this.android._cancelKeys?.(this.android.session);
    }
    return this.publish();
  }

  async phoneClipboard(args) {
    const record = this.androidCapture(args);
    if (!record.consents.clipboard) throw Error('Сначала разрешите обмен буфером в этом подключении.');
    const ticket = this.epoch;
    if (args.direction === 'to-phone') {
      const text = this.e.clipboard.readText();
      return this.android.clipboard({captureId: record.captureId, direction: 'write', text, paste: false});
    }
    if (args.direction === 'from-phone') {
      const result = await this.android.clipboard({captureId: record.captureId, direction: 'read', copySelection: args.selection === true});
      if (ticket !== this.epoch || !this.currentCapture(args) || !record.consents.clipboard || !this.allowed()) throw Error('Обмен буфером отменён.');
      this.e.clipboard.writeText(result.text); return {copied: true, bytes: Buffer.byteLength(result.text)};
    }
    throw Error('Недопустимое направление буфера.');
  }

  async phoneSelectionAI(args) {
    const record = this.androidCapture(args, {input: true});
    if (!record.consents.clipboard || typeof this.sendToAI !== 'function') throw Error('Разрешите обмен буфером и выберите доступный ИИ-сайт.');
    const ticket = this.epoch;
    const value = await this.android.clipboard({captureId: record.captureId, direction: 'read', copySelection: true});
    if (ticket !== this.epoch || !this.currentCapture(args) || !this.allowed() || !record.consents.clipboard) throw Error('Передача текста отменена.');
    if (!value.text.trim()) throw Error('Телефон не предоставил выделенный текст.');
    await this.sendToAI({text: value.text, site: args.site}); return {draftOpened: true};
  }

  companionAdapter() {
    if (!this.companion) this.companion = new PortCompanion();
    if (!this.companionBound) {
      this.companionBound = true;
      const owned = () => this.allowed() && this.session?.adapter === 'android-direct' && this.session.captureId === this.companionCaptureId;
      this.companion.on('change', value => {
        if (!owned()) return;
        const record = this.session;
        record.companion = value;
        record.capabilities.notifications = value.status === 'ready' && value.capabilities.notifications;
        record.capabilities.calls = value.status === 'ready' && value.capabilities.calls;
        record.consents.notifications = value.consents.notifications;
        record.consents.calls = value.consents.calls;
        if (!value.consents.notifications) { this.notifications.clear(); this.unread.clear(); record.events = []; }
        if (!value.consents.calls) record.call = null;
        if (value.status !== 'ready' || !value.capabilities.dataChannel) {
          this.rtcSession = null; record.data = {connected: false, rttMs: null}; record.capabilities.files = false;
          if (this.portFiles) { const files = this.portFiles; this.portFiles = null; void files.close().catch(() => {}); }
        }
        this.refreshEventCount(); this.publish();
      });
      this.companion.on('event', value => {
        if (!owned() || this.companion.state().status !== 'ready') return;
        if (value.type === 'notification') {
          if (!this.session.consents.notifications) return;
          if (value.event === 'removed') { this.notifications.delete(value.key); this.unread.delete(value.key); }
          else {
            this.notifications.delete(value.key); this.notifications.set(value.key, value);
            if (!value.initial) this.unread.add(value.key);
            while (this.notifications.size > 100) { const key = this.notifications.keys().next().value; this.notifications.delete(key); this.unread.delete(key); }
          }
          this.session.events = [...this.notifications.values()].reverse();
        } else if (value.type === 'call') {
          if (!this.session.consents.calls) return;
          this.session.call = value;
        }
        this.refreshEventCount(); this.publish();
      });
      this.companion.on('signal', signal => {
        if (!owned() || signal.session !== this.rtcSession || signal.kind === 'offer') return;
        this.emitPortEvent({type: 'companion-signal', signal});
      });
    }
    return this.companion;
  }

  refreshEventCount() { if (this.session) this.session.notificationCount = this.unread.size + (this.session.call?.state === 'ringing' ? 1 : 0); }
  emitPortEvent(value) {
    if (!this.allowed() || !this.session?.captureId || this.contents.isDestroyed() || this.contents.getURL() !== this.entry) return;
    this.contents.send('mouse:port-event', {id: this.session.id, captureId: this.session.captureId, ...value});
  }
  async installPhoneCompanion(args) {
    this.androidCapture(args); if (this.installBusy) throw Error('Дождитесь установки компаньона.');
    const ticket = this.epoch, controller = new AbortController(); this.installAbort = controller; this.installBusy = true;
    try {
      return await installCompanion({resourcesPath: this.resourcesPath, directory: this.companionDirectory, sign: this.signCompanion,
        android: this.androidAdapter(), captureId: args.captureId, signal: controller.signal,
        isAllowed: () => this.allowed() && ticket === this.epoch && this.currentCapture(args)});
    } finally { if (this.installAbort === controller) this.installAbort = null; this.installBusy = false; }
  }
  async startCompanion(args) {
    this.androidCapture(args); this.companionCaptureId = args.captureId;
    const companion = this.companionAdapter(), work = companion.start(this.androidAdapter().companionBridge(args.captureId)), owned = companion.active;
    await work;
    if (!this.currentCapture(args) || !this.allowed()) { if (companion.active === owned) companion.stop('cancelled'); throw Error('Подключение компаньона отменено.'); }
    return this.publish();
  }
  companionConsent(args) {
    this.androidCapture(args);
    if (this.companionCaptureId !== args.captureId || typeof args.notifications !== 'boolean' || typeof args.calls !== 'boolean') throw Error('Недопустимое разрешение компаньона.');
    this.session.requestedConsents = {notifications: args.notifications, calls: args.calls};
    this.companionAdapter().consent(this.session.requestedConsents); return this.publish();
  }
  companionSignal(args) {
    this.androidCapture(args);
    if (this.companionCaptureId !== args.captureId || this.companionAdapter().state().status !== 'ready') throw Error('Компаньон не подтверждён.');
    const signal = args.signal;
    if (signal?.kind === 'offer') {
      if (this.rtcSession && this.rtcSession !== signal.session) throw Error('Прямой канал уже открыт.');
      const result = this.companion.signal(signal); this.rtcSession = signal.session; return result;
    }
    if (!this.rtcSession || signal?.session !== this.rtcSession || !['candidate', 'close'].includes(signal.kind)) throw Error('Сигнал относится к другому каналу.');
    const result = this.companion.signal(signal);
    if (signal.kind === 'close') this.dataState({...args, session: this.rtcSession, connected: false});
    return result;
  }
  dataState(args) {
    this.androidCapture(args);
    if (!this.rtcSession || args.session !== this.rtcSession || typeof args.connected !== 'boolean' || this.companionAdapter().state().status !== 'ready') throw Error('Прямой канал уже изменился.');
    if (args.connected && (!['host', 'srflx', 'prflx'].includes(args.localCandidate) || !['host', 'srflx', 'prflx'].includes(args.remoteCandidate))) throw Error('Не подтверждён прямой путь передачи.');
    if (args.rttMs != null && (!Number.isFinite(args.rttMs) || args.rttMs < 0 || args.rttMs > 60000)) throw Error('Недопустимое измерение RTT.');
    this.session.data = {connected: args.connected, rttMs: args.connected ? args.rttMs ?? null : null};
    this.session.stats.rttMs = this.session.data.rttMs;
    this.session.capabilities.files = args.connected;
    if (!args.connected) { this.rtcSession = null; if (this.portFiles) { const files = this.portFiles; this.portFiles = null; void files.close().catch(() => {}); } }
    this.publish(); return {ok: true};
  }
  async fileCommand(args) {
    this.androidCapture(args);
    const companion = this.companionAdapter().state();
    if (!this.session.data?.connected || companion.status !== 'ready' || !companion.capabilities.dataChannel || !this.companionDirectory) throw Error('Сначала откройте прямой канал данных с компаньоном.');
    if (!this.portFiles) {
      const captureId = this.session.captureId, rtc = this.rtcSession, peer = companion.peerDeviceId;
      this.portFiles = new PortFiles({directory: path.join(this.companionDirectory, 'transfers', this.uuid()), electron: this.e, win: this.win,
        peerDeviceId: peer, isAllowed: () => this.allowed() && this.session?.captureId === captureId && this.rtcSession === rtc && this.session.data?.connected && this.companion?.state().peerDeviceId === peer});
    }
    return this.portFiles.command(args.action, args.payload);
  }
  async acceptPhoneText(args) {
    const record = this.androidCapture(args);
    if (!record.data?.connected || args.session !== this.rtcSession || this.companion?.state().status !== 'ready' || typeof args.text !== 'string' || Buffer.byteLength(args.text) > 65536 || args.text.includes('\0')) throw Error('Недопустимый текст телефона.');
    if (args.kind === 'clipboard') {
      if (!record.consents.clipboard) throw Error('Обмен буфером не разрешён.'); this.e.clipboard.writeText(args.text); return {copied: true};
    }
    if (args.kind === 'url') {
      if (args.confirmed !== true && !record.consents.autoLinks || typeof this.openLink !== 'function') throw Error('Подтвердите открытие ссылки.');
      await this.openLink(safeURL(args.text)); return {requested: true};
    }
    if (args.kind === 'selection' && args.confirmed === true && typeof this.sendToAI === 'function') {
      await this.sendToAI({text: args.text, site: args.site}); return {draftOpened: true};
    }
    throw Error('Подтвердите действие с текстом телефона.');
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
      case 'lan-start': this.invalidate('replaced'); await this.lanAdapter().start(); return this.publish();
      case 'lan-stop': if (this.session?.adapter === 'android-lan' && this.session.captureId) return this.invalidate('disconnected'); this.lanGrant = null; this.lan?.stop(); return this.publish();
      case 'lan-approve': this.lanAdapter().approve(args.sas); return this.publish();
      case 'lan-video-ready': return this.lanVideoReady(args);
      case 'lan-input': return this.lanInput(args);
      case 'lan-resume': return this.lanResume(args);
      case 'lan-cancel-input':
        if (!this.currentCapture(args) || this.session.adapter !== 'android-lan') return {ok:false,stale:true};
        this.lan?.companion.cancelInputs('Действие на телефоне отменено.',true); return {ok:true};
      case 'iphone-status': return this.iphoneAdapter().preflight();
      case 'iphone-mirroring': return this.iphoneAdapter().open();
      case 'sources': return this.listSources();
      case 'select-source': return this.selectSource(args.sourceId);
      case 'capture-started': return this.captureStarted(args);
      case 'capture-stats': return this.captureStats(args);
      case 'android-devices': return this.listDevices();
      case 'android-wireless-setup': return this.wirelessAndroid('setup', args);
      case 'android-reconnect': return this.wirelessAndroid('reconnect', args);
      case 'android-forget': return this.wirelessAndroid('forget', args);
      case 'android-select': return this.selectAndroid(args);
      case 'android-rtc-offer': return this.androidRtcOffer(args);
      case 'android-rtc-answer': return this.androidRtcAnswer(args);
      case 'android-connect': return this.connectAndroid(args);
      case 'android-display': return this.androidDisplay(args);
      case 'android-frame-ack':
        if (this.session?.adapter === 'android-lan') return this.lanAck(args);
        if (!this.currentCapture(args) || this.session.adapter !== 'android-direct') return {ok: false, stale: true};
        return {ok: this.androidAdapter().ack(args)};
      case 'android-input': this.androidCapture(args, {input: true}); return this.androidAdapter().input(args);
      case 'android-type':
        this.androidCapture(args, {input: true});
        return this.androidAdapter().input({captureId: args.captureId, sequence: args.sequence, kind: 'unicode', text: args.text});
      case 'android-paste':
        this.androidCapture(args, {input: true});
        if (!this.session.consents.clipboard) throw Error('Разрешите обмен буфером для вставки текста.');
        return this.androidAdapter().clipboard({captureId: args.captureId, direction: 'write', text: args.text, paste: true});
      case 'consent': return this.consent(args);
      case 'clipboard': return this.phoneClipboard(args);
      case 'phone-link': this.androidCapture(args); return this.androidAdapter().openURL({captureId: args.captureId, url: safeURL(args.url)});
      case 'selection-ai': return this.phoneSelectionAI(args);
      case 'companion-install': return this.installPhoneCompanion(args);
      case 'companion-start': return this.startCompanion(args);
      case 'companion-approve':
        this.androidCapture(args); if (this.companionCaptureId !== args.captureId) throw Error('Код относится к другому телефону.');
        this.companionAdapter().approve(args.sas); return this.publish();
      case 'companion-stop': this.androidCapture(args); this.companion?.stop('user'); return this.publish();
      case 'companion-consent': return this.companionConsent(args);
      case 'companion-signal': return this.companionSignal(args);
      case 'data-state': return this.dataState(args);
      case 'file-native': return this.fileCommand(args);
      case 'accept-text': return this.acceptPhoneText(args);
      case 'events-read': this.androidCapture(args); this.unread.clear(); this.refreshEventCount(); return this.publish();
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
    void this.android?.dispose().catch(() => {});
    this.companion?.dispose();
    this.lan?.dispose();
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

module.exports = {PortService, CAPABILITIES, ANDROID_CAPABILITIES, capturePermission, SOURCE_TTL, GRANT_TTL, FIRST_FRAME_TTL, ANDROID_CONNECT_TTL};
