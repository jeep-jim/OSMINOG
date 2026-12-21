const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
async function run(mode,denied=false){
 let active=false;const calls=[],els={'#sound':{value:mode},'#start':{},'#pause':{},p:{}};
 const audio={readyState:'live',stop(){calls.push('stop')}};
 const context={window:{capture:{onAction(){},async call(op,arg){calls.push(op);if(op==='microphone')return !denied;if(op==='begin'){active=true;return 'direct'}if(op==='end')active=false;return false}}},document:{querySelector:k=>els[k],body:{classList:{remove(){}}}},navigator:{mediaDevices:{async getUserMedia(){assert.equal(active,true);calls.push('getMic');return {getTracks:()=>[audio],getAudioTracks:()=>[audio]}},async getDisplayMedia(opts){calls.push(opts.audio?'system':'video');throw Error('Timeout starting video source')}}},setTimeout,clearTimeout,clearInterval};
 vm.runInNewContext(fs.readFileSync(require.resolve('./record.js'),'utf8'),context);
 await els['#start'].onclick();
 assert.equal(els['#start'].disabled,false);
 if(denied)assert.deepEqual(calls,['microphone']);
 else{
 const mic=['both','mic'].includes(mode);
 assert.deepEqual(calls,[...(mic?['microphone']:[]),'begin',...(mic?['getMic']:[]),...(['system','both'].includes(mode)?['system']:['video']),...(mic?['stop']:[]),'end']);
 assert.match(els.p.textContent,/Экран не начал/);
 }
 console.log('PASS',mode,denied,calls.join(' '));
}
(async()=>{for(const mode of ['mic','both','system','silent'])await run(mode);await run('both',true)})();

// Run the local recorder preload contract against the actual main-process
// permission callbacks, including the preflight -> begin -> getUserMedia boundary.
async function integrated(mode,denied=false){
 let invoke,check,grant,source,wc,openedPicker=false,closed=false;
 const ses={setPermissionCheckHandler(f){check=f},setPermissionRequestHandler(f){grant=f},setDisplayMediaRequestHandler(f,opts){source=f;openedPicker=opts.useSystemPicker}};
 class Window{
  constructor(){wc=this.webContents={mainFrame:{},on(){},setWindowOpenHandler(){}}}
  loadURL(url){wc.mainFrame.url=url}
  on(){} once(){} setResizable(){} setContentSize(){} setMaximizable(){} setPosition(){} getBounds(){return {width:360,height:194}}
  setIgnoreMouseEvents(){} setOpacity(){} setTitle(){} show(){} isDestroyed(){return false}
 }
 const electron={BrowserWindow:Window,ipcMain:{handle(_,f){invoke=f}},app:{getPath:()=>'/tmp'},session:{fromPartition:()=>ses},screen:{getDisplayMatching:()=>({id:1,workArea:{x:0,y:0,width:1024,height:768}})},desktopCapturer:{getSources:async()=>[{display_id:'1'}]},systemPreferences:{getMediaAccessStatus:k=>k==='screen'&&denied?'denied':'granted'}};
 const exports={};
 vm.runInNewContext(fs.readFileSync(require.resolve('./record.cjs'),'utf8'),{exports,__dirname,process:{platform:'darwin'},setTimeout,clearTimeout,require:key=>key==='electron'?electron:key==='node:os'?{release:()=> '27.0'}:key==='node:fs/promises'?{open:async()=>({stat:async()=>({size:0}),close:async()=>{closed=true}}),unlink:async()=>{}}:require(key)});
 await exports.open({once(){},getBounds(){}});
 const els={'#sound':{value:mode},'#start':{},'#pause':{},p:{}};
 let pickerCalls=0;const call=(op,arg)=>{if(op==='native'){pickerCalls++;return Promise.resolve('native')}return invoke({senderFrame:wc.mainFrame},op,arg)};
 const audio={readyState:'live',stop(){}};
 let mic=false,display=false;
 const mediaDevices={async getUserMedia(){
  mic=true;let allowed=false;
  grant(wc,'media',v=>allowed=v,{mediaTypes:['audio']});
  if(!allowed)throw Object.assign(Error(),{name:'NotAllowedError'});
  return {getTracks:()=>[audio],getAudioTracks:()=>[audio]};
 },async getDisplayMedia(){
  source({frame:wc.mainFrame,audioRequested:true},v=>display=v.audio==='loopback');
  throw Error('Timeout starting video source');
 }};
 vm.runInNewContext(fs.readFileSync(require.resolve('./record.js'),'utf8'),{window:{capture:{call,onAction(){}}},document:{querySelector:k=>els[k],body:{classList:{remove(){}}}},navigator:{mediaDevices},setTimeout,clearTimeout,clearInterval});
 assert.equal(check(wc,'media'),false);
 await els['#start'].onclick();
 if(denied){
  assert.equal(mic,false);assert.equal(display,false);assert.equal(openedPicker,false);
  assert.equal(pickerCalls,0);assert.equal(els['#start'].textContent,'Начать запись экрана');console.log('NO_FORMAT_SWITCH_PASS');return;
 }
 assert.equal(mic,mode==='both');assert.equal(openedPicker,false);assert.equal(display,true);assert.equal(closed,true);assert.equal(check(wc,'media'),false);
 console.log('PASS integrated',mode);
}
(async()=>{await integrated('both');await integrated('system');await integrated('system',true)})();

async function verifyNativeChoices145(){
 for(const format of ['mp4','mov'])for(const mode of ['both','system','mic','silent'])for(const granted of [true,false]){
  const elements={'#sound':{},'#pause':{},'#start':{},'#formats':{hidden:true},p:{},'input[name=format]:checked':{value:format}},calls=[];
  require('node:vm').runInNewContext(require('node:fs').readFileSync(require.resolve('./record.js'),'utf8'),{
   window:{capture:{onAction(){},async call(k,a){calls.push([k,a]);return k==='microphone'?granted:'native'}}},
   document:{querySelector:s=>elements[s],body:{classList:{remove(){}}}},navigator:{platform:'MacIntel'},clearInterval});
  assert.equal(calls.length,0);assert.equal(elements['#sound'].value,'both');
  elements['#sound'].value=mode;await elements['#start'].onclick();
  const mic=['mic','both'].includes(mode);
  assert.equal(calls.some(x=>x[0]==='microphone'),mic);
  const native=calls.filter(x=>x[0]==='native145');
  assert.equal(native.length,granted||!mic?1:0);
  if(native.length){assert.equal(native[0][1].mode,mode);assert.equal(native[0][1].format,format)}
 }
 console.log('NATIVE_16_CHOICES_PASS');
}
verifyNativeChoices145().catch(e=>{console.error(e);process.exitCode=1});
