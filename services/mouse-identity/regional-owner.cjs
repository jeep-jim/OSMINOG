'use strict';
const {fail}=require('./errors.cjs');
const {countries}=require('./recommendations.cjs');
const seed=require('./catalog-seed.cjs');
const categories=[...new Set(seed.map(t=>t.category))].sort();
function manage(s,id,b){
 if(id!==1)fail('FORBIDDEN',403);
 const {country='*',category='',enabled}=b;
 if(country!=='*'&&!countries.has(country)||category!==''&&!categories.includes(category)||enabled!==undefined&&typeof enabled!=='boolean')fail('INVALID_REQUEST');
 const repo=s.recommendations;
 const matches=seed.filter(t=>!category||t.category===category);
 const targets=country==='*'?[...countries]:[country];
 let count=0,live=0,skipped=0,changed=0;
 const connected=repo.linksUntil>s.now()?repo.eligibleLinks:null;
 const run=()=>{
  for(const code of targets){
   const items=matches.filter(t=>t.regions.includes(code)||t.regions.includes('*'));
   if(!items.length)continue;
   count+=items.length;
   const ids=new Set(items.map(t=>t.id)),row=repo.row(code);
   const current=repo.effective(code,row).tiles;
   const owned=t=>ids.has(t.campaign)&&(t.id==='site_'+t.campaign||t.id==='admitad_'+t.campaign);
   live+=current.filter(owned).length;
   if(enabled===undefined)continue;
   if(row.draft!==null){skipped++;continue}
   const next=current.filter(t=>!owned(t));
   const urls=new Set(next.map(t=>t.url));
   if(enabled)for(const item of items){
    if(urls.has(item.url))continue;
    next.push({id:'site_'+item.id,label:item.label,url:item.url,category:item.category,campaign:item.id,icon:'',partner:false});
    urls.add(item.url);
   }
   if(JSON.stringify(current)===JSON.stringify(next))continue;
   repo.edit(code,{action:'publish',revision:row.revision,tiles:next});changed++;
  }
 };
 if(enabled===undefined)run();else s.transaction(run);
 return {total:seed.length,regions:[...countries],categories,count,live,skipped,changed,linked:connected?new Set([...connected.values()].flat().map(x=>x.campaign)).size:0};
}
module.exports={manage};
