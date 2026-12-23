import os
import sys
sys.stdout.reconfigure(encoding='utf-8')
from playwright.sync_api import sync_playwright
import threading,http.server
http.server.SimpleHTTPRequestHandler.extensions_map.update({'.mjs':'application/javascript; charset=utf-8','.js':'application/javascript; charset=utf-8'})
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),http.server.SimpleHTTPRequestHandler)
threading.Thread(target=server.serve_forever,daemon=True).start()
url='http://127.0.0.1:%s/'%server.server_port
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.getenv('PLAYWRIGHT_EXECUTABLE'))
 p=b.new_page();p.set_default_timeout(10000);p.on('pageerror',lambda e: print('ERR',e));p.on('console',lambda m:print(m.text[:120]) if m.type=='log' else None)
 p.route(url+'fixture',lambda r:r.fulfill(content_type='text/html; charset=utf-8',body='<!doctype html>'))
 p.goto(url+'fixture')
 p.set_content('<!doctype html><div class="document-pane"><div class="document-editor-host"></div></div>')
 for f in ['documents.css','document-pdf-text.css']:p.add_style_tag(path=f)
 p.evaluate('()=>{Map.prototype.getOrInsertComputed??=function(k,f){if(!this.has(k))this.set(k,f(k));return this.get(k)}}')
 for f in ['document-vendor/pdf-lib.min.js','document-pdf-model.js','document-pdf-text.js','document-pdf.js']:p.add_script_tag(url=url+f)
 p.evaluate("""async()=>{let d=await PDFLib.PDFDocument.create(),page=d.addPage([420,480]);page.drawText('Before',{size:18,x:35,y:385});d.addPage();let g=d.addPage([420,480]);for(const [i,c] of [...'HELLO'].entries())g.drawText(c,{size:14,x:30+11*i,y:360});g.drawLine({start:{x:30,y:320},end:{x:220,y:320},thickness:1});window.ed=await createMousePDFEditor({host:document.querySelector('.document-editor-host'),document:{bytes:await d.save()},status:console.log,onChange:()=>{}})}""")
 p.wait_for_timeout(450)
 def task(q):return p.evaluate('q=>ed.home(q,async()=>true)',q)
 def text():
  return p.evaluate("""async()=>{let doc=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,doc,1)).runs[0].before}""")
 assert task({})['runs'][0]['text']=='Before'
 assert task(dict(op='replace',page=1,index=0,before='Before',text='Befo'))['text']=='Befo'
 assert text()=='Befo'
 assert task(dict(op='undo'))
 assert text()=='Before'
 assert task(dict(op='page',page=2))['page']==2
 print('PDF: delete two, export, undo, export, next page OK')
 b.close()
 server.shutdown()
