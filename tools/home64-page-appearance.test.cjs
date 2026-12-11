'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const main = path.resolve(__dirname, '../desktop/home-android/app/src/main');
const read = file => fs.readFileSync(path.join(main, file), 'utf8');
const manifest = JSON.parse(read('assets/filter/manifest.json'));
const engine = file => read('java/black/mouse/home/engine/' + file);

test('installed 6.0.64 extension upgrades in place with the same ID', () => {
  assert.equal(manifest.browser_specific_settings.gecko.id, 'mouse-filter@mouse.black');
  const [major, minor, patch] = manifest.version.split('.').map(Number);
  assert.ok(major > 6 || (major === 6 && (minor > 0 || (minor === 0 && patch >= 66))));
  assert.match(read('java/black/mouse/home/filter/FilterController.java'), /ensureBuiltIn\("resource:\/\/android\/assets\/filter\/",ID\)/);
});

test('site documents have no injected palette or obsolete inset observers', () => {
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.permissions.includes('nativeMessagingFromContent'), false);
  for (const file of manifest.background.scripts) {
    assert.doesNotMatch(read('assets/filter/' + file), /\b(?:executeScript|insertCSS|registerContentScripts)\s*\(/);
  }
});

test('obsolete theme scripts cannot change author CSS, attributes or preferences', () => {
  for (const file of ['page-appearance.js', 'page-appearance-core.js', 'page-theme-contracts.js']) {
    const body = read('assets/filter/' + file).replace(/^\s*\/\/.*$/gm, '').trim();
    assert.equal(body, '', file);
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

test('system edges have no mutable site-color bridge', () => {
  const source = [engine('HomeController.kt'), engine('HomePageAppearance.kt'),
    read('java/black/mouse/home/MainActivity.kt'), read('java/black/mouse/home/ui/HomeScreen.kt')].join('\n');
  assert.doesNotMatch(source, /\b(?:siteTopColor|siteBottomColor|mouse_page_appearance|pageAppearance)\b/);
});
