"""Independent Windows65 new-tab room placement and live-page evidence checks."""
import hashlib
import importlib.util
import math
from pathlib import Path
import re

def load(name):
    spec = importlib.util.spec_from_file_location(name.replace("-", "_"), Path(__file__).with_name(name))
    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module); return module

C = load("mouse665-windows-common.py")
P = load("mouse665-windows-retained-631-acceptance.py")
SOURCES = ["desktop/mouse-665-windows-room-capacity-smoke.cjs", "desktop/mouse-665-windows-room-capacity.test.cjs",
           "tools/mouse665-windows-room-capacity-evidence.py", "tools/test_mouse665_windows_room_capacity_evidence.py",
           "desktop/mouse-631-smoke-helpers.cjs", "desktop/mouse-645-account-smoke.cjs", "desktop/mouse-633-smoke-helpers.cjs",
           "desktop/mouse-665-windows-window-capture.cjs", "desktop/mouse-665-windows-input.cjs", "desktop/mouse-windows-input.cjs",
           "desktop/mouse/room-tabs.js", "desktop/mouse/browser.js", "desktop/mouse/layout.js",
           "tools/mouse665-windows-common.py", "tools/mouse665-windows-retained-631-acceptance.py"]



def need(value, message):
    if not value:
        raise ValueError('Windows65 room capacity: ' + message)


def leaves(tree):
    result = []

    def visit(node, depth=0):
        need(isinstance(node, dict) and depth < 12, 'bounded layout required')
        if 'id' in node:
            need(set(node) == {'id'} and isinstance(node['id'], str) and re.fullmatch(r'p[0-9]{1,8}', node['id']), 'invalid pane')
            result.append(node['id'])
        else:
            need(set(node) == {'axis', 'ratio', 'a', 'b'} and node['axis'] in ('x', 'y')
                 and type(node['ratio']) in (int, float) and math.isfinite(node['ratio']) and .08 <= node['ratio'] <= .92, 'invalid split')
            visit(node['a'], depth+1);visit(node['b'], depth+1)

    visit(tree)
    need(1 <= len(result) <= 12 and len(set(result)) == len(result), 'layout exceeds twelve unique panes')
    return result


def boxes(tree, width, height, gap):
    need(all(type(v) in (int, float) and math.isfinite(v) for v in (width, height, gap))
         and width > 0 and height > 0 and gap >= 0, 'actual workspace dimensions required')
    rows = []
    rounded = lambda number: math.floor(number+.5)

    def visit(node, w, h):
        if 'id' in node:
            rows.append({'id': node['id'], 'width': w, 'height': h});return
        size = w if node['axis'] == 'x' else h
        available = size-min(size, rounded(gap));first = rounded(available*node['ratio']);second = available-first
        if node['axis'] == 'x':
            visit(node['a'], first, h);visit(node['b'], second, h)
        else:
            visit(node['a'], w, first);visit(node['b'], w, second)

    visit(tree, rounded(width), rounded(height))
    return rows


def split(tree, pane, axis, inserted):
    if 'id' in tree:
        return {'axis': axis, 'ratio': .5, 'a': tree, 'b': {'id': inserted}} if tree['id'] == pane else tree
    return {**tree, 'a': split(tree['a'], pane, axis, inserted), 'b': split(tree['b'], pane, axis, inserted)}


def state(value):
    need(isinstance(value, dict), 'room snapshot required')
    panes = leaves(value.get('tree'))
    need(isinstance(value.get('desktopId'), str) and value['desktopId'] and isinstance(value.get('epoch'), str) and value['epoch'], 'room/snapshot binding required')
    for key in ('ids', 'main', 'placed', 'outside', 'header'):
        rows = value.get(key)
        need(isinstance(rows, list) and all(isinstance(v, str) and v for v in rows) and len(set(rows)) == len(rows), 'unique '+key+' identities required')
    need(set(value['main']) <= set(value['ids']), 'main tab ownership differs')
    slots, pins = value.get('slots'), value.get('pins')
    need(isinstance(slots, dict) and set(slots) <= set(panes) and all(isinstance(v, str) for v in slots.values())
         and all(not v or v in value['main'] for v in slots.values()), 'slot ownership differs')
    placed = [v for v in slots.values() if v]
    need(len(set(placed)) == len(placed) and set(placed) == set(value['placed']) and set(value['outside']) == set(value['main'])-set(placed), 'room partition differs')
    need(type(value.get('count')) is int and value['count'] == len(value['outside']) and value.get('active') in panes, 'room counter or active pane differs')
    need(isinstance(pins, dict) and set(pins) <= set(panes) and all(v == slots.get(k, '') for k, v in pins.items()), 'pin contents differ')
    need(value.get('classic') == '' or value['classic'] in value['main'], 'classic tab is not in this room')
    need(set(value['header']) == (set(value['main']) if value['classic'] else set(placed)), 'header truncates or invents tabs')
    need(value.get('view') == ('classic' if value['classic'] else 'grid'), 'actual renderer mode differs')
    geometry = value.get('workspace', {})
    boxes(value['tree'], geometry.get('width'), geometry.get('height'), geometry.get('gap'))
    return panes


def transition(before, after, id_):
    panes = state(before);state(after)
    need(isinstance(id_, str) and id_ and id_ not in before['ids'] and after['desktopId'] == before['desktopId'] and after['epoch'] == before['epoch'], 'new tab crossed room or snapshot')
    need(set(after['ids']) == set(before['ids']) | {id_} and set(after['main']) == set(before['main']) | {id_}
         and after['classic'] == id_ and after.get('home') is True and after['pins'] == before['pins'], 'new tab lost old tabs, pins or ordinary classic selection')
    free = next((p for p in panes if p not in before['pins'] and not before['slots'].get(p)), None)
    tree, target = before['tree'], free
    available = [p for p in panes if p not in before['pins']]
    if not target and len(panes) < 12 and available:
        geometry = before['workspace']
        choices = [b for b in boxes(tree, geometry['width'], geometry['height'], geometry['gap']) if b['id'] in available]
        largest = max(choices, key=lambda b: b['width']*b['height'])
        target = 'p'+str(max(int(p[1:]) for p in panes)+1)
        tree = split(tree, largest['id'], 'y' if largest['height'] > largest['width'] else 'x', target)
    need(after['tree'] == tree and after['slots'] == ({**before['slots'], target: id_} if target else before['slots'])
         and after['active'] == (target or before['active']), 'new tab did not use the empty/largest unpinned pane within twelve')
    need(set(after['outside']) == (set(before['outside']) if target else set(before['outside']) | {id_}), 'an earlier outside tab moved or a new tab was lost')
    return {'placed': bool(target), 'pane': target}



def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def native_click(native, facts, previous):
    need(native.get('source') == 'User32' and native.get('action') == 'click' and native.get('selector') == '#new-tab'
         and type(native.get('pid')) is int and native['pid'] == facts['pid']
         and type(native.get('webContentsId')) is int and native['webContentsId'] == facts['shellWebContentsId']
         and native.get('posted') is True and number(native.get('at')) and number(native.get('observedAt'))
         and previous <= native['at'] <= native['observedAt'] <= facts['completedAt']
         and number(native.get('zoom')) and 0 < native['zoom'] <= 5 and C.rectangle(native.get('contentBounds')),
         'new-tab click must belong to the actual installed shell and time interval')
    for axis, extent in (('x', 'width'), ('y', 'height')):
        client, point, bounds = native.get('clientPoint', {}).get(axis), native.get('point', {}).get(axis), native['contentBounds']
        need(number(client) and type(point) is int and 0 <= client*native['zoom'] < bounds[extent]
             and point == math.floor(bounds[axis]+client*native['zoom']+.5), 'native point differs from the actual shell mapping')
    clicks = [event for event in native.get('events', []) if event.get('type') == 'click']
    need(len(clicks) == 1, 'each ordinary new-tab action requires one actual click')
    event = clicks[0]
    need(event.get('trusted') is True and event.get('matches') is True and event.get('selector') == '#new-tab'
         and number(event.get('at')) and native['at'] <= event['at'] <= native['observedAt']
         and all(number(event.get(axis)) and abs(event[axis]-native['clientPoint'][axis]) <= 2 for axis in ('x', 'y')),
         'trusted native input did not reach the ordinary new-tab control')


def verify_capacity(proof, facts):
    pid = facts['pid']
    need(type(proof.get('schema')) is int and proof['schema'] == 1 and proof.get('version') == '6.0.65'
         and type(proof.get('pid')) is int and proof['pid'] == pid and 'actualCGEvent' not in proof
         and all(proof.get(k) is True for k in ('fixtureOnly', 'actualInstalled', 'actualUser32', 'passed')), 'complete Windows installed proof required')
    original, initial, final = (proof.get(k, {}) for k in ('original', 'initial', 'after'))
    state(original);state(initial);state(final)
    need(len(original['main']) == 3 and len(original['placed']) == 2 and len(original['outside']) == 1
         and original['pins'] == {} and original['classic'] == '', 'isolated three/two/one room prerequisite missing')
    global_ids = proof.get('allBefore')
    need(isinstance(global_ids, list) and all(isinstance(v, str) and v for v in global_ids)
         and len(set(global_ids)) == len(global_ids) and set(original['ids']) <= set(global_ids), 'unique original global identities required')
    need(final == original and proof.get('allAfter') == global_ids and set(original['ids']) <= set(initial['ids']), 'original room or global live membership changed')
    need(initial['desktopId'] == original['desktopId'] and initial['epoch'] == original['epoch'] and len(initial['main']) == 8
         and initial['placed'] == [] and len(initial['outside']) == 8 and initial['tree'] == {'id': 'p1'} and initial['slots'] == {'p1': ''}, 'actual zero-in/eight-outside starting condition absent')
    retained = proof.get('retainedBefore', [])
    need(len(retained) == 3 and len({p.get('webContentsId') for p in retained}) == 3 and {p.get('id') for p in retained} == set(original['main'])
         and proof.get('retainedAfter') == retained, 'original live WebContents/documents/drafts changed')
    for page in retained:
        need(type(page.get('webContentsId')) is int and page['webContentsId'] > 0 and isinstance(page.get('url'), str)
             and page['url'].startswith(facts['fixtureOrigin']+'/capacity/') and re.fullmatch(r'[123]/', page['url'].split('/capacity/')[-1])
             and number(page.get('timeOrigin')) and page['timeOrigin'] > 0 and re.fullmatch(r'[a-f0-9]{64}', page.get('draftSha256', '')), 'raw owned document identity absent')
    cases = proof.get('cases', [])
    need([c.get('name') for c in cases] == ['growth-'+str(i) for i in range(1, 14)]+['empty-twelfth', 'all-pinned', 'unpinned-sibling'], 'complete growth/capacity/pin scenario order required')
    need(isinstance(facts.get('nativeInputs'), list) and len(facts['nativeInputs']) == 16, 'exact sixteen real native actions required')
    ids, previous_at = set(), facts['startedAt']
    for index, row in enumerate(cases):
        before, after, id_ = row.get('before', {}), row.get('after', {}), row.get('id')
        placement = transition(before, after, id_)
        need(row.get('placement') == placement and id_ not in ids and id_ not in global_ids and proof.get('members', {}).get(id_) == original['desktopId']
             and row.get('retained') == retained, 'native membership or unchanged live document evidence differs')
        ids.add(id_)
        saved = row.get('saved', {})
        need(saved.get('tree') == after['tree'] and saved.get('slots') == after['slots'] and saved.get('active') == after['active']
             and saved.get('pinnedPanes', {}) == after['pins'], 'automatic placement was not saved in the real room bank')
        native = row.get('input', {})
        need(native == facts['nativeInputs'][index] and type(native.get('pid')) is int and native['pid'] == pid
             and native.get('source') == 'User32' and native.get('posted') is True
             and type(native.get('webContentsId')) is int and native['webContentsId'] == facts['shellWebContentsId']
             and number(native.get('at')) and number(native.get('observedAt'))
             and previous_at <= native['at'] <= native['observedAt'] <= facts['completedAt'], 'ordered native input must match the actual shell ledger')
        if index == 1:
            menu = native.get('menu', [])
            need(native.get('action') == 'key' and native.get('name') == 'NEW_TAB' and native.get('chord') == 'CTRL+T'
                 and len(menu) == 1 and menu[0].get('name') == 'new-tab' and number(menu[0].get('at'))
                 and native['at'] <= menu[0]['at'] <= native['observedAt'], 'actual User32 Ctrl+T must reach the ordinary menu action')
        else:
            native_click(native, facts, previous_at)
        previous_at = native['observedAt']
        if index < 13:
            previous = initial if index == 0 else cases[index-1]['after']
            need(all(before[k] == previous[k] for k in ('tree', 'slots', 'pins', 'active', 'classic', 'ids', 'main', 'placed', 'outside'))
                 and len(after['placed']) == min(index+1, 12) and len(after['outside']) == (8 if index < 12 else 9), 'sequential opens moved original outside tabs or skipped room capacity')
        elif index == 13:
            previous, closed = cases[index-1]['after'], cases[11]['id']
            need(closed in previous['placed']
                 and all(before[k] == [id_ for id_ in previous[k] if id_ != closed] for k in ('ids', 'main', 'placed', 'header'))
                 and before['slots'] == {pane: '' if id_ == closed else id_ for pane, id_ in previous['slots'].items()}
                 and all(before[k] == previous[k] for k in ('desktopId', 'epoch', 'tree', 'pins', 'active', 'classic', 'outside', 'count', 'view', 'home', 'workspace')),
                 'only the actual twelfth tab may be closed before reusing its empty slot')
            need(len(leaves(before['tree'])) == 12 and len(before['placed']) == 11 and placement['placed'], 'empty twelfth slot was not reused')
        elif index == 14:
            need(len(leaves(before['tree'])) == len(before['pins']) == 2 and placement['placed'] is False, 'fully pinned room was modified')
        else:
            need(set(before['pins']) == {'p1'} and len(leaves(before['tree'])) == 2 and placement['placed'], 'unpinned sibling did not remain editable')
        if index in (0, 11, 12):
            need(row.get('capture') == 'write-room-capacity-'+str(index+1)+'.png', 'actual capacity capture absent')
    return cases


def png(directory, record):
    name = record.get('name')
    need(isinstance(name, str) and Path(name).name == name and '..' not in name and name.endswith('.png'), 'ordinary archived PNG name required')
    file = directory/name; C.regular(file, 16*1024**2); raw = file.read_bytes()
    need(type(record.get('size')) is int and record['size'] == len(raw) and record.get('sha256') == hashlib.sha256(raw).hexdigest(), 'exact archived native PNG differs')
    image = P.decode_png(raw, name)
    need(type(record.get('width')) is int and type(record.get('height')) is int
         and image['width'] == record['width'] and image['height'] == record['height'], 'native PNG was resized')
    pixels, channels = image['pixels'], image['channels']
    if channels == 4: need(all(value == 255 for value in pixels[3::4]), 'actual screen PNG must be opaque')
    return image


def rgb(image):
    data, channels = image['pixels'], image['channels']
    if channels == 3: return data
    result = bytearray(len(data)//4*3)
    result[0::3] = data[0::4];result[1::3] = data[1::4];result[2::3] = data[2::4]
    return bytes(result)


def verify_captures(directory, facts, cases):
    captures = facts.get('screenshots', [])
    need(len(captures) == 3 and [row.get('name') for row in captures] == [cases[i]['capture'] for i in (0, 11, 12)], 'all three actual native capacity states required')
    for row, index in zip(captures, (0, 11, 12)):
        case = cases[index]
        need(row.get('source') == C.WINDOW_CAPTURE_SOURCE and type(row.get('pid')) is int and row['pid'] == facts['pid']
             and row.get('state') == case['after'] and row.get('contentBounds') == case['input'].get('contentBounds')
             and number(row.get('at')) and number(row.get('observedAt'))
             and case['input']['observedAt'] <= row['at'] <= row['observedAt'] <= facts['completedAt'], 'capacity screenshot does not belong to its live observed state')
        window = C.verify_window_capture(row.get('window'), pid=facts['pid'], hwnd=facts['hwnd'], content=row.get('contentBounds'),
            width=row.get('width'), height=row.get('height'), timeout_ms=3500)
        image, display = png(directory, row), png(directory, row.get('display', {}))
        need(row['display']['name'] == row['name'].replace('.png', '-display.png')
             and row['display']['sha256'] == window['sourceSha256']
             and {'width': display['width'], 'height': display['height']} == window['sourcePixelSize'], 'complete physical display source differs')
        source, client, crop = rgb(display), rgb(image), window['cropPixels']
        width = image['width']*3; stride = display['width']*3
        expected = b''.join(source[(crop['y']+y)*stride+crop['x']*3:(crop['y']+y)*stride+crop['x']*3+width] for y in range(image['height']))
        need(client == expected, 'client PNG is not the exact unscaled HWND crop of the archived OS screen')


def verify_originals(facts, proof):
    before, after = facts.get('originalBefore', {}), facts.get('originalAfter', {})
    need(before == after and isinstance(before.get('rooms'), dict) and isinstance(before.get('pages'), list)
         and 1 <= len(before['pages']) <= 1000, 'existing notebook workspace and live pages must survive exactly')
    rooms, pages = before['rooms'], before['pages']
    need(type(rooms.get('schema')) is int and rooms['schema'] == 2 and isinstance(rooms.get('members'), dict)
         and isinstance(rooms.get('items'), list) and 1 <= len(rooms['items']) <= 5, 'actual existing room bank required')
    room_ids = {row.get('id') for row in rooms['items']}
    need(len(room_ids) == len(rooms['items']) and rooms.get('active') in room_ids and facts.get('fixtureRoom') in room_ids
         and facts['fixtureRoom'] == proof['original']['desktopId'], 'isolated fixture must use an actual existing empty room')
    ids, wc_ids = set(), set()
    for page in pages:
        need(isinstance(page.get('id'), str) and page['id'] and page['id'] not in ids and type(page.get('webContentsId')) is int
             and page['webContentsId'] > 0 and page['webContentsId'] not in wc_ids and isinstance(page.get('url'), str)
             and type(page.get('navigationEpoch')) is int and page['navigationEpoch'] >= 0
             and number(page.get('timeOrigin')) and page['timeOrigin'] > 0 and page.get('room') in room_ids
             and page['room'] != facts['fixtureRoom'] and rooms['members'].get(page['id']) == page['room'], 'an original live page changed ownership or document')
        ids.add(page['id']);wc_ids.add(page['webContentsId'])
    need(ids.isdisjoint(proof['original']['ids']) and set(proof['allBefore']) == ids | set(proof['original']['ids']), 'isolated capacity pages replaced an existing live page')
    cleanup = facts.get('cleanup', {})
    need(cleanup.get('restored') is True and cleanup.get('desktopStateRestored') is True
         and type(cleanup.get('originalPagesPreserved')) is int and cleanup['originalPagesPreserved'] == len(pages)
         and type(cleanup.get('ownedPagesClosed')) is int and cleanup['ownedPagesClosed'] == 3, 'scoped fixture cleanup did not restore the original workspace')


def verify(output, report, binding=None, execution=None):
    directory = Path(output); file = directory/'room-capacity65.json'; C.regular(file, 8*1024**2)
    facts = C.read(file)
    need(type(facts.get('schema')) is int and facts['schema'] == 1 and facts.get('version') == '6.0.65' and facts.get('mode') == 'write'
         and facts.get('platform') == 'win32' and facts.get('arch') == 'x64' and type(facts.get('pid')) is int
         and facts['pid'] > 0 and facts['pid'] == report.get('pid') and type(facts.get('shellWebContentsId')) is int and facts['shellWebContentsId'] > 0
         and isinstance(facts.get('hwnd'), str) and re.fullmatch(r'[1-9][0-9]*', facts['hwnd']) and int(facts['hwnd']) < 2**64
         and all(facts.get(key) is True for key in ('fixtureOnly', 'actualInstalled', 'packaged', 'actualUser32', 'passed'))
         and facts.get('physicalUserDeviceVerified') is False and 'actualCGEvent' not in facts, 'actual installed Windows capacity receipt required')
    need(report.get('mode') == 'write' and report.get('version') == '6.0.65' and report.get('platform') == 'win32' and report.get('arch') == 'x64'
         and report.get('passed') is True and report.get('fixtureOnly') is True, 'same installed notebook WRITE owner required')
    for key in ('source', 'execution', 'package', 'installed'):
        need(isinstance(facts.get(key), dict) and facts[key] == report.get(key), 'capacity binding differs: '+key)
    if binding is not None: need(facts['source'] == binding, 'exact capacity source binding differs')
    if execution is not None: need(facts['execution'] == execution, 'exact capacity execution binding differs')
    need(number(facts.get('startedAt')) and number(facts.get('completedAt')) and 0 < facts['startedAt'] < facts['completedAt']
         and isinstance(facts.get('fixtureOrigin'), str) and re.fullmatch(r'http://127\.0\.0\.1:[1-9][0-9]{0,4}', facts['fixtureOrigin']), 'real bounded fixture chronology/origin absent')
    linked = report.get('checks', {}).get('roomCapacity')
    need(linked == {'file': file.name, 'size': file.stat().st_size, 'sha256': C.digest(file), 'passed': True}, 'notebook owner does not bind the exact capacity receipt bytes')
    proof = facts.get('checks', {}).get('roomCapacity', {})
    cases = verify_capacity(proof, facts);verify_originals(facts, proof);verify_captures(directory, facts, cases)
    return {'schema': 1, 'passed': True, 'actualWindowsRoomCapacity': True, 'pid': facts['pid'], 'hwnd': facts['hwnd'],
            'source': facts['source'], 'execution': facts['execution'], 'package': facts['package'],
            'receipt': linked, 'cases': len(cases), 'nativeCaptures': len(facts['screenshots']), 'physicalUserDeviceVerified': False}
