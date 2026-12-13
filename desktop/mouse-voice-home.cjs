'use strict';
const path=require('node:path');
const {spawn}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const {createInterface}=require('node:readline');
const {setTimeout:sleep}=require('node:timers/promises');
const {commands,parseCommand,recognition}=require('./mouse-voice-commands.cjs');
const {profile,identify,windowsApp,clean,due}=require('./mouse-voice-profile.cjs');
const target=require('./mouse-voice-target.cjs');

function install({electron,win,browser,show,trusted,available,accountName,providers,spawnChild=spawn,actions=target,
  platform=process.platform,appNative,resourcesPath=process.resourcesPath,
  runtime=path.join(resourcesPath,'mouse-voice',platform==='win32'?'mouse-voice.exe':'mouse-voice')}){
 const {ipcMain,powerMonitor,app,shell,systemPreferences:permissions,Notification,dialog,clipboard}=electron;
 const windows=platform==='win32';
 const prefs=profile(app.getPath('userData'),{platform,appNative});
 const microphone=()=>{try{return permissions.getMediaAccessStatus('microphone')==='granted';}catch{return false;}};
 const permissionMessage=windows?'В параметрах конфиденциальности Windows разрешите доступ к микрофону для классических приложений.':
  'Разрешите Mouse доступ к микрофону в настройках macOS.';
 let ready=false,unreadable=false,closed=false,locked=false,suspended=false,shellReady=false;
 let phase='off',message='',generation=0,serial=Promise.resolve(),stopping=false,handed=false;
 let helper,speech,awaiting,pending,session,awake=false,busy=false,pin=null,table;
 const can=()=>!closed&&!locked&&!suspended&&!win.isDestroyed()&&!win.webContents.isDestroyed()&&available();
 const live=()=>can()&&shellReady&&ready&&!unreadable;
 const current=n=>n===generation&&live()&&!stopping;
 const guard=n=>{if(!current(n))throw Error();};
 function state(){
  if(!can())return {enabled:false,phase:'off',name:'',accountName:'',apps:[],dates:[]};
  const {enabled,name,dates,apps}=prefs.data;
  return {enabled,phase,name,accountName:clean(accountName(),48),message,chatgptMic:prefs.data.chatgptMic===true,
   dates:dates.map(({id,title,when,annual})=>({id,title,when,annual})),apps:apps.map(({id,name})=>({id,name}))};
 }
 function emit(extra){
  if(can()&&shellReady)win.webContents.send('mouse:voice-state',{...state(),...extra});
 }
 function set(p,m=''){phase=p;message=m;emit();}
 function queue(fn){const job=serial.then(fn);serial=job.catch(()=>{});return job;}
 const loaded=prefs.load().then(()=>{ready=true;},()=>{unreadable=true;phase='error';message='Не удалось прочитать профиль голосовых команд.';});
 function finish(p='paused',msg=''){
  if(p!=='handoff')browser.mouseMicrophone?.cancelVoice?.();
  generation++;session?.abort();session=null;pending?.resolve(null);
  awaiting?.done(false);busy=false;awake=false;pin=null;actions.resetClipboard();
  const proc=helper;helper=null;
  if(proc){proc.stdin.end('{"op":"stop"}\n');proc.kill();}
  speech?.kill();speech=null;
  set(p,msg);
 }
 function pause(){finish(prefs.data.enabled?'paused':'off');}
 function fault(){finish('error',windows?'Проверьте микрофон и разрешение в Windows. Затем выключите и включите голосовые команды.':
  'Проверьте микрофон и разрешение в macOS. Затем выключите и включите голосовые команды.');}
 function rpc(op){
  if(awaiting||!helper||(op!=='pause'&&!microphone()))return Promise.resolve(false);
  return new Promise(resolve=>{
   const done=result=>{clearTimeout(t);awaiting=null;resolve(result);};
   const t=setTimeout(()=>done(false),15000);
   awaiting={event:op==='pause'?'paused':'ready',done};
   try{helper.stdin.write(JSON.stringify({op,...(op==='pause'?{}:recognition(table,awake))})+'\n');}
   catch{done(false);}
  });
 }
 async function start(continuing=false){
  if(!live()||!prefs.data.enabled||stopping||handed||helper||busy)return;
  if(!microphone())return finish('error',permissionMessage);
  const n=++generation;
  session=new AbortController();busy=true;awake=continuing;set('loading');
  try{
   const child=helper=spawnChild(runtime,[],{stdio:['pipe','pipe','ignore'],shell:false,windowsHide:true});
   const fail=()=>{if(helper===child)fault();};
   child.once('error',fail);child.once('exit',fail);child.stdin.on('error',fail);
   createInterface({input:child.stdout}).on('line',line=>{
    if(helper!==child)return;
    let data;try{data=JSON.parse(line);}catch{return fail();}
    if(data.event==='error')return fail();
    if(awaiting&&awaiting.event===data.event)return awaiting.done(true);
    if(data.event==='result'&&current(n)&&!busy&&['listening','waiting'].includes(phase)){
     if(!microphone())return finish('error',permissionMessage);
     const command=parseCommand(table,data.text,awake);
     if(command)void run(command,n);
    }
   });
   table=commands({apps:prefs.data.apps,providers:providers()});
   if(!await rpc('start'))throw Error();
   if(current(n)){busy=false;set(awake?'listening':'waiting');}
  }catch{if(current(n))fault();}
 }
 async function say(text,n){
  guard(n);set('speaking',text);
  const spoken=await new Promise(resolve=>{
   const child=speech=spawnChild(windows?runtime:'/usr/bin/say',windows?['--say']:['-v','Milena'],
    {stdio:['pipe','ignore','ignore'],shell:false,windowsHide:true});
   const t=setTimeout(()=>{child.kill();done(false);},8500);
   function done(ok){clearTimeout(t);if(speech===child)speech=null;resolve(ok);}
   child.once('error',()=>done(false));child.once('exit',code=>done(code===0));
   child.stdin.on('error',()=>{});child.stdin.end(windows?text:text+'\n','utf8');
  });
  if(!spoken&&current(n))emit({reminder:text});
  await sleep(250);
 }
 function route(payload,n){
  guard(n);
  return new Promise(resolve=>{
   const id=randomUUID(),until=Date.now()+7500;
   const t=setTimeout(()=>pending?.id===id&&pending.resolve(null),7500);
   pending={id,resolve:answer=>{clearTimeout(t);pending=null;resolve(answer);}};
   win.webContents.send('mouse:voice-route',{id,until,...payload});
  });
 }
 function visible(t){
  try{
   const bank=browser.mouseDesktops.bank,wc=t.view.webContents;
   return browser.tabs.get(t.id)===t&&bank.members[t.id]===bank.current().id&&t.project===browser.project&&
    t.visible&&t.view.getVisible()&&!t.previewOf&&!t.internal&&!t.error&&!wc.isDestroyed()&&
    wc.session===browser.session&&!wc.isLoadingMainFrame();
  }catch{return false;}
 }
 function registered(origin){return providers().some(p=>p.origin===origin&&!p.blocked);}
 async function inPage(kind,n){
  if(!win.isFocused()||win.isMinimized())return 'Вернитесь в Дом и выберите окно.';
  const ai=kind==='activate'||kind==='voice';
  const focused=[...browser.tabs.values()].find(t=>visible(t)&&t.view.webContents.isFocused());
  const pinned=ai?pin:null;
  const desired=pinned?.id||(ai&&focused&&!registered(new URL(focused.view.webContents.getURL()).origin)?'':focused?.id)||'';
  const result=await route({kind:'select',ai,pin:desired,origins:ai?providers().filter(p=>!p.blocked).map(p=>p.origin):[]},n);
  guard(n);
  const tab=browser.tabs.get(result?.tabId);
  if(!visible(tab)||!result?.ok||desired&&desired!==tab.id)return 'Выберите нужное окно и дождитесь загрузки.';
  const wc=tab.view.webContents,origin=new URL(wc.getURL()).origin,frame=wc.mainFrame;
  if(ai&&(!registered(origin)||pinned&&origin!==pinned.origin))return 'Проверьте адрес чата и разрешения в Оркестрации.';
  const selected=()=>win.isFocused()&&!win.isMinimized()&&visible(tab)&&wc.mainFrame===frame&&
    (!ai||registered(origin))&&(!focused||!!pinned||!desired||wc.isFocused());
  const valid=()=>current(n)&&selected();
  if(!valid())return 'Окно изменилось.';
  // A handoff ends the listener generation before the service may request
  // audio. Continue validating the chosen page independently of the listener.
  const permitted=()=>live()&&!stopping&&prefs.data.enabled&&prefs.data.chatgptMic===true&&selected();
  const decide=kind==='voice'&&origin==='https://chatgpt.com'&&permitted()
   ?browser.mouseMicrophone?.prepareVoice?.(wc,permitted):undefined;
  let response;
  try{
   response=await actions[kind]({wc,valid,signal:session.signal,clipboard,registeredOrigin:registered(origin)?origin:undefined});
   guard(n);
  }finally{
   decide?.(response?.ok===true&&response.handedOff===true&&current(n));
  }
  if(response.handedOff){handed=true;finish('handoff',response.message||'Чтобы вернуться к командам, нажмите «Снова слушать команды».');}
  return response.ok?({activate:'Команда отправлена в чат.',copy:'Скопировано.',paste:'Вставлено.'}[kind]||''):response.message;
 }
 async function media(command,n){
  const {operation,origin,slot,room,music}=command;
  // Stay within the chosen room. Never treat 'ambiguous' as 'open another'.
  const hint='Уточните окно с музыкой или видео.';
  pin=null;
  show();
  let result=await route({kind:'locate',origin,room,slot,music},n);guard(n);
  if(result?.missing===true&&music&&operation==='play'&&origin==='https://vk.com'){
   result=await route({kind:'open',url:command.url,ai:false,matchOrigin:false,room,slot},n);guard(n);
  }
  const tab=browser.tabs.get(result?.tabId);
  if(!result?.ok||!tab)return hint;
  const wc=tab.view.webContents;
  const matches=()=>{
   try{
    const url=new URL(wc.getURL());
    return (!origin||url.origin===origin)&&(!music||/^\/(?:audios?(?:-?\d+)?|music)\/?$/.test(url.pathname));
   }catch{return false;}
  };
  if(music){
   // Wait for the newly opened document only. Playback is dispatched once.
   const until=performance.now()+6000;
   while(current(n)&&performance.now()<until&&browser.tabs.get(tab.id)===tab&&!wc.isDestroyed()&&
     win.isFocused()&&!win.isMinimized()&&(!visible(tab)||!matches()||wc.isLoading?.())){
    await sleep(100,undefined,{signal:session.signal});
   }
  }
  guard(n);
  const frame=wc.mainFrame,epoch=tab.navigationEpoch;
  const valid=()=>current(n)&&win.isFocused()&&!win.isMinimized()&&visible(tab)&&
   wc.mainFrame===frame&&epoch===tab.navigationEpoch&&matches();
  if(!valid())return hint;
  const response=await actions.media({wc,valid,signal:session.signal,origin,operation});
  guard(n);
  return response?.message||(response?.ok?'':hint);
 }
 async function execute(command,n){
  const {kind}=command;
  if(kind==='wake'){
   awake=true;pin=null;show();emit({awakened:true});
   const name=clean(prefs.data.name||accountName(),48).replace(/[^\p{L} -]/gu,'').trim();
   const text='Привет'+(name?', '+name:'')+'! Я слушаю.';
   await say(text,n);return text;
  }
  if(kind==='sleep'){awake=false;pin=null;actions.resetClipboard();return '';}
  if(kind==='minimize'){win.minimize();return '';}
  if(kind==='show'){show();return '';}
  if(kind==='app'){
   const a=prefs.data.apps.find(a=>a.id===command.id);
   const reselect='Заново выберите приложение в настройках.';
   if(!a)return reselect;
   if(windows){
    try{
     return await windowsApp(a.file,key=>{
      guard(n);
      if(key!==a.key||!prefs.data.apps.includes(a))return reselect;
      return new Promise(resolve=>{
       const child=spawnChild(a.file,[],{stdio:'ignore',shell:false,cwd:path.win32.dirname(a.file)});
       child.once('error',()=>resolve('Приложение не открылось.'));
       child.once('spawn',()=>{child.unref();resolve('');});
      });
     },appNative);
    }catch{return reselect;}
   }
   if(await identify(a.file)!==a.key)return reselect;
   guard(n);
   if(!prefs.data.apps.includes(a))return '';
   return await shell.openPath(a.file)?'Приложение не открылось.':'';
  }
  if(kind==='media')return media(command,n);
  if(['room','open','focus','grid'].includes(kind)){
   pin=null;
   if(command.ai&&!registered(new URL(command.url).origin))return 'Проверьте список ИИ и ограничения в Оркестрации.';
   show();
   const answer=await route(command,n);guard(n);
   if(!answer?.ok)return 'Проверьте комнату и номер окна. Если открыто несколько вкладок сервиса, укажите окно.';
   if(command.ai)pin={id:answer.tabId,origin:new URL(command.url).origin};
   return '';
  }
  return inPage(kind,n);
 }
 async function run(command,n){
  busy=true;
  if(command.kind==='disable'){await disable().catch(()=>{});return;}
  try{
   if(!await rpc('pause'))throw Error();
   guard(n);
   let msg;
   try{msg=await execute(command,n);}catch{msg='Не удалось выполнить команду. Проверьте окно или настройки.';}
   guard(n);
   table=commands({apps:prefs.data.apps,providers:providers()});
   if(!await rpc('resume'))throw Error();
   guard(n);busy=false;set(awake?'listening':'waiting',msg);
   if(msg&&command.kind!=='wake')emit({reminder:msg});
  }catch{if(current(n))fault();}
 }
 async function disable(){
  stopping=true;handed=false;finish('off');
  return queue(async()=>{
   try{await prefs.save({enabled:false});}
   catch{set('error','Микрофон остановлен. Выключение не сохранилось.');throw Error();}
   finally{stopping=false;emit();}
   return state();
  });
 }
 async function request(event,action,payload={}){
  trusted(event);
  if(!can())throw Error('Дом недоступен.');
  if(action==='route'){
   if(pending&&payload.id===pending.id)pending.resolve(payload);
   return;
  }
  await loaded;
  if(!can())throw Error('Дом недоступен.');
  shellReady=true;
  if(unreadable)return {...state(),error:message};
  if(action==='state'){
   if(phase==='off'&&prefs.data.enabled)void start();
   return state();
  }
  if(action==='disable')return disable();
  const n=generation;
  try{
   if(action==='enable'||action==='resume'){
    if(action==='resume'&&!prefs.data.enabled)return state();
    if(helper||stopping)return state();
    browser.mouseMicrophone?.cancelVoice?.();
    if(!microphone()){
     if(windows||action==='resume'||!await permissions.askForMediaAccess('microphone')||!microphone())return {...state(),error:permissionMessage};
    }
    guard(n);
    await queue(()=>prefs.save({enabled:true},()=>guard(n)));
    guard(n);const continuing=handed&&phase==='handoff'&&action==='resume';handed=false;void start(continuing);
   }else if(action==='chatgptMic'){
    const value=payload.enabled;
    if(typeof value!=='boolean'||(value&&!win.isFocused()))throw Error();
    browser.mouseMicrophone?.cancelVoice?.();
    await queue(()=>prefs.save({chatgptMic:value},()=>guard(n)));
    guard(n);
   }else{
    const error=await queue(async()=>{
     guard(n);
     const value=await prefs.edit(action,payload,()=>guard(n),()=>dialog.showOpenDialog(win,{title:'Выберите приложение для голосового запуска',
      ...(windows?{}:{defaultPath:'/Applications'}),properties:['openFile','dontAddToRecent'],
      filters:[{name:'Приложения',extensions:[windows?'exe':'app']}]}));
     guard(n);return value;
    });
    if(error)return {...state(),error};
   }
   emit();return state();
  }catch{return {...state(),error:'Не удалось сохранить изменения в локальном профиле.'};}
 }
 let checking=false;
 async function remind(){
  if(!live()||checking||!prefs.data.dates.length)return;
  const n=generation;
  checking=true;
  try{
   await queue(async()=>{
    guard(n);
    const now=Date.now(),titles=[];
    const dates=prefs.data.dates.map(d=>{
     const last=due(d,now);
     if(!last)return d;
     titles.push(d.title);return {...d,last};
    });
    if(!titles.length)return;
    const reminder=titles.join(' · ');
    emit({reminder});
    if(Notification?.isSupported())new Notification({title:'Mouse',body:reminder}).show();
    await prefs.save({dates},()=>guard(n));
   });
  }catch{}finally{checking=false;}
 }
 function resume(){if(live()&&!handed){void start();void remind();}}
 const tick=setInterval(()=>{
  if(helper&&!live())pause();
  else if(helper&&!microphone())finish('error',permissionMessage);
  void remind();
 },15000);
 tick.unref?.();
 function reload(){shellReady=false;pause();if(!handed)phase='off';}
 function dispose(){
  if(closed)return;
  closed=true;pause();clearInterval(tick);
  ipcMain.removeHandler('mouse:voice-home');
  for(const [emitter,event,fn] of events)emitter.removeListener(event,fn);
 }
 const events=[
  [powerMonitor,'lock-screen',()=>{locked=true;pause();}],[powerMonitor,'unlock-screen',()=>{locked=false;resume();}],
  [powerMonitor,'suspend',()=>{suspended=true;pause();}],[powerMonitor,'resume',()=>{suspended=false;resume();}],
  [win.webContents,'render-process-gone',reload],[win.webContents,'did-start-navigation',(e,url,same,main)=>{if((e?.isMainFrame??main)&&!same)reload();}],
  [win,'closed',dispose],[app,'will-quit',dispose]
 ];
 for(const [emitter,event,fn] of events)emitter.on(event,fn);
 ipcMain.handle('mouse:voice-home',request);
 return {pause,resume,dispose,remind};
}
module.exports={install};
