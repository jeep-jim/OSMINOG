'use strict';

// The same dependency-free factory runs in the shell and in an isolated page
// preload. Text stays in that document; only a bounded, explicitly actionable
// proposal leaves the controller. Nothing here changes the system input source.
function createMouseInputCorrectionTools(){
 const MAX_PHRASE=4096,MAX_FIELD=16384,MAX_NODES=512,MAX_DEPTH=16;
 const english="qwertyuiop[]asdfghjkl;'zxcvbnm,./`QWERTYUIOP{}ASDFGHJKL:\"ZXCVBNM<>?~";
 const russian='йцукенгшщзхъфывапролджэячсмитьбю.ёЙЦУКЕНГШЩЗХЪФЫВАПРОЛДЖЭЯЧСМИТЬБЮ,Ё';
 const maps={en:new Map(),ru:new Map()};
 for(let i=0;i<english.length;i++){maps.en.set(english[i],russian[i]);maps.ru.set(russian[i],english[i]);}
 // A small local vocabulary makes detection deliberately conservative. It is
 // evidence for offering a choice, never a spelling or transliteration model.
 const words={
  en:new Set(('a about after again all also am an and any are as at back be because been before better between both browser but by can change check click code color come consent control could day did different do does doing done down each easy end english even every example file find first for form from get give go good got great had has have he hello help her here him his home how i if in input into is it its just keep keyboard know language last layout left let like link list little local long look made make many may me mean message might more most move much my name need never new next no normal not now of off ok old on once one only open or other our out over own page part people please point quick really right russian said same save say screen search second see select send set she should show site so some something state still stop such system take test text than that the their them then there these they thing think this those through time to today too try two type typed under until up use used user using value very want was way we well were what when where which while who why will window with word work world would write wrong yes yet you your').split(/\s+/)),
  ru:new Set(('список списка списке списки моих мои моего пароль пароля пароли паролей сохранённых входы входов перевод перевода переводит перевести переводчик переводится автоперевод автозамена раскладка раскладки исправляет исправляется работает срабатывает перестал перестала почему пропали пропал показать показывает хранится хранятся логины логинов заметки блокнот приложение браузере пароль забыли импорт импортировать а без более больше браузер будет будем будете будут будь быть в вам вами вас ваш ваша ваши ваше ввести ввода ввод время все всего всех вся вы где да даже два две день для до добрый его если есть ещё ее её же за зачем здесь здравствуйте знать и из или имя им их как какой какая какие когда конечно кто куда ладно ли лишь лучше любой люди меня мир мне много можно мой моя мы на надо назад нам нас наш наша наши не него нет них но новая новые новый нужно ну о об один одна окно он она они оно опять от очень первый перед по под пожалуйста пока полное полный после потом потому почему привет при пример примера примере примеры просто пусть раз работы работать работает раскладка раскладки раскладке русский русского с сам самый сейчас себе сегодня свой сделать слово слова снова со сообщение сообщения спасибо строка строку там такая такие такой также так теперь тебе тебя текст текста тексте тексты текстом текста то того тоже только том тот три тут ты у уже узнать управления хорошо хочу чем через что чтобы эта эти это этого этой этот я язык языка языки явный верной верный неверной неверный демонстрация демонстрации пользователь пользователя пользователю пользователей проверка проверки проверить приветствие попробуйте правка исправить исправление интерфейс интерфейса настройки настройка кнопку кнопка нажатие открыть закрыть сохранить страница страницы светлая светлый тёмная тёмный темная темный температура темы тему тема').split(/\s+/))
 };
 for(const word of 'короче понимаю самом деле понял поняла когда уже напиши сделай смотри сейчас сегодня нужно надо хочу хотел просто почему написал пишу клавиатуре опять помоги работает раскладка раскладку переключить включить включи отключи исправь давай бро жду проверь отправь покажи где открыто открой сколько стоит машину приветствую пожалуйста приветик здравствуй завтра хорошо'.split(' '))words.ru.add(word);
 for(const word of 'это что за по к тому же свит свитч работает работать ещё предлагает перевод переключатель подсказка почему середине хочу могу всё текст меня раскладка кнопка опять снова'.split(' '))words.ru.add(word);
 for(const word of 'вот какая началась чате любом исчезает применить форма тест пишу тебе бро огонь появляется авто исправление автоисправление мигает позади видно вижу работает переключатель подсказка раскладка исправить текст переводить копируется вставляется'.split(' '))words.ru.add(word);
 for(const w of 'правильно неправильной выбранной раскладке раскладку марки модели марок моделей середины текста английском вводе город города самое тоже'.split(' '))words.ru.add(w);
 for(const w of 'hello world keyboard layout'.split(' '))words.en.add(w);
 const letters={en:/[a-z]+/g,ru:/[а-яё]+/g};
 function segmented(line){
   if(line.length<=MAX_PHRASE&&!/(?:https?:|www\.|@|:\/\/|[={}<>_]|\x60)/i.test(line)){
    const parts=line.split(/([\t\u2000-\u200b\u202f\ufeff]+|[^\x00-\x7fа-яё\u00a0]+|[!?():|#*]+|[ ]{2,})/iu);
    const runs=parts.map(part=>/[a-zа-яё]/i.test(part)?detect(part):null);
    const first=runs.find(Boolean);
    if(first&&runs.filter(Boolean).length>1&&parts.every((part,k)=>!/[a-zа-яё]/i.test(part)||runs[k]?.from===first.from)){
     return {...first,original:line,replacement:parts.map((part,k)=>runs[k]?.replacement??part).join('')};
    }
   }
   return null;
 }
 // Physical rows, independent of the display language. Only offer an
 // international match with positive lexical evidence for the entire line.
 const layouts=[
  ['en','qwertyuiopasdfghjklzxcvbnm','hello world good morning thank you welcome home'],
  ['de','qwertzuiopasdfghjklyxcvbnm','hallo welt guten morgen danke herzlich willkommen zeit'],
  ['fr','azertyuiopqsdfghjklwxcvbn,','bonjour monde merci bienvenue maison salut'],
  ['el',';ςερτυθιοπασδφγηξκλζχψωβνμ','γειά σου καλημέρα κόσμε ευχαριστώ'],
  ['he',"/'קראטוןםפשדגכעיחלךזסבהנמצ",'שלום עולם בוקר טוב תודה']
 ].map(([id,keys,lex])=>({id,keys,lex:new Set(lex.split(' '))}));
 function physical(text,a,b){
  if(a.keys.length!==b.keys.length)return null;
  let out='';
  for(const c of text){
   if(/\s/u.test(c)){out+=c;continue}
   const i=a.keys.indexOf(c.toLowerCase());if(i<0)return null;
   out+=c===c.toLowerCase()?b.keys[i]:b.keys[i].toUpperCase();
  }
  return out;
 }
 function alternatives(text){
  if(typeof text!=='string'||text.length<4||text.length>MAX_PHRASE||/[\r\n]/.test(text))return [];
  const tokens=text.toLowerCase().trim().split(/\s+/);
  if(tokens.length<2||layouts.some(l=>tokens.some(t=>l.lex.has(t))))return [];
  const out=[];
  for(const a of layouts)for(const b of layouts){
   if(a===b)continue;
   const replacement=physical(text,a,b);
   if(replacement&&replacement!==text&&replacement.toLowerCase().trim().split(/\s+/).every(t=>b.lex.has(t))&&!out.some(x=>x.replacement===replacement))
    out.push({original:text,replacement,from:a.id,to:b.id});
  }
  return out;
 }
 function convert(text,from,to){
  if(typeof text==='string'&&(!maps[from]||!maps[to])){
   const a=layouts.find(l=>l.id===from),b=layouts.find(l=>l.id===to);
   return a&&b?(alternatives(text).find(x=>x.from===from&&x.to===to)?.replacement??null):null;
  }
  if(typeof text!=='string'||!maps[from]||!maps[to])return null;
  if(from===to)return text;
  const caps=from==='en'&&!/[a-z]/.test(text)&&/[A-Z].*[A-Z]/.test(text);
  const mapped=Array.from(text,char=>maps[from].get(char)??char).join('');
  return caps?mapped.toUpperCase():mapped;
 }
 function score(text,language){
  const tokens=text.toLowerCase().match(letters[language])||[];
  let total=0,known=0,strong=0,count=0,unknownSingles=0;
  for(const word of tokens){total+=word.length;if(words[language].has(word)){known+=word.length;count++;if(word.length>=4)strong++;}else if(word.length===1)unknownSingles++;}
  return{total,known,strong,count,words:tokens.length,unknownSingles,ratio:total?known/total:0};
 }
 function likelyRussian(source,target){
  return source.ratio<.13&&source.strong===0&&target.strong>=2&&target.count>=5&&target.ratio>=.40&&target.count*2>=target.words;
 }
 function candidate(text,unfinishedWord=false){
  if(typeof text!=='string'||text.length<4||text.length>MAX_PHRASE)return null;
  const latin=/[a-z]/i.test(text),cyrillic=/[а-яё]/i.test(text);
  if(latin===cyrillic||/[^\x00-\x7fа-яё]/i.test(text.replace(/[\s—–…«»“”‘’]/g,'')))return null;
  // Ordinary addresses and code do not become a language suggestion. A lone
  // '=' is retained, including the owner's example with an accidental '=' key.
  if(/(?:https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.[a-z]{2,}|\b[\w-]+\.(?:com|org|net|ru|io|dev|app)\b|=>|\/\*|\*\/|```|<\/?[a-z][^>]*>)/i.test(text))return null;
  if(/\b(?:const|let|var|function|return|import|export|class|def)\b[^\n]*[={};]/i.test(text))return null;
  const from=latin?'en':'ru',to=latin?'ru':'en',replacement=convert(text,from,to);
  // A growing word can temporarily be "he" (the start of "русский"). Use
  // the mapped word boundary: ';' is still a letter when it represents 'ж'.
  // This keyboard mapping is one-to-one, so only that unfinished suffix is
  // excluded from source-word evidence during an already recognized phrase.
  const unfinished=unfinishedWord?(replacement.match(to==='ru'?/[а-яё]+$/i:/[a-z]+$/i)?.[0].length||0):0;
  const sourceText=unfinished?text.slice(0,-unfinished):text;
  const source=score(sourceText,from),target=score(replacement,to);
  if(source.ratio>=.4||source.known>=2&&!(latin&&likelyRussian(source,target))&&!(latin&&!/[a-z]/.test(text)&&target.strong>=2&&source.ratio<.15&&target.ratio>=.42))return null;
  return{proposal:{original:text,replacement,from,to},target,source};
 }
 function detect(text){
  const value=candidate(text),target=value?.target;
  if(value?.proposal.from==='en'&&likelyRussian(value.source,target))return value.proposal;
  // Caps Lock leaves punctuation unshifted. Require multiple independent words.
  if(value?.proposal.from==='en'&&!/[a-z]/.test(text)&&target.strong&&target.count>=4&&target.ratio>=.42&&target.count*2>=target.words)return value.proposal;
  if(!target||target.total<4||!target.strong||target.ratio<.62||target.unknownSingles||target.count*2<target.words)return null;
  return value.proposal;
 }
 function nearCaret(text,pos){
  const left=text.slice(Math.max(0,pos-MAX_PHRASE),pos);
  const right=text.slice(pos,pos+MAX_PHRASE);
  const latin=/[a-z][a-z\[\];',. \u00a0-]*$/i;
  const russian=/[а-яё][а-яё \u00a0-]*$/i;
  for(const re of [latin,russian]){
   const run=left.match(re)?.[0];if(!run)continue;
   const start=pos-left.length+left.lastIndexOf(run);
   const tail=start+run.length===pos?(right.match(re===latin?/^[a-z]+/i:/^[а-яё]+/i)?.[0]||''):'';
   const end=start+run.length+tail.length;
   if(start&&/[\p{L}\d@/_.=]/u.test(text[start-1])||/[@/_=]/.test(text[end]||''))continue;
   const part=text.slice(start,end);
   if(!part||part.length>MAX_PHRASE||start===0&&end===text.length)continue;
   const proposal=detect(part)||segmented(part);
   if(proposal)return{start,end,proposal};
  }
 }
 function listen({document:doc,window:win,onSuggestion=()=>{},anchored=false,onGeometry=()=>{},suspended=()=>false}){
  if(!doc||!win)throw new TypeError('A live document and window are required');
  let pending=null,disposed=false,active=true,applying=false,composing=false,compositionBlocked=false,observer=null;
  const listeners=[],dismissed=anchored?new WeakMap():new WeakSet();let geometryFrame=null,inputFrame=null,inputRevision=0,lastGeometry='';
  function notify(value){try{onSuggestion(value);}catch{/* A presentation failure must not interfere with typing. */}}
  function cancelFrame(name){if(name!=null&&typeof win.cancelAnimationFrame==='function')win.cancelAnimationFrame(name);}
  function clear(){if(anchored){queued=null;inputRevision++;cancelFrame(inputFrame);inputFrame=null;}if(typeof win.clearTimeout==='function')win.clearTimeout(geometryFrame);else cancelFrame(geometryFrame);geometryFrame=null;lastGeometry='';if(observer){observer.disconnect();observer=null;}if(pending){pending=null;notify(null);}}
  // Losing an edit snapshot invalidates its authority, not the user's visible
  // choice. A later trusted keystroke can replace it without a hide/show cycle.
  function stale(){if(pending)pending.invalidated=true;}
  function currentElement(){let node=doc.activeElement;while(node?.shadowRoot?.activeElement)node=node.shadowRoot.activeElement;return node;}
  function elementFor(node){
   if(node?.nodeType===3)node=node.parentElement;
   if(!node||node.nodeType!==1)return null;
   if(/^(INPUT|TEXTAREA)$/.test(node.tagName))return node;
   return node.closest?.('[contenteditable]')||null;
  }
  function eligible(target){
   if(!target||target.ownerDocument!==doc||target.isConnected===false||target.disabled||target.readOnly)return false;
   if(target.closest?.('pre,code,kbd,samp,[inert],[aria-disabled="true"],[data-input-correction="off"],[data-mouse-input-correction="off"],.monaco-editor,.CodeMirror,.cm-editor,.ace_editor,.xterm,.terminal,[role="code"]'))return false;
   const attr=name=>String(target.getAttribute?.(name)||'').toLowerCase();
   const identity=[attr('id'),attr('name'),attr('autocomplete'),attr('aria-label'),attr('data-language')].join(' ');
   if(/(?:^|[\s_-])(?:password|passwd|passcode|secret|token|api[\s_-]?key|otp|one[\s_-]?time[\s_-]?code|email|e[\s_-]?mail|url|uri|address|code|terminal|card|cc|cvv|cvc|iban|phone|tel)(?:$|[\s_-])/i.test(identity))return false;
   if(/password|one-time-code|cc-/.test(attr('autocomplete'))||/^(email|url|numeric|decimal|tel)$/.test(attr('inputmode')))return false;
   if(target.tagName==='INPUT')return /^(text|search)$/.test(String(target.type||'text').toLowerCase());
   if(target.tagName==='TEXTAREA')return true;
   const mode=attr('contenteditable');
   if(mode!==''&&mode!=='true'&&mode!=='plaintext-only')return false;
   if(target.getAttribute?.('contenteditable')==null)return false;
   return true;
  }
  function anchorFor(target){
   try{
    if(!eligible(target)||currentElement()!==target||typeof target.getBoundingClientRect!=='function')return null;
    const viewport=win.visualViewport,offsetX=viewport?.offsetLeft||0,offsetY=viewport?.offsetTop||0,scale=viewport?.scale||1,width=viewport?.width||win.innerWidth,height=viewport?.height||win.innerHeight;
    const box=target.getBoundingClientRect();let left=Math.max(offsetX,box.left),top=Math.max(offsetY,box.top),right=Math.min(offsetX+width,box.right),bottom=Math.min(offsetY+height,box.bottom);
    // A field scrolled out of its own container is not an anchor. This keeps a
    // nested chat composer from borrowing the neighbouring native page's area.
    for(let node=target,depth=0;node&&depth<64;node=node.parentElement,depth++){
     const style=win.getComputedStyle?.(node);if(style?.visibility==='hidden'||style?.display==='none'||style?.contentVisibility==='hidden'||style?.opacity==='0')return null;
     if(node!==target&&style){const r=node.getBoundingClientRect();if(/hidden|clip|scroll|auto/.test(style.overflowX)){left=Math.max(left,r.left);right=Math.min(right,r.right);}if(/hidden|clip|scroll|auto/.test(style.overflowY)){top=Math.max(top,r.top);bottom=Math.min(bottom,r.bottom);}}
    }
    const value={x:left,y:top,width:right-left,height:bottom-top,viewportWidth:win.innerWidth,viewportHeight:win.innerHeight,offsetX,offsetY,scale};
    if(!Object.values(value).every(Number.isFinite)||value.width<1||value.height<1||value.viewportWidth<1||value.viewportHeight<1)return null;
    return value;
   }catch{return null;}
  }
  function refreshGeometry(){
   if(!anchored||!pending)return;
   if(!liveTarget(pending.target)){clear();return;}
   const anchor=anchorFor(pending.target);if(!anchor){clear();return;}
   if(!valid(pending)&&inputFrame==null&&!reconcile(pending)){clear();return;}
   const encoded=JSON.stringify(anchor);if(encoded!==lastGeometry){lastGeometry=encoded;try{onGeometry({token:pending.token,anchor});}catch{}}
  }
  function trackGeometry(){
   if(!anchored||!pending||geometryFrame!=null||typeof win.requestAnimationFrame!=='function')return;
   const check=()=>{geometryFrame=null;refreshGeometry();trackGeometry();};
   geometryFrame=typeof win.setTimeout==='function'?win.setTimeout(check,150):win.requestAnimationFrame(check);
  }
  function plainTree(target){
   const entries=[];let length=0;
   function walk(node,parent,depth){
    if(!node||entries.length>=MAX_NODES||depth>MAX_DEPTH||node.ownerDocument!==doc||node.isConnected===false)return false;
    if(node.nodeType===3){length+=node.data.length;if(length>MAX_FIELD)return false;entries.push({node,parent,text:node.data,tag:'',attrs:''});return true;}
    if(node.nodeType!==1||node!==target&&!/^(P|DIV|BR|B|STRONG|EM|I)$/.test(node.tagName))return false;
    if(node!==target&&/^(B|STRONG|EM|I)$/.test(node.tagName)&&
       (parent?.tagName!=='P'||node.childNodes.length!==1||node.firstChild?.nodeType!==3||
        node.firstChild!==doc.getSelection?.()?.anchorNode||node.attributes.length!==0))return false;
    const attr=name=>node.getAttribute?.(name)??null;
    if(node!==target&&(attr('contenteditable')!==null||attr('inert')!==null||attr('hidden')!==null||attr('aria-disabled')==='true'||attr('data-input-correction')==='off'||attr('data-mouse-input-correction')==='off'||attr('role')==='code'))return false;
    if(node!==target&&node.closest?.('pre,code,kbd,samp,.monaco-editor,.CodeMirror,.cm-editor,.ace_editor,.xterm,.terminal,[role="code"]'))return false;
    const attributes=node.attributes||[];if(attributes.length>65)return false;
    const authored=Array.from(attributes).filter(item=>item.namespaceURI||item.name!=='data-mouse-reading-tone');if(authored.length>64)return false;
    // ProseMirror toggles its focus marker as the macOS panel receives a click.
    // Keep every other author class and all node, range and text checks.
    const attrValue=item=>anchored&&node===target&&!item.namespaceURI&&item.name==='class'&&item.value.split(/\s+/).includes('ProseMirror')
     ?item.value.split(/\s+/).filter(c=>c&&c!=='ProseMirror-focused').join(' '):item.value;
    const attrs=JSON.stringify(authored.map(item=>[item.namespaceURI||'',item.name,attrValue(item)]).sort((a,b)=>(a[0]+'\0'+a[1]).localeCompare(b[0]+'\0'+b[1])));if(attrs.length>4096)return false;
    const children=node.childNodes||[];if(children.length>MAX_NODES-entries.length-1||node.tagName==='BR'&&children.length)return false;
    entries.push({node,parent,text:null,tag:node.tagName,attrs});for(const child of children)if(!walk(child,node,depth+1))return false;return true;
   }
   return walk(target,null,0)?entries:null;
  }
  function sameTree(a,b,edited=null,text='',allowEditedReplacement=false){
   return!!a&&!!b&&a.length===b.length&&a.every((entry,index)=>{const other=b[index],selected=entry.node===edited;return(entry.node===other.node||allowEditedReplacement&&selected&&entry.tag===''&&other.node.nodeType===3)&&entry.parent===other.parent&&entry.tag===other.tag&&entry.attrs===other.attrs&&other.text===(selected?text:entry.text);});
  }
  function textPoint(node,offset,tree){
   if(!Number.isInteger(offset)||offset<0||!tree.some(entry=>entry.node===node))return null;
   if(node.nodeType===3)return offset<=node.data.length?{node,offset}:null;
   const children=Array.from(node.childNodes||[]);if(offset>children.length)return null;
   // A caret represented as <p>,1 after its text has the same position as
   // Text,length. Do not cross a BR or a paragraph boundary to find a word.
   const previous=children[offset-1],next=children[offset];
   if(previous?.nodeType===3)return{node:previous,offset:previous.data.length};
   return next?.nodeType===3?{node:next,offset:0}:null;
  }
  function read(target){
   if(!eligible(target))return null;
   if(/^(INPUT|TEXTAREA)$/.test(target.tagName)){
    const text=target.value,start=target.selectionStart,end=target.selectionEnd;
    if(typeof text!=='string'||text.length>MAX_FIELD||!Number.isInteger(start)||!Number.isInteger(end))return null;
    return{kind:'control',text,start,end,direction:target.selectionDirection||'none',type:target.type||''};
   }
   const selection=doc.getSelection?.();if(!selection||selection.rangeCount!==1)return null;
   const tree=plainTree(target);if(!tree)return null;
   const first=textPoint(selection.anchorNode,selection.anchorOffset,tree),last=textPoint(selection.focusNode,selection.focusOffset,tree);
   // One existing text node is one edit transaction. This covers plain chat
   // paragraphs without flattening wrappers, crossing lines or merging nodes.
   if(!first||!last||first.node!==last.node)return null;
   const segment=first.node,siblings=Array.from(segment.parentElement?.childNodes||[]),index=siblings.indexOf(segment),previous=siblings[index-1],next=siblings[index+1];
   return{kind:'editable',text:segment.data,start:first.offset,end:last.offset,segment,tree,before:previous?.nodeType===3?previous.data.slice(-1):'',after:next?.nodeType===3?next.data[0]||'':'',anchorNode:selection.anchorNode,anchorOffset:selection.anchorOffset,focusNode:selection.focusNode,focusOffset:selection.focusOffset};
  }
  function same(a,b){
   if(!a||!b||a.kind!==b.kind||a.text!==b.text||a.start!==b.start||a.end!==b.end)return false;
   if(a.kind==='control')return a.direction===b.direction&&a.type===b.type;
   return a.segment===b.segment&&a.anchorNode===b.anchorNode&&a.anchorOffset===b.anchorOffset&&a.focusNode===b.focusNode&&a.focusOffset===b.focusOffset&&sameTree(a.tree,b.tree);
  }
  function liveTarget(target){
   return!disposed&&active&&!composing&&!compositionBlocked&&win.document===doc&&target.ownerDocument===doc&&currentElement()===target&&eligible(target);
  }
  function valid(item){return!item.invalidated&&liveTarget(item.target)&&same(item.snapshot,read(item.target));}
  function sameEditSlot(a,b){
   if(!a||!b||a.kind!==b.kind)return false;
   if(a.kind==='control')return a.type===b.type&&a.direction===b.direction;
   const index=a.tree.findIndex(entry=>entry.node===a.segment);
   return index>=0&&b.tree[index]?.node===b.segment&&a.before===b.before&&a.after===b.after&&sameTree(a.tree,b.tree,a.segment,b.text,true);
  }
  function continuation(item,snapshot,start,caret){
   if(!item||item.start!==start||item.snapshot.start!==item.snapshot.end||snapshot.start!==snapshot.end||caret<=item.end||!sameEditSlot(item.snapshot,snapshot))return null;
   const before=item.snapshot.text,added=snapshot.text.slice(item.end,caret);
   // Blink turns the trailing NBSP immediately before the caret into a space
   // when appending the next character. Allow only that one editable-slot
   // change; the fresh snapshot and consent still use the actual raw text.
   const browserSpace=snapshot.kind==='editable'&&item.end>0&&before[item.end-1]==='\u00a0'&&snapshot.text===before.slice(0,item.end-1)+' '+added+before.slice(item.end);
   if(!added||/[\r\n\t]/.test(added)||snapshot.text!==before.slice(0,item.end)+added+before.slice(item.end)&&!browserSpace)return null;
   // The exact recognized prefix supplies confidence while its last word is
   // still being typed. Full-phrase script, address/code and size vetoes and
   // completed source-word evidence remain; a new field never inherits it.
   const value=candidate(snapshot.text.slice(start,caret),true);
   return value?.proposal.from===item.proposal.from&&value.proposal.to===item.proposal.to?value.proposal:null;
  }
  function reconciled(item,snapshot){
   const before=item.snapshot;
   if(before.kind==='editable'&&snapshot?.kind==='editable'&&before.text===snapshot.text&&before.start===before.end&&before.start===snapshot.start&&before.end===snapshot.end&&before.before===snapshot.before&&before.after===snapshot.after&&before.tree.length===snapshot.tree.length){
    // Reissue with a fresh token after a framework redraw of the same plain paragraph.
    const slot=before.tree.findIndex(e=>e.node===before.segment);
    if(slot>=0&&snapshot.tree[slot].node===snapshot.segment&&before.tree.every((e,i)=>{
     const n=snapshot.tree[i];
     return e.tag===n.tag&&e.attrs===n.attrs&&e.text===n.text&&before.tree.findIndex(x=>x.node===e.parent)===snapshot.tree.findIndex(x=>x.node===n.parent);
    })&&before.tree.some((e,i)=>e.node!==snapshot.tree[i].node&&e.tag))return true;
   }
   return before.kind==='editable'&&snapshot?.kind==='editable'&&(before.segment!==snapshot.segment||before.anchorNode!==snapshot.anchorNode||before.focusNode!==snapshot.focusNode)&&before.text===snapshot.text&&before.start===before.end&&snapshot.start===before.start&&snapshot.end===before.end&&sameEditSlot(before,snapshot);
  }
  function reconcile(item){
   if(!anchored||inputFrame!=null||typeof win.requestAnimationFrame!=='function'||!reconciled(item,read(item.target)))return false;
   // Frameworks can replace this single Text slot after the input frame. Keep
   // its presentation, but never revive the old token or relax accept().
   if(item.choiceRevision===inputRevision)return true;
   item.invalidated=true;const revision=inputRevision;
   inputFrame=win.requestAnimationFrame(()=>{
    inputFrame=null;if(pending!==item||revision!==inputRevision)return;
    const snapshot=read(item.target);
    if(!liveTarget(item.target)||!reconciled(item,snapshot)){clear();return;}
    if(!offer(item.target,snapshot,item.start,item.end,item.proposal))clear();
   });return true;
  }
  function token(){
   const crypto=win.crypto;if(typeof crypto?.randomUUID==='function')return crypto.randomUUID();
   if(typeof crypto?.getRandomValues!=='function')return null;
   const bytes=crypto.getRandomValues(new Uint8Array(16));bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
   const hex=Array.from(bytes,value=>value.toString(16).padStart(2,'0')).join('');return hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
  }
  function propose(target,previous=null){
   if(disposed||!active||composing||compositionBlocked||currentElement()!==target)return;
   const snapshot=read(target);if(snapshot&&!snapshot.text.trim())dismissed.delete(target);if(!anchored&&dismissed.has(target)||!snapshot||snapshot.start!==snapshot.end)return;
   const nl=snapshot.text.slice(snapshot.start).search(/[\r\n]/);
   const caret=nl<0?snapshot.text.length:snapshot.start+nl;
   if(caret===snapshot.text.length&&/[a-zа-яё]/i.test(snapshot.after||''))return;
   const lineStart=Math.max(snapshot.text.lastIndexOf('\n',caret-1),snapshot.text.lastIndexOf('\r',caret-1),anchored?-1:snapshot.text.lastIndexOf('\t',caret-1))+1;
   let start=lineStart;if(caret-start>MAX_PHRASE)return;
   
   while(start<caret&&/\s/.test(snapshot.text[start]))start++;
   if(start===0&&/[a-zа-яё]/i.test(snapshot.before||''))return;
   const line=snapshot.text.slice(start,caret);
   const choices=alternatives(line);let proposal=choices.length===1?choices[0]:detect(line);
   // Preserve the exact input range. Score separated runs individually only
   // when every alphabetic run independently looks like the same layout.
   if(anchored&&!proposal)proposal=segmented(line);
   // Try the entire message before narrowing to the word after punctuation.
   // Never widen across a known English word, URL, code, or mixed scripts.
   if(anchored&&!proposal&&/[!?\u2026()—–\\]/.test(line)&&
      !/[={}<>_@:\/]/.test(line.replace(/(^|\s)=[()]+(?=\s|$)/g,'$1'))){
    const phrase=candidate(line);
    if(phrase?.proposal.from==='en'&&phrase.source.count===0&&
       phrase.target.strong>=1&&phrase.target.count>=2&&phrase.target.words>=4&&
       line.split(/\s+/).filter(w=>/[bcdfghjklmnpqrstvwxyz]{4}/i.test(w)).length>=2){
     proposal=phrase.proposal;
    }
   }
   if(anchored&&!proposal){
    // Long consonant runs across several words are a layout warning even
    // outside the short vocabulary. Never apply a guess automatically.
    const run=line.match(/[a-z][a-z\[\];',. \u00a0—–-]+$/i)?.[0];
    if(run&&run.length>=17&&/^[a-z]/i.test(run)&&!/(?:https?:|www\.|@|:\/\/|[={}<>_])/i.test(line)){
     const parts=run.toLowerCase().split(/\s+/).filter(Boolean);
     if(parts.length>=3&&!parts.some(w=>words.en.has(w))&&(parts.filter(w=>/[bcdfghjklmnpqrstvwxyz]{5}/.test(w)).length>=2||
        parts.length>=5&&parts.filter(w=>/[bcdfghjklmnpqrstvwxyz]{3}/.test(w)).length>=4&&parts.filter(w=>!/[aeiouy]/.test(w)).length>=1)){
      const warning=candidate(run);
      if(warning){start=caret-run.length;proposal=warning.proposal;}
     }
    }
   }
   if(anchored&&!proposal){
    // Only the final run in a different layout is eligible. Preserve the prefix.
    const suffix=line.match(/(?:^|[а-яё][\s:!?.,—–-]+)([a-z][a-z\[\];',.\/\x60 \u00a0-]*)$/i);
    if(suffix&&suffix[1].length<line.length){
     const offset=caret-suffix[1].length;
     const part=detect(suffix[1]);
     if(part){start=offset;proposal=part;}
    }
    if(!proposal&&previous?.target===target&&previous.start>=start){
     proposal=continuation(previous,snapshot,previous.start,caret);
     if(proposal)start=previous.start;
    }
   }
   if(anchored&&!proposal){
   const local=nearCaret(snapshot.text,snapshot.start);
   if(local&&!(local.start===0&&/[a-zа-яё]/i.test(snapshot.before||''))&&!(local.end===snapshot.text.length&&/[a-zа-яё]/i.test(snapshot.after||''))){
    if(dismissed.get(target)===local.proposal.original.trim().replace(/\s+/g,' '))return;
    return offer(target,snapshot,local.start,local.end,local.proposal);
   }
   }
   if(!proposal)return;
   if(anchored&&dismissed.get(target)===proposal.original.trim().replace(/\s+/g,' '))return;
   if(snapshot.start<start)return;
   offer(target,snapshot,start,caret,proposal);
  }
  function offer(target,snapshot,start,caret,proposal){
   const anchor=anchored?anchorFor(target):null;if(anchored&&!anchor)return;
   const id=token();if(!id)return;
   if(observer){observer.disconnect();observer=null;}
   pending={target,snapshot,start,end:caret,proposal,token:id,invalidated:false};
   if(typeof win.MutationObserver==='function'){
    // A next-frame page-tone pass marks newly typed neutral text. Its reserved
    // color marker cannot invalidate consent; author style and all other edits do.
    observer=new win.MutationObserver(records=>{if(!applying&&pending&&records.some(record=>record.type!=='attributes'||record.attributeName!=='data-mouse-reading-tone'||record.attributeNamespace)&&!valid(pending))stale();});
    observer.observe(target,{subtree:true,childList:true,characterData:true,attributes:true});
   }
   lastGeometry=anchor?JSON.stringify(anchor):'';notify({token:id,...proposal,...(anchored?{anchor}:{})});trackGeometry();return true;
  }
  function eventInput(type,text,cancelable){
   const options={bubbles:true,composed:true,cancelable,data:text,inputType:'insertReplacementText',isComposing:false};
   if(typeof win.InputEvent==='function')return new win.InputEvent(type,options);
   const event=new win.Event(type,options);Object.defineProperties(event,{data:{value:text},inputType:{value:'insertReplacementText'},isComposing:{value:false}});return event;
  }
  function select(target,snapshot,start,end,direction='none'){
   if(snapshot.kind==='control'){target.setSelectionRange(start,end,direction);return;}
   const range=doc.createRange();range.setStart(snapshot.segment,start);range.setEnd(snapshot.segment,end);
   const selection=doc.getSelection();selection.removeAllRanges();selection.addRange(range);
  }
  function valueOf(target,snapshot){return snapshot.kind==='control'?target.value:snapshot.segment.data;}
  function unchangedTree(target,snapshot,editedText){return snapshot.kind==='control'||sameTree(snapshot.tree,plainTree(target),editedText===undefined?null:snapshot.segment,editedText);}
  function editedSnapshot(target,snapshot,expected,allowEditedReplacement){
   if(snapshot.kind==='control')return target.value===expected?snapshot:null;
   const tree=plainTree(target);if(!sameTree(snapshot.tree,tree,snapshot.segment,expected,allowEditedReplacement))return null;
   // Blink may replace the selected Text node while retaining native Undo.
   // Only that exact slot may change identity; all other nodes, parents,
   // wrapper attributes and text must still match the pre-edit snapshot.
   const index=snapshot.tree.findIndex(entry=>entry.node===snapshot.segment),segment=tree[index].node;
   return{...snapshot,text:tree[index].text,segment,tree};
  }
  function restore(item){
   if(item.target.isConnected!==false&&currentElement()===item.target&&unchangedTree(item.target,item.snapshot)&&valueOf(item.target,item.snapshot)===item.snapshot.text)select(item.target,item.snapshot,item.snapshot.start,item.snapshot.end,item.snapshot.direction);
  }
  // A trusted Apply can overlap an editor redraw during the main-process round trip.
  // Consume the original choice once, only for an equivalent tree in the same field.
  function accept(id){
   const item=pending;if(!item||typeof id!=='string'||item.token!==id)return{ok:false,reason:'stale'};
   if(anchored&&item.choiceRevision===inputRevision&&!queued&&!valid(item)&&liveTarget(item.target)){
    const fresh=read(item.target);
    if(reconciled(item,fresh)){
     cancelFrame(inputFrame);inputFrame=null;item.snapshot=fresh;item.invalidated=false;
    }
   }
   if(!valid(item)||anchored&&!anchorFor(item.target)){clear();return{ok:false,reason:'stale'};}
   clear();applying=true;
   try{
    const {target,snapshot,start,proposal}=item;
    // Preserve the editor's own trailing spaces, including Blink's final NBSP.
    const tail=anchored&&snapshot.kind==='editable'?(proposal.original.match(/[ \u00a0]+$/)?.[0].length||0):0;
    const end=item.end-tail,insert=proposal.replacement.slice(0,proposal.replacement.length-tail);
    const before=eventInput('beforeinput',insert,true);
    if(!target.dispatchEvent(before)){return{ok:false,reason:'cancelled'};}
    // Site handlers may cancel or change the editor during beforeinput. Their
    // newer text/focus/selection wins; no fallback is allowed over those edits.
    if(!valid(item))return{ok:false,reason:'stale'};
    const expected=snapshot.text.slice(0,start)+insert+snapshot.text.slice(end);
    select(target,snapshot,start,end);
    let inputSeen=false,commandResult=false;const commandBefore=[];
    const input=()=>{inputSeen=true;},observeBefore=event=>{commandBefore.push(event);};
    target.addEventListener('input',input,true);target.addEventListener('beforeinput',observeBefore,true);
    try{if(typeof doc.execCommand==='function')commandResult=doc.execCommand('insertText',false,insert)===true;}catch{/* Some plain controls do not implement the editing command. */}
    finally{target.removeEventListener('input',input,true);target.removeEventListener('beforeinput',observeBefore,true);}
    if(commandBefore.some(event=>event.defaultPrevented)){restore(item);return{ok:false,reason:'cancelled'};}
    let edited=editedSnapshot(target,snapshot,expected,true),undoPreserved=commandResult&&!!edited;
    if(!edited){
     const selected=read(target);
     if(target.isConnected===false||currentElement()!==target||!selected||selected.text!==snapshot.text||selected.start!==start||selected.end!==end||snapshot.kind==='editable'&&selected.segment!==snapshot.segment||!unchangedTree(target,snapshot)){return{ok:false,reason:'editor-changed'};}
     if(snapshot.kind==='control')target.setRangeText(insert,start,end,'end');
     else snapshot.segment.replaceData(start,end-start,insert);
     edited=editedSnapshot(target,snapshot,expected,false);undoPreserved=false;
    }
    if(!edited){restore(item);return{ok:false,reason:'editor-changed'};}
    if(target.isConnected===false||currentElement()!==target||win.document!==doc||!eligible(target))return{ok:false,reason:'editor-changed'};
    if(snapshot.start<item.end&&insert.length===end-start)select(target,edited,snapshot.start,snapshot.start);
    else if(tail||!inputSeen)select(target,edited,start+insert.length+tail,start+insert.length+tail);
    if(!inputSeen)target.dispatchEvent(eventInput('input',insert,false));
    return{ok:true,from:proposal.from,to:proposal.to,undoPreserved};
   }catch{try{restore(item);}catch{}return{ok:false,reason:'unsupported-editor'};}
   finally{applying=false;}
  }
  // Only a trusted in-page gesture can request a new ticket. Never revive
  // an old ticket or transfer a press to a different field or a changed range.
  function prepareChoice(id){
   const item=pending;
   if(!anchored||!item||item.token!==id||!liveTarget(item.target)||queued)return null;
   if(valid(item)){item.choiceRevision=inputRevision;return id;}
   const fresh=read(item.target);
   if(!reconciled(item,fresh))return null;
   cancelFrame(inputFrame);inputFrame=null;
   if(!offer(item.target,fresh,item.start,item.end,item.proposal))return null;
   pending.choiceRevision=inputRevision;return pending.token;
  }
  function dismiss(){if(!pending)return;if(anchored)dismissed.set(pending.target,pending.proposal.original.trim().replace(/\s+/g,' '));else dismissed.add(pending.target);}
  function reject(id){if(!pending||pending.token!==id)return{ok:false,reason:'stale'};dismiss();clear();return{ok:true};}
  function on(target,type,fn,options=true){target.addEventListener(type,fn,options);listeners.push(()=>target.removeEventListener(type,fn,options));}
  // Some chat editors echo an input event from their own change handler.
  // An echo cannot create consent or extend it to different text.
  let queued=null;
  function unchangedEcho(event){
   if(!anchored||event.isTrusted===true||event.isComposing||composing||compositionBlocked)return false;
   const target=elementFor(event.composedPath?.()[0]||event.target);
   if(!target||!liveTarget(target))return false;
   if(inputFrame!=null&&queued?.revision===inputRevision&&queued.target===target)
    return same(queued.snapshot,read(target));
   return pending?.target===target&&valid(pending)
  }
  on(doc,'beforeinput',event=>{if(applying||unchangedEcho(event))return;inputRevision++;stale();if(event.isComposing){composing=true;compositionBlocked=true;}if(anchored&&(event.isTrusted!==true||event.isComposing))clear();});
  on(doc,'input',event=>{
   if(applying||unchangedEcho(event))return;const revision=++inputRevision;stale();
   const path=event.composedPath?.(),target=elementFor(path?.[0]||event.target);
   if(target&&dismissed.has(target)){const snapshot=read(target);if(snapshot&&!snapshot.text.trim())dismissed.delete(target);}
   if(event.isTrusted!==true||event.isComposing||composing||compositionBlocked||event.defaultPrevented||!/^insert(?:Text|ReplacementText|FromPaste)$/.test(event.inputType||'')){if(anchored)clear();return;}
   // No correction can exist below four characters. Do not inspect a fresh
   // selection or schedule a correction frame for a single typed letter.
   if(anchored&&target&&!pending&&inputFrame==null&&!dismissed.has(target)){
    const short=/^(INPUT|TEXTAREA)$/.test(target.tagName)?target.value:target.textContent;
    if(typeof short==='string'&&short.length<4)return;
   }
   if(target){
    // React/plain chat editors finish their own input handlers after this
    // capture listener. Take consent from the settled, still-focused field.
    if(anchored&&typeof win.requestAnimationFrame==='function'){
     const previous=pending;queued={target,snapshot:read(target),revision};cancelFrame(inputFrame);inputFrame=win.requestAnimationFrame(()=>{queued=null;inputFrame=null;if(!disposed&&revision===inputRevision){propose(target,previous);if(pending?.invalidated)clear();}});
    }else propose(target);
   }
  });
  on(doc,'compositionstart',()=>{composing=true;compositionBlocked=true;if(anchored)clear();else stale();});
  on(doc,'compositionend',()=>{composing=false;compositionBlocked=true;if(anchored)clear();else stale();});
  on(doc,'keydown',event=>{
   if(suspended()||event.isTrusted!==true||event.isComposing||event.keyCode===229||event.key==='Process')return;
   if(!composing)compositionBlocked=false;
   if(event.key==='Escape'){inputRevision++;dismiss();clear();}else if(event.key==='Tab')stale();
  });
  const selection=()=>{if(!applying&&pending&&(suspended()?!same(pending.snapshot,read(pending.target)):!valid(pending)))stale();};
  on(doc,'selectionchange',selection);on(doc,'select',selection);
  on(doc,'focusin',event=>{if(suspended())return;if(pending&&elementFor(event.composedPath?.()[0]||event.target)!==pending.target){inputRevision++;if(anchored)clear();else stale();}});
  on(doc,'focusout',event=>{if(suspended())return;if(pending&&event.relatedTarget&&event.relatedTarget!==pending.target){inputRevision++;if(anchored)clear();else stale();}});
  on(win,'pagehide',()=>{active=false;clear();});
  on(win,'beforeunload',()=>{active=false;clear();});
  if(anchored){on(doc,'scroll',refreshGeometry);on(win,'resize',refreshGeometry);if(win.visualViewport){on(win.visualViewport,'resize',refreshGeometry);on(win.visualViewport,'scroll',refreshGeometry);}}
  const invalidate=()=>{inputRevision++;cancelFrame(inputFrame);inputFrame=null;clear();};
  return{accept,reject,prepareChoice,refreshGeometry,invalidate,cancel(id){if(!pending||pending.token!==id)return{ok:false,reason:'stale'};invalidate();return{ok:true};},dispose(){if(disposed)return;disposed=true;invalidate();for(const off of listeners)off();}};
 }
 return{MAX_PHRASE,alternatives,convert,detect,segmented,nearCaret,listen};
}
if(typeof module==='object'&&module.exports)module.exports={createMouseInputCorrectionTools,...createMouseInputCorrectionTools()};
else globalThis.MouseInputCorrection=createMouseInputCorrectionTools();
