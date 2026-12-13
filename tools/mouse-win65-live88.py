"""Read-only recheck of the published Windows update route. Fresh GitHub-hosted runner only."""
from pathlib import Path
import hashlib, json, os, subprocess, sys, urllib.request, importlib.util

import re, tempfile, time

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
    # The versioned source materializer verifies all original driver templates.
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


WIN56_SHA = 'baa29c268f0dbe51eea00318dfb4e0529e042a2eae4e6173e0d4f88013fafb3a'
WIN56_SIZE = 123386906
WIN56_SOURCE = 'c258f519821f5d3240463145c27f5c893dbf83a2'


def direct_from_56(driver, work, launcher):
    # The older renderer used a single tone bank. Avatar selection first
    # appears on the new side of this transition, just as in the approved 56/65 run.
    for suffix in ('profile-upgrade.cjs', 'appearance-upgrade.cjs', 'fixture.py'):
        file = 'mouse665-windows-' + suffix
        template = (driver.TOOLS / file).read_bytes().replace(b'\r\n', b'\n')
        check(hashlib.sha256(template).hexdigest() == driver.TEMPLATES[suffix], 'Unexpected original template')
        text = template.decode().replace('6.0.65', driver.CURRENT)
        if suffix == 'fixture.py':
            text = driver.substitute(text, "(665, '6.0.88')", "(688, '6.0.88')")
            text = driver.substitute(text, 'mouse-665-native-welcome.json', 'mouse-688-native-welcome.json')
        (work / file).write_bytes(text.encode())
    for file in [work / 'mouse665-windows-upgrade.py', launcher.with_suffix('.cjs')]:
        text = file.read_text(encoding='utf-8').replace(driver.PREVIOUS, '6.0.56')
        for original, replacement in ((driver.SHA, WIN56_SHA), (driver.SOURCE, WIN56_SOURCE), (str(driver.SIZE), str(WIN56_SIZE))):
            text = driver.substitute(text, original, replacement)
        file.write_bytes(text.encode())
    launcher.write_bytes(launcher.read_bytes().replace(b'Windows65', b'Windows56'))
    old = driver.load(launcher).U
    baseline = old.BASELINES['win32']
    check(old.OLD_VERSION == '6.0.56' and old.VERSION == driver.CURRENT
          and baseline['sha256'] == WIN56_SHA and baseline['size'] == WIN56_SIZE
          and baseline['source'] == WIN56_SOURCE, 'Predecessor 56 differs')
    check56 = """
const assert = require('node:assert/strict');
const b = require('./mouse665-windows-update-button.cjs');
const p = require('./mouse665-windows-profile-upgrade.cjs');
const a = require('./mouse665-windows-appearance-upgrade.cjs');
assert.deepEqual(b.versionFor('win32'), JSON.parse(process.argv[1]));
assert.equal(b.usesSettingsUpdate('6.0.56'), true);
assert.equal(p.validateProfileVersion('6.0.56','win32'), '6.0.56');
assert.equal(a.begin('mouse-637-update-button-profile','write','6.0.56').predecessorSource,b.versionFor('win32').source);
assert.equal(a.begin('mouse-637-update-button-profile','read','6.0.88').version,'6.0.88');
"""
    predecessor = {'source': WIN56_SOURCE, 'size': WIN56_SIZE, 'sha256': WIN56_SHA, 'from': '6.0.56', 'to': driver.CURRENT}
    subprocess.run(['node', '-e', check56, json.dumps(predecessor)], check=True, cwd=work, timeout=20)


def prepare(tree, work, previous):
    spec = importlib.util.spec_from_file_location('win88', Path(__file__).with_name('mouse-win65-upgrade88.py'))
    driver = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(driver)
    driver.TOOLS = tree / "tools"
    check(driver.PREVIOUS == '6.0.65' and driver.CURRENT == '6.0.88', 'Unexpected driver platform')
    launcher = driver.materialize(work)
    # Early test drivers did not stage the observer's dynamic sibling.
    observer = work / 'mouse-windows-verify.py'
    original = (tree / 'tools/mouse-windows-verify.py').read_bytes()
    if not observer.exists():
        observer.write_bytes(original)
    check(observer.read_bytes() == original, 'Unexpected User32 observer')
    check(callable(driver.load(observer).user32), 'Invalid User32 observer')
    driver.verify_driver(work, launcher)
    check(previous in ('6.0.56', '6.0.65'), 'Unexpected installed release')
    if previous == '6.0.56':
        direct_from_56(driver, work, launcher)
    probe = work / 'mouse665-windows-profile-upgrade.cjs'
    probe.write_bytes(probe.read_bytes().replace(b"String(stderr).slice(-8000)", b"String(stderr||stdout||error.message).slice(-8000)"))
    js = launcher.with_suffix('.cjs')
    live = live_driver(js.read_bytes())
    js.write_bytes(live.encode())
    subprocess.run(['node', '--check', str(js)], check=True, timeout=20)
    code = driver.substitute(launcher.read_text(encoding='utf-8'), 'child.wait(timeout=360)', 'child.wait(timeout=650)')
    launcher.write_bytes(code.encode())
    return driver, launcher


def main():
    check(sys.platform == 'win32' and os.environ.get('GITHUB_ACTIONS') == 'true'
          and os.environ.get('RUNNER_ENVIRONMENT') == 'github-hosted'
          and os.environ.get('GITHUB_REPOSITORY') == 'jeep-jim/OSMINOG', 'Hosted isolated Windows job required')
    previous = os.environ['MOUSE_WIN88_FROM']
    source, sha = os.environ['MOUSE_WIN88_SOURCE'], os.environ['MOUSE_WIN88_SHA256']
    size = int(os.environ['MOUSE_WIN88_SIZE'])
    check(re.fullmatch('[a-f0-9]{40}', source) and re.fullmatch('[a-f0-9]{64}', sha)
          and 50 * 1024**2 <= size <= 512 * 1024**2, 'Pin the exact accepted source and package first')
    tree = Path('source').resolve()
    check(subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=tree, text=True).strip() == source, 'Unexpected source')
    temp = Path(os.environ['RUNNER_TEMP']).resolve()
    output = temp / 'live-mouse-button'
    output.mkdir()
    report = dict(ok=False, physicalUserDeviceVerified=False, source=source, run=os.environ['GITHUB_RUN_ID'],
                  sha=os.environ['GITHUB_SHA'], phase='driver', fromVersion=previous, toVersion='6.0.88')
    try:
        with tempfile.TemporaryDirectory(dir=temp, prefix='live-mouse88-') as tmp:
            work = Path(tmp)
            driver, launcher = prepare(tree, work, previous)
            report.update(phase='channel', liveFeed=driver.FEED)
            end = time.monotonic() + 570
            while True:
                feed = public_bytes(driver.FEED, 65536)
                meta = json.loads(feed)
                catalog = json.loads(public_bytes(SITE + '/downloads.json', 65536))
                row, = [r for r in catalog['files'] if r['platform'] == 'windows']
                if '6.0.87' not in (row['version'], meta['version']):
                    break
                check(time.monotonic() < end, 'Older version still present on public delivery')
                print('Waiting for public catalog propagation',meta['version'],row['version'],flush=True)
                time.sleep(20)
            check((meta['version'], meta['platform'], meta['arch'], meta['source'], meta['size'], meta['url'], meta['digest']) ==
                  ('6.0.88', 'win32', 'x64', source, size, driver.URL, 'sha256:' + sha), 'Unexpected public update')
            report.update(phase='website', feedBlob=hashlib.sha1(b'blob ' + str(len(feed)).encode() + b'\0' + feed).hexdigest())
            catalog = json.loads(public_bytes(SITE + '/downloads.json', 65536))
            row, = [r for r in catalog['files'] if r['platform'] == 'windows']
            check((row['version'], row['filename'], row['size'], row['sha256'], row['url']) ==
                  ('6.0.88', driver.NAME, size, sha, '/downloads/' + driver.NAME), 'Website mismatch')
            website = public_bytes(SITE + row['url'], size)
            check(len(website) == size and hashlib.sha256(website).hexdigest() == sha, 'Website EXE mismatch')
            package = temp / driver.NAME
            with package.open('xb') as stream:
                stream.write(website)
            del website
            report.update(website=row, phase='native')
            common = driver.load(tree / 'tools/mouse665-windows-common.py')
            env = common.owned_environment(work / 'driver-profile', tree)
            env.pop('MOUSE_656_NATIVE_WELCOME', None)
            env.update(MOUSE_656_SOURCE_SHA=source, MOUSE_656_SOURCE_RUN=str(meta.get('sourceRun', os.environ['GITHUB_RUN_ID'])),
                       MOUSE_656_SOURCE_ATTEMPT=str(meta.get('sourceAttempt', os.environ['GITHUB_RUN_ATTEMPT'])))
            subprocess.run([sys.executable, '-B', str(launcher), str(package)], cwd=output, env=env, check=True, timeout=1200)
            report.update(phase='readback')
            raw = json.loads((output / 'mouse-637-update-button.json').read_bytes())
            native = json.loads((output / 'mouse-637-update-button-native.json').read_bytes())
            check(raw['ok'] and raw['differentProcesses'] and raw['ownerSentinel']['preserved']
                  and raw['native']['result'] == native and raw['baseline']['sha256'] == (WIN56_SHA if previous == '6.0.56' else driver.SHA), 'No fresh profile readback')
            before, after = raw['oldWrite']['result'], raw['newRead']['result']
            check((before['version'], after['version']) == (previous, '6.0.88')
                  and after['avatarStartup']['ready']
                  and (previous == '6.0.56' or (before['avatarStartup']['ready'] and not after['avatarStartup']['required'])), 'Unexpected profile startup')
            fields = ['cookiePreserved', 'localStoragePreserved', 'bookmarkPreserved', 'tabPreserved', 'preferencesPreserved']
            check(before['profile'] == after['profile'] and all(after['profile'][key] for key in fields),
                  'Persisted browser state differs')
            check(native['ok'] and native['networkFixture'] is False and native['publicChannelDownloadVerified'] is True,
                  'Missing live proof')
            check(native['download'] == dict(name=driver.NAME, size=size, sha256=sha)
                  and native['available']['channel'] == 'static', 'Live package did not match web')
            clicks = [r['selector'] for r in native['nativeInputs'] if r['source'] == 'User32' and r['event']['trusted']]
            check(clicks == driver.STEPS, 'Missing trusted clicks')
            ack = native['acknowledgement']
            check(ack['startupReady'] and ack['receiptRemoved'] and ack['version'] == '6.0.88'
                  and native['newProcess']['exit']['graceful'], 'Unconfirmed restart')
            check(public_bytes(driver.FEED, 65536) == feed, 'Channel changed during install')
            report.update(nativeInputs=clicks, download=native['download'], publicChannelDownloadVerified=True,
                          profileReadBack=True, preserved={key: after['profile'][key] for key in fields}, automaticRelaunch=True)
        report.update(phase='complete', ok=True)
    finally:
        for name in ('mouse-637-update-button-native.json', 'mouse-637-update-button.json'):
            file = output / name
            if file.is_file():
                value = json.loads(file.read_bytes())
                report[name] = {k: value.get(k) for k in ('ok', 'stage', 'elapsedMs', 'fromVersion', 'toVersion')}
                if value.get('error'):
                    report[name]['error'] = str(value['error'].get('message', ''))[:256]
        (output / 'summary.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        print(json.dumps(report, ensure_ascii=False))
    print('MOUSE_688_WINDOWS_LIVE_' + previous.rsplit('.', 1)[-1] + '_TO_88_UPDATE_BUTTON_PASS')


if __name__ == '__main__':
    main()
