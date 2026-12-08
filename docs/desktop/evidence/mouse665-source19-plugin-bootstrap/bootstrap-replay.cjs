'use strict';
// New read-only counterexample. No existing node:test suite is registered/run.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),cp=require('node:child_process'),assert=require('node:assert/strict');
const repository='/mouse65-artifacts/source18-prep',product='aa96b1a0a13350105efec6eef65ae0b37f638dd0';
const get=(commit,file)=>cp.execFileSync('git',['-C',repository,'show',commit+':desktop/'+file],{encoding:'utf8'});
const tests=get(product,'mouse-extensions-ui.test.cjs'),start=tests.indexOf('function storeManagerFixture('),end=tests.indexOf('\ntest(',start);
assert.ok(start>=0&&end>start);
const originalFixture=tests.slice(start,end),marker='dataset:{private:String(privateMode)}';
assert.equal(originalFixture.split(marker).length,2);
// The real HTML has no data-private at parse time; browser.js classifies it
// after creating this controller and awaiting init/settings. Only that fixture
// document initialization is adapted here, not the product implementation.
const fixture=originalFixture.replace(marker,'dataset:{}');
const browser=get(product,'mouse/browser.js'),html=get(product,'mouse/index.html');
assert.doesNotMatch(html.match(/<html\b[^>]*>/)[0],/data-private/);
assert.ok(browser.indexOf('createMouseExtensionsUI({')<browser.indexOf('const initial=await N.init()'));
assert.ok(browser.indexOf('const initial=await N.init()')<browser.indexOf('document.documentElement.dataset.private=String(m.privateMode)'));
(async()=>{
 const rows=[];
 for(const commit of [product+'^',product])for(const platform of ['darwin','win32']){
  const context=vm.createContext({require,setImmediate,read:file=>get(commit,file)});
  vm.runInContext(fixture+'\nglobalThis.make=storeManagerFixture;',context);
  const f=context.make({platform,loadState:()=>Promise.reject(Error('Synthetic private backend refusal'))});
  f.page=()=>Promise.reject(Error('Synthetic private store-page refusal'));
  await f.flush();await f.open();
  const before={privacyAttributePresent:Object.hasOwn(f.root.dataset,'private'),trayHidden:f.nodes.get('mouse-extensions-tray').hidden,dialogOpen:f.nodes.get('mouse-extensions-dialog').open,requests:f.calls.map(c=>c.action)};
  f.root.dataset.private='true';f.observe();await f.flush();
  const after={trayHidden:f.nodes.get('mouse-extensions-tray').hidden,dialogOpen:f.nodes.get('mouse-extensions-dialog').open};
  assert.equal(before.privacyAttributePresent,false);
  assert.equal(before.trayHidden,commit!==product);assert.equal(before.dialogOpen,commit===product);
  assert.equal(after.trayHidden,true);assert.equal(after.dialogOpen,false);
  rows.push({commit,platform,beforeClassification:before,afterPrivateClassification:after});
 }
 const result={schema:1,kind:'new-controller-bootstrap-counterexample',product,rows,existingSuitesRun:false,native:false,backendAccess:false,note:'A synthetic DOM replays the actual UI factory against a private backend refusal while the real bootstrap privacy attribute is still absent.'};
 fs.writeFileSync(path.join(__dirname,'bootstrap-observation.json'),JSON.stringify(result,null,2)+'\n',{flag:'wx'});process.stdout.write(JSON.stringify(result)+'\n');
})().catch(error=>{console.error(error);process.exitCode=1;});
