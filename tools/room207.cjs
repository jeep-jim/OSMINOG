const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
try{
const p=await b.newPage({viewport:{width:1440,height:900}});
const root=process.cwd()+'/desktop/mouse/';
await p.route('**/*',r=>{let f=root+new URL(r.request().url()).pathname.slice(1);return fs.existsSync(f)?r.fulfill({path:f,...(f.endsWith('.html')?{contentType:'text/html',body:fs.readFileSync(f,'utf8').replace(/<script[^>]*><\/script>/g,'')}: {})}):r.abort()});
await p.goto('https://local.invalid/index.html');
await p.evaluate(()=>{document.documentElement.dataset.private='true';document.documentElement.dataset.platform='linux';document.querySelector('#private-button').setAttribute('aria-pressed','true')});
console.log('TOP',JSON.stringify(await p.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>{let r=e.getBoundingClientRect();return r.width&&r.height&&r.x<190&&r.y<50}).slice(0,24).map(e=>[e.id||e.tagName,e.offsetLeft,e.offsetWidth,getComputedStyle(e,'::before').content,getComputedStyle(e,'::after').content]))));
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})