'use strict';

// One native request -> one editor send -> at most one fresh reply. Only the
// controller may start a turn, select the HTTPS chat, check rights and act on
// the proposal. Treat the returned object as untrusted input, even with a
// matching mouse field. The fresh token correlates replies, it grants nothing.
const {setTimeout:sleep}=require('node:timers/promises');
const {eligibleReceiver,googleAI,googleSearchHost}=require('./mouse-home-web.cjs');
const WORLD=1494;
const owners=new WeakMap();
const STOP='Беседа изменилась или доступ отключён.';
const EDITOR='Откройте беседу с пустым полем ввода. Проверьте, поддерживается ли этот чат.';
const UNKNOWN='Не удалось проверить отправку. Проверьте чат перед повтором.';
const REPLY='Не удалось однозначно определить ответ ИИ.';
const BLOCKED='Проверьте адрес чата и уберите из задания коды и ключи.';
const BUSY='В этом чате уже есть задание.';
const DRAFT='В поле уже есть текст или вложение. Черновик сохранён.';
const NO_SEND='Не удалось нажать кнопку отправки. Проверьте поле ввода.';
const TIMEOUT='Нет подтверждения вставки. Проверьте черновик. Отправка не вызывалась.';
const codes=new Map([[TIMEOUT,'PREPARE_TIMEOUT'],[STOP,'STOP'],[EDITOR,'NO_INPUT'],[UNKNOWN,'NO_ECHO'],[REPLY,'NO_REPLY'],
  [BLOCKED,'BLOCKED'],[BUSY,'BUSY'],[DRAFT,'DRAFT'],[NO_SEND,'NO_SEND']]);
class ChatError extends Error {
  constructor(message){super(message);this.code=codes.get(message);}
}
function fail(message){throw new ChatError(message);}

// Runs only in the isolated main frame. Keep editor values, DOM identities,
// history and draft guards here. No bridge or page-controlled callback.
function turn({op,url,token,prompt,until,google,readable,snapshot}){
  const key=Symbol.for('Mouse.chat.turn'),state=globalThis[key];
  const current=()=>window===top&&location.href===url&&Date.now()<until&&document.body&&
    document.designMode!=='on'&&!document.querySelector('input[type=password],[autocomplete*=one-time i],[autocomplete^="cc-" i]');
  if(!current())return false;
  if(op==='release'){
    if(state?.token===token)state.release();
    return true;
  }
  if(op!=='prepare'&&(!state||state.doc!==document||state.token!==token))return false;
  const deep=location.origin==='https://chat.deepseek.com';
  const alice=['https://alice.yandex.ru','https://alisa.yandex.ru'].includes(location.origin)&&/^\/chat\/[\w-]+\/?$/.test(location.pathname);
  const user='[data-message-author-role=user],[data-role=user],[data-author=user],[data-testid=user-message],user-query,.user-message,.message.user'+
    (alice?',.MessageBubble-UserRequest,[data-message-role=user]':'')+(google?',[data-query-text],.query-text':'');
  const bot='[data-message-author-role=assistant],[data-role=assistant],[data-author=assistant],[data-testid=assistant-message],model-response,.font-claude-response,.assistant-message,.message.assistant'+
    (alice?',.AliceTextBubble,[data-message-role=alice]':'')+(google?',[data-answer-text]':'');
  const turns=user+','+bot+(deep?',.ds-message,.ds-markdown':'')+(alice?',[data-testid=alice-chat-message]':'');
  const skip='aside,nav,header,[role=navigation],dialog,[role=dialog],[hidden],[inert],[aria-hidden=true],details,script,style,button,[role=button],svg,form,textarea,[contenteditable=true],.ds-think-content,.ds-thought-chain,.thinking,.reasoning,[data-testid*=thinking i],[data-testid*=reasoning i]';
  const visible=n=>n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&n.getClientRects().length>0&&
    !n.closest('dialog,[role=dialog],[hidden],[aria-hidden=true],[inert]');
  const find=q=>[...document.querySelectorAll(q)].filter(visible);
  const hit=n=>{
    const b=n.getBoundingClientRect();
    const left=Math.max(b.left,0),right=Math.min(b.right,innerWidth),top=Math.max(b.top,0),bottom=Math.min(b.bottom,innerHeight);
    return right-left>=8&&bottom-top>=8&&n.contains(document.elementFromPoint((left+right)/2,(top+bottom)/2));
  };
  const enabled=n=>n&&!n.closest('[aria-disabled=true],:disabled,[readonly],[aria-readonly=true],a[href],[formaction],[formtarget]'+(google?'':',[role=search]'));
  const normalize=s=>s.replace(/\s+/g,' ').trim();
  const aliceTurn=n=>alice&&n.matches('[data-testid=alice-chat-message]');
  const isUser=n=>n.matches(user)||aliceTurn(n)&&n.querySelector(user)||deep&&n.matches('.ds-message')&&!n.matches(bot)&&!n.querySelector('.ds-markdown');
  const isBot=n=>n.matches(bot)||aliceTurn(n)&&!n.querySelector(user)&&n.querySelector(bot)||deep&&(n.matches('.ds-markdown')||n.querySelector('.ds-markdown'));
  const records=[...document.querySelectorAll(turns)].filter(n=>!n.parentElement?.closest(turns)&&!n.closest(skip));
  const streaming=find('[data-testid*=stop-button],[data-testid*=stop-generating],#stop-button,.stop-button,[aria-label="Stop" i],[aria-label^="Stop generating" i],[aria-label^="Останов" i],[data-testid=oknyx][aria-label="Алиса, стоп"],.result-streaming,[data-is-streaming=true],[data-streaming=true],.ds-typing,[aria-busy=true] .ds-markdown,.ds-markdown[aria-busy=true]').length>0;
  const labels=n=>['aria-label','title','placeholder','data-placeholder'].map(k=>n.getAttribute(k)||'').join(' ');
  const aiLabel=/(?:\bask (?:me anything|anything|a (?:follow[- ]?up|question)|another question)|\bfollow[- ]?up\b|\bAI (?:Mode|prompt)\b|задайте (?:вопрос|уточняющий|дополнительный|ещ[её] один вопрос)|спросите|режим ИИ|вопрос для ИИ)/iu;
  const inputs=find('textarea,[contenteditable=true],[contenteditable=""],[contenteditable=plaintext-only]').filter(n=>
    !n.parentElement?.isContentEditable&&!n.closest('aside,nav,'+turns)&&
    (google?aiLabel.test(labels(n)):!n.closest('[role=search],[role=searchbox]')));
  const input=inputs.length===1&&inputs[0];
  const aliceInput=alice&&input&&input.matches('textarea[data-testid=inputbase-textarea],textarea.AliceInput-Textarea')&&
    input.closest('.AliceInput,[data-testid=standalone-input-field]');
  function value(){
    if(input.localName==='textarea')return input.value;
    if(input.querySelector('img,video,svg,[contenteditable=false],iframe,input,canvas'))return null;
    if(!input.textContent)return '';
    // A hidden draft is still a draft. Chromium can expand inserted newlines
    // into paragraph breaks in an otherwise plain rich-text editor.
    if(!input.innerText.trim())return input.textContent;
    return input.innerText===input.textContent+'\n'?input.textContent:input.innerText;
  }
  // Only read the new echo and its sole response. Ignore copy buttons, hidden
  // drafts, reasoning, and accessibility duplicates. Never parse a substring.
  function body(node,limit){
    // Alice renders the date and title outside Message-Body. Compare just
    // the actual message. Copy and reaction controls aren't delivery proof.
    const sel=alice&&(aliceTurn(node)||node.matches('[data-message-role]'))?
      (node.querySelector('.Message-Body')?'.Message-Body':isUser(node)?user:bot):
      isUser(node)?'.whitespace-pre-wrap,[data-testid=user-message]':deep?'.ds-markdown':'.markdown,.font-claude-response';
    const parts=node.matches(sel)?[node]:[...node.querySelectorAll(sel)].filter(n=>visible(n)&&!n.closest(skip)&&!n.parentElement.closest(sel));
    if(parts.length>1)return '';
    let text='',visits=0;
    function walk(n){
      if(++visits>8000||text.length>limit)return;
      if(n.nodeType===3){text+=n.data.slice(0,limit+1);return;}
      if(n.nodeType!==1||n.matches(skip))return;
      if(n.localName==='br'){text+='\n';return;}
      const style=getComputedStyle(n);
      if(style.visibility!=='visible'||style.display==='none'||style.opacity==='0'||style.contentVisibility==='hidden'||
         style.clipPath!=='none'||style.clip!=='auto'||/^rgba\(.*,\s*0\)$/.test(style.webkitTextFillColor))return;
      const block=/^(block|list-item|grid|flex|table-row)$/.test(style.display);
      if(block&&text&&!text.endsWith('\n'))text+='\n';
      for(const child of n.childNodes){walk(child);if(text.length>limit||visits>8000)break;}
      if(block&&!text.endsWith('\n'))text+='\n';
    }
    walk(parts[0]||node);
    return text.length>limit||visits>8000?'':text.trim();
  }
  if(op==='poll'){
    if(!state.sent||state.edited||inputs.length>1)return false;
    if(input&&value()!==''){
      // Some controlled editors clear only after the server acknowledges.
      // Never send again or tolerate a new draft in place of the sent text.
      return !state.echo&&state.input===input&&value()===state.inserted?{waiting:true}:false;
    }
    const fresh=records.filter(n=>!state.old.has(n)&&visible(n));
    if(!fresh.length)return state.echo?false:{waiting:true};
    const [echo,answer]=fresh;
    if(fresh.length>2||records.filter(visible).at(-1)!==fresh.at(-1)||!isUser(echo)||isBot(echo)||
       normalize(body(echo,26000))!==state.text)return false;
    // UI frameworks can replace a provisional echo or a streaming response.
    // Require the same unique exact echo on every read, never an old node.
    state.echo=true;
    if(!answer)return state.answer?false:{echo:true};
    if(deep&&answer.matches('.ds-message')&&!answer.matches(user)&&!answer.querySelector('.ds-markdown')&&
       (streaming||!body(answer,4500)))return {echo:true};
    if(aliceTurn(answer)&&!isUser(answer)&&!isBot(answer)&&!body(answer,4500))return {echo:true};
    if(!isBot(answer)||isUser(answer))return false;
    if(snapshot)return {echo:true};
    if(alice&&(answer.matches('[data-response-error-type]')||answer.querySelector('[data-response-error-type]')))return false;
    state.answer=true;
    if(!input||!enabled(input)||streaming||answer.closest('[aria-busy=true]')||answer.querySelector('[aria-busy=true]'))return {echo:true};
    const raw=body(answer,readable?24000:4500);
    if(!raw)return {echo:true};
    if(readable)return raw.length<=24000?{echo:true,reply:raw}:false;
    // DeepSeek may show a language line above a single fenced object.
    // Only accept the entire body, never a JSON fragment from surrounding prose.
    const json=raw.replace(/^json\s*\n\s*(?=\{)/i,deep?'':'$&').replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i,'$1');
    let data;
    try{data=JSON.parse(json);}catch{return {echo:true,malformed:raw.length};}
    if(json.length>4000||data?.mouse!==token||typeof data.action!=='string')return {echo:true,malformed:raw.length};
    return {echo:true,json};
  }
  if(!input||!enabled(input)||!hit(input)||streaming||getComputedStyle(input).webkitTextSecurity!=='none'||
     /passw|passcode|one-time|token|payment|otp|pin[-_ ]?code|secret|парол/i.test(
        ['name','autocomplete','aria-label','placeholder','id'].map(k=>input.getAttribute(k)||'').join(' ')))return false;
  const form=input.closest('form');
  if(input.form&&input.form!==form||form&&(form.target&&form.target!=='_self'||new URL(form.action).origin!==location.origin))return false;
  let box=aliceInput||form||input.closest('[data-testid=composer],[data-composer],.chat-input-container,#chat-input-container,input-area-v2,input-area,fieldset');
  if(google){
    box=box||input.closest('[role=search]');
    for(let p=input.parentElement,i=0;!box&&p&&p!==document.body&&i<5;p=p.parentElement,i++){
      if(p.querySelector('button,[role=button]'))box=p;
    }
    if(!box||box.matches('body,main,[role=main]')||box.querySelector('img,canvas,video,[role=progressbar],[data-uploading=true]')||
        [...box.querySelectorAll('textarea,[contenteditable]:not([contenteditable=false])')].some(n=>n!==input&&!n.parentElement?.isContentEditable))return false;
  }
  box=box||input.parentElement;
  if([...document.querySelectorAll('input[type=file]')].some(n=>n.files?.length)||
    find('[data-testid=attachment],[data-testid*=attachment-preview],[data-testid*=attachment-pill],[data-testid*=attachment-chip],.ds-file-card,[data-testid*=remove-file],[data-testid*=remove-attachment],[aria-label^="Remove file" i],[aria-label^="Удалить файл" i],.StandaloneRichInput-Attachments')
      .some(n=>!n.closest(turns)&&!(n.matches('[data-testid=attachment]')&&n.closest('button,[role=button]'))))return {draft:true};
  const send=find('button,[role=button]').filter(n=>box.contains(n)&&!n.closest(turns)&&
    (n.matches('[data-testid=send-button],[data-testid=send-message],.send-button')||
     /^(send|send message|send prompt|отправить|отправить сообщение|отправить запрос|发送)(\s*\([^()]{1,32}\))?$/iu.test((n.getAttribute('aria-label')||n.title||n.textContent).trim())));
  if(send.length>1)return false;
  if(op==='prepare'){
    if(value()!=='')return {draft:true};
    if(!aliceInput&&!google&&(!records.some(isUser)||!records.some(isBot))&&
       !input.matches('#prompt-textarea,#chat-input,.ProseMirror,.ql-editor,[data-testid=chat-input],textarea[placeholder*="DeepSeek" i]'))return false;
    // Refuse an unsupported custom site's editor before writing any text.
    if(!deep&&!aliceInput&&!google&&!send.length&&!input.matches('#prompt-textarea,.ProseMirror,.ql-editor,[data-testid=chat-input]'))return false;
    input.focus({preventScroll:true});
    if(input.isContentEditable){
      const r=document.createRange(),selection=document.getSelection();
      r.selectNodeContents(input);r.collapse(false);selection.removeAllRanges();selection.addRange(r);
    }
    if(!current()||document.activeElement!==input||!hit(input)||value()!==''||
       !document.execCommand('insertText',false,prompt)||!current())return false;
    const inserted=value();
    const paragraphs=s=>s.replace(/\n+/g,'\n').replace(/\n$/,'');
    if(inserted!==prompt&&(!input.isContentEditable||!inserted||paragraphs(inserted)!==paragraphs(prompt)))return false;
    state?.release();
    const draft=globalThis[key]={token,doc:document,input,box,inserted,tip:records.at(-1),edited:false};
    const edit=e=>{
      if(!draft.sent||e.isTrusted)draft.edited=true;
    };
    const timer=setTimeout(()=>draft.release(),121000);
    draft.release=()=>{
      clearTimeout(timer);
      input.removeEventListener('input',edit,true);
      input.removeEventListener('beforeinput',edit,true);
      if(globalThis[key]===draft)delete globalThis[key];
    };
    input.addEventListener('input',edit,true);
    input.addEventListener('beforeinput',edit,true);
    return true;
  }
  const button=send[0];
  if(op!=='send'||state.sent||state.input!==input||state.box!==box||document.activeElement!==input||
     state.tip!==records.at(-1)||!current())return false;
  if(state.edited||value()!==state.inserted)return {draft:true};
  if(button&&(button.form&&button.form!==form||google&&form&&button.type==='submit'||
    button.closest('a[href],[formaction],[formtarget]')))return false;
  if(button?!enabled(button)||!hit(button):!deep)return {pending:true};
  state.sent=true;
  state.old=new WeakSet(records);
  state.text=normalize(prompt);
  // Observe trusted user edits during generation, while allowing the site to
  // clear the sent message. A missing result never triggers another send.
  if(button)button.click();
  else input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true,composed:true}));
  return true;
}

// Keep credentials out of prompts, page errors, and replies. This supplements
// the reader's output filtering. It cannot make arbitrary private text public.
function sensitive(value){
  return /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]|\b(?:bearer\s+[^\s]+|sk-[\w-]{16,})|(?:api[_ -]?key|(?:access|refresh)[_ -]?token|password|secret|passwd|otp|пароль|токен)\s*["']?\s*[:=]\s*["']?[^\s"'\],}]+|(?:код (?:входа|доступа|подключения|подтверждения)|pairing code|verification code)\s*(?:Mouse\s+)?[:=—–-]?\s*\d{4,8}\b|https?:\/\/[^\s/]+:[^\s/]+@|(?:^|\D)(?:\d[ -]?){13,19}(?!\d)/iu.test(value);
}

// Native code owns the protocol. Snapshot confirms only an echo, readable
// returns the complete reply for native validation. Retain strict JSON mode
// for callers requiring a token-bound, structured response.
async function exchange({wc,url,prompt,token,signal,valid,snapshot=false,readable=false}){
  let owner,entered=false;
  try{
    const receiver=new URL(url),google=googleAI(receiver);
    if(typeof url!=='string'||!eligibleReceiver(receiver)||googleSearchHost(receiver)&&!google||typeof valid!=='function'||
      typeof readable!=='boolean'||typeof snapshot!=='boolean'||readable&&snapshot||
      typeof token!=='string'||!/^[a-f0-9]{16,128}$/i.test(token)||
      typeof prompt!=='string'||prompt.length>24000||(!snapshot&&!prompt.includes(token))||sensitive(snapshot?prompt:prompt.replaceAll(token,'')))fail(BLOCKED);
    const frame=wc.mainFrame,end=Date.now()+120000;
    const alive=()=>!signal?.aborted&&Date.now()<end&&valid()&&!wc.isDestroyed()&&!wc.isLoadingMainFrame()&&
      wc.mainFrame===frame&&frame&&!frame.detached&&wc.getURL()===url;
    if(!alive())fail(STOP);
    owner=owners.get(wc)||{tokens:new Set()};
    if(owner.running)fail(BUSY);
    if(owner.tokens.has(token))fail(UNKNOWN);
    owners.set(wc,owner);owner.running=true;entered=true;
    owner.tokens.add(token);
    if(owner.tokens.size>512)owner.tokens.delete(owner.tokens.values().next().value);
    // Large rich-text insertions can take longer than an ordinary status
    // probe. Only budget extra time for draft construction, never dispatch.
    const budget=op=>op==='prepare'&&prompt.length>=5000?6000:1200;
    const codeFor=op=>'('+turn.toString()+')('+JSON.stringify({
      op,url,token,google,snapshot,readable,until:Math.min(end,Date.now()+budget(op)),prompt:op==='prepare'||op==='send'?prompt:undefined
    }).replace(/</g,'\\u003c')+')';
    const step=async op=>{
      if(!alive())fail(STOP);
      let timer,abort;
      try{
        const interrupted=new Promise(resolve=>{
          timer=setTimeout(()=>resolve(null),budget(op)+400);
          abort=()=>resolve(null);signal?.addEventListener('abort',abort,{once:true});
        });
        const call=wc.executeJavaScriptInIsolatedWorld(WORLD,[{code:codeFor(op)}],false);
        const result=await Promise.race([call,interrupted]);
        if(!alive())fail(STOP);
        return result;
      }finally{
        clearTimeout(timer);signal?.removeEventListener('abort',abort);
      }
    };
    try{
      const ready=await step('prepare');
      if(ready?.draft)fail(DRAFT);
      if(ready==null)fail(TIMEOUT);
      if(ready!==true)fail(EDITOR);
      // Alice and ChatGPT replace a voice control with a send button on
      // input. Retry readiness only, never a click or an uncertain result.
      for(let i=0;;i++){
        await sleep(i?120:220,undefined,{signal});
        const sent=await step('send');
        if(sent===true)break;
        if(sent?.draft)fail(DRAFT);
        if(sent?.pending&&i<10)continue;
        fail(sent===false||sent?.pending?NO_SEND:UNKNOWN);
      }
      let last='',stable=0,bad=0,partial=0,echo=false;
      for(let i=0;alive();i++){
        await sleep(350,undefined,{signal});
        const item=await step('poll');
        if(!item)fail(echo?REPLY:UNKNOWN);
        if(!item.echo){
          if(echo||i>=26)fail(UNKNOWN);
          continue;
        }
        // Snapshot mode checks only the exact, fresh owner echo. No answer
        // can trigger any command or produce an automatic second message.
        if(snapshot)return true;
        echo=true;
        // A growing partial reply without an explicit streaming marker is
        // still in progress. Do not mistake it for a finished invalid reply.
        if(item.malformed&&partial===item.malformed){
          if(++bad>=10)fail(REPLY);
        }else bad=0;
        partial=item.malformed||0;
        const field=readable?'reply':'json';
        if(!item[field]||item[field]!==last){last=item[field]||'';stable=0;continue;}
        if(++stable<(readable?6:4))continue;
        const final=await step('poll');
        if(!final?.echo||final[field]!==last||typeof last!=='string'||last.length>(readable?24000:4000)||sensitive(last.replaceAll(token,'')))fail(REPLY);
        if(readable)return last;
        const data=JSON.parse(last);
        if(data?.mouse!==token||typeof data.action!=='string'||!data.action)fail(REPLY);
        return last;
      }
      fail(STOP);
    }finally{
      // Drop isolated references only. No more page reads on revocation.
      if(alive())await step('release');
    }
  }catch(error){
    if(error instanceof ChatError)throw error;
    fail(signal?.aborted?STOP:UNKNOWN);
  }finally{if(entered)owner.running=false;}
}
module.exports={exchange};
