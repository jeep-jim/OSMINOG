'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('./mouse-port-scrcpy.cjs');

function prefix() { const name = Buffer.alloc(64); name.write('Pixel fixture'); return Buffer.concat([Buffer.from([0]), name, Buffer.from('68323634', 'hex')]); }
function session(w = 1080, h = 2400, resize = false) { const b = Buffer.alloc(12); b.writeUInt32BE(resize ? 0x80000001 : 0x80000000); b.writeUInt32BE(w, 4); b.writeUInt32BE(h, 8); return b; }
function packet(flags, data) { const b = Buffer.alloc(12); b.writeBigUInt64BE(flags); b.writeUInt32BE(data.length, 8); return Buffer.concat([b, data]); }
function reader() { const p = new P.VideoReader(), out = []; for (const type of ['device', 'session', 'packet']) p.on(type, value => out.push({type, value})); return {p, out}; }

test('v5 fragmented/coalesced stream preserves session, config and key bits through rotation', () => {
  const config = Buffer.from('000000016742001e0000000168ce06e2', 'hex'), picture = Buffer.from('0000000165b8', 'hex');
  const bytes = Buffer.concat([prefix(), session(), packet(1n << 62n, config), packet((1n << 61n) | 123456n, picture), session(2400, 1080, true), packet(123457n, Buffer.from([1, 2]))]);
  const reference = reader(); reference.p.push(bytes);
  for (const size of [1, 2, 7, 13, 64, 129]) {
    const actual = reader(); for (let at = 0; at < bytes.length; at += size) actual.p.push(bytes.subarray(at, at + size));
    assert.deepEqual(actual.out, reference.out); assert.deepEqual(actual.p.end(), {incomplete: false});
  }
  assert.equal(reference.out[2].value.type, 'config'); assert.equal(reference.out[3].value.keyFrame, true);
  assert.equal(reference.out[3].value.pts, 123456); assert.deepEqual(reference.out[4].value, {width: 2400, height: 1080, clientResize: true});
});
test('invalid versions, flags, timestamp, dimensions, length and early frame fail closed', () => {
  for (const suffix of [session(0, 100), session(1, 32769), packet(0n, Buffer.from([1])), Buffer.from('800000020000001000000010', 'hex')]) {
    const {p} = reader(); assert.throws(() => p.push(Buffer.concat([prefix(), suffix])));
  }
  for (const flags of [(1n << 62n) | 1n, (1n << 62n) | (1n << 61n), 1n << 55n]) {
    const {p} = reader(); assert.throws(() => p.push(Buffer.concat([prefix(), session(), packet(flags, Buffer.from([1]))])));
  }
  const {p} = reader(), header = Buffer.alloc(12); header.writeUInt32BE(P.MAX_PACKET + 1, 8);
  assert.throws(() => p.push(Buffer.concat([prefix(), session(), header])));
  assert.throws(() => reader().p.push(Buffer.from([1])));
  const wrongCodec = prefix(); wrongCodec.write('h265', 65); assert.throws(() => reader().p.push(wrongCodec));
});
test('truncated media is never complete and a closed reader cannot accept data', () => {
  const {p} = reader(); p.push(Buffer.concat([prefix(), session(), packet(0n, Buffer.from([1, 2]))]).subarray(0, -1));
  assert.deepEqual(p.end(), {incomplete: true}); assert.throws(() => p.push(Buffer.from([2])));
});
test('control clipboard and acknowledgement survive every split and reject invalid UTF-8', () => {
  const text = Buffer.from('Телефон 📱'), value = Buffer.alloc(5 + text.length); value.writeUInt32BE(text.length, 1); text.copy(value, 5);
  const ack = Buffer.from('01000000000000002a', 'hex'), all = Buffer.concat([value, ack]);
  for (let at = 0; at <= all.length; at++) {
    const p = new P.DeviceReader(), out = []; p.on('clipboard', v => out.push(v)); p.on('clipboard-ack', v => out.push(v));
    p.push(all.subarray(0, at)); p.push(all.subarray(at)); assert.deepEqual(out, [{text: 'Телефон 📱'}, {sequence: 42n}]); assert.equal(p.end().incomplete, false);
  }
  assert.throws(() => new P.DeviceReader().push(Buffer.from('0000000001ff', 'hex')));
  assert.throws(() => new P.DeviceReader().push(Buffer.from([3])));
});
test('control messages use exact upstream widths and stable finger identity, not shell commands', () => {
  assert.equal(P.key('back', true).toString('hex'), '0000000000040000000000000000');
  assert.equal(P.key('back', false).toString('hex'), '0001000000040000000000000000');
  const down = P.touch({action: 'down', x: 1, y: 0.5, width: 1080, height: 2400});
  assert.equal(down.length, 32); assert.equal(down.readBigUInt64BE(2), 0xfffffffffffffffen);
  assert.equal(down.readUInt32BE(10), 1079); assert.equal(down.readUInt32BE(14), 1200); assert.equal(down.readUInt16BE(22), 65535);
  assert.equal(P.touch({action: 'up', x: 0, y: 0, width: 1, height: 1}).readUInt16BE(22), 0);
  const clip = P.clipboard('Привет', 42n, true); assert.equal(clip[0], 9); assert.equal(clip.readBigUInt64BE(1), 42n); assert.equal(clip[9], 1); assert.equal(clip.subarray(14).toString(), 'Привет');
  assert.deepEqual(P.getClipboard(true), Buffer.from([8, 1]));
  for (const value of ['x'.repeat(301), '\0', '\ud800']) assert.throws(() => P.text(value));
  assert.throws(() => P.clipboard('\ud800', 1n)); assert.throws(() => P.touch({action: 'down', x: 2, y: 0, width: 100, height: 100}));
});
test('display power uses upstream type10 booleans and scroll uses v5 fixed point', () => {
  assert.deepEqual(P.displayPower(false), Buffer.from([10, 0]));
  assert.deepEqual(P.displayPower(true), Buffer.from([10, 1]));
  assert.throws(() => P.displayPower(0)); assert.throws(() => P.key('sleep', true));
  const message = P.scroll({x: 0.25, y: 0.5, width: 1081, height: 1921, hScroll: 1, vScroll: -1});
  assert.equal(message.toString('hex'), '030000010e000003c0043907810800f80000000000');
  assert.throws(() => P.scroll({x: 0, y: 0, width: 100, height: 100, vScroll: 16}));
  const select = P.key('select-all', true, {metastate: 1, repeat: 2});
  assert.equal(select.readUInt32BE(2), 29); assert.equal(select.readUInt32BE(6), 2); assert.equal(select.readUInt32BE(10), 4097);
  assert.equal(P.key('copy', true).readUInt32BE(2), 278);
  assert.equal(P.key('delete', true).readUInt32BE(2), 112);
  assert.throws(() => P.key('left', true, {metastate: -1}));
});
