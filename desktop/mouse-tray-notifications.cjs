'use strict';
// Only a website's explicit title badge feeds the Mouse tray. This preference
// does not subscribe to notifications or change Chromium/OS permissions.
const {normalizeSite,siteFromURL}=require('./mouse-adblock-exceptions.cjs');
const KEY='mouseTrayNotificationsV1',MAX_SITES=500;
function storedSites(value){
 if(value===undefined)return [];
 if(!value||typeof value!=='object'||Array.isArray(value)||value.schema!==1||!Array.isArray(value.disabledSites)||value.disabledSites.length>MAX_SITES)throw Error('Invalid tray notification preferences');
 const sites=value.disabledSites.map(site=>{if(typeof site!=='string'||normalizeSite(site)!==site)throw Error('Invalid tray notification site');return site;});
 if(new Set(sites).size!==sites.length)throw Error('Duplicate tray notification site');return sites.sort();
}
class TrayNotifications{
 constructor({store,notify=()=>{},report=()=>{},isAvailable=()=>true}){
  if(!store?.get||!store?.set)throw Error('A profile Store is required');
  this.store=store;this.notify=notify;this.report=report;this.isAvailable=isAvailable;this.disabledSites=new Set();this.revision=0;this.disposed=false;this.ready=false;this.queue=Promise.resolve();
 }
 async initialize(){
  const value=(await this.store.get(KEY))[KEY];
  try{this.disabledSites=new Set(storedSites(value));}catch{this.disabledSites=new Set();try{this.report('Не удалось прочитать настройки уведомлений. Пока включён показ для всех сайтов.');}catch{}}
  this.ready=true;return this;
 }
 available(){try{return this.ready&&!this.disposed&&this.isAvailable()===true;}catch{return false;}}
 enabled(url){const site=siteFromURL(url);return this.available()&&!!site&&!this.disabledSites.has(site);}
 assertWritable(guard){if(!this.available()||guard&&guard()!==true)throw Error('Страница изменилась. Откройте меню ещё раз.');}
 async setEnabled(url,enabled,{guard}={}){
  const site=siteFromURL(url);if(!site||typeof enabled!=='boolean')throw Error('Некорректная настройка уведомлений сайта');
  this.assertWritable(guard);
  const work=this.queue.catch(()=>{}).then(async()=>{
   this.assertWritable(guard);if(this.enabled(url)===enabled)return{site,enabled,revision:this.revision};
   const next=new Set(this.disabledSites);if(enabled)next.delete(site);else next.add(site);
   if(next.size>MAX_SITES)throw Error('Достигнут предел настроек уведомлений сайтов: '+MAX_SITES+'.');
   // The live policy changes only after the current profile's durable write.
   // Private callers receive their own MemoryStore from context-menu install.
   await this.store.set({[KEY]:{schema:1,disabledSites:[...next].sort()}});
   if(this.disposed)return{site,enabled,revision:this.revision};
   this.disabledSites=next;this.revision++;try{this.notify();}catch{}return{site,enabled,revision:this.revision};
  });this.queue=work.then(()=>{},()=>{});return work;
 }
 flush(){return this.queue;}
 dispose(){this.disposed=true;this.disabledSites.clear();}
}
module.exports={KEY,MAX_SITES,storedSites,TrayNotifications};
