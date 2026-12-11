'use strict';
// This module exposes three read-only operations to the paired conversation.
// No native tab, room, profile or device IDs leave the process.
const {randomInt} = require('node:crypto');
const {createReader} = require('./mouse-home-reader.cjs');
const failure = (text = 'Окно недоступно или доступ завершён.') => ({failed:true, text});
const ok = text => ({failed:false, text});
const roomLabel = name => name.replace(/^Стол (\d+)$/, 'Комната $1');
const denied = () => failure('У этого разговора нет доступа. Для подключения используйте переключатель Mouse на компьютере.');
const codes = () => String(randomInt(1000000)).padStart(6,'0');
const timeToPair = 5*60*1000;
function grant({browser, options, valid, emit, now=Date.now, codeForTest}) {
  let end = now()+timeToPair, phase='waiting', code='', binding='', attempts=0;
  const usable=()=>now()<end && phase!=='off' && valid()===true;
  const reader=createReader(browser,{...options,valid:usable});
  const handles=new Map(reader.list().map(({id},i)=>[id,'w'+(i+1)]));
  if(!handles.size)throw Error('empty');
  const status=()=>({phase, count:handles.size});
  const update=next=>{phase=next;emit();};
  const stop=()=>{end=0;phase='off';code=binding='';handles.clear();};
  const confirm=input=>{
    if(!usable()||phase!=='confirm')return false;
    if(typeof input!=='string'||!code||input!==code){
      if(++attempts>=3)stop();
      return false;
    }
    code='';end=now()+30*60*1000;update('connected');return true;
  };
  const label=row=>[handles.get(row.id),roomLabel(row.room),row.title,row.site].join(' · ');
  async function run(job) {
    const {name,args={},binding:caller}=job;
    if(!usable()||typeof caller!=='string'||!/^[A-Za-z0-9+/]{43}=$/.test(caller))return denied();
    if(name==='connect_mouse'){
      if(phase==='waiting'){
        binding=caller;code=codeForTest?codeForTest():codes();update('confirm');
      }
      if(binding!==caller)return denied();
      return phase==='confirm'?ok('Код подключения Mouse — '+code+'. Введите эти 6 цифр только в панели Mouse на компьютере.'):ok('Этот разговор уже подключён к Mouse.');
    }
    if(phase!=='connected'||binding!==caller)return denied();
    if(!['list_windows','read_window','search_windows'].includes(name))return failure();
    const requested=new Set();
    // Revalidate the complete result after an asynchronous extraction, even if
    // another page changed while we were reading the last search match.
    const eligible = () => {
      if(!usable() || binding!==caller || phase!=='connected')return false;
      const current=new Set(reader.list().map(row=>row.id));
      return [...requested].every(id=>current.has(id));
    };
    update('reading');
    try{
      const rows=reader.list();
      if(!rows.length)return failure();
      if(name==='list_windows'){
        for(const row of rows)requested.add(row.id);
        return {...ok(rows.map(label).join('\n')),eligible};
      }
      if(name==='read_window'){
        const row=rows.find(item=>handles.get(item.id)===args.window);
        if(!row)return failure();
        requested.add(row.id);
        const page=await reader.read(row.id);
        return {...ok(label(page)+'\n'+(page.text||'Нет доступного текста.')+(page.truncated?'\n[Часть страницы не прочитана]':'')),eligible};
      }
      if(typeof args.query!=='string'||args.query.length>100||!args.query.trim())return failure();
      const term=args.query.trim().toLowerCase(), excerpts=[];
      let limited=false, read=0;
      const started=now();
      for(const row of rows){
        if(!usable())return denied();
        if(excerpts.length>=16||now()-started>6500){limited=true;break;}
        let page;
        try{page=await reader.read(row.id);}catch{limited=true;continue;}
        read++;
        requested.add(row.id);
        limited ||= page.truncated;
        const offset=page.text.toLowerCase().indexOf(term);
        if(offset>=0)excerpts.push(label(page)+'\n'+page.text.slice(Math.max(0,offset-170),offset+term.length+200));
      }
      if(!read)return failure();
      const summary='Проверено окон: '+read+' из '+rows.length+(limited?'. Поиск неполный.':'.');
      return {...ok(summary+'\n'+(excerpts.join('\n\n')||'В прочитанной части совпадений нет.')),eligible};
    }catch{return failure();}
    finally{if(usable())update('connected');}
  }
  return Object.freeze({run,confirm,stop,usable,status});
}
module.exports={grant};
