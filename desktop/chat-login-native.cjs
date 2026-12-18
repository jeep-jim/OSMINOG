const {app,BrowserWindow,session}=require('electron'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
app.whenReady().then(async()=>{
 const src=fs.readFileSync('browser.cjs','utf8');
 const win=new BrowserWindow({width:800,height:500,webPreferences:{partition:'test116',sandbox:true}}),wc=win.webContents;
 const calls=[];
 const dialog={showMessageBox:async(_,opts)=>{calls.push(opts.message);return {response:0}}};
 const watch=vm.runInNewContext(src.slice(src.indexOf('function watchChatSignIn'),src.indexOf('function address('))+';watchChatSignIn',{dialog,URL,setTimeout});
 const allowed=new Set(['https://chatgpt.com','https://accounts.google.com']);
 wc.session.protocol.handle('https',req=>{
 const u=new URL(req.url);assert(allowed.has(u.origin));
 return new Response(u.pathname==='/denied'?'<a href="https://support.google.com/accounts/answer/7675428?hl=ru">Help</a>':'<input type=email>',{headers:{'Content-Type':'text/html'}})
 });
 watch(wc,()=>true,win,false);win.show();win.focus();wc.focus();
 await wc.loadURL('https://chatgpt.com/');await wc.loadURL('https://accounts.google.com/signin');
 assert.equal(calls.length,0);
 await wc.loadURL('https://accounts.google.com/denied');
 for(let n=0;n<60&&wc.getURL()!=='https://chatgpt.com/auth/login';n++)await new Promise(r=>setTimeout(r,100));
 assert.equal(calls.length,1);assert.equal(wc.getURL(),'https://chatgpt.com/auth/login');console.log('Local sign-in refusal fixture passed');app.exit()
}).catch(e=>{console.error(e);app.exit(1)})