'use strict';
(()=>{
 const N=globalThis.MouseNative,bar=document.getElementById('statusbar');
 if(!bar||!N?.onHomeShare||!['darwin','win32'].includes(N.platform))return;
 const holder=document.createElement('div');holder.id='home-share-indicator';holder.hidden=true;
 const open=document.createElement('button'),stop=document.createElement('button');open.type=stop.type='button';
 open.className='home-share-open';stop.className='home-share-stop';stop.textContent='■';
 const sync=state=>{const en=document.documentElement.lang==='en';holder.hidden=state?.active!==true;open.textContent=en?'Sharing this desk':'Показываю стол';open.title=en?'Open Flash and peer preview':'Открыть Флэш и показ собеседника';stop.title=en?'Stop sharing my desk':'Остановить мой показ';stop.setAttribute('aria-label',stop.title);};
 open.addEventListener('click',()=>N.openFlash().catch(()=>{}));
 stop.addEventListener('click',()=>N.homeShare('stop').then(sync).catch(()=>{}));
 holder.append(open,stop);bar.insertBefore(holder,document.getElementById('footer-right'));
 N.onHomeShare(sync);N.homeShare('state').then(sync).catch(()=>{});
})();
