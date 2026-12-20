'use strict';
const {ipcRenderer}=require('electron');
let pressed=null,delivered=0;
function send(accept){
 const ticket=Number(document.body?.dataset.ticket);
 if(Number.isSafeInteger(ticket)&&ticket>0&&ticket!==delivered){delivered=ticket;ipcRenderer.send('mouse-layout-choice',ticket,accept);}
}
document.addEventListener('mousedown',e=>{if(e.isTrusted&&e.button===0)e.preventDefault()},true);
document.addEventListener('pointerdown',e=>{
 if(!e.isTrusted||!e.isPrimary||e.button!==0)return;
 pressed={target:e.target,ticket:document.body.dataset.ticket,id:e.pointerId};
},true);
document.addEventListener('pointercancel',()=>{pressed=null},true);
document.addEventListener('pointerup',e=>{
 if(!e.isTrusted||!e.isPrimary||e.button!==0)return;
 const press=pressed;
 if(!press||press.id!==e.pointerId||press.ticket!==document.body.dataset.ticket||
    press.target!==document.elementFromPoint(e.clientX,e.clientY))return;
 pressed=null;
 if(press.target.id==='yes'||press.target.id==='no')send(press.target.id==='yes');
},true);
document.addEventListener('click',e=>{
 if(!e.isTrusted||e.button!==0)return;
 const press=pressed;pressed=null;
 if(e.detail&&(!press||press.target!==e.target||press.ticket!==document.body.dataset.ticket))return;
 if(e.target.id==='yes'||e.target.id==='no')send(e.target.id==='yes');
},true);
document.addEventListener('keydown',e=>{if(e.isTrusted&&e.key==='Escape')send(false)},true);
