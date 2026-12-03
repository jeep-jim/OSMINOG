'use strict';
// Read-only wrapper around the retained raw artifact binders.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
function verify(directory,platform,arch){
 assert.equal(platform,'darwin');assert.equal(arch,'arm64');
 const result={identity645:require('./mouse658-ui-manifest.cjs').bind(directory,platform,arch),
  account645:require('./mouse658-account-manifest.cjs').bind(directory,platform,arch)};
 const read=name=>JSON.parse(fs.readFileSync(path.join(directory,name),'utf8'));
 if(platform==='win32'){
  const wrapper=read('mouse-windows-verification.json'),features=read('mouse-645-windows.json');
  assert.equal(wrapper.version,'6.0.58');assert.equal(wrapper.ok,true);assert.equal(features.status,'PASS');
  for(const [key,id]of [['feedback638',638],['adblock639',639],['workspace641',641],['controls642',642]])
   result[key]=require(`./mouse658-retained-${id}-manifest.cjs`).bind(directory,platform,arch,wrapper.checks[key]);
  result.settings640=require('./mouse658-retained-640-manifest.cjs').bind(directory,platform,arch);
  result.polish643=require('./mouse658-retained-643-manifest.cjs').bind(directory,platform,arch,features.polish643);
  result.sync644=require('./mouse658-retained-644-manifest.cjs').bind(directory,platform,arch,features.sync644);
 }else{
  result.polish643=require('./mouse658-retained-643-manifest.cjs').bind(directory,platform,arch);
  result.sync644=require('./mouse658-retained-644-manifest.cjs').bind(directory,platform,arch);
 }
 return result;
}
module.exports={verify};
if(require.main===module){const [directory,platform,arch]=process.argv.slice(2);process.stdout.write(JSON.stringify(verify(path.resolve(directory),platform,arch))+'\n');}
