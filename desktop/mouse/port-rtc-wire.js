'use strict';

// Small, ordered binary envelopes for the already-encoded scrcpy H.264 stream.
// RTCDataChannel carries compressed bytes; neither endpoint re-encodes video.
(function (root) {
  const MAX_DATA = 8 * 1024 * 1024, MAX_META = 4096, CHUNK = 16 * 1024, MAGIC = 0x4d505254;
  const encoder = new TextEncoder(), decoder = new TextDecoder('utf-8', {fatal: true});
  const check = (ok, message) => { if (!ok) throw Error(message); };
  function metadata(value) {
    check(value && typeof value === 'object' && ['session', 'config', 'frame'].includes(value.type), 'Invalid Port video type');
    check(typeof value.id === 'string' && value.id.length > 0 && value.id.length <= 200 && typeof value.captureId === 'string' && value.captureId.length > 0 && value.captureId.length <= 200, 'Invalid Port capture');
    check(Number.isSafeInteger(value.sequence) && value.sequence > 0, 'Invalid Port sequence');
    const result = {id: value.id, captureId: value.captureId, sequence: value.sequence, type: value.type};
    if (value.type === 'session') {
      for (const key of ['width', 'height']) { check(Number.isInteger(value[key]) && value[key] > 0 && value[key] <= 32768, 'Invalid Port dimensions'); result[key] = value[key]; }
    } else {
      check(value.pts === undefined || Number.isSafeInteger(value.pts) && value.pts >= 0, 'Invalid Port timestamp');
      result.pts = value.pts || 0; result.keyFrame = value.keyFrame === true;
    }
    return result;
  }
  function encode(value, id) {
    check(Number.isInteger(id) && id > 0 && id <= 0xffffffff, 'Invalid Port message identity');
    const meta = encoder.encode(JSON.stringify(metadata(value))), data = value.data || new Uint8Array();
    check(data instanceof Uint8Array && data.byteLength <= MAX_DATA && meta.length <= MAX_META, 'Port video limit');
    check(value.type === 'session' ? !data.length : data.length > 0, 'Invalid Port video payload');
    const body = new Uint8Array(4 + meta.length + data.length);
    new DataView(body.buffer).setUint32(0, meta.length); body.set(meta, 4); body.set(data, 4 + meta.length);
    return {byteLength: body.length, *chunks() {
      for (let offset = 0; offset < body.length; offset += CHUNK) {
        const part = body.subarray(offset, offset + CHUNK), output = new Uint8Array(16 + part.length), view = new DataView(output.buffer);
        view.setUint32(0, MAGIC); view.setUint32(4, id); view.setUint32(8, body.length); view.setUint32(12, offset); output.set(part, 16); yield output;
      }
    }};
  }
  class Assembler {
    constructor() { this.next = 1; this.active = null; this.closed = false; }
    push(value) {
      check(!this.closed && value instanceof Uint8Array && value.length > 16 && value.length <= CHUNK + 16, 'Invalid Port RTC chunk');
      const view = new DataView(value.buffer, value.byteOffset, value.byteLength), id = view.getUint32(4), total = view.getUint32(8), offset = view.getUint32(12);
      check(view.getUint32(0) === MAGIC && id === this.next && total > 4 && total <= MAX_DATA + MAX_META + 4, 'Invalid Port RTC envelope');
      if (!this.active) { check(offset === 0, 'Port RTC chunk missing'); this.active = {id, total, at: 0, bytes: new Uint8Array(total)}; }
      const a = this.active, payload = value.subarray(16);
      check(a.id === id && a.total === total && a.at === offset && offset + payload.length <= total, 'Port RTC chunk order changed');
      a.bytes.set(payload, offset); a.at += payload.length;
      if (a.at !== total) return null;
      const size = new DataView(a.bytes.buffer).getUint32(0);
      check(size > 0 && size <= MAX_META && 4 + size <= total, 'Invalid Port RTC metadata');
      const result = metadata(JSON.parse(decoder.decode(a.bytes.subarray(4, 4 + size))));
      const data = a.bytes.subarray(4 + size);
      check(result.type === 'session' ? !data.length : data.length > 0 && data.length <= MAX_DATA, 'Invalid Port RTC payload');
      if (data.length) result.data = data;
      this.active = null; this.next++;
      check(this.next <= 0xffffffff, 'Port RTC session limit');
      return result;
    }
    close() { this.closed = true; this.active = null; }
  }
  const api = {encode, Assembler, MAX_DATA, MAX_META, CHUNK};
  root.MousePortRtcWire = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(globalThis);
