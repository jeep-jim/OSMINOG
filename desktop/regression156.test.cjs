const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('native pinch distinguishes anonymous inspector, toolbar and canvas',()=>{
 let listener,target,sent=[];
 const ipcRenderer={on:(_,fn)=>listener=fn,send:(_,value)=>sent.push(value)};
 vm.runInNewContext(fs.readFileSync('mouse-pinch.cjs','utf8'),{require:()=>({ipcRenderer}),process:{platform:'darwin',isMainFrame:true},location:{hostname:'www.figma.com',protocol:'https:'},document:{elementFromPoint:()=>target},window:{addEventListener(){}}});
 for(const kind of ['canvas','canvas-container','anonymous','toolbar']){
  target={matches:s=>s.includes(kind)};
  listener(null,{x:40,y:50,delta:kind==='toolbar'?-14:14});
 }
 assert.deepEqual(sent.map(x=>x.delta),[14,-14]);
});
test('Claude login keeps Google popup and rejects lookalike origins',()=>{
 const code=fs.readFileSync('browser.cjs','utf8');
 const fn=code.slice(code.indexOf('const claudeLogin='),code.indexOf("wc.on('did-create-window'"));
 let source='https://claude.ai/login';
 const allowed=vm.runInNewContext(fn+';claudeLogin',{URL,wc:{getURL:()=>source}});
 const google='https://accounts.google.com/gsi/transform';
 assert.ok(allowed(google)&&allowed('about:blank'));
 assert.ok(!allowed('https://accounts.google.com.example.org/gsi/transform'));
 source='https://claude.ai.example.org/login';assert.ok(!allowed(google));
});
