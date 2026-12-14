'use strict';
globalThis.installMouseVoiceRoute=({N,m,tab,selected,openAI,openPage,activateDesktopTab,switchDesktop,
 leaves,setActive,layoutNow,canChangeView,returnToWindows,expandAI,prepareCompanion})=>{
 const usable=t=>!!t&&!t.previewOf&&!t.internal;
 const urlOf=t=>{try{const u=new URL(t.url);if(!u.username&&!u.password)return u;}catch{}};
 const origin=t=>urlOf(t)?.origin||'';
 const vkMusic=t=>origin(t)==='https://vk.com'&&/^\/(?:audios?(?:-?\d+)?|music)\/?$/.test(urlOf(t).pathname);
 const visible=id=>!!id&&usable(tab(id))&&(tab(id).lane==='side'?
  !m.classicTabId&&!m.focusPane&&m.aiOpen&&!m.aiFolded&&!m.libraryOpen&&!m.flashOpen&&m.aiId===id:
  !m.focusAI&&(m.classicTabId?m.classicTabId===id:m.focusPane?m.slots[m.focusPane]===id:Object.values(m.slots).includes(id)));
 const expanded=()=>m.focusAI?m.aiId:m.classicTabId||(m.focusPane?m.slots[m.focusPane]:'');
 const grid=()=>!m.classicTabId&&!m.focusPane&&!m.focusAI;
 N.onVoiceHomeRequest?.(async q=>{
  const ok=()=>m.ready&&!m.drag&&!m.swapDrag&&!m.privateMode&&!m.switching&&Date.now()<q.until&&
   !document.querySelector('dialog[open]')&&(!canChangeView||canChangeView());
  let id='',success=false,missing=false;
  try{
   if(!ok()||!['room','open','select','focus','grid','locate','companion'].includes(q.kind))return;
   if(q.kind==='companion'&&(q.room!==undefined||q.slot!==undefined||q.origin!==undefined||q.pin))return;
   if(q.slot!==undefined&&(!Number.isInteger(q.slot)||q.slot<1||q.slot>12))return;
   if(q.origin!==undefined&&(!q.origin||new URL(q.origin).origin!==q.origin||!q.origin.startsWith('https://')))return;
   const url=q.kind==='open'?new URL(q.url):null;
   if(url&&(url.protocol!=='https:'||url.username||url.password||q.origin&&url.origin!==q.origin))return;
   // Never carry a slot, tab or index from the previous room across a switch.
   let desk=m.desktopId;
   if(q.kind==='room'||q.room!==undefined){
    if(!Number.isInteger(q.room)||q.room<1||q.kind==='select')return;
    const room=m.state.desktops?.items?.[q.room-1];
    if(!room?.id)return;
    desk=room.id;
    if(desk!==m.desktopId)await switchDesktop(desk);
    if(!ok()||desk!==m.desktopId||m.state.desktops?.items?.[q.room-1]?.id!==desk)return;
   }
   const current=()=>ok()&&desk===m.desktopId;
   const pane=()=>q.slot?leaves(m.tree)[q.slot-1]:'';
   const slot=pane();
   if(q.slot&&!slot)return;
   const matches=t=>usable(t)&&(!q.pin||t.id===q.pin)&&(!q.origin||origin(t)===q.origin)&&
    (!q.music||vkMusic(t))&&(!slot||slot===pane()&&m.slots[slot]===t.id);
   if(q.kind==='companion'){
    const chat=t=>usable(t)&&t.lane==='side'&&origin(t)==='https://chatgpt.com';
    const existing=chat(tab(m.aiId))?tab(m.aiId):chat(tab(m.aiSessions?.['https://chatgpt.com/']))?tab(m.aiSessions['https://chatgpt.com/']):null;
    const choices=m.state.tabs.filter(chat);
    if(!existing&&choices.length>1)return;
    id=existing?.id||choices[0]?.id||'';
    if(!id&&tab(m.aiSessions?.['https://chatgpt.com/']))return;
    await prepareCompanion?.();
    if(!current())return;
    if(!grid())await returnToWindows();
    if(!current()||!grid())return;
    if(id){if(!chat(tab(id)))return;await activateDesktopTab({desk,id});}
    else{
     // openAI reuses its saved service session. Never pass fromAddress or
     // navigate an existing chat to the service home page.
     await openAI('https://chatgpt.com/');id=m.aiId;
    }
    if(!current())return;
    await layoutNow?.();success=current()&&chat(tab(id))&&m.aiId===id&&visible(id);
   }else if(q.kind==='room'){
    success=true;
   }else if(q.kind==='grid'){
    id=expanded()||selected()?.id||'';
    if((slot||q.origin||q.pin)&&!matches(tab(id)))return;
    if(!grid())await returnToWindows();
    success=current()&&grid();
   }else if(q.kind==='focus'||q.kind==='locate'){
    const media=q.kind==='locate';
    if(q.origin||q.pin||slot||q.music){
     const choices=m.state.tabs.filter(matches);
     if(choices.length!==1){
      missing=media&&!choices.length&&(!slot||!m.slots[slot]||tab(m.slots[slot])?.internal===true);
      return;
     }
     id=choices[0].id;
    }else{
     const playing=media?m.state.tabs.filter(t=>usable(t)&&t.audible):[];
     if(playing.length>1)return;
     id=playing[0]?.id||expanded()||selected()?.id;
    }
    if(!matches(tab(id)))return;
    if(media){
     // Prefer a visible player. A named hidden tab may be brought forward,
     // but never move a tab into a different room or overwrite another pane.
     if(!visible(id)){
      if(slot&&!grid())await returnToWindows();
      else await activateDesktopTab({desk,id});
     }
    }else if(expanded()!==id){
     if(tab(id).lane==='side'){
      if(!grid())await returnToWindows();
      if(!current()||!matches(tab(id)))return;
      if(!visible(id))await activateDesktopTab({desk,id});
      if(!current()||!visible(id)||!matches(tab(id)))return;
      if(!m.focusAI)await expandAI();
     }else await activateDesktopTab({desk,id});
    }
    if(!current()||!matches(tab(id)))return;
    await layoutNow?.();
    success=current()&&matches(tab(id))&&visible(id)&&(media||expanded()===id);
   }else if(q.kind==='open'){
    const root=url.pathname==='/'&&!url.search&&!url.hash;
    const same=t=>usable(t)&&origin(t)===url.origin&&(q.matchOrigin===true||q.matchOrigin!==false&&root||
     urlOf(t)?.href===url.href||url.origin==='https://vk.com'&&url.pathname==='/audio'&&vkMusic(t));
    if(slot){
     const valid=()=>current()&&pane()===slot;
     const occupied=m.slots[slot]||'';
     if(occupied&&!same(tab(occupied))&&!tab(occupied)?.internal)return;
     if(!same(tab(occupied))&&Object.hasOwn(m.pinnedPanes||{},slot))return;
     if(!grid())await returnToWindows();
     if(!valid()||!grid()||(m.slots[slot]||'')!==occupied)return;
     if(same(tab(occupied))){id=occupied;setActive(slot);}
     else{
      const available=()=>valid()&&grid()&&!Object.hasOwn(m.pinnedPanes||{},slot)&&
       (m.slots[slot]||'')===occupied&&(!occupied||tab(occupied)?.internal===true);
      if(!available())return;
      id=(await openPage(q.url,slot,available))?.id;
     }
     if(!valid()||m.slots[slot]!==id)return;
    }else{
     const choices=m.state.tabs.filter(t=>same(t)&&(t.lane!=='side'||q.ai));
     if(choices.length>1)return;
     const existing=choices[0];
     if(existing){
      id=existing.id;
      if(existing.lane==='side'&&!grid())await returnToWindows();
      if(!current()||!same(tab(id)))return;
      await activateDesktopTab({desk,id});
     }else if(q.ai){
      const old=tab(m.aiSessions?.[q.url]);
      if(old&&origin(old)!==url.origin)return;
      if(m.focusPane)await returnToWindows();
      if(!current())return;
      await openAI(q.url);id=m.aiId;
     }else id=(await openPage(q.url))?.id;
    }
    if(!current()||!visible(id))return;
    await layoutNow?.();
    const loaded=origin(tab(id));
    success=current()&&visible(id)&&(!slot||slot===pane()&&m.slots[slot]===id)&&(!loaded||loaded==='null'||loaded===url.origin);
   }else if(q.kind==='select'){
    const main=selected()?.id,side=m.aiOpen?m.aiId:'';
    if(q.pin)id=q.pin;
    else if(q.ai){
     const choices=[side,main].filter(k=>visible(k)&&q.origins.includes(origin(tab(k))));
     if(choices.length!==1)return;
     id=choices[0];
    }else id=main;
    success=current()&&visible(id)&&(!q.ai||q.origins.includes(origin(tab(id))));
   }
  }catch{}finally{
   await N.voiceHome('route',{id:q.id,ok:!!success,tabId:success?id:'',...(missing?{missing:true}:{})}).catch(()=>{});
  }
 });
};
