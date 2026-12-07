'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),crypto=require('node:crypto');
const {decodeHeif,heifBytes}=require('./mouse-heif-decode.cjs'),{createDecoder}=require('./mouse-windows-image-codec.cjs');
const portrait=()=>fs.readFileSync(path.join(__dirname,'../tools/fixtures/mouse664-windows-images/portrait.heic'));
function pngParts(png){
 assert.deepEqual(png.subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]));const parts={};let position=8;
 while(position<png.length){const n=png.readUInt32BE(position),type=png.toString('ascii',position+4,position+8);assert.ok(position+n+12<=png.length);const data=png.subarray(position+8,position+8+n);let crc=0xffffffff;for(const b of png.subarray(position+4,position+8+n)){crc^=b;for(let i=0;i<8;i++)crc=(crc&1)?0xedb88320^(crc>>>1):crc>>>1;}assert.equal((crc^0xffffffff)>>>0,png.readUInt32BE(position+8+n));assert.equal(parts[type],undefined);parts[type]=data;position+=n+12;}
 assert.equal(position,png.length);assert.ok(parts.IEND);return parts;
}
test('bundled HEIF decoder reads the owned primary image with bounded RGBA and sRGB PNG',()=>{
 const bytes=portrait(),hash=crypto.createHash('sha256').update(bytes).digest('hex'),image=decodeHeif(bytes),parts=pngParts(image.png);
 assert.equal(image.width,1080);assert.equal(image.height,1920);assert.equal(image.orientation,1);assert.equal(image.colorProfile,'srgb');assert.deepEqual(parts.sRGB,Buffer.from([0]));assert.equal(parts.iCCP,undefined);
 assert.equal(parts.IHDR.readUInt32BE(0),1080);assert.equal(parts.IHDR.readUInt32BE(4),1920);assert.equal(parts.IHDR[8],8);assert.equal(parts.IHDR[9],6);
 const pixels=zlib.inflateSync(parts.IDAT,{maxOutputLength:1920*(1080*4+1)});assert.equal(pixels.length,1920*(1080*4+1));for(const y of [0,500,1919]){assert.equal(pixels[y*(1080*4+1)],0);for(const x of [0,550,1079])assert.equal(pixels[y*(1080*4+1)+1+x*4+3],255);}
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),hash);
});
test('invalid containers and oversized encoded image bounds fail before returning pixels',()=>{
 for(const bytes of [null,'a.heic',Buffer.alloc(0),Buffer.alloc(32*1024*1024+1),Buffer.from('not an image'),portrait().subarray(0,80)])assert.throws(()=>decodeHeif(bytes));
 for(const width of [16385,0]){const bytes=portrait();let offset=0,count=0;while((offset=bytes.indexOf(Buffer.from('ispe'),offset))>=0){bytes.writeUInt32BE(width,offset+8);offset+=4;count++;}assert.ok(count>0);assert.throws(()=>decodeHeif(bytes));}
 const bytes=portrait();bytes.writeUInt32BE(0x7fffffff,0);assert.equal(heifBytes(bytes),false);
});
test('Windows adapter keeps native success and failures, validates bounds before native work',async()=>{
 const result={png:Buffer.from('native'),width:3,height:2};let calls=0;const decode=createDecoder(()=>{calls++;return result;});assert.equal(await decode(Buffer.from('png')),result);
 for(const bounds of [null,1,'1',[],{maxWidth:0},{maxHeight:16385},{maxWidth:1.5}])await assert.rejects(decode(Buffer.from('png'),bounds));assert.equal(calls,1);
 const failure=Error('native failed'),bad=createDecoder(()=>{throw failure;});await assert.rejects(bad(Buffer.from('not heif')),error=>error===failure);
});
test('actual worker fallback leaves the event loop responsive and sends profiled pixels back through native conversion',async()=>{
 const source=portrait(),before=Buffer.from(source);let calls=0,ticks=0;
 const timer=setInterval(()=>ticks++,1);const decode=createDecoder((bytes,bounds)=>{calls++;assert.deepEqual(bounds,{maxWidth:320,maxHeight:320});if(heifBytes(bytes))throw Error('No system HEIC codec');const parts=pngParts(bytes);assert.deepEqual(parts.sRGB,Buffer.from([0]));return{png:Buffer.from(bytes),width:180,height:320,sourceWidth:1080,sourceHeight:1920,orientation:1};});
 try{const result=await decode(source,{maxWidth:320,maxHeight:320});assert.equal(calls,2);assert.equal(result.width,180);assert.equal(result.height,320);assert.equal(result.decoder,'libheif-1.23.7');assert.ok(ticks>0);assert.deepEqual(source,before);}finally{clearInterval(timer);}
});
test('async document preparation retains decoded bytes and propagates unavailable decodes',async()=>{
 const images=require('./mouse-document-images.cjs'),decoded=decodeHeif(portrait());const result=await images.prepareAsync(portrait(),'.heic',async()=>decoded);assert.equal(result.mime,'image/png');assert.equal(result.width,1080);assert.equal(result.height,1920);assert.equal(result.converted,decoded.png);
 await assert.rejects(images.prepareAsync(portrait(),'.heic',async()=>{throw Error('failure');}));
});
test('P3 NCLX becomes an ICC profile and embedded source ICC is preserved byte for byte',()=>{
 const fixtures=require('./mouse-heif-fixtures.cjs'),icc=fs.readFileSync(path.join(fixtures.directory,'display-p3-lcms.icc'));
 for(const [bytes,embedded]of [[fixtures.p3Nclx(),false],[fixtures.p3ICC(),true]]){
  const image=decodeHeif(bytes),parts=pngParts(image.png);assert.equal(image.colorProfile,'icc');assert.equal(parts.sRGB,undefined);const separator=parts.iCCP.indexOf(0);assert.equal(parts.iCCP[separator+1],0);const actual=zlib.inflateSync(parts.iCCP.subarray(separator+2));assert.equal(actual.toString('ascii',16,20),'RGB ');assert.equal(actual.toString('ascii',36,40),'acsp');if(embedded)assert.deepEqual(actual,icc);
 }
 const bytes=fixtures.p3Nclx(),offset=bytes.indexOf(Buffer.from('nclx'));bytes.writeUInt16BE(16,offset+6);assert.throws(()=>decodeHeif(bytes),/system codec/);
});
