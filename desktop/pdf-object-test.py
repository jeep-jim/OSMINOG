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
 p.evaluate("""async()=>{let d=await PDFLib.PDFDocument.create(),page=d.addPage([420,480]);page.drawText('Before',{size:18,x:35,y:385});d.addPage();window.ed=await createMousePDFEditor({host:document.querySelector('.document-editor-host'),document:{bytes:await d.save()},status:console.log,onChange:()=>{}})}""")
 p.locator('[data-source-id]').first.click();p.locator('.inlineBox input').first.fill('After');p.locator('.inlineBox button').last.click();p.keyboard.press('Enter');p.wait_for_timeout(450)
 assert p.evaluate("""async()=>{let d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,d,1)).runs.map(r=>[r.before,r.state.size])}""")==[['After',19]]
 for redo,expected in [(False,'Before'),(True,'After')]:
  p.evaluate("redo=>ed.navigateHistory(redo)",redo)
  p.wait_for_timeout(400)
  assert p.evaluate("""async()=>{let d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,d,1)).runs[0].before}""")==expected
 p.locator('aside canvas').last.click();p.wait_for_timeout(200);assert p.evaluate('ed.getView().page')==2

 p.locator('nav [data-pdf-tool=highlight]').click()
 p.wait_for_timeout(500)
 with p.expect_file_chooser() as fc:
  p.locator('nav [title="Добавить изображение"]').click()
 fc.value.set_files('brand.png')
 pic=p.locator('.placed')
 pic.wait_for()
 pic.hover()
 p.mouse.down()
 p.mouse.move(620,400,steps=4)
 p.mouse.up()
 assert p.evaluate("ed.getDraft().pdf.pictures.length")==1
 assert p.evaluate("""async()=>{let d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,d,2)).images.length}""")==1
 pic.click()
 p.keyboard.press('Delete')
 assert p.evaluate("ed.getDraft().pdf.pictures.length")==0
 p.locator('nav [data-pdf-tool=pen]').click()
 p.wait_for_timeout(450)
 p.locator('.document-pdf-ink').hover(position={'x':40,'y':40})
 p.mouse.down()
 p.mouse.move(600,250,steps=4)
 p.mouse.up()
 p.locator('.pdfMark').click()
 p.keyboard.press('Delete')
 assert p.locator('.pdfMark').count()==0
