'use strict';

// An explicitly opened LAN rendezvous. The QR contains a short-lived bearer
// secret; screen bytes use the existing encrypted, two-screen SAS protocol.
const {EventEmitter} = require('node:events');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomBytes, randomUUID, timingSafeEqual, createHash} = require('node:crypto');
const {PortCompanion} = require('./mouse-port-companion.cjs');
const {packageInfo, MAX_APK} = require('./mouse-port-install.cjs');
const {connectionPage} = require('./mouse-port-connect-page.cjs');
const TTL = 10 * 60 * 1000;
const need = (value, message = 'Недействительное сообщение телефона.') => { if (!value) throw Error(message); };
const exact = (value, fields) => value && !Array.isArray(value) && Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key));
function privateIPv4(value) {
  if (net.isIP(value) !== 4) return false;
  const [a,b] = value.split('.').map(Number);
  return a === 10 || a === 192 && b === 168 || a === 172 && b >= 16 && b <= 31;
}
function lanAddresses(interfaces = os.networkInterfaces()) {
  return Object.entries(interfaces).flatMap(([name, entries]) => /^(utun|tun|tap|docker|veth|virbr|bridge|lo)/i.test(name) ? [] : (entries || [])
    .filter(value => !value.internal && privateIPv4(value.address)).map(value => ({name, address: value.address})))
    .sort((a,b) => Number(!/^(en0|wlan|wi-?fi)/i.test(a.name)) - Number(!/^(en0|wlan|wi-?fi)/i.test(b.name)));
}
function listen(server, host) { return new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, host, () => { server.removeListener('error', reject); resolve(server.address().port); }); }); }
class ScreenFrames {
  constructor() { this.sequence = 0; this.current = null; this.configured = false; }
  accept(value) {
    if (value.type === 'screen-stop') { need(exact(value, ['type'])); this.current = null; this.configured = false; this.sequence = 0; return value; }
    if (value.type === 'screen-config') {
      need(exact(value, ['type','width','height','codec']) && value.codec === 'h264' && [value.width,value.height].every(v => Number.isInteger(v) && v > 0 && v <= 4096));
      need(!this.current); this.sequence = 0; this.configured = true; return {...value};
    }
    need(this.configured && exact(value, ['type','sequence','pts','key','config','part','parts','data']) && value.type === 'screen-frame');
    need(Number.isSafeInteger(value.sequence) && value.sequence === this.sequence + 1 && Number.isSafeInteger(value.pts) && value.pts >= 0 && typeof value.key === 'boolean' && typeof value.config === 'boolean');
    need(Number.isInteger(value.parts) && value.parts >= 1 && value.parts <= 43 && Number.isInteger(value.part) && value.part >= 0 && value.part < value.parts);
    need(typeof value.data === 'string' && /^[A-Za-z0-9_-]+$/.test(value.data) && value.data.length <= 65536);
    const data = Buffer.from(value.data, 'base64url'); need(data.length > 0 && data.length <= 49152 && data.toString('base64url') === value.data);
    if (!this.current) { need(value.part === 0); this.current = {sequence:value.sequence,pts:value.pts,key:value.key,config:value.config,parts:value.parts,chunks:[],bytes:0}; }
    const f = this.current;
    need(['sequence','pts','key','config','parts'].every(key => f[key] === value[key]) && value.part === f.chunks.length && f.bytes + data.length <= 2097152);
    f.chunks.push(data); f.bytes += data.length;
    if (f.chunks.length !== f.parts) return null;
    this.sequence = f.sequence; this.current = null;
    return {type:f.config ? 'config' : 'frame',pts:f.pts,keyFrame:f.key,data:Buffer.concat(f.chunks,f.bytes)};
  }
}
class PortLan extends EventEmitter {
  constructor({resourcesPath, directory, sign, homeApp = false, isAllowed = () => true, interfaces = os.networkInterfaces, listenServer = listen, companion = new PortCompanion(), now = Date.now} = {}) {
    super(); Object.assign(this,{resourcesPath,directory,sign,homeApp:homeApp===true,isAllowed,interfaces,listenServer,companion,now}); this.generation = 0; this.sockets = new Set(); this.pending = new Map(); this.value = {available:true,status:'idle',qrPayload:null,expiresAt:0,message:''};
    companion.on('change', value => { if (!this.active) return; this.value.companion = value; if (value.status === 'error') this.fail(value.message); else this.publish(); });
    companion.on('screen', value => { try {
      need(this.active && this.isAllowed());
      if (value.type === 'screen-config') { this.screenPaused = false; this.frames = new ScreenFrames(); }
      if (value.type === 'screen-frame' && this.screenPaused) return;
      const packet = this.frames.accept(value);
      if (value.type === 'screen-stop') this.screenPaused = true;
      if (packet) this.emit('screen', packet);
    } catch { this.fail('Видеопоток телефона прерван. Подключите телефон снова.'); } });
    companion.on('control', value => { if (!this.active) return; this.value.control = value; this.emit('control',value); this.publish(); });
    companion.on('display-state', value => { if (!this.active) return; this.value.display = value; this.emit('display-state',value); this.publish(); });
    companion.on('screen-state', value => { if (!this.active) return; this.value.screen = value;
      if (value.state !== 'streaming') { this.screenPaused = true; this.frames = new ScreenFrames(); }
      this.emit('screen-state',value); this.publish(); });
  }
  state() { return structuredClone(this.value); }
  publish() { this.emit('change', this.state()); return this.state(); }
  guard(ticket) { need(this.active && ticket === this.generation && this.isAllowed(), 'Подключение телефона отменено.'); }
  async start() {
    this.stop(); const ticket = this.generation; this.active = true; this.screenPaused = false; this.frames = new ScreenFrames(); this.value = {available:true,status:'preparing',qrPayload:null,expiresAt:0,message:'Подготавливаем Mouse…',companion:this.companion.state()}; this.publish();
    let output;
    try {
      const address = lanAddresses(this.interfaces())[0]?.address; need(address, 'Подключите Mac и телефон к одной сети Wi-Fi. Локальный адрес Mac не найден.');
      // New Mac connections install the signed integrated Android app from
      // Mouse's download page. The old locally signed companion is retained
      // only for callers explicitly using that compatibility route.
      if (!this.homeApp) {
      need(typeof this.sign === 'function' && path.isAbsolute(this.directory || ''), 'Подпись Mouse недоступна.');
      const info = await packageInfo(this.resourcesPath); this.guard(ticket);
      const dir = path.join(this.directory,'install'); await fs.mkdir(dir,{recursive:true,mode:0o700}); this.guard(ticket);
      output = path.join(dir,'port-lan-' + randomUUID() + '.apk');
      const signed = await this.sign({...info,outputApk:output,isAllowed:() => this.active && ticket === this.generation && this.isAllowed()}); this.guard(ticket);
      need(signed?.signedApk === output && Number.isSafeInteger(signed.bytes) && signed.bytes > 0 && signed.bytes <= MAX_APK + 1048576 && /^[a-f0-9]{64}$/.test(signed.sha256) && /^[a-f0-9]{64}$/.test(signed.certificateSha256) && signed.unsignedSha256 === info.expectedSha256, 'Не удалось проверить Mouse.');
      this.apk = await fs.readFile(output); this.guard(ticket); need(this.apk.length === signed.bytes && createHash('sha256').update(this.apk).digest('hex') === signed.sha256);
      }
      this.token = randomBytes(32).toString('hex'); this.address = address;
      this.tcp = net.createServer(socket => this.join(socket)); this.tcp.maxConnections = 8;
      this.tcpPort = await this.listenServer(this.tcp,address); this.guard(ticket);
      this.http = http.createServer((request,response) => this.serve(request,response)); this.http.maxConnections = 8; this.http.requestTimeout = 10000; this.http.headersTimeout = 10000;
      this.http.on('connection', socket => { this.sockets.add(socket); socket.on('close',()=>this.sockets.delete(socket)); });
      this.httpPort = await this.listenServer(this.http,address); this.guard(ticket);
      this.tcp.on('error',()=>this.fail('Не удалось открыть подключение по Wi-Fi.')); this.http.on('error',()=>this.fail('Страница подключения недоступна.'));
      this.value = {available:true,status:'awaiting',qrPayload:`http://${address}:${this.httpPort}/s/${this.token}#port=${this.tcpPort}`,expiresAt:this.now()+TTL,message:'Отсканируйте QR камерой телефона, скачайте Mouse и откройте его. Если приложение уже установлено, сканируйте QR внутри него.',companion:this.companion.state()};
      this.timer = setTimeout(()=>{ if (!this.claimed) this.fail('QR истёк. Нажмите «Подключить телефон», чтобы получить новый.'); else this.closeInvite(); },TTL); this.timer.unref?.(); return this.publish();
    } catch (error) { if (ticket === this.generation) this.fail(error.message); throw error; }
    finally { if (output) await fs.unlink(output).catch(()=>{}); }
  }
  serve(req,res) {
    const headers = {'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"};
    const prefix = `/s/${this.token}`;
    if (!this.active || !this.isAllowed() || !this.token || this.now() > this.value.expiresAt || req.headers.host !== `${this.address}:${this.httpPort}` || !['GET','HEAD'].includes(req.method) || ![prefix,prefix+'/Port.apk'].includes(req.url)) { res.writeHead(404,headers); res.end(); return; }
    if (req.url.endsWith('/Port.apk')) { if (this.homeApp || !this.apk) { res.writeHead(404,headers); res.end(); return; } res.writeHead(200,{...headers,'Content-Type':'application/vnd.android.package-archive','Content-Disposition':'attachment; filename="Mouse-Home-6.0.53.apk"','Content-Length':this.apk.length}); res.end(req.method === 'HEAD' ? undefined : this.apk); return; }
    const link = `mouse-port://connect?host=${this.address}&port=${this.tcpPort}&token=${this.token}`;
    const intent = `intent://connect?host=${this.address}&port=${this.tcpPort}&token=${this.token}#Intent;scheme=mouse-port;package=${this.homeApp ? 'black.mouse.home' : 'black.mouse.port'};end`;
    const page = connectionPage({prefix,link,intent,homeApp:this.homeApp,acceptLanguage:req.headers['accept-language']});
    res.writeHead(200,{...headers,'Content-Type':'text/html; charset=utf-8','Vary':'Accept-Language'}); res.end(req.method === 'HEAD' ? undefined : page);
  }
  join(socket) {
    this.sockets.add(socket); socket.on('error',()=>{}); socket.on('close',()=>this.sockets.delete(socket)); socket.setTimeout(5000,()=>socket.destroy());
    let buffer = Buffer.alloc(0);
    const read = data => { try {
      need(this.active && this.isAllowed() && !this.claimed && this.token && this.now() <= this.value.expiresAt); buffer = Buffer.concat([buffer,data]); need(buffer.length <= 4096);
      const end = buffer.indexOf(10); if (end < 0) return;
      const v = JSON.parse(buffer.subarray(0,end).toString('utf8')); need(exact(v,['v','type','token']) && v.v === 1 && v.type === 'join' && /^[a-f0-9]{64}$/.test(v.token) && timingSafeEqual(Buffer.from(v.token),Buffer.from(this.token)));
      need(end === buffer.length - 1); socket.removeListener('data',read); socket.setTimeout(0); socket.pause(); this.claimed = true; this.value.status = 'connected'; this.value.message = 'Подтвердите одинаковый код на телефоне и Mac.'; this.companion.accept(socket); this.publish();
    } catch { socket.destroy(); } }; socket.on('data',read);
  }
  approve(sas) { this.guard(this.generation); this.companion.approve(sas); return this.publish(); }
  ready() { this.guard(this.generation); this.companion.screenReady(); }
  input(command) { this.guard(this.generation); return this.companion.input(command); }
  resume() { this.guard(this.generation); return this.companion.screenResume(); }
  closeInvite() { this.token = null; this.apk?.fill(0); this.apk = null; this.http?.close(); this.tcp?.close(); this.value.qrPayload = null; this.value.expiresAt = 0; this.publish(); }
  fail(message) { this.stop(); this.value.status = 'error'; this.value.message = String(message || 'Подключение прервано.').slice(0,300); this.publish(); this.emit('ended',this.value.message); }
  stop() { this.active = false; this.generation++; clearTimeout(this.timer); this.timer = null; this.token = null; this.apk?.fill(0); this.apk = null; this.claimed = false; this.http?.close(); this.tcp?.close(); this.http = this.tcp = null; for (const socket of this.sockets) socket.destroy(); this.sockets.clear(); this.companion.stop('stopped'); this.value = {available:true,status:'idle',qrPayload:null,expiresAt:0,message:''}; return this.publish(); }
  dispose() { this.stop(); this.companion.dispose(); this.removeAllListeners(); }
}
module.exports = {PortLan,ScreenFrames,privateIPv4,lanAddresses,TTL};
