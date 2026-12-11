'use strict';
// A renderer check, not an OS-level capture or installer acceptance test.
// Only the synthetic guest, native IPC and icon transport are test doubles.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const output=path.resolve('evidence');
fs.mkdirSync(output,{recursive:true});

async function mount({platform,bitmap}){
 const $=s=>document.querySelector(s),root=document.documentElement;
 root.dataset.platform=platform;root.dataset.theme='dark';root.dataset.private='false';
 const link={id:'first',url:'https://example.test/',title:'Пример'};
 const L=MouseLayout,m={ready:true,desktopId:'desk',locale:'ru',tree:L.preset(2),slots:{p1:'first',p2:'home'},
  state:{desktopId:'desk',tabs:[link,{id:'home',internal:true}]},pinnedPanes:{},classicTabId:''};
 const report=error=>{throw new Error(String(error));};
 let receive,editor;
 const replies=[],N=window.MouseNative={
  platform,test:true,onLibrary(){},onStart(){},onContextAction(fn){receive=fn;},
  overlay:async()=>true,settingsOverlay:async()=>true,
  start:async()=>({preferences:{background:'dusk',showRecent:true},bookmarks:{items:[link],total:1},recent:[link]}),
  capture:async kind=>{
   if(kind!=='browser'||!$('#mouse-page-menu')?.open||!MouseCapturePriority.active())throw Error('Menu lost before capture');
   return{base:await window.fixtureFrame(),width:innerWidth,height:innerHeight,layers:[]};
  },
  contextMenu:async payload=>{
   if(payload.kind==='page-menu-ready')return true;
   replies.push(payload);
   if(payload.command===1)receive({action:'open-adjacent',desk:'desk',id:'first',pane:'p1',url:'https://example.test/next'});
   return true;
  }
 };
 const shell=createMouseSettingsOverlay({N,model:m}),sync=()=>shell.sync([]);
 const overlays=createMouseOverlays({N,error:report,restore:sync,preservePages:sync});
 const priority=window.MouseCapturePriority=createMouseCapturePriority({N,open:()=>editor.open(),cancel:()=>editor.cancel(),error:report});
 editor=createMouseCapture({N,show:overlays.show,locale:()=>m.locale,priority,restore:sync});
 createMouseContextMenu({N,model:m,L,show:overlays.show,status:report,openAdjacent:(_url,dest)=>{
  if(!dest?.valid())throw Error('No valid destination');
  Object.assign(m,L.place(m,'added',dest.pane,dest.edge));return true;
 }});
 const icon=document.createElement('canvas');icon.width=icon.height=32;
 icon.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(bitmap),32,32),0,0);
 $('#sample').oncontextmenu=e=>{
  e.preventDefault();
  receive({action:'page-menu',serial:9,desk:'desk',x:e.clientX,y:e.clientY,rows:[
   {enabled:true,command:0,label:'Открыть ссылку в новой вкладке'},
   {enabled:true,command:1,label:'Открыть ссылку в окне рядом',icon:icon.toDataURL()},
   {separator:true},{enabled:true,command:2,label:'Копировать адрес ссылки'}]});
 };
 window.MouseIcons={};window.MouseStartIcons={create:()=>({site(){},provider(){},refresh(){}})};
 window.MouseSearchSuggestions={attach:()=>({sync(){}})};
 const home=createMouseStart({N,overlays,locale:()=>m.locale,status:report,currentTabs:()=>[link]});
 home.mount($('#start'),'p2',true);await home.refresh();
 window.fixture={m,replies,editor};
}

function inkChecks(){
 const $=s=>document.querySelector(s),root=document.documentElement,home=$('.home-page');
 const labels=['.home-welcome','.home-page h2','.favorite-open .home-site-label','.home-query',
  '.home-open-tab-copy strong','.home-open-tab-copy small','.recent-open .home-site-label','.home-site-host','.home-customize'];
 const ink=()=>[...labels.map(s=>getComputedStyle($(s)).color),getComputedStyle($('.home-query'),'::placeholder').color];
 let comparisons=0;
 for(const theme of ['light','dark'])for(const glass of [false,true])for(const background of ['plain','dusk']){
  root.dataset.theme=theme;home.dataset.background=background;
  const apply=t=>MouseAppearance.apply({glass:{top:glass,bottom:glass},whiteTone:t<0?0:t>0?100:55,tones:{blackTone:t<0?0:t>0?100:55,whiteTemperature:t,blackTemperature:t}});
  apply(0);const base=ink(),chrome=getComputedStyle(document.body).color;
  if(background==='dusk'&&base[2]!=='rgb(255, 255, 255)')throw Error('Wallpaper lost its white ink');
  if(theme==="dark"&&[base[4],base[6]].some(c=>c!=="rgb(255, 255, 255)"))throw Error("Card titles must be white in the dark theme");
  for(const t of [-100,100]){
   apply(t);const result=ink();
   if(getComputedStyle(document.body).color===chrome)throw Error('Shell tone did not change');
   if(JSON.stringify(result)!==JSON.stringify(base))throw Error(JSON.stringify({theme,glass,background,t,base,result}));
   comparisons++;
  }
 }
 if(root.dataset.platform==='win32'){
  root.dataset.private='true';
  for(const theme of ['light','dark','light']){
   root.dataset.theme=theme;
   for(const t of [0,100,-100]){
    MouseAppearance.apply({whiteTone:t<0?0:t>0?100:55,tones:{whiteTemperature:t,blackTemperature:t}});
    const style=getComputedStyle(home),light=theme==='light';
    if(style.color!==(light?'rgb(25, 25, 35)':'rgb(212, 212, 212)')||
       style.backgroundColor!==(light?'rgb(237, 238, 240)':'rgb(23, 24, 34)'))
     throw Error('Private ink or background changed: '+theme+' '+style.color+' '+style.backgroundColor);
   }
  }
  root.dataset.private='false';root.dataset.theme='dark';
  MouseAppearance.apply({whiteTone:55});
 }
 return comparisons;
}

async function check(browser,folder,platform){
 const base=path.resolve(folder,'desktop/mouse'),read=file=>fs.readFileSync(path.join(base,file),'utf8');
 const {iconBitmap}=require(path.resolve(folder,'desktop/mouse-context-menu.cjs'));
 const context=await browser.newContext({viewport:{width:1280,height:880},offline:true,reducedMotion:'reduce'});
 const page=await context.newPage(),errors=[],shot=label=>page.screenshot({path:path.join(output,folder+'-'+label+'.png')});
 page.setDefaultTimeout(7000);page.on('pageerror',e=>{errors.push(e.message);console.error(e);});
 try{
  const html=read('index.html'),css=[...html.matchAll(/href="([^"]+\.css)"/g)].map(x=>read(x[1])).join('\n');
  const button=html.match(/<button id="screenshot-button"[^>]*>.*?<\/button>/s)[0];
  await page.setContent('<!doctype html><html lang="ru"><body><header><button id="settings-button">Настройки</button></header>'+
   '<main id="workspace"><div id="stage"><section class="pane" data-pane="p1"><button id="sample">Пример ссылки</button></section>'+
   '<section class="pane" data-pane="p2"><div class="page-slot" id="start"></div></section></div></main><footer id="statusbar">'+button+'</footer></body></html>');
  await page.addStyleTag({content:css+'\n#workspace{position:fixed!important;inset:48px 0 42px!important}#stage{position:absolute!important;inset:0;display:grid!important;grid-template-columns:1fr 1fr;gap:6px}#stage .pane{position:relative;display:grid;min-width:0}#sample{place-self:center}#start{position:absolute;inset:0}#statusbar{position:fixed!important;bottom:0;left:0;right:0;height:40px!important;display:flex!important;justify-content:center}'});
  await page.exposeFunction('fixtureFrame',async()=>'data:image/png;base64,'+(await shot('captured')).toString('base64'));
  for(const file of ['layout','appearance','overlays','settings-overlay','start','capture-core','activity-feedback','capture-priority','capture','context-menu'])await page.addScriptTag({path:path.join(base,file+'.js')});
  await page.evaluate(mount,{platform,bitmap:[...iconBitmap('target').data]});
  assert.equal(await page.evaluate(inkChecks),16);
  await page.locator('#sample').click({button:'right'});
  const menu=page.locator('#mouse-page-menu'),adjacent=menu.getByText('Открыть ссылку в окне рядом',{exact:true});
  await adjacent.waitFor();const box=await menu.boundingBox(),camera=await page.locator('#screenshot-button').boundingBox();
  assert.ok(box.width>180&&box.height>60&&box.y+box.height<camera.y&&camera.height>4);
  const before=await menu.elementHandle();
  // Click the actual footer coordinates: an open modal owns the backdrop.
  await page.mouse.click(camera.x+camera.width/2,camera.y+camera.height/2);
  await page.waitForFunction(()=>fixture.editor.isOpen());
  assert.ok(await page.evaluate(()=>MouseCapturePriority.active()&&MouseCapturePriority.test.read().some(e=>e.trusted&&e.route==='button')));
  assert.ok(await before.evaluate(node=>node.open&&node.isConnected));
  assert.equal(await page.evaluate(()=>fixture.replies.length),0);
  // The actual editor canvas must contain the menu ink at its original position.
  const menuPixels=await page.evaluate(rect=>{
   const canvas=fixture.editor.test.getCanvas();
   const pixels=canvas.getContext('2d').getImageData(Math.floor(rect.x+8),Math.floor(rect.y+8),Math.floor(rect.width-16),Math.floor(rect.height-16)).data;
   let bright=0,dark=0;
   for(let i=0;i<pixels.length;i+=4){if(pixels[i]>180)bright++;if(pixels[i]<95)dark++;}
   return{bright,dark,width:canvas.width,height:canvas.height};
  },box);
  assert.ok(menuPixels.width===1280&&menuPixels.height===880&&menuPixels.bright>60&&menuPixels.dark>500,JSON.stringify(menuPixels));
  await shot('editor');await page.keyboard.press('Escape');
  await page.waitForFunction(()=>!MouseCapturePriority.active()&&!fixture.editor.isOpen());
  assert.ok(await before.evaluate(node=>node.open&&node===document.querySelector('#mouse-page-menu')));
  await adjacent.click();
  const picker=page.locator('#mouse-adjacent-link'),preview=picker.locator('.adjacent-preview');
  await picker.waitFor();
  assert.equal(await picker.evaluate(node=>getComputedStyle(node).cursor),'crosshair');
  const pane=await page.locator('[data-pane=p1]').boundingBox(),x=pane.x+pane.width-22,y=pane.y+pane.height/2;
  await page.mouse.move(x,y);await preview.waitFor();assert.equal(await preview.getAttribute('data-edge'),'right');
  const half=await preview.boundingBox();assert.ok(Math.abs(half.x+half.width-pane.x-pane.width)<2&&Math.abs(2*half.width+6-pane.width)<2);
  await shot('placement');await page.mouse.click(x,y);await picker.waitFor({state:'detached'});
  assert.deepEqual(await page.evaluate(()=>fixture.replies),[{kind:'page-menu',serial:9,command:1}]);
  assert.deepEqual(await page.evaluate(()=>fixture.m.slots),{p1:'first',p2:'home',p3:'added'});
  assert.deepEqual(errors,[]);console.log(folder,'new-tab ink, menu, editor, Esc, adjacent placement passed');
 }catch(e){await shot('failure').catch(()=>{});throw e;}finally{await context.close();}
}
(async()=>{
 const browser=await chromium.launch({headless:true,chromiumSandbox:true});
 try{for(const [folder,platform]of [['macos','darwin'],['windows','win32']]){
  try{await check(browser,folder,platform);}catch(e){console.error(folder,e);process.exitCode=1;}
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
