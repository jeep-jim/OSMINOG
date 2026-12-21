from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome')
 p=b.new_page(viewport={'width':1150,'height':1100})
 p.on('pageerror',lambda e: print(str(e)[:170]))
 p.set_content('<html data-platform="darwin"><body><div id="workspace"></div></body></html>')
 for css in ['browser','browsing','library-view','controls']:p.add_style_tag(path='desktop/mouse/'+css+'.css')
 p.add_script_tag(path='desktop/mouse/browsing.js')
 p.evaluate("""async()=>{
 const items=Array.from({length:44},(_,i)=>i<36?'image':'text').map((type,i)=>({type,id:String(i),at:Date.now(),snippet:'Пример текста '.repeat(70),title:'Test',size:5}));
 const N={platform:'darwin',onLibrary(){},browser(){},async archive(op,a){
 if(op==='state')return {count:44,bytes:1000,folder:'test',root:'archive'};
 if(op==='preview')return {src:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400"><rect fill="blue" width="640" height="400"/></svg>')};
 if(op==='list'){const rows=items.filter(i=>a.types.includes(i.type));return {items:rows,total:rows.length}}
 }};
 window.browse=createMouseBrowsing({N,locale:()=>'ru',onSidebar(){},restore(){},status:console.log});await browse.open('captures');
 document.querySelector('#library-dialog').dataset.glass='true';
 }""")
 last=0
 for width in [380,640]:
  p.add_style_tag(content='#library-dialog{width:'+str(width)+'px!important;max-width:none!important;display:flex!important;flex-direction:column!important;height:1050px!important}')
  p.wait_for_timeout(220)
  print(p.evaluate("""()=>['#library-rows','.library-row','.library-text-preview','.library-capture-image','.library-capture-image .library-icon','#library-large','#capture-filters'].map(s=>{const e=document.querySelector(s);return [s,e?.offsetWidth,e?.offsetHeight]})"""))
  assert p.evaluate("getComputedStyle(document.querySelector('#library-rows')).gridTemplateColumns.split(' ').length===2")
  w=p.locator(".library-capture-image .library-icon").first.evaluate("el=>el.offsetWidth"); assert w>last and p.locator(".library-text-preview").first.evaluate("el=>el.offsetHeight")>120; last=w
 for sel,count in [('image',8),('text',0),('image',36),('text',44)]:
  p.locator('#capture-'+sel).click(timeout=1600)
  p.wait_for_timeout(80)
  assert p.locator('.library-row').count()==count
  if count==36:
   h=0
   for width in [380,646]:
    p.add_style_tag(content='#library-dialog{width:'+str(width)+'px!important}')
    imgs=p.locator('.library-capture-image .library-icon')
    assert imgs.count()==36
    for img in [imgs.first,imgs.last]:
     img.scroll_into_view_if_needed(timeout=3500)
     p.wait_for_function("el=>el.complete && el.naturalWidth===640",arg=img.element_handle(),timeout=4000)
     assert img.evaluate("e=>e.offsetHeight")>max(h,120)
    h=imgs.first.evaluate("e=>e.offsetHeight")
    assert p.evaluate("Array.from(document.querySelectorAll('.library-capture-image')).every(el=>el.offsetHeight>120)")
    print('ARCHIVE_36_PASS',width,h)
 print('FILTER PASS')
 for view in ['list','grid','large']:
  p.locator('#library-'+view).click(timeout=3000)
  assert p.locator('#library-'+view).get_attribute('aria-pressed')=='true'
  assert p.locator('#library-rows').evaluate("el=>el.hasAttribute('data-large')")==(view=='large')
 print('VIEW PASS')
