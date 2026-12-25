from pathlib import Path
from playwright.sync_api import sync_playwright
import os,shutil
source=Path("desktop/mouse-home-composer.cjs").read_text().split("module.exports=")[0]
chunk=('# Пример 中文 👋\n\n'+'  '+chr(96)*3+'js\nconsole.log(42)\n'+chr(96)*3+'\n')*300
assert 5000<len(chunk)<18000
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=shutil.which('google-chrome'),args=['--no-sandbox'])
 page=browser.new_page()
 page.route('**/*',lambda r:r.fulfill(content_type='text/html',body='''<form><textarea aria-label="Message"></textarea><button type=button aria-label="Send message" onclick="let m=document.createElement('article');m.dataset.messageAuthorRole='user';m.textContent=this.previousElementSibling.value;this.previousElementSibling.value='';document.body.append(m)">Send</button></form>'''))
 for site in ['chatgpt.com','claude.ai','web.whatsapp.com']:
  page.goto('https://'+site+'/c/fixture')
  page.evaluate('()=>{'+source+'''window.get=()=>composerAdapter({visible:n=>!!n.getClientRects().length,blocked:'[hidden],[disabled]',protectedField:/password/,telegram:false});window.run=async (op,value,owner='mine')=>{let api=get(),t=api.entries().find(e=>e.target.operation===op);return t?api.run(t.target,{draftOwner:owner,until:Date.now()+10000,value,receiptId:'test'}):'missing'}}''')
  def put(v):return page.evaluate("v=>run('input',v)",v)
  first='[[MouseDraft 1/2]]\n'+chunk
  assert put(first)['index']==1
  assert page.evaluate("run('send')")=='missing'
  assert not page.evaluate("v=>run('input',v,'other')",'[[MouseDraft 2/2]]\n'+chunk)
  assert not put(first)
  assert not put('[[MouseDraft 2/3]]\nwrong')
  assert put('[[MouseDraft 2/2]]\n'+chunk)['index']==2
  assert page.locator('textarea').input_value()==chunk*2
  assert page.evaluate("run('send')")=='composer-dispatched'
  assert page.evaluate("get().receipt('test')")=='sent'
  assert page.evaluate("run('send')")=='missing'
  assert page.locator('article').all_text_contents()==[chunk*2]
  assert put(first)['index']==1
  page.locator('textarea').fill('user edit')
  assert not put('[[MouseDraft 2/2]]\n'+chunk)
  assert page.evaluate("run('send')")=='missing'
  print('DRAFT_167_FIXTURE_PASS',site,len(chunk*2))
 browser.close()
