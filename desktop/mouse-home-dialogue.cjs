'use strict';
// One Home command against one already selected thread. No peer list,
// forwarding, background exchange or decisions based on a model response.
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
function chatPage({url,until,kind,text,id,draftId,reply}){
  if(window!==top||location.href!==url||Date.now()>=until||!document.body)return false;
  const visible=n=>!!n&&n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
    !n.closest('[hidden],[inert],[aria-hidden=true],dialog,[role=dialog]')&&n.getClientRects().length>0;
  const find=q=>[...document.querySelectorAll(q)].filter(visible);
  const norm=s=>(s||'').replace(/\s+/g,' ').trim();
  const deep=location.hostname==='chat.deepseek.com';
  const edits=find('#prompt-textarea,textarea#chat-input,textarea[placeholder*="DeepSeek" i],.ProseMirror[contenteditable=true],.ql-editor[contenteditable=true],textarea[data-testid=chat-input]');
  const input=edits.length===1&&edits[0],enabled=n=>!n.matches(':disabled,[aria-disabled=true],[readonly]')&&!n.closest('[inert],form:has(input[type=password])');
  const value=()=>input?.value??input?.innerText??'';
  const busy=find('[data-testid*=stop-button],button[aria-label*="Stop" i],[role=button][aria-label*="останов" i],button[aria-label*="останов" i],.result-streaming,[data-is-streaming=true],[aria-busy=true] .ds-markdown').length>0;
  const user='[data-message-author-role=user],[data-testid=user-message],user-query,.ds-message[data-role=user]';
  const bot='[data-message-author-role=assistant],[data-testid=assistant-message],model-response,.font-claude-response,.ds-message[data-role=assistant]';
  const messages=()=>find(user+','+bot+(deep?',.ds-message,.ds-markdown':'')).filter(n=>!n.parentElement?.closest(user+','+bot+(deep?',.ds-message,.ds-markdown':'')));
  const key='__mouseHomeReceipt', draftKey='__mouseHomeDraft';
  const previous=globalThis[key];
  const line=n=>norm((deep&&n.querySelector('.ds-markdown')||n).innerText);
  if(kind==='poll'){
    if(!previous||previous.id!==id)return false;
    const nodes=messages();
    // Require an exact, NEW user echo and an assistant block following that
    // echo. A blank editor, a toast or a prior answer cannot acknowledge it.
    const isUser=n=>n.matches(user)||deep&&n.matches('.ds-message')&&!n.querySelector('.ds-markdown')&&!n.matches(bot);
    const index=nodes.findLastIndex(n=>isUser(n)&&line(n)===norm(text)&&!previous.old.has(n));
    if(index<0)return {echo:false};
    if(!reply)return {echo:true};
    const tail=nodes.slice(index+1);
    if(tail.some(isUser)||value())return {echo:true,interrupted:true};
    const answers=tail.filter(n=>!previous.old.has(n)&&(n.matches(bot)||deep&&(n.matches('.ds-markdown')||n.querySelector('.ds-markdown'))));
    const answer=answers.at(-1);
    return {echo:true,busy,reply:answer?line(answer).slice(0,1601):''};
  }
  if(!input||!enabled(input)||busy||document.querySelector('input[type=password]')||
    find('[data-testid*=attachment],.ds-file-card,[data-testid=remove-file]').length)return false;
  const hit=n=>{
    const r=n.getBoundingClientRect();return n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
  };
  if(!hit(input))return false;
  if(!text||!draftId)return false;
  if(kind==='prepare'||kind==='remember'){
    // prepare is the installed test probe. Home has already filled the
    // editor with a separate, approved type command. Never insert again.
    if(kind==='prepare'){
      if(value())return false;
      input.focus({preventScroll:true});
      if(document.activeElement!==input||value()||location.href!==url||Date.now()>=until)return false;
      if(!document.execCommand('insertText',false,text))return false;
    }
    if(document.activeElement!==input||value()!==text||location.href!==url||Date.now()>=until)return false;
    const previousDraft=globalThis[draftKey];
    previousDraft?.input.deref()?.removeEventListener('input',previousDraft.invalidate,true);
    const draft={draftId,input:new WeakRef(input),doc:document};
    draft.invalidate=()=>{if(globalThis[draftKey]===draft)delete globalThis[draftKey];};
    globalThis[draftKey]=draft;
    input.addEventListener('input',draft.invalidate,{capture:true,once:true});
    return true;
  }
  const draft=globalThis[draftKey];
  const unchanged=()=>draft&&draft===globalThis[draftKey]&&draft.draftId===draftId&&draft.doc===document&&
    draft.input.deref()===input&&value()===text&&hit(input)&&enabled(input);
  if(kind!=='send'||!unchanged()||previous?.id===id)return false;
  const send=find('[data-testid="send-button"],button.send-button,button[aria-label="Send"],button[aria-label^="Send message" i],button[aria-label^="Отправить" i],[role=button][aria-label="Send" i],[role=button][aria-label="Отправить" i]');
  if(send.length>1||send.length&&(!enabled(send[0])||!hit(send[0])))return false;
  input.focus({preventScroll:true});
  if(document.activeElement!==input||!unchanged()||location.href!==url||Date.now()>=until)return false;
  draft.invalidate();
  globalThis[key]={id,old:new WeakSet(messages())};
  // Exactly one attempt. A missing label is common in the DeepSeek editor.
  if(send.length)send[0].click();
  else input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',code:'Enter',keyCode:13,which:13,bubbles:true,cancelable:true,composed:true}));
  return true;
}
async function execute(peer,kind,data){
  const opts={...data,url:peer.url,kind,until:Math.min(data.until,Date.now()+1400)};
  let timer;
  try{
    const code='('+chatPage.toString()+')('+JSON.stringify(opts).replace(/</g,'\\u003c')+')';
    return await Promise.race([peer.wc.executeJavaScriptInIsolatedWorld(1493,[{code}],false),
      new Promise(r=>{timer=setTimeout(()=>r(null),1600);})]);
  }catch{return null;}finally{clearTimeout(timer);}
}
const unsafe=s=>/\b(?:bearer\s+\S+|sk-[\w-]{16,}|(?:otp|password|passcode|token|secret|api.?key)\s*[:=])|(?:пароль|код входа)\s*[:=]|(?:\d[ -]?){13,19}|[\p{Cc}\u202a-\u202e\u2066-\u2069]/iu.test(s);
async function exchange({peer,text,valid,until,signal,prepared=false,draftId,reply=true,echo=()=>{},run=execute,sleep=wait}){
  if(prepared&&!draftId)return 'editor';
  const data={text,until,id:randomUUID(),draftId:draftId||randomUUID(),reply};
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
  for(let i=0;alive()&&i<240;i++){
    await sleep(400,undefined,{signal});
    const state=await doStep('poll');
    if(!state||!alive())return 'changed';
    if(!state.echo){if(seen||i>=20)return 'uncertain';continue;}
    if(!seen){echo();seen=true;}
    if(!reply)return 'sent';
    if(state.interrupted)return 'changed';
    if(state.busy||!state.reply){stable=0;continue;}
    if(state.reply!==last){last=state.reply;stable=0;continue;}
    if(++stable>=5)return last.length>1600||unsafe(last)?'unsafe':{answer:last};
  }
  return seen?'timeout':'uncertain';
}
module.exports={thread,exchange,execute};
