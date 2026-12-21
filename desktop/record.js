'use strict';
const {call,onAction}=window.capture;
const button=document.querySelector('#start'),pause=document.querySelector('#pause'),sound=document.querySelector('#sound'),msg=document.querySelector('p');

const formats=document.querySelector('#formats');
if(formats&&navigator.platform?.startsWith('Mac')){formats.hidden=false;sound.value='both'}
let native143=false;
let recorder,streams=[],ctx,timer,cancel=false,working=false;
function stop(){
 cancel=true;clearInterval(timer);
 if(recorder&&recorder.state!=='inactive'){button.disabled=true;recorder.stop()}
}
let since,elapsed,updateClock=()=>{};
pause.onclick=()=>{
 if(!recorder||recorder.state==='inactive')return;
 const hold=recorder.state==='recording';
 if(hold){recorder.pause();elapsed+=Date.now()-since}else{recorder.resume();since=Date.now()}
 pause.textContent=hold?'Продолжить':'Пауза';void call('pause',hold);updateClock()
};
onAction(a=>{if(a==='pause')pause.click();else if(a==='stop')stop();else{stop()}});
sound.onchange=()=>{if(!working){button.textContent='Начать запись экрана'}};
button.onclick=async()=>{
 if(native143)return;
 if(working){stop();return}
 working=true;cancel=false;
 const mode=sound.value,sys=['system','both'].includes(mode),mic=['mic','both'].includes(mode);
 const format=formats&&!formats.hidden?document.querySelector('input[name=format]:checked').value:'webm';
 if(formats)formats.disabled=true;
 button.disabled=sound.disabled=true;
 let microphoneStep=false,opened=false,error='',pending=Promise.resolve(),queued=0;
 try{
  button.textContent=msg.textContent='Подготовка записи…';
  if(mic){
   microphoneStep=true;
   if(!await call('microphone'))throw Error('В настройках macOS откройте «Микрофон» и разрешите доступ Mouse.');
   if(cancel)return;
   microphoneStep=false;
  }
  if(format!=='webm'){
   native143=await call('native145',{mode,format})==='native';
   if(!native143)throw Error('Не удалось запустить запись.');
   return;
  }
  opened=await call('begin',sys?'system':'direct');
  if(opened==='choose'){
   opened=false;if(cancel)return;
   throw Error('Для WebM нужен доступ к экрану. Проверьте разрешение или выберите MP4 или MOV.');
  }
  
  if(!opened)throw Error('Панель записи занята. Закройте её и откройте снова.');if(cancel)return;
  if(mic){
   microphoneStep=true;
   let input;
   try{input=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true},video:false})}
   catch(e){
    if(!['OverconstrainedError','NotReadableError','AbortError'].includes(e.name))throw e;
    input=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
   }
   streams.push(input);
   if(!input.getAudioTracks().some(t=>t.readyState==='live'))throw Error('Микрофон не передал звук.');
   microphoneStep=false;
  }
  if(cancel)return;
  button.textContent=opened==='picker'?'Выберите экран в macOS':'Запускаю запись…';
  msg.textContent='Ожидаю экран…';
  let expired=false,deadline;
  const request=navigator.mediaDevices.getDisplayMedia({video:{cursor:'always',width:{ideal:3840},height:{ideal:2160},frameRate:{ideal:30,max:30}},audio:sys,systemAudio:sys?'include':'exclude'});
  request.then(stream=>{if(expired)stream.getTracks().forEach(t=>t.stop())},()=>{});
  let desktop;
  try{
   desktop=await Promise.race([request,new Promise((_,reject)=>{deadline=setTimeout(()=>{
    expired=true;reject(Error('Экран не ответил вовремя.'))
   },opened==='picker'?60000:20000)})]);
  }finally{clearTimeout(deadline)}
  streams.push(desktop);
  if(!desktop.getVideoTracks().length)throw Error('macOS не передала видео. Повторите захват экрана.');
  if(sys){
   const audio=desktop.getAudioTracks().find(t=>t.readyState==='live');
   if(!audio)throw Error('Нет дорожки системного звука.');
   // Some devices expose a video track before the loopback track is ready.
   if(audio.muted)await new Promise(resolve=>{
    const done=()=>{clearTimeout(timer);audio.removeEventListener('unmute',done);audio.removeEventListener('ended',done);resolve()};
    const timer=setTimeout(done,3000);
    audio.addEventListener('unmute',done);audio.addEventListener('ended',done);
   });
   if(audio.muted||audio.readyState!=='live')throw Error('macOS остановила системный звук до начала записи.');
   if(cancel)return;
  }
  if(cancel)return;
  const output=new MediaStream(desktop.getVideoTracks());
  if(sys&&mic){
   ctx=new AudioContext();await ctx.resume();
   const dest=ctx.createMediaStreamDestination();
   for(const s of streams)if(s.getAudioTracks().length)ctx.createMediaStreamSource(s).connect(dest);
   output.addTrack(dest.stream.getAudioTracks()[0]);streams.push(dest.stream);
  }else if(sys||mic)output.addTrack(streams.flatMap(s=>s.getAudioTracks())[0]);
  for(const s of streams)for(const track of s.getTracks()){
   if(track.readyState!=='live')throw Error('Источник недоступен.');
   track.onended=()=>{if(!cancel&&sys&&desktop.getAudioTracks().includes(track))error='Системный звук отключился. Запись остановлена.';stop()};
  }
  const mimeType=['video/webm;codecs=vp8,opus','video/webm'].find(m=>MediaRecorder.isTypeSupported(m));
  const video=output.getVideoTracks()[0];video.contentHint='detail';
  const {width=1920,height=1080}=video.getSettings();
  const videoBitsPerSecond=Math.min(48000000,Math.max(12000000,Math.round(width*height*6)));
  recorder=new MediaRecorder(output,{...(mimeType?{mimeType}:{}),videoBitsPerSecond,audioBitsPerSecond:192000});
  const done=new Promise(resolve=>recorder.onstop=resolve);
  recorder.onerror=()=>{error='Запись прервана.';stop()};
  recorder.ondataavailable=({data})=>{
   if(!data.size)return;
   queued+=data.size;
   pending=pending.then(async()=>call('chunk',new Uint8Array(await data.arrayBuffer()))).catch(()=>{error='Ошибка записи файла. Проверьте место на диске.';stop()}).finally(()=>queued-=data.size);
   if(queued>67108864){error='Диск не успевает сохранять видео. Запись остановлена.';stop()}
  };
  if(cancel)return;
  await call('active');
  if(cancel)return;
  recorder.start(1000);document.body.classList.add('recording');
  pause.hidden=false;pause.textContent='Пауза';
  button.disabled=false;button.className='live';button.textContent='Стоп';
  since=Date.now();elapsed=0;
  function tick(){msg.textContent=(recorder.state==='paused'?'Ⅱ ':'● ')+new Date(elapsed+(recorder.state==='recording'?Date.now()-since:0)).toISOString().slice(11,19);if(navigator.platform?.startsWith('Mac'))void call('clock',msg.textContent).catch(()=>{})}
  updateClock=tick;tick();timer=setInterval(tick,1000);
  await done;await pending;
 }catch(e){
  error=microphoneStep?(e.name==='Error'?e.message:e.name==='NotAllowedError'?'Не удалось открыть микрофон после проверки разрешения.':e.name==='NotFoundError'?'Микрофон не найден. Проверьте устройство ввода.':'Ошибка микрофона: '+e.name):e.name==='NotAllowedError'?'Запись не разрешена. Проверьте доступ к экрану и звуку. После изменения прав полностью перезапустите Mouse.':e.message;
  if(!microphoneStep&&/Timeout starting video source/i.test(e.message))error='Экран не начал передавать видео. Повторите запись.';
 }finally{
  pause.hidden=true;clearInterval(timer);for(const s of streams)for(const t of s.getTracks()){t.onended=null;t.stop()}
  streams=[];if(ctx)await ctx.close().catch(()=>{});ctx=null;recorder=null;
  let path='';
  if(opened)try{path=await call('end')}catch{error='Не удалось завершить сохранение.'}
  if(/Failed to get sources/i.test(error))error='Экран пока недоступен. Завершите системный запрос macOS и повторите запись.';
  if(error&&error.includes("Error invoking remote method"))error=error.split(': Error: ').at(-1);
  msg.textContent=error||(path?'Сохранено · '+path:'Запись отменена');
  if(formats)formats.disabled=false;
  document.body.classList.remove('recording');working=false;button.disabled=sound.disabled=false;button.className='';button.textContent='Начать запись экрана';
  if(!native143&&!path&&navigator.platform?.startsWith('Mac'))await call('dismiss143').catch(()=>{});
 }
};

window.recordCommand=async id=>{
 if(id==='stop'&&recorder){stop();return 'Запись останавливается.'}
 if(id==='pause'||id==='resume'){
  if(!recorder||recorder.state==='inactive')return 'Нет активной записи.';
  if((id==='pause')!==(recorder.state==='paused'))pause.click();
  return recorder.state==='paused'?'Пауза.':'Запись идёт.';
 }
 if(['system','mic','both','silent'].includes(id)&&!working){
  if(formats)formats.querySelector('[value=webm]').checked=true;
  sound.value=id;button.click();
  for(let n=0;n<240&&working&&!recorder?.state?.includes('recording');n++)await new Promise(r=>setTimeout(r,50));
 }
 return recorder?.state==='recording'?'Запись идёт.':recorder?.state==='paused'?'Пауза.':working?'Ожидается разрешение системы.':'Нет активной записи.';
};
