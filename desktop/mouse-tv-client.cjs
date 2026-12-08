'use strict';
const {EventEmitter} = require('node:events');
const {createConnection} = require('node:net');
const {randomBytes} = require('node:crypto');
const W = require('./mouse-tv-wire.cjs');
const KEYS = new Set(['up','down','left','right','ok','back','home']);
const ACTIONS = new Set(['openUrl','loadMedia','key','media','state']);
const failure = code => Object.assign(Error(code), {code});
function text(value, limit) { return typeof value === 'string' && Buffer.byteLength(value) <= limit && !/[\x00-\x1f\x7f]/.test(value); }
function device(value) { W.exact(value,['id','name']); W.need(text(value.id,128) && /^[a-zA-Z0-9._:-]+$/.test(value.id) && text(value.name,128)); return {...value}; }
function playback(value) {
  W.exact(value,['view','status','url','title','fullscreen','positionMs','durationMs']);
  W.need(['home','page','media'].includes(value.view) && ['idle','loading','opened','playing','paused','ended','error'].includes(value.status));
  W.need(text(value.url,8192) && text(value.title,1024) && typeof value.fullscreen === 'boolean');
  W.need(['positionMs','durationMs'].every(key => Number.isSafeInteger(value[key]) && value[key] >= 0));
  if(value.url) W.url(value.url); return {...value};
}
function commandFields(action, fields = {}) {
  W.need(ACTIONS.has(action),'unsupported-command');
  if(action === 'openUrl') { W.exact(fields,['url','fullscreen']); W.need(typeof fields.fullscreen === 'boolean'); return {url:W.url(fields.url),fullscreen:fields.fullscreen}; }
  if(action === 'loadMedia') {
    W.need(Object.keys(fields).every(key => ['url','mime','title'].includes(key)) && Object.hasOwn(fields,'url'));
    W.need(fields.mime === undefined || text(fields.mime,128) && (fields.mime === '' || /^[A-Za-z0-9.+-]+\/[A-Za-z0-9.+-]+$/.test(fields.mime))); W.need(fields.title === undefined || text(fields.title,256));
    return {...fields,url:W.url(fields.url)};
  }
  if(action === 'key') { W.exact(fields,['key']); W.need(KEYS.has(fields.key),'unsupported-command'); return fields; }
  if(action === 'media') { W.exact(fields,['operation']); W.need(['play','pause','toggle'].includes(fields.operation),'unsupported-command'); return fields; }
  W.exact(fields,[]); return {};
}
class MouseTvClient extends EventEmitter {
  constructor({connect = createConnection, random = randomBytes, allowLoopback = false, handshakeMs = 10000, approvalMs = 300000, commandMs = 10000, heartbeatMs = 15000} = {}) {
    super(); Object.assign(this,{connectSocket:connect,random,allowLoopback,handshakeMs,approvalMs,commandMs,heartbeatMs});
    this.active = null; this.value = {status:'idle',device:null,capabilities:[],playback:null,lastAck:null,error:null};
  }
  state() { return structuredClone(this.value); }
  changed(patch) { Object.assign(this.value,patch); this.emit('state',this.state()); }
  connect(input, label = 'Mouse macOS') {
    const pair = typeof input === 'string' ? W.endpoint(input,{allowLoopback:this.allowLoopback}) : W.endpoint(W.pairingURI(input),{allowLoopback:this.allowLoopback});
    W.need(text(label,128) && label.length > 0,'invalid-label'); this.disconnect();
    this.changed({status:'connecting',device:null,capabilities:[],playback:null,lastAck:null,error:null});
    return new Promise((resolve,reject) => {
      const active = {pair,nonce:this.random(32).toString('base64url'),socket:null,cipher:null,buffer:Buffer.alloc(0),pending:new Map(),resolve,reject,settled:false,timer:null,heartbeat:null,waitingPong:false};
      this.active = active;
      const fail = code => this.fail(active,code);
      try {
        const socket = active.socket = this.connectSocket({host:pair.host,port:pair.port});
        socket.setNoDelay?.(true);
        active.timer = setTimeout(()=>fail('connection-timeout'),this.handshakeMs);
        socket.on('connect',()=>{if(this.active===active)this.write(active,{v:1,type:'hello',pairId:pair.pairId,nonce:active.nonce});});
        socket.on('error',()=>fail('connection-failed'));
        socket.on('close',()=>{if(this.active===active)this.stop(active,'disconnected');});
        socket.on('data',chunk=>{
          if(this.active!==active)return;
          try {
            W.need(active.buffer.length + chunk.length <= W.MAX_FRAME * 4);
            active.buffer=Buffer.concat([active.buffer,chunk]);
            while(active.buffer.length>=4){
              const length=active.buffer.readUInt32BE(0);W.need(length>0&&length<=W.MAX_FRAME);
              if(active.buffer.length<length+4)break;
              const message=W.json(active.buffer.subarray(4,length+4));active.buffer=active.buffer.subarray(length+4);
              if(!active.cipher){
                W.exact(message,['v','type','nonce']);W.need(message.v===1&&message.type==='hello');W.b64(message.nonce,32);
                active.cipher=W.channel(pair,active.nonce,message.nonce);this.send(active,{type:'auth',label});
                clearTimeout(active.timer);active.timer=setTimeout(()=>fail('approval-timeout'),this.approvalMs);
              }else this.receive(active,active.cipher.open(message));
              if(this.active!==active)break;
            }
          }catch{fail('invalid-message');}
        });
      }catch{fail('connection-failed');}
    });
  }
  write(active, value) {
    W.need(this.active===active&&active.socket&&!active.socket.destroyed,'disconnected');
    W.need(active.socket.writableLength < W.MAX_FRAME * 2,'remote-busy'); active.socket.write(W.frame(value));
  }
  send(active,value){this.write(active,active.cipher.seal(value));}
  receive(active,value){
    W.need(value&&typeof value==='object'&&!Array.isArray(value));
    if(value.type==='pairing'){
      W.exact(value,['type','device']);W.need(!active.settled);this.changed({status:'pairing',device:device(value.device)});return;
    }
    if(value.type==='ready'){
      W.exact(value,['type','device','capabilities','state']);W.need(!active.settled&&Array.isArray(value.capabilities)&&value.capabilities.length<=16&&value.capabilities.every(x=>typeof x==='string'));
      const readyDevice=device(value.device),state=playback(value.state);clearTimeout(active.timer);active.timer=null;active.settled=true;
      this.changed({status:'connected',device:readyDevice,capabilities:value.capabilities.filter(x=>ACTIONS.has(x)||x==='revoke'),playback:state,error:null});
      active.resolve(this.state());
      active.heartbeat=setInterval(()=>{if(this.active!==active)return;if(active.waitingPong)return this.fail(active,'connection-timeout');active.waitingPong=true;try{this.send(active,{type:'ping'});}catch{this.fail(active,'connection-failed');}},this.heartbeatMs);active.heartbeat.unref?.();return;
    }
    if(value.type==='error'){
      W.exact(value,['type','code']);W.need(text(value.code,64));this.fail(active,value.code==='pairing-rejected'?'pairing-rejected':'connection-rejected');return;
    }
    W.need(active.settled&&this.value.status==='connected');
    if(value.type==='pong'){W.exact(value,['type']);active.waitingPong=false;return;}
    if(value.type==='state'){W.exact(value,['type','state']);this.changed({playback:playback(value.state)});return;}
    if(value.type==='result'){
      W.exact(value,value.status==='error'?['type','id','status','state','code']:['type','id','status','state']);
      W.need(/^[a-f0-9]{32}$/.test(value.id)&&['accepted','executed','error'].includes(value.status));
      const state=playback(value.state),pending=active.pending.get(value.id);W.need(pending,'unexpected-result');
      if(value.status==='error')W.need(text(value.code,64));active.pending.delete(value.id);clearTimeout(pending.timer);
      const result={id:value.id,action:pending.action,status:value.status,...(value.status==='error'?{code:value.code}:{}),state};
      this.changed({playback:state,lastAck:{id:result.id,action:result.action,status:result.status,...(result.code?{code:result.code}:{})}});pending.resolve(result);return;
    }
    if(value.type==='revoked'){
      W.exact(value,['type']);const pending=active.revoke;W.need(pending);clearTimeout(pending.timer);active.revoke=null;pending.resolve({revoked:true});this.stop(active,'disconnected');return;
    }
    W.need(false);
  }
  command(action,fields={}){
    const active=this.active;W.need(active&&this.value.status==='connected','not-connected');W.need(this.value.capabilities.includes(action),'unsupported-command');
    const valid=commandFields(action,fields);W.need(active.pending.size<16,'remote-busy');
    W.need(action!=='state'||![...active.pending.values()].some(p=>p.action==='state'),'remote-busy');
    const id=this.random(16).toString('hex');
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>{active.pending.delete(id);reject(failure('command-timeout'));},this.commandMs);
      active.pending.set(id,{action,resolve,reject,timer});
      try{this.send(active,{type:'command',id,action,...valid});}catch{clearTimeout(timer);active.pending.delete(id);reject(failure('connection-failed'));this.fail(active,'connection-failed');}
    });
  }
  revoke(){
    const active=this.active;W.need(active&&this.value.status==='connected'&&!active.revoke,'not-connected');
    return new Promise((resolve,reject)=>{active.revoke={resolve,reject,timer:setTimeout(()=>{active.revoke=null;reject(failure('command-timeout'));},this.commandMs)};try{this.send(active,{type:'revoke'});}catch{this.fail(active,'connection-failed');}});
  }
  fail(active,code){if(this.active!==active)return;this.stop(active,'error',code);}
  stop(active,status,code='disconnected'){
    if(this.active!==active)return;this.active=null;clearTimeout(active.timer);clearInterval(active.heartbeat);active.cipher?.close();active.socket?.destroy();
    if(!active.settled){active.settled=true;active.reject(failure(code));}
    for(const pending of active.pending.values()){clearTimeout(pending.timer);pending.reject(failure(code));}active.pending.clear();
    if(active.revoke){clearTimeout(active.revoke.timer);active.revoke.reject(failure(code));active.revoke=null;}
    active.buffer=Buffer.alloc(0);active.pair=null;
    this.changed({status,capabilities:[],playback:null,lastAck:null,error:status==='error'?{code}:null});
  }
  disconnect(){if(this.active)this.stop(this.active,'disconnected');else if(this.value.status!=='idle')this.changed({status:'disconnected',capabilities:[],playback:null,lastAck:null,error:null});return this.state();}
  dispose(){this.disconnect();this.removeAllListeners();}
}
module.exports={MouseTvClient,commandFields,playback,device};
