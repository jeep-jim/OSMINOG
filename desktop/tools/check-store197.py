from playwright.sync_api import sync_playwright
from pathlib import Path
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox'])
 p=b.new_page()
 p.on('pageerror',lambda e: print('ERROR',e))
 p.set_content('<body class="settings-overlay-open"><div id="settings-dialog"><select id="settings-language"></select></div><b id="heading">Настройки</b></body>')
 for f in ['mouse/languages.js','mouse/i18n.js','mouse/overlays.js']:p.add_script_tag(path=f)
 result=p.evaluate("""async()=>{
 const picker=document.querySelector('select'),bad=[],blocked=[];
 for(const [code,label] of MouseLanguages.languages)picker.add(new Option(label,code));
 picker.onchange=()=>{document.documentElement.lang=picker.value;MouseLocale.apply(picker.value)};
 const o=createMouseOverlays({N:{platform:'darwin',overlay:async x=>blocked.push(x.blocked)},restore(){},error:console.error,preservePages:async()=>{}});
 for(const [code] of MouseLanguages.languages){
 await o.choose(picker);
 const row=document.querySelector('bdi[lang="'+code+'"]');
 const d=document.querySelector('dialog'),closed=new Promise(resolve=>d.addEventListener('close',resolve,{once:true}));
 row.parentNode.click();await closed;
 if(document.documentElement.lang!==code||heading.textContent!==MouseLocale.label('Настройки',{locale:code}))bad.push(code);
 }
 return [picker.length,bad,blocked.includes(true)];
}""")
 print(result);assert result==[72,[],False]
 p=b.new_page()
 p.on('pageerror',lambda e: print('ERROR',e))
 p.set_content('<html lang="ru" data-platform="darwin"><body style="font:14px Arial;background:#24334c;color:white"><div id="mouse-extensions-dialog" data-store-page="true"><div id="nav"></div><div id="body"></div></div></body></html>')
 p.add_style_tag(path='mouse/extensions.css')
 s=Path('mouse/extensions.js').read_text()
 a=s.index("  const wallet=btn('🧀 0'")
 z=s.index("  }else N.catalog?.",a)
 p.add_script_tag(content="""const nav=document.querySelector('#nav'),body=document.querySelector('#body'),dev=false,page='store',N={catalog:async()=>({})},goDev=()=>{},drawStore=()=>{},privateMode=()=>false,tr=(r,e)=>r;
 """+''.join(i+'\n' for i in s.splitlines() if i.startswith((' const el=',' const btn=')))+s[a:z]+'}')
 p.wait_for_selector('.ms-login',timeout=2000)
 for w in [920,680,360]:
  p.set_viewport_size({'width':w,'height':750})
  fields=p.locator('.ms-login input').all()
  assert fields[0].bounding_box()['width']==fields[1].bounding_box()['width']
  assert (p.locator('.ms-pitch').bounding_box()['x']>fields[0].bounding_box()['x']+fields[0].bounding_box()['width'])==(w==920)
  assert p.evaluate('document.documentElement.scrollWidth')<=w
  print(w,p.evaluate("""()=>[...document.querySelectorAll('.ms-login input,.ms-pitch')].map(e=>[e.offsetLeft,e.offsetWidth,e.offsetTop]).concat(document.documentElement.scrollWidth)"""))
 p.locator('.ms-pitch button').click(timeout=1500)
 assert p.locator('.ms-guide').is_visible()
 p=b.new_page(viewport={'width':960,'height':750})
 p.set_content('<html lang="ru"><body id="stage"><div class="home-page"><div class="home-favorites"></div></div></body></html>')
 p.add_style_tag(path='mouse/start.css')
 for name in ['start-icons','recommendations']:p.add_script_tag(path='mouse/'+name+'.js')
 p.add_script_tag(content="""const root=document.querySelector('.home-page'),N={},locale=()=>'ru',tr=(a,b)=>a,privateMode=()=>false,removeLabel=()=>'Удалить',extensionName=x=>x.name,badge=()=>document.createElement('span'),busy=false;
 let entries=['Плеер','Google Translate'].map((name,id)=>({name,id,enabled:true,actionPopup:true})),actions=[];
 async function run(op,args){actions.push([op,args.id]);entries=entries.filter(x=>x.id!==args.id);paintDaily(root)}
 """+''.join(i+'\n' for i in s.splitlines() if i.startswith((' const el=',' const btn=')))+s[s.index(' function paintDaily'):s.index(' globalThis.paintMouseDaily')]+"""
 const rec=createMouseRecommendations({N,tr,locale,make:el,button:(text,fn,cls)=>{let b=btn(text,fn);b.className=cls;return b}});
 rec.paint(root,{}, {enabled:true,tiles:Object.keys(MouseStartIcons.directory).map(h=>({id:'direct_'+h,label:h,url:'https://'+h+'/',category:'Search',icon:'',partner:false}))});
 paintDaily(root);""")
 assert p.locator('.recommendation-logo img').count()==61
 assert p.evaluate("async()=>{const imgs=[...document.querySelectorAll('.recommendation-logo img')];await Promise.all(imgs.map(i=>i.decode()));return imgs.every(i=>i.naturalWidth>0)}")
 assert p.locator('.recommendation-open').first.evaluate("e=>getComputedStyle(e).backgroundColor")=='rgba(0, 0, 0, 0)'
 p.locator('.daily-extension').first.hover(timeout=3000)
 for _ in range(2):p.locator('.daily-remove').first.click(timeout=3000)
 assert p.evaluate("actions")==[['remove',0]]
 assert p.locator('.daily-extension strong').all_text_contents()==['Google Translate']
 print('61 decoded PNG icons, transparent cards, isolated extension removal')
 b.close()
