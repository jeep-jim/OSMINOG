const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE||undefined});
 try{
 const page=await browser.newPage({viewport:{width:1024,height:720}});
 await page.setContent('<button id="notebook-button"></button><div id="workspace" style="position:relative;height:650px"><aside id="ai-panel" style="position:absolute;right:0;width:360px;height:100%"><textarea id="chat"></textarea></aside></div>');
 await page.addStyleTag({path:'mouse/notebook.css'});
 for(const path of ['mouse/notebook-core.js','mouse/notebook.js'])await page.addScriptTag({path});
 const result=await page.evaluate(async platform=>{
 document.documentElement.dataset.platform=platform;
 let note={id:'n1',revision:1,title:'Журнал',text:'1\n2\n3\n4\n5\n6',updatedAt:Date.now()};
 const N={platform,notebook:async(op,a)=>{
 if(op==='state')return {notes:[structuredClone(note)],ui:{active:'n1',view:'edit',listOpen:false}};
 if(op==='save'){if(a.revision!==note.revision)throw Error('stale');note={...a,updatedAt:Date.now(),revision:a.revision+1};}
 return structuredClone(note);
 }};
 const book=createMouseNotebook({N}),chat=document.querySelector('#chat'),panel=document.querySelector('#ai-panel'),left=panel.getBoundingClientRect().left;
 chat.value='контекст';await book.open();book.fitSide();
 const ok=()=>document.querySelector('#mouse-notebook').getBoundingClientRect().right<=left&&panel.getBoundingClientRect().left===left&&document.elementFromPoint(left+10,chat.getBoundingClientRect().top+5)===chat;
 if(!ok()||!await book.homeAction('append','7',{target:book.homeTarget()}))throw Error('failed append or overlap');
 chat.focus();chat.value+='!';if(!ok()||document.activeElement!==chat)throw Error('chat unavailable');
 if(!await book.homeAction('find','7',{target:book.homeTarget()}))throw Error('find');
 if(!await book.homeAction('insert','["7","7!"]',{target:book.homeTarget()}))throw Error('insert');
 if(!await book.homeAction('minimize','',{target:book.homeTarget()}))throw Error('minimize');
 if(book.homeRead(0))throw Error('hidden note');
 await book.open();if(!ok()||book.homeRead(0).text!==note.text)throw Error('reopen');
 return [note.text,chat.value,note.revision];
 },process.argv[2]);
 assert.deepEqual(result,['1\n2\n3\n4\n5\n6\n7!','контекст!',3]);console.log(process.argv[2],'notebook passed');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
