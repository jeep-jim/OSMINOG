'use strict';

// Runs inside the controls isolated world. The main process still owns the
// window grant and approval. Only a concrete visible composer is bound here;
// page text, selectors and DOM nodes never become executable tool arguments.
function composerAdapter({visible,blocked,protectedField,telegram}) {
  const key='__mouseComposer94',receiptKey='__mouseComposerReceipt94';
  // Keep the AI hosts aligned with mouse-home-reader's CHATS surface list.
  const known=/^(?:chatgpt\.com|chat\.openai\.com|chat\.deepseek\.com|claude\.ai|gemini\.google\.com|chat\.qwen\.ai|chat\.qwenlm\.ai|copilot\.microsoft\.com|chat\.mistral\.ai|grok\.com|(?:www\.)?perplexity\.ai|(?:alice|alisa)\.yandex\.(?:ru|com)|web\.telegram\.org|web\.whatsapp\.com|(?:www\.|m\.)?(?:vk\.com|vk\.ru|instagram\.com|facebook\.com|messenger\.com)|web\.vk\.me|(?:web\.)?max\.ru|(?:canary\.|ptb\.)?discord\.com|app\.element\.io)$/i.test(location.hostname);
  const fields='textarea,[contenteditable]:not([contenteditable=false i])';
  const composerBox='form,[data-testid="composer-container"],#composer-background,[data-composer],[data-testid=composer],#chat-input-container,.chat-input-container,.chat-input,.Composer,.composer,[data-testid=conversation-compose-box]';
  const chipSelector='[data-attachment],[data-file-id],[data-testid=attachment],[data-testid*=attachment-pill],[data-testid*=attachment-preview],[data-testid*=attachment-chip],.ds-file-card,.attachment-preview,.attachment-chip';
  const removeSelector='[data-testid*=remove-file],[data-testid*=remove-attachment],[data-testid*=remove-image],[aria-label^="Remove file" i],[aria-label^="Remove image" i],[aria-label^="Remove attachment" i],[aria-label^="Удалить файл" i],[aria-label^="Удалить изображение" i],[aria-label^="Удалить вложение" i]';
  const buttons='button,[role=button i]';
  const transcript='article,[data-message-author-role],[data-testid^=conversation-turn],[data-testid=user-message],[data-testid=assistant-message],.ds-message,.bubble,.message-out,.message-in';
  const busySelector='[aria-busy=true],[role=progressbar],[data-uploading=true],[data-streaming=true],[data-testid*=stop-button],[data-testid*=stop-generating]';
  const label=n=>(n.getAttribute('aria-label')||n.getAttribute('data-placeholder')||n.getAttribute('placeholder')||n.title||'').trim();
  const enabled=n=>n?.isConnected&&n.ownerDocument===document&&!n.closest(blocked)&&!n.matches(':disabled,[aria-readonly=true i]');
  const text=n=>{
    if(typeof n.value==='string')return n.value;
    if(!n.textContent&&!n.querySelector('img,video,svg,[contenteditable=false]'))return '';
    // ProseMirror renders each logical line as a paragraph. innerText
    // adds paragraph spacing which isn't part of the outgoing message.
    if(n.matches('.ProseMirror')&&n.childNodes.length&&
       [...n.childNodes].every(p=>p.nodeName==='P'&&[...p.childNodes].every(v=>v.nodeType===3||v.nodeName==='BR'))){
      return [...n.children].map(p=>[...p.childNodes].map(v=>v.nodeName==='BR'?
        (v.matches('.ProseMirror-trailingBreak')||p.childNodes.length===1?'':'\n'):v.data).join('')).join('\n').replace(/\u00a0/g,' ');
    }
    const value=n.innerText||n.textContent||'';
    // Chromium represents line-ending/repeated spaces with NBSP in rich
    // editors. Compare their plain-text representation without losing lines.
    return (value===n.textContent+'\n'?n.textContent:value).replace(/\u00a0/g,' ');
  };
  const plain=n=>!n.querySelector('img,video,audio,canvas,iframe,object,embed,[contenteditable=false]');
  const norm=s=>String(s||'').replace(/\s+/g,' ').trim();
  const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  function editor(n){
    // Google Search/AI Mode has its own stricter prompt and upload adapter.
    if(['google.com','www.google.com'].includes(location.hostname))return false;
    if(!enabled(n)||!visible(n)||n.parentElement?.isContentEditable||
       n.closest('aside,nav,header,dialog,[role=dialog],a[href],'+transcript)||
       !(n.localName==='textarea'||n.isContentEditable)||!plain(n))return false;
    const meta=['id','class','name','aria-label','placeholder','data-placeholder','autocomplete','inputmode'].map(k=>n.getAttribute(k)||'').join(' ');
    if(protectedField.test(meta)||/(?:^|[\s_-])(?:search|find|поиск|найти)(?:$|[\s_-])/iu.test(meta))return false;
    return known||!!n.closest('[data-composer],[data-testid=composer]')||
      (!!n.closest('footer,form')&&!!document.querySelector('[role=log],[data-message-list]')&&
       !!document.querySelector('[data-chat-header],header [data-conversation-id]'));
  }
  function discover(){
    const candidates=[...document.querySelectorAll(fields)].filter(editor);
    if(candidates.length!==1)return null;
    const input=candidates[0];
    let box=input.closest(composerBox);
    if(box===input)box=input.parentElement;
    if(!box){
      for(let p=input.parentElement,i=0;p&&p!==document.body&&i<6;p=p.parentElement,i++){
        if(p.querySelector(buttons+',input[type=file],'+chipSelector)){box=p;break;}
      }
    }
    if(!box||box===document.body||box===document.documentElement||box.matches('main,[role=main]')||
       box.closest(transcript)||box.querySelector('input[type=password i],[autocomplete*=one-time i],[autocomplete^="cc-" i]')||
       [...box.querySelectorAll(fields)].some(n=>n!==input&&!n.parentElement?.isContentEditable&&visible(n)))return null;
    const form=input.form||input.closest('form');
    if(form&&(form.target&&!/^_self$/i.test(form.target)||new URL(form.action||location.href).origin!==location.origin||
       form.querySelector('[formaction],[formtarget]')))return null;
    const anchors=[...document.querySelectorAll('[data-conversation-id],[data-thread-id],[data-account-id]')].filter(n=>!n.closest(transcript));
    if(anchors.length>128)return null;
    const peer=telegram?document.querySelector('.topbar .user-title,[data-testid="chat-header-info"] .title'):document.querySelector('[data-chat-header],header [data-conversation-id]');
    // Only a leading unread count is volatile. Require an independent
    // conversation anchor. Keep the remaining title, URL, peer and nodes pinned.
    const anchored=anchors.some(n=>n.matches('header,header *,[data-chat-header]')&&
      (n.dataset.conversationId?.trim()||n.dataset.threadId?.trim()));
    const title=anchored?document.title.replace(/^\(\d{1,6}\+?\)\s*(?=\S)/u,''):document.title;
    const identity=JSON.stringify([location.href,telegram?'':title,input.id,label(input),input.getAttribute('name'),
      input.dataset.peerId,peer?.textContent,peer?.querySelector('.peer-title')?.dataset.peerId,
      form?.action,form?.method,...anchors.map(n=>[n.dataset.conversationId,n.dataset.threadId,n.dataset.accountId])]);
    return {input,box,form,identity,anchors,doc:document,url:location.href};
  }
  const pin=discover();
  const same=p=>{
    const n=discover();
    return !!p&&!!n&&p.doc===document&&p.url===location.href&&n.input===p.input&&n.box===p.box&&n.form===p.form&&n.identity===p.identity&&
      p.anchors.length===n.anchors.length&&p.anchors.every((a,i)=>a===n.anchors[i]);
  };
  function attachments(p){
    const here=n=>p.box.contains(n)&&!n.closest(transcript)&&enabled(n);
    const chips=[...p.box.querySelectorAll(chipSelector)].filter(n=>here(n)&&visible(n)&&!n.matches(buttons));
    const roots=chips.filter(n=>!chips.some(other=>other!==n&&other.contains(n)));
    const removers=[...p.box.querySelectorAll(buttons)].filter(n=>here(n)&&visible(n)&&
      (n.matches(removeSelector)||/^(?:remove|delete|close|убрать|удалить|закрыть)(?:\s+(?:file|image|attachment|файл|изображение|вложение))?(?:\s*\([^)]*\))?$/iu.test(label(n))&&!!n.closest(chipSelector)));
    const previews=[...p.box.querySelectorAll('img')].filter(n=>here(n)&&visible(n)&&!n.closest(buttons+',a[href]'));
    const images=previews.filter(n=>n.naturalWidth>0);
    const pickers=[...p.box.querySelectorAll('input[type=file]')].filter(n=>enabled(n));
    const files=pickers.flatMap(n=>[...n.files||[]]);
    return {roots,removers,images,previews,pickers,files};
  }
  const occupied=a=>!!(a.roots.length||a.images.length||a.files.length||a.removers.length);
  function signature(p){
    const a=attachments(p);
    return {value:text(p.input),roots:a.roots,removers:a.removers,images:a.images.map(n=>[n,n.currentSrc||n.src]),files:a.files};
  }
  function unchanged(p,s){
    if(!same(p)||!s||text(p.input)!==s.value)return false;
    const n=signature(p);
    return ['roots','removers','files'].every(k=>n[k].length===s[k].length&&n[k].every((v,i)=>v===s[k][i]))&&
      n.images.length===s.images.length&&n.images.every((v,i)=>v[0]===s.images[i][0]&&v[1]===s.images[i][1]);
  }
  function remember(p,expected,picture){
    const old=globalThis[key];old?.dispose?.();
    const d={pin:p,text:expected,picture,sent:false,invalid:false};
    const edit=e=>{
      if(e.target===p.input||p.input.contains(e.target)){
        // React/Tiptap can emit a second synthetic commit for the same text.
        if(text(p.input)!==d.text||e.isTrusted)d.invalid=true;
      }
    };
    const cancel=()=>{d.invalid=true;};
    const observer=new MutationObserver(cancel);
    for(const n of p.anchors)observer.observe(n,{attributes:true,attributeFilter:['data-conversation-id','data-thread-id','data-account-id']});
    d.dispose=()=>{document.removeEventListener('input',edit,true);document.removeEventListener('beforeinput',edit,true);
      window.removeEventListener('pagehide',cancel);window.removeEventListener('hashchange',cancel);observer.disconnect();};
    document.addEventListener('input',edit,true);document.addEventListener('beforeinput',edit,true);
    window.addEventListener('pagehide',cancel,{once:true});window.addEventListener('hashchange',cancel,{once:true});
    globalThis[key]=d;return d;
  }
  function draft(p){
    const d=globalThis[key];
    return d&&!d.invalid&&!d.sent&&same(d.pin)&&d.pin.input===p.input&&text(p.input)===d.text?d:null;
  }
  function invalidate(){const d=globalThis[key];if(d){d.invalid=true;d.dispose();}delete globalThis[key];}
  function sendButton(p){
    const found=[...p.box.querySelectorAll(buttons)].filter(n=>visible(n)&&!n.closest('a[href]')&&!n.matches('[aria-haspopup]')&&
      (/^(?:send(?: message| prompt| question)?|submit(?: prompt| question)?|отправить(?: сообщение| запрос| вопрос)?)(?:\s*\((?:enter|ввод)\))?$/iu.test(label(n)||n.innerText.trim())||
       !label(n)&&!n.innerText.trim()&&n.matches('[data-testid=send-button],button.send-button')));
    if(found.length===1)return enabled(found[0])?found[0]:null;
    // DeepSeek's composer accepts Enter; the fallback is used only if there
    // is no visible send control, never following a click or uncertain send.
    if(!found.length&&location.hostname==='chat.deepseek.com'&&!p.box.querySelector(busySelector+',button:disabled,[role=button][aria-disabled=true]'))return 'enter';
    return null;
  }
  function pictureCurrent(p,picture){
    if(!picture?.verified)return false;
    const a=attachments(p);
    if(a.files.some(f=>f!==picture.file)||a.files.length>1)return false;
    if(picture.picker&&a.pickers.length===1&&a.pickers[0]===picture.picker&&a.files.length===1&&a.files[0]===picture.file){
      return a.roots.length<=1&&a.images.length<=1&&a.removers.length<=1&&a.previews.length===picture.previews?.length&&
        a.previews.every((n,i)=>n===picture.previews[i][0]&&(n.currentSrc||n.src)===picture.previews[i][1]);
    }
    return !!picture.image&&a.images.length===1&&a.images[0]===picture.image&&
      (picture.image.currentSrc||picture.image.src)===picture.src&&a.roots.length<=1&&a.removers.length<=1;
  }
  function ready(p,d){
    if(!d||d.partial||draft(p)!==d||p.box.querySelector(busySelector))return false;
    const a=attachments(p);
    return (d.picture?pictureCurrent(p,d.picture):!occupied(a))&&!!sendButton(p);
  }
  function pickFile(p){
    const a=attachments(p);
    if(a.pickers.length!==1)return null;
    const n=a.pickers[0],accept=n.accept.toLowerCase().split(',').map(s=>s.trim());
    if(n.files?.length||n.hasAttribute('capture')||n.hasAttribute('webkitdirectory')||n.hasAttribute('form')||
       !accept.some(s=>s==='image/*'||s==='image/png'||s==='.png'))return null;
    return n;
  }
  async function provePicture(p,picture,until){
    while(Date.now()<until&&same(p)){
      const a=attachments(p);
      if(a.files.some(f=>f!==picture.file)||a.files.length>1||a.images.length>1||a.roots.length>1)return false;
      if(picture.picker&&a.pickers.length===1&&a.pickers[0]===picture.picker&&a.files.length===1&&a.files[0]===picture.file){
        picture.previews=a.previews.map(n=>[n,n.currentSrc||n.src]);picture.verified=true;return true;
      }
      if(a.images.length===1){
        const image=a.images[0],src=image.currentSrc||image.src;
        if(src.startsWith('blob:'+location.origin+'/')||src.startsWith('data:image/png;base64,')){
          try{
            let bytes;
            if(src.startsWith('data:'))bytes=Uint8Array.from(atob(src.slice(22)),c=>c.charCodeAt(0));
            else{
              const response=await fetch(src,{signal:AbortSignal.timeout(Math.max(1,Math.min(800,until-Date.now())))});
              const blob=await response.blob();
              if(blob.size!==picture.bytes.length||blob.type!=='image/png')return false;
              bytes=new Uint8Array(await blob.arrayBuffer());
            }
            if(bytes.length===picture.bytes.length&&bytes.every((v,i)=>v===picture.bytes[i])&&same(p)){
              Object.assign(picture,{image,src,verified:true});return true;
            }
            return false;
          }catch{return false;}
        }
      }
      await sleep(40);
    }
    return false;
  }
  function entries(){
    if(!pin)return [];
    const out=[],snapshot=signature(pin),a=attachments(pin),d=draft(pin);
    const add=(action,caption,kind='click',extra={})=>out.push({row:{kind,caption,role:'composer-'+action,composer:true,
      ...(action==='send'?{composerPicture:!!extra.draft?.picture}:{})},
      target:{composer:true,operation:action,pin,snapshot,...extra}});
    if(!telegram)add('input',label(pin.input)||'Сообщение','type');
    if(d?.partial&&out.length)out[0].row.caption+=' · MouseDraft '+d.partial.next+'/'+d.partial.total+' · '+d.text.length+' UTF-16';
    if(snapshot.value)add('clear-text','Очистить неотправленный текст');
    a.removers.forEach((node,i)=>add('remove','Удалить неотправленное вложение №'+(i+1),'click',{node}));
    if(snapshot.value||a.removers.length)add('clear-all','Очистить весь неотправленный черновик');
    if(!telegram&&ready(pin,d))add('send','Отправить проверенный черновик в этот чат','click',{draft:d,button:sendButton(pin)});
    return out;
  }
  function matches(entry){
    const p=entry.pin;
    if(!unchanged(p,entry.snapshot))return false;
    if(entry.operation==='send')return ready(p,entry.draft)&&sendButton(p)===entry.button;
    if(entry.operation==='remove')return attachments(p).removers.includes(entry.node);
    return true;
  }
  function select(p,all=false){
    p.input.focus({preventScroll:true});
    if(document.activeElement!==p.input||!same(p))return false;
    if(p.input.localName==='textarea')p.input.setSelectionRange(all?0:text(p.input).length,text(p.input).length);
    else{const r=document.createRange();const last=!all&&p.input.matches('.ProseMirror')&&p.input.lastElementChild;
      r.selectNodeContents(last&&last.localName==='p'?last:p.input);if(!all)r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);}
    return true;
  }
  async function clearText(p){
    if(!same(p)||!select(p,true))return false;
    if(!text(p.input))return true;
    document.execCommand('delete',false);
    await sleep(0);
    return same(p)&&text(p.input)==='';
  }
  async function remove(p,n,until){
    if(!same(p)||!attachments(p).removers.includes(n))return false;
    n.click();
    while(Date.now()<until&&same(p)){
      if(!n.isConnected||!attachments(p).removers.includes(n))return true;
      await sleep(30);
    }
    return false;
  }
  function outgoing(){
    const selector='[data-message-author-role=user],[data-testid=user-message],user-query,.ds-message[data-role=user],.ds-message[data-role=human],.message-out,[data-message-outgoing=true],[data-testid=message-out],.bubble.is-out,.Message.own';
    const nodes=[...document.querySelectorAll(selector+(location.hostname==='chat.deepseek.com'?',.ds-message':''))]
      .filter(n=>!n.closest(composerBox+',aside,nav,header')&&n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
        !(n.matches('.ds-message')&&!n.matches('[data-role=user],[data-role=human]')&&n.querySelector('.ds-markdown')));
    return nodes.filter(n=>!nodes.some(other=>other!==n&&other.contains(n)));
  }
  function echoText(n){
    const own=n.querySelector('[data-testid=user-message],.whitespace-pre-wrap,[data-message-text]')||n;
    const copy=own.cloneNode(true);copy.querySelectorAll('button,[role=button],time,[data-testid*=timestamp],.time,.time-inner,img,svg').forEach(x=>x.remove());
    return norm(copy.textContent);
  }
  const messageId=n=>n.getAttribute('data-message-id')||n.getAttribute('data-id')||n.getAttribute('data-mid')||n.id||'';
  function echoed(r){
    if(!r||r.doc!==document||!same(r.pin))return false;
    const matches=outgoing().filter(n=>echoText(n)===norm(r.text)&&(r.picture?!!n.querySelector('img'):!n.querySelector('img,video,audio')));
    return matches.some(n=>!r.nodes.has(n)&&(messageId(n)?!r.ids.has(messageId(n)):matches.length>r.count))&&
      text(r.pin.input)===''&&!occupied(attachments(r.pin));
  }
  function beginReceipt(p,id,value,picture){
    if(!p||!same(p)||!id)return false;
    const old=outgoing(),matching=old.filter(n=>echoText(n)===norm(value)&&(picture?!!n.querySelector('img'):!n.querySelector('img,video,audio')));
    globalThis[receiptKey]={id,pin:p,doc:document,text:value,picture:!!picture,nodes:new WeakSet(old),
      ids:new Set(old.map(messageId).filter(Boolean)),count:matching.length};
    return true;
  }
  async function run(entry,op){
    if(!matches(entry)||Date.now()>=op.until)return false;
    const p=entry.pin,prior=draft(p),before=text(p.input);
    if(prior?.owner&&prior.owner!==op.draftOwner)return 'composer-owner';
    const gpt=location.hostname==='chatgpt.com'||location.hostname==='chat.openai.com';
    if(gpt&&entry.operation==='input'&&before&&!prior)return 'composer-existing';
    if(entry.operation==='input'){
      if(!select(p)||!matches(entry))return 'composer-focus';
      if(op.png){
        if(occupied(attachments(p)))return false;
        const bytes=Uint8Array.from(atob(op.png),c=>c.charCodeAt(0)),data=new DataTransfer();
        const file=new File([bytes],'Mouse.png',{type:'image/png'});data.items.add(file);
        const picker=pickFile(p),picture={bytes,file,picker,verified:false};
        invalidate();
        if(picker){picker.files=data.files;picker.dispatchEvent(new Event('input',{bubbles:true,composed:true}));
          if(!same(p))return false;picker.dispatchEvent(new Event('change',{bubbles:true,composed:true}));}
        else p.input.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,composed:true,cancelable:true}));
        const verified=await provePicture(p,picture,Math.min(op.until,Date.now()+1000));
        if(!same(p)||text(p.input)!==before)return false;
        if(verified&&(!before||prior))remember(p,before,picture);
        return verified?'composer-staged':'composer-offered';
      }
      if(typeof op.value!=='string'||!op.value.length)return false;
      const picture=prior?.picture;
      const raw=op.value.replace(/\r\n?/g,'\n');
      const part=/^\[\[MouseDraft ([1-9]\d?)\/([1-9]\d?)\]\]\n/.exec(raw);
      if(!part&&(prior?.owner||prior?.partial||raw.startsWith('[[MouseDraft ')))return false;
      const value=part?raw.slice(part[0].length):raw;
      const index=Number(part?.[1]),total=Number(part?.[2]);
      if(part){
        if(!op.draftOwner||!value||index>total||total<2||total>20||picture||occupied(attachments(p))||
           (index===1?before!=='':!prior?.partial||prior.partial.next!==index||prior.partial.total!==total))return false;
        // Fail closed on sensitive sequences spanning a segment boundary.
        if(/(?:^|\D)(?:\d[ -]?){13,19}(?!\d)|(?:bearer|api[-_ ]?key|access[-_ ]?token|secret|пароль|authorization|password|token)\s*[:= ]\s*\S/i.test(before+value))return false;
      }
      invalidate();
      if(p.input.matches('.ProseMirror')&&value.includes('\n')){
        const data=new DataTransfer();data.setData('text/plain',value);
        // A handled paste is final, even if the editor commits asynchronously.
        const fallback=p.input.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
        if(fallback&&(!matches(entry)||document.activeElement!==p.input||!document.execCommand('insertText',false,value)))return false;
      }else if(!document.execCommand('insertText',false,value))return false;
      await sleep(0);
      const expected=before+(p.input.localName==='textarea'?value:value.replace(/\u00a0/g,' '));
      if(!same(p)||text(p.input)!==expected)return 'composer-mismatch';
      if((!before&&!occupied(attachments(p))||prior)&&(!picture||pictureCurrent(p,picture))){
        const d=remember(p,expected,picture);
        if(part||gpt)d.owner=op.draftOwner;
        if(part&&index<total)d.partial={next:index+1,total};
      }
      if(part)return {stage:'draft-segment',index,total,length:expected.length};
      return 'composer-typed';
    }
    if(entry.operation==='clear-text'||entry.operation==='clear-all'||entry.operation==='remove'){
      invalidate();
      const targets=entry.operation==='remove'?[entry.node]:entry.operation==='clear-all'?entry.snapshot.removers:[];
      if(entry.operation!=='remove'&&!await clearText(p))return false;
      for(const n of targets)if(!await remove(p,n,Math.min(op.until,Date.now()+500)))return false;
      if(!same(p))return false;
      if(entry.operation==='clear-all'&&(text(p.input)||occupied(attachments(p))))return false;
      if(entry.operation==='clear-text'&&prior?.picture&&pictureCurrent(p,prior.picture))remember(p,'',prior.picture);
      if(entry.operation==='remove'&&prior&&!occupied(attachments(p))&&text(p.input)===before&&before)remember(p,before);
      return 'composer-cleared';
    }
    if(entry.operation==='send'){
      const d=entry.draft;if(!ready(p,d)||sendButton(p)!==entry.button)return false;
      if(!beginReceipt(p,op.receiptId,d.text,d.picture))return false;
      d.sent=true;d.dispose();
      if(entry.button==='enter')p.input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true,composed:true}));
      else entry.button.click();
      return 'composer-dispatched';
    }
    return false;
  }
  function owns(n){
    if(!pin||telegram)return false;
    if(n===pin.input)return true;
    return pin.box.contains(n)&&(n.matches(removeSelector)||n===sendButton(pin)||
      /^(?:send|submit|отправить)(?:\s|$)/iu.test(label(n)||n.innerText?.trim()||''));
  }
  return {entries,matches,run,owns,pin,beginReceipt:(id,value,picture)=>beginReceipt(pin,id,value,picture),receipt:id=>{
    const r=globalThis[receiptKey];if(!r||r.id!==id)return 'unavailable';
    if(echoed(r)){delete globalThis[receiptKey];return 'sent';}
    return same(r.pin)?'pending':'changed';
  }};
}

module.exports={composerAdapter};
