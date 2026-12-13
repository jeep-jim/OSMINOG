'use strict';
// Execute the shipped browsing.js. This small DOM models node identity,
// detachment/focus, events and async bridge replies, not native pixels/layout.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(process.env.MOUSE_LIBRARY_UI_SOURCE||path.join(__dirname,'mouse/browsing.js'),'utf8');
const clone=value=>JSON.parse(JSON.stringify(value)),tick=async()=>{for(let n=0;n<40;n++)await Promise.resolve();};
const deferred=()=>{let resolve;const promise=new Promise(yes=>resolve=yes);return{promise,resolve};};
function dom(){
 const document={activeElement:null},mutations=[];
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 function simple(node,selector){if(node.nodeType!==1)return false;if(selector===':popover-open')return false;const plain=selector.replace(/\[[^\]]*\]/g,''),tag=/^[a-z][\w-]*/i.exec(plain);if(tag&&node.tagName!==tag[0].toUpperCase())return false;for(const m of plain.matchAll(/([.#])([\w-]+)/g))if(m[1]==='#'?node.id!==m[2]:!node.classList.contains(m[2]))return false;for(const m of selector.matchAll(/\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]/g))if(m[2]===undefined?node.getAttribute(m[1])===null:node.getAttribute(m[1])!==m[2])return false;return true;}
 function matches(node,selector){return selector.split(',').some(part=>{const parts=part.trim().split(/\s+/);let current=node;if(!simple(current,parts.pop()))return false;while(parts.length){const term=parts.pop();current=current.parentElement;while(current&&!simple(current,term))current=current.parentElement;if(!current)return false;}return true;});}
 class Element{
  constructor(tag){this.nodeType=1;this.tagName=tag.toUpperCase();this.children=[];this.parentElement=null;this.attributes={};this.dataset={};this.id='';this.className='';this.hidden=false;this.disabled=false;this.checked=false;this.open=false;this.value='';this.scrollTop=0;this._text='';this.events=new Map();this.style={removeProperty(name){const value=this[name]??'';delete this[name];return value;}};}
  get firstChild(){return this.children[0]||null;}get nextSibling(){return this.parentElement?.children[this.parentElement.children.indexOf(this)+1]||null;}get parentNode(){return this.parentElement;}
  get isConnected(){return this===document.body||!!this.parentElement?.isConnected;}
  get classList(){return{contains:name=>this.className.split(/\s+/).includes(name),add:name=>{if(!this.classList.contains(name))this.className=(this.className+' '+name).trim();},remove:name=>{this.className=this.className.split(/\s+/).filter(x=>x!==name).join(' ');},toggle:(name,force)=>{const on=force??!this.classList.contains(name);if(on)this.classList.add(name);else this.classList.remove(name);return on;}};}
  setAttribute(name,value){value=String(value);this.attributes[name]=value;if(name==='id')this.id=value;else if(name==='class')this.className=value;else if(['type','value'].includes(name))this[name]=value;else if(['hidden','disabled','checked','open'].includes(name))this[name]=true;else if(name.startsWith('data-'))this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=value;}
  getAttribute(name){if(name==='id')return this.id||null;if(name==='class')return this.className||null;if(name.startsWith('data-'))return this.dataset[name.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]??null;return this.attributes[name]??null;}
  removeAttribute(name){delete this.attributes[name];}
  set src(value){if(this.isConnected)mutations.push({type:'src',node:this,value});this.setAttribute('src',value);}get src(){return this.getAttribute('src')||'';}
  remove(){if(this.parentElement){if(this.isConnected){mutations.push({type:'remove',node:this});if(this.contains(document.activeElement))document.activeElement=document.body;}this.parentElement.children=this.parentElement.children.filter(node=>node!==this);this.parentElement=null;}}
  append(...nodes){for(const node of nodes){if(node.nodeType===11){this.append(...node.children);continue;}node.remove();node.parentElement=this;this.children.push(node);}}
  after(...nodes){const parent=this.parentElement;if(!parent)return;const next=this.nextSibling;for(const node of nodes)parent.insertBefore(node,next);}
  insertBefore(node,next){if(node===next)return;if(next&&!this.children.includes(next))throw Error('Invalid reference node');node.remove();const index=next?this.children.indexOf(next):this.children.length;node.parentElement=this;this.children.splice(index,0,node);}
  replaceChildren(...nodes){for(const child of [...this.children])child.remove();this._text='';this.append(...nodes);}
  querySelectorAll(selector){return descendants(this).filter(node=>matches(node,selector));}querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  matches(selector){return matches(this,selector);}closest(selector){for(let node=this;node;node=node.parentElement)if(matches(node,selector))return node;return null;}
  contains(node){for(;node;node=node.parentElement)if(node===this)return true;return false;}
  get textContent(){return this._text+this.children.map(node=>node.textContent).join('');}set textContent(value){this.replaceChildren();this._text=String(value);}
  set innerHTML(value){this.replaceChildren();const stack=[this],voids=new Set(['input','img','br','meta','link']);for(const token of String(value).match(/<[^>]*>|[^<]+/g)||[]){if(token.startsWith('</')){stack.pop();continue;}if(!token.startsWith('<')){stack.at(-1)._text+=token;continue;}const m=/^<([\w-]+)([^>]*)>/.exec(token);if(!m)continue;const element=new Element(m[1]);for(const attr of m[2].matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s=]+)))?/g))element.setAttribute(attr[1],attr[2]??attr[3]??attr[4]??'');stack.at(-1).append(element);if(!voids.has(m[1])&&!token.endsWith('/>'))stack.push(element);}}
  addEventListener(name,fn){if(!this.events.has(name))this.events.set(name,[]);this.events.get(name).push(fn);}dispatchEvent(event){event.target=this;this['on'+event.type]?.(event);for(const fn of this.events.get(event.type)||[])fn(event);}
  focus(){document.activeElement=this;}click(){if(this.disabled)return;if(this.type==='checkbox'){this.checked=!this.checked;this.dispatchEvent({type:'change'});}return this.onclick?.({target:this,preventDefault(){}});}
  show(){this.open=true;}close(){this.open=false;this.dispatchEvent({type:'close'});}getBoundingClientRect(){return{top:0,bottom:0,left:0,right:0,width:0,height:0};}
 }
 document.body=new Element('body');document.documentElement=new Element('html');document.documentElement.dataset={};document.activeElement=document.body;document.createElement=tag=>new Element(tag);document.createDocumentFragment=()=>Object.assign(new Element('fragment'),{nodeType:11});document.querySelector=selector=>document.body.querySelector(selector);document.querySelectorAll=selector=>document.body.querySelectorAll(selector);document.addEventListener=()=>{};const workspace=new Element('main');workspace.id='workspace';document.body.append(workspace);return{document,mutations};
}
const image='data:image/png;base64,AA==',otherImage='data:image/png;base64,AQ==';
const item=(id,extra={})=>({id,filename:id+'.png',type:'image',at:1700000000000,state:'completed',path:'/owned/'+id+'.png',received:10,total:10,...extra});
function fixture({platform,notebookService,onSidebar=()=>{}}={}){
 const {document,mutations}=dom(),data={downloads:[item('active',{state:'progressing',received:1,total:100}),item('file')],captures:[item('copy'),item('other')]},calls=[],errors=[],handlers=new Map(),observers=[];let changed,language='en';
 const invoke=async(group,action,args={})=>{calls.push({group,action,args:clone(args)});const custom=handlers.get(group+':'+action);if(custom)return custom(args);if(action==='state')return{enabled:false,count:data.captures.length,bytes:10,root:'/owned',folder:''};if(action==='list'){const rows=data[args.kind||'captures']||[];return{items:clone(rows.slice(args.offset,args.offset+100)),total:rows.length,removableTotal:rows.filter(row=>row.state==='completed').length};}if(action==='preview')return group==='archive'?{type:'image',title:args.id,src:image}:image;if(action==='icon')return '';};
 const N={platform,browser:async()=>{},onLibrary:fn=>changed=fn,library:(action,args)=>invoke('library',action,args),archive:(action,args)=>invoke('archive',action,args)};
 class IntersectionObserver{constructor(callback){this.callback=callback;this.targets=new Set();observers.push(this);}observe(node){this.targets.add(node);}unobserve(node){this.targets.delete(node);}disconnect(){this.targets.clear();}deliver(){this.callback([...this.targets].filter(node=>node.isConnected).map(target=>({target,isIntersecting:true})));}}
 const context={document,window:{addEventListener(){}},IntersectionObserver,setTimeout,clearTimeout,innerWidth:1200,innerHeight:800};vm.createContext(context);vm.runInContext(source,context);
 let notebook;
 if(notebookService){
  const button=document.createElement('button');button.id='notebook-button';document.body.append(button);N.version='6.0.64';N.notebook=(action,args)=>notebookService.action(action,args);N.onNotebook=()=>{};
  for(const name of ['notebook-core.js','notebook.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'mouse',name),'utf8'),context);
  notebook=context.createMouseNotebook({N,locale:()=>language,status:message=>errors.push(message)});
 }
 const ui=context.createMouseBrowsing({N,notebook,openPage:async()=>{},selected:()=>null,show:async dialog=>{const custom=handlers.get('ui:show');if(custom)return custom(dialog);dialog.show();},restore(){},status:message=>errors.push(message),locale:()=>language,onSidebar});
 const flush=async()=>{await tick();for(const observer of observers)observer.deliver();await tick();};
 return{ui,data,calls,errors,handlers,document,mutations,...(notebookService?{notebook,context,N}:{}),locale:value=>language=value,$:selector=>document.querySelector(selector),row:id=>document.querySelectorAll('.library-row').find(row=>row.dataset.id===id),flush,async open(kind){await ui.open(kind);await flush();mutations.length=0;},async emit(){changed();await flush();}};
}
for(const kind of ['downloads','captures'])test(kind+' preserves live row, thumbnail, checkbox, focus and selection through background progress',async()=>{
 const f=fixture();await f.open(kind);const id=kind==='downloads'?'file':'copy',row=f.row(id),img=row.querySelector('img'),checkbox=row.querySelector('.library-check');checkbox.click();checkbox.focus();f.$('#library-rows').scrollTop=34;const loaded=img.src,start=f.calls.length;
 for(let n=0;n<8;n++){f.data.downloads[0].received=n+12;await f.emit();}
 assert.equal(f.row(id),row);assert.equal(f.row(id).querySelector('img'),img);assert.equal(f.row(id).querySelector('.library-check'),checkbox);assert.equal(f.document.activeElement,checkbox);assert.equal(checkbox.checked,true);assert.equal(img.src,loaded);assert.equal(f.$('#library-rows').scrollTop,34);assert.deepEqual(f.mutations.filter(x=>x.node===row||x.node===img||x.node.contains?.(img)),[]);
 if(kind==='captures')assert.equal(f.calls.slice(start).filter(x=>x.group==='archive'&&x.action==='preview').length,0);else assert.equal(f.row('active').querySelector('progress').value,19);assert.deepEqual(f.errors,[]);
});
test('same download row and image accept changed file preview, then clear stale pixels when the file disappears',async()=>{
 const f=fixture();await f.open('downloads');const row=f.row('file'),img=row.querySelector('img');f.handlers.set('library:preview',async()=>otherImage);await f.emit();assert.equal(f.row('file'),row);assert.equal(row.querySelector('img'),img);assert.equal(img.src,otherImage);assert.equal(img.classList.contains('library-thumbnail'),true);
 f.handlers.set('library:preview',async()=> '');await f.emit();assert.equal(f.row('file'),row);assert.equal(row.querySelector('img'),img);assert.notEqual(img.src,otherImage);assert.equal(img.classList.contains('library-thumbnail'),false);assert.equal(img.dataset.loaded,undefined);assert.deepEqual(f.errors,[]);
});
test('completion/paused state updates controls and genuine insertion/removal leaves unaffected rows attached',async()=>{
 const f=fixture();await f.open('downloads');const row=f.row('file'),img=row.querySelector('img'),checkbox=row.querySelector('.library-check');checkbox.click();checkbox.focus();const active=f.row('active');f.data.downloads[0].state='paused';await f.emit();assert.equal(f.row('active'),active);await active.querySelector('.library-actions').children[0].click();assert.equal(f.calls.at(-1).args.action,'resume');
 f.data.downloads[0].state='completed';await f.emit();assert.equal(f.row('active'),active);assert.equal(active.querySelector('progress'),null);assert.ok(active.querySelector('.library-check'));f.data.downloads.unshift(item('new'));await f.emit();assert.equal(f.row('file'),row);assert.equal(f.document.activeElement,checkbox);f.data.downloads=f.data.downloads.filter(x=>x.id!=='new');await f.emit();assert.equal(f.row('new'),undefined);assert.equal(f.row('file').querySelector('img'),img);assert.equal(checkbox.checked,true);assert.deepEqual(f.errors,[]);
});
test('an explicit capture preview survives unrelated updates, while the latest click wins older replies',async()=>{
 const f=fixture();await f.open('captures');const first=deferred();f.handlers.set('archive:preview',args=>args.id==='copy'?first.promise:Promise.resolve({type:'image',title:'latest',src:otherImage}));const pending=f.row('copy').querySelector('.library-name').click();await tick();await f.emit();first.resolve({type:'image',title:'first',src:image});await pending;assert.equal(f.$('#local-preview-dialog').open,true);assert.equal(f.$('#local-preview-title').textContent,'first');f.$('#local-preview-dialog').close();
 const old=deferred();f.handlers.set('archive:preview',args=>args.id==='copy'?old.promise:Promise.resolve({type:'image',title:'latest',src:otherImage}));const previous=f.row('copy').querySelector('.library-name').click();await tick();await f.row('other').querySelector('.library-name').click();old.resolve({type:'image',title:'stale',src:image});await previous;assert.equal(f.$('#local-preview-title').textContent,'latest');assert.equal(f.$('.local-preview-body img').src,otherImage);assert.deepEqual(f.errors,[]);
});
test('removed rows, closed library and private archive cannot receive late image or preview replies',async()=>{
 const f=fixture(),late=deferred();f.handlers.set('library:preview',()=>late.promise);await f.open('downloads');const removed=f.row('file'),img=removed.querySelector('img');f.data.downloads=f.data.downloads.filter(row=>row.id!=='file');await f.emit();late.resolve(otherImage);await f.flush();assert.equal(removed.isConnected,false);assert.notEqual(img.src,otherImage);
 await f.open('captures');const preview=deferred();f.handlers.set('archive:preview',()=>preview.promise);const pending=f.row('copy').querySelector('.library-name').click();await tick();f.ui.close();preview.resolve({type:'image',title:'obsolete',src:otherImage});await pending;assert.equal(f.$('#local-preview-dialog').open,false);
 await f.open('captures');const secret=deferred();f.handlers.set('archive:preview',()=>secret.promise);const pendingPrivate=f.row('copy').querySelector('.library-name').click();await tick();f.document.documentElement.dataset.private='true';await f.ui.render();secret.resolve({type:'image',title:'private stale',src:otherImage});await pendingPrivate;assert.equal(f.$('#local-preview-dialog').open,false);assert.equal(f.row('copy'),undefined);assert.equal(f.$('#capture-auto').disabled,true);assert.deepEqual(f.errors,[]);
});
test('late list and capture-settings replies cannot overwrite the selected section or newer query',async()=>{
 const f=fixture();await f.open('downloads');const old=deferred();let first=true;f.handlers.set('library:list',args=>{if(first){first=false;return old.promise;}return{items:[item(args.query||'new')],total:1};});const previous=f.ui.render();await tick();f.$('#library-query').value='wanted';f.$('#library-query').dispatchEvent({type:'input'});await f.flush();old.resolve({items:[item('stale')],total:1});await previous;assert.ok(f.row('wanted'));assert.equal(f.row('stale'),undefined);
 const state=deferred();f.handlers.set('archive:state',()=>state.promise);const opening=f.ui.open('captures');await tick();await f.ui.open('downloads');state.resolve({enabled:true,count:9,bytes:99,root:'/late-private-path',folder:''});await opening;assert.equal(f.$('#library-capture-settings').hidden,true);assert.equal(f.$('#capture-local-status').textContent.includes('/late-private-path'),false);assert.deepEqual(f.errors,[]);
});
test('an empty list updates its existing hint after a private section or locale change',async()=>{
 const f=fixture();f.data.downloads=[];f.document.documentElement.dataset.private='true';await f.open('captures');assert.match(f.$('#library-rows .hint').textContent,/инкогнито/);await f.open('downloads');assert.equal(f.$('#library-rows .hint').textContent,'Nothing here yet.');f.locale('ru');await f.ui.render();assert.equal(f.$('#library-rows .hint').textContent,'Пока пусто.');assert.deepEqual(f.errors,[]);
});

test('a delayed native overlay show cannot reopen a closed library or expose a private capture',async()=>{
 for(const change of ['close','private','section']){
  const f=fixture();await f.open('captures');const showing=deferred();let entered=false;f.handlers.set('ui:show',async dialog=>{entered=true;await showing.promise;dialog.show();});const pending=f.row('copy').querySelector('.library-name').click();await tick();assert.equal(entered,true);
  if(change==='close')f.ui.close();else if(change==='private'){f.document.documentElement.dataset.private='true';await f.ui.render();}else await f.ui.open('downloads');
  showing.resolve();await pending;assert.equal(f.$('#local-preview-dialog').open,false);assert.equal(f.$('.local-preview-body').children.length,0);assert.equal(f.$('#local-preview-title').textContent,'');assert.deepEqual(f.errors,[]);
 }
});
test('an older overlay show cannot close or erase the newer preview already displayed',async()=>{
 const f=fixture();await f.open('captures');const oldShow=deferred();let count=0;f.handlers.set('ui:show',async dialog=>{if(++count===1)await oldShow.promise;dialog.show();});const first=f.row('copy').querySelector('.library-name').click();await tick();await f.row('other').querySelector('.library-name').click();assert.equal(f.$('#local-preview-title').textContent,'other');oldShow.resolve();await first;assert.equal(f.$('#local-preview-dialog').open,true);assert.equal(f.$('#local-preview-title').textContent,'other');assert.deepEqual(f.errors,[]);
});
test('dismissing an obsolete overlay show preserves a newer pending preview request',async()=>{
 const f=fixture();await f.open('captures');const oldShow=deferred(),latestRead=deferred();let count=0;f.handlers.set('ui:show',async dialog=>{if(++count===1)await oldShow.promise;dialog.show();});const first=f.row('copy').querySelector('.library-name').click();await tick();f.handlers.set('archive:preview',args=>args.id==='other'?latestRead.promise:Promise.resolve({type:'image',title:'copy',src:image}));const latest=f.row('other').querySelector('.library-name').click();await tick();oldShow.resolve();await first;assert.equal(f.$('#local-preview-dialog').open,false);latestRead.resolve({type:'image',title:'latest-after-dismiss',src:otherImage});await latest;assert.equal(f.$('#local-preview-dialog').open,true);assert.equal(f.$('#local-preview-title').textContent,'latest-after-dismiss');assert.deepEqual(f.errors,[]);
});

test('archive content and named downloads retain one accessible native open action',async()=>{
 const f=fixture();f.data.captures.push(item('text',{type:'text',title:'First line',snippet:'First line\nSecond line'}));
 await f.open('captures');const imageRow=f.row('copy'),open=imageRow.querySelector('.library-file-open');assert.equal(open.textContent,'');assert.equal(open.getAttribute('aria-label'),'copy.png');assert.equal(open.title,'copy.png');assert.equal(imageRow.querySelector('.library-actions'),null);assert.equal(imageRow.querySelector('.library-remove'),null);assert.equal(open.draggable,true);assert.ok(imageRow.querySelector('.library-check'));assert.equal(f.row('text').querySelector('.library-file-open').textContent,'First line\nSecond line');
 await open.click();assert.equal(f.$('#local-preview-dialog').open,true);f.$('#local-preview-dialog').close();await f.open('downloads');const file=f.row('file'),fileOpen=file.querySelector('.library-file-open');assert.equal(file.querySelector('.library-actions'),null);assert.equal(file.querySelector('.library-remove'),null);assert.equal(fileOpen.getAttribute('aria-label'),'file.png');assert.equal(fileOpen.textContent,'PNGfile.png');assert.equal(fileOpen.querySelector('.library-filename').textContent,'file.png');assert.equal(file.querySelector('.library-file-size').textContent,'10 B');assert.equal(file.querySelector('.library-file-size').parentElement,file);assert.equal(file.querySelector('.library-detail').hidden,true);assert.equal(file.textContent.includes('Complete'),false);assert.equal(file.textContent.split('10 B').length,2);await fileOpen.click();assert.deepEqual(f.calls.at(-1),{group:'library',action:'download',args:{id:'file',action:'open'}});assert.deepEqual(f.errors,[]);
});
test('retained download readiness binds the shipped content-only action to its exact native ID, accessible name and exposed hit target',async()=>{
 const {downloadRowSample,waitForDownloadRow}=require('./mouse-630-feedback-smoke.cjs'),{nativeHitTarget}=require('./mouse-smoke-hit-target.cjs'),f=fixture(),id='native-download',filename='mouse630-known.bin';f.data.downloads=[item(id,{filename})];await f.open('downloads');const row=f.row(id),button=row.querySelector('.library-file-open'),dialog=f.$('#library-dialog'),box={left:900,top:240,right:1160,bottom:340,width:260,height:100};let covered=false,zero=false;
 // This DOM harness supplies geometry for the actual production nodes; native
 // geometry remains checked independently in the installed acceptance run.
 button.ownerDocument=f.document;button.getBoundingClientRect=()=>zero?{...box,width:0}:box;button.getClientRects=()=>[button.getBoundingClientRect()];f.document.defaultView={innerWidth:1200,innerHeight:820,getComputedStyle:node=>({display:node.hidden?'none':'block',visibility:'visible',opacity:'1',pointerEvents:'auto',overflowX:'visible',overflowY:'visible'})};f.document.elementFromPoint=()=>covered?f.document.body:button.querySelector('img');
 const context=vm.createContext({document:f.document,MouseTest:{browsing:f.ui}}),read=()=>vm.runInContext(`(${downloadRowSample.toString()})(${JSON.stringify(id)},${JSON.stringify(filename)},${nativeHitTarget.toString()})`,context),sample=await waitForDownloadRow({id,filename,js:async code=>vm.runInContext(code,context)});assert.equal(sample.ready,true);assert.equal(sample.id,id);assert.equal(sample.control.aria,filename);assert.equal(sample.control.title,filename);assert.equal(sample.control.hit.ready,true);assert.equal(button.textContent,'BIN'+filename);assert.equal(f.$('#library-rows').textContent.includes(filename),true);await button.click();assert.deepEqual(f.calls.at(-1),{group:'library',action:'download',args:{id,action:'open'}});
 const cases=[()=>{row.dataset.id='different';return()=>row.dataset.id=id;},()=>{row.classList.remove('library-content-only');return()=>row.classList.add('library-content-only');},()=>{button.setAttribute('aria-label','other.bin');return()=>button.setAttribute('aria-label',filename);},()=>{button.title='other.bin';return()=>button.title=filename;},()=>{button.disabled=true;return()=>button.disabled=false;},()=>{button.tagName='STRONG';return()=>button.tagName='BUTTON';},()=>{button.classList.remove('library-file-open');return()=>button.classList.add('library-file-open');},()=>{dialog.open=false;return()=>dialog.open=true;},()=>{dialog.dataset.kind='history';return()=>dialog.dataset.kind='downloads';},()=>{button.hidden=true;return()=>button.hidden=false;},()=>{covered=true;return()=>covered=false;},()=>{zero=true;return()=>zero=false;}];
 for(const change of cases){const restore=change();assert.equal(read().ready,false);restore();assert.equal(read().ready,true);}assert.deepEqual(f.errors,[]);
});
test('only a trusted file drag invokes the ID-only native bridge and leaves selection and clipboard alone',async()=>{
 for(const kind of ['captures','downloads']){
  const f=fixture();await f.open(kind);const id=kind==='captures'?'copy':'file',row=f.row(id),open=row.querySelector('.library-file-open'),check=row.querySelector('.library-check');check.click();let clear=0,prevent=0;const event=trusted=>({type:'dragstart',isTrusted:trusted,preventDefault(){prevent++;},stopPropagation(){},dataTransfer:{clearData(){clear++;}}});
  const before=f.calls.length;open.dispatchEvent(event(false));await f.flush();assert.equal(f.calls.slice(before).filter(call=>call.action==='drag').length,0);open.dispatchEvent(event(true));await f.flush();assert.deepEqual(f.calls.filter(call=>call.action==='drag').at(-1),{group:kind==='captures'?'archive':'library',action:'drag',args:{kind,id}});assert.equal(check.checked,true);assert.equal(clear,2);assert.equal(prevent,2);assert.equal(f.calls.some(call=>call.action==='copy'),false);assert.deepEqual(f.errors,[]);
 }
});
test('file context menus preserve existing actions and ignore late choices from a closed or different section',async()=>{
 const f=fixture();await f.open('captures');const row=f.row('copy'),check=row.querySelector('.library-check');check.click();f.handlers.set('archive:context-menu',async()=>({action:'copy'}));row.dispatchEvent({type:'contextmenu',clientX:900,clientY:350,preventDefault(){},stopPropagation(){}});await f.flush();assert.deepEqual(f.calls.filter(call=>call.action==='copy').at(-1),{group:'archive',action:'copy',args:{id:'copy'}});assert.equal(check.checked,true);
 const delayed=deferred();f.handlers.set('archive:context-menu',()=>delayed.promise);row.dispatchEvent({type:'contextmenu',clientX:900,clientY:350,preventDefault(){},stopPropagation(){}});await tick();await f.open('downloads');delayed.resolve({action:'remove'});await f.flush();assert.equal(f.calls.some(call=>call.action==='remove'),false);assert.deepEqual(f.errors,[]);
});
test('cancelled removal from the archive context menu keeps the selected entry',async()=>{
 const f=fixture();await f.open('captures');const row=f.row('copy'),check=row.querySelector('.library-check');check.click();f.handlers.set('archive:context-menu',async()=>({action:'remove'}));f.handlers.set('archive:remove',async()=>({cleared:false,count:0}));row.dispatchEvent({type:'contextmenu',clientX:900,clientY:350,preventDefault(){},stopPropagation(){}});await f.flush();assert.equal(f.row('copy'),row);assert.equal(check.checked,true);assert.equal(f.$('#library-clear').hidden,false);assert.deepEqual(f.errors,[]);
});

for(const platform of ['darwin','win32'])test(platform+' Flash downloads retain the file name, source and explicit native Open/Folder actions',async()=>{
 const f=fixture({platform});f.data.downloads.push(item('received',{source:'flash'}));await f.open('downloads');
 const row=f.row('received');assert.equal(row.querySelector('.library-name').textContent,'received.png');assert.equal(row.querySelector('.library-detail').textContent,'Flash');assert.equal(row.querySelector('.library-file-size').textContent,'10 B');assert.equal(row.classList.contains('library-content-only'),false);
 const actions=row.querySelector('.library-actions').children;assert.deepEqual(actions.map(x=>x.textContent),['Open','Open folder']);
 for(const action of actions)await action.click();assert.deepEqual(f.calls.filter(x=>x.action==='download').map(x=>x.args),[{id:'received',action:'open'},{id:'received',action:'show'}]);
 assert.equal(f.row('file').querySelector('.library-actions'),null,'Existing ordinary completed downloads retain their preview/context UI');
 f.data.downloads[0].received=12;await f.emit();assert.equal(f.row('received'),row);assert.equal(row.querySelector('.library-detail').textContent,'Flash');assert.equal(row.querySelector('.library-file-size').textContent,'10 B');assert.deepEqual(f.errors,[]);
 f.locale('ru');await f.ui.render();assert.deepEqual(f.row('received').querySelector('.library-actions').children.map(x=>x.textContent),['Открыть','Открыть папку']);
 const legacy=fixture({platform:'linux'});legacy.data.downloads.push(item('received',{source:'flash'}));await legacy.open('downloads');assert.equal(legacy.row('received').querySelector('.library-actions'),null);
});

async function currentPreview64Fixture(view){
 const f=fixture({platform:'win32'}),held=deferred(),pending=deferred(),scope={platform:'win32',version:'6.0.64'},proof=require('./mouse-635-library-smoke.cjs');
 f.data.captures=[item('copy'),item('already'),item('pending')];f.handlers.set('archive:preview',args=>args.id==='copy'?held.promise:args.id==='pending'?pending.promise:Promise.resolve({type:'image',src:image}));
 await f.open('captures');await f.$('#library-'+view).click();f.$('#library-rows').scrollTop=708;
 const css=fs.readFileSync(path.join(__dirname,'mouse/library-view.css'),'utf8'),rules=[...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].map(match=>({selector:match[1].trim(),body:match[2]}));
 const rule=suffix=>{const found=rules.filter(row=>row.selector.endsWith(suffix));assert.equal(found.length,1);return Object.fromEntries(found[0].body.split(';').filter(Boolean).map(entry=>entry.split(':').map(s=>s.trim())));};
 const placeholder=rule('#library-dialog #library-rows[data-view='+view+'] .library-file-open .library-icon'),decoded=rule('html:is([data-platform=darwin],[data-platform=win32]) #library-dialog:is([data-kind=downloads],[data-kind=captures]) #library-rows .library-thumbnail'),list=rule('html:is([data-platform=darwin],[data-platform=win32]) #library-dialog:is([data-kind=downloads],[data-kind=captures]) #library-rows[data-view=list] .library-thumbnail');
 assert.equal(decoded.width,'auto');assert.equal(decoded.height,'auto');assert.equal(decoded.margin,'auto');assert.equal(decoded['object-position'],'center');assert.equal(decoded['object-fit'],'contain');assert.equal(decoded['max-width'],'100%');
 const height=parseFloat(placeholder.height),maxHeight=view==='list'?list['max-height']:decoded['max-height'];assert.ok(height>0);assert.equal(parseFloat(maxHeight),height);
 const styles=new WeakMap(),ids=f.data.captures.map(row=>row.id),nodes=[];
 // The production controller creates and updates these exact nodes. This
 // portable host models CSS geometry; installed pixels remain independently
 // checked, and the actual shipped CSS is measured by the browser witness.
 for(const [i,id]of ids.entries()){
  const row=f.row(id),img=row.querySelector('.library-icon'),visual=row.querySelector('.library-visual'),check=row.querySelector('.library-check'),slot={x:846,y:300+i*(height+18),width:view==='list'?302:120,height};nodes.push({row,img,visual,check});
  row.getBoundingClientRect=()=>({x:840,y:slot.y-9,width:340,height:height+18});visual.getBoundingClientRect=()=>({...slot});check.getBoundingClientRect=()=>({x:1166,y:slot.y+3,width:14,height:14});
  Object.defineProperties(img,{naturalWidth:{get:()=>img.classList.contains('library-thumbnail')?160:32},naturalHeight:{get:()=>img.classList.contains('library-thumbnail')?96:40}});
  img.getBoundingClientRect=()=>{if(!img.classList.contains('library-thumbnail'))return{...slot};const scale=Math.min(1,slot.width/img.naturalWidth,parseFloat(maxHeight)/img.naturalHeight),width=img.naturalWidth*scale,h=img.naturalHeight*scale;return{x:slot.x+(slot.width-width)/2,y:slot.y+(slot.height-h)/2,width,height:h};};
  styles.set(visual,()=>({display:'flex',alignItems:'center',justifyContent:'center',paddingTop:'0px',paddingRight:'0px',paddingBottom:'0px',paddingLeft:'0px',borderTopWidth:'0px',borderRightWidth:'0px',borderBottomWidth:'0px',borderLeftWidth:'0px'}));
  styles.set(img,()=>({objectFit:decoded['object-fit'],objectPosition:'50% 50%',maxWidth:img.classList.contains('library-thumbnail')?decoded['max-width']:'none',maxHeight:img.classList.contains('library-thumbnail')?maxHeight:'none',paddingTop:img.classList.contains('library-thumbnail')?'0px':'33px',paddingRight:'0px',paddingBottom:img.classList.contains('library-thumbnail')?'0px':'33px',paddingLeft:'0px'}));
 }
 const native={...scope},context=vm.createContext({document:f.document,MouseNative:native,getComputedStyle:node=>styles.get(node)()}),read=(value=scope)=>clone(vm.runInContext('('+proof.placeholderGeometry.toString()+')('+JSON.stringify(ids)+','+JSON.stringify(value)+')',context));
 const before=read(),release=async()=>{held.resolve({type:'image',src:image});await f.flush();return read();};
 return{f,scope,proof,before,read,release,native,nodes};
}

for(const view of ['list','grid'])test('current Windows64 '+view+' decode preserves actual reserved slots and natural centered previews',async()=>{
 const r=await currentPreview64Fixture(view),after=await r.release();r.proof.assertStablePlaceholderGeometry(r.before,after,['copy'],r.scope);
 assert.equal(r.before.rows[0].thumbnail,false);assert.equal(after.rows[0].thumbnail,true);assert.equal(after.rows[0].decoded,true);assert.deepEqual(after.rows[0].naturalSize,{width:160,height:96});
 assert.deepEqual(after.rows.map(row=>row.visual),r.before.rows.map(row=>row.visual));assert.equal(after.scrollTop,708);assert.equal(after.rows[2].decoded,false);assert.deepEqual(after.rows[2].image,r.before.rows[2].image);
 assert.throws(()=>r.proof.assertStablePlaceholderGeometry(r.before,after,['copy']),/ image [xy]/,'The exact default legacy predicate still rejects the changed image box');
 for(const [i,id]of ['copy','already','pending'].entries()){assert.equal(r.f.row(id),r.nodes[i].row);assert.equal(r.f.row(id).querySelector('img'),r.nodes[i].img);assert.equal(r.f.row(id).querySelector('.library-check'),r.nodes[i].check);}
 assert.deepEqual(r.f.errors,[]);
});

test('current preview contract refuses shifted slots, controls, pixels, scroll, wrong identities and false decode',async()=>{
 const r=await currentPreview64Fixture('list'),after=await r.release(),check=(before,value,ids=['copy'])=>r.proof.assertStablePlaceholderGeometry(before,value,ids,r.scope);
 const mutations=[
  x=>{x.after.rows[0].visual.x+=2;},x=>{x.after.rows[0].visual.height+=2;},x=>{x.after.rows[1].row.y+=2;},x=>{x.after.rows[2].checkbox.y+=2;},x=>{x.after.scrollTop+=2;},
  x=>{x.after.rows[0].image.x+=2;},x=>{x.after.rows[0].image.width+=2;},x=>{x.after.rows[0].naturalSize.width=32;},x=>{x.after.rows[0].previewStyle.fit='cover';},x=>{x.after.rows[0].visualStyle.padding[0]=1;},
  x=>{x.after.rows[2].image.width+=2;},x=>{x.before.rows[1].image.x-=2;},x=>{x.before.rows[1].naturalSize.height=40;},x=>{x.after.rows[0].decoded=false;},x=>{x.before.rows[0].thumbnail=true;},
  x=>{x.after.rows[1].id='foreign';},x=>{x.after.previewContract.version='6.0.63';},x=>{delete x.after.rows[0].visual;}
 ];
 for(const mutate of mutations){const value={before:clone(r.before),after:clone(after)};mutate(value);assert.throws(()=>check(value.before,value.after));}
 assert.throws(()=>check(r.before,after,[]),/Actual archive reads were held/);assert.throws(()=>check(r.before,after,['foreign']));assert.throws(()=>check(r.before,after,['copy','copy']));
 // Even a jointly shifted already-decoded image must fail the natural-fit
 // check; equal before/after rectangles cannot launder a wrong baseline.
 const value={before:clone(r.before),after:clone(after)};value.before.rows[1].image.x+=2;value.after.rows[1].image.x+=2;assert.throws(()=>check(value.before,value.after),/natural contained x/);
 const tolerated=clone(after);tolerated.rows[0].image.x+=1;check(r.before,tolerated);tolerated.rows[0].image.x+=0.01;assert.throws(()=>check(r.before,tolerated));
});

test('current preview observer binds exact renderer scope while preserving other-platform and historical records',async()=>{
 const r=await currentPreview64Fixture('list');
 for(const scope of [undefined,{platform:'darwin',version:'6.0.64'},{platform:'win32',version:'6.0.63'},{platform:'win32',version:'6.0.640'}]){
  const value=scope===undefined?r.read(null):r.read(scope);assert.equal(Object.hasOwn(value,'previewContract'),false);assert.equal(Object.hasOwn(value.rows[0],'visual'),false);
  const after=clone(value);after.rows[0].thumbnail=true;after.rows[0].decoded=true;r.proof.assertStablePlaceholderGeometry(value,after,['copy'],scope);after.rows[0].image.x+=2;assert.throws(()=>r.proof.assertStablePlaceholderGeometry(value,after,['copy'],scope),/ image x/);
 }
 r.native.platform='darwin';assert.throws(()=>r.read(),/differs from the current Windows64 owner/);r.native.platform='win32';r.native.version='6.0.63';assert.throws(()=>r.read(),/differs from the current Windows64 owner/);
});

function libraryActionsProof(filename=path.join(__dirname,'mouse-637-library-actions-smoke.cjs')){
 const module={exports:{}},sha256=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex');
 const load=name=>name==='electron'?{}:name==='./mouse-631-smoke-helpers.cjs'?{sha256,sleep:async()=>{}}:require(name);
 new Function('require','module','exports','__dirname','__filename',fs.readFileSync(filename,'utf8'))(load,module,module.exports,path.dirname(filename),filename);return module.exports;
}
async function currentNotebook64Fixture(t,{open=false,empty=false,delayed=false}={}){
 const files=require('node:fs/promises'),{EventEmitter}=require('node:events'),{randomUUID}=require('node:crypto'),root=await files.mkdtemp(path.join(require('node:os').tmpdir(),'mouse64-library-notebook-')),proof=libraryActionsProof(),scope={platform:'win32',version:'6.0.64'},held=deferred(),file={id:randomUUID(),title:'Mouse637 owned library text',type:'text/plain',kind:'captures'},archiveCalls=[],bridgeCalls=[],promptCalls=[];
 // Keep the actual archive/Notebook promise pending beyond the host's 20-turn
 // polling budget, so this regression does not depend on filesystem speed.
 const app={getPath:()=>root},win={isDestroyed:()=>false,webContents:{isDestroyed:()=>false,send(){}}},dialog={showMessageBox:async(owner,options)=>{promptCalls.push({owner,options});return{response:0};}},archive={preview:async id=>{archiveCalls.push(id);assert.equal(id,file.id);if(delayed){await held.promise;for(let n=0;n<40;n++)await new Promise(resolve=>setImmediate(resolve));}return{type:'text',title:file.title,text:proof.TEXT};}};
 const service=await require('./mouse-notebook.cjs').install({app,win,e:{dialog,powerMonitor:new EventEmitter(),clipboard:{}},ipcMain:{handle(){}},trusted(){},archive});
 let original;
 if(!empty){original=await service.book.create({title:'Original note <b>data</b>',text:'Original note content',sourceId:randomUUID()});await service.book.create({title:'Second unchanged note',text:'Another original entry'});await service.book.setUI({active:original.id,view:'preview',listOpen:false,rect:{x:80,y:90,width:740,height:480}});}
 const f=fixture({platform:'win32',notebookService:service}),panel=f.$('#mouse-notebook'),button=f.$('#notebook-button'),close=panel.querySelector('[data-note-command=close]'),rect=(x,y,width,height)=>({x,y,width,height,left:x,top:y,right:x+width,bottom:y+height});
 // Actual browsing/Notebook constructors and disk service run here. This host
 // supplies only geometry/hit testing; it never claims native OS input.
 f.$('#workspace').getBoundingClientRect=()=>rect(0,0,1200,800);panel.getBoundingClientRect=()=>rect(parseFloat(panel.style.left)||80,parseFloat(panel.style.top)||90,parseFloat(panel.style.width)||740,parseFloat(panel.style.height)||480);
 close.getBoundingClientRect=()=>{const r=panel.getBoundingClientRect();return rect(r.right-36,r.top+4,28,28);};
 const proto=Object.getPrototypeOf(panel);Object.defineProperty(proto,'ownerDocument',{get:()=>f.document});proto.getClientRects=function(){return[this.getBoundingClientRect()];};
 const style=node=>({display:node.hidden||node.closest('#mouse-notebook')&&panel.hidden?'none':'block',visibility:'visible',opacity:'1',pointerEvents:'auto',overflowX:'visible',overflowY:'visible'});
 f.document.defaultView={getComputedStyle:style,innerWidth:1200,innerHeight:800};f.document.elementFromPoint=(x,y)=>{const r=close.getBoundingClientRect();return!panel.hidden&&x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom?close:panel;};
 f.N.notebook=(action,args)=>{bridgeCalls.push({action,args:clone(args||{})});return service.action(action,args);};
 const saves=[];f.N.save=async(...args)=>saves.push(clone(args));Object.assign(f.context,{MouseNative:f.N,getComputedStyle:style,notebookUI:f.notebook,m:{ready:true,saveTimer:0},deskSwitch:Promise.resolve(),arrangement:null,endDrag(){},prefs:()=>({}),N:f.N});
 const browser=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8'),flushLine=browser.split('\n').find(line=>line.trim().startsWith('globalThis.MouseFlush='));assert.ok(flushLine);vm.runInContext(flushLine,f.context);
 await f.notebook.init();if(open)await button.onclick();await f.notebook.flush();
 const installed={app,win,dialog,notebookService:service,js:async code=>{const result=await vm.runInContext(code,f.context);return result===undefined?undefined:clone(result);},until:async(predicate,label)=>{for(let n=0;n<20;n++){if(await predicate())return;await new Promise(resolve=>setImmediate(resolve));}throw Error(label);}};
 const before=await proof.snapshotNotebook(installed);f.data.captures=[item(file.id,{title:file.title,type:'text',text:proof.TEXT})];await f.open('captures');
 t.after(async()=>{await f.notebook.flush();await service.dispose();await files.rm(root,{recursive:true,force:true});});
 const read=()=>clone(vm.runInContext('('+proof.notebookTextReadback.toString()+')('+require('./mouse-smoke-hit-target.cjs').nativeHitTarget.toString()+','+JSON.stringify(scope)+')',f.context));
 return{f,proof,scope,file,service,installed,before,read,held,archiveCalls,bridgeCalls,promptCalls,original,saves,openText:()=>f.row(file.id).querySelector('.library-file-open').click()};
}

for(const open of [false,true])test('current Windows64 archive text uses actual Notebook and restores '+(open?'already-open':'closed')+' original notes/UI',async t=>{
 const r=await currentNotebook64Fixture(t,{open,delayed:true}),pending=r.openText();await tick();assert.equal(r.archiveCalls.length,1);assert.equal(r.f.$('#local-preview-dialog').open,false);
 // An already-open original note must not satisfy the owned-source waiter.
 // Once released, await this actual click's archive, disk write and Notebook
 // selection before applying the same strict owned-source predicate again.
 let first;const savedUntil=r.installed.until;r.installed.until=async(predicate,label)=>{first=await predicate();assert.equal(first,false);r.held.resolve();await pending;return savedUntil(predicate,label);};
 const result=await r.proof.waitForOwnedNotebook(r.installed,r.file,r.scope);await pending;assert.equal(first,false);r.proof.assertNotebookText(result.state,r.file,result.note,r.scope);assert.equal(result.note.sourceId,r.file.id);assert.equal(result.state.nested,0);assert.deepEqual(r.archiveCalls,[r.file.id]);
 assert.equal(r.f.$('#local-preview-dialog').open,false);assert.equal(result.state.close.hit.ready,true);assert.equal(r.f.$('#mouse-notebook .notebook-editor').value,r.proof.TEXT);assert.equal(r.f.$('#mouse-notebook .notebook-editor').children.length,0);
 await r.f.$('#mouse-notebook [data-note-command=close]').onclick();assert.equal(r.f.$('#mouse-notebook').hidden,true);assert.equal((await r.service.book.get(result.note.id)).text,r.proof.TEXT);
 const restored=await r.proof.restoreOwnedNotebook(r.installed,r.before,r.file);assert.equal(restored.restored,true);assert.equal(restored.fixtureCleanupOnly,true);assert.equal(restored.nativeInputClaimed,false);assert.deepEqual(restored.removedIds,[result.note.id]);assert.deepEqual(restored.notesAfter,restored.notesBefore);assert.deepEqual(restored.uiAfter,restored.uiBefore);assert.equal(restored.restoredOpen,open);assert.deepEqual(await r.service.book.state(),r.before.state);
 assert.deepEqual(r.bridgeCalls.filter(row=>row.action==='remove').map(row=>row.args.id),[result.note.id]);assert.equal(r.promptCalls.length,0,'Only the narrowly owned cleanup consent is accepted');assert.deepEqual(r.f.errors,[]);
});

test('current Notebook proof refuses foreign source/text/identity/renderer and blocked native close targets',async t=>{
 const r=await currentNotebook64Fixture(t);await r.openText();const state=r.read(),note=await r.service.book.get(state.id);r.proof.assertNotebookText(state,r.file,note,r.scope);
 for(const mutate of [x=>x.state.text+='changed',x=>x.note.sourceId='foreign',x=>x.note.text+='changed',x=>x.state.id=r.original.id,x=>x.state.nested=1,x=>x.state.editor.hidden=true,x=>x.state.editor.disabled=true,x=>x.state.legacyPreviewOpen=true,x=>x.state.close.hit.ready=false,x=>x.state.version='6.0.63']){const x={state:clone(state),note:clone(note)};mutate(x);assert.throws(()=>r.proof.assertNotebookText(x.state,r.file,x.note,r.scope));}
 for(const values of [{platform:'darwin',version:'6.0.64'},{platform:'win32',version:'6.0.63'},{platform:'win32',version:undefined}]){Object.assign(r.f.N,values);assert.throws(()=>r.read(),/owner mismatch/);}Object.assign(r.f.N,r.scope);
 const saved=r.f.document.elementFromPoint;r.f.document.elementFromPoint=()=>r.f.document.body;assert.equal(r.read().close.hit.ready,false);assert.throws(()=>r.proof.assertNotebookText(r.read(),r.file,note,r.scope));r.f.document.elementFromPoint=saved;
 assert.equal(r.proof.currentWindows64({platform:'darwin',version:'6.0.64'}),false);assert.equal(r.proof.currentWindows64({platform:'win32',version:'6.0.63'}),false);assert.equal(r.proof.currentWindows64(),false);
 await r.proof.restoreOwnedNotebook(r.installed,r.before,r.file);assert.deepEqual(r.f.errors,[]);
});

test('Notebook cleanup handles an originally empty profile and refuses a pre-existing or changed note without deleting it',async t=>{
 const r=await currentNotebook64Fixture(t,{empty:true});await r.openText();const state=r.read(),note=await r.service.book.get(state.id),prompt=r.installed.dialog.showMessageBox;
 const forged={...r.before,notes:[note]};await assert.rejects(r.proof.restoreOwnedNotebook(r.installed,forged,r.file),/Never remove a pre-existing note/);assert.equal(r.installed.dialog.showMessageBox,prompt);assert.deepEqual(await r.service.book.get(note.id),note);
 const badFile={...r.file,title:'Different owned title'};await assert.rejects(r.proof.restoreOwnedNotebook(r.installed,r.before,badFile));assert.equal(r.installed.dialog.showMessageBox,prompt);assert.deepEqual(await r.service.book.get(note.id),note);
 const restored=await r.proof.restoreOwnedNotebook(r.installed,r.before,r.file);assert.deepEqual(await r.service.book.state(),r.before.state);assert.deepEqual(restored.notesAfter,[]);assert.equal(r.f.$('#notebook-button').getAttribute('aria-expanded'),'false');assert.equal(r.installed.dialog.showMessageBox,prompt);assert.deepEqual(r.f.errors,[]);
});

const SOURCE30_FEEDBACK_BASELINE=" async function baseline(name,page,target=browser){let before;await until(async()=>{const value=await rendererSample(null,page.id),bounds=page.bounds?{...page.bounds}:null;if(!value.ui.slot||!page.visible||!bounds||value.ui.activeWidgetCount)return false;const expected=downloadNativeBounds(value.ui.slot,target.mouseRoundedPanes);if(!['x','y','width','height'].every(key=>bounds[key]===expected[key]))return false;before={ui:value.ui,native:{tabId:page.id,bounds}};return true;},name+' original page viewport');return before;}\n async function start(name,page,service=libraryService,target=browser){const before=await baseline(name,page,target),ids=new Set(service.library.data.downloads.map(row=>row.id));page.view.webContents.downloadURL(root+'/download/'+name);let row;await until(()=>{row=service.library.data.downloads.find(item=>!ids.has(item.id)&&item.url===root+'/download/'+name);return row;},name+' native DownloadItem');downloadBaselines.set(row.id,before);return row;}";

// Keep this installed feedback fixture in the existing mandatory library suite.
// DOM task ordering, CSS box arithmetic and native acknowledgement are modeled;
// production browsing/onSidebar/applySide and the installed wait/start run intact.
async function feedbackLibraryReturnScene(){
 let onSidebar;const f=fixture({platform:'win32',onSidebar:value=>onSidebar(value)}),browser=fs.readFileSync(path.join(__dirname,'mouse/browser.js'),'utf8'),line=browser.split('\n').find(value=>value.includes('const browsing=createMouseBrowsing(')),apply=browser.split('\n').find(value=>value.startsWith(' function applySide(){'));
 assert.ok(line&&apply);const callback=line.slice(line.indexOf('onSidebar:')+'onSidebar:'.length,line.lastIndexOf('});'));
 const css=fs.readFileSync(path.join(__dirname,'mouse/mac-polish.css'),'utf8'),gaps=fs.readFileSync(path.join(__dirname,'mouse/mouse-633.css'),'utf8'),gap=require('./mouse/appearance.js').gap({paneMode:'rounded'});
 assert.match(css,/#library-dialog:not\(\[open\]\)\{display:none\}/);assert.match(gaps,/#workspace \.divider\[data-axis=x\],#workspace \.ai-divider\{width:var\(--workspace-gap\)\}/);assert.equal(gap,6);
 const nodes=new Map(),get=selector=>{let node=f.$(selector)||nodes.get(selector);if(!node){node=f.document.createElement('div');nodes.set(selector,node);}return node;},dialog=f.$('#library-dialog'),divider=f.document.createElement('div'),aiDivider=f.document.createElement('div'),settingsDivider=f.document.createElement('div'),events=[],model={libraryOpen:false,settingsOpen:false,flashOpen:false,aiOpen:false,focusAI:false,focusPane:'',classicTabId:'',libraryWidth:380,settingsWidth:760,flashWidth:420,aiWidth:240,aiId:''};
 get('#workspace').clientWidth=1320;
 const context={document:f.document,$:get,m:model,libraryDivider:divider,settingsDivider,aiDivider,settingsOverlay:{enabled:true},L:{clamp:(v,a,b)=>Math.min(b,Math.max(a,v))},aiFocusBusy:false,roomTabsUI:null,settingsUI:null,flashUI:null,MouseWindowIcons:{renderFullscreen(){}},aiPanel:{sync(){}},accessSwitches:{sync(){}},chromeControls:null,syncAIPreview(){},snapPaneLayout(){},requestLayout(){},tab:()=>null,save(){}};
 vm.createContext(context);vm.runInContext(apply+'\nglobalThis.onSidebar='+callback+';applySide();',context);onSidebar=context.onSidebar;
 // HTML dialog.close removes open immediately and queues its close event.
 // The original test DOM dispatches synchronously; model the real queue here.
 dialog.close=()=>{if(!dialog.open)return;dialog.open=false;events.push(()=>dialog.dispatchEvent({type:'close'}));};
 const slot=()=>({x:0,y:74,width:1320-(dialog.open?parseFloat(dialog.style.width):0)-(divider.hidden?0:gap),height:752}),launches=[],service={library:{data:{downloads:[]}}},page={id:'owned-feedback-page',visible:true,bounds:slot(),view:{webContents:{downloadURL(url){launches.push({url,slot:slot(),bounds:{...page.bounds}});service.library.data.downloads.push({id:'unknown-'+launches.length,url});}}}},target={mouseRoundedPanes:true},reference={activity:{tabId:page.id},ui:{slot:slot()},native:{tabId:page.id,bounds:{...page.bounds}}};
 await f.open('downloads');assert.equal(model.libraryOpen,true);assert.equal(divider.hidden,false);page.bounds=slot();assert.equal(page.bounds.width,934);
 f.ui.close();assert.equal(dialog.open,false);assert.equal(model.libraryOpen,true);assert.equal(divider.hidden,false);assert.equal(slot().width,1314);page.bounds=slot();
 return{f,dialog,divider,model,events,page,target,reference,slot,launches,service,active:0};
}
function feedbackBaselineHarness(scene,{old=false,automatic=false}={}){
 const source=fs.readFileSync(path.join(__dirname,'mouse-630-feedback-smoke.cjs'),'utf8'),start=source.indexOf(' async function baseline('),end=source.indexOf('\n async function picture(',start),untilStart=source.indexOf('async function until('),untilEnd=source.indexOf('\nfunction downloadRowSample(',untilStart);assert.ok(start>=0&&end>start&&untilStart>=0&&untilEnd>untilStart);
 const {downloadNativeBounds}=require('./mouse-630-feedback-smoke.cjs'),timers=[],delays=[],baselines=new Map();let observations=0;
 const context={assert,browser:scene.target,libraryService:scene.service,root:'http://127.0.0.1:43123',downloadBaselines:baselines,downloadNativeBounds,rendererSample:async(_id,owner)=>{assert.equal(owner,scene.page.id);observations++;return{ui:{slot:scene.slot(),activeWidgetCount:scene.active}};},sleep:async ms=>{delays.push(ms);if(!automatic)await new Promise(resolve=>timers.push(resolve));}};
 const api=vm.runInNewContext('(()=>{'+source.slice(untilStart,untilEnd)+'\n'+(old?SOURCE30_FEEDBACK_BASELINE:source.slice(start,end))+'return{baseline,start};})()',context);
 return{...api,source,baselines,delays,get observations(){return observations;},async advance(){assert.ok(timers.length,'Original polling sleep is pending');timers.shift()();await tick();}};
}
function runningFeedbackUI(slot){
 return{placement:'bottom',topDownloadCount:0,slot:{...slot,height:slot.height-22},pane:{x:slot.x,y:46,width:slot.width,height:780},activeWidgetCount:1,pill:{hidden:false,bounds:{x:slot.x,y:810,width:slot.width,height:16},text:'',radius:'999px',trackColor:'rgb(83, 207, 139)',fillColor:'rgb(7, 130, 60)'}};
}
test('download baseline waits for the same acknowledged page after the real queued library close event',async()=>{
 const {assertDownloadPaneGeometry}=require('./mouse-630-feedback-smoke.cjs'),oldScene=await feedbackLibraryReturnScene(),original=feedbackBaselineHarness(oldScene,{old:true});
 const oldRow=await original.start('unknown',oldScene.page,oldScene.service,oldScene.target,oldScene.reference);assert.equal(oldScene.launches.length,1);assert.equal(original.baselines.get(oldRow.id).ui.slot.width,1314);
 oldScene.events.shift()();assert.equal(oldScene.model.libraryOpen,false);assert.equal(oldScene.divider.hidden,true);assert.equal(oldScene.slot().width,1320);
 assert.throws(()=>assertDownloadPaneGeometry(runningFeedbackUI(oldScene.slot()),original.baselines.get(oldRow.id).ui,true),error=>error.code==='ERR_ASSERTION'&&/The owning page retains width: 1320 vs 1314/.test(error.message));
 const scene=await feedbackLibraryReturnScene(),current=feedbackBaselineHarness(scene);let complete=false;
 const started=current.start('unknown',scene.page,scene.service,scene.target,scene.reference).then(row=>{complete=true;return row;});await tick();assert.equal(complete,false);assert.equal(scene.launches.length,0);
 scene.events.shift()();assert.equal(scene.slot().width,1320);assert.equal(scene.page.bounds.width,1314);await current.advance();assert.equal(complete,false,'Closed DOM alone cannot replace actual native acknowledgement');assert.equal(scene.launches.length,0);
 scene.page.bounds=scene.slot();await current.advance();const row=await started;assert.equal(complete,true);assert.equal(scene.launches.length,1);assert.equal(scene.launches[0].slot.width,1320);
 const before=current.baselines.get(row.id);assert.deepEqual(clone(before.native),scene.reference.native);assert.deepEqual(clone(before.ui.slot),scene.reference.ui.slot);assertDownloadPaneGeometry(runningFeedbackUI(scene.slot()),before.ui,true);
 assert.ok(current.delays.every(ms=>ms===25));assert.match(current.source,/const knownComplete=await sample\('known',first\.id,'completed'\)/);assert.match(current.source,/start\('unknown',normalPage,libraryService,browser,knownComplete\)/);
});
test('download return baseline refuses changed owners, geometry, active widgets and stale native bounds within its original budget',async()=>{
 const reference={activity:{tabId:'owned-feedback-page'},ui:{slot:{x:0,y:74,width:1320,height:752}},native:{tabId:'owned-feedback-page',bounds:{x:0,y:74,width:1320,height:752}}};
 function scene(){let box={...reference.ui.slot};return{target:{mouseRoundedPanes:true},service:{library:{data:{downloads:[]}}},page:{id:'owned-feedback-page',visible:true,bounds:{...box}},reference:clone(reference),active:0,slot:()=>box,change:fn=>fn(box)};}
 for(const key of ['x','y','width','height']){
  const f=scene();f.change(box=>box[key]+=1);f.page.bounds={...f.slot()};const h=feedbackBaselineHarness(f,{automatic:true});await assert.rejects(h.baseline('closed',f.page,f.target,f.reference),/feedback timeout: closed original page viewport/);assert.equal(h.delays.length,360);assert.ok(h.delays.every(ms=>ms===25));
 }
 for(const change of [f=>f.active=1,f=>f.page.visible=false,f=>f.page.bounds.width--,f=>f.change(box=>box.width=NaN),f=>f.change(box=>box.width+=1/32)]){
  const f=scene();change(f);const h=feedbackBaselineHarness(f,{automatic:true});await assert.rejects(h.baseline('closed',f.page,f.target,f.reference),/feedback timeout/);assert.equal(h.delays.length,360);
 }
 for(const change of [f=>f.reference.native.tabId='foreign',f=>f.reference.activity.tabId='foreign',f=>f.reference.ui.slot.width=NaN,f=>f.reference.native.bounds.height=Infinity]){
  const f=scene();change(f);const h=feedbackBaselineHarness(f,{automatic:true});await assert.rejects(h.baseline('closed',f.page,f.target,f.reference),error=>error.code==='ERR_ASSERTION');assert.equal(h.observations,0);assert.equal(h.delays.length,0);
 }
 const exact=scene(),same=feedbackBaselineHarness(exact,{automatic:true});assert.deepEqual(clone((await same.baseline('closed',exact.page,exact.target,exact.reference)).native),reference.native);
 const fractional=scene();fractional.change(box=>box.width+=1/128);assert.equal((await feedbackBaselineHarness(fractional,{automatic:true}).baseline('closed',fractional.page,fractional.target,fractional.reference)).ui.slot.width,1320+1/128);
 const legacy=scene();legacy.change(box=>box.width=1314);legacy.page.bounds={...legacy.slot()};assert.equal((await feedbackBaselineHarness(legacy,{automatic:true}).baseline('unrelated',legacy.page,legacy.target)).ui.slot.width,1314);
});
