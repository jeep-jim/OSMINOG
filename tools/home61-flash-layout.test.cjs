'use strict';
// Real Chromium layout of the packaged Android HTML/CSS/JS, with an offline
// native bridge and synthetic history. No account, files or RTC session is used.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process'),{pathToFileURL}=require('node:url');
const root=path.resolve(__dirname,'..'),assets=path.join(root,'desktop/home-android/app/src/main/assets/flash');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');

function nativeFixture(options){
  const history={send:[{transferId:'1'.repeat(32),fileCount:2,totalBytes:1200}],receive:[{transferId:'2'.repeat(32),fileCount:3,totalBytes:2400,folderName:'Папка для продолжения передачи'}]};
  let completed=[{transferId:'3'.repeat(32),fileCount:1,totalBytes:3145728,folderName:'Полученные-фотографии-и-документы-с-длинным-названием-без-пробелов'}];
  const contacts=[{accountId:42,deviceId:'4'.repeat(32),name:'Собеседник с длинным именем',deviceName:'TECNO KL4',avatar:null}],calls=[];
  globalThis.FlashLayoutFixture={calls,options};
  globalThis.RTCPeerConnection=class {constructor(){throw Error('RTC is unavailable in this offline layout fixture');}};
  globalThis.MouseFlashBridge={post(raw){
    const {id,action,payload}=JSON.parse(raw);calls.push({action,payload});
    let value;
    switch(action){
      case 'config':value={nativeScanner:true,surface:'files',panel:true,theme:options.theme,locale:'ru',receivedFolder:true,connectionRequests:{version:1},
        account:{accountId:7},device:{deviceId:'a'.repeat(32),name:'Synthetic layout fixture',publicKey:'cHVibGlj'},
        broker:'https://offline.mouse.invalid',stunServers:[],freeLimitBytes:100000000000,blockBytes:1048576};break;
      case 'list-resumable':value=history;break;
      case 'list-completed':value=completed;break;
      case 'list-contacts':value=contacts;break;
      case 'account-presence':case 'open-received-folder':value={ok:true};break;
      case 'account-incoming':value={invitations:[]};break;
      case 'account-requests':value={incoming:[],outgoing:[],policy:{codeOnlyUntil:0,declinedTargetCount:0}};break;
      case 'forget-transfer':
        for(const role of ['send','receive'])history[role]=history[role].filter(item=>item.transferId!==payload.transferId);
        completed=completed.filter(item=>item.transferId!==payload.transferId);value={ok:true};break;
      default:queueMicrotask(()=>MouseFlashReply(id,null,'Unexpected layout-fixture operation: '+action));return;
    }
    queueMicrotask(()=>MouseFlashReply(id,value,null));
  }};
}

async function observeLayout(){
  const {calls,options}=FlashLayoutFixture,issues=[],rows=[],modes=[],overflow=[];
  const $=id=>document.getElementById(id),tick=()=>new Promise(resolve=>setTimeout(resolve,0));
  const check=(ok,code)=>{if(!ok)issues.push(code);};
  const overlaps=(a,b)=>Math.min(a.right,b.right)-Math.max(a.left,b.left)>.5&&Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>.5;
  const within=(inner,outer)=>inner.left>=outer.left-.5&&inner.right<=outer.right+.5;
  const emit=extra=>parent.postMessage({kind:'mouse-flash-layout',report:{...options,viewport:innerWidth,issues,rows,modes,overflow,...extra}},'*');
  try{
    for(let i=0;i<100&&($('resumable-list').children.length!==3||$('id-connection').hidden||$('id-recent').hidden);i++)await new Promise(resolve=>setTimeout(resolve,10));
    check($('resumable-list').children.length===3,'fixture-history-missing');
    check(!$('id-connection').hidden&&!$('id-recipient').disabled,'fixture-id-unavailable');
    check($('error').hidden,'renderer-error');
    check(innerWidth===options.width,'wrong-viewport');
    // Text-only magnification: snapshot first so inherited fonts are not scaled
    // repeatedly. This is a CSS geometry probe, not an Android textZoom claim.
    const fonts=[...document.querySelectorAll('html,body,body *')].map(node=>[node,parseFloat(getComputedStyle(node).fontSize)]);
    for(const[node,size]of fonts)if(Number.isFinite(size))node.style.fontSize=size*options.fontScale+'px';
    await tick();
    for(const[rowIndex,li]of [...$('resumable-list').children].entries()){
      const entry=li.querySelector('.resume-entry'),label=entry.querySelector('span'),word=label.firstChild;
      const range=document.createRange();range.setStart(word,0);range.setEnd(word,word.textContent.indexOf(' '));
      const wordLines=new Set([...range.getClientRects()].filter(r=>r.width>.1).map(r=>Math.round(r.y))).size;
      li.querySelector('.more')?.click();await tick();
      const box=li.getBoundingClientRect(),text=entry.getBoundingClientRect(),buttons=[...li.querySelectorAll('button:not(.resume-entry)')];
      rows.push({entryWidth:text.width,rowWidth:box.width,wordLines,actions:buttons.length});
      check(text.width>=box.width*.75,'transfer-text-squeezed:'+rowIndex);
      check(wordLines===1,'transfer-word-split:'+rowIndex);
      for(const button of buttons){check(within(button.getBoundingClientRect(),box),'transfer-action-overflow:'+rowIndex);check(!overlaps(text,button.getBoundingClientRect()),'transfer-action-overlaps-text:'+rowIndex);}
      for(let i=0;i<buttons.length;i++)for(let j=i+1;j<buttons.length;j++)check(!overlaps(buttons[i].getBoundingClientRect(),buttons[j].getBoundingClientRect()),'transfer-actions-overlap:'+rowIndex);
    }
    if($('camera') && !$('receive-mode').offsetWidth){
      const pick=$('choose-source'),scan=$('camera'),qr=$('qr-mode');
      check(getComputedStyle(pick).flexDirection==='row','picker-direction');
      check($('id-recent-list').querySelector('small')?.textContent==='TECNO KL4','device-name');
      for(const id of ['send-panel','id-connection','resumable-panel']){
        check(getComputedStyle($(id)).backgroundColor==='rgba(0, 0, 0, 0)','card-fill:'+id);
      }
      for(const selector of ['.id-recent-peer','.id-remove','.resume-entry','.more']){
        check(getComputedStyle(document.querySelector(selector)).backgroundColor==='rgba(0, 0, 0, 0)','button-fill:'+selector);
      }
      for(const [action,label] of [[qr,'QR'],[$('by-link'),'Ссылка'],[scan,'Сканер']]){
        check(action.textContent===label&&!!action.querySelector('svg'),'icon:'+label);
      }
      check(getComputedStyle(pick).borderStyle==='dashed','missing-dashed-picker');
      check(!$('id-recipient').offsetWidth&&!$('send-mode').offsetWidth,'legacy-form-visible');
      for(const button of [pick,scan,qr,$('by-link')]){
        const rect=button.getBoundingClientRect();
        check(rect.width>0&&within(rect,{left:0,right:innerWidth}),'action-width:'+button.id);
        check(button.scrollWidth<=button.clientWidth+1,'text-overflow:'+button.id);
      }
      check(!overlaps(scan.getBoundingClientRect(),qr.getBoundingClientRect()),'scanner-overlaps-qr');
    }else for(const mode of ['send','receive']){
      $(mode+'-mode').click();await tick();
      check($(mode+'-mode').getAttribute('aria-pressed')==='true','mode-not-selected:'+mode);
      const input=$('id-recipient'),nav=document.querySelector('.modes');
      scrollTo(0,input.getBoundingClientRect().top+scrollY-nav.offsetHeight/2);await tick();
      const a=input.getBoundingClientRect(),b=nav.getBoundingClientRect(),button=$('id-send').getBoundingClientRect();
      modes.push({mode,inputTop:a.top,inputWidth:a.width,navBottom:b.bottom,overlap:overlaps(a,b)});
      check(!overlaps(a,b),'mode-overlaps-id:'+mode);
      check(!overlaps(a,button),'id-action-overlaps-input:'+mode);
      check(within(a,{left:0,right:innerWidth})&&within(button,{left:0,right:innerWidth}),'id-overflow:'+mode);
    }
    check(document.documentElement.scrollWidth<=innerWidth+1,'page-horizontal-overflow');
    if(document.documentElement.scrollWidth>innerWidth+1){
      for(const element of document.querySelectorAll('html,body,body *')){
        const rect=element.getBoundingClientRect(),style=getComputedStyle(element);
        if(rect.width<=0||rect.height<=0||style.display==='none'||style.visibility==='hidden'||
            !(rect.left<-.5||rect.right>innerWidth+.5))continue;
        overflow.push({selector:element.tagName.toLowerCase()+(element.id?'#'+element.id:'')+
          (typeof element.className==='string'&&element.className.trim()?'.'+element.className.trim().split(/\s+/).join('.'):''),
          bounds:[rect.left,rect.right,rect.width],scrollWidth:element.scrollWidth,clientWidth:element.clientWidth,
          text:(element.textContent||'').replace(/\s+/g,' ').trim().slice(0,80)});
        if(overflow.length===30)break;
      }
    }
    // Exercise the real row handlers after checking their hit targets. The
    // synthetic bridge records actions; it cannot open or delete real files.
    const folder=$('resumable-list').querySelector('[data-action="open-folder"]');
    if(!folder.offsetWidth)folder.closest('li').querySelector('.more')?.click();await tick();
    folder.scrollIntoView({block:'center'});await tick();
    const box=folder.getBoundingClientRect(),hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
    check(hit===folder||folder.contains(hit),'folder-hit-target-obscured');folder.click();await tick();await tick();
    check(calls.some(c=>c.action==='open-received-folder'&&c.payload.transferId==='3'.repeat(32)),'folder-action-lost');
    const remove=$('resumable-list').children[1].querySelector('.remove-entry');if(!remove.offsetWidth)remove.closest('li').querySelector('.more')?.click();await tick();remove.scrollIntoView({block:'center'});await tick();
    const rb=remove.getBoundingClientRect(),rh=document.elementFromPoint(rb.x+rb.width/2,rb.y+rb.height/2);
    check(rh===remove||remove.contains(rh),'remove-hit-target-obscured');remove.click();await tick();await tick();
    check(calls.some(c=>c.action==='forget-transfer'&&c.payload.transferId==='2'.repeat(32)&&c.payload.role==='receive'),'remove-action-lost');
    check($('resumable-list').children.length===2,'history-did-not-refresh');
    const allowed=new Set(['qr-history','config','list-resumable','list-completed','list-contacts','account-presence','account-incoming','account-requests','open-received-folder','forget-transfer']);
    check(calls.every(c=>allowed.has(c.action)),'unexpected-native-operation');
    emit({passed:issues.length===0});
  }catch(error){issues.push('fixture-exception:'+error.message);emit({passed:false});}
}

function browserBinary(){
  const candidates=process.env.MOUSE_FLASH_CHROMIUM?[process.env.MOUSE_FLASH_CHROMIUM]:['google-chrome','chromium','chromium-browser'];
  for(const candidate of candidates){const result=spawnSync(candidate,['--version'],{encoding:'utf8',timeout:5000});if(!result.error&&result.status===0)return{path:candidate,version:result.stdout.trim()};}
  throw Error('A real Chromium/Chrome binary is required. Set MOUSE_FLASH_CHROMIUM; this renderer gate must not be skipped.');
}

function render(browser,options,mobile){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-flash-layout-'));
  try{
    for(const name of fs.readdirSync(assets))fs.copyFileSync(path.join(assets,name),path.join(dir,name));
    if(mobile){fs.writeFileSync(path.join(dir,'mobile.css'),mobile);for(const n of ['index.html','flash.js','connection-ui.css'])fs.copyFileSync(path.join(__dirname,'testfixtures/home61-flash-layout',n),path.join(dir,n));}
    const index=fs.readFileSync(path.join(dir,'index.html'),'utf8'),needle='<script src="native.js"></script>';
    assert.equal(index.split(needle).length,2,'The fixture must execute the actual packaged renderer');
    fs.writeFileSync(path.join(dir,'index.html'),index.replace(needle,'<script src="fixture-native.js"></script>\n  '+needle).replace('</body>','<script src="fixture-layout.js"></script></body>'));
    fs.writeFileSync(path.join(dir,'fixture-native.js'),'('+nativeFixture.toString()+')('+JSON.stringify(options)+');');
    fs.writeFileSync(path.join(dir,'fixture-layout.js'),'('+observeLayout.toString()+')();');
    // An iframe gives Chrome a genuine narrow layout viewport even where the
    // desktop window manager enforces a wider minimum top-level window.
    fs.writeFileSync(path.join(dir,'fixture.html'),'<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0}iframe{border:0;width:'+options.width+'px;height:'+options.height+'px}</style></head><body><iframe src="index.html"></iframe><script>addEventListener("message",event=>{if(event.source!==document.querySelector("iframe").contentWindow||event.data?.kind!=="mouse-flash-layout")return;document.documentElement.dataset.flashLayoutProof=btoa(unescape(encodeURIComponent(JSON.stringify(event.data.report))));});</script></body></html>');
    const result=spawnSync(browser.path,['--headless','--no-sandbox','--disable-gpu','--disable-background-networking','--disable-component-update','--no-first-run','--no-default-browser-check','--disable-dev-shm-usage','--user-data-dir='+path.join(dir,'browser-profile'),'--window-size=800,900','--virtual-time-budget=5000','--dump-dom',pathToFileURL(path.join(dir,'fixture.html')).href],{encoding:'utf8',timeout:20000,maxBuffer:2*1024*1024});
    assert.ifError(result.error);assert.equal(result.status,0,'Headless renderer exited: '+result.stderr.slice(-1000));
    const encoded=result.stdout.match(/data-flash-layout-proof="([A-Za-z0-9+/=]+)"/);
    assert.ok(encoded,'The actual packaged page did not produce layout evidence: '+result.stderr.slice(-1000));
    return JSON.parse(Buffer.from(encoded[1],'base64').toString('utf8'));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
}

test('Android Flash stays readable and operable at phone widths and enlarged text',async t=>{
  const browser=browserBinary(),records=[];
  const evidence={schema:'mouse61-flash-layout/v1',browser:browser.version,mobileSHA256:sha(fs.readFileSync(path.join(assets,'mobile.css'))),baselineReproduced:null,cases:records,androidWebViewExecuted:false,physicalPhoneVerified:false};
  const save=()=>{if(process.env.MOUSE_FLASH_LAYOUT_EVIDENCE)fs.writeFileSync(process.env.MOUSE_FLASH_LAYOUT_EVIDENCE,JSON.stringify(evidence,null,2)+'\n');};
  const baseline=fs.readFileSync(path.join(__dirname,'testfixtures/home61-flash-layout/mobile60.css'));
  assert.equal(crypto.createHash('sha1').update(Buffer.from('blob '+baseline.length+'\0')).update(baseline).digest('hex'),'d4731f3ab00c27263dcd57d0d3265cb3921f09f2','Baseline is the exact accepted60 stylesheet, not a fabricated failure');
  const old=render(browser,{width:320,height:640,fontScale:1,theme:'light'},baseline);
  evidence.baselineReproduced=old;save();
  assert.ok(old.issues.some(x=>x.startsWith('mode-overlaps-id:')),'Regression probe did not detect the original overlapping tabs');
  assert.ok(old.issues.some(x=>x.startsWith('transfer-word-split:')),'Regression probe did not detect the original one-character transfer status');
  for(const theme of ['light','dark'])for(const [width,height,fontScale]of [[320,640,1],[360,640,1.5],[412,640,2],[360,360,2]]){
    await t.test(`${theme}: ${width}x${height}, text ${fontScale}x`,()=>{
      const result=render(browser,{width,height,fontScale,theme});records.push(result);save();
      assert.equal(result.passed,true,JSON.stringify(result));
    });
  }
  console.log(JSON.stringify({schema:evidence.schema,browser:evidence.browser,baselineReproduced:old.issues,cases:records.length,allPassed:records.length===8&&records.every(r=>r.passed)}));
});
