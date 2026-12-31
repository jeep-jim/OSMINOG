'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {setup} = require('./helpers.cjs');
const {countries,validateTiles} = require('../recommendations.cjs');
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR4nGP838Dwn4GBgYGJAQoAJxcCgnGUo04AAAAASUVORK5CYII=';
const tile = {id:'shop',label:'Магазин',url:'https://shop.example.com/offers?ref=mou%2Bse&campaign=7#sale',partner:true,icon:image,category:'Покупки',campaign:'Для редактора'};
const next = {id:'trip',label:'Маршруты',url:'https://travel.example.com/',partner:false,icon:'🌍',category:'В дорогу'};
function fixture(t) {
  const f=setup(t);
  const get=country=>f.service.recommendations.read(country);
  const pub=country=>f.service.recommendations.public(country);
  const put=(country,action,fields={})=>f.service.transaction(()=>f.service.recommendations.edit(country,{revision:get(country).revision,action,...fields}));
  return {f,put,pub,get};
}
test('countries match the 249 desktop choices and invalid scopes and payloads fail closed',t=>{
  const {put,pub}=fixture(t);
  assert.equal(countries.size,249);
  assert.deepEqual([...countries],require('../../../desktop/mouse/recommendation-countries.js'));
  for(const bad of ['ru','GLOBAL','ZZ','',null,'RUS','*\n']) assert.throws(()=>pub(bad),{code:'INVALID_REQUEST'});
  for(const url of ['https://user:pw@example.org/','file:///tmp/run','https://127.0.0.1/', 'https://0x7f000001',
    'https://[::1]/', 'javascript:alert(1)', 'http://example.com', 'https://printer.local/','https://localhost/',
    'https://abc\n.com','https://a.com:123/', 'https://corp.internal','data:text/html,test']) {
    assert.throws(()=>validateTiles([{...tile,url}]),{code:'INVALID_REQUEST'});
  }
  for(const invalid of [{id:'constructor'},{id:'__proto__'},{extra:'x'},{partner:'yes'},{label:'<script>'},{icon:'data:image/svg+xml;base64,SGk='},
    {icon:image.slice(0,-6)+'AAAB=='},{icon:'https://127.0.0.1/a.png'},{icon:image+'A'.repeat(10000)},{label:'a'.repeat(65)}])
    assert.throws(()=>put('*','publish',{tiles:[{...tile,...invalid}]}),{code:'INVALID_REQUEST'});
  assert.throws(()=>put('*','publish',{tiles:[tile,tile]}));
  assert.throws(()=>put('*','publish',{tiles:Array.from({length:12000},(_,i)=>({...tile,id:String(i)}))}));
  assert.throws(()=>put('*','inherit'));
  assert.equal(pub('*').revision,0);
});
test('global fallback, independent country overrides, empty override and re-inheritance persist across restarts',t=>{
  const {f,get,put,pub}=fixture(t);
  put('*','publish',{tiles:[tile,next]});
  assert.equal(pub('RU').scope,'*');
  assert.equal(pub('RU').tiles[0].url,tile.url);
  assert.equal(pub('RU').tiles[0].icon,image);
  assert.ok(!('campaign' in pub('RU').tiles[0]));
  assert.equal(get('*').tiles[0].campaign,tile.campaign);
  assert.deepEqual(Object.keys(pub('US')).sort(),['country','revision','scope','tiles']);
  put('RU','publish',{tiles:[next]});
  put('DE','publish',{tiles:[]});
  put('*','publish',{tiles:[tile]});
  f.reopen();
  assert.deepEqual(get('*').countries,['DE','RU']);
  assert.equal(pub('RU').tiles[0].id,next.id);
  assert.equal(pub('CN').tiles[0].id,tile.id);
  assert.equal(pub('DE').scope,'DE');assert.deepEqual(pub('DE').tiles,[]);
  put('DE','inherit');
  assert.equal(pub('DE').scope,'*');assert.equal(pub('DE').tiles[0].id,tile.id);
  assert.deepEqual(get('*').countries,['RU']);
  put('DE','rollback',{targetRevision:1});
  assert.deepEqual(pub('DE').tiles,[]);
});
test('draft does not leak, changes are atomic, stale revisions conflict and rollback is per country',t=>{
  const {f,get,put,pub}=fixture(t);
  put('*','publish',{tiles:[tile]});const before=pub('KR');
  put('KR','draft',{tiles:[next]});assert.deepEqual(pub('KR'),before);
  f.reopen();
  assert.equal(get('KR').draft[0].id,next.id);
  assert.throws(()=>put('KR','publish',{revision:0,tiles:[next]}),{code:'RECOMMENDATIONS_CONFLICT'});
  put('KR','discard');assert.equal(get('KR').draft,null);
  put('KR','publish',{tiles:[next,tile]});
  assert.deepEqual(pub('KR').tiles.map(t=>t.id),[next.id,tile.id]);
  assert.throws(()=>put('KR','rollback',{targetRevision:1}),{code:'INVALID_REQUEST'});
  assert.throws(()=>f.service.transaction(()=>{f.service.recommendations.edit('KR',{action:'publish',revision:3,tiles:[]});throw Error('undo');}),/undo/);
  assert.equal(get('KR').revision,3);
  put('KR','publish',{tiles:[]});put('KR','rollback',{targetRevision:3});
  assert.deepEqual(get('KR').history.map(row=>row.revision),[5,4,3]);
  assert.deepEqual(pub('KR').tiles.map(t=>t.id),[next.id,tile.id]);
  assert.equal(pub('US').tiles[0].id,tile.id);
});
test('opt-in clicks count only currently published tiles by revision and country; no identifiers are retained',t=>{
  const {f,get,put}=fixture(t);
  put('*','publish',{tiles:[tile]});
  const click=(country,body={})=>f.service.recommendations.click(country,{scope:'*',revision:1,id:'shop',...body},{ip:'192.0.2.1'});
  assert.deepEqual(click('RU'),{ok:true});click('US');click('RU');click('*');
  assert.equal(get('*').clicks.shop,4);assert.equal(get('RU').clicks.shop,2);
  assert.throws(()=>click('RU',{userId:2}));assert.throws(()=>click('RU',{id:'no-such-id'}));
  put('US','publish',{tiles:[next]});assert.throws(()=>click('US'));
  put('*','draft',{tiles:[]});click('RU');
  assert.equal(get('RU').clicks.shop,3);
  put('*','publish',{tiles:[next]});
  assert.throws(()=>click('RU'),{code:'RECOMMENDATIONS_CONFLICT'});
  assert.deepEqual(get('RU').clicks,{});
  assert.deepEqual(f.service.all('PRAGMA table_info(rec_counts)').map(c=>c.name),['scope','revision','id','country','clicks']);
  for(let i=0;i<24;i++)put('*','publish',{tiles:[]});
  assert.equal(get('*').history.length,24);
  assert.equal(f.service.get('SELECT count(*) AS n FROM rec_counts').n,0);
});
