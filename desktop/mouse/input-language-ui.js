'use strict';
function placeMouseInputBubble(anchor,size,screen){
 const rect=value=>value&&['x','y','width','height'].every(key=>Number.isFinite(value[key]))&&value.width>0&&value.height>0;
 if(!anchor||!rect(anchor.field)||!rect(anchor.viewport)||!screen||![screen.width,screen.height,size.width,size.height].every(Number.isFinite))return null;
 const v=anchor.viewport,f=anchor.field,left=Math.max(0,v.x)+8,top=Math.max(0,v.y)+8,right=Math.min(screen.width,v.x+v.width)-8,bottom=Math.min(screen.height,v.y+v.height)-8;
 if(right-left<120||bottom-top<64||f.x+f.width<=left-8||f.x>=right+8||f.y+f.height<=top-8||f.y>=bottom+8)return null;
 const width=Math.min(size.width,right-left),height=Math.min(size.height,bottom-top),above=f.y-10-height,below=f.y+f.height+10;
 let y,placement;if(above>=top){y=above;placement='above';}else if(below+height<=bottom){y=below;placement='below';}else{y=Math.max(top,Math.min(above,bottom-height));placement='within';}
 return{x:Math.max(left,Math.min(f.x+(f.width-width)/2,right-width)),y,width,maxHeight:bottom-top,placement};
}
globalThis.createMouseInputLanguageUI=({N,model:m,layout,status,beforeOpen})=>{
 const button=document.querySelector('#input-language-button'),more=document.querySelector('#input-language-more'),menu=document.createElement('dialog'),bubble=document.createElement('section');
 menu.id='input-language-menu';menu.className='mouse-quick-panel';menu.dataset.nonmodal='true';menu.hidden=true;menu.innerHTML='<header><strong></strong><button type="button" class="mouse-quick-close">×</button></header><div class="input-language-list"></div><p class="input-language-note"></p>';
 bubble.id='input-correction-bubble';bubble.className='mouse-input-bubble';bubble.hidden=true;bubble.setAttribute('role','region');bubble.innerHTML='<div class="input-correction-copy" role="status" aria-live="polite"><strong></strong><p></p><blockquote></blockquote></div><div class="input-correction-actions"><button type="button" data-input-correction="accept" class="primary">ОК</button><button type="button" data-input-correction="reject"></button></div>';
 const anchored=N.platform==='darwin';if(anchored)bubble.dataset.anchor='field';
 document.body.append(menu,bubble);let state={available:false,currentId:'',layouts:[]},proposal=null,closing=false,opening=false,openEpoch=0,busy=false,lastId='',preferred='';
 const en=()=>m.locale==='en',key='mousePreferredInputLayout';try{preferred=localStorage.getItem(key)||'';}catch{}
 const pref='mouseSuggestInputCorrection';
 let enabled=true,lastAlert=0,lastPhrase='',lastOwner='';
 if(anchored){
  try{enabled=localStorage.getItem(pref)!=='off';}catch{}
  const row=document.createElement('label');
  row.className='layout-suggestion-setting';
  row.innerHTML='<input type="checkbox" role="switch" id="mouse-suggest-layout"><span></span>';
  const control=row.querySelector('input');
  control.checked=enabled;
  row.querySelector('span').textContent=en()?'Suggest keyboard layout corrections':'Предлагать автоисправление текста';
  control.onchange=()=>{
   enabled=control.checked;
   try{localStorage.setItem(pref,enabled?'on':'off');}catch{}
   if(!enabled){if(proposal?.source==='page')void decide(false);proposal=null;shell?.invalidate();renderProposal();}
   lastAlert=0;
  };
  menu.prepend(row);
 }
 function alertOnce(value){
  const now=Date.now(),owner=value.source+':'+(value.pageId||'');
  const next=value.original.trim().replace(/\s+/g,' ');
  const fresh=owner!==lastOwner||now-lastAlert>12000||!next.startsWith(lastPhrase)&&!lastPhrase.startsWith(next);
  if(fresh&&now-lastAlert>1200)void N.inputLanguage('correction-alert').catch(()=>{});
  lastAlert=now;lastPhrase=next;lastOwner=owner;
 }
 function short(language,id){
  const code=typeof language==='string'?language.trim().split(/[-_]/)[0].toUpperCase():'';
  if(/^[A-Z]{2,3}$/.test(code)&&code!=='UND')return code;
  if(/^com\.apple\.keylayout\.Russian(?:-PC|-Phonetic)?$/i.test(id))return 'RU';
  if(/^com\.apple\.keylayout\.(US|ABC|British)$/i.test(id))return 'EN';
  return '';
 }
 function badge(node,code){
  const wanted=code||'keyboard';
  if(node.dataset.badge===wanted)return;
  node.dataset.badge=wanted;
  if(code){node.textContent=code;return}
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 18');svg.setAttribute('width','24');svg.setAttribute('height','18');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d','M3 1.5h18q2 0 2 2v11q0 2-2 2H3q-2 0-2-2v-11q0-2 2-2Z M5 5.5h.4m4.2 0h.4m4.2 0h.4m4.2 0h.4 M5 9h.4m4.2 0h.4m4.2 0h.4m4.2 0h.4 M8 12.5h8');
  path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.7');path.setAttribute('stroke-linecap','round');path.setAttribute('fill','none');
  svg.append(path);node.replaceChildren(svg);
 }
 const active=()=>state.layouts.find(x=>x.id===state.currentId)||state.layouts.find(x=>x.active);
 const next=()=>state.layouts.find(x=>x.id!==state.currentId&&x.id===preferred)||state.layouts.find(x=>x.id!==state.currentId&&x.id===lastId)||state.layouts.find(x=>x.id!==state.currentId);
 function position(){
  const r=button.getBoundingClientRect();for(const box of anchored?[menu]:[menu,bubble]){if(box.hidden)continue;box.style.right=Math.max(12,innerWidth-r.right)+'px';box.style.bottom=Math.max(34,innerHeight-r.top+8)+'px';box.style.maxHeight=Math.max(100,r.top-22)+'px';}
  if(!anchored||bubble.hidden)return;
  const a=proposal?.anchor,scope=a?.viewport;
  if(scope){bubble.style.width=Math.min(360,Math.max(0,scope.width-16))+'px';bubble.style.maxHeight=Math.max(0,scope.height-16)+'px';}
  const box=bubble.getBoundingClientRect(),placed=placeMouseInputBubble(a,box,{width:innerWidth,height:innerHeight});
  if(!placed){proposal=null;bubble.hidden=true;return;}
  bubble.style.right='auto';bubble.style.bottom='auto';bubble.style.left=placed.x+'px';bubble.style.top=placed.y+'px';bubble.style.width=placed.width+'px';bubble.style.maxHeight=placed.maxHeight+'px';bubble.dataset.placement=placed.placement;
 }
 function closeMenu({focus=false}={}){if(closing)return;openEpoch++;opening=false;if(menu.hidden)return;closing=true;menu.hidden=true;if(menu.open)menu.close();more.setAttribute('aria-expanded','false');closing=false;layout();if(focus)more.focus({preventScroll:true});}
 function renderState(value){
  if(value&&Array.isArray(value.layouts)){if(state.currentId&&value.currentId!==state.currentId)lastId=state.currentId;state=value;}
  const current=active(),target=next(),available=state.available===true&&!!current;
  const uiLanguage=document.documentElement.lang||m.locale||'en';
  let region;try{region=new Intl.Locale(uiLanguage).maximize().region}catch{}
  badge(button,region||short(uiLanguage,''));button.dataset.language=available?current.language:'';button.dataset.layout=available?current.id:'';button.dataset.available=String(available);button.disabled=busy;
  button.title=available?(en()?'Input: ':'Ввод: ')+current.label+(target?' · '+(en()?'Switch to ':'Переключить на ')+target.label:''):(en()?'Input language is unavailable':'Язык ввода недоступен');button.setAttribute('aria-label',button.title);more.title=en()?'Choose an input language':'Выбрать язык ввода';more.setAttribute('aria-label',more.title);more.disabled=busy;
  if(anchored)menu.querySelector('.layout-suggestion-setting span').textContent=en()?'Suggest keyboard layout corrections':'Предлагать автоисправление текста';
  menu.setAttribute('aria-label',en()?'Input language':'Язык ввода');menu.querySelector('header strong').textContent=en()?'Input language':'Язык ввода';menu.querySelector('.mouse-quick-close').setAttribute('aria-label',en()?'Close input languages':'Закрыть языки ввода');
  const list=menu.querySelector('.input-language-list');list.replaceChildren();
  for(const item of state.layouts){const row=document.createElement('button'),code=document.createElement('span'),name=document.createElement('span'),check=document.createElement('span');row.type='button';row.dataset.inputLayout=item.id;row.setAttribute('aria-pressed',String(item.id===state.currentId));code.className='input-language-code';badge(code,short(item.language,item.id));name.textContent=item.label;check.textContent=item.id===state.currentId?'✓':'';check.setAttribute('aria-hidden','true');row.append(code,name,check);row.onpointerdown=e=>e.preventDefault();row.onclick=()=>void select(item.id,true);list.append(row);}
  menu.querySelector('.input-language-note').textContent=state.available?(state.layouts.length<2?(en()?'Add another keyboard layout in your system settings.':'Добавьте ещё одну раскладку в настройках системы.'):(en()?'The language button switches back in one tap.':'Кнопка языка возвращает прежнюю раскладку одним нажатием.')):(en()?'System input layouts are unavailable in this session.':'Системные раскладки недоступны в этом сеансе.');
  renderProposal();position();
 }
 async function select(id,remember=false,{check=async()=>true,ticket}={}){if(busy)return false;busy=true;renderState();try{if(!await check())return false;const value=await N.inputLanguage('select',{id,...(ticket?{homeShell:{ticket}}:{})});if(!await check())return false;renderState(value);if(value.ok!==true){status(en()?'The system could not switch the keyboard layout.':'Система не смогла переключить раскладку.');return false;}if(remember){preferred=id;if(m.privateMode===false)try{localStorage.setItem(key,id);}catch{}}renderState(value);closeMenu();return true;}catch(error){status(error.message);return false;}finally{busy=false;renderState();}}
 let presented=null;
 function renderProposal(){
  if(anchored&&proposal?.source==='page'&&!proposal.inlineFallback){
   bubble.hidden=true;
   if(presented!==proposal){
    const item=presented=proposal;
    const fallback=()=>{
     if(proposal!==item)return;
     item.inlineFallback=true;
     renderProposal();
    };
    N.inputLanguage('present-correction',{token:item.token,en:en()})
     .then(ok=>{if(!ok)fallback()},fallback);
   }
   return;
  }
  presented=null;
  bubble.hidden=!proposal;if(!proposal){layout();return;}
  bubble.setAttribute('aria-label',en()?'Keyboard layout correction':'Исправление раскладки');bubble.querySelector('strong').textContent=en()?'Looks like the wrong layout':'Похоже, выбрана другая раскладка';bubble.querySelector('p').textContent=!['en','ru'].includes(proposal.to)?(en()?'Apply layout ':'Применить раскладку ')+proposal.to.toUpperCase()+'?':en()?(proposal.to==='ru'?'Replace with Russian text?':'Replace with English text?'):(proposal.to==='ru'?'Заменить на русский текст?':'Заменить на английский текст?');
  bubble.querySelector('blockquote').textContent=proposal.replacement.length>180?proposal.replacement.slice(0,179)+'…':proposal.replacement;bubble.querySelector('[data-input-correction=accept]').textContent=anchored?(en()?'Apply':'Применить'):(en()?'OK':'ОК');bubble.querySelector('[data-input-correction=reject]').textContent=anchored?(en()?'Cancel':'Отменить'):(en()?'Keep it':'Оставить');position();layout();
 }
 const shellAnchor=raw=>raw?{field:{x:(raw.x-raw.offsetX)*raw.scale,y:(raw.y-raw.offsetY)*raw.scale,width:raw.width*raw.scale,height:raw.height*raw.scale},viewport:{x:0,y:0,width:innerWidth,height:innerHeight}}:null;
 function suggest(source,value){
  if(!enabled)return;
  if(value?.nativeResult){void reportDecision(value.nativeResult).catch(error=>status(error.message));return;}
  if(typeof value?.decision==='boolean'){
   if(proposal?.source==='page'&&proposal.token===value.token)void decide(value.decision);
   return
  }
  if(!value){if(proposal?.source===source){lastOwner='';proposal=null;renderProposal();}return;}if(!value.token||typeof value.replacement!=='string'||typeof value.original!=='string'||anchored&&source==='page'&&value.desktopId&&value.desktopId!==m.desktopId)return;proposal={...value,source,...(anchored&&source==='shell'?{anchor:shellAnchor(value.anchor)}:{})};closeMenu();
  renderProposal();if(anchored&&proposal&&(!bubble.hidden||presented===proposal))alertOnce(proposal);
 }
 const shell=globalThis.MouseInputCorrection?.listen({document,window,anchored,suspended:()=>!enabled||globalThis.MouseCapturePriority?.active()===true,onSuggestion:value=>suggest('shell',value),onGeometry:value=>{if(proposal?.source==='shell'&&proposal.token===value.token){proposal.anchor=shellAnchor(value.anchor);position();layout();}}});
 async function reportDecision(result){if(result?.ok){const target=state.layouts.find(x=>x.language?.split(/[-_]/)[0]===result.to);if(target&&target.id!==state.currentId)await select(target.id);status(en()?'Keyboard layout corrected':'Раскладка текста исправлена');}else status(en()?'The text changed. The suggestion was cancelled.':'Текст уже изменился. Предложение отменено.');}
 async function decide(accept){const current=proposal;if(!current||busy)return;lastOwner='';proposal=null;renderProposal();try{const result=current.source==='shell'?(accept?shell.accept(current.token):shell.reject(current.token)):await N.inputLanguage(accept?'accept':'reject',{token:current.token});if(accept)await reportDecision(result);}catch(error){status(error.message);}}
 for(const b of bubble.querySelectorAll('button')){b.onpointerdown=e=>e.preventDefault();b.onclick=()=>void decide(b.dataset.inputCorrection==='accept');}
 if(anchored)document.addEventListener('wheel',event=>{
  const current=proposal,v=current?.anchor?.viewport;
  if(current?.source!=='page'||bubble.hidden||!v||!event.isTrusted||event.defaultPrevented||!event.cancelable||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey||bubble.contains(event.target)||event.clientX<v.x||event.clientY<v.y||event.clientX>=v.x+v.width||event.clientY>=v.y+v.height)return;
  const scale=event.deltaMode===1?16:event.deltaMode===2?v.height:event.deltaMode===0?1:0;if(!scale||![event.deltaX,event.deltaY].every(Number.isFinite))return;
  event.preventDefault();event.stopImmediatePropagation();
  void N.inputLanguage('scroll',{token:current.token,x:event.clientX,y:event.clientY,deltaX:Math.max(-1024,Math.min(1024,event.deltaX*scale)),deltaY:Math.max(-1024,Math.min(1024,event.deltaY*scale))}).catch(()=>{});
 },{capture:true,passive:false});
 async function openMenu({check=async()=>true}={}){if(!menu.hidden||opening)return closeMenu();const epoch=++openEpoch;opening=true;try{if(proposal)await decide(false);if(epoch!==openEpoch||!await check())return;await beforeOpen?.();if(epoch!==openEpoch||!await check())return;const value=await N.inputLanguage('state');if(epoch!==openEpoch||!await check())return;renderState(value);menu.hidden=false;menu.show();position();more.setAttribute('aria-expanded','true');layout();}finally{if(epoch===openEpoch)opening=false;}}
 async function homeAction(kind,value='',{check=async()=>true,ticket}={}){
  if(!await check())return false;
  if(kind==='open'){if(menu.hidden)await openMenu({check});return await check()&&!menu.hidden&&menu.open&&more.getAttribute('aria-expanded')==='true';}
  if(kind!=='select'||typeof value!=='string'||!value.trim()||value.length>200)return false;
  const current=await N.inputLanguage('state');if(!await check()||current.available!==true)return false;
  const exact=current.layouts.filter(item=>item.id===value||item.label===value);
  const matches=exact.length?exact:current.layouts.filter(item=>item.language===value||item.language?.split(/[-_]/)[0]===value);
  if(matches.length!==1)return false;const id=matches[0].id;
  if(!await select(id,true,{check,ticket}))return false;
  const after=await N.inputLanguage('state');return await check()&&after.available===true&&after.currentId===id;
 }
 button.onpointerdown=e=>e.preventDefault();button.onclick=()=>{const target=next();if(state.available&&target)void select(target.id);else void openMenu().catch(error=>status(error.message));};button.oncontextmenu=e=>{e.preventDefault();void openMenu().catch(error=>status(error.message));};more.onclick=()=>void openMenu().catch(error=>status(error.message));
 menu.querySelector('.mouse-quick-close').onclick=()=>closeMenu({focus:true});menu.addEventListener('close',()=>closeMenu());
 document.addEventListener('click',e=>{
  if(menu.contains(e.target)||bubble.contains(e.target)||button.contains(e.target)||more.contains(e.target))return;
  if(!menu.hidden||opening)closeMenu();
  // A layout suggestion also floats above native pages. Outside dismissal
  // rejects only this proposal; it must never apply or alter the typed text.
  if(proposal)void decide(false);
 });document.addEventListener('keydown',e=>{if(e.key==='Escape'&&(!menu.hidden||opening||proposal)){e.preventDefault();e.stopImmediatePropagation();if(!menu.hidden||opening)closeMenu({focus:true});if(proposal)void decide(false);}},true);
 const unsubscribe=N.onInputLanguage?.(renderState),unsubscribeSuggestion=N.onInputSuggestion?.(value=>suggest('page',value));N.onPreviewsCleared?.(()=>{if(presented&&proposal===presented)void decide(false);closeMenu();shell?.invalidate('context');proposal=null;renderProposal();});window.addEventListener('resize',()=>{position();if(!bubble.hidden||!menu.hidden)layout();});window.addEventListener('beforeunload',()=>{shell?.dispose();unsubscribe?.();unsubscribeSuggestion?.();},{once:true});
 globalThis.MouseLocale?.onChange?.(()=>renderState());
 badge(button,'');
 if(N.inputLanguage)void N.inputLanguage('state').then(renderState).catch(()=>renderState());else renderState();
 return{homeAction,sync:()=>renderState(),close:async()=>{closeMenu();if(proposal)await decide(false);},bounds:()=>!bubble.hidden?bubble.getBoundingClientRect():!menu.hidden?menu.getBoundingClientRect():null,get state(){return state;},get suggestion(){return proposal;}};
};
if(typeof module==='object'&&module.exports)module.exports={placeMouseInputBubble};
