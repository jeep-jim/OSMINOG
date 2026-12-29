'use strict';
globalThis.createMouseCapture=({N,show,restore,locale,priority})=>{
 const d=document.createElement('dialog');d.id='capture-dialog';d.innerHTML=`<header><strong data-i18n>Скриншот</strong><span id="capture-status" role="status"></span><button type="button" id="capture-close" title="Закрыть · Esc" aria-label="Закрыть скриншот">×</button></header><div class="capture-tools"><button data-tool="move" title="Выделить и переместить · стрелки, Shift+стрелки" aria-label="Выделить и переместить"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 3v16l5-5 4 7 3-2-4-7 7-1Z"/></svg></button><button data-tool="select" title="Выделить область заново">▧</button><button data-tool="arrow" title="Стрелка">↗</button><button data-tool="line" title="Линия">╱</button><button data-tool="text" title="Текст">T</button><button data-tool="ellipse" title="Круг">○</button><button data-tool="rect" title="Прямоугольник">□</button><button data-tool="pencil" title="Карандаш">✎</button><button data-tool="marker" title="Маркер">▰</button><button id="capture-color" type="button" value="#32c76a" title="Цвет инструмента" aria-label="Цвет инструмента" aria-expanded="false" aria-controls="capture-palette"><span></span></button><div id="capture-palette" hidden role="group" aria-label="Цвет инструмента"><strong class="capture-palette-heading">Любой цвет</strong><div id="capture-spectrum" tabindex="0" role="group" aria-label="Насыщенность и яркость" aria-describedby="capture-spectrum-help"><span id="capture-spectrum-thumb" aria-hidden="true"></span></div><small id="capture-spectrum-help">← → насыщенность · ↑ ↓ яркость</small><label class="capture-hue-label"><span>Оттенок</span><input id="capture-hue" type="range" min="0" max="359" step="1" value="142" aria-label="Оттенок цвета"></label><div class="capture-swatches" role="group" aria-label="Быстрые цвета"></div><label class="capture-hex-label">HEX <input id="capture-hex" value="#32c76a" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Цвет HEX, например #2A79C3" aria-describedby="capture-color-error"></label><small id="capture-color-error" role="status" hidden>Введите HEX: #2A79C3 или #ABC.</small></div><input id="capture-width" type="range" min="1" max="16" value="3" title="Толщина"><input id="capture-text" placeholder="Текст подписи" maxlength="500" aria-label="Текст подписи"><input id="capture-font" type="number" min="12" max="96" value="24" title="Размер текста"><button id="capture-undo" title="Отменить">↶</button><button id="capture-redo" title="Повторить">↷</button><button id="capture-clear" title="Очистить разметку, сохранив область">Очистить разметку</button><button id="capture-all">Весь снимок</button><button id="capture-copy">Копировать</button><button id="capture-save" class="primary">Сохранить PNG</button></div><div class="capture-stage"><canvas id="capture-canvas" tabindex="0" aria-label="Выделение и разметка снимка"></canvas></div><footer><span>Выделите область. Стрелка-курсор выбирает разметку: двигайте мышью или клавишами, Shift — шаг 10 пикселей. Снимки никуда не отправляются.</span></footer>`;
 document.body.append(d);const $=s=>d.querySelector(s),c=$('#capture-canvas'),ctx=c.getContext('2d'),core=MouseCaptureCore,mac=['darwin','win32','linux'].includes(N.platform);
 if(mac)d.dataset.captureMac='true';
 let full,base,ops=[],undo=[],redo=[],current=null,start=null,tool='select',busy=false,opened=false,selected=-1,moving=null,exporting=false,session=0;
 let homeRevision=0,homeStamp='',homeBase=null,homeSource='';
 let textEdit=null,textFocusTimer=0,picking=false,pickerSource=null,pickerPreviousTool='move',pickerStatus='',releasePriority=null;
 const release=()=>{const end=releasePriority;releasePriority=null;end?.();};
 let archiveId='';const archiveSave=document.createElement('button');archiveSave.id='capture-save-copy';archiveSave.type='button';archiveSave.textContent='Сохранить копию';archiveSave.hidden=true;$('#capture-save').before(archiveSave);
 const visualFeedback=createMouseCaptureFeedback({stage:$('.capture-stage'),locale});
 const status=s=>{$('#capture-status').textContent=s;globalThis.MouseLocale?.apply(locale())};
 const image=src=>new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error('Не удалось прочитать снимок'));i.src=src});
 async function compose(data){const bg=await image(data.base),out=document.createElement('canvas');out.width=bg.naturalWidth;out.height=bg.naturalHeight;if(out.width*out.height>40000000)throw Error('Снимок слишком большой');const x=out.getContext('2d'),sx=out.width/data.width,sy=out.height/data.height,index=Number.isSafeInteger(data.shellIndex)?data.shellIndex:0;if(index<0||index>data.layers.length)throw Error('Неверный порядок слоёв снимка');
  // The shell may be above live pages (Settings, Nora, quick panels). Paint
  // its original transparent bitmap at that exact position, never underneath.
  let decoded=[];for(let n=0;n<=data.layers.length;n++){if(n%3===0)decoded=await Promise.all(data.layers.slice(n,n+3).map(layer=>image(layer.src)));if(n===index&&data.shellVisible!==false)x.drawImage(bg,0,0);if(n<data.layers.length){const layer=data.layers[n],im=decoded[n%3];core.drawLayer(x,im,layer,sx,sy)}}return out;}
 const measure=(text,font)=>{ctx.save();ctx.font=`${font}px -apple-system,Arial,sans-serif`;const w=ctx.measureText(text).width;ctx.restore();return w;};
 function selectTool(value){if(mac){finishText();stopPicking();hideLens();}tool=value;moving=null;start=null;current=null;d.dataset.tool=tool;d.querySelectorAll('[data-tool]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tool===tool)));$('#capture-text').hidden=mac||tool!=='text';$('#capture-font').hidden=tool!=='text';if(tool!=='move')selected=-1;if(mac){sizeOutput();if(value!=='select'&&base)status(`${base.width} × ${base.height}`);}render();}
 function render(selection=true){if(!base)return;ctx.clearRect(0,0,c.width,c.height);ctx.drawImage(base,0,0);for(let i=0;i<ops.length;i++){if(selection&&textEdit?.index===i)continue;core.draw(ctx,ops[i]);}if(current&&tool!=='select'&&tool!=='move')core.draw(ctx,current);if(selection&&!textEdit&&(tool==='move'||mac&&ops[selected]?.tool==='text')&&ops[selected]){const b=core.bounds(ops[selected],measure),s=c.width/Math.max(1,c.clientWidth);ctx.save();ctx.strokeStyle='#32c76a';ctx.lineWidth=Math.max(1,s);ctx.setLineDash([5*s,3*s]);ctx.strokeRect(b.x,b.y,b.width,b.height);ctx.restore();}$('#capture-undo').disabled=!undo.length;$('#capture-redo').disabled=!redo.length;}
 function remember(change){undo.push(change);if(undo.length>100)undo.shift();redo=[];}
 function add(op){const index=ops.length;ops.push(op);remember({index,before:null,after:op});}
 function clearMarks(){
  if(exporting||busy||!base||current||start||moving||textEdit||picking||!ops.length)return false;
  remember({cleared:ops.slice()});ops=[];selected=-1;render();return true;
 }
 $('#capture-clear').onclick=clearMarks;
 function apply(change,forward){
  if(change.cleared){ops=forward?[]:change.cleared.slice();selected=-1;render();return;}
  const value=forward?change.after:change.before,previous=forward?change.before:change.after;if(value===null)ops.splice(change.index,1);else if(previous===null)ops.splice(change.index,0,value);else ops[change.index]=value;selected=value===null?-1:change.index;if(tool==='move'&&value)setColor(value.color,undefined,false);render();}
 function reset(){if(mac){finishText();stopPicking();hideLens();}base=full;ops=[];undo=[];redo=[];current=null;start=null;selected=-1;c.width=base.width;c.height=base.height;selectTool('select');render();status('Выделите область мышью');}
 function crop(r){if(r.width<8||r.height<8)return;if(mac){finishText();stopPicking();hideLens();}const out=document.createElement('canvas');out.width=r.width;out.height=r.height;out.getContext('2d').drawImage(full,r.x,r.y,r.width,r.height,0,0,r.width,r.height);base=out;c.width=r.width;c.height=r.height;ops=[];undo=[];redo=[];selected=-1;selectTool('arrow');render();status(`${r.width} × ${r.height}`);}
 const pos=e=>{const r=c.getBoundingClientRect();return{x:Math.max(0,Math.min(c.width,(e.clientX-r.x)*c.width/r.width)),y:Math.max(0,Math.min(c.height,(e.clientY-r.y)*c.height/r.height))};};
 c.onpointerdown=e=>{
  if(e.button!==0)return;e.preventDefault();closePalette();
  if(mac&&picking){const p=pos(e),pixel=samplePixel(pickerSource,p);stopPicking();setColor(pixel.hex);finishColorEdit();c.focus();status('Цвет '+pixel.hex.toUpperCase());return;}
  if(mac)finishText();c.focus();start=pos(e);
  if(mac&&tool==='text'){
   const hit=core.hit(ops,start,6*c.width/Math.max(1,c.clientWidth),measure);
   if(ops[hit]?.tool!=='text'){const p=start;start=null;beginText(-1,p);return;}
  }
  c.setPointerCapture(e.pointerId);if(tool==='select'){if(mac)showLens(e,start);return;}
  const hit=core.hit(ops,start,6*c.width/Math.max(1,c.clientWidth),measure);
  if(tool==='move'||mac&&ops[hit]?.tool==='text'){
   selected=hit;moving=ops[selected]?{index:selected,before:ops[selected],origin:start,dragged:false}:null;
   if(moving)setColor(moving.before.color,undefined,false);render();return;
  }
  current={tool,color:$('#capture-color').value,width:Number($('#capture-width').value),font:Math.max(12,Math.min(96,Number($('#capture-font').value)||24)),points:[start],text:$('#capture-text').value};
  if(tool==='text'){if(!current.text.trim()){status('Введите текст подписи');current=null;start=null;$('#capture-text').focus();return;}add(current);current=null;start=null;render();}
 };
 c.onpointermove=e=>{
  const p=pos(e);if(mac&&(tool==='select'||picking))showLens(e,p);if(!start)return;
  if(moving||tool==='move'){
   if(moving){const distance=Math.hypot(p.x-moving.origin.x,p.y-moving.origin.y)*c.clientWidth/Math.max(1,c.width);if(!mac||distance>=2)moving.dragged=true;if(moving.dragged)ops[moving.index]=core.translate(moving.before,p.x-moving.origin.x,p.y-moving.origin.y);}render();return;
  }
  if(tool==='select'){render();const r=core.rect(start,p,c.width,c.height);ctx.save();ctx.fillStyle='#0007';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(full,r.x,r.y,r.width,r.height,r.x,r.y,r.width,r.height);ctx.strokeStyle='#fff';ctx.lineWidth=Math.max(1,c.width/c.clientWidth);ctx.strokeRect(r.x,r.y,r.width,r.height);ctx.restore();return;}
  if(!current)return;if(['pencil','marker'].includes(tool)){if(current.points.length<4000)current.points.push(p);}else current.points=[start,p];render();
 };
 c.onpointerup=e=>{
  if(!start)return;const p=pos(e);
  if(moving||tool==='move'){
   const movement=moving;
   if(moving){const after=mac&&!moving.dragged?moving.before:core.translate(moving.before,p.x-moving.origin.x,p.y-moving.origin.y);ops[moving.index]=after;if(after!==moving.before&&(p.x!==moving.origin.x||p.y!==moving.origin.y))remember({index:moving.index,before:moving.before,after});moving=null;}
   start=null;render();if(mac&&movement?.before.tool==='text'&&!movement.dragged)beginText(movement.index);return;
  }
  if(tool==='select')crop(core.rect(start,p,c.width,c.height));else if(current){if(!['pencil','marker'].includes(tool))current.points=[start,p];add(current);current=null;render();}start=null;
 };
 c.onpointercancel=()=>{if(moving)ops[moving.index]=moving.before;moving=null;start=null;current=null;if(mac)hideLens();render();};
 c.addEventListener('pointerleave',()=>{if(mac&&!start)hideLens();});
 d.querySelectorAll('[data-tool]').forEach(b=>b.onclick=()=>{if(b.dataset.tool==='select')reset();else{selectTool(b.dataset.tool);if(tool==='text'&&!mac)$('#capture-text').focus();else c.focus();}});
 $('#capture-all').onclick=()=>crop({x:0,y:0,width:full.width,height:full.height});
 function history(forward){stopPicking();if(mac)finishText();const change=(forward?redo:undo).pop();if(!change)return false;(forward?undo:redo).push(change);apply(change,forward);return true;}
 $('#capture-undo').onclick=()=>history(false);$('#capture-redo').onclick=()=>history(true);
 const palette=$('#capture-palette'),color=$('#capture-color'),spectrum=$('#capture-spectrum'),thumb=$('#capture-spectrum-thumb'),hue=$('#capture-hue'),hex=$('#capture-hex'),colorError=$('#capture-color-error');
 let hsv={h:0,s:1,v:1},colorPointer=null,colorEdit=null;
 // The Mac editor keeps editing controls out of the bitmap. Pixel sampling
 // always reads the immutable capture/composite, never the dimmed crop preview.
 let textArea=null,textHint=null,lens=null,lensCanvas=null,lensColor=null,lensSize=null,widthOutput=null;
 let favorites=['#32c76a','#ee364b','#ffd43b','#3185ff','#b270ff','#ffffff','#111111','#ff9838'];
 const favoriteKey='mouse.capture.favoriteColors';
 function sizeOutput(){if(widthOutput)widthOutput.value=(Number($('#capture-width').value)*(tool==='marker'?4:1))+' px';}
 function finishText(commit=true){
  if(!textEdit)return false;const edit=textEdit;textEdit=null;clearTimeout(textFocusTimer);textFocusTimer=0;
  const value=core.inlineText(textArea.value);textArea.hidden=true;textHint.hidden=true;
  if(commit){
   const after=value.trim()?{...edit.before,text:value,inline:true}:null;
   if(edit.index<0){if(after){add(after);selected=ops.length-1;}}
   else if(!after||after.text!==edit.original.text||after.font!==edit.original.font||after.color!==edit.original.color){remember({index:edit.index,before:edit.original,after});if(after)ops[edit.index]=after;else{ops.splice(edit.index,1);selected=-1;}}
   else selected=edit.index;
  }
  render();return true;
 }
 function positionText(){
  if(!textEdit||!textArea)return;const r=c.getBoundingClientRect(),sr=$('.capture-stage').getBoundingClientRect(),op=textEdit.before,sx=r.width/c.width,sy=r.height/c.height,p=op.points[0];
  const lines=core.inlineText(textArea.value).split('\n'),needed=Math.max(100,...lines.map(line=>measure(line||' ',op.font)*sx))+12;
  textArea.style.left=(r.left-sr.left+p.x*sx)+'px';textArea.style.top=(r.top-sr.top+p.y*sy)+'px';
  textArea.style.width=Math.max(24,Math.min(needed,r.right-(r.left+p.x*sx)))+'px';textArea.style.height=Math.max(op.font*1.2*sy+4,Math.min((lines.length+1)*op.font*1.2*sy+4,r.bottom-(r.top+p.y*sy)))+'px';
  textArea.style.fontSize=(op.font*sy)+'px';textArea.style.color=op.color;
  const er=textArea.getBoundingClientRect();textHint.style.left=Math.max(4,Math.min(sr.width-280,er.left-sr.left))+'px';textHint.style.top=Math.max(4,Math.min(sr.height-28,er.bottom-sr.top+4))+'px';
 }
 function beginText(index,p){
  finishText();const previous=ops[index];if(previous&&previous.tool!=='text')return;
  const before=previous||{tool:'text',color:color.value,width:Number($('#capture-width').value),font:Math.max(12,Math.min(96,Number($('#capture-font').value)||24)),points:[{x:Math.min(c.width-12,p.x),y:Math.min(c.height-12,p.y)}],text:'',inline:true};
  selected=index;textEdit={index,before,original:before};textArea.value=before.text;$('#capture-font').value=String(before.font);$('#capture-font').hidden=false;textArea.hidden=false;textHint.hidden=false;
  positionText();render();textArea.focus();textArea.setSelectionRange(textArea.value.length,textArea.value.length);
 }
 function samplePixel(source,p){const region=core.pixelWindow(p,source.width,source.height),rgba=source.getContext('2d').getImageData(region.x,region.y,1,1).data;return{...region,rgb:[...rgba].slice(0,3),hex:'#'+[...rgba].slice(0,3).map(v=>v.toString(16).padStart(2,'0')).join('')};}
 function hideLens(){if(lens)lens.hidden=true;}
 function showLens(e,p){
  if(!lens||!base||!picking&&tool!=='select')return;const source=picking?pickerSource:full;if(!source)return;
  const sample=samplePixel(source,p),x=lensCanvas.getContext('2d'),scale=lensCanvas.width/sample.span;
  x.clearRect(0,0,lensCanvas.width,lensCanvas.height);x.fillStyle='#222';x.fillRect(0,0,lensCanvas.width,lensCanvas.height);x.imageSmoothingEnabled=false;
  x.drawImage(source,sample.sx,sample.sy,sample.width,sample.height,sample.dx*scale,sample.dy*scale,sample.width*scale,sample.height*scale);
  const middle=Math.floor(sample.span/2)*scale;x.strokeStyle='#000';x.lineWidth=3;x.strokeRect(middle,middle,scale,scale);x.strokeStyle='#fff';x.lineWidth=1;x.strokeRect(middle,middle,scale,scale);
  x.beginPath();x.moveTo(middle+scale/2,0);x.lineTo(middle+scale/2,middle-2);x.moveTo(middle+scale/2,middle+scale+2);x.lineTo(middle+scale/2,lensCanvas.height);x.moveTo(0,middle+scale/2);x.lineTo(middle-2,middle+scale/2);x.moveTo(middle+scale+2,middle+scale/2);x.lineTo(lensCanvas.width,middle+scale/2);x.stroke();
  const selection=start&&tool==='select'?core.rect(start,p,c.width,c.height):null;
  lensSize.textContent=selection?`${selection.width} × ${selection.height} · ${sample.x}, ${sample.y}`:`X ${sample.x} · Y ${sample.y}`;
  lensColor.textContent=sample.hex.toUpperCase()+' · RGB '+sample.rgb.join(', ');lens.dataset.color=sample.hex;lens.dataset.x=String(sample.x);lens.dataset.y=String(sample.y);lens.hidden=false;
  const r=$('.capture-stage').getBoundingClientRect(),pad=18,w=lens.offsetWidth,h=lens.offsetHeight;
  let left=e.clientX-r.left+pad,top=e.clientY-r.top+pad;if(left+w>r.width-6)left=e.clientX-r.left-w-pad;if(top+h>r.height-6)top=e.clientY-r.top-h-pad;
  lens.style.left=Math.max(6,Math.min(r.width-w-6,left))+'px';lens.style.top=Math.max(6,Math.min(r.height-h-6,top))+'px';
 }
 function stopPicking(){
  if(!picking)return;
  picking=false;pickerSource=null;d.dataset.picking='false';hideLens();
  tool=pickerPreviousTool;d.dataset.tool=tool;
  $('#capture-eyedropper').setAttribute('aria-pressed','false');
  status(pickerStatus);pickerStatus='';
 }
 function startPicking(){
  finishText();closePalette();if(!base||picking)return;
  pickerStatus=$('#capture-status').textContent;pickerPreviousTool=tool;
  picking=true;d.dataset.picking='true';
  pickerSource=document.createElement('canvas');pickerSource.width=c.width;pickerSource.height=c.height;const x=pickerSource.getContext('2d');x.drawImage(base,0,0);for(const op of ops)core.draw(x,op);
  $('#capture-eyedropper').setAttribute('aria-pressed','true');status('Пипетка · Нажмите на цвет снимка · Esc — отменить');c.focus();
 }
 function renderFavorites(){
  const group=palette.querySelector('.capture-swatches');group.replaceChildren();
  for(const value of favorites){const b=document.createElement('button');b.type='button';b.dataset.color=value;b.style.background=value;b.title=value.toUpperCase();b.setAttribute('aria-label','Избранный цвет '+value.toUpperCase());b.setAttribute('aria-pressed',String(color.value===value));b.onclick=()=>{setColor(value);closePalette();c.focus();};group.append(b);}
  $('#capture-pin-color').disabled=favorites.includes(color.value);
 }
 function setupMacEditor(){
  const header=$('header'),tools=$('.capture-tools'),stage=$('.capture-stage');header.insertBefore(tools,$('#capture-close'));d.insertBefore(palette,stage);$('footer').hidden=true;$('#capture-text').hidden=true;
  const control=document.createElement('label');control.className='capture-size-control';control.setAttribute('aria-label','Толщина линии');widthOutput=document.createElement('output');widthOutput.id='capture-width-value';widthOutput.setAttribute('for','capture-width');$('#capture-width').before(control);control.append(widthOutput,$('#capture-width'));sizeOutput();$('#capture-width').oninput=sizeOutput;
  $('#capture-font').setAttribute('aria-label','Размер текста в пикселях');$('#capture-font').onchange=()=>{const font=Math.max(12,Math.min(96,Number($('#capture-font').value)||24));$('#capture-font').value=String(font);if(textEdit){textEdit.before={...textEdit.before,font};positionText();}else if(ops[selected]?.tool==='text'){const before=ops[selected],after={...before,font};ops[selected]=after;remember({index:selected,before,after});render();}};
  textArea=document.createElement('textarea');textArea.id='capture-inline-text';textArea.className='capture-inline-text';textArea.hidden=true;textArea.maxLength=500;textArea.wrap='off';textArea.spellcheck=false;textArea.setAttribute('aria-label','Текст на снимке');textArea.setAttribute('aria-describedby','capture-text-hint');
  textHint=document.createElement('span');textHint.id='capture-text-hint';textHint.className='capture-text-hint';textHint.hidden=true;textHint.textContent='Enter — готово · Shift+Enter — новая строка';stage.append(textArea,textHint);
  textArea.oninput=()=>{const value=core.inlineText(textArea.value);if(value!==textArea.value)textArea.value=value;positionText();};
  textArea.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();e.stopPropagation();finishText();c.focus();}else if(e.key==='Escape'){e.preventDefault();e.stopPropagation();finishText(false);c.focus();}};
  textArea.onblur=()=>{clearTimeout(textFocusTimer);textFocusTimer=setTimeout(()=>{if(textEdit&&document.activeElement!==textArea)finishText();},0);};
  lens=document.createElement('div');lens.id='capture-pixel-lens';lens.hidden=true;lens.setAttribute('aria-hidden','true');lensCanvas=document.createElement('canvas');lensCanvas.width=132;lensCanvas.height=132;lensSize=document.createElement('strong');lensSize.className='capture-lens-size';lensColor=document.createElement('span');lensColor.className='capture-lens-color';lens.append(lensCanvas,lensSize,lensColor);stage.append(lens);
  const pick=document.createElement('button');pick.id='capture-eyedropper';pick.type='button';pick.textContent='Пипетка';pick.title='Взять исходный цвет со снимка';pick.setAttribute('aria-pressed','false');pick.onclick=()=>picking?stopPicking():startPicking();
  const pin=document.createElement('button');pin.id='capture-pin-color';pin.type='button';pin.textContent='★ В избранное';pin.onclick=()=>{const chosen=core.normalizeColor(color.value);if(!chosen)return;favorites=[chosen,...favorites.filter(value=>value!==chosen)].slice(0,12);try{localStorage.setItem(favoriteKey,JSON.stringify(favorites));}catch{}renderFavorites();};
  const actions=document.createElement('div');actions.className='capture-palette-actions';actions.append(pick,pin);palette.append(actions);palette.querySelector('.capture-swatches').setAttribute('aria-label','Избранные цвета');
  try{const saved=JSON.parse(localStorage.getItem(favoriteKey));if(Array.isArray(saved)){const values=[...new Set(saved.map(core.normalizeColor).filter(Boolean))].slice(0,12);if(values.length)favorites=values;}}catch{}
  renderFavorites();window.addEventListener('resize',()=>{positionText();hideLens();});
 }

 function finishColorEdit(){const change=colorEdit;colorEdit=null;if(change&&ops[change.index]&&ops[change.index].color!==change.before.color){remember({...change,after:ops[change.index]});render();}}
 function closePalette(){palette.hidden=true;if(colorPointer!==null&&spectrum.hasPointerCapture(colorPointer))spectrum.releasePointerCapture(colorPointer);colorPointer=null;color.setAttribute('aria-expanded','false');finishColorEdit();}
 function setColor(value,fromHSV,applyToSelection=true){
  value=core.normalizeColor(value);if(!value)return false;hsv=fromHSV||core.colorToHSV(value,hsv.h);
  color.value=value;color.querySelector('span').style.background=value;color.setAttribute('aria-label','Цвет инструмента '+value.toUpperCase());hex.value=value;hex.removeAttribute('aria-invalid');colorError.hidden=true;
  hue.value=String(Math.round(hsv.h));hue.setAttribute('aria-valuetext',Math.round(hsv.h)+'°');spectrum.style.setProperty('--capture-hue','hsl('+hsv.h+' 100% 50%)');thumb.style.left=(hsv.s*100)+'%';thumb.style.top=((1-hsv.v)*100)+'%';thumb.style.background=value;spectrum.setAttribute('aria-label','Цвет '+value.toUpperCase()+', насыщенность '+Math.round(hsv.s*100)+'%, яркость '+Math.round(hsv.v*100)+'%');
  palette.querySelectorAll('[data-color]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.color===value)));if(mac&&$('#capture-pin-color'))$('#capture-pin-color').disabled=favorites.includes(value);
  if(applyToSelection&&(tool==='move'||mac&&ops[selected]?.tool==='text')&&ops[selected]&&ops[selected].color!==value){if(!colorEdit)colorEdit={index:selected,before:ops[selected]};ops[selected]={...ops[selected],color:value};render();}return true;
 }
 function chooseHSV(next){setColor(core.colorFromHSV(next),next);}
 function spectrumPoint(e){const r=spectrum.getBoundingClientRect();if(r.width<=0||r.height<=0)return;chooseHSV({...hsv,s:Math.max(0,Math.min(1,(e.clientX-r.left)/r.width)),v:1-Math.max(0,Math.min(1,(e.clientY-r.top)/r.height))});}
 spectrum.onpointerdown=e=>{if(e.button!==0)return;e.preventDefault();spectrum.focus();colorPointer=e.pointerId;spectrum.setPointerCapture(e.pointerId);spectrumPoint(e);};spectrum.onpointermove=e=>{if(colorPointer===e.pointerId)spectrumPoint(e);};spectrum.onpointerup=e=>{if(colorPointer===e.pointerId){spectrumPoint(e);colorPointer=null;}};spectrum.onpointercancel=()=>{colorPointer=null;};spectrum.onlostpointercapture=()=>{colorPointer=null;};
 spectrum.onkeydown=e=>{const step=e.shiftKey ? .1 : .01,delta={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,step],ArrowDown:[0,-step]}[e.key];if(!delta)return;e.preventDefault();e.stopPropagation();chooseHSV({...hsv,s:Math.max(0,Math.min(1,hsv.s+delta[0])),v:Math.max(0,Math.min(1,hsv.v+delta[1]))});};
 hue.oninput=()=>chooseHSV({...hsv,h:Number(hue.value)});
 function commitHex(){const valid=setColor(hex.value);hex.setAttribute('aria-invalid',String(!valid));colorError.hidden=valid;return valid;}
 for(const value of ['#32c76a','#ee364b','#ffd43b','#3185ff','#b270ff','#ffffff','#111111','#ff9838']){const b=document.createElement('button');b.type='button';b.dataset.color=value;b.style.background=value;b.title=value;b.setAttribute('aria-label',value);b.onclick=()=>{setColor(value);closePalette();c.focus();};palette.querySelector('.capture-swatches').append(b);}
 hex.oninput=()=>{hex.removeAttribute('aria-invalid');colorError.hidden=true;if(/^#?[0-9a-f]{6}$/i.test(hex.value.trim()))setColor(hex.value);};hex.onchange=commitHex;
 hex.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();e.stopPropagation();if(commitHex()){closePalette();c.focus();}}};
 function positionPalette(){if(palette.hidden)return;const r=color.getBoundingClientRect(),dr=d.getBoundingClientRect();palette.style.left=Math.max(8,Math.min(d.clientWidth-palette.offsetWidth-8,r.left-dr.left-d.clientLeft))+'px';palette.style.top=Math.max(8,Math.min(d.clientHeight-palette.offsetHeight-8,r.bottom-dr.top-d.clientTop+6))+'px';}
 if(mac)setupMacEditor();setColor('#32c76a');color.onclick=()=>{if(picking){stopPicking();c.focus();return;}if(!palette.hidden){closePalette();return;}if((tool==='move'||mac&&ops[selected]?.tool==='text')&&ops[selected])setColor(ops[selected].color,undefined,false);palette.hidden=false;positionPalette();color.setAttribute('aria-expanded','true');spectrum.focus();};
 window.addEventListener('resize',positionPalette);
 d.addEventListener('pointerdown',e=>{if(!palette.contains(e.target)&&!color.contains(e.target))closePalette();});
 async function exportImage(action,{homeTicket,valid=()=>true}={}){
  if(!valid())throw Error('Снимок или разрешение уже изменились.');
  if(exporting||!opened)return;if(mac){finishText();stopPicking();hideLens();}else if(tool==='select'){status('Сначала выделите область или нажмите «Весь снимок»');return;}
  const owner=session;exporting=true;visualFeedback.clear();$('#capture-copy').disabled=true;$('#capture-save').disabled=true;archiveSave.disabled=true;status(action==='copy'?'Копируем снимок…':'Сохраняем PNG…');
  try{
   // Export only bitmap pixels. The shutter is a separate DOM sibling and starts
   // after the main process has confirmed the actual clipboard/file operation.
   render(false);const src=c.toDataURL('image/png');render();if(!valid())throw Error('Снимок или разрешение уже изменились.');
   const result=action==='archive'?await N.archive('edited-copy',{id:archiveId,src}):await N.capture(action,{src,...(homeTicket?{homeShell:{ticket:homeTicket}}:{})});
   if(owner!==session||!opened||!d.open)return result;
   if(result?.canceled){status('Сохранение отменено');return result;}
   if(result?.ok!==true)throw Error('Не удалось подтвердить сохранение снимка');
   status(action==='copy'?'Скопировано':action==='archive'?'Копия сохранена в архиве':'PNG сохранён');visualFeedback.show(action==='archive'?'save':action);if(mac){const badge=$('.capture-feedback-badge strong');badge.textContent='OK · '+(action==='copy'?'Скопировано':action==='archive'?'Копия сохранена':'PNG сохранён');}return result;
  }catch(e){if(owner===session&&opened){render();status(e.message);}return{error:e.message};}
  finally{if(owner===session){exporting=false;$('#capture-copy').disabled=false;$('#capture-save').disabled=false;archiveSave.disabled=false;}}
 }
 archiveSave.onclick=()=>exportImage('archive');
 $('#capture-copy').onclick=()=>exportImage('copy');$('#capture-save').onclick=()=>exportImage('save');$('#capture-close').onclick=e=>{e.preventDefault();e.stopPropagation();d.close();};
 function cancel(){if(!d.open)return;if(mac&&picking){stopPicking();c.focus();return;}if(mac&&textEdit){finishText(false);c.focus();return;}if(!palette.hidden){closePalette();color.focus();}else if(tool==='move'&&selected>=0){selected=-1;render();}else d.close();}
 d.addEventListener('cancel',e=>{e.preventDefault();cancel();});
 // Editor input belongs to the editor, not to outside-dismiss listeners for
 // the panels underneath it. Capturing listeners use the same priority lease.
 for(const type of ['pointerdown','pointerup','click','keydown','focusin','focusout'])d.addEventListener(type,e=>e.stopPropagation());
 d.addEventListener('close',()=>{if(mac){finishText(false);stopPicking();hideLens();}closePalette();visualFeedback.clear();session++;exporting=false;$('#capture-copy').disabled=false;$('#capture-save').disabled=false;archiveSave.disabled=false;opened=false;archiveId='';archiveSave.hidden=true;full=null;base=null;ops=[];undo=[];redo=[];start=null;current=null;moving=null;selected=-1;c.width=1;c.height=1;release();restore();});
 d.addEventListener('keydown',e=>{if(e.target instanceof HTMLInputElement||e.target instanceof HTMLTextAreaElement)return;if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z'){e.preventDefault();closePalette();$(e.shiftKey?'#capture-redo':'#capture-undo').click();return;}if(!palette.hidden||picking||!ops[selected]||(tool!=='move'&&!(mac&&ops[selected].tool==='text')))return;const p={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(p){e.preventDefault();const step=e.shiftKey?10:1,before=ops[selected],after=core.translate(before,p[0]*step,p[1]*step);ops[selected]=after;remember({index:selected,before,after});render();}else if(['Delete','Backspace'].includes(e.key)){e.preventDefault();remember({index:selected,before:ops[selected],after:null});ops.splice(selected,1);selected=-1;render();}});
 function feedback(){if(!opened||!d.open)return;d.dataset.captured='true';visualFeedback.show('capture');status(mac?'Снимок готов · Выделите фрагмент или выберите инструмент':'Снимок готов — выделите область');}
 async function open(kind='browser',{homeTicket,valid=()=>true}={}){
  if(busy||opened)return;
  const owner=++session,permitted=async()=>owner===session&&(!homeTicket||await valid()===true)&&owner===session;
  busy=true;homeSource='';releasePriority=priority?.begin();
  try{
   if(!await permitted())return;
   const data=await N.capture(kind,homeTicket?{homeShell:{ticket:homeTicket}}:undefined);if(!await permitted())return;
   const bitmap=await compose(data);if(!await permitted())return;
   homeSource=homeTicket&&typeof data.homeSource==='string'?data.homeSource:'';full=bitmap;
   await show(d);if(!await permitted()){if(d.open)d.close();return;}
   opened=true;reset();globalThis.MouseLocale?.apply(locale());c.focus();if(kind!=='initial')feedback();
  }finally{busy=false;if(!opened){if(homeTicket&&owner===session&&d.open)d.close();release();full=null;homeSource='';}}
 }
 async function openImage(value){
  if(!['darwin','win32','linux'].includes(N.platform)||busy||opened)return;if(!value||typeof value.id!=='string'||!/^data:image\/png;base64,/.test(value.src||''))throw Error('Снимок недоступен');
  const owner=++session;busy=true;homeSource='';archiveId=value.id;releasePriority=priority?.begin();
  try{const bitmap=await image(value.src);if(owner!==session)return;if(bitmap.naturalWidth*bitmap.naturalHeight>40000000)throw Error('Снимок слишком большой');
   full=document.createElement('canvas');full.width=bitmap.naturalWidth;full.height=bitmap.naturalHeight;full.getContext('2d').drawImage(bitmap,0,0);archiveId=value.id;archiveSave.hidden=false;
   await show(d);if(owner!==session){if(d.open)d.close();return;}opened=true;reset();selectTool('move');status('Редактирование снимка');c.focus();
  }finally{busy=false;if(!opened){release();archiveId='';archiveSave.hidden=true;full=null;}}
 }
 N.onPreviewsCleared?.(()=>{if(archiveId){session++;if(d.open)d.close();}});
 // A connector sees only the local editor identity and bitmap dimensions. It
 // cannot supply a script or read annotation text. Native export alone may
 // deliver the approved immutable PNG from its matching Home source.
 function homeTarget(){
  if(!opened||!d.open||busy||!base||start||current||moving||textEdit||picking||colorPointer!==null||colorEdit||ops.length>1000)return null;
  if(ops.reduce((n,op)=>n+op.points.length,0)>64000)return null;
  const stamp=JSON.stringify([session,archiveId,tool,selected,c.width,c.height,ops,undo.length,redo.length,
   color.value,$('#capture-width').value,$('#capture-font').value]);
  if(base!==homeBase||stamp!==homeStamp){homeBase=base;homeStamp=stamp;homeRevision++;}
  return {session,revision:homeRevision,width:c.width,height:c.height,...(homeSource?{homeSource}:{})};
 }
 async function homeAction(kind,value='',{check=async()=>true,target,ticket:homeTicket}={}){
  const pinned=target||homeTarget(),same=()=>{const next=homeTarget();return !!pinned&&!!next&&['session','revision','width','height','homeSource'].every(k=>pinned[k]===next[k]);};
  const permitted=async()=>{if(exporting||!same()||!await check()||!same())throw Error('Снимок или разрешение уже изменились.');};
  if(!['tool','region','draw','all','clear','undo','redo','copy','save'].includes(kind)||typeof value!=='string'||value.length>20000)throw Error('Неизвестная команда скриншотера.');
  await permitted();
  if(['all','clear','undo','redo','copy','save'].includes(kind)&&value)throw Error('Лишние параметры скриншотера.');
  if(kind==='tool'){
   if(!['move','select','arrow','line','text','ellipse','rect','pencil','marker'].includes(value))throw Error('Неизвестный инструмент.');
   if(value==='select')reset();else selectTool(value);c.focus();return true;
  }
  if(kind==='clear')return clearMarks();
  if(kind==='all'){crop({x:0,y:0,width:full.width,height:full.height});return true;}
  if(kind==='undo'||kind==='redo')return history(kind==='redo');
  if(kind==='region'){
   let rect;try{rect=JSON.parse(value);}catch{throw Error('Нужна область [x,y,ширина,высота] в процентах.');}
   if(!Array.isArray(rect)||rect.length!==4||!rect.every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100)||
      rect[2]<=0||rect[3]<=0||rect[0]+rect[2]>100||rect[1]+rect[3]>100)throw Error('Область выходит за исходный снимок.');
   const [x,y,w,h]=rect,r=core.rect({x:x*full.width/100,y:y*full.height/100},{x:(x+w)*full.width/100,y:(y+h)*full.height/100},full.width,full.height);
   if(r.width<8||r.height<8)throw Error('Область меньше 8 пикселей.');crop(r);return true;
  }
  if(kind==='draw'){
   let op;try{op=JSON.parse(value);}catch{throw Error('Нужны параметры разметки JSON.');}
   const keys=['tool','points','color','width','font','text'],drawTools=['arrow','line','text','ellipse','rect','pencil','marker'];
   if(!op||typeof op!=='object'||Array.isArray(op)||Object.keys(op).some(k=>!keys.includes(k))||!drawTools.includes(op.tool)||
      !Array.isArray(op.points)||!op.points.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>typeof n==='number'&&Number.isFinite(n)&&n>=0&&n<=100)))throw Error('Недопустимая разметка.');
   const count=op.points.length,free=['pencil','marker'].includes(op.tool);
   if(op.tool==='text'?count!==1:free?count<2||count>64:count!==2)throw Error('Недопустимое число точек.');
   const chosen=op.color===undefined?color.value:core.normalizeColor(op.color),width=op.width??Number($('#capture-width').value),font=op.font??Number($('#capture-font').value);
   if(!chosen||!Number.isInteger(width)||width<1||width>16||!Number.isInteger(font)||font<12||font>96)throw Error('Недопустимый цвет или размер.');
   if(op.tool==='text'?(typeof op.text!=='string'||!op.text.trim()||op.text.length>500||core.inlineText(op.text)!==op.text||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(op.text)):op.text!==undefined)throw Error('Недопустимая подпись.');
   const annotation={tool:op.tool,color:chosen,width,font,points:op.points.map(([x,y])=>({x:x*c.width/100,y:y*c.height/100})),...(op.tool==='text'?{text:op.text,inline:true}:{})};
   selectTool(op.tool);setColor(chosen,undefined,false);$('#capture-width').value=String(width);$('#capture-font').value=String(font);sizeOutput();
   add(annotation);selected=ops.length-1;render();return true;
  }
  const result=await exportImage(kind,{homeTicket,valid:same});
  if(!await check()||!same())throw Error('Снимок или разрешение уже изменились.');
  return result?.ok===true;
 }
 const api={open,openImage,cancel,feedback,homeTarget,homeAction,isOpen:()=>opened};if(N.test)api.test={compose,crop,render,getCanvas:()=>c,getOps:()=>ops,getFull:()=>full,selectTool,exportImage,getSelected:()=>selected,getTextEdit:()=>textEdit?{index:textEdit.index,value:textArea.value}:null,isPicking:()=>picking,finishText};return api;
};
