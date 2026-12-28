'use strict';
// Nora slides as one panel. Its resting height follows the actual content;
// opening/closing never scales the content or animates the silhouette.
(function(root){
 const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
 const mix=(a,b,t)=>a+(b-a)*t;
 const n=x=>Math.round(x*1000)/1000;
 function contour({width,height,expanded=false}){
  const w=Math.max(1,Number(width)||1),h=Math.max(0,Number(height)||0),cx=w/2;
  const base=w,body=w*.928;
  const left=cx-body/2,right=cx+body/2,start=cx-base/2,end=cx+base/2;
  const foot=Math.min(40,h*.35),rx=expanded?left-start:Math.min(w*.076,body*.4,h*.8),ry=expanded?foot:Math.min(64,h*.55),k=.55228475;
  const d=`M${n(start)} ${n(h)}C${n(mix(start,left,.65))} ${n(h)} ${n(left)} ${n(h-foot*.39)} ${n(left)} ${n(h-foot)}V${n(ry)}C${n(left)} ${n(ry*(1-k))} ${n(left+rx*(1-k))} 0 ${n(left+rx)} 0H${n(right-rx)}C${n(right-rx*(1-k))} 0 ${n(right)} ${n(ry*(1-k))} ${n(right)} ${n(ry)}V${n(h-foot)}C${n(right)} ${n(h-foot*.39)} ${n(mix(end,right,.65))} ${n(h)} ${n(end)} ${n(h)}`;
  return{d,closed:d+'Z',width:w,height:h,start,end,left,right,rx,ry,foot,center:cx};
 }
 const api={contour};
 if(typeof module!=='undefined')module.exports=api;
 root.MouseBurrowGeometry=api;
 root.createMouseBurrowMotion=({tray,content,footer,button,settled,preparePaint,livePresentation=false,fitContent=null,trace=false})=>{
  const local=tray.querySelector('.desk-burrow-shape'),outline=local.querySelector(':scope>path'),clip=local.querySelector('clipPath path');
  const panel=document.createElement('div');panel.className='desk-burrow-panel';
  local.id='mouse-dock-surface';outline.id='mouse-dock-outline';
  const fill=document.createElementNS('http://www.w3.org/2000/svg','path');fill.id='mouse-dock-fill';local.insertBefore(fill,outline);
  const glass=tray.querySelector('.desk-glass');panel.append(local);if(glass)panel.append(glass);panel.append(content);tray.append(panel);
  const scrim=document.createElement('div');scrim.id='mouse-dock-scrim';scrim.hidden=true;scrim.setAttribute('aria-hidden','true');document.body.append(scrim);
  const toolbar=document.querySelector('.toolbar'),reduced=matchMedia('(prefers-reduced-motion: reduce)'),duration=300,backdropOpacity=.24;
  let active=false,goal=0,position=0,movement=null,shade=null,waiter=null,generation=0,geometry=null,geometryDirty=true,measurements=0,geometryWrites=0,preparing=false,preparationFrame=0,parked=false;
  let readyObservation=null,layerPreparation=null;
  const events=[],animationTime=animation=>animation?{currentTime:animation.currentTime,startTime:animation.startTime,pending:animation.pending===true,playState:animation.playState,playbackRate:animation.playbackRate}:null;
  const timing=()=>{const performanceBefore=performance.now(),wallAt=Date.now(),performanceAfter=performance.now();return{performanceNow:performanceBefore,clock:{wallAt,performanceBefore,performanceAfter,timeOrigin:performance.timeOrigin},documentTime:document.timeline?.currentTime??null,generation,goal,preparing,phase:tray.dataset.motion,movement:animationTime(movement),shade:animationTime(shade)};};
  const note=(event,extra={})=>{if(!trace)return;events.push({event,...timing(),...extra});if(events.length>32)events.shift();};
  const cancelReadyObservation=()=>{const old=readyObservation;readyObservation=null;if(old?.frame)cancelAnimationFrame(old.frame);};
  function observeReady(ticket){
   cancelReadyObservation();
   const observation={ticket,movement,shade,frame:0};readyObservation=observation;
   const current=()=>readyObservation===observation&&active&&ticket===generation&&observation.movement===movement&&observation.shade===shade;
   Promise.all([observation.movement.ready,observation.shade.ready]).then(()=>{
    if(!current())return;
    // Preserve the raw promise-resolution snapshot, including any endpoint
    // overshoot. The first RAF can still share that document timestamp.
    note('play-ready-resolved');
    observation.frame=requestAnimationFrame(rafTime=>{
     if(!current())return;observation.frame=0;
     note('play-ready-frame-1',{rafTime});
     observation.frame=requestAnimationFrame(rafTime=>{
      if(!current())return;observation.frame=0;readyObservation=null;
      // Always sample the fixed second frame. No range filter, retry, seek or
      // rounding: invalid/finished values remain invalid for the verifier.
      note('play-ready',{rafTime});
     });
    });
   }).catch(()=>{});
  }
  const cancelWaiter=()=>{if(waiter){waiter.resolve(false);waiter=null;}};
  const cancelPreparation=()=>{preparing=false;if(preparationFrame)cancelAnimationFrame(preparationFrame);preparationFrame=0;};
  const progress=()=>{if(!movement)return position;const value=movement.effect.getComputedTiming().progress;if(value!==null&&value!==undefined)return clamp(value);const time=Number(movement.currentTime);return time>=duration?1:time<=0?0:position;};
  function measure(){
   measurements++;
   const r=footer.getBoundingClientRect(),line=parseFloat(getComputedStyle(footer).borderTopWidth)||0,baseline=r.top,top=toolbar?.getBoundingClientRect().bottom||40;
   const width=Math.max(1,tray.getBoundingClientRect().width),availableHeight=Math.max(1,baseline-top-12);
   fitContent?.(availableHeight);
   const contentHeight=Math.max(1,Math.ceil(content.getBoundingClientRect().height));
   const height=Math.min(contentHeight,availableHeight);
   return{width,height,targetHeight:height,contentHeight,availableHeight,fits:contentHeight<=availableHeight,baseline,left:(innerWidth-width)/2,center:innerWidth/2,bottom:innerHeight-baseline,viewportWidth:innerWidth,viewportHeight:innerHeight,line};
  }
  function sync(){
   if((!active&&!layerPreparation)||tray.hidden||!geometryDirty)return;
   geometryDirty=false;const next=measure();
   next.expanded=tray.classList.contains("nora-wide")||tray.classList.contains("preview-open")||!!content.querySelector("#desk-history-panel:not([hidden])")||next.height>innerHeight*.65;
   if(geometry&&geometry.expanded===next.expanded&&['width','height','baseline','left','bottom','line'].every(key=>Math.abs(geometry[key]-next[key])<.01)){geometry={...geometry,...next};return;}
   const shape=contour(next);
   geometry={...next,shape,paths:{outline:shape.d,fill:shape.closed}};geometryWrites++;
   tray.style.bottom=next.bottom+'px';tray.style.height=next.height+'px';
   local.setAttribute('viewBox',`0 0 ${next.width} ${next.height}`);fill.setAttribute('d',shape.closed);outline.setAttribute('d',shape.d);clip.setAttribute('d',shape.closed);
   local.style.setProperty('--dock-line-width',next.line+'px');panel.style.setProperty('--nora-curve-x',shape.rx+'px');panel.style.setProperty('--nora-curve-y',shape.ry+'px');scrim.style.bottom=next.bottom+'px';
  }
  function finishLayerPreparation(commit=false){
   const previous=layerPreparation;if(!previous)return;layerPreparation=null;
   // showModal has already completed on a successful live ACK. Removing the
   // temporary display override now keeps its box instead of hiding it again.
   tray.style.display=previous.display;tray.inert=previous.inert;
   if(!commit){panel.style.willChange=previous.panelHint;scrim.style.willChange=previous.scrimHint;scrim.hidden=previous.scrimHidden;}
   geometryDirty=true;
  }
  function prepareLive(){
   if(!livePresentation||active||layerPreparation||tray.open||reduced.matches||typeof panel.animate!=='function')return null;
   const previous=layerPreparation={display:tray.style.display,inert:tray.inert,panelHint:panel.style.willChange,scrimHint:scrim.style.willChange,scrimHidden:scrim.hidden};
   // A closed dialog is display:none, so will-change alone cannot paint its
   // layer. Keep the closed, clipped panel at translate100% and the scrim at
   // opacity0 while native ownership is pending; no player or modal opens.
   tray.inert=true;tray.style.display='block';panel.style.willChange='transform';scrim.style.willChange='opacity';scrim.hidden=false;geometryDirty=true;
   return(commit=false)=>{if(layerPreparation===previous)finishLayerPreparation(commit);};
  }
  function stopPlayers(keepLayers=false){
   if(trace)cancelReadyObservation();
   cancelPreparation();parked=false;
   const current=movement,shadow=shade;movement=shade=null;
   // All finished promises have rejection handlers before cancellation.
   current?.cancel();shadow?.cancel();
   if(!keepLayers){panel.style.willChange='';scrim.style.willChange='';}
  }
  function complete(to,retainOpen=false){
   if(trace)cancelReadyObservation();
   note('complete',{to});
   position=to;panel.style.transform=to?'translate3d(0,0,0)':'translate3d(0,100%,0)';scrim.style.opacity=String(to*backdropOpacity);
   if(to===1&&retainOpen&&!reduced.matches&&movement&&shade){
    if(!parked){
     cancelPreparation();
     // Keep the visible layers and their players throughout the open state. Chromium
     // caches effect phase by time/idle state, so changing rate at exactly300ms
     // alone can leave the finished forward effect non-current. Reapplying its
     // identical keyframes invalidates that cache at rest, without changing
     // timing, easing, pixels or player identity.
     for(const animation of [movement,shade]){animation.pause();animation.playbackRate=-1;animation.currentTime=duration;animation.effect.setKeyframes(animation.effect.getKeyframes());animation.finished.catch(()=>{});}
     parked=true;note('park-open');
    }
   }else stopPlayers();
   tray.dataset.motion=to?'open':'closed';tray.dataset.motionProgress=String(to);content.inert=to!==1;
   if(waiter){const done=waiter;waiter=null;done.resolve(true);settled?.(to===1);}
  }
  function players(to,autoplay=false){
   if(movement)return;
   const options={duration,easing:'cubic-bezier(.22,.8,.25,1)',fill:'both'};
   movement=panel.animate([{transform:'translate3d(0,100%,0)'},{transform:'translate3d(0,0,0)'}],options);
   shade=scrim.animate([{opacity:0},{opacity:backdropOpacity}],options);
   // Establish direction before the first endpoint timing calculation. At the
   // end boundary a forward effect is after/non-current even with fill:both;
   // changing only its rate later can leave that cached phase non-compositable.
   // A fresh live opening keeps Element.animate's first browser-owned play.
   // The paused endpoint preparation remains for snapshots and fresh closes.
   for(const animation of [movement,shade]){if(!autoplay){animation.pause();animation.playbackRate=to?1:-1;animation.currentTime=position*duration;}animation.finished.catch(()=>{});}
   note(autoplay?'players-autoplay':'players-paused');
  }
  function startPlayers(to,ticket,autoplay=false){
   if(!active||ticket!==generation||!movement)return;preparing=false;parked=false;
   note('play-request',autoplay?{to,autoplay:true}:{to});
   if(!autoplay)for(const animation of [movement,shade]){if(typeof animation.updatePlaybackRate==='function')animation.updatePlaybackRate(to?1:-1);else animation.playbackRate=to?1:-1;animation.play();animation.finished.catch(()=>{});}
   // Keep the browser's pending play/start time. The document timeline can
   // still describe an old frame after expensive rendering; forcing it into
   // startTime would consume that delay from the animation immediately.
   const current=movement;
   if(trace){note('play-pending');observeReady(ticket);}
   current.finished.then(()=>{if(active&&ticket===generation&&current===movement)complete(to,to===1);}).catch(()=>{});
  }
  function prepareLiveOpening(ticket){
   preparing=true;const current=movement,shadow=shade;
   const owns=()=>active&&ticket===generation&&current===movement&&shadow===shade;
   const failed=error=>{const pending=waiter;waiter=null;stopPlayers();pending?.reject(error);};
   const painted=ready=>{
    if(!owns())return;
    if(ready!==true)throw Error('Рабочий стол ещё не отрисован. Повторите открытие.');
    note('paint-ready');
    try{players(1,true);startPlayers(1,ticket,true);}catch(error){if(active&&ticket===generation)failed(error);}
   };
   note('paint-await');
   // The live hierarchy has already acknowledged this opening. A synchronous
   // paint acknowledgement can create the initial autoplay immediately; an
   // asynchronous acknowledgement still belongs to this exact empty pair.
   try{const ready=preparePaint();if(ready===true)painted(ready);else Promise.resolve(ready).then(painted).catch(error=>{if(owns())failed(error);});}
   catch(error){if(owns())failed(error);}
  }
  function preparePlayers(to,ticket){
   preparing=true;const current=movement;
   const failed=error=>{if(active&&ticket===generation&&current===movement){const pending=waiter;waiter=null;stopPlayers();pending?.reject(error);}};
   const playWhenPainted=()=>{
    if(!active||ticket!==generation||current!==movement)return;
    if(to!==1||typeof preparePaint!=='function'){startPlayers(to,ticket);return;}
    // A new modal and its native-page snapshots can already have two RAFs
    // while their GPU render pass is still pending. Keep the real players at
    // time zero until a bounded native readback proves those exact surfaces.
    note('paint-await');
    Promise.resolve().then(preparePaint).then(ready=>{
     if(!active||ticket!==generation||current!==movement)return;
     if(ready!==true)throw Error('Рабочий стол ещё не отрисован. Повторите открытие.');
     note('paint-ready');startPlayers(to,ticket);
    }).catch(failed);
   };
   note('prepare-await-ready',{to});
   // Snapshot openings and fresh closes keep both preparation frames,
   // including the full-size close endpoint and its stale-timeline protection.
   Promise.all([movement.ready,shade.ready]).then(()=>{
    if(!active||ticket!==generation||current!==movement)return;
    note('pause-ready',{to});
    preparationFrame=requestAnimationFrame(rafTime=>{
     note('preparation-frame-1',{rafTime,to});preparationFrame=requestAnimationFrame(rafTime=>{preparationFrame=0;note('preparation-frame-2',{rafTime,to});playWhenPainted();});
    });
   }).catch(failed);
  }
  function animate(to,immediate=false){
   finishLayerPreparation(to===1);
   const wasPreparing=preparing,atEndpoint=!!movement&&Number(movement.currentTime)===to*duration;cancelPreparation();cancelWaiter();const ticket=++generation;goal=to;
   if(trace)cancelReadyObservation();
   // Retain the current open effects until an actual close, then retire them
   // without dropping the visible layers or their inline endpoint. Closing
   // gets a fresh reverse pair and its full paused-readiness preparation.
   if(to===0&&parked&&!immediate&&!reduced.matches)stopPlayers(true);
   note('request',{to,immediate});
   if(!active){active=true;geometryDirty=true;scrim.hidden=false;document.body.classList.add('mouse-dock-active');sync();}
   const result=new Promise((resolve,reject)=>{waiter={resolve,reject};});
   if(immediate||reduced.matches||typeof panel.animate!=='function'||atEndpoint||(!movement&&position===to)||(wasPreparing&&position===to)){complete(to,!immediate&&!reduced.matches&&to===1&&(parked||!wasPreparing&&atEndpoint));return result;}
   content.inert=true;panel.style.willChange='transform';scrim.style.willChange='opacity';const fresh=!movement;
   if(fresh&&to===1&&position===0&&livePresentation===true&&typeof preparePaint==='function'){
    tray.dataset.motion='opening';tray.dataset.motionProgress='0';prepareLiveOpening(ticket);return result;
   }
   players(to);
   tray.dataset.motion=to?'opening':'closing';tray.dataset.motionProgress=String(progress());
   if(fresh||wasPreparing)preparePlayers(to,ticket);else startPlayers(to,ticket);
   return result;
  }
  function release(){
   note('release');
   finishLayerPreparation();
   generation++;cancelWaiter();position=goal=0;active=false;stopPlayers();
   scrim.hidden=true;scrim.style.opacity='0';document.body.classList.remove('mouse-dock-active');content.inert=true;panel.style.transform='translate3d(0,100%,0)';tray.dataset.motion='closed';tray.dataset.motionProgress='0';
  }
  // Modes, preview, history and the first-use hint grow the panel upward.
  // Observe intrinsic content size, never the translating panel's position.
  const observed=new WeakMap(),observer=new ResizeObserver(entries=>{
   let changed=false;for(const entry of entries){const size={width:entry.contentRect.width,height:entry.target===tray?0:entry.contentRect.height},old=observed.get(entry.target);observed.set(entry.target,size);if(!old||Math.abs(old.width-size.width)>.01||Math.abs(old.height-size.height)>.01)changed=true;}
   if(changed){geometryDirty=true;sync();}
  });
  const modeObserver=new MutationObserver(()=>{geometryDirty=true;sync()});
  modeObserver.observe(tray,{attributes:true,attributeFilter:['class']});
  const timeline=content.querySelector('#desk-history-panel');if(timeline)modeObserver.observe(timeline,{attributes:true,attributeFilter:['hidden']});
  observer.observe(content);observer.observe(footer);observer.observe(tray);if(toolbar)observer.observe(toolbar);
  window.addEventListener('resize',()=>{geometryDirty=true;sync();});
  reduced.addEventListener('change',()=>{if(active&&reduced.matches){generation++;complete(goal);}});
  content.inert=true;tray.dataset.motion='closed';tray.dataset.motionProgress='0';panel.style.transform='translate3d(0,100%,0)';
  return{prepareLive,open:()=>animate(1),close:({immediate=false}={})=>animate(0,immediate),sync,release,diagnostics:()=>trace?{enabled:true,events:events.slice(),current:timing()}:{enabled:false,events:[]},get active(){return active;},get isSettled(){return!waiter&&!preparing&&!layerPreparation;},get progress(){return progress();},get goal(){return goal;},sample(){if(!active||!geometry)return null;const value=progress();return{...geometry,kind:'slide',progress:value,translateY:geometry.height*(1-value),state:tray.dataset.motion,measurements,geometryWrites};}};
 };
})(globalThis);
