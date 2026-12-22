'use strict';
// Bounded newline-delimited JSON for the local IPC only, not an internet API.
// A malformed/oversized frame closes the channel instead of retrying a write.
function lineReader(stream,limit,onValue,onFault){
 let pending=Buffer.alloc(0),closed=false;
 function fault(){if(closed)return;closed=true;pending=Buffer.alloc(0);onFault();}
 function data(raw){
  if(closed)return;
  const chunk=Buffer.isBuffer(raw)?raw:Buffer.from(raw);
  let start=0;
  while(start<chunk.length&&!closed){
   const end=chunk.indexOf(10,start),stop=end<0?chunk.length:end;
   const part=chunk.subarray(start,stop);
   if(pending.length+part.length>limit){fault();return;}
   pending=Buffer.concat([pending,part]);
   if(end<0)return;
   let value;
   try{value=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(pending));}
   catch{fault();return;}
   pending=Buffer.alloc(0);
   onValue(value);
   start=end+1;
  }
 }
 stream.on('data',data);
 return ()=>{closed=true;pending=Buffer.alloc(0);stream.removeListener('data',data);};
}
function exact(value,keys){
 return value!==null&&typeof value==='object'&&!Array.isArray(value)&&
   Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
}
function send(stream,value,limit){
 if(stream.destroyed||!stream.writable)return false;
 const data=Buffer.from(JSON.stringify(value)+'\n');
 if(data.length>limit)return false;
 stream.write(data);return true;
}
module.exports={lineReader,exact,send,REQUEST_MAX:96000,REPLY_MAX:400000};
