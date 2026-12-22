'use strict';
// Separate connector updates live outside the signed Mouse.app. The stable
// bundled launcher keeps the same client configuration and selects a checked
// same-user runtime only if its wire protocol is compatible and version newer.
const fs=require('node:fs/promises'),{constants}=require('node:fs'),path=require('node:path'),os=require('node:os');
const {randomBytes}=require('node:crypto');
const BUNDLED='0.1.0',WIRE=1;
const validVersion=v=>typeof v==='string'&&/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(v);
function newer(a,b){if(!validVersion(a)||!validVersion(b))return false;const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return x[i]>y[i];return false;}
const files=['mouse-connector','mouse_connector.py','README.md','NODE-LICENSE.txt','node','mouse-connector-runtime.cjs','mouse-local-launch.cjs',...['stdio','client','wire','tool-schema','functions','discovery'].map(n=>'mouse-local-'+n+'.cjs')];
async function privateDir(dir,create=false){if(create)await fs.mkdir(dir,{mode:0o700}).catch(e=>{if(e.code!=='EEXIST')throw e;});const s=await fs.lstat(dir);if(!s.isDirectory()||s.isSymbolicLink()||s.uid!==process.getuid()||(s.mode&0o777)!==0o700||await fs.realpath(dir)!==dir)throw Error('Unsafe Mouse Connector directory');return dir;}
async function root(home=os.homedir(),create=false){const dir=path.join(home,'Library','Application Support','Mouse Connector');if(create)await fs.mkdir(path.dirname(dir),{recursive:true});return privateDir(dir,create);}
async function verifyRuntime(dir){await privateDir(dir);const names=await fs.readdir(dir);if(names.length!==files.length||files.some(n=>!names.includes(n)))throw Error('Unexpected connector runtime');for(const n of files){const f=await fs.lstat(path.join(dir,n));if(!f.isFile()||f.isSymbolicLink()||f.uid!==process.getuid()||f.nlink!==1||(f.mode&0o022)!==0||(['node','mouse-connector'].includes(n)&&!(f.mode&0o100)))throw Error('Unsafe connector runtime file');}return dir;}
async function active(home=os.homedir()){
 try{const dir=await root(home),f=await fs.open(path.join(dir,'active-runtime.json'),constants.O_RDONLY|constants.O_NOFOLLOW);
  let record;try{const s=await f.stat();if(!s.isFile()||s.uid!==process.getuid()||(s.mode&0o777)!==0o600||s.nlink!==1||s.size>512)throw Error('Unsafe runtime selection');record=JSON.parse(await f.readFile('utf8'));}finally{await f.close();}
  if(record.wireVersion!==WIRE||!newer(record.version,BUNDLED))return null;
  const runtimes=await privateDir(path.join(dir,'runtimes')),runtime=await verifyRuntime(path.join(runtimes,'v'+record.version));return {dir:runtime,version:record.version};
 }catch{return null;}
}
async function select(dir,version){if(!newer(version,BUNDLED))throw Error('Invalid connector version');const file=path.join(dir,'active-runtime.json'),temp=path.join(dir,'.runtime-'+randomBytes(12).toString('hex'));try{await fs.writeFile(temp,JSON.stringify({version,wireVersion:WIRE}),{flag:'wx',mode:0o600});await fs.rename(temp,file);}finally{await fs.unlink(temp).catch(()=>{});}}
module.exports={BUNDLED,WIRE,files,validVersion,newer,privateDir,root,verifyRuntime,active,select};
