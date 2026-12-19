'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
const {createHash}=require('node:crypto');
const {createReadStream}=require('node:fs');
const formats={darwin:['mac-arm64.dmg'],win32:['Windows-x64.exe'],linux:['Linux-x64.AppImage','Linux-x64.deb']};
function number(v){
 if(!/^6\.0\.\d{1,6}$/.test(v))throw Error('Unexpected version');
 return Number(v.slice(4));
}
async function check(p,dir=false){
 const st=await fs.lstat(p);
 if((dir?!st.isDirectory():!st.isFile()||st.nlink!==1)||st.isSymbolicLink()||
    (process.getuid&&(st.uid!==process.getuid()||(dir&&(st.mode&0o077))))||
    await fs.realpath(p)!==p)throw Error('Unexpected update path');
 return st;
}
async function read(p){
 if((await check(p)).size>32768)throw Error('Unexpected metadata');
 return (await fs.readFile(p,'utf8')).trim();
}
async function drop(folder,files){
 for(const name of files)await check(path.join(folder,name));
 for(const name of files)await fs.unlink(path.join(folder,name));
 await fs.rmdir(folder);
}
async function temporary(temp,version,platform,now=Date.now()){
 const root=await fs.realpath(temp),current=number(version);
 let count=0;
 for(const name of await fs.readdir(root)){
  if(!/^mouse-update-(download|install)-[a-zA-Z0-9]{6}$/.test(name))continue;
  const dir=path.join(root,name);
  try{
   const stat=await check(dir,true);
   const files=await fs.readdir(dir);
   if(name.startsWith('mouse-update-download-')){
    if(!files.length&&stat.mtimeMs<now-86400000){await fs.rmdir(dir);continue;}
    if(files.length!==1)continue;
    const m=/^Mouse-Browser-(6\.0\.\d+)-(.+)$/.exec(files[0]);
    if(!m||number(m[1])>current||!formats[platform].includes(m[2]))continue;
    const file=await check(path.join(dir,files[0]));
    if(Math.max(stat.mtimeMs,file.mtimeMs)>now-86400000)continue;
   }else{
    if(platform!=='win32'||files.some(f=>!['READY','result.log','helper.ready','plan.json','helper.stdout.log','helper.stderr.log','helper.trace.log'].includes(f)))continue;
    const plan=JSON.parse(await read(path.join(dir,'plan.json')));
    if(plan.platform!=='win32'||path.resolve(plan.stage)!==dir||number(plan.version)>current||
       await read(path.join(dir,'READY'))!==plan.version||await read(path.join(dir,'result.log'))!=='Installer completed'||
       (await check(path.join(dir,'READY'))).mtimeMs>now-86400000)continue;
   }
   await drop(dir,files);count++;
  }catch{/* Keep unknown, locked or incomplete stages. */}
 }
 return count;
}
async function linuxBackups(plan,helper){
 const {target,stage,version,previousHash}=plan;
 const root=path.dirname(target);
 if(path.dirname(stage)!==root||!/^\.mouse-update-[A-Za-z0-9]{6}$/.test(path.basename(stage))||!/^[a-f0-9]{64}$/.test(previousHash))return;
 await check(stage,true);
 await check(target);
 if(await read(path.join(stage,'READY'))!==version||await read(path.join(stage,'install.sh'))!==helper.trim())return;
 const keep=path.join(stage,'previous.AppImage');
 await check(keep);
 const marker='mouse-backup.json';
 await fs.writeFile(path.join(stage,marker),JSON.stringify({target,version,previousHash}),{flag:'wx',mode:0o600});
 for(const name of await fs.readdir(root)){
  if(!/^\.mouse-update-[A-Za-z0-9]{6}$/.test(name))continue;
  const dir=path.join(root,name);
  if(dir===stage)continue;
  try{
   await check(dir,true);
   const files=await fs.readdir(dir);
   if(files.some(f=>![marker,'previous.AppImage','READY','install.sh','launch.log','result.log'].includes(f)))continue;
   const old=JSON.parse(await read(path.join(dir,marker)));
   if(old.target!==target||number(old.version)>=number(version)||await read(path.join(dir,'READY'))!==old.version||
      await read(path.join(dir,'install.sh'))!==helper.trim()||
      await read(path.join(dir,'result.log'))!=='AppImage replaced; previous executable retained.')continue;
   const file=path.join(dir,'previous.AppImage');
   const st=await check(file);
   if(st.size>512*1024*1024)continue;
   const hash=createHash('sha256');
   for await(const chunk of createReadStream(file))hash.update(chunk);
   if(hash.digest('hex')!==old.previousHash||(await check(file)).ino!==st.ino)continue;
   await check(keep);
   await drop(dir,['previous.AppImage',...files.filter(f=>f!=='previous.AppImage')]);
  }catch{/* Legacy stages lack target identity: keep them. */}
 }
}
module.exports={temporary,linuxBackups};
