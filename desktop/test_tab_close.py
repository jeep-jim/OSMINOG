from playwright.sync_api import sync_playwright
from pathlib import Path
import re,os
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=__import__('shutil').which('google-chrome'),args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1360,'height':850})
 errors=[];p.on("pageerror",lambda e: errors.append(e.stack[:300]))
 src=Path('index.html').read_text()
 p.set_content(re.sub('<script.*?</script>|<link [^>]+>|<meta http-equiv[^>]+>','',src))
 p.add_style_tag(content='\n'.join(Path(x).read_text() for x in re.findall('href="([^"]+css)"',src)))
 p.evaluate("""platform=>{
 Object.assign(document.documentElement.dataset,{theme:'dark',platform,private:'false',viewMode:'grid'})
 document.body.innerHTML='<nav id="tabstrip" style="position:fixed;top:0;left:0;display:flex!important;width:100%;height:36px"></nav>'
 }""",os.environ['PLATFORM'])
 for width,density in [(175,'regular'),(68,'compact'),(55,'compact'),(42,'icons'),(28,'micro')]:
  for sound in [True,False]:
   p.evaluate("""([w,d,a])=>{
    const t=document.querySelector('#tabstrip');t.dataset.density=d;t.innerHTML=''
    for(let i=0;i<32;i++){
     const n=document.createElement('div');n.className='tab-item';n.dataset.tab=i;n.dataset.roomGroup='placed'
     n.style.cssText='flex:none!important;width:'+w+'px!important;min-width:0!important'
     n.innerHTML='<img class="favicon" width="16" height="16"><button class="tab-title">Очень длинный заголовок</button><button data-tab-mute class="tab-mute">♪</button><button class="tab-close">×</button>'
     n.children[2].hidden=!a;n.lastChild.onclick=()=>n.remove();t.append(n)
    }
   }""",[width,density,sound])
   item=p.locator('[data-tab="3"]');item.hover()
   close=item.locator('.tab-close');rect=close.bounding_box();tab=item.bounding_box()
   print(width,sound,tab,rect)
   assert rect and rect['x']+rect['width']<=tab['x']+tab['width']+.1 and rect['width']>=13
   if sound:
    m=item.locator('.tab-mute').bounding_box()
    assert m and m['x']+m['width']<=rect['x']+.1
   p.mouse.click(rect['x']+rect['width']/2,rect['y']+rect['height']/2)
   assert item.count()==0 and p.locator('.tab-item').count()==31
