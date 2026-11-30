'use strict';

// The main process validates the pinned scrcpy wire format. This sandboxed
// decoder owns only pixels and UI input; it has no ADB, filesystem or Node API.
(function (root) {
  const LIMIT = 8 * 1024 * 1024;
  function bytes(value) { if (!(value instanceof Uint8Array) || !value.length || value.length > LIMIT) throw Error('Invalid Android video packet'); return value; }
  function nalUnits(value) {
    const data = bytes(value), starts = [];
    for (let i = 0; i + 3 <= data.length; i++) {
      if (data[i] || data[i + 1]) continue;
      if (data[i + 2] === 1) { starts.push({at: i, body: i + 3}); i += 2; }
      else if (i + 4 <= data.length && data[i + 2] === 0 && data[i + 3] === 1) { starts.push({at: i, body: i + 4}); i += 3; }
    }
    if (!starts.length || starts[0].at !== 0) throw Error('Android H.264 is not Annex B');
    return starts.map((part, i) => data.subarray(part.body, i + 1 < starts.length ? starts[i + 1].at : data.length)).filter(part => part.length);
  }
  function configuration(sps, pps) {
    if (!sps || !pps || sps.length < 4 || (sps[0] & 31) !== 7 || (pps[0] & 31) !== 8) throw Error('Android H.264 parameter sets are incomplete');
    const codec = 'avc1.' + [...sps.subarray(1, 4)].map(value => value.toString(16).padStart(2, '0')).join('');
    const header = new Uint8Array(8 + sps.length + pps.length);
    header.set([0, 0, 0, 1]); header.set(sps, 4); header.set([0, 0, 0, 1], 4 + sps.length); header.set(pps, 8 + sps.length);
    return {codec, header};
  }
  function createMousePortAndroidSessions({notify = async () => {}, subscribe, createCanvas, onChange = () => {},
    VideoDecoder = root.VideoDecoder, EncodedVideoChunk = root.EncodedVideoChunk,
    requestFrame = callback => root.requestAnimationFrame(callback), cancelFrame = id => root.cancelAnimationFrame(id), now = () => performance.now()} = {}) {
    const records = new Map(); let destroyed = false;
    const current = record => !destroyed && records.get(record.id) === record;
    function changed(record) { onChange(record, records); }
    function closeDecoder(record) {
      record.decoderGeneration++;
      record.drain?.(); record.drain = null;
      if (record.frameHandle !== null) cancelFrame(record.frameHandle);
      record.frameHandle = null; record.frame?.close(); record.frame = null;
      try { if (record.decoder?.state !== 'closed') record.decoder?.close(); } catch {}
      record.decoder = null;
    }
    async function stopRecord(record, reason = 'user', notifyEnd = true) {
      if (!record || records.get(record.id) !== record) return false;
      records.delete(record.id); record.status = 'stopped'; record.reason = reason;
      closeDecoder(record); record.video.width = 1; record.video.height = 1; record.video.remove?.();
      record.sps = record.pps = record.header = null; changed(record);
      if (notifyEnd) try { await notify('capture-ended', {id: record.id, captureId: record.captureId, reason}); } catch {}
      return true;
    }
    function stop(id, reason) { return stopRecord(records.get(id), reason); }
    function failed(record, error) { if (!current(record)) return; record.error = error; void stopRecord(record, 'decoder-failed'); }
    async function firstFrame(record, width, height) {
      if (!current(record) || record.started) return;
      record.started = true; record.stats = {width, height, fps: null, measuredAt: null};
      try {
        await notify('capture-started', {id: record.id, captureId: record.captureId, width, height});
        if (!current(record)) return;
        record.status = 'live'; changed(record);
      } catch (error) { failed(record, error); }
    }
    function output(record, generation, frame) {
      if (!current(record) || generation !== record.decoderGeneration) { frame.close(); return; }
      record.frame?.close(); record.frame = frame;
      if (record.frameHandle !== null) return;
      record.frameHandle = requestFrame(at => {
        record.frameHandle = null; const picture = record.frame; record.frame = null;
        if (!picture) return;
        try {
          if (!current(record) || generation !== record.decoderGeneration) return;
          const width = picture.displayWidth, height = picture.displayHeight;
          if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1 || width > 32768 || height > 32768) throw Error('Invalid decoded Android frame');
          if (record.video.width !== width || record.video.height !== height) { record.video.width = width; record.video.height = height; }
          record.context.drawImage(picture, 0, 0, width, height);
          record.frameCount++;
          void firstFrame(record, width, height);
          const timestamp = Number.isFinite(at) ? at : now();
          if (!record.sample) record.sample = {at: timestamp, count: record.frameCount};
          const elapsed = timestamp - record.sample.at;
          if (record.status === 'live' && elapsed >= 1000) {
            const fps = Math.round((record.frameCount - record.sample.count) * 10000 / elapsed) / 10;
            record.sample = {at: timestamp, count: record.frameCount}; record.stats = {width, height, fps, measuredAt: timestamp}; changed(record);
            void Promise.resolve(notify('capture-stats', {id: record.id, captureId: record.captureId, width, height, fps})).catch(() => {});
          }
        } catch (error) { failed(record, error); }
        finally { picture.close(); }
      });
    }
    async function configure(record) {
      if (!record.sps || !record.pps) return;
      const value = configuration(record.sps, record.pps);
      closeDecoder(record);
      const generation = record.decoderGeneration, options = {codec: value.codec, optimizeForLatency: true};
      const support = await VideoDecoder.isConfigSupported(options);
      if (!current(record) || generation !== record.decoderGeneration) return;
      if (!support.supported) throw Error('Этот Mac не поддерживает видеокодек подключённого Android.');
      record.header = value.header; record.needKey = true;
      const decoder = new VideoDecoder({output: frame => output(record, generation, frame), error: error => { if (generation === record.decoderGeneration) failed(record, error); }});
      record.decoder = decoder;
      decoder.addEventListener('dequeue', () => { if (decoder.decodeQueueSize < 6) { record.drain?.(); record.drain = null; } });
      decoder.configure(options);
    }
    async function consume(record, message) {
      if (!current(record)) return;
      if (message.type === 'session') {
        if (!Number.isInteger(message.width) || !Number.isInteger(message.height) || message.width < 1 || message.height < 1 || message.width > 32768 || message.height > 32768) throw Error('Invalid Android dimensions');
        closeDecoder(record); record.sps = record.pps = record.header = null; record.needKey = true;
        record.streamWidth = message.width; record.streamHeight = message.height;
      } else if (message.type === 'config') {
        if (!record.streamWidth) throw Error('Android configuration without session');
        const data = bytes(message.data); if (data.length > 262144) throw Error('Android H.264 configuration limit');
        for (const nal of nalUnits(data)) {
          if ((nal[0] & 31) === 7) record.sps = nal.slice();
          else if ((nal[0] & 31) === 8) record.pps = nal.slice();
        }
        await configure(record);
      } else if (message.type === 'frame') {
        const data = bytes(message.data);
        if (!record.decoder || !record.header || !Number.isSafeInteger(message.pts) || message.pts < 0 || typeof message.keyFrame !== 'boolean') throw Error('Invalid Android video frame');
        if (!record.needKey || message.keyFrame) {
          if (record.decoder.decodeQueueSize >= 6) await new Promise(resolve => { record.drain = resolve; });
          if (!current(record)) return;
          let payload = data;
          if (message.keyFrame) { payload = new Uint8Array(record.header.length + data.length); payload.set(record.header); payload.set(data, record.header.length); }
          record.decoder.decode(new EncodedVideoChunk({type: message.keyFrame ? 'key' : 'delta', timestamp: message.pts, data: payload}));
          record.needKey = false;
        }
      } else throw Error('Unknown Android video packet');
      if (current(record)) await notify('android-frame-ack', {id: record.id, captureId: record.captureId, sequence: message.sequence});
    }
    function receive(message) {
      const record = records.get(message?.id);
      if (!record || !current(record) || record.captureId !== message.captureId) return;
      if (!Number.isSafeInteger(message.sequence) || message.sequence !== record.sequence + 1 || record.queued >= 64) return failed(record, Error('Android video sequence was interrupted'));
      record.sequence = message.sequence; record.queued++;
      record.chain = record.chain.then(() => consume(record, message)).catch(error => failed(record, error)).finally(() => { record.queued--; });
    }
    async function start(info) {
      if (destroyed) throw Error('Port закрыт');
      if (!info?.id || !info.captureId || !['android-direct', 'android-lan'].includes(info.adapter)) throw Error('Invalid direct Android capture');
      if (typeof VideoDecoder !== 'function' || typeof VideoDecoder.isConfigSupported !== 'function' || typeof EncodedVideoChunk !== 'function' || typeof createCanvas !== 'function') throw Error('Декодирование Android недоступно в этом Mouse.');
      const previous = records.get(info.id); if (previous?.captureId === info.captureId) return previous;
      if (previous) void stopRecord(previous, 'replaced');
      const video = createCanvas(), context = video.getContext('2d', {alpha: false, desynchronized: true});
      if (!context) throw Error('Не удалось открыть экран Android.');
      const record = {id: info.id, captureId: info.captureId, info: {...info}, video, context, status: 'connecting', started: false,
        stats: {width: 0, height: 0, fps: null, measuredAt: null}, decoder: null, decoderGeneration: 0, frame: null, frameHandle: null,
        streamWidth: 0, streamHeight: 0, sequence: 0, queued: 0, chain: Promise.resolve(), frameCount: 0, sample: null, needKey: true, drain: null};
      records.set(record.id, record); changed(record); return record;
    }
    function reconcile(state) {
      const wanted = new Map((state?.sessions || []).map(info => [info.id, info]));
      const reason = state?.private ? 'private' : state?.locked ? 'locked' : state?.available === false ? 'unavailable' : '';
      for (const record of [...records.values()]) {
        const info = wanted.get(record.id);
        if (!reason && info?.adapter === 'android-lan' && (info.status === 'paused' || info.phoneControl?.locked || ['locked','paused','permission-required','stopped'].includes(info.screenState))) { void stopRecord(record, 'paused', false); continue; }
        if (reason || !info || info.captureId !== record.captureId || !['android-direct', 'android-lan'].includes(info.adapter) || ['stopped', 'error'].includes(info.status)) void stopRecord(record, reason || 'replaced');
        else record.info = {...info};
      }
    }
    const unsubscribe = typeof subscribe === 'function' ? subscribe(receive) : null;
    async function destroy() { if (destroyed) return; destroyed = true; unsubscribe?.(); await Promise.all([...records.values()].map(record => stopRecord(record, 'destroyed'))); }
    return {start, stop, receive, reconcile, destroy, records, get: id => records.get(id) || null};
  }
  function createMousePortSessionHub(windowSessions, androidSessions) {
    const all = [windowSessions, androidSessions].filter(Boolean);
    return {
      get records() { return new Map(all.flatMap(sessions => [...sessions.records])); },
      get(id) { return all.map(sessions => sessions.get(id)).find(Boolean) || null; },
      async start(info) {
        const target = ['android-direct', 'android-lan'].includes(info.adapter) ? androidSessions : windowSessions;
        if (!target) throw Error('Адаптер телефона недоступен');
        for (const sessions of all) if (sessions !== target) void sessions.stop(info.id, 'replaced');
        return target.start(info);
      },
      stop(id, reason) { return Promise.all(all.map(sessions => sessions.stop(id, reason))); },
      reconcile(state) { for (const sessions of all) sessions.reconcile(state); },
      destroy() { return Promise.all(all.map(sessions => sessions.destroy())); },
    };
  }
  Object.assign(root, {createMousePortAndroidSessions, createMousePortSessionHub});
  if (typeof module === 'object' && module.exports) module.exports = {createMousePortAndroidSessions, createMousePortSessionHub, nalUnits, configuration};
})(globalThis);
