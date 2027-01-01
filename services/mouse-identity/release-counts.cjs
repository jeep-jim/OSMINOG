'use strict';
let cached=null,pending=null,retry=0;
async function counters(){
 const now=Date.now();
 if(now<retry)return cached;
 if(pending)return pending;
 pending=(async()=>{
  try{
   const res=await fetch('https://api.github.com/repos/jeep-jim/OSMINOG-Releases/releases?per_page=100',{headers:{'User-Agent':'Mouse-Control-Statistics'},redirect:'error',signal:AbortSignal.timeout(4500)});
   if(!res.ok)throw Error();
   const releases=await res.json(),totals={};let since=now;
   for(const r of releases)for(const a of r.assets||[]){
    const m=/^Mouse-Browser-\d+\.\d+\.\d+-(mac-arm64\.dmg|Windows-x64\.exe|Linux-x64\.AppImage)$/.exec(a.name);
    if(!m||!Number.isSafeInteger(a.download_count)||a.download_count<0)continue;
    const os=m[1].startsWith('mac')?'macos':m[1].startsWith('Windows')?'windows':'linux';
    since=Math.min(since,Date.parse(a.created_at));totals[os]=(totals[os]||0)+a.download_count;
   }
   if(Object.keys(totals).length&&Number.isFinite(since))cached={source:'releases',totals,updated:now,since};
  }catch{}finally{retry=Date.now()+(cached?900000:120000);pending=null;}
  return cached;
 })();return pending;
}
module.exports={counters};