'use strict';

const fs = require('node:fs/promises'), path = require('node:path');
const {createHash, randomUUID} = require('node:crypto');
const MAX_APK = 64 * 1024 * 1024;
async function packageInfo(resourcesPath) {
  if (!path.isAbsolute(resourcesPath || '')) throw Error('Полный пакет компаньона недоступен.');
  const root = path.join(resourcesPath, 'port-tools'), file = path.join(root, 'companion-build.json');
  const stat = await fs.lstat(file); if (!stat.isFile() || stat.size < 1 || stat.size > 65536) throw Error('Неверный манифест компаньона.');
  const value = JSON.parse(await fs.readFile(file, 'utf8'));
  if (value.schema !== 1 || value.packageName !== 'black.mouse.port' || value.versionCode !== 651 || value.versionName !== '6.0.51' || value.apk?.file !== 'companion-unsigned.apk' || !Number.isSafeInteger(value.apk.bytes) || value.apk.bytes < 1 || value.apk.bytes > MAX_APK || !/^[a-f0-9]{64}$/.test(value.apk.sha256)) throw Error('Пакет компаньона не соответствует Mouse 6.0.51.');
  const unsignedApk = path.join(root, value.apk.file), apkStat = await fs.lstat(unsignedApk);
  if (!apkStat.isFile() || apkStat.size !== value.apk.bytes) throw Error('Пакет компаньона повреждён.');
  const raw = await fs.readFile(unsignedApk);
  if (raw.length !== value.apk.bytes || createHash('sha256').update(raw).digest('hex') !== value.apk.sha256) throw Error('Пакет компаньона не прошёл проверку.');
  return {unsignedApk, expectedSha256: value.apk.sha256, expectedBytes: value.apk.bytes};
}
async function installCompanion({resourcesPath, directory, sign, android, captureId, signal, isAllowed}) {
  const check = () => { if (signal?.aborted || !isAllowed()) throw Error('Установка компаньона отменена.'); };
  check(); if (typeof sign !== 'function' || !path.isAbsolute(directory || '')) throw Error('Локальная безопасная подпись компаньона недоступна.');
  const input = await packageInfo(resourcesPath); check();
  const targetDirectory = path.join(directory, 'install'); await fs.mkdir(targetDirectory, {recursive: true, mode: 0o700}); check();
  const outputApk = path.join(targetDirectory, 'companion-' + randomUUID() + '.apk');
  try {
    const signed = await sign({...input, outputApk, signal, isAllowed}); check();
    if (signed?.signedApk !== outputApk || !Number.isSafeInteger(signed.bytes) || signed.bytes < 1 || signed.bytes > MAX_APK + 1024 * 1024 || !/^[a-f0-9]{64}$/.test(signed.sha256) || !/^[a-f0-9]{64}$/.test(signed.certificateSha256) || signed.unsignedSha256 !== input.expectedSha256) throw Error('Локальная подпись компаньона не подтверждена.');
    const stat = await fs.lstat(outputApk); if (!stat.isFile() || stat.size !== signed.bytes) throw Error('Подписанный пакет компаньона повреждён.');
    const raw = await fs.readFile(outputApk); check();
    if (raw.length !== signed.bytes || createHash('sha256').update(raw).digest('hex') !== signed.sha256) throw Error('Подписанный пакет компаньона не прошёл проверку.');
    await android.installCompanion({captureId, signedApk: outputApk}); check();
    return {installed: true, packageName: 'black.mouse.port', versionCode: 651, certificateSha256: signed.certificateSha256, sha256: signed.sha256};
  } finally { await fs.unlink(outputApk).catch(() => {}); }
}
module.exports = {packageInfo, installCompanion, MAX_APK};
