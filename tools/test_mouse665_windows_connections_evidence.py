"""Synthetic refusal tests; these fixtures are not installed Windows evidence."""
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import struct
import tempfile
import unittest
import zlib

spec = importlib.util.spec_from_file_location('windows_connections_reader', Path(__file__).with_name('mouse665-windows-connections-evidence.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)
BINDING = {'sha':'a'*40, 'runId':'123', 'attempt':'1'}


def png():
    width = height = 320
    raw = b''.join(b'\0'+bytes(value for x in range(width) for value in ((x*3+y*5)%256,(x*y)%256,(x^y)%256,255)) for y in range(height))
    def chunk(kind, data):
        return struct.pack('>I', len(data))+kind+data+struct.pack('>I', zlib.crc32(kind+data)&0xffffffff)
    return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR', struct.pack('>IIBBBBB',width,height,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(raw))+chunk(b'IEND',b'')


class ConnectionsEvidenceTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.output = Path(self.tmp.name)
        self.summary = {'profile':r'C:\Owned\Profile','downloads':r'C:\Owned\Received','package':{'name':'owned.exe','sha256':'b'*64,'size':1},
                        'installed':{'executableSha256':'c'*64,'asarSha256':'d'*64,'nativeAddonSha256':'e'*64},'processes':{}}
        self.reports = {}
        history = {'id':'flash:'+'1'*32+':'+'2'*32,'filename':'mouse660-owned.txt','source':'flash','state':'completed','size':len(reader.PAYLOAD),
                   'sha256':hashlib.sha256(reader.PAYLOAD).hexdigest(),'nativeFolderOpened':True,'ino':123,'mtimeMs':123456,
                   'relative':'Transfer/mouse660-owned.txt','ui':{'name':'mouse660-owned.txt','detail':'Флэш','actions':['Открыть','Открыть папку']}}
        channel = {'ordered':True,'maxRetransmits':None,'maxPacketLifeTime':None}
        rtc = {'sentBytes':len(reader.PAYLOAD),'receivedBytes':len(reader.PAYLOAD),'maxMessage':16384,'direct':[{'local':'host','remote':'host'}],
               'channels':[channel],'complete':True,'error':'','sentFrames':0,'receivedFrames':0,'acceptsSent':0,'acceptsReceived':0}
        for index, mode in enumerate(('write','read')):
            pid = index+100
            log = self.output/('connections-'+mode+'.log')
            marker = 'MOUSE_660_CONNECTIONS_'+mode.upper()+'_PASS'
            log.write_text(marker+'\n')
            self.summary['processes']['connections'+mode.title()] = {'pid':pid,'exitCode':0,'log':log.name,'logSha256':reader.digest(log),'requiredMarker':marker}
            image = self.output/(mode+'-flash-downloads.png');image.write_bytes(png())
            required = [('main','#downloads-button'),('main','#library-close'),('main','.library-row[data-id="'+history['id']+'"] .library-actions button:nth-child(2)')]
            if mode == 'write':
                required += [('main','#flash-button')]*2 + [('peer',selector) for selector in ('#code-fallback>summary','#id-code-create','#confirm-code','#choose-folder','#approve-host')]
                required += [('files',selector) for selector in ('#code-fallback>summary','#id-code-join','#confirm-code','#approve-receiver','#open-received-folder')]
            checks = {'history':{**history,'afterRelaunch':mode=='read'},'retiredUiAbsent':True,'initialWindowFitsWorkArea':True,
                      'mainGeometry':{'schema':1,'stopped':True,'dropped':0,'entries':[{'at':1,'event':'before-fixture-bounds','fitsWorkArea':True},{'at':2,'event':'observer-stop'}]}}
            if mode == 'write':
                checks['flash'] = {'codesEqual':True,'codeLength':6,'actualDirectRtc':True,'sourceBytes':history['size'],'sourceSha256':history['sha256'],
                                   'completedReceiptFolder':True,'nativeFolderResult':'','sender':copy.deepcopy(rtc),'receiver':copy.deepcopy(rtc)}
            else:
                checks['actualProcessRestart'] = True
            folders = ([{'kind':'open','path':r'C:\Owned\Received\Transfer','result':''}] if mode=='write' else [])
            folders.append({'kind':'show','path':r'C:\Owned\Received\Transfer\mouse660-owned.txt'})
            self.reports[mode] = {'schema':1,'pass':True,'mode':mode,'version':'6.0.65','platform':'win32','arch':'x64','packaged':True,'actualInstalled':True,
                'fixtureOnly':True,'physicalUserDevicesVerified':False,'source':BINDING,'execution':BINDING,'pid':pid,**{key:self.summary[key] for key in ('package','installed','profile','downloads')},
                'checks':checks,'folderCalls':folders,'nativeInputs':[{'source':'User32','pid':pid,'posted':True,'surface':surface,'selector':selector,
                    'events':[{'type':'click','trusted':True,'matches':True,'selector':selector}]} for surface,selector in required],
                'captures':[{**reader.identity(image),'source':'installed owned WebContents.capturePage','width':320,'height':320}]}

    def tearDown(self):
        self.tmp.cleanup()

    def verify(self, reports=None):
        for mode, report in (reports or self.reports).items():
            (self.output/('connections-'+mode+'.json')).write_text(json.dumps(report))
        return reader.verify_connections(self.output, self.summary, BINDING, BINDING)

    def test_fixed64_reports_keep_actual_consent_byte_history_and_restart_contract(self):
        self.assertEqual(set(self.verify()), {'write','read'})

    def test_wrong_platform_untrusted_input_missing_consent_or_relay_cannot_pass(self):
        for mutation in (lambda x:x['write'].update(platform='darwin'),lambda x:x['write']['nativeInputs'][0].update(source='CGEvent'),
                         lambda x:x['write']['nativeInputs'][0]['events'][0].update(trusted=False),lambda x:x['write']['nativeInputs'].pop(),
                         lambda x:x['write']['checks']['flash'].update(codesEqual=False),
                         lambda x:x['write']['checks']['flash']['receiver']['direct'][0].update(remote='relay'),
                         lambda x:x['write']['checks']['flash']['sender'].update(sentFrames=1)):
            values=copy.deepcopy(self.reports);mutation(values)
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):self.verify(values)

    def test_received_identity_history_and_explorer_are_preserved(self):
        for mutation in (lambda x:x['read']['checks']['history'].update(sha256='f'*64),
                         lambda x:x['read']['checks']['history'].update(ino=456),lambda x:x['read']['checks'].update(actualProcessRestart=False),
                         lambda x:x['write']['folderCalls'][0].update(result='Explorer failed'),
                         lambda x:x['read']['folderCalls'][0].update(path=r'C:\Foreign\mouse660-owned.txt'),
                         lambda x:x['read']['checks']['history'].update(relative='../mouse660-owned.txt'),
                         lambda x:x['read']['checks']['mainGeometry'].update(dropped=1)):
            values=copy.deepcopy(self.reports);mutation(values)
            with self.subTest(mutation=mutation), self.assertRaises(ValueError):self.verify(values)

    def test_exact_flash_transfer_and_reveal_directories_only(self):
        root = self.output.resolve() / 'mouse64-connections-owned'
        downloads = root / 'Received'
        folder = downloads / 'Mouse Flash-bFsgwd'
        file = folder / 'Owned Files' / 'mouse660-owned.txt'
        file.parent.mkdir(parents=True)
        file.write_bytes(reader.PAYLOAD)
        for report in self.reports.values():
            report['downloads'] = str(downloads)
            report['checks']['history']['relative'] = file.relative_to(downloads).as_posix()
            report['folderCalls'][-1]['path'] = str(file)
        self.reports['write']['folderCalls'][0]['path'] = str(folder)
        def targets(reports):
            return reader.owned_transfer_directories(root, downloads, file, reports)
        self.assertEqual(targets(self.reports), (folder, file.parent))
        for mode, index, wrong in [('write', 0, downloads), ('write', 0, file.parent),
                                   ('write', -1, folder / file.name), ('read', 0, root / file.name),
                                   ('read', 0, file.parent / '..' / 'Owned Files' / file.name)]:
            bad = copy.deepcopy(self.reports)
            bad[mode]['folderCalls'][index]['path'] = str(wrong)
            with self.assertRaises(ValueError):
                targets(bad)
        file.write_bytes(b'changed')
        with self.assertRaises(ValueError):
            targets(self.reports)

    def test_explorer_requires_bounded_positive_confirmation_even_without_windows(self):
        from unittest.mock import patch
        import subprocess
        shell = self.output / 'System32/WindowsPowerShell/v1.0/powershell.exe'
        shell.parent.mkdir(parents=True)
        shell.touch()
        paths = (self.output, self.output / 'Owned Files')
        with patch.dict(reader.os.environ, SystemRoot=str(self.output)), patch.object(reader.subprocess, 'run') as run:
            for closed in (0, 2):
                line = f'MOUSE_665_CONNECTIONS_EXPLORER scans=3 closed={closed} pending=0 clear=2'
                run.return_value = subprocess.CompletedProcess([], 0, stdout=line.encode())
                reader.close_transfer_windows(paths)
                options = run.call_args.kwargs
                self.assertEqual(options['timeout'], 18)
                self.assertEqual(options['env']['MOUSE65_TRANSFER_DIRECTORY'], str(paths[0]))
                self.assertEqual(options['env']['MOUSE65_REVEAL_DIRECTORY'], str(paths[1]))
            for status, text in [(1, line), (0, ''), (0, line.replace('pending=0','pending=1')), (0, line.replace('clear=2','clear=1'))]:
                run.return_value = subprocess.CompletedProcess([], status, stdout=text.encode())
                with self.assertRaises(ValueError):
                    reader.close_transfer_windows(paths)
            run.side_effect = subprocess.TimeoutExpired('powershell', 18)
            with self.assertRaises(ValueError):
                reader.close_transfer_windows(paths)

    def test_rehashed_corrupt_png_still_fails_chunk_integrity(self):
        file=self.output/'write-flash-downloads.png';raw=bytearray(file.read_bytes());raw[-5]^=1;file.write_bytes(raw)
        self.reports['write']['captures'][0].update(reader.identity(file))
        with self.assertRaises(ValueError):self.verify()


if __name__ == '__main__':
    unittest.main()
