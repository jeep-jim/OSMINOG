"""Read-only recheck of the published Windows update route. Fresh GitHub-hosted runner only."""
from pathlib import Path
import hashlib, json, os, subprocess, sys, urllib.request, importlib.util

WIN65 = 'bc84f63d98a1e0b6ec5458cb792f2a2cfeaf53d3'
BLOB = '56cd74adac8061c951e2d55ddd7a8927749ab22d'
NAME = 'Mouse-Browser-6.0.65-Windows-x64.exe'
SIZE = 121033602
SHA = 'aae7bd542e72140467feb0225b9f50c284a5ce87434c4866b9e3746e4d525688'
FEED = 'https://raw.githubusercontent.com/jeep-jim/OSMINOG-Releases/main/platforms/windows/mouse-x64/latest.json'
URL = 'https://github.com/jeep-jim/OSMINOG-Releases/releases/download/mouse-windows-v6.0.65-x64/' + NAME
SITE = 'https://mouse.black'
def check(ok, message):
    if not ok:
        raise RuntimeError(message)

def public_bytes(url, limit):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'Mouse-Browser'}), timeout=90) as r:
        check(r.status == 200 and r.url == url, 'Unexpected response or redirect for '+url)
        data = r.read(limit+1)
        check(0 < len(data) <= limit, 'Response too large')
        return data

def live_driver(source):
    # Use the exact approved click, app identity, install, restart and profile observers.
    # Remove ALL installer/metadata fixtures. The loopback tab only tests profile continuity.
    check(hashlib.sha256(source).hexdigest() == 'cac83c87f6b6b8ec8a1df3bdd6000f8c923c4372eea2d13a92c784b838e17862', 'Unexpected driver')
    s = source.decode()
    def cut(begin,end,insert=''):
        nonlocal s
        a=s.index(begin)
        b=s.index(end,a)
        s=s[:a]+insert+s[b:]
    cut('// Only fetch', 'const assert=', '// Read the existing Update state through the native bridge. No network redirection.\n')
    cut('function channelFor(', 'function injection(')
    cut(' const state={win:windows[0]', ' // Observe only', ''' const state={win:windows[0]};
 const temp=e.app.getPath('temp');
 state.temp=temp;
 state.before=fs.readdirSync(temp).filter(n=>n.startsWith('mouse-update-download-'));
''')
    cut('  const channel=channelFor', '  const reserve=')
    cut('  const code=fixtureTransport.', '  facts.oldProcess=', """  const code='('+injection.toString()+')('+JSON.stringify({profile:input.profile,fromVersion:FROM,updaterBlobSHA:UPDATER_BLOB,installerSha256:INSTALLER_SHA256})+')';
""")
    cut('  const state=()=>evaluate(client,', '  if(usesSettingsUpdate', '''  const state=()=>shell("MouseNative.update('state')");
''')
    cut('  facts.download=await evaluate(', "  await snapshot('ready')", """  const dir=await evaluate(client,'({temp:__mouse637Button.temp,before:__mouse637Button.before})');
  const fresh=(await fs.readdir(dir.temp)).filter(n=>/^mouse-update-download-[a-zA-Z0-9_-]+$/.test(n)&&!dir.before.includes(n));
  assert.equal(fresh.length,1,'Expected exactly one new native updater download directory');
  const file=path.join(dir.temp,fresh[0],input.candidate.name);
  const info=await fs.lstat(file);assert.ok(info.isFile()&&!info.isSymbolicLink());
  assert.equal(info.size,input.candidate.size);
  const sha256=await digest(file);assert.equal(sha256,input.candidate.sha256);
  facts.download={name:input.candidate.name,size:info.size,sha256};
  facts.publicChannelDownloadVerified=true;
""")
    cut('  assert.ok(facts.fixtureRequests.some', '  facts.ok=true;')
    cut('module.exports=', 'if(require.main')
    changes={
      'transportOnly:true':'liveNetwork:true',
      'let fixture,profileFixture':'let profileFixture',
      '[fixture,profileFixture]':'[profileFixture]',
      'CI-only fetch transport':'production public updater',
      'fixtureRequests:[]':'networkFixture:false',
      "validates downloaded candidate',60000":"validates downloaded candidate',310000",
      "discovers candidate');":"discovers candidate',45000);",
      "BUDGET=300000":"BUDGET=590000",
    }
    for old,new in changes.items():
        check(s.count(old)==1,old)
        s=s.replace(old,new)
    for bad in ['fixtureOrigin','fixtureRequests','fixtureTransport','attachTransport','this.fetcher','Updates.prototype']:
        check(bad not in s,'No updater modifications allowed')
    return s

def main():
    check(sys.platform=='win32' and os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('RUNNER_ENVIRONMENT')=='github-hosted' and os.environ['GITHUB_REPOSITORY']=='jeep-jim/OSMINOG','Hosted isolated Windows job required')
    tree=Path('source').resolve()
    check(subprocess.check_output(['git','rev-parse','HEAD'],cwd=tree,text=True).strip()==WIN65,'Unreviewed test source')
    temp=Path(os.environ['RUNNER_TEMP']).resolve()
    output=temp/'live-mouse-button'
    output.mkdir()
    report={'ok':False,'physicalUserDeviceVerified':False,'source':WIN65,'run':os.environ['GITHUB_RUN_ID'],'sha':os.environ['GITHUB_SHA'],'liveFeed':FEED,'phase':'website'}
    try:
        feed=public_bytes(FEED,65536)
        check(hashlib.sha1(b'blob '+str(len(feed)).encode()+b'\0'+feed).hexdigest()==BLOB,'Windows channel changed')
        meta=json.loads(feed)
        check((meta['version'],meta['source'],meta['size'],meta['url'],meta['digest'])==('6.0.65',WIN65,SIZE,URL,'sha256:'+SHA),'Unexpected update')
        catalog=json.loads(public_bytes(SITE+'/downloads.json',65536))
        row,=[r for r in catalog['files'] if r['platform']=='windows']
        check((row['version'],row['filename'],row['size'],row['sha256'],row['url'])==('6.0.65',NAME,SIZE,SHA,'/downloads/'+NAME),'Website mismatch')
        website=public_bytes(SITE+row['url'],SIZE)
        check(len(website)==SIZE and hashlib.sha256(website).hexdigest()==SHA,'Website EXE mismatch')
        package=temp/NAME
        with package.open('xb') as stream:stream.write(website)
        del website
        report.update(website=row,feedBlob=BLOB,phase='native')
        tools=tree/'tools'
        js=tools/'mouse665-windows-update-button.cjs'
        target=tools/'win65-live-button.cjs'
        with target.open('x',encoding='utf-8') as f:f.write(live_driver(js.read_bytes()))
        subprocess.run(['node','--check',str(target)],check=True)
        launcher=tools/'mouse665-windows-update-button.py'
        check(hashlib.sha256(launcher.read_bytes()).hexdigest()=='6c9687a21eb916ddb2d77773d178c46bb1dbbd9234bbb385e08007876b763a4c','Launcher changed')
        code=launcher.read_text(encoding='utf-8').replace(js.name,target.name).replace('child.wait(timeout=360)','child.wait(timeout=650)')
        live=tools/'win65-live-button.py'
        with live.open('x',encoding='utf-8') as f:f.write(code)
        spec=importlib.util.spec_from_file_location('win65',tools/'mouse665-windows-common.py')
        common=importlib.util.module_from_spec(spec)
        spec.loader.exec_module(common)
        env=common.owned_environment(temp/'live-mouse-profile',tree)
        env.update(MOUSE_656_SOURCE_SHA=WIN65,MOUSE_656_SOURCE_RUN='48992136132',MOUSE_656_SOURCE_ATTEMPT='1')
        subprocess.run([sys.executable,'-B',str(live),str(package)],cwd=output,env=env,check=True,timeout=1100)
        report.update(phase='readback')
        old=json.loads((output/'mouse-637-update-button.json').read_bytes())
        result=json.loads((output/'mouse-637-update-button-native.json').read_bytes())
        check(old['ok'] and old['differentProcesses'] and old['ownerSentinel']['preserved'] and old['native']['result']==result,'No fresh profile readback')
        check(old['oldWrite']['result']['version']=='6.0.56' and old['newRead']['result']['version']=='6.0.65','Wrong app version')
        check(result['ok'] and result['networkFixture'] is False and result['publicChannelDownloadVerified'] is True,'Missing live proof')
        check(result['download']==dict(name=NAME,size=SIZE,sha256=SHA) and result['available']['channel']=='static','Live package did not match web')
        clicks=[r['selector'] for r in result['nativeInputs'] if r['source']=='User32' and r['event']['trusted']]
        check(clicks==['#settings-button','#settings-sidebar-update','#update-download','#update-install'],'Missing trusted clicks')
        check(result['acknowledgement']['startupReady'] and result['acknowledgement']['version']=='6.0.65' and result['newProcess']['exit']['graceful'],'Unconfirmed restart')
        check(public_bytes(FEED,65536)==feed,'Channel changed during install')
        report.update(phase='complete',ok=True,fromVersion='6.0.56',toVersion='6.0.65',nativeInputs=clicks,download=result['download'],publicChannelDownloadVerified=True,profileReadBack=True,automaticRelaunch=True)
    finally:
        for name in ('mouse-637-update-button-native.json','mouse-637-update-button.json'):
            f=output/name
            if f.is_file():
                value=json.loads(f.read_bytes())
                report[name]={k:value.get(k) for k in ('ok','stage','elapsedMs','fromVersion','toVersion')}
                if value.get('error'):report[name]['error']=str(value['error'].get('message',''))[:256]
        (output/'summary.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        print(json.dumps(report,ensure_ascii=False))
if __name__=='__main__':main()
