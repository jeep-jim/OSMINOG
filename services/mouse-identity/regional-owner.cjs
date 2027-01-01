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

function applyCatalog(s,session,body){
 s.control.requireSession(session);
 if(session.accountId!==1)fail('FORBIDDEN',403);
 require('./errors.cjs').record(body,['publish']);
 if(typeof body.publish!=='boolean')fail('INVALID_REQUEST');
 const repo=s.recommendations;
 const run=()=>{
  const result={countries:0,added:0,changed:0,existing:0,drafts:0,offers:seed.length};
  for(const code of countries){
   const eligible=seed.filter(t=>t.regions.includes(code)||t.regions.includes('*'));
   if(!eligible.length)continue;
   result.countries++;
   const row=repo.row(code),items=repo.effective(code,row).tiles.slice();
   const ids=new Set(items.map(x=>x.id)),campaigns=new Set(items.map(x=>x.campaign));
   const count=items.length;
   for(const t of eligible){
    if(ids.has('site_'+t.id)||campaigns.has(t.id)){result.existing++;continue;}
    items.push({id:'site_'+t.id,label:t.label,url:t.url,category:t.category,campaign:t.id,icon:'',partner:false});
    campaigns.add(t.id);
   }
   if(items.length===count)continue;
   result.changed++;result.added+=items.length-count;
   if(row.draft!==null)result.drafts++;
   if(!body.publish)continue;
   repo.edit(code,{action:'publish',revision:row.revision,tiles:items});
   // Preserve unpublished edits and merge eligible entries without exposing drafts.
   if(row.draft!==null){
    const draft=JSON.parse(row.draft),keys=new Set(draft.map(x=>x.id)),tags=new Set(draft.map(x=>x.campaign));
    for(const item of items.slice(count))if(!keys.has(item.id)&&!tags.has(item.campaign))draft.push(item);
    repo.edit(code,{action:'draft',revision:row.revision+1,tiles:draft});
   }
  }
  if(body.publish)globalOffers(s);
  if(body.publish)s.control.audit('recommendations');
  return result;
 };
 return body.publish?s.transaction(run):run();
}
module.exports.applyCatalog=applyCatalog;

function globalOffers(s){
 const repo=s.recommendations,global=repo.row('*');
 if(global.revision!==0)return;
 const rows=s.all("SELECT country,tiles FROM rec_catalog WHERE country!='*' AND tiles IS NOT NULL");
 if(rows.length!==countries.size)return;
 const universal=seed.filter(t=>t.regions.includes('*'));
 const common=new Map(universal.map(t=>['site_'+t.id,t]));
 for(const row of rows){
  const current=new Map(JSON.parse(row.tiles).map(t=>[t.id,t]));
  for(const [id,item] of common){
   const entry=current.get(id);
   if(!entry||entry.partner||entry.url!==item.url||entry.campaign!==item.id)common.delete(id);
  }
 }
 const tiles=[...common.values()].map(t=>({id:'site_'+t.id,label:t.label,url:t.url,category:t.category,campaign:t.id,icon:'',partner:false}));
 if(tiles.length)repo.edit('*',{action:'publish',tiles,revision:0});
}
function regionalSummary(s){
 const published=new Set(),counts={},partners=new Set();
 for(const {country,tiles} of s.all("SELECT country,tiles FROM rec_catalog WHERE country!='*' AND tiles IS NOT NULL")){
  const items=JSON.parse(tiles);counts[country]=items.length;
  const links=s.recommendations.linksUntil>s.now()?s.recommendations.eligibleLinks?.get(country):null;
  const live=new Set((links||[]).map(t=>t.campaign));
  for(const t of items){
   if(t.id.startsWith('admitad_')&&!live.has(t.campaign))continue;
   const id=t.campaign||t.id;
   published.add(id);
   if(t.partner||live.has(t.campaign))partners.add(id);
  }
 }
 return {published:published.size,partners:partners.size,counts,clicks:s.get('SELECT COALESCE(sum(clicks),0) n FROM rec_counts').n};
}
module.exports.globalOffers=globalOffers;
module.exports.regionalSummary=regionalSummary;
