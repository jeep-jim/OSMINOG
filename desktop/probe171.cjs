'use strict';
const {app,BrowserWindow,WebContentsView}=require('electron');
const assert=require('node:assert/strict');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:740,height:400,show:true});
 const create=async x=>{
  const view=new WebContentsView({webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true}});
  win.contentView.addChildView(view);view.setBounds({x,y:0,width:340,height:300});
  await view.webContents.loadURL('data:text/html,'+encodeURIComponent('<input value="draft"><button style="position:absolute;top:60px;left:10px" onclick="this.textContent=\'clicked\'">click</button>'));
  return view.webContents;
 };
 const owner=await create(0),guest=await create(350);
 const state=async()=>[owner.isFocused(),guest.isFocused(),await owner.executeJavaScript('document.querySelector("input").value'),await guest.executeJavaScript('document.querySelector("input").value'),await guest.executeJavaScript('document.querySelector("button").innerText')];
 win.focus();owner.focus();await owner.executeJavaScript('document.querySelector("input").focus()');await wait(350);
 const before=await state();console.log('baseline',before);assert(before[0]&&!before[1]);
 for(const type of ['mouseMove','mouseDown','mouseUp'])guest.sendInputEvent({type,x:25,y:68,button:'left',clickCount:1});
 await wait(300);const click=await state();console.log('click',click);
 await guest.executeJavaScript('document.querySelector("input").focus();document.querySelector("input").setSelectionRange(5,5)');
 guest.sendInputEvent({type:'char',keyCode:'X'});await wait(250);
 const key=await state();console.log('key',key);
 assert.deepEqual(click,[true,false,'draft','draft','clicked']);
 assert.deepEqual(key,[true,false,'draft','draftX','clicked']);
 app.exit(0);
}).catch(e=>{console.error(e);app.exit(1)});
