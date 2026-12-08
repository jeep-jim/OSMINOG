'use strict';
const {FlashAccounts}=require('./mouse-flash-accounts.cjs');
const {REQUEST}=require('./mouse-flash-request-crypto.cjs');
class ConnectionInbox{
 constructor({provider,getIdentity,directory,broker,canUse,canListen,openSurface,emit=()=>{}}){
  Object.assign(this,{provider,getIdentity,directory,broker,canUse,canListen,openSurface,emit});this.value={available:false,incoming:[],policy:null,error:''};this.accounts=null;this.pending=null;this.timer=null;this.disposed=false;this.generation=0;this.published='';
 }
 live(generation){if(this.disposed||generation!==this.generation||!this.canUse())throw Error('Подключения сейчас недоступны.');}
 state(){return structuredClone(this.value);}
 publish(value){this.value=value;const text=JSON.stringify(value);if(text!==this.published){this.published=text;this.emit(this.state());}return this.state();}
 clear(){this.generation++;this.accounts=null;return this.publish({available:false,incoming:[],policy:null,error:''});}
 async runtime(){
  const generation=this.generation;this.live(generation);if(this.accounts)return this.accounts;
  const identity=await this.getIdentity();this.live(generation);
  this.accounts=new FlashAccounts({provider:this.provider,identity,broker:this.broker,connectionDirectory:this.directory,capabilities:['files'],
   assertLive:()=>this.live(generation),isListening:()=>this.canListen(),ownsInvite:()=>false});
  return this.accounts;
 }
 async refresh(){
  if(this.disposed)return this.state();
  if(!this.canUse()||!this.provider?.snapshot())return this.clear();
  if(this.pending)return this.pending;
  const generation=this.generation,operation=(async()=>{
   try{
    const accounts=await this.runtime();this.live(generation);if(!accounts.connections)throw Error('Подключение по Mouse ID сейчас недоступно. Используйте код приглашения.');
    const [,value]=await Promise.all([accounts.presence(),accounts.connections.list()]);this.live(generation);
    // The main chrome needs only a verified request summary. Invitation
    // fragments remain inside the dedicated connection window/native store.
    const incoming=value.incoming.filter(item=>item.purpose==='files').map(({requestId,purpose,intent,expiresAt,peer})=>({requestId,purpose,intent,expiresAt,peer}));
    return this.publish({available:true,incoming,policy:value.policy,error:''});
   }catch(error){if(!this.disposed&&generation===this.generation&&this.canUse())return this.publish({available:false,incoming:[],policy:null,error:String(error.message||'Подключение по Mouse ID недоступно.').slice(0,300)});return this.state();}
  })();
  this.pending=operation;try{return await operation;}finally{if(this.pending===operation)this.pending=null;}
 }
 async call(action,payload={}){
  if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('Некорректное подключение.');
  if(action==='state'){if(Object.keys(payload).length)throw Error('Некорректный запрос состояния.');if(!this.canUse())this.clear();return this.state();}
  if(action==='refresh'){if(Object.keys(payload).length)throw Error('Некорректный запрос состояния.');return this.refresh();}
  this.live(this.generation);
  if(action==='open-surface'){if(Object.keys(payload).length!==1||payload.surface!=='files')throw Error('Неизвестное окно подключения.');return this.openSurface(payload.surface);}
  if(action==='decline'){
   if(Object.keys(payload).length!==1||!REQUEST.test(payload.requestId))throw Error('Некорректное подключение.');
   const accounts=await this.runtime();if(!accounts.connections)throw Error('Подключение по Mouse ID недоступно.');
   const result=await accounts.connections.decision({requestId:payload.requestId,decision:'decline'});await this.refresh();return result;
  }
  throw Error('Неизвестное действие подключения.');
 }
 start(){
  if(this.timer||this.disposed)return;
  const tick=async()=>{this.timer=null;if(this.disposed)return;if(this.canListen())await this.refresh();else if(!this.canUse())this.clear();if(!this.disposed){this.timer=setTimeout(tick,5000);this.timer.unref?.();}};
  this.timer=setTimeout(tick,0);this.timer.unref?.();
 }
 dispose(){this.disposed=true;this.generation++;clearTimeout(this.timer);this.timer=null;this.accounts=null;this.value={available:false,incoming:[],policy:null,error:''};}
}
module.exports={ConnectionInbox};
