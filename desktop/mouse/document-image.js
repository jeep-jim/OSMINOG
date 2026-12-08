'use strict';
// The file is an image resource, never an iframe, object or markup fragment.
function createMouseDocumentImage({host,document:info,status}){
 const node=document.createElement('section');node.className='document-image-viewer';
 node.innerHTML='<nav class="document-image-tools" aria-label="Масштаб изображения"><button type="button" data-image-fit>По размеру</button><button type="button" data-image-original>100%</button><span class="document-tool-spacer"></span><button type="button" data-image-out aria-label="Уменьшить">−</button><output aria-label="Масштаб"></output><button type="button" data-image-in aria-label="Увеличить">+</button></nav><div class="document-image-scroll"><div class="document-image-stage"></div></div>';
 const viewport=node.querySelector('.document-image-scroll'),stage=node.querySelector('.document-image-stage'),image=document.createElement('img'),reader=new FileReader(),fitButton=node.querySelector('[data-image-fit]');
 let disposed=false,ready=false,fit=info.view?.fit!==false,zoom=Math.max(10,Math.min(400,Number(info.view?.zoom)||100));
 image.alt=info.name;image.draggable=false;image.decoding='async';image.referrerPolicy='no-referrer';stage.append(image);host.append(node);
 function draw(){
  if(!ready||disposed)return;const width=Math.max(1,viewport.clientWidth-32),height=Math.max(1,viewport.clientHeight-32);
  const scale=fit?Math.min(width/image.naturalWidth,height/image.naturalHeight,1):zoom/100;
  image.style.width=Math.max(1,Math.round(image.naturalWidth*scale))+'px';image.style.height=Math.max(1,Math.round(image.naturalHeight*scale))+'px';
  stage.style.minWidth=width+'px';stage.style.minHeight=height+'px';fitButton.setAttribute('aria-pressed',String(fit));node.querySelector('[data-image-original]').setAttribute('aria-pressed',String(!fit&&zoom===100));
  node.querySelector('output').value=Math.round(scale*100)+'%';node.querySelector('[data-image-out]').disabled=!fit&&zoom<=10;node.querySelector('[data-image-in]').disabled=!fit&&zoom>=400;
 }
 fitButton.onclick=()=>{fit=true;draw();};node.querySelector('[data-image-original]').onclick=()=>{fit=false;zoom=100;draw();};
 const change=step=>{if(fit){const shown=parseFloat(node.querySelector('output').value);zoom=Number.isFinite(shown)?shown:100;}fit=false;zoom=Math.max(10,Math.min(400,Math.round(zoom*step)));draw();};
 node.querySelector('[data-image-out]').onclick=()=>change(.8);node.querySelector('[data-image-in]').onclick=()=>change(1.25);
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(draw):null;observer?.observe(viewport);
 image.onload=()=>{
  if(disposed)return;if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth>16384||image.naturalHeight>16384||image.naturalWidth*image.naturalHeight>40000000){image.removeAttribute('src');status('Изображение слишком большое: максимум 40 млн пикселей и 16384 по стороне');return;}
  ready=true;draw();viewport.scrollTop=info.view?.top||0;viewport.scrollLeft=info.view?.left||0;status((info.format||'Изображение')+' · '+image.naturalWidth+' × '+image.naturalHeight+' · Только просмотр');
 };
 image.onerror=()=>{if(!disposed)status('Не удалось декодировать изображение. Файл повреждён или его формат не поддерживается');};
 reader.onload=()=>{if(!disposed)image.src=String(reader.result);};reader.onerror=()=>{if(!disposed)status('Не удалось прочитать изображение');};
 if(!(info.bytes instanceof Uint8Array)||!/^image\/(?:png|jpeg|webp|gif|bmp|svg\+xml|avif)$/.test(info.mime||'')){node.remove();observer?.disconnect();throw Error('Неподдерживаемое изображение');}
 reader.readAsDataURL(new Blob([info.bytes],{type:info.mime}));
 return{getView:()=>({fit,zoom,top:viewport.scrollTop,left:viewport.scrollLeft}),dispose(){if(disposed)return;disposed=true;if(reader.readyState===1)reader.abort();image.onload=image.onerror=null;image.removeAttribute('src');observer?.disconnect();node.remove();}};
}
if(typeof module!=='undefined'&&module.exports)module.exports={createMouseDocumentImage};else globalThis.createMouseDocumentImage=createMouseDocumentImage;
