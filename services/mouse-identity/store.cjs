'use strict';
const {fail,integer,record}=require('./errors.cjs'),dev=require('./developer.cjs'),sessions=new Map();
function benefits(s,id){
 const rights=s.get("SELECT name FROM sqlite_master WHERE type='table' AND name='mouse_rights'")&&s.get('SELECT cheese,plan,blocked FROM mouse_rights WHERE id=?',id);
 if(rights?.blocked)fail('FORBIDDEN',403);
 return {id,cheese:rights?.cheese??0,plan:rights?.plan||'free',notices:[],canViewControl:false};
}
async function scoped(s,b,c){
 s.available();
 const now=s.now();
 for(const [k,v] of sessions)if(v.until<=now)sessions.delete(k);
 if(b?.op==='login'){
  record(b,['op','id','password']);
  const id=integer(b.id);s.rate(c,'auth',id);
  const a=s.account(id);
  if(!await s.passwords.verify(b.password,a)||!a||s.account(id)?.password_version!==a.password_version)fail('AUTH_FAILED',401);
  const token=require('node:crypto').randomBytes(32).toString('hex');
  sessions.set(token,{id,version:a.password_version,until:now+12*60*60*1000});
  return {token,id};
 }
 const v=sessions.get(b?.token);
 if(!v||s.account(v.id)?.password_version!==v.version)fail('AUTH_FAILED',401);
 if(b.op==='logout'){sessions.delete(b.token);return {ok:true}}
 return run(s,v.id,b,c);
}
function str(v,n){
 if(typeof v!=='string'||!v.trim()||v.length>n||/[\x00-\x08\u202a-\u202e]/.test(v))fail('INVALID_REQUEST');
 return v.trim();
}
function pic(v,n){
 if(!v)return '';
 if(!/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/.test(str(v,n)))fail('INVALID_REQUEST');
 return v;
}
function run(s,id,b,c){
 s.available();
 const info=benefits(s,id),plan=dev.status(s,id);
 s.db.exec(`CREATE TABLE IF NOT EXISTS store_entries(
 id INTEGER PRIMARY KEY,owner INTEGER NOT NULL REFERENCES accounts(id),kind TEXT,name TEXT,url TEXT,description TEXT,
 icon TEXT,shot TEXT,state TEXT,reason TEXT,stamp INTEGER) STRICT;
 CREATE INDEX IF NOT EXISTS store_owner ON store_entries(owner,state);
 CREATE INDEX IF NOT EXISTS store_state ON store_entries(state,id);`);
 s.db.exec(`CREATE TABLE IF NOT EXISTS store_metadata(entry INTEGER PRIMARY KEY REFERENCES store_entries(id), price TEXT NOT NULL) STRICT;
 CREATE TABLE IF NOT EXISTS store_saves(entry INTEGER REFERENCES store_entries(id),account INTEGER REFERENCES accounts(id),PRIMARY KEY(entry,account)) STRICT;
 CREATE TABLE IF NOT EXISTS store_feedback(entry INTEGER REFERENCES store_entries(id),account INTEGER REFERENCES accounts(id),stars INTEGER CHECK(stars BETWEEN 1 AND 5),body TEXT,stamp INTEGER,PRIMARY KEY(entry,account)) STRICT;`);
 const op=b?.op;
 const live="state='approved' AND (owner=1 OR owner IN (SELECT owner FROM developer_orders WHERE expires>? UNION SELECT owner FROM developer_grants WHERE expires>?))";
 if(['save-product','review-product','product'].includes(op)){
  const entry=integer(b.entry),row=s.get('SELECT * FROM store_entries WHERE id=? AND '+live,entry,s.now(),s.now());
  if(!row)fail('NOT_FOUND',404);
  if(op==='save-product'){
   s.run('INSERT OR IGNORE INTO store_saves VALUES(?,?)',entry,id);
   return {ok:true};
  }
  if(op==='review-product'){
   if(row.owner===id||!s.get('SELECT 1 FROM store_saves WHERE entry=? AND account=?',entry,id))fail('FORBIDDEN',403);
   const stars=integer(b.stars);if(stars<1||stars>5)fail('INVALID_REQUEST');
   s.rates.take('store-feedback',id,10,3600000);
   s.run('INSERT OR REPLACE INTO store_feedback VALUES(?,?,?,?,?)',entry,id,stars,str(b.body,500),s.now());
  }
  return {...s.get('SELECT count(*) votes,round(avg(stars),1) rating FROM store_feedback WHERE entry=?',entry),
    saved:s.get('SELECT count(*) n FROM store_saves WHERE entry=?',entry).n,
    reviews:s.all('SELECT stars,body,stamp FROM store_feedback WHERE entry=? ORDER BY stamp DESC LIMIT 20',entry)};
 }
 if(op==='regional-catalog')return require('./regional-owner.cjs').manage(s,id,b);
 if(op==='status')return {...info,...plan,used:s.get("SELECT count(*) n FROM store_entries WHERE owner=? AND state IN ('pending','approved')",id).n};
 if(op==='checkout')return dev.checkout(s,id,{email:b.email});
 if(op==='grant')return dev.grant(s,id,{target:b.target},c);
 if(op==='submit'){
  const name=str(b.name,64),description=str(b.description,800),url=URL.parse(str(b.url,1024));
  if(!url||url.protocol!=='https:'||url.username||url.password||url.port||!url.hostname.includes('.')||!['site','extension'].includes(b.kind))fail('INVALID_REQUEST');
  if(b.kind==='extension'&&(url.hostname!=='chromewebstore.google.com'||!/^\/detail\/(?:[^/]+\/)?[a-p]{32}$/.test(url.pathname)))fail('INVALID_REQUEST');
  if(id!==1&&!plan.productLimit)fail('FORBIDDEN',403);
  s.rates.take('store-submit',id,20,3600000);
  return s.transaction(()=>{
   if(id!==1&&s.get("SELECT count(*) n FROM store_entries WHERE owner=? AND state IN ('pending','approved')",id).n>=5)fail('LIMIT',409);
   if(s.get("SELECT id FROM store_entries WHERE owner=? AND url=? AND state IN ('pending','approved')",id,url.href))fail('DUPLICATE',409);
   s.run("INSERT INTO store_entries(owner,kind,name,url,description,icon,shot,state,reason,stamp) VALUES(?,?,?,?,?,?,?,'pending','',?)",id,b.kind,name,url.href,description,pic(b.icon,18000),pic(b.shot,124000),s.now());
   const price=id===1?'0':b.price==null?'':str(b.price,40);
   s.run('INSERT INTO store_metadata VALUES(last_insert_rowid(),?)',price);
   return {ok:true};
  });
 }
 if(['approve','reject','remove'].includes(op)){
  if(id!==1)fail('FORBIDDEN',403);
  const row=s.get('SELECT * FROM store_entries WHERE id=?',integer(b.entry));
  if(row?.state!==(op==='remove'?'approved':'pending'))fail('CONFLICT',409);
  if(op==='approve'&&row.owner!==1&&!dev.status(s,row.owner).productLimit)fail('EXPIRED',409);
  s.run('UPDATE store_entries SET state=?,reason=?,stamp=? WHERE id=?',{approve:'approved',reject:'rejected',remove:'removed'}[op],op==='approve'?'':str(b.reason,300),s.now(),row.id);
  return {ok:true};
 }
 const after=integer(b.after??Number.MAX_SAFE_INTEGER);
 const list=(where,...args)=>({items:s.all('SELECT store_entries.*, (SELECT price FROM store_metadata WHERE entry=store_entries.id) price FROM store_entries WHERE id<? AND '+where+' ORDER BY id DESC LIMIT 6',after,...args)});
 if(op==='mine')return list('owner=?',id);
 if(op==='queue'&&id===1)return list("state='pending'");
 if(op==='publisher')return list('owner=? AND '+live,integer(b.publisher),s.now(),s.now());
 if(op==='catalog')return list(live,s.now(),s.now());
 fail('FORBIDDEN',403);
}
module.exports={scoped,run,benefits};
