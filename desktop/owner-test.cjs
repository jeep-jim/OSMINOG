const {app,BrowserWindow}=require("electron");
const assert=require("node:assert/strict");
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false});
 let active=false;
 const control={ownerActive:()=>active,close(){active=false},async run(action){
   if(action==="control-dashboard")return {accountId:1,role:"owner",serverTime:Date.now(),expiresAt:Date.now()+230000,name:"owner",audit:[],accounts:1,devices:1,sessions:1,controlSessions:1};
   throw Error("fixture");
 }};
 const open=require("./owner-window.cjs")(control,win);
 await assert.rejects(open({locale:"ru"}));assert.equal(BrowserWindow.getAllWindows().length,1);
 active=true;await open({locale:"ru"});
 const child=BrowserWindow.getAllWindows().find(w=>w!==win);
 assert(child&&child.isResizable()&&child.webContents.getURL().startsWith("file:"));
 const inChild=src=>child.webContents.executeJavaScript(src);
 for(let n=0;n<40&&!await inChild("!!document.getElementById('mouse-control-tab-tiles')");n++)await new Promise(r=>setTimeout(r,100));
 assert(await inChild("!!document.getElementById('mouse-control-tab-tiles')"));
 await assert.rejects(inChild("ownerAPI.account('control-login',{})"));
 await open({locale:"zh-Hans"});assert.equal(BrowserWindow.getAllWindows().length,2);
 child.destroy();assert(active);
 await open({locale:"ru"});control.close();assert.equal(BrowserWindow.getAllWindows().length,1);
 console.log("LOCAL OWNER ACCESS, REOPEN AND REVOCATION PASS");app.exit(0)
}).catch(e=>{console.error(e);app.exit(1)})