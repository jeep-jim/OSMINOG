from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(headless=True)
 for os in ['darwin','win32','linux']:
  p=b.new_page()
  p.on('pageerror',lambda e: print(e))
  p.set_content('<html data-platform="'+os+'"><div class=toolbar><button id=room-tabs-button><span class=room-tabs-count></span></button></div><div id=workspace><div id=stage><div class=pane data-pane=p1 style="width:100%;height:600px"></div></div></div></html>')
  p.add_style_tag(path='desktop/mouse/room-tabs.css')
  for name in ['layout','room-tabs']:p.add_script_tag(path='desktop/mouse/'+name+'.js')
  p.evaluate("""()=>{window.moves=[];const tabs=[{id:'a'},{id:'b',internal:true}],model={ready:true,tree:{id:'p1'},active:'p1',slots:{p1:'a'},state:{desktopId:'d',tabs},desktopId:'d',pinnedPanes:{}};
  window.ui=MouseRoomTabs.create({N:{platform:document.documentElement.dataset.platform},model,L:MouseLayout,tabs:()=>tabs,favicon:()=>document.createElement('i'),openTab:()=>moves.push('opened'),placeTab:(...args)=>moves.push(args),layout:()=>{},status:console.error});return ui.open()}""")
  for mode in ['grid','list']:
   p.evaluate("mode=>ui.setView(mode)",mode)
   box=p.locator('.room-tab-open').bounding_box()
   p.mouse.move(box['x']+20,box['y']+10);p.mouse.down();p.mouse.move(300,310,steps=15);p.mouse.up()
   moves=p.evaluate('moves')
   assert moves==[['b','d',{'pane':'p1','before':'a'}]]*(1 if mode=='grid' else 2),(os,mode,moves)
   print(os,mode,moves)
   p.evaluate('ui.open()')
  p.close()
