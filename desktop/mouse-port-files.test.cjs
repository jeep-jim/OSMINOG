'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const {PortFiles} = require('./mouse-port-files.cjs');
const {BLOCK_BYTES} = require('./mouse-flash-files.cjs');
const PEER = '1'.repeat(32), OTHER = '2'.repeat(32), sha = value => crypto.createHash('sha256').update(value).digest('hex');
function deferred() { let resolve; const promise = new Promise(done => { resolve = done; }); return {promise, resolve}; }
async function fixture(t, files) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mouse-port-files-'));
  const source = path.join(root, 'source'), destination = path.join(root, 'destination');
  await fs.mkdir(source); await fs.mkdir(destination);
  let allowed = true, choice = [], confirmation = 0;
  const dialogs = [], grants = [];
  const electron = {dialog: {
    async showOpenDialog(win, options) { dialogs.push(options); return {canceled: !choice.length, filePaths: choice}; },
    async showMessageBox(win, options) { dialogs.push(options); return {response: confirmation}; },
  }};
  const open = suffix => { const value = new PortFiles({directory: path.join(root, suffix), electron, win: {}, peerDeviceId: PEER, isAllowed: () => allowed, files}); grants.push(value); return value; };
  t.after(async () => { await Promise.allSettled(grants.map(value => value.close())); await fs.rm(root, {recursive: true, force: true}); });
  return {root, source, destination, electron, dialogs, open, get allowed() { return allowed; }, revoke() { allowed = false; }, choose(paths) { choice = paths; }, confirm(value) { confirmation = value; }};
}

test('real Port file grants transfer multiple durable blocks and preserve an existing destination file', async t => {
  const f = await fixture(t), sender = f.open('send-state'), receiver = f.open('receive-state');
  const payload = crypto.randomBytes(BLOCK_BYTES + 123), filename = path.join(f.source, 'phone.bin');
  await fs.writeFile(filename, payload); await fs.writeFile(path.join(f.destination, 'phone.bin'), 'existing user file');
  f.choose([filename]); const source = await sender.command('choose-source'); const file = source.manifest.files[0];
  await assert.rejects(sender.command('read-block', {sourceId: source.sourceId, fileId: file.id, offset: 0, length: 1}), /Approve a peer/);
  await assert.rejects(receiver.command('read-block', {sourceId: source.sourceId, fileId: file.id, offset: 0, length: 1}), /разрешения/);
  await assert.rejects(sender.command('bind-peer', {sourceId: source.sourceId, peerDeviceId: OTHER}), /разрешения/);
  await sender.command('bind-peer', {sourceId: source.sourceId, peerDeviceId: PEER});
  f.choose([f.destination]); const receive = await receiver.command('choose-destination', {...source, peerDeviceId: PEER, resume: false});
  for (let offset = 0; offset < payload.length;) {
    const length = Math.min(BLOCK_BYTES, payload.length - offset);
    const block = await sender.command('read-block', {sourceId: source.sourceId, fileId: file.id, offset, length});
    assert.equal(block.sha256, sha(payload.subarray(offset, offset + length)));
    const ack = await receiver.command('write-block', {receiveId: receive.receiveId, fileId: file.id, offset, ...block});
    offset += length; assert.deepEqual(ack, {id: file.id, offset});
  }
  const full = await sender.command('source-hash', {sourceId: source.sourceId, fileId: file.id});
  assert.equal(full.sha256, sha(payload));
  await receiver.command('complete-file', {receiveId: receive.receiveId, fileId: file.id, sha256: full.sha256});
  await receiver.command('finish', {receiveId: receive.receiveId}); await sender.command('finish', {sourceId: source.sourceId});
  assert.deepEqual(await fs.readFile(path.join(f.destination, receive.folderName, file.path)), payload);
  assert.equal(await fs.readFile(path.join(f.destination, 'phone.bin'), 'utf8'), 'existing user file');
  await assert.rejects(sender.command('source-hash', {sourceId: source.sourceId, fileId: file.id}), /разрешения/);
  await assert.rejects(receiver.command('finish', {receiveId: receive.receiveId}), /не принадлежит/);
});

test('dragged local paths require a native confirmation before the first read, and reject path injection', async t => {
  let reads = 0; const f = await fixture(t, {async initialize() {}, async prepareSource() { reads++; }, async close() {}}), store = f.open('state');
  f.confirm(1);
  await assert.rejects(store.command('prepare-drop', {paths: [path.join(f.source, 'private.txt')]}), /отменена/);
  assert.equal(reads, 0); assert.equal(f.dialogs[0].defaultId, 1); assert.equal(f.dialogs[0].cancelId, 1);
  for (const paths of [[], ['relative.txt'], ['/tmp/secret\ntext'], Array(101).fill('/tmp/file')]) await assert.rejects(store.command('prepare-drop', {paths}));
  assert.equal(f.dialogs.length, 1); assert.equal(reads, 0);
});

test('revocation while a native picker is open prevents source preparation', async t => {
  let reads = 0; const f = await fixture(t, {async initialize() {}, async prepareSource() { reads++; }, async close() {}}), store = f.open('state'), latch = deferred();
  f.electron.dialog.showOpenDialog = () => latch.promise;
  const pending = store.command('choose-source'); const rejected = assert.rejects(pending, /отозван/);
  await new Promise(resolve => setImmediate(resolve)); f.revoke(); latch.resolve({canceled: false, filePaths: ['/tmp/phone-file']});
  await rejected; assert.equal(reads, 0); assert.equal(store.sources.size, 0);
});

test('a source returned after revocation is paused and never becomes a renderer capability', async t => {
  const latch = deferred(), entered = deferred(), paused = [];
  const f = await fixture(t, {async initialize() {}, async prepareSource() { entered.resolve(); return latch.promise; }, async pause(value) { paused.push(value); }, async close() {}}), store = f.open('state');
  f.choose(['/tmp/source']); const pending = store.command('choose-source'), rejected = assert.rejects(pending, /отозван/);
  await entered.promise; f.revoke(); latch.resolve({sourceId: '3'.repeat(32)}); await rejected;
  assert.deepEqual(paused, [{sourceId: '3'.repeat(32)}]); assert.equal(store.sources.size, 0);
});

test('a read completing across a privacy boundary is rejected and its returned buffer is wiped', async t => {
  const latch = deferred(), entered = deferred(), bytes = Buffer.from('private phone file');
  const f = await fixture(t, {async initialize() {}, async readBlock() { entered.resolve(); return latch.promise; }, async close() {}}), store = f.open('state');
  const sourceId = '4'.repeat(32); store.sources.add(sourceId);
  const work = store.command('read-block', {sourceId}), rejected = assert.rejects(work, /отозван/);
  await entered.promise; f.revoke(); latch.resolve({data: bytes, sha256: sha(bytes)}); await rejected;
  assert.deepEqual(bytes, Buffer.alloc(bytes.length));
});

test('peer mismatch and cross-session resume are rejected before a destination picker opens', async t => {
  const f = await fixture(t), store = f.open('state');
  await assert.rejects(store.command('choose-destination', {peerDeviceId: OTHER}), /другому/);
  await assert.rejects(store.command('choose-destination', {peerDeviceId: PEER, resume: true}), /другому/);
  assert.equal(f.dialogs.length, 0);
});

test('a selected symbolic link cannot expose a different file through a Port grant', async t => {
  const f = await fixture(t), store = f.open('state'), filename = path.join(f.source, 'real.txt'), alias = path.join(f.source, 'alias.txt');
  await fs.writeFile(filename, 'not shared through the alias'); await fs.symlink(filename, alias); f.choose([alias]);
  await assert.rejects(store.command('choose-source')); assert.equal(store.sources.size, 0);
});
