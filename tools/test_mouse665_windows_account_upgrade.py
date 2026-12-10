"""Mutation regressions for the independent signed profile/v1-vault reader."""
import copy
import importlib.util
import json
import shutil
from pathlib import Path
import subprocess
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('account65_evidence', Path(__file__).with_name('mouse665-windows-account-upgrade-evidence.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


class RegistrationCommandTests(unittest.TestCase):
    def test_cold_denial_precedes_the_observed_local_time_without_rewriting_either_clock(self):
        spec = importlib.util.spec_from_file_location('denial_driver', Path(__file__).with_name('mouse665-windows-account-upgrade.py'))
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        service = {'pid': 410, 'origin': 'http://127.0.0.1:19080'}
        fact = dict(service, schema=1, fixtureOnly=True, controls=[{'at': 1005, 'deny': True}])
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder)
            receipt = output / 'owner-fixture.json'
            original = json.dumps(fact).encode()
            receipt.write_bytes(original)
            samples = iter([1000, 1002, 1007])
            self.assertEqual(module.record_cold_denial(output, service, now_ms=samples.__next__, wait=lambda _: None), 1007)
            self.assertEqual(receipt.read_bytes(), original)
            with self.assertRaisesRegex(ValueError, 'deadline'):
                module.record_cold_denial(output, service, now_ms=lambda: 1000, monotonic=iter([0, 0.2, 1.1]).__next__, wait=lambda _: None)
            for change in ({'pid': 411}, {'origin': 'http://localhost:19080'}, {'controls': []},
                           {'controls': fact['controls'] * 2}, {'controls': [{'at': 1005, 'deny': False}]},
                           {'controls': [{'at': True, 'deny': True}]}):
                receipt.write_text(json.dumps({**fact, **change}), encoding='utf-8')
                with self.assertRaises(ValueError):
                    module.record_cold_denial(output, service)

    def test_installed_save_readiness_and_deadline_execute_actual_renderer(self):
        result = subprocess.run(['node', '--test', '--test-reporter=tap', 'tools/mouse665-windows-account-upgrade.test.cjs'],
                                cwd=Path(__file__).resolve().parents[1], text=True, capture_output=True, timeout=15)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertIn('# pass 16', result.stdout.splitlines())

    def test_actual_reconnect_control_orders_server_and_client_clocks(self):
        # Execute the installed driver adapter and the production fixtureControl.
        # Only clock progression, sleep and the loopback HTTP transport are modeled.
        program = r"""
const assert=require('node:assert/strict'),fs=require('node:fs');
const file=require.resolve('./tools/mouse665-windows-account-upgrade.cjs');
const source=fs.readFileSync(file,'utf8');
const run=Function('require','fixture','controls',source.slice(0,source.indexOf('const sha=bytes=>'))+
 source.slice(source.indexOf(' const control=async deny=>'),source.indexOf('\n const targets=async'))+
 '\nreturn control(false);');
const localRequire=require('node:module').createRequire(file);
const origin='http://127.0.0.1:49500',fixture={origin,controlURL:origin+'/__mouse665/control',controlToken:'test-only'};
async function check(frozen=false){
 const cold=1796914172914,methods=[],posts=[],controls=[];
 let client=cold,server=cold-5;
 Date.now=()=>client;
 global.setTimeout=(callback,ms)=>{client+=ms;if(!frozen)server+=ms;queueMicrotask(callback);};
 global.fetch=async(url,options)=>{
  assert.equal(url,fixture.controlURL);assert.equal(options.headers.Authorization,'Bearer test-only');
  methods.push(options.method);
  if(options.method==='HEAD'){
   const at=server;
   return{status:204,headers:{get(key){assert.equal(key,'x-mouse-fixture-at');return String(at);}}};
  }
  assert.equal(options.method,'POST');assert.deepEqual(JSON.parse(options.body),{deny:false});
  // Make the response clock lead the caller as well, exercising the second barrier.
  if(server>=cold)server=client+5;
  posts.push(server);
  return{ok:true,json:async()=>({ok:true,deny:false})};
 };
 const pending=run(localRequire,fixture,controls);
 if(frozen){
  await assert.rejects(pending,/fixture before request/);
  assert.deepEqual(posts,[]);assert.deepEqual(controls,[]);return;
 }
 const receipt=await pending;
 assert.ok(cold<=posts[0]&&posts[0]<=receipt.at,'Server enable must fall between observed cold state and client receipt');
 assert.equal(posts.length,1);assert.deepEqual(controls,[{deny:false,at:client}]);
 assert.deepEqual(methods,['HEAD','HEAD','POST','HEAD']);
}
check().then(()=>check(true)).catch(error=>{console.error(error);process.exitCode=1;});
"""
        result = subprocess.run(['node', '-'], input=program, cwd=Path(__file__).resolve().parents[1],
                                text=True, capture_output=True, timeout=10)
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_published56_register_wrapper_is_unwrapped_without_returning_secrets(self):
        # Frozen56 MouseAccountClient.operation returns {state, recoveryKey}.
        # Execute the same CDP expression the installed driver sends; do not
        # replace the actual registration path with a flat fixture response.
        program = r'''
const assert=require('node:assert/strict'),vm=require('node:vm');
const {registrationExpression}=require('./tools/mouse665-windows-account-upgrade.cjs');
const payload={password:'synthetic-only-password',name:'Fixture',email:'fixture@example.invalid'},calls=[];
const state={accountId:100001,phase:'authenticated',recoveryPending:true,recoveryKey:'synthetic-recovery',tokens:'never-returned'};
const expression=registrationExpression(payload),context={MouseNative:{async account(action,args){calls.push([action,JSON.parse(JSON.stringify(args))]);return{state,recoveryKey:'synthetic-recovery'};}}};
(async()=>{
 const result=JSON.parse(JSON.stringify(await vm.runInNewContext(expression,context)));
 assert.deepEqual(calls,[['register',payload]]);
 assert.deepEqual(result,{accountId:100001,phase:'authenticated',recoveryPending:true});
 assert.equal(JSON.stringify(result).includes('synthetic'),false);
 await assert.rejects(vm.runInNewContext(expression,{MouseNative:{account:async()=>state}}));
})().catch(error=>{console.error(error);process.exitCode=1});
'''
        result = subprocess.run(['node', '-'], input=program, cwd=Path(__file__).resolve().parents[1],
                                text=True, capture_output=True, timeout=10)
        self.assertEqual(result.returncode, 0, result.stderr)


def load(name):
    spec = importlib.util.spec_from_file_location('signed65_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class SignedMigrationCoordinatorTests(unittest.TestCase):
    def test_replacement_can_remove_original_but_all_three_files_must_match(self):
        driver = load('mouse665-windows-account-upgrade.py')
        with tempfile.TemporaryDirectory() as temporary:
            original = Path(temporary) / 'A Приложение'
            target = Path(temporary) / 'B Обновление'
            files = ('Mouse Browser.exe', 'resources/app.asar', 'resources/app.asar.unpacked/mouse-platform.node')
            for name in files:
                file = original / name
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_bytes(name.encode())
            before = driver.installed_payload(original / files[0])
            shutil.copytree(original, target)
            shutil.rmtree(original)
            with self.assertRaises(FileNotFoundError):
                driver.installed_payload(original / files[0])
            self.assertEqual(driver.installed_payload(target / files[0]), before)
            for name in files:
                with self.subTest(name=name):
                    file = target / name
                    file.write_bytes(b'changed')
                    self.assertNotEqual(driver.installed_payload(target / files[0]), before)
                    file.write_bytes(name.encode())
                    alias = target / 'other-link'
                    alias.hardlink_to(file)
                    with self.assertRaises(ValueError):
                        driver.installed_payload(target / files[0])
                    alias.unlink()


    def test_adapter_returns_the_independent_readers_exact_acceptance(self):
        driver = load('mouse665-windows-account-upgrade.py')
        value = {'fixture': 'explicit synthetic parsed acceptance'}
        calls = []
        evidence = SimpleNamespace(verify=lambda *args: (calls.append(args) or value))
        with patch.object(driver, 'load', return_value=evidence) as loader:
            actual = driver.verify('output', 'package', 'tree', {'source': 'owned'}, {'execution': 'owned'})
        self.assertIs(actual, value)
        self.assertEqual(calls, [('output', 'package', 'tree', {'source': 'owned'}, {'execution': 'owned'})])
        loader.assert_called_once_with('mouse665-windows-account-upgrade-evidence.py')
        self.assertNotIn('tools/mouse665-windows-owner-run.py', reader.SOURCES)
        self.assertIn('tools/mouse665-windows-owner-native.py', reader.SOURCES)
        reader.source_hashes(Path(__file__).resolve().parents[1])

    def run_drive(self, *, stuck=False, no_entry=False, late=False, preexisting=False):
        driver = load('mouse665-windows-account-upgrade.py')
        clock, events = {'now': 0}, []
        empty_calls = []
        def empty():
            empty_calls.append(clock['now'])
            return not preexisting and (len(empty_calls) == 1 or not stuck)
        def cleanup(created_after):
            events.append(('cleanup', created_after))
            return 1 if stuck or late else 0
        guard = SimpleNamespace(empty=empty, cleanup=cleanup)
        owner = SimpleNamespace(FILETIME_EPOCH=116444736000000000, OwnedProcessGuard=lambda executable: guard)
        child = SimpleNamespace(poll=lambda: 0, wait=lambda timeout: 0)
        held = {'backend': SimpleNamespace(close=lambda: events.append(('closed',))), 'process': {}, 'observed': {}}
        with tempfile.TemporaryDirectory() as temporary:
            output = Path(temporary)
            driver.write(output / 'account-upgrade65.json', {'ok': True, 'nativeExit': {'code': 0, 'signal': None}})
            def spawn(*args, **kwargs):
                events.append(('spawn',))
                kwargs['stdout'].write('MOUSE_665_WINDOWS_SIGNED_UPGRADE_READ_PASS\n')
                kwargs['stdout'].flush()
                return child
            config = {'version': '6.0.65', 'mode': 'read', 'executable': r'C:\owned\Mouse Browser.exe'}
            with patch.object(driver, 'load', return_value=owner), patch.object(driver.subprocess, 'Popen', side_effect=spawn), \
                 patch.object(driver, 'observe_request', return_value=None if no_entry else held), \
                 patch.object(driver, 'observe_termination', return_value={'observed': True, 'exitCode': 0}), \
                 patch.object(driver.time, 'monotonic', side_effect=lambda: clock['now']), \
                 patch.object(driver.time, 'time_ns', return_value=100000000000), \
                 patch.object(driver.time, 'sleep', side_effect=lambda seconds: clock.update(now=clock['now'] + 100)):
                try:
                    result = driver.drive(config, output, Path(__file__).resolve().parents[1], {})
                    error = None
                except (ValueError, RuntimeError) as caught:
                    result, error = None, caught
            return result, error, events

    def test_real_coordinator_requires_no_owned_helpers_after_all_main_lifetime_receipts(self):
        result, error, events = self.run_drive()
        self.assertIsNone(error)
        self.assertTrue(result['ok'])
        self.assertEqual(events[-2:], [('cleanup', 116444737000000000), ('closed',)])
        for options in ({'stuck': True}, {'stuck': True, 'no_entry': True}, {'late': True}):
            with self.subTest(options=options):
                result, error, events = self.run_drive(**options)
                self.assertIsNone(result)
                self.assertIsNotNone(error)
                self.assertIn(('cleanup', 116444737000000000), events)
                if not options.get('no_entry'):
                    self.assertEqual(events[-1], ('closed',))

    def test_preexisting_owned_process_prevents_launch_and_is_never_cleaned_up(self):
        result, error, events = self.run_drive(preexisting=True)
        self.assertIsNone(result)
        self.assertIsNotNone(error)
        self.assertEqual(events, [])

    def test_candidate_without_signed56_or_exact_acceptance_bytes_cannot_pass(self):
        seal = load('mouse665-windows-verify.py')
        binding = {'sha': 'a' * 40, 'runId': '42', 'attempt': '1'}
        package = {'name': seal.C.PACKAGE, 'size': 140000000, 'sha256': 'b' * 64}
        proof = lambda path: {'path': path, 'size': 1234, 'sha256': 'c' * 64}
        value = {'schema': 1, 'version': '6.0.65', 'displayName': 'Mouse', 'source': binding['sha'], 'runId': '42', 'runAttempt': '1',
                 'platform': 'win32', 'arch': 'x64', 'package': package, 'sourceFiles': {'owned': 'd' * 64},
                 'actualInstalled': True, 'actual56Upgrade': True, 'ownerContinuityVerified': True,
                 'actualSignedIn56UpgradeVerified': True, 'publicChannelDownloadVerified': False,
                 'freshPublisherInstallVerified': False, 'physicalUserDeviceVerified': False, 'signing': 'unsigned', 'authenticode': False,
                 'nativeProof': proof('mouse65-native/summary.json'),
                 'upgradeProof': proof('mouse65-native/upgrades/windows56/upgrade-acceptance.json'),
                 'ownerProof': proof('mouse65-native/owner/owner-summary.json'),
                 'accountUpgradeProof': proof('mouse65-native/upgrades/account56/account-upgrade-acceptance.json')}
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            (root / seal.C.PACKAGE).write_bytes(b'explicit unit package boundary')
            (root / seal.SUMS).write_text(package['sha256'] + '  ' + package['name'] + '\n')
            with patch.object(seal.C, 'candidate_identity', return_value=package), patch.object(seal.C, 'fingerprints', return_value=value['sourceFiles']):
                seal.C.write(root / seal.MANIFEST, value)
                self.assertEqual(seal.verify_candidate(root, root, binding['sha'], '42', '1'), value)
                for mutate in (lambda row: row.pop('actualSignedIn56UpgradeVerified'),
                               lambda row: row.update(actualSignedIn56UpgradeVerified=False),
                               lambda row: row.pop('accountUpgradeProof'),
                               lambda row: row['accountUpgradeProof'].update(path='mouse65-native/owner/owner-summary.json'),
                               lambda row: row['accountUpgradeProof'].update(sha256='unverified')):
                    invalid = copy.deepcopy(value)
                    mutate(invalid)
                    seal.C.write(root / seal.MANIFEST, invalid)
                    with self.assertRaises(ValueError):
                        seal.verify_candidate(root, root, binding['sha'], '42', '1')


def signed_avatar(pid, owner):
    selector = '#mouse-avatar-picker .avatar-picker-footer [data-avatar-action="cancel"]'
    marker = {'v': 3, 'accountId': owner, 'guestIsolated': True, 'guestGeneration': None}
    profile = {'nameSha256': 'a' * 64, 'avatarSha256': None, 'avatarPresetId': None, 'mouseId': owner,
               'verified': False, 'avatarChoicePending': True}
    # The installed app can finish the click before the driver waits for startup.
    action = {'pid': pid, 'webContentsId': 1, 'source': 'User32', 'action': 'click', 'selector': selector,
              'posted': True, 'at': 315, 'observedAt': 317, 'events': [
                  {'type': 'click', 'trusted': True, 'matches': True, 'selector': selector, 'at': 316}]}
    native = {'schema': 1, 'version': '6.0.65', 'fixtureOnly': True, 'packaged': True, 'passed': True, 'pid': pid,
              'physicalUserDeviceVerified': False, 'before': profile, 'after': {**profile, 'avatarChoicePending': False},
              'selectorBefore': marker, 'selectorAfter': copy.deepcopy(marker), 'nativeInputs': [action]}
    return {'schema': 1, 'version': '6.0.65', 'pid': pid, 'method': 'installed User32 first-run Skip',
            'startedAt': 321, 'deadlineAt': 20321, 'completedAt': 322, 'performed': True, 'complete': True,
            'mainCompleted': True, 'native': native,
            'after': {'profile': {'avatarChoicePending': False, 'avatarPresent': False, 'preservedSha256': 'b' * 64},
                      'picker': {'present': True, 'open': False, 'modal': False, 'cancelReady': False}}}


def fixture():
    binding = {'sha': 'a' * 40, 'runId': '101', 'attempt': '1'}
    execution = {'sha': 'b' * 40, 'runId': '102', 'attempt': '2'}
    package = {'name': reader.PACKAGE, 'size': 140000000, 'sha256': 'c' * 64}
    old_package = {key: reader.BASELINE[key] for key in ('name', 'size', 'sha256')}
    origin, owner = 'http://127.0.0.1:17891', 2
    directory = r'C:\Runner\Temp\signed\Profile\mouse-accounts\2'
    executable = r'C:\Runner\Temp\signed\Applications\Mouse Browser\Mouse Browser.exe'
    account = {'phase': 'authenticated', 'accountId': owner, 'recoveryPending': False, 'busy': False}
    vault = {'configured': True, 'accountBound': True, 'accountId': owner, 'unlocked': False}
    blob = lambda char: {'size': 1400, 'sha256': char * 64, 'format': 1, 'accountId': owner}
    def process(pid, at, label):
        identity = {'pid': pid, 'creationTime100ns': str(100000000 + pid), 'userSID': 'S-1-5-21-100-200-300-1001'}
        return {'pid': pid, 'executable': executable, 'observedAt': at, 'label': label,
                'source': reader.PROCESS_SOURCE, 'ownerScope': reader.OWNER_SCOPE, 'handleHeld': True,
                'profile': r'C:\Runner\Temp\signed\Profile', 'entrySha256': 'a' * 64, 'sentinelSha256': 'b' * 64,
                'processIdentity': identity,
                'process': {'pid': pid, 'executable': executable, 'sameUser': True,
                            'userSID': identity['userSID'], 'identity': copy.deepcopy(identity)}}
    documents = [{'id': 'tab-' + str(i), 'targetId': 'old-' + str(i), 'url': origin + '/fixture/chat?i=' + str(i), 'timeOrigin': 110 + i,
                  'localSha256': 'f' * 64, 'cookieSha256': 'e' * 64, 'draftSha256': 'd' * 64} for i in range(4)]
    cold = [{**row, 'targetId': 'new-' + str(i), 'timeOrigin': 310 + i} for i, row in enumerate(documents)]
    rooms = {'active': 'room1', 'items': [{'id': 'room1', 'name': 'Room', 'tree': {'id': 'p1'}, 'slots': {'p1': 'tab-0'}}]}

    def offer(username, locked):
        return {'origin': origin, 'username': username, 'saved': True, 'lockedBefore': locked, 'lockedAfter': locked,
                'method': 'trusted CDP page input and the real Save button', 'prompt': {'open': True, 'inputs': 0, 'managerOpen': False},
                'events': [{'type': 'input', 'id': name, 'trusted': True} for name in ('owned65-user', 'owned65-password')]
                + [{'type': 'submit', 'id': 'owned65-form', 'trusted': True}]}

    def raw(mode, version, pid, started, finished, package_fact, asar):
        installed = {'executableSha256': '1' * 64, 'asarSha256': asar * 64, 'nativeAddonSha256': '3' * 64}
        observed = {name: {'size': 1000, 'sha256': installed[key]} for name, key in (('executable', 'executableSha256'), ('asar', 'asarSha256'), ('nativeAddon', 'nativeAddonSha256'))}
        # Independent literal fixture values; these are not installed observations.
        modeled = json.loads((Path(__file__).with_name('fixtures') / 'mouse665-windows-appearance56.json').read_text(encoding='utf-8'))['modeled'][mode]
        modeled['route'] = 'signed-account'
        return {'schema': 1, 'fixtureOnly': True, 'physicalUserInputVerified': False, 'ok': True, 'mode': mode, 'version': version,
                'appearanceMigration': modeled,
                'platform': 'win32', 'arch': 'x64', 'source': binding, 'execution': execution, 'package': package_fact, 'installed': installed,
                'identity': {'version': version, 'platform': 'win32', 'arch': 'x64', 'test': True}, 'installedObserved': observed,
                'process': process(pid, started + 20, 'signed-write' if mode == 'write' else 'signed-read'), 'nativeExit': {'code': 0, 'signal': None}, 'startedAt': started, 'completedAt': finished,
                'workspaceClosed': {'size': 1600, 'sha256': '5' * 64}, 'primaryBefore': blob('6'), 'primaryClosed': blob('7'),
                'profileBase': r'C:\Runner\Temp\signed\Profile', 'directory': directory, 'selector': {'version': 3, 'accountId': owner},
                'account': account, 'vaultBefore': vault, 'markerSha256': 'f' * 64}

    old = raw('write', '6.0.56', 103, 100, 200, old_package, '2')
    old.update(before=documents, after=copy.deepcopy(documents), roomsBefore=rooms, roomsAfter=copy.deepcopy(rooms), saved=offer('mouse665-upgrade-old', False), controls=[],
               registration={'accountId': owner, 'original': process(101, 105, 'register'), 'originalExit': {'code': 0, 'signal': None}, 'relaunched': process(102, 115, 'relaunched'), 'relaunchedQuitObserved': True})
    new = raw('read', '6.0.65', 104, 300, 400, package, '4')
    new['initialAvatars'] = [signed_avatar(104, owner)]
    new.update(primaryBefore=blob('7'), primaryAfterLockedSave=blob('7'), primaryAfterExplicitKey=blob('8'), primaryClosed=blob('8'),
               cold=cold, after=copy.deepcopy(cold), coldRooms=copy.deepcopy(rooms), roomsAfter=copy.deepcopy(rooms),
               coldAt=330, noAutomaticAuth={'login': False, 'unlock': False, 'welcomeTargets': 0}, networkEnabled={'deny': False, 'at': 340},
               controls=[{'deny': False, 'at': 340}], savedWhileLocked=offer('mouse665-upgrade-new', True),
               pending={'size': 900, 'sha256': '9' * 64, 'plaintextPresent': False}, singleExplicitUnlock=True, accountAfter=copy.deepcopy(account),
               reveal=[{'entryId': entry, 'username': username, 'authorized': True, 'matches': True, 'length': 32} for entry, username in [('id-old', 'mouse665-upgrade-old'), ('id-new', 'mouse665-upgrade-new'), ('id-old', 'mouse665-upgrade-old')]])
    closed = {key: old['primaryClosed'][key] for key in ('size', 'sha256')}
    summary = {'schema': 1, 'version': '6.0.65', 'passed': True, 'actualSignedIn56Upgrade': True, 'fixtureOnly': True,
               'physicalUserDeviceVerified': False, 'actualInstalled': True, 'platform': 'win32', 'arch': 'x64', 'source': binding, 'execution': execution, 'package': package, 'baseline': reader.BASELINE,
               'originalInstalled': new['installed'].copy(), 'finalInstalled': new['installed'].copy(),
               'installed56': old['installed'], 'installed65': new['installed'], 'installed': new['installed'], 'ownerSentinel': {'name': 'mouse637-update-owner.txt', 'sha256': 'b' * 64}, 'replacement': {'before': closed, 'after': copy.deepcopy(closed), 'accountId': owner, 'directory': directory, 'at': 250},
               'coldNetworkDeniedAt': 290, 'completedAt': 420}
    server = {'schema': 1, 'version': '6.0.65', 'fixtureOnly': True, 'origin': origin, 'completed': True, 'persistentDeviceSessions': 1,
              'issuerSha256': 'a' * 64, 'activeSessions': 1, 'controls': [{'deny': True, 'at': 289}, {'deny': False, 'at': 339}],
              'requests': [{'method': 'POST', 'pathname': '/v1/accounts/register', 'status': 200, 'denied': False, 'at': 110},
                           {'method': 'GET', 'pathname': '/v1/accounts/me', 'status': 503, 'denied': True, 'at': 315}], 'startedAt': 90, 'completedAt': 410}
    return summary, old, new, server, binding, execution


class SignedAccountUpgradeEvidenceTests(unittest.TestCase):
    def test_complete_bounded_owned_example_passes(self):
        self.assertTrue(reader.verify_facts(*fixture()))

    def rejected(self, mutate):
        values = copy.deepcopy(fixture())
        mutate(*values)
        with self.assertRaises((ValueError, KeyError, TypeError)):
            reader.verify_facts(*values)

    def test_only_one_actual_installed_signed_read_skip_is_accepted(self):
        self.rejected(lambda s, o, n, *rest: n.pop('initialAvatars'))
        self.rejected(lambda s, o, n, *rest: n['initialAvatars'].clear())
        self.rejected(lambda s, o, n, *rest: n['initialAvatars'].extend(n['initialAvatars']))
        for changes in ({'method': 'CDP click'}, {'version': '6.0.56'}, {'pid': 103}, {'schema': True},
                        {'performed': False}, {'complete': 1}, {'mainCompleted': False}, {'startedAt': 319, 'deadlineAt': 20319},
                        {'deadlineAt': 20322}, {'completedAt': 320}, {'completedAt': 331}, {'native': None}):
            with self.subTest(changes=changes):
                self.rejected(lambda s, o, n, *rest: n['initialAvatars'][0].update(changes))
        for changes in ({'pid': 103}, {'version': '6.0.56'}, {'passed': 1}, {'packaged': False},
                        {'fixtureOnly': False}, {'physicalUserDeviceVerified': True}, {'nativeInputs': []}):
            with self.subTest(changes=changes):
                self.rejected(lambda s, o, n, *rest: n['initialAvatars'][0]['native'].update(changes))

    def test_user32_post_and_one_matching_trusted_event_are_both_required(self):
        def inputs(n):
            return n['initialAvatars'][0]['native']['nativeInputs']
        self.rejected(lambda s, o, n, *rest: inputs(n).extend(inputs(n)))
        self.rejected(lambda s, o, n, *rest: inputs(n)[0]['events'].extend(inputs(n)[0]['events']))
        for changes in ({'pid': 103}, {'source': 'CDP'}, {'action': 'move'}, {'posted': 1}, {'selector': '#other'},
                        {'events': []}, {'at': 299}, {'observedAt': 323}):
            with self.subTest(changes=changes):
                self.rejected(lambda s, o, n, *rest: inputs(n)[0].update(changes))
        for changes in ({'type': 'input'}, {'trusted': False}, {'matches': 1}, {'selector': '#other'}, {'at': 314}):
            with self.subTest(changes=changes):
                self.rejected(lambda s, o, n, *rest: inputs(n)[0]['events'][0].update(changes))

    def test_skip_preserves_profile_and_selector_and_closes_picker(self):
        for part, changes in (('before', {'avatarChoicePending': False}), ('after', {'avatarChoicePending': 0}),
                              ('after', {'verified': 0}), ('after', {'nameSha256': 'c' * 64}),
                              ('selectorBefore', {'accountId': 3}), ('selectorAfter', {'guestIsolated': 1})):
            with self.subTest(part=part, changes=changes):
                self.rejected(lambda s, o, n, *rest: n['initialAvatars'][0]['native'][part].update(changes))
        self.rejected(lambda s, o, n, *rest: n['initialAvatars'][0]['native'].update(
            selectorBefore={'v': 3, 'accountId': 3}, selectorAfter={'v': 3, 'accountId': 3}))
        for part, changes in (('profile', {'avatarPresent': True}), ('profile', {'avatarChoicePending': True}),
                              ('profile', {'preservedSha256': 'missing'}), ('picker', {'open': True}),
                              ('picker', {'present': False}), ('picker', {'modal': True}), ('picker', {'cancelReady': True})):
            with self.subTest(part=part, changes=changes):
                self.rejected(lambda s, o, n, *rest: n['initialAvatars'][0]['after'][part].update(changes))

    def test_installed_avatar_log_binds_the_same_pid_and_order_once(self):
        passed = 'MOUSE_660_AVATAR_PROMPT_NATIVE_PASS'
        complete = 'MOUSE_665_WINDOWS_AVATAR_STARTUP_COMPLETE 104'
        reader.verify_avatar_log('\r\n'.join([passed, 'unrelated', complete]), 104)
        for lines in ([passed], [complete], [complete, passed], [passed, complete + '0'],
                      [passed, complete, complete], [passed, passed, complete], ['ignored ' + passed, complete]):
            with self.subTest(lines=lines), self.assertRaises(ValueError):
                reader.verify_avatar_log('\n'.join(lines), 104)

    def test_every_reveal_requires_its_own_strict_authorization_acknowledgement(self):
        for index in range(3):
            self.rejected(lambda s, o, n, f, b, e: n['reveal'][index].pop('authorized'))
            for value in (False, None, 1, 'true'):
                self.rejected(lambda s, o, n, f, b, e: n['reveal'][index].__setitem__('authorized', value))

    def test_missing_or_different_installation_snapshots_fail(self):
        for stage in ('originalInstalled', 'installed', 'installed65', 'finalInstalled'):
            with self.subTest(stage=stage):
                self.rejected(lambda s, *rest: s.pop(stage))
                for field in ('executableSha256', 'asarSha256', 'nativeAddonSha256'):
                    self.rejected(lambda s, *rest: s[stage].__setitem__(field, '0' * 64))

    def test_wrong_candidate_source_and_execution_each_fail(self):
        for field in ('source', 'execution'):
            self.rejected(lambda s, o, n, f, b, e: n.__setitem__(field, {'sha': '0' * 40, 'runId': '1', 'attempt': '1'}))

    def test_guest_profile_is_not_a_signed_in_upgrade(self):
        self.rejected(lambda s, o, n, f, b, e: n['account'].__setitem__('phase', 'guest'))
        self.rejected(lambda s, o, n, f, b, e: n.__setitem__('directory', n['profileBase'] + '/mouse-guest'))

    def test_wrong_process_bytes_or_abnormal_exit_fail(self):
        self.rejected(lambda s, o, n, f, b, e: n['process']['process'].__setitem__('executable', r'C:\Other\Mouse Browser.exe'))
        self.rejected(lambda s, o, n, f, b, e: n['installedObserved']['asar'].__setitem__('sha256', '0' * 64))
        self.rejected(lambda s, o, n, f, b, e: o.__setitem__('nativeExit', {'code': None, 'signal': 'SIGTERM'}))

    def test_missing_actual56_registration_relaunch_fails(self):
        self.rejected(lambda s, o, n, f, b, e: o['registration'].__setitem__('relaunchedQuitObserved', False))
        self.rejected(lambda s, o, n, f, b, e: f.__setitem__('requests', []))

    def test_changed_cookie_chat_room_or_live_document_fails(self):
        self.rejected(lambda s, o, n, f, b, e: n['cold'][0].__setitem__('cookieSha256', '0' * 64))
        self.rejected(lambda s, o, n, f, b, e: n['after'][0].__setitem__('timeOrigin', 999))
        self.rejected(lambda s, o, n, f, b, e: n['coldRooms'].__setitem__('active', 'other'))

    def test_network_success_before_cold_owner_or_password_gate_fails(self):
        self.rejected(lambda s, o, n, f, b, e: f['requests'][1].update(status=200, denied=False))
        self.rejected(lambda s, o, n, f, b, e: f['controls'][1].__setitem__('at', 310))
        self.rejected(lambda s, o, n, f, b, e: n['noAutomaticAuth'].__setitem__('welcomeTargets', 1))

    def test_key_required_on_save_or_missing_trusted_form_fails(self):
        self.rejected(lambda s, o, n, f, b, e: n['savedWhileLocked'].__setitem__('lockedBefore', False))
        self.rejected(lambda s, o, n, f, b, e: n['savedWhileLocked']['prompt'].__setitem__('inputs', 1))
        self.rejected(lambda s, o, n, f, b, e: n['savedWhileLocked'].__setitem__('events', []))

    def test_legacy_primary_replaced_early_or_incorrect_reveal_fails(self):
        self.rejected(lambda s, o, n, f, b, e: n['primaryAfterLockedSave'].__setitem__('sha256', '0' * 64))
        self.rejected(lambda s, o, n, f, b, e: n['reveal'][0].__setitem__('matches', False))
        self.rejected(lambda s, o, n, f, b, e: n.__setitem__('singleExplicitUnlock', False))

    def test_plaintext_secret_fields_and_private_archive_files_fail(self):
        self.rejected(lambda s, o, n, f, b, e: n.__setitem__('refreshToken', 'private'))
        with tempfile.TemporaryDirectory() as temporary:
            (Path(temporary) / 'identity-private.json').write_text('{}')
            with self.assertRaises(ValueError):
                reader.inventory(temporary)

    def test_persistent_device_capability_requires_integer_one(self):
        for value in (True, False, '1', 1.0, None, 0, 2):
            self.rejected(lambda s, o, n, f, b, e: f.__setitem__('persistentDeviceSessions', value))

    def test_duplicate_or_nonfinite_json_fails(self):
        with tempfile.TemporaryDirectory() as temporary:
            file = Path(temporary) / 'raw.json'
            for text in ('{"ok":false,"ok":true}', '{"time":NaN}', '{"time":1e999}'):
                file.write_text(text)
                with self.assertRaises(ValueError):
                    reader.read(file)


def kernel_records(directory, values):
    summary, old, new, _fixture, binding, execution = values
    facts = [old['registration']['original'], old['registration']['relaunched'], old['process'], new['process']]
    for (version, label), fact in zip(reader.PHASES, facts):
        raw = old if version == '6.0.56' else new
        name = 'account-upgrade' + version.rsplit('.', 1)[-1] + '-' + label
        entry = {'schema': 1, 'version': version, 'mode': raw['mode'], 'label': label,
                 'pid': fact['pid'], 'executable': fact['executable'], 'profile': raw['profileBase'],
                 'source': binding, 'execution': execution, 'package': raw['package'],
                 'installed': raw['installed'], 'requestedAt': fact['observedAt'] - 1}
        file = directory / (name + '-entry.json')
        file.write_text(json.dumps(entry) + '\n')
        fact['entrySha256'] = reader.digest(file)
        (directory / (name + '-observed.json')).write_text(json.dumps(fact) + '\n')
        ended = {'source': reader.PROCESS_SOURCE, 'ownerScope': reader.OWNER_SCOPE, 'label': label,
                 'pid': fact['pid'], 'executable': fact['executable'], 'profile': fact['profile'],
                 'processIdentity': copy.deepcopy(fact['processIdentity']), 'entrySha256': fact['entrySha256'],
                 'sentinelSha256': summary['ownerSentinel']['sha256'], 'handleHeld': True,
                 'observed': True, 'exitCode': 0, 'terminationUsed': False, 'observedAt': fact['observedAt'] + 1}
        (directory / (name + '-termination.json')).write_text(json.dumps(ended) + '\n')


class SignedWindowsKernelBindingTests(unittest.TestCase):
    def test_four_actual_handle_records_are_required(self):
        values = fixture()
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            kernel_records(directory, values)
            summary, old, new, _server, binding, execution = values
            self.assertTrue(reader.verify_facts(*values))
            self.assertTrue(reader.verify_kernel_records(directory, summary, old, new, binding, execution))
            (directory / 'account-upgrade56-relaunched-termination.json').unlink()
            with self.assertRaises(ValueError):
                reader.verify_kernel_records(directory, summary, old, new, binding, execution)

    def test_numeric_pid_reuse_requires_distinct_completed_kernel_instances(self):
        values = fixture()
        summary, old, new, _server, binding, execution = values
        facts = [old['registration']['original'], old['registration']['relaunched'], old['process'], new['process']]
        for fact in facts:
            fact['pid'] = fact['process']['pid'] = fact['processIdentity']['pid'] = fact['process']['identity']['pid'] = 4444
        new['initialAvatars'] = [signed_avatar(4444, new['account']['accountId'])]
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            kernel_records(directory, values)
            self.assertTrue(reader.verify_facts(*values))
            self.assertTrue(reader.verify_kernel_records(directory, summary, old, new, binding, execution))
            new['process']['processIdentity']['creationTime100ns'] = old['process']['processIdentity']['creationTime100ns']
            new['process']['process']['identity']['creationTime100ns'] = old['process']['processIdentity']['creationTime100ns']
            with self.assertRaisesRegex(ValueError, 'replacement missing'):
                reader.verify_facts(*values)

    def test_real_entry_bytes_cannot_be_relabelled_or_rehashed_away(self):
        for change in ({'version': '6.0.64'}, {'mode': 'write'}, {'pid': True}, {'schema': True},
                       {'source': {'sha': 'f' * 40, 'runId': '101', 'attempt': '1'}}):
            with self.subTest(change=change), tempfile.TemporaryDirectory() as temporary:
                values = fixture()
                directory = Path(temporary)
                kernel_records(directory, values)
                file = directory / 'account-upgrade65-signed-read-entry.json'
                row = reader.read(file)
                row.update(change)
                file.write_text(json.dumps(row))
                summary, old, new, _server, binding, execution = values
                with self.assertRaises(ValueError):
                    reader.verify_kernel_records(directory, summary, old, new, binding, execution)

    def test_termination_and_owner_substitutions_are_rejected(self):
        mutations = ({'terminationUsed': True}, {'exitCode': True}, {'exitCode': 1}, {'handleHeld': False},
                     {'observed': False}, {'ownerScope': {'platform': 'win32', 'version': '6.0.64'}},
                     {'sentinelSha256': '0' * 64}, {'observedAt': 999},
                     {'processIdentity': {'pid': 104, 'creationTime100ns': '1', 'userSID': 'S-1-5-21-100-200-300-1001'}})
        for change in mutations:
            with self.subTest(change=change), tempfile.TemporaryDirectory() as temporary:
                values = fixture()
                directory = Path(temporary)
                kernel_records(directory, values)
                file = directory / 'account-upgrade65-signed-read-termination.json'
                row = reader.read(file)
                row.update(change)
                file.write_text(json.dumps(row))
                summary, old, new, _server, binding, execution = values
                with self.assertRaises(ValueError):
                    reader.verify_kernel_records(directory, summary, old, new, binding, execution)


if __name__ == '__main__':
    unittest.main()
