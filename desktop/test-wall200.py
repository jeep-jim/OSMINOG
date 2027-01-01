from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
 t=b.new_page()
 t.set_default_timeout(4000)
 t.set_content('<div id="workspace" style="height:660px"></div>')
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
 sw.click()
 t.wait_for_function("prefs.background==='plain'")
 sw.click()
 t.wait_for_function("prefs.background==='custom'")
 assert t.evaluate('selected')==0
 print('PASS wallpaper off/on without file picker')
