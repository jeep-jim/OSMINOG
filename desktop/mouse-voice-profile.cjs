'use strict';
const {gzipSync,gunzipSync}=require('node:zlib');
const fs=require('node:fs/promises'),path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');
const {fstatSync,closeSync,read}=require('node:fs');
const readAt=require('node:util').promisify(read);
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
function windowsAppPath(file){
 if(typeof file!=='string'||!(/^[A-Za-z]:\\/.test(file))||!(/\.exe$/i.test(file))||
    file.length>8192||path.win32.normalize(file)!==file)return false;
 // No UNC, device namespaces, alternate streams, arguments or ambiguous names.
 return file.slice(3).split('\\').every(s=>s&&!/[<>:"|?*\/\p{Cc}\p{Cf}]|[ .]$/u.test(s)&&
  !/^(con|prn|aux|nul|clock\$|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(s));
}
async function windowsApp(file,use,native){
 if(!windowsAppPath(file))throw Error();
 native??=require('./mouse-platform.node');
 const handles=[];
 try{
  // Lease each ancestor before following the next component. The native
  // file handle excludes write and delete sharing until spawn succeeds.
  let base=file.slice(0,3);
  const parts=file.slice(3).split('\\'),leaf=parts.pop();
  handles.push(native.openRoot(base,true,true));
  for(const part of parts){
   base=path.win32.join(base,part);
   handles.push(native.openRoot(base,true,true));
  }
  const fd=native.openRead(handles.at(-1),leaf,true);
  handles.push(fd);
  const stat=fstatSync(fd,{bigint:true});
  if(!stat.isFile()||stat.nlink!==1n||stat.size<160n||stat.size>2147483648n)throw Error();
  const bytes=async(pos,len)=>{
   const b=Buffer.alloc(len);
   if((await readAt(fd,b,0,len,pos)).bytesRead!==len)throw Error();
   return b;
  };
  const dos=await bytes(0,64),offset=dos.readUInt32LE(60);
  if(dos.readUInt16LE(0)!==0x5a4d||offset<64||offset+94>Number(stat.size))throw Error();
  const pe=await bytes(offset,94),type=pe.readUInt16LE(4),flags=pe.readUInt16LE(22),magic=pe.readUInt16LE(24);
  // x86 or x64 PE executable, GUI subsystem, never a DLL or console tool.
  if(pe.readUInt32LE(0)!==0x4550||!((type===0x8664&&magic===0x20b)||(type===0x14c&&magic===0x10b))||
   (flags&0x2002)!==2||pe.readUInt16LE(20)<70||pe.readUInt16LE(92)!==2)throw Error();
  const hash=createHash('sha256'),chunk=Buffer.alloc(256*1024);
  for(let at=0;at<Number(stat.size);){
   const {bytesRead}=await readAt(fd,chunk,0,Math.min(chunk.length,Number(stat.size)-at),at);
   if(!bytesRead)throw Error();
   hash.update(chunk.subarray(0,bytesRead));at+=bytesRead;
  }
  const key=[stat.dev,stat.ino,stat.birthtimeNs,stat.size,hash.digest('hex')].join('.');
  return await use(key);
 }finally{
  while(handles.length)closeSync(handles.pop());
 }
}
function profile(directory,{platform=process.platform,appNative}={}){
 const windows=platform==='win32';
 const file=path.join(directory,'mouse-voice-v1.json');
 let value={enabled:false,name:'',dates:[],apps:[]};
 async function load(){
  const stored=await readPrivateJSON(file,256*1024);
  if(!stored)return;
  if(stored.v!==1)throw Error();
  const data=JSON.parse(gunzipSync(Buffer.from(stored.gzip,'base64'),{maxOutputLength:256*1024}).toString('utf8'));
  if(typeof data.enabled!=='boolean'||data.name!==clean(data.name,48)||
   !Array.isArray(data.dates)||data.dates.length>64||!data.dates.every(d=>d.id&&d.title===clean(d.title,80)&&Number.isFinite(stamp(d.when)))||
   !Array.isArray(data.apps)||data.apps.length>20||!data.apps.every(a=>a.id&&alias(a.name)&&a.key&&
    (windows?windowsAppPath(a.file):path.isAbsolute(a.file))))throw Error();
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
   const file=windows?picked.filePaths[0]:await fs.realpath(picked.filePaths[0]);
   let key;
   if(windows){
    try{key=await windowsApp(file,value=>value,appNative);}
    catch{return 'Выберите обычное приложение Windows (.exe) на локальном диске.';}
   }else key=await identify(file);
   guard();
   if(apps.some(a=>a.key===key))return 'Приложение уже есть в списке.';
   return save({apps:[...apps,{id,name,file,key}]},guard);
  }
  throw Error();
 }
 return {load,save,edit,get data(){return value;}};
}
module.exports={profile,identify,windowsApp,clean,stamp,due};
