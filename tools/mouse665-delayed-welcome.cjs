const {chromium}=require(process.env.PLAYWRIGHT_MODULE),assert=require('node:assert/strict'),{pathToFileURL}=require('node:url'),path=require('node:path'),fs=require('node:fs');
const desktop=path.resolve('desktop');
const helper=require(desktop+'/mouse-645-account-smoke.cjs');
const draft=fs.readFileSync(desktop+'/mouse-665-windows-welcome-smoke.cjs','utf8');
const make=new Function('gate','js','helper','before','report','assert','language',draft.slice(draft.indexOf('const focused='),draft.indexOf('const nativeInput='))+'return {ready,beforeLanguagePost}');
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true});
 try{
 for(const [width,height] of [[1120,780],[1104,741],[800,600]])for(const locale of ['ru','en']){
 const p=await browser.newPage({viewport:{width,height}});p.setDefaultTimeout(8000);p.on('pageerror',e=>{throw e;});
 await p.addInitScript(locale=>{
  let resolve;const pending=new Promise(r=>resolve=r),initial={v:1,locale,languageChosen:false,account:{available:true}};
  window.beginFixture=()=>resolve(initial);window.actions=[];
  window.MouseNative={onboarding:async(action,data)=>{actions.push([action,data?.locale||null]);if(action==='state')return pending;
   if(action==='set-language'||action==='dismiss')return {...initial,locale:data?.locale||'ru',languageChosen:true,closed:action==='dismiss'};
   throw Error(action)}};
 },locale);
 await p.goto(pathToFileURL(desktop+'/mouse/welcome.html').href);
 const selector='[data-language="ru"]',js=source=>p.evaluate(source),gate={isMinimized:()=>false,isFocused:()=>true,isVisible:()=>true,getContentBounds:()=>({x:0,y:0,width,height}),webContents:{getZoomFactor:()=>1,isFocused:()=>true}},ledger=[];
 const {ready,beforeLanguagePost}=make(gate,js,helper,{locale,languageChosen:false},{nativeInputs:ledger},assert,selector);
 const sample=async()=>({old:await js('document.hasFocus()&&MouseWelcome.isOpen()'),fresh:await ready(),point:(await helper.nativeClickPresentation({selector,js,win:gate})).state.point,focus:await js('document.activeElement.id')});
 const pre=await sample();assert.ok(pre.old&&!pre.fresh);await p.evaluate(()=>beginFixture());await p.waitForSelector('[data-language][aria-pressed="true"]');const post=await sample();assert.ok(post.fresh);
 const staleHits=pre.point&&await p.evaluate(({x,y})=>Boolean(document.elementFromPoint(x,y)?.closest('[data-language="ru"]')),pre.point);
 await js('('+require(desktop+'/mouse-633-smoke-helpers.cjs').installInputProbe.toString()+')()');
 const until=async(check,label)=>{const end=Date.now()+8000;do{if(await check())return true;await p.waitForTimeout(25)}while(Date.now()<end);throw Error(label)};
 const nativeInput={testClick:async(x,y)=>{await p.mouse.click(x,y);return true}};
 for(const s of [selector,'[data-ob="language-next"]','[data-ob="dismiss"]'])await helper.postNativeClick({selector:s,win:gate,nativeInput,js,until,ledger,platform:'win32',beforePost:s===selector?beforeLanguagePost:undefined});
 assert.deepEqual(await js('actions'),[['state',null],['set-language','ru'],['dismiss',null]]);
 console.log('WELCOME_RENDER_ONLY '+JSON.stringify({width,height,locale,pre,post,staleHits,clicks:ledger.length}));await p.close();
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});