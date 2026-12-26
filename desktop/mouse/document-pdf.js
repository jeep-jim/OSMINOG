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
 const past=[],future=[];
 function captureEdit(){return {page,edits:edits.slice(),rotations:{...rotations},pictures:pictures.map(p=>({...p}))}}
 function changed(staging=false){if(translation)resetTranslation();
  if(!staging){
   const keys=new Set();
   for(let i=edits.length-1;i>=0;i--){const id=edits[i].sourceId;if(!id)continue;if(keys.has(id))edits.splice(i,1);else keys.add(id)}
   state.characters=edits.reduce((n,e)=>n+(e.text?.length||0)+(e.before?.length||0),0);
   past.push(lastEdit);future.length=0;lastEdit=captureEdit()}
  onChange();undo.disabled=!past.length&&!pendingText.size;
 }
 async function navigateHistory(redo){clearPick();if(translation)resetTranslation();
  if(applying)await inFlight;
  if(disposed||applying)return;
  const from=redo?future:past,to=redo?past:future;
  if(pendingText.size){if(!redo){const staged=captureEdit();staged.edits.push(...pendingText.values());future.push(staged);pendingText.clear();onChange();safeDraw()}return}
  if(!from.length)return;
  const restore=from.pop(),next=new MousePDFEdits(restore);
  to.push(captureEdit());page=restore.page;
  edits.splice(0,edits.length,...next.edits);state.points=next.points;state.characters=next.characters;state.history.length=0;
  if(page!==slots.find(s=>s.contains(sheet))?.n)scroll.scrollTop=slots[page-1].offsetTop-deck.offsetTop;
  for(const k of Object.keys(rotations))delete rotations[k];Object.assign(rotations,next.rotations);
  pictures.splice(0,pictures.length,...restore.pictures.map(p=>({...p})));lastEdit=captureEdit();selectedId='';imageChoice=null;undo.disabled=!past.length;onChange();safeDraw()
 }
 const replacements=list=>list.filter(e=>e.type==='replace'||e.type==='image'||e.type==='grid'||e.type==='fill');
 const replacementKey=list=>JSON.stringify([...replacements(list),...pictures]);
 async function fallback(out){const fontBytes=await mouseLoadPDFExportRuntime();out.registerFontkit(fontkit);return out.embedFont(fontBytes,{subset:true});}
 async function replacementBytes(list){if(!replacements(list).length&&!pictures.length)return{bytes:bytes.slice(),fallbacks:0};const library=await mouseLoadPDFLibrary(),out=await library.PDFDocument.load(bytes.slice(),{updateMetadata:false}),result=await MousePDFText.apply({document:out,edits:list,PDFLib:library,loadFallback:fallback,pictures});return{bytes:new Uint8Array(await out.save()),fallbacks:result.fallbacks};}
 async function replacePreview(data,key){const next=load(data);let document;try{document=await next.promise;}catch(error){await next.destroy().catch(()=>{});throw error;}if(disposed){await next.destroy().catch(()=>{});return;}const previousRender=renderTask;previousRender?.cancel();if(previousRender)await previousRender.promise.catch(()=>{});renderedPage?.cleanup();renderedPage=null;const old=task;task=next;pdf=document;previewGeneration++;previewKey=key;await old.destroy().catch(()=>{});if(globalThis.MouseNative?.test)base.dataset.workerOffMainThread=String(task._worker?.port instanceof Worker);}
 async function ensurePreview(){while(!disposed&&previewKey!==replacementKey(edits)){if(!previewWork){const snapshot=structuredClone(edits),key=replacementKey(snapshot);previewWork=(async()=>{const next=await replacementBytes(snapshot);await replacePreview(next.bytes,key);})().finally(()=>{previewWork=null;});}await previewWork;}}
 async function inspector(){if(!inspectorPromise)inspectorPromise=(async()=>{const library=await mouseLoadPDFLibrary();return MousePDFText.open({bytes,PDFLib:library});})().catch(error=>{inspectorPromise=null;throw error;});return inspectorPromise;}
 function appliedText(run){for(let i=edits.length-1;i>=0;i--)if(edits[i].type==='replace'&&edits[i].sourceId===run.sourceId)return edits[i].text;return run.before;}
 function currentText(run){return pendingText.get(run.sourceId)?.text??appliedText(run);}
 function stageText(){const run=pageInfo?.runs.find(r=>r.sourceId===selectedId);if(!run)return;replacement.value=replacement.value.replace(/[\r\n]+/g,' ');const entry={type:'replace',page:run.page,sourceId:run.sourceId,before:run.before,dx:edits.findLast(e=>e.sourceId===run.sourceId)?.dx||0,dy:edits.findLast(e=>e.sourceId===run.sourceId)?.dy||0,size:activeSize??run.state.size,text:replacement.value},next=new Map(pendingText);if(entry.text===appliedText(run)&&entry.size===(edits.findLast(e=>e.sourceId===run.sourceId)?.size??run.state.size))next.delete(run.sourceId);else next.set(run.sourceId,entry);new MousePDFEdits({edits:[...edits,...next.values()],rotations});pendingText.clear();for(const [id,value]of next)pendingText.set(id,value);changed(true);}
 replacement.oninput=()=>{try{stageText();hint.textContent='Правка сохранена в черновике окна. «Применить» обновит страницу; «Сохранить» запишет её в PDF.';}catch(error){hint.textContent=error.message;const run=pageInfo?.runs.find(r=>r.sourceId===selectedId);if(run)replacement.value=currentText(run);}};
 function selectRun(id,focus=false){selectedId=id;const run=pageInfo?.runs.find(r=>r.sourceId===id);choice.value=id;replacement.value=run?currentText(run):'';replacement.disabled=!run||applying;applyButton.disabled=!run||applying;for(const control of runLayer.children)control.setAttribute('aria-pressed',String(control.dataset.sourceId===id));if(run){hint.textContent='Изменяется исходный текст. Размер и положение сохраняются; строки не переносятся автоматически. Для отсутствующих символов используется DejaVu Sans.';if(focus)replacement.focus();}}
 function positionRuns(){runLayer.replaceChildren();if(!viewport||!pageInfo||pageInfo.page!==page)return;for(const run of pageInfo.runs){const saved=edits.findLast(e=>e.sourceId===run.sourceId);
 if(saved?.type==='replace'&&saved.text==='')continue;
 const corners=MousePDFText.editedCorners(pageInfo,run,saved).map(p=>viewport.convertToViewportPoint(...p)),xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]),left=Math.min(...xs),top=Math.min(...ys),width=Math.max(...xs)-left,height=Math.max(...ys)-top;if(![left,top,width,height].every(Number.isFinite))continue;const button=document.createElement('button');button.type='button';button.className='document-pdf-run';button.dataset.sourceId=run.sourceId;button.setAttribute('aria-label','Изменить: '+currentText(run));button.setAttribute('aria-pressed',String(run.sourceId===selectedId));Object.assign(button.style,{left:left+'px',top:top+'px',width:Math.max(8,width)+'px',height:Math.max(8,height)+'px'});const prior=edits.findLast(e=>e.sourceId===run.sourceId),dx=prior?.dx||0,dy=prior?.dy||0;
 const a=viewport.convertToViewportPoint(0,0),z=viewport.convertToViewportPoint(dx,dy),rect={left:left+z[0]-a[0],top:top+z[1]-a[1],width,height};
 button.style.left=rect.left+'px';button.style.top=rect.top+'px';
 bind(button,run.sourceId,'run',run);
 button.dataset.w=width;button.dataset.h=height;button.onclick=e=>{if(tool==='edit'&&!chosen.has(run.sourceId)&&!e.ctrlKey&&!e.metaKey)inline(run,rect,e)};button.ondblclick=e=>{if(tool==='select')inline(run,rect,e)};runLayer.append(button);}}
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
  if(disposed||applying||entry.page!==page)return;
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
 let pasteWork=Promise.resolve();
 const pasteEvents=new AbortController();document.addEventListener('paste',e=>{
  if(!e.defaultPrevented&&e.isTrusted&&!translation&&host.contains(e.target)&&e.target.closest?.('.inlineBox')&&!e.clipboardData?.getData('text/plain')){
   const file=Array.from(e.clipboardData?.files||[]).find(f=>/^image\/(png|jpeg|webp)$/.test(f.type));
   if(file){
    e.preventDefault();e.stopImmediatePropagation();
    const p=page,box=e.target.closest('.inlineBox').getBoundingClientRect(),r=sheet.getBoundingClientRect();
    flushInline?.();pasteWork=Promise.resolve(inFlight).then(()=>{if(!disposed&&page===p)return addPicture(file,[box.left-r.left,box.top-r.top])});return
   }
  }
  if(e.defaultPrevented||e.target.closest?.('textarea,input,[contenteditable=true]')||(!host.contains(e.target)&&document.querySelectorAll('.document-editor-host').length>1))return;
  if(translation||!host.isConnected||!host.getClientRects().length||!e.isTrusted)return;
  const f=Array.from(e.clipboardData?.files||[]).find(f=>/^image\/(png|jpeg|webp)$/.test(f.type));
  if(f){e.preventDefault();e.stopImmediatePropagation();pasteWork=addPicture(f);}
 },{signal:pasteEvents.signal});
 host.addEventListener('keydown',e=>{
  if(imageChoice&&['Delete','Backspace'].includes(e.key)&&runLayer.contains(e.target)){
   e.preventDefault();erase.click();
  }
 });
 async function imageBoxes(ticket){
  const info=await (await inspector()).inspectPage(page);
  if(disposed||epoch!==ticket)return;
  imageChoice=null;imgButtons();runLayer.querySelectorAll('.document-pdf-run:not([data-source-id])').forEach(b=>b.remove());
  for(const obj of info.images){
   const entry=edits.findLast(e=>e.type==='image'&&e.sourceId===obj.sourceId)||
    {type:'image',page,sourceId:obj.sourceId,dx:0,dy:0,png:'',remove:false};
   if(entry.remove)continue;
   const pts=corners(imgRect(entry,obj)).map(p=>viewport.convertToViewportPoint(...p));
   const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),left=Math.min(...xs),top=Math.min(...ys);
   const b=document.createElement('button');b.className='document-pdf-run';b.type='button';
   b.setAttribute('aria-label','Изображение '+(runLayer.childElementCount+1));
   Object.assign(b.style,{left:left+'px',top:top+'px',width:(Math.max(...xs)-left)+'px',height:(Math.max(...ys)-top)+'px',touchAction:'none'});
   b.style.setProperty('cursor','move','important');if(['edit','pen','translate','highlight'].includes(tool))b.style.pointerEvents='none';
   bind(b,entry.sourceId,'image',entry,obj);
   runLayer.append(b);
  }
  status('PDF · '+page+' / '+pdf.numPages);
 }

 for(const btn of host.querySelectorAll('[data-pdf-tool=text],[data-pdf-tool=highlight],[data-pdf-tool=pen]'))btn.remove();
 function setTool(value){tool=value;if(chosen.size)sheet.focus({preventScroll:true});imageChoice=null;imgButtons();runLayer.replaceChildren();for(const control of host.querySelectorAll('[data-pdf-tool]'))control.setAttribute('aria-pressed',String(control.dataset.pdfTool===tool));ink.dataset.tool=tool;host.querySelector('.document-pdf-replace-panel').hidden=tool!=='edit';host.querySelector('.document-pdf-settings').hidden=!['text','highlight','pen'].includes(tool);runLayer.hidden=false;if(tool==='text')text.focus();safeDraw();}
 function paint(){if(!viewport||disposed)return;const c=ink.getContext('2d');c.clearRect(0,0,ink.width,ink.height);const ratio=ink.width/viewport.width;c.save();c.scale(ratio,ratio);
  for(const e of [...edits,...(pending?[pending]:[])].filter(e=>e.page===page&&!['replace','image','grid','fill'].includes(e.type))){c.strokeStyle=c.fillStyle=e.color;c.lineWidth=(e.width||2)*scale;c.lineCap='round';c.lineJoin='round';if(e.type==='text'){c.save();c.transform(...viewport.transform);c.scale(1,-1);c.font=e.size+'px sans-serif';c.textBaseline='alphabetic';e.text.split('\n').forEach((line,i)=>c.fillText(line,e.x,-e.y+i*e.size*1.2));c.restore();}else if(e.type==='highlight'){const a=viewport.convertToViewportPoint(e.x,e.y),b=viewport.convertToViewportPoint(e.x2,e.y2);c.globalAlpha=.28;c.fillRect(Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.abs(b[0]-a[0]),Math.abs(b[1]-a[1]));c.globalAlpha=1;}else if(e.type==='pen'&&e.points.length){c.beginPath();e.points.forEach((p,i)=>{const v=viewport.convertToViewportPoint(p[0],p[1]);if(i)c.lineTo(v[0],v[1]);else c.moveTo(v[0],v[1]);});c.stroke();}}
  c.restore();
 }
 async function draw(){pages.querySelector('[aria-pressed=true]')?.removeAttribute('aria-pressed');pages.children[page-1]?.setAttribute('aria-pressed','true');const ticket=++epoch,previous=renderTask;previous?.cancel();if(previous)await previous.promise.catch(()=>{});await ensurePreview();if(ticket!==epoch||disposed)return;if(renderedPage){renderedPage.cleanup();renderedPage=null;}const p=await pdf.getPage(page);if(ticket!==epoch||disposed){p.cleanup();return;}renderedPage=p;const rotation=(p.rotate+(rotations[page]||0))%360;viewport=p.getViewport({scale,rotation});const ratio=Math.min(devicePixelRatio||1,2,Math.sqrt(16000000/(viewport.width*viewport.height)));
 const buffer=document.createElement('canvas');buffer.width=Math.ceil(viewport.width*ratio);buffer.height=Math.ceil(viewport.height*ratio);
 host.querySelector('.document-pdf-page').textContent=page+' / '+pdf.numPages;host.querySelector('.document-pdf-scale').textContent=Math.round(scale*100)+'%';host.querySelector('[data-pdf=prev]').disabled=page<=1;host.querySelector('[data-pdf=next]').disabled=page>=pdf.numPages;
  renderTask=p.render({canvasContext:buffer.getContext('2d'),viewport,transform:ratio===1?null:[ratio,0,0,ratio,0,0]});try{await renderTask.promise;}catch(e){if(e.name!=='RenderingCancelledException')throw e;}if(ticket===epoch){
 const slot=slots[page-1],natural=p.getViewport({scale:1});slot.w=natural.width;slot.h=natural.height;dimensions(slot);moveSheet(page);
 sheet.style.transform='';for(const c of [base,ink]){c.width=buffer.width;c.height=buffer.height;c.style.width=viewport.width+'px';c.style.height=viewport.height+'px'}
 base.getContext('2d').drawImage(buffer,0,0);sheet.style.width=viewport.width+'px';sheet.style.height=viewport.height+'px';
 if(currentSheet!==page){clearPick();currentSheet=page}
 objects.clear();runLayer.replaceChildren();paint();
 if(tool!=='translate'||chosen.size)await inspectPage(ticket);
 if(ticket===epoch)await imageBoxes(ticket);
 if(ticket===epoch){
  showPictures();marks();if(pageInfo?.page===page)drawGrid(pageInfo);
  for(const k of chosen.keys())if(!objects.has(k))chosen.delete(k);
  decorate()
 }}
 }
 const safeDraw=()=>void draw().catch(e=>{if(!disposed){hint.textContent=e.message;status(e.message);}});
 host.querySelectorAll('[data-pdf]').forEach(b=>b.onclick=()=>{const a=b.dataset.pdf;if(a==='replace'||applying)return;if(a==='prev')page=Math.max(1,page-1);if(a==='next')page=Math.min(pdf.numPages,page+1);if(a==='minus')scale=Math.max(.35,Math.round((scale-.15)*100)/100);if(a==='plus')scale=Math.min(2.5,Math.round((scale+.15)*100)/100);if(a==='rotate'){state.rotate(page);changed();}if(a==='undo'){if(pendingText.size){pendingText.clear();changed();}else{const previous=state.undo();if(!previous)return;page=previous;changed();}}safeDraw();});
 choice.onchange=()=>selectRun(choice.value,true);
 applyButton.onclick=async()=>{if(applying||disposed)return;try{if(!pendingText.size)return;applying=true;applyButton.disabled=true;replacement.disabled=true;hint.textContent='Применяем замену к исходному PDF…';const staged=[...pendingText.values()],proposed=[...edits,...staged],next=await replacementBytes(proposed);if(disposed)return;await replacePreview(next.bytes,replacementKey(proposed));if(disposed)return;for(const entry of staged)state.append(entry);pendingText.clear();changed();await draw();status(next.fallbacks?'Исходный текст заменён. Для новых символов применён DejaVu Sans.':'Исходный текст заменён; остальные элементы страницы сохранены.');}catch(error){if(!disposed){hint.textContent=error.message;status(error.message);}}finally{applying=false;if(!disposed){replacement.disabled=false;applyButton.disabled=!selectedId;}}};
 host.querySelectorAll('[data-pdf-tool]').forEach(b=>b.onclick=()=>{if(!applying)setTool(b.dataset.pdfTool);});
 const point=e=>{const r=ink.getBoundingClientRect();return viewport.convertToPdfPoint((e.clientX-r.left)*viewport.width/r.width,(e.clientY-r.top)*viewport.height/r.height);};
 ink.onpointerdown=e=>{if(e.button!==0||['select','edit','images'].includes(tool)||!viewport)return;if(edits.length>=1000){status('Сохраните документ: предел 1000 отметок');return;}e.preventDefault();const [x,y]=point(e);if(tool==='text'){if(!text.value.trim()){status('Введите текст, затем нажмите на страницу');return;}try{state.append({type:'text',page,x,y,text:text.value.slice(0,4000),size:Math.max(6,Math.min(72,Number(font.value)||14)),color:color.value});}catch(error){status(error.message);return;}changed();paint();return;}ink.setPointerCapture(e.pointerId);pending=['highlight','translate'].includes(tool)?{type:'highlight',page,x,y,x2:x,y2:y,color:color.value}:{type:tool,page,points:[[x,y]],width:2/scale,color:color.value};};
 ink.onpointermove=e=>{if(!pending)return;const p=point(e);if(pending.type==='highlight'){pending.x2=p[0];pending.y2=p[1];}else if(tool==='pen'){const [x,y]=pending.points[0];pending.points[1]=Math.abs(p[0]-x)>Math.abs(p[1]-y)?[p[0],y]:[x,p[1]]}else if(pending.points.length<2000&&state.points+pending.points.length<MousePDFEdits.MAX_POINTS)pending.points.push(p);paint();};
 function marks(){
  runLayer.querySelectorAll('.pdfMark').forEach(b=>b.remove());
  if(tool==='translate'&&!chosen.size)return;
  for(const [key,o] of objects)if(o.kind==='mark')objects.delete(key);
  for(const e of edits.filter(e=>e.page===page&&e.type==='text')){
   const ctx=ink.getContext('2d');ctx.save();ctx.font=e.size+'px sans-serif';
   const lines=e.text.split('\n'),w=Math.max(4,...lines.map(s=>ctx.measureText(s).width));ctx.restore();
   const [x,y,r,t]=screen([e.x,e.y-e.size*(lines.length*1.2-1),e.x+w,e.y+e.size]);
   const b=document.createElement('button');b.className='document-pdf-run pdfMark pdfTextMark';b.type='button';b.title='Править текст · Копировать как изображение';
   Object.assign(b.style,{left:x+'px',top:y+'px',width:(r-x)+'px',height:(t-y)+'px'});
   bind(b,e.uid??=newId(),'mark',e);runLayer.append(b);
  }
  for(const e of edits.filter(e=>e.page===page&&['highlight','pen'].includes(e.type))){
   const line=e.type==='pen',a=viewport.convertToViewportPoint(...(line?e.points[0]:[e.x,e.y])),z=viewport.convertToViewportPoint(...(line?e.points.at(-1):[e.x2,e.y2]));
   const b=document.createElement('button'),x=z[0]-a[0],y=z[1]-a[1];b.className='document-pdf-run pdfMark';b.title='Перетащить · Delete для удаления';
   Object.assign(b.style,{left:(line?a[0]:Math.min(a[0],z[0]))+'px',top:(line?a[1]-4:Math.min(a[1],z[1]))+'px',width:(line?Math.hypot(x,y):Math.abs(x))+'px',height:line?'8px':Math.abs(y)+'px',transformOrigin:'left center',transform:line?'rotate('+Math.atan2(y,x)+'rad)':''});
   bind(b,e.uid??=newId(),'mark',e);
   runLayer.append(b);
  }
 }
 const finish=()=>{if(!pending)return;if(tool==='translate'){translate(pending).catch(e=>status(e.message));pending=null;paint();return}try{
  if(pending.points?.length===1){pending=null;paint();return}
  pending.uid=newId();state.append(pending);changed();
  const id=pending.uid;pending=null;paint();marks();clearPick();if(objects.has(id))chosen.set(id,objects.get(id));decorate();sheet.focus({preventScroll:true});
 }catch(error){pending=null;status(error.message);}};ink.onpointerup=finish;ink.onpointercancel=()=>{pending=null;paint();};
 const scroll=sheet.parentElement,rail=document.createElement('aside'),pages=document.createElement('div'),bar=document.createElement('nav'),foot=document.createElement('div');
 const style=document.createElement('style');
 style.textContent=`
 .pane[data-pdf-native]>.pane-head{display:flex!important;align-items:center}
 .pane[data-pdf-native]>.pane-head>:not(.pdf-history):not(.activeDocumentName):not([data-pane-action=fullscreen]):not([data-pane-action=remove]){display:none!important}
 .pane[data-pdf-native]>.pane-head>[data-pane-action=fullscreen]{margin-left:auto!important}
 .pane-head .pdf-history{display:none!important}
 .pane[data-pdf-native]>.pane-head>.pdf-history{display:inline-flex!important;align-items:center;justify-content:center;font-size:19px;flex:0 0 25px}
 .document-pane:has(.pdfdesk) .document-notice,.pdfdesk>:is(.document-pdf-tools,.document-pdf-settings,.document-pdf-replace-panel){display:none!important}
 .document-pane:has(.pdfdesk) .document-save-main{background:#12834e!important;color:white!important;font-size:14px;padding:9px 22px;border-radius:10px;order:5}
 .pdfdesk{flex-direction:row!important}.pdfdesk aside{width:168px;display:flex;flex-direction:column}.pdfdesk aside>div:first-child{overflow:auto;flex:1}
 .pdfdesk aside>div:last-child,.pdfdesk nav{display:flex;align-items:center;justify-content:space-around;padding:6px;font-size:12px}
 .pdfdesk nav{flex-direction:column;width:50px;overflow:auto;justify-content:flex-start;gap:6px}
 .pdfdesk button:not(.document-pdf-run){color:inherit;background:transparent;border:0;border-radius:8px;padding:7px;cursor:pointer;font-size:17px}
 .pdfdesk button:hover,.pdfdesk button[aria-pressed=true]{background:#26af7744!important}
 .pdfdesk aside canvas{display:block;width:100%;box-shadow:0 2px 7px #0004}
 .pdfdesk .document-pdf-run.objPicked{outline:1.5px solid #159962!important;background:#15996212!important}
 .pdfdesk .document-pdf-sheet:focus{outline:none}
 .pdfdesk .document-pdf-run{border:0!important}.pdfdesk .document-pdf-run:hover{outline:1px solid #19af79}
 .pdfdesk .document-pdf-scroll{min-width:0}
 .pdfdesk .inlineBox{position:absolute;pointer-events:auto;z-index:9;background:white;color:black;outline:1px solid #159962}
 .inlineBox input{color:black!important;background:white!important;border:0!important;padding:0!important;min-width:0}
 .inlineBox div{position:absolute;display:flex;align-items:center;background:white;box-shadow:0 2px 12px #0003;border-radius:6px}
 .pdfdesk .placed{position:absolute;pointer-events:auto;cursor:move;touch-action:none;z-index:3}.placed:focus{outline:2px solid #159962}
 .pane[data-pdf-native]>.pane-head>.pdf-history{font-size:12px!important;flex:0 0 auto!important;padding:4px 10px!important;width:auto!important;gap:6px;border-radius:8px;background:#8195ac18;white-space:nowrap;align-items:center}
 .pdfdesk aside>div:last-child{margin-top:auto;flex:none}
 .pdfdesk nav{flex:none;box-sizing:border-box}
 .pdfdesk nav button{display:flex;align-items:center;justify-content:center;gap:10px;flex:none}
 .pdfdesk nav button span{display:none}
 .pdfdesk nav.wide{width:196px;align-items:stretch}
 .pdfdesk nav.wide button{justify-content:flex-start}
 .pdfdesk nav.wide span{display:block;font-size:12px}
 .pdfdesk nav button:last-child{margin-top:auto;position:sticky;bottom:0;background:var(--panel)}
 .pdfdesk .inlineBox{display:flex;align-items:center;line-height:1;box-sizing:border-box}
 .pdfdesk .freeText{z-index:20;display:block}.pdfdesk .freeText textarea{border-radius:0!important;box-shadow:none!important}.pdfdesk .inlineBox div button{font-size:12px}
 .pdfdesk .inlineBox>input{flex:none;box-sizing:border-box;outline:none;border-radius:0;box-shadow:none}
 .pdfdesk .inlineBox div{padding:3px;white-space:nowrap;gap:3px}
 .pdfdesk .inlineBox select{max-width:160px;border:none;background:#f0f4f8;color:#162636;padding:5px;border-radius:4px}
 .pdfdesk .inlineBox div input{width:57px;text-align:center;font-size:12px}
 .pdfdesk .pdfGrid:hover,.pdfdesk .pdfGrid:focus{background:#ea695970!important;outline:1px solid #d45547;cursor:pointer}
 .pdfdesk .translator{color:var(--text);background:var(--panel);border:1px solid var(--line);border-radius:18px;box-shadow:0 15px 80px #0005;padding:20px;width:min(900px,88vw)}
 .pdf-language-strip:not([hidden]){display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:8px 14px;background:var(--panel);color:var(--text);font-size:12px;border-block:1px solid var(--line)}
 .pdf-language-strip span{flex:1;min-width:125px}
 .pdf-language-strip :is(button,select){font:inherit;color:inherit;background:#8295ae25;padding:7px 10px;border:0;border-radius:8px;cursor:pointer}
 .pdf-language-strip [data-all]{background:#12834e;color:#fff}
 .pdf-language-strip [hidden]{display:none!important}
 .pdf-language-strip [data-dismiss],.pdfdesk .translator [data-close]{font:22px/1 system-ui!important;width:32px;height:32px;padding:0!important;background:transparent!important;cursor:pointer}
 .pdfdesk .translator [data-close]:hover,.pdf-language-strip [data-dismiss]:hover{background:#8998a83d!important}
 .pdfdesk .translator button:disabled{opacity:.55;cursor:default}
 .pdf-reading{position:absolute;inset:0;z-index:12;overflow:hidden;user-select:text}
 .pdf-reading span{position:absolute;white-space:nowrap;display:block;transform-origin:0 0;text-align:left;background:white;color:#111;cursor:text}
 .pdf-reading span:hover{background:#e0f8ec}
 .pdf-reading-mode .document-pdf-sheet{pointer-events:none}
 .translator::backdrop{background:#0f1c3059;backdrop-filter:blur(3px)}
 .translator header,.translator footer,.translator section{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
 .translator strong,.translator small{margin-right:auto}
 .pdfdesk .translator section{margin:18px 0;padding:0 16px;gap:12px}
 .pdfdesk .translator section>label{margin:0;padding:0}
 .pdfdesk .translator header select{appearance:none;padding-right:36px!important;background-image:linear-gradient(45deg,transparent 45%,currentColor 46% 65%,transparent 66%),linear-gradient(-45deg,transparent 45%,currentColor 46% 65%,transparent 66%)!important;background-size:5px 5px!important;background-position:right 17px center,right 12px center!important;background-repeat:no-repeat!important}
 .translator label{flex:1;min-width:160px;font-size:13px}
 .translator textarea{display:block;width:100%;height:43vh;box-sizing:border-box;background:var(--bg);color:inherit;padding:14px;border:1px solid var(--line);border-radius:12px;font:15px/1.6 system-ui;margin-top:8px;resize:none}
 .pdfdesk .translator button,.translator select{padding:8px 12px;font-size:13px!important;background:#8594ab22!important;border-radius:9px;color:inherit}
 .pdfdesk .translator button[data-start]{background:#12834e!important;color:white}
 `;
 host.classList.add('pdfdesk');host.prepend(rail);rail.append(pages,foot);host.append(bar,style);
 function icon(parent,title,path,action){
  const b=document.createElement('button');b.title=title;b.setAttribute('aria-label',title);
  b.innerHTML='<svg width="21" height="21" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="'+path+'"/></svg>';
  b.onclick=action;parent.append(b);return b;
 }
 for(const key of ['minus','scale','plus'])foot.append(host.querySelector(key==='scale'?'.document-pdf-scale':'[data-pdf='+key+']'));
 icon(foot,'Свернуть или развернуть страницы','M15 5l-7 7 7 7',()=>{
  pages.hidden=!pages.hidden;rail.style.width=pages.hidden?'42px':'';foot.style.flexDirection=pages.hidden?'column':'row';foot.lastChild.style.transform=pages.hidden?'rotate(180deg)':'';foot.querySelector('.document-pdf-scale').hidden=pages.hidden;
 });
 const thumbs=new IntersectionObserver(entries=>{for(const item of entries)if(item.isIntersecting){
  const b=item.target;thumbs.unobserve(b);
  pdf.getPage(+b.value).then(p=>{if(disposed)return;const canvas=b.firstChild,v=p.getViewport({scale:270/p.getViewport({scale:1}).width});canvas.width=v.width;canvas.height=v.height;return p.render({canvasContext:canvas.getContext('2d'),viewport:v}).promise}).catch(()=>{});
 }},{root:pages});
 for(let n=1;n<=pdf.numPages;n++){
  const b=document.createElement('button');b.value=n;b.style.width='100%';b.append(document.createElement('canvas'),String(n));b.onclick=()=>{go(n)};pages.append(b);thumbs.observe(b);
 }
 const slots=[],deck=document.createElement('div');
 deck.style.cssText='display:flex;flex-direction:column;gap:20px;min-width:100%;width:max-content;align-items:center';
 scroll.append(deck);scroll.style.overflowAnchor='none';scroll.style.display='block';
 let zoomTimer,scrollTimer,zoomFrame,zooming=false,previewGeneration=0;
 function dimensions(slot){
  const rotated=(rotations[slot.n]||0)%180;
  slot.style.width=(rotated?slot.h:slot.w)*scale+'px';slot.style.height=(rotated?slot.w:slot.h)*scale+'px';
 }
 async function neighbor(slot){
  if(!slot||slot.contains(sheet)||slot.busy||disposed)return;
  const gen=previewGeneration,key=gen+'-'+scale+'-'+(rotations[slot.n]||0);if(slot.key===key&&slot.firstChild)return;
  slot.busy=true;
  try{
   const p=await pdf.getPage(slot.n),rotation=(p.rotate+(rotations[slot.n]||0))%360;
   const natural=p.getViewport({scale:1});slot.w=natural.width;slot.h=natural.height;dimensions(slot);const v=p.getViewport({scale:Math.min(scale,1.6),rotation}),c=document.createElement('canvas');
   if(v.width*v.height>16000000)return;
   c.width=v.width;c.height=v.height;c.style.cssText='width:100%;height:100%;display:block';
   await p.render({canvasContext:c.getContext('2d'),viewport:v}).promise;
   if(!disposed&&visible.has(slot)&&!slot.contains(sheet)&&gen===previewGeneration){slot.replaceChildren(c);slot.key=key;paintTranslation(slot)}
  }catch{}finally{slot.busy=false}
 }
 const visible=new Set(),observer=new IntersectionObserver(entries=>{
  for(const e of entries){const slot=e.target;if(e.isIntersecting){visible.add(slot);neighbor(slot)}else{visible.delete(slot);if(!slot.contains(sheet))slot.replaceChildren()}}
 },{root:scroll,rootMargin:'500px 0px'});
 function moveSheet(n){
  const slot=slots[n-1];if(!slot||slot.contains(sheet))return;
  const old=sheet.parentElement;
  if(old.n&&visible.has(old)){
   const copy=document.createElement('canvas');copy.width=base.width;copy.height=base.height;copy.style.cssText='display:block;width:100%;height:100%';
   const c=copy.getContext('2d');c.drawImage(base,0,0);c.drawImage(ink,0,0);old.append(copy);old.key=null;
  }
  slot.replaceChildren(sheet);paintTranslation(slot);sheet.style.visibility='visible';sheet.style.transform='';sheet.style.transformOrigin='0 0';
 }
 function go(n){
  if(applying||!slots[n-1])return;page=n;scroll.scrollTop=slots[n-1].offsetTop-deck.offsetTop;safeDraw();
 }
 async function setupDeck(){
  const first=await pdf.getPage(1),v=first.getViewport({scale:1});
  for(let n=1;n<=pdf.numPages;n++){
   const slot=document.createElement('div');slot.n=n;slot.w=v.width;slot.h=v.height;slot.style.cssText='background:white;position:relative;box-shadow:0 4px 20px #0002;flex:none;overflow:hidden';
   dimensions(slot);deck.append(slot);slots.push(slot);observer.observe(slot);
   slot.onpointerdown=e=>{if(!slot.contains(sheet)&&!applying){page=n;safeDraw()}};
  }
  moveSheet(page);
  for(const slot of slots){
   if(disposed)return;const v=(await pdf.getPage(slot.n)).getViewport({scale:1});slot.w=v.width;slot.h=v.height;dimensions(slot);
   if(slot.n===page)scroll.scrollTop=slot.offsetTop-deck.offsetTop;
   if(slot.n>12)break;
  }
 }
 async function activateNearest(){
  if(disposed||applying||zooming||pending||sheet.querySelector('.inlineBox'))return;
  const r=scroll.getBoundingClientRect(),mid=r.top+r.height*.5;
  const slot=[...visible].find(s=>{const b=s.getBoundingClientRect();return b.top<=mid&&b.bottom>=mid});
  if(slot&&slot.n!==page){page=slot.n;safeDraw();const b=pages.children[page-1];if(b.offsetTop<pages.scrollTop||b.offsetTop+b.offsetHeight>pages.scrollTop+pages.clientHeight)pages.scrollTop=b.offsetTop-pages.clientHeight*.4}
 }
 scroll.onscroll=()=>{clearTimeout(scrollTimer);scrollTimer=setTimeout(activateNearest,85)};
 function zoom(value,x,y){
  if(!viewport||applying)return;
  const r=scroll.getBoundingClientRect(),cx=x==null?r.width/2:x-r.left,cy=y==null?r.height/2:y-r.top;
  const slot=slots[page-1],a=slot.getBoundingClientRect(),fx=(r.left+cx-a.left)/scale,fy=(r.top+cy-a.top)/scale;
  zooming=true;scale=Math.max(.35,Math.min(2.5,value));slots.forEach(dimensions);
  const b=slot.getBoundingClientRect();scroll.scrollTop+=b.top+fy*scale-r.top-cy;scroll.scrollLeft+=b.left+fx*scale-r.left-cx;
  sheet.style.transform='scale('+scale/viewport.scale+')';if(translation)visible.forEach(paintTranslation);
  foot.querySelector('.document-pdf-scale').textContent=Math.round(scale*100)+'%';
  clearTimeout(zoomTimer);zoomTimer=setTimeout(()=>{zooming=false;safeDraw();visible.forEach(neighbor)},120)
 }
 scroll.onwheel=e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();zoom(scale*Math.exp(-e.deltaY*.003),e.clientX,e.clientY)};
 for(const dir of ['minus','plus'])foot.querySelector('[data-pdf='+dir+']').onclick=()=>zoom(scale+(dir==='plus'?.1:-.1));
 function mode(key,title,path){const b=icon(bar,title,path,()=>{if(!applying){if(translation)resetTranslation();color.value=key==='highlight'?'#ffda22':'#202020';setTool(key)}});b.dataset.pdfTool=key;return b}
 mode('select','Курсор','M4 3l16 10-7 1-4 7z');
 mode('edit','Текст · нажмите на строку или свободное место страницы','M4 7V4h16v3M12 4v16m-4 0h8');
 const picker=document.createElement('input');picker.type='file';picker.accept='image/png,image/jpeg,image/webp';picker.onchange=()=>{addPicture(picker.files[0]);picker.value=''};
 icon(bar,'Добавить изображение','M3 4h18v16H3zM3 16l6-6 6 6 3-3 3 3M16 8h1',()=>picker.click());
 mode('highlight','Маркер','M4 16L16 4l5 5L9 21H4zM7 13l5 5');
 mode('pen','Линия · Delete для удаления выбранной линии','M4 20L20 4M3 18v3h3M18 3h3v3');
 mode('translate','Перевести выделенный текст','M2 5h12M8 2v3M4 9l7 7M12 5Q10 13 3 16M12 21l5-13 5 13M14 17h6');
 icon(bar,'Поделиться сохранённым файлом','M12 15V2m-5 5 5-5 5 5M4 11v10h16V11',()=>fileAction('share'));
 icon(bar,'Показать в папке','M2 6h7l2 2h11v12H2z',()=>fileAction('reveal'));
 icon(bar,'Отменить','M8 4L3 9l5 5M3 9h11a6 6 0 010 12',()=>undo.click());
 icon(bar,'Повернуть','M4 10a8 8 0 118 10M4 4v6h6',()=>host.querySelector('[data-pdf=rotate]').click());
 const labels=['Курсор','Текст','Изображение','Маркер','Линия','Перевести выделение','Поделиться','Показать в папке','Отменить шаг','Повернуть'];
 [...bar.children].forEach((b,i)=>{const label=document.createElement('span');label.textContent=labels[i];b.append(label)});
 const languages=['ru','en','zh-CN','ko','ja','de','fr','es','ar'];
 function fillLanguages(select){
  for(const code of languages)select.add(new Option(new Intl.DisplayNames('ru',{type:'language'}).of(code),code));
  select.value=host.dataset.pdfLang||'ru';
 }
 const whole=icon(bar,'Перевести весь документ','M5 3h14v18H5zM8 8h8M8 12h8M8 16h5',toggleDocument);
 const tag=document.createElement('span');tag.textContent=whole.title;whole.append(tag);
 const cleanupFill=readOnly?null:globalThis.mouseBackgroundTool?.(bar,sheet,async(e,color)=>{
  const [x,y]=point(e),n=page,info=await (await inspector()).inspectPage(n);
  if(disposed||page!==n)return;
  const region=info.fills.slice().reverse().find(f=>x>=f.x1&&x<=f.x2&&y>=f.y1&&y<=f.y2);
  if(!region)throw Error('Нажмите на прямоугольную заливку PDF. Для сканов смена фона недоступна');
  state.append({type:'fill',page,color,sourceId:region.sourceId});changed();safeDraw()
 },status);
 const strip=document.createElement('div');
 strip.className='pdf-language-strip';strip.hidden=true;
 strip.innerHTML='<span role="status"></span><select aria-label="Язык перевода документа"></select><button data-all>Перевести весь документ</button><button data-original>Показать оригинал</button><button data-dismiss title="Закрыть" aria-label="Закрыть">×</button>';
 host.before(strip);
 const docLang=strip.querySelector('select'),docStatus=strip.querySelector('span'),startAll=strip.querySelector('[data-all]'),original=strip.querySelector('[data-original]');
 fillLanguages(docLang);
 let translation=null;
 const translationCache=new Map();
 function resetTranslation(){
  translation=null;
  for(const node of deck.querySelectorAll('.pdf-reading'))node.remove();
  strip.hidden=true;whole.setAttribute('aria-pressed','false');
  tag.textContent=whole.title='Перевести весь документ';whole.setAttribute('aria-label',whole.title);
  host.classList.remove('pdf-reading-mode');
 }
 function toggleDocument(){
  if(!strip.hidden){resetTranslation();return}
  docLang.value=host.dataset.pdfLang||'ru';strip.hidden=false;startAll.textContent='Перевести весь документ';startAll.hidden=false;original.hidden=true;docLang.disabled=false;
  docStatus.textContent='Текст всех страниц будет отправлен в Google. PDF останется без изменений.';
 }
 strip.querySelector('[data-dismiss]').onclick=original.onclick=resetTranslation;
 function pageLines(content,v){
  const blocks=[];
  for(const item of content.items){
   if(!item.str?.trim())continue;
   const [a,b,c,d,x,y]=engine.Util.transform(v.transform,item.transform);
   const h=Math.hypot(c,d),w=item.width;
   if(!h||!w||!Number.isFinite(x+y+w+h))continue;
   const angle=Math.atan2(b,a),prev=blocks.at(-1);
   if(prev&&!prev.end&&Math.abs(prev.angle)<.01&&Math.abs(angle)<.01&&Math.abs(prev.y-y)<h*.2&&Math.abs(h-prev.h)<h*.2){
    const gap=x-prev.x-prev.w;
    if(gap>=-h*.18&&gap<h*.62){
     prev.source+=(gap>h*.16&&!/\s$/.test(prev.source)&&!/^\s/.test(item.str)?' ':'')+item.str;
     prev.w=x+w-prev.x;prev.end=item.hasEOL;continue
    }
   }
   blocks.push({x,y,h,w,angle,source:item.str,end:item.hasEOL});
  }
  return blocks;
 }
 function paintTranslation(slot){
  if(!translation||!slot)return;
  const data=translation.pages.get(slot.n);if(!data)return;
  slot.querySelector('.pdf-reading')?.remove();
  const layer=document.createElement('div');layer.className='pdf-reading';layer.lang=translation.lang;
  const measure=document.createElement('canvas').getContext('2d');
  const k=parseFloat(slot.style.width)/data.width;
  for(const row of data.rows){
   if(!row.result||row.result===row.source.trim())continue;
   const label=document.createElement('span');label.textContent=row.result;label.title=row.source+' → '+row.result;
   const size=row.h*k,available=row.w*k;
   measure.font=size+'px Arial, sans-serif';
   const fit=Math.min(1,available/Math.max(1,measure.measureText(row.result).width));
   Object.assign(label.style,{left:row.x*k+'px',top:row.y*k+'px',font:measure.font,lineHeight:size+'px',width:available/fit+'px',height:size+'px',transform:'rotate('+row.angle+'rad) translateY(-84%) scaleX('+fit+')'});
   layer.append(label)
  }
  slot.append(layer);
 }
 async function translateRows(rows,job){
  const unique=[...new Set(rows.map(r=>r.source.trim()).filter(t=>/\p{L}/u.test(t)))];
  const key=t=>job.lang+'\n'+t;
  async function batch(lines){
   if(!lines.length||translation!==job||disposed)return;
   const source=lines.join('\n');
   if(source.length>1200){
    if(lines.length===1){
     const parts=Array.from(source),pieces=[];
     while(parts.length&&translation===job){
      const part=parts.splice(0,550).join('');
      if(part.trim())pieces.push(await MouseNative.documents('translate-region',{id:doc.id,source:part,target:job.lang}))
     }
     if(translation===job)translationCache.set(key(source),pieces.join(' '));return
    }
    const half=Math.ceil(lines.length/2);await batch(lines.slice(0,half));await batch(lines.slice(half));return
   }
   const response=await MouseNative.documents('translate-region',{id:doc.id,source,target:job.lang});
   if(translation!==job)return;
   const results=response.trim().split(/\r?\n/);
   if(results.length!==lines.length&&lines.length>1){
    const half=Math.ceil(lines.length/2);await batch(lines.slice(0,half));await batch(lines.slice(half));return
   }
   lines.forEach((s,i)=>translationCache.set(key(s),lines.length===1?response.trim():results[i].trim()));
  }
  await batch(unique.filter(t=>!translationCache.has(key(t))));
  for(const row of rows)row.result=translationCache.get(key(row.source.trim()))
 }
 startAll.onclick=async()=>{
  if(applying||disposed||translation&&!translation.failed)return;if(translation?.failed){for(const node of deck.querySelectorAll('.pdf-reading'))node.remove()}
  const job={pages:new Map(),lang:docLang.value};translation=job;
  host.dataset.pdfLang=job.lang;host.classList.add('pdf-reading-mode');startAll.hidden=true;original.hidden=false;docLang.disabled=true;
  tag.textContent=whole.title='Показать оригинал';whole.setAttribute('aria-pressed','true');whole.setAttribute('aria-label',whole.title);
  const order=[page,...slots.map(s=>s.n).filter(n=>n!==page)];
  let done=0,empty=0;
  try{
   for(const n of order){
    if(disposed||translation!==job)return;
    docStatus.textContent='Перевод · страница '+n+' из '+order.length;
    const p=await pdf.getPage(n),v=p.getViewport({scale:1,rotation:(p.rotate+(rotations[n]||0))%360}),content=await p.getTextContent();
    if(disposed||translation!==job)return;
    const rows=pageLines(content,v);if(!rows.length)empty++;
    await translateRows(rows,job);if(disposed||translation!==job)return;
    job.pages.set(n,{rows,width:v.width});done++;
    const slot=slots[n-1];if(visible.has(slot)||slot.contains(sheet))paintTranslation(slot);
   }
   docStatus.textContent='Перевод · '+(done-empty)+' из '+done+' стр.'+(empty?' · Без текстового слоя: '+empty:'')+' · Режим чтения';
  }catch(err){if(translation===job){docStatus.textContent='Перевод остановлен. '+err.message;startAll.textContent='Повторить';startAll.hidden=false;job.failed=true}}
 };
 const fold=icon(bar,'Развернуть или свернуть инструменты','M15 5l-7 7 7 7',()=>{fold.firstChild.style.transform=bar.classList.toggle('wide')?'rotate(180deg)':''});
 const lab=document.createElement('span');lab.textContent='Свернуть';fold.append(lab);
 document.addEventListener('keydown',e=>{
  if(!(e.ctrlKey||e.metaKey)||e.altKey||!host.isConnected||!host.getClientRects().length||e.isComposing)return;
  const pane=host.closest('.pane');if(pane&&!pane.classList.contains('active')&&!pane.contains(e.target)&&!pane.matches(':hover'))return;
  if(e.target.closest?.('input,textarea,[contenteditable=true]'))return;
  if(e.code==='KeyZ'||e.code==='KeyY'){e.preventDefault();e.stopImmediatePropagation();navigateHistory(e.code==='KeyY'||e.shiftKey)}
 },{capture:true,signal:pasteEvents.signal});
 async function fileAction(action){try{await MouseNative.documents(action,{id:doc.id})}catch(e){status(e.message)}}
 function layoutLine(run,rect){
  const blocks=[...runLayer.querySelectorAll('[data-source-id]')].map(b=>({id:b.dataset.sourceId,x:parseFloat(b.style.left),y:parseFloat(b.style.top),w:+b.dataset.w,h:+b.dataset.h})).filter(b=>Math.abs(b.y+0.8*b.h-rect.top-0.8*rect.height)<Math.max(1,rect.height*.30)&&b.h>rect.height*.58&&b.h<rect.height*1.7).sort((a,b)=>a.x-b.x);
  let first=blocks.findIndex(b=>b.id===run.sourceId),last=first;
  if(first<0)return {parts:[run],rect,value:currentText(run)};
  const borders=pageInfo.grid.map(g=>[viewport.convertToViewportPoint(...g.from),viewport.convertToViewportPoint(...g.to)]).filter(([a,b])=>Math.abs(a[0]-b[0])<1&&Math.min(a[1],b[1])<rect.top+rect.height/2&&Math.max(a[1],b[1])>rect.top+rect.height/2);
  const byId=new Map(pageInfo.runs.map(r=>[r.sourceId,r]));
  const join=(a,b)=>{
   const h=Math.max(a.h,b.h),gap=b.x-a.x-a.w;
   return gap<1.55*h&&gap>-Math.min(.55*h,.8*Math.min(a.w,b.w))&&
    !borders.some(([p])=>p[0]>a.x+a.w/2&&p[0]<b.x+b.w/2);
  };
  while(first>0&&join(blocks[first-1],blocks[first]))first--;
  while(last+1<blocks.length&&join(blocks[last],blocks[last+1]))last++;
  const group=blocks.slice(first,last+1),parts=group.map(b=>byId.get(b.id));
  let value='';
  const offsets=[];
  const stride=group.slice(1).map((b,i)=>b.x-group[i].x);
  const fixed=parts.every(r=>[...r.before].length===1)&&stride.length>=2&&stride.every(d=>Math.abs(d-stride[0])<.08*rect.height);
  parts.forEach((r,i)=>{const v=currentText(r);if(v&&i&&!fixed&&group[i].x-group[i-1].x-group[i-1].w>rect.height*.19&&!/\s$/.test(value)&&!/^\s/.test(v))value+=' ';offsets.push(value.length);value+=v});
  return {parts,value,offsets,group,rect:{...rect,top:group[0].y,height:group[0].h,left:group[0].x,width:group.at(-1).x+group.at(-1).w-group[0].x}};
 }
 function textObject(o){return o?.kind==='run'||o?.v?.type==='text'}
 function textButton(menu,input){
  const b=document.createElement('button');b.type='button';b.textContent='Копировать как изображение';
  b.onmousedown=e=>e.preventDefault();
  b.onclick=()=>{
   const {selectionStart:a,selectionEnd:z,value}=input;
   beginCopy({kind:'typed',value:a===z?value:value.slice(a,z),font:getComputedStyle(input).font||input.style.font,color:getComputedStyle(input).color});
  };
  menu.insertBefore(b,menu.querySelector('button'));
 }
 function freeText(left,top,old=null,value='',pt=14,stage=null){
  if(!viewport||disposed||applying||flushInline)return;
  clearPick();selectRun('');
  const box=document.createElement('section'),input=document.createElement('textarea'),menu=document.createElement('div');
  const size=document.createElement('input'),limit=viewport.width-left;
  box.className='inlineBox freeText';size.type='number';size.min=6;size.max=72;size.step=1;
  size.value=old?.size||Math.max(6,Math.min(72,Math.round(pt)));size.title='Размер в пунктах';
  input.value=old?.text??value;input.wrap='off';input.maxLength=4000;input.placeholder='Текст';input.setAttribute('aria-label','Текст на странице');
  input.style.cssText='display:block;resize:none;background:white;color:#111;border:0;outline:0;padding:0;margin:0;box-sizing:border-box;white-space:pre;min-width:0';
  box.style.left=left+'px';box.style.top=top+'px';menu.style[top<44?'top':'bottom']='100%';
  const fontSize=()=>Math.min(72,Math.max(6,+size.value||14));
  function resize(){
   const px=fontSize()*scale;
   input.style.font=px+'px/1.2 sans-serif';
   input.style.width=Math.max(20,Math.min(limit,Math.max(160,...input.value.split('\n').map(line=>line.length*px+24))))+'px';
   input.style.height=Math.max(px*1.3,Math.min(viewport.height-top,(input.value.split('\n').length+1)*px*1.2+6))+'px';
  }
  function finish(cancel=false){
   if(flushInline!==finish)return;
   if(!cancel&&(old||input.value.trim())){
    const sz=fontSize(),[x,y]=viewport.convertToPdfPoint(left,top+sz*scale);
    const next=old?{...old,text:input.value,size:sz}:{type:'text',page,x,y,text:input.value,size:sz,color:'#111111',uid:newId()};
    try{
     if(old){
      const i=edits.indexOf(old);if(i<0)throw Error('Текст уже изменён');
      const list=edits.slice();list.splice(i,1,...(next.text.trim()?[next]:[]));
      new MousePDFEdits({edits:list,rotations});edits.splice(0,edits.length,...list);
     }else state.append(next);
     changed();
    }catch(err){status(err.message);input.focus();throw err}
   }
   flushInline=null;box.remove();paint();marks();stage?.(cancel);
  }
  input.oninput=size.oninput=resize;
  box.onkeydown=e=>{
   if(e.isComposing)return;
   e.stopPropagation();
   if(e.key==='Escape'){e.preventDefault();finish(true)}
   if(e.key==='Enter'&&e.target===input&&(e.ctrlKey||e.metaKey)){
    e.preventDefault();if(input.value.length-input.selectionEnd+input.selectionStart<4000){input.setRangeText('\n',input.selectionStart,input.selectionEnd,'end');resize()}
   }
  };
  menu.append(size);textButton(menu,input);
  const ok=document.createElement('button');ok.textContent='Готово';ok.type='button';ok.onclick=()=>finish();menu.append(ok);
  box.append(input,menu);sheet.append(box);resize();
  menu.style.left=Math.max(-left,Math.min(0,limit-menu.offsetWidth))+'px';
  flushInline=finish;box.onfocusout=e=>{if(!box.contains(e.relatedTarget))finish()};
  input.focus({preventScroll:true});input.setSelectionRange(old?input.value.length:0,old?input.value.length:0);
 }
 async function copyTextPNG(o){
  const c=document.createElement('canvas'),ctx=c.getContext('2d');
  if(o.kind==='run'){
   const r=sheet.getBoundingClientRect(),a=o.b.getBoundingClientRect(),sx=base.width/r.width,sy=base.height/r.height;
   const x=Math.max(0,Math.floor((a.left-r.left)*sx)),y=Math.max(0,Math.floor((a.top-r.top)*sy));
   c.width=Math.min(base.width-x,Math.ceil(a.width*sx));c.height=Math.min(base.height-y,Math.ceil(a.height*sy));
   if(!c.width||!c.height)throw Error('Текст вне страницы');
   ctx.drawImage(base,x,y,c.width,c.height,0,0,c.width,c.height);
  }else{
   const value=o.kind==='typed'?o.value:o.v.text;if(!value.trim())throw Error('Выделите текст');
   const font=o.font||((o.v?.size||14)*scale+'px sans-serif'),lines=value.split('\n');
   ctx.font=font;const px=parseFloat(ctx.font.match(/[\d.]+px/)?.[0])||14;
   const w=Math.ceil(Math.max(...lines.map(s=>ctx.measureText(s).width))+10),h=Math.ceil(lines.length*px*1.2+10);
   const ratio=Math.min(2,Math.sqrt(15990000/(w*h)),8192/w,8192/h);
   if(ratio<.5)throw Error('Скопируйте меньший фрагмент');
   c.width=Math.floor(w*ratio);c.height=Math.floor(h*ratio);ctx.scale(ratio,ratio);
   ctx.fillStyle=o.color||o.v?.color||'#111111';ctx.font=font;
   lines.forEach((line,i)=>ctx.fillText(line,5,5+px*(1+1.2*i)));
  }
  return writePNG(c);
 }
 function inline(run,rect,event){
  if(applying){
   const id=run.sourceId,x=event.clientX;
   Promise.resolve(inFlight).then(()=>{
    if(disposed||applying||page!==run.page||tool!=='edit')return;
    const b=[...runLayer.querySelectorAll('[data-source-id]')].find(b=>b.dataset.sourceId===id);
    if(b)inline(run,{left:parseFloat(b.style.left),top:parseFloat(b.style.top),width:+b.dataset.w,height:+b.dataset.h},{clientX:x});
   });
   return;
  }
  if(runLayer.querySelector('.inlineBox'))return;
  clearPick();const group=layoutLine(run,rect);rect=group.rect;run=group.parts[0];imageChoice=null;selectRun(run.sourceId);
  const box=document.createElement('section'),input=document.createElement('textarea'),menu=document.createElement('div'),size=document.createElement('input'),fonts=document.createElement('select');
  box.className='inlineBox';box.style.left=rect.left+'px';box.style.top=rect.top+'px';menu.style[rect.top<42?'top':'bottom']='100%';
  const prev=pendingText.get(run.sourceId)||edits.findLast(e=>e.sourceId===run.sourceId),initial=group.value;
  const unit=rect.height*.8/(prev?.size||run.state.size),real=unit*(prev?.size||run.state.size)/scale;
  const clean=n=>n.replace(/^[A-Z]{6}\+/,'');
  const seen=new Set();
  for(const r of [run,...pageInfo.runs]){
   const name=clean(r.sourceFont||r.state.font);if(seen.has(name)&&r.state.font!==prev?.fontKey)continue;
   seen.add(name);fonts.add(new Option(name,r.state.font))
  }
  fonts.add(new Option('DejaVu Sans','@standard'));fonts.value=prev?.fontKey||run.state.font;
  const originalKey=fonts.value,priorPending=new Map(pendingText);
  input.wrap='off';input.rows=1;input.style.cssText='box-sizing:border-box;flex:none;resize:none;background:white!important;color:black!important;border:none!important;padding:0!important;outline:none;border-radius:0;overflow:auto';
  input.value=initial;input.maxLength=4000;size.type='number';size.min=.1;size.max=512;size.step='any';size.value=+real.toFixed(2);const originalSize=size.value;
  size.title='Размер в пунктах';fonts.title='Шрифт строки';menu.append(fonts);
  function resize(){
   const name=fonts.selectedOptions[0]?.text||'Arial',px=(size.value===originalSize?real:+size.value)*scale;
   const family=/Times|SimSun|Serif/i.test(name)?'serif':/Courier|Mono/i.test(name)?'monospace':'sans-serif';
   input.style.font=(/Italic/i.test(name)?'italic ':'')+(/Bold/i.test(name)?'bold ':'')+px+'px "'+name.replace(/["\\]/g,'')+'",'+family;
   input.style.height=rect.height+'px';input.style.lineHeight=rect.height+'px';input.style.width=Math.max(10,rect.width)+'px';
   const ctx=base.getContext('2d');ctx.font=input.style.font;
   if(!input.dataset.fit)input.dataset.fit=String(Math.max(.6,Math.min(1.6,rect.width/(ctx.measureText(initial).width||rect.width))));
   const fit=+input.dataset.fit;input.style.transformOrigin='left center';input.style.transform='scaleX('+fit+')';
   input.style.width=Math.max(rect.width/fit,(ctx.measureText(input.value).width+4))+'px';box.style.width=parseFloat(input.style.width)*fit+'px';const lines=input.value.split('\n'),pitch=run.state.leading>0?run.state.leading*unit:rect.height;
   input.style.lineHeight=pitch+'px';
   input.style.width=Math.max(rect.width/fit,...lines.map(line=>ctx.measureText(line).width+4))+'px';
   box.style.width=parseFloat(input.style.width)*fit+'px';
   input.style.height=box.style.height=Math.max(rect.height,lines.length*pitch)+'px';
  }
  function update(){
   if(!size.value||!size.validity.valid)return;resize();
   const next=new Map(priorPending);
   if(input.value!==initial||size.value!==originalSize||fonts.value!==originalKey){
    
    if(group.parts.length>1&&input.value.includes('\n')){
     try{
      if(group.parts.some(r=>priorPending.has(r.sourceId)||edits.some(e=>e.sourceId===r.sourceId))||size.value!==originalSize||fonts.value!==originalKey)
       throw Error('Сохраните предыдущие правки и снова откройте PDF перед переносом смешанной строки.');
      for(const e of MousePDFText.splitStyled(group.parts,group.offsets,initial,input.value))next.set(e.sourceId,e);
     }catch(err){
      status(err.message);input.value=input.dataset.accepted??initial;resize();return;
     }
    }else{
    // Preserve separately drawn fonts and coordinates when inserting spaces.
    const count=input.value.length-initial.length;
    let at=0;
    while(at<initial.length&&input.value[at]===initial[at])at++;
    const shift=count>0&&size.value===originalSize&&fonts.value===originalKey&&
      group.parts.length>1&&group.offsets&&/^ +$/.test(input.value.slice(at,at+count))&&input.value.slice(at+count)===initial.slice(at);
    const anchor=shift?group.offsets.findLastIndex(x=>x<=at):-1;
    let dx=0,dy=0;
    if(shift){
     const a=group.parts[anchor],prior=priorPending.get(a.sourceId)||edits.findLast(e=>e.sourceId===a.sourceId);
     const corners=MousePDFText.editedCorners(pageInfo,a,{...prior,text:' '.repeat(count)});
     if(corners!==a.corners){
      dx=corners[1][0]-corners[0][0];dy=corners[1][1]-corners[0][1];
     }else dx=ctx.measureText(' '.repeat(count)).width*Number(input.dataset.fit)/scale;
    }
    for(const [i,r]of group.parts.entries()){
     const old=priorPending.get(r.sourceId)||edits.findLast(e=>e.sourceId===r.sourceId);
     if(shift){
      if(i<anchor)continue;
      const v=old?.text??r.before,pos=at-group.offsets[i];
      const text=i===anchor?v.slice(0,pos)+' '.repeat(count)+v.slice(pos):v;
      next.set(r.sourceId,{type:'replace',page,sourceId:r.sourceId,before:r.before,text,size:old?.size||r.state.size,fontKey:old?.fontKey||r.state.font,dx:(old?.dx||0)+(i>anchor?dx:0),dy:(old?.dy||0)+(i>anchor?dy:0)});
      continue;
     }
     const same=input.value===initial&&size.value===originalSize&&fonts.value===originalKey,txt=same?currentText(r):i?'':input.value;
     const ratio=size.value===originalSize?1:+size.value/real;
     const key=fonts.value===originalKey?(old?.fontKey||r.state.font):fonts.value;
     next.set(r.sourceId,{type:'replace',page,sourceId:r.sourceId,before:r.before,text:txt,size:(old?.size||r.state.size)*ratio,fontKey:key,dx:old?.dx||0,dy:old?.dy||0});
    }
   }
    }
   input.dataset.accepted=input.value;
   try{new MousePDFEdits({edits:[...edits,...next.values()],rotations});pendingText.clear();for(const pair of next)pendingText.set(...pair);changed(true)}catch(err){status(err.message)}
  }
  for(const d of [-1,1]){const b=document.createElement('button');b.textContent=d<0?'−':'+';b.onmousedown=e=>e.preventDefault();b.onclick=()=>{size.value=Math.max(.1,Math.min(512,+size.value+d));update()};if(d===1)menu.append(size);menu.append(b)}
  textButton(menu,input);box.append(input,menu);runLayer.append(box);resize();input.focus({preventScroll:true});
  menu.style.left=Math.min(0,viewport.width-rect.left-menu.offsetWidth)+'px';
  const ctx=base.getContext('2d');ctx.font=input.style.font;const target=(event.clientX-input.getBoundingClientRect().left)/+input.dataset.fit;
  let i=0;while(i<input.value.length&&(ctx.measureText(input.value.slice(0,i)).width+ctx.measureText(input.value.slice(0,i+1)).width)/2<target)i++;
  const hit=group.group?.findIndex(b=>event.clientX-input.getBoundingClientRect().left>=b.x-rect.left&&event.clientX-input.getBoundingClientRect().left<=b.x-rect.left+b.w);
  if(hit>=0&&group.parts.length>1){
   const b=group.group[hit],v=currentText(group.parts[hit]);
   const x=(event.clientX-input.getBoundingClientRect().left-b.x+rect.left)*ctx.measureText(v).width/Math.max(1,b.w);
   let n=0;while(n<v.length&&(ctx.measureText(v.slice(0,n)).width+ctx.measureText(v.slice(0,n+1)).width)/2<x)n++;
   i=group.offsets[hit]+n;
  }
  input.setSelectionRange(i,i);
  input.oninput=size.oninput=fonts.onchange=update;
  box.onkeydown=e=>{if(e.target===input)e.stopPropagation();if(e.isComposing)return;
   if(e.target===input&&e.key==='Enter'&&e.shiftKey&&!e.ctrlKey&&!e.metaKey){
    return;
   }
   if(e.target===input&&e.key==='Enter'&&(e.ctrlKey||e.metaKey)){
    e.preventDefault();e.stopPropagation();
    const y=rect.top+Math.max(rect.height,+size.value*scale*1.2),n=page,pt=+size.value;
    if(y+pt*scale>viewport.height){status('Недостаточно места внизу страницы');return}
    const rest=input.value.slice(input.selectionEnd),prefix=input.value.slice(0,input.selectionStart);
    flushInline=null;box.remove();selectRun('');
    freeText(rect.left,y,null,rest,pt,cancel=>{
     if(disposed||page!==n)return;
     if(!cancel&&input.value!==prefix){input.value=prefix;update()}
     if(pendingText.has(run.sourceId))inFlight=applyButton.onclick();
    });return;
   }
   if(e.key==='Escape'){input.value=initial;size.value=originalSize;fonts.value=originalKey;update()}if(['Enter','Escape'].includes(e.key)){e.preventDefault();e.target.blur()}};
  const finish=()=>{
   if(flushInline!==finish)return;
   flushInline=null;box.remove();selectRun('');
   if(pendingText.has(run.sourceId))inFlight=applyButton.onclick();
  };
  flushInline=finish;
  box.addEventListener('focusout',e=>{if(!box.contains(e.relatedTarget))finish()});
 }
 function drawGrid(info){
  if(!['select','pen'].includes(tool)&&!chosen.size)return;
  const removed=new Set(edits.filter(e=>e.type==='grid').map(e=>e.sourceId));
  for(const g of info.grid){
   if(removed.has(g.sourceId)||(!['select','pen'].includes(tool)&&!chosen.has(g.sourceId)))continue;
   const a=viewport.convertToViewportPoint(...g.from),z=viewport.convertToViewportPoint(...g.to);
   const b=document.createElement('button');b.className='document-pdf-run pdfGrid';b.title='Удалить линию · Delete или двойной щелчок';
   Object.assign(b.style,{left:Math.min(a[0],z[0])-3+'px',top:Math.min(a[1],z[1])-3+'px',width:Math.abs(z[0]-a[0])+6+'px',height:Math.abs(z[1]-a[1])+6+'px'});
   const remove=()=>{try{state.append({type:'grid',page,sourceId:g.sourceId});changed();safeDraw()}catch(e){status(e.message)}};
   b.ondblclick=remove;b.onkeydown=e=>{if(['Delete','Backspace'].includes(e.key)){e.stopPropagation();e.preventDefault();remove()}};
   bind(b,g.sourceId,'grid',g);runLayer.append(b);
  }
 }
 let activeSize=null;
 const newId=()=>crypto.randomUUID();
 const pictures=structuredClone(doc.draft?.pdf?.pictures||[]);
 // Geometry lives in PDF points. Only the hit areas and handles use screen pixels.
 const chosen=new Map(),objects=new Map();
 let cropKey='',popup=null,currentSheet=0;
 sheet.tabIndex=-1;
 const bounds=pts=>{const x=pts.map(p=>p[0]),y=pts.map(p=>p[1]);return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)]};
 const corners=([x,y,r,t])=>[[x,y],[r,y],[r,t],[x,t]];
 const screen=rect=>bounds(corners(rect).map(p=>viewport.convertToViewportPoint(...p)));
 const pdfRect=rect=>bounds(corners(rect).map(p=>viewport.convertToPdfPoint(...p)));
 const imgRect=(v,obj)=>v.clip?[v.clip[0],v.clip[1],v.clip[0]+v.clip[2],v.clip[1]+v.clip[3]]:obj?bounds(obj.corners.map(([x,y])=>[x*(v.sx||1)+v.dx,y*(v.sy||1)+v.dy])):[v.x,v.y,v.x+v.width,v.y+v.height];
 function bind(b,key,kind,v,obj){
  const item={b,key,kind,v,obj};objects.set(key,item);b.dataset.object=key;
  if(chosen.has(key))chosen.set(key,item);
  b.style.zIndex=kind==='image'?(v.order<0?'0':v.order>0?'5':'1'):kind==='grid'?'2':'3';
  b.style.cursor='move';
  if(!chosen.has(key)&&(tool==='translate'||(['pen','highlight','images'].includes(tool)&&kind==='run'||kind==='image'&&['edit','highlight','pen'].includes(tool))))b.style.pointerEvents='none';
  else b.style.pointerEvents='auto';
 }
 function closeMenu(){popup?.remove();popup=null}
 function clearPick(){
  for(const {b,kind} of chosen.values()){
   if(tool==='translate'||(kind==='run'&&['pen','highlight'].includes(tool))||(kind==='image'&&['edit','highlight','pen'].includes(tool))||(kind==='grid'&&!['select','pen'].includes(tool)))b.style.pointerEvents='none'
  }
  chosen.clear();cropKey='';closeMenu();decorate()
 }
 function decorate(){
  sheet.querySelectorAll('.objGrip').forEach(h=>h.remove());
  for(const [k,o] of objects){o.b.classList.toggle('objPicked',chosen.has(k));if(chosen.has(k))o.b.style.pointerEvents='auto'}
  if(chosen.size!==1)return;
  const o=chosen.values().next().value;
  function grip(x,y,index,cursor){
   const h=document.createElement('i');h.className='objGrip';h.style.cssText='position:absolute;z-index:12;pointer-events:auto;touch-action:none;width:10px;height:10px;border:1px solid white;border-radius:3px;background:'+(cropKey===o.key?'#e58122':'#138958')+';left:'+x+'px;top:'+y+'px;transform:translate(-50%,-50%);cursor:'+cursor;
   h.dataset.grip=index;sheet.append(h);
  }
  if(o.kind==='image'){
   const [x,y,r,t]=screen(imgRect(o.v,o.obj));
   for(const [i,[u,v]] of [[x,y],[(x+r)/2,y],[r,y],[r,(y+t)/2],[r,t],[(x+r)/2,t],[x,t],[x,(y+t)/2]].entries())grip(u,v,i,['nwse','ns','nesw','ew'][i%4]+'-resize');
  }else if(o.v.points||o.kind==='grid'){
   const pts=o.v.points||[o.v.from,o.v.to];
   for(const i of [0,1])grip(...viewport.convertToViewportPoint(...pts[i?pts.length-1:0]),i,'crosshair');
  }
 }
 // Keep the original axis for the whole drag, even past the fixed endpoint.
 function resizeLine(points,end,pointer){
  const first=points[0],last=points.at(-1),fixed=end?first:last;
  const horizontal=Math.abs(last[0]-first[0])>=Math.abs(last[1]-first[1]);
  const moving=horizontal?[pointer[0],fixed[1]]:[fixed[0],pointer[1]];
  if(moving[0]===fixed[0]&&moving[1]===fixed[1])return null;
  return end?[first,moving]:[moving,last];
 }
 function transformImage(o,target,crop){
  const v=o.v,[x,y,r,t]=imgRect(v,o.obj),[l,b,h,u]=target;
  if(crop)return {...v,clip:[l,b,h-l,u-b]};
  const sx=(h-l)/(r-x),sy=(u-b)/(t-y),dx=l-x*sx,dy=b-y*sy;
  if(![sx,sy,dx,dy].every(Number.isFinite))throw Error('Неверные размеры');
  const out=o.obj?{...v,sx:(v.sx||1)*sx,sy:(v.sy||1)*sy,dx:v.dx*sx+dx,dy:v.dy*sy}:{...v,x:v.x*sx+dx,y:v.y*sy+dy,width:v.width*sx,height:v.height*sy};
  if(v.clip)out.clip=[l,b,h-l,u-b];
  return out;
 }
 function commit(action,dx=0,dy=0,arg){
  if(!chosen.size||applying||disposed)return;
  const list=edits.slice(),pics=pictures.slice(),del=action==='delete';
  const order=Math.max(0,...list.map(v=>Math.abs(v.order||0)),...pics.map(v=>Math.abs(v.order||0)))+1;
  try{
   for(const o of chosen.values()){
    const {v,kind,obj}=o;
    if(kind==='run'){
     const old=list.findLast(e=>e.sourceId===v.sourceId);
     list.push({type:'replace',page,sourceId:v.sourceId,before:v.before,size:old?.size||v.state.size,fontKey:old?.fontKey,text:del?'':currentText(v),dx:(old?.dx||0)+dx,dy:(old?.dy||0)+dy});
    }else if(kind==='image'){
     let next;
     if(del)next={...v,remove:true,png:''};
     else if(action==='front'||action==='back')next={...v,order:action==='front'?order:-order};
     else if(action==='move'&&obj&&!v.clip&&!v.sx&&!v.sy)next={...v,dx:v.dx+dx,dy:v.dy+dy};
     else next=transformImage(o,arg||imgRect(v,obj).map((n,i)=>n+(i%2?dy:dx)),action==='crop');
     if(obj){const i=list.findIndex(a=>a.sourceId===v.sourceId);if(i<0)list.push(next);else list[i]=next}
     else {const i=pics.indexOf(v);if(i>=0)pics.splice(i,1,...(del?[]:[next]))}
    }else{
     let mark=v;
     if(kind==='grid'){
      list.push({type:'grid',sourceId:v.sourceId,page});
      mark={page,type:'pen',color:'#202020',width:1,points:[v.from,v.to],uid:o.key};
     }
     const i=list.indexOf(v);if(i>=0)list.splice(i,1);
     if(!del){
      const updated=mark.type==='text'?{...mark,x:mark.x+dx,y:mark.y+dy}:mark.points?{...mark,points:arg||mark.points.map(([x,y])=>[x+dx,y+dy])}:{...mark,x:mark.x+dx,y:mark.y+dy,x2:mark.x2+dx,y2:mark.y2+dy};
      list.splice(i<0?list.length:i,0,updated);
     }
    }
   }
   const next=new MousePDFEdits({edits:list,rotations});
   edits.splice(0,edits.length,...next.edits);state.characters=next.characters;state.points=next.points;state.history.length=0;
   pictures.splice(0,pictures.length,...pics);changed();
   if(del)clearPick();
   else for(const o of chosen.values()){
    if(o.kind==='grid'){o.kind='mark';o.v=edits.find(a=>a.uid===o.key)}
    else if(o.kind==='mark')o.v=edits.find(a=>a.uid===o.key);
    else if(o.kind==='image')o.v=o.obj?edits.findLast(a=>a.sourceId===o.key):pictures.find(a=>a.uid===o.key);
   }
   safeDraw()
  }catch(err){status(err.message)}
 }
 let copying=null;
 function beginCopy(o){
  const task=o.kind==='image'?copyPicture(o):copyTextPNG(o);copying=task;
  if(o.kind!=='image')task.then(()=>status('Текст скопирован как PNG'),()=>{});
  task.catch(err=>status(err.message)).finally(()=>{if(copying===task)copying=null})
 }
 async function copyPicture(o){
   const c=document.createElement('canvas'),v=o.v;
   if(v.png){
    const img=new Image();img.src=v.png;await img.decode();c.width=img.naturalWidth;c.height=img.naturalHeight;c.getContext('2d').drawImage(img,0,0)
   }else{
    const job=load(await (await inspector()).isolatedImage(o.obj));
    try{
     const p=await (await job.promise).getPage(1),view=p.getViewport({scale:1});
     c.width=view.width;c.height=view.height;
     await p.render({canvasContext:c.getContext('2d'),viewport:view,background:'rgba(0,0,0,0)'}).promise
    }finally{await job.destroy()}
   }
   if(v.clip||o.obj){
    const [x,y,r,t]=imgRect(v,o.obj),[a,b,d,e,u,f]=o.obj?.matrix||[v.width,0,0,v.height,v.x,v.y];
    const sx=v.sx||1,sy=v.sy||1,k=Math.min(c.width/Math.hypot(a*sx,b*sy),c.height/Math.hypot(d*sx,e*sy),Math.sqrt(15990000/((r-x)*(t-y))));
    const tmp=document.createElement('canvas');tmp.width=Math.max(1,Math.round((r-x)*k));tmp.height=Math.max(1,Math.round((t-y)*k));
    const ctx=tmp.getContext('2d');ctx.scale(tmp.width/(r-x),tmp.height/(t-y));
    ctx.transform(a*sx,-b*sy,-d*sx,e*sy,(u+d)*sx+(v.dx||0)-x,t-(f+e)*sy-(v.dy||0));ctx.drawImage(c,0,0,1,1);
    c.width=tmp.width;c.height=tmp.height;c.getContext('2d').drawImage(tmp,0,0)
   }
   return writePNG(c)
 }
 async function writePNG(c){
   const blob=new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Не удалось скопировать изображение'))));
   if(globalThis.MouseNative?.documents&&doc.id)await MouseNative.documents('copy-picture',{id:doc.id,png:c.toDataURL()});else
   await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
   return blob
 }
 sheet.addEventListener('copy',e=>{
  const o=chosen.values().next().value;
  if(chosen.size!==1||(!textObject(o)&&o.kind!=='image')||e.target.closest('input,textarea,[contenteditable=true]'))return;
  e.preventDefault();e.stopImmediatePropagation();beginCopy(o)
 },{capture:true,signal:pasteEvents.signal});
 function imageMenu(e,o){
  clearPick();chosen.set(o.key,o);decorate();sheet.focus({preventScroll:true});
  popup=document.createElement('div');popup.className='objectMenu';popup.style.cssText='position:fixed;z-index:99999;display:grid;padding:5px;border-radius:10px;color:var(--text);background:var(--panel);box-shadow:0 5px 25px #0005;left:'+Math.max(0,Math.min(innerWidth-190,e.clientX))+'px;top:'+Math.max(0,Math.min(innerHeight-220,e.clientY))+'px';
  for(const [label,fn]of textObject(o)?[['Копировать как изображение',()=>beginCopy(o)]]:[['Кадрировать',()=>{cropKey=o.key;decorate();status('Тяните оранжевые точки внутрь. Enter — завершить')}],['На передний план',()=>commit('front')],['На задний план',()=>commit('back')],['Копировать',()=>beginCopy(o)],['Удалить',()=>commit('delete')]]){
   const b=document.createElement('button');b.textContent=label;b.style.textAlign='left';b.onclick=()=>{closeMenu();sheet.focus({preventScroll:true});Promise.resolve(fn()).catch(err=>status(err.message))};popup.append(b)
  }
  host.append(popup)
 }
 const capture={capture:true,signal:pasteEvents.signal};
 document.addEventListener('pointerdown',e=>{if(!popup?.contains(e.target))closeMenu()},capture);
 sheet.addEventListener('contextmenu',e=>{const o=objects.get(e.target.closest('[data-object]')?.dataset.object);if(o?.kind==='image'||textObject(o)){e.preventDefault();e.stopPropagation();imageMenu(e,o)}},capture);
 sheet.addEventListener('keydown',e=>{
  if(e.target.closest('input,select,textarea,.inlineBox')||!chosen.size)return;
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey){
   const current=chosen.values().next().value;
   if(e.code==='KeyC'&&chosen.size===1&&(current.kind==='image'||textObject(current))){
    e.preventDefault();e.stopImmediatePropagation();beginCopy(current);return
   }
   if(e.code==='KeyV'&&copying){
    e.preventDefault();e.stopImmediatePropagation();pasteWork=copying.then(blob=>addPicture(blob)).catch(err=>status(err.message));return
   }
  }
  const delta={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
  if(!delta&&!['Backspace','Delete','Escape','Enter'].includes(e.key))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(e.key==='Escape')return clearPick();
  if(e.key==='Enter'){cropKey='';decorate();return}
  if(!delta)return commit('delete');
  const a=viewport.convertToPdfPoint(0,0),z=viewport.convertToPdfPoint(...delta.map(v=>v*scale*(e.shiftKey?10:1)));
  commit('move',z[0]-a[0],z[1]-a[1])
 },capture);
 sheet.addEventListener('pointerdown',e=>{
  if(sheet.classList.contains('mouseFilling')||e.button!==0||e.target.closest('.inlineBox')||translation||applying)return;
  const grip=e.target.dataset.grip,ref=e.target.closest('[data-object]'),multi=e.ctrlKey||e.metaKey;
  const o=grip!=null?chosen.values().next().value:objects.get(ref?.dataset.object);
  if(tool==='edit'&&!multi&&grip==null&&viewport&&(!o||o.v?.type==='text')){
   e.preventDefault();e.stopImmediatePropagation();
   const a=sheet.getBoundingClientRect(),b=o?.b.getBoundingClientRect();
   const x=((b?.left??e.clientX)-a.left)*viewport.width/a.width,y=((b?.top??e.clientY)-a.top)*viewport.height/a.height;
   freeText(Math.max(0,Math.min(viewport.width-20,x)),Math.max(0,Math.min(viewport.height-18*scale,y)),o?.v);return
  }
  if(!o&&tool!=='select'){clearPick();return}
  if(o?.kind==='run'&&tool==='edit'&&!multi&&!chosen.has(o.key)){clearPick();return}
  e.preventDefault();e.stopImmediatePropagation();sheet.focus({preventScroll:true});
  if(grip==null){
   if(!multi&&(!o||!chosen.has(o.key)))clearPick();
   if(o&&multi&&chosen.has(o.key)){chosen.delete(o.key);decorate();return}
   if(o){chosen.set(o.key,o);if(o.obj){imageChoice=o.v;imgButtons()}}
   decorate()
  }
  const start=point(e),saved=new Map(chosen),origin=sheet.getBoundingClientRect();
  const ghost=document.createElement('div');ghost.style.cssText='position:absolute;z-index:13;pointer-events:none;border:1px solid #149967;background:#13986318;box-sizing:border-box';sheet.append(ghost);
  const box=(x,y,r,t)=>Object.assign(ghost.style,{left:x+'px',top:y+'px',width:(r-x)+'px',height:(t-y)+'px'});
  let moved=false,arg;
  function move(f){
   const dx=f.clientX-e.clientX,dy=f.clientY-e.clientY;
   if(!moved&&Math.hypot(dx,dy)<2)return;moved=true;
   if(!o){
    const [x,y,r,t]=bounds([[e.clientX,e.clientY],[f.clientX,f.clientY]]);
    box(x-origin.left,y-origin.top,r-origin.left,t-origin.top);
    chosen.clear();for(const [k,v]of saved)chosen.set(k,v);
    for(const [k,v]of objects){
     const a=v.b.getBoundingClientRect();
     if(a.left<r&&a.right>x&&a.top<t&&a.bottom>y&&(v.kind!=='image'||a.width*a.height<origin.width*origin.height*.75||x<=a.left&&r>=a.right&&y<=a.top&&t>=a.bottom))chosen.set(k,v);
    }
    decorate()
   }else if(grip==null){
    for(const v of chosen.values())v.b.style.translate=dx+'px '+dy+'px';
   }else if(o.kind==='image'){
    const [x,y,r,t]=screen(imgRect(o.v,o.obj)),i=+grip,crop=cropKey===o.key;
    let l=[0,6,7].includes(i)?Math.min(r-3,x+dx):x,h=[2,3,4].includes(i)?Math.max(x+3,r+dx):r;
    let b=[0,1,2].includes(i)?Math.min(t-3,y+dy):y,u=[4,5,6].includes(i)?Math.max(y+3,t+dy):t;
    if(crop){l=Math.max(x,l);h=Math.min(r,h);b=Math.max(y,b);u=Math.min(t,u)}
    else if(f.ctrlKey||f.shiftKey||f.metaKey){
     const ratio=(r-x)/(t-y);
     if(i===1||i===5||Math.abs(dx)<Math.abs(dy)*ratio&&i%2===0){
      const w=(u-b)*ratio;if(i===1||i===5){l=(x+r-w)/2;h=l+w}else if(i===0||i===6)l=h-w;else h=l+w
     }else{const height=(h-l)/ratio;if(i===3||i===7){b=(y+t-height)/2;u=b+height}else if(i<3)b=u-height;else u=b+height}
    }
    box(l,b,h,u);arg=pdfRect([l,b,h,u])
   }else{
    arg=resizeLine(o.v.points||[o.v.from,o.v.to],+grip,point(f));
    if(!arg){ghost.style.visibility='hidden';return}
    ghost.style.visibility='visible';
    const a=viewport.convertToViewportPoint(...arg[0]),z=viewport.convertToViewportPoint(...arg.at(-1));
    box(a[0],a[1],a[0]+Math.hypot(z[0]-a[0],z[1]-a[1]),a[1]+2);ghost.style.transformOrigin='left center';ghost.style.transform='rotate('+Math.atan2(z[1]-a[1],z[0]-a[0])+'rad)'
   }
  }
  const ac=new AbortController(),opts={signal:ac.signal};
  function finishDrag(f){
   ac.abort();ghost.remove();for(const v of chosen.values())v.b.style.translate='';
   if(f.type==='pointerup'&&!moved&&!multi&&o?.kind==='run'&&tool==='edit'&&grip==null&&chosen.size===1&&o.b.contains(f.target)){clearPick();return}
   if(f.type==='pointercancel'||!moved||!o||(grip!=null&&!arg))return;
   const z=point(f);commit(grip==null?'move':cropKey===o.key?'crop':'resize',z[0]-start[0],z[1]-start[1],arg)
  }
  const owner=ref||sheet;owner.setPointerCapture(e.pointerId);
  owner.addEventListener('pointermove',move,opts);owner.addEventListener('pointerup',finishDrag,opts);owner.addEventListener('pointercancel',finishDrag,opts);
 },capture);
 async function printPDF(){
  const {bytes:data}=await exportChanges(),job=load(data);
  const frame=document.createElement('iframe');
  frame.title='Печать PDF';frame.style.cssText='position:fixed;left:-200vw;top:0;width:800px;height:1000px;border:0';
  document.body.append(frame);
  let done=false;
  const clean=()=>{if(!done){done=true;frame.remove()}};
  try{
   const file=await job.promise,d=frame.contentDocument,w=frame.contentWindow;
   d.title=doc.name||'PDF';
   const css=d.createElement('style');d.head.append(css);
   css.textContent='@page{margin:0} body{margin:0} img{display:block;break-after:page;max-width:100%} img:last-child{break-after:auto}';
   for(let i=1;i<=file.numPages;i++){
    if(disposed)throw Error('Документ закрыт');
    const p=await file.getPage(i),natural=p.getViewport({scale:1});
    const v=p.getViewport({scale:Math.min(2.5,Math.sqrt(12000000/(natural.width*natural.height)))});
    const canvas=d.createElement('canvas');canvas.width=Math.ceil(v.width);canvas.height=Math.ceil(v.height);
    await p.render({canvasContext:canvas.getContext('2d'),viewport:v,intent:'print'}).promise;
    const img=d.createElement('img');img.src=canvas.toDataURL('image/png');
    css.textContent+='@page sheet'+i+'{size:'+natural.width+'pt '+natural.height+'pt;margin:0}';
    img.style.cssText='page:sheet'+i+';width:'+natural.width+'pt;height:auto';d.body.append(img);await img.decode();canvas.width=0;p.cleanup()
   }
   w.addEventListener('afterprint',()=>setTimeout(clean,500),{once:true});
   w.focus();w.print();setTimeout(clean,300000)
  }catch(e){clean();throw e}finally{await job.destroy()}
 }
 let lastEdit=captureEdit(),inFlight=null,flushInline=null;
 host.addEventListener('pointerdown',e=>{
  if(e.target.closest('.inlineBox'))return;
  flushInline?.();
  if(selectedId&&!e.target.closest('[data-source-id]'))selectRun('');
 },{capture:true,signal:pasteEvents.signal});
 async function flushText(){flushInline?.();await inFlight;await pasteWork}
 undo.onclick=()=>navigateHistory(false);
 async function addPicture(file,pos){
  const n=page,v=viewport;if(!file||!v)return;
  try{
   const bmp=await createImageBitmap(file);
   try{
    if(bmp.width*bmp.height>16000000)throw Error('Изображение больше 16 Мп');
    const canvas=document.createElement('canvas');canvas.width=bmp.width;canvas.height=bmp.height;canvas.getContext('2d').drawImage(bmp,0,0);
    const png=canvas.toDataURL(),w=Math.min(v.width*.4,bmp.width,v.height*.5*bmp.width/bmp.height),h=w*bmp.height/bmp.width;
    if(png.length+JSON.stringify(pictures).length>12000000)throw Error('Сохраните документ перед добавлением картинки');
    const [x,y]=pos||[(v.width-w)/2,(v.height-h)/2],a=v.convertToPdfPoint(x,y),b=v.convertToPdfPoint(x+w,y+h);
    if(disposed)return;pictures.push({uid:newId(),order:Math.max(0,...pictures.map(p=>p.order||0),...edits.map(e=>e.order||0))+1,page:n,png,x:Math.min(a[0],b[0]),y:Math.min(a[1],b[1]),width:Math.abs(a[0]-b[0]),height:Math.abs(a[1]-b[1])});changed();safeDraw();
   }finally{bmp.close()}
  }catch(e){status(e.message)}
 }
 // Leave documents to the window's native file handler.
 sheet.ondragover=e=>{if(Array.from(e.dataTransfer.items||[]).some(i=>i.type.startsWith('image/')))e.preventDefault()};
 sheet.ondrop=e=>{
  const files=e.dataTransfer.files,file=files[0];
  if(files.length!==1||!file.type.startsWith('image/')||/\.pdf$/i.test(file.name))return;
  e.preventDefault();const r=sheet.getBoundingClientRect();addPicture(file,[e.clientX-r.left,e.clientY-r.top]);
 };
 function showPictures(){
  for(const p of pictures.filter(p=>p.page===page)){
   const b=document.createElement('button');b.className='document-pdf-run placed';b.type='button';b.title='Изображение · ПКМ для кадрирования и порядка';
   const [x,y,r,t]=screen(imgRect(p));
   Object.assign(b.style,{left:x+'px',top:y+'px',width:(r-x)+'px',height:(t-y)+'px'});
   bind(b,p.uid??=newId(),'image',p);runLayer.append(b)
  }
 }
 async function translate(area){
  if(!renderedPage||host.querySelector('dialog.translator'))return;
  const content=await renderedPage.getTextContent();
  const items=content.items.filter(i=>i.str?.trim());
  function extract(all){
   const selected=items.map(i=>{
    if(all||!area)return i.str+(i.hasEOL?'\n':' ');
    const a=viewport.convertToViewportPoint(area.x,area.y),b=viewport.convertToViewportPoint(area.x2,area.y2);
    const [u,v,,,x,y]=engine.Util.transform(viewport.transform,i.transform),len=Math.hypot(u,v)||1,ux=u/len,uy=v/len;
    const chars=[...i.str],out=chars.filter((_,j)=>{
     const t=i.width*viewport.scale*(j+.5)/chars.length,px=x+ux*t+uy*len*.35,py=y+uy*t-ux*len*.35;
     return px>=Math.min(a[0],b[0])-1&&px<=Math.max(a[0],b[0])+1&&py>=Math.min(a[1],b[1])-1&&py<=Math.max(a[1],b[1])+1
    });
    return out.length?out.join('')+(i.hasEOL?'\n':' '):''
   });return selected.join('').trim();
  }
  const dlg=document.createElement('dialog');dlg.className='translator';
  dlg.innerHTML='<header><strong>Перевод выделения · стр. '+page+'</strong><select aria-label="Язык перевода"></select><button data-start>Перевести выделение</button><button data-close title="Закрыть" aria-label="Закрыть">×</button></header><section><label>Оригинал<textarea readonly></textarea></label><label>Перевод<textarea readonly></textarea></label></section><footer><small>В Google отправится только выделенный текст</small><button data-copy disabled>Копировать перевод</button></footer>';
  const [src,dst]=dlg.querySelectorAll('textarea'),lang=dlg.querySelector('select');
  fillLanguages(lang);src.value=extract(false);src.placeholder='Нет текста в выделении. Для скана нужно распознавание.';
  const start=dlg.querySelector('[data-start]'),copy=dlg.querySelector('[data-copy]');
  start.disabled=!src.value;
  lang.onchange=()=>{dst.value='';copy.disabled=true};
  async function perform(){
   if(!src.value||start.disabled)return;
   host.dataset.pdfLang=lang.value;start.disabled=copy.disabled=lang.disabled=true;dst.value='';start.textContent='Перевожу…';
   try{
    const chunks=[];let buf='';
    for(const c of src.value){if(buf.length>=1150||buf.length>880&&/\s/.test(c)){chunks.push(buf);buf=''}buf+=c}
    if(buf)chunks.push(buf);
    for(const chunk of chunks){if(!dlg.open)return;dst.value+=await MouseNative.documents('translate-region',{id:doc.id,source:chunk,target:lang.value})+'\n'}
   copy.disabled=!dst.value.trim()}catch(e){dst.value+='\n'+e.message}finally{start.disabled=lang.disabled=false;start.textContent='Перевести выделение'}
  }
  start.onclick=perform;
  dlg.querySelector('[data-close]').onclick=()=>dlg.close();dlg.querySelector('[data-copy]').onclick=()=>navigator.clipboard.writeText(dst.value);
  host.append(dlg);dlg.onclose=()=>dlg.remove();dlg.showModal();
 }
 // Set initial UI without starting a second render concurrently with startup.
 for(const control of host.querySelectorAll('[data-pdf-tool]'))control.setAttribute('aria-pressed',String(control.dataset.pdfTool===tool));ink.dataset.tool=tool;host.querySelector('.document-pdf-replace-panel').hidden=tool!=='edit';host.querySelector('.document-pdf-settings').hidden=!['text','highlight','pen'].includes(tool);runLayer.hidden=false;
 host.querySelector('[data-pdf=undo]').disabled=!state.history.length&&!pendingText.size;
 try{await setupDeck();await draw();}catch(error){disposed=true;renderTask?.cancel();renderedPage?.cleanup();await task.destroy().catch(()=>{});throw error;}status('PDF · '+pdf.numPages+' стр. · Нажмите на текст для правки');
 async function exportChanges(){
  await flushText();
  const allEdits=[...edits,...pendingText.values()];new MousePDFEdits({edits:allEdits,rotations});if(!pictures.length&&!allEdits.length&&!Object.values(rotations).some(Boolean))return{bytes:bytes.slice()};
  const library=await mouseLoadPDFLibrary(),{PDFDocument,rgb,degrees}=library,out=await PDFDocument.load(bytes.slice(),{updateMetadata:false});await MousePDFText.apply({document:out,edits:allEdits,PDFLib:library,loadFallback:fallback,pictures});const embedded=edits.some(e=>e.type==='text')?await fallback(out):null;
  const toColor=hex=>rgb(parseInt(hex.slice(1,3),16)/255,parseInt(hex.slice(3,5),16)/255,parseInt(hex.slice(5,7),16)/255);
  for(const [n,value]of Object.entries(rotations)){const target=out.getPage(Number(n)-1);target.setRotation(degrees((target.getRotation().angle+value)%360));}
  for(const e of edits){if(['replace','image','grid','fill'].includes(e.type))continue;const target=out.getPage(e.page-1),colour=toColor(e.color);if(e.type==='text'){const lines=e.text.split('\n');for(let i=0;i<lines.length;i++)target.drawText(lines[i],{x:e.x,y:e.y-i*e.size*1.2,size:e.size,font:embedded,color:colour});}else if(e.type==='highlight')target.drawRectangle({x:Math.min(e.x,e.x2),y:Math.min(e.y,e.y2),width:Math.abs(e.x2-e.x),height:Math.abs(e.y2-e.y),color:colour,opacity:.28});else if(e.type==='pen')for(let i=1;i<e.points.length;i++)target.drawLine({start:{x:e.points[i-1][0],y:e.points[i-1][1]},end:{x:e.points[i][0],y:e.points[i][1]},thickness:e.width,color:colour});}
  return{bytes:new Uint8Array(await out.save())};
 }
 async function home(q,valid){
  await flushText();if(!await valid()||applying||disposed||pendingText.size)return null;
  if(q.op==='page'){
   if(!Number.isInteger(q.page)||q.page<1||q.page>pdf.numPages)return null;
   page=q.page;scroll.scrollTop=slots[page-1].offsetTop-deck.offsetTop;await draw();
  }else if(q.op==='undo'){
   if(!past.length)return null;
   const before=JSON.stringify(edits);await navigateHistory(false);await ensurePreview();
   if(before===JSON.stringify(edits))return null;
  }else if(q.op&&q.op!=='replace')return null;
  if(!await valid())return null;
  const n=page,ticket=epoch;await inspectPage(ticket);
  if(!await valid()||disposed||epoch!==ticket||pageInfo?.page!==n||page!==n||pendingText.size)return null;
  const runs=pageInfo.runs,offset=q.offset||0;
  if(q.op==='replace'){
   const run=runs[q.index];
   if(q.page!==n||!Number.isSafeInteger(q.index)||!run||currentText(run)!==q.before||/[\r\n]/.test(q.text))return null;
   selectRun(run.sourceId);replacement.value=q.text;stageText();await applyButton.onclick();
   if(!await valid()||pendingText.size||appliedText(run)!==q.text)return null;
   return {page:n,index:q.index,text:appliedText(run)};
  }
  return {page:n,pages:pdf.numPages,total:runs.length,offset,runs:runs.slice(offset,offset+20).map((r,k)=>({index:offset+k,text:currentText(r).slice(0,500),length:currentText(r).length}))};
 }
 return{home,printPDF,navigateHistory,flushText,exportChanges,getView:()=>({page,scale,tool,selectedId}),getDraft:()=>({pdf:{...state.snapshot(),pictures:structuredClone(pictures),pending:structuredClone([...pendingText.values()])}}),dispose(){resetTranslation();strip.remove();translationCache.clear();cleanupFill?.();pasteEvents.abort();thumbs.disconnect();observer.disconnect();clearTimeout(scrollTimer);clearTimeout(zoomTimer);host.classList.remove('pdfdesk');disposed=true;epoch++;renderTask?.cancel();renderedPage?.cleanup();void task.destroy();void inspectorPromise?.then(reader=>reader.dispose()).catch(()=>{});host.replaceChildren();}};
};

