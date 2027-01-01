'use strict';

// The HTTP layer verifies the separate Control session, serializes edits and
// writes its audit record in the same transaction. Public reads never join a
// Mouse ID, device, activity log or draft. No third-party requests are made.
const {fail, record, integer} = require('./errors.cjs');
const {avatar} = require('./avatar.cjs');
const {isIP} = require('node:net');
const countries = new Set('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(' '));
const MAX_BYTES = 1024 * 1024;
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,48}$/.test(id) && !Object.hasOwn(Object.prototype, id);
function assert(ok) { if (!ok) fail('INVALID_REQUEST'); }
function checkCountry(country) { assert(country === '*' || countries.has(country)); }
function plain(s, max) {
  assert(typeof s === 'string' && [...s].length <= max && s.isWellFormed()
    && !/[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(s));
  return s.trim();
}
function destination(s) {
  assert(typeof s === 'string' && /^https:\/\/[^/?#@]+(?:[/?#]|$)/i.test(s) && s.length <= 2048
    && !/[<>\\\s\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(s));
  let url;
  try { url = new URL(s); } catch { fail('INVALID_REQUEST'); }
  const host = url.hostname;
  assert(url.protocol === 'https:' && !url.username && !url.password && !url.port && url.href.length <= 2048
    && !isIP(host) && host.length <= 253 && host.includes('.') && host.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))
    && !/\.(?:local|internal|lan|localhost|localdomain|home|arpa|onion)$/.test(host));
  return url.href;
}
function icon(value) {
  if (typeof value !== 'string' || !value.startsWith('data:')) return plain(value, 4);
  assert(value.startsWith('data:image/png;base64,') && value.length <= 10946 && Buffer.byteLength(value.slice(22), 'base64') <= 8192);
  // Existing bounded decoder validates CRCs, dimensions, decompressed bytes
  // and rejects metadata, HTML, SVG, external references and extra payloads.
  try { return avatar(value).avatar; } catch { fail('INVALID_REQUEST'); }
}
function validateTiles(tiles) {
  assert(Array.isArray(tiles) && Buffer.byteLength(JSON.stringify(tiles)) <= MAX_BYTES);
  const ids = new Set();
  const result = tiles.map(tile => {
    record(tile, ['id', 'label', 'url'], ['category', 'icon', 'campaign', 'partner']);
    const {id, category = '', campaign = '', partner = true} = tile;
    assert(validId(id) && !ids.has(id) && typeof partner === 'boolean');
    ids.add(id);
    const label = plain(tile.label, 64);
    assert(label);
    return {id, label, url: destination(tile.url), category: plain(category, 48), campaign: plain(campaign, 48),
      partner, icon: icon(tile.icon === undefined ? '' : tile.icon)};
  });
  assert(Buffer.byteLength(JSON.stringify(result)) <= MAX_BYTES);
  return result;
}
class Recommendations {
  constructor(service) {
    this.s = service;
    service.db.exec(`
      CREATE TABLE IF NOT EXISTS rec_catalog (
        country TEXT PRIMARY KEY, revision INTEGER NOT NULL, live INTEGER NOT NULL,
        tiles TEXT, draft TEXT
      ) STRICT;
      CREATE TABLE IF NOT EXISTS rec_history (
        country TEXT NOT NULL, revision INTEGER NOT NULL, at INTEGER NOT NULL,
        action TEXT NOT NULL, target_revision INTEGER, tiles TEXT,
        PRIMARY KEY(country, revision)
      ) STRICT;
      CREATE TABLE IF NOT EXISTS rec_counts (
        scope TEXT NOT NULL, revision INTEGER NOT NULL, id TEXT NOT NULL,
        country TEXT NOT NULL, clicks INTEGER NOT NULL,
        PRIMARY KEY(scope, revision, id, country)
      ) STRICT;
    `);
  }
  row(country) {
    checkCountry(country);
    return this.s.get('SELECT revision,live,tiles,draft FROM rec_catalog WHERE country=?', country)
      || {revision: 0, live: 0, tiles: null, draft: null};
  }
  effective(country, row = this.row(country)) {
    const scope = row.tiles === null ? '*' : country;
    const published = scope === country ? row : this.row(scope);
    return {country, scope, revision: published.live, tiles: JSON.parse(published.tiles || '[]')};
  }
  public(country) {
    const data = this.effective(country);
    // Keep originals in the editor/history. Never apply one region's links to another.
    const links=this.linksUntil>this.s.now()?this.eligibleLinks?.get(country):null;
    const direct=new Set(data.tiles.filter(t=>!t.partner&&t.campaign&&t.id==='site_'+t.campaign).map(t=>t.campaign));
    const active=new Map((links||[]).map(t=>[t.campaign,t.url]));
    data.tiles=data.tiles.filter(t=>!t.id.startsWith('admitad_')||active.has(t.campaign));
    for(const t of data.tiles)if(t.id==='admitad_'+t.campaign)t.url=active.get(t.campaign);
    if(direct.size){
      const urlById=active;
      data.tiles=data.tiles.filter(t=>!(t.id==='admitad_'+t.campaign&&direct.has(t.campaign)));
      for(const tile of data.tiles){
        const url=urlById.get(tile.campaign);
        if(!url||tile.partner||tile.id!=='site_'+tile.campaign)continue;
        const old=tile.url;
        tile.url=url;tile.partner=true;
        if(Buffer.byteLength(JSON.stringify(data.tiles))>MAX_BYTES){tile.url=old;tile.partner=false;}
      }
    }
    const descriptions=new Map((links||[]).filter(t=>t.copy).map(t=>[t.campaign,t]));
    let budget=MAX_BYTES-Buffer.byteLength(JSON.stringify(data.tiles));
    data.tiles=data.tiles.map(({id,label,url,category,icon,partner,campaign})=>{
      const out={id,label,url,category,icon,partner};
      const live=descriptions.get(campaign);
      if(live&&partner&&live.url===url){
        const size=Buffer.byteLength(JSON.stringify(live.copy));
        if(size<=budget){Object.assign(out,live.copy);budget-=size}
      }
      return out;
    });
    return data;
  }
  read(country) {
    const row = this.row(country), current = this.effective(country, row);
    const history = this.s.all('SELECT revision,at,action,target_revision AS targetRevision FROM rec_history WHERE country=? ORDER BY revision DESC LIMIT 24', country);
    const countries = this.s.all("SELECT country FROM rec_catalog WHERE country!='*' AND tiles IS NOT NULL ORDER BY country").map(item => item.country);
    const clicks = Object.fromEntries(this.s.all(country === '*'
      ? 'SELECT id,SUM(clicks) AS n FROM rec_counts WHERE scope=? AND revision=? GROUP BY id'
      : 'SELECT id,clicks AS n FROM rec_counts WHERE scope=? AND revision=? AND country=?',
    current.scope, current.revision, ...(country === '*' ? [] : [country])).map(item => [item.id, item.n]));
    return {country, revision: row.revision, publishedRevision: current.revision, inherited: country !== current.scope,
      draft: row.draft === null ? null : JSON.parse(row.draft), tiles: current.tiles, countries, history, clicks};
  }
  // Called synchronously inside the Control transaction. NULL means inherited,
  // while a published [] disables this country's tiles even with a global set.
  edit(country, body) {
    record(body, ['action', 'revision'], ['tiles', 'targetRevision']);
    const row = this.row(country), {action} = body;
    if (integer(body.revision, 0) !== row.revision) fail('RECOMMENDATIONS_CONFLICT', 409);
    const next = row.revision + 1;
    let tiles = row.tiles, draft = null, live = row.live;
    if (action === 'draft' || action === 'publish') {
      record(body, ['action', 'revision', 'tiles']);
      const serialized = JSON.stringify(validateTiles(body.tiles));
      if (action === 'draft') draft = serialized;
      else tiles = serialized;
    } else if (action === 'rollback') {
      record(body, ['action', 'revision', 'targetRevision']);
      const old = this.s.get('SELECT tiles FROM rec_history WHERE country=? AND revision=?', country, integer(body.targetRevision));
      assert(old && body.targetRevision !== row.live);
      tiles = old.tiles === null ? null : JSON.stringify(validateTiles(JSON.parse(old.tiles)));
    } else {
      record(body, ['action', 'revision']);
      assert(action === 'discard' || action === 'inherit' && country !== '*');
      if (action === 'inherit') tiles = null;
    }
    if (action !== 'draft' && action !== 'discard') {
      live = next;
      this.s.run('INSERT INTO rec_history(country,revision,at,action,target_revision,tiles) VALUES(?,?,?,?,?,?)',
        country, next, this.s.now(), action, body.targetRevision ?? null, tiles);
      this.s.run('DELETE FROM rec_history WHERE country=? AND revision NOT IN (SELECT revision FROM rec_history WHERE country=? ORDER BY revision DESC LIMIT 24)',country,country);
      this.s.run('DELETE FROM rec_counts WHERE scope=? AND revision NOT IN (SELECT revision FROM rec_history WHERE country=?)', country, country);
    }
    this.s.run(`INSERT INTO rec_catalog(country,revision,live,tiles,draft) VALUES(?,?,?,?,?)
      ON CONFLICT(country) DO UPDATE SET revision=excluded.revision,live=excluded.live,tiles=excluded.tiles,draft=excluded.draft`,
    country, next, live, tiles, draft);
    return this.read(country);
  }
  click(country, body, context) {
    record(body, ['id', 'revision', 'scope']);
    this.s.rates.take('recommendation-click', context?.ip || 'internal', 30, 60000);
    checkCountry(body.scope);
    assert(validId(body.id));
    const current = this.effective(country);
    if (integer(body.revision) !== current.revision || body.scope !== current.scope || !current.tiles.some(t => t.id === body.id))
      fail('RECOMMENDATIONS_CONFLICT', 409);
    // Aggregates only. A click is not a unique user, conversion or payout.
    this.s.run(`INSERT INTO rec_counts(scope,revision,id,country,clicks) VALUES(?,?,?,?,1)
      ON CONFLICT(scope,revision,id,country) DO UPDATE SET clicks=clicks+1`, current.scope,current.revision,body.id,country);
    return {ok:true};
  }
}
module.exports = {Recommendations, validateTiles, countries};
