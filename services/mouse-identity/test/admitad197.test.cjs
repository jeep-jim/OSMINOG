'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {campaigns,publish}=require('../admitad.cjs');
const {Recommendations,validateTiles}=require('../recommendations.cjs');
const catalog=require('../catalog-seed.cjs');
const base={status:'active',connection_status:'active',name:'Service',regions:[{region:'DE'},{region:'RU'}],action_countries:['RU'],traffics:[{name:'Extensions',enabled:true,id:99}]};
function request(rows){return async url=>{
 const offset=Number(url.searchParams.get('offset'));
 return {ok:true,json:async()=>({_meta:{count:rows.length},results:rows.slice(offset,offset+100)})};
}}
const fetchRows=(rows,c={})=>campaigns({website:'17',token:'fixture',...c},request(rows.map((r,i)=>({...base,gotolink:'https://example.org/'+i,id:i+1,...r}))));
test('all catalog entries have unique IDs and validate as direct tiles',()=>{
 assert.equal(new Set(catalog.map(t=>t.id)).size,catalog.length);
 assert.ok(catalog.length>=1160);
 for(const t of catalog)validateTiles([{id:'site_'+t.id,label:t.label,category:t.category,campaign:t.id,url:t.url,partner:false}]);
});
test('pagination, ad space approval, traffic and countries',async()=>{
 const rows=await fetchRows([...Array.from({length:132},()=>({})),{connection_status:'pending'},{traffics:[]},{traffics:[{name:'Extensions',enabled:false}]},{gotolink:null},{status:'disabled'},{gotolink:'https://localhost/'}]);
 assert.deepEqual([...rows.keys()],['RU']);assert.equal(rows.get('RU').length,132);
 assert.equal((await fetchRows([{}],{trafficId:'98'})).size,0);
 assert.equal((await fetchRows([{}],{trafficId:'99'})).size,1);
});
test('direct URL restored on withdrawal and expiry, unrelated links preserved',async t=>{
 const db=new (require('node:sqlite').DatabaseSync)(':memory:');t.after(()=>db.close());
 let now=100;const s={db,now:()=>now,transaction:f=>f()};
 for(const op of ['get','run','all'])s[op]=(sql,...args)=>db.prepare(sql)[op](...args);
 const repo=s.recommendations=new Recommendations(s);
 repo.edit('RU',{revision:0,action:'publish',tiles:[{id:'site_1',label:'Direct',url:'https://example.com/',partner:false,campaign:'1'}]});
 const rows=await fetchRows([{},{}]);publish(s,rows);
 assert.equal(repo.public('RU').tiles.length,2);
 assert.equal(repo.public('RU').tiles[0].partner,true);
 assert.equal(repo.public('DE').tiles.length,0);
 now+=7200001;assert.equal(repo.public('RU').tiles.length,1);assert.equal(repo.public('RU').tiles[0].url,'https://example.com/');
 publish(s,new Map());assert.equal(repo.public('RU').tiles[0].partner,false);
});
test('only ID 1 can bulk publish and withdraw regional direct destinations',t=>{
 const db=new (require('node:sqlite').DatabaseSync)(':memory:');t.after(()=>db.close());
 const s={db,now:()=>1,transaction:f=>f()};
 for(const op of ['get','run','all'])s[op]=(sql,...args)=>db.prepare(sql)[op](...args);
 const repo=s.recommendations=new Recommendations(s),{manage}=require('../regional-owner.cjs');
 assert.throws(()=>manage(s,2,{country:'RU',enabled:true}),{code:'FORBIDDEN'});
 const input={country:'RU',enabled:true};
 assert.equal(manage(s,1,input).changed,1);
 assert.ok(repo.public('RU').tiles.length>48);
 assert.ok(repo.public('RU').tiles.every(x=>!x.partner));
 assert.equal(repo.public('DE').tiles.length,0);
 manage(s,1,{country:'RU',enabled:false});
 assert.equal(repo.public('RU').tiles.length,0);
});
