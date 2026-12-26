'use strict';
// Exact content-stream edits, not paint-over annotations. PDF text is positioned
// glyph runs, not paragraphs: preserve each run's final advance so later text,
// paths and images keep their original positions (ISO 32000-1, 9.4.3/9.4.4).
(function(root){
 const MAX_CONTENT=8*1024*1024,MAX_TOKENS=250000,MAX_GLYPHS=65536,MAX_RUNS=3000;
 const identity=()=>[1,0,0,1,0,0];
 const multiply=(a,b)=>[a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]];
 const point=(m,x,y)=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
 const hex=bytes=>Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join('').toUpperCase();
 const binary=bytes=>{let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return s;};
 const rawBytes=s=>Uint8Array.from(s,c=>c.charCodeAt(0)&255);
 const numeric=n=>{if(!Number.isFinite(n)||Math.abs(n)>1e9)throw Error('Слишком большое смещение текста PDF');return Number(n.toFixed(7)).toString();};
 const name=n=>'/'+n.replace(/[^!-~]|[#%()/<>\[\]{}]/g,c=>'#'+c.charCodeAt(0).toString(16).padStart(2,'0'));
 const fail=message=>{throw Error(message);};
 function tokenize(source){
  let i=0,count=0;const whitespace=c=>c!==undefined&&/[\x00\t\n\f\r ]/.test(c),delimiter=c=>c===undefined||whitespace(c)||'()<>[]{}/%'.includes(c);
  function skip(){while(i<source.length){if(whitespace(source[i])){i++;continue;}if(source[i]==='%'){while(i<source.length&&!/[\r\n]/.test(source[i]))i++;continue;}break;}}
  function token(depth=0){
   if(depth>24||++count>MAX_TOKENS)fail('Слишком сложная структура текста PDF');
   skip();
   if(i>=source.length)return null;const start=i,c=source[i++];
   if(c==='('){let nesting=1;const bytes=[];while(i<source.length&&nesting){let ch=source[i++];if(ch==='\\'){if(i===source.length)fail('Незавершённая строка PDF');ch=source[i++];if(ch==='\r'||ch==='\n'){if(ch==='\r'&&source[i]==='\n')i++;continue;}if(/[0-7]/.test(ch)){let oct=ch;for(let k=0;k<2&&/[0-7]/.test(source[i]||'x');k++)oct+=source[i++];bytes.push(parseInt(oct,8)&255);continue;}bytes.push(({n:10,r:13,t:9,b:8,f:12})[ch]??ch.charCodeAt(0));continue;}if(ch==='(')nesting++;if(ch===')'&&!--nesting)break;if(ch==='\r'){if(source[i]==='\n')i++;bytes.push(10);}else bytes.push(ch.charCodeAt(0));}if(nesting)fail('Незавершённая строка PDF');return{kind:'string',bytes:Uint8Array.from(bytes),start,end:i};}
   if(c==='<'&&source[i]!=='<'){let value='';while(i<source.length&&source[i]!=='>'){if(!whitespace(source[i]))value+=source[i];i++;}if(source[i++]!=='>'||/[^\da-f]/i.test(value))fail('Неверная строка PDF');if(value.length%2)value+='0';return{kind:'string',bytes:Uint8Array.from(value.match(/../g)||[],v=>parseInt(v,16)),start,end:i};}
   if(c==='['||(c==='<'&&source[i]==='<')){const dictionary=c==='<';if(dictionary)i++;const value=[];while(i<source.length){skip();if(dictionary?source.slice(i,i+2)==='>>':source[i]===']'){i+=dictionary?2:1;return{kind:dictionary?'dict':'array',value,start,end:i};}const child=token(depth+1);if(!child)break;value.push(child);}fail('Незавершённый объект PDF');}
   if(c==='/'){let value='';while(!delimiter(source[i]))value+=source[i++];return{kind:'name',value:value.replace(/#([\da-f]{2})/ig,(_,h)=>String.fromCharCode(parseInt(h,16))),start,end:i};}
   if(']>}'.includes(c))fail('Неверная структура PDF');
   let value=c;while(!delimiter(source[i]))value+=source[i++];return{kind:/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value)?'number':'operator',value:/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(value)?Number(value):value,start,end:i};
  }
  const tokens=[];for(let t;(t=token());){tokens.push(t);if(t.kind==='operator'&&t.value==='BI')fail('В этой странице встроенные изображения особого формата: редактирование исходного текста пока недоступно');}return tokens;
 }
 function unicode(bytes){if(bytes.length%2)return null;let s='';for(let i=0;i<bytes.length;i+=2)s+=String.fromCharCode(bytes[i]*256+bytes[i+1]);if(s.startsWith('\uFEFF'))s=s.slice(1);return s&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffd]/.test(s)?s:null;}
 function parseCMap(source){
  const tokens=tokenize(source),map=new Map();
  const add=(src,dst)=>{const value=unicode(dst);if(!src.length||src.length>4||!value||map.size>=MAX_GLYPHS)fail('Неподдерживаемая таблица символов PDF');map.set(hex(src),value);};
  for(let i=0;i<tokens.length;i++){
   const t=tokens[i];if(t.value==='usecmap')fail('Составная таблица символов PDF пока не поддерживается');
   if(t.value==='beginbfchar'){const count=tokens[i-1]?.value;if(!Number.isInteger(count)||count<0||count>MAX_GLYPHS)fail('Неверная таблица символов PDF');for(let j=0;j<count;j++){const a=tokens[++i],b=tokens[++i];if(a?.kind!=='string'||b?.kind!=='string')fail('Неверная таблица символов PDF');add(a.bytes,b.bytes);}}
   if(t.value==='beginbfrange'){const count=tokens[i-1]?.value;if(!Number.isInteger(count)||count<0||count>MAX_GLYPHS)fail('Неверная таблица символов PDF');for(let j=0;j<count;j++){const a=tokens[++i],b=tokens[++i],dst=tokens[++i];if(a?.kind!=='string'||b?.kind!=='string'||a.bytes.length!==b.bytes.length||a.bytes.length>4)fail('Неверная таблица символов PDF');const start=parseInt(hex(a.bytes),16),end=parseInt(hex(b.bytes),16);if(end<start||end-start>MAX_GLYPHS)fail('Слишком большая таблица символов PDF');if(dst?.kind==='array'&&dst.value.length!==end-start+1)fail('Неверная таблица символов PDF');for(let code=start;code<=end;code++){const src=Uint8Array.from((code.toString(16).padStart(a.bytes.length*2,'0')).match(/../g),v=>parseInt(v,16));let out;if(dst?.kind==='array'){if(dst.value[code-start]?.kind!=='string')fail('Неверная таблица символов PDF');out=dst.value[code-start].bytes;}else if(dst?.kind==='string'){out=dst.bytes.slice();let carry=code-start;for(let k=out.length-1;k>=0&&carry;k--){carry+=out[k];out[k]=carry&255;carry>>>=8;}if(carry)fail('Неверная таблица символов PDF');}else fail('Неверная таблица символов PDF');add(src,out);}}}
  }
  if(!map.size)fail('У шрифта нет доступной таблицы символов');return map;
 }
 function decodedStream(P,stream){if(stream instanceof P.PDFRawStream)return P.decodePDFRawStream(stream).decode();if(typeof stream?.getUnencodedContents==='function')return stream.getUnencodedContents();fail('Неподдерживаемый поток PDF');}
 function codec(P,context,font){
  const N=P.PDFName.of,get=(d,k)=>d?.lookup(N(k)),num=(d,k,fallback)=>{const n=get(d,k);return n instanceof P.PDFNumber?n.asNumber():fallback;},fontName=get(font,'BaseFont')?.decodeText?.()||'',subtype=get(font,'Subtype')?.decodeText?.(),encoding=get(font,'Encoding');
  if(!['Type0','Type1','TrueType'].includes(subtype))fail('Этот тип шрифта пока не поддерживается');
  const isCID=subtype==='Type0';const gb=isCID&&['UniGB-UTF16-H','UniCNS-UTF16-H','GBK-EUC-H'].includes(encoding?.decodeText?.())&&encoding.decodeText();if(isCID&&!gb&&encoding?.decodeText?.()!=='Identity-H')fail('Вертикальная или составная кодировка пока не поддерживается');
  let widths,first=0,defaultWidth=0,cidWidths=new Map(),standard=null;
  if(isCID){const descendant=get(font,'DescendantFonts')?.lookup?.(0);if(!(descendant instanceof P.PDFDict))fail('Неверный составной шрифт PDF');defaultWidth=num(descendant,'DW',1000);const w=get(descendant,'W');if(w instanceof P.PDFArray){for(let i=0;i<w.size();){const start=w.lookup(i++)?.asNumber?.(),entry=w.lookup(i++);if(!Number.isInteger(start)||start<0||start>65535)fail('Неверные размеры шрифта PDF');if(entry instanceof P.PDFArray){if(start+entry.size()>65536)fail('Слишком большая таблица шрифта');for(let j=0;j<entry.size();j++){const width=entry.lookup(j)?.asNumber?.();if(!Number.isFinite(width))fail('Неверные размеры шрифта PDF');cidWidths.set(start+j,width);}}else{const end=entry?.asNumber?.(),width=w.lookup(i++)?.asNumber?.();if(!Number.isInteger(end)||end<start||end>65535||!Number.isFinite(width))fail('Неверные размеры шрифта PDF');for(let c=start;c<=end;c++)cidWidths.set(c,width);}}}}
  else{widths=get(font,'Widths');first=num(font,'FirstChar',0);defaultWidth=num(get(font,'FontDescriptor'),'MissingWidth',NaN);if(Object.values(P.StandardFonts).includes(fontName))standard=P.StandardFontEmbedder.for(fontName);}
  if(gb&&!get(font,'ToUnicode')){
   const utf=gb.endsWith('UTF16-H'),decoder=new TextDecoder(utf?'utf-16be':'gbk',{fatal:true,ignoreBOM:true}),seen=new Map();
   if([...cidWidths.keys()].some(k=>utf||k!==7716&&(k<814||k>907)))fail('Нет точных размеров составного шрифта');
   function decode(bytes){
    const glyphs=[];let text='';
    for(let i=0;i<bytes.length;){
     const n=utf||bytes[i]>=128?2:1,part=bytes.subarray(i,i+n);
     if(part.length!==n)fail('Неполный код символа');
     const c=decoder.decode(part),code=n===1?part[0]:part[0]*256+part[1];
     if(c.length!==1||!code)fail('Неоднозначный символ');
     const cid=n===1?(code===32?7716:814+code-33):-1;
     glyphs.push({code,width:cidWidths.get(cid)??defaultWidth,space:n===1&&code===32});
     seen.set(c,hex(part));text+=c;i+=n
    }
    return{text,glyphs}
   }
   function encode(text){
    let encoded='';
    for(const c of text){
     const key=seen.get(c);if(!key)return null;encoded+=key
    }
    return {hex:encoded,...decode(Uint8Array.from(encoded.match(/../g)||[],v=>parseInt(v,16)))}
   }
   return{decode,encode,name:fontName,isCID}
  }
  let map;const cmap=get(font,'ToUnicode');if(cmap){const decoded=decodedStream(P,cmap);if(decoded.length>MAX_CONTENT)fail('Слишком большая таблица символов PDF');map=parseCMap(binary(decoded));}
  else if(!isCID){
   const enc=encoding instanceof P.PDFDict?get(encoding,'BaseEncoding')?.decodeText?.():encoding?.decodeText?.();if(!['WinAnsiEncoding','StandardEncoding',undefined].includes(enc)||(!encoding&&!standard))fail('У шрифта нет однозначной таблицы символов');map=new Map();
   if(enc==='WinAnsiEncoding'){const win=P.StandardFontEmbedder.for('Helvetica').encoding;for(const cp of win.supportedCodePoints){const code=win.encodeUnicodeCodePoint(cp).code;if(code>=32)map.set(code.toString(16).padStart(2,'0').toUpperCase(),String.fromCodePoint(cp));}}
   else if(standard&&!['Symbol','ZapfDingbats'].includes(fontName)){for(let code=32;code<127;code++)map.set(code.toString(16).padStart(2,'0').toUpperCase(),code===39?'\u2019':code===96?'\u2018':String.fromCharCode(code));}
   else fail('У шрифта нет однозначной таблицы символов');
   const diff=encoding instanceof P.PDFDict&&get(encoding,'Differences');
   if(diff){
    const letters='A Be Ve Ghe De Ie Zhe Ze Ii Iishort Ka El Em En O Pe Er Es Te U Ef Kha Tse Che Sha Shcha Hardsign Yeri Softsign Ereversed IU IA'.split(' ');
    const glyphs=new Map([['Gecyrillic','Г'],['gecyrillic','г'],['afii10023','Ё'],['afii10071','ё'],['Iocyrillic','Ё'],['iocyrillic','ё'],['nbspace',' '],['numero','№']]);
    letters.forEach((n,i)=>{const c=String.fromCharCode(1040+i);glyphs.set(n+'cyrillic',c);glyphs.set(n.toLowerCase()+'cyrillic',c.toLowerCase());glyphs.set('afii'+(10017+i+(i>=6)),c);glyphs.set('afii'+(10065+i+(i>=6)),c.toLowerCase())});
    let code=0;
    for(let i=0;i<diff.size();i++){
     const v=diff.lookup(i);if(v instanceof P.PDFNumber){code=v.asNumber();continue}
     const key=code.toString(16).padStart(2,'0').toUpperCase(),n=v.decodeText(),cp=Number.parseInt(n.slice(3),16);
     const ch=glyphs.get(n)||(/^uni[0-9a-f]{4}$/i.test(n)?String.fromCharCode(cp):null);
     if(ch)map.set(key,ch);else map.delete(key);code++;
    }
   }
  }else fail('У шрифта нет таблицы Unicode');
  const lengths=new Set([...map.keys()].map(k=>k.length/2));if(lengths.size!==1)fail('Переменная длина кодов шрифта пока не поддерживается');const codeSize=[...lengths][0];if(isCID?codeSize!==2:codeSize!==1)fail('Неоднозначная кодировка шрифта PDF');
  const reverse=new Map(),observed=new Set();for(const [key,value]of map)if(!reverse.has(value))reverse.set(value,key);
  const width=(code,text)=>{if(isCID)return cidWidths.get(code)??defaultWidth;if(widths instanceof P.PDFArray){const value=widths.lookup(code-first)?.asNumber?.();if(Number.isFinite(value))return value;}if(standard&&[...text].length===1){try{return standard.widthOfTextAtSize(text,1000);}catch{}}if(Number.isFinite(defaultWidth))return defaultWidth;fail('Нет точных размеров символов шрифта');};
  function decode(bytes){if(bytes.length%codeSize)fail('Неполный код символа PDF');const glyphs=[];let text='';for(let i=0;i<bytes.length;i+=codeSize){const key=hex(bytes.subarray(i,i+codeSize)),value=map.get(key);if(value===undefined)fail('В тексте есть символы без таблицы Unicode');const code=parseInt(key,16);glyphs.push({code,width:width(code,value),space:codeSize===1&&code===32});text+=value;observed.add(key);}return{text,glyphs};}
  const descriptor=get(font,'FontDescriptor');
  const explicitWidths=!cmap&&subtype==='TrueType'&&widths instanceof P.PDFArray&&encoding instanceof P.PDFDict&&get(encoding,'BaseEncoding')?.decodeText?.()==='WinAnsiEncoding'&&get(encoding,'Differences') instanceof P.PDFArray&&(!descriptor||!['FontFile','FontFile2','FontFile3'].some(k=>get(descriptor,k)));
  function knownWidth(key){const index=parseInt(key,16)-first;return explicitWidths&&index>=0&&index<widths.size()&&widths.lookup(index)?.asNumber?.()>0}
  function encode(text){let encoded='';for(const c of text){const key=reverse.get(c);if(!key||(!cmap&&!standard&&!observed.has(key)&&!knownWidth(key)))return null;encoded+=key;}const bytes=Uint8Array.from(encoded.match(/../g)||[],v=>parseInt(v,16));return{hex:encoded,...decode(bytes)};}
  return{decode,encode,name:fontName,isCID};
 }
 // Resolve nested form resources in a page-local namespace. Leave shared originals untouched.
 function expandForms(P,doc,source,base){
  const N=P.PDFName.of,ctx=doc.context,res=base?.clone(ctx);
  if(!res?.lookup(N('XObject')))return {source,resources:base};
  let budget=MAX_CONTENT-source.length,serial=0,changed=false;
  const categories=['Font','ExtGState','XObject'];
  for(const key of categories)res.set(N(key),base.lookup(N(key))?.clone(ctx)||ctx.obj({}));
  function expand(obj,depth){
   const dict=obj.dict;
   if(depth>6||!dict||dict.lookup(N('Subtype'))!==N('Form')||['Group','OC','Ref','StructParent','StructParents'].some(k=>dict.has(N(k))))throw Error();
   const local=dict.lookup(N('Resources')),arr=k=>dict.lookup(N(k))?.asArray().map(n=>n.asNumber());
   const [x,y,r,b]=arr('BBox'),mat=arr('Matrix')||identity();
   if(!local||mat.length!==6||![x,y,r,b,...mat].every(Number.isFinite))throw Error();
   const raw=binary(decodedStream(P,obj));budget-=raw.length+300;if(budget<0)throw Error();
   const ops=tokenize(raw),names=new Map(),parts=[];let pos=0,level=0,hasText=false;
   for(let i=0;i<ops.length;i++){
    const t=ops[i];
    if(t.kind==='operator'){
     if(t.value==='q')level++;if(t.value==='Q'&&--level<0)throw Error();
     if(t.value==='BT')hasText=true;
     continue
    }
    if(t.kind!=='name')continue;
    const next=ops[i+1],cat=next?.value==='Do'?'XObject':next?.value==='gs'?'ExtGState':ops[i+2]?.value==='Tf'?'Font':null;
    if(!cat)throw Error();
    const ref=local.lookup(N(cat))?.get(N(t.value));if(!ref)throw Error();
    parts.push(raw.slice(pos,t.start));
    if(cat==='XObject'&&ctx.lookup(ref)?.dict?.lookup(N('Subtype'))===N('Form')){
     parts.push(expand(ctx.lookup(ref),depth+1));hasText=true;pos=next.end;i++;continue
    }
    const key=cat+'/'+t.value,table=res.lookup(N(cat));
    if(!names.has(key)){
     let id;do{id=N('MouseForm'+(++serial))}while(table.has(id));
     names.set(key,id);table.set(id,ref)
    }
    parts.push(String(names.get(key)));pos=t.end
   }
   if(level||!hasText)throw Error();
   return 'q '+mat.map(numeric).join(' ')+' cm '+[x,y,r-x,b-y].map(numeric).join(' ')+' re W n\n'+parts.join('')+raw.slice(pos)+'\nQ'
  }
  const ops=tokenize(source),chunks=[];let start=0;
  for(let i=1;i<ops.length&&budget>0;i++){
   const t=ops[i],name=ops[i-1];if(t.kind!=='operator'||t.value!=='Do'||name.kind!=='name')continue;
   const obj=base.lookup(N('XObject')).lookup(N(name.value));
   if(obj?.dict?.lookup(N('Subtype'))!==N('Form'))continue;
   try{const body=expand(obj,0);chunks.push(source.slice(start,name.start),body);start=t.end;changed=true}catch{}
  }
  const out=chunks.join('')+source.slice(start);
  return changed&&out.length<=MAX_CONTENT?{source:out,resources:res,expanded:true}:{source,resources:base}
 }
 async function inspect(P,doc,pageNumber){
  const target=doc.getPage(pageNumber-1),context=doc.context,N=P.PDFName.of,base=target.node.Resources(),contents=target.node.Contents(),streams=contents instanceof P.PDFArray?contents.asArray():contents?[contents]:[];
  let source='';for(const ref of streams){const data=decodedStream(P,context.lookup(ref));if(source.length+data.length>MAX_CONTENT)fail('Страница слишком велика для редактирования текста');source+=binary(data)+'\n';}
  const form=expandForms(P,doc,source,base),resources=form.resources,fonts=resources?.lookup(N('Font'));source=form.source;
  // Inline only self-contained vector forms. Keep the original form object intact for other pages.
  const formOps=tokenize(source),expansions=[];
  let expanded=source.length;
  for(let i=1;i<formOps.length;i++){
   if(formOps[i].value!=='Do'||formOps[i-1].kind!=='name')continue;
   const obj=resources?.lookup(N('XObject'))?.lookup(N(formOps[i-1].value)),d=obj?.dict;
   if(!d||d.lookup(N('Subtype'))!==N('Form')||d.has(N('Group'))||d.has(N('OC')))continue;
   try{
    const raw=binary(decodedStream(P,obj));
    if(raw.length>100000||expanded+raw.length+300>MAX_CONTENT)continue;
    const ops=tokenize(raw);let depth=0;
    if(ops.some(t=>t.kind==='operator'&&(!['m','l','h','re','q','Q','f','S','s','f*','W','W*','n','cm','rg','RG','G','g','J','j','w','d','M'].includes(t.value)||(t.value==='q'&&++depth>32)||(t.value==='Q'&&--depth<0)))||depth)continue;
    const arr=k=>d.lookup(N(k))?.asArray().map(n=>n.asNumber()),[x,y,r,b]=arr('BBox'),mat=arr('Matrix')||identity();
    if(mat.length!==6||![x,y,r,b,...mat].every(Number.isFinite))continue;
    const text='q '+mat.map(numeric).join(' ')+' cm '+[x,y,r-x,b-y].map(numeric).join(' ')+' re W n\n'+raw+'\nQ';
    expansions.push({start:formOps[i-1].start,end:formOps[i].end,text});expanded+=text.length;
   }catch{}
  }
  for(const e of expansions.reverse())source=source.slice(0,e.start)+e.text+source.slice(e.end);
  const digest=hex(new Uint8Array(await root.crypto.subtle.digest('SHA-256',rawBytes(source)))),tokens=tokenize(source),images=[],fills=[],grid=[],runs=[],unsupported=[];let operands=[],active=false,textObjectUnsafe=false,textObjectStart=0,marked=[],stack=[],state={ctm:identity(),tm:identity(),line:identity(),font:'',size:0,char:0,word:0,hscale:1,rise:0,leading:0,mode:0,positionKnown:true},fontCache=new Map();
  const copy=s=>({...s,ctm:[...s.ctm],tm:[...s.tm],line:[...s.line]});
  const nextLine=(x,y)=>{state.line=multiply(state.line,[1,0,0,1,x,y]);state.tm=[...state.line];state.positionKnown=true;};
  const fontCodec=()=>{if(!fontCache.has(state.font)){try{const font=fonts?.lookup(N(state.font));if(!(font instanceof P.PDFDict))fail('Шрифт фрагмента не найден');fontCache.set(state.font,codec(P,context,font));}catch(error){fontCache.set(state.font,error);}}const item=fontCache.get(state.font);if(item instanceof Error)throw item;return item;};
  let pathOps=[],clipped=false;
  for(const t of tokens){if(t.kind!=='operator'){operands.push(t);if(operands.length>10000)fail('Слишком много операндов PDF');continue;}const op=t.value,values=operands.map(v=>v.value),numbers=count=>operands.length===count&&operands.every(v=>v.kind==='number'&&Number.isFinite(v.value)),start=operands[0]?.start??t.start;
   if(!active){
    if(['m','l','re','c','v','y','h'].includes(op))pathOps.push({op,start,end:t.end,v:values,m:state.ctm});
    if(['W','W*'].includes(op)){clipped=true;state.hasClip=true;}
    if(['n','f','F','f*','S','s','B','B*','b','b*'].includes(op)){
     const a=pathOps[0],b=pathOps[1];
     if(!clipped&&a&&fills.length<12000&&['f','F','f*','b','b*','B','B*'].includes(op)){
      const ops=pathOps.filter(o=>o.op!=='h');let pts=[];
      if(ops.length===1&&a.op==='re'){
       const [x,y,w,h]=a.v;pts=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(p=>point(a.m,...p))
      }else if(a.op==='m'&&[4,5].includes(ops.length)&&ops.slice(1).every(o=>o.op==='l')){
       pts=ops.map(o=>point(o.m,...o.v));if(pts.length===5){const end=pts.pop();if(end.some((v,i)=>v!==pts[0][i]))pts=[]}
      }
      if(pts.length===4&&new Set(pts.map(String)).size===4&&pts.every(([x,y],i)=>{const q=pts[(i+1)%4];return x===q[0]||y===q[1]})){
       const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x1=Math.min(...xs),x2=Math.max(...xs),y1=Math.min(...ys),y2=Math.max(...ys);
       if(Math.min(x2-x1,y2-y1)>2.5)fills.push({sourceId:pageNumber+':'+a.start+':'+t.end+':'+digest,start:a.start,end:t.end,x1,x2,y1,y2})
      }
     }
     if(!clipped&&a&&grid.length<12000&&['f','f*','F','S','s'].includes(op)){
      const add=(u,v,side=0,edges=null)=>{
       const from=point(a.m,...u),to=point(a.m,...v);
       if(Math.min(Math.abs(from[0]-to[0]),Math.abs(from[1]-to[1]))>.05||Math.hypot(to[0]-from[0],to[1]-from[1])<4)return;
       grid.push({sourceId:pageNumber+':'+a.start+':'+(t.end+side)+':'+digest,page:pageNumber,start:a.start,end:t.end,from,to,edges,side});
      };
      if(a.op==='m'&&['f','f*'].includes(op)&&pathOps.length>=4&&pathOps.length<=6&&pathOps.slice(1).every(o=>o.op==='l'||o.op==='h')){
       const pts=pathOps.filter(o=>o.op!=='h').map(o=>o.v),axis=k=>pts.map(v=>v[k]),x=Math.min(...axis(0)),y=Math.min(...axis(1)),w=Math.max(...axis(0))-x,h=Math.max(...axis(1))-y;
       if(Math.min(w,h)<2&&Math.max(w,h)>12){if(w>h)add([x,y+h/2],[x+w,y+h/2]);else add([x+w/2,y],[x+w/2,y+h])}
      }
      if(pathOps.length===5&&op==='S'&&a.op==='m'&&pathOps[4].op==='h'&&pathOps.slice(1,4).every(o=>o.op==='l'&&o.m===a.m)){
       const pts=pathOps.slice(0,4).map(o=>o.v);
       const edges=pts.map((p,i)=>p.map(numeric).join(' ')+' m '+pts[(i+1)%4].map(numeric).join(' ')+' l');
       pts.forEach((p,i)=>add(p,pts[(i+1)%4],i,edges));
      }
      if(pathOps.length>2&&op==='S'&&a.op==='m'&&pathOps.every(o=>['m','l'].includes(o.op)&&o.v.length===2&&o.m===a.m)){
       for(let j=1;j<pathOps.length;j++){
        const seg=pathOps[j];if(seg.op!=='l')continue;
        const old=grid.length;add(pathOps[j-1].v,seg.v);
        if(grid.length>old)Object.assign(grid.at(-1),{sourceId:pageNumber+':'+seg.start+':'+seg.end+':'+digest,start:seg.start,end:seg.end,substitute:seg.v.map(numeric).join(' ')+' m'});
       }
      }
      if(pathOps.length===2&&a.op==='m'&&b.op==='l'&&a.m===b.m&&a.v.length===2&&b.v.length===2&&['S','s'].includes(op))add(a.v,b.v);
      if((pathOps.length===1||pathOps.length===2&&b.op==='h')&&a.op==='re'&&a.v.length===4){
       const [x,y,w,h]=a.v,pts=[[x,y],[x+w,y],[x+w,y+h],[x,y+h]];
       if(['S','s'].includes(op)&&Math.min(Math.abs(w),Math.abs(h))>2){
        const edges=pts.map((p,i)=>p.map(numeric).join(' ')+' m '+pts[(i+1)%4].map(numeric).join(' ')+' l');
        pts.forEach((p,i)=>add(p,pts[(i+1)%4],i,edges));
       }else if(Math.min(Math.abs(w)*Math.hypot(a.m[0],a.m[1]),Math.abs(h)*Math.hypot(a.m[2],a.m[3]))<=2.5){
        if(Math.abs(w)>Math.abs(h))add([x,y+h/2],[x+w,y+h/2]);else add([x+w/2,y],[x+w/2,y+h]);
       }
      }
     }
     pathOps=[];clipped=false
    }
   }
   // q/Q inside BT differs between legacy PDF and the PDF 2.0 errata. Do not
   // offer a fragment if its geometry depends on that ambiguous combination.
   if(active&&(op==='q'||op==='Q')){textObjectUnsafe=true;runs.length=textObjectStart;}
   if(op==='q'){if(stack.length>=64)fail('Слишком глубокое состояние PDF');stack.push(copy(state));}
   else if(op==='Q'){if(!stack.length)fail('Неверное состояние PDF');state=stack.pop();}
   else if(op==='cm'){if(!numbers(6))fail('Неверная матрица PDF');state.ctm=multiply(state.ctm,values);}
   else if(op==='Do'&&!active&&operands.length===1&&operands[0].kind==='name'){
    const x=resources?.lookup(N('XObject'))?.lookup(N(values[0]));
    if(x?.dict?.lookup(N('Subtype'))===N('Image')){
     const [a,b,c,d]=state.ctm,det=a*d-b*c;
     if(Number.isFinite(det)&&Math.abs(det)>1e-8){
      if(images.length>=1000)fail('Слишком много изображений');
      images.push({resource:values[0],hasClip:!!state.hasClip,page:pageNumber,sourceId:pageNumber+':'+start+':'+t.end+':'+digest,start,end:t.end,
       matrix:[...state.ctm],corners:[[0,0],[1,0],[1,1],[0,1]].map(([x,y])=>point(state.ctm,x,y))});
     }
    }
   }
   else if(op==='BT'){if(active)fail('Вложенный текстовый блок PDF');active=true;textObjectUnsafe=false;textObjectStart=runs.length;state.tm=state.line=identity();state.positionKnown=true;}
   else if(op==='ET')active=false;
   else if(op==='Tf'){if(operands.length!==2||operands[0].kind!=='name'||operands[1].kind!=='number')fail('Неверный шрифт PDF');state.font=values[0];state.size=values[1];}
   else if(['Tc','Tw','Tz','TL','Tr','Ts'].includes(op)){if(!numbers(1))fail('Неверные параметры текста PDF');state[({Tc:'char',Tw:'word',Tz:'hscale',TL:'leading',Tr:'mode',Ts:'rise'})[op]]=op==='Tz'?values[0]/100:values[0];}
   else if(op==='Tm'){if(!numbers(6))fail('Неверная позиция текста PDF');state.tm=[...values];state.line=[...values];state.positionKnown=true;}
   else if(op==='Td'||op==='TD'){if(!numbers(2))fail('Неверная позиция текста PDF');if(op==='TD')state.leading=-values[1];nextLine(...values);}
   else if(op==='T*')nextLine(0,-state.leading);
   else if(op==='gs'){const gs=resources?.lookup(N('ExtGState'))?.lookup?.(N(values[0]||''));if(gs?.get?.(N('Font')))state.font='';}
   else if(op==='BMC')marked.push(false);
   else if(op==='BDC'){const property=operands[1];let actual=false;if(property?.kind==='dict')actual=property.value.some(v=>v.kind==='name'&&v.value==='ActualText');else if(property?.kind==='name')actual=!!resources?.lookup(N('Properties'))?.lookup?.(N(property.value))?.get?.(N('ActualText'));else actual=true;marked.push(actual);}
   else if(op==='EMC')marked.pop();
   else if(['Tj','TJ',"'",'"'].includes(op)){
    let prefix='',parts;
    if(op==='"'){if(operands.length!==3||operands[0].kind!=='number'||operands[1].kind!=='number')fail('Неверный текстовый оператор PDF');state.word=values[0];state.char=values[1];prefix=numeric(state.word)+' Tw '+numeric(state.char)+' Tc T* ';nextLine(0,-state.leading);parts=[operands[2]];}
    else if(op==="'"){prefix='T* ';nextLine(0,-state.leading);parts=operands;}
    else parts=op==='TJ'&&operands[0]?.kind==='array'?operands[0].value:operands;
    try{
     if(!active||textObjectUnsafe||state.size<=0||state.hscale<=0||!state.positionKnown||state.mode>=3||marked.some(Boolean))fail('Скрытый текст, маска или специальная разметка PDF пока не редактируются');
     const font=fontCodec();let before='',advance=0,visible=0;
     if(!parts.length||parts.some(p=>!['string','number'].includes(p.kind))||(op!=='TJ'&&(parts.length!==1||parts[0].kind!=='string')))fail('Неподдерживаемый текстовый оператор PDF');
     for(const part of parts){if(part.kind==='number')advance-=part.value*state.size/1000;else{const decoded=font.decode(part.bytes);before+=decoded.text;for(const glyph of decoded.glyphs)advance+=glyph.width*state.size/1000+state.char+(glyph.space?state.word:0);if(decoded.text)visible=advance;}}
     if(before.length>4000)fail('Слишком длинный фрагмент текста PDF');
     const matrix=multiply(state.ctm,state.tm),corners=[[0,state.rise-state.size*.25],[visible*state.hscale,state.rise-state.size*.25],[visible*state.hscale,state.rise+state.size],[0,state.rise+state.size]].map(p=>point(matrix,...p));
     if(before.trim()){if(runs.length>=MAX_RUNS)fail('Слишком много текстовых фрагментов на странице');runs.push({sourceId:pageNumber+':'+start+':'+t.end+':'+digest,page:pageNumber,before,sourceFont:font.name,corners,start,end:t.end,prefix,advance,state:copy(state),font});}
     state.tm=multiply(state.tm,[1,0,0,1,advance*state.hscale,0]);
    }catch(error){unsupported.push(error.message);state.positionKnown=false;}
   }
   operands=[];
  }
  return{page:pageNumber,formResources:form.expanded?resources:null,source,grid,images,fills,runs,unsupported:[...new Set(unsupported)],hasForms:tokens.some(t=>t.kind==='operator'&&t.value==='Do')};
 }
 async function open({bytes,PDFLib:P}){
  const doc=await P.PDFDocument.load(bytes.slice(),{updateMetadata:false});let cached=null;
  return{async isolatedImage(obj){
   const N=P.PDFName.of,src=((await this.inspectPage(obj.page)).formResources||doc.getPage(obj.page-1).node.Resources()).lookup(N('XObject')).lookup(N(obj.resource));
   const w=src.dict.lookup(N('Width')).asNumber(),h=src.dict.lookup(N('Height')).asNumber();
   if(!(w>0&&h>0&&w*h<=16000000))fail('Недопустимый размер изображения');
   const out=await P.PDFDocument.create(),sheet=out.addPage([w,h]);
   const ref=out.context.register(P.PDFObjectCopier.for(doc.context,out.context).copy(src));
   sheet.node.setXObject(N('Item'),ref);
   sheet.pushOperators(P.concatTransformationMatrix(w,0,0,h,0,0),P.drawObject('Item'));
   return out.save({useObjectStreams:false})
  },async inspectPage(page){if(cached?.page!==page)cached=await inspect(P,doc,page);return cached;},dispose(){cached=null;}};
 }
 function encodingFor(info,run,e){
  const chosen=info.runs.find(r=>r.state.font===e.fontKey)||run;
  if(e.fontKey==='@standard'&&e.text)return {chosen,encoded:null};
  const exact=chosen.font.encode(e.text);
  if(exact)return {chosen,encoded:exact};
  const family=r=>r.sourceFont.replace(/^[A-Z]{6}\+/,'');
  const tried=new Set([chosen.font]);
  for(const alt of info.runs){
   if(tried.has(alt.font)||!family(chosen)||family(alt)!==family(chosen))continue;
   tried.add(alt.font);
   const encoded=alt.font.encode(e.text);
   if(encoded)return {chosen:alt,encoded};
  }
  // Subsets can cover different parts of the same line.
  const fonts=[chosen],seen=new Set([chosen.font]);
  for(const alt of info.runs)if(!seen.has(alt.font)&&family(chosen)&&family(alt)===family(chosen)){
   seen.add(alt.font);fonts.push(alt);
  }
  const spans=[],cache=new Map();
  for(const c of e.text){
   if(!cache.has(c))cache.set(c,fonts.find(r=>r.font.encode(c))||null);
   const face=cache.get(c);
   if(spans.at(-1)?.face===face)spans.at(-1).text+=c;
   else spans.push({face,text:c});
  }
  return {chosen,encoded:null,spans};
 }
 // Retain source operators (including their graphics states) per span.
 function splitStyled(parts,offsets,original,value){
  let a=0,b=0;
  while(a<original.length&&original[a]===value[a])a++;
  while(b<original.length-a&&b<value.length-a&&original.at(-1-b)===value.at(-1-b))b++;
  const anchor=Math.max(0,offsets.findLastIndex(x=>x<=a));
  const cuts=offsets.map((x,i)=>i===0?0:i<=anchor?Math.min(x,a):Math.max(value.length-b,x+value.length-original.length));
  const segments=cuts.map((x,i)=>value.slice(x,cuts[i+1]??value.length));
  const bases=parts.map(r=>multiply(r.state.ctm,r.state.tm));
  if(bases.some(m=>Math.abs(m[1])+Math.abs(m[2])>1e-6||m[0]<=0||m[3]<=0))fail('Перенос смешанного текста с поворотом недоступен');
  const x=bases[0][4],pitch=Math.max(...parts.map((r,i)=>(r.state.leading>0?r.state.leading:r.state.size*1.25)*bases[i][3]));
  let pen=x,row=0;
  return parts.map((r,i)=>{
   const m=bases[i],st=r.state,text=segments[i],dx=pen-m[4],dy=-row*pitch;
   for(const [j,line] of text.split('\n').entries()){
    if(j){row++;pen=x}
    if(!line)continue;
    const part=r.font.encode(line);
    if(!part)fail('В исходном шрифте '+r.sourceFont+' нет нужного символа');
    for(const g of part.glyphs)pen+=(g.width*st.size/1000+st.char+(g.space?st.word:0))*st.hscale*m[0];
   }
   return {type:'replace',sourceId:r.sourceId,page:r.page,before:r.before,fontKey:st.font,size:st.size,text,dx,dy,flow:{pitch:pitch/m[3],reset:(x-m[4]-dx)/m[0]}};
  });
 }
 function editedCorners(info,run,e){
  if(!e||!e.text)return run.corners;
  const {state:s}=run,size=e.size??s.size,m=multiply(s.ctm,s.tm);
  const {encoded}=encodingFor(info,run,e);
  if(!encoded)return run.corners;
  const w=encoded.glyphs.reduce((n,g)=>n+g.width*size/1000+s.char+(g.space?s.word:0),0)*s.hscale;
  const low=s.rise-size*.25,high=s.rise+size;
  return [[0,low],[w,low],[w,high],[0,high]].map(p=>point(m,...p));
 }
 async function apply({document:doc,edits,PDFLib:P,loadFallback,pictures=[]}){
  const selected=new Map();for(const e of edits||[])if(['replace','image','grid','fill'].includes(e.type))selected.set(e.sourceId,e);
  if(!selected.size&&!pictures.length)return{replacements:0,fallbacks:0};const pages=new Map();for(const e of selected.values()){if(!pages.has(e.page))pages.set(e.page,[]);pages.get(e.page).push(e);}
  for(const p of pictures)if(!pages.has(p.page))pages.set(p.page,[]);
  let fallback=null,fallbacks=0;const prepared=[];
  for(const [pageNumber,changes]of pages){const info=changes.length?await inspect(P,doc,pageNumber):null,patches=[],target=doc.getPage(pageNumber-1),layers=[];let fallbackName;
   if(info?.formResources)target.node.set(P.PDFName.of('Resources'),info.formResources);
   function layer(e,draw,matrix){
    const clip=e.clip;
    if(!matrix.every(Number.isFinite)||clip&&(!Array.isArray(clip)||clip.length!==4||!clip.every(Number.isFinite)))fail('Некорректные размеры изображения');
    const mask=clip?clip.map(numeric).join(' ')+' re W n ':'';
    layers.push({order:e.order??1,body:'q '+mask+matrix.map(numeric).join(' ')+' cm '+draw+' Q'});
   }
   for(const pic of pictures.filter(p=>p.page===pageNumber)){
    const png=await doc.embedPng(pic.png);
    const key=target.node.newXObject('MousePicture',png.ref);
    layer(pic,key.toString()+' Do',[pic.width,0,0,pic.height,pic.x,pic.y]);
   }
   for(const e of changes){
    if(e.type==='fill'){
     const f=info.fills.find(p=>p.sourceId===e.sourceId);
     if(!f||!/^#[0-9a-f]{6}$/i.test(e.color))fail('Фон изменился');
     const rgb=e.color.slice(1).match(/../g).map(v=>(parseInt(v,16)/255).toFixed(5)).join(' ');
     patches.push({start:f.start,end:f.end,text:'q '+rgb+' rg '+info.source.slice(f.start,f.end)+' Q'});continue
    }
    if(e.type==='grid'){
     const line=info.grid.find(x=>x.sourceId===e.sourceId);if(!line)fail('Линия изменилась');
     let patch=patches.find(p=>p.start===line.start);
     if(!patch){patch={start:line.start,end:line.end,text:line.substitute||'',edges:line.edges?.slice()};patches.push(patch)}
     if(patch.edges){patch.edges[line.side]='';patch.text=patch.edges.filter(Boolean).join(' ')+' S'}
     continue;
    }
    if(e.type==='image'){
     const image=info.images.find(x=>x.sourceId===e.sourceId);
     if(!image)fail('Изображение изменилось. Откройте исходный PDF заново.');
     let body='';
     if(!e.remove){
      const [a,b,c,d]=image.matrix,det=a*d-b*c;
      const u=(d*e.dx-c*e.dy)/det,v=(a*e.dy-b*e.dx)/det;
      let draw=info.source.slice(image.start,image.end);
      if(e.png){
       const png=await doc.embedPng(e.png);
       const N=P.PDFName.of,rs=target.node.Resources().clone(doc.context);
       const dict=rs.lookup(N('XObject')).clone(doc.context);
       const key=dict.uniqueKey('MouseImage');
       dict.set(key,png.ref);rs.set(N('XObject'),dict);target.node.set(N('Resources'),rs);
       draw=key.toString()+' Do';
      }
      if(e.order!=null||e.clip||e.sx||e.sy||(image.hasClip&&(e.dx||e.dy))){
       const sx=e.sx||1,sy=e.sy||1;
       layer(e,draw,[a*sx,b*sy,c*sx,d*sy,image.matrix[4]*sx+e.dx,image.matrix[5]*sy+e.dy]);
      }else body='q 1 0 0 1 '+numeric(u)+' '+numeric(v)+' cm '+draw+' Q';
     }
     patches.push({start:image.start,end:image.end,text:body});continue;
    }
    const run=info.runs.find(r=>r.sourceId===e.sourceId);if(!run||run.before!==e.before)fail('Исходный фрагмент PDF изменился. Откройте документ заново: замена не сохранена');if(typeof e.text!=='string'||e.text.length>4000||/[\r\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(e.text))fail('Допустимо до 4000 символов PDF');
    const size=e.size??run.state.size;
    if(!Number.isFinite(size)||size<=0||size>10000)fail('Неверный размер текста');
    if(e.flow||e.text.includes('\n')){
     // Keep the current graphics state and font resource. Restore the line
     // matrix and advance separately, so T* and subsequent Tj both work.
     const {tm:t,line:l,hscale:h,size:original,leading,ctm:m}=run.state;
     const den=l[0]**2+l[1]**2,det=m[0]*m[3]-m[1]*m[2];
     if(den<1e-10||Math.abs(det)<1e-8||!(h>0))fail('Не удалось восстановить позицию текста');
     const dx=e.dx??0,dy=e.dy??0;
     if(!Number.isFinite(dx)||!Number.isFinite(dy))fail('Неверное смещение текста');
     const origin=t.slice();origin[4]+=(m[3]*dx-m[2]*dy)/det;origin[5]+=(m[0]*dy-m[1]*dx)/det;
     const face=e.fontKey&&e.fontKey!==run.state.font?info.runs.find(r=>r.state.font===e.fontKey):run;
     if(!face)fail('Для переноса нужен доступный исходный шрифт PDF');
     const pitch=e.flow?.pitch??(leading>0?leading:size*1.25),reset=e.flow?.reset??0;
     if(!Number.isFinite(pitch)||pitch<=0||pitch>10000||!Number.isFinite(reset)||Math.abs(reset)>100000)fail('Неверный интервал строки');
     let body=run.prefix+name(face.state.font)+' '+numeric(size)+' Tf ';
     for(const [i,line] of e.text.split('\n').entries()){
      if(!line)continue;
      const part=face.font.encode(line);
      if(!part)fail('В шрифте '+face.sourceFont+' нет нужных символов. Перенос оставлен в черновике.');
      const matrix=multiply(origin,[1,0,0,1,i?reset:0,-pitch*i]);
      body+=matrix.map(numeric).join(' ')+' Tm <'+part.hex+'> Tj ';
     }
     const prior=((t[4]-l[4])*l[0]+(t[5]-l[5])*l[1])/den;
     body+=name(run.state.font)+' '+numeric(original)+' Tf '+l.map(numeric).join(' ')+' Tm ['+numeric(-(prior/h+run.advance)*1000/original)+'] TJ';
     patches.push({start:run.start,end:run.end,text:body});continue;
    }
    const {chosen,encoded,spans}=encodingFor(info,run,e);
    let advance=0,body='',usedFallback=false;
    for(const span of spans||[{face:encoded?chosen:null,text:e.text}]){
     if(span.face){
      const part=encoded||span.face.font.encode(span.text);
      for(const g of part.glyphs)advance+=g.width*size/1000+run.state.char+(g.space?run.state.word:0);
      body+=name(span.face.state.font)+' '+numeric(size)+' Tf <'+part.hex+'> Tj ';
     }else{
      if(!fallback){if(!loadFallback)fail('Шрифт '+chosen.sourceFont+' не содержит все символы замены');fallback=await loadFallback(doc);}
      const supported=new Set(fallback.getCharacterSet());
      if([...span.text].some(c=>!supported.has(c.codePointAt(0))))fail('Встроенный шрифт DejaVu Sans не содержит недостающие символы. Правка осталась в черновике.');
     if(!fallbackName){const N=P.PDFName.of,resources=(target.node.Resources()||doc.context.obj({})).clone(doc.context),fonts=(resources.lookup(N('Font'))||doc.context.obj({})).clone(doc.context);resources.set(N('Font'),fonts);target.node.set(N('Resources'),resources);fallbackName=fonts.uniqueKey('MouseText');fonts.set(fallbackName,fallback.ref);}
      const part=fallback.encodeText(span.text);
      advance+=fallback.widthOfTextAtSize(span.text,size)+part.asBytes().length/2*run.state.char;
      body+=String(fallbackName)+' '+numeric(size)+' Tf '+String(part)+' Tj ';
      usedFallback=true;
     }
    }
    if(usedFallback)fallbacks++;
    body+=name(run.state.font)+' '+numeric(size)+' Tf ['+numeric((advance-run.advance)*1000/size)+'] TJ';
    if(size!==run.state.size)body=name(run.state.font)+' '+numeric(size)+' Tf '+body+' '+name(run.state.font)+' '+numeric(run.state.size)+' Tf';
    if(e.dx||e.dy){
     const {ctm:m,tm:t,line:l,hscale:h,size:original}=run.state,det=m[0]*m[3]-m[1]*m[2];
     if(!Number.isFinite(e.dx)||!Number.isFinite(e.dy)||Math.abs(det)<1e-8)fail('Невозможно переместить текст');
     const moved=[...t];moved[4]+=(m[3]*e.dx-m[2]*e.dy)/det;moved[5]+=(m[0]*e.dy-m[1]*e.dx)/det;
     const advanceBefore=((t[4]-l[4])*l[0]+(t[5]-l[5])*l[1])/(l[0]*l[0]+l[1]*l[1]);
     body=moved.map(numeric).join(' ')+' Tm '+body+' '+l.map(numeric).join(' ')+' Tm ['+numeric(-(advanceBefore/h+run.advance)*1000/original)+'] TJ';
    }
    patches.push({start:run.start,end:run.end,text:run.prefix+body});
   }
   let source=info?.source;for(const patch of patches.sort((a,b)=>b.start-a.start))source=source.slice(0,patch.start)+patch.text+source.slice(patch.end);layers.sort((a,b)=>a.order-b.order);
   const stream=back=>layers.filter(x=>(x.order<0)===back).map(x=>x.body).join('\n');
   prepared.push({target,source,back:stream(true),front:stream(false)});
  }
  // Commit only after every source identity and replacement has been validated.
  for(const {target,source,back,front}of prepared){
   const stream=s=>doc.context.register(doc.context.flateStream(rawBytes(s)));
   if(source!==undefined)target.node.set(P.PDFName.of('Contents'),doc.context.obj([stream(source)]));
   if(back||front){
    target.node.normalizedEntries();
    target.node.wrapContentStreams(stream(back+'\nq\n'),stream('\nQ\n'+front+'\n'));
   }
  }
  return{replacements:selected.size,fallbacks};
 }
 const api={splitStyled,editedCorners,open,apply,inspect,tokenize,parseCMap,MAX_CONTENT,MAX_RUNS};root.MousePDFText=api;if(typeof module==='object'&&module.exports)module.exports=api;
})(globalThis);

