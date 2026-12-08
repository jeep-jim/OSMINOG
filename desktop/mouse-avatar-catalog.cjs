'use strict';

// Packaged, allowlisted artwork. Renderer input is always a preset ID, never a
// path, URL, image payload, balance, or an assertion that a reward was earned.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {pathToFileURL} = require('node:url');

const COLLECTION = 'mouse-home-avatars-v1';
const RARE = new Set(['mouse-m10-lev', 'mouse-f08-taya']);
const ID = /^mouse-[mf]\d{2}-[a-z]+$/;
function need(value, message = 'Коллекция Маусов недоступна.') { if (!value) throw new Error(message); }

function createAvatarCatalog({directory} = {}) {
  directory ||= fs.existsSync(path.join(__dirname, 'mouse', 'avatars', 'manifest.json'))
    ? path.join(__dirname, 'mouse', 'avatars') : path.join(__dirname, '..', 'shared', 'mouse-avatars');
  const root = path.resolve(directory), filename = path.join(root, 'manifest.json');
  const stat = fs.lstatSync(filename); need(stat.isFile() && !stat.isSymbolicLink() && stat.size <= 65536);
  const manifest = JSON.parse(fs.readFileSync(filename, 'utf8'));
  need(manifest.schemaVersion === 1 && manifest.collection === COLLECTION && Array.isArray(manifest.items) && manifest.items.length === 30);
  const ids = new Map(), hashes = new Map();
  for (const item of manifest.items) {
    need(item && ID.test(item.presetId) && !ids.has(item.presetId) && /^[a-f0-9]{64}$/.test(item.sha256) && !hashes.has(item.sha256));
    need(item.path === 'png/' + item.presetId.slice(6) + '.png' && item.width === 256 && item.height === 256);
    need(typeof item.name === 'string' && item.name.length > 0 && item.name.length <= 40 && typeof item.nameEn === 'string' && /^[A-Za-z]{1,40}$/.test(item.nameEn));
    need(['male', 'female'].includes(item.gender) && item.rarity === (RARE.has(item.presetId) ? 'rare' : 'common') && item.achievementId === (RARE.has(item.presetId) ? 'two-devices' : null));
    const entry = Object.freeze({...item, imageURL: pathToFileURL(path.join(root, item.path)).href});
    ids.set(entry.presetId, entry); hashes.set(entry.sha256, entry);
  }
  need([...RARE].every(id => ids.has(id)));
  const items = Object.freeze([...ids.values()]), common = Object.freeze(items.filter(item => item.rarity === 'common').map(item => item.presetId));
  function get(presetId) { need(typeof presetId === 'string' && ids.has(presetId), 'Такого Мауса нет в коллекции.'); return ids.get(presetId); }
  async function image(presetId) {
    const item = get(presetId), file = path.join(root, item.path), before = await fs.promises.lstat(file);
    need(before.isFile() && !before.isSymbolicLink() && before.size > 32 && before.size <= 512 * 1024);
    const bytes = await fs.promises.readFile(file);
    need(bytes.length === before.size && createHash('sha256').update(bytes).digest('hex') === item.sha256, 'Изображение Мауса повреждено.');
    return 'data:image/png;base64,' + bytes.toString('base64');
  }
  function access(value) {
    need(value && value.schemaVersion === 1 && value.collection === COLLECTION && Array.isArray(value.unlockedPresetIds) && value.unlockedPresetIds.length <= 30);
    const unlocked = new Set();
    for (const id of value.unlockedPresetIds) { get(id); need(!unlocked.has(id)); unlocked.add(id); }
    need(common.every(id => unlocked.has(id)) && Array.isArray(value.achievements) && value.achievements.length === 1);
    const progress = value.achievements[0];
    need(progress?.id === 'two-devices' && typeof progress.unlocked === 'boolean' && Number.isSafeInteger(progress.progress) && progress.progress >= 0 && progress.progress <= 2 && progress.target === 2);
    need([...RARE].every(id => unlocked.has(id) === progress.unlocked));
    return {schemaVersion: 1, collection: COLLECTION, unlockedPresetIds: [...unlocked], achievements: [{id: 'two-devices', unlocked: progress.unlocked, progress: progress.progress, target: 2}]};
  }
  function localAccess() { return {schemaVersion: 1, collection: COLLECTION, unlockedPresetIds: [...common], achievements: [{id: 'two-devices', unlocked: false, progress: 0, target: 2}]}; }
  return Object.freeze({items, get, image, access, localAccess, byHash: hash => hashes.get(hash) || null});
}

module.exports = {createAvatarCatalog, COLLECTION, RARE};
