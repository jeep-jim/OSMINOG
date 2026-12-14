'use strict';
// Real renderer, Settings, native overlay barrier and controls. Only the OS bridge is simulated.
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const read=file=>fs.readFileSync(require.resolve('./mouse/'+file),'utf8');

async function setup(t,platform='darwin'){
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1120,height:740}});
 page.setDefaultTimeout(20000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));t.after(()=>assert.deepEqual(errors,[]));
 await page.route('**/*',route=>route.abort());
 const html=read('index.html'),toolbar=html.match(/<header class="toolbar"[\s\S]*?<\/header>/)[0];
 const dialog=html.match(/<dialog id="settings-dialog"[\s\S]*?<\/dialog>/)[0];
 await page.setContent(`<!doctype html><html data-platform="${platform}" data-theme="dark"><body>${toolbar}<div id="workspace"></div>${dialog}</body></html>`);
 for(const name of ['browser','mouse','mouse-final','appearance','settings-glass','settings-overlay','room-tabs','voice-home'])await page.addStyleTag({content:read(name+'.css')});
 for(const name of ['overlays','i18n','appearance','layout','temperature','chrome-surface-settings','settings-panel','voice-home'])await page.addScriptTag({content:read(name+'.js')});
 await page.evaluate(async platform=>{
  window.results=[];window.calls=[];window.barriers=[];
  window.model={locale:'ru',theme:'dark',appearance:MouseAppearance.normalize({}),tree:MouseLayout.preset(1),aiWidth:300,privateMode:false,controlSettings:{}};
  window.state={enabled:false,phase:'off',name:'',accountName:'Антон',dates:[],apps:[]};
  window.N={
   platform,version:'test',onZoom(){},onUpdate(){},onLibrary(){},
   overlay:async request=>barriers.push(request.blocked),zoom:async()=>({factor:1}),update:async()=>({phase:'idle'}),
   archive:async()=>({enabled:false,count:0}),import:async()=>({bookmarksCount:0,passwords:{available:true,count:0}}),
   onVoiceHome(fn){window.push=fn;},
   async voiceHome(action,args){
    calls.push({action,args});
    if(window.delay===action)return new Promise(resolve=>{window.reply=resolve;});
    if(window.failure)return {error:window.failure};
    if(action==='enable')Object.assign(state,{enabled:true,phase:'waiting'});
    if(action==='chatgptMic')state.chatgptMic=args.enabled;
    if(action==='disable')Object.assign(state,{enabled:false,phase:'off'});
    if(action==='rename')state.name=args.name;
    if(action==='addDate')state.dates.push({...args,id:'d1'});
    if(action==='removeDate')state.dates=state.dates.filter(x=>x.id!==args.id);
    if(action==='addApp')state.apps.push({...args,id:'a1'});
    if(action==='removeApp')state.apps=state.apps.filter(x=>x.id!==args.id);
    if(action==='resume')state.phase='waiting';
    return structuredClone(state);
   }
  };
  const status=value=>results.push(value),{show}=createMouseOverlays({N,restore(){},error:status});
  window.voice=createMouseVoiceHome({N,model,show,status});
  window.settings=createMouseSettings({N,model,show,status,onSidebar(){},onVoiceHome:voice?.open});
  await voice?.sync();await settings.open();
 },platform);
 return page;
}

test('Voice UI requires opt-in, shows actual phases, resumes after chat and stops in the toolbar',async t=>{
 const page=await setup(t),indicator=page.locator('#mouse-voice-indicator'),toggle=page.locator('#voice-enable');
 await page.fill('#settings-search','микрофон');await page.click('#settings-voice-open');
 await page.waitForSelector('#mouse-voice-home[open]');
 assert.equal(await page.isVisible('#settings-dialog'),false);
 assert.equal(await page.evaluate(()=>barriers.at(-1)),true);
 assert.equal(await indicator.isVisible(),false);assert.equal(await toggle.isChecked(),false);
 assert.ok(await page.evaluate(()=>calls.every(c=>c.action==='state')));
 await page.click('#voice-guide');
 for(const phrase of ['Маус, я дома!', 'Маус, сверни это','Маус, активируйся','Маус, голос','Маус, стоп','Маус, верни команды','Маус, дай код','Маус, подключи весь Дом с управлением','Маус, вставь код'])assert.ok((await page.innerText('#mouse-voice-home details')).includes(phrase));
 await page.click('#voice-guide');
 await page.evaluate(()=>window.failure='Нет доступа к микрофону.');
 await toggle.click();
 assert.equal(await toggle.isChecked(),false);assert.equal(await indicator.isVisible(),false);
 assert.equal(await page.innerText('#voice-error'),'Нет доступа к микрофону.');
 await page.evaluate(()=>window.failure='');await toggle.click();
 assert.equal(await toggle.isChecked(),true);assert.equal(await indicator.isVisible(),true);
 await page.evaluate(()=>push({...state,awakened:true}));
 await page.waitForSelector('#mouse-voice-home',{state:'hidden'});
 await indicator.locator('button').first().click();
 await page.fill('#voice-name','Мой выбор');
 await page.evaluate(()=>push({...state,awakened:true}));
 assert.equal(await page.isVisible('#mouse-voice-home'),true);
 await page.evaluate(()=>push({...state,phase:'listening'}));
 assert.equal(await page.inputValue('#voice-name'),'Мой выбор');
 assert.equal(await page.innerText('#voice-phase'),'Слушаю');
 await page.evaluate(()=>push({...state,phase:'handoff'}));assert.match(await page.innerText('#voice-phase'),/команды/);await page.click('#voice-resume');
 assert.equal(await page.evaluate(()=>calls.at(-1).action),'resume');
 assert.equal(await page.innerText('#voice-phase'),'Жду фразу');
 await page.press('#voice-enable','Escape');await page.waitForSelector('#mouse-voice-home',{state:'hidden'});
 await page.evaluate(()=>push({...state,reminder:'Встреча'}));
 assert.equal(await page.evaluate(()=>results.at(-1)),'Встреча');
 await indicator.locator('button').first().click();await page.click('#voice-close');
 await indicator.locator('button').last().click();
 assert.equal(await page.evaluate(()=>calls.at(-1).action),'disable');assert.equal(await indicator.isVisible(),false);
});

test('ChatGPT voice switch is separate from listening and follows the saved profile on reopen',async t=>{
 const page=await setup(t),mic=page.locator('#voice-chatgpt');
 await page.click('#settings-voice-open');
 assert.equal(await mic.isChecked(),false);
 assert.match(await page.innerText('#voice-chatgpt-hint'),/chatgpt\.com/);
 await mic.click();
 assert.deepEqual(await page.evaluate(()=>calls.at(-1)),{action:'chatgptMic',args:{enabled:true}});
 assert.equal(await page.isChecked('#voice-enable'),false);
 await page.click('#voice-close');await page.evaluate(async()=>{model.locale='en';await voice.open();});
 assert.equal(await mic.isChecked(),true);
 assert.match(await page.innerText('#voice-chatgpt-label'),/ChatGPT microphone/);
 await mic.click();assert.equal(await mic.isChecked(),false);
 assert.ok(await page.evaluate(()=>calls.every(c=>['state','chatgptMic'].includes(c.action))));
});
test('Local profile preserves literal names, local wall time, annual flag and app aliases in both languages',async t=>{
 const page=await setup(t);
 await page.evaluate(async()=>{model.locale='en';settings.sync();await voice.sync();});
 await page.fill('#settings-search','voice');await page.click('#settings-voice-open');
 assert.equal(await page.innerText('#voice-save'),'Save');
 assert.equal(await page.getAttribute('#voice-name','placeholder'),'Антон');
 await page.fill('#voice-name','  Ира ');await page.click('#voice-save');
 assert.equal(await page.inputValue('#voice-name'),'Ира');
 await page.fill('#voice-name','');await page.click('#voice-save');
 assert.equal(await page.getAttribute('#voice-name','placeholder'),'Антон');
 const title='<a>День рождения</a>',when='2032-02-29T19:40';
 await page.fill('#voice-date-title',title);await page.fill('#voice-when',when);await page.check('#voice-annual');
 await page.click('#voice-add-date');
 assert.deepEqual(await page.evaluate(()=>calls.at(-1)),{action:'addDate',args:{title,when,annual:true}});
 assert.equal(await page.locator('#voice-dates a').count(),0);
 assert.match(await page.innerText('#voice-dates'),/19:40 · every year/);
 await page.click('#voice-dates button');assert.deepEqual(await page.evaluate(()=>calls.at(-1)),{action:'removeDate',args:{id:'d1'}});
 await page.fill('#voice-alias','app42');await page.click('#voice-add-app');assert.ok(await page.isVisible('#voice-error'));
 assert.ok(await page.evaluate(()=>!calls.some(c=>c.action==='addApp')));
 await page.fill('#voice-alias','мой калькулятор');await page.click('#voice-add-app');
 assert.deepEqual(await page.evaluate(()=>calls.at(-1)),{action:'addApp',args:{name:'мой калькулятор'}});
 await page.setViewportSize({width:385,height:560});
 assert.ok(await page.evaluate(()=>{const body=document.querySelector('.voice-body');return body.clientWidth>=body.scrollWidth;}));
 await page.click('#voice-apps button');assert.deepEqual(await page.evaluate(()=>calls.at(-1)),{action:'removeApp',args:{id:'a1'}});
 assert.ok(await page.evaluate(()=>!calls.some(c=>c.action==='enable')));
});

test('Late snapshots cannot override live status or bring private profile data into incognito',async t=>{
 const page=await setup(t);
 await page.click('#settings-voice-open');await page.waitForSelector('#mouse-voice-home[open]');
 await page.evaluate(async()=>{
  window.delay='state';const req=voice.sync();
  push({...state,enabled:true,phase:'speaking'});reply(state);await req;
 });
 assert.equal(await page.innerText('#voice-phase'),'Говорю');
 await page.evaluate(async()=>{
  const req=voice.sync();model.privateMode=true;voice.sync();
  reply({...state,enabled:true,phase:'listening',name:'Антон'});await req;
  push({...state,enabled:true,phase:'listening',reminder:'Личное'});await settings.open();
 });
 await page.fill('#settings-search','микрофон');
 assert.equal(await page.locator('#settings-voice-open').isVisible(),false);
 assert.equal(await page.locator('#mouse-voice-home').isVisible(),false);
 assert.equal(await page.locator('#mouse-voice-indicator').isVisible(),false);
 assert.equal(await page.inputValue('#voice-name'),'');
 assert.equal(await page.evaluate(()=>results.includes('Личное')),false);
});
test('Other platforms do not install controls or query voice state',async t=>{
 const page=await setup(t,'win32');
 assert.equal(await page.locator('#settings-voice-open,#mouse-voice-home,#mouse-voice-indicator').count(),0);
 assert.deepEqual(await page.evaluate(()=>calls),[]);
});

test('reopening Settings in the same turn survives its previous queued close event',async t=>{
 const page=await setup(t);
 const state=await page.evaluate(async()=>{
  const dialog=document.querySelector('#settings-dialog');
  const closed=new Promise(resolve=>dialog.addEventListener('close',()=>resolve(true),{once:true}));
  settings.close();
  await settings.open();
  await closed;
  return [dialog.open,settings.isOpen()];
 });
 assert.deepEqual(state,[true,true]);
 await page.fill('#settings-search','микрофон');
 assert.equal(await page.isVisible('#settings-voice-open'),true);
});
