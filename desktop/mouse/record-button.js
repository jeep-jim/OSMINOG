(()=>{
 const button=document.getElementById('record-button'),api=window.MouseNative;
 const mac=api.platform==='darwin';
 if(mac)button.title='Начать запись всего экрана с системным звуком · правой кнопкой — выбрать звук';
 const title=button.title,label=button.getAttribute('aria-label');
 let active=false;
 const clock=document.createElement('span');
 clock.style.cssText='font:600 11px system-ui;font-variant-numeric:tabular-nums;white-space:nowrap';
 const style=document.createElement('style');
 style.textContent='#statusbar #record-button[data-recording]{color:#ef4545!important;width:auto!important;min-width:60px!important;flex:none!important;padding-inline:5px!important}#record-button[data-recording] svg{display:none!important}#record-button[data-recording="paused"]{color:#d38a11!important}';
 document.head.append(style);
 api.onRecording?.(value=>{
  active=!!value;
  if(!active){clock.remove();delete button.dataset.recording;button.title=title;button.setAttribute('aria-label',label);return}
  if(value==='pending'||value==='saving'){
   button.dataset.recording=value;clock.textContent=value==='pending'?'× Отмена':'Сохранение…';
   if(!clock.isConnected)button.append(clock);
   button.title=value==='pending'?'Отменить запуск записи':'Сохраняю видео';button.setAttribute('aria-label',button.title);return;
  }
  const native=value.startsWith('◆');
  const paused=value.startsWith('Ⅱ');
  button.dataset.recording=paused?'paused':'live';
  clock.textContent=(paused?'Ⅱ ':'■ ')+(value.startsWith('00:',2)?value.slice(5):value.slice(2));
  if(!clock.isConnected)button.append(clock);
  button.title='Нажать — стоп и сохранить. Правой кнопкой — '+(paused?'продолжить':'пауза');
  if(native)button.title='Остановить запись и сохранить MP4';
  button.setAttribute('aria-label','Остановить запись, '+value.slice(2));
 });
 button.addEventListener('click',()=>active?api.recordAction('stop'):api.recordScreen(mac));
 button.addEventListener('contextmenu',event=>{if(!active&&mac){event.preventDefault();event.stopPropagation();void api.recordScreen(false);return}if(active){event.preventDefault();event.stopPropagation();void api.recordAction('pause')}},true);
})();
