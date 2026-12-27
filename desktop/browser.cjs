'use strict';
const {WebContentsView,View,session,dialog,clipboard,Menu}=require('electron');
const {randomUUID}=require('node:crypto');
const {homeShellGuard}=require('./mouse-home-native-guard.cjs');
const PROVIDERS={chatgpt:'https://chatgpt.com/',claude:'https://claude.ai/',gemini:'https://gemini.google.com/',deepseek:'https://chat.deepseek.com/'};
// Google may decline embedded sign-in. Never forward an OAuth URL or session.
function watchChatSignIn(wc,owner,win,privateMode,locale="ru"){
 const login='https://chatgpt.com/auth/login';
 const origin=url=>{try{return new URL(url).origin}catch{return ''}};
 const google='https://accounts.google.com';
 let fromChat=false,shown=false,checking=false,epoch=0;
 const note=url=>{
  const host=origin(url);
  if(host===google)return;
  fromChat=['https://chatgpt.com','https://auth.openai.com'].includes(host);
  shown=false
 };
 wc.on('will-redirect',(_event,url,_inPlace,main)=>{if(main&&origin(url)==='https://auth.openai.com')note(url)});
 wc.on('did-navigate',(_,url)=>{epoch++;note(url)});
 wc.on('did-navigate-in-page',(_,url,main)=>{if(main){epoch++;note(url);void check()}});
 const retry=()=>{
  const ticket=epoch;
  if(wc.isDestroyed()||origin(wc.getURL())!==google)return;
  void check();
  for(const delay of [800,2800,6500])setTimeout(()=>{if(epoch===ticket&&!wc.isDestroyed())void check()},delay).unref();
 };
 wc.on('did-finish-load',retry);
 wc.on('focus',()=>{if(!wc.isDestroyed())void check()});
 async function check(){
  const ticket=epoch;
  const live=()=>ticket===epoch&&!wc.isDestroyed()&&!win.isDestroyed()&&owner()&&origin(wc.getURL())===google;
  if(shown||checking||!live()||!wc.isFocused()||!win.isFocused())return;
  const u=new URL(wc.getURL());
  const rejected=/^\/(?:v\d+\/)?signin\/(?:rejected|denied)(?:\/|$)/i.test(u.pathname);
  if(!fromChat&&origin(u.searchParams.get('app_domain'))==='https://auth.openai.com')fromChat=true;
  if(!fromChat)return;
  checking=true;
  try{
   const denied=rejected||await wc.mainFrame.executeJavaScript(`(()=>{
    if(document.querySelector('input[type="password"],input[type="email"],input[autocomplete="one-time-code"]'))return false;
    if(Array.from(document.links).some(a=>a.origin==='https://support.google.com'&&a.pathname.endsWith('/answer/7675428')))return true;
    return /(?:enable|turn on|включите|включить|требуется).{0,30}javascript|javascript.{0,45}(?:disabled|required|turned off|отключ|включ)|supported browser|поддерживаем.{0,6}браузер/i.test(document.body?.innerText?.slice(0,4000)||'')
   })()`);
   if(denied!==true||!live()||!wc.isFocused()||!win.isFocused())return;
   shown=true;
   const ru=locale.startsWith('ru');
   const buttons=ru?['Другой способ входа','Остаться здесь']:['Try another method','Stay here'];
   if(!privateMode)buttons.push(ru?'Открыть ChatGPT в браузере системы':'Open ChatGPT in default browser');
   const detail=ru?'Вернитесь в ChatGPT и введите почту своего аккаунта. Если доступно, выберите пароль OpenAI или ключ доступа. Пароль от Gmail здесь вводить не нужно.':'Return to ChatGPT and enter your account email. Use an OpenAI password or passkey if offered. Do not enter your Gmail password in ChatGPT.';
   const extra=ru?' Если доступен только Google, войдите в обычном браузере. В настройках ChatGPT откройте «Безопасность и вход» и добавьте пароль или ключ доступа, если доступно. Затем вернитесь в Mouse и войдите по почте. Сеанс браузера останется в нём.':'If Google is your only option, sign in using your regular browser. In ChatGPT Settings, open Security and login and add a password or passkey if available. Return to Mouse and sign in with your email. Browser sessions stay separate.';
   const {response}=await dialog.showMessageBox(win,{type:'info',title:'Mouse',message:ru?'Google не завершил вход в ChatGPT':'Google sign-in to ChatGPT did not finish',detail:detail+(privateMode?'':extra),buttons,defaultId:0,cancelId:1});
   if(!live())return;
   if(response===2&&!privateMode){
    await require('electron').shell.openExternal('https://chatgpt.com/');
    if(live())await wc.loadURL(login);
   }else if(response===0)await wc.loadURL(login);
  }catch{/* The original page remains available if navigation fails. */}finally{checking=false}
 }
}
function address(value){
 const input=String(value||'').trim();if(!input)return 'https://www.google.com/';
 const candidate=/^[a-z][a-z\d+.-]*:/i.test(input)?input:/^[^\s/]+\.[^\s]+/.test(input)?'https://'+input:'https://www.google.com/search?q='+encodeURIComponent(input);
 const url=new URL(candidate);if(!['http:','https:'].includes(url.protocol)||url.username||url.password)throw Error('Можно открыть только адрес HTTP или HTTPS без пароля');return url.href;
}
// Runs only on an explicitly selected webpage. Form values and password fields are not read.
const {readPage,providerFor}=require('./page-context.cjs');
const {proxyConfig}=require('./network.cjs');
const path=require('node:path');
const OPEN_MANAGED_EXTENSION=Symbol('open-managed-extension');
function siteOrigin(value){try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?url.origin:'';}catch{return '';}}
function siteColorState(t){
 const origin=siteOrigin(t.siteColorDocument),ready=!!origin&&!t.siteColorPending&&!t.error;
 return{siteColorEpoch:t.siteColorEpoch||0,siteColorPending:!ready,siteThemeColor:ready?t.siteThemeColor||'':'',siteFaviconReady:!!(ready&&(!t.favicon||t.siteFaviconOrigin===origin))};
}
// Runs in each web frame, without a bridge to the browser process.
function installVideoSpace(){
 const installed=Symbol.for('mouse.videoSpace');
 if(window[installed])return;
 window[installed]=true;
 let last=null,held=false;
 const space=e=>e.isTrusted&&!e.isComposing&&!e.altKey&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&(e.key===' '||e.code==='Space');
 window.addEventListener('blur',()=>{held=false});
 window.addEventListener('keyup',e=>{
  if(!held||!e.isTrusted||(e.key!==' '&&e.code!=='Space'))return;
  held=false;e.preventDefault();e.stopImmediatePropagation();
 },true);
 window.addEventListener('play',e=>{if(e.target instanceof HTMLVideoElement){last=e.target}},true);

 window.addEventListener('keydown',e=>{
  if(!space(e)||e.defaultPrevented||document.hidden)return;
  const path=e.composedPath().filter(n=>n instanceof Element);
  if(path.some(n=>n.isContentEditable||n.matches('input,textarea,select,a[href],summary,[role="textbox"],[role="searchbox"],[role="combobox"],[role="slider"],[role="spinbutton"],[role="checkbox"],[role="menuitem"],[role="switch"]')))return;
  const button=path.find(n=>n.matches('button,[role="button"]'));
  const player=button?.closest('.html5-video-player,.video-js,.plyr,[data-player],[data-video-player],[class*="video-player"],[id="movie_player"]');
  if(button&&!player)return;
  const full=document.fullscreenElement;
  let best=null,score=0;
  for(const v of document.querySelectorAll('video')){
   if((player&&!player.contains(v))||(full&&!full.contains(v))||v.error||!v.readyState||!v.videoWidth||!v.checkVisibility({opacityProperty:true,visibilityProperty:true}))continue;
   const r=v.getBoundingClientRect(),w=Math.min(innerWidth,r.right)-Math.max(0,r.left),h=Math.min(innerHeight,r.bottom)-Math.max(0,r.top);
   if(w<=0||h<=0)continue;
   if(!full&&v!==document.activeElement&&v!==last&&(w<120||h<68||(v.muted&&v.loop&&!v.controls)))continue;
   const rank=w*h*(v===last?1.3:1)*(v.paused?1:2);
   if(rank>score){score=rank;best=v}
  }
  if(!best)return;
  e.preventDefault();e.stopImmediatePropagation();held=true;
  if(e.repeat)return;
  // Playback events are queued. A late pause event from the preceding
  // keystroke must not invalidate this key. Observe the selected player itself.
  const paused=best.paused,src=best.currentSrc,stream=best.srcObject;
  setTimeout(()=>{
   if(best.isConnected&&best.currentSrc===src&&best.srcObject===stream&&best.paused===paused&&!document.hidden){
    if(paused)best.play().catch(()=>{});else best.pause()
   }
  },0)
 },true);
}
class BrowserWorkspace{
 constructor(win,store,options={}){
  this.privateMode=options.privateMode===true;this.store=store;this.snapshots={};this.restored=new Set();this.saveQueue=Promise.resolve();this.win=win;this.tabs=new Map();this.providers=new Map();this.project='';this.panels=[];this.contextIds=[];this.ai=null;this.provider='';this.disposed=false;
  // Browser profile remains on this device; no proxy, sync endpoint or screen relay.
  this.contextScope=null;this.contextScopes=new Map();this.contextSharing={includeChats:false};this.network={mode:'system',server:''};
  this.session=options.session||session.fromPartition('persist:osminog-browser');
  if(['win32','linux'].includes(process.platform)&&this.session.registerPreloadScript&&!this.session.mousePinchRegistered){
   this.session.registerPreloadScript({type:'frame',filePath:require('node:path').join(__dirname,'mouse-pinch.cjs')});this.session.mousePinchRegistered=true;
  }
  const ua=this.session.getUserAgent?.();if(ua)this.session.setUserAgent(require('./network.cjs').browserUserAgent(ua));
  this.connectionDiagnostics=new (require('./connection-diagnostics.cjs').ConnectionDiagnostics)({channel:id=>{const t=[...this.tabs.values(),...this.providers.values()].find(t=>t.view.webContents.id===id);return t?(t.ephemeral?'service-tab':'user-tab'):'session-or-worker'}});
  if(!options.privateMode)this.connectionDiagnostics.attach(this.session);
  const fullscreenAllowed=wc=>this.mouseHtmlFullscreen?.canEnter(this,[...this.tabs.values(),...this.providers.values()].find(t=>t.view.webContents===wc))===true;
  this.session.setPermissionCheckHandler((wc,permission,origin,details)=>{
   if(this.sitePermissions&&permission!=='fullscreen')return this.sitePermissions.check(wc,permission,origin,details);
   if(permission==='media')return this.mouseMicrophone?.check(wc,origin,details)===true;
   return permission==='fullscreen'&&fullscreenAllowed(wc);
  });
  this.session.setPermissionRequestHandler(async(wc,permission,callback,details)=>{
   if(permission==='fullscreen'){callback(fullscreenAllowed(wc));return;}
   if(this.sitePermissions){
    const granted=await this.sitePermissions.request(wc,permission,details).catch(()=>false);
    callback(granted===true);return;
   }
   if(permission==='media'&&(this.mouseMicrophone||this.privateMode&&process.platform==='darwin')){
    const allowed=this.mouseMicrophone?await this.mouseMicrophone.request(wc,details):false;
    callback(allowed===true);return;
   }
   const owned=[...this.tabs.values(),...this.providers.values()].some(t=>!t.managedExtension&&t?.view.webContents===wc);
   if(!owned||!['media','geolocation','notifications','clipboard-read'].includes(permission)){callback(false);return}
   try{const origin=new URL(details.requestingUrl||wc.getURL()).origin;
    const r=await dialog.showMessageBox(win,{type:'question',buttons:['Запретить','Разрешить один раз'],defaultId:0,cancelId:0,message:`${origin} запрашивает разрешение: ${permission}`,detail:'Разрешение относится к этой странице на вашем устройстве.'});callback(r.response===1);
   }catch{callback(false)}
  });
  this.session.on('will-download',(_event,item)=>{
   // Electron's native save dialog chooses the destination; never a server upload.
   item.setSaveDialogOptions({title:'Сохранить файл на устройстве'});
  });
  win.on('resize',()=>this.layout(this.panels));
  // Loading a code-preview iframe must not hide the separate native chat views.
  win.webContents.on('did-start-navigation',(_event,_url,inPlace,isMainFrame)=>{if(isMainFrame&&!inPlace)this.layout([])});
  win.on('closed',()=>this.dispose());
 }
 save(){if(!this.store)return;for(const id of this.restored)this.snapshots[id]=[...this.tabs.values(),...this.providers.values()].filter(t=>t.project===id&&!t.ephemeral&&!t.managedExtension).map(t=>({id:t.id,url:t.view.webContents.getURL()||t.url,lane:t.lane||'main',provider:t.provider,thread:t.thread,...(t.previewOf?{previewOf:t.previewOf}:{})}));const snapshot=JSON.parse(JSON.stringify(this.snapshots));this.saveQueue=this.saveQueue.catch(()=>{}).then(()=>this.store.set({browserSessions:snapshot}));this.saveQueue.catch(e=>{if(!this.disposed)this.win.webContents.send('browser:error',e.message)});return this.saveQueue}
 async initNetwork(){if(this.store){const saved=(await this.store.get('browserNetwork')).browserNetwork;if(saved)await this.setNetwork(saved,false)}}
 async setNetwork(input,persist=true){const config=proxyConfig(input);await this.session.setProxy(config.mode==='fixed_servers'?{mode:config.mode,proxyRules:config.server,proxyBypassRules:'<local>'}:{mode:config.mode});await this.session.closeAllConnections();this.network=config;if(persist&&this.store)await this.store.set({browserNetwork:config});return config}
 async restore(id){if(this.restored.has(id)||!this.store)return;if(!Object.keys(this.snapshots).length)this.snapshots=(await this.store.get('browserSessions')).browserSessions||{};this.restored.add(id);for(const item of this.snapshots[id]||[]){try{const t=this.make(address(item.url),id,!!item.provider,{restoredPage:true,lane:item.lane,previewOf:typeof item.previewOf==='string'&&item.previewOf.length<=100?item.previewOf:''});if(typeof item.id==='string'&&/^[a-f0-9-]{36}$/.test(item.id)){if(!item.provider){this.tabs.delete(t.id);this.tabs.set(item.id,t)}t.id=item.id}if(item.provider&&Object.hasOwn(PROVIDERS,item.provider)){t.provider=item.provider;t.thread=item.thread||'main';this.providers.set(JSON.stringify([id,t.provider,t.thread]),t)}else{t.lane=item.lane==='side'?'side':'main'}}catch{}}}
 emit(){clearTimeout(this.pageStateTimer);this.pageStateTimer=null;if(!this.disposed&&!this.win.isDestroyed())this.win.webContents.send('browser:state',this.state())}
 pageStateChanged(page){
  if(!this.mouseCoalescePageState)return this.emit();
  if(this.disposed||this.win.isDestroyed())return;
  const bank=this.mouseDesktops?.bank,background=page&&bank&&bank.members[page.id]&&bank.members[page.id]!==bank.active;
  const delay=background?250:16;
  if(this.pageStateTimer){if(this.pageStateDelay<=delay)return;clearTimeout(this.pageStateTimer);}
  // Hidden-desk metadata is useful for badges, but must not rebuild every
  // desktop sixty times a second. Foreground changes supersede that delay;
  // commands still emit immediately and privacy keeps ownership of emit().
  this.pageStateDelay=delay;
  this.pageStateTimer=setTimeout(()=>{this.pageStateTimer=null;if(!this.disposed&&!this.win.isDestroyed())this.emit();},delay);
  this.pageStateTimer.unref?.();
 }
 state(){return{activeProvider:this.ai?.id||'',sessions:[...this.providers.values()].filter(t=>t.project===this.project&&!t.ephemeral).map(t=>({id:t.id,title:t.title,favicon:t.favicon||'',url:t.view.webContents.getURL()||t.url,loading:t.loading,session:true,provider:t.provider,error:t.error||'',back:t.view.webContents.navigationHistory.canGoBack(),forward:t.view.webContents.navigationHistory.canGoForward(),contextEnabled:!!t.contextOrigin&&t.contextOrigin===new URL(t.view.webContents.getURL()||t.url).origin})),project:this.project,tabs:[...this.tabs.values()].filter(t=>t.project===this.project).map(t=>({id:t.id,contextEnabled:!!t.contextOrigin&&t.contextOrigin===new URL(t.view.webContents.getURL()||t.url).origin,lane:t.lane||'main',...(t.previewOf?{previewOf:t.previewOf}:{}),url:t.view.webContents.getURL()||t.url,title:t.title||t.url,favicon:t.favicon||'',...siteColorState(t),...this.mouseTranslation?.snapshot(t),...(this.mouseRoundedPanes?{audible:t.view.webContents.isCurrentlyAudible?.()===true,muted:t.view.webContents.isAudioMuted?.()===true}:{}),loading:t.loading,error:t.error||'',back:t.view.webContents.navigationHistory.canGoBack(),forward:t.view.webContents.navigationHistory.canGoForward()})),provider:this.provider,contextScope:this.contextScope,contextRevision:this.contextRevision||0}}
 make(url,project,ai=false,{background=false,restoredPage=false,lane,previewOf='',[OPEN_MANAGED_EXTENSION]:managedExtension}={}){
  const view=new WebContentsView({webPreferences:{session:this.session,...(restoredPage?{autoplayPolicy:'document-user-activation-required'}:{}),additionalArguments:[...(this.privateMode?['--mouse-private-page']:[]),...(restoredPage?['--mouse-restored-page']:[])],backgroundThrottling:!background,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,allowRunningInsecureContent:false,webviewTag:false,...(this.mouseHtmlFullscreen?{disableHtmlFullscreenWindowResize:true}:{}),...(managedExtension?{}:{preload:path.join(__dirname,'page-pointer-preload.cjs')})}}),wc=view.webContents;
  const t={id:randomUUID(),project,url,title:url,view,loading:true,error:'',visible:false,siteColorEpoch:0,siteColorPending:true,siteColorDocument:'',siteThemeColor:'',siteFaviconOrigin:'',...(managedExtension?{managedExtension}:{}),...(lane==='side'?{lane:'side'}:{}),...(previewOf?{previewOf}:{})};
  if(!managedExtension)wc.on('dom-ready',()=>{
   try{if(/^https?:/.test(wc.getURL()))void wc.mainFrame.executeJavaScript('('+installVideoSpace.toString()+')()').catch(()=>{})}catch{}
  });
  if(!managedExtension)wc.on('did-frame-finish-load',(_event,main,pid,rid)=>{
   try{
    const frame=main?wc.mainFrame:require('electron').webFrameMain.fromId(pid,rid);
    if(frame&&/^https?:/.test(frame.url))void frame.executeJavaScript('('+installVideoSpace.toString()+')()').catch(()=>{})
   }catch{}
  });
  const colorOwner=()=>!this.disposed&&!wc.isDestroyed()&&this.tabs.get(t.id)===t;
  const colorDocument=()=>colorOwner()&&!t.siteColorPending&&!!siteOrigin(t.siteColorDocument)&&siteOrigin(wc.getURL())===siteOrigin(t.siteColorDocument);
  view.setBorderRadius?.(0);view.setBounds({x:0,y:0,width:1000,height:800});view.setVisible(false);this.win.contentView.addChildView(view);
  if(['win32','linux'].includes(process.platform)&&!managedExtension)watchChatSignIn(wc,()=>!this.disposed&&t.project===this.project&&t.visible&&(this.tabs.get(t.id)===t||this.ai===t),this.win,this.privateMode,require('electron').app.getLocale());
  wc.setWindowOpenHandler(({url:next})=>{if(managedExtension)return{action:'deny'};try{if(t.project===this.project){const url=address(next);if(this.mouseOpenFrom&&require('./mouse-page-interactions.cjs').createPageInteractionTools().sameSite(url,wc.getURL()||t.url)){void wc.loadURL(url).catch(error=>{if(!wc.isDestroyed()){t.error=error.message;this.pageStateChanged(t);}});}else if(this.mouseOpenFrom)this.mouseOpenFrom(t,url);else this.open({url,lane:t.provider?'side':t.lane});}}catch{}return{action:'deny'}});
  wc.on('will-navigate',(e,next)=>{if(managedExtension){e.preventDefault();return;}try{const url=address(next);if(t.project===this.project&&this.mousePreviewNavigation?.(t,url)){e.preventDefault();this.mouseOpenFrom(t,url);}}catch{e.preventDefault()}});
  wc.on('did-start-navigation',(_e,_url,inPlace,isMainFrame)=>{if(isMainFrame){t.navigationEpoch=(t.navigationEpoch||0)+1;if(!inPlace){t.siteColorEpoch++;t.siteColorPending=true;t.siteColorDocument='';t.siteThemeColor='';if(colorOwner())this.pageStateChanged(t);}if(this.pointerTarget?.id===t.id)this.pointerTarget=null}});
  wc.on('will-redirect',(e,next)=>{if(managedExtension){e.preventDefault();return;}try{address(next)}catch{e.preventDefault()}});
  wc.on('will-frame-navigate',(e,details)=>{if(managedExtension&&!details.isMainFrame)e.preventDefault();});
  if(this.mouseRoundedPanes){this.mouseDevTools??=require('./mouse-devtools.cjs').create(this);this.mouseDevTools.track(t);}
  wc.on('context-menu',(_event,params)=>{if(managedExtension||t.project!==this.project||this.pointerEnabled&&!providerFor(wc.getURL()))return;const items=require('./context-menu.cjs').template(wc,params,{clipboard,open:url=>this.mouseOpenFrom?this.mouseOpenFrom(t,address(url)):this.open({url,lane:t.lane||'main'}),media:destination=>this.win.webContents.send('browser:media',{id:t.id,url:params.srcURL,project:t.project,destination})});const permissions=this.sitePermissions?.item(wc);if(permissions)items.push({type:'separator'},permissions);const inspect=this.mouseDevTools?.contextItem(t,params);if(inspect)items.push({type:'separator'},inspect);const extensionItems=this.mouseExtensionContextMenu?.(wc,params)||[];if(extensionItems.length)items.push({type:'separator'},...extensionItems);if(typeof this.mouseContextMenu==='function'){this.mouseContextMenu(t,params,items);return;}Menu.buildFromTemplate(items).popup({window:this.win})});
  wc.on('focus',()=>{if(t.project===this.project)this.win.webContents.send('browser:focus',{id:t.id})});
  wc.on('page-favicon-updated',(_e,icons)=>{const icon=Array.isArray(icons)?icons[0]||'':'',origin=colorDocument()?siteOrigin(t.siteColorDocument):'',provenanceChanged=!!origin&&t.siteFaviconOrigin!==origin;if(origin)t.siteFaviconOrigin=origin;if(icon===(t.favicon||'')&&!provenanceChanged)return;t.favicon=icon;this.pageStateChanged(t)});
  // Native metadata only: never inspect or wake a page to choose tab paint.
  // A pending navigation still owns its old primary document until commit.
  wc.on('did-change-theme-color',(_e,value)=>{if(!colorDocument())return;const color=typeof value==='string'&&/^#[\da-f]{6}$/i.test(value)?value.toUpperCase():'';if(color!==t.siteThemeColor){t.siteThemeColor=color;this.pageStateChanged(t);}});
  if(this.mouseRoundedPanes)wc.on('audio-state-changed',()=>this.pageStateChanged(t));
  wc.on('page-title-updated',(_e,title)=>{if(title===t.title)return;t.title=title;this.pageStateChanged(t)});
  wc.on('did-start-loading',()=>{const changed=!t.loading||!!t.error;t.loading=true;t.error='';if(changed)this.pageStateChanged(t)});
  wc.on('did-stop-loading',()=>{wc.send('osminog.pointer.mode',!!this.pointerEnabled&&!providerFor(wc.getURL()));const changed=t.loading;t.loading=false;if(changed)this.pageStateChanged(t)});
  // Electron retains the last favicon URL set across navigations and suppresses
  // identical updates. Only page-favicon-updated, including [], replaces it.
  wc.on('did-navigate',()=>{if(colorOwner()){t.siteColorDocument=wc.getURL();t.siteColorPending=false;}this.pageStateChanged(t);this.save()});wc.on('did-navigate-in-page',(_e,_url,main)=>{if(main===false)return;if(colorOwner()&&!t.siteColorPending)t.siteColorDocument=wc.getURL();this.pageStateChanged(t);this.save()});
  wc.on('did-fail-load',(_e,code,description,_url,main)=>{if(main&&code!==-3){t.error=description;t.loading=false;this.pageStateChanged(t)}});
  wc.on('preload-error',(_e,_path,error)=>{t.error='Не удалось загрузить коннектор: '+error.message;this.pageStateChanged(t)});
  wc.on('render-process-gone',()=>{t.siteColorEpoch++;t.siteColorPending=true;t.siteColorDocument='';t.siteThemeColor='';t.error='Окно остановлено. Нажмите обновить.';this.pageStateChanged(t)});
  wc.once('destroyed',()=>{t.siteColorEpoch++;t.siteColorPending=true;t.siteColorDocument='';t.siteThemeColor='';t.siteFaviconOrigin='';});
  if(!ai)this.tabs.set(t.id,t);
  this.mouseHtmlFullscreen?.track(this,t);
  this.mouseTrackPage?.(wc,t);
  if(!managedExtension&&!ai)this.mouseTranslation?.attach(t);
  wc.loadURL(url).catch(e=>{t.error=e.message;this.pageStateChanged(t)});return t;
 }
 get(id){const t=this.tabs.get(id)||[...this.providers.values()].find(t=>t.id===id);if(!t||t.project!==this.project)throw Error('Окно не принадлежит открытому проекту');if(t.view?.webContents?.isDestroyed?.()){this.mouseSafety?.forget(t);throw Error('Окно уже закрыто');}return t}
 selectProvider(provider,thread='main',{background=false}={}){
  if(!Object.hasOwn(PROVIDERS,provider)&&provider!=='')throw Error('Неизвестный ИИ');
  if(!provider){this.ai=null;this.provider='';this.layout(this.panels);this.emit();return null}
  const key=JSON.stringify([this.project,provider,String(thread).slice(0,200)]);
  if(!this.providers.has(key)){const t=this.make(PROVIDERS[provider],this.project,true,{background});t.provider=provider;t.thread=thread;t.ephemeral=background;this.providers.set(key,t)}
  if(background)return this.providers.get(key);
  this.ai=this.providers.get(key);this.provider=provider;this.save();this.layout(this.panels);this.emit();return this.ai;
 }
 releaseService(thread){for(const [key,t] of this.providers)if(t.ephemeral&&t.thread===thread){this.providers.delete(key);this.destroy(t)}}
 open({url,lane,previewOf='',homeShell}){
  if(!this.project)throw Error('Сначала откройте проект');
  if(previewOf&&(!this.tabs.has(previewOf)||this.get(previewOf).lane!=='side'))throw Error('Чат предпросмотра уже закрыт');
  const next=address(url),check=homeShellGuard({homeShell},()=>this.mouseDesktops?.homeShell,'window:reopen');
  if(check){
   if(lane!=='main'||previewOf)throw Error('Восстановление доступно только в основном окне');
   check();
   // The native history service alone authorizes this URL. Consume its receipt
   // immediately before make(), with no asynchronous work between them.
   if(this.mouseDesktops.homeShell.takeReopen?.(homeShell.ticket,next)!==true)throw Error('Закрытое окно изменилось или уже восстановлено');
  }
  const t=this.make(next,this.project,false,{lane,previewOf});t.lane=lane==='side'?'side':'main';this.save();this.emit();return{id:t.id};
 }
 openManagedExtension({url,extensionId}){
  if(this.disposed||this.privateMode||!this.project||!/^[a-p]{32}$/.test(extensionId||'')||!this.session.extensions.getExtension(extensionId))throw Error('Расширение недоступно');
  const exact=new URL(url);
  if(exact.protocol!=='chrome-extension:'||exact.hostname!==extensionId||exact.username||exact.password||exact.port||exact.search||exact.hash||
   !/^\/(?:[a-z0-9_-][a-z0-9_.-]*\/)*[a-z0-9_-][a-z0-9_.-]*\.html$/i.test(exact.pathname)||exact.href!==url)
    throw Error('Недопустимый адрес расширения');
  const prior=[...this.tabs.values()].find(t=>t.project===this.project&&t.managedExtension===extensionId&&t.url===url&&!t.view.webContents.isDestroyed()&&
   (!this.mouseDesktops||this.mouseDesktops.bank.members[t.id]===this.mouseDesktops.bank.active));
  if(prior)return{id:prior.id};
  const t=this.make(url,this.project,false,{lane:'main',[OPEN_MANAGED_EXTENSION]:extensionId});
  t.lane='main';this.emit();return{id:t.id};
 }
 closeManagedExtension(extensionId){
  for(const [id,t] of this.tabs)if(t.managedExtension===extensionId){this.tabs.delete(id);this.destroy(t)}
  this.emit();
 }
 destroy(t){if(!t)return;this.mouseDevTools?.forget(t);this.mouseHtmlFullscreen?.remove(this,t);this.layoutPages?.delete(t);this.win.contentView.removeChildView(t.clipView||t.view);if(!t.view.webContents.isDestroyed())t.view.webContents.close({waitForBeforeUnload:false})}
 async command(action,args={}){
  switch(action){
   case 'project':{const id=String(args.id||'').slice(0,200);if(id!==this.project){this.ai=null;this.provider='';this.contextIds=[]}if(id!==this.project){this.contextScopes.set(this.project,this.contextScope);this.contextScope=this.contextScopes.has(id)?this.contextScopes.get(id):null;this.contextRevision=(this.contextRevision||0)+1;this.agentTools?.stop();this.originalActions?.stop();this.context?.invalidate();this.pointerTarget=null;this.pointerEnabled=false}this.project=id;await this.restore(id);this.layout([]);this.emit();return this.state()}
   case 'state':return this.state();
   case 'save':await this.save();await this.saveQueue;return{ok:true,project:this.project};
   case 'pointer-mode':{this.pointerEnabled=!!args.enabled;this.pointerTarget=null;this.pointerCursor=null;for(const t of [...this.tabs.values(),...this.providers.values()])if(!t.view.webContents.isDestroyed())t.view.webContents.send('osminog.pointer.mode',this.pointerEnabled&&t.project===this.project&&!providerFor(t.view.webContents.getURL()));return{enabled:this.pointerEnabled}}
   case 'pointer-canvas':return require('./pointer-context.cjs').update(this,null,args);
   case 'window-capture':{const image=await require('./capture-window.cjs').captureWindow(this.win);return{src:image.toDataURL(),...image.getSize()}}

   case 'context-scope':{this.contextScope=args.all===true?null:[...new Set((args.ids||[]).filter(id=>id==='@canvas'||[...this.tabs.values(),...this.providers.values()].some(t=>t.id===id&&t.project===this.project)))];this.contextRevision=(this.contextRevision||0)+1;this.agentTools?.stop();this.originalActions?.stop();this.context?.invalidate();return{ids:this.contextScope}}
   case 'move-lane':{const t=this.get(args.id);if(t.provider){const entry=[...this.providers.entries()].find(([,v])=>v===t);this.providers.delete(entry[0]);this.tabs.set(t.id,t);if(this.ai===t)this.ai=null;delete t.provider;delete t.thread}t.lane=args.lane==='side'?'side':'main';this.save();this.emit();return this.state()}
   case 'thumbnail':{const t=this.get(args.id);const now=Date.now();if(!t.visible||t.loading)return{src:t.thumbnail||''};if(t.thumbnail&&now-t.thumbnailAt<15000)return{src:t.thumbnail};let img;try{img=await t.view.webContents.capturePage()}catch{return{src:t.thumbnail||''}}t.thumbnail=img.resize({width:240}).toDataURL();t.thumbnailAt=now;return{src:t.thumbnail}}
   case 'context-enable':return{enabled:false,reason:'Original chats send only user content'};
   case 'network-get':return this.network;
   case 'network-report':{
    const routes={};for(const [provider,url] of Object.entries(PROVIDERS)){try{let timer;const route=await Promise.race([this.session.resolveProxy(url),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),2000)})]).finally(()=>clearTimeout(timer));routes[provider]=[...new Set(route.split(';').map(x=>x.trim().split(/\s+/)[0]).filter(x=>['DIRECT','PROXY','HTTPS','SOCKS','SOCKS4','SOCKS5'].includes(x)))];}catch{routes[provider]=['unavailable']}}
    const report={schema:'osminog-connection-report/v1',createdAt:new Date().toISOString(),version:require('./package.json').version,platform:process.platform,electron:process.versions.electron,chromium:process.versions.chrome,networkMode:this.network.mode,routes,...this.connectionDiagnostics.snapshot(),note:'Local metadata only. HTTP 200 does not establish successful model response. No message text, headers, cookies, tokens, query strings or conversation IDs are collected.'};
    const result=await dialog.showSaveDialog(this.win,{title:'Сохранить диагностику подключения',defaultPath:'Trader-OS-connection-'+require('./package.json').version+'.json',filters:[{name:'JSON',extensions:['json']}]});if(result.canceled||!result.filePath)return{canceled:true};await require('node:fs/promises').writeFile(result.filePath,JSON.stringify(report,null,2)+'\n','utf8');return{ok:true};
   }
   case 'network-check':{
    const provider=Object.hasOwn(PROVIDERS,args.provider)?args.provider:'chatgpt',url=PROVIDERS[provider];
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);const started=Date.now();
    try{const response=await this.session.fetch(url,{signal:controller.signal,redirect:'follow'});await response.body?.cancel();return{provider,status:response.status,ok:response.ok,elapsed:Date.now()-started,mode:this.network.mode}}catch(e){return{provider,ok:false,error:controller.signal.aborted?'Таймаут подключения (12 секунд)':e.message,elapsed:Date.now()-started,mode:this.network.mode}}finally{clearTimeout(timer)}
   }
   case 'network-set':return this.setNetwork(args);
   case 'context-sharing':this.contextSharing={includeChats:args.includeChats===true};return this.contextSharing;
   case 'activate-provider':{const t=[...this.providers.values()].find(t=>t.id===args.id&&t.project===this.project);if(!t)throw Error('Диалог не принадлежит проекту');this.ai=t;this.provider=t.provider;this.layout(this.panels);return this.state()}
   case 'close-provider':{const entry=[...this.providers.entries()].find(([,t])=>t.id===args.id&&t.project===this.project);if(!entry)throw Error('Диалог не принадлежит проекту');this.providers.delete(entry[0]);if(this.ai===entry[1]){this.ai=null;this.provider=''}this.destroy(entry[1]);this.save();this.emit();return this.state()}
   case 'open':return this.open(args);
   case 'close':{const t=this.get(args.id);for(const child of [...this.tabs.values()])if(child.project===t.project&&child.previewOf===t.id){this.tabs.delete(child.id);this.destroy(child);}this.tabs.delete(t.id);this.destroy(t);this.save();this.emit();return this.state()}
   case 'navigate':{const t=this.get(args.id);if(t.managedExtension)throw Error('Адрес окна расширения изменить нельзя');t.url=address(args.url);await t.view.webContents.loadURL(t.url);return this.state()}
   case 'stop':{
    const page=this.get(args.id),wc=page.view.webContents;
    if(!wc.isDestroyed()&&wc.isLoading())wc.stop();
    return this.state();
   }
   case 'back':case 'forward':case 'reload':{const wc=this.get(args.id).view.webContents,h=wc.navigationHistory;if(action==='reload')wc.reload();else if(action==='back'&&h.canGoBack())h.goBack();else if(action==='forward'&&h.canGoForward())h.goForward();return this.state()}
   case 'mute':{if(!this.mouseRoundedPanes||typeof args.muted!=='boolean')throw Error('Invalid window audio state');const wc=this.get(args.id).view.webContents;wc.setAudioMuted(args.muted);this.emit();return{muted:wc.isAudioMuted()};}
   case 'layout':this.layout(args.panels);return true;
   case 'provider':{
    this.selectProvider(args.provider,args.thread||'main');return this.state();
   }
   case 'context':{
    const expected=this.project,revision=this.contextRevision||0;
    const all=[...this.tabs.values(),...this.providers.values()].filter(t=>t.project===expected);
    const candidates=args.all?all:[...new Set(Array.isArray(args.ids)?args.ids:[])].map(id=>this.get(id));
    const selected=candidates.filter(t=>t.id!==args.excludeId&&(!this.contextScope||this.contextScope.includes(t.id))&&(args.includeChats===true||(!t.provider&&!providerFor(t.view.webContents.getURL()||t.url))));
    let budget=120000;const deadline=Date.now()+10000,result=[];
    for(const t of selected){if(this.project!==expected||revision!==(this.contextRevision||0))throw Error('Проект или доступ изменился во время чтения');const url=t.view.webContents.getURL();if(!/^https?:/.test(url)){result.push({id:t.id,url,error:'Страница ещё не загружена'});continue}
     if(budget<=0||Date.now()>=deadline){result.push({id:t.id,url,title:t.title,truncated:true,text:''});continue}
     let timer;try{const page=await Promise.race([t.view.webContents.executeJavaScript(readPage),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Таймаут чтения страницы')),Math.min(4000,Math.max(1,deadline-Date.now())))})]);if(this.project!==expected||revision!==(this.contextRevision||0))throw Error('Проект или доступ изменился во время чтения');if(t.view.webContents.getURL()!==url){result.push({id:t.id,url,error:'Страница изменилась во время чтения'});continue}const text=String(page.text||'').slice(0,budget);budget-=text.length;result.push({id:t.id,...page,text,truncated:text.length<String(page.text||'').length,capturedAt:new Date().toISOString()})}catch(e){result.push({id:t.id,url,error:e.message})}finally{clearTimeout(timer)}
    }
    if(this.project!==expected||revision!==(this.contextRevision||0))throw Error('Проект или доступ изменился во время чтения');return result;
   }
   case 'drag-read':{const d=this.dragTransfer;this.dragTransfer=null;if(!d||args.token!==d.token||Date.now()-d.at>60000||d.project!==this.project)throw Error('Начните перенос из открытого окна заново');const t=this.get(d.id);if(t.view.webContents.getURL()!==d.source||t.navigationEpoch!==d.epoch)throw Error('Источник изменился');return d.url?require('./media.cjs').readMedia(this,d.id,d.url):{project:d.project,text:d.text,mime:'text/plain',name:'Выделенный текст'}}
   case 'media-read':return require('./media.cjs').readMedia(this,args.id,args.url);
   case 'capture':{const t=this.get(args.id),img=await t.view.webContents.capturePage();return{url:t.view.webContents.getURL(),title:t.title,src:img.toDataURL(),...img.getSize()}}
   case 'copy-context':{if(typeof args.text!=='string'||args.text.length>150000)throw Error('Слишком большой контекст');clipboard.writeText(args.text);return true}
   default:throw Error('Неизвестное действие браузера');
  }
 }
 layout(panels){
  if(this.disposed||this.win.isDestroyed())return;
  this.mouseRoomPresentationObserver?.();
  try{
  if(this.mouseDesktops)this.mouseLayoutCalls=(this.mouseLayoutCalls||0)+1;
  this.panels=Array.isArray(panels)?panels.slice(0,100):[];const contextIds=this.panels.filter(p=>p.id!=='ai'&&this.tabs.get(p.id)?.project===this.project&&this.tabs.get(p.id)?.lane!=='side').map(p=>p.id);if(contextIds.length)this.contextIds=contextIds;
  const presented=this.mouseHtmlFullscreen?.panels(this,this.panels)||this.panels;
  const desired=new Map();
  const [width,height]=this.win.getContentSize(),seen=new Set();
  for(const p of presented){const t=p.id==='ai'?this.ai:this.tabs.get(p.id)||[...this.providers.values()].find(t=>t.id===p.id);if(!t||seen.has(t.id)||(p.id!=='ai'&&t.project!==this.project)||this.mouseDesktops&&this.mouseDesktops.bank.members[t.id]!==this.mouseDesktops.bank.active)continue;seen.add(t.id);
   const {x,y,width:w,height:h}=p;if(![x,y,w,h].every(Number.isFinite)||w<1||h<1)continue;
   // Snap shared endpoints for Mouse to avoid one-pixel rims at fractional layouts.
   const bounds=this.mouseRoundedPanes?{x:Math.round(x),y:Math.round(y),width:Math.round(x+w)-Math.round(x),height:Math.round(y+h)-Math.round(y)}:{x:Math.round(x),y:Math.round(y),width:Math.round(w),height:Math.round(h)};
   const clip=p.clip;
   let left=Math.max(0,bounds.x),top=Math.max(0,bounds.y),right=Math.min(width,bounds.x+bounds.width),bottom=Math.min(height,bounds.y+bounds.height);
   if(clip&&[clip.x,clip.y,clip.width,clip.height].every(Number.isFinite)){left=Math.max(left,Math.round(clip.x));top=Math.max(top,Math.round(clip.y));right=Math.min(right,Math.round(clip.x+clip.width));bottom=Math.min(bottom,Math.round(clip.y+clip.height));}
   if(right<=left||bottom<=top)continue;
   const clipped={x:left,y:top,width:right-left,height:bottom-top};
   const radius=this.mouseRoundedPanes&&Number(p.roundBottom)===12&&bottom===bounds.y+bounds.height?12:0;
   const g=p.roundGradient,validGradient=g&&typeof g==='object'&&!Array.isArray(g)&&Object.keys(g).length===6&&Object.keys(g).every(key=>['x0','y0','x1','y1','start','end'].includes(key))&&['x0','y0','x1','y1'].every(key=>Number.isFinite(g[key])&&Math.abs(g[key])<=32768)&&['start','end'].every(key=>/^#[0-9a-f]{6}$/i.test(g[key]||''))&&Math.hypot(g.x1-g.x0,g.y1-g.y0)>=1;
   desired.set(t,{bounds:clip?bounds:clipped,clipped,wrap:!!clip,radius,cornerColor:/^#[0-9a-f]{6}$/i.test(p.roundColor||'')?p.roundColor:'#43536b',...(validGradient?{cornerGradient:{x0:g.x0,y0:g.y0,x1:g.x1,y1:g.y1,start:g.start,end:g.end}}:{})});
  }
  // A normal layout owns only the selected pages and the previous selection.
  // New pages are born hidden. A modal hold still rechecks every actual native
  // view because a late capture/clip completion must never rise above Nora.
  const all=()=>[...this.tabs.values(),...this.providers.values()];
  const affected=this.mouseSurfaceHold?all():new Set([...(this.layoutPages||all()),...desired.keys()]);
  const selected=new Set();
  for(const t of affected){
   if(t.view?.webContents?.isDestroyed?.()){desired.delete(t);this.mouseSafety?.forget(t);continue;}
   const next=desired.get(t),show=!!next&&!this.mouseSurfaceHold;
   if(next)selected.add(t);
   if(next){const {bounds,clipped,wrap}=next;
    if(wrap&&!t.clipView){t.clipView=new View();t.clipView.setBorderRadius?.(0);this.win.contentView.removeChildView(t.view);t.clipView.addChildView(t.view);this.win.contentView.addChildView(t.clipView)}
    const viewBounds=t.clipView?{x:bounds.x-clipped.x,y:bounds.y-clipped.y,width:bounds.width,height:bounds.height}:bounds;
    const parentBounds=t.clipView?clipped:null;
    const signature=JSON.stringify([viewBounds,parentBounds]);
    if(signature!==t.layoutSignature){
     if(t.clipView)t.clipView.setBounds(parentBounds);
     const previous=this.mouseSurfaceHold&&t.view.getVisible?.()===false?t.view.getBounds?.():null;
     const resized=previous&&(previous.width!==viewBounds.width||previous.height!==viewBounds.height);
     const parent=t.clipView||this.win.contentView,children=resized?parent.children:null,index=Array.isArray(children)?children.indexOf(t.view):-1;
     if(t.mouseDock)t.mouseDock.resize(viewBounds);
     else if(index>=0){
      // Chromium's hidden NativeViewHost does not resize its native widget.
      // Electron propagates detached WebContentsView bounds to WebContents.
      // Keep this same hidden view, owner and sibling index; never show it to
      // obtain pixels, and restore its parent even when native resize throws.
      const alive=()=>!this.disposed&&!this.win.isDestroyed()&&!t.view.webContents.isDestroyed();
      try{parent.removeChildView(t.view);t.view.setBounds(viewBounds);}
      finally{if(alive())parent.addChildView(t.view,index);}
      if(!alive())throw Error('Page closed during hidden viewport resize');
     }else t.view.setBounds(viewBounds);
     t.layoutSignature=signature;
    }t.bounds=bounds;t.captureGeometry={clip:{...clipped},roundBottom:next.radius};
   }
   // A native view (or a newly created clip parent) may disagree with the last
   // logical flag. A surface hold must keep every real guest hidden as well.
   t.mouseDock?.panel.setVisible(show);
   if(show!==!!t.visible||(t.view.getVisible?.()??show)!==show||(t.clipView?.getVisible?.()??show)!==show){t.view.setVisible(show);t.clipView?.setVisible(show);t.visible=show;if(show)this.mouseTranslation?.schedule(t)}
  }
  this.layoutPages=selected;
  // Native corner chrome is Mouse-only, noninteractive, and never modifies website geometry.
  if(this.mouseCornerMask)this.mouseCornerMask(this.mouseSurfaceHold?[]:[...desired.values()].filter(p=>p.radius===12).map(p=>({...p.clipped,color:p.cornerColor,...(p.cornerGradient?{gradient:p.cornerGradient}:{})})));
  this.mouseHtmlFullscreen?.enforce();
  }finally{this.mouseRoomPresentationObserver?.();}
 }
 dispose(){if(this.disposed)return;this.mouseDevTools?.dispose();this.disposed=true;this.mouseHtmlFullscreen?.detach(this);clearTimeout(this.pageStateTimer);this.pageStateTimer=null;this.mouseCornerMask?.([]);this.mouseCornerMask?.dispose?.();for(const t of [...this.tabs.values(),...this.providers.values()])if(!t.view.webContents.isDestroyed())t.view.webContents.close({waitForBeforeUnload:false});this.tabs.clear();this.providers.clear();this.layoutPages?.clear();this.ai=null}
}
module.exports={BrowserWorkspace,address,readPage};
