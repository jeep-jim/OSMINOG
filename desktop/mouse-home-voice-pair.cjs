'use strict';

// This reads a pending Mouse handshake only. It deliberately does not use the
// ordinary voice copy/paste path, which continues to reject login codes.
const {createHash}=require('node:crypto');
const digest=value=>createHash('sha256').update(value).digest('hex');
function lastPairCode({url,until}){
  if(window!==top||location.href!==url||location.origin!=='https://chatgpt.com'||Date.now()>=until||
    document.visibilityState!=='visible'||!document.body||document.contentType!=='text/html'||
    document.querySelector('input[type=password],[autocomplete=one-time-code]'))return '';
  const visible=node=>node.isConnected&&node.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})&&
    node.getClientRects().length&&!node.closest('[hidden],[inert],[aria-hidden=true],aside,nav,[role=navigation]');
  const turns=[...document.querySelectorAll('[data-message-author-role="assistant"],[data-message-author-role="user"]')]
    .filter(visible);
  const last=turns.at(-1);
  if(!last||last.getAttribute('data-message-author-role')!=='assistant'||
    document.querySelector('[data-testid="stop-button"],[data-testid="stop-generating-button"],[data-is-streaming=true],[data-streaming=true]')||
    last.closest('[aria-busy=true]')||last.querySelector('[aria-busy=true]'))return '';
  const body=last.querySelector('.markdown')||last;
  const text=body.innerText;
  if(typeof text!=='string'||text.length>20000||!/(?:код\s+(?:подключения|дополнительного\s+контекста)|pairing\s+code|(?:код|code)\s+(?:для\s+)?(?:Mouse|Маус))/iu.test(text))return '';
  const codes=[...new Set(text.match(/(?<!\d)\d{6}(?!\d)/gu)||[])];
  return codes.length===1?codes[0]:'';
}
function createVoicePairing({clipboard,current,read=async(wc,args)=>{
  let timer;
  try{return await Promise.race([
    wc.executeJavaScriptInIsolatedWorld(1498,[{code:'('+lastPairCode.toString()+')('+JSON.stringify(args)+')'}],false),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Pairing read timed out')),1800);})
  ]);}finally{clearTimeout(timer);}
},connected=()=>{}}){
  let ticket=null,epoch=0;
  const reset=()=>{ticket=null;epoch++;};
  async function run(action,{wc,valid=()=>false,signal}={}){
    const owner=current();
    const pairing=owner?.access.pairing();
    if(!owner||owner.source.wc!==wc||pairing?.phase!=='confirm')return null;
    const pairKind=pairing.kind;
    const generation=epoch,frame=wc.mainFrame,url=wc.getURL();
    const alive=()=>generation===epoch&&!signal?.aborted&&valid()===true&&current()===owner&&owner.valid()&&
      !wc.isDestroyed()&&wc.mainFrame===frame&&wc.getURL()===url&&
      owner.access.pairing()?.phase==='confirm'&&owner.access.pairing()?.kind===pairKind;
    const denied=message=>({ok:false,message});
    if(!['copy','paste'].includes(action)||!clipboard||!alive())return denied('Подключение изменилось. Запросите новый код Mouse.');
    if(action==='copy'){
      ticket=null;
      let code;
      try{code=await read(wc,{url,until:Date.now()+1500});}catch{return denied('Дождитесь полного ответа ChatGPT с кодом подключения Mouse.');}
      if(!alive()||typeof code!=='string'||!/^\d{6}$/.test(code)||!owner.access.matchesPair(code))
        return denied('В последнем ответе нет ожидаемого кода Mouse. Дождитесь ответа или запросите код снова.');
      clipboard.writeText(code);
      if(!alive()||clipboard.readText()!==code)return denied('Не удалось скопировать код Mouse. Повторите команду.');
      ticket={owner,frame,url,pairKind,hash:digest(code),until:Date.now()+120000};
      return {ok:true,message:'Код Mouse скопирован. Скажите: «Маус, вставь код».'};
    }
    const copied=ticket;ticket=null;
    if(!copied||copied.owner!==owner||copied.frame!==frame||copied.url!==url||copied.pairKind!==pairKind||Date.now()>=copied.until)
      return denied('Сначала скажите: «Маус, скопируй код».');
    const code=clipboard.readText();
    if(typeof code!=='string'||!/^\d{6}$/.test(code)||digest(code)!==copied.hash||!alive()||!owner.access.matchesPair(code))
      return denied('Код или подключение изменились. Скопируйте текущий код Mouse заново.');
    if(!owner.access.confirm(code))return denied('Код Mouse уже недействителен. Запросите новый.');
    reset();connected(owner);
    return {ok:true,message:'Дом подключён. Теперь можно давать поручения в этом чате.'};
  }
  return {run,reset};
}
module.exports={createVoicePairing,lastPairCode};
