'use strict';
const $=id=>document.getElementById(id),api=window.mouseAI;let capabilities=null,voices=[],running=false,busy=false,task=false,voiceReady=false,micReady=false,recording=null,starting=false,playback=null;
function update(){const blocked=busy||!!recording||starting;$('start').disabled=blocked||running||capabilities?.status!=='available';$('stop').disabled=!busy&&!running&&!recording&&!starting;$('send').disabled=blocked||!running;$('cancel').disabled=!task;$('state').textContent=running?'Мышка включена':busy?'Подготовка…':'Остановлена';$('dot').classList.toggle('active',running);$('voice').disabled=blocked||!voices.length;$('spoken').disabled=blocked||!voices.length;$('voice-preview').disabled=blocked||!voiceReady;$('mic').disabled=busy||starting||(!recording&&(!running||!micReady));$('mic').textContent=recording?'Остановить запись':'Записать поручение';$('mic').classList.toggle('recording',!!recording);}
function error(e){$('answer').textContent=String(e?.message||e).replace(/^Error invoking remote method '[^']+': Error: /,'');}
function settings(){return {voice:$('voice').value,language:$('voice').selectedOptions[0]?.dataset.language||'ru',spokenReplies:$('spoken').checked};}
async function refresh(){const s=await api.state();running=s.running;voiceReady=s.voiceReady;micReady=s.micReady;capabilities=s.capabilities;
 if(JSON.stringify(s.voices)!==JSON.stringify(voices)){voices=s.voices;$('voice').replaceChildren();for(const v of voices){const o=document.createElement('option');o.value=v.id;o.dataset.language=v.language;o.textContent=v.label+(v.language==='ru'?' · русский':' · English');$('voice').append(o);}}
 $('voice').value=s.voicePrefs.voice;$('spoken').checked=s.voicePrefs.spokenReplies;$('modelInfo').textContent=s.statusText;
 const ru=capabilities.russianModel?'Русская модель доступна.':capabilities.russianTranslation?'Русский через установленный локальный перевод.':'Русский: простые команды; общая модель может требовать английский.';
 $('capability').textContent='Доступ к Дому: текст, OCR и штатные элементы. Распознавание изображений не подтверждено. '+ru;
 if(!micReady&&!recording&&!busy)$('mic-status').textContent=capabilities.russianSpeech?'Микрофон доступен после включения.':'Локальное распознавание русского недоступно на этом Mac.';
 update();}
function stopAudio(){if(playback){playback.audio.pause();URL.revokeObjectURL(playback.url);playback=null;}}
async function play(data){stopAudio();const bytes=data instanceof ArrayBuffer?new Uint8Array(data):data instanceof Uint8Array?data:Array.isArray(data?.data)?new Uint8Array(data.data):null;if(!bytes?.length)throw Error('Нет звукового ответа');const url=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'})),audio=new Audio(url);playback={audio,url};audio.onended=audio.onerror=()=>{if(playback?.audio===audio)stopAudio();};try{await audio.play();}catch(e){stopAudio();throw e;}}
async function changeVoice(){stopAudio();await api.voiceSettings(settings());await refresh();}
$('voice').onchange=()=>void changeVoice().catch(error);
$('spoken').onchange=()=>void changeVoice().catch(error);
async function work(fn){busy=true;update();try{await fn();}catch(e){error(e);}finally{busy=false;task=false;$('progress').textContent='';await refresh().catch(error);}}
$('start').onclick=()=>work(()=>api.start('apple-system'));
$('voice-preview').onclick=()=>work(async()=>play(await api.voicePreview()));
$('stop').onclick=async()=>{await cancelRecord();stopAudio();await api.stop().catch(error);running=false;voiceReady=false;update();};
$('cancel').onclick=()=>{stopAudio();void api.cancel().catch(error);};
$('send').onclick=()=>{const text=$('task').value.trim();if(!text)return;task=true;stopAudio();return work(async()=>{$('answer').textContent='Выполняю…';const r=await api.task(text);$('answer').textContent=r.text;if(r.speechUnavailable)$('mic-status').textContent='Не удалось озвучить ответ — текст сохранён.';if(r.audio)try{await play(r.audio);}catch{$('mic-status').textContent='Не удалось воспроизвести ответ.';}});};
function detach(r){clearTimeout(r.timer);r.node.onaudioprocess=null;try{r.node.disconnect();r.source.disconnect();r.silent.disconnect();}catch{}for(const t of r.stream.getTracks())t.stop();void r.context.close().catch(()=>{});}
async function cancelRecord(notify=true){const r=recording;recording=null;starting=false;if(r)detach(r);if(notify)await api.micCancel().catch(()=>{});$('mic-status').textContent='';update();}
async function finishRecord(){const r=recording;if(!r)return;recording=null;detach(r);$('mic-status').textContent='Распознаю локально…';await work(async()=>{const wav=encodeMouseWav(r.parts,r.rate);$('task').value=await api.micEnd(r.token,wav);$('mic-status').textContent='Проверьте поручение и нажмите «Выполнить».';});}
async function startRecord(){
 if(starting||recording)return;starting=true;update();stopAudio();let stream,context;
 try{const token=await api.micStart();if(!starting)throw Error('Запись отменена');stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false});if(!starting)throw Error('Запись отменена');context=new AudioContext();await context.resume();if(!starting)throw Error('Запись отменена');const source=context.createMediaStreamSource(stream),node=context.createScriptProcessor(4096,1,1),silent=context.createGain();silent.gain.value=0;source.connect(node);node.connect(silent);silent.connect(context.destination);
  const r={token,stream,context,source,node,silent,rate:context.sampleRate,parts:[],samples:0,timer:null};recording=r;node.onaudioprocess=e=>{if(recording!==r)return;const p=e.inputBuffer.getChannelData(0);if(r.samples+p.length>r.rate*30)return; r.parts.push(new Float32Array(p));r.samples+=p.length;};r.timer=setTimeout(()=>void finishRecord(),30000);$('mic-status').textContent='Микрофон включён. Говорите…';
 }catch(e){if(stream)for(const t of stream.getTracks())t.stop();if(context)void context.close().catch(()=>{});await cancelRecord();error(e);}finally{starting=false;update();}
}
$('mic').onclick=()=>recording?finishRecord():startRecord();
api.progress(p=>{if(p.phase==='voice-speak')$('progress').textContent='Озвучиваю ответ…';else if(p.phase==='mic-stop')void cancelRecord(false);else if(p.phase==='audio-stop')stopAudio();else if(p.name)$('progress').textContent=p.failed?'Инструмент не подтвердил результат':'Проверяю Дом…';});
window.addEventListener('pagehide',()=>{void cancelRecord();stopAudio();});
refresh().catch(error);setInterval(()=>{if(!busy&&!starting&&!recording)refresh().catch(error);},3000);
