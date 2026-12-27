import glob,subprocess as sp,time,re,xml.etree.ElementTree as ET
def adb(*a):return sp.check_output(['adb',*map(str,a)],text=True)
print(adb('install',glob.glob('apk/*.apk')[0]))
print(adb('shell','monkey','-p','black.mouse.home.debug','-c','android.intent.category.LAUNCHER',1))
def see(names,tap=True):
 for n in range(16):
  time.sleep(2)
  try:
   sp.run(['adb','wait-for-device'],timeout=40,check=True)
   adb('shell','uiautomator','dump','/sdcard/dump.xml')
  except (sp.CalledProcessError,sp.TimeoutExpired):
   time.sleep(4);continue
  try: nodes=ET.fromstring(adb('shell','cat','/sdcard/dump.xml'))
  except ET.ParseError:continue
  labels=[]
  for e in nodes.iter():
   title=e.get('text') or e.get('content-desc')
   if title:labels.append(title)
   if title in names:
    x,y,r,b=map(int,re.findall(r'\d+',e.get('bounds')))
    if tap:adb('shell','input','tap',(x+r)//2,(y+b)//2)
    print('PASS',title);return
  print(labels[-20:])
 raise AssertionError(names)
see(['Continue without an account','Продолжить без аккаунта'])
time.sleep(12)
see(['Mouse Store'])
see(['Web app address','Адрес веб-приложения','Open the website to install','Открыть сайт для установки'],False)
