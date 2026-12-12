'use strict';
const {thread,exchange}=require('./mouse-home-dialogue.cjs');
// Each row is one labelled Mouse control. Only a handle from a fresh listing
// can use it. There is no script, shell, arbitrary key or clipboard read.
function stroke({points,url,until}){
  if(window!==top||location.href!==url||!document.body)return false;
  const canvases=[...document.querySelectorAll('canvas')].filter(n=>n.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&n.getBoundingClientRect().width>5);
  if(canvases.length!==1)return false;
  const node=canvases[0],r=node.getBoundingClientRect();
  const path=points.map(([x,y])=>({clientX:r.x+r.width*x/100,clientY:r.y+r.height*y/100}));
  const hit=p=>document.elementFromPoint(p.clientX,p.clientY)===node;
  if(!path.every(hit))return false;
  for(let i=0;i<=path.length;i++){
    const pos=path[Math.min(i,path.length-1)];
    if(!node.isConnected||location.href!==url||Date.now()>=until||!hit(pos))return false;
    const kind=!i?'down':i===path.length?'up':'move',opts={...pos,buttons:kind==='up'?0:1,button:0,bubbles:true,cancelable:true,composed:true};
    node.dispatchEvent(new PointerEvent('pointer'+kind,{...opts,pointerType:'mouse',pointerId:1,isPrimary:true}));
    node.dispatchEvent(new MouseEvent('mouse'+kind,opts));
  }
  return true;
}
function points(raw){
  let list;
  try{list=JSON.parse(raw);}catch{return null;}
  if(!Array.isArray(list)||list.length<2||list.length>100||
    !list.every(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isFinite(n)&&n>=0&&n<100)))return null;
  return list;
}
function createExtras({browser,win,electron,scope,lease,signal,rooms,send=exchange}){
  const pending=new WeakMap();
  const bank=browser.mouseDesktops.bank;
  const roomAction=rooms||require('./mouse-home-rooms.cjs').createRooms({browser,win,electron,scope});
  const deadline=()=>lease.deadline();
  function typed(wc,value){
    if(thread(wc.getURL()))pending.set(wc,{url:wc.getURL(),frame:wc.mainFrame,value});
  }
  function draft(wc){
    const d=pending.get(wc);
    return d&&d.url===wc.getURL()&&d.frame===wc.mainFrame&&d.value;
  }
  function list(row,wc){
    const controls=[];
    const add=(action,label,kind='type',target='')=>controls.push({kind,action,target,description:'Mouse · '+label});
    if(draft(wc))add('send','Отправить только что введённую реплику в этот чат','click');
    add('search','Искать в Google в этом окне · запрос');
    if(row.placed)for(const [edge,label] of [['right','справа'],['left','слева'],['top','сверху'],['bottom','снизу']])
      add('open_adjacent','Открыть '+label+' · HTTPS','type',edge);
    add('copy','Скопировать текст в буфер Mac');
    add('download','Скачать файл · HTTPS');
    add('draw','Штрих на видимом холсте · [[x,y],[x,y]] в % от 0 до 99');
    add('focus_window','Показать окно','click');
    if(scope==='home')for(let i=1;i<=Math.min(5,bank.items.length);i++){
      add('open_room','Открыть в комнате №'+i+' · HTTPS','type',String(i));
      add('switch_room','Перейти в комнату №'+i,'click',String(i));
    }
    add('close_window','Закрыть окно','click');
    return controls;
  }
  function prepare(wc,item,value,safeURL){
    if(item.action==='send')return draft(wc)||null;
    if(['download','open_room','open_adjacent'].includes(item.action))return safeURL(value)||null;
    if(item.action==='draw'&&!points(value))return null;
    return value;
  }
  async function perform(row,wc,{action,target,value},valid){
    if(!valid()||signal.aborted)throw Error();
    if(action==='copy'){
      electron.clipboard.writeText(value);return 'Текст скопирован в буфер обмена Mac.';
    }
    if(action==='download'){
      wc.downloadURL(value);return 'Запрошено скачивание. Проверьте диалог сохранения файла.';
    }
    if(action==='draw'){
      const arg={points:points(value),url:wc.getURL(),until:Math.min(deadline(),Date.now()+1600)};
      const ok=await wc.executeJavaScriptInIsolatedWorld(1492,[{code:'('+stroke.toString()+')('+JSON.stringify(arg)+')'}],false);
      if(ok!==true)throw Error();
      return 'Жест передан холсту. Проверьте, как отреагировал редактор.';
    }
    if(action==='send'){
      if(value!==draft(wc))throw Error();
      pending.delete(wc);
      const result=await send({peer:{wc,url:wc.getURL()},text:value,valid,until:deadline(),signal,prepared:true,reply:false});
      if(result==='sent')return 'Реплика появилась в истории чата. Доставка собеседнику отдельно не проверена.';
      throw Error();
    }
    return roomAction(row,{action,target,value},valid);
  }
  return {list,typed,prepare,perform,deadline,record:lease.record};
}
module.exports={createExtras,points,stroke};
