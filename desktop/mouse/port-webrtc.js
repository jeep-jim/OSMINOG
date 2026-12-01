'use strict';

(function (root) {
  const ACTIONS = new Set(['android-input', 'android-type', 'android-display', 'android-frame-ack', 'capture-started', 'capture-stats']);
  function createMousePortWebRTC({N, PeerConnection = root.RTCPeerConnection} = {}) {
    let active = null, destroyed = false, generation = 0;
    const listeners = new Set();
    const current = record => !destroyed && active === record && !record.closed;
    const native = (action, args) => N.port(action, args);
    function stop(record = active) {
      if (!record || record.closed) return; record.closed = true;
      if (active === record) active = null;
      record.assembler.close();
      for (const pending of record.pending.values()) { clearTimeout(pending.timer); pending.reject(Error('Соединение Порта закрыто.')); }
      record.pending.clear();
      record.cancelReady?.(); record.cancelReady = null;
      if (record.channel) record.channel.onmessage = record.channel.onclose = record.channel.onerror = record.channel.onopen = null;
      try { record.channel?.close(); } catch {}
      record.peer.onconnectionstatechange = record.peer.ondatachannel = null;
      try { record.peer.close(); } catch {}
    }
    function failed(record, error) {
      if (!current(record)) return;
      stop(record); void Promise.resolve(native('capture-ended', {...record.args, reason: 'video-channel-failed'})).catch(() => {});
    }
    function wait(record, predicate, timeout = 12000, timeoutMessage = 'Не удалось открыть локальный видеоканал Порта.') {
      return new Promise((resolve, reject) => {
        const start = Date.now(); let timer, done = false;
        const finish = error => { if (done) return; done = true; clearTimeout(timer); record.cancelReady = null; error ? reject(error) : resolve(); };
        record.cancelReady = () => finish(Error('Подключение Порта отменено.'));
        const tick = () => {
          if (!current(record)) return finish(Error('Подключение Порта отменено.'));
          if (predicate()) return finish();
          if (Date.now() - start >= timeout) return finish(Error(timeoutMessage));
          timer = setTimeout(tick, 10);
        }; tick();
      });
    }
    function channel(record, dataChannel) {
      if (!current(record) || record.channel || dataChannel.label !== 'mouse-port-h264-v1' || !dataChannel.ordered) { dataChannel.close(); return; }
      record.channel = dataChannel; dataChannel.binaryType = 'arraybuffer';
      dataChannel.onmessage = event => {
        if (!current(record)) return;
        try {
          if (typeof event.data === 'string') {
            if (event.data.length > 32768) throw Error('Port reply is too large');
            const reply = JSON.parse(event.data), pending = record.pending.get(reply.requestId);
            if (reply.type !== 'result' || !pending) throw Error('Unexpected Port reply');
            record.pending.delete(reply.requestId); clearTimeout(pending.timer);
            reply.error ? pending.reject(Error(String(reply.error).slice(0, 500))) : pending.resolve(reply.result); return;
          }
          if (!(event.data instanceof ArrayBuffer)) throw Error('Invalid Port video message');
          const packet = record.assembler.push(new Uint8Array(event.data));
          if (!packet) return;
          if (packet.id !== record.args.id || packet.captureId !== record.args.captureId) throw Error('Stale Port video');
          for (const listener of listeners) listener(packet);
        } catch (error) { failed(record, error); }
      };
      dataChannel.onclose = dataChannel.onerror = () => failed(record, Error('Port video disconnected'));
    }
    async function connect(args) {
      if (destroyed || typeof PeerConnection !== 'function' || !root.MousePortRtcWire) throw Error('WebRTC недоступен в этом Mouse.');
      stop(); const intent = ++generation;
      const record = {args: {id: args.id, captureId: args.captureId}, peer: new PeerConnection({iceServers: []}),
        channel: null, closed: false, pending: new Map(), requestId: 0, assembler: new root.MousePortRtcWire.Assembler()};
      active = record;
      record.peer.ondatachannel = event => channel(record, event.channel);
      record.peer.onconnectionstatechange = () => { if (['failed','closed'].includes(record.peer.connectionState)) failed(record, Error('Port video disconnected')); };
      try {
        const offer = await native('android-rtc-offer', args);
        if (!current(record) || intent !== generation) throw Error('Подключение Порта отменено.');
        await record.peer.setRemoteDescription(offer);
        await record.peer.setLocalDescription(await record.peer.createAnswer());
        await wait(record, () => record.peer.iceGatheringState === 'complete', 12000,
          'Не удалось подготовить локальный видеоканал: WebRTC не завершил поиск сетевых адресов.');
        if (!current(record)) throw Error('Подключение Порта отменено.');
        await native('android-rtc-answer', {...args, description: {type: 'answer', sdp: record.peer.localDescription.sdp}});
        await wait(record, () => record.channel?.readyState === 'open');
        return await native('android-connect', args);
      } catch (error) { failed(record, error); throw error; }
    }
    function request(record, action, args) {
      if (!current(record) || record.channel?.readyState !== 'open' || record.pending.size >= 48 || record.channel.bufferedAmount > 262144) return Promise.reject(Error('Канал управления Порта занят.'));
      const requestId = ++record.requestId, text = JSON.stringify({type: 'command', requestId, action, args});
      if (new TextEncoder().encode(text).length > 32768) return Promise.reject(Error('Слишком большая команда Порта.'));
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => { if (record.pending.delete(requestId)) { reject(Error('Телефон не ответил вовремя.')); failed(record, Error('Port command timeout')); } }, 8000);
        record.pending.set(requestId, {resolve, reject, timer});
        try { record.channel.send(text); } catch (error) { clearTimeout(timer); record.pending.delete(requestId); reject(error); failed(record, error); }
      });
    }
    async function call(action, args = {}) {
      if (action === 'android-connect') return connect(args);
      const record = active;
      if (record && args.id === record.args.id && args.captureId === record.args.captureId && ACTIONS.has(action)) return request(record, action, args);
      if (['disconnect','capture-ended','android-wireless-setup','android-reconnect','android-forget','select-source','android-select','lan-start'].includes(action)) {
        if (!args.captureId || args.captureId === record?.args.captureId) { generation++; stop(record); }
      }
      return native(action, args);
    }
    const offVideo = N.onPortVideo?.(packet => { for (const listener of listeners) listener(packet); });
    function reconcile(state) {
      if (!active) return;
      const info = state?.sessions?.find(item => item.id === active.args.id && item.captureId === active.args.captureId && item.adapter === 'android-direct');
      if (state?.private || state?.locked || state?.available === false || !info || ['error','stopped'].includes(info.status)) { generation++; stop(); }
    }
    return {call, reconcile, subscribeVideo(fn) { listeners.add(fn); return () => listeners.delete(fn); },
      destroy() { if (destroyed) return; destroyed = true; generation++; stop(); offVideo?.(); listeners.clear(); }};
  }
  root.createMousePortWebRTC = createMousePortWebRTC;
  if (typeof module === 'object' && module.exports) module.exports = {createMousePortWebRTC};
})(globalThis);
