'use strict';
const path=require('node:path'),{spawn}=require('node:child_process');
const {active}=require('./mouse-connector-runtime.cjs');
(async()=>{
 const runtime=await active();
 if(runtime){const child=spawn(path.join(runtime.dir,'mouse-connector'),process.argv.slice(2),{stdio:'inherit'});child.once('error',()=>{process.exitCode=1;});child.once('exit',(code,signal)=>{process.exitCode=code??1;});for(const sig of ['SIGTERM','SIGINT'])process.once(sig,()=>child.kill(sig));}
 else{
  const args=process.argv.slice(2);if(args.length===1&&args[0]==='--version')return process.stdout.write('Mouse Connector 0.1.0\n');
  const {serve}=require('./mouse-local-stdio.cjs');if(!args.length||args.length===1&&args[0]==='--auto')serve({input:process.stdin,output:process.stdout});else if(args.length===2&&args[0]==='--descriptor')serve({input:process.stdin,output:process.stdout,descriptor:args[1]});else process.exitCode=2;
 }
})().catch(()=>{process.exitCode=1;});
