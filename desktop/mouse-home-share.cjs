'use strict';
const {randomBytes} = require('node:crypto');
const MAX_BYTES=131072,MAX_WIDTH=640,MAX_HEIGHT=960,MAX_PANES=12;
const HOME_PERFORMANCE=Object.freeze({v:1,mode:'latest-frame',maxBytes:786432,maxWidth:1920,maxHeight:1920,maxImages:12,fps:10});
function performanceProfile(value){
 if(value===undefined||value===null)return null;
 if(typeof value!=='object'||Array.isArray(value)||Object.keys(value).sort().join(',')!==Object.keys(HOME_PERFORMANCE).sort().join(',')||Object.entries(HOME_PERFORMANCE).some(([key,expected])=>value[key]!==expected))throw Error('Invalid Home performance profile');
 return{...HOME_PERFORMANCE};
}
const pixelLimit=(width,height,profile)=>Math.min(2*profile.maxWidth*profile.maxHeight,2*width*height+2*(width+height)*profile.maxImages);
const ordinary=url=>{try{const u=new URL(url);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}};
const rectangle=r=>r&&['x','y','width','height'].every(k=>Number.isSafeInteger(r[k])&&Math.abs(r[k])<=32768)&&r.width>0&&r.height>0;
/** The callback exposes the current normal browser only. No pane identifier is accepted from the guest. */
class HomeShareCapture {
  constructor({context,onState=()=>{}}){this.context=context;this.onState=onState;this.grant=null;this.scope=null;this.generation=0;this.pending=false;this.performance=null;this.resolutionFactor=1;this.lastEncodedBytes=0;this.samples=[];}
  state(){return{active:!!this.grant};}
  diagnostics(){return{active:!!this.grant,profile:this.performance?{...this.performance}:null,samples:this.samples.map(sample=>({...sample}))};}
  changed(){try{this.onState(this.state());}catch{}}
  snapshot(){
    const c=this.context();if(!c?.allowed||!c.browser||c.browser.privateMode||c.browser.disposed||c.browser.mouseSurfaceHold||!c.window||c.window.isDestroyed()||!c.window.isVisible()||c.window.isMinimized()||!c.window.isFocused()&&c.ownedViewerFocused!==true)return null;
    const b=c.browser,desk=b.mouseDesktops?.bank;
    const panes=[...b.tabs.values(),...b.providers.values()].filter(t=>!t.ephemeral&&!t.managedExtension&&t.project===b.project&&t.visible===true&&
      t.view?.getVisible?.()===true&&(!t.clipView||t.clipView.getVisible?.()===true)&&!t.view.webContents.isDestroyed()&&
      (!desk||desk.members[t.id]===desk.active)&&ordinary(t.view.webContents.getURL())&&rectangle(t.bounds)&&rectangle(t.captureGeometry?.clip))
      .slice(0,MAX_PANES).map(t=>({id:t.id,wc:t.view.webContents,url:t.view.webContents.getURL(),epoch:t.navigationEpoch||0,bounds:{...t.bounds},clip:{...t.captureGeometry.clip}}));
    if(!panes.length)return null;
    const size=c.window.getContentSize?.();
    if(!Array.isArray(size)||size.length!==2||panes.some(p=>p.clip.x<0||p.clip.y<0||p.clip.x+p.clip.width>size[0]||p.clip.y+p.clip.height>size[1]||p.clip.width*p.clip.height>16777216))return null;
    const scope=String(c.scope),signature=JSON.stringify([scope,b.project,desk?.active,panes.map(p=>[p.id,p.url,p.epoch,p.bounds,p.clip])]);
    return{scope,signature,panes};
  }
  start(requested){
    const profile=performanceProfile(requested);
    const c=this.context();if(!c?.allowed||!c.window||c.window.isDestroyed()||c.browser?.privateMode)throw Error('Показ Дома недоступен в этом режиме.');
    this.stop();this.scope=String(c.scope);this.grant=randomBytes(16).toString('hex');this.performance=profile;this.resolutionFactor=1;this.lastEncodedBytes=0;this.samples=[];this.generation++;this.changed();
    c.window.show();c.window.focus();return{ok:true,grantId:this.grant};
  }
  stop(){this.grant=null;this.scope=null;this.performance=null;this.generation++;this.changed();return{ok:true};}
  async frame(grantId,options={}){
    if(!this.grant||grantId!==this.grant)return{ready:false,stopped:true};
    const profile=this.performance,cap=profile?.maxBytes||MAX_BYTES;
    if(!options||typeof options!=='object'||Array.isArray(options)||Object.keys(options).some(key=>key!=='budgetBytes')||options.budgetBytes!==undefined&&(!profile||!Number.isSafeInteger(options.budgetBytes)||options.budgetBytes<32768||options.budgetBytes>cap))throw Error('Invalid Home frame budget');
    const budgetBytes=options.budgetBytes??cap;
    if(this.pending)return{ready:false};
    const original=this.snapshot();if(!original)return{ready:false};
    if(original.scope!==this.scope){this.stop();return{ready:false,stopped:true};}
    const generation=this.generation,started=performance.now(),sample={captureMs:0,resizeMs:0,encodeMs:0,totalMs:0,encodePasses:0,budgetBytes,encodedBytes:0,width:0,height:0,panes:original.panes.length,ready:false};this.pending=true;
    const valid=()=>this.grant===grantId&&this.generation===generation&&this.snapshot()?.signature===original.signature;
    try{
      const left=Math.min(...original.panes.map(p=>p.clip.x)),top=Math.min(...original.panes.map(p=>p.clip.y));
      const width=Math.max(...original.panes.map(p=>p.clip.x+p.clip.width))-left,height=Math.max(...original.panes.map(p=>p.clip.y+p.clip.height))-top;
      const baseScale=Math.min(1,(profile?.maxWidth||MAX_WIDTH)/width,(profile?.maxHeight||MAX_HEIGHT)/height);
      let factor=profile?this.resolutionFactor:1;if(profile&&this.lastEncodedBytes>budgetBytes)factor*=Math.sqrt(budgetBytes/this.lastEncodedBytes);
      const scale=baseScale*factor;let outWidth=Math.max(1,Math.floor(width*scale)),outHeight=Math.max(1,Math.floor(height*scale));
      const plans=original.panes.map(pane=>{const x=Math.max(0,Math.floor((pane.clip.x-left)*scale)),y=Math.max(0,Math.floor((pane.clip.y-top)*scale));return{pane,x,y,width:Math.min(outWidth,Math.max(x+1,Math.floor((pane.clip.x+pane.clip.width-left)*scale)))-x,height:Math.min(outHeight,Math.max(y+1,Math.floor((pane.clip.y+pane.clip.height-top)*scale)))-y};});
      if(profile&&plans.reduce((sum,p)=>sum+p.width*p.height,0)>pixelLimit(outWidth,outHeight,profile))return{ready:false};
      let captures=[];
      for(const plan of plans){
        const {pane,x,y,width:outputWidth,height:outputHeight}=plan;
        if(!valid())return{ready:false};
        const crop={x:Math.max(0,pane.clip.x-pane.bounds.x),y:Math.max(0,pane.clip.y-pane.bounds.y),width:pane.clip.width,height:pane.clip.height};
        if(crop.x+crop.width>pane.bounds.width||crop.y+crop.height>pane.bounds.height)return{ready:false};
        const captureAt=performance.now(),image=await pane.wc.capturePage(crop,{stayHidden:false,stayAwake:false});sample.captureMs+=performance.now()-captureAt;
        if(!valid()||image.isEmpty())return{ready:false};
        if(outputWidth<=0||outputHeight<=0)continue;
        const resizeAt=performance.now(),resized=image.resize({width:outputWidth,height:outputHeight,quality:'good'});sample.resizeMs+=performance.now()-resizeAt;
        captures.push({x,y,width:outputWidth,height:outputHeight,image:resized});
      }
      if(!valid()||!captures.length)return{ready:false};
      for(const [pass,quality] of (profile?[60,60,60]:[60,40,25,15]).entries()){
        const encodeAt=performance.now();sample.encodePasses++;
        let total=0;const images=[];
        for(const capture of captures){const data=capture.image.toJPEG(quality);total+=data.length;images.push({x:capture.x,y:capture.y,width:capture.width,height:capture.height,data});}
        sample.encodeMs+=performance.now()-encodeAt;sample.encodedBytes=total;sample.width=outWidth;sample.height=outHeight;
        if(total<=budgetBytes&&valid()){
          if(profile){this.lastEncodedBytes=total;this.resolutionFactor=total<budgetBytes*.6?Math.min(1,factor*1.2):factor;}
          sample.ready=true;return{ready:true,width:outWidth,height:outHeight,images:images.map(image=>({...image,data:image.data.toString('base64url')}))};
        }
        if(profile&&pass<2&&valid()){
          // Rescale only after observing an oversized encode. The next frame
          // starts from this measured size; no old frames accumulate in a queue.
          const shrink=Math.min(.9,Math.sqrt(budgetBytes/Math.max(1,total))*.9),nextWidth=Math.max(1,Math.floor(outWidth*shrink)),nextHeight=Math.max(1,Math.floor(outHeight*shrink)),resizeAt=performance.now();
          captures=captures.map(capture=>{const x=Math.min(nextWidth-1,Math.floor(capture.x*shrink)),y=Math.min(nextHeight-1,Math.floor(capture.y*shrink)),right=Math.min(nextWidth,Math.max(x+1,Math.floor((capture.x+capture.width)*shrink))),bottom=Math.min(nextHeight,Math.max(y+1,Math.floor((capture.y+capture.height)*shrink)));return{x,y,width:right-x,height:bottom-y,image:capture.image.resize({width:right-x,height:bottom-y,quality:'good'})};});
          sample.resizeMs+=performance.now()-resizeAt;outWidth=nextWidth;outHeight=nextHeight;factor*=shrink;
          if(captures.reduce((sum,p)=>sum+p.width*p.height,0)>pixelLimit(outWidth,outHeight,profile))return{ready:false};
        }
      }
      return{ready:false};
    }catch{return{ready:false};}
    finally{this.pending=false;if(generation===this.generation){sample.totalMs=performance.now()-started;this.samples.push(sample);if(this.samples.length>60)this.samples.shift();}}
  }
}
module.exports={HomeShareCapture,ordinary,MAX_BYTES,MAX_WIDTH,MAX_HEIGHT,MAX_PANES,HOME_PERFORMANCE,performanceProfile,pixelLimit};
