'use strict';
// Run in the installed Electron runtime against files extracted by Electron's
// ASAR filesystem from the mounted DMG. All interactions are local fixtures.
const {app, BrowserWindow} = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mouse-control-electron-'));
app.setPath('userData', profile);
app.setPath('sessionData', profile);
const timeout = setTimeout(() => {console.error('Renderer test timeout'); app.exit(1);}, 60000);

async function verifyRenderer() {
  const check = (ok, msg) => {if (!ok) throw Error(msg);};
  const find = selector => document.querySelector(selector);
  const account = createMouseAccountUI({
    N:{account:async () => ({phase:'guest', available:true}), onAccount(){}},
    model:{locale:'ru', privateMode:false}, container:find('#account'), status(){}
  });
  await account.open();
  find('[data-account-mode="register"]').click();
  check(!find('#mouse-login-key') && !/активации владельца/i.test(document.body.textContent), 'Registration disclosure');
  find('[data-account-mode="login"]').click();
  const change = id => {
    const field = find('#mouse-login-id');
    field.value = id;
    field.dispatchEvent(new Event('input', {bubbles:true}));
  };
  change('1');
  const key = find('#mouse-login-key');
  check(key?.required && key.type === 'password' && key.autocomplete === 'off', 'Missing owner key');
  change('2');
  check(!find('#mouse-login-key'), 'Key shown to ordinary accounts');
  account.close();

  const tile = {id:'test', label:'Test', category:'Demo', url:'https://example.org/?offer=45', partner:true, icon:'T', campaign:''};
  const regions = [];
  const close = MouseTilesEditor.mount(find('#editor'), async (op, {country}) => {
    check(op === 'control-tiles', 'Unexpected editor request');
    regions.push(country);
    return {country, countries:[], tiles:[tile], clicks:{}, draft:null, history:[], inherited:country!=='*', publishedRevision:1, revision:1};
  });
  await Promise.resolve();
  const select = find('#editor select');
  check(select.options.length === 250 && select.value === '*' && find('.ct-mini'), 'Missing global preview');
  select.value = 'KZ';
  select.dispatchEvent(new Event('change'));
  await Promise.resolve();
  check(regions.join(',') === '*,KZ' && select.value === 'KZ', 'Region selection failed');
  close();

  const make = (tag, cls, text='') => {
    const element=document.createElement(tag);element.className=cls;element.textContent=text;return element;
  };
  let visited = '', analytics = 0;
  const recommendations = createMouseRecommendations({
    N:{start:async () => {++analytics;}}, locale:()=>'ru', tr:ru=>ru,
    make, button:(text,fn,cls)=>{const el=make('button',cls,text);el.onclick=fn;return el;},
    navigate:url=>{visited=url;}
  });
  const root=find('#home'), info={pane:'left'};
  recommendations.paint(root,info,{scope:'*',country:'KZ',revision:1,enabled:true,measure:false,tiles:[tile]});
  check(find('.recommendation-tag')?.textContent==='Партнёр', 'Missing partner disclosure');
  find('.recommendation-open').click();
  check(visited===tile.url && !analytics, 'Link or opt-out mismatch');
  recommendations.paint(root,info,{enabled:true,tiles:[]});
  check(!find('.home-recommendations') && find('.home-favorites'), 'Empty override damaged personal sites');
  return true;
}

app.whenReady().then(async () => {
  const archive=process.env.CONTROL_ASAR;
  assert.ok(path.isAbsolute(archive) && path.basename(archive)==='app.asar');
  const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  win.webContents.session.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']}, (_, done)=>done({cancel:true}));
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(
    '<!doctype html><html lang="ru"><body><section id="account"></section><section id="editor"></section><section id="home"><div class="home-favorites"></div></section></body></html>'));
  const html=fs.readFileSync(path.join(archive,'mouse/index.html'),'utf8');
  const required=['recommendation-countries.js','recommendations.js','control-ops.js','control-tiles.js','account-ui.js'];
  const files=[...html.matchAll(/<script src="([^"]+)"/g)].map(match=>match[1]).filter(file=>required.includes(file));
  assert.deepEqual([...files].sort(),required.sort());
  for(const file of files){
    const source=fs.readFileSync(path.join(archive,'mouse',file),'utf8');
    await win.webContents.executeJavaScript(source+'\n;void 0;');
  }
  assert.equal(await win.webContents.executeJavaScript('('+verifyRenderer.toString()+')()'),true);
  win.destroy();
  clearTimeout(timeout);
  console.log('MOUSE_CONTROL_ELECTRON_PASS');
  app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
