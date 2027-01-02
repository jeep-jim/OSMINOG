const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome'});
try{
const p=await b.newPage({viewport:{width:1440,height:900}});
const platform=await p.evaluate(()=>navigator.platform);
const root=process.cwd()+'/desktop/mouse/';
await p.route('**/*',r=>{let f=root+new URL(r.request().url()).pathname.slice(1);return fs.existsSync(f)?(f.endsWith('.html')?r.fulfill({contentType:'text/html',body:fs.readFileSync(f,'utf8').replace(/<script[^>]*><\/script>/g,'')}):r.fulfill({path:f})):r.abort()});
await p.goto('https://local.invalid/index.html');
await p.evaluate(()=>{document.documentElement.dataset.private='true';document.documentElement.dataset.platform='darwin';document.documentElement.dataset.theme='light';document.querySelector('#private-button').setAttribute('aria-pressed','true')});
console.log('TOP',JSON.stringify(await p.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>{let r=e.getBoundingClientRect();return r.width&&r.height&&r.x<190&&r.y<50}).slice(0,24).map(e=>[e.id||e.tagName,e.offsetLeft,e.offsetWidth,getComputedStyle(e,'::before').content,getComputedStyle(e,'::after').content]))));
await p.evaluate(()=>{let box=document.createElement('section');box.id='owner-workspace';document.querySelector('#stage').after(box)});
const gap=await p.evaluate(()=>document.querySelector('#owner-workspace').getBoundingClientRect().left-document.querySelector('#stage').getBoundingClientRect().right);
console.log('CONTROL gap',gap);assert(gap>=8);
const os=await p.evaluate(()=>document.documentElement.dataset.platform);
let bridge;const calls=[];
require('node:vm').runInNewContext(fs.readFileSync('desktop/mouse-preload.cjs','utf8'),{process:{platform:os,isMainFrame:true,argv:[],arch:'x64'},require:()=>({contextBridge:{exposeInMainWorld:(k,v)=>bridge=v},ipcRenderer:{invoke:(...a)=>calls.push(a),on(){}}})});
bridge.profile('state');bridge.account('state');assert.equal(typeof bridge.onAccount,'function');
assert.deepEqual(calls.map(x=>x[0]),['mouse:profile','mouse:account']);
const main=fs.readFileSync('desktop/mouse-main.cjs','utf8');
assert(!main.includes("require('./owner-window.cjs')"));
assert(main.includes("ipcMain.handle('mouse:account'")&&main.includes("ipcMain.handle('mouse:profile'"));
if(os==='linux'){
assert(main.includes('if(isMac||isWindows||isLinux)profileService='));
assert(main.includes('profileContext=(isMac||isWindows||isLinux)'));
assert(main.includes("if(isMac||isWindows||isLinux){\n  signedUpgradeStartup('account-keychain:begin')"));
}
console.log('CONTROL profile and Mouse ID channels',os);
await p.evaluate(()=>{globalThis.MouseNative={platform:document.documentElement.dataset.platform}});
await p.addScriptTag({url:'https://local.invalid/update-burrow.js'});
assert.equal(await p.locator('#update-dialog').getAttribute('data-text-controls'),'true');
assert.equal(await p.locator('#new-tab').evaluate(e=>getComputedStyle(e,'::before').content),'none');
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})