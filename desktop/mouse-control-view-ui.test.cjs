'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto'),createDOM=require('./testfixtures/mouse-account-dom.cjs');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(role){
 const document=createDOM(),prototype=Object.getPrototypeOf(document.body),calls=[];
 Object.defineProperty(prototype,'parentNode',{configurable:true,get(){return this.parentElement;}});
 Object.defineProperty(prototype,'classList',{configurable:true,get(){const node=this;return{add(...names){node.className=[...new Set([...node.className.split(/\s+/).filter(Boolean),...names])].join(' ');}};}});
 prototype.add=function(node){this.append(node);};prototype.prepend=function(...nodes){this.replaceChildren(...nodes,...this.children);};
 document.documentElement.lang='ru';document.body.innerHTML='<section id="tiles"></section>';
 const context={document,Intl,Date,URL,TextEncoder,crypto,MouseCountries:['RU','US'],Option:function(text,value){const option=document.createElement('option');option.textContent=text;option.value=value;return option;}};
 vm.createContext(context);for(const filename of ['control-ops.js','control-tiles.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'mouse',filename),'utf8'),context);
 const tile={id:'fixture-tile',label:'Пример',url:'https://example.invalid/partner',icon:'М',category:'Тесты',campaign:'sample',partner:true};
 const response=country=>({country,tiles:[tile],draft:[{...tile,label:'Черновик'}],clicks:{'fixture-tile':4},revision:4,publishedRevision:3,inherited:false,countries:['RU'],history:[{revision:3,at:1700000000000},{revision:2,at:1699990000000}]});
 const dispose=context.MouseTilesEditor.mount(document.querySelector('#tiles'),async(action,payload)=>{calls.push({action,payload});return response(payload.country);},{role});
 return{document,calls,dispose,$:selector=>document.querySelector(selector),buttons:()=>document.querySelectorAll('button')};
}
test('viewer recommendations show country sets, draft details, click counts and history without editing controls',async()=>{
 const f=fixture('viewer');await tick();assert.match(f.$('#tiles').textContent,/просмотр/);assert.match(f.$('#tiles').textContent,/Черновик/);assert.match(f.$('#tiles').textContent,/Клики 4/);assert.match(f.$('#tiles').textContent,/sample/);assert.match(f.$('#tiles').textContent,/История публикаций/);
 assert.equal(f.$('#tiles').querySelectorAll('input,textarea').length,0);assert.deepEqual(f.buttons().map(button=>button.textContent),['Обновить']);
 const select=f.$('select');select.value='RU';select.onchange();await tick();assert.deepEqual(f.calls.map(call=>[call.action,call.payload.country]),[['control-tiles','*'],['control-tiles','RU']]);
 f.buttons()[0].onclick();await tick();assert.ok(f.calls.every(call=>call.action==='control-tiles'));f.dispose();assert.equal(f.$('#tiles').textContent,'');
});
test('owner recommendations retain editing and an explicit confirmation before publication',async()=>{
 const f=fixture('owner');await tick();assert.ok(f.$('#tiles').querySelectorAll('input').length>0);
 const publish=f.buttons().find(button=>button.textContent==='Опубликовать');assert.ok(publish);publish.onclick();assert.equal(f.calls.length,1);
 const confirm=f.buttons().find(button=>button.textContent==='Подтвердить');assert.ok(confirm);confirm.onclick();await tick();assert.equal(f.calls.at(-1).action,'control-edit');assert.equal(f.calls.at(-1).payload.action,'publish');assert.equal(f.calls.at(-1).payload.revision,4);
 f.dispose();assert.equal(f.$('#tiles').textContent,'');
});
