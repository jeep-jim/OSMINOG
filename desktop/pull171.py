from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as p:
 b=p.chromium.launch()
 for k,os in [(1,'win32'),(2,'linux')]:
  s=Path('mouse-page-preload.cjs').read_text()
  s=s[s.index('// Trackpad pull'):s.index('installMousePullRefresh();')+len('installMousePullRefresh();')]
  pg=b.new_page()
  pg.add_init_script("(()=>{const process={platform:'"+os+"'};"+s+"})();")
  loads=[]
  def serve(route):
   loads.append(1)
   route.fulfill(content_type='text/html',body='<body style="height:4000px">test<div style="width:200px;height:150px;overflow:auto"><p style="height:600px">nested</p></div></body>')
  pg.route('https://example.test/',serve)
  pg.goto('https://example.test/')
  for x,y,n,d in [(90,85,10,-18),(400,220,4,-18),(400,220,8,-100),(400,220,10,-18)]:
   pg.mouse.move(x,y)
   for i in range(n):
    pg.mouse.wheel(0,d)
    pg.wait_for_timeout(19)
   pg.wait_for_timeout(480)
   print(os,x,n,d,len(loads))
   assert len(loads)==(2 if x==400 and n==10 else 1)
  pg.close()
 b.close()
