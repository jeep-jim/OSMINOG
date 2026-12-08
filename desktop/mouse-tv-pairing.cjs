'use strict';
const W = require('./mouse-tv-wire.cjs');
const {device} = require('./mouse-tv-client.cjs');
const KEY = 'mouseTvPairingV1';
class MouseTvPairing {
  constructor({store,safeStorage,isAllowed=()=>true,allowLoopback=false}) { Object.assign(this,{store,safeStorage,isAllowed,allowLoopback}); this.current=null;this.mode='session'; }
  protected(){try{return this.safeStorage?.isEncryptionAvailable()===true;}catch{return false;}}
  async load(){
    W.need(this.isAllowed(),'unavailable');
    if(this.current)return structuredClone(this.current);
    if(!this.protected()){this.mode='session';return null;}
    const record=(await this.store.get())[KEY];W.need(this.isAllowed(),'unavailable');
    if(!record){this.mode='protected';return null;}
    try{
      W.exact(record,['v','ciphertext']);W.need(record.v===1&&typeof record.ciphertext==='string'&&record.ciphertext.length<=16384);
      const encrypted=Buffer.from(record.ciphertext,'base64');W.need(encrypted.toString('base64')===record.ciphertext&&encrypted.length>0);
      const plaintext=this.safeStorage.decryptString(encrypted),value=W.json(Buffer.from(plaintext));W.exact(value,['endpoint','device']);
      const pair=W.endpoint(W.pairingURI(value.endpoint),{allowLoopback:this.allowLoopback}),tv=device(value.device);W.need(this.isAllowed(),'unavailable');
      this.current={endpoint:pair,device:tv};this.mode='protected';return structuredClone(this.current);
    }catch{this.mode='unavailable';throw Object.assign(Error('pairing-storage-unavailable'),{code:'pairing-storage-unavailable'});}
  }
  async save(pair,tv){
    W.need(this.isAllowed(),'unavailable');const value={endpoint:W.endpoint(W.pairingURI(pair),{allowLoopback:this.allowLoopback}),device:device(tv)};
    this.current=value;
    if(!this.protected()){this.mode='session';return false;}
    try{
      const encrypted=this.safeStorage.encryptString(JSON.stringify(value));W.need(Buffer.isBuffer(encrypted)&&encrypted.length>0&&encrypted.length<=12288);
      W.need(this.isAllowed(),'unavailable');await this.store.set({[KEY]:{v:1,ciphertext:encrypted.toString('base64')}});W.need(this.isAllowed(),'unavailable');
      this.mode='protected';return true;
    }catch{this.mode='session';return false;}
  }
  async forget(){W.need(this.isAllowed(),'unavailable');await this.store.set({[KEY]:null});this.current=null;this.mode=this.protected()?'protected':'session';}
  clear(){this.current=null;}
  summary(){return{storage:this.mode,remembered:!!this.current,device:this.current?{...this.current.device}:null};}
}
module.exports={MouseTvPairing,KEY};
