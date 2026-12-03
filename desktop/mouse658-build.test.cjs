'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const base = require('./mouse-build.cjs');
const current = require('./mouse658-build.cjs');
const windows = require('./mouse-windows-build.cjs');

test('the dedicated Mac58 config preserves application and update identities', () => {
  assert.equal(current.extraMetadata.version, '6.0.58');
  assert.equal(current.extraMetadata.author, 'Mouse');
  assert.match(current.extraMetadata.description, /^Mouse — /);
  for (const key of ['name', 'main', 'homepage']) assert.equal(current.extraMetadata[key], base.extraMetadata[key]);
  for (const key of ['appId', 'productName', 'artifactName', 'afterPack', 'beforePack']) assert.equal(current[key], base[key]);
  assert.deepEqual(current.mac, base.mac);
  assert.deepEqual(current.asarUnpack, base.asarUnpack);
  assert.equal(current.publish, null);
  assert.equal(current.mac.identity, '-');
  assert.equal(current.mac.hardenedRuntime, true);
  assert.equal(current.mac.notarize, false);
  assert.ok(current.mac.target.every(target => target.arch.length === 1 && target.arch[0] === 'arm64'));
});

test('all retained production files and version58 installed acceptance producers are packaged', () => {
  for (const file of base.files) assert.ok(current.files.includes(file), file);
  assert.ok(current.files.includes('mouse-658-*.cjs'));
  assert.ok(current.files.includes('!mouse-658-*.test.cjs'));
  for (const name of ['account', 'ui', 'polish', 'sync', 'flash', 'vault', 'welcome']) {
    assert.ok(fs.statSync(path.join(__dirname, 'mouse-658-' + name + '-smoke.cjs')).isFile(), name);
  }
  assert.equal(require('./mouse-658-account-smoke.cjs').versionFor('darwin'), '6.0.58');
  assert.equal(require('./mouse-658-flash-smoke.cjs').constants.VERSION, '6.0.58');
});

test('the historical Mac56 and Windows56 configurations retain their exact versions', () => {
  assert.equal(base.extraMetadata.version, '6.0.56');
  assert.equal(windows.extraMetadata.version, '6.0.56');
  assert.equal(current.win, undefined);
  assert.equal(current.nsis, undefined);
  assert.ok(!windows.files.includes('mouse-658-*.cjs'));
});
