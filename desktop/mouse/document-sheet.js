'use strict';
(function(root){
 // Formula <v> is a saved result, not proof of a new calculation:
 // https://learn.microsoft.com/en-us/office/open-xml/spreadsheet/working-with-formulas
 const F=typeof module==='object'&&module.exports?require('./document-formulas.js'):root.MouseDocumentFormulas;
 const NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main',XML='http://www.w3.org/XML/1998/namespace';
 const MAX_CELLS=100000,MAX_SHEETS=100,ROWS=30,COLS=16;
 const children=(node,name)=>Array.from(node?.childNodes||[]).filter(n=>n.nodeType===1&&(!name||(n.localName||n.nodeName.split(':').pop())===name));
 const child=(node,name)=>children(node,name)[0]||null;
 const descendants=(node,name)=>Array.from(node?.getElementsByTagNameNS?.('*',name)||[]);
 const element=(parent,name)=>parent.ownerDocument.createElementNS(parent.namespaceURI||NS,(parent.prefix?parent.prefix+':':'')+name);
 function xml(text,name,Parser){if(typeof text!=='string'||text.length>8*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Неподдерживаемый XML: '+name);let failed=false;const doc=new Parser({errorHandler:{warning(){},error(){failed=true;},fatalError(){failed=true;}}}).parseFromString(text,'application/xml');if(failed||descendants(doc,'parsererror').length||!doc.documentElement)throw Error('Повреждён XML: '+name);return doc;}
 function richText(node){return descendants(node,'t').filter(t=>{for(let p=t.parentNode;p&&p!==node;p=p.parentNode)if((p.localName||p.nodeName)==='rPh')return false;return true;}).map(n=>n.textContent||'').join('');}
 function range(value){const bits=String(value||'').split(':'),a=F.address(bits[0]),b=F.address(bits[1]||bits[0]);return a&&b?{r0:Math.min(a.row,b.row),r1:Math.max(a.row,b.row),c0:Math.min(a.col,b.col),c1:Math.max(a.col,b.col),anchor:a.ref}:null;}
 const contains=(r,a)=>a.row>=r.r0&&a.row<=r.r1&&a.col>=r.c0&&a.col<=r.c1;
 function partTarget(target,parts){if(typeof target!=='string'||target.length>1000||/^[a-z][a-z\d+.-]*:/i.test(target)||/[?#\\\0]/.test(target))return'';let raw=target.startsWith('/')?target.slice(1):'xl/'+target;try{raw=decodeURIComponent(raw);}catch{return'';}const path=[];for(const segment of raw.split('/')){if(!segment||segment==='.')continue;if(segment==='..'){if(!path.length)return'';path.pop();}else path.push(segment);}const result=path.join('/');return /^xl\/worksheets\/[^/]+\.xml$/.test(result)&&Object.hasOwn(parts,result)?result:'';}
 const builtin={0:'General',1:'0',2:'0.00',3:'#,##0',4:'#,##0.00',9:'0%',10:'0.00%',11:'0.00E+00',14:'mm-dd-yy',15:'d-mmm-yy',16:'d-mmm',17:'mmm-yy',18:'h:mm AM/PM',19:'h:mm:ss AM/PM',20:'h:mm',21:'h:mm:ss',22:'m/d/yy h:mm',49:'@'};
 function format(value,style={},date1904=false){
  if(value===null||value===undefined)return'';if(typeof value==='boolean')return value?'TRUE':'FALSE';if(typeof value!=='number'||!Number.isFinite(value))return String(value);
  const id=Number(style.numFmtId||0),code=style.formatCode||builtin[id]||'General';
  if(id>=14&&id<=22&&value>=0){const day=Math.floor(value),seconds=Math.round((value-day)*86400),stamp=(date1904?Date.UTC(1904,0,1):Date.UTC(1899,11,31))+(day-(!date1904&&day>=60?1:0))*86400000+seconds*1000,date=new Date(stamp);if(!Number.isFinite(date.getTime()))return String(value);const time=date.toLocaleTimeString('ru-RU',{timeZone:'UTC',hour:'2-digit',minute:'2-digit',...(id===19||id===21?{second:'2-digit'}:{})});if(id>=18&&id<=21)return time;const text=!date1904&&day===60?'29.02.1900':date.toLocaleDateString('ru-RU',{timeZone:'UTC',...(id===16?{day:'2-digit',month:'short'}:id===17?{year:'numeric',month:'short'}:{year:'numeric',month:'2-digit',day:'2-digit'})});return id===22?text+' '+time:text;}
  if(code==='General'||code==='@')return String(value);if(/^[0#]+(?:\.[0#]+)?[Ee][+-]0+$/.test(code))return value.toExponential(Math.min(10,code.split(/[Ee]/)[0].split('.')[1]?.length||0));
  const plain=code.replace(/"[^"]*"/g,'').replace(/\\./g,'').trim();if(/^[#0,]+(?:\.[#0]+)?%?$/.test(plain)){const decimals=Math.min(10,(plain.split('.')[1]||'').replace('%','').length),percent=plain.endsWith('%');return new Intl.NumberFormat('ru-RU',{minimumFractionDigits:decimals,maximumFractionDigits:decimals,useGrouping:plain.includes(',')}).format(value*(percent?100:1))+(percent?'%':'');}return String(value);
 }
 class Workbook{
  constructor(parts,{DOMParser:Parser=root.DOMParser,XMLSerializer:Serializer=root.XMLSerializer}={}){
   if(!Parser||!Serializer)throw Error('XML-парсер недоступен');if(!parts||typeof parts!=='object')throw Error('Нет данных книги');this.original={...parts};this.Parser=Parser;this.Serializer=Serializer;this.dirtyParts=new Set();this.results=new Map();this.dirty=false;this.sheets=[];this.byName=new Map();this.styles=[];
   this.book=xml(parts['xl/workbook.xml'],'workbook.xml',Parser);const rels=xml(parts['xl/_rels/workbook.xml.rels'],'workbook.xml.rels',Parser),relations=new Map(descendants(rels,'Relationship').filter(r=>r.getAttribute('TargetMode')!=='External').map(r=>[r.getAttribute('Id'),r]));
   this.date1904=/^(1|true)$/i.test(child(this.book.documentElement,'workbookPr')?.getAttribute('date1904')||'');
   const strings=parts['xl/sharedStrings.xml']?descendants(xml(parts['xl/sharedStrings.xml'],'sharedStrings.xml',Parser),'si'):[];if(strings.length>MAX_CELLS)throw Error('Слишком много строк в книге');this.strings=strings.map(richText);
   if(parts['xl/styles.xml']){const styles=this.styleDoc=xml(parts['xl/styles.xml'],'styles.xml',Parser),formats=new Map(descendants(styles,'numFmt').map(n=>[n.getAttribute('numFmtId'),n.getAttribute('formatCode')]));this.styles=children(child(styles.documentElement,'cellXfs'),'xf').map(n=>({numFmtId:Number(n.getAttribute('numFmtId')||0),formatCode:formats.get(n.getAttribute('numFmtId'))||''}));}
   const sourceSheets=descendants(this.book,'sheet');if(sourceSheets.length>MAX_SHEETS)throw Error('Слишком много листов в книге');const usedPaths=new Set();let count=0;
   for(const entry of sourceSheets){const name=entry.getAttribute('name'),relId=entry.getAttribute('r:id')||Array.from(entry.attributes||[]).find(a=>a.localName==='id')?.value,rel=relations.get(relId),path=partTarget(rel?.getAttribute('Target'),parts);if(!path)continue;const doc=xml(parts[path],path,Parser),sheet={name,id:entry.getAttribute('sheetId'),path,doc,cells:new Map(),rows:new Map(),merges:[],complex:[],protected:!!child(doc.documentElement,'sheetProtection'),maxRow:1,maxCol:1,hidden:entry.getAttribute('state')==='hidden'||entry.getAttribute('state')==='veryHidden'};
    if(!name||this.byName.has(name.toLocaleLowerCase())||usedPaths.has(path))throw Error('Повторяющееся имя или файл листа');usedPaths.add(path);
    for(const row of children(child(doc.documentElement,'sheetData'),'row')){const r=Number(row.getAttribute('r'));if(Number.isInteger(r)&&r>0)sheet.rows.set(r,row);for(const c of children(row,'c')){if(++count>MAX_CELLS)throw Error('Книга превышает предел 100 000 ячеек');const addr=F.address(c.getAttribute('r'));if(!addr||sheet.cells.has(addr.ref))throw Error('Неверный адрес ячейки');const formula=child(c,'f'),kind=c.getAttribute('t'),v=child(c,'v')?.textContent||'',blocked=!!formula&&!!formula.getAttribute('t')&&formula.getAttribute('t')!=='normal';let value,type;
      if(kind==='s'){value=this.strings[Number(v)]??'';type='string';}else if(kind==='inlineStr'){value=richText(child(c,'is'));type='string';}else if(kind==='b'){value=v==='1';type='boolean';}else if(kind==='e'){value=v;type='error';}else if(kind==='str'||kind==='d'){value=v;type='string';}else{value=v===''?null:Number(v);type=value===null?'blank':'number';if(value!==null&&!Number.isFinite(value)){type='error';value='#NUM!';}}
      const cell={ref:addr.ref,node:c,type,value,style:Number(c.getAttribute('s')||0),...(formula?{formula:formula.textContent||''}:{}),blocked:blocked?'Групповая формула пересчитывается в Excel':c.hasAttribute('cm')||c.hasAttribute('vm')?'Расширенный тип ячейки пересчитывается в Excel':''};sheet.cells.set(addr.ref,cell);sheet.maxRow=Math.max(sheet.maxRow,addr.row);sheet.maxCol=Math.max(sheet.maxCol,addr.col);if(blocked){const area=range(formula.getAttribute('ref'));if(area)sheet.complex.push(area);}
    }}
    for(const merge of descendants(child(doc.documentElement,'mergeCells'),'mergeCell')){const area=range(merge.getAttribute('ref'));if(area)sheet.merges.push(area);}this.sheets.push(sheet);this.byName.set(name.toLocaleLowerCase(),sheet);
   }
   if(!this.sheets.length)throw Error('Доступные листы не найдены');this.evaluator=F.createEvaluator({hasSheet:name=>this.byName.has(String(name).toLocaleLowerCase()),getCell:(name,ref)=>{const sheet=this.sheet(name),cell=sheet.cells.get(ref);if(sheet.complex.some(r=>contains(r,F.address(ref))))return{blocked:'Групповая формула пересчитывается в Excel'};return cell||null;}});
  }
  sheet(name){const sheet=this.byName.get(String(name).toLocaleLowerCase());if(!sheet)throw Error('Лист не найден');return sheet;}
  readonly(name,ref){const sheet=this.sheet(name),addr=F.address(ref);if(!addr)return'Неверный адрес';if(sheet.protected)return'Лист защищён от изменений';const cell=sheet.cells.get(addr.ref);if(cell?.blocked)return cell.blocked;if(sheet.complex.some(r=>contains(r,addr)))return'Ячейка входит в групповую формулу';if(sheet.merges.some(r=>contains(r,addr)&&r.anchor!==addr.ref))return'Изменяйте верхнюю левую ячейку объединённого диапазона';return'';}
  input(name,ref){const c=this.sheet(name).cells.get(F.address(ref)?.ref);return c?.formula!==undefined?'='+c.formula:c?.type==='boolean'?(c.value?'TRUE':'FALSE'):c?.value==null?'':String(c.value);}
  display(name,ref,deadline=Infinity){const sheet=this.sheet(name),c=sheet.cells.get(ref),style=this.styles[c?.style||0]||{};if(!c)return{text:'',status:'value'};if(c.formula===undefined&&!c.blocked&&!sheet.complex.some(r=>contains(r,F.address(ref))))return{text:format(c.value,style,this.date1904),status:c.type==='error'?'error':'value'};
   const key=name+'\0'+ref;let result=this.results.get(key);if(!result&&Date.now()<=deadline){result=this.evaluator.cell(name,ref);this.results.set(key,result);}if(!result)return{text:format(c.value,style,this.date1904),status:'pending',message:'Ожидает пересчёта'};
   if(result.status==='calculated')return{text:format(result.value,style,this.date1904),status:'calculated',value:result.value};if(result.status==='error')return{text:result.error,status:'error',message:result.message};return{text:c.value==null?'…':format(c.value,style,this.date1904),status:this.dirty?'stale':'cached',message:result.message+(this.dirty?' · Результат из файла, после изменений не пересчитан':' · Сохранённый результат из файла')};
  }
  ensureCell(sheet,addr){
   let c=sheet.cells.get(addr.ref);if(!c){if(this.sheets.reduce((n,s)=>n+s.cells.size,0)>=MAX_CELLS)throw Error('Достигнут предел ячеек');let data=child(sheet.doc.documentElement,'sheetData');if(!data){data=element(sheet.doc.documentElement,'sheetData');const later=children(sheet.doc.documentElement).find(n=>['sheetCalcPr','sheetProtection','protectedRanges','scenarios','autoFilter','sortState','dataConsolidate','customSheetViews','mergeCells','phoneticPr','conditionalFormatting','dataValidations','hyperlinks','printOptions','pageMargins','pageSetup','headerFooter','rowBreaks','colBreaks','customProperties','cellWatches','ignoredErrors','smartTags','drawing','legacyDrawing','legacyDrawingHF','picture','oleObjects','controls','webPublishItems','tableParts','extLst'].includes(n.localName));sheet.doc.documentElement.insertBefore(data,later||null);}let row=sheet.rows.get(addr.row);if(!row){row=element(data,'row');row.setAttribute('r',String(addr.row));const next=children(data,'row').find(n=>Number(n.getAttribute('r'))>addr.row);data.insertBefore(row,next||null);sheet.rows.set(addr.row,row);}const node=element(row,'c');node.setAttribute('r',addr.ref);const next=children(row,'c').find(n=>F.address(n.getAttribute('r'))?.col>addr.col);row.insertBefore(node,next||null);row.removeAttribute('spans');c={ref:addr.ref,node,style:0};sheet.cells.set(addr.ref,c);}
   return c
  }
  fill(sheet,ref,v){
   const reason=this.readonly(sheet.name,ref);if(reason)throw Error(reason);
   const root=this.styleDoc?.documentElement,xfs=child(root,'cellXfs'),fills=child(root,'fills');
   if(!xfs||!fills)throw Error('Нет стилей ячеек');
   const a=F.address(ref),c=this.ensureCell(sheet,a),xf=children(xfs,'xf')[c.style||0].cloneNode(true);
   const fill=element(fills,'fill'),pattern=element(fill,'patternFill'),fg=element(pattern,'fgColor');
   pattern.setAttribute('patternType','solid');fg.setAttribute('rgb','FF'+v.slice(1).toUpperCase());pattern.append(fg);fill.append(pattern);
   xf.setAttribute('fillId',children(fills,'fill').length);xf.setAttribute('applyFill','1');fills.append(fill);fills.setAttribute('count',children(fills,'fill').length);
   c.style=children(xfs,'xf').length;this.styles[c.style]=this.styles[Number(c.node.getAttribute('s'))||0];c.node.setAttribute('s',c.style);xfs.append(xf);xfs.setAttribute('count',c.style+1);
   sheet.maxCol=Math.max(sheet.maxCol,a.col);sheet.maxRow=Math.max(sheet.maxRow,a.row);this.styleDirty=true;this.dirtyParts.add(sheet.path)
  }
  set(name,ref,input){const sheet=this.sheet(name),addr=F.address(ref),reason=this.readonly(name,ref);if(reason)throw Error(reason);if(typeof input!=='string'||input.length>F.LIMITS.string)throw Error('Слишком длинное значение');if(input===this.input(name,ref))return false;let value=input,type='string',formula;
   if(input.startsWith('=')){if(input.length<2)throw Error('Введите формулу после знака =');try{F.parse(input);}catch(error){throw Error('Формула не изменена: '+error.message);}formula=input.slice(1);value=null;type='blank';}
   else if(input.startsWith("'"))value=input.slice(1);
   else if(input===''){type='blank';value=null;}
   else if(/^(TRUE|FALSE)$/i.test(input)){type='boolean';value=input.toUpperCase()==='TRUE';}
   else if(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$/.test(input.trim())){value=Number(input);if(!Number.isFinite(value))throw Error('Число вне поддерживаемого диапазона');type='number';}
   const c=this.ensureCell(sheet,addr);
   for(const node of children(c.node))if(['f','v','is'].includes(node.localName||node.nodeName.split(':').pop()))c.node.removeChild(node);
   c.node.removeAttribute('t');delete c.formula;Object.assign(c,{type,value});
   if(formula!==undefined){c.formula=formula;const f=element(c.node,'f');f.textContent=formula;c.node.insertBefore(f,c.node.firstChild);}
   else if(type==='string'){c.node.setAttribute('t','inlineStr');const inline=element(c.node,'is'),text=element(c.node,'t');text.setAttributeNS(XML,'xml:space','preserve');text.textContent=value;inline.appendChild(text);c.node.insertBefore(inline,c.node.firstChild);}
   else if(type==='number'||type==='boolean'){if(type==='boolean')c.node.setAttribute('t','b');const v=element(c.node,'v');v.textContent=type==='boolean'?(value?'1':'0'):String(value);c.node.insertBefore(v,c.node.firstChild);}
   sheet.maxRow=Math.max(sheet.maxRow,addr.row);sheet.maxCol=Math.max(sheet.maxCol,addr.col);const dimension=child(sheet.doc.documentElement,'dimension');if(dimension){const previous=range(dimension.getAttribute('ref')),r0=Math.min(previous?.r0||1,addr.row),c0=Math.min(previous?.c0||1,addr.col);dimension.setAttribute('ref',F.column(c0)+r0+':'+F.column(Math.max(previous?.c1||1,sheet.maxCol))+Math.max(previous?.r1||1,sheet.maxRow));}
   this.dirty=true;this.dirtyParts.add(sheet.path);this.results.clear();this.evaluator.reset();return true;
  }
  exportChanges(){if(!this.dirtyParts.size)return{parts:{}};let calc=child(this.book.documentElement,'calcPr');if(!calc){calc=element(this.book.documentElement,'calcPr');const next=children(this.book.documentElement).find(n=>['oleSize','customWorkbookViews','pivotCaches','smartTagPr','smartTagTypes','webPublishing','fileRecoveryPr','webPublishObjects','extLst'].includes(n.localName));this.book.documentElement.insertBefore(calc,next||null);}calc.setAttribute('fullCalcOnLoad','1');calc.setAttribute('forceFullCalc','1');const serializer=new this.Serializer(),parts={'xl/workbook.xml':serializer.serializeToString(this.book)};if(this.styleDirty)parts['xl/styles.xml']=serializer.serializeToString(this.styleDoc);for(const sheet of this.sheets)if(this.dirtyParts.has(sheet.path))parts[sheet.path]=serializer.serializeToString(sheet.doc);return{parts};}
 }

 async function createMouseSheetEditor({host,document:input,onChange=()=>{},status=()=>{},readOnly=false}){
  const workbook=new Workbook(input.parts),doc=host.ownerDocument,view=input.view||{};let sheet=workbook.byName.get(String(view.sheetName||'').toLocaleLowerCase())||workbook.sheets.find(s=>!s.hidden)||workbook.sheets[0],selected=F.address(view.selected)?.ref||'A1',row=Number.isInteger(view.rowOffset)?Math.max(1,Math.min(1048576-ROWS+1,view.rowOffset+1)):1,col=Number.isInteger(view.colOffset)?Math.max(1,Math.min(16384-COLS+1,view.colOffset+1)):1,disposed=false,renderTimer=null,edited=false;
  for(const path of Object.keys(input.draft?.parts||{}))if(path.startsWith('xl/worksheets/'))workbook.dirtyParts.add(path);
  const make=(tag,cls,text)=>{const e=doc.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e;},editor=make('section','mouse-sheet-editor'),toolbar=make('div','mouse-sheet-toolbar'),select=make('select','mouse-sheet-select'),addressInput=make('input','mouse-sheet-address'),formula=make('input','mouse-sheet-formula'),apply=make('button','mouse-sheet-apply','Применить'),info=make('p','mouse-sheet-info'),viewport=make('div','mouse-sheet-viewport'),pager=make('nav','mouse-sheet-pager');
  editor.dataset.editor='xlsx';addressInput.setAttribute('aria-label','Адрес ячейки');addressInput.maxLength=12;formula.setAttribute('aria-label','Значение или формула ячейки');formula.maxLength=F.LIMITS.string;formula.placeholder='Значение или =SUM(A1:A3)';select.setAttribute('aria-label','Лист книги');apply.type='button';viewport.tabIndex=0;viewport.setAttribute('aria-label','Таблица');
  for(const s of workbook.sheets){const option=make('option','',s.name+(s.hidden?' · скрытый':''));option.value=s.name;select.append(option);}select.value=sheet.name;
  editor.dataset.readOnly=String(readOnly);formula.readOnly=readOnly;formula.setAttribute('aria-readonly',String(readOnly));toolbar.append(select,addressInput,formula);if(!readOnly)toolbar.append(apply);editor.append(toolbar,info,viewport,pager);host.replaceChildren(editor);
  function updateBar(){addressInput.value=selected;formula.value=workbook.input(sheet.name,selected);edited=false;const locked=workbook.readonly(sheet.name,selected);formula.disabled=!!locked;apply.disabled=!!locked;const shown=workbook.display(sheet.name,selected);info.textContent=locked||shown.message||(shown.status==='calculated'?'Пересчитано в Mouse':'Текст, числа и формулы. Сложное оформление остаётся в исходном файле.');}
  function commit(){if(readOnly||!edited||formula.disabled)return true;try{const changed=workbook.set(sheet.name,selected,formula.value);edited=false;if(changed){onChange();draw();}updateBar();return true;}catch(error){info.textContent=error.message;status(error.message);formula.focus();return false;}}
  function choose(ref,focus=false){if(!commit())return;const a=F.address(ref);if(!a)return;const nextRow=Math.floor((a.row-1)/ROWS)*ROWS+1,nextCol=Math.floor((a.col-1)/COLS)*COLS+1,changed=selected!==a.ref||row!==nextRow||col!==nextCol;selected=a.ref;row=nextRow;col=nextCol;if(changed)draw();updateBar();if(focus&&!formula.disabled){formula.focus();formula.select();}else viewport.focus({preventScroll:true});}
  function decorate(td,button,r,c){
   const cell=sheet.cells.get(F.column(c)+r);
   if(cell&&workbook.styleDoc){
    const root=workbook.styleDoc.documentElement,xf=child(root,'cellXfs')?.children[cell.style||0],fill=child(root,'fills')?.children[Number(xf?.getAttribute('fillId'))];
    const rgb=fill?.getElementsByTagNameNS('*','fgColor')[0]?.getAttribute('rgb');
    if(rgb&&/^[a-f0-9]{6,8}$/i.test(rgb)){td.dataset.fill=rgb;td.style.backgroundColor='#'+rgb.slice(-6)}
   }
   for(const src of input.pictures?.get(sheet.path+':'+r+':'+c)||[]){
    const img=make('img','sheetInlinePicture');img.src=src;button.append(img);button.style.height='auto';td.style.height='auto'
   }
  }
  function draw(){if(disposed)return;clearTimeout(renderTimer);renderTimer=null;editor.dataset.sheet=sheet.name;const table=make('table','mouse-sheet-grid'),head=make('thead'),labels=make('tr'),body=make('tbody'),deadline=Date.now()+40;let pending=false;labels.append(make('th','',''));for(let c=col;c<Math.min(16385,col+COLS);c++){const th=make('th','',F.column(c));th.scope='col';labels.append(th);}head.append(labels);
   for(let r=row;r<Math.min(1048577,row+ROWS);r++){const tr=make('tr'),label=make('th','',String(r));label.scope='row';tr.append(label);for(let c=col;c<Math.min(16385,col+COLS);c++){const ref=F.column(c)+r,td=make('td'),button=make('button','mouse-sheet-cell-button'),shown=workbook.display(sheet.name,ref,deadline),locked=workbook.readonly(sheet.name,ref);pending||=shown.status==='pending';td.dataset.cell=ref;td.dataset.result=shown.status;td.classList.toggle('selected',ref===selected);td.classList.toggle('readonly',!!locked);button.type='button';button.textContent=shown.text||'\u00a0';button.setAttribute('aria-label',ref+(shown.text?' · '+shown.text:''));button.title=ref+(locked?' · '+locked:shown.message?' · '+shown.message:shown.status==='calculated'?' · Пересчитано в Mouse':'');button.onclick=e=>choose(ref,e.detail>1);button.ondblclick=()=>choose(ref,true);decorate(td,button,r,c);td.append(button);tr.append(td);}body.append(tr);}table.append(head,body);viewport.replaceChildren(table);
   pagerLabel.textContent=F.column(col)+row+' — '+F.column(Math.min(16384,col+COLS-1))+Math.min(1048576,row+ROWS-1);if(pending)renderTimer=setTimeout(draw,24);
  }
  const pagerLabel=make('span','mouse-sheet-page');for(const[label,dr,dc]of[['↑ Строки',-ROWS,0],['↓ Строки',ROWS,0],['← Столбцы',0,-COLS],['→ Столбцы',0,COLS]]){const button=make('button','',label);button.type='button';button.onclick=()=>{if(!commit())return;row=Math.max(1,Math.min(1048576-ROWS+1,row+dr));col=Math.max(1,Math.min(16384-COLS+1,col+dc));draw();};pager.append(button);}pager.append(pagerLabel);
  formula.oninput=()=>{if(readOnly){updateBar();return;}edited=true;onChange();};formula.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();commit();}else if(e.key==='Escape'){e.preventDefault();updateBar();}};apply.onclick=commit;
  addressInput.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();const a=F.address(addressInput.value.trim());if(a)choose(a.ref);else{status('Введите адрес, например A1');addressInput.value=selected;}}};select.onchange=()=>{const next=select.value;if(!commit()){select.value=sheet.name;return;}sheet=workbook.sheet(next);selected='A1';row=col=1;draw();updateBar();};
  viewport.onkeydown=e=>{
   if(!readOnly&&!formula.disabled&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.isComposing&&(e.key.length===1||e.key==='Delete'||e.key==='Backspace')){
    e.preventDefault();formula.focus();formula.value=e.key.length===1?e.key:'';edited=true;onChange();if(!formula.value)commit();return
   }
   const a=F.address(selected),delta={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key];if(delta){e.preventDefault();choose(F.column(Math.max(1,Math.min(16384,a.col+delta[1])))+Math.max(1,Math.min(1048576,a.row+delta[0])));}else if(e.key==='Enter'||e.key==='F2'){e.preventDefault();if(!formula.disabled){formula.focus();formula.select();}}};
  draw();updateBar();if(Number.isFinite(view.scrollLeft))viewport.scrollLeft=Math.max(0,view.scrollLeft);if(Number.isFinite(view.scrollTop))viewport.scrollTop=Math.max(0,view.scrollTop);if(input.draft?.pending){const q=input.draft.pending;sheet=workbook.sheet(q.sheet);select.value=sheet.name;choose(q.ref);formula.value=q.text;edited=true}
  return{
   home(q){
    if(edited||readOnly||sheet.hidden||sheet.protected)return null;
    if(q.op==='sheet'){
     const next=workbook.sheets.find(s=>s.name===q.sheet&&!s.hidden&&!s.protected);
     if(!next)return null;select.value=next.name;select.onchange();if(sheet!==next)return null;
    }
    const a=F.address(q.cell||selected);if(!a)return null;
    const input=()=>workbook.input(sheet.name,a.ref);
    if(q.op==='cell'){
     if(!q.cell||q.sheet!==sheet.name||input()!==q.before||workbook.readonly(sheet.name,a.ref))return null;
     workbook.set(sheet.name,a.ref,q.text);onChange();choose(a.ref);draw();updateBar();
    }else if(q.op&&q.op!=='sheet')return null;
    return {sheets:workbook.sheets.filter(s=>!s.hidden&&!s.protected).map(s=>s.name),sheet:sheet.name,cell:a.ref,input:input(),display:workbook.display(sheet.name,a.ref).text,matched:q.op==='cell'?input()===q.text:undefined};
   },
   pictureTarget(){if(sheet.protected)throw Error('Лист защищён');return {path:sheet.path,...F.address(selected)}},
   fillBackground(target,v){const ref=target.closest('[data-cell]')?.dataset.cell;if(!ref||!commit())throw Error('Выберите ячейку');workbook.fill(sheet,ref,v);choose(ref);draw();onChange()},
   currentText:()=>formula.value,
   textItems(){
    if(!commit())throw Error('Исправьте значение ячейки');
    return workbook.sheets.filter(s=>!s.hidden).flatMap(s=>Array.from(s.cells.values()).filter(c=>!c.formula&&typeof c.value==='string'&&!workbook.readonly(s.name,c.ref)).map(c=>({text:c.value,write:v=>workbook.set(s.name,c.ref,"'"+v)})))
   },
   refresh(){draw();updateBar()},
   printNodes(){
    if(sheet.maxRow*sheet.maxCol>200000)throw Error('Лист слишком большой для печати. Сократите диапазон.');
    const tables=[];
    for(let start=1;start<=Math.max(sheet.maxCol,1);start+=10){
     const table=make('table');table.style.breakAfter='page';
     for(let r=1;r<=Math.max(sheet.maxRow,1);r++){
      const tr=make('tr');for(let c=start;c<=Math.min(start+9,Math.max(1,sheet.maxCol));c++){const td=make('td','',workbook.display(sheet.name,F.column(c)+r).text);decorate(td,td,r,c);tr.append(td)}table.append(tr)
     }
     tables.push(table)
    }
    return tables
   },
   getDraft:()=>({...workbook.exportChanges(),pending:edited?{sheet:sheet.name,ref:selected,text:formula.value}:null}),
   async exportChanges(){if(readOnly)throw Error('Документ открыт только для просмотра');if(!commit())throw Error('Исправьте значение ячейки перед сохранением');return workbook.exportChanges();},getView(){return{sheetName:sheet.name,rowOffset:row-1,colOffset:col-1,selected,scrollLeft:viewport.scrollLeft,scrollTop:viewport.scrollTop};},dispose(){disposed=true;clearTimeout(renderTimer);editor.remove();}};
 }
 const api={Workbook,format,range,partTarget,MAX_CELLS,MAX_SHEETS};if(typeof module==='object'&&module.exports)module.exports=api;else{root.MouseDocumentSheets=Object.freeze(api);root.createMouseSheetEditor=createMouseSheetEditor;}
})(globalThis);
