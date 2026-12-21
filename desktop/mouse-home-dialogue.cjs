'use strict';
// Only an editor adapter. The native controller owns scope, permissions,
// routing and deadlines. A page cannot initiate an exchange.
const {randomUUID}=require('node:crypto');
const {setTimeout:wait}=require('node:timers/promises');
const THREADS=[
 ['chatgpt.com',/^\/(?:g\/[^/]+\/)?c\/[\w-]+\/?$/],
 ['chat.deepseek.com',/^\/a\/chat\/s\/[\w-]+\/?$/],
 ['claude.ai',/^\/chat\/[\w-]+\/?$/],
 ['gemini.google.com',/^\/(?:u\/\d+\/)?app\/[\w-]+\/?$/],
 ['alice.yandex.ru',/^\/chat\/[\w-]+\/?$/],['alisa.yandex.ru',/^\/chat\/[\w-]+\/?$/]
];
function thread(input){
  try{
    const url=new URL(input);
    if(url.protocol!=='https:'||url.port||url.username||url.password)return false;
    return THREADS.some(([host,re])=>url.hostname===host&&re.test(url.pathname));
  }catch{return false;}
}
function chatPage({url,until,kind,text,id,draftId,reply,sessionId,sessionEnd,commit,explicitButton}){
  if(window!==top||location.href!==url||Date.now()>=until||!document.body)return false;
  const key='__mouseHomeReceipt',draftKey='__mouseHomeDraft',sessionKey='__mouseHomeSession';
  const previous=globalThis[key];
  let bound=globalThis[sessionKey];
  function release(){
    document.removeEventListener('beforeinput',bound.edit,true);
    document.removeEventListener('input',bound.edit,true);
    if(globalThis[draftKey]?.sessionId===bound.id)globalThis[draftKey].invalidate();
    if(previous?.sessionId===bound.id)delete globalThis[key];
    delete globalThis[sessionKey];bound=null;
  }
  if(kind==='release'){
    if(!sessionId||bound?.id!==sessionId)return false;
    release();return true;
  }
  if(bound&&Date.now()>=bound.end)release();
  if(bound&&(bound.id!==sessionId||bound.changed||bound.doc!==document||bound.url!==url))return false;
  if(sessionId&&!bound&&kind!=='ready')return false;
  const visible=n=>!!n&&n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
    !n.closest('[hidden],[inert],[aria-hidden=true],dialog,[role=dialog]')&&n.getClientRects().length>0;
  const find=q=>[...document.querySelectorAll(q)].filter(visible);
  const norm=s=>(s||'').replace(/\s+/g,' ').trim();
  const deep=location.hostname==='chat.deepseek.com';
  const edits=find('#prompt-textarea,textarea#chat-input,textarea[placeholder*="DeepSeek" i],.ProseMirror[contenteditable=true],.ql-editor[contenteditable=true],textarea[data-testid=chat-input]');
  const input=edits.length===1&&edits[0],enabled=n=>!n.matches(':disabled,[aria-disabled=true],[readonly]')&&!n.closest('[inert],form:has(input[type=password])');
  function value(){
    if(!input)return '';
    if(typeof input.value==='string')return input.value;
    // A blank ProseMirror editor may contain a trailing BR. Preserve spaces
    // in actual drafts as well as non-text embeds in the composer.
    if(!input.textContent&&!input.querySelector('img,video,svg,[contenteditable=false]'))return '';
    const body=input.innerText||input.textContent||'\uFFFC';
    return body===input.textContent+'\n'?input.textContent:body;
  }
  const busy=find('[data-testid*=stop-button],[data-testid*=stop-generating],#stop-button,.stop-button,[aria-label="Stop" i],[aria-label^="Stop generating" i],[aria-label^="Останов" i],.result-streaming,[data-is-streaming=true],[data-streaming=true],[aria-busy=true] .ds-markdown,.ds-markdown[aria-busy=true],[data-message-author-role=assistant][aria-busy=true],.ds-typing').length>0;
  const user='[data-message-author-role=user],[data-testid=user-message],user-query,.ds-message[data-role=user]';
  const bot='[data-message-author-role=assistant],[data-testid=assistant-message],model-response,.font-claude-response,.ds-message[data-role=assistant]';
  const all=user+','+bot+(deep?',.ds-message,.ds-markdown':'');
  const ignored='aside,nav,header,footer,[role=navigation],[contenteditable=true],details,button,[role=button],form,script,style,textarea,svg,[data-testid*=thinking i],[data-testid*=reasoning i],[data-thinking=true],.ds-think-content,.ds-thought-chain,.thinking,.reasoning';
  const messages=()=>find(all).filter(n=>!n.parentElement?.closest(all)&&!n.closest(ignored));
  const isUser=n=>n.matches(user)||deep&&n.matches('.ds-message')&&!n.querySelector('.ds-markdown')&&!n.matches(bot);
  const isBot=n=>!isUser(n)&&(n.matches(bot)||deep&&(n.matches('.ds-markdown')||n.querySelector('.ds-markdown')));
  // Exclude menus, controls, reasoning and hidden copies of a message.
  // If there are multiple candidate answer bodies, wait rather than guessing.
  function line(n){
    if(!n)return '';
    const selector=isUser(n)?'[data-testid=user-message],.whitespace-pre-wrap':deep?'.ds-markdown':'.markdown';
    const parts=n.matches(selector)?[n]:[...n.querySelectorAll(selector)].filter(el=>visible(el)&&!el.closest(ignored)&&!el.parentElement.closest(selector));
    if(parts.length>1||!parts.length&&n.querySelector(selector))return '';
    let out='',visits=0;
    function walk(el){
      if(++visits>4000||out.length>3500)return;
      if(el.nodeType===Node.TEXT_NODE){out+=el.data.slice(0,3501);return;}
      if(el.nodeType!==Node.ELEMENT_NODE||el.matches(ignored+', [hidden],[inert],[aria-hidden=true]'))return;
      if(el.tagName==='BR'){out+=' ';return;}
      const css=getComputedStyle(el);
      if(css.display==='none'||css.visibility!=='visible'||css.opacity==='0'||css.contentVisibility==='hidden'||
         /^rgba\(.*,\s*0\)$/.test(css.webkitTextFillColor||css.color)||css.clip!=='auto'||css.clipPath!=='none')return;
      const block=/^(?:block|flex|grid|list-item|table-row|table-cell|flow-root)$/.test(css.display);
      if(block)out+=' ';
      for(const child of el.childNodes){walk(child);if(visits>4000||out.length>3500)break;}
      if(block)out+=' ';
    }
    walk(parts[0]||n);
    return visits>4000||out.length>3500?'':norm(out);
  }
  const tip=()=>{
    const node=messages().at(-1);
    return {node,text:line(node)};
  };
  const fixed=()=>{
    if(!bound)return !sessionId;
    const latest=tip();
    return !bound.changed&&!bound.waiting&&bound.input===input&&latest.node===bound.tip.node&&latest.text===bound.tip.text;
  };
  function attachment(){
    if(document.querySelector('input[type=password]'))return true;
    if(!input)return false;
    // Ignore historical files and the ever-present upload button. Some
    // editors use a form, others a div adjacent to the transcript.
    const box=input.closest('form,[data-testid=composer],#chat-input-container,[data-composer],.chat-input-container')||input.parentElement;
    const here=n=>box.contains(n)&&!n.closest(all+',article,[data-testid^=conversation-turn],aside,nav');
    return find('[data-testid=attachment],[data-testid*=attachment-pill],[data-testid*=attachment-preview],[data-testid*=attachment-chip],.ds-file-card,[data-testid*=remove-file],[data-testid*=remove-attachment],[aria-label^="Remove file" i],[aria-label^="Удалить файл" i]')
      .some(n=>here(n)&&!(n.matches('[data-testid=attachment]')&&n.closest('button,[role=button]')))||
      [...document.querySelectorAll('input[type=file]')].some(n=>here(n)&&n.files?.length);
  }
  if(kind==='poll'){
    if(!previous||previous.id!==id||previous.sessionId!==sessionId)return false;
    const nodes=messages();
    // Require an exact, NEW user echo and an assistant block following that
    // echo. A blank editor, a toast or a prior answer cannot acknowledge it.
    const fresh=nodes.filter(n=>!previous.old.has(n));
    const echoes=fresh.filter(n=>isUser(n)&&line(n)===norm(text));
    if(!echoes.length)return {echo:false};
    if(!reply)return {echo:true};
    const echo=echoes[0],tail=nodes.slice(nodes.indexOf(echo)+1);
    if(echoes.length!==1||fresh[0]!==echo||tail.length>1||tail.some(n=>previous.old.has(n))||value()||
       bound&&(bound.waiting!==id||bound.input!==input||attachment()))return {echo:true,interrupted:true};
    const answer=tail[0];
    if(!answer||busy||!isBot(answer))return {echo:true,busy};
    const body=line(answer);
    if(bound&&commit!==undefined){
      if(!body||body!==commit||!enabled(input))return false;
      bound.waiting='';bound.tip={node:answer,text:body};
    }
    return {echo:true,busy:false,reply:body.slice(0,1601)};
  }
  if(attachment()||edits.length>1)return false;
  if(kind==='ready'&&!bound&&!value()&&busy)return 'busy';
  if(!input||!enabled(input)||busy)return false;
  const hit=n=>{
    const r=n.getBoundingClientRect();return n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  };
  if(!hit(input))return false;
  if(kind==='ready'||kind==='check'){
    if(value())return false;
    if(bound)return fixed();
    if(kind==='check')return false;
    if(sessionId){
      if(typeof sessionId!=='string'||sessionId.length>128)return false;
      // sessionEnd can represent "until stopped". Every operation still
      // has its own short finite deadline, including the final send.
      bound={id:sessionId,input,doc:document,url,tip:tip(),end:sessionEnd??Infinity};
      bound.edit=e=>{
        if(e.isTrusted&&!bound.inserting&&(e.target===input||input.contains(e.target)))bound.changed=true;
      };
      globalThis[sessionKey]=bound;
      document.addEventListener('input',bound.edit,true);
      document.addEventListener('beforeinput',bound.edit,true);
    }
    return true;
  }
  if(!text||!draftId||!fixed())return false;
  if(kind==='prepare'||kind==='remember'){
    // A one-shot command can remember approved text already in the editor.
    // Sessions always prepare their own message in an empty editor.
    if(kind==='remember'&&bound)return false;
    if(kind==='prepare'){
      if(value())return false;
      input.focus({preventScroll:true});
      if(document.activeElement!==input||value()||location.href!==url||Date.now()>=until||!fixed())return false;
      if(bound)bound.inserting=true;
      try{if(!document.execCommand('insertText',false,text))return false;}
      finally{if(bound)bound.inserting=false;}
    }
    if(document.activeElement!==input||value()!==text||location.href!==url||Date.now()>=until||!fixed())return false;
    const previousDraft=globalThis[draftKey];
    previousDraft?.input.deref()?.removeEventListener('input',previousDraft.invalidate,true);
    const draft={draftId,input:new WeakRef(input),doc:document,sessionId};
    draft.invalidate=()=>{if(globalThis[draftKey]===draft)delete globalThis[draftKey];};
    globalThis[draftKey]=draft;
    input.addEventListener('input',draft.invalidate,{capture:true,once:true});
    return true;
  }
  const draft=globalThis[draftKey];
  const unchanged=()=>draft&&draft===globalThis[draftKey]&&draft.draftId===draftId&&draft.doc===document&&
    draft.sessionId===sessionId&&draft.input.deref()===input&&value()===text&&hit(input)&&enabled(input)&&fixed();
  if(kind!=='send'||!unchanged()||previous?.id===id)return false;
  const send=find('[data-testid="send-button"],button.send-button,button[aria-label="Send"],button[aria-label^="Send message" i],button[aria-label^="Отправить" i],[role=button][aria-label="Send" i],[role=button][aria-label="Отправить" i]');
  if(explicitButton&&!send.length||send.length>1||send.length&&(!enabled(send[0])||!hit(send[0])))return false;
  input.focus({preventScroll:true});
  if(document.activeElement!==input||!unchanged()||location.href!==url||Date.now()>=until)return false;
  draft.invalidate();
  globalThis[key]={id,old:new WeakSet(messages()),sessionId};
  if(bound)bound.waiting=id;
  // Exactly one attempt. A missing label is common in the DeepSeek editor.
  if(send.length)send[0].click();
  else input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true,composed:true}));
  return true;
}
async function execute(peer,kind,data){
  const opts={...data,url:peer.url,kind,sessionEnd:data.until,until:Math.min(data.until,Date.now()+1400)};
  let timer;
  try{
    const code='('+chatPage.toString()+')('+JSON.stringify(opts).replace(/</g,'\\u003c')+')';
    return await Promise.race([peer.wc.executeJavaScriptInIsolatedWorld(1493,[{code}],false),
      new Promise(r=>{timer=setTimeout(()=>r(null),1600);})]);
  }catch{return null;}finally{clearTimeout(timer);}
}
const unsafe=s=>typeof s!=='string'||!s.trim()||/\b(?:bearer\s+\S+|sk-[\w-]{16,}|(?:otp|password|passcode|token|secret|api.?key)\s*[:=])|(?:пароль|код (?:входа|доступа|подключения|подтверждения)|токен|ключ API)\s*(?:[:=]|(?:Mouse\s+)?[–—-]?\s*\d{4,8}\b)|(?:\d[ -]?){13,19}|[\p{Cc}\u202a-\u202e\u2066-\u2069]/iu.test(s);
async function exchange({peer,text,valid,until,signal,sessionId,prepared=false,draftId,reply=true,explicitButton=false,echo=()=>{},run=execute,sleep=wait}){
  if(prepared&&!draftId)return 'editor';
  if(sessionId&&(prepared||!reply||unsafe(text)))return 'unsafe';
  const data={text,until,sessionId,id:randomUUID(),draftId:draftId||randomUUID(),reply,explicitButton};
  const alive=()=>!signal?.aborted&&valid()&&Date.now()<until;
  const doStep=kind=>alive()&&run(peer,kind,data);
  if(!prepared){
    if(!await doStep('prepare'))return 'editor';
    await sleep(240,undefined,{signal});
  }
  const result=await doStep('send');
  if(result===false)return 'editor';
  if(result!==true)return 'uncertain';
  let seen=false,last='',stable=0;
  for(let i=0;alive()&&(i<240||sessionId&&seen);i++){
    await sleep(400,undefined,{signal});
    const state=await doStep('poll');
    if(!alive())return 'changed';
    if(state==null&&sessionId&&i<239){stable=0;continue}
    if(!state)return 'changed';
    if(!state.echo){if(seen||i>=20)return 'uncertain';continue;}
    if(!seen){echo();seen=true;}
    if(!reply)return 'sent';
    if(state.interrupted)return 'changed';
    if(state.busy||!state.reply){
      if(i>=239&&sessionId&&!state.busy)return 'timeout';
      stable=0;continue;
    }
    if(state.reply!==last){last=state.reply;stable=0;continue;}
    if(++stable>=5){
      if(last.length>1600||unsafe(last))return 'unsafe';
      if(sessionId){
        data.commit=last;
        const final=await doStep('poll');
        if(!alive()||!final?.echo||final.busy||final.interrupted||final.reply!==last)return 'changed';
      }
      return {answer:last};
    }
  }
  return seen?'timeout':'uncertain';
}
module.exports={thread,exchange,execute,unsafe};
