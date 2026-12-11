/* Only scoped YouTube API responses, after top-level site policy confirmation.
 * Never inspect streaming media, HTML, cookies, request bodies or ad links. */
globalThis.MouseYouTubeAds = (() => {
  'use strict';
  const origins = ['https://m.youtube.com', 'https://www.youtube.com'];
  const api = '/youtubei/v1/';
  const sequence = api + 'reel/reel_watch_sequence';
  const endpoints = new Set([sequence, api + 'reel/reel_item_watch', api + 'player', api + 'get_watch']);
  const limit = 2 * 1024 * 1024;

  function host(url) {
    try {
      const parsed = new URL(url);
      if (!parsed.username && !parsed.password && origins.includes(parsed.origin)) return parsed.hostname;
    } catch {}
    return '';
  }

  function prune(response, path) {
    let changed = false;
    if (!response || Array.isArray(response) || typeof response !== 'object') return false;
    if (path === sequence) {
      for (const list of [response, response.reelWatchSequenceResponse]) {
        if (!Array.isArray(list?.entries)) continue;
        // Overlay, paid promotion, titles and adClientParams alone are not ads.
        const kept = list.entries.filter(entry => entry?.command?.reelWatchEndpoint?.adClientParams?.isAd !== true);
        if (kept.length !== list.entries.length) {
          list.entries = kept;
          changed = true;
        }
      }
    } else {
      for (const player of [response, response.playerResponse]) {
        for (const key of ['adPlacements', 'playerAds', 'adSlots']) {
          if (Array.isArray(player?.[key]) && player[key].length) {
            delete player[key];
            changed = true;
          }
        }
      }
    }
    return changed;
  }

  function rewrite(chunks, size, path) {
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const part of chunks) {
      bytes.set(new Uint8Array(part), offset);
      offset += part.byteLength;
    }
    const text = new TextDecoder('utf-8', {fatal: true}).decode(bytes);
    if (!(path === sequence ? /"isAd"/ : /"(adPlacements|playerAds|adSlots)"/).test(text)) return;
    const response = JSON.parse(text);
    if (prune(response, path)) return new TextEncoder().encode(JSON.stringify(response));
  }

  function install(request, protects) {
    if (typeof request.filterResponseData !== 'function' || !request.onHeadersReceived) return;
    let active = 0;
    function intercept(details) {
      if (active >= 3 || details.type !== 'xmlhttprequest' || details.method !== 'POST' ||
          details.statusCode !== 200 || details.frameId !== 0 || !Number.isSafeInteger(details.tabId) || details.tabId < 0) return;
      const site = host(details.documentUrl);
      if (!site || site !== host(details.url) || (details.originUrl && site !== host(details.originUrl)) ||
          !protects(site)) return;
      const path = new URL(details.url).pathname;
      if (!endpoints.has(path)) return;
      const header = key => details.responseHeaders?.find(h => h.name.toLowerCase() === key)?.value;
      if (!/^application\/json(?:\s*;\s*charset\s*=\s*"?utf-8"?)?\s*$/i.test(header('content-type')) ||
          Number(header('content-length')) > limit) return;
      let stream;
      try { stream = request.filterResponseData(details.requestId); } catch { return; }
      if (!stream) return;
      active++;
      let chunks = [], size = 0;
      function finish() {
        if (chunks) active--;
        chunks = null;
      }
      function passThrough() {
        if (!chunks) return;
        try { for (const chunk of chunks) stream.write(chunk); }
        finally { finish(); stream.disconnect(); }
      }
      stream.onerror = finish;
      stream.ondata = event => {
        if (!chunks) return;
        chunks.push(event.data);
        size += event.data.byteLength;
        if (size > limit || chunks.length > 512 || !protects(site)) passThrough();
      };
      stream.onstop = () => {
        if (!chunks) return;
        let updated;
        try {
          if (protects(site)) updated = rewrite(chunks, size, path);
        } catch {} // Unknown encodings and malformed JSON are returned byte-for-byte.
        try {
          if (updated) stream.write(updated);
          else for (const chunk of chunks) stream.write(chunk);
        } finally { finish(); stream.close(); }
      };
    }
    request.onHeadersReceived.addListener(intercept, {
      urls: origins.map(origin => origin + api + '*'), types: ['xmlhttprequest']
    }, ['blocking', 'responseHeaders']);
  }
  return {host, install};
})();
