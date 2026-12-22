'use strict';
// The fixed location contains only the path to the one-shot descriptor, never
// the token. It is not an authority: connectLocal still verifies and consumes
// the private descriptor and Mouse still requires native pairing.
const fs=require('node:fs/promises'),{constants}=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomBytes}=require('node:crypto');
const location=home=>path.join(home,'Library','Application Support','Mouse Connector');
const descriptorOK=p=>typeof p==='string'&&path.isAbsolute(p)&&path.normalize(p)===p&&path.basename(p)==='connect.json'&&Buffer.byteLength(p)<=1024;
async function directory(home,create){
 const dir=location(home);
 if(create){await fs.mkdir(path.dirname(dir),{recursive:true});await fs.mkdir(dir,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});}
 const s=await fs.lstat(dir);
 if(!s.isDirectory()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o777)!==0o700||await fs.realpath(dir)!==dir)throw Error('Unsafe Mouse Connector setup');
 return dir;
}
async function publishDescriptor(descriptor,{home=os.homedir()}={}){
 if(!descriptorOK(descriptor))throw Error('Invalid Mouse Connector setup');
 const dir=await directory(home,true),tmp=path.join(dir,'.'+randomBytes(16).toString('hex'));
 try{await fs.writeFile(tmp,JSON.stringify({version:1,descriptor}),{flag:'wx',mode:0o600});await fs.rename(tmp,path.join(dir,'active.json'));}
 finally{await fs.unlink(tmp).catch(()=>{});}
}
async function discoverDescriptor({home=os.homedir()}={}){
 const dir=await directory(home,false);
 const f=await fs.open(path.join(dir,'active.json'),constants.O_RDONLY|constants.O_NOFOLLOW);
 try{
  const s=await f.stat();if(!s.isFile()||s.uid!==process.getuid()||(s.mode&0o777)!==0o600||s.nlink!==1||s.size>4096)throw Error('Unsafe Mouse Connector setup');
  const raw=Buffer.alloc(4097),{bytesRead}=await f.read(raw,0,raw.length,0);
  if(bytesRead>4096)throw Error('Unsafe Mouse Connector setup');
  const data=JSON.parse(raw.subarray(0,bytesRead).toString('utf8'));
  if(!data||Object.keys(data).length!==2||data.version!==1||!descriptorOK(data.descriptor))throw Error('Invalid Mouse Connector setup');
  return data.descriptor;
 }finally{await f.close();}
}
module.exports={publishDescriptor,discoverDescriptor};
