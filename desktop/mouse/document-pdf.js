'use strict';
// One rendered page is retained. Original text replacements modify PDF operators;
// optional notes/highlights remain vector additions to the original document.
let mousePDFLibraryRuntime,mousePDFExportRuntime;
function mousePDFScript(source){return new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('document-vendor/'+source,document.baseURI).href;script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('Не удалось загрузить PDF-редактор'));};document.head.append(script);});}
function mouseLoadPDFLibrary(){if(!mousePDFLibraryRuntime)mousePDFLibraryRuntime=(async()=>{if(!globalThis.PDFLib)await mousePDFScript('pdf-lib.min.js');return globalThis.PDFLib;})().catch(error=>{mousePDFLibraryRuntime=null;throw error;});return mousePDFLibraryRuntime;}
function mouseLoadPDFExportRuntime(){if(!mousePDFExportRuntime)mousePDFExportRuntime=(async()=>{await mouseLoadPDFLibrary();if(!globalThis.fontkit)await mousePDFScript('fontkit.umd.min.js');const response=await fetch(new URL('document-vendor/DejaVuSans.ttf',document.baseURI));if(!response.ok)throw Error('Не удалось загрузить шрифт PDF');return new Uint8Array(await response.arrayBuffer());})().catch(error=>{mousePDFExportRuntime=null;throw error;});return mousePDFExportRuntime;}
globalThis.createMousePDFEditor=async({host,document:doc,onChange,status,readOnly=false})=>{
 if(readOnly)return createMousePDFViewer({host,document:doc,status});
 const engine=await import('./document-vendor/pdf.mjs');engine.GlobalWorkerOptions.workerSrc=new URL('document-vendor/pdf.worker.mjs',document.baseURI).href;
 const bytes=new Uint8Array(doc.bytes),load=data=>engine.getDocument({data:data.slice(),isEvalSupported:false,enableScripting:false,maxImageSize:16000000,canvasMaxAreaInBytes:64000000,useSystemFonts:true,disableAutoFetch:true});let task=load(bytes),pdf;
 try{pdf=await task.promise;}catch(error){await task.destroy().catch(()=>{});throw error;}
 let page=Math.max(1,Math.min(pdf.numPages,Math.floor(Number(doc.view?.page)||1))),scale=Math.max(.35,Math.min(2.5,Number(doc.view?.scale)||1.1)),renderTask=null,disposed=false,epoch=0,tool=['select','edit','images'].includes(doc.view?.tool)?doc.view.tool:'select',pending=null;
 let state;const pendingText=new Map();try{state=new MousePDFEdits(doc.draft?.pdf);const staged=doc.draft?.pdf?.pending||[];if(!Array.isArray(staged)||staged.some(e=>e?.type!=='replace'))throw Error('Неверный черновик текста PDF');new MousePDFEdits({edits:[...state.edits,...staged],rotations:state.rotations});for(const entry of staged)pendingText.set(entry.sourceId,structuredClone(entry));}catch(error){await task.destroy().catch(()=>{});throw error;}const edits=state.edits,rotations=state.rotations;let renderedPage=null,inspectorPromise=null,pageInfo=null,selectedId=String(doc.view?.selectedId||''),previewKey='[]',previewWork=null,applying=false;
 host.innerHTML='<div class="document-pdf-tools"><button data-pdf="prev" type="button" aria-label="Предыдущая страница">←</button><span class="document-pdf-page"></span><button data-pdf="next" type="button" aria-label="Следующая страница">→</button><button data-pdf="minus" type="button" aria-label="Уменьшить масштаб">−</button><span class="document-pdf-scale"></span><button data-pdf="plus" type="button" aria-label="Увеличить масштаб">+</button><button data-pdf="rotate" type="button">↻ Повернуть</button><span class="document-tool-spacer"></span><button data-pdf-tool="select" type="button">Просмотр</button><button data-pdf-tool="edit" type="button">Изменить текст</button><button data-pdf-tool="text" type="button">Надпись</button><button data-pdf-tool="highlight" type="button">Маркер</button><button data-pdf-tool="pen" type="button">Перо</button><button data-pdf="undo" type="button" disabled>Отменить</button></div><div class="document-pdf-replace-panel" hidden><label>Фрагмент <select class="document-pdf-replace-choice" aria-label="Исходный текст PDF"></select></label><label class="document-pdf-replace-input">Текст <textarea class="document-pdf-replacement" rows="2" maxlength="4000" aria-label="Новый текст PDF" placeholder="Выберите текст на странице"></textarea></label><button data-pdf="replace" type="button" disabled>Применить</button><p class="document-pdf-replace-hint" role="status"></p></div><div class="document-pdf-settings" hidden><label>Надпись <input class="document-pdf-text" maxlength="4000" placeholder="Текст для добавления"></label><label>Размер <input class="document-pdf-font" type="number" min="6" max="72" value="14"></label><label>Цвет <input class="document-pdf-color" type="color" value="#24a565"></label><span>Надписи и отметки добавляются на страницу.</span></div><div class="document-pdf-scroll"><div class="document-pdf-sheet"><canvas class="document-pdf-base"></canvas><canvas class="document-pdf-ink"></canvas><div class="document-pdf-runs" hidden></div></div></div>';
 const base=host.querySelector('.document-pdf-base'),ink=host.querySelector('.document-pdf-ink'),sheet=host.querySelector('.document-pdf-sheet'),text=host.querySelector('.document-pdf-text'),font=host.querySelector('.document-pdf-font'),color=host.querySelector('.document-pdf-color'),runLayer=host.querySelector('.document-pdf-runs'),choice=host.querySelector('.document-pdf-replace-choice'),replacement=host.querySelector('.document-pdf-replacement'),hint=host.querySelector('.document-pdf-replace-hint'),applyButton=host.querySelector('[data-pdf=replace]');let viewport;
 if(globalThis.MouseNative?.test)base.dataset.workerOffMainThread=String(task._worker?.port instanceof Worker);
 function changed(){onChange();host.querySelector('[data-pdf=undo]').disabled=!state.history.length&&!pendingText.size;}
 const replacements=list=>list.filter(e=>e.type==='replace'||e.type==='image');
 const replacementKey=list=>JSON.stringify(replacements(list));
 async function fallback(out){const fontBytes=await mouseLoadPDFExportRuntime();out.registerFontkit(fontkit);return out.embedFont(fontBytes,{subset:true});}
 async function replacementBytes(list){if(!replacements(list).length)return{bytes:bytes.slice(),fallbacks:0};const library=await mouseLoadPDFLibrary(),out=await library.PDFDocument.load(bytes.slice(),{updateMetadata:false}),result=await MousePDFText.apply({document:out,edits:list,PDFLib:library,loadFallback:fallback});return{bytes:new Uint8Array(await out.save()),fallbacks:result.fallbacks};}
 async function replacePreview(data,key){const next=load(data);let document;try{document=await next.promise;}catch(error){await next.destroy().catch(()=>{});throw error;}if(disposed){await next.destroy().catch(()=>{});return;}const previousRender=renderTask;previousRender?.cancel();if(previousRender)await previousRender.promise.catch(()=>{});renderedPage?.cleanup();renderedPage=null;const old=task;task=next;pdf=document;previewKey=key;await old.destroy().catch(()=>{});if(globalThis.MouseNative?.test)base.dataset.workerOffMainThread=String(task._worker?.port instanceof Worker);}
 async function ensurePreview(){while(!disposed&&previewKey!==replacementKey(edits)){if(!previewWork){const snapshot=structuredClone(edits),key=replacementKey(snapshot);previewWork=(async()=>{const next=await replacementBytes(snapshot);await replacePreview(next.bytes,key);})().finally(()=>{previewWork=null;});}await previewWork;}}
 async function inspector(){if(!inspectorPromise)inspectorPromise=(async()=>{const library=await mouseLoadPDFLibrary();return MousePDFText.open({bytes,PDFLib:library});})().catch(error=>{inspectorPromise=null;throw error;});return inspectorPromise;}
 function appliedText(run){for(let i=edits.length-1;i>=0;i--)if(edits[i].type==='replace'&&edits[i].sourceId===run.sourceId)return edits[i].text;return run.before;}
 function currentText(run){return pendingText.get(run.sourceId)?.text??appliedText(run);}
 function stageText(){const run=pageInfo?.runs.find(r=>r.sourceId===selectedId);if(!run)return;replacement.value=replacement.value.replace(/[\r\n]+/g,' ');const entry={type:'replace',page:run.page,sourceId:run.sourceId,before:run.before,text:replacement.value},next=new Map(pendingText);if(entry.text===appliedText(run))next.delete(run.sourceId);else next.set(run.sourceId,entry);new MousePDFEdits({edits:[...edits,...next.values()],rotations});pendingText.clear();for(const [id,value]of next)pendingText.set(id,value);changed();}
 replacement.oninput=()=>{try{stageText();hint.textContent='Правка сохранена в черновике окна. «Применить» обновит страницу; «Сохранить» запишет её в PDF.';}catch(error){hint.textContent=error.message;const run=pageInfo?.runs.find(r=>r.sourceId===selectedId);if(run)replacement.value=currentText(run);}};
 function selectRun(id,focus=false){selectedId=id;const run=pageInfo?.runs.find(r=>r.sourceId===id);choice.value=id;replacement.value=run?currentText(run):'';replacement.disabled=!run||applying;applyButton.disabled=!run||applying;for(const control of runLayer.children)control.setAttribute('aria-pressed',String(control.dataset.sourceId===id));if(run){hint.textContent='Изменяется исходный текст. Размер и положение сохраняются; строки не переносятся автоматически. Для отсутствующих символов используется DejaVu Sans.';if(focus)replacement.focus();}}
 function positionRuns(){runLayer.replaceChildren();if(!viewport||!pageInfo||pageInfo.page!==page)return;for(const run of pageInfo.runs){const corners=run.corners.map(p=>viewport.convertToViewportPoint(...p)),xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]),left=Math.min(...xs),top=Math.min(...ys),width=Math.max(...xs)-left,height=Math.max(...ys)-top;if(![left,top,width,height].every(Number.isFinite))continue;const button=document.createElement('button');button.type='button';button.className='document-pdf-run';button.dataset.sourceId=run.sourceId;button.setAttribute('aria-label','Изменить: '+currentText(run));button.setAttribute('aria-pressed',String(run.sourceId===selectedId));Object.assign(button.style,{left:left+'px',top:top+'px',width:Math.max(8,width)+'px',height:Math.max(8,height)+'px'});button.onclick=()=>selectRun(run.sourceId,true);runLayer.append(button);}}
 async function inspectPage(ticket){hint.textContent='Определяем редактируемый текст…';const reader=await inspector(),info=await reader.inspectPage(page);if(disposed||ticket!==epoch)return;pageInfo=info;choice.replaceChildren();const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Выберите фрагмент на странице';choice.append(placeholder);for(let i=0;i<info.runs.length;i++){const option=document.createElement('option');option.value=info.runs[i].sourceId;option.textContent=(i+1)+'. '+currentText(info.runs[i]).slice(0,140);choice.append(option);}selectRun(info.runs.some(r=>r.sourceId===selectedId)?selectedId:'');positionRuns();if(!info.runs.length){const content=await renderedPage.getTextContent();if(disposed||ticket!==epoch)return;hint.textContent=content.items.some(i=>i.str?.trim())?'На странице есть текст со сложной кодировкой или структурой. Его исходные фрагменты пока нельзя безопасно изменить.':'На странице нет доступного текстового слоя: это может быть скан или контуры букв. Для изменения нужен OCR.';}else if(!selectedId)hint.textContent='Нажмите текст на странице или выберите фрагмент: '+info.runs.length+'.'+(info.unsupported.length||info.hasForms?' Часть сложных фрагментов может быть недоступна.':'');}
 const imgMode=document.createElement('button'),erase=document.createElement('button'),paste=document.createElement('button');
 imgMode.dataset.pdfTool='images';imgMode.textContent='Изображения';
 erase.textContent='Удалить';paste.textContent='Заменить из буфера';
 const undo=host.querySelector('[data-pdf=undo]');undo.before(imgMode,erase,paste);
 for(const b of [erase,paste])b.hidden=true;
 let imageChoice=null;
 function imgButtons(){
  erase.hidden=paste.hidden=tool!=='images';
  erase.disabled=paste.disabled=!imageChoice||applying;
 }
 function alter(entry){
  if(disposed||tool!=='images'||applying||entry.page!==page)return;
  try{state.append(entry);imageChoice=null;imgButtons();runLayer.replaceChildren();changed();safeDraw();}catch(err){status(err.message);}
 }
 erase.onclick=()=>{if(imageChoice)alter({...imageChoice,remove:true,png:''});};
 async function insertImage(file,sel){
  if(!file||!sel)return;
  const bmp=await createImageBitmap(file);
  try{
   if(bmp.width*bmp.height>16000000)throw Error('Изображение больше 16 Мп');
   const canvas=document.createElement('canvas');canvas.width=bmp.width;canvas.height=bmp.height;
   canvas.getContext('2d').drawImage(bmp,0,0);
   if(sel===imageChoice)alter({...sel,png:canvas.toDataURL('image/png')});
  }finally{bmp.close();}
 }
 paste.onclick=async()=>{
  const sel=imageChoice;
  try{
   for(const item of await navigator.clipboard.read()){
    const type=item.types.find(t=>['image/png','image/jpeg','image/webp'].includes(t));
    if(type)return await insertImage(await item.getType(type),sel);
   }
   status('Скопируйте изображение и повторите.');
  }catch{status('Выберите изображение и нажмите ⌘V или Ctrl+V.');}
 };
 host.addEventListener('paste',e=>{
  if(tool!=='images'||!imageChoice||!e.isTrusted)return;
  const f=Array.from(e.clipboardData?.files||[]).find(f=>/^image\/(png|jpeg|webp)$/.test(f.type));
  if(f){e.preventDefault();insertImage(f,imageChoice).catch(err=>status(err.message));}
 });
 host.addEventListener('keydown',e=>{
  if(tool==='images'&&imageChoice&&['Delete','Backspace'].includes(e.key)&&runLayer.contains(e.target)){
   e.preventDefault();erase.click();
  }
 });
 async function imageBoxes(ticket){
  const info=await (await inspector()).inspectPage(page);
  if(disposed||epoch!==ticket||tool!=='images')return;
  imageChoice=null;imgButtons();runLayer.replaceChildren();
  for(const obj of info.images){
   const entry=edits.findLast(e=>e.type==='image'&&e.sourceId===obj.sourceId)||
    {type:'image',page,sourceId:obj.sourceId,dx:0,dy:0,png:'',remove:false};
   if(entry.remove)continue;
   const pts=obj.corners.map(([x,y])=>viewport.convertToViewportPoint(x+entry.dx,y+entry.dy));
   const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),left=Math.min(...xs),top=Math.min(...ys);
   const b=document.createElement('button');b.className='document-pdf-run';b.type='button';
   b.setAttribute('aria-label','Изображение '+(runLayer.childElementCount+1));
   Object.assign(b.style,{left:left+'px',top:top+'px',width:(Math.max(...xs)-left)+'px',height:(Math.max(...ys)-top)+'px',touchAction:'none'});
   b.style.setProperty('cursor','move','important');
   const choose=()=>{imageChoice=entry;for(const el of runLayer.children)el.setAttribute('aria-pressed',String(el===b));imgButtons();};
   b.onfocus=choose;
   b.onpointerdown=e=>{
    if(e.button!==0)return;
    choose();b.setPointerCapture(e.pointerId);const start=point(e);
    b.onpointermove=ev=>{b.style.transform='translate('+(ev.clientX-e.clientX)+'px,'+(ev.clientY-e.clientY)+'px)';};
    b.onpointercancel=()=>{b.style.transform='';b.onpointermove=b.onpointerup=null;};
    b.onpointerup=ev=>{
     b.onpointercancel();if(Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<3)return;
     const end=point(ev);alter({...entry,dx:entry.dx+end[0]-start[0],dy:entry.dy+end[1]-start[1]});
    };
   };
   runLayer.append(b);
  }
  status(runLayer.childElementCount?'Перетащите изображение или выберите его для удаления и замены.':'На странице нет отдельных доступных изображений.');
 }

 for(const btn of host.querySelectorAll('[data-pdf-tool=text],[data-pdf-tool=highlight],[data-pdf-tool=pen]'))btn.remove();
 function setTool(value){tool=value;imageChoice=null;imgButtons();runLayer.replaceChildren();for(const control of host.querySelectorAll('[data-pdf-tool]'))control.setAttribute('aria-pressed',String(control.dataset.pdfTool===tool));ink.dataset.tool=tool;host.querySelector('.document-pdf-replace-panel').hidden=tool!=='edit';host.querySelector('.document-pdf-settings').hidden=!['text','highlight','pen'].includes(tool);runLayer.hidden=!['edit','images'].includes(tool);if(tool==='text')text.focus();if(['edit','images'].includes(tool))safeDraw();}
 function paint(){if(!viewport||disposed)return;const c=ink.getContext('2d');c.clearRect(0,0,ink.width,ink.height);const ratio=ink.width/viewport.width;c.save();c.scale(ratio,ratio);
  for(const e of [...edits,...(pending?[pending]:[])].filter(e=>e.page===page&&!['replace','image'].includes(e.type))){c.strokeStyle=c.fillStyle=e.color;c.lineWidth=(e.width||2)*scale;c.lineCap='round';c.lineJoin='round';if(e.type==='text'){c.save();c.transform(...viewport.transform);c.scale(1,-1);c.font=e.size+'px sans-serif';c.textBaseline='alphabetic';e.text.split('\n').forEach((line,i)=>c.fillText(line,e.x,-e.y+i*e.size*1.2));c.restore();}else if(e.type==='highlight'){const a=viewport.convertToViewportPoint(e.x,e.y),b=viewport.convertToViewportPoint(e.x2,e.y2);c.globalAlpha=.28;c.fillRect(Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(b[0]-a[0]),Math.abs(b[1]-a[1]));c.globalAlpha=1;}else if(e.type==='pen'&&e.points.length){c.beginPath();e.points.forEach((p,i)=>{const v=viewport.convertToViewportPoint(p[0],p[1]);if(i)c.lineTo(v[0],v[1]);else c.moveTo(v[0],v[1]);});c.stroke();}}
  c.restore();
 }
 async function draw(){const ticket=++epoch,previous=renderTask;previous?.cancel();if(previous)await previous.promise.catch(()=>{});await ensurePreview();if(ticket!==epoch||disposed)return;if(renderedPage){renderedPage.cleanup();renderedPage=null;}const p=await pdf.getPage(page);if(ticket!==epoch||disposed){p.cleanup();return;}renderedPage=p;const rotation=(p.rotate+(rotations[page]||0))%360;viewport=p.getViewport({scale,rotation});const ratio=Math.min(devicePixelRatio||1,2),pixels=viewport.width*viewport.height*ratio*ratio;if(pixels>16000000)throw Error('Уменьшите масштаб: страница слишком велика');for(const canvas of [base,ink]){canvas.width=Math.ceil(viewport.width*ratio);canvas.height=Math.ceil(viewport.height*ratio);canvas.style.width=viewport.width+'px';canvas.style.height=viewport.height+'px';}sheet.style.width=viewport.width+'px';sheet.style.height=viewport.height+'px';host.querySelector('.document-pdf-page').textContent=page+' / '+pdf.numPages;host.querySelector('.document-pdf-scale').textContent=Math.round(scale*100)+'%';host.querySelector('[data-pdf=prev]').disabled=page<=1;host.querySelector('[data-pdf=next]').disabled=page>=pdf.numPages;
  renderTask=p.render({canvasContext:base.getContext('2d'),viewport,transform:ratio===1?null:[ratio,0,0,ratio,0,0]});try{await renderTask.promise;}catch(e){if(e.name!=='RenderingCancelledException')throw e;}if(ticket===epoch){paint();if(tool==='edit')await inspectPage(ticket);else if(tool==='images')await imageBoxes(ticket);}
 }
 const safeDraw=()=>void draw().catch(e=>{if(!disposed){hint.textContent=e.message;status(e.message);}});
 host.querySelectorAll('[data-pdf]').forEach(b=>b.onclick=()=>{const a=b.dataset.pdf;if(a==='replace'||applying)return;if(a==='prev')page=Math.max(1,page-1);if(a==='next')page=Math.min(pdf.numPages,page+1);if(a==='minus')scale=Math.max(.35,Math.round((scale-.15)*100)/100);if(a==='plus')scale=Math.min(2.5,Math.round((scale+.15)*100)/100);if(a==='rotate'){state.rotate(page);changed();}if(a==='undo'){if(pendingText.size){pendingText.clear();changed();}else{const previous=state.undo();if(!previous)return;page=previous;changed();}}safeDraw();});
 choice.onchange=()=>selectRun(choice.value,true);
 applyButton.onclick=async()=>{if(applying||disposed)return;try{stageText();if(!pendingText.size)return;applying=true;applyButton.disabled=true;replacement.disabled=true;hint.textContent='Применяем замену к исходному PDF…';const staged=[...pendingText.values()],proposed=[...edits,...staged],next=await replacementBytes(proposed);if(disposed)return;await replacePreview(next.bytes,replacementKey(proposed));if(disposed)return;for(const entry of staged)state.append(entry);pendingText.clear();changed();await draw();status(next.fallbacks?'Исходный текст заменён. Для новых символов применён DejaVu Sans.':'Исходный текст заменён; остальные элементы страницы сохранены.');}catch(error){if(!disposed){hint.textContent=error.message;status(error.message);}}finally{applying=false;if(!disposed){replacement.disabled=false;applyButton.disabled=!selectedId;}}};
 host.querySelectorAll('[data-pdf-tool]').forEach(b=>b.onclick=()=>{if(!applying)setTool(b.dataset.pdfTool);});
 const point=e=>{const r=ink.getBoundingClientRect();return viewport.convertToPdfPoint((e.clientX-r.left)*viewport.width/r.width,(e.clientY-r.top)*viewport.height/r.height);};
 ink.onpointerdown=e=>{if(e.button!==0||['select','edit','images'].includes(tool)||!viewport)return;if(edits.length>=1000){status('Сохраните документ: предел 1000 отметок');return;}e.preventDefault();const [x,y]=point(e);if(tool==='text'){if(!text.value.trim()){status('Введите текст, затем нажмите на страницу');return;}try{state.append({type:'text',page,x,y,text:text.value.slice(0,4000),size:Math.max(6,Math.min(72,Number(font.value)||14)),color:color.value});}catch(error){status(error.message);return;}changed();paint();return;}ink.setPointerCapture(e.pointerId);pending=tool==='highlight'?{type:tool,page,x,y,x2:x,y2:y,color:color.value}:{type:tool,page,points:[[x,y]],width:2/scale,color:color.value};};
 ink.onpointermove=e=>{if(!pending)return;const p=point(e);if(pending.type==='highlight'){pending.x2=p[0];pending.y2=p[1];}else if(pending.points.length<2000&&state.points+pending.points.length<MousePDFEdits.MAX_POINTS)pending.points.push(p);paint();};
 const finish=()=>{if(!pending)return;try{state.append(pending);changed();}catch(error){status(error.message);}pending=null;paint();};ink.onpointerup=finish;ink.onpointercancel=()=>{pending=null;paint();};
 // Set initial UI without starting a second render concurrently with startup.
 for(const control of host.querySelectorAll('[data-pdf-tool]'))control.setAttribute('aria-pressed',String(control.dataset.pdfTool===tool));ink.dataset.tool=tool;host.querySelector('.document-pdf-replace-panel').hidden=tool!=='edit';host.querySelector('.document-pdf-settings').hidden=!['text','highlight','pen'].includes(tool);runLayer.hidden=!['edit','images'].includes(tool);
 host.querySelector('[data-pdf=undo]').disabled=!state.history.length&&!pendingText.size;
 try{await draw();}catch(error){disposed=true;renderTask?.cancel();renderedPage?.cleanup();await task.destroy().catch(()=>{});throw error;}status('PDF · '+pdf.numPages+' стр. · «Изменить текст» — правка исходных фрагментов; «Надпись» — добавление текста.');
 async function exportChanges(){
  if(applying)throw Error('Дождитесь применения замены текста');const allEdits=[...edits,...pendingText.values()];new MousePDFEdits({edits:allEdits,rotations});if(!allEdits.length&&!Object.values(rotations).some(Boolean))return{bytes:bytes.slice()};
  const library=await mouseLoadPDFLibrary(),{PDFDocument,rgb,degrees}=library,out=await PDFDocument.load(bytes.slice(),{updateMetadata:false});await MousePDFText.apply({document:out,edits:allEdits,PDFLib:library,loadFallback:fallback});const embedded=edits.some(e=>e.type==='text')?await fallback(out):null;
  const toColor=hex=>rgb(parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255);
  for(const [n,value]of Object.entries(rotations)){const target=out.getPage(Number(n)-1);target.setRotation(degrees((target.getRotation().angle+value)%360));}
  for(const e of edits){if(['replace','image'].includes(e.type))continue;const target=out.getPage(e.page-1),colour=toColor(e.color);if(e.type==='text'){const lines=e.text.split('\n');for(let i=0;i<lines.length;i++)target.drawText(lines[i],{x:e.x,y:e.y-i*e.size*1.2,size:e.size,font:embedded,color:colour});}else if(e.type==='highlight')target.drawRectangle({x:Math.min(e.x,e.x2),y:Math.min(e.y,e.y2),width:Math.abs(e.x2-e.x),height:Math.abs(e.y2-e.y),color:colour,opacity:.28});else if(e.type==='pen')for(let i=1;i<e.points.length;i++)target.drawLine({start:{x:e.points[i-1][0],y:e.points[i-1][1]},end:{x:e.points[i][0],y:e.points[i][1]},thickness:e.width,color:colour});}
  return{bytes:new Uint8Array(await out.save())};
 }
 return{exportChanges,getView:()=>({page,scale,tool,selectedId}),getDraft:()=>({pdf:{...state.snapshot(),pending:structuredClone([...pendingText.values()])}}),dispose(){disposed=true;epoch++;renderTask?.cancel();renderedPage?.cleanup();void task.destroy();void inspectorPromise?.then(reader=>reader.dispose()).catch(()=>{});host.replaceChildren();}};
};
