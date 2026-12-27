const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 for(const width of [480,720,1200]){
 const p=await b.newPage({viewport:{width,height:660}});p.setDefaultTimeout(3500);
 await p.addInitScript(()=>{window.MouseNative={onboarding:async(action,v)=>({v:1,locale:v?.locale||'ru',languageChosen:action==='set-language'})}});
 await p.goto(require('node:url').pathToFileURL(require('node:path').resolve('desktop/mouse/welcome.html')).href);
 await p.locator('[data-language=en]').click();assert.equal(await p.locator('html').getAttribute('lang'),'en');
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await p.locator('[data-language=ru]').click();await p.locator('[data-ob=language-next]').click();
 await p.locator('[data-page=account]').waitFor({state:'visible'});console.log('PASS welcome',width);await p.close()
 }
 await b.close()
})().catch(e=>{console.error(e);process.exit(1)})