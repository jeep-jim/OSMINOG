'use strict';

// Main-process, local-installation signer. Format: Android APK Signature Scheme v2.
// https://source.android.com/docs/security/features/apksigning/v2
// X.509 fields: https://www.rfc-editor.org/rfc/rfc5280#section-4.1
// No SDK, subprocess, remote service, project signing key or account identity.
const fs = require('node:fs/promises');
const {constants: fileConstants} = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {promisify} = require('node:util');
const {setImmediate: yieldTurn} = require('node:timers/promises');

const generateKeyPair = promisify(crypto.generateKeyPair);
const MAX_APK_BYTES = 64 * 1024 * 1024, MAX_IDENTITY_BYTES = 32 * 1024, CHUNK_BYTES = 1024 * 1024;
const IDENTITY_FILE = 'apk-signing-key.enc';
const IDENTITY_MAGIC = Buffer.from('MOUSE-PORT-APK-KEY-1\n');
const BLOCK_MAGIC = Buffer.from('APK Sig Block 42');
const V2_ID = 0x7109871a, SIGNATURE_ALGORITHM = 0x0103;
const queues = new Map();
const MESSAGES = Object.freeze({
  MOUSE_PORT_SIGN_INPUT: 'Недопустимые параметры локальной подписи Port.',
  MOUSE_PORT_SIGN_CANCELLED: 'Подпись приложения Port отменена.',
  MOUSE_PORT_SIGN_HASH: 'Файл приложения Port не совпадает с манифестом этой сборки.',
  MOUSE_PORT_SIGN_APK: 'Формат приложения Port не поддерживается или повреждён.',
  MOUSE_PORT_SIGN_ALREADY_SIGNED: 'Для локальной подписи нужен исходный неподписанный APK Port.',
  MOUSE_PORT_SIGN_KEYCHAIN: 'Не удалось открыть защищённое хранилище компьютера. Локальный ключ Port не заменён.',
  MOUSE_PORT_SIGN_IDENTITY: 'Не удалось проверить сохранённый ключ Port. Новый ключ автоматически не создаётся.',
  MOUSE_PORT_SIGN_VERIFY: 'Проверка локальной подписи Port не пройдена.',
  MOUSE_PORT_SIGN_IO: 'Не удалось прочитать или сохранить локальное приложение Port.'
});
function fail(code) { const known = Object.hasOwn(MESSAGES, code || '') ? code : 'MOUSE_PORT_SIGN_IO'; return Object.assign(new Error(MESSAGES[known]), {code: known}); }
function sha256(bytes) { return crypto.createHash('sha256').update(bytes).digest(); }
function u32(value) { const bytes = Buffer.alloc(4); bytes.writeUInt32LE(value); return bytes; }
function u64(value) { const bytes = Buffer.alloc(8); bytes.writeBigUInt64LE(BigInt(value)); return bytes; }
function lp(bytes) { return Buffer.concat([u32(bytes.length), bytes]); }
function exactKeys(value, keys) { return value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key)); }
function absolute(value) { return typeof value === 'string' && value.length <= 4096 && !value.includes('\0') && path.isAbsolute(value); }
function guardFor(signal, isAllowed) { return () => { if (signal?.aborted || !isAllowed()) throw fail('MOUSE_PORT_SIGN_CANCELLED'); }; }

function zipSections(bytes, {unsigned = false} = {}) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 22 || bytes.length > MAX_APK_BYTES + 65536) throw fail('MOUSE_PORT_SIGN_APK');
  let eocd = -1;
  for (let at = bytes.length - 22, floor = Math.max(0, at - 65535); at >= floor; at--) {
    if (bytes.readUInt32LE(at) === 0x06054b50 && at + 22 + bytes.readUInt16LE(at + 20) === bytes.length) { eocd = at; break; }
  }
  if (eocd < 0 || bytes.readUInt16LE(eocd + 4) !== 0 || bytes.readUInt16LE(eocd + 6) !== 0) throw fail('MOUSE_PORT_SIGN_APK');
  const count = bytes.readUInt16LE(eocd + 10), centralSize = bytes.readUInt32LE(eocd + 12), central = bytes.readUInt32LE(eocd + 16);
  if (!count || count > 16384 || bytes.readUInt16LE(eocd + 8) !== count || centralSize === 0xffffffff || central === 0xffffffff
    || central + centralSize !== eocd || central < 30 || eocd >= 20 && bytes.readUInt32LE(eocd - 20) === 0x07064b50) throw fail('MOUSE_PORT_SIGN_APK');
  const hasBlock = central >= 24 && bytes.subarray(central - 16, central).equals(BLOCK_MAGIC);
  if (unsigned && hasBlock) throw fail('MOUSE_PORT_SIGN_ALREADY_SIGNED');
  let contentEnd = central;
  if (hasBlock) {
    const size = bytes.readBigUInt64LE(central - 24);
    if (size < 24n || size > BigInt(central - 8)) throw fail('MOUSE_PORT_SIGN_APK');
    contentEnd = central - Number(size) - 8;
    if (bytes.readBigUInt64LE(contentEnd) !== size) throw fail('MOUSE_PORT_SIGN_APK');
  }
  const decoder = new TextDecoder('utf-8', {fatal: true}), names = new Set(), ranges = [];
  let at = central, expanded = 0;
  for (let index = 0; index < count; index++) {
    if (at + 46 > eocd || bytes.readUInt32LE(at) !== 0x02014b50) throw fail('MOUSE_PORT_SIGN_APK');
    const flags = bytes.readUInt16LE(at + 8), method = bytes.readUInt16LE(at + 10), crc = bytes.readUInt32LE(at + 16);
    const compressed = bytes.readUInt32LE(at + 20), plain = bytes.readUInt32LE(at + 24);
    const nameLength = bytes.readUInt16LE(at + 28), extraLength = bytes.readUInt16LE(at + 30), commentLength = bytes.readUInt16LE(at + 32);
    const end = at + 46 + nameLength + extraLength + commentLength, local = bytes.readUInt32LE(at + 42);
    if (!nameLength || end > eocd || flags & 0x2041 || ![0, 8].includes(method) || compressed === 0xffffffff || plain === 0xffffffff
      || local === 0xffffffff || bytes.readUInt16LE(at + 34) !== 0 || local + 30 > contentEnd || bytes.readUInt32LE(local) !== 0x04034b50) throw fail('MOUSE_PORT_SIGN_APK');
    let name; try { name = decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength)); } catch { throw fail('MOUSE_PORT_SIGN_APK'); }
    if (name.includes('\0') || name.includes('\\') || name.startsWith('/') || name.split('/').includes('..') || names.has(name)) throw fail('MOUSE_PORT_SIGN_APK');
    if (unsigned && /^META-INF\/[^/]+\.(SF|RSA|DSA|EC)$/i.test(name)) throw fail('MOUSE_PORT_SIGN_ALREADY_SIGNED');
    names.add(name); expanded += plain;
    if (expanded > 256 * 1024 * 1024) throw fail('MOUSE_PORT_SIGN_APK');
    const localNameLength = bytes.readUInt16LE(local + 26), localExtraLength = bytes.readUInt16LE(local + 28), data = local + 30 + localNameLength + localExtraLength;
    if (bytes.readUInt16LE(local + 6) !== flags || bytes.readUInt16LE(local + 8) !== method || data + compressed > contentEnd
      || !bytes.subarray(local + 30, local + 30 + localNameLength).equals(bytes.subarray(at + 46, at + 46 + nameLength))) throw fail('MOUSE_PORT_SIGN_APK');
    let localEnd = data + compressed;
    if (flags & 8) {
      if (localEnd + 12 > contentEnd) throw fail('MOUSE_PORT_SIGN_APK');
      const descriptor = bytes.readUInt32LE(localEnd) === 0x08074b50 ? localEnd + 4 : localEnd;
      if (descriptor + 12 > contentEnd || bytes.readUInt32LE(descriptor) !== crc || bytes.readUInt32LE(descriptor + 4) !== compressed || bytes.readUInt32LE(descriptor + 8) !== plain) throw fail('MOUSE_PORT_SIGN_APK');
      localEnd = descriptor + 12;
    } else if (bytes.readUInt32LE(local + 14) !== crc || bytes.readUInt32LE(local + 18) !== compressed || bytes.readUInt32LE(local + 22) !== plain) throw fail('MOUSE_PORT_SIGN_APK');
    for (let extra = at + 46 + nameLength, extraEnd = extra + extraLength; extra < extraEnd;) {
      if (extra + 4 > extraEnd || bytes.readUInt16LE(extra) === 0x0001) throw fail('MOUSE_PORT_SIGN_APK');
      extra += 4 + bytes.readUInt16LE(extra + 2); if (extra > extraEnd) throw fail('MOUSE_PORT_SIGN_APK');
    }
    ranges.push([local, localEnd]); at = end;
  }
  if (at !== eocd || !names.has('AndroidManifest.xml') || !names.has('classes.dex')) throw fail('MOUSE_PORT_SIGN_APK');
  ranges.sort((a, b) => a[0] - b[0]);
  if (ranges[0][0] !== 0 || ranges.some((range, index) => index && range[0] < ranges[index - 1][1])) throw fail('MOUSE_PORT_SIGN_APK');
  return {central, centralSize, eocd, contentEnd, hasBlock};
}

async function contentDigest(bytes, sections, guard = () => {}) {
  const end = Buffer.from(bytes.subarray(sections.eocd)); end.writeUInt32LE(sections.contentEnd, 16);
  const sectionsToHash = [bytes.subarray(0, sections.contentEnd), bytes.subarray(sections.central, sections.eocd), end], digests = [];
  for (const section of sectionsToHash) for (let offset = 0; offset < section.length; offset += CHUNK_BYTES) {
    guard(); const chunk = section.subarray(offset, offset + CHUNK_BYTES);
    digests.push(crypto.createHash('sha256').update(Buffer.from([0xa5])).update(u32(chunk.length)).update(chunk).digest());
    if (digests.length % 4 === 0) { await yieldTurn(); guard(); }
  }
  return crypto.createHash('sha256').update(Buffer.from([0x5a])).update(u32(digests.length)).update(Buffer.concat(digests)).digest();
}

class Fields {
  constructor(bytes) { this.bytes = bytes; this.offset = 0; }
  u32() { if (this.offset + 4 > this.bytes.length) throw fail('MOUSE_PORT_SIGN_VERIFY'); const value = this.bytes.readUInt32LE(this.offset); this.offset += 4; return value; }
  bytes32() { const length = this.u32(); if (length > this.bytes.length - this.offset) throw fail('MOUSE_PORT_SIGN_VERIFY'); const value = this.bytes.subarray(this.offset, this.offset + length); this.offset += length; return value; }
  end() { if (this.offset !== this.bytes.length) throw fail('MOUSE_PORT_SIGN_VERIFY'); }
}
async function verifySignedApk(bytes, {signal, isAllowed = () => true} = {}) {
  const guard = guardFor(signal, isAllowed); guard();
  try {
    const sections = zipSections(bytes); if (!sections.hasBlock) throw fail('MOUSE_PORT_SIGN_VERIFY');
    let v2 = null;
    for (let offset = sections.contentEnd + 8, end = sections.central - 24; offset < end;) {
      if (offset + 12 > end) throw fail('MOUSE_PORT_SIGN_VERIFY');
      const length = bytes.readBigUInt64LE(offset); if (length < 4n || length > BigInt(end - offset - 8)) throw fail('MOUSE_PORT_SIGN_VERIFY');
      const id = bytes.readUInt32LE(offset + 8), next = offset + 8 + Number(length);
      if (id !== V2_ID || v2) throw fail('MOUSE_PORT_SIGN_VERIFY'); // This writer emits exactly one v2 signer/block.
      v2 = bytes.subarray(offset + 12, next); offset = next;
    }
    if (!v2) throw fail('MOUSE_PORT_SIGN_VERIFY');
    const container = new Fields(v2), signers = new Fields(container.bytes32()); container.end();
    const signer = new Fields(signers.bytes32()); signers.end();
    const signedData = signer.bytes32(), signatures = new Fields(signer.bytes32()), publicKey = signer.bytes32(); signer.end();
    const signature = new Fields(signatures.bytes32()); signatures.end();
    const algorithm = signature.u32(), signatureBytes = signature.bytes32(); signature.end();
    if (algorithm !== SIGNATURE_ALGORITHM || signatureBytes.length !== 256) throw fail('MOUSE_PORT_SIGN_VERIFY');
    const key = crypto.createPublicKey({key: publicKey, format: 'der', type: 'spki'});
    if (key.asymmetricKeyType !== 'rsa' || key.asymmetricKeyDetails?.modulusLength !== 2048
      || !crypto.verify('sha256', signedData, {key, padding: crypto.constants.RSA_PKCS1_PADDING}, signatureBytes)) throw fail('MOUSE_PORT_SIGN_VERIFY');
    const data = new Fields(signedData), digests = new Fields(data.bytes32()), certificates = new Fields(data.bytes32()), attributes = data.bytes32(); data.end();
    const digest = new Fields(digests.bytes32()); digests.end();
    if (digest.u32() !== algorithm) throw fail('MOUSE_PORT_SIGN_VERIFY'); const expected = digest.bytes32(); digest.end();
    const certificate = certificates.bytes32(); certificates.end();
    if (attributes.length || expected.length !== 32) throw fail('MOUSE_PORT_SIGN_VERIFY');
    const x509 = new crypto.X509Certificate(certificate);
    // An APK's self-signed end-entity is not a certificate authority. Validate
    // its actual self-signature; CA-issuer/keyCertSign checks do not apply.
    if (!x509.raw.equals(certificate) || !x509.publicKey.export({format: 'der', type: 'spki'}).equals(publicKey) || !x509.verify(key) || x509.subject !== x509.issuer) throw fail('MOUSE_PORT_SIGN_VERIFY');
    const actual = await contentDigest(bytes, sections, guard); guard();
    if (!crypto.timingSafeEqual(actual, expected)) throw fail('MOUSE_PORT_SIGN_VERIFY');
    return {scheme: 'v2', certificateSha256: sha256(certificate).toString('hex'), publicKeySha256: sha256(publicKey).toString('hex'), contentSha256: actual.toString('hex')};
  } catch (error) { throw fail(error?.code === 'MOUSE_PORT_SIGN_CANCELLED' ? error.code : 'MOUSE_PORT_SIGN_VERIFY'); }
}

function der(tag, value) {
  let length;
  if (value.length < 128) length = Buffer.from([value.length]);
  else { const parts = []; for (let size = value.length; size; size >>>= 8) parts.unshift(size & 255); length = Buffer.from([0x80 | parts.length, ...parts]); }
  return Buffer.concat([Buffer.from([tag]), length, value]);
}
function sequence(...values) { return der(0x30, Buffer.concat(values)); }
function integer(bytes) { let at = 0; while (at < bytes.length - 1 && bytes[at] === 0) at++; const value = bytes.subarray(at); return der(2, value[0] & 0x80 ? Buffer.concat([Buffer.from([0]), value]) : value); }
function certificateTime(date) { const year = date.getUTCFullYear(), value = date.toISOString().slice(0, 19).replace(/[-:T]/g, '') + 'Z'; return der(year >= 1950 && year < 2050 ? 0x17 : 0x18, Buffer.from(year >= 1950 && year < 2050 ? value.slice(2) : value, 'ascii')); }
function makeCertificate(privateKey, publicKey, now) {
  const algorithm = Buffer.from('300d06092a864886f70d01010b0500', 'hex'); // sha256WithRSAEncryption, NULL parameters.
  const name = sequence(der(0x31, sequence(Buffer.from('0603550403', 'hex'), der(0x0c, Buffer.from('Mouse Port local installation')))));
  const before = new Date(now - 86400000), after = new Date(now); after.setUTCFullYear(after.getUTCFullYear() + 100);
  const serial = crypto.randomBytes(20); serial[0] &= 0x7f; serial[0] |= 1;
  const basicConstraints = sequence(Buffer.from('0603551d13', 'hex'), Buffer.from('0101ff', 'hex'), der(4, sequence()));
  const keyUsage = sequence(Buffer.from('0603551d0f', 'hex'), Buffer.from('0101ff', 'hex'), der(4, Buffer.from('03020780', 'hex')));
  const tbs = sequence(der(0xa0, integer(Buffer.from([2]))), integer(serial), algorithm, name,
    sequence(certificateTime(before), certificateTime(after)), name, publicKey, der(0xa3, sequence(basicConstraints, keyUsage)));
  const signature = crypto.sign('sha256', tbs, {key: privateKey, padding: crypto.constants.RSA_PKCS1_PADDING});
  return sequence(tbs, algorithm, der(3, Buffer.concat([Buffer.from([0]), signature])));
}
function decode64(value, maximum) {
  if (typeof value !== 'string' || value.length > maximum * 2 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw fail('MOUSE_PORT_SIGN_IDENTITY');
  const bytes = Buffer.from(value, 'base64');
  if (!bytes.length || bytes.length > maximum || bytes.toString('base64') !== value) { bytes.fill(0); throw fail('MOUSE_PORT_SIGN_IDENTITY'); }
  return bytes;
}
function decodeIdentity(value) {
  if (!exactKeys(value, ['schema', 'algorithm', 'createdAt', 'privateKey', 'certificate']) || value.schema !== 1 || value.algorithm !== 'RSA-2048-SHA256'
    || !Number.isSafeInteger(value.createdAt) || value.createdAt < 0) throw fail('MOUSE_PORT_SIGN_IDENTITY');
  let privateBytes;
  try {
    privateBytes = decode64(value.privateKey, 8192); const certificate = decode64(value.certificate, 8192);
    const privateKey = crypto.createPrivateKey({key: privateBytes, format: 'der', type: 'pkcs8'}), publicKey = crypto.createPublicKey(privateKey).export({format: 'der', type: 'spki'});
    const x509 = new crypto.X509Certificate(certificate);
    if (privateKey.asymmetricKeyType !== 'rsa' || privateKey.asymmetricKeyDetails?.modulusLength !== 2048 || privateKey.asymmetricKeyDetails.publicExponent !== 65537n
      || !x509.raw.equals(certificate) || !x509.publicKey.export({format: 'der', type: 'spki'}).equals(publicKey) || !x509.verify(crypto.createPublicKey(privateKey)) || x509.subject !== x509.issuer) throw fail('MOUSE_PORT_SIGN_IDENTITY');
    return {privateKey, publicKey, certificate, createdAt: value.createdAt};
  } catch { throw fail('MOUSE_PORT_SIGN_IDENTITY'); }
  finally { privateBytes?.fill(0); value.privateKey = ''; }
}

async function readBounded(file, maximum, fsImpl, guard, {privateFile = false, missing = false} = {}) {
  let handle, bytes;
  try {
    handle = await fsImpl.open(file, fileConstants.O_RDONLY | (fileConstants.O_NOFOLLOW || 0)); guard();
    if (privateFile && process.platform === 'win32') { await require('./mouse-windows-private.cjs').file(handle, file, {files: fsImpl}); guard(); }
    const stat = await handle.stat(); guard();
    if (!stat.isFile() || stat.size < 1 || stat.size > maximum || privateFile && process.platform !== 'win32' && (stat.mode & 0o077)) throw fail(privateFile ? 'MOUSE_PORT_SIGN_IDENTITY' : 'MOUSE_PORT_SIGN_APK');
    bytes = Buffer.alloc(stat.size + 1); let used = 0;
    while (used < bytes.length) { const result = await handle.read(bytes, used, bytes.length - used, null); guard(); if (!result.bytesRead) break; used += result.bytesRead; }
    if (used !== stat.size) throw fail(privateFile ? 'MOUSE_PORT_SIGN_IDENTITY' : 'MOUSE_PORT_SIGN_APK');
    return Buffer.from(bytes.subarray(0, used));
  } catch (error) { if (missing && error.code === 'ENOENT') return null; throw error; }
  finally { bytes?.fill(0); await handle?.close().catch(() => {}); }
}
async function syncDirectory(directory, fsImpl) {
  if (process.platform === 'win32') {
    const stat = await fsImpl.lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink()) throw fail('MOUSE_PORT_SIGN_IO');
    return; // Windows publication uses the file sync before rename/link.
  }
  const handle = await fsImpl.open(directory, fileConstants.O_RDONLY);
  try { await handle.sync(); } finally { await handle.close(); }
}
async function atomicWrite(file, bytes, fsImpl, guard, {createOnly = false, privateFile = false} = {}) {
  let handle, temporary;
  try {
    guard(); await fsImpl.mkdir(path.dirname(file), {recursive: true, mode: 0o700}); guard();
    temporary = file + '.' + crypto.randomUUID() + '.tmp'; handle = await fsImpl.open(temporary, 'wx', 0o600); guard();
    if (privateFile && process.platform === 'win32') { await require('./mouse-windows-private.cjs').file(handle, temporary, {protect: true, files: fsImpl}); guard(); }
    await handle.writeFile(bytes); guard(); await handle.sync(); guard(); await handle.close(); handle = null; guard();
    if (createOnly) await fsImpl.link(temporary, file); else { await fsImpl.rename(temporary, file); temporary = null; }
    await syncDirectory(path.dirname(file), fsImpl); guard();
  } finally { await handle?.close().catch(() => {}); if (temporary) await fsImpl.unlink(temporary).catch(() => {}); }
}
function requireSafeStorage(safeStorage, platform) {
  try {
    if (!['darwin', 'win32'].includes(platform) || safeStorage?.isEncryptionAvailable?.() !== true || safeStorage.getSelectedStorageBackend?.() === 'basic_text'
      || typeof safeStorage.encryptString !== 'function' || typeof safeStorage.decryptString !== 'function') throw Error();
  } catch { throw fail('MOUSE_PORT_SIGN_KEYCHAIN'); }
}
async function loadIdentity({identityDirectory, safeStorage, platform, fsImpl, guard, now}) {
  requireSafeStorage(safeStorage, platform); guard();
  const createdDirectory = await fsImpl.mkdir(identityDirectory, {recursive: true, mode: 0o700}); guard();
  const directory = await fsImpl.lstat(identityDirectory); guard();
  if (!directory.isDirectory() || directory.isSymbolicLink()) throw fail('MOUSE_PORT_SIGN_IDENTITY');
  if (process.platform === 'win32') { await require('./mouse-windows-private.cjs').directory(identityDirectory, {protect: !!createdDirectory, files: fsImpl}); guard(); }
  const file = path.join(identityDirectory, IDENTITY_FILE);
  const read = async () => {
    let bytes;
    try {
      bytes = await readBounded(file, MAX_IDENTITY_BYTES, fsImpl, guard, {privateFile: true, missing: true}); guard();
      if (!bytes) return null;
      if (!bytes.subarray(0, IDENTITY_MAGIC.length).equals(IDENTITY_MAGIC)) throw fail('MOUSE_PORT_SIGN_IDENTITY');
      let value; try { value = JSON.parse(safeStorage.decryptString(bytes.subarray(IDENTITY_MAGIC.length))); } catch { throw fail('MOUSE_PORT_SIGN_KEYCHAIN'); }
      guard(); return decodeIdentity(value);
    } finally { bytes?.fill(0); }
  };
  const existing = await read(); guard(); if (existing) return {...existing, created: false};
  const pair = await generateKeyPair('rsa', {modulusLength: 2048, publicExponent: 0x10001}); guard();
  const publicKey = pair.publicKey.export({format: 'der', type: 'spki'}), certificate = makeCertificate(pair.privateKey, publicKey, now);
  const privateBytes = pair.privateKey.export({format: 'der', type: 'pkcs8'});
  let encoded, encrypted;
  try {
    const value = {schema: 1, algorithm: 'RSA-2048-SHA256', createdAt: now, privateKey: privateBytes.toString('base64'), certificate: certificate.toString('base64')};
    // Validate the complete key/certificate pair before persisting its identity.
    decodeIdentity({...value});
    try { encrypted = safeStorage.encryptString(JSON.stringify(value)); } catch { throw fail('MOUSE_PORT_SIGN_KEYCHAIN'); }
    finally { value.privateKey = ''; }
    guard(); if (!Buffer.isBuffer(encrypted) || !encrypted.length || encrypted.length + IDENTITY_MAGIC.length > MAX_IDENTITY_BYTES) throw fail('MOUSE_PORT_SIGN_KEYCHAIN');
    encoded = Buffer.concat([IDENTITY_MAGIC, encrypted]);
    let created = true;
    try { await atomicWrite(file, encoded, fsImpl, guard, {createOnly: true, privateFile: true}); }
    catch (error) { if (error.code !== 'EEXIST') throw error; created = false; }
    guard(); const saved = await read(); guard(); if (!saved) throw fail('MOUSE_PORT_SIGN_IDENTITY');
    return {...saved, created};
  } finally { privateBytes.fill(0); encoded?.fill(0); encrypted?.fill?.(0); }
}

async function signApk({unsignedApk, outputApk, identityDirectory, safeStorage, expectedSha256, expectedBytes,
  signal, isAllowed = () => true, validateUnsigned, fsImpl = fs, platform = process.platform, now = Date.now} = {}) {
  if (![unsignedApk, outputApk, identityDirectory].every(absolute) || path.resolve(unsignedApk) === path.resolve(outputApk)
    || typeof expectedSha256 !== 'string' || !/^[a-f0-9]{64}$/i.test(expectedSha256) || !Number.isSafeInteger(expectedBytes) || expectedBytes < 22 || expectedBytes > MAX_APK_BYTES
    || typeof isAllowed !== 'function' || validateUnsigned !== undefined && typeof validateUnsigned !== 'function') throw fail('MOUSE_PORT_SIGN_INPUT');
  const guard = guardFor(signal, isAllowed), directory = path.resolve(identityDirectory);
  if ([path.resolve(unsignedApk), path.resolve(outputApk)].includes(path.join(directory, IDENTITY_FILE))) throw fail('MOUSE_PORT_SIGN_INPUT');
  const previous = queues.get(directory) || Promise.resolve();
  const work = previous.catch(() => {}).then(async () => {
    guard(); const input = await readBounded(unsignedApk, MAX_APK_BYTES, fsImpl, guard); guard();
    const unsignedSha256 = sha256(input).toString('hex');
    if (input.length !== expectedBytes || unsignedSha256 !== expectedSha256.toLowerCase()) throw fail('MOUSE_PORT_SIGN_HASH');
    const sections = zipSections(input, {unsigned: true});
    if (validateUnsigned) { const accepted = await validateUnsigned(Object.freeze({path: unsignedApk, bytes: input.length, sha256: unsignedSha256})); guard(); if (accepted !== true) throw fail('MOUSE_PORT_SIGN_HASH'); }
    const timestamp = now(); if (!Number.isSafeInteger(timestamp) || timestamp < 86400000 || timestamp > 13569465600000) throw fail('MOUSE_PORT_SIGN_INPUT');
    const digest = await contentDigest(input, sections, guard); guard();
    const identity = await loadIdentity({identityDirectory: directory, safeStorage, platform, fsImpl, guard, now: timestamp}); guard();
    const signedData = Buffer.concat([lp(lp(Buffer.concat([u32(SIGNATURE_ALGORITHM), lp(digest)]))), lp(lp(identity.certificate)), lp(Buffer.alloc(0))]);
    let signature;
    try { signature = crypto.sign('sha256', signedData, {key: identity.privateKey, padding: crypto.constants.RSA_PKCS1_PADDING}); }
    finally { identity.privateKey = null; }
    const signer = Buffer.concat([lp(signedData), lp(lp(Buffer.concat([u32(SIGNATURE_ALGORITHM), lp(signature)]))), lp(identity.publicKey)]);
    const value = lp(lp(signer)), pair = Buffer.concat([u64(value.length + 4), u32(V2_ID), value]), size = pair.length + 24;
    const block = Buffer.concat([u64(size), pair, u64(size), BLOCK_MAGIC]), eocd = Buffer.from(input.subarray(sections.eocd));
    eocd.writeUInt32LE(sections.central + block.length, 16);
    const output = Buffer.concat([input.subarray(0, sections.central), block, input.subarray(sections.central, sections.eocd), eocd]);
    const proof = await verifySignedApk(output, {signal, isAllowed}); guard();
    if (proof.certificateSha256 !== sha256(identity.certificate).toString('hex')) throw fail('MOUSE_PORT_SIGN_VERIFY');
    await atomicWrite(outputApk, output, fsImpl, guard); guard();
    return {signedApk: outputApk, sha256: sha256(output).toString('hex'), bytes: output.length,
      certificateSha256: proof.certificateSha256, publicKeySha256: proof.publicKeySha256, unsignedSha256, unsignedBytes: input.length,
      scheme: 'v2', identityCreated: identity.created};
  }).catch(error => { throw fail(error?.code); });
  const tail = work.then(() => {}, () => {}); queues.set(directory, tail);
  void tail.then(() => { if (queues.get(directory) === tail) queues.delete(directory); });
  return work;
}

module.exports = {signApk, verifySignedApk, IDENTITY_FILE, MAX_APK_BYTES};
