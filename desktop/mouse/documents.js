'use strict';
(()=>{
const el=(tag,cls='',text='')=>{const n=document.createElement(tag);n.className=cls;n.textContent=text;return n};
function button(label,title,fn){
 const b=el('button','',label);b.title=title;b.type='button';b.setAttribute('aria-label',title);b.onclick=fn;return b
}
const A='http://schemas.openxmlformats.org/drawingml/2006/main',P='http://schemas.openxmlformats.org/presentationml/2006/main',R='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const all=(node,name)=>Array.from(node?.getElementsByTagNameNS('*',name)||[]),one=(node,name)=>node?.getElementsByTagNameNS('*',name)[0],direct=(n,k)=>Array.from(n?.children||[]).find(e=>e.localName===k);
const xml=t=>{if(!t||/<!\s*(DOCTYPE|ENTITY)/i.test(t))throw Error('Недоступная часть PPTX');const d=new DOMParser().parseFromString(t,'application/xml');if(one(d,'parsererror'))throw Error('Повреждён XML презентации');return d};
const encode=node=>new XMLSerializer().serializeToString(node);
function add(parent,tag,attrs={}){
 const n=parent.ownerDocument.createElementNS(tag.startsWith('a:')?A:tag.startsWith('p:')?P:parent.namespaceURI,tag);
 for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));parent.append(n);return n
}
function rels(doc){return new Map(all(doc,'Relationship').filter(r=>r.getAttribute('TargetMode')!=='External').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]))}
function slidesEditor({host,document:doc,onChange,status}){
 const parts=doc.parts,bookKey='ppt/presentation.xml',relKey='ppt/_rels/presentation.xml.rels',typeKey='[Content_Types].xml';
 const cache=new Map(),dirty=new Set(Object.keys(doc.draft?.parts||{}).filter(k=>!k.endsWith('.png'))),get=k=>{if(!cache.has(k))cache.set(k,xml(parts[k]));return cache.get(k)};
 const book=get(bookKey),relations=get(relKey),types=get(typeKey),list=one(book,'sldIdLst'),ids=rels(relations),size=one(book,'sldSz');
 const W=Number(size?.getAttribute('cx'))||12192000,H=Number(size?.getAttribute('cy'))||6858000;
 const paths=all(list,'sldId').map(n=>ids.get(n.getAttributeNS(R,'id'))).map(s=>s?.startsWith('/')?s.slice(1):'ppt/'+s);
 if(!paths.length||paths.some(p=>!parts[p]))throw Error('Не удалось прочитать список слайдов');
 let index=Math.min(doc.view?.slide||0,paths.length-1),selected=null,presenting=false;
 const shell=el('section','slideDesk'),rail=el('aside','slideRail'),stage=el('main','slideWork'),page=el('div','slidePage'),tools=el('nav','slideTools');
 page.style.aspectRatio=W+' / '+H;page.style.setProperty('--ratio',W/H);page.tabIndex=0;stage.append(page);shell.append(rail,stage,tools);host.replaceChildren(shell);
 const path=()=>paths[index],tree=k=>one(get(k),'spTree'),touch=(k=path())=>{dirty.add(k);onChange()};
 const palette={accent1:'#3379cf',accent2:'#ef8154',dk1:'#192435',lt1:'#ffffff',tx1:'#192435',bg1:'#ffffff'};
 if(parts['ppt/theme/theme1.xml'])for(const n of one(get('ppt/theme/theme1.xml'),'clrScheme')?.children||[]){
  const c=n.firstElementChild?.getAttribute('val');if(/^[a-f0-9]{6}$/i.test(c))palette[n.localName]='#'+c
 }
 function color(n,defaultColor){
  if(!n)return defaultColor;
  const v=one(n,'srgbClr')?.getAttribute('val');return /^[a-f0-9]{6}$/i.test(v)?'#'+v:palette[one(n,'schemeClr')?.getAttribute('val')]||defaultColor
 }
 const relPath=k=>k.replace('slides/','slides/_rels/')+'.rels';
 function target(k,id){
  const key=relPath(k);if(!parts[key]&&!cache.has(key))return '';
  const s=rels(get(key)).get(id);if(!s)return '';
  const u=new URL(s,'https://mouse.invalid/'+k);return u.origin==='https://mouse.invalid'?u.pathname.slice(1):''
 }
 const attr=(n,k)=>Number(n?.getAttribute(k))||0;
 function geom(node,k){
  const pr=direct(node,'spPr'),xf=direct(pr,'xfrm')||direct(node,'xfrm');
  let src=xf;
  if(!xf&&one(node,'ph')){
   const ph=one(node,'ph'),rp=relPath(k);
   const layout=parts[rp]&&all(get(rp),'Relationship').find(r=>r.getAttribute('Type')?.endsWith('/slideLayout'));
   const lp=layout&&target(k,layout.getAttribute('Id'));
   if(lp&&parts[lp])src=one(all(get(lp),'sp').find(s=>one(s,'ph')&&(one(s,'ph').getAttribute('idx')||'0')===(ph.getAttribute('idx')||'0')),'xfrm')
  }
  const off=one(src,'off'),ext=one(src,'ext');
  return {x:off?attr(off,'x'):W*.08,y:off?attr(off,'y'):H*.12,w:ext?attr(ext,'cx'):W*.84,h:ext?attr(ext,'cy'):H*.18,pr,xf}
 }
 function setGeom(n,g){
  if(!g.pr)return;
  const xf=g.xf||add(g.pr,'a:xfrm');if(!g.xf)g.pr.prepend(xf);
  const a=one(xf,'off')||add(xf,'a:off'),b=one(xf,'ext')||add(xf,'a:ext');
  for(const [node,k,v]of [[a,'x',g.x],[a,'y',g.y],[b,'cx',g.w],[b,'cy',g.h]])node.setAttribute(k,Math.round(v))
 }
 function place(b,g){Object.assign(b.style,{left:g.x/W*100+'%',top:g.y/H*100+'%',width:Math.max(.15,g.w/W*100)+'%',height:Math.max(.15,g.h/H*100)+'%'})}
 function render(k,canvas,interactive){
  canvas.replaceChildren();canvas.style.background=color(one(get(k),'bg'),'#fff');
  const shapes=Array.from(tree(k)?.children||[]).filter(n=>['sp','pic','cxnSp','graphicFrame','grpSp'].includes(n.localName));
  for(const n of shapes){
   const g=geom(n,k),b=el('div','slideObj'),pr=g.pr,kind=one(pr,'prstGeom')?.getAttribute('prst'),line=direct(pr,'ln');
   b._shape=n;place(b,g);b.style.transform='rotate('+attr(g.xf,'rot')/60000+'deg)';canvas.append(b);
   if(n.localName==='pic'){
    const src=doc.media?.[target(k,one(n,'blip')?.getAttributeNS(R,'embed'))]?.dataUrl;
    if(src){const img=el('img');img.src=src;img.draggable=false;b.append(img)}else b.textContent='Изображение'
   }else if(n.localName==='grpSp'||n.localName==='graphicFrame'){
    b.classList.add('slidePlaceholder');b.textContent=all(n,'t').map(t=>t.textContent).join(' ')||'Объект PowerPoint';continue
   }else{
    const fill=color(direct(pr,'solidFill'),one(pr,'noFill')?'transparent':one(n,'fillRef')?'#377ac8':'transparent');
    const stroke=color(line,'#2463ae');
    if(kind==='line'||n.localName==='cxnSp'){
     const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),l=document.createElementNS(svg.namespaceURI,'line');
     for(const [a,v]of Object.entries({x1:'0%',y1:attr(g.xf,'flipV')?'100%':'0%',x2:'100%',y2:attr(g.xf,'flipV')?'0%':'100%',stroke,'stroke-width':Math.max(2,attr(line,'w')/12700)}))l.setAttribute(a,v);
     svg.append(l);b.append(svg)
    }else{
     const bg=el('div','slideFill');bg.style.background=fill;
     if(line&&!one(line,'noFill'))bg.style.border='1px solid '+stroke;
     bg.style.borderRadius=kind==='ellipse'?'50%':kind==='roundRect'?'10%':'0';
     bg.style.clipPath=({triangle:'polygon(50% 0,100% 100%,0 100%)',diamond:'polygon(50% 0,100% 50%,50% 100%,0 50%)',rightArrow:'polygon(0 25%,60% 25%,60% 0,100% 50%,60% 100%,60% 75%,0 75%)'})[kind]||'none';b.append(bg)
    }
    for(const para of all(n,'p')){
     const row=el('div','slideRow');row.style.textAlign=({ctr:'center',r:'right'})[one(para,'pPr')?.getAttribute('algn')]||'left';b.append(row);
     for(const t of all(para,'t')){
      const span=el('span','slideText',t.textContent),rp=one(t.parentNode,'rPr');
      span.style.fontSize=((attr(rp,'sz')||1800)*127/W*100)+'cqw';span.style.color=color(rp,'#192435');span.style.fontWeight=attr(rp,'b')?'700':'400';
      if(interactive){span.ondblclick=e=>{e.stopPropagation();span.contentEditable='plaintext-only';span.focus();document.getSelection().selectAllChildren(span)};
       span.oninput=()=>{t.textContent=span.textContent;touch(k)};span.onblur=()=>{span.contentEditable='false';const thumb=rail.querySelector('[aria-current=true] .slideThumb');if(thumb&&path()===k)render(k,thumb,false)}}
      row.append(span)
     }
    }
   }
   if(!interactive)continue;
   if(n===selected)b.classList.add('isPicked');
   const handle=el('i','slideHandle');b.append(handle);
   b.onpointerdown=e=>{
    if(e.button!==0||e.target.isContentEditable||presenting)return;
    selected=n;page.focus({preventScroll:true});page.querySelector('.isPicked')?.classList.remove('isPicked');b.classList.add('isPicked');
    const start=geom(n,k),r=page.getBoundingClientRect(),resize=e.target===handle;
    const owner=e.target;owner.setPointerCapture(e.pointerId);let last;
    owner.onpointermove=f=>{
     const dx=(f.clientX-e.clientX)*W/r.width,dy=(f.clientY-e.clientY)*H/r.height;
     if(Math.abs(dx)+Math.abs(dy)<10000)return;
     last={...start};
     if(resize){last.w=Math.max(25000,start.w+dx);last.h=Math.max(25000,start.h+dy);if(f.ctrlKey||f.shiftKey)last.h=last.w*start.h/Math.max(1,start.w)}
     else {last.x+=dx;last.y+=dy}place(b,last)
    };
    owner.onpointerup=owner.onpointercancel=f=>{owner.onpointermove=owner.onpointerup=owner.onpointercancel=null;if(last&&f.type==='pointerup'){setGeom(n,last);touch(k)}else place(b,start)}
   }
  }
 }
 function show(){
  rail.replaceChildren(button('＋ Слайд','Добавить слайд',addSlide));
  const order=el('div','slideOrder');
  function moveSlide(step){
   const j=index+step;if(j<0||j>=paths.length)return;
   const nodes=all(list,'sldId');if(step<0)nodes[j].before(nodes[index]);else nodes[j].after(nodes[index]);
   [paths[index],paths[j]]=[paths[j],paths[index]];index=j;touch(bookKey);show()
  }
  order.append(button('↑','Слайд выше',()=>moveSlide(-1)),button('↓','Слайд ниже',()=>moveSlide(1)));rail.append(order);
  paths.forEach((k,i)=>{
   const b=button('', 'Слайд '+(i+1),()=>{index=i;selected=null;show()});b.className='slideTile';b.setAttribute('aria-current',String(index===i));
   const thumb=el('div','slideThumb');thumb.style.aspectRatio=W+' / '+H;
   if(paths.length<40||Math.abs(index-i)<5)render(k,thumb,false);
   b.append(thumb,el('small','',String(i+1)));rail.append(b)
  });render(path(),page,true)
 }
 function addSlide(){
  if(paths.length>=150)return status('Достигнут предел добавления слайдов');
  let i=1;while(parts['ppt/slides/slide'+i+'.xml']||cache.has('ppt/slides/slide'+i+'.xml')||ids.has('rIdMouse'+i))i++;
  const key='ppt/slides/slide'+i+'.xml',id='rIdMouse'+i;
  const slide=xml(encode(get(path()))),sp=one(slide,'spTree');
  for(const n of Array.from(sp.children))if(!['nvGrpSpPr','grpSpPr'].includes(n.localName))n.remove();
  for(const n of Array.from(slide.documentElement.children))if(n.localName!=='cSld')n.remove();
  for(const n of Array.from(one(slide,'cSld').children))if(n!==sp)n.remove();
  const rs=xml(encode(get(relPath(path()))));for(const n of Array.from(rs.documentElement.children))if(!n.getAttribute('Type')?.endsWith('/slideLayout'))n.remove();
  cache.set(key,slide);cache.set(relPath(key),rs);
  add(relations.documentElement,'Relationship',{Id:id,Type:R+'/slide',Target:'slides/slide'+i+'.xml'});
  add(types.documentElement,'Override',{PartName:'/'+key,ContentType:'application/vnd.openxmlformats-officedocument.presentationml.slide+xml'});
  const entry=add(list,'p:sldId',{id:Math.max(255,...all(list,'sldId').map(n=>attr(n,'id')))+1});entry.setAttributeNS(R,'r:id',id);
  ids.set(id,'slides/slide'+i+'.xml');paths.push(key);index=paths.length-1;selected=null;
  for(const k of [bookKey,relKey,typeKey,relPath(key)])dirty.add(k);touch();show()
 }
 function insert(kind){
  const parent=tree(path()),id=Math.max(1,...all(parent,'cNvPr').map(n=>attr(n,'id')))+1;
  const n=add(parent,'p:sp'),nv=add(n,'p:nvSpPr');add(nv,'p:cNvPr',{id,name:'Mouse '+id});add(nv,'p:cNvSpPr',kind==='text'?{txBox:1}:{});add(nv,'p:nvPr');
  const pr=add(n,'p:spPr'),xf=add(pr,'a:xfrm');
  add(xf,'a:off',{x:Math.round(W*(.12+(id%7)*.05)),y:Math.round(H*(.14+(id%7)*.05))});
  add(xf,'a:ext',{cx:Math.round(W*(kind==='text'?.43:.23)),cy:Math.round(H*(kind==='line'?0:kind==='text'?.13:.23))});
  add(add(pr,'a:prstGeom',{prst:kind==='text'?'rect':kind}),'a:avLst');
  if(kind==='text'){
   add(pr,'a:noFill');const body=add(n,'p:txBody');add(body,'a:bodyPr');add(body,'a:lstStyle');
   const run=add(add(body,'a:p'),'a:r');add(run,'a:rPr',{sz:2400});add(run,'a:t').textContent='Текст'
  }else add(add(kind==='line'?add(pr,'a:ln',{w:25400}):pr,'a:solidFill'),'a:srgbClr',{val:paint.value.slice(1).toUpperCase()});
  selected=n;touch();show();page.focus()
 }
 function change(fn){if(!selected)return;fn(selected);touch();show();page.focus()}
 function remove(){change(n=>{n.remove();selected=null})}
 function fontStep(delta){change(n=>{
  for(const run of all(n,'r')){
   let rp=direct(run,'rPr');if(!rp){rp=add(run,'a:rPr');run.prepend(rp)}
   rp.setAttribute('sz',Math.max(600,Math.min(20000,(attr(rp,'sz')||1800)+delta)))
  }
 })}
 const paint=el('input');paint.type='color';paint.value='#17865c';paint.title='Цвет фигуры или текста';
 paint.onchange=()=>change(n=>{
  const prop=direct(n,'spPr');if(!prop||n.localName==='pic')return;
  const text=all(n,'r');
  for(const parent of text.length?text.map(r=>{let rp=direct(r,'rPr');if(!rp){rp=add(r,'a:rPr');r.prepend(rp)}return rp}):[direct(prop,'ln')||prop]){
   for(const c of Array.from(parent.children))if(['solidFill','gradFill','noFill','pattFill'].includes(c.localName))c.remove();
   const fill=add(parent,'a:solidFill');add(fill,'a:srgbClr',{val:paint.value.slice(1).toUpperCase()})
  }
 });
 for(const [symbol,title,kind]of [['Т','Текст','text'],['□','Прямоугольник','rect'],['○','Эллипс','ellipse'],['△','Треугольник','triangle'],['◇','Ромб','diamond'],['→','Стрелка','rightArrow'],['╱','Линия','line']])tools.append(button(symbol,title,()=>insert(kind)));
 tools.append(paint,button('А+','Увеличить текст',()=>fontStep(200)),button('А−','Уменьшить текст',()=>fontStep(-200)),button('↑','На передний план',()=>change(n=>n.parentNode.append(n))),button('↓','На задний план',()=>change(n=>direct(n.parentNode,'grpSpPr')?.after(n))),button('×','Удалить объект',remove));
 const step=d=>{index=Math.max(0,Math.min(paths.length-1,index+d));selected=null;show()};
 const stop=()=>{presenting=false;shell.classList.remove('presenting');if(document.fullscreenElement===shell)document.exitFullscreen();show()};
 tools.append(button('▶','Показ слайдов',()=>{selected=null;presenting=true;shell.classList.add('presenting');show();page.focus();shell.requestFullscreen?.().catch(()=>{})}));
 shell.onfullscreenchange=()=>{if(!document.fullscreenElement)stop()};
 page.onclick=e=>{if(presenting)step(1);else if(e.target===page){selected=null;show()}};
 page.onkeydown=e=>{
  if(e.target.isContentEditable)return;
  if(presenting){if(e.key==='Escape')stop();else if(['ArrowRight',' ','PageDown'].includes(e.key))step(1);else if(['ArrowLeft','PageUp'].includes(e.key))step(-1);return}
  if(['Delete','Backspace'].includes(e.key)){e.preventDefault();remove();return}
  if(selected&&['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
   e.preventDefault();change(n=>{const g=geom(n,path()),d=e.shiftKey?127000:12700;g.x+=e.key==='ArrowLeft'?-d:e.key==='ArrowRight'?d:0;g.y+=e.key==='ArrowUp'?-d:e.key==='ArrowDown'?d:0;setGeom(n,g)})
  }
 };
 const snapshot=()=>({parts:Object.fromEntries([...dirty].map(k=>[k,encode(get(k))]))});
 show();return {pictureTarget:()=>({path:path(),slide:true,W,H}),fillBackground(target,v){
  if(!page.contains(target))throw Error('Выберите слайд или фигуру');
  const shape=target.closest('.slideObj')?._shape;
  let pr;
  if(shape){
   pr=direct(shape,'spPr');if(!pr||shape.localName!=='sp')throw Error('Выберите фигуру');
   for(const n of [...pr.children])if(/^(solid|no|grad|blip|patt|grp)Fill$/.test(n.localName))n.remove()
  }else{
   const c=one(get(path()),'cSld');direct(c,'bg')?.remove();const bg=add(c,'p:bg');c.prepend(bg);pr=add(bg,'p:bgPr')
  }
  const before=[...pr.children].find(n=>!['xfrm','prstGeom','custGeom'].includes(n.localName));
  const fill=add(pr,'a:solidFill');if(before)pr.insertBefore(fill,before);
  add(fill,'a:srgbClr',{val:v.slice(1)});touch();show()
 },getView:()=>({slide:index}),getDraft:snapshot,exportChanges:snapshot,refresh:show,dispose:()=>shell.remove(),currentText:()=>all(selected||get(path()),'t').map(t=>t.textContent).join(' '),
 textItems:()=>paths.flatMap(k=>all(get(k),'t').map(t=>({text:t.textContent,write:s=>{t.textContent=s;dirty.add(k)}}))),
 printNodes:()=>paths.map(k=>{const n=el('div','slidePage');n.style.aspectRatio=W+' / '+H;render(k,n,false);return n})}
}
globalThis.mouseBackgroundTool=(rail,host,apply,status)=>{
 let cancel;
 const b=button('◩','Цвет фона',()=>{
  cancel?.();
  const panel=el('div','mouseFillMenu'),r=b.getBoundingClientRect(),ctrl=new AbortController(),opts={capture:true,signal:ctrl.signal};
  cancel=()=>{ctrl.abort();panel.remove();host.classList.remove('mouseFilling');cancel=null};
  panel.style.left=Math.max(0,r.left-196)+'px';panel.style.top=Math.max(0,Math.min(innerHeight-180,r.top))+'px';
  panel.append(el('strong','','Цвет фона'));
  function pick(v){
   panel.remove();host.classList.add('mouseFilling');status('Нажмите на фон. Esc — отмена');
   host.addEventListener('pointerdown',async e=>{
    if(e.button)return;
    e.preventDefault();e.stopImmediatePropagation();cancel();status('');
    try{await apply(e,v)}catch(err){status(err.message)}
   },opts)
  }
  for(const v of ['#ffffff','#eeeeee','#cccccc','#444444','#000000','#ffdddd','#fff1bc','#d4f6df','#cceaff','#e5ddff']){
   const sw=button('',v,()=>pick(v));sw.style.background=v;panel.append(sw)
  }
  const label=el('label','','Другой цвет'),input=el('input');input.type='color';input.onchange=()=>pick(input.value);label.append(input);panel.append(label);document.body.append(panel);
  document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target)&&!(host.contains(e.target)&&!panel.isConnected))cancel()},opts);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopImmediatePropagation();cancel()}},opts)
 });
 b.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 12l9-9 9 9-9 9zM3 12h18M5 2l8 8M21 16q-4 6 0 6t0-6Z"/><path fill="currentColor" d="M4 12h16l-8 8Z"/></svg>';
 if(rail.tagName==='NAV'&&!rail.classList.contains('officeRail'))b.append(el('span','','Цвет фона'));
 rail.append(b);return ()=>cancel?.()
};
const XDR='http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing',PIC='http://schemas.openxmlformats.org/drawingml/2006/picture';
const relFile=k=>k.replace(/([^/]+)$/,'_rels/$1.rels');
function related(parts,k,id){
 const data=parts[relFile(k)],t=data&&rels(xml(data)).get(id);
 return t?new URL(t,'https://local/'+k).pathname.slice(1):null
}
function pictures(doc){
 const result=new Map();
 for(const k of Object.keys(doc.parts).filter(k=>/^xl\/worksheets\/[^/]+\.xml$/.test(k))){
  if(!doc.parts[relFile(k)])continue;
  const d=one(xml(doc.parts[k]),'drawing'),key=d&&related(doc.parts,k,d.getAttributeNS(R,'id'));
  if(!key||!doc.parts[key])continue;
  for(const pic of all(xml(doc.parts[key]),'pic')){
   const from=one(pic.parentNode,'from'),id=one(pic,'blip')?.getAttributeNS(R,'embed'),media=id&&doc.media[related(doc.parts,key,id)];
   if(!from||!media)continue;
   const addr=k+':'+(+one(from,'row')?.textContent+1)+':'+(+one(from,'col')?.textContent+1);
   if(!result.has(addr))result.set(addr,[]);result.get(addr).push(media.dataUrl)
  }
 }
 return result
}
async function clipboardPNG(file){
 const bitmap=await createImageBitmap(file);
 try{
  const {width,height}=bitmap;if(width*height>16000000)throw Error('Слишком большое изображение');
  const c=el('canvas');c.width=width;c.height=height;c.getContext('2d').drawImage(bitmap,0,0);
  const data=c.toDataURL('image/png');if(data.length>8000000)throw Error('Слишком большое изображение');
  const scale=Math.min(1,500/width,650/height)*9525;
  return {data,cx:Math.round(width*scale),cy:Math.round(height*scale)}
 }finally{bitmap.close()}
}
function pastePicture(parts,out,where,{data,cx,cy}){
 const word=where.path==='word/document.xml',name='mouse'+Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('')+'.png',extent='cx="'+cx+'" cy="'+cy+'"';
 const typeKey='[Content_Types].xml',types=xml(parts[typeKey]),media=(word?'word':where.slide?'ppt':'xl')+'/media/'+name;
 const override=(key,type)=>add(types.documentElement,'Override',{PartName:'/'+key,ContentType:type});
 override(media,'image/png');out[media]=data;
 function link(key,type,target){
  const path=relFile(key),d=xml(parts[path]||'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>');
  const id='r'+name.split('.')[0];add(d.documentElement,'Relationship',{Id:id,Type:R+'/'+type,Target:target});out[path]=encode(d);return id
 }
 const sheet=xml(parts[where.path]);let key=where.path,d=sheet;
 if(where.slide){
  const tree=one(sheet,'spTree'),id=link(key,'image','../media/'+name);
  let n=1;const ids=new Set(all(tree,'cNvPr').map(x=>x.getAttribute('id')));while(ids.has(String(n)))n++;
  const scale=Math.min(1,where.W*.8/cx,where.H*.8/cy),w=Math.round(cx*scale),h=Math.round(cy*scale);
  const pic=add(tree,'p:pic'),nv=add(pic,'p:nvPicPr');
  add(nv,'p:cNvPr',{id:n,name});add(nv,'p:cNvPicPr');add(nv,'p:nvPr');
  const fill=add(pic,'p:blipFill');add(fill,'a:blip').setAttributeNS(R,'r:embed',id);
  add(add(fill,'a:stretch'),'a:fillRect');
  const pr=add(pic,'p:spPr'),xf=add(pr,'a:xfrm'),offset=(all(tree,'pic').length-1)%5*100000;
  add(xf,'a:off',{x:Math.round((where.W-w)/2)+offset,y:Math.round((where.H-h)/2)+offset});
  add(xf,'a:ext',{cx:w,cy:h});add(add(pr,'a:prstGeom',{prst:'rect'}),'a:avLst');
  const ext=direct(tree,'extLst');if(ext)tree.insertBefore(pic,ext);
  out[key]=encode(sheet);out[typeKey]=encode(types);return
 }
 if(!word){
  let n=one(sheet,'drawing');
  if(n){key=related(parts,key,n.getAttributeNS(R,'id'));if(!/^xl\/drawings\/drawing\d+\.xml$/.test(key))throw Error('Недоступный рисунок листа');d=xml(parts[key])}
  else{
   let i=1;while(parts['xl/drawings/drawing'+i+'.xml'])i++;
   key='xl/drawings/drawing'+i+'.xml';override(key,'application/vnd.openxmlformats-officedocument.drawing+xml');
   const root=sheet.documentElement;n=add(root,'drawing');n.setAttributeNS(R,'r:id',link(where.path,'drawing','../drawings/drawing'+i+'.xml'));
   const after=Array.from(root.children).find(x=>/^(legacyDrawing|legacyDrawingHF|picture|oleObjects|controls|webPublishItems|tableParts|extLst)$/.test(x.localName));if(after)root.insertBefore(n,after);
   out[where.path]=encode(sheet);d=xml('<xdr:wsDr xmlns:xdr="'+XDR+'"/>')
  }
 }
 const id=link(key,'image',(word?'':'../')+'media/'+name);
 const used=new Set(all(d,word?'docPr':'cNvPr').map(n=>n.getAttribute('id')));let num=1;while(used.has(String(num)))num++;
 const pic='<z:pic xmlns:z="'+(word?PIC:XDR)+'"><z:nvPicPr><z:cNvPr id="'+num+'" name="'+name+'"/><z:cNvPicPr/></z:nvPicPr><z:blipFill><a:blip r:embed="'+id+'"/><a:stretch><a:fillRect/></a:stretch></z:blipFill><z:spPr><a:xfrm><a:off x="0" y="0"/><a:ext '+extent+'/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></z:spPr></z:pic>';
 const ns=' xmlns:a="'+A+'" xmlns:r="'+R+'"';
 if(word){
  const run=xml('<w:r xmlns:w="'+d.documentElement.namespaceURI+'" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"'+ns+'><w:drawing><wp:inline><wp:extent '+extent+'/><wp:docPr id="'+num+'" name="'+name+'"/><a:graphic><a:graphicData uri="'+PIC+'">'+pic+'</a:graphicData></a:graphic></wp:inline></w:drawing></w:r>').documentElement;
  const target=all(d,'r')[where.index],body=one(d,'body');
  if(target){
   const t=target.children[where.childIndex];
   if(t?.localName==='t'){
    const tail=target.cloneNode(false),style=direct(target,'rPr'),suffix=t.cloneNode(false);
    if(style)tail.append(style.cloneNode(true));
    suffix.textContent=t.textContent.slice(where.end);t.textContent=t.textContent.slice(0,where.start);
    for(const node of [t,suffix])node.setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');
    tail.append(suffix);while(t.nextSibling)tail.append(t.nextSibling);
    target.after(run,tail)
   }else target.after(run)
  }else{const p=add(body,'w:p');body.insertBefore(p,direct(body,'sectPr')||null);p.append(run)}
 }else{
  d.documentElement.append(xml('<xdr:oneCellAnchor xmlns:xdr="'+XDR+'"'+ns+'><xdr:from><xdr:col>'+(where.col-1)+'</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>'+(where.row-1)+'</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext '+extent+'/>'+pic+'<xdr:clientData/></xdr:oneCellAnchor>').documentElement)
 }
 out[key]=encode(d);out[typeKey]=encode(types)
}
globalThis.createMouseOffice=async options=>{
 const {host,document:doc,onChange,status}=options;
 const shell=el('div','officeDesk'),work=el('div','officeWork'),rail=el('nav','officeRail');
 shell.append(work,rail);host.replaceChildren(shell);
 const original=doc.parts,history=[],future=[];let editor,disposed=false,last=doc.draft||{parts:{}},timer,locked=false;
 const kind=doc.kind,create=kind==='pptx'?slidesEditor:kind==='docx'?createMouseWordEditor:createMouseSheetEditor;
 function changed(){
  if(disposed)return;
  if(!timer){history.push(last);if(history.length>25||history.reduce((n,x)=>n+JSON.stringify(x).length,0)>16000000)history.shift();future.length=0}
  clearTimeout(timer);timer=setTimeout(()=>timer=null,350);last=editor.getDraft();onChange()
 }
 async function mount(snapshot,view){
  const next={...doc,parts:{...original,...snapshot.parts},draft:snapshot,view};
  next.media={...doc.media};
  for(const [k,dataUrl] of Object.entries(snapshot.parts||{}))if(k.endsWith('.png'))next.media[k]={mime:'image/png',dataUrl};
  if(kind==='xlsx')next.pictures=pictures(next);
  editor=await create({...options,document:next,host:work,onChange:changed});
  {
   const draft=editor.getDraft.bind(editor),exp=editor.exportChanges.bind(editor);
   const merge=d=>({...d,parts:{...snapshot.parts,...d.parts}});
   editor.getDraft=()=>merge(draft());editor.exportChanges=async()=>merge(await exp())
  }
  if(kind==='docx'){
   rail.querySelectorAll('.word-bold,.word-italic,.word-font').forEach(n=>n.remove());
   const toolbar=work.querySelector('.word-format-bar');
   if(toolbar){rail.prepend(...toolbar.querySelectorAll('button'));toolbar.remove()}
  }
 }
 await mount(last,doc.view);
 const cleanupFill=options.readOnly?null:mouseBackgroundTool(rail,work,(e,v)=>editor.fillBackground(e.target,v),status);
 let inserting=Promise.resolve();
 const pictureSelector='.word-inline-image,.sheetInlinePicture,.slidePage .slideObj img';
 work.addEventListener('click',e=>{
  const img=e.target.closest(pictureSelector);
  if(!img)return;
  e.stopPropagation();img.tabIndex=-1;img.focus({preventScroll:true})
 },true);
 let pendingPicture=null;
 work.addEventListener('copy',e=>{
  const img=e.target.closest(pictureSelector)||e.target.closest('.slidePage')?.querySelector('.isPicked img');
  if(!img||e.target.isContentEditable||!img.naturalWidth)return;
  e.preventDefault();e.stopImmediatePropagation();
  const c=el('canvas');c.width=img.naturalWidth;c.height=img.naturalHeight;
  c.getContext('2d').drawImage(img,0,0);
  const blob=new Promise((resolve,reject)=>c.toBlob(v=>v?resolve(v):reject(Error('Ошибка копирования'))));
  const write=globalThis.MouseNative?.documents&&doc.id?MouseNative.documents('copy-picture',{id:doc.id,png:c.toDataURL()}):navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);
  const task=Promise.all([write,blob]).then(([,file])=>file);pendingPicture=task;
  task.catch(err=>status(err.message)).finally(()=>{if(pendingPicture===task)pendingPicture=null})
 },true);
 if(!options.readOnly)shell.addEventListener('paste',e=>{
  const file=[...e.clipboardData.files].find(f=>f.type.startsWith('image/'))||[...e.clipboardData.items].find(f=>f.type.startsWith('image/'))?.getAsFile();
  if(!file)return;e.preventDefault();e.stopImmediatePropagation();
  insertPicture(file)
 },true);
 if(!options.readOnly)shell.addEventListener('keydown',e=>{
  if(pendingPicture&&(e.metaKey||e.ctrlKey)&&e.code==='KeyV'&&!e.shiftKey&&!e.altKey){
   e.preventDefault();e.stopImmediatePropagation();insertPicture(pendingPicture)
  }
 },true);
 function insertPicture(file){
  inserting=inserting.then(async()=>{
   const where=editor.pictureTarget(),png=await clipboardPNG(await file);if(disposed)return;
   const snap=await editor.exportChanges(),view=editor.getView();
   pastePicture({...original,...snap.parts},snap.parts,where,png);
   if(JSON.stringify(snap).length>31000000)throw Error('Сохраните документ перед вставкой');
   const before=editor.getDraft();editor.dispose();
   try{await mount(snap,view)}catch(err){await mount(before,view);throw err}
   clearTimeout(timer);timer=null;changed();shell.tabIndex=-1;shell.focus({preventScroll:true})
  }).catch(err=>status(err.message))
 }
 async function navigateHistory(redo){
  if(locked)return;const from=redo?future:history,to=redo?history:future;if(!from.length)return;
  clearTimeout(timer);timer=null;to.push(editor.getDraft());const view=editor.getView();last=from.pop();editor.dispose();await mount(last,view);onChange()
 }
 const key=e=>{if((e.ctrlKey||e.metaKey)&&['KeyZ','KeyY'].includes(e.code)){e.preventDefault();e.stopPropagation();void navigateHistory(e.shiftKey||e.code==='KeyY')}};
 shell.addEventListener('keydown',key,true);
 function translator(full){
  const dlg=el('dialog','officeTranslation'),title=el('header'),lang=el('select'),src=el('textarea'),dst=el('textarea'),columns=el('section'),foot=el('footer'),note=el('small');
  const selection=window.getSelection(),selected=selection?.anchorNode&&work.contains(selection.anchorNode)?selection.toString():'';
  const items=full?editor.textItems().filter(x=>x.text.trim()):[];
  src.value=full?items.map(x=>x.text).join('\n'):selected||editor.currentText?.()||'';
  src.readOnly=full;dst.readOnly=true;src.placeholder='Исходный текст';dst.placeholder='Перевод';
  for(const code of ['ru','en','zh-CN','ko','ja','de','fr','es','ar'])lang.add(new Option(new Intl.DisplayNames('ru',{type:'language'}).of(code),code));
  lang.value=shell.dataset.language||'ru';
  let results=null;
  const close=button('×','Закрыть',()=>dlg.close()),start=button('Перевести','Перевести',async()=>{
   if(locked||!src.value.trim())return;locked=true;start.disabled=lang.disabled=src.disabled=true;action.disabled=true;results=null;dst.value='';shell.dataset.language=lang.value;
   try{
    const batch=full?items.map(x=>x.text):[src.value],out=[],seen=new Map();
    let previous=0;
    async function request(source){
     for(let attempt=0;attempt<3;attempt++){
      const wait=Math.max(0,previous+([850,2000,4500][attempt])-Date.now());
      if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
      if(disposed||!dlg.open)throw Error('Перевод остановлен');
      previous=Date.now();
      try{
       const value=await MouseNative.documents('translate-region',{id:doc.id,target:lang.value,source});
       if(!value?.trim())throw Error('Нет перевода');
       return value
      }catch(error){
       if(attempt===2)throw error;
       const limited=/Лимит перевода · (\d+)/.exec(error.message);
       if(limited){
        if(+limited[1]>120)throw error;
        const until=Date.now()+1000*Number(limited[1]);
        while(Date.now()<until&&dlg.open&&!disposed){
         note.textContent='Пауза по лимиту сервиса · '+Math.ceil((until-Date.now())/1000)+' с';
         await new Promise(resolve=>setTimeout(resolve,1000))
        }
       }
      }
     }
    }
    for(const [i,t] of batch.entries()){
     if(disposed||!dlg.open)return;
     note.textContent='Перевод '+(i+1)+' из '+batch.length;
     if(!seen.has(t)){
      const group=[];let length=0;
      for(let j=i;j<batch.length&&group.length<30;j++){
       const v=batch[j];if(v.length+length>1300||/[\r\n]/.test(v))break;
       if(!seen.has(v)&&!group.includes(v)){group.push(v);length+=v.length+1}
      }
      if(group.length>1){
       const values=(await request(group.join('\n'))).split(/\r?\n/);
       if(values.length===group.length&&values.every(x=>x.trim()))group.forEach((v,n)=>seen.set(v,values[n]))
      }
      if(!seen.has(t)){
       let result='';
       for(let pos=0;pos<t.length;){
        let end=Math.min(pos+1400,t.length);
        if(end<t.length&&/[\uD800-\uDBFF]/.test(t[end-1]))end--;
        const source=t.slice(pos,end);pos=end;
        result+=source.trim()?await request(source):source
       }
       seen.set(t,result)
      }
     }
     out.push(seen.get(t));if(i%25===0||i===batch.length-1)dst.value=out.join('\n')
    }
    results=out;action.disabled=false;note.textContent=full?'Изменятся доступные текстовые фрагменты. Формулы сохранятся.':'Перевод готов'
   }catch(e){note.textContent=e.message}finally{locked=false;start.disabled=lang.disabled=src.disabled=false}
  });
  const action=button(full?'Применить перевод':'Копировать',full?'Применить перевод':'Копировать',async()=>{
   if(!results)return;
   if(!full){await navigator.clipboard.writeText(dst.value);action.textContent='Скопировано';return}
   const prior=editor.getDraft(),view=editor.getView();
   try{items.forEach((x,i)=>x.write(results[i]));editor.refresh?.();clearTimeout(timer);timer=null;changed();dlg.close()}
   catch(e){editor.dispose();await mount(prior,view);note.textContent=e.message;action.disabled=true}
  });action.disabled=true;
  lang.onchange=src.oninput=()=>{results=null;action.disabled=true;dst.value=''};
  title.append(el('strong','',full?'Перевод документа':'Перевод выделения'),lang,start,close);
  const left=el('label','','Оригинал'),right=el('label','','Перевод');left.append(src);right.append(dst);columns.append(left,right);
  note.textContent=full?'В Google отправится доступный для правки текст документа.':'В Google отправится только текст слева.';
  foot.append(note,action);dlg.append(title,columns,foot);shell.append(dlg);dlg.onclose=()=>dlg.remove();dlg.showModal()
 }
 for(const [label,title,fn]of [['文','Перевести выделение',()=>translator(false)],['文⁺','Перевести документ',()=>translator(true)],['↶','Отменить',()=>navigateHistory(false)],['↷','Вернуть',()=>navigateHistory(true)]]){
  const b=button(label,title,()=>{try{fn()}catch(e){status(e.message)}});b.onmousedown=e=>e.preventDefault();rail.append(b)
 }
 if(kind==='docx'){
  const toggle=button('‹','Развернуть',()=>{
   const open=rail.classList.toggle('wordExpanded');
   toggle.textContent=open?'›':'‹';toggle.title=open?'Свернуть':'Развернуть';toggle.setAttribute('aria-label',toggle.title);toggle.setAttribute('aria-expanded',String(open))
  });
  toggle.className='wordToggle';toggle.setAttribute('aria-expanded','false');rail.append(toggle)
 }
 async function printPDF(){
  await editor.exportChanges();const pages=editor.printNodes?.();const iframe=el('iframe');iframe.style.cssText='position:fixed;left:-200vw;width:1024px;height:900px';document.body.append(iframe);
  const w=iframe.contentWindow,d=w.document;d.title=doc.name;
  const css=el('style');css.textContent=Array.from(document.styleSheets).flatMap(s=>{try{return Array.from(s.cssRules,r=>r.cssText)}catch{return []}}).join('\n')+
  ' @page{size:'+(kind==='docx'?'A4':'A4 landscape')+';margin:10mm}body{display:block!important;overflow:visible!important;color:#111!important;background:white!important;height:auto!important} .word-document-paper,.slidePage{width:100%!important;max-width:none!important;margin:0!important;box-shadow:none!important;break-after:page} .slidePage{position:relative;container-type:inline-size} .slideHandle{display:none} table{border-collapse:collapse;width:100%}td,th{border:1px solid #ddd;padding:4px;overflow-wrap:anywhere}';
  d.head.append(css);
  const nodes=pages||[work.querySelector('.word-document-paper,.mouse-sheet-grid').cloneNode(true)];
  for(const n of nodes){for(const b of n.querySelectorAll('button'))b.replaceWith(b.textContent);d.body.append(n)}
  try{await Promise.all(Array.from(d.images,i=>i.decode().catch(()=>{})));w.onafterprint=()=>setTimeout(()=>iframe.remove(),500);w.print()}finally{setTimeout(()=>iframe.remove(),300000)}
 }
 async function home(q,valid){
  if(locked||disposed||!['docx','xlsx'].includes(doc.kind))return null;
  await inserting;if(!await valid()||locked||disposed)return null;
  if(q.op==='undo'){
   if(!history.length)return null;
   const before=JSON.stringify(editor.getDraft());await navigateHistory(false);
   if(!await valid()||JSON.stringify(editor.getDraft())===before)return null;
   q={};
  }
  if(doc.kind==='xlsx')return editor.home(q);
  const items=editor.textItems();
  if(q.op==='replace'){
   if(!Number.isSafeInteger(q.index)||items[q.index]?.text!==q.before)return null;
   clearTimeout(timer);timer=null;items[q.index].write(q.text);changed();
   return editor.textItems()[q.index]?.text===q.text?{index:q.index,text:q.text}:null;
  }
  if(q.op)return null;
  const offset=q.offset||0;
  return {total:items.length,offset,runs:items.slice(offset,offset+20).map((v,n)=>({index:offset+n,text:v.text.slice(0,500),length:v.text.length}))};
 }
 return {home,flushText:()=>inserting,printPDF,navigateHistory,getDraft:()=>editor.getDraft(),getView:()=>editor.getView(),exportChanges:async()=>{await inserting;return editor.exportChanges()},dispose(){cleanupFill?.();disposed=true;clearTimeout(timer);editor.dispose();shell.remove()}}
};
})();

'use strict';
const mouseOfficeKinds=['docx','xlsx','pptx'];
globalThis.createMouseDocumentsUI=({N,active,activate,status:browserStatus})=>{
 const records=new Map();let busy=0,transactionHeld=false,syncing=Promise.resolve();
 const button=document.createElement('button');button.id='documents-button';button.type='button';button.title='Открыть документ в окне · '+(N.platform==='win32'?'Ctrl+O':'⌘O');button.setAttribute('aria-label',button.title);button.innerHTML='<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M6 2h8l4 4v16H6zM14 2v5h4M9 11h6M9 15h6M9 18h4"/></svg>';button.append(document.createTextNode(' Открыть документ…'));document.querySelector('#settings-document-actions').append(button);
 const editable=k=>k==='pdf'||mouseOfficeKinds.includes(k);
 function newMenu(){
  const select=document.createElement('select');select.className='officeNew';select.setAttribute('aria-label','Создать документ');
  for(const [key,name] of [['','Создать'],['docx','Word'],['xlsx','Excel'],['pptx','Презентация']])select.add(new Option(name,key));
  select.onchange=()=>{const create=select.value;select.value='';if(create)void safe(()=>openFile({create}))};return select
 }
 button.after(newMenu());
 const blocked=()=>busy>0||transactionHeld;
 function status(r,message){const text=String(message||'');if((r?.host?.classList.contains('pdfdesk')||r?.host?.querySelector('.officeDesk'))){r.node.querySelector('.document-footer span').textContent=text||'PDF';return}if(r?.node){const notice=r.node.querySelector('.document-notice');if(notice.textContent!==text)notice.textContent=notice.title=text;}if(!r?.node?.isConnected&&text)browserStatus(text);}
 const safe=(fn,r)=>Promise.resolve().then(fn).catch(error=>{if(!r||records.get(r.id)===r)status(r,error.message);});
 function draw(){
  const locked=blocked();button.disabled=locked;
  for(const r of records.values())if(r.node){if(editable(r.kind)){
    let tabs=r.node.querySelector('.pdf-tabs');
    if(!tabs){tabs=document.createElement('div');tabs.className='pdf-tabs';tabs.style.cssText='display:flex;overflow:auto;flex:1;gap:5px;white-space:nowrap';r.node.querySelector('.officeNew').before(tabs)}
    const offset=tabs.scrollLeft;tabs.replaceChildren();
    for(const item of records.values())if(item.private===r.private){const b=document.createElement('button');b.textContent=item.name+(item.dirty?' •':'');b.disabled=item===r||locked;b.onclick=()=>safe(()=>activate(item.id),r);const group=document.createElement('div');group.className='docLayer';group.dataset.current=String(item===r);
     const close=document.createElement('button');close.type='button';close.className='closeLayer';close.textContent='×';close.title='Закрыть '+item.name;close.setAttribute('aria-label',close.title);close.disabled=locked;
     close.onclick=()=>safe(()=>closeDocument(item.id),r);b.title=item.name;group.append(b,close);tabs.append(group)}
    tabs.scrollLeft=offset;
    if(r.visible&&!r.scrolled){r.scrolled=true;requestAnimationFrame(()=>{const current=tabs.querySelector('[data-current=true]');if(current&&current.offsetLeft+current.offsetWidth>tabs.clientWidth)tabs.scrollLeft=current.offsetLeft+current.offsetWidth-tabs.clientWidth})}
   }
   const waiting=locked||!!r.loading;
   if(r.save){r.print.disabled=waiting||!!r.printing;r.save.disabled=waiting;r.save.textContent=r.dirty?'Сохранить •':'Сохранить';}if(r.node.getAttribute('aria-busy')!==String(waiting))r.node.setAttribute('aria-busy',String(waiting));r.host.inert=waiting;r.node.querySelector('.document-open').disabled=waiting;const name=r.node.querySelector('.document-name');if(name.textContent!==r.name)name.textContent=name.title=r.name;}
 }
 function record(info){let r=records.get(info.id);if(!r){r={...info,editor:null,node:null,host:null,loading:null,loadedRevision:null,token:0,visible:false,view:null,suspendTimer:0};records.set(r.id,r);}return r;}
 function makePane(r){
  if(r.node)return r.node;const node=document.createElement('section');node.className='document-pane';node.dataset.documentId=r.id;node.dataset.kind=r.kind;node.dataset.readOnly='true';node.setAttribute('aria-label','Просмотр документа '+r.name);
  node.innerHTML='<header class="document-heading"><span class="document-product-icon" aria-hidden="true">▤</span><div class="document-heading-title"><strong class="document-name"></strong><small class="document-format"></small></div><button class="document-open" type="button">Открыть…</button></header><div class="document-notice" role="status"></div><main class="document-editor-host"></main><footer class="document-footer"><span>Только просмотр</span><span>'+(N.platform==='win32'?'На этом компьютере':'На этом Mac')+'</span></footer>';
  if(editable(r.kind)){
   r.save=document.createElement('button');r.save.className='document-save-main';r.save.type='button';r.save.textContent='Сохранить';
   r.save.onclick=()=>void save(r.id);const open=node.querySelector('.document-open');
   r.print=document.createElement('button');r.print.type='button';r.print.textContent='Печать';
   r.print.onclick=()=>void safe(async()=>{
    if(r.printing||blocked())return;
    r.printing=true;r.print.disabled=true;
    try{const editor=await ensureEditor(r);await editor.printPDF()}
    finally{r.printing=false;draw()}
   },r);
   open.before(newMenu(),r.print);open.after(r.save);
   node.dataset.readOnly='false';node.querySelector('.document-footer span').textContent=r.kind.toUpperCase()+' · Редактирование';
  }
  r.node=node;r.host=node.querySelector('.document-editor-host');node.querySelector('.document-format').textContent=({pdf:'PDF',docx:'Word · DOCX',xlsx:'Excel · XLSX',pptx:'Презентация · PPTX',text:'Текст · UTF-8',image:'Изображение'})[r.kind]||'Документ';node.querySelector('.document-open').onclick=()=>void safe(openFile,r);draw();return node;
 }
 function rememberView(r){if(r.editor?.getView)r.view=r.editor.getView();}
 function disposeEditor(r){r.token++;r.editor?.dispose();r.editor=null;r.loadedRevision=null;r.host?.replaceChildren();}
 function disposeRecord(r){clearTimeout(r.suspendTimer);disposeEditor(r);r.node?.remove();records.delete(r.id);}
 async function ensureEditor(r){
  if(r.editor&&r.loadedRevision===r.revision)return r.editor;
  if(r.loading){await r.loading;return ensureEditor(r);}
  if(records.get(r.id)!==r)throw Error('Документ закрыт');makePane(r);rememberView(r);disposeEditor(r);const token=r.token;
  const work=(async()=>{
   const data=await N.documents('read',{id:r.id});if(records.get(r.id)!==r||token!==r.token)throw Error('Документ закрыт');status(r,'Открываю '+data.name+'…');let editor;
   const options={host:r.host,document:{...data,view:r.view},readOnly:!editable(data.kind)||data.readOnly===true,onChange:()=>draft(r),status:message=>status(r,message)};
   if(data.kind==='pdf')editor=await createMousePDFEditor(options);
   else if(mouseOfficeKinds.includes(data.kind)){
    if(data.readOnly)throw Error('Для этого файла правка недоступна');
    editor=await createMouseOffice(options);
    status(r,data.kind==='pptx'?'Двойной щелчок по тексту для правки · Стрелки — перемещение · Delete — удалить':data.kind==='xlsx'?'Выберите ячейку и начните ввод · Enter — применить':'Нажмите на текст для правки · Enter — новый абзац')
   }
   else if(['darwin','win32'].includes(N.platform)&&data.kind==='image')editor=createMouseDocumentImage(options);
   else{const field=document.createElement('textarea');field.className='document-text';field.spellcheck=false;field.readOnly=true;field.setAttribute('aria-readonly','true');field.setAttribute('aria-label',data.name);field.value=new TextDecoder('utf-8',{fatal:true}).decode(data.bytes);r.host.append(field);editor={getView:()=>({top:field.scrollTop,left:field.scrollLeft,start:field.selectionStart,end:field.selectionEnd}),dispose:()=>field.remove()};if(r.view){field.scrollTop=r.view.top||0;field.scrollLeft=r.view.left||0;field.setSelectionRange(r.view.start||0,r.view.end||0);}status(r,'Текстовый документ · UTF-8 · Только просмотр');}
   if(records.get(r.id)!==r||token!==r.token){editor?.dispose();throw Error('Документ закрыт');}
   r.editor=editor;r.loadedRevision=data.revision;r.revision=data.revision;return editor;
  })();r.loading=work;draw();try{return await work;}finally{if(r.loading===work)r.loading=null;draw();}
 }
 function suspendLater(r){
  if(r.dirty||r.writing||r.suspendTimer||r.visible||!r.editor&&!r.loading)return;
  r.suspendTimer=setTimeout(()=>{r.suspendTimer=0;if(r.visible||blocked())return;rememberView(r);disposeEditor(r);},1200);
 }
 function mount(slots){
  for(const r of records.values())r.visible=false;
  for(const {slot,item}of slots){const id=item?.documentId;if(!id)continue;const r=record({id,name:item.title,kind:item.documentKind,revision:item.revision,dirty:false,readOnly:true,private:item.private});r.visible=true;clearTimeout(r.suspendTimer);r.suspendTimer=0;const node=makePane(r);if(node.parentNode!==slot)slot.append(node);const empty=slot.querySelector(':scope>.empty');if(empty)empty.hidden=true;if(!transactionHeld)void safe(()=>ensureEditor(r),r);}
  for(const r of records.values())if(!r.visible){r.node?.remove();suspendLater(r);}draw();
 }
 async function sync(state){
  const work=syncing.then(async()=>{
   const value=state||await N.documents('state');const wanted=new Set();for(const info of value.documents){wanted.add(info.id);const r=record(info),revised=r.revision!==undefined&&r.revision!==info.revision;Object.assign(r,info);if(revised&&r.editor&&!blocked()){rememberView(r);disposeEditor(r);if(r.visible)void safe(()=>ensureEditor(r),r);}}
   for(const r of [...records.values()])if(!wanted.has(r.id))disposeRecord(r);draw();
  });syncing=work.catch(()=>{});return work;
 }
 async function openFile({check=async()=>true,ticket,context,create}={}){
  if(blocked())return;busy++;draw();try{if(!await check())return;document.querySelector('#settings-dialog[open]')?.close();const info=await N.documents('open',ticket?{homeShell:{ticket}}:create?{create}:undefined);if(!info||!await check())return;const r=record(info);Object.assign(r,info);const accepted=await activate(info.id,context);if(accepted===false||!await check()||ticket&&active()!==info.id)return;await ensureEditor(r);if(!await check()||ticket&&active()!==info.id||records.get(info.id)!==r)return;return info;}finally{busy--;draw();}
 }
 if(['darwin','win32'].includes(N.platform)&&N.dropDocuments&&N.onDocumentsOpened){
  if(N.platform==='win32'){
   const native=e=>e.isTrusted&&!e.defaultPrevented&&Array.from(e.dataTransfer?.types||[]).includes('Files')&&!e.composedPath().some(n=>n.matches?.('input[type=file],[data-native-file-drop="ignore"]'));
   window.addEventListener('dragover',e=>{if(native(e)){e.preventDefault();e.dataTransfer.dropEffect=blocked()?'none':'copy'}},true);
   window.addEventListener('drop',e=>{
    if(!native(e))return;
    const files=Array.from(e.dataTransfer.files);
    if(!files.length||!files.every(f=>/\.(pdf|docx|xlsx|pptx)$/i.test(f.name)))return;
    e.preventDefault();e.stopImmediatePropagation();
    if(blocked()){browserStatus('Дождитесь завершения действия с документом');return}
    void safe(()=>N.dropDocuments(files))
   },true)
  }
  const accepts=event=>event.isTrusted&&!event.defaultPrevented&&!(event.composedPath?.()||[event.target]).some(node=>node?.isContentEditable||node?.matches?.('input[type="file"],[data-native-file-drop="ignore"]'));
  window.addEventListener('dragover',event=>{if(accepts(event)&&Array.from(event.dataTransfer?.types||[]).includes('Files')){event.preventDefault();event.dataTransfer.dropEffect=blocked()?'none':'copy';}});
  window.addEventListener('drop',event=>{if(!accepts(event))return;const files=Array.from(event.dataTransfer?.files||[]);if(!files.length)return;event.preventDefault();if(blocked()){browserStatus('Дождитесь завершения действия с документом');return;}void safe(()=>N.dropDocuments(files));});
  N.onDocumentsOpened(value=>void safe(async()=>{
   if(transactionHeld||!value||!Array.isArray(value.documents)||!value.documents.length)return;
   await sync();const info=value.documents[value.documents.length-1],r=records.get(info.id);if(!r||r.private!==value.private)return;
   const accepted=await activate(info.id,{desktopId:value.desktopId,private:value.private});if(accepted===false||records.get(info.id)!==r)return;await ensureEditor(r);
  }));
 }
 function draft(r){
  if(!r.editor||!editable(r.kind))return;
  r.dirty=true;draw();
  const send=async()=>{do{
   r.again=false;
   await N.documents('draft',{id:r.id,expectedRevision:r.loadedRevision,draft:r.editor.getDraft()});
  }while(r.again);};
  if(r.writing){r.again=true;return;}
  r.draftError=null;
  r.writing=send().catch(e=>{r.draftError=e;status(r,e.message);}).finally(()=>{r.writing=null;});
 }
 async function exportDocument(id){
  const r=records.get(id);
  if(!editable(r?.kind))throw Error('Только для просмотра');
  const editor=await ensureEditor(r);
  await editor.flushText?.();
  while(r.writing)await r.writing;
  if(r.draftError)throw r.draftError;
  return editor.exportChanges();
 }
 async function save(id=active()){
  if(typeof id!=='string')id=active();
  const r=records.get(id);if(blocked()||!editable(r?.kind))return false;
  busy++;draw();
  try{
   const expectedRevision=r.revision,payload=await exportDocument(id);
   const saved=await N.documents('save',{id,expectedRevision,...payload});
   if(!saved.saved)return false;
   rememberView(r);disposeEditor(r);Object.assign(r,saved);
   if(r.visible)await ensureEditor(r);status(r,'Сохранено · '+r.name);return true;
  }catch(e){status(r,e.message);return false;}finally{busy--;draw();}
 }
 async function closeDocument(id=active()){if(blocked()||!id)return false;const result=await N.browser('close',{id});return!result?.cancelled;}
 async function flush(){await syncing;for(const r of records.values()){await r.writing;if(r.draftError)throw r.draftError;}}
 button.onclick=()=>void safe(openFile);N.onDocuments?.(state=>void safe(()=>sync(state)));document.addEventListener('keydown',event=>{if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==='s'&&active()){event.preventDefault();void save();}});
 globalThis.MouseDocumentsTransaction=held=>{transactionHeld=held===true;draw();if(!transactionHeld)for(const r of records.values()){if(r.visible&&(!r.editor||r.loadedRevision!==r.revision))void safe(()=>ensureEditor(r),r);suspendLater(r);}return true;};
 globalThis.MouseExportDocument=exportDocument;globalThis.MouseFlushDocuments=flush;void sync().catch(()=>{});
 return{open:openFile,openFile,save,exportDocument,close:closeDocument,flush,mount,sync,records};
};
