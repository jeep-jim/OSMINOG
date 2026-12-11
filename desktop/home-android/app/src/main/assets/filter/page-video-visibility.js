// The host retains active Gecko sessions for music. A document's own hidden
// flag therefore cannot tell us whether its window is on screen in Mouse.
(() => {
  'use strict';
  if (location.protocol !== 'https:' && location.protocol !== 'http:') return;
  const musicHosts = new Set([
    'music.youtube.com', 'music.vk.com', 'music.apple.com', 'open.spotify.com',
    'music.yandex.ru', 'music.yandex.com', 'music.yandex.kz', 'music.yandex.by', 'music.yandex.uz'
  ]);
  // Some music services deliver a song together with cover art in a video
  // stream. Only use the service and route, never track names or page text.
  function musicPage() {
    const host = location.hostname;
    return musicHosts.has(host) ||
      (/^(?:(?:www|m)\.)?vk\.(?:com|ru)$/.test(host) &&
       /^\/(?:music|audio(?:s?-?\d+)?)(?:\/|$)/.test(location.pathname));
  }

  let port = null;
  let hidden = false;
  const playing = new Set();

  function pauseVideo(video) {
    if (video.paused || video.ended || !video.isConnected) {
      playing.delete(video);
      return;
    }
    // Audio-only <video> streams have no decoded picture. Also leave real-time
    // calls and camera previews alone. Never pause the whole tab or call play().
    if (video.videoWidth > 0 && video.videoHeight > 0 && !video.srcObject && !musicPage()) {
      video.pause();
    }
  }
  function connect() {
    if (port) return;
    try {
      const current = browser.runtime.connectNative('mouse_video_visibility');
      port = current;
      current.onMessage.addListener(message => {
        if (port !== current || message?.type !== 'mouse-video-visibility' ||
            typeof message.hidden !== 'boolean') return;
        hidden = message.hidden;
        if (hidden) playing.forEach(pauseVideo);
      });
      current.onDisconnect.addListener(() => {
        if (port === current) { port = null; hidden = false; }
      });
    } catch { port = null; hidden = false; }
  }
  function track(video) {
    if (!(video instanceof HTMLVideoElement)) return;
    if (video.paused || video.ended || !video.isConnected) {
      playing.delete(video);
      return;
    }
    // The first play can precede metadata. Recheck at loadedmetadata, resize
    // and playing, including if Android hid us before the first picture.
    if (video.videoWidth <= 0 || video.videoHeight <= 0 || video.srcObject || musicPage()) return;
    playing.add(video);
    connect();
    if (hidden) pauseVideo(video);
  }
  function changed(event) {
    if (event.isTrusted) track(event.target);
  }
  for (const name of ['play', 'playing', 'loadedmetadata', 'resize', 'pause', 'ended', 'emptied']) {
    document.addEventListener(name, changed, true);
  }
  window.addEventListener('pagehide', event => {
    if (!event.isTrusted) return;
    const old = port;
    port = null; hidden = false; playing.clear();
    try { old?.disconnect(); } catch { /* Already closed by Gecko. */ }
  });
  window.addEventListener('pageshow', event => {
    if (event.isTrusted && event.persisted) document.querySelectorAll('video').forEach(track);
  });
})();
