const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'}),p=await b.newPage();
 p.setDefaultTimeout(4000);
 const errors=[];p.on('pageerror',e=>{console.log(e);errors.push(e)});
 await p.setContent(fs.readFileSync('desktop/mouse/index.html','utf8').replace(/<script.*?<\/script>/gs,'').replace(/<meta[^>]+>|<link[^>]+>/g,'')+'<div id="desktop-tray"><div class="desktop-list"></div></div>');
 await p.addStyleTag({path:'desktop/mouse/extensions.css'});await p.addScriptTag({path:'desktop/mouse/extensions.js'});
 await p.evaluate(()=>{
  document.documentElement.dataset.private='false';document.documentElement.dataset.platform='darwin';
  let items=[],flags=[];window.launches=[];
  createMouseExtensionsUI({N:{platform:'darwin',extensions:async(a,x)=>{
   if(a==='install')items=[{id:'a',name:'My Player',enabled:true,actionPopup:true,version:'1'}];
   if(a==='shelf-list')return flags;
   if(a==='shelf-flag'){const v=flags.find(t=>t.id===x.id)||{id:x.id};v[x.flag]=x.value;flags=[v];return flags}
   if(a==='open-page')return x;
   if(a==='store-page')return null;
   return items
  }},showDialog:d=>d.showModal(),placeTab:e=>launches.push(e.id)});
 });
 const click=t=>p.getByText(t,{exact:true}).first().click();
 await p.locator('#mouse-extensions-button').click();await click('Разработчикам');await click('Выбрать папку');await click('Витрина');await click('☆');await click('В норке');await click('Избранное');
 assert.equal(await p.locator('.ms-card strong').innerText(),'My Player');
 await p.keyboard.press('Escape');await p.locator('#ms-nora button').click();assert.deepEqual(await p.evaluate(()=>launches),['a']);
 await p.evaluate(()=>document.documentElement.dataset.private='true');await p.waitForSelector('#ms-nora',{state:'hidden'});assert.equal(errors.length,0);console.log('PASS shelf, favorites, Nora, private mode');await b.close()
})().catch(e=>{console.error(e);process.exit(1)});
