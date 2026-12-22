'use strict';
const {app,BrowserWindow}=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs');
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:800,height:600,webPreferences:{sandbox:true}}),wc=win.webContents;
 const html='<!doctype html><meta charset="utf-8"><aside><div style="cursor:pointer;height:36px" onclick="document.title=this.innerText">Избранное</div><input type="search" placeholder="Поиск" value="old"><div data-peer-id="7" onclick="document.title=this.innerText"><strong>Эд</strong><span>файл</span></div></aside><header data-chat-header data-conversation-id="7">Эд</header><div role="log"><div data-message-id="1" data-direction="incoming"><span data-message-text>история</span></div></div><footer data-composer><textarea></textarea><button aria-label="Отправить">Send</button></footer>';
 await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));
 const run=code=>wc.executeJavaScriptInIsolatedWorld(1494,[{code}]);
 const src=fs.readFileSync('mouse-home-controls.cjs','utf8');
 const ctrl=src.slice(src.indexOf('function pageControls('),src.indexOf('const SCRIPT='));
 const op=params=>run('('+ctrl.trim()+')('+JSON.stringify({command:'run',token:'test',until:Date.now()+5000,...params})+')');
 const rows=await op({command:'list'}),index=rows.findIndex(r=>r.caption==='Эд');
 assert(index>=0);
 assert(rows.some(r=>r.caption==='Избранное'));
 const search=rows.findIndex(r=>r.caption==='Поиск');
 assert(search>=0);
 assert(await op({action:'type',index:search,value:'Эд'}));
 assert.equal(await run('document.querySelector("input").value'),'Эд');
 await op({command:'list'});
 assert(await op({action:'click',index}));
 assert.equal(await run('document.title'),'Эдфайл');
 await op({command:'list'});
 await run('document.querySelector("aside [data-peer-id]").dataset.peerId="8"');
 assert.equal(await op({action:'click',index}),false);
 const mod=fs.readFileSync('mouse-home-session.cjs','utf8');
 const fn=mod.slice(mod.indexOf('function messengerStep('),mod.indexOf('async function messengerPage('));
 let identity;
 const step=(kind,text)=>run('('+fn+')('+JSON.stringify({kind,text,id:'test',url:wc.getURL(),until:Date.now()+5000,identity})+')');
 identity=(await step('inspect')).identity;
 assert(identity&&await step('init'));
 assert.equal((await step('poll')).incoming,'');
 const append=(id,dir,msg)=>run('document.querySelector("[role=log]").insertAdjacentHTML("beforeend",'+JSON.stringify('<div data-message-id="'+id+'" data-direction="'+dir+'"><span data-message-text>'+msg+'</span></div>')+')');
 await append(2,'incoming','привет');
 assert.equal((await step('poll')).incoming,'привет');
 assert.equal((await step('poll')).incoming,'');
 assert(await step('draft','ответ'));
 assert(await step('send','ответ'));
 await run('document.querySelector("textarea").value=""');
 await append(3,'outgoing','ответ');
 assert((await step('receipt','ответ')).echo);
 assert.equal((await step('poll')).incoming,'');
 await append(4,'incoming','ещё');
 assert.equal((await step('poll')).incoming,'ещё');
 await run('document.querySelector("header").dataset.conversationId="9"');
 assert.equal(await step('poll'),false);
 // Check post-response re-entry with a timed runner, two new messages and
 // one explicit echo per send. No network, personal content or AI account.
 const factory=mod.slice(mod.indexOf('  async function messengerRun'),mod.indexOf('  async function messengerOffer'));
 const replies=[],queue=['один','два','стоп'],prompts=[];
 const state={id:'test',a:{},b:{},messenger:{identity:'peer'},last:new Set(),abort:new AbortController(),remove:[],sent:0};
 const runner=new Function('current','lease','allowed','sleep','end','execute','exchange','messengerPage','emit','safeText',factory+';return messengerRun;')(
  state,{deadline:()=>Date.now()+10000,record(){}},()=>true,async()=>{},
  (s,why)=>{s.reason=why;for(const remove of s.remove)remove();},async()=>true,
  async({text})=>{prompts.push(text);return {answer:'ответ '+prompts.length};},
  async(p,k,args)=>{
    if(k==='poll')return {incoming:queue.shift()};
    if(k==='send')replies.push(args.text);
    if(k==='receipt')return {echo:true};
    return true;
  },()=>{},x=>!!x);
 await runner(state,'тест');
 assert.deepEqual(replies,['ответ 1','ответ 2']);
 assert.equal(state.reason,'stopped');
 assert.equal(state.sent,2);
 console.log('MESSENGER133_REENTRY_PASS');
 {
const make=i=>({messenger:{identity:String(i)},b:{i},received:0});
const state={...make(1),id:'test',a:{},abort:new AbortController(),others:[make(2)],remove:[],sent:0};
let calls=0;const replies=new Set();
const run=new Function('current','lease','allowed','sleep','end','execute','exchange','messengerPage','emit','safeText',factory+';return messengerRun;')(
state,{deadline:()=>Infinity,record(){}},()=>true,async()=>{},(s,why)=>{s.reason=why;s.abort.abort()},async()=>true,
async({text})=>{
 const channel=Number(text.match(/канал (\d+)/)[1]);
 assert(!text.includes('peer'+(3-channel)+'-'));
 return {answer:'peer'+channel+'-'+(++calls)};
},
async(p,k,args)=>{
 if(k==='poll')return {incoming:(p.count=(p.count||0)+1)>40?'стоп':'peer'+p.i+'-message'+p.count};
 if(k==='send'){assert(args.text.startsWith('peer'+p.i+'-'));assert(!replies.has(args.text));replies.add(args.text);}
 if(k==='receipt')return {echo:true};
 return true;
},()=>{},x=>!!x);
await run(state,'[ALL] тест');
assert.equal(state.sent,80);assert.equal(state.reason,'stopped');
console.log('MULTI134_PASS',state.sent);

 }
 const ext=fs.readFileSync('mouse-home-extras.cjs','utf8');
 const visual=ext.slice(ext.indexOf('  const pictures=new WeakMap()'),ext.indexOf('  function list(row,wc)'));
 const tab={visible:true,view:{webContents:wc,getBounds:()=>win.getContentBounds()}};
 const picture=new Function('browser','bank','lease','signal','electron','shellEnabled','require','ControlError',visual+';return picture')(
  {tabs:new Map([['w',tab]])},{active:1},{valid:()=>true},{aborted:false},require('electron'),true,require,Error);
 const result=await picture({id:'w',placed:true,roomId:1,site:'fixture'},wc,()=>true);
 assert(result.eligible()&&result.preview.data.length>100);
 const marked=new Function('browser','bank','lease','signal','electron','shellEnabled','require','ControlError','win',visual+';return picture')(
  {tabs:new Map([['w',tab]])},{active:1},{valid:()=>true},{aborted:false},{nativeImage:require('electron').nativeImage,screen:{getCursorScreenPoint:()=>({x:100,y:100})}},true,require,Error,
  {getContentBounds:()=>({x:0,y:0}),isFocused:()=>true,isVisible:()=>true,isMinimized:()=>false});
 tab.bounds={x:0,y:0,width:800,height:600};
 await run('document.body.insertAdjacentHTML("afterbegin",\'<button aria-pressed="true" style="position:fixed;left:0;top:0;z-index:55;width:220px;height:220px">Mouse test</button>\')');
 const cursor=await marked({id:'w',placed:true,roomId:1,site:'fixture'},wc,()=>true,true);
 assert(cursor.eligible()&&cursor.text.includes('Mouse test')&&cursor.text.includes('aria-pressed'));
 assert(cursor.preview.data.length>90);
 await run('document.body.firstElementChild.remove()');
 console.log('CURSOR141_PASS');
 const observe141=new Function('require',mod.slice(mod.indexOf('function observeFrames('))+';return observeFrames;')(require);
 const b141={active:1},abort141=new AbortController();
 let reads=0,permitted=true;
 const snap=(id)=>({png:Buffer.from('fixture-'+id),ids:[id],eligible:()=>permitted});
 const vis=observe141({browser:{mouseDesktops:{bank:b141}},rows:()=>[1,2,3].map(id=>({id,placed:true,roomId:id})),valid:()=>true,signal:abort141.signal,notify:()=>{},
  grab:async list=>snap(list[0].id),background:async r=>snap(r.id),ocr:async()=>{reads++;return []}});
 await new Promise(r=>setTimeout(r,1250));
 assert(vis.latest(1)&&vis.latest(2)&&vis.latest(3)&&reads===3&&vis.stats.frames>=6);
 b141.active=2;
 await new Promise(r=>setTimeout(r,1050));
 assert(vis.latest(2)&&vis.latest(3));
 permitted=false;assert(!vis.latest(1)&&!vis.latest(2));abort141.abort();assert(!vis.latest(3));
 console.log('ROOM141_PASS',vis.stats);
 tab.visible=false;
 assert(!result.eligible());
 console.log('MESSENGER133_PREVIEW_PASS');
 console.log('MESSENGER133_DOM_PASS'); if(process.env.MOUSE_BENCH134){
  const observe=new Function('require',mod.slice(mod.indexOf('function observeFrames('))+';return observeFrames;')(require);
  const native=require('./mouse-native-menu.node');
  const abort=new AbortController();
  const delay=ms=>new Promise(r=>setTimeout(r,ms));
  const sample=async()=>{
    const cores=require('node:os').cpus().length;
    app.getAppMetrics();const values=[];
    for(let i=0;i<10;i++){await delay(1000);const all=app.getAppMetrics();values.push(all.reduce((a,m)=>a+m.cpu.percentCPUUsage,0));}
    return {meanCPU:values.reduce((a,b)=>a+b,0)/values.length,peakCPU:Math.max(...values),cores};
  };
  await run('document.body.style.fontSize="28px";document.body.insertAdjacentHTML("afterbegin","<h1>Mouse Home 134</h1>")');
  const idle=await sample();
  const obs=observe({browser:{mouseDesktops:{bank:{active:1}}},rows:()=>[{id:'w',placed:true,roomId:1}],valid:()=>true,signal:abort.signal,notify:()=>{},
   grab:async()=>({png:(await wc.capturePage()).toPNG(),ids:['w'],eligible:()=>true}),ocr:async png=>JSON.parse(await native.readText134(png))});
  const active=await sample();
  const count=obs.latest()?.words.length||0;
  console.log('BENCH134',JSON.stringify({idle,active,...obs.stats,count}));
  abort.abort();assert(!obs.latest());assert(obs.stats.frames>=3&&count>0);
 }

 app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
