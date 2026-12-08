'use strict';

// This is a read-only application bundle, not account storage. The renderer
// never supplies a path, image, rarity, achievement or permission to this reader.
const fs = require('node:fs');
const path = require('node:path');
const {avatar, MAX_AVATAR_BYTES} = require('./avatar.cjs');
const {fail, record} = require('./errors.cjs');

const COLLECTION = 'mouse-home-avatars-v1';
const ACHIEVEMENT = 'two-devices';
const TARGET = 2;
const RARE_IDS = new Set(['mouse-m10-lev', 'mouse-f08-taya']);
const DEFAULT_DIRECTORY = path.join(__dirname, '../../shared/mouse-avatars');
const PRESET_ID = /^mouse-[mf]\d{2}-[a-z][a-z0-9-]{0,48}$/;

function readBundleFile(directory, relative, maximum) {
  const filename = path.join(directory, relative);
  // The allowlisted relative paths and canonical parent also prevent a bundle
  // symlink from turning a preset into an arbitrary local-file read.
  if (fs.realpathSync(path.dirname(filename)) !== path.dirname(filename)) throw Error('Invalid avatar bundle directory');
  const before = fs.lstatSync(filename);
  if (!before.isFile() || before.isSymbolicLink()) throw Error('Invalid avatar bundle file');
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile() || stat.dev !== before.dev || stat.ino !== before.ino || stat.size < 1 || stat.size > maximum) throw Error('Invalid avatar bundle file');
    const bytes = Buffer.alloc(stat.size); let offset = 0;
    while (offset < bytes.length) {
      const count = fs.readSync(fd, bytes, offset, bytes.length - offset, null);
      if (!count) throw Error('Changed avatar bundle file');
      offset += count;
    }
    if (fs.readSync(fd, Buffer.alloc(1), 0, 1, null)) throw Error('Changed avatar bundle file');
    return bytes;
  } finally { fs.closeSync(fd); }
}

class AvatarCatalog {
  constructor(directory = DEFAULT_DIRECTORY) {
    this.directory = directory;
    this.loaded = null;
  }
  load() {
    if (this.loaded) return this.loaded;
    try {
      if (typeof this.directory !== 'string' || !path.isAbsolute(this.directory)) throw Error('Invalid avatar bundle');
      const directory = fs.realpathSync(this.directory);
      const manifest = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(readBundleFile(directory, 'manifest.json', 64 * 1024)));
      record(manifest, ['schemaVersion', 'collection', 'items']);
      if (manifest.schemaVersion !== 1 || manifest.collection !== COLLECTION || !Array.isArray(manifest.items) || manifest.items.length !== 30) throw Error('Invalid avatar catalog');
      const ids = new Map(), hashes = new Map(), paths = new Set();
      for (const item of manifest.items) {
        record(item, ['presetId', 'name', 'nameEn', 'gender', 'rarity', 'achievementId', 'path', 'sha256', 'width', 'height']);
        if (typeof item.presetId !== 'string' || !PRESET_ID.test(item.presetId) || ids.has(item.presetId)
          || typeof item.path !== 'string' || !/^png\/[mf]\d{2}-[a-z][a-z0-9-]{0,48}\.png$/.test(item.path) || paths.has(item.path)
          || item.path !== 'png/' + item.presetId.slice('mouse-'.length) + '.png'
          || typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256) || hashes.has(item.sha256)
          || item.width !== 256 || item.height !== 256
          || ['name', 'nameEn', 'gender'].some(key => typeof item[key] !== 'string' || !item[key].trim() || item[key].length > 100 || /[\u0000-\u001f\u007f]/.test(item[key]))) throw Error('Invalid avatar entry');
        const rare = RARE_IDS.has(item.presetId);
        if (item.rarity !== (rare ? 'rare' : 'common') || item.achievementId !== (rare ? ACHIEVEMENT : null)) throw Error('Invalid avatar access rule');
        const bytes = readBundleFile(directory, item.path, MAX_AVATAR_BYTES);
        const image = avatar('data:image/png;base64,' + bytes.toString('base64'));
        if (image.avatarHash !== item.sha256 || bytes.readUInt32BE(16) !== item.width || bytes.readUInt32BE(20) !== item.height) throw Error('Invalid avatar asset');
        const entry = Object.freeze({presetId: item.presetId, achievementId: item.achievementId, ...image});
        ids.set(item.presetId, entry); hashes.set(image.avatarHash, entry); paths.add(item.path);
      }
      if ([...RARE_IDS].some(id => !ids.has(id))) throw Error('Missing rare avatar');
      this.loaded = {ids, hashes};
      return this.loaded;
    } catch {
      // Fixed public error: never expose package paths or arbitrary JSON/PNG
      // contents. A missing bundle cannot silently disable the rare-image guard.
      fail('AVATAR_CATALOG_UNAVAILABLE', 503);
    }
  }
  entries() { return [...this.load().ids.values()]; }
  preset(presetId) {
    if (typeof presetId !== 'string' || !PRESET_ID.test(presetId)) fail('AVATAR_PRESET_INVALID');
    const item = this.load().ids.get(presetId);
    if (!item) fail('AVATAR_PRESET_INVALID');
    return item;
  }
  byHash(hash) { return hash === null ? null : this.load().hashes.get(hash) || null; }
}

module.exports = {AvatarCatalog, COLLECTION, ACHIEVEMENT, TARGET};
