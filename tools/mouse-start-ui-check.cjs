'use strict';
// Real Chromium renders the shipped start component and the complete shipped
// stylesheet cascade. Only the privileged host/website responses are fixtures.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http'),os=require('node:os'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'../desktop/mouse'),engines=require('../desktop/mouse-search.cjs').ENGINES;
const output=path.resolve(process.env.MOUSE_START_UI_OUTPUT||path.join(os.tmpdir(),'mouse-start-ui'));
const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" rx="6" fill="#3274d9"/><path d="m7 12 3 3 7-7" fill="none" stroke="white" stroke-width="2"/></svg>',icon='data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64');
function fixture(){
 const query=new URLSearchParams(location.search),engineList=JSON.parse(document.querySelector('#engine-fixture').textContent),icon=document.querySelector('#icon-fixture').textContent;
 const platform=query.get('platform');if(!['darwin','win32'].includes(platform))throw Error('Unsupported start renderer platform');
 document.documentElement.dataset.theme=query.get('theme');document.documentElement.dataset.platform=platform;
 globalThis.fixture={platform,calls:[],navigations:[],choices:[],errors:[],iconsAvailable:true};
 const items=Array.from({length:9},(_,index)=>({id:'bookmark-'+index,url:'https://site-'+index+'.example.invalid/',title:index===1?'Очень длинное название сохранённого сайта для проверки обрезания':'Сайт '+(index+1),favicon:index===8?'':icon}));
 const data={preferences:{background:query.get('background')||'dusk',showRecent:true},bookmarks:{items,total:items.length},recent:items.slice(0,6),search:{engine:'google',name:'Google',engines:engineList}};
 const N={platform,onStart(){},onLibrary(){},async start(action,args={}){
  globalThis.fixture.calls.push({action,args});
  if(action==='get')return structuredClone(data);
  if(action==='icon')return args.url.includes('site-8')?'':icon;
  if(action==='search-icon')return globalThis.fixture.iconsAvailable&&engineList.some(row=>row.id===args.engine)?icon:'';
  if(action==='cancel-suggest')return true;
  if(action==='suggest')return{engine:args.engine,suggestions:[]};
  if(action==='preferences'){if(args.searchEngine){data.search.engine=args.searchEngine;data.search.name=engineList.find(row=>row.id===args.searchEngine).name;}return true;}
  throw Error('Unexpected start fixture action '+action);
 }};
 const open=[{id:'open-a',url:'https://open.example.invalid/',title:'Открытая страница',favicon:icon},{id:'open-b',url:'https://second.example.invalid/',title:'Другая вкладка с длинным названием для проверки',favicon:icon}];
 globalThis.start=createMouseStart({N,overlays:{show:async dialog=>dialog.showModal()},navigate:(value,pane)=>globalThis.fixture.navigations.push({value,pane}),locale:()=>query.get('locale')||'ru',status:error=>globalThis.fixture.errors.push(error),currentTabs:()=>open,chooseTab:(id,pane)=>globalThis.fixture.choices.push({id,pane})});
 start.mount(document.querySelector('#start-fixture'),'p1',true);
}
async function main(){
 const platform=process.env.MOUSE_UI_PLATFORM||'darwin';assert.ok(['darwin','win32'].includes(platform),'supported start renderer platform');
 await fs.mkdir(output,{recursive:true});const index=await fs.readFile(path.join(root,'index.html'),'utf8');
 const links=[...index.matchAll(/<link rel="stylesheet"[^>]+>/g)].map(match=>match[0]).join('');
 const html='<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+links+'<style>#start-fixture{position:fixed;inset:0}body{margin:0}</style></head><body><div id="start-fixture"></div><script id="engine-fixture" type="application/json">'+JSON.stringify(engines.map(({id,name})=>({id,name})))+'</script><script id="icon-fixture" type="text/plain">'+icon+'</script><script src="icon-contrast.js"></script><script src="search-suggestions.js"></script><script src="start-icons.js"></script><script src="start.js"></script><script src="fixture.js"></script></body></html>';
 const server=http.createServer(async(request,response)=>{
  try{
   const name=decodeURIComponent(new URL(request.url,'http://127.0.0.1').pathname);
   if(name==='/'){response.setHeader('Content-Type','text/html; charset=utf-8');response.end(html);return;}
   if(name==='/fixture.js'){response.setHeader('Content-Type','text/javascript; charset=utf-8');response.end('('+fixture.toString()+')()');return;}
   const file=path.resolve(root,'.'+name);assert.ok(file.startsWith(root+path.sep));const bytes=await fs.readFile(file),extension=path.extname(file);
   response.setHeader('Content-Type',({'.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.png':'image/png'})[extension]||'application/octet-stream');response.end(bytes);
  }catch{response.statusCode=404;response.end();}
 });
 const modulePath=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright');
 const {chromium}=require(modulePath);let browser;
 const sourceFiles={};for(const name of ['tools/mouse-start-ui-check.cjs','desktop/mouse/index.html','desktop/mouse/start.js','desktop/mouse/start-icons.js','desktop/mouse/search-suggestions.js','desktop/mouse/icon-contrast.js','desktop/mouse/search-providers/google.svg',...[...index.matchAll(/<link rel="stylesheet" href="([\w-]+\.css)">/g)].map(match=>'desktop/mouse/'+match[1])])sourceFiles[name]=createHash('sha256').update(await fs.readFile(path.join(root,'../..',name))).digest('hex');
 const report={schema:1,fixtureOnly:true,realRenderer:true,actualNative:false,actualInstalledWindows:false,chromiumSandbox:true,rendererPlatform:platform,source:{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT},sourceFiles,passed:false,cases:[],screenshots:[]};
 try{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE||undefined});
  for(const [name,theme,background,width,height]of [['dark-wide','dark','dusk',1400,1000],['light-wide','light','dusk',1400,1000],['dark-plain','dark','plain',960,850],['light-narrow','light','plain',380,720],['dark-room-tile','dark','dusk',240,190]]){
   const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1}),errors=[];page.on('pageerror',error=>errors.push(String(error)));
   await page.goto('http://127.0.0.1:'+server.address().port+'/?theme='+theme+'&background='+background+'&platform='+platform);
   await page.waitForFunction(()=>document.querySelector('.home-search-provider-icon img')?.naturalWidth>0&&document.querySelectorAll('.recent-open .home-site-icon img').length===6&&document.querySelectorAll('.home-open-tab-icon img').length===2);
   const geometry=await page.evaluate(()=>{
    const form=document.querySelector('.home-search'),input=document.querySelector('.home-query'),home=document.querySelector('.home-page'),style=getComputedStyle(form),rect=node=>{const r=node.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
    return{rendererPlatform:document.documentElement.dataset.platform,hostPlatform:fixture.platform,form:rect(form),provider:rect(document.querySelector('.home-search-provider-icon')),input:rect(input),radius:parseFloat(style.borderRadius),surface:style.backgroundColor,ink:getComputedStyle(input).color,font:parseFloat(getComputedStyle(input).fontSize),viewport:{width:innerWidth,height:innerHeight},overflow:home.scrollWidth-home.clientWidth,images:[...document.querySelectorAll('.recent-open .home-site-icon img,.home-open-tab-icon img')].map(image=>({decoded:image.naturalWidth>0,filter:getComputedStyle(image).filter})),cardBackground:getComputedStyle(document.querySelector('.recent-open')).backgroundColor,google:document.querySelector('.home-search-provider-icon img').getAttribute('src'),fallback:document.querySelector('[data-bookmark="bookmark-8"] .home-site-icon').innerHTML};
   });
   assert.equal(geometry.rendererPlatform,platform);assert.equal(geometry.hostPlatform,platform);assert.ok(geometry.form.height>=50&&geometry.radius>=geometry.form.height/2);assert.ok(geometry.input.width>=70);assert.ok(geometry.form.x>=0&&geometry.form.x+geometry.form.width<=width+.01);assert.ok(geometry.overflow<=1);
   if(width>=960){assert.equal(geometry.form.height,60);assert.ok(geometry.form.width>=700);assert.equal(geometry.font,16);}
   assert.equal(geometry.surface,'rgb(248, 250, 252)');assert.equal(geometry.ink,'rgb(51, 65, 85)');assert.equal(geometry.google,'search-providers/google.svg');assert.ok(geometry.images.every(image=>image.decoded&&image.filter==='none'));assert.notEqual(geometry.cardBackground,'rgba(0, 0, 0, 0)');assert.match(geometry.fallback,/<svg/);
   const screenshot=path.join(output,name+'.png'),bytes=await page.screenshot({path:screenshot});report.screenshots.push({name:path.basename(screenshot),size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});
   const query=page.locator('.home-query');await query.fill('мышь browser');await query.press('Enter');
   assert.deepEqual(await page.evaluate(()=>fixture.navigations),[{value:'мышь browser',pane:'p1'}]);
   let keyboardFocusRestored=null,iconOnlineRecovered=null;
   if(width>=960){
    await page.evaluate(()=>{fixture.iconsAvailable=false;});
    await page.locator('.home-search-engine').click();await page.locator('#start-search-engine-dialog [data-search-engine="bing"]').click();
    await page.waitForFunction(()=>document.querySelector('.home-search-engine').dataset.searchEngine==='bing'&&document.querySelector('.home-search-engine .home-search-provider-icon svg')&&!document.querySelector('#start-search-engine-dialog').open&&document.activeElement===document.querySelector('.home-search-engine'));
    await page.evaluate(()=>{fixture.retryOwner=document.querySelector('.home-search-engine');fixture.retryQuery=document.querySelector('.home-query');fixture.retryCard=document.querySelector('.recent-open');fixture.retryFocus=document.activeElement;fixture.iconsAvailable=true;dispatchEvent(new Event('online'));});
    await page.waitForFunction(()=>document.querySelector('.home-search-engine').dataset.searchEngine==='bing'&&document.querySelector('.home-search-provider-icon img')?.src.startsWith('data:image/'));
    iconOnlineRecovered=await page.evaluate(()=>fixture.retryOwner===document.querySelector('.home-search-engine')&&fixture.retryQuery===document.querySelector('.home-query')&&fixture.retryCard===document.querySelector('.recent-open')&&fixture.retryFocus===document.activeElement&&fixture.calls.some(row=>row.action==='search-icon'&&row.args.engine==='bing'&&row.args.retry===true));assert.equal(iconOnlineRecovered,true);
    await page.locator('.home-search-engine').press('ArrowDown');await page.locator('#start-search-engine-dialog').press('Escape');keyboardFocusRestored=await page.locator('.home-search-engine').evaluate(node=>document.activeElement===node);assert.equal(keyboardFocusRestored,true);
    await page.locator('[data-home-tab="open-a"]').click();assert.deepEqual(await page.evaluate(()=>fixture.choices),[{id:'open-a',pane:'p1'}]);
   }
   assert.deepEqual(errors,[]);assert.deepEqual(await page.evaluate(()=>fixture.errors),[]);const interaction=await page.evaluate(()=>({navigations:fixture.navigations,choices:fixture.choices,engine:document.querySelector('.home-search-engine').dataset.searchEngine,errors:fixture.errors}));report.cases.push({name,theme,background,geometry,interaction:{...interaction,keyboardFocusRestored,iconOnlineRecovered},passed:true});await page.close();
  }
  report.passed=true;console.log('MOUSE_665_START_UI_PASS',report.cases.length);
 }finally{await fs.writeFile(path.join(output,'start-ui.json'),JSON.stringify(report,null,2)+'\n');await browser?.close();await new Promise(resolve=>server.close(resolve));}
}
if(require.main===module)main().catch(error=>{console.error(error);process.exitCode=1;});
