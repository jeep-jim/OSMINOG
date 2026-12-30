'use strict';
const el=id=>document.getElementById(id);
const form=document.querySelector('form');
const ru={offline:'Оплата на сайте пока недоступна.',check:'Проверить доступ',cost:'300 USD в год',terms:'Размещайте до 5 продуктов. Доступ действует 12 месяцев с момента подтверждения оплаты. Без автопродления.',heading:'Доступ разработчика',pw:'Пароль Mouse ID',mail:'Электронная почта для Lava.top',info:'Для выставления счёта передадим почту в Lava.top. Доступ получит указанный Mouse ID. После оплаты вернитесь сюда и проверьте доступ.',pay:'Перейти к оплате · $300',lang:'EN'};
const en=Object.fromEntries(Object.keys(ru).map(k=>[k,el(k).textContent]));
let russian=(new URLSearchParams(location.search).get('lang')||navigator.language).toLowerCase().startsWith('ru');
function render(){
 document.documentElement.lang=russian?'ru':'en';
 for(const [id,text] of Object.entries(russian?ru:en)) el(id).textContent=text;
 el('msg').textContent='';
}
render();
el('lang').onclick=()=>{russian=!russian;render()};
const say=(a,b)=>{el('msg').textContent=russian?a:b};
form.onsubmit=async e=>{
 e.preventDefault();
 if(el('pay').disabled)return;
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
  location.assign(url.href);
 }catch{say('Не удалось проверить доступ. Если вы уже заплатили, не платите повторно.','Unable to verify access. If you already paid, do not pay again.')}
 finally{el('pay').disabled=false}
};
el('pay').disabled=false;
el('check').disabled=false;
fetch('/v1/accounts/developer/available',{credentials:'omit',cache:'no-store',redirect:'error'})
 .then(res=>res.ok?res.json():null)
 .then(plan=>{
   if(plan?.enabled===true){
     el('offline').hidden=true;
     form.hidden=false;
   }
 }).catch(()=>{ /* Leave checkout hidden while offline. */ });
