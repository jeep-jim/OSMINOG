'use strict';
const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),path=require('node:path');
const {samplePage}=require('./mouse-page-translation.cjs');
const {detectLanguage}=require('./mouse-translation-language.cjs');
const read=file=>fs.readFileSync(path.join(__dirname,'mouse',file),'utf8');
const options={skip:!process.env.PLAYWRIGHT_EXECUTABLE};
async function fixture(t){
 const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
 const host=await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE,headless:true});
 t.after(()=>host.close());
 const page=await host.newPage({viewport:{width:498,height:550}});
 await page.route('**/*',route=>route.abort());
 return page;
}
test('translation functions ship in the trusted shell, not in a page preload',()=>{
 const index=read('index.html');assert.match(index,/href="page-translation.css"/);
 assert.ok(index.indexOf('src="page-translation.js"')>0&&index.indexOf('src="page-translation.js"')<index.indexOf('src="browser.js"'));
 assert.ok(!fs.readFileSync(path.join(__dirname,'mouse-page-preload.cjs'),'utf8').includes('mouse:translate-page'));
});
test('isolated page sampling excludes controls, hidden and marked text and respects no-translate',options,async t=>{
 const page=await fixture(t);
 await page.setContent(`<!doctype html><html lang="en-US"><body>
 <p>We have been looking for the best way to travel from the city to the mountains with our family. This is a short guide to the local train and bus services and how you can use them.</p>
 <div style="visibility:hidden">hiddenOne</div><div style="display:none">hiddenTwo</div>
 <form><textarea>secret</textarea><input value="hiddenThree"></form><div contenteditable>secret</div>
 <code>secret</code><div class="notranslate">secret</div></body></html>`);
 const result=await page.evaluate(samplePage);
 assert.equal(result.declared,'en-US');assert.doesNotMatch(result.text,/secret|hidden/);
 assert.equal(detectLanguage(result.text,result.declared,'ru'),'en');
 assert.equal(detectLanguage(result.text,result.declared,'en'),'');
 await page.setContent('<html><body><p>text</p><input type="password"></body></html>');
 assert.equal(await page.evaluate(samplePage),null);
 await page.setContent('<html translate="no"><body>text</body></html>');
 assert.equal(await page.evaluate(samplePage),null);
});
test('translation controls reserve space, stay inside narrow panes and never open the service by themselves',options,async t=>{
 const page=await fixture(t);
 const html=read('index.html'),pane=html.split('<template id="pane-template">')[1].split('</template>')[0];
 await page.setContent(`<!doctype html><html lang="ru" data-platform="darwin"><body><main id="stage">${pane}</main></body></html>`);
 const styles=[...html.matchAll(/<link rel="stylesheet" href="([\w.-]+\.css)"/g)].map(x=>read(x[1]));
 await page.addStyleTag({content:styles.join('\n')+'\n#stage{position:fixed;inset:0;width:100vw;height:100vh}body{margin:0;display:block}'});
 await page.addScriptTag({content:read('page-translation.js')});
 await page.evaluate(()=>{
  const pane=document.querySelector('.pane');pane.dataset.pane='p0';pane.classList.add('active');
  const calls=window.calls=[];const api={translatePage:async args=>{calls.push(args);return true;}};
  window.render=(locale='ru',language='en',token='offer')=>MouseTranslation.sync(pane,
    {id:'active',translationId:token,translationRu:language,translationEn:language},locale,api,()=>{});
 });
 const row=page.locator('.page-translation');
 for(const [width,locale,language] of [[480,'ru','en'],[228,'en','ru'],[168,'ru','zh']]){
  await page.setViewportSize({width,height:550});
  await page.evaluate(([locale,language])=>{render(locale,language);render(locale,language);},[locale,language]);
  assert.equal(await row.count(),1);
  const visible=await row.evaluate(r=>{
   const rect=n=>n.getBoundingClientRect(),a=rect(r),b=rect(r.nextElementSibling);
   return [a.width,a.height,b.y-a.bottom,...[...r.querySelectorAll('button')].map(btn=>rect(btn).right<=innerWidth+1&&btn.clientWidth+1>=btn.scrollWidth&&rect(btn).height>0)];
  });
  assert.ok(visible[0]>0&&visible[1]>0&&visible[2]>=-1&&visible[3]&&visible[4],JSON.stringify({width,visible}));
 }
 assert.deepEqual(await page.evaluate(()=>window.calls),[]);
 await page.locator('.page-translation-dismiss').click();
 assert.equal(await row.count(),0);
 await page.evaluate(()=>render('ru','ru'));assert.equal(await row.count(),0);
 await page.evaluate(()=>render('en','ru','second'));
 await page.locator('.page-translation-action').click();
 assert.deepEqual(await page.evaluate(()=>window.calls),[{action:'dismiss',id:'active',token:'offer',target:'ru'},
  {action:'translate',id:'active',token:'second',target:'en'}]);
});
test('a validated offer and translation controls remain visible while the page is still loading',options,async t=>{
 const page=await fixture(t);
 await page.setContent('<section class="pane"><div class="page-slot"></div></section>');
 await page.addScriptTag({content:read('page-translation.js')});
 await page.evaluate(()=>{
  window.requests=[];
  window.render=state=>MouseTranslation.sync(document.querySelector('.pane'),
   {id:'slow',loading:true,translationId:'early-offer',translationRu:'ko',...state},'ru',
   {translatePage:async request=>{requests.push(request);return true;}},()=>{});
  render({});
 });
 assert.equal(await page.locator('.page-translation').count(),1);
 assert.deepEqual(await page.evaluate(()=>requests),[]);
 await page.locator('.page-translation-action').click();
 assert.deepEqual(await page.evaluate(()=>requests),[{action:'translate',id:'slow',token:'early-offer',target:'ru'}]);
 await page.evaluate(()=>render({translationId:'working',translationStatus:'working'}));
 assert.equal(await page.locator('.page-translation-action').textContent(),'Отменить');
 await page.evaluate(()=>render({translationId:'done',translationStatus:'done'}));
 assert.equal(await page.locator('.page-translation-action').textContent(),'Показать оригинал');
 await page.evaluate(()=>render({error:'navigation failed'}));
 assert.equal(await page.locator('.page-translation').count(),0);
});
test('direct translation updates the same document, preserves interactive state, and restores only unchanged translated nodes',options,async t=>{
 const page=await fixture(t);
 const {createPageTranslation}=require('./mouse-page-translation.cjs');
 const url='https://catalog.example.org/car?ref=local-only';
 await page.route(url,route=>route.fulfill({contentType:'text/html; charset=utf-8',body:`<!doctype html><html lang="zh"><body>
  <h1> 汽车价格 </h1><p>你好世界</p><small>你好世界</small>
  <button id="more">详情</button><p id="changed">今天</p>
  <div hidden>hidden words</div><div style="display:none">hidden words</div>
  <div contenteditable>private message</div><code>secret code</code><input value="draft">
  <div data-private>private text</div><p>person@example.org</p>
  <textarea>user draft</textarea><span translate="no">do not translate</span>
  <div role="textbox">draft</div><script>window.clicked=0;document.querySelector('#more').addEventListener('click',()=>window.clicked++);</script>
 </body></html>`}));
 await page.goto(url);
 const session={},wc={session,mainFrame:{},isDestroyed:()=>false,getURL:()=>page.url(),
  executeJavaScriptInIsolatedWorld:(world,steps)=>{assert.equal(world,1492);return page.evaluate(steps[0].code);}};
 const tab={id:'one',project:'mouse',visible:true,view:{webContents:wc}};
 const browser={tabs:new Map([[tab.id,tab]]),session,project:'mouse',pageStateChanged:()=>{},
  mouseOpenFrom:()=>assert.fail('must never open a translation tab')};
 let sent=null;
 const fake=async texts=>{sent=texts;return ['Цена автомобиля','Привет, мир','Подробнее','<i>Сегодня</i>'];};
 const service=createPageTranslation({browser,extensions:{chromiumId:id=>id},locale:()=>'ru',available:()=>true,translate:fake});
 const wait=async fn=>{for(let i=0;i<100;i++){if(await fn())return;await new Promise(resolve=>setTimeout(resolve,25));}assert.fail('inline update timed out');};
 assert.equal(service.contextItem(tab).click(),true);
 await wait(()=>service.snapshot(tab).translationStatus==='done');
 assert.deepEqual(sent,['汽车价格','你好世界','详情','今天']);
 assert.equal(page.url(),url);assert.equal(page.context().pages().length,1);
 assert.equal(await page.locator('h1').textContent(),' Цена автомобиля ');
 assert.equal(await page.locator('small').textContent(),'Привет, мир');
 assert.equal(await page.locator('#changed').textContent(),'<i>Сегодня</i>');
 assert.equal(await page.locator('#changed i').count(),0);
 assert.equal(await page.locator('input').inputValue(),'draft');
 assert.equal(await page.locator('textarea').inputValue(),'user draft');
 await page.locator('#more').click();assert.equal(await page.evaluate(()=>window.clicked),1);
 await page.locator('#changed').evaluate(el=>el.firstChild.data='new title');
 assert.equal(service.contextItem(tab).click(),true);
 await wait(async()=>await page.locator('h1').textContent()===' 汽车价格 ');
 assert.equal(await page.locator('#changed').textContent(),'new title');
 assert.equal(await page.locator('#more').textContent(),'详情');
});
test('choose another language, translate new phrases on demand and recover both originals',options,async t=>{
 const page=await fixture(t);
 await page.setContent('<section class="pane"><div class="page-slot"></div></section>');
 await page.addScriptTag({content:read('page-translation.js')});
 await page.evaluate(()=>MouseTranslation.sync(document.querySelector('.pane'),
  {id:'one',translationId:'abc',translationStatus:'done',translationTarget:'ru'},'ru',
  {translatePage:async request=>{window.chosen=request;return true;}},()=>{}));
 const optionsList=await page.locator('.page-translation-language option').evaluateAll(items=>items.map(el=>el.value));
 for(const code of ['en','ru','uk','hi','fa','tr','pt','kk','uz','ar','ur','id','es','it','fr','de','zh-CN','ms','ja','ko'])assert.ok(optionsList.includes(code));
 assert.equal(await page.locator('.page-translation-refresh').getAttribute('title'),'Перевести новый текст');
 await page.selectOption('.page-translation-language','fr');
 assert.deepEqual(await page.evaluate(()=>window.chosen),{action:'language',id:'one',token:'abc',target:'ru',language:'fr'});
 const {createPageTranslation}=require('./mouse-page-translation.cjs');
 const url='https://catalog.example.org',session={},wc={session,mainFrame:{},isDestroyed:()=>false,getURL:()=>page.url(),
  executeJavaScriptInIsolatedWorld:(_,steps)=>page.evaluate(steps[0].code)};
 const tab={id:'one',project:'mouse',visible:true,view:{webContents:wc}};
 const browser={tabs:new Map([['one',tab]]),session,project:'mouse',pageStateChanged:()=>{}};
 await page.route(url+'/',r=>r.fulfill({contentType:'text/html',body:'<h1>Hello</h1><input value="draft">'}));
 await page.goto(url);
 const requests=[];
 const service=createPageTranslation({browser,extensions:{chromiumId:id=>id},locale:()=>'ru',available:()=>true,
  translate:async (texts,lang)=>{requests.push([lang,texts]);return texts.map(text=>lang+' '+text);}});
 const done=async()=>{for(let i=0;i<100;i++){if(service.snapshot(tab).translationStatus==='done')return;await new Promise(resolve=>setTimeout(resolve,15));}assert.fail('Translation not ready');};
 const ask=(action,language)=>service.respond({id:'one',action,language,target:'ru',token:service.snapshot(tab).translationId});
 assert.equal(service.contextItem(tab).click(),true);await done();
 await page.evaluate(()=>{document.body.insertAdjacentHTML('beforeend','<p>World</p><div contenteditable>draft</div>');});
 assert.equal(ask('refresh'),true);await done();
 assert.equal(await page.textContent('h1'),'ru Hello');assert.equal(await page.textContent('p'),'ru World');
 assert.deepEqual(requests,[['ru',['Hello']],['ru',['World']]]);
 assert.equal(ask('language','fr'),true);await done();
 assert.equal(await page.textContent('h1'),'fr Hello');assert.equal(await page.textContent('p'),'fr World');
 assert.deepEqual(requests[2],['fr',['Hello','World']]);
 assert.equal(ask('original'),true);
 await page.waitForFunction(()=>document.querySelector('h1').textContent==='Hello');
 assert.equal(await page.textContent('p'),'World');assert.equal(await page.inputValue('input'),'draft');
});
