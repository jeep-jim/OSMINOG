from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
 t=b.new_page()
 t.set_default_timeout(4000)
 t.set_content('<div id="workspace" style="height:660px"></div>')
 t.evaluate("()=>document.documentElement.dataset.platform='darwin'")
 for path in ["browser.css","refinements.css","browsing.css","start.css","mac-polish.css","mouse.css","mouse-final.css","mouse-609.css","mouse-612.css","mouse-613.css","mouse-614.css","mouse-615.css","mouse-616.css","tab-flow.css","library-view.css","mouse-620.css","mouse-621.css","capture-editor.css","mouse-622.css","mouse-624.css","documents.css","document-pdf-text.css","document-word.css","document-sheet.css","mouse-626.css","window-drag.css","desktop-gesture.css","mouse-628.css","activity-feedback.css","windows.css","mouse-633.css","mouse-634.css","mouse-634-ai.css","pane-pins.css","mouse-635-controls.css","extensions.css","appearance.css","sidebar-dim.css","update-burrow.css","settings-glass.css","chrome-surface-settings.css","adblock-exceptions.css","adblock-subscriptions.css","workspace-view.css","tone-input.css","address-tools.css","mac-workspace-polish.css","notification-tray.css","mouse-645.css","passwords.css","settings-overlay.css","avatar-picker.css","chrome-glass.css","room-surface.css","room-tabs.css","connections-inbox.css","notebook.css","home-access.css","page-translation.css","mouse-control.css","control-tools.css","controls.css"]:
  t.add_style_tag(path='desktop/mouse/'+path)
 t.add_script_tag(path='desktop/mouse/start.js')
 t.evaluate("""async()=>{
 window.MouseStartIcons={create:()=>({})};window.MouseIcons={};
 window.prefs={background:'custom',showOpen:true,showRecent:true};window.selected=0;
 const N={platform:'darwin',onStart(){},onLibrary(){},start:async(a,v)=>{
 if(a==='preferences')Object.assign(prefs,v);
 if(a==='background')selected++;
 return {hasWallpaper:true,preferences:{...prefs},backgroundData:prefs.background==='custom'?'test':''}}};
 await createMouseStart({N,locale:()=> 'ru',status:console.error}).customize();
 }""")
 assert t.locator('#start-open-visible,#start-recent-visible').count()==0
 sw=t.locator('#start-background-enabled')
 assert sw.is_checked()
 print('switch',sw.evaluate("x=>[x.offsetWidth,x.offsetHeight,getComputedStyle(x,'::before').transform,getComputedStyle(x,'::after').transform]"))
 sw.click()
 t.wait_for_function("prefs.background==='plain'")
 sw.click()
 t.wait_for_function("prefs.background==='custom'")
 assert t.evaluate('selected')==0
 print('PASS wallpaper off/on without file picker')
