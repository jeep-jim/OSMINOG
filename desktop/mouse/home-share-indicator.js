'use strict';
(()=>{
 const N=globalThis.MouseNative,bar=document.getElementById('statusbar');
 if(!bar||!N?.onHomeShare||!['darwin','win32'].includes(N.platform))return;
 const holder=document.createElement('div');holder.id='home-share-indicator';holder.hidden=true;
 const open=document.createElement('button'),stop=document.createElement('button'),caption=document.createElement('span'),compact=document.createElement('span'),mark=document.createElement('span');open.type=stop.type='button';
 open.className='home-share-open';stop.className='home-share-stop';stop.textContent='■';
 caption.className='home-share-caption';compact.className='home-share-compact';mark.className='home-share-mark';for(const label of [caption,compact,mark])label.setAttribute('aria-hidden','true');
 const flashIcon=document.querySelector('#flash-button svg');if(flashIcon)mark.append(flashIcon.cloneNode(true));open.append(caption,compact,mark);
 let observedBurrow=null;
 function fit(){
  if(holder.hidden)return;
  const burrow=document.getElementById('desktops-button'),right=document.getElementById('footer-right');
  if(burrow&&burrow!==observedBurrow){if(observedBurrow)sizes.unobserve(observedBurrow);observedBurrow=burrow;sizes.observe(burrow);}
  // Extension pins and their overflow control also occupy the left group.
  // Measure the remaining gap; don't assume a particular font or pin count.
  holder.dataset.fit='label';const origin=holder.getBoundingClientRect().left;
  const edge=Math.min(burrow?.getBoundingClientRect().left??Infinity,right?.getBoundingClientRect().left??bar.getBoundingClientRect().right),available=Math.max(0,Math.floor(edge-origin-4));
  for(const mode of ['label','icon','stop']){holder.dataset.fit=mode;if(holder.getBoundingClientRect().width<=available)break;}
 }
 const sync=state=>{const en=document.documentElement.lang==='en';holder.hidden=state?.active!==true;caption.textContent=en?'Sharing this desk':'Показываю стол';compact.textContent=en?'Sharing':'Показ';open.title=en?'Open Flash and peer preview':'Открыть Флэш и показ собеседника';open.setAttribute('aria-label',caption.textContent+'. '+open.title);stop.title=en?'Stop sharing my desk':'Остановить мой показ';stop.setAttribute('aria-label',stop.title);fit();};
 open.addEventListener('click',()=>N.openFlash().catch(()=>{}));
 stop.addEventListener('click',()=>N.homeShare('stop').then(sync).catch(()=>{}));
 // The center belongs to the fixed burrow. Stay beside the left controls,
 // before the flexible space, rather than following that space into its path.
 holder.append(open,stop);bar.insertBefore(holder,document.getElementById('footer-left')?.nextSibling||bar.firstChild);
 const sizes=new ResizeObserver(fit);for(const element of [bar,document.getElementById('footer-left'),document.getElementById('footer-right')].filter(Boolean))sizes.observe(element);
 // The desktop controller creates the burrow after this module loads.
 new MutationObserver(fit).observe(bar,{childList:true});
 N.onHomeShare(sync);N.homeShare('state').then(sync).catch(()=>{});
})();
