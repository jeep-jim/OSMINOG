'use strict';
// Installed65 Nora has a modal scrim and a room-surface SVG gradient. Retain
// the original static-frame algorithm, accepting only its exact opaque title
// as the foreground witness. Historical64/Settings readers remain unchanged.
function nativeNoraFrameMatch({reference,candidate,viewport,mapping,regions,background}){
 const validBitmap=bitmap=>bitmap&&Number.isInteger(bitmap.width)&&bitmap.width>0&&Number.isInteger(bitmap.height)&&bitmap.height>0&&Buffer.isBuffer(bitmap.data)&&bitmap.data.length===bitmap.width*bitmap.height*4;
 if(!validBitmap(reference)||!validBitmap(candidate)||!viewport||!['width','height'].every(key=>Number.isFinite(viewport[key])&&viewport[key]>0)||!mapping||!['scaleX','scaleY','originX','originY'].every(key=>Number.isFinite(mapping[key]))||mapping.scaleX<=0||mapping.scaleY<=0)throw Error('Invalid static native UI mapping');
 if(!Array.isArray(regions)||!regions.length||!background||!Array.isArray(background.rgb)||background.rgb.length!==3||background.rgb.some(n=>!Number.isInteger(n)||n<0||n>255))throw Error('Static native UI regions and current theme are required');
 const sx=reference.width/viewport.width,sy=reference.height/viewport.height,pixel=(bitmap,x,y)=>{if(x<0||y<0||x>=bitmap.width||y>=bitmap.height)throw Error('Static native UI sample lies outside its bitmap');const i=(y*bitmap.width+x)*4;return[bitmap.data[i+2],bitmap.data[i+1],bitmap.data[i],bitmap.data[i+3]];},close=(a,b)=>a[3]===255&&b[3]===255&&a.slice(0,3).every((value,i)=>Math.abs(value-b[i])<=2);
 const scan=(bounds,visit,inset=0)=>{
  if(!bounds||!['x','y','width','height'].every(key=>Number.isFinite(bounds[key]))||bounds.width<=0||bounds.height<=0||bounds.x<0||bounds.y<0||bounds.x+bounds.width>viewport.width+.01||bounds.y+bounds.height>viewport.height+.01)throw Error('Static native UI region lies outside its viewport');
  const trim=Math.min(inset,bounds.width/4,bounds.height/4),left=Math.ceil((bounds.x+trim)*sx),top=Math.ceil((bounds.y+trim)*sy),right=Math.floor((bounds.x+bounds.width-trim)*sx),bottom=Math.floor((bounds.y+bounds.height-trim)*sy);
  if(right<=left||bottom<=top)throw Error('Static native UI region has no physical pixels');
  for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
   const css={x:(x+.5)/sx,y:(y+.5)/sy},actual={x:Math.floor(mapping.originX+css.x*mapping.scaleX),y:Math.floor(mapping.originY+css.y*mapping.scaleY)};
   visit(pixel(reference,x,y),pixel(candidate,actual.x,actual.y),{reference:{x,y},actual,css});
  }
 };
 const expected=[...background.rgb,255],theme={bounds:{...background.bounds},css:String(background.css||''),rgb:background.rgb.slice(),referencePixels:0,mismatched:0,minimum:0};let themeArea=0;
 scan(background.bounds,(a,b)=>{themeArea++;if(close(a,expected)){theme.referencePixels++;if(!close(b,expected))theme.mismatched++;}});
 // Text occupies less area than a filled control. Every observed opaque glyph
 // pixel must still match the independent OS frame, and the entire heading
 // is compared below, including antialiasing and its surrounding glass.
 const foreground=background.paint==='foreground';
 if(!foreground||background.source!=='computed opaque Nora heading'||background.selector!=='#desktop-tray .desk-title > strong')throw Error('Invalid Nora foreground theme witness');
 theme.minimum=Math.max(16,Math.ceil(themeArea/(foreground?16:4)));
 const measuredRegions=foreground?[...regions,{label:'current Nora heading',bounds:background.bounds}]:regions;
 const observations=measuredRegions.map(region=>{
  const aColors=new Set(),bColors=new Set(),row={label:String(region.label),bounds:{...region.bounds},compared:0,mismatched:0,referenceColors:0,nativeColors:0};
  scan(region.bounds,(a,b,point)=>{row.compared++;if(aColors.size<3)aColors.add(a.join(','));if(bColors.size<3)bColors.add(b.join(','));if(!close(a,b)){row.mismatched++;if(!row.firstMismatch)row.firstMismatch={...point,referenceRGBA:a,nativeRGBA:b};}},1);
  row.referenceColors=aColors.size;row.nativeColors=bColors.size;return row;
 });
 const reasons=[];if(theme.referencePixels<theme.minimum)reasons.push('shell readback has not painted the current theme');if(theme.mismatched)reasons.push('native display does not match the current theme');
 for(const row of observations){if(row.referenceColors<3)reasons.push(row.label+': shell UI is not painted');if(row.nativeColors<3)reasons.push(row.label+': native UI is not painted');if(row.mismatched)reasons.push(row.label+': native pixels differ from the current static shell readback');}
 return{accepted:reasons.length===0,reasons,theme,regions:observations,tolerance:2};
}
module.exports={nativeNoraFrameMatch};
