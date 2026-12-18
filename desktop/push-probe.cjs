const {app,BrowserWindow}=require('electron'),http=require('node:http'),crypto=require('node:crypto');
app.whenReady().then(async()=>{
 const server=http.createServer((req,res)=>{if(req.url==='/sw.js'){res.setHeader('Content-Type','application/javascript');res.end("self.addEventListener('push',()=>{})")}else res.end('<html>local test</html>')});
 await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
 const origin='http://127.0.0.1:'+server.address().port;
 const win=new BrowserWindow({webPreferences:{partition:'persist:probe-only'}}),wc=win.webContents;
 wc.session.setPermissionCheckHandler((_,perm,url)=>perm==='notifications'&&new URL(url).origin===origin);
 wc.session.setPermissionRequestHandler((w,p,cb)=>cb(w===wc&&p==='notifications'));
 await wc.loadURL(origin);
 const key=crypto.createECDH('prime256v1').generateKeys('base64');
 const result=await wc.executeJavaScript(`(async()=>{
 let phase='permission';
 try{
 const permission=await Notification.requestPermission();if(permission!=='granted')return {phase,permission};
 phase='worker';await navigator.serviceWorker.register('/sw.js');const r=await navigator.serviceWorker.ready;
 phase='get';let sub=await r.pushManager.getSubscription();
 phase='subscribe';if(!sub)sub=await r.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob('${key}'),c=>c.charCodeAt(0))});
 if(sub)await sub.unsubscribe();return {phase,ok:!!sub}
 }catch(e){return {phase,permission:Notification.permission,error:e.name,reason:e.message.slice(0,150)}}
 })()`,true);
 console.log('PUSH_PROBE',JSON.stringify(result));app.exit()
}).catch(e=>{console.error(e);app.exit(1)})