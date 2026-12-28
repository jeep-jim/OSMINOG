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
 for s in ['extensions','layout-history','burrow-motion','desktops']:p.add_script_tag(path=s+'.js')
 p.evaluate("""()=>{
 Object.assign(document.documentElement.dataset,{theme:'dark',platform:'%PLATFORM%',private:'false',viewMode:'grid'})
 const shelf=['АвтоЦена','Telegram','Google Translate','Mouse'].map((name,i)=>({id:'web-'+i,name,url:'https://example.org/'+i,nora:true,group:i?'Работа':'Авто'}))
 const N={platform:'%PLATFORM%',extensions:async(a,v)=>{if(a==='state')return [];if(a==='shelf-add')shelf.push({...v,nora:true,id:'web-6'});return shelf},desktops:async()=>null}
 window.MouseDesktopPreview={render:(e,d)=>e.textContent=d.name,roomSlots:()=>null,fitRoomGrid:()=>{}}
 window.MouseLayout={leaves:()=>[]};window.MouseTabOrder={ordered:x=>x}
 window.data={items:Array.from({length:5},(_,i)=>({name:'Комната '+(i+1),id:String(i),count:i+1,paneCount:i+1,tabs:[],preview:{tabs:[]}})),active:'1'}
 window.desk=createMouseDesktopUI({N,model:{state:{tabs:[],desktops:data},slots:{}},showLive:async t=>{t.show();return true},layout:()=>{},preferences:()=>({}),status:x=>{throw Error(x)}})
 createMouseExtensionsUI({N})
 desk.render(data)
 return desk.open()
 }""".replace("%PLATFORM%",os.environ["PLATFORM"]))
 p.wait_for_timeout(500)
 def info():
  print(p.evaluate("""()=>['#desktop-tray','.nora-tools','#ms-nora','.desk-content>header','.desktop-list','#statusbar'].map(x=>{let e=document.querySelector(x);if(!e)return x;let r=e.getBoundingClientRect();return [x,...[r.x,r.y,r.width,r.height].map(Math.round)]})"""))
 info()
 def curve(wide):
  assert p.evaluate("""wide=>{const dock=document.querySelector('#desktop-tray'),r=dock.getBoundingClientRect(),s=MouseBurrowGeometry.contour({width:r.width,height:r.height,expanded:wide});return (!wide||Math.abs(s.rx-r.width*.036)<.01&&s.ry===s.foot)&&document.querySelector('#mouse-dock-fill').getAttribute('d')===s.closed}""",wide)
 curve(False)
 p.locator('.desk-preview-button').first.click()
 p.wait_for_timeout(250)
 curve(True)
 assert p.locator('#ms-nora').is_hidden()
 p.locator('.nora-tools button').first.click()
 p.wait_for_timeout(250)
 curve(False)
 p.set_default_timeout(1400)
 p.locator('.nora-tools button').nth(2).click()
 p.wait_for_timeout(350);info();curve(True)
 p.locator('.desk-preview-button').first.click()
 p.wait_for_timeout(350);info()
 assert p.locator('#ms-nora').is_hidden()
 p.locator('.nora-tools button').first.click()
 assert p.locator('#ms-nora').is_visible()
 p.locator('.nora-tools input').fill('auto')
 assert p.locator('.nora-tile').count()==0
 p.locator('.nora-tools input').fill('')
 p.locator('.nora-tools button').nth(1).click()
 p.locator('.nora-editor input[type=url]').first.fill('https://test.local')
 p.locator('.nora-editor button[type=submit]').first.click()
 p.wait_for_timeout(240)
 assert p.locator('.nora-tile').count()==5
 p.evaluate("()=>{data.items=Array.from({length:18},(_,i)=>({...data.items[0],id:String(i)}));desk.render(data)}")
 assert p.locator('.desktop-card').count()==18
 assert p.evaluate("()=>{const list=document.querySelector('.desktop-list');return list.scrollWidth>list.clientWidth&&document.querySelector('#ms-nora').getBoundingClientRect().bottom<=document.querySelector('.desk-content>header').getBoundingClientRect().top+1}")
 p.locator('#theme-button').click()
 assert p.locator('#desktop-tray').is_visible()
 assert not errors,errors
