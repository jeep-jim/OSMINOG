'use strict';
// Image bytes stay local. SVG is returned only to an <img>, never injected as
// markup, and formats missing from Chromium must pass the native buffer decoder.
const MIME=Object.freeze({'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.bmp':'image/bmp','.svg':'image/svg+xml','.avif':'image/avif','.tif':'image/tiff','.tiff':'image/tiff','.heic':'image/heic','.heif':'image/heif'});
const MAX_PIXELS=40000000,MAX_EDGE=16384,MAX_BYTES=32*1024*1024;
function dimensions(width,height){if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>MAX_EDGE||height>MAX_EDGE||width*height>MAX_PIXELS)throw Error('Изображение слишком большое: максимум 40 млн пикселей и 16384 по стороне');return{width,height};}
function jpegSize(bytes){
 for(let offset=2;offset+4<=bytes.length;){
  if(bytes[offset]!==255)break;while(bytes[offset]===255)offset++;const marker=bytes[offset++];
  if(marker===217||marker===218)break;if(marker===1||marker>=208&&marker<=215)continue;
  if(offset+2>bytes.length)break;const size=bytes.readUInt16BE(offset);if(size<2||offset+size>bytes.length)break;
  if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)&&size>=7)return dimensions(bytes.readUInt16BE(offset+5),bytes.readUInt16BE(offset+3));offset+=size;
 }
 return{};
}
function prepare(bytes,extension,decodeImage){
 const mime=MIME[extension];if(!mime||!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX_BYTES)throw Error('Не удалось прочитать изображение');
 let size={},valid=false;const format=extension.slice(1).toUpperCase();
 if(mime==='image/png'){valid=bytes.length>=24&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));if(valid)size=dimensions(bytes.readUInt32BE(16),bytes.readUInt32BE(20));}
 else if(mime==='image/jpeg'){valid=bytes[0]===255&&bytes[1]===216&&bytes[2]===255;if(valid)size=jpegSize(bytes);}
 else if(mime==='image/gif'){valid=bytes.length>=10&&/^GIF8[79]a$/.test(bytes.toString('ascii',0,6));if(valid)size=dimensions(bytes.readUInt16LE(6),bytes.readUInt16LE(8));}
 else if(mime==='image/webp')valid=bytes.length>=16&&bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
 else if(mime==='image/bmp'){valid=bytes.length>=26&&bytes.toString('ascii',0,2)==='BM';if(valid&&bytes.readUInt32LE(14)>=40)size=dimensions(bytes.readInt32LE(18),Math.abs(bytes.readInt32LE(22)));}
 else if(mime==='image/avif')valid=bytes.length>=16&&bytes.toString('ascii',4,8)==='ftyp'&&/avif|avis/.test(bytes.toString('ascii',8,Math.min(bytes.length,64)));
 else if(mime==='image/svg+xml'){
  const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes).replace(/^\uFEFF/,'');
  // External entities are unnecessary for an image and must not reach a parser.
  valid=!/<!DOCTYPE|<!ENTITY/i.test(text)&&/^\s*(?:<\?xml\b[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg(?=[\s/>])/i.test(text);
 }else{
  let image;try{image=decodeImage?.(bytes,{maxWidth:MAX_EDGE,maxHeight:MAX_EDGE});}catch{}
  if(!image||!Buffer.isBuffer(image.png))throw Error('Просмотр '+format+' недоступен: системный декодер не прочитал файл. Откройте копию в PNG или JPEG');
  size=dimensions(image.width,image.height);const converted=image.png;if(!converted.length||converted.length>MAX_BYTES)throw Error('Изображение после декодирования превышает 32 МБ');
  return{mime:'image/png',format,...size,converted};
 }
 if(!valid)throw Error('Содержимое изображения не совпадает с расширением файла');
 return{mime,format,...size};
}
async function prepareAsync(bytes,extension,decodeImage){
 if(!['.tif','.tiff','.heic','.heif'].includes(extension))return prepare(bytes,extension,decodeImage);
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX_BYTES)throw Error('Не удалось прочитать изображение');
 let decoded;try{decoded=await decodeImage?.(bytes,{maxWidth:MAX_EDGE,maxHeight:MAX_EDGE});}catch{}
 return prepare(bytes,extension,()=>decoded);
}
module.exports={MIME,MAX_PIXELS,MAX_EDGE,prepare,prepareAsync,dimensions};
