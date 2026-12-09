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
