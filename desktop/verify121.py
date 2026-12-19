from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(args=['--no-sandbox'])
 t=b.new_page()
 t.set_content('<button id="input-language-button"></button><button id="input-language-more"></button><style>#input-correction-bubble{position:fixed}</style>')
 t.add_script_tag(path='mouse/input-language-ui.js')
 t.evaluate("""()=>{
 window.calls=[]
 window.ui=createMouseInputLanguageUI({N:{platform:'darwin',onInputSuggestion:fn=>window.suggest=fn,inputLanguage:async (op,v)=>{calls.push([op,v]);return {ok:true,available:false,layouts:[]}}},model:{desktopId:'A'},layout(){},status(){}})
 }""")
 t.evaluate("""async()=>{for(let i=0;i<30;i++){
 suggest({token:'t'+i,desktopId:'A',original:'ghbdtn '+'a'.repeat(i),replacement:'привет '+'ф'.repeat(i),from:'en',to:'ru',anchor:{field:{x:40,y:510,width:360,height:80},viewport:{x:0,y:0,width:480,height:620}}})
 await new Promise(requestAnimationFrame)
 if(!ui.bounds()?.width)throw Error('hidden')
 }}""")
 t.wait_for_timeout(2000)
 t.click('[data-input-correction=accept]',timeout=2500)
 assert t.evaluate("calls.some(([op,v])=>op==='accept'&&v.token==='t29')")
 print('inline Mac UI 30 frames + 2 seconds + current apply PASS')
 t.set_content('<select id="sound"><option value="system">system</option></select><button id="start"></button><button id="pause"></button><p></p>')
 t.evaluate("""()=>{window.ops=[];window.capture={call:async(op,v)=>{ops.push([op,v]);return op==='pickerSupported'?true:op==='begin'?v:''},onAction(){}};
 Object.defineProperty(navigator,'mediaDevices',{value:{getDisplayMedia:async()=>{throw new DOMException('test','NotAllowedError')}}})}""")
 t.add_script_tag(path='record.js')
 t.click('#start')
 t.wait_for_function("document.getElementById('start').textContent.includes('macOS')",timeout=1500)
 t.click('#start')
 assert t.evaluate("ops.some(([op,v])=>op==='begin'&&v==='picker')")
 print('denied then manual picker retry PASS')
 b.close()