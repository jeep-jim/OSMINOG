'use strict';
// Run from a checkout of the desktop source. The input files stay read-only.
// node voice-lab.cjs /path/to/desktop [mouse-voice.ru.json]
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),{spawnSync}=require('node:child_process');
const source=fs.realpathSync(process.argv[2]||'desktop');
const doc=JSON.parse(fs.readFileSync(process.argv[3]||path.join(__dirname,'mouse-voice.ru.json'),'utf8'));
const base=require(path.join(source,'mouse-voice-commands.cjs'));
const {normalize}=base,old=base.commands(),entries=new Map(),ids=new Set(),names=new Set();
const dest=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-voice-check-'));
function patch(text,from,to){assert.equal(text.split(from).length,2,'Check source revision for '+from);return text.replace(from,()=>to)}
function registeredName(client,profile){
 try{
  if(client?.phase!=='authenticated'||!Number.isSafeInteger(profile?.active)||profile.active<1)return '';
  const record=client.snapshot();
  if(!record||record.accountId!==profile.active||typeof record.name!=='string')return '';
  const value=record.name.normalize('NFC').trim().replace(/ +/g,' ');
  return value.length<=48&&/^[\p{L}][\p{L}\p{M} '-]*$/u.test(value)?value:'';
 }catch{return ''}
}
try{
 assert.equal(doc.format,'mouse.voice.ru');assert.equal(doc.version,1);
 assert.equal(doc.auth.signedIn,'Привет, {{name}}! Я слушаю.');assert.equal(doc.auth.guest,'Привет! Я слушаю.');
 const seen=new Map();
 const rooms='один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать'.split(' ');
 for(const s of doc.scenarios){
  assert(/^[a-z0-9_]+$/.test(s.id)&&!ids.has(s.id));ids.add(s.id);
  assert(['bound','scenario','configured'].includes(s.status)&&s.phrases.length>0&&s.action&&s.clarify);
  names.add(s.group);
  for(const phrase of s.phrases){
   const k=normalize(phrase);
   assert(k.length>0&&!seen.has(k),k);seen.set(k,s.id);
   if(s.status!=='bound'){assert(!old.has(k));if(s.status==='configured')assert.equal(base.commands({apps:[{name:s.exampleAlias,id:'demo'}]}).get(k)?.kind,'app');continue}
   const n=s.roomPhrases?.[k];
   if(s.id==='nav_room_number')assert(Number.isInteger(n)&&n>=1&&n<=18);else assert(!n);
   const to=n?'комната '+rooms[n-1]:s.canonical;
   assert(old.has(to),to);
   if(old.has(k)){if(n)assert.equal(old.get(k).room,n);continue}
   // No synonyms for wake, sending, clipboard, disabling, or handing audio to a site.
   const cmd=old.get(to);
   assert(/^[а-я ]{2,160}$/.test(k)&&!/(^| )(не|нет|отмени|стоп|отправь|отключи|вставь)( |$)/.test(k),k);
   assert(['open','minimize','show','room'].includes(cmd.kind));
   if(cmd.kind==='room')assert.equal(cmd.room,n);
   entries.set(k,to);
  }
  assert.deepEqual(s.stock,s.phrases.filter(p=>old.has(normalize(p))));
 }
 for(const k of old.keys())assert(seen.has(k));
 assert.equal(old.size,doc.stats.stock);assert.equal(old.size+entries.size,doc.stats.loaded);
 assert.equal(seen.size,doc.stats.phrases);assert.equal(ids.size,doc.stats.scenarios);assert.equal(names.size,doc.stats.groups);
 const get=p=>fs.readFileSync(path.join(source,p),'utf8');
 const write=(p,data)=>{fs.mkdirSync(path.dirname(path.join(dest,p)),{recursive:true});fs.writeFileSync(path.join(dest,p),data)};
 // Minimal copy, without app data, remote services, or the microphone binary.
 const files=['mouse-voice-home.cjs','mouse-voice-commands.cjs','mouse-voice-profile.cjs','mouse-voice-target.cjs','mouse-voice-home.test.cjs','mouse/voice-route.js'];
 const copied=new Set();
 for(const file of files){
  if(copied.has(file))continue;
  assert(!file.startsWith('..')&&!path.isAbsolute(file));copied.add(file);const body=get(file);write(file,body);
  for(const m of body.matchAll(/require\(['"](\.\.?\/[^'"]+\.(?:cjs|js|json))['"]\)/g)){
   const dep=path.normalize(path.join(path.dirname(file),m[1]));
   if(!copied.has(dep)&&fs.existsSync(path.join(source,dep)))files.push(dep);
  }
 }
 // Expand only allowlisted aliases. Existing app names and custom providers win collisions.
 const cmd='mouse-voice-commands.cjs';
 const expanded=patch(get(cmd),' return table;',`
 for(const [p,key] of extra){
  if(!table.has(p)&&table.has(key))table.set(p,table.get(key));
 }
 return table;`);
 write(cmd,expanded+'\nconst extra='+JSON.stringify([...entries])+';\n');
 const runtime=require(path.join(dest,cmd));const now=runtime.commands();
 assert.equal(now.size,doc.stats.loaded);
 for(let i=1;i<=18;i++)assert.equal([...now].filter(([,a])=>a.kind==='room'&&a.room===i).length,24);
 assert.equal(now.get('перекинь меня в четвертую комнату').room,4);
 assert.equal(now.get('перейди во вторую комнату').room,2);
 for(const [k,v] of old)assert.deepEqual(now.get(k),v);
 for(const [k,to] of entries)assert.deepEqual(now.get(k),old.get(to));
 for(const row of doc.scenarios.filter(s=>s.status==='scenario'))for(const p of row.phrases)assert(!now.has(normalize(p)));
 for(const p of ['мама я дома','я дома','не открывай телеграм','маус я дома открой гугл','сделай перевод и отправь','перекинь меня в нулевую комнату','вставь','отправь'])assert(!now.has(normalize(p)));
 assert.deepEqual(runtime.grammar(now,false),base.grammar(old,false));
 const packet=JSON.stringify({op:'resume',grammar:runtime.grammar(now,true)})+'\n';
 assert(Buffer.byteLength(packet)<131071&&now.size+1<=2048);
 assert(!now.has('запусти калькулятор'));assert.equal(runtime.commands({apps:[{id:'item',name:'калькулятор'}]}).get('запусти калькулятор')?.kind,'app');
 const acc=(name,id=9,phase='authenticated')=>({phase,snapshot:()=>({accountId:id,name})});
 const signed={active:9};
 for(const input of [null,acc('Тест',9,'guest'),acc('Тест',8),acc(''),acc('  '),acc('user@example.test'),acc('Имя\nОшибка'),acc('{{name}}'),{phase:'authenticated',snapshot:()=>{throw Error()}}])assert.equal(registeredName(input,signed),'');
 assert.equal(registeredName(acc('Имя'),null),'');
 assert.equal(registeredName(acc('Анна-Мария'),signed),'Анна-Мария');
 // Check the real Mouse startup wiring, but never execute the Electron entry point.
 const line="accountName:()=>profileService?.value?.name||accountClient?.localIdentity()?.name||''";
 const callback='()=>('+registeredName.toString()+')(accountClient,profileContext)';
 const main=patch(get('mouse-main.cjs'),line,'accountName:'+callback);
 write('mouse-main.cjs',main);
 new (require('node:vm').Script)(main);
 const controller='mouse-voice-home.cjs';
 const p1=patch(get(controller),"const name=clean(prefs.data.name||accountName(),48).replace(/[^\\p{L} -]/gu,'').trim();","const name=clean(accountName(),48);");
 write(controller,patch(p1,"const text='Привет'+(name?', '+name:'')+'! Я слушаю.';","const text=name?"+JSON.stringify(doc.auth.signedIn)+".replace('{{name}}',name):"+JSON.stringify(doc.auth.guest)+";"));
 const tf='mouse-voice-home.test.cjs';
 // The original suite tests the former override rule. Keep it intact in the checkout.
 // In the isolated copy only, assert the new precedence after writing the old override.
 let tests=patch(get(tf),"assert.deepEqual(x.spoken,['Привет, Мария! Я слушаю.']);","assert.deepEqual(x.spoken,['Привет, Антон! Я слушаю.']);");
 tests=patch(tests,"accountName:()=>'Антон'","accountName:()=>Object.hasOwn(x,'registration')?x.registration:'Антон'");
 const windows=tests.includes("platform='darwin'");
 const greetingTest=`
test('registered voice. Account change and logout never reuse the old override',async t=>{
 const x=await setup(t,${windows?"{platform:'win32'}":"{}"});
 await x.request('rename',{name:'Старое имя'});
 x.registration='';await x.enable();await x.wake();assert.equal(x.spoken.at(-1),'Привет! Я слушаю.');
 await x.command('Стоп','waiting');x.registration='Нина';await x.wake();assert.equal(x.spoken.at(-1),'Привет, Нина! Я слушаю.');
 await x.command('Перекинь меня в четвёртую комнату');assert.equal(x.requests.at(-1).room,4);
 await x.command('Давай откроем Телеграм');assert.equal(x.requests.at(-1).url,'https://web.telegram.org/');
 await x.command('Стоп','waiting');x.registration='Лев';await x.wake();assert.equal(x.spoken.at(-1),'Привет, Лев! Я слушаю.');
 await x.command('Стоп','waiting');x.registration='';await x.wake();assert.equal(x.spoken.at(-1),'Привет! Я слушаю.');
 assert.equal(x.effects.length,0);
});
`;
 write(tf,tests+greetingTest);
 const result=spawnSync(process.execPath,['--test',tf],{cwd:dest,encoding:'utf8',timeout:90000});
 console.log(result.stdout);if(result.stderr)console.error(result.stderr);assert.equal(result.status,0);
 console.log(JSON.stringify({source:windows?'win':'mac',stock:old.size,aliases:entries.size,loaded:now.size,bytes:Buffer.byteLength(packet),checked:seen.size}));
}finally{fs.rmSync(dest,{recursive:true,force:true})}
