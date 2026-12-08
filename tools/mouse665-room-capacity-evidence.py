"""Independent Mac65 new-tab room placement and live-page evidence checks."""
import math
import re


def need(value, message):
    if not value:
        raise ValueError('Mac65 room capacity: ' + message)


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


def verify(proof, report, mode):
    pid = report['pid']
    need(proof.get('schema') == 1 and proof.get('version') == '6.0.65' and proof.get('pid') == pid
         and all(proof.get(k) is True for k in ('fixtureOnly', 'actualInstalled', 'actualCGEvent', 'passed')), 'complete installed proof required')
    original, initial, final = (proof.get(k, {}) for k in ('original', 'initial', 'after'))
    state(original);state(initial);state(final)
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
        need(type(page.get('webContentsId')) is int and page['webContentsId'] > 0 and isinstance(page.get('url'), str) and page['url'].startswith('http://127.0.0.1:')
             and type(page.get('timeOrigin')) in (int, float) and math.isfinite(page['timeOrigin']) and page['timeOrigin'] > 0
             and re.fullmatch(r'[a-f0-9]{64}', page.get('draftSha256', '')), 'raw owned document identity absent')
    cases = proof.get('cases', [])
    need([c.get('name') for c in cases] == ['growth-'+str(i) for i in range(1, 14)]+['empty-twelfth', 'all-pinned', 'unpinned-sibling'], 'complete growth/capacity/pin scenario order required')
    ids, inputs, previous_at = set(), [], 0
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
        need(native.get('source') == 'CGEvent' and native.get('pid') == pid and native.get('posted') is True
             and type(native.get('at')) in (int, float) and math.isfinite(native['at']) and native['at'] > previous_at, 'ordered real native input required')
        previous_at = native['at']
        if index == 1:
            menu = native.get('menu', [])
            need(native.get('action') == 'key' and native.get('name') == 'NEW_TAB' and len(menu) == 1 and menu[0].get('name') == 'new-tab'
                 and menu[0].get('at', 0) >= native['at'], 'actual Cmd+T must reach the existing new-tab menu action')
        else:
            need(native.get('selector') == '#new-tab' and native.get('action') == 'click' and native in report.get('nativeInputs', [])
                 and native not in inputs and any(e.get('type') == 'click' and e.get('trusted') is True and e.get('matches') is True and e.get('selector') == '#new-tab' for e in native.get('events', [])), 'new-tab click was not independently observed on the actual control')
            inputs.append(native)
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
            name = mode+'-room-capacity-'+str(index+1)+'.png'
            need(row.get('capture') == name and any(image.get('name') == name for image in report.get('screenshots', [])), 'actual capacity capture absent')
    return True
