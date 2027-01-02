const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'}),p=await b.newPage();
 p.setDefaultTimeout(4000);
 const errors=[];p.on('pageerror',e=>{console.log(e);errors.push(e)});
 await p.setContent(fs.readFileSync('desktop/mouse/index.html','utf8').replace(/<script.*?<\/script>/gs,'').replace(/<meta[^>]+>|<link[^>]+>/g,'')+'<div id="desktop-tray" open><div class="desktop-list"></div></div>');
 await p.addScriptTag({path:'desktop/mouse/chrome-icons.js'});await p.addStyleTag({path:'desktop/mouse/extensions.css'});await p.addScriptTag({path:'desktop/mouse/extensions.js'});
 await p.evaluate(()=>{
  document.documentElement.lang='ru';document.documentElement.dataset.private='false';document.documentElement.dataset.platform='darwin';
  let items=[],flags=[];window.launches=[];
  createMouseExtensionsUI({N:{catalog:async({op})=>op==='who'?{}:op==='status'?{cheese:0}:op==='product'?{saved:0,votes:0,reviews:[]}:op==='queue'||op==='mine'?{items:[]}:{items:[{owner:1,id:1,name:'Sample',description:'Example',url:'https://example.org',kind:'site',price:'0'}]},platform:'darwin',extensions:async(a,x)=>{
   if(a==='install')items=[{id:'a',name:'My Player',enabled:true,actionPopup:true,version:'1'}];
   if(a==='shelf-list')return flags;
   if(a==='shelf-flag'){const v=flags.find(t=>t.id===x.id)||{id:x.id};v[x.flag]=x.value;flags=[v];return flags}
   if(a==='open-page')return x;
   if(a==='store-page')return null;
   return items
  }},showDialog:d=>d.showModal(),placeTab:e=>launches.push(e.id)});
 });
 const click=t=>p.getByText(t,{exact:true}).first().click();
 await p.locator('#desktop-tray button[title="Mouse Store"],#desktop-tray button[aria-label="Mouse Store"]').first().evaluate(b=>b.click());
 await p.locator('.ms-login').waitFor();
 assert.equal(await p.locator('.ms-login-actions button').first().innerText(),'Войти');
 assert.equal(await p.locator('#stage').evaluate(x=>getComputedStyle(x).filter),'blur(14px)');
 await p.locator('.ms-api-shortcut').click();
 assert.ok(await p.locator('.ms-chapters section').count()>=10);
 await p.locator('.ms-guide-index button').last().click();
 assert.ok((await p.locator('.ms-chapters').innerText()).includes('popup.js'));
 await p.locator('.ms-read-api').click();
 assert.equal(await p.locator('.ms-guide').isVisible(),false);
 await p.locator('#mouse-extensions-dialog').evaluate(x=>x.close());
 await p.waitForFunction(()=>getComputedStyle(document.querySelector('#stage')).filter==='none');
 assert.equal(errors.length,0);console.log('Store sign-in, guide and stage OK');await b.close()
})().catch(e=>{console.error(e);process.exit(1)})
