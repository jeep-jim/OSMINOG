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
 const bold=await d.embedFont(PDFLib.StandardFonts.HelveticaBold);
 page.drawText('First',{size:14,x:35,y:410});page.drawText('Second',{font:bold,size:14,x:85,y:410});page.drawText('Third',{size:14,x:146,y:410});
 page.drawLine({start:{x:183,y:395},end:{x:183,y:430},thickness:1});
 page.drawText('Cell',{size:14,x:190,y:410});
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

 q=p.locator('[data-source-id]')
 q.nth(1).click()
 field=p.locator('.inlineBox>textarea')
 assert field.input_value()=='First Second Third',field.input_value()
 p.keyboard.press('Home')
 for i in range(4):p.keyboard.press('Space')
 assert field.input_value()=='    First Second Third'
 p.keyboard.press('Enter')
 p.wait_for_timeout(900)
 data=p.evaluate('''async()=>{const d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,d,1)).runs.map(r=>[r.before,r.corners[0][0],r.sourceFont])}''')
 print(data)
 assert data[0][0]=='    First' and data[1][1]>85 and data[2][1]>146 and abs(data[3][1]-190)<.1 and 'Bold' in data[1][2]
 q.nth(2).click()
 assert field.input_value()=='    First Second Third',field.input_value()
 assert abs(data[1][1]-85-4*14*.278)<.1,data
 p.keyboard.press('Home')
 for i in range(10):p.keyboard.press('ArrowRight')
 p.keyboard.press('Space');p.keyboard.press('Space')
 assert field.input_value()=='    First   Second Third',field.input_value()
 p.keyboard.press('Enter');p.wait_for_timeout(900)
 after=p.evaluate('''async()=>{const d=await PDFLib.PDFDocument.load((await ed.exportChanges()).bytes);return (await MousePDFText.inspect(PDFLib,d,1)).runs.map(r=>[r.before,r.corners[0][0],r.sourceFont])}''')
 print(after)
 assert after[0]==data[0] and after[1][0]=='  Second' and abs(after[2][1]-data[2][1]-2*14*.278)<.1 and after[3]==data[3]
 print('ROW_OK')
