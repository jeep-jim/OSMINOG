import socket
from playwright.sync_api import sync_playwright
import os,subprocess,sys,tempfile,time
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
sys.stderr.reconfigure(encoding='utf-8')
import errno
from contextlib import contextmanager
@contextmanager
def isolated_profile():
    directory=tempfile.TemporaryDirectory()
    try:
        yield directory.name
    finally:
        # A Chromium helper can finish flushing after its parent exits.
        for turn in range(12):
            try:
                directory.cleanup()
                break
            except OSError as error:
                if turn==11 or error.errno not in (errno.ENOTEMPTY,errno.EACCES,errno.EBUSY): raise
                time.sleep(.5)
with isolated_profile() as root:
    profile=Path(root)/'profile'
    profile.mkdir()
    for attempt in range(2):
        log=profile/'mouse-startup.log'
        if log.exists(): log.unlink()
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
        p=subprocess.Popen([sys.argv[1],'--remote-debugging-address=127.0.0.1','--remote-debugging-port='+str(port)],env=dict(os.environ,MOUSE_TEST_PROFILE=str(profile),CI='true',MOUSE_TEST_MINIMIZE='yes'))
        try:
            if not attempt and sys.platform in ('win32','darwin'):
                with sync_playwright() as pw:
                    for n in range(45):
                        try:
                            browser=pw.chromium.connect_over_cdp('http://127.0.0.1:'+str(port),timeout=4000)
                            break
                        except Exception:
                            if n==44 or p.poll()!=None: raise
                            time.sleep(1)
                    events=browser.new_browser_cdp_session()
                    for n in range(60):
                        events.send('Browser.getVersion')
                        pages=[page for ctx in browser.contexts for page in ctx.pages]
                        welcome=next((page for page in pages if page.url.startswith('file:') and page.url.endswith('/mouse/welcome.html')),None)
                        if welcome:
                            welcome.locator('[data-language="ru"]').click(timeout=15000)
                            welcome.locator('[data-ob="language-next"]').click(timeout=15000)
                            welcome.locator('[data-ob="dismiss"]').click(timeout=15000,no_wait_after=True)
                            print('Clean onboarding completed')
                            break
                        if log.exists() and 'MOUSE_READY 6.0.168' in log.read_text(errors='replace'): break
                        time.sleep(1)
                    else: raise RuntimeError('No welcome page in isolated Mouse fixture '+str([p.url.split('/')[-1] for p in pages])+' '+(log.read_text(errors='replace')[-900:] if log.exists() else 'no log'))
            for _ in range(120):
                if p.poll()!=None: raise RuntimeError('Mouse exited before readiness '+str(p.returncode)+' '+(log.read_text(errors='replace')[-2200:] if log.exists() else 'no log'))
                data=log.read_text(errors='replace') if log.exists() else ''
                if any(x in data for x in ('STARTUP_FAILED','PRELOAD_ERROR','Uncaught Exception')):
                    raise RuntimeError('Startup error: '+data[-1600:])
                if 'MOUSE_READY 6.0.168' in data:
                    time.sleep(4)
                    if p.poll()!=None: raise RuntimeError('Mouse exited')
                    if attempt:
                        with sync_playwright() as pw:
                            browser=pw.chromium.connect_over_cdp('http://127.0.0.1:'+str(port),timeout=10000)
                            page=next(t for c in browser.contexts for t in c.pages if t.url.startswith('file:') and t.url.endswith('/mouse/index.html'))
                            page.locator('#flash-button svg[data-mingcute=flash]').first.wait_for(state='attached',timeout=15000)
                            # Installed application must expose the native panel, not a browser mock.
                            page.locator('#mouse-intelligence-button').wait_for(state='attached',timeout=15000)
                            assert page.evaluate("MouseNative.openIntelligence()")
                            local_panel=None
                            for _ in range(100):
                                local_panel=next((q for ctx in browser.contexts for q in ctx.pages if q.url.endswith('/mouse-intelligence/panel.html')),None)
                                if local_panel:break
                                page.wait_for_timeout(150)
                            assert local_panel, 'Installed native intelligence window not found'
                            local_panel.wait_for_selector('#modelInfo',state='attached',timeout=15000)
                            local_panel.wait_for_function("()=>document.getElementById('modelInfo').textContent!=='Apple Intelligence · на устройстве · без загрузок Mouse'",timeout=30000)
                            assert local_panel.locator('#voice option').count()>0, 'Installed local voices not exposed'
                            assert 'Нет разрешения Mouse' not in local_panel.locator('#answer').inner_text(), 'Initial panel state unauthorized'
                            assert local_panel.evaluate("!document.querySelector('#model,#voice-prepare') && document.querySelector('#start').textContent==='Включить мышку'")
                            assert local_panel.evaluate("!document.body.textContent.includes('Загрузить голос')")
                            assert local_panel.locator('#mic').is_disabled() and local_panel.locator('#send').is_disabled()
                            local_panel.close()
                            print('INSTALLED_NATIVE_INTELLIGENCE_PANEL_OK')

                            page.wait_for_function("""()=>{
                              const $=id=>document.getElementById(id);
                              const order=['emoji-button','notebook-button','flash-button','screenshot-button','record-button','history-button','downloads-button','ai-toggle','mini-clock','mini-weather','input-language-button','global-zoom-button','temperature-button','theme-button','settings-button'];
                              return document.querySelector('#footer-left .brand').nextElementSibling===$('version-button') && order.every((id,i)=>$(id)&&(!i||($(order[i-1]).compareDocumentPosition($(id))&4))) &&
                               $('settings-button').querySelector('.profile-avatar') && $('split-target') &&
                               getComputedStyle($('layout-control-title')).display==='none' &&
                               / - [0-9]+$/.test($('layout-current-label').textContent);
                            }""",timeout=15000)
                            assert page.evaluate("parseFloat(getComputedStyle(document.getElementById('footer-library')).marginRight)===0")
                            print('MOUSE131_TOOLBAR_PASS')
                            assert page.evaluate("""()=>{
                              const b=document.getElementById('input-language-button'),c=b.cloneNode(false);
                              c.dataset.badge='keyboard';c.append(document.createElementNS('http://www.w3.org/2000/svg','svg'));
                              b.after(c);
                              try{
                                const box=c.firstChild.getBoundingClientRect();
                                return !!b.dataset.badge && !b.textContent.includes('⌨') && box.width>=23 && box.height>=17 && parseFloat(getComputedStyle(b).fontSize)>=14;
                              }finally{c.remove()}
                            }"""),'Keyboard badge dimensions'
                            print('MOUSE142_KEYBOARD_PASS')
                            assert page.evaluate("""()=>typeof createMouseHomeAccess==='function' && !/start-telegram|home-access-telegram|Messenger auto-replies|Автоответы в мессенджере/.test(createMouseHomeAccess.toString()) && !document.querySelector('[id^="home-access-telegram"]')"""),'Legacy reply panel returned'
                            print('MOUSE99_NO_AUTO_REPLY_PANEL_PASS')
                            avatar=page.locator('#mouse-avatar-picker[open]')
                            if avatar.count():
                                avatar.locator('.avatar-picker-close').evaluate('(button)=>button.click()')
                                avatar.wait_for(state='hidden',timeout=12000)
                            for _ in range(3):
                                page.evaluate("document.getElementById('theme-button').click()")
                                page.wait_for_timeout(700)
                                state=page.evaluate("({...document.documentElement.dataset})")
                                if state.get('reducedTransparency')=='true' and state.get('glassRequestedTop')=='true' and state.get('glassRequestedBottom')=='true':
                                    if state.get('glassTop')!='false' or state.get('glassBottom')!='false': raise RuntimeError('Accessibility setting ignored')
                                    print('MOUSE99_GLASS_ACCESSIBILITY_FLASH_PASS',state.get('platform'))
                                    break
                                if state.get('glassTop')=='true' and state.get('glassBottom')=='true':
                                    print('MOUSE99_GLASS_FLASH_PASS',state.get('platform'),state.get('nativeGlass'),state.get('softwareGlass'))
                                    break
                            else: raise RuntimeError('Glass did not activate '+str(state))
                            page.evaluate("""()=>{
                              const m=MouseTest.model;
                              window.room98=()=>JSON.stringify([m.desktopId,m.tree,m.slots,m.active,m.pinnedPanes]);
                              window.original98=room98();
                            }""")
                            def wait_state(expression,arg=None):
                                for _ in range(100):
                                    if page.evaluate(expression,arg): return
                                    page.wait_for_timeout(100)
                                raise RuntimeError('Missing state '+expression+' '+str(page.evaluate("({classic:!!MouseTest.model.classicTabId,modal:document.querySelector('dialog[open]')?.id,view:document.documentElement.dataset.viewMode})")))
                            for trial in range(2):
                                page.locator('#new-tab').click()
                                wait_state("!!MouseTest.model.classicTabId")
                                current=page.evaluate("MouseTest.model.classicTabId")
                                if trial:
                                    page.locator('#tabstrip .tab-item.active').hover()
                                    page.wait_for_timeout(220)
                                    page.locator('#tabstrip .tab-item.active .tab-close').click(timeout=8000)
                                    wait_state("id=>!MouseTest.model.state.tabs.some(t=>t.id===id)",arg=current)
                                if page.evaluate("!!MouseTest.model.classicTabId"):
                                    page.locator('#return-to-grid').click()
                                wait_state("!MouseTest.model.classicTabId")
                                page.wait_for_timeout(350)
                                assert page.evaluate("room98()===original98"),'Grid changed on +'
                                assert page.evaluate("id=>MouseTest.model.state.tabs.some(t=>t.id===id)",current)==(trial==0)
                            print('MOUSE99_GRID_PASS')
                            before=page.evaluate("""async()=>{
                              const t=window.MouseTest,m=t.model;
                              const a=await t.openPage('mouse://start');
                              const b=await t.openPage('mouse://start');
                              if(!await t.showClassic(a.id))throw Error('classic setup failed');
                              window.snapshot97=()=>JSON.stringify([m.desktopId,m.classicTabId,m.slots,m.tree,m.state.tabs.map(x=>x.id)]);
                              if(m.classicTabId!==a.id)throw Error('wrong classic tab');
                              return snapshot97()
                            }""")
                            page.locator('[data-window=minimize]').click(timeout=10000)
                            for _ in range(100):
                                if 'MOUSE99_RESTORED' in log.read_text(errors='replace'): break
                                time.sleep(.15)
                            else: raise RuntimeError('Window did not minimize and restore: '+log.read_text(errors='replace')[-850:])
                            time.sleep(.6)
                            if page.evaluate("snapshot97()")!=before: raise RuntimeError('Classic state changed')
                            print('MOUSE99_CLASSIC_MINIMIZE_RESTORE_PASS')
                            from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
                            import threading
                            class Editor(BaseHTTPRequestHandler):
                                def do_GET(self):
                                    self.send_response(200)
                                    self.send_header('Content-Type','text/html; charset=utf-8')
                                    self.end_headers()
                                    if self.path.endswith('?grid'):
                                        self.wfile.write(b'<body><style>.ProseMirror{white-space:pre-wrap;min-height:65px}p{min-height:25px}</style><script>'+(Path(os.environ['RUNNER_TEMP'])/'editor128'/'fixture.js').read_bytes()+b'</script></body>')
                                        return
                                    self.wfile.write(b'<div contenteditable="true" role="textbox" style="min-height:65px"><p><br></p></div>')
                            with ThreadingHTTPServer(('127.0.0.1',0),Editor) as server:
                                threading.Thread(target=server.serve_forever,daemon=True).start()
                                url='http://127.0.0.1:%d/editor'%server.server_port
                                page.evaluate("u=>{window.events125=[];MouseNative.onInputSuggestion(v=>events125.push(v?.replacement||null));return MouseTest.openPage(u).then(t=>MouseTest.showClassic(t.id))}",url)
                                for _ in range(60):
                                    guest=next((q for c in browser.contexts for q in c.pages if q.url==url),None)
                                    if guest: break
                                    page.wait_for_timeout(150)
                                assert guest,'Guest not found'
                                guest.wait_for_timeout(950)
                                guest.locator('p').first.click(timeout=5000)
                                guest.keyboard.type('ghbdtn vbh ',delay=120)
                                guest.wait_for_timeout(400)
                                print("Editor state",guest.evaluate("({html:document.body.innerHTML,focused:document.hasFocus(),width:innerWidth,height:innerHeight})"))
                                guest.evaluate("""()=>{const p=document.querySelector('p');p.replaceWith(p.cloneNode(true));const t=document.querySelector('p').firstChild;getSelection().collapse(t,t.length)}""")
                                guest.wait_for_timeout(2000)
                                print('Correction events',page.evaluate('events125'))
                                def apply_inline(editor_page,delay=100):
                                    popup=editor_page.locator('aside[data-mouse-layout-preview]')
                                    popup.wait_for(state='visible',timeout=5000)
                                    bounds=popup.bounding_box()
                                    assert editor_page.evaluate("document.hasFocus() && document.activeElement.isContentEditable")
                                    editor_page.mouse.click(bounds['x']+bounds['width']-42,bounds['y']+bounds['height']-20,delay=delay)
                                    popup.wait_for(state='detached',timeout=5000)
                                assert page.evaluate('!!events125.at(-1)'),'No persistent correction'
                                apply_inline(guest,180)
                                guest.wait_for_timeout(600)
                                assert ' '.join(guest.locator('div').first.inner_text().lower().split())=='привет мир'
                                assert guest.evaluate("document.querySelector('div').textContent.replaceAll(String.fromCharCode(160),' ')==='привет мир '")
                                print('PACKAGED_CORRECTION_PASS')
                                page.locator('#return-to-grid').click(timeout=5000)
                                wait_state("!MouseTest.model.classicTabId")
                                page.wait_for_timeout(600)
                                gridurl=url+'?grid'
                                page.evaluate("u=>{const m=MouseTest.model;const pane=Object.keys(m.slots).find(k=>k!=='p0'&&!Object.hasOwn(m.pinnedPanes,k));if(!pane)throw Error('Missing grid slot');return MouseTest.openPage(u,pane)}",gridurl)
                                for _ in range(70):
                                    grid=next((q for c in browser.contexts for q in c.pages if q.url==gridurl),None)
                                    if grid: break
                                    page.wait_for_timeout(150)
                                assert grid and not page.evaluate('!!MouseTest.model.classicTabId')
                                grid.wait_for_timeout(1100)
                                grid.locator('p').first.click(timeout=5000)
                                grid.keyboard.type('ghbdtn',delay=100)
                                grid.wait_for_timeout(1600)
                                assert page.evaluate("events125.at(-1)==='привет'")
                                apply_inline(grid)
                                grid.wait_for_timeout(900)
                                assert grid.evaluate("editor.state.doc.textContent==='привет' && document.querySelector('#prompt-textarea').textContent==='привет' && inputLog.at(-1)[1]")
                                print("MAC131_SINGLE_WORD_PASS")
                                grid.locator('p').first.click(timeout=5000)
                                grid.keyboard.press('Meta+a')
                                grid.keyboard.press('Backspace')
                                grid.wait_for_timeout(350)
                                grid.keyboard.type('ghbdtn vbh',delay=110)
                                grid.wait_for_timeout(1500)
                                assert page.evaluate("events125.at(-1)==='привет мир'")
                                apply_inline(grid)
                                grid.wait_for_timeout(900)
                                assert grid.evaluate("editor.state.doc.textContent==='привет мир' && document.querySelector('#prompt-textarea').textContent==='привет мир'")
                                print("MAC133_EXACT_PHRASE_PASS")
                                grid.keyboard.press('Meta+a')
                                grid.keyboard.press('Backspace')
                                grid.wait_for_timeout(350)
                                grid.keyboard.type("yt gjybvf. rfr 'nj hf,jnftn ",delay=95)
                                grid.wait_for_timeout(1600)
                                apply_inline(grid,delay=220)
                                grid.wait_for_timeout(900)
                                assert grid.evaluate("editor.state.doc.textContent.trim()==='не понимаю как это работает' && document.querySelector('#prompt-textarea').textContent.trim()==='не понимаю как это работает'")
                                print('MAC135_PHRASE_PASS')
                                grid.keyboard.press('Meta+a')
                                grid.keyboard.press('Backspace')
                                grid.wait_for_timeout(350)
                                grid.keyboard.type('z yt gjybvf. gjxtve yt hf,jnftn? ',delay=95)
                                grid.wait_for_timeout(1200)
                                grid.evaluate("editor.dom.classList.remove('ProseMirror-focused')")
                                grid.wait_for_timeout(350)
                                grid.evaluate("editor.dom.classList.add('ProseMirror-focused')")
                                apply_inline(grid)
                                grid.wait_for_timeout(900)
                                assert grid.evaluate("editor.state.doc.textContent.trim()==='я не понимаю почему не работает,' && editor.dom.textContent.trim()==='я не понимаю почему не работает,'")
                                print('MAC136_FOCUS_PASS')
                                grid.locator('p').first.click(timeout=5000)
                                grid.keyboard.press('Meta+a')
                                grid.keyboard.press('Backspace')
                                grid.wait_for_timeout(350)
                                grid.keyboard.type('ghbdtn vbh - yt vtyztn rjnjhsq hfp ',delay=110)
                                grid.wait_for_timeout(1800)
                                apply_inline(grid,delay=180)
                                grid.wait_for_timeout(1000)
                                print("GRID127",grid.evaluate("document.querySelector('div').textContent"),page.evaluate("events125.slice(-5)"))
                                assert grid.evaluate("document.querySelector('div').textContent.replaceAll(String.fromCharCode(160),' ')==='привет мир - не меняет который раз '")
                                print('EDITOR128_MODEL',grid.evaluate("[editor.state.doc.textContent,inputLog.slice(-2)]"))
                                assert grid.evaluate("editor.state.doc.textContent.replaceAll(String.fromCharCode(160),' ')==='привет мир - не меняет который раз ' && inputLog.at(-1)[1]")
                                print('GRID127_APPLY_PASS')
                                # Start the three first-click cases in a freshly loaded editor.
                                # CDP typing can address a guest even after native focus moves.
                                grid.reload(wait_until='load')
                                grid.wait_for_timeout(850)
                                grid.locator('p').first.click(timeout=5000)
                                grid.evaluate("window.focusLog=[];for(const e of ['blur','focus'])window.addEventListener(e,()=>focusLog.push([e,performance.now()]))")
                                for tail in [' ', '', '  ']:
                                    grid.keyboard.press('Meta+a')
                                    grid.keyboard.press('Backspace')
                                    grid.wait_for_timeout(250)
                                    assert grid.evaluate("document.hasFocus() && document.activeElement===editor.dom"), 'Editor lost focus before typing'
                                    grid.keyboard.type('rjhjxt z yt gjybvf.',delay=70)
                                    tip=grid.locator('aside[data-mouse-layout-preview]')
                                    try: tip.wait_for(state='visible',timeout=5000)
                                    except Exception:
                                        print('MAC140 diagnostic',grid.evaluate("[document.hasFocus(),document.activeElement===editor.dom,editor.state.doc.textContent,focusLog]"),page.evaluate('events125.slice(-3)'))
                                        raise
                                    grid.evaluate('''()=>{window.tip140=document.querySelector('aside[data-mouse-layout-preview]');window.lost140=false;window.mo140=new MutationObserver(rs=>{for(const r of rs)if([...r.removedNodes].includes(tip140))window.lost140=true});mo140.observe(document.documentElement,{childList:true})}''')
                                    if tail: grid.keyboard.type(tail,delay=120)
                                    grid.wait_for_timeout(650)
                                    assert grid.evaluate("!lost140 && tip140.isConnected && getComputedStyle(tip140).animationName==='none'")
                                    grid.evaluate("mo140.disconnect()")
                                    apply_inline(grid,delay=160)
                                    grid.wait_for_timeout(1100)
                                    assert grid.evaluate('''suffix=>[editor.state.doc.textContent,editor.dom.textContent].every(t=>t.replaceAll(String.fromCharCode(160),' ')==='короче я не понимаю'+suffix) && document.activeElement===editor.dom''',tail), 'First click did not persist'
                                    print('MAC140_FIRST_CLICK_PASS',len(tail))
                                grid.keyboard.press('Meta+a')
                                grid.keyboard.press('Backspace')
                                grid.wait_for_timeout(300)
                                grid.keyboard.type('ghbdtn vbh - yt vtyztn rjnjhsq hfp ',delay=95)
                                grid.wait_for_timeout(850)
                                apply_inline(grid,delay=160)
                                grid.wait_for_timeout(950)
                                assert grid.evaluate("editor.state.doc.textContent.replaceAll(String.fromCharCode(160),' ')==='привет мир - не меняет который раз '")
                                print('MAC140_LONG_AFTER_PASS')

                                server.shutdown()
                                def verify_typing(phase):
                                    grid.evaluate('''()=>{for(const tag of ['input','textarea']){
                                      const id='typing-'+tag;
                                      if(document.getElementById(id))continue;
                                      const el=document.createElement(tag);el.id=id;el.style.cssText='display:block;width:95%;height:26px';document.body.prepend(el)
                                    }}''')
                                    for selector in ['#typing-input','#typing-textarea','#prompt-textarea p']:
                                        field=grid.locator(selector).first
                                        field.click(timeout=5000)
                                        grid.keyboard.press('Meta+a')
                                        grid.keyboard.press('Backspace')
                                        grid.keyboard.type('h')
                                        grid.wait_for_timeout(1150)
                                        assert field.evaluate("e=>document.hasFocus() && (e===document.activeElement || document.activeElement.contains(e))"), (phase,selector,'lost focus')
                                        grid.keyboard.type('ello world',delay=50)
                                        assert field.evaluate("e=>(e.value??e.textContent)==='hello world'"), (phase,selector,'lost text')
                                    print('MAC137_TYPING_PASS',phase)
                                verify_typing('before')
                            with page.context.expect_page(timeout=15000) as opened:
                                page.evaluate("MouseNative.recordScreen()")
                            rec=opened.value
                            rec.wait_for_url('**/record.html')
                            rec.wait_for_selector('#start')
                            assert rec.evaluate("innerWidth<500 && innerHeight<=280 && Math.abs(screenX+outerWidth/2-screen.availLeft-screen.availWidth/2)<6 && Math.abs(screenY+outerHeight/2-screen.availTop-screen.availHeight/2)<6 && !document.querySelector('#display')")
                            rec.evaluate('''()=>{const swatch=document.createElement('div');swatch.id='panel-check';swatch.style.cssText="position:fixed;top:4px;left:4px;background:#ff00ff;width:72px;height:38px;pointer-events:none;z-index:1000";document.body.append(swatch)}''')
                            rec.check('input[value=webm]')
                            rec.select_option('#sound','system')
                            rec.click('#start')
                            for n in range(240):
                                rec.wait_for_timeout(150)
                                if rec.evaluate("recorder?.state==='recording'||!working"): break
                            print("Packaged screen status (ScreenCaptureKit)",rec.locator('p').inner_text())
                            assert rec.evaluate("recorder?.state==='recording'")
                            rec.evaluate("""()=>{window.sample=new Promise(resolve=>recorder.addEventListener('dataavailable',function chunk(e){window.bytes=(window.bytes||0)+e.data.size;if(bytes>4096){recorder.removeEventListener('dataavailable',chunk);resolve(bytes)}}))}""")
                            size=rec.evaluate("Promise.race([sample,new Promise(resolve=>setTimeout(()=>resolve(0),7000))])")
                            assert rec.evaluate("recorder.stream.getAudioTracks().some(t=>t.readyState==='live')")
                            assert size>4096
                            rec.evaluate("""async()=>{const c=window.probe=new AudioContext();await c.resume();const a=window.meter=c.createAnalyser();c.createMediaStreamSource(recorder.stream).connect(a);window.peak=()=>{const b=new Float32Array(a.fftSize);a.getFloatTimeDomainData(b);return Math.max(...b.map(Math.abs))}}""")
                            # Sustained reference instead of a short chime between analyser polls.
                            import math,wave,struct
                            with tempfile.TemporaryDirectory() as audio_dir:
                                reference=Path(audio_dir)/'reference.wav'
                                with wave.open(str(reference),'wb') as wav:
                                    wav.setparams((1,2,48000,0,'NONE','not compressed'))
                                    wav.writeframes(b''.join(struct.pack('<h',int(16000*math.sin(math.tau*440*i/48000))) for i in range(96000)))
                                tone=subprocess.Popen(['/usr/bin/afplay',str(reference)])
                                peak=0
                                for _ in range(60):
                                    rec.wait_for_timeout(40)
                                    peak=max(peak,rec.evaluate('peak()'))
                                print('AUDIO_PROBE peak',peak,'player',tone.poll())
                                tone.wait(timeout=6)
                            assert tone.returncode==0 and peak>0.001, 'Missing system audio signal'
                            assert rec.evaluate("recorder.stream.getAudioTracks().length===1 && streams.length===1")
                            print('MAC132_SYSTEM_AUDIO_SIGNAL_PASS',peak)
                            rec.evaluate('probe.close()')
                            page.wait_for_selector('#record-button[data-recording=live]',timeout=5000)
                            if grid and not grid.is_closed(): verify_typing('during')
                            page.locator('#record-button').click(button='right',timeout=5000)
                            page.wait_for_selector('#record-button[data-recording=paused]',timeout=5000)
                            assert rec.evaluate("recorder.state==='paused'")
                            page.locator('#record-button').click(button='right',timeout=5000)
                            page.wait_for_selector('#record-button[data-recording=live]',timeout=5000)
                            assert rec.evaluate("recorder.state==='recording'")
                            assert rec.evaluate("document.querySelector('#panel-check').getBoundingClientRect().width===72")
                            print('PACKAGED_CAPTURE_PASS',size,rec.evaluate('innerWidth'),rec.evaluate('innerHeight'))
                            print('VIDEO_SETTINGS',rec.evaluate("()=>{const {width,height}=recorder.stream.getVideoTracks()[0].getSettings();return [width,height,recorder.videoBitsPerSecond]}"))
                            with page.context.expect_page(timeout=15000) as playing:
                                page.locator('#record-button').click(timeout=5000)
                            player=playing.value
                            player.wait_for_url('**/record-player.html')
                            for _ in range(150):
                                if player.evaluate("document.querySelector('video')?.currentTime>0.15 && document.querySelector('video').videoWidth>0"): break
                                player.wait_for_timeout(100)
                            else: raise RuntimeError('WebM playback failed: '+str(player.evaluate("document.querySelector('video')?.error?.message")))
                            # Inspect decoded pixels for the panel-only magenta marker.
                            for _ in range(3):
                                assert player.evaluate('''()=>{const v=document.querySelector('video'),c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;const ctx=c.getContext('2d');ctx.drawImage(v,0,0);const d=ctx.getImageData(0,0,c.width,c.height).data;let run=0;for(let i=0;i<d.length;i+=4){if(d[i]>215&&d[i+1]<45&&d[i+2]>215){if(++run>30)return false}else run=0}return true}'''), 'Recording panel appeared in saved WebM'
                                player.wait_for_timeout(160)
                            print('MAC133_PANEL_NOT_IN_WEBM')
                            print("WEBM_PLAYBACK_PASS",player.evaluate("document.querySelector('video').videoWidth"))
                            player.close()
                            page.wait_for_selector('#record-button[data-recording]',state='detached',timeout=5000)
                            if grid and not grid.is_closed(): verify_typing('after')

                            for control,labels in [('record-button',('Запись','Record')),('downloads-button',('Загрузки','Downloads'))]:
                                if not page.locator('#'+control).is_visible():
                                    page.locator('#tools-toggle').click(timeout=5000)
                                    tile=page.locator('#tool-deck section').filter(has_text=labels[0]).or_(page.locator('#tool-deck section').filter(has_text=labels[1]))
                                    tile.locator('.pin').click(timeout=5000)
                                    page.keyboard.press('Escape')
                                    page.locator('#'+control).wait_for(state='visible',timeout=5000)
                            def options145():
                                with page.context.expect_page(timeout=15000) as settings:
                                    page.locator('#record-button').click(timeout=5000)
                                config=settings.value
                                config.wait_for_url('**/record.html')
                                config.wait_for_selector('#start')
                                assert config.locator('#sound').input_value()=='both'
                                assert config.locator('input[value=mp4]').is_checked()
                                page.wait_for_timeout(600)
                                assert page.locator('#record-button[data-recording]').count()==0
                                return config
                            config=options145()
                            config.select_option('#sound','system')
                            config.click('#start')
                            page.wait_for_selector('#record-button[data-recording=live]',timeout=20000)
                            page.wait_for_timeout(350)
                            subprocess.run(['/usr/bin/afplay','/System/Library/Sounds/Glass.aiff'],check=True,timeout=6)
                            page.wait_for_timeout(1200)
                            with page.context.expect_page(timeout=20000) as quickplay:
                                page.locator('#record-button').click(timeout=5000)
                            mp=quickplay.value
                            mp.wait_for_url('**/record-player.html')
                            for _ in range(100):
                                if mp.evaluate("document.querySelector('video')?.currentTime>0.1 && document.querySelector('video').videoWidth>0 && document.querySelector('video').src.endsWith('.mp4')"): break
                                mp.wait_for_timeout(120)
                            else: raise RuntimeError('Quick recording MP4 playback failed')
                            print('MOUSE143_MP4_AUDIO_PLAYBACK_PASS')
                            from urllib.parse import urlparse,unquote
                            video_path=unquote(urlparse(mp.evaluate("document.querySelector('video').src")).path)
                            with tempfile.TemporaryDirectory() as work:
                                probe=Path(work)/'audio.swift'
                                probe.write_text("""
import AVFoundation
let asset=AVURLAsset(url:URL(fileURLWithPath:CommandLine.arguments[1]))
let reader=try AVAssetReader(asset:asset)
let out=AVAssetReaderTrackOutput(track:asset.tracks(withMediaType:.audio)[0],outputSettings:[AVFormatIDKey:kAudioFormatLinearPCM,AVLinearPCMBitDepthKey:16,AVLinearPCMIsFloatKey:false,AVLinearPCMIsBigEndianKey:false])
reader.add(out)
precondition(reader.startReading())
var peak=0
while let frame=out.copyNextSampleBuffer(),let block=CMSampleBufferGetDataBuffer(frame) {
 let length=CMBlockBufferGetDataLength(block)
 var samples=[Int16](repeating:0,count:length/2)
 let status=samples.withUnsafeMutableBytes { raw in CMBlockBufferCopyDataBytes(block,atOffset:0,dataLength:length,destination:raw.baseAddress!) }
 precondition(status==0)
 for s in samples {peak=max(peak,abs(Int(s)))}
}
print("MOUSE143_DECODED_MP4_AUDIO_PEAK",peak)
precondition(peak>32)
""")
                                subprocess.run(['xcrun','swift',str(probe),video_path],check=True,timeout=90)
                            mp.close()
                            page.wait_for_timeout(500)
                            config=options145()
                            config.check('input[value=mov]')
                            config.select_option('#sound','silent')
                            config.click('#start')
                            page.wait_for_selector('#record-button[data-recording=live]',timeout=20000)
                            page.wait_for_timeout(1800)
                            with page.context.expect_page(timeout=20000) as movie:
                                page.locator('#record-button').click(timeout=5000)
                            mov=movie.value
                            mov.wait_for_url('**/record-player.html')
                            mov.wait_for_function("()=>document.querySelector('video')?.currentTime>0.1 && document.querySelector('video').src.endsWith('.mov')",timeout=12000)
                            movie_path=unquote(urlparse(mov.evaluate("document.querySelector('video').src")).path)
                            with tempfile.TemporaryDirectory() as work:
                                probe=Path(work)/'silent.swift'
                                probe.write_text('import AVFoundation\nlet a=AVURLAsset(url:URL(fileURLWithPath:CommandLine.arguments[1]))\nprecondition(a.tracks(withMediaType:.video).count>0 && a.tracks(withMediaType:.audio).isEmpty)')
                                subprocess.run(['xcrun','swift',str(probe),movie_path],check=True,timeout=90)
                            mov.close()
                            print('MOV_SILENT_PASS')
                            page.wait_for_timeout(400)
                            page.locator('#downloads-button').click(timeout=5000)
                            for ext in ['webm','mp4','mov']:
                                enrolled=page.locator('#library-rows .library-file-open[title$=".'+ext+'"]').first
                                enrolled.wait_for(state='visible',timeout=12000)
                                for _ in range(80):
                                    if 'svg+xml' in (enrolled.locator('img').get_attribute('src') or '') and '2576cd' in enrolled.locator('img').get_attribute('src'):break
                                    page.wait_for_timeout(100)
                                else: raise RuntimeError('Missing Mouse play icon for '+ext)
                                with page.context.expect_page(timeout=12000) as playback:
                                    enrolled.click(timeout=5000)
                                media=playback.value
                                media.wait_for_url('**/record-player.html')
                                for _ in range(100):
                                    if media.evaluate("document.querySelector('video')?.currentTime>0.1 && document.querySelector('video').videoWidth>0"): break
                                    media.wait_for_timeout(100)
                                else: raise RuntimeError('Downloads playback failed '+ext)
                                print('MOUSE143_DOWNLOADS_PLAYBACK_PASS',ext)
                                media.close()
                            page.locator('#library-close').click(timeout=5000)
                            with page.context.expect_page(timeout=15000) as again:
                                page.evaluate("MouseNative.recordScreen()")
                            silent=again.value
                            silent.wait_for_url('**/record.html')
                            silent.evaluate("()=>{window.realDisplay=navigator.mediaDevices.getDisplayMedia;navigator.mediaDevices.getDisplayMedia=async()=>{throw new DOMException('Cancelled','NotAllowedError')}}")
                            silent.check('input[value=webm]')
                            silent.select_option('#sound','silent')
                            silent.click('#start')
                            deadline=time.monotonic()+15
                            while not silent.evaluate("()=>!working && !document.querySelector('#start').disabled && document.querySelector('p').textContent.includes('не разрешена')"):
                                if time.monotonic()>=deadline: raise AssertionError('Capture denial recovery failed')
                                silent.wait_for_timeout(100)
                            assert page.evaluate("document.visibilityState==='visible' && !document.querySelector('#record-button[data-recording]')")
                            silent.evaluate("()=>{navigator.mediaDevices.getDisplayMedia=window.realDisplay}")
                            print('MAC140_CAPTURE_DENIAL_RECOVERY_PASS')
                            silent.click('#start')
                            page.wait_for_selector('#record-button[data-recording=live]',timeout=25000)
                            assert silent.evaluate("recorder.state==='recording' && recorder.stream.getAudioTracks().length===0")
                            page.wait_for_timeout(1600)
                            page.evaluate("()=>{setTimeout(()=>MouseNative.window('quit'),100)}")
                            assert p.wait(timeout=22)==0
                            print('MAC140_SILENT_ACTIVE_QUIT_PASS')
                    print('startup pass',attempt)
                    break
                time.sleep(1)
            else: raise RuntimeError('No Mouse readiness: '+data[-1300:])
        finally:
            if p.poll()==None:
                p.terminate()
                try: p.wait(timeout=10)
                except subprocess.TimeoutExpired: p.kill();p.wait()

