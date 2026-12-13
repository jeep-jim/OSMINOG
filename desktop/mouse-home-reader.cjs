'use strict';

// Read-only native side of the desktop Home connector. No listener, renderer API,
// account, transport, storage or default grant lives here.
const {maybeURL} = require('./mouse-sync-schema.cjs');
const WORLD = 1487;
const LIMIT = 12000;
// Bounded local extraction for paginated reads/search. Only short slices of
// scrubbed text leave the grant, and no page text is cached across requests.
const PAGED_LIMIT = 240000;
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
function visibleText(limit, chat, deepseek, reverse) {
  if (window !== top || document.designMode === 'on' ||
      !['text/html', 'application/xhtml+xml', 'text/plain'].includes(document.contentType)) return null;
  if (!document.body) return {text: '', truncated: false};
  const skip = 'head,script,style,noscript,template,canvas,svg,iframe,object,embed,video,audio,form,fieldset,' +
    'input,button,select,option,optgroup,datalist,output,textarea,[hidden],[inert],[contenteditable]:not([contenteditable=false i]),' +
    '[aria-hidden=true i],[role=textbox i],[role=searchbox i],[role=combobox i],[role=spinbutton i],details:not([open])';
  const answer = '[data-message-author-role="assistant"],[data-role="assistant"],[data-author="assistant"],' +
    '[data-testid="assistant-message"],model-response,.font-claude-response';
  const range = document.createRange();
  const deadline = performance.now() + 250;
  let text = '', sep = '', visited = 0, truncated = false, message = null;
  const line = () => { sep = '\n'; };
  const transparent = /^(?:rgba\(.*?,\s*0\)|.*\/\s*0\))$/;
  // A document/body with overflow:hidden may be zero-height when the whole
  // app is fixed. Never trust out-of-clip text just because it has a box.
  function painted(node, clip) {
    const box = range.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) return false;
    if (box.right > clip.left && box.left < clip.right &&
        box.bottom > clip.top && box.top < clip.bottom &&
        clip.left < clip.right && clip.top < clip.bottom) return true;
    const root = node.getRootNode();
    const parent = node.parentElement || root.host;
    if (!parent || typeof root.elementFromPoint !== 'function') return false;
    const rects = range.getClientRects();
    for (let i = 0; i < Math.min(8, rects.length); i++) {
      const r = rects[reverse ? rects.length - 1 - i : i];
      const x = (Math.max(r.left, 0) + Math.min(innerWidth, r.right)) / 2;
      const y = (Math.max(r.top, 0) + Math.min(innerHeight, r.bottom)) / 2;
      if (x > 0 && y > 0 && x < innerWidth && y < innerHeight && root.elementFromPoint(x,y) === parent) return true;
    }
    return false;
  }
  function walk(node, depth, clip, inherited, inMessage = false) {
    if (++visited > 20000 || depth > 96 || (visited % 128 === 0 && performance.now() > deadline)) {
      truncated = true;
      return;
    }
    if (node.nodeType === Node.TEXT_NODE) {
      // Inherited visibility and text color can be explicitly reset by a
      // child. Check the actual glyphs rather than pruning the entire app.
      if (!inherited || inherited.visibility !== 'visible' ||
          transparent.test(inherited.webkitTextFillColor || inherited.color)) return;
      const n = Math.min(node.length, limit + 1);
      const start = reverse ? node.length - n : 0;
      const raw = node.substringData(start, n).replace(/\s+/g, ' ');
      const word = raw.trim();
      if (!word) {
        if (raw && !sep) sep = ' ';
        return;
      }
      range.setStart(node, start);
      range.setEnd(node, start + n);
      if (!painted(node, clip)) return;
      if (reverse) {
        // Keep the original inline boundaries (a streamed word may be split
        // across several spans), but traverse newest-to-oldest for the limit.
        text = word + (text ? sep || (raw.endsWith(' ') ? ' ' : '') : '') + text;
        sep = !chat || raw.startsWith(' ') ? ' ' : '';
      } else {
        text += (text ? sep : '') + word;
        sep = ' ';
      }
      if (text.length > limit || n < node.length) truncated = true;
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE || node.matches(skip) || node.isContentEditable) return;
    const style = getComputedStyle(node);
    if (style.display === 'none' || Number(style.opacity) === 0 ||
        style.contentVisibility === 'hidden' || style.clip !== 'auto' || style.clipPath !== 'none' ||
        (style.webkitTextSecurity && style.webkitTextSecurity !== 'none')) return;
    const x = ['hidden','clip'].includes(style.overflowX), y = ['hidden','clip'].includes(style.overflowY);
    if ((x || y) && style.display !== 'contents') {
      const r = node.getBoundingClientRect();
      clip = {left: x ? Math.max(clip.left, r.left) : clip.left, right: x ? Math.min(clip.right, r.right) : clip.right,
        top: y ? Math.max(clip.top, r.top) : clip.top, bottom: y ? Math.min(clip.bottom, r.bottom) : clip.bottom};
    }
    const block = /^(?:block|list-item|table-row|flex|grid|flow-root)$/.test(style.display) || node.localName === 'br';
    if (block) line();
    if (style.display === 'table-cell' && (chat ? sep === '' : sep === ' ')) sep = ' | ';
    // Only an explicit role identifies the speaker. A DeepSeek markdown
    // container is a useful boundary, not a guarantee of authorship.
    const role = chat && !inMessage && !message && (node.matches(answer) ? 'answer' :
      deepseek && node.matches('.ds-markdown') ? 'markdown' : '');
    const before = text.length;
    // Walk the composed tree exactly once. Enter only public open shadows
    // and respect slots' rendered children, including all ancestor guards.
    const assigned = node instanceof HTMLSlotElement && node.getRootNode() instanceof ShadowRoot ?
      node.assignedNodes() : null;
    const root = node.shadowRoot || node;
    const descend = child => walk(child, depth + 1, clip, style, inMessage || !!role);
    if (assigned?.length) {
      for (let i = 0; i < assigned.length && !truncated; i++) descend(assigned[reverse ? assigned.length - 1 - i : i]);
    } else {
      for (let child = reverse ? root.lastChild : root.firstChild; child && !truncated;
           child = reverse ? child.previousSibling : child.nextSibling) descend(child);
    }
    if (role && text.length > before) {
      message = {role, suffix: before, length: text.length - before};
    }
    if (block || role) line();
  }
  walk(document.documentElement, 0, {left: -scrollX, top: -scrollY, right: Infinity, bottom: Infinity});
  if (reverse && truncated) {
    // Avoid returning the middle of a URL/credential when the cutoff falls
    // mid-token. The native scrubber also filters the remainder of the page.
    text = text.slice(-limit).replace(/^\S*\s?/, '');
  }
  return {text: text.slice(0, limit), truncated, message};
}

// Only built-in booleans and the native output bound enter the world script.
const script = (chat, deepseek, limit = LIMIT, reverse = chat) =>
  '(' + visibleText.toString() + ')(' + [chat ? limit - 72 : limit, chat, deepseek, reverse].join(',') + ')';
const SCRIPT = script(false, false), CHAT_SCRIPT = script(true, false), DEEPSEEK_SCRIPT = script(true, true);
const PAGED = script(false, false, PAGED_LIMIT), END = script(false, false, PAGED_LIMIT, true);
const PAGED_CHAT = script(true, false, PAGED_LIMIT), PAGED_DEEPSEEK = script(true, true, PAGED_LIMIT);

// Offsets are relative to the end: clipping earlier turns cannot displace
// the last rendered answer. Keep the annotations out of literal searches.
function annotate(text, message) {
  const {role, length, suffix} = message || {};
  if (!['answer', 'markdown'].includes(role) || !Number.isSafeInteger(length) || length <= 0 ||
      !Number.isSafeInteger(suffix) || suffix < 0 || suffix >= text.length) return text;
  const end = text.length - suffix, start = Math.max(0, end - length);
  const tag = role === 'answer' ? 'ответ по разметке чата' : 'блок Markdown';
  return [text.slice(0, start).trim(), '[Последний видимый ' + tag + ']',
    text.slice(start, end).trim(), '[Конец блока]', text.slice(end).trim()].filter(Boolean).join('\n');
}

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
  // Follow only the receiver. inspectScope and occupied always use the ORIGINAL room.
  const follows = dynamic && bank.followPanel === true;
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
        browser.project !== project || (bank.active !== room && (!follows || !bank.items.some(d => d.id === room)))) throw Error(DENIED);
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
    async read(id, expected, {search = false, paged = false, tail = false} = {}) {
      check();
      const page = current(id);
      if (!page || (expected !== undefined && !sameDocument(snapshots.get(expected), page))) throw Error(DENIED);
      const host = page.row.site.replace(/\.$/, '');
      const u = new URL(page.url);
      const googleMode = ['https://www.google.com','https://google.com'].includes(u.origin) &&
        (u.pathname === '/aimode' || (u.pathname === '/search' && u.searchParams.get('udm') === '50'));
      const chat = CHATS.test(host) || (paged && googleMode);
      const deepseek = host === 'chat.deepseek.com';
      const code = paged ? (deepseek ? PAGED_DEEPSEEK : chat ? PAGED_CHAT : tail ? END : PAGED) :
        (deepseek ? DEEPSEEK_SCRIPT : chat ? CHAT_SCRIPT : SCRIPT);
      const deadline = Date.now() + 3000;
      // A SPA may update its address and title well before the first message
      // is mounted. Retry from native timers, never activate, scroll or reload
      // a page, and recheck the grant and exact document around every attempt.
      const waits = search ? [0] : [0, 120, 320];
      for (const [attempt, wait] of waits.entries()) {
        if (wait) {
          await new Promise(resolve => setTimeout(resolve, wait));
          check();
          if (!sameDocument(page, current(id))) throw Error(DENIED);
        }
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw Error(DENIED);
        let timeout, result;
        try {
          result = await Promise.race([
            page.wc.executeJavaScriptInIsolatedWorld(WORLD, [{code}], false),
            new Promise(resolve => { timeout = setTimeout(resolve, remaining); })
          ]);
        } catch {
          throw Error(DENIED); // Native errors can contain the full URL or page text.
        } finally {
          clearTimeout(timeout);
        }
        check();
        const after = current(id);
        if (!sameDocument(page, after) || typeof result?.text !== 'string' || result.text.length > (paged ? PAGED_LIMIT : LIMIT) ||
            typeof result.truncated !== 'boolean') throw Error(DENIED);
        const text = clean(chat && !search ? annotate(result.text, result.message) : result.text);
        if (attempt === waits.length - 1 || result.truncated || (text && (!chat || result.message !== null))) {
          return remember(after, {text, truncated: result.truncated, ...(paged ? {newest: chat || tail} : {})});
        }
      }
      throw Error(DENIED);
    }
  });
}
module.exports = {availableWindows, createReader};
