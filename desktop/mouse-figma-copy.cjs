'use strict';
// Figma's Copy as PNG hands an image to the Clipboard API. During one approved
// action, route just that outgoing image to the active Mouse transfer instead.
// No OS clipboard read, persistent permission, background listener or file URL.
const {randomBytes}=require('node:crypto');
const pending=new WeakSet();
const limit=8*1024*1024;
const maxWait=5500;

function arm(key,href,expires,maximum){
 if(window!==top||location.href!==href||Date.now()>=expires)return false;
 const clip=navigator.clipboard;
 if(!clip||typeof clip.write!=='function'||Object.hasOwn(clip,'write'))return false;
 const original=clip.write;
 let finish,started=false,closed=false;
 const result=new Promise(resolve=>{finish=resolve;});
 const onInput=e=>{if(e.isTrusted)release(null);};
 function restore(){
  if(Object.getOwnPropertyDescriptor(clip,'write')?.value===stage)delete clip.write;
 }
 function release(value){
  if(closed)return;
  closed=true;restore();finish(value);
  removeEventListener('pagehide',cancel);
  removeEventListener('pointerdown',onInput,true);removeEventListener('keydown',onInput,true);
 }
 function cancel(){release(null);delete window[key];clearTimeout(timer);}
 async function stage(items){
  if(!started||closed||location.href!==href||Date.now()>=expires||
     !Array.isArray(items)||items.length!==1||!items[0]?.types?.includes('image/png')){
   return Reflect.apply(original,this,[items]);
  }
  restore();
  try{
   const blob=await items[0].getType('image/png');
   if(blob.type!=='image/png'||blob.size<45||blob.size>maximum||closed)throw Error();
   const reader=new FileReader();
   const value=await new Promise((ok,bad)=>{
    reader.onload=()=>ok(reader.result);reader.onabort=reader.onerror=bad;
    reader.readAsDataURL(blob);
   });
   if(location.href!==href||Date.now()>=expires||closed)throw Error();
   release(value);
  }catch{release(null);throw new Error('PNG unavailable');}
 }
 const timer=setTimeout(cancel,Math.max(1,expires-Date.now()));
 Object.defineProperty(window,key,{configurable:true,value:{
  result,cancel,begin(){if(!closed)started=true;}
 }});
 try{
  Object.defineProperty(clip,'write',{configurable:true,writable:true,value:stage});
  addEventListener('pagehide',cancel,{once:true});
  addEventListener('pointerdown',onInput,true);addEventListener('keydown',onInput,true);
  return true;
 }catch{cancel();return false;}
}

function asPNG(value){
 const prefix='data:image/png;base64,';
 if(typeof value!=='string'||!value.startsWith(prefix)||value.length>prefix.length+4*Math.ceil(limit/3))return null;
 const bytes=Buffer.from(value.slice(prefix.length),'base64');
 if(bytes.length<45||bytes.length>limit||bytes.subarray(0,16).toString('hex')!=='89504e470d0a1a0a0000000d49484452'||
   bytes.subarray(-12).toString('hex')!=='0000000049454e44ae426082')return null;
 const w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20);
 return w>0&&h>0&&w<=8192&&h<=8192&&w*h<=16777216?bytes:null;
}

async function copyPNG({wc,valid,click}){
 if(pending.has(wc))return null;
 const frame=wc.mainFrame,href=wc.getURL(),url=new URL(href);
 if(!['https://www.figma.com','https://figma.com'].includes(url.origin)||url.username||url.password||
    !/^\/(design|file|board|slides|draw)\/[^/]+/.test(url.pathname))return null;
 const until=Date.now()+maxWait;
 const same=()=>!wc.isDestroyed()&&frame===wc.mainFrame&&!frame.detached&&wc.getURL()===href&&!wc.isLoadingMainFrame();
 const ok=()=>Date.now()<until&&same()&&valid()===true;
 const key=JSON.stringify('__mouseCopy'+randomBytes(16).toString('hex'));
 const data='window['+key+']';
 pending.add(wc);
 let timer;
 const stop=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),maxWait+100);});
 const run=code=>Promise.race([frame.executeJavaScript(code,false),stop]);
 try{
  if(!ok())return null;
  const js='('+arm.toString()+')('+key+','+JSON.stringify(href)+','+until+','+limit+')';
  if(await run(js)!==true||!ok())return null;
  if(await run('!!('+data+'?.begin(),'+data+')')!==true||!ok())return null;
  if(await click()!==true||!ok())return null;
  const answer=await run(data+'?.result');
  return ok()?asPNG(answer):null;
 }catch{return null;}
 finally{
  try{if(same())await run(data+'?.cancel()');}catch{}
  clearTimeout(timer);pending.delete(wc);
 }
}
module.exports={copyPNG};
