const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
try{
const p=await b.newPage({viewport:{width:1440,height:900}});
const root=process.cwd()+'/desktop/mouse/';
await p.route('**/*',r=>{let f=root+new URL(r.request().url()).pathname.slice(1);return fs.existsSync(f)?(f.endsWith('.html')?r.fulfill({contentType:'text/html',body:fs.readFileSync(f,'utf8').replace(/<script[^>]*><\/script>/g,'')}):r.fulfill({path:f})):r.abort()});
await p.goto('https://local.invalid/index.html');
await p.evaluate(()=>{document.documentElement.dataset.private='true';document.documentElement.dataset.platform='darwin';document.documentElement.dataset.theme='light';document.querySelector('#private-button').setAttribute('aria-pressed','true')});
console.log('TOP',JSON.stringify(await p.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>{let r=e.getBoundingClientRect();return r.width&&r.height&&r.x<190&&r.y<50}).slice(0,24).map(e=>[e.id||e.tagName,e.offsetLeft,e.offsetWidth,getComputedStyle(e,'::before').content,getComputedStyle(e,'::after').content]))));
await p.evaluate(()=>{let box=document.createElement('section');box.id='owner-workspace';document.querySelector('#stage').after(box)});
const gap=await p.evaluate(()=>document.querySelector('#owner-workspace').getBoundingClientRect().left-document.querySelector('#stage').getBoundingClientRect().right);
console.log('CONTROL gap',gap);assert(gap>=8);
await p.evaluate(()=>{globalThis.MouseNative={platform:document.documentElement.dataset.platform}});
await p.addScriptTag({url:'https://local.invalid/update-burrow.js'});
assert.equal(await p.locator('#update-dialog').getAttribute('data-text-controls'),'true');
assert.equal(await p.locator('#new-tab').evaluate(e=>getComputedStyle(e,'::before').content),'none');
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})