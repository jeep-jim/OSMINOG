'use strict';
const {timingSafeEqual,createHash}=require('node:crypto');
const {fail,record}=require('./errors.cjs');
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const preparing=new Set();
function setup(s){
 s.db.exec(`CREATE TABLE IF NOT EXISTS developer_orders(
 invoice TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES accounts(id),
 offer TEXT NOT NULL, email_hash TEXT NOT NULL, created INTEGER NOT NULL, paid INTEGER, expires INTEGER,
 checkout TEXT) STRICT;
 CREATE TABLE IF NOT EXISTS developer_grants(
 id INTEGER PRIMARY KEY, actor INTEGER NOT NULL CHECK(actor=1), owner INTEGER NOT NULL REFERENCES accounts(id),
 created INTEGER NOT NULL, expires INTEGER NOT NULL) STRICT;
 CREATE INDEX IF NOT EXISTS developer_grants_owner ON developer_grants(owner,expires);
 CREATE INDEX IF NOT EXISTS developer_owner ON developer_orders(owner,created);`);
}
function enabled(){
 const {MOUSE_LAVA_KEY:key,MOUSE_LAVA_HOOK:hook,MOUSE_LAVA_OFFER:offer}=process.env;
 return !!(key && hook?.length>=32 && key!==hook && uuid.test(offer));
}
function status(s,owner){
 setup(s);
 const expires=s.get('SELECT max(expires) AS until FROM (SELECT expires FROM developer_orders WHERE owner=? UNION ALL SELECT expires FROM developer_grants WHERE owner=?)',owner,owner).until;
 return {enabled:enabled(),expires,productLimit:expires>s.now()?5:0};
}
async function checkout(s,owner,body){
 record(body,['email']);
 if(!enabled())fail('UNAVAILABLE',503);
 if(typeof body.email!=='string'||body.email.length>254||!/^\S+@[^@\s]+\.[^@\s]+$/.test(body.email))fail('INVALID_REQUEST');
 if(status(s,owner).productLimit||preparing.has(owner))fail('ALREADY_ACTIVE',409);
 const offer=process.env.MOUSE_LAVA_OFFER;
 const emailHash=createHash("sha256").update(body.email).digest("hex");
 const old=s.get('SELECT checkout,email_hash,offer FROM developer_orders WHERE owner=? AND paid IS NULL AND created>? ORDER BY created DESC LIMIT 1',owner,s.now()-1800000);
 if(old&&(old.email_hash!==emailHash||old.offer!==offer))fail("PENDING_CHECKOUT",409);
 if(old) return {paymentUrl:old.checkout};
 preparing.add(owner);
 try{
  const response=await fetch('https://gate.lava.top/api/v3/invoice',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),
   headers:{'Content-Type':'application/json','X-Api-Key':process.env.MOUSE_LAVA_KEY},
   body:JSON.stringify({email:body.email,offerId:offer,currency:'USD'})
  });
  if(!response.ok)fail('LAVA_UNAVAILABLE',503);
  const {id,paymentUrl}=await response.json();
  if(!uuid.test(id)||typeof paymentUrl!=='string'||paymentUrl.length>2048)fail('INVALID_INVOICE',502);
  const url=new URL(paymentUrl);
  if(url.protocol!=='https:'||url.username||url.password||url.port||!/(^|\.)lava\.top$/.test(url.hostname))fail('INVALID_INVOICE',502);
  s.run('INSERT INTO developer_orders(invoice,owner,offer,email_hash,created,checkout) VALUES(?,?,?,?,?,?)',id,owner,offer,emailHash,s.now(),url.href);
  return {paymentUrl:url.href};
 }finally{preparing.delete(owner);}
}
function notify(s,key,event){
 const secret=Buffer.from(process.env.MOUSE_LAVA_HOOK||'');
 const supplied=Buffer.from(key||'');
 if(secret.length<32||!key||key===process.env.MOUSE_LAVA_KEY||secret.length!==supplied.length||!timingSafeEqual(secret,supplied))fail('FORBIDDEN',403);
 if(event.eventType!=='payment.success')return {ignored:true};
 if(event.status!=='completed'||event.currency!=='USD'||event.amount!==300||!uuid.test(event.contractId))fail('INVALID_PAYMENT');
 setup(s);
 return s.transaction(()=>{
  const row=s.get('SELECT owner,paid FROM developer_orders WHERE invoice=?',event.contractId);
  if(!row||row.paid!==null)return {ignored:true};
  const now=s.now(), end=new Date(Math.max(now,status(s,row.owner).expires||0));
  const month=end.getUTCMonth();
  end.setUTCFullYear(end.getUTCFullYear()+1);
  if(end.getUTCMonth()!==month)end.setUTCDate(0);
  s.run('UPDATE developer_orders SET paid=?,expires=?,checkout=NULL WHERE invoice=?',now,end.getTime(),event.contractId);
  return {ok:true};
 });
}
// Verify only this purchase. Never register a device or return session credentials.
async function web(s,body,context){
 record(body,['accountId','password','email'],['checkOnly']);
 const owner=require('./errors.cjs').integer(body.accountId);
 if(!enabled()) fail('UNAVAILABLE',503);
 s.available();
 s.rate(context,'auth',owner);
 const account=s.account(owner);
 const valid=await s.passwords.verify(body.password,account);
 s.available();
 if(!valid || !account || s.account(owner)?.password_version!==account.password_version)
   fail('AUTH_FAILED',401);
 const plan=status(s,owner);
 if(plan.productLimit || body.checkOnly===true) return {expires:plan.expires};
 return checkout(s,owner,{email:body.email});
}
function grant(s,actor,body,context){
 if(actor!==1)fail('FORBIDDEN',403);
 record(body,['target']);
 const owner=require('./errors.cjs').integer(body.target);
 s.available();
 s.rate(context,'auth',actor);
 setup(s);
 return s.transaction(()=>{
  if(!s.account(owner))fail('NOT_FOUND',404);
  const previous=status(s,owner);
  if(previous.productLimit)return {owner,created:false,expires:previous.expires};
  const now=s.now(),end=new Date(now),month=end.getUTCMonth();
  end.setUTCFullYear(end.getUTCFullYear()+1);
  if(end.getUTCMonth()!==month)end.setUTCDate(0);
  s.run('INSERT INTO developer_grants(actor,owner,created,expires) VALUES(?,?,?,?)',actor,owner,now,end.getTime());
  return {owner,created:true,expires:end.getTime()};
 });
}
module.exports={grant,checkout,status,notify,web,enabled};
