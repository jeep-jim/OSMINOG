from playwright.sync_api import sync_playwright
import json,subprocess
s=subprocess.Popen(['node','services/mouse-identity/panel-fixture.cjs'],stdout=subprocess.PIPE,text=True)
try:
 pw,key=json.loads(s.stdout.readline())
 with sync_playwright() as p:
  for engine in [p.chromium,p.webkit]:
   b=engine.launch()
   for w in [375,412]:
    t=b.new_page(viewport={'width':w,'height':810},is_mobile=True,has_touch=True)
    t.on('response',lambda r:print(r.url.split('/')[-1],r.status) if r.status>=400 else None)
    t.on('pageerror',lambda e:print(e.stack))
    t.set_default_timeout(7000)
    t.goto('http://127.0.0.1:9331/v1/accounts/panel')
    t.fill('#password',pw);t.fill('#key',key);t.click('#submit')
    try:t.wait_for_selector('.owner-bulk')
    except:
     print(t.locator('#notice').inner_text());raise
    for page in ['tiles','people','ops']:
     t.click('#mouse-control-tab-'+page)
     t.wait_for_timeout(300)
     assert t.evaluate("document.documentElement.scrollWidth<=innerWidth"),(page,w)
    t.click('#mouse-control-tab-tiles')
    t.click('.owner-bulk button')
    if w==375 and engine.name=='chromium':
     t.click('.ct-check .primary')
     t.wait_for_function("document.querySelector('.owner-bulk').innerText.includes('Опубликовано')")
    print(engine.name,w,t.locator('.offer-stats').inner_text()[:90])
    t.click('#exit');t.wait_for_selector('#login')
    t.close()
   b.close()
finally:s.terminate()
