'use strict';
const {MouseTvClient} = require('./mouse-tv-client.cjs');
const {MouseTvPairing} = require('./mouse-tv-pairing.cjs');
const {resolveTV} = require('./mouse-tv-discovery.cjs');
const W = require('./mouse-tv-wire.cjs');
class MouseTvService {
  constructor({electron,win,entry,trusted,store,isAllowed=()=>true,client,pairing,resolve=resolveTV,platform=process.platform,allowLoopback=false}){
    Object.assign(this,{e:electron,win,entry,trusted,isAllowed,resolve,platform,allowLoopback});
    this.client=client||new MouseTvClient({allowLoopback});this.pairing=pairing||new MouseTvPairing({store,safeStorage:electron.safeStorage,isAllowed:()=>this.allowed(),allowLoopback});
    this.generation=0;this.closed=false;this.locked=false;this.suspended=false;this.resolving=false;this.discovery=null;this.error=null;
    this.onState=()=>this.publish();this.client.on('state',this.onState);
    this.ready=this.pairing.load().catch(()=>null).then(()=>this.publish());
  }
  allowed(){return !this.closed&&!this.locked&&!this.suspended&&!this.win.isDestroyed()&&this.isAllowed();}
  assert(){W.need(this.allowed(),'unavailable');}
  state(){
    const available=!this.closed&&['darwin','win32'].includes(this.platform),blocked=!this.allowed();
    if(blocked)return{available,blocked:true,status:'idle',device:null,capabilities:[],playback:null,lastAck:null,error:null,remembered:false,savedDevice:null,storage:'session'};
    const pair=this.pairing.summary(),state=this.client.state();
    return{...state,available,blocked:false,status:this.resolving?'resolving':this.error?'error':state.status,error:this.error||state.error,remembered:pair.remembered,savedDevice:pair.device,storage:pair.storage};
  }
  publish(){const state=this.state();if(!this.win.isDestroyed()&&!this.win.webContents.isDestroyed()&&this.win.webContents.getURL()===this.entry)this.win.webContents.send('mouse:tv-state',state);return state;}
  current(generation){this.assert();W.need(this.generation===generation,'cancelled');}
  async connect(uri){
    this.assert();await this.ready;this.assert();
    let pair,expectedDevice=null;
    if(typeof uri==='string'&&uri.length)pair=W.endpoint(uri,{allowLoopback:this.allowLoopback});
    else{const saved=await this.pairing.load();this.assert();W.need(saved,'pairing-required');pair=saved.endpoint;expectedDevice=saved.device;}
    this.disconnect('replace');const generation=this.generation;this.error=null;
    try{
      if(expectedDevice){
        this.discovery=new AbortController();this.resolving=true;this.publish();
        try{const address=await this.resolve(expectedDevice.id,{signal:this.discovery.signal});this.current(generation);pair={...pair,...address};}
        catch(error){this.current(generation);if(!['tv-not-found','discovery-unavailable'].includes(error.code))throw error;/* The previous private address remains authenticated by the same PSK. */}
        this.resolving=false;this.discovery=null;this.publish();
      }
      this.current(generation);const result=await this.client.connect(pair,this.platform==='darwin'?'Mouse macOS':'Mouse');this.current(generation);
      W.need(!expectedDevice||result.device?.id===expectedDevice.id,'tv-identity-mismatch');
      await this.pairing.save(pair,result.device);this.current(generation);return this.publish();
    }catch(error){
      if(this.generation===generation){this.client.disconnect();this.resolving=false;this.error={code:['pairing-rejected','connection-rejected','connection-timeout','approval-timeout','tv-identity-mismatch'].includes(error.code)?error.code:'connection-failed'};this.publish();}
      throw error;
    }
  }
  disconnect(reason='user'){
    this.generation++;this.discovery?.abort();this.discovery=null;this.resolving=false;this.error=null;this.client.disconnect();
    if(['private','profile-change','profile-lock','disposed'].includes(reason))this.pairing.clear();return this.publish();
  }
  async command(action,args={}){
    W.need(args&&typeof args==='object'&&!Array.isArray(args));
    if(action==='state'){await this.ready;if(this.allowed())await this.pairing.load().catch(()=>null);return this.state();}
    if(action==='disconnect')return this.disconnect();
    this.assert();await this.ready;this.assert();
    if(action==='connect'){W.exact(args,['uri']);return this.connect(args.uri);}
    if(action==='reconnect'){W.exact(args,[]);return this.connect();}
    if(action==='forget'){W.exact(args,[]);this.disconnect();await this.pairing.forget();return this.publish();}
    if(action==='revoke'){W.exact(args,[]);await this.client.revoke();this.assert();await this.pairing.forget();return this.publish();}
    if(action==='open-url'){W.exact(args,['url']);return this.client.command('openUrl',{url:args.url,fullscreen:true});}
    if(action==='load-media'){return this.client.command('loadMedia',args);}
    if(action==='key'){W.exact(args,['key']);return this.client.command('key',args);}
    if(action==='media'){W.exact(args,['operation']);return this.client.command('media',args);}
    if(action==='refresh'){W.exact(args,[]);return this.client.command('state');}
    W.need(false,'unsupported-command');
  }
  install(ipcMain){
    this.ipcMain=ipcMain;ipcMain.handle('mouse:tv',async(event,action,args)=>{this.trusted(event);try{return await this.command(action,args);}catch(error){const code=typeof error?.code==='string'&&/^[a-z-]{1,64}$/.test(error.code)?error.code:'connection-failed';throw Error(code);}});
    this.onLock=()=>{this.locked=true;this.disconnect('locked');};this.onUnlock=()=>{this.locked=false;this.publish();};this.onSuspend=()=>{this.suspended=true;this.disconnect('suspended');};this.onResume=()=>{this.suspended=false;this.publish();};
    this.onNavigation=(_event,_url,inPlace,isMainFrame)=>{if(isMainFrame&&!inPlace)this.disconnect('navigation');};this.onGone=()=>this.disconnect('renderer-gone');this.onClosed=()=>this.dispose();
    for(const [event,handler]of [['lock-screen',this.onLock],['unlock-screen',this.onUnlock],['suspend',this.onSuspend],['resume',this.onResume]])this.e.powerMonitor.on(event,handler);
    this.win.webContents.on('did-start-navigation',this.onNavigation);this.win.webContents.on('render-process-gone',this.onGone);this.win.once('closed',this.onClosed);return this;
  }
  dispose(){
    if(this.closed)return;this.disconnect('disposed');this.closed=true;this.client.removeListener('state',this.onState);this.client.dispose();this.ipcMain?.removeHandler('mouse:tv');
    for(const [event,handler]of [['lock-screen',this.onLock],['unlock-screen',this.onUnlock],['suspend',this.onSuspend],['resume',this.onResume]])if(handler)this.e.powerMonitor.removeListener(event,handler);
    this.win.webContents.removeListener('did-start-navigation',this.onNavigation);this.win.webContents.removeListener('render-process-gone',this.onGone);this.win.removeListener('closed',this.onClosed);
  }
}
module.exports={MouseTvService};
