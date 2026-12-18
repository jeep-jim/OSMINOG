'use strict';
const net=require('node:net'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomUUID}=require('node:crypto');
const {tools,versions,instructions,canonical}=require('./tools.cjs');
const instance=randomUUID();
const failure=()=>({isError:true,content:[{type:'text',text:'Open Mouse and enable Home access in window 13. Check the result before repeating any action.'}]});
function call(p){
 return new Promise((resolve,reject)=>{
  const dir=path.join(os.homedir(),'.mouse-local'),id=fs.readFileSync(path.join(dir,'endpoint'),'utf8');
  if(!/^[a-f0-9]{48}$/.test(id)||!canonical(p.name,p.arguments||{}))throw Error();
  const meta=p._meta||{},thread=meta['openai/session']||meta['threadId']||meta['thread_id'];
  if(typeof thread!=='string'||!thread.trim())return resolve({isError:true,content:[{type:'text',text:'Mouse requires a thread identifier. This client did not provide one. Доступ закрыт, клиент не передал идентификатор беседы.'}]});
  const session=JSON.stringify([instance,thread,meta['openai/subject'],meta['openai/organization']]);
  const socket=net.connect(process.platform==='win32'?'\\\\.\\pipe\\mouse-'+id:path.join(dir,id));
  let data='';
  socket.setTimeout(46000,()=>socket.destroy(Error()));
  socket.on('error',reject).on('connect',()=>socket.write(JSON.stringify({name:p.name,arguments:p.arguments,session})+'\n'));
  socket.setEncoding('utf8').on('data',s=>{data+=s;if(data.length>530000)socket.destroy(Error())});
  socket.on('end',()=>{
   try{
    const value=JSON.parse(data),content=[{type:'text',text:value.text}];
    if(p.name==='window_controls'&&!value.failed)content[0].text='[Mouse '+p.arguments.window+' consent='+(value.sessionConsent?'session':'standard')+']\n'+value.text;
    if(value.preview)content.push({...value.preview,type:'image'});
    resolve({content,isError:value.failed});
   }catch(e){reject(e)}
  });
 });
}
require('node:readline').createInterface({input:process.stdin}).on('line',async line=>{
 let m;try{m=JSON.parse(line)}catch{return}
 if(m.id==null)return;
 const out={jsonrpc:'2.0',id:m.id};
 switch(m.method){
  case 'initialize':out.result={protocolVersion:versions.includes(m.params?.protocolVersion)?m.params.protocolVersion:'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'mouse-local',version:'0.1.0'},instructions};break;
  case 'server/discover':out.result={supportedVersions:versions,capabilities:{tools:{}}};break;
  case 'tools/list':out.result={tools:tools.filter(t=>t.name!=='mouse_status')};break;
  case 'ping':out.result={};break;
  case 'tools/call':out.result=await call(m.params).catch(failure);break;
  default:out.error={code:-32601,message:'Method not found'};
 }
 process.stdout.write(JSON.stringify(out)+'\n');
});
