const test=require('node:test'),assert=require('node:assert/strict');
const {setup}=require('./helpers.cjs');
const seed=require('../catalog-seed.cjs');
const {unpack}=require('../../../desktop/mouse/recommendation-cache.cjs');
test('owner catalog round trip above legacy limit',t=>{
 const {service:s}=setup(t),repo=s.recommendations;
 const tiles=seed.map(({id,label,url,category})=>({id:'site_'+id,label,url,category,partner:false,campaign:id}));
 assert.equal(tiles.length,1160);
 const draft=repo.edit('RU',{action:'draft',tiles,revision:0});
 assert.equal(repo.public('RU').tiles.length,0);
 repo.edit('RU',{action:'publish',tiles:draft.draft,revision:draft.revision});
 const data=repo.public('RU');
 assert.equal(unpack(data,'RU').tiles.length,1160);
 assert.equal(repo.public('DE').tiles.length,0);
 assert.equal(data.catalog,undefined);
});
