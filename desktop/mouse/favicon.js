'use strict';
// SVG stays an inert <img> data URI, never markup in the privileged document.
function faviconData(bytes,type,nativeImage,edge=20){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>131072)return '';
 const img=nativeImage.createFromBuffer(bytes),size=img.getSize();
 if(!img.isEmpty()&&size.width<=1024&&size.height<=1024){
  if(edge===96){
   const side=Math.max(size.width,size.height);
   return (side<=96?img:img.resize({width:Math.max(1,Math.round(size.width*96/side)),height:Math.max(1,Math.round(size.height*96/side)),quality:'best'})).toDataURL();
  }
  return img.resize({width:20,height:20}).toDataURL();
 }
 if(bytes.length>=6&&bytes.subarray(0,4).toString('hex')==='00000100')return 'data:image/x-icon;base64,'+bytes.toString('base64');
 const text=bytes.toString('utf8');
 if((String(type).includes('svg')||/^\s*(<\?xml[^>]*>\s*)?<svg\b/i.test(text))&&/<svg\b/i.test(text)&&!/<(?:script|foreignObject|iframe|image|use|style)\b|<!DOCTYPE|<!ENTITY|\bon[a-z]+\s*=|\bhref\s*=|url\s*\(|@import/i.test(text))return 'data:image/svg+xml;base64,'+bytes.toString('base64');
 return '';
}
module.exports={faviconData};

