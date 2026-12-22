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
 case 'config':return {device,broker,surface:'files',platform:'darwin',panel:true,blockBytes:T.constants.BLOCK_BYTES,stunServers:[],freeLimitBytes:100000000000,connectionRequests:{version:1},receivedFolder:true};
 case 'list-completed':return [{transferId:'e'.repeat(32),fileCount:1,totalBytes:10}];
 case 'list-resumable':return {};
 case 'qr-history':return p.deviceId?[p]:[];
 case 'dismiss-panel':window.dismissed=true;return {};
 case 'copy-invite':window.copied=p.text;return {};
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
    p.goto(Path('desktop/mouse/flash/index.html').resolve().as_uri())
    p.wait_for_selector('.more')
    assert p.inner_text('#local-device')=='Mac Test' and not p.is_visible('#choose-folder')
    p.click('.more')
    assert p.is_visible('.actions button[data-action=delete]')
    p.click('#resumable-title')
    assert not p.is_visible('.more')
    assert not p.is_visible('#receive-mode')
    assert not p.is_visible('#camera') and p.is_visible('#qr-mode')
    assert p.locator('#choose-source').evaluate('e=>getComputedStyle(e).borderStyle')=='dashed'
    assert not p.is_visible('#id-connection')
   a,c=pages
   if not reverse:
    a.click('#choose-source')
    assert a.is_visible('#share-link') and a.is_visible('#id-account-required')
    assert '1 файл ·' in a.inner_text('#source-total')

   a.click('#qr-mode' if reverse else '#share-link')
   a.wait_for_selector('#qr-image')
   a.wait_for_timeout(300)
   a.click('#id-code-copy')
   assert a.evaluate("()=>window.shared?.startsWith('iVBOR')")
   print('QR_SIZE',a.locator('#qr-image').bounding_box())
   img=a.locator('#qr-image').screenshot()
   a.click('#share-link')
   c.click('#by-link')
   c.fill('#link-entry',a.evaluate('window.copied'))
   c.click('#redeem button')
   send,receive=(c,a) if reverse else (a,c)
   send.wait_for_selector('#approve-host',timeout=35000)
   receive.wait_for_selector('#peer-panel')
   assert send.inner_text('#sas')==receive.inner_text('#sas')
   send.check('#confirm-code')
   send.click('#approve-host')
   receive.wait_for_selector('#incoming-panel')
   receive.check('#confirm-code')
   receive.click('#approve-receiver')
   receive.wait_for_selector('#finished')
   assert receive.evaluate('window.received')=='Mouse test'
   assert not receive.is_visible('#connection-panel')
   send.wait_for_selector('#finished')
   send.click('#dismiss')
   send.wait_for_function('window.dismissed===true')
   receive.click('#again')
   receive.wait_for_selector('#peer-history .flash-avatar')
   assert receive.inner_text('#peer-history .flash-avatar')=='M'
   print('FLASH_SIMPLE_QR_PASS',reverse)
  except Exception:
   for page in pages:
    print(page.evaluate("()=>[window.pc?.connectionState,window.pc?.iceConnectionState,window.pc?.signalingState]"),[len(q) for q in queues])
    print(page.evaluate("()=>['error','connection-status','session-status','qr-hint'].map(k=>document.getElementById(k).textContent)"))
   raise
  finally:ctx.close()
 p=b.new_page(viewport={'width':330,'height':740})
 p.set_default_timeout(7000)
 p.add_init_script('('+fixture+')'+'(0);'+"""
 const base=window.MouseFlashNative.call;
 const contact={accountId:104,deviceId:'a'.repeat(32),name:'Mouse',deviceName:'TECNO KL4',avatar:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='};
 window.MouseFlashNative.call=async(action,payload)=>{
  if(action==='config')return {...await base(action,payload),account:{accountId:2}};
  if(action==='list-contacts')return [contact];
  if(action==='account-devices'){window.lookup=payload.accountId;return {devices:[contact,{...contact,deviceId:'b'.repeat(32)}]}}
  return base(action,payload)
 };
 """)
 p.goto(Path('desktop/mouse/flash/index.html').resolve().as_uri())
 p.wait_for_selector('#id-recent-list img.flash-avatar')
 p.wait_for_function("document.querySelector('#id-recent-list img').naturalWidth>0")
 assert p.inner_text('#id-recent-list small')=='TECNO KL4'
 assert p.inner_text('#qr-mode')=='QR' and p.inner_text('#by-link')=='Ссылка'
 assert p.locator('.modes button:visible svg').count()==2
 assert p.locator('#choose-source').evaluate("e=>getComputedStyle(e).flexDirection==='row' && e.offsetHeight<70")
 assert p.locator('#id-recent-list .id-remove').evaluate("e=>getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)'")
 p.click('#choose-source')
 p.fill('#id-recipient','104')
 p.click('#id-send')
 p.wait_for_selector('#id-devices .id-device')
 assert p.evaluate('window.lookup')==104 and p.locator('.id-device').count()==2
 assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
 print('FLASH_ID_SEARCH_AND_AVATAR_PASS')
 b.close()
