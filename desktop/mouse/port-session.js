'use strict';

// A Port stream belongs to a session, never to a grid slot. Reparenting its
// video, changing desktops or parking it must not recreate or stop the track.
(function (root) {
  function createMousePortSessions({capture, createVideo, notify = async () => {}, onChange = () => {}, now = () => performance.now()} = {}) {
    const records = new Map();
    let destroyed = false;
    const current = record => !destroyed && records.get(record.id) === record;
    const changed = record => onChange(record, records);
    const dimensions = record => ({width: record.video.videoWidth || 0, height: record.video.videoHeight || 0});

    function detach(record) {
      if (record.frameHandle !== null) record.video.cancelVideoFrameCallback?.(record.frameHandle);
      record.frameHandle = null;
      for (const [target, type, listener] of record.listeners) target.removeEventListener(type, listener);
      record.listeners.length = 0;
      // Remove listeners before stopping: ending an owned stream is not a new
      // device-ended event, and late capture results are stopped separately.
      for (const track of record.stream?.getTracks() || []) track.stop();
      record.video.pause?.();
      record.video.srcObject = null;
      record.video.remove?.();
      record.stream = null;
    }

    async function stopRecord(record, reason = 'user') {
      if (!record || records.get(record.id) !== record) return false;
      records.delete(record.id);
      record.status = 'stopped';
      record.reason = reason;
      detach(record);
      changed(record);
      // One end receipt per generation. The main process independently checks
      // captureId, so a late receipt cannot end a replacement capture.
      try { await notify('capture-ended', {id: record.id, captureId: record.captureId, reason}); }
      catch (_) { /* Local privacy/track cleanup must not depend on IPC. */ }
      return true;
    }

    function stop(id, reason = 'user') { return stopRecord(records.get(id), reason); }

    function listen(record, target, type, listener) {
      target.addEventListener(type, listener);
      record.listeners.push([target, type, listener]);
    }

    async function firstFrame(record, size) {
      if (!current(record) || record.started || size.width < 1 || size.height < 1) return;
      record.started = true;
      record.stats = {...size, fps: null, measuredAt: null};
      try {
        await notify('capture-started', {id: record.id, captureId: record.captureId, ...size});
        if (!current(record)) return;
        record.status = 'live';
        changed(record);
      } catch (error) {
        if (!current(record)) return;
        record.error = error;
        await stopRecord(record, 'start-rejected');
      }
    }

    function observeFrames(record) {
      const video = record.video;
      if (typeof video.requestVideoFrameCallback !== 'function') {
        // loadeddata means an actual decoded frame exists. Older hosts cannot
        // supply a measured frame rate, so fps remains unknown there.
        const loaded = () => {
          if (current(record) && video.readyState >= 2) void firstFrame(record, dimensions(record));
        };
        listen(record, video, 'loadeddata', loaded);
        loaded();
        return;
      }
      const frame = (timestamp, metadata) => {
        record.frameHandle = null;
        if (!current(record)) return;
        const size = dimensions(record);
        void firstFrame(record, size);
        const at = Number.isFinite(timestamp) ? timestamp : now();
        const count = Number.isFinite(metadata?.presentedFrames) ? metadata.presentedFrames : record.frameCount + 1;
        record.frameCount = count;
        if (record.sample === null) record.sample = {at, count};
        const elapsed = at - record.sample.at;
        if (record.status === 'live' && elapsed >= 1000 && size.width > 0 && size.height > 0) {
          const fps = Math.round(Math.max(0, count - record.sample.count) * 10000 / elapsed) / 10;
          record.sample = {at, count};
          record.stats = {...size, fps, measuredAt: at};
          changed(record);
          void Promise.resolve().then(() => notify('capture-stats', {id: record.id, captureId: record.captureId, ...size, fps})).catch(() => {});
        }
        if (current(record)) record.frameHandle = video.requestVideoFrameCallback(frame);
      };
      record.frameHandle = video.requestVideoFrameCallback(frame);
    }

    async function start(info) {
      if (destroyed) throw Error('Port закрыт');
      if (!info?.id || !info.captureId) throw Error('Не получено разрешение на выбранное окно');
      if (typeof capture !== 'function' || typeof createVideo !== 'function') throw Error('Захват окна недоступен');
      const previous = records.get(info.id);
      if (previous?.captureId === info.captureId) return previous.pending || previous;
      // Cleanup is synchronous; an obsolete native end ACK must neither delay
      // the new grant nor overwrite a later start that won while awaiting it.
      if (previous) void stopRecord(previous, 'replaced');
      if (destroyed) return null;
      const video = createVideo();
      video.autoplay = true;
      video.muted = true;
      video.playsInline = true;
      video.setAttribute?.('playsinline', '');
      const record = {
        id: info.id, captureId: info.captureId, info: {...info}, video,
        stream: null, status: 'connecting', started: false, listeners: [],
        frameHandle: null, frameCount: 0, sample: null, stats: {width: 0, height: 0, fps: null, measuredAt: null}, pending: null,
      };
      records.set(record.id, record);
      changed(record);
      const work = (async () => {
        let stream;
        try {
          stream = await capture({video: true, audio: false});
          if (!current(record)) {
            for (const track of stream.getTracks()) track.stop();
            return null;
          }
          const tracks = stream.getVideoTracks();
          if (!tracks.length || !tracks.some(track => track.readyState === 'live')) throw Error('В выбранном окне нет видеопотока');
          // Audio is never part of this first receiver-window adapter.
          for (const track of stream.getAudioTracks?.() || []) track.stop();
          record.stream = stream;
          for (const track of tracks) listen(record, track, 'ended', () => { if (current(record)) void stopRecord(record, 'source-ended'); });
          listen(record, stream, 'inactive', () => { if (current(record)) void stopRecord(record, 'source-ended'); });
          video.srcObject = stream;
          observeFrames(record);
          const playing = video.play?.();
          playing?.catch(error => {
            if (!current(record)) return;
            record.error = error;
            void stopRecord(record, 'playback-failed');
          });
          changed(record);
          return record;
        } catch (error) {
          if (stream && record.stream !== stream) for (const track of stream.getTracks()) track.stop();
          if (!current(record)) return null;
          record.error = error;
          await stopRecord(record, 'capture-failed');
          throw error;
        }
      })();
      record.pending = work;
      try { return await work; }
      finally { if (record.pending === work) record.pending = null; }
    }

    function reconcile(state) {
      if (!state || !Array.isArray(state.sessions)) return;
      const reason = state.private ? 'private' : state.locked ? 'locked' : state.available === false ? 'unavailable' : '';
      const wanted = new Map(state.sessions.map(info => [info.id, info]));
      for (const record of [...records.values()]) {
        const info = wanted.get(record.id);
        if (reason || !info || info.captureId !== record.captureId || ['stopped', 'error'].includes(info.status)) {
          void stopRecord(record, reason || (!info ? 'removed' : info.captureId !== record.captureId ? 'replaced' : 'source-ended'));
        } else {
          record.info = {...info};
        }
      }
    }

    async function destroy() {
      if (destroyed) return;
      destroyed = true;
      await Promise.all([...records.keys()].map(id => stop(id, 'destroyed')));
    }

    return {start, stop, reconcile, destroy, records, get: id => records.get(id) || null};
  }
  root.createMousePortSessions = createMousePortSessions;
  if (typeof module === 'object' && module.exports) module.exports = {createMousePortSessions};
})(globalThis);
