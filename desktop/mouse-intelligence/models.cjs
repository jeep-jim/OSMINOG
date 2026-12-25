'use strict';
// Immutable digests; models are fetched only on explicit user request.
// No account credentials, telemetry, or task data ever enter the downloader.
const G=1024**3;
const hf=(repo,rev,file,sha256,maxBytes)=>Object.freeze({file,sha256,maxBytes,url:'https://huggingface.co/'+repo+'/resolve/'+rev+'/'+file});
const nv=(f,s,n)=>hf('ggml-org/NVIDIA-Nemotron-3-Nano-Omni-30B-A3B-GGUF','71aa019ae91f4424e86ad82a314b9c4398b8a741',f,s,n);
const qw=(f,s,n)=>hf('Qwen/Qwen3-VL-4B-Instruct-GGUF','main',f,s,n);
const assets=Object.freeze({
 tiny:Object.freeze({label:'Qwen3-VL 2B — экономная',memory:4*G,context:4096,files:[
 hf('Qwen/Qwen3-VL-2B-Instruct-GGUF','704a1fab82bbe5dcafa49bcac91a9f4831375886','Qwen3VL-2B-Instruct-Q4_K_M.gguf','089d75c52f4b7ffc56ba998ffc50aae89fcafc755f9e7208aacca281dca6c2ae',2*G),
 hf('Qwen/Qwen3-VL-2B-Instruct-GGUF','d38d39f5972e27cd58023f9b1e9f994b0c85ca47','mmproj-Qwen3VL-2B-Instruct-Q8_0.gguf','f9a68fabba69c3b81e153367b2c7521030b0fa8bb0de400c9599c8e6725f9c82',G)]}),
 qwen:Object.freeze({label:'Qwen3-VL 4B — лёгкая',memory:8*G,files:[
 qw('Qwen3VL-4B-Instruct-Q4_K_M.gguf','66358cb18bb6b3b1b6675aa412c7a88ef01d228f481184d13668e5201c730a0a',3*G),
 qw('mmproj-Qwen3VL-4B-Instruct-Q8_0.gguf','30ba2c7dd3127a4561b6cba9d13d0f711c91bdb38742e2f56d73c8cb596bd06d',G)]}),
 nemotron:Object.freeze({label:'NVIDIA Nemotron 3 Nano Omni — мощная',memory:29*G,files:[
 nv('NVIDIA-Nemotron-3-Nano-Omni-30B-A3B-Q4_K_M.gguf','0d0c48a09ea144efbbf962b397b79b00cf0e981104a534b5502bdf085447b017',23*G),
 nv('mmproj-NVIDIA-Nemotron-3-Nano-Omni-30B-A3B-Q8_0.gguf','23500a7469f2d2eb224c215f8bedc1f9224b2f66933108299e38808d9a0da3ad',2*G)]})
});
const runtime=Object.freeze({file:'llama-b13705-bin-macos-arm64.tar.gz',url:'https://github.com/ggml-org/llama.cpp/releases/download/b13705/llama-b13705-bin-macos-arm64.tar.gz',sha256:'c22fa36c7808c080f6a859d7e4d532b1fa032f364b22249d04e04ff60c015d71',maxBytes:G});
// Only used by CI's CPU inference check; Windows/Linux panel release is not enabled.
const linuxRuntime=Object.freeze({file:'llama-b13705-bin-ubuntu-x64.tar.gz',url:'https://github.com/ggml-org/llama.cpp/releases/download/b13705/llama-b13705-bin-ubuntu-x64.tar.gz',sha256:'64bcfdbe8ceec635bfec489b96963fa1e06d05a88ef6eb2a94a60ce2348a051b',maxBytes:24832066});
module.exports={assets,runtime,linuxRuntime,G};
