'use strict';
// Enumerate explicitly: PowerShell does not expand shell wildcards like bash.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const desktop=path.resolve(__dirname,'../desktop');

function selectFiles(available, requested=[]){
 const files=(requested.length?requested:available).slice().sort();
 if(!files.length)throw Error('Mouse test files missing');
 if(new Set(files).size!==files.length||files.some(file=>!/^mouse-.*\.test\.cjs$/.test(file)||!available.includes(file)))throw Error('Unknown or repeated Mouse test file');
 return files;
}

function runTests({files,platform=process.platform,spawn=cp.spawnSync,now=()=>performance.now(),log=console.log}){
 const deadline=now()+300000,account='mouse-account-client.test.cjs';
 const isolated=platform==='win32'&&files.includes(account)?[account]:[];
 // The real Windows permissions fixture starts native PowerShell/C# helpers.
 // Run its complete file without competing test processes; keep every native
 // denial/restoration assertion and deadline, plus the shared five-minute cap.
 const batches=isolated.length?[{files:isolated,concurrency:1},{files:files.filter(file=>file!==account),concurrency:4}]:[{files,concurrency:4}];
 log('Mouse unit test files: '+files.length);
 for(const batch of batches){
  if(!batch.files.length)continue;
  const remaining=Math.floor(deadline-now());
  if(remaining<=0)throw Object.assign(Error('Mouse unit tests exhausted the shared 300000 ms budget'),{code:'ETIMEDOUT'});
  log('Mouse unit batch: '+batch.files.length+' files, concurrency '+batch.concurrency);
  const result=spawn(process.execPath,['--test','--test-timeout=90000','--test-concurrency='+batch.concurrency,...batch.files],{cwd:desktop,stdio:'inherit',env:process.env,timeout:remaining});
  if(result.error)throw result.error;
  if(result.status!==0)return result.status===null?1:result.status;
 }
 return 0;
}

if(require.main===module){
 const available=fs.readdirSync(desktop).filter(file=>/^mouse-.*\.test\.cjs$/.test(file));
 process.exit(runTests({files:selectFiles(available,process.argv.slice(2))}));
}
module.exports={selectFiles,runTests};
