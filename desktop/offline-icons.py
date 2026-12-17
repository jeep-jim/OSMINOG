from playwright.sync_api import sync_playwright
import json,subprocess
engines=json.loads(subprocess.check_output(['node','-p',"JSON.stringify(require('./mouse-search.cjs').ENGINES)"]))
with sync_playwright() as pw:
 b=pw.chromium.launch()
 for platform in ['darwin','win32']:
  for private in [False,True]:
   context=b.new_context(offline=True)
   page=context.new_page()
   page.set_default_timeout(3500)
   page.on('console',lambda m:print(m.text[:140]))
   page.set_content('<main></main>')
   for f in ['start-icons','start']:page.add_script_tag(path='mouse/'+f+'.js')
   page.evaluate("""async ([engines,platform,privateMode])=>{
    window.MouseIcons={watch:()=>{}};
    window.MouseSearchSuggestions={attach:()=>({dismiss(){}})};
    window.requests=[];let engine='brave';
    const N={platform,privateMode,onStart(){},onLibrary(){},async start(action,args){
     requests.push(action);
     if(action==='preferences')engine=args.searchEngine;
     return {search:{engine,engines,name:engine},preferences:{background:'default'},recent:[],bookmarks:{items:[],total:0}}
    }};
    const ui=createMouseStart({N,locale:()=>'ru',overlays:{show:d=>d.showModal()},status:console.log});
    ui.mount(document.querySelector('main'),'one',true);
   }""",[engines,platform,private])
   page.wait_for_selector('.home-search-engine img')
   page.evaluate("requests.length=0")
   page.locator('.home-search-engine').click()
   page.wait_for_selector('dialog [data-search-engine="brave"] img')
   assert page.evaluate("""()=>{const a=[...document.querySelectorAll('dialog [data-search-engine] img')];return a[9].src===document.querySelector(".home-search-engine img").src&&a.length===12&&new Set(a.map(x=>x.src)).size===12&&a.every(x=>x.src.startsWith('data:image/')&&x.complete&&x.naturalWidth>0)}""")
   assert not page.evaluate("requests.some(x=>['search-icon','get'].includes(x))")
   page.locator('dialog [data-search-engine="bing"]').click()
   page.wait_for_selector('.home-search-engine [data-provider="bing"] img')
   assert not page.evaluate("requests.includes('search-icon')")
   print(platform,private,'12 offline icons verified')
   context.close()
 b.close()
