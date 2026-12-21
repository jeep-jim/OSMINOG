'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const main = path.resolve(__dirname, '../desktop/home-android/app/src/main');
const read = file => fs.readFileSync(path.join(main, file), 'utf8');
const manifest = JSON.parse(read('assets/filter/manifest.json'));
const engine = file => read('java/black/mouse/home/engine/' + file);

test('installed 6.0.66 extension upgrades in place with the same ID', () => {
  assert.equal(manifest.browser_specific_settings.gecko.id, 'mouse-filter@mouse.black');
  const [major, minor, patch] = manifest.version.split('.').map(Number);
  assert.ok(major > 6 || (major === 6 && (minor > 0 || (minor === 0 && patch >= 67))));
  assert.match(read('java/black/mouse/home/filter/FilterController.java'), /ensureBuiltIn\("resource:\/\/android\/assets\/filter\/",ID\)/);
});

test('theme and Shorts stay top-level, only media visibility needs a native content channel', () => {
  assert.deepEqual(manifest.content_scripts, [{
    matches: ['https://chatgpt.com/*', 'https://chat.openai.com/*', 'https://github.com/*'],
    js: ['page-theme-contracts.js'], run_at: 'document_end', all_frames: false
  }, {
    matches: ['https://m.youtube.com/*', 'https://www.youtube.com/*'],
    js: ['page-youtube-shorts.js'], run_at: 'document_end', all_frames: false
  }, {
    matches: ['http://*/*', 'https://*/*'],
    js: ['page-video-visibility.js'], run_at: 'document_start', all_frames: true
  }, {
    matches: ['https://*/*'], js: ['password-eye.js'], run_at: 'document_start', all_frames: false
  }]);
  assert.doesNotMatch(read('assets/filter/page-theme-contracts.js'),
    /\b(style|styleSheets|getComputedStyle|insertCSS|createElement|querySelector|querySelectorAll|setProperty|cssText|click|dispatchEvent|reload|localStorage|sessionStorage|browser|fetch)\b/);
  assert.equal(manifest.permissions.includes('nativeMessagingFromContent'), true);
  assert.doesNotMatch(read('assets/filter/page-youtube-shorts.js'),
    /\b(connectNative|sendNativeMessage|fetch|postMessage|click|dispatchEvent|localStorage|sessionStorage)\b\s*[(.]/);
  for (const file of manifest.background.scripts) {
    assert.doesNotMatch(read('assets/filter/' + file), /\b(?:executeScript|insertCSS|registerContentScripts)\s*\(/);
  }
});

test('obsolete theme scripts cannot change author CSS, attributes or preferences', () => {
  for (const file of ['page-appearance.js', 'page-appearance-core.js']) {
    const body = read('assets/filter/' + file).replace(/^\s*\/\/.*$/gm, '').trim();
    assert.equal(body, '', file);
  }
});

function site(origin, attrs = {}, {frame = false, type = 'text/html'} = {}) {
  const events = new Map(), tokens = new Set((attrs.class || '').split(/\s+/).filter(Boolean));
  let notify, timeout, change;
  const root = {
    getAttribute: name => attrs[name] ?? null,
    setAttribute: (name, value) => { attrs[name] = value; },
    classList: {
      contains: value => tokens.has(value),
      replace: (old, next) => { assert.ok(tokens.delete(old)); tokens.add(next); }
    }
  };
  const media = {matches: false, addEventListener(name, cb) { assert.equal(name, 'change'); change = cb; }};
  const window = {
    location: {origin},
    matchMedia(query) { assert.equal(query, '(prefers-color-scheme: dark)'); return media; },
    addEventListener(name, cb) { events.set(name, cb); },
    removeEventListener(name, cb) { if (events.get(name) === cb) events.delete(name); },
    setTimeout(cb, ms) { assert.ok(ms > 0 && ms < 3000); timeout = cb; return 1; },
    clearTimeout() { timeout = null; }
  };
  window.top = frame ? {} : window;
  class MutationObserver {
    constructor(cb) { this.cb = cb; }
    observe(target, options) {
      assert.equal(target, root);
      assert.equal(options.subtree, undefined);
      assert.equal(options.attributes, true);
      assert.deepEqual(Array.from(options.attributeFilter), origin === 'https://github.com'
        ? ['data-color-mode', 'data-light-theme', 'data-dark-theme'] : ['class']);
      notify = this.cb;
    }
    disconnect() { notify = null; }
  }
  vm.runInNewContext(read('assets/filter/page-theme-contracts.js'),
    {window, document: {documentElement: root, contentType: type}, MutationObserver});
  return {
    attrs, tokens, media, watching: () => !!notify, tick: () => timeout?.(), hydrate: () => notify?.(),
    setDark(value) { media.matches = value; change?.(); },
    emit(name, event = {}) { events.get(name)?.(event); }
  };
}

test('ChatGPT follows Mouse in both directions and on page restore, preserving other classes', () => {
  for (const origin of ['https://chatgpt.com', 'https://chat.openai.com']) {
    const page = site(origin, {class: 'dark client'});
    assert.deepEqual(page.tokens, new Set(['client', 'light']));
    page.setDark(true);
    assert.deepEqual(page.tokens, new Set(['client', 'dark']));
    page.emit('pagehide');
    assert.equal(page.watching(), false);
    page.media.matches = false;
    page.emit('pageshow', {persisted: true});
    assert.deepEqual(page.tokens, new Set(['client', 'light']));
  }
});

test('Primer uses auto only with its existing pair, preserving custom contrast choices', () => {
  const attrs = {'data-color-mode': 'dark', 'data-light-theme': 'light_colorblind', 'data-dark-theme': 'dark_dimmed'};
  const page = site('https://github.com', {...attrs});
  page.setDark(true);
  assert.deepEqual(page.attrs, {...attrs, 'data-color-mode': 'auto'});
  const partial = site('https://github.com', {'data-color-mode': 'dark'});
  assert.deepEqual(partial.attrs, {'data-color-mode': 'dark'});
  Object.assign(partial.attrs, attrs);
  partial.hydrate();
  assert.equal(partial.attrs['data-color-mode'], 'auto');
});

test('late site theme assignment is bounded and respects manual changes after user input', () => {
  for (const end of ['pointerdown', 'keydown', 'timer', 'count']) {
    const page = site('https://chatgpt.com');
    page.tokens.add('dark');
    page.hydrate();
    assert.deepEqual(page.tokens, new Set(['light']));
    if (end === 'timer') page.tick();
    else if (end === 'count') { page.hydrate(); page.hydrate(); }
    else page.emit(end);
    assert.equal(page.watching(), false);
    page.tokens.delete('light'); page.tokens.add('dark'); page.hydrate();
    assert.deepEqual(page.tokens, new Set(['dark']));
  }
});

test('lookalikes, frames, non-HTML documents and ambiguous or system themes are left alone', () => {
  for (const [origin, options] of [['https://chatgpt.com.example'], ['https://chatgpt.com:8443'],
    ['http://chatgpt.com'], ['https://example.com'], ['https://chatgpt.com', {frame: true}],
    ['https://chatgpt.com', {type: 'image/svg+xml'}]]) {
    const page = site(origin, {class: 'dark'}, options);
    assert.equal(page.watching(), false);
    assert.deepEqual(page.tokens, new Set(['dark']));
  }
  for (const attrs of [{class: 'dark light'}, {class: 'app'}, {class: 'dark', 'data-theme': 'system'}]) {
    const page = site('https://chatgpt.com', attrs);
    page.setDark(true); page.setDark(false);
    assert.deepEqual(page.tokens, new Set(attrs.class.split(' ')));
  }
});

test('Gecko receives the Mouse preference without reloading pages or mutating their DOM', () => {
  const source = engine('HomeController.kt');
  const start = source.indexOf('fun applyTheme()');
  const end = source.indexOf('\n    }', start);
  assert.ok(start > 0 && end > start);
  const method = source.slice(start, end);
  assert.match(method, /runtime\.settings\.preferredColorScheme\s*=\s*when\s*\(state\.theme\)/);
  assert.match(method, /"dark"\s*->\s*GeckoRuntimeSettings\.COLOR_SCHEME_DARK/);
  assert.match(method, /"light"\s*->\s*GeckoRuntimeSettings\.COLOR_SCHEME_LIGHT/);
  assert.match(method, /else\s*->\s*GeckoRuntimeSettings\.COLOR_SCHEME_SYSTEM/);
  assert.doesNotMatch(method, /\b(?:reload|loadUri|evaluateJavascript|executeScript)\b/);
});

test('system edges use the validated foreground preview with no script color bridge', () => {
  const controller = engine('HomeController.kt');
  const screen = read('java/black/mouse/home/ui/HomeScreen.kt');
  const source = [controller, engine('HomePageAppearance.kt'),
    read('java/black/mouse/home/MainActivity.kt'), screen].join('\n');
  assert.doesNotMatch(source, /\b(?:siteTopColor|siteBottomColor|mouse_page_appearance|pageAppearance)\b/);
  assert.match(controller, /ownsPreview\(key\) && sessions\[window\.id\] === session[\s\S]*?document == documentEpoch[\s\S]*?visibleBrowserView\(\) === view[\s\S]*?updateEdges = current/);
  assert.match(controller, /if \(updateEdges\) pageEdgeColors = PageEdgeColors\.fromPreview\(pixels,/);
  assert.doesNotMatch(engine('PageEdgeColors.kt'), /\b(?:PixelCopy|capturePixels|WebExtension|postDelayed|Timer)\b/);
  assert.match(screen, /val pageShown = pageExposed && !c\.fullScreen && !s\.privateMode/);
  assert.match(screen, /background\(topColor\)\s*\.testTag\("page_top_surface"\)/);
  assert.match(screen,/val controlsColor = background\s*\n/);
  assert.doesNotMatch(screen,/Color\(it\.bottom\)/);
  assert.match(screen,/topColor\.prefersDarkInk\(\) to controlsColor\.prefersDarkInk\(\)/);
  for (const tag of ['page_bottom_surface', 'page_controls_surface']) {
    assert.ok(screen.includes('.background(controlsColor)') && screen.split('.background(controlsColor)').some(
      part => part.trimStart().startsWith('.testTag("' + tag + '")')));
  }
});
