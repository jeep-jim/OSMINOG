'use strict';
// This service owns one isolated local view. Browser pages receive no file or signal capabilities.
const path = require('node:path');
const os = require('node:os');
const {pathToFileURL} = require('node:url');
const {randomBytes,createHash} = require('node:crypto');
const {FlashFiles, FREE_LIMIT, BLOCK_BYTES, validateManifest} = require('./mouse-flash-files.cjs');
const {trustedFrame} = require('./trust.cjs');
const CHANNEL = 'mouse:flash-native';
const FILE_ACTIONS = new Map([['read-block', 'readBlock'], ['source-hash', 'sourceHash'], ['bind-peer', 'bindPeer'], ['write-block', 'writeBlock'], ['complete-file', 'completeFile'], ['finish', 'finish'], ['pause', 'pause']]);
function need(value, message) { if (!value) throw new Error(message); }
function plain(value) { return value && typeof value === 'object' && !Array.isArray(value); }
function stunOnly(values) {
  need(Array.isArray(values) && values.length <= 8, 'Invalid STUN configuration');
  return values.map(value => {
    need(typeof value === 'string' && value.length <= 256 && /^stuns?:[^\s/@?#]+$/i.test(value), 'Only direct STUN discovery is supported');
    return {urls: value};
  });
}
class FlashService {
  constructor({electron, directory, canOpen = () => true, broker = null, stunServers = [], allowLoopback = false, identity = null, choosePaths = null, beforeLoad = null, account = null, getDownloadDirectory = null, onDownload = null, homeShare = null, showHome = null}) {
    this.e = electron; this.directory = directory; this.canOpen = canOpen;
    this.broker = broker; this.stunServers = stunOnly(stunServers); this.allowLoopback = allowLoopback;
    this.providedIdentity = identity; this.choosePaths = choosePaths; this.beforeLoad = beforeLoad; this.account = account;
    this.getDownloadDirectory = getDownloadDirectory; this.onDownload = onDownload;
    this.homeShare = homeShare; this.showHome = showHome;
    this.contacts = new (require('./mouse-flash-contacts.cjs').FlashContacts)({directory});
    this.channel = CHANNEL + ':' + randomBytes(16).toString('hex');
    this.entry = pathToFileURL(path.join(__dirname, 'mouse/flash/index.html')).href;
    this.window = null; this.context = null; this.opening = null; this.stopping = null; this.disposed = false;
    this.e.ipcMain.handle(this.channel, (event, action, payload) => this.handle(event, action, payload));
  }
  live(context) { return !this.disposed && this.context === context && context.active && this.canOpen() && context.window && !context.window.isDestroyed(); }
  assertLive(context) { need(this.live(context), 'Flash is paused or unavailable in this browser mode'); }
  async device() {
    if (this.providedIdentity) return typeof this.providedIdentity === 'function' ? await this.providedIdentity() : this.providedIdentity;
    const {safeStorage} = this.e;
    need(safeStorage?.isEncryptionAvailable(), 'Protected device storage is unavailable. Flash cannot start.');
    const {loadIdentity} = require('./mouse-flash-identity.cjs');
    return loadIdentity({directory: path.join(this.directory, 'identity'), name: os.hostname().replace(/[\x00-\x1f\x7f]/g, '').slice(0, 100) || 'Mouse',
      protect: value => safeStorage.encryptString(value), unprotect: value => safeStorage.decryptString(value)});
  }
  async open(options = {}) {
    need(!this.disposed && this.canOpen(), 'Flash is unavailable in this browser mode');
    if (options.parentWindow) {
      this.panelWanted = true;
      if (options.bounds) this.pendingBounds = require('./mouse-flash-panel.cjs').panelBounds(options.bounds, options.parentWindow);
    }
    if (this.window && !this.window.isDestroyed()) {
      if (options.parentWindow) need(this.window.parentWindow === options.parentWindow, 'Flash belongs to another window');
      if (options.bounds) this.setPanelBounds(options.bounds);
      if (options.theme) this.setAppearance(options.theme);
      this.window.show(); this.window.focus(); return {ok: true};
    }
    if (this.opening) return this.opening;
    this.opening = this._open(options).finally(() => { this.opening = null; }); return this.opening;
  }
  setPanelBounds(bounds) {
    need(bounds && ['x','y','width','height'].every(key => Number.isFinite(bounds[key]) && Math.abs(bounds[key]) <= 32768) && bounds.width >= 0 && bounds.height >= 0, 'Invalid Flash panel bounds');
    if (this.window?.parentWindow) this.window.setBounds(bounds);
    this.pendingBounds = bounds; return {ok: true};
  }
  setPanelVisible(visible) {
    need(typeof visible === 'boolean', 'Invalid Flash visibility');
    this.panelWanted = visible;
    if (this.window?.parentWindow) visible ? this.window.show() : this.window.hide();
    return {ok: true};
  }
  setAppearance(theme) {
    need(['light', 'dark'].includes(theme), 'Invalid Flash theme');
    this.theme = theme;
    if (this.window && !this.window.isDestroyed()) this.window.webContents.send(this.channel + ':appearance', {theme});
    return {ok: true};
  }
  async _open({parentWindow = null, bounds = null, theme = 'dark'} = {}) {
    await this.stopping;
    need(!this.disposed && this.canOpen(), 'Flash is unavailable in this browser mode');
    const identity = await this.device();
    const files = await new FlashFiles({stateDirectory: path.join(this.directory, 'transfers')}).initialize();
    let signal;
    try {
      const {NativeSignalClient} = require('./mouse-flash-signaling.cjs');
      signal = this.broker ? new NativeSignalClient({broker: this.broker, allowLoopback: this.allowLoopback}) : null;
      need(!this.disposed && this.canOpen(), 'Flash is unavailable in this browser mode');
      const partition = 'mouse-flash-' + randomBytes(16).toString('hex');
      const ses = this.e.session.fromPartition(partition, {cache: false});
      ses.setPermissionCheckHandler(() => false); ses.setPermissionRequestHandler((_wc, _permission, done) => done(false));
      ses.on('will-download', event => event.preventDefault());
      // No HTTP/file navigation or renderer fetch is needed: the bounded native proxy owns signaling.
      ses.webRequest.onBeforeRequest({urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*']}, (_details, done) => done({cancel: true}));
      // The native channel is a capability scoped to this particular local view.
      this.e.ipcMain.removeHandler(this.channel); this.channel = CHANNEL + ':' + randomBytes(16).toString('hex');
      this.e.ipcMain.handle(this.channel, (event, action, payload) => this.handle(event, action, payload));
      const webPreferences = {preload: path.join(__dirname, 'mouse-flash-preload.cjs'), partition,
          additionalArguments: ['--mouse-flash-channel=' + this.channel],
          sandbox: true, nodeIntegration: false, contextIsolation: true, webSecurity: true, webviewTag: false};
      const win = parentWindow ? new (require('./mouse-flash-panel.cjs').FlashPanelHost)({electron: this.e, parentWindow, webPreferences, bounds}) :
        new this.e.BrowserWindow({title: 'Mouse Flash', width: 900, height: 830, minWidth: 620, minHeight: 560,
          show: false, backgroundColor: '#10151e', autoHideMenuBar: true, webPreferences});
      this.theme = ['light', 'dark'].includes(theme) ? theme : 'dark';
      const context = {window: win, files, identity, signal, signalIds: new Set(), sourceIds: new Set(), receiveIds: new Set(),
        active: true, pending: 0, dialog: false, blocker: null, verifiedPeers: new Map(), provenPeers: new Map(), provenTranscripts: new Map(), downloads: new Map(), homeSession: null};
      this.window = win; this.context = context;
      context.accounts = new (require('./mouse-flash-accounts.cjs').FlashAccounts)({provider: this.account, identity, broker: this.broker,
        assertLive: () => this.assertLive(context), isListening: () => !win.parentWindow || win.visible,
        ownsInvite: invite => context.hostRoomId === invite.roomId});
      win.webContents.setWindowOpenHandler(() => ({action: 'deny'}));
      win.webContents.on('will-navigate', event => event.preventDefault());
      win.webContents.on('will-redirect', event => event.preventDefault());
      win.webContents.on('will-attach-webview', event => event.preventDefault());
      win.webContents.on('render-process-gone', () => { void this.pause(); });
      win.on('closed', () => { if (this.context === context) void this.pause(); });
      if (this.beforeLoad) await this.beforeLoad(win);
      await win.loadURL(this.entry); this.assertLive(context);
      if (win.parentWindow && this.pendingBounds) win.setBounds(this.pendingBounds);
      if (!win.parentWindow || this.panelWanted !== false) win.show();
      return {ok: true};
    } catch (error) {
      await files.close(); if (this.context) await this.pause(); throw error;
    }
  }
  keepAwake(context) {
    if (context.blocker == null && this.e.powerSaveBlocker) context.blocker = this.e.powerSaveBlocker.start('prevent-app-suspension');
  }
  releaseAwake(context) {
    if (context.homeSession && !context.homeSession.closed) return;
    if (context.blocker != null) { this.e.powerSaveBlocker.stop(context.blocker); context.blocker = null; }
  }
  downloadEvent(context, state, fileId, status) {
    if (!this.onDownload || !this.live(context)) return;
    const file = state.filesById.get(fileId); if (!file) return;
    const id = 'flash:' + state.manifest.transferId + ':' + fileId, previous = context.downloads.get(id), now = Date.now();
    if (previous?.state === 'completed' || status === 'progressing' && previous && now - previous.updatedAt < 250) return;
    const event = {id, source: 'flash', transferId: state.manifest.transferId, fileId, name: path.basename(file.path),
      path: path.join(state.folder, ...file.path.split('/')), receivedBytes: state.offsets.get(fileId) || 0, totalBytes: file.size,
      state: status, startedAt: previous?.startedAt || now, updatedAt: now};
    context.downloads.set(id, event);
    while (context.downloads.size > 128) {
      const removable = [...context.downloads].find(([, item]) => item.state !== 'progressing');
      if (!removable) break;
      context.downloads.delete(removable[0]);
    }
    // The shelf is presentation only; a UI failure cannot invalidate saved bytes.
    try { Promise.resolve(this.onDownload({...event})).catch(() => {}); } catch {}
  }
  interruptDownloads(context) {
    if (!this.onDownload || !this.live(context)) return;
    for (const [id, previous] of context.downloads) {
      if (previous.state !== 'progressing') continue;
      const event = {...previous, state: 'interrupted', updatedAt: Date.now()}; context.downloads.set(id, event);
      try { Promise.resolve(this.onDownload({...event})).catch(() => {}); } catch {}
    }
  }
  async rememberPeer(context, state) {
    const peer = context.verifiedPeers.get(state.peerDeviceId);
    if (peer && context.provenPeers.get(state.peerDeviceId) === peer.publicKey && this.live(context)) {
      await this.contacts.remember(peer).catch(() => {});
    }
  }
  async select(context, kind) {
    need(!context.dialog, 'A file selection is already open'); context.dialog = true;
    try {
      this.assertLive(context);
      const result = this.choosePaths ? await this.choosePaths(kind) : await this.e.dialog.showOpenDialog(context.window.parentWindow || context.window, {
        title: kind === 'source' ? 'Mouse Flash — выбрать файлы' : kind === 'folder' ? 'Mouse Flash — выбрать папки' : 'Mouse Flash — папка для получения',
        buttonLabel: kind === 'destination' ? 'Получить сюда' : 'Выбрать',
        properties: kind === 'source' ? ['openFile', 'multiSelections', 'dontAddToRecent'] :
          kind === 'folder' ? ['openDirectory', 'multiSelections', 'dontAddToRecent'] : ['openDirectory', 'createDirectory', 'dontAddToRecent']
      });
      this.assertLive(context);
      need(result && !result.canceled && Array.isArray(result.filePaths) && result.filePaths.length > 0, 'Выбор отменён');
      return result.filePaths;
    } finally { context.dialog = false; }
  }
  async handle(event, action, payload = {}) {
    const context = this.context;
    need(context && trustedFrame(event, context.window, this.entry), 'Untrusted Flash caller'); this.assertLive(context);
    need(typeof action === 'string' && plain(payload), 'Invalid Flash request');
    need(context.pending < 12, 'Too many concurrent Flash requests'); context.pending++;
    try {
      const result = await this.dispatch(context, action, payload);
      this.assertLive(context); return result;
    } finally { context.pending--; }
  }
  async dispatch(context, action, payload) {
    if (action === 'config') return {device: context.identity.identity, broker: this.broker, stunServers: this.stunServers,
      freeLimitBytes: FREE_LIMIT, blockBytes: BLOCK_BYTES, panel: !!context.window.parentWindow, theme: this.theme, account: await context.accounts.snapshot(),homeShare:{version:1,capture:!!this.homeShare,nativePreview:false},
      ...(process.platform === 'darwin' ? {flashPerformance:{version:1}} : {})};
    if (action.startsWith('home-share-')) return this.homeAction(context, action, payload);
    if (action === 'account-devices') return context.accounts.lookup(payload.accountId);
    if (action === 'account-send') return context.accounts.send(payload);
    if (action === 'account-presence') return context.accounts.presence();
    if (action === 'account-incoming') return context.accounts.incoming();
    if (action === 'account-verify') {
      const peer = await context.accounts.verifyPeer(payload);
      if (peer) context.verifiedPeers.set(peer.deviceId, {...peer, publicKey: payload.identity.publicKey});
      return peer;
    }
    if (action === 'list-contacts') return this.contacts.list();
    if (action === 'remove-contact') return this.contacts.remove(payload.accountId);
    if (action === 'identity-sign') return context.identity.sign(payload.transcriptHash);
    if (action === 'identity-verify') {
      const result = require('./mouse-flash-identity.cjs').verify(payload);
      if (result.ok) { context.provenPeers.set(result.deviceId, payload.identity.publicKey); context.provenTranscripts.set(result.deviceId,payload.transcriptHash); }
      return result;
    }
    if (action === 'copy-invite') {
      need(typeof payload.text === 'string' && payload.text.length <= 8192 && payload.text.startsWith('mouse-flash://join#'), 'Invalid invitation');
      await this.e.clipboard.writeText(payload.text); return {ok: true};
    }
    if (action === 'signal') {
      need(context.signal, 'Flash invitation service is not configured');
      const opening = ['create', 'join'].includes(payload.operation);
      if (opening) need(context.signalIds.size === 0 && !context.signalOpening && !context.transferring && (!context.homeSession || context.homeSession.closed), 'Pause the previous Flash connection first');
      if (opening) { context.signalOpening = true; context.verifiedPeers.clear(); context.provenPeers.clear(); context.provenTranscripts.clear(); context.homeSession=null; }
      let result;
      try { result = await context.signal.call(payload); } finally { if (opening) context.signalOpening = false; }
      if (['create', 'join'].includes(payload.operation)) {
        if (!this.live(context)) { await context.signal.call({operation: 'close', signalId: result.signalId}).catch(() => {}); throw new Error('Flash is paused'); }
        context.signalIds.add(result.signalId);
        if (payload.operation === 'create') context.hostRoomId = result.roomId;
      } else if (payload.operation === 'close') { context.signalIds.delete(payload.signalId); context.hostRoomId = null; }
      return result;
    }
    if (action === 'list-resumable') return context.files.listResumable();
    if (action === 'list-completed') return context.files.listCompleted();
    if (action === 'forget-transfer') return context.files.forget(payload);
    if (action === 'choose-source' || action === 'choose-folder' || action === 'resume-source') {
      need(context.sourceIds.size === 0 && context.receiveIds.size === 0, 'Pause the previous selection first');
      const selected = action === 'resume-source' ? null : await this.select(context, action === 'choose-folder' ? 'folder' : 'source');
      const started = process.platform === 'darwin' ? performance.now() : 0;
      const result = action === 'resume-source' ? await context.files.resumeSource(payload.transferId) :
        await context.files.prepareSource(selected);
      context.sourceIds.add(result.sourceId);
      return process.platform === 'darwin' ? {...result,preparationMs:Math.max(0,performance.now()-started)} : result;
    }
    if (action === 'choose-destination') {
      need(context.receiveIds.size === 0 && context.sourceIds.size === 0, 'Pause the previous receive first');
      validateManifest(payload.manifest, FREE_LIMIT);
      let destination;
      if (payload.resume === true) destination = await context.files.resumeDestination({transferId: payload.manifest.transferId, manifestHash: payload.manifestHash, peerDeviceId: payload.peerDeviceId});
      else if (payload.chooseDirectory !== true) destination = this.getDownloadDirectory ? await this.getDownloadDirectory() : this.e.app?.getPath('downloads');
      if (!destination) destination = (await this.select(context, 'destination'))[0];
      this.assertLive(context);
      const result = await context.files.prepareReceive({manifest: payload.manifest, manifestHash: payload.manifestHash,
        peerDeviceId: payload.peerDeviceId, resume: payload.resume === true, destination});
      context.receiveIds.add(result.receiveId); context.transferring = true; this.keepAwake(context);
      const state = context.files.receiver(result.receiveId), first = state.manifest.files.find(file => !state.complete.has(file.id));
      if (first) this.downloadEvent(context, state, first.id, 'progressing');
      return result;
    }
    const method = FILE_ACTIONS.get(action); need(method, 'Unsupported Flash action');
    if (payload.sourceId) need(context.sourceIds.has(payload.sourceId), 'Unknown source capability');
    if (payload.receiveId) need(context.receiveIds.has(payload.receiveId), 'Unknown receive capability');
    need(!!payload.sourceId !== !!payload.receiveId, 'Exactly one file capability is required');
    const state = payload.receiveId ? context.files.receiver(payload.receiveId) : context.files.source(payload.sourceId);
    const alreadyComplete = action === 'complete-file' && state.complete.has(payload.fileId);
    const result = await context.files[method](payload);
    if (action === 'write-block') this.downloadEvent(context, state, payload.fileId, 'progressing');
    if (action === 'complete-file' && !alreadyComplete) this.downloadEvent(context, state, payload.fileId, 'completed');
    if (action === 'finish') await this.rememberPeer(context, state);
    if (action === 'pause' && payload.receiveId) this.interruptDownloads(context);
    if (action === 'bind-peer') { context.transferring = true; this.keepAwake(context); }
    if (action === 'finish' || action === 'pause') {
      context.sourceIds.delete(payload.sourceId); context.receiveIds.delete(payload.receiveId);
      if (!context.sourceIds.size && !context.receiveIds.size) { context.transferring = false; this.releaseAwake(context); }
    }
    return result;
  }
  async homeAction(context, action, payload) {
    const supported=['home-share-ready','home-share-start','home-share-frame','home-share-stop','home-share-end'];
    need(supported.includes(action),'Unsupported Home sharing action');
    const fields=['peerDeviceId','transcriptHash','sessionHash',...(action==='home-share-frame'?['grantId']:[])];
    need(Object.keys(payload).sort().join(',')===fields.sort().join(','),'Некорректное действие показа Дома.');
    need(/^[a-f0-9]{32}$/.test(payload.peerDeviceId)&&/^[a-f0-9]{64}$/.test(payload.transcriptHash)&&/^[a-f0-9]{64}$/.test(payload.sessionHash)&&
      context.provenPeers.has(payload.peerDeviceId)&&context.provenTranscripts.get(payload.peerDeviceId)===payload.transcriptHash&&
      createHash('sha256').update('MouseHomeShare:v1:'+payload.transcriptHash).digest('hex')===payload.sessionHash,'Устройство не подтвердило этот сеанс показа.');
    const visible=()=>{
      const host=context.window,parent=host.parentWindow||host;
      return(host.parentWindow?host.visible===true:host.isVisible?.()===true)&&parent.isFocused?.()===true;
    };
    let home=context.homeSession;
    if(action==='home-share-ready'){
      need(visible()&&!context.dialog&&!context.transferring&&!context.sourceIds.size&&!context.receiveIds.size,'Подтверди показ в открытом окне Флэш.');
      need(!home||!home.closed&&home.sessionHash===payload.sessionHash&&home.peerDeviceId===payload.peerDeviceId,'Создай новое приглашение показа Дома.');
      if(!home)context.homeSession=home={peerDeviceId:payload.peerDeviceId,transcriptHash:payload.transcriptHash,sessionHash:payload.sessionHash,closed:false,lastFrame:-Infinity};
      this.keepAwake(context);return{ok:true};
    }
    if(!home&&(action==='home-share-stop'||action==='home-share-end'))return{ok:true};
    need(home&&home.sessionHash===payload.sessionHash&&home.peerDeviceId===payload.peerDeviceId&&home.transcriptHash===payload.transcriptHash,'Сеанс показа уже закрыт.');
    if(action==='home-share-stop'||action==='home-share-end'){
      this.homeShare?.stop();home.grantId=null;
      if(action==='home-share-end'){home.closed=true;if(!context.transferring)this.releaseAwake(context);}
      return{ok:true};
    }
    need(!home.closed,'Сеанс показа уже закрыт.');
    if(action==='home-share-start'){
      need(visible()&&this.homeShare&&!context.dialog,'Нажми «Показать мой стол» в открытом Флэше.');
      const result=this.homeShare.start();home.grantId=result.grantId;
      try{
        // The owner's explicit action reveals the existing desk. Hiding Flash
        // keeps its authenticated renderer and RTC session alive.
        if(this.showHome)await this.showHome();
        this.assertLive(context);
        need(context.homeSession===home&&!home.closed&&home.grantId===result.grantId,'Показ уже остановлен.');
        return result;
      }catch(error){this.homeShare.stop();home.grantId=null;throw error;}
    }
    need(/^[a-f0-9]{32}$/.test(payload.grantId)&&payload.grantId===home.grantId,'Показ не разрешён владельцем.');
    const now=Date.now();if(now-home.lastFrame<400)return{ready:false};home.lastFrame=now;
    const result=await this.homeShare.frame(payload.grantId);
    if(home.closed||home.grantId!==payload.grantId)return{ready:false,stopped:true};
    return result;
  }
  pause() {
    const context = this.context;
    if (!context) return this.stopping || Promise.resolve();
    this.interruptDownloads(context); this.homeShare?.stop(); if(context.homeSession)context.homeSession.closed=true;
    context.active = false; this.context = null; this.window = null;
    if (!context.window.isDestroyed()) context.window.destroy(); this.releaseAwake(context);
    this.stopping = Promise.allSettled([context.files.close(), context.signal?.dispose()])
      .then(() => {}).finally(() => { this.stopping = null; }); return this.stopping;
  }
  async dispose() { this.disposed = true; await this.pause(); this.e.ipcMain.removeHandler(this.channel); }
}
module.exports = {FlashService, stunOnly, CHANNEL};
