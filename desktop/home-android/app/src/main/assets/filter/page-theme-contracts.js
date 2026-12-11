// Gecko supplies the effective Mouse scheme everywhere. These two sites can
// pin a separate switch on <html>. Use only their own document-level modes.
(() => {
  'use strict';
  if (window !== window.top || document.contentType !== 'text/html') return;
  const origin = window.location.origin;
  const primer = origin === 'https://github.com';
  if (!primer && origin !== 'https://chatgpt.com' && origin !== 'https://chat.openai.com') return;
  const root = document.documentElement;
  if (!root) return;
  const scheme = window.matchMedia('(prefers-color-scheme: dark)');

  function followScheme() {
    if (primer) {
      // Primer's auto mode selects the author's light/dark variants, including
      // high-contrast and colorblind themes. Never overwrite those variants.
      if (['light', 'dark'].includes(root.getAttribute('data-color-mode')) &&
          root.getAttribute('data-light-theme') && root.getAttribute('data-dark-theme')) {
        root.setAttribute('data-color-mode', 'auto');
      }
      return;
    }
    // ChatGPT exposes the resolved scheme as a single root class. A class
    // replacement preserves all other tokens and never creates a missing mode.
    if (['system', 'auto'].includes(root.getAttribute('data-theme'))) return;
    const next = scheme.matches ? 'dark' : 'light';
    const previous = scheme.matches ? 'light' : 'dark';
    if (!root.classList.contains(next) && root.classList.contains(previous)) {
      root.classList.replace(previous, next);
    }
  }

  // Hydration can assign a previously saved mode after DOMContentLoaded.
  // Watch just the switch briefly, never fight manual choices or a render loop.
  let retries = 3;
  const startup = new MutationObserver(() => {
    if (--retries === 0) stopStartup();
    followScheme();
  });
  const endEvents = ['pointerdown', 'keydown', 'pagehide'];
  function stopStartup() {
    startup.disconnect();
    window.clearTimeout(timeout);
    for (const event of endEvents) window.removeEventListener(event, stopStartup, true);
  }
  const timeout = window.setTimeout(stopStartup, 2500);
  for (const event of endEvents) window.addEventListener(event, stopStartup, true);
  followScheme();
  startup.observe(root, {
    attributes: true,
    attributeFilter: primer ? ['data-color-mode', 'data-light-theme', 'data-dark-theme'] : ['class']
  });
  scheme.addEventListener('change', followScheme);
  window.addEventListener('pageshow', event => { if (event.persisted) followScheme(); });
})();
