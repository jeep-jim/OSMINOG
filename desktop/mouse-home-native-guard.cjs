'use strict';

const unavailable=()=>{throw Error('Разрешение на действие Mouse завершено или изменилось.');};
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);

// Ordinary trusted UI calls omit homeShell. An AI operation must retain the
// same native owner, one-use ticket and fixed operation across every await.
function homeShellGuard(args,resolve,expectedId,detail){
 if(args?.homeShell===undefined)return null;
 const request=args.homeShell;
 if(!object(request)||Object.keys(request).some(key=>key!=='ticket')||
    typeof request.ticket!=='string'||!request.ticket||request.ticket.length>128||typeof resolve!=='function')unavailable();
 const ids=Array.isArray(expectedId)?[...expectedId]:[expectedId];
 if(!ids.length||ids.length>3||ids.some(id=>typeof id!=='string'||!/^[-a-z0-9]+:[-a-z0-9]+$/.test(id)))unavailable();
 if(detail!==undefined&&!object(detail))unavailable();
 const owner=resolve(),ticket=request.ticket,pinned=detail===undefined?undefined:Object.freeze({...detail});
 if(!owner||typeof owner.verify!=='function')unavailable();
 const check=()=>{
  if(resolve()!==owner)unavailable();
  let accepted=false,failure;
  for(const id of ids){
   try{if(owner.verify(ticket,id,pinned)===true){accepted=true;break;}}
   catch(error){failure=error;}
  }
  if(!accepted){if(failure)throw failure;unavailable();}
  if(resolve()!==owner)unavailable();
  return true;
 };
 check();return check;
}

module.exports={homeShellGuard};
