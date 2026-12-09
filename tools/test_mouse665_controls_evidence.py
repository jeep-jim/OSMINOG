#!/usr/bin/env python3
"""Refusal tests for independent Mac65 controls evidence validation."""
import base64
import copy
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('mouse665_controls_evidence', Path(__file__).with_name('mouse665-controls-evidence.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


def google_default_case(module=reader, platform='darwin'):
    """Synthetic reader inputs using the real signed icon; never native proof."""
    source = module.packaged_google_source();ident, signed = source['id'], source['signed']
    icon = source['files']['icons/32.png'];icon_src = 'data:image/png;base64,'+base64.b64encode(icon).decode()
    entry = {'id': ident, 'name': source['name'], 'version': source['version'], 'source': 'chrome-web-store',
             'enabled': True, 'pinned': True, 'actionPopup': True, 'browserAction': True, 'icon': icon_src}
    saved = {'id': ident, 'version': source['version'], 'enabled': True, 'pinned': True,
             'package': '01234567-89ab-cdef-0123-456789abcdef', 'crxSha256': signed['sha256']}
    evidence = {key: signed[key] for key in ('format', 'bytes', 'sha256', 'developerVerified', 'publisherVerified')}
    evidence.update(extensionId=ident, proofs=[{**proof, 'verified': True} for proof in signed['proofs']])
    profile = '/tmp/owned-profile' if platform == 'darwin' else 'C:\\owned\\profile'
    path_type = module.PurePosixPath if platform == 'darwin' else module.PureWindowsPath
    root = path_type(profile) / 'mouse-local-extensions/web-store/packages' / saved['package'] / 'extension'
    value = {'scope': 'packaged-default-google-translate', 'fixtureOnly': False, 'translationVerified': False, 'liveStoreDownloadVerified': False,
             'id': ident, 'version': source['version'], 'entry': entry, 'collectionBefore': [entry], 'collectionAfter': [copy.deepcopy(entry)],
             'profile': profile, 'marker': {'schema': 1, 'googleTranslate': ident}, 'registry': [saved], 'registryAfter': [copy.deepcopy(saved)],
             'packaged': {**evidence, 'path': 'mouse/extension-defaults/google-translate.crx'},
             'signed': {**evidence, 'version': source['version'], 'installedFilesVerified': source['count']},
             'installedPackage': {key: signed[key] for key in ('bytes', 'sha256')},
             'resources': [{'name': name, 'bytes': len(raw), 'sha256': module.hashlib.sha256(raw).hexdigest()} for name, raw in source['files'].items()],
             'session': {'id': ident, 'chromiumId': ident, 'version': source['version'], 'manifestVersion': source['version'], 'popup': 'popup.html', 'path': str(root)}, 'cards': []}
    images = {};extension = {'captures': [], 'inputs': [], 'workspaceBefore': {'pages': [{'webContentsId': 3}]}}
    parent = {'pid': 1234, 'nativeInputs': []}
    def box(x, y, w, h):
        return {'x': x, 'y': y, 'width': w, 'height': h}
    def image_record(area):
        return {'src': icon_src, 'complete': True, 'width': 32, 'height': 32, 'rect': area}
    canonical = module.pixels.decode_png(icon)
    def shot(name, area, dark=False):
        width, height = 800, 600;back = (24, 32, 44) if dark else (240, 244, 250)
        pixels = bytearray(bytes((*back, 255))*(width*height))
        for y in range(area['height']):
            for x in range(area['width']):
                color = module.sample(canonical, int((x+.5)*32/area['width']), int((y+.5)*32/area['height']))
                rgba = [round(color[c]*color[3]/255+back[c]*(1-color[3]/255)) for c in range(3)]+[255]
                offset = ((area['y']+y)*width+area['x']+x)*4;pixels[offset:offset+4] = bytes(rgba)
        images[name] = {'width': width, 'height': height, 'data': bytes(pixels)}
        return {'name': name, 'bounds': box(0, 0, width, height), 'contentBounds': box(0, 0, width, height), 'shellZoom': 1}
    for theme in ('dark', 'light'):
        area = box(128, 260, 28, 28)
        controls = [{'action': action, 'disabled': False, 'rect': box(128+i*80, 320, 76, 30)}
                    for i, action in enumerate(('activate', 'set-enabled', 'set-pinned', 'remove', 'open-store'))]
        value['cards'].append({'theme': theme, 'open': True, 'dialog': box(100, 40, 550, 450), 'list': box(114, 160, 520, 280),
                              'row': {'id': ident, 'state': 'enabled', 'rect': box(114, 246, 520, 120),
                                      'name': {'text': source['name'], 'rect': box(170, 260, 390, 20)},
                                      'heading': box(128, 260, 492, 40), 'actions': box(128, 320, 492, 30),
                                      'controls': controls, 'image': image_record(area)}})
        extension['captures'].append(shot('extensions-'+theme+'.png', area, theme == 'dark'))
    area = box(740, 560, 16, 16);value['pin'] = {'pin': {'id': ident, 'title': source['name'], 'image': image_record(area)}}
    extension['pinCapture'] = shot('extensions-pinned.png', area)
    def click(selector):
        row = {'source': 'CGEvent' if platform == 'darwin' else 'User32', 'pid': 1234, 'posted': True, 'webContentsId': 2,
               'selector': selector, 'point': {'x': 740, 'y': 560}, 'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
        parent['nativeInputs'].append(row);extension['inputs'].append(row);return row
    nodes = [{'id': 'text-input', 'tag': 'INPUT', 'type': 'text'}, {'id': 'help', 'tag': 'A', 'href': 'https://support.google.com/chrome/answer/173424?hl=en'},
             {'id': 'options-link', 'tag': 'A'}, {'id': 'translate-link', 'tag': 'A', 'href': 'https://translate.google.com/?source=gtx'}]
    value['popup'] = {'pid': 1234, 'windowId': 2, 'parentWindowId': 1, 'ownerWebContentsId': 2, 'webContentsId': 10,
                      'sessionMatches': True, 'visible': True, 'bounds': box(400, 300, 280, 180),
                      'dom': {'id': ident, 'url': 'chrome-extension://'+ident+'/popup.html', 'version': source['version'],
                              'timeOrigin': 1000000, 'readyState': 'complete', 'bodyClass': 'gtx-content', 'bodyText': '2024 Google', 'nodes': nodes},
                      'openInput': click('.mouse-extension-pin[data-id="'+ident+'"]'), 'closeInput': click('#mouse-extensions-button'),
                      'cleanup': {'windowId': 2, 'webContentsId': 10, 'windowDestroyed': True, 'webContentsDestroyed': True, 'registered': False}}
    if platform == 'darwin':
        value['popup']['activation'] = google_activation_case(value['popup'], parent)
    return value, extension, parent, images


def google_activation_case(popup, parent):
    """Portable exact lifecycle fixture; no native action or acceptance claim."""
    start = 1000100;deadline = start+12000;pid = parent['pid'];own = 209;child = 263
    parent['source'] = {'sha': '4'*40, 'runId': '123', 'attempt': '1'}
    bounds = {'x': 0, 'y': 0, 'width': 800, 'height': 600};point = {'x': 713, 'y': 13}
    target = {'selector': '.toolbar .mouse-window-drag-handle', 'count': 1, 'tag': 'DIV', 'connected': True, 'children': 0,
              'interactive': False, 'exactHit': True, 'visibility': 'visible', 'viewport': {'width': 800, 'height': 600},
              'bounds': {'x': 700, 'y': 0, 'width': 26, 'height': 26}, 'point': point,
              'style': {'display': 'block', 'visibility': 'visible', 'opacity': '1', 'pointerEvents': 'auto', 'appRegion': 'drag'}}
    hit = {'found': True, 'ownedByCurrentProcess': True, 'ownerPID': pid, 'windowNumber': own, 'onScreen': True, 'alpha': 1, 'bounds': bounds}
    pointer = {'screenX': point['x'], 'screenY': point['y'], 'contentX': point['x'], 'contentY': point['y'], 'windowNumber': own,
               'frontWindowNumber': own, 'pressedMouseButtons': 0, 'insideContent': True, 'hasHit': False, 'hitTestFailed': False,
               'ancestors': [], 'windowServerOwn': hit, 'windowServerTarget': copy.deepcopy(hit)}
    def state(at, activated):
        return {'at': at, 'bounds': copy.deepcopy(bounds), 'contentBounds': copy.deepcopy(bounds), 'zoom': 1,
                'ownerVisible': True, 'ownerFocused': activated, 'popupFocused': not activated,
                'popupDestroyed': activated, 'contentsDestroyed': activated,
                'popupBounds': None if activated else copy.deepcopy(popup['bounds']),
                'native': {'pid': pid, 'attached': True, 'appActive': True, 'visible': True, 'keyWindow': activated,
                           'keyWindowNumber': own if activated else child, 'modalWindowNumber': 0, 'attachedSheetWindowNumber': 0, 'pointer': copy.deepcopy(pointer)}}
    kinds = ['owner-focus', 'popup-blur', 'popup-contents-destroyed', 'popup-closed']
    events = [{'type': kind, 'at': start+5+i, 'pid': pid, 'windowId': popup['parentWindowId'] if i == 0 else popup['windowId'],
               'webContentsId': popup['ownerWebContentsId'] if i == 0 else popup['webContentsId']} for i, kind in enumerate(kinds)]
    popup['openInput'].update(at=start-10, observedAt=start-5)
    popup['closeInput'].update(at=start+11, observedAt=start+12, absoluteDeadline=deadline,
                               pointerReadiness={'deadlineAt': deadline, 'completed': True})
    return {'schema': 1, 'kind': 'owned-popup-native-activation', 'fixtureOnly': True, 'passed': True, 'trustedDOMClaim': False,
            'pid': pid, 'source': copy.deepcopy(parent['source']), 'startedAt': start, 'deadlineAt': deadline, 'activatedAt': start+10,
            'completedAt': start+13, 'ownerWindowId': popup['parentWindowId'], 'ownerWebContentsId': popup['ownerWebContentsId'],
            'popupWindowId': popup['windowId'], 'popupWebContentsId': popup['webContentsId'], 'ownerWindowNumber': own, 'popupWindowNumber': child,
            'selector': target['selector'], 'observersInstalled': 4, 'observersRemoved': 4, 'events': events,
            'target': target, 'targetAtPointer': copy.deepcopy(target), 'point': point, 'popupBounds': copy.deepcopy(popup['bounds']),
            'before': state(start+1, False), 'atPointer': state(start+3, False), 'after': state(start+9, True),
            'pointer': {'source': 'CGEvent', 'action': 'move', 'point': point, 'at': start+2, 'posted': {'warpResult': 0, 'postAccess': True}},
            'click': {'source': 'CGEvent', 'action': 'native-window-activation', 'pid': pid, 'point': point, 'at': start+4, 'posted': True, 'trustedDOMClaim': False},
            'managerInputIndex': parent['nativeInputs'].index(popup['closeInput']), 'managerOpen': True}


class PackagedGoogleEvidence(unittest.TestCase):
    def test_native_activation_accepts_observed_child_resize_without_replacing_the_historical_snapshot(self):
        value, _, parent, _ = google_default_case()
        initial = {'x': 99, 'y': 456, 'width': 420, 'height': 222}
        resized = {'x': 99, 'y': 537, 'width': 420, 'height': 141}
        for selected in (initial, resized):
            popup = copy.deepcopy(value['popup']);activation = popup['activation']
            popup['bounds'] = copy.deepcopy(initial)
            activation['before']['popupBounds'] = copy.deepcopy(initial)
            activation['popupBounds'] = copy.deepcopy(selected)
            activation['atPointer']['popupBounds'] = copy.deepcopy(resized)
            reader.verify_google_popup_activation(popup, parent)
            self.assertEqual(popup['bounds'], initial)
            self.assertIsNone(activation['after']['popupBounds'])

    def test_native_activation_refuses_stale_or_overlapping_current_child_geometry(self):
        value, _, parent, _ = google_default_case();popup = value['popup'];point = popup['activation']['point']
        overlapping = {'x': point['x']-1, 'y': point['y']-1, 'width': 20, 'height': 20}
        changes = [lambda v: v['before'].pop('popupBounds'),
                   lambda v: v['before']['popupBounds'].update(width=0),
                   lambda v: v['atPointer'].pop('popupBounds'),
                   lambda v: v['atPointer'].update(popupBounds=None),
                   lambda v: v['atPointer'].update(popupBounds=copy.deepcopy(overlapping)),
                   lambda v: v.update(popupBounds=copy.deepcopy(overlapping)),
                   lambda v: v['after'].pop('popupBounds'),
                   lambda v: v['after'].update(popupBounds=copy.deepcopy(popup['bounds']))]
        for index, change in enumerate(changes):
            altered = copy.deepcopy(popup);change(altered['activation'])
            with self.subTest(index=index), self.assertRaises(ValueError):
                reader.verify_google_popup_activation(altered, parent)

    def test_native_activation_requires_owned_hit_actual_lifecycle_and_one_deadline(self):
        value, extension, parent, images = google_default_case();popup = value['popup']
        self.assertEqual(reader.verify_google_popup_activation(popup, parent), {'actualOwnerActivation': True, 'trustedDOMClaim': False, 'singleDeadlineMs': 12000})
        missing = copy.deepcopy(value);missing['popup'].pop('activation')
        with self.assertRaisesRegex(ValueError, 'native activation evidence missing'):
            reader.verify_default_google(missing, extension, parent, lambda proof: images[proof['name']])
        changes = [
            lambda v: v.update(pid=parent['pid']+1), lambda v: v.update(schema=True), lambda v: v.update(source={}),
            lambda v: v.update(ownerWindowId=v['popupWindowId']), lambda v: v.update(popupWebContentsId=v['ownerWebContentsId']),
            lambda v: v['before']['native'].update(keyWindowNumber=v['ownerWindowNumber']),
            lambda v: v['atPointer']['native']['pointer'].update(frontWindowNumber=999),
            lambda v: v['atPointer']['native']['pointer'].update(hasHit=True),
            lambda v: v['atPointer']['native']['pointer'].update(hitTestFailed=True),
            lambda v: v['atPointer']['native']['pointer'].pop('hitTestFailed'),
            lambda v: v['atPointer']['native']['pointer'].update(ancestors=[{'className': 'RenderWidgetHostViewCocoa', 'inMouseWindow': True}]),
            lambda v: v['atPointer']['native']['pointer']['windowServerTarget'].update(ownerPID=999),
            lambda v: v['target'].update(interactive=True), lambda v: v['targetAtPointer']['bounds'].update(x=1),
            lambda v: v['atPointer']['bounds'].update(x=1), lambda v: v['after'].update(ownerFocused=False),
            lambda v: v['after']['native'].update(keyWindow=False), lambda v: v['after'].update(popupDestroyed=False),
            lambda v: v['after'].update(contentsDestroyed=False), lambda v: v['events'].pop(),
            lambda v: v['events'][0].update(windowId=v['popupWindowId']), lambda v: v['events'][1].update(at=v['deadlineAt']+1),
            lambda v: v.update(deadlineAt=v['deadlineAt']+1), lambda v: v.update(completedAt=v['deadlineAt']),
            lambda v: v.update(observersRemoved=True), lambda v: v.update(trustedDOMClaim=True),
            lambda v: v['click'].update(trustedDOMClaim=True), lambda v: v['click'].update(posted=False),
            lambda v: v.update(managerInputIndex=0), lambda v: v.update(managerOpen=False),
        ]
        for change in changes:
            altered = copy.deepcopy(popup);change(altered['activation'])
            with self.subTest(change=changes.index(change)), self.assertRaises(ValueError):
                reader.verify_google_popup_activation(altered, parent)
        for change in [lambda p: p['closeInput'].update(absoluteDeadline=p['activation']['deadlineAt']+1),
                       lambda p: p['closeInput']['pointerReadiness'].update(completed=False),
                       lambda p: p['openInput'].update(observedAt=p['activation']['startedAt']+1)]:
            altered = copy.deepcopy(popup);change(altered)
            with self.assertRaises(ValueError): reader.verify_google_popup_activation(altered, parent)

    def test_signed_source_actual_session_card_pin_popup_and_cleanup_are_required(self):
        value, extension, parent, images = google_default_case()
        result = reader.verify_default_google(value, extension, parent, lambda proof: images[proof['name']])
        self.assertTrue(result['genuinePopupDOM']);self.assertFalse(result['translationVerified'])
        changes = [lambda v: v['packaged'].update(sha256='0'*64), lambda v: v['signed'].update(installedFilesVerified=1),
                   lambda v: v['resources'][1].update(sha256='0'*64), lambda v: v['session'].update(path='/foreign/extension'),
                   lambda v: v['collectionAfter'][0].update(pinned=False), lambda v: v['registryAfter'][0].update(enabled=1),
                   lambda v: v['cards'][0]['list'].update(height=40), lambda v: v['pin']['pin'].update(id='fixture'),
                   lambda v: v['popup']['dom'].update(id='b'*32), lambda v: v['popup']['dom']['nodes'][1].update(href='https://foreign.example/'), lambda v: v['popup'].update(webContentsId=3),
                   lambda v: v['popup']['openInput'].update(source='DOM'), lambda v: v['popup']['cleanup'].update(windowDestroyed=False),
                   lambda v: v.update(translationVerified=True)]
        for index, change in enumerate(changes):
            candidate = copy.deepcopy(value);change(candidate)
            with self.subTest(index=index), self.assertRaises(ValueError):
                reader.verify_default_google(candidate, extension, parent, lambda proof: images[proof['name']])

    def test_actual_default_icon_pixels_cannot_be_replaced_by_blank_or_inverted_capture(self):
        value, extension, parent, images = google_default_case()
        for key in images:
            for inverted in (False, True):
                frames = copy.deepcopy(images);raw = frames[key]['data']
                frames[key]['data'] = bytes((255-channel if i%4 != 3 else channel) for i, channel in enumerate(raw)) if inverted else bytes([240, 244, 250, 255])*(800*600)
                with self.subTest(capture=key, inverted=inverted), self.assertRaises(ValueError):
                    reader.verify_default_google(value, extension, parent, lambda proof: frames[proof['name']])


def sample_case():
    fields = [{'id': 'surface-top-color-value', 'value': '#397AC5'}]
    after = {'open': True, 'picking': False, 'visibility': 'visible', 'dimDisplay': 'block', 'theme': 'dark', 'scrollTop': 455, 'fields': fields}
    page = {'id': 'owned-page', 'webContentsId': 7, 'url': 'http://127.0.0.1:1234/fixture',
            'state': {'timeOrigin': 12345678, 'width': 400, 'height': 800, 'x': 0, 'y': 0}, 'bounds': {'x': 0, 'y': 0, 'width': 400, 'height': 800}, 'zoom': 1}
    before = {**copy.deepcopy(after), 'picking': True, 'visibility': 'hidden', 'dimDisplay': 'none'}
    before['fields'][0]['value'] = '#253149'
    row = {'source': 'AppKit NSColorSampler selected by one CGEvent click', 'posted': True, 'nativeActive': True,
           'pointer': {'postAccess': True, 'warpResult': 0}, 'expectedRGB': [57, 122, 197], 'color': '#397AC5',
           'actualRGB': [57, 122, 197], 'before': before, 'after': copy.deepcopy(after), 'cancelled': copy.deepcopy(after),
           'pageBefore': copy.deepcopy(page), 'pageAfter': copy.deepcopy(page), 'theme': 'dark', 'point': {'x': 140, 'y': 230}, 'field': {'width': 128, 'height': 128}}
    own = {'x': 0, 'y': 31, 'width': 1024, 'height': 677}
    appkit = '/System/Library/Frameworks/AppKit.framework/Versions/C'
    bundle = appkit+'/XPCServices/ColorSampler.xpc'
    executable = bundle+'/Contents/MacOS/ColorSampler'
    base = {'pid': 1234, 'windowNumber': 11, 'point': row['point'], 'pointer': row['point'], 'ownBounds': own,
            'active': False, 'captureAlreadyAllowed': True, 'helpersQuerySucceeded': True, 'helpersTruncated': False,
            'appKitBundlePath': appkit, 'appKitBundleIdentifier': 'com.apple.AppKit', 'appKitExecutablePath': appkit+'/AppKit',
            'expectedBundlePath': bundle, 'expectedBundleIdentifier': 'com.apple.ColorSampler', 'expectedExecutablePath': executable,
            'expectedExecutableExists': True, 'expectedResourceWithinAppKit': True, 'target': {'windowNumber': 11, 'ownerPID': 1234}, 'helpers': []}
    helper = {'windowNumber': 77, 'ownerPID': 5678, 'ownerExecutablePath': executable, 'ownerExecutableQuerySucceeded': True,
              'onScreen': True, 'alpha': 1, 'layer': 100, 'bounds': {'x': 100, 'y': 180, 'width': 80, 'height': 80}}
    for kind, pending, color, name in [('selection', before, '#253149', 'appearance-dark-sampling'),
                                      ('cancellation', {**copy.deepcopy(after), 'picking': True, 'visibility': 'hidden', 'dimDisplay': 'none'}, '#397AC5', 'appearance-dark-cancel-sampling')]:
        serial = 0 if kind == 'selection' else 1
        clock = serial*20
        base['completion'] = {'requestSerial': serial, 'completedSerial': serial, 'disposition': 'none' if serial == 0 else 'selected', 'at': 0 if serial == 0 else 10.5}
        presented = {**copy.deepcopy(base), 'active': True, 'helpers': [helper],
                     'completion': {**base['completion'], 'requestSerial': serial+1, 'disposition': 'pending'}}
        settings = {**copy.deepcopy(pending), 'picking': False, 'visibility': 'visible', 'dimDisplay': 'block'}
        baseline = {'at': clock+1, 'settings': settings, 'page': copy.deepcopy(page), 'color': color,
                    'native': {'colorSamplerActive': False}, 'presentation': copy.deepcopy(base)}
        opened = {'at': clock+2, 'settings': copy.deepcopy(pending), 'page': copy.deepcopy(page), 'color': color,
                  'native': {'colorSamplerActive': True}, 'presentation': copy.deepcopy(presented)}
        completed = {'at': clock+11, 'settings': copy.deepcopy(after), 'page': copy.deepcopy(page), 'color': '#397AC5',
                     'native': {'colorSamplerActive': False}, 'presentation': copy.deepcopy(base)}
        completed['presentation']['completion'] = {'requestSerial': serial+1, 'completedSerial': serial+1, 'disposition': 'selected' if kind == 'selection' else 'cancelled', 'at': clock+10.5}
        undimmed = {'name': name+'.png', 'contentBounds': copy.deepcopy(own)}
        crop = {'name': name+'-display.png', 'source': 'macOS screencapture of display region inside owned NSWindow', 'pid': 1234,
                'windowNumber': 11, 'permissionRequested': False, 'contentBounds': copy.deepcopy(own), 'region': reader.sampler_region(own, row['point'])}
        action = {'source': row['source'] if kind == 'selection' else 'AppKit NSColorSampler cancelled by one CGEvent Escape',
                  'pid': 1234, 'point': copy.deepcopy(row['point']), 'pointer': copy.deepcopy(row['pointer']), 'posted': True, 'passed': True,
                  'baseline': baseline, 'opened': opened, 'before': {**copy.deepcopy(opened), 'at': clock+9}, 'after': completed, 'lastObserved': copy.deepcopy(completed),
                  'captureStartedAt': clock+6, 'captureCompletedAt': clock+7, 'postedAt': clock+10, 'undimmed': undimmed,
                  'presentation': {'source': 'public WindowServer observation at owned fixture point', 'baseline': copy.deepcopy(base),
                                   'shown': copy.deepcopy(presented), 'shownAt': clock+3, 'pointerAt': clock+4, 'ready': copy.deepcopy(presented), 'readyAt': clock+5,
                                   'deadlineAt': clock+15, 'helper': copy.deepcopy(helper), 'captureStartedAt': clock+6, 'captureCompletedAt': clock+7,
                                   'image': crop, 'before': copy.deepcopy(presented), 'beforeAt': clock+8}}
        if kind == 'cancellation':
            action['name'] = 'ESC'
        else:
            row['undimmed'] = copy.deepcopy(undimmed)
        action['deadlineAt'] = action['postedAt']+15000
        action['callback'] = copy.deepcopy(completed)
        neutral = reader.sampler_neutral_point(page, own, [], row['point'])
        action['postCallbackPointer'] = {'source': 'CGEvent', 'pid': 1234, 'point': neutral, 'at': clock+12, 'pointer': {'postAccess': True, 'warpResult': 0}}
        completed['at'] = clock+13;completed['presentation']['pointer'] = neutral;action['lastObserved'] = copy.deepcopy(completed)
        row[kind] = action
    idle = row['cancellation']['after']['presentation']
    click = {'selector': '#mouse665-sampler-release', 'source': 'CGEvent', 'pid': 1234, 'posted': True, 'webContentsId': 7,
             'point': {'x': 114, 'y': 231}, 'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
    row['releasedInput'] = {'source': 'one native guest click after cancelled sampler idle and ordinary Settings close', 'pid': 1234, 'passed': True,
                            'control': {'id': 'mouse665-sampler-release', 'tagName': 'BUTTON', 'type': 'button', 'formAssociated': False},
                            'settingsBefore': {**copy.deepcopy(after), 'open': False}, 'settingsAfter': {**copy.deepcopy(after), 'open': False},
                            'pageBefore': copy.deepcopy(page), 'pageAfter': copy.deepcopy(page), 'colorBefore': '#397AC5', 'colorAfter': '#397AC5',
                            'before': {**copy.deepcopy(idle), 'at': 34}, 'after': {**copy.deepcopy(idle), 'at': 36}, 'postedAt': 35, 'completedAt': 37,
                            'click': click, 'events': [{'trusted': True, 'type': 'click', 'target': 'mouse665-sampler-release'}]}
    image = {'width': 1, 'height': 1, 'data': bytes([57, 122, 197, 255])}
    return row, image


def avatar_case():
    """Synthetic reader fixture only; no native acceptance is produced by this test."""
    width, height = 1024, 700
    plain = bytearray(bytes([237, 241, 247, 255])*(width*height))
    opened = bytearray(bytes([130, 140, 158, 255])*(width*height))
    # Retained input fixture paper, plus the fixed blue sample on the first page.
    for y in range(22+60+24, 22+60+152):
        for x in range(24, 80):
            offset = (y*width+x)*4
            plain[offset:offset+4] = bytes([57, 122, 197, 255])
            opened[offset:offset+4] = bytes([34, 70, 117, 255])
    images = {}
    native = {'ids': ['page-a', 'page-b'], 'order': ['page-a', 'page-b'], 'pages': []}
    for index, bounds in enumerate(({'x': 0, 'y': 60, 'width': 80, 'height': 560}, {'x': 80, 'y': 60, 'width': 944, 'height': 560})):
        native['pages'].append({'id': native['ids'][index], 'webContentsId': index+7, 'bounds': bounds, 'cached': copy.deepcopy(bounds), 'parent': None,
                               'visible': True, 'parentVisible': True, 'attached': True, 'zoom': 1,
                               'state': {'url': 'http://127.0.0.1:1234/owned-profile', 'timeOrigin': 100000+index,
                                         'width': bounds['width'], 'height': bounds['height'], 'x': 0, 'y': 0}})
    model = {'theme': 'dark', 'appearance': {}, 'tree': {'axis': 'x', 'ratio': .08, 'a': {'id': 'p1'}, 'b': {'id': 'p2'}},
             'slots': {'p1': 'page-a', 'p2': 'page-b'}, 'active': 'p1', 'classic': ''}
    value = {'schema': 1, 'actualInstalled': True, 'fixtureOnly': True, 'physicalUserDeviceVerified': False, 'pid': 1234, 'passed': True,
             'before': copy.deepcopy(model), 'after': copy.deepcopy(model), 'nativeBefore': copy.deepcopy(native), 'nativeAfter': copy.deepcopy(native), 'themes': []}
    parent = {'pid': 1234, 'nativeInputs': [], 'screenshots': []}
    def capture(name, raw):
        proof = {'name': name, 'pid': 1234, 'windowNumber': 11, 'bounds': {'x': 0, 'y': 0, 'width': width, 'height': height},
                 'contentBounds': {'x': 0, 'y': 22, 'width': width, 'height': height-22}, 'shellZoom': 1}
        images[name] = {'width': width, 'height': height, 'data': bytes(raw)}
        parent['screenshots'].append(proof)
        return proof
    def click(selector):
        row = {'selector': selector, 'pid': 1234, 'source': 'CGEvent', 'webContentsId': 2, 'point': {'x': 600, 'y': 100}, 'posted': True,
               'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
        parent['nativeInputs'].append(row)
        return row
    for theme in ('dark', 'light'):
        dom = {'open': True, 'modal': True, 'nativeMarker': True, 'settingsOpen': True, 'bodyClass': 'sidebar-dimmed avatar-overlay-open',
               'theme': theme, 'selected': 'mouse-1', 'dialog': {'x': 82, 'y': 80, 'width': 860, 'height': 500},
               'settings': {'x': 520, 'y': 0, 'width': 504, 'height': 678}, 'workspace': {'x': 0, 'y': 60, 'width': 1024, 'height': 560},
               'viewport': {'width': width, 'height': height-22}, 'style': {'backdropFilter': 'none'},
               'settingsDim': {'display': 'none'}, 'buttons': [{'filter': 'none'}],
               'backdrop': {'position': 'fixed', 'left': '0px', 'right': '0px', 'top': '0px', 'bottom': '0px',
                            'backgroundColor': 'rgba(16, 26, 46, 0.45)', 'backgroundImage': 'none', 'backdropFilter': 'none'},
               'cards': [{'id': 'mouse-'+str(index+1), 'rect': {'x': 100+index*150, 'y': 150, 'width': 130, 'height': 120}} for index in range(4)]}
        scene = {'theme': theme, 'passed': True, 'nativeBefore': copy.deepcopy(native), 'nativeSettings': copy.deepcopy(native),
                 'layout': {**copy.deepcopy(model), 'theme': theme}, 'opened': {'dom': dom, 'native': copy.deepcopy(native)},
                 'mutations': {'events': [], 'truncated': False}, 'topology': {'external': ['page-a'], 'partial': ['page-b']},
                 'inkPoints': {'color': {'x': 40, 'y': 124}, 'paper': {'x': 40, 'y': 240}},
                 'settingsInputs': [click('#settings-button'), click('#settings-profile-open')], 'openInput': click('#mouse-account-choose-mouse'), 'hovers': []}
        prefix = 'avatar-overlay-'+theme+'-'
        scene['plain'] = capture(prefix+'plain.png', plain)
        scene['settings'] = capture(prefix+'settings.png', opened)
        scene['openImage'] = capture(prefix+'opened.png', opened)
        for index, card in enumerate(dom['cards']):
            box = card['rect'];point = {'x': box['x']+box['width']//2, 'y': 22+box['y']+box['height']//2}
            scene['hovers'].append({'index': index, 'id': card['id'], 'point': point, 'pointer': {'postAccess': True, 'warpResult': 0},
                                    'events': [{'type': 'pointerover', 'trusted': True, 'id': card['id'], 'x': point['x'], 'y': point['y']-22}],
                                    'first': capture(prefix+'hover-'+str(index)+'-first.png', opened),
                                    'settled': capture(prefix+'hover-'+str(index)+'-settled.png', opened), 'after': copy.deepcopy(scene['opened'])})
        scene['blockedInput'] = {'point': {'x': 40, 'y': 362}, 'posted': True,
                                 'events': [{'type': 'click', 'trusted': True, 'modal': True, 'x': 40, 'y': 340}],
                                 'guestEvents': [{'id': identifier, 'events': []} for identifier in native['ids']]}
        scene['escape'] = {'name': 'ESC', 'source': 'CGEvent', 'pid': 1234, 'posted': True, 'events': [{'type': 'keydown', 'trusted': True, 'key': 'Escape'}]}
        scene['closed'] = {'native': copy.deepcopy(native), 'dom': {**copy.deepcopy(dom), 'open': False, 'modal': False, 'nativeMarker': False,
                             'bodyClass': 'sidebar-dimmed', 'settingsDim': {'display': 'block'}}}
        value['themes'].append(scene)
    return value, parent, images


def ink_image(blank_lower=False):
    width, height = 160, 120
    data = bytearray()
    for y in range(height):
        for x in range(width):
            ink = y % 16 in range(3, 9) and x % 11 in range(2, 5) and not (blank_lower and y > 55)
            data.extend((210, 221, 235, 255) if ink else (27, 38, 58, 255))
    return {'width': width, 'height': height, 'data': bytes(data)}


class ControlsEvidence(unittest.TestCase):
    def test_same_installed_process_and_source_bindings_required(self):
        notebook = {'version': '6.0.65', 'pid': 1234, 'source': {'sha': 'a'*40, 'runId': '123', 'attempt': '1'},
                    'execution': {'sha': 'b'*40, 'runId': '456', 'attempt': '2'}, 'package': {'sha256': 'c'*64}}
        value = {**copy.deepcopy(notebook), 'schema': 1, 'passed': True, 'fixtureOnly': True,
                 'actualInstalled': True, 'physicalUserDeviceVerified': False}
        reader.validate_bindings(value, notebook)
        for key, bad in [('pid', 999), ('version', '6.0.63'), ('source', {'sha': 'd'*40}), ('execution', notebook['source']),
                         ('package', {'sha256': 'd'*64}), ('actualInstalled', False), ('passed', False), ('physicalUserDeviceVerified', True)]:
            other = copy.deepcopy(value); other[key] = bad
            with self.subTest(key=key), self.assertRaises(ValueError):
                reader.validate_bindings(other, notebook)
        value['failure'] = {'message': 'failed'}
        with self.assertRaises(ValueError):
            reader.validate_bindings(value, notebook)

    def test_avatar_complete_scene_requires_two_themes_four_actual_hovers_and_exact_twenty_two_pngs(self):
        value, parent, images = avatar_case()
        result = reader.verify_avatar_overlay(value, parent, lambda proof: images[proof['name']])
        self.assertEqual(result['nativePNGs'], 22)
        self.assertTrue(result['fixtureOnly']);self.assertFalse(result['physicalUserDeviceVerified'])
        self.assertTrue(all(len(theme['hoverFrames']) == 8 and all(frame['changedPixels'] == 0 for frame in theme['hoverFrames']) for theme in result['themes']))
        for change in (lambda v, p: v['themes'].pop(), lambda v, p: v['themes'][0]['hovers'].pop(),
                       lambda v, p: p['screenshots'].pop(), lambda v, p: p['screenshots'].reverse(),
                       lambda v, p: p['screenshots'].append({**p['screenshots'][0], 'name': 'avatar-overlay-dark-extra.png'})):
            other, owner = copy.deepcopy(value), copy.deepcopy(parent);change(other, owner)
            with self.subTest(change=change), self.assertRaises(ValueError):
                reader.verify_avatar_overlay(other, owner, lambda proof: images[proof['name']])

    def test_avatar_rejects_native_churn_hidden_pages_changed_context_and_missing_real_input(self):
        value, parent, images = avatar_case()
        changes = [lambda v: v.update(passed=False), lambda v: v.update(failure={'message': 'failed native hover'}),
                   lambda v: v['nativeAfter']['pages'][0]['state'].update(timeOrigin=200000),
                   lambda v: v['themes'][0]['nativeBefore']['pages'][0].update(visible=False),
                   lambda v: v['themes'][0]['nativeBefore']['pages'][0].update(attached=False),
                   lambda v: v['themes'][0]['nativeBefore']['pages'][0]['state'].update(width=79),
                   lambda v: v['themes'][0]['nativeBefore']['pages'][0]['cached'].update(x=1),
                   lambda v: v['themes'][0]['opened']['native']['pages'][0]['state'].update(url='http://127.0.0.1:1234/reloaded'),
                   lambda v: v['themes'][0]['mutations']['events'].append({'phase': 'hover-0', 'kind': 'setVisible', 'before': True, 'after': True}),
                   lambda v: v['themes'][0]['mutations'].update(truncated=True),
                   lambda v: v['themes'][0]['hovers'][0]['events'].clear(),
                   lambda v: v['themes'][0]['hovers'][0]['events'][0].update(trusted=False),
                   lambda v: v['themes'][0]['hovers'][0]['point'].update(x=1),
                   lambda v: v['themes'][0]['hovers'][0]['after']['native']['order'].reverse(),
                   lambda v: v['themes'][0]['blockedInput']['events'][0].update(modal=False),
                   lambda v: v['themes'][0]['blockedInput']['guestEvents'][0]['events'].append({'type': 'click', 'trusted': True}),
                   lambda v: v['themes'][0]['escape'].update(posted=False),
                   lambda v: v['themes'][0]['closed']['dom'].update(settingsOpen=False),
                   lambda v: v['themes'][0]['closed']['dom'].update(selected='different-avatar')]
        for index, change in enumerate(changes):
            other = copy.deepcopy(value);change(other)
            with self.subTest(index=index), self.assertRaises(ValueError):
                reader.verify_avatar_overlay(other, parent, lambda proof: images[proof['name']])

    def test_avatar_uniform_backdrop_and_actual_external_page_are_required(self):
        value, _, _ = avatar_case();scene = value['themes'][0];dom = scene['opened']['dom']
        reader.avatar_presentation(dom)
        for change in (lambda v: v['settingsDim'].update(display='block'), lambda v: v['backdrop'].update(left='82px'),
                       lambda v: v['style'].update(backdropFilter='blur(22px)'), lambda v: v['buttons'][0].update(filter='blur(14px)'),
                       lambda v: v['backdrop'].update(backgroundColor='rgba(16, 26, 46, 0.9)')):
            other = copy.deepcopy(dom);change(other)
            with self.assertRaises(ValueError):
                reader.avatar_presentation(other)
        pages = reader.avatar_pages(scene['nativeBefore'])
        self.assertEqual(reader.avatar_topology(pages, dom['dialog']), scene['topology'])
        with self.assertRaises(ValueError):
            reader.avatar_topology(pages[1:], dom['dialog'])
        with self.assertRaises(ValueError):
            reader.avatar_topology(pages, {'x': 0, 'y': 0, 'width': 1024, 'height': 700})

    def test_avatar_raw_hover_comparison_rejects_one_changed_background_pixel_but_allows_popup_paint(self):
        value, _, images = avatar_case();scene = value['themes'][0];proof = scene['openImage'];image = images[proof['name']];dom = scene['opened']['dom']
        def painted(x, y):
            raw = bytearray(image['data']);offset = (y*image['width']+x)*4;raw[offset:offset+4] = bytes([1, 2, 3, 255])
            return {**image, 'data': bytes(raw)}
        valid = reader.avatar_background_pixels(image, painted(400, 300), proof, proof, dom['workspace'], dom['dialog'])
        self.assertEqual(valid['changedPixels'], 0);self.assertGreater(valid['comparedPixels'], 2000)
        for altered, metadata in ((painted(40, 200), proof), (image, {**proof, 'windowNumber': 99}),
                                  ({**image, 'height': 699}, proof)):
            with self.assertRaises(ValueError):
                reader.avatar_background_pixels(image, altered, proof, metadata, dom['workspace'], dom['dialog'])

    def test_avatar_matching_flat_frames_cannot_replace_visible_owned_native_ink(self):
        value, _, images = avatar_case();scene = value['themes'][0];proof = scene['openImage'];opened = images[proof['name']];plain = images[scene['plain']['name']]
        reader.avatar_ink(plain, opened, proof, scene['inkPoints'])
        flat = {**opened, 'data': bytes([30, 40, 50, 255])*(opened['width']*opened['height'])}
        with self.assertRaises(ValueError):
            reader.avatar_ink(plain, flat, proof, scene['inkPoints'])
        with self.assertRaises(ValueError):
            reader.avatar_ink(flat, flat, proof, scene['inkPoints'])

    def test_sampler_uses_original_raw_pixels_and_preserves_context(self):
        row, image = sample_case();reader.validate_sample(row, image, 1234)
        mutations = [lambda v: v.update(posted=False), lambda v: v.update(nativeActive=False),
                     lambda v: v.update(expectedRGB=[28, 61, 98]), lambda v: v.update(color='#1C3D62', actualRGB=[28, 61, 98]),
                     lambda v: v['before'].update(dimDisplay='block'), lambda v: v['before'].update(visibility='visible'),
                     lambda v: v['after'].update(scrollTop=0), lambda v: v['cancelled']['fields'][0].update(value='#010203'),
                     lambda v: v['pageAfter']['state'].update(timeOrigin=987654), lambda v: v['pointer'].update(postAccess=False)]
        for index, mutate in enumerate(mutations):
            other = copy.deepcopy(row);mutate(other)
            with self.subTest(index=index), self.assertRaises(ValueError):
                reader.validate_sample(other, image, 1234)
        with self.assertRaises(ValueError):
            reader.validate_sample(row, {**image, 'data': bytes([28, 61, 98, 255])}, 1234)

    def test_selection_requires_the_real_callback_then_one_motion_and_actual_idle_within_the_original_deadline(self):
        row, image = sample_case();reader.validate_sample(row, image, 1234)
        changes = [lambda c: c.pop('callback'), lambda c: c.pop('postCallbackPointer'),
                   lambda c: c['callback']['presentation']['completion'].update(disposition='cancelled'),
                   lambda c: c['callback']['presentation']['completion'].update(completedSerial=0),
                   lambda c: c['callback']['presentation']['completion'].update(requestSerial=99),
                   lambda c: c['callback']['presentation']['completion'].update(at=1),
                   lambda c: c['callback']['native'].update(colorSamplerActive=True),
                   lambda c: c['callback']['settings'].update(scrollTop=0),
                   lambda c: c['callback']['page']['state'].update(timeOrigin=987654),
                   lambda c: c['callback'].update(color='#000000'),
                   lambda c: c['postCallbackPointer'].update(source='DOM'),
                   lambda c: c['postCallbackPointer'].update(pid=999),
                   lambda c: c['postCallbackPointer'].update(point=row['point']),
                   lambda c: c['postCallbackPointer'].update(at=1),
                   lambda c: c['postCallbackPointer']['pointer'].update(postAccess=False),
                   lambda c: c['after']['presentation'].update(pointer=row['point']),
                   lambda c: c.update(deadlineAt=c['deadlineAt']+15000),
                   lambda c: c['after'].update(at=c['deadlineAt']+1)]
        for index, change in enumerate(changes):
            other = copy.deepcopy(row);change(other['selection'])
            with self.subTest(index=index), self.assertRaises(ValueError):
                reader.validate_sample(other, image, 1234)
        lingering = copy.deepcopy(row)
        lingering['selection']['callback']['presentation']['helpers'] = [copy.deepcopy(lingering['selection']['presentation']['helper'])]
        reader.validate_sample(lingering, image, 1234)
        lingering['selection']['after']['presentation']['helpers'] = lingering['selection']['callback']['presentation']['helpers']
        with self.assertRaises(ValueError):
            reader.validate_sample(lingering, image, 1234)

    def test_native_cancel_requires_prior_raw_capture_and_unchanged_callback_result(self):
        row, image = sample_case();reader.validate_sample(row, image, 1234)
        mutations = [lambda c: c.update(source='DOM'), lambda c: c.update(name='ENTER'), lambda c: c.update(pid=999),
                     lambda c: c.update(posted=False), lambda c: c.update(passed=False),
                     lambda c: c.update(failure={'message': 'native Escape timeout'}), lambda c: c.pop('undimmed'),
                     lambda c: c['undimmed'].update(name='appearance-dark-sampling.png'),
                     lambda c: c['pointer'].update(postAccess=False), lambda c: c['point'].update(x=1),
                     lambda c: c.update(captureCompletedAt=20), lambda c: c.update(postedAt=2),
                     lambda c: c['opened']['native'].update(colorSamplerActive=False),
                     lambda c: c['before']['native'].update(colorSamplerActive=False),
                     lambda c: c['before']['settings'].update(visibility='visible'),
                     lambda c: c['before']['settings'].update(dimDisplay='block'),
                     lambda c: c['before']['page']['state'].update(timeOrigin=987654),
                     lambda c: c['after']['native'].update(colorSamplerActive=True),
                     lambda c: c['after']['settings'].update(picking=True),
                     lambda c: c['after']['settings'].update(scrollTop=0),
                     lambda c: c['after']['page'].update(webContentsId=8),
                     lambda c: c['after']['page'].update(url='http://127.0.0.1:1234/navigated'),
                     lambda c: c['after']['page']['state'].update(width=500),
                     lambda c: c['after'].update(color='#000000')]
        for index, mutate in enumerate(mutations):
            other = copy.deepcopy(row);mutate(other['cancellation'])
            with self.subTest(index=index), self.assertRaises(ValueError):
                reader.validate_sample(other, image, 1234)
        del row['cancellation']
        with self.assertRaises(ValueError):
            reader.validate_sample(row, image, 1234)

    def test_cancel_requires_same_request_nil_result_then_one_owned_motion_within_the_original_deadline(self):
        row, image = sample_case();reader.validate_sample(row, image, 1234)
        changes = [lambda c: c['callback']['presentation']['completion'].update(disposition='selected'),
                   lambda c: c['callback']['presentation']['completion'].update(completedSerial=0),
                   lambda c: c['callback']['presentation']['completion'].update(requestSerial=99),
                   lambda c: c['callback']['presentation']['completion'].update(at=1),
                   lambda c: c['callback']['settings'].update(scrollTop=0),
                   lambda c: c['callback']['page']['state'].update(timeOrigin=987654),
                   lambda c: c['postCallbackPointer'].update(source='DOM'),
                   lambda c: c['postCallbackPointer'].update(point=row['point']),
                   lambda c: c['postCallbackPointer'].update(at=1),
                   lambda c: c['postCallbackPointer']['pointer'].update(postAccess=False),
                   lambda c: c['after']['presentation'].update(pointer=row['point']),
                   lambda c: c.update(deadlineAt=c['deadlineAt']+15000),
                   lambda c: c['after'].update(at=c['deadlineAt']+1)]
        for index, change in enumerate(changes):
            other = copy.deepcopy(row);change(other['cancellation'])
            with self.subTest(index=index), self.assertRaises(ValueError):
                reader.validate_sample(other, image, 1234)
        lingering = copy.deepcopy(row)
        lingering['cancellation']['callback']['presentation']['helpers'] = [copy.deepcopy(lingering['cancellation']['presentation']['helper'])]
        # A raw visible callback surface is retained, but the single movement's
        # final proof must still show an empty system helper list.
        reader.validate_sample(lingering, image, 1234)
        lingering['cancellation']['after']['presentation']['helpers'] = lingering['cancellation']['callback']['presentation']['helpers']
        with self.assertRaises(ValueError):
            reader.validate_sample(lingering, image, 1234)

    def test_cancel_release_requires_exactly_one_trusted_guest_click_after_helper_disappearance(self):
        row, _ = sample_case();parent = {'pid': 1234, 'nativeInputs': [copy.deepcopy(row['releasedInput']['click'])]}
        reader.validate_sampler_release(row, parent)
        changes = [lambda r: r.update(passed=False), lambda r: r['before']['helpers'].append({'windowNumber': 77}),
                   lambda r: r['events'].clear(), lambda r: r['events'].append(copy.deepcopy(r['events'][0])),
                   lambda r: r['events'][0].update(trusted=False), lambda r: r['click'].update(webContentsId=88),
                   lambda r: r['click'].update(posted=False), lambda r: r['pageAfter']['state'].update(timeOrigin=9999),
                   lambda r: r.update(colorAfter='#000000'), lambda r: r['settingsAfter'].update(scrollTop=0),
                   lambda r: r.update(postedAt=1), lambda r: r['after']['completion'].update(disposition='selected'),
                   lambda r: r.pop('control'), lambda r: r['control'].update(type='submit'),
                   lambda r: r['control'].update(formAssociated=True), lambda r: r['pageAfter'].update(parent={'x': 0, 'y': 0, 'width': 400, 'height': 753})]
        for index, change in enumerate(changes):
            other = copy.deepcopy(row);change(other['releasedInput'])
            with self.subTest(index=index), self.assertRaises(ValueError):
                reader.validate_sampler_release(other, parent)
        with self.assertRaises(ValueError):
            reader.validate_sampler_release(row, {'pid': 1234, 'nativeInputs': []})

    def test_system_sampler_visibility_needs_resolved_identity_complete_query_and_owned_geometry(self):
        row, image = sample_case()
        action = row['selection'];base = action['presentation']['baseline'];ready = action['presentation']['ready']
        self.assertTrue(reader.sampler_presented(ready, row['point'], base, 1234))
        mutations = [lambda v: v.update(helpers=[]), lambda v: v.update(helpersQuerySucceeded=False),
                     lambda v: v.update(helpersTruncated=True), lambda v: v.update(expectedResourceWithinAppKit=False),
                     lambda v: v.update(captureAlreadyAllowed=False), lambda v: v.update(expectedExecutableExists=False),
                     lambda v: v['helpers'][0].update(ownerExecutablePath='/Applications/Other.app/Contents/MacOS/Other'),
                     lambda v: v['helpers'][0].update(ownerExecutableQuerySucceeded=False), lambda v: v['helpers'][0].update(ownerPID=1234),
                     lambda v: v['helpers'][0].update(windowNumber=11), lambda v: v['helpers'][0].update(onScreen=False),
                     lambda v: v['helpers'][0].update(alpha=0), lambda v: v['helpers'][0].update(bounds={'x': 800, 'y': 600, 'width': 20, 'height': 20}),
                     lambda v: v['ownBounds'].update(y=30), lambda v: v['pointer'].update(x=141)]
        for index, mutate in enumerate(mutations):
            other = copy.deepcopy(ready);mutate(other)
            with self.subTest(index=index):
                self.assertFalse(reader.sampler_presented(other, row['point'], base, 1234))
        for mode in ('selection', 'cancellation'):
            for mutate in (lambda a: a['presentation'].update(shownAt=5, pointerAt=3),
                           lambda a: a['presentation']['image']['region'].update(x=-1),
                           lambda a: a['presentation'].update(helper={}),
                           lambda a: a['baseline']['presentation']['helpers'].append(copy.deepcopy(ready['helpers'][0])),
                           lambda a: a.update(lastObserved={'native': {'colorSamplerActive': True}}),
                           lambda a: a['after']['presentation']['helpers'].append(copy.deepcopy(ready['helpers'][0]))):
                other = copy.deepcopy(row);mutate(other[mode])
                with self.subTest(mode=mode), self.assertRaises(ValueError):
                    reader.validate_sample(other, image, 1234)

    def test_click_through_and_offset_system_loupe_uses_observed_window_list_and_crop_intersection(self):
        row, image = sample_case()
        for mode in ('selection', 'cancellation'):
            action = row[mode]
            for value in (action['opened']['presentation'], action['before']['presentation'], action['presentation']['shown'],
                          action['presentation']['ready'], action['presentation']['before']):
                value['helpers'][0]['bounds'] = {'x': 170, 'y': 240, 'width': 30, 'height': 30}
            action['presentation']['helper']['bounds'] = {'x': 170, 'y': 240, 'width': 30, 'height': 30}
            self.assertFalse(reader.point_inside(action['presentation']['helper']['bounds'], row['point']))
            self.assertEqual(action['presentation']['ready']['target']['windowNumber'], 11)
        reader.validate_sample(row, image, 1234)

    def test_sampler_crop_requires_actual_changed_pixels_inside_observed_helper_at_identical_scale(self):
        own = {'width': 64, 'height': 64, 'data': bytes([57, 122, 197, 255])*(64*64)}
        crop = {'width': 32, 'height': 32, 'data': bytes([57, 122, 197, 255])*(32*32)}
        own_proof = {'pid': 1234, 'windowNumber': 11, 'bounds': {'x': 0, 'y': 0, 'width': 64, 'height': 64},
                     'contentBounds': {'x': 0, 'y': 0, 'width': 64, 'height': 64}, 'shellZoom': 1}
        proof = {**copy.deepcopy(own_proof), 'region': {'x': 8, 'y': 8, 'width': 32, 'height': 32}}
        helper = {'bounds': {'x': 16, 'y': 16, 'width': 8, 'height': 8}}
        with self.assertRaises(ValueError):
            reader.sampler_overlay(crop, proof, own, own_proof, helper)
        raw = bytearray(crop['data']);raw[(8*32+8)*4:(8*32+8)*4+4] = bytes([255, 255, 255, 255])
        painted = {**crop, 'data': bytes(raw)}
        self.assertEqual(reader.sampler_overlay(painted, proof, own, own_proof, helper), {'comparedPixels': 64, 'changedPixels': 1})
        for change in ({'bounds': {'x': 40, 'y': 40, 'width': 8, 'height': 8}}, {'bounds': {'x': 60, 'y': 60, 'width': 8, 'height': 8}}):
            with self.assertRaises(ValueError):
                reader.sampler_overlay(painted, proof, own, own_proof, change)
        with self.assertRaises(ValueError):
            reader.sampler_overlay({**painted, 'width': 64}, proof, own, own_proof, helper)
        with self.assertRaises(ValueError):
            reader.sampler_overlay(painted, {**proof, 'windowNumber': 77}, own, own_proof, helper)

    def test_scroll_first_frame_must_already_contain_lower_control_ink(self):
        image = ink_image();area = {'x': 0, 'y': 0, 'width': 160, 'height': 120}
        result = reader.scroll_ink(image, image, area)
        self.assertGreater(result['edgeSamples'], 80);self.assertEqual(result['edgeRecall'], 1)
        with self.assertRaises(ValueError):
            reader.scroll_ink(ink_image(blank_lower=True), image, area)
        blank = {**image, 'data': bytes([27, 38, 58, 255])*(160*120)}
        for first, last in ((blank, image), (blank, blank)):
            with self.assertRaises(ValueError):
                reader.scroll_ink(first, last, area)

    def test_css_to_real_window_pixel_mapping_requires_geometry(self):
        image = {'width': 1600, 'height': 1200}
        proof = {'bounds': {'x': 20, 'y': 10, 'width': 800, 'height': 600},
                 'contentBounds': {'x': 20, 'y': 30, 'width': 800, 'height': 580}, 'shellZoom': 1}
        area = reader.map_css(image, proof, {'x': 400, 'y': 40, 'width': 300, 'height': 480})
        self.assertEqual(area, {'x': 800, 'y': 120, 'width': 598, 'height': 958})
        for change in ({'shellZoom': None}, {'bounds': None}, {'shellZoom': 2}):
            with self.assertRaises(ValueError):
                reader.map_css(image, {**proof, **change}, {'x': 400, 'y': 40, 'width': 300, 'height': 480})

    def test_click_pass_flag_without_native_target_events_rejected(self):
        row = {'source': 'CGEvent', 'pid': 1234, 'posted': True, 'webContentsId': 3, 'selector': '#color',
               'point': {'x': 40, 'y': 50}, 'events': [{'type': 'click', 'trusted': True, 'matches': True}]}
        reader.native_input(row, 1234)
        for change in ({'pid': 9}, {'source': 'DOM'}, {'posted': False}, {'events': []}, {'events': [{'type': 'click', 'trusted': False, 'matches': True}]}):
            with self.assertRaises(ValueError):
                reader.native_input({**row, **change}, 1234)

    def test_extension_cleanup_cannot_replace_or_remove_original_room_pages(self):
        before = {'layout': {'desktopId': 'room-1', 'slots': {'p1': 'original'}},
                  'pages': [{'id': 'original', 'desk': 'room-1', 'webContentsId': 3, 'destroyed': False}]}
        extension = {'workspaceBefore': copy.deepcopy(before), 'workspaceAfter': copy.deepcopy(before),
                     'layoutPreserved': True, 'originalPagesPreserved': True,
                     'firstPage': {'url': 'chrome-extension://'+'a'*32+'/panel.html'},
                     'secondPage': {'url': 'chrome-extension://'+'a'*32+'/panel.html'},
                     'ownedPageCleanup': [{'id': 'extension-'+str(i), 'desk': 'room-1', 'extensionId': 'a'*32,
                         'webContentsId': i+10, 'destroyed': True, 'inTabs': False, 'inRoomMembers': False} for i in (1, 2)]}
        reader.validate_extension_workspace(extension)
        mutations = [lambda v: v['workspaceAfter']['layout']['slots'].update(p1='replacement'),
                     lambda v: v['workspaceAfter']['pages'][0].update(webContentsId=9),
                     lambda v: v['ownedPageCleanup'][0].update(id='original'),
                     lambda v: v['ownedPageCleanup'][0].update(inTabs=True),
                     lambda v: v['ownedPageCleanup'][1].update(inRoomMembers=True),
                     lambda v: v['ownedPageCleanup'][0].update(destroyed=False),
                     lambda v: v['ownedPageCleanup'][1].pop('destroyed'),
                     lambda v: v['ownedPageCleanup'][0].update(destroyed=1),
                     lambda v: v['ownedPageCleanup'][0].update(id=None),
                     lambda v: v['ownedPageCleanup'][1].pop('webContentsId'),
                     lambda v: v['ownedPageCleanup'][0].update(webContentsId=0),
                     lambda v: v['ownedPageCleanup'][0].update(extensionId='b'*32),
                     lambda v: v.update(originalPagesPreserved=False)]
        for index, mutate in enumerate(mutations):
            other = copy.deepcopy(extension);mutate(other)
            with self.subTest(index=index), self.assertRaises(ValueError):
                reader.validate_extension_workspace(other)


class ExtensionPresentationInventory(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('mouse665_extension_notebook', Path(__file__).with_name('mouse665-notebook-native.py'))
        cls.notebook = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.notebook)

    def fill(self, directory, ordinary=161, attempts=True):
        # Synthetic bodies exercise only real inventory bounds and byte hashes.
        for index in range(ordinary): (directory / ('retained-'+str(index)+'.json')).write_text(str(index))
        if attempts:
            for theme in ('dark', 'light', 'pinned'):
                for sequence in range(1, 21):
                    for suffix in ('', '-shell'):
                        name = f'mouse-665-extensions-{theme}-attempt-{sequence:02d}{suffix}.png'
                        (directory / name).write_bytes(('synthetic inventory bytes '+name).encode())

    def test_ordinary161_and_only120_scoped_attempt_files_keep_complete_actual_byte_inventory(self):
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp); self.fill(directory)
            rows = self.notebook.inventory(directory)
            self.assertEqual(self.notebook.MAX_FILES, 161); self.assertEqual(len(rows), 281)
            self.assertEqual(rows, [self.notebook.identity(file) for file in sorted(directory.iterdir())])
            file = directory / 'mouse-665-extensions-light-attempt-20-shell.png'
            original = next(row for row in rows if row['name'] == file.name)
            file.write_bytes(b'changed synthetic bytes')
            self.assertNotEqual(original, next(row for row in self.notebook.inventory(directory) if row['name'] == file.name))

    def test_ordinary_allowance_is_not_increased_by_extension_readiness(self):
        for ordinary in (9, 162):
            with self.subTest(ordinary=ordinary), tempfile.TemporaryDirectory() as temp:
                directory = Path(temp); self.fill(directory, ordinary)
                with self.assertRaisesRegex(ValueError, 'incomplete or bloated notebook evidence'): self.notebook.inventory(directory)

    def test_malformed_excess_or_linked_attempts_are_refused_before_controls_replay(self):
        for name in ('mouse-665-extensions-dark-attempt-21.png', 'mouse-665-extensions-dark-attempt-00.png',
                     'mouse-665-extensions-other-attempt-01.png', 'mouse-665-extensions-dark-attempt-1.png',
                     'mouse-665-extensions-dark-attempt-01.png.extra', 'mouse-665-extensions-dark-attempts-01.png'):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as temp:
                directory = Path(temp); self.fill(directory, 10, attempts=False); (directory / name).write_bytes(b'extra')
                with self.assertRaisesRegex(ValueError, 'invalid extension presentation attempt filename'): self.notebook.inventory(directory)
        with tempfile.TemporaryDirectory() as temp:
            directory = Path(temp); self.fill(directory, 10, attempts=False)
            (directory / 'mouse-665-extensions-dark-attempt-01.png').symlink_to(directory / 'retained-0.json')
            with self.assertRaisesRegex(ValueError, 'flat regular notebook evidence required'): self.notebook.inventory(directory)


class ExtensionPresentationEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # Execute the actual producer wrapper in its explicitly synthetic Node
        # host. Reused original PNGs are test inputs, never a new native receipt.
        cls.temp = tempfile.TemporaryDirectory(prefix='mouse665-extension-reader-')
        cls.directory = Path(cls.temp.name)
        root = Path(__file__).resolve().parents[1]
        script = r"""
const fs=require('node:fs/promises'),path=require('node:path'),root=process.argv[1],output=process.argv[2];
const file=path.join(root,'desktop/mouse-extensions-ui.test.cjs'),local=require('node:module').createRequire(file),source=await fs.readFile(file,'utf8');
const load=id=>id==='node:test'?{test:()=>{}}:local(id);
const h=new Function('require','__dirname',source+'\nreturn {extensionCaptureHost,extensionPixelsFixture};')(load,path.dirname(file)),fixture=h.extensionPixelsFixture().record;
const extension={cards:fixture.cases.slice(0,2).map(row=>({row:row.entries[0]})),captures:[],pin:{pin:fixture.cases[2].entries[0]},defaultGoogle:{cards:fixture.cases.slice(0,2).map(row=>({row:row.entries[1]})),pin:{pin:fixture.cases[2].entries[1]}},inputs:[{at:0,webContentsId:2}],presentationReadiness:[]};
for(let caseIndex=0;caseIndex<3;caseIndex++){
 const host=await h.extensionCaptureHost({caseIndex});try{
  const accepted=await host.run();if(caseIndex<2)extension.captures.push(accepted);else extension.pinCapture=accepted;
  extension.presentationReadiness.push(host.ledger[0]);for(const name of await fs.readdir(host.directory))await fs.copyFile(path.join(host.directory,name),path.join(output,name));
 }finally{await host.cleanup();}
}
console.log(JSON.stringify({synthetic:true,extension,parent:{pid:process.pid},files:(await fs.readdir(output)).filter(name=>name.includes('-attempt-'))}));
"""
        raw = subprocess.check_output(['node', '--input-type=commonjs', '-e', '(async()=>{'+script+'})().catch(error=>{console.error(error);process.exitCode=1;});', str(root), str(cls.directory)], timeout=20)
        cls.value = json.loads(raw)
        cls.cache = {}

    @classmethod
    def tearDownClass(cls):
        cls.temp.cleanup()

    @classmethod
    def image(cls, proof):
        key = json.dumps(proof, sort_keys=True)
        if key not in cls.cache:
            cls.cache[key] = reader.exact_png(cls.directory, proof)
        return cls.cache[key]

    def verify(self, value=None):
        value = value or self.value
        reader.verify_extension_presentation(value['extension'], value['parent'], self.image, self.image, value['files'])

    def test_actual_producer_wrapper_and_independent_reader_agree_on_all_three_bounded_ledgers(self):
        self.assertIs(self.value['synthetic'], True)
        self.verify()
        for proof in self.value['extension']['presentationReadiness']:
            self.assertEqual(proof['selectedSequence'], 2)
            self.assertIs(proof['attempts'][0]['match']['accepted'], False)
            self.assertIs(proof['attempts'][1]['match']['accepted'], True)

    def test_original_source30_dark_is_refused_and_light_pinned_keep_existing_canonical_probes(self):
        directory = Path(__file__).with_name('fixtures') / 'mouse665-extension-source30'
        fixture = json.loads((directory / 'original.json').read_text())
        for row in fixture['cases']:
            image = reader.exact_png(directory, row['capture'])
            result = reader.extension_frame_match(image, image, row['capture'], {'viewport': row['derivedViewport'], 'entries': row['entries']})
            self.assertIs(result['accepted'], fixture['expectedOriginalCanonicalResult'][row['label']])

    def test_missing_reordered_renamed_or_hidden_attempts_fail_independent_inventory(self):
        changes = [lambda v: v['extension'].pop('presentationReadiness'),
                   lambda v: v['files'].pop(),
                   lambda v: v['files'].append('mouse-665-extensions-dark-attempt-03.png'),
                   lambda v: v['extension']['presentationReadiness'][0]['attempts'].pop(0),
                   lambda v: v['extension']['presentationReadiness'][0]['observations'].pop(),
                   lambda v: v['extension']['presentationReadiness'][0]['operations'].pop(),
                   lambda v: v['extension']['presentationReadiness'][0].update(selectedSequence=True),
                   lambda v: v['extension']['presentationReadiness'][0]['attempts'][0].update(sequence=2),
                   lambda v: v['extension']['presentationReadiness'][0]['attempts'][0]['native'].update(name='unbound.png'),
                   lambda v: v['extension']['presentationReadiness'][0]['attempts'][0]['shell'].update(sha256='0'*64)]
        for change in changes:
            value = copy.deepcopy(self.value); change(value)
            with self.subTest(change=changes.index(change)), self.assertRaises(ValueError): self.verify(value)

    def test_deadline_owner_document_and_readback_backend_remain_strict(self):
        changes = [lambda p: p.update(timeoutMs=4001), lambda p: p.update(maxFrames=21),
                   lambda p: p.update(completedAt=p['startedAt']+4000),
                   lambda p: p['owner'].update(webContentsId=True),
                   lambda p: p['initial'].update(private='true'),
                   lambda p: p['initial'].update(timeOrigin=True),
                   lambda p: p.update(cleanup={'status': 'settled'}),
                   lambda p: p['operations'][1].update(state='pending'),
                   lambda p: p['operations'][1].update(completedAt=p['completedAt']+1),
                   lambda p: p['attempts'][0].update(shellRequestedAt=p['completedAt']+1),
                   lambda p: p['observations'][1]['dom'].update(timeOrigin=200),
                   lambda p: p['observations'][1]['owner'].update(windowNumber=1),
                   lambda p: p['observations'][2].update(at=p['attempts'][0]['nativeStartedAt']-1),
                   lambda p: p['attempts'][0]['native'].update(source='renderer substitute'),
                   lambda p: p['attempts'][0]['shell'].update(source='native substitute'),
                   lambda p: p['attempts'][0]['native'].update(permissionRequested=True)]
        for change in changes:
            value = copy.deepcopy(self.value); change(value['extension']['presentationReadiness'][0])
            with self.subTest(change=changes.index(change)), self.assertRaises(ValueError): self.verify(value)

    def test_claimed_matches_and_accepted_alias_cannot_replace_the_original_pixels(self):
        changes = [lambda p: p['attempts'][0]['match'].update(accepted=True),
                   lambda p: p['attempts'][0]['match'].update(canonicalTolerance=13),
                   lambda p: p['attempts'][0]['match'].update(shellNativeTolerance=3),
                   lambda p: p['readiness']['attempts'][0].update(accepted=True),
                   lambda p: p['attempts'][-1]['match']['icons'][0]['native']['probes'][0]['actual'].__setitem__(0, 0),
                   lambda p: p['acceptedCapture'].update(sha256='0'*64)]
        for change in changes:
            value = copy.deepcopy(self.value); change(value['extension']['presentationReadiness'][0])
            with self.subTest(change=changes.index(change)), self.assertRaises(ValueError): self.verify(value)


if __name__ == '__main__':
    unittest.main()
