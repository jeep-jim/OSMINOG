from pathlib import Path
root=Path(__file__).parent/'mouse'
s=(root/'browser.js').read_text()
start=s.index('function keepSettingsOpen')
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(headless=False,executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
 t=b.new_page(viewport={'width':1200,'height':780})
 errors=[];t.on('pageerror',errors.append)
 t.set_content("""<html data-platform="darwin"><style>#workspace{position:relative;height:700px}dialog{position:absolute;right:0;left:auto;margin:0;width:420px;height:500px}</style><div id="workspace"><dialog id="settings-dialog" open><input id="a"><input id="b" type="password"></dialog></div><button id="notebook-button">open</button>""")
 t.add_style_tag(path=root/'notebook.css')
 for f in ['notebook-core.js','notebook.js']: t.add_script_tag(path=root/f)
 t.evaluate("""()=>{const note={id:'n',title:'test',text:'alpha beta',revision:1,updatedAt:Date.now()};
 Object.assign(window,{N:{platform:'darwin',notebook:async op=>op==='state'?{notes:[note],ui:{active:'n',view:'edit',listOpen:true}}:note},m:{settingsOpen:true},settingsUI:{account:{isOpen:()=>false},close(){throw Error('closed')}},overlays:{active:()=>false},capturePriority:{active:()=>false},$:s=>document.querySelector(s)});
 window.notebookUI=createMouseNotebook({N,status:console.log});}""")
 t.add_script_tag(content=s[start:s.index('new ResizeObserver',start)])
 t.click('#notebook-button')
 t.wait_for_selector('.notebook-editor',timeout=3000)
 t.on('console',lambda m:print(m.text))
 t.evaluate("""()=>{for(const k of ['pointerdown','dragstart','dragend','drop','dragover','input'])document.addEventListener(k,e=>console.log(k,e.target.outerHTML.slice(0,76),getSelection().toString().slice(0,10)),true)}""")
 t.evaluate("()=>dismissSidebar('settings')")
 e=t.locator('.notebook-editor')
 print(e.inner_text(timeout=1000))
 assert t.evaluate("$('#mouse-notebook').getBoundingClientRect().right<$('#settings-dialog').getBoundingClientRect().left")
 for name in ['#a','#b']:
  x,y=t.evaluate("""()=>{let n=$('.notebook-editor'),w=document.createTreeWalker(n,NodeFilter.SHOW_TEXT),r=document.createRange();r.setStart(w.nextNode(),0);r.setEnd(w.currentNode,5);n.focus();getSelection().removeAllRanges();getSelection().addRange(r);let a=r.getBoundingClientRect();return [a.x+9,a.y+6]}""")
  d=t.locator(name).bounding_box()
  print(x,y,d);t.mouse.move(x,y);t.mouse.down();t.wait_for_timeout(350);t.mouse.move(x+10,y,steps=5);t.mouse.move(d['x']+10,d['y']+10,steps=20);t.mouse.move(d['x']+18,d['y']+10,steps=4);t.wait_for_timeout(200);t.mouse.up();t.wait_for_timeout(150)
  print(name,t.locator(name).input_value(),e.inner_text())
  assert t.locator(name).input_value()=='alpha' and e.inner_text()=='alpha beta'
 assert not errors,errors
