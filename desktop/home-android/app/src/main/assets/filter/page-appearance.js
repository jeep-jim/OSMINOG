/* Isolated top-frame appearance. Only two opaque colors cross the native port. */
(() => {
  'use strict';
  if (window !== window.top || !/^https?:$/.test(location.protocol)) return;
  const C = globalThis.MousePageAppearanceCore;
  const theme = MousePageTheme.install({document, window});
  const media = matchMedia('(prefers-color-scheme: dark)');
  const protectedTags = new Set(['IMG','PICTURE','VIDEO','CANVAS','SVG','IFRAME','OBJECT','EMBED','SCRIPT','STYLE','LINK','META','NOSCRIPT','TEMPLATE']);
  const owned = new Map();
  let port = null, revision = null, dark = media.matches, fallback = false, suspended = false, closed = false;
  let refreshTimer = 0, sampleTimer = 0, workTimer = 0, lastReport = '', rootQueue = [], walker = null;
  const observer = new MutationObserver(changes => {
    let reevaluate = false;
    for (const change of changes) {
      const target = change.target;
      if (target === document.documentElement || target === document.body || document.head?.contains(target)) reevaluate = true;
      else if (fallback) {
        if (change.type === 'attributes') { restoreElement(target); enqueue(target); }
        for (const node of change.addedNodes) if (node.nodeType === 1) enqueue(node);
      }
    }
    if (reevaluate) scheduleRefresh();
    scheduleSample();
  });
  function observe() {
    if (!closed && !suspended) observer.observe(document, {subtree:true, childList:true, attributes:true,
      attributeFilter:['style','class','data-theme','data-bs-theme','data-color-mode','data-color-scheme','theme','content','media']});
  }
  function restoreElement(element) {
    const fields = owned.get(element);
    if (!fields) return;
    observer.disconnect();
    for (const [property, value] of fields) {
      if (element.style.getPropertyValue(property) !== value.applied || element.style.getPropertyPriority(property) !== 'important') continue;
      if (value.original) element.style.setProperty(property, value.original, value.priority);
      else element.style.removeProperty(property);
    }
    owned.delete(element);
    observe();
  }
  function restore() {
    observer.disconnect();
    for (const [element, fields] of owned) for (const [property, value] of fields) {
      if (element.style.getPropertyValue(property) !== value.applied || element.style.getPropertyPriority(property) !== 'important') continue;
      if (value.original) element.style.setProperty(property,value.original,value.priority);
      else element.style.removeProperty(property);
    }
    owned.clear();
  }
  function setOwned(element, property, applied) {
    let fields = owned.get(element);
    if (!fields) { fields = new Map(); owned.set(element,fields); }
    if (!fields.has(property)) fields.set(property, {original:element.style.getPropertyValue(property),
      priority:element.style.getPropertyPriority(property),applied:''});
    element.style.setProperty(property,applied,'important');
    fields.get(property).applied = element.style.getPropertyValue(property);
  }
  function write(element, property, originalColor, role) {
    const original = C.parseColor(originalColor);
    if (!original || original[3] === 0) return;
    const next = C.adapt(original,role,dark);
    if (original.slice(0,3).every((v,i) => Math.abs(v-next[i]) < 1)) return;
    setOwned(element,property,C.css(next));
  }
  function isArtwork(element) {
    return protectedTags.has(element.tagName) || element.namespaceURI === 'http://www.w3.org/2000/svg';
  }
  function recolor(element) {
    if (!element.isConnected || isArtwork(element)) return;
    const style = getComputedStyle(element);
    if (style.display === 'none') return;
    if (style.backgroundImage === 'none') write(element,'background-color',style.backgroundColor,'background');
    // Preserve artwork and the text deliberately drawn over it. In particular
    // no invert/filter property is ever applied to a page or media ancestor.
    let overImage = style.backgroundImage !== 'none';
    for (let parent = element.parentElement, depth=0; parent && depth<4 && !overImage; parent=parent.parentElement,depth++)
      overImage = getComputedStyle(parent).backgroundImage !== 'none';
    if (!overImage) write(element,'color',style.color,'text');
    for (const edge of ['top','right','bottom','left']) {
      if (style.getPropertyValue(`border-${edge}-style`) !== 'none')
        write(element,`border-${edge}-color`,style.getPropertyValue(`border-${edge}-color`),'border');
    }
  }
  function enqueue(root) {
    if (!fallback || closed || suspended || !root?.isConnected || isArtwork(root)) return;
    if (rootQueue.some(item => item === root || item.contains(root))) return;
    rootQueue = rootQueue.filter(item => !root.contains(item));
    rootQueue.push(root);
    if (!workTimer) workTimer = setTimeout(work,24);
  }
  function work() {
    workTimer = 0;
    if (!fallback || closed || suspended) return;
    const deadline = performance.now()+6;
    observer.disconnect();
    let count = 0;
    while (count++ < 160 && performance.now() < deadline) {
      if (!walker) {
        const root = rootQueue.shift();
        if (!root) break;
        if (!root.isConnected) continue;
        recolor(root);
        walker = document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT,{
          acceptNode: node => isArtwork(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT
        });
      }
      const node = walker.nextNode();
      if (node) recolor(node); else walker = null;
    }
    observe();
    scheduleSample();
    if (walker || rootQueue.length) workTimer = setTimeout(work,24);
    else for (const element of owned.keys()) if (!element.isConnected) owned.delete(element);
  }
  function background(element, base) {
    const layers = [];
    for (let node=element, depth=0; node && depth<40; node=node.parentElement,depth++) {
      const color=C.parseColor(getComputedStyle(node).backgroundColor);
      if (color && color[3] > 0) layers.push(color);
      if (color?.[3] === 1) break;
    }
    for (let i=layers.length-1;i>=0;i--) base=C.composite(layers[i],base);
    return base;
  }
  function pageBase(useMeta=true) {
    const scheme=getComputedStyle(document.documentElement).colorScheme;
    const canvasDark=scheme==='dark' || (dark && /\bdark\b/.test(scheme) && /\blight\b/.test(scheme));
    let base=canvasDark?[24,24,24,1]:[255,255,255,1];
    const metas=Array.from(document.querySelectorAll('meta[name="theme-color"]')).slice(0,16);
    for (const meta of useMeta?metas:[]) {
      const condition=meta.getAttribute('media');
      if (condition && !matchMedia(condition).matches) continue;
      const color=C.parseColor(meta.getAttribute('content'));
      if (color?.[3] === 1) { base=fallback?C.adapt(color,'background',dark):color; break; }
    }
    return background(document.body || document.documentElement,base);
  }
  function edge(y,base,width) {
    const colors=[];
    for (const ratio of [.1,.3,.5,.7,.9]) {
      let element=document.elementFromPoint(Math.max(1,Math.min(width-2,width*ratio)),y);
      // A logo, word, product photo or small floating chat button is not the
      // edge's surface. Prefer the containing wide site header/footer instead.
      for (let depth=0;element && depth<12;depth++) {
        const rect=element.getBoundingClientRect();
        if (!isArtwork(element) && rect.width >= width*.6) break;
        element=element.parentElement;
      }
      colors.push(C.hex(background(element,base)));
    }
    return C.mostCommon(colors) || C.hex(base);
  }
  function sample() {
    sampleTimer=0;
    if (!port || revision === null || closed || suspended || document.visibilityState === 'hidden' || !document.documentElement) return;
    const width=document.documentElement.clientWidth, height=window.innerHeight;
    if (width < 4 || height < 4) return;
    const base=pageBase(), top=edge(2,base,width), bottom=edge(height-2,base,width);
    const next=top+bottom;
    if (next===lastReport) return;
    try { port.postMessage({type:'page-appearance',revision,top,bottom}); lastReport=next; } catch {}
  }
  function scheduleSample() { if (!sampleTimer && !closed && !suspended) sampleTimer=setTimeout(sample,120); }
  function refresh() {
    refreshTimer=0;
    if (closed || suspended || !document.documentElement) return;
    clearTimeout(workTimer); workTimer=0; walker=null; rootQueue=[];
    restore();
    theme.setEnabled(true);
    const base=pageBase(false), luminance=C.luminance(base);
    fallback=dark ? luminance>.28 : luminance<.20;
    if (fallback) {
      setOwned(document.documentElement,'color-scheme',dark?'dark':'light');
      write(document.documentElement,'background-color',C.css(base),'background');
    }
    observe();
    if (fallback) enqueue(document.documentElement);
    scheduleSample();
  }
  function scheduleRefresh() {
    if (refreshTimer || closed || suspended) return;
    refreshTimer=setTimeout(refresh,120);
  }
  function connect() {
    if (port || closed || suspended) return;
    try {
      const connected=browser.runtime.connectNative('mouse_page_appearance');
      port=connected; revision=null; lastReport='';
      connected.onMessage.addListener(value => {
        if (port!==connected || !value) return;
        if (value.type==='close-page-appearance') { port=null; connected.disconnect(); return; }
        if (value.type==='page-appearance-config' && typeof value.dark==='boolean' && Number.isSafeInteger(value.revision) && value.revision>=0) {
          dark=value.dark; revision=value.revision; lastReport=''; scheduleRefresh();
        }
      });
      connected.onDisconnect.addListener(() => { if (port===connected) port=null; });
      scheduleRefresh();
    } catch {}
  }
  function pause() {
    suspended=true; observer.disconnect();
    clearTimeout(refreshTimer);clearTimeout(sampleTimer);clearTimeout(workTimer);
    refreshTimer=sampleTimer=workTimer=0;rootQueue=[];walker=null;
    const previous=port;port=null;try { previous?.disconnect(); } catch {}
  }
  function resume() { suspended=false; connect(); scheduleRefresh(); }
  window.addEventListener('pagehide',pause);
  window.addEventListener('pageshow',resume);
  window.addEventListener('resize',scheduleSample,{passive:true});
  window.addEventListener('scroll',scheduleSample,{passive:true});
  document.addEventListener('DOMContentLoaded',scheduleRefresh);
  document.addEventListener('load',event => { if (event.target?.tagName==='LINK' || event.target===document) scheduleRefresh(); else scheduleSample(); },true);
  document.addEventListener('visibilitychange',() => { if (document.visibilityState!=='hidden') { connect(); scheduleRefresh(); } });
  media.addEventListener('change',() => { dark=media.matches;scheduleRefresh(); });
  observe();connect();
})();
