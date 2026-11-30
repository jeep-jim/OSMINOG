'use strict';
globalThis.createMouseSettingsOverlay=({N,model,document:doc=document,onFailure=()=>{}})=>{
 if(typeof N.settingsOverlay!=='function')return{enabled:false,sync:async()=>{}};
 const underlay=doc.createElement('div');underlay.id='settings-grid-underlay';underlay.setAttribute('aria-hidden','true');doc.querySelector('#workspace').prepend(underlay);
 let serial=Promise.resolve(),wasOpen=false,revision=0;
 return{enabled:true,sync(panels=[]){
  const open=model.settingsOpen===true;if(!open&&!wasOpen)return Promise.resolve();wasOpen=open;doc.body.classList.toggle('settings-overlay-open',open);
  const workspace=doc.querySelector('#workspace'),rect=workspace.getBoundingClientRect(),anchorRect=doc.querySelector('#settings-button').getBoundingClientRect();
  if(open){
   let path=`M0 0H${rect.width}V${rect.height}H0Z`;
   const flash=doc.querySelector('#flash-native-slot');const visiblePanels=[...panels];if(model.flashOpen&&flash){const r=flash.getBoundingClientRect();visiblePanels.push({x:r.x,y:r.y,width:r.width,height:r.height});}
   for(const panel of visiblePanels){const p=panel.clip||panel,x=p.x-rect.x,y=p.y-rect.y;if(p.width>0&&p.height>0)path+=`M${x} ${y}h${p.width}v${p.height}h${-p.width}Z`;}
   underlay.style.clipPath=`path(evenodd, "${path}")`;
  }
  const value={open,anchor:{x:anchorRect.x+anchorRect.width/2,y:anchorRect.y+anchorRect.height/2}};
  const ticket=++revision;
  const work=serial.catch(()=>{}).then(()=>ticket===revision?N.settingsOverlay(value):true).catch(error=>{
   if(ticket===revision&&open){wasOpen=false;doc.body.classList.remove('settings-overlay-open');onFailure(error);}
   throw error;
  });serial=work;return work;
 }};
};
