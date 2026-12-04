/* Presentation only: the native Port owns fullscreen and capture permissions. */
(function(root){
 'use strict';
 function create({document:doc,config,call,run,state,stop}){
  if(config.surface!=='port')return null;const $=id=>doc.getElementById(id),html=doc.documentElement;
  let fullscreen=false,selection='peer',fit='contain',wasReady=false;
  html.dataset.surface='port';doc.title='Порт · Mouse';$('feature-name').textContent='Порт';$('feature-title').textContent='Показать Дом';$('feature-description').textContent='Подключитесь по Mouse ID или выберите недавнего собеседника.';
  const local=$('home-local-canvas').closest('figure'),peer=$('home-peer-canvas').closest('figure');local.dataset.portPreview='local';peer.dataset.portPreview='peer';
  local.querySelector('figcaption').textContent='Мой Дом';peer.querySelector('figcaption').textContent='Дом собеседника';
  const bar=$('port-toolbar');bar.hidden=false;
  function paint(){
   html.dataset.portSelection=selection;html.dataset.portFit=fit;
   for(const button of bar.querySelectorAll('[data-port-select]'))button.setAttribute('aria-pressed',String(button.dataset.portSelect===selection));
   $('port-fullscreen').setAttribute('aria-label',fullscreen?'Вернуть окно':'На весь экран');$('port-fullscreen').title=fullscreen?'Вернуть окно':'На весь экран';
   $('port-fullscreen').innerHTML=root.MouseChromeIcons?.svg(fullscreen?'restore':'expand')|| (fullscreen?'↙':'↗');
   $('port-fullscreen').setAttribute('aria-pressed',String(fullscreen));
  }
  function sync(){
   const s=state(),ready=!!s.homeReady;html.dataset.portConnected=String(ready);
   if(ready&&!wasReady){selection='peer';$('home-peer-canvas').closest('figure').tabIndex=-1;peer.focus?.({preventScroll:true});}
   wasReady=ready;bar.hidden=!ready;$('port-end').disabled=!!s.busy;
   $('port-share').textContent=s.localSharing?'Остановить мой показ':'Показать мой Дом';$('port-share').disabled=!!s.busy||!ready;
   $('home-start').textContent='Показать мой Дом';$('home-room-pause').textContent='Показом своего Дома управляете вы.';paint();
  }
  for(const button of bar.querySelectorAll('[data-port-select]'))button.addEventListener('click',()=>{selection=button.dataset.portSelect;paint();});
  $('port-fit').addEventListener('change',()=>{fit=['contain','cover','actual'].includes($('port-fit').value)?$('port-fit').value:'contain';paint();});
  $('port-fullscreen').addEventListener('click',()=>run(async()=>{const value=await call('viewer-fullscreen',{enabled:!fullscreen});fullscreen=value.fullscreen===true;paint();}));
  $('port-share').addEventListener('click',()=>{const target=state().localSharing?'home-stop':'home-start';$(target).click();});
  $('port-end').addEventListener('click',()=>run(stop));
  window.addEventListener('mouse-port-viewer-state',event=>{fullscreen=event.detail?.fullscreen===true;paint();});
  void call('viewer-state').then(value=>{fullscreen=value.fullscreen===true;paint();}).catch(()=>{});sync();
  return{sync,destroy(){delete html.dataset.portConnected;}};
 }
 root.MousePortViewer=Object.freeze({create});
})(globalThis);
