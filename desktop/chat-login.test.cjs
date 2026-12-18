const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/browser.cjs','utf8');
const helper=source.slice(source.indexOf('function watchChatSignIn'),source.indexOf('function address('));
async function run({priv=false,answer=1,denied=true,old=false,skip=false,url='https://accounts.google.com/signin?state=test',from='https://chatgpt.com/',visible=true}={}){
 const wc=new EventEmitter(),seen=[],loaded=[],outside=[];
 let current=url;
 const dialog={showMessageBox:async(_,v)=>{seen.push(v);if(old)current='https://example.org/';return {response:answer}}};
 const watch=vm.runInNewContext(helper+';watchChatSignIn',{dialog,URL,setTimeout,require:()=>({shell:{openExternal:u=>outside.push(u)}})});
 Object.assign(wc,{getURL:()=>current,isDestroyed:()=>false,isFocused:()=>true,loadURL:u=>loaded.push(u),mainFrame:{executeJavaScript:async js=>vm.runInNewContext(js,{document:{querySelector:()=>skip,links:denied?[new URL('https://support.google.com/accounts/answer/7675428?hl=ru')]:[]}})}});
 watch(wc,()=>visible,wc,priv);wc.emit('did-navigate',{},from);wc.emit('did-navigate',{},url);wc.emit('focus');await new Promise(setImmediate);wc.emit('focus');await new Promise(setImmediate);
 return {seen,loaded,outside}
}
test('Google refusal in ChatGPT gives an explicit choice only once',async()=>{
 const result=await run();assert.equal(result.seen.length,1);assert.deepEqual(result.loaded,[]);assert.deepEqual(result.outside,[]);
 assert.deepEqual((await run({answer:0})).loaded,['https://chatgpt.com/auth/login']);
 assert.deepEqual((await run({answer:2})).outside,['https://chatgpt.com/'])
});
test('ordinary sign-in, WhatsApp, spoofed hosts and inactive views are unaffected',async()=>{
 for(const opts of [{skip:true},{denied:false},{from:'https://web.whatsapp.com/'},{visible:false},{url:'https://accounts.google.com.invalid/'},{url:'https://web.whatsapp.com/'}])assert.equal((await run(opts)).seen.length,0)
});
test('no external navigation in private mode or after leaving the page',async()=>{
 for(const opts of [{priv:true},{old:true}])assert.deepEqual((await run({...opts,answer:2})).outside,[])
});
test('OpenAI rejection in a new tab without a help link',async()=>{
 const url='https://accounts.google.com/v3/signin/rejected?app_domain=https%3A%2F%2Fauth.openai.com';
 const opts={url,denied:false,from:'about:blank',answer:2};
 assert.deepEqual((await run(opts)).outside,['https://chatgpt.com/']);
 assert.equal((await run({...opts,url:url+'.invalid'})).seen.length,0);
 assert.equal((await run({...opts,visible:false})).seen.length,0);
});
