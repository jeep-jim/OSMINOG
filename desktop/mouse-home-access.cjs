'use strict';
const {grant,connectionFailure}=require('./mouse-home-mcp.cjs');
const {availableWindows}=require('./mouse-home-reader.cjs');
const {listen,pinnedOrigin}=require('./mouse-home-transport.cjs');

const sideOrigins=new Set(['https://chatgpt.com','https://claude.ai','https://gemini.google.com',
  'https://chat.deepseek.com','https://alice.yandex.ru','https://alisa.yandex.ru']);
function conversation(browser,aiId,api=false,draft=false,web=false) {
  try{
    const bank=browser.mouseDesktops.bank,room=bank.current(),tab=browser.tabs.get(aiId);
    if(api&&aiId===''&&room.layout.aiOpen&&!room.layout.aiId)return {room:room.id,path:''};
    if(!tab||tab.project!==browser.project||tab.lane!=='side'||tab.previewOf||tab.error||
       bank.members[aiId]!==room.id||room.layout.aiId!==aiId||!room.layout.aiOpen)return null;
    const wc=tab.view.webContents;
    if(wc.isDestroyed()||wc.session!==browser.session||wc.isLoadingMainFrame())return null;
    const url=new URL(wc.getURL());
    const helper=require('./mouse-home-web.cjs');
    if(url.protocol!=='https:'||url.username||url.password||((draft||web)?!helper.eligibleReceiver(url):!sideOrigins.has(url.origin))||
       web&&helper.googleSearchHost(url)&&!helper.googleAI(url))return null;
    if(api||draft||web)return {wc,tab,path:url.href,room:room.id,frame:wc.mainFrame};
    if(url.origin!=='https://chatgpt.com'||
       !/^\/(?:g\/[^/]+\/)?c\/[\w-]+\/?$/.test(url.pathname))return null;
    return {wc,tab,path:url.pathname,room:room.id,frame:wc.mainFrame};
  }catch{return null;}
}
function makeLoginWindow({BrowserWindow,screen,win,session}){
  const area=screen?.getDisplayMatching?.(win.getBounds())?.workAreaSize||{width:800,height:900};
  const width=Math.max(320,Math.min(540,area.width-48));
  const height=Math.max(320,Math.min(640,area.height-64));
  const login=new BrowserWindow({parent:win,modal:false,title:'Mouse · ChatGPT',width,height,
    frame:true,titleBarStyle:'default',closable:true,minimizable:true,maximizable:false,fullscreen:false,
    fullscreenable:false,autoHideMenuBar:true,
    webPreferences:{session,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}});
  login.setWindowButtonVisibility?.(true);
  login.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  login.webContents.on('before-input-event',(event,input)=>{
    if(input.type!=='keyDown'||input.isComposing||input.alt||input.shift||input.control)return;
    const key=String(input.key).toLowerCase();
    if(key==='escape'||input.meta&&key==='w'){
      event.preventDefault();login.destroy();
    }else if(input.meta&&key==='m'){
      event.preventDefault();login.minimize();
    }
  });
  login.webContents.on('will-prevent-unload',event=>event.preventDefault());
  login.webContents.on('enter-html-full-screen',()=>{if(!login.isDestroyed())login.webContents.exitHtmlFullScreen?.();});
  return login;
}
function install({electron,win,browser,trusted,available,store,transport=listen,apiAvailable=false,webAvailable=false,
  talkIO,accounts,createProvider=args=>require('./mouse-home-provider.cjs').createProvider(args)}){
  const {ipcMain,powerMonitor,BrowserWindow}=electron;
  let active=null,setup=null,loginRequired=null,locked=false,disposed=false,origin='';
  const key='mouseHomeConnectorOrigin',setting='mouseHomeEnabled',seen=new WeakSet();
  const voicePairing=require('./mouse-home-voice-pair.cjs').createVoicePairing({
    clipboard:electron.clipboard,current:()=>safe()&&enabled&&active&&!active.provider&&!active.web&&!active.draft&&active.valid()?active:null,
    connected:()=>{closeLogin();progress.record({action:'access',phase:'done'});emit();}
  });

  const profile=!!store&&webAvailable;
  // The current 13th-window conversation owns the authenticated poller and
  // its owner-confirmed handshake. Ordinary windows cannot acquire a grant.
  const links=new Set();
  let listening;
  function nextLink(){
    const waiting=link=>link.access.usable()&&link.access.status().phase==='waiting';
    return [...links].find(link=>link.panel&&waiting(link))||[...links].find(waiting);
  }
  function attach(access,signal,failed,panel=false){
    if(!configured()||!safe()||signal.aborted)throw Error('unavailable');
    const link={access,signal,failed,panel};
    links.add(link);
    const detach=()=>{
      if(!links.delete(link))return;
      signal.removeEventListener('abort',detach);
      if(!links.size){
        const old=listening;listening=null;old?.abort();
      }
    };
    signal.addEventListener('abort',detach,{once:true});
    if(!listening){
      const ctrl=listening=new AbortController();
      const alive=()=>listening===ctrl&&!ctrl.signal.aborted&&safe()&&links.size>0;
      const localOnly=()=>[...links].some(x=>x.access.localOnly?.());
      const run=async(job,cancel)=>{
        if(!alive())return connectionFailure('inactive_grant');
        if(localOnly())return connectionFailure('relay_busy');
        if(cancel?.aborted)return connectionFailure('cancelled');
        if(typeof job?.binding!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(job.binding))return connectionFailure('invalid_binding');
        let dest=[...links].find(x=>x.binding===job.binding);
        if(!dest&&job.name==='connect_mouse'){
          dest=nextLink();
          if(dest)dest.binding=job.binding;
        }
        if(!dest)return connectionFailure('unbound_binding');
        if(!dest.access.usable())return connectionFailure('inactive_grant');
        const valid=()=>alive()&&links.has(dest)&&dest.access.usable()&&dest.binding===job.binding;
        const answer=await dest.access.run(job,AbortSignal.any([dest.signal,ctrl.signal,...(cancel?[cancel]:[])]));
        if(!valid()||!answer)return connectionFailure('inactive_grant');
        return {...answer,eligible:()=>valid()&&(!answer.eligible||answer.eligible())};
      };
      const end=error=>{
        if(listening!==ctrl)return;
        listening=null;ctrl.abort();
        const lost=[...links];links.clear();
        for(const entry of lost)entry.failed(error||Error('closed'));
      };
      // No poller can outlive its last listener, even on a rapid re-grant.
      void transport(browser.session,ctrl.signal,{usable:alive,localOnly,run},origin).then(()=>end(),end);
    }
    return {detach,phase(){
      if(!links.has(link)||!access.usable())return 'error';
      const phase=access.status().phase;
      return phase==='waiting'&&nextLink()!==link?'busy':phase;
    }};
  }
  let savedPeer=null;
  const peerKey='mouseHomePeerV1';
  const progress=require('./mouse-home-progress.cjs').createProgress({notify:()=>{if(safe())emit({hub:true});}});
  const liveSide=id=>{
    const room=browser.mouseDesktops?.bank?.current();
    return !!room?.layout.aiOpen&&(room.layout.aiId||'')===(id||'')&&
      (!id||browser.tabs.get(id)?.lane==='side');
  };
  function peerEligible(item,row){
    try{
      const {thread}=require('./mouse-home-dialogue.cjs');
      if(!item?.talk||!thread(item.source.wc.getURL()))return false;
      const wc=browser.tabs.get(row.id)?.view?.webContents,url=new URL(wc.getURL());
      if(thread(url.href))return true;
      return item.lease.allows('send')&&url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&
        ['web.telegram.org','web.whatsapp.com','vk.com','vk.ru','web.vk.me','www.messenger.com','messenger.com',
          'wx.qq.com','wx2.qq.com','wx8.qq.com','web.wechat.com','web2.wechat.com'].includes(url.hostname);
    }catch{return false;}
  }
  const peerRows=()=>active?.access.peerWindows?.().filter(row=>peerEligible(active,row))||[];
  function hub(options){
    if(!safe()||!enabled||!liveSide(options.aiId))return {activity:[],peer:null};
    const rows=peerRows();
    const peer=savedPeer&&rows.find(row=>row.id===savedPeer.id&&row.site===savedPeer.site&&row.roomId===savedPeer.roomId);
    return {activity:progress.read(options.locale),peer:peer?{id:peer.id,site:peer.site,title:peer.title,room:peer.room}:null};
  }
  async function selectPeer(options){
    const item=active;
    if(!item||item.options.aiId!==options.aiId||item.pending||!item.access.usable())return hub(options);
    if(!options.id){savedPeer=null;if(store)await store.set({[peerKey]:null});return hub(options);}
    const peer=item.access.peerWindow?.(options.id);
    if(!peer||!peerEligible(item,peer))return {error:'Выберите доступную беседу заново.'};
    const next={id:peer.id,site:peer.site,roomId:peer.roomId};
    if(store)await store.set({[peerKey]:next});
    if(active!==item||!item.access.usable())return hub(options);
    savedPeer=next;progress.record({action:'peer',phase:'done'});return hub(options);
  }
  // This preference belongs to the local profile. It grants no permission.
  // While storage is unavailable, do not treat an unread preference as consent.
  let initialized=!store,loading=null,enabled=!profile,revision=0,writes=Promise.resolve();
  // These are shell-only IPCs. The renderer receives display names, never
  // credentials, codes, cookies or OAuth URLs. Login grants no window access.
  let planAuth=accounts,planJob=null,catalog=null;
  const resetPlan=()=>{
    catalog=null;
    planJob?.abort();
    planAuth?.cancel();
  };
  async function managePlan(action,options){
    const {aiId,id='',locale}=options||{};
    const tr=(ru,en)=>locale==='en'?en:ru;
    const denied={error:tr('Закройте текущий сеанс и повторите.','Close your current session and retry.')};
    if(!profile||!apiAvailable||typeof id!=='string'||id.length>128||typeof aiId!=='string'||!enabled||!safe())return denied;
    if(action==='plan-cancel'){resetPlan();return {};}
    const source=conversation(browser,aiId,true);
    if(!source)return denied;
    if(action==='plan-usage'){
      try{await electron.shell.openExternal('https://chatgpt.com/settings/usage');return {};}catch{return denied;}
    }
    if(active||planJob)return denied;
    const job=planJob=new AbortController();
    const current=()=>{
      const next=conversation(browser,aiId,true);
      return planJob===job&&!job.signal.aborted&&safe()&&enabled&&!active&&next&&next.wc===source.wc&&next.tab===source.tab&&next.frame===source.frame&&next.path===source.path&&next.room===source.room;
    };
    try{
      if(!planAuth)planAuth=require('./mouse-home-signin.cjs').createSignIn({electron,win,valid:()=>safe()&&enabled});
      catalog=null;
      if(action==='plan-login'){
        const data=await planAuth.login(id,job.signal,current);
        if(!current())return denied;
        if(data.welcome)await electron.dialog.showMessageBox(win,{type:'info',title:'Mouse',
          message:tr('Вы используете свой тариф ChatGPT','You’re using your ChatGPT plan'),
          detail:tr('Запросы в этом режиме расходуют лимит вашего тарифа. Управлять расходом можно в настройках ChatGPT.',
            'This chat uses your plan allowance. Manage usage in ChatGPT settings.'),
          buttons:[tr('Понятно','Got it')],signal:job.signal});
        if(!current())return denied;
        const accounts=await planAuth.list();
        return current()?{id:data.id,accounts}:denied;
      }
      if(action==='plan-logout'){
        await planAuth.logout(id);
        if(!current())return denied;
      }
      if(action==='plan-models'){
        const token=await planAuth.token(id,job.signal);
        if(!current())return denied;
        const models=await require('./mouse-home-provider.cjs').planModels(token,job.signal);
        if(!current())return denied;
        catalog={id,aiId,models,source};
        return {models};
      }
      const list=await planAuth.list();
      return current()?{accounts:list}:denied;
    }catch(error){
      if(!current())return denied;
      if(action==='plan-login'&&error?.code==='retry'){
        return {retry:true,error:tr('Не удалось завершить вход. Чтобы запросить новый код у OpenAI, начните вход ещё раз.',
          'Sign-in could not finish. Start sign-in again to request a new code from OpenAI.')};
      }
      if(action==='plan-models'){
        // A temporary model outage must not send a signed-in person back to OAuth.
        // A failed refresh, in contrast, may already have cleared the saved token.
        let accounts;
        try{accounts=await planAuth.list();}catch{return {error:tr('Не удалось проверить аккаунт.','Could not check the account.')};}
        if(!current())return denied;
        const connected=accounts.some(row=>row.id===id&&row.connected);
        return {accounts,id,error:connected?
          (error instanceof require('./mouse-home-provider.cjs').PublicError?error.message:
           tr('Не удалось получить список моделей.','Could not load models.')):
          tr('Для этого аккаунта нужно подтвердить доступ к тарифу ChatGPT.','Confirm plan access for this account.')};
      }
      if(error?.code==='scope'&&current()){
        const list=await planAuth.list();
        return {accounts:list,id:id||list.at(-1)?.id,error:tr('Использование тарифа не разрешено. Войдите снова, чтобы изменить выбор.','Plan usage was not granted. Sign in again to change your choice.')};
      }
      if(error?.localLogout)return {accounts:await planAuth.list(),error:tr('Вы вышли на этом Mac. Проверьте отключение в настройках ChatGPT.','Signed out locally. Check access in ChatGPT settings.')};
      if(error instanceof require('./mouse-home-provider.cjs').PublicError)return {error:error.message};
      const message={
        scope:tr('Войдите ещё раз и разрешите использование тарифа, если эта функция доступна.','Sign in again and allow plan usage if available.'),
        storage:tr('Защищённое хранилище Mac недоступно.','Secure storage is unavailable.'),
        timeout:tr('Время входа истекло. Попробуйте ещё раз.','Sign-in timed out. Please retry.'),
        denied:tr('Разрешение не получено. Проверьте доступ по тарифу или используйте обычный чат.','Not authorized. Check plan access or use the regular chat.'),
        cancel:tr('Вход отменён.','Sign-in cancelled.')
      }[error?.code];
      return {error:message||tr('Не удалось подключить тариф ChatGPT. Проверьте доступ в OpenAI и повторите вход.','Could not connect your ChatGPT plan. Check eligibility and sign in again.')};
    }finally{if(planJob===job)planJob=null;}
  }
  function initialize(){
    if(initialized)return Promise.resolve(true);
    if(!loading)loading=Promise.resolve().then(()=>store.get(profile?[key,setting,peerKey]:key)).then(values=>{
      if(disposed||!values||typeof values!=='object')return false;
      const peer=values[peerKey];
      if(peer&&['id','site','roomId'].every(k=>typeof peer[k]==='string'&&peer[k].length<=256))savedPeer={id:peer.id,site:peer.site,roomId:peer.roomId};
      if(profile)enabled=values[setting]===undefined||values[setting]===true;
      if(!origin)origin=pinnedOrigin(values[key]);
      initialized=true;
      return true;
    }).catch(()=>false).finally(()=>{loading=null;});
    return loading;
  }
  void initialize();
  const configured=()=>!!origin||transport!==listen;
  // No provider request, list of windows, or read grant follows enrollment.
  // Only a successful top-level visit in the ordinary profile can enroll it.
  function track(wc,tab){
    if(!store||origin||seen.has(wc)||tab.lane==='side'||tab.managedExtension)return;
    seen.add(wc);
    wc.on('did-navigate',async(_event,url,status)=>{
      const candidate=!origin&&status>=200&&status<300&&pinnedOrigin(url);
      if(!candidate)return;
      if(!await initialize()||!enabled||origin||!safe()||wc.isDestroyed()||wc.session!==browser.session||tab.lane==='side'||
        browser.tabs.get(tab.id)!==tab||tab.project!==browser.project||wc.getURL()!==url)return;
      origin=candidate;
      emit(profile?capabilities():{phase:'off',configured:true});
      await store.set({[key]:origin}).catch(()=>{});
    });
  }
  for(const tab of browser.tabs.values())if(tab.view?.webContents)track(tab.view.webContents,tab);
  function safe(){
    return !disposed&&!locked&&available()&&!browser.privateMode&&!browser.disposed&&!win.isDestroyed()&&!win.webContents.isDestroyed();
  }
  function capabilities(){
    const ready=safe()&&initialized;
    return {configured:ready&&configured(),...(apiAvailable||profile?{api:ready&&apiAvailable}:{}),...(profile&&ready?{enabled}:{}),...(webAvailable?{sideWeb:ready}:{})};
  }
  async function availability(){
    if(safe()&&!initialized)await initialize();
    return capabilities();
  }
  async function refreshAvailability(){
    const result=await availability();
    if(safe()&&initialized&&(!profile||'enabled' in result))emit(capabilities());
  }
  async function setEnabled(options){
    if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).length!==1||
       !Object.hasOwn(options,'enabled')||typeof options.enabled!=='boolean')throw Error('Invalid Home preference');
    if(!safe()||(!initialized&&!await initialize())||!safe())return capabilities();
    const value=options.enabled,id=++revision;
    if(!value){
      // Stop the entire operation before waiting on disk, including a pending
      // send, login window, snapshot, API request or open approval dialog.
      enabled=false;
      cancel();
      emit(capabilities());
    }
    // Serialize writes, but never allow an older completion to turn Home on.
    const write=writes.then(()=>store.set({[setting]:value}));
    writes=write.catch(()=>{});
    try{await write;}catch{throw Error('Could not save Home preference');}
    if(id===revision&&value&&!disposed){
      enabled=true;
      if(safe())emit(capabilities());
    }
    return capabilities();
  }
  function state(){
    if(!active)return {phase:'off'};
    const {access,options,room,provider}=active;
    const status=access.status();
    if(['connected','reading'].includes(status.phase))active.lease.start();
    const talk=active.talk?.status();
    return {...status,...active.lease.state(),...(talk?{talk}:active.talkNotice?{talkNotice:active.talkNotice}:{}),
      ...(active.talk&&!talk&&active.lease.allows('send')&&status.phase==='connected'?{telegramWindows:access.telegramWindows()}:{}),
      ...(options.scope==='selected'&&access.selection?{selectedWindows:access.selection()}:{}),
      ...(active.web?{web:true,...(active.pending?{phase:'reading'}:{})}:{}),
      ...(active.task?{task:{...active.task}}:{}),
      ...(active.talk&&status.phase==='connected'?{peerWindows:peerRows()}:{}),
      aiId:options.aiId,ids:options.ids,scope:options.scope,room,
      roomId:active.source.room,control:options.control,...(provider?{api:true,provider}:{})};
  }
  function emit(data=state()){
    if(!win.isDestroyed()&&!win.webContents.isDestroyed())win.webContents.send('mouse:home-access-state',data);
  }
  function off(error,needsLogin=false,notice=''){
    voicePairing.reset();
    const old=active;
    if(!old)return state();
    active=null;
    progress.settle(error?'error':'stopped');
    progress.record({action:'stop',phase:error?'error':'stopped'});
    if(needsLogin)loginRequired={id:old.options.aiId,source:old.source};
    old.lease.stop();old.access.stop();
    old.abort.abort();
    clearInterval(old.watch);
    for(const [event,fn] of old.events)old.source.wc.removeListener(event,fn);
    old.client=null;
    const next={aiId:old.options.aiId,phase:error?'error':'off',...(error?{error}:{}),...(needsLogin?{needsLogin:true}:{}),...(notice?{notice}:{}),
      ...(old.draft?{draft:true}:{}),...(old.provider?{api:true,provider:old.provider}:{})};
    emit(next);
    return next;
  }
  function cancel(){
    resetPlan();
    loginRequired=null;off();
    if(webAvailable)emit({draft:true,phase:'off',clear:true});
    closeLogin();
  }
  function closeLogin(){
    if(setup&&!setup.isDestroyed())setup.destroy();
    setup=null;
  }
  function closeFocusedLogin(){
    if(!setup||setup.isDestroyed()||!setup.isFocused())return false;
    closeLogin();return true;
  }
  function signIn(locale,aiId){
    if(active||!origin||!loginRequired||aiId!==loginRequired.id)return state();
    const current=conversation(browser,aiId);
    const prev=loginRequired.source;
    if(!current||current.wc!==prev.wc||current.frame!==prev.frame||current.path!==prev.path)return state();
    if(setup&&!setup.isDestroyed()){
      if(setup.isMinimized())setup.restore();
      setup.show();setup.focus();return state();
    }
    // Only a rejected authentication check can expose this trusted-shell action.
    const login=setup=makeLoginWindow({BrowserWindow,screen:electron.screen,win,session:browser.session});
    login.webContents.on('page-title-updated',event=>event.preventDefault());
    const title=()=>{
      try{login.setTitle('Mouse · '+new URL(login.webContents.getURL()).origin);}catch{}
    };
    login.webContents.on('did-navigate',title);
    login.webContents.on('will-navigate',(e,target)=>{
      try{if(new URL(target).protocol==='https:')return;}catch{}
      e.preventDefault();
    });
    login.once('closed',()=>{if(login===setup)setup=null;});
    void login.loadURL(origin+'/').catch(()=>{
      if(setup===login){login.destroy();emit({phase:'error',error:locale==='en'?'Unable to open the private Mouse connector.':'Не удалось открыть личный коннектор Mouse.'});}
    });
    return state();
  }
  function enable(options,api=false,draft=false,web=false){
    if(active)return state();
    const {aiId,scope,ids,locale}=options;
    const t=(ru,en)=>locale==='en'?en:ru;
    if(api&&!['chatgpt','openai','gemini','deepseek','claude','alice'].includes(options.provider))return {phase:'off',api:true};
    const source=conversation(browser,aiId,api,draft,web);
    if(web&&!source){
      try{
        const url=new URL(browser.tabs.get(aiId)?.view?.webContents.getURL());
        const helper=require('./mouse-home-web.cjs');
        if(helper.googleSearchHost(url)&&!helper.googleAI(url))return {phase:'error',error:t(
          'Откройте Google в режиме ИИ в 13-м окне, затем включите доступ.',
          'Open Google AI Mode in window 13, then enable access.')};
      }catch{}
    }
    if(draft&&(!source||source.path!==options.receiver))return {draft:true,error:t('Проверьте адрес чата и дождитесь загрузки.','Check the chat address and wait for it to load.')};
    if(api&&!source)return {phase:'error',api:true,error:t('Откройте панель ИИ и повторите.','Open the AI panel and try again.')};
    if(!source)return {phase:'error',error:web?t('Дождитесь загрузки беседы в 13-м окне.','Wait for the conversation to load in window 13.'):
      t('Дождитесь загрузки беседы ChatGPT в окне ИИ.','Wait for the conversation to load in the AI panel.')};
    const plan=api&&options.provider==='chatgpt';
    if(plan&&(!catalog||!planAuth||planJob||!profile||!catalog.id||options.account!==catalog.id||aiId!==catalog.aiId||
        catalog.source.wc!==source.wc||catalog.source.frame!==source.frame||catalog.source.path!==source.path||
        catalog.source.room!==source.room||!catalog.models.some(m=>m.id===options.model)||options.key||options.folder))
      return {phase:'error',api:true,error:t('Выберите аккаунт и модель ChatGPT заново.','Choose a ChatGPT account and model again.')};
    catalog=null;
    const item={source,draft,web,options:{aiId,scope,ids:draft||scope==='selected'?ids:[],control:options.control===true},room:browser.mouseDesktops.bank.current().name,
      provider:api?options.provider:'',abort:new AbortController(),events:[],t};
    try{
      item.lease=require('./mouse-home-session.cjs').createSession({control:item.options.control,mode:draft?'each':options.mode,
        minutes:draft?10:options.minutes,unlimited:!api&&!draft?options.unlimited:false});
    }catch{return {phase:'error',api,draft,error:t('Укажите от 1 до 60 минут.','Choose 1 to 60 minutes.')};}
    const valid=item.valid=()=>{
      if(active!==item||!enabled||!safe()||!item.lease.valid())return false;
      const current=conversation(browser,aiId,api,draft,web);
      return !!current&&current.tab===source.tab&&current.wc===source.wc&&current.frame===source.frame&&
        current.path===source.path&&(current.room===source.room||browser.mouseDesktops.bank.followPanel===true);
    };
    if(item.options.control&&!draft&&!api){
      const finish=(why,sent,side,interrupt=false)=>{
        if(active!==item)return;
        const reason={
          manual:t('Диалог завершён','Conversation ended'),
          cancelled:t('Автоответы не включены','Auto-replies cancelled'),
          unavailable:t('Откройте личный чат в мессенджере на последнем сообщении и очистите поля ввода','Open a private chat in the messenger at its latest message and clear both editors'),
          stopped:t('Собеседник попросил остановиться','The other person asked to stop'),
          review:t('Нужен ваш ответ. Проверьте сообщения','Your reply is needed. Check the messages'),
          limit:t('Слишком много сообщений подряд. Проверьте переписку','Too many messages in quick succession. Check the chat'),
          time:t('Время вышло','Time is up'),repeat:t('Повтор ответа','Reply repeated'),
          unsafe:t('Текст требует проверки','Text needs review'),timeout:t('Ответ не получен','No reply'),
          uncertain:t('Отправка не подтверждена','Send unconfirmed'),
          editor:t('Проверьте поля ввода в обоих чатах','Check both message fields'),
          changed:t('Чат изменился','Chat changed')
        }[why]||t('Разговор остановлен','Conversation stopped');
        const notice=[side,reason].filter(Boolean).join(' · ')+t(' · отправлено ',' · sent ')+sent;
        // End only the relay. The original receiver, scope, expiry and consent
        // must still be valid. Never renew a lease, silently resend or re-pair.
        if(interrupt||why==='time'||!valid()||!item.lease.valid()||!item.access.usable())return off('',false,notice);
        item.talkNotice=notice;
        progress.record({action:'dialogue',phase:['manual','stopped'].includes(why)?'done':'stopped'});
        emit();
      };
      item.talk=require('./mouse-home-session.cjs').createTalk({browser,source,lease:item.lease,
        signal:item.abort.signal,valid,emit,finish,win,electron,t,io:talkIO});
    }
    async function approve({site,title,action,target,value,proposal},signal){
      if(!valid()||!item.options.control||signal?.aborted)return false;
      if(item.talk?.active())return false;
      if(action==='talk')return !!item.talk&&item.talk.confirm(proposal,value,signal);
      if(item.lease.allows(action))return true;
      if(!electron.dialog)return false;
      const labels={
        open_adjacent:t('Открыть рядом','Open alongside'),open_room:t('Открыть в комнате','Open in room'),
        switch_room:t('Сменить комнату','Switch room'),focus_window:t('Показать окно','Focus window'),
        close_window:t('Закрыть окно','Close window'),copy:t('Скопировать текст или изображение','Copy text or image'),
        draw:t('Передать штрих редактору','Draw on canvas'),download:t('Скачать файл','Download file'),
        send:t('Отправить сообщение или изображение','Send a message or image'),search:t('Искать в Google','Search Google'),
        click:t('Нажать','Click'),type:t('Ввод или вставка','Type or paste'),scroll:t('Прокрутить','Scroll'),
        navigate:t('Открыть адрес','Open URL'),back:t('Назад','Back'),forward:t('Вперёд','Forward'),reload:t('Обновить','Reload')
      };
      if(!Object.hasOwn(labels,action))return false;
      const clean=x=>String(x||'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,' ');
      const limit=AbortSignal.timeout(api?60000:30000);
      const stopped=AbortSignal.any([item.abort.signal,limit,...(signal?[signal]:[])]);
      const details=[clean(site),clean(title).slice(0,150),clean(target).slice(0,180),value&&'«'+clean(value)+'»'].filter(Boolean);
      const result=await electron.dialog.showMessageBox(win,{type:'question',
        title:'Mouse',message:t('Разрешить действие ИИ?','Allow this AI action?')+' · '+labels[action],
        detail:details.join('\n')+'\n\n'+t('Проверьте сайт, получателя и действие. Разрешение действует один раз.',
          'Check the site, recipient and action. This approval applies once.'),
        buttons:[t('Отмена','Cancel'),t('Разрешить один раз','Allow once')],defaultId:0,cancelId:0,
        noLink:true,signal:stopped});
      return !stopped.aborted&&result.response===1&&valid();
    }
    item.approve=approve;
    loginRequired=null;active=item;
    progress.record({action:'access',phase:'working'});
    // The shell owns the live policy. Websites and incoming jobs cannot
    // authorize another receiver or enlarge its scope.
    try{
      const extras=item.options.control?require('./mouse-home-extras.cjs').createExtras({browser,win,electron,scope,talk:item.talk,lease:item.lease,signal:item.abort.signal}):null;
      const indicate=draft?undefined:require('./mouse-home-indicator.cjs').createIndicator({electron,win,browser,signal:item.abort.signal});
      item.access=draft?require('./mouse-home-web.cjs').createWeb({browser,source,options:item.options,valid,approve,t,extras}):grant({browser,options:item.options,valid,emit,live:true,direct:api||web,approve,extras,indicate,
        progress:progress.record,
        localOnly:()=>item.talk?.status()?.telegram===true,sessionConsent:()=>item.lease.allows('send')});}
    catch{
      active=null;item.abort.abort();
      progress.record({action:'access',phase:'error'});
      return {phase:'error',api,draft,error:t('Нет доступных окон. Откройте страницу или обновите выбор.','No eligible windows. Open a page or refresh your selection.')};
    }
    if(api){
      try{
        item.client=createProvider({provider:item.provider,
          ...(plan?{getToken:signal=>planAuth.token(options.account,signal)}:{}),key:options.key,model:options.model,folder:options.folder,
          control:item.options.control,sessionConsent:item.lease.state().mode==='session',signal:item.abort.signal,invoke:item.access.invoke});
      }catch{
        return off(t('Проверьте ключ API, модель и параметры подключения.','Check your API key, model and settings.'));
      }
    }
    const revoke=()=>{if(active===item)off();};
    if(source.wc)item.events=[['destroyed',revoke],['render-process-gone',revoke],
      ['did-start-navigation',(_e,url,inPlace,main)=>{
        if(!(_e?.isMainFrame??main))return;
        try{
          const to=new URL(_e?.url??url);
          if((_e?.isSameDocument??inPlace)&&(api||draft||web?to.href===source.path:
              to.origin==='https://chatgpt.com'&&to.pathname===source.path))return;
        }catch{}
        revoke();
      }]];
    for(const [event,handler] of item.events)source.wc.on(event,handler);
    let ticks=0;
    item.watch=setInterval(()=>{
      if(active!==item)return;
      if(!item.lease.valid()){
        const talk=item.talk?.status();
        if(talk)off('',false,t('Время вышло · отправлено ','Time is up · sent ')+talk.sent);
        else off(t('Время управления истекло. Доступ закрыт.','Control time expired. Access closed.'));
        return;
      }
      if(!item.access.usable()){off();return;}
      if(++ticks%2===0){
        try{item.access.refresh();}catch{off();}
      }
    },500);
    item.watch.unref?.();
    emit();
    if(draft)return item.access.run('draft-prepare');
    if(api||web){progress.record({action:'access',phase:'done'});return state();}
    attach(item.access,item.abort.signal,error=>{
      if(active!==item)return;
      const auth=error?.message==='auth';
      off(auth?t('Для доступа к Дому войдите в коннектор и снова включите доступ.','Sign in to the connector and turn Home access back on.'):
         t('Коннектор недоступен. Проверьте соединение и повторите.','Connector unavailable. Check your connection and try again.'),auth);
    },true);
    return state();
  }
  async function ask(item,text){
    const failed=()=>({error:item.provider==='chatgpt'?item.t('Нет ответа. Проверьте доступ в ChatGPT.','No response. Check your ChatGPT plan.'):item.t('Ответ не получен. Проверьте подключение и лимит API.','No answer. Check your connection and API quota.')});
    if(!item.client||item.pending||typeof text!=='string'||!text.trim()||text.length>8000)return failed();
    item.pending=true;
    progress.record({action:'task',phase:'working'});
    try{
      const answer=await item.client.send(text);
      const valid=active===item&&item.access.usable()&&typeof answer==='string';
      if(valid){progress.record({action:'task',phase:'done'});progress.record({action:'reply',phase:'done'});}
      else progress.record({action:'task',phase:'error'});
      return valid?{answer}:failed();
    }catch(error){
      progress.record({action:'task',phase:'error'});
      if(active===item&&error instanceof require('./mouse-home-provider.cjs').PublicError)return {error:error.message};
      return failed();
    }
    finally{item.pending=false;}
  }
  async function askWeb(item,text){
    const runner=require('./mouse-home-chat-runner.cjs');
    if(!item.web||item.pending||item.peerStarting||item.talk?.active()||!item.valid()||typeof text!=='string'||!text.trim()||!runner.safeText(text.trim(),1500))return {error:'Проверьте поручение и текущий диалог.'};
    const signal=AbortSignal.any([item.abort.signal,AbortSignal.timeout(180000)]);
    item.pending=true;
    item.task={phase:'working',message:item.t('ИИ работает над поручением','AI is working on the task')};
    progress.record({action:'task',phase:'working'});emit();
    try{
      const answer=await runner.runTask({source:{wc:item.source.wc,url:item.source.path},signal,valid:item.valid,
        mode:item.options.control?(item.lease.state().mode==='session'?'session':'confirm'):'read',scope:item.options.scope,text:text.trim(),
        invoke:item.access.invoke,visit:async args=>{
          const action=args.seconds?'preview_room':'switch_room';
          progress.record({action,phase:'working'});
          try{
            const result=await require('./mouse-home-rooms.cjs').visitRoom({browser,win,scope:item.options.scope,
              valid:()=>item.valid()&&!signal.aborted,approve:q=>item.approve(q,signal),signal,...args});
            progress.record({action,phase:item.valid()&&!signal.aborted?'done':'error'});
            return result;
          }catch(error){progress.record({action,phase:'error'});throw error;}
        }});
      if(!item.valid())return state();
      if(signal.aborted)throw Error('Task timeout');
      item.task={phase:'done',message:item.t('Ответ получен','Reply received'),answer};
      progress.record({action:'task',phase:'done'});
      progress.record({action:'reply',phase:'done'});
    }catch(error){
      if(!item.valid())return state();
      const notes={DRAFT:['В чате остался черновик. Сохраните его перед поручением.','The chat has a draft. Save it before running a task.'],
        NO_INPUT:['Не найдено поле ввода. Проверьте вход и адрес беседы.','No message field. Check the chat address and sign-in.'],
        NO_WINDOWS:['Нет доступных окон в выбранной области.','No windows are available in the selected scope.'],
        NO_ECHO:['Отправка не подтверждена. Проверьте беседу перед повтором.','Delivery is unconfirmed. Check the conversation before retrying.'],
        NO_SEND:['Отправка недоступна. Проверьте поле ввода.','Send is unavailable. Check the editor.'],
        NO_REPLY:['Не удалось прочитать полный ответ. Проверьте беседу.','Could not read the complete reply. Check the chat.']};
      const pair=notes[error?.code]||['Поручение остановлено. Проверьте ответ ИИ и результат в окнах.','Task stopped. Check the AI reply and window contents.'];
      item.task={phase:'error',message:item.t(...pair)};
      progress.record({action:'task',phase:'error'});
    }finally{item.pending=false;if(item.valid())emit();}
    return state();
  }
  async function startPeer(options){
    const item=active;
    if(!item?.talk||item.options.aiId!==options.aiId||item.pending||item.peerStarting||item.talk.active()||!item.valid())return state();
    const row=item.access.peerWindow?.(options.id);
    if(!row||!peerEligible(item,row))return {...state(),error:item.t('Выберите доступного собеседника.','Choose an available conversation.')};
    const wc=browser.tabs.get(row.id)?.view?.webContents;
    const thread=require('./mouse-home-dialogue.cjs').thread;
    let started=false;
    item.peerStarting=true;
    try{
      if(wc&&thread(wc.getURL()))started=await item.talk.startPeer(row,options.topic||'');
      else started=item.talk.startTelegram(row,options.topic||'');
    }finally{item.peerStarting=false;}
    if(active!==item||!item.valid())return state();
    if(!started)return {...state(),error:item.t('Диалог не начат. Проверьте тему, беседы и разрешение на управление.','Conversation did not start. Check the topic, both chats and control permission.')};
    const next={id:row.id,site:row.site,roomId:row.roomId};savedPeer=next;
    if(store)void store.set({[peerKey]:next}).catch(()=>{});
    progress.record({action:'dialogue',phase:'working'});emit();return state();
  }
  function request(event,action,options={}){
    trusted(event);
    if(action==='available')return availability();
    if(action==='orchestra')return {phase:'off'};
    if(profile&&action==='set-enabled')return setEnabled(options);
    if(!safe()){cancel();return {phase:'off'};}
    if(!enabled)return {phase:'off'};
    if(!options||typeof options!=='object'||Array.isArray(options)||JSON.stringify(options).length>(action==='askAPI'?50000:8192))throw Error('Invalid request');
    if(active&&!active.access.usable())off();
    if(action==='hub-state')return hub(options);
    if(action==='hub-clear'){if(liveSide(options.aiId))progress.clear();return hub(options);}
    if(action==='select-peer')return selectPeer(options);
    if(action==='start-peer')return startPeer(options);
    if(['plan-login','plan-logout','plan-accounts','plan-models','plan-usage','plan-cancel'].includes(action))return managePlan(action,options);
    if(action==='microphone')return browser.mouseMicrophone?.settings();
    if(!(webAvailable&&['draft-list','draft-prepare','draft-insert','draft-act','draft-stop','enableWeb','askWeb','state','disable','stop-talk','start-telegram'].includes(action))&&!configured()&&!(apiAvailable&&['state','enableAPI','askAPI','disable'].includes(action)))return {phase:'off'};
    if(webAvailable&&action.startsWith('draft-')){
      if(active&&(!active.draft||options.aiId!==active.options.aiId))return {error:'Закройте предыдущее подключение.'};
      if(action==='draft-stop'){if(active)off();return {stopped:true};}
      if(action==='draft-list')return {windows:availableWindows(browser,{live:true})};
      if(action==='draft-prepare'){
        if(active)off();
        if(options.scope==='room'){
          if(options.control!==false||options.roomId!==browser.mouseDesktops.bank.active)
            return {error:'Выберите текущую комнату заново.'};
          return enable({...options,control:false},false,true);
        }
        return enable({...options,scope:'selected'},false,true);
      }
      if(active&&['draft-insert','draft-act'].includes(action))return active.access.run(action);
      return {error:'Обновите снимок окна.'};
    }
    if(active?.draft&&['setup','enableAPI','enable','enableWeb'].includes(action))off();
    if(webAvailable&&action==='enableWeb')return enable(options,false,false,true);
    if(webAvailable&&action==='askWeb'&&active?.web&&active.options.aiId===options.aiId)return askWeb(active,options.text);
    if(action==='start-telegram'){
      // This is a trusted panel action. No MCP command, AI output or page
      // can switch on automatic replies or nominate a new recipient.
      if(!active?.talk||active.options.aiId!==options.aiId||active.talk.active())return state();
      const item=active;
      const row=item.access.telegramWindow(options.id);
      item.talkNotice='';
      if(!row||!item.talk.startTelegram(row,options.topic??'')){
        item.talkNotice=item.t('Проверьте окно мессенджера, тему и разрешение на управление.','Check the messenger chat, topic and control consent.');
        emit();
      }
      return state();
    }
    if(action==='stop-talk'){
      if(!active?.talk||active.options.aiId!==options.aiId)return {phase:'off'};
      active.talk.stopConversation();
      return state();
    }
    if(action==='disable')return !active||options.aiId===active.options.aiId?off():{phase:'off'};
    if(action==='setup')return signIn(options.locale,options.aiId);
    if(action==='state')return {...(active?.draft?{phase:'off'}:state()),windows:availableWindows(browser,{live:true})};
    if(apiAvailable&&action==='enableAPI')return enable(options,true);
    if(apiAvailable&&action==='askAPI'&&active?.client&&active.options.aiId===options.aiId)return ask(active,options.text);
    if(action==='enable')return enable(options);
    if(action==='confirm'&&active&&!active.draft&&active.options.aiId===options.aiId){
      const item=active;
      if(item.access.confirm(options.code)){closeLogin();progress.record({action:'access',phase:'done'});return state();}
      const message=item.t('Код не совпал. Возьмите код из текущей беседы.','Code does not match. Use the code from this conversation.');
      return item.access.usable()?{...state(),error:message}:off(message);
    }
    return {phase:'off'};
  }
  // Called only by the native local recognizer after an addressed voice
  // command. Wake/open by itself never enables Home access.
  async function voiceBegin({wc,scope='room',control=false,session=false,valid=()=>false}={}){
    await availability();
    const failed=message=>({ok:false,message});
    if(!safe()||!enabled||!configured()||valid()!==true)return failed('Проверьте подключение Mouse в разделе «Показать мой Дом ИИ» в шапке 13-го окна.');
    if(!['home','room'].includes(scope)||typeof control!=='boolean'||typeof session!=='boolean'||session&&!control)
      return failed('Уточните область доступа к Дому.');
    const tab=[...browser.tabs.values()].find(t=>t.view?.webContents===wc),source=tab&&conversation(browser,tab.id);
    if(!source||valid()!==true)return failed('Откройте беседу ChatGPT в 13-м окне и дождитесь загрузки.');
    if(active){
      if(active.source.wc!==wc||active.web||active.draft||active.provider||!active.valid())return failed('Закройте предыдущее подключение к Дому.');
      return {ok:true,phase:active.access.status().phase};
    }
    const result=enable({aiId:tab.id,scope,control,locale:'ru',mode:session?'session':'each',...(session?{unlimited:true}:{minutes:5})});
    if(!['waiting','confirm','connected'].includes(result.phase))return failed(result.error||'Не удалось начать подключение к Дому.');
    return {ok:true,phase:result.phase};
  }
  ipcMain.handle('mouse:home-access',request);
  const lock=()=>{locked=true;cancel();},unlock=()=>{locked=false;void refreshAvailability();};
  const events=[[powerMonitor,'lock-screen',lock],[powerMonitor,'unlock-screen',unlock],[powerMonitor,'suspend',cancel],
    [win.webContents,'render-process-gone',cancel],[win.webContents,'did-start-navigation',(_e,_url,_same,main)=>{if(_e?.isMainFrame??main)cancel();}],
    [win,'closed',cancel]];
  for(const [target,event,fn] of events)target.on(event,fn);
  return {voicePairReset:()=>voicePairing.reset(),voicePairTarget:()=>safe()&&enabled&&active&&!active.provider&&!active.web&&!active.draft&&active.valid()&&active.access.status().phase==='confirm'?active.options.aiId:null,voicePair:(action,args)=>voicePairing.run(action,args),voiceBegin,voiceProviders:()=>initialized&&safe()?[...sideOrigins].map(origin=>({origin,name:new URL(origin).hostname,blocked:false})):[],track,cancel,closeFocusedLogin,refreshAvailability,dispose(){disposed=true;cancel();ipcMain.removeHandler('mouse:home-access');
    for(const [target,event,fn] of events)target.removeListener(event,fn);}};
}
module.exports={install,conversation,makeLoginWindow};
