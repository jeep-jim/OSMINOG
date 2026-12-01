'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs/promises'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto');
const {packageInfo, installCompanion} = require('./mouse-port-install.cjs');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mouse-port-install-')), resource = path.join(root, 'resources'), tools = path.join(resource, 'port-tools'), directory = path.join(root, 'stable-mouse-port');
  await fs.mkdir(tools, {recursive: true});
  const unsigned = Buffer.from('Owned unsigned fixture; not an installable Android package.');
  const apk = path.join(tools, 'companion-unsigned.apk'), manifest = path.join(tools, 'companion-build.json');
  await fs.writeFile(apk, unsigned);
  const metadata = {schema: 1, packageName: 'black.mouse.port', versionCode: 652, versionName: '6.0.52', apk: {file: 'companion-unsigned.apk', bytes: unsigned.length, sha256: sha(unsigned)}, source: {commit: 'a'.repeat(40), workflowRun: 1}};
  await fs.writeFile(manifest, JSON.stringify(metadata));
  let allowed = true; const signedCalls = [], installed = [], abort = new AbortController();
  const options = {resourcesPath: resource, directory, captureId: 'owned-capture', signal: abort.signal, isAllowed: () => allowed,
    async sign(input) {
      signedCalls.push(input); assert.equal(input.expectedSha256, sha(unsigned)); assert.equal(input.expectedBytes, unsigned.length);
      const bytes = Buffer.concat([unsigned, Buffer.from('\nOwned signing fixture')]); await fs.writeFile(input.outputApk, bytes);
      return {signedApk: input.outputApk, sha256: sha(bytes), bytes: bytes.length, certificateSha256: 'a'.repeat(64), unsignedSha256: sha(unsigned)};
    },
    android: {async installCompanion(value) { installed.push({...value, bytes: await fs.readFile(value.signedApk)}); }},
  };
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  return {root, resource, tools, directory, apk, manifest, metadata, unsigned, options, signedCalls, installed, abort, revoke() { allowed = false; }};
}

test('the installer verifies the bundled and signed bytes, installs the exact capture, and removes its temporary APK', async t => {
  const f = await fixture(t), result = await installCompanion(f.options);
  assert.equal(result.installed, true); assert.equal(f.installed.length, 1); assert.equal(f.installed[0].captureId, 'owned-capture');
  assert.equal(sha(f.installed[0].bytes), result.sha256); assert.equal(result.certificateSha256, 'a'.repeat(64));
  assert.deepEqual(await fs.readFile(f.apk), f.unsigned); assert.deepEqual(await fs.readdir(path.join(f.directory, 'install')), []);
});

test('a corrupted bundle is rejected before the OS signing identity or ADB can be accessed', async t => {
  const f = await fixture(t); await fs.writeFile(f.apk, Buffer.alloc(f.unsigned.length, 1));
  await assert.rejects(installCompanion(f.options), /проверку/);
  assert.equal(f.signedCalls.length, 0); assert.equal(f.installed.length, 0);
});

test('manifest path substitution and symbolic-link APKs are rejected', async t => {
  const f = await fixture(t); f.metadata.apk.file = '../outside.apk'; await fs.writeFile(f.manifest, JSON.stringify(f.metadata));
  await assert.rejects(packageInfo(f.resource), /не соответствует/);
  f.metadata.apk.file = 'companion-unsigned.apk'; await fs.writeFile(f.manifest, JSON.stringify(f.metadata));
  const other = path.join(f.root, 'outside.apk'); await fs.writeFile(other, f.unsigned); await fs.unlink(f.apk); await fs.symlink(other, f.apk);
  await assert.rejects(packageInfo(f.resource), /повреждён/);
});

test('pre-cancelled installation cannot touch the signing identity', async t => {
  const f = await fixture(t); f.abort.abort(); await assert.rejects(installCompanion(f.options), /отменена/);
  assert.equal(f.signedCalls.length, 0); assert.equal(f.installed.length, 0);
});

test('cancellation after signing removes the output and never installs into a replacement session', async t => {
  const f = await fixture(t), sign = f.options.sign;
  f.options.sign = async value => { const result = await sign(value); f.revoke(); return result; };
  await assert.rejects(installCompanion(f.options), /отменена/);
  assert.equal(f.installed.length, 0); assert.deepEqual(await fs.readdir(path.join(f.directory, 'install')), []);
});

test('changed signed output bytes are rejected before ADB installation and the temporary path is removed', async t => {
  const f = await fixture(t), sign = f.options.sign;
  f.options.sign = async value => { const result = await sign(value); await fs.writeFile(value.outputApk, Buffer.alloc(result.bytes, 2)); return result; };
  await assert.rejects(installCompanion(f.options), /не прошёл проверку/);
  assert.equal(f.installed.length, 0); assert.deepEqual(await fs.readdir(path.join(f.directory, 'install')), []);
});

test('an ADB signature conflict is propagated without uninstalling and the temporary output is cleaned', async t => {
  const f = await fixture(t); let installs = 0;
  f.options.android = {async installCompanion() { installs++; throw Error('Installed companion has a different signing identity'); }, async uninstall() { assert.fail('The installer must preserve the existing phone app'); }};
  await assert.rejects(installCompanion(f.options), /different signing identity/);
  assert.equal(installs, 1); assert.deepEqual(await fs.readdir(path.join(f.directory, 'install')), []); assert.deepEqual(await fs.readFile(f.apk), f.unsigned);
});
