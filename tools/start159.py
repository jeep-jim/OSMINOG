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
    marker=profile/'check-profile.txt'
    for attempt in range(2):
        if attempt and len(sys.argv)>2:
            time.sleep(3)
            dest=Path(sys.argv[2]).parent
            subprocess.run(f'"{Path("Mouse-Browser-6.0.159-Windows-x64.exe").resolve()}" /S /D={dest}',check=True,timeout=300)
            sys.argv[1]=sys.argv[2]
        prior=len(sys.argv)>2 and attempt==0
        ready='MOUSE_READY 6.0.155' if prior else 'MOUSE_READY 6.0.159'
        log=profile/'mouse-startup.log'
        if log.exists(): log.unlink()
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port=sock.getsockname()[1]
        p=subprocess.Popen([sys.argv[2 if prior else 1],'--remote-debugging-address=127.0.0.1','--remote-debugging-port='+str(port)],env=dict(os.environ,MOUSE_TEST_PROFILE=str(profile),CI='true',MOUSE_TEST_MINIMIZE='yes'))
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
                        if log.exists() and ready in log.read_text(errors='replace'): break
                        time.sleep(1)
                    else: raise RuntimeError('No welcome page in isolated Mouse fixture '+str([p.url.split('/')[-1] for p in pages])+' '+(log.read_text(errors='replace')[-900:] if log.exists() else 'no log'))
            for _ in range(120):
                if p.poll()!=None: raise RuntimeError('Mouse exited before readiness '+str(p.returncode)+' '+(log.read_text(errors='replace')[-2200:] if log.exists() else 'no log'))
                data=log.read_text(errors='replace') if log.exists() else ''
                if any(x in data for x in ('STARTUP_FAILED','PRELOAD_ERROR','Uncaught Exception')):
                    raise RuntimeError('Startup error: '+data[-1600:])
                if ready in data:
                    time.sleep(4)
                    if p.poll()!=None: raise RuntimeError('Mouse exited')
                    if attempt:
                        with sync_playwright() as pw:
                            browser=pw.chromium.connect_over_cdp('http://127.0.0.1:'+str(port),timeout=10000)
                            page=next(t for c in browser.contexts for t in c.pages if t.url.startswith('file:') and t.url.endswith('/mouse/index.html'))
                            page.locator('#flash-button svg[data-mingcute=flash]').first.wait_for(state='attached',timeout=15000)
                            assert page.evaluate("""()=>typeof createMouseHomeAccess==='function' && !/start-telegram|home-access-telegram|Messenger auto-replies|Автоответы в мессенджере/.test(createMouseHomeAccess.toString()) && !document.querySelector('[id^="home-access-telegram"]')"""),'Legacy reply panel returned'
                            print('MOUSE99_NO_AUTO_REPLY_PANEL_PASS')
                            assert page.evaluate("""()=>document.querySelector('#update-dialog')?.dataset.textControls==='true' && document.querySelectorAll('#update-dialog .update-header-action textPath').length===3 && !!document.querySelector('#mouse-suggest-layout') && typeof MouseNative.homeAccess==='function'"""), 'Missing Windows controls'
                            print('MOUSE101_WIN_CONTROLS_PASS')
                            result=page.evaluate("""async()=>{
                              const select=document.querySelector('#ai-select');
                              const arrow=getComputedStyle(select.closest('.ai-provider'),'::after');
                              const css=getComputedStyle(select);
                              const calls=[],model={desktopId:'demo',aiId:'test',locale:'ru',aiOpen:true,homeConnectorConfigured:false,state:{desktops:{items:[{id:'demo',name:'Test'}]}}};
                              const N={platform:'win32',version:'6.0.159',onHomeAccess(){},homeAccess:async (a,b)=>{calls.push([a,b]);return {phase:'off',windows:[]}}};
                              const original=new Set(document.querySelectorAll('#home-access'));
                              const ctl=createMouseHomeAccess({N,model,selected:()=>({lane:'side',id:'test',url:'https://chatgpt.com/c/demo'}),layout(){}});
                              ctl.sync();
                              const tick=()=>new Promise(r=>setTimeout(r,70));
                              await tick();
                              const panel=[...document.querySelectorAll('#home-access')].find(x=>!original.has(x));
                              const get=id=>panel.querySelector('#home-access-'+id);
                              get('switch').click();await tick();
                              const open=!get('existing').hidden&&!get('options').hidden&&!get('switch').checked&&get('site').type==='url';
                              const clean=!calls.some(([a])=>a==='personal-setup'||a==='enable');
                              get('site').value='https://example.chatgpt.site/';
                              get('verify').click();await tick();get('recover').click();await tick();
                              const modes=calls.filter(([a])=>a==='personal-setup').map(([,b])=>b.mode);
                              model.aiOpen=false;ctl.sync();panel.remove();
                              return {open,clean,modes,background:css.backgroundImage,appearance:css.appearance,arrow:arrow.content,platform:document.documentElement.dataset.platform};
                            }""")
                            print('Windows Home controls',result)
                            assert result['open'] and result['clean'] and result['modes']==['verify','recover'],result
                            assert result['background']=='none' and result['appearance']=='none' and result['arrow'] not in ('none','normal') and result['platform']=='win32',result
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
                                raise RuntimeError('Missing state '+expression+' '+str(page.evaluate("({events:window.closeEvents,classic:!!MouseTest.model.classicTabId,modal:document.querySelector('dialog[open]')?.id,view:document.documentElement.dataset.viewMode})")))
                            for trial in range(2):
                                page.locator('#new-tab').click()
                                wait_state("!!MouseTest.model.classicTabId")
                                current=page.evaluate("MouseTest.model.classicTabId")
                                if trial:
                                    page.evaluate("""()=>{window.closeEvents=[];for(const name of ['pointerdown','click'])document.addEventListener(name,e=>closeEvents.push([name,e.target.className,e.target.closest('.tab-item')?.dataset.pinned,e.target.closest('.tab-item')?.dataset.tab===MouseTest.model.classicTabId]),true)}""")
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
                            panel_check=page.evaluate("""async()=>{
                              const t=MouseTest,m=t.model,origin=m.desktopId;
                              const next=m.state.desktops.items.find(r=>r.id!==origin).id;
                              await t.openAI('https://panel-test.invalid/');
                              await t.save();
                              const id=m.aiId,width=m.aiWidth;
                              if(!id||!m.aiOpen||!m.state.followPanel)throw Error('Panel did not open');
                              localStorage.setItem('mouse.side.fold.'+next,'1');
                              const trace=[];
                              for(const room of [next,origin]){
                                await t.switchDesktop(room);
                                await new Promise(resolve=>setTimeout(resolve,500));
                                const rect=document.querySelector('#ai-slot').getBoundingClientRect();
                                if(m.desktopId!==room||!m.aiOpen||m.aiFolded||m.aiId!==id||m.aiWidth!==width||
                                   !m.state.tabs.some(tab=>tab.id===id&&tab.lane==='side')||rect.width<1)
                                  throw Error('Panel continuity failed');
                                trace.push([room,rect.x,rect.width]);
                              }
                              if(trace[0][1]!==trace[1][1]||trace[0][2]!==trace[1][2])throw Error('Panel geometry changed');
                              return trace;
                            }""")
                            print('MOUSE149_PANEL_ROUNDTRIP_PASS',panel_check)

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
                    if prior: marker.write_text('144')
                    if attempt and len(sys.argv)>2: assert marker.read_text()=='144'
                    print('startup pass',attempt,ready)
                    break
                time.sleep(1)
            else: raise RuntimeError('No Mouse readiness: '+data[-1300:])
        finally:
            if p.poll()==None:
                p.terminate()
                try: p.wait(timeout=10)
                except subprocess.TimeoutExpired: p.kill();p.wait()
