'use strict';
// Additional installed-Mac65 scenarios, isolated from the retained notebook
// ledgers. Input is actual Quartz; generated data stays in the owned CI profile.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),{createHash}=require('node:crypto');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
module.exports=async function tools64({app,win,browser,extensions,config}){
 assert.equal(process.env.CI,'true');assert.equal(process.platform,'darwin');assert.equal(app.getVersion(),'6.0.65');assert.equal(app.isPackaged,true);
 assert.equal(path.resolve(app.getPath('userData')),path.resolve(process.env.MOUSE_TEST_PROFILE));assert.ok(process.argv.includes('--mouse-662-notebook-smoke'));
 const native=require('./mouse-native-menu.node'),{clipboard,dialog}=require('electron');
 const facts={schema:1,version:app.getVersion(),pid:process.pid,fixtureOnly:true,actualInstalled:true,physicalUserDeviceVerified:false,
  source:config.source,execution:config.execution,package:config.package,nativeInputs:[],keys:[],screenshots:[],passed:false};
 // Keep the complete native ledger inside the reader's existing 32 MiB bound;
 // repeated hit-target snapshots need compact JSON, with no observations removed.
 const save=()=>fs.writeFile(path.join(config.output,'tools64-controls.json'),JSON.stringify(facts)+'\n');
 const js=source=>win.webContents.executeJavaScript(source),until=async(check,label,ms=15000)=>{const end=Date.now()+ms;do{const value=await check();if(value)return value;await sleep(35);}while(Date.now()<end);throw Error('Tools64 timeout: '+label);};
 const inputProbe=require('./mouse-633-smoke-helpers.cjs').installInputProbe;
 const pageJS=(record,source)=>record.page.view.webContents.executeJavaScript(source);
 const click=async(selector,record)=>{
  if(!record){
   await js('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"nearest",inline:"nearest"});true');
   const helper=require('./mouse-645-account-smoke.cjs');
   return helper.postNativeClick({selector,win,nativeInput:native,js,until,ledger:facts.nativeInputs,settlePresentation:()=>helper.nativeClickPresentation({selector,win,browser,js})});
  }
  const page=record.page,wc=page.view.webContents;assert.equal(browser.tabs.get(record.id),page);assert.equal(wc.isDestroyed(),false);
  const execute=source=>pageJS(record,source);
  await execute('document.querySelector('+JSON.stringify(selector)+')?.scrollIntoView({block:"nearest",inline:"nearest"});true');
  const hit=await execute('('+require('./mouse-smoke-hit-target.cjs').nativeHitTarget.toString()+')(document.querySelector('+JSON.stringify(selector)+'))');assert.equal(hit.ready,true);
  const content=win.getContentBounds(),view=page.view.getBounds(),parent=page.clipView?.getBounds()||{x:0,y:0},zoom=wc.getZoomFactor();
  const point={x:content.x+view.x+parent.x+hit.x*zoom,y:content.y+view.y+parent.y+hit.y*zoom};
  assert.ok(point.x>=content.x&&point.y>=content.y&&point.x<content.x+content.width&&point.y<content.y+content.height);
  await execute('('+inputProbe.toString()+')();__mouse633Input.begin('+JSON.stringify(selector)+');');win.focus();wc.focus();
  const pointer=native.testPointer(point.x,point.y);assert.equal(pointer.postAccess,true);assert.equal(pointer.warpResult,0);const posted=native.testClick(point.x,point.y);assert.equal(posted,true);
  const events=await until(async()=>{const rows=await execute('__mouse633Input.read()');return rows.some(e=>e.type==='click'&&e.trusted&&e.matches)?rows:null;},'guest native click '+selector);
  const row={selector,pid:process.pid,source:'CGEvent',webContentsId:wc.id,point,posted,events};facts.nativeInputs.push(row);return row;
 };
 const key=async(name,selector)=>{
  await js('__mouse633Input.begin('+JSON.stringify(selector)+');');assert.equal(win.isFocused(),true);assert.equal(win.webContents.isFocused(),true);
  const nativeEvents=[],observe=(_event,input)=>nativeEvents.push({type:input.type,code:input.code,meta:input.meta,control:input.control,alt:input.alt,shift:input.shift});win.webContents.on('before-input-event',observe);
  try{
   const posted=native.testKey(name);assert.equal(posted,true);
   const observed=await until(async()=>{const events=await js('__mouse633Input.read()');
    if(name==='SELECT_ALL'){
     const selection=await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});return{focused:document.activeElement===e,start:e.selectionStart,end:e.selectionEnd,length:e.value.length}})()`);
     return nativeEvents.some(e=>e.type==='keyDown'&&e.code==='KeyA'&&e.meta&&!e.control&&!e.alt&&!e.shift)&&selection.focused&&selection.start===0&&selection.end===selection.length?{events,selection}:null;
    }
    return events.some(row=>row.trusted&&row.matches&&row.type===(name==='PASTE'?'input':'keydown'))?{events}:null;
   },'native key '+name);
   const row={selector,name,pid:process.pid,source:'CGEvent',posted,nativeEvents,...observed};facts.keys.push(row);return row;
  }finally{win.webContents.removeListener('before-input-event',observe);}
 };
 const paste=async(selector,text)=>{
  await click(selector);await key('SELECT_ALL',selector);await clipboard.writeText(text);const row=await key('PASTE',selector);
  await until(()=>js('document.querySelector('+JSON.stringify(selector)+').value==='+JSON.stringify(text)),'actual pasted value');row.textSha256=sha(Buffer.from(text));row.bytes=Buffer.byteLength(text);return row;
 };
 const capture=async(name,options={})=>{
  if(!name.endsWith('.png'))name+='.png';assert.match(name,/^[a-z0-9-]+\.png$/);const id=/^window:(\d+):/.exec(win.getMediaSourceId());assert.ok(id);
  const proof=require('./mouse-645-account-smoke.cjs').accountClickNativeState(win,native);assert.equal(proof.native.captureAlreadyAllowed,true);assert.equal(proof.native.pid,process.pid);assert.equal(proof.native.pointer.windowNumber,Number(id[1]));
  const bounds=win.getBounds(),contentBounds=win.getContentBounds(),shellZoom=win.webContents.getZoomFactor();
  const region=options.region;
  if(region){
   assert.deepEqual(Object.keys(region).sort(),['height','width','x','y']);assert.ok(Object.values(region).every(Number.isSafeInteger));
   assert.ok(region.width>0&&region.height>0&&region.x>=contentBounds.x&&region.y>=contentBounds.y&&region.x+region.width<=contentBounds.x+contentBounds.width&&region.y+region.height<=contentBounds.y+contentBounds.height,'Sampler capture stays inside the owned fixture window');
   const {screen}=require('electron'),display=screen.getPrimaryDisplay();assert.equal(screen.getDisplayMatching(bounds).id,display.id);
   assert.ok(region.x>=display.bounds.x&&region.y>=display.bounds.y&&region.x+region.width<=display.bounds.x+display.bounds.width&&region.y+region.height<=display.bounds.y+display.bounds.height);
  }
  const target=path.join(config.output,name),execute=require('node:util').promisify(require('node:child_process').execFile);
  const args=region?['-x','-R',[region.x,region.y,region.width,region.height].join(',')]:['-x','-o','-l',id[1]];
  await execute('/usr/sbin/screencapture',[...args,'-t','png',target],{timeout:5000,maxBuffer:32768});
  const bytes=await fs.readFile(target);assert.ok(bytes.length>24&&bytes.length<32*1024*1024);assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.deepEqual(win.getBounds(),bounds);assert.deepEqual(win.getContentBounds(),contentBounds);assert.equal(win.webContents.getZoomFactor(),shellZoom);
  const row={name,size:bytes.length,sha256:sha(bytes),width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),source:region?'macOS screencapture of display region inside owned NSWindow':'macOS screencapture of owned NSWindow',pid:process.pid,windowNumber:Number(id[1]),permissionRequested:false,bounds,contentBounds,shellZoom,...(region?{region}:{}),...options.meta};
  if(options.extensionAttempt===true)assert.match(name,/^mouse-665-extensions-(dark|light|pinned)-attempt-(0[1-9]|1[0-9]|20)\.png$/);
  else facts.screenshots.push(row);await save();return row;
 };
 const chooseTheme=async theme=>{await js('MouseTest.setTheme('+JSON.stringify(theme)+').then(()=>true)');await until(()=>js('MouseTest.model.theme==='+JSON.stringify(theme)),'fixture theme');};
 const fixture={js,until,pageJS,colorSample:{pageId:config.pageId,selector:'#mouse665-color-sample'}};
 try{
  await js('('+inputProbe.toString()+')()');
  const sample=browser.tabs.get(config.pageId);assert.ok(sample);assert.match(sample.view.webContents.getURL(),/^http:\/\/127\.0\.0\.1:\d+\//);
  await sample.view.webContents.executeJavaScript(`(()=>{const node=document.createElement('div');node.id='mouse665-color-sample';Object.assign(node.style,{position:'fixed',top:'24px',left:'24px',width:'128px',height:'128px',background:'#397ac5',zIndex:'2147483647',pointerEvents:'none'});document.body.append(node);return true})()`);
  await require('./mouse-665-avatar-overlay-smoke.cjs')({app,win,browser,native,js,until,click,capture,facts,fixture,save});
  await require('./mouse-665-appearance-smoke.cjs')({app,win,browser,native,js,until,click,key,paste,capture,clipboard,facts,report:facts,output:config.output,fixture,sample:fixture.colorSample,chooseTheme,save});
  await sample.view.webContents.executeJavaScript('document.querySelector("#mouse665-color-sample")?.remove();true');
  await require('./mouse-665-extensions-smoke.cjs')({app,win,browser,extensions,dialog,fixture,click,capture,facts,save,directory:config.output});
  facts.passed=true;await save();return facts;
 }catch(error){facts.failure={name:error.name,message:error.message,stack:error.stack};await save();throw error;}
};
