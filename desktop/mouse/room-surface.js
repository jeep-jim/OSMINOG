'use strict';
// The drawer extends the footer's first painted row. No page pixels are read.
(function(root){
 const NS='http://www.w3.org/2000/svg',MAX_MASKS=18,MAX_PATH=4096,MAX_SPAN=32768;
 const clamp=(v,min=0,max=1)=>Math.max(min,Math.min(max,v));
 const finite=value=>typeof value==='number'&&Number.isFinite(value);
 const number=value=>String(Math.round(value*1e9)/1e9);
 function rgb(value){
  if(typeof value!=='string')return null;
  const hex=/^#([\da-f]{6})$/i.exec(value.trim());
  if(hex)return hex[1].match(/../g).map(v=>parseInt(v,16));
  const css=/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*(1(?:\.0+)?))?\s*\)$/i.exec(value.trim());
  return css&&css.slice(1,4).every(v=>finite(Number(v))&&Number(v)<=255)?css.slice(1,4).map(Number):null;
 }
 function validatePaint(paint){
  if(!paint||!finite(paint.angle)||!['start','end'].every(key=>Array.isArray(paint[key])&&paint[key].length===4&&paint[key].every((v,i)=>finite(v)&&v>=0&&v<=(i===3?1:255)))||
   !(paint.base===null||Array.isArray(paint.base)&&paint.base.length===3&&paint.base.every(v=>finite(v)&&v>=0&&v<=255)))throw Error('Invalid room surface paint');
  if(paint.edge!==undefined&&(!Array.isArray(paint.edge)||paint.edge.length<2||paint.edge.length>4||paint.edge[0].offset!==0||paint.edge.at(-1).offset!==1||paint.edge.some((stop,i)=>!finite(stop.offset)||stop.offset<0||stop.offset>1||i>0&&stop.offset<=paint.edge[i-1].offset||!Array.isArray(stop.rgba)||stop.rgba.length!==4||stop.rgba[3]!==1||stop.rgba.some((v,k)=>!finite(v)||v<0||v>(k===3?1:255)))))throw Error('Invalid room edge paint');
  return paint;
 }
 function canonicalPaint(A,settings,theme,{bg,panel,seam,workspace,bounds,dpr,platform,glass=false}={}){
  const normalized=A.normalize(settings),palette=A.themePalette(normalized,theme),base=rgb(bg)||rgb(palette?.bg)||(theme==='dark'?[16,21,30]:[243,245,249]);
  const panelColor=rgb(panel)||rgb(palette?.panel)||(theme==='dark'?[25,33,46]:[255,255,255]);
  const custom=!!normalized.surfaces?.[theme]?.bottom,strength=glass ? .72 : 1;
  if(custom){
   const s=A.getSurface(normalized,theme,'bottom'),alpha=s.opacity/100*strength,start=rgb(s.color),end=rgb(s.mode==='gradient'?s.endColor:s.color);
   return{angle:s.mode==='gradient'?s.angle:180,start:[...start,alpha],end:[...end,alpha],base:glass?null:base};
  }
  if(['darwin','win32','linux'].includes(platform)&&!glass)return A.defaultChromePaint(normalized,theme,'bottom',{bg,panel,seam,workspace,bounds,dpr});
  return{angle:180,start:[...panelColor,.92*strength],end:[...base,.94*strength],base:glass?null:base};
 }
 const color=value=>'rgb('+value.slice(0,3).map(number).join(', ')+')';
 const rgba=value=>'rgba('+value.map(number).join(', ')+')';
 function footerCSS(paint){
  validatePaint(paint);const image=paint.edge?
   `linear-gradient(${number(paint.angle)}deg in srgb, ${rgba(paint.start)} 1px, ${rgba([...paint.start.slice(0,3),0])} calc(100% - 1px)), linear-gradient(90deg in srgb, ${paint.edge.map(stop=>rgba(stop.rgba)+' '+number(stop.offset*100)+'%').join(', ')})`:
   `linear-gradient(${number(paint.angle)}deg in srgb, ${rgba(paint.start)}, ${rgba(paint.end)})`;
  return{image,base:paint.base?color(paint.base):'transparent'};
 }
 function fraction(paint,{width,height},x,y){
  const angle=paint.angle*Math.PI/180,dx=Math.sin(angle),dy=-Math.cos(angle),length=Math.abs(width*dx)+Math.abs(height*dy);
  return .5+((x-width/2)*dx+(y-height/2)*dy)/length;
 }
 function sample(paint,t){
  const p=clamp(t),alpha=paint.start[3]*(1-p)+paint.end[3]*p;
  const premultiplied=paint.start.slice(0,3).map((v,i)=>v*paint.start[3]*(1-p)+paint.end[i]*paint.end[3]*p);
  return paint.base?[...premultiplied.map((v,i)=>v+paint.base[i]*(1-alpha)),1]:[...premultiplied.map(v=>alpha?v/alpha:0),alpha];
 }
 function topEdge(paint,footer,drawer,dpr=1){
  validatePaint(paint);
  if(![footer?.left,footer?.top,footer?.width,footer?.height,drawer?.left,drawer?.width,dpr].every(finite)||footer.width<=0||footer.height<=0||drawer.width<=0||dpr<=0)throw Error('Invalid room surface geometry');
  // Pixel centers, not an arbitrary midpoint of the full footer gradient.
  const y=clamp((Math.ceil(footer.top*dpr-1e-7)+.5)/dpr-footer.top,0,footer.height);
  if(paint.edge){
   const left=(drawer.left-footer.left)/footer.width,span=drawer.width/footer.width,positions=[0,1];
   for(const stop of paint.edge){const offset=(stop.offset-left)/span;if(offset>0&&offset<1)positions.push(offset);}
   const alpha=clamp((y-1)/Math.max(1,footer.height-2));
   const at=offset=>{const p=clamp(offset);let a=paint.edge[0],b=paint.edge.at(-1);for(let i=1;i<paint.edge.length;i++)if(p<=paint.edge[i].offset){a=paint.edge[i-1];b=paint.edge[i];break;}const t=(p-a.offset)/(b.offset-a.offset||1);return[...a.rgba.slice(0,3).map((v,i)=>(v+(b.rgba[i]-v)*t)*(1-alpha)+paint.start[i]*alpha),1];};
   return{y,stops:positions.sort((a,b)=>a-b).map(offset=>({offset,rgba:at(left+span*offset)}))};
  }
  const start=fraction(paint,footer,drawer.left-footer.left,y),end=fraction(paint,footer,drawer.left+drawer.width-footer.left,y),positions=[0,1];
  if(Math.abs(end-start)>1e-12)for(const bound of [0,1]){const at=(bound-start)/(end-start);if(at>0&&at<1)positions.push(at);}
  return{y,stops:positions.sort((a,b)=>a-b).map(offset=>({offset,rgba:sample(paint,start+(end-start)*offset)}))};
 }
 function cutoutGeometry(path,matrix,bounds){
  if(typeof path!=='string'||!path.length||path.length>MAX_PATH||!/^[MmLlHhVvCcSsQqTtAaZz\d\s.,+eE-]+$/.test(path)||
   !['a','b','c','d','e','f'].every(k=>finite(matrix?.[k])&&Math.abs(matrix[k])<=65536)||
   !['left','top','width','height'].every(k=>finite(bounds?.[k]))||bounds.width<=0||bounds.height<=0||bounds.width>MAX_SPAN||bounds.height>MAX_SPAN)throw Error('Invalid room material cutout');
  return{path,width:bounds.width,height:bounds.height,transform:`matrix(${[matrix.a,matrix.b,matrix.c,matrix.d,matrix.e-bounds.left,matrix.f-bounds.top].map(number).join(' ')})`};
 }
 let nextId=0;
 function create({document:doc=root.document,model,appearance:A=root.MouseAppearance,holdsNative=()=>false}){
  const win=doc.defaultView||root,html=doc.documentElement,footer=doc.querySelector('#statusbar'),header=doc.querySelector('.toolbar'),workspace=doc.querySelector('#workspace');
  if(!footer||!A||!model)throw Error('Room surface requires the owned footer and appearance');
  const prefix='mouse-room-surface-'+(++nextId),masks=new Map(),savedFooter=new Map(),savedHeader=new Map(),savedTray=new Map();
  let disposed=false,frame=0,maskSvg=null,maskDefs=null,gradient=null,gradientFill=null,gradientKey='',lastState=null;
  const svg=tag=>doc.createElementNS(NS,tag);
  const attr=(node,key,value)=>{const text=String(value);if(node.getAttribute(key)!==text)node.setAttribute(key,text);};
  const set=(node,key,value)=>{if(node.style.getPropertyValue(key)!==value)node.style.setProperty(key,value);};
  const save=(node,key,store)=>{if(!store.has(key))store.set(key,{value:node.style.getPropertyValue(key),priority:node.style.getPropertyPriority(key)});};
  const restore=(node,store)=>{for(const [key,old]of store){if(old.value)node.style.setProperty(key,old.value,old.priority);else node.style.removeProperty(key);}store.clear();};
  const oldFooterAttribute=footer.getAttribute('data-room-surface');
  function restoreAttribute(node,key,value){if(value===null)node.removeAttribute(key);else node.setAttribute(key,value);}
  function clearMasks(){
   for(const [node,entry]of masks){resize.unobserve(node);restoreAttribute(node,'data-room-cutout',entry.attribute);if(entry.value)node.style.setProperty('--mouse-room-cutout-mask',entry.value,entry.priority);else node.style.removeProperty('--mouse-room-cutout-mask');entry.mask.remove();}
   masks.clear();maskSvg?.remove();maskSvg=maskDefs=null;
  }
  function planMasks(tray,fill){
   if(!holdsNative()||!tray.open||tray.hidden||doc.visibilityState==='hidden'||!fill?.isConnected)return null;
   const recipients=[...doc.querySelectorAll('#workspace,.mouse-floating-snapshot,#mouse-dock-scrim,#mouse-desktop-transition')];
   if(!recipients.length||recipients.length>MAX_MASKS)return null;
   const path=fill.getAttribute('d'),matrix=fill.getScreenCTM();
   return recipients.map(node=>({node,geometry:cutoutGeometry(path,matrix,node.getBoundingClientRect())}));
  }
  function applyMasks(plan){
   const wanted=new Set(plan.map(p=>p.node));
   for(const [node,entry]of masks)if(!wanted.has(node)){resize.unobserve(node);restoreAttribute(node,'data-room-cutout',entry.attribute);if(entry.value)node.style.setProperty('--mouse-room-cutout-mask',entry.value,entry.priority);else node.style.removeProperty('--mouse-room-cutout-mask');entry.mask.remove();masks.delete(node);}
   if(!maskSvg){maskSvg=svg('svg');attr(maskSvg,'aria-hidden','true');attr(maskSvg,'width',0);attr(maskSvg,'height',0);maskSvg.classList.add('mouse-room-mask-definitions');maskDefs=svg('defs');maskSvg.append(maskDefs);doc.body.append(maskSvg);}
   for(const {node,geometry:g}of plan){
    let entry=masks.get(node);
    if(!entry){
     const mask=svg('mask'),white=svg('rect'),hole=svg('path'),id=prefix+'-mask-'+(++nextId);
     entry={mask,white,hole,id,attribute:node.getAttribute('data-room-cutout'),value:node.style.getPropertyValue('--mouse-room-cutout-mask'),priority:node.style.getPropertyPriority('--mouse-room-cutout-mask')};
     attr(mask,'id',id);attr(mask,'maskUnits','userSpaceOnUse');attr(mask,'maskContentUnits','userSpaceOnUse');attr(mask,'mask-type','luminance');attr(mask,'x',0);attr(mask,'y',0);
     attr(white,'x',0);attr(white,'y',0);attr(white,'fill','#fff');attr(hole,'fill','#000');mask.append(white,hole);maskDefs.append(mask);masks.set(node,entry);
     set(node,'--mouse-room-cutout-mask',`url("#${id}")`);attr(node,'data-room-cutout','true');resize.observe(node);
    }
    attr(entry.mask,'width',number(g.width));attr(entry.mask,'height',number(g.height));attr(entry.white,'width',number(g.width));attr(entry.white,'height',number(g.height));attr(entry.hole,'d',g.path);attr(entry.hole,'transform',g.transform);
   }
  }
  function paintDrawer(tray,fill,paint,footerBounds){
   if(!tray||!fill?.isConnected)return;
   const bounds=tray.getBoundingClientRect();if(bounds.width<=0)return;
   if(gradientFill!==fill){
    gradient?.remove();gradient=svg('linearGradient');gradientFill=fill;gradientKey='';
    attr(gradient,'id',prefix+'-edge');attr(gradient,'x1',0);attr(gradient,'x2',1);attr(gradient,'y1',0);attr(gradient,'y2',0);attr(gradient,'gradientUnits','objectBoundingBox');attr(gradient,'color-interpolation','sRGB');
    const surface=fill.ownerSVGElement;let defs=surface.querySelector('defs');if(!defs){defs=svg('defs');surface.prepend(defs);}defs.append(gradient);
   }
   if(!savedTray.has(tray))savedTray.set(tray,{attribute:tray.getAttribute('data-room-surface'),value:tray.style.getPropertyValue('--mouse-room-fill'),priority:tray.style.getPropertyPriority('--mouse-room-fill')});
   const edge=topEdge(paint,footerBounds,bounds,win.devicePixelRatio||1),key=JSON.stringify(edge.stops);
   if(key!==gradientKey){gradientKey=key;gradient.replaceChildren(...edge.stops.map(item=>{const stop=svg('stop');attr(stop,'offset',number(item.offset));attr(stop,'stop-color',color(item.rgba));attr(stop,'stop-opacity',number(item.rgba[3]));return stop;}));}
   set(tray,'--mouse-room-fill',`url("#${prefix}-edge")`);return edge;
  }
  function schedule(){if(!disposed&&!frame)frame=win.requestAnimationFrame(()=>{frame=0;sync();});}
  function sync(){
   if(disposed)return lastState;
   const tray=doc.querySelector('#desktop-tray'),fill=tray?.querySelector('#mouse-dock-fill'),opened=!!tray?.open&&!tray.hidden;
   const requested=html.dataset.glassBottom==='true'&&(html.dataset.nativeGlass==='true'||html.dataset.softwareGlass==='true');
   let material=requested?'glass':'opaque',plan=null;
   if(opened&&requested){try{plan=planMasks(tray,fill);}catch{}if(!plan)material='opaque-fallback';}
   if(plan){try{applyMasks(plan);}catch{clearMasks();material='opaque-fallback';}}else clearMasks();
   const styles=win.getComputedStyle(html),theme=model.theme==='dark'?'dark':'light';
   const footerBounds=footer.getBoundingClientRect(),workspaceBounds=workspace?.getBoundingClientRect();
   const options={bg:styles.getPropertyValue('--bg'),panel:styles.getPropertyValue('--panel'),seam:styles.getPropertyValue('--mouse-grid-seam')||styles.getPropertyValue('--line'),workspace:workspaceBounds,bounds:footerBounds,dpr:win.devicePixelRatio||1,platform:html.dataset.platform,glass:material==='glass'};
   const paint=canonicalPaint(A,model.appearance,theme,options),css=footerCSS(paint);
   if(header&&['darwin','win32','linux'].includes(options.platform)){
    const image=A.defaultChromeCSS(A.defaultChromePaint(model.appearance,theme,'top',{...options,bounds:header.getBoundingClientRect()}));
    save(header,'--mouse-top-default-background',savedHeader);set(header,'--mouse-top-default-background',image);
   }
   for(const [key,value]of [['--mouse-room-footer-image',css.image],['--mouse-room-footer-base',css.base]]){save(footer,key,savedFooter);set(footer,key,value);}
   attr(footer,'data-room-surface',material);
   const edge=paintDrawer(tray,fill,paint,footerBounds);if(tray&&edge)attr(tray,'data-room-surface',material);
   lastState={material,maskCount:masks.size,edge:edge||null};
   // WebAnimation transforms do not mutate the style attribute. Follow their
   // actual moving interval; a settled drawer is updated only by observers.
   const moving=opened&&['opening','closing'].includes(tray.dataset.motion);
   if(moving&&doc.visibilityState!=='hidden')schedule();else if(frame){win.cancelAnimationFrame(frame);frame=0;}
   return lastState;
  }
  const resize=new win.ResizeObserver(schedule);resize.observe(footer);if(header)resize.observe(header);if(workspace)resize.observe(workspace);const initialTray=doc.querySelector('#desktop-tray');if(initialTray)resize.observe(initialTray);
  const rootChanges=new win.MutationObserver(schedule);rootChanges.observe(html,{attributes:true,attributeFilter:['data-theme','data-glass-bottom','data-native-glass','data-tone-surfaces','style']});
  const trayChanges=new win.MutationObserver(()=>{const tray=doc.querySelector('#desktop-tray');if(!tray?.open||tray.hidden)clearMasks();schedule();});
  if(initialTray)trayChanges.observe(initialTray,{attributes:true,subtree:true,attributeFilter:['open','hidden','data-motion','style','d','viewBox']});
  const bodyChanges=new win.MutationObserver(records=>{if(records.some(r=>[...r.addedNodes,...r.removedNodes].some(node=>node.nodeType===1&&(node.id==='desktop-tray'||node.id==='mouse-desktop-transition'||node.classList?.contains('mouse-floating-snapshot')))))schedule();});
  bodyChanges.observe(doc.body,{childList:true});
  const visibility=()=>{if(doc.visibilityState==='hidden')clearMasks();schedule();};doc.addEventListener('visibilitychange',visibility);win.addEventListener('resize',schedule);
  function destroy(){
   if(disposed)return;disposed=true;if(frame)win.cancelAnimationFrame(frame);frame=0;
   resize.disconnect();rootChanges.disconnect();trayChanges.disconnect();bodyChanges.disconnect();doc.removeEventListener('visibilitychange',visibility);win.removeEventListener('resize',schedule);win.removeEventListener('pagehide',destroy);
   clearMasks();gradient?.remove();restore(footer,savedFooter);if(header)restore(header,savedHeader);restoreAttribute(footer,'data-room-surface',oldFooterAttribute);
   for(const [tray,old]of savedTray){restoreAttribute(tray,'data-room-surface',old.attribute);if(old.value)tray.style.setProperty('--mouse-room-fill',old.value,old.priority);else tray.style.removeProperty('--mouse-room-fill');}savedTray.clear();
  }
  win.addEventListener('pagehide',destroy,{once:true});sync();return{sync,destroy};
 }
 const api=Object.freeze({MAX_MASKS,canonicalPaint,footerCSS,topEdge,cutoutGeometry,create});
 if(typeof module==='object'&&module.exports)module.exports=api;else root.MouseRoomSurface=api;
})(globalThis);
