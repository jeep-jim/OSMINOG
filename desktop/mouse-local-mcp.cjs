'use strict';
// Provider-neutral MCP tool adapter. The trusted Mouse shell must supply
// a provider-specific, explicitly opened native grant; no network listener
// or browser credentials are created here. The caller can't provide a binding.
const {randomBytes}=require('node:crypto');
const {safePreview}=require('./mouse-home-transport.cjs');
const {listLocalTools}=require('./mouse-local-tool-schema.cjs');
const tools=listLocalTools();
const invalid=()=>({isError:true,content:[{type:'text',text:'Mouse access is unavailable or the request is invalid. Check the selected local connection in Mouse.'}]});
function validArgs(args,schema){
 if(!args||typeof args!=='object'||Array.isArray(args))return false;
 if(schema.required.some(k=>!Object.hasOwn(args,k)))return false;
 return Object.keys(args).every(k=>{
  if(!Object.hasOwn(schema.properties,k))return false;
  const field=schema.properties[k],value=args[k];
  return typeof value==='string'&&(!field.pattern||new RegExp(field.pattern).test(value))&&
   (field.minLength===undefined||value.length>=field.minLength)&&
   (field.maxLength===undefined||value.length<=field.maxLength)&&(!field.enum||field.enum.includes(value));
 });
}
function createLocalTools({getGrant,signal}={}){
 if(typeof getGrant!=='function')throw new TypeError('A trusted native grant resolver is required');
 // Unique to one provider transport. Never expose this identity as tool data.
 const binding=randomBytes(32).toString('base64');
 let closed=false,busy=false;
 const close=()=>{closed=true;};
 const list=listLocalTools;
 async function call(name,args={}){
  const spec=tools.find(x=>x.name===name);
  if(closed||busy||signal?.aborted||!spec||!validArgs(args,spec.inputSchema))return invalid();
  busy=true;
  try{
   const grant=getGrant();
   if(!grant||grant.usable()!==true)return invalid();
   const reply=await grant.run({name,args:structuredClone(args),binding},signal);
   // Revalidate after asynchronous DOM/capture and refuse an old grant or
   // unbounded/invalid preview. No private receipt fields leave the process.
   if(closed||signal?.aborted||getGrant()!==grant||!grant.usable()||
      typeof reply?.text!=='string'||reply.text.length>26000||typeof reply.failed!=='boolean'||
      (reply.eligible&&reply.eligible()!==true))return invalid();
   const content=[{type:'text',text:reply.text}];
   if(name==='visual_context'&&!reply.failed&&!Object.hasOwn(reply,'preview'))return invalid();
   if(Object.hasOwn(reply,'preview')){
    if(reply.failed||(name!=='visual_context'&&(name!=='act_on_window'||args.action!=='click'))||typeof reply.eligible!=='function')return invalid();
    const preview=safePreview(reply.preview);
    if(!preview)return invalid();
    content.push({type:'image',mimeType:preview.mimeType,data:preview.data});
   }
   return {isError:reply.failed,content};
  }catch{return invalid();}
  finally{busy=false;}
 }
 return Object.freeze({list,call,close});
}
module.exports={createLocalTools};
