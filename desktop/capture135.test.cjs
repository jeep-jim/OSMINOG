const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
async function run(mode,denied=false){
 const calls=[],els={'#sound':{value:mode},'#start':{},'#pause':{},p:{}};
 const audio={readyState:'live',stop(){calls.push('stop')}};
 const context={window:{capture:{onAction(){},async call(op,arg){calls.push(op);if(op==='microphone')return !denied;if(op==='begin')return 'direct';return false}}},document:{querySelector:k=>els[k],body:{classList:{remove(){}}}},navigator:{mediaDevices:{async getUserMedia(){calls.push('getMic');return {getTracks:()=>[audio],getAudioTracks:()=>[audio]}},async getDisplayMedia(opts){calls.push(opts.audio?'system':'video');throw Error('Timeout starting video source')}}},setTimeout,clearTimeout,clearInterval};
 vm.runInNewContext(fs.readFileSync(require.resolve('./record.js'),'utf8'),context);
 await els['#start'].onclick();
 assert.equal(els['#start'].disabled,false);
 if(denied)assert.deepEqual(calls,['microphone']);
 else{
 const mic=['both','mic'].includes(mode);
 assert.deepEqual(calls,[...(mic?['microphone','getMic']:[]),'begin',['system','both'].includes(mode)?'system':'video','pickerSupported',...(mic?['stop']:[]),'end']);
 assert.match(els.p.textContent,/Экран не начал/);
 }
 console.log('PASS',mode,denied,calls.join(' '));
}
(async()=>{for(const mode of ['mic','both','system','silent'])await run(mode);await run('both',true)})();
