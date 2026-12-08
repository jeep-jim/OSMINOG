'use strict';

// OS encryption is explicitly doubled. RSA, DER, APK parsing, hashing, files
// and OpenSSL are real. The optional SDK gate uses the actual built companion.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const run = promisify(execFile);
const {signApk, verifySignedApk, IDENTITY_FILE} = require('./mouse-port-apk-sign.cjs');
const failure = code => error => error?.code === code;
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const u32 = value => { const bytes = Buffer.alloc(4); bytes.writeUInt32LE(value); return bytes; };

function crc32(bytes) {
  let value = 0xffffffff;
  for (const byte of bytes) { value ^= byte; for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ value >>> 1 : value >>> 1; }
  return (value ^ 0xffffffff) >>> 0;
}
function zip(entries, {comment = '', descriptor = false} = {}) {
  const locals = [], central = []; let offset = 0;
  for (const [name, bytes] of entries) {
    const filename = Buffer.from(name), local = Buffer.alloc(30), directory = Buffer.alloc(46), crc = crc32(bytes), flags = descriptor ? 8 : 0;
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(flags, 6);
    if (!descriptor) { local.writeUInt32LE(crc, 14); local.writeUInt32LE(bytes.length, 18); local.writeUInt32LE(bytes.length, 22); }
    local.writeUInt16LE(filename.length, 26);
    const tail = descriptor ? Buffer.concat([u32(0x08074b50), u32(crc), u32(bytes.length), u32(bytes.length)]) : Buffer.alloc(0);
    const body = Buffer.concat([local, filename, bytes, tail]); locals.push(body);
    directory.writeUInt32LE(0x02014b50); directory.writeUInt16LE(20, 4); directory.writeUInt16LE(20, 6); directory.writeUInt16LE(flags, 8);
    directory.writeUInt32LE(crc, 16); directory.writeUInt32LE(bytes.length, 20); directory.writeUInt32LE(bytes.length, 24); directory.writeUInt16LE(filename.length, 28); directory.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([directory, filename])); offset += body.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22), note = Buffer.from(comment);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16); end.writeUInt16LE(note.length, 20);
  return Buffer.concat([...locals, cd, end, note]);
}
function sample(options = {}) {
  return zip([['AndroidManifest.xml', Buffer.from('synthetic XML fixture; not an installable Android app')], ['classes.dex', Buffer.alloc(options.size || 512, 0x79)], ...(options.extra || [])], options);
}
function storage() {
  const key = crypto.randomBytes(32);
  return {available: true, encryptions: 0,
    isEncryptionAvailable() { return this.available; },
    encryptString(value) { this.encryptions++; const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', key, iv); return Buffer.concat([iv, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()]); },
    decryptString(bytes) { const cipher = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12)); cipher.setAuthTag(bytes.subarray(-16)); return Buffer.concat([cipher.update(bytes.subarray(12, -16)), cipher.final()]).toString('utf8'); }
  };
}
async function fixture(t, options = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'mouse-port-sign-test-')), unsignedApk = path.join(directory, 'unsigned.apk'), outputApk = path.join(directory, 'signed.apk');
  const input = sample(options), safeStorage = storage(), identityDirectory = path.join(directory, 'installation', 'mouse-port', 'signing');
  await fs.writeFile(unsignedApk, input);
  t.after(() => fs.rm(directory, {recursive: true, force: true}));
  const args = {unsignedApk, outputApk, identityDirectory, safeStorage, expectedSha256: hash(input), expectedBytes: input.length, platform: 'darwin'};
  return {directory, input, ...args, args, sign: extra => signApk({...args, ...extra})};
}

// A separate, read-only test parser locates fields and recomputes the format's
// digest without importing the writer's length-prefix or digest helpers.
function parsed(bytes) {
  let eocd = bytes.length - 22;
  while (eocd >= 0 && !(bytes.readUInt32LE(eocd) === 0x06054b50 && eocd + 22 + bytes.readUInt16LE(eocd + 20) === bytes.length)) eocd--;
  assert.ok(eocd >= 0);
  const central = bytes.readUInt32LE(eocd + 16), size = Number(bytes.readBigUInt64LE(central - 24)), start = central - size - 8;
  assert.equal(bytes.subarray(central - 16, central).toString(), 'APK Sig Block 42'); assert.equal(Number(bytes.readBigUInt64LE(start)), size);
  assert.equal(bytes.readUInt32LE(start + 16), 0x7109871a);
  const fields = source => {
    let position = 0;
    return {read() { const length = source.readUInt32LE(position); position += 4; const result = source.subarray(position, position + length); assert.equal(result.length, length); position += length; return result; }, end() { assert.equal(position, source.length); }};
  };
  const pairLength = Number(bytes.readBigUInt64LE(start + 8)), all = fields(bytes.subarray(start + 20, start + 16 + pairLength)), signers = fields(all.read()); all.end();
  const signer = fields(signers.read()); signers.end(); const signedData = signer.read(), signatures = fields(signer.read()), publicKey = signer.read(); signer.end();
  const signatureRecord = signatures.read(); signatures.end(); const signatureAlgorithm = signatureRecord.readUInt32LE(0), signatureFields = fields(signatureRecord.subarray(4)), signature = signatureFields.read(); signatureFields.end();
  const data = fields(signedData), digests = fields(data.read()), certificates = fields(data.read()), attributes = data.read(); data.end();
  const digestRecord = digests.read(); digests.end(); const digestAlgorithm = digestRecord.readUInt32LE(0), digestFields = fields(digestRecord.subarray(4)), digest = digestFields.read(); digestFields.end();
  const certificate = certificates.read(); certificates.end(); assert.equal(attributes.length, 0);
  return {start, central, eocd, signedData, signature, signatureAlgorithm, digestAlgorithm, publicKey, certificate, digest};
}
function referenceDigest(bytes, p) {
  const eocd = Buffer.from(bytes.subarray(p.eocd)); eocd.writeUInt32LE(p.start, 16);
  const hashes = [];
  for (const section of [bytes.subarray(0, p.start), bytes.subarray(p.central, p.eocd), eocd]) {
    const count = Math.ceil(section.length / 1048576);
    for (let i = 0; i < count; i++) {
      const payload = section.subarray(i * 1048576, (i + 1) * 1048576), message = Buffer.alloc(5 + payload.length);
      message[0] = 0xa5; message.writeUInt32LE(payload.length, 1); payload.copy(message, 5); hashes.push(crypto.createHash('sha256').update(message).digest());
    }
  }
  const root = Buffer.concat([Buffer.from([0x5a]), u32(hashes.length), ...hashes]); return crypto.createHash('sha256').update(root).digest();
}

test('v2 signs all three ZIP sections, preserves input/alignment, and contains an independently verifiable RSA certificate', async t => {
  const f = await fixture(t, {size: 2 * 1048576 + 37, comment: 'EOCD comment is signed', descriptor: true}), result = await f.sign(), bytes = await fs.readFile(f.outputApk), p = parsed(bytes);
  assert.deepEqual(await fs.readFile(f.unsignedApk), f.input); assert.equal(result.unsignedSha256, hash(f.input)); assert.equal(result.sha256, hash(bytes)); assert.equal(result.bytes, bytes.length);
  assert.equal(result.scheme, 'v2'); assert.equal(result.identityCreated, true);
  assert.equal(p.signatureAlgorithm, 0x0103); assert.equal(p.digestAlgorithm, 0x0103); assert.deepEqual(p.digest, referenceDigest(bytes, p));
  const certificate = new crypto.X509Certificate(p.certificate), publicKey = crypto.createPublicKey({key: p.publicKey, type: 'spki', format: 'der'});
  assert.equal(certificate.ca, false); assert.ok(certificate.verify(publicKey)); assert.equal(certificate.subject, certificate.issuer);
  assert.equal(publicKey.asymmetricKeyDetails.modulusLength, 2048); assert.equal(publicKey.asymmetricKeyDetails.publicExponent, 65537n);
  assert.deepEqual(certificate.publicKey.export({format: 'der', type: 'spki'}), p.publicKey);
  assert.ok(crypto.verify('sha256', p.signedData, {key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING}, p.signature));
  assert.equal(result.certificateSha256, hash(p.certificate)); assert.equal(result.publicKeySha256, hash(p.publicKey));
  const unsignedCentral = f.input.readUInt32LE(f.input.length - Buffer.byteLength('EOCD comment is signed') - 6);
  assert.deepEqual(bytes.subarray(0, p.start), f.input.subarray(0, unsignedCentral));
  const keyFile = path.join(f.identityDirectory, IDENTITY_FILE), saved = await fs.readFile(keyFile);
  if (process.platform === 'win32') { const handle = await fs.open(keyFile, 'r'); try { assert.equal((await require('./mouse-windows-private.cjs').file(handle, keyFile)).private, true); } finally { await handle.close(); } }
  else assert.equal((await fs.stat(keyFile)).mode & 0o777, 0o600);
  const plain = JSON.parse(f.safeStorage.decryptString(saved.subarray(saved.indexOf(10) + 1)));
  assert.ok(!saved.includes(Buffer.from(plain.privateKey))); assert.ok(!saved.includes(Buffer.from('PRIVATE KEY'))); plain.privateKey = '';
});

test('OpenSSL parses DER, verifies its self-signature and confirms RSA/SHA256 and a century-spanning validity', async t => {
  const f = await fixture(t); await f.sign(); const p = parsed(await fs.readFile(f.outputApk)), derFile = path.join(f.directory, 'certificate.der'), pemFile = path.join(f.directory, 'certificate.pem');
  await fs.writeFile(derFile, p.certificate); await fs.writeFile(pemFile, new crypto.X509Certificate(p.certificate).toString());
  const options = {timeout: process.platform === 'win32' ? 30000 : 10000, maxBuffer: 65536, windowsHide: true};
  let binary = 'openssl';
  if (process.platform === 'win32') {
    const located = await run('where.exe', ['openssl'], options);
    binary = located.stdout.split(/\r?\n/).find(line => line.trim())?.trim();
    assert.ok(binary && path.win32.isAbsolute(binary), 'The actual Windows OpenSSL oracle must resolve to an absolute executable');
  }
  const version = await run(binary, ['version'], options); t.diagnostic('OpenSSL oracle: ' + binary + ' — ' + version.stdout.trim());
  const report = await run(binary, ['x509', '-inform', 'DER', '-in', derFile, '-noout', '-text'], options);
  assert.match(report.stdout, /sha256WithRSAEncryption/); assert.match(report.stdout, /Public-Key: \(2048 bit\)/); assert.match(report.stdout, /Digital Signature/); assert.match(report.stdout, /CA:FALSE/);
  const checked = await run(binary, ['verify', '-check_ss_sig', '-CAfile', pemFile, pemFile], options); assert.match(checked.stdout, /: OK/);
  const x509 = new crypto.X509Certificate(p.certificate); assert.ok(Date.parse(x509.validTo) > Date.now() + 99 * 365 * 86400000);
});

test('updates reuse the identical installation certificate and deterministic APK bytes, independent of account profiles', async t => {
  const f = await fixture(t), first = await f.sign(), keyFile = path.join(f.identityDirectory, IDENTITY_FILE), identity = await fs.readFile(keyFile), before = await fs.readFile(f.outputApk);
  const next = await f.sign({outputApk: path.join(f.directory, 'updated.apk')});
  assert.equal(next.identityCreated, false); assert.equal(next.certificateSha256, first.certificateSha256); assert.equal(next.sha256, first.sha256);
  assert.deepEqual(await fs.readFile(next.signedApk), before); assert.deepEqual(await fs.readFile(keyFile), identity); assert.equal(f.safeStorage.encryptions, 1);
  const changed = sample({size: 8192}); await fs.writeFile(f.unsignedApk, changed);
  const upgrade = await f.sign({expectedSha256: hash(changed), expectedBytes: changed.length}); assert.equal(upgrade.certificateSha256, first.certificateSha256); assert.notEqual(upgrade.sha256, first.sha256);
  const anotherMac = await f.sign({identityDirectory: path.join(f.directory, 'different-installation'), expectedSha256: hash(changed), expectedBytes: changed.length});
  assert.notEqual(anotherMac.certificateSha256, first.certificateSha256);
});

test('altered content, central directory, EOCD comment, certificate, public key and signature all fail verification', async t => {
  const f = await fixture(t, {comment: 'protected comment'}); await f.sign(); const bytes = await fs.readFile(f.outputApk), p = parsed(bytes);
  const offset = view => view.byteOffset - bytes.byteOffset;
  for (const at of [31 + Buffer.byteLength('AndroidManifest.xml'), p.central + 12, bytes.length - 1, offset(p.certificate) + p.certificate.length - 4, offset(p.publicKey) + p.publicKey.length - 8, offset(p.signature) + 5, offset(p.digest) + 2]) {
    const changed = Buffer.from(bytes); changed[at] ^= 1; await assert.rejects(verifySignedApk(changed), failure('MOUSE_PORT_SIGN_VERIFY'));
  }
});

test('a manifest mismatch and pre-signed APK are rejected before any identity access', async t => {
  const f = await fixture(t); await assert.rejects(f.sign({expectedSha256: '0'.repeat(64)}), failure('MOUSE_PORT_SIGN_HASH'));
  await assert.rejects(f.sign({expectedBytes: f.input.length + 1}), failure('MOUSE_PORT_SIGN_HASH'));
  await assert.rejects(f.sign({validateUnsigned: async () => false}), failure('MOUSE_PORT_SIGN_HASH'));
  await assert.rejects(fs.stat(f.identityDirectory), {code: 'ENOENT'}); assert.equal(f.safeStorage.encryptions, 0);
  await f.sign(); const signed = await fs.readFile(f.outputApk), signedPath = path.join(f.directory, 'already-signed.apk'); await fs.writeFile(signedPath, signed);
  await assert.rejects(f.sign({unsignedApk: signedPath, expectedSha256: hash(signed), expectedBytes: signed.length}), failure('MOUSE_PORT_SIGN_ALREADY_SIGNED'));
  const jarSigned = sample({extra: [['META-INF/RELEASE.SF', Buffer.from('Signature-Version: 1.0')]]}); await fs.writeFile(f.unsignedApk, jarSigned);
  await assert.rejects(f.sign({expectedSha256: hash(jarSigned), expectedBytes: jarSigned.length}), failure('MOUSE_PORT_SIGN_ALREADY_SIGNED'));
});

test('malformed/ZIP64/multidisk/duplicate ZIP input cannot be signed, and input cannot be replaced in place', async t => {
  const f = await fixture(t);
  const bad = [bytes => bytes.writeUInt16LE(1, bytes.length - 18), bytes => bytes.writeUInt32LE(0xffffffff, bytes.length - 6), bytes => bytes.writeUInt32LE(0, 0), bytes => bytes.writeUInt32LE(0, bytes.length - 10)];
  for (const mutate of bad) {
    const bytes = Buffer.from(f.input); mutate(bytes); await fs.writeFile(f.unsignedApk, bytes);
    await assert.rejects(f.sign({expectedSha256: hash(bytes), expectedBytes: bytes.length}), failure('MOUSE_PORT_SIGN_APK')); assert.deepEqual(await fs.readFile(f.unsignedApk), bytes);
  }
  const duplicate = sample({extra: [['classes.dex', Buffer.alloc(8)]]}); await fs.writeFile(f.unsignedApk, duplicate);
  await assert.rejects(f.sign({expectedSha256: hash(duplicate), expectedBytes: duplicate.length}), failure('MOUSE_PORT_SIGN_APK'));
  await assert.rejects(f.sign({outputApk: f.unsignedApk}), failure('MOUSE_PORT_SIGN_INPUT')); await assert.rejects(fs.stat(f.identityDirectory), {code: 'ENOENT'});
});

test('unavailable OS encryption, corrupt identity, decryption failure and symlink never cause silent key replacement', async t => {
  const f = await fixture(t); f.safeStorage.available = false;
  await assert.rejects(f.sign(), failure('MOUSE_PORT_SIGN_KEYCHAIN')); await assert.rejects(fs.stat(f.identityDirectory), {code: 'ENOENT'});
  f.safeStorage.available = true; await f.sign(); const keyFile = path.join(f.identityDirectory, IDENTITY_FILE), original = await fs.readFile(keyFile);
  f.safeStorage.decryptString = () => { throw Error('secret native error'); };
  await assert.rejects(f.sign(), error => error.code === 'MOUSE_PORT_SIGN_KEYCHAIN' && !error.message.includes('secret')); assert.deepEqual(await fs.readFile(keyFile), original);
  await fs.writeFile(keyFile, Buffer.from('damaged'), {mode: 0o600}); await assert.rejects(f.sign(), failure('MOUSE_PORT_SIGN_IDENTITY')); assert.equal((await fs.readFile(keyFile)).toString(), 'damaged');
  await fs.unlink(keyFile); const target = path.join(f.directory, 'foreign-key'); await fs.writeFile(target, original, {mode: 0o600}); await fs.symlink(target, keyFile);
  await assert.rejects(f.sign()); assert.deepEqual(await fs.readFile(target), original); assert.equal(f.safeStorage.encryptions, 1);
});

test('concurrent initialization converges on one stable key and a cross-process create race never overwrites the winner', async t => {
  const f = await fixture(t);
  const [first, second] = await Promise.all([f.sign(), f.sign({outputApk: path.join(f.directory, 'second.apk')})]);
  assert.equal(first.certificateSha256, second.certificateSha256); assert.equal(f.safeStorage.encryptions, 1);
  const seed = await fs.readFile(path.join(f.identityDirectory, IDENTITY_FILE)), targetDirectory = path.join(f.directory, 'raced');
  const fsImpl = {...fs, link: async (_from, to) => { await fs.writeFile(to, seed, {flag: 'wx', mode: 0o600}); throw Object.assign(Error('existing'), {code: 'EEXIST'}); }};
  const raced = await f.sign({identityDirectory: targetDirectory, fsImpl}); assert.equal(raced.identityCreated, false); assert.equal(raced.certificateSha256, first.certificateSha256);
  assert.deepEqual(await fs.readFile(path.join(targetDirectory, IDENTITY_FILE)), seed);
});

test('cancellation while output is staged preserves the previous output and stable key, and removes the temporary file', async t => {
  const f = await fixture(t); await f.sign(); const previous = await fs.readFile(f.outputApk), key = await fs.readFile(path.join(f.identityDirectory, IDENTITY_FILE));
  const controller = new AbortController(); let entered, release;
  const waiting = new Promise(resolve => { entered = resolve; }), resumed = new Promise(resolve => { release = resolve; });
  const fsImpl = {...fs, open: async (...args) => {
    const handle = await fs.open(...args);
    if (String(args[0]).startsWith(f.outputApk + '.') && String(args[0]).endsWith('.tmp')) return new Proxy(handle, {get(target, property) {
      if (property === 'writeFile') return async bytes => { await target.writeFile(bytes); entered(); await resumed; };
      const value = Reflect.get(target, property); return typeof value === 'function' ? value.bind(target) : value;
    }});
    return handle;
  }};
  const pending = f.sign({fsImpl, signal: controller.signal}), rejected = assert.rejects(pending, failure('MOUSE_PORT_SIGN_CANCELLED'));
  await waiting; controller.abort(); release(); await rejected;
  assert.deepEqual(await fs.readFile(f.outputApk), previous); assert.deepEqual(await fs.readFile(path.join(f.identityDirectory, IDENTITY_FILE)), key);
  assert.ok(!(await fs.readdir(f.directory)).some(name => name.endsWith('.tmp')));
});

test('failed identity/output commit preserves existing files and redacts filesystem errors', async t => {
  const f = await fixture(t), fsImpl = {...fs, link: async () => { throw Error('PRIVATE KEY debug material'); }};
  await assert.rejects(f.sign({fsImpl}), error => error.code === 'MOUSE_PORT_SIGN_IO' && !error.message.includes('PRIVATE'));
  await assert.rejects(fs.stat(path.join(f.identityDirectory, IDENTITY_FILE)), {code: 'ENOENT'}); assert.deepEqual(await fs.readdir(f.identityDirectory), []);
  await f.sign(); const previous = await fs.readFile(f.outputApk), key = await fs.readFile(path.join(f.identityDirectory, IDENTITY_FILE));
  await assert.rejects(f.sign({fsImpl: {...fs, rename: async () => { throw Error('disk full'); }}}), failure('MOUSE_PORT_SIGN_IO'));
  assert.deepEqual(await fs.readFile(f.outputApk), previous); assert.deepEqual(await fs.readFile(path.join(f.identityDirectory, IDENTITY_FILE)), key);
});

const sdkRequested = process.env.MOUSE_PORT_REQUIRE_APKSIGNER === '1' || !!process.env.MOUSE_PORT_UNSIGNED_APK || !!process.env.MOUSE_PORT_APKSIGNER;
test('SDK apksigner validates the actual companion and rejects a modified protected ZIP byte', {skip: !sdkRequested}, async t => {
  assert.ok(process.env.MOUSE_PORT_UNSIGNED_APK && process.env.MOUSE_PORT_APKSIGNER, 'CI must provide the built unsigned companion and pinned SDK apksigner');
  const f = await fixture(t), actual = await fs.readFile(process.env.MOUSE_PORT_UNSIGNED_APK); await fs.writeFile(f.unsignedApk, actual);
  const result = await f.sign({expectedSha256: hash(actual), expectedBytes: actual.length});
  const options = {timeout: 30000, maxBuffer: 262144};
  const verified = await run(process.env.MOUSE_PORT_APKSIGNER, ['verify', '--verbose', '--print-certs', '--min-sdk-version', '26', result.signedApk], options);
  assert.match(verified.stdout, /Verified using v2 scheme[^\n]*true/i); assert.match(verified.stdout.toLowerCase().replace(/:/g, ''), new RegExp(result.certificateSha256));
  const bytes = await fs.readFile(f.outputApk), p = parsed(bytes); let cursor = p.central, payload = -1;
  while (cursor < p.eocd) {
    const nameLength = bytes.readUInt16LE(cursor + 28), name = bytes.subarray(cursor + 46, cursor + 46 + nameLength).toString();
    if (name === 'classes.dex') { const local = bytes.readUInt32LE(cursor + 42); payload = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28) + 8; break; }
    cursor += 46 + nameLength + bytes.readUInt16LE(cursor + 30) + bytes.readUInt16LE(cursor + 32);
  }
  assert.ok(payload > 0 && payload < p.start); bytes[payload] ^= 1; const tampered = path.join(f.directory, 'tampered.apk'); await fs.writeFile(tampered, bytes);
  await assert.rejects(run(process.env.MOUSE_PORT_APKSIGNER, ['verify', '--min-sdk-version', '26', tampered], options));
});
