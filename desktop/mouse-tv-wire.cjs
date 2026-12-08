'use strict';
const {createHash, hkdfSync, createCipheriv, createDecipheriv} = require('node:crypto');
const {TextDecoder} = require('node:util');
const MAX_FRAME = 65536, MAX_PLAIN = 45000, CONTEXT = 'mouse-tv-port-v1';
const decoder = new TextDecoder('utf-8', {fatal: true});
function need(ok, code = 'invalid-message') { if (!ok) throw Object.assign(Error(code), {code}); }
function exact(value, keys) { need(value && typeof value === 'object' && !Array.isArray(value)); need(Object.keys(value).sort().join('|') === [...keys].sort().join('|')); return value; }
function b64(value, size) {
  need(typeof value === 'string' && /^[A-Za-z0-9_-]+$/.test(value));
  const bytes = Buffer.from(value, 'base64url');
  need(bytes.toString('base64url') === value && (size === undefined || bytes.length === size));
  return bytes;
}
function json(input) {
  const bytes = Buffer.isBuffer(input) ? input : Buffer.from(input);
  need(bytes.length > 0 && bytes.length <= MAX_FRAME);
  const text = decoder.decode(bytes); let at = 0;
  const ws = () => { while (/[\x20\x09\x0a\x0d]/.test(text[at] || '\0')) at++; };
  function string() {
    need(text[at] === '"'); const start = at++;
    while (at < text.length) {
      const char = text[at++];
      if (char === '"') {
        const parsed = JSON.parse(text.slice(start, at));
        for (let i = 0; i < parsed.length; i++) {
          const unit = parsed.charCodeAt(i);
          if (unit >= 0xd800 && unit <= 0xdbff) { const low = parsed.charCodeAt(++i); need(low >= 0xdc00 && low <= 0xdfff); }
          else need(unit < 0xdc00 || unit > 0xdfff);
        }
        return parsed;
      }
      if (char === '\\') at++;
    }
    need(false);
  }
  function value(depth) {
    need(depth <= 16); ws(); const char = text[at];
    if (char === '"') return string();
    if (char === '{') {
      at++; ws(); const out = {}, seen = new Set();
      if (text[at] === '}') { at++; return out; }
      while (true) {
        ws(); const key = string(); need(!seen.has(key)); seen.add(key); ws(); need(text[at++] === ':');
        Object.defineProperty(out, key, {value: value(depth + 1), enumerable: true, writable: true, configurable: true});
        ws(); const next = text[at++]; if (next === '}') return out; need(next === ',');
      }
    }
    if (char === '[') {
      at++; ws(); const out = []; if (text[at] === ']') { at++; return out; }
      while (true) { out.push(value(depth + 1)); ws(); const next = text[at++]; if (next === ']') return out; need(next === ','); }
    }
    for (const [token, result] of [['true', true], ['false', false], ['null', null]]) if (text.startsWith(token, at)) { at += token.length; return result; }
    const token = text.slice(at).match(/^(?:0|[1-9]\d*)/); need(token);
    at += token[0].length; const result = Number(token[0]); need(Number.isSafeInteger(result)); return result;
  }
  const result = value(0); ws(); need(at === text.length); return result;
}
function frame(value) {
  const bytes = Buffer.from(JSON.stringify(value)); need(bytes.length > 0 && bytes.length <= MAX_FRAME); json(bytes);
  const length = Buffer.alloc(4); length.writeUInt32BE(bytes.length); return Buffer.concat([length, bytes]);
}
function privateIPv4(value, allowLoopback = false) {
  if (typeof value !== 'string' || !/^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(value)) return false;
  const [a,b,...rest] = value.split('.').map(Number);
  return [a,b,...rest].every(n => n <= 255) && (a === 10 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 || allowLoopback && a === 127);
}
function endpoint(value, {allowLoopback = false} = {}) {
  let parsed; try { parsed = new URL(value); } catch { need(false, 'invalid-pairing-link'); }
  need(typeof value === 'string' && value.length <= 2048 && parsed.protocol === 'mouse-tv:' && parsed.hostname === 'pair' && !parsed.username && !parsed.password && !parsed.port && !parsed.hash && !parsed.pathname, 'invalid-pairing-link');
  const query = parsed.searchParams, names = ['v','host','port','id','key'];
  need([...query.keys()].length === names.length && names.every(name => query.getAll(name).length === 1) && query.get('v') === '1', 'invalid-pairing-link');
  const host = query.get('host'), port = Number(query.get('port')), pairId = query.get('id'), key = query.get('key');
  need(privateIPv4(host, allowLoopback) && /^[1-9]\d{0,4}$/.test(query.get('port')) && port <= 65535 && /^[a-f0-9]{32}$/.test(pairId), 'invalid-pairing-link');
  try { b64(key,32); } catch { need(false, 'invalid-pairing-link'); }
  return {host,port,pairId,key};
}
function pairingURI(value) { return 'mouse-tv://pair?' + new URLSearchParams({v:'1',host:value.host,port:String(value.port),id:value.pairId,key:value.key}); }
function channel(pair, clientNonce, serverNonce, side = 'client') {
  need(['client','server'].includes(side)); const cn = b64(clientNonce,32), sn = b64(serverNonce,32), secret = b64(pair.key,32);
  const salt = createHash('sha256').update(Buffer.concat([Buffer.from(CONTEXT), Buffer.from([0]), Buffer.from(pair.pairId), Buffer.from([0]), cn, sn])).digest();
  const material = Buffer.from(hkdfSync('sha256', secret, salt, Buffer.from(CONTEXT + ':keys'), 64)); secret.fill(0);
  const keys = {c2s: material.subarray(0,32), s2c: material.subarray(32)}; let outgoing = 0, incoming = 0, closed = false;
  const iv = (direction, seq) => { const bytes = Buffer.alloc(12); bytes.write(direction === 'c2s' ? 'MTV1' : 'MTV2'); bytes.writeBigUInt64BE(BigInt(seq),4); return bytes; };
  const aad = (direction, seq) => Buffer.from(`${CONTEXT}:${pair.pairId}:${direction}:${seq}`);
  return {
    seal(value) {
      need(!closed && outgoing < Number.MAX_SAFE_INTEGER); const bytes = Buffer.from(JSON.stringify(value)); need(bytes.length <= MAX_PLAIN); json(bytes);
      const seq = ++outgoing, direction = side === 'client' ? 'c2s' : 's2c', cipher = createCipheriv('aes-256-gcm', keys[direction], iv(direction,seq)); cipher.setAAD(aad(direction,seq));
      return {v:1,seq,data:Buffer.concat([cipher.update(bytes),cipher.final(),cipher.getAuthTag()]).toString('base64url')};
    },
    open(value) {
      need(!closed); exact(value,['v','seq','data']); need(value.v === 1 && Number.isSafeInteger(value.seq) && value.seq === incoming + 1);
      const bytes = b64(value.data); need(bytes.length > 16 && bytes.length <= MAX_PLAIN + 16);
      const direction = side === 'client' ? 's2c' : 'c2s', decipher = createDecipheriv('aes-256-gcm', keys[direction], iv(direction,value.seq));
      decipher.setAAD(aad(direction,value.seq)); decipher.setAuthTag(bytes.subarray(-16));
      const plaintext = Buffer.concat([decipher.update(bytes.subarray(0,-16)),decipher.final()]); const result = json(plaintext); incoming++; return result;
    },
    close() { closed = true; material.fill(0); },
  };
}
function url(value) {
  need(typeof value === 'string' && Buffer.byteLength(value) <= 8192 && !/[\x00-\x20\x7f]/.test(value), 'invalid-url');
  let parsed; try { parsed = new URL(value); } catch { need(false,'invalid-url'); }
  need(['http:','https:'].includes(parsed.protocol) && parsed.hostname && !parsed.username && !parsed.password, 'invalid-url'); return parsed.href;
}
module.exports = {MAX_FRAME,MAX_PLAIN,need,exact,b64,json,frame,privateIPv4,endpoint,pairingURI,channel,url};
