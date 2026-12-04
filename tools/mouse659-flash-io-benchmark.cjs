'use strict';
// Opt-in diagnostic: real native file I/O and unchanged v1 transport over an
// owned in-process channel. It is not an installed-app, RTC or device benchmark.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const {AsyncLocalStorage}=require('node:async_hooks');
const {performance}=require('node:perf_hooks');
const T=require('../desktop/mouse/flash/transfer.js');
const {FlashFiles}=require('../desktop/mouse-flash-files.cjs');
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const id=n=>n.toString(16).padStart(32,'0');
const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
const rounded=value=>Math.round(value*1000)/1000;
function deferred(){let resolve,reject;const promise=new Promise((done,fail)=>{resolve=done;reject=fail;});promise.catch(()=>{});return{promise,resolve,reject};}
function summarize(samples){const values=samples.map(sample=>sample.ms).sort((a,b)=>a-b);return{calls:values.length,totalMs:rounded(values.reduce((a,b)=>a+b,0)),medianMs:rounded(median(values)),p95Ms:rounded(values[Math.min(values.length-1,Math.ceil(values.length*.95)-1)]),bytes:samples.reduce((sum,sample)=>sum+(sample.bytes||0),0)};}
class OwnedChannel extends EventTarget{
  constructor(){super();Object.assign(this,{readyState:'open',ordered:true,maxRetransmits:null,maxPacketLifeTime:null,bufferedAmount:0,bufferedAmountLowThreshold:T.constants.LOW_WATER,maxBuffered:0,binaryBytes:0,binaryFrames:0,controlMessages:0,observe:()=>{}});}
  send(input){
    assert.equal(this.readyState,'open');const data=typeof input==='string'?input:new Uint8Array(input).slice().buffer;
    const length=typeof data==='string'?Buffer.byteLength(data):data.byteLength;
    if(typeof data==='string')this.controlMessages++;else{this.binaryFrames++;this.binaryBytes+=length;}
    this.bufferedAmount+=length;this.maxBuffered=Math.max(this.maxBuffered,this.bufferedAmount);this.observe();
    queueMicrotask(()=>{const before=this.bufferedAmount;this.bufferedAmount-=length;
      if(before>this.bufferedAmountLowThreshold&&this.bufferedAmount<=this.bufferedAmountLowThreshold)this.dispatchEvent(new Event('bufferedamountlow'));
      if(this.peer.readyState==='open')this.peer.dispatchEvent(new MessageEvent('message',{data}));this.observe();
    });
  }
  close(){if(this.readyState==='closed')return;this.readyState='closed';this.dispatchEvent(new Event('close'));if(this.peer.readyState!=='closed')this.peer.close();}
}
async function sample(name,{files,size}){
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'mouse659-owned-io-')),stores=[],scope=new AsyncLocalStorage(),metrics=new Map(),syncs=new Map();
  const sourceDirectory=path.join(root,'generated'),destination=path.join(root,'received');let host,join,channel,folder,originalOpen;
  const record=(collection,key,ms,bytes=0)=>{const values=collection.get(key)||[];values.push({ms,bytes});collection.set(key,values);};
  const measured=async(key,work,bytes=0)=>scope.run(key,async()=>{const started=performance.now();try{return await work();}finally{record(metrics,key,performance.now()-started,bytes);}});
  try{
    await fs.mkdir(sourceDirectory);await fs.mkdir(destination);const selected=[],expected=new Map();
    for(let index=0;index<files;index++){
      const filename=String(index).padStart(3,'0')+'.bin',data=Buffer.alloc(size);
      for(let i=0;i<data.length;i++)data[i]=(i*131+(i>>>8)+index*17)&255;
      const absolute=path.join(sourceDirectory,filename);await fs.writeFile(absolute,data);selected.push(absolute);expected.set(filename,sha(data));
    }
    const sender=await new FlashFiles({stateDirectory:path.join(root,'sender-state')}).initialize(),receiver=await new FlashFiles({stateDirectory:path.join(root,'receiver-state'),downloadHistory:true}).initialize();stores.push(sender,receiver);
    // Count real sync calls in these actual native methods; never replace them.
    originalOpen=fs.open;fs.open=async(...args)=>{const handle=await originalOpen(...args),sync=handle.sync.bind(handle);handle.sync=async(...syncArgs)=>{const key=scope.getStore(),started=performance.now();try{return await sync(...syncArgs);}finally{if(key)record(syncs,key,performance.now()-started);}};return handle;};
    const source=await measured('source.prepare',()=>sender.prepareSource(selected));
    const manifestReady=deferred(),hostDone=deferred(),joinDone=deferred();const a=new OwnedChannel(),b=new OwnedChannel();a.peer=b;b.peer=a;channel=a;
    const phaseTimes={};let maxPendingBlocks=0,maxPendingFiles=0,maxIncomingBytes=0;
    const observe=()=>{maxPendingBlocks=Math.max(maxPendingBlocks,host?.pending.size||0);maxPendingFiles=Math.max(maxPendingFiles,host?.fileWaits.size||0);maxIncomingBytes=Math.max(maxIncomingBytes,join?.queuedBytes||0);};a.observe=observe;b.observe=observe;
    const methods={'bind-peer':'bindPeer','read-block':'readBlock','source-hash':'sourceHash','write-block':'writeBlock','complete-file':'completeFile','finish':'finish','pause':'pause'};
    const hostCall=(action,args)=>measured('source.'+action,()=>sender[methods[action]](args),action==='read-block'?args.length:0);
    const joinCall=(action,args)=>measured('receiver.'+action,async()=>{
      if(action==='choose-destination'){const result=await receiver.prepareReceive({...args,destination});folder=path.join(destination,result.folderName);return result;}
      return receiver[methods[action]](args);
    },action==='write-block'?args.data.byteLength:0);
    const onEvent=(role,event)=>{
      observe();if(event.type==='phase')phaseTimes[role+'.'+event.phase]??=performance.now();
      if(role==='receiver'&&event.type==='manifest')manifestReady.resolve();
      if(event.type==='complete')(role==='source'?hostDone:joinDone).resolve();
      if(event.type==='error'||event.type==='paused'){const error=Error('Owned fixture transfer did not finish: '+event.phase);manifestReady.reject(error);hostDone.reject(error);joinDone.reject(error);}
    };
    host=new T.Transfer({role:'host',channel:a,callNative:hostCall,source,peerDeviceId:id(90),manifestHash:source.manifestHash,onEvent:event=>onEvent('source',event)});
    join=new T.Transfer({role:'join',channel:b,callNative:joinCall,peerDeviceId:id(80),manifestHash:source.manifestHash,onEvent:event=>onEvent('receiver',event)});
    const transferStarted=performance.now(),timeout=deferred(),timer=setTimeout(()=>timeout.reject(Error('Owned I/O fixture timed out')),60000);
    try{
      await Promise.race([(async()=>{await host.approveHost();await manifestReady.promise;await join.approveReceiver();await Promise.all([hostDone.promise,joinDone.promise]);})(),timeout.promise]);
    }finally{clearTimeout(timer);}
    const transferMs=performance.now()-transferStarted;
    assert.ok(host.finished&&join.finished);assert.ok(maxPendingBlocks<=T.constants.MAX_PENDING);assert.ok(maxPendingFiles<=T.constants.MAX_PENDING_FILES);
    assert.ok(maxIncomingBytes<=T.constants.MAX_PENDING*T.constants.BLOCK_BYTES+8*T.constants.CONTROL_BYTES);
    for(const [filename,hash]of expected)assert.equal(sha(await fs.readFile(path.join(folder,filename))),hash);
    assert.deepEqual(await sender.listResumable(),{send:[],receive:[]});assert.deepEqual(await receiver.listResumable(),{send:[],receive:[]});
    assert.equal((await receiver.listCompleted()).length,1);
    const operations=Object.fromEntries([...metrics].map(([key,value])=>[key,summarize(value)])),durableSyncs=Object.fromEntries([...syncs].map(([key,value])=>[key,summarize(value)]));
    return{name,files,bytes:files*size,transferMs:rounded(transferMs),senderPayloadAndFileFinalizationMs:rounded(phaseTimes['source.finishing']-phaseTimes['source.sending']),finalReceiptMs:rounded(phaseTimes['source.complete']-phaseTimes['source.finishing']),operations,durableSyncs,
      bounds:{maxPendingBlocks,maxPendingFiles,maxIncomingBytes,maxChannelBufferedBytes:a.maxBuffered,binaryBytes:a.binaryBytes,binaryFrames:a.binaryFrames,controlMessages:a.controlMessages+b.controlMessages},
      verification:{allPublishedHashesMatch:true,receiptDurable:true,noResumableAfterFinish:true}};
  }finally{
    await Promise.allSettled([host?.pause(),join?.pause()]);channel?.close();await Promise.allSettled(stores.map(store=>store.close()));if(originalOpen)fs.open=originalOpen;scope.disable();await fs.rm(root,{recursive:true,force:true});
  }
}
async function run(){
  const samples=[];for(let iteration=0;iteration<3;iteration++)for(const [name,spec]of [['large',{files:1,size:16*1048576+37}],['small',{files:64,size:4096}]])samples.push({iteration,...await sample(name,spec)});
  const summaries=Object.fromEntries(['large','small'].map(name=>{const items=samples.filter(item=>item.name===name),keys=Object.keys(items[0].operations);return[name,{files:items[0].files,bytes:items[0].bytes,medianTransferMs:rounded(median(items.map(item=>item.transferMs))),medianOperationTotalMs:Object.fromEntries(keys.map(key=>[key,rounded(median(items.map(item=>item.operations[key]?.totalMs||0)))]))}];}));
  const report={schema:'mouse659-flash-io-benchmark-v1',fixtureOnly:true,installedAppVerified:false,rtcVerified:false,androidVerified:false,physicalMacVerified:false,
    scope:'Generated files, actual FlashFiles durable I/O, unchanged v1 framing over an owned in-process channel; wall times include host filesystem caching and instrumentation. No Wi-Fi, WAN, Android SAF, UI or installed-app claim.',
    environment:{platform:process.platform,architecture:process.arch,node:process.version},sourceHashes:{nativeFiles:sha(await fs.readFile(path.join(__dirname,'../desktop/mouse-flash-files.cjs'))),transport:sha(await fs.readFile(path.join(__dirname,'../desktop/mouse/flash/transfer.js')))},
    constants:Object.fromEntries(['BLOCK_BYTES','FRAME_BYTES','HEADER_BYTES','MAX_PENDING','MAX_PENDING_FILES','HIGH_WATER','LOW_WATER'].map(key=>[key,T.constants[key]])),summaries,samples};
  if(process.env.MOUSE_FLASH_IO_OUTPUT){assert.ok(path.isAbsolute(process.env.MOUSE_FLASH_IO_OUTPUT));await fs.mkdir(path.dirname(process.env.MOUSE_FLASH_IO_OUTPUT),{recursive:true});await fs.writeFile(process.env.MOUSE_FLASH_IO_OUTPUT,JSON.stringify(report,null,2)+'\n');}
  process.stdout.write(JSON.stringify(report,null,2)+'\n');return report;
}
if(require.main===module)run().catch(error=>{process.stderr.write(error.stack+'\n');process.exitCode=1;});
module.exports={run};
