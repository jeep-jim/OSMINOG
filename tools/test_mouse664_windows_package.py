"""Exercise the installed package reader against real ASAR bytes and both path APIs.

The portable host bridge substitutes Node's actual path.win32 for ASAR's path
dependency and maps only getRootPath() back to the owned temporary archive.
Filesystem/getNode/extractFile, header parsing, packed-byte reads and hashing
come from the installed locked dependency. This is not native installation
evidence; the unchanged Windows job separately inspects its installed app.asar.
"""
import ast
import copy
import importlib.util
import json
from pathlib import Path, PurePosixPath
import subprocess
import tempfile
import unittest


TREE = Path(__file__).resolve().parents[1]
COMMON = TREE / 'tools/mouse664-windows-common.py'
AVATAR = TREE / 'tools/mouse664-windows-avatar-evidence.py'
MANIFEST = 'mouse/avatars/manifest.json'
# Exact inline inspector from Source26 20dbedc7f7c0b91eda9587a4742a0545858d0e01.
OLD_INSPECTOR = r"""const a=require('@electron/asar'),c=require('node:crypto');const f=process.argv[1],names=JSON.parse(require('node:fs').readFileSync(0,'utf8')),sha=b=>c.createHash('sha256').update(b).digest('hex'),p=a.extractFile(f,'page-pointer-preload.cjs');console.log(JSON.stringify({files:a.listPackage(f),hashes:Object.fromEntries(names.map(n=>[n,sha(a.extractFile(f,n))])),package:JSON.parse(a.extractFile(f,'package.json')),generatedPagePreload:{name:'page-pointer-preload.cjs',size:p.length,sha256:sha(p)}}));"""

# Exact retired-path guard from Source27 d8af59902fe99ffc626a6376c66bf3fd8c277e5c.
OLD_RETIRED_GUARD = "need(not any(retired(name) for name in data['files']), 'retired Port/Home Share runtime shipped')"

# Exact avatar inline inspector from Source27 d8af59902fe99ffc626a6376c66bf3fd8c277e5c.
OLD_AVATAR_INSPECTOR = r"""const asar=require('@electron/asar'),crypto=require('node:crypto');
const names=JSON.parse(process.argv[2]);console.log(JSON.stringify(Object.fromEntries(names.map(name=>[name,crypto.createHash('sha256').update(asar.extractFile(process.argv[1],name)).digest('hex')]))));"""

NODE_DRIVER = r"""
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const vm=require('node:vm'),crypto=require('node:crypto'),{createRequire}=require('node:module');
const input=JSON.parse(fs.readFileSync(0,'utf8'));
const desktop=path.join(input.tree,'desktop'),desktopRequire=createRequire(path.join(desktop,'package.json'));
const entry=desktopRequire.resolve('@electron/asar'),asarRoot=path.dirname(path.dirname(entry));
assert.equal(fs.realpathSync(entry),fs.realpathSync(path.join(desktop,'node_modules/@electron/asar/lib/asar.js')));
const lock=JSON.parse(fs.readFileSync(path.join(desktop,'package-lock.json'),'utf8')).packages['node_modules/@electron/asar'];
const installed=JSON.parse(fs.readFileSync(path.join(asarRoot,'package.json'),'utf8'));
assert.equal(lock.version,'3.4.1');assert.equal(installed.version,lock.version);
const asar=desktopRequire('@electron/asar'),lib=path.dirname(entry),disk=desktopRequire(path.join(lib,'disk.js'));
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const modulePaths=[entry,path.join(lib,'filesystem.js'),path.join(lib,'disk.js')];
const modules=Object.fromEntries(modulePaths.map(file=>[path.basename(file),sha(fs.readFileSync(file))]));
function loadRealModule(file,overrides) {
  const module={exports:{}},realRequire=createRequire(file);
  const requireHere=id=>Object.hasOwn(overrides,id)?overrides[id]:realRequire(id);
  new Function('require','module','exports','__filename','__dirname',fs.readFileSync(file,'utf8'))(
    requireHere,module,module.exports,file,path.dirname(file));
  return module.exports;
}
function realAsarWithPath(archive,style) {
  // Actual installed ASAR lookup code and the actual header/packed-byte reader.
  // Only native path semantics and the physical host path of this temp archive
  // are bridged; no file lookup, header, payload or extractFile is reimplemented.
  const {Filesystem}=loadRealModule(path.join(lib,'filesystem.js'),{'path':style,'node:path':style});
  const header=disk.readArchiveHeaderSync(archive),filesystem=new Filesystem(archive);
  filesystem.setHeader(header.header,header.headerSize);
  Object.defineProperty(filesystem,'getRootPath',{value:()=>archive});
  const actualDisk={...disk,readFilesystemSync(file){assert.equal(file,archive);return filesystem;}};
  return loadRealModule(entry,{'./disk':actualDisk,'path':style,'node:path':style});
}
function inspect(code,archive,names,style) {
  const actualAsar=realAsarWithPath(archive,style),lines=[];
  const stdin={...fs,readFileSync(file,...args){return file===0?JSON.stringify(names):fs.readFileSync(file,...args);}};
  const requireHere=id=>id==='@electron/asar'?actualAsar:
    id==='node:path'?style:id==='node:fs'?stdin:desktopRequire(id);
  vm.runInNewContext(code,{require:requireHere,process:{argv:[process.execPath,archive,JSON.stringify(names)]},
    console:{log(line){lines.push(line);}}},{timeout:10000});
  assert.equal(lines.length,1);
  return JSON.parse(lines[0]);
}
function refusal(code,archive,names,style,lookup) {
  let error;
  try { inspect(code,archive,names,style); } catch(cause) { error=cause; }
  assert.ok(error,'The real ASAR lookup must refuse the missing file');
  assert.equal(error.message,'"'+lookup+'" was not found in this archive');
  return error.message;
}
async function archive(kind) {
  const root=path.join(input.temporary,kind),source=path.join(root,'source');
  fs.mkdirSync(source,{recursive:true});
  for(const name of new Set([...input.names,...input.avatarNames])) {
    if(kind==='missing'&&name===input.manifest)continue;
    const target=path.join(source,...name.split('/'));
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.copyFileSync(path.join(desktop,...name.split('/')),target);
    if(kind==='tampered'&&name===input.changed) {
      const bytes=fs.readFileSync(target);assert.ok(bytes.length>0);bytes[0]^=1;fs.writeFileSync(target,bytes);
    }
  }
  if(kind==='forbidden') {
    // Inert test-only files. They never enter the repository or shipped runtime.
    for(const name of ['mouse-port-source28-fixture.cjs','mouse/flash/port-viewer-source28-fixture.js']) {
      const target=path.join(source,...name.split('/'));
      fs.mkdirSync(path.dirname(target),{recursive:true});
      fs.writeFileSync(target,'// inert forbidden-path regression fixture\n');
    }
  }
  const config=desktopRequire('./mouse664-windows-build.cjs');
  fs.writeFileSync(path.join(source,'package.json'),JSON.stringify({
    ...JSON.parse(fs.readFileSync(path.join(desktop,'package.json'),'utf8')),...config.extraMetadata}));
  fs.writeFileSync(path.join(source,'page-pointer-preload.cjs'),'// owned ASAR path regression fixture\n');
  const file=path.join(root,'app.asar');
  await asar.createPackage(source,file);
  return file;
}
(async()=>{
  assert.equal(path.win32.sep,'\\');
  assert.equal(path.win32.dirname(input.manifest),'mouse/avatars');
  assert.equal(path.win32.normalize(input.manifest),'mouse\\avatars\\manifest.json');
  assert.equal(path.posix.normalize(input.manifest),input.manifest);
  const valid=await archive('valid'),missing=await archive('missing'),tampered=await archive('tampered');
  const forbidden=await archive('forbidden');
  const result={version:installed.version,modules,names:input.names,hostPlatform:process.platform,
    physicalWindowsExecution:process.platform==='win32',cases:{}};
  for(const kind of ['win32','posix']) {
    const style=path[kind];
    const actual=inspect(input.code,valid,input.names,style);
    assert.deepEqual(Object.keys(actual.hashes),input.names);
    assert.ok(Object.keys(actual.hashes).every(name=>!name.includes('\\')));
    const damaged=inspect(input.code,tampered,input.names,style);
    const absent=refusal(input.code,missing,input.names,style,style.normalize(input.manifest));
    let old;
    if(kind==='win32')old={refused:refusal(input.oldCode,valid,input.names,style,input.manifest)};
    else old={data:inspect(input.oldCode,valid,input.names,style)};
    const forbiddenData=inspect(input.code,forbidden,input.names,style);
    assert.deepEqual(forbiddenData.hashes,actual.hashes);
    const avatar={
      actual:inspect(input.avatarCode,valid,input.avatarNames,style),
      damaged:inspect(input.avatarCode,tampered,input.avatarNames,style),
      absent:refusal(input.avatarCode,missing,input.avatarNames,style,style.normalize(input.manifest)),
      old:kind==='win32'?{refused:refusal(input.oldAvatarCode,valid,input.avatarNames,style,input.avatarFirstNested)}:
        {data:inspect(input.oldAvatarCode,valid,input.avatarNames,style)}
    };
    assert.deepEqual(Object.keys(avatar.actual),input.avatarNames);
    result.cases[kind]={actual,damaged,absent,old,forbidden:forbiddenData,avatar};
  }
  assert.deepEqual(result.cases.win32.actual.hashes,result.cases.posix.actual.hashes);
  assert.deepEqual(result.cases.posix.actual,result.cases.posix.old.data);
  process.stdout.write(JSON.stringify(result));
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
"""


def current_inspector():
    module = ast.parse(COMMON.read_text(encoding='utf-8'), filename=str(COMMON))
    function = next(node for node in module.body
                    if isinstance(node, ast.FunctionDef) and node.name == 'inspect_package')
    codes = [node.value.value for node in function.body
             if isinstance(node, ast.Assign)
             and any(isinstance(target, ast.Name) and target.id == 'code' for target in node.targets)
             and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str)]
    gates = [node for node in function.body
             if isinstance(node, ast.Expr) and isinstance(node.value, ast.Call)
             and isinstance(node.value.func, ast.Name) and node.value.func.id == 'need'
             and len(node.value.args) == 2 and isinstance(node.value.args[1], ast.Constant)
             and node.value.args[1].value == 'installed runtime differs from every reviewed packaged source']
    if len(codes) != 1 or len(gates) != 1:
        raise AssertionError('The actual package inspector and exact source-byte gate are required')
    gate = ast.Module(body=[copy.deepcopy(gates[0])], type_ignores=[])
    return codes[0], compile(ast.fix_missing_locations(gate), str(COMMON), 'exec')


def current_retired_guard():
    module = ast.parse(COMMON.read_text(encoding='utf-8'), filename=str(COMMON))
    function = next(node for node in module.body
                    if isinstance(node, ast.FunctionDef) and node.name == 'inspect_package')
    gates = [node for node in function.body
             if isinstance(node, ast.Expr) and isinstance(node.value, ast.Call)
             and isinstance(node.value.func, ast.Name) and node.value.func.id == 'need'
             and len(node.value.args) == 2 and isinstance(node.value.args[1], ast.Constant)
             and node.value.args[1].value == 'retired Port/Home Share runtime shipped']
    if len(gates) != 1:
        raise AssertionError('The actual installed-package retired-runtime guard is required')
    gate = ast.Module(body=[copy.deepcopy(gates[0])], type_ignores=[])
    return compile(ast.fix_missing_locations(gate), str(COMMON), 'exec')



def current_avatar_inspector(manifest):
    module = ast.parse(AVATAR.read_text(encoding='utf-8'), filename=str(AVATAR))
    function = next(node for node in module.body
                    if isinstance(node, ast.FunctionDef) and node.name == 'inspect_package')
    files = [ast.literal_eval(node.value) for node in module.body
             if isinstance(node, ast.Assign)
             and any(isinstance(target, ast.Name) and target.id == 'FILES' for target in node.targets)]
    codes = [node.value.value for node in function.body
             if isinstance(node, ast.Assign)
             and any(isinstance(target, ast.Name) and target.id == 'script' for target in node.targets)
             and isinstance(node.value, ast.Constant) and isinstance(node.value.value, str)]
    names = [node for node in function.body
             if isinstance(node, ast.Assign)
             and any(isinstance(target, ast.Name) and target.id == 'names' for target in node.targets)]
    gates = [node for node in function.body
             if isinstance(node, ast.Expr) and isinstance(node.value, ast.Call)
             and isinstance(node.value.func, ast.Name) and node.value.func.id == 'need'
             and len(node.value.args) == 2 and isinstance(node.value.args[1], ast.Constant)
             and node.value.args[1].value == 'installed avatar source/assets differ from exact source']
    if len(files) != 1 or len(codes) != 1 or len(names) != 1 or len(gates) != 1:
        raise AssertionError('The actual avatar names, inspector and exact source-byte gate are required')
    scope = {'FILES': files[0], 'manifest': manifest}
    assignment = ast.Module(body=[copy.deepcopy(names[0])], type_ignores=[])
    exec(compile(ast.fix_missing_locations(assignment), str(AVATAR), 'exec'), scope)
    gate = ast.Module(body=[copy.deepcopy(gates[0])], type_ignores=[])
    return codes[0], scope['names'], compile(ast.fix_missing_locations(gate), str(AVATAR), 'exec')

class Windows64PackagePathContracts(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('mouse664_package_contract_common', COMMON)
        cls.common = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.common)
        cls.code, cls.hash_gate = current_inspector()
        # This invokes the real current build config and git-tracked source map.
        # Node and the locked dependency are mandatory; no unavailable-host skip.
        cls.packaged = cls.common.packaged_source_files(TREE)
        cls.manifest = json.loads((TREE / 'desktop' / MANIFEST).read_text(encoding='utf-8'))
        cls.avatar_code, cls.avatar_names, cls.avatar_hash_gate = current_avatar_inspector(cls.manifest)
        cls.avatar_expected = {name: cls.common.digest(TREE / 'desktop' / name) for name in cls.avatar_names}
        cls.names = [MANIFEST] + ['mouse/avatars/' + item['path'] for item in cls.manifest['items']]
        cls.names += ['mouse-main.cjs', 'mouse/index.html']
        cls.expected = {name: cls.common.digest(TREE / 'desktop' / name) for name in cls.names}
        cls.result = None

    @classmethod
    def archive_result(cls):
        if cls.result is None:
            with tempfile.TemporaryDirectory(prefix='mouse64-asar-path-') as temporary:
                raw = subprocess.check_output(
                    ['node', '-e', NODE_DRIVER],
                    input=json.dumps({'tree': str(TREE), 'temporary': temporary,
                                      'code': cls.code, 'oldCode': OLD_INSPECTOR,
                                      'avatarCode': cls.avatar_code, 'oldAvatarCode': OLD_AVATAR_INSPECTOR,
                                      'avatarNames': cls.avatar_names,
                                      'avatarFirstNested': next(name for name in cls.avatar_names if name.count('/') > 1),
                                      'names': cls.names, 'manifest': MANIFEST,
                                      'changed': cls.names[1]}).encode('utf-8'),
                    cwd=TREE / 'desktop', timeout=90)
                cls.result = cls.common.strict_json(raw)
        return cls.result

    def run_original_hash_gate(self, data):
        # Execute the unchanged production statement with its actual need().
        # No duplicated or more permissive test-only equality predicate.
        exec(self.hash_gate, {'need': self.common.need, 'data': data, 'expected': self.expected})

    def test_actual_builder_maps_all_thirty_avatar_assets_to_canonical_asar_names(self):
        self.assertEqual(self.manifest['schemaVersion'], 1)
        self.assertEqual(len(self.manifest['items']), 30)
        self.assertEqual(len(self.names), len(set(self.names)))
        for name in self.names:
            with self.subTest(name=name):
                self.assertEqual(PurePosixPath(name).as_posix(), name)
                self.assertNotIn('\\', name)
                self.assertIn('desktop/' + name, self.packaged)
        for item in self.manifest['items']:
            self.assertEqual(self.expected['mouse/avatars/' + item['path']], item['sha256'])
        workflow = (TREE / '.github/workflows/mouse-windows-ui64.yml').read_text(encoding='utf-8')
        self.assertIn("unittest discover -s ../tools -p 'test_mouse664_windows*.py'", workflow)

    def test_real_locked_asar_and_current_inspector_preserve_exact_source_hashes(self):
        result = self.archive_result()
        self.assertEqual(result['version'], '3.4.1')
        self.assertEqual(result['names'], self.names)
        self.assertEqual(set(result['modules']), {'asar.js', 'filesystem.js', 'disk.js'})
        self.assertTrue(all(len(value) == 64 for value in result['modules'].values()))
        for platform in ('win32', 'posix'):
            with self.subTest(path_api=platform):
                actual = result['cases'][platform]['actual']
                self.assertEqual(actual['hashes'], self.expected)
                self.assertEqual(list(actual['hashes']), self.names)
                self.assertTrue(all('\\' not in name for name in actual['hashes']))
                self.assertEqual(actual['package']['version'], '6.0.64')
                self.assertEqual(actual['package']['main'], 'mouse-main.cjs')
                self.run_original_hash_gate(actual)

    def test_source26_lookup_fails_on_windows_paths_but_posix_stays_unchanged(self):
        cases = self.archive_result()['cases']
        self.assertEqual(cases['win32']['old']['refused'],
                         '"mouse/avatars/manifest.json" was not found in this archive')
        self.assertEqual(cases['posix']['actual'], cases['posix']['old']['data'])

    def test_missing_archive_entry_and_tampered_source_bytes_still_refuse(self):
        cases = self.archive_result()['cases']
        changed = self.names[1]
        for platform, missing in (
                ('win32', 'mouse\\avatars\\manifest.json'),
                ('posix', MANIFEST)):
            with self.subTest(path_api=platform):
                case = cases[platform]
                self.assertEqual(case['absent'], '"' + missing + '" was not found in this archive')
                damaged = case['damaged']
                self.assertEqual(set(damaged['hashes']), set(self.expected))
                self.assertNotEqual(damaged['hashes'][changed], self.expected[changed])
                self.assertEqual({name: value for name, value in damaged['hashes'].items() if name != changed},
                                 {name: value for name, value in self.expected.items() if name != changed})
                with self.assertRaisesRegex(ValueError, 'installed runtime differs from every reviewed packaged source'):
                    self.run_original_hash_gate(damaged)
        invalid = copy.deepcopy(cases['win32']['actual'])
        invalid['hashes']['mouse\\avatars\\manifest.json'] = invalid['hashes'].pop(MANIFEST)
        with self.assertRaisesRegex(ValueError, 'installed runtime differs from every reviewed packaged source'):
            self.run_original_hash_gate(invalid)


    def test_real_windows_listing_cannot_hide_forbidden_runtime_with_correct_hashes(self):
        current = current_retired_guard()
        original = compile(OLD_RETIRED_GUARD, '<exact Source27 retired guard>', 'exec')
        retired = self.common.load('mouse662-macos-native.py', TREE).retired_runtime

        def run_guard(gate, data):
            exec(gate, {'need': self.common.need, 'retired': retired, 'data': data})

        for platform, separator in (('win32', '\\'), ('posix', '/')):
            with self.subTest(path_api=platform):
                case = self.archive_result()['cases'][platform]
                valid = case['actual']
                raw_valid = copy.deepcopy(valid['files'])
                self.run_original_hash_gate(valid)
                run_guard(current, valid)
                self.assertEqual(valid['files'], raw_valid)

                forbidden = case['forbidden']
                raw_files = copy.deepcopy(forbidden['files'])
                self.assertTrue(all(name.startswith(separator) for name in raw_files))
                for name in ('mouse-port-source28-fixture.cjs',
                             'mouse/flash/port-viewer-source28-fixture.js'):
                    self.assertIn(separator + name.replace('/', separator), raw_files)
                # The archive still contains every exact expected source byte.
                # Rejection must come from the actual retired-runtime guard.
                self.run_original_hash_gate(forbidden)
                if platform == 'win32':
                    run_guard(original, forbidden)  # Exact Source27 missed these real Windows paths.
                else:
                    with self.assertRaisesRegex(ValueError, 'retired Port/Home Share runtime shipped'):
                        run_guard(original, forbidden)
                with self.assertRaisesRegex(ValueError, 'retired Port/Home Share runtime shipped'):
                    run_guard(current, forbidden)
                self.assertEqual(forbidden['files'], raw_files)



    def test_actual_avatar_inspector_preserves_canonical_hashes_and_refuses_invalid_bytes(self):
        self.assertEqual(len(self.avatar_names), len(set(self.avatar_names)))
        self.assertTrue(all('\\' not in name and PurePosixPath(name).as_posix() == name
                            and 'desktop/' + name in self.packaged for name in self.avatar_names))
        self.assertIn(MANIFEST, self.avatar_names)
        self.assertEqual({name for name in self.avatar_names if name.startswith('mouse/avatars/')},
                         {name for name in self.names if name.startswith('mouse/avatars/')})
        first_nested = next(name for name in self.avatar_names if name.count('/') > 1)

        def run_gate(hashes):
            # Execute the real avatar inspector's unchanged production statement.
            exec(self.avatar_hash_gate, {'need': self.common.need, 'hashes': hashes,
                 'names': self.avatar_names, 'digest': self.common.digest, 'tree': TREE})

        for platform, missing in (('win32', 'mouse\\avatars\\manifest.json'), ('posix', MANIFEST)):
            with self.subTest(path_api=platform):
                case = self.archive_result()['cases'][platform]['avatar']
                self.assertEqual(case['actual'], self.avatar_expected)
                self.assertEqual(list(case['actual']), self.avatar_names)
                run_gate(case['actual'])
                self.assertEqual(case['absent'], '"' + missing + '" was not found in this archive')
                if platform == 'win32':
                    self.assertEqual(case['old']['refused'],
                                     '"' + first_nested + '" was not found in this archive')
                else:
                    self.assertEqual(case['old']['data'], case['actual'])
                damaged = case['damaged']
                changed = self.names[1]
                self.assertEqual(set(damaged), set(self.avatar_expected))
                self.assertNotEqual(damaged[changed], self.avatar_expected[changed])
                self.assertEqual({name: value for name, value in damaged.items() if name != changed},
                                 {name: value for name, value in self.avatar_expected.items() if name != changed})
                with self.assertRaisesRegex(ValueError, 'installed avatar source/assets differ from exact source'):
                    run_gate(damaged)
                invalid = copy.deepcopy(case['actual'])
                invalid['mouse\\avatars\\manifest.json'] = invalid.pop(MANIFEST)
                with self.assertRaisesRegex(ValueError, 'installed avatar source/assets differ from exact source'):
                    run_gate(invalid)

if __name__ == '__main__':
    unittest.main()
