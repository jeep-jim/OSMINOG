'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {LocalAuth} = require('./mouse-local-auth.cjs');
const ID = '11111111-2222-4333-8444-555555555555';
const code = expected => error => error?.code === expected;
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
function native() {
  const calls = [], stored = new Map();
  return {calls, stored, api: {
    async probe(service) { calls.push({op: 'probe', service}); return {available: true, touchIdAvailable: true, reason: ''}; },
    async put(service, id, bytes) { calls.push({op: 'put', service, id, bytes}); stored.set(service + id, Buffer.from(bytes)); },
    async get(service, id) { const bytes = stored.has(service + id) ? Buffer.from(stored.get(service + id)) : null; calls.push({op: 'get', service, id, bytes}); return bytes; },
    async remove(service, id) { calls.push({op: 'remove', service, id}); stored.delete(service + id); },
    cancel(service) { calls.push({op: 'cancel', service}); }
  }};
}
test('unsupported or entitlement-denied builds do not substitute a dialog for protected Keychain access', async () => {
  const n = native(), noMac = new LocalAuth({namespace: '/profile/a', platform: 'linux', addon: n.api});
  assert.equal((await noMac.status()).available, false); await assert.rejects(noMac.get(ID), code('MOUSE_LOCAL_AUTH_UNAVAILABLE')); assert.equal(n.calls.length, 0);
  const denied = new LocalAuth({namespace: '/profile/a', platform: 'darwin', addon: {...n.api, probe: async () => ({available: false, reason: 'MOUSE_LOCAL_AUTH_ENTITLEMENT'})}});
  assert.equal((await denied.status()).reason, 'MOUSE_LOCAL_AUTH_ENTITLEMENT');
  await assert.rejects(denied.put(ID, Buffer.alloc(32, 1)), code('MOUSE_LOCAL_AUTH_ENTITLEMENT'));
  assert.equal(n.calls.filter(call => call.op === 'put').length, 0); noMac.dispose(); denied.dispose();
});
test('profile-bound key namespaces and native buffers remain private; unknown key results fail closed', async () => {
  const n = native(), a = new LocalAuth({namespace: '/profile/a', platform: 'darwin', addon: n.api}), b = new LocalAuth({namespace: '/profile/b', platform: 'darwin', addon: n.api});
  await Promise.all([a.status(), b.status()]); await a.put(ID, Buffer.alloc(32, 7));
  const put = n.calls.find(call => call.op === 'put'); assert.match(put.service, /^black\.mouse\.browser\.passwords\.v1\.[0-9a-f]{64}$/);
  assert.ok(!put.service.includes('/profile')); assert.ok(put.bytes.every(byte => byte === 0));
  const key = await a.get(ID); assert.deepEqual(key, Buffer.alloc(32, 7));
  assert.ok(n.calls.find(call => call.op === 'get').bytes.every(byte => byte === 0));
  await assert.rejects(b.get(ID), code('MOUSE_LOCAL_AUTH_KEYCHAIN'));
  await assert.rejects(a.put(ID, Buffer.alloc(31)), code('MOUSE_LOCAL_AUTH_INPUT'));
  await assert.rejects(a.get('../foreign'), code('MOUSE_LOCAL_AUTH_INPUT')); key.fill(0); a.dispose(); b.dispose();
});
test('cancellation invalidates native work even if the allowed state later becomes true', async () => {
  const n = native(); let resolve, entered;
  const waiting = new Promise(done => { entered = done; });
  n.api.get = async () => { entered(); return new Promise(done => { resolve = done; }); };
  let allowed = true;
  const auth = new LocalAuth({namespace: '/profile/a', platform: 'darwin', addon: n.api, isAllowed: () => allowed});
  await auth.status(); const pending = auth.get(ID); const rejected = assert.rejects(pending, code('MOUSE_LOCAL_AUTH_CANCELLED'));
  await waiting; allowed = false; auth.cancel(); allowed = true;
  const late = Buffer.alloc(32, 9); resolve(late); await rejected; await flush();
  assert.ok(late.every(byte => byte === 0)); assert.ok(n.calls.some(call => call.op === 'cancel')); auth.dispose();
});
test('cancel while capability probe is pending never launches the queued get afterwards', async () => {
  const n = native(); let resolve;
  n.api.probe = () => new Promise(done => { resolve = done; });
  const auth = new LocalAuth({namespace: '/profile/a', platform: 'darwin', addon: n.api});
  const pending = auth.get(ID); const rejected = assert.rejects(pending);
  await flush(); auth.cancel(); resolve({available: true, touchIdAvailable: true}); await rejected;
  assert.equal(n.calls.filter(call => call.op === 'get').length, 0); auth.dispose();
});
test('native errors are mapped to fixed messages and a bounded timeout cancels its context', async () => {
  const n = native(), timers = new Map(); let next = 0;
  n.api.get = () => new Promise(() => {});
  const auth = new LocalAuth({namespace: '/profile/a', platform: 'darwin', addon: n.api,
    setTimer: (fn, ms) => { const id = ++next; timers.set(id, {fn, ms}); return id; }, clearTimer: id => timers.delete(id)});
  await auth.status(); const pending = auth.get(ID); const rejected = assert.rejects(pending, code('MOUSE_LOCAL_AUTH_CANCELLED')); await flush();
  assert.equal(timers.size, 1); const timeout = [...timers.values()][0]; assert.equal(timeout.ms, 120000); timeout.fn(); await rejected; assert.equal(timers.size, 0);
  n.api.get = async () => { throw Object.assign(new Error('SECRET native payload'), {code: 'OTHER'}); };
  await assert.rejects(auth.get(ID), error => error.code === 'MOUSE_LOCAL_AUTH_KEYCHAIN' && !error.message.includes('SECRET')); auth.dispose();
});
