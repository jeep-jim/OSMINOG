'use strict';

// Embedded in Electron's isolated, sandboxed main-frame preload. The website
// gets no password-manager API. Values are read only for a trusted form action;
// there is no key log, periodic DOM scan, cross-frame or arbitrary-form capture.
function createPasswordPageTools(){
 const supported=value=>{try{const u=new URL(value);return u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname);}catch{return false;}};
 const loginType=element=>element?.localName==='input'&&['text','email','tel'].includes(element.type);
 const passwordType=element=>element?.localName==='input'&&element.type==='password'&&!/(?:one-time-code|cc-|otp|verification|security.?code)/i.test([element.autocomplete,element.name,element.id].join(' '));
 function listen({document,window,send,subscribe}){
  if(!supported(window.location.href))return{dispose(){}};
  let active=true,disposed=false,policy=null,sequence=0,lastOffer='',lastOfferAt=0,focused=null,focusSequence=0,sentFocus=null;
  const documentId=window.crypto.randomUUID(),touched=new WeakSet(),filled=new WeakMap(),targets=new Map(),ids=new WeakMap(),listeners=[];
  const on=(target,type,fn)=>{target.addEventListener(type,fn,true);listeners.push(()=>target.removeEventListener(type,fn,true));};
  const visible=el=>!!el?.isConnected&&!el.disabled&&!el.readOnly&&el.getBoundingClientRect().width>0&&el.getBoundingClientRect().height>0&&window.getComputedStyle(el).visibility!=='hidden'&&window.getComputedStyle(el).display!=='none';
  function elements(target){
   const form=target?.form||target?.closest?.('form');
   const root=form||target?.closest?.('[role="form"]')||document;
   const list=Array.from(root.querySelectorAll('input')).slice(0,250).filter(visible);
   const passwords=list.filter(passwordType),username=list.find(el=>loginType(el)&&/\busername\b/.test(el.autocomplete))||list.find(el=>el.type==='email')||list.filter(loginType).filter(el=>!/(?:search|otp|captcha|code)/i.test(el.name+' '+el.id)).at(-1);
   const password=passwords.find(el=>el.autocomplete==='new-password')||passwords.find(el=>el.autocomplete==='current-password')||passwords[0];
   return{form,username,password,passwords};
  }
  function sameAction(form){try{return !form||new URL(form.action||window.location.href,window.location.href).origin===window.location.origin;}catch{return false;}}
  function targetFor(element){
   const data=elements(element);if(!data.password&&!data.username||!sameAction(data.form))return null;
   const key=data.form||data.password||data.username;
   let id=ids.get(key);if(!id){id='form-'+(++sequence);ids.set(key,id);}if(!targets.has(id)){if(targets.size>=32)targets.delete(targets.keys().next().value);targets.set(id,key);}
   return{id,...data};
  }
  function envelope(value){return{...value,documentId,nonce:policy?.nonce||''};}
  function reportFocus(){
   if(!active||!policy?.fill||!focused||document.activeElement!==focused.element||!visible(focused.element))return;
   const value=targetFor(focused.element);if(!value||value.id!==focused.targetId)return;
   if(sentFocus?.sequence===focused.sequence)return;
   if(!document.hasFocus()){focused=null;return;}
   send('mouse:password-focus',envelope({targetId:value.id,hasPassword:!!value.password}));
   sentFocus={sequence:focused.sequence,nonce:policy.nonce};
  }
  function focus(element){
   if(!active||policy?.fill===false||!loginType(element)&&!passwordType(element))return;
   const value=targetFor(element);if(!value)return;
   focused={element,targetId:value.id,sequence:++focusSequence};reportFocus();
  }
  function offer(element){
   if(!active||!policy?.offerSave)return;
   const value=targetFor(element);if(!value)return;
   const {username,password,passwords}=value;
   if(!password){if(username&&touched.has(username)&&username.value&&username.value.length<=1024)send('mouse:password-username',envelope({username:username.value}));return;}
   if(!password.value||password.value.length>16384||!touched.has(password)&&!(username&&touched.has(username)))return;
   if(password.autocomplete==='new-password'&&passwords.length>1&&passwords.some(el=>el!==password&&el.autocomplete!=='current-password'&&el.value&&el.value!==password.value))return;
   if(filled.get(password)===password.value&&!touched.has(password))return;
   const user=username?.value||'';if(user.length>1024||/[\x00-\x1f\x7f]/.test(user))return;
   const key=value.id+'\n'+user+'\n'+password.value,now=Date.now();if(key===lastOffer&&now-lastOfferAt<2000)return;
   lastOffer=key;lastOfferAt=now;
   // Retain no copy of the candidate after the short duplicate window.
   window.setTimeout(()=>{if(lastOffer===key)lastOffer='';},2100);
   send('mouse:password-submit',envelope({username:user,password:password.value,targetId:value.id}));
  }
  on(document,'input',event=>{if(event.isTrusted&&(loginType(event.target)||passwordType(event.target)))touched.add(event.target);});
  on(document,'focusin',event=>{if(event.isTrusted&&(loginType(event.target)||passwordType(event.target)))focus(event.target);});
  on(window,'blur',()=>{if(focused&&sentFocus?.sequence!==focused.sequence)focused=null;});
  on(document,'submit',event=>{if(event.isTrusted)offer(event.target);});
  on(document,'keydown',event=>{if(event.isTrusted&&event.key==='Enter'&&!event.isComposing&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&(loginType(event.target)||passwordType(event.target)))offer(event.target);});
  let chosen=null;
  function eligible(data,element){
   if(!data||!active||!policy?.fill||!document.hasFocus()||document.activeElement!==element||
     window.location.protocol!=='https:'||!data.username||data.passwords.length!==1||
     (element!==data.username&&element!==data.password)||!sameAction(data.form))return false;
   return [data.username,data.password].every(el=>visible(el)&&!el.value&&!touched.has(el)&&
    !el.closest?.('[inert],[aria-hidden="true"]')&&window.getComputedStyle(el).opacity!=='0'&&
    !/new-password|one-time-code|cc-|captcha|otp|confirm|register|sign.?up/i.test([el.autocomplete,el.name,el.id].join(' ')));
  }
  on(document,'click',event=>{
   if(!event.isTrusted||event.button!==0)return;
   chosen=null;
   if(event.detail>0&&policy?.fill&&(loginType(event.target)||passwordType(event.target))){
    const data=targetFor(event.target);
    if(eligible(data,event.target)){
     chosen={element:event.target,user:data.username,pass:data.password,at:Date.now()};
     send('mouse:password-focus',envelope({targetId:data.id,hasPassword:true,auto:true}));
    }
    return;
   }
   const button=event.target.closest?.('button,input[type="submit"]');if(!button)return;
   if(button.type==='submit'||button.type==='button'&&/^(?:sign\s?in|log\s?in|continue|войти(?: в аккаунт)?|авторизоваться|вход|продолжить|зарегистрироваться|sign\s?up)$/i.test((button.textContent?.trim()||button.value||button.getAttribute?.('aria-label')||button.title||'').trim().replace(/\s+/g,' ')))offer(button);
  });
  const unsubscribe=subscribe((kind,value)=>{
   if(!active||!value||value.documentId!==documentId)return;
   if(kind==='policy'){
    if(typeof value.nonce!=='string'||value.nonce.length>100)return;
    policy={nonce:value.nonce,offerSave:value.offerSave===true,fill:value.fill===true};
    // Policy refresh is not a new field selection. Only a remembered trusted
    // focus may wait for its first nonce; repeated policy must not reorder it.
    if(!policy.fill){focused=null;sentFocus=null;}else reportFocus();return;
   }
   if(kind!=='fill'||!policy?.fill||value.nonce!==policy.nonce)return;
   let ok=false;
   try{
    const key=targets.get(value.targetId),data=key&&targetFor(key);
    if(!data||data.id!==value.targetId||!data.password||!visible(data.password)||!sameAction(data.form)||value.origin!==window.location.origin||typeof value.password!=='string'||value.password.length>16384||typeof value.username!=='string'||value.username.length>1024)throw Error('Stale form');
    if(value.auto===true){
     const c=chosen;chosen=null;
     if(!c||Date.now()-c.at>2500||c.user!==data.username||c.pass!==data.password||!eligible(data,c.element))throw Error('Stale click');
    }
    const setter=Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set;
    const set=(el,text)=>{setter.call(el,text);filled.set(el,text);touched.delete(el);el.dispatchEvent(new window.Event('input',{bubbles:true}));el.dispatchEvent(new window.Event('change',{bubbles:true}));};
    if(data.username)set(data.username,value.username);
    if(value.auto===true&&(!document.hasFocus()||!visible(data.password)||data.password.value||!sameAction(data.password.form)||data.username.value!==value.username||targetFor(data.username)?.password!==data.password))throw Error('Changed login');
    set(data.password,value.password);ok=true;
   }catch{}
   send('mouse:password-filled',envelope({requestId:value.requestId,targetId:value.targetId,ok}));
  });
  const ready=()=>{active=true;policy=null;send('mouse:password-page-ready',{documentId});};
  on(window,'pagehide',()=>{active=false;policy=null;lastOffer='';focused=null;sentFocus=null;targets.clear();});
  on(window,'pageshow',ready);ready();
  return{dispose(){if(disposed)return;disposed=true;active=false;policy=null;lastOffer='';focused=null;sentFocus=null;targets.clear();for(const remove of listeners)remove();unsubscribe?.();}};
 }
 return{supported,listen};
}
function bundlePagePreload(source){return'const MousePasswordPage = ('+createPasswordPageTools.toString()+')();\n'+source;}
module.exports={createPasswordPageTools,bundlePagePreload};

