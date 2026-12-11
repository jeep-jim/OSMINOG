'use strict';
// External observation of the installed app. This driver never registers an
// icon itself and never writes to the application or any user profile.
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),cp=require('node:child_process'),{promisify}=require('node:util');
const exec=promisify(cp.execFile),sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const MARKER='MOUSE_666_SYSTEM_ICON_REGISTRATION ';
function registrationFromLog(text,pid){
 const values=text.split(/\r?\n/).filter(line=>line.startsWith(MARKER)).map(line=>JSON.parse(line.slice(MARKER.length))).filter(row=>row.pid===pid);
 assert.ok(values.length<=1,'System icon registration must occur once per native launch');
 if(!values.length)return null;
 const value=values[0];assert.equal(value.attempted,true);assert.equal(value.registered,true);assert.equal(value.status,0);assert.equal(value.bundleId,'com.osminog.desktop.preview');assert.equal(value.iconFile,'MouseSystem-v66.icns');assert.equal(value.version,'6.0.66');assert.equal(value.method,'LSRegisterURL');assert.equal(value.asynchronous,true);return value;
}
async function observeInstalledIcon({executable,pid,output,prefix,appLog}){
 assert.equal(process.platform,'darwin');assert.ok(Number.isInteger(pid)&&pid>0);assert.match(prefix,/^[a-z0-9-]+$/);
 let registration;const deadline=Date.now()+15000;
 while(!registration&&Date.now()<deadline){registration=registrationFromLog(await fs.readFile(appLog,'utf8'),pid);if(!registration)await sleep(100);}
 assert.ok(registration,'Actual installed application did not report successful Launch Services registration');
 const application=path.dirname(path.dirname(path.dirname(executable))),file=path.join(output,prefix+'-native.json');
 await exec('/usr/bin/codesign',['--verify','--deep','--strict',application],{timeout:30000});
 await exec('/usr/bin/xcrun',['swift',path.join(__dirname,'mouse666-system-icon.swift'),application,String(pid),output,prefix,file],{timeout:60000,maxBuffer:1024*1024});
 const raw=await fs.readFile(file),observed=JSON.parse(raw);
 assert.equal(observed.pid,pid);assert.equal(observed.application,application);assert.equal(observed.ok,true);
 const proof={registration,codesignVerified:true,native:{file:path.basename(file),bytes:raw.length,sha256:crypto.createHash('sha256').update(raw).digest('hex')}};
 // The portable reader independently decodes observed RGBA bytes and rejects
 // the old coloured mark, empty/generic icons and a different running process.
 const proofFile=path.join(output,prefix+'-binding.json');await fs.writeFile(proofFile,JSON.stringify(proof)+'\n');
 await exec('python3',[path.join(__dirname,'mouse666-system-icon-evidence.py'),'--directory',output,'--binding',proofFile,'--pid',String(pid)],{timeout:15000,maxBuffer:1024*1024});
 return proof;
}
module.exports={registrationFromLog,observeInstalledIcon};
