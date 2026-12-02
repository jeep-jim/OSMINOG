'use strict';
// Installed-app acceptance. These fixtures use the real main window, native
// input, production Flash services and actual RTC channels. No capture grant,
// device proof, page pixels or consent is manufactured by this helper.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {randomBytes}=require('node:crypto');
const VERSION='6.0.56',REPORT='mouse-656-flash-smoke.json',MARKER='MOUSE_656_FLASH_NATIVE_PASS';

function observeRTC(){
 const Original=globalThis.RTCPeerConnection;
 const state=globalThis.__mouse656RTC={pcs:[],channels:[],sentBinaryBytes:0,receivedBinaryBytes:0,maxBinaryMessageBytes:0,maxBufferedBytes:0,sentFrames:0,receivedFrames:0,lastSentFrame:null,lastReceivedFrame:null,acceptsSent:0,acceptsReceived:0};
 const metadata=value=>({id:value.id,width:value.width,height:value.height,byteLength:value.byteLength,images:value.images.map(image=>({...image}))});
 function inspect(value,sending){
  if(typeof value==='string'){
   try{const message=JSON.parse(value);if(message.type==='home-frame'){state[sending?'sentFrames':'receivedFrames']++;state[sending?'lastSentFrame':'lastReceivedFrame']=metadata(message);}if(message.type==='home-accept')state[sending?'acceptsSent':'acceptsReceived']++;}catch{}
  }else{const size=value.byteLength??value.size??0;state[sending?'sentBinaryBytes':'receivedBinaryBytes']+=size;state.maxBinaryMessageBytes=Math.max(state.maxBinaryMessageBytes,size);}
 }
 function observe(channel){
  if(state.channels.includes(channel))return;state.channels.push(channel);
  const send=channel.send.bind(channel);channel.send=value=>{inspect(value,true);send(value);state.maxBufferedBytes=Math.max(state.maxBufferedBytes,channel.bufferedAmount);};
  channel.addEventListener('message',event=>inspect(event.data,false));
 }
 globalThis.RTCPeerConnection=class extends Original{constructor(...args){super(...args);state.pcs.push(this);this.addEventListener('datachannel',event=>observe(event.channel));}createDataChannel(...args){const channel=super.createDataChannel(...args);observe(channel);return channel;}};
}
function flashReadback(){
 const rect=element=>{const r=element.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};};
 return{theme:document.documentElement.dataset.theme,panel:document.documentElement.classList.contains('panel'),viewport:{width:innerWidth,height:innerHeight},overflow:document.documentElement.scrollWidth>innerWidth+1,
  modes:['send','receive','home'].map(mode=>{const button=document.getElementById(mode+'-mode');return{mode,label:button.textContent.trim(),disabled:button.disabled,pressed:button.getAttribute('aria-pressed'),bounds:rect(button),panelVisible:!document.getElementById(mode+'-panel').hidden};}),
  regions:['.intro','.modes'].map(selector=>({label:selector,bounds:rect(document.querySelector(selector))})),background:{css:getComputedStyle(document.body).backgroundColor,bounds:{x:2,y:2,width:8,height:8}}};
}
function rtcReadback(){
 const value=globalThis.__mouse656RTC;
 return{sentBinaryBytes:value.sentBinaryBytes,receivedBinaryBytes:value.receivedBinaryBytes,maxBinaryMessageBytes:value.maxBinaryMessageBytes,maxBufferedBytes:value.maxBufferedBytes,sentFrames:value.sentFrames,receivedFrames:value.receivedFrames,lastSentFrame:value.lastSentFrame,lastReceivedFrame:value.lastReceivedFrame,acceptsSent:value.acceptsSent,acceptsReceived:value.acceptsReceived,
  channels:value.channels.map(channel=>({state:channel.readyState,ordered:channel.ordered,maxRetransmits:channel.maxRetransmits,maxPacketLifeTime:channel.maxPacketLifeTime})),
  peerCanvas:{hidden:document.getElementById('home-peer-canvas').hidden,width:document.getElementById('home-peer-canvas').width,height:document.getElementById('home-peer-canvas').height},localCanvas:{hidden:document.getElementById('home-local-canvas').hidden},
  homeStartDisabled:document.getElementById('home-start').disabled,homeStartHidden:document.getElementById('home-start').hidden,homeAcceptHidden:document.getElementById('home-accept').hidden};
}
function assertUnissuedCaptureGrant(home){
 assert.ok(home&&typeof home==='object','A receiving-only peer has an accepted Home session');
 assert.equal(Object.hasOwn(home,'grantId'),false,'A receiving-only peer has never been issued a capture grant');
 assert.equal(home.grantId,undefined,'No inherited or malformed capture grant is allowed');
}
function hiddenPaneState(record,{browser,win,bank,desk}){
 const page=browser.get(record.id);assert.equal(page,record.page,'Hidden fixture keeps its exact native page');assert.equal(page.id,record.id);
 assert.equal(bank.members[page.id],desk,'Hidden fixture stays on its other desk');assert.notEqual(desk,bank.active,'Hidden fixture cannot belong to the shared desk');assert.equal(page.view.webContents.isDestroyed(),false);
 const root=page.clipView||page.view,view=page.view.getBounds(),parent=page.clipView?.getBounds()||null;
 const row={tabId:page.id,index:record.index,desk:bank.members[page.id],webContentsId:page.view.webContents.id,visible:page.view.getVisible(),parentVisible:page.clipView?.getVisible()??null,cachedVisible:page.visible,attached:win.contentView.children.includes(root),childAttached:!page.clipView||page.clipView.children.includes(page.view),bounds:page.bounds?{...page.bounds}:null,viewBounds:view,parentBounds:parent,actualBounds:{x:view.x+(parent?.x||0),y:view.y+(parent?.y||0),width:view.width,height:view.height}};
 // BrowserWorkspace.make creates an attached hidden view at its initial size.
 // A page never assigned a pane has no declared layout geometry to compare.
 assert.equal(row.visible,false,'Other-desk native page is hidden');assert.equal(row.cachedVisible,false,'Other-desk logical page is hidden');if(parent)assert.equal(row.parentVisible,false,'Other-desk native clip is hidden');assert.equal(row.attached,true,'Hidden fixture retains its native root');assert.equal(row.childAttached,true,'Hidden fixture retains its native child');
 if(row.bounds)assert.deepEqual(row.actualBounds,row.bounds,'A previously laid-out hidden pane keeps its recorded native geometry');
 return row;
}
function appendPixelObservation(diagnostic,row){
 diagnostic.observations++;diagnostic.samples.push(row);
 if(diagnostic.samples.length>16)diagnostic.samples.splice(4,diagnostic.samples.length-16);
}
function pixelObservationBudget({now=()=>performance.now(),deadline=Infinity,timeoutMs=20000}={}){
 const started=now(),end=Math.min(deadline,started+timeoutMs);
 return{started,end,remaining:()=>Math.max(0,end-now()),elapsed:()=>now()-started};
}
function shellPixelGeometry(ids){
 const rect=r=>({x:r.x,y:r.y,width:r.width,height:r.height}),test=globalThis.MouseTest,m=test?.model;
 if(!m)return{ready:false};
 return{ready:true,at:Date.now(),hidden:document.hidden,visibilityState:document.visibilityState,focused:document.hasFocus(),desktopId:m.desktopId,flashOpen:m.flashOpen,privateMode:m.privateMode,desktopSliding:!!m.desktopSliding,switching:!!m.switching,holdsNative:test.desktopUI?.holdsNative===true,
  indicatorVisible:!document.getElementById('home-share-indicator').hidden,modal:!!document.querySelector('dialog[open]:not([data-nonmodal]):not(#desktop-tray)'),
  panes:[...document.querySelectorAll('.pane')].map(pane=>({tabId:test.paneTabId(pane.dataset.pane),bounds:rect(pane.querySelector('.page-slot').getBoundingClientRect())})).filter(pane=>ids.includes(pane.tabId)).slice(0,2)};
}
function pagePixelGeometry(){
 return{at:Date.now(),viewport:{width:innerWidth,height:innerHeight},hidden:document.hidden,visibilityState:document.visibilityState,focused:document.hasFocus(),regions:['a','b'].map(part=>{const element=document.querySelector('#region-'+part),r=element.getBoundingClientRect();return{part,bounds:{x:r.x,y:r.y,width:r.width,height:r.height},rgb:getComputedStyle(element).backgroundColor.match(/\d+/g).map(Number)};})};
}
function nativePixelGeometry({browser,win,homeShare,records}){
 const rectangle=r=>r?{x:r.x,y:r.y,width:r.width,height:r.height}:null,bank=browser.mouseDesktops.bank,context=homeShare.context(),snapshot=homeShare.snapshot();
 return{at:Date.now(),window:{visible:win.isVisible(),focused:win.isFocused(),minimized:win.isMinimized(),contentBounds:win.getContentBounds(),zoom:win.webContents.getZoomFactor()},browser:{privateMode:!!browser.privateMode,disposed:!!browser.disposed,held:!!browser.mouseSurfaceHold,desktopId:bank.active,layoutCalls:browser.mouseLayoutCalls||0},
  homeShare:{active:homeShare.state().active,pending:homeShare.pending,allowed:context?.allowed===true,snapshotEligible:!!snapshot,snapshotPanes:snapshot?.panes.map(p=>({tabId:p.id,webContentsId:p.wc.id,bounds:rectangle(p.bounds),clip:rectangle(p.clip)})).slice(0,12)||[]},
  panes:records.slice(0,2).map(record=>{const page=record.page,view=page.view.getBounds(),parent=page.clipView?.getBounds()||null,root=page.clipView||page.view;return{tabId:page.id,index:record.index,desk:bank.members[page.id],webContentsId:page.view.webContents.id,zoom:page.view.webContents.getZoomFactor(),bounds:rectangle(page.bounds),clip:rectangle(page.captureGeometry?.clip),viewBounds:view,parentBounds:parent,actualBounds:{x:view.x+(parent?.x||0),y:view.y+(parent?.y||0),width:view.width,height:view.height},visible:page.view.getVisible(),parentVisible:page.clipView?.getVisible()??true,cachedVisible:page.visible===true,attached:win.contentView.children.includes(root),childAttached:!page.clipView||page.clipView.children.includes(page.view),destroyed:page.view.webContents.isDestroyed()};})};
}
function indicatorReadback(){
 const rect=element=>{const r=element.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},visible=element=>!!element&&!element.hidden&&getComputedStyle(element).display!=='none'&&element.getClientRects().length>0;
 const holder=document.getElementById('home-share-indicator'),footer=document.getElementById('statusbar');
 if(!visible(holder)||!footer)return{ready:false};
 const buttons=['open','stop'].map(action=>{const element=holder.querySelector('.home-share-'+action),bounds=rect(element),shown=visible(element),hit=shown?document.elementFromPoint(bounds.x+bounds.width/2,bounds.y+bounds.height/2):null;return{action,visible:shown,disabled:element.disabled,bounds,label:element.getAttribute('aria-label'),centerHit:!!hit&&(hit===element||element.contains(hit)),overflow:element.scrollWidth>element.clientWidth};});
 return{ready:true,at:Date.now(),viewport:{width:innerWidth,height:innerHeight},theme:document.documentElement.dataset.theme,language:document.documentElement.lang,fit:holder.dataset.fit,holder:rect(holder),footer:rect(footer),buttons,
  panes:[...document.querySelectorAll('.pane')].map(pane=>({tabId:MouseTest.paneTabId(pane.dataset.pane),bounds:rect(pane.querySelector('.page-slot'))})),
  blockers:['footer-left','footer-right','desktops-button','status'].map(id=>document.getElementById(id)).filter(visible).map(element=>({id:element.id,bounds:rect(element)}))};
}
function indicatorLayoutReady(before,dom,after){
 const rect=r=>r&&['x','y','width','height'].every(key=>Number.isFinite(r[key]))&&r.width>0&&r.height>0,inside=(outer,r)=>rect(outer)&&rect(r)&&r.x>=outer.x&&r.y>=outer.y&&r.x+r.width<=outer.x+outer.width&&r.y+r.height<=outer.y+outer.height,overlap=(a,b)=>a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y;
 if(!dom?.ready||!before?.window||!after?.window||!dom.viewport||!['label','icon','stop'].includes(dom.fit)||!rect(dom.holder)||!rect(dom.footer)||dom.footer.height>28||dom.holder.height>dom.footer.height||!Array.isArray(dom.blockers)||!Array.isArray(dom.buttons)||dom.buttons.length!==2)return false;
 if(!after.window.visible||!after.window.focused||after.window.minimized||after.window.zoom!==1||after.browser?.privateMode!==false||after.browser?.held!==false||after.homeShare?.active!==true)return false;
 if(!rect(after.windowBounds)||JSON.stringify(before.windowBounds)!==JSON.stringify(after.windowBounds)||JSON.stringify(before.window)!==JSON.stringify(after.window)||JSON.stringify(before.panes)!==JSON.stringify(after.panes))return false;
 const viewport={x:0,y:0,width:dom.viewport.width,height:dom.viewport.height},content=after.window.contentBounds;
 if(content.width!==viewport.width||content.height!==viewport.height||!inside(viewport,dom.footer)||!inside(dom.footer,dom.holder)||!['footer-left','footer-right','desktops-button'].every(id=>dom.blockers.some(row=>row.id===id)))return false;
 if(dom.blockers.some(row=>!rect(row.bounds)||!inside(viewport,row.bounds)||overlap(dom.holder,row.bounds)))return false;
 if(!Array.isArray(after.panes)||after.panes.length!==2||dom.panes?.length!==2||new Set(dom.panes.map(p=>p.tabId)).size!==2||after.panes.some(pane=>{
  const r=dom.panes.find(row=>row.tabId===pane.tabId)?.bounds;if(!rect(r))return true;const expected={x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.x+r.width)-Math.round(r.x),height:Math.round(r.y+r.height)-Math.round(r.y)};
  return !pane.visible||!pane.parentVisible||!pane.attached||!pane.childAttached||!pane.cachedVisible||!inside(viewport,pane.actualBounds)||!rect(pane.clip)||JSON.stringify(pane.actualBounds)!==JSON.stringify(expected)||JSON.stringify(pane.clip)!==JSON.stringify(expected)||overlap(dom.holder,pane.actualBounds)||overlap(dom.holder,pane.clip);
 }))return false;
 const open=dom.buttons.find(button=>button.action==='open'),stop=dom.buttons.find(button=>button.action==='stop');
 if(!stop?.visible||stop.disabled||!stop.centerHit||stop.overflow||stop.bounds.width<24||stop.bounds.height<24||!stop.label||!inside(dom.holder,stop.bounds))return false;
 if(dom.fit==='stop')return open?.visible===false;
 return !!open?.visible&&!open.disabled&&open.centerHit&&!open.overflow&&!!open.label&&inside(dom.holder,open.bounds)&&!overlap(open.bounds,stop.bounds);
}
function sourceGeometryConsistent(before,shell,pages,after){
 const rect=r=>r&&['x','y','width','height'].every(key=>Number.isFinite(r[key])&&Math.abs(r[key])<=32768)&&r.width>0&&r.height>0,equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 if(!before||!after?.window||!after.browser||!after.homeShare||!Array.isArray(after.homeShare.snapshotPanes)||!shell?.ready||shell.flashOpen!==false||shell.privateMode!==false||shell.desktopSliding||shell.switching||shell.holdsNative||shell.modal||!shell.indicatorVisible||!Array.isArray(pages)||pages.length!==2||shell.panes?.length!==2)return false;
 if(after.window.zoom!==1||!after.window.visible||!after.window.focused||after.window.minimized||after.browser.held||after.browser.privateMode||after.browser.disposed||shell.desktopId!==after.browser.desktopId||!after.homeShare.active||!after.homeShare.allowed||!after.homeShare.snapshotEligible||after.homeShare.snapshotPanes.length!==2||before.panes?.length!==2||after.panes?.length!==2)return false;
 if(new Set(after.panes.map(p=>p.tabId)).size!==2||new Set(shell.panes.map(p=>p.tabId)).size!==2)return false;
 return after.panes.every((pane,index)=>{
  const dom=shell.panes.find(p=>p.tabId===pane.tabId),snapshot=after.homeShare.snapshotPanes.find(p=>p.tabId===pane.tabId),page=pages[index];
  if(!rect(dom?.bounds)||!rect(pane.bounds)||!rect(pane.clip)||!page?.viewport||page.regions?.length!==2)return false;
  const r=dom.bounds,expected={x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.x+r.width)-Math.round(r.x),height:Math.round(r.y+r.height)-Math.round(r.y)};
  return pane.zoom===1&&equal(before.panes[index],pane)&&equal(pane.bounds,expected)&&equal(pane.actualBounds,expected)&&equal(pane.clip,expected)&&equal(snapshot?.bounds,expected)&&equal(snapshot?.clip,expected)&&snapshot?.webContentsId===pane.webContentsId&&pane.desk===after.browser.desktopId&&pane.visible&&pane.parentVisible&&pane.cachedVisible&&pane.attached&&pane.childAttached&&!pane.destroyed&&page.viewport.width===expected.width&&page.viewport.height===expected.height&&page.regions.every(region=>rect(region.bounds)&&Array.isArray(region.rgb)&&region.rgb.length===3&&region.rgb.every(value=>Number.isFinite(value)&&value>=0&&value<=255));
 });
}
function peerPixelObservation(points,expectedSize){
 const state=globalThis.__mouse656RTC,canvas=document.getElementById('home-peer-canvas'),local=document.getElementById('home-local-canvas'),number=value=>Number.isFinite(value)?value:null;
 const metadata=value=>value?{width:number(value.width),height:number(value.height),byteLength:number(value.byteLength),images:Array.isArray(value.images)?value.images.slice(0,12).map(image=>({x:number(image.x),y:number(image.y),width:number(image.width),height:number(image.height),byteLength:number(image.byteLength)})):[]}:null;
 const diagnostic={at:Date.now(),hidden:document.hidden,visibilityState:document.visibilityState,focused:document.hasFocus(),sentBinaryBytes:number(state.sentBinaryBytes),receivedBinaryBytes:number(state.receivedBinaryBytes),sentFrames:number(state.sentFrames),receivedFrames:number(state.receivedFrames),lastSentFrame:metadata(state.lastSentFrame),lastReceivedFrame:metadata(state.lastReceivedFrame),peerCanvas:{hidden:canvas.hidden,width:canvas.width,height:canvas.height},localCanvas:{hidden:local.hidden,width:local.width,height:local.height},
  connections:state.pcs.slice(0,8).map(pc=>({connectionState:pc.connectionState,iceConnectionState:pc.iceConnectionState,signalingState:pc.signalingState})),channels:state.channels.slice(0,8).map(channel=>({state:channel.readyState,bufferedAmount:channel.bufferedAmount})),points:[]};
 let png=null,observed=null;
 const readable=!canvas.hidden&&canvas.width>0&&canvas.height>0&&canvas.width<=640&&canvas.height<=960;
 if(readable){const context=canvas.getContext('2d');diagnostic.points=points.slice(0,20).map(point=>({...point,actualRGBA:point.x>=0&&point.y>=0&&point.x<canvas.width&&point.y<canvas.height?[...context.getImageData(point.x,point.y,1,1).data]:null}));png=canvas.toDataURL('image/png');if(png.length>3500000)png=null;}
 // Received metadata remains evidence only. The expected geometry and RGB
 // probes always come from the independently observed actual source panes.
 if(readable&&state.lastReceivedFrame&&canvas.width===expectedSize.width&&canvas.height===expectedSize.height)observed={width:canvas.width,height:canvas.height,metadata:state.lastReceivedFrame,receivedFrames:state.receivedFrames,receivedBinaryBytes:state.receivedBinaryBytes,points:diagnostic.points,png};
 return{diagnostic,png,observed};
}
function clickTargetReadback(selector,hitTest){
 const element=document.querySelector(selector),rect=element=>{if(!element)return null;const r=element.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};},hit=hitTest(element,{}),label=selector==='#confirm-code'?element?.closest('label'):element;
 return{at:Date.now(),ready:hit.ready===true,x:hit.x??null,y:hit.y??null,reason:String(hit.reason||'').slice(0,100),viewport:{width:innerWidth,height:innerHeight},documentFocused:document.hasFocus(),visibilityState:document.visibilityState,hidden:document.hidden,scroll:{x:scrollX,y:scrollY},activeElement:{id:String(document.activeElement?.id||'').slice(0,100),tag:String(document.activeElement?.tagName||'').slice(0,30)},target:element?{id:element.id,tag:element.tagName,type:element.type||'',connected:element.isConnected,disabled:!!element.disabled,checked:element.type==='checkbox'?element.checked:null,bounds:rect(element),contextId:label?.id||'',contextBounds:rect(label)}:null};
}
function nativeClickPoint(dom,native,inset=16){
 const finite=value=>Number.isFinite(value),rect=r=>r&&['x','y','width','height'].every(key=>finite(r[key]))&&r.width>0&&r.height>0;
 if(!dom?.ready||!dom.viewport||!finite(dom.viewport.width)||!finite(dom.viewport.height)||!dom.target?.connected||dom.target.disabled||!dom.documentFocused||dom.hidden||!native?.owned||native.appActive===false||!native.visible||!native.surfaceVisible||!native.surfaceAttached||!native.focused||!native.contentsFocused||native.minimized||!rect(native.contentBounds)||!rect(native.surfaceBounds)||!finite(native.zoom)||native.zoom<=0||!finite(dom.x)||!finite(dom.y))return{ready:false,reason:'owned target/focus unavailable'};
 const surface=native.surfaceBounds,content=native.contentBounds,point={x:Math.round(content.x+surface.x+dom.x*native.zoom),y:Math.round(content.y+surface.y+dom.y*native.zoom)};
 const inside=(r,p,padding)=>p.x>=r.x+padding&&p.y>=r.y+padding&&p.x<r.x+r.width-padding&&p.y<r.y+r.height-padding;
 if(Math.abs(dom.viewport.width*native.zoom-surface.width)>1||Math.abs(dom.viewport.height*native.zoom-surface.height)>1)return{ready:false,point,reason:'native/DOM viewport differs'};
 if(!inside({x:content.x+surface.x,y:content.y+surface.y,width:surface.width,height:surface.height},point,inset)||!inside(content,point,inset))return{ready:false,point,reason:'target reaches native content edge'};
 return{ready:true,point,inset};
}
async function focusOwnedWindow({app,window,contents,ownedWindows,platform,until}){
 const ownedWindowFocused=ownedWindows.some(value=>value&&!value.isDestroyed()&&value.isFocused()),appActive=platform==='darwin'?app.isActive():null;
 const requestedActivation=platform==='darwin'?!appActive:!ownedWindowFocused;
 // Re-activating the already active application can queue its ordinary
 // activate/show-main handler after the peer window has reported focus.
 if(requestedActivation){app.focus({steal:true});if(platform==='darwin')await until(()=>app.isActive(),'656 application activation');}
 window.show();window.focus();contents.focus();
 await until(()=>window.isFocused()&&contents.isFocused()&&(platform!=='darwin'||app.isActive()),'656 native focus');
 return{ownedWindowFocused,appActive,requestedActivation};
}
function stableClickPreparation(first,second,inset=16){
 const shape=native=>JSON.stringify([native?.appActive,native?.windowBounds,native?.contentBounds,native?.surfaceBounds,native?.offset,native?.zoom,native?.surfaceKind]);
 const target=value=>JSON.stringify([value.dom.x,value.dom.y,value.dom.viewport,value.dom.scroll,value.dom.target]);
 if(!Number.isFinite(first?.dom?.animationFrame)||!Number.isFinite(second?.dom?.animationFrame)||second.dom.animationFrame<=first.dom.animationFrame)return false;
 for(const value of [first,second])if(!nativeClickPoint(value.dom,value.beforeNative,inset).ready||!nativeClickPoint(value.dom,value.native,inset).ready||shape(value.beforeNative)!==shape(value.native))return false;
 return shape(first.native)===shape(second.native)&&target(first)===target(second);
}
function observeOwnedFocus({app,windows,platform,events,now=Date.now}){
 const owned=[...new Set(windows.filter(value=>value&&!value.isDestroyed()))],listeners=[];
 const record=(type,window=null)=>{if(events.length>=32)return;events.push({type,at:now(),windowId:window?.id??null,appActive:platform==='darwin'?app.isActive():null,windows:owned.map(value=>({id:value.id,destroyed:value.isDestroyed(),focused:!value.isDestroyed()&&value.isFocused(),visible:!value.isDestroyed()&&value.isVisible()}))});};
 const activate=()=>record('app-activate');app.on('activate',activate);listeners.push([app,'activate',activate]);
 for(const window of owned)for(const type of ['focus','blur']){const callback=()=>record('window-'+type,window);window.on(type,callback);listeners.push([window,type,callback]);}
 record('before-preparation');return()=>{for(const [emitter,type,callback]of listeners)emitter.removeListener(type,callback);};
}
function observeClickTarget(selector,ticket){
 const expected=document.querySelector(selector),capture=event=>{
  const value={ticket,selector,type:event.type,trusted:event.isTrusted,matches:!!expected&&(event.target===expected||expected.contains(event.target)),at:Date.now(),x:event.clientX,y:event.clientY,button:event.button,target:{id:String(event.target?.id||'').slice(0,100),tag:String(event.target?.tagName||'').slice(0,30)}};
  console.info((event.type==='click'?'MOUSE_656_INPUT ':'MOUSE_656_POINTER ')+JSON.stringify(value));
 };
 const types=['pointerdown','pointerup','mousedown','mouseup','click'];for(const type of types)document.addEventListener(type,capture,{capture:true,...(type==='click'?{once:true}:{})});
 (globalThis.__mouse656ClickObservers||=new Map()).set(ticket,()=>{for(const type of types)document.removeEventListener(type,capture,true);globalThis.__mouse656ClickObservers.delete(ticket);});
}
function recordClickConsole(row,ticket,receivedAt,args){
 const message=args.map(value=>typeof value==='string'?value:value?.message).find(value=>value?.startsWith('MOUSE_656_INPUT ')||value?.startsWith('MOUSE_656_POINTER '));if(!message)return;
 try{const value=JSON.parse(message.slice(message.indexOf(' ')+1));if(value.ticket!==ticket)return;const target=message.startsWith('MOUSE_656_INPUT ')?row.events:row.pointerEvents;
  if(target.length<32){const {at:rendererAt,...event}=value;target.push({...event,rendererAt,receivedAt});}
 }catch{}
}
async function run(ctx){
 const electron=require('electron'),{screen,nativeImage,safeStorage}=electron;
 const {createFixture,pageHTML,bounded,sleep,sha256,fixtureWindowBounds,closeFixtureServer}=require('./mouse-631-smoke-helpers.cjs');
 const {screenCropGeometry,cornerBackground}=require('./mouse-628-ui-smoke.cjs');
 const {staticShellReadback,nativeStaticFrameMatch}=require('./mouse-smoke-frames.cjs');
 const {nativeHitTarget}=require('./mouse-smoke-hit-target.cjs');
 const {FlashService}=require('./mouse-flash.cjs'),{loadIdentity}=require('./mouse-flash-identity.cjs');
 const {app,win,browser,privateMode,flashService,globalCapture}=ctx;
 const startedAt=Date.now(),budgetMs=240000;
 let fixture,native,server,peer,error,previousBeforeLoad;
 const facts={schema:1,version:app.getVersion(),platform:process.platform,arch:process.arch,packaged:app.isPackaged,executable:process.execPath,pid:process.pid,profile:path.resolve(app.getPath('userData')),startedAt,
  source:{sha:process.env.MOUSE_656_SOURCE_SHA||process.env.GITHUB_SHA||'',runId:process.env.MOUSE_656_SOURCE_RUN||process.env.GITHUB_RUN_ID||'',attempt:process.env.MOUSE_656_SOURCE_ATTEMPT||process.env.GITHUB_RUN_ATTEMPT||''},execution:{sha:process.env.GITHUB_SHA||'',runId:process.env.GITHUB_RUN_ID||'',attempt:process.env.GITHUB_RUN_ATTEMPT||''},fixture:'owned loopback pages and two independent OS-protected device identities in one installed process',physicalUserDevicesVerified:false,ok:false,nativeInputs:[],themes:[],captures:[]};
 const save=()=>bounded(fs.writeFile(REPORT,JSON.stringify(facts,null,2)+'\n'),3000,'656 receipt');
 const watchdog=setTimeout(()=>{facts.error={stage:facts.stage,message:'Fixed 656 native budget exceeded'};void save().finally(()=>app.exit(1));},budgetMs);
 const stage=async(name,work)=>{facts.stage=name;await save();console.log('MOUSE_656_FLASH_STAGE '+name);return work();};
 const execute=(contents,source)=>bounded(contents.executeJavaScript(source),12000,'656 renderer readback');
 const hostJS=source=>execute(flashService.window.webContents,source),peerJS=source=>execute(peer.window.webContents,source);
 const shellReady=async()=>{try{return await fixture.js('document.documentElement.dataset.mouseReady==="true"&&!!globalThis.MouseTest');}catch{return false;}};
 const ownedWindows=()=>[win,peer?.window?.parentWindow||peer?.window].filter(Boolean);
 async function focus(window,contents,deadline=Math.min(fixture.deadline,performance.now()+10000)){
  const until=(predicate,label)=>{const left=deadline-performance.now();if(left<=0)throw Error('656 focus preparation deadline exhausted');return fixture.until(()=>performance.now()<deadline&&predicate(),label,left);};
  return focusOwnedWindow({app,window,contents,ownedWindows:ownedWindows(),platform:process.platform,until});
 }
 async function click(selector,{service=null}={}){
  const window=service?.window?.parentWindow||service?.window||win,contents=service?.window?.webContents||win.webContents,ticket=randomBytes(8).toString('hex');
  const row={selector,action:'click',pid:process.pid,source:process.platform==='win32'?'User32':'CGEvent',webContentsId:contents.id,windowId:window.id,surface:service===flashService?'main-flash':service===peer?'peer-flash':'main-shell',startedAt:Date.now(),events:[],pointerEvents:[],nativeMouseEvents:[],focusEvents:[]};facts.nativeInputs.push(row);
  const issue=error=>({name:String(error?.name||'Error').slice(0,80),message:String(error?.message||error).slice(0,300)}),remaining=()=>Math.max(0,fixture.deadline-performance.now());
  function nativeState(){
   try{const contentBounds=window.getContentBounds(),offset=service?.window?.view?.getBounds()||{x:0,y:0},owned=service?service.window?.webContents===contents&&(service.window.parentWindow||service.window)===window:window===win&&win.webContents===contents;
    return{at:Date.now(),appActive:process.platform==='darwin'?app.isActive():null,owned:!!owned&&!window.isDestroyed()&&!contents.isDestroyed(),visible:window.isVisible(),surfaceKind:service?.window?.view?'native-view':'window-content',surfaceVisible:service?.window?.view?service.window.view.getVisible():window.isVisible(),surfaceAttached:service?.window?.view?window.contentView.children.includes(service.window.view):owned,focused:window.isFocused(),contentsFocused:contents.isFocused(),minimized:window.isMinimized(),windowBounds:window.getBounds(),contentBounds,offset,surfaceBounds:{x:offset.x,y:offset.y,width:offset.width??contentBounds.width,height:offset.height??contentBounds.height},zoom:contents.getZoomFactor()};
   }catch(error){return{error:issue(error)};}
  }
  const script='('+clickTargetReadback.toString()+')('+JSON.stringify(selector)+',('+nativeHitTarget.toString()+'))';
  const read=cap=>{const ms=Math.min(cap,remaining());if(ms<=0)return Promise.reject(Error('656 input observation deadline exhausted'));return bounded(contents.executeJavaScript(script),ms,'656 input target observation');};
  async function after(cap=500){const value={beforeNative:nativeState()};try{value.dom=await read(cap);}catch(error){value.error=issue(error);}value.native=nativeState();return value;}
  async function cropTarget(phase,cap=4500){
   // Only this owned checkbox/label is captured. The invitation textarea,
   // SAS and session material elsewhere in the peer window are excluded.
   if(selector!=='#confirm-code'||service!==peer)return null;
   const observed=phase==='failure'?row.after:row.pre,state=observed?.native,dom=observed?.dom,context=dom?.target?.contextBounds;
   const captureEnd=Math.min(fixture.deadline,performance.now()+Math.max(0,cap)),captureRemaining=()=>Math.max(0,captureEnd-performance.now());
   if(!state||!context||dom.target.contextId!=='confirm-code-label'||!nativeClickPoint(dom,state,0).ready||captureRemaining()<=0)return{skipped:'no bounded current visible checkbox target'};
   try{
    const left=Math.max(0,context.x),top=Math.max(0,context.y),width=Math.min(640/state.zoom,context.x+context.width-left,dom.viewport.width-left),height=Math.min(180/state.zoom,context.y+context.height-top,dom.viewport.height-top);assert.ok(width>0&&height>0);
    const display=screen.getDisplayMatching(window.getBounds()),target={x:state.contentBounds.x+state.surfaceBounds.x+left*state.zoom,y:state.contentBounds.y+state.surfaceBounds.y+top*state.zoom,width:width*state.zoom,height:height*state.zoom};
    const frame=await bounded(globalCapture.acquire(display),Math.min(4500,captureRemaining()),'656 owned checkbox OS pixels');assert.equal(frame.kind,'screen');assert.ok(frame.backend);
    const fresh=await after(Math.min(500,captureRemaining())),captureGeometry=value=>JSON.stringify([value?.dom?.target?.bounds,value?.dom?.target?.contextBounds,value?.dom?.viewport,value?.native?.contentBounds,value?.native?.surfaceBounds,value?.native?.windowBounds,value?.native?.zoom]);
    if(!nativeClickPoint(fresh.dom,fresh.native,0).ready||fresh.dom.target.contextId!=='confirm-code-label'||captureGeometry(fresh)!==captureGeometry(observed))return{skipped:'checkbox/native geometry changed during diagnostic capture'};
    const full=Buffer.from(frame.base.slice(frame.base.indexOf(',')+1),'base64'),screenPixelSize={width:full.readUInt32BE(16),height:full.readUInt32BE(20)},geometry=screenCropGeometry(display.bounds,target,screenPixelSize),png=nativeImage.createFromBuffer(full).crop(geometry.cropPixels).toPNG({scaleFactor:1}),filename='mouse-656-flash-input-'+facts.nativeInputs.length+'-'+phase+'.png';
    assert.ok(captureRemaining()>0,'656 target PNG stays within observation budget');await bounded(fs.writeFile(filename,png),Math.min(3000,captureRemaining()),'656 target PNG');
    return{filename,sha256:sha256(png),pixelSize:{width:png.readUInt32BE(16),height:png.readUInt32BE(20)},source:'globalCapture.acquire(display), owned checkbox label crop only',kind:frame.kind,backend:frame.backend,pid:process.pid,at:Date.now(),displayBounds:display.bounds,screenPixelSize,target,cropPixels:geometry.cropPixels};
   }catch(error){return{error:issue(error)};}
  }
  const observe=(event,...args)=>recordClickConsole(row,ticket,Date.now(),[event,...args]);
  const mouseListeners=[],stopFocusObservation=observeOwnedFocus({app,windows:ownedWindows(),platform:process.platform,events:row.focusEvents});
  contents.on('console-message',observe);
  for(const observed of [...new Set([win.webContents,flashService.window?.webContents,peer?.window?.webContents].filter(value=>value&&!value.isDestroyed()))]){
   const listener=(_event,input)=>{if(row.nativeMouseEvents.length<32)row.nativeMouseEvents.push({webContentsId:observed.id,at:Date.now(),type:String(input?.type||'').slice(0,40),x:input?.x??null,y:input?.y??null,button:input?.button??null,clickCount:input?.clickCount??null});};observed.on('before-mouse-event',listener);mouseListeners.push([observed,listener]);
  }
  try{
   const prepareDeadline=Math.min(fixture.deadline,performance.now()+10000);
   const prepareRead=source=>{const left=Math.min(remaining(),prepareDeadline-performance.now());if(left<=0)throw Error('656 input preparation deadline exhausted');return bounded(contents.executeJavaScript(source),left,'656 input frame preparation');};
   row.activation=await focus(window,contents,prepareDeadline);
   await prepareRead(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({block:'center',inline:'nearest'});new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))`);
   await prepareRead('('+observeClickTarget.toString()+')('+JSON.stringify(selector)+','+JSON.stringify(ticket)+')');
   const frameScript='new Promise(resolve=>requestAnimationFrame(animationFrame=>resolve({...('+script+'),animationFrame})))';
   async function frameRead(){const beforeNative=nativeState(),dom=await prepareRead(frameScript);return{beforeNative,dom,native:nativeState()};}
   async function prepare(){return fixture.until(async()=>{const first=await frameRead(),second=await frameRead(),point=nativeClickPoint(second.dom,second.native,service?16:0),stable=stableClickPreparation(first,second,service?16:0);row.pre={...second,point};row.preparation={first,second,stable};return stable&&point.ready&&performance.now()<prepareDeadline;},'656 stable owned focused inset target '+selector,Math.max(0,prepareDeadline-performance.now()));}
   await prepare();if(selector==='#confirm-code'&&service===peer)row.presentationBefore=row.pre;row.preCapture=await cropTarget('before',Math.min(4500,prepareDeadline-performance.now()));if(row.preCapture)await prepare();
   const prepared=row.pre;Object.assign(row,{point:prepared.point.point,clientPoint:{x:prepared.dom.x,y:prepared.dom.y},contentBounds:prepared.native.contentBounds,offset:prepared.native.offset,zoom:prepared.native.zoom,at:Date.now()});
   row.posted=await native.testClick(row.point.x,row.point.y);assert.equal(row.posted,true);
   await fixture.until(()=>row.events.some(event=>event.type==='click'&&event.trusted&&event.matches),'656 trusted click '+selector);
   row.observedAt=Date.now();row.after=await after();return row;
  }catch(error){row.error=issue(error);row.after=await after();row.failureCapture=await cropTarget('failure');try{await save();}catch(saved){row.diagnosticSaveError=issue(saved);}throw error;}
  finally{
   stopFocusObservation();
   for(const [observed,listener]of mouseListeners)observed.removeListener('before-mouse-event',listener);
   try{if(!contents.isDestroyed()&&remaining()>0)await bounded(contents.executeJavaScript('globalThis.__mouse656ClickObservers?.get('+JSON.stringify(ticket)+')?.()'),Math.min(500,remaining()),'656 remove passive pointer observer');}catch{}
   contents.removeListener('console-message',observe);
  }
 }
 async function installRTC(window){
  const preferences=window.webContents.getLastWebPreferences();assert.equal(preferences.sandbox,true);assert.equal(preferences.nodeIntegration,false);assert.equal(preferences.contextIsolation,true);
  await bounded(window.loadURL('about:blank'),12000,'656 observation frame');
  window.webContents.debugger.attach('1.3');await bounded(window.webContents.debugger.sendCommand('Page.enable'),5000,'656 observation Page');
  await bounded(window.webContents.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument',{source:'('+observeRTC.toString()+')()'}),5000,'656 RTC passive observer');
 }
 function nativeFlash(){
  const host=flashService.window,wc=host.webContents,prefs=wc.getLastWebPreferences();
  return{webContentsId:wc.id,parentWindowId:host.parentWindow.id,mainWindowId:win.id,bounds:host.view.getBounds(),visible:host.view.getVisible(),attached:win.contentView.children.includes(host.view),sandbox:prefs.sandbox,nodeIntegration:prefs.nodeIntegration,contextIsolation:prefs.contextIsolation,url:wc.getURL()};
 }
 async function captureFlash(theme){
  await focus(win,flashService.window.webContents);
  await hostJS('scrollTo(0,0);new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  const display=screen.getDisplayMatching(win.getBounds()),contentBounds=win.getContentBounds(),filename='mouse-656-flash-'+theme+'.png';
  await native.testPointer(contentBounds.x+4,contentBounds.y+contentBounds.height-4);
  const attempts=[];let selected,reference;
  for(let attempt=1;attempt<=6;attempt++){
   const state=await hostJS('('+flashReadback.toString()+')()'),nativeState=nativeFlash();
   reference=await bounded(staticShellReadback(flashService.window.webContents),4500,'656 Flash reference');
   const captured=await bounded(globalCapture.acquire(display),4500,'656 native Flash display');assert.equal(captured.kind,'screen');assert.ok(captured.backend);
   const full=Buffer.from(captured.base.slice(captured.base.indexOf(',')+1),'base64'),screenPixelSize={width:full.readUInt32BE(16),height:full.readUInt32BE(20)},geometry=screenCropGeometry(display.bounds,contentBounds,screenPixelSize),image=nativeImage.createFromBuffer(full).crop(geometry.cropPixels),png=image.toPNG({scaleFactor:1}),pixelSize={width:png.readUInt32BE(16),height:png.readUInt32BE(20)};
   const mapping={...geometry.mapping,originX:geometry.mapping.originX+nativeState.bounds.x*geometry.mapping.scaleX,originY:geometry.mapping.originY+nativeState.bounds.y*geometry.mapping.scaleY};
   const match=nativeStaticFrameMatch({reference,candidate:{...pixelSize,data:image.toBitmap({scaleFactor:1})},viewport:state.viewport,mapping,regions:state.regions,background:{...state.background,...cornerBackground(state.background.css)}});
   attempts.push({attempt,accepted:match.accepted,match});selected={png,full,row:{filename,sha256:sha256(png),pixelSize,displayFilename:filename.replace('.png','-display.png'),displaySha256:sha256(full),screenPixelSize,source:'globalCapture.acquire(display)',kind:'screen',backend:captured.backend,pid:process.pid,theme,contentBounds,geometry,flash:nativeState,readback:state,mapping,match,attempts}};
   if(match.accepted)break;await sleep(70);
  }
  await fs.writeFile(filename,selected.png);await fs.writeFile(selected.row.displayFilename,selected.full);
  const referenceFilename=filename.replace('.png','-reference.png');await fs.writeFile(referenceFilename,reference.png);selected.row.reference={filename:referenceFilename,sha256:sha256(reference.png),pixelSize:{width:reference.width,height:reference.height}};
  facts.captures.push(selected.row);await save();assert.equal(selected.row.match.accepted,true,'Actual OS pixels show all three production Flash actions');
 }
 async function indicatorGeometry(records){
  const started=performance.now(),end=Math.min(fixture.deadline,started+10000),original=win.getBounds(),workArea=screen.getDisplayMatching(original).workArea,minimum=win.getMinimumSize();
  const proof=facts.indicator={startedAt:Date.now(),minimumSize:minimum,workArea,originalBounds:original,layouts:[],restored:false};
  const widest=Math.floor(workArea.width),widths=[['minimum',minimum[0]],['normal',Math.min(1000,widest)],['wide',widest],['restored',original.width]];
  const nativeRead=()=>({...nativePixelGeometry({browser,win,homeShare:flashService.homeShare,records}),windowBounds:win.getBounds()});
  try{
   for(const [label,width]of widths){
    assert.ok(width>=minimum[0]&&width<=workArea.width,'Indicator window size remains achievable on this display');
    const requested=label==='restored'?original:{...original,x:Math.max(workArea.x,Math.min(original.x,workArea.x+workArea.width-width)),width};win.setBounds(requested);
    let latest;const left=()=>Math.max(0,end-performance.now());
    await fixture.until(async()=>{
     if(left()<=0)return false;const requestStartedAt=Date.now(),before=nativeRead();
     const dom=await bounded(win.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>resolve(('+indicatorReadback.toString()+')())))'),left(),'656 indicator DOM layout');
     const after=nativeRead();latest={label,requested,requestStartedAt,receivedAt:Date.now(),before,dom,after};proof.latest=latest;
     return left()>0&&JSON.stringify(after.windowBounds)===JSON.stringify(requested)&&indicatorLayoutReady(before,dom,after);
    },'656 actual indicator layout '+label,left());
    proof.layouts.push(latest);
   }
   assert.deepEqual(win.getBounds(),original);proof.restored=true;delete proof.latest;
  }finally{if(!proof.restored)win.setBounds(original);proof.completedAt=Date.now();proof.elapsedMs=performance.now()-started;}
 }
 async function states(){return{host:await hostJS('('+rtcReadback.toString()+')()'),peer:await peerJS('('+rtcReadback.toString()+')()')};}
 async function assertNoFrames(){const value=await states();for(const side of ['host','peer']){assert.equal(value[side].sentBinaryBytes,0);assert.equal(value[side].receivedBinaryBytes,0);assert.equal(value[side].sentFrames,0);assert.equal(value[side].peerCanvas.hidden,true);assert.equal(value[side].localCanvas.hidden,true);}assert.equal(flashService.homeShare.state().active,false);if(peer.context.homeSession!==null)assertUnissuedCaptureGrant(peer.context.homeSession);return value;}
 async function remotePixels(records,label){
  // Layout settling and decoded pixels share the original single 20 s budget.
  // This only observes existing native/layout work; it never requests layout,
  // focuses a window, captures another source frame or retries an action.
  const budget=pixelObservationBudget({deadline:fixture.deadline}),diagnostic={schema:1,label,timeoutMs:20000,startedAt:Date.now(),observations:0,samples:[],latest:{},ok:false};
  (facts.pixelObservations||=[]).push(diagnostic);
  let lastCanvas,observed,source,expectedSize,tiles,points;
  const issue=error=>({name:String(error?.name||'Error').slice(0,80),message:String(error?.message||error).slice(0,300)});
  const nativeRead=()=>{try{return nativePixelGeometry({browser,win,homeShare:flashService.homeShare,records});}catch(error){return{error:issue(error)};}};
  const read=(contents,script,cap=12000)=>{const remaining=Math.min(cap,budget.remaining());if(remaining<=0)return Promise.reject(Error('656 pixel observation deadline exhausted'));return bounded(contents.executeJavaScript(script),remaining,'656 passive pixel readback');};
  const shellScript='('+shellPixelGeometry.toString()+')('+JSON.stringify(records.map(record=>record.id))+')',pageScript='('+pagePixelGeometry.toString()+')()';
  async function sourceRead(){
   const before=nativeRead();diagnostic.latest.native=before;
   const result=await Promise.allSettled([read(win.webContents,shellScript),...records.map(record=>read(record.page.view.webContents,pageScript))]);
   const shell=result[0].status==='fulfilled'?result[0].value:{error:issue(result[0].reason)},pages=result.slice(1).map(item=>item.status==='fulfilled'?item.value:{error:issue(item.reason)}),after=nativeRead();
   Object.assign(diagnostic.latest,{shell,pages,native:after});
   const consistent=!before.error&&!after.error&&sourceGeometryConsistent(before,shell,pages,after);
   appendPixelObservation(diagnostic,{phase:'source-geometry',elapsedMs:budget.elapsed(),before,shell,pages,after,consistent});
   for(const item of result)if(item.status==='rejected')throw item.reason;
   return consistent&&budget.remaining()>0?{native:after,pages}:false;
  }
  async function extraReadback(){
   const work=[['host',flashService.window.webContents,'('+peerPixelObservation.toString()+')([],{}).diagnostic'],['shell',win.webContents,shellScript],...records.map((record,index)=>['page'+index,record.page.view.webContents,pageScript])];
   // Each optional renderer is independent and bounded inside the same budget.
   // A suspended hidden host cannot erase the synchronous native observation.
   await Promise.all(work.map(async([key,contents,script])=>{try{diagnostic.latest[key]={observedAt:Date.now(),value:await read(contents,script,500)};}catch(error){diagnostic.latest[key]={observedAt:Date.now(),error:issue(error)};}}));
  }
  try{
   const settled=await fixture.until(sourceRead,'656 shell/native source geometry '+label,budget.remaining());
   source=records.map((record,index)=>{const nativeState=fixture.nativeState(record),accepted=settled.native.panes[index];assert.deepEqual(nativeState.bounds,accepted.bounds);assert.deepEqual(record.page.captureGeometry.clip,accepted.clip);return{...nativeState,clip:{...accepted.clip},regions:settled.pages[index].regions};});
  const left=Math.min(...source.map(row=>row.clip.x)),top=Math.min(...source.map(row=>row.clip.y)),width=Math.max(...source.map(row=>row.clip.x+row.clip.width))-left,height=Math.max(...source.map(row=>row.clip.y+row.clip.height))-top;
  const scale=Math.min(1,640/width,960/height),size={width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale))};points=[];expectedSize=size;
  tiles=source.map(row=>{const x=Math.floor((row.clip.x-left)*scale),y=Math.floor((row.clip.y-top)*scale),right=Math.min(expectedSize.width,Math.max(x+1,Math.floor((row.clip.x+row.clip.width-left)*scale))),bottom=Math.min(expectedSize.height,Math.max(y+1,Math.floor((row.clip.y+row.clip.height-top)*scale)));return{x,y,width:right-x,height:bottom-y};});
  for(let index=0;index<source.length;index++)for(const region of source[index].regions)for(const offset of [{x:0,y:0},{x:-4,y:0},{x:4,y:0},{x:0,y:-3},{x:0,y:3}]){
   const row=source[index],tile=tiles[index],local={x:region.bounds.x+region.bounds.width/2+offset.x,y:region.bounds.y+region.bounds.height/2+offset.y};
   points.push({tabId:row.tabId,index:row.index,webContentsId:row.webContentsId,desk:row.desk,region:region.part,expectedRGB:region.rgb,tolerance:18,x:tile.x+Math.floor((local.x-(row.clip.x-row.bounds.x))*tile.width/row.clip.width),y:tile.y+Math.floor((local.y-(row.clip.y-row.bounds.y))*tile.height/row.clip.height)});
  }

   diagnostic.oracle={source,expectedSize,tiles,points};let nextExtra=0;
   await fixture.until(async()=>{
    diagnostic.latest.native=nativeRead();
    const extra=budget.elapsed()>=nextExtra?extraReadback():null;if(extra)nextExtra=budget.elapsed()+500;
    let sample;
    try{sample=await read(peer.window.webContents,'('+peerPixelObservation.toString()+')('+JSON.stringify(points)+','+JSON.stringify(expectedSize)+')');}
    finally{if(extra)await extra;diagnostic.latest.native=nativeRead();}
    diagnostic.latest.peer=sample.diagnostic;appendPixelObservation(diagnostic,{phase:'peer-pixels',elapsedMs:budget.elapsed(),peer:sample.diagnostic,native:diagnostic.latest.native});
    if(sample.png)lastCanvas={data:sample.png,pixelSize:{width:sample.diagnostic.peerCanvas.width,height:sample.diagnostic.peerCanvas.height},observedAt:sample.diagnostic.at,receivedFrames:sample.diagnostic.receivedFrames};
    observed=sample.observed;
    return budget.remaining()>0&&observed&&observed.png&&observed.metadata.images.length===2&&observed.points.length===20&&observed.points.every(p=>p.actualRGBA?.[3]===255&&p.actualRGBA.slice(0,3).every((value,index)=>Math.abs(value-p.expectedRGB[index])<=p.tolerance));
   },'656 actual peer decoded two-pane pixels '+label,budget.remaining());
   assert.deepEqual({width:observed.width,height:observed.height},expectedSize);
   assert.deepEqual(observed.metadata.images.map(({x,y,width,height})=>({x,y,width,height})),tiles,'The peer receives only the two actual visible native clips');
   const filename='mouse-656-flash-peer-'+label+'.png',png=Buffer.from(observed.png.slice(observed.png.indexOf(',')+1),'base64');delete observed.png;await fs.writeFile(filename,png);
   const row={filename,sha256:sha256(png),pixelSize:expectedSize,source:'decoded production peer canvas after direct RTC',pid:process.pid,peerWebContentsId:peer.window.webContents.id,sourcePanes:source,expectedTiles:tiles,...observed};facts.captures.push(row);diagnostic.ok=true;return row;
  }catch(error){diagnostic.error=issue(error);throw error;}
  finally{
   diagnostic.elapsedMs=budget.elapsed();diagnostic.finalNative=nativeRead();
   if(lastCanvas){const filename='mouse-656-flash-diagnostic-'+label+'-peer.png',png=Buffer.from(lastCanvas.data.slice(lastCanvas.data.indexOf(',')+1),'base64');diagnostic.lastCanvas={filename,sha256:sha256(png),pixelSize:lastCanvas.pixelSize,observedAt:lastCanvas.observedAt,receivedFrames:lastCanvas.receivedFrames};await bounded(fs.writeFile(filename,png),3000,'656 diagnostic canvas');}
   // Persist before stop/dispose/fixture cleanup changes the observed state.
   await save();
  }
 }
 async function idlePeer(label){
  await fixture.until(async()=>{const value=await peerJS('('+rtcReadback.toString()+')()');return value.peerCanvas.hidden;},'656 peer clears '+label,12000);
  const start=await peerJS('('+rtcReadback.toString()+')()'),at=Date.now();
  // A negative transmission assertion covers several 500 ms capture periods.
  // This never retries an action or turns a failed positive assertion into pass.
  while(Date.now()-at<1600){const value=await peerJS('('+rtcReadback.toString()+')()');assert.equal(value.receivedBinaryBytes,start.receivedBinaryBytes,'No late frame bytes after '+label);assert.equal(value.peerCanvas.hidden,true);await sleep(100);}
  return{durationMs:Date.now()-at,binaryBytes:start.receivedBinaryBytes,peerCanvasHidden:true};
 }
 try{
  assert.equal(app.isPackaged,true);assert.equal(app.getVersion(),VERSION);assert.equal(process.env.CI,'true');assert.ok((process.platform==='darwin'&&process.arch==='arm64')||(process.platform==='win32'&&process.arch==='x64'));assert.equal(facts.profile,path.resolve(process.env.MOUSE_TEST_PROFILE||''));assert.ok(flashService&&flashService.homeShare&&globalCapture);assert.equal(flashService.window,null);assert.equal(safeStorage.isEncryptionAvailable(),true);
  native=process.platform==='win32'?require('./mouse-windows-input.cjs').createWindowsInput():require('./mouse-native-menu.node');
  fixture=await createFixture({...ctx,nativeInput:native},'flash656',budgetMs-20000);
  previousBeforeLoad=flashService.beforeLoad;assert.equal(previousBeforeLoad,null);flashService.beforeLoad=installRTC;
  server=http.createServer((request,response)=>{const match=/^\/page\/([0-2])\/$/.exec(request.url);response.setHeader('content-type','text/html; charset=utf-8');response.end(pageHTML(match?Number(match[1]):0));});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
  const desk=fixture.bank.active,otherDesk=fixture.bank.items.find(item=>item.id!==desk).id;
  await fixture.switchDesk(otherDesk);const hidden=await fixture.open(origin+'/page/2/',2);await fixture.switchDesk(desk);
  const first=await fixture.open(origin+'/page/0/',0),second=await fixture.open(origin+'/page/1/',1),records=[first,second];await fixture.setLayout(records);
  facts.sourceDesk={id:desk,hiddenDeskId:otherDesk,visibleTabIds:records.map(row=>row.id),hiddenTabId:hidden.id,desktopIds:fixture.bank.items.map(row=>row.id),before:await Promise.all([...records,hidden].map(row=>fixture.identity(row)))};
  await stage('three-real-actions-light-dark',async()=>{
   for(const theme of ['light','dark']){
    if(await fixture.js('MouseTest.model.theme')!==theme)await click('#theme-button');await fixture.until(()=>fixture.js(`MouseTest.model.theme===${JSON.stringify(theme)}`),'656 theme '+theme);
    await click('#flash-button');await fixture.until(()=>flashService.window&&!flashService.window.isDestroyed()&&flashService.window.visible,'656 native Flash panel');
    await fixture.until(()=>hostJS('!!document.getElementById("local-device").textContent&&!document.getElementById("home-mode").disabled'),'656 Flash ready');
    const modes=[];
    for(const mode of ['send','receive','home']){await click('#'+mode+'-mode',{service:flashService});const value=await hostJS('('+flashReadback.toString()+')()');assert.deepEqual(value.modes.map(row=>row.label),['Отправить','Принять','Показать']);assert.equal(value.overflow,false);assert.equal(value.theme,theme);assert.equal(value.panel,true);for(const row of value.modes){assert.equal(row.disabled,false);assert.equal(row.pressed,String(row.mode===mode));assert.equal(row.panelVisible,row.mode===mode);assert.ok(row.bounds.x>=0&&row.bounds.x+row.bounds.width<=value.viewport.width+1&&row.bounds.height>=36);}modes.push(value);}
    const geometry=nativeFlash();assert.equal(geometry.sandbox,true);assert.equal(geometry.nodeIntegration,false);assert.equal(geometry.contextIsolation,true);assert.equal(geometry.attached,true);assert.equal(geometry.parentWindowId,win.id);
    assert.equal(flashService.context.homeSession,null);assert.equal(flashService.homeShare.state().active,false);assert.equal((await hostJS('('+rtcReadback.toString()+')()')).sentBinaryBytes,0);
    facts.themes.push({theme,modes,native:geometry});await captureFlash(theme);await click('#flash-sidebar-close');await fixture.until(async()=>!flashService.window.visible&&!await fixture.js('MouseTest.model.flashOpen'),'656 hide idle Flash');
   }
  });
  await stage('real-direct-peer-proof-and-independent-consent',async()=>{
   const directory=path.join(facts.profile,'owned-flash-656-peer');
   const identity=await loadIdentity({directory:path.join(directory,'identity'),name:'Mouse56 owned peer',protect:text=>safeStorage.encryptString(text),unprotect:bytes=>safeStorage.decryptString(bytes)});
   peer=new FlashService({electron,directory,identity,broker:flashService.broker,stunServers:flashService.stunServers.map(row=>row.urls),allowLoopback:true,beforeLoad:installRTC});await peer.open();
   peer.window.setBounds(fixtureWindowBounds(screen.getDisplayMatching(win.getBounds()).workArea,peer.window.getMinimumSize()));
   await fixture.until(()=>peerJS('!!document.getElementById("local-device").textContent'),'656 peer ready');
   await click('#flash-button');await fixture.until(()=>flashService.window.visible,'656 reopen real Flash');await click('#home-mode',{service:flashService});await click('#create-home-invite',{service:flashService});
   const invitation=await fixture.until(()=>hostJS('document.getElementById("invite-text").value'),'656 actual invite',45000);
   await click('#receive-mode',{service:peer});await click('#join-text',{service:peer});await peer.window.webContents.insertText(invitation);await fixture.until(()=>peerJS('!document.getElementById("join").disabled'),'656 invitation input');await click('#join',{service:peer});
   await fixture.until(async()=>await hostJS('!document.getElementById("peer-panel").hidden')&&await peerJS('!document.getElementById("peer-panel").hidden'),'656 real RTC proof',45000);
   const hostCode=await hostJS('document.getElementById("sas").textContent'),peerCode=await peerJS('document.getElementById("sas").textContent');assert.ok(hostCode.length>=16);assert.equal(hostCode,peerCode);
   const hostId=flashService.context.identity.identity.deviceId,peerId=peer.context.identity.identity.deviceId;assert.notEqual(hostId,peerId);assert.equal(flashService.context.provenPeers.get(peerId),identity.identity.publicKey);assert.equal(peer.context.provenPeers.get(hostId),flashService.context.identity.identity.publicKey);
   const transcript=flashService.context.provenTranscripts.get(peerId);assert.ok(/^[a-f0-9]{64}$/.test(transcript));assert.equal(peer.context.provenTranscripts.get(hostId),transcript);
   const candidates=await hostJS('(async()=>{const result=[];for(const pc of __mouse656RTC.pcs){const stats=await pc.getStats();for(const row of stats.values())if(row.type==="candidate-pair"&&row.state==="succeeded"&&row.nominated)result.push({local:stats.get(row.localCandidateId)?.candidateType,remote:stats.get(row.remoteCandidateId)?.candidateType,state:pc.connectionState});}return result;})()');assert.ok(candidates.length>0);assert.ok(candidates.every(row=>row.state==='connected'&&row.local&&row.remote&&row.local!=='relay'&&row.remote!=='relay'));
   facts.connection={hostDeviceId:hostId,peerDeviceId:peerId,transcriptHash:transcript,sasSha256:sha256(hostCode),candidateTypes:candidates,hostWebContentsId:flashService.window.webContents.id,peerWebContentsId:peer.window.webContents.id,osProtectedIdentities:true};
   facts.consent={before:await assertNoFrames()};
   await click('#confirm-code',{service:flashService});await click('#home-accept',{service:flashService});await fixture.until(()=>!!flashService.context.homeSession,'656 owner session consent');facts.consent.ownerOnly=await assertNoFrames();assert.equal(peer.context.homeSession,null);
   await click('#confirm-code',{service:peer});await click('#home-accept',{service:peer});await fixture.until(async()=>await hostJS('document.getElementById("home-accept").hidden')&&await peerJS('document.getElementById("home-accept").hidden'),'656 mutual session consent');facts.consent.both=await assertNoFrames();assert.equal(facts.consent.both.host.homeStartDisabled,false);assert.equal(facts.consent.both.peer.homeStartDisabled,true);
  });
  await stage('explicit-start-reveals-same-desk-and-transmits-real-panes',async()=>{
   const context=flashService.context,wc=flashService.window.webContents.id;
   await click('#home-start',{service:flashService});await fixture.until(async()=>!flashService.window.visible&&!await fixture.js('MouseTest.model.flashOpen')&&await fixture.js('!document.getElementById("home-share-indicator").hidden'),'656 current desk revealed');
   assert.equal(flashService.context,context);assert.equal(flashService.window.webContents.id,wc);assert.equal(flashService.homeShare.state().active,true);assert.equal(fixture.bank.active,desk);assert.deepEqual(fixture.bank.items.map(row=>row.id),facts.sourceDesk.desktopIds);facts.sourceDesk.hiddenNative=hiddenPaneState(hidden,{browser,win,bank:fixture.bank,desk:otherDesk});
   await indicatorGeometry(records);
   const shot=await remotePixels(records,'two-panes');facts.sharing={sameContext:true,sameWebContentsId:wc,flashHidden:true,indicatorVisible:true,deskId:desk,hiddenPaneExcluded:true,remoteCapture:shot.filename};
   facts.captures.push(await fixture.captureContent('mouse-656-flash-current-desk.png',records));
   const transport=await states();assert.equal(transport.peer.localCanvas.hidden,true);assert.equal(transport.peer.sentBinaryBytes,0);assertUnissuedCaptureGrant(peer.context.homeSession);assert.ok(transport.host.sentFrames>=1&&transport.peer.receivedFrames>=1);assert.ok(transport.host.maxBinaryMessageBytes<=16384&&transport.peer.maxBinaryMessageBytes<=16384);facts.transport=transport;
  });
  await stage('reopen-and-stop-with-real-native-controls',async()=>{
   const wc=flashService.window.webContents.id;await click('#home-share-indicator .home-share-open');await fixture.until(()=>flashService.window.visible,'656 indicator reopens Flash');assert.equal(flashService.window.webContents.id,wc);await click('#home-stop',{service:flashService});await fixture.until(()=>!flashService.homeShare.state().active,'656 native stop revokes');facts.stopped=await idlePeer('owner stop');
   assert.equal(flashService.context.homeSession.grantId,null);await fixture.until(()=>hostJS('!document.getElementById("home-start").hidden&&!document.getElementById("home-start").disabled'),'656 restart needs another explicit click');
   await click('#home-start',{service:flashService});await fixture.until(async()=>!flashService.window.visible&&!await fixture.js('MouseTest.model.flashOpen'),'656 second explicit reveal');await remotePixels(records,'explicit-restart');
  });
  await stage('direct-footer-stop-and-explicit-restart',async()=>{
   const context=flashService.context,wc=flashService.window.webContents.id;
   await click('#home-share-indicator .home-share-stop');await fixture.until(async()=>!flashService.homeShare.state().active&&await fixture.js('document.getElementById("home-share-indicator").hidden'),'656 direct footer stop revokes');
   assert.equal(flashService.context,context);assert.equal(flashService.window.webContents.id,wc);assert.equal(flashService.window.visible,false);
   facts.directStopped={...await idlePeer('footer stop'),flashHidden:true,indicatorHidden:true,sameContext:true,sameWebContentsId:wc};
   assert.equal(flashService.context.homeSession.grantId,null);
   await click('#flash-button');await fixture.until(()=>flashService.window.visible,'656 explicit reopen after footer stop');assert.equal(flashService.window.webContents.id,wc);
   await fixture.until(()=>hostJS('!document.getElementById("home-start").hidden&&!document.getElementById("home-start").disabled'),'656 footer stop requires another explicit start');
   assert.equal(flashService.homeShare.state().active,false);await click('#home-start',{service:flashService});await fixture.until(async()=>!flashService.window.visible&&!await fixture.js('MouseTest.model.flashOpen'),'656 explicit start after footer stop');await remotePixels(records,'footer-restart');
  });
  await stage('private-boundary-revokes-and-never-auto-resumes',async()=>{
   await click('#private-button');await fixture.until(async()=>!!privateMode.current&&!privateMode.busy&&await shellReady(),'656 real private mode',20000);
   assert.equal(flashService.homeShare.state().active,false);assert.equal(await fixture.js('MouseTest.model.privateMode'),true);assert.equal(await fixture.js('document.getElementById("flash-button").disabled'),true);const stopped=await idlePeer('private boundary');
   const blocked=await fixture.js('MouseNative.openFlash().then(()=>false,()=>true)');assert.equal(blocked,true,'The normal Flash entry is unavailable in private mode');
   await click('#private-button');await fixture.until(async()=>!privateMode.current&&!privateMode.busy&&await shellReady(),'656 return normal',20000);assert.equal(flashService.homeShare.state().active,false);assert.equal(await fixture.js('document.getElementById("home-share-indicator").hidden'),true);
   facts.privacy={enteredViaNative:true,flashDisabled:true,nativeOpenRefused:blocked,stop:stopped,returnedNormal:true,autoResumed:false};
   facts.sourceDesk.after=await Promise.all([...records,hidden].map(row=>fixture.identity(row)));for(let i=0;i<facts.sourceDesk.before.length;i++)fixture.assertIdentity(facts.sourceDesk.before[i],facts.sourceDesk.after[i]);
   assert.deepEqual(fixture.bank.items.map(row=>row.id),facts.sourceDesk.desktopIds);assert.equal(fixture.bank.active,desk);
  });
 }catch(caught){error=caught;facts.error={stage:facts.stage,message:String(caught.message||caught).slice(0,1200)};if(caught.capture)facts.captures.push(caught.capture);}
 finally{
  flashService.beforeLoad=previousBeforeLoad??null;
  try{await bounded(flashService.pause(),12000,'656 host cleanup');if(peer)await bounded(peer.dispose(),12000,'656 peer cleanup');if(privateMode.current){await bounded(privateMode.toggle(),15000,'656 leave owned private fixture');}if(fixture)facts.cleanup=await bounded(fixture.cleanup(),20000,'656 page fixture cleanup');if(server)await bounded(closeFixtureServer(server),3000,'656 fixture server close');}
  catch(cleanupError){error??=cleanupError;facts.cleanupError=String(cleanupError.message||cleanupError).slice(0,600);}
  clearTimeout(watchdog);facts.completedAt=Date.now();facts.elapsedMs=facts.completedAt-startedAt;facts.ok=!error;await save();
 }
 if(error){console.error('MOUSE_656_FLASH_NATIVE_FAIL '+facts.stage+': '+facts.error?.message);app.exit(1);return;}
 console.log(MARKER);console.log('MOUSE_SMOKE_EXIT_REQUESTED '+JSON.stringify({pid:process.pid,code:0,mode:'--mouse-656-flash-smoke'}));app.exit(0);
}
module.exports=run;module.exports.hiddenPaneState=hiddenPaneState;module.exports.assertUnissuedCaptureGrant=assertUnissuedCaptureGrant;module.exports.constants={VERSION,REPORT,MARKER};
Object.assign(module.exports,{appendPixelObservation,pixelObservationBudget,shellPixelGeometry,pagePixelGeometry,nativePixelGeometry,indicatorReadback,indicatorLayoutReady,sourceGeometryConsistent,peerPixelObservation,clickTargetReadback,nativeClickPoint,focusOwnedWindow,stableClickPreparation,observeOwnedFocus,observeClickTarget,recordClickConsole});
