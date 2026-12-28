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
 const shelf=['АвтоЦена','Telegram','Google Translate','Mouse'].map((name,i)=>({id:'web-'+i,name,url:i<2?'https://example.org/'+i:null,nora:true,group:i?'Работа':'Авто'}))
 const N={platform:'%PLATFORM%',extensions:async(a,v)=>{if(a==='site-icon')return 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aF9sAAAAASUVORK5CYII=';if(a==='state')return [{id:'web-2',enabled:true,name:'Google Translate',source:'chrome-web-store',actionPopup:'popup.html'},{id:'web-3',enabled:true,name:'Плеер из папки',source:'unpacked',actionPopup:'popup.html'}];if(a==='shelf-flag')shelf.find(x=>x.id===v.id)[v.flag]=v.value;if(a==='shelf-add')shelf.push({...v,nora:true,id:'web-6'});return shelf},desktops:async()=>null}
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
 shot('home')
 chips=p.locator('.home-sources button')
 assert chips.count()==3
 for width in (1360,960,720,1360):
  p.set_viewport_size({'width':width,'height':850});p.wait_for_timeout(200)
  h=p.locator('.nora-tools input').bounding_box()['height']
  print('dimensions',width,h,chips.first.bounding_box())
  assert all(chips.nth(i).bounding_box()['height']==h for i in range(3))
  assert p.locator('.nora-tools').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
 labels=p.locator('.nora-label')
 chips.nth(1).click()
 print('local',labels.all_text_contents())
 assert labels.count()==3 and 'Плеер' in labels.all_text_contents()
 chips.nth(2).click()
 assert labels.all_text_contents()==['Google Translate']
 p.locator('.nora-tools input').fill('Telegram')
 assert labels.count()==0
 chips.first.click()
 assert labels.all_text_contents()==['Telegram']
 p.locator('.nora-tools input').fill('')

 p.locator('.desk-open').nth(1).click()
 assert p.evaluate('window.switched')=='1'
 def curve(wide):
  assert p.evaluate("""wide=>{const dock=document.querySelector('#desktop-tray'),r=dock.getBoundingClientRect(),s=MouseBurrowGeometry.contour({width:r.width,height:r.height,expanded:wide});return (s.rx===s.ry&&s.ry===s.foot&&s.rx<=36.01)&&document.querySelector('#mouse-dock-fill').getAttribute('d')===s.closed}""",wide)
 curve(False)
 p.locator('.desk-preview-button').first.click()
 p.wait_for_timeout(250)
 curve(True)
 assert p.locator('#ms-nora').is_hidden()
 p.locator('.nora-tools > button').first.click()
 p.wait_for_timeout(250)
 curve(False)
 p.set_default_timeout(1400)
 p.locator('.nora-tools > button').nth(2).click()
 p.wait_for_timeout(350);info();curve(True)
 p.locator('.desk-preview-button').first.click()
 p.wait_for_timeout(350);info()
 assert p.locator('#ms-nora').is_hidden()
 p.locator('.nora-tools > button').first.click()
 assert p.locator('#ms-nora').is_visible()
 p.locator('.nora-tools > button').nth(2).click()
 p.wait_for_timeout(300)
 p.locator('.nora-tools input').fill('auto')
 assert p.locator('.nora-tile').count()==0
 p.locator('.nora-tools input').fill('')
 p.locator('.nora-tools > button').nth(1).click()
 shot('store')
 assert p.locator('.ms-art img').evaluate('e=>e.naturalWidth>0')
 assert p.locator('.ms-nav').inner_text().find('Chrome')<0
 assert p.locator('.ms-card').first.locator('.ms-row .ms-launch').count()==1
 p.locator('.ms-placement').first.locator('button').last.click()
 assert p.locator('.ms-placement').first.inner_text().strip()=='Добавить'
 p.locator('.ms-placement').first.locator('button').click()
 p.locator('.ms-nav button').nth(2).click()
 assert p.locator('#mouse-extensions-note').is_hidden()
 p.locator('.ms-chrome summary').click()
 assert p.locator('#mouse-extensions-note').is_visible()
 p.locator('.ms-nav button').first.click()
 assert p.locator('.store-lights button:visible').count()==3
 assert p.locator('.nora-tools > button:visible').count()==1
 def style(sel):
  return p.locator(sel).evaluate_all("els=>els.map(e=>{let s=getComputedStyle(e);return [s.width,s.height,s.opacity,s.backgroundColor,s.color,s.borderRadius,s.borderColor]})")
 p.evaluate("document.activeElement.blur()");p.mouse.move(660,410);p.wait_for_timeout(300)
 main='.toolbar .traffic-space button'
 lights='.store-lights button'
 print('lights',style(main),style(lights))
 assert style(main)==style(lights) and style(main)[0][2]=='0.55'
 p.locator(main).first.hover();p.wait_for_timeout(200);expected=style(main)
 p.locator(lights).first.hover();p.wait_for_timeout(200)
 assert style(lights)==expected
 p.locator('.ms-intro button').first.click()
 shot('form')
 for width,height in [(2048,1280),(1280,800),(920,650),(700,600)]:
  p.set_viewport_size({'width':width,'height':height});p.wait_for_timeout(200)
  assert p.locator('.nora-editor select').count()==1
  assert p.locator('.nora-editor input[type=url]').bounding_box()['height']==36
  assert p.evaluate("()=>document.querySelector('.nora-editor').scrollWidth<=document.querySelector('.nora-editor').clientWidth+1")
 p.set_viewport_size({'width':1360,'height':850})
 p.locator('.nora-editor input[type=url]').first.fill('test.local')
 p.wait_for_timeout(550)
 assert p.locator('.ms-icon-edit img').count()==1
 assert p.locator('.ms-actions button').count()==1
 p.evaluate("""async()=>{const c=document.createElement('canvas');c.width=c.height=256;const blob=await new Promise(r=>c.toBlob(r));const f=new File([blob,new Uint8Array(50*1024*1024)],'image.png',{type:'image/png'});const dt=new DataTransfer();dt.items.add(f);const input=document.querySelector('.nora-editor input[type=file]');input.files=dt.files;await input.onchange()}""")
 p.wait_for_function("document.querySelector('.ms-icon-edit img')?.naturalWidth===96")
 p.locator('.nora-editor button[type=submit]').first.click()
 p.wait_for_timeout(240)
 p.locator('.nora-tools > button').first.click()
 p.locator('.nora-tools > button').nth(2).click()
 p.wait_for_timeout(200)
 assert p.locator('.nora-tile').count()==5
 for delta,wide in [(80,True),(-80,False)]:
  p.wait_for_timeout(350)
  p.locator('.nora-tools').evaluate("(el,y)=>el.dispatchEvent(new WheelEvent('wheel',{bubbles:true,deltaY:y}))",delta)
  assert p.locator('#desktop-tray').evaluate("el=>el.classList.contains('nora-wide')")==wide
 for width in [1360,2048,1000]:
  p.set_viewport_size({'width':width,'height':850});p.wait_for_timeout(250)
  assert p.evaluate("""()=>{let nodes=document.querySelectorAll('.desktop-card'),first=nodes[0].getBoundingClientRect(),last=nodes[4].getBoundingClientRect(),h=document.querySelector('.desk-history-controls').getBoundingClientRect();return Math.abs(first.left+last.right-innerWidth)<3&&Math.abs(h.x*2+h.width-innerWidth)<3}""")
 p.set_viewport_size({'width':1360,'height':850})
 p.evaluate("()=>{data.items=Array.from({length:18},(_,i)=>({...data.items[0],id:String(i)}));desk.render(data)}")
 assert p.locator('.desktop-card').count()==18
 assert p.evaluate("()=>{const list=document.querySelector('.desktop-list');return list.scrollWidth>list.clientWidth&&document.querySelector('#ms-nora').getBoundingClientRect().bottom<=document.querySelector('.desk-content>header').getBoundingClientRect().top+1}")
 p.locator('#theme-button').click()
 assert p.locator('#desktop-tray').is_visible()
 assert not errors,errors
