'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mouse-permissions-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const site='https://web.max.ru',url=site+'/chat',session={},wc={session,isDestroyed:()=>false,getURL:()=>url,mainFrame:{url,origin:site}};
 const tab={visible:true,view:{getVisible:()=>true,webContents:wc},navigationEpoch:1};
 const browser={tabs:new Map([[1,tab]]),providers:new Map(),session};
 const dialog={showMessageBox:async()=>({response:2})},systemPreferences={getMediaAccessStatus:()=> 'granted'};
 const input={mac:true,browser,available:()=>true,win:{isDestroyed:()=>false,isVisible:()=>true,isMinimized:()=>false},electron:{dialog,systemPreferences,app:{getPath:()=>dir}}};
 const create=()=>require('./mouse-site-permissions.cjs').create(input);
 return {create,wc,tab,site,browser,dialog,systemPreferences,d:{requestingUrl:url,isMainFrame:true,mediaTypes:['audio','video']}};
}
test('combined camera and microphone, persistent decisions, separate HTTPS origins, reset',async t=>{
 const {create,wc,site,d}=fixture(t);let api=create();
 assert.equal(api.check(wc,'media',site,{...d,mediaType:'video'}),false);
 assert.ok(await api.request(wc,'media',d));
 api=create();
 for(const mediaType of d.mediaTypes)assert.ok(api.check(wc,'media',site,{...d,mediaType}));
 assert.equal(api.check(wc,'media','https://example.org',{...d,mediaType:'video'}),false);
 assert.equal(await api.request(wc,'media',{...d,isMainFrame:false}),false);
 assert.equal(await api.request(wc,'media',{...d,mediaTypes:['desktop']}),false);
 api.item(wc).submenu.at(-1).click();
 assert.equal(create().check(wc,'media',site,{...d,mediaType:'audio'}),false);
});
test('notification permission, origin isolation, deny and private mode',async t=>{
 const {create,wc,site,d,browser}=fixture(t);const api=create();
 assert.ok(await api.request(wc,'notifications',d));
 assert.ok(create().check(null,'notifications',site,{}));
 assert.equal(api.check(null,'notifications',site+':8443',{}),false);
 assert.equal(api.check(wc,'notifications',site,{embeddingOrigin:'https://example.org'}),false);
 api.item(wc).submenu.find(r=>r.label?.startsWith('Уведомления')).submenu[2].click();
 assert.equal(await create().request(wc,'notifications',d),false);
 browser.privateMode=true;
 assert.equal(api.item(wc),undefined);
 assert.equal(await api.request(wc,'media',d),false);
});
test('stale dialog and operating system denial do not grant access',async t=>{
 const {create,wc,site,d,tab,dialog,systemPreferences}=fixture(t),api=create();
 dialog.showMessageBox=async()=>{tab.navigationEpoch++;return {response:2}};
 assert.equal(await api.request(wc,'media',d),false);
 dialog.showMessageBox=async()=>({response:2});
 systemPreferences.getMediaAccessStatus=()=> 'denied';systemPreferences.askForMediaAccess=async()=>false;
 assert.equal(await api.request(wc,'media',d),false);
 systemPreferences.getMediaAccessStatus=()=> 'granted';
 assert.equal(create().check(wc,'media',site,{...d,mediaType:'video'}),false);
});
