'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http');
const {runAgent,parse}=require('./agent.cjs');
const {localModel}=require('./loopback.cjs');
const {worker}=require('./compute.cjs');
const {recommend}=require('./model-selection.cjs');
const {generateKeyPairSync,sign}=require('node:crypto');
const tool=(name,args)=>JSON.stringify({kind:'tool',name,args});
const answer=text=>JSON.stringify({kind:'answer',text});
const ok=(text='ok',preview)=>({failed:false,text,...(preview?{preview}:{})});
const bad={failed:true,text:'unknown'};
const mock=(answers,calls=[],replies={})=>({model:{complete:async(messages)=>{calls.push(['model',messages.at(-1)]);return answers.shift();}},invoke:async(name,args)=>{calls.push([name,args]);return replies[name]||ok();},valid:()=>true,task:'Open the requested window'});
test('visual-first sends picture before the first model response and never claims absent vision',async()=>{
 const calls=[],m=mock([answer('Seen')],calls,{visual_context:ok('frame',{mimeType:'image/png',data:'YWJjZA=='})});
 assert.equal((await runAgent({...m,vision:true,visualTask:true})).status,'answered');
 assert.equal(calls[0][0],'visual_context');
 assert.equal(calls[1][1].content[1].image_url.url,'data:image/png;base64,YWJjZA==');
 assert.equal((await runAgent({...m,vision:false,visualTask:true})).status,'unavailable');
 assert.equal((await runAgent({...mock([],[],{visual_context:bad}),vision:true,visualTask:true})).status,'unavailable');
});
test('click obtains controls; reading the same window is mandatory after action',async()=>{
 const calls=[],m=mock([tool('act_on_window',{window:'w1',action:'click',target:'c1'}),tool('window_controls',{window:'w1'}),tool('act_on_window',{window:'w1',action:'click',target:'c1'}),answer('Observed result')],calls);
 assert.equal((await runAgent(m)).status,'observed');
 assert.deepEqual(calls.filter(x=>x[0]!=='model').map(x=>x[0]),['window_controls','act_on_window','read_window']);
});
test('uncertain send never retried; an answer alone is not confirmation',async()=>{
 const calls=[],actions=[tool('window_controls',{window:'w1'}),tool('act_on_window',{window:'w1',action:'click',target:'c1'}),answer('Sent')];
 assert.equal((await runAgent(mock([...actions],calls,{act_on_window:bad}))).status,'unverified');
 assert.equal(calls.filter(x=>x[0]==='act_on_window').length,1);
 assert.equal((await runAgent(mock([...actions],[],{read_window:bad}))).status,'unverified');
 assert.equal((await runAgent(mock([...actions.slice(0,2),tool('read_window',{window:'w2'}),answer('Sent')],[],{read_window:bad}))).status,'unverified');
});
test('revocation during model step blocks action; arbitrary tools and expanded arguments rejected',async()=>{
 const m=mock([]);let allowed=true;
 m.valid=()=>allowed;m.model.complete=async()=>{allowed=false;return tool('list_windows',{});};m.invoke=()=>assert.fail('invoked after revoke');
 await assert.rejects(runAgent(m),/stopped/);
 assert.throws(()=>parse(tool('connect_mouse',{})));
 assert.throws(()=>parse(tool('exec',{command:'ls'})));
 assert.deepEqual(parse(JSON.stringify({kind:'read_window',args:{window:'w1'}})),{kind:'tool',name:'read_window',args:{window:'w1'}});
 assert.throws(()=>parse(tool('window_controls',{window:'w1',scope:'home'})));
 assert.throws(()=>parse(tool('act_on_window',{window:'w1',action:'eval'})));
});
test('real loopback HTTP request is authenticated; redirect refused',async t=>{
 let count=0,redirect=false;
 const server=http.createServer((req,res)=>{
  count++;assert.equal(req.url,'/v1/chat/completions');assert.equal(req.headers.authorization,'Bearer '+'x'.repeat(32));
  req.resume();req.on('end',()=>{if(redirect){res.writeHead(302,{Location:'https://example.com'}).end();return;}
   res.end(JSON.stringify({choices:[{message:{content:answer('local')}}]}));});
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>server.close());
 const m=localModel({port:server.address().port,model:'fixture',apiKey:'x'.repeat(32)});
 assert.equal(await m.complete([{role:'user',content:'fixture'}]),answer('local'));
 redirect=true;await assert.rejects(m.complete([]),/unavailable/);assert.equal(count,2);
});
test('worker explicit opt-in, signed public text only, no reward mint, no duplicate',async()=>{
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 let enabled=false,ac=true,calls=0;
 const w=worker({brokerKey:publicKey.export({format:'pem',type:'spki'}),deviceId:'fixture',
  conditions:()=>({onAC:ac,idle:true,withinResourceBudget:true}),consent:()=>({enabled,termsAccepted:true}),
  model:{complete:async(messages)=>{calls++;assert.equal(messages[1].content,'public question');return 'result';}}});
 const job={id:'public-job-000001',kind:'public-text',deviceId:'fixture',expiresAt:Date.now()+60000,publicText:'public question'};
 const envelope=j=>{const payload=JSON.stringify(j);return {payload,signature:sign(null,Buffer.from(payload),privateKey).toString('base64')};};
 await assert.rejects(w.execute(envelope(job)),/disabled/);enabled=true;ac=false;
 await assert.rejects(w.execute(envelope(job)),/disabled/);ac=true;
 await assert.rejects(w.execute({...envelope(job),payload:JSON.stringify({...job,publicText:'changed'})}),/Untrusted/);
 await assert.rejects(w.execute(envelope({...job,kind:'screen'})),/eligible/);
 const r=await w.execute(envelope(job));assert.equal(r.result,'result');assert.equal('cheese' in r,false);assert.equal(calls,1);
 await assert.rejects(w.execute(envelope(job)),/eligible/);
});
test('worker stop aborts a pending computation',async()=>{
 const {privateKey,publicKey}=generateKeyPairSync('ed25519');
 const w=worker({brokerKey:publicKey.export({format:'pem',type:'spki'}),deviceId:'fixture',
 conditions:()=>({onAC:true,idle:true,withinResourceBudget:true}),consent:()=>({enabled:true,termsAccepted:true}),
 model:{complete:async(_,opts)=>new Promise((resolve,reject)=>opts.signal.addEventListener('abort',()=>reject(Error('aborted')),{once:true}))}});
 const payload=JSON.stringify({id:'public-job-000002',kind:'public-text',deviceId:'fixture',expiresAt:Date.now()+60000,publicText:'public'});
 const pending=w.execute({payload,signature:sign(null,Buffer.from(payload),privateKey).toString('base64')});
 w.stop();await assert.rejects(pending,/aborted/);
});
test('recommendation excludes unvalidated, incompatible and oversized models',()=>{
 const good={id:'tested',validated:true,licenseApproved:true,platforms:['darwin-arm64'],backends:['metal'],capabilities:['vision'],
  peakMemoryBytes:10,downloadBytes:20,sha256:'a'.repeat(64)};
 const hardware={platform:'darwin',arch:'arm64',backend:'metal',availableMemoryBytes:12,freeDiskBytes:22};
 assert.deepEqual(recommend([good,{...good,id:'big',peakMemoryBytes:13},{...good,id:'unknown',validated:false},{...good,id:'cpu',backends:['cpu']}],hardware,['vision']).map(p=>p.id),['tested']);
 assert.deepEqual(recommend([good],hardware,['audio']),[]);
});

test('a whole-room picture does not authorize a coordinate in an unrelated window',async()=>{
 const calls=[],m=mock([tool('act_on_window',{window:'w2',action:'type',target:'v1',value:'{}'}),answer('Not executed')],calls,{visual_context:ok('image',{mimeType:'image/png',data:'YWJjZA=='})});
 await runAgent({...m,vision:true,visualTask:true});assert.equal(calls.some(r=>r[0]==='act_on_window'),false);
});

test('real observation is automatic after an acknowledged action; failed observation blocks repetition',async()=>{
 const actions=[tool('window_controls',{window:'w1'}),tool('act_on_window',{window:'w1',action:'click',target:'c1'}),answer('Observed')],calls=[];
 const r=await runAgent(mock([...actions],calls));assert.equal(r.status,'observed');
 assert.deepEqual(calls.filter(x=>x[0]!=='model').map(x=>x[0]),['window_controls','act_on_window','read_window']);
 const badCalls=[];assert.equal((await runAgent(mock([...actions],badCalls,{read_window:bad}))).status,'unverified');assert.equal(badCalls.filter(x=>x[0]==='act_on_window').length,1);
});
