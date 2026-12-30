'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),crypto=require('node:crypto');
const tools=require('./mouse/input-correction.js');
const example='ghbvth ntrcnf lkz ltvjycnhfy=wbb yt dthyjq hfcrkflrb gjkmpjdfntkz - ';
const converted='пример текста для демонстран=ции не верной раскладки пользователя - ';

function fixture(options={}){
 const notices=[],geometries=[],observers=[],undo=[],frames=new Map();let commandCount=0,frameId=0;
 class InputEvent{
  constructor(type,init={}){Object.assign(this,{type,bubbles:false,cancelable:false,isTrusted:false,defaultPrevented:false},init);}
  preventDefault(){if(this.cancelable)this.defaultPrevented=true;}
  composedPath(){return[this.target];}
 }
 function events(node){
  const listeners=new Map();node.addEventListener=(type,fn)=>{if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);};
  node.removeEventListener=(type,fn)=>listeners.set(type,(listeners.get(type)||[]).filter(item=>item!==fn));
  node.deliver=event=>{for(const fn of [...(listeners.get(event.type)||[])])fn(event);};
  node.dispatchEvent=event=>{event.target=node;if(node.ownerDocument)node.ownerDocument.deliver(event);node.deliver(event);return!event.defaultPrevented;};
  return node;
 }
 const doc=events({activeElement:null}),win=events({document:doc,InputEvent,Event:InputEvent,crypto:crypto.webcrypto});
 if(options.anchored)Object.assign(win,{innerWidth:800,innerHeight:600,requestAnimationFrame:fn=>{const id=++frameId;frames.set(id,fn);return id;},cancelAnimationFrame:id=>frames.delete(id),getComputedStyle:()=>({display:'block',visibility:'visible',overflowX:'visible',overflowY:'visible'})});
 const selection={rangeCount:0,anchorNode:null,anchorOffset:0,focusNode:null,focusOffset:0,
  removeAllRanges(){this.rangeCount=0;},addRange(range){this.rangeCount=1;this.anchorNode=range.startContainer;this.anchorOffset=range.startOffset;this.focusNode=range.endContainer;this.focusOffset=range.endOffset;},
  getRangeAt(){return{startContainer:this.anchorNode,startOffset:this.anchorOffset,endContainer:this.focusNode,endOffset:this.focusOffset};}};
 doc.getSelection=()=>selection;
 doc.createRange=()=>({setStart(node,offset){this.startContainer=node;this.startOffset=offset;},setEnd(node,offset){this.endContainer=node;this.endOffset=offset;}});
 win.MutationObserver=class{constructor(fn){this.fn=fn;observers.push(this);}observe(target){this.target=target;}disconnect(){this.target=null;}};
 function control(value='ghbdtn',attrs={},tag='INPUT'){
  const values=new Map(Object.entries(attrs));
  const node=events({nodeType:1,tagName:tag,ownerDocument:doc,isConnected:true,disabled:false,readOnly:false,value,selectionStart:value.length,selectionEnd:value.length,selectionDirection:'none',type:attrs.type||'text',childNodes:[],
   getAttribute:name=>values.has(name)?values.get(name):null,setAttribute(name,value){values.set(name,String(value));},removeAttribute(name){values.delete(name);},get attributes(){return Array.from(values,([name,value])=>({name,value,namespaceURI:null}));},
   closest(selector){if(selector==='[contenteditable]')return values.has('contenteditable')?this:this.parentElement?.closest(selector)||null;return this.codeParent||this.inertParent?{}:this.parentElement?.closest(selector)||null;},
   setSelectionRange(start,end,direction='none'){this.selectionStart=start;this.selectionEnd=end;this.selectionDirection=direction;},
   setRangeText(text,start,end){this.value=this.value.slice(0,start)+text+this.value.slice(end);this.setSelectionRange(start+text.length,start+text.length);},
   focus(){doc.activeElement=this;},rect:{left:80,top:250,right:480,bottom:300},getBoundingClientRect(){return this.rect;},
  });
  return node;
 }
 function textNode(text,parent){return{nodeType:3,data:text,parentElement:parent,ownerDocument:doc,isConnected:true,replaceData(start,count,value){this.data=this.data.slice(0,start)+value+this.data.slice(start+count);}};}
 function caret(node,start,end=start){const range=doc.createRange();range.setStart(node,start);range.setEnd(node,end);selection.removeAllRanges();selection.addRange(range);}
 function textContent(node){return node.childNodes.map(item=>item.nodeType===3?item.data:item.textContent||'').join('');}
 function append(node,...children){node.childNodes=children.map(child=>typeof child==='string'?textNode(child,node):Object.assign(child,{parentElement:node}));return node;}
 function paragraph(value='',tag='P',attrs={}){const node=control('',attrs,tag);delete node.type;Object.defineProperty(node,'textContent',{get(){return textContent(node);},set(text){append(node,text);}});return append(node,value);}
 function editable(value='ghbdtn',attrs={}){
  const node=control('',{contenteditable:'true',...attrs},'DIV');delete node.type;
  node.childNodes=[textNode(value,node)];
  Object.defineProperty(node,'textContent',{get(){return textContent(node);},set(text){node.childNodes=[textNode(text,node)];}});
  node.caret=offset=>{const range=doc.createRange();range.setStart(node.childNodes[0],offset);range.setEnd(node.childNodes[0],offset);selection.removeAllRanges();selection.addRange(range);};
  node.caret(value.length);return node;
 }
 function fire(target,type,props={}){const event=new InputEvent(type,{isTrusted:true,bubbles:true,cancelable:type==='beforeinput',...props});target.dispatchEvent(event);return event;}
 doc.execCommand=(name,_ui,text)=>{
  commandCount++;assert.equal(name,'insertText');const target=doc.activeElement;
  if(options.command)return options.command({target,doc,win,selection,text,fire});
  if(options.noCommand)return false;
  if(target.tagName==='DIV'){
   // Blink can retain or replace the edited Text node. Both are native undoable
   // edits; its host, wrappers and every unedited node stay in place.
   const node=selection.anchorNode,previous=node.data,start=selection.anchorOffset,end=selection.focusOffset;assert.equal(selection.focusNode,node);assert.equal(node.nodeType,3);
   if(options.replaceEditedNode){
    const parent=node.parentElement,index=parent.childNodes.indexOf(node),replacement=textNode(previous.slice(0,start)+text+previous.slice(end),parent);
    parent.childNodes[index]=replacement;node.parentElement=null;node.isConnected=false;caret(replacement,start+text.length);
    undo.push(()=>{parent.childNodes[index]=node;node.parentElement=parent;node.isConnected=true;replacement.parentElement=null;replacement.isConnected=false;caret(node,previous.length);});
   }else{undo.push(()=>{node.data=previous;caret(node,previous.length);});node.replaceData(start,end-start,text);caret(node,start+text.length);}
  }else{const previous=target.value,caret=target.selectionStart;undo.push(()=>{target.value=previous;target.setSelectionRange(caret,caret);});target.setRangeText(text,target.selectionStart,target.selectionEnd,'end');}
  if(!options.silentCommand)fire(target,'input',{inputType:'insertText',data:text});
  options.afterCommand?.({target,doc,win,selection,text,fire});return true;
 };
 const controller=tools.listen({document:doc,window:win,anchored:!!options.anchored,suspended:options.suspended,onSuggestion:value=>notices.push(value),onGeometry:value=>geometries.push(value)});
 function frame(){const work=[...frames.values()];frames.clear();for(const fn of work)fn();}
 function type(target,value=target.value,props={}){
  target.focus();fire(target,'keydown',{key:'n'});fire(target,'beforeinput',{inputType:'insertText',data:value});
  if(target.tagName==='DIV'){target.textContent=value;target.caret(value.length);}else{target.value=value;target.setSelectionRange(value.length,value.length);}
  fire(target,'input',{inputType:'insertText',data:value,...props});return notices.at(-1);
 }
 function typeSegment(target,node,value=node.data,props={}){target.focus();fire(target,'keydown',{key:'n'});fire(target,'beforeinput',{inputType:'insertText',data:value});node.data=value;caret(node,value.length);fire(target,'input',{inputType:'insertText',data:value,...props});return notices.at(-1);}
 return{doc,win,selection,notices,geometries,frame,controller,control,editable,paragraph,textNode,append,caret,fire,type,typeSegment,mutation(target,records=[{type:'characterData',target}]){for(const observer of observers)if(observer.target===target)observer.fn(records);},get commands(){return commandCount;},undo(){undo.pop()?.();}};
}

test('the exact owner example is converted by keys, retaining its typo and punctuation',()=>{
 const result=tools.detect(example);assert.equal(result.replacement,converted);assert.equal(result.original,example);assert.equal(result.from,'en');assert.equal(result.to,'ru');
 assert.equal(tools.convert(example,'en','ru'),converted);assert.equal(tools.convert(converted,'ru','en'),example);
 assert.ok(converted.includes('демонстран=ции'));assert.ok(!converted.includes('демонстрации'));
});

test('mapping is reversible for supported letter rows and preserves case and unrelated keys',()=>{
 for(const text of ['QWERTYUIOP{}ASDFGHJKL:"ZXCVBNM<>?~','qwertyuiop[]asdfghjkl;\'zxcvbnm,./`','Ghbdtn? Vbh! 123 -=+'])assert.equal(tools.convert(tools.convert(text,'en','ru'),'ru','en'),text);
 assert.equal(tools.convert('Ghbdtn? Vbh!','en','ru'),'Привет, Мир!');
 assert.equal(tools.convert('Руддщ цщкдв','ru','en'),'Hello world');
 assert.equal(tools.convert('anything','en','de'),null);
});

test('a common acknowledgement supplies dictionary evidence without correcting an unfinished word',()=>{
 for(const [typed,replacement] of [['kflyj','ладно'],['Kflyj!','Ладно!'],['kflyj vbh ;e','ладно мир жу']])
  assert.deepEqual(tools.detect(typed),{original:typed,replacement,from:'en',to:'ru'});
 for(const text of ['ладно','ладно мир жу','okay world','hello world','kflyj@example.org','const kflyj = 1;'])assert.equal(tools.detect(text),null);
});

test('an acknowledgement proposal still waits for consent and preserves native undo',()=>{
 const f=fixture(),original='kflyj vbh ;e',input=f.control(original),proposal=f.type(input);
 assert.equal(proposal.replacement,'ладно мир жу');assert.equal(input.value,original);assert.equal(f.commands,0);
 assert.equal(f.controller.accept(proposal.token).ok,true);assert.equal(input.value,'ладно мир жу');assert.equal(f.commands,1);
 f.undo();assert.equal(input.value,original);
});

test('normal English, Russian, mixed text, addresses, identifiers and code do not alert',()=>{
 for(const text of ['Hello world','This is a normal English sentence.','Please send the message today','Привет мир','Это пример текста для пользователя','Как у тебя дела?','ghbdtn hello','ghbdtn привет','привет hello','https://ghbdtn.com','name@example.com','const ghbdtn = 1;','<input value=ghbdtn>','helloWorldIdentifier','नमस्ते दुनिया','ghbdtn 😊'])assert.equal(tools.detect(text),null,text);
});

test('both directions offer explicit choices and never change normal source words',()=>{
 assert.equal(tools.detect('ghbdtn vbh').replacement,'привет мир');
 assert.equal(tools.detect('руддщ цщкдв').replacement,'hello world');
 for(const text of ['a','yes','да','нет','ghbdtn text','hello цщкдв','ghbdtn and ghbdtn'])assert.equal(tools.detect(text),null,text);
});

test('factory serializes into an isolated preload without imports or ambient state',()=>{
 const isolated=vm.runInNewContext('('+tools.createMouseInputCorrectionTools.toString()+')()');
 assert.equal(isolated.detect(example).replacement,converted);assert.equal(isolated.MAX_PHRASE,4096);
});

test('trusted input offers a bounded suggestion without changing text or focus',()=>{
 const f=fixture(),field=f.control(),proposal=f.type(field,example);
 assert.equal(field.value,example);assert.equal(f.doc.activeElement,field);assert.equal(proposal.replacement,converted);assert.match(proposal.token,/^[0-9a-f-]{36}$/);
 assert.equal(f.commands,0);assert.equal(field.selectionStart,example.length);
});

test('explicit consent uses one undoable edit, preserves the field and emits input once',()=>{
 const f=fixture(),field=f.control(),proposal=f.type(field),events=[];
 field.addEventListener('beforeinput',event=>events.push({type:event.type,data:event.data,inputType:event.inputType,trusted:event.isTrusted}));
 field.addEventListener('input',event=>events.push({type:event.type,data:event.data,inputType:event.inputType,trusted:event.isTrusted}));
 const result=f.controller.accept(proposal.token);
 assert.deepEqual(result,{ok:true,from:'en',to:'ru',undoPreserved:true});assert.equal(field.value,'привет');assert.equal(f.doc.activeElement,field);assert.equal(field.selectionStart,6);assert.equal(field.selectionEnd,6);
 assert.deepEqual(events.map(event=>event.type),['beforeinput','input']);assert.equal(events[0].inputType,'insertReplacementText');assert.equal(events[0].trusted,false);
 assert.equal(f.controller.accept(proposal.token).ok,false);f.undo();assert.equal(field.value,'ghbdtn');
});

test('declining or using an unrelated token never changes the field',()=>{
 const f=fixture(),field=f.control(),proposal=f.type(field);
 assert.equal(f.controller.accept(crypto.randomUUID()).ok,false);assert.equal(f.controller.reject(proposal.token).ok,true);assert.equal(f.notices.at(-1),null);
 assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(field.value,'ghbdtn');assert.equal(f.commands,0);
});

test('new user input invalidates the old token even when it restores the same text',()=>{
 const f=fixture(),field=f.control(),old=f.type(field);f.type(field,'different');const current=f.type(field,'ghbdtn');
 assert.notEqual(current.token,old.token);assert.equal(f.controller.accept(old.token).ok,false);assert.equal(field.value,'ghbdtn');assert.equal(f.controller.accept(current.token).ok,true);
});

test('the full field snapshot is private but guards prefix edits outside the proposal',()=>{
 const f=fixture(),field=f.control(),proposal=f.type(field,'private account note\nghbdtn');
 assert.equal(proposal.original,'ghbdtn');assert.equal(JSON.stringify(proposal).includes('private'),false);
 field.value='different prefix!\nghbdtn';assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(f.commands,0);
});

test('caret movement invalidates a token even if the user later returns it',()=>{
 const f=fixture(),field=f.control(),proposal=f.type(field);field.setSelectionRange(0,0);f.fire(f.doc,'selectionchange');field.setSelectionRange(6,6);
 assert.equal(f.notices.at(-1).token,proposal.token);assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(field.value,'ghbdtn');
});

test('text edits, disabled fields, changed documents and detached elements reject acceptance',()=>{
 for(const change of [(f,t)=>{t.value='other';},(f,t)=>{t.disabled=true;},(f,t)=>{t.isConnected=false;},(f,t)=>{t.ownerDocument={};},(f,t)=>{f.win.document={};},(f,t)=>{f.doc.activeElement=f.control('different');}]){
  const f=fixture(),field=f.control(),proposal=f.type(field);change(f,field);assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(f.commands,0);
 }
});

test('selection cannot be silently replaced or expanded',()=>{
 const f=fixture(),field=f.control(),proposal=f.type(field);field.setSelectionRange(0,6);assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(field.value,'ghbdtn');
});

test('password, email, URL, numeric, payment and code editors are excluded',()=>{
 for(const attrs of [{type:'password'},{type:'email'},{type:'url'},{type:'number'},{autocomplete:'current-password'},{autocomplete:'one-time-code'},{autocomplete:'cc-number'},{id:'api-key'},{name:'access_token'},{id:'address-input'},{'aria-label':'Email'},{inputmode:'numeric'}]){
  const f=fixture(),field=f.control('ghbdtn',attrs);f.type(field);assert.equal(f.notices.length,0,JSON.stringify(attrs));
 }
 for(const flag of ['readOnly','disabled','codeParent','inertParent']){const f=fixture(),field=f.control();field[flag]=true;f.type(field);assert.equal(f.notices.length,0,flag);}
});

test('synthetic input cannot produce a suggestion and invalidates existing proposals',()=>{
 const f=fixture(),field=f.control();f.type(field,'ghbdtn',{isTrusted:false});assert.equal(f.notices.length,0);
 const proposal=f.type(field);f.fire(field,'input',{isTrusted:false,inputType:'insertText'});assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(field.value,'ghbdtn');
});

test('IME composition and its final event are ignored until ordinary typing resumes',()=>{
 const f=fixture(),field=f.control();field.focus();f.fire(field,'compositionstart');f.fire(field,'input',{isComposing:true,inputType:'insertCompositionText'});f.fire(field,'compositionend');
 f.fire(field,'input',{isComposing:false,inputType:'insertText'});assert.equal(f.notices.length,0);
 f.fire(field,'keydown',{key:'Process',keyCode:229});f.fire(field,'input',{inputType:'insertText'});assert.equal(f.notices.length,0);
 f.fire(field,'keydown',{key:'n'});f.fire(field,'input',{inputType:'insertText'});assert.equal(f.notices.at(-1).replacement,'привет');
});

test('pagehide, field mutations, focus changes and disposal invalidate proposals',()=>{
 for(const invalidate of [(f,t)=>f.fire(f.win,'pagehide'),(f,t)=>{t.disabled=true;f.mutation(t);},(f,t)=>f.fire(f.doc,'focusin',{target:f.control()}),(f,t)=>f.controller.dispose(),(f,t)=>f.controller.invalidate('context changed')]){
  const f=fixture(),field=f.control(),proposal=f.type(field);invalidate(f,field);assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(field.value,'ghbdtn');
 }
});

test('a cancellable beforeinput lets the page refuse the replacement',()=>{
 const f=fixture(),field=f.control(),proposal=f.type(field);field.addEventListener('beforeinput',event=>event.preventDefault());
 assert.deepEqual(f.controller.accept(proposal.token),{ok:false,reason:'cancelled'});assert.equal(field.value,'ghbdtn');assert.equal(field.selectionStart,6);assert.equal(f.commands,0);
});

test('beforeinput handlers cannot redirect an approved replacement onto newer text or selection',()=>{
 for(const changed of [field=>{field.value='newer user text';},field=>{field.setSelectionRange(0,0);}]){
  const f=fixture(),field=f.control(),proposal=f.type(field);field.addEventListener('beforeinput',()=>changed(field));assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(f.commands,0);
 }
});

test('unsupported native editing falls back to a precise edit and reports no undo guarantee',()=>{
 const f=fixture({noCommand:true}),field=f.control(),proposal=f.type(field,'keep this line\nghbdtn'),events=[];field.addEventListener('input',event=>events.push(event));
 assert.deepEqual(f.controller.accept(proposal.token),{ok:true,from:'en',to:'ru',undoPreserved:false});assert.equal(field.value,'keep this line\nпривет');assert.equal(field.selectionStart,field.value.length);
 assert.equal(events.length,1);assert.equal(events[0].inputType,'insertReplacementText');assert.equal(events[0].isTrusted,false);
});

test('a native beforeinput cancellation is respected without bypassing it through fallback',()=>{
 const f=fixture({command:({target,fire})=>{fire(target,'beforeinput',{inputType:'insertText'});return false;}}),field=f.control(),proposal=f.type(field);
 field.addEventListener('beforeinput',event=>{if(event.isTrusted)event.preventDefault();});
 assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(field.value,'ghbdtn');assert.equal(field.selectionStart,6);
});

test('failed editing commands cannot move a fallback into another range',()=>{
 const f=fixture({command:({target})=>{target.setSelectionRange(0,0);return false;}}),field=f.control(),proposal=f.type(field);
 assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(field.value,'ghbdtn');
});

test('plain contenteditable retains its host and updates its real selection',()=>{
 const f=fixture(),field=f.editable(),proposal=f.type(field,'ghbdtn vbh');
 assert.equal(proposal.replacement,'привет мир');assert.equal(field.textContent,'ghbdtn vbh');
 assert.equal(f.controller.accept(proposal.token).ok,true);assert.equal(field.textContent,'привет мир');assert.equal(f.doc.activeElement,field);assert.equal(f.selection.anchorOffset,10);assert.equal(f.selection.anchorNode.parentElement,field);
});

test('changed contenteditable node identity and rich markup are excluded',()=>{
 const f=fixture(),field=f.editable(),proposal=f.type(field,'ghbdtn');field.textContent='ghbdtn';field.caret(6);assert.equal(f.controller.accept(proposal.token).ok,false);
 const rich=f.editable();rich.childNodes.push({nodeType:1,tagName:'SPAN'});rich.focus();f.fire(rich,'input',{inputType:'insertText'});assert.equal(f.notices.at(-1),null);
});

test('only the bounded trailing line is proposed and accepted; earlier text stays intact',()=>{
 const f=fixture(),field=f.control(),prefix='unchanged private paragraph\n',proposal=f.type(field,prefix+example);
 assert.equal(proposal.original,example);assert.ok(proposal.original.length<=tools.MAX_PHRASE);assert.equal(f.controller.accept(proposal.token).ok,true);assert.equal(field.value,prefix+converted);
 const huge='g'.repeat(tools.MAX_PHRASE+1);assert.equal(tools.detect(huge),null);
});

test('a chat editor corrects its current plain paragraph and preserves every existing node',()=>{
 const f=fixture(),field=f.editable(''),first=f.paragraph('Earlier private paragraph'),second=f.paragraph(example),oldFirst=first.childNodes[0],edited=second.childNodes[0];f.append(field,first,second);
 const proposal=f.typeSegment(field,edited),events=[];field.addEventListener('input',event=>events.push(event));
 assert.equal(proposal.original,example);assert.equal(proposal.replacement,converted);assert.equal(JSON.stringify(proposal).includes('Earlier'),false);assert.equal(edited.data,example);
 assert.deepEqual(f.controller.accept(proposal.token),{ok:true,from:'en',to:'ru',undoPreserved:true});
 assert.equal(field.childNodes[0],first);assert.equal(field.childNodes[1],second);assert.equal(first.childNodes[0],oldFirst);assert.equal(second.childNodes[0],edited);assert.equal(first.textContent,'Earlier private paragraph');assert.equal(second.textContent,converted);assert.equal(f.doc.activeElement,field);assert.equal(events.length,1);
 assert.equal(f.selection.anchorNode,edited);assert.equal(f.selection.anchorOffset,converted.length);f.undo();assert.equal(edited.data,example);assert.equal(first.childNodes[0],oldFirst);assert.equal(second.childNodes[0],edited);
});

test('native paragraph replacement can replace only the edited text slot while preserving native undo',()=>{
 const f=fixture({replaceEditedNode:true}),host=f.editable(''),first=f.paragraph('Earlier paragraph stays.'),second=f.paragraph(example),oldFirst=first.childNodes[0],oldEdited=second.childNodes[0];f.append(host,first,second);
 const proposal=f.typeSegment(host,oldEdited),events=[];host.addEventListener('input',event=>events.push(event));
 assert.deepEqual(f.controller.accept(proposal.token),{ok:true,from:'en',to:'ru',undoPreserved:true});
 const replacement=second.childNodes[0];assert.notEqual(replacement,oldEdited);assert.equal(oldEdited.isConnected,false);assert.equal(oldEdited.data,example);assert.equal(replacement.data,converted);
 assert.equal(host.childNodes[0],first);assert.equal(host.childNodes[1],second);assert.equal(first.childNodes[0],oldFirst);assert.equal(oldFirst.data,'Earlier paragraph stays.');assert.equal(f.selection.anchorNode,replacement);assert.equal(events.length,1);
 f.undo();assert.equal(second.childNodes[0],oldEdited);assert.equal(oldEdited.data,example);assert.equal(first.childNodes[0],oldFirst);assert.equal(f.selection.anchorNode,oldEdited);
});

test('adding or removing the browser reading-tone marker after typing preserves a valid paragraph proposal',()=>{
 for(const remove of [false,true]){
  const f=fixture({replaceEditedNode:true}),host=f.editable(''),p=f.paragraph(example,'P',remove?{'data-mouse-reading-tone':'black'}:{});f.append(host,p);const proposal=f.typeSegment(host,p.childNodes[0]);
  if(remove)p.removeAttribute('data-mouse-reading-tone');else p.setAttribute('data-mouse-reading-tone','black');
  f.mutation(host,[{type:'attributes',target:p,attributeName:'data-mouse-reading-tone',attributeNamespace:null}]);
  assert.equal(f.notices.at(-1).token,proposal.token);assert.deepEqual(f.controller.accept(proposal.token),{ok:true,from:'en',to:'ru',undoPreserved:true});assert.equal(p.textContent,converted);f.undo();assert.equal(p.textContent,example);
 }
});

test('reading-tone mutation records cannot hide author attributes, style, child or text mutations',()=>{
 for(const record of [
  {type:'attributes',attributeName:'style'},
  {type:'attributes',attributeName:'class'},
  {type:'attributes',attributeName:'data-editor-state'},
  {type:'attributes',attributeName:'data-mouse-reading-tone',attributeNamespace:'urn:author'},
  {type:'characterData',attributeName:'data-mouse-reading-tone'},
  {type:'childList',attributeName:'data-mouse-reading-tone'},
 ]){
  const f=fixture(),host=f.editable(''),p=f.paragraph(example);f.append(host,p);const proposal=f.typeSegment(host,p.childNodes[0]);p.setAttribute('data-mouse-reading-tone','black');
  p.setAttribute('data-owner-change','changed');f.mutation(host,[{type:'attributes',target:p,attributeName:'data-mouse-reading-tone',attributeNamespace:null},{target:p,...record}]);
  assert.equal(f.notices.at(-1).token,proposal.token);assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(p.textContent,example);assert.equal(f.commands,0);
 }
});

test('post-command selection uses the verified live text slot and preserves text outside the accepted segment',()=>{
 const f=fixture({replaceEditedNode:true,silentCommand:true}),host=f.editable(''),p=f.paragraph('Private prefix\n'+example),old=p.childNodes[0];f.append(host,p);const proposal=f.typeSegment(host,old),events=[];host.addEventListener('input',event=>events.push(event));
 assert.equal(proposal.original,example);assert.deepEqual(f.controller.accept(proposal.token),{ok:true,from:'en',to:'ru',undoPreserved:true});assert.equal(p.textContent,'Private prefix\n'+converted);assert.notEqual(p.childNodes[0],old);assert.equal(f.selection.anchorNode,p.childNodes[0]);assert.equal(f.selection.anchorOffset,p.textContent.length);assert.equal(events.length,1);assert.equal(events[0].isTrusted,false);
});

test('native edited-slot replacement cannot excuse changed earlier nodes, wrappers, attributes or topology',()=>{
 const changes=[
  (f,host,first)=>{f.append(first,'Earlier paragraph stays.');},
  (f,host,first)=>{first.childNodes[0].data='Changed earlier text';},
  (f,host,first,p)=>{const replacement=f.paragraph('');f.append(replacement,p.childNodes[0]);f.append(host,first,replacement);},
  (f,host,first,p)=>{p.setAttribute('class','changed-wrapper');},
  (f,host,first,p)=>{p.setAttribute('style','color:red');},
  (f,host,first,p)=>{p.setAttribute('data-editor-state','changed');},
  (f,host,first,p)=>{first.setAttribute('title','changed');},
  (f,host,first,p)=>{f.append(host,p,first);},
  (f,host,first,p)=>{p.childNodes[0].data=converted+'unapproved';},
  (f,host,first,p)=>{f.append(p,converted.slice(0,10),converted.slice(10));},
  (f,host,first,p)=>{const rich=f.paragraph(converted,'SPAN');f.append(p,rich);},
  (f,host,first,p)=>{p.childNodes[0].ownerDocument={};},
 ];
 for(const change of changes){
  let first,p;const f=fixture({replaceEditedNode:true,afterCommand:({target})=>change(f,target,first,p)}),host=f.editable('');first=f.paragraph('Earlier paragraph stays.');p=f.paragraph(example);f.append(host,first,p);const proposal=f.typeSegment(host,p.childNodes[0]);
  assert.deepEqual(f.controller.accept(proposal.token),{ok:false,reason:'editor-changed'});assert.equal(f.commands,1);assert.equal(f.controller.accept(proposal.token).ok,false);
 }
});

test('nested plain DIV/P wrappers and BR line breaks are retained without flattening text',()=>{
 const f=fixture(),field=f.editable(''),outer=f.paragraph('','DIV'),paragraph=f.paragraph(''),br=f.append(f.paragraph('','BR'));
 f.append(paragraph,'Earlier line',br,'ghbdtn');f.append(outer,paragraph);f.append(field,outer);const previous=paragraph.childNodes[0],edited=paragraph.childNodes[2],proposal=f.typeSegment(field,edited);
 assert.equal(proposal.original,'ghbdtn');assert.equal(f.controller.accept(proposal.token).ok,true);assert.equal(edited.data,'привет');assert.equal(previous.data,'Earlier line');assert.equal(paragraph.childNodes[1],br);assert.equal(paragraph.childNodes[2],edited);assert.equal(field.childNodes[0],outer);assert.equal(outer.childNodes[0],paragraph);
});

test('paragraph-boundary caret representation resolves only its adjacent text node',()=>{
 const f=fixture(),field=f.editable(''),paragraph=f.paragraph('ghbdtn'),br=f.append(f.paragraph('','BR'));f.append(paragraph,paragraph.childNodes[0],br);f.append(field,paragraph);field.focus();f.caret(paragraph,1);f.fire(field,'input',{inputType:'insertText'});
 const proposal=f.notices.at(-1);assert.equal(proposal.original,'ghbdtn');assert.equal(f.controller.accept(proposal.token).ok,true);assert.equal(paragraph.childNodes[0].data,'привет');assert.equal(paragraph.childNodes[1],br);
 const other=fixture(),host=other.editable(''),p=other.paragraph('ghbdtn'),line=other.append(other.paragraph('','BR'));other.append(p,p.childNodes[0],line);other.append(host,p);host.focus();other.caret(p,2);other.fire(host,'input',{inputType:'insertText'});assert.equal(other.notices.length,0,'A caret after BR cannot reach back across the line break');
});

test('replaced paragraphs, text nodes and wrapper state invalidate a chat proposal',()=>{
 for(const mutate of [
  (f,host,p,node)=>{f.append(host,f.paragraph('ghbdtn'));f.caret(host.childNodes[0].childNodes[0],6);},
  (f,host,p,node)=>{f.append(p,'ghbdtn');f.caret(p.childNodes[0],6);},
  (f,host,p,node)=>{p.setAttribute('contenteditable','false');},
  (f,host,p,node)=>{p.setAttribute('class','different-wrapper');},
  (f,host,p,node)=>{p.setAttribute('style','font-weight:bold');},
  (f,host,p,node)=>{p.setAttribute('role','code');},
  (f,host,p,node)=>{node.isConnected=false;},
 ]){
  const f=fixture(),host=f.editable(''),p=f.paragraph('ghbdtn'),node=p.childNodes[0];f.append(host,p);const proposal=f.typeSegment(host,node);mutate(f,host,p,node);assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(f.commands,0);
 }
});

test('earlier paragraph content or topology changes cancel acceptance even outside the proposed text',()=>{
 for(const mutate of [(f,host,first)=>{first.childNodes[0].data='Changed earlier paragraph';},(f,host,first)=>{f.append(first,first.childNodes[0],f.append(f.paragraph('','BR')));},(f,host,first)=>{f.append(host,host.childNodes[1],first);}]){
  const f=fixture(),host=f.editable(''),first=f.paragraph('Earlier paragraph'),second=f.paragraph('ghbdtn');f.append(host,first,second);const proposal=f.typeSegment(host,second.childNodes[0]);mutate(f,host,first);assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(second.textContent,'ghbdtn');assert.equal(f.commands,0);
 }
});

test('rich child tags, embeds and nested editable islands remain excluded',()=>{
 for(const tag of ['SPAN','STRONG','B','I','A','CODE','PRE','SCRIPT','STYLE','IMG','IFRAME','BUTTON','SVG']){
  const f=fixture(),host=f.editable(''),plain=f.paragraph('ghbdtn'),rich=f.paragraph('rich',tag);f.append(host,rich,plain);f.typeSegment(host,plain.childNodes[0]);assert.equal(f.notices.length,0,tag);
 }
 for(const attrs of [{contenteditable:'false'},{contenteditable:'true'},{inert:''},{hidden:''},{'aria-disabled':'true'},{'data-input-correction':'off'}]){
  const f=fixture(),host=f.editable(''),p=f.paragraph('ghbdtn','P',attrs);f.append(host,p);f.typeSegment(host,p.childNodes[0]);assert.equal(f.notices.length,0,JSON.stringify(attrs));
 }
});

test('cross-node and cross-paragraph selections never become a larger replacement',()=>{
 const f=fixture(),host=f.editable(''),first=f.paragraph('ghbdtn'),second=f.paragraph('ghbdtn');f.append(host,first,second);const proposal=f.typeSegment(host,second.childNodes[0]);
 const range=f.doc.createRange();range.setStart(first.childNodes[0],0);range.setEnd(second.childNodes[0],6);f.selection.removeAllRanges();f.selection.addRange(range);
 assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(f.commands,0);f.fire(host,'input',{inputType:'insertText'});assert.equal(f.notices.at(-1),null);
});

test('plain paragraph fallback mutates only the existing text node and reports its undo limitation',()=>{
 const f=fixture({noCommand:true}),host=f.editable(''),first=f.paragraph('Keep this paragraph'),p=f.paragraph('ghbdtn'),node=p.childNodes[0];f.append(host,first,p);const proposal=f.typeSegment(host,node);
 assert.deepEqual(f.controller.accept(proposal.token),{ok:true,from:'en',to:'ru',undoPreserved:false});assert.equal(p.childNodes[0],node);assert.equal(node.data,'привет');assert.equal(first.textContent,'Keep this paragraph');assert.equal(f.selection.anchorNode,node);assert.equal(f.selection.anchorOffset,6);
});

test('beforeinput cannot reparent a paragraph or redirect fallback into an earlier one',()=>{
 const f=fixture(),host=f.editable(''),first=f.paragraph('Unchanged'),p=f.paragraph('ghbdtn'),node=p.childNodes[0];f.append(host,first,p);const proposal=f.typeSegment(host,node);host.addEventListener('beforeinput',()=>f.append(host,p,first));assert.equal(f.controller.accept(proposal.token).ok,false);assert.equal(f.commands,0);assert.equal(node.data,'ghbdtn');
 const changed=fixture({command:({selection})=>{selection.anchorNode=earlier.childNodes[0];selection.focusNode=earlier.childNodes[0];selection.anchorOffset=0;selection.focusOffset=6;return false;}}),other=changed.editable(''),earlier=changed.paragraph('Earlier text'),current=changed.paragraph('ghbdtn');changed.append(other,earlier,current);const next=changed.typeSegment(other,current.childNodes[0]);assert.equal(changed.controller.accept(next.token).ok,false);assert.equal(earlier.textContent,'Earlier text');assert.equal(current.textContent,'ghbdtn');
});

test('synthetic/IME input and incomplete words split across text nodes do not offer paragraph corrections',()=>{
 for(const props of [{isTrusted:false},{isComposing:true}]){const f=fixture(),host=f.editable(''),p=f.paragraph('ghbdtn');f.append(host,p);f.typeSegment(host,p.childNodes[0],'ghbdtn',props);assert.equal(f.notices.length,0);}
 for(const position of ['before','after']){const f=fixture(),host=f.editable(''),p=f.paragraph('');f.append(p,...(position==='before'?['aa','ghbdtn']:['ghbdtn','aa']));f.append(host,p);f.typeSegment(host,p.childNodes[position==='before'?1:0]);assert.equal(f.notices.length,0,position);}
});

test('plain editor traversal and retained text are bounded',()=>{
 const f=fixture(),host=f.editable(''),p=f.paragraph('ghbdtn');f.append(host,...Array.from({length:513},()=>f.paragraph('')),p);f.typeSegment(host,p.childNodes[0]);assert.equal(f.notices.length,0);
 const g=fixture(),other=g.editable(''),earlier=g.paragraph('x'.repeat(16384)),current=g.paragraph('ghbdtn');g.append(other,earlier,current);g.typeSegment(other,current.childNodes[0]);assert.equal(g.notices.length,0);
});


test('a visible layout suggestion persists through typing and updates without a hidden intermediate state',()=>{
 const f=fixture(),field=f.control(),first=f.type(field);f.fire(field,'beforeinput',{inputType:'insertText',data:' '});assert.equal(f.notices.at(-1).token,first.token);
 for(const text of ['ghbdtn ','ghbdtn v','ghbdtn vb','ghbdtn vbh'])f.type(field,text);
 assert.equal(f.notices.some(value=>value===null),false);assert.equal(f.notices.at(-1).replacement,'привет мир');assert.equal(f.controller.accept(first.token).ok,false);assert.equal(f.commands,0);
 assert.equal(f.controller.accept(f.notices.at(-1).token).ok,true);assert.equal(field.value,'привет мир');f.undo();assert.equal(field.value,'ghbdtn vbh');
});
function appendTrustedCharacter(f,field,character,observedValue){
 f.fire(field,'keydown',{key:character});f.fire(field,'beforeinput',{inputType:'insertText',data:character});
 if(field.tagName==='DIV'){
  const node=f.selection.anchorNode,offset=f.selection.anchorOffset;assert.equal(f.selection.focusNode,node);assert.equal(f.selection.focusOffset,offset);
  if(observedValue===undefined)node.replaceData(offset,0,character);else node.data=observedValue;f.caret(node,offset+character.length);
 }else{const offset=field.selectionStart;assert.equal(field.selectionEnd,offset);field.value=observedValue===undefined?field.value.slice(0,offset)+character+field.value.slice(offset):observedValue;field.setSelectionRange(offset+character.length,offset+character.length);}
 f.fire(field,'input',{inputType:'insertText',data:character});
}
function anchoredParagraph(){
 const f=fixture({anchored:true}),host=f.editable(''),earlier=f.paragraph('Keep this paragraph'),current=f.paragraph('ghbdtn');f.append(host,earlier,current);f.typeSegment(host,current.childNodes[0]);f.frame();
 return{f,host,earlier,current,first:f.notices.at(-1)};
}
function replaceCurrentText(f,current,text=current.textContent){
 const previous=current.childNodes[0],replacement=f.textNode(text,current);current.childNodes[0]=replacement;previous.parentElement=null;previous.isConnected=false;f.caret(replacement,text.length);
 f.mutation(current.parentElement,[{type:'childList',target:current,addedNodes:[replacement],removedNodes:[previous]}]);return replacement;
}
test('Mac anchored suggestions stay visible through every real append event and authorize only the fresh partial snapshot',()=>{
 for(const kind of ['input','paragraph']){
  const context=kind==='paragraph'?anchoredParagraph():{f:fixture({anchored:true})},f=context.f,field=context.host||f.control();
  if(kind==='input'){f.type(field);f.frame();}
  const first=f.notices.at(-1);assert.equal(first.original,'ghbdtn');let previous=first,typed='ghbdtn';
  for(const character of ' vbh'){
   appendTrustedCharacter(f,field,character);typed+=character;assert.equal(f.notices.at(-1)?.token,previous.token,'typing keeps the current presentation until its frame');f.frame();
   const fresh=f.notices.at(-1);assert.ok(fresh,`${kind}: no hidden proposal at ${JSON.stringify(typed)}`);assert.equal(fresh.original,typed);assert.equal(fresh.replacement,tools.convert(typed,'en','ru'));assert.notEqual(fresh.token,previous.token);
   assert.deepEqual(f.controller.accept(previous.token),{ok:false,reason:'stale'});assert.equal(f.commands,0);assert.equal(kind==='input'?field.value:context.current.textContent,typed);previous=fresh;
  }
  assert.equal(f.notices.some(value=>value===null),false);assert.equal(f.controller.accept(first.token).ok,false);assert.equal(f.controller.accept(previous.token).ok,true);
  assert.equal(kind==='input'?field.value:context.current.textContent,'привет мир');if(context.earlier)assert.equal(context.earlier.textContent,'Keep this paragraph');f.undo();assert.equal(kind==='input'?field.value:context.current.textContent,'ghbdtn vbh');f.controller.dispose();
 }
});
test('Mac stopping on a partially typed continuation applies that fresh partial text with native undo',()=>{
 const {f,host,current,first}=anchoredParagraph();for(const character of ' v'){appendTrustedCharacter(f,host,character);f.frame();}
 const fresh=f.notices.at(-1);assert.ok(fresh);assert.equal(fresh.original,'ghbdtn v');assert.equal(fresh.replacement,'привет м');assert.notEqual(fresh.token,first.token);assert.equal(f.controller.accept(first.token).ok,false);assert.equal(f.commands,0);
 assert.equal(f.controller.accept(fresh.token).ok,true);assert.equal(current.textContent,'привет м');f.undo();assert.equal(current.textContent,'ghbdtn v');f.controller.dispose();
});
test('Mac continued typing stays visible when an unfinished word temporarily matches an English word',()=>{
 for(const [suffix,translated]of [[' heccrbq','привет русский'],[' he;','привет руж']]){
  const {f,host,current,earlier,first}=anchoredParagraph();let typed='ghbdtn',previous=first;
  for(const character of suffix){
   appendTrustedCharacter(f,host,character);typed+=character;f.frame();const fresh=f.notices.at(-1);
   assert.ok(fresh,`no hidden proposal at ${JSON.stringify(typed)}`);assert.equal(fresh.original,typed);assert.equal(fresh.replacement,tools.convert(typed,'en','ru'));assert.notEqual(fresh.token,previous.token);assert.deepEqual(f.controller.accept(previous.token),{ok:false,reason:'stale'});assert.equal(f.commands,0);previous=fresh;
  }
  assert.equal(f.notices.some(value=>value===null),false);assert.equal(previous.replacement,translated);assert.equal(f.controller.accept(previous.token).ok,true);assert.equal(current.textContent,translated);assert.equal(earlier.textContent,'Keep this paragraph');f.undo();assert.equal(current.textContent,'ghbdtn'+suffix);f.controller.dispose();
 }
});
test('Mac editable continuation retains the observed trailing NBSP then authorizes its exact trusted append normalization',()=>{
 const {f,host,current,earlier,first}=anchoredParagraph();
 // Chromium151 records input.data=' ' but retains a trailing NBSP in normal
 // contenteditable, then changes that one NBSP to ASCII while appending 'v'.
 appendTrustedCharacter(f,host,' ','ghbdtn\u00a0');f.frame();const space=f.notices.at(-1);assert.ok(space);assert.equal(space.original,'ghbdtn\u00a0');assert.equal(space.replacement,'привет\u00a0');assert.notEqual(space.token,first.token);
 appendTrustedCharacter(f,host,'v','ghbdtn v');f.frame();const fresh=f.notices.at(-1);assert.ok(fresh);assert.equal(fresh.original,'ghbdtn v');assert.equal(fresh.replacement,'привет м');assert.notEqual(fresh.token,space.token);assert.equal(f.notices.some(value=>value===null),false);
 assert.deepEqual(f.controller.accept(space.token),{ok:false,reason:'stale'});assert.equal(f.commands,0);assert.equal(current.textContent,'ghbdtn v');assert.equal(f.controller.accept(fresh.token).ok,true);assert.equal(current.textContent,'привет м');assert.equal(earlier.textContent,'Keep this paragraph');f.undo();assert.equal(current.textContent,'ghbdtn v');f.controller.dispose();
});
test('Mac observed space normalization cannot rewrite other prefixes, earlier spaces or ordinary controls',()=>{
 for(const [kind,before,after]of [['prefix','ghbdtn\u00a0','Ghbdtn v'],['earlier-space','ghbdtn\u00a0vbh\u00a0','ghbdtn vbh v'],['reverse','ghbdtn ','ghbdtn\u00a0v'],['control','ghbdtn\u00a0','ghbdtn v']]){
  const context=kind==='control'?{f:fixture({anchored:true})}:anchoredParagraph(),f=context.f,field=context.host||f.control('');
  if(kind==='control')f.type(field,before);else f.typeSegment(field,context.current.childNodes[0],before);f.frame();const first=f.notices.at(-1);assert.ok(first,kind);
  appendTrustedCharacter(f,field,'v',after);f.frame();f.frame();assert.equal(f.notices.at(-1),null,kind);assert.equal(f.controller.accept(first.token).ok,false);assert.equal(f.commands,0);assert.equal(context.current?.textContent??field.value,after);f.controller.dispose();
 }
});
test('Mac late same-host text-node reconciliation preserves presentation and replaces snapshot authority',()=>{
 const {f,host,earlier,current,first}=anchoredParagraph(),replacement=replaceCurrentText(f,current);assert.equal(f.notices.at(-1)?.token,first.token);
 f.frame();f.frame();const fresh=f.notices.at(-1);assert.ok(fresh);assert.equal(f.notices.some(value=>value===null),false);assert.notEqual(fresh.token,first.token);assert.equal(fresh.original,'ghbdtn');assert.equal(fresh.replacement,'привет');
 assert.deepEqual(f.controller.accept(first.token),{ok:false,reason:'stale'});assert.equal(f.commands,0);assert.equal(f.doc.activeElement,host);assert.equal(f.controller.accept(fresh.token).ok,true);assert.equal(replacement.data,'привет');assert.equal(earlier.textContent,'Keep this paragraph');f.undo();assert.equal(replacement.data,'ghbdtn');f.controller.dispose();
});
test('Mac typing and reconciliation invalidate old Apply authority before their settling frame',()=>{
 for(const change of ['append','reconcile']){
  const {f,host,current,first}=anchoredParagraph();if(change==='append')appendTrustedCharacter(f,host,' ');else replaceCurrentText(f,current);
  const text=current.textContent;assert.deepEqual(f.controller.accept(first.token),{ok:false,reason:'stale'});assert.equal(f.commands,0);assert.equal(current.textContent,text);
  f.frame();f.frame();assert.equal(f.notices.at(-1),null,'a rejected stale Apply must not reopen via a queued frame');assert.equal(current.textContent,text);f.controller.dispose();
 }
});
test('Mac late reconciliation cannot authorize text, caret, wrapper, earlier paragraph or owner changes',()=>{
 for(const change of ['text','caret','wrapper','earlier','owner']){
  const {f,host,earlier,current,first}=anchoredParagraph();
  if(change==='text')replaceCurrentText(f,current,'ghbdtn v');else{
   replaceCurrentText(f,current);
   if(change==='caret')f.caret(current.childNodes[0],2);
   if(change==='wrapper')current.setAttribute('data-editor-state','changed');
   if(change==='earlier')earlier.childNodes[0].data='Different earlier paragraph';
   if(change==='owner'){const other=f.control('Other');other.focus();f.fire(other,'focusin');}
   f.mutation(host,[{type:'childList',target:current}]);
  }
  f.frame();f.frame();assert.equal(f.notices.at(-1),null,change);assert.deepEqual(f.controller.accept(first.token),{ok:false,reason:'stale'},change);assert.equal(f.commands,0,change);f.controller.dispose();
 }
});
test('Mac continuation keeps hard source-language and unsafe-text exclusions',()=>{
 for(const suffix of [' hello ',' hello!',' привет','@example.org',' => 1']){
  const {f,host,current,first}=anchoredParagraph();for(const character of suffix)appendTrustedCharacter(f,host,character);f.frame();f.frame();
  assert.equal(f.notices.at(-1),null,suffix);assert.equal(current.textContent,'ghbdtn'+suffix);assert.equal(f.controller.accept(first.token).ok,false);assert.equal(f.commands,0);f.controller.dispose();
 }
 assert.equal(tools.detect('ghbdtn hello'),null);
 for(const text of ['hello','hello world','ghbdtn hello']){const f=fixture({anchored:true}),field=f.control('');f.type(field,text);f.frame();assert.equal(f.notices.length,0,text);assert.equal(field.value,text);assert.equal(f.commands,0);f.controller.dispose();}
});
test('closing a suggestion suppresses the current draft until it is cleared',()=>{
 const f=fixture(),field=f.control(),first=f.type(field);f.controller.reject(first.token);const count=f.notices.length;f.type(field,'ghbdtn vbh');assert.equal(f.notices.length,count);
 f.type(field,'');f.type(field,'ghbdtn');assert.equal(f.notices.at(-1).replacement,'привет');
});
test('Mac field proposals settle after trusted input and follow only that field geometry',()=>{
 const f=fixture({anchored:true}),field=f.control();f.type(field);assert.equal(f.notices.length,0);f.frame();const offer=f.notices.at(-1);assert.equal(offer.replacement,'привет');assert.deepEqual(offer.anchor,{x:80,y:250,width:400,height:50,viewportWidth:800,viewportHeight:600,offsetX:0,offsetY:0,scale:1});
 field.rect={left:80,top:190,right:480,bottom:240};f.fire(f.doc,'scroll');assert.equal(f.geometries.at(-1).token,offer.token);assert.equal(f.geometries.at(-1).anchor.y,190);assert.equal(field.value,'ghbdtn');
 field.rect={left:80,top:-100,right:480,bottom:-50};f.frame();assert.equal(f.notices.at(-1),null);assert.equal(f.controller.accept(offer.token).ok,false);
});
test('Mac rejection suppresses the same text while a new word can offer without clearing the draft',()=>{
 const f=fixture({anchored:true}),field=f.control();f.type(field);f.frame();f.controller.reject(f.notices.at(-1).token);const count=f.notices.length;
 for(const text of ['ghbdtn','ghbdtn  ']){f.type(field,text);f.frame();assert.equal(f.notices.length,count);}
 f.type(field,'ghbdtn vbh');f.frame();assert.equal(f.notices.at(-1).replacement,'привет мир');assert.equal(field.value,'ghbdtn vbh');assert.equal(f.commands,0);
 assert.equal(f.controller.accept(f.notices.at(-1).token).ok,true);assert.equal(field.value,'привет мир');
});
test('Mac late input/geometry/cancel cannot move consent to a different field or newer token',()=>{
 const f=fixture({anchored:true}),field=f.control(),other=f.control('second');f.type(field);other.focus();f.fire(other,'focusin');f.frame();assert.equal(f.notices.length,0);
 f.type(field);f.frame();const first=f.notices.at(-1);f.type(field,'ghbdtn vbh');f.frame();const next=f.notices.at(-1);assert.notEqual(first.token,next.token);assert.equal(f.controller.cancel(first.token).ok,false);assert.equal(f.controller.accept(next.token).ok,true);
 f.type(field,'ghbdtn');f.frame();const third=f.notices.at(-1);other.focus();f.fire(other,'focusin');assert.equal(f.notices.at(-1),null);assert.equal(f.controller.accept(third.token).ok,false);assert.equal(other.value,'second');
});
test('Mac keeps the original DOM field for overlay focus but still rejects passwords, IME and synthetic input',()=>{
 const f=fixture({anchored:true}),field=f.control();f.type(field);f.frame();const offer=f.notices.at(-1);f.fire(field,'focusout',{relatedTarget:null});f.frame();assert.equal(f.controller.accept(offer.token).ok,true);
 for(const [attrs,props]of [[{type:'password'},{}],[{}, {isTrusted:false}],[{}, {isComposing:true}]]){const g=fixture({anchored:true}),input=g.control('ghbdtn',attrs);g.type(input,'ghbdtn',props);g.frame();assert.equal(g.notices.length,0);}
});


test('capture focus lease preserves a field suggestion but never authorizes changed text',()=>{
 for(const mutate of [false,true]){
  let held=false;const f=fixture({anchored:true,suspended:()=>held}),field=f.control(example),editor=f.control('');
  f.type(field,example);f.frame();const proposal=f.notices.at(-1);assert.ok(proposal?.token);
  held=true;editor.focus();f.fire(field,'focusout',{relatedTarget:editor});f.fire(editor,'focusin');f.fire(editor,'keydown',{key:'Escape'});f.fire(f.doc,'selectionchange');
  assert.equal(f.notices.at(-1),proposal,'Editor focus and Escape do not hide the source suggestion');
  if(mutate){field.value+='changed';field.setSelectionRange(field.value.length,field.value.length);f.fire(f.doc,'selectionchange');}
  field.focus();f.fire(field,'focusin');held=false;
  const result=f.controller.accept(proposal.token);assert.equal(result.ok,!mutate);assert.equal(f.commands,mutate?0:1);
  if(mutate)assert.equal(field.value,example+'changed');else assert.equal(field.value,converted);
 }
});

test('Mac layout prompt covers typed Russian in Latin keys and a mixed chat suffix',()=>{
 const text='z yf cfvjv ltkt yt gjyzk rjulf ns e;t';
 assert.equal(tools.detect(text).replacement,'я на самом деле не понял когда ты уже');
 for(const prefix of ['','Пишу по-русски: ']){
  const f=fixture({anchored:true}),field=f.control(prefix);
  f.type(field);f.frame();
  for(const c of text){appendTrustedCharacter(f,field,c);f.frame();}
  const p=f.notices.at(-1);
  assert.equal(p?.replacement,'я на самом деле не понял когда ты уже');
  assert.equal(field.value,prefix+text);
  assert.equal(f.controller.accept(p.token).ok,true);
  assert.equal(field.value,prefix+p.replacement);
 }
});
test('Mac warns on several scrambled words even without dictionary hits',()=>{
 const f=fixture({anchored:true}),field=f.control('dsjfkjsef sgjkdjkg gjdjdfgs hrkytjptyl');
 f.type(field);f.frame();assert.equal(f.notices.at(-1)?.original,field.value);
});
test('Caps Lock punctuation and incidental English fragments in a Russian message',()=>{
 const c=require('./mouse/input-correction.js');
 const line="B 'NJ X\\ PF RJCFZ [ETNF CDBN GJ CTHTLBYT R NJVE ;T B YT HF,JNFTN TO\\ YT GHTLKFUFTN GTHDJL";
 const got=c.detect(line);
 require('node:assert/strict').ok(got?.replacement.endsWith('НЕ ПРЕДЛАГАЕТ ПЕРВОД'));
 require('node:assert/strict').equal(c.detect('PLEASE SEND THIS TO THE OFFICE'),null);
});


test('offer layout conversion on long mixed-confidence phrases without replacing automatically',()=>{
 for(const line of ["vfkj njuj xnj yt rjgbhetncz b yt dcnfdkztncz nfr to\\ b gthtvtotybt yt hf,jnftn yjhvfkmyj rfr b nj xnj z ctqxfc gbie f vyt lf;t yt ghtlkj;bkf aeyrwbz ntrcn gthtdtcnb n s 'nj nfr b yt gjxbybkk f z ghjcbk nt,z vyjuj hfp", "lfkmot 'nj nj xnj z ghjcbk nt,z cltkfnm yjhvfkmysq vfktymrbq cdbnx nen rfr yf dth[e f yt 'njn rhbdjq", "jsnfkjf ejfnkj ewkfjn ejkfg bergf irhfg"]){
  const f=fixture({anchored:true}),field=f.control(line);f.type(field);f.frame();
  assert.equal(field.value,line);assert.equal(f.notices.at(-1)?.replacement,tools.convert(line,'en','ru'));
  assert.ok(f.controller.accept(f.notices.at(-1).token).ok);assert.equal(field.value,tools.convert(line,'en','ru'));
 }
});
test('recognizes the short chat sample and a complete longer message',()=>{
 for(const line of ['djn ;t [etnf nj rfrfz yfxfkfcm. ',",hj djn z nt,t gbie ntcn d k.,jv xfnt vbuftn ajhvf gthtdjlf yj nen ;t bcxtpftn z t\\ yt vjue ghbvtybnm"]){
  const f=fixture({anchored:true}),host=f.editable(''),p=f.paragraph(line);f.append(host,p);f.typeSegment(host,p.childNodes[0]);f.frame();
  assert.equal(f.notices.at(-1)?.original,line);f.controller.dispose()
 }
});
test('duplicate framework input does not hide an unchanged chat suggestion',()=>{
 const {f,host,first}=anchoredParagraph();
 f.fire(host,'input',{isTrusted:false,inputType:'insertText'});f.frame();f.frame();
 assert.equal(f.notices.at(-1)?.original,first.original);f.controller.dispose()
});

test('synthetic input cannot reuse a chat suggestion after the text changed',()=>{
 const {f,host,current,first}=anchoredParagraph();
 current.childNodes[0].data='different';f.fire(host,'input',{isTrusted:false,inputType:'insertText'});f.frame();
 assert.equal(f.notices.at(-1),null);assert.equal(f.controller.accept(first.token).ok,false);f.controller.dispose()
});

test('Mac caret moves between equivalent paragraph and text boundaries without dismissing the proposal',()=>{
 const {f,current,first}=anchoredParagraph();
 f.caret(current,1);f.frame();f.frame();
 const fresh=f.notices.at(-1);assert.ok(fresh);assert.notEqual(first.token,fresh.token);
 assert.equal(f.notices.includes(null),false);
 assert.equal(f.controller.accept(first.token).ok,false);
 f.caret(current.childNodes[0],6);f.frame();f.frame();
 assert.equal(f.notices.at(-1)?.replacement,'привет');
 f.controller.dispose();
});
test('Mac keeps both sides of the dash in a chat correction',()=>{
 for(const space of [' ','\u00a0']){
  const line='ghbdtn vbh - yt vtyztn rjnjhsq hfp'+space;
  const f=fixture({anchored:true}),host=f.editable(''),p=f.paragraph(line);
  f.append(host,p);f.typeSegment(host,p.childNodes[0]);f.frame();
  const offer=f.notices.at(-1);
  assert.equal(offer?.original,line);
  assert.equal(offer.replacement,'привет мир - не меняет который раз'+space);
  assert.ok(f.controller.accept(offer.token).ok);
  assert.equal(p.childNodes[0].data,offer.replacement);
  f.controller.dispose();
 }
});

test('Mac ProseMirror focus class round trip during Apply keeps the exact field and text',()=>{
 const f=fixture({anchored:true}),host=f.editable(''),p=f.paragraph("z yt gjybvf. gjxtve yt hf,jnftn? ");
 host.setAttribute('class','tiptap ProseMirror ProseMirror-focused');
 f.append(host,p);
 f.typeSegment(host,p.childNodes[0]);f.frame();const proposal=f.notices.at(-1);
 for(const value of ['tiptap ProseMirror','tiptap ProseMirror ProseMirror-focused']){
  host.setAttribute('class',value);
  f.mutation(host,[{type:'attributes',target:host,attributeName:'class'}]);
 }
 assert.equal(f.controller.accept(proposal.token).ok,true);
 assert.equal(p.textContent.trim(),'я не понимаю почему не работает,');
});

test('Mac first Apply keeps native trailing spaces and caret in the chat paragraph',()=>{
 for(const suffix of ['', ' ', '\u00a0', ' \u00a0']){
  const text='rjhjxt z yt gjybvf.'+suffix;
  const f=fixture({anchored:true,replaceEditedNode:true}),host=f.editable(''),p=f.paragraph(text);
  f.append(host,p);f.typeSegment(host,p.childNodes[0]);f.frame();
  const offer=f.notices.at(-1);
  assert.equal(offer.replacement,'короче я не понимаю'+suffix);
  assert.ok(f.controller.accept(f.controller.prepareChoice(offer.token)).ok);
  assert.equal(p.textContent,'короче я не понимаю'+suffix);
  assert.equal(f.selection.anchorOffset,p.textContent.length);assert.equal(f.commands,1);
  f.undo();assert.equal(p.textContent,text);
 }
});
test('Mac click during equivalent redraw binds once to the new node and never to edited text',()=>{
 for(const changed of [false,true]){
  const {f,current,first}=anchoredParagraph();
  replaceCurrentText(f,current,changed?'ghbdtn v':'ghbdtn');
  const token=f.controller.prepareChoice(first.token);
  if(changed){assert.equal(token,null);assert.equal(f.commands,0);continue}
  assert.ok(token&&token!==first.token);assert.equal(f.controller.accept(first.token).ok,false);
  assert.equal(f.controller.accept(token).ok,true);assert.equal(current.textContent,'привет');assert.equal(f.commands,1);
 }
});

test('Mac Apply survives one equivalent redraw after pointer release, once only',()=>{
 for(const changed of [true,false]){
  const {f,current,first}=anchoredParagraph();
  const token=f.controller.prepareChoice(first.token);
  replaceCurrentText(f,current,changed?'ghbdta':'ghbdtn');
  const result=f.controller.accept(token);
  assert.equal(result.ok,!changed);
  assert.equal(current.textContent,changed?'ghbdta':'привет');
  assert.equal(f.controller.accept(token).ok,false);
  assert.equal(f.commands,changed?0:1);
 }
});
test('Capture type filters apply before pagination and select-all',()=>{
 const archive=Object.create(require('./mouse-capture-archive.cjs').CaptureArchive.prototype);
 archive.items=Array.from({length:240},(_,i)=>({id:crypto.randomUUID(),type:i%2?'image':'text',title:'Sample',snippet:''}));
 for(const types of [[],['image'],['text'],['text','image']]){
  const result=archive.list('sample',100,types),ids=archive.selected({all:true,types,query:'sample'});
  assert.equal(result.total,120*types.length);assert.equal(ids.length,result.total);
  assert.deepEqual(result.items.map(r=>r.id),ids.slice(100,200));
  assert.ok(ids.every(id=>types.includes(archive.items.find(r=>r.id===id).type)));
 }
});

test('Indentation and symbols preserve both layout runs and undo in one step',()=>{
 for(const gap of ['\t','  ',' \u00a0 ',' 😀 ','? 😀 ','\u202f',' | ']){
  const text='  ghbdtn'+gap+'rjhjxt z yt gjybvf.';
  const f=fixture({anchored:true,replaceEditedNode:true}),host=f.editable(''),p=f.paragraph(text);
  f.append(host,p);f.typeSegment(host,p.childNodes[0]);f.frame();
  const offer=f.notices.at(-1);assert.ok(offer,gap);
  const ipc=require('./mouse-input-language.cjs'),convert=require('./mouse/input-correction.js').convert;
  const payload={...offer,token:require('node:crypto').randomUUID()};
  assert.ok(ipc.proposal(payload,convert,{anchored:true}));
  assert.equal(ipc.proposal({...payload,replacement:'bad'},convert,{anchored:true}),null);
  assert.ok(f.controller.accept(f.controller.prepareChoice(offer.token)).ok);
  assert.equal(p.textContent,'  привет'+gap+'короче я не понимаю');
  f.undo();assert.equal(p.textContent,text);
 }
});

test('171: complete long line including indentation, undo and international suggestions',()=>{
 const text='  '+'ghbdtn  vbh '.repeat(60);
 const f=fixture({anchored:true,replaceEditedNode:true}),host=f.editable(''),p=f.paragraph(text);
 f.append(host,p);f.typeSegment(host,p.childNodes[0]);f.frame();
 const offer=f.notices.at(-1);assert.equal(offer.original,text.slice(2));
 assert.ok(f.controller.accept(f.controller.prepareChoice(offer.token)).ok);
 assert.equal(p.textContent,'  '+'привет  мир '.repeat(60));f.undo();assert.equal(p.textContent,text);
 for(const [src,dest] of [['akuo guko','שלום עולם'],['sqlut sqlut','salut salut'],['yeit yeit','zeit zeit']]){
   assert.equal(tools.alternatives(src)[0]?.replacement,dest);
 }
 for(const s of ['hello world','שלום עולם','hello@example.org','const x=1','Привет world'])assert.deepEqual(tools.alternatives(s),[]);
});

test('171: typing in middle corrects a complete line and restores the caret',()=>{
 const f=fixture({anchored:true}),field=f.control('ghbdtn vbh');
 field.focus();field.setSelectionRange(3,3);
 f.fire(field,'keydown',{key:'b'});f.fire(field,'beforeinput',{inputType:'insertText',data:'b'});
 f.fire(field,'input',{inputType:'insertText',data:'b'});f.frame();
 const o=f.notices.at(-1);assert.equal(o.original,'ghbdtn vbh');
 assert.ok(f.controller.accept(f.controller.prepareChoice(o.token)).ok);
 assert.equal(field.value,'привет мир');assert.equal(field.selectionStart,3);
 assert.equal(tools.alternatives('ηελλο ςορλδ')[0].replacement,'hello world');
});

test('Mac offers the whole input across a smile instead of the last word',()=>{
 for(const text of ["rf;tncz dc\\ gjkexbkjcm lf? =)) lfdfq",'rf;tncz dc` gjkexbkjcm lf? =)) lfdfq','ghbdtn vbh =))) rfr ltkf','rf;tncz dc` gjkexbkjcm lf? lfdfq']){
  const f=fixture({anchored:true}),field=f.control(text);
  f.type(field);f.frame();
  const offer=f.notices.at(-1);
  assert.equal(offer?.original,text);
  assert.equal(offer.replacement,tools.convert(text,'en','ru'));
  assert.equal(field.value,text);
  assert.equal(f.controller.accept(offer.token).ok,true);
  assert.equal(field.value,offer.replacement);
 }
});
test('Mac never widens across links, English or Russian prose',()=>{
 for(const prefix of ['hello world','https://mouse.black/','Проверка','const x = 1']){
  const text=prefix+' =)) lfdfq',f=fixture({anchored:true}),field=f.control(text);
  f.type(field);f.frame();assert.notEqual(f.notices.at(-1)?.original,text);
 }
});

test('Compose in a paragraph with punctuation and a smile, keeping earlier paragraphs',()=>{
 const text="rf;tncz dc\\ gjkexbkjcm lf? =)) lfdfq";
 const f=fixture({anchored:true}),host=f.editable(''),earlier=f.paragraph('Keep this paragraph'),current=f.paragraph(text[0]);
 f.append(host,earlier,current);f.typeSegment(host,current.childNodes[0]);f.frame();
 for(const ch of text.slice(1)){appendTrustedCharacter(f,host,ch);f.frame();}
 const offer=f.notices.at(-1);assert.equal(offer?.original,text);
 assert.equal(f.controller.accept(offer.token).ok,true);
 assert.equal(current.textContent,tools.convert(text,'en','ru'));
 assert.equal(earlier.textContent,'Keep this paragraph');
});
