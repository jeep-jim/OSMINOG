"""Real Chromium layout and color checks for the Mac-specific shell styles."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
mouse = root / 'desktop/mouse'
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('MOUSE_TEST_CHROMIUM') or None, args=['--no-sandbox'])
    try:
        page = browser.new_page(viewport={'width': 600, 'height': 800}, reduced_motion='reduce')
        page.set_content('<html data-platform="darwin"><body><section id="ai-chat-pane" style="width:440px;height:720px;display:flex;flex-direction:column"><div id="ai-slot"><div class="empty"></div></div></section></body></html>')
        page.add_style_tag(path=str(mouse/'settings-glass.css'))
        page.add_style_tag(path=str(mouse/'home-access.css'))
        page.add_script_tag(path=str(mouse/'home-access.js'))
        page.evaluate("""() => {
         let hook;
         window.mouseGrant = state => hook({aiId:'chat',scope:'room',...state});
         const tab={id:'chat',lane:'side',url:'https://chatgpt.com/c/example'};
         const model={locale:'ru',aiId:'chat',aiOpen:true,desktopId:'room1',homeConnectorConfigured:true,state:{desktops:{items:[{id:'room1',name:'Комната 1'}]}}};
         const N={platform:'darwin',version:'6.0.152',onHomeAccess:f=>hook=f,homeAccess:async(action,args)=>action==='enable'?{phase:'waiting',...args}:{phase:'off'}};
         window.ui=createMouseHomeAccess({N,model,selected:()=>tab,layout(){}});
         ui.sync();
        }""")
        sw=page.locator('#home-access-switch')
        header=page.locator('#home-access-head')
        panel=page.locator('#home-access')
        toggle=page.locator('#home-access-toggle')
        sw.wait_for(state='visible')
        page.wait_for_function("!document.querySelector('#home-access-switch').disabled")
        assert page.locator('#home-access-local').is_hidden()
        assert page.locator('#home-access-choice').is_hidden()
        assert abs(panel.bounding_box()['height']-header.bounding_box()['height'])<=2, 'collapsed panel adds a second row'
        collapsed=panel.bounding_box()['height']
        sw.click()
        page.wait_for_function("document.querySelector('#home-access').dataset.phase==='waiting'")
        assert sw.evaluate('(x)=>getComputedStyle(x).backgroundColor')=='rgb(216, 146, 41)'
        page.evaluate("mouseGrant({phase:'confirm'})")
        assert sw.evaluate('(x)=>getComputedStyle(x).backgroundColor')=='rgb(216, 146, 41)'
        page.evaluate("mouseGrant({phase:'connected',control:false,count:1,total:1})")
        assert sw.evaluate('(x)=>getComputedStyle(x).backgroundColor') in ('rgb(35, 173, 101)','rgb(44, 191, 119)')
        toggle.click()
        assert abs(panel.bounding_box()['height']-collapsed)<=1
        assert page.locator('#home-access-local').is_hidden()
        print('MOUSE_152_COMPACT_HEADER_AND_PENDING_COLOR_OK',collapsed)
    finally:
        browser.close()
