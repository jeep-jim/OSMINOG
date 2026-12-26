import os,sys
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('PLAYWRIGHT_EXECUTABLE') or None)
 p=b.new_page(viewport={"width":380,"height":780})
 p.set_default_timeout(3200)
 p.on("pageerror",lambda e:print(e))
 p.set_content('<section id="ai-chat-pane"><div id="ai-slot"><div class="empty"></div></div></section>')
 p.add_style_tag(path="mouse/home-access.css")
 p.add_script_tag(path="mouse/home-access.js")
 p.evaluate("""platform=>{
  const tab={id:'chat',lane:'side',url:'https://chatgpt.com/c/test'};
  const model={locale:'ru',aiId:'chat',aiOpen:true,desktopId:'one',homeConnectorConfigured:false,state:{desktops:{items:[{id:'one',name:'Room'}]}}};
  window.calls=[];let phase='off';
  const N={platform,version:'6.0.171',onHomeAccess(){},homeAccess:async(action,args)=>{
    calls.push([action,args]);if(action!=='local-mcp')return {phase:'off'};
    if(args.operation==='start')phase=args.web?'waiting':'confirm';if(args.operation==='copy-web')phase='confirm';if(args.operation==='stop')phase='off';if(args.operation==='confirm')phase='connected';return {phase,name:'Claude',web:args.web,ready:true};
  }};
  const ui=createMouseHomeAccess({N,model,selected:()=>tab,layout(){}});
  window.configure=()=>{model.homeConnectorConfigured=true;ui.sync()};window.go=url=>{tab.url=url;ui.sync()};ui.sync();
 }""",sys.argv[1])
 p.wait_for_timeout(300)
 assert not p.locator('#home-access-switch').is_visible()
 assert p.locator('#home-access-telegram-open,#home-access-api-key,#home-access-hub-send').count()==0
 assert not p.evaluate("calls.some(([a,q])=>a==='enable'||q?.operation==='start')")
 p.evaluate('configure()')
 p.locator('#home-access-switch').wait_for()
 p.locator('#home-access-toggle').click()
 assert not p.locator('#home-access-local-start').is_visible()
 p.locator('#home-access-switch').evaluate("el=>el.click()")
 p.wait_for_timeout(100)
 assert p.evaluate("calls.some(([a])=>a==='enable')"),p.evaluate('calls')
 assert not p.evaluate("calls.some(([a,q])=>q.operation==='stop')")
 p.evaluate('calls.length=0')
 for site in ['gemini.google.com','chat.deepseek.com','alice.yandex.ru','claude.ai.invalid','example.org']:
  p.evaluate("url=>go(url)",'https://'+site+'/')
  assert not p.locator('#home-access').count()
 p.evaluate("go('https://claude.ai/chat/1')")
 p.locator('#home-access-local-start').click()
 p.locator('#home-access-local-copy').click()
 p.locator('#home-access-local-code').fill('123456')
 p.locator('#home-access-local-confirm').click()
 p.locator('#home-access-local-stop').wait_for()
 p.evaluate("go('https://chatgpt.com/c/test')")
 p.locator('#home-access-switch').wait_for()
 assert not p.locator('#home-access-local-start').is_visible()
 assert not p.evaluate("calls.some(([a,q])=>q.operation==='stop'||a==='disable')")
 p.evaluate("go('https://claude.ai/chat/1')")
 p.locator('#home-access-local-stop').click()
 assert p.evaluate("calls.some(([a,q])=>q.operation==='stop')")
 print('159 UI PASS',sys.argv[1]);b.close()
