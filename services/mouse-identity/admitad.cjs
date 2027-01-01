'use strict';
const {countries,validateTiles}=require('./recommendations.cjs');
const prefix='admitad_';
// An explicit list further narrows approval. Never override an explicit denial.
const seed=new Map(require('./catalog-seed.cjs').map(t=>[t.id,t]));
function allowed(row,approved,trafficId){
 const rules=Array.isArray(row.traffics)?row.traffics.filter(t=>t&&(trafficId?String(t.id)===trafficId:/^(?:extensions|browser extensions|расширения|браузерные расширения|расширения для браузеров)$/iu.test(String(t.name).trim()))):[];
 if(approved.size&&!approved.has(String(row.id)))return false;
 if(rules.length)return rules.every(t=>t.enabled===true);
 return !trafficId&&approved.has(String(row.id))&&!row.traffics;
}
async function campaigns({website,token,approved=new Set(),trafficId='' },request=fetch){
 if(!/^[1-9]\d{0,15}$/.test(website)||!token)throw Error('configuration');
 const result=new Map(),seen=new Set();
 let offset=0,total;
 do{
  const url=new URL('https://api.admitad.com/advcampaigns/website/'+website+'/');
  url.search=new URLSearchParams({connection_status:'active',offset,limit:100});
  const response=await request(url,{redirect:'error',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(20000)});
  if(!response.ok)throw Error('provider');
  const {results,_meta}=await response.json();
  total??=_meta?.count;
  if(!Number.isSafeInteger(total)||total<0||total>10000||total!==_meta?.count||!Array.isArray(results)||(!results.length&&offset<total)||offset+results.length>total)throw Error('pagination');
  for(const row of results){
   if(!Number.isSafeInteger(row.id)||seen.has(row.id))throw Error('campaign');
   seen.add(row.id);
   if(row.status!=='active'||row.connection_status!=='active'||!allowed(row,approved,trafficId))continue;
   if(!row.gotolink?.startsWith('https://')||!Array.isArray(row.regions))continue;
   const record=seed.get(String(row.id));
   let tile;
   try{[tile]=validateTiles([{id:prefix+row.id,label:[...(record?.label||row.name||'')].slice(0,64).join(''),category:record?.category||'',url:row.gotolink,partner:true,campaign:String(row.id)}])}catch{continue}
   // Keep provider copy separate from owner-edited tiles and restrict it to the matching locale.
   const desc=typeof row.description==='string'?row.description.slice(0,8192).replace(/<[^>]*>/g,' ').replace(/[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/gu,' ').trim():'';
   const language=String(row.description_language||row.language||'').toLowerCase().split(/[-_]/)[0];
   if(desc&&/^[a-z]{2,3}$/.test(language)&&!/(?:https?:|www\.|@)/i.test(desc)){
     Object.defineProperty(tile,'copy',{value:{description:[...desc].slice(0,200).join(''),descriptionLanguage:language}});
   }
   for(const code of new Set(row.regions.map(x=>x?.region))){
    if(!countries.has(code)||!(row.allow_actions_all_countries===true||Array.isArray(row.action_countries)&&row.action_countries.includes(code)))continue;
    if(!result.has(code))result.set(code,[]);
    result.get(code).push(tile);
   }
  }
  offset+=results.length;
 }while(offset<total);
 return result;
}
function publish(s,byCountry){
 const repo=s.recommendations;
 s.transaction(()=>{
  const previous=s.all("SELECT country FROM rec_catalog WHERE country!='*' AND tiles IS NOT NULL");
  for(const code of new Set([...previous.map(x=>x.country),...byCountry.keys()])){
   const row=repo.row(code);
   if(row.draft!==null)continue;
   const old=JSON.parse(row.tiles||'[]'),keep=old.filter(t=>!t.id.startsWith(prefix));
   const fresh=byCountry.get(code)||[];
   if(!fresh.length&&old.length===keep.length)continue;
   if(row.tiles===null&&repo.public('*').tiles.length)continue;
   const tiles=[...keep];
   for(const t of fresh){
    if(seed.has(t.campaign))continue; // Seed programs are owner-managed direct tiles; public() overlays eligible links.
    if(keep.some(x=>x.id==='site_'+t.campaign&&x.campaign===t.campaign&&!x.partner))continue;
    if(!tiles.some(x=>x.url===t.url)&&Buffer.byteLength(JSON.stringify([...tiles,t]))<=1024*1024)tiles.push(t);
   }
   if(JSON.stringify(tiles)===JSON.stringify(old))continue;
   repo.edit(code,tiles.length?{action:'publish',tiles,revision:row.revision}:{action:'inherit',revision:row.revision});
  }
 });
 // A complete refresh replaces all eligible destinations, including revocations.
 repo.eligibleLinks=byCountry;
 repo.linksUntil=s.now()+2*3600000;
}
async function authorize(header,request=fetch){
 const pair=Buffer.from(header,'base64').toString();
 if(!/^[a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+$/.test(pair)||Buffer.from(pair).toString('base64')!==header)throw Error('configuration');
 const response=await request('https://api.admitad.com/token/',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
  headers:{Authorization:'Basic '+header,'Content-Type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({client_id:pair.split(':')[0],grant_type:'client_credentials',scope:'advcampaigns_for_website'})
 });
 if(!response.ok)throw Error('authorization');
 const {access_token}=await response.json();
 if(typeof access_token!=='string'||!access_token)throw Error('authorization');
 return access_token;
}
function start(s,env=process.env){
 const header=env.MOUSE_ADMITAD_BASIC;
 const config={trafficId:env.MOUSE_ADMITAD_TRAFFIC_ID?.trim()||'',website:env.MOUSE_ADMITAD_WEBSITE,token:env.MOUSE_ADMITAD_TOKEN,approved:new Set((env.MOUSE_ADMITAD_CAMPAIGNS||'').split(',').map(v=>v.trim()).filter(Boolean))};
 if(!config.website||(!config.token&&!header))return;
 let busy=false;
 async function tick(){
  if(busy||s.closed)return;
  busy=true;
  try{const token=header?await authorize(header):config.token;const rows=await campaigns({...config,token});if(!s.closed)publish(s,rows)}
  catch{console.warn('Mouse Admitad sync failed; retaining last complete catalog')}
  finally{busy=false}
 }
 void tick();return setInterval(tick,3600000).unref();
}
module.exports={authorize,campaigns,publish,start};
