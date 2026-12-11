#!/usr/bin/env python3
"""Explicit synthetic refusal cases; none is an installed Windows acceptance."""
import copy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import unittest
import zlib

spec = importlib.util.spec_from_file_location('windows_documents_reader', Path(__file__).with_name('mouse665-windows-documents-evidence.py'))
R = importlib.util.module_from_spec(spec)
spec.loader.exec_module(R)


def png(width, height, flat=False, stored=False):
    def chunk(kind, data):
        return struct.pack('>I', len(data))+kind+data+struct.pack('>I', zlib.crc32(kind+data)&0xffffffff)
    row = b'\x00'+b''.join(bytes((0 if flat else x%256, 30, 70, 255)) for x in range(width))
    return (b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR', struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0))
            +chunk(b'IDAT', zlib.compress(row*height, 0 if stored else 6))+chunk(b'IEND', b''))


def drop_case(name='portrait.heic', surface='guest'):
    profile = 'C:\\ci\\Profile'
    config = {'profile': profile, 'executable': 'C:\\apps\\Mouse Browser.exe', 'explorerExecutable': 'C:\\Windows\\explorer.exe', 'url': 'http://127.0.0.1:12345/owned-profile'}
    owner = {'hwnd': 100, 'executable': config['executable'], 'shellWebContentsId': 41, 'guestWebContentsId': 42}
    original = {'size': 40499, 'sha256': 'a'*64}
    file = profile+'\\DropFiles-owned\\DropFiles-owned-01\\'+name
    start, end = {'x': 100, 'y': 150}, {'x': 1100, 'y': 150}
    row = {'surface': surface, 'startedAt': 100, 'observedAt': 1100,
           'target': {'physical': end, 'webContentsId': owner[surface+'WebContentsId']},
           'event': {'trusted': True, 'at': 960, 'url': config['url'] if surface == 'guest' else 'file:///C:/apps/resources/app.asar/mouse/index.html',
                     'files': [{'name': name, 'size': original['size'], 'type': 'image/heic'}]},
           'driver': {'schema': 1, 'ok': True, 'fixtureOnly': True, 'source': 'Windows Explorer', 'coordinateSpace': 'physical-screen-pixels', 'startedAt': 110, 'finishedAt': 1000, 'deadlineUnixMs': 30100,
                      'file': {'path': file, 'name': name, **original, 'folder': str(R.PureWindowsPath(file).parent), 'folderItems': 1},
                      'target': {'pid': 42, 'hwnd': 100, 'executable': owner['executable'], 'x': 1100, 'y': 150,
                                 'bounds': {'x': 0, 'y': 0, 'width': 1280, 'height': 900}, 'workArea': {'x': 0, 'y': 0, 'width': 1440, 'height': 900}},
                      'explorer': {'pid': 57, 'hwnd': 200, 'executable': config['explorerExecutable'], 'newWindow': True,
                                   'selectedCount': 1, 'selectedPath': file, 'folder': str(R.PureWindowsPath(file).parent),
                                   'bounds': {'x': 0, 'y': 0, 'width': 560, 'height': 760},
                                   'item': {'name': name, 'processId': 57, 'offscreen': False, 'enabled': True, 'controlType': 'ControlType.ListItem',
                                            'bounds': {'x': 30, 'y': 130, 'width': 400, 'height': 40}}},
                      'input': {'backend': 'User32', 'gesture': 'one Explorer OLE drag', 'mouseDowns': 1, 'mouseUps': 1, 'posted': 2, 'pointerMoves': 33,
                                'mouseReleased': True, 'targetBefore': 100, 'targetBeforeRelease': 100, 'from': start, 'to': end, 'pointer': end,
                                'startedAt': 120, 'finishedAt': 950, 'beforeInputRemaining': 29000,
                                'path': [{'x': round(100+1000*step/32), 'y': 150} for step in range(1, 33)]},
                      'ownedExplorerClosed': True, 'originalUnchanged': True}}
    return row, original, owner, config


class DocumentsEvidence(unittest.TestCase):
    def test_explorer_selection_is_scoped_confirmed_and_bounded_before_input(self):
        driver = Path(__file__).with_name('mouse665-windows-document-drop.ps1').read_text(encoding='utf-8')
        ordered = [
            '[Mouse65ExplorerInput]::Select($filePath)', '$selectionEnd=$driverClock.ElapsedMilliseconds+12000',
            '$existing -contains $hwndValue', 'SamePath ([string]$folder.Self.Path) $item.DirectoryName',
            'SamePath $explorerPath $expectedExplorer', '$ownedExplorer=$handle',
            'SamePath ([string]$entry.Path) $filePath', 'Unexpected initial Explorer selection',
            'if ($initial.Count -eq 0)', '$view.SelectItem($entry,25)',
            '$selectionBudget=$selectionEnd-$driverClock.ElapsedMilliseconds',
            'SamePath ([string]$selected.Item(0).Path) $filePath', "'one selected owned file' $selectionBudget",
            '$receipt.selection.confirmed=$true', 'selected native Explorer file rectangle',
            'Explorer view changed before input', 'Explorer selection changed before input',
            '$beforeInputRemaining -gt 6000', '::Button($true)',
        ]
        pos = 0
        for statement in ordered:
            pos = driver.index(statement, pos) + len(statement)
        self.assertEqual(driver.count('.SelectItem('), 1)
        self.assertEqual(driver.count('::Button($true)'), 1)

    def test_explorer_hashes_the_same_literal_file_before_and_after_the_drag(self):
        env = {'PSModulePath': 'pwsh', 'pSmOdUlEpAtH': 'pwsh', 'PATH': 'keep', 'CI': 'true'}
        self.assertEqual(R.document_environment(env), {'PATH': 'keep', 'CI': 'true'})
        self.assertEqual(env['PSModulePath'], 'pwsh')
        driver = Path(__file__).with_name('mouse665-windows-document-drop.ps1').read_text(encoding='utf-8')
        self.assertNotIn('Get-FileHash', driver)
        self.assertIn('[Security.Cryptography.SHA256]::Create()', driver)
        self.assertIn('[IO.File]::OpenRead($Path)', driver)
        self.assertIn('$sha.ComputeHash($stream)', driver)
        self.assertEqual(driver.count('Fixture-Sha256 $filePath'), 2)
        self.assertLess(driver.index('$fileHash=Fixture-Sha256 $filePath'), driver.index('sha256=$fileHash'))
        self.assertLess(driver.index('sha256=$fileHash'), driver.index('::Button($true)'))
        self.assertLess(driver.index('::Button($false)'), driver.index('(Fixture-Sha256 $filePath) -ceq $fileHash'))
        self.assertIn('(Get-Item -LiteralPath $filePath).Length -eq $item.Length', driver)

    @unittest.skipUnless(os.name == 'nt', 'Windows PowerShell and desktop assemblies required')
    def test_explorer_windows_driver_dependencies_before_any_native_input(self):
        # Load the shipped assemblies and P/Invoke body without selecting files,
        # changing focus, opening Explorer windows or posting any native input.
        driver = Path(__file__).with_name('mouse665-windows-document-drop.ps1').read_text(encoding='utf-8')
        script = ("$ErrorActionPreference='Stop'\n"
                  + driver[driver.index('function Require('):driver.index('$driverClock=')]
                  + driver[driver.index('  Add-Type -AssemblyName'):driver.index('  $oldDpi=[Mouse65ExplorerInput]')]
                  + "$driverClock=[Diagnostics.Stopwatch]::StartNew();$driverLimit=[long]30000\n"
                  + "Require (Wait-Observed { $true } 'test') 'Observation failed'\n"
                  + "$layout=[Mouse65ExplorerInput].GetNestedType('INPUT',[Reflection.BindingFlags]::NonPublic)\n"
                  + "Require ([Runtime.InteropServices.Marshal]::SizeOf([type]$layout) -eq 40) 'Wrong Win64 INPUT size'\n"
                  + driver[driver.index('  $shell=New-Object -ComObject'):driver.index('  [Mouse65ExplorerInput]::Select(')]
                  + next(line for line in driver.splitlines() if '$condition=' in line)
                  + "\nRequire ($null -ne $condition -and [Mouse65ExplorerInput]::Downs -eq 0) 'Driver dependencies missing'\n")
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'check.ps1'
            path.write_text(script, encoding='utf-8-sig')
            shell = Path(os.environ['SystemRoot']) / 'System32/WindowsPowerShell/v1.0/powershell.exe'
            check = subprocess.run([str(shell), '-NoProfile', '-NonInteractive', '-STA', '-File', str(path)],
                                   env=R.document_environment(os.environ), capture_output=True, timeout=30)
            self.assertEqual(check.returncode, 0, check.stderr)

    def test_explorer_checks_the_file_and_every_directory_up_to_the_owned_profile(self):
        driver = Path(__file__).with_name('mouse665-windows-document-drop.ps1').read_text(encoding='utf-8')
        walk = driver[driver.index('$item=Get-Item'):driver.index('$items=@(Get-ChildItem')]
        self.assertNotIn('.PSIsContainer', walk)
        self.assertIn('$item -is [IO.FileInfo]', walk)
        self.assertIn('$ancestor=$item.Directory', walk)
        self.assertIn('$ancestor=$ancestor.Parent', walk)
        self.assertIn('$item.Attributes -band [IO.FileAttributes]::ReparsePoint', walk)
        self.assertIn('$ancestor.Attributes -band [IO.FileAttributes]::ReparsePoint', walk)
        self.assertIn('Require ($ancestor -and (SamePath $ancestor.FullName $ownedProfile))', walk)

    @unittest.skipUnless(shutil.which('powershell.exe') or shutil.which('pwsh'), 'PowerShell required')
    def test_real_explorer_path_walk_accepts_nested_pdf_and_refuses_another_root(self):
        # Run the shipped path and hash checks. No Explorer, window or user input.
        driver = Path(__file__).with_name('mouse665-windows-document-drop.ps1').read_text(encoding='utf-8')
        script = ("$ErrorActionPreference='Stop'\n" + driver[driver.index('function Require('):driver.index('function Remaining-')]
                  + '$filePath=$env:TEST_DROP_FILE;$ownedProfile=$env:TEST_OWNED_PROFILE\n'
                  + driver[driver.index('$item=Get-Item'):driver.index('  $receipt.file=')]
                  + "Require ($fileHash -ceq $env:TEST_SHA256) 'Fixture bytes differ'\n")
        shell = shutil.which('powershell.exe') or shutil.which('pwsh')
        with tempfile.TemporaryDirectory() as tmp:
            profile = Path(tmp).resolve() / 'Профиль Mouse'
            file = profile / 'DropFiles-IwxFNX/DropFiles-IwxFNX-01/Mouse625-original.pdf'
            file.parent.mkdir(parents=True)
            file.write_bytes(b'owned fixture')
            def check(root):
                return subprocess.run([shell, '-NoProfile', '-NonInteractive', '-Command', script],
                                      env={**R.document_environment(os.environ), 'TEST_DROP_FILE': str(file),
                                           'TEST_OWNED_PROFILE': str(root), 'TEST_SHA256': hashlib.sha256(b'owned fixture').hexdigest()},
                                      capture_output=True, timeout=15)
            valid = check(profile)
            self.assertEqual(valid.returncode, 0, valid.stderr)
            foreign = check(profile.with_name('Профиль Other'))
            self.assertNotEqual(foreign.returncode, 0)
            self.assertIn(b'Fixture escaped the owned profile', foreign.stderr)
            file.write_bytes(b'other fixture')
            changed = check(profile)
            self.assertNotEqual(changed.returncode, 0)
            self.assertIn(b'Fixture bytes differ', changed.stderr)

    def test_explorer_uses_the_same_utf8_config_as_the_installed_document_process(self):
        tools = Path(__file__).resolve().parent
        launcher = Path(R.__file__).read_text(encoding='utf-8')
        smoke = (tools.parent / 'desktop/mouse-665-windows-documents-smoke.cjs').read_text(encoding='utf-8')
        driver = (tools / 'mouse665-windows-document-drop.ps1').read_text(encoding='utf-8')
        key = 'MOUSE_664_WINDOWS_CONFIG'
        self.assertIn(f"env['{key}'] = str(config_file)", launcher)
        self.assertIn(f"fs.readFile(process.env.{key},'utf8')", smoke)
        self.assertIn(f"$env:{key} -match", driver)
        self.assertIn(f"Get-Content -LiteralPath $env:{key} -Raw -Encoding UTF8 | ConvertFrom-Json", driver)

    def test_actual_drop_reader_checks_both_shell_and_guest(self):
        for surface in ('shell', 'guest'):
            row, original, owner, config = drop_case(surface=surface)
            R.trusted_drop(row, 42, 'portrait.heic', original, owner, config)

    def test_same_name_fake_drop_other_window_missing_input_or_stale_receipt_never_passes(self):
        mutations = [lambda v: v['event'].update(trusted=False), lambda v: v['event']['files'].append({'name':'extra','size':1}),
                     lambda v: v['event'].update(url='https://another.example/'), lambda v: v['event']['files'][0].update(size=40498),
                     lambda v: v['target'].update(webContentsId=41), lambda v: v['driver'].update(source='DOM'),
                     lambda v: v['driver'].update(emergencyRelease=True), lambda v: v['driver'].update(ownedExplorerClosed=False),
                     lambda v: v['driver']['file'].update(path='C:\\foreign\\portrait.heic'),
                     lambda v: v['driver']['file'].update(sha256='b'*64), lambda v: v['driver']['file'].update(folderItems=2),
                     lambda v: v['driver']['explorer'].update(selectedCount=2), lambda v: v['driver']['explorer'].update(newWindow=False),
                     lambda v: v['driver']['explorer'].update(executable='C:\\fake\\explorer.exe'),
                     lambda v: v['driver']['explorer']['item'].update(offscreen=True),
                     lambda v: v['driver']['explorer']['item']['bounds'].update(y=200),
                     lambda v: v['driver']['target'].update(pid=43), lambda v: v['driver']['target'].update(hwnd=999),
                     lambda v: v['driver']['target']['bounds'].update(width=1000),
                     lambda v: v['driver']['input'].update(backend='WM_DROPFILES'),
                     lambda v: v['driver']['input'].update(mouseDowns=2), lambda v: v['driver']['input'].update(mouseUps=0),
                     lambda v: v['driver']['input'].update(mouseReleased=False), lambda v: v['driver']['input'].update(targetBeforeRelease=999),
                     lambda v: v['driver']['input']['path'][0].update(x=2000), lambda v: v['driver']['input']['path'].pop(),
                     lambda v: v['driver']['input'].update(pointer={'x': 1101, 'y': 150}),
                     lambda v: v['driver']['input'].update(finishedAt=1101), lambda v: v.update(observedAt=999),
                     lambda v: v['driver']['input'].update(beforeInputRemaining=6000),
                     lambda v: v['driver'].update(deadlineUnixMs=40100)]
        for index, mutate in enumerate(mutations):
            row, original, owner, config = drop_case();mutate(row)
            with self.subTest(index=index), self.assertRaises(ValueError):
                R.trusted_drop(row, 42, 'portrait.heic', original, owner, config)

    def test_close_wait_cannot_accept_service_deletion_without_original_handler_completion(self):
        baseline = {'room': 'owned-room', 'tabs': ['page-a', 'page-b']}
        value = {'room': 'owned-room', 'tabs': ['page-a', 'page-b'], 'switching': False, 'classic': '', 'view': 'grid', 'classicPane': False, 'documents': 0,
                 'probe': {'observed': True, 'trusted': True, 'invocations': 1, 'returnedPromise': True, 'completed': True, 'error': None,
                           'selector': '#stage .pane[data-pane=p0] [data-pane-action=remove]', 'startedAt': 100, 'completedAt': 120}}
        R.close_ready(value, baseline)
        for mutate in (lambda v: v['probe'].update(completed=False), lambda v: v['probe'].update(returnedPromise=False),
                       lambda v: v['probe'].update(invocations=2), lambda v: v['probe'].update(trusted=False),
                       lambda v: v['probe'].update(error={'message':'close failed'}), lambda v: v.update(classic='document-id'),
                       lambda v: v.update(room='another-room'), lambda v: v['tabs'].append('hidden-document'), lambda v: v.update(documents=1)):
            other = copy.deepcopy(value);mutate(other)
            with self.assertRaises(ValueError):
                R.close_ready(other, baseline)

    def test_actual_renderer_pixel_field_and_portrait_fit_are_required(self):
        image = {'complete': True, 'naturalWidth': 1080, 'naturalHeight': 1920, 'width': 270, 'height': 480,
                 'viewportWidth': 1000, 'viewportHeight': 500, 'fit': 'true', 'pixels': [57, 122, 197, 255]*16}
        R.image_view(image)
        for mutate in (lambda v: v.update(complete=False), lambda v: v.update(naturalWidth=1920),
                       lambda v: v.update(width=500), lambda v: v.update(viewportHeight=479),
                       lambda v: v.update(pixels=[0, 0, 0, 255]*16), lambda v: v['pixels'].pop(),
                       lambda v: v.update(data=v.pop('pixels'))):
            value = copy.deepcopy(image);mutate(value)
            with self.assertRaises(ValueError):
                R.image_view(value)

    def test_png_bytes_and_true_jpeg_tiff_heic_inputs_bind_the_decoder_aspect_proof(self):
        with tempfile.TemporaryDirectory(prefix='mouse64-documents-codecs-') as temporary:
            directory=Path(temporary);fixtures=Path(__file__).parent/'fixtures/mouse664-windows-images';rows=[]
            for name, values in R.IMAGES.items():
                width, height = values[3:]
                file=directory/('documents-thumbnail-'+name+'.png');file.write_bytes(png(width, height))
                rows.append({'input': name, **dict(zip(('sourceWidth', 'sourceHeight', 'orientation', 'width', 'height'), values)),
                             **R.identity(file), 'decoder': 'Windows Imaging Component'})
            for name in ('oriented.jpg', 'portrait.tiff', 'portrait.heic'):
                shutil.copyfile(fixtures/name, directory/('documents-fixture-'+name))
            R.verify_codecs(directory, rows)
            for mutate in (lambda v: v.pop(), lambda v: v[2].update(orientation=1), lambda v: v[4].update(width=320),
                           lambda v: v[4].update(decoder='PNG renamed to HEIC'), lambda v: v[0].update(sha256='f'*64)):
                changed=copy.deepcopy(rows);mutate(changed)
                with self.assertRaises(ValueError):
                    R.verify_codecs(directory, changed)
            file=directory/rows[4]['name'];original=file.read_bytes()
            for raw in (png(320, 180), png(180, 320, flat=True), original[:-1]+bytes((original[-1]^1,))):
                file.write_bytes(raw);changed=copy.deepcopy(rows);changed[4].update(R.identity(file))
                with self.assertRaises(ValueError):
                    R.verify_codecs(directory, changed)
            file.write_bytes(original)
            heic=directory/'documents-fixture-portrait.heic';heic.write_bytes((fixtures/'portrait.png').read_bytes())
            with self.assertRaises(ValueError):
                R.verify_codecs(directory, rows)

    def test_complete_material_reader_consumes_the_driver_schema_and_retains_refusals(self):
        # All events and output pixels here are explicitly synthetic unit data;
        # the actual nine original formats come from the shipped fixture code.
        tree=Path(__file__).resolve().parents[1]
        with tempfile.TemporaryDirectory(prefix='mouse64-documents-material-') as temporary:
            directory=Path(temporary);generated=directory/'generated';generated.mkdir()
            subprocess.run(['node', '-e', 'require(process.argv[1]).createFixtures(process.argv[2]).catch(e=>{console.error(e);process.exitCode=1})',
                            str(tree/'desktop/mouse-document-fixtures.cjs'), str(generated)], check=True, capture_output=True, timeout=15)
            fixtures=tree/'tools/fixtures/mouse664-windows-images';manifest=json.loads((fixtures/'documents-manifest.json').read_text())
            originals=[]
            for source in [*sorted(generated.iterdir()),*[fixtures/name for name in R.IMAGES]]:
                target=directory/('documents-fixture-'+source.name);shutil.copyfile(source,target);originals.append(R.identity(target))
            _, _, owner, config=drop_case()
            summary={'source':{'sha':'a'*40,'runId':'123','attempt':'1'},'execution':{'sha':'a'*40,'runId':'123','attempt':'1'},
                     'package':{'name':'Mouse-Browser-6.0.65-Windows-x64.exe','size':123456789,'sha256':'b'*64},
                     'installed':{'executableSha256':'c'*64,'asarSha256':'d'*64,'nativeAddonSha256':'e'*64},'profile':config['profile'],
                     'driver':{'sha256':'f'*64},'process':{'pid':42}}
            value={key:copy.deepcopy(summary[key]) for key in ('source','execution','package','installed','profile')}
            value.update(schema=1,passed=True,version='6.0.65',platform='win32',arch='x64',packaged=True,actualInstalled=True,fixtureOnly=True,
                         physicalUserDeviceVerified=False,pid=42,driverSha256='f'*64,nativeOwner=owner,inputs=originals,
                         originalAfter=copy.deepcopy(originals),imageFixtureManifest=manifest,originalFilesUnchanged=True,originalPagesPreserved=True,
                         documentsClosed=True,invalidImageInputsRejected=True,baseline={'room':'owned-room','tabs':['page-a','page-b']},
                         fixtureIsolation={'method':'rename','files':[{'folder':'DropFiles-owned-'+str(i+1).zfill(2),'name':row['name'].removeprefix('documents-fixture-'),
                                           'size':row['size'],'sha256':row['sha256'],'sameFile':True,'originalRemoved':True,'entries':1} for i,row in enumerate(originals)]},
                         imageCodecs=[],drops=[],cancellations=[],screenshots=[],nativeInputs=[])
            for name, dimensions in R.IMAGES.items():
                file=directory/('documents-thumbnail-'+name+'.png');file.write_bytes(png(*dimensions[3:]))
                value['imageCodecs'].append({'input':name,**dict(zip(('sourceWidth','sourceHeight','orientation','width','height'),dimensions)),**R.identity(file),'decoder':'Windows Imaging Component'})
            image={'complete':True,'naturalWidth':1080,'naturalHeight':1920,'width':270,'height':480,'viewportWidth':1000,'viewportHeight':500,'fit':'true','pixels':[57,122,197,255]*16}
            def drop(name,surface):
                row,_,_,_=drop_case(name,surface);original=next(item for item in originals if item['name']=='documents-fixture-'+name)
                row['driver']['file'].update(size=original['size'],sha256=original['sha256']);row['event']['files'][0]['size']=original['size']
                return row,original
            for index,(kind,name,surface) in enumerate(R.DROPS):
                row,original=drop(name,surface);view={'id':'document-'+str(index),'visible':True,'readOnly':True,'busy':'false','name':name,'kind':kind}
                if kind=='pdf':view['pdf']={'width':360,'text':'Mouse625 PDF fixture'}
                elif kind=='docx':view.update(wordReadOnly=1,text='Mouse625 body original Mouse625 table retained')
                elif kind=='xlsx':view.update(sheet='true',cells={'A1':'2','A2':'3','B1':'Shared original retained','D1':'5'})
                else:view['image']=copy.deepcopy(image)
                row.update(id=view['id'],kind=kind,input=name,originalSha256=original['sha256'],readback=view,
                           closeReadiness={'room':'owned-room','tabs':['page-a','page-b'],'switching':False,'classic':'','view':'grid','classicPane':False,'documents':0,
                            'probe':{'observed':True,'trusted':True,'invocations':1,'returnedPromise':True,'completed':True,'error':None,'selector':'#stage .pane[data-pane=p0] [data-pane-action=remove]','startedAt':100,'completedAt':120}})
                value['drops'].append(row)
            for reason in ('room','navigation'):
                row,_=drop('Mouse625-original.txt','guest');row.update(reason=reason,fixtureReadBarrier=True,documents=0,
                    **{'from':'owned-room','to':'other-room' if reason=='room' else 'owned-room','beforeNavigation':1,'afterNavigation':2})
                value['cancellations'].append(row)
            selectors=['#stage .pane[data-pane=p0] [data-pane-action=remove]']*6+['[data-image-original]','[data-image-fit]','#temperature-button','[data-tone-theme="light"]','.document-heading']
            value['nativeInputs']=[{'selector':name,'source':'User32','pid':42,'posted':True,'webContentsId':41,'events':[{'type':'click','trusted':True,'matches':True}]} for name in selectors]
            frame=png(800,600,stored=True)
            for name in ['documents-'+name+'.png' for _,name,_ in R.DROPS]+['documents-image-light.png']:
                file=directory/name;file.write_bytes(frame);value['screenshots'].append({**R.identity(file),'width':800,'height':600,'source':'installed owned WebContents.capturePage','webContentsId':41})
            value['imageViews']={'actual':{'image':{'width':1080,'height':1920}},'light':{'image':copy.deepcopy(image)}}
            R.verify_material(directory,value,summary,config,manifest)
            for mutate in (lambda v:v['screenshots'].pop(),lambda v:v['drops'][5]['readback']['image'].update(naturalHeight=1080),
                           lambda v:v['originalAfter'][0].update(sha256='0'*64),lambda v:v['nativeInputs'].pop(),
                           lambda v:v['drops'][0]['closeReadiness']['probe'].update(completed=False)):
                changed=copy.deepcopy(value);mutate(changed)
                with self.assertRaises(ValueError):R.verify_material(directory,changed,summary,config,manifest)


def retained_contents_fixture(retire=False):
    execution = {'sha': 'a'*40, 'runId': '123', 'attempt': '1'}
    registry = [{'id': i, 'objectId': 100+i, 'type': 'window' if i != 9 else 'independent-fixture-type',
                 'url': 'https://owned.invalid/'+str(i), 'sessionId': 7, 'sessionStoragePath': 'C:\\owned-fixture', 'destroyed': False}
                for i in (1, 2, 3, 9)]
    before = {'at': 10, 'registry': registry, 'shell': {'id': 1, 'objectId': 101, 'destroyed': False},
              'owned': [{'collection': collection, 'key': key, 'tabId': key, 'pageObjectId': 200+i,
                         'webContentsId': i, 'objectId': 100+i, 'destroyed': False}
                        for collection, key, i in [('providers', 'provider', 3), ('tabs', 'page', 2)]]}
    value = {'schema': 1, 'phase': 'PDF/Word/Excel', 'source': 'Electron web-contents-created and getAllWebContents',
             'version': '6.0.65', 'platform': 'win32', 'arch': 'x64', 'pid': 42, 'execution': execution,
             'startedAt': 9, 'finishedAt': 31, 'boundary': 'two-panes', 'disposed': True, 'objectReferencesRetained': True,
             'created': [], 'retired': [], 'readErrors': [], 'before': before, 'after': copy.deepcopy(before)}
    value['after']['at'] = 30
    if retire:
        value['after']['registry'].pop()
        value['retired'].append({'event': 'destroyed', 'origin': 'baseline', 'at': 20, 'contents': copy.deepcopy(registry[-1])})
    return value, execution


class RetainedDocumentWebContents(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('retained632_contents', Path(__file__).with_name('mouse665-windows-retained.py'))
        cls.reader = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.reader)

    def test_actual_phase_allows_stable_inventory_and_recorded_unowned_retirement(self):
        for retire in (False, True):
            value, execution = retained_contents_fixture(retire)
            result = self.reader.document_web_contents_phase(value, 42, execution)
            self.assertEqual(result['createdCount'], 0)
            self.assertEqual(result['retiredIds'], [9] if retire else [])
            self.assertEqual(result['ownedObjectsPreserved'], 2)

    def test_transient_allocation_and_owned_replacement_or_loss_refuse(self):
        mutations = [lambda v: v['created'].append({'event': 'web-contents-created', 'at': 20, 'contents': {'id': 20}}),
                     lambda v: v['after']['owned'].pop(), lambda v: v['after']['shell'].update(objectId=999),
                     lambda v: v['after']['owned'][0].update(pageObjectId=999),
                     lambda v: v['after']['owned'][1].update(objectId=999),
                     lambda v: v['after']['owned'][0].update(destroyed=True),
                     lambda v: v['after']['registry'].pop(1),
                     lambda v: v['after']['registry'][1].update(objectId=999),
                     lambda v: v['after']['registry'][1].update(sessionId=999),
                     lambda v: v['after']['registry'][1].update(sessionStoragePath='C:\\foreign'),
                     lambda v: v['after']['registry'][1].update(type='different-type'),
                     lambda v: v.update(objectReferencesRetained=False)]
        for mutate in mutations:
            value, execution = retained_contents_fixture(); mutate(value)
            with self.assertRaises(ValueError):
                self.reader.document_web_contents_phase(value, 42, execution)

    def test_missing_stale_forged_or_unobserved_departure_never_substitutes_for_phase(self):
        mutations = [lambda v: v.pop('created'), lambda v: v.pop('before'), lambda v: v.update(disposed=False),
                     lambda v: v.update(boundary='error'), lambda v: v['readErrors'].append('metadata failed'),
                     lambda v: v.update(pid=43), lambda v: v.update(pid=True), lambda v: v.update(schema=True),
                     lambda v: v['execution'].update(sha='b'*40), lambda v: v['execution'].update(attempt='2'),
                     lambda v: v['after'].update(at=8), lambda v: v['retired'][0].update(at=32),
                     lambda v: v['retired'][0].update(event='unknown'), lambda v: v['retired'][0].update(origin='created'),
                     lambda v: v['retired'][0]['contents'].update(url='https://substituted.invalid'),
                     lambda v: v['retired'].clear(), lambda v: v['retired'].append(copy.deepcopy(v['retired'][0])),
                     lambda v: v['after']['shell'].update(id=True),
                     lambda v: v['after']['owned'][0].update(destroyed=0),
                     lambda v: v['after']['registry'][0].update(id=True)]
        for index, mutate in enumerate(mutations):
            value, execution = retained_contents_fixture(True); execution = copy.deepcopy(execution); mutate(value)
            with self.subTest(index=index), self.assertRaises(ValueError):
                self.reader.document_web_contents_phase(value, 42, execution)
        value, execution = retained_contents_fixture()
        value['after']['registry'][1]['url'] = 'https://owned.invalid/ordinary-navigation'
        self.reader.document_web_contents_phase(value, 42, execution)
        # Explicitly catch Python's True == 1 alias in an otherwise equal AFTER identity.
        value['before']['shell']['objectId'] = value['after']['shell']['objectId'] = 1
        value['before']['registry'][0]['objectId'] = value['after']['registry'][0]['objectId'] = 1
        self.reader.document_web_contents_phase(value, 42, execution)
        value['after']['shell']['objectId'] = True
        with self.assertRaises(ValueError): self.reader.document_web_contents_phase(value, 42, execution)

    def test_existing_write_acceptance_requires_raw_phase_and_actual_process_binding(self):
        value, execution = retained_contents_fixture(True)
        report = {'ok': True, 'restored': True, 'version': '6.0.65', 'platform': 'win32', 'arch': 'x64', 'webContentsPhase': value,
                  'twoPanes': {'noExtraWebContents': True, 'webContentsCountBefore': 4, 'webContentsCountAfter': 3,
                               'webContentsIdsBefore': [1, 2, 3, 9], 'webContentsIdsAfter': [1, 2, 3]}}
        env = dict(zip(('GITHUB_SHA', 'GITHUB_RUN_ID', 'GITHUB_RUN_ATTEMPT'), execution.values()))
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory); file = root/'mouse-632-documents.json'
            file.write_text(json.dumps(report), encoding='utf-8')
            result = self.reader.document_web_contents_acceptance(root, {'pid': 42}, env)
            self.assertEqual(result['reportSha256'], self.reader.sha256(file))
            with self.assertRaises(ValueError): self.reader.document_web_contents_acceptance(root, {'pid': 43}, env)
            for mutate in (lambda v: v.pop('webContentsPhase'), lambda v: v.update(ok=False),
                           lambda v: v['twoPanes'].update(webContentsCountAfter=4),
                           lambda v: v['twoPanes']['webContentsIdsAfter'].__setitem__(0, True)):
                changed = copy.deepcopy(report); mutate(changed); file.write_text(json.dumps(changed), encoding='utf-8')
                with self.assertRaises(ValueError): self.reader.document_web_contents_acceptance(root, {'pid': 42}, env)


if __name__ == '__main__':
    unittest.main()
