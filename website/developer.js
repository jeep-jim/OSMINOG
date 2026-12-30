'use strict';
const el=id=>document.getElementById(id);
const form=document.querySelector('form');
const ru={offline:'Оплата на сайте пока недоступна.',check:'Проверить доступ',cost:'300 USD в год',terms:'Размещайте до 5 продуктов. Доступ действует 12 месяцев с момента подтверждения оплаты. Без автопродления.',heading:'Доступ разработчика',pw:'Пароль Mouse ID',mail:'Электронная почта для Lava.top',info:'Для выставления счёта передадим почту в Lava.top. Доступ получит указанный Mouse ID. После оплаты вернитесь сюда и проверьте доступ.',pay:'Перейти к оплате · $300'};
const en=Object.fromEntries(Object.keys(ru).map(k=>[k,el(k).textContent]));
let russian;
el('pay').disabled=el('check').disabled=false;
const modal=el('purchase');
function render(){
 const lang=document.documentElement.lang;
 russian=lang==='ru';
 document.title='Mouse Store — Developer';
 for(const [id,value] of Object.entries(russian?ru:en)) if(id!=='lang')el(id).textContent=value;
 el('open-plan').textContent=el('heading').textContent;
 el('dismiss').ariaLabel=russian?'Закрыть':'Close';
 el('back').textContent=el('check').textContent;
 el('separate').textContent=russian?'Открыть Lava.top отдельно':'Open Lava.top separately';
 document.querySelector('.wordmark').href='/'+lang.toLowerCase()+'/';
 el('msg').textContent='';
}
document.addEventListener('DOMContentLoaded',()=>{
 render();
 new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
});
function resetInvoice(){
 el('invoice').hidden=true;
 document.querySelector('iframe').removeAttribute('src');
 el('separate').removeAttribute('href');
 form.hidden=!available;
}
let available=false,busy=false;
el('open-plan').onclick=async()=>{
 modal.showModal();
 if(available)return;
 el('offline').textContent=russian?'Проверяем доступность оплаты…':'Checking availability…';
 try{
  const res=await fetch('/v1/accounts/developer/available',{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(6000)});
  available=res.ok&&(await res.json()).enabled===true;
 }catch{}
 el('offline').hidden=available;
 el('offline').textContent=russian?ru.offline:en.offline;
 form.hidden=!available;
};
el('dismiss').onclick=()=>modal.close();
modal.onclose=()=>{form.reset();el('msg').textContent='';resetInvoice()};
el('back').onclick=()=>{resetInvoice();el('password').focus()};
const say=(a,b)=>{el('msg').textContent=russian?a:b};
form.onsubmit=async e=>{
 e.preventDefault();
 if(busy)return;busy=true;el('check').disabled=true;
 el('pay').disabled=true;
 const checkOnly=e.submitter===el('check');
 const body=JSON.stringify({checkOnly,accountId:Number(el('owner').value),password:el('password').value,email:el('email').value.trim()});
 el('password').value='';
 say('Проверяем доступ…','Checking access…');
 try{
  const res=await fetch('/v1/accounts/developer/web',{method:'POST',redirect:'error',credentials:'omit',headers:{'Content-Type':'application/json'},body,signal:AbortSignal.timeout(16000)});
  if(res.status===401)return say('Проверьте Mouse ID и пароль.','Check your Mouse ID and password.');
  if(res.status===429)return say('Слишком много попыток. Попробуйте позже.','Too many attempts. Try again later.');
  if(!res.ok)throw Error();
  const data=await res.json();
  if(data.expires)return say('Доступ активен до '+new Date(data.expires).toLocaleDateString('ru'),'Access active until '+new Date(data.expires).toLocaleDateString('en'));
  if(checkOnly)return say('Доступ пока не активирован.','Access is not active yet.');
  const url=new URL(data.paymentUrl);
  if(url.protocol!=='https:'||url.username||url.password||url.port||!/(^|\.)lava\.top$/.test(url.hostname))throw Error();
  if(!modal.open)return;
  form.hidden=true;
  el('invoice').hidden=false;
  el('separate').href=url.href;
  document.querySelector('iframe').src=url.href;
 }catch{say('Не удалось проверить доступ. Если вы уже заплатили, не платите повторно.','Unable to verify access. If you already paid, do not pay again.')}
 finally{busy=false;el('check').disabled=false;el('pay').disabled=false}
};
