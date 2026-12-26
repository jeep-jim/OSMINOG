const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=require('fs').readFileSync(__dirname+'/mouse-page-preload.cjs','utf8');
const start=src.indexOf('// Trackpad pull'),end=src.indexOf('installMousePullRefresh();',start);
assert(start>0&&end>start);
for(const platform of ['win32','linux']){
 function run(change=()=>{},count=10){
  let time=0,n=0,timers=new Set(),listeners={};
  const element=()=>({style:{},setAttribute(){},attachShadow:element,append(){},animate(){},remove(){}});
  const document={hasFocus:()=>true,documentElement:element(),createElement:element,createElementNS:element,addEventListener(){}};
  const window={scrollY:0,addEventListener:(k,f)=>listeners[k]=f};
  const location={protocol:'https:',href:'https://example.org',reload:()=>n++};
  vm.runInNewContext(src.slice(start,end+'installMousePullRefresh();'.length),{process:{platform},document,window,location,performance:{now:()=>time},matchMedia:()=>({matches:false}),setTimeout:f=>{timers.add(f);return f},clearTimeout:f=>timers.delete(f)});
  for(let i=0;i<count;i++){
   const e={isTrusted:true,deltaMode:0,deltaX:0,deltaY:-16,composedPath:()=>[]};
   change(e,i,window,listeners,document,location);
   listeners.wheel(e);time+=18;
  }
  assert.equal(n,0);
  for(const f of [...timers])f();
  return n;
 }
 test(platform+' sustained pull commits once on release',()=>assert.equal(run(),1));
 test(platform+' ignores short, horizontal, mouse wheel, zoom and nested input',()=>{
  assert.equal(run(()=>{},6),0);
  for(const v of [{deltaX:35},{deltaY:-100},{deltaMode:1},{ctrlKey:true},{isTrusted:false},{composedPath:()=>[{nodeType:1,matches:()=>true}]}])assert.equal(run(e=>Object.assign(e,v)),0);
 });
 test(platform+' cancels on reversal, blur, room or page change and arrival at top',()=>{
  for(const f of [(e)=>e.deltaY=5,(e,i,w,l)=>l.blur(),(e,i,w,l,d)=>d.hidden=true,(e,i,w,l,d,url)=>url.href+='2'])assert.equal(run((...args)=>args[1]===9&&f(...args)),0);
  assert.equal(run((e,i,w)=>w.scrollY=i?0:50),0);
 });
}
