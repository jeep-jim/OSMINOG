from playwright.sync_api import sync_playwright
from pathlib import Path
code=Path('browser.cjs').read_text().split('function installVideoSpace()')[1].split('class BrowserWorkspace')[0]
with sync_playwright() as pw:
 import os
 b=pw.chromium.launch(executable_path=os.environ.get('PLAYWRIGHT_EXECUTABLE') or None)
 p=b.new_page()
 p.set_content('<video muted width="500" height="320"></video><input><button>OK</button>')
 p.evaluate("""async()=>{const c=document.createElement('canvas');c.width=500;c.height=320;window.v=document.querySelector('video');v.srcObject=c.captureStream(25);setInterval(()=>c.getContext('2d').fillRect(0,0,500,320),50);await v.play()}""")
 p.evaluate('()=>'+code)
 p.set_default_timeout(3000)
 p.keyboard.press('Space');p.wait_for_function('v.paused')
 p.keyboard.press('Space');p.wait_for_function('!v.paused')
 for n in range(6):
  p.set_viewport_size({'width':800+n*40,'height':520})
  p.keyboard.press('Space');p.wait_for_function('v.paused')
  p.keyboard.press('Space');p.wait_for_function('!v.paused')
 p.evaluate('()=>v.requestFullscreen()')
 p.keyboard.press('Space');p.wait_for_function('v.paused')
 p.keyboard.press('Space');p.wait_for_function('!v.paused')
 p.evaluate('()=>document.exitFullscreen()')
 p.locator('input').press('Space');p.wait_for_timeout(100)
 assert p.locator('input').input_value()==' ' and p.evaluate('!v.paused')
 p.evaluate("document.activeElement.blur();document.addEventListener('keydown',e=>{e.preventDefault();v.pause()})")
 p.keyboard.press('Space');p.wait_for_timeout(100);assert p.evaluate('v.paused')
 b.close()
