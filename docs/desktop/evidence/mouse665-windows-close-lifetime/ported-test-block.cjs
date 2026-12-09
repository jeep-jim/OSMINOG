test('installed Windows drawer close retains the selected WebContents through native-view teardown',async()=>{
 const fs=require('node:fs'),path=require('node:path'),source=fs.readFileSync(path.join(__dirname,'mouse-665-windows-fullscreen-smoke.cjs'),'utf8'),browserSource=fs.readFileSync(path.join(__dirname,'browser.cjs'),'utf8');
 const begin=source.indexOf('  const last=facts.sidebar.end.rows.at(-1),target=browser.get(last.id)'),end=source.indexOf('\n  assert.deepEqual([...browser.tabs.keys()]',begin);assert.ok(begin>=0&&end>begin);
 const closeLine=browserSource.split('\n').find(line=>line.startsWith("   case 'close':{")),destroyLine=browserSource.split('\n').find(line=>line.startsWith(' destroy(t){'));assert.ok(closeLine&&destroyLine);
 for(const mode of ['released-view','delayed-destruction','missing-destruction','foreign-current-contents','still-listed']){
  let destroyed=false,released=false,closeCalls=0,clicks=0,polls=0;const calls=[],foreign={id:108,isDestroyed:()=>true};
  const contents={id:107,isDestroyed:()=>destroyed,close(options){assert.deepEqual({...options},{waitForBeforeUnload:false});closeCalls++;released=true;destroyed=['released-view','still-listed'].includes(mode);}};
  // Source19's actual post-close property access was undefined. Model that
  // native-view lifetime while keeping the original WebContents object alive.
  const view={get webContents(){return released?(mode==='foreign-current-contents'?foreign:undefined):contents;}},page={id:'outside-last',project:'owned',view},other={id:'kept-account',project:'account',view:{webContents:{id:109,isDestroyed:()=>false}}};
  const browser={tabs:new Map([[page.id,page],[other.id,other]]),get(id){return this.tabs.get(id);},win:{contentView:{removeChildView(value){assert.equal(value,view);calls.push('detach');}}},layoutPages:new Set([page]),save(){calls.push('save');},emit(){calls.push('emit');},state(){return{ids:[...this.tabs.keys()]};}};
  browser.destroy=vm.runInNewContext('({'+destroyLine+'}).destroy');
  const close=vm.runInNewContext('(function(args){switch("close"){'+closeLine+'}})');
  const facts={sidebar:{end:{bounds:{y:10,bottom:400},rows:[{id:page.id,close:{y:350,bottom:390}}]}}},receipt={source:'fixture-boundary',selector:'.room-tab-row[data-tab="outside-last"] .room-tab-close'};
  const click=async selector=>{assert.equal(selector,receipt.selector);clicks++;close.call(browser,{id:page.id});if(mode==='still-listed')browser.tabs.set(page.id,page);return receipt;};
  const until=async(check,label)=>{assert.equal(label,'only the native-clicked last outside tab closes');for(let n=0;n<2;n++){polls++;if(await check())return;if(mode==='delayed-destruction')destroyed=true;}throw Error('fixture close remains incomplete');};
  const run=vm.runInNewContext('(async()=>{'+source.slice(begin,end)+'})',{facts,browser,click,until,assert});
  if(['released-view','delayed-destruction'].includes(mode))await run();
  else await assert.rejects(run,/fixture close remains incomplete/);
  assert.deepEqual({...facts.sidebar.closed},{id:page.id,webContentsId:107});assert.equal(facts.sidebar.closeInput,receipt);assert.equal(clicks,1);assert.equal(closeCalls,1);assert.deepEqual(calls,['detach','save','emit']);assert.equal(browser.tabs.get(other.id),other);assert.equal(browser.layoutPages.has(page),false);
  assert.equal(polls,mode==='released-view'?1:2);
 }
});
