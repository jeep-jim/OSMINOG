'use strict';
globalThis.installMouseVoiceRoute=({N,m,tab,selected,openAI,openPage,activateDesktopTab,switchDesktop})=>{
 const origin=t=>{try{return new URL(t.url).origin;}catch{return '';}};
 const visible=id=>!!id&&!!tab(id)&&!tab(id).previewOf&&!tab(id).internal&&
  (tab(id).lane==='side'?m.aiOpen&&!m.aiFolded&&m.aiId===id:m.classicTabId?m.classicTabId===id:Object.values(m.slots).includes(id));
 N.onVoiceHomeRequest?.(async q=>{
  const ok=()=>m.ready&&!m.drag&&!m.privateMode&&!m.switching&&Date.now()<q.until&&!document.querySelector('dialog[open]');
  let id='',success=false;
  try{
   if(!ok())return;
   if(q.kind==='room'){
    const room=m.state.desktops?.items?.[q.room-1];
    if(!room)return;
    if(room.id!==m.desktopId)await switchDesktop(room.id);
    success=ok()&&room.id===m.desktopId;
   }else if(q.kind==='open'){
    const url=new URL(q.url);
    if(url.protocol!=='https:')return;
    const same=t=>t&&!t.internal&&!t.previewOf&&origin(t)===url.origin;
    const existing=[selected(),...m.state.tabs].find(t=>same(t)&&(t.lane!=='side'||q.ai));
    if(existing){id=existing.id;await activateDesktopTab({desk:m.desktopId,id});}
    else if(q.ai){
     const old=tab(m.aiSessions?.[q.url]);
     if(old&&origin(old)!==url.origin)return;
     await openAI(q.url);id=m.aiId;
     const loaded=origin(tab(id));
     if(loaded&&loaded!=='null'&&loaded!==url.origin)return;
    }
    else id=(await openPage(q.url))?.id;
    success=ok()&&visible(id);
   }else if(q.kind==='select'){
    const main=selected()?.id,side=m.aiOpen?m.aiId:'';
    if(q.pin)id=q.pin;
    else if(q.ai){
     const choices=[side,main].filter(k=>visible(k)&&q.origins.includes(origin(tab(k))));
     if(choices.length!==1)return;
     id=choices[0];
    }else id=main;
    success=ok()&&visible(id)&&(!q.ai||q.origins.includes(origin(tab(id))));
   }
  }catch{}finally{
   await N.voiceHome('route',{id:q.id,ok:success,tabId:success?id:''}).catch(()=>{});
  }
 });
};
