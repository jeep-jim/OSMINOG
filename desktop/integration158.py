import os,sys
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('PLAYWRIGHT_EXECUTABLE') or None)
 p=b.new_page(viewport={"width":380,"height":780})
 p.set_default_timeout(3200)
 p.on("pageerror",lambda e:print(e))
 p.set_content('<section id="ai-chat-pane"><div id="ai-slot"><div class="empty"></div></div></section>')
 import re
 for name in re.findall(r'href="([^"]+\.css)"',open("mouse/index.html").read()):
  p.add_style_tag(path="mouse/"+name)
 p.add_style_tag(content='#ai-chat-pane{width:370px!important;height:740px!important;display:flex!important;position:static!important}#ai-slot{width:100%;height:100%}.empty{width:100%;height:100%}')
 p.add_script_tag(path="mouse/home-access.js")
 p.evaluate("""platform=>{
  const tab={id:'chat',lane:'side',url:'https://chatgpt.com/c/test'};
  const model={locale:'ru',aiId:'chat',aiOpen:true,desktopId:'one',homeConnectorConfigured:true,state:{desktops:{items:[{id:'one',name:'Room'}]}}};
  window.calls=[];let phase='off';
  const N={platform,version:'6.0.159',onHomeAccess(cb){window.emitHome=cb},homeAccess:async(action,args)=>{
    calls.push([action,args]);if(action!=='local-mcp')return {phase:'off'};
    if(args.operation==='copy-web'){phase='confirm';return {phase:'waiting',ready:true,web:true,notice:'ok'}}
    if(args.operation==='start'){if(args.name!=='Claude'||!args.web||args.aiId!=='chat')throw Error('wrong endpoint');phase='waiting'}if(args.operation==='stop')phase='off';if(args.operation==='confirm')phase='connected';return {phase,name:'Claude',web:true,ready:true};
  }};
  const ui=createMouseHomeAccess({N,model,selected:()=>tab,layout(){window.layouts=(window.layouts||0)+1}});
  window.go=url=>{tab.url=url;ui.sync()};ui.sync();
 }""",sys.argv[1])
 p.locator('#home-access-switch').wait_for()
 p.locator('#home-access-toggle').click()
 assert p.locator('#home-access-local').is_hidden()
 assert p.locator('#home-access-intro').is_visible()
 p.locator('#home-access-switch').evaluate("el=>el.click()")
 p.wait_for_timeout(80)
 assert p.evaluate("calls.some(([a])=>a==='enable')"),p.evaluate('calls')
 assert not p.evaluate("calls.some(([a,q])=>q.operation==='stop')")
 p.evaluate('calls.length=0')
 for site in ['gemini.google.com','chat.deepseek.com','alice.yandex.ru','claude.ai.invalid','example.org']:
  p.evaluate("url=>go(url)",'https://'+site+'/')
  assert not p.locator('#home-access').count()
 p.evaluate("go('https://claude.ai/chat/1')")
 p.wait_for_timeout(180)
 assert p.evaluate('''async()=>{
   const panel=document.querySelector('#home-access'),before=layouts,h=panel.offsetHeight;
   for(let i=0;i<60;i++){
    emitHome({phase:i%2?'off':'reading',aiId:'chat'});
    await new Promise(requestAnimationFrame);
    if(h!==panel.offsetHeight||layouts!==before)return false;
   }
   return true;
 }''')
 assert p.locator('#home-access-local-start').is_visible()
 assert p.locator('#home-access-switch').is_hidden()
 assert 'Cloudflare' in p.locator('#home-access-overview').inner_text()
 assert p.locator('#home-access-local-advanced').is_hidden()
 for theme in ['dark','light']:
  p.evaluate('t=>document.documentElement.dataset.theme=t',theme)
  for width in [310,370,460]:
   p.locator('#ai-chat-pane').evaluate("(el,w)=>el.style.setProperty('width',w+'px','important')",width)
   p.locator('#home-access-local-start').click()
   p.locator('#home-access-local-copy').wait_for()
   assert 'connect_mouse' in p.locator('#home-access-local-guide').inner_text()
   assert p.locator('#home-access-local').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
   p.locator('#home-access-local-stop').click()
 p.evaluate("calls.length=0")
 p.locator('#home-access-local-start').click()
 p.locator('#home-access-local-copy').click()
 p.wait_for_function("document.querySelector('#home-access-local-status').textContent==='ok'")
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
 # Use the same workspace ancestor and glass attributes as the native shell.
 for theme in ['light','dark']:
  p.evaluate('t=>document.documentElement.dataset.theme=t',theme)
  for d,i in [('settings','settings-search'),('library','library-query')]:
   p.evaluate("""([d,i])=>{
    const ws=document.createElement('div');ws.id='workspace';document.body.append(ws);
    const e=document.createElement('dialog');e.dataset.glass='true';e.id=d+'-dialog';e.className=e.id;
    e.innerHTML='<label class="'+d+'-search"><input type="search" id="'+i+'"></label>';
    ws.append(e);e.showModal();
   }""",[d,i])
   field=p.locator('#'+i);field.focus()
   p.wait_for_timeout(250)
   print('focus',theme,i,field.evaluate('e=>[getComputedStyle(e.parentElement).outlineWidth,getComputedStyle(e).outlineWidth,getComputedStyle(e).backgroundColor,getComputedStyle(e).boxShadow]'))
   assert field.evaluate("""e=>{
    const outer=getComputedStyle(e.parentElement),inner=getComputedStyle(e);
    return parseFloat(outer.outlineWidth)>0&&inner.outlineWidth==='0px'&&inner.backgroundColor==='rgba(0, 0, 0, 0)'&&inner.boxShadow==='none';
   }"""),(theme,i)
   p.evaluate('document.querySelector("#workspace").remove()')
 print('159 UI PASS' ,sys.argv[1]);b.close()
