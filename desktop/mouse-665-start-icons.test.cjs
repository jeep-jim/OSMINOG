'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {create,imageData}=require('./mouse/start-icons.js'),{createIcons}=require('./mouse-library-icons.cjs');
const turn=()=>new Promise(setImmediate),data='data:image/png;base64,aWNvbg==';
function fixture(request,platform='darwin'){
 const images=[],calls=[];
 function node(){return{dataset:{},isConnected:true,children:[],innerHTML:'',replaceChildren(...children){this.children=children;this.innerHTML='';}};}
 const document={createElement(tag){assert.equal(tag,'img');const listeners={};const image={addEventListener(type,callback){listeners[type]=callback;},emit(type){listeners[type]?.();}};images.push(image);return image;}};
 let time=1000;const icons=create({document,platform,now:()=>time,request:async(...args)=>{calls.push(args);return request?request(...args):data;}});
 return{icons,images,calls,node,tick:value=>time+=value};
}
test('Google uses the exact four Android brand paths locally; no network or text initial',async()=>{
 const f=fixture(),box=f.node();f.icons.provider('google',box);await turn();
 assert.equal(f.images[0].src,'search-providers/google.svg');assert.deepEqual(f.calls,[]);assert.match(box.innerHTML,/<svg/);
 f.images[0].emit('load');assert.equal(box.children[0],f.images[0]);assert.equal(box.dataset.provider,'google');
 const android=fs.readFileSync(require.resolve('./home-android/app/src/main/res/drawable/home_google.xml'),'utf8');
 const svg=fs.readFileSync(require.resolve('./mouse/search-providers/google.svg'),'utf8');
 assert.deepEqual([...svg.matchAll(/fill="([^"]+)" d="([^"]+)"/g)].map(row=>row.slice(1)),[...android.matchAll(/android:fillColor="([^"]+)" android:pathData="([^"]+)"/g)].map(row=>row.slice(1)));
 assert.match(svg,/viewBox="0 0 24 24"/);assert.doesNotMatch(svg,/<text|<script|filter=/);
});
test('saved favicons decode before replacing the neutral icon and do not request the site',async()=>{
 const f=fixture(),box=f.node();f.icons.site({url:'https://mouse.black/',favicon:data},box);await turn();
 assert.deepEqual(f.calls,[]);assert.equal(box.dataset.mouseSite,'true');assert.match(box.innerHTML,/<circle/);assert.equal(box.children.length,0);
 f.images[0].emit('load');assert.equal(box.children[0],f.images[0]);assert.equal(f.images[0].alt,'');assert.equal(f.images[0].draggable,false);
});
test('Windows retains the own-site icon marker and clears it for another site',async()=>{
 const f=fixture(undefined,'win32'),box=f.node();f.icons.site({url:'https://mouse.black/',favicon:data},box);await turn();
 assert.equal(box.dataset.mouseSite,'true');f.icons.site({url:'https://example.invalid/',favicon:data},box);await turn();assert.equal(box.dataset.mouseSite,undefined);
});
test('a failed image or an unavailable icon leaves a graphic fallback',async()=>{
 const f=fixture(),box=f.node();f.icons.site({url:'https://missing.invalid/'},box);await turn();f.images[0].emit('error');
 assert.match(box.innerHTML,/<svg/);assert.deepEqual(box.children,[]);
 const unavailable=fixture(()=>''),other=unavailable.node();unavailable.icons.site({url:'https://missing.invalid/'},other);await turn();
 assert.match(other.innerHTML,/<svg/);assert.equal(unavailable.images.length,0);
});
test('late provider replies and image decoding cannot overwrite a newer selection or detached owner',async()=>{
 let resolve;const f=fixture(()=>new Promise(done=>resolve=done)),box=f.node();f.icons.provider('bing',box);await turn();
 f.icons.provider('google',box);await turn();f.images[0].emit('load');resolve(data);await turn();
 assert.equal(box.children[0].src,'search-providers/google.svg');assert.equal(f.images.length,1);
 const next=f.node();f.icons.site({url:'https://example.invalid/',favicon:data},next);await turn();next.isConnected=false;f.images[1].emit('load');assert.deepEqual(next.children,[]);
});
test('one shared request serves favorite, recent and open-tab icons without rebuilding settled owners',async()=>{
 const f=fixture(),boxes=[f.node(),f.node(),f.node()],item={url:'https://example.invalid/'};for(const box of boxes)f.icons.site(item,box);await turn();
 assert.equal(f.calls.length,1);assert.equal(f.images.length,3);for(const image of f.images)image.emit('load');
 for(let n=0;n<10;n++)for(const box of boxes)f.icons.site(item,box);await turn();assert.equal(f.calls.length,1);assert.equal(f.images.length,3);
});
test('failed icon caching expires and new favicon metadata invalidates the old request',async()=>{
 const f=fixture(()=>''),item={url:'https://example.invalid/'};f.icons.site(item,f.node());await turn();f.icons.site(item,f.node());await turn();assert.equal(f.calls.length,1);
 f.tick(300001);f.icons.site(item,f.node());await turn();assert.equal(f.calls.length,2);
 f.icons.site({...item,favicon:'https://example.invalid/new.svg'},f.node());await turn();assert.equal(f.calls.length,3);
});
test('an existing failed box retries on the next show after TTL without rebuilding a settled image',async()=>{
 let available=false;const f=fixture(()=>available?data:''),box=f.node(),item={url:'https://example.invalid/'};
 f.icons.site(item,box);await turn();const fallback=box.innerHTML;f.icons.site(item,box);f.icons.refresh([box]);await turn();assert.equal(f.calls.length,1);
 available=true;f.tick(300001);f.icons.site(item,box);await turn();assert.equal(f.calls.length,2);assert.deepEqual(f.calls[1],['icon',{url:item.url,retry:true}]);assert.equal(box.innerHTML,fallback);
 f.images[0].emit('load');const image=box.children[0];f.tick(300001);f.icons.refresh([box],{force:true});f.icons.site(item,box);await turn();assert.equal(f.calls.length,2);assert.equal(box.children[0],image);
});
test('online retries failed existing boxes once per key and leaves pending, loaded and detached owners alone',async()=>{
 let available=false;const f=fixture(()=>available?data:''),boxes=[f.node(),f.node()],detached=f.node();for(const box of [...boxes,detached])f.icons.provider('bing',box);await turn();
 detached.isConnected=false;available=true;f.icons.refresh([...boxes,detached],{force:true});f.icons.refresh(boxes,{force:true});await turn();assert.equal(f.calls.length,2);assert.deepEqual(f.calls[1],['search-icon',{engine:'bing',retry:true}]);assert.equal(f.images.length,2);
 for(const image of f.images)image.emit('load');f.icons.refresh(boxes,{force:true});await turn();assert.equal(f.calls.length,2);assert.equal(detached.children.length,0);
});
test('a same-box decode failure can retry a cached response after TTL',async()=>{
 const f=fixture(),box=f.node();f.icons.provider('bing',box);await turn();f.images[0].emit('error');f.tick(300001);f.icons.refresh([box]);await turn();assert.equal(f.calls.length,2);f.images[1].emit('load');assert.equal(box.children[0],f.images[1]);
});
test('online during a pending request permits one retry after failure without concurrent duplicate loads',async()=>{
 let release;const f=fixture(()=>f.calls.length===1?new Promise(resolve=>release=resolve):data),box=f.node();f.icons.provider('bing',box);await turn();
 f.icons.refresh([box],{force:true});await turn();assert.equal(f.calls.length,1);release('');await turn();assert.equal(f.calls.length,2);f.images[0].emit('load');assert.equal(box.children[0],f.images[0]);
});
test('a later retry for another failed box joins the already pending retry of its shared key',async()=>{
 let release;const f=fixture(()=>f.calls.length===1?'':new Promise(resolve=>release=resolve)),a=f.node(),b=f.node();f.icons.provider('bing',a);f.icons.provider('bing',b);await turn();
 f.icons.refresh([a],{force:true});await turn();f.icons.refresh([b],{force:true});await turn();assert.equal(f.calls.length,2);release(data);await turn();assert.equal(f.images.length,2);
});
test('large start pages keep at most three pending icon requests',async()=>{
 let active=0,maximum=0;const releases=[];const f=fixture(()=>{active++;maximum=Math.max(maximum,active);return new Promise(resolve=>releases.push(()=>{active--;resolve('');}));});
 for(let n=0;n<15;n++)f.icons.site({url:'https://example.invalid/'+n},f.node());await turn();assert.equal(active,3);
 while(f.calls.length<15||active){releases.splice(0).forEach(release=>release());await turn();}assert.equal(maximum,3);assert.equal(f.calls.length,15);
});
test('raw external URLs and arbitrary data cannot bypass the bounded favicon loader',()=>{
 for(const value of ['https://example.invalid/','file:///private/icon.png','javascript:alert(1)','data:text/html;base64,aA==','data:image/png;base64,'+'a'.repeat(175001),null,{}])assert.equal(imageData(value),false);
 assert.equal(imageData(data),true);
});
test('provider icon requests resolve only known IDs to their own favicon without credentials and are cached',async()=>{
 const calls=[],svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/></svg>');
 const icons=createIcons({app:{},browser:{session:{async fetch(url,options){calls.push({url,options});let read=false;return{ok:true,headers:{get:name=>name==='content-type'?'image/svg+xml':String(svg.length)},body:{getReader:()=>({read:async()=>read?{done:true}:(read=true,{value:svg,done:false}),cancel:async()=>{}})}};}}},library:{data:{}},nativeImage:{createFromBuffer:()=>({getSize:()=>({width:0,height:0}),isEmpty:()=>true})}});
 for(const id of ['https://foreign.invalid/', '../google', null, {}, 'unknown'])assert.equal(await icons.provider(id),'');assert.equal(calls.length,0);
 for(const engine of require('./mouse-search.cjs').ENGINES){const result=await icons.provider(engine.id);assert.match(result,/^data:image\/svg\+xml;base64,/);await icons.provider(engine.id);const call=calls.at(-1);assert.equal(call.url,new URL('/favicon.ico',engine.home).href);assert.equal(call.options.credentials,'omit');assert.equal(call.options.signal.aborted,false);}
 assert.equal(calls.length,12);
});
test('trusted retries bypass settled backend failures but preserve pending deduplication for providers and sites',async()=>{
 let calls=0;const responses=[],browser={session:{fetch:async()=>{calls++;return new Promise(resolve=>responses.push(resolve));}}};
 const icons=createIcons({app:{},browser,library:{data:{history:[{url:'https://example.invalid/'}]}},nativeImage:{}});
 for(const get of [retry=>icons.provider('bing',retry),retry=>icons.site('https://example.invalid/',retry)]){
  const before=calls,first=get(false);await turn();assert.equal(calls,before+1);responses.shift()({ok:false});assert.equal(await first,'');assert.equal(await get(false),'');assert.equal(calls,before+1);
  const retries=[get(true),get(true)];await turn();assert.equal(calls,before+2);responses.shift()({ok:false});assert.deepEqual(await Promise.all(retries),['','']);
 }
});
