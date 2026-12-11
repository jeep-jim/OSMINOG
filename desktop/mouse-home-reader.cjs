'use strict';

// Read-only native side of the macOS Home connector. No listener, renderer API,
// account, transport, storage or default grant lives here.
const {maybeURL} = require('./mouse-sync-schema.cjs');
const WORLD = 1487;
const LIMIT = 12000;
const DENIED = 'Window unavailable';
const CHATS = /(?:^|\.)(?:chatgpt\.com|chat\.openai\.com|claude\.ai|gemini\.google\.com|chat\.deepseek\.com|chat\.qwen\.ai|chat\.qwenlm\.ai|copilot\.microsoft\.com|chat\.mistral\.ai|grok\.com|perplexity\.ai|(?:alisa|alice)\.yandex\.(?:com|ru))$/i;
const AUTH = /(?:^|[\/#?&=])(?:sign[-_]?in|login|oauth2?|oidc|auth|authorize|callback|password|reset[-_]?password|sso|two[-_]?factor)(?:$|[\/?#&=])/i;

// Human-readable labels and page text remain untrusted data. In particular a
// window title often defaults to the *full* address, including query and hash.
function clean(text) {
  return text.replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/(?:https?|ftp|file):\/\/[^\s<>]+/gi, '[link]')
    .replace(/(?:bearer\s+|(?:password|пароль|api[_-]?key|(?:access[_-]?)?token|secret)\s*[:=]\s*)[^\s]+/gi, '[…]')
    .trim();
}

function label(value, limit) {
  return typeof value === 'string' ? clean(value.slice(0, 512)).replace(/\s+/g, ' ').slice(0, limit) : '';
}

function liveBank(browser) {
  const desks = browser?.mouseDesktops;
  if (browser?.privateMode !== false || browser.disposed || !browser.session || !browser.project ||
      desks?.previews?.locked || desks?.previews?.disposed || !desks?.bank?.active) return null;
  return desks.bank;
}

// Obtain a document identity from native state, never from renderer-supplied
// labels, URLs or room membership. Inspecting the picker runs no script.
function inspect(browser, bank, id, live) {
  try {
    const tab = browser.tabs.get(id);
    if (!tab || tab.id !== id || tab.project !== browser.project || tab.internal || tab.provider ||
        tab.previewOf || tab.ephemeral || tab.managedExtension || tab.privateMode || tab.error ||
        (tab.lane && tab.lane !== 'main') || tab.siteColorPending) return null;
    const room = bank.items.find(d => d.id === bank.members[id]);
    if (!room || room.layout.aiId === id || Object.values(room.layout.aiSessions || {}).includes(id)) return null;
    const wc = tab.view?.webContents;
    if (!wc || wc.isDestroyed() || wc.session !== browser.session || wc.isLoadingMainFrame()) return null;
    const url = wc.getURL();
    if (!url || url.length > 2048 || tab.siteColorDocument !== url || !maybeURL(url)) return null;
    const parsed = new URL(url);
    if ((live !== true && CHATS.test(parsed.hostname.replace(/\.$/, ''))) ||
        /^(?:login|signin|oauth2?|auth|sso)\./i.test(parsed.hostname) ||
        AUTH.test(decodeURIComponent(parsed.pathname + parsed.hash))) return null;
    const frame = wc.mainFrame;
    if (!frame || frame.detached || !Number.isInteger(frame.processId) || !Number.isInteger(frame.routingId)) return null;
    const placed = Object.values(room.layout.slots).includes(id);
    const raw = wc.getTitle();
    const site = parsed.hostname;
    const title = raw && !raw.includes(url) && !raw.includes(parsed.host + '/') ? label(raw, 140) || site : site;
    return {tab, wc, url, epoch: tab.navigationEpoch, process: frame.processId, route: frame.routingId,
      row: {id, roomId: room.id, room: label(room.name, 60), title, site, placed}};
  } catch {
    // A WebContents or frame can disappear between native accessors.
    return null;
  }
}

function availableWindows(browser, {live = false} = {}) {
  const bank = liveBank(browser);
  if (!bank) return [];
  const rows = [];
  for (const id of browser.tabs.keys()) {
    const page = inspect(browser, bank, id, live);
    if (page) rows.push(page.row);
  }
  // Tab insertion order can alternate between rooms. Keep the picker's
  // current room first and draw one continuous section per remaining room.
  const order = new Map(bank.items.map((d, i) => [d.id, i]));
  order.set(bank.active, -1);
  return rows.sort((a, b) => order.get(a.roomId) - order.get(b.roomId));
}

// Serialized once as a constant. No tool parameter or site-provided string is
// ever interpolated into executable code. Read text nodes, never form values,
// selection, cookies, storage, attributes containing content, or nested frames.
function visibleText(limit) {
  if (window !== top || !document.body || document.designMode === 'on' ||
      !['text/html', 'application/xhtml+xml', 'text/plain'].includes(document.contentType)) return null;
  const skip = 'head,script,style,noscript,template,canvas,svg,iframe,object,embed,video,audio,form,fieldset,' +
    'input,button,select,option,optgroup,datalist,output,textarea,[hidden],[inert],[contenteditable],' +
    '[aria-hidden=true i],[role=textbox i],[role=searchbox i],[role=combobox i],[role=spinbutton i],details:not([open])';
  const range = document.createRange();
  const deadline = performance.now() + 250;
  let text = '', sep = '', visited = 0, truncated = false;
  const line = () => { sep = '\n'; };
  function walk(node, depth, clip) {
    if (++visited > 20000 || depth > 96 || (visited % 128 === 0 && performance.now() > deadline)) {
      truncated = true;
      return;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      const n = Math.min(node.length, limit + 1);
      const word = node.substringData(0, n).replace(/\s+/g, ' ').trim();
      if (!word) return;
      range.setStart(node, 0);
      range.setEnd(node, n);
      const box = range.getBoundingClientRect();
      if (box.width < 1 || box.height < 1 || box.right <= clip.left || box.left >= clip.right ||
          box.bottom <= clip.top || box.top >= clip.bottom) return;
      text += (text ? sep : '') + word;
      sep = ' ';
      if (text.length > limit || n < node.length) truncated = true;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || node.matches(skip) || node.isContentEditable) return;
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0 ||
        style.contentVisibility === 'hidden' || style.clip !== 'auto' || style.clipPath !== 'none' ||
        style.webkitTextSecurity !== 'none' || /^(?:rgba\(.*?,\s*0\)|.*\/\s*0\))$/.test(style.webkitTextFillColor)) return;
    const x = ['hidden','clip'].includes(style.overflowX), y = ['hidden','clip'].includes(style.overflowY);
    if (x || y) {
      const r = node.getBoundingClientRect();
      clip = {left: x ? Math.max(clip.left, r.left) : clip.left, right: x ? Math.min(clip.right, r.right) : clip.right,
        top: y ? Math.max(clip.top, r.top) : clip.top, bottom: y ? Math.min(clip.bottom, r.bottom) : clip.bottom};
      if (clip.left >= clip.right || clip.top >= clip.bottom) return;
    }
    const block = /^(?:block|list-item|table-row|flex|grid|flow-root)$/.test(style.display) || node.localName === 'br';
    if (block) line();
    if (style.display === 'table-cell' && sep === ' ') sep = ' | ';
    for (let child = node.firstChild; child && !truncated; child = child.nextSibling) {
      walk(child, depth + 1, clip);
    }
    if (block) line();
  }
  walk(document.documentElement, 0, {left: -scrollX, top: -scrollY, right: Infinity, bottom: Infinity});
  return {text: text.slice(0, limit), truncated};
}

const SCRIPT = '(' + visibleText.toString() + ')(' + LIMIT + ')';

// Live permission covers a scope. Each individual result still belongs to one
// committed document, even for same-URL reloads and in-page navigation.
function sameDocument(a, b) {
  return !!a && !!b && a.tab === b.tab && a.wc === b.wc && a.url === b.url &&
    a.epoch === b.epoch && a.route === b.route && a.process === b.process &&
    a.row.id === b.row.id && a.row.roomId === b.row.roomId;
}

function createReader(browser, {scope, ids, aiId, valid, live = false} = {}) {
  const bank = liveBank(browser);
  if (!bank || !['room', 'home', 'selected'].includes(scope) || typeof valid !== 'function' ||
      typeof aiId !== 'string' || !aiId) throw Error(DENIED);
  const room = bank.active, project = browser.project, session = browser.session;
  const selected = scope === 'selected';
  if (selected && (!Array.isArray(ids) || !ids.length || ids.length > 60 ||
      ids.some(id => typeof id !== 'string' || !id))) throw Error(DENIED);
  const pins = new Map(), snapshots = new WeakMap();
  const dynamic = live === true;
  function inspectScope(id) {
    if (id === aiId || (scope === 'room' && bank.members[id] !== room)) return null;
    const page = inspect(browser, bank, id, dynamic);
    return page && (selected || page.row.placed) ? page : null;
  }
  // A snapshot pins each exact document. Explicit live picks pin the original
  // native windows instead, never a replacement or a caller-mutated ids array.
  if (!dynamic || selected) for (const id of selected ? ids : browser.tabs.keys()) {
    const pin = inspectScope(id);
    if (pin) pins.set(id, pin);
  }
  if (selected && pins.size !== ids.length) throw Error(DENIED);

  function check() {
    if (valid() !== true || liveBank(browser) !== bank || browser.session !== session ||
        browser.project !== project || bank.active !== room) throw Error(DENIED);
  }
  function current(id) {
    if (dynamic && !selected) return inspectScope(id);
    const pin = pins.get(id);
    if (!pin) return null;
    const page = inspectScope(id);
    if (dynamic) {
      return page && page.tab === pin.tab && page.wc === pin.wc &&
        page.row.roomId === pin.row.roomId ? page : null;
    }
    if (sameDocument(page, pin)) return page;
    pins.delete(id);
    return null;
  }
  function occupied() {
    const windows = new Set();
    for (const item of bank.items) {
      if (scope === 'room' && item.id !== room) continue;
      for (const id of Object.values(item.layout.slots)) {
        if (typeof id === 'string' && id && id !== aiId && id !== item.layout.aiId) windows.add(id);
      }
    }
    return windows;
  }
  function remember(page, data) {
    // Keep native document identity private, out of the IPC payload and labels.
    const row = {...page.row, ...data};
    snapshots.set(row, page);
    return row;
  }
  return Object.freeze({
    total() {
      check();
      return selected ? pins.size : occupied().size;
    },
    list() {
      check();
      const rows = [];
      for (const id of dynamic && !selected ? occupied() : pins.keys()) {
        const page = current(id);
        if (page) rows.push(remember(page));
      }
      return rows;
    },
    isCurrent(row) {
      try {
        check();
        const pin = snapshots.get(row);
        return !!pin && sameDocument(pin, current(pin.row.id));
      } catch { return false; }
    },
    async read(id, expected) {
      check();
      const page = current(id);
      if (!page || (expected !== undefined && !sameDocument(snapshots.get(expected), page))) throw Error(DENIED);
      let timeout, result;
      try {
        result = await Promise.race([
          page.wc.executeJavaScriptInIsolatedWorld(WORLD, [{code: SCRIPT}], false),
          new Promise(resolve => { timeout = setTimeout(resolve, 3000); })
        ]);
      } catch {
        throw Error(DENIED); // Native errors can contain the full URL or page text.
      } finally {
        clearTimeout(timeout);
      }
      check();
      const after = current(id);
      if (!sameDocument(page, after) || typeof result?.text !== 'string' || result.text.length > LIMIT ||
          typeof result.truncated !== 'boolean') throw Error(DENIED);
      return remember(after, {text: clean(result.text), truncated: result.truncated});
    }
  });
}
module.exports = {availableWindows, createReader};
