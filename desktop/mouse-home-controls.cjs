'use strict';

// Private Mac connector. No input events are dispatched to the desktop, to
// another WebContents or to the address bar. A grant alone cannot act.
const {randomBytes} = require('node:crypto');
const {maybeURL} = require('./mouse-sync-schema.cjs');
const WORLD = 1488;
const UNAVAILABLE = 'Окно или элемент изменился. Запросите список элементов заново.';
const DENIED = 'Это действие недоступно для выбранного элемента или страницы.';
const CANCELLED = 'Пользователь не подтвердил действие.';
const FAILED = 'Не удалось проверить результат действия. Проверьте страницу.';
const BUSY = 'Дождитесь завершения текущего действия.';
class ControlError extends Error {}
const reject = message => { throw new ControlError(message); };
const PROTECTED = /(?:^|[^\p{Letter}])(?:login|sign[-_ ]?in|oauth2?|oidc|auth|authorize|callback|password|passwd|passcode|passkey|pin|otp|2fa|mfa|cvv|cvc|iban|token|secret|sso|two[-_ ]?factor|checkout|payment|billing|wallet|credit[-_ ]?card|bank[-_ ]?card|one[-_ ]?time[-_ ]?code|парол\p{Letter}*|пин|код|оплат\p{Letter}*|плат[её]ж\p{Letter}*|кошел[её]к|банковск\p{Letter}*|войти|авторизац\p{Letter}*)(?=$|[^\p{Letter}])/iu;
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/;
const SECRET = /(?:^|\D)(?:\d[ -]?){13,19}(?!\d)|^\s*(?:\d[\s-]*){4,8}$|(?:bearer|api[-_ ]?key|access[-_ ]?token|secret|пароль)\s*[:= ]\s*\S|(?:https?:\/\/|www\.)\S+:\S+@/i;
function safeURL(input) {
  if (typeof input !== 'string' || input.length > 2048 || !/^https:\/\//i.test(input) ||
      /[\s\\]/.test(input) || UNSAFE.test(input) || !maybeURL(input)) return '';
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || PROTECTED.test(decodeURIComponent(url.hostname + url.pathname + url.search + url.hash)) ||
        /(?:[?&#])(?:code|pin|otp|pass|key)=/i.test(decodeURIComponent(url.search + url.hash))) return '';
    return url.href;
  } catch { return ''; }
}
function clean(text, max) {
  if (typeof text !== 'string') return '';
  return text.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim()
    .replace(/(?:https?|ftp|file):\/\/\S+/gi, '[ссылка]').slice(0, max);
}

// This entire function runs in a separate, page-inaccessible JS world. Only
// data arguments cross into it. Keep DOM nodes here, never in the tool result.
function pageControls(op) {
  if (window !== top || !document.body || document.designMode === 'on' || Date.now() > op.until ||
      !['text/html','application/xhtml+xml'].includes(document.contentType)) return null;
  const selectors = 'a[href],button,input,textarea,[role=button i],[role=link i],[contenteditable]';
  const blocked = '[disabled],[inert],[hidden],[aria-disabled=true i],[aria-hidden=true i],[readonly],[aria-readonly=true i],fieldset:disabled,details:not([open]),iframe,object,embed';
  const privateFields = 'input[type=password i],input[type=file i],input[type=number i],input[type=tel i],' +
    'input[autocomplete*=password i],[autocomplete*=one-time i],[autocomplete^="cc-" i]';
  const protectedField = /passw|passwd|passcode|passkey|pin[-_ ]?(?:code|number)|\bpin\b|(?:^|[_\s-])(?:auth|otp|mfa|2fa|cvv|cvc|ssn|iban|cc|card|cash|pay|code|file|upload)(?:$|[_\s-])|one[-_ ]?time|verification|security[-_ ]?code|two[-_ ]?factor|token|secret|payment|checkout|billing|credit[-_ ]?card|card[-_ ]?(?:number|holder)|attach[-_ ]?file|парол|пин|код|плат[её]ж|оплат|кошел[её]к|банковск|номер карты|файл|прикрепить|загрузить|подтвердить вход|авторизац/i;
  const visible = node => {
    for (let p=node; p; p=p.parentElement) {
      const s=getComputedStyle(p);
      if (s.display === 'none' || s.visibility !== 'visible' || Number(s.opacity) < 0.1 ||
          s.contentVisibility === 'hidden' || s.webkitTextSecurity !== 'none') return false;
    }
    const r=node.getBoundingClientRect();
    const left=Math.max(0,r.left), right=Math.min(innerWidth,r.right);
    const top=Math.max(0,r.top), bottom=Math.min(innerHeight,r.bottom);
    if (right-left < 3 || bottom-top < 3) return false;
    const hit=document.elementFromPoint((left+right)/2,(top+bottom)/2);
    return !!hit && node.contains(hit);
  };
  function captionText(node) {
    // innerText includes transparent or visually clipped descendants. Require
    // a rendered, hit-testable text fragment before using any button copy.
    const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
    const range=document.createRange();
    let text='';
    for (let i=0;i<48 && walker.nextNode() && text.length<=320;i++) {
      const n=walker.currentNode, parent=n.parentElement;
      if (!parent || parent.closest(blocked+',script,style,svg,noscript,template,option,select') ||
          parent.isContentEditable || !visible(parent)) continue;
      range.selectNodeContents(n);
      const r=range.getBoundingClientRect(), x=r.left+r.width/2, y=r.top+r.height/2;
      if (r.width<1 || r.height<1 || !node.contains(document.elementFromPoint(x,y))) continue;
      const style=getComputedStyle(parent);
      if (style.clip!=='auto' || style.clipPath!=='none' ||
          /^(?:rgba\(.*?,\s*0\)|.*\/\s*0\))$/.test(style.webkitTextFillColor)) continue;
      text+=' '+n.substringData(0,321);
    }
    return text.trim();
  }
  function describe(node) {
    if (!node || !node.isConnected || node.ownerDocument!==document ||
        !(node instanceof HTMLElement) || node.closest(blocked) || node.matches(':disabled') ||
        node.parentElement?.isContentEditable || node.closest('label')?.control?.matches(privateFields)) return null;
    const tag=node.localName;
    const edit=(tag==='input' && ['search','text'].includes(node.type)) || tag==='textarea' ||
      (node.hasAttribute('contenteditable') && node.isContentEditable);
    if (!edit && (tag==='input' || node.isContentEditable || node.querySelector('input,textarea,select,[contenteditable]'))) return null;
    const form=node.form || node.closest('form,[role=form i]');
    if (form && (form.querySelector(privateFields) || protectedField.test(form.getAttribute('action') || '') ||
        (form.target && !/^_self$/i.test(form.target)))) return null;
    if (node.hasAttribute('formaction') || node.hasAttribute('formtarget')) return null;
    const link=node.closest('a[href]');
    if (link && (link.hasAttribute('download') || link.target && !/^_self$/i.test(link.target))) return null;
    const meta=['aria-label','placeholder','title','name','autocomplete','inputmode','id','class'].map(k=>node.getAttribute(k)||'');
    if (protectedField.test(meta.join(' ').replace(/([a-z])([A-Z])/g,'$1 $2')) ||
        (edit && /^(?:numeric|decimal|tel)$/i.test(meta[5]))) return null;
    if (edit) {
      const labels=[...(node.labels||[])];
      for (const id of (node.getAttribute('aria-labelledby')||'').split(/\s+/).slice(0,8)) {
        if (id) labels.push(document.getElementById(id));
      }
      if (labels.some(label=>label && protectedField.test(label.innerText||''))) return null;
    }
    const rect=node.getBoundingClientRect();
    if (rect.bottom<=0 || rect.right<=0 || rect.top>=innerHeight || rect.left>=innerWidth || !visible(node)) return null;
    // No form value or edit buffer, no aria-labelledby lookup into other nodes.
    const text=edit ? '' : captionText(node);
    // K keeps the voice, edit, schedule and send glyphs in the same button.
    // Name only the actual send state. Never infer it from a child icon.
    const mode=telegram&&!edit&&sendMode(node);
    if(mode==='blocked')return null;
    const caption=(mode==='send'?'Отправить':text || meta[0] || meta[1] || meta[2] || (edit?'Поле ввода':'')).replace(/\s+/g,' ').trim();
    if (!caption || caption.length>320 || protectedField.test(caption+' '+text)) return null;
    return {kind:edit?'type':'click',caption,href:link?.href || '',tag,fieldType:node.type || '',formAction:form?.action||''};
  }
  // Telegram alternates the page title while there are unread messages.
  // A title alone is neither a recipient nor a reason to relax other sites.
  const telegram=location.origin==='https://web.telegram.org' && /^\/(?:k|a)\/?$/.test(location.pathname);
  const notification=/^(?:Telegram Web(?: [AK])?|\d+ (?:уведомлени(?:е|я|й)|notifications?))$/iu;
  const compose='.input-message-input[contenteditable],#editable-message-text,[data-testid="message-input"][contenteditable]';
  const heading='.topbar .user-title,[data-testid="chat-header-info"] .title';
  const composer='.chat-input-container,.chat-input,.Composer,.middle-column-footer';
  const mainButton='.btn-send,[data-testid="composer-main-button"],.Composer .main-button';
  function sendMode(n) {
    const button=n.closest(mainButton);
    if(!button)return '';
    if(button!==n||!n.matches('button,[role=button]')||!n.matches('.send')||
       n.matches('.record,.recording,.voice-recording,.edit,.schedule,.stop,.forward,.not-ready,.paid,.has-paid-stars,.is-applying-ai-send-style,.has-ai-send-style')||
       n.closest('.is-recording,.is-ai-rewriting,.is-ephemeral-composer')||
       n.querySelector('.ai-rewrite-comet')||n.parentElement?.querySelector('.btn-send-stars-badge--active'))return 'blocked';
    const label=(n.getAttribute('aria-label')||n.title||'').trim();
    if(label&&!/^(?:отправить(?: сообщение)?|send(?: message)?)(?:\s*\([^()]{1,30}\))?$/iu.test(label))return 'blocked';
    if(n.matches('.btn-send'))return /^\/k\/?$/.test(location.pathname)&&!n.matches('.record-video')?'send':'blocked';
    return /^\/a\/?$/.test(location.pathname)&&n.matches('.Composer [data-testid="composer-main-button"].main-button')?'send':'blocked';
  }
  function onlySend(pin,node) {
    if(!pin||!pin.box.contains(node)||node.closest('a,form,[role=link]'))return false;
    const buttons=[...pin.box.querySelectorAll('button,[role=button]')].filter(n=>{
      if(!visible(n)||n.closest(blocked)||n.matches(':disabled'))return false;
      return n.matches(mainButton)||/^(?:отправить|send)$/iu.test((n.getAttribute('aria-label')||n.title||n.textContent).trim());
    });
    return buttons.length===1&&buttons[0]===node&&sendMode(node)==='send';
  }
  function chat() {
    if (!telegram || !/^#(?:@[\w]+|-?\d+)(?:_\d+)?$/.test(location.hash)) return null;
    const shown=q=>[...document.querySelectorAll(q)].filter(n=>!n.closest(blocked) &&
      n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}) && n.getClientRects().length);
    const editors=shown(compose).filter(n=>n.isContentEditable && visible(n)), titles=shown(heading).filter(visible);
    if (editors.length!==1 || titles.length>1) return null;
    const input=editors[0], title=titles[0], peer=title?.querySelector('.peer-title');
    const id=input.dataset.peerId, to=peer?.dataset.peerId;
    if ((!id && !title?.innerText?.trim()) || (id && to && id!==to)) return null;
    const box=input.closest('.chat-input-container')||input.closest(composer);
    if(!box||input.closest('.is-helper-active,.is-recording,.is-ai-rewriting,.with-embedded')||
       box.querySelector('.reply-wrapper.active,.is-recording,.btn-send-stars-badge--active'))return null;
    return {input,title,box,identity:JSON.stringify([id,to,peer?.dataset.threadId,title?.innerText])};
  }
  const same=(a,b)=>!!a && !!b && a.input===b.input && a.title===b.title && a.box===b.box && a.identity===b.identity;
  // Only the isolated world compares a Telegram draft. Never return a field
  // value, a peer ID, the URL fragment or other private content to the client.
  function matchesDraft({input,box},text) {
    if (input.querySelector('video,audio,canvas,iframe,object,svg,[data-document-id],a,pre,blockquote,[hidden],[aria-hidden=true],[inert]')) return false;
    if ([...box.querySelectorAll('input[type=file]')].some(n=>n.files?.length)) return false;
    let value='', count=0;
    function walk(n) {
      if (++count>512 || value.length>800) return false;
      if (n.nodeType===Node.TEXT_NODE) value+=n.data;
      else if (n.nodeName==='IMG') {
        if (!n.matches('.emoji[alt]') || !n.alt) return false;
        value+=n.alt;
      } else if (n.nodeName==='BR') {
        if (n.nextSibling) return false;
      } else for (const child of n.childNodes) if (!walk(child)) return false;
      return true;
    }
    return walk(input) && value.replace(/\u00a0/g,' ')===text;
  }
  const draftKey='__mouseTelegramDraft';
  const deliveryKey='__mouseTelegramDelivery';
  // A separate, opt-in "write and send" action starts only on an empty
  // composer. Never use an old draft, including one from a previous grant.
  // The renderer holds the original nodes and a one-use nonce. It never
  // schedules a click. The native owner alone can request a final commit.
  function stageDelivery(pin) {
    globalThis[deliveryKey]?.discard('replaced');
    const transaction={id:op.newDraftId,token:op.token,pin,url:location.href,document,
      inserting:true,button:null,firstReady:0,reason:'',expires:Date.now()+4500};
    const {input}=pin;
    const events=['beforeinput','input','compositionstart','paste','drop','cut'];
    const invalidate=()=>discard('chat');
    function discard(reason){
      if(transaction.reason)return;
      transaction.reason=reason;
      for(const event of events)document.removeEventListener(event,edit,true);
      for(const event of ['pagehide','popstate','hashchange'])window.removeEventListener(event,invalidate,true);
      observer.disconnect();
      if(globalThis[deliveryKey]===transaction)delete globalThis[deliveryKey];
      clearTimeout(timer);
    }
    const sameText=()=>matchesDraft(pin,op.value);
    function edit(event){
      if(transaction.inserting||event.target!==input&&!input.contains(event.target))return;
      // Tiptap can report several commits. They are not grants. Compare
      // actual content every time. Beforeinput catches typing even if the
      // editor later restores the same string.
      if(event.type==='input'&&!event.isTrusted&&sameText())return;
      discard('edit');
    }
    const observer=new MutationObserver(()=>{
      if(!transaction.inserting&&!sameText())discard('edit');
    });
    observer.observe(input,{subtree:true,childList:true,characterData:true});
    const timer=setTimeout(()=>discard('timeout'),4500);
    for(const event of events)document.addEventListener(event,edit,true);
    for(const event of ['pagehide','popstate','hashchange'])window.addEventListener(event,invalidate,true);
    transaction.discard=discard;
    globalThis[deliveryKey]=transaction;
    return transaction;
  }
  if(op.command==='telegram-review'||op.command==='telegram-commit'){
    const tx=globalThis[deliveryKey];
    if(!telegram||!tx||tx.id!==op.newDraftId||tx.token!==op.token||tx.reason)return 'invalid';
    const stop=reason=>{tx.discard(reason);return reason;};
    if(tx.document!==document||tx.url!==location.href||Date.now()>=tx.expires||!same(tx.pin,chat()))return stop('chat');
    if(!matchesDraft(tx.pin,op.value))return stop('text');
    const buttons=[...tx.pin.box.querySelectorAll(mainButton)].filter(n=>
      n instanceof HTMLElement&&sendMode(n)==='send'&&onlySend(tx.pin,n)&&describe(n)?.kind==='click');
    if(buttons.length!==1){
      if(tx.button||op.command==='telegram-commit')return stop('button');
      return 'pending';
    }
    const button=buttons[0];
    if(tx.button&&tx.button!==button)return stop('button');
    if(op.command==='telegram-review'){
      if(!tx.button){tx.button=button;tx.firstReady=performance.now();return 'pending';}
      return performance.now()-tx.firstReady>=75?'ready':'pending';
    }
    if(!tx.button||performance.now()-tx.firstReady<75||Date.now()>=op.until)return stop('button');
    stop('consumed');
    button.click();
    return 'clicked';
  }
  function prepared(pin) {
    const d=globalThis[draftKey];
    return !!d && d.id===op.draftId && d.url===location.href && same(d.pin,pin) && matchesDraft(pin,op.draftText);
  }
  const key='__mouseMacControls';
  if (op.command==='list') {
    const state={token:op.token,doc:document,url:location.href,title:document.title,pin:chat(),nodes:[]};
    const bound=telegram&&prepared(state.pin);
    if(bound)globalThis[draftKey].settling=false;
    if (telegram && !bound) globalThis[draftKey]?.clear();
    globalThis[key]=state;
    const rows=[], candidates=document.querySelectorAll(selectors);
    for (let i=0;i<Math.min(candidates.length,4000)&&rows.length<100;i++) {
      if (i%32===0 && Date.now()>op.until) break;
      const node=candidates[i], item=describe(node);
      if (!item) continue;
      const editor=telegram && item.kind==='type' && node.matches(compose);
      const send=telegram && item.kind==='click' && (node.matches(mainButton) || /^(?:отправить|send)$/iu.test(item.caption));
      if (editor && (node!==state.pin?.input || !matchesDraft(state.pin,''))) continue;
      if (send && (!bound || !onlySend(state.pin,node))) continue;
      state.nodes.push({ref:new WeakRef(node),signature:JSON.stringify(item),editor,send});
      rows.push(editor?{...item,telegramEditor:true}:item);
    }
    // Diagnostic contains no draft, URL, chat name or peer ID.
    if(telegram&&op.draftId&&!state.nodes.some(n=>n.send)){
      rows.push({kind:'telegram-status',reason:!state.pin?'chat':!bound?'draft':'button'});
    }
    return rows;
  }
  const state=globalThis[key];
  if (!state || state.token!==op.token || state.doc!==document || state.url!==location.href) return false;
  const entry=state.nodes[op.index], node=entry?.ref.deref();
  const valid=()=>{
    if (Date.now()>op.until || state.doc!==document || state.url!==location.href) return false;
    if (state.pin && !same(state.pin,chat())) return false;
    if (state.title!==document.title && !(state.pin && notification.test(state.title) && notification.test(document.title))) return false;
    if (op.index===-1) return true;
    if (!entry) return false;
    if (entry.editor && !matchesDraft(state.pin,'')) return false;
    if (entry.send && (!prepared(state.pin) || !onlySend(state.pin,node))) return false;
    const item=describe(node);
    return !!item && item.kind===op.action && JSON.stringify(item)===entry.signature;
  };
  if (!valid()) return false;
  if (op.command==='check') return true;
  if (op.command!=='run') return false;
  delete globalThis[key];
  if (op.action==='scroll') {
    const sign=op.value==='up'?-1:1;
    let region=document.elementFromPoint(innerWidth/2,innerHeight/2);
    while (region && region!==document.body) {
      const room=region.scrollHeight-region.clientHeight;
      if (room>0 && /^(auto|scroll)$/.test(getComputedStyle(region).overflowY) &&
          (sign<0?region.scrollTop>0:region.scrollTop<room-1)) break;
      region=region.parentElement;
    }
    const surface=region && region!==document.body?region:document.scrollingElement;
    if (!surface) return false;
    surface.scrollBy({top:sign*Math.max(60,Math.floor(surface.clientHeight*0.75)),behavior:'instant'});
    return true;
  }
  if (!entry) return false;
  if (op.action==='click') {
    if (entry.send) globalThis[draftKey].clear();
    node.click(); return true;
  }
  if (op.action!=='type') return false;
  node.focus({preventScroll:true});
  if (document.activeElement!==node || !valid()) return false;
  if (node.isContentEditable) {
    const range=document.createRange(), selection=document.getSelection();
    const paragraph=entry.editor&&node.matches('[data-chat-input-editor="tiptap"]')&&node.querySelector('p');
    range.selectNodeContents(paragraph||node);
    range.collapse(!!paragraph);
    selection.removeAllRanges();
    selection.addRange(range);
  } else {
    node.setSelectionRange(2147483647,2147483647);
  }
  if (document.activeElement!==node || !valid()) return false;
  if(op.telegramSend){
    if(!entry.editor||!telegram||!state.pin||!op.newDraftId||!matchesDraft(state.pin,''))return false;
    globalThis[draftKey]?.clear();
    const tx=stageDelivery(state.pin);
    let ok=false;
    try{ok=document.execCommand('insertText',false,op.value)===true;}
    finally{tx.inserting=false;if(!ok)tx.discard('failed');}
    return ok;
  }
  // Plain text only, no key events, no Enter, no submit and no clipboard.
  const ok=document.execCommand('insertText',false,op.value)===true;
  if (ok && entry.editor && op.newDraftId && state.url===location.href && same(state.pin,chat())) {
    globalThis[draftKey]?.clear();
    // Web K may finish one insertion in several synthetic updates.
    // The next exact draft listing freezes this short settling period.
    // Observe beforeinput at document capture, ahead of Telegram's listeners.
    // Never rebind to a field or text discovered later, even if it looks equal.
    const isTiptap=/^\/k\/?$/.test(location.pathname)&&node.matches('.input-message-input[data-chat-input-editor="tiptap"]');
    const changed=event=>{
      if(event.target!==node&&!node.contains(event.target))return;
      if(isTiptap&&globalThis[draftKey]?.settling&&event.target===node&&event.type==='input'&&!event.isTrusted&&
         event.bubbles&&state.url===location.href&&matchesDraft(state.pin,op.value)){
        return;
      }
      clear();
    };
    const clear=()=>{
      document.removeEventListener('beforeinput',changed,true);
      document.removeEventListener('input',changed,true);
      window.removeEventListener('pagehide',clear);
      window.removeEventListener('hashchange',clear);
      if(globalThis[draftKey]?.clear===clear)delete globalThis[draftKey];
    };
    globalThis[draftKey]={id:op.newDraftId,pin:state.pin,url:state.url,clear,settling:true};
    if(isTiptap)setTimeout(()=>{if(globalThis[draftKey]?.clear===clear)globalThis[draftKey].settling=false;},900);
    document.addEventListener('beforeinput',changed,true);
    document.addEventListener('input',changed,true);
    window.addEventListener('pagehide',clear);
    window.addEventListener('hashchange',clear);
  }
  return ok;
}

const SCRIPT='('+pageControls.toString()+')';
async function invoke(wc, data) {
  let timeout;
  try {
    const payload=JSON.stringify({...data,until:Math.min(Date.now()+2500,data.until??Infinity)}).replace(/</g,'\\u003c')
      .replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
    const result=await Promise.race([
      wc.executeJavaScriptInIsolatedWorld(WORLD,[{code:SCRIPT+'('+payload+')'}],false),
      new Promise(resolve=>{timeout=setTimeout(()=>resolve(null),3000);})
    ]);
    return result;
  } catch { reject(FAILED); } finally { clearTimeout(timeout); }
}

const NAMES={click:'Кнопка или ссылка',type:'Поле ввода',scroll:'Прокрутка',back:'Назад',forward:'Вперёд',reload:'Обновить',navigate:'Открыть сайт'};
function destination(wc,action,value) {
  if (action==='navigate') return safeURL(value);
  if (action==='reload') return safeURL(wc.getURL());
  if (action==='back' || action==='forward') {
    const history=wc.navigationHistory, back=action==='back';
    if (!(back?history.canGoBack():history.canGoForward())) return '';
    return safeURL(history.getEntryAtIndex(history.getActiveIndex()+(back?-1:1))?.url);
  }
  return null;
}

function createControls({resolve,approve,extras}) {
  if (typeof resolve!=='function' || typeof approve!=='function') reject(DENIED);
  const sessions=new WeakMap(), drafts=new WeakMap();
  let sequence=0,busy=false;
  function current(row,expected) {
    const wc=resolve(row);
    if (!wc || wc.isDestroyed() || wc.isLoadingMainFrame() || !safeURL(wc.getURL())) reject(UNAVAILABLE);
    const frame=wc.mainFrame;
    if (!frame || frame.detached || new URL(wc.getURL()).hostname!==row.site ||
        expected && (expected.wc!==wc || sessions.get(wc)!==expected || expected.row!==row ||
        expected.url!==wc.getURL() || expected.process!==frame.processId || expected.route!==frame.routingId)) reject(UNAVAILABLE);
    return wc;
  }
  async function exclusive(task) {
    if (busy) reject(BUSY);
    busy=true;
    try {return await task();}
    catch (error) { if (error instanceof ControlError) throw error; reject(FAILED); }
    finally {busy=false;}
  }
  async function list(row) {
    return exclusive(async()=>{
      const wc=current(row);
      const session={row,wc,token:randomBytes(24).toString('hex'),url:wc.getURL(),
        process:wc.mainFrame.processId,route:wc.mainFrame.routingId,targets:new Map()};
      sessions.set(wc,session);
      const draft=drafts.get(wc);
      if (draft && draft.row!==row) drafts.delete(wc);
      const rows=await invoke(wc,{command:'list',token:session.token,...drafts.get(wc)?.binding});
      current(row,session);
      if (!Array.isArray(rows)) reject(UNAVAILABLE);
      const lines=[];
      for (const [index,item] of rows.entries()) {
        const {kind,caption,href,formAction}=item;
        if(kind==='telegram-status'&&row.site==='web.telegram.org'&&draft){
          const reason=item.reason==='chat'?'Не удалось подтвердить чат или редактор.':
            item.reason==='draft'?'Черновик изменён или больше не связан с этим чатом.':
            'Черновик совпадает, однозначной кнопки отправки нет.';
          lines.push('Mouse · Telegram · '+reason+' Отправка недоступна.');
          continue;
        }
        if(extras?.reserved?.(wc,kind,caption))continue;
        if (!['click','type'].includes(kind) || PROTECTED.test(caption) || SECRET.test(caption) ||
            (href && !safeURL(href)) || (formAction && !safeURL(formAction))) continue;
        const label=clean(caption,96);
        if (!label) continue;
        const name='c'+(++sequence);
        const description=label+(href?' → '+new URL(href).hostname:'');
        session.targets.set(name,{index,kind,description});
        lines.push(name+' · '+kind+' · '+description);
        if(row.site==='web.telegram.org'&&kind==='type'&&item.telegramEditor===true){
          const route='c'+(++sequence);
          const label='Mouse · Telegram · Написать и отправить в этот чат';
          session.targets.set(route,{index,kind,description:label,telegramSend:true});
          lines.push(route+' · type · '+label);
        }
      }
      for (const extra of extras?.list(row,wc)||[]){
        const name='c'+(++sequence);
        session.targets.set(name,{...extra,index:-1,extra:true});
        lines.push(name+' · '+extra.kind+' · '+extra.description);
      }
      session.ready=true;
      return lines.join('\n') || 'Нет доступных кнопок или полей на экране.';
    });
  }
  async function perform(row,{action,target='',value=''}={}) {
    return exclusive(async()=>{
      const wc=current(row), session=sessions.get(wc);
      if (!session?.ready || session.row!==row) reject(UNAVAILABLE);
      current(row,session);
      if (typeof action!=='string'||!Object.hasOwn(NAMES,action)||typeof target!=='string'||typeof value!=='string') reject(DENIED);
      const item=session.targets.get(target);
      if (action==='click'||action==='type') {
        if (!item || item.kind!==action) reject(UNAVAILABLE);
        if (action==='click' && value || action==='type' && (!value.trim() || value.length>800 ||
            UNSAFE.test(value) || PROTECTED.test(value) || SECRET.test(value))) reject(DENIED);
      } else if (action==='scroll') {
        if (target && value) reject(DENIED);
        value=value||target;
        if (!['up','down'].includes(value)) reject(DENIED);
      } else if (target || (action!=='navigate' && value)) reject(DENIED);
      const extra=item?.extra===true;
      if(extra){
        value=extras.prepare(wc,item,value,safeURL);
        if(typeof value!=='string')reject(DENIED);
      }
      const dest=destination(wc,action,value);
      if (dest==='') reject(DENIED);
      const op={action,token:session.token,index:item?.index??-1,until:extras?.deadline(),...drafts.get(wc)?.binding};
      if (await invoke(wc,{...op,command:'check'})!==true) reject(UNAVAILABLE);
      current(row,session);
      session.ready=false;
      const allowed=await approve({site:row.site,title:clean(row.title,140),action:item?.telegramSend?'send':extra?item.action:action,
        target:item?.description||NAMES[action],value:dest||value,...(extra&&item.proposal?{proposal:item.proposal}:{})});
      if (allowed!==true) reject(CANCELLED);
      current(row,session);
      if (await invoke(wc,{...op,command:'check'})!==true) reject(UNAVAILABLE);
      current(row,session);
      if (destination(wc,action,value)!==dest) reject(UNAVAILABLE);
      if(item?.telegramSend){
        // One explicit Send approval. No keyboard fallback, old draft adoption,
        // queued renderer clicks or automatic retry on an uncertain result.
        if(action!=='type'||row.site!=='web.telegram.org')reject(DENIED);
        drafts.delete(wc);
        const until=Math.min(op.until??Infinity,Date.now()+3600);
        const job={...op,until,telegramSend:true,value,newDraftId:randomBytes(24).toString('hex')};
        const fresh=()=>{
          current(row,session);
          if(Date.now()>=until)reject('Отправка отменена. Время проверки истекло.');
        };
        const verify=async command=>{
          fresh();
          const state=await invoke(wc,{...job,command});
          fresh();
          return state;
        };
        try{
          if(await verify('run')!==true)reject('Не удалось подтвердить вставку. Проверьте поле Telegram.');
          let state='pending';
          for(let i=0;i<15&&state==='pending';i++){
            await new Promise(resolve=>setTimeout(resolve,i===0?120:100));
            state=await verify('telegram-review');
          }
          const refusal={
            text:'Текст в редакторе отличается от введённого.',
            chat:'Получатель, поле или режим чата изменились.',
            invalid:'Ввод изменён или ожидание прервано.',
            pending:'Кнопка отправки не готова или неоднозначна.',
            button:'Кнопка отправки изменилась.'
          };
          if(state!=='ready')reject('Отправка отменена. '+(refusal[state]||'Не удалось проверить редактор.'));
          fresh();
          const outcome=await invoke(wc,{...job,command:'telegram-commit'}).catch(()=>null);
          if(outcome!=='clicked'){
            if(Object.hasOwn(refusal,outcome))reject('Отправка отменена. '+refusal[outcome]);
            reject('Результат отправки неизвестен. Не повторяйте её. Проверьте историю чата.');
          }
          extras?.record();
          return 'Кнопка отправки Telegram нажата один раз. Проверьте новую реплику в истории чата. Не отправляйте повторно.';
        }finally{sessions.delete(wc);}
      }
      if(extra){
        const valid=()=>{try{return current(row,session)===wc;}catch{return false;}};
        try{
          const result=await extras.perform(row,wc,{action:item.action,target:item.target,value,...(item.proposal?{proposal:item.proposal}:{})},valid);
          extras.record();
          return result;
        }finally{sessions.delete(wc);}
      }
      sessions.delete(wc);
      if (action==='navigate') {
        void wc.loadURL(dest).catch(()=>{});
      } else if (action==='back') wc.navigationHistory.goBack();
      else if (action==='forward') wc.navigationHistory.goForward();
      else if (action==='reload') wc.reload();
      else {
        const newDraftId=action==='type' && row.site==='web.telegram.org'?randomBytes(24).toString('hex'):undefined;
        if (newDraftId || action==='click') drafts.delete(wc);
        if (await invoke(wc,{...op,command:'run',value,newDraftId})!==true) reject(FAILED);
        if (newDraftId) drafts.set(wc,{row,binding:{draftId:newDraftId,draftText:value}});
      }
      if(action==='type'&&extras&&current(row)===wc)await extras.typed(wc,value);
      extras?.record();
      return 'Команда передана странице. Проверьте результат в окне или запросите его заново.';
    });
  }
  return Object.freeze({list,perform});
}
module.exports={createControls,ControlError};
