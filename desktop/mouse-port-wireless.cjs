'use strict';

// An explicit USB setup or remembered-device reconnect only. Discovery never
// enables debugging, sends pairing secrets, or scans arbitrary network hosts.
const fs = require('node:fs/promises');
const path = require('node:path');
const {isIP} = require('node:net');
const {createHash, randomBytes} = require('node:crypto');
const MAX_DEVICES = 50, MAX_STORE = 131072;
const IDENTITY = /^[A-Za-z0-9._-]{1,128}$/;
const fail = message => Error(message);

function localEndpoint(value) {
  if (typeof value !== 'string' || value.length > 200) return null;
  const match = /^(?:([0-9.]+)|\[([a-fA-F0-9:]+(?:%[A-Za-z0-9_.-]{1,32})?)\]):([1-9][0-9]{0,4})$/.exec(value);
  if (!match || Number(match[3]) > 65535) return null;
  const host = match[1] || match[2], bare = host.split('%')[0];
  if (match[1]) {
    if (isIP(host) !== 4) return null;
    const p = host.split('.').map(Number);
    if (!(p[0] === 10 || p[0] === 172 && p[1] >= 16 && p[1] <= 31 || p[0] === 192 && p[1] === 168)) return null;
    return host + ':' + Number(match[3]);
  }
  if (isIP(bare) !== 6 || !/^(?:f[cd][0-9a-f]{2}:|fe[89ab][0-9a-f]:)/i.test(bare)) return null;
  return '[' + host.toLowerCase() + ']:' + Number(match[3]);
}
function parseMdns(output) {
  if (typeof output !== 'string' || !/^List of discovered mdns services\s*$/m.test(output)) return [];
  const found = new Map();
  for (const line of output.split(/\r?\n/)) {
    const [service, kind, raw, extra] = line.trim().split(/\s+/);
    if (extra || !/^[A-Za-z0-9_.-]{1,200}$/.test(service || '') || !['_adb-tls-connect._tcp', '_adb._tcp'].includes(kind?.replace(/\.$/, ''))) continue;
    const endpoint = localEndpoint(raw); if (!endpoint) continue;
    const transport = kind.startsWith('_adb-tls') ? 'tls' : 'legacy';
    found.set(service + '|' + endpoint, {service, endpoint, transport});
    if (found.size > 100) throw fail('Слишком много устройств в локальной сети.');
  }
  return [...found.values()];
}
function wifiAddress(output) {
  const addresses = new Set();
  for (const line of String(output).split(/\r?\n/)) {
    const match = /^\s*\d+:\s+((?:wlan|wifi|swlan)\d+)(?:@\S+)?\s+inet\s+([0-9.]+)\/\d+\b/.exec(line);
    if (match && localEndpoint(match[2] + ':5555')) addresses.add(match[2]);
  }
  if (addresses.size !== 1) throw fail('Подключите Android и Mac к одной домашней сети Wi-Fi. Адрес телефона не определён однозначно.');
  return [...addresses][0];
}
function stableId(serial) { return createHash('sha256').update('mouse-port/android/' + serial).digest('hex').slice(0, 24); }
function validSerial(serial) { return typeof serial === 'string' && IDENTITY.test(serial) && !/^(unknown|null|none|undefined|0+)$/i.test(serial); }
function cleanRecord(value) {
  if (!value || typeof value !== 'object' || !validSerial(value.serial) || value.id !== stableId(value.serial)
    || typeof value.name !== 'string' || !value.name || value.name.length > 80 || /[\x00-\x1f\x7f]/.test(value.name)
    || !localEndpoint(value.endpoint) || !['tls', 'legacy'].includes(value.transport)
    || value.service != null && !/^[A-Za-z0-9_.-]{1,200}$/.test(value.service)) throw fail('Запись сохранённого Android повреждена.');
  return {id: value.id, serial: value.serial, name: value.name, endpoint: localEndpoint(value.endpoint), transport: value.transport,
    ...(value.service ? {service: value.service} : {})};
}

class WirelessDevices {
  constructor({runner, resolveTools, parseDevices, deviceStorePath, files = fs, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout} = {}) {
    Object.assign(this, {runner, resolveTools, parseDevices, deviceStorePath, files, now, setTimer, clearTimer});
    if (deviceStorePath != null && (typeof deviceStorePath !== 'string' || !path.isAbsolute(deviceStorePath))) throw TypeError('Invalid Android device store path');
    this.records = null; this.loading = null; this.operation = null; this.generation = 0; this.disposed = false; this.writeQueue = Promise.resolve(); this.operationDone = Promise.resolve();
  }
  async _load() {
    if (this.records) return this.records;
    if (this.loading) return this.loading;
    this.loading = (async () => {
      if (!this.deviceStorePath) return this.records = [];
      try {
        const stat = await this.files.lstat(this.deviceStorePath);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_STORE) throw fail('Недопустимый файл сохранённых Android.');
        const raw = JSON.parse(await this.files.readFile(this.deviceStorePath, 'utf8'));
        if (raw?.version !== 1 || !Array.isArray(raw.devices) || raw.devices.length > MAX_DEVICES) throw fail('Файл сохранённых Android повреждён.');
        const records = raw.devices.map(cleanRecord);
        if (new Set(records.map(v => v.id)).size !== records.length) throw fail('Повторное устройство в файле Android.');
        return this.records = records;
      } catch (error) { if (error.code === 'ENOENT') return this.records = []; throw error; }
    })();
    try { return await this.loading; } finally { this.loading = null; }
  }
  async savedDevices() {
    return (await this._load()).map(({id, name, endpoint, transport}) => ({id, name, endpoint, transport, state: 'saved'}));
  }
  _assert(op) { if (this.disposed || this.operation !== op || op.abort.signal.aborted) throw fail('Подключение Android отменено.'); }
  cancel() { this.generation++; this.operation?.abort.abort(); this.operation = null; return this.operationDone; }
  async _save(records, op) {
    const next = records.map(cleanRecord);
    if (next.length > MAX_DEVICES) throw fail('Удалите одно из сохранённых устройств Android.');
    const save = async () => {
      this._assert(op);
      if (!this.deviceStorePath) { this.records = next; return; }
      const directory = path.dirname(this.deviceStorePath), temporary = this.deviceStorePath + '.' + randomBytes(8).toString('hex') + '.tmp';
      await this.files.mkdir(directory, {recursive: true, mode: 0o700}); this._assert(op);
      try {
        await this.files.writeFile(temporary, JSON.stringify({version: 1, devices: next}), {mode: 0o600, flag: 'wx'});
        this._assert(op); await this.files.rename(temporary, this.deviceStorePath); this.records = next;
      } finally { await this.files.unlink(temporary).catch(() => {}); }
      this._assert(op);
    };
    const result = this.writeQueue.then(save, save); this.writeQueue = result.catch(() => {}); return result;
  }
  _operate(work) {
    if (this.disposed) return Promise.reject(fail('Порт закрыт.'));
    this.cancel();
    const generation = this.generation;
    // An old canceled adb connect may have opened a transport just before it
    // was killed. Its exact-endpoint cleanup must finish before a new connect.
    const result = this.operationDone.then(() => this._perform(work, generation));
    this.operationDone = result.catch(() => {}); return result;
  }
  async _perform(work, generation) {
    if (this.disposed || generation !== this.generation) throw fail('Подключение Android отменено.');
    const op = {abort: new AbortController(), generation, owned: new Set(), done: false}; this.operation = op;
    const timer = this.setTimer(() => op.abort.abort(), 35000); timer?.unref?.();
    try {
      op.tools = await this.resolveTools(); this._assert(op);
      await this._load(); this._assert(op);
      const value = await work(op); this._assert(op); op.done = true; return value;
    } finally {
      this.clearTimer(timer);
      if (!op.done && op.tools) for (const endpoint of op.owned) {
        await this.runner.run(op.tools.adb, ['disconnect', endpoint], {timeout: 3000}).catch(() => {});
      }
      if (this.operation === op) this.operation = null;
    }
  }
  async _run(op, args, timeout = 5000) {
    this._assert(op);
    const result = await this.runner.run(op.tools.adb, args, {timeout, signal: op.abort.signal}); this._assert(op); return result;
  }
  async _list(op) { const result = await this._run(op, ['devices', '-l']); return this.parseDevices(result.stdout); }
  async _identity(op, deviceId) {
    const result = await this._run(op, ['-s', deviceId, 'shell', 'getprop', 'ro.serialno']);
    const serial = result.stdout.trim();
    if (!validSerial(serial)) throw fail('Android не предоставил постоянный идентификатор. Повторите подключение по USB.');
    return serial;
  }
  async _discover(op) {
    try { return parseMdns((await this._run(op, ['mdns', 'services'])).stdout); }
    catch (error) { this._assert(op); return []; }
  }
  async _verify(op, endpoint, serial) {
    const devices = await this._list(op);
    if (!devices.some(device => device.id === endpoint && device.authorized)) throw fail('Android ещё не разрешил подключение.');
    const actual = await this._identity(op, endpoint);
    if (actual !== serial) {
      const error = fail('По сохранённому адресу находится другой Android. Подключение остановлено; подключите свой телефон по USB.');
      error.code = 'DEVICE_IDENTITY_MISMATCH'; throw error;
    }
    return devices;
  }
  async _connect(op, endpoint, serial) {
    if (!localEndpoint(endpoint)) throw fail('Подключение разрешено только к Android в локальной сети.');
    const before = await this._list(op), already = before.some(v => v.id === endpoint && v.authorized);
    // Register ownership before the bounded command: an aborted ADB process may
    // already have created its transport in the local shared ADB daemon.
    if (!already) op.owned.add(endpoint);
    try {
      const result = await this._run(op, ['connect', endpoint], 6000);
      if (!result.stdout.split(/\r?\n/).some(line => line.trim() === 'connected to ' + endpoint || line.trim() === 'already connected to ' + endpoint)) throw fail('Android недоступен по Wi-Fi. Проверьте сеть и беспроводную отладку; после перезапуска может понадобиться USB.');
      return await this._verify(op, endpoint, serial);
    } catch (error) {
      if (op.owned.delete(endpoint)) await this.runner.run(op.tools.adb, ['disconnect', endpoint], {timeout: 3000}).catch(() => {});
      throw error;
    }
  }
  _matches(service, serial, known) { return service === known || service.startsWith('adb-' + serial + '-'); }
  async _remember(op, {serial, name, endpoint, transport, service}) {
    const record = cleanRecord({id: stableId(serial), serial, name, endpoint, transport, ...(service ? {service} : {})});
    await this._save([...this.records.filter(v => v.id !== record.id), record], op);
    return {deviceId: endpoint, devices: await this._list(op), savedDevices: await this.savedDevices(), transport};
  }
  rememberConnected(deviceId) {
    return this._operate(async op => {
      const device = (await this._list(op)).find(v => v.id === deviceId && v.authorized && v.transport === 'wifi');
      if (!device) throw fail('Беспроводной Android больше не подключён.');
      const serial = await this._identity(op, deviceId);
      const currentService = deviceId.replace(/\._adb(?:-tls-connect)?\._tcp\.?$/, '');
      const discovered = (await this._discover(op)).filter(v => v.endpoint === deviceId || v.service === currentService);
      const tls = discovered.find(v => v.transport === 'tls');
      const candidate = tls || discovered[0];
      const endpoint = candidate?.endpoint || localEndpoint(deviceId);
      if (!endpoint) {
        // An existing authorized mDNS transport may outlive its discovery
        // record. Never fabricate an address or overwrite a saved phone.
        const known = this.records.find(value => value.service === currentService);
        if (known && known.serial !== serial) {
          const error = fail('Сопряжённый Android не совпадает с сохранённым устройством. Подключение остановлено.');
          error.code = 'DEVICE_IDENTITY_MISMATCH'; throw error;
        }
        const error = fail('Адрес сопряжённого Android не найден. Включите обнаружение устройств в локальной сети.');
        error.code = 'WIRELESS_ENDPOINT_UNAVAILABLE'; throw error;
      }
      const existing = this.records.find(v => v.endpoint === endpoint);
      if (existing && existing.serial !== serial) { const error = fail('По сохранённому адресу находится другой Android. Подключение остановлено.'); error.code = 'DEVICE_IDENTITY_MISMATCH'; throw error; }
      return this._remember(op, {serial, name: device.name, endpoint, transport: candidate?.transport || 'legacy', service: candidate?.service});
    });
  }
  prepareWireless(deviceId) {
    return this._operate(async op => {
      const devices = await this._list(op), device = devices.find(v => v.id === deviceId && v.authorized);
      if (!device || device.transport !== 'usb') throw fail('Для первой настройки выберите Android, подключённый кабелем USB, и разрешите отладку.');
      const serial = await this._identity(op, deviceId);
      const tls = (await this._discover(op)).filter(v => v.transport === 'tls' && this._matches(v.service, serial)).slice(0, 4);
      for (const candidate of tls) {
        try {
          await this._connect(op, candidate.endpoint, serial);
          return this._remember(op, {...candidate, serial, name: device.name});
        } catch (error) { this._assert(op); if (error.code === 'DEVICE_IDENTITY_MISMATCH') throw error; }
      }
      // Only this explicit setup method is allowed to enable the legacy mode.
      const address = wifiAddress((await this._run(op, ['-s', deviceId, 'shell', 'ip', '-o', '-4', 'addr', 'show', 'scope', 'global'])).stdout);
      const endpoint = address + ':5555';
      const setup = await this._run(op, ['-s', deviceId, 'tcpip', '5555']);
      if (!/restarting in TCP mode port:\s*5555\s*$/m.test(setup.stdout)) throw fail('Android не подтвердил включение подключения Wi-Fi.');
      let last;
      for (let attempt = 0; attempt < 3; attempt++) {
        try { await this._connect(op, endpoint, serial); return this._remember(op, {serial, name: device.name, endpoint, transport: 'legacy'}); }
        catch (error) { this._assert(op); if (error.code === 'DEVICE_IDENTITY_MISMATCH') throw error; last = error; }
        if (attempt < 2) await new Promise(resolve => this.setTimer(resolve, 300));
      }
      throw last;
    });
  }
  reconnect(savedId) {
    return this._operate(async op => {
      const record = this.records.find(value => value.id === savedId); if (!record) throw fail('Сохранённый Android не найден.');
      // A currently authorized transport is preferable to a stale DHCP address.
      const live = (await this._list(op)).filter(v => v.authorized && (v.id === record.serial || v.id === record.endpoint || this._matches(v.id, record.serial, record.service))).slice(0, 8);
      for (const device of live) {
        if (await this._identity(op, device.id) !== record.serial) {
          const error = fail('По сохранённому адресу находится другой Android. Подключение остановлено.'); error.code = 'DEVICE_IDENTITY_MISMATCH'; throw error;
        }
        return {deviceId: device.id, devices: await this._list(op), savedDevices: await this.savedDevices(), transport: device.transport};
      }
      const discovered = (await this._discover(op)).filter(v => this._matches(v.service, record.serial, record.service));
      const candidates = [...discovered.filter(v => v.transport === 'tls'), ...discovered.filter(v => v.transport === 'legacy'), {endpoint: record.endpoint, transport: record.transport, service: record.service}];
      const seen = new Set(); let last;
      for (const candidate of candidates.slice(0, 8)) {
        if (seen.has(candidate.endpoint)) continue; seen.add(candidate.endpoint);
        try {
          await this._connect(op, candidate.endpoint, record.serial);
          return this._remember(op, {...record, ...candidate});
        } catch (error) { this._assert(op); if (error.code === 'DEVICE_IDENTITY_MISMATCH') throw error; last = error; }
      }
      throw last || fail('Android не найден в локальной сети. Подключите его по USB или включите беспроводную отладку.');
    });
  }
  forget(savedId) {
    return this._operate(async op => {
      if (!this.records.some(value => value.id === savedId)) throw fail('Сохранённый Android не найден.');
      await this._save(this.records.filter(value => value.id !== savedId), op);
      return {forgotten: true, savedDevices: await this.savedDevices()};
    });
  }
  dispose() { this.disposed = true; this.cancel(); }
}

module.exports = {WirelessDevices, localEndpoint, parseMdns, wifiAddress, stableId};
