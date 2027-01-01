from playwright.sync_api import sync_playwright
from pathlib import Path
root=Path('desktop/mouse')
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
 t=b.new_page()
 t.set_default_timeout(3500)
 t.on("pageerror",lambda e:print(e.stack))
 t.clock.install()
 t.set_content('<html lang="ru"><div id="workspace" style="position:relative;height:660px"><dialog id="settings-dialog" open><div id="account"></div></dialog></div><button id="notebook-button">Notes</button>')
 for f in ['control-tools.css','mouse-control.css']:t.add_style_tag(path=root/f)
 for f in ['control-ops.js','control-tiles.js','account-ui.js']:t.add_script_tag(path=root/f)
 t.evaluate("""async()=>{
 window.MouseCountries=['RU','DE'];window.calls=[];
 const N={account:async(a,v)=>{
 calls.push([a,v?.publish]);
 if(a==='state')return {phase:'guest',available:true};
 if(a==='control-login'||a==='control-renew')return {serverTime:Date.now(),expiresAt:Date.now()+300000,role:'owner',accountId:1,name:'Test',audit:[]};
 if(a==='control-tiles')return {country:v.country,tiles:[],draft:null,countries:[],publishedRevision:1,history:[],clicks:{},catalog:[]};
 if(a==='control-regions')return {offers:4,added:7,countries:2,changed:2};
 }};
 window.ui=createMouseAccountUI({N,model:{locale:'ru'},container:document.querySelector('#account'),onProfile(){},status(){}});
 window.addEventListener('mouse-owner-open',()=>{ui.close();document.querySelector('dialog').close()});
 await ui.open({mode:'login'});
 }""")
 assert t.locator('#owner-launch').count()==0
 t.fill('#mouse-login-id','1')
 t.fill('#mouse-login-password','fake-integration-test')
 t.fill('#mouse-login-key','z'*43)
 t.evaluate("document.querySelector('#mouse-account-login').dispatchEvent(new Event('submit',{cancelable:true}))")
 t.wait_for_selector('.owner-bulk button')
 assert t.locator('#owner-workspace > header .mc-light').count()==3
 assert t.locator('#owner-workspace > header #mouse-control-exit').is_visible()
 assert not t.locator('#mouse-control .mc-header').is_visible()
 for theme in ['#f5f7fc','#172033']:
  t.evaluate("c=>document.body.style.setProperty('--panel',c)",theme)
  t.click('#mouse-control-tab-overview')
  assert t.locator('.mc-stat strong').first.evaluate("x=>getComputedStyle(x).color")=='rgb(255, 255, 255)'
  t.click('#mouse-control-tab-tiles')
  assert t.evaluate("Math.abs(document.querySelector('.offer-region button').getBoundingClientRect().bottom-document.querySelector('.offer-region select').getBoundingClientRect().bottom)<2")
 t.click('#owner-launch')
 assert not t.is_visible('#owner-workspace')
 t.clock.run_for(366000)
 print(t.evaluate('calls'))
 assert t.evaluate("calls.filter(([a])=>a==='control-renew').length")>=5
 t.click('#owner-launch')
 t.click('.owner-bulk button')
 assert t.evaluate("calls.filter(([a])=>a==='control-regions')")==[['control-regions',False]]
 t.click('.ct-check .primary')
 assert t.evaluate("calls.filter(([a])=>a==='control-regions')")==[['control-regions',False],['control-regions',True]]
 t.click('#mouse-control-exit')
 assert t.locator('#owner-launch').count()==0
 assert t.evaluate("calls.filter(([a])=>a==='control-logout').length")==1
 print('PASS owner-only workspace, session renewal, explicit regional publication and logout')
