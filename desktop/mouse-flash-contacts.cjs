'use strict';
// Local address book. Entries are added by the native service only after a
// completed exchange with a certificate-bound, proven device. Every new send
// still performs fresh discovery, identity verification and recipient consent.
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const {randomBytes} = require('node:crypto');
const {avatarHash} = require('./mouse-profile.cjs');
const MAX_CONTACTS = 50, MAX_BYTES = 8 * 1024 * 1024;
function valid(value) {
  if (!value || !Number.isSafeInteger(value.accountId) || value.accountId < 1 || !/^[a-f0-9]{32}$/.test(value.deviceId) ||
    typeof value.name !== 'string' || !value.name.trim() || value.name.length > 100 || /[\x00-\x1f\x7f]/.test(value.name) ||
    !Number.isSafeInteger(value.lastUsedAt) || value.lastUsedAt < 0 || value.lastUsedAt > Date.now() + 60000) return null;
  let avatar = null;
  try { if (value.avatar && avatarHash(value.avatar)) avatar = value.avatar; } catch { /* Invalid images are never rendered. */ }
  const deviceName = typeof value.deviceName === 'string' ? value.deviceName.replace(/[\x00-\x1f\x7f]/g, '').trim().slice(0,100) : '';
  return {...(deviceName ? {deviceName} : {}), accountId: value.accountId, deviceId: value.deviceId, name: value.name, avatar, lastUsedAt: value.lastUsedAt};
}
class FlashContacts {
  constructor({directory}) {
    if (!path.isAbsolute(directory)) throw Error('An absolute contacts directory is required');
    this.directory = directory; this.filename = path.join(directory, 'contacts.json'); this.queue = Promise.resolve();
  }
  async read() {
    let file;
    try {
      const entry = await fsp.lstat(this.filename); if (!entry.isFile() || entry.isSymbolicLink() || entry.size > MAX_BYTES) return [];
      file = await fsp.open(this.filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
      const stat = await file.stat(); if (!stat.isFile() || stat.size > MAX_BYTES) return [];
      const value = JSON.parse(await file.readFile('utf8'));
      if (value?.v !== 1 || !Array.isArray(value.contacts) || value.contacts.length > MAX_CONTACTS) return [];
      const seen = new Set();
      return value.contacts.map(valid).filter(item => {
        if (!item || seen.has(item.accountId+':'+item.deviceId)) return false;
        seen.add(item.accountId+':'+item.deviceId); return true;
      }).sort((a, b) => b.lastUsedAt - a.lastUsedAt);
    } catch (error) {
      if (error.code === 'ENOENT' || error.code === 'ELOOP' || error instanceof SyntaxError) return [];
      throw error;
    } finally { await file?.close(); }
  }
  async list() { await this.queue; return this.read(); }
  change(update) {
    const work = this.queue.then(async () => {
      let contacts = update(await this.read()).slice(0, MAX_CONTACTS);
      let text = JSON.stringify({v: 1, contacts});
      while (Buffer.byteLength(text) > MAX_BYTES && contacts.length) {
        contacts.pop(); text = JSON.stringify({v: 1, contacts});
      }
      const stat = await fsp.lstat(this.directory);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Invalid contacts directory');
      const temporary = this.filename + '.' + randomBytes(12).toString('hex') + '.tmp';
      let file;
      try {
        file = await fsp.open(temporary, 'wx', 0o600); await file.writeFile(text); await file.sync(); await file.close(); file = null;
        await fsp.rename(temporary, this.filename);
      } finally { await file?.close(); await fsp.unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; }); }
      return {ok: true};
    });
    this.queue = work.catch(() => {}); return work;
  }
  remember(peer) {
    const contact = valid({...peer, lastUsedAt: Date.now()});
    if (!contact) throw Error('Invalid verified contact');
    return this.change(items => [contact, ...items.filter(item => item.accountId !== contact.accountId || item.deviceId !== contact.deviceId)]);
  }
  remove(accountId,deviceId) {
    if (!Number.isSafeInteger(accountId) || accountId < 1) throw Error('Invalid Mouse ID');
    return this.change(items => items.filter(item => item.accountId !== accountId || (deviceId !== undefined && item.deviceId !== deviceId)));
  }
}
module.exports = {FlashContacts, MAX_CONTACTS};
