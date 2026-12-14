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
 ['web.telegram.org','телеграм','телеграмм','телегу'],['www.youtube.com','ютуб','ю туб']
];
const rooms='один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать'.split(' ');
const CALL='маус ';
const ordinal='перв втор треть четверт пят шест седьм восьм девят десят одиннадцат двенадцат тринадцат четырнадцат пятнадцат шестнадцат семнадцат восемнадцат'.split(' ');
const locations={room:new Map(),slot:new Map()};
function forms(i){
 const base=ordinal[i],third=i===2;
 return {prep:i===1?'во':'в',room:base+(third?'ей':'ой'),roomTo:base+(third?'ю':'ую'),
  slot:base+(third?'ем':'ом'),slotTo:base+(third?'е':'ое')};
}
rooms.forEach((num,i)=>{
 const {prep,room,roomTo,slot,slotTo}=forms(i);
 for(const key of ['в комнате '+num,'в комнату '+num,prep+' '+room+' комнате',prep+' '+roomTo+' комнату'])
  locations.room.set(key,i+1);
 if(i<12)for(const key of ['в окне '+num,'в окно '+num,prep+' '+slot+' окне',prep+' '+slotTo+' окно'])
  locations.slot.set(key,i+1);
});
const scoped=action=>['open','media','focus','grid'].includes(action?.kind);
function commands({apps=[],providers=[]}={}){
 const table=new Map(),put=(action,...phrases)=>{for(const key of phrases)table.set(key,action);};
 put({kind:'wake'},WAKE);
 put({kind:'sleep'},'стоп','отдыхай','хватит');
 put({kind:'disable'},'выключи микрофон');
 put({kind:'activate'},'активируйся','активируй ся','активируй чат');
 put({kind:'voice'},'голос','включи голос');
 put({kind:'commands'},'верни команды','верни голосовые команды','выключи голосовой чат');
 put({kind:'connect',scope:'room'},'дай код','дай код подключения','подключи комнату');
 put({kind:'connect',scope:'home'},'подключи дом','подключи весь дом');
 put({kind:'connect',scope:'home',control:true,session:true},'подключи весь дом с управлением');
 put({kind:'copy'},'скопируй код');
 put({kind:'paste'},'вставь в поле','вставь код');
 put({kind:'minimize'},'сверни дом','сверни маус','сверни браузер','сверни дом в док');
 put({kind:'show'},'разверни дом','разверни маус','покажи дом','верни дом','разверни браузер');
 rooms.forEach((n,i)=>put({kind:'room',room:i+1},'комната '+n,'покажи комнату '+n,'открой комнату '+n));
 put({kind:'grid'},'сверни это','сверни окно','сверни это окно','вернись к окнам','покажи окна','покажи все окна','верни сетку','вернись к сетке','выйди из фокуса');
 put({kind:'focus'},'разверни окно','разверни это окно','разверни это','включи фокус','на весь экран');
 rooms.forEach((num,i)=>{
  const {prep,roomTo,slotTo}=forms(i);
  put({kind:'room',room:i+1},'перейди в комнату '+num,'перейди '+prep+' '+roomTo+' комнату','открой '+roomTo+' комнату');
  if(i<12)put({kind:'focus',slot:i+1},'окно '+num,'покажи окно '+num,'разверни окно '+num,
   'разверни '+slotTo+' окно','открой окно '+num,'открой '+slotTo+' окно');
 });
 const add=(action,n,extra=false)=>{
  for(const prefix of extra?['открой ','запусти ','открой мне ','запусти там ','открой там ','давай откроем ']:['открой ','запусти ','открой мне ']){
   const key=prefix+n;
   if(!table.has(key))table.set(key,action);
  }
 };
 for(const [i,[host,...names]] of destinations.entries()){
  const url='https://'+host+'/';
  for(const n of names){
   add({kind:'open',url,ai:i<7},n,true);
   put({kind:'focus',origin:'https://'+host},'разверни '+n);
  }
 }
 const weather={kind:'open',url:'https://yandex.ru/pogoda/',matchOrigin:false,ai:false};
 add(weather,'погоду',true);
 put(weather,'покажи погоду');
 const media=[
  ['louder','громче','сделай громче','прибавь громкость','прибавь звук'],
  ['quieter','тише','сделай тише','убавь громкость','убавь звук'],
  ['mute','выключи звук','отключи звук'],['unmute','включи звук','верни звук'],
  ['pause','пауза','поставь на паузу','останови музыку','поставь музыку на паузу'],
  ['play','продолжи','включи музыку','продолжи воспроизведение','запусти музыку']
 ];
 for(const [operation,...phrases] of media){
  put({kind:'media',operation},...phrases);
  for(const [origin,services] of [['https://vk.com',['вк','вэ ка','вконтакте']],['https://www.youtube.com',['ютуб']],['https://web.telegram.org',['телеграм']]]){
   for(const name of services)for(const phrase of phrases){
    put({kind:'media',operation,origin},phrase+' в '+name,phrase+' '+name);
   }
  }
 }
 for(const service of ['вк','вэ ка','вконтакте']){
  const origin='https://vk.com',url=origin+'/audio';
  put({kind:'open',url,ai:false,matchOrigin:false},'открой музыку '+service,'открой музыку в '+service,'открой '+service+' музыку');
  for(const verb of ['включи','запусти']){
   put({kind:'media',operation:'play',origin,music:true,url},verb+' музыку '+service,verb+' музыку в '+service,verb+' '+service+' музыку');
  }
 }
 for(const a of apps)if(alias(a.name))add({kind:'app',id:a.id},normalize(a.name));
 for(const p of providers)if(p.custom&&alias(p.name))add({kind:'open',url:p.origin+'/',ai:true},normalize(p.name));
 // Additional forms from the reviewed Russian dictionary. Local aliases win.
 const expand=(key,...aliases)=>{
  const action=table.get(key);
  if(!['open','room','minimize','show'].includes(action?.kind))return;
  for(const phrase of aliases)if(!table.has(phrase))table.set(phrase,action);
 };
 expand('сверни дом','убери браузер с экрана','сверни весь браузер','спрячь браузер',
  'сверни пожалуйста дом','скрой маус','спрячь дом','сверни весь дом');
 expand('разверни дом','верни браузер на экран','открой обратно маус','покажи маус',
  'верни маус','покажи браузер','верни дом на экран');
 for(const name of ['дипсик','клод','джи пи ти','джемини','алису','грок','ко пилот','гугл','вк','ви чат','инстаграм','телеграм']){
  for(const prefix of ['покажи мне','открой пожалуйста','покажи','запусти мне','хочу открыть','перейди на сайт','открой сайт'])
   expand('открой '+name,prefix+' '+name);
 }
 rooms.forEach((num,i)=>{
  const {prep,roomTo}=forms(i),to=prep+' '+roomTo,where=to+' комнату';
  expand('комната '+num,'перекинь меня в комнату номер '+num,'давай '+to,'переключи на комнату '+num,
   'покажи '+roomTo+' комнату','переключись на '+roomTo+' комнату','перенеси меня '+where,
   'комната номер '+num,'хочу '+where,'покажи мне комнату '+num,'переключи меня на комнату '+num,
   'перекинь меня '+where,'давай в комнату '+num,'открой комнату номер '+num,'верни меня в комнату '+num,
   'перейди в комнату номер '+num,'зайди '+where,'переключи меня '+where,'покажи комнату номер '+num);
 });
 return table;
}
function grammar(table,awake){
 const phrases=awake?[...table.keys()].map(k=>k===WAKE?k:CALL+k):[WAKE,CALL+'выключи микрофон'];
 return [...phrases,'[unk]'];
}
// Both ends accept one optional room and window, in either order. Send
// indexed actions and suffixes instead of thousands of Cartesian products.
// Keep both written forms until Vosk checks the packaged lexicon. The
// parser normalizes the returned text, including the room and slot suffixes.
function variants(items){
 return [...items].flatMap(s=>s.includes('четверт')?[s,s.replaceAll('четверт','четвёрт')]:[s]);
}
function recognition(table,awake){
 const result={grammar:grammar(table,awake)};
 if(awake)result.targets={
  base:[...table.values()].flatMap((a,i)=>scoped(a)?[i]:[]),
  room:variants(locations.room.keys()),slot:variants(locations.slot.keys())
 };
 if(awake){
  const extra=[];
  result.grammar.forEach((s,i)=>{
   if(!s.includes('четверт'))return;
   if(result.targets.base.includes(i))result.targets.base.push(result.grammar.length+extra.length);
   extra.push(s.replaceAll('четверт','четвёрт'));
  });
  result.grammar.push(...extra);
 }
 return result;
}
function parseCommand(table,text,awake){
 const phrase=normalize(text);
 if(phrase===WAKE)return table.get(WAKE);
 if(!phrase.startsWith(CALL))return;
 let rest=phrase.slice(CALL.length);
 if(!awake&&rest!=='выключи микрофон')return;
 const exact=table.get(rest);
 if(exact)return exact.kind==='wake'?undefined:exact;
 const selected={};
 for(let i=0;i<2;i++){
  const at=rest.split(' ').slice(-3).join(' ');
  const key=locations.room.has(at)?'room':locations.slot.has(at)?'slot':null;
  if(!key||selected[key]||!rest.endsWith(' '+at))return;
  selected[key]=locations[key].get(at);
  rest=rest.slice(0,-at.length-1);
  const action=table.get(rest);
  if(action){
   if(!scoped(action)||selected.slot&&action.slot||selected.room&&action.room)return;
   return {...action,...selected};
  }
 }
}
module.exports={WAKE,normalize,alias,commands,grammar,recognition,parseCommand};
