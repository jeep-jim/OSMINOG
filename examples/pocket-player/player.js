'use strict';
const input=document.querySelector('input'),audio=document.querySelector('audio'),queue=document.querySelector('#queue');
let files=[],index=0,src;
function play(i){
 if(!files[i])return;
 index=i;
 if(src)URL.revokeObjectURL(src);
 src=URL.createObjectURL(files[i]);audio.src=src;
 document.querySelector('#track').textContent=files[i].name;
 Array.from(queue.children).forEach((b,n)=>b.setAttribute('aria-current',String(n===i)));
 audio.play().catch(e=>{if(e.name==='NotSupportedError')document.querySelector('#track').textContent='Формат не поддерживается'});
}
input.onchange=()=>{
 if(!input.files.length)return;
 files=Array.from(input.files);queue.replaceChildren();
 files.forEach((file,i)=>{const b=document.createElement('button');b.textContent=file.name;b.onclick=()=>play(i);queue.append(b)});
 play(0);
};
audio.onended=()=>play(index+1);
window.addEventListener('pagehide',()=>{if(src)URL.revokeObjectURL(src)});
