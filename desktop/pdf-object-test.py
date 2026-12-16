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

 p.add_style_tag(content=".pane-head .pane-pin{display:inline-flex;align-items:center;justify-content:center;flex:0 0 22px;width:22px;height:22px;padding:3px;color:var(--accent,#a77bff);border:0;border-radius:5px;background:transparent;cursor:pointer}\n.pane-head .pane-pin[hidden]{display:none!important}\n.pane-pin svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}\n.pane-head .pane-pin:hover{background:color-mix(in srgb,var(--accent,#a77bff) 16%,transparent)}\n.pane[data-pinned=true] .pane-icon{cursor:default}\n.pane-head button:disabled,.tab-close:disabled{cursor:default;opacity:.35}\n.divider[data-pinned=true]{cursor:default}\n.divider[data-pinned=true]:hover,.divider[data-pinned=true]:focus{background:transparent}\n\n.tab-item[data-pinned=true] .tab-close>span{display:none;pointer-events:none}\n.tab-item[data-pinned=true]:hover .tab-close>svg,.tab-item[data-pinned=true] .tab-close:focus-visible>svg{display:none!important}\n.tab-item[data-pinned=true]:hover .tab-close>span,.tab-item[data-pinned=true] .tab-close:focus-visible>span{display:inline}\n")
 p.evaluate("""html=>{let tmp=document.createElement('div');tmp.innerHTML=html;const p=tmp.firstChild;document.body.prepend(p);p.style.cssText='position:fixed;top:0;left:0;z-index:10000;width:600px;background:white';const item={documentId:'abc',documentKind:'pdf'},el=(tag,cls,txt)=>{const e=document.createElement(tag);e.className=cls;e.textContent=txt;return e};const pdfHeader=item?.documentKind==='pdf'&&item.documentId;
   p.toggleAttribute('data-pdf-native',!!pdfHeader);
   const head=p.querySelector('.pane-head');
   if(!pdfHeader){head.querySelectorAll('.pdf-history').forEach(el=>el.remove())}
   else if(!head.querySelector('.pdf-history')){
    for(const redo of [true,false]){
     const control=el('button','pdf-history',redo?'↷':'↶');control.type='button';control.title=redo?'Повторить правку':'Отменить правку';control.setAttribute('aria-label',control.title);
     control.onclick=ev=>{ev.stopPropagation();const id=tab(paneTabId(p.dataset.pane))?.documentId;safe(()=>documentsUI?.records.get(id)?.editor?.navigateHistory?.(redo))};head.prepend(control);
    }
   }
   
 const box=document.createElement('div');box.className='tab-item';box.style.cssText='position:fixed;left:700px;top:0;z-index:10000;width:160px';box.innerHTML='<button class="tab-close">×</button>';document.body.append(box);const m={pinnedPanes:{p1:'abc'}},t={id:'abc'};const pinned=Object.values(m.pinnedPanes).includes(t.id),close=box.querySelector('.tab-close');if(box.dataset.pinned!==String(pinned)){box.dataset.pinned=String(pinned);close.disabled=false;close.title=pinned?'Открепить и закрыть окно':'Закрыть окно';close.setAttribute('aria-label',close.title);if(pinned){close.innerHTML='<svg style="display:block;width:15px;height:15px;fill:none;stroke:#387fe5;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round;pointer-events:none" viewBox="0 0 18 18" aria-hidden="true"><path d="m7 2 6 3M8 2.5 6 7 3.5 8l8 3.5L10 8.5l2-4M7.5 10l-2.5 6"/></svg><span aria-hidden="true">×</span>'}else if(close.childElementCount)close.textContent='×'}
 }""","<section class=\"pane\" tabindex=\"-1\"><header class=\"pane-head\"><button data-pane-action=\"back\" title=\"Назад\">‹</button><button data-pane-action=\"forward\" title=\"Вперёд\">›</button><button data-pane-action=\"reload\" title=\"Обновить страницу\">↻</button><span class=\"pane-icon\"></span><span class=\"pane-title\"></span><form class=\"pane-address\"><input autocomplete=\"off\" spellcheck=\"false\" aria-label=\"Адрес страницы\" placeholder=\"Адрес или поиск\"></form><button data-pane-action=\"fullscreen\" title=\"Развернуть окно · Esc — вернуть\" aria-label=\"Развернуть это окно на весь экран\"><svg class=\"mouse-fullscreen-glyph\" data-fullscreen-icon=\"expand\" viewBox=\"0 0 24 24\" width=\"16\" height=\"16\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M10 4H4v6m0-6 6 6m4 10h6v-6m0 6-6-6\"/></svg></button><button data-pane-action=\"remove\" title=\"Убрать из комнаты\">×</button></header><div class=\"page-slot\"><div class=\"empty\"><h2>Свободное окно</h2><button class=\"primary\" data-pane-action=\"open\">Открыть сайт</button><small class=\"pane-name\"></small></div></div></section>")
 for key in ['back','forward','reload']:
  assert not p.locator('[data-pane-action='+key+']').is_visible()
 assert not p.locator('.pane-address').is_visible()
 assert p.locator('.pdf-history:visible').count()==2
 assert p.locator('.tab-close svg').is_visible()
 p.locator('.tab-close').hover()
 assert p.locator('.tab-close span').is_visible() and not p.locator('.tab-close svg').is_visible()
