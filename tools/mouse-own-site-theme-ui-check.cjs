'use strict';
// Real Chromium, the shipped page-theme factory and unchanged website CSS/JS.
// Every request is an owned local fixture response, including the HTTPS origin.
// This checks rendering and restoration, not a website deployment or Mac OS.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const rendererPlatform=process.env.MOUSE_UI_PLATFORM||'darwin';assert.ok(['darwin','win32'].includes(rendererPlatform),'unsupported renderer fixture platform');
const {createPageThemeTools}=require('../desktop/mouse-page-theme.cjs');
const modulePath=process.env.PLAYWRIGHT_MODULE||(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES?path.join(process.env.CODEX_PRIMARY_RUNTIME_NODE_MODULES,'playwright'):'playwright');
const {chromium}=require(modulePath),tree=path.resolve(__dirname,'..'),site=path.join(tree,'website');
const output=path.resolve(process.env.MOUSE_OWN_SITE_THEME_UI_OUTPUT||path.join(os.tmpdir(),'mouse-own-site-theme-ui'));
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const assets=['site.css','site.js','i18n.js','language-picker.js','language-picker.css','favicon.svg','favicon-dark.svg','fonts/MouseGrid.ttf'];
const mime={'.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.ttf':'font/ttf'};
const html='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="theme-color" content="#1e1e1e">'+
 '<link id="site-favicon" rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/language-picker.css">'+
 '<script defer src="/i18n.js"></script><script defer src="/language-picker.js"></script><script defer src="/site.js"></script></head><body>'+
 '<header class="site-header"><span class="wordmark">MOUSE</span><div id="language-picker"></div><button id="theme-switch" hidden><span class="theme-label"></span></button></header>'+
 '<main><h1>Mouse</h1><p>Owned website theme fixture</p><details class="install-details"><summary>Installation</summary></details></main></body></html>';
function appearance(){const root=document.documentElement,style=getComputedStyle(root),body=getComputedStyle(document.body);return{theme:root.dataset.theme||null,colorScheme:style.colorScheme,background:style.backgroundColor,bodyBackground:body.backgroundColor,color:body.color,active:window.__ownedTheme.state().active};}
function persistent(){return{local:Object.fromEntries(Object.entries(localStorage)),session:Object.fromEntries(Object.entries(sessionStorage)),cookie:document.cookie};}
async function stable(page,theme){
 await page.waitForFunction(theme=>document.documentElement.dataset.theme===theme&&getComputedStyle(document.documentElement).backgroundColor===(theme==='light'?'rgb(255, 255, 255)':'rgb(30, 30, 30)'),theme);
 // CSS transitions finish against the actual final computed body style.
 await page.waitForFunction(theme=>getComputedStyle(document.body).backgroundColor===(theme==='light'?'rgb(255, 255, 255)':'rgb(30, 30, 30)')&&getComputedStyle(document.body).color===(theme==='light'?'rgb(0, 0, 0)':'rgb(255, 255, 255)'),theme);
 return page.evaluate(appearance);
}
async function run(){
 fs.mkdirSync(output,{recursive:true});
 fs.writeFileSync(path.join(output,'fixture.html'),html);
 const source=process.env.GITHUB_SHA?{sha:process.env.GITHUB_SHA,runId:process.env.GITHUB_RUN_ID,attempt:process.env.GITHUB_RUN_ATTEMPT}:null;
 const report={schema:1,passed:false,fixtureOnly:true,rendererPlatform,actualNative:false,actualWindowsInstalled:false,actualMacInstalled:false,chromiumSandbox:true,source,sourceFiles:Object.fromEntries(['desktop/mouse-page-theme.cjs','desktop/mouse-page-preload.cjs','tools/mouse-own-site-theme-ui-check.cjs',...assets.map(name=>'website/'+name)].map(name=>{const bytes=fs.readFileSync(path.join(tree,name));return[name,{size:bytes.length,sha256:sha(bytes)}];})),fixtureHTML:{size:Buffer.byteLength(html),sha256:sha(Buffer.from(html))},cases:[],screenshots:[]};
 const browser=await chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.PLAYWRIGHT_EXECUTABLE||undefined});
 try{
  for(const [name,origin,platform,adapted]of [
   ['mac-main','https://mouse.black','darwin',true],['mac-www','https://www.mouse.black','darwin',true],
   ['windows','https://mouse.black','win32',true],['windows-www','https://www.mouse.black','win32',true],['linux','https://mouse.black','linux',false],
   ['lookalike','https://mouse.black.evil.invalid','darwin',false],['insecure','http://mouse.black','darwin',false],['windows-lookalike','https://mouse.black.evil.invalid','win32',false],['windows-insecure','http://mouse.black','win32',false]]){
   const context=await browser.newContext({viewport:{width:1000,height:700},colorScheme:'light'}),page=await context.newPage(),errors=[];
   page.on('pageerror',error=>errors.push(error.message));
   await context.route('**/*',async route=>{
    const url=new URL(route.request().url());assert.equal(url.origin,origin,'The fixture never performs an external request');
    if(url.pathname==='/')return route.fulfill({status:200,contentType:'text/html',body:html});
    if(url.pathname==='/downloads-current.js')return route.fulfill({status:200,contentType:'text/javascript',body:'window.MOUSE_DOWNLOADS_CURRENT=null;'});
    const name=url.pathname.slice(1);assert.ok(assets.includes(name),'Unreviewed fixture asset: '+name);
    return route.fulfill({status:200,contentType:mime[path.extname(name)],body:fs.readFileSync(path.join(site,name))});
   });
   await context.addInitScript({content:'('+function(platform,factory){
    localStorage.setItem('mouse.black.theme','dark');localStorage.setItem('owned-sentinel','unchanged');sessionStorage.setItem('owned-sentinel','unchanged');
    document.cookie='owned_theme_fixture=unchanged; Path=/; SameSite=Lax';
    window.__ownedTheme=factory().install({document,window,platform});
   }.toString()+')('+JSON.stringify(platform)+','+createPageThemeTools.toString()+');'});
   try{
    await page.goto(origin+'/',{waitUntil:'load'});await page.waitForFunction(()=>!document.querySelector('#theme-switch').hidden);
    const before=await stable(page,'dark'),saved=await page.evaluate(persistent);assert.equal(before.active,false);
    await page.evaluate(()=>window.__ownedTheme.setEnabled(true));
    const light=await stable(page,adapted?'light':'dark');assert.equal(light.active,adapted);
    await page.emulateMedia({colorScheme:'dark'});const dark=await stable(page,'dark');
    await page.emulateMedia({colorScheme:'light'});const lightAgain=await stable(page,adapted?'light':'dark');
    const afterThemes=await page.evaluate(persistent);assert.deepEqual(afterThemes,saved,'Browser theme changes do not write site preferences, session state or cookies');
    const item={name,origin,platform,adapted,before,light,dark,lightAgain,persistentBefore:saved,persistentAfterThemes:afterThemes,persistentUnchanged:true};
    if(adapted){
     for(const [theme,label]of [['light','light'],['dark','dark']]){
      await page.emulateMedia({colorScheme:theme});await stable(page,theme);
      const filename=name+'-'+label+'.png',bytes=await page.screenshot({path:path.join(output,filename),scale:'css'});
      report.screenshots.push({name:filename,size:bytes.length,sha256:sha(bytes),width:1000,height:700,source:'Chromium page screenshot'});
     }
     // The site's real button authors light while the browser temporarily owns
     // dark. Its authored theme must return when the browser preference stops.
     await page.locator('#theme-switch').click();await stable(page,'dark');
     assert.equal(await page.evaluate(()=>localStorage.getItem('mouse.black.theme')),'light');
     const authored=await page.evaluate(persistent);item.authored=authored;
     await page.evaluate(()=>window.__ownedTheme.setEnabled(false));item.restored=await stable(page,'light');
     assert.equal(item.restored.active,false);await page.emulateMedia({colorScheme:'light'});await stable(page,'light');
     await page.emulateMedia({colorScheme:'dark'});await stable(page,'light');
     await page.evaluate(()=>window.__ownedTheme.setEnabled(true));await stable(page,'dark');
     await page.evaluate(()=>window.__ownedTheme.dispose());item.disposed=await stable(page,'light');
     item.persistentAfterDispose=await page.evaluate(persistent);assert.deepEqual(item.persistentAfterDispose,authored,'Adapter disposal preserves the site-authored preference');
     item.latestAuthoredThemeRestored=true;
    }else{
     await page.evaluate(()=>window.__ownedTheme.dispose());item.persistentAfterDispose=await page.evaluate(persistent);assert.deepEqual(item.persistentAfterDispose,saved);
     item.disposed=await stable(page,'dark');
    }
    assert.deepEqual(errors,[],'Real website scripts execute without exceptions');item.errors=errors;report.cases.push(item);
   }finally{await context.close();}
  }
  report.passed=true;console.log('MOUSE_662_OWN_SITE_THEME_UI_PASS '+report.cases.length);
 }catch(error){report.error={name:error.name,message:error.message};throw error;}
 finally{await browser.close();fs.writeFileSync(path.join(output,'summary.json'),JSON.stringify(report,null,2)+'\n');}
}
if(require.main===module)run().catch(error=>{console.error(error);process.exitCode=1;});
