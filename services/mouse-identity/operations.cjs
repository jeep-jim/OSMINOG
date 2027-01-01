'use strict';
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {fail, record, integer} = require('./errors.cjs');
const DAY = 86400000;
const publicStats = '/var/www/mouse.black/metrics/download-stats.js';
const platforms = {macos: 'mac-arm64.dmg', windows: 'Windows-x64.exe', linux: 'Linux-x64.AppImage'};

// Read only published, anonymous installer counters. Never execute the JS wrapper,
// read access logs or enumerate files in a browser profile.
function downloads(now, file = publicStats) {
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const st = fs.fstatSync(fd);
    if (!st.isFile() || st.size > 256 * 1024) return null;
    const data = JSON.parse(/^window\.MOUSE_DOWNLOAD_STATS = (\{.*\});\s*$/.exec(fs.readFileSync(fd, 'utf8'))[1]);
    const updated = Date.parse(data.updatedAt), since = Date.parse(data.since);
    if (data.schema !== 1 || data.status !== 'active' || data.metric !== 'qualified_download_starts' ||
        !Number.isFinite(updated) || !Number.isFinite(since) || since > updated ||
        updated - now > 300000 || now - updated > 600000 || !Array.isArray(data.files) || data.files.length > 1024) return null;
    const totals = {}, seen = new Set();
    for (const x of data.files) {
      if (!Object.hasOwn(platforms,x.platform) || !/^\d+\.\d+\.\d+$/.test(x.version) ||
          x.filename !== 'Mouse-Browser-' + x.version + '-' + platforms[x.platform] || seen.has(x.filename) ||
          !Number.isSafeInteger(x.count) || x.count < 0) return null;
      seen.add(x.filename);
      totals[x.platform] = (totals[x.platform] || 0) + x.count;
      if (!Number.isSafeInteger(totals[x.platform])) return null;
    }
    return seen.size ? {since,updated,totals} : null;
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}
class Operations {
  constructor(service) {
    this.s = service;
    this.s.db.exec(`
      CREATE TABLE IF NOT EXISTS mouse_rights (
        id INTEGER PRIMARY KEY REFERENCES accounts(id) CHECK(id>1),
        blocked INTEGER NOT NULL DEFAULT 0 CHECK(blocked IN(0,1)),
        plan TEXT NOT NULL DEFAULT 'free' CHECK(plan IN('free','pro','unlimited')),
        cheese INTEGER NOT NULL DEFAULT 0 CHECK(cheese>=0),
        revision INTEGER NOT NULL DEFAULT 0,
        can_view_control INTEGER NOT NULL DEFAULT 0 CHECK(can_view_control IN(0,1))
      ) STRICT;
      CREATE TABLE IF NOT EXISTS mouse_usage (
        day INTEGER NOT NULL, id INTEGER NOT NULL REFERENCES accounts(id) CHECK(id>1),
        logins INTEGER NOT NULL, refreshes INTEGER NOT NULL, last_at INTEGER NOT NULL, PRIMARY KEY(day,id)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS mouse_changes (
        request TEXT PRIMARY KEY, id INTEGER NOT NULL REFERENCES accounts(id) CHECK(id>1),
        kind TEXT NOT NULL, detail TEXT NOT NULL, at INTEGER NOT NULL, fingerprint TEXT NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS mouse_changes_id ON mouse_changes(id,at);
      CREATE TABLE IF NOT EXISTS mouse_notices (
        seq INTEGER PRIMARY KEY, id INTEGER NOT NULL REFERENCES accounts(id) CHECK(id>1),
        at INTEGER NOT NULL, text TEXT NOT NULL
      ) STRICT;
      CREATE INDEX IF NOT EXISTS mouse_notices_id ON mouse_notices(id,seq);
    `);
    if (!this.s.all('PRAGMA table_info(mouse_rights)').some(column => column.name === 'can_view_control')) {
      this.s.db.exec('ALTER TABLE mouse_rights ADD COLUMN can_view_control INTEGER NOT NULL DEFAULT 0 CHECK(can_view_control IN(0,1))');
    }
    this.s.run("INSERT OR IGNORE INTO meta(key,value) VALUES('usageStart',?)", String(this.s.now()));
    this.lastPrune = null;
  }
  blocked(id) { return id === 1 || !!this.s.get('SELECT blocked FROM mouse_rights WHERE id=?',id)?.blocked; }
  activity(id, kind) {
    if (id <= 1 || !['login','refresh'].includes(kind)) return;
    const at = this.s.now(), day = Math.floor(at / DAY);
    if (day !== this.lastPrune) {
      this.s.run('DELETE FROM mouse_usage WHERE day<?',day-29);
      this.s.run('DELETE FROM mouse_notices WHERE at<?',at-90*DAY);
      this.lastPrune = day;
    }
    this.s.run('INSERT INTO mouse_usage VALUES(?,?,?,?,?) ON CONFLICT(day,id) DO UPDATE SET logins=logins+excluded.logins,refreshes=refreshes+excluded.refreshes,last_at=excluded.last_at',
      day, id, Number(kind==='login'), Number(kind==='refresh'), at);
  }
  overview() {
    const s = this.s, now = s.now(), today = Math.floor(now/DAY), begin = today - 29;
    const start = Number(s.get("SELECT value FROM meta WHERE key='usageStart'").value);
    const usage = new Map(s.all('SELECT day,count(*) AS active,sum(logins) AS logins,sum(refreshes) AS refreshes FROM mouse_usage WHERE day>=? GROUP BY day',begin).map(r=>[r.day,r]));
    const created = new Map(s.all("SELECT CAST(created_at/86400000 AS INTEGER) AS day,count(*) AS n FROM accounts WHERE id>1 AND status='active' AND created_at>=? GROUP BY day",begin*DAY).map(r=>[r.day,r.n]));
    const days = Array.from({length:30}, (_,i)=>{
      const day = begin+i, data = usage.get(day);
      const count = key => day < Math.floor(start / DAY) ? null : data?.[key] || 0;
      return {day:day*DAY, registered:created.get(day)||0,active:count('active'), logins:count('logins'), refreshes:count('refreshes')};
    });
    const recent = s.all('SELECT id,max(last_at) AS at FROM mouse_usage WHERE day>=? GROUP BY id ORDER BY at DESC,id LIMIT 20',begin);
    const plans = s.get("SELECT count(*) FILTER (WHERE plan='pro') AS pro,count(*) FILTER (WHERE plan='unlimited') AS unlimited, count(*) FILTER (WHERE blocked=1) AS blocked,coalesce(sum(cheese),0) AS cheese FROM mouse_rights");
    const online=new Set([...s.presence.values()].filter(x=>x.expiresAt>now&&x.accountId>1).map(x=>x.accountId)).size;
    const traffic=s.all('SELECT country,SUM(clicks) AS hits FROM rec_counts GROUP BY country ORDER BY hits DESC LIMIT 8');
    const clicks=s.get('SELECT COALESCE(SUM(clicks),0) n FROM rec_counts').n;
    return {now,start,days,recent,plans,online,traffic,clicks,downloads:downloads(now)};
  }
  rights(id) {
    const value = this.s.get('SELECT id,blocked,plan,cheese,revision,can_view_control AS canViewControl FROM mouse_rights WHERE id=?',id) ||
      {id, blocked:0, plan:'free',cheese:0,revision:0,canViewControl:0};
    return {...value,canViewControl:!!value.canViewControl};
  }
  requireView(auth) {
    const {account} = this.s.current(auth);
    if (!this.rights(account.id).canViewControl || !this.s.control.ownerName()) fail('CONTROL_VIEW_DENIED',403);
    return account;
  }
  benefits(auth) {
    const {account} = this.s.current(auth);
    const {id,plan,cheese,canViewControl} = this.rights(integer(account.id,2));
    const notices = this.s.all('SELECT seq,at,text FROM mouse_notices WHERE id=? AND at>=? ORDER BY seq DESC LIMIT 20',id,this.s.now()-90*DAY);
    return {id,plan,cheese,canViewControl,notices};
  }
  user(body) {
    record(body,['id']);
    const id = integer(body.id,2), s = this.s;
    const account = s.get("SELECT created_at AS createdAt FROM accounts WHERE id=? AND status='active'",id);
    if (!account) fail('ACCOUNT_NOT_FOUND',404);
    const rights = this.rights(id);
    const stats = s.get('SELECT max(last_at) AS lastAt, count(*) AS days,coalesce(sum(logins),0) AS logins,coalesce(sum(refreshes),0) AS refreshes FROM mouse_usage WHERE id=? AND day>=?',id,Math.floor(s.now()/DAY)-29);
    const history = s.all('SELECT at,kind,detail FROM mouse_changes WHERE id=? ORDER BY at DESC,rowid DESC LIMIT 20',id);
    return {...rights,blocked:!!rights.blocked,...account,...stats,history};
  }
  operate(body,session) {
    this.s.control.requireSession(session);
    record(body,['id','revision','request','action','value']);
    const {id,revision,request,action,value} = body;
    integer(id,2); integer(revision,0);
    if (typeof request !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(request)) fail('INVALID_REQUEST');
    if (action==='cheese') integer(value,1,1000000);
    else if (action==='plan') { if (!['free','pro','unlimited'].includes(value)) fail('INVALID_REQUEST'); }
    else if (action==='block' || action==='control-view') { if (typeof value !== 'boolean') fail('INVALID_REQUEST'); }
    else if (action==='message') {
      if (typeof value !== 'string' || !value.trim() || value.length > 2000 || /[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(value)) fail('INVALID_REQUEST');
    } else fail('INVALID_REQUEST');
    const s=this.s, at=s.now();
    const fingerprint = createHash('sha256').update(JSON.stringify([id,revision,action,value])).digest('hex');
    return s.transaction(()=>{
      const prior = s.get('SELECT fingerprint FROM mouse_changes WHERE request=?',request);
      if (prior && prior.fingerprint !== fingerprint) fail('REQUEST_CONFLICT',409);
      const user = this.user({id});
      if (prior) return user;
      if (user.revision !== revision) fail('REVISION_CONFLICT',409);
      s.run('INSERT OR IGNORE INTO mouse_rights(id) VALUES(?)',id);
      if (action==='cheese') {
        integer(user.cheese+value,1,1000000000);
        s.run('UPDATE mouse_rights SET cheese=cheese+? WHERE id=?',value,id);
      } else if (action==='plan') s.run('UPDATE mouse_rights SET plan=? WHERE id=?',value,id);
      else if (action==='control-view') s.run('UPDATE mouse_rights SET can_view_control=? WHERE id=?',Number(value),id);
      else if (action==='block') {
        s.run('UPDATE mouse_rights SET blocked=? WHERE id=?',Number(value),id);
        if (value) {
          s.run('UPDATE sessions SET revoked_at=? WHERE account_id=? AND revoked_at IS NULL',at,id);
          s.clearAddressing(id);
        }
      } else {
        if (user.blocked) fail('ACCOUNT_BLOCKED',409);
        s.run('INSERT INTO mouse_notices(id,at,text) VALUES(?,?,?)',id,at,value.trim());
        s.run('DELETE FROM mouse_notices WHERE id=? AND seq NOT IN (SELECT seq FROM mouse_notices WHERE id=? ORDER BY seq DESC LIMIT 20)',id,id);
      }
      s.run('UPDATE mouse_rights SET revision=revision+1 WHERE id=?',id);
      s.run('INSERT INTO mouse_changes VALUES(?,?,?,?,?,?)',request,id,action,action==='message'?'':String(value),at,fingerprint);
      s.control.audit('operation');
      return this.user({id});
    });
  }
}
module.exports={Operations,downloads};
