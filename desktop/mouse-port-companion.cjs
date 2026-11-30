'use strict';

// The companion is authenticated by an ephemeral ECDH SAS confirmed on BOTH
// screens. ADB authorization or a loopback port alone is not app identity.
const {EventEmitter} = require('node:events');
const {createConnection} = require('node:net');
const {createECDH, createHash, createHmac, hkdfSync, createCipheriv, createDecipheriv, randomBytes} = require('node:crypto');
const {controlState,screenState,displayState,inputResult,inputCommand} = require('./mouse-port-input.cjs');
const PROTOCOL = 'mouse-port-companion-v1', TTL = 120000, MAX_LINE = 262144;
const utf8 = new TextDecoder('utf-8', {fatal: true});
const HEX32 = /^[a-f0-9]{32}$/, HEX64 = /^[a-f0-9]{64}$/;
const need = (value, message = 'Недопустимое сообщение компаньона.') => { if (!value) throw Error(message); };
const shape = (v, keys) => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === keys.length && keys.every(key => Object.hasOwn(v, key));
function b64(value, min, max = min) {
  need(typeof value === 'string' && value.length <= Math.ceil(max * 4 / 3) && /^[A-Za-z0-9_-]+$/.test(value));
  const result = Buffer.from(value, 'base64url'); need(result.length >= min && result.length <= max && result.toString('base64url') === value); return result;
}
function keys(own, macNonce, phoneNonce, phonePublicKey) {
  need(phonePublicKey.length === 65 && phonePublicKey[0] === 4);
  const secret = own.computeSecret(phonePublicKey);
  try {
    const salt = createHash('sha256').update(PROTOCOL).update(Buffer.from([0])).update(macNonce).update(phoneNonce).digest();
    return Buffer.from(hkdfSync('sha256', secret, salt, Buffer.from(PROTOCOL + ':keys'), 64));
  } finally { secret.fill(0); }
}
function sas(material) { return String(createHmac('sha256', material).update(PROTOCOL + ':sas').digest().readUInt32BE(0) % 1000000).padStart(6, '0'); }
function nonce(direction, sequence) { const value = Buffer.alloc(12); value.write(direction === 'c2s' ? 'MPC1' : 'MPC2'); value.writeBigUInt64BE(BigInt(sequence), 4); return value; }
function seal(key, direction, sequence, value) {
  const plaintext = Buffer.from(JSON.stringify(value)); need(plaintext.length <= 190000);
  try {
    const cipher = createCipheriv('aes-256-gcm', key, nonce(direction, sequence)); cipher.setAAD(Buffer.from(PROTOCOL + ':' + direction + ':' + sequence));
    return {v: 1, seq: sequence, data: Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]).toString('base64url')};
  } finally { plaintext.fill(0); }
}
function unseal(key, direction, sequence, value) {
  need(shape(value, ['v', 'seq', 'data']) && value.v === 1 && value.seq === sequence);
  const data = b64(value.data, 17, 190016), decipher = createDecipheriv('aes-256-gcm', key, nonce(direction, sequence));
  decipher.setAAD(Buffer.from(PROTOCOL + ':' + direction + ':' + sequence)); decipher.setAuthTag(data.subarray(-16));
  let plain;
  try { plain = Buffer.concat([decipher.update(data.subarray(0, -16)), decipher.final()]); return JSON.parse(utf8.decode(plain)); }
  finally { plain?.fill(0); data.fill(0); }
}
function rtcMessage(value) {
  need(value && value.type === 'rtc' && HEX32.test(value.session) && ['offer', 'answer', 'candidate', 'close'].includes(value.kind));
  if (value.kind === 'offer' || value.kind === 'answer') {
    need(shape(value, ['type', 'session', 'kind', 'sdp']) && typeof value.sdp === 'string' && value.sdp.length > 0 && value.sdp.length <= 65536);
    return {...value};
  }
  if (value.kind === 'close') { need(shape(value, ['type', 'session', 'kind'])); return {...value}; }
  need(shape(value, ['type', 'session', 'kind', 'candidate']));
  const c = value.candidate;
  need(c && typeof c === 'object' && !Array.isArray(c) && Object.keys(c).every(key => ['candidate', 'sdpMid', 'sdpMLineIndex', 'usernameFragment'].includes(key)));
  need(typeof c.candidate === 'string' && c.candidate.length <= 8192);
  need(c.sdpMid == null || typeof c.sdpMid === 'string' && c.sdpMid.length <= 256);
  need(c.usernameFragment == null || typeof c.usernameFragment === 'string' && c.usernameFragment.length <= 256);
  need(c.sdpMLineIndex == null || Number.isInteger(c.sdpMLineIndex) && c.sdpMLineIndex >= 0 && c.sdpMLineIndex <= 128);
  return {type: 'rtc', session: value.session, kind: value.kind, candidate: {...c}};
}
function capabilities(value) {
  need(shape(value, ['notifications', 'calls', 'dataChannel']) && Object.values(value).every(v => typeof v === 'boolean'));
  return {...value};
}
function consents(value) { need(shape(value, ['notifications', 'calls']) && Object.values(value).every(v => typeof v === 'boolean')); return {...value}; }
function eventMessage(value) {
  need(value && Number.isSafeInteger(value.at) && value.at >= 0);
  if (value.type === 'call') { need(shape(value, ['type', 'state', 'subscription', 'at']) && ['idle', 'ringing', 'offhook'].includes(value.state) && value.subscription === 'default'); return {...value}; }
  need(value.type === 'notification' && ['posted', 'removed'].includes(value.event) && HEX64.test(value.key));
  if (value.event === 'removed') { need(shape(value, ['type', 'event', 'key', 'at'])); return {...value}; }
  const required = ['type', 'event', 'key', 'package', 'app', 'title', 'text', 'category', 'ongoing', 'at'];
  need(shape(value, value.initial === undefined ? required : [...required, 'initial']) && typeof value.ongoing === 'boolean' && (value.initial === undefined || value.initial === true));
  for (const [field, limit] of [['package', 200], ['app', 80], ['title', 160], ['text', 500], ['category', 32]]) need(typeof value[field] === 'string' && value[field].length <= limit);
  need(/^[A-Za-z0-9_.]+$/.test(value.package));
  return {...value, app: value.app.replace(/[\x00-\x1f\x7f]/g, ''), title: value.title.replace(/[\x00-\x1f\x7f]/g, ''), text: value.text.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '')};
}

class PortCompanion extends EventEmitter {
  constructor({connect = createConnection, random = randomBytes, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout} = {}) {
    super(); Object.assign(this, {dial: connect, random, now, setTimer, clearTimer}); this.active = null; this.generation = 0; this.disposed = false; this.inputRequests = new Map();
    this.value = {status: 'idle', sas: null, expiresAt: 0, capabilities: {notifications: false, calls: false, dataChannel: false}, consents: {notifications: false, calls: false}, peerDeviceId: null, message: ''};
  }
  state() { return structuredClone(this.value); }
  publish() { this.emit('change', this.state()); return this.state(); }
  current(s) { return !this.disposed && this.active === s && !s.stopped; }
  require(s) { need(this.current(s), 'Подключение компаньона уже изменилось.'); }
  accept(socket) {
    need(!this.disposed && socket && !socket.destroyed);
    this.stop('replaced');
    const s = {lan: true, generation: ++this.generation, stopped: false, socket, buffer: Buffer.alloc(0), out: 0, incoming: 0,
      keys: null, own: createECDH('prime256v1'), nonce: this.random(32), localApproved: false, remoteApproved: false, requested: {notifications: false, calls: false}};
    s.own.generateKeys(); this.active = s;
    this.value = {status: 'connecting', sas: null, expiresAt: this.now() + TTL, capabilities: {notifications: false, calls: false, dataChannel: false}, consents: {notifications: false, calls: false}, peerDeviceId: null, message: ''};
    s.timer = this.setTimer(() => { if (this.current(s)) this.failure(s, Error('Срок подтверждения телефона истёк.')); }, TTL); s.timer?.unref?.();
    socket.on('data', data => { try { this.receive(s, data); } catch { this.failure(s, Error('Телефон не прошёл проверку защищённого канала.')); } });
    socket.on('error', () => this.failure(s, Error('Связь с телефоном прервана.')));
    socket.on('close', () => { if (this.current(s)) this.failure(s, Error('Телефон отключён.')); });
    this.publish(); this.write(s, {v: 1, type: 'hello', nonce: s.nonce.toString('base64url'), publicKey: s.own.getPublicKey().toString('base64url'), label: 'Mouse'});
    socket.resume(); return this.state();
  }
  screenReady() { const s = this.active; this.require(s); need(s.lan && this.value.status === 'ready'); this.send(s, {type: 'screen-ready'}); }
  screenResume() { const s = this.active; this.require(s); need(s.lan && this.value.status === 'ready'); this.send(s,{type:'screen-resume'}); return {requested:true}; }
  screenPause() { const s = this.active; this.require(s); need(s.lan && this.value.status === 'ready'); this.cancelInputs(); this.send(s,{type:'screen-stop'}); }
  input(command) {
    const s = this.active; this.require(s);
    need(s.lan && this.value.status === 'ready' && this.value.control?.enabled === true, 'Разрешите управление Port на разблокированном телефоне.');
    const clean = inputCommand(command);
    need(this.inputRequests.size < 16, 'Телефон завершает предыдущие действия.');
    const id = this.random(16).toString('hex'); need(!this.inputRequests.has(id));
    return new Promise((resolve,reject) => {
      const timer = this.setTimer(() => { this.inputRequests.delete(id); reject(Error('Телефон не подтвердил выполнение действия.')); },6500); timer?.unref?.();
      this.inputRequests.set(id,{resolve,reject,timer,session:s});
      try { this.send(s,{type:'input',id,...clean}); }
      catch (error) { this.clearTimer(timer); this.inputRequests.delete(id); reject(error); }
    });
  }
  cancelInputs(message = 'Управление телефоном приостановлено.', notifyPhone = false) {
    if (notifyPhone && this.active?.lan && this.value.status === 'ready') { try { this.send(this.active,{type:'input-cancel'}); } catch {} }
    for (const request of this.inputRequests.values()) { this.clearTimer(request.timer); request.reject(Error(message)); }
    this.inputRequests.clear();
  }
  async start(bridge) {
    need(!this.disposed && bridge && ['launch', 'forward', 'removeForward'].every(key => typeof bridge[key] === 'function'));
    this.stop('replaced');
    const s = {bridge, generation: ++this.generation, stopped: false, port: null, socket: null, buffer: Buffer.alloc(0), out: 0, incoming: 0,
      keys: null, own: createECDH('prime256v1'), nonce: this.random(32), localApproved: false, remoteApproved: false, requested: {notifications: false, calls: false}};
    s.own.generateKeys(); this.active = s;
    this.value = {status: 'connecting', sas: null, expiresAt: this.now() + TTL, capabilities: {notifications: false, calls: false, dataChannel: false}, consents: {notifications: false, calls: false}, peerDeviceId: null, message: ''};
    s.timer = this.setTimer(() => { if (this.current(s)) this.failure(s, Error('Срок подтверждения компаньона истёк.')); }, TTL); s.timer?.unref?.(); this.publish();
    try {
      this.require(s);
      await bridge.launch(); this.require(s);
      const port = await bridge.forward();
      need(Number.isInteger(port) && port > 0 && port <= 65535);
      if (!this.current(s)) { await bridge.removeForward(port).catch(() => {}); throw Error('Подключение компаньона отменено.'); }
      s.port = port;
      const socket = await this.connectSocket(s);
      if (!this.current(s)) { socket.destroy(); throw Error('Подключение компаньона отменено.'); }
      s.socket = socket;
      s.socket.on('data', data => { try { this.receive(s, data); } catch { this.failure(s, Error('Компаньон не прошёл проверку защищённого канала.')); } });
      s.socket.on('error', () => this.failure(s, Error('Связь с компаньоном прервана.')));
      s.socket.on('close', () => { if (this.current(s)) this.failure(s, Error('Компаньон отключён.')); });
      this.write(s, {v: 1, type: 'hello', nonce: s.nonce.toString('base64url'), publicKey: s.own.getPublicKey().toString('base64url'), label: 'Mouse'});
      s.socket.resume(); return this.state();
    } catch (error) { if (this.current(s)) this.failure(s, error); throw error; }
  }
  async connectSocket(s) {
    const deadline = this.now() + 10000;
    while (this.current(s) && this.now() < deadline) {
      try {
        return await new Promise((resolve, reject) => {
          let socket, finished = false;
          const timer = this.setTimer(() => done(Error('Компаньон не ответил.')), 1000);
          const done = error => { if (finished) return; finished = true; this.clearTimer(timer); if (s.connectCancel === cancel) s.connectCancel = null; if (error) { socket?.destroy(); reject(error); } else { socket.pause(); resolve(socket); } };
          const cancel = () => done(Error('Подключение отменено.')); s.connectCancel = cancel;
          try { socket = this.dial({host: '127.0.0.1', port: s.port}); socket.on('error', () => done(Error('Компаньон ещё не готов.'))); socket.once('close', () => done(Error('Компаньон ещё не готов.'))); socket.once('connect', () => done()); }
          catch { done(Error('Компаньон недоступен.')); }
        });
      } catch (error) { this.require(s); if (this.now() >= deadline) throw error; }
      await new Promise(resolve => this.setTimer(resolve, 150));
    }
    throw Error('Не удалось открыть компаньон на телефоне.');
  }
  write(s, value) {
    this.require(s); const line = Buffer.from(JSON.stringify(value) + '\n'); need(line.length <= MAX_LINE && s.socket && !s.socket.destroyed && s.socket.writableLength + line.length <= 1048576, 'Компаньон не успевает принимать данные.'); s.socket.write(line);
  }
  send(s, value) {
    this.require(s); need(s.keys && s.out < Number.MAX_SAFE_INTEGER, 'Защищённый канал ещё не готов.');
    this.write(s, seal(s.keys.subarray(0, 32), 'c2s', ++s.out, value));
  }
  receive(s, data) {
    this.require(s); need(this.value.status === 'ready' || this.now() <= this.value.expiresAt);
    need(s.buffer.length + data.length <= MAX_LINE * 2); s.buffer = Buffer.concat([s.buffer, data]);
    for (;;) {
      const end = s.buffer.indexOf(10); if (end < 0) { need(s.buffer.length <= MAX_LINE); return; }
      need(end > 0 && end <= MAX_LINE); const raw = s.buffer.subarray(0, end); s.buffer = s.buffer.subarray(end + 1);
      const value = JSON.parse(utf8.decode(raw));
      if (!s.keys) {
        need(shape(value, ['v', 'type', 'nonce', 'publicKey', 'label']) && value.v === 1 && value.type === 'hello' && value.label === 'Port' && end <= 8192);
        const remoteNonce = b64(value.nonce, 32), publicKey = b64(value.publicKey, 65);
        s.keys = keys(s.own, s.nonce, remoteNonce, publicKey); s.own = null;
        this.value.sas = sas(s.keys); this.value.peerDeviceId = createHash('sha256').update(s.nonce).update(remoteNonce).digest('hex').slice(0, 32);
        s.nonce.fill(0); remoteNonce.fill(0); this.value.status = 'verify'; this.publish();
      } else {
        need(s.incoming < Number.MAX_SAFE_INTEGER); const payload = unseal(s.keys.subarray(32), 's2c', ++s.incoming, value); this.payload(s, payload);
      }
      if (!this.current(s)) return;
    }
  }
  payload(s, value) {
    need(value && typeof value === 'object' && !Array.isArray(value));
    if (value.type === 'reject') { need(shape(value, ['type'])); this.stop('rejected'); return; }
    if (value.type === 'approve') {
      need(shape(value, ['type']) && !s.remoteApproved && this.value.status !== 'ready'); s.remoteApproved = true;
      this.value.status = s.localApproved ? 'awaiting-phone' : 'verify'; this.publish(); return;
    }
    need(s.localApproved && s.remoteApproved, 'Оба экрана должны подтвердить код.');
    if (value.type === 'ready' || value.type === 'capabilities') {
      need(shape(value, ['type', 'capabilities', 'consents', 'version']) && value.version === 1);
      need(value.type === 'ready' ? this.value.status !== 'ready' : this.value.status === 'ready');
      const caps = capabilities(value.capabilities), consent = consents(value.consents);
      if (value.type === 'ready') need(!consent.notifications && !consent.calls);
      // An earlier phone permission response can arrive after Mac opt-out.
      // Never resurrect consent from that response or disconnect the video.
      for (const kind of ['notifications', 'calls']) consent[kind] = consent[kind] && s.requested[kind] && caps[kind];
      this.value.capabilities = caps; this.value.consents = consent; this.value.status = 'ready'; this.value.sas = null; this.value.expiresAt = 0; this.clearTimer(s.timer); this.publish(); return;
    }
    need(this.value.status === 'ready');
    if (s.lan && value.type === 'control-state') {
      const state = controlState(value); this.value.control = state;
      if (!state.enabled) this.cancelInputs();
      this.emit('control',state); this.publish(); return;
    }
    if (s.lan && value.type === 'screen-state') {
      const state = screenState(value); this.value.screen = state;
      if (state.state !== 'streaming') { this.cancelInputs(); if (this.value.control) this.value.control.enabled = false; }
      this.emit('screen-state',state); this.publish(); return;
    }
    if (s.lan && value.type === 'display-state') {
      const state = displayState(value); this.value.display = state;
      this.emit('display-state',state); this.publish(); return;
    }
    if (s.lan && value.type === 'input-result') {
      const result = inputResult(value), pending = this.inputRequests.get(result.id);
      // A callback for an explicitly revoked or timed-out request is harmless.
      // It cannot grant input or satisfy a newer request with another nonce.
      if (pending?.session === s) { this.clearTimer(pending.timer); this.inputRequests.delete(result.id); pending.resolve(result); }
      return;
    }
    if (s.lan && ['screen-config', 'screen-frame', 'screen-stop'].includes(value.type)) {
      if (value.type !== 'screen-frame') this.cancelInputs();
      if (value.type === 'screen-stop' && this.value.control) this.value.control = {...this.value.control,enabled:false,screenReady:false};
      this.emit('screen', value); return;
    }
    if (value.type === 'notification' || value.type === 'call') {
      const kind = value.type === 'notification' ? 'notifications' : 'calls', event = eventMessage(value);
      if (s.requested[kind] && this.value.capabilities[kind] && this.value.consents[kind]) this.emit('event', event);
      return;
    }
    if (value.type === 'rtc') { need(this.value.capabilities.dataChannel); this.emit('signal', rtcMessage(value)); return; }
    throw Error('Неизвестное сообщение компаньона.');
  }
  approve(value) {
    const s = this.active; this.require(s); need(this.value.status === 'verify' && value === this.value.sas && !s.localApproved && this.now() <= this.value.expiresAt, 'Код подтверждения уже изменился.');
    s.localApproved = true; this.send(s, {type: 'approve'}); this.value.status = 'awaiting-phone'; return this.publish();
  }
  consent(value) {
    const s = this.active; this.require(s); need(this.value.status === 'ready'); const requested = consents(value);
    s.requested = requested;
    for (const key of ['notifications', 'calls']) if (!requested[key]) this.value.consents[key] = false;
    this.send(s, {type: 'consent', ...requested}); return this.publish();
  }
  signal(value) { const s = this.active; this.require(s); need(this.value.status === 'ready' && this.value.capabilities.dataChannel); this.send(s, rtcMessage(value)); return {sent: true}; }
  failure(s, error) { if (!this.current(s)) return; this.stop('error'); this.value.status = 'error'; this.value.message = String(error.message || 'Компаньон отключён.').slice(0, 500); this.publish(); }
  stop(reason = 'user') {
    this.cancelInputs('Подключение телефона закрыто.');
    const s = this.active; this.active = null; this.generation++;
    if (s) {
      s.stopped = true; this.clearTimer(s.timer); s.connectCancel?.(); s.socket?.destroy(); s.buffer.fill(0); s.buffer = Buffer.alloc(0); s.keys?.fill(0); s.keys = null; s.nonce.fill(0); s.own = null;
      if (s.port) void s.bridge.removeForward(s.port).catch(() => {});
    }
    this.value = {status: 'stopped', sas: null, expiresAt: 0, capabilities: {notifications: false, calls: false, dataChannel: false}, consents: {notifications: false, calls: false}, peerDeviceId: null, message: reason === 'rejected' ? 'Подтверждение отклонено.' : ''};
    return this.publish();
  }
  dispose() { if (this.disposed) return; this.stop('disposed'); this.disposed = true; this.removeAllListeners(); }
}
module.exports = {PortCompanion, rtcMessage, eventMessage, keys, sas, seal, unseal, TTL, MAX_LINE};
