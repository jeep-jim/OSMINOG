'use strict';
const fs=(process.versions.electron?require('original-fs'):require('node:fs')).promises;
const path=require('node:path');
const run=require('node:util').promisify(require('node:child_process').execFile);
const ls='/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';
const stageName=/^\.mouse-update-[a-zA-Z0-9]{6}$/;
const success='Application replaced. Previous application retained until successful new launch.';
function version(s){
 if(!/^6\.0\.\d{1,5}$/.test(s))throw Error('Unexpected Mouse version');
 return Number(s.slice(4));
}
async function regular(p,dir=false){
 const st=await fs.lstat(p);
 if(!(dir?st.isDirectory():st.isFile())||await fs.realpath(p)!==p)throw Error('Unexpected path');
 return st;
}
async function metadata(app){
 const file=path.join(app,'Contents/Info.plist');
 await regular(file);
 await regular(path.join(app,'Contents/MacOS/Mouse Browser'));
 const {stdout}=await run('/usr/bin/plutil',['-convert','json','-o','-',file],{timeout:5000});
 return JSON.parse(stdout);
}
async function marker(stage,name){
 const file=path.join(stage,name);
 if((await regular(file)).size>1024)throw Error('Unexpected marker');
 return (await fs.readFile(file,'utf8')).trim();
}
async function cleanup(target,keep,current,exec=run,read=metadata){
 const root=path.dirname(target);
 const latest=version(current);
 const installed=await read(target);
 const id=installed.CFBundleIdentifier;
 if(!id||installed.CFBundleExecutable!=='Mouse Browser'||installed.CFBundleShortVersionString!==current)return 0;
 async function inspect(stage){
  if(path.dirname(stage)!==root||!stageName.test(path.basename(stage)))throw Error('Invalid stage');
  const stat=await regular(stage,true);
  if(stat.uid!==process.getuid()||(stat.mode&0o077))throw Error('Untrusted stage');
  const entries=await fs.readdir(stage);
  if(entries.some(n=>!['install.sh','result.log','mount','READY','previous.app'].includes(n)))throw Error('Incomplete or unknown stage');
  await regular(path.join(stage,'install.sh'));
  if(await marker(stage,'result.log')!==success)throw Error('Incomplete update');
  const ready=version(await marker(stage,'READY'));
  const app=path.join(stage,'previous.app');
  const st=await regular(app,true);
  if(st.dev!==stat.dev)throw Error('Mounted backup');
  const info=await read(app);
  const previous=version(info.CFBundleShortVersionString);
  if(info.CFBundleIdentifier!==id||info.CFBundleExecutable!=='Mouse Browser'||previous>=ready)throw Error('Not an older Mouse');
  return {ready,previous,app,ino:st.ino,stageIno:stat.ino};
 }
 const retained=await inspect(keep);
 if(retained.ready!==latest)return 0;
 let count=0;
 for(const name of await fs.readdir(root)){
  const stage=path.join(root,name);
  if(stage===keep||!stageName.test(name))continue;
  try{
   const item=await inspect(stage);
   if(item.ready>retained.previous||item.stageIno===retained.stageIno)continue;
   const {stdout}=await exec('/bin/ps',['-axww','-o','comm='],{timeout:5000,maxBuffer:4194304});
   if(!stdout.trim()||stdout.includes(stage+'/'))continue;
   await exec(ls,['-u',item.app],{timeout:10000});
   const again=await inspect(stage);
   if(again.ino!==item.ino||again.stageIno!==item.stageIno||again.ready!==item.ready||
      (await regular(retained.app,true)).ino!==retained.ino)continue;
   await fs.rm(item.app,{recursive:true});
   count++;
   for(const file of ['READY','result.log','install.sh'])await fs.unlink(path.join(stage,file));
   await fs.rmdir(path.join(stage,'mount')).catch(()=>{});
   await fs.rmdir(stage);
  }catch{/* Preserve incomplete, active, inaccessible or unfamiliar backups. */}
 }
 return count;
}
module.exports={cleanup};
