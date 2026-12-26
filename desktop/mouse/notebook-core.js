'use strict';
(() => {
 const escape=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
 function safeURL(value){try{if(/[\x00-\x20\x7f]/.test(value))return '';const url=new URL(value);return ['http:','https:'].includes(url.protocol)&&!url.username&&!url.password?url.href:'';}catch{return '';}}
 function inline(text,depth=0){
  if(depth>3)return escape(text);let html='',plain='',linkEnd=text.indexOf(']('),linkStop=linkEnd>=0?text.indexOf(')',linkEnd+2):-1;const flush=()=>{html+=escape(plain);plain='';};
  for(let i=0;i<text.length;){
   if(text[i]==='\\'&&i+1<text.length){plain+=text[i+1];i+=2;continue;}
   if(text.startsWith('{color:',i)){
    const color=/^\{color:(#[0-9a-f]{6})\}/i.exec(text.slice(i,i+15)),stop=text.indexOf('{/color}',i+15);
    if(color&&stop>=0){flush();html+='<span style="color:'+color[1]+'">'+inline(text.slice(i+15,stop),depth+1)+'</span>';i=stop+8;continue;}
   }
   if(text[i]==='`'){const end=text.indexOf('`',i+1);if(end>i+1){flush();html+='<code>'+escape(text.slice(i+1,end))+'</code>';i=end+1;continue;}}
   if(text.startsWith('***',i)||text.startsWith('{em}',i)){
    const strong=text[i]==='*',start=i+(strong?3:4),stop=text.indexOf(strong?'***':'{/em}',start);
    if(stop>start){flush();html+='<em>'+(strong?'<strong>':'')+inline(text.slice(start,stop),depth+1)+(strong?'</strong>':'')+'</em>';i=stop+(strong?3:5);continue;}
   }
   const mark=text.startsWith('**',i)?'**':text.startsWith('~~',i)?'~~':text[i]==='*'?'*':'';
   if(mark){const end=text.indexOf(mark,i+mark.length);if(end>i+mark.length){flush();const tag=mark==='**'?'strong':mark==='~~'?'del':'em';html+='<'+tag+'>'+inline(text.slice(i+mark.length,end),depth+1)+'</'+tag+'>';i=end+mark.length;continue;}}
   if(text[i]==='['&&text[i-1]!=='!'){while(linkEnd>=0&&linkEnd<=i){linkEnd=text.indexOf('](',linkEnd+2);linkStop=linkEnd>=0?text.indexOf(')',linkEnd+2):-1;}const end=linkEnd,stop=linkStop;if(end>i&&stop>end){flush();const url=safeURL(text.slice(end+2,stop)),label=inline(text.slice(i+1,end),depth+1);html+=url?'<a href="'+escape(url)+'" rel="noreferrer">'+label+'</a>':label;i=stop+1;continue;}}
   plain+=text[i++];
  }flush();return html;
 }
 function markdown(value){
  const images=[];
  const source=String(value).replace(/!\[Image\]\((data:image\/webp;base64,[A-Za-z0-9+/]+=*)\)/g,(_,src)=>'\uE000'+(images.push(src)-1)+'\uE001'),truncated=source.length>200000,lines=source.slice(0,200000).replace(/\r\n?/g,'\n').split('\n'),out=[];let list='',quote=false,paragraph=[];
  const flush=()=>{if(paragraph.length){out.push('<p>'+paragraph.map(x=>inline(x)).join('<br>')+'</p>');paragraph=[];}};
  const close=()=>{flush();if(list){out.push('</'+list+'>');list='';}if(quote){out.push('</blockquote>');quote=false;}};
  for(let i=0;i<lines.length;i++){
   const line=lines[i];
   if(/^\s*```/.test(line)){close();const code=[];while(++i<lines.length&&!/^\s*```\s*$/.test(lines[i]))code.push(lines[i]);out.push('<pre><code>'+escape(code.join('\n'))+'</code></pre>');continue;}
   if(!line.trim()){close();continue;}
   const heading=/^(#{1,6})\s+(.+)$/.exec(line);if(heading){close();const tag='h'+heading[1].length;out.push('<'+tag+'>'+inline(heading[2])+'</'+tag+'>');continue;}
   if(/^\s*(---+|\*\*\*+)\s*$/.test(line)){close();out.push('<hr>');continue;}
   const item=/^\s*(?:([-+*])|\d+[.)])\s+(.+)$/.exec(line);
   if(item){flush();if(quote){out.push('</blockquote>');quote=false;}const kind=item[1]?'ul':'ol';if(list!==kind){if(list)out.push('</'+list+'>');out.push('<'+kind+'>');list=kind;}const task=/^\[([ xX])\]\s+(.*)$/.exec(item[2]);out.push('<li'+(task?' class="note-task"':'')+'>'+(task?'<input type="checkbox" disabled'+(task[1].toLowerCase()==='x'?' checked':'')+'>'+inline(task[2]):inline(item[2]))+'</li>');continue;}
   if(list){out.push('</'+list+'>');list='';}
   const block=/^>\s?(.*)$/.exec(line);if(block){flush();if(!quote){out.push('<blockquote>');quote=true;}out.push('<p>'+inline(block[1])+'</p>');continue;}
   if(quote){out.push('</blockquote>');quote=false;}
   if(line.includes('|')&&i+1<lines.length&&/^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(lines[i+1])){
    close();const cells=s=>s.trim().replace(/^\||\|$/g,'').split('|').slice(0,30);out.push('<div class="note-table"><table><thead><tr>'+cells(line).map(c=>'<th>'+inline(c.trim())+'</th>').join('')+'</tr></thead><tbody>');i++;
    while(i+1<lines.length&&lines[i+1].includes('|')&&lines[i+1].trim()){out.push('<tr>'+cells(lines[++i]).map(c=>'<td>'+inline(c.trim())+'</td>').join('')+'</tr>');}out.push('</tbody></table></div>');continue;
   }
   paragraph.push(line);
  }close();return{html:out.join('').replace(/\uE000(\d+)\uE001/g,(token,i)=>images[i]?'<img alt="Image" src="'+images[i]+'">':token),truncated};
 }
 function format(text,start,end,kind){
  const picked=text.slice(start,end),wrap={bold:['**','**'],italic:['*','*'],strike:['~~','~~'],code:['`','`'],link:['[','](https://)']}[kind];
  if(wrap){const replacement=wrap[0]+picked+wrap[1];return{start,end,replacement,selectionStart:start+wrap[0].length,selectionEnd:start+wrap[0].length+picked.length};}
  const prefix={heading:'## ',list:'- ',ordered:'1. ',task:'- [ ] ',quote:'> ',indent:'  '}[kind];if(prefix===undefined)return null;
  start=start===0?0:text.lastIndexOf('\n',start-1)+1;const next=text.indexOf('\n',end);end=next<0?text.length:next;const replacement=text.slice(start,end).split('\n').map(line=>prefix+line).join('\n');return{start,end,replacement,selectionStart:start,selectionEnd:start+replacement.length};
 }
 const api={escape,safeURL,markdown,format};if(typeof module==='object'&&module.exports)module.exports=api;else globalThis.MouseNotebookCore=api;
})();
