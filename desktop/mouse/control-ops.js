'use strict';
(() => {
 const locale=()=>/^en(?:-|$)/i.test(document.documentElement.lang)?'en':'ru';
 const tr=(ru,en)=>locale()==='en'?en:ru;
 const n=(tag,cls='',text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;return x;};
 const div=(cls,...items)=>{const d=n('div',cls);d.append(...items);return d;};
 const btn=(text,fn,cls='')=>{const b=n('button',cls,text);b.type='button';b.onclick=fn;return b;};
 const fmt=v=>v==null?'—':new Intl.NumberFormat(document.documentElement.lang||locale()).format(v);
 const date=(v,time=false)=>v==null?'—':new Date(v).toLocaleString(document.documentElement.lang||locale(),{timeZone:'UTC',day:'numeric',month:'short',...(time?{hour:'2-digit',minute:'2-digit'}:{})});
 const getPlans=()=>({free:tr('Базовый','Free'),pro:'Pro',unlimited:tr('Безлимит','Unlimited')});
 function overview(value){
   const stamp=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;
   const count=v=>Number.isSafeInteger(v)&&v>=0;
   if(!value||!stamp(value.now)||!stamp(value.start)||!Array.isArray(value.days)||!value.days.length||value.days.length>30||
      value.days.some((row,i)=>!row||!stamp(row.day)||i>0&&row.day<=value.days[i-1].day||!count(row.registered)||
        ['active','logins','refreshes'].some(key=>row[key]!==null&&!count(row[key])))||
      !value.plans||['cheese','pro','unlimited','blocked'].some(key=>!count(value.plans[key]))||
      !Array.isArray(value.recent)||value.recent.length>20||value.recent.some(row=>!row||!Number.isSafeInteger(row.id)||row.id<2||!stamp(row.at)))throw Error('CONTROL_OVERVIEW_INVALID');
   if(value.downloads!==null&&(!value.downloads||!stamp(value.downloads.since)||!stamp(value.downloads.updated)||
      !value.downloads.totals||Object.entries(value.downloads.totals).some(([key,n])=>!['macos','windows','linux'].includes(key)||!count(n))))throw Error('CONTROL_OVERVIEW_INVALID');
   return value;
 }
 function confirmIn(host,copy,commit,back){
   const yes=btn(tr('Подтвердить','Confirm'),()=>{yes.disabled=true;cancel.disabled=true;void commit();},'primary');
   const cancel=btn(tr('Отмена','Cancel'),()=>{host.replaceChildren();back?.();});
   const panel=div('ct-check',n('strong','',copy),div('ct-row',cancel,yes));
   panel.setAttribute('role','alertdialog');panel.setAttribute('aria-label',copy);
   host.replaceChildren(panel);cancel.focus();
 }
 function mount(host,call){
   let alive=true,seq=0,data,series='registered',days=7;
   const root=div('ct'),area=div('ct-chart'),heading=div('ct-row spread'),bottom=div('ct-stack');
   const period=div('ct-row'),metric=n('select');metric.setAttribute('aria-label',tr('Метрика','Metric'));
   const labels={registered:tr('Регистрации','Sign-ups'),active:tr('Активные ID','Active IDs'),logins:tr('Входы','Sign-ins'),refreshes:tr('Продления сеансов','Session renewals')};
   for(const [key,name] of Object.entries(labels))metric.add(new Option(name,key));
   const periodBtns=[7,30].map(d=>btn(d+tr(' дн.',' days'),()=>{days=d;draw();}));
   period.append(...periodBtns);metric.onchange=()=>{series=metric.value;draw();};
   heading.append(metric,period);
   const hint=n('small','ct-muted'),hover=n('output','ct-readout');
   const refresh=btn(tr('Обновить данные','Refresh data'),()=>void fetchData());
   const stat=n('small','ct-muted',tr('Обновляем…','Refreshing…'));
   root.append(div('ct-box',heading,hover,area,hint),bottom,div('ct-row spread',stat,refresh));host.replaceChildren(root);
   function draw(){
     if(!data)return;
     periodBtns.forEach((x,i)=>x.setAttribute('aria-pressed',String([7,30][i]===days)));
     const slice=data.days.slice(-days), vals=slice.map(r=>r[series]);
     const known=vals.filter(value=>Number.isFinite(value)),peak=known.length?Math.max(...known):null,max=Math.max(1,peak??0);
     area.replaceChildren();
     if(!slice.length){hover.textContent=tr('Нет данных','No data');hint.textContent='';return;}
     const tip=i=>{hover.textContent=date(slice[i].day)+'   ·   '+(vals[i]===null?tr('Нет данных','No data'):labels[series]+'   '+fmt(vals[i]));};
     const grid=div('ct-graph');grid.setAttribute('aria-label',labels[series]);grid.setAttribute('role','group');
     slice.forEach((r,i)=>{
       const bar=btn('',()=>tip(i),'ct-bar');
       bar.dataset.kind=series;bar.setAttribute('aria-label',date(r.day)+' · '+fmt(vals[i]));
       bar.onmouseenter=bar.onfocus=()=>tip(i);
       const fill=n('span');fill.style.height=Math.max(1,(vals[i]||0)*100/max)+'%';
       if(vals[i]===null)fill.className='missing';
       if(vals[i]===0)fill.className='zero';
       bar.append(fill);grid.append(bar);
     });
     tip(slice.length-1);
     area.append(grid,div('ct-row spread ct-axis',n('small','',date(slice[0].day)),n('small','',tr('Макс. ','Peak ')+fmt(peak)),n('small','',date(slice.at(-1).day))));
     hint.textContent=({registered:tr('Новые аккаунты по дате регистрации.','New accounts by registration date.'),active:tr('Уникальные ID со входом или продлением сеанса за день.','Unique IDs that signed in or renewed a session that day.'),logins:tr('Выданные сессии, включая регистрацию и восстановление.','Sessions issued, including sign-up and recovery.'),refreshes:tr('Продления авторизации могут выполняться в фоне.','Sessions can be renewed in the background.')})[series]+
       (series==='registered'?'':tr(' Учёт с ',' Tracking since ')+date(data.start,true)+'.')+tr(' Время UTC.',' All times UTC.');
   }
   function render(){
     const auditCard=bottom.querySelector('#mouse-control-audit')?.closest('section');if(auditCard)host.parentElement.append(auditCard);draw();bottom.replaceChildren();
     const live=div('ct-box ct-live');
     for(const [label,total] of [[tr('Активные ID','Active IDs')+' · '+new Intl.NumberFormat(document.documentElement.lang||locale(),{style:'unit',unit:'second'}).format(90),data.online],[tr('Активные ID','Active IDs')+' · UTC',data.days.at(-1)?.active],[tr('Клики','Clicks'),data.clicks]]){
       live.append(div('ct-stack',n('small','ct-muted',label),n('strong','',fmt(total))));
     }
     bottom.append(live);
     if(data.traffic?.length){
       const traffic=div('ct-box',n('h4','',tr('Клики','Clicks')+' · 8'));
       for(const {country,hits} of data.traffic){
         const meter=n('progress');meter.max=Math.max(1,data.traffic[0].hits);meter.value=hits;
         traffic.append(div('ct-meter',n('span','',country),meter,n('b','',fmt(hits))));
       }
       bottom.append(traffic);
     }
     const dl=div('ct-box',n('h4','',tr('Скачивания Mouse','Mouse downloads')+(data.downloads?.source==='releases'?' · GitHub Releases':'')));
     if(!data.downloads)dl.append(n('p','ct-muted',tr('Нет свежих данных о загрузках установщиков.','No recent installer download data.')));
     else {
       const {totals,since,updated}=data.downloads, max=Math.max(1,...Object.values(totals));
       for(const [os,name] of [['macos','macOS'],['windows','Windows'],['linux','Linux']]){
         const v=totals[os];if(v==null)continue;
         const meter=n('progress');meter.max=max;meter.value=v;meter.setAttribute('aria-label',name);
         dl.append(div('ct-meter',n('span','',name),meter,n('b','',fmt(v))));
       }
       dl.append(n('small','ct-muted',tr('Начатые загрузки с ','Downloads started from ')+date(since)+tr(' по ',' through ')+date(updated,true)+tr(' UTC. Установки отдельно не измеряются.',' UTC. Installations are not tracked separately.')));
     }
     const sum=div('ct-box',n('h4','',tr('Назначения по ID','Account totals')));
     const values=div('ct-pills');
     for(const [key,label] of Object.entries({cheese:tr('Сыр','Cheese'),pro:'Pro',unlimited:tr('Безлимит','Unlimited'),blocked:tr('Заблокированы','Blocked')}))
        values.append(n('span','',label+'  '+fmt(data.plans[key])));
     sum.append(values);
     bottom.append(dl,sum);
     if(data.recent.length){
       const list=div('ct-box',n('h4','',tr('Последняя активность ID','Recent account activity')));
       for(const row of data.recent.slice(0,6)){
         const b=btn('ID '+row.id,()=>{
           const parent=host.closest('#mouse-control');
           parent.querySelector('#mouse-control-tab-people').click();
           const input=parent.querySelector('#ct-user-id');
           if(input&&!input.disabled){input.value=String(row.id);input.form.requestSubmit();}
         });
         list.append(div('ct-row spread',b,n('small','ct-muted',date(row.at,true)+' UTC')));
       }
       const pair=div('ct-activity',list),audit=host.closest('#mouse-control')?.querySelector('#mouse-control-audit')?.closest('section');
       if(audit){audit.classList.add('ct-box');pair.append(audit);}
       bottom.append(pair);
     }
     stat.textContent=tr('Обновлено ','Updated ')+date(data.now,true)+' UTC';
   }
   async function fetchData(){
     const job=++seq;refresh.disabled=true;let phase='request';
     try{const value=await call('control-overview');if(alive&&seq===job){phase='response';data=overview(value);phase='render';render();delete stat.dataset.failure;}}
     catch{if(alive&&seq===job){
       stat.dataset.failure=phase;
       stat.textContent=phase==='request'?tr('Не удалось получить данные графиков. Попробуй обновить ещё раз.','Could not retrieve chart data. Try refreshing again.'):
         phase==='response'?tr('Сервис вернул неполные данные графиков. Попробуй позже.','The service returned incomplete chart data. Try again later.'):
         tr('Не удалось отобразить полученные графики.','Could not display the received chart data.');
     }}
     finally{if(alive&&job===seq)refresh.disabled=false;}
   }
   const panel=host.closest('#mouse-control');
   const update=()=>void fetchData();
   panel?.addEventListener('mouse-ops-change',update);
   panel?.querySelector('#mouse-control-refresh')?.addEventListener('click',update);
   void fetchData();
   const timer=setInterval(()=>{if(!document.hidden&&host.getClientRects().length&&!refresh.disabled)void fetchData();},60000);
   return ()=>{clearInterval(timer);alive=false;data=null;panel?.removeEventListener('mouse-ops-change',update);panel?.querySelector('#mouse-control-refresh')?.removeEventListener('click',update);host.replaceChildren();};
 }
 function people(host,call,{role='owner'}={}){
   const readOnly=role==='viewer';
   const plans=getPlans();
   let seq=0,busy=false,alive=true;
   const root=div('ct'),form=n('form','ct-row ct-search'),input=n('input'),submit=n('button','primary',tr('Найти','Find')),result=div('ct-stack'),status=n('p','ct-status');
   input.id='ct-user-id';input.required=true;input.placeholder=tr('Номер Mouse ID','Mouse ID number');input.inputMode='numeric';input.autocomplete='off';
   input.setAttribute('aria-label',tr('Номер Mouse ID','Mouse ID number'));status.setAttribute('role','status');
   submit.type='submit';form.append(input,submit);root.append(n('h4','',tr('Управление по Mouse ID','Manage a Mouse ID')),form,status,result);host.replaceChildren(root);
   const loading=v=>{busy=v;submit.disabled=input.disabled=v;};
   const changed=()=>{++seq;result.replaceChildren();status.textContent='';};
   input.oninput=changed;
   function show(user){
     result.replaceChildren();
     const summary=div('ct-box',div('ct-row spread',n('h4','','Mouse ID '+user.id),n('strong',user.blocked?'ct-warn':'ct-good',user.blocked?tr('Заблокирован','Blocked'):tr('Доступ открыт','Access enabled'))));
     summary.append(n('p','',plans[user.plan]+tr('   ·   Сыр  ','   ·   Cheese  ')+fmt(user.cheese)),n('small','ct-muted',tr('Создан ','Created ')+date(user.createdAt,true)+tr(' UTC. Последняя активность ',' UTC. Last active ')+(user.lastAt?date(user.lastAt,true)+' UTC':tr('не зафиксирована','unknown'))+'.'),
       n('small','ct-muted',tr('За 30 дней   ·   Дней с активностью ','Last 30 days   ·   Active days ')+user.days+tr('   ·   Входов ','   ·   Sign-ins ')+user.logins+tr('   ·   Продлений ','   ·   Renewals ')+user.refreshes));
     summary.append(n('small','ct-muted',user.canViewControl?tr('Просмотр Mouse Control разрешён.','Mouse Control viewing is allowed.'):tr('Доступ к Mouse Control не выдан.','Mouse Control access has not been granted.')));
     const panel=div('ct-stack'),promise=div(''),list=div('ct-box',n('h4','',tr('История действий','Action history')));
     function propose(action,value,question){
       if(readOnly||busy||panel.inert||input.value!==String(user.id))return;
       const body={id:user.id,revision:user.revision,action,value,request:crypto.randomUUID()};
       panel.inert=true;input.disabled=submit.disabled=true;
       const cancel=()=>{panel.inert=false;input.disabled=submit.disabled=false;};
       confirmIn(promise,'ID '+user.id+' · '+question,async()=>{
         if(!alive||busy||!result.contains(promise)||input.value!==String(user.id))return;
         loading(true);
         const job=++seq;
         try{
           const next=await call('control-operate',body);
           if(!alive||seq!==job)return;
           status.textContent=action==='message'?tr('Сообщение добавлено в профиль ID ','Message added to ID ')+user.id+'.':tr('Изменения сохранены для ID ','Changes saved for ID ')+user.id+'.';
           show(next);
           host.closest('#mouse-control')?.dispatchEvent(new Event('mouse-ops-change'));
         }catch{if(alive){status.textContent=tr('Результат не подтверждён. Запроси ID снова перед повтором.','Result unconfirmed. Look up this ID again before retrying.');result.replaceChildren();}}
         finally{if(alive)loading(false);}
       },cancel);
     }
     if(!readOnly){
     const amount=n('input');amount.type='number';amount.min='1';amount.max='1000000';amount.placeholder=tr('Количество','Amount');amount.setAttribute('aria-label',tr('Количество Сыра','Cheese amount'));
     const grant=btn(tr('Дать Сыр','Give Cheese'),()=>{const v=amount.valueAsNumber;if(!Number.isInteger(v)||v<1||v>1000000){status.textContent=tr('Укажи целое число от 1 до 1 000 000.','Enter a whole number from 1 to 1,000,000.');return;}propose('cheese',v,tr('Начислить Сыр в количестве ','Grant Cheese × ')+fmt(v)+'?');});
     const plan=n('select');plan.setAttribute('aria-label',tr('Статус аккаунта','Account plan'));
     for(const [id,name] of Object.entries(plans))plan.add(new Option(name,id));plan.value=user.plan;
     const set=btn(tr('Назначить','Set plan'),()=>{if(plan.value!==user.plan)propose('plan',plan.value,tr('Назначить статус «','Set plan to “')+plans[plan.value]+tr('»?','”?'));});
     const msg=n('textarea');msg.rows=3;msg.maxLength=2000;msg.placeholder=tr('Сообщение от Мауса','Message from Mouse');msg.setAttribute('aria-label',msg.placeholder);
     const send=btn(tr('Написать','Send message'),()=>{const v=msg.value.trim();if(v)propose('message',v,tr('Отправить от Мауса «','Send as Mouse “')+v+tr('»?','”?'));},'primary');
     send.disabled=msg.disabled=user.blocked;
     const block=btn(user.blocked?tr('Разблокировать','Unblock'):tr('Заблокировать','Block'),()=>propose('block',!user.blocked,user.blocked?tr('Разрешить вход снова?','Allow sign-in again?'):tr('Отозвать сеансы и запретить вход в Mouse ID?','Revoke sessions and block sign-in to this Mouse ID?')),'danger');
     const view=btn(user.canViewControl?tr('Отозвать просмотр','Revoke viewing'):tr('Дать доступ к просмотру','Allow viewing'),()=>propose('control-view',!user.canViewControl,user.canViewControl?
       tr('Отозвать доступ к просмотру всей панели Mouse Control?','Revoke viewing access to the entire Mouse Control panel?'):
       tr('Разрешить просмотр всей панели Mouse Control без права изменений?','Allow viewing the entire Mouse Control panel without making changes?')));
     panel.append(div('ct-box',n('h4','',tr('Сыр и статус','Cheese and plan')),div('ct-row ct-grant',amount,grant),div('ct-row ct-grant',plan,set)),
       div('ct-box',n('h4','',tr('Сообщение в профиль','Profile message')),msg,div('ct-row spread',send,block)),
       div('ct-box',n('h4','','Mouse Control'),n('small','ct-muted',tr('Просмотр всех разделов. Пароль и ключ владельца не передаются.','View every section. The owner’s password and key are never shared.')),view));
     }
     for(const row of user.history){
       const label=row.kind==='plan'?plans[row.detail]:row.kind==='block'?(row.detail==='true'?tr('Блокировка','Blocked'):tr('Разблокировка','Unblocked')):row.kind==='control-view'?(row.detail==='true'?tr('Просмотр панели разрешён','Panel viewing granted'):tr('Просмотр панели отозван','Panel viewing revoked')):row.kind==='cheese'?tr('Сыр +','Cheese +')+row.detail:tr('Сообщение от Мауса','Message from Mouse');
       list.append(div('ct-row spread',n('span','',label),n('small','ct-muted',date(row.at,true)+' UTC')));
     }
     if(!user.history.length)list.append(n('small','ct-muted',tr('Действий пока нет.','No actions yet.')));
     result.append(summary,panel,promise,list);
   }
   form.onsubmit=async e=>{
     e.preventDefault();if(busy)return;
     changed();const id=Number(input.value);
     if(!Number.isSafeInteger(id)||id<2||String(id)!==input.value){status.textContent=tr('Введи номер пользователя от 2.','Enter a user ID of 2 or higher.');return;}
     const job=seq;loading(true);
     try{const user=await call('control-user',{id});if(alive&&seq===job&&user.id===id)show(user);}
     catch{if(alive)status.textContent=tr('Не удалось найти этот ID. Проверь номер и подключение.','Could not find this ID. Check the number and your connection.');}
     finally{if(alive)loading(false);}
   };
   return ()=>{alive=false;++seq;host.replaceChildren();};
 }
 globalThis.MouseOps=Object.freeze({mount,people,confirmIn,ui:{n,div,btn,fmt,date}});
})();
