'use strict';

// A separate FlashFiles capability space for one approved Port connection.
// The peer never chooses a Mac path or reuses the browser's Flash grants.
const path = require('node:path');
const {FlashFiles} = require('./mouse-flash-files.cjs');
class PortFiles {
  constructor({directory, electron, win, peerDeviceId, isAllowed, files} = {}) {
    if (!path.isAbsolute(directory || '') || !/^[a-f0-9]{32}$/.test(peerDeviceId || '') || typeof isAllowed !== 'function') throw Error('Недопустимый сеанс файлов Порта.');
    Object.assign(this, {directory, e: electron, win, peerDeviceId, isAllowed});
    this.files = files || new FlashFiles({stateDirectory: directory}); this.ready = null; this.closed = false; this.dialogBusy = false;
    this.sources = new Set(); this.receivers = new Set();
  }
  guard() { if (this.closed || !this.isAllowed()) throw Error('Доступ к файлам Порта отозван.'); }
  async initialize() { this.guard(); if (!this.ready) this.ready = this.files.initialize(); await this.ready; this.guard(); }
  async dialog(work) {
    this.guard(); if (this.dialogBusy) throw Error('Сначала закройте предыдущий выбор файлов.');
    this.dialogBusy = true;
    try { const result = await work(); this.guard(); return result; } finally { this.dialogBusy = false; }
  }
  async source(action, args) {
    let selected;
    if (action === 'prepare-drop') {
      if (!Array.isArray(args.paths) || args.paths.length < 1 || args.paths.length > 100 || args.paths.some(value => typeof value !== 'string' || !path.isAbsolute(value) || value.length > 4096 || /[\x00-\x1f\x7f]/.test(value))) throw Error('Перетащите обычные локальные файлы или папки.');
      selected = [...new Set(args.paths)];
      const answer = await this.dialog(() => this.e.dialog.showMessageBox(this.win, {type: 'question', title: 'Port — отправить на телефон', message: 'Разрешить отправку выбранных файлов?', detail: selected.map(value => path.basename(value)).join('\n').slice(0, 10000), buttons: ['Отправить', 'Отмена'], defaultId: 1, cancelId: 1, noLink: true}));
      if (answer.response !== 0) throw Error('Отправка отменена.');
    } else {
      const answer = await this.dialog(() => this.e.dialog.showOpenDialog(this.win, {title: 'Port — выбрать для телефона', properties: action === 'choose-folder' ? ['openDirectory'] : ['openFile', 'multiSelections']}));
      if (answer.canceled || !answer.filePaths?.length) throw Error('Файлы не выбраны.'); selected = answer.filePaths;
    }
    this.guard(); const value = await this.files.prepareSource(selected);
    if (this.closed || !this.isAllowed()) { await this.files.pause({sourceId: value.sourceId}); throw Error('Доступ к файлам Порта отозван.'); }
    this.sources.add(value.sourceId); return value;
  }
  async destination(args) {
    if (args.peerDeviceId !== this.peerDeviceId || args.resume === true) throw Error('Подтверждение относится к другому подключению.');
    const answer = await this.dialog(() => this.e.dialog.showOpenDialog(this.win, {title: 'Port — куда сохранить файлы телефона', properties: ['openDirectory', 'createDirectory']}));
    if (answer.canceled || answer.filePaths?.length !== 1) throw Error('Папка получения не выбрана.');
    this.guard(); const value = await this.files.prepareReceive({manifest: args.manifest, manifestHash: args.manifestHash, peerDeviceId: this.peerDeviceId, destination: answer.filePaths[0], resume: false});
    if (this.closed || !this.isAllowed()) { await this.files.pause({receiveId: value.receiveId}); throw Error('Доступ к файлам Порта отозван.'); }
    this.receivers.add(value.receiveId); return value;
  }
  async command(action, args = {}) {
    this.guard(); if (!args || typeof args !== 'object' || Array.isArray(args)) throw Error('Недопустимое действие с файлами.');
    await this.initialize();
    if (['choose-source', 'choose-folder', 'prepare-drop'].includes(action)) return this.source(action, args);
    if (action === 'choose-destination') return this.destination(args);
    const source = typeof args.sourceId === 'string' && this.sources.has(args.sourceId), receive = typeof args.receiveId === 'string' && this.receivers.has(args.receiveId);
    let value;
    if (action === 'bind-peer') {
      if (!source || args.peerDeviceId !== this.peerDeviceId) throw Error('Нет разрешения на выбранные файлы.');
      value = await this.files.bindPeer({sourceId: args.sourceId, peerDeviceId: this.peerDeviceId});
    } else if (action === 'read-block' || action === 'source-hash') {
      if (!source) throw Error('Нет разрешения на чтение файла.');
      value = await this.files[action === 'read-block' ? 'readBlock' : 'sourceHash'](args);
    } else if (action === 'write-block' || action === 'complete-file') {
      if (!receive) throw Error('Нет разрешения на сохранение файла.');
      value = await this.files[action === 'write-block' ? 'writeBlock' : 'completeFile'](args);
    } else if (action === 'finish' || action === 'pause') {
      if (!source && !receive) throw Error('Передача не принадлежит текущему подключению.');
      value = await this.files[action]({...(source ? {sourceId: args.sourceId} : {}), ...(receive ? {receiveId: args.receiveId} : {})});
      if (source) this.sources.delete(args.sourceId); if (receive) this.receivers.delete(args.receiveId);
    } else throw Error('Неизвестное действие с файлами Порта.');
    try { this.guard(); } catch (error) { if (Buffer.isBuffer(value?.data)) value.data.fill(0); throw error; }
    return value;
  }
  async close() { if (this.closed) return; this.closed = true; this.sources.clear(); this.receivers.clear(); await this.files.close(); }
}
module.exports = {PortFiles};
