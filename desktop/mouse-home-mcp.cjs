'use strict';
// Reading is the default. Control requires a separate opt-in at connection
// time. Local approvals and the timer are enforced by the Mac shell.
// No native tab, room, profile or device IDs leave the process.
const {randomInt,randomBytes,createHash} = require('node:crypto');
const {createReader} = require('./mouse-home-reader.cjs');
const {safePreview} = require('./mouse-home-transport.cjs');
const failure = (text = 'Окно недоступно или доступ завершён.') => ({failed:true, text});
const ok = text => ({failed:false, text});
const roomLabel = name => name.replace(/^Стол (\d+)$/, 'Комната $1');
// These fixed reasons distinguish an unpaired client context from a revoked
// grant. Never include either binding, a URL, a pairing code or tool arguments.
// The encrypted bridge may also carry a bounded, explicitly captured preview.
const connectionMessages=Object.freeze({
  invalid_binding:'ChatGPT не передал корректный контекст беседы. Доступ к окнам не открыт. Повторите запрос из подключённой беседы.',
  unbound_binding:'Этот контекст ChatGPT не подключён к Mouse. Текущий доступ не изменён. Запросите код подключения Mouse в этой беседе и подтвердите его в прежней строке кода панели «Показать мой Дом ИИ» на Mac. Одинаковый аккаунт сам по себе не открывает доступ.',
  pending_pair:'Подключение этой беседы ещё не подтверждено. Введите полученный код в панели «Показать мой Дом ИИ» на Mac.',
  inactive_grant:'Доступ к Дому завершён или недоступен. Включите «Показать мой Дом ИИ» в 13-м окне и подтвердите новое подключение.',
  relay_busy:'Идёт разрешённый разговор между окнами. Остальные запросы к Дому временно приостановлены.',
  cancelled:'Запрос к Дому отменён. Проверьте результат действия в окне.'
});
function connectionFailure(reason){
  const code=Object.hasOwn(connectionMessages,reason)?reason:'inactive_grant';
  return {failed:true,reason:code,text:connectionMessages[code]};
}
const codes = () => String(randomInt(1000000)).padStart(6,'0');
const timeToPair = 5*60*1000;
// Index only sanitized text. Keep all whitespace on exactly one side of the
// boundary so concatenation reproduces the snapshot, including Unicode pairs.
function partsOf(text,latest) {
  // For a chat, allow the final reply to use the whole part, even if the
  // preceding transcript happens to cross a regular pagination boundary.
  if(latest&&text.length>8000){
    let end=text.length-8000;
    if(/[\uDC00-\uDFFF]/.test(text[end]))end++;
    return [...partsOf(text.slice(0,end),false),text.slice(end)];
  }
  const parts=[], max=8000;
  for(let start=0;start<text.length;){
    let end=Math.min(text.length,start+max);
    if(end<text.length){
      // Avoid a tiny last part when the owner asks for recent messages.
      if(text.length-end<max/2)end=start+Math.ceil((text.length-start)/2);
      const sample=text.slice(start,end);
      const last=Math.max(sample.lastIndexOf('\n'),sample.lastIndexOf(' '));
      if(last>=sample.length*0.8)end=start+last+1;
      if(/[\uD800-\uDBFF]/.test(text[end-1]))end--;
    }
    parts.push(text.slice(start,end));
    start=end;
  }
  return parts;
}
function grant({browser, options, valid, emit, progress, now=Date.now, live=false, direct=false, approve, extras, indicate, sessionConsent=()=>false,localOnly=()=>false}) {
  if(direct&&!live)throw Error('Direct chat requires a live grant');
  let end = now()+timeToPair, phase='waiting', code='', binding='', attempts=0;
  let policyEpoch=0,contextPair=null;
  const contextBindings=new Set(),maxContexts=4;
  const duration=live?Infinity:30*60*1000;
  if(direct){phase='connected';end=duration;binding=randomBytes(32).toString('base64');}
  const usable=()=>now()<end && phase!=='off' && valid()===true;
  let reader=createReader(browser,{...options,aiId:direct&&options.aiId===''?'@native-api':options.aiId,live,valid:usable});
  let canControl=live&&options.control===true&&typeof approve==='function';
  const controlModule=live?require('./mouse-home-controls.cjs'):null;
  let commandSignal=null;
  const permitted=()=>usable()&&phase==='reading'&&!commandSignal?.aborted;
  const makeControls=(sourceReader=reader,allowed=canControl,sourceExtras=extras)=>allowed?controlModule.createControls({extras:sourceExtras,
    // One browser grant is the sole source of candidate pixels. Never ask the
    // renderer which tabs belong to a room or let an action supply a room ID.
    roomCapture:sourceExtras?{browser,handle:id=>handles.get(id)?.name,rows:()=>permitted()&&reader===sourceReader?sourceReader.list():[],
      valid:row=>permitted()&&reader===sourceReader&&sourceReader.isCurrent(row),
      // Delivery happens after phase returns to connected. It retains all
      // grant/document checks, without permitting another pixel acquisition.
      authorized:row=>usable()&&reader===sourceReader&&sourceReader.isCurrent(row)}:null,
    resolve:row=>permitted()&&reader===sourceReader&&sourceReader.isCurrent(row)?browser.tabs.get(row.id)?.view?.webContents:null,
    approve:async details=>permitted()&&await approve(details,commandSignal)===true&&permitted()
  }):null;
  let controls=makeControls();
  // The grant follows the user's scope. A tool handle always names exactly
  // the document the caller saw. Never recycle one for a different page.
  let sequence=0, total=0, count=0;
  const handles=new Map();
  // Alternate blocks of 100 names so the first real windows keep w1, w2,
  // ... and read-only aliases start at w101. Neither stream is ever reused.
  // Dropping a row revokes its entire index, even on a same-address reload.
  let aliases=0;
  const key=(n,offset)=>'w'+(Math.floor(n/100)*200+n%100+offset+1);
  const fresh=()=>key(aliases++,100);
  const tailOf=h=>h.tail ||= fresh();
  let picked=[];
  const selection=()=>picked.map(({id,title,site,room,roomId})=>({id,title,site,room,roomId}));
  // Sidebar-only dialogue picker. Reuse the active reader's scope and exact
  // document pins; a title or caller-supplied id never widens that grant.
  function peerRows(){
    if(!canControl||phase!=='connected'||!usable()||extras?.talking?.())return [];
    try{return reader.list().filter(row=>row.placed&&row.id!==options.aiId&&reader.isCurrent(row));}
    catch{return [];}
  }
  const peerWindows=()=>peerRows().map(({id,title,room,roomId,site,placed})=>({id,title,room,roomId,site,placed}));
  const peerWindow=id=>peerRows().find(row=>row.id===id);
  // This is a one-way visual cue, never a source of permission or page input.
  function notify(row){
    if(!indicate||!permitted()||!reader.isCurrent(row))return false;
    try{return indicate(row.id,()=>usable()&&reader.isCurrent(row))===true;}catch{return false;}
  }
  // Native aliases are deliberately separate from document handles. No read path
  // accepts one, even if the tab is loading or has committed a new origin.
  const nativePins=new Map();
  let nativeSequence=0;
  function keepNative(rows){
    if(!canControl||!extras)return;
    for(const [id,p] of nativePins)if(!sameTab(p))nativePins.delete(id);
    for(const row of rows){
      if(!row.placed||!reader.isCurrent(row))continue;
      const tab=browser.tabs.get(row.id),wc=tab.view.webContents;
      const pin=nativePins.get(row.id)||{name:'w'+(8000000000000+(++nativeSequence)),tab,wc,id:row.id,room:row.roomId,session:browser.session,project:browser.project,urls:new Set()};
      if(!sameTab(pin))continue;
      const url=controlModule.safeURL(wc.getURL());
      if(!url)continue;
      pin.urls.add(url);if(pin.urls.size>24)pin.urls.delete(pin.urls.values().next().value);
      pin.url=url;nativePins.set(row.id,pin);
    }
  }
  function sameTab(p){
    try{
      const {tab,wc,room,id}=p,d=browser.mouseDesktops,b=d.bank,l=b.items.find(x=>x.id===room)?.layout;
      return usable()&&canControl&&!!extras&&!extras.signal?.aborted&&browser.privateMode===false&&!browser.disposed&&
        !d.previews?.locked&&!d.previews?.disposed&&!d.surfaces?.locked&&b.members[id]===room&&l&&
        Object.values(l.slots).includes(id)&&id!==options.aiId&&l.aiId!==id&&!Object.values(l.aiSessions||{}).includes(id)&&
        browser.project===p.project&&browser.session===p.session&&browser.tabs.get(id)===tab&&tab.project===p.project&&
        !tab.internal&&!tab.privateMode&&!tab.provider&&!tab.ephemeral&&!tab.managedExtension&&!tab.previewOf&&(!tab.lane||tab.lane==='main')&&
        tab.view.webContents===wc&&wc.session===p.session&&!wc.isDestroyed();
    }catch{return false}
  }
  function rescueAvailable(p){
    return sameTab(p)&&browser.mouseDesktops.bank.active===p.room&&p.tab.visible===true;
  }
  async function rescue(p,args){
    const {wc,tab}=p;
    const restore=args.action==='type'&&args.target==='restore'&&args.value==='restore';
    const action=restore?'back':args.action==='type'&&args.target==='stop'&&args.value==='stop'?'stop':args.action;
    if(!['stop','back','forward','reload'].includes(action)||!restore&&action!=='stop'&&(args.target||args.value)||args.action==='stop')return failure();
    const history=wc.navigationHistory,epoch=tab.navigationEpoch,url=wc.getURL(),index=history?.getActiveIndex?.();
    let restoreIndex;
    function destination(){
      if(!permitted()||!rescueAvailable(p)||epoch!==tab.navigationEpoch||wc.getURL()!==url||history?.getActiveIndex?.()!==index)return '';
      if(action==='stop')return wc.isLoadingMainFrame()?'stop':'';
      if(action==='reload')return p.urls.has(url)&&!wc.isLoadingMainFrame()?url:'';
      if(!Number.isInteger(index))return '';
      if(restore){
        if(typeof history.goToIndex!=='function')return '';
        for(let i=index-1;i>=Math.max(0,index-100);i--){
          const previous=history.getEntryAtIndex(i)?.url;
          if(previous!==url&&p.urls.has(previous)){
            if(restoreIndex!==undefined&&restoreIndex!==i)return '';
            restoreIndex=i;return previous;
          }
        }
        return '';
      }
      const next=history.getEntryAtIndex(index+(action==='back'?-1:1))?.url;
      return p.urls.has(next)?next:'';
    }
    const dest=destination();
    if(!dest||!await approve({site:new URL(p.url).hostname,title:'Mouse',action:action==='stop'?'reload':action,target:action==='stop'?'Остановить загрузку':action,value:dest},commandSignal)||destination()!==dest)return failure();
    if(action==='stop')wc.stop();
    else if(action==='reload')wc.reload();
    else if(restore)history.goToIndex(restoreIndex);
    else if(action==='back')history.goBack();
    else history.goForward();
    extras.record();
    await new Promise(done=>setTimeout(done,150));
    if(!permitted()||!rescueAvailable(p))return failure();
    return ok(JSON.stringify({destinationReached:action==='stop'?undefined:wc.getURL()===dest&&!wc.isLoadingMainFrame()&&!tab.error,loading:wc.isLoadingMainFrame(),error:!!tab.error,documentChanged:epoch!==tab.navigationEpoch||wc.getURL()!==url,next:'list_windows. Never retry a pending submission.'}));
  }
  function snapshot(){
    const rows=reader.list();
    const active=new Set(rows.map(row=>row.id));
    for(const id of handles.keys())if(!active.has(id))handles.delete(id);
    for(const row of rows){
      const prior=handles.get(row.id);
      if(!prior||!reader.isCurrent(prior.row)){
        handles.set(row.id,{name:key(sequence++,0),row});
      }
    }
    keepNative(rows);
    if(options.scope==='selected')picked=rows;
    count=rows.length;
    total=reader.total();
    return rows;
  }
  if(!snapshot().length&&!live)throw Error('empty');
  const pendingContext=()=>{
    if(contextPair&&now()>=contextPair.until)contextPair=null;
    return contextPair;
  };
  const hasBinding=caller=>usable()&&typeof caller==='string'&&!!binding&&
    (caller===binding||contextBindings.has(caller));
  // The relay's opaque context cannot prove that a new caller is Voice.
  // An explicit connect_mouse may request its own code; only confirmation
  // in the trusted shell adds it. Never replace the original grant or a
  // pending code for another caller.
  const canPairContext=caller=>{
    const pending=pendingContext();
    return !direct&&live&&usable()&&phase==='connected'&&!extras?.talking?.()&&contextBindings.size<maxContexts-1&&
      !hasBinding(caller)&&typeof caller==='string'&&/^[A-Za-z0-9+/]{43}=$/.test(caller)&&
      (!pending||pending.phase==='waiting'||pending.binding===caller);
  };
  const beginContext=()=>{
    if(direct||!live||!usable()||phase!=='connected'||extras?.talking?.()||pendingContext()||contextBindings.size>=maxContexts-1)return false;
    contextPair={phase:'waiting',binding:'',code:'',attempts:0,until:now()+timeToPair};emit();return true;
  };
  const cancelContext=()=>{if(!contextPair)return false;contextPair=null;emit();return true;};
  const confirmContext=input=>{
    const pending=pendingContext();
    if(!usable()||phase!=='connected'||!pending||pending.phase!=='confirm'||contextBindings.size>=maxContexts-1||hasBinding(pending.binding))return false;
    if(typeof input!=='string'||input!==pending.code){
      if(++pending.attempts>=3){contextPair=null;emit();}
      return false;
    }
    contextBindings.add(pending.binding);contextPair=null;emit();return true;
  };
  const pairing=()=>phase==='confirm'?{kind:'primary',phase:'confirm'}:
    pendingContext()?{kind:'context',phase:contextPair.phase}:null;
  const status=()=>({phase,count,total,...(live&&!direct?{
    contextCount:binding&&phase!=='waiting'&&phase!=='confirm'?1+contextBindings.size:0,
    contextPairPhase:pendingContext()?.phase||'',contextLimit:maxContexts}:{} )});
  // While the switch is on, the shell can update numbers without reading a
  // single text node. The transport still gets data only on a paired request.
  function refresh(){
    if(!live||!usable()||extras?.talking?.())return;
    const before=count, size=total, labels=picked.length?JSON.stringify(picked):'';
    snapshot();
    if(count!==before||total!==size||(labels&&labels!==JSON.stringify(picked)))emit();
  }
  const update=next=>{phase=next;emit();};
  const stop=()=>{end=0;phase='off';policyEpoch++;code=binding='';contextBindings.clear();contextPair=null;nativePins.clear();handles.clear();picked=[];};
  const matchesPair=input=>usable()&&typeof input==='string'&&
    (phase==='confirm'&&!!code&&input===code||phase==='connected'&&pendingContext()?.phase==='confirm'&&input===contextPair.code);
  const confirm=input=>{
    if(phase==='connected')return confirmContext(input);
    if(!usable()||phase!=='confirm')return false;
    if(typeof input!=='string'||!code||input!==code){
      if(++attempts>=3)stop();
      return false;
    }
    code='';end=now()+duration;update('connected');return true;
  };
  // Called only by the local shell after the owner reviews the proposed
  // permissions. Construct the replacement reader before mutating state.
  // Old response closures and every old handle are invalidated atomically.
  function reconfigure(next){
    if(!live||direct||!usable()||phase!=='connected'||extras?.talking?.()||
      !next||next.options?.aiId!==options.aiId)throw Error('Access changed');
    const replacement=createReader(browser,{...next.options,live:true,valid:usable});
    const rows=replacement.list();
    replacement.total();
    const allowed=next.options.control===true&&typeof approve==='function';
    const replacementControls=makeControls(replacement,allowed,next.extras);
    options={...next.options,ids:Array.isArray(next.options.ids)?[...next.options.ids]:[]};
    reader=replacement;extras=next.extras;
    canControl=allowed;controls=replacementControls;policyEpoch++;contextPair=null;
    nativePins.clear();handles.clear();picked=[];count=rows.length;
    snapshot();
    return status();
  }
  const label=row=>[handles.get(row.id)?.name,roomLabel(row.room),row.title,row.site].join(' · ');
  const booksOf=h=>[h.book,...(h.pages||[])].filter(Boolean);
  const bookFor=(h,name)=>booksOf(h).find(book=>book.names.includes(name));
  const pageBefore=(h,name)=>booksOf(h).find(book=>book.next===name);
  const forgetBooks=h=>{h.book=null;h.pages=[];};
  const changedText=h=>{forgetBooks(h);return failure('Текст изменился. Начните чтение заново с '+h.name+' или запросите конец '+tailOf(h)+'.');};
  function listing(rows){
    const labels=rows.map(label), readHandles=[];
    // Spend space on real rows first. An index is optional; the read header
    // always carries its own adjacent handles even in a crowded Home.
    const hint=canControl&&extras?'\nVision First: for visual questions call visual_context first. If absent use window_controls then click Vision First. Mouse · window_controls для выбранного окна показывает доступные по текущим правам команды, включая снимок, OCR и панели, если они доступны.':'';
    let budget=9700-hint.length-labels.join('\n').length;
    for(const index of [false,true]){
      for(const [i,row] of rows.entries()){
        const h=handles.get(row.id);
        if(index&&!h.book)continue;
        const names=index?booksOf(h).flatMap(book=>[...book.names,...(book.next?[book.next]:[])]):[tailOf(h)];
        const suffix=index?' [части: '+names.join(' ')+']':' [read_window: конец '+names[0]+']';
        if(suffix.length>budget)continue;
        budget-=suffix.length;
        readHandles.push(...names);
        labels[i]+=suffix;
      }
    }
    return {...ok(labels.join('\n')+hint),readHandles};
  }
  function section(h,page,requestedName){
    const tail=requestedName===h.tail;
    const continuation=!tail&&requestedName!==h.name;
    const prior=pageBefore(h,requestedName);
    let book=continuation?(bookFor(h,requestedName)||prior?.following):h.book;
    const digest=createHash('sha256').update(page.text,'utf16le').digest('hex');
    const same=book?.digest===digest&&book.truncated===page.truncated;
    if(continuation&&(!prior||book)&&!same)return changedText(h);
    const parts=partsOf(page.text,same?book.latest:page.newest);
    if(!continuation&&!same){forgetBooks(h);book=null;}
    if(parts.length<2&&!page.window&&!continuation){forgetBooks(h);book=null;}
    const info=[], readHandles=[tailOf(h)];
    if(parts.length>1||page.window){
      // Store the digest and opaque names, never page text. Each continuation
      // is a new, independently authorized read of the same document.
      if(!book){
        book={digest,truncated:page.truncated,reverse:prior?prior.reverse:tail,latest:!!page.newest,names:parts.map(fresh),
          index:prior?prior.index+1:0,...(page.window?{window:page.window}:{})};
        if(page.window?.more&&!page.window.limited)book.next=fresh();
        if(prior){prior.following=book;book.previous=prior;(h.pages||=[]).push(book);}else h.book=book;
      }
      const names=book.names;
      const i=continuation&&!prior?names.indexOf(requestedName):page.newest?parts.length-1:0;
      if(i<0)return failure();
      if(book.window)info.push('сегмент '+(book.index+1));
      info.push('часть '+(i+1)+'/'+parts.length);
      if(i>0)info.push('начало '+names[0],'назад '+names[i-1]);
      if(i===0&&book.previous&&!page.newest)info.push('назад '+book.previous.names.at(-1));
      if(i<parts.length-1)info.push('далее '+names[i+1],'последняя часть '+names.at(-1));
      else if(book.previous&&page.newest)info.push('далее '+book.previous.names[0]);
      else if(book.next&&!page.newest)info.push('далее '+book.next);
      if(book.next)info.push((page.newest?'раньше ':'продолжение ')+book.next);
      if(book.window?.limited)info.push('достигнут предел обхода; оставшийся текст не прочитан');
      readHandles.push(...names);
      if(book.next)readHandles.push(book.next);
      if(book.previous)readHandles.push(...book.previous.names);
      page={...page,text:parts[i]};
    }
    if(page.truncated)info.push(page.newest?'начало не прочитано':'конец не прочитан');
    if(info.length)info.push('свежий конец '+h.tail);
    const header=label(page)+(info.length?' [read_window: '+info.join(' · ')+']':'');
    return {...ok(header+'\n'+page.text),readHandles};
  }
  let stopTicket;
  async function perform(job,signal) {
    const {name,args={},binding:caller}=job;
    if(!usable())return connectionFailure('inactive_grant');
    if(typeof caller!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(caller))return connectionFailure('invalid_binding');
    if(signal?.aborted)return connectionFailure('cancelled');
    // During a native conversation only the two bound chat editors participate.
    // Quoted model output must never be able to inspect or control Home.
    if(extras?.talking?.()){
      const peer=extras.livePeer?.(),handle=peer&&handles.get(peer)?.name;
      if(handle&&hasBinding(caller)&&args?.window===handle&&phase==='connected'){
        if(name==='window_controls'){
          stopTicket={caller,handle,id:'c'+randomBytes(6).readUIntBE(0,6),end:now()+15000};
          return ok(stopTicket.id+' · click · Mouse · Остановить автодиалог');
        }
        if(name==='act_on_window'&&args.action==='click'&&!args.value&&stopTicket?.caller===caller&&
           stopTicket.handle===handle&&stopTicket.id===args.target&&now()<stopTicket.end){
          stopTicket=null;extras.stopTalk();return ok('Автодиалог остановлен.');
        }
      }
      return connectionFailure('relay_busy');
    }
    stopTicket=null;
    if(name==='connect_mouse'&&!direct){
      if(phase==='connected'&&!hasBinding(caller)){
        if(!canPairContext(caller))return connectionFailure('unbound_binding');
        const pending=pendingContext()||(contextPair={phase:'waiting',binding:'',code:'',attempts:0,until:now()+timeToPair});
        if(pending.phase==='waiting'){
          pending.binding=caller;pending.code=codes();pending.phase='confirm';emit();
        }
        return ok('Код дополнительного контекста Mouse — '+pending.code+'. Введите эти 6 цифр в прежней строке кода панели «Показать мой Дом ИИ» на Mac. Основное подключение, права и срок сохранены.');
      }
      if(phase==='waiting'){
        binding=caller;code=codes();update('confirm');
      }
      if(!hasBinding(caller))return connectionFailure('unbound_binding');
      return phase==='confirm'?ok('Код подключения Mouse — '+code+'. Введите эти 6 цифр только в панели Mouse на Mac.'):ok('Этот разговор уже подключён к Mouse.');
    }
    if(!hasBinding(caller))return connectionFailure('unbound_binding');
    if(phase!=='connected')return connectionFailure('pending_pair');
    const command=name==='visual_context'||name==='window_controls'||name==='act_on_window';
    if(command&&!controls)return failure('Управление выключено. Его включает владелец в панели Mouse до подключения.');
    if(!command&&!['list_windows','read_window','search_windows'].includes(name))return failure();
    if(!args||typeof args!=='object'||Array.isArray(args))return failure();
    const requested=new Set();
    const epoch=policyEpoch;
    let imageEligible=null;
    // Revalidate the complete result after an asynchronous extraction, even if
    // another page changed while we were reading the last search match.
    const eligible = () => {
      if(!usable() || signal?.aborted || !hasBinding(caller) || phase!=='connected'||epoch!==policyEpoch)return false;
      return [...requested].every(row=>reader.isCurrent(row))&&(!imageEligible||imageEligible()===true);
    };
    commandSignal=signal;
    update('reading');
    try{
      const rows=snapshot();
      if(name==='act_on_window'&&typeof args.window==='string'&&/^w8[0-9]{12}$/.test(args.window)){
        const pin=[...nativePins.values()].find(p=>p.name===args.window);
        if(!pin||!rescueAvailable(pin))return failure();
        return await rescue(pin,args);
      }
      if(name==='list_windows'&&nativePins.size){
        const pins=[...nativePins.values()].filter(rescueAvailable);
        if(pins.length){
          const info=listing(rows);
          for(const row of rows)requested.add(row);
          info.text+='\nNavigation only. act_on_window back/forward/reload for previously allowed destinations or type target stop value stop. To return to the nearest earlier shared URL use type target restore value restore. Never read these aliases. '+pins.map(p=>p.name+'='+ (handles.get(p.id)?.name||'unavailable')).join(' ');
          return {...info,eligible};
        }
      }
      if(!rows.length)return failure('Сейчас нет доступных окон в выбранной области. Дождитесь загрузки страницы и обновите список.');
      if(name==='visual_context'){
        if(!extras||Object.keys(args).some(key=>key!=='window'))return failure();
        const only=Object.hasOwn(args,'window'),bank=browser.mouseDesktops.bank;
        const visible=rows.filter(r=>r.placed&&r.roomId===bank.active&&browser.tabs.get(r.id)?.visible);
        const row=only?visible.find(r=>handles.get(r.id)?.name===args.window):visible[0];
        if(!row)return failure('Нет видимого разрешённого окна в активной комнате.');
        for(const r of only?[row]:visible)requested.add(r);
        notify(row);
        let shot;
        try{shot=await controls.vision(row,only,null,caller);}
        catch(e){console.info('Mouse167 capture unavailable');throw e;}
        const preview=safePreview(shot.preview);
        if(!permitted()||!preview||!shot.eligible()){console.info('Mouse167 response rejected');return failure();}
        console.info('Mouse167 response image');
        imageEligible=shot.eligible;
        return {...ok(shot.text),preview,eligible};
      }
      if(name==='list_windows'){
        for(const row of rows)requested.add(row);
        return {...listing(rows),eligible};
      }
      if(name==='read_window'||command){
        if(typeof args.window!=='string'||!/^w[1-9]\d{0,12}$/.test(args.window))return failure();
        const row=rows.find(item=>{
          const h=handles.get(item.id);
          return h.name===args.window||(!command&&(h.tail===args.window||bookFor(h,args.window)||pageBefore(h,args.window)));
        });
        if(!row)return failure('Окно изменилось или недоступно. Запросите список окон заново.');
        if(command){
          const pinned=handles.get(row.id).row;
          if(!reader.isCurrent(pinned))return failure();
          try{
            if(name==='window_controls'){
              requested.add(pinned);
              notify(pinned);
              const listed=await controls.list(pinned);
              // Out-of-band capability. No page title, page content or tool
              // argument can assert consent, including on older clients.
              if(!permitted()||!reader.isCurrent(pinned))return failure();
              return {...ok(label(row)+'\n'+listed),eligible,
                ...(sessionConsent()===true?{sessionConsent:true}:{})};
            }
            const {action,target='',value=''}=args;
            if(!['click','type','scroll','navigate','back','forward','reload'].includes(action)||
               typeof target!=='string'||target.length>20||typeof value!=='string'||value.length>20000)return failure();
            // A successful navigation changes the document. Only the receipt,
            // never the text of a new page, may be returned in this case.
            notify(pinned);
            const receipt=await controls.perform(pinned,{action,target,value},caller);
            if(receipt&&typeof receipt==='object'){
              const preview=safePreview(receipt.preview);
              if(action!=='click'||typeof receipt.text!=='string'||receipt.text.length>26000||
                !preview||typeof receipt.eligible!=='function'||!permitted())return failure();
              requested.add(pinned);
              imageEligible=receipt.eligible;
              return {...ok(receipt.text),preview,eligible};
            }
            return {...ok(receipt),eligible};
          }catch(error){return failure(error instanceof controlModule.ControlError?error.message:undefined);}
        }
        notify(row);
        const h=handles.get(row.id);
        const book=bookFor(h,args.window),prior=pageBefore(h,args.window);
        const tail=h.tail===args.window||(h.name!==args.window&&(book||prior)?.reverse===true);
        const segment=prior?.window||book?.window;
        const window=segment?{key:segment.key,rawLimit:prior?segment.nextRawLimit:segment.rawLimit,
          skip:prior?segment.nextSkip:segment.skip}:undefined;
        let page;
        try{
          for(let attempt=0;attempt<3;attempt++){
            try{page=await reader.read(row.id,row,{paged:true,tail,window});break;}
            catch(error){
              if(window||attempt===2||error?.code!=='MOUSE_READ_SNAPSHOT_CHANGED'||!permitted()||!reader.isCurrent(row))throw error;
              await new Promise(r=>setTimeout(r,100*(attempt+1)));
              if(!permitted()||!reader.isCurrent(row))throw error;
            }
          }
        }
        catch(error){
          if(error?.code==='MOUSE_READ_SNAPSHOT_CHANGED')return changedText(h);
          if(error?.code==='MOUSE_READ_LIMIT')return failure('Достигнут предел обхода страницы; часть текста ещё не прочитана. '+
            'Откройте нужный участок диалога и начните чтение заново с '+h.name+'. Подключение сохранено.');
          throw error;
        }
        if(!permitted()||handles.get(row.id)!==h||!reader.isCurrent(row))return failure();
        requested.add(page);
        if(!page.text)return {...failure(label(page)+'\nMouse не нашёл доступного текста на странице. '+
          (row.site==='chatgpt.com'?'Это результат чтения. Для проверки нужного диалога используйте visual_context и window_controls. Команды ввода и отправки этим чтением не выполнялись.':'Проверьте, что нужное сообщение отображается в окне, и повторите чтение.')),eligible};
        return {...section(h,page,args.window),eligible};
      }
      if(typeof args.query!=='string'||args.query.length>100||!args.query.trim())return failure();
      const term=args.query.trim().toLowerCase(), excerpts=[];
      let limited=false, read=0, announced=false;
      const started=now();
      for(const row of rows){
        if(!permitted())return connectionFailure(signal?.aborted?'cancelled':'inactive_grant');
        if(excerpts.length>=16||now()-started>6500){limited=true;break;}
        let page;
        if(!announced)announced=notify(row);
        try{page=await reader.read(row.id,row,{search:true,paged:true});}catch{limited=true;continue;}
        if(!page.text){limited=true;continue;}
        read++;
        requested.add(page);
        limited ||= page.truncated;
        const offset=page.text.toLowerCase().indexOf(term);
        if(offset>=0)excerpts.push(label(page)+'\n'+page.text.slice(Math.max(0,offset-170),offset+term.length+200));
      }
      if(!read)return failure('Не удалось прочитать текст ни одного окна. Повторите поиск после загрузки страниц.');
      const summary='Проверено окон: '+read+' из '+rows.length+(limited?'. Поиск неполный.':'.');
      return {...ok(summary+'\n'+(excerpts.join('\n\n')||'В прочитанной части совпадений нет.')),eligible};
    }catch{return failure();}
    finally{commandSignal=null;if(usable())update('connected');}
  }
  const operations=new Set(['visual_context','list_windows','read_window','search_windows','window_controls','act_on_window']);
  function report(action,phase){
    try{if(typeof progress==='function')Promise.resolve(progress({action,phase})).catch(()=>{});}catch{}
  }
  async function run(job,signal){
    // Log only fixed operation names for this paired caller, never arguments,
    // contents, identifiers, receipt text or an unauthenticated request.
    const tracked=operations.has(job?.name)&&usable()&&phase==='connected'&&hasBinding(job?.binding)&&!signal?.aborted;
    if(tracked)report(job.name,'working');
    let result;
    try{result=await perform(job,signal);}catch{result=failure();}
    if(tracked){
      if(!usable()||signal?.aborted||!hasBinding(job.binding)||result.eligible&&!result.eligible())result=failure();
      report(job.name,result.failed?'error':'done');
    }
    return result;
  }
  async function invoke(name,args,signal){
    if(!direct||name==='connect_mouse')return connectionFailure('unbound_binding');
    const reply=await run({name,args,binding},signal);
    if(!usable()||signal?.aborted||(reply.eligible&&!reply.eligible()))return failure();
    return {text:reply.text,failed:reply.failed,...(reply.readHandles?{readHandles:reply.readHandles}:{}),
      ...(reply.preview?{preview:reply.preview}:{})};
  }
  return Object.freeze({run,confirm,matchesPair,pairing,hasBinding,canPairContext,beginContext,cancelContext,confirmContext,
    reconfigure,stop,usable,status,refresh,selection,invoke,peerWindows,peerWindow,localOnly,
    watchRows:()=>canControl&&usable()?reader.list().filter(row=>row.placed&&row.id!==options.aiId&&reader.isCurrent(row)):[],
    watchValid:row=>canControl&&usable()&&reader.isCurrent(row)});
}
module.exports={grant,connectionFailure};
