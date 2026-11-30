'use strict';

// Wire implementation for the exact upstream v5.0.1 protocol. It is NOT the
// v2/v3 protocol: v5 has session packets and different config/key-frame bits.
// Primary references and binary pins: port-vendor/toolchain.json.
const {EventEmitter} = require('node:events');
const VERSION = '5.0.1';
const MAX_PACKET = 8 * 1024 * 1024;
const MAX_TEXT = 65536;
const SESSION = 1n << 63n, CONFIG = 1n << 62n, KEY = 1n << 61n;
const PTS_MASK = KEY - 1n;
const utf8 = new TextDecoder('utf-8', {fatal: true});
const integer = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
function requireThat(ok, message) { if (!ok) throw Error(message); }
function bytes(value) { requireThat(Buffer.isBuffer(value) || value instanceof Uint8Array, 'Invalid scrcpy bytes'); return Buffer.from(value); }

class VideoReader extends EventEmitter {
  constructor() { super(); this.buffer = Buffer.alloc(0); this.phase = 'dummy'; this.ended = false; this.width = 0; this.height = 0; }
  push(value) {
    if (this.ended) throw Error('scrcpy video reader is closed');
    const chunk = bytes(value);
    requireThat(this.buffer.length + chunk.length <= MAX_PACKET + 65536, 'scrcpy video buffer limit');
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (this._read()) {}
  }
  _take(size) { const value = this.buffer.subarray(0, size); this.buffer = this.buffer.subarray(size); return value; }
  _read() {
    if (this.phase === 'dummy') {
      if (!this.buffer.length) return false;
      requireThat(this._take(1)[0] === 0, 'Invalid scrcpy connection marker'); this.phase = 'name'; return true;
    }
    if (this.phase === 'name') {
      if (this.buffer.length < 64) return false;
      const raw = this._take(64), end = raw.indexOf(0);
      requireThat(end >= 0, 'Invalid scrcpy device metadata');
      const name = utf8.decode(raw.subarray(0, end)).replace(/[\x00-\x1f\x7f]/g, '').slice(0, 80);
      this.emit('device', {name}); this.phase = 'codec'; return true;
    }
    if (this.phase === 'codec') {
      if (this.buffer.length < 4) return false;
      requireThat(this._take(4).readUInt32BE(0) === 0x68323634, 'scrcpy did not provide H.264');
      this.phase = 'packets'; return true;
    }
    if (this.buffer.length < 12) return false;
    const flags = this.buffer.readBigUInt64BE(0);
    if (flags & SESSION) {
      const header = this._take(12), marker = header.readUInt32BE(0);
      requireThat(marker === 0x80000000 || marker === 0x80000001, 'Invalid scrcpy session flags');
      const width = header.readUInt32BE(4), height = header.readUInt32BE(8);
      requireThat(integer(width, 1, 32768) && integer(height, 1, 32768), 'Invalid scrcpy dimensions');
      this.width = width; this.height = height;
      this.emit('session', {width, height, clientResize: marker === 0x80000001}); return true;
    }
    const length = this.buffer.readUInt32BE(8);
    requireThat(length > 0 && length <= MAX_PACKET, 'Invalid scrcpy packet length');
    requireThat(this.width > 0 && this.height > 0, 'scrcpy frame before session metadata');
    requireThat(!(flags & CONFIG) || flags === CONFIG, 'Invalid scrcpy config flags');
    const pts = flags & PTS_MASK;
    requireThat(pts <= BigInt(Number.MAX_SAFE_INTEGER), 'scrcpy timestamp is out of range');
    if (this.buffer.length < 12 + length) return false;
    this._take(12);
    const data = Buffer.from(this._take(length));
    this.emit('packet', {type: flags & CONFIG ? 'config' : 'frame', keyFrame: !!(flags & KEY), pts: Number(pts), data});
    return true;
  }
  end() { this.ended = true; const incomplete = this.buffer.length > 0 || this.phase !== 'packets'; this.buffer = Buffer.alloc(0); return {incomplete}; }
}

class DeviceReader extends EventEmitter {
  constructor() { super(); this.buffer = Buffer.alloc(0); this.ended = false; }
  push(value) {
    if (this.ended) throw Error('scrcpy control reader is closed');
    const chunk = bytes(value);
    requireThat(this.buffer.length + chunk.length <= MAX_TEXT + 65536, 'scrcpy control buffer limit');
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    while (this.buffer.length) {
      const type = this.buffer[0];
      if (type === 0) {
        if (this.buffer.length < 5) return;
        const length = this.buffer.readUInt32BE(1);
        requireThat(length <= MAX_TEXT, 'Device clipboard limit');
        if (this.buffer.length < 5 + length) return;
        const text = utf8.decode(this.buffer.subarray(5, 5 + length));
        this.buffer = this.buffer.subarray(5 + length); this.emit('clipboard', {text});
      } else if (type === 1) {
        if (this.buffer.length < 9) return;
        const sequence = this.buffer.readBigUInt64BE(1); this.buffer = this.buffer.subarray(9);
        this.emit('clipboard-ack', {sequence});
      } else if (type === 2) {
        if (this.buffer.length < 5) return;
        const length = this.buffer.readUInt16BE(3);
        if (this.buffer.length < 5 + length) return;
        // No UHID device is exposed by Port. Still consume a bounded upstream
        // message correctly rather than interpreting its bytes as a clipboard.
        this.buffer = this.buffer.subarray(5 + length);
      } else throw Error('Unsupported scrcpy device message');
    }
  }
  end() { this.ended = true; const incomplete = this.buffer.length > 0; this.buffer = Buffer.alloc(0); return {incomplete}; }
}

const KEYS = Object.freeze({back: 4, home: 3, recents: 187, enter: 66, backspace: 67, delete: 112,
  left: 21, right: 22, up: 19, down: 20, tab: 61, escape: 111, 'page-up': 92, 'page-down': 93,
  'move-home': 122, 'move-end': 123, insert: 124, copy: 278, cut: 277, paste: 279, 'select-all': 29,
  ...Object.fromEntries(Array.from({length: 26}, (_, n) => [String.fromCharCode(97 + n), 29 + n])),
  ...Object.fromEntries(Array.from({length: 10}, (_, n) => [String(n), 7 + n]))});
function key(name, down, {repeat = 0, metastate = 0} = {}) {
  requireThat(Object.hasOwn(KEYS, name) && typeof down === 'boolean', 'Unsupported phone key');
  requireThat(integer(repeat, 0, 1000) && integer(metastate, 0, 0x7fffff), 'Invalid phone key modifiers');
  const b = Buffer.alloc(14); b[0] = 0; b[1] = down ? 0 : 1; b.writeUInt32BE(KEYS[name], 2);
  b.writeUInt32BE(down ? repeat : 0, 6); b.writeUInt32BE(metastate | (name === 'select-all' ? 0x1000 : 0), 10); return b;
}
function displayPower(on) { requireThat(typeof on === 'boolean', 'Invalid display power'); return Buffer.from([10, on ? 1 : 0]); }
function touch({action, x, y, width, height}) {
  requireThat(['down', 'move', 'up', 'cancel'].includes(action), 'Unsupported touch action');
  requireThat(integer(width, 1, 32768) && integer(height, 1, 32768), 'Invalid touch viewport');
  requireThat(Number.isFinite(x) && Number.isFinite(y) && x >= 0 && x <= 1 && y >= 0 && y <= 1, 'Touch outside the phone');
  const b = Buffer.alloc(32); b[0] = 2; b[1] = {down: 0, up: 1, move: 2, cancel: 3}[action];
  b.writeBigUInt64BE(0xfffffffffffffffen, 2); // upstream generic finger, not mouse
  b.writeUInt32BE(Math.round(x * (width - 1)), 10); b.writeUInt32BE(Math.round(y * (height - 1)), 14);
  b.writeUInt16BE(width, 18); b.writeUInt16BE(height, 20); b.writeUInt16BE(action === 'up' || action === 'cancel' ? 0 : 65535, 22);
  return b;
}
function text(value) {
  requireThat(typeof value === 'string', 'Invalid phone text');
  const content = Buffer.from(value, 'utf8'); requireThat(content.length > 0 && content.length <= 300 && !value.includes('\0') && utf8.decode(content) === value, 'Phone key text limit');
  const b = Buffer.alloc(5 + content.length); b[0] = 1; b.writeUInt32BE(content.length, 1); content.copy(b, 5); return b;
}
function scroll({x, y, width, height, hScroll = 0, vScroll = 0}) {
  // Reuse the exact viewport validation/mapping used by touch. The API accepts
  // one bounded scroll unit; v5 wire fixed point represents [-16,16].
  const position = touch({action: 'move', x, y, width, height});
  requireThat(Number.isFinite(hScroll) && Math.abs(hScroll) <= 1 && Number.isFinite(vScroll) && Math.abs(vScroll) <= 1, 'Invalid phone scroll');
  const b = Buffer.alloc(21); b[0] = 3; position.copy(b, 1, 10, 22);
  b.writeInt16BE(Math.round(hScroll * 2048), 13); b.writeInt16BE(Math.round(vScroll * 2048), 15); return b;
}
function clipboard(value, sequence, paste = false) {
  requireThat(typeof value === 'string' && !value.includes('\0'), 'Invalid clipboard text');
  requireThat(typeof sequence === 'bigint' && sequence > 0n && sequence <= 0xffffffffffffffffn && typeof paste === 'boolean', 'Invalid clipboard receipt');
  const content = Buffer.from(value, 'utf8'); requireThat(content.length <= MAX_TEXT && utf8.decode(content) === value, 'Clipboard text limit');
  const b = Buffer.alloc(14 + content.length); b[0] = 9; b.writeBigUInt64BE(sequence, 1); b[9] = paste ? 1 : 0; b.writeUInt32BE(content.length, 10); content.copy(b, 14); return b;
}
function getClipboard(copySelection = false) { requireThat(typeof copySelection === 'boolean', 'Invalid clipboard request'); return Buffer.from([8, copySelection ? 1 : 0]); }
function resetVideo() { return Buffer.from([17]); }

module.exports = {VERSION, MAX_PACKET, MAX_TEXT, VideoReader, DeviceReader, key, touch, scroll, displayPower, text, clipboard, getClipboard, resetVideo, KEYS};
