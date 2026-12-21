'use strict';
const path=require('node:path');
let worker,expiry,queue=Promise.resolve();
function release(){
 clearTimeout(expiry);
 const old=worker;worker=null;
 if(old)void old.then(w=>w.terminate()).catch(()=>{});
}
async function recognize(png){
 clearTimeout(expiry);
 const root=path.join(require('electron').app.isPackaged?process.resourcesPath:__dirname,'ocr-runtime');
 const {createWorker}=require(path.join(root,'node_modules','tesseract.js'));
 let timer;
 try{
  worker??=createWorker('rus+eng',1,{langPath:root,cacheMethod:'none',errorHandler:()=>{}});
  const task=worker.then(w=>w.recognize(png,{},{blocks:true,text:true}));
  const {data}=await Promise.race([task,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('OCR timeout')),15000)})]);
  const width=png.readUInt32BE(16),height=png.readUInt32BE(20),out=[];
  for(const block of data.blocks||[])for(const par of block.paragraphs)for(const line of par.lines)for(const word of line.words){
   const {x0,y0,x1,y1}=word.bbox;
   if(word.text&&out.length<1500)out.push([word.text,x0/width,y0/height,(x1-x0)/width,(y1-y0)/height]);
  }
  return out;
 }catch(e){release();throw e}
 finally{clearTimeout(timer);expiry=setTimeout(release,20000);expiry.unref()}
}
exports.read=png=>{const job=queue.then(()=>recognize(png));queue=job.catch(()=>{});return job};
exports.release=release;
