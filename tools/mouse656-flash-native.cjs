#!/usr/bin/env node
'use strict';
// Runs an installed Mac/Windows executable. Verification is also runnable on
// Linux against the retained raw receipts and PNGs, without rebuilding Mouse.
const fs=require('node:fs'),fsp=require('node:fs/promises'),path=require('node:path'),zlib=require('node:zlib');
const {spawn,execFile}=require('node:child_process'),{promisify}=require('node:util'),{createHash}=require('node:crypto');
const {constants}=require('../desktop/mouse-656-flash-smoke.cjs');
const {nativeStaticFrameMatch}=require('../desktop/mouse-smoke-frames.cjs');
const {parseProcess,parseWindowsProcess,terminateOwnedProcesses}=require('./mouse-645-account-verify.cjs');
const {createFlashBroker}=require('./mouse-flash-broker.cjs'),{startStunService}=require('./mouse-flash-stun-service.cjs');
const PROCESS='mouse-656-flash-process.json',ACCEPTANCE='mouse-656-flash-acceptance.json',LOG='mouse-656-flash-native.log';
const CHECKS=Object.freeze(['installed-native-three-actions-both-themes','authenticated-direct-rtc-with-independent-consent','same-current-desk-two-visible-panes-and-hidden-pane-exclusion','hidden-flash-retains-live-session','real-owner-stop-and-explicit-restart','private-boundary-revokes-without-auto-resume','native-profile-and-page-state-preserved']);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex'),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms)),execute=promisify(execFile);
const need=(value,message)=>{if(!value)throw Error('Mouse656 Flash: '+message);};
const int=(value,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(value)&&value>=min&&value<=max;
function crc32(bytes){let value=0xffffffff;for(const byte of bytes){value^=byte;for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);}return(value^0xffffffff)>>>0;}
function decodePNG(bytes){
 need(Buffer.isBuffer(bytes)&&bytes.length<=16*1024*1024&&bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),'bounded PNG required');
 let at=8,header=null,ended=false;const compressed=[];
 while(at<bytes.length){
  need(at+12<=bytes.length,'truncated PNG chunk');const length=bytes.readUInt32BE(at),end=at+12+length,kind=bytes.toString('ascii',at+4,at+8);need(end<=bytes.length,'truncated PNG payload');const chunk=bytes.subarray(at+8,at+8+length);
  need(crc32(bytes.subarray(at+4,at+8+length))===bytes.readUInt32BE(at+8+length),'PNG CRC differs');need(header||kind==='IHDR','PNG must start with IHDR');
  if(kind==='IHDR'){need(!header&&length===13,'ambiguous PNG header');const width=chunk.readUInt32BE(0),height=chunk.readUInt32BE(4),channels=chunk[9]===2?3:chunk[9]===6?4:0;need(channels&&chunk[8]===8&&chunk[10]===0&&chunk[11]===0&&chunk[12]===0&&int(width,1,8192)&&int(height,1,8192)&&width*height*4<=64*1024*1024,'unsupported PNG format');header={width,height,channels};}
  else if(kind==='IDAT')compressed.push(chunk);
  else if(kind==='IEND'){need(length===0&&end===bytes.length,'invalid PNG end');ended=true;break;}
  else need(kind!=='tRNS'&&(kind==='PLTE'||(kind.charCodeAt(0)&32)!==0),'unsupported PNG critical chunk');
  at=end;
 }
 need(ended&&header&&compressed.length,'incomplete PNG');const {width,height,channels}=header,stride=width*channels,expected=(stride+1)*height;
 const encoded=Buffer.concat(compressed),inflated=zlib.inflateSync(encoded,{maxOutputLength:expected+1,info:true});need(inflated.buffer.length===expected&&inflated.engine.bytesWritten===encoded.length,'invalid PNG deflate length');
 const raw=inflated.buffer,rows=Buffer.alloc(stride*height),data=Buffer.alloc(width*height*4);
 for(let y=0;y<height;y++){const offset=y*(stride+1),filter=raw[offset];need(filter<=4,'invalid PNG row filter');for(let x=0;x<stride;x++){const a=x>=channels?rows[y*stride+x-channels]:0,b=y?rows[(y-1)*stride+x]:0,c=y&&x>=channels?rows[(y-1)*stride+x-channels]:0;let predictor=0;if(filter===1)predictor=a;else if(filter===2)predictor=b;else if(filter===3)predictor=Math.floor((a+b)/2);else if(filter===4){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);predictor=pa<=pb&&pa<=pc?a:pb<=pc?b:c;}rows[y*stride+x]=(raw[offset+1+x]+predictor)&255;}}
 for(let index=0;index<width*height;index++){data[index*4]=rows[index*channels+2];data[index*4+1]=rows[index*channels+1];data[index*4+2]=rows[index*channels];data[index*4+3]=channels===4?rows[index*channels+3]:255;}
 return{width,height,data};
}
function pixel(image,x,y){need(int(x,0,image.width-1)&&int(y,0,image.height-1),'pixel outside PNG');const at=(y*image.width+x)*4;return[image.data[at+2],image.data[at+1],image.data[at],image.data[at+3]];}
function identity(value){need(value&&/^[a-f0-9]{40}$/.test(value.sha)&&/^[1-9][0-9]*$/.test(value.runId)&&/^[1-9][0-9]*$/.test(value.attempt),'source/execution identity required');return value;}
function equal(a,b,message){need(JSON.stringify(a)===JSON.stringify(b),message);}
function validPath(value){return typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,180}$/.test(value);}
function reader(directory){
 const root=fs.realpathSync(directory);return name=>{need(validPath(name),'unsafe evidence filename');const file=path.join(root,name),stat=fs.lstatSync(file);need(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=20*1024*1024,'bounded regular evidence required');need(fs.realpathSync(file)===file,'linked evidence refused');return fs.readFileSync(file);};
}
function png(read,row){need(validPath(row?.filename)&&/\.png$/.test(row.filename)&&/^[a-f0-9]{64}$/.test(row.sha256),'PNG binding missing');const bytes=read(row.filename);need(sha(bytes)===row.sha256,'PNG hash differs');const image=decodePNG(bytes);equal({width:image.width,height:image.height},row.pixelSize,'PNG size differs');return image;}
function expectedRGB(index,part){return[40+(index*47+part*101)%160,55+(index*71+part*37)%150,65+(index*29+part*83)%140];}
function probes(image,rows,{remote=false,desk,visibleTabIds}){
 need(Array.isArray(rows)&&rows.length===20,'both regions of two panes need all 20 real pixel probes');const identities=new Set();
 for(const row of rows){need([0,1].includes(row.index)&&['a','b'].includes(row.region)&&visibleTabIds.includes(row.tabId)&&row.desk===desk&&int(row.webContentsId,1),'probe does not belong to a visible source pane');identities.add(row.index+':'+row.region);const expected=expectedRGB(row.index,row.region==='a'?0:1);equal(row.expectedRGB,expected,'fixture color changed');const rgba=pixel(image,row.x,row.y);equal(row.actualRGBA,rgba,'receipt pixels differ from PNG');need(row.tolerance===(remote?18:3)&&rgba[3]===255&&rgba.slice(0,3).every((value,index)=>Math.abs(value-expected[index])<=row.tolerance),'actual source/peer pixels differ from fixture');}
 need(identities.size===4,'both distinct regions of both panes are required');
}
function noFrames(row){for(const side of ['host','peer']){const s=row?.[side];need(s&&s.sentBinaryBytes===0&&s.receivedBinaryBytes===0&&s.sentFrames===0&&s.peerCanvas?.hidden===true&&s.localCanvas?.hidden===true,'capture started before explicit owner consent');}}
function validateIndicator(facts){
 const proof=facts.indicator,rect=r=>r&&['x','y','width','height'].every(key=>Number.isFinite(r[key])&&Math.abs(r[key])<=32768)&&r.width>0&&r.height>0;
 const inside=(outer,r)=>rect(outer)&&rect(r)&&r.x>=outer.x&&r.y>=outer.y&&r.x+r.width<=outer.x+outer.width&&r.y+r.height<=outer.y+outer.height;
 const overlap=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
 need(proof?.restored===true&&rect(proof.originalBounds)&&rect(proof.workArea)&&inside(proof.workArea,proof.originalBounds)&&proof.minimumSize?.[0]===800&&proof.minimumSize?.[1]===600,'actual supported indicator window geometry missing');
 need(proof.startedAt>=facts.startedAt&&proof.completedAt>=proof.startedAt&&proof.completedAt<=facts.completedAt&&proof.elapsedMs>=0&&proof.elapsedMs<10000,'indicator geometry exceeded its existing observation budget');
 equal(proof.layouts?.map(row=>row.label),['minimum','normal','wide','restored'],'minimum/normal/available-wide/restored indicator cases required');
 const widths=[proof.minimumSize[0],Math.min(1000,Math.floor(proof.workArea.width)),Math.floor(proof.workArea.width),proof.originalBounds.width];
 for(let index=0;index<proof.layouts.length;index++){
  const row=proof.layouts[index],dom=row.dom,native=row.after;
  need(row.requestStartedAt>=proof.startedAt&&row.receivedAt>=row.requestStartedAt&&row.receivedAt<=proof.completedAt,'indicator reply must be bound to its main-process request');
  need(rect(row.requested)&&row.requested.width===widths[index]&&inside(proof.workArea,row.requested),'indicator test must use an achievable display width');
  equal(row.before.windowBounds,row.requested,'indicator initial native window differs');equal(native.windowBounds,row.requested,'indicator settled native window differs');equal(row.before.window,native.window,'indicator native geometry changed during DOM readback');equal(row.before.panes,native.panes,'native pane geometry changed during indicator readback');
  need(native.window?.visible===true&&native.window.focused===true&&native.window.minimized===false&&native.window.zoom===1&&native.browser?.privateMode===false&&native.browser.held===false&&native.homeShare?.active===true,'indicator must belong to the visible ordinary shared window');
  need(dom?.ready===true&&['label','icon','stop'].includes(dom.fit)&&dom.viewport?.width===native.window.contentBounds.width&&dom.viewport.height===native.window.contentBounds.height,'indicator DOM/native viewport mismatch');
  const viewport={x:0,y:0,...dom.viewport};need(inside(viewport,dom.footer)&&dom.footer.height<=28&&inside(dom.footer,dom.holder)&&dom.holder.height<=dom.footer.height,'indicator adds height or leaves the existing footer');
  need(Array.isArray(dom.blockers)&&dom.blockers.length>=3&&dom.blockers.length<=4&&['footer-left','footer-right','desktops-button'].every(id=>dom.blockers.some(blocker=>blocker.id===id)),'actual left/right/Norka bounds missing');
  for(const blocker of dom.blockers)need(inside(viewport,blocker.bounds)&&!overlap(dom.holder,blocker.bounds),'indicator overlaps an existing footer control');
  need(native.panes?.length===2&&dom.panes?.length===2&&new Set(dom.panes.map(p=>p.tabId)).size===2,'indicator native pane ownership missing');
  for(const pane of native.panes){
   need(facts.sourceDesk.visibleTabIds.includes(pane.tabId)&&pane.desk===facts.sourceDesk.id,'indicator geometry belongs to another desktop');
   const r=dom.panes.find(value=>value.tabId===pane.tabId)?.bounds;need(rect(r),'indicator CSS pane is missing');
   const expected={x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.x+r.width)-Math.round(r.x),height:Math.round(r.y+r.height)-Math.round(r.y)};
   equal(pane.actualBounds,expected,'indicator native pane layout is stale');equal(pane.clip,expected,'indicator native pane clip differs');
   need(pane.visible===true&&pane.parentVisible===true&&pane.attached===true&&pane.childAttached===true&&pane.cachedVisible===true&&inside(viewport,pane.actualBounds)&&!overlap(dom.holder,pane.actualBounds)&&!overlap(dom.holder,pane.clip),'native page covers the indicator');
  }
  need(dom.buttons?.length===2,'indicator controls missing');const open=dom.buttons.find(button=>button.action==='open'),stop=dom.buttons.find(button=>button.action==='stop');
  need(stop?.visible===true&&stop.disabled===false&&stop.centerHit===true&&stop.overflow===false&&stop.bounds.width>=24&&stop.bounds.height>=24&&typeof stop.label==='string'&&stop.label.length>0&&inside(dom.holder,stop.bounds),'direct indicator stop is inaccessible');
  if(dom.fit==='stop')need(open?.visible===false,'crowded indicator must keep the explicit stop');
  else need(open?.visible===true&&open.disabled===false&&open.centerHit===true&&open.overflow===false&&typeof open.label==='string'&&open.label.length>0&&inside(dom.holder,open.bounds)&&!overlap(open.bounds,stop.bounds),'indicator opener is clipped or covered');
 }
 equal(proof.layouts.at(-1).requested,proof.originalBounds,'original native window must be restored before capture and input');
}
function validateFacts(facts,processReceipt,read){
 const p=processReceipt,paths=facts.platform==='win32'?path.win32:path.posix;
 need(facts.schema===1&&facts.version===constants.VERSION&&facts.packaged===true&&facts.ok===true&&facts.physicalUserDevicesVerified===false,'installed native proof incomplete');
 need((facts.platform==='darwin'&&facts.arch==='arm64')||(facts.platform==='win32'&&facts.arch==='x64'),'unsupported native platform');
 need(p.schema===1&&p.version===facts.version&&p.platform===facts.platform&&p.arch===facts.arch&&p.ok===true,'process wrapper disagrees');
 identity(facts.source);identity(facts.execution);equal(facts.source,p.source,'product source differs');equal(facts.execution,p.execution,'execution identity differs');
 need(facts.pid===p.process?.pid&&int(facts.pid,1)&&p.process.exitCode===0&&p.process.signal===null,'actual successful child exit required');
 need(paths.isAbsolute(facts.executable)&&paths.normalize(facts.executable).toLowerCase()===paths.normalize(p.executable?.path||'').toLowerCase()&&facts.profile===p.profile,'installed executable/profile changed');
 need(p.process.observed?.pid===facts.pid&&int(p.process.observed.ppid,1)&&p.process.observed.executable===p.executable.path&&p.process.observed.source===(facts.platform==='win32'?'Win32_Process':'ps'),'OS process identity missing');
 if(facts.platform==='win32')parseWindowsProcess(p.process.observed.raw,facts.pid,p.executable.path);else parseProcess(p.process.observed.raw,facts.pid,p.executable.path);
 need(/^[a-f0-9]{64}$/.test(p.executable.sha256)&&int(p.executable.size,1),'executable byte binding missing');
 need(int(facts.startedAt,1)&&facts.startedAt>=p.startedAt&&facts.completedAt>=facts.startedAt&&facts.completedAt<=p.completedAt&&facts.elapsedMs===facts.completedAt-facts.startedAt&&facts.elapsedMs<=240000,'native deadline/time binding invalid');
 need(p.process.observed.observedAt>=p.startedAt&&p.process.observed.observedAt<=p.completedAt&&p.completedAt-p.startedAt<=330000,'wrapper deadline invalid');
 const log=read(p.process.logFile);need(p.process.logFile===LOG&&sha(log)===p.process.logSha256&&log.toString('utf8').split(/\r?\n/).includes(constants.MARKER),'pass marker/log missing');
 need(p.report?.filename===constants.REPORT&&p.report.sha256===sha(read(constants.REPORT)),'native report bytes changed');
 need(Array.isArray(p.files)&&p.files.length>=8&&p.files.length<40,'bounded raw evidence inventory missing');const fileNames=new Set();for(const file of p.files){need(validPath(file.filename)&&!fileNames.has(file.filename),'duplicate/unsafe artifact');fileNames.add(file.filename);const bytes=read(file.filename);need(bytes.length===file.size&&sha(bytes)===file.sha256,'raw artifact bytes changed');}
 need(Array.isArray(facts.nativeInputs)&&facts.nativeInputs.length>=24&&facts.nativeInputs.length<=60,'real native inputs missing');
 for(const input of facts.nativeInputs){need(input.pid===facts.pid&&input.source===(facts.platform==='win32'?'User32':'CGEvent')&&input.action==='click'&&input.posted===true&&int(input.webContentsId,1)&&input.at>=facts.startedAt&&input.observedAt>=input.at&&input.observedAt<=facts.completedAt&&Number.isFinite(input.zoom)&&input.zoom>0,'native input binding invalid');for(const axis of ['x','y'])need(input.point[axis]===Math.round(input.contentBounds[axis]+input.offset[axis]+input.clientPoint[axis]*input.zoom),'native input coordinates differ');need(input.events?.some(event=>event.selector===input.selector&&event.type==='click'&&event.trusted===true&&event.matches===true&&Number.isSafeInteger(event.rendererAt)&&Number.isSafeInteger(event.receivedAt)&&event.receivedAt>=input.at&&event.receivedAt<=input.observedAt),'trusted matching click missing');}
 for(const [selector,surface,minimum] of [['#flash-button','main-shell',4],['#send-mode','main-flash',2],['#receive-mode','main-flash',2],['#home-mode','main-flash',3],['#create-home-invite','main-flash',1],['#join','peer-flash',1],['#confirm-code','main-flash',1],['#confirm-code','peer-flash',1],['#home-accept','main-flash',1],['#home-accept','peer-flash',1],['#home-start','main-flash',3],['#home-stop','main-flash',1],['#home-share-indicator .home-share-open','main-shell',1],['#home-share-indicator .home-share-stop','main-shell',1],['#private-button','main-shell',2]])need(facts.nativeInputs.filter(row=>row.selector===selector&&row.surface===surface).length>=minimum,'required native action missing: '+selector+' '+surface);
 equal(facts.themes?.map(row=>row.theme),['light','dark'],'both native themes required');
 for(const theme of facts.themes){need(theme.native.sandbox===true&&theme.native.contextIsolation===true&&theme.native.nodeIntegration===false&&theme.native.attached===true&&theme.native.visible===true&&theme.native.parentWindowId===theme.native.mainWindowId,'Flash must be the sandboxed native main-window view');equal(theme.modes.map(row=>row.modes.find(mode=>mode.pressed==='true')?.mode),['send','receive','home'],'all three actions must actually switch their panel');for(const row of theme.modes){need(row.theme===theme.theme&&row.panel===true&&row.overflow===false,'native Flash panel mismatch');equal(row.modes.map(mode=>mode.label),['Отправить','Принять','Показать'],'actual labels differ');for(const mode of row.modes)need(mode.disabled===false&&mode.panelVisible===(mode.pressed==='true')&&mode.bounds.x>=0&&mode.bounds.x+mode.bounds.width<=row.viewport.width+1&&mode.bounds.height>=36,'mode clipped/disabled');}}
 const connection=facts.connection;need(connection&&/^[a-f0-9]{32}$/.test(connection.hostDeviceId)&&/^[a-f0-9]{32}$/.test(connection.peerDeviceId)&&connection.hostDeviceId!==connection.peerDeviceId&&/^[a-f0-9]{64}$/.test(connection.transcriptHash)&&/^[a-f0-9]{64}$/.test(connection.sasSha256)&&connection.osProtectedIdentities===true,'mutual device proof missing');need(connection.hostWebContentsId!==connection.peerWebContentsId&&int(connection.hostWebContentsId,1)&&int(connection.peerWebContentsId,1),'independent real Flash peer missing');need(connection.candidateTypes?.length&&connection.candidateTypes.every(row=>row.state==='connected'&&['host','srflx','prflx'].includes(row.local)&&['host','srflx','prflx'].includes(row.remote)),'direct nominated RTC candidate pair required');
 for(const phase of ['before','ownerOnly','both'])noFrames(facts.consent?.[phase]);need(facts.consent.both.host.homeStartDisabled===false&&facts.consent.both.peer.homeStartDisabled===true,'session acceptance must not auto-start either owner');
 const desk=facts.sourceDesk;need(desk&&desk.id!==desk.hiddenDeskId&&desk.visibleTabIds?.length===2&&new Set(desk.visibleTabIds).size===2&&!desk.visibleTabIds.includes(desk.hiddenTabId)&&desk.desktopIds?.includes(desk.id)&&desk.desktopIds.includes(desk.hiddenDeskId),'current/hidden desktop distinction missing');
 need(facts.sharing?.sameContext===true&&facts.sharing.sameWebContentsId===connection.hostWebContentsId&&facts.sharing.flashHidden===true&&facts.sharing.indicatorVisible===true&&facts.sharing.deskId===desk.id&&facts.sharing.hiddenPaneExcluded===true,'start must reveal same current desk and retain its RTC renderer');
 validateIndicator(facts);
 const transport=facts.transport;need(transport?.host.sentBinaryBytes>0&&transport.peer.receivedBinaryBytes>0&&transport.peer.sentBinaryBytes===0&&transport.peer.localCanvas.hidden===true&&transport.host.sentFrames>0&&transport.peer.receivedFrames>0,'actual RTC frame payload missing');for(const side of ['host','peer'])need(transport[side].maxBinaryMessageBytes>0&&transport[side].maxBinaryMessageBytes<=16384&&transport[side].channels.some(row=>row.state==='open'&&row.ordered===true&&row.maxRetransmits===null&&row.maxPacketLifeTime===null),'bounded reliable direct channel required');
 for(const row of [facts.stopped,facts.directStopped,facts.privacy?.stop])need(row?.peerCanvasHidden===true&&row.durationMs>=1600&&row.durationMs<12000&&row.binaryBytes>0,'stopped peer must remain cleared across capture periods');
 need(facts.directStopped?.flashHidden===true&&facts.directStopped.indicatorHidden===true&&facts.directStopped.sameContext===true&&facts.directStopped.sameWebContentsId===connection.hostWebContentsId,'direct footer stop must revoke without opening or replacing Flash');
 need(facts.privacy?.enteredViaNative===true&&facts.privacy.flashDisabled===true&&facts.privacy.nativeOpenRefused===true&&facts.privacy.returnedNormal===true&&facts.privacy.autoResumed===false,'private boundary proof missing');
 need(desk.before?.length===3&&desk.after?.length===3,'owned page identity proof missing');for(let index=0;index<3;index++){for(const key of ['id','index','desk','webContentsId','url','navigationEpoch','identity','timeOrigin','field','scrollX','scrollY','cookie'])equal(desk.before[index][key],desk.after[index][key],'live page changed: '+key);need(desk.after[index].ticks>=desk.before[index].ticks,'page timer restarted');}
 need(facts.cleanup?.restored===true&&facts.cleanup.ownedPagesClosed===3&&facts.cleanup.desktopStateRestored===true,'owned fixture cleanup/profile preservation incomplete');
 need(facts.captures?.length===6,'six required native/peer screenshots missing');
 for(const theme of ['light','dark']){
  const row=facts.captures.find(item=>item.filename==='mouse-656-flash-'+theme+'.png');need(row?.source==='globalCapture.acquire(display)'&&row.kind==='screen'&&row.backend&&row.theme===theme&&row.pid===facts.pid,'actual OS Flash capture missing');const image=png(read,row),reference=png(read,row.reference),full=png(read,{filename:row.displayFilename,sha256:row.displaySha256,pixelSize:row.screenPixelSize});
  const css=row.readback.background.css,rgb=(css.match(/[\d.]+/g)||[]).slice(0,3).map(Number),match=nativeStaticFrameMatch({reference,candidate:image,viewport:row.readback.viewport,mapping:row.mapping,regions:row.readback.regions,background:{...row.readback.background,rgb}});need(match.accepted,'independent OS/reference Flash pixels differ');
  const crop=row.geometry.cropPixels;need(crop.width===image.width&&crop.height===image.height,'OS crop size differs');for(const region of row.readback.regions){const x=Math.floor(row.mapping.originX+(region.bounds.x+region.bounds.width/2)*row.mapping.scaleX),y=Math.floor(row.mapping.originY+(region.bounds.y+region.bounds.height/2)*row.mapping.scaleY);equal(pixel(image,x,y),pixel(full,crop.x+x,crop.y+y),'Flash crop not bound to full OS display');}
 }
 const source=facts.captures.find(row=>row.filename==='mouse-656-flash-current-desk.png');need(source?.source==='globalCapture.acquire(display)'&&source.kind==='screen'&&source.backend,'real owner desk OS image missing');equal(source.contentBounds,facts.indicator.layouts.at(-1).after.window.contentBounds,'owner capture must use the restored native indicator viewport');const sourceImage=png(read,source),sourceFull=png(read,{filename:source.displayFilename,sha256:source.displaySha256,pixelSize:source.screenPixelSize});probes(sourceImage,source.probes,{desk:desk.id,visibleTabIds:desk.visibleTabIds});for(const point of source.probes)equal(pixel(sourceImage,point.x,point.y),pixel(sourceFull,source.cropPixels.x+point.x,source.cropPixels.y+point.y),'owner crop differs from full display');
 for(const name of ['two-panes','explicit-restart','footer-restart']){
  const row=facts.captures.find(item=>item.filename==='mouse-656-flash-peer-'+name+'.png');need(row?.source==='decoded production peer canvas after direct RTC'&&row.pid===facts.pid&&row.peerWebContentsId===connection.peerWebContentsId&&row.receivedFrames>0&&row.receivedBinaryBytes>0,'real peer decoded frame missing');const image=png(read,row);need(image.width<=640&&image.height<=960&&row.metadata.images.length===2&&row.metadata.byteLength<=131072,'bounded two-pane peer frame required');
  equal(row.sourcePanes.map(pane=>pane.tabId),desk.visibleTabIds,'remote source includes hidden/other panes');for(const pane of row.sourcePanes)need(pane.visible&&pane.parentVisible&&pane.attached&&pane.cachedVisible&&pane.desk===desk.id,'source pane was not actually visible');
  equal(row.metadata.images.map(({x,y,width,height})=>({x,y,width,height})),row.expectedTiles,'peer tile geometry differs');probes(image,row.points,{remote:true,desk:desk.id,visibleTabIds:desk.visibleTabIds});
 }
 for(const row of facts.captures){for(const name of [row.filename,row.displayFilename,row.reference?.filename].filter(Boolean))need(fileNames.has(name),'screenshot absent from process inventory');}
 return{schema:1,ok:true,version:facts.version,platform:facts.platform,arch:facts.arch,source:facts.source,execution:facts.execution,pid:facts.pid,executable:p.executable,processReport:PROCESS,processSha256:sha(read(PROCESS)),nativeReport:constants.REPORT,nativeSha256:sha(read(constants.REPORT)),checks:CHECKS,physicalUserDevicesVerified:false};
}
function verify(output){const read=reader(output),proof=JSON.parse(read(constants.REPORT)),processReceipt=JSON.parse(read(PROCESS));return validateFacts(proof,processReceipt,read);}
async function observeProcess(pid,executable){
 if(process.platform==='win32'){const script='[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false); Get-CimInstance Win32_Process -Filter "ProcessId = '+pid+'" | Select-Object ProcessId,ParentProcessId,ExecutablePath | ConvertTo-Json -Compress',env=Object.fromEntries(Object.entries(process.env).filter(([key])=>key.toLowerCase()!=='psmodulepath'));const {stdout}=await execute('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{env,timeout:8000,maxBuffer:8192,windowsHide:true});return{...parseWindowsProcess(stdout,pid,executable),source:'Win32_Process',raw:stdout,observedAt:Date.now()};}
 const {stdout}=await execute('/bin/ps',['-p',String(pid),'-o','pid=','-o','ppid=','-o','comm=','-ww'],{timeout:5000,maxBuffer:8192});return{...parseProcess(stdout,pid,executable),source:'ps',raw:stdout,observedAt:Date.now()};
}
async function run({executable,output,profile}){
 need(process.env.CI==='true','isolated CI invocation required');need((process.platform==='darwin'&&process.arch==='arm64')||(process.platform==='win32'&&process.arch==='x64'),'run on a real supported native platform');
 need([executable,output,profile].every(value=>typeof value==='string'&&path.isAbsolute(value)),'absolute executable/output/profile required');
 executable=await fsp.realpath(executable);output=path.resolve(output);profile=path.resolve(profile);need(output!==profile&&!output.startsWith(profile+path.sep)&&!profile.startsWith(output+path.sep),'profile and evidence must be separate');
 await fsp.mkdir(output,{recursive:true});need((await fsp.readdir(output)).length===0,'fresh empty evidence directory required');await fsp.mkdir(path.dirname(profile),{recursive:true});await fsp.mkdir(profile,{recursive:false,mode:0o700});
 await fsp.mkdir(path.join(profile,'mouse-account'),{mode:0o700});await fsp.writeFile(path.join(profile,'mouse-account','onboarding.json'),JSON.stringify({v:1,locale:'ru',completed:true})+'\n',{flag:'wx',mode:0o600});
 const executableBytes=await fsp.readFile(executable),startedAt=Date.now(),source=identity({sha:process.env.MOUSE_656_SOURCE_SHA||process.env.GITHUB_SHA||'',runId:process.env.MOUSE_656_SOURCE_RUN||process.env.GITHUB_RUN_ID||'',attempt:process.env.MOUSE_656_SOURCE_ATTEMPT||process.env.GITHUB_RUN_ATTEMPT||''}),execution=identity({sha:process.env.GITHUB_SHA||'',runId:process.env.GITHUB_RUN_ID||'',attempt:process.env.GITHUB_RUN_ATTEMPT||''});
 const receipt={schema:1,version:constants.VERSION,platform:process.platform,arch:process.arch,source,execution,executable:{path:executable,sha256:sha(executableBytes),size:executableBytes.length},profile,startedAt,ok:false,process:{},files:[]};
 let broker,stun,child,log,error,exit;
 try{
  broker=createFlashBroker();const origin=await broker.listen({port:0,host:'127.0.0.1'});stun=await startStunService({hosts:['127.0.0.1'],port:0});
  log=fs.openSync(path.join(output,LOG),'wx',0o600);const env={...process.env,CI:'true',MOUSE_TEST_PROFILE:profile,MOUSE_FLASH_BROKER:origin,MOUSE_FLASH_STUN:stun.urls.join(',')};
  child=spawn(executable,['--mouse-656-flash-smoke'],{cwd:output,env,stdio:['ignore',log,log],windowsHide:false});receipt.process.pid=child.pid;
  exit=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>resolve({code,signal}));});exit.catch(()=>{});
  receipt.process.observed=await observeProcess(child.pid,executable);
  const timeout=new Promise((_,reject)=>{receipt.timer=setTimeout(()=>reject(Error('Installed Flash process exceeded 300 s')),300000);});
  let result;try{result=await Promise.race([exit,timeout]);}finally{clearTimeout(receipt.timer);delete receipt.timer;}
  receipt.process.exitCode=result.code;receipt.process.signal=result.signal;need(result.code===0&&result.signal===null,'installed Flash native process failed');
 }catch(caught){error=caught;receipt.error=String(caught.message||caught).slice(0,1000);}
 finally{
  if(child&&child.exitCode===null&&child.signalCode===null){try{receipt.cleanup=await terminateOwnedProcesses([child.pid],executable);}catch(cleanupError){error??=cleanupError;receipt.cleanup=cleanupError.cleanup||{error:cleanupError.message};}}
  if(log!==undefined)fs.closeSync(log);
  if(broker){receipt.rendezvous={loopback:true,stats:broker.stats()};await broker.close();}if(stun){receipt.stun={loopback:true,urls:stun.urls,stats:stun.stats()};await stun.close();}
  const logFile=path.join(output,LOG);if(fs.existsSync(logFile)){const data=await fsp.readFile(logFile);receipt.process.logFile=LOG;receipt.process.logSha256=sha(data);need(data.length<=20*1024*1024,'native log exceeded bound');}
  const report=path.join(output,constants.REPORT);if(fs.existsSync(report)){const data=await fsp.readFile(report);receipt.report={filename:constants.REPORT,sha256:sha(data),size:data.length};}
  for(const filename of (await fsp.readdir(output)).sort()){if(!validPath(filename)||[PROCESS,ACCEPTANCE].includes(filename))continue;const file=path.join(output,filename),stat=await fsp.lstat(file);need(stat.isFile()&&!stat.isSymbolicLink()&&stat.size<=20*1024*1024,'unexpected evidence entry');const bytes=await fsp.readFile(file);receipt.files.push({filename,size:bytes.length,sha256:sha(bytes)});}
  receipt.completedAt=Date.now();receipt.ok=!error;await fsp.writeFile(path.join(output,PROCESS),JSON.stringify(receipt,null,2)+'\n');
 }
 if(error)throw error;const acceptance=verify(output);await fsp.writeFile(path.join(output,ACCEPTANCE),JSON.stringify(acceptance,null,2)+'\n');console.log('MOUSE_656_FLASH_ACCEPTANCE_PASS');return acceptance;
}
module.exports={run,verify,validateFacts,decodePNG,pixel,crc32,CHECKS,PROCESS,ACCEPTANCE,LOG};
if(require.main===module){(async()=>{const options={};for(let i=2;i<process.argv.length;i++){const arg=process.argv[i];if(arg==='--verify-only'){options.verifyOnly=true;continue;}need(['--executable','--output','--profile'].includes(arg)&&process.argv[i+1],'unknown/incomplete argument');options[arg.slice(2)]=process.argv[++i];}need(options.output,'--output required');if(options.verifyOnly){const result=verify(options.output);console.log(JSON.stringify(result));console.log('MOUSE_656_FLASH_ACCEPTANCE_PASS');}else{need(options.executable&&options.profile,'--executable/--profile required');await run(options);}})().catch(error=>{console.error('MOUSE_656_FLASH_ACCEPTANCE_FAIL: '+error.message);process.exitCode=1;});}
