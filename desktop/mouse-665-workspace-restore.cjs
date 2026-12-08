'use strict';
// Authentication only claims the current live profile. This separate native
// action selects one prior owned directory after an explicit user decision and
// the existing document/save/exit gates. No page, cookie or vault is copied.
const {randomBytes}=require('node:crypto');
const CHOICE=/^[a-f0-9]{48}$/;
const failure=(code,message)=>Object.assign(Error(message),{code});
function createWorkspaceRestoreTransition({exitController,canSwitch=()=>true,lock,stop,relaunch,resume}){
 return async commit=>{
  if(!canSwitch()||exitController.isClosing())throw failure('WORKSPACE_BUSY','Переключение профиля уже выполняется.');
  lock();let committed=false;
  try{
   await stop();
   await exitController.request({beforeQuit:async()=>{
    const selected=await commit();
    try{if(relaunch()===false)throw Error('Не удалось запланировать перезапуск Mouse.');committed=true;}
    catch(error){await selected.rollback();throw error;}
   }});
   const error=exitController.lastError();if(error&&error.code!=='MOUSE_DOCUMENT_CANCEL')throw error;
   return{switching:committed&&exitController.isClosing()};
  }finally{if(!exitController.isClosing())await resume();}
 };
}
class MouseWorkspaceRestore{
 constructor({context,account,canUse=()=>true,confirm,transition,now=Date.now}){
  Object.assign(this,{context,account,canUse,confirm,transition,now});this.generation=0;this.choices=new Map();this.work=null;this.switching=false;
 }
 invalidate(){this.generation++;this.choices.clear();}
 owner(){
  const id=this.account.localIdentity()?.accountId;
  if(!Number.isSafeInteger(id)||id<1||id!==this.context.active||this.account.loggingOut||this.account.busy||this.account.recoveryPending||!this.canUse())throw failure('WORKSPACE_OWNER_CHANGED','Войдите в свой Mouse ID и откройте список рабочих областей заново.');
  return id;
 }
 state(value){
  let supported=false;try{supported=!!this.owner()&&!this.switching;}catch{}
  return{...value,workspaceRestore:{supported,revision:this.generation}};
 }
 result(value){return value?.state?{...value,state:this.state(value.state)}:this.state(value);}
 stamp(){return{accountId:this.owner(),directory:this.context.directory,epoch:this.account.epoch,logoutSerial:this.account.logoutSerial,generation:this.generation};}
 guard(stamp){
  if(this.owner()!==stamp.accountId||this.context.directory!==stamp.directory||this.account.epoch!==stamp.epoch||this.account.logoutSerial!==stamp.logoutSerial||this.generation!==stamp.generation)throw failure('WORKSPACE_OWNER_CHANGED','Предложение восстановления устарело. Откройте список заново.');
 }
 list(){
  const stamp=this.stamp(),rows=this.context.history(stamp.accountId);this.guard(stamp);this.choices.clear();
  const choices=rows.map(row=>{const id=randomBytes(24).toString('hex');this.choices.set(id,{row,stamp,expiresAt:this.now()+5*60*1000});return{id,savedAt:row.savedAt};});
  return{accountId:stamp.accountId,choices};
 }
 request(payload){
  if(!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).sort().join(',')!=='choiceId,locale'||!CHOICE.test(payload.choiceId)||!['ru','en'].includes(payload.locale))return Promise.reject(failure('WORKSPACE_CHOICE','Выберите прежнюю рабочую область из списка.'));
  if(this.work)return this.work.id===payload.choiceId?this.work.promise:Promise.reject(failure('WORKSPACE_BUSY','Дождитесь завершения выбора рабочей области.'));
  const choice=this.choices.get(payload.choiceId);
  if(!choice||this.now()>choice.expiresAt)return Promise.reject(failure('WORKSPACE_CHOICE_EXPIRED','Предложение восстановления устарело. Откройте список заново.'));
  const task=this.restore(choice,payload.locale).finally(()=>{if(this.work?.promise===task)this.work=null;});this.work={id:payload.choiceId,promise:task};return task;
 }
 async restore(choice,locale){
  this.guard(choice.stamp);const en=locale==='en';
  const response=await this.confirm({type:'warning',title:'Mouse',buttons:en?['Cancel','Restore and restart']:['Отмена','Восстановить и перезапустить'],defaultId:0,cancelId:0,noLink:true,
   message:en?'Open the previous workspace for this Mouse ID?':'Открыть прежнюю рабочую область этого Mouse ID?',
   detail:en?'The current windows will close and Mouse will restart. Save unfinished text in websites first: unsent drafts may be lost. Your current and previous profiles, site sign-ins and saved-password files stay in their own folders.':'Текущие окна закроются, и Mouse перезапустится. Сначала сохраните незавершённый ввод на сайтах: неотправленные черновики могут быть потеряны. Текущая и прежняя области, входы на сайты и файлы сохранённых паролей останутся в своих каталогах.'});
  this.guard(choice.stamp);
  if(response?.response!==1)return{canceled:true};
  if(this.now()>choice.expiresAt)throw failure('WORKSPACE_CHOICE_EXPIRED','Предложение восстановления устарело. Откройте список заново.');
  // selectHistory rechecks the exact selector, owner, directory identity and
  // ordinary/non-reparse paths inside the serialized final commit.
  const result=await this.transition(async()=>{this.guard(choice.stamp);return this.context.selectHistory(choice.row,{guard:()=>this.guard(choice.stamp)});});
  if(result?.switching===true){this.switching=true;this.invalidate();return{switching:true};}
  return{canceled:true};
 }
}
module.exports={MouseWorkspaceRestore,createWorkspaceRestoreTransition};
