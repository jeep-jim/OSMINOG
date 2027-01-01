from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).parent/'mouse'
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
 page=b.new_page()
 page.set_default_timeout(4500)
 errors=[]
 page.on('pageerror',lambda e:errors.append(e.stack))
 page.set_content('<html lang="ru"><div id="settings-dialog"><section id="mouse-control"></section></div></html>')
 for file in ['control-tools.css','mouse-control.css']:page.add_style_tag(path=root/file)
 for file in ['control-ops.js','control-tiles.js']:page.add_script_tag(path=root/file)
 page.evaluate("""()=>{window.MouseCountries=['RU','KZ'];window.calls=[];
 const call=async(op,{country})=>{calls.push(op);return {country,tiles:[],draft:null,countries:[],publishedRevision:1,history:[],clicks:{},catalog:[{label:'Example',regions:['RU'],url:'https://example.org/',id:'42',category:'Test'}]}};
 window.dispose=MouseTilesEditor.mount(document.querySelector('section'),call);
 }""")
 page.get_by_text('RU · 1',exact=True).click()
 page.get_by_text('Example',exact=True).first.wait_for()
 page.get_by_text('Выбрать все',exact=True).click()
 page.get_by_text('Добавить выбранные',exact=True).click()
 assert page.locator('.ct-mini').count()==1
 assert page.evaluate("calls")==['control-tiles','control-tiles']
 assert not errors,errors
 page.evaluate('dispose()')
 print('PASS regional offers, draft selection, no unintended writes')
