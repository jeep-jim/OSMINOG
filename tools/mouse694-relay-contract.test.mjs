// Offline contract against the actual relay Worker. The OSMINOG copy imports
// a byte-for-byte frozen worker source fixture, never a rewritten test worker.
// All owners, conversations, device keys and queues below are synthetic.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID,webcrypto} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {existsSync,readFileSync,mkdirSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {dirname,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const workerURL=existsSync(new URL('./worker/index.js',import.meta.url))?new URL('./worker/index.js',import.meta.url):new URL('./fixtures/mouse694-relay-worker.mjs',import.meta.url);
const transportPath=process.env.MOUSE_NATIVE_TRANSPORT||fileURLToPath(new URL('../desktop/mouse-home-transport.cjs',import.meta.url));
const {seal,safePreview,replyLimits}=createRequire(import.meta.url)(transportPath);
const {subtle}=webcrypto;
const b64=bytes=>Buffer.from(bytes).toString('base64');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const meta={'openai/session':'synthetic-conversation-secret','openai/subject':'synthetic-subject-secret','openai/organization':'synthetic-organization-secret'};
const args={window:'w1',action:'click',target:'c1',value:''};
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));

async function fixture(t){
 const worker=(await import(workerURL.href+'?isolate='+randomUUID())).default;
 const sql=new DatabaseSync(':memory:');
 sql.exec('CREATE TABLE requests(id TEXT PRIMARY KEY,owner TEXT NOT NULL,request TEXT NOT NULL,expires INTEGER NOT NULL,answer TEXT)');
 const DB={prepare(query){const stmt=sql.prepare(query);return {bind(...values){return {first:()=>stmt.get(...values),run:()=>({meta:stmt.run(...values)})};}}},batch:statements=>statements.map(statement=>statement.run())};
 t.after(()=>sql.close());
 const send=(path,body,user='fixture-owner',extra={})=>worker.fetch(new Request('https://fixture.invalid/'+path,{method:'POST',headers:{'content-type':'application/json','x-mouse-home':'1',...(user?{'oai-authenticated-user-id':user}:{}),...extra},body:JSON.stringify(body)}),{DB});
 const call=async(name,options={})=>(await (await send('mcp',{jsonrpc:'2.0',id:'fixture-call',method:'tools/call',params:{name,arguments:options.args||{},_meta:options.meta||meta}},options.user)).json()).result;
 const status=options=>call('mouse_status',options);
 async function begin(name,options={}){
  const pending=call(name,options);
  for(let i=0;i<200&&!sql.prepare('SELECT count(*) AS n FROM requests').get().n;i++)await pause(5);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM requests').get().n,1);
  const response=await send('bridge/poll',{},options.user),job=(await response.json()).job;
  assert.equal(job.name,name);return {pending,job};
 }
 async function finish(start,payload,options={}){
  const envelope=options.native?await seal(start.job,payload):await encrypt(start.job,payload);
  const response=await send('bridge/reply',envelope,options.user);
  assert.equal(response.status,200);assert.equal((await response.json()).ok,true);
  const result=await start.pending;
  assert.equal(sql.prepare('SELECT count(*) AS n FROM requests').get().n,0);
  return result;
 }
 async function roundTrip(name,payload,options={}){return finish(await begin(name,options),payload,options);}
 return {worker,DB,sql,send,call,status,begin,finish,roundTrip};
}
async function encrypt(job,payload){
 const remote=await subtle.importKey('raw',Buffer.from(job.pub,'base64'),{name:'ECDH',namedCurve:'P-256'},false,[]);
 const keys=await subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveKey']);
 const key=await subtle.deriveKey({name:'ECDH',public:remote},keys.privateKey,{name:'AES-GCM',length:256},false,['encrypt']);
 const iv=webcrypto.getRandomValues(new Uint8Array(12));
 const data=await subtle.encrypt({name:'AES-GCM',iv,additionalData:Buffer.from(job.id)},key,Buffer.from(JSON.stringify(payload)));
 return {id:job.id,iv:b64(iv),data:b64(data),pub:b64(await subtle.exportKey('raw',keys.publicKey))};
}
function chunk(name,data){
 const out=Buffer.alloc(data.length+12);out.writeUInt32BE(data.length);out.write(name,4);data.copy(out,8);
 let crc=0xffffffff;
 for(const byte of out.subarray(4,-4)){crc^=byte;for(let bit=0;bit<8;bit++)crc=crc&1?0xedb88320^(crc>>>1):crc>>>1;}
 out.writeUInt32BE((crc^0xffffffff)>>>0,out.length-4);return out;
}
function png(width=2,height=2,extra=[]){
 const header=Buffer.alloc(13);header.writeUInt32BE(width);header.writeUInt32BE(height,4);header[8]=8;header[9]=6;
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),...extra,
  chunk('IDAT',deflateSync(Buffer.alloc((width*4+1)*height))),chunk('IEND',Buffer.alloc(0))]);
}
const preview=bytes=>({mimeType:'image/png',data:b64(bytes)});

test('diagnostics need a successful native result, not presence, pairing, queue or failure',async t=>{
 const f=await fixture(t);
 const unknown=await f.status();assert.equal(unknown.structuredContent.comparison,'unknown');
 assert.equal(unknown.structuredContent.conversationIdentifierPresent,true);
 assert.equal(f.sql.prepare('SELECT count(*) AS n FROM requests').get().n,0);
 await f.roundTrip('connect_mouse',{text:'Synthetic pairing code',failed:false});
 assert.equal((await f.status()).structuredContent.comparison,'unknown');
 const pending=await f.begin('list_windows');
 assert.equal((await f.status()).structuredContent.comparison,'unknown');
 await f.finish(pending,{text:'Access not confirmed',failed:true});
 assert.equal((await f.status()).structuredContent.comparison,'unknown');
 const invalid=await f.begin('list_windows');
 await f.send('bridge/reply',{id:invalid.job.id,iv:'A'.repeat(16),pub:'A'.repeat(88),data:'bad'});
 assert.equal((await invalid.pending).isError,true);
 assert.equal((await f.status()).structuredContent.comparison,'unknown');
 await f.roundTrip('list_windows',{text:'w1 · Synthetic permitted window',failed:false});
 const established=await f.status();assert.equal(established.structuredContent.comparison,'same');
 for(const value of Object.values(established.structuredContent.context))assert.deepEqual(value,{present:true,type:'string',comparison:'same'});
 const stored=f.sql.prepare('SELECT * FROM requests').all();assert.deepEqual(stored,[]);
 for(const secret of Object.values(meta))assert.ok(!JSON.stringify(established).includes(secret));
 assert.equal((await f.status({user:'different-owner'})).structuredContent.comparison,'unknown');
 assert.equal((await f.status({user:null})).isError,true);
});

test('long multiline type reaches the native queue unchanged and returns its exact encrypted receipt',async t=>{
 const f=await fixture(t),value=('Я\n\t😀'.repeat(4000)).slice(0,20000);
 const start=await f.begin('act_on_window',{args:{...args,action:'type',value}});
 assert.equal(start.job.args.value,value);assert.equal(start.job.args.value.length,20000);
 const result=await f.finish(start,{text:'Native verified the chosen composer',failed:false},{native:true});
 assert.equal(result.isError,false);assert.match(result.content[0].text,/Native verified/);
});

test('long text never relaxes non-type operations, control characters, credentials or action handles',async t=>{
 const f=await fixture(t);
 for(const change of [
  {action:'type',value:'x'.repeat(20001)}, {action:'type',value:'a\u0000b'},
  {action:'type',value:'a\u202eb'}, {action:'type',value:'password=synthetic-secret'},
  {action:'type',target:'arbitrary',value:'hello'}, {action:'click',value:'hello'},
  {action:'navigate',target:'',value:'https://example.org/\nother'},
  {action:'navigate',target:'',value:'https://example.org/'+'x'.repeat(800)},
  {action:'scroll',target:'',value:'down\n'}
 ]){
  const result=await f.call('act_on_window',{args:{...args,...change}});
  assert.equal(result.isError,true);
  assert.equal(f.sql.prepare('SELECT count(*) AS n FROM requests').get().n,0);
 }
});

test('diagnostic equality follows the unchanged exact binding components and never grants another context',async t=>{
 const f=await fixture(t);
 const initial=await f.begin('list_windows');
 const owner=b64(await subtle.digest('SHA-256',Buffer.from(JSON.stringify(['owner','fixture-owner']))));
 const exact=b64(await subtle.digest('SHA-256',Buffer.from(JSON.stringify([owner,meta['openai/subject'],meta['openai/organization'],meta['openai/session']]))));
 assert.equal(initial.job.binding,exact);
 await f.finish(initial,{text:'A real native success',failed:false});
 for(const [field,label] of [['openai/session','conversation'],['openai/subject','subject'],['openai/organization','organization']]){
  const changed={...meta,[field]:'different-'+field},s=(await f.status({meta:changed})).structuredContent;
  assert.equal(s.comparison,'different');assert.equal(s.context[label].comparison,'different');
  for(const [name,value] of Object.entries(s.context))if(name!==label)assert.equal(value.comparison,'same');
 }
 const absent={...meta};delete absent['openai/organization'];
 assert.deepEqual((await f.status({meta:absent})).structuredContent.context.organization,{present:false,type:'absent',comparison:'different'});
 const hints={...meta,'openai/userAgent':'Voice-like fixture','openai/locale':'ru-RU'};
 assert.equal((await f.status({meta:hints})).structuredContent.comparison,'same');
 const pending=await f.begin('list_windows',{meta:absent});assert.notEqual(pending.job.binding,exact);
 await f.finish(pending,{text:'This context has no grant',failed:true});
 assert.equal((await f.status()).structuredContent.comparison,'same');
 assert.equal((await f.status({meta:absent})).structuredContent.comparison,'different');
});

test('diagnostic TTL is not prolonged by status or failed requests and a new isolate has no baseline',async t=>{
 let now=Date.now();t.mock.method(Date,'now',()=>now);
 const f=await fixture(t);await f.roundTrip('list_windows',{text:'success',failed:false});
 now+=9*60*1000;assert.equal((await f.status()).structuredContent.comparison,'same');
 await f.roundTrip('read_window',{text:'denied',failed:true},{args:{window:'w1'}});
 now+=60*1000+1;assert.equal((await f.status()).structuredContent.comparison,'unknown');
 await f.roundTrip('list_windows',{text:'success again',failed:false});
 const restarted=await fixture(t);assert.equal((await restarted.status()).structuredContent.comparison,'unknown');
});

test('diagnostic memory is limited to 32 authenticated owners and status does not retain entries',async t=>{
 const f=await fixture(t);
 for(let i=0;i<32;i++)await f.roundTrip('list_windows',{text:'synthetic success',failed:false},{user:'owner-'+i});
 assert.equal((await f.status({user:'owner-0'})).structuredContent.comparison,'same');
 await f.roundTrip('list_windows',{text:'synthetic success',failed:false},{user:'owner-32'});
 assert.equal((await f.status({user:'owner-0'})).structuredContent.comparison,'unknown');
 assert.equal((await f.status({user:'owner-1'})).structuredContent.comparison,'same');
 assert.equal((await f.status({user:'owner-32'})).structuredContent.comparison,'same');
});

test('native preview passes actual AEAD transport and actual worker into a byte-identical MCP image',async t=>{
 const f=await fixture(t),input=process.env.MOUSE_NATIVE_ROOM_PREVIEW;
 const bytes=input?readFileSync(resolve(input)):png();
 assert.ok(safePreview(preview(bytes)),'Native PNG must satisfy the same production preview contract');
 const start=await f.begin('act_on_window',{args});
 const envelope=await seal(start.job,{text:'Synthetic permitted room capture',failed:false,preview:preview(bytes),eligible:()=>true,
  localOnly:'never sent',fullPNG:Buffer.from('never sent')});
 assert.ok(envelope.data.length<=replyLimits.cipher);
 assert.ok(Buffer.byteLength(JSON.stringify(envelope))<=replyLimits.http);
 assert.equal((await (await f.send('bridge/reply',envelope,'other-owner')).json()).ok,false);
 assert.equal((await (await f.send('bridge/reply',envelope)).json()).ok,true);
 const result=await start.pending;
 assert.equal(result.isError,false);assert.equal(result.content.length,2);
 assert.deepEqual(result.content[0],{type:'text',text:'Synthetic permitted room capture'});
 assert.deepEqual(result.content[1],{type:'image',mimeType:'image/png',data:b64(bytes)});
 assert.deepEqual(Buffer.from(result.content[1].data,'base64'),bytes);
 assert.equal(f.sql.prepare('SELECT count(*) AS n FROM requests').get().n,0);
 assert.equal((await f.status()).structuredContent.comparison,'same');
 if(process.env.MOUSE_RELAY_RECEIPT){
  const target=resolve(process.env.MOUSE_RELAY_RECEIPT);mkdirSync(dirname(target),{recursive:true});
  const workerBytes=readFileSync(workerURL),transportBytes=readFileSync(transportPath);
  const receipt={schema:1,passed:true,nativeInput:!!input,
   preview:{size:bytes.length,width:bytes.readUInt32BE(16),height:bytes.readUInt32BE(20),sha256:digest(bytes)},
   worker:{size:workerBytes.length,sha256:digest(workerBytes)},transport:{size:transportBytes.length,sha256:digest(transportBytes)},
   execution:{platform:process.platform,arch:process.arch,node:process.version,runId:process.env.GITHUB_RUN_ID||null,
    runAttempt:process.env.GITHUB_RUN_ATTEMPT||null,sha:process.env.GITHUB_SHA||null},limits:replyLimits,
   actualNativeSeal:true,actualWorkerFetch:true,encrypted:true,imageResultBytesEqual:true,crossOwnerReplyDenied:true,queueCleared:true,
   physicalUserDeviceVerified:false};
  writeFileSync(target,JSON.stringify(receipt,null,2)+'\n',{mode:0o600});
 }
});

test('worker rejects malformed or unauthorized previews without establishing diagnostic success',async t=>{
 const f=await fixture(t),bytes=png(),valid=preview(bytes),crc=Buffer.from(bytes);crc[crc.length-1]^=1;
 const malformed=[{...valid,mimeType:'image/svg+xml'},{...valid,url:'https://fixture.invalid/private'},
  {...valid,data:'data:image/png;base64,'+valid.data},{...valid,data:valid.data+'\n'},preview(crc),
  preview(Buffer.concat([bytes,Buffer.from('extra')])),preview(png(1025,1)),preview(Buffer.alloc(replyLimits.preview+1)),
  preview(png(1,1,[chunk('tEXt',Buffer.from('private'))])),preview(png(1,1,[chunk('acTL',Buffer.alloc(8))]))];
 for(const image of malformed){
  const result=await f.roundTrip('act_on_window',{text:'untrusted failed preview',failed:false,preview:image},{args});
  assert.equal(result.isError,true);assert.ok(result.content.every(value=>value.type==='text'));
  assert.equal((await f.status()).structuredContent.comparison,'unknown');
 }
 for(const [name,arguments_,failed] of [['read_window',{window:'w1'},false],['window_controls',{window:'w1'},false],['act_on_window',args,true],['act_on_window',{...args,action:'scroll',target:'',value:'down'},false]]){
  const result=await f.roundTrip(name,{text:'invalid image result',failed,preview:valid},{args:arguments_});
  assert.equal(result.isError,true);assert.ok(result.content.every(value=>value.type==='text'));
 }
 const long=await f.roundTrip('act_on_window',{text:'x'.repeat(replyLimits.text+1),failed:false,preview:valid},{args});
 assert.equal(long.isError,true);
 assert.equal((await f.status()).structuredContent.comparison,'unknown');
});

test('wire body limits apply before parsing to chunked and declared lengths; plaintext stays compatible',async t=>{
 const f=await fixture(t);
 assert.equal((await f.send('bridge/reply',{id:'a'.repeat(36),iv:'a'.repeat(16),pub:'a'.repeat(88),data:'A'.repeat(replyLimits.cipher+4)})).status,400);
 assert.equal((await f.send('bridge/reply',{data:'A'.repeat(replyLimits.http)})).status,413);
 assert.equal((await f.send('mcp',{x:'я'.repeat(70001)})).status,413);
 assert.equal((await f.send('mcp',{},'fixture-owner',{'content-length':'140001'})).status,413);
 const stream=new ReadableStream({start(controller){controller.enqueue(new Uint8Array(100000));controller.enqueue(new Uint8Array(40001));controller.close();}});
 const chunked=await f.worker.fetch(new Request('https://fixture.invalid/mcp',{method:'POST',headers:{'content-type':'application/json'},body:stream,duplex:'half'}),{DB:f.DB});
 assert.equal(chunked.status,413);
 const old=await f.roundTrip('read_window',{text:'Old text-only result',failed:false},{args:{window:'w1'}});
 assert.deepEqual(old,{content:[{type:'text',text:'Old text-only result'}],isError:false});
 const consent=await f.roundTrip('window_controls',{text:'controls',failed:false,sessionConsent:true},{args:{window:'w1'}});
 assert.equal(consent.content[0].text,'[Mouse w1 consent=session]\ncontrols');
 const status=await f.status({meta:{'openai/session':''}});assert.equal(status.structuredContent.conversationIdentifierPresent,false);
});
