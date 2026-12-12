'use strict';
(() => {
// Match BrowserWorkspace.layout's shared endpoint snapping and viewport/clip
// intersection. The DOM owns paint while Settings or a quick panel is above pages;
// it never changes the native page bounds. Tests compare this with real layout.
function nativePanelGeometry(panel,viewport){
 const {x,y,width,height}=panel||{};
 if(![x,y,width,height,viewport.width,viewport.height].every(Number.isFinite)||width<1||height<1)return null;
 const bounds={x:Math.round(x),y:Math.round(y),right:Math.round(x+width),bottom:Math.round(y+height)};
 let left=Math.max(0,bounds.x),top=Math.max(0,bounds.y),right=Math.min(viewport.width,bounds.right),bottom=Math.min(viewport.height,bounds.bottom);
 const clip=panel.clip;
 if(clip&&[clip.x,clip.y,clip.width,clip.height].every(Number.isFinite)){
  left=Math.max(left,Math.round(clip.x));top=Math.max(top,Math.round(clip.y));right=Math.min(right,Math.round(clip.x+clip.width));bottom=Math.min(bottom,Math.round(clip.y+clip.height));
 }
 if(right<=left||bottom<=top)return null;
 // paneCorners also declines very small panes and the native titlebar area.
 const roundBottom=Number(panel.roundBottom)===12&&bottom===bounds.bottom&&top>=20&&right-left>=24&&bottom-top>=24?12:0;
 return{x:left,y:top,width:right-left,height:bottom-top,roundBottom};
}
function panelHolePath(panel,workspace){
 const x=panel.x-workspace.x,y=panel.y-workspace.y,right=x+panel.width,bottom=y+panel.height,r=panel.roundBottom;
 return r===12?`M${x} ${y}H${right}V${bottom-r}A${r} ${r} 0 0 1 ${right-r} ${bottom}H${x+r}A${r} ${r} 0 0 1 ${x} ${bottom-r}Z`:`M${x} ${y}h${panel.width}v${panel.height}h${-panel.width}Z`;
}
const createMouseSettingsOverlay=({N,model,document:doc=document,onFailure=()=>{}})=>{
 if(typeof N.settingsOverlay!=='function')return{enabled:false,sync:async()=>{}};
 const underlay=doc.createElement('div');underlay.id='settings-grid-underlay';underlay.setAttribute('aria-hidden','true');doc.querySelector('#workspace').prepend(underlay);
 let serial=Promise.resolve(),wasOpen=false,revision=0;
 const clearNativeSlots=()=>{for(const slot of doc.querySelectorAll('[data-settings-native-page]'))slot.removeAttribute('data-settings-native-page');};
 function markNativeSlots(panels){
  const ids=new Set(panels.map(panel=>panel.id));
  const mark=(slot,id)=>{const item=model.state?.tabs?.find(tab=>tab.id===id);if(slot&&ids.has(id)&&item&&!item.internal&&!item.documentId&&!item.portId)slot.setAttribute('data-settings-native-page','true');};
  for(const pane of doc.querySelectorAll('.pane'))mark(pane.querySelector('.page-slot'),pane.dataset.pane==='p0'?model.classicTabId:model.slots?.[pane.dataset.pane]);
  mark(doc.querySelector('#ai-slot'),model.aiId);mark(doc.querySelector('#ai-preview-slot'),model.aiPreviewId);
 }
 return{enabled:true,sync(panels=[],quickPanel=null){
  clearNativeSlots();const settingsOpen=model.settingsOpen===true,quickOpen=!!quickPanel,avatarOpen=!!doc.querySelector('#mouse-avatar-picker[data-native-page-overlay]'),desktopOpen=!!doc.querySelector('#desktop-tray[data-native-page-overlay]')||!!doc.querySelector(':is(#mouse-adjacent-link,#mouse-page-menu,#mouse-orchestration)[data-native-page-overlay]'),gestureOpen=doc.body.dataset?.desktopGestureHeld==='true',open=settingsOpen||quickOpen||avatarOpen||desktopOpen||gestureOpen;
  doc.body.classList.toggle('quick-overlay-open',quickOpen);
  doc.body.classList.toggle('avatar-overlay-open',avatarOpen);
  doc.body.classList.toggle('desktop-overlay-open',desktopOpen||gestureOpen);
  if(!open&&!wasOpen)return Promise.resolve();wasOpen=open;doc.body.classList.toggle('settings-overlay-open',settingsOpen);
  const workspace=doc.querySelector('#workspace'),rect=workspace.getBoundingClientRect(),anchorRect=settingsOpen||avatarOpen||!quickOpen?doc.querySelector('#settings-button').getBoundingClientRect():quickPanel;
  if(open){
   const viewport={width:doc.defaultView.innerWidth,height:doc.defaultView.innerHeight};
   const visible=panels.slice(0,100).map(panel=>({panel,geometry:nativePanelGeometry(panel,viewport)})).filter(value=>value.geometry);
   markNativeSlots(visible.map(value=>value.panel));
   let path=`M0 0H${rect.width}V${rect.height}H0Z`;
   for(const {geometry}of visible)path+=panelHolePath(geometry,rect);
   // Flash has its own rectangular native surface and keeps its existing hole.
   const flash=doc.querySelector('#flash-native-slot');if(model.flashOpen&&flash){const r=flash.getBoundingClientRect();if(r.width>0&&r.height>0)path+=panelHolePath(r,rect);}
   underlay.style.clipPath=`path(evenodd, "${path}")`;
  }
  const value={open,passiveWheel:gestureOpen&&!settingsOpen&&!quickOpen&&!avatarOpen&&!desktopOpen,anchor:{x:anchorRect.x+anchorRect.width/2,y:anchorRect.y+anchorRect.height/2}};
  const ticket=++revision;
  const work=serial.catch(()=>{}).then(()=>ticket===revision?N.settingsOverlay(value):true).catch(error=>{
   if(ticket===revision&&open){wasOpen=false;clearNativeSlots();doc.body.classList.remove('settings-overlay-open','quick-overlay-open','avatar-overlay-open','desktop-overlay-open');onFailure(error);}
   throw error;
  });serial=work;return work;
 }};
};
if(typeof module==='object'&&module.exports)module.exports={nativePanelGeometry,panelHolePath,createMouseSettingsOverlay};
else globalThis.createMouseSettingsOverlay=createMouseSettingsOverlay;
})();
