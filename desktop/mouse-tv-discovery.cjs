'use strict';
const {privateIPv4,need} = require('./mouse-tv-wire.cjs');
const SERVICE='_mousetv._tcp.local';
const dnsName=value=>typeof value==='string'&&value.length<=253?value.toLowerCase().replace(/\.$/,''):'';
function parseTXT(buffers){
  need(Array.isArray(buffers)&&buffers.length<=12);const value={};let total=0;
  for(const bytes of buffers){need(Buffer.isBuffer(bytes)&&bytes.length<=255);total+=bytes.length;need(total<=1024);const line=bytes.toString('utf8'),at=line.indexOf('=');if(at<1)continue;const key=line.slice(0,at);need(!Object.hasOwn(value,key));Object.defineProperty(value,key,{value:line.slice(at+1),enumerable:true});}
  return value;
}
function resolveTV(deviceId,{createMDNS=()=>require('multicast-dns')(),signal,timeout=5000}={}){
  need(typeof deviceId==='string'&&/^[a-zA-Z0-9._:-]{1,128}$/.test(deviceId));
  return new Promise((resolve,reject)=>{
    let mdns,timer,poll,done=false;const services=new Map(),hosts=new Map(),queried=new Set();
    const finish=(error,value)=>{if(done)return;done=true;clearTimeout(timer);clearInterval(poll);signal?.removeEventListener('abort',abort);if(mdns){mdns.removeListener('response',response);mdns.destroy();}error?reject(Object.assign(Error(error),{code:error})):resolve(value);};
    const abort=()=>finish('cancelled');
    const query=questions=>{try{mdns.query(questions);}catch{finish('discovery-unavailable');}};
    const response=packet=>{
      if(done)return;
      try{
        const records=[...(packet.answers||[]),...(packet.additionals||[])];need(records.length<=128);
        for(const record of records){
          const name=dnsName(record.name);if(!name||!Number.isFinite(record.ttl)||record.ttl<=0)continue;
          if(record.type==='PTR'&&name===SERVICE){const target=dnsName(record.data);if(!target.endsWith('.'+SERVICE)||services.size>=32&&!services.has(target))continue;if(!services.has(target))services.set(target,{});}
          else if((record.type==='SRV'||record.type==='TXT')&&name.endsWith('.'+SERVICE)){
            if(services.size>=32&&!services.has(name))continue;const item=services.get(name)||{};
            if(record.type==='TXT')item.txt=parseTXT(record.data);
            else if(record.data&&Number.isInteger(record.data.port)&&record.data.port>0&&record.data.port<=65535){const target=dnsName(record.data.target);if(target.endsWith('.local'))item.srv={host:target,port:record.data.port};}
            services.set(name,item);
          }else if(record.type==='A'&&name.endsWith('.local')){
            if(privateIPv4(record.data)&&hosts.size<64)hosts.set(name,record.data);else hosts.delete(name);
          }
        }
        for(const [name,item]of services){
          if(!item.txt||!item.srv){if(!queried.has(name)){queried.add(name);query([{name,type:'SRV'},{name,type:'TXT'}]);}continue;}
          if(item.txt.v!=='1'||item.txt.id!==deviceId)continue;
          const host=hosts.get(item.srv.host);if(host)return finish(null,{host,port:item.srv.port});
          if(!queried.has(item.srv.host)){queried.add(item.srv.host);query([{name:item.srv.host,type:'A'}]);}
        }
      }catch{/* Malformed or unrelated local advertisements never establish trust. */}
    };
    if(signal?.aborted)return abort();
    signal?.addEventListener('abort',abort,{once:true});
    try{mdns=createMDNS();mdns.on('error',()=>finish('discovery-unavailable'));mdns.on('response',response);timer=setTimeout(()=>finish('tv-not-found'),timeout);poll=setInterval(()=>query([{name:SERVICE,type:'PTR'}]),1500);query([{name:SERVICE,type:'PTR'}]);}
    catch{finish('discovery-unavailable');}
  });
}
module.exports={resolveTV,parseTXT,SERVICE};
