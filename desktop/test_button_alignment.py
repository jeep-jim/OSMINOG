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
 for s in ['chrome-icons','extensions','layout-history','burrow-motion','desktops']:p.add_script_tag(path=s+'.js')
 p.evaluate("""()=>{
 Object.assign(document.documentElement.dataset,{theme:'dark',platform:'%PLATFORM%',private:'false',viewMode:'grid'})
 const shelf=['АвтоЦена','Telegram','Google Translate','Mouse'].map((name,i)=>({id:'web-'+i,name,url:'https://example.org/'+i,nora:true,group:i?'Расширения':'Автомобили'}))
 const N={platform:'%PLATFORM%',extensions:async(a,v)=>{if(a==='site-icon')return window.live||'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF9sAAAAASUVORK5CYII=';if(a==='state')return [];if(a==='shelf-flag')shelf.find(x=>x.id===v.id)[v.flag]=v.value;if(a==='shelf-add')shelf.push({...v,nora:true,id:'web-6'});return shelf},desktops:async a=>a==='previews'?null:{ready:true,token:'test',complete:true,surfaces:[],held:true}}
 window.MouseDesktopPreview={render:(e,d)=>e.textContent=d.name,roomSlots:()=>null,fitRoomGrid:()=>{}}
 window.MouseLayout={leaves:()=>[]};window.MouseTabOrder={ordered:x=>x}
 window.data={items:Array.from({length:5},(_,i)=>({name:'Комната '+(i+1),id:String(i),count:i+1,paneCount:i+1,tabs:[],preview:{tabs:[]}})),active:'1'}
 window.desk=createMouseDesktopUI({N,switchDesktop:async(id,add,opt)=>{if(!opt.keepNora)throw Error('closed');window.switched=id},model:{state:{tabs:[],desktops:data},slots:{}},showLive:async t=>{t.show();return true},layout:()=>{},preferences:()=>({}),status:x=>{throw Error(x)}})
 createMouseExtensionsUI({N})
 desk.render(data)
 return desk.open()
 }""".replace("%PLATFORM%",os.environ["PLATFORM"]))
 p.wait_for_timeout(500)
 def info():
  print(p.evaluate("""()=>['#desktop-tray','.nora-tools','#ms-nora','.desk-content>header','.desktop-list','#statusbar'].map(x=>{let e=document.querySelector(x);if(!e)return x;let r=e.getBoundingClientRect();return [x,...[r.x,r.y,r.width,r.height].map(Math.round)]})"""))
 info()
 import base64
 def shot(name):
  p.evaluate("(src)=>document.querySelectorAll('img[src=\\\"mouse-head-dark.svg\\\"]').forEach(im=>im.src=src)", "data:image/svg+xml;base64,"+base64.b64encode(Path("mouse-head-dark.svg").read_bytes()).decode())
  p.wait_for_timeout(250)
  data=base64.b64encode(p.locator('#desktop-tray').screenshot(type="jpeg",quality=72)).decode()
  for i in range(0,len(data),5000): print("SHOT"+name+" "+data[i:i+5000])


 def centered(selector):
  p.wait_for_timeout(200)
  offsets=p.locator(selector).evaluate_all("""items=>items.map(b=>{
   const range=document.createRange();range.selectNodeContents(b);
   const t=range.getBoundingClientRect(),r=b.getBoundingClientRect();
   return [b.innerText,r.height,t.width,(t.left+t.right-r.left-r.right)/2,(t.top+t.bottom-r.top-r.bottom)/2]
  })""")
  print('CENTER',offsets)
  assert offsets and all(h==36 and w>0 and abs(x)<=1 and abs(y)<=1 for _,h,w,x,y in offsets)
 for width in [1360,960,2048]:
  p.set_viewport_size({'width':width,'height':850})
  centered('.nora-filters button')
  p.locator('.nora-filters button').nth(1).click()
  centered('.nora-filters button')
  p.locator('.nora-filters button').first.click()
  p.locator('.nora-tile').first.hover()
  p.locator('.nora-pencil').first.click()
  centered('#ms-nora .ms-actions button[type=submit]')
  if width==1360: shot('edit')
  p.locator('.nora-tools > button').first.click()
 assert not errors,errors
