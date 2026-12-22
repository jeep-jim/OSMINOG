'use strict';
// Provider-neutral function-call facade for local hosts without MCP.
// No fetch, credentials, HTML injection, model API or paid fallback.
// Only a structured function call emitted by the selected model host is
// accepted; plain model/page text is never parsed as a command.
const {connectLocal}=require('./mouse-local-client.cjs');
const {listLocalTools}=require('./mouse-local-tool-schema.cjs');
const unavailable=()=>({isError:true,content:[{type:'text',text:'Mouse local access is unavailable. Enable a new local connection in Mouse.'}]});
const names=new Set(listLocalTools().map(t=>t.name));
function listFunctions(){
 return listLocalTools().map(t=>({type:'function',function:{name:t.name,description:t.description,parameters:t.inputSchema}}));
}
function parseCall(call,format){
 // Ollama uses object arguments; OpenAI-compatible APIs use JSON strings.
 // No implicit parsing of prose, markdown, links, or arbitrary objects.
 if(!call||typeof call!=='object'||Array.isArray(call)||call.type!==undefined&&call.type!=='function'||
    !call.function||typeof call.function!=='object'||!names.has(call.function.name))return null;
 const raw=call.function.arguments;
 let args;
 if(format==='json-string'){
  if(typeof raw!=='string'||Buffer.byteLength(raw)>96000)return null;
  try{args=JSON.parse(raw);}catch{return null;}
 }else if(format==='object'){args=raw;}
 else return null;
 if(!args||typeof args!=='object'||Array.isArray(args))return null;
 const t=listLocalTools().find(x=>x.name===call.function.name),schema=t.inputSchema;
 if(schema.required.some(k=>!Object.hasOwn(args,k)))return null;
 for(const key of Object.keys(args)){
  const p=Object.hasOwn(schema.properties,key)?schema.properties[key]:null,v=args[key];
  if(!p||typeof v!=='string'||p.pattern&&!new RegExp(p.pattern).test(v)||
     p.enum&&!p.enum.includes(v)||p.minLength!==undefined&&v.length<p.minLength||
     p.maxLength!==undefined&&v.length>p.maxLength)return null;
 }
 return {name:call.function.name,args:structuredClone(args)};
}
function createFunctionBridge({descriptor,signal,connect=connectLocal}={}){
 let closed=false,attempted=false,busy=false,client;
 function close(){if(closed)return;closed=true;signal?.removeEventListener('abort',close);client?.close();}
 signal?.addEventListener('abort',close,{once:true});if(signal?.aborted)close();
 async function invoke(call,format){
  const parsed=parseCall(call,format);
  if(closed||busy||!parsed)return unavailable();
  busy=true;
  try{
   if(!client){
    if(attempted||parsed.name!=='connect_mouse')return unavailable();
    attempted=true;
    const conn=await connect(descriptor);
    if(closed){conn.close();return unavailable();}
    client=conn;
   }
   const result=await client.call(parsed.name,parsed.args);
   return closed?unavailable():result;
  }catch{close();return unavailable();}
  finally{busy=false;}
 }
 return Object.freeze({list:listFunctions,invoke,close});
}
module.exports={createFunctionBridge,listFunctions};
