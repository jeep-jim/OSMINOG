const assert=require('node:assert/strict'),vm=require('node:vm');
const {EventEmitter}=require('node:events');
const source=require('node:fs').readFileSync('./mouse-local-panel.cjs','utf8');
const moduleMock={exports:{}};
vm.runInNewContext(source,{module:moduleMock,require:p=>p==='./mouse-home-reader.cjs'||p==='node:path'?require(p):{},URL,JSON});
async function check(mode){
 const room={id:'r',name:'Room',layout:{aiId:'ai',aiOpen:true,slots:{a:'one',b:'two'}}};
 const bank={items:[room],members:{one:'r',two:'r',ai:'r'},active:'r',current:()=>room};
 const browser={privateMode:false,project:'main',session:{},tabs:new Map(),mouseDesktops:{bank,previews:{}}};
 let calls=0,reads=0;
 for(const id of ['ai','one','two']){
 const url=id==='ai'?'https://claude.ai/chat/1':'https://example.org/'+id;
 const wc=Object.assign(new EventEmitter(),{session:browser.session,getURL:()=>url,getTitle:()=>id,isDestroyed:()=>false,isLoadingMainFrame:()=>false,mainFrame:{processId:1,routingId:14},
 executeJavaScriptInIsolatedWorld:async(world,[{code}])=>{
 if(id!=='ai'){reads++;return {text:'Allowed content '+id,truncated:false}}
 calls++;assert.match(code,/Allowed content two/);assert.doesNotMatch(code,/Allowed content one/);return true;
 }});
 browser.tabs.set(id,{id,project:'main',siteColorDocument:url,view:{webContents:wc},lane:id==='ai'?'side':'main'});
 }
 const dialog={showMessageBox:async()=>{if(mode==='switch')bank.active='different';return {response:mode==='cancel'?0:2}}};
 const panel=moduleMock.exports.panel({browser,win:{},valid:()=>true,dialog,platform:'darwin',resources:'test'});
 const res=await panel.request('draft',{aiId:'ai',web:true,name:'Claude'});
 console.log(mode,res);
 assert.equal(calls,mode==='ok'?1:0);assert.equal(reads,calls);if(calls)assert.ok(res.notice);
}
(async()=>{for(const m of ['ok','cancel','switch'])await check(m)})();