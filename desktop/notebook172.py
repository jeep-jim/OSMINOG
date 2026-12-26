from playwright.sync_api import sync_playwright
import sys
with sync_playwright() as pw:
 b=pw.chromium.launch()
 p=b.new_page(viewport={'width':1300,'height':920})
 p.set_default_timeout(3500)
 p.on('pageerror',lambda e:print('JS ERROR',e))
 p.set_content('<style>body{margin:0}#workspace{position:relative;width:1250px;height:850px}</style><div id="workspace"><button id="notebook-button"></button></div>')
 p.evaluate('(x)=>document.documentElement.dataset.platform=x',sys.argv[1])
 p.add_style_tag(path='notebook.css')
 for script in ['notebook-core.js','notebook.js']:p.add_script_tag(path=script)
 p.evaluate("""async()=>{let data={id:'a',text:'## **Hello**',title:'',revision:1};window.app=createMouseNotebook({N:{platform:document.documentElement.dataset.platform,notebook:async(k,args)=>{
 if(k==='state')return {notes:[data],ui:{active:'a',listOpen:true}};
 if(k==='get')return {...data};if(k==='save'){data={...args,revision:data.revision+1};window.saved=data.text;return data}
 if(k==='ui')window.rect=args.rect;
 }}});await app.open()}""")
 ed=p.locator('.notebook-editor')
 def tap(k):p.locator('[data-note-format='+k+']').click()
 ed.click();tap('normal')
 print(ed.inner_html())
 assert not ed.locator('h2,strong,b').count()
 tap('undo');assert ed.locator('h2').count()
 tap('redo');assert not ed.locator('h2').count()
 ed.click();p.keyboard.press('Control+a');tap('link')
 p.locator('.note-url input').last.fill('https://example.org')
 p.locator('.note-url button').first.click()
 assert ed.locator('a').inner_text()=='Hello'
 p.locator('.notebook-menu summary').click()
 ed.click();assert not p.locator('.notebook-menu').evaluate('x=>x.open')
 p.keyboard.press('Control+End')
 with p.expect_file_chooser() as fc:tap('image')
 fc.value.set_files({'name':'test.png','mimeType':'image/png','buffer':p.screenshot()})
 ed.locator('img').wait_for()
 ed.evaluate("""e=>{const c=document.createElement('canvas');c.width=c.height=10;return new Promise(resolve=>c.toBlob(blob=>{const d=new DataTransfer();d.items.add(new File([blob],'sample.png',{type:'image/png'}));e.dispatchEvent(new ClipboardEvent('paste',{clipboardData:d,bubbles:true}));resolve()}))}""")
 ed.locator('img').nth(1).wait_for()
 p.evaluate('app.flush()')
 print(p.evaluate('saved.slice(0,110)'))
 p.evaluate('app.open()')
 assert ed.locator('img').count()==2 and ed.locator('a').count()
 p.locator('.notebook-tools button[title="Недавние картинки"]').click()
 p.locator('.note-recent button').last.click()
 assert ed.locator('img').count()==3
 tap('undo');assert ed.locator('img').count()==2
 tap('redo');assert ed.locator('img').count()==3
 print('LINK IMAGES OK')
 for md in ['> ## > - {color:#9bf514}**Hello**{/color}', '- ~~Hello~~','## **Hello**']:
  ed.evaluate("(e,t)=>{e.value=t;e.dispatchEvent(new Event('input',{bubbles:true}))}",md)
  ed.click();tap('normal')
  print(md,ed.inner_html())
  assert ed.inner_text().strip()=='Hello' and not ed.locator('h2,strong,b,li,blockquote,del,font,[style*=color]').count()
  p.keyboard.insert_text('!')
  assert ed.inner_text().strip()=='Hello!'
  p.evaluate('app.flush()')
  assert p.evaluate('saved.trim()')=='Hello!'
 print('LEGACY PASS')
 box=p.locator('.mouse-notebook')
 for d in ['w','e','s','n','se','sw','nw','ne']:
  old=box.bounding_box();x,y=p.locator('[data-edge='+d+']').evaluate('el=>{const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}')
  p.mouse.move(x,y);p.mouse.down();p.mouse.move(x+(-14 if 'w' in d else 14),y+(-14 if 'n' in d else 14),steps=4);p.mouse.up()
  new=box.bounding_box()
  print(d,new)
  assert new['width']==old['width']+(14 if 'w' in d or 'e' in d else 0)
  assert new['height']==old['height']+(14 if 'n' in d or 's' in d else 0)
  assert new['x']==old['x']-(14 if 'w' in d else 0) and new['y']==old['y']-(14 if 'n' in d else 0)
 p.evaluate('app.minimize()');p.evaluate('app.open()');assert box.bounding_box()==new
 print('NOTEBOOK PASS',sys.argv[1])
 b.close()