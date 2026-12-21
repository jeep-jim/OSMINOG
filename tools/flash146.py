from playwright.sync_api import sync_playwright
from pathlib import Path
import time
fixture="""index=>{
 window.RTCPeerConnection=class extends RTCPeerConnection{constructor(...args){super(...args);window.pc=this}};
 const broker='https://example.org', device={deviceId:(index?'a':'b').repeat(32),name:'Mac Test',publicKey:'YQ=='};
 const data=new TextEncoder().encode('Mouse test'),id='c'.repeat(32);
 const manifest={v:1,transferId:'d'.repeat(32),files:[{id,path:'test.txt',size:data.length}],directories:[],totalBytes:data.length};
 window.MouseFlashNative={async call(action,p){
 const T=MouseFlashTransfer;
 switch(action){
 case 'qr-camera':window.usedScanner=true;return {text:window.scanned};
 case 'config':return {nativeScanner:index===1,device,broker,surface:'files',platform:'darwin',panel:true,blockBytes:T.constants.BLOCK_BYTES,stunServers:[],freeLimitBytes:100000000000,connectionRequests:{version:1},receivedFolder:true};
 case 'list-completed':return [{transferId:'e'.repeat(32),fileCount:1,totalBytes:10}];
 case 'list-resumable':return {};
 case 'qr-history':return p.deviceId?[p]:[];
 case 'share-qr':window.shared=p.png;return {};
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
 if(index===1){
   const native=window.MouseFlashNative;
   window.MouseFlashBridge={async post(raw){
     const {id,action,payload}=JSON.parse(raw);
     try{
       if(action==='write-block')payload.data=Uint8Array.from(atob(payload.data.replace(/-/g,'+').replace(/_/g,'/')),x=>x.charCodeAt(0));
       const result=await native.call(action,payload);
       if(action==='read-block')result.data=btoa(String.fromCharCode(...result.data)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
       MouseFlashReply(id,result,null)
     }catch(e){MouseFlashReply(id,null,e.message)}
   }};
 }
}"""
with sync_playwright() as pw:
 b=pw.chromium.launch(channel='chrome',args=['--allow-loopback-in-peer-connection','--disable-features=WebRtcHideLocalIpsWithMdns'])
 for reverse in (False,True):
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
    if i:p.set_viewport_size({'width':320 if reverse else 390,'height':780})
    p.goto(Path('desktop/home-android/app/src/main/assets/flash/index.html' if i else 'desktop/mouse/flash/index.html').resolve().as_uri())
    if i:assert p.evaluate("()=>document.documentElement.scrollWidth<=innerWidth")
    p.wait_for_selector('.more')
    assert p.inner_text('#local-device')=='Mac Test' and not p.is_visible('#choose-folder')
    p.click('.more')
    assert p.is_visible('.actions button[data-action=delete]')
    p.click('#resumable-title')
    assert not p.is_visible('.more')
    assert not p.is_visible('#receive-mode')
    assert p.is_visible('#camera') and p.is_visible('#qr-mode')
    assert p.locator('#choose-source').evaluate('e=>getComputedStyle(e).borderStyle')=='dashed'
   a,c=pages
   if not reverse:a.click('#choose-source')
   a.click('#qr-mode')
   a.wait_for_selector('#qr-image')
   a.wait_for_timeout(300)
   a.click('#id-code-copy')
   assert a.evaluate("()=>window.shared?.startsWith('iVBOR')")
   print('QR_SIZE',a.locator('#qr-image').bounding_box())
   img=a.locator('#qr-image').screenshot()
   code=a.evaluate("""()=>{const e=document.querySelector('#qr-image');return jsQR(e.getContext('2d').getImageData(0,0,e.width,e.height).data,e.width,e.height).data}""")
   c.evaluate("code=>{window.scanned=code}",code)
   c.click('#camera')
   assert c.evaluate("()=>window.usedScanner===true")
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
   receive.wait_for_selector('#peer-history .flash-avatar')
   assert receive.inner_text('#peer-history .flash-avatar')=='M'
   print('FLASH_SIMPLE_QR_PASS',reverse)
  except Exception:
   for page in pages:
    print(page.evaluate("()=>[window.pc?.connectionState,window.pc?.iceConnectionState,window.pc?.signalingState]"),[len(q) for q in queues])
    print(page.evaluate("()=>['error','connection-status','session-status','qr-hint'].map(k=>document.getElementById(k).textContent)"))
   raise
  finally:ctx.close()
 b.close()
