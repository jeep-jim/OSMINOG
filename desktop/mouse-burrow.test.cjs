'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {contour}=require('./mouse/burrow-motion.js');
const near=(a,b,epsilon=.002)=>assert.ok(Math.abs(a-b)<=epsilon,`${a} differs from ${b}`);

// Sample SVG independently of the production geometry: each cubic is evaluated
// from its four control points, while H/V and closure become straight edges.
function samplePath(d,steps=24){
 const tokens=d.match(/[A-Za-z]|-?(?:\d*\.)?\d+(?:e[-+]?\d+)?/g),points=[];let i=0,x=0,y=0,start;
 const add=(nx,ny)=>{x=nx;y=ny;points.push({x,y});};
 while(i<tokens.length){const cmd=tokens[i++];
  if(cmd==='M'){add(Number(tokens[i++]),Number(tokens[i++]));start={x,y};}
  else if(cmd==='H')add(Number(tokens[i++]),y);
  else if(cmd==='V')add(x,Number(tokens[i++]));
  else if(cmd==='C'){
   const ax=x,ay=y,bx=Number(tokens[i++]),by=Number(tokens[i++]),cx=Number(tokens[i++]),cy=Number(tokens[i++]),dx=Number(tokens[i++]),dy=Number(tokens[i++]);
   for(let t=1;t<=steps;t++){const u=t/steps,v=1-u;add(v*v*v*ax+3*v*v*u*bx+3*v*u*u*cx+u*u*u*dx,v*v*v*ay+3*v*v*u*by+3*v*u*u*cy+u*u*u*dy);}
  }else if(cmd==='Z')add(start.x,start.y);else throw Error('Unknown SVG command '+cmd);
 }
 return points;
}
function properIntersection(a,b,c,d){
 const side=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x),eps=1e-8;
 return side(a,b,c)*side(a,b,d)<-eps&&side(c,d,a)*side(c,d,b)<-eps;
}

test('the fixed Nora arch keeps its original symmetric silhouette without self-intersections',()=>{
 for(const width of [320,701,1000,987.25])for(const height of [80,240,440,580]){
  const s=contour({width,height}),points=samplePath(s.d),closed=[...points,points[0]];
  assert.ok(!/NaN|Infinity/.test(s.d));near(s.start+s.end,width);near(s.left+s.right,width);
  for(let i=0;i<points.length;i++){
   const p=points[i],mirror=points[points.length-1-i];near(p.x+mirror.x,width);near(p.y,mirror.y);
   assert.ok(p.x>=-.002&&p.x<=width+.002&&p.y>=-.002&&p.y<=height+.002,JSON.stringify({width,height,p}));
  }
  near(points[0].y,height);near(points.at(-1).y,height);assert.ok(points.some(p=>Math.abs(p.y)<.002));
  for(let i=1;i<closed.length;i++)for(let j=i+2;j<closed.length;j++)assert.equal(properIntersection(closed[i-1],closed[i],closed[j-1],closed[j]),false,JSON.stringify({width,height,i,j}));
 }
});

function controllerFixture({deferReady=false,deferPlay=false,effectTimingCache=false,timelineLag=0,startNow=0,trace=false,preparePaint,livePresentation=false,fitContent}={}){
 let now=startNow,lag=timelineLag,footerTop=772,viewportWidth=1280,viewportHeight=800,contentHeight=440,reads=0,writes=0,clockReads=0,rafId=0,rafRequests=0;const created=[],animations=[],observers=[],listeners=new Map(),settled=[],rafs=new Map(),readiness=[];
 class Animation{
  constructor(node,frames,options){this.node=node;this.keyframes=frames;this.options=options;this.rate=1;this.pendingRate=null;this.hold=0;this.started=now;this.running=false;this.cancelled=false;this.keyframeUpdates=0;this.createdAt=now;this.calls={pause:0,play:0,updatePlaybackRate:0,currentTime:0,startTime:0,playbackRate:0};this.willChangeAtCreation=node.style.willChange;this.pauseReady=deferReady?new Promise(resolve=>readiness.push(()=>resolve(this))):Promise.resolve(this);this.ready=this.pauseReady;this.newFinished();this.effect={getComputedTiming:()=>({progress:this.effectState().progress}),getKeyframes:()=>this.keyframes.map(frame=>({...frame})),setKeyframes:frames=>{this.keyframes=frames.map(frame=>({...frame}));this.keyframeUpdates++;this.effectTime=this.effectIdle=undefined;this.effectTiming=null;}};animations.push(this);}
  newFinished(){this.finished=new Promise((resolve,reject)=>{this.resolve=resolve;this.reject=reject;});this.completed=false;}
  // Reverse playback may report a value just above duration at resolution;
  // preserve that observation instead of hiding it with a two-sided clamp.
  get currentTime(){if(this.running&&now===this.readyObservedAt&&this.readyObservedTime!==undefined)return this.readyObservedTime;const value=this.running?(now-this.startTime)*this.rate:this.hold;return this.running?(this.rate<0?Math.max(0,value):Math.min(this.options.duration,value)):value;}
  set currentTime(value){this.calls.currentTime++;this.hold=value;this.started=now;}
  get startTime(){return this.pending||!this.running?null:this.started-this.hold/this.rate;}
  set startTime(value){this.calls.startTime++;this.started=value;this.hold=0;this.pending=false;this.running=true;this.resolvePlay?.(this);this.resolvePlay=null;}
  get playState(){return this.cancelled?'idle':this.completed?'finished':this.running||this.pending?'running':'paused';}
  get playbackRate(){return this.rate;}
  set playbackRate(rate){this.calls.playbackRate++;const value=this.currentTime;this.pendingRate=null;this.rate=rate;this.hold=value;this.started=now;}
  get effectivePlaybackRate(){return this.pendingRate??this.rate;}
  // Chromium152 TimingCalculations::CalculatePhase/Timing::CalculateTimings:
  // an exact end is after/non-current when forwards, active/current backwards.
  // AnimationEffect::UpdateInheritedTime caches by time and idle state, without
  // a rate key. A rate-only update can therefore retain the previous phase.
  // SetKeyframes clears that timing/effect cache even for identical keyframes;
  // pausing a finished animation renews its promise when it leaves finished.
  effectState(){const time=this.currentTime;if(!effectTimingCache||this.effectTime!==time||this.effectIdle!==this.cancelled){const phase=time<=0&&this.rate<0?'before':time>=this.options.duration&&this.rate>=0?'after':'active';this.effectTime=time;this.effectIdle=this.cancelled;this.effectTiming={phase,isCurrent:!this.cancelled&&(phase==='active'||phase==='before'&&this.rate>0||phase==='after'&&this.rate<0),progress:Math.max(0,Math.min(1,time/this.options.duration))};}return this.effectTiming;}
  pause(){this.calls.pause++;this.hold=this.currentTime;this.running=false;this.pending=false;this.resolvePlay?.(this);this.resolvePlay=null;this.ready=this.pauseReady;if(this.completed)this.newFinished();}
  updatePlaybackRate(rate){this.calls.updatePlaybackRate++;if(deferPlay&&(this.running||this.pending)){this.pendingRate=rate;return;}this.playbackRate=rate;}
  beginPlay(){const value=this.currentTime;if(this.completed)this.newFinished();this.hold=value;this.started=now;if(deferPlay){if(!this.pending)this.ready=new Promise(resolve=>{this.resolvePlay=resolve;});this.pending=true;this.running=false;}else this.running=true;}
  play(){this.calls.play++;this.beginPlay();}
  browserReady(startTime,reportedTime){if(!this.pending||this.cancelled)return;if(this.pendingRate!==null)this.playbackRate=this.pendingRate;this.pending=false;this.running=true;this.started=startTime===undefined?now:startTime+this.hold/this.rate;this.readyObservedAt=now;this.readyObservedTime=reportedTime;this.resolvePlay?.(this);this.resolvePlay=null;}
  cancel(){this.running=false;this.cancelled=true;if(!this.completed)this.reject(Object.assign(Error('cancelled'),{name:'AbortError'}));}
  advance(){if(!this.running||this.cancelled)return;const value=this.currentTime;if(this.rate>0?value>=this.options.duration:value<=0){this.hold=value;this.running=false;this.completed=true;this.resolve(this);}}
 }
 class Node{
  constructor(){this.style=new Proxy({setProperty(k,v){this[k]=v;}},{set(object,key,value){writes++;object[key]=value;return true;}});this.dataset={};this.attrs=new Map();this.children=[];this.hidden=false;this.inert=false;this.parentNode=null;}
  setAttribute(k,v){writes++;this.attrs.set(k,String(v));}getAttribute(k){return this.attrs.get(k)??null;}hasAttribute(k){return this.attrs.has(k);}removeAttribute(k){writes++;this.attrs.delete(k);}
  append(...nodes){for(const node of nodes){node.parentNode?.removeChild(node);this.children.push(node);node.parentNode=this;}}
  removeChild(node){this.children.splice(this.children.indexOf(node),1);node.parentNode=null;}
  insertBefore(node,before){node.parentNode?.removeChild(node);const at=this.children.indexOf(before);this.children.splice(at<0?this.children.length:at,0,node);node.parentNode=this;}
  // Element.animate creates and plays; it does not return a paused player.
  // Keep the initial pending promise separate from explicit pause/play calls.
  animate(frames,options){const animation=new Animation(this,frames,options);animation.beginPlay();animation.initialReady=animation.ready;return animation;}
 }
 const path=new Node(),clip=new Node(),local=new Node(),glass=new Node(),tray=new Node(),content=new Node(),footer=new Node(),button=new Node(),toolbar=new Node();
 local.append(path);tray.append(local,glass,content);local.querySelector=s=>s===':scope>path'?path:s==='clipPath path'?clip:null;tray.querySelector=s=>s==='.desk-burrow-shape'?local:s==='.desk-glass'?glass:null;
 tray.getBoundingClientRect=()=>{reads++;return{width:Math.min(1000,viewportWidth-12)};};footer.getBoundingClientRect=()=>{reads++;return{top:footerTop};};toolbar.getBoundingClientRect=()=>{reads++;return{bottom:40};};
 content.getBoundingClientRect=()=>{reads++;return{height:contentHeight};};
 Object.defineProperty(content,'scrollHeight',{get(){throw Error('Nora must fit natural content rather than a scroller');}});
 const body=new Node(),classes=new Set();body.classList={add:c=>classes.add(c),remove:c=>classes.delete(c),contains:c=>classes.has(c)};
 const media={matches:false,addEventListener(_type,fn){this.change=fn;}};
 const ctx={console,Date:{now:()=>1700000000000+now},performance:{timeOrigin:1700000000000,now(){clockReads++;return now;}},document:{body,timeline:{get currentTime(){return now-lag;}},createElementNS(){const node=new Node();created.push(node);return node;},createElement(){const node=new Node();created.push(node);return node;},querySelector:s=>s==='.toolbar'?toolbar:created.find(n=>'#'+n.id===s)},window:{addEventListener:(type,fn)=>listeners.set(type,fn)},matchMedia:()=>media,getComputedStyle:()=>{reads++;return{borderTopWidth:'1px'};},ResizeObserver:class{constructor(fn){observers.push(fn);}observe(){}},requestAnimationFrame(fn){rafRequests++;rafs.set(++rafId,fn);return rafId;},cancelAnimationFrame(id){rafs.delete(id);},innerWidth:viewportWidth,innerHeight:viewportHeight};
 vm.createContext(ctx);vm.runInContext(fs.readFileSync(require.resolve('./mouse/burrow-motion.js'),'utf8'),ctx);
 const motion=ctx.createMouseBurrowMotion({tray,content,footer,button,trace,preparePaint,livePresentation,fitContent,settled:opened=>settled.push(opened)});
 const at=async time=>{assert.ok(time>=now);now=time;for(const animation of animations){animation.advance();if(effectTimingCache)animation.effectState();}await Promise.resolve();};
 const paint=async(time=now)=>{await at(time);const pending=[...rafs.values()];rafs.clear();for(const callback of pending)callback(now);await Promise.resolve();};
 const warm=async()=>{await Promise.resolve();await Promise.resolve();await paint();await paint();};
 return{motion,tray,content,footer,classes,settled,created,animations,local,path,clip,at,paint,warm,ready(count=Infinity){for(const resolve of readiness.splice(0,count))resolve();},async playReady(startTime,reportedTime){lag=0;for(const animation of animations)animation.browserReady(startTime,reportedTime);await Promise.resolve();await Promise.resolve();},frameCallbacks:()=>[...rafs.values()],get queuedFrames(){return rafs.size;},get frameRequests(){return rafRequests;},get clockReads(){return clockReads;},get time(){return now;},counts:()=>({reads,writes}),resize({width=viewportWidth,top=footerTop,height=viewportHeight}={}){viewportWidth=width;viewportHeight=height;footerTop=top;ctx.innerWidth=width;ctx.innerHeight=height;listeners.get('resize')();},observed(){observers[0]([{target:tray,contentRect:{width:Math.min(1000,viewportWidth-12),height:440}},{target:footer,contentRect:{width:viewportWidth,height:28}}]);},changeContent(height){contentHeight=height;observers[0]([{target:content,contentRect:{width:800,height}}]);},reduced(value){media.matches=value;media.change();}};
}

test('native paint preparation consumes no part of the unchanged300ms animation timeline',async()=>{
 let finish,calls=0;const f=controllerFixture({trace:true,preparePaint:()=>{calls++;return new Promise(resolve=>{finish=resolve;});}}),opening=f.motion.open();
 await f.warm();await Promise.resolve();assert.equal(calls,1);assert.equal(f.tray.dataset.motion,'opening');assert.equal(f.content.inert,true);
 await f.at(900);assert.equal(f.motion.progress,0);assert.ok(f.animations.every(player=>!player.running&&player.currentTime===0&&player.startTime===null));
 finish(true);await Promise.resolve();await Promise.resolve();assert.ok(f.animations.every(player=>player.running&&player.startTime===900&&player.options.duration===300));
 await f.at(1050);near(f.motion.progress,.5);await f.at(1200);assert.equal(await opening,true);
 const report=f.motion.diagnostics(),paint=report.events.find(row=>row.event==='paint-ready'),play=report.events.find(row=>row.event==='play-request');assert.equal(paint.performanceNow,900);assert.equal(play.performanceNow,900);
 const closing=f.motion.close();await f.warm();assert.equal(calls,1,'Closing an already painted panel needs no opening readback');await f.at(1500);assert.equal(await closing,true);
});

test('failed native paint aborts opening instead of replacing motion with an endpoint',async()=>{
 const f=controllerFixture({preparePaint:async()=>false}),opening=f.motion.open(),rejected=assert.rejects(opening,/ещё не отрисован/);
 await f.warm();await rejected;assert.equal(f.motion.progress,0);assert.equal(f.content.inert,true);assert.ok(f.animations.every(player=>player.cancelled&&!player.running));assert.deepEqual(f.settled,[]);
});

test('closing or releasing during native paint cannot be resurrected by a late acknowledgement',async()=>{
 for(const action of ['close','release']){
  let finish;const f=controllerFixture({preparePaint:()=>new Promise(resolve=>{finish=resolve;})}),opening=f.motion.open();
  await f.warm();await Promise.resolve();
  if(action==='close')assert.equal(await f.motion.close(),true);else f.motion.release();
  assert.equal(await opening,false);finish(true);await Promise.resolve();await Promise.resolve();await f.at(1000);
  assert.ok(f.animations.every(player=>player.cancelled&&!player.running));assert.equal(f.tray.dataset.motion,'closed');assert.equal(f.queuedFrames,0);
 }
});

test('Nora slides a fixed final contour using transform and opacity animation only',async()=>{
 const f=controllerFixture(),opened=f.motion.open(),initial=f.motion.sample(),panel=f.created.find(node=>node.className==='desk-burrow-panel');
 assert.equal(initial.kind,'slide');assert.equal(initial.height,440);assert.equal(initial.width,1000);assert.equal(f.tray.style.height,'440px');assert.equal(f.content.inert,true);assert.equal(f.animations.length,2);assert.equal(f.animations[0].node,panel);
 assert.deepEqual(JSON.parse(JSON.stringify(f.animations[0].keyframes)),[{transform:'translate3d(0,100%,0)'},{transform:'translate3d(0,0,0)'}]);assert.deepEqual(JSON.parse(JSON.stringify(f.animations[1].keyframes)),[{opacity:0},{opacity:.24}]);
 await f.warm();
 const counts=f.counts(),path=f.path.getAttribute('d'),clip=f.clip.getAttribute('d');let previous=0;
 for(const time of [30,60,100,150,200,250]){await f.at(time);const sample=f.motion.sample();assert.ok(sample.progress>previous&&sample.progress<1);previous=sample.progress;assert.equal(sample.height,440);assert.equal(sample.width,1000);assert.equal(sample.geometryWrites,initial.geometryWrites);assert.equal(sample.measurements,initial.measurements);assert.equal(f.path.getAttribute('d'),path);assert.equal(f.clip.getAttribute('d'),clip);assert.deepEqual(f.counts(),counts,'Animation sampling performs no geometry/style writes or layout reads');}
 await f.at(300);assert.equal(await opened,true);assert.equal(f.content.inert,false);assert.equal(f.motion.progress,1);assert.equal(f.motion.isSettled,true);assert.equal(panel.style.willChange,'transform');assert.equal(panel.style.transform,'translate3d(0,0,0)');assert.equal(f.tray.dataset.motion,'open');assert.deepEqual(f.settled,[true]);
 const closing=f.motion.close();assert.equal(f.content.inert,true);await f.warm();await f.at(450);assert.equal(f.motion.sample().height,440);assert.ok(f.motion.progress>0&&f.motion.progress<1);await f.at(600);assert.equal(await closing,true);assert.equal(f.tray.dataset.motion,'closed');assert.equal(f.motion.sample().height,440);f.motion.release();assert.equal(f.motion.sample(),null);assert.equal(f.classes.has('mouse-dock-active'),false);
});

test('reversal keeps the same animation player, exact transform progress and fixed dimensions',async()=>{
 const f=controllerFixture(),opening=f.motion.open();await f.warm();await f.at(140);const before=f.motion.sample(),player=f.animations[0],closing=f.motion.close();assert.equal(await opening,false);near(f.motion.progress,before.progress);assert.equal(f.animations[0],player);assert.equal(f.animations.length,2);assert.equal(f.tray.dataset.motion,'closing');
 await f.at(180);const reversing=f.motion.sample(),reopening=f.motion.open();assert.equal(await closing,false);near(f.motion.progress,reversing.progress);assert.equal(f.motion.sample().height,before.height);assert.equal(f.animations.length,2);assert.equal(f.frameRequests,2,'Reversing an existing player never repeats startup preparation');await f.at(480);assert.equal(await reopening,true);assert.deepEqual(f.settled,[true]);
});

test('unchanged sync does not remeasure; content expansion grows Nora above its fixed footer',async()=>{
 const f=controllerFixture(),opening=f.motion.open();await f.warm();await f.at(300);await opening;const initial=f.motion.sample(),counts=f.counts();
 for(let i=0;i<1000;i++)f.motion.sync();assert.deepEqual(f.counts(),counts);assert.equal(f.motion.sample().height,440);assert.equal(f.motion.sample().geometryWrites,initial.geometryWrites);
 f.resize({width:950,top:700,height:728});const resized=f.motion.sample();assert.equal(resized.width,938);assert.equal(resized.height,440);near(resized.baseline,700);near(resized.left+resized.width/2,475);assert.equal(resized.geometryWrites,initial.geometryWrites+1);
 f.observed();assert.equal(f.motion.sample().geometryWrites,resized.geometryWrites,'Duplicate ResizeObserver notification does not rewrite the SVG');
 f.changeContent(580);const expanded=f.motion.sample();assert.equal(expanded.height,580);assert.equal(expanded.contentHeight,580);assert.equal(expanded.fits,true);assert.equal(expanded.baseline,resized.baseline);assert.ok(expanded.baseline-expanded.height<resized.baseline-resized.height);assert.equal(f.animations.length,2,'Content growth does not restart open animation');assert.equal(f.motion.progress,1);
 f.changeContent(310);const collapsed=f.motion.sample();assert.equal(collapsed.height,310);assert.equal(collapsed.baseline,expanded.baseline);assert.equal(collapsed.fits,true);assert.equal(f.animations.length,2);
});

test('window resize changes fixed geometry once without replacing or rewinding the slide',async()=>{
 const f=controllerFixture(),opening=f.motion.open();await f.warm();await f.at(110);const before=f.motion.sample();f.resize({width:680,top:222,height:250});const next=f.motion.sample();near(next.progress,before.progress);assert.equal(next.height,170);assert.equal(next.contentHeight,440);assert.equal(next.fits,false);assert.equal(next.width,668);assert.equal(f.animations.length,2);assert.equal(next.geometryWrites,before.geometryWrites+1);await f.at(300);assert.equal(await opening,true);
 const writes=f.motion.sample().geometryWrites;f.changeContent(500);assert.equal(f.motion.sample().geometryWrites,writes);assert.equal(f.motion.sample().contentHeight,500,'Clamped content diagnostics remain current');assert.equal(f.motion.sample().fits,false);
});

test('Mac Home fits the observed eight-pixel overflow and restores its preferred grid size without resize feedback',async()=>{
 const context={};vm.runInNewContext(fs.readFileSync(require.resolve('./mouse/desktop-previews.js'),'utf8'),context);
 // Installed Source8: 605.484375px of content includes a230px grid; only598px
 // fit above the fixed footer. Keep every other content measurement intact.
 let otherHeight=375.484375,maximum='',styleWrites=0;
 const grid={style:{},getBoundingClientRect:()=>({height:Math.min(230,maximum?parseFloat(maximum):Infinity)})};
 Object.defineProperty(grid.style,'maxHeight',{get:()=>maximum,set:value=>{maximum=value;styleWrites++;}});
 const f=controllerFixture({fitContent:available=>context.MouseDesktopPreview.fitRoomGrid(grid,f.content,available)});
 f.content.getBoundingClientRect=()=>({height:otherHeight+grid.getBoundingClientRect().height});
 f.resize({width:1024,top:650,height:678});const opening=f.motion.open();await f.warm();await f.at(300);await opening;
 assert.equal(maximum,'222px');assert.equal(f.motion.sample().contentHeight,598);assert.equal(f.motion.sample().availableHeight,598);assert.equal(f.motion.sample().fits,true);assert.equal(otherHeight,375.484375);
 const writes=styleWrites,players=[...f.animations];
 for(let index=0;index<10;index++)f.changeContent(f.content.getBoundingClientRect().height);
 assert.equal(styleWrites,writes,'Repeated final-size observations do not rewrite the maximum');assert.deepEqual(f.animations,players);
 otherHeight+=20;f.changeContent(f.content.getBoundingClientRect().height);assert.equal(maximum,'202px');assert.equal(f.motion.sample().fits,true);
 otherHeight-=20;f.changeContent(f.content.getBoundingClientRect().height);assert.equal(maximum,'222px');
 f.resize({width:1280,top:772,height:800});assert.equal(grid.getBoundingClientRect().height,230,'Growing the window restores the CSS-preferred size');assert.equal(f.motion.sample().fits,true);assert.equal(f.motion.sample().height,606);assert.equal(f.motion.sample().baseline,772);assert.deepEqual(f.animations,players);
});

test('reduced motion settles immediately and interrupted release has no stale completion',async()=>{
 const f=controllerFixture();f.reduced(true);assert.equal(await f.motion.open(),true);assert.equal(f.animations.length,0);assert.equal(f.motion.progress,1);assert.equal(f.content.inert,false);assert.equal(await f.motion.close(),true);assert.equal(f.motion.progress,0);f.motion.release();
 f.reduced(false);const opening=f.motion.open();await f.warm();await f.at(100);assert.ok(f.motion.progress>0&&f.motion.progress<1);f.reduced(true);assert.equal(await opening,true);assert.equal(f.motion.progress,1);assert.equal(f.content.inert,false);
 f.reduced(false);const closing=f.motion.close();await f.at(140);f.motion.release();assert.equal(await closing,false);const counts=f.counts();f.motion.sync();f.observed();await f.at(1000);assert.deepEqual(f.counts(),counts);assert.equal(f.motion.sample(),null);assert.equal(f.tray.dataset.motion,'closed');assert.ok(f.animations.every(a=>a.cancelled));
});

test('initial layer readiness and slow preparation do not consume the300ms slide',async()=>{
 const f=controllerFixture({deferReady:true}),opened=f.motion.open();
 assert.deepEqual(f.animations.map(a=>a.willChangeAtCreation),['transform','opacity']);assert.ok(f.animations.every(a=>!a.running));
 await f.at(115);assert.equal(f.motion.progress,0);assert.equal(f.frameRequests,0,'paused-player readiness precedes preparation frames');f.ready();await Promise.resolve();await Promise.resolve();
 await f.paint(130);assert.equal(f.motion.progress,0);assert.ok(f.animations.every(a=>!a.running));
 await f.paint(160);assert.ok(f.animations.every(a=>a.running));assert.deepEqual(f.animations.map(a=>a.startTime),[160,160]);assert.equal(f.motion.progress,0,'the second preparation frame starts both players from zero');assert.equal(f.frameRequests,2);assert.equal(f.queuedFrames,0);
 const counts=f.counts();await f.at(190);near(f.motion.progress,.1);await f.at(459);assert.ok(f.motion.progress<1);assert.deepEqual(f.counts(),counts);await f.at(460);assert.equal(await opened,true);assert.equal(f.motion.progress,1);assert.equal(f.frameRequests,2,'there is no per-frame animation callback');
});

test('live layer preparation paints the closed inert endpoint without creating or advancing any player',async()=>{
 const f=controllerFixture({livePresentation:true,preparePaint:()=>true,deferPlay:true}),panel=f.created.find(node=>node.className==='desk-burrow-panel'),scrim=f.created.find(node=>node.id==='mouse-dock-scrim');
 f.tray.style.display='';f.tray.inert=false;const finish=f.motion.prepareLive();assert.equal(typeof finish,'function');f.motion.sync();
 assert.equal(f.tray.open,undefined);assert.equal(f.tray.style.display,'block');assert.equal(f.tray.inert,true);assert.equal(f.content.inert,true);assert.equal(f.tray.dataset.motion,'closed');assert.equal(panel.style.transform,'translate3d(0,100%,0)');
 assert.equal(panel.style.willChange,'transform');assert.equal(scrim.style.willChange,'opacity');assert.equal(scrim.hidden,false);assert.equal(f.tray.style.height,'440px');assert.equal(f.motion.active,false);assert.equal(f.motion.sample(),null);assert.equal(f.motion.isSettled,false);assert.equal(f.classes.has('mouse-dock-active'),false);
 await f.at(90);assert.equal(f.motion.progress,0);assert.equal(f.animations.length,0);assert.equal(f.frameRequests,0);assert.equal(f.motion.prepareLive(),null,'Only one preparation can own the endpoint');
 f.tray.open=true;finish(true);assert.equal(f.tray.style.display,'');assert.equal(f.tray.inert,false);assert.equal(panel.style.willChange,'transform');assert.equal(scrim.hidden,false);
 f.changeContent(510);const opening=f.motion.open();assert.equal(f.motion.sample().height,510,'The post-ACK contour uses the latest intrinsic content');assert.equal(f.animations.length,2);assert.ok(f.animations.every(player=>player.createdAt===90&&player.pending&&player.currentTime===0&&player.startTime===null&&Object.values(player.calls).every(count=>count===0)));
 finish();assert.equal(panel.style.willChange,'transform','Retiring a committed preparation cannot clear the running layers');await f.playReady();await f.at(390);assert.equal(await opening,true);
});

test('refused, cancelled and stale live preparations restore their exact display and inert state',async()=>{
 for(const action of ['refused','release']){
  const f=controllerFixture({livePresentation:true}),panel=f.created.find(node=>node.className==='desk-burrow-panel'),scrim=f.created.find(node=>node.id==='mouse-dock-scrim');
  f.tray.style.display='';f.tray.inert=false;const finish=f.motion.prepareLive();f.motion.sync();
  if(action==='refused')finish();else f.motion.release();
  assert.equal(f.tray.style.display,'');assert.equal(f.tray.inert,false);assert.equal(scrim.hidden,true);assert.ok(!panel.style.willChange);assert.ok(!scrim.style.willChange);assert.equal(f.animations.length,0);assert.equal(f.motion.progress,0);assert.equal(f.motion.active,false);assert.equal(f.motion.isSettled,true);
  const next=f.motion.prepareLive();finish();assert.equal(f.tray.style.display,'block','A stale cleanup cannot release a replacement preparation');assert.equal(f.tray.inert,true);assert.equal(scrim.hidden,false);next();assert.equal(f.tray.style.display,'');assert.equal(scrim.hidden,true);
 }
 for(const options of [{livePresentation:false},{livePresentation:true,reduced:true},{livePresentation:true,opened:true}]){
  const f=controllerFixture(options);if(options.reduced)f.reduced(true);if(options.opened)f.tray.open=true;const before=f.counts();assert.equal(f.motion.prepareLive(),null);assert.deepEqual(f.counts(),before,'Snapshot, reduced-motion and already open paths do not materialize another box');
 }
});

test('fresh live opening retains the initial autoplay after a synchronous strict paint acknowledgement',async()=>{
 // The recorded Source30 request began at+73ms. This model checks which
 // operations occur, not whether a particular native scheduler meets150ms.
 let calls=0;const f=controllerFixture({startNow:73,deferReady:true,deferPlay:true,livePresentation:true,preparePaint:()=>{calls++;assert.equal(f.animations.length,0,'paint must precede either Element.animate call');return true;}});
 const opened=f.motion.open();opened.catch(()=>{});
 assert.equal(calls,1,'the already available live acknowledgement adds no promise checkpoint');assert.equal(f.animations.length,2);
 assert.deepEqual(f.animations.map(a=>a.createdAt),[73,73]);assert.deepEqual(f.animations.map(a=>a.willChangeAtCreation),['transform','opacity']);
 for(const player of f.animations){assert.equal(player.ready,player.initialReady);assert.deepEqual(player.calls,{pause:0,play:0,updatePlaybackRate:0,currentTime:0,startTime:0,playbackRate:0});assert.equal(player.pending,true);assert.equal(player.startTime,null);assert.equal(player.currentTime,0);}
 assert.equal(f.frameRequests,0);assert.equal(f.motion.isSettled,false);assert.equal(f.content.inert,true);
 await f.at(140);assert.equal(f.motion.progress,0,'pending browser play consumes no timeline');await f.playReady();assert.deepEqual(f.animations.map(a=>a.startTime),[140,140]);
 await f.at(156);near(f.motion.progress,16/300);await f.at(439);assert.ok(f.motion.progress<1);assert.ok(f.animations.every(a=>Object.values(a.calls).every(count=>count===0)),'the entire initial autoplay keeps its browser-owned state');await f.at(440);assert.equal(await opened,true);assert.equal(f.motion.progress,1);assert.equal(f.frameRequests,0);assert.equal(f.clockReads,0);
});

test('deferred live paint creates no players and cannot consume the browser-owned300ms timeline',async()=>{
 const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};let painted;
 const f=controllerFixture({deferReady:true,deferPlay:true,livePresentation:true,preparePaint:()=>new Promise(resolve=>{painted=resolve;})}),opened=f.motion.open();
 assert.equal(f.animations.length,0);assert.equal(f.tray.dataset.motion,'opening');assert.equal(f.motion.isSettled,false);
 await f.at(900);assert.equal(f.animations.length,0);assert.equal(f.motion.progress,0);painted(true);await flush();
 assert.equal(f.animations.length,2);assert.ok(f.animations.every(a=>a.createdAt===900&&a.pending&&a.startTime===null&&a.currentTime===0&&a.ready===a.initialReady));
 assert.ok(f.animations.every(a=>Object.values(a.calls).every(count=>count===0)));assert.equal(f.frameRequests,0);
 await f.at(940);await f.playReady();await f.at(1240);assert.equal(await opened,true);
});

test('live autoplay preserves stale-timeline protection and a fresh close still commits both full-size preparation frames',async()=>{
 const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
 const f=controllerFixture({livePresentation:true,preparePaint:()=>true,deferReady:true,deferPlay:true,effectTimingCache:true,timelineLag:300,startNow:1000}),opened=f.motion.open();
 assert.equal(f.frameRequests,0);assert.equal(f.motion.progress,0);assert.ok(f.animations.every(a=>a.pending&&a.startTime===null&&a.calls.startTime===0&&a.calls.currentTime===0));await f.at(1040);await f.playReady();assert.deepEqual(f.animations.map(a=>a.startTime),[1040,1040]);
 await f.at(1056);near(f.motion.progress,16/300);await f.at(1340);assert.equal(await opened,true);const original=f.animations.slice(),closing=f.motion.close(),fresh=f.animations.slice(-2);
 assert.ok(original.every(a=>a.cancelled));assert.ok(fresh.every(a=>!original.includes(a)&&a.currentTime===300&&a.effectState().isCurrent));f.ready();await flush();assert.equal(f.frameRequests,1);
 await f.paint(1360);assert.ok(fresh.every(a=>!a.pending&&!a.running&&a.currentTime===300));assert.equal(f.frameRequests,2);
 await f.paint(1390);assert.ok(fresh.every(a=>a.pending&&a.startTime===null&&a.currentTime===300&&a.effectState().isCurrent));assert.equal(f.queuedFrames,0);
 await f.at(1420);assert.equal(f.motion.progress,1);await f.playReady();await f.at(1570);near(f.motion.progress,.5);await f.at(1719);assert.ok(f.motion.progress>0);await f.at(1720);assert.equal(await closing,true);assert.equal(f.frameRequests,2);
});

test('live opening cancellation invalidates deferred paint and pending initial autoplay',async()=>{
 const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
 for(const stage of ['paint','play'])for(const action of ['close','release','immediate','reduce']){
  let painted;const f=controllerFixture({livePresentation:true,preparePaint:()=>new Promise(resolve=>{painted=resolve;}),deferReady:true,deferPlay:true}),opening=f.motion.open();
  assert.equal(f.animations.length,0);if(stage==='play'){painted(true);await flush();assert.equal(f.animations.length,2);assert.ok(f.animations.every(a=>a.pending));}
  if(action==='close'||action==='immediate'){assert.equal(await f.motion.close({immediate:action==='immediate'}),true);assert.equal(await opening,false);assert.equal(f.motion.progress,0);}
  else if(action==='release'){f.motion.release();assert.equal(await opening,false);assert.equal(f.motion.sample(),null);}
  else{f.reduced(true);assert.equal(await opening,true);assert.equal(f.motion.progress,1);}
  const counts=f.counts(),players=f.animations.length;f.ready();painted(true);await flush();await f.playReady();await f.at(1000);
  assert.equal(f.animations.length,players);assert.ok(f.animations.every(a=>a.cancelled&&!a.running));assert.equal(f.frameRequests,0);assert.equal(f.queuedFrames,0);assert.deepEqual(f.counts(),counts,'late readiness must not change a cancelled or settled panel');
 }
});

test('a stale live paint acknowledgement cannot start or mutate a replacement autoplay pair',async()=>{
 const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
 for(const order of ['stale-first','replacement-first'])for(const outcome of ['resolve','reject']){
  const paints=[],f=controllerFixture({livePresentation:true,preparePaint:()=>new Promise((resolve,reject)=>paints.push({resolve,reject})),deferReady:true,deferPlay:true}),first=f.motion.open();
  assert.equal(f.animations.length,0);assert.equal(await f.motion.close(),true);assert.equal(await first,false);const next=f.motion.open();assert.equal(paints.length,2);
  if(order==='replacement-first'){paints[1].resolve(true);await flush();assert.equal(f.animations.length,2);}
  const before=f.animations.slice(),calls=before.map(a=>({...a.calls}));paints[0][outcome](outcome==='resolve'?true:Error('stale paint failure'));await flush();
  assert.deepEqual(f.animations,before);assert.deepEqual(before.map(a=>a.calls),calls);assert.ok(before.every(a=>!a.cancelled));
  if(order==='stale-first'){assert.equal(f.animations.length,0);paints[1].resolve(true);await flush();}
  assert.equal(f.animations.length,2);assert.ok(f.animations.every(a=>a.pending&&a.currentTime===0&&a.startTime===null&&a.ready===a.initialReady));assert.equal(f.frameRequests,0);
  await f.playReady();await f.at(300);assert.equal(await next,true);assert.deepEqual(f.settled,[false,true]);
 }
});

test('live opening refuses false, non-boolean, thrown or rejected paint before creating autoplay players',async()=>{
 const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
 for(const result of [false,1,'ready','throw','reject']){
  const f=controllerFixture({livePresentation:true,preparePaint:()=>{if(result==='throw')throw Error('paint failure');if(result==='reject')return Promise.reject(Error('paint failure'));return result;}}),opening=f.motion.open(),rejected=assert.rejects(opening,/ещё не отрисован|paint failure/);
  await flush();await rejected;assert.equal(f.motion.progress,0);assert.equal(f.content.inert,true);assert.equal(f.frameRequests,0);assert.equal(f.animations.length,0);assert.deepEqual(f.settled,[]);assert.equal(f.motion.isSettled,true);
 }
});

test('running live autoplay reverses on its original pair without preparation or premature completion',async()=>{
 const f=controllerFixture({livePresentation:true,preparePaint:()=>true,deferPlay:true}),opening=f.motion.open(),players=f.animations.slice();
 await f.playReady();await f.at(120);near(f.motion.progress,.4);const closing=f.motion.close();assert.equal(await opening,false);assert.deepEqual(f.animations,players);await f.playReady();
 await f.at(180);near(f.motion.progress,.2);const reopened=f.motion.open();assert.equal(await closing,false);assert.deepEqual(f.animations,players);await f.playReady();
 assert.equal(f.frameRequests,0);assert.ok(players.every(a=>!a.cancelled&&a.calls.pause===0));await f.at(419);assert.ok(f.motion.progress<1);await f.at(420);assert.equal(await reopened,true);assert.deepEqual(f.settled,[true]);assert.deepEqual(f.animations,players);
});

test('autoplay diagnostics observe the original pending promise and retain both fixed ready frames',async()=>{
 const f=controllerFixture({livePresentation:true,preparePaint:()=>true,deferPlay:true,timelineLag:300,startNow:1000,trace:true}),opening=f.motion.open();
 let events=f.motion.diagnostics().events;assert.equal(events.find(row=>row.event==='play-request').autoplay,true);assert.equal(events.filter(row=>row.event==='players-autoplay').length,1);assert.equal(events.some(row=>['players-paused','pause-ready','preparation-frame-1','preparation-frame-2'].includes(row.event)),false);
 assert.ok(f.animations.every(a=>a.ready===a.initialReady&&a.startTime===null));assert.equal(f.queuedFrames,0);await f.at(1040);await f.playReady();
 events=f.motion.diagnostics().events;assert.equal(events.find(row=>row.event==='play-ready-resolved').movement.startTime,1040);assert.equal(f.queuedFrames,1);await f.paint(1040);assert.equal(f.motion.diagnostics().events.some(row=>row.event==='play-ready'),false);await f.paint(1056);
 const ready=f.motion.diagnostics().events.find(row=>row.event==='play-ready');assert.equal(ready.movement.currentTime,16);assert.equal(ready.shade.currentTime,16);await f.at(1340);assert.equal(await opening,true);
});

test('queued autoplay ready and finished callbacks cannot settle a newer opening after release',async()=>{
 const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
 const f=controllerFixture({livePresentation:true,preparePaint:()=>true,deferPlay:true,trace:true}),first=f.motion.open(),old=f.animations.slice();
 for(const player of old)player.browserReady();old[0].resolve(old[0]);f.motion.release();const next=f.motion.open(),current=f.animations.slice(-2),events=JSON.stringify(f.motion.diagnostics().events);
 assert.equal(await first,false);await flush();assert.equal(JSON.stringify(f.motion.diagnostics().events),events);assert.deepEqual(f.settled,[]);assert.equal(f.motion.isSettled,false);assert.equal(f.motion.progress,0);assert.equal(f.queuedFrames,0);assert.ok(old.every(a=>a.cancelled));assert.ok(current.every(a=>a.pending&&!a.cancelled));
 await f.playReady();await f.at(300);assert.equal(await next,true);assert.deepEqual(f.settled,[true]);
});

test('snapshot and unacknowledged live openings retain paused readiness and both preparation frames',async()=>{
 const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
 for(const config of [{livePresentation:false,preparePaint:()=>true},{livePresentation:true}]){
  const f=controllerFixture({...config,deferReady:true,deferPlay:true}),opening=f.motion.open();
  assert.ok(f.animations.every(a=>!a.running&&!a.pending&&a.calls.pause===1&&a.calls.currentTime===1));assert.equal(f.frameRequests,0);f.ready();await flush();assert.equal(f.frameRequests,1);
  await f.paint(10);assert.ok(f.animations.every(a=>!a.pending));assert.equal(f.frameRequests,2);await f.paint(20);await flush();assert.ok(f.animations.every(a=>a.pending&&a.calls.play===1&&a.startTime===null));await f.playReady();await f.at(320);assert.equal(await opening,true);
 }
});

test('a fresh closing player commits its full-size layers before starting its unchanged300ms slide',async()=>{
 const f=controllerFixture({deferReady:true});f.reduced(true);assert.equal(await f.motion.open(),true);f.reduced(false);await f.at(300);
 const closing=f.motion.close(),players=f.animations.slice(-2),panel=players[0].node;
 assert.equal(f.animations.length,2,'an open reduced-motion endpoint has no retained players');assert.deepEqual(players.map(a=>a.willChangeAtCreation),['transform','opacity']);
 assert.ok(players.every(a=>!a.running));assert.equal(f.motion.progress,1);assert.equal(panel.style.transform,'translate3d(0,0,0)');assert.equal(f.content.inert,true);
 await f.at(415);assert.equal(f.motion.progress,1);assert.equal(f.frameRequests,0,'closing waits for its own paused-player readiness');f.ready();await Promise.resolve();await Promise.resolve();
 await f.paint(430);assert.equal(f.motion.progress,1);assert.ok(players.every(a=>!a.running),'the first preparation frame cannot consume closing motion');
 await f.paint(460);assert.ok(players.every(a=>a.running&&a.playbackRate===-1&&a.currentTime===300));assert.equal(f.frameRequests,2);assert.equal(f.queuedFrames,0);
 assert.ok(players.every(a=>a.options.duration===300&&a.options.easing==='cubic-bezier(.22,.8,.25,1)'),'preparation does not alter duration or easing');
 const counts=f.counts();await f.at(490);near(f.motion.progress,.9);await f.at(759);assert.ok(f.motion.progress>0);assert.deepEqual(f.counts(),counts);await f.at(760);assert.equal(await closing,true);assert.equal(f.motion.progress,0);assert.equal(f.frameRequests,2);
});

test('settled open keeps its current pair until a real close prepares fresh players on the same layers',async()=>{
 const f=controllerFixture({deferReady:true,deferPlay:true,effectTimingCache:true,trace:true}),opened=f.motion.open();f.ready();await f.warm();await f.playReady();
 const players=f.animations.slice(),finished=players.map(a=>a.finished),keyframes=players.map(a=>JSON.stringify(a.keyframes)),options=players.map(a=>JSON.stringify(a.options));await f.at(300);assert.equal(await opened,true);
 assert.equal(f.motion.isSettled,true);assert.equal(f.content.inert,false);assert.ok(players.every(a=>!a.cancelled&&a.playState==='paused'&&a.currentTime===300&&a.playbackRate===-1&&a.effectState().isCurrent));
 for(let i=0;i<players.length;i++){assert.notEqual(players[i].finished,finished[i]);assert.equal(JSON.stringify(players[i].keyframes),keyframes[i]);assert.equal(JSON.stringify(players[i].options),options[i]);assert.equal(players[i].keyframeUpdates,1);}
 assert.deepEqual(players.map(a=>a.node.style.willChange),['transform','opacity']);const requests=f.frameRequests;
 assert.equal(await f.motion.open(),true);assert.equal(f.animations.length,2);assert.equal(f.frameRequests,requests);assert.ok(players.every(a=>a.keyframeUpdates===1),'repeated open does not rebuild parked effects');
 f.changeContent(510);assert.equal(f.motion.sample().height,510);assert.equal(f.motion.progress,1);assert.ok(players.every(a=>!a.cancelled&&a.currentTime===300&&a.keyframeUpdates===1));
 const styleWrites=[];for(const player of players)player.node.style=new Proxy(player.node.style,{set(target,key,value){if(['willChange','transform','opacity'].includes(key))styleWrites.push([key,value]);return Reflect.set(target,key,value);}});
 const closing=f.motion.close(),fresh=f.animations.slice(-2),generation=f.motion.diagnostics().current.generation;assert.equal(f.motion.isSettled,false);assert.equal(f.content.inert,true);assert.equal(f.animations.length,4);assert.ok(players.every(a=>a.cancelled));assert.ok(fresh.every((a,i)=>a!==players[i]&&a.node===players[i].node&&!a.pending&&a.currentTime===300&&a.effectState().isCurrent));
 assert.deepEqual(styleWrites,[['willChange','transform'],['willChange','opacity']],'retiring parked effects never clears promotion hints or changes the painted endpoint');assert.equal(fresh[0].node.style.transform,'translate3d(0,0,0)');assert.equal(fresh[1].node.style.opacity,'0.24');
 const request=f.motion.diagnostics().events.find(row=>row.generation===generation&&row.event==='request');assert.equal(request.movement,null);assert.equal(request.shade,null);assert.equal(request.phase,'open');assert.equal(request.preparing,false);
 assert.equal(f.frameRequests,requests,'fresh close waits for its own paused-player readiness');await f.at(415);assert.equal(f.motion.progress,1);f.ready();await Promise.resolve();await Promise.resolve();
 await f.paint(430);assert.equal(f.motion.progress,1);assert.ok(fresh.every(a=>!a.pending&&!a.running));await f.paint(460);assert.equal(f.frameRequests,requests+2);assert.ok(fresh.every(a=>a.pending&&a.currentTime===300&&a.effectState().isCurrent));
 await f.at(500);assert.equal(f.motion.progress,1,'preparation and pending browser play consume none of the closing timeline');await f.playReady();await f.paint(500);await f.paint(516);await f.at(650);near(f.motion.progress,.5);await f.at(799);assert.ok(f.motion.progress>0);await f.at(800);assert.equal(await closing,true);
 const stages=f.motion.diagnostics().events.filter(row=>row.generation===generation);assert.deepEqual(Array.from(stages,row=>row.event),['request','players-paused','prepare-await-ready','pause-ready','preparation-frame-1','preparation-frame-2','play-request','play-pending','play-ready-resolved','play-ready-frame-1','play-ready','complete']);
 assert.ok(fresh.every(a=>a.options.duration===300&&a.options.easing==='cubic-bezier(.22,.8,.25,1)'));assert.equal(f.motion.isSettled,true);assert.equal(f.motion.progress,0);assert.ok(f.animations.every(a=>a.cancelled&&a.node.style.willChange===''));assert.equal(f.animations.length,4);
});

test('reopening a pending fresh close at its exact endpoint cannot auto-rewind a forward play',async()=>{
 const f=controllerFixture({deferPlay:true,effectTimingCache:true}),opened=f.motion.open();await f.warm();await f.playReady();await f.at(300);await opened;
 const original=f.animations.slice(),closing=f.motion.close();await f.warm();const players=f.animations.slice(-2),requests=f.frameRequests;assert.ok(original.every(a=>a.cancelled));assert.ok(players.every(a=>a.pending&&a.currentTime===300));
 assert.equal(await f.motion.open(),true);assert.equal(await closing,false);assert.equal(f.motion.progress,1);assert.equal(f.motion.isSettled,true);assert.equal(f.tray.dataset.motion,'open');assert.equal(f.content.inert,false);
 assert.ok(players.every(a=>!a.cancelled&&!a.pending&&a.playState==='paused'&&a.currentTime===300&&a.playbackRate===-1&&a.effectState().isCurrent));assert.equal(f.animations.length,4);assert.equal(f.frameRequests,requests);
 await f.playReady();await f.at(1000);assert.equal(f.motion.progress,1,'a stale pending close cannot finish after the replacement open');
 const finalClose=f.motion.close();await f.warm();await f.playReady();await f.at(1300);assert.equal(await finalClose,true);assert.ok(f.animations.every(a=>a.cancelled));assert.equal(f.animations.length,6);
});

test('parked open players are released on immediate close, release and reduced motion',async()=>{
 for(const action of ['immediate','release','reduce']){
  const f=controllerFixture(),opened=f.motion.open();await f.warm();await f.at(300);await opened;const players=f.animations.slice();assert.ok(players.every(a=>!a.cancelled));
  if(action==='immediate')assert.equal(await f.motion.close({immediate:true}),true);else if(action==='release')f.motion.release();else f.reduced(true);
  assert.ok(players.every(a=>a.cancelled&&a.node.style.willChange===''));assert.equal(f.queuedFrames,0);assert.equal(f.motion.isSettled,true);assert.equal(f.motion.progress,action==='reduce'?1:0);
  const counts=f.counts();await f.at(1000);assert.deepEqual(f.counts(),counts,'retired completion callbacks cannot mutate the endpoint');
 }
});

test('fresh closing remains a current effect at the end boundary before and during pending browser play',async()=>{
 const f=controllerFixture({deferPlay:true,effectTimingCache:true}),panel=f.created.find(node=>node.className==='desk-burrow-panel');
 // Independently reproduce the previously observed endpoint classification:
 // fill:both keeps the visual endpoint, but does not make it compositor-current.
 const after=panel.animate([],{duration:300,fill:'both'});after.finished.catch(()=>{});after.pause();after.currentTime=300;assert.deepEqual(after.effectState(),{phase:'after',isCurrent:false,progress:1});after.updatePlaybackRate(-1);after.play();assert.equal(after.pending,true);assert.equal(after.effectivePlaybackRate,-1);assert.equal(after.effectState().isCurrent,false,'a late rate change does not refresh unchanged endpoint timing');after.cancel();
 f.reduced(true);assert.equal(await f.motion.open(),true);f.reduced(false);const closing=f.motion.close(),players=f.animations.slice(-2);
 assert.ok(players.every(a=>a.effectState().phase==='active'&&a.effectState().isCurrent),'both fresh closing effects must be current at their first end-boundary sample');
 await f.at(115);assert.equal(f.motion.progress,1);await f.warm();assert.ok(players.every(a=>a.pending&&a.currentTime===300&&a.effectState().isCurrent),'pending play retains compositor eligibility without consuming duration');
 await f.at(155);assert.equal(f.motion.progress,1);await f.playReady();assert.ok(players.every(a=>a.playbackRate===-1&&a.effectState().isCurrent));await f.at(205);near(f.motion.progress,250/300);await f.at(454);assert.ok(f.motion.progress>0);await f.at(455);assert.equal(await closing,true);assert.equal(f.motion.progress,0);
});

test('live reversal retains its player and pending effective rate until browser readiness',async()=>{
 const f=controllerFixture({deferPlay:true,effectTimingCache:true}),opened=f.motion.open();await f.warm();await f.playReady();await f.at(300);await opened;
 const closing=f.motion.close();await f.warm();await f.playReady();await f.at(420);const players=f.animations.slice(-2),before=f.motion.progress,frames=f.frameRequests,reopened=f.motion.open();assert.equal(await closing,false);
 assert.ok(players.every(a=>a.pending&&a.playbackRate===-1&&a.effectivePlaybackRate===1),'live reversal queues its new rate instead of seeking a running player');assert.equal(f.animations.length,4);assert.equal(f.frameRequests,frames);near(f.motion.progress,before);assert.ok(players.every(a=>a.effectState().isCurrent));
 await f.at(470);near(f.motion.progress,before);await f.playReady();assert.ok(players.every(a=>a.playbackRate===1&&a.pendingRate===null));near(f.motion.progress,before);await f.at(590);assert.equal(await reopened,true);assert.equal(f.motion.progress,1);
});

test('reopen, release, immediate close and reduced motion cancel every fresh closing preparation stage',async()=>{
 for(const initial of ['parked','reduced'])for(const stage of ['ready','first-frame','second-frame'])for(const action of ['reopen','release','immediate','reduce']){
  const f=controllerFixture({deferReady:true});if(initial==='parked'){const opened=f.motion.open();f.ready();await f.warm();await f.at(300);await opened;}else{f.reduced(true);await f.motion.open();f.reduced(false);}const closing=f.motion.close();
  if(stage!=='ready'){f.ready();await Promise.resolve();await Promise.resolve();if(stage==='second-frame')await f.paint(316);}
  if(action==='reopen'){assert.equal(await f.motion.open(),true);assert.equal(await closing,false);assert.equal(f.motion.progress,1);assert.equal(f.content.inert,false);assert.equal(f.tray.dataset.motion,'open');}
  else if(action==='release'){f.motion.release();assert.equal(await closing,false);assert.equal(f.motion.sample(),null);}
  else if(action==='immediate'){assert.equal(await f.motion.close({immediate:true}),true);assert.equal(await closing,false);assert.equal(f.motion.progress,0);}
  else{f.reduced(true);assert.equal(await closing,true);assert.equal(f.motion.progress,0);}
  assert.equal(f.queuedFrames,0);assert.ok(f.animations.every(a=>a.cancelled));const requests=f.frameRequests,counts=f.counts();f.ready();await f.paint(1000);await f.paint(1100);assert.equal(f.frameRequests,requests,'cancelled closing preparation cannot schedule stale frames');assert.deepEqual(f.counts(),counts,'late readiness cannot overwrite the new endpoint');
 }
});

test('repeated close during preparation preserves the open endpoint, then live reversal reuses those players',async()=>{
 for(const initial of ['parked','reduced'])for(const stage of ['ready','first-frame','second-frame']){
  const f=controllerFixture({deferReady:true});if(initial==='parked'){const opened=f.motion.open();f.ready();await f.warm();await f.at(300);await opened;}else{f.reduced(true);await f.motion.open();f.reduced(false);}const closing=f.motion.close(),players=f.animations.slice(-2),count=f.animations.length;
  if(stage!=='ready'){f.ready();await Promise.resolve();await Promise.resolve();if(stage==='second-frame')await f.paint(316);}
  const repeated=f.motion.close();assert.equal(await closing,false);assert.equal(f.motion.progress,1,'another close cannot jump from an unstarted slide to closed');assert.equal(f.tray.dataset.motion,'closing');assert.equal(f.animations.length,count);assert.ok(players.every(a=>!a.cancelled&&!a.running));
  f.ready();await f.warm();const started=f.time;await f.at(started+150);near(f.motion.progress,.5);assert.equal(f.animations.length,count);const requests=f.frameRequests,reopening=f.motion.open();assert.equal(await repeated,false);near(f.motion.progress,.5);assert.equal(f.animations.length,count);assert.equal(f.frameRequests,requests,'reversal of running closing players has no preparation delay');assert.ok(players.every(a=>a.running&&a.playbackRate===1));
  await f.at(started+300);assert.equal(await reopening,true);assert.equal(f.motion.progress,1);assert.equal(f.queuedFrames,0);
 }
});

test('a stale document timeline cannot backdate a pending browser play into its endpoint',async()=>{
 const f=controllerFixture({deferPlay:true,timelineLag:300,startNow:1000}),opened=f.motion.open();await f.warm();
 assert.equal(f.motion.progress,0,'the old frame timestamp must not bypass pending play');assert.ok(f.animations.every(a=>a.pending&&a.startTime===null));
 await f.at(1040);assert.equal(f.motion.progress,0);await f.playReady();assert.deepEqual(f.animations.map(a=>a.startTime),[1040,1040]);
 await f.at(1056);near(f.motion.progress,16/300);await f.at(1339);assert.ok(f.motion.progress<1);await f.at(1340);assert.equal(await opened,true);
});

test('diagnostic wall time is an actual read bracketed by the same context monotonic clock',()=>{
 const source=fs.readFileSync(require.resolve('./mouse/burrow-motion.js'),'utf8'),start=source.indexOf('  const timing='),end=source.indexOf('  const note=',start),order=[],times=[273189.9,273190],context={
  performance:{now:()=>{order.push('performance');return times.shift();},timeOrigin:1796790990316},Date:{now:()=>{order.push('wall');return 1796791263554;}},document:{timeline:{currentTime:273150}},generation:30,goal:0,preparing:false,tray:{dataset:{motion:'closed'}},movement:null,shade:null,animationTime:()=>null};
 assert.ok(start>=0&&end>start);const observed=vm.runInNewContext(source.slice(start,end)+'timing();',context);
 assert.deepEqual(order,['performance','wall','performance']);assert.equal(observed.performanceNow,273189.9);assert.equal(observed.documentTime,273150);
 assert.deepEqual(JSON.parse(JSON.stringify(observed.clock)),{wallAt:1796791263554,performanceBefore:273189.9,performanceAfter:273190,timeOrigin:1796790990316});
 assert.notEqual(observed.clock.wallAt,observed.clock.timeOrigin+observed.performanceNow,'an observed clock offset is retained, never rewritten into a derived wall time');
});

test('startup tracing is opt-in and samples two fixed frames without a continuing frame loop',async()=>{
 const normal=controllerFixture(),normalOpen=normal.motion.open();await normal.warm();await normal.at(300);await normalOpen;assert.equal(normal.motion.diagnostics().enabled,false);assert.equal(normal.motion.diagnostics().events.length,0);assert.equal(normal.clockReads,0,'production animations do not collect trace timings');assert.equal(normal.frameRequests,2);
 const normalClose=normal.motion.close();await normal.warm();await normal.at(450);near(normal.motion.progress,.5);await normal.at(600);assert.equal(await normalClose,true);assert.equal(normal.clockReads,0);assert.equal(normal.frameRequests,4);assert.equal(normal.queuedFrames,0);assert.deepEqual(normal.settled,[true,false]);assert.ok(normal.animations.every(a=>a.options.duration===300&&a.cancelled));
 const f=controllerFixture({deferPlay:true,timelineLag:300,startNow:1000,trace:true}),opened=f.motion.open();await f.warm();let report=f.motion.diagnostics();const pending=report.events.find(row=>row.event==='play-pending');assert.equal(pending.performanceNow,1000);assert.equal(pending.documentTime,700);assert.equal(pending.movement.currentTime,0);assert.equal(pending.movement.startTime,null);assert.equal(pending.movement.pending,true);
 await f.at(1040);await f.playReady();report=f.motion.diagnostics();const resolved=report.events.find(row=>row.event==='play-ready-resolved');assert.equal(resolved.documentTime,1040);assert.equal(resolved.movement.startTime,1040);assert.equal(resolved.shade.startTime,1040);assert.equal(resolved.movement.pending,false);assert.equal(report.events.some(row=>row.event==='play-ready'),false);
 await f.paint(1040);const first=f.motion.diagnostics().events.find(row=>row.event==='play-ready-frame-1');assert.equal(first.rafTime,1040);assert.equal(first.movement.currentTime,0);assert.equal(f.motion.diagnostics().events.some(row=>row.event==='play-ready'),false);
 await f.paint(1056);report=f.motion.diagnostics();const ready=report.events.find(row=>row.event==='play-ready');assert.equal(ready.rafTime,1056);assert.equal(ready.documentTime,1056);assert.equal(ready.movement.currentTime,16);assert.equal(ready.movement.startTime,1040);const count=report.events.length;
 await f.at(1072);assert.equal(f.motion.diagnostics().events.length,count,'sampling animation progress creates no additional trace records');await f.at(1340);await opened;f.reduced(true);
 for(let i=0;i<40;i++){await f.motion.close();await f.motion.open();}
 assert.equal(f.motion.diagnostics().events.length,32);assert.equal(f.frameRequests,4);assert.equal(f.queuedFrames,0);
});

test('ready diagnostics preserve the archived300.003 overshoot and sample the fixed second frame even when it is still invalid',async()=>{
 // Reproduce the independently reported clock values from c436 verbatim;
 // subtracting already serialized doubles introduces a different last bit.
 // This is a sampled-clock fixture, not a diagnosis of Chromium's clock source.
 const documentTime=35393.9,startTime=35693.90300000002,overshoot=300.003000000018;
 for(const secondTime of [35443.9,documentTime]){
  const f=controllerFixture({deferPlay:true,startNow:documentTime,trace:true});f.reduced(true);await f.motion.open();f.reduced(false);
  const closing=f.motion.close();await f.warm();const pair=f.animations.slice(-2);await f.playReady(startTime,overshoot);
  const resolved=f.motion.diagnostics().events.find(row=>row.event==='play-ready-resolved');assert.equal(resolved.documentTime,documentTime);assert.equal(resolved.movement.currentTime,overshoot);assert.equal(resolved.shade.currentTime,overshoot);assert.equal(resolved.movement.startTime,startTime);assert.equal(f.queuedFrames,1);
  await f.paint(documentTime);const first=f.motion.diagnostics().events.find(row=>row.event==='play-ready-frame-1');assert.equal(first.rafTime,documentTime);assert.equal(first.documentTime,documentTime);assert.equal(first.movement.currentTime,overshoot);assert.equal(first.shade.currentTime,overshoot);assert.equal(f.motion.diagnostics().events.some(row=>row.event==='play-ready'),false);
  await f.paint(secondTime);const ready=f.motion.diagnostics().events.find(row=>row.event==='play-ready'),expected=secondTime===documentTime?overshoot:startTime-secondTime;assert.equal(ready.rafTime,secondTime);assert.equal(ready.documentTime,secondTime);assert.equal(ready.movement.currentTime,expected);assert.equal(ready.shade.currentTime,expected);assert.equal(ready.movement.startTime,startTime);assert.equal(ready.shade.startTime,startTime);assert.equal(ready.movement.pending,false);assert.equal(ready.movement.playState,'running');
  if(secondTime===documentTime)assert.ok(ready.movement.currentTime>300,'an invalid fixed observation is retained, not filtered until a passing value');
  assert.equal(f.frameRequests,4);assert.equal(f.queuedFrames,0);const count=f.motion.diagnostics().events.length;await f.paint(documentTime+80);assert.equal(f.motion.diagnostics().events.length,count,'no third diagnostic frame or retry');
  assert.ok(pair.every(a=>a.options.duration===300&&a.playbackRate===-1&&a.startTime===startTime));assert.deepEqual(f.animations,pair);await f.at(startTime);assert.equal(await closing,true);
 }
});

test('UI completion never waits for diagnostic frames and cancels an unobserved ready sample',async()=>{
 for(const direction of ['open','close'])for(const stage of ['first','second']){
  const f=controllerFixture({deferPlay:true,trace:true});if(direction==='close'){f.reduced(true);await f.motion.open();f.reduced(false);}
  const done=direction==='open'?f.motion.open():f.motion.close();await f.warm();await f.playReady();if(stage==='second')await f.paint();
  const stale=f.frameCallbacks()[0];assert.equal(typeof stale,'function');await f.at(300);assert.equal(await done,true);assert.equal(f.motion.isSettled,true);assert.equal(f.tray.dataset.motion,direction==='open'?'open':'closed');assert.equal(f.content.inert,direction!=='open');assert.equal(f.queuedFrames,0);
  const events=JSON.stringify(f.motion.diagnostics().events),requests=f.frameRequests,clocks=f.clockReads;stale(300);await Promise.resolve();assert.equal(f.clockReads,clocks);assert.equal(f.frameRequests,requests);assert.equal(JSON.stringify(f.motion.diagnostics().events),events);assert.equal(f.motion.diagnostics().events.some(row=>row.event==='play-ready'),false);
 }
});

test('release, immediate close and reduced motion cancel either pending diagnostic frame',async()=>{
 for(const action of ['release','immediate','reduce'])for(const stage of ['first','second']){
  const f=controllerFixture({deferPlay:true,trace:true});f.reduced(true);await f.motion.open();f.reduced(false);const closing=f.motion.close();await f.warm();await f.playReady();if(stage==='second')await f.paint();const stale=f.frameCallbacks()[0];
  if(action==='release'){f.motion.release();assert.equal(await closing,false);}else if(action==='immediate'){assert.equal(await f.motion.close({immediate:true}),true);assert.equal(await closing,false);}else{f.reduced(true);assert.equal(await closing,true);}
  assert.equal(f.queuedFrames,0);assert.ok(f.animations.every(a=>a.cancelled));const events=JSON.stringify(f.motion.diagnostics().events),requests=f.frameRequests,clocks=f.clockReads;stale(f.time);await Promise.resolve();assert.equal(f.clockReads,clocks);assert.equal(f.frameRequests,requests);assert.equal(f.queuedFrames,0);assert.equal(JSON.stringify(f.motion.diagnostics().events),events);
 }
});

test('stale diagnostic callbacks cannot overwrite the handle of a live reversal or a new player pair',async()=>{
 const f=controllerFixture({deferPlay:true,trace:true}),opening=f.motion.open();await f.warm();await f.playReady();await f.paint(16);const oldOpening=f.frameCallbacks()[0],pair=f.animations.slice(),closing=f.motion.close();assert.equal(await opening,false);await f.playReady();
 const closeGeneration=f.motion.diagnostics().current.generation,closeFrame=f.frameCallbacks()[0],requests=f.frameRequests;oldOpening(16);await Promise.resolve();assert.equal(f.frameCallbacks()[0],closeFrame);assert.equal(f.frameRequests,requests);assert.deepEqual(f.animations,pair);
 await f.paint(16);await f.paint(24);assert.equal(f.motion.diagnostics().events.filter(row=>row.event==='play-ready').length,1);assert.equal(f.motion.diagnostics().events.find(row=>row.event==='play-ready').generation,closeGeneration);await f.at(32);assert.equal(await closing,true);
 const nextOpening=f.motion.open();await f.warm();await f.playReady();const next=f.frameCallbacks()[0],nextPair=f.animations.slice(-2),nextRequests=f.frameRequests;assert.ok(nextPair.every(a=>!pair.includes(a)));oldOpening(32);closeFrame(32);await Promise.resolve();assert.equal(f.frameCallbacks()[0],next);assert.equal(f.frameRequests,nextRequests);assert.equal(f.queuedFrames,1);
 f.motion.release();assert.equal(await nextOpening,false);assert.equal(f.queuedFrames,0);
});

test('both movement and shade identities guard promise resolution and each diagnostic frame',async()=>{
 // Execute the exact observer with independently replaceable closure inputs.
 // The public controller always replaces a pair together; this exercises each
 // identity guard without adding a mutation API to the product.
 const source=fs.readFileSync(require.resolve('./mouse/burrow-motion.js'),'utf8'),start=source.indexOf('  const cancelReadyObservation='),end=source.indexOf('  const cancelWaiter=',start);assert.ok(start>=0&&end>start);
 const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
 for(const player of ['movement','shade'])for(const stage of ['promise','first','second']){
  let release,id=0;const ready=new Promise(resolve=>{release=resolve;}),rows=[],rafs=new Map(),ctx={active:true,generation:7,readyObservation:null,movement:{ready},shade:{ready},note:event=>rows.push(event),requestAnimationFrame:fn=>{rafs.set(++id,fn);return id;},cancelAnimationFrame:key=>rafs.delete(key)};
  vm.createContext(ctx);vm.runInContext(source.slice(start,end)+';globalThis.observe=observeReady;globalThis.cancel=cancelReadyObservation;',ctx);ctx.observe(7);
  if(stage!=='promise'){release();await flush();assert.deepEqual(rows,['play-ready-resolved']);if(stage==='second'){const [key,fn]=rafs.entries().next().value;rafs.delete(key);fn(10);assert.deepEqual(rows,['play-ready-resolved','play-ready-frame-1']);}}
  const count=rows.length,requests=id;ctx[player]={ready:Promise.resolve()};
  if(stage==='promise'){release();await flush();}else{const [key,fn]=rafs.entries().next().value;rafs.delete(key);fn(20);}
  assert.equal(rows.length,count);assert.equal(id,requests);assert.equal(rafs.size,0);ctx.cancel();
 }
});

test('the32-entry trace ring retains every stage of the latest fresh close with both fixed observations',async()=>{
 const f=controllerFixture({deferPlay:true,trace:true}),required=['request','players-paused','prepare-await-ready','pause-ready','preparation-frame-1','preparation-frame-2','play-request','play-pending','play-ready-resolved','play-ready-frame-1','play-ready','complete'];
 for(let cycle=0;cycle<4;cycle++){
  const start=f.time,opening=f.motion.open();await f.warm();await f.playReady();await f.paint(start);await f.paint(start+16);await f.at(start+300);await opening;
  const closing=f.motion.close(),generation=f.motion.diagnostics().current.generation;await f.warm();await f.playReady();await f.paint(start+300);await f.paint(start+316);await f.at(start+600);await closing;f.motion.release();
  const report=f.motion.diagnostics();assert.ok(report.events.length<=32);const stages=Array.from(report.events.filter(row=>row.generation===generation),row=>row.event);assert.deepEqual(stages,[...required,'release']);
 }
 assert.equal(f.motion.diagnostics().events.length,32);assert.equal(f.queuedFrames,0);
});

test('close, release and reduced motion cancel every pending preparation stage',async()=>{
 for(const stage of ['ready','first-frame','second-frame'])for(const action of ['close','release','reduce']){
  const f=controllerFixture({deferReady:true}),opening=f.motion.open();
  if(stage!=='ready'){f.ready();await Promise.resolve();await Promise.resolve();if(stage==='second-frame')await f.paint(16);}
  if(action==='close'){assert.equal(await f.motion.close(),true);assert.equal(await opening,false);assert.equal(f.motion.progress,0);}
  else if(action==='release'){f.motion.release();assert.equal(await opening,false);assert.equal(f.motion.sample(),null);}
  else{f.reduced(true);assert.equal(await opening,true);assert.equal(f.motion.progress,1);}
  assert.equal(f.queuedFrames,0);assert.ok(f.animations.every(a=>a.cancelled));const requests=f.frameRequests,counts=f.counts();f.ready();await f.paint(1000);await f.paint(1100);assert.equal(f.frameRequests,requests,'late ready cannot schedule another startup');assert.deepEqual(f.counts(),counts,'a cancelled preparation cannot mutate the hidden or settled panel');
 }
});

test('desktop preview IPC and image insertion wait for a completed opening and matching generation',async()=>{
 const source=fs.readFileSync(require.resolve('./mouse/desktops.js'),'utf8'),start=source.indexOf(' async function open(){'),end=source.indexOf('\n function clearPreviewDOM',start);assert.ok(start>=0&&end>start);
 for(const scenario of ['open','cancelled','stale','reverse','late-hint','cancelled-hint']){
  let finish,finishHint;const hintReady=scenario.endsWith('hint')?new Promise(resolve=>{finishHint=resolve;}):Promise.resolve();const calls=[],motionDone=new Promise(resolve=>{finish=resolve;}),tray={hidden:scenario!=='reverse',open:scenario==='reverse',showModal(){this.open=true;},focus(){}},ctx={opening:false,epoch:0,livePresentation:false,beforeOpen:null,gesture:{ready:hintReady},tray,content:{inert:false},button:{setAttribute(){}},m:{state:{desktops:{items:[]}}},state:{items:[]},backdrop:{show:async()=>true},motion:{goal:0,open:()=>{calls.push('motion');return motionDone;}},render:()=>calls.push('render'),layout:()=>calls.push('layout'),refreshPreviews:ticket=>calls.push('preview '+ticket),close:async()=>{},status:message=>{throw Error(message);}};
  vm.createContext(ctx);vm.runInContext(source.slice(start,end)+';globalThis.testOpen=open;',ctx);const opened=ctx.testOpen();await new Promise(setImmediate);
  if(finishHint){assert.equal(tray.hidden,true,'Hint state must resolve before the final contour is measured');assert.equal(calls.includes('motion'),false);if(scenario==='cancelled-hint')ctx.epoch++;finishHint();await new Promise(setImmediate);if(scenario==='cancelled-hint'){await opened;assert.equal(calls.length,0);continue;}}
  assert.ok(calls.includes('motion'),scenario+' reaches its deferred motion');assert.equal(calls.some(call=>call.startsWith('preview')),false,'starting motion must not request or render fresh images');
  if(scenario==='stale')ctx.epoch++;finish(scenario!=='cancelled');await opened;
  assert.equal(calls.filter(call=>call.startsWith('preview')).length,['open','reverse','late-hint'].includes(scenario)?1:0,'only the completed current opening may refresh its preview');
 }
});
test('test-only Nora observation accompanies the same preview IPC without changing ordinary or failed-diagnostic requests',async()=>{
 const source=fs.readFileSync(require.resolve('./mouse/desktops.js'),'utf8'),start=source.indexOf(' function previewObservation(){'),end=source.indexOf('\n async function open(){',start);assert.ok(start>=0&&end>start);
 const current={generation:3,goal:1,phase:'open',performanceNow:401,clock:{wallAt:10401,performanceBefore:401,performanceAfter:401.1,timeOrigin:10000}},request={event:'request',to:1,generation:3,performanceNow:102,clock:{wallAt:10102,performanceBefore:102,performanceAfter:102.1,timeOrigin:10000}},complete={event:'complete',to:1,generation:3,performanceNow:400,clock:{wallAt:10400,performanceBefore:400,performanceAfter:400.1,timeOrigin:10000}};
 for(const scenario of ['ordinary','observed','early','diagnostic-error']){
  const calls=[],preferences={desktopId:'desk-1'};let reads=0;const ctx={N:{test:scenario!=='ordinary',desktops:async(action,args)=>{calls.push({action,args});return{items:[]};}},livePresentation:true,epoch:1,tray:{hidden:false},preferences:()=>preferences,motion:{diagnostics:()=>{reads++;if(scenario==='diagnostic-error')throw Error('diagnostic only');return{enabled:true,current,events:scenario==='early'?[request]:[request,complete]};}},previewState:null,render(){},status:message=>assert.fail(message)};
  vm.createContext(ctx);vm.runInContext(source.slice(start,end)+';globalThis.refresh=refreshPreviews;',ctx);await ctx.refresh();assert.equal(calls.length,1);assert.equal(calls[0].action,'previews');assert.equal(calls[0].args.preferences,preferences);
  if(scenario==='ordinary'){assert.equal(reads,0);assert.deepEqual(Object.keys(calls[0].args),['preferences']);}
  else if(scenario==='diagnostic-error')assert.equal(calls[0].args.noraObservation,null);
  else{const marker=JSON.parse(JSON.stringify(calls[0].args.noraObservation));assert.equal(reads,1);assert.deepEqual(marker.current,current);assert.deepEqual(marker.request,request);assert.deepEqual(marker.complete,scenario==='early'?null:complete);}
 }
});

test('Windows Nora leaves the settled frame clear and checks the native clock before requesting fresh thumbnails',async()=>{
 const source=fs.readFileSync(require.resolve('./mouse/desktops.js'),'utf8'),start=source.indexOf(' function previewObservation(){'),end=source.indexOf('\n async function open(){',start);
 assert.ok(start>=0&&end>start);
 const openedAt=1797007826153;
 async function check({platform='win32',afterOpening=true,ticks=[openedAt],cancel}={}){
  const calls=[],frames=[],m={desktopId:'desk-3',privateMode:false};
  const ctx={Date:{now:()=>openedAt},m,N:{platform,desktops:async(action,args)=>{
   calls.push(action);
   if(action==='preview-ready'){assert.equal(args.from,'desk-3');if(cancel==='reopen')ctx.epoch+=2;return ticks.shift();}
   assert.equal(action,'previews');if(cancel==='late')m.desktopId='desk-2';return {items:[]};
  }},motion:{goal:1,isSettled:true},livePresentation:true,epoch:1,tray:{open:true,hidden:false},requestAnimationFrame:fn=>frames.push(fn),
  preferences:()=>({desktopId:m.desktopId}),previewState:null,render:()=>calls.push('render'),status:message=>assert.fail(message)};
  vm.runInNewContext(source.slice(start,end)+';globalThis.refresh=refreshPreviews;',ctx);
  const work=ctx.refresh(1,afterOpening);
  if(platform==='win32'&&afterOpening){
   assert.deepEqual(calls,[]);assert.equal(frames.length,1);
   frames.shift()();await new Promise(setImmediate);assert.deepEqual(calls,[]);assert.equal(frames.length,1);
   if(cancel==='close'){ctx.epoch++;ctx.tray.open=false;}
   if(cancel==='switch')m.desktopId='desk-2';
   if(cancel==='privacy')m.privateMode=true;
   if(cancel==='reversal')ctx.motion.goal=0;
   for(let i=0;frames.length&&i<7;i++){frames.shift()();await new Promise(setImmediate);}
   assert.equal(frames.length,0);
  }
  await work;return calls;
 }
 assert.deepEqual(await check(),['preview-ready','previews','render']);
 assert.deepEqual(await check({ticks:[1797007826144,1797007826147,openedAt]}),['preview-ready','preview-ready','preview-ready','previews','render']);
 for(const cancel of ['close','switch','privacy','reversal'])assert.deepEqual(await check({cancel}),[]);
 assert.deepEqual(await check({cancel:'reopen'}),['preview-ready']);
 assert.deepEqual(await check({cancel:'late'}),['preview-ready','previews']);
 for(const bad of [null,openedAt-51])assert.deepEqual(await check({ticks:[bad]}),['preview-ready']);
 assert.deepEqual(await check({ticks:Array(6).fill(openedAt-1)}),Array(6).fill('preview-ready'));
 for(const params of [{platform:'darwin'},{afterOpening:false}])assert.deepEqual(await check(params),['previews','render']);
});

test('only the existing live native presentation passes its opening prerequisite to the motion controller',async()=>{
 const source=fs.readFileSync(require.resolve('./mouse/desktops.js'),'utf8'),start=source.indexOf(' const livePresentation='),end=source.indexOf(' const gesture=',start);assert.ok(start>=0&&end>start);
 for(const platform of ['darwin','win32','linux'])for(const live of [true,false]){
  let readbacks=0;const context={N:{platform,test:false},showLive:live?()=>{}:null,motion:null,tray:{},content:{},button:{},document:{querySelector:()=>({})},createMouseBurrowMotion:options=>options,backdrop:{present:async name=>{assert.equal(name,'desktops');readbacks++;return false;}}};
  vm.runInNewContext(source.slice(start,end),context);const expected=live&&platform!=='linux';assert.equal(context.motion.livePresentation,expected);assert.equal(await context.motion.preparePaint(),expected);assert.equal(readbacks,expected?0:1,'snapshot fallback keeps its actual bounded paint proof');
 }
});

test('live Nora prepares clipped rooms during native acknowledgement and reconciles fresh cards before motion',async()=>{
 const source=fs.readFileSync(require.resolve('./mouse/desktops.js'),'utf8'),start=source.indexOf(' async function open(){'),end=source.indexOf('\n function clearPreviewDOM',start),renderStart=source.indexOf(' function render('),renderEnd=source.indexOf('\n for(const mode of MouseModes.modes)',renderStart);
 // Execute the actual room renderer too: a render spy previously hid its
 // trailing workspace layout, which competed with the first animation frame.
 const node=(tag,cls='',text='')=>({tag,className:cls,textContent:text,dataset:{},children:[],setAttribute(name,value){this[name]=String(value);},append(...items){for(const item of items){item.remove();item.parent=this;this.children.push(item);}},insertBefore(item,before){item.remove();item.parent=this;const at=this.children.indexOf(before);this.children.splice(at<0?this.children.length:at,0,item);},remove(){if(this.parent){this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null;}},querySelector(selector){for(const child of this.children){if(child.className.split(' ').includes(selector.slice(1)))return child;const found=child.querySelector(selector);if(found)return found;}return null;}});
 for(const platform of ['darwin','win32'])for(const outcome of ['ready','cancelled','refused','rejected']){
  const calls=[],list=node('div'),badge=node('span'),label=node('strong'),add=node('button'),content={inert:true},button=node('button');button.querySelector=()=>badge;
  const tray={hidden:true,open:false,focus(){},querySelector:selector=>({'.desktop-list':list,'.desk-current-name':label,'#desk-add':add})[selector],querySelectorAll:()=>[]};let finishMotion,acknowledge;
  let rejectNative;const initial={items:[{id:'before'}]},current={items:[{id:'after',name:'Fresh room',active:true,unread:0,count:0}]},nativeReady=new Promise((resolve,reject)=>{acknowledge=resolve;rejectNative=reject;});
  const ctx={N:{platform},opening:false,epoch:0,livePresentation:true,beforeOpen:null,gesture:{ready:Promise.resolve()},tray,content,button,m:{state:{desktops:initial,tabs:[]},slots:{},tree:{id:'p1'},tabOrder:[]},state:{items:[]},peekId:'',previewState:null,creatingRoomWindow:false,
   make:node,MouseTabOrder:{ordered:tabs=>tabs},MouseDesktopPreview:{render:(target,room)=>{target.textContent=room.name;calls.push('card '+room.id);}},enriched:room=>room,roomName:room=>room?.name||'',wordsForMac:text=>text,localized:text=>text,outsideCaption:()=>'',caption:()=>'',nameText:(target,room)=>{target.textContent=room?.name||'';},nameAttribute:(target,name,value)=>target.setAttribute(name,value),setText:(target,text)=>{target.textContent=text;},history:{render:()=>calls.push('render')},shapeBurrow:()=>calls.push('geometry'),
   backdrop:{show(){calls.push('capture');throw Error('The live entry must never capture');}},showLive:async(dialog,{isCurrent,prepareContent})=>{assert.equal(isCurrent(),true);assert.equal(dialog,tray);calls.push('native-live-request');prepareContent?.();const ready=await nativeReady;if(ready&&isCurrent()){calls.push('native-live-ack');tray.open=true;return true;}return false;},
   motion:{prepareLive:()=>{calls.push('prepare-layers');let current=true;return(commit=false)=>{if(current){current=false;calls.push(commit?'commit-layers':'cancel-layers');}};},open:()=>{calls.push('motion');return new Promise(resolve=>{finishMotion=resolve;});}},layout:()=>calls.push('layout'),refreshPreviews:()=>calls.push('preview'),close:async()=>{calls.push('close');},status:message=>{assert.equal(message,'Native refusal');calls.push('status');}};
  vm.createContext(ctx);vm.runInContext(source.slice(start,end)+source.slice(renderStart,renderEnd)+';globalThis.testOpen=open;globalThis.testRender=render;',ctx);const opened=ctx.testOpen();await new Promise(setImmediate);
  assert.equal(tray.hidden,false);assert.equal(tray.open,false);assert.equal(content.inert,true);assert.deepEqual(calls,['native-live-request','prepare-layers','render','card before','geometry'],'The closed card geometry is prepared after native work starts, without another workspace layout');assert.equal(list.children[0].dataset.desk,'before');
  ctx.m.state.desktops=current;if(outcome==='cancelled')ctx.epoch++;if(outcome==='rejected')rejectNative(Error('Native refusal'));else acknowledge(outcome!=='refused');await new Promise(setImmediate);
  if(outcome!=='ready'){await opened;assert.equal(calls.includes('motion'),false);assert.equal(calls.includes('preview'),false);assert.equal(calls.includes('commit-layers'),false);assert.equal(calls.at(-1),'cancel-layers','Every cancelled, refused or rejected native presentation releases its preparation');assert.equal(calls.filter(call=>call==='render').length,1);continue;}
  assert.equal(tray.open,true);assert.equal(calls.filter(call=>call==='render').length,2);assert.ok(calls.indexOf('native-live-ack')<calls.indexOf('commit-layers'));assert.ok(calls.indexOf('commit-layers')<calls.lastIndexOf('render'));assert.ok(calls.lastIndexOf('render')<calls.indexOf('motion'));
  assert.equal(list.children.length,1);assert.equal(list.children[0].dataset.desk,'after');assert.equal(list.querySelector('.desk-name').textContent,'Fresh room','Opening renders the latest room received during the native acknowledgement');
  assert.equal(calls.filter(call=>call==='geometry').length,2);assert.equal(calls.includes('layout'),false,'Neither preparation nor fresh acknowledgement render schedules another native workspace layout');
  assert.equal(calls.includes('capture'),false);assert.equal(calls.includes('preview'),false,'thumbnail IPC cannot delay the first moving frame');
  finishMotion(true);await opened;assert.equal(calls.at(-1),'preview');assert.equal(ctx.opening,false);
  ctx.testRender(current);assert.equal(calls.at(-1),'layout','Ordinary metadata and room renders keep their native layout');
 }
});

function desktopCloseFixture(platform='win32',livePresentation=true){
 const source=fs.readFileSync(require.resolve('./mouse/desktops.js'),'utf8'),start=source.indexOf(' async function open(){'),end=source.indexOf('\n tray.addEventListener(\'cancel\'',start);
 assert.ok(start>=0&&end>start);
 const f=controllerFixture({livePresentation,preparePaint:()=>true}),calls=[],{tray,content,motion}=f;
 tray.hidden=true;tray.open=false;tray.focus=()=>{};tray.contains=()=>false;tray.showModal=()=>{tray.open=true;};tray.close=()=>{calls.push('dialog.close');tray.open=false;};
 const query=tray.querySelector;tray.querySelector=selector=>selector==='.desktop-list'?{replaceChildren:()=>calls.push('clear-cards')}:query(selector);
 const ctx={N:{platform},opening:false,closing:0,closeReady:true,epoch:0,chipDrag:null,peekId:'',modesOpen:false,previewState:null,creatingRoomWindow:false,livePresentation,
  tray,content,motion,beforeOpen:null,gesture:{ready:Promise.resolve()},m:{state:{desktops:{items:[]}}},state:{items:[]},
  document:{activeElement:null},button:{setAttribute:()=>calls.push('button'),focus:()=>calls.push('focus')},
  peek:{querySelector:()=>({replaceChildren:()=>calls.push('clear-peek')})},history:{hide:()=>calls.push('history.hide')},
  clearChipDrag(){ctx.chipDrag=null;calls.push('drag.clear');},closePeek(){ctx.peekId='';calls.push('peek.close');},showModes(value){ctx.modesOpen=value;calls.push('modes.close');},
  layout:()=>calls.push('layout'),restoreBehavior:async()=>{},restoreNative:async()=>{calls.push('restore');await ctx.restoreBehavior();},
  backdrop:{hide:async()=>calls.push('snapshot.hide'),show:async()=>true},render:()=>calls.push('render'),refreshPreviews:()=>calls.push('previews'),status:message=>assert.fail(message),nativeReady:Promise.resolve(true),
  showLive:async(dialog,{isCurrent,prepareContent})=>{calls.push('native.begin');dialog.setAttribute('data-native-page-overlay','true');prepareContent?.();const ready=await ctx.nativeReady;if(!ready||!isCurrent())return false;dialog.open=true;calls.push('native.ack');return true;}};
 vm.createContext(ctx);vm.runInContext(source.slice(start,end)+';globalThis.testOpen=open;globalThis.testClose=close;',ctx);
 return Object.assign(f,{ctx,calls,async open(){const result=ctx.testOpen();await new Promise(setImmediate);await f.warm();await f.at(f.time+300);await result;assert.equal(tray.open,true);assert.equal(motion.goal,1);assert.equal(motion.isSettled,true);}});
}

test('closed live Nora is idempotent without native restore, layout, animation or DOM work',async()=>{
 for(const platform of ['darwin','win32']){
  const f=desktopCloseFixture(platform),before=f.counts();
  for(const immediate of [true,false,true])assert.equal(await f.ctx.testClose({immediate}),true);
  assert.deepEqual(f.calls,[]);assert.deepEqual(f.counts(),before);assert.equal(f.ctx.epoch,0);assert.equal(f.queuedFrames,0);assert.equal(f.animations.length,0);
  await f.open();f.calls.length=0;assert.equal(await f.ctx.testClose({immediate:true}),true);
  assert.equal(f.calls.filter(call=>call==='restore').length,1);assert.equal(f.calls.at(-1),'layout');assert.equal(f.ctx.closeReady,true);assert.equal(f.ctx.closing,0);assert.equal(f.tray.hidden,true);assert.equal(f.tray.open,false);assert.equal(f.content.inert,true);assert.equal(f.motion.active,false);assert.equal(f.tray.hasAttribute('data-native-page-overlay'),false);
  f.calls.length=0;const after=f.counts(),epoch=f.ctx.epoch;assert.equal(await f.ctx.testClose(),true);assert.deepEqual(f.calls,[]);assert.deepEqual(f.counts(),after);assert.equal(f.ctx.epoch,epoch);
 }
 const fallback=desktopCloseFixture('linux',false);await fallback.ctx.testClose({immediate:true});assert.ok(fallback.calls.includes('snapshot.hide'));assert.equal(fallback.calls.at(-1),'layout','The snapshot fallback keeps its existing cleanup');
});

test('closed live Nora still cancels pending opening and queued layer preparation before restoring native ownership',async()=>{
 for(const platform of ['darwin','win32'])for(const phase of ['hint','native-ack','layers']){
  const f=desktopCloseFixture(platform);let finish,opened;
  if(phase==='hint'){f.ctx.gesture.ready=new Promise(resolve=>{finish=resolve;});opened=f.ctx.testOpen();}
  else if(phase==='native-ack'){f.ctx.nativeReady=new Promise(resolve=>{finish=resolve;});opened=f.ctx.testOpen();await new Promise(setImmediate);assert.equal(f.tray.open,false);assert.equal(f.motion.isSettled,false);}
  else{f.motion.prepareLive();assert.equal(f.tray.hidden,true);assert.equal(f.motion.active,false);assert.equal(f.motion.isSettled,false);}
  f.calls.length=0;assert.equal(await f.ctx.testClose({immediate:true}),true);assert.equal(f.calls.filter(call=>call==='restore').length,1);
  finish?.(true);await opened;await new Promise(setImmediate);
  assert.equal(f.motion.active,false);assert.equal(f.motion.goal,0);assert.equal(f.motion.isSettled,true);assert.equal(f.tray.hidden,true);assert.equal(f.tray.open,false);assert.equal(f.content.inert,true);assert.equal(f.tray.hasAttribute('data-native-page-overlay'),false);assert.equal(f.queuedFrames,0);assert.equal(f.calls.includes('previews'),false);
  f.calls.length=0;assert.equal(await f.ctx.testClose(),true);assert.deepEqual(f.calls,[]);
 }
});

test('closed live Nora does not bypass closing animation, pending restore or a failed native restoration',async()=>{
 for(const platform of ['darwin','win32']){
  const animated=desktopCloseFixture(platform);await animated.open();animated.calls.length=0;const closing=animated.ctx.testClose();await animated.warm();await animated.at(animated.time+150);
  assert.equal(animated.motion.isSettled,false);assert.equal(animated.calls.includes('restore'),false);assert.equal(await animated.ctx.testClose({immediate:true}),true);assert.equal(await closing,false);
  assert.equal(animated.calls.filter(call=>call==='restore').length,1);assert.equal(animated.motion.active,false);assert.equal(animated.queuedFrames,0);
  const pending=desktopCloseFixture(platform),restore=[];pending.tray.setAttribute('data-native-page-overlay','true');pending.ctx.restoreBehavior=()=>new Promise(resolve=>restore.push(resolve));
  const first=pending.ctx.testClose({immediate:true});assert.equal(restore.length,1);assert.equal(pending.tray.hidden,true);assert.equal(pending.tray.hasAttribute('data-native-page-overlay'),false);
  const second=pending.ctx.testClose({immediate:true});assert.equal(restore.length,2,'The hidden dialog still has an unfinished native ownership restoration');assert.equal(pending.ctx.closing,2);
  restore[0]();await first;assert.equal(pending.ctx.closeReady,false);assert.equal(pending.ctx.closing,1);restore[1]();await second;assert.equal(pending.ctx.closeReady,true);assert.equal(pending.ctx.closing,0);
  pending.calls.length=0;await pending.ctx.testClose();assert.deepEqual(pending.calls,[]);
  const failed=desktopCloseFixture(platform);failed.tray.setAttribute('data-native-page-overlay','true');failed.ctx.restoreBehavior=async()=>{throw Error('Native restore failed');};
  await assert.rejects(failed.ctx.testClose({immediate:true}),/Native restore failed/);assert.equal(failed.ctx.closeReady,false);assert.equal(failed.ctx.closing,0);
  failed.ctx.restoreBehavior=async()=>{};failed.calls.length=0;await failed.ctx.testClose({immediate:true});assert.equal(failed.calls.filter(call=>call==='restore').length,1);assert.equal(failed.ctx.closeReady,true);
 }
});

function preparedCardsFixture({before=()=>{},platform='darwin'}={}){
 const source=fs.readFileSync(require.resolve('./mouse/desktops.js'),'utf8');
 const part=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)));
 const node=(tag,cls='',text='')=>({tag,className:cls,textContent:text,dataset:{},children:[],setAttribute(name,value){this[name]=String(value);},append(...items){for(const item of items){item.remove();item.parent=this;this.children.push(item);}},insertBefore(item,anchor){item.remove();item.parent=this;const index=this.children.indexOf(anchor);this.children.splice(index<0?this.children.length:index,0,item);},remove(){if(this.parent){this.parent.children.splice(this.parent.children.indexOf(this),1);this.parent=null;}},querySelector(selector){for(const child of this.children){if(child.className.split(' ').includes(selector.slice(1)))return child;const found=child.querySelector(selector);if(found)return found;}return null;}});
 const calls=[],previews=[],list=node('div'),badge=node('span'),heading=node('strong'),add=node('button'),button=node('button'),content={inert:true};button.querySelector=()=>badge;
 const tray={hidden:true,open:false,focus(){calls.push('focus');},querySelector:selector=>({'.desktop-list':list,'.desk-current-name':heading,'#desk-add':add})[selector],querySelectorAll:()=>[]};
 const image='data:image/png;base64,'+'A'.repeat(1024*1024);
 let acknowledge,finishMotion;const native=new Promise(resolve=>{acknowledge=resolve;}),motion=new Promise(resolve=>{finishMotion=resolve;});
 const ctx={N:{platform},opening:false,closeReady:true,epoch:0,livePresentation:true,beforeOpen:null,gesture:{ready:Promise.resolve()},tray,content,button,fixtureImage:image,peekId:'',creatingRoomWindow:false,
  make:node,MouseLayout:require('./mouse/layout.js'),MouseTabOrder:{ordered:(values,order)=>[...values].sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id))},
  MouseDesktopPreview:{render:(target,room)=>{calls.push('card '+room.id);previews.push({id:room.id,name:room.name,panes:room.preview?.panes?.map(pane=>({id:pane.id,title:pane.title,src:pane.src})),tabs:room.tabs?.map(tab=>({id:tab.id,title:tab.title}))});target.textContent=room.name;}},
  roomName:room=>room?.name||'',wordsForMac:text=>text,localized:text=>text,outsideCaption:()=>'',caption:()=>'',nameText:(target,room)=>{if(target===heading)calls.push('heading');target.textContent=room?.name||'';},nameAttribute:(target,name,value)=>target.setAttribute(name,value),setText:(target,text)=>{target.textContent=text;},
  history:{render:()=>calls.push('history')},shapeBurrow:()=>calls.push('geometry'),drawPeek:()=>calls.push('peek'),
  backdrop:{show(){assert.fail('Prepared live cards must not capture pages');}},
  showLive:async(dialog,{isCurrent,prepareContent})=>{calls.push('native-request');prepareContent();await native;assert.equal(isCurrent(),true);dialog.open=true;calls.push('native-ack');return true;},
  motion:{prepareLive:()=>{calls.push('prepare');let active=true;return commit=>{if(active){active=false;calls.push(commit?'commit':'cancel');}};},open:()=>{calls.push('motion');return motion;}},
  layout:()=>calls.push('layout'),refreshPreviews:()=>calls.push('preview-refresh'),close:async()=>calls.push('close'),status:message=>assert.fail(message),
  JSON:{stringify(){assert.fail('The prepared-card witness must not serialize image data');}}};
 vm.createContext(ctx);
 // The real renderer's IPC data and normalization share one JavaScript realm.
 // Construct those containers here; keep the image string as the same value.
 vm.runInContext(`{
  const tree={id:'p1'},slots={p1:'one'},tabs=[{id:'one',title:'One',url:'https://one.test',lane:'main'},{id:'two',title:'Two',url:'https://two.test',lane:'main'}];
  const initial={items:[{id:'desk-1',name:'Original room',active:true,unread:0,count:2,tree,slots,tabs},{id:'desk-2',name:'Other room',active:false,unread:0,count:0,tree:{id:'p1'},slots:{},tabs:[]}]};
  globalThis.m={state:{desktops:initial,tabs},tabOrder:['one','two'],tree,slots,aiOpen:false,aiId:'',aiPreviewId:'',mode:'grid',locale:'ru',desktopId:'desk-1'};globalThis.state={items:[]};
  globalThis.previewState={items:[{id:'desk-1',preview:{panes:[{pane:'p1',id:'one',title:'One',url:'https://one.test',src:fixtureImage,capturedAt:100}]}}]};
 }`,ctx);
 const initial=ctx.m.state.desktops;before(ctx,initial);
 vm.runInContext(part(' function enriched(d){',' const words=')+part(' async function open(){','\n function clearPreviewDOM')+part(' function render(','\n for(const mode of MouseModes.modes)')+';globalThis.openForReuse=open;globalThis.renderForReuse=render;',ctx);
 let opened;
 return{ctx,initial,calls,previews,list,heading,image,async prepare(){opened=ctx.openForReuse();await new Promise(setImmediate);assert.equal(tray.open,false);assert.equal(calls.includes('motion'),false);assert.deepEqual(calls.slice(0,2),['native-request','prepare']);},
  async ack(){acknowledge();await new Promise(setImmediate);assert.equal(tray.open,true);assert.ok(calls.indexOf('native-ack')<calls.indexOf('motion'));assert.equal(calls.includes('preview-refresh'),false);},
  async finish(){finishMotion(true);await opened;assert.equal(calls.at(-1),'preview-refresh');}};
}

test('prepared live Nora cards reuse shared model data while history, heading and geometry reconcile after ACK',async()=>{
 for(const platform of ['darwin','win32']){
  const f=preparedCardsFixture({platform});await f.prepare();
  assert.equal(f.ctx.m.tree,f.initial.items[0].tree);assert.equal(f.ctx.m.slots,f.initial.items[0].slots);assert.equal(f.ctx.m.state.tabs,f.initial.items[0].tabs);
  assert.equal(f.ctx.state.items[0].tree,f.ctx.m.tree,'Actual normalization keeps shared inputs rather than independent toy roots');
  assert.deepEqual(f.calls.filter(call=>call.startsWith('card ')),['card desk-1','card desk-2']);
  assert.equal(f.previews[0].panes[0].src,f.image);await f.ack();
  assert.deepEqual(f.calls.filter(call=>call.startsWith('card ')),['card desk-1','card desk-2'],'Unchanged prepared cards have one traversal, not a second pass after ACK');
  for(const name of ['history','heading','geometry'])assert.equal(f.calls.filter(call=>call===name).length,2,name+' must remain fresh after ACK');
  assert.equal(f.calls.includes('layout'),false);await f.finish();
  f.ctx.renderForReuse(f.initial);assert.equal(f.calls.filter(call=>call.startsWith('card ')).length,4,'Ordinary renders never inherit this opening-only reuse');assert.equal(f.calls.at(-1),'layout');
 }
});

test('prepared Nora cards reconcile fresh replacements and in-place edits before motion',async()=>{
 const changes={
  replacement:f=>{f.ctx.m.state.desktops={...f.initial,items:f.initial.items.map(room=>({...room,name:'Replacement '+room.id}))};},
  roomName:f=>{f.initial.items[0].name='Changed in place';},unread:f=>{f.initial.items[1].unread=2;},
  title:f=>{f.ctx.m.state.tabs[0].title='Changed title';},tabOrder:f=>{f.ctx.m.tabOrder.reverse();},
  tree:f=>{f.ctx.m.tree.id='p2';},slots:f=>{f.ctx.m.slots.p1='two';},
  aiOpen:f=>{f.ctx.m.aiOpen=true;},aiId:f=>{f.ctx.m.aiId='two';},aiPreview:f=>{f.ctx.m.aiPreviewId='one';},
  locale:f=>{f.ctx.m.locale='en';},mode:f=>{f.ctx.m.mode='other';},desktop:f=>{f.ctx.m.desktopId='desk-2';},
  previewImage:f=>{f.ctx.previewState.items[0].preview.panes[0].src='data:image/png;base64,changed';},
  previewUrl:f=>{f.ctx.previewState.items[0].preview.panes[0].url='https://changed.test';},
  previewTime:f=>{f.ctx.previewState.items[0].preview.panes[0].capturedAt++;},
  added:f=>{f.initial.items[0].newValue=true;},removed:f=>{delete f.initial.items[0].count;},
  enumerable:f=>{Object.defineProperty(f.initial.items[0],'name',{enumerable:false});},
  history:f=>{f.initial.layoutHistory={currentId:'new',undoCount:1};},
  renderedState:f=>{f.ctx.state={...f.ctx.state};},peek:f=>{f.ctx.peekId='desk-1';},creation:f=>{f.ctx.creatingRoomWindow=true;}
 };
 for(const [name,change]of Object.entries(changes)){
  const f=preparedCardsFixture();await f.prepare();change(f);await f.ack();
  if(name==='enumerable'){assert.equal(f.heading.textContent,'');assert.equal(f.list.querySelector('.desk-name').textContent,'','Cards must reflect changed property enumerability after actual normalization');}
  assert.equal(f.calls.filter(call=>call.startsWith('card ')).length,4,name+' must retain the full fresh card traversal');
  assert.ok(f.calls.lastIndexOf('card desk-2')<f.calls.indexOf('motion'));assert.equal(f.calls.filter(call=>call==='history').length,2);assert.equal(f.calls.filter(call=>call==='geometry').length,2);
  if(name==='roomName')assert.equal(f.list.querySelector('.desk-name').textContent,'Changed in place');
  if(name==='title')assert.equal(f.previews[2].tabs[0].title,'Changed title');
  await f.finish();
 }
});

test('unsupported or bounded-out Nora data keeps the original fresh render without invoking accessors',async()=>{
 for(const kind of ['accessor','cycle','nonplain','function','wide','deep','proxy']){
  let accessorReads=0;
  const f=preparedCardsFixture({before(_ctx,initial){
   if(kind==='accessor')Object.defineProperty(initial,'extra',{get(){accessorReads++;return 1;}});
   else if(kind==='cycle')initial.extra=initial;
   else if(kind==='nonplain')initial.extra=new Date(0);
   else if(kind==='function')initial.extra=()=>{};
   else if(kind==='wide')initial.extra=Array.from({length:4097},(_,i)=>i);
   else if(kind==='deep'){let next=initial;for(let i=0;i<34;i++){next.extra=vm.runInContext('({})',_ctx);next=next.extra;}}
   else initial.extra=new Proxy({},{ownKeys(){throw Error('Opaque input');}});
  }});
  await f.prepare();await f.ack();assert.equal(f.calls.filter(call=>call.startsWith('card ')).length,4,kind);assert.equal(accessorReads,0);await f.finish();
 }
});
