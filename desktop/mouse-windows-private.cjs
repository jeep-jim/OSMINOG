'use strict';
// Never treat chmod(0600) as a Windows ACL. The native checks bind the actual fd
// to its non-reparse, single-link path and use the calling Windows account.
const fs=require('node:fs/promises'),path=require('node:path');
let native;
function adapter(){
 if(process.platform!=='win32')throw Error('Windows private storage is unavailable');
 native||=require('./mouse-platform.node');
 if(typeof native.privateFile!=='function'||typeof native.privateDirectory!=='function')throw Error('Windows private storage is unavailable');
 return native;
}
async function ancestors(file,files=fs){
 const parent=path.dirname(file),root=path.parse(parent).root;let current=root;
 for(const component of parent.slice(root.length).split(path.sep).filter(Boolean)){
  current=path.join(current,component);const stat=await files.lstat(current);
  if(!stat.isDirectory()||stat.isSymbolicLink())throw Error('Private directory is not an ordinary directory');
 }
}
async function file(handle,name,{protect=false,files=fs}={}){
 await ancestors(name,files);const stat=await files.lstat(name);
 if(!stat.isFile()||stat.isSymbolicLink()||stat.nlink!==1)throw Error('Private file is not an ordinary single-link file');
 return adapter().privateFile(handle.fd,name,protect);
}
async function directory(name,{protect=false,files=fs}={}){
 await ancestors(path.join(name,'.private-check'),files);
 return adapter().privateDirectory(name,protect);
}
module.exports={file,directory};
