'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {startSystem,knownRussian,compactContext,statusText}=require('./apple-system.cjs');
const {runAgent}=require('./agent.cjs');
const available={status:'available',russianModel:false,englishModel:true,russianTranslation:false};
test('requires system model, no fallback model or download',async()=>{
 await assert.rejects(startSystem({capabilities:{status:'modelNotReady'}}),/ничего не скачивает/);
 for(const status of ['deviceNotEligible','appleIntelligenceNotEnabled','unavailable'])assert.ok(statusText(status).length>10);
 const source=fs.readFileSync(path.join(__dirname,'apple-system.cjs'),'utf8');
 assert.doesNotMatch(source,/require\(['"]node:https?['"]\)|huggingface\.co|download\(/);
});
test('Russian simple commands keep explicit intent; arbitrary speech is refused without local translation',async()=>{
 assert.match(knownRussian('Открой блокнот'),/notebook/);assert.match(knownRussian('Перечисли все окна'),/List/);
 assert.equal(knownRussian('напиши Антону сложное сообщение и отправь его'),null);
 const calls=[];
 const r=await startSystem({capabilities:available,invoke:async q=>{calls.push(q);return {kind:'answer',text:'OK'};}});
 const result=JSON.parse(await r.modelAdapter.complete([{role:'system',content:'x'},{role:'user',content:'напиши Антону длинное сообщение и отправь'}],{}));
 assert.match(result.text,/Русский язык/);assert.equal(calls.length,0);
 await r.modelAdapter.complete([{role:'system',content:'x'},{role:'user',content:'Открой блокнот'}],{});
 assert.equal(calls[0].op,'complete');assert.match(calls[0].prompt,/notebook/);
 r.stop();await assert.rejects(r.modelAdapter.complete([]),/Остановлено/);
});
test('Russian translation uses only declared installed resources',async()=>{
 const calls=[];const runtime=await startSystem({capabilities:{...available,russianTranslation:true},invoke:async q=>{
  calls.push(q);if(q.op==='translate')return {text:q.language==='ru'?'Read the window':'Прочитано'};
  return {kind:'answer',text:'Read'};}});
 const res=JSON.parse(await runtime.modelAdapter.complete([{role:'system',content:'x'},{role:'user',content:'прочитай окно'}],{}));
 assert.equal(res.text,'Прочитано');assert.deepEqual(calls.map(q=>q.op),['translate','complete','translate']);
});
test('whole-Home text action uses actual tool and verifies before answer, OCR-only rejects coordinates',async()=>{
 const steps=[{kind:'tool',name:'list_windows',args:{}},{kind:'tool',name:'window_controls',args:{window:'w1'}},{kind:'tool',name:'act_on_window',args:{window:'w1',action:'click',target:'c1'}},{kind:'answer',text:'READY'}];
 const r=await startSystem({capabilities:available,invoke:async()=>steps.shift()});
 let calls=[],clicked=false;const result=await runAgent({task:'Click Test',model:r.modelAdapter,valid:()=>true,ocrOnly:true,invoke:async(name,args)=>{calls.push(name);if(name==='act_on_window')clicked=true;return {failed:false,text:clicked?'READY':'Test c1 w1'};}});
 assert.equal(result.status,'observed');assert.deepEqual(calls,['list_windows','window_controls','act_on_window','read_window']);
 const sequence=[{kind:'tool',name:'window_controls',args:{window:'w1'}},{kind:'tool',name:'act_on_window',args:{window:'w1',action:'click',target:'v123'}}];
 let actions=0;const denied=await runAgent({task:'Click',model:{complete:async()=>JSON.stringify(sequence.shift())},valid:()=>true,ocrOnly:true,invoke:async name=>{if(name==='act_on_window')actions++;return {failed:false,text:'c1'};}});
 assert.equal(actions,0);assert.equal(denied.status,'unavailable');
});
test('context keeps user request exact and never sends image payload',()=>{
 const c=compactContext([{role:'system',content:'x'},{role:'user',content:'abc'},{role:'user',content:[{type:'text',text:'w1 c2'},{type:'image_url',image_url:{url:'data:image/png;base64,test'}}]}],'abc');
 assert.match(c,/w1 c2/);assert.doesNotMatch(c,/image_url|base64/);
});

test('initial read-only capability state is allowed during hidden panel load, but mutations and foreign frames are denied',()=>{
 const {isPanelOwner}=require('./panel.cjs');
 const url='file:///mouse-intelligence/panel.html',frame={url};
 const wc={mainFrame:frame,getURL:()=>url};
 let visible=false,destroyed=false;
 const panel={webContents:wc,isVisible:()=>visible,isDestroyed:()=>destroyed};
 const e={sender:wc,senderFrame:frame};
 assert.equal(isPanelOwner(e,panel,url,true,false),true);
 assert.equal(isPanelOwner(e,panel,url,true,true),false);
 assert.equal(isPanelOwner({...e,senderFrame:{url}},panel,url,true,false),false);
 assert.equal(isPanelOwner({...e,sender:{}},panel,url,true,false),false);
 assert.equal(isPanelOwner(e,panel,url,false,false),false);
 visible=true;assert.equal(isPanelOwner(e,panel,url,true,true),true);
 destroyed=true;assert.equal(isPanelOwner(e,panel,url,true,false),false);
});
