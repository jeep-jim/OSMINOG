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
                            assert welcome.locator('select[data-ob=picker]').input_value()=='en'
                            assert welcome.locator('select[data-ob=picker] option').count()==72
                            welcome.select_option('select[data-ob=picker]','ru')
                            welcome.locator('[data-ob=language-next]').click(timeout=15000)
                            welcome.locator('[data-ob=skip]').wait_for(timeout=15000)
                            assert welcome.evaluate('document.documentElement.lang')=='ru'
                            assert welcome.locator('[data-ob=runner]').evaluate('img=>img.naturalWidth')==600
                            assert welcome.locator('[data-ob=skip]').inner_text()=='Пропустить'
                            welcome.locator('[data-ob=skip]').click(timeout=15000,no_wait_after=True)
                            print('Clean onboarding completed')
                            break
                        if log.exists() and 'MOUSE_READY 6.0.207' in log.read_text(errors='replace'): break
                        time.sleep(1)
                    else: raise RuntimeError('No welcome page in isolated Mouse fixture '+str([p.url.split('/')[-1] for p in pages])+' '+(log.read_text(errors='replace')[-900:] if log.exists() else 'no log'))
            for _ in range(120):
                if p.poll()!=None: raise RuntimeError('Mouse exited before readiness '+str(p.returncode)+' '+(log.read_text(errors='replace')[-2200:] if log.exists() else 'no log'))
                data=log.read_text(errors='replace') if log.exists() else ''
                if any(x in data for x in ('STARTUP_FAILED','PRELOAD_ERROR','Uncaught Exception')):
                    raise RuntimeError('Startup error: '+data[-1600:])
                if 'MOUSE_READY 6.0.207' in data:
                    time.sleep(4)
                    if p.poll()!=None: raise RuntimeError('Mouse exited')
                    if attempt:
                        with sync_playwright() as pw:
                            browser=pw.chromium.connect_over_cdp('http://127.0.0.1:'+str(port),timeout=10000)
                            page=next(t for c in browser.contexts for t in c.pages if t.url.startswith('file:') and t.url.endswith('/mouse/index.html'))
                            page.locator('#flash-button svg[data-mingcute=flash]').first.wait_for(state='attached',timeout=15000)
                            page.locator('#settings-button').click(timeout=15000)
                            page.locator('#settings-profile-open').click(timeout=15000)
                            page.locator('#settings-account-panel').wait_for(state='visible',timeout=15000)
                            if not page.locator('#mouse-login-id').is_visible():
                                page.locator('#settings-account-panel [data-account-mode="login"]:visible').first.click(timeout=12000)
                            page.locator('#mouse-login-id').wait_for(state='visible',timeout=12000)
                            page.locator('#mouse-login-password').wait_for(state='visible',timeout=12000)
                            print('MOUSE_LINUX_PROFILE_LOGIN_VISIBLE', flush=True)
                            page.locator('#settings-dialog [data-close-dialog]').first.click()
                            page.locator('#settings-dialog').wait_for(state='hidden')
                            page.wait_for_function("""()=>{
                              const $=id=>document.getElementById(id);
                              const order=['emoji-button','notebook-button','flash-button','screenshot-button','record-button','history-button','downloads-button','ai-toggle','input-language-button','global-zoom-button','temperature-button','theme-button','settings-button'];
                              return order.every((id,i)=>$(id)&&(!i||($(order[i-1]).compareDocumentPosition($(id))&4))) &&
                               $('settings-button').querySelector('.profile-avatar') && $('split-target') &&
                               getComputedStyle($('layout-control-title')).display==='none' &&
                               /^(?:Окна|Windows) • [0-9]+$/.test($('layout-current-label').textContent);
                            }""",timeout=15000)
                            print('MOUSE130_TOOLBAR_PASS')
                            assert page.evaluate("""()=>typeof createMouseHomeAccess==='function' && !/start-telegram|home-access-telegram|Messenger auto-replies|Автоответы в мессенджере/.test(createMouseHomeAccess.toString()) && !document.querySelector('[id^="home-access-telegram"]')"""),'Legacy reply panel returned'
                            print('MOUSE99_NO_AUTO_REPLY_PANEL_PASS')
                            avatar=page.locator('#mouse-avatar-picker[open]')
                            if avatar.count():
                                avatar.locator('.avatar-picker-close').evaluate('(button)=>button.click()')
                                avatar.wait_for(state='hidden',timeout=12000)
                            previous=page.evaluate("document.documentElement.dataset.theme")
                            for _ in range(4):
                                page.evaluate("document.getElementById('theme-button').click()")
                                page.wait_for_timeout(700)
                                state=page.evaluate("({...document.documentElement.dataset})")
                                expected='dark' if previous=='light' else 'light'
                                if state.get('theme')!=expected or state.get('themeChoice')!=expected or any(state.get(k)=='true' for k in ('glassRequestedTop','glassRequestedBottom','glassTop','glassBottom')):
                                    raise RuntimeError('Footer must toggle only light and dark '+str(state))
                                previous=expected
                            print('MOUSE_FOOTER_TWO_THEMES_PASS',state.get('platform'))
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
                    print('startup pass',attempt)
                    break
                time.sleep(1)
            else: raise RuntimeError('No Mouse readiness: '+data[-1300:])
        finally:
            if p.poll()==None:
                p.terminate()
                try: p.wait(timeout=10)
                except subprocess.TimeoutExpired: p.kill();p.wait()
