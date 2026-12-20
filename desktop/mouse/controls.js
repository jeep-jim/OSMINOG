'use strict';
(()=>{
 const seen=new WeakSet();
 function attach(input){
  if(seen.has(input)||input.closest('.mouse-account-password,.onboarding-password-wrap,.mouse-secret-field')||input.hasAttribute('data-account-secret'))return;
  seen.add(input);
  const wrap=document.createElement('div'),eye=document.createElement('button');
  wrap.className='mouse-secret-field';eye.type='button';eye.className='mouse-eye';
  eye.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path d="M4 4L20 20"/></svg>';
  input.before(wrap);wrap.append(input,eye);
  let timer;
  function toggle(show){
   clearTimeout(timer);
   if(input.type!==(show?'text':'password'))input.type=show?'text':'password';
   eye.setAttribute('aria-pressed',String(show));
   eye.title=document.documentElement.lang==='en'?(show?'Hide password':'Show password'):(show?'Скрыть пароль':'Показать пароль');
   eye.setAttribute('aria-label',eye.title);
   if(show)timer=setTimeout(()=>toggle(false),15000);
  }
  toggle(false);
  eye.onpointerdown=e=>e.preventDefault();
  eye.onclick=e=>{e.preventDefault();e.stopPropagation();toggle(input.type==='password');};
  wrap.addEventListener('focusout',e=>{if(!wrap.contains(e.relatedTarget))toggle(false)});
  wrap.addEventListener('mouse-relock',()=>toggle(false));
 }
 function scan(root){
  if(root.matches?.('input[type=password]'))attach(root);
  root.querySelectorAll?.('input[type=password]').forEach(attach);
 }
 function hide(){document.querySelectorAll('.mouse-secret-field').forEach(w=>w.dispatchEvent(new Event('mouse-relock')))}
 window.addEventListener('blur',hide);document.addEventListener('visibilitychange',hide);
 document.addEventListener('close',hide,true);document.addEventListener('reset',hide,true);
 new MutationObserver(rows=>{for(const row of rows)for(const node of row.addedNodes)if(node.isConnected&&node.nodeType===1)scan(node)}).observe(document.documentElement,{subtree:true,childList:true});
 scan(document);
})();