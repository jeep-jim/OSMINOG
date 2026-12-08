'use strict';
const assert=require('node:assert/strict');

// Passive DOM measurements only. Historical bars share a relative-height
// gradient; current Windows64 default bars face opposite workspace edges.
function chromeGradientReference(offsets,scope=null){
 const workspaceEdges=scope?.platform==='win32'&&['6.0.64','6.0.65'].includes(scope?.version);
 if(scope?.platform==='win32'&&scope.version==='6.0.65'&&(globalThis.MouseNative?.platform!==scope.platform||globalThis.MouseNative?.version!==scope.version))throw Error('Current Windows65 chrome renderer does not match its native owner');
 const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
 const header=document.querySelector('.toolbar'),footer=document.querySelector('#statusbar');
 const surface=node=>{const style=getComputedStyle(node);return{bounds:rect(node),background:style.backgroundColor,backgroundImage:style.backgroundImage,backdropFilter:style.backdropFilter,opacity:style.opacity};};
 const top=surface(header),bottom=surface(footer),references=[];
 if(workspaceEdges){
  if(![top.bounds.height,bottom.bounds.height].every(height=>Number.isFinite(height)&&height>2))throw Error('Current chrome requires two distinct 1px gradient stops');
  // The active-tab SVG paints even with pointer-events:none. A HEADER hit
  // below that silhouette is not an exposed toolbar background pixel.
  top.occluders=[...header.querySelectorAll('.mouse-tab-flow')].filter(svg=>{const s=getComputedStyle(svg),r=svg.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&s.opacity!=='0'&&r.width>0&&r.height>0;}).map(svg=>({selector:'.mouse-tab-flow',bounds:rect(svg)}));
 }
 for(const offset of offsets){
  const fraction=offset/bottom.bounds.height,progress=workspaceEdges?Math.max(0,Math.min(1,(bottom.bounds.height-1-offset)/(bottom.bounds.height-2))):null,y=workspaceEdges?top.bounds.y+1+(top.bounds.height-2)*progress:top.bounds.y+top.bounds.height*fraction;let chosen;
  for(let x=top.bounds.x+100;x<top.bounds.right-100;x+=2){
   if(workspaceEdges&&top.occluders.some(({bounds:r})=>x>=r.x-2&&x<=r.right+2&&y>=r.y-2&&y<=r.bottom+2))continue;
   const hit=document.elementFromPoint(x,y);let node=hit,valid=true;const surfacePath=[];
   while(node&&node!==header){
    const style=getComputedStyle(node);surfacePath.push(node.id||node.tagName.toLowerCase());
    if(!['DIV','NAV','HEADER','FOOTER','FORM'].includes(node.tagName)||style.backgroundImage!=='none'||style.backgroundColor!=='rgba(0, 0, 0, 0)'||[...node.childNodes].some(child=>child.nodeType===3&&child.textContent.trim())||['::before','::after'].some(pseudo=>!['none','normal','""'].includes(getComputedStyle(node,pseudo).content))){valid=false;break;}
    node=node.parentElement;
   }
   if(valid&&node===header){chosen={offset,fraction,...(workspaceEdges?{progress}:{}),point:{x,y},hit:hit.id||hit.tagName.toLowerCase(),surfacePath};break;}
  }
  if(chosen)references.push(chosen);
 }
 return{contract:workspaceEdges?(scope.version==='6.0.65'?'windows65-default-workspace-edges':'windows64-default-workspace-edges'):'toolbar-gradient',...(workspaceEdges?{scope:{platform:scope.platform,version:scope.version},...(scope.version==='6.0.65'?{renderer:{platform:MouseNative.platform,version:MouseNative.version}}:{}),theme:MouseTest.model.theme,domTheme:document.documentElement.dataset.theme}:{}),header:top,footer:bottom,references};
}
function assertWindows64DefaultChrome(header,footer,theme){
 assert.ok(['light','dark'].includes(theme),'A measured light/dark chrome theme is required');
 const panel=theme==='light'?'255, 255, 255':'25, 33, 46',edge=theme==='light'?'216, 216, 216':'53, 67, 87',base=theme==='light'?'243, 245, 249':'16, 21, 30';
 const layers='rgb('+panel+') 1px, rgba('+panel+', 0) calc(100% - 1px)), linear-gradient(90deg, rgb('+edge+') 0%, rgb('+edge+') 100%)';
 assert.ok(['linear-gradient('+layers,'linear-gradient(180deg, '+layers].includes(header.backgroundImage),'The actual default toolbar keeps its complete downward 1px-stop workspace paint');
 assert.equal(footer.backgroundImage,'linear-gradient(0deg, '+layers,'The actual default footer keeps its complete upward 1px-stop workspace paint');
 for(const row of [header,footer]){assert.equal(row.background,'rgb('+base+')');assert.equal(row.backdropFilter,'none');assert.equal(row.opacity,'1');}
}
function assertChromeReference(reference,offsets,scope=null){
 const workspaceEdges=scope?.platform==='win32'&&['6.0.64','6.0.65'].includes(scope?.version);
 assert.equal(reference.contract,workspaceEdges?(scope.version==='6.0.65'?'windows65-default-workspace-edges':'windows64-default-workspace-edges'):'toolbar-gradient');const a=reference.header,b=reference.footer;
 for(const row of [a,b]){assert.ok(row.bounds.width>200&&row.bounds.height>0);assert.equal(row.opacity,'1');}
 if(workspaceEdges){
  assert.deepEqual(reference.scope,{platform:scope.platform,version:scope.version});if(scope.version==='6.0.65')assert.deepEqual(reference.renderer,reference.scope);assert.equal(reference.domTheme,reference.theme);assertWindows64DefaultChrome(a,b,reference.theme);
  assert.ok(a.bounds.height>2&&b.bounds.height>2);assert.ok(Array.isArray(a.occluders));
  for(const row of a.occluders){assert.equal(row.selector,'.mouse-tab-flow');const r=row.bounds;assert.ok(r&&['x','y','width','height','right','bottom'].every(key=>Number.isFinite(r[key]))&&r.width>0&&r.height>0);assert.equal(r.right,r.x+r.width);assert.equal(r.bottom,r.y+r.height);}
 }else{assert.match(a.backgroundImage,/^linear-gradient\(/);assert.equal(a.backgroundImage,b.backgroundImage);assert.equal(a.background,b.background);assert.equal(a.backdropFilter,b.backdropFilter);}
 assert.deepEqual(reference.references.map(row=>row.offset),offsets,'Every footer depth has an exposed toolbar reference');
 for(const row of reference.references){
  assert.ok(row.offset>=0&&row.offset<b.bounds.height);assert.equal(row.fraction,row.offset/b.bounds.height);
  if(workspaceEdges){const progress=Math.max(0,Math.min(1,(b.bounds.height-1-row.offset)/(b.bounds.height-2)));assert.equal(row.progress,progress);assert.equal(row.point.y,a.bounds.y+1+(a.bounds.height-2)*progress);assert.ok(!a.occluders.some(({bounds:r})=>row.point.x>=r.x-2&&row.point.x<=r.right+2&&row.point.y>=r.y-2&&row.point.y<=r.bottom+2),'The actual toolbar reference excludes painted tab-flow silhouettes');}
  else assert.equal(row.point.y,a.bounds.y+a.bounds.height*row.fraction);
  assert.ok(row.point.x>=a.bounds.x&&row.point.x<a.bounds.right);assert.equal(typeof row.hit,'string');assert.ok(Array.isArray(row.surfacePath));
 }
}
function sampleChromeReference(image,viewport,reference){
 const size=image.getSize(),bitmap=image.toBitmap(),sx=size.width/viewport.width,sy=size.height/viewport.height;assert.equal(bitmap.length,size.width*size.height*4);
 return{...reference,references:reference.references.map(row=>{const pixelX=Math.floor(row.point.x*sx),pixelY=Math.floor(row.point.y*sy);assert.ok(pixelX>=0&&pixelY>=0&&pixelX<size.width&&pixelY<size.height);const at=(pixelY*size.width+pixelX)*4,rgba=[bitmap[at+2],bitmap[at+1],bitmap[at],bitmap[at+3]];assert.equal(rgba[3],255,'The real toolbar background is opaque');return{...row,pixelX,pixelY,rgba};})};
}
function reusePreModalChromeReference(before,current,modal,offsets,scope=null){
 // Modal hit testing cannot expose the inert toolbar, and the requested Nora
 // scrim changes its presented pixels. Keep the actual pre-modal PNG reference
 // while requiring the underlying chrome geometry and CSS to stay identical.
 assert.deepEqual(modal,{open:true,hidden:false,phase:'open'},'A pre-modal footer reference is used only for the fully open Nora');
 assertChromeReference(before,offsets,scope);
 if(scope?.platform==='win32'&&['6.0.64','6.0.65'].includes(scope?.version))for(const key of ['contract','scope','theme','domTheme',...(scope.version==='6.0.65'?['renderer']:[])])assert.deepEqual(current[key],before[key],'Nora retains the current chrome '+key);
 for(const name of ['header','footer'])assert.deepEqual(current[name],before[name],'Nora retains the measured underlying '+name);
 for(const row of before.references){
  assert.ok(Number.isInteger(row.pixelX)&&row.pixelX>=0&&Number.isInteger(row.pixelY)&&row.pixelY>=0,'The pre-modal reference has actual PNG coordinates');
  assert.ok(Array.isArray(row.rgba)&&row.rgba.length===4&&row.rgba.every(v=>Number.isInteger(v)&&v>=0&&v<=255)&&row.rgba[3]===255,'The pre-modal reference has decoded opaque PNG pixels');
 }
 return structuredClone(before);
}
module.exports={chromeGradientReference,assertWindows64DefaultChrome,assertChromeReference,sampleChromeReference,reusePreModalChromeReference};
