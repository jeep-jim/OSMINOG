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
 p.locator('nav [data-pdf-tool=select]').click();p.wait_for_timeout(400)
 runs=p.locator('[data-source-id]')
 runs.first.click();runs.last.click(modifiers=['Control'])
 assert p.locator('.objPicked').count()==2
 p.locator('nav [data-pdf-tool=highlight]').click();p.wait_for_timeout(400)
 p.keyboard.press('ArrowRight');p.wait_for_timeout(500)
 assert p.evaluate("ed.getDraft().pdf.edits.filter(a=>a.dx>0).length")==2
 p.locator('nav [data-pdf-tool=select]').click();p.wait_for_timeout(400)
 p.keyboard.press('Escape')
 a=runs.first.bounding_box();z=runs.last.bounding_box()
 drag(a['x']-14,a['y']-9,z['x']+z['width']+24,z['y']+z['height']+8)
 assert p.locator('.objPicked').count()==2
 p.keyboard.press('Delete');p.wait_for_timeout(500)
 assert runs.count()==0
 p.keyboard.press('Control+z');p.wait_for_timeout(500)
 assert runs.count()==2
 image=p.locator('[data-object][aria-label^="Изображение"]').first
 image.click();x,y=mid(p.locator('[data-grip="4"]'));w=image.bounding_box()['width']
 p.keyboard.down('Shift');drag(x,y,x+30,y+5);p.keyboard.up('Shift')
 r=image.bounding_box();assert r['width']>w and abs(r['width']/r['height']-5/3)<.02
 image.click(button='right');p.get_by_text('Кадрировать',exact=True).click()
 x,y=mid(p.locator('[data-grip="3"]'));drag(x,y,x-15,y)
 assert image.bounding_box()['width']<r['width']-10
 image.click(button='right');p.get_by_text('На задний план',exact=True).click();p.wait_for_timeout(400)
 assert p.evaluate("ed.getDraft().pdf.edits.some(a=>a.order<0&&a.clip)")
 p.locator('nav [data-pdf-tool=pen]').click();p.wait_for_timeout(400)
 r=p.locator('.document-pdf-ink').bounding_box()
 x,y=r['x']+35,r['y']+40
 drag(x,y,x+120,y);x,y=mid(p.locator('[data-grip="1"]'));drag(x,y,x+25,y+10)
 a,z=p.evaluate('ed.getDraft().pdf.edits.at(-1).points')
 assert a[1]==z[1] and a[0]!=z[0]
 line=p.locator('.pdfMark');x,y=mid(line);drag(x,y,x+5,y+35)
 assert mid(line)[1]>y+25
 x,y=r['x']+10,r['y']+70
 drag(x,y,x,y+80)
 x,y=mid(p.locator('[data-grip="0"]'));drag(x,y,x+42,y-15)
 a,z=p.evaluate('ed.getDraft().pdf.edits.at(-1).points')
 assert a[0]==z[0] and a[1]!=z[1]
 p.keyboard.press('ArrowDown');p.wait_for_timeout(400)
 assert p.evaluate("""async()=>{const d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);const info=await MousePDFText.inspect(PDFLib,d,1);return info.images.length===1&&info.runs.length===2}""")
 p.evaluate("""async()=>{const append=document.body.append.bind(document.body);document.body.append=f=>{append(f);if(f.tagName==='IFRAME')f.contentWindow.print=()=>window.printed=f.contentDocument.images.length};await ed.printPDF()}""")
 assert p.evaluate('window.printed')==1
 print('PDF controls, group actions, layers, export and print preparation passed')
 b.close()
