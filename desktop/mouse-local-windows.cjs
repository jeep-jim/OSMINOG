'use strict';
// Only local named pipes. Protect the one-use descriptor for this Windows
// account before writing it to disk. No token in argv, environment or logs.
const {execFile}=require('node:child_process'),path=require('node:path');
const prefix='\\\\.\\pipe\\mouse-';
function protect(bytes,decrypt=false){
 if(process.platform!=='win32'||bytes.length>4096)return Promise.reject(Error('Invalid local descriptor'));
 const exe=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
 const script="$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;"+
  '$b=[Convert]::FromBase64String([Console]::In.ReadToEnd());'+
  '$r=[Security.Cryptography.ProtectedData]::'+(decrypt?'Unprotect':'Protect')+
  '($b,[Text.Encoding]::UTF8.GetBytes("Mouse MCP v1"),[Security.Cryptography.DataProtectionScope]::CurrentUser);'+
  '[Console]::Write([Convert]::ToBase64String($r))';
 return new Promise((resolve,reject)=>{
  const child=execFile(exe,['-NoProfile','-NonInteractive','-Command',script],{timeout:10000,maxBuffer:8192,windowsHide:true},
    (error,out)=>error||!out?reject(Error('Windows local protection unavailable')):resolve(Buffer.from(out,'base64')));
  child.stdin.on('error',()=>reject(Error('Local protection unavailable')));
  child.stdin.end(Buffer.from(bytes).toString('base64'));
 });
}
async function read(file,fs,exact){
 if(!path.isAbsolute(file)||path.basename(file)!=='connect.json'||!/^mm-[a-z0-9]{6}$/i.test(path.basename(path.dirname(file)))||
    !/^[a-z]:\\/i.test(file)||await fs.realpath(file)!==file)throw Error('Invalid local descriptor');
 const info=await fs.lstat(file);
 if(!info.isFile()||info.size>4096)throw Error('Invalid local descriptor');
 const d=JSON.parse((await protect(await fs.readFile(file),true)).toString());
 if(!exact(d,['version','socket','token'])||d.version!==1||typeof d.socket!=='string'||!d.socket.startsWith(prefix)||
    !/^[a-f0-9]{64}$/.test(d.socket.slice(prefix.length))||typeof d.token!=='string'||!/^[a-f0-9]{64}$/.test(d.token))
  throw Error('Invalid local descriptor');
 return d;
}
module.exports={prefix,protect,read};
