'use strict';
const {call,onAction}=window.capture;
const button=document.querySelector('#start'),pause=document.querySelector('#pause'),display=document.querySelector('#display'),sound=document.querySelector('#sound'),msg=document.querySelector('p');
let recorder,streams=[],ctx,timer,cancel=false,working=false;
function stop(){
 cancel=true;
 if(recorder&&recorder.state!=='inactive'){button.disabled=true;recorder.stop()}
}
let since,elapsed;
pause.onclick=()=>{
 if(!recorder||recorder.state==='inactive')return;
 const hold=recorder.state==='recording';
 if(hold){recorder.pause();elapsed+=Date.now()-since}else{recorder.resume();since=Date.now()}
 pause.textContent=hold?'Продолжить':'Пауза';void call('pause',hold)
};
onAction(a=>{if(a==='pause')pause.click();else if(a==='stop')stop();else{stop();alert('Маркер отключился. Запись остановлена.')}});
const retry=document.querySelector('#retry');
let scanning=false;
retry.onclick=()=>init();
window.addEventListener('focus',()=>{if(!working&&!display.options.length)void init()});
async function init(){
 if(working||scanning)return;
 scanning=true;retry.disabled=true;button.disabled=true;const old=display.value;
 try{
  const screens=await call('list');
  display.replaceChildren(...screens.map(s=>new Option(s.name,s.id)));
  if(!screens.length)throw Error('Система не вернула ни одного экрана.');
  if(screens.some(s=>s.id===old))display.value=old;
  if(display.value==='system-picker')msg.textContent='Нажмите «Начать запись» и выберите экран в окне macOS. Если звук недоступен, выберите «Без звука».';
  else if(old||msg.dataset.failed)msg.textContent='Экран доступен. Проверьте выбор перед записью.';
  button.disabled=false;
  }catch(e){display.replaceChildren();msg.dataset.failed='1';msg.textContent='Экраны недоступны. Проверьте разрешения и нажмите «Обновить список». '+e.message}
 finally{scanning=false;retry.disabled=false}
}
init();
button.onclick=async()=>{
 if(working){stop();return}
 if(scanning||!display.value)return;
 retry.hidden=true;working=true;cancel=false;
 const mode=sound.value,sys=['system','both'].includes(mode),mic=['mic','both'].includes(mode);
 button.disabled=sound.disabled=display.disabled=true;
 let opened=false,error='',pending=Promise.resolve(),queued=0;
 try{
  msg.textContent='Подготовка записи…';
  opened=await call('begin',display.value);if(!opened||cancel)return;
  msg.textContent='Ожидаю разрешения системы…';
  if(sys||mic){ctx=new AudioContext();await ctx.resume()}
  const desktop=await navigator.mediaDevices.getDisplayMedia({video:{cursor:'always',frameRate:{ideal:30,max:30}},audio:sys});
  streams.push(desktop);
  if(sys&&!desktop.getAudioTracks().length)throw Error('Система не предоставила звук экрана. Проверьте разрешения или выберите другой режим.');
  if(mic)streams.push(await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true},video:false}));
  if(cancel)return;
  const output=new MediaStream(desktop.getVideoTracks());
  if(ctx){
   const dest=ctx.createMediaStreamDestination();
   for(const s of streams)if(s.getAudioTracks().length)ctx.createMediaStreamSource(s).connect(dest);
   output.addTrack(dest.stream.getAudioTracks()[0]);streams.push(dest.stream);
  }
  for(const s of streams)for(const track of s.getTracks()){
   if(track.readyState!=='live')throw Error('Источник недоступен.');
   track.onended=stop;
  }
  recorder=new MediaRecorder(output,{mimeType:'video/webm'});
  const done=new Promise(resolve=>recorder.onstop=resolve);
  recorder.onerror=()=>{error='Запись прервана.';stop()};
  recorder.ondataavailable=({data})=>{
   if(!data.size)return;
   queued+=data.size;
   pending=pending.then(async()=>call('chunk',new Uint8Array(await data.arrayBuffer()))).catch(()=>{error='Ошибка записи файла. Проверьте место на диске.';stop()}).finally(()=>queued-=data.size);
   if(queued>67108864){error='Диск не успевает сохранять видео. Запись остановлена.';stop()}
  };
  const tray=await call('active');if(cancel)return;
  recorder.start(1000);pause.hidden=false;pause.textContent='Пауза';
  button.disabled=false;button.className='live';button.textContent='Остановить запись';
  since=Date.now();elapsed=0;
  function tick(){msg.textContent=(tray===false?'Управление только здесь · ':'')+(recorder.state==='paused'?'Пауза · ':'● Идёт запись · ')+new Date(elapsed+(recorder.state==='recording'?Date.now()-since:0)).toISOString().slice(11,19)}
  tick();timer=setInterval(tick,1000);
  await done;await pending;
 }catch(e){
  error=opened?'Не удалось записать экран. Проверьте доступ к экрану и выбранным источникам звука. '+e.message:'Не удалось начать запись. '+e.message;
 }finally{
  pause.hidden=true;clearInterval(timer);for(const s of streams)for(const t of s.getTracks()){t.onended=null;t.stop()}
  streams=[];if(ctx)await ctx.close().catch(()=>{});ctx=null;recorder=null;
  let path='';
  if(opened)try{path=await call('end')}catch{error='Не удалось завершить сохранение.'}
  msg.textContent=error||(path?'Сохранено · '+path:'Запись отменена');
  retry.hidden=false;working=false;button.disabled=sound.disabled=display.disabled=false;button.className='';button.textContent='Начать запись';
 }
};

window.recordCommand=async id=>{
 if(id==='stop'&&recorder){stop();return 'Запись остановлена. Выберите файл в окне сохранения Mouse.'}
 if(id==='pause'||id==='resume'){
  if(!recorder||recorder.state==='inactive')return 'Нет активной записи.';
  if((id==='pause')!==(recorder.state==='paused'))pause.click();
  return recorder.state==='paused'?'Пауза.':'Запись идёт.';
 }
 if(['system','mic','both','silent'].includes(id)&&!working){
  if(!display.options.length)await init();
  if(!display.options.length||display.options[0].value==='system-picker')return 'Экран недоступен.';
  display.selectedIndex=0;sound.value=id;button.click();
  for(let n=0;n<240&&working&&!recorder?.state?.includes('recording');n++)await new Promise(r=>setTimeout(r,50));
 }
 return recorder?.state==='recording'?'Запись идёт.':recorder?.state==='paused'?'Пауза.':working?'Ожидается разрешение системы.':'Нет активной записи.';
};
