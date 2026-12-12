'use strict';
const {gzipSync,gunzipSync}=require('node:zlib');
const fs=require('node:fs/promises'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {readPrivateJSON,writePrivateJSON}=require('./mouse-profile-context.cjs');
const {normalize,alias,commands}=require('./mouse-voice-commands.cjs');
function clean(s,max){
 return typeof s==='string'?s.replace(/[\p{Cc}\p{Cf}]/gu,' ').trim().slice(0,max):'';
}
function stamp(s,year){
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(s))return NaN;
 const [y,m,d,h,i]=s.split(/[-T:]/).map(Number),t=new Date(year??y,m-1,d,h,i);
 return y>=1900&&t.getFullYear()===(year??y)&&t.getMonth()===m-1&&t.getDate()===d&&t.getHours()===h&&t.getMinutes()===i?t.getTime():NaN;
}
function due(d,now){
 if(!d.annual)return !d.last&&stamp(d.when)<=now?d.when:'';
 const y=new Date(now).getFullYear();
 for(const year of [y,y-1]){
  const t=stamp(d.when,year);
  if(t<=now&&t>=d.created&&year>Number(d.last||0))return String(year);
 }
 return '';
}
async function identify(file){
 if(!path.isAbsolute(file)||!/\.app$/i.test(file)||await fs.realpath(file)!==file)throw Error();
 const st=await fs.lstat(file,{bigint:true});
 if(!st.isDirectory()||!(await fs.stat(path.join(file,'Contents','Info.plist'))).isFile())throw Error();
 return [st.dev,st.ino,st.birthtimeNs].join('.');
}
function profile(directory){
 const file=path.join(directory,'mouse-voice-v1.json');
 let value={enabled:false,name:'',dates:[],apps:[]};
 async function load(){
  const stored=await readPrivateJSON(file,256*1024);
  if(!stored)return;
  if(stored.v!==1)throw Error();
  const data=JSON.parse(gunzipSync(Buffer.from(stored.gzip,'base64'),{maxOutputLength:256*1024}).toString('utf8'));
  if(typeof data.enabled!=='boolean'||data.name!==clean(data.name,48)||
   !Array.isArray(data.dates)||data.dates.length>64||!data.dates.every(d=>d.id&&d.title===clean(d.title,80)&&Number.isFinite(stamp(d.when)))||
   !Array.isArray(data.apps)||data.apps.length>20||!data.apps.every(a=>a.id&&alias(a.name)&&a.key&&path.isAbsolute(a.file)))throw Error();
  value=data;
 }
 async function save(changes,guard){
  const next={...value,...changes};
  await writePrivateJSON(file,{v:1,gzip:gzipSync(JSON.stringify(next)).toString('base64')},{guard});
  value=next;
 }
 async function edit(action,payload,guard,choose){
  const {dates,apps}=value,id=randomUUID(),now=Date.now();
  if(action==='rename')return save({name:clean(payload.name,48)},guard);
  if(action==='removeDate')return save({dates:dates.filter(d=>d.id!==payload.id)},guard);
  if(action==='removeApp')return save({apps:apps.filter(a=>a.id!==payload.id)},guard);
  if(action==='addDate'){
   const title=clean(payload.title,80),when=payload.when,annual=payload.annual===true,t=stamp(when);
   if(!title||!Number.isFinite(t)||(!annual&&t<=now)||dates.length>=64)return 'Проверьте дату и название. Можно сохранить до 64 напоминаний.';
   return save({dates:[...dates,{id,title,when,annual,created:Math.max(now,t)}]},guard);
  }
  if(action==='addApp'){
   const name=normalize(payload.name);
   if(!alias(name)||apps.length>=20||commands({apps}).has('запусти '+name))return 'Выберите свободное имя из 1–3 русских слов. Можно добавить до 20 приложений.';
   const picked=await choose();guard();
   if(picked.canceled||picked.filePaths?.length!==1)return;
   const file=await fs.realpath(picked.filePaths[0]),key=await identify(file);
   if(apps.some(a=>a.key===key))return 'Приложение уже есть в списке.';
   return save({apps:[...apps,{id,name,file,key}]},guard);
  }
  throw Error();
 }
 return {load,save,edit,get data(){return value;}};
}
module.exports={profile,identify,clean,stamp,due};
