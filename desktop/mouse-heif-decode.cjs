'use strict';
// Runs only in mouse-heif-worker.cjs. All input is a bounded, local Buffer.
const fs=require('node:fs'),zlib=require('node:zlib');
const MAX_BYTES=32*1024*1024,MAX_EDGE=16384,MAX_PIXELS=40000000,MAX_PROFILE=4*1024*1024;
const signature=Buffer.from([137,80,78,71,13,10,26,10]);
const crcTable=Uint32Array.from({length:256},(_,n)=>{for(let i=0;i<8;i++)n=(n&1)?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function chunk(name,bytes){const type=Buffer.from(name,'ascii'),result=Buffer.allocUnsafe(bytes.length+12);result.writeUInt32BE(bytes.length,0);type.copy(result,4);bytes.copy(result,8);let crc=0xffffffff;for(const b of result.subarray(4,-4))crc=crcTable[(crc^b)&255]^(crc>>>8);result.writeUInt32BE((crc^0xffffffff)>>>0,result.length-4);return result;}
function dimensions(width,height){if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>MAX_EDGE||height>MAX_EDGE||width*height>MAX_PIXELS)throw Error('HEIF image exceeds the supported pixel bounds');}
function heifBytes(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<16||bytes.length>MAX_BYTES||bytes.toString('ascii',4,8)!=='ftyp')return false;
 const size=bytes.readUInt32BE(0);if(size<16||size>4096||size>bytes.length||(size-16)%4)return false;
 const brands=[bytes.toString('ascii',8,12)];for(let i=16;i<size;i+=4)brands.push(bytes.toString('ascii',i,i+4));
 return brands.some(x=>/^(?:heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|mif2|msf1)$/.test(x));
}
let moduleInstance;
function codec(){
 if(!moduleInstance){const factory=require('libheif-js/libheif-wasm/libheif.js');moduleInstance=factory({wasmBinary:fs.readFileSync(require.resolve('libheif-js/libheif-wasm/libheif.wasm')),print:()=>{},printErr:()=>{}});}
 if(moduleInstance.heif_get_version()!=='1.23.7')throw Error('Unsupported bundled HEIF decoder version');return moduleInstance;
}
function decodeHeif(bytes){
 if(!heifBytes(bytes))throw Error('A bounded HEIF image Buffer is required');
 const m=codec(),ctx=m.heif_context_alloc(),allocated=[];let handle,image=0,options=0,nclx=0;
 const alloc=n=>{const p=m._malloc(n);if(!p)throw Error('HEIF decoder allocation failed');allocated.push(p);m.HEAPU8.fill(0,p,p+n);return p;};
 const checked=p=>{if(m.HEAP32[p>>>2]!==0)throw Error('Unsupported or damaged HEIF image (decoder '+m.HEAP32[p>>>2]+':'+m.HEAP32[(p+4)>>>2]+')');};
 try{
  // wasm32 ABI of libheif 1.23.7 heif_security.h, version 4. Tighten the
  // existing limits; never use the library's disabled-security-limits object.
  const limits=m._heif_context_get_security_limits(ctx.$$.ptr);if(!limits||m.HEAPU8[limits]!==4)throw Error('Unsupported HEIF security limits');
  const view=new DataView(m.HEAPU8.buffer),tighten64=(offset,cap)=>{const value=view.getBigUint64(limits+offset,true);view.setBigUint64(limits+offset,value===0n||value>BigInt(cap)?BigInt(cap):value,true);};
  tighten64(8,MAX_PIXELS);tighten64(40,256*1024*1024);tighten64(64,512*1024*1024);
  const profiles=view.getUint32(limits+32,true);view.setUint32(limits+32,profiles===0?MAX_PROFILE:Math.min(profiles,MAX_PROFILE),true);
  const read=m.heif_context_read_from_memory(ctx,bytes);if(read.code.value!==0)throw Error('Unsupported or damaged HEIF container');
  handle=m.heif_js_context_get_primary_image_handle(ctx);if(!handle?.$$?.ptr)throw Error('HEIF primary image is unavailable');
  const sourceWidth=m.heif_image_handle_get_width(handle),sourceHeight=m.heif_image_handle_get_height(handle);dimensions(sourceWidth,sourceHeight);
  // ispe bounds prevent a small crop from hiding an excessive encoded image.
  dimensions(m._heif_image_handle_get_ispe_width(handle.$$.ptr),m._heif_image_handle_get_ispe_height(handle.$$.ptr));
  const error=alloc(12),out=alloc(4),strideOut=alloc(4),profileSize=m._heif_image_handle_get_raw_color_profile_size(handle.$$.ptr);let profile=null;
  if(!Number.isInteger(profileSize)||profileSize<0||profileSize>MAX_PROFILE)throw Error('HEIF color profile exceeds the supported bounds');
  if(profileSize){const p=alloc(profileSize);m._heif_image_handle_get_raw_color_profile(error,handle.$$.ptr,p);checked(error);profile=Buffer.from(m.HEAPU8.subarray(p,p+profileSize));if(profile.length<128||profile.readUInt32BE(0)!==profile.length||profile.toString('ascii',36,40)!=='acsp'||profile.toString('ascii',16,20)!=='RGB ')throw Error('Unsupported HEIF ICC profile');}
  if(!profile){
   m._heif_image_handle_get_nclx_color_profile(error,handle.$$.ptr,out);nclx=m.HEAPU32[out>>>2];
   if(m.HEAP32[error>>>2]!==10){checked(error);if(!nclx||m.HEAPU8[nclx]!==1)throw Error('Invalid HEIF NCLX profile');const values=new DataView(m.HEAPU8.buffer);profile=require('./mouse-heif-color-profile.cjs').colorProfile({primaries:values.getInt32(nclx+4,true),transfer:values.getInt32(nclx+8,true),xy:Array.from({length:8},(_,i)=>values.getFloat32(nclx+20+i*4,true))});}
   m.HEAPU32[out>>>2]=0;
  }
  // Official heif_decoding.h v1.23.7, wasm32 offsets: v10 at0,
  // convert_hdr_to_8bit at20, strict_decoding at21, NCLX passthrough at69.
  // Preserve source primaries for the subsequent WIC ICC transform. NCLX SDR
  // metadata is represented as a matrix/TRC profile above. Untagged input and
  // explicit sRGB use the ordinary sRGB interpretation of unmanaged images.
  options=m._heif_decoding_options_alloc();if(!options||m.HEAPU8[options]!==10||m.HEAPU8[options+1]!==0||m.HEAPU32[(options+56)>>>2]!==0)throw Error('Unsupported HEIF decoding options');
  m.HEAPU8[options+20]=1;m.HEAPU8[options+21]=1;m.HEAPU8[options+69]=1;
  m._heif_decode_image(error,handle.$$.ptr,out,m.heif_colorspace.heif_colorspace_RGB.value,m.heif_chroma.heif_chroma_interleaved_RGBA.value,options);
  image=m.HEAPU32[out>>>2];checked(error);if(!image)throw Error('HEIF decoder returned no image');
  const width=m._heif_image_get_width(image,10),height=m._heif_image_get_height(image,10);dimensions(width,height);
  if(width!==sourceWidth||height!==sourceHeight||m._heif_image_get_bits_per_pixel_range(image,10)!==8||m._heif_image_get_chroma_format(image)!==m.heif_chroma.heif_chroma_interleaved_RGBA.value)throw Error('Unexpected HEIF decoded layout');
  const plane=m._heif_image_get_plane_readonly(image,10,strideOut),stride=m.HEAPU32[strideOut>>>2],row=width*4;
  if(!plane||stride<row||plane+(height-1)*stride+row>m.HEAPU8.length)throw Error('Invalid HEIF pixel plane');
  const scanlines=Buffer.allocUnsafe(height*(row+1));for(let y=0;y<height;y++){scanlines[y*(row+1)]=0;scanlines.set(m.HEAPU8.subarray(plane+y*stride,plane+y*stride+row),y*(row+1)+1);}
  const header=Buffer.alloc(13);header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
  const color=profile?chunk('iCCP',Buffer.concat([Buffer.from('Source ICC\0\0','ascii'),zlib.deflateSync(profile,{maxOutputLength:MAX_PROFILE})])):chunk('sRGB',Buffer.from([0]));
  const compressed=zlib.deflateSync(scanlines,{level:6,maxOutputLength:MAX_BYTES});
  const total=signature.length+25+color.length+compressed.length+12+12;if(total>MAX_BYTES)throw Error('Decoded HEIF image exceeds 32 MiB');
  const png=Buffer.concat([signature,chunk('IHDR',header),color,chunk('IDAT',compressed),chunk('IEND',Buffer.alloc(0))],total);
  return{png,width,height,sourceWidth,sourceHeight,orientation:1,colorProfile:profile?'icc':'srgb',decoder:'libheif-1.23.7'};
 }finally{
  if(image)m._heif_image_release(image);if(nclx)m._heif_nclx_color_profile_free(nclx);if(options)m._heif_decoding_options_free(options);if(handle?.$$?.ptr)m.heif_image_handle_release(handle);m.heif_context_free(ctx);for(const p of allocated)m._free(p);
 }
}
module.exports={decodeHeif,heifBytes,MAX_BYTES,MAX_EDGE,MAX_PIXELS};
