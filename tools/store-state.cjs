const assert=require('node:assert/strict'),src=require('node:fs').readFileSync('desktop/mouse-main.cjs','utf8');
const body=src.slice(src.indexOf(' let shelfQueue='),src.indexOf(" ipcMain.handle('mouse:extensions'"));
let data={},active=true,profile={namespace:'one'};
const boot=()=>new Function('require','store','extensionsAvailable','profileContext','extensions','browser','let accountProfileLocked=false,accountTransitionId=null;'+body+';return shelf')(require,{get:async()=>structuredClone(data),set:async x=>Object.assign(data,x)},()=>active,profile,{state:()=>[{id:'test',actionPopup:true}]},{state:()=>({desktopId:'room-3'}),open:({url})=>({url})});
(async()=>{
 let shelf=boot();
 for(const url of ['javascript:void(0)','file:///tmp/x','https://a:b@example.org'])await assert.rejects(shelf('shelf-add',{url}));
 const [item]=await shelf('shelf-add',{url:'https://example.org'});
 assert.equal(item.favorite,true);
 await Promise.all(['left','nora'].map(flag=>shelf('shelf-flag',{id:item.id,flag,value:true})));
 shelf=boot();const [saved]=await shelf('shelf-list');
 assert(saved.left&&saved.nora);
 assert.equal((await shelf('shelf-launch',{id:item.id})).desk,'room-3');
 profile.namespace='two';assert.deepEqual(await shelf('shelf-list'),[]);
 profile.namespace='one';active=false;await assert.rejects(shelf('shelf-list'));active=true;
 assert.deepEqual(await shelf('shelf-delete',{id:item.id}),[]);
 console.log('PASS local shelf persistence, launch and isolation');
})().catch(e=>{console.error(e);process.exit(1)});
