import sys
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
import threading,http.server
http.server.SimpleHTTPRequestHandler.extensions_map.update({'.mjs':'application/javascript; charset=utf-8','.js':'application/javascript; charset=utf-8'})
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),http.server.SimpleHTTPRequestHandler)
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:%s/'%server.server_port
with sync_playwright() as pw:
 b=pw.chromium.launch()
 p=b.new_page();p.set_default_timeout(10000);p.on('pageerror',lambda e: print('ERR',e));p.on('console',lambda m:print(m.text[:120]) if m.type=='log' else None)
 p.route(url+'fixture',lambda r:r.fulfill(content_type='text/html; charset=utf-8',body='<!doctype html>'))
 p.goto(url+'fixture')
 p.set_content('<!doctype html><div class="document-pane"><div class="document-editor-host"></div></div>')
 for f in ['documents.css','document-pdf-text.css']:p.add_style_tag(path=f)
 p.evaluate('()=>{Map.prototype.getOrInsertComputed??=function(k,f){if(!this.has(k))this.set(k,f(k));return this.get(k)}}')
 for f in ['document-vendor/pdf-lib.min.js','document-pdf-model.js','document-pdf-text.js','document-pdf.js']:p.add_script_tag(url=url+f)
 p.evaluate("""async()=>{let d=await PDFLib.PDFDocument.create(),page=d.addPage([420,480]);page.drawText('Before',{size:18,x:35,y:385});d.addPage();let g=d.addPage([420,480]);for(const [i,c] of [...'HELLO'].entries())g.drawText(c,{size:14,x:30+11*i,y:360});g.drawLine({start:{x:30,y:320},end:{x:220,y:320},thickness:1});window.ed=await createMousePDFEditor({host:document.querySelector('.document-editor-host'),document:{bytes:await d.save()},status:console.log,onChange:()=>{}})}""")
 p.locator('nav [data-pdf-tool=edit]').click();p.wait_for_timeout(300);p.locator('[data-source-id]').first.click();p.locator('.inlineBox > textarea').first.fill('After');p.locator('.inlineBox button').last.click();p.keyboard.press('Enter');p.wait_for_timeout(450)
 assert p.evaluate("""async()=>{let d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,d,1)).runs.map(r=>[r.before,r.state.size])}""")==[['After',19]]
 for redo,expected in [(False,'Before'),(True,'After')]:
  p.evaluate("redo=>ed.navigateHistory(redo)",redo)
  p.wait_for_timeout(400)
  assert p.evaluate("""async()=>{let d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,d,1)).runs[0].before}""")==expected
 p.locator('aside canvas').nth(1).click();p.wait_for_timeout(200);assert p.evaluate('ed.getView().page')==2
 p.locator('aside button').last.click()
 assert p.locator('aside button').last.bounding_box()['y']>600
 p.locator('nav button').last.click()
 assert p.locator('nav.wide').count()==1
 p.locator('nav [data-pdf-tool=pen]').click()
 p.wait_for_timeout(350)
 r=p.locator('.document-pdf-ink').bounding_box()
 p.mouse.move(r['x']+50,r['y']+60)
 p.mouse.down()
 p.mouse.move(r['x']+210,r['y']+85,steps=4)
 p.mouse.up()
 a,b=p.evaluate("ed.getDraft().pdf.edits.at(-1).points")
 assert a[1]==b[1]
 p.keyboard.press('Control+z')
 p.wait_for_timeout(200)
 assert p.locator('.pdfMark').count()==0
 p.keyboard.press('Control+Shift+z')
 p.wait_for_timeout(200)
 assert p.locator('.pdfMark').count()==1

 p.locator('aside button').last.click()
 p.locator('aside canvas').last.click()
 p.wait_for_timeout(500)
 assert p.evaluate('ed.getView().page')==3
 print('grid',p.locator('.pdfGrid').count())
 p.locator('nav [data-pdf-tool=edit]').click()
 p.wait_for_timeout(400)
 p.locator('[data-source-id]').nth(2).click()
 field=p.locator('.inlineBox > textarea')
 print('field',field.input_value())
 assert field.input_value()=='HELLO'
 field.focus()
 field.evaluate('(el)=>el.setSelectionRange(2,2)')
 field.press('Shift+Enter')
 assert field.input_value()=='HE\nLLO' and field.evaluate('(el)=>el.selectionStart===3 && document.activeElement===el')
 field.fill('HELLO!')
 field.press('Enter')
 p.wait_for_timeout(400)
 assert p.evaluate("""async()=>{let d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,d,3)).runs.map(r=>r.before).join('')}""")=='HELLO!'
 p.evaluate("""()=>{window.calls=[];window.MouseNative={documents:async(k,args)=>{calls.push(args.source);return args.source==='HELLO!'?'Привет!':'После'}}}""")
 p.locator('nav [data-pdf-tool=translate]').click()
 p.wait_for_timeout(400)
 r=p.locator('.document-pdf-ink').bounding_box()
 p.mouse.move(r['x']+18,r['y']+95)
 p.mouse.down()
 p.mouse.move(r['x']+136,r['y']+150,steps=5)
 p.mouse.up()
 p.locator('dialog [data-close]').wait_for()
 assert p.locator('dialog [data-full]').count()==0
 assert p.evaluate('calls.length')==0
 p.locator('dialog header [data-start]').click()
 p.wait_for_function("document.querySelector('dialog textarea:last-of-type') && document.querySelectorAll('dialog textarea')[1].value.trim()==='Привет!'")
 p.locator('dialog [data-close]').click()
 p.locator('nav [title="Перевести весь документ"]').click()
 assert p.locator('dialog').count()==0 and p.evaluate('calls.length')==1
 p.locator('[data-all]').click()
 p.wait_for_function("document.querySelector('.pdf-language-strip span').textContent.includes('Режим чтения')")
 assert p.evaluate("calls.includes('After')&&calls.includes('HELLO!')")
 assert p.locator('.pdf-reading span').filter(has_text='Привет!').count()==1
 p.locator('aside canvas').first.click()
 p.wait_for_timeout(600)
 p.locator('.pdf-reading span').filter(has_text='После').first.wait_for()
 assert p.evaluate("""async()=>{let d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,d,1)).runs[0].before}""")=='After'
 p.locator('[data-original]').click()
 assert p.locator('.pdf-reading').count()==0
 p.locator('.document-pdf-scroll').hover()
 p.mouse.wheel(0,570)
 p.wait_for_timeout(700)
 assert p.evaluate('ed.getView().page')==2

 p.evaluate("""async()=>{
 ed.dispose()
 const P=PDFLib,d=await P.PDFDocument.create(),page=d.addPage([420,480]),ctx=d.context
 const names='A Be Ve Ge De Ie Zhe Ze Ii Iishort Ka El Em En O Pe Er Es Te U Ef Kha Tse Che Sha Shcha Hardsign Yeri Softsign Ereversed IU IA'.split(' ').map(n=>n+'cyrillic')
 const font=ctx.register(ctx.obj({Type:'Font',Subtype:'TrueType',BaseFont:'ArialMT',Encoding:{Type:'Encoding',BaseEncoding:'WinAnsiEncoding',Differences:[192,...names]},FirstChar:32,LastChar:223,Widths:Array(192).fill(550)}))
 page.node.set(P.PDFName.of('Resources'),ctx.obj({Font:{F1:font}}))
 const hex=t=>Array.from(t,c=>(c.charCodeAt(0)-1040+192).toString(16)).join('')
 const body=['ИВАНОВ','СЕРГЕЙ','ПЕТРОВИЧ'].map((t,i)=>'1 0 0 1 '+(30+51*i)+' 300 Tm <'+hex(t)+'> Tj').join(' ')
 page.node.set(P.PDFName.of('Contents'),ctx.register(ctx.flateStream('BT /F1 14 Tf '+body+' ET')))
 window.ed=await createMousePDFEditor({host:document.querySelector('.document-editor-host'),document:{bytes:await d.save()},status:console.log,onChange:()=>{}})
 }""")
 p.locator('nav [data-pdf-tool=edit]').click()
 p.locator('[data-source-id]').nth(1).click()
 field=p.locator('.inlineBox > textarea').first
 assert field.input_value()=='ИВАНОВ СЕРГЕЙ ПЕТРОВИЧ',field.input_value()
 field.fill('ИВАНОВ ОЛЕГ ПЕТРОВИЧ')
 assert p.evaluate("""async()=>{const d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,d,1)).runs.map(r=>r.before).join('')}""")=='ИВАНОВ ОЛЕГ ПЕТРОВИЧ'
 p.locator('[data-source-id]').first.click()
 field.wait_for()
 p.locator('.document-pdf-scroll').click(position={'x':10,'y':10})
 assert p.locator('.inlineBox,[data-source-id][aria-pressed=true]').count()==0

 for i,value in enumerate(['ИВАНОВ АЛЕКСАНДР ПЕТРОВИЧ','ИВАНОВ ЛЕВ ПЕТРОВИЧ']):
  run=p.locator('[data-source-id]').first
  run.click(position={'x':int(run.bounding_box()['width'])-3,'y':6})
  assert field.input_value()==['ИВАНОВ ОЛЕГ ПЕТРОВИЧ','ИВАНОВ АЛЕКСАНДР ПЕТРОВИЧ'][i]
  field.fill(value)
  assert p.evaluate("""async()=>{const d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,d,1)).runs.map(r=>[r.before,r.sourceFont])}""")==[[value,'ArialMT']]
  if i==0:
   p.evaluate("""async()=>{const bytes=(await ed.exportChanges()).bytes;ed.dispose();window.ed=await createMousePDFEditor({host:document.querySelector('.document-editor-host'),document:{bytes},status:console.log,onChange:()=>{}})}""")
   p.locator('nav [data-pdf-tool=edit]').click()
