'use strict';
// Real Chromium renders the shipped TV UI. Transport here is an explicit IPC
// fixture; TCP/crypto and actual installed Mac checks are separate gates.
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const playwright=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright');
const {chromium}=require(playwright),root=path.resolve(__dirname,'../desktop/mouse'),out=path.resolve(process.env.MOUSE_TV_UI_OUTPUT||'mouse59-ui');
fs.mkdirSync(out,{recursive:true});
const fixture=String.raw`
const listeners=new Set(),calls=[];let ready=null,lang='ru',current={url:'https://example.test/film',title:'Owned film page'};
let state={available:true,blocked:false,status:'idle',device:null,capabilities:[],playback:null,lastAck:null,error:null,remembered:false,savedDevice:null,storage:'protected'};
const push=patch=>{state={...state,...patch};for(const fn of listeners)fn(structuredClone(state));};
const home={view:'home',status:'idle',url:'',title:'',fullscreen:false,positionMs:0,durationMs:0};
const native={onTv:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},tv:async(action,args={})=>{
calls.push({action,...(args.key?{key:args.key}:{}),...(args.url?{url:args.url}:{})});
if(action==='state')return structuredClone(state);
if(action==='connect'){if(!args.uri.startsWith('mouse-tv://pair?'))throw Error('invalid-pairing-link');push({status:'pairing',device:{id:'fixture-tv',name:'Mouse TV · Living room'}});return new Promise(resolve=>{ready=resolve;});}
if(action==='disconnect'){push({status:'disconnected',capabilities:[],playback:null});return structuredClone(state);}
if(action==='open-url'){push({playback:{...home,view:'page',status:'loading',url:args.url}});return{status:'accepted',state:state.playback};}
if(action==='key')return{status:'executed',state:state.playback};
throw Error('unsupported-command');}};
const ui=createMouseTvUI({N:native,show:async d=>d.showModal(),status:text=>{document.querySelector('#status').textContent=text;},locale:()=>lang,currentPage:()=>current,isPrivate:()=>state.blocked});
globalThis.fixture={calls,ui,push,setLang:async value=>{lang=value;await ui.sync();},approve:()=>{push({status:'connected',device:{id:'fixture-tv',name:'Mouse TV · Living room'},capabilities:['openUrl','loadMedia','key','media','state','revoke'],playback:home,remembered:true,savedDevice:{id:'fixture-tv',name:'Mouse TV · Living room'}});ready(structuredClone(state));},opened:()=>push({playback:{...home,view:'page',status:'opened',url:current.url}})};
`;
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/'){res.setHeader('content-type','text/html');res.end('<!doctype html><html lang="ru" data-theme="light"><meta charset="utf-8"><link rel="stylesheet" href="/tv.css"><style>:root{--panel:#f6f7f9;--bg:#e9edf3;--line:#d3d9e1;--text:#222c38;--muted:#687689;--hover:#e4e8ed} :root[data-theme=dark]{--panel:#202330;--bg:#171b27;--line:#3c4253;--text:#e7eaf0;--muted:#a1abbc;--hover:#33394b}body{font:14px system-ui;background:var(--bg);color:var(--text);margin:20px}button{font:inherit}#bar{display:flex;align-items:center;gap:12px}#bar button{border:1px solid var(--line);border-radius:10px;padding:8px;color:var(--text);background:var(--panel)}</style><div id="bar"><strong>Mouse</strong><button id="tv-button" hidden><span class="tv-tray-dot" hidden></span>TV</button></div><p id="status"></p><script src="/tv-ui.js"></script><script>'+fixture+'</script></html>');return;}
 if(!['/tv.css','/tv-ui.js'].includes(pathname)){res.writeHead(404).end();return;}res.setHeader('content-type',pathname.endsWith('.css')?'text/css':'text/javascript');res.end(fs.readFileSync(path.join(root,pathname.slice(1))));
});
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE}:{}),args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:1200,height:920}}),errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto('http://127.0.0.1:'+server.address().port);
  await page.locator('#tv-button').click();await page.locator('#tv-dialog').waitFor({state:'visible'});assert.equal(await page.locator('.tv-key-up').isDisabled(),true);
  await page.screenshot({path:path.join(out,'tv-connect-light.png')});
  await page.locator('#tv-pair-uri').fill('mouse-tv://pair?v=fixture');await page.locator('.tv-pair-form button').click();await page.getByText('Подтвердите подключение на телевизоре',{exact:true}).waitFor();assert.equal(await page.locator('#tv-pair-uri').inputValue(),'');assert.equal(await page.locator('.tv-key-ok').isDisabled(),true);
  await page.evaluate(()=>fixture.approve());await page.waitForFunction(()=>!document.querySelector('.tv-key-ok').disabled);await page.locator('.tv-close').click();
  assert.equal(await page.evaluate(()=>fixture.calls.filter(x=>x.action==='disconnect').length),0);await page.locator('#tv-send-current').click();await page.waitForFunction(()=>fixture.calls.some(x=>x.action==='open-url'&&x.url==='https://example.test/film'));
  await page.locator('#tv-button').click();await page.evaluate(()=>fixture.opened());await page.getByText('Страница открыта на телевизоре. Запустите видео, если сайт не начал его автоматически.',{exact:true}).waitFor();
  assert.equal(await page.getByText('Видео воспроизводится на телевизоре',{exact:true}).count(),0);await page.locator('.tv-key-right').click();await page.waitForFunction(()=>fixture.calls.some(x=>x.action==='key'&&x.key==='right'));
  await page.evaluate(()=>{document.documentElement.dataset.theme='dark';});await page.evaluate(()=>fixture.setLang('en'));await page.screenshot({path:path.join(out,'tv-remote-dark.png')});
  await page.setViewportSize({width:820,height:650});await page.screenshot({path:path.join(out,'tv-remote-small.png')});
  const geometry=await page.evaluate(()=>{const d=document.querySelector('#tv-dialog'),r=d.getBoundingClientRect();return{width:r.width,height:r.height,scrollWidth:d.scrollWidth,clientWidth:d.clientWidth,viewport:{width:innerWidth,height:innerHeight}};});assert.ok(geometry.width<=geometry.viewport.width&&geometry.height<=geometry.viewport.height);assert.ok(geometry.scrollWidth<=geometry.clientWidth+1);
  await page.evaluate(()=>fixture.push({blocked:true,status:'disconnected',device:null,savedDevice:null,remembered:false}));await page.waitForFunction(()=>!document.querySelector('#tv-dialog').open&&document.querySelector('#tv-send-current').hidden);assert.equal(await page.locator('#tv-button').isVisible(),false);
  assert.deepEqual(errors,[]);fs.writeFileSync(path.join(out,'ui.json'),JSON.stringify({schema:1,version:'6.0.59',pass:true,physicalTVVerified:false,fixtureOnly:true,checks:['pairing-consent-gates-remote','pairing-uri-cleared','quick-send-current-url','accepted-is-not-playing','real-dpad-action','close-keeps-control-session','ru-en-light-dark','bounded-small-layout','private-clears-ui'],geometry},null,2)+'\n');console.log('MOUSE_659_TV_UI_PASS');
 }finally{await browser?.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
