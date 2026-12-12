'use strict';
// Exact final phrases only. Split loan words use tokens in the small RU lexicon.
const WAKE='маус я дома';
const normalize=s=>typeof s==='string'?s.toLowerCase().replace(/ё/g,'е').replace(/[!?.,]/g,' ').replace(/\s+/g,' ').trim():'';
const alias=s=>/^[а-я]{1,22}( [а-я]{1,22}){0,2}$/.test(normalize(s))&&normalize(s).length<=36;
const destinations=[
 ['chat.deepseek.com','дип сик','дипсик'],
 ['claude.ai','клоуд','клауд','клод'],
 ['chatgpt.com','чат джи пи ти','джи пи ти','гпт','джипити','гэ пэ тэ','же пе те'],
 ['gemini.google.com','джемини','гемини'],
 ['alice.yandex.ru','алису','алиса'],['grok.com','грок'],['copilot.microsoft.com','ко пилот'],
 ['www.google.com','гугл'],['vk.com','вк','вэ ка','в контакте','вконтакте'],
 ['web.wechat.com','ви чат','вичат','ве чат'],['www.instagram.com','инсту','ин сту','инста','инстаграм'],
 ['web.telegram.org','телеграм']
];
const rooms='один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать'.split(' ');
function commands({apps=[],providers=[]}={}){
 const table=new Map(),put=(action,...phrases)=>{for(const key of phrases)table.set(key,action);};
 put({kind:'wake'},WAKE);
 put({kind:'sleep'},'стоп','отдыхай','хватит');
 put({kind:'disable'},'выключи микрофон');
 put({kind:'activate'},'активируйся','активируй ся','активируй чат');
 put({kind:'voice'},'голос','включи голос');
 put({kind:'copy'},'скопируй код');
 put({kind:'paste'},'вставь','вставь в поле','вставь код');
 put({kind:'minimize'},'сверни дом','сверни маус');
 put({kind:'show'},'разверни дом','разверни маус','покажи дом');
 rooms.forEach((n,i)=>put({kind:'room',room:i+1},'комната '+n,'покажи комнату '+n,'открой комнату '+n));
 const add=(action,n)=>{
  for(const prefix of ['открой ','запусти ','открой мне ']){
   const key=prefix+n;
   if(!table.has(key))table.set(key,action);
  }
 };
 for(const [i,[host,...names]] of destinations.entries()){
  const url='https://'+host+'/';
  for(const n of names)add({kind:'open',url,ai:i<7},n);
 }
 for(const a of apps)if(alias(a.name))add({kind:'app',id:a.id},normalize(a.name));
 for(const p of providers)if(p.custom&&alias(p.name))add({kind:'open',url:p.origin+'/',ai:true},normalize(p.name));
 return table;
}
function grammar(table,awake){
 return [...(awake?table.keys():[WAKE,'выключи микрофон']),'[unk]'];
}
module.exports={WAKE,normalize,alias,commands,grammar};
