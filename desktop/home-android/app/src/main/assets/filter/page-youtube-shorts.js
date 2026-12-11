// A reel can be in the initial HTML or arrive before response filtering.
// Never click ad links, simulate keys, seek/play media or inspect video titles.
(() => {
  'use strict';
  if (window !== window.top || document.contentType !== 'text/html' ||
      !['https://m.youtube.com', 'https://www.youtube.com'].includes(window.location.origin)) return;
  const reels = 'ytm-reel-video-renderer,ytm-shorts-video-renderer,ytd-reel-video-renderer';
  const wrappers = '.reel-video-in-sequence,.reel-video-in-sequence-new';
  const slots = 'ad-slot-renderer,ytm-ad-slot-renderer,ytd-ad-slot-renderer,ytm-promoted-sparkles-web-renderer';
  const events = ['playing', 'loadeddata', 'scrollend', 'yt-navigate-finish', 'visibilitychange'];
  let port, enabled = false, pending, late;
  const skipped = new WeakSet();
  const inShorts = () => enabled && !document.hidden && /^\/shorts\/[^/]+\/?$/.test(window.location.pathname);
  const visible = node => {
    const rect = node.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight &&
      rect.right > 0 && rect.left < window.innerWidth &&
      (!node.checkVisibility || node.checkVisibility({visibilityProperty: true, opacityProperty: true}));
  };
  function hasLabel(slot, selector, expected) {
    for (const node of slot.querySelectorAll(selector)) {
      if (expected.test(node.textContent.trim()) && visible(node)) return true;
    }
    return false;
  }
  function inspect() {
    if (!inShorts()) return;
    const center = document.elementFromPoint(window.innerWidth / 2, window.innerHeight / 2);
    const reel = center?.closest(reels);
    if (!reel || skipped.has(reel) || !visible(reel)) return;
    // An explicitly rendered Shorts ad, not a word in captions or comments.
    const slot = reel.querySelector(slots);
    if (!slot || slot.closest(reels) !== reel || !visible(slot)) return;
    if (!hasLabel(slot, 'a[href],button,[role="button"]', /^(в магазин|купить|перейти на сайт|подробнее|shop now|shop|learn more|visit site)$/i) ||
        !hasLabel(slot, 'ytm-badge-supported-renderer,yt-badge-shape,ytm-ad-badge-renderer,.ytp-ad-badge,yt-core-attributed-string,span,strong,b', /^(реклама|ad|sponsored)$/i)) return;
    const current = reel.closest(wrappers) || reel;
    const next = current.nextElementSibling;
    if (!next || !(next.matches(reels) || (next.matches(wrappers) && next.querySelector(reels)))) return;
    const rect = next.getBoundingClientRect();
    if (rect.height <= 0 || rect.top < window.innerHeight / 2) return;
    skipped.add(reel);
    next.scrollIntoView({block: 'start', behavior: 'instant'});
  }
  function cancel() {
    window.clearTimeout(pending);
    window.clearTimeout(late);
  }
  function schedule() {
    cancel();
    if (!inShorts()) return;
    pending = window.setTimeout(inspect, 100);
    late = window.setTimeout(inspect, 900);
  }
  function enable(value) {
    if (enabled === value) return;
    enabled = value;
    for (const event of events) {
      if (enabled) window.addEventListener(event, schedule, true);
      else window.removeEventListener(event, schedule, true);
    }
    schedule();
  }
  function connect() {
    if (port) return;
    try {
      const channel = browser.runtime.connect({name: 'mouse-youtube-shorts'});
      port = channel;
      channel.onMessage.addListener(value => { if (channel === port) enable(value?.enabled === true); });
      channel.onDisconnect.addListener(() => {
        if (channel === port) { port = null; enable(false); }
      });
    } catch { enable(false); }
  }
  window.addEventListener('pagehide', event => {
    if (!event.isTrusted) return;
    enable(false);
    const old = port;
    port = null;
    try { old?.disconnect(); } catch {}
  });
  window.addEventListener('pageshow', event => { if (event.isTrusted) connect(); });
  connect();
})();
