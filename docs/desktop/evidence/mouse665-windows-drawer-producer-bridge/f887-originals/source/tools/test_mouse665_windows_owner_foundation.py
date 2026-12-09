"""Synthetic boundary controls, never installed/native execution evidence."""
import copy
import ctypes
import importlib.util
import json
import tempfile
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch


def load(name):
    spec = importlib.util.spec_from_file_location('test_' + name.replace('-', '_'), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module


native = load('mouse665-windows-owner-native.py')
reader = load('mouse665-windows-owner-evidence.py')
rooms = load('mouse665-windows-renderer-evidence.py')
fullscreen = load('mouse665-windows-fullscreen-evidence.py')


def box(x, y, width, height):
    return dict(x=x, y=y, width=width, height=height, right=x+width, bottom=y+height)


def header(total):
    names = [('room-a-tab-'+str(i), 'placed') for i in range(1, 13)] + [('room-a-extra-'+str(i), 'outside') for i in range(1, 89)]
    if total == 101: names.insert(12, ('fixture-new-1', 'outside'))
    selected = 'fixture-new-1' if total == 101 else 'room-a-extra-88'
    left = 12 * 29 if total == 101 else total * 29 + 29 - 400
    return dict(single='true', density='icons', scrollWidth=total*29+29, clientWidth=400, scrollLeft=left, bounds=box(0, 0, 400, 44),
                newTab=dict(count=1,action='new-tab',label='New tab',bounds=box(0,8,28,28),gap=1,hit=True,
                            order=[name for name,_ in names[:12]]+['+']+[name for name,_ in names[12:]]),
                tabs=[dict(id=name, group=group, active=name==selected, iconDisplay='block', bounds=box(i*29+(29 if i>=12 else 0)-left, 0, 28, 44)) for i, (name, group) in enumerate(names)])


class OwnerKernelBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.pid, self.exe, self.epoch = 737, r'C:\owned\Mouse Browser.exe', 116444736000000000
        self.entry = dict(pid=self.pid, executable=self.exe, startedAt=100100)
        self.alive = dict(source=native.PROCESS_SOURCE, mode='write', pid=self.pid, executable=self.exe, imagePath=self.exe,
                          creationTime100ns=str(self.epoch+100000*10000), exitTime100ns='0', observedAt=100200,
                          waitResult=258, exitCode=259, terminated=False, entrySha256='a'*64)
        self.ended = dict(self.alive, exitTime100ns=str(self.epoch+101000*10000), observedAt=101001, waitResult=0, exitCode=0, terminated=True)

    def test_independent_reader_accepts_only_same_kernel_lifetime_and_real_zero_exit(self):
        native.process_record(self.alive, self.pid, self.exe)
        native.process_record(self.ended, self.pid, self.exe, ended=True, creation=self.alive['creationTime100ns'])
        reader.kernel_observation(self.alive, self.entry, 'write', 'a'*64)
        reader.kernel_observation(self.ended, self.entry, 'write', 'a'*64, True, self.alive)
        for change in ({'pid': 738}, {'imagePath': r'C:\foreign\Mouse Browser.exe'}, {'mode': 'read'}, {'entrySha256': 'b'*64},
                       {'creationTime100ns': str(int(self.alive['creationTime100ns'])+1)}, {'waitResult': 258}, {'exitCode': 259},
                       {'exitCode': 1}, {'terminated': False}, {'exitTime100ns': '0'}, {'observedAt': 100900}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                reader.kernel_observation(dict(self.ended, **change), self.entry, 'write', 'a'*64, True, self.alive)

    def test_running_pid_or_helper_boolean_cannot_replace_kernel_exit(self):
        for row in (self.alive, dict(self.alive, terminated=True), dict(self.alive, exitCode=0), dict(self.ended, creationTime100ns=str(self.epoch+99999*10000))):
            with self.subTest(row=row), self.assertRaises(ValueError):
                native.process_record(row, self.pid, self.exe, ended=True, creation=self.alive['creationTime100ns'])

    def test_actual_process_object_keeps_its_handle_for_query_wait_and_exit(self):
        events=[]; clock={'ended':False}
        class Function:
            def __init__(self, fn): self.fn=fn
            def __call__(self,*args): return self.fn(*args)
        def image(handle, _flags, output, size):
            events.append(('image', handle)); output.value=self.exe; size._obj.value=len(self.exe); return 1
        def times(handle, created, exited, _kernel, _user):
            events.append(('times', handle))
            for pointer, number in ((created,int(self.alive['creationTime100ns'])),(exited,int(self.ended['exitTime100ns']) if clock['ended'] else 0)):
                pointer._obj.dwHighDateTime=number>>32;pointer._obj.dwLowDateTime=number&0xffffffff
            return 1
        def code(handle, output): events.append(('code',handle));output._obj.value=0 if clock['ended'] else 259;return 1
        class Kernel: pass
        api=Kernel()
        callbacks={'OpenProcess':lambda flags, inherit, pid: (events.append(('open',flags,inherit,pid)) or 91),
                   'CloseHandle':lambda handle: (events.append(('close',handle)) or 1),
                   'QueryFullProcessImageNameW':image,'GetProcessTimes':times,'GetExitCodeProcess':code,
                   'WaitForSingleObject':lambda handle, timeout: (events.append(('wait',handle,timeout)) or (0 if clock['ended'] else 258)),
                   'TerminateProcess':lambda *args: self.fail('successful completed process must not be terminated')}
        for name, fn in callbacks.items(): setattr(api,name,Function(fn))
        with patch.object(native.sys,'platform','win32'), patch.object(native.ctypes,'WinDLL',return_value=api,create=True):
            process=native.ProcessObject(self.pid,self.exe); first=process.observe();clock['ended']=True;last=process.observe()
            native.process_record(last,self.pid,self.exe,ended=True,creation=first['creationTime100ns']);process.terminate();process.close()
        self.assertEqual(len([e for e in events if e[0]=='open']),1)
        self.assertEqual([e for e in events if e[0]=='close'],[('close',91)])
        self.assertTrue(all(e[1]==91 for e in events if e[0] in ('image','times','code','wait')))

    def test_parent_exit_is_archived_when_observed_before_slow_logout_child_finishes(self):
        # Execute the real coordinator loop with an explicit process/clock
        # boundary. A slow child must not postpone the parent's kernel receipt.
        clock={'ms':0}; phases={'read':(737,0,1000),'guest-read':(738,20000,40000)}
        with tempfile.TemporaryDirectory() as temp:
            output=Path(temp)
            for phase,(pid,born,exited) in phases.items():
                (output/('owner-'+phase+'-entry.json')).write_text(json.dumps({'pid':pid}))
                (output/('owner-'+phase+'-exit.json')).write_text(json.dumps({'pid':pid,'code':0,'completed':True}))
            class Process:
                def __init__(self, phase):
                    self.phase=phase;self.pid,self.born,self.exit=phases[phase]
                    self.creation=str(116444736000000000+(100000+self.born)*10000)
                def observe(self):
                    ended=clock['ms']>=self.exit
                    return dict(source=native.PROCESS_SOURCE,pid=self.pid,executable=r'C:\owned\Mouse Browser.exe',imagePath=r'C:\owned\Mouse Browser.exe',
                                creationTime100ns=self.creation,exitTime100ns=str(116444736000000000+(100000+self.exit)*10000) if ended else '0',
                                waitResult=0 if ended else 258,exitCode=0 if ended else 259,terminated=ended,observedAt=100000+clock['ms'])
                def terminate(self):pass
                def close(self):pass
            class Child:
                pid=737;returncode=None
                def poll(self):
                    self.returncode=0 if clock['ms']>=1000 else None;return self.returncode
                def wait(self,timeout):return self.poll()
                def terminate(self):raise AssertionError('completed initial process cannot be terminated')
            def observe(_output,phase,*args):
                return ({'pid':phases[phase][0]},Process(phase)) if clock['ms']>=phases[phase][1] else None
            def pause(seconds):clock['ms']+=round(seconds*1000)
            with patch.object(native,'observe_entry',side_effect=observe),patch.object(native.subprocess,'Popen',return_value=Child()) as launch, \
                 patch.object(native.time,'monotonic',side_effect=lambda:clock['ms']/1000),patch.object(native.time,'sleep',side_effect=pause), \
                 patch.object(native,'OwnedProcessGuard') as Guard:
                Guard.return_value.empty.return_value=True
                Guard.return_value.cleanup.return_value=0
                report=native.drive(self.exe,'read',output,{}, {})
            self.assertEqual(launch.call_args.kwargs['env']['MOUSE_665_OWNER_PHASE_DEADLINE'], str(report['deadlineAt']))
            self.assertIs(type(report['deadlineAt']), int)
            parent=json.loads((output/'owner-read-termination.json').read_text())
            child=json.loads((output/'owner-guest-read-termination.json').read_text())
            self.assertEqual(parent['observedAt'],101000)
            self.assertEqual(child['observedAt'],140000)
            self.assertEqual(report['observedPids'],{'read':737,'guest-read':738})


class OwnerPreEntryCleanupTests(unittest.TestCase):
    def guard(self, processes):
        # Only Win32 enumeration/query/termination is mocked. The actual
        # coordinator guard must select by executable, SID and held identity.
        self.processes, self.handles, self.events = processes, {}, []
        self.sid, self.exe = 'S-1-5-21-123-456-789-1001', r'C:\owned\Mouse Browser.exe'
        outer = self
        class Kernel:
            def K32EnumProcesses(self, output, size, used):
                live = [pid for pid, row in outer.processes.items() if row['alive']]
                for index, pid in enumerate(live): output[index] = pid
                used._obj.value = len(live) * ctypes.sizeof(native.wintypes.DWORD)
                return 1
            def OpenProcess(self, rights, inherit, pid):
                outer.assertEqual(rights, 0x1000 | 0x100000 | 0x0001)
                handle = len(outer.events) + 100
                outer.handles[handle] = outer.processes[pid]
                outer.events.append(('open', pid, handle)); return handle
            def QueryFullProcessImageNameW(self, handle, flags, output, size):
                output.value = outer.handles[handle]['exe']; size._obj.value = len(output.value); return 1
            def CloseHandle(self, handle): outer.events.append(('close', handle)); return 1
            def TerminateProcess(self, handle, code):
                outer.events.append(('terminate', handle, code)); outer.handles[handle]['alive'] = False; return 1
            def WaitForSingleObject(self, handle, timeout): return 258 if outer.handles[handle]['alive'] else 0
        def identity(handle, pid):
            row = self.handles[handle]
            self.assertEqual(pid, row['pid'])
            if not row['alive']: return None
            return {'pid': pid, 'executable': row['exe'], 'sameUser': True, 'userSID': row['sid'],
                    'identity': {'pid': pid, 'creationTime100ns': str(row['created']), 'userSID': row['sid']}}
        guard = native.OwnedProcessGuard.__new__(native.OwnedProcessGuard)
        guard.executable, guard.kernel = self.exe, Kernel()
        guard.native = SimpleNamespace(user_sid=self.sid, _sid=lambda handle: self.handles[handle]['sid'],
            existing=SimpleNamespace(same_executable_path=lambda actual, expected: native.same_path(actual, expected)),
            _owned_identity=identity)
        return guard

    def row(self, pid, *, exe=r'C:\owned\Mouse Browser.exe', sid='S-1-5-21-123-456-789-1001', created=116444737000000000):
        return dict(pid=pid, exe=exe, sid=sid, created=created, alive=True)

    def test_actual_cleanup_finds_guest_before_entry_and_never_terminates_other_executable_or_user(self):
        processes = {738:self.row(738), 739:self.row(739, exe=r'C:\foreign\Mouse Browser.exe'),
                     740:self.row(740, sid='S-1-5-21-999-999-999-1001')}
        guard = self.guard(processes)
        self.assertFalse(guard.empty())
        self.assertEqual(guard.cleanup(116444736999999999), 1)
        killed = [self.handles[event[1]]['pid'] for event in self.events if event[0] == 'terminate']
        self.assertEqual(killed, [738]); self.assertTrue(guard.empty())
        self.assertTrue(processes[739]['alive']); self.assertTrue(processes[740]['alive'])
        self.assertEqual(len([event for event in self.events if event[0] == 'open']), len([event for event in self.events if event[0] == 'close']))

    def test_preexisting_or_changed_identity_is_refused_without_signalling_a_pid(self):
        for reason in ('old', 'changed'):
            with self.subTest(reason=reason):
                guard = self.guard({738:self.row(738)})
                if reason == 'changed':
                    original, calls = guard.native._owned_identity, []
                    def identity(handle, pid):
                        value = original(handle, pid); calls.append(handle)
                        if len(calls) > 1: value['identity']['creationTime100ns'] = '116444737000000001'
                        return value
                    guard.native._owned_identity = identity
                with self.assertRaises(ValueError): guard.cleanup(116444737000000001 if reason == 'old' else 116444736999999999)
                self.assertFalse(any(event[0] == 'terminate' for event in self.events))

    def test_actual_drive_rejects_leftover_even_after_all_receipts_report_success(self):
        clock = {'ms':0}
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp)
            (output/'owner-write-entry.json').write_text(json.dumps({'pid':737}))
            (output/'owner-write-exit.json').write_text(json.dumps({'pid':737,'code':0,'completed':True}))
            class Process:
                creation = '116444737000000000'
                def observe(self):
                    return dict(source=native.PROCESS_SOURCE,pid=737,executable=r'C:\owned\Mouse Browser.exe',imagePath=r'C:\owned\Mouse Browser.exe',
                                creationTime100ns=self.creation,exitTime100ns='116444737000010000',waitResult=0,exitCode=0,terminated=True,observedAt=100001)
                def terminate(self): pass
                def close(self): pass
            child = SimpleNamespace(pid=737, returncode=0, poll=lambda:0, wait=lambda timeout:0)
            for stuck in (True, False):
                clock['ms'] = 0
                with self.subTest(stuck=stuck), patch.object(native,'observe_entry',return_value=({'pid':737},Process())), \
                     patch.object(native.subprocess,'Popen',return_value=child), patch.object(native,'OwnedProcessGuard') as Guard, \
                     patch.object(native.time,'monotonic',side_effect=lambda:clock['ms']/1000), \
                     patch.object(native.time,'sleep',side_effect=lambda seconds:clock.update(ms=clock['ms']+100000)):
                    calls = []
                    Guard.return_value.empty.side_effect = lambda: not calls.append(True) and (len(calls)==1 or not stuck)
                    Guard.return_value.cleanup.return_value = 1
                    with self.assertRaisesRegex((RuntimeError,ValueError), 'deadline|unexpected owned process'):
                        native.drive(r'C:\owned\Mouse Browser.exe','write',output,{}, {})
                    Guard.return_value.cleanup.assert_called_once()
                (output/'owner-write.log').unlink()


class CurrentRoomRawTests(unittest.TestCase):
    def test_complete_header_and_trusted_title_drag_then_refuse_old_12_cap_or_close_target(self):
        row=dict(hundred=header(100),newest=header(101),iconHit={'id':'room-a-extra-88','close':False,'title':True},
                 explicitlyClosedNewTab='fixture-new-1',roomPaneLimit=12,
                 fractionalWidths=[dict(total=total,width=width,endPadding=1,
                     strip=box(0,0,width-200,44),active=box(width-229,0,28,44),
                     scrollWidth=total*28+9,clientWidth=width-200,scrollLeft=total*28+9-(width-200))
                     for total in (100,101) for width in (1000,1015,1016,1017,1024,1440)],
                 drag={'id':'room-a-extra-88','pane':'p1','source':{'id':'room-a-extra-88','title':True,'control':False,
                      'point':{'x':386,'y':22},'closeBounds':box(386,0,14,14),
                      'down':{'trusted':True,'button':0,'id':'room-a-extra-88','title':True,'control':False}}})
        rooms.verify_room_header(row)
        mutations=[lambda v:v['hundred']['tabs'].__delitem__(slice(12,None)),lambda v:v['newest']['tabs'][12].update(active=False),
                   lambda v:v['hundred']['newTab']['order'].remove('+'),lambda v:v['hundred']['tabs'][1].update(group='outside'),
                   lambda v:v['hundred']['tabs'][-1].update(bounds=box(500,0,28,44)),
                   lambda v:v['drag']['source']['down'].update(trusted=False),lambda v:v['drag']['source'].update(control=True),
                   lambda v:v['drag']['source'].update(point={'x':393,'y':7}),lambda v:v['iconHit'].update(close=True),
                   lambda v:v.pop('fractionalWidths'),lambda v:v['fractionalWidths'].reverse(),
                   lambda v:v['fractionalWidths'][0].update(endPadding=0)]
        for mutate in mutations:
            value=copy.deepcopy(row);mutate(value)
            with self.subTest(mutate=mutate),self.assertRaises(ValueError):rooms.verify_room_header(value)

    def test_every_outside_card_action_must_fit_before_scroll_close(self):
        row={'initialRows':16,'afterClose':15,'geometry':{'scrollHeight':1600,'clientHeight':600,'scrollWidth':300,'clientWidth':300,'overflowY':'auto',
             'rows':[{'id':'room-a-extra-'+str(i+1),'card':box(0,i*100,300,100),'actions':box(0,i*100+60,300,40),'close':box(268,i*100+68,32,32)} for i in range(16)]}}
        rooms.verify_room_scroll(row)
        for mutate in (lambda v:v['geometry'].update(scrollHeight=600),lambda v:v['geometry'].update(overflowY='hidden'),
                       lambda v:v['geometry']['rows'][-1].update(close=box(268,1568,32,40)),
                       lambda v:v['geometry']['rows'][0].update(actions=box(0,90,300,40)),lambda v:v.update(afterClose=14)):
            value=copy.deepcopy(row);mutate(value)
            with self.subTest(mutate=mutate),self.assertRaises(ValueError):rooms.verify_room_scroll(value)


def drawer_fixture():
    def rect(x, y, width, height): return {'x': x, 'y': y, 'width': width, 'height': height, 'right': x + width, 'bottom': y + height}
    result = {'open': True, 'bounds': rect(0, 0, 300, 400), 'scrollHeight': 1080, 'clientHeight': 400,
            'scrollWidth': 300, 'clientWidth': 300, 'scrollTop': 0, 'overflowY': 'auto',
            'surface': {'source': 'getComputedStyle', 'selector': '#room-tabs-panel', 'tagName': 'DIALOG',
                        'backgroundColor': 'rgb(25, 33, 46)', 'backgroundImage': 'none', 'opacity': '1',
                        'backdropFilter': 'none', 'webkitBackdropFilter': '', 'webkitBackdropFilterSupported': False},
            'rows': [{'id': str(index), 'card': rect(0, index * 90, 300, 88), 'actions': rect(230, index * 90 + 20, 68, 40),
                      'close': rect(266, index * 90 + 20, 32, 40)} for index in range(12)]}
    items = []
    def add(row_id, kind, bounds):
        items.append({'index': len(items), 'tagName': 'BUTTON', 'id': 'room-tabs-close' if kind == 'drawer-close' else '',
                      'rowId': row_id, 'kind': kind, 'bounds': bounds, 'backdropFilter': 'none', 'webkitBackdropFilter': ''})
    for kind in ('view-list', 'view-grid', 'drawer-close'):
        add('', kind, rect(len(items) * 32, -36, 28, 28))
    for index, row in enumerate(result['rows']):
        add(row['id'], 'open', rect(2, index * 90 + 2, 220, 84))
        add(row['id'], 'place', rect(232, index * 90 + 22, 28, 36))
        add(row['id'], 'close', row['close'].copy())
    result['controls'] = {'source': 'getComputedStyle', 'selector': '#room-tabs-panel :is(button,select)',
                          'webkitBackdropFilterSupported': False, 'items': items}
    return result


class DrawerSurfaceContracts(unittest.TestCase):
    def test_sidebar_close_and_actions_must_fit_each_complete_card(self):
        row = drawer_fixture()
        fullscreen.drawer(row)
        for change in (lambda value: value.update(scrollWidth=400), lambda value: value.update(overflowY='hidden'),
                       lambda value: value['rows'][3]['close'].update(x=290, right=322), lambda value: value['rows'][3]['actions'].update(height=90, bottom=380),
                       lambda value: value['rows'][3]['close'].update(width=20, right=286)):
            bad = copy.deepcopy(row); change(bad)
            with self.assertRaises(ValueError): fullscreen.drawer(bad)

    def test_sidebar_computed_surface_requires_opaque_paint_and_no_supported_backdrop_filter(self):
        for color in ('rgb(255, 255, 255)', 'rgb(25, 33, 46)', 'rgb(34, 42, 61)'):
            for supported in (False, True):
                row = drawer_fixture()
                row['surface'].update(backgroundColor=color, webkitBackdropFilterSupported=supported,
                                      webkitBackdropFilter='none' if supported else '', opacity='0.25')
                row['controls']['webkitBackdropFilterSupported'] = supported
                for item in row['controls']['items']: item['webkitBackdropFilter'] = 'none' if supported else ''
                fullscreen.drawer(row)
        for change in ({'backdropFilter': 'blur(22px) saturate(1.15)'}, {'webkitBackdropFilterSupported': True, 'webkitBackdropFilter': 'blur(22px)'},
                       {'webkitBackdropFilterSupported': False, 'webkitBackdropFilter': 'none'}, {'webkitBackdropFilterSupported': 0},
                       {'webkitBackdropFilterSupported': 1, 'webkitBackdropFilter': 'none'}, {'backgroundColor': 'rgba(25, 33, 46, 0.9)'},
                       {'backgroundColor': 'rgb(256, 33, 46)'}, {'backgroundColor': True}, {'backgroundImage': 'linear-gradient(red, blue)'},
                       {'opacity': 1}, {'opacity': True}, {'opacity': ''}, {'opacity': '1.1'}, {'selector': '#settings-dialog'}):
            with self.subTest(change=change):
                row = drawer_fixture(); row['surface'].update(change)
                with self.assertRaisesRegex(ValueError, 'drawer|backdrop'): fullscreen.drawer(row)
        row = drawer_fixture(); row.pop('surface')
        with self.assertRaisesRegex(ValueError, 'computed room drawer'): fullscreen.drawer(row)

    def test_original_geometry_only_reader_did_not_require_the_observed_surface(self):
        # Exact e0fbd757 drawer block; controlled rows stop before any PNG/native boundary.
        old_source = "def drawer(value):\n    box = rectangle(value.get('bounds')); rows = value.get('rows')\n    need(value.get('open') is True and isinstance(rows, list) and len(rows) > 10\n         and len({row.get('id') for row in rows}) == len(rows) and value.get('overflowY') in ('auto', 'scroll')\n         and all(number(value.get(key)) and value[key] >= 0 for key in ('scrollHeight', 'clientHeight', 'scrollWidth', 'clientWidth', 'scrollTop'))\n         and value['scrollHeight'] > value['clientHeight'] and value['scrollWidth'] <= value['clientWidth'] + 1, 'outside sidebar needs a vertical scrollport without horizontal clipping')\n    for row in rows:\n        for name in ('actions', 'close'):\n            need(inside(row.get(name), row.get('card')), 'sidebar actions or close control are clipped by their card')\n        need(row['close']['width'] >= 28 and row['close']['height'] >= 28, 'sidebar close target is too small')\n    return box, rows\n"
        self.assertEqual(__import__('hashlib').sha256(old_source.encode()).hexdigest(), '8bd6baae3916b17d271603d21d20c44eaabd0db1e475730ed48a666f70f59576')
        namespace = dict(vars(fullscreen))
        exec(compile(old_source, 'e0fbd757:tools/mouse665-windows-fullscreen-evidence.py:drawer', 'exec'), namespace)
        for missing in (False, True):
            row = drawer_fixture()
            if missing: row.pop('surface')
            else: row['surface']['backdropFilter'] = 'blur(22px) saturate(1.15)'
            namespace['drawer'](row)
            with self.assertRaisesRegex(ValueError, 'drawer|backdrop'): fullscreen.drawer(row)

    def test_sidebar_controls_reject_original_button_blur_missing_foreign_and_boolean_evidence(self):
        row = drawer_fixture()
        self.assertEqual(len(fullscreen.drawer_controls(row['controls'], [item['id'] for item in row['rows']])), 39)
        changes = (lambda value: value.pop('controls'), lambda value: value['controls']['items'].pop(),
                   lambda value: value['controls']['items'][3].update(backdropFilter='blur(14px) saturate(1.15)'),
                   lambda value: value['controls']['items'][3].update(webkitBackdropFilter='none'),
                   lambda value: value['controls']['items'][0].update(index=False),
                   lambda value: value['controls']['items'][1].update(index=True),
                   lambda value: value['controls']['items'][3].update(index=3.0),
                   lambda value: value['controls']['items'][3].update(rowId='foreign'),
                   lambda value: value['controls']['items'][3].update(kind='close'),
                   lambda value: value['controls'].update(webkitBackdropFilterSupported=0),
                   lambda value: value['controls'].update(webkitBackdropFilterSupported=1),
                   lambda value: value['controls']['items'][3]['bounds'].update(right=223),
                   lambda value: value['controls']['items'][3]['bounds'].update(x=-10, right=210),
                   lambda value: value['controls']['items'][5]['bounds'].update(y=21, bottom=61))
        for change in changes:
            with self.subTest(change=change):
                bad = copy.deepcopy(row); change(bad)
                with self.assertRaises(ValueError): fullscreen.drawer(bad)



if __name__ == '__main__': unittest.main()
