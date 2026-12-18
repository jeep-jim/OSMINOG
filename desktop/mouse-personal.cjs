'use strict';
const crypto=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const token=()=>crypto.randomBytes(32).toString('hex');
const valid=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
function site(value){
 if(typeof value!=='string'||value.length>300||!/^https:\/\/(?:[a-z0-9][a-z0-9-]{0,61}[a-z0-9]?\.){1,3}chatgpt\.site(?:\/(?:mcp)?)?$/.test(value))return '';
 try{return new URL(value).origin}catch{return ''}
}
function saved(v){return v&&site(v.origin)&&site(v.origin)===v.origin&&valid(v.seed)&&valid(v.owner)?v:null}
function proof(seed,origin,nonce,owner){
 return crypto.createHmac('sha256',seed).update(JSON.stringify(['mouse-home-v1',origin,nonce,owner])).digest('hex');
}
async function verify(origin,seed,request){
 if(!valid(seed)||!site(origin)||site(origin)!==origin)throw Error('auth');
 const nonce=token(),r=await request({nonce});
 if(!r?.ok||!valid(r.owner)||!valid(r.proof)||r.proof!==proof(seed,origin,nonce,r.owner))throw Error('auth');
 return {origin,seed,owner:r.owner};
}
const storageKey='mousePersonalSiteV1';
function packageText(seed,en){
 if(!valid(seed))throw Error('setup');
 const payload=require('node:zlib').gunzipSync(Buffer.from(require('./mouse-personal-data.cjs'),'base64')).toString('utf8').replace('MOUSE_UNIQUE_SEED',seed);
 return (en?'Mouse Home • personal setup for ChatGPT Work. Keep this file private.':'Mouse Home • персональная настройка для ChatGPT Work. Не публикуйте этот файл.')+'\n'+payload;
}
async function guide({electron,win,store,session,ready,locale,commit}){
 const en=locale==='en',t=(ru,english)=>en?english:ru;
 async function ask(message,detail,buttons){
  if(!ready())throw Error('cancel');
  const {response}=await electron.dialog.showMessageBox(win,{type:'info',title:'Mouse Home',message,detail,buttons,defaultId:0,cancelId:buttons.length-1});
  if(!ready())throw Error('cancel');
  return response;
 }
 const stop=t('Отмена','Cancel');
 try{
  let data=(await store.get([storageKey]))[storageKey];
  const pending=valid(data?.seed)&&!data.origin;
  const create=t('Сохранить файл','Save setup file'),check=t('Проверить ссылку из буфера','Check copied URL');
  const choice=await ask(t('Подключить личный ChatGPT','Connect your ChatGPT account'),
   pending?t('Если личный сайт уже создан, откройте его в обычном окне Mouse и войдите в тот же аккаунт. Скопируйте адрес сайта и нажмите «Проверить». Новый файл заменит предыдущую настройку.','Open your new personal site in a normal Mouse window, sign in with the same account, then copy its URL and select Check. A new file replaces the pending setup.'):
   t('Сохраните файл настройки и приложите его к новому чату в режиме «Работа» своего ChatGPT. Файл содержит код коннектора и уникальную метку, без истории и паролей. Команды и ответы будут проходить через ваш сайт ChatGPT Sites.','Save the setup file and attach it to a new ChatGPT Work chat in your account. It contains connector code and a unique marker, no history or passwords. Commands and replies pass through your ChatGPT Site.'),
   pending?[check,create,stop]:[create,stop]);
  if(choice===(pending?2:1))return;
  if(!pending||choice===1){
   const pick=await electron.dialog.showSaveDialog(win,{title:'Mouse Home',defaultPath:path.join(electron.app.getPath('downloads'),'Mouse-Home.txt'),filters:[{name:'Mouse Home',extensions:['txt']}]});
   if(pick.canceled||!pick.filePath||!ready())return;
   data={seed:token()};
   await fs.writeFile(pick.filePath,packageText(data.seed,en),{flag:'wx',mode:0o600});
   if(!ready())return;
   await store.set({[storageKey]:data});
   const prompt=t('Создай мой личный коннектор Mouse Home по приложенному файлу в ChatGPT Sites. Веди меня по шагам.','Create my private Mouse Home connector in ChatGPT Sites from the attached file. Guide me step by step.');
   if(await ask(t('Теперь откройте ChatGPT → Работа','Now open ChatGPT → Work'),
    t('Прикрепите сохранённый TXT и отправьте сообщение ниже. После создания подключите плагин, откройте свой сайт в Mouse и скопируйте его адрес. Вернитесь к кнопке «Подключить ChatGPT».','Attach the TXT and send the message below. Connect the plugin, open your site in Mouse, copy its URL and return to Connect ChatGPT.')+'\n\n'+prompt,
    [t('Скопировать сообщение','Copy message'),t('Закрыть','Close')])===0)electron.clipboard.writeText(prompt);
   return;
  }
  const origin=site(electron.clipboard.readText().trim());
  if(!origin||!ready())throw Error('site');
  if(await ask(t('Это ваш личный сайт Mouse?','Is this your own Mouse site?'),origin+'\n\n'+t('Подтвердите только адрес из своего чата. Сайт получит запрос проверки. Окна останутся закрыты до подтверждения кода.','Confirm only the address from your own chat. The site will receive a check request. Windows remain private until you confirm the pairing code.'),[t('Проверить','Verify'),stop])!==0)return;
  const record=await verify(origin,data.seed,body=>require('./mouse-home-transport.cjs').post(session,origin,'check',AbortSignal.timeout(10000),body));
  if(!ready())return;
  await store.set({[storageKey]:record});
  if(!ready())return;
  commit(record);
  await electron.dialog.showMessageBox(win,{title:'Mouse Home',message:t('Личный коннектор проверен','Personal connector verified'),detail:t('В 13-м окне откройте беседу, выберите окна и включите доступ. Напишите «@Mouse дай код подключения». Введите шесть цифр в Mouse.','In window 13 open a conversation, select windows and enable access. Ask “@Mouse give me a pairing code” and enter the six digits in Mouse.')});
 }catch(e){
  if(ready())return {error:e.code==='EEXIST'?t('Выберите новое имя файла.','Choose a new filename.'):t('Не удалось завершить настройку. Откройте свой сайт в Mouse, войдите в тот же аккаунт и скопируйте адрес. Проверьте, что использован последний файл.','Setup failed. Open your site in Mouse, sign in with the same account and copy the site address. Use the latest setup file.')};
 }
}
module.exports={guide,site,verify,saved,storageKey,packageText};
