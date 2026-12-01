'use strict';
const {randomBytes} = require('node:crypto');
const MAX_BYTES=131072,MAX_WIDTH=640,MAX_HEIGHT=960,MAX_PANES=12;
const ordinary=url=>{try{const u=new URL(url);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}};
const rectangle=r=>r&&['x','y','width','height'].every(k=>Number.isSafeInteger(r[k])&&Math.abs(r[k])<=32768)&&r.width>0&&r.height>0;
/** The callback exposes the current normal browser only. No pane identifier is accepted from the guest. */
class HomeShareCapture {
  constructor({context,onState=()=>{}}){this.context=context;this.onState=onState;this.grant=null;this.scope=null;this.generation=0;this.pending=false;}
  state(){return{active:!!this.grant};}
  changed(){try{this.onState(this.state());}catch{}}
  snapshot(){
    const c=this.context();if(!c?.allowed||!c.browser||c.browser.privateMode||c.browser.disposed||c.browser.mouseSurfaceHold||!c.window||c.window.isDestroyed()||!c.window.isVisible()||c.window.isMinimized()||!c.window.isFocused())return null;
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
  start(){
    const c=this.context();if(!c?.allowed||!c.window||c.window.isDestroyed()||c.browser?.privateMode)throw Error('Показ Дома недоступен в этом режиме.');
    this.stop();this.scope=String(c.scope);this.grant=randomBytes(16).toString('hex');this.generation++;this.changed();
    c.window.show();c.window.focus();return{ok:true,grantId:this.grant};
  }
  stop(){this.grant=null;this.scope=null;this.generation++;this.changed();return{ok:true};}
  async frame(grantId){
    if(!this.grant||grantId!==this.grant)return{ready:false,stopped:true};
    if(this.pending)return{ready:false};
    const original=this.snapshot();if(!original)return{ready:false};
    if(original.scope!==this.scope){this.stop();return{ready:false,stopped:true};}
    const generation=this.generation;this.pending=true;
    const valid=()=>this.grant===grantId&&this.generation===generation&&this.snapshot()?.signature===original.signature;
    try{
      const left=Math.min(...original.panes.map(p=>p.clip.x)),top=Math.min(...original.panes.map(p=>p.clip.y));
      const width=Math.max(...original.panes.map(p=>p.clip.x+p.clip.width))-left,height=Math.max(...original.panes.map(p=>p.clip.y+p.clip.height))-top;
      const scale=Math.min(1,MAX_WIDTH/width,MAX_HEIGHT/height),outWidth=Math.max(1,Math.floor(width*scale)),outHeight=Math.max(1,Math.floor(height*scale));
      const captures=[];
      for(const pane of original.panes){
        if(!valid())return{ready:false};
        const crop={x:Math.max(0,pane.clip.x-pane.bounds.x),y:Math.max(0,pane.clip.y-pane.bounds.y),width:pane.clip.width,height:pane.clip.height};
        if(crop.x+crop.width>pane.bounds.width||crop.y+crop.height>pane.bounds.height)return{ready:false};
        const image=await pane.wc.capturePage(crop,{stayHidden:false,stayAwake:false});
        if(!valid()||image.isEmpty())return{ready:false};
        const x=Math.max(0,Math.floor((pane.clip.x-left)*scale)),y=Math.max(0,Math.floor((pane.clip.y-top)*scale));
        const right=Math.min(outWidth,Math.max(x+1,Math.floor((pane.clip.x+pane.clip.width-left)*scale)));
        const bottom=Math.min(outHeight,Math.max(y+1,Math.floor((pane.clip.y+pane.clip.height-top)*scale)));
        if(right<=x||bottom<=y)continue;
        captures.push({x,y,width:right-x,height:bottom-y,image:image.resize({width:right-x,height:bottom-y,quality:'good'})});
      }
      if(!valid()||!captures.length)return{ready:false};
      for(const quality of [60,40,25,15]){
        let total=0;const images=[];
        for(const capture of captures){const data=capture.image.toJPEG(quality);total+=data.length;images.push({x:capture.x,y:capture.y,width:capture.width,height:capture.height,data:data.toString('base64url')});}
        if(total<=MAX_BYTES&&valid())return{ready:true,width:outWidth,height:outHeight,images};
      }
      return{ready:false};
    }catch{return{ready:false};}
    finally{this.pending=false;}
  }
}
module.exports={HomeShareCapture,ordinary,MAX_BYTES,MAX_WIDTH,MAX_HEIGHT,MAX_PANES};
