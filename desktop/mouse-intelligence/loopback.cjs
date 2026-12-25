'use strict';
// Only a trusted main-process configuration may select a local runtime.
// This adapter never reaches any cloud endpoint or follows redirects.
const http=require('node:http');
const MAX_REQUEST=8*1024*1024,MAX_REPLY=512*1024;
function localModel({port,model,apiKey}){
 if(!Number.isSafeInteger(port)||port<1024||port>65535||typeof model!=='string'||!model||model.length>200||typeof apiKey!=='string'||apiKey.length<32||apiKey.length>256)throw Error('Invalid private runtime configuration');
 return Object.freeze({complete(messages,{signal}={}){
  const body=Buffer.from(JSON.stringify({model,messages,stream:false,temperature:0.1,max_tokens:2048,response_format:{type:'json_object'}}));
  if(body.length>MAX_REQUEST)throw Error('Local context limit');
  return new Promise((resolve,reject)=>{
   const req=http.request({host:'127.0.0.1',port,path:'/v1/chat/completions',method:'POST',signal,
    headers:{'Content-Type':'application/json','Content-Length':body.length,Authorization:'Bearer '+apiKey}},res=>{
    if(res.statusCode!==200){res.resume();reject(Error('Local runtime unavailable'));return;}
    let bytes=0,chunks=[];
    res.on('data',chunk=>{bytes+=chunk.length;if(bytes>MAX_REPLY){res.destroy(Error('Local response limit'));return;}chunks.push(chunk);});
    res.on('error',reject);
    res.on('end',()=>{try{
     const value=JSON.parse(Buffer.concat(chunks).toString('utf8')).choices?.[0]?.message?.content;
     if(typeof value!=='string')throw Error('No local answer');resolve(value);
    }catch{reject(Error('Invalid local answer'));}});
   });
   req.on('error',reject);req.setTimeout(45000,()=>req.destroy(Error('Local model timeout')));req.end(body);
  });
 }});
}
module.exports={localModel};
