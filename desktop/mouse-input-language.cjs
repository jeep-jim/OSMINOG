'use strict';
// Local OS input-source metadata and one-use, consent-bound page corrections.
// Text is neither persisted nor logged. Guest documents get no callable API.
const {randomUUID}=require('node:crypto');
const {homeShellGuard}=require('./mouse-home-native-guard.cjs');
const CONTROL='mouse:input-language',STATE='mouse:input-language-state',SUGGESTION='mouse:input-suggestion';
const PROPOSAL='mouse:input-correction-proposal',GEOMETRY='mouse:input-correction-geometry',COMMAND='mouse:input-correction-command',RESULT='mouse:input-correction-result',FOCUS='mouse:input-focus';
const TOKEN=/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const MAX_WORD=4096,RESULT_MS=3000;
const plain=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
const webURL=value=>{try{return['http:','https:'].includes(new URL(value).protocol);}catch{return false;}};
const unavailable=(platform,reason)=>({available:false,platform,currentId:'',layouts:[],reason});
function cleanState(raw,platform){
 if(!plain(raw)||!Array.isArray(raw.layouts))return unavailable(platform,'input-sources-unavailable');
 const seen=new Set(),layouts=[];
 for(const item of raw.layouts.slice(0,128)){
  if(!plain(item)||typeof item.id!=='string'||!item.id||item.id.length>512||/[\x00-\x1f]/.test(item.id)||seen.has(item.id))continue;
  seen.add(item.id);layouts.push({id:item.id,label:typeof item.label==='string'?item.label.slice(0,256):item.id,language:typeof item.language==='string'?item.language.slice(0,64):'',active:false});
 }
 const currentId=typeof raw.currentId==='string'&&seen.has(raw.currentId)?raw.currentId:'';
 for(const item of layouts)item.active=item.id===currentId;
 return{available:raw.available===true&&!!currentId&&layouts.length>0,platform,currentId,layouts,reason:raw.available===true&&currentId?'':typeof raw.reason==='string'&&raw.reason?raw.reason.slice(0,100):'input-sources-unavailable'};
}
function createAdapter({platform=process.platform,env=process.env,native,load=()=>require(platform==='darwin'?'./mouse-native-menu.node':'./mouse-platform.node'),windowHandle=()=>undefined,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}={}){
 let loaded=native,attempted=!!native;
 function module(){if(!attempted){attempted=true;try{loaded=load();}catch{loaded=null;}}return loaded;}
 function state(){
  if(!['darwin','win32','linux'].includes(platform))return unavailable(platform,'platform-unavailable');
  if(platform==='linux'&&(env.WAYLAND_DISPLAY||env.XDG_SESSION_TYPE==='wayland'))return unavailable(platform,'wayland-unavailable');
  try{const addon=module();if(typeof addon?.inputLanguageState!=='function')return unavailable(platform,'native-service-unavailable');return cleanState(addon.inputLanguageState(windowHandle()),platform);}catch{return unavailable(platform,'input-sources-unavailable');}
 }
 async function select(id,{check=()=>{}}={}){
  check();const before=state();check();if(!before.available)return{...before,ok:false};
  if(typeof id!=='string'||!before.layouts.some(item=>item.id===id))return{...before,ok:false,reason:'input-source-not-installed'};
  if(before.currentId===id)return{...before,ok:true};
  check();let requested=false;try{requested=module()?.selectInputLanguage(windowHandle(),id)===true;}catch{}
  if(!requested)return{...state(),ok:false,reason:'input-source-selection-rejected'};
  // Windows posts to the focused UI thread; read back the actual OS result.
  // A successful request alone is never presented as a completed switch.
  for(let attempt=0;attempt<10;attempt++){
   check();
   const value=state();if(value.available&&value.currentId===id)return{...value,ok:true};
   await wait(50);
  }
  check();
  return{...state(),ok:false,reason:'input-source-selection-unconfirmed'};
 }
 return{state,select};
}
function cleanAnchor(value){
 const keys=['x','y','width','height','viewportWidth','viewportHeight','offsetX','offsetY','scale'];
 if(!plain(value)||Object.keys(value).length!==keys.length||!keys.every(key=>Number.isFinite(value[key])&&Math.abs(value[key])<=32768)||value.width<1||value.height<1||value.viewportWidth<1||value.viewportHeight<1||value.offsetX<0||value.offsetY<0||value.scale<.25||value.scale>5)return null;
 return Object.fromEntries(keys.map(key=>[key,value[key]]));
}
function projectAnchor(anchor,{view,parent=null,viewport,zoom=1,shellZoom=1}){
 const raw=cleanAnchor(anchor),rect=value=>plain(value)&&['x','y','width','height'].every(key=>Number.isFinite(value[key])&&Math.abs(value[key])<=32768)&&value.width>0&&value.height>0;
 if(!raw||!rect(view)||parent&&!rect(parent)||!rect(viewport)||![zoom,shellZoom].every(value=>Number.isFinite(value)&&value>=.25&&value<=5))return null;
 // CSS pixels in the guest are not DIP or shell CSS pixels. A stale viewport
 // after a grid resize/zoom cannot position an older field in another pane.
 if(Math.abs(raw.viewportWidth*zoom-view.width)>2*zoom||Math.abs(raw.viewportHeight*zoom-view.height)>2*zoom)return null;
 const origin={x:view.x+(parent?.x||0),y:view.y+(parent?.y||0)},visible={x:Math.max(origin.x,parent?.x??origin.x,viewport.x),y:Math.max(origin.y,parent?.y??origin.y,viewport.y)};
 visible.width=Math.min(origin.x+view.width,parent?parent.x+parent.width:Infinity,viewport.x+viewport.width)-visible.x;
 visible.height=Math.min(origin.y+view.height,parent?parent.y+parent.height:Infinity,viewport.y+viewport.height)-visible.y;
 if(visible.width<1||visible.height<1)return null;
 const factor=zoom*raw.scale,field={x:origin.x+(raw.x-raw.offsetX)*factor,y:origin.y+(raw.y-raw.offsetY)*factor,width:raw.width*factor,height:raw.height*factor};
 const left=Math.max(field.x,visible.x),top=Math.max(field.y,visible.y),right=Math.min(field.x+field.width,visible.x+visible.width),bottom=Math.min(field.y+field.height,visible.y+visible.height);
 if(right-left<1||bottom-top<1)return null;
 const css=value=>Object.fromEntries(Object.entries(value).map(([key,n])=>[key,n/shellZoom]));
 return{field:css({x:left,y:top,width:right-left,height:bottom-top}),viewport:css(visible)};
}
function proposal(value,convert,{anchored=false}={}){
 if(!plain(value)||Object.keys(value).some(key=>!['token','original','replacement','from','to',...(anchored?['anchor']:[])].includes(key))||!TOKEN.test(value.token||'')||![value.from,value.to].every(x=>['en','ru','de','fr','he','el'].includes(x))||value.from===value.to)return null;
 if(typeof value.original!=='string'||typeof value.replacement!=='string'||!value.original||value.original.length>MAX_WORD||!value.replacement||value.replacement.length>MAX_WORD||/[\r\n\x00]/.test(value.original+value.replacement)||value.original===value.replacement)return null;
 try{if(convert(value.original,value.from,value.to)!==value.replacement){
  const split=anchored&&require('./mouse/input-correction.js').segmented(value.original);
  if(!split||split.from!==value.from||split.to!==value.to||split.replacement!==value.replacement)return null;
 }}catch{return null;}
 const anchor=anchored?cleanAnchor(value.anchor):null;if(anchored&&!anchor)return null;
 return{token:value.token,original:value.original,replacement:value.replacement,from:value.from,to:value.to,...(anchored?{anchor}:{})};
}
// A page is a native child above the shell. Keep the correction in its own
// sandboxed sibling, without moving or resizing the focused page.
function correctionPanel(win,choose,source){
 const {WebContentsView}=require('electron');
 const view=new WebContentsView({webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false,preload:require('node:path').join(__dirname,'mouse-correction-preload.cjs'),partition:'mouse-layout-preview'}});
 const wc=view.webContents,root=win.contentView;
 view.setVisible(false);view.setBackgroundColor('#00000000');
 wc.setWindowOpenHandler(()=>({action:'deny'}));
 wc.on('will-navigate',event=>event.preventDefault());
 const html=`<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
 <style>*{box-sizing:border-box}body{margin:0;background:#422f61;color:white;font:13px system-ui;padding:11px 14px;height:100vh;display:flex;flex-direction:column;gap:7px}strong{font-size:12px}p{background:#ffffff19;overflow:auto;overflow-wrap:anywhere;white-space:pre-wrap;flex:1;margin:0;padding:6px 9px;border-radius:7px}footer{display:flex;gap:7px;justify-content:end}button{border:0;background:#695680;color:white;font:600 12px system-ui;border-radius:7px;padding:6px 12px;cursor:pointer}#yes{background:#a5ebc4;color:#103321}button:hover{filter:brightness(1.12)}@media(max-height:105px){strong{display:none}body{padding:4px;gap:3px}}@media(max-width:220px){button{padding:5px 3px;font-size:10px}footer{justify-content:center}}</style>
 <strong></strong><p dir="auto"></p><footer><button id="no"></button><button id="yes"></button></footer>`;
 // Electron may give a newly attached view first responder status on macOS.
 function preserveEditor(){
  const editor=source();
  if(editor&&!editor.isDestroyed()&&win.isFocused()&&wc.isFocused())editor.focus();
 }
 wc.on('focus',()=>{if(!view.getVisible())preserveEditor()});
 root.addChildView(view);
 preserveEditor();
 // Wait for the actual panel navigation, not an earlier blank DOM.
 const load=()=>wc.loadURL('data:text/html;charset=utf-8;base64,'+Buffer.from(html).toString('base64'));
 const ready=load().catch(async error=>{
  if(wc.isDestroyed()||error.code!=='ERR_FAILED')throw error;
  await new Promise(resolve=>setTimeout(resolve,120));
  if(wc.isDestroyed())throw error;
  return load();
 });
 ready.catch(()=>{});
 wc.on('ipc-message',(event,channel,ticket,accept)=>{
  if(channel!=='mouse-layout-choice'||event.senderFrame!==wc.mainFrame||typeof accept!=='boolean'||!buttons||buttons.ticket!==ticket||version!==ticket||!view.getVisible()||!win.isFocused())return;
  const item=buttons;buttons=null;
  if(process.env.CI==='true'&&process.env.MOUSE_APPKIT_TEST)console.log('MOUSE135_BUTTON_CHOICE',accept);
  choose(item.record,accept);
 });
 // Route through Blink hit testing only. The AppKit monitor consumed mouseDown
 // even when another sibling made its later callback reject the choice.
 let version=0,buttons=null;
  function hide(){
  buttons=null;version++;
  if(!wc.isDestroyed()){
   view.setVisible(false);
   if(!win.isDestroyed()&&root.children.includes(view))root.removeChildView(view);
   void wc.executeJavaScript("document.querySelector('p').textContent='';delete document.body.dataset.ticket").catch(()=>{})
  }
 }
 async function show(record,bounds,en){
  if(buttons?.record===record&&view.getVisible()&&buttons.en===en&&buttons.width===bounds.width&&buttons.height===bounds.height){
   view.setBounds(bounds);return;
  }
  const ticket=++version;buttons=null;
  if(!root.children.includes(view))root.addChildView(view);
  view.setBounds(bounds);
  await ready;
  if(ticket!==version||wc.isDestroyed()||win.isDestroyed())return;
  const payload=JSON.stringify([record.replacement,en,record.to]);
  const rects=await wc.executeJavaScript(`(()=>{
   const [text,en,to]=${payload};
   document.body.dataset.ticket=String(${ticket});
   document.querySelector('strong').textContent=en?'Wrong keyboard layout?':!['en','ru'].includes(to)?'Применить раскладку '+to.toUpperCase()+'?':to==='ru'?'Заменить на русский текст?':'Заменить на английский текст?';
   document.querySelector('p').textContent=text;
   const yes=document.querySelector('#yes'),no=document.querySelector('#no');
   yes.textContent=en?'Apply':'Применить';no.textContent=en?'Cancel':'Отменить';
   return [yes,no].map(el=>{const {x,y,width,height}=el.getBoundingClientRect();return {x,y,width,height,accept:el===yes}});
  })()`);
  if(ticket!==version||wc.isDestroyed()||win.isDestroyed())return;

  buttons={ticket,rects,record,en,width:bounds.width,height:bounds.height};
  if(!view.getVisible())view.setBorderRadius?.(12);
  if(root.children.at(-1)!==view)root.addChildView(view);
  if(!view.getVisible()){view.setVisible(true);preserveEditor();}


 }
 function above(owner){
  if(wc.isDestroyed()||!view.getVisible()||win.isDestroyed())return;
  const children=root.children,index=children.indexOf(view);
  if(children.includes(owner)&&(index<0||children.indexOf(owner)>index))root.addChildView(view)
 }
 return {show,hide,above,dispose(){hide();if(!wc.isDestroyed())wc.close()}};
}
function install({win,ipcMain,trusted,getBrowser,isTransition=()=>false,platform=process.platform,powerMonitor,adapter,convert,now=Date.now,setTimer=setTimeout,clearTimer=clearTimeout,setRepeat=setInterval,clearRepeat=clearInterval}={}){
 if(!win||!ipcMain?.on||!ipcMain?.handle||typeof trusted!=='function'||typeof getBrowser!=='function')throw Error('Input language requires a trusted browser context');
 adapter??=createAdapter({windowHandle:()=>win.getNativeWindowHandle()});convert??=require('./mouse/input-correction.js').convert;
 const shell=win.webContents,used=new Set(),anchored=platform==='darwin';let disposed=false,locked=false,current=null,lastTarget=null,lastState='';
 let panel=null;
 const live=()=>!disposed&&!locked&&!win.isDestroyed()&&!shell.isDestroyed()&&!isTransition();
 const send=(channel,value)=>{try{if(!win.isDestroyed()&&!shell.isDestroyed())shell.send(channel,value);}catch{}};
 function owner(event,{requireFocus=true}={}){
  try{
   const browser=getBrowser(),wc=event.sender,frame=event.senderFrame,bank=browser?.mouseDesktops?.bank;
   if(!live()||!browser||browser.disposed||!bank||!wc||wc.isDestroyed()||frame!==wc.mainFrame||frame?.detached||!webURL(wc.getURL())||!webURL(frame.url||wc.getURL()))return null;
   const page=[...browser.tabs?.values?.()||[],...browser.providers?.values?.()||[]].find(item=>item.view?.webContents===wc&&!item.managedExtension&&!item.ephemeral&&item.project===browser.project);
   const desk=page&&bank.members[page.id];
   if(!page||!desk||desk!==bank.active||page.visible!==true||page.view.getVisible?.()===false||page.clipView?.getVisible?.()===false||requireFocus&&win.isFocused?.()===false)return null;
   if(anchored&&(!win.contentView?.children?.includes(page.clipView||page.view)||page.clipView&&!page.clipView.children?.includes(page.view)))return null;
   return{browser,page,wc,frame,desk,url:wc.getURL(),epoch:page.navigationEpoch||0};
  }catch{return null;}
 }
 function valid(record){
  const currentOwner=record&&owner({sender:record.wc,senderFrame:record.frame},{requireFocus:false});
  return!!currentOwner&&currentOwner.browser===record.browser&&currentOwner.page===record.page&&currentOwner.desk===record.desk&&currentOwner.url===record.url&&currentOwner.epoch===record.epoch;
 }
 function focusTarget(){
  // Only an explicit user select/accept reaches here. Observation never focuses.
  if(lastTarget?.kind==='page'&&valid(lastTarget)){lastTarget.wc.focus();return;}
  if(lastTarget?.kind==='shell'&&lastTarget.frame===shell.mainFrame)shell.focus();
 }
 function finish(record,result={ok:false,reason:'stale-target'},hide=true){
  if(!record)return;
  if(current===record&&record.inline&&hide&&!record.resolve)sendCommand(record,'invalidate');
  if(current===record){current=null;if(hide){panel?.hide();send(SUGGESTION,null);}}
  clearTimer(record.timer);for(const[name,listener]of record.listeners)try{record.wc.removeListener(name,listener);}catch{}
  if(record.geometryTimer!=null)clearRepeat(record.geometryTimer);
  if(record.resolve){record.resolve(result);record.resolve=null;}
 }
 function clear(){const record=current;if(anchored&&record)sendCommand(record,'invalidate');finish(record);lastTarget=null;}
 function sendCommand(record,action,requestId=''){
  try{record.frame.send(COMMAND,{action,token:record.token,requestId});return true;}catch{return false;}
 }
 function refresh(){
  if(current&&!valid(current))finish(current);
  if(!live()||win.isFocused?.()===false)return null;
  const value=adapter.state(),encoded=JSON.stringify(value);if(encoded!==lastState){lastState=encoded;send(STATE,value);}return value;
 }
 function publish(record){
  if(current!==record||record.resolve)return;
  if(!valid(record)){finish(record);return;}
  const [width,height]=win.getContentSize(),anchor=projectAnchor(record.anchor,{view:record.page.view.getBounds(),parent:record.page.clipView?.getBounds()||null,viewport:{x:0,y:0,width,height},zoom:record.wc.getZoomFactor(),shellZoom:shell.getZoomFactor()});
  if(!anchor){
   // Keep the one-use record while its native resize settles, but never keep
   // painting its previous position or fall back to the footer.
   if(record.published!==null){record.published=null;panel?.hide();send(SUGGESTION,null);}return;
  }
  const encoded=JSON.stringify(anchor);if(record.published===encoded){panel?.above(record.page.clipView||record.page.view);return;}record.published=encoded;
  send(SUGGESTION,{token:record.token,original:record.original,replacement:record.replacement,from:record.from,to:record.to,source:'page',pageId:record.page.id,desktopId:record.desk,anchor});
 }
 function geometry(event,value){
  const record=current;if(!anchored||!record||record.resolve||!plain(value)||Object.keys(value).length!==2||!Object.keys(value).every(key=>['token','anchor'].includes(key))||value.token!==record.token||event.sender!==record.wc||event.senderFrame!==record.frame)return;
  if(!valid(record)){finish(record);return;}
  const anchor=cleanAnchor(value.anchor);if(!anchor){finish(record);return;}record.anchor=anchor;publish(record);
 }
 function receive(event,value){
  const source=owner(event);if(!source)return;
  if(value===null){if(current?.wc===source.wc&&current.frame===source.frame&&!current.resolve)finish(current);return;}
  const inline=anchored&&value?.inline===true;
  // The isolated preload can confirm a focused, visible DOM editor even
  // when the native guest focus flag lags behind the current keystroke.
  const activeInline=inline&&value.editorActive===true;
  if(inline){value={...value};delete value.inline;delete value.editorActive}
  const clean=proposal(value,convert,{anchored});if(!clean||used.has(clean.token)||anchored&&!activeInline&&source.wc.isFocused()!==true)return;
  finish(current,{ok:false,reason:'stale-target'},false);used.add(clean.token);if(used.size>512)used.delete(used.values().next().value);
  const record={...source,...clean,inline,listeners:[],resolve:null,timer:null,requestId:''};current=record;lastTarget={...source,kind:'page'};
  const cancel=(_event,_url,inPlace,mainFrame)=>{if(anchored&&(inPlace===true||mainFrame===false||_url?.isMainFrame===false||_url?.isSameDocument===true))return;finish(record)};for(const name of ['destroyed','render-process-gone','did-start-navigation']){record.wc.on(name,cancel);record.listeners.push([name,cancel]);}
  if(anchored){record.published='';publish(record);if(current===record){record.geometryTimer=setRepeat(()=>publish(record),100);record.geometryTimer?.unref?.();}}
  else send(SUGGESTION,{...clean,source:'page'});
 }
 function acknowledge(event,value){
  const record=current;if(!record?.resolve||!plain(value)||value.token!==record.token||value.requestId!==record.requestId||event.sender!==record.wc||event.senderFrame!==record.frame)return;
  if(!valid(record)){finish(record);return;}
  const result=value.result;
  if(process.env.CI==='true'&&process.env.MOUSE_TEST_PROFILE)console.log('MOUSE128_APPLY',result?.ok,result?.reason);
  if(!plain(result)||typeof result.ok!=='boolean')return;
  if(result.ok){if(result.from!==record.from||result.to!==record.to||typeof result.undoPreserved!=='boolean')return;finish(record,{ok:true,from:result.from,to:result.to,undoPreserved:result.undoPreserved});}
  else finish(record,{ok:false,reason:typeof result.reason==='string'?result.reason.slice(0,100):'stale-target'});
 }
 function focus(event){
  if(event.sender===shell){try{trusted(event);if(live()){if(anchored)clear();lastTarget={kind:'shell',wc:shell,frame:event.senderFrame};}}catch{}return;}
  const source=owner(event);if(source){if(anchored&&current&&current.wc!==source.wc)clear();lastTarget={...source,kind:'page'};}
 }
 function inlineChoice(event,token,accept,editorActive){
  const r=current;
  if(!r?.inline||r.token!==token||typeof accept!=='boolean'||event.sender!==r.wc||event.senderFrame!==r.frame||!valid(r)||!win.isFocused()||editorActive!==true||r.resolve)return;
  void applyDecision(accept?'accept':'reject',{token}).then(result=>{
   if(accept&&live()&&valid(r)&&win.isFocused()&&!current)send(SUGGESTION,{nativeResult:result});
  }).catch(()=>{if(current===r)finish(r)});
 }
 if(anchored)ipcMain.on('mouse:layout-inline-choice',inlineChoice);
 let lastAlertAt=0;
 async function command(event,action,args={}){
  trusted(event);if(!live())throw Error('Input language is unavailable during a browser transition');
  if(action==='present-correction'&&anchored){
   const record=current;
   if(!record||record.token!==args.token||!valid(record)||!record.published||record.resolve||win.isFocused()===false)return false;
   if(record.inline){
    record.frame.send(COMMAND,{action:'present',token:record.token,en:args.en===true});
    return true;
   }
   const {field:f,viewport:v}=JSON.parse(record.published),z=shell.getZoomFactor();
   const width=Math.min(360,Math.floor(v.width*z)-16),height=Math.min(144,Math.floor(v.height*z)-16);
   if(width<160||height<75){panel?.hide();return false;}
   const left=v.x*z+8,top=v.y*z+8,right=(v.x+v.width)*z-8,bottom=(v.y+v.height)*z-8;
   const x=Math.max(left,Math.min((f.x+f.width/2)*z-width/2,right-width));
   const above=f.y*z-height-10,below=(f.y+f.height)*z+10;
   const y=above>=top?above:below+height<=bottom?below:Math.max(top,Math.min(above,bottom-height));
   let showing;
   try{
    panel??=correctionPanel(win,(r,accept)=>{
     if(current!==r||!valid(r)||!live()||!win.isFocused()||r.resolve)return;
     void applyDecision(accept?'accept':'reject',{token:r.token}).then(result=>{
      if(accept&&live()&&valid(r)&&win.isFocused()&&!current)send(SUGGESTION,{nativeResult:result});
     }).catch(()=>{if(current===r)finish(r)})
    },()=>current&&!current.resolve&&valid(current)?current.wc:null);
    showing=panel;await showing.show(record,{x:Math.round(x),y:Math.round(y),width,height},args.en===true);return true
   }catch(error){console.warn("Correction panel unavailable",error.name,error.code||"view");if(panel===showing){panel?.dispose();panel=null;}return false}
  }
  if(action==='correction-alert'&&anchored){
   const now=Date.now();
   if(win.isFocused()&&now-lastAlertAt>=1200){lastAlertAt=now;require('electron').shell.beep();}
   return {ok:true};
  }
  if(action==='state')return refresh()||adapter.state();
  if(action==='scroll'&&anchored){
   if(!plain(args)||Object.keys(args).length!==5||!['token','x','y','deltaX','deltaY'].every(key=>Object.hasOwn(args,key))||!TOKEN.test(args.token||'')||!['x','y','deltaX','deltaY'].every(key=>Number.isFinite(args[key]))||Math.abs(args.deltaX)>1024||Math.abs(args.deltaY)>1024)throw Error('Invalid correction scroll');
   const record=current;if(!record||record.token!==args.token||record.resolve||!valid(record)||win.isFocused?.()===false)return{ok:false,reason:'stale-target'};
   publish(record);if(!record.published)return{ok:false,reason:'stale-target'};
   const {viewport}=JSON.parse(record.published);if(args.x<viewport.x||args.y<viewport.y||args.x>=viewport.x+viewport.width||args.y>=viewport.y+viewport.height)return{ok:false,reason:'outside-page'};
   const view=record.page.view.getBounds(),parent=record.page.clipView?.getBounds(),shellZoom=shell.getZoomFactor();
   // sendInputEvent consumes widget DIP, before Blink applies the guest page
   // zoom. Dividing here would hit a different scroll container at 125%+.
   record.wc.sendInputEvent({type:'mouseWheel',x:Math.round(args.x*shellZoom-view.x-(parent?.x||0)),y:Math.round(args.y*shellZoom-view.y-(parent?.y||0)),deltaX:-args.deltaX*shellZoom,deltaY:-args.deltaY*shellZoom});
   return{ok:true};
  }
  if(action==='select'){
   if(!plain(args)||Object.keys(args).some(key=>!['id','homeShell'].includes(key))||typeof args.id!=='string'||args.id.length>512)throw Error('Invalid input source');
   const guard=homeShellGuard(args,()=>getBrowser()?.mouseDesktops?.homeShell,'input-language:select');
   const check=guard?()=>{if(!live())throw Error('Input language is unavailable during a browser transition');guard();}:undefined;
   if(win.isFocused?.()===false)return{...adapter.state(),ok:false,reason:'native-window-unfocused'};
   if(check)check();else focusTarget();
   const value=await adapter.select(args.id,check?{check}:undefined);check?.();refresh();return value;
  }
  return applyDecision(action,args);
 }
 async function applyDecision(action,args){
  if(!['accept','reject'].includes(action)||!plain(args)||Object.keys(args).some(key=>key!=='token')||!TOKEN.test(args.token||''))throw Error('Invalid input correction action');
  const record=current;if(!record||record.token!==args.token||record.resolve)return{ok:false,reason:'stale-target'};
  if(!valid(record)||anchored&&record.published===null){finish(record);return{ok:false,reason:'stale-target'};}
  if(win.isFocused?.()===false)return{ok:false,reason:'native-window-unfocused'};
  if(action==='reject'){sendCommand(record,'reject');finish(record);return{ok:true};}
  record.requestId=randomUUID();clearTimer(record.timer);
  const answer=new Promise(resolve=>{record.resolve=resolve;});record.timer=setTimer(()=>finish(record,{ok:false,reason:'correction-timeout'}),RESULT_MS);record.timer?.unref?.();
  // Returning to this same WebContents keeps its original DOM selection. The
  // controller still verifies the exact field, word and range before editing.
  panel?.hide();
  if(!record.inline)record.wc.focus();
  send(SUGGESTION,null);
  const dispatch=()=>{
   if(current!==record||!record.resolve)return;
   if(!valid(record)||win.isFocused?.()===false||!sendCommand(record,'accept',record.requestId))finish(record);
  };
  if(anchored&&panel&&!record.inline){
   let attempts=0;
   const resume=()=>{
    if(current!==record||!record.resolve)return;
    if(record.wc.isFocused()||++attempts>=10)return dispatch();
    setTimeout(resume,15);
   };
   setImmediate(resume);
  }else dispatch();
  return answer;
 }
 const shellNavigation=()=>clear();
 const timer=setRepeat(refresh,1000);timer?.unref?.();
 ipcMain.on(PROPOSAL,receive);ipcMain.on(RESULT,acknowledge);ipcMain.on(FOCUS,focus);if(anchored)ipcMain.on(GEOMETRY,geometry);ipcMain.handle(CONTROL,command);
 const lock=()=>{locked=true;clear();},unlock=()=>{locked=false;refresh();};
 if(anchored){for(const name of ['lock-screen','suspend'])powerMonitor?.on(name,lock);for(const name of ['unlock-screen','resume'])powerMonitor?.on(name,unlock);}
 const blur=()=>{if(panel)clear()};win.on('blur',blur);win.on('focus',refresh);win.once('closed',dispose);shell.on('did-start-navigation',shellNavigation);shell.on('render-process-gone',clear);
 function dispose(){if(disposed)return;if(anchored)ipcMain.removeListener('mouse:layout-inline-choice',inlineChoice);clear();panel?.dispose();panel=null;win.removeListener('blur',blur);disposed=true;clearRepeat(timer);ipcMain.removeListener(PROPOSAL,receive);ipcMain.removeListener(RESULT,acknowledge);ipcMain.removeListener(FOCUS,focus);ipcMain.removeListener(GEOMETRY,geometry);ipcMain.removeHandler?.(CONTROL);win.removeListener('focus',refresh);win.removeListener('closed',dispose);shell.removeListener('did-start-navigation',shellNavigation);shell.removeListener('render-process-gone',clear);for(const name of ['lock-screen','suspend'])powerMonitor?.removeListener(name,lock);for(const name of ['unlock-screen','resume'])powerMonitor?.removeListener(name,unlock);used.clear();}
 return{state:()=>adapter.state(),clear,refresh,dispose};
}
function bundlePagePreload(source){
 const create=require('./mouse/input-correction.js').createMouseInputCorrectionTools;
 return "'use strict';\nconst MouseInputCorrection=("+create.toString()+")();\n"+source;
}
module.exports={createAdapter,cleanState,cleanAnchor,projectAnchor,proposal,install,bundlePagePreload,CONTROL,STATE,SUGGESTION,PROPOSAL,GEOMETRY,COMMAND,RESULT,FOCUS,TOKEN,MAX_WORD,RESULT_MS};

