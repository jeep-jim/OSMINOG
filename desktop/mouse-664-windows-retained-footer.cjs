'use strict';
const assert=require('node:assert/strict');
const ORDER=Object.freeze(['emoji','zoom','notebook','history','bookmarks','downloads','flash','screenshot']);
const LABELS=Object.freeze(['Эмодзи, масштаб, история, закладки, загрузки, Флэш и скриншот','Emoji, zoom, history, bookmarks, downloads, Flash and screenshot']);
const isCurrent=(platform,version)=>platform==='win32'&&version==='6.0.64';
// Serialized into the installed shell. All state comes from the real footer,
// its current controller and the existing native hit-target reader.
function readFooter(hitTarget){
 const footer=document.querySelector('#footer-library'),buttons=footer?[...footer.querySelectorAll('button')]:[],notebooks=[...document.querySelectorAll('#notebook-button')],notebook=notebooks[0],panels=[...document.querySelectorAll('#mouse-notebook')];
 const key=button=>button.id==='emoji-button'?'emoji':button.id==='global-zoom-button'?'zoom':button.id==='notebook-button'?'notebook':button.dataset.action;
 return{scope:{platform:globalThis.MouseNative?.platform,version:globalThis.MouseNative?.version},label:footer?.getAttribute('aria-label'),role:footer?.getAttribute('role'),count:buttons.length,actions:buttons.map(key),items:buttons.map(button=>({key:key(button),id:button.id||null,action:button.getAttribute('data-action'),tag:button.tagName,direct:button.parentElement===footer,unique:button.id?document.querySelectorAll('#'+button.id).length===1:true})),
  notebook:{count:notebooks.length,inLibrary:!!notebook&&notebook.parentElement===footer,hidden:notebook?.hidden,disabled:notebook?.disabled,api:typeof globalThis.MouseNative?.notebook==='function',handler:typeof notebook?.onclick==='function',label:notebook?.getAttribute('aria-label'),title:notebook?.title,controls:notebook?.getAttribute('aria-controls'),expanded:notebook?.getAttribute('aria-expanded'),panelCount:panels.length,panelRole:panels[0]?.getAttribute('role'),panelHidden:panels[0]?.hidden,private:document.documentElement.dataset.private==='true',svgCount:notebook?[...notebook.children].filter(node=>node.tagName?.toLowerCase()==='svg').length:0,hit:hitTarget(notebook)}};
}
function assertFooter(value,scope){
 assert.equal(isCurrent(scope?.platform,scope?.version),true,'Current footer contract requires exact Windows64 scope');assert.deepEqual(value.scope,{platform:'win32',version:'6.0.64'});
 assert.equal(value.role,'group');assert.ok(LABELS.includes(value.label));assert.equal(value.count,8);assert.deepEqual(value.actions,[...ORDER]);
 const ids=['emoji-button','global-zoom-button','notebook-button','history-button',null,'downloads-button','flash-button','screenshot-button'];
 assert.deepEqual(value.items,ORDER.map((key,index)=>({key,id:ids[index],action:['emoji','zoom','notebook'].includes(key)?null:key,tag:'BUTTON',direct:true,unique:true})));
 const n=value.notebook;assert.equal(n.count,1);assert.equal(n.inLibrary,true);assert.equal(n.hidden,false);assert.equal(n.disabled,false);assert.equal(n.api,true);assert.equal(n.handler,true);assert.equal(n.private,false);assert.equal(n.controls,'mouse-notebook');assert.equal(n.panelCount,1);assert.equal(n.panelRole,'dialog');assert.equal(typeof n.panelHidden,'boolean');assert.equal(n.expanded,String(!n.panelHidden));assert.equal(n.svgCount,1);assert.equal(n.label,n.title);assert.match(n.label,/^(?:Блокнот|Notebook)(?: · [1-9][0-9]*)?$/);assert.equal(n.hit?.ready,true,'The current Notebook footer control is visible, enabled and uncovered');
}
module.exports={ORDER,LABELS,isCurrent,readFooter,assertFooter};
