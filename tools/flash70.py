from playwright.sync_api import sync_playwright
from pathlib import Path
import subprocess,os,base64
jar=os.environ['ZXING']
def zx(value):
 return subprocess.run(['java','-cp',jar+':tools','Qr70'],input=value,stdout=subprocess.PIPE,check=True).stdout.decode()
fixture="""index=>{
 window.RTCPeerConnection=class extends RTCPeerConnection{constructor(...args){super(...args);window.pc=this}};
 const broker='https://example.org', device={deviceId:(index?'a':'b').repeat(32),name:'Mac Test',publicKey:'YQ=='};
 const data=new TextEncoder().encode('Mouse test'),id='c'.repeat(32);
 const manifest={v:1,transferId:'d'.repeat(32),files:[{id,path:'test.txt',size:data.length}],directories:[],totalBytes:data.length};
 const stub=window.MouseFlashNative={async call(action,p){
 const T=MouseFlashTransfer;
 switch(action){
 case 'qr-grid':{const bits=await encode70(p.text);return {bits,width:Math.sqrt(bits.length)}}
 case 'qr-camera':case 'qr-photo':return {text:await decode70()};
 case 'config':return {nativeScanner:index===1,device,broker,surface:'files',platform:'darwin',panel:true,blockBytes:T.constants.BLOCK_BYTES,stunServers:[],freeLimitBytes:100000000000,connectionRequests:{version:1},receivedFolder:true};
 case 'list-completed':return [{transferId:'e'.repeat(32),fileCount:1,totalBytes:10}];
 case 'list-resumable':return {};
 case 'signal':
 if(p.operation==='create')return {signalId:'1',broker,roomId:MouseFlashCrypto.randomId(16),joinToken:MouseFlashCrypto.randomId(32),expiresAt:Date.now()+600000};
 if(p.operation==='join')return {signalId:'2'};
 return relay(index,p);
 case 'identity-sign':return {signature:'stub'};
 case 'identity-verify':return {ok:true,deviceId:p.identity.deviceId};
 case 'choose-source':return {sourceId:'s',manifest,manifestHash:await T.hashManifest(manifest)};
 case 'choose-destination':return {receiveId:'r',offsets:[{id,offset:0}],folderName:'Test'};
 case 'read-block':case 'source-hash':return {data,sha256:await T.sha256(data),size:data.length};
 case 'write-block':window.received=new TextDecoder().decode(p.data);return {id,offset:p.data.length};
 case 'complete-file':return {ok:true,id};
 default:return [];
 }
 }};
 if(index)window.MouseFlashBridge={async post(raw){
   const {id,action,payload}=JSON.parse(raw);
   if(action==='write-block')payload.data=Uint8Array.from(atob(payload.data.replaceAll('-','+').replaceAll('_','/')),x=>x.charCodeAt(0));
   const r=await stub.call(action,payload);
   if(action==='read-block')r.data=btoa(String.fromCharCode(...r.data)).replaceAll('+','-').replaceAll('/','_').split('=')[0];
   MouseFlashReply(id,r,null);
 }};
}"""
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome',args=['--allow-loopback-in-peer-connection','--disable-features=WebRtcHideLocalIpsWithMdns'])
 for maker,reverse in [(0,False),(0,True),(1,False),(1,True)]:
  queues=[[],[]]
  def relay(i,p):
   if p['operation']=='send':queues[1-i].append(p['envelope'])
   if p['operation']=='poll':return dict(cursor=len(queues[i]),messages=[dict(cursor=n+1,envelope=e) for n,e in enumerate(queues[i]) if n>=p['after']])
   return {}
  ctx=b.new_context(viewport={'width':414,'height':845})
  ctx.expose_function('relay',relay)
  pages=[]
  try:
   for i in range(2):
    p=ctx.new_page()
    pages.append(p)
    p.set_default_timeout(15000)
    p.on('pageerror',lambda e:print('JS',str(e)[:120]))
    p.add_init_script('('+fixture+')('+str(i)+')')
    if i==1:
     p.expose_function('encode70',lambda text:zx(text.encode()))
     p.expose_function('decode70',lambda:zx(img))
    p.goto(Path('desktop/home-android/app/src/main/assets/flash/index.html' if i else 'desktop/mouse/flash/index.html').resolve().as_uri())
    p.wait_for_selector('.more')
    assert p.inner_text('#local-device')=='Mac Test' and not p.is_visible('#choose-folder')
    p.click('.more')
    assert p.is_visible('.actions button[data-action=delete]')
    p.click('#resumable-title')
    assert not p.is_visible('.more')
    assert not p.is_visible('#receive-mode') and p.is_visible('#camera')
    assert p.locator('#choose-source').evaluate('el=>getComputedStyle(el).borderStyle')=='dashed'
   a,c=pages[maker],pages[1-maker]
   if not reverse:a.click('#choose-source')
   a.click('#qr-mode')
   a.wait_for_selector('#qr-image')
   a.wait_for_timeout(300)
   print('QR_SIZE',a.locator('#qr-image').bounding_box())
   img=a.locator('#qr-image').screenshot()
   if maker==0:c.click('#camera')
   else:c.set_input_files('#qr-file',dict(name='code.png',mimeType='image/png',buffer=img))

   send,receive=(c,a) if reverse else (a,c)
   send.wait_for_selector('#approve-host',timeout=35000)
   receive.wait_for_selector('#peer-panel')
   assert send.inner_text('#sas')==receive.inner_text('#sas')
   send.check('#confirm-code')
   send.click('#approve-host')
   receive.wait_for_selector('#incoming-panel')
   receive.check('#confirm-code')
   receive.click('#approve-receiver')
   receive.wait_for_selector('#connection-panel.complete')
   assert receive.evaluate('window.received')=='Mouse test'
   print('FLASH70_QR_PASS',maker,reverse)
  except Exception:
   for page in pages:
    print(page.evaluate("()=>[window.pc?.connectionState,window.pc?.iceConnectionState,window.pc?.signalingState]"),[len(q) for q in queues])
    print(page.evaluate("()=>['error','connection-status','session-status','qr-hint'].map(k=>document.getElementById(k).textContent)"))
   raise
  finally:ctx.close()
 b.close()
