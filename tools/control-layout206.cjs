const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
 try{
 const p=await b.newPage();
 await p.setContent('<style>body{margin:0}#workspace{display:flex;height:100vh}#stage{flex:1;min-width:0}</style><button id="notebook-button"></button><div id="workspace"><main id="stage"></main></div><div id="host"><section id="mouse-control"><h2 tabindex="-1">Mouse Control</h2><div class="ct"><div class="ct-row offer-region"><label class="ct-field">Страна<select><option>Россия</option></select></label><button>Обновить</button></div><div class="ct-row"><button>Опубликовать</button><button>Сохранить черновик</button></div><details class="ct-box ct-tile" open><summary class="ct-row"><b>Example</b><small>1</small></summary><div class="ct-fields"><label class="ct-field">Название<input></label><label class="ct-field">Значок<input type="file"></label></div></details></div></section></div>');
 for(const name of ['mouse-control','control-tools'])await p.addStyleTag({path:'desktop/mouse/'+name+'.css'});
 const src=fs.readFileSync('desktop/mouse/account-ui.js','utf8');
 await p.addScriptTag({content:"let watcher, panel=document.querySelector('#mouse-control'),m={desktopId:1},current=()=>true,tr=r=>r,s={disposers:[]},leaveControl=()=>s.disposers.forEach(f=>f());"+src.slice(src.indexOf('function attachWorkspace'),src.indexOf('function renewOwner'))+";attachWorkspace(s)"});
 await p.waitForSelector('#owner-workspace',{timeout:2500});
 for(const width of [320,375,412,768,1024,1440,1920]){
 await p.setViewportSize({width,height:800});
 const result=await p.evaluate(()=>{const el=document.querySelector('#mouse-control');return [el.scrollWidth-el.clientWidth,...Array.from(el.querySelectorAll('button,select,input'),e=>e.offsetHeight)]});
 console.log(width,result);assert.deepEqual(result,[0,40,40,40,40,40,40]);
 }
 await p.click('.yellow');assert.equal(await p.isVisible('#owner-workspace'),false);
 await p.click('#owner-launch');await p.click('.green');assert.equal(await p.isVisible('#stage'),false);
 await p.evaluate(()=>{m.desktopId=2;document.querySelector('#stage').replaceChildren('room')});
 assert.equal(await p.isVisible('#stage'),true);await p.click('#owner-launch');await p.click('.red');assert.equal(await p.locator('#owner-workspace').count(),0);
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
