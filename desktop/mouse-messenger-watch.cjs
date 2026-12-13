'use strict';
const {maybeURL} = require('./mouse-sync-schema.cjs');
const WORLD = 1496;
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
// A URL only makes a window eligible for a local DOM check. No page can
// authorize a watch. The controller binds the active document and consent.
function messengerName(url){
  if(!safeURL(url))return '';
  const u=new URL(url);
  if(u.port||u.username||u.password||u.hostname==='web.telegram.org')return '';
  if(['wx.qq.com','wx2.qq.com','wx8.qq.com','web.wechat.com','web2.wechat.com'].includes(u.hostname))return 'WeChat';
  if(u.hostname==='web.whatsapp.com')return 'WhatsApp';
  if(['vk.com','vk.ru','web.vk.me'].includes(u.hostname))return 'VK';
  if(['www.messenger.com','messenger.com'].includes(u.hostname))return 'Messenger';
  return u.hostname;
}
function bind(op){
  const key='__mouseMessengerWatch';
  if(globalThis[key]||window!==top||!document.body||document.designMode==='on'||location.href!==op.url||Date.now()>=op.until)return 'changed';
  const wx=['wx.qq.com','wx2.qq.com','wx8.qq.com','web.wechat.com','web2.wechat.com'].includes(location.hostname);
  const wa=location.hostname==='web.whatsapp.com';
  const vk=['vk.com','vk.ru','web.vk.me'].includes(location.hostname)&&document.querySelector('.im-page--history');
  const blocked='[hidden],[inert],[aria-hidden=true],[disabled],[aria-disabled=true],[readonly],dialog,[role=dialog],iframe,object,embed';
  const shown=n=>n?.isConnected&&!n.closest(blocked)&&n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&n.getClientRects().length;
  function visible(n){
    if(!shown(n))return false;
    const r=n.getBoundingClientRect(),x=(Math.max(0,r.left)+Math.min(innerWidth,r.right))/2,y=(Math.max(0,r.top)+Math.min(innerHeight,r.bottom))/2;
    return r.width>2&&r.height>2&&n.contains(document.elementFromPoint(x,y));
  }
  function one(root,selector){
    const all=[...root.querySelectorAll(selector)].filter(shown);
    return all.length===1?all[0]:null;
  }
  const q=wx?{
    root:'#chatArea:has(#editArea),.box.chat:not(:has(#chatArea #editArea))',title:'.box_hd .title_name,.chat_hd .title_name',list:'.chat_bd,.box_bd',
    input:'#editArea[contenteditable]',box:'.box_ft,.chat_ft',row:'.message.you,.message.me',
    body:'.bubble_cont .plain pre,.bubble_cont > pre',button:'.btn_send'
  }:wa?{
    root:'#main',title:'header [data-testid=conversation-info-header-chat-title],header span[title][dir=auto]',
    list:'[data-testid=conversation-panel-messages],[role=application] [role=log]',
    input:'footer [role=textbox][contenteditable]',box:'footer',row:'.message-in,.message-out',
    body:'span.selectable-text.copyable-text,[data-testid=msg-text]',button:'[data-icon=send],button[aria-label="Send"],button[aria-label="Отправить"]'
  }:vk?{
    root:'.im-page--history',title:'.im-page--title-main',list:'.im-page--chat-body',input:'.im_editable[contenteditable]',
    box:'.im-chat-input',row:'.im-mess[data-msgid]',body:'.im-mess--text',button:'.im-send-btn_send'
  }:{
    root:'[data-chat-id]:has([role=log]),[data-peer-id]:has([role=log]),[data-conversation-id]:has([role=log]),[data-chat-id]:has([data-messages])',
    title:'[data-chat-title],[data-peer-name],header [role=heading],header h1,header h2',
    list:'[role=log],[data-messages]',input:'textarea,[contenteditable=true][role=textbox],input[type=text][role=textbox]',
    box:'[data-composer],footer,.composer,.chat-input,form',row:'[data-message-id],[data-msg-id],[data-msgid]',
    body:'[data-message-text],.message-text,.msg-text',button:'button,[role=button]'
  };
  const root=one(document,q.root);
  if(!root)return 'changed';
  const input=one(root,q.input),title=one(root,q.title),list=one(root,q.list),box=input?.closest(q.box);
  const name=title?.innerText.trim(),doc=document;
  if(!name||name.length>140||!list||!input||!box||!root.contains(box)||list.contains(input)||!visible(input)||!visible(title)||
     (!input.isContentEditable&&!input.matches('textarea,input[type=text]'))||
     /pass|otp|secret|card|phone|email|парол|код|оплат|поиск|search|cvv|one-time|token|pin.code|verification|payment|checkout|billing|wallet|验证码|密码|支付/i.test(['name','aria-label','placeholder','autocomplete','id','inputmode'].map(k=>input.getAttribute(k)).join(' ')))return 'editor';
  const attr=n=>n?.dataset.chatId||n?.dataset.peerId||n?.dataset.conversationId||n?.dataset.username||
    n?.getAttribute('data-user-name')||n?.getAttribute('username')||'';
  const rows=()=>[...list.querySelectorAll(q.row)];
  const data=n=>n.closest('[data-id]')?.dataset.id;
  const peerWA=n=>/^(?:true|false)_([^_]+@(?:c\.us|s\.whatsapp\.net|lid))_/.exec(data(n))?.[1];
  function id(n){
    if(wa)return data(n)||'';
    const direct=n.dataset.messageId||n.dataset.msgId||n.dataset.msgid||n.getAttribute('msgid')||n.dataset.id;
    if(direct)return direct;
    const cm=wx&&(n.dataset.cm||n.querySelector('.bubble[data-cm]')?.dataset.cm);
    if(cm&&cm.length<=4096){
      try{
        const d=JSON.parse(cm),raw=d.msgId||d.MsgId;
        if(typeof raw==='string'||Number.isSafeInteger(raw))return String(raw);
      }catch{}
    }
    return '';
  }
  const initial=rows(),base=initial.at(-1);
  if(!base||initial.length>5000)return 'changed';
  const peer=wa?peerWA(base):attr(root)||attr(title)||attr(input)||attr(list)||
    (wx&&base.matches('.you')&&attr(base.querySelector('.avatar')))||(vk&&new URL(location.href).searchParams.get('sel'));
  if(!peer||peer.length>160||/@(?:chatroom|g\.us)|^(?:filehelper|weixin|officialaccounts)$|^-/i.test(peer)||
     (vk&&!/^[1-9]\d{0,8}$/.test(peer))||/\(\d+\)$/.test(name))return 'changed';
  const identity=()=>JSON.stringify([attr(root),attr(title),attr(input),attr(list),title.getAttribute('title'),title.innerText.trim()]);
  const signature=identity();
  function direction(n){
    if(!id(n)||id(n).length>256||/\s/.test(id(n))||!visible(n)||n.matches('.service,.system,.deleted,[data-deleted=true]'))return '';
    const out=wx?n.matches('.me'):wa?n.matches('.message-out'):vk?n.matches('.im-mess_out'):
      n.matches('[data-direction=outgoing],[data-direction=out],[data-outgoing=true],.outgoing,.message-out');
    const incoming=wx?n.matches('.you'):wa?n.matches('.message-in'):vk?!out:
      n.matches('[data-direction=incoming],[data-direction=in],[data-outgoing=false],.incoming,.message-in');
    if(wa&&(peerWA(n)!==peer||data(n).startsWith('true_')!==out))return '';
    if(!wa&&attr(n)&&attr(n)!==peer)return '';
    if(wx&&incoming&&attr(n.querySelector('.avatar'))&&attr(n.querySelector('.avatar'))!==peer)return '';
    return out===incoming?'':out?'out':'in';
  }
  const status=n=>{
    if(n.matches('.failed,.error,.pending,.sending,[data-status=failed],[data-status=pending]')||
       n.querySelector('.ico_loading,.ico_fail,[data-icon=msg-time],[data-icon=msg-error]'))return false;
    return n.matches('[data-status=sent],[data-status=delivered],[data-status=read],.sent,.delivered,.read')||
      !!(wa&&n.querySelector('[data-icon=msg-check],[data-icon=msg-dblcheck],[data-icon=msg-dblcheck-ack]'))||
      !!(wx&&/^[1-9]\d{15,24}$/.test(id(n))&&n.dataset.localId!==id(n))||
      !!(vk&&/^[1-9]\d+$/.test(id(n))&&!n.matches('.im-mess_sending,.im-mess_error'));
  };
  const seen=new Set(initial.map(id));
  const tail=()=>list.scrollHeight-list.scrollTop-list.clientHeight<32;
  const norm=s=>s.replace(/\s+/gu,' ').trim();
  const value=()=>typeof input.value==='string'?input.value:input.textContent.replace(/\u00a0/g,' ');
  const empty=()=>value()===''&&!input.querySelector('img,video,svg,[contenteditable=false]');
  if(!tail()||!direction(base)||!empty()||seen.has('')||seen.size!==initial.length||
     direction(base)==='out'&&!status(base))return 'changed';
  function plain(n){
    if(n.matches('.edited,.forwarded,.sticker,[data-edited=true]')||
       n.querySelector('.attachment,.reply,.quoted,.forwarded,.spoiler,.sticker,.edited,video,audio,iframe,[data-testid=quoted-message]'))return '';
    const body=one(n,q.body);
    if(!body||!visible(body)||body.querySelector('button,a,video,audio,svg,script,style,input,textarea,[contenteditable],img:not(.emoji)'))return '';
    let text='',visits=0;
    function walk(node){
      if(++visits>500||text.length>1600)return;
      if(node.nodeType===3){text+=node.data.slice(0,1601);return;}
      if(node.nodeType!==1||node.closest('[hidden],[inert],[aria-hidden=true],time,.time,.reactions,button')||!node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&getComputedStyle(node).display!=='contents')return;
      const style=getComputedStyle(node);
      if(style.clipPath!=='none'||style.clip!=='auto'||Number(style.opacity)<0.1||style.webkitTextSecurity!=='none'||/^rgba\(.*,\s*0\)$/.test(style.webkitTextFillColor))return;
      if(node.tagName==='BR')text+=' ';
      if(node.tagName==='IMG'){text+=node.alt||'';return;}
      for(const child of node.childNodes)walk(child);
    }
    walk(body);
    return visits>500||text.length>1600?'':norm(text);
  }
  const button=()=>{
    const found=new Set();
    for(const n of box.querySelectorAll(q.button)){
      const b=n.closest('button,[role=button],a.btn_send,.im-send-btn_send');
      if(!b||!box.contains(b)||!visible(b)||b.matches(':disabled,[aria-disabled=true],[formaction],[formtarget]')||
         b.closest('a[href]:not([href="#"]):not([href="javascript:;"])'))continue;
      if(b.form&&(!box.contains(b.form)&&box!==b.form||b.form.target&&!/^_self$/i.test(b.form.target)||
          new URL(b.form.action||location.href).origin!==location.origin))continue;
      const label=(b.getAttribute('aria-label')||b.title||b.innerText).trim();
      if(/^(?:send(?: message)?|отправить(?: сообщение)?|发送|發送|senden|envoyer|enviar|invia|送信|보내기)$/iu.test(label)||
         !label&&(wa&&b.querySelector('[data-icon=send]')||vk&&b.matches('.im-send-btn_send')))found.add(b);
    }
    return found.size===1?[...found][0]:null;
  };
  // Never copy history text into the watcher. Only a fresh node after
  // the exact cursor can be part of an incoming batch. Raw platform IDs,
  // including addresses embedded in WhatsApp rows, stay in this world.
  let changed=false,inserting=false,draft,send,clicked=false,cursor=base,cursorId=id(base),pending=[],serial=0;
  const invalidate=()=>{changed=true;};
  const edit=e=>{if(!inserting&&(e.target===input||input.contains(e.target)))invalidate();};
  const events=['input','beforeinput','compositionstart','paste','cut','drop','keydown'];
  const nav=['pagehide','hashchange','popstate'];
  const observer=new MutationObserver(invalidate);
  const attributes={attributes:true,attributeFilter:['data-peer-id','data-chat-id','data-username','data-user-name','data-conversation-id','username']};
  observer.observe(title,{childList:true,characterData:true,subtree:true,...attributes});
  for(const n of [root,list,input])observer.observe(n,attributes);
  const ready=()=>!changed&&document===doc&&window===top&&location.href===op.url&&one(document,q.root)===root&&
    one(root,q.title)===title&&one(root,q.input)===input&&one(root,q.list)===list&&root.contains(box)&&input.closest(q.box)===box&&
    visible(input)&&visible(title)&&identity()===signature&&!root.matches('[data-group=true],[data-chat-type=group],[data-chat-type=channel],.group,.chatroom')&&
    !document.querySelector('input[type=password],dialog[open],[role=dialog][aria-modal=true]')&&
    !box.querySelector('input[type=tel],input[type=number],[autocomplete*=password i],[autocomplete^="cc-" i],.attachment,.attachment-preview,.reply,.reply-preview,.quoted,.editing,.recording,[data-attachment],[data-reply],[data-testid=quoted-message],input[autocomplete=one-time-code]')&&
    ![...box.querySelectorAll('input[type=file]')].some(n=>n.files?.length)&&!input.querySelector('img,video,audio,svg,[contenteditable=false]');
  function release(){
    changed=true;observer.disconnect();
    for(const e of events)document.removeEventListener(e,edit,true);
    for(const e of nav)window.removeEventListener(e,invalidate,true);
    delete globalThis[key];return true;
  }
  function inspect(o){
    const echo=o.command==='watch-echo';
    if(!ready()||Date.now()>=o.until||clicked!==echo)return 'changed';
    if(!tail())return echo?'pending':'changed';
    const current=rows(),pos=current.indexOf(cursor);
    if(pos<0||id(cursor)!==cursorId||current.length>5000||new Set(current.map(id)).size!==current.length)return 'changed';
    const fresh=current.slice(pos+1);
    if(fresh.length<pending.length||fresh.length>13)return 'changed';
    const next=[];
    for(const n of fresh){
      const mid=id(n),dir=direction(n);
      if(!dir||seen.has(mid))return 'changed';
      if(vk&&(!/^[1-9]\d*$/.test(mid)||BigInt(mid)<=BigInt(next.at(-1)?.mid||cursorId)))return 'changed';
      if(dir==='out'){
        if(!echo||next.length!==pending.length||fresh.slice(next.length+1).some(n=>direction(n)==='out'))return 'changed';
        if(!status(n)||!empty())return 'pending';
        if(plain(n)!==norm(draft))return 'changed';
        for(const p of pending)seen.add(p.mid);
        seen.add(mid);cursor=n;cursorId=mid;pending=[];draft=send=undefined;clicked=false;
        return 'sent';
      }
      const prior=pending[next.length],text=plain(n);
      if(!text)return 'unsafe';
      if(prior&&(prior.node!==n||prior.text!==text||prior.mid!==mid))return 'changed';
      next.push(prior||{node:n,mid,text,id:String(++serial)});
    }
    if(echo)return 'pending';
    if(o.command==='watch-poll'){
      if(!empty()||draft)return 'editor';
      pending=next;
      return {items:pending.map(({id,text})=>({id,text}))};
    }
    if(!pending.length||pending.at(-1).id!==o.through)return 'changed';
    return pending.length===next.length?true:'new';
  }
  function step(o){
    if(o.watchId!==op.watchId)return 'changed';
    if(o.command==='watch-release')return release();
    const status=inspect(o);
    if(status!==true)return status;
    if(o.command==='watch-prepare'){
      if(!empty()||draft||o.value.length>800)return 'editor';
      input.focus({preventScroll:true});
      if(document.activeElement!==input||!empty()||inspect(o)!==true)return 'changed';
      if(input.isContentEditable){
        const r=document.createRange();r.selectNodeContents(input);r.collapse(true);
        const s=getSelection();s.removeAllRanges();s.addRange(r);
      }
      draft=o.value;
      inserting=true;
      try{return document.execCommand('insertText',false,draft)===true;}finally{inserting=false;}
    }
    if(draft!==o.value||value()!==draft||document.activeElement!==input)return 'editor';
    if(o.command==='review'){send=button();return send?'ready':'pending';}
    if(o.command==='commit'&&send&&button()===send&&Date.now()<o.until){
      clicked=true;send.click();return 'clicked';
    }
    return 'changed';
  }
  if(!ready()){observer.disconnect();return 'editor';}
  for(const e of events)document.addEventListener(e,edit,true);
  for(const e of nav)window.addEventListener(e,invalidate,true);
  globalThis[key]={step};
  return {name};
}
async function invoke(wc,data){
  let timeout;
  try{
    const arg=JSON.stringify({...data,until:Math.min(Date.now()+2200,data.until??Infinity)}).replace(/</g,'\\u003c');
    const fn=data.command==='watch-bind'?'('+bind.toString()+')':'globalThis.__mouseMessengerWatch?.step';
    return await Promise.race([wc.executeJavaScriptInIsolatedWorld(WORLD,[{code:fn+'('+arg+')'}],false),
      new Promise(resolve=>{timeout=setTimeout(()=>resolve(null),2600);})]);
  }finally{clearTimeout(timeout);}
}
const watching=new WeakMap();
const safeWatchText=(s,max)=>typeof s==='string'&&!!s.trim()&&s.length<=max&&
  !UNSAFE.test(s)&&!SECRET.test(s)&&!PROTECTED.test(s)&&
  !/(?:https?:\/\/|www\.|data:|file:\/\/|@\w+|\b\d{6}\b|\b[A-Za-z0-9_-]{32,}\b)/iu.test(s);
async function messengerWatch({wc,url},command,{sessionId,until,valid,signal,text,through}={}){
  if(!wc||typeof sessionId!=='string'||!sessionId||sessionId.length>128)return 'changed';
  let watch=watching.get(wc);
  const release=async()=>{
    if(!watch||watch.id!==sessionId||watching.get(wc)!==watch)return;
    watching.delete(wc);
    await invoke(wc,{command:'watch-release',watchId:sessionId}).catch(()=>{});
  };
  if(command==='release'){await release();return;}
  const binding=command==='bind';
  if(binding){
    if(watch||!messengerName(url)||wc.isDestroyed()||!wc.mainFrame)return 'changed';
    const frame=wc.mainFrame;
    watch={id:sessionId,url,frame,pid:frame.processId,route:frame.routingId,until};
    watching.set(wc,watch);
  }
  if(!watch||watch.busy||watch.id!==sessionId||watch.url!==url)return 'changed';
  const deadline=Math.min(until,watch.until);
  const alive=()=>watching.get(wc)===watch&&Date.now()<deadline&&!signal?.aborted&&valid()===true&&
    !wc.isDestroyed()&&!wc.isLoadingMainFrame()&&wc.getURL()===url&&wc.mainFrame===watch.frame&&
    !watch.frame.detached&&watch.frame.processId===watch.pid&&watch.frame.routingId===watch.route;
  watch.busy=true;
  let committed=false,keep=false;
  try{
    const job={url,watchId:sessionId,until:deadline};
    const run=async step=>{
      if(!alive()||Date.now()>=job.until)throw Error();
      const result=await invoke(wc,{...job,command:step});
      if(!alive()||Date.now()>=job.until)throw Error();
      return result;
    };
    if(binding){
      const result=await run('watch-bind');
      if(!safeWatchText(result?.name,140))return result==='editor'?'editor':'changed';
      keep=true;
      return {name:result.name};
    }
    if(command==='poll'){
      const result=await run('watch-poll');
      if(!Array.isArray(result?.items))return ['editor','unsafe'].includes(result)?result:'changed';
      if(result.items.length>12||result.items.some(item=>typeof item?.id!=='string'||!/^[1-9]\d{0,15}$/.test(item.id)||
        !safeWatchText(item.text,1600)))return 'unsafe';
      watch.through=result.items.at(-1)?.id;
      keep=true;
      return {items:result.items.map(({id,text})=>({id,text}))};
    }
    if(command!=='send'||!through||watch.through!==through)return 'changed';
    if(!safeWatchText(text,800)||/^\s*\//.test(text))return 'unsafe';
    Object.assign(job,{value:text,through,
      until:Math.min(deadline,Date.now()+3600)});
    watch.through=undefined;
    const prepared=await run('watch-prepare');
    if(prepared==='new'){keep=true;return 'new';}
    if(prepared!==true)return 'editor';
    const pause=ms=>require('node:timers/promises').setTimeout(ms,undefined,{signal});
    let state='pending';
    for(let i=0;i<15&&state==='pending';i++){
      await pause(i===0?120:100);
      state=await run('review');
    }
    if(state!=='ready'||!alive())return 'editor';
    committed=true;
    if(await run('commit')!=='clicked')return 'uncertain';
    // Poll *only* for the outgoing receipt. Never invoke the button twice.
    job.until=Math.min(deadline,Date.now()+9000);
    for(let i=0;i<30;i++){
      await pause(i?300:100);
      const echo=await run('watch-echo');
      if(echo==='sent'){keep=true;return 'sent';}
      if(echo!=='pending')break;
    }
    return 'uncertain';
  }catch{return committed?'uncertain':'changed';}
  finally{watch.busy=false;if(!keep)await release();}
}
module.exports={messengerName,messengerWatch};
