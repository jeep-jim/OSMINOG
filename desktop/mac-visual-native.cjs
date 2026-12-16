'use strict';
// Local fixture only. No network, system screenshots, real messages or user files.
const {app,BrowserWindow}=require('electron');
const assert=require('node:assert/strict');
const {createVisual}=require('./mouse/mac-visual.cjs');
const {safePreview}=require('./mouse-home-transport.cjs');
const timeout=setTimeout(()=>app.exit(2),35000);
app.whenReady().then(async()=>{
  assert.equal(process.platform,'darwin');
  const win=new BrowserWindow({width:800,height:600,show:true,webPreferences:{sandbox:true,contextIsolation:true}});
  const wc=win.webContents;
  await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent('<p>Mouse local selection</p><textarea></textarea><button style="position:fixed;inset:40% 40% 40% 40%" onclick="this.textContent=123">Test</button>'));
  win.show();app.focus({steal:true});win.focus();wc.focus();
  await wc.executeJavaScript('window.getSelection().selectAllChildren(document.querySelector("p"))');
  const tab={view:{webContents:wc,getBounds:()=>wc.getOwnerBrowserWindow().getContentBounds()},navigationEpoch:1};
  const controller=new AbortController();
  const visual=createVisual({electron:require('electron'),win,browser:{tabs:new Map([[1,tab]]),mouseDesktops:{bank:{active:'r'}}},
    lease:{valid:()=>true},signal:controller.signal,scope:'room',shellEnabled:true});
  const run=(target,value='')=>visual.perform({placed:true,site:'local',roomId:'r'},wc,{target,value},()=>true);
  assert.match(await run('selected'),/Mouse local selection/);
  await wc.executeJavaScript('document.querySelector("textarea").focus()');
  await run('write','Mouse 100');
  assert.equal(await wc.executeJavaScript('document.querySelector("textarea").value'),'Mouse 100');
  await wc.executeJavaScript('document.querySelector("textarea").blur()');
  await new Promise(r=>setTimeout(r,350));
  const result=await run('page');
  assert.ok(safePreview(result.preview));assert.ok(result.eligible());
  await run('point','[50,50]');
  await new Promise(r=>setTimeout(r,300));
  assert.equal(await wc.executeJavaScript('document.querySelector("button").textContent'),'123');
  controller.abort();assert.equal(result.eligible(),false);
  console.log('Mouse Mac native visual test passed');clearTimeout(timeout);app.exit(0);
}).catch(error=>{console.error(error);app.exit(1)});
