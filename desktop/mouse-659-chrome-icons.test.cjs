'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const vm=require('node:vm'),createDOM=require('./testfixtures/mouse-account-dom.cjs');
const root=path.join(__dirname,'mouse'),icons=require('./mouse/chrome-icons.js'),manifest=JSON.parse(fs.readFileSync(path.join(root,'icons/mingcute-sources.json'),'utf8'));
const hash=(value,type='sha256')=>crypto.createHash(type).update(value).digest('hex');
test('desktop SVG geometry is the exact pinned MingCute source with its license',()=>{
 assert.equal(manifest.commit,'9dc7d3ad074fb16477096a6a8109a6467d0e2fe3');assert.equal(manifest.version,'3.1.0');assert.equal(manifest.license,'Apache-2.0');
 assert.equal(hash(fs.readFileSync(path.join(root,'icons/mingcute-LICENSE.txt'))),'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30');
 assert.equal(manifest.icons.length,Object.keys(icons.paths).length);
 for(const item of manifest.icons){
  const body=icons.paths[item.name];assert.match(body,/^(?:<path\s[^>]*\/>)+$/);assert.doesNotMatch(body,/<(?:script|foreignObject)|\bon\w+=|href\s*=/i);
  const original=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" fill="currentColor" viewBox="0 0 24 24">'+body+'</svg>');
  assert.equal(hash(original),item.sha256,item.source);assert.equal(hash(Buffer.concat([Buffer.from('blob '+original.length+'\0'),original]),'sha1'),item.blob,item.source);
 }
});
test('Flash, Port, theme and add-window use the same path data as Android',()=>{
 for(const [name,resource]of [['flash','home_flash'],['port','home_cast'],['theme','home_theme'],['addWindow','home_add_window']]){
  const android=fs.readFileSync(path.join(__dirname,'home-android/app/src/main/res/drawable/'+resource+'.xml'),'utf8');
  assert.deepEqual([...icons.paths[name].matchAll(/\bd="([^"]+)"/g)].map(m=>m[1]),[...android.matchAll(/android:pathData="([^"]+)"/g)].map(m=>m[1]),name);
 }
 assert.notEqual(icons.paths.expand,icons.paths.restore);assert.match(icons.svg('restore'),/data-mingcute="restore"/);
});
test('Mac archive folders reuse their glyphs and keep the screenshot action unchanged',()=>{
 const document=createDOM(),names={history:'history',searches:'search',bookmarks:'bookmark',downloads:'download',captures:'folder'};
 document.body.innerHTML=Object.keys(names).map(name=>'<button data-library="'+name+'"><span class="library-glyph" data-tone="owned"><svg><path d="M0 0"/></svg></span></button>').join('')+'<span data-library-heading="captures"><span class="library-glyph"><svg><path d="M0 0"/></svg></span></span><button id="screenshot-button" data-action="screenshot"><svg><path d="M0 0"/></svg></button>';
 document.getElementById=id=>document.querySelector('#'+id);
 // This small fixture implements only the two scoped child selectors used by
 // the decorator. The shipped Chromium gate checks the actual browser DOM.
 for(const button of document.querySelectorAll('button')){
  const original=button.querySelector.bind(button);button.querySelector=selector=>selector===':scope>svg'?button.children.find(node=>node.tagName==='SVG')||null:selector===':scope>.library-glyph>svg'?button.children.find(node=>node.className==='library-glyph')?.children.find(node=>node.tagName==='SVG')||null:original(selector);
 }
 const wrappers=document.querySelectorAll('.library-glyph'),originals=wrappers.map(node=>node.querySelector('svg')),heading=document.querySelector('[data-library-heading=captures] svg'),screenshot=document.querySelector('#screenshot-button svg');
 const context=vm.createContext({document,MouseNative:{platform:'darwin'},MouseChromeIcons:icons,MutationObserver:class{observe(){}takeRecords(){return[];}},queueMicrotask});
 vm.runInContext(fs.readFileSync(path.join(root,'chrome-icons-ui.js'),'utf8'),context);
 for(let i=0;i<3;i++)context.MouseChromeIconsUI.apply();
 const buttons=document.querySelectorAll('[data-library]');
 for(const [index,button]of buttons.entries()){
  assert.equal(button.querySelectorAll('svg').length,1);assert.equal(button.querySelector('.library-glyph'),wrappers[index]);assert.equal(button.querySelector('svg'),originals[index]);
  assert.equal(originals[index].dataset.mingcute,names[button.dataset.library]);assert.equal(originals[index].style.fill,'currentColor');assert.equal(originals[index].style.stroke,'none');
 }
 assert.equal(document.querySelector('[data-library-heading=captures] svg'),heading);assert.equal(heading.dataset.mingcute,'folder');
 assert.equal(document.querySelector('#screenshot-button svg'),screenshot);assert.equal(screenshot.dataset.mingcute,'capture');
});

test('T+ composes the exact text and add icons once while keeping the existing zoom button',()=>{
 const document=createDOM();document.body.innerHTML='<button id="global-zoom-button" title="Масштаб страниц" aria-label="Масштаб страниц"><svg><path d="M0 0"/></svg></button>';
 document.getElementById=id=>document.querySelector('#'+id);
 const button=document.getElementById('global-zoom-button'),originalSvg=button.querySelector('svg'),originalQuery=button.querySelector.bind(button);
 button.querySelector=selector=>selector===':scope>svg'?button.children.find(node=>node.tagName==='SVG')||null:selector===':scope>.library-glyph>svg'?null:originalQuery(selector);
 const handler=()=>{};button.onclick=handler;
 const context=vm.createContext({document,MouseNative:{platform:'darwin'},MouseChromeIcons:icons,MutationObserver:class{observe(){}takeRecords(){return[];}},queueMicrotask});
 vm.runInContext(fs.readFileSync(path.join(root,'chrome-icons-ui.js'),'utf8'),context);
 for(let i=0;i<5;i++)context.MouseChromeIconsUI.apply();
 assert.equal(document.getElementById('global-zoom-button'),button);assert.equal(button.onclick,handler);assert.equal(button.querySelector('svg'),originalSvg);
 const paths=svg=>svg.querySelectorAll('path').map(node=>node.getAttribute('d')),expected=name=>[...icons.paths[name].matchAll(/\bd="([^"]+)"/g)].map(match=>match[1]);
 assert.equal(originalSvg.dataset.mingcute,'text');assert.deepEqual(paths(originalSvg),expected('text'));
 const plus=button.querySelector('.mouse-text-plus');assert.equal(button.querySelectorAll('.mouse-text-plus').length,1);assert.equal(button.querySelectorAll('svg').length,2);
 assert.equal(plus.getAttribute('aria-hidden'),'true');assert.equal(plus.querySelector('svg').dataset.mingcute,'add');assert.deepEqual(paths(plus.querySelector('svg')),expected('add'));
 assert.equal(button.getAttribute('aria-label'),'Масштаб страниц');assert.equal(button.getAttribute('title'),'Масштаб страниц');
});

test('the actual pane template clones complete glyphs that survive live reload and fullscreen sync',()=>{
 const document=createDOM(),markup=/<template id="pane-template">([\s\S]*?)<\/template>/.exec(fs.readFileSync(path.join(root,'index.html'),'utf8'));
 assert.ok(markup);const template=document.createElement('template');template.id='pane-template';template.setAttribute('id','pane-template');
 // Keep the template content outside document queries, as in the browser.
 // Clone the small fixture's attributes/children; Chromium clone behavior is
 // also exercised by the existing full-shell switch diagnostic/native gate.
 template.content=document.createElement('fragment');template.content.innerHTML=markup[1];document.body.append(template);
 const proto=Object.getPrototypeOf(document.body),query=proto.querySelector;
 proto.querySelector=function(selector){if(selector===':scope>svg')return this.children.find(node=>node.tagName==='SVG')||null;if(selector===':scope>.library-glyph>svg')return this.children.find(node=>node.className==='library-glyph')?.children.find(node=>node.tagName==='SVG')||null;return query.call(this,selector);};
 proto.prepend=function(node){if(node.parentElement)node.parentElement.children=node.parentElement.children.filter(child=>child!==node);node.parentElement=this;this.children.unshift(node);};
 Object.defineProperty(proto,'firstElementChild',{get(){return this.children.find(node=>node.nodeType===1)||null;}});
 Object.defineProperty(proto,'classList',{get(){const node=this;return{contains:name=>node.className.split(/\s+/).includes(name),add(...names){node.setAttribute('class',[...new Set([...node.className.split(/\s+/).filter(Boolean),...names])].join(' '));},remove(...names){node.setAttribute('class',node.className.split(/\s+/).filter(name=>name&&!names.includes(name)).join(' '));},toggle(name,on){if(on===undefined)on=!this.contains(name);on?this.add(name):this.remove(name);return on;}};}});
 document.getElementById=id=>document.querySelector('#'+id);document.addEventListener=()=>{};document.removeEventListener=()=>{};
 const clone=node=>{if(node.nodeType===3)return{nodeType:3,data:node.data,children:[],parentElement:null};const copy=document.createElement(node.localName);for(const [key,value]of Object.entries(node.attrs))copy.setAttribute(key,value);Object.assign(copy.dataset,node.dataset);for(const key of ['fill','stroke'])if(node.style[key]!==undefined)copy.style[key]=node.style[key];for(const child of node.children)copy.append(clone(child));return copy;};
 const metadata=node=>node.querySelectorAll('button,input').map(button=>Object.fromEntries(['data-pane-action','title','aria-label','autocomplete','spellcheck','placeholder'].map(name=>[name,button.getAttribute(name)])));
 const originalMetadata=metadata(template.content),templatePane=template.content.querySelector('.pane'),fullscreen=template.content.querySelector('[data-pane-action=fullscreen]');
 const context=vm.createContext({document,MouseNative:{platform:'win32'},MouseChromeIcons:icons,MutationObserver:class{observe(){}takeRecords(){return[];}},queueMicrotask,setTimeout,clearTimeout});
 vm.runInContext(fs.readFileSync(path.join(root,'mouse-616-ui.js'),'utf8'),context);
 vm.runInContext(fs.readFileSync(path.join(root,'chrome-icons-ui.js'),'utf8'),context);
 const paths=svg=>svg.querySelectorAll('path').map(node=>node.getAttribute('d')),expected=name=>[...icons.paths[name].matchAll(/\bd="([^"]+)"/g)].map(match=>match[1]);
 for(const name of ['back','forward','reload']){const button=template.content.querySelector('[data-pane-action='+name+']'),svg=button.querySelector('svg');assert.ok(svg,'The detached '+name+' glyph must already exist before cloning');assert.equal(svg.dataset.mingcute,name);assert.deepEqual(paths(svg),expected(name));}
 assert.equal(fullscreen.dataset.fullscreenIcon,'expand');const templateFullscreen=fullscreen.querySelector('svg');assert.equal(templateFullscreen.dataset.mingcute,'expand');assert.deepEqual(paths(templateFullscreen),expected('expand'));
 assert.equal(template.content.querySelector('[data-pane-action=reload] svg').classList.contains('mouse-reload-glyph'),true);assert.deepEqual(metadata(template.content),originalMetadata);
 assert.equal(document.querySelector('.pane'),null,'Detached template controls do not participate in live queries');
 const stage=document.createElement('main');stage.setAttribute('id','stage');document.body.append(stage);const panes=[];
 for(const id of ['p1','p2']){const pane=clone(templatePane);pane.setAttribute('data-pane',id);stage.append(pane);panes.push(pane);}
 const allButtons=panes.flatMap(pane=>pane.querySelectorAll('button')),handlers=allButtons.map(button=>button.onclick=()=>button.dataset.paneAction),glyphs=panes.map(pane=>['back','forward','reload','fullscreen'].map(name=>pane.querySelector('[data-pane-action='+name+'] svg')));
 const model={slots:{p1:'first',p2:'second'},active:'p1',classicTabId:'',appearance:{}};
 const controls=context.createMouseChromeControls({model,tab:id=>({id,loading:id==='second'}),doc:document,clock:()=>0});
 for(const pane of panes)context.MouseWindowIcons.renderFullscreen(pane.querySelector('[data-pane-action=fullscreen]'),false);
 controls.sync();context.MouseChromeIconsUI.apply();context.MouseChromeIconsUI.apply();
 for(const [i,pane]of panes.entries()){
  assert.deepEqual(metadata(pane),originalMetadata);
  for(const [j,name]of ['back','forward','reload','fullscreen'].entries())assert.equal(pane.querySelector('[data-pane-action='+name+'] svg'),glyphs[i][j],'Live sync must reuse the cloned '+name+' glyph');
  const reload=pane.querySelector('[data-pane-action=reload]');assert.equal(reload.disabled,false);assert.equal(reload.getAttribute('aria-busy'),String(i===1));assert.equal(reload.querySelectorAll('.mouse-reload-glyph').length,1);
 }
 for(const [i,button]of allButtons.entries())assert.equal(button.onclick,handlers[i]);
 const live=panes[0].querySelector('[data-pane-action=fullscreen]');
 for(const active of [true,false]){context.MouseWindowIcons.renderFullscreen(live,active);context.MouseChromeIconsUI.apply();const name=active?'restore':'expand';assert.equal(live.dataset.fullscreenIcon,name);assert.equal(live.querySelector('svg').dataset.mingcute,name);assert.deepEqual(paths(live.querySelector('svg')),expected(name));}
 assert.equal(fullscreen.dataset.fullscreenIcon,'expand');assert.equal(fullscreen.querySelector('svg'),templateFullscreen);assert.deepEqual(metadata(template.content),originalMetadata);controls.dispose();
});
