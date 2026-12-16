'use strict';
// No network, accounts, real capture devices or real notifications.
const {app,BrowserWindow,session}=require('electron'),assert=require('node:assert/strict');
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.whenReady().then(async()=>{
 const ses=session.fromPartition('site-permission-test');
 ses.protocol.handle('https',()=>new Response('<!doctype html><title>Fixture</title>',{headers:{'Content-Type':'text/html'}}));
 const win=new BrowserWindow({webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false}});
 const wc=win.webContents,tab={view:{webContents:wc,getVisible:()=>true},visible:true},browser={session:ses,tabs:new Map([[1,tab]]),providers:new Map()};
 const api=require('./mouse-site-permissions.cjs').create({mac:false,browser,win,available:()=>true,electron:{app,dialog:{showMessageBox:async()=>({response:2})}}});
 ses.setPermissionCheckHandler((...args)=>api.check(...args));
 ses.setPermissionRequestHandler((w,k,cb,d)=>api.request(w,k,d).then(v=>{console.log(k,d.mediaTypes,d.isMainFrame,v);cb(v)},()=>cb(false)));
 await win.loadURL('https://video.test/');
 const js=s=>wc.executeJavaScript(s,true);
 assert.deepEqual(await js('(async()=>{const stream=await navigator.mediaDevices.getUserMedia({video:true,audio:true});const tracks=stream.getTracks();tracks.forEach(t=>t.stop());return tracks.map(t=>t.kind).sort()})()'),['audio','video']);
 const notify=api.item(wc).submenu.find(row=>row.label?.startsWith('Уведомления'));
 notify.submenu[1].click();
 await wc.loadURL('https://video.test/again');
 assert.equal(await js('Notification.permission'),'granted');
 await wc.loadURL('https://different.test/');
 assert.notEqual(await js('Notification.permission'),'granted');
 app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
