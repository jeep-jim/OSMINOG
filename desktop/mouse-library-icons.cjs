'use strict';
const {webURL}=require('./mouse-library.cjs');
const {faviconData}=require('./mouse/favicon.js');
const fs=require('node:fs/promises');
const {IMAGE,MAX_IMAGE,readBounded}=require('./mouse-capture-archive.cjs');
function iconURL(value){
 if(typeof value!=='string'||value.length>175000)return '';
 if(/^data:image\/(png|jpeg|x-icon|vnd.microsoft.icon|svg\+xml);base64,[a-zA-Z0-9+/=]+$/.test(value))return value;
 return webURL(value);
}
function createIcons({app,browser,library,nativeImage,platform=process.platform,decodeImage}){
 const cache=new Map(),waiting=[];let active=0;
 function drain(){while(active<4&&waiting.length){active++;const {job,resolve}=waiting.shift();Promise.resolve().then(job).catch(()=> '').then(resolve).finally(()=>{active--;drain()});}}
 function queued(job){return new Promise(resolve=>{waiting.push({job,resolve});drain()});}
 function cached(key,job,retry=false){const old=cache.get(key);if(old&&(!old.settled||!retry&&Date.now()-old.at<300000))return old.promise;if(cache.size>=256)cache.delete(cache.keys().next().value);const promise=queued(job),entry={at:Date.now(),promise,settled:false};cache.set(key,entry);promise.then(()=>{entry.settled=true;});return promise;}
 async function fetchIcon(url,edge){
  const data=/^data:([^;]+);base64,(.+)$/.exec(url);
  if(data)return faviconData(Buffer.from(data[2],'base64'),data[1],nativeImage,edge);
  const response=await browser.session.fetch(url,{credentials:'omit',signal:AbortSignal.timeout(3500)});
  if(!response.ok||Number(response.headers.get('content-length'))>131072)return '';
  const reader=response.body.getReader(),chunks=[];let size=0;
  try{for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>131072)return '';chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
  return faviconData(Buffer.concat(chunks),response.headers.get('content-type'),nativeImage,edge);
 }
 async function site(value,retry=false,edge=20){
  const url=webURL(value);if(!url)return '';
  const entries=[...(library.data.bookmarks||[]),...(library.data.history||[])];
  const row=entries.find(x=>x.url===url);if(!row&&(edge!==96||!require('./mouse/recommendation-cache.cjs').isBuiltin(url)))return '';
  const origin=new URL(url).origin;
  const known=iconURL(row?.favicon)||iconURL(entries.find(x=>{try{return x.favicon&&new URL(x.url).origin===origin}catch{return false}})?.favicon);
  const fallback=new URL('/favicon.ico',url).href;
  return cached('site:'+edge+':'+(known||fallback),async()=>{
   let best=known?await fetchIcon(known,edge).catch(()=>''):'';
   if(edge!==96)return best||(known!==fallback?await fetchIcon(fallback,edge):'');
   const score=src=>{
    if(!src)return 0;
    if(src.startsWith('data:image/svg+xml;'))return 96;
    const bytes=Buffer.from(src.split(',')[1]||'','base64');
    if(src.startsWith('data:image/x-icon;')){
     let max=0;
     for(let i=6;i+16<=bytes.length&&i<6+16*bytes.readUInt16LE(4);i+=16)max=Math.max(max,bytes[i]||256);
     return max;
    }
    return nativeImage.createFromBuffer(bytes).getSize().width;
   };
   for(const candidate of [origin+'/apple-touch-icon.png',fallback]){
    if(score(best)>=68)break;
    if(candidate===known||!url.startsWith('https:')&&best)continue;
    const other=await fetchIcon(candidate,96).catch(()=>'');
    if(score(other)>score(best))best=other;
   }
   return best;
  },retry);
 }
 async function provider(id,retry=false){
  // The renderer selects a known provider ID, never a caller-supplied URL.
  const engine=require('./mouse-search.cjs').ENGINES.find(row=>row.id===id);
  if(!engine)return '';
  return cached('provider:'+engine.id,()=>fetchIcon(new URL('/favicon.ico',engine.home).href),retry);
 }
 async function download(id){
  const row=(library.data.downloads||[]).find(x=>x.id===id);
  if(!row||row.state!=='completed'||!row.path||typeof app.getFileIcon!=='function')return '';
  return cached('file:'+row.id+':'+row.path,async()=>{const stat=await fs.stat(row.path).catch(()=>null);if(!stat?.isFile())return '';const icon=await app.getFileIcon(row.path,{size:'normal'});return icon.isEmpty()?'':icon.toDataURL();});
 }
 async function preview(id){
  const row=(library.data.downloads||[]).find(x=>x.id===id);
  if(!row||row.state!=='completed'||!row.path||!(platform==='darwin'?/\.(png|jpe?g|webp|gif|bmp|tiff?|heic|heif|avif)$/i:IMAGE).test(row.filename||row.path))return '';
  const file=row.path,stat=await fs.lstat(file).catch(()=>null);if(!stat?.isFile()||stat.isSymbolicLink()||stat.size<=0||stat.size>MAX_IMAGE)return '';
  return cached('preview:'+JSON.stringify([row.id,file,stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs]),async()=>{
   if(platform==='darwin'){
    // Keep the source ratio and EXIF orientation. A fixed OS-thumbnail size can
    // already have distorted the bitmap before CSS object-fit receives it.
    const decode=decodeImage||require('./mouse-native-menu.node').decodeImage;
    const bytes=await readBounded(file,MAX_IMAGE),result=decode(bytes,{maxWidth:480,maxHeight:320});
    const after=await fs.lstat(file).catch(()=>null);if(!after?.isFile()||after.isSymbolicLink()||after.size!==stat.size||after.mtimeMs!==stat.mtimeMs||after.ctimeMs!==stat.ctimeMs||after.dev!==stat.dev||after.ino!==stat.ino)return '';
    if(!result||!Buffer.isBuffer(result.png)||!result.png.length||result.png.length>2*1024*1024||!Number.isInteger(result.width)||!Number.isInteger(result.height)||result.width<1||result.height<1||result.width>480||result.height>320)return '';
    return 'data:image/png;base64,'+result.png.toString('base64');
   }
   // Electron exposes OS thumbnail generation on macOS/Windows only. Linux
   // decodes the same allowlisted, bounded, no-follow file bytes locally.
   const image=typeof nativeImage.createThumbnailFromPath==='function'
    ?await nativeImage.createThumbnailFromPath(file,{width:480,height:320})
    :nativeImage.createFromBuffer(await readBounded(file,MAX_IMAGE));
   if(image.isEmpty())return '';
   const after=await fs.lstat(file).catch(()=>null);if(!after?.isFile()||after.isSymbolicLink()||after.size!==stat.size||after.mtimeMs!==stat.mtimeMs||after.ctimeMs!==stat.ctimeMs||after.dev!==stat.dev||after.ino!==stat.ino)return '';
   const s=image.getSize();if(!Number.isFinite(s.width)||!Number.isFinite(s.height)||s.width<=0||s.height<=0||s.width*s.height>40000000)return '';
   const scale=Math.min(1,480/s.width,320/s.height);return image.resize({width:Math.max(1,Math.round(s.width*scale)),height:Math.max(1,Math.round(s.height*scale))}).toDataURL();
  });
 }
 return{site,provider,download,preview};
}
module.exports={createIcons,iconURL};

