from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
 t=b.new_page()
 t.on('pageerror',lambda e:print(e))
 t.set_content('<input type=password value="test123">')
 i=t.locator('input')
 t.set_content('<select><option>5</option></select>')
 t.add_style_tag(path='controls.css')
 t.add_script_tag(path='controls.js')
 t.add_script_tag(path='passwords-ui.js')
 t.evaluate("""window.rows=[]; window.ui=createMousePasswordsUI({N:{passwords:async(action,args)=>action==='manual'?(rows.push({id:'1',origin:'https://'+args.site,username:args.username}),{}):action==='list'?{items:rows.filter(r=>r.origin.includes(args.query)),offset:0,total:rows.length}:{accountId:'2',accountBound:true,configured:true,unlocked:true,recoveryAcknowledged:true,settings:{}},onPasswords:()=>()=>{}}})""")
 t.evaluate("ui.open()")
 assert t.locator('#pw-add summary').is_visible()
 assert '15px' in t.locator('select').first.evaluate('i=>getComputedStyle(i).backgroundPosition')
 t.set_default_timeout(1500)
 t.locator('#pw-add summary').click()
 i=t.locator('#pw-manual [name=password]')
 i.fill('dummy')
 t.locator('#pw-manual .mouse-eye').click()
 assert i.get_attribute('type')=='text'
 t.locator('#pw-manual [name=site]').fill('example.org')
 assert i.get_attribute('type')=='password'
 t.locator('#pw-manual button[type=submit]').click()
 assert not i.input_value()
 t.locator('.password-entry').wait_for()
 assert t.locator('.pw-badge').inner_text().casefold()=='e'
 t.locator('#password-search').fill('other')
 t.get_by_text('Нет совпадений',exact=False).wait_for()
 t.locator('#password-search').fill('example')
 t.locator('.password-entry').wait_for()
 t.evaluate('ui.close()')

 t.set_content('<input type="password" style="box-sizing:border-box;width:250px;height:36px" value="dummy">')
 source=open('../mouse-page-preload.cjs').read().split('// Mouse password visibility:')[1]
 t.add_script_tag(content='function installMousePasswordEye()'+source.split('function installMousePasswordEye()')[1].split("if(typeof document?.elementFromPoint")[0]+'installMousePasswordEye()')
 i=t.locator('input')
 i.click()
 t.mouse.move(233,26)
 t.mouse.down()
 assert i.get_attribute('type')=='text'
 t.mouse.up()
 assert i.get_attribute('type')=='password'
