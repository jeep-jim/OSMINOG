const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,args:['--no-sandbox']})
 try{
 const p=await b.newPage()
 const errors=[];p.on('pageerror',e=>errors.push(e.message))
 await p.route('https://mouse.invalid/',r=>r.fulfill({contentType:'text/html',body:'<html data-platform="darwin"><div id="workspace"></div><textarea style="margin:300px;width:480px;height:60px"></textarea><footer id="statusbar" style="position:fixed;right:100px;bottom:10px"><button id="input-language-button"></button><button id="input-language-more">v</button></footer></html>'}))
 const start=async()=>{
 await p.goto('https://mouse.invalid/')
 await p.addStyleTag({path:'mouse/tone-input.css'})
 for(let n of ['input-correction','input-language-ui','browsing'])await p.addScriptTag({path:'mouse/'+n+'.js'})
 await p.evaluate(()=>{
  window.beeps=0
  let N={platform:'darwin',onLibrary:()=>{},browser:async()=>{},library:async()=>({items:[],total:0}),inputLanguage:async a=>{if(a==='correction-alert')beeps++;return {currentId:'ru',available:true,layouts:[{id:'ru',language:'ru',label:'Русская'}]}}}
  window.ui=createMouseInputLanguageUI({N,model:{locale:'ru'},status:()=>{},layout:()=>{}})
  window.lib=createMouseBrowsing({N,restore(){},status(){},locale:()=> 'ru',onSidebar(){}})
 })
 }
 await start()
 const line='z yf cfvjv ltkt yt gjyzk rjulf ns e;t'
 await p.locator('textarea').pressSequentially(line,{delay:25})
 await p.waitForTimeout(150)
 console.log(await p.evaluate(()=>[ui.suggestion?.replacement,beeps,document.querySelector('#input-correction-bubble').hidden]))
 assert.equal(await p.evaluate(()=>beeps),1)
 await p.click('[data-input-correction=accept]',{timeout:2000})
 assert.equal(await p.inputValue('textarea'),'я на самом деле не понял когда ты уже')
 await p.click('#input-language-more')
 await p.locator('#mouse-suggest-layout').uncheck({timeout:2000})
 await start()
 await p.locator('textarea').pressSequentially('ghbdtn',{delay:30})
 await p.waitForTimeout(100)
 assert.equal(await p.evaluate(()=>beeps),0)
 await p.evaluate(async()=>{for(let key of ['history','bookmarks','downloads']){await lib.action(key);if(!lib.isOpen())throw Error(key);await lib.action(key);if(lib.isOpen())throw Error(key+' close')}})
 assert.deepEqual(errors,[]);console.log('PASS')
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
