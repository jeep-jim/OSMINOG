'use strict';
globalThis.createMouseNotebook=({N,locale=()=> 'ru',layout=()=>{},status=()=>{},beforeOpen=async()=>{},openPage=async()=>{}})=>{
 if(!['darwin','win32','linux'].includes(N.platform)||typeof N.notebook!=='function')return null;
 const core=MouseNotebookCore,workspace=document.querySelector('#workspace'),button=document.querySelector('#notebook-button');
 const tr=(ru,en)=>locale()==='en'?en:ru,make=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;};
 const panel=make('section','mouse-notebook');panel.id='mouse-notebook';panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','false');panel.setAttribute('aria-label','Блокнот');
 panel.innerHTML='<header class="notebook-header" tabindex="0"><span class="notebook-mark" aria-hidden="true">▤</span><strong class="notebook-heading"></strong><span class="notebook-local"></span><button type="button" data-note-command="minimize">−</button><button type="button" data-note-command="maximize">□</button><button type="button" data-note-command="close">×</button></header><div class="notebook-main"><aside class="notebook-list"><button type="button" data-note-command="new"></button><div class="notebook-notes" role="list"></div></aside><div class="notebook-document"><div class="notebook-title-row"><button type="button" data-note-command="list" aria-expanded="true">☰</button><input class="notebook-title" maxlength="200" autocomplete="off" spellcheck="true"><details class="notebook-menu"><summary aria-label="Действия с заметкой">•••</summary><div><button type="button" data-note-command="copy"></button><button type="button" data-note-command="export-md"></button><button type="button" data-note-command="export-txt"></button><button type="button" data-note-command="archive-delete" hidden></button><button type="button" data-note-command="delete" class="notebook-danger"></button></div></details></div><div class="notebook-toolbar"><div class="notebook-tools" role="toolbar"></div><div class="notebook-views" role="group"><button type="button" data-note-view="edit"></button><button type="button" data-note-view="preview"></button></div></div><div class="notebook-find" hidden><input type="search"><button type="button" data-note-command="find-next">↓</button><button type="button" data-note-command="find-close">×</button></div><div class="notebook-content"><div class="notebook-editor" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true"></div><article class="notebook-preview" tabindex="0" hidden></article></div><footer class="notebook-footer"><span class="notebook-save-state" role="status"></span><span class="notebook-count"></span><button type="button" data-note-command="retry" hidden></button></footer></div></div><button type="button" class="notebook-resize" tabindex="-1" aria-hidden="true"></button>';
 workspace.append(panel);const $=selector=>panel.querySelector(selector),editor=$('.notebook-editor'),title=$('.notebook-title'),preview=$('.notebook-preview');
 const records=new Map();let notes=[],active='',ui={view:'edit',listOpen:true},boot=null,ticket=0,openTicket=0,initialNotePending=null,blocked=false,uiTimer=0,uiPending=null,maximized=false,normalRect=null,drag=null;
 const record=()=>records.get(active),run=fn=>Promise.resolve().then(fn).catch(error=>{if(!blocked)status(error.message);});
 function saveStatus(text,error=false){$('.notebook-save-state').textContent=text;$('.notebook-save-state').dataset.error=String(error);$('[data-note-command=retry]').hidden=!error;}
 function sync(){
  button.hidden=document.documentElement.dataset.private==='true';button.title=tr('Блокнот','Notebook');button.setAttribute('aria-label',button.title);button.setAttribute('aria-expanded',String(!panel.hidden));button.removeAttribute('data-count');
  $('.notebook-heading').textContent=tr('Блокнот','Notebook');$('.notebook-local').textContent=tr('На этом Mac','On this Mac');panel.setAttribute('aria-label',tr('Блокнот','Notebook'));
  const labels={minimize:tr('Свернуть в блокнот','Minimize to notebook'),maximize:tr('Развернуть окно','Expand window'),close:tr('Закрыть окно, сохранив заметку','Close window and keep note'),list:tr('Список заметок','Note list'),new:tr('+ Новая заметка','+ New note'),copy:tr('Скопировать','Copy'), 'export-md':tr('Сохранить Markdown…','Save Markdown…'),'export-txt':tr('Сохранить текст…','Save text…'),'archive-delete':tr('Удалить исходную копию из архива','Delete original archive copy'),delete:tr('Удалить заметку','Delete note'),retry:tr('Повторить сохранение','Retry save'),'find-next':tr('Следующее совпадение','Next match'),'find-close':tr('Закрыть поиск','Close search')};
  for(const element of panel.querySelectorAll('[data-note-command]')){const label=labels[element.dataset.noteCommand];if(!label)continue;element.title=label;element.setAttribute('aria-label',label);if(['new','copy','export-md','export-txt','archive-delete','delete','retry'].includes(element.dataset.noteCommand))element.textContent=label;}
  for(const view of ['edit','preview']){const element=$('[data-note-view='+view+']');element.textContent=view==='edit'?tr('Редактировать','Edit'):tr('Просмотр','Preview');element.setAttribute('aria-pressed',String(ui.view===view));}
  title.placeholder=tr('Без названия','Untitled');title.setAttribute('aria-label',tr('Название заметки','Note title'));editor.setAttribute('aria-label',tr('Текст заметки','Note text'));
  $('.notebook-find input').placeholder=tr('Найти в заметке','Find in note');$('.notebook-find input').setAttribute('aria-label',$('.notebook-find input').placeholder);
 }
 function meta(value){return{id:value.id,title:value.title,sourceId:value.sourceId,revision:value.revision,updatedAt:value.updatedAt,snippet:value.text.trim().slice(0,140)};}
 function updateMeta(value){const item=meta(value),index=notes.findIndex(n=>n.id===value.id);if(index<0)notes.unshift(item);else notes[index]=item;if(!blocked){renderList();sync();}}
 function renderList(){
  const list=$('.notebook-notes');list.replaceChildren();for(const note of notes){const row=make('button','notebook-note');row.type='button';row.dataset.note=note.id;row.setAttribute('aria-current',String(note.id===active));row.setAttribute('role','listitem');row.append(make('strong','',note.title||tr('Без названия','Untitled')),make('small','',note.snippet?.split('![Image](data:')[0]||(note.snippet?.includes('![Image](data:')?'▧ ':'')||tr('Пустая заметка','Empty note')));row.onclick=()=>run(()=>select(note.id));list.append(row);}
 }
 async function initialize(){
  if(boot)return boot;boot=(async()=>{const result=await N.notebook('state');notes=result.notes;ui=result.ui;active=ui.active;sync();renderList();return result;})().catch(error=>{boot=null;throw error;});return boot;
 }
 function currentRect(){const area=workspace.getBoundingClientRect(),rect=panel.getBoundingClientRect();return{x:rect.left-area.left,y:rect.top-area.top,width:rect.width,height:rect.height};}
 function place(rect=ui.rect,notify=true){
  const area=workspace.getBoundingClientRect(),side=document.querySelector('#ai-panel');
  const edge=side&&!side.hidden?side.getBoundingClientRect().left-area.left:area.width;
  const settings=document.querySelector('#settings-dialog[open]');
  const room=settings?settings.getBoundingClientRect().left-area.left:area.width;
  const span=Math.min(edge>16?edge:area.width,area.width,room>=200?room:area.width);
  panel.style.minWidth=Math.min(260,Math.max(1,span-16))+'px';
  const maxWidth=Math.max(1,span-16),maxHeight=Math.max(220,area.height-16),width=Math.min(maxWidth,Math.max(Math.min(380,maxWidth),rect?.width||780)),height=Math.min(maxHeight,Math.max(Math.min(280,maxHeight),rect?.height||560));
  const x=Math.max(8,Math.min(span-width-8,rect?.x??Math.max(8,(span-width)/2))),y=Math.max(8,Math.min(area.height-height-8,rect?.y??Math.max(8,(area.height-height)/2)));
  Object.assign(panel.style,{left:x+'px',top:y+'px',width:width+'px',height:height+'px'});if(notify)layout();
 }
 function uiChanged(){if(panel.hidden||blocked)return;ui.rect=currentRect();ui.active=active;clearTimeout(uiTimer);uiTimer=setTimeout(()=>void run(saveUI),400);}
 async function saveUI(){clearTimeout(uiTimer);uiTimer=0;if(blocked)return;const value={...ui,active};const previous=uiPending;const work=(async()=>{await previous?.catch(()=>{});return N.notebook('ui',value);})();uiPending=work;try{await work;}finally{if(uiPending===work)uiPending=null;}}
 async function save(rec=record()){
  if(!rec||rec.saved===rec.version)return;if(rec.pending)return rec.pending;
  const work=(async()=>{while(rec.saved!==rec.version){const version=rec.version,payload={id:rec.note.id,revision:rec.note.revision,title:rec.note.title,text:rec.note.text};rec.attempt=payload;try{const result=await N.notebook('save',payload);rec.note.revision=result.revision;rec.note.updatedAt=result.updatedAt;rec.saved=version;rec.error='';updateMeta(rec.note);if(active===rec.note.id)saveStatus(tr('Сохранено на этом Mac','Saved on this Mac'));}catch(error){rec.error=error.message;if(active===rec.note.id&&!blocked)saveStatus(error.message,true);throw error;}}})();rec.pending=work;
  try{await work;}finally{if(rec.pending===work)rec.pending=null;}
 }
 function changed(){const rec=record();if(!rec||blocked)return;rec.note.text=editor.value;rec.note.title=title.value;rec.version++;rec.error='';saveStatus(tr('Сохраняем…','Saving…'));clearTimeout(rec.timer);rec.timer=setTimeout(()=>void save(rec).catch(()=>{}),300);updateCount();}
 function updateCount(){const text=record()?.note.text||'';$('.notebook-count').textContent=text.length+' '+tr('симв.','chars');}
 function renderContent(){
  const rec=record();if(!rec)return;ui.view='edit';title.value=rec.note.title;editor.value=rec.note.text;panel.dataset.noteId=active;panel.dataset.view=ui.view;panel.dataset.list=String(ui.listOpen);$('.notebook-list').hidden=!ui.listOpen;$('[data-note-command=list]').setAttribute('aria-expanded',String(ui.listOpen));
  editor.hidden=ui.view!=='edit';preview.hidden=ui.view!=='preview';$('.notebook-tools').hidden=ui.view!=='edit';$('[data-note-command=archive-delete]').hidden=!rec.note.sourceId;
  saveStatus(rec.error||tr(rec.saved===rec.version?'Сохранено на этом Mac':'Сохраняем…',rec.saved===rec.version?'Saved on this Mac':'Saving…'),!!rec.error);updateCount();renderList();sync();
 }
 async function select(id,{valid=()=>true,permit,readTarget}={}){
  const serial=++ticket,current=()=>serial===ticket&&!blocked&&valid();
  if(!current()||permit&&!await permit()||!current())return;
  await save();if(!current()||permit&&!await permit()||!current())return;
  let rec=records.get(id);if(!rec){const note=await N.notebook('get',{id});if(!current()||permit&&!await permit()||!current())return;if(readTarget&&(note.id!==readTarget.id||note.revision!==readTarget.revision))throw Error('Выбранная заметка изменилась.');rec={note,version:0,saved:0,pending:null,timer:0,error:''};records.set(id,rec);}active=id;renderContent();uiChanged();
 }
 async function open(id,{valid=()=>true,permit,readTarget}={}){
  const serial=++openTicket,current=()=>serial===openTicket&&!blocked&&valid();await initialize();if(!current()||permit&&!await permit()||!current())return;await beforeOpen();if(!current()||permit&&!await permit()||!current())return;
  id=id||(notes.some(n=>n.id===active)?active:notes[0]?.id);if(!id){if(!initialNotePending)initialNotePending=N.notebook('create',{title:'',text:''}).then(note=>{records.set(note.id,{note,version:0,saved:0,pending:null,timer:0,error:''});updateMeta(note);return note;}).finally(()=>{initialNotePending=null;});const note=await initialNotePending;if(!current())return;id=note.id;}
  await select(id,{valid:current,permit,readTarget});if(!current()||active!==id||permit&&!await permit()||!current())return;panel.hidden=false;place();sync();uiChanged();layout();(ui.view==='edit'?editor:preview).focus();
 }
 async function openArchive(item,{valid=()=>true}={}){const serial=++openTicket,current=()=>serial===openTicket&&!blocked&&valid();await initialize();if(!current())return;await save();if(!current())return;const note=await N.notebook('from-archive',{id:item.id});if(!records.has(note.id))records.set(note.id,{note,version:0,saved:0,pending:null,timer:0,error:''});updateMeta(note);if(!current())return;ui.view='edit';await open(note.id,{valid});}
 async function minimize(){const serial=++openTicket;await flush();if(serial!==openTicket||blocked)return;panel.hidden=true;$('.notebook-menu').open=false;sync();layout();button.focus();}
 async function flush(){for(const rec of records.values()){clearTimeout(rec.timer);await save(rec);}if(uiTimer)await saveUI();await uiPending;}
 async function newNote(){const serial=++openTicket;await save();if(serial!==openTicket||blocked)return;const note=await N.notebook('create',{title:'',text:''});records.set(note.id,{note,version:0,saved:0,pending:null,timer:0,error:''});updateMeta(note);if(serial!==openTicket||blocked)return;ui.view='edit';await open(note.id);}
 async function command(name){
  $('.notebook-menu').open=false;if(['minimize','close'].includes(name))return minimize();if(name==='new')return newNote();
  if(name==='maximize'){if(maximized){place(normalRect);maximized=false;}else{normalRect=currentRect();const area=workspace.getBoundingClientRect();place({x:8,y:8,width:area.width-16,height:area.height-16});maximized=true;}uiChanged();return;}
  if(name==='list'){ui.listOpen=!ui.listOpen;renderContent();uiChanged();return;}
  if(name==='find-close'){$('.notebook-find').hidden=true;editor.focus();return;}
  if(name==='find-next'){const query=$('.notebook-find input').value;if(!query)return;const from=editor.selectionEnd;ui.view='edit';renderContent();const all=editor.value.toLocaleLowerCase(),search=query.toLocaleLowerCase();let found=all.indexOf(search,from);if(found<0)found=all.indexOf(search);if(found>=0){editor.focus();editor.setSelectionRange(found,found+query.length);}else saveStatus(tr('Совпадений нет','No matches'));return;}
  if(name==='retry')return save();const originalId=active;await save();if(active!==originalId||blocked)return;const rec=record();if(!rec)return;
  if(name==='copy'){const result=await N.notebook('copy',{id:active});if(result.ok)saveStatus(tr('Скопировано','Copied'));return;}
  if(name.startsWith('export-')){const result=await N.notebook('export',{id:active,format:name.slice(7)});if(result.ok)saveStatus(tr('Файл сохранён','File saved'));return;}
  if(name==='archive-delete'){const result=await N.archive('remove',{id:rec.note.sourceId});if(result.cleared)saveStatus(tr('Копия удалена из архива. Заметка сохранена.','Archive copy deleted. The note is kept.'));return;}
  if(name==='delete'){const id=active,result=await N.notebook('remove',{id});if(!result.removed)return;records.delete(id);notes=notes.filter(n=>n.id!==id);active='';sync();if(notes.length)await select(notes[0].id);else{panel.hidden=true;editor.value='';title.value='';preview.replaceChildren();layout();button.focus();}return;}
 }
 const formats=[['undo','↶','Отменить','Undo'],['redo','↷','Повторить','Redo'],['normal','Tx','Обычный текст','Plain text'],['image','▧','Вставить изображение','Insert image'],['heading','H', 'Заголовок','Heading'],['bold','B','Жирный · ⌘B','Bold · ⌘B'],['italic','I','Курсив · ⌘I','Italic · ⌘I'],['strike','S','Зачёркнутый','Strikethrough'],['list','≡','Список','List'],['task','☑','Список задач','Task list'],['quote','❞','Цитата','Quote'],['code','</>','Код','Code'],['link','🔗','Ссылка','Link']];
 const head=$('.notebook-header');
 const controls=document.querySelector('.traffic-space');
 if(controls&&N.platform==='darwin'){
  const group=document.createElement('div');group.className='notebook-traffic';
  for(const [cmd,id] of [['close','quit'],['minimize','minimize'],['maximize','zoom']]){
   const b=head.querySelector('[data-note-command='+cmd+']'),source=controls.querySelector('[data-window='+id+']');
   if(!source)continue;
   b.replaceChildren(...Array.from(source.childNodes,n=>n.cloneNode(true)));
   group.append(b);
  }
  head.prepend(group);
 }
 $('.notebook-views').style.display='none';
 editor.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:15px/1.55 system-ui;user-select:text';
 function serialize(n){
  if(n.nodeType===3)return n.data.replace(/[\\*`~\[\]]/g,'\\$&');
  const tag=n.nodeName;
  const body=Array.from(n.childNodes,serialize).join('');
  if(n===editor)return body.replace(/\n$/,'');
  const mark={B:'**',STRONG:'**',I:'*',EM:'*',DEL:'~~',STRIKE:'~~',S:'~~'}[tag];
  if(mark)return body.split('\n').map(t=>!t?'':mark==='*'&&t.includes('**')?'{em}'+t+'{/em}':mark+t+mark).join('\n');
  if(tag==='IMG')return '![Image]('+n.getAttribute('src')+')';
  if(tag==='BR')return '\n';
  if(tag==='PRE')return '```\n'+n.textContent+'\n```\n';
  if(tag==='CODE')return '`'+n.textContent+'`';
  if(tag==='A')return '['+body+']('+core.safeURL(n.getAttribute('href')).replaceAll('(','%28').replaceAll(')','%29')+')';
  if(tag==='LI')return (n.parentNode.nodeName==='OL'?(Array.from(n.parentNode.children).indexOf(n)+1)+'. ':'- ')+body+'\n';
  if(tag==='INPUT')return n.checked?'[x] ':'[ ] ';
  if(tag==='BLOCKQUOTE')return body.trimEnd().split('\n').map(l=>'> '+l).join('\n')+'\n';
  if(/^H[1-6]$/.test(tag))return '#'.repeat(+tag[1])+' '+body+'\n';
  if(tag==='TR')return '|'+Array.from(n.cells,c=>Array.from(c.childNodes,serialize).join('')).join('|')+'|\n'+(n.querySelector('th')?'|'+'---|'.repeat(n.cells.length)+'\n':'');
  if(tag==='DIV'||tag==='P')return (n.previousSibling&&n.previousSibling.nodeType===3?'\n':'')+(body==='\n'?'':body)+'\n';
  const color=n.getAttribute('color')||n.style?.color;
  if(color){
   const rgb=color.match(/\d+/g);
   const hex=/^#[\da-f]{6}$/i.test(color)?color:rgb?.length===3?'#'+rgb.map(x=>(+x).toString(16).padStart(2,'0')).join(''):'';
   if(hex)return '{color:'+hex+'}'+body+'{/color}';
  }
  return body;
 }
 let source='';
 function mapped(){
  const points=[],walk=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT);
  let start=0,node;
  while(node=walk.nextNode()){
   for(let i=0;i<node.length;i++){const at=source.indexOf(node.data[i],start);if(at<0)continue;points.push({node,i,at});start=at+1;}
  }
  return points;
 }
 function offset(end){
  const sel=getSelection();if(!sel.rangeCount)return 0;
  const range=sel.getRangeAt(0),node=end?range.endContainer:range.startContainer,i=end?range.endOffset:range.startOffset;
  const pts=mapped();return pts.find(p=>p.node===node&&p.i===i)?.at??(pts.find(p=>p.node===node&&p.i===i-1)?.at+1||0);
 }
 Object.defineProperties(editor,{value:{get:()=>source,set:text=>{
  source=text;const result=core.markdown(text);
  editor.dataset.plain=String(result.truncated);if(result.truncated)editor.textContent=text;else editor.innerHTML=result.html;resetHistory();
 }},selectionStart:{get:()=>offset(false)},selectionEnd:{get:()=>offset(true)}});
 editor.setSelectionRange=(a,b)=>{
  const pts=mapped(),first=pts.find(p=>p.at>=a),last=pts.filter(p=>p.at<b).pop();
  if(first&&last)getSelection().setBaseAndExtent(first.node,first.i,last.node,last.i+1);
 };

 const menu=$('.notebook-menu'),tools=$('.notebook-tools');
 const form=make('form','note-url'),url=make('input'),caption=make('input'),ok=make('button','',tr('Применить','Apply')),cancel=make('button','','×');
 url.placeholder=tr('Адрес ссылки','URL');caption.placeholder=tr('Текст ссылки','Link text');
 for(const f of [url,caption]){f.setAttribute('aria-label',f.placeholder);f.autocomplete='off';}
 cancel.type='button';cancel.title=tr('Отмена','Cancel');form.hidden=true;
 form.append(caption,url,ok,cancel);tools.after(form);
 const picker=make('input');picker.type='file';picker.accept='image/png,image/jpeg,image/webp,image/gif,image/bmp';picker.hidden=true;panel.append(picker);
 let pendingLink=null,pendingFile=null;
 function dismiss(){recentBox.hidden=true;url.setCustomValidity('');form.hidden=true;pendingLink=null;url.value=caption.value='';menu.open=false;}
 document.addEventListener('pointerdown',e=>{
  if(!recentBox.contains(e.target)&&!recentButton.contains(e.target))recentBox.hidden=true;
  if(!menu.contains(e.target))menu.open=false;
  if(!form.hidden&&!form.contains(e.target))dismiss();
 },true);
 function remember(){
  const sel=getSelection(),range=sel.rangeCount&&editor.contains(sel.anchorNode)?sel.getRangeAt(0).cloneRange():document.createRange();
  if(!editor.contains(range.startContainer)){range.selectNodeContents(editor);range.collapse(false);}
  return {range,rec:record(),version:record()?.version};
 }
 function restore(m){
  if(!m||blocked||panel.hidden||m.rec!==record()||m.version!==record()?.version||!editor.contains(m.range.startContainer))return false;
  editor.focus();getSelection().removeAllRanges();getSelection().addRange(m.range);return true;
 }
 function showLink(){
  const m=remember(),r=m.range,a=(r.startContainer.parentElement?.closest('a'));
  if(a&&editor.contains(a))r.selectNode(a);
  pendingLink=m;caption.value=r.toString();url.value=a?.href||core.safeURL(caption.value)||'';
  form.hidden=false;url.focus();url.select();
 }
 cancel.onclick=()=>{restore(pendingLink);dismiss()};
 form.onsubmit=e=>{
  e.preventDefault();const raw=url.value.trim(),href=core.safeURL(/^[\w-]+(?:\.[\w-]+)+(?:\/|$)/i.test(raw)?'https://'+raw:raw);
  if(!href){url.setCustomValidity(tr('Введите адрес http или https','Enter an HTTP or HTTPS address'));url.reportValidity();return;}
  if(restore(pendingLink))document.execCommand('insertHTML',false,'<a rel="noreferrer" href="'+core.escape(href)+'">'+core.escape(caption.value.trim()||href)+'</a>');
  dismiss();
 };
 url.oninput=()=>url.setCustomValidity('');
 const recent=[],recentBox=make('div','note-recent'),recentButton=make('button','notebook-format','◷');
 recentButton.type='button';recentButton.title=tr('Недавние картинки','Recent images');
 recentButton.setAttribute('aria-label',recentButton.title);
 recentButton.hidden=recentBox.hidden=true;tools.append(recentButton);tools.after(recentBox);
 recentButton.onpointerdown=e=>e.preventDefault();
 recentButton.onclick=()=>{
  if(!recentBox.hidden){recentBox.hidden=true;return;}
  const m=remember();recentBox.replaceChildren();
  for(const data of recent){
   const b=make('button'),img=make('img');img.alt=tr('Вставить картинку','Insert picture');img.src=data;b.type='button';b.append(img);
   b.onpointerdown=e=>e.preventDefault();b.onclick=()=>{recentBox.hidden=true;placePicture(data,m);};recentBox.append(b);
  }
  recentBox.hidden=false;
 };
 function placePicture(data,m){
  if(!restore(m))return;
  if(editor.dataset.plain==='true'||new TextEncoder().encode(source).length+data.length>1000000){
   saveStatus(tr('Недостаточно места в заметке','Note size limit reached'),true);return;
  }
  if(!document.execCommand('insertHTML',false,'<img alt="Image" src="'+data+'">'))return;
  const i=recent.indexOf(data);if(i>=0)recent.splice(i,1);
  recent.unshift(data);recent.length=Math.min(6,recent.length);recentButton.hidden=false;
 }
 async function insertPicture(file,m){
  if(!file||!m)return;
  try{
   if(!/^image\/(png|jpeg|webp|gif|bmp)$/i.test(file.type)||file.size>25*1024*1024)throw Error();
   const bitmap=await createImageBitmap(file),canvas=document.createElement('canvas');
   let data,scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
   try{
    do{
     canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
     canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
     data=canvas.toDataURL('image/webp',.85);scale*=.75;
    }while(data.length>260000&&Math.max(canvas.width,canvas.height)>128);
   }finally{bitmap.close();}
   placePicture(data,m);
  }catch{saveStatus(tr('Не удалось вставить картинку','Could not insert image'),true);}
 }
 picker.onchange=()=>{const m=pendingFile;pendingFile=null;void insertPicture(picker.files[0],m);};
 editor.addEventListener('paste',e=>{
  e.preventDefault();const file=Array.from(e.clipboardData.files).find(f=>f.type.startsWith('image/'));
  if(file)void insertPicture(file,remember());else document.execCommand('insertText',false,e.clipboardData.getData('text/plain'));
 });
 const historyBack=[],historyNext=[];
 let lastHTML='',lastSource='',grouping=false;
 function resetHistory(){
  historyBack.length=historyNext.length=0;lastHTML=editor.innerHTML;lastSource=source;
  pendingFile=null;dismiss();
 }
 function checkpoint(){
  if(grouping||lastHTML===editor.innerHTML)return;
  historyBack.push([lastHTML,lastSource]);historyNext.length=0;
  while(historyBack.length>60||historyBack.length>1&&historyBack.length*lastHTML.length>6000000)historyBack.shift();
  lastHTML=editor.innerHTML;lastSource=source;
 }
 function travel(back){
  const from=back?historyBack:historyNext,to=back?historyNext:historyBack;
  if(!from.length)return;
  to.push([lastHTML,lastSource]);[lastHTML,lastSource]=from.pop();
  editor.innerHTML=lastHTML;source=lastSource;editor.focus();
  getSelection().collapse(editor,editor.childNodes.length);changed();
 }
 function normal(){
  const sel=getSelection();if(!sel.rangeCount||!editor.contains(sel.anchorNode))return;
  const block=(sel.anchorNode.nodeType===1?sel.anchorNode:sel.anchorNode.parentElement).closest('p,li,h1,h2,h3,h4,h5,h6,pre,blockquote,div');
  const legacy=block?.closest('blockquote')&&/^(?:#{1,6} |>|- )/.test(block.textContent);
  if(sel.isCollapsed&&block){const r=document.createRange();r.selectNodeContents(block);sel.removeAllRanges();sel.addRange(r);}
  grouping=true;
  try{
   if(legacy&&sel.toString()===block.textContent&&!block.querySelector('img')){
    const clean=block.textContent.replace(/^(?:(?:#{1,6}|>|[-+*])\s+)+/,'');
    block.textContent=clean;sel.selectAllChildren(block);
   }
   for(const cmd of ['unlink','removeFormat','outdent'])document.execCommand(cmd,false);
   document.execCommand('formatBlock',false,'p');
   document.execCommand('removeFormat',false);
   if(sel.rangeCount)sel.collapseToEnd();
  }finally{grouping=false;source=serialize(editor);checkpoint();changed();}
 }

 // Keep the source intact and never export rich markup or other notes.
 function selectedText(source){
  const selection=window.getSelection();
  if(!selection?.rangeCount||selection.isCollapsed||!source.contains(selection.getRangeAt(0).commonAncestorContainer))return '';
  return selection.toString();
 }
 let copying=false;
 for(const source of [editor,preview]){
  source.addEventListener('dragstart',event=>{
   copying=false;
   const text=selectedText(source);
   if(!text||!event.dataTransfer)return;
   event.dataTransfer.clearData();
   event.dataTransfer.setData('text/plain',text);
   event.dataTransfer.effectAllowed='copy';
   copying=true;
  });
  source.addEventListener('dragend',()=>{copying=false;});
 }
 // Chromium disallows native drops in some secure fields. Only handle
 // trusted local note drags and dispatch the usual form input event.
 const acceptsDrop=e=>copying&&e.isTrusted&&e.target.matches?.('input:is([type=password],[type=text],:not([type])):enabled:not([readonly])')&&e.dataTransfer?.types.includes('text/plain');
 document.addEventListener('dragover',e=>{
  if(acceptsDrop(e)){e.preventDefault();e.dataTransfer.dropEffect='copy';}
 },true);
 document.addEventListener('drop',e=>{
  if(!acceptsDrop(e))return;
  e.preventDefault();copying=false;
  const field=e.target,text=e.dataTransfer.getData('text/plain');
  if(!text||/[\r\n]/.test(text))return;
  field.focus();
  if(field.maxLength>=0&&field.value.length+text.length-(field.selectionEnd-field.selectionStart)>field.maxLength)return;
  field.setRangeText(text,field.selectionStart,field.selectionEnd,'end');
  field.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromDrop'}));
 },true);
 editor.addEventListener('dragover',e=>{
  if(e.dataTransfer?.types.includes('text/plain')){e.preventDefault();e.dataTransfer.dropEffect='copy';}
 });
 editor.addEventListener('drop',e=>{
  e.preventDefault();
  const text=e.dataTransfer?.getData('text/plain');
  if(!text||blocked||e.dataTransfer.files.length)return;
  const range=document.caretRangeFromPoint(e.clientX,e.clientY);
  if(!range||!editor.contains(range.startContainer))return;
  editor.focus();const selection=window.getSelection();
  selection.removeAllRanges();selection.addRange(range);
  document.execCommand('insertText',false,text);
 });
 editor.addEventListener('input',()=>{source=editor.dataset.plain==='true'?editor.innerText:serialize(editor);});
 const ink=make('input','note-color');ink.type='color';ink.value='#6495ed';ink.title=tr('Цвет текста','Text color');ink.style.cssText='width:27px;height:24px;padding:2px;border:0;background:none';
 let bookmark;
 ink.onpointerdown=()=>{const s=getSelection();bookmark=s.rangeCount&&editor.contains(s.anchorNode)?s.getRangeAt(0).cloneRange():null;};
 ink.onchange=()=>{editor.focus();if(bookmark&&editor.contains(bookmark.startContainer)){getSelection().removeAllRanges();getSelection().addRange(bookmark);}document.execCommand('foreColor',false,ink.value);};
 $('.notebook-tools').append(ink);
 function format(kind){
  if(blocked)return;editor.focus();
  const cmd={heading:'formatBlock',quote:'formatBlock',code:'formatBlock',list:'insertUnorderedList',strike:'strikeThrough',task:'insertText',link:'createLink'}[kind]||kind;
  let value={heading:'h2',quote:'blockquote',code:'pre',task:'☐ '}[kind];
  if(kind==='link')return showLink();
  if(kind==='normal')return normal();
  if(kind==='undo'||kind==='redo')return travel(kind==='undo');
  if(kind==='image'){pendingFile=remember();picker.value='';picker.click();return;}
  document.execCommand(cmd,false,value);
 }
 for(const [kind,label,ru,en]of formats){const b=make('button','notebook-format',label);b.type='button';b.dataset.noteFormat=kind;b.title=tr(ru,en);b.setAttribute('aria-label',b.title);b.onpointerdown=e=>e.preventDefault();b.onclick=()=>format(kind);$('.notebook-tools').append(b);}
 for(const element of panel.querySelectorAll('[data-note-command]'))element.onclick=()=>run(()=>command(element.dataset.noteCommand));
 for(const element of panel.querySelectorAll('[data-note-view]'))element.onclick=()=>{ui.view=element.dataset.noteView;renderContent();uiChanged();};
 editor.addEventListener('input',checkpoint);editor.addEventListener('input',changed);title.addEventListener('input',changed);
 editor.addEventListener('click',event=>{const link=event.target.closest('a');if(!link)return;event.preventDefault();if(!event.metaKey&&!event.ctrlKey)return;const url=core.safeURL(link.getAttribute('href'));if(url)void run(async()=>{await minimize();await openPage(url);});});
 panel.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&(menu.open||!form.hidden||!recentBox.hidden)){event.preventDefault();event.stopPropagation();dismiss();editor.focus();return;}
  if(form.contains(event.target))return;
  if(event.target===editor&&!event.isComposing&&(event.metaKey||event.ctrlKey)&&['KeyZ','KeyY'].includes(event.code)){event.preventDefault();event.stopPropagation();travel(event.code==='KeyZ'&&!event.shiftKey);return;}
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(!$('.notebook-find').hidden)command('find-close');else void run(minimize);return;}
  if((event.metaKey||event.ctrlKey)&&['s','f','b','i','w'].includes(event.key.toLowerCase())){event.preventDefault();event.stopPropagation();const key=event.key.toLowerCase();if(key==='s')void run(flush);else if(key==='w')void run(minimize);else if(key==='f'){$('.notebook-find').hidden=false;$('.notebook-find input').focus();}else format(key==='b'?'bold':'italic');}
  if(event.target===editor&&event.key==='Tab'){event.preventDefault();format('indent');}
 });
 $('.notebook-find input').onkeydown=event=>{if(event.key==='Enter'){event.preventDefault();void run(()=>command('find-next'));}};
 const header=$('.notebook-header'),resize=$('.notebook-resize');
 function startDrag(event,kind){if(event.button!==0||event.target.closest('button,input,summary'))return;event.preventDefault();const node=event.currentTarget;node.setPointerCapture(event.pointerId);drag={kind,node,pointer:event.pointerId,x:event.clientX,y:event.clientY,rect:currentRect()};maximized=false;}
 header.onpointerdown=event=>startDrag(event,'move');resize.onpointerdown=event=>{if(event.button!==0)return;event.preventDefault();resize.setPointerCapture(event.pointerId);drag={kind:'resize',node:resize,pointer:event.pointerId,x:event.clientX,y:event.clientY,rect:currentRect()};maximized=false;};
  const edges=[];
 for(const dir of ['n','s','e','w','ne','nw','sw','se']){
  const el=make('span','note-edge');el.dataset.edge=dir;
  const vertical=/[ns]/.test(dir),horizontal=/[we]/.test(dir);
  Object.assign(el.style,{position:'absolute',zIndex:dir.length===2?12:11,cursor:dir+'-resize',touchAction:'none',
   width:horizontal?(vertical?'15px':'7px'):'calc(100% - 30px)',height:vertical?(horizontal?'15px':'7px'):'calc(100% - 30px)',
   [dir.includes('s')?'bottom':'top']:vertical?'0':'15px',[dir.includes('e')?'right':'left']:horizontal?'0':'15px'});
  el.onpointerdown=e=>startDrag(e,dir);panel.append(el);edges.push(el);
 }
 function stretch(r,dir,dx,dy){
  const next={...r};
  if(dir==='resize')dir='se';
  if(dir.includes('w')){next.x=Math.max(8,Math.min(r.x+r.width-380,r.x+dx));next.width=r.x+r.width-next.x;}
  if(dir.includes('n')){next.y=Math.max(8,Math.min(r.y+r.height-280,r.y+dy));next.height=r.y+r.height-next.y;}
  if(dir.includes('e'))next.width=Math.min(workspace.clientWidth-r.x-8,r.width+dx);
  if(dir.includes('s'))next.height=Math.min(workspace.clientHeight-r.y-8,r.height+dy);
  return next;
 }
 for(const node of [header,resize,...edges]){node.onpointermove=event=>{if(!drag||drag.pointer!==event.pointerId)return;const dx=event.clientX-drag.x,dy=event.clientY-drag.y;place(drag.kind==='move'?{...drag.rect,x:drag.rect.x+dx,y:drag.rect.y+dy}:stretch(drag.rect,drag.kind,dx,dy));};node.onpointerup=node.onpointercancel=event=>{if(drag?.pointer!==event.pointerId)return;drag=null;uiChanged();};}
 header.onkeydown=event=>{const delta={ArrowLeft:[-12,0],ArrowRight:[12,0],ArrowUp:[0,-12],ArrowDown:[0,12]}[event.key];if(delta&&event.target===header){event.preventDefault();const rect=currentRect();place({...rect,x:rect.x+delta[0],y:rect.y+delta[1]});uiChanged();}};
 window.addEventListener('resize',()=>{if(!panel.hidden){place(currentRect());uiChanged();}});
 document.addEventListener('pointerdown',event=>{if(!panel.hidden&&!document.querySelector('#settings-dialog[open]')&&!panel.contains(event.target)&&event.target.closest('.page-slot[data-settings-native-page]'))void run(minimize);});
 button.hidden=false;button.onclick=()=>run(()=>panel.hidden?open():minimize());
 N.onNotebook?.(async event=>{
  if(['locked','privacy'].includes(event.type)){recent.length=0;recentButton.hidden=true;recentBox.replaceChildren();blocked=true;ticket++;openTicket++;panel.hidden=true;editor.value='';title.value='';preview.replaceChildren();$('.notebook-notes').replaceChildren();sync();layout();return;}
  if(event.type==='unlocked'){blocked=false;try{await initialize();}catch(error){status(error.message);}for(const rec of records.values())if(rec.saved!==rec.version){try{const persisted=await N.notebook('get',{id:rec.note.id});if(persisted.revision===rec.note.revision||persisted.text===rec.attempt?.text&&persisted.title===rec.attempt?.title){rec.note.revision=persisted.revision;await save(rec);}}catch(error){rec.error=error.message;}}sync();}
 });
 // Fixed connector actions use the ordinary revision-aware editor/store. The
 // target getter returns identity only; note bodies and snippets stay local.
 function homeRead(offset){
  const target=homeTarget(),rec=record();
  if(!target||!Number.isSafeInteger(offset)||offset<0||offset>rec.note.text.length)return null;
  const text=rec.note.text;
  let end=Math.min(text.length,offset+8000);
  if(end<text.length&&/[\uD800-\uDBFF]/.test(text[end-1]))end--;
  return {target,title:rec.note.title,text:text.slice(offset,end),next:end<text.length?end:null,saved:rec.saved===rec.version};
 }
 async function persisted(rec){
  const {id,revision,title,text}=rec.note,version=rec.version;
  const disk=await N.notebook('get',{id});
  return !blocked&&active===id&&rec===record()&&rec.saved===version&&rec.version===version&&disk.id===id&&disk.revision===revision&&disk.text===text&&disk.title===title;
 }
 function homeTarget(kind='',value=''){
  if(kind==='select'){
   if(blocked||typeof value!=='string'||!value||value.length>200)return null;
   const matches=notes.filter(note=>note.id===value);
   const chosen=matches.length?matches:notes.filter(note=>(records.get(note.id)?.note.title??note.title)===value);
   if(chosen.length!==1)return null;
   const note=chosen[0],rec=records.get(note.id),revision=rec?.note.revision??note.revision;
   return Number.isSafeInteger(revision)&&revision>0?{id:note.id,revision,version:rec?.version??0}:null;
  }
  const rec=record();
  return !blocked&&!panel.hidden&&active&&rec?{id:active,revision:rec.note.revision,version:rec.version}:null;
 }
 async function homeAction(kind,text='',{check=async()=>true,target,ticket:homeTicket}={}){
  const initial=homeTarget(kind==='select'?'select':'',text),pinned=target||initial;
  const sameTarget=()=>{const next=homeTarget(kind==='select'?'select':'',text);return kind==='create'||!!pinned&&!!next&&next.id===pinned.id&&next.revision===pinned.revision&&next.version===pinned.version;};
  const permitted=async()=>{if(blocked||!await check()||blocked)throw Error('Доступ к блокноту завершён.');return true;};
  await permitted();
  if(!['find','insert','minimize','create','append','replace','rename','select','copy','export-md','export-txt','save','preview','edit','list'].includes(kind))throw Error('Неизвестная команда блокнота.');
  if(['create','append','replace'].includes(kind)&&(typeof text!=='string'||!text.trim()||text.length>20000))throw Error('Недопустимый текст заметки.');
  if(['rename','select'].includes(kind)&&(typeof text!=='string'||!text.trim()||text.length>200||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(text)))throw Error('Недопустимое название заметки.');
  if(kind==='select'){
   if(!sameTarget())throw Error('Заметка не найдена однозначно или уже изменилась.');
   await open(pinned.id,{valid:()=>!blocked&&sameTarget(),permit:permitted,readTarget:pinned});await permitted();
   return !panel.hidden&&active===pinned.id&&sameTarget();
  }
  if(kind==='create'){
   await initialize();await save();await permitted();
   const note=await N.notebook('create',{title:'',text});
   records.set(note.id,{note,version:0,saved:0,pending:null,timer:0,error:''});updateMeta(note);
   await permitted();ui.view='edit';await open(note.id,{valid:()=>!blocked,permit:permitted});await permitted();
   return !panel.hidden&&active===note.id&&record()?.note.text===text;
  }
  if(panel.hidden||!active)throw Error('Сначала откройте нужную заметку в блокноте.');
  if(!sameTarget())throw Error('Выбранная заметка изменилась. Запросите элементы заново.');
  const id=active;
  if(kind==='find'){
   const at=record().note.text.indexOf(text);if(at<0)return false;
   ui.view='edit';renderContent();editor.focus();editor.setSelectionRange(at,at+text.length);
   await permitted();return sameTarget()&&!panel.hidden&&editor.value.slice(editor.selectionStart,editor.selectionEnd)===text;
  }
  if(kind==='insert'){
   const [before,after]=JSON.parse(text),a=editor.selectionStart,b=editor.selectionEnd;
   if(editor.hidden||record().note.text!==editor.value||editor.value.slice(a,b)!==before)return false;
   text=editor.value.slice(0,a)+after+editor.value.slice(b);kind='replace';
  }
  if(['append','replace','rename'].includes(kind)){
   await save();await permitted();
   if(panel.hidden||active!==id||record()?.version!==pinned.version)throw Error('Выбранная заметка изменилась.');
   const rec=record(),next=kind==='append'?rec.note.text+(rec.note.text?'\n':'')+text:kind==='replace'?text:rec.note.text;
   const nextTitle=kind==='rename'?text.trim():rec.note.title;
   rec.note.text=next;rec.note.title=nextTitle;rec.version++;rec.error='';ui.view='edit';renderContent();
   await save(rec);await permitted();const ok=active===id&&rec.note.text===next&&rec.note.title===nextTitle&&await persisted(rec);await permitted();return ok;
  }
  if(['copy','export-md','export-txt'].includes(kind)){
   await save();await permitted();
   if(panel.hidden||active!==id||record()?.version!==pinned.version)throw Error('Выбранная заметка изменилась.');
   const rec=record(),revision=rec.note.revision,version=rec.version;
   const result=await N.notebook(kind==='copy'?'copy':'export',{id,revision,
    ...(kind==='copy'?{}:{format:kind.slice(7)}),...(homeTicket?{homeShell:{ticket:homeTicket}}:{})});
   await permitted();
   return result?.ok===true&&active===id&&record()===rec&&rec.version===version&&rec.note.revision===revision;
  }
  if(kind==='minimize'){await minimize();await permitted();return panel.hidden&&active===id;}
  if(kind==='save'){await flush();await permitted();const ok=active===id&&await persisted(record());await permitted();return ok;}
  await permitted();
  if(!sameTarget())throw Error('Выбранная заметка изменилась. Запросите элементы заново.');
  if(kind==='list')ui.listOpen=true;else ui.view=kind;
  renderContent();uiChanged();return !panel.hidden&&active===id&&(kind==='list'?ui.listOpen:ui.view===kind);
 }
 sync();return{open,openArchive,flush,sync,homeAction,homeTarget,homeRead,fitSide:()=>{if(!panel.hidden)place(currentRect(),false);},init:()=>initialize().catch(()=>{}),minimize,bounds:()=>panel.hidden?null:panel.getBoundingClientRect(),isOpen:()=>!panel.hidden,hide:()=>{openTicket++;panel.hidden=true;sync();layout();}};
};
