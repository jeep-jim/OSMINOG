'use strict';
const fs=require('node:fs'),path=require('node:path');
const labels={audio:'Микрофон',video:'Камера',notifications:'Уведомления',geolocation:'Геолокация','clipboard-read':'Чтение буфера обмена'};
const modes={ask:'Спрашивать',allow:'Разрешить',deny:'Запретить'};
function origin(url){try{const u=new URL(url);return u.protocol==='https:'&&!u.username&&!u.password?u.origin:''}catch{return ''}}
function create({browser,win,electron,available,mac=process.platform==='darwin'}){
 const {dialog,Menu,app,systemPreferences:system,shell}=electron;
 const file=path.join(app.getPath('userData'),'mouse-site-permissions.json');
 let rules=new Map(),busy=false,revision=0;
 try{
  for(const [site,record] of JSON.parse(fs.readFileSync(file,'utf8'))){
   if(!site||site!==origin(site))continue;
   const clean={};
   for(const key of Object.keys(labels))if(['allow','deny'].includes(record?.[key]))clean[key]=record[key];
   if(Object.keys(clean).length)rules.set(site,clean);
  }
 }catch{}
 const ready=()=>!browser.privateMode&&!browser.disposed&&!win.isDestroyed()&&available();
 const get=(site,key)=>rules.get(site)?.[key]||'ask';
 function set(site,keys,value){
  if(!ready()||!site||site!==origin(site))return false;
  const next=new Map(rules),record={...rules.get(site)};
  for(const key of keys)if(value==='ask')delete record[key];else record[key]=value;
  if(Object.keys(record).length)next.set(site,record);else next.delete(site);
  try{
   fs.writeFileSync(file+'.tmp',JSON.stringify([...next]),{mode:0o600});
   fs.renameSync(file+'.tmp',file);
  }catch{dialog.showErrorBox('Разрешения сайтов','Не удалось сохранить настройку.');return false}
  rules=next;revision++;
  for(const t of [...browser.tabs.values(),...browser.providers.values()]){
   const wc=t.view.webContents;
   if(!wc.isDestroyed()&&origin(wc.getURL())===site)browser.mouseMicrophone?.revoke?.(wc);
  }
  return true;
 }
 function page(wc,visible=true){
  if(!ready()||!wc||wc.isDestroyed()||wc.session!==browser.session)return;
  const t=[...browser.tabs.values(),...browser.providers.values()].find(t=>t.view.webContents===wc);
  if(!t||t.ephemeral||t.managedExtension||t.previewOf||t.error)return;
  if(visible&&(t.project!==browser.project||!t.visible||!t.view.getVisible()||t.clipView?.getVisible()===false||!win.isVisible()||win.isMinimized()))return;
  const frame=wc.mainFrame,site=origin(wc.getURL());
  if(!site||!frame||frame.detached||origin(frame.url)!==site||frame.origin!==undefined&&origin(frame.origin)!==site)return;
  return {site,frame,epoch:t.navigationEpoch};
 }
 const same=(a,b)=>!!a&&!!b&&a.site===b.site&&a.frame===b.frame&&a.epoch===b.epoch;
 function matches(p,d){
  return !!p&&d.isMainFrame!==false&&['requestingUrl','embeddingOrigin','securityOrigin'].every(k=>d[k]===undefined||origin(d[k])===p.site);
 }
 function check(wc,perm,url,d={}){
  try{
   const site=origin(url),key=perm==='media'?d.mediaType:perm;
   if(!site||!ready()||!(perm==='media'?['audio','video'].includes(key):Object.hasOwn(labels,key)))return false;
   if(!wc)return perm==='notifications'&&matches({site},d)&&get(site,key)==='allow';
   const p=page(wc,perm!=='notifications');
   if(!matches(p,d)||p.site!==site)return false;
   const mode=get(site,key);
   if(mode==='ask'&&key==='audio')return browser.mouseMicrophone?.check(wc,url,d)===true;
   if(mode!=='allow')return false;
   return perm!=='media'||!mac||system.getMediaAccessStatus(key==='audio'?'microphone':'camera')==='granted';
  }catch{return false}
 }
 async function request(wc,perm,d={}){
  const keys=perm==='media'?d.mediaTypes:[perm];
  if(!Array.isArray(keys)||!keys.length||keys.some(k=>perm==='media'?!['audio','video'].includes(k):!Object.hasOwn(labels,k)))return false;
  const p=page(wc),rev=revision;
  if(!matches(p,d)||!d.requestingUrl||d.isMainFrame!==true||busy)return false;
  const current=()=>rev===revision&&same(p,page(wc));
  if(keys.some(k=>get(p.site,k)==='deny'))return false;
  const ask=keys.filter(k=>get(p.site,k)==='ask');
  if(keys.length===1&&ask[0]==='audio'&&browser.mouseMicrophone?.hasVoice?.(wc))return browser.mouseMicrophone.request(wc,d);
  busy=true;
  try{
   let remember=false;
   if(ask.length){
    const answer=await dialog.showMessageBox(win,{type:'question',message:p.site,detail:'Запрашивает доступ — '+ask.map(k=>labels[k]).join(', '),buttons:['Отмена','Разрешить один раз','Всегда разрешать','Запретить'],defaultId:0,cancelId:0,noLink:true});
    if(!current())return false;
    if(answer.response===3)set(p.site,ask,'deny');
    if(![1,2].includes(answer.response))return false;
    remember=answer.response===2;
   }
   if(mac&&perm==='media')for(const key of keys){
    const device=key==='audio'?'microphone':'camera';
    if(!current())return false;
    if(system.getMediaAccessStatus(device)!=='granted'&&!await system.askForMediaAccess(device)){
     if(current()){
      const result=await dialog.showMessageBox(win,{message:'macOS ограничивает доступ Mouse — '+labels[key],buttons:['Закрыть','Открыть настройки macOS'],defaultId:0,cancelId:0});
      if(result.response===1&&current())await shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_'+(device==='camera'?'Camera':'Microphone'));
     }
     return false;
    }
   }
   return current()&&(!remember||set(p.site,ask,'allow'));
  }finally{busy=false}
 }
 function submenu(site,valid){
  const change=(keys,value)=>{if(valid()&&set(site,keys,value)){
   dialog.showMessageBox(win,{message:site,detail:'Настройки сохранены. Обновите страницу, чтобы применить их к уже открытым звонкам и уведомлениям.',buttons:['Хорошо']}).catch(()=>{});
  }};
  return [{label:site.replaceAll('&','&&'),enabled:false},{type:'separator'},...Object.entries(labels).map(([key,label])=>({
   label:label+' · '+modes[get(site,key)],submenu:Object.entries(modes).map(([value,title])=>({label:title,type:'radio',checked:get(site,key)===value,click:()=>change([key],value)}))
  })),{type:'separator'},{label:'Сбросить разрешения',click:()=>change(Object.keys(labels),'ask')}];
 }
 function item(wc){
  const p=page(wc);if(!p)return;
  return {label:'Разрешения сайта',submenu:submenu(p.site,()=>same(p,page(wc)))};
 }
 function settings(){
  if(!ready())return;
  const sites=new Set(rules.keys());
  for(const t of [...browser.tabs.values(),...browser.providers.values()]){
   const p=page(t.view.webContents);if(p)sites.add(p.site);
  }
  const entries=[...sites].sort().map(site=>({label:site.replaceAll('&','&&'),submenu:submenu(site,ready)}));
  Menu.buildFromTemplate(entries.length?entries:[{label:'Откройте сайт по HTTPS',enabled:false}]).popup({window:win});
 }
 return {item,settings,check,request};
}
module.exports={create};
