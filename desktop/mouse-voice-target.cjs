'use strict';

// Native caller owns the live window, orchestration deny list, session and
// microphone. registeredOrigin, when present, must come from its AI registry.
// A page receives neither a bridge nor a new grant. 'ok' for an AI action
// means dispatched once, never a claim that recording or a response began.
const {randomUUID,createHash}=require('node:crypto');
const {setTimeout:sleep}=require('node:timers/promises');
const {eligibleReceiver}=require('./mouse-home-web.cjs');
const {thread,unsafe}=require('./mouse-home-dialogue.cjs');
const WORLD=1495;
const GREETING='Я дома. Поздоровайся и спроси, чем помочь.';
const REQUEST_CODE='@Mouse дай код подключения';
const CHANGED='Окно изменилось или команда отменена.';
const MESSAGES={
  activate:'Откройте поддерживаемый чат с пустым полем без вложений.',
  voice:'Не удалось однозначно найти кнопку начала голосового режима или диктовки.',
  endVoice:'Команды Mouse доступны. Не удалось однозначно найти кнопку завершения голосового чата.',
  requestCode:'Откройте беседу ChatGPT с пустым полем без вложений.',
  media:'Проверьте окно с музыкой или видео. Если воспроизведение ещё не началось, запустите его на сайте.',
  copy:'Выделите обычный текст или откройте один блок кода в последнем ответе ИИ.',
  paste:'Сначала скопируйте текст голосовой командой и поставьте курсор в обычное поле.'
};
const starting=new Map([
  ['chatgpt.com',/^\/(?:g\/[\w-]+\/?)?$/],['chat.deepseek.com',/^\/(?:a\/chat\/?)?$/],
  ['claude.ai',/^\/(?:new\/?)?$/],['gemini.google.com',/^\/(?:u\/\d+\/)?(?:app\/?)?$/],
  ['alice.yandex.ru',/^\/(?:chat\/?)?$/],['alisa.yandex.ru',/^\/(?:chat\/?)?$/],
  ['grok.com',/^\/(?:c\/[\w-]+\/?)?$/],['copilot.microsoft.com',/^\/(?:chats\/[\w-]+\/?)?$/]
]);
function chatKind(url,registeredOrigin){
  const start=starting.get(url.hostname);
  if(start)return start.test(url.pathname)||thread(url.href)?'known':'';
  return registeredOrigin===url.origin?'registered':'';
}
const busy=new WeakSet();
// Never keep the text or read arbitrary clipboard contents into a page.
// The native caller supplies Electron clipboard explicitly. Invalidate the
// ticket on new copy, successful use, suspend, lock or session termination.
let epoch=0,ticket;
function resetClipboard(){ticket=undefined;epoch++;}
function digest(text){return createHash('sha256').update(text).digest('hex');}
function safeText(s){
  return typeof s==='string'&&s.length<=16384&&!unsafe(s.replace(/[\r\n\t]/g,' '))&&
    !/[\p{Cf}\u2028\u2029]|^\s*(?:\d[\s-]*){4,8}$|\b(?:javascript|vbscript|data|file)\s*:|https?:\/\/[^\s/]+:[^\s/]+@/iu.test(s)&&
    !(/\d{4,8}/.test(s)&&/код|вход|подтвержд|парол|verification|login|passcode|otp|\bpin\b|security code/iu.test(s))&&
    !/-----BEGIN [^-]*PRIVATE KEY|[\w+/=-]{32,}|(?:passw(?:or)?d|passcode|api[_ -]?key|token|secret|пароль|токен|код подтверждения|otp|pin|cvv|cvc|authorization|cookie|ключ API)["']?\s*[:= ]\s*[^\s]|\b(?:gh[pousr]_|sk-|AKIA|xox[baprs]-|eyJ)[\w.-]{8,}/iu.test(s);
}

// Main frame only, isolated world. No returned HTML, draft or error detail.
function pageAction({op,url,until,kind,token,text,operation,origin}){
  const current=()=>window===top&&location.href===url&&Date.now()<until&&document.body&&
    document.visibilityState==='visible'&&document.designMode!=='on'&&document.contentType==='text/html'&&
    !document.querySelector('input[type=password i],[autocomplete*=password i],[autocomplete*=one-time i],[autocomplete*="cc-" i]');
  if(!current())return false;
  const visible=n=>!!n&&n.isConnected&&n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
    !!n.getClientRects().length&&!n.closest('dialog,[role=dialog],[hidden],[inert],[aria-hidden=true i]');
  function hit(n){
    if(!visible(n))return false;
    const r=n.getBoundingClientRect(),l=Math.max(0,r.left),t=Math.max(0,r.top),
      w=Math.min(innerWidth,r.right)-l,h=Math.min(innerHeight,r.bottom)-t;
    return w>=3&&h>=3&&n.contains(document.elementFromPoint(l+w/2,t+h/2));
  }
  const find=q=>[...document.querySelectorAll(q)].filter(visible);
  const editable=n=>n&&(n.localName==='textarea'||n.localName==='input'&&['text','search'].includes(n.type)||
    n.hasAttribute('contenteditable')&&n.isContentEditable&&!n.parentElement?.isContentEditable);
  const enabled=n=>n&&!n.closest(':disabled,[disabled],[readonly],[aria-disabled=true i],[aria-readonly=true i],a[href],[formtarget],[formaction]');
  const sensitive=/passw|passcode|passkey|(?:^|[^a-z])(?:pin|otp|mfa|2fa|cvv|cvc|ssn|iban|cc|card|pay|code|auth|login|key)(?=$|[^a-z])|one[-_ ]?time|verif|security|two[-_ ]?factor|token|secret|payment|checkout|billing|credit.?card|card.?(?:number|holder)|sign.?in|парол|пин|код|плат[её]ж|оплат|кошел[её]к|банковск|номер карты|авторизац|подтвержд|войти/i;
  const references=n=>(n.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent||'');
  const meta=n=>['id','name','autocomplete','placeholder','aria-label','title','action','data-testid'].map(k=>n.getAttribute(k)||'').join(' ');
  if(op==='endVoice'){
    if(location.origin!=='https://chatgpt.com'||kind!=='known')return false;
    // Voice can occupy a dialog. Only its explicit, uniquely named end
    // control is allowed here; generic Close/Stop/Send controls never match.
    const names=n=>[n.getAttribute('aria-label'),n.title,n.innerText,...references(n)].map(s=>(s||'').replace(/\s+/g,' ').trim()).filter(s=>/\p{L}/u.test(s));
    const end=/^(?:end voice (?:chat|conversation)|exit voice mode|close voice (?:chat|mode)|(?:завершить|закончить) голосовой (?:чат|разговор|режим)|выйти из голосового режима)$/iu;
    const choices=[...document.querySelectorAll('button')].filter(n=>n.isConnected&&n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
      n.getClientRects().length&&!n.closest('[hidden],[inert],[aria-hidden=true],aside,nav')&&names(n).length&&names(n).every(s=>end.test(s)));
    const button=choices[0];if(choices.length!==1||!enabled(button)||button.form||button.isContentEditable||button.querySelector('input,textarea,select,a[href]'))return false;
    const r=button.getBoundingClientRect(),x=Math.max(0,r.left)+(Math.min(innerWidth,r.right)-Math.max(0,r.left))/2,y=Math.max(0,r.top)+(Math.min(innerHeight,r.bottom)-Math.max(0,r.top))/2;
    if(r.width<3||r.height<3||!button.contains(document.elementFromPoint(x,y))||!current())return false;
    button.click();return true;
  }
  if(op==='media'){
    if(origin!==undefined&&location.origin!==origin)return false;
    // Never control a live call or guess between simultaneous players.
    const vkMusic=origin==='https://vk.com'&&operation==='play';
    const players=[...document.querySelectorAll(vkMusic?'audio':'audio,video')].filter(n=>
      !n.srcObject&&!n.error&&(n.currentSrc||n.getAttribute('src')||n.querySelector('source[src]')));
    const active=players.filter(n=>!n.paused&&!n.ended);
    if(active.length>1||!current())return false;
    const player=active[0]||(players.length===1&&players[0]);
    if(!player){
      // VK sometimes creates its audio element only after the player is started.
      if(!vkMusic||active.length)return false;
      const musicPage=/^\/(?:music|audio|audios-?\d+)(?:\/|$)/.test(location.pathname);
      const controls=find('button,[role=button]');
      const primary=controls.filter(b=>b.closest('.top_audio_player,.audio_page_player,[data-testid="audio_player"]'));
      const choices=(primary.length?primary:musicPage?controls:[]).filter(b=>{
        const names=[b.getAttribute('aria-label'),b.title,b.innerText,...references(b)]
          .map(s=>(s||'').trim()).filter(s=>/\p{L}/u.test(s));
        return names.length&&names.every(s=>/^(?:воспроизвести|слушать|включить музыку|play|play music)$/iu.test(s));
      });
      const b=choices[0];
      if(choices.length!==1||!hit(b)||!enabled(b)||b.form||b.isContentEditable||
         b.closest('form,[form],[role=form],label,[aria-pressed=true],[aria-busy=true],[data-state=playing]')||
         !b.matches('button,div[role=button],span[role=button]')||b.matches('[popovertarget],[commandfor]')||
         b.querySelector('a[href],input,button,select,textarea')||/submit|send|pause|stop|payment/i.test(meta(b))||!current())return false;
      b.click();return 'requested';
    }
    switch(operation){
      case 'pause':player.pause();return player.paused;
      case 'play':return active.length===1||player.play().then(()=>current()&&!player.paused,()=>false);
      case 'mute':case 'unmute':player.muted=operation==='mute';return player.muted===(operation==='mute');
      case 'louder':case 'quieter':{
        const next=Math.max(0,Math.min(1,player.volume+(operation==='louder'?0.1:-0.1)));
        player.volume=next;return player.volume===next;
      }
      default:return false;
    }
  }
  function ordinary(n){
    if(!editable(n)||!hit(n)||!enabled(n)||
      n.matches('[inputmode=numeric i],[inputmode=decimal i],[inputmode=tel i],[autocomplete*=username i],[autocomplete*=webauthn i],[autocomplete*=transaction i]'))return false;
    const form=n.form||n.closest('form,[role=form]');
    if(form&&(form.target&&form.target!=='_self'||form.action&&new URL(form.action).origin!==location.origin||
      form.querySelector('input[type=tel],input[type=number]')||sensitive.test(meta(form))))return false;
    const labels=Array.from(n.labels||[],l=>l.textContent);
    if(sensitive.test([meta(n).replace(/([a-z])([A-Z])/g,'$1 $2'),...references(n),...labels].join(' ')))return false;
    for(let p=n;p;p=p.parentElement){
      const style=getComputedStyle(p);
      if(style.webkitTextSecurity!=='none'||Number(style.opacity)<0.1)return false;
    }
    return true;
  }
  const deep=location.hostname==='chat.deepseek.com';
  const user='[data-message-author-role=user],[data-role=user],[data-author=user],[data-testid=user-message],user-query,.user-message,.message.user';
  const bot='[data-message-author-role=assistant],[data-role=assistant],[data-author=assistant],[data-testid=assistant-message],model-response,.font-claude-response,.assistant-message,.message.assistant';
  const turns=user+','+bot+(deep?',.ds-message,.ds-markdown':'');
  const skip='aside,nav,header,[role=navigation],button,[role=button],form,textarea,[contenteditable],.ds-think-content,.ds-thought-chain,.thinking,.reasoning,[data-testid*=thinking i],[data-testid*=reasoning i]';
  const records=find(turns).filter(n=>!n.parentElement?.closest(turns)&&!n.closest(skip));
  const tip=records.at(-1),assistant=n=>n&&!n.matches(user)&&(n.matches(bot)||deep&&(n.matches('.ds-markdown')||n.querySelector('.ds-markdown')));
  const verified=kind==='known'||kind==='registered'&&records.some(assistant)&&records.some(n=>n.matches(user));
  const generating=find('[data-testid*=stop-button],[data-testid*=stop-generating],#stop-button,.stop-button,[aria-label="Stop" i],[aria-label^="Stop generating" i],[aria-label^="Останов" i],.result-streaming,[data-is-streaming=true],[data-streaming=true],.ds-typing,[aria-busy=true] .ds-markdown,.ds-markdown[aria-busy=true]').length||
    tip?.closest('[aria-busy=true]')||tip?.querySelector('[aria-busy=true]');
  const active=document.activeElement,selection=document.getSelection();
  if(op==='copy'){
    if(active?.matches('input,textarea,[contenteditable]')){
      if(!ordinary(active))return false;
      if(!active.isContentEditable){
        const {selectionStart:a,selectionEnd:b}=active;
        if(b>a)return b-a<=16384&&active.value.slice(a,b);
      }
    }
    if(selection&&!selection.isCollapsed){
      if(selection.rangeCount!==1)return false;
      const range=selection.getRangeAt(0),root=range.commonAncestorContainer;
      const box=root.nodeType===1?root:root.parentElement;
      if(!hit(box)||box.closest('form,label,input,textarea,[contenteditable],[role=textbox]')||
        box.querySelector('input,textarea,[contenteditable],[role=textbox]')||!range.getClientRects().length)return false;
      const value=selection.toString();
      return value.length<=16384&&value;
    }
    if(!verified||!assistant(tip)||generating)return false;
    const blocks=[...tip.querySelectorAll('pre')].filter(n=>visible(n)&&!n.closest(skip));
    if(blocks.length!==1||!hit(blocks[0]))return false;
    const codes=blocks[0].querySelectorAll('code');
    const source=codes[0]||blocks[0];
    if(codes.length>1||!visible(source)||source.querySelector('button,[role=button],input,textarea,[contenteditable],[hidden],[aria-hidden=true]'))return false;
    const parts=source.querySelectorAll('*');
    if(parts.length>4000||[...parts].some(n=>!visible(n)||getComputedStyle(n).webkitTextSecurity!=='none'))return false;
    const value=source.innerText;
    return value.length<=16384&&value;
  }
  if(op==='paste'){
    if(!document.hasFocus()||!ordinary(active))return false;
    if(active.isContentEditable){
      if(!selection?.isCollapsed||!selection.rangeCount||!active.contains(selection.anchorNode))return false;
    }else if(active.selectionStart!==active.selectionEnd||active.maxLength>=0&&active.value.length+text.length>active.maxLength||
      active.localName==='input'&&/[\n\r]/.test(text))return false;
    return current()&&document.activeElement===active&&document.execCommand('insertText',false,text);
  }
  if(op==='ready'&&generating)return 'busy';
  if(!verified||generating)return false;
  const editors=find('textarea,[contenteditable=true],[contenteditable=""],[contenteditable=plaintext-only]')
    .filter(n=>!n.parentElement?.isContentEditable&&!n.closest('aside,nav,[role=search],[role=searchbox],'+turns));
  const input=editors.length===1&&editors[0];
  if(!ordinary(input)||!input.matches('#prompt-textarea,#chat-input,.ProseMirror,.ql-editor,[data-testid=chat-input],textarea[placeholder*="DeepSeek" i]'))return false;
  const form=input.closest('form'),box=form||input.closest('[data-testid=composer],[data-composer],.chat-input-container,#chat-input-container,input-area-v2,input-area,fieldset')||input.parentElement;
  if(input.form&&input.form!==form)return false;
  const attachments='[data-testid=attachment],[data-testid*=attachment-preview],[data-testid*=attachment-pill],[data-testid*=attachment-chip],.ds-file-card,[data-testid*=remove-file],[aria-label^="Remove file" i],[aria-label^="Удалить файл" i]';
  function clear(){
    return !input.querySelector('img,video,svg,[contenteditable=false],iframe,input,canvas')&&
      ![...document.querySelectorAll('input[type=file]')].some(n=>n.files?.length)&&
      ![...document.querySelectorAll(attachments)].some(n=>!n.closest(turns)&&!n.matches('button[data-testid=attachment]'))&&
      !box.querySelector('[aria-busy=true],[data-uploading=true]');
  }
  const value=()=>input.isContentEditable?input.textContent:input.value;
  if(!clear())return op==='ready'?'draft':false;
  if(op==='ready')return value()===''?'ready':'draft';
  const buttons=find('button,[role=button]').filter(n=>box.contains(n)&&!n.closest(turns+',aside,nav,[contenteditable]'));
  const labels=n=>[n.getAttribute('aria-label'),n.title,n.innerText,...references(n)]
    .map(s=>(s||'').replace(/\s+/g,' ').trim()).filter(s=>/\p{L}/u.test(s));
  const actionable=n=>enabled(n)&&hit(n)&&(!n.form||n.form===form)&&!n.querySelector('input,textarea,select,a[href]');
  if(op==='voice'){
    if(value()!=='')return false;
    const mode=/^(?:start voice(?: (?:mode|chat|conversation))?|use voice mode|voice mode|начать голосовой (?:чат|разговор|режим)|(?:включить|запустить|использовать) голосовой режим|голосовой режим)$/iu;
    const dictate=/^(?:start dictation|dictate|voice input|start voice input|диктовать|начать диктовку|голосовой ввод|начать голосовой ввод)$/iu;
    const matches=re=>buttons.filter(n=>{const names=labels(n);return names.length&&names.every(s=>re.test(s));});
    // A dedicated conversation start beats a separate one-shot dictate action.
    const preferred=matches(mode),choices=preferred.length?preferred:matches(dictate);
    const b=choices[0];
    if(choices.length!==1||!actionable(b)||b.form&&b.type!=='button'||
      b.matches('[aria-pressed]:not([aria-pressed=false]),[aria-checked]:not([aria-checked=false]),[aria-expanded=true],[aria-busy=true],[data-state=on],[data-state=active],[data-recording=true]')||
      /stop|end-voice|cancel|send|pause|recording|submit/i.test(meta(b)))return false;
    if(!current())return false;
    b.click();return true;
  }
  const send=buttons.filter(n=>{
    const names=labels(n);
    return names.length?names.every(s=>/^(?:send|send message|send prompt|отправить|отправить сообщение|отправить запрос|发送)(?:\s*\((?:enter|ввод|return)\))?$/iu.test(s)):
      n.matches('[data-testid=send-button],[data-testid=send-message],.send-button');
  });
  if(send.length>1)return false;
  const key=Symbol.for('Mouse.voice.target'),state=globalThis[key];
  if(op==='prepare'){
    if(value()!=='')return false;
    input.focus({preventScroll:true});
    if(input.isContentEditable){
      const r=document.createRange();
      r.selectNodeContents(input);r.collapse(false);selection.removeAllRanges();selection.addRange(r);
    }
    if(!current()||document.activeElement!==input||!ordinary(input)||value()!==''||!clear()||
       !document.execCommand('insertText',false,text)||value()!==text)return false;
    state?.release();
    const draft=globalThis[key]={token,doc:document,input,tip,box,edited:false};
    const edit=()=>{draft.edited=true;};
    const timer=setTimeout(()=>draft.release(),4000);
    draft.release=()=>{
      clearTimeout(timer);
      for(const ev of ['input','beforeinput','blur'])input.removeEventListener(ev,edit,true);
      if(globalThis[key]===draft)delete globalThis[key];
    };
    for(const ev of ['input','beforeinput','blur'])input.addEventListener(ev,edit,true);
    return true;
  }
  const b=send[0];
  if(op!=='send'||state?.token!==token||state.doc!==document||state.edited||state.input!==input||
    state.box!==box||state.tip!==tip||document.activeElement!==input||value()!==text||
    (b?!actionable(b):!deep)||!current())return false;
  state.release();
  if(b)b.click();
  else input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true,composed:true}));
  return true;
}

async function run(action,{wc,valid,signal,clipboard,registeredOrigin,operation,origin}={}){
  let dispatched=false;
  const fail=(message=MESSAGES[action])=>({ok:false,message,...(action==='voice'?{handedOff:dispatched}:{})});
  if(!wc||busy.has(wc))return fail(CHANGED);
  busy.add(wc);
  if(action==='copy')resetClipboard();
  const version=epoch;
  try{
    const frame=wc.mainFrame,url=wc.getURL(),u=new URL(url),token=randomUUID();
    const alive=()=>!signal?.aborted&&valid()===true&&!wc.isDestroyed()&&!wc.isLoadingMainFrame()&&
      wc.mainFrame===frame&&!frame.detached&&wc.getURL()===url&&(!['copy','paste'].includes(action)||version===epoch);
    if(!alive()||u.port||u.username||u.password||!eligibleReceiver(u)||
       /(?:^|[^\p{L}])(?:auth|oauth2?|otp|2fa|mfa|login|sign.?in|register|password|token|credentials|security|account|wallet|checkout|payment|pay|billing|card|bank|verify|pin|code|пароль|оплат\p{L}*|авторизац\p{L}*)(?=$|[^\p{L}])/iu.test(decodeURIComponent(u.host+u.pathname+u.search+u.hash)))return fail();
    if(action==='media'&&((origin!==undefined&&origin!==u.origin)||
       !['play','pause','louder','quieter','mute','unmute'].includes(operation)))return fail();
    const kind=chatKind(u,registeredOrigin);
    if(['activate','voice','requestCode','endVoice','ready'].includes(action)&&!kind)return fail();
    if(['requestCode','endVoice'].includes(action)&&u.origin!=='https://chatgpt.com')return fail();
    if(action==='requestCode'&&!thread(u.href))return fail();
    async function step(op,text){
      if(!alive())return false;
      const args=JSON.stringify({op,url,until:Date.now()+1100,kind,token,text,...(op==='media'?{operation,origin}:{})}).replace(/</g,'\\u003c');
      const code='('+pageAction.toString()+')('+args+')';
      let timer,abort;
      try{
        const timeout=new Promise((_,reject)=>{
          abort=()=>reject(Error());
          timer=setTimeout(abort,1300);
          signal?.addEventListener('abort',abort,{once:true});
        });
        if(op==='voice'||op==='send'||op==='endVoice')dispatched=true;
        return await Promise.race([wc.executeJavaScriptInIsolatedWorld(WORLD,[{code}],false),timeout]);
      }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
    }
    if(action==='ready'){
      const result=await step('ready');if(!alive())return fail(CHANGED);
      return result==='ready'?{ok:true}:{ok:false,reason:['busy','draft'].includes(result)?result:'unavailable'};
    }else if(action==='media'){
      const result=await step('media');
      if(!alive())return fail(CHANGED);
      if(result==='requested')return {ok:true,message:'Кнопка воспроизведения ВК нажата. Запуск музыки не подтверждён.'};
      if(result!==true)return fail();
      return {ok:true,message:''};
    }else if(action==='copy'){
      if(!clipboard)return fail();
      const data=await step('copy');
      if(!alive()||!safeText(data))return fail();
      clipboard.writeText(data);
      if(!alive()||clipboard.readText()!==data)return fail();
      ticket={clipboard,hash:digest(data),expires:Date.now()+120000};
    }else if(action==='paste'){
      if(!clipboard||ticket?.clipboard!==clipboard||Date.now()>=ticket.expires)return fail();
      const data=clipboard.readText();
      if(!safeText(data)||ticket.hash!==digest(data)){resetClipboard();return fail();}
      ticket=undefined;
      if(await step('paste',data)!==true)return fail();
    }else if(action==='endVoice'){
      if(await step('endVoice')!==true)return fail();
    }else if(action==='activate'||action==='requestCode'){
      const message=action==='requestCode'?REQUEST_CODE:GREETING;
      if(await step('prepare',message)!==true)return fail();
      await sleep(180,undefined,{signal});
      if(!alive()||await step('send',message)!==true)return fail('Проверьте черновик. Отправка не подтверждена.');
    }else if(await step('voice')!==true){
      dispatched=false;return fail();
    }
    return {ok:true,...(action==='voice'?{handedOff:true}:{})};
  }catch{
    return fail(dispatched?'Проверьте чат перед повторной командой.':CHANGED);
  }finally{busy.delete(wc);}
}
module.exports={activate:o=>run('activate',o),voice:o=>run('voice',o),
  requestCode:o=>run('requestCode',o),endVoice:o=>run('endVoice',o),ready:o=>run('ready',o),
  copy:o=>run('copy',o),paste:o=>run('paste',o),media:o=>run('media',o),resetClipboard};
