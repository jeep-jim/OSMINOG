'use strict';
(function(root){
 // A screenshot owns its initiating press before document outside-dismiss
 // listeners and before the browser changes focus. The editor borrows focus;
 // it does not dismiss the workspace that is being photographed.
 function createMouseCapturePriority({N,open,cancel,error=()=>{},document:doc=root.document,window:win=doc.defaultView}){
  const leases=new Set(),listeners=[],events=[];let pointer=null,remote=null,disposed=false;
  const active=()=>leases.size>0;
  function begin({restoreFocus=true}={}){
   const focus=doc.activeElement,selection=focus&&typeof focus.selectionStart==='number'?{start:focus.selectionStart,end:focus.selectionEnd,direction:focus.selectionDirection}:null;
   const lease={};leases.add(lease);let ended=false;
   return()=>{if(ended)return;ended=true;
    // Keep dismissal suspended during the focus/selection restoration itself.
    try{if(!disposed&&restoreFocus&&focus?.isConnected){focus.focus({preventScroll:true});if(selection&&typeof focus.setSelectionRange==='function')focus.setSelectionRange(selection.start,selection.end,selection.direction);}}
    finally{leases.delete(lease);}
   };
  }
  const consume=event=>{event.preventDefault();event.stopImmediatePropagation();};
  const observe=(event,route)=>{if(N.test===true){if(events.length>=200)events.shift();events.push({type:event.type,trusted:event.isTrusted===true,route,button:event.button??null,pointerId:event.pointerId??null,x:event.clientX??null,y:event.clientY??null,target:event.target?.id||event.target?.tagName||'',at:Date.now()});}};
  const inEditor=event=>!!event.target?.closest?.('#capture-dialog');
  let nativeRegionKey='',nativeRegionFrame=0,regionObserver=null;
  function nativeRegion(){
   nativeRegionFrame=0;if(disposed||typeof N.globalCapture!=='function'||typeof doc.elementFromPoint!=='function')return;
   const button=doc.querySelector('#screenshot-button');let value={};
   if(button&&!button.disabled&&!button.hidden){
    const r=button.getBoundingClientRect(),style=win.getComputedStyle(button),x=r.left+r.width/2,y=r.top+r.height/2,hit=doc.elementFromPoint(x,y);
    if(r.width>=4&&r.height>=4&&r.width<=160&&r.height<=160&&r.left>=0&&r.top>=win.innerHeight-160&&r.right<=win.innerWidth+1&&r.bottom<=win.innerHeight+1&&style.visibility!=='hidden'&&style.display!=='none'&&trigger({target:hit,clientX:x,clientY:y}))value={x:r.left,y:r.top,width:r.width,height:r.height,viewportWidth:win.innerWidth,viewportHeight:win.innerHeight};
   }
   const key=JSON.stringify(value);if(key===nativeRegionKey)return;nativeRegionKey=key;
   Promise.resolve(N.globalCapture('button-region',value)).catch(()=>{nativeRegionKey='';});
  }
  function scheduleNativeRegion(){if(!nativeRegionFrame&&typeof win.requestAnimationFrame==='function')nativeRegionFrame=win.requestAnimationFrame(nativeRegion);}
  function trigger(event){
   const button=doc.querySelector('#screenshot-button');if(!button||button.disabled||button.hidden)return false;
   if(event.target===button||button.contains(event.target))return true;
   // showModal() makes the visible footer inert. A press on the screenshot
   // icon then targets the modal's backdrop, not the icon. Accept only that
   // actual uncovered rectangle, never a dialog control painted over it.
   let dialog=event.target;
   if(dialog&&(dialog===doc.documentElement||dialog===doc.body)){
    // A live page menu or Nora may retarget the visible, inert footer to the root.
    // A root-retargeted press may name that uncovered icon only for this one
    // verified modal. Never infer a click through another dialog or its content.
    const opened=[...doc.querySelectorAll('dialog[open]')],modals=opened.filter(node=>node.matches(':modal'));
    if(modals.length!==1||!['desktop-tray','mouse-page-menu','mouse-adjacent-link'].includes(modals[0].id))return false;
    dialog=modals[0];const css=win.getComputedStyle(dialog);
    if(dialog.hidden||css.display==='none'||css.visibility!=='visible')return false;
    for(const other of opened){
     if(other===dialog||other.hidden)continue;const style=win.getComputedStyle(other),r=other.getBoundingClientRect();
     if(style.display!=='none'&&style.visibility==='visible'&&event.clientX>=r.left&&event.clientX<r.right&&event.clientY>=r.top&&event.clientY<r.bottom)return false;
    }
   }
   if(dialog?.tagName!=='DIALOG'||!dialog.open||dialog.id==='capture-dialog')return false;
   const r=button.getBoundingClientRect(),d=dialog.getBoundingClientRect(),x=event.clientX,y=event.clientY;
   const style=win.getComputedStyle(button);
   return r.width>0&&r.height>0&&x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom
    &&!(x>=d.left&&x<d.right&&y>=d.top&&y<d.bottom)&&style.visibility==='visible'&&style.display!=='none';
  }
  function request(){if(disposed)return;try{Promise.resolve(open()).catch(error);}catch(reason){error(reason);}}
  const on=(type,listener)=>{win.addEventListener(type,listener,true);listeners.push(()=>win.removeEventListener(type,listener,true));};
  if(typeof N.globalCapture==='function'){
   on('resize',scheduleNativeRegion);on('toggle',scheduleNativeRegion);on('close',scheduleNativeRegion);on('contextmenu',nativeRegion);
   if(typeof win.ResizeObserver==='function'){regionObserver=new win.ResizeObserver(scheduleNativeRegion);const button=doc.querySelector('#screenshot-button');if(button)regionObserver.observe(button);for(const id of ['#statusbar','#footer-right','#footer-library']){const node=doc.querySelector(id);if(node)regionObserver.observe(node);}if(doc.documentElement)regionObserver.observe(doc.documentElement);}
   scheduleNativeRegion();
  }
  on('pointerdown',event=>{
   pointer=null;
   if(event.button===0&&event.isPrimary!==false&&trigger(event)){observe(event,'button');consume(event);pointer={id:event.pointerId};request();return;}
   if(active()&&!inEditor(event))consume(event);
  });
  on('pointerup',event=>{if(pointer&&event.pointerId===pointer.id){consume(event);return;}if(active()&&!inEditor(event))consume(event);});
  on('pointercancel',event=>{if(pointer&&event.pointerId===pointer.id){consume(event);pointer=null;}});
  on('click',event=>{
   if(pointer&&event.detail!==0){pointer=null;consume(event);return;}
   if(trigger(event)){observe(event,'keyboard-click');consume(event);request();return;}
   if(active()&&!inEditor(event))consume(event);
  });
  on('keydown',event=>{
   if(!active())return;
   if(inEditor(event)){if(event.key==='Escape'&&!event.isComposing){consume(event);cancel?.();}return;}
   // The source UI cannot navigate or dismiss while its first frame is read.
   consume(event);
  });
  const unsubscribe=N.onCaptureSession?.(value=>{
   if(!value||!Number.isSafeInteger(value.id)||typeof value.active!=='boolean')return;
   if(value.active){if(remote?.id===value.id)return;remote?.end();remote={id:value.id,end:begin({restoreFocus:false})};}
   else if(remote?.id===value.id){remote.end();remote=null;}
  });
  return{begin,active,request,...(N.test===true?{test:{read:()=>events.map(event=>({...event}))}}:{}),dispose(){disposed=true;for(const off of listeners)off();regionObserver?.disconnect();if(nativeRegionFrame)win.cancelAnimationFrame?.(nativeRegionFrame);unsubscribe?.();remote?.end();remote=null;leases.clear();pointer=null;}};
 }
 if(typeof module==='object'&&module.exports)module.exports={createMouseCapturePriority};else root.createMouseCapturePriority=createMouseCapturePriority;
})(globalThis);
