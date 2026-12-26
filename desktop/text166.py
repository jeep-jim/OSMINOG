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
 p.evaluate("""async()=>{
 let d=await PDFLib.PDFDocument.create(),page=d.addPage([420,480]);
 page.drawText('Alpha',{size:14,x:35,y:410});page.drawText('Beta',{size:14,x:40,y:350});
 const c=document.createElement('canvas');c.width=100;c.height=60;c.getContext('2d').fillRect(0,0,100,60);
 page.drawImage(await d.embedPng(c.toDataURL()),{x:150,y:240,width:100,height:60});
 window.ed=await createMousePDFEditor({host:document.querySelector('.document-editor-host'),document:{bytes:await d.save()},status:console.log,onChange:()=>{}})
 }""")
 def drag(x,y,r,t):
  p.mouse.move(x,y);p.mouse.down();p.mouse.move(r,t,steps=5);p.mouse.up();p.wait_for_timeout(500)
 def mid(q):
  a=q.bounding_box();return a['x']+a['width']/2,a['y']+a['height']/2
 p.context.grant_permissions(['clipboard-read','clipboard-write'],origin=url)
 p.locator('nav [data-pdf-tool=edit]').click();p.wait_for_timeout(450)
 sheet=p.locator('.document-pdf-sheet')
 sheet.click(position={'x':95,'y':sheet.bounding_box()['height']*.76},force=True)
 box=p.locator('.freeText textarea');box.wait_for()
 p.keyboard.insert_text('Один');p.keyboard.press('Control+Enter');p.keyboard.insert_text('Два');p.keyboard.press('Meta+Enter');p.keyboard.insert_text('Три')
 assert box.input_value()=='Один\nДва\nТри',box.input_value()
 p.locator('.freeText button').filter(has_text='Готово').click()
 assert p.evaluate("ed.getDraft().pdf.edits.at(-1).text")=='Один\nДва\nТри'
 p.locator('nav [data-pdf-tool=select]').click();p.wait_for_timeout(350)
 mark=p.locator('.pdfTextMark').first
 mark.click(button='right');p.get_by_text('Копировать как изображение',exact=True).click()
 p.wait_for_function("async()=> (await navigator.clipboard.read()).some(x=>x.types.includes('image/png'))")
 p.keyboard.press('Control+v')
 p.wait_for_function("ed.getDraft().pdf.pictures.length===1")
 p.wait_for_timeout(450)
 p.locator('[data-source-id]').first.click();p.keyboard.press('Control+c');p.wait_for_timeout(200);p.keyboard.press('Control+v')
 p.wait_for_function("ed.getDraft().pdf.pictures.length===2")
 p.locator('nav [data-pdf-tool=edit]').click();p.wait_for_timeout(400)
 p.locator('[data-source-id]').last.click()
 p.locator('.inlineBox>textarea').wait_for();p.keyboard.press('Home');p.keyboard.press('ArrowRight');p.keyboard.press('Control+Enter')
 box.wait_for();assert box.input_value();p.keyboard.press('Escape')
 p.locator('[data-source-id]').last.click()
 p.locator('.inlineBox>textarea').wait_for();p.keyboard.press('End');p.keyboard.press('Control+Enter')
 box.wait_for();p.keyboard.insert_text('Next');p.keyboard.press('Enter');p.keyboard.insert_text('Text')
 p.evaluate("ed.flushText()")
 assert p.evaluate("ed.getDraft().pdf.edits.at(-1).text")=='Next\nText'
 assert p.evaluate("""async()=>{const bytes=(await ed.exportChanges()).bytes;const pdf=await import('./document-vendor/pdf.mjs');const d=await pdf.getDocument({data:bytes}).promise;const s=(await (await d.getPage(1)).getTextContent()).items.map(i=>i.str).join(' ');console.log(s);return ['Alpha','Beta','Один','Два','Три','Next','Text'].every(x=>s.includes(x))}""")
 print('PDF_TEXT_PNG_NEWLINES_ROUNDTRIP_OK')
 b.close()
