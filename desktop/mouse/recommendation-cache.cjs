'use strict';

const {isIP} = require('node:net');
const countries = require('./recommendation-countries.js');
const KEY = 'mouseRecommendationsV1';
const isCountry = code => code === '*' || countries.includes(code);
const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,48}$/.test(id) && !Object.hasOwn(Object.prototype, id);
const plain = (value, n) => typeof value === 'string' && [...value].length <= n && value.isWellFormed()
  && !/[<>\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
function visibleUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  let u;
  try { u = new URL(value); } catch { return false; }
  const host = u.hostname;
  return u.href === value && u.protocol === 'https:' && !u.username && !u.password && !u.port
    && !isIP(host) && host.length <= 253 && host.includes('.') && host.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))
    && !/\.(?:local|internal|lan|localhost|localdomain|home|arpa|onion)$/.test(host);
}
function image(value) {
  if (plain(value, 4)) return true;
  if (typeof value !== 'string' || value.length > 10946 || !/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(value)) return false;
  const bytes = Buffer.from(value.slice(22), 'base64');
  return bytes.length >= 57 && bytes.length <= 8192 && bytes.toString('ascii',12,16) === 'IHDR'
    && [bytes.readUInt32BE(16), bytes.readUInt32BE(20)].every(n => n > 0 && n <= 256);
}
// Validate the disk cache exactly as we do a network response. Invalid data
// never clears a valid copy. No remotely supplied markup or image URLs.
function unpack(data, country) {
  if (!data || data.country !== country || !isCountry(country) || !['*',country].includes(data.scope)
      || !Number.isSafeInteger(data.revision) || data.revision < 0 || !Array.isArray(data.tiles)
      || data.tiles.length && !data.revision
      || Buffer.byteLength(JSON.stringify(data.tiles)) > 1024 * 1024) return null;
  const ids = new Set(), tiles = [];
  for (const tile of data.tiles) {
    if (!tile || !validId(tile.id) || ids.has(tile.id) || !plain(tile.label,64) || !tile.label.trim()
      || !plain(tile.category,48) || !visibleUrl(tile.url) || typeof tile.partner !== 'boolean' || !image(tile.icon)) return null;
    const {id,label,category,url,icon,partner} = tile;
    const out={id,label,category,url,icon,partner};
    if(plain(tile.description,200) && typeof tile.descriptionLanguage==='string' && /^[a-z]{2,3}$/.test(tile.descriptionLanguage)){
      out.description=tile.description;out.descriptionLanguage=tile.descriptionLanguage;
    }
    ids.add(id);tiles.push(out);
  }
  return {country,scope:data.scope,revision:data.revision,tiles};
}
function systemCountry(app) {
  try {
    const code = app.getLocaleCountryCode?.()?.toUpperCase();
    if (isCountry(code)) return code;
  } catch {}
  return '*';
}
  const groups=[
    ['Search','Поиск','Google google.com|Bing bing.com|DuckDuckGo duckduckgo.com|Brave search.brave.com'],
    ['Video','Видео','YouTube youtube.com|Vimeo vimeo.com|Twitch twitch.tv|Dailymotion dailymotion.com'],
    ['Knowledge','Знания','Wikipedia wikipedia.org|Wiktionary wiktionary.org|Khan_Academy khanacademy.org|TED ted.com|Coursera coursera.org|edX edx.org|Duolingo duolingo.com|Open_Library openlibrary.org'],
    ['Communication','Общение','Telegram web.telegram.org|WhatsApp web.whatsapp.com|Discord discord.com|Reddit reddit.com|Zoom zoom.us|Meet meet.google.com'],
    ['AI','ИИ','ChatGPT chatgpt.com|Claude claude.ai|Gemini gemini.google.com|DeepSeek chat.deepseek.com|Perplexity perplexity.ai|Hugging_Face huggingface.co'],
    ['Work','Работа','Docs docs.google.com|Notion notion.so|Trello trello.com|Slack slack.com|Dropbox dropbox.com|Drive drive.google.com|Microsoft_365 microsoft365.com|Asana asana.com'],
    ['Development','Разработка','GitHub github.com|GitLab gitlab.com|MDN developer.mozilla.org|Stack_Overflow stackoverflow.com|npm npmjs.com|CodePen codepen.io'],
    ['Design','Дизайн','Figma figma.com|Canva canva.com|Behance behance.net|Dribbble dribbble.com|Unsplash unsplash.com|Pexels pexels.com'],
    ['Music','Музыка','Spotify spotify.com|SoundCloud soundcloud.com|Bandcamp bandcamp.com|Deezer deezer.com'],
    ['Travel','Путешествия','OpenStreetMap openstreetmap.org|Google_Maps maps.google.com|Booking.com booking.com|Tripadvisor tripadvisor.com|Airbnb airbnb.com'],
    ['Shopping','Покупки','Amazon amazon.com|eBay ebay.com|AliExpress aliexpress.com|Etsy etsy.com']
  ];
async function createCatalog({app,store,origin,request,notify,isAvailable=()=>true,now=Date.now}) {
  const saved = (await store.get(KEY))[KEY] || {};
  let country = isCountry(saved.country) ? saved.country : systemCountry(app);
  let enabled = saved.enabled !== false, measure = saved.measure === true;
  const hidden = new Set((Array.isArray(saved.hidden) ? saved.hidden : []).filter(x => typeof x === 'string'
    && /^(?:\*|[A-Z]{2}):[a-zA-Z0-9_-]{1,48}$/.test(x)).slice(-4096));
  let cache = unpack(saved.cache, country), disposed = false, next = 0, fetching = null;
  const canLoad = () => !disposed && enabled && isAvailable();
  const endpoint = () => '/v1/accounts/recommendations/' + (country === '*' ? 'global' : country.toLowerCase());
  // Editorial links are direct. Never attribute them to an affiliate campaign.
  let interests=measure&&Array.isArray(saved.interests)?saved.interests.filter(x=>typeof x==='string').slice(-64):[];
  const key = id => (id.startsWith('direct_')?'*':cache?.scope||'*') + ':' + id;
  function feed(){
    if(!enabled)return [];
    const remote=(cache?.tiles||[]).filter(t=>t.partner===true);
    const hosts=new Set(remote.map(t=>new URL(t.url).hostname.replace(/^www\./,'')));
    const local=groups.flatMap(([category,ru,items])=>items.split('|').map(pair=>{
      const [name,host]=pair.split(' ');
      return {id:'direct_'+host.replaceAll('.','_'),label:name.replaceAll('_',' '),url:'https://'+host+'/',icon:'',category,ru,partner:false};
    }).filter(t=>!hosts.has(new URL(t.url).hostname)));
    const scores=new Map();
    for(const category of interests)scores.set(category,(scores.get(category)||0)+1);
    return [...remote,...local].filter(t=>!hidden.has(key(t.id))).sort((a,b)=>(scores.get(b.category)||0)-(scores.get(a.category)||0));
  }
  const state = () => ({enabled,measure,country,hiddenCount:hidden.size,scope:cache?.scope,
    revision:cache?.revision,tiles:feed()});
  const save = () => store.set({[KEY]:{country,enabled,measure,hidden:[...hidden],cache,interests}});
  const cancel = () => { fetching?.abort(); fetching = null; next = 0; };
  async function update(force=false) {
    if (!canLoad()) return;
    if (force) cancel();
    if (fetching || now() < next) return;
    const task = fetching = new AbortController();
    next = now() + 60_000;
    try {
      const result = await request({method:'GET',origin,pathname:endpoint(),signal:task.signal,timeout:5000});
      if (!canLoad() || task !== fetching) return;
      const valid = unpack(result, country);
      if (!valid || cache?.scope === valid.scope && valid.revision < cache.revision) return;
      next = now() + 5 * 60_000;
      if (cache?.scope === valid.scope && cache.revision === valid.revision && JSON.stringify(cache.tiles) === JSON.stringify(valid.tiles)) return;
      cache = valid;
      await save();
      if (canLoad() && task === fetching) notify();
    } catch { /* offline or unrecognized server; retain the last good copy */ }
    finally { if (task === fetching) fetching = null; }
  }
  async function change(action, args) {
    if (disposed || !isAvailable()) return false;
    const {id,scope,revision} = args;
    if (action === 'visit' || action === 'hide') {
      if (!enabled || scope !== cache?.scope || revision !== cache?.revision
          || !state().tiles.some(t => t.id === id)) return false;
      if (action === 'visit') {
        if(measure){
          const tile=feed().find(t=>t.id===id);
          interests=[...interests,tile.category].slice(-64);
          await save();
          if(tile.ru||scope!==cache?.scope||revision!==cache?.revision||!measure||!canLoad())return true;
        }
        if (measure) void request({method:'POST',origin,pathname:endpoint()+'/click',body:{id,scope,revision},timeout:3000}).catch(()=>{});
        return true;
      }
      if (hidden.size >= 4096) hidden.delete(hidden.values().next().value);
      hidden.add(key(id));
    } else if (action === 'restore') hidden.clear();
    else if (action === 'region' && isCountry(args.country)) {
      if (country !== args.country) { cancel(); country = args.country; cache = null; }
    } else if (action === 'show' && typeof args.enabled === 'boolean') {
      enabled = args.enabled;
      if (!enabled) cancel();
    } else if (action === 'analytics' && typeof args.measure === 'boolean') {measure = args.measure;if(!measure)interests=[];}
    else throw Error('Некорректные настройки рекомендаций');
    await save();
    if (isAvailable() && !disposed) { notify(); void update(); }
    return true;
  }
  return {state,change,update,dispose(){disposed=true;cancel();}};
}
module.exports = {createCatalog, unpack, KEY};
