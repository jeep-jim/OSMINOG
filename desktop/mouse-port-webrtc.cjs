'use strict';

const {EventEmitter} = require('node:events');
const Wire = require('./mouse/port-rtc-wire.js');
const CONTROL_ACTIONS = new Set(['android-input', 'android-type', 'android-display', 'android-frame-ack', 'capture-started', 'capture-stats']);
const MAX_PENDING = 16 * 1024 * 1024;

// A real main-process → sandboxed-renderer WebRTC bridge. ICE is deliberately
// loopback-only, with no STUN/TURN, public signaling service or video re-encode.
// Chromium must start with allow-loopback-in-peer-connection to gather its own
// loopback candidate; this bridge never opens a listening socket on the LAN.
class ScrcpyWebRTC extends EventEmitter {
  constructor({id, captureId, command, isAllowed = () => true, PeerConnection, now = Date.now} = {}) {
    super(); Object.assign(this, {id, captureId, command, isAllowed, now});
    const PC = PeerConnection || require('werift').RTCPeerConnection;
    this.peer = new PC({iceServers: [], iceUseDefaultStunServer: false, iceLite: true,
      iceInterfaceAddresses: {udp4: '127.0.0.1'}, iceUseIpv4: true, iceUseIpv6: false, iceUseTcp: false,
      iceIncomingCheckTimeout: 10});
    this.channel = this.peer.createDataChannel('mouse-port-h264-v1', {ordered: true});
    this.closed = false; this.answered = false; this.messageId = 0; this.pendingBytes = 0; this.pendingControls = 0; this.lastRequest = 0;
    this.queue = Promise.resolve(); this.waiters = new Set();
    this.channel.onmessage = event => { void this._control(event.data).catch(error => this._fault(error.message)); };
    this.channel.onopen = () => { if (!this.closed) this.emit('ready'); };
    this.channel.onclose = () => this._fault('Локальный видеоканал Порта закрыт.');
    this.channel.onerror = () => this._fault('Ошибка локального видеоканала Порта.');
    this.peer.onconnectionstatechange = () => { if (['failed', 'closed'].includes(this.peer.connectionState)) this._fault('Локальный видеоканал Порта прерван.'); };
  }
  _assert() { if (this.closed || !this.isAllowed()) throw Error('Видеоканал Порта уже закрыт.'); }
  get ready() { return !this.closed && this.channel.readyState === 'open'; }
  async offer() {
    this._assert(); await this.peer.setLocalDescription(await this.peer.createOffer()); this._assert();
    const description = this.peer.localDescription;
    if (!description || description.type !== 'offer' || typeof description.sdp !== 'string' || description.sdp.length > 65536) throw Error('Не удалось подготовить видеоканал Порта.');
    // werift 0.29.1 puts ice-lite in the media section. Browsers only accept it
    // at session level (RFC 8839 section 5.3); otherwise both peers wait in the
    // controlled role. Move the flag before the first m= line, preserving the
    // gathered credentials, fingerprint and loopback candidate unchanged.
    const lines = description.sdp.split(/\r?\n/).filter(line => line !== 'a=ice-lite');
    const firstMedia = lines.findIndex(line => line.startsWith('m='));
    if (firstMedia < 0) throw Error('Не удалось подготовить видеоканал Порта.');
    lines.splice(firstMedia, 0, 'a=ice-lite');
    return {type: 'offer', sdp: lines.join('\r\n')};
  }
  async answer(description) {
    this._assert();
    if (this.answered || description?.type !== 'answer' || typeof description.sdp !== 'string' || description.sdp.length > 65536 || !description.sdp.startsWith('v=0')) throw Error('Недействительный ответ видеоканала.');
    this.answered = true;
    // ICE-lite receives checks on 127.0.0.1. Removing candidate
    // addresses prevents an answer from initiating probes to another machine.
    const sdp = description.sdp.split(/\r?\n/).filter(line => !line.startsWith('a=candidate:')).join('\r\n');
    await this.peer.setRemoteDescription({type: 'answer', sdp}); this._assert();
    return {accepted: true};
  }
  async waitReady() { await this._wait(() => this.ready, 12000); return {connected: true, transport: 'webrtc-datachannel'}; }
  _wait(predicate, timeout = 5000) {
    return new Promise((resolve, reject) => {
      const start = this.now(); let timer, done = false;
      const finish = error => { if (done) return; done = true; clearTimeout(timer); this.waiters.delete(cancel); error ? reject(error) : resolve(); };
      const cancel = () => finish(Error('Видеоканал Порта закрыт.')); this.waiters.add(cancel);
      const step = () => {
        try { this._assert(); if (predicate()) return finish(); if (this.now() - start >= timeout) return finish(Error('Видеоканал Порта не ответил вовремя.')); }
        catch (error) { return finish(error); }
        timer = setTimeout(step, 10); timer.unref?.();
      }; step();
    });
  }
  sendVideo(packet) {
    this._assert();
    if (packet.id !== this.id || packet.captureId !== this.captureId || !this.ready) throw Error('Изображение относится к другому видеоканалу.');
    const frame = Wire.encode(packet, ++this.messageId);
    if (this.pendingBytes + frame.byteLength > MAX_PENDING) throw Error('Видеоканал Порта перегружен.');
    this.pendingBytes += frame.byteLength;
    this.queue = this.queue.then(async () => {
      for (const chunk of frame.chunks()) {
        this._assert();
        if (this.channel.bufferedAmount > 262144) await this._wait(() => this.channel.bufferedAmount < 131072);
        this.channel.send(Buffer.from(chunk));
      }
    }).catch(error => this._fault(error.message)).finally(() => { this.pendingBytes -= frame.byteLength; });
  }
  async _control(data) {
    if (this.closed) return;
    let request;
    try {
      this._assert();
      if (typeof data !== 'string' || Buffer.byteLength(data) > 32768 || this.pendingControls >= 48) throw Error('Недействительная команда видеоканала.');
      request = JSON.parse(data);
      if (request?.type !== 'command' || !Number.isSafeInteger(request.requestId) || request.requestId <= this.lastRequest || !CONTROL_ACTIONS.has(request.action) || request.args?.id !== this.id || request.args?.captureId !== this.captureId) throw Error('Команда относится к другому подключению.');
      this.lastRequest = request.requestId; this.pendingControls++;
    } catch (error) { this._fault(error.message); return; }
    try {
      const result = await this.command(request.action, request.args); this._assert();
      this._reply({type: 'result', requestId: request.requestId, result});
    } catch (error) {
      this._reply({type: 'result', requestId: request.requestId, error: String(error.message).slice(0, 500)});
    } finally { this.pendingControls--; }
  }
  _reply(value) {
    if (!this.ready) return;
    try { this.channel.send(JSON.stringify(value)); }
    catch { this._fault('Не удалось подтвердить команду Порта.'); }
  }
  _fault(message) {
    if (this.closed) return;
    this.emit('fault', {id: this.id, captureId: this.captureId, message}); void this.close();
  }
  async close() {
    if (this.closed) return; this.closed = true;
    for (const cancel of [...this.waiters]) cancel();
    this.channel.onopen = this.channel.onmessage = this.channel.onclose = this.channel.onerror = undefined;
    this.peer.onconnectionstatechange = undefined;
    try { this.channel.close(); } catch {}
    try { await this.peer.close(); } catch {}
    this.removeAllListeners();
  }
}

module.exports = {ScrcpyWebRTC, CONTROL_ACTIONS};
