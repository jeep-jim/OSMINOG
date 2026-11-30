'use strict';
// Re-read completed installed-process bytes independently of its success log.
// Pixel semantics remain observable in the bound native screenshots; this
// reader validates their complete digest/header and the native receipt chain.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {assertVaultProof} = require('../desktop/mouse-647-passwords-smoke.cjs');
const NAME = 'mouse-647-passwords-acceptance.json';
const CHECKS = Object.freeze(['native647-vault-setup-and-recovery-ack', 'native647-authenticated-one-shot-import-copy',
  'native647-trusted-website-save-update-and-fill', 'native647-recovery-preserves-credentials', 'native647-private-vault-lock']);
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

function verify(read) {
  const artifacts = new Map();
  function bytes(name) {
    assert.ok(typeof name === 'string' && path.basename(name) === name && !name.includes('..') && /^mouse-[a-zA-Z0-9.-]+$/.test(name));
    const raw = read(name);assert.ok(Buffer.isBuffer(raw) && raw.length > 0 && raw.length <= 32 * 1024 * 1024);
    const item = {file: name, bytes: raw.length, sha256: digest(raw)};
    if (artifacts.has(name)) assert.deepEqual(artifacts.get(name), item, 'Evidence bytes changed during reading');
    artifacts.set(name, item);return raw;
  }
  const report = JSON.parse(bytes('mouse-633-owner-feedback.json'));
  assert.equal(report.schema, 1);assert.equal(report.version, '6.0.47');assert.equal(report.platform, 'darwin');assert.equal(report.arch, 'arm64');
  assert.equal(report.packaged, true);assert.equal(report.profileIsolated, true);assert.equal(report.physicalUserDeviceVerified, false);
  assert.equal(report.ok, true);assert.equal(report.restored, true);assert.equal(report.stage, 'complete');assert.ok(!report.error && !report.cleanupError);
  assert.equal(report.budgetMs, 240000);assert.ok(report.elapsedMs > 0 && report.elapsedMs <= 240000);
  assert.ok(Number.isSafeInteger(report.pid) && report.pid > 0);
  assert.equal(report.cleanup?.restored, true);assert.equal(report.cleanup?.desktopStateRestored, true);
  const proof = report.vault647;assert.equal(proof?.completed, true);assertVaultProof(proof);
  const formId = proof.website.formWebContentsId;assert.ok(Number.isSafeInteger(formId) && formId > 0);
  const shellIds = new Set();
  for (const row of proof.nativeInputs) {
    assert.equal(row.pid, report.pid);
    if (row.selector.startsWith('#owned-')) assert.equal(row.webContentsId, formId);
    else {assert.notEqual(row.webContentsId, formId);shellIds.add(row.webContentsId);}
    assert.ok(Number.isFinite(row.zoom) && row.zoom > 0);
    for (const key of ['x', 'y']) {
      assert.ok(Number.isFinite(row.contentBounds[key]) && Number.isFinite(row.clientPoint[key]) && Number.isInteger(row.point[key]));
      assert.equal(row.point[key], Math.round(row.contentBounds[key] + row.clientPoint[key] * row.zoom));
    }
    assert.ok(row.contentBounds.width > 0 && row.contentBounds.height > 0 && row.clientPoint.x >= 0 && row.clientPoint.y >= 0
      && row.clientPoint.x * row.zoom < row.contentBounds.width && row.clientPoint.y * row.zoom < row.contentBounds.height);
    const clicks = row.events.filter(event => event.type === 'click');assert.equal(clicks.length, 1);
    assert.ok(clicks[0].at >= row.at && clicks[0].at <= row.observedAt);
  }
  assert.equal(shellIds.size, 1, 'All shell confirmations belong to one actual installed webContents');
  const log = bytes('mouse-633-owner-feedback.log').toString('utf8');
  for (const marker of ['MOUSE_647_NATIVE_PASSWORD_VAULT_PASS', 'MOUSE_633_OWNER_FEEDBACK_PASS']) assert.ok(log.split(/\r?\n/).includes(marker), marker);
  const exits = [...log.matchAll(/^MOUSE_NATIVE_PROCESS_RETURN pid=(\d+) code=(-?\d+) elapsedMs=(\d+)\r?$/gm)];
  assert.equal(exits.length, 1);assert.equal(Number(exits[0][1]), report.pid);assert.equal(Number(exits[0][2]), 0);
  assert.ok(Number(exits[0][3]) > 0 && Number(exits[0][3]) <= 270000);
  const capture = proof.capture;
  assert.equal(capture.filename, 'mouse-647-password-vault.png');assert.equal(capture.source, 'globalCapture.acquire(display)');
  assert.deepEqual(report.captures?.find(row => row.filename === capture.filename), capture);
  for (const [name, sha, size] of [[capture.filename, capture.sha256, capture.pixelSize], [capture.displayFilename, capture.displaySha256, capture.screenPixelSize]]) {
    const raw = bytes(name);assert.equal(digest(raw), sha);
    assert.ok(raw.length >= 33 && raw.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && raw.toString('ascii', 12, 16) === 'IHDR');
    assert.deepEqual({width: raw.readUInt32BE(16), height: raw.readUInt32BE(20)}, size);
    assert.ok(size.width > 0 && size.height > 0 && size.width <= 16384 && size.height <= 16384 && size.width * size.height <= 100000000);
  }
  assert.equal(artifacts.get(capture.filename).bytes, capture.bytes);
  return {schema: 1, version: '6.0.47', platform: 'darwin', arch: 'arm64', status: 'PASS', pid: report.pid,
    physicalUserDeviceVerified: false, systemAuthenticationExercised: false, checks: [...CHECKS],
    fieldInputs: proof.fieldInputs.length, nativeInputs: proof.nativeInputs.length,
    sourceReport: 'mouse-633-owner-feedback.json', sourceLog: 'mouse-633-owner-feedback.log',
    nativeExit: {pid: report.pid, code: 0, elapsedMs: Number(exits[0][3])},
    artifacts: [...artifacts.values()].sort((a, b) => a.file.localeCompare(b.file))};
}
function reader(directory) {
  const root = path.resolve(directory);
  return name => {
    assert.equal(path.basename(name), name);const file = path.join(root, name), stat = fs.lstatSync(file);
    assert.ok(stat.isFile() && !stat.isSymbolicLink() && stat.size <= 32 * 1024 * 1024);return fs.readFileSync(file);
  };
}
function finalize(directory) {
  const result = verify(reader(directory));fs.writeFileSync(path.join(directory, NAME), JSON.stringify(result, null, 2) + '\n');return result;
}
function bind(directory) {
  const read = reader(directory), raw = read(NAME), result = JSON.parse(raw);assert.deepEqual(result, verify(read));
  return {file: NAME, bytes: raw.length, sha256: digest(raw), checks: result.checks, artifacts: result.artifacts};
}
if (require.main === module) {
  finalize(path.resolve(process.argv[2] || '.'));console.log('MOUSE_647_PASSWORDS_ACCEPTANCE_PASS');
}
module.exports = {NAME, CHECKS, verify, finalize, bind};
