const {EventEmitter}=require('events'),assert=require('assert/strict'),vm=require('vm'),fs=require('fs');
const src=fs.readFileSync('browser.cjs','utf8');
async function scenario({privateMode=false,denied=true,response=2,from=true,path='/v3/signin/rejected',stale=false}={}){
 const wc=new EventEmitter(),opened=[],loaded=[],dialogs=[];
 let url='https://chatgpt.com/';
 const win={isDestroyed:()=>false,isFocused:()=>true};
 Object.assign(wc,win,{getURL:()=>url,loadURL:u=>loaded.push(u),mainFrame:{executeJavaScript:async code=>vm.runInNewContext(code,{document:{links:[],querySelector:()=>null,body:{innerText:denied?'Включите JavaScript':'Вход в Google'}}})}});
 const watch=vm.runInNewContext('('+src.slice(src.indexOf('function watchChatSignIn'),src.indexOf('function address('))+')',{URL,setTimeout,require:()=>({app:{getLocale:()=>'ru'},shell:{openExternal:u=>opened.push(u)}}),dialog:{showMessageBox:async(w,v)=>{dialogs.push(v);if(stale)url='https://example.org';return {response}}}});
 watch(wc,()=>true,win,privateMode);
 if(from)wc.emit('did-navigate',{},url);
 url='https://accounts.google.com'+path+'?state=private';wc.emit('did-navigate',{},url);wc.emit('did-finish-load');await new Promise(r=>setImmediate(r));wc.emit('focus');await new Promise(r=>setImmediate(r));
 return {opened,loaded,dialogs}
}
(async()=>{
 const r=await scenario();assert.deepEqual(r.opened,['https://chatgpt.com/']);assert.deepEqual(r.loaded,['https://chatgpt.com/auth/login']);assert.equal(r.dialogs.length,1);
 assert.equal((await scenario({path:'/signin',response:0})).loaded.length,1);
 assert.equal((await scenario({path:'/signin',denied:false})).dialogs.length,0);
 assert.equal((await scenario({from:false})).dialogs.length,0);
 assert.equal((await scenario({stale:true})).opened.length,0);
 assert.equal((await scenario({privateMode:true})).dialogs[0].buttons.length,2);
 assert.equal((await scenario({privateMode:true})).opened.length,0);
 assert.equal((await scenario({response:1})).loaded.length,0);
 console.log('Windows sign-in fallback checks passed');
})().catch(e=>{console.error(e);process.exitCode=1})