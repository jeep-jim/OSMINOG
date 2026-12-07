'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),cp=require('node:child_process'),zlib=require('node:zlib');

test('production image bounds and WIC orientation plan preserve all eight EXIF layouts',{skip:process.platform==='win32'},()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-image-plan-'));
 try{
  const source=path.join(dir,'plan.cc'),exe=path.join(dir,'plan');
  fs.writeFileSync(source,`
#include "image-decoder-bounds.h"
#include <cassert>
#include <string>
int main(){
 using mouse_image::Plan;using mouse_image::plan;Plan p{};
 assert(!plan(0,2,1,100,100,p));assert(!plan(16385,2,1,100,100,p));
 assert(!plan(8000,5001,1,100,100,p));assert(!plan(2,2,0,100,100,p));assert(!plan(2,2,9,100,100,p));
 assert(!plan(2,2,1,0,100,p));assert(!plan(2,2,1,100,16385,p));
 assert(plan(8000,5000,1,16384,16384,p)&&p.width==8000&&p.height==5000);
 assert(plan(4000,2000,6,100,100,p)&&p.width==50&&p.height==100&&p.scaledWidth==100&&p.scaledHeight==50);
 assert(plan(3,2,1,999,999,p)&&p.width==3&&p.height==2);
 const char* expected[]={"abcdef","cbafed","fedcba","defabc","adbecf","daebfc","fcebda","cfbead"};
 for(unsigned orientation=1;orientation<=8;orientation++){
  assert(plan(3,2,orientation,100,100,p));std::string pixels(6,'?');
  for(unsigned y=0;y<2;y++)for(unsigned x=0;x<3;x++){
   unsigned fx=(p.transform&8)?2-x:x,fy=(p.transform&16)?1-y:y,dx=fx,dy=fy;
   switch(p.transform&3){case 1:dx=1-fy;dy=fx;break;case 2:dx=2-fx;dy=1-fy;break;case 3:dx=fy;dy=2-fx;break;}
   pixels[dy*p.width+dx]="abcdef"[y*3+x];
  }
  assert(pixels==expected[orientation-1]);
 }
}
`);
  cp.execFileSync('g++',['-std=c++17','-Wall','-Wextra','-Werror','-I',path.join(__dirname,'mouse-native'),source,'-o',exe],{stdio:'pipe'});
  cp.execFileSync(exe,[],{stdio:'pipe'});
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});

function tiff(orientation=1,width=3,height=2){
 const tags=[[256,4,1,width],[257,4,1,height],[258,3,3,146],[259,3,1,1],[262,3,1,2],[273,4,1,152],[274,3,1,orientation],[277,3,1,3],[278,4,1,height],[279,4,1,18],[284,3,1,1]];
 const bytes=Buffer.alloc(170);bytes.write('II');bytes.writeUInt16LE(42,2);bytes.writeUInt32LE(8,4);bytes.writeUInt16LE(tags.length,8);
 for(let i=0;i<tags.length;i++){const [tag,type,count,value]=tags[i],offset=10+i*12;bytes.writeUInt16LE(tag,offset);bytes.writeUInt16LE(type,offset+2);bytes.writeUInt32LE(count,offset+4);bytes.writeUInt32LE(value,offset+8);}
 for(let i=0;i<3;i++)bytes.writeUInt16LE(8,146+i*2);
 Buffer.from([255,0,0,0,255,0,0,0,255,0,255,255,255,0,255,255,255,0]).copy(bytes,152);return bytes;
}
function decodePNG(png){
 assert.deepEqual(png.subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]));
 let offset=8,width,height,type,bpp,data=[],srgb=false;
 while(offset<png.length){const size=png.readUInt32BE(offset),name=png.toString('ascii',offset+4,offset+8),part=png.subarray(offset+8,offset+8+size);assert.ok(offset+size+12<=png.length);
  if(name==='IHDR'){width=part.readUInt32BE(0);height=part.readUInt32BE(4);assert.equal(part[8],8);type=part[9];assert.ok(type===2||type===6);assert.equal(part[12],0);bpp=type===6?4:3;}
  if(name==='sRGB'){assert.equal(part.length,1);assert.equal(part[0],0);srgb=true;}if(name==='IDAT')data.push(part);offset+=size+12;if(name==='IEND')break;
 }
 assert.equal(offset,png.length);assert.equal(srgb,true);const raw=zlib.inflateSync(Buffer.concat(data)),stride=width*bpp,pixels=Buffer.alloc(height*stride);assert.equal(raw.length,height*(stride+1));
 const paeth=(a,b,c)=>{const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;};
 for(let y=0;y<height;y++){const filter=raw[y*(stride+1)];assert.ok(filter<=4);for(let x=0;x<stride;x++){const left=x>=bpp?pixels[y*stride+x-bpp]:0,up=y?pixels[(y-1)*stride+x]:0,ul=y&&x>=bpp?pixels[(y-1)*stride+x-bpp]:0;pixels[y*stride+x]=(raw[y*(stride+1)+x+1]+[0,left,up,Math.floor((left+up)/2),paeth(left,up,ul)][filter])&255;}}
 return{width,height,pixels,bpp};
}
function pngPixels(png){
 const {width,height,pixels,bpp}=decodePNG(png),colors=new Map([['255,0,0','a'],['0,255,0','b'],['0,0,255','c'],['0,255,255','d'],['255,0,255','e'],['255,255,0','f']]);
 let letters='';for(let i=0;i<pixels.length;i+=bpp){if(bpp===4)assert.equal(pixels[i+3],255);const color=colors.get([...pixels.subarray(i,i+3)].join(','));assert.ok(color,'unexpected decoded color');letters+=color;}
 return{width,height,letters};
}

test('actual WIC decoder returns correctly oriented TIFF pixels and original header identity',{skip:process.platform!=='win32'},()=>{
 const {decodeImage}=require('./mouse-platform.node'),expected=['abcdef','cbafed','fedcba','defabc','adbecf','daebfc','fcebda','cfbead'];
 for(let orientation=1;orientation<=8;orientation++){
  const image=decodeImage(tiff(orientation));assert.equal(image.sourceWidth,3);assert.equal(image.sourceHeight,2);assert.equal(image.orientation,orientation);
  const pixels=pngPixels(image.png);assert.equal(pixels.letters,expected[orientation-1]);assert.equal(image.width,pixels.width);assert.equal(image.height,pixels.height);assert.equal(image.width,orientation>=5?2:3);assert.equal(image.height,orientation>=5?3:2);
 }
 const small=decodeImage(tiff(6),{maxWidth:1,maxHeight:2});assert.equal(small.width,1);assert.equal(small.height,1);
});

test('actual Windows HEIC adapter preserves the owned portrait image colors and proportional thumbnail',{skip:process.platform!=='win32'},async()=>{
 const {decodeImage}=require('./mouse-windows-image-codec.cjs'),crypto=require('node:crypto');
 const directory=path.join(__dirname,'../tools/fixtures/mouse664-windows-images'),manifest=JSON.parse(fs.readFileSync(path.join(directory,'manifest.json'),'utf8'));
 const decoded={};
 for(const name of ['portrait.png','portrait.heic']){
  const bytes=fs.readFileSync(path.join(directory,name));assert.equal(bytes.length,manifest.files[name].size);assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),manifest.files[name].sha256);
  const result=await decodeImage(bytes,{maxWidth:320,maxHeight:320});
  assert.equal(result.sourceWidth,1080);assert.equal(result.sourceHeight,1920);assert.equal(result.orientation,1);assert.equal(result.width,180);assert.equal(result.height,320);
  decoded[name]=decodePNG(result.png);assert.equal(decoded[name].width,180);assert.equal(decoded[name].height,320);
 }
 const reference=decoded['portrait.png'],heic=decoded['portrait.heic'];
 for(const [x,y]of [[25,25],[80,25],[145,25],[25,130],[80,130],[145,130],[25,265],[80,265],[145,265]]){
  for(let channel=0;channel<3;channel++)assert.ok(Math.abs(reference.pixels[(y*180+x)*reference.bpp+channel]-heic.pixels[(y*180+x)*heic.bpp+channel])<=12,'HEIC sRGB sample differs at '+[x,y,channel]);
  if(heic.bpp===4)assert.equal(heic.pixels[(y*180+x)*4+3],255);
 }
});

test('actual WIC rejects malformed input, overlarge headers and invalid bounds before returning pixels',{skip:process.platform!=='win32'},()=>{
 const {decodeImage}=require('./mouse-platform.node');
 for(const bytes of [null,'C:\\private.png',Buffer.alloc(0),Buffer.alloc(32*1024*1024+1),Buffer.from('not an image'),tiff(0),tiff(9),tiff(1,16385,1),tiff(1,8000,5001)])assert.throws(()=>decodeImage(bytes));
 for(const bounds of [null,1,'2',{maxWidth:0},{maxWidth:1.2},{maxHeight:16385},{maxWidth:NaN},{maxHeight:Infinity}])assert.throws(()=>decodeImage(tiff(),bounds));
});

test('actual bundled HEIC and WIC chain converts P3 NCLX and ICC against independent LittleCMS reference',{skip:process.platform!=='win32'},async()=>{
 const fixtures=require('./mouse-heif-fixtures.cjs'),reference=require('../tools/fixtures/mouse664-windows-images/color-reference.json'),native=require('./mouse-platform.node').decodeImage;
 // Force the genuinely absent-HEIC-codec route even on a machine that later
 // receives a system codec. PNG color conversion remains the actual WIC API.
 const decode=require('./mouse-windows-image-codec.cjs').createDecoder((bytes,bounds)=>{if(require('./mouse-heif-decode.cjs').heifBytes(bytes))throw Error('HEIC system codec deliberately unavailable in this fallback test');return native(bytes,bounds);});
 for(const bytes of [fixtures.p3Nclx(),fixtures.p3ICC()]){
  const result=await decode(bytes),image=decodePNG(result.png);assert.equal(image.width,1080);assert.equal(image.height,1920);
  for(const sample of reference.samples)for(let c=0;c<3;c++)assert.ok(Math.abs(image.pixels[(sample.y*image.width+sample.x)*image.bpp+c]-sample.sRGB[c])<=3,'P3 color conversion differs at '+[sample.x,sample.y,c]);
 }
});

test('Windows build links the byte decoder and requires its actual export',()=>{
 const config=JSON.parse(fs.readFileSync(path.join(__dirname,'mouse-native/native-win/binding.gyp'),'utf8')),target=config.targets[0];
 assert.ok(target.sources.includes('../image-decoder-windows.cc'));assert.ok(target.libraries.includes('windowscodecs.lib'));assert.ok(target.libraries.includes('ole32.lib'));
 const native=fs.readFileSync(path.join(__dirname,'mouse-native/platform-windows.cc'),'utf8'),build=fs.readFileSync(path.join(__dirname,'mouse-native-build.cjs'),'utf8');
 assert.match(native,/"decodeImage",nullptr,mouseDecodeImage/);assert.match(build.slice(0,build.indexOf("const include=")),/'decodeImage'/);
});

test('actual material query refuses absent, malformed and unowned HWND input',{skip:process.platform!=='win32'},()=>{
 const {windowMaterialState}=require('./mouse-platform.node');
 for(const value of [null,1,'0x1234',Buffer.alloc(0),Buffer.alloc(4),Buffer.alloc(8),Buffer.alloc(8,255)])assert.throws(()=>windowMaterialState(value));
});
