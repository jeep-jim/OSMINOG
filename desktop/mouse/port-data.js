'use strict';

// Only the authenticated companion carries SDP. File bytes use the unchanged
// Flash transport on a separate reliable DataChannel, with native file grants.
(function (root) {
  const ID = /^[a-f0-9]{32}$/, HASH = /^[a-f0-9]{64}$/, encoder = new TextEncoder(), CONTROL_LIMIT = 73728;
  const need = (value, message) => { if (!value) throw Error(message || 'Недопустимое сообщение Порта.'); };
  const exact = (value, fields) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
  const reliable = channel => channel && channel.ordered !== false && channel.maxRetransmits == null && channel.maxPacketLifeTime == null;
  function textMessage(value) {
    need(exact(value, ['v', 'type', 'kind', 'requestId', 'text']) && value.v === 1 && value.type === 'text' && ['clipboard', 'url', 'selection'].includes(value.kind) && ID.test(value.requestId) && typeof value.text === 'string' && !value.text.includes('\0') && encoder.encode(value.text).length <= 65536);
    if (value.kind === 'url') { const url = new URL(value.text); need(['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && !/[\r\n]/.test(value.text), 'Недопустимая ссылка телефона.'); }
    return value;
  }
  function fileOffer(value) {
    need(exact(value, ['v', 'type', 'transferId', 'manifestHash', 'fileCount', 'directoryCount', 'totalBytes']) && value.v === 1 && value.type === 'file-offer' && ID.test(value.transferId) && HASH.test(value.manifestHash));
    for (const name of ['fileCount', 'directoryCount', 'totalBytes']) need(Number.isSafeInteger(value[name]) && value[name] >= 0);
    need(value.fileCount <= 1000 && value.directoryCount <= 1000 && value.fileCount + value.directoryCount > 0 && value.totalBytes <= 100000000000, 'Порт принимает до 1000 файлов и 1000 папок за передачу.');
    return value;
  }
  function createMousePortData({N, notify = (action, args) => N.port(action, args), onChange = () => {}, onText = () => {},
    RTC = root.RTCPeerConnection, Flash = root.MouseFlashTransfer, crypto = root.crypto, now = () => performance.now(),
    setTimer = setTimeout, clearTimer = clearTimeout, setEvery = setInterval, clearEvery = clearInterval} = {}) {
    const records = new Map(), attempted = new Map(), intents = new Map(); let destroyed = false, latestState = null;
    const id = () => [...crypto.getRandomValues(new Uint8Array(16))].map(value => value.toString(16).padStart(2, '0')).join('');
    const current = r => !destroyed && records.get(r.id) === r && !r.closed;
    const args = r => ({id: r.id, captureId: r.captureId});
    const changed = r => onChange(r);
    function signal(r, value) { need(current(r), 'Канал Порта закрыт.'); return notify('companion-signal', {...args(r), signal: {type: 'rtc', session: r.session, ...value}}); }
    function send(r, value) {
      need(current(r) && r.status === 'connected' && r.control?.readyState === 'open', 'Прямой канал данных ещё не открыт.');
      const message = JSON.stringify(value), size = encoder.encode(message).length;
      need(size <= CONTROL_LIMIT && r.control.bufferedAmount + size <= 1048576, 'Телефон не успевает принимать сообщения.'); r.control.send(message);
    }
    async function stop(r, reason = 'disconnected') {
      if (!r || r.closed) return;
      r.closed = true; clearTimer(r.deadline); clearEvery(r.pingTimer); r.pings.clear();
      r.fileEpoch++;
      r.rejectReady(Error('Канал данных закрыт.'));
      if (r.transfer && !r.transfer.finished) void r.transfer.pause('Подключение Порта завершено.').catch(() => {});
      else if (r.source) void notify('file-native', {...args(r), action: 'pause', payload: {sourceId: r.source.sourceId}}).catch(() => {});
      try { r.fileChannel?.close(); r.control?.close(); r.pc?.close(); } catch {}
      r.offer = r.source = r.transfer = r.fileChannel = null; r.status = reason === 'replaced' || reason === 'destroyed' ? 'stopped' : 'error';
      r.message ||= 'Прямой канал данных закрыт. Видео и управление используют отдельное подключение.'; changed(r);
      if (r.offerQueued) await notify('companion-signal', {...args(r), signal: {type: 'rtc', session: r.session, kind: 'close'}}).catch(() => {});
    }
    function fail(r, error) { if (!current(r)) return; r.message = String(error?.message || 'Прямой канал недоступен.').slice(0, 500); void stop(r, 'error'); }
    async function connected(r) {
      const end = now() + 2000; let pair;
      while (current(r) && now() <= end && !pair) {
        pair = Flash.directCandidatePair(await r.pc.getStats());
        if (!pair) await new Promise(resolve => setTimer(resolve, 50));
      }
      need(current(r) && pair, 'Не подтверждён прямой маршрут между Mac и телефоном.');
      r.pair = pair;
      await notify('data-state', {...args(r), session: r.session, connected: true, localCandidate: pair.local, remoteCandidate: pair.remote, rttMs: null});
      if (!current(r)) return;
      clearTimer(r.deadline); r.status = 'connected'; r.message = ''; changed(r);
      r.resolveReady();
      const ping = () => {
        if (!current(r) || r.control.readyState !== 'open') return;
        for (const [key, start] of r.pings) if (now() - start > 15000) r.pings.delete(key);
        if (r.pings.size >= 4) return;
        const key = id(); r.pings.set(key, now()); try { send(r, {v: 1, type: 'ping', id: key}); } catch (error) { fail(r, error); }
      };
      ping(); r.pingTimer = setEvery(ping, 5000);
    }
    function transferEvent(r, value) {
      if (!current(r)) return;
      if (value.type === 'manifest') {
        const offer = r.offer, manifest = value.manifest;
        need(offer?.accepted && manifest.transferId === offer.transferId && value.manifestHash === offer.manifestHash && manifest.files.length === offer.fileCount && manifest.directories.length === offer.directoryCount && manifest.totalBytes === offer.totalBytes, 'Список файлов отличается от подтверждённого предложения.');
        r.manifest = manifest;
      }
      r.transferState = {phase: value.phase, transferred: value.transferred ?? r.transferState?.transferred ?? 0, totalBytes: value.totalBytes ?? r.offer?.totalBytes ?? 0,
        fileCount: value.fileCount ?? r.offer?.fileCount ?? 0, message: value.message || '', folderName: value.folderName || r.transferState?.folderName || ''};
      if (value.type === 'complete') { r.offer = r.source = null; r.manifest = null; r.transferState.phase = 'complete'; }
      if (value.type === 'error' || value.type === 'paused') { r.offer = r.source = null; r.manifest = null; }
      changed(r);
    }
    function attachFile(r, channel, role) {
      need(current(r) && reliable(channel) && r.offer?.accepted && channel.label === 'mouse-port-file-v1:' + r.offer.transferId && (!r.transfer || r.transfer.finished || r.transfer.stopped), 'Файловый канал не подтверждён.');
      const fileEpoch = ++r.fileEpoch;
      r.fileChannel?.close(); r.fileChannel = channel;
      const transfer = r.transfer = new Flash.Transfer({role, channel, source: role === 'host' ? r.source : null, peerDeviceId: r.peerDeviceId, manifestHash: r.offer.manifestHash,
        callNative: (action, payload) => {
          // Cleanup addresses an exact old capability; it must still run after
          // cancellation. Every operation that can read/write needs this file.
          if (action !== 'pause') need(current(r) && r.fileEpoch === fileEpoch, 'Подключение изменилось.');
          return notify('file-native', {...args(r), action, payload});
        },
        onEvent: value => { if (!current(r) || r.fileEpoch !== fileEpoch) return; try { transferEvent(r, value); } catch (error) { transfer.pause(error.message).catch(() => {}); } },
      });
      if (role === 'host') void transfer.approveHost().catch(error => { if (current(r) && r.fileEpoch === fileEpoch) { r.message = error.message; changed(r); } });
    }
    async function receive(r, raw) {
      need(typeof raw === 'string' && encoder.encode(raw).length <= CONTROL_LIMIT, 'Недопустимый пакет данных Порта.');
      const value = JSON.parse(raw); need(value && value.v === 1);
      if (value.type === 'ping' || value.type === 'pong') {
        need(exact(value, ['v', 'type', 'id']) && ID.test(value.id));
        if (value.type === 'ping') send(r, {v: 1, type: 'pong', id: value.id});
        else if (r.pings.has(value.id)) {
          const elapsed = now() - r.pings.get(value.id); r.pings.delete(value.id);
          if (elapsed >= 0 && elapsed <= 60000) {
            r.rttMs = Math.round(elapsed * 10) / 10; changed(r);
            await notify('data-state', {...args(r), session: r.session, connected: true, localCandidate: r.pair.local, remoteCandidate: r.pair.remote, rttMs: r.rttMs});
          }
        }
        return;
      }
      if (value.type === 'text') {
        textMessage(value); need(!r.seenText.has(value.requestId), 'Повтор текстового действия.'); r.seenText.add(value.requestId); if (r.seenText.size > 256) r.seenText.delete(r.seenText.values().next().value);
        if (value.kind === 'clipboard') {
          if (r.info.consents?.clipboard) await notify('accept-text', {...args(r), session: r.session, kind: value.kind, text: value.text});
        } else if (value.kind === 'url' && r.info.consents?.autoLinks) await notify('accept-text', {...args(r), session: r.session, kind: 'url', text: value.text, confirmed: false});
        else onText({id: r.id, captureId: r.captureId, session: r.session, ...value});
        return;
      }
      if (value.type === 'file-offer') {
        fileOffer(value);
        if (r.offer || r.transfer && !r.transfer.finished && !r.transfer.stopped) { send(r, {v: 1, type: 'file-answer', transferId: value.transferId, accepted: false}); return; }
        r.offer = {...value, accepted: false, incoming: true}; r.transferState = {phase: 'offer', totalBytes: value.totalBytes, fileCount: value.fileCount}; changed(r); return;
      }
      if (value.type === 'file-answer') {
        need(exact(value, ['v', 'type', 'transferId', 'accepted']) && typeof value.accepted === 'boolean' && r.offer && !r.offer.incoming && !r.offer.accepted && r.source && value.transferId === r.offer.transferId, 'Ответ относится к другой передаче.');
        if (!value.accepted) {
          const source = r.source; r.offer = r.source = null; r.transferState = {phase: 'declined'}; changed(r);
          await notify('file-native', {...args(r), action: 'pause', payload: {sourceId: source.sourceId}}); return;
        }
        r.offer.accepted = true; attachFile(r, r.pc.createDataChannel('mouse-port-file-v1:' + r.offer.transferId, {ordered: true, protocol: 'mouse-flash-v1'}), 'host'); return;
      }
      if (value.type === 'file-cancel') {
        need(exact(value, ['v', 'type', 'transferId']) && ID.test(value.transferId));
        if (r.offer?.transferId === value.transferId) await cancelFile(r.id, false);
        return;
      }
      throw Error('Неизвестное сообщение канала данных.');
    }
    async function start(info, force = false) {
      need(!destroyed && typeof RTC === 'function' && Flash?.Transfer && typeof N?.onPortEvent === 'function', 'Прямой канал данных недоступен.');
      const key = info.captureId + ':' + info.companion?.peerDeviceId;
      if (!force && attempted.get(info.id) === key) return records.get(info.id);
      const intent = (intents.get(info.id) || 0) + 1; intents.set(info.id, intent);
      const previous = records.get(info.id); if (previous) await stop(previous, 'replaced');
      if (destroyed || intents.get(info.id) !== intent) return null;
      if (latestState && (latestState.private || latestState.locked || !latestState.available || !latestState.sessions.some(value => value.id === info.id && value.captureId === info.captureId && value.companion?.peerDeviceId === info.companion.peerDeviceId && value.companion?.status === 'ready'))) return null;
      attempted.set(info.id, key);
      const r = {id: info.id, captureId: info.captureId, peerDeviceId: info.companion.peerDeviceId, info, session: id(), status: 'connecting', closed: false, offerQueued: false, offerSent: false,
        pc: null, control: null, signals: Promise.resolve(), controlSerial: Promise.resolve(), localCandidates: [], remoteCandidates: [],
        pings: new Map(), seenText: new Set(), rttMs: null, pair: null, offer: null, source: null, transfer: null, fileChannel: null, fileEpoch: 0, transferState: null, message: '', queued: 0, queuedBytes: 0};
      r.ready = new Promise((resolve, reject) => { r.resolveReady = resolve; r.rejectReady = reject; }); r.ready.catch(() => {});
      records.set(info.id, r); changed(r);
      try {
        need(ID.test(r.peerDeviceId), 'Не подтверждён компаньон.');
        r.pc = new RTC({iceServers: [], iceTransportPolicy: 'all', bundlePolicy: 'max-bundle'});
        r.deadline = setTimer(() => fail(r, Error('Прямой канал не открылся. Для файлов нужен сетевой маршрут между Mac и телефоном.')), 20000);
        r.pc.onicecandidate = event => {
          if (!current(r) || !event.candidate) return;
          const value = event.candidate.toJSON();
          if (!r.offerSent) { if (r.localCandidates.length >= 128) return fail(r, Error('Слишком много сетевых кандидатов.')); r.localCandidates.push(value); }
          else void signal(r, {kind: 'candidate', candidate: value}).catch(error => fail(r, error));
        };
        r.pc.onconnectionstatechange = () => { if (current(r) && ['failed', 'closed'].includes(r.pc.connectionState)) fail(r, Error('Прямое подключение прервано.')); };
        r.pc.ondatachannel = event => { try { attachFile(r, event.channel, 'join'); } catch (error) { event.channel.close(); if (current(r)) { r.message = error.message; changed(r); } } };
        const channel = r.control = r.pc.createDataChannel('mouse-port-data-v1', {ordered: true}); channel.binaryType = 'arraybuffer';
        channel.onopen = () => { void connected(r).catch(error => fail(r, error)); };
        channel.onclose = () => fail(r, Error('Прямой канал закрыт.')); channel.onerror = () => fail(r, Error('Ошибка прямого канала.'));
        channel.onmessage = event => {
          if (!current(r)) return;
          const length = typeof event.data === 'string' ? encoder.encode(event.data).length : 0;
          if (!length || length > CONTROL_LIMIT || r.queued >= 16 || r.queuedBytes + length > 262144) return fail(r, Error('Очередь канала данных превышена.'));
          r.queued++; r.queuedBytes += length;
          r.controlSerial = r.controlSerial.then(async () => { await r.ready; if (current(r)) return receive(r, event.data); }).catch(error => fail(r, error)).finally(() => { r.queued--; r.queuedBytes -= length; });
        };
        const offer = await r.pc.createOffer(); if (!current(r)) return r;
        await r.pc.setLocalDescription(offer); if (!current(r)) return r;
        r.offerQueued = true; await signal(r, {kind: 'offer', sdp: r.pc.localDescription.sdp}); if (!current(r)) return r;
        r.offerSent = true;
        for (const candidate of r.localCandidates.splice(0)) await signal(r, {kind: 'candidate', candidate});
      } catch (error) { fail(r, error); }
      return r;
    }
    function receiveSignal(event) {
      const r = records.get(event?.id), value = event?.signal;
      if (event?.type !== 'companion-signal' || !r || !current(r) || event.captureId !== r.captureId || value?.session !== r.session) return;
      r.signals = r.signals.then(async () => {
        if (!current(r)) return;
        if (value.kind === 'answer') {
          need(!r.pc.remoteDescription, 'Повтор RTC answer.'); await r.pc.setRemoteDescription({type: 'answer', sdp: value.sdp});
          if (!current(r)) return; for (const candidate of r.remoteCandidates.splice(0)) await r.pc.addIceCandidate(candidate);
        } else if (value.kind === 'candidate') {
          if (r.pc.remoteDescription) await r.pc.addIceCandidate(value.candidate);
          else { need(r.remoteCandidates.length < 128, 'Слишком много сетевых кандидатов.'); r.remoteCandidates.push(value.candidate); }
        } else if (value.kind === 'close') await stop(r, 'peer');
        else throw Error('Неожиданный RTC сигнал.');
      }).catch(error => fail(r, error));
    }
    const unsubscribe = N?.onPortEvent?.(receiveSignal);
    function reconcile(state) {
      latestState = state;
      const wanted = new Map((state?.sessions || []).map(info => [info.id, info]));
      const blocked = destroyed || state?.private || state?.locked || !state?.available;
      for (const r of records.values()) {
        const info = wanted.get(r.id);
        if (blocked || !info || info.captureId !== r.captureId || info.companion?.status !== 'ready' || info.companion.peerDeviceId !== r.peerDeviceId) {
          void stop(r, 'replaced'); attempted.delete(r.id); intents.set(r.id, (intents.get(r.id) || 0) + 1); records.delete(r.id);
        } else r.info = info;
      }
      if (blocked) return;
      for (const info of wanted.values()) if (info.adapter === 'android-direct' && info.status === 'live' && info.companion?.status === 'ready' && info.companion.capabilities?.dataChannel) void start(info).catch(() => {});
    }
    async function offerSource(idValue, source) {
      const r = records.get(idValue); need(r && current(r) && r.status === 'connected', 'Прямой канал данных ещё не открыт.');
      need(!r.offer && (!r.transfer || r.transfer.finished || r.transfer.stopped), 'Дождитесь завершения передачи.');
      const manifest = Flash.validateManifest(source.manifest);
      need(ID.test(source.sourceId) && await Flash.hashManifest(manifest) === source.manifestHash, 'Список файлов изменился.');
      need(current(r) && !r.offer, 'Подключение изменилось.');
      const offer = fileOffer({v: 1, type: 'file-offer', transferId: manifest.transferId, manifestHash: source.manifestHash, fileCount: manifest.files.length, directoryCount: manifest.directories.length, totalBytes: manifest.totalBytes});
      r.source = source; r.offer = {...offer, accepted: false, incoming: false}; r.transferState = {phase: 'waiting-phone', totalBytes: manifest.totalBytes, fileCount: manifest.files.length};
      send(r, offer); changed(r); return {offered: true};
    }
    function answerFile(idValue, accepted) {
      const r = records.get(idValue); need(r && current(r) && r.offer?.incoming && !r.offer.accepted && typeof accepted === 'boolean', 'Предложение уже изменилось.');
      const offer = r.offer; if (accepted) { offer.accepted = true; r.transferState.phase = 'waiting-manifest'; }
      send(r, {v: 1, type: 'file-answer', transferId: offer.transferId, accepted}); if (!accepted) { r.offer = null; r.transferState = {phase: 'declined'}; } changed(r);
    }
    async function receiveFiles(idValue) { const r = records.get(idValue); need(r && current(r) && r.transfer?.phase === 'receiver-approval', 'Сначала подтвердите список файлов.'); await r.transfer.approveReceiver({chooseDirectory: true}); }
    async function cancelFile(idValue, announce = true) {
      const r = records.get(idValue); if (!r || !current(r)) return;
      if (announce && r.offer?.transferId) send(r, {v: 1, type: 'file-cancel', transferId: r.offer.transferId});
      const transfer = r.transfer, source = r.source, channel = r.fileChannel; r.fileEpoch++;
      r.fileChannel = r.transfer = r.source = r.offer = r.manifest = null; r.transferState = {phase: 'paused'}; changed(r);
      // Clear ownership before any native await; a new accepted file can then
      // progress without being cleared by the old transfer's final callback.
      const cleanup = transfer && !transfer.finished && !transfer.stopped ? transfer.pause()
        : source && !transfer ? notify('file-native', {...args(r), action: 'pause', payload: {sourceId: source.sourceId}}) : null;
      channel?.close(); await cleanup;
    }
    function sendText(idValue, kind, text) {
      const r = records.get(idValue); need(r && current(r), 'Канал данных закрыт.');
      const message = textMessage({v: 1, type: 'text', kind, requestId: id(), text});
      if (kind === 'clipboard') need(r.info.consents?.clipboard, 'Обмен буфером не разрешён.'); send(r, message); return {queued: true, requestId: message.requestId};
    }
    async function acceptText(value) {
      const r = records.get(value.id); need(r && current(r) && value.captureId === r.captureId && value.session === r.session, 'Текст относится к прежнему подключению.');
      return notify('accept-text', {...args(r), session: r.session, kind: value.kind, text: value.text, confirmed: true});
    }
    async function destroy() { if (destroyed) return; destroyed = true; unsubscribe?.(); await Promise.all([...records.values()].map(r => stop(r, 'destroyed'))); records.clear(); attempted.clear(); }
    return {records, get: value => records.get(value) || null, reconcile, offerSource, answerFile, receiveFiles, cancelFile, sendText, acceptText, destroy,
      retry: info => start(info, true), receiveSignal};
  }
  root.createMousePortData = createMousePortData;
  if (typeof module === 'object' && module.exports) module.exports = {createMousePortData, textMessage, fileOffer, reliable, CONTROL_LIMIT};
})(globalThis);
