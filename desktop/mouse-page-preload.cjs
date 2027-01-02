'use strict';
// The only page-visible API reports progress for this page. It grants no browser,
// terminal, file, or other-tab access. Native image drag still requires a gesture.
const {ipcRenderer,contextBridge,webFrame,webUtils}=require('electron');
// A restored document can render its poster, but must wait for its own user.
if(process.argv?.includes('--mouse-restored-page')&&typeof window!=='undefined'){
 const stop=event=>{
  const el=event.target;
  if(el instanceof HTMLMediaElement&&!el.paused)el.pause();
 };
 const unlock=event=>{
  if(!event.isTrusted||event.type==='keydown'&&['Shift','Alt','Control','Meta','Tab','Escape'].includes(event.key))return;
  for(const name of ['play','playing'])window.removeEventListener(name,stop,true);
  for(const name of ['pointerdown','keydown','touchstart'])window.removeEventListener(name,unlock,true);
 };
 for(const name of ['play','playing'])window.addEventListener(name,stop,true);
 for(const name of ['pointerdown','keydown','touchstart'])window.addEventListener(name,unlock,true);
}
// Install before page scripts/paint. This remains in the isolated preload and
// changes only native scrollbars; no new bridge or page-callable method exists.
if(typeof location!=='undefined'&&/^https?:$/.test(location.protocol)&&typeof webFrame?.insertCSS==='function'){
 webFrame.insertCSS(MouseScrollbarCSS,{cssOrigin:'user'});
}
if(process.isMainFrame){
// Trackpad pull-to-refresh. Observe only; never cancel Chromium scrolling.
function installMousePullRefresh(){
 const threshold=128;
 let active=null,last=-Infinity,retired=0,refreshing=false;
 function atTop(){
  return !document.hidden&&!document.fullscreenElement&&window.scrollY<=0&&
   (document.scrollingElement?.scrollTop||0)<=0&&(window.visualViewport?.scale||1)===1;
 }
 function eligible(event){
  if(!atTop()||event.defaultPrevented||event.deltaMode!==0||event.buttons||event.ctrlKey||event.altKey||event.metaKey||event.shiftKey)return false;
  for(const node of event.composedPath()){
   if(node===document.scrollingElement||node===document.documentElement)break;
   if(node.nodeType!==1)continue;
   if(node.isContentEditable||node.matches('input,textarea,select,video,canvas,iframe,object,embed,[role="textbox"],[role="dialog"],[role="listbox"]'))return false;
   if(node.scrollHeight>node.clientHeight+1&&/^(auto|scroll|overlay)$/.test(getComputedStyle(node).overflowY))return false;
  }
  return true;
 }
 function draw(p){
  if(p.distance<10&&!p.node)return;
  if(!p.node){
   const host=document.createElement('div');
   host.setAttribute('aria-hidden','true');
   host.style.cssText='all:initial!important;position:fixed!important;top:0!important;left:50%!important;width:0!important;height:0!important;pointer-events:none!important;z-index:2147483647!important';
   const root=host.attachShadow({mode:'closed'}),disc=document.createElement('div');
   disc.style.cssText='display:grid;place-items:center;width:38px;height:38px;border-radius:50%;background:'+(matchMedia('(prefers-color-scheme:dark)').matches?'#283446':'#fff')+';box-shadow:0 4px 18px #09162b35;transform:translate(-50%,-46px);opacity:0;color:#5498ef';
   const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
   svg.setAttribute('viewBox','0 0 24 24');svg.style.cssText='width:22px;height:22px';
   for(const [k,v] of Object.entries({d:'M20 10a8 8 0 1 0-1 6M20 4v6h-6',fill:'none',stroke:'currentColor','stroke-width':'2','stroke-linecap':'round','stroke-linejoin':'round'}))path.setAttribute(k,v);
   svg.append(path);disc.append(svg);root.append(disc);document.documentElement.append(host);
   Object.assign(p,{node:host,disc,svg,reduced:matchMedia('(prefers-reduced-motion:reduce)').matches});
  }
  if(!p.reduced){p.disc.style.transition='transform 85ms ease-out,opacity 90ms,color 120ms';p.svg.style.transition='transform 85ms ease-out';}
  const ratio=p.distance/threshold;
  p.disc.style.opacity=String(Math.min(1,ratio*2));
  p.disc.style.color=ratio>=1?'#28bc91':'#5498ef';
  p.disc.style.transform='translate(-50%,'+(p.reduced?14:-43+85*(1-Math.exp(-ratio*1.65)))+'px)';
  p.svg.style.transform='rotate('+(p.reduced?0:Math.min(1,ratio)*300-300)+'deg)';
 }
 function finish(commit=false){
  const p=active;if(!p)return;
  active=null;retired=p.id||retired;clearTimeout(p.timer);
  if(p.node){
   const duration=p.reduced?0:220;
   if(commit&&!p.reduced)p.svg.animate([{transform:'rotate(0deg)'},{transform:'rotate(360deg)'}],{duration:580,iterations:Infinity});
   p.disc.animate([{opacity:1,transform:p.disc.style.transform},{opacity:0,transform:'translate(-50%,-46px)'}],{duration,delay:commit?200:0,easing:'cubic-bezier(.2,.7,.3,1)',fill:'forwards'});
   setTimeout(()=>p.node.remove(),commit?450:duration);
  }
  if(commit&&p.url===location.href&&atTop()){
   refreshing=true;setTimeout(()=>{refreshing=false;},1500);location.reload();
  }
 }
 async function observe(p){
  try{
   const phase=await ipcRenderer.invoke('mouse:pull-phase');
   if(active!==p)return;
   if(!phase||!atTop()||location.href!==p.url||phase.id===retired||performance.now()-p.start>12000)return finish();
   if(!p.id){if(!phase.held||!phase.fresh)return finish();p.id=phase.id;}
   if(p.id!==phase.id)return finish();
   if(!phase.held)return finish(phase.released&&p.armed&&p.distance>=threshold);
   p.armed=p.distance>=threshold&&p.count>=4&&p.lastMove-p.start>=90;draw(p);p.timer=setTimeout(()=>observe(p),p.distance?24:45);
  }catch{if(active===p)finish();}
 }
 window.addEventListener('wheel',event=>{
  if(!event.isTrusted||refreshing)return;
  const now=performance.now(),gap=now-last;last=now;
  const dy=-event.deltaY,dx=Math.abs(event.deltaX);
  if(!dy&&!dx)return;
  // Avoid style and scroll geometry reads on normal wheel and inertial events.
  if(!active&&(gap<280||dy<=0||dy>32))return;
  if(!eligible(event)||dx>Math.abs(dy)*.75)return finish();
  if(!active){
   if(gap<280||dy<=0)return;
   active={id:0,url:location.href,start:now,count:0,distance:0};
   observe(active);
  }
  const p=active;
  if(!p)return;
  p.distance=Math.min(178,Math.max(0,p.distance+Math.min(26,dy)));
  if(dy>0){p.count++;p.lastMove=now;}
  if(!p.distance)return finish();
  if(p.id){if(dy<0)p.armed=false;draw(p);}
 },{passive:true});
 for(const type of ['blur','pagehide','pointerdown','keydown','visibilitychange','popstate','hashchange'])window.addEventListener(type,()=>finish(),true);
}
if(process.platform==='darwin'&&typeof window!=='undefined'&&typeof location!=='undefined'&&/^https?:$/.test(location.protocol))installMousePullRefresh();

// Mouse password visibility: never read, copy or transmit field contents.
function installMousePasswordEye(){
 let remove=()=>{};
 document.addEventListener('focusin',event=>{
  remove();
  const input=event.target;
  if(!event.isTrusted||input.localName!=='input'||input.type!=='password'||input.disabled||input.readOnly)return;
  const parent=input.parentElement;
  if(!parent||parent.querySelector('[aria-label*="password" i]:not(input),[aria-label*="парол" i]:not(input),[class*="eye" i],button[aria-pressed]'))return;
  const rect=input.getBoundingClientRect();
  if(rect.width<96||rect.height<24||!document.documentElement)return;
  const host=document.createElement('div');
  const shadow=host.attachShadow({mode:'closed'}),button=document.createElement('button');
  button.type='button';button.tabIndex=-1;
  button.title=navigator.language.startsWith('ru')?'Удерживайте, чтобы показать пароль':'Hold to show password';
  button.setAttribute('aria-label',button.title);
  button.style.cssText='all:initial;display:grid;place-items:center;width:100%;height:100%;cursor:pointer;color:inherit';
  button.innerHTML='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
  shadow.append(button);
  const size=Math.min(30,rect.height-2);
  host.style.cssText='all:initial;position:fixed;z-index:2147483646;display:block;width:'+size+'px;height:'+size+'px;color:'+getComputedStyle(input).color;
  const original=input.style.getPropertyValue('padding-right'),priority=input.style.getPropertyPriority('padding-right');
  const pad=getComputedStyle(input).boxSizing==='border-box'&&parseFloat(getComputedStyle(input).paddingRight)<42;
  if(pad)input.style.setProperty('padding-right','42px','important');
  let timer,visible=false,frame,observer;
  function hide(){
   clearTimeout(timer);
   if(visible&&input.type==='text')input.type='password';
   visible=false;
  }
  const abort=new AbortController(),options={capture:true,signal:abort.signal};
  remove=()=>{
   hide();abort.abort();observer?.disconnect();cancelAnimationFrame(frame);host.remove();
   if(pad&&input.style.paddingRight==='42px')input.style.setProperty('padding-right',original,priority);
   remove=()=>{};
  };
  function position(){
   if(!input.isConnected||document.activeElement!==input||(!visible&&input.type!=='password'))return remove();
   const r=input.getBoundingClientRect(),x=r.right-size-10,y=r.top+(r.height-size)/2;
   host.style.left=x+'px';host.style.top=y+'px';
   const top=document.elementFromPoint(x-1,y+size/2);
   host.style.visibility=top===input?'visible':'hidden';
   if(top!==input)hide();
  }
  function schedule(){
   cancelAnimationFrame(frame);frame=requestAnimationFrame(position);
  }
  button.addEventListener('pointerdown',e=>{
   position();
   if(!host.isConnected||host.style.visibility==='hidden')return;
   if(!e.isTrusted||e.button!==0||document.activeElement!==input||input.type!=='password')return;
   e.preventDefault();button.setPointerCapture(e.pointerId);
   visible=true;input.type='text';timer=setTimeout(hide,5000);
  });
  for(const name of ['pointerup','pointercancel','lostpointercapture','keydown','beforeinput'])window.addEventListener(name,hide,options);
  for(const name of ['blur','pagehide','visibilitychange'])window.addEventListener(name,remove,options);
  input.addEventListener('blur',remove,options);
  observer=new ResizeObserver(schedule);observer.observe(input);
  for(const name of ['resize','scroll','transitionend','animationend'])window.addEventListener(name,schedule,options);
  document.documentElement.append(host);position();
 },true);
}
if(typeof document?.elementFromPoint==='function'&&location.protocol==='https:')installMousePasswordEye();
// End Mouse password visibility

 if(typeof MouseTranslationPage!=='undefined'&&typeof location!=='undefined'&&/^https?:$/.test(location.protocol)&&!process.argv?.includes('--mouse-private-page')){
  MouseTranslationPage.install({ipcRenderer,webFrame,window,document,location,crypto:globalThis.crypto});
 }
 // Finder drops belong to this real gesture, not to a page-callable bridge.
 // Existing site upload targets and cancelled drop handlers retain ownership.
 if(process.platform==='darwin'&&typeof window!=='undefined'&&typeof location!=='undefined'&&/^https?:$/.test(location.protocol)){
  const uploadTarget=event=>(event.composedPath?.()||[event.target]).some(node=>node?.isContentEditable||node?.matches?.('input,textarea,[contenteditable],[role="textbox"]'));
  window.addEventListener('dragover',event=>{if(event.isTrusted&&!event.defaultPrevented&&!uploadTarget(event)&&Array.from(event.dataTransfer?.types||[]).includes('Files'))event.preventDefault();});
  window.addEventListener('drop',event=>{
   if(!event.isTrusted||event.defaultPrevented||uploadTarget(event))return;
   const files=Array.from(event.dataTransfer?.files||[]);if(!files.length)return;
   event.preventDefault();
   try{const paths=files.slice(0,7).map(file=>webUtils.getPathForFile(file));if(paths.every(path=>!!path))ipcRenderer.send('mouse:document-drop',paths);}catch{}
  });
 }
 if((process.platform==='darwin'||process.platform==='win32'||process.platform==='linux')&&typeof MousePasswordPage!=='undefined'&&!process.argv?.includes('--mouse-private-page')){
  let passwords=null;const beginPasswords=()=>{if(!passwords)passwords=MousePasswordPage.listen({document,window,send:(channel,value)=>ipcRenderer.send(channel,value),subscribe:receive=>{
   const policy=(_event,value)=>receive('policy',value),fill=(_event,value)=>receive('fill',value);ipcRenderer.on('mouse:password-policy',policy);ipcRenderer.on('mouse:password-fill',fill);return()=>{ipcRenderer.removeListener('mouse:password-policy',policy);ipcRenderer.removeListener('mouse:password-fill',fill);};
  }});};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',beginPasswords,{once:true});else beginPasswords();
 }

 if(typeof MousePageTheme!=='undefined'&&typeof window!=='undefined'&&typeof location!=='undefined'&&MousePageTheme.isSupported(location.href)){
  MousePageTheme.listen({document,window,platform:process.platform,readState:()=>ipcRenderer.invoke('mouse:page-theme-state'),subscribe:receive=>{
   const listener=(_event,value)=>receive(value);ipcRenderer.on('mouse:page-theme-state',listener);return()=>ipcRenderer.removeListener('mouse:page-theme-state',listener);
  }});
 }
 if(typeof MouseInputCorrection!=='undefined'&&typeof window!=='undefined'&&/^https?:$/.test(location.protocol)){
  let correction=null,suggestion=null,host=null,box=null,pressed=null,preview=null,english=false;
  const inline=process.platform==='darwin';
  const editorActive=()=>document.visibilityState==='visible'&&document.hasFocus()&&
   (document.activeElement?.isContentEditable||document.activeElement?.matches?.('input,textarea')||document.activeElement?.shadowRoot?.activeElement!=null);
  const hideChoice=()=>{host?.remove();host=null;box=null;pressed=null;preview=null;};
  function placeChoice(){
   if(!host||!suggestion)return;
   const a=suggestion.anchor,ww=a.viewportWidth,wh=a.viewportHeight;
   const width=Math.min(360,ww-12),height=Math.min(144,wh-12,Math.max(82,a.y-12,wh-a.y-a.height-12));
   const left=Math.max(6,Math.min(ww-width-6,a.x+a.width/2-width/2));
   const top=Math.max(6,Math.min(wh-height-6,a.y>=height+10?a.y-height-8:a.y+a.height+8));
   for(const [k,n] of Object.entries({left,top,width,height})){
    const px=Math.round(n)+'px';
    if(host.style.getPropertyValue(k)!==px)host.style.setProperty(k,px,'important');
   }
  }
  function showChoice(en){
   if(!suggestion||!editorActive()||!document.documentElement)return;
   english=en;
   if(host?.isConnected){
    if(preview.textContent!==suggestion.replacement)preview.textContent=suggestion.replacement;
    placeChoice();return;
   }
   hideChoice();
   // No BrowserWindow, WebContentsView, dialog, tab stop or focus() call.
   host=document.createElement('aside');
   host.setAttribute('data-mouse-layout-preview','');
   host.setAttribute('contenteditable','false');
   host.style.cssText='all:initial!important;display:block!important;position:fixed!important;z-index:2147483647!important;pointer-events:auto!important;isolation:isolate!important;direction:ltr!important;animation:none!important;transition:none!important;';
   const root=host.attachShadow({mode:'closed'});
   function node(parent,tag,css,label){
    const el=document.createElement(tag);el.style.cssText=css;if(label)el.textContent=label;parent.append(el);return el;
   }
   box=node(root,'section','box-sizing:border-box;height:100%;display:flex;flex-direction:column;gap:5px;padding:9px 12px;border-radius:12px;background:#422f61;color:white;font:13px system-ui;box-shadow:0 4px 18px #0003;user-select:none');
   node(box,'strong','font-size:12px',en?'Wrong keyboard layout?':suggestion.to==='ru'?'Заменить на русский текст?':'Заменить на английский текст?');
   preview=node(box,'p','min-height:0;flex:1;margin:0;white-space:pre-wrap;overflow:auto;overflow-wrap:anywhere;padding:4px 7px;background:#ffffff19;border-radius:6px',suggestion.replacement);
   const footer=node(box,'footer','display:flex;justify-content:flex-end;gap:7px');
   for(const yes of [false,true]){
    const b=node(footer,'button','cursor:pointer;border:0;min-width:0;overflow:hidden;border-radius:7px;font:600 12px system-ui;padding:6px 10px;'+(yes?'background:#a5ebc4;color:#103321':'background:#695680;color:white'),yes?(en?'Apply':'Применить'):(en?'Cancel':'Отменить'));
    b.type='button';b.tabIndex=-1;
    b.addEventListener('pointerdown',e=>{
     if(!e.isTrusted||!e.isPrimary||e.button!==0)return;
     e.preventDefault();e.stopPropagation();pressed={b,id:e.pointerId,token:suggestion?.token};
    });
    b.addEventListener('pointerup',e=>{
     const p=pressed;pressed=null;
     if(!e.isTrusted||!e.isPrimary||e.button!==0||!p||p.b!==b||p.id!==e.pointerId||p.token!==suggestion?.token||!editorActive()||!host?.isConnected||root.elementFromPoint(e.clientX,e.clientY)!==b)return;
     e.preventDefault();e.stopPropagation();
     const token=yes?correction.prepareChoice(p.token):p.token;
     if(token)ipcRenderer.send('mouse:layout-inline-choice',token,yes,!!editorActive());
    });
   }
   root.addEventListener('pointercancel',()=>{pressed=null});
   root.addEventListener('mousedown',e=>e.preventDefault(),true);
   root.addEventListener('click',e=>{e.preventDefault();e.stopPropagation()},true);
   placeChoice();document.documentElement.appendChild(host);
  }
  const startCorrection=()=>{if(!correction)correction=MouseInputCorrection.listen({document,window,anchored:inline,onSuggestion:value=>{
   if(inline){
    const prior=suggestion;suggestion=value;
    if(!value||!prior||prior.to!==value.to)hideChoice();
    else if(host?.isConnected){
     if(pressed){
      if(prior.original===value.original&&prior.replacement===value.replacement)pressed.token=value.token;
      else pressed=null;
     }
     showChoice(english);
    }
   }
   ipcRenderer.send('mouse:input-correction-proposal',inline&&value?{...value,inline:true,editorActive:!!editorActive()}:value);
  },onGeometry:value=>{
   if(inline&&suggestion?.token===value.token){suggestion={...suggestion,anchor:value.anchor};placeChoice()}
   ipcRenderer.send('mouse:input-correction-geometry',value)
  }});};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',startCorrection,{once:true});else startCorrection();
  window.addEventListener('pageshow',startCorrection);window.addEventListener('pagehide',()=>{correction?.dispose();correction=null;});
  document.addEventListener('focusin',event=>{
   if(!event.isTrusted)return;
   const target=event.composedPath?.()[0]||event.target;
   if(target?.matches?.('input,textarea,[contenteditable="true"],[contenteditable=""]')||target?.isContentEditable)ipcRenderer.send('mouse:input-focus');
  },true);
  ipcRenderer.on('mouse:input-correction-command',async(_event,value)=>{
   if(inline&&value?.action==='present'&&suggestion&&value.token===suggestion.token){showChoice(value.en===true);return}
   if(!value||!['accept','reject',...(process.platform==='darwin'?['invalidate']:[])].includes(value.action)||typeof value.token!=='string')return;
   let result={ok:false,reason:'stale-target'};
   // Use the original 6.0.63 edit transaction for pages and the shell alike.
   // It respects beforeinput cancellation and validates the exact range before fallback.
   try{if(correction&&(!inline||value.action!=='accept'||editorActive()))result=correction[value.action==='invalidate'?'cancel':value.action](value.token);}catch{result={ok:false,reason:'stale-target'};}
   if(value.requestId)ipcRenderer.send('mouse:input-correction-result',{token:value.token,requestId:value.requestId,result});
  });
 }
 if(typeof MousePageInteractions!=='undefined'&&typeof window!=='undefined'&&/^https?:$/.test(location.protocol)){
  let interactions=null;const beginInteractions=()=>{if(!interactions)interactions=MousePageInteractions.listen({document,window,send:(channel,value)=>ipcRenderer.send(channel,value)});};
  beginInteractions();window.addEventListener('pageshow',beginInteractions);window.addEventListener('pagehide',()=>{interactions?.dispose();interactions=null;});
 }
 let taskContext=null,documentActive=true,documentVersion=0;
 const resetTaskContext=()=>{taskContext=null;documentVersion++;};
 const context=()=>{
  if(!documentActive)return Promise.reject(Error('Страница задачи уже закрыта'));
  if(!taskContext){const pending=ipcRenderer.invoke('mouse:page-progress-context');taskContext=pending;pending.catch(()=>{if(taskContext===pending)taskContext=null;});}
  return taskContext;
 };
 const updateProgress=async(percent,statusText,options={})=>{
  const version=documentVersion,owner=await context();if(!documentActive||version!==documentVersion)throw Error('Страница задачи уже изменилась');
  return ipcRenderer.invoke('mouse:page-progress',{percent,statusText,taskId:options?.taskId,phase:options?.phase,etaSeconds:options?.etaSeconds,documentToken:owner.documentToken});
 };
 // Electron refuses to bind over an existing main-world property. Wait until
 // the site's initial scripts ran, and leave its own `browser` namespace alone.
 const browserAlias=()=>{try{contextBridge.exposeInMainWorld('browser',Object.freeze({setProgress:updateProgress}));}catch{/* The page owns an existing browser namespace. */}};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',browserAlias,{once:true});else browserAlias();
 if(typeof window!=='undefined'){
  window.addEventListener('pagehide',()=>{documentActive=false;resetTaskContext();});
  window.addEventListener('pageshow',()=>{documentActive=true;});
 }
  if(typeof MouseDesktopWheel!=='undefined'&&typeof window!=='undefined'&&/^https?:$/.test(location.protocol)){
    let wheel=null;const start=()=>{if(!wheel)wheel=MouseDesktopWheel.listen({window,scope:()=>{
      const full=document.fullscreenElement;
      if(!full)return 'page';
      if(/(^|\.)figma\.com\.?$/i.test(location.hostname))return null;
      const video=full.matches('video')?full:full.querySelector('video');
      return video?.videoWidth&&video.getClientRects().length?'video-grid':null;
    },send:value=>ipcRenderer.send('mouse:desktop-wheel',value)});};
    start();window.addEventListener('pageshow',start);window.addEventListener('pagehide',()=>{wheel?.dispose();wheel=null;});
  }
 // The activity observer is lexical to this isolated preload. Only its small
 // presentation packet reaches main; it is not a page-callable browser API.
 if(typeof location!=='undefined'&&/^https?:$/.test(location.protocol)&&!process.argv?.includes('--mouse-private-page')){
  let activity=null;
  const start=()=>{if(!activity)activity=MousePageActivity.observe({document,window,send:value=>{
   const version=documentVersion;void context().then(owner=>{if(documentActive&&version===documentVersion)ipcRenderer.send('mouse:page-activity',{...value,documentToken:owner.documentToken});}).catch(()=>{});
  }});};
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
  window.addEventListener('pageshow',start);
  window.addEventListener('pagehide',()=>{activity?.dispose();activity=null;});
  ipcRenderer.on('mouse:page-activity-resync',()=>{resetTaskContext();activity?.refresh();});
 }
 let inFlight=false;
 document.addEventListener('dragstart',event=>{
  if(inFlight||!event.isTrusted||event.defaultPrevented)return;
  const img=event.composedPath().find(node=>node instanceof HTMLImageElement);
  if(!img||!img.complete||!img.naturalWidth||img.naturalWidth*img.naturalHeight>16000000)return;
  const box=img.getBoundingClientRect();if(box.width<8||box.height<8||event.clientX<box.left||event.clientX>box.right||event.clientY<box.top||event.clientY>box.bottom)return;
  let src=img.currentSrc||img.src;if(!/^(https?:|blob:|data:image\/)/i.test(src))return;
  try{const canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;canvas.getContext('2d').drawImage(img,0,0);src=canvas.toDataURL('image/png');}catch{}
  if(src.length>24*1024*1024||src.startsWith('blob:'))return;
  event.preventDefault();inFlight=true;
  ipcRenderer.invoke('mouse:image-drag',{src}).catch(()=>{}).finally(()=>{inFlight=false;});
 },true);
}
