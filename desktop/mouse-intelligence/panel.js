'use strict';
const $=id=>document.getElementById(id),api=window.mouseAI;let models=[],running=false,busy=false,task=false;
function update(){ $('start').disabled=busy||running;$('model').disabled=busy||running;$('stop').disabled=!busy&&!running;$('send').disabled=busy||!running;$('cancel').disabled=!task;$('state').textContent=running?'Модель работает':busy?'Подготовка…':'Остановлен';$('dot').classList.toggle('active',running);}
function info(){const m=models.find(m=>m.id===$('model').value);$('modelInfo').textContent=m?'До '+m.downloadGiB+' ГБ на диске, проверка свободной памяти: '+m.minMemory+' ГиБ.':'';}
function error(e){$('answer').textContent=String(e?.message||e).replace(/^Error invoking remote method '[^']+': Error: /,'');}
async function refresh(){const s=await api.state();running=s.running;if(!models.length){models=s.models;for(const m of models){const o=document.createElement('option');o.value=m.id;o.textContent=m.label;$('model').append(o);}info();}update();}
$('model').onchange=info;
$('start').onclick=async()=>{busy=true;update();try{await api.start($('model').value);}catch(e){error(e);}finally{busy=false;$('progress').textContent='';await refresh().catch(error);}};
$('stop').onclick=async()=>{await api.stop().catch(error);running=false;update();};
$('cancel').onclick=()=>api.cancel().catch(error);
$('send').onclick=async()=>{const text=$('task').value.trim();if(!text)return;busy=true;task=true;update();$('answer').textContent='Выполняю…';try{const r=await api.task(text);$('answer').textContent=r.text;}catch(e){error(e);}finally{busy=false;task=false;$('progress').textContent='';await refresh().catch(error);}};
api.progress(p=>{if(p.phase==='download')$('progress').textContent='Загрузка '+p.file+' — '+(p.bytes/1024**3).toFixed(2)+' ГиБ'+(p.total?' / '+(p.total/1024**3).toFixed(2):'');else if(p.phase==='verify')$('progress').textContent='Проверяю контрольные суммы…';else if(p.phase==='start')$('progress').textContent='Запускаю локальную модель…';else if(p.name)$('progress').textContent=p.failed?'Инструмент не подтвердил результат':'Проверяю Дом…';});
refresh().catch(error);setInterval(()=>{if(!busy)refresh().catch(error);},3000);
