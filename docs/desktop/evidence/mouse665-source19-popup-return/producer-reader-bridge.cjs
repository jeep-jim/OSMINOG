'use strict';
// Portable control only. Real helper methods execute against the explicit
// EventEmitter/native fixture already used by the focused tests. No OS input.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{createRequire,Module}=require('node:module');
const root=path.resolve(process.argv[2]),output=path.resolve(process.argv[3]);
const testPath=path.join(root,'desktop/mouse-extensions-ui.test.cjs'),realRequire=createRequire(testPath);
const source=fs.readFileSync(testPath,'utf8'),noop=()=>{};noop.test=noop;
const context={require:name=>name==='node:test'?{test:noop}:realRequire(name),module:{exports:{}},__dirname:path.dirname(testPath),
 process,structuredClone,setTimeout,clearTimeout,setImmediate,queueMicrotask,Buffer,URL};
vm.runInNewContext(source+'\nglobalThis.controlHost=popupActivationHost;',context,{filename:testPath});
async function run(){
 const control=process.argv[4]||'good';
 if(!['good','old-native-order','fixed-native-order'].includes(control))throw Error('Unknown bounded control');
 const host=context.controlHost(control==='good'?'normal':'moved-native-window'),{ctx}=host;
 const open={selector:'.mouse-extension-pin[data-id="'+host.google.id+'"]',source:'CGEvent',action:'click',pid:process.pid,webContentsId:ctx.win.webContents.id,
  point:{x:111,y:694},at:ctx.now()-10,observedAt:ctx.now()-5,posted:true,events:[{type:'click',trusted:true,matches:true}]};
 host.ledger.push(open);host.google.popup.openInput=open;host.google.popup.bounds=ctx.popup.getBounds();
 let helper=realRequire('./mouse-665-extensions-smoke.cjs').fixtures;
 if(control==='old-native-order'){
  const file=path.join(root,'desktop/mouse-665-extensions-smoke.cjs');let code=fs.readFileSync(file,'utf8');
  const delayed='  record.targetAtPointer=await bounded(()=>js(\'(\'+popupReturnHandleReadback.toString()+\')()\'));assert.deepEqual(record.targetAtPointer,record.target);';
  const fresh='  record.atPointer=state();nativeOwner(record.atPointer);';
  if(code.split(delayed).length!==2||code.split(fresh).length!==2)throw Error('Exact controlled geometry insertion differs');
  code=code.replace(delayed,'  record.atPointer=state();\n'+delayed).replace(fresh,'  nativeOwner(record.atPointer);');
  const altered=new Module(file,module);altered.filename=file;altered.paths=Module._nodeModulePaths(path.dirname(file));altered._compile(code,file);helper=altered.exports.fixtures;
 }
 if(control!=='good'){
  let failure;try{await helper.returnFromOwnedGooglePopup(ctx);}catch(error){failure={name:error.name,message:error.message};}
  const clickCount=host.posts.filter(row=>row.kind==='click').length,expectedClicks=control==='old-native-order'?1:0;
  if(!failure||clickCount!==expectedClicks)throw Error('Controlled stale geometry result differs');
  fs.writeFileSync(output,JSON.stringify({schema:1,portableFixtureOnly:true,nativeExecuted:false,control,
   failure,clickCount,expectedClicks,activation:host.google.popup.activation,posts:host.posts},null,2)+'\n');return;
 }
 host.google.popup.closeInput=await helper.returnFromOwnedGooglePopup(ctx);
 fs.writeFileSync(output,JSON.stringify({schema:1,portableFixtureOnly:true,nativeExecuted:false,
  popup:host.google.popup,parent:{pid:process.pid,source:ctx.source,nativeInputs:host.ledger},posts:host.posts},null,2)+'\n');
}
run().catch(error=>{process.stderr.write(error.stack+'\n');process.exitCode=1;});
