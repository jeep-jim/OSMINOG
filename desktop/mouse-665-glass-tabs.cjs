'use strict';
// Version65 paints the active card with a midpoint fade. Observe the installed
// shell's CSS and two lossless captures; backgroundColor alone is not its paint.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const {createHash}=require('node:crypto');
const {decodePNG,pixel}=require('./mouse-660-avatar-pixels.cjs');
const gradient=/^linear-gradient\((?:(?:180deg(?: in srgb)?|in srgb),\s*)?(.+) 50%, (.+) calc\(100% - 1px\)\)$/;

function observe(){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const context=canvas.getContext('2d');
 const rgba=color=>{if(!CSS.supports('color',color))throw Error('Invalid observed tab color');context.clearRect(0,0,1,1);context.fillStyle=color;context.fillRect(0,0,1,1);return[...context.getImageData(0,0,1,1).data];};
 const pattern=/^linear-gradient\((?:(?:180deg(?: in srgb)?|in srgb),\s*)?(.+) 50%, (.+) calc\(100% - 1px\)\)$/;
 const tabs=[...document.querySelectorAll('#tabstrip .tab-item')].map((tab,index)=>{
  const r=tab.getBoundingClientRect(),style=getComputedStyle(tab),backgroundRGBA=rgba(style.backgroundColor),match=style.backgroundImage.match(pattern);
  const foreground=[],visible=node=>{for(let at=node;at&&at!==tab.parentElement;at=at.parentElement){const s=getComputedStyle(at);if(s.display==='none'||s.visibility!=='visible'||Number(s.opacity)===0)return false;}return true;};
  const add=(rect,node,kind)=>{let left=Math.max(r.left,rect.left),right=Math.min(r.right,rect.right),top=Math.max(r.top,rect.top),bottom=Math.min(r.bottom,rect.bottom);
   for(let at=node;at&&at!==tab.parentElement;at=at.parentElement){const s=getComputedStyle(at),b=at.getBoundingClientRect();if(['hidden','clip'].includes(s.overflowX)){left=Math.max(left,b.left);right=Math.min(right,b.right);}if(['hidden','clip'].includes(s.overflowY)){top=Math.max(top,b.top);bottom=Math.min(bottom,b.bottom);}}
   if(right>left&&bottom>top)foreground.push({kind,bounds:{x:left,y:top,width:right-left,height:bottom-top}});
  };
  const walker=document.createTreeWalker(tab,NodeFilter.SHOW_TEXT);for(let node;node=walker.nextNode();)if(node.textContent.trim()&&visible(node.parentElement)){const range=document.createRange();range.selectNodeContents(node);for(const rect of range.getClientRects())add(rect,node.parentElement,'text');}
  for(const node of tab.querySelectorAll('*'))if(visible(node)){const s=getComputedStyle(node);if(node.matches('svg,img,canvas')||s.backgroundImage!=='none'||rgba(s.backgroundColor)[3]>0)add(node.getBoundingClientRect(),node,'element');}
  return{index,active:tab.classList.contains('active'),hovered:tab.matches(':hover'),background:style.backgroundColor,image:style.backgroundImage,
   alpha:backgroundRGBA[3]/255,opacity:Number(style.opacity),backgroundRGBA,paintRGBA:match?rgba(match[1]):backgroundRGBA,
   fadeEndRGBA:match?rgba(match[2]):null,origin:style.backgroundOrigin,borderTop:parseFloat(style.borderTopWidth),borderBottom:parseFloat(style.borderBottomWidth),
   bounds:{x:r.x,y:r.y,width:r.width,height:r.height},foreground};
 }).filter(tab=>tab.bounds.width>0&&tab.bounds.height>0&&tab.bounds.x+tab.bounds.width>0&&tab.bounds.x<innerWidth);
 const shade=getComputedStyle(document.body,'::after'),scrim=['none','normal'].includes(shade.content)||shade.display==='none'||shade.visibility!=='visible'||Number(shade.opacity)===0?null:
  {background:shade.backgroundColor,rgba:rgba(shade.backgroundColor),image:shade.backgroundImage,opacity:Number(shade.opacity),position:shade.position,
   top:shade.top,right:shade.right,bottom:shade.bottom,left:shade.left,backdrop:shade.backdropFilter};
 return{viewport:{width:innerWidth,height:innerHeight},tabs,scrim};
}

function assertTabs(tabs){
 assert.ok(Array.isArray(tabs)&&tabs.length>0,'Actual visible top tabs are present');
 assert.equal(tabs.filter(tab=>tab.active).length,1,'Exactly one visible active tab is measured');
 for(const tab of tabs){
  assert.equal(tab.opacity,1,'Tab text and icons retain full opacity');
  assert.ok(Array.isArray(tab.backgroundRGBA)&&tab.backgroundRGBA.length===4);
  assert.equal(tab.alpha,tab.backgroundRGBA[3]/255);
  if(!tab.active){assert.ok(tab.alpha>0&&tab.alpha<1,'Each inactive tab retains its translucent Glass tint');assert.equal(tab.image,'none');continue;}
  assert.equal(tab.alpha,0,'The active gradient has no opaque color backing');
  assert.match(tab.image,gradient,'The active Glass card keeps its exact midpoint and transparent final row');
  assert.ok(Array.isArray(tab.paintRGBA)&&tab.paintRGBA.length===4&&tab.paintRGBA[3]>0&&tab.paintRGBA[3]<255);
  assert.deepEqual(tab.fadeEndRGBA,[0,0,0,0]);assert.equal(tab.origin,'padding-box');
  for(const neighbour of tabs.filter(item=>!item.active&&item.hovered===tab.hovered))assert.deepEqual(tab.paintRGBA,neighbour.backgroundRGBA,'The active upper color matches its equally hovered neighbour');
 }
}

function points(tab,viewport,width,height){
 const r=tab.bounds,sx=width/viewport.width,sy=height/viewport.height;
 assert.ok(sx>=.25&&sx<=4&&sy>=.25&&sy<=4&&Math.abs(sx-sy)<=1/Math.min(viewport.width,viewport.height),'Actual PNG pixels map uniformly to the shell viewport');
 assert.ok(r.width>=36&&r.height>=24&&r.x>=0&&r.x+r.width<=viewport.width,'The actual active card has a complete visible paint column');
 const rows=Object.fromEntries([['upper',r.y+r.height*.25],['fade',r.y+r.height*.75],['lower',r.y+r.height*.9]].map(([key,y])=>[key,Math.floor(y*sy)]).concat([['bottom',Math.ceil((r.y+r.height-tab.borderBottom)*sy)-1]]));
 assert.ok(Array.isArray(tab.foreground),'Actual visible foreground bounds are recorded');
 let x=Math.floor((r.x+r.width-12)*sx);
 for(;x>=Math.ceil((r.x+12)*sx);x--){const cx=(x+.5)/sx;if(Object.values(rows).every(y=>tab.foreground.every(({bounds:b})=>cx<b.x-2||cx>b.x+b.width+2||(y+.5)/sy<b.y-2||(y+.5)/sy>b.y+b.height+2)))break;}
 assert.ok(x>=Math.ceil((r.x+12)*sx),'An actual sample column must be clear of title, favicon and close/mute controls');
 return Object.fromEntries(Object.entries(rows).map(([key,y])=>[key,{x,y}]));
}

function cssColor(text){
 assert.equal(typeof text,'string');let match=text.match(/^rgba?\(([^()]+)\)$/),value;
 if(match){const parts=match[1].split(',').map(Number);assert.ok(parts.length===3||parts.length===4);value=[...parts.slice(0,3),(parts[3]??1)*255];}
 else{match=text.match(/^color\(srgb ([^()]+)\)$/);assert.ok(match,'The observed gradient endpoint is computed sRGB');const parts=match[1].split('/');assert.ok(parts.length===1||parts.length===2);value=[...parts[0].trim().split(/\s+/).map(n=>Number(n)*255),Number(parts[1]??1)*255];}
 assert.ok(value.length===4&&value.every(n=>Number.isFinite(n)&&n>=0&&n<=255));return value;
}
function endpoint(tab){const match=tab.image.match(gradient);assert.ok(match);return cssColor(match[1]);}
function scrimGain(scrim){
 if(scrim===null)return 1;
 assert.ok(scrim&&scrim.position==='fixed'&&scrim.opacity===1&&scrim.image==='none'&&scrim.backdrop==='none');
 for(const edge of ['top','right','bottom','left'])assert.equal(scrim[edge],'0px');
 assert.equal(scrim.background,'rgba(0, 0, 0, 0.5)','Only the actual dark Settings scrim is composed above these dark Glass states');
 assert.deepEqual(scrim.rgba,[0,0,0,128]);
 // The under PNG already includes the upper scrim. Tint the new tab
 // contribution by that same scrim before composing it over this baseline.
 return 1-cssColor(scrim.background)[3]/255;
}
function paintColor(tab,scrim){return endpoint(tab).slice(0,3).map(n=>n*scrimGain(scrim));}
function ditherByte({x,y}){
 // Skia GPU RGBA8 uses a fixed 8x8 A8 LUT, sampled at device coordinates.
 // Its offset is applied to premultiplied RGB before source-over, not alpha.
 // https://skia.googlesource.com/skia/+/084fa9d8601a7f7895fc64efad3035098107d319/src/gpu/DitherUtils.cpp
 const m=((y&1)<<5)|((x&1)<<4)|((y&2)<<2)|((x&2)<<1)|((y&4)>>1)|((x&4)>>2);
 return Math.round((m+.5)*255/64)/255-.5;
}
function premulBytes(rgba){
 assert.ok(Array.isArray(rgba)&&rgba.length===4&&rgba.every(n=>Number.isInteger(n)&&n>=0&&n<=255),'PNG RGBA bytes required');
 const alpha=rgba[3];
 if(alpha===0){assert.deepEqual(rgba,[0,0,0,0],'Transparent PNG has no premultiplied color');return[0,0,0,0];}
 // Invert RGBA8 only inside the integer byte's nearest-encoding interval.
 // Pinned ARM64 Skia float32/nearest-even can choose either half-tie direction;
 // requiring a half-up forward encoding would reject valid observed PNGs.
 const channels=rgba.slice(0,3).map(channel=>{
  const value=Math.round(channel*alpha/255);
  assert.ok(2*Math.abs(channel*alpha-255*value)<=alpha,'PNG color has no compatible integer premultiplied byte');
  return value;
 });
 return[...channels,alpha];
}

function assertPixels(tab,proof){
 const expectedPoints=points(tab,proof.viewport,proof.paint.width,proof.paint.height),sy=proof.paint.height/proof.viewport.height;
 const color=endpoint(tab),gain=scrimGain(proof.scrim);
 assert.deepEqual(Object.keys(proof.samples).sort(),Object.keys(expectedPoints).sort());
 const height=tab.bounds.height-tab.borderTop-tab.borderBottom,start=height*.5,end=height-1;
 for(const [key,point]of Object.entries(expectedPoints)){
  const sample=proof.samples[key];assert.deepEqual(sample.point,point);
  for(const color of [sample.actual,sample.under])assert.ok(Array.isArray(color)&&color.length===4&&color.every(n=>Number.isInteger(n)&&n>=0&&n<=255));
  const y=(point.y+.5)/sy-tab.bounds.y-tab.borderTop,factor=Math.max(0,Math.min(1,(end-y)/(end-start))),alpha=color[3]/255*factor;
  const underAlpha=sample.under[3]/255,outAlpha=alpha+underAlpha*(1-alpha);
  assert.ok(Math.abs(sample.actual[3]-outAlpha*255)<=1,key+' actual fade alpha differs');
  if(factor===0)assert.deepEqual(sample.actual,sample.under,key+' actual fade color or alpha differs at transparent endpoint');
  // Recover compatible integer compositor bytes before source-over. Comparing
  // fractional inverses would count PNG unpremultiplication rounding as paint.
  const actual=premulBytes(sample.actual),under=premulBytes(sample.under);
  for(let channel=0;channel<3;channel++){
   const source=Math.max(0,Math.min(alpha*255,color[channel]*alpha+ditherByte(point)))*gain;
   assert.ok(Math.abs(actual[channel]-(source+under[channel]*(1-alpha)))<=1,key+' actual fade color differs');
  }
 }
}

async function capture({win,js,output,name,observation,record={}}){
 const tab=observation.tabs.find(tab=>tab.active),proof={schema:1,source:'installed shell capturePage',pid:process.pid,webContentsId:win.webContents.id,viewport:observation.viewport,activeIndex:tab.index,scrim:observation.scrim,samples:{}};
 record.proof=proof;
 const frames=()=>js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))');
 const image=async suffix=>{
  const image=await win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:false}),scale=Math.max(...image.getScaleFactors()),bytes=image.toPNG({scaleFactor:scale});
  const file=name+'-'+suffix+'.png';await fs.writeFile(path.join(output,file),bytes);
  return{bytes,receipt:{name:file,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20)}};
 };
 await frames();const paint=await image('paint');proof.paint=paint.receipt;
 const original=await js(`(()=>{const tab=document.querySelectorAll('#tabstrip .tab-item')[${tab.index}],value=tab.style.cssText;tab.style.setProperty('background','transparent','important');tab.style.setProperty('background-image','none','important');return value})()`);
 let under;
 try{await frames();under=await image('under');}
 finally{await js(`document.querySelectorAll('#tabstrip .tab-item')[${tab.index}].style.cssText=${JSON.stringify(original)};true`);await frames();}
 assert.deepEqual(await js('('+observe.toString()+')()'),observation,'Paint sampling restores the exact actual tab CSS and geometry');
 proof.under=under.receipt;assert.equal(proof.under.width,proof.paint.width);assert.equal(proof.under.height,proof.paint.height);
 const samplePoints=points(tab,proof.viewport,proof.paint.width,proof.paint.height);
 const sample=bytes=>{const image=decodePNG(bytes);return Object.fromEntries(Object.entries(samplePoints).map(([key,p])=>[key,pixel(image,p.x,p.y)]));};
 const actual=sample(paint.bytes),below=sample(under.bytes);
 for(const [key,point]of Object.entries(samplePoints))proof.samples[key]={point,actual:actual[key],under:below[key]};
 assertPixels(tab,proof);return proof;
}
module.exports={observe,assertTabs,points,cssColor,ditherByte,paintColor,premulBytes,assertPixels,capture};
