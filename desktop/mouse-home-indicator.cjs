'use strict';

// A single self-contained painter. The host owns time, the clear and the device scale.
function paintMouse(ctx,t) {
  if (!(t>0 && t<1)) return;
  const c=ctx, pi=Math.PI, sin=Math.sin, cos=Math.cos;
  const sat=x=>Math.min(1,Math.max(0,x)), smooth=x=>x*x*(3-2*x);
  const ramp=(a,b)=>smooth(sat((t-a)/(b-a)));
  const pulse=(a,b,d)=>ramp(a,b)*(1-ramp(b,d));
  const wave=(a,b)=>sin(pi*sat((t-a)/(b-a)));
  const rim='#fffdf5', ink='#10121b', dark='#070a12', cream='#fff9ea';
  function grad(x,y,u,v,...colors){
    const g=c.createLinearGradient(x,y,u,v);
    colors.forEach((color,k)=>g.addColorStop(k/(colors.length-1),color));
    return g;
  }
  function finish(fill,edge,w=1){
    if(edge){c.strokeStyle=edge;c.lineWidth=w;c.stroke();}
    if(fill){c.fillStyle=fill;c.fill();}
  }
  function oval(x,y,rx,ry,color,edge,w,angle=0){
    c.beginPath(); c.ellipse(x,y,rx,ry,angle,0,2*pi); finish(color,edge,w);
  }
  function path(points,fill,edge,w){
    c.beginPath(); c.moveTo(...points[0]);
    for(let i=1;i<points.length;i++){
      const p=points[i];
      if(p.length===2)c.lineTo(...p);
      else if(p.length===4)c.quadraticCurveTo(...p);
      else c.bezierCurveTo(...p);
    }
    if(fill)c.closePath();
    finish(fill,edge,w);
  }
  function shadow(x,y,rx,ry,opacity){
    c.save();c.translate(x,y);c.scale(rx,ry);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,'rgba(12,13,21,'+opacity+')');g.addColorStop(1,'rgba(12,13,21,0)');
    oval(0,0,1,1,g);c.restore();
  }
  function star(x,y,r){
    if(r<.01)return;
    c.save(); c.translate(x,y); c.scale(r,r);
    path([[0,-1],[.08,-.15,.62,0],[.08,.15,0,1],[-.08,.15,-.62,0],[-.08,-.15,0,-1]],'#ffe193','#9e611a',.14);
    oval(0,0,.14,.27,'white'); c.restore();
  }
  c.save();
  c.lineJoin='round';c.lineCap='round';
  const show=ramp(0,.063)*(1-ramp(.929,1));
  const pop=show+.043*pulse(.041,.066,.095)+.031*pulse(.897,.918,.946);
  c.globalAlpha*=show;
  c.translate(127,151); c.scale(.5+.5*pop,pop);
  const open=ramp(.078,.206)-ramp(.816,.913);
  const swing=open*(2.15+.051*pulse(.171,.203,.251))+.049*pulse(.913,.926,.944);
  const hinge=-33;
  shadow(-7,1,75,8,.38);
  shadow(-30-23*open,1+6*open,37,5,.24*open);

  // The four cubic spans and the flared feet are the Mouse burrow.svg silhouette.
  function burrow(scale,color,edge,w){
    c.save();c.scale(scale,scale);
    path([[-54,0],[-39,0,-33,-9,-33,-24],[-33,-51],[-33,-75,-21,-93,0,-93],
      [21,-93,33,-75,33,-51],[33,-24],[33,-9,39,0,54,0]],color,edge,w);
    c.restore();
  }
  burrow(1.064,'#20232c',rim,3.8);
  burrow(1.036,grad(-32,-87,20,-4,'#7b8797','#343946','#181b24','#666d78'));
  burrow(.994,grad(0,-90,0,0,'#030408','#0d121f','#242d3c','#77828a'),dark,2.1);
  c.save();
  c.globalAlpha*=open;
  const light=c.createRadialGradient(5,-11,0,5,-11,62);
  light.addColorStop(0,'rgba(255,218,159,.84)');light.addColorStop(.58,'rgba(255,188,102,.24)');
  light.addColorStop(1,'rgba(255,181,82,0)');
  burrow(.953,light);
  path([[-29,-4],[30,-4],[60,6],[-67,6]],grad(0,-4,0,6,'rgba(255,220,167,.47)','rgba(255,217,153,0)'));
  for(let k=0;k<7;k++){
    const v=(t*1.7+.38197*k)%1;
    c.save();c.globalAlpha*=.55*sin(v*pi);
    oval(23*sin(k*5.54+v),-7-64*v,.5+k%3*.29,.5+k%3*.29,'#ffebc0'); c.restore();
  }
  c.restore();

  // Swing a rounded door around its left jamb. Its free edge comes toward the viewer.
  function door(){
    const project=(x,y,depth=0)=>{
      const z=x*sin(swing)+depth*cos(swing), p=315/(315-z);
      return [hinge+(x*cos(swing)-depth*sin(swing))*p,-42+(y+42)*p];
    };
    function leaf(inset,depth,color,edge,width){
      const p=(x,y)=>project(x,y,depth);
      const l=inset,r=66-inset,top=-92+inset,b=-1-inset;
      path([p(l,b),p(l,-51),[...p(l,-75+inset*.6),...p(12+inset*.6,top),...p(33,top)],
        [...p(54-inset*.6,top),...p(r,-75+inset*.6),...p(r,-51)],p(r,b)],color,edge,width);
    }
    const front=cos(swing)>0;
    leaf(0,front?-4:4,'#11141f',rim,2.8);
    leaf(0,0,grad(0,-95,0,8,'#545d6b','#292e3d','#171a23','#30333e'),ink,1.8);
    if(Math.abs(cos(swing))<.052)return;
    leaf(3,0,grad(0,-95,0,10,'#626c79','#282e3b','#12161e'),front?'#8893a3':'#5e6571',.9);
    leaf(6,0,grad(-23,-89,6,-3,'#262c37','#171c27','#373e4b'),'#11141d',1.25);
    c.save();c.clip();
    for(let i=0;i<5;i++){
      const x=13+10*i;
      path([project(x,-89),project(x,-5)],null,'#121620',1.3);
      path([project(x+1,-89),project(x+1,-5)],null,'rgba(255,255,255,.085)',.9);
    }
    c.restore();
    for(const y of [-50,-14]){
      const a=project(0,y),b=project(10,y);
      path([a,b],null,dark,4.7);path([a,b],null,'#c19a5b',3.2);
      path([a,project(7,y)],null,'#ffe8aa',1.1);
    }
    // Inlaid pixel badge matches mouse-head.json at its native 19:17 ratio.
    c.save();
    const [cx,cy]=project(33,-55);
    c.translate(cx,cy);c.scale(Math.abs(cos(swing))*1.12,1.12);
    oval(0,0,13.8,13.8,'#10151e','#adb3bf',1.7);
    const pixels=[114716,254014,520319,520319,520319,254014,114716,19856,85396,49176,352309,41000,69732,135362,14720,16128,14336];
    c.fillStyle='#f9dc9d';
    for(let y=0;y<17;y++)for(let x=0;x<19;x++)if(pixels[y]&(1<<(18-x)))c.fillRect(x-9.5,y-8.5,1.08,1.08);
    c.restore();
    const [kx,ky]=project(54,-31,front?4:-4);
    oval(kx,ky+1,4.7,4.9,dark);
    oval(kx,ky,4,4,grad(kx-3,ky-3,kx+2,ky+3,'#fff2c0','#dfac59','#995724'));
    oval(kx-1.2,ky-1.5,1.25,.95,'white');
  }
  door();

  // Each stride travels about two paw lengths. Hips lead the turn, ears and tail lag.
  const depart=ramp(.193,.439),home=ramp(.70,.839),outside=depart-home;
  const visible=ramp(.178,.224)*(1-ramp(.806,.846));
  if(visible>.0001){
    const up=ramp(.411,.517)-ramp(.615,.688);
    const running=ramp(.193,.256)-ramp(.385,.449)+ramp(.675,.732)-ramp(.80,.846);
    const turn=ramp(.645,.718),dir=1-2*turn;
    const travel=depart*1.93+home*1.57;
    const stride=2*pi*travel, lift=running*sin(stride)**2;
    const brace=pulse(.402,.433,.469)+pulse(.611,.653,.706);
    const x=-1+outside*80+2.8*pulse(.36,.411,.465)+4*pulse(.62,.667,.716);
    const scale=.57+.43*outside;
    const bob=5.6*lift-3.9*brace+6*pulse(.644,.687,.735);
    const y=-8*(1-outside)-bob;
    c.save();
    c.globalAlpha*=visible;
    shadow(x,-6*(1-outside)+1,scale*(30-4*lift),5*scale,.42-.12*lift);
    c.translate(x,y);c.scale(scale,scale);

    // Tip traces the previous direction before following the return sprint.
    const trail=(.62+.38*outside)*(1-2*ramp(.666,.752)),sway=sin(t*19+1);
    const swingTail=sin(stride-1.35)*running;
    const tail=[[-9*dir,-15],[-22*dir,-17,-22*trail,-1,-37*trail,-5-bob],
      [-55*trail,-8-bob,-39*trail,-24-swingTail*6,-53*trail,-21+6*sway-swingTail*4]];
    path(tail,null,rim,5.2);path(tail,null,'#322c39',3.5);path(tail,null,'#d99686',1.8);
    const lean=4*dir*running-1.3*up;
    for(const side of [-1,1]){
      const step=cos(stride)*side*running;
      const kick=Math.max(0,sin(stride)*side)*running;
      const toeX=side*7+step*12*dir+dir*1.1;
      const toeY=-3.2+bob-lift*4.6-8*kick-5.5*pulse(.65,.687,.727);
      const leg=[[side*6,-16],[side*8+step*8*dir+dir*3,-9-4*kick,toeX,toeY]];
      path(leg,null,rim,8);path(leg,null,'#141621',6);
      oval(toeX+1.2*dir,toeY,6.6,3.1,'#171a25',rim,2.3,-dir*.3*step);
      oval(toeX+4*dir,toeY-.4,2.5,1.55,'#e6aa94');
    }

    c.save();
    c.translate(lean,-21.5-up*2);
    c.rotate(dir*running*.2);
    oval(0,0,13.6,14.7,grad(-12,-9,12,9,'#484d5f','#171925','#080b12'),rim,2.8);
    oval(3*dir,2,8.8,10.8,grad(0,-4,0,12,cream,'#e2cfb8'));
    // Soft paws fold up under the chin, then swing opposite the legs.
    for(const side of [-1,1]){
      const reach=-side*cos(stride)*running;
      const px=side*(9-3.8*up)+dir*(3+8*reach),py=3.7-up*6.1-6*reach;
      const arm=[[side*9,-7],[side*15+4*reach*dir,5,px,py]];
      path(arm,null,rim,7.8);path(arm,null,ink,5.9);
      oval(px,py,3.3,3.35,'#f6bba6',ink,1.8);
      oval(px-.5,py-1.35,1.6,.82,'#fff1de');
    }
    c.restore();

    const look=up+.1*pulse(.465,.519,.546);
    const angle=-dir*(.095+.37*look)+.06*running*sin(stride)+.13*brace;
    const face=1-2*ramp(.639,.708);
    c.save();
    c.translate(lean+4*face+2*look,-45.3-5.1*look-1.55*lift+1.15*brace+.48*sin(29*t));
    c.rotate(angle);
    for(const side of [-1,1]){
      const far=side*face;
      const ex=side*18-1.7*face,ey=-16+.7*far-1.5*lift+side*1.8*pulse(.538,.565,.595);
      const size=14.7-1.4*far;
      oval(ex,ey,size,size,grad(ex-8,ey-10,ex+5,ey+11,'#393d49','#11131c','#060813'),rim,3.4);
      oval(ex,ey+1,size*.64,size*.64,grad(ex,ey-10,ex,ey+10,'#b36162','#ffb79f'),dark,2.3);
      path([[ex-8,ey-8],[ex-4,ey-12,ex+1,ey-11]],null,'rgba(255,255,255,.42)',1.65);
    }
    oval(0,0,22.8,20.2,grad(-19,-17,17,11,'#484b5c','#181b26','#070a10'),rim,2.5);
    c.translate(4.5*face,-2.1*look);
    const nose=6.4*face,ny=14-3.2*look;
    const mask=[[-17,1],[-17,-11,-6,-14,0,-8],[7,-15,17,-10,17,1],
      [18,8,10+nose,14,nose,18],[nose-7,20,-18,11,-17,1]];
    path(mask,grad(0,-11,0,17,'#fffdf3','#ffefd6'),ink,1.9);
    const blink=pulse(.30,.313,.327)+pulse(.530,.544,.557)+pulse(.635,.65,.666);
    for(const side of [-1,1]){
      const eyeX=side*6.5+1.4*face, eyeY=1.1-3.25*look;
      oval(12*side,6-look,3.5,1.95,'#f6b99c');
      if(blink>.89){
        path([[eyeX-2.8,eyeY],[eyeX,eyeY+2,eyeX+2.8,eyeY]],null,dark,1.7);
      }else{
        const h=1-blink;
        oval(eyeX,eyeY,3.1,4.45*h,dark);
        oval(eyeX+.8*face,eyeY-1.6*h,1.14,1.17*h,'white');
        oval(eyeX-.86,eyeY+1.66*h,.54,.54*h,'#b9cbdf');
      }
      for(const j of [-1,1]){
        const whisker=[[nose+side*6,ny-2+j*1.5],[side*17+nose*.67,ny-4+j*5,side*26+nose*.5,ny-3+j*8+.75*sin(58*t)]];
        path(whisker,null,rim,2.25);path(whisker,null,ink,1.13);
      }
    }
    path([[nose-4,ny+2],[nose,ny+5,nose+3.5,ny+1]],null,ink,1.1);
    oval(nose,ny-1,4.75,3.6,grad(nose,ny-5,nose,ny+2,'#434654','#090b14'),rim,1.3);
    oval(nose-1.3,ny-2.15,1.55,.73,'#f7fbff');
    c.restore();
    c.restore();

    star(115,-91,9*wave(.474,.607));
    star(128,-77,5*wave(.511,.631));
    for(let k=0;k<3;k++){
      const f=sat((t-.694-.016*k)/.087);
      if(f>0&&f<1){
        const xx=98+f*22+k*4,yy=-3-8*k-6*sin(f*pi);
        c.save();c.globalAlpha*=sin(f*pi);
        path([[xx-13*(1-f),yy],[xx,yy-1]],null,rim,3.6);
        path([[xx-13*(1-f),yy],[xx,yy-1]],null,'#4f5364',1.6);c.restore();
      }
    }
  }
  c.restore();
}

// Native, click-through layer. It is never injected into the site, never reads
// the page, and never sends a tab ID, URL or any other user data to the canvas.
function indicatorPage(){
  const nonce=require('node:crypto').randomBytes(16).toString('hex');
  const policy="default-src 'none'; script-src 'nonce-"+nonce+"'; style-src 'nonce-"+nonce+"'; base-uri 'none'; form-action 'none'";
  const script=`const paintMouse=${paintMouse.toString()};
const c=document.querySelector('canvas'),x=c.getContext('2d');
const scale=Math.min(3,Math.max(1,devicePixelRatio));
c.width=Math.round(innerWidth*scale);c.height=Math.round(innerHeight*scale);
x.scale(c.width/300,c.height/200);
const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
let start;
function frame(stamp){
 if(start==null)start=stamp;
 const t=(stamp-start)/(reduced?950:3400);
 x.clearRect(0,0,300,200);
 if(t>=1)return;
 x.save();paintMouse(x,reduced ? .52 : t);x.restore();
 requestAnimationFrame(frame);
}
requestAnimationFrame(frame);`;
  return '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+policy+'">'+
    '<style nonce="'+nonce+'">html,body,canvas{display:block;width:100%;height:100%;margin:0;overflow:hidden;background:transparent;pointer-events:none}</style></head>'+
    '<body><canvas aria-hidden="true"></canvas><script nonce="'+nonce+'">'+script+'</script></body></html>';
}

function createIndicator({electron,win,browser,signal}){
  const seen=new WeakSet();
  let current=null;
  function cleanup(item){
    if(!item||current!==item)return;
    current=null;
    clearTimeout(item.timeout);clearInterval(item.timer);
    for(const name of ['blur','hide','minimize','closed'])win.removeListener(name,item.close);
    try{if(!item.layer.isDestroyed())item.layer.destroy();}catch{}
  }
  signal.addEventListener('abort',()=>cleanup(current),{once:true});
  function rectangle(tab,stillAllowed){
    if(signal.aborted||!tab||tab.privateMode||tab.internal||tab.lane==='side'||!tab.visible||
      browser.mouseSurfaceHold||browser.privateMode||browser.disposed||browser.tabs.get(tab.id)!==tab||
      tab.view?.webContents?.isDestroyed()||tab.view?.getVisible?.()===false||
      win.isDestroyed()||!win.isVisible()||win.isMinimized()||!win.isFocused()||!stillAllowed())return null;
    const box=tab.captureGeometry?.clip||tab.bounds;
    if(!box||box.width<82||box.height<60)return null;
    const area=win.getContentBounds(),scale=Math.min(1,(box.width-8)/300,(box.height-8)/200);
    const width=Math.round(300*scale),height=Math.round(200*scale);
    const x=Math.round(area.x+box.x+(box.width-width)/2),y=Math.round(area.y+box.y+(box.height-height)/2);
    if(![x,y,width,height].every(Number.isFinite)||x<area.x||y<area.y||
      x+width>area.x+area.width||y+height>area.y+area.height)return null;
    return {x,y,width,height};
  }
  return function indicate(id,stillAllowed){
    const tab=browser.tabs.get(id);
    if(!tab||!electron.BrowserWindow||seen.has(tab)||signal.aborted)return false;
    let item;
    try{
      const bounds=rectangle(tab,stillAllowed);
      if(!bounds)return false;
      cleanup(current);
      const layer=new electron.BrowserWindow({...bounds,parent:win,title:'Mouse',show:false,
        frame:false,transparent:true,backgroundColor:'#00000000',hasShadow:false,roundedCorners:false,
        skipTaskbar:true,focusable:false,acceptFirstMouse:false,resizable:false,movable:false,
        minimizable:false,maximizable:false,fullscreenable:false,enableLargerThanScreen:false,
        webPreferences:{partition:'mouse-indicator',nodeIntegration:false,contextIsolation:true,sandbox:true,
          webSecurity:true,devTools:false,spellcheck:false,backgroundThrottling:false}});
      current=item={layer,close:()=>cleanup(item)};
      seen.add(tab);
      layer.setIgnoreMouseEvents(true);
      layer.setContentProtection?.(true);
      layer.webContents.setWindowOpenHandler(()=>({action:'deny'}));
      layer.webContents.on('will-navigate',evt=>evt.preventDefault());
      layer.webContents.on('will-attach-webview',evt=>evt.preventDefault());
      layer.once('closed',item.close);
      for(const name of ['blur','hide','minimize','closed'])win.on(name,item.close);
      // Cancel on layout or document changes instead of following a replacement.
      const valid=()=>{
        try{
          if(current!==item||layer.isDestroyed())return false;
          const r=rectangle(tab,stillAllowed);
          return !!r&&r.x===bounds.x&&r.y===bounds.y&&r.width===bounds.width&&r.height===bounds.height;
        }catch{return false;}
      };
      item.timer=setInterval(()=>{if(!valid())cleanup(item);},90);
      item.timer.unref?.();
      item.timeout=setTimeout(item.close,2400);
      const url='data:text/html;charset=utf-8,'+encodeURIComponent(indicatorPage());
      void layer.loadURL(url).then(()=>{
        if(!valid())return cleanup(item);
        clearTimeout(item.timeout);
        layer.showInactive();
        item.timeout=setTimeout(item.close,3600);
      }).catch(item.close);
      return true;
    }catch{cleanup(item);return false;}
  };
}
module.exports={paintMouse,createIndicator,indicatorPage};
