#!/usr/bin/env python3
"""Re-read Mac62 renderer evidence from a source-bound UI artifact.

This reader verifies Chromium/DOM evidence only. It does not label a renderer
fixture as an installed Mac, Finder, clipboard or operating-system test.
"""
from __future__ import annotations
import argparse
import hashlib
import importlib.util
import json
import math
from pathlib import Path, PurePosixPath
import re
import struct
import uuid
import zipfile

_spec = importlib.util.spec_from_file_location('mouse662_renderer_support', Path(__file__).with_name('mouse662-macos-native.py'))
support = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(support)
need, read, digest = support.need, support.read, support.digest

NOTE_SOURCES = ['desktop/mouse/notebook.js', 'desktop/mouse/notebook-core.js', 'desktop/mouse/notebook.css',
                'desktop/mouse-notebook.cjs', 'desktop/mouse-profile-context.cjs', 'desktop/mouse/browser.js',
                'desktop/mouse/index.html', 'desktop/mouse/browsing.js', 'desktop/mouse/library-view.css',
                'tools/mouse-notebook-ui-check.cjs', 'tools/mouse-room-tabs-ui-check.cjs', 'tools/mouse-port-ui-check.cjs']
SITE_SOURCES = ['desktop/mouse-page-theme.cjs', 'desktop/mouse-page-preload.cjs', 'tools/mouse-own-site-theme-ui-check.cjs'] + [
    'website/' + name for name in ('site.css', 'site.js', 'i18n.js', 'language-picker.js', 'language-picker.css',
                                   'favicon.svg', 'favicon-dark.svg', 'fonts/MouseGrid.ttf')]
DOCUMENT_SOURCES = ['desktop/mouse/' + name for name in ('document-word.js', 'document-formulas.js', 'document-sheet.js',
    'document-pdf-model.js', 'document-pdf-text.js', 'document-pdf-viewer.js', 'document-pdf.js', 'document-image.js', 'documents.js',
    'browser.css', 'documents.css', 'document-word.css', 'document-sheet.css', 'document-vendor/pdf.mjs', 'document-vendor/pdf.worker.mjs')] + [
    'desktop/mouse-documents.cjs', 'desktop/mouse-document-zip.cjs', 'desktop/mouse-document-images.cjs',
    'desktop/mouse-document-fixtures.cjs', 'desktop/mouse-662-documents-smoke.cjs', 'tools/mouse-documents-ui-check.cjs']
INPUT_SOURCES = ['desktop/mouse/input-correction.js', 'desktop/mouse/input-language-ui.js', 'desktop/mouse/tone-input.css',
                 'desktop/mouse-input-language.cjs', 'desktop/mouse-page-preload.cjs', 'tools/mouse-input-anchor-ui-check.cjs']
NOTE_CASES = ['real-keyboard-format-and-production-save', 'safe-markdown-and-native-editor-search',
              'move-resize-keyboard-maximize-minimize', 'internal-note-list-copy-export',
              'save-error-keeps-editor-and-retry-persists', 'independent-process-and-shell-restart',
              'archive-copy-is-independent-and-note-delete-confirms', 'archive-download-thumbnails-preserve-natural-ratio',
              'other-platform-notebook-ui-unchanged']
SITE_CASES = [('mac-main', 'https://mouse.black', 'darwin', True),
              ('mac-www', 'https://www.mouse.black', 'darwin', True),
              ('windows', 'https://mouse.black', 'win32', True), ('windows-www', 'https://www.mouse.black', 'win32', True), ('linux', 'https://mouse.black', 'linux', False),
              ('lookalike', 'https://mouse.black.evil.invalid', 'darwin', False),
              ('insecure', 'http://mouse.black', 'darwin', False),
              ('windows-lookalike', 'https://mouse.black.evil.invalid', 'win32', False),
              ('windows-insecure', 'http://mouse.black', 'win32', False)]
ARCHIVE_ID = '65c0fc15-a14a-4d17-855e-c0d6bca81824'
PORTRAIT_ID = '9da4dd04-34b5-4395-88c1-75b42166d97c'
LANDSCAPE_ID = '138c82ae-46b9-4f54-a831-983573271823'
ARCHIVE_TEXT = '# Исходная копия\n\nАрхив хранит этот текст без изменений.'
SECOND_TEXT = 'Вторая сохранённая заметка'
RETRY_TEXT = 'Несохранённый текст должен остаться в редакторе'


def regular(directory, name, maximum=32 * 1024**2):
    need(type(name) is str and name and '\\' not in name and not PurePosixPath(name).is_absolute()
         and all(part not in ('', '.', '..') for part in name.split('/')), 'safe renderer evidence path required')
    directory = Path(directory)
    value = directory
    need(directory.is_dir() and not directory.is_symlink(), 'regular renderer evidence directory required')
    for part in name.split('/'):
        value = value / part
        need(not value.is_symlink(), 'renderer evidence cannot follow links')
    need(value.is_file() and value.stat().st_size <= maximum, 'bounded renderer evidence file required')
    return value


def identity(directory, name):
    file = regular(directory, name)
    return {'name': name, 'size': file.stat().st_size, 'sha256': digest(file)}


def exact(directory, proof, name=None):
    need(type(proof) is dict and (name is None or proof.get('name') == name), 'renderer proof name differs')
    found = identity(directory, proof.get('name'))
    need(found == {key: proof.get(key) for key in found}, 'renderer evidence bytes differ: ' + found['name'])
    return regular(directory, found['name'])


def png(directory, proof, name, width, height, source=None):
    file = exact(directory, proof, name)
    raw = file.read_bytes()
    need(len(raw) >= 24 and struct.unpack('>II', raw[16:24]) == (width, height), 'renderer PNG dimensions differ')
    # Renderer fixtures include small, efficiently compressed image samples.
    # Retain full PNG framing/CRC checks without the native full-window size floor.
    support.validate_png(raw, width, height, minimum_bytes=64)
    if source is not None:
        need(proof.get('width') == width and proof.get('height') == height and proof.get('source') == source,
             'renderer screenshot viewport/origin differs')
    return identity(directory, name)


def number(value):
    return type(value) in (int, float) and math.isfinite(value)


def valid_id(value):
    try:
        return str(uuid.UUID(value)) == value
    except (ValueError, TypeError, AttributeError):
        return False


def close(a, b):
    return number(a) and number(b) and abs(a - b) <= 1


def rect(value):
    need(type(value) is dict and all(number(value.get(key)) for key in ('x', 'y', 'width', 'height')), 'finite notebook rectangle required')
    area = value.get('workspace', {})
    need(number(area.get('width')) and number(area.get('height')) and value['width'] >= 260 and value['height'] >= 220
         and value['x'] >= 7.5 and value['y'] >= 7.5 and value['x'] + value['width'] <= area['width'] - 7.5
         and value['y'] + value['height'] <= area['height'] - 7.5, 'notebook is clipped outside its room')


def verify_thumbnails(cases, directory, fixture_images):
    need(type(cases) is list and [(row.get('theme'), row.get('kind'), row.get('view')) for row in cases]
         == [(theme, kind, view) for theme in ('dark', 'light') for kind in ('captures', 'downloads') for view in ('list', 'grid')],
         'all eight archive/download image view scenarios required')
    need(type(fixture_images) is list and [row.get('name') for row in fixture_images] == ['fixture-portrait.png', 'fixture-landscape.png'],
         'both raw image orientations required')
    png(directory, fixture_images[0], 'fixture-portrait.png', 240, 480)
    png(directory, fixture_images[1], 'fixture-landscape.png', 480, 240)
    for case in cases:
        images = case.get('images', [])
        ids = {PORTRAIT_ID: (240, 480), LANDSCAPE_ID: (480, 240)} if case['kind'] == 'captures' else {
            'owned-portrait': (240, 480), 'owned-landscape': (480, 240)}
        need(type(images) is list and len(images) == 2 and {row.get('id') for row in images} == set(ids), 'both real thumbnail rows required')
        for image in images:
            natural, rendered, parent = image.get('natural', {}), image.get('rendered', {}), image.get('parent', {})
            need((natural.get('width'), natural.get('height')) == ids[image['id']], 'thumbnail is not the actual raw orientation fixture')
            need(all(number(value.get(key)) and value[key] > 0 for value in (rendered, parent) for key in ('width', 'height')),
                 'finite rendered thumbnail geometry required')
            need(abs(rendered['width'] / rendered['height'] - natural['width'] / natural['height']) < .02
                 and rendered['width'] <= natural['width'] + .5 and rendered['height'] <= natural['height'] + .5
                 and rendered['width'] <= parent['width'] + .5 and rendered['height'] <= parent['height'] + .5,
                 'archive/download image stretched, enlarged or escaped its fixed slot')


def renderer_identity(value, renderer_platform):
    need(renderer_platform in ('darwin', 'win32'), 'supported renderer platform required')
    need(value.get('rendererPlatform', 'darwin') == renderer_platform
         and value.get('actualNative', False) is False and value.get('actualInstalledWindows', False) is False
         and value.get('actualWindowsInstalled', False) is False and value.get('actualInstalledMac', False) is False
         and value.get('actualMacInstalled', False) is False,
         'source-bound renderer platform differs or fixture claims native acceptance')


def verify_notebook(directory, tree, binding, renderer_platform='darwin'):
    value = read(regular(directory, 'summary.json'))
    renderer_identity(value, renderer_platform)
    need(value.get('schema') == 'mouse62-notebook-renderer/v1' and value.get('passed') is True
         and value.get('source') == binding and value.get('actualInstalledMac') is False and value.get('chromiumSandbox') is True
         and value.get('productionNotebook') is True and value.get('errors') == value.get('externalRequests') == [],
         'source-bound sandboxed notebook renderer success required')
    need(value.get('fixtureBoundaries') == ['Electron clipboard/confirmation/save dialog', 'owned archive/download transport', 'owned room page transport'],
         'renderer fixture boundaries must stay explicit')
    need(value.get('sourceFiles') == {name: digest(Path(tree) / name) for name in NOTE_SOURCES}, 'notebook renderer source hashes differ')
    reports = value.get('reports', [])
    need(type(reports) is list and [row.get('name') for row in reports] == NOTE_CASES, 'notebook renderer scenario coverage differs')
    first, markdown, movement, tray, failure, restart, archive, thumbnails, windows = reports
    first_id, second_id = first.get('id'), tray.get('second')
    need(valid_id(first_id) and valid_id(second_id) and first_id != second_id and tray.get('first') == first_id,
         'independent notebook identities required')
    initial = first.get('saved', {})
    need(initial.get('id') == first_id and initial.get('title') == 'Проверенная заметка' and initial.get('text') == 'Сохраняемый текст'
         and type(initial.get('revision')) is int and initial['revision'] >= 2 and first.get('formatted') == '***Выделенный текст***',
         'actual edit/save/bold/italic results missing')
    need(markdown.get('readback') == {'heading': 'Заголовок', 'strong': 'Жирный', 'taskCount': 2, 'tableCells': 2,
         'executableNodes': 0, 'hrefs': ['https://example.invalid/owned'], 'unsafeValue': None, 'selectedText': 'Жирный',
         'findVisible': False, 'notebookOpen': True} and markdown.get('externalRequests') == 0,
         'Markdown safety, formatting or real find result differs')
    for name in ('before', 'moved', 'resized', 'keyboardMoved', 'expanded', 'restored'):
        rect(movement.get(name))
    before, moved, resized, keyboard, expanded = (movement[name] for name in ('before', 'moved', 'resized', 'keyboardMoved', 'expanded'))
    need(close(moved['x'] - before['x'], 70) and close(moved['y'] - before['y'], 40)
         and close(resized['width'] - moved['width'], 90) and close(resized['height'] - moved['height'], 55)
         and close(keyboard['x'] - resized['x'], -12) and movement['restored'] == keyboard
         and close(expanded['width'], expanded['workspace']['width'] - 16)
         and close(expanded['height'], expanded['workspace']['height'] - 16), 'real notebook move/resize/maximize results differ')
    need(movement.get('gridBefore') == movement.get('gridAfter') and len(movement.get('gridBefore', {}).get('slots', {})) == 2
         and movement.get('viewportBefore') == movement.get('viewportAfter') and len(movement.get('viewportBefore', [])) >= 1,
         'notebook interaction changed the saved room or native viewport descriptors')
    need(tray.get('exportDialogs') == 2 and tray.get('clipboard') == {'size': len(SECOND_TEXT.encode()), 'sha256': hashlib.sha256(SECOND_TEXT.encode()).hexdigest()}
         and {row.get('id') for row in tray.get('notes', {}).get('notes', [])} == {first_id, second_id}, 'note list or owned clipboard proof differs')
    exports = tray.get('exports', [])
    need(len(exports) == 2, 'both explicit export formats required')
    for row, name in zip(exports, ('exported-note.md', 'exported-note.txt')):
        need(exact(directory, row, name).read_bytes() == SECOND_TEXT.encode(), 'exported note bytes differ')
    prior, retained, after = failure.get('before', {}), failure.get('retained', {}), failure.get('after', {})
    need(failure.get('note') == prior.get('id') == after.get('id') == second_id and prior.get('text') == SECOND_TEXT
         and retained.get('open') is True and retained.get('retryVisible') is True and retained.get('text') == RETRY_TEXT
         and retained.get('persisted') == prior and after.get('text') == RETRY_TEXT and after.get('revision') == prior.get('revision', 0) + 1,
         'failed persistence lost edits, overwrote saved bytes or bypassed retry')
    saved_file = exact(directory, restart.get('savedFile'), 'notebook-restart-profile.json')
    process_file = exact(directory, restart.get('processFile'), 'notebook-restart-process.json')
    saved, process = read(saved_file), read(process_file)
    need(saved.get('v') == 1 and type(saved.get('notes')) is list and len(saved['notes']) == 2
         and {row.get('id') for row in saved['notes']} == {first_id, second_id}, 'raw restart profile lost or duplicated notes')
    need(type(process.get('pid')) is int and process['pid'] > 0 and process['pid'] == restart.get('childPid')
         and type(restart.get('parentPid')) is int and restart['parentPid'] > 0 and restart['parentPid'] != process['pid']
         and process.get('sourceSha256') == digest(Path(tree) / 'desktop/mouse-notebook.cjs')
         and process.get('profile') == {key: restart['savedFile'][key] for key in ('size', 'sha256')}
         and process.get('notes') == saved['notes'] and process.get('state', {}).get('ui') == saved.get('ui'),
         'restart was not independently read from the same raw durable profile')
    by_id = {row['id']: row for row in saved['notes']}
    need(saved.get('ui', {}).get('active') == restart.get('active') == second_id and restart.get('persistedNotes') == 2
         and restart.get('text') == by_id[second_id].get('text') == RETRY_TEXT, 'new shell restored the wrong note or lost text')
    rect(restart.get('rect'))
    need(all(close(restart['rect'][key], saved.get('ui', {}).get('rect', {}).get(key)) for key in ('x', 'y', 'width', 'height')),
         'durable notebook position/size was not restored')
    text = by_id[first_id].get('text', '')
    need(type(text) is str and len(text.encode()) == markdown.get('markdownBytes') and hashlib.sha256(text.encode()).hexdigest() == markdown.get('markdownSha256')
         and '<script>' in text and 'javascript:' in text and '<svg' in text, 'persisted Markdown safety input differs')
    inputs = restart.get('inputLedger', [])
    need(type(inputs) is list and inputs and all(row.get('trusted') is True for row in inputs), 'real Chromium notebook input evidence required')
    for key in ('s', 'b', 'i', 'f', 'w'):
        need(any(row.get('type') == 'keydown' and row.get('key', '').lower() == key and row.get('meta') is True and row.get('prevented') is True for row in inputs),
             'notebook shortcut was not consumed: ' + key)
    for target in ('notebook-heading', 'notebook-resize'):
        need(any(row.get('type') == 'pointerdown' and target in row.get('target', '') for row in inputs), 'real notebook gesture target absent')
    need(archive.get('sourceId') == ARCHIVE_ID and valid_id(archive.get('noteId')) and archive['noteId'] not in (first_id, second_id)
         and archive.get('sourceBefore') == archive.get('sourceAfter') == ARCHIVE_TEXT
         and archive.get('sourceSha256') == hashlib.sha256(ARCHIVE_TEXT.encode()).hexdigest() and archive.get('confirmations') == [0, 1]
         and {row.get('id') for row in archive.get('notesAfter', {}).get('notes', [])} == {first_id, second_id},
         'note cancellation/deletion altered the original archive or another note')
    profile = value.get('profileFile', {})
    need(type(profile.get('name')) is str and re.fullmatch(r'owned-profile-[A-Za-z0-9]{6}/mouse-notebook/notes.json', profile['name'])
         and Path(value.get('durableProfile', '')).name == profile['name'].split('/')[0], 'owned final profile path differs')
    final = read(exact(directory, profile))
    need(final.get('v') == 1 and {row.get('id'): row.get('text') for row in final.get('notes', [])}
         == {first_id: text, second_id: RETRY_TEXT}, 'final durable notes differ from accepted retained edits')
    verify_thumbnails(thumbnails.get('cases'), directory, value.get('fixtureImages'))
    need(windows == {'name': NOTE_CASES[-1], 'platform': 'linux', 'buttonVisible': False, 'panelCount': 0}, 'notebook UI escaped supported desktop scope')
    calls = value.get('calls', [])
    need(type(calls) is list and all(row.get('channel') in ('notebook', 'library', 'archive') for row in calls), 'owned renderer action ledger missing')
    actions = [row.get('action') for row in calls if row.get('channel') == 'notebook']
    need(actions.count('create') == 2 and actions.count('from-archive') == 1 and actions.count('copy') == 1
         and actions.count('export') == 2 and actions.count('remove') == 2 and actions.count('save') >= 5,
         'notebook action/retry/confirmation coverage differs')
    need(all(row.get('action') in ('state', 'list', 'preview') for row in calls if row['channel'] == 'archive'), 'fixture unexpectedly mutated original archive collection')
    expected = {'notebook-dark-preview.png': (1440, 960), 'notebook-light-preview.png': (1440, 960), 'notebook-narrow-editor.png': (700, 700)}
    expected.update({'thumbnails-' + theme + '-' + kind + '-' + view + '.png': (1440, 960)
                     for theme in ('dark', 'light') for kind in ('captures', 'downloads') for view in ('list', 'grid')})
    captures = value.get('screenshots', [])
    need(len(captures) == len(expected) and {row.get('name') for row in captures} == set(expected), 'all eleven notebook/thumbnail captures required')
    verified = [png(directory, row, row['name'], *expected[row['name']], 'Chromium shipped shell screenshot') for row in captures]
    return {'passed': True, 'scenarioCount': len(reports), 'thumbnailScenarioCount': 8, 'screenshots': verified,
            'profile': identity(directory, profile['name']), 'summary': identity(directory, 'summary.json')}


def appearance(value, theme, active):
    paper, ink = ('rgb(255, 255, 255)', 'rgb(0, 0, 0)') if theme == 'light' else ('rgb(30, 30, 30)', 'rgb(255, 255, 255)')
    need(value == {'theme': theme, 'colorScheme': theme, 'background': paper, 'bodyBackground': paper, 'color': ink, 'active': active},
         'actual website theme, background, text or adapter state differs')


def verify_own_site(directory, tree, binding, renderer_platform='darwin'):
    value = read(regular(directory, 'summary.json'))
    renderer_identity(value, renderer_platform)
    need(value.get('schema') == 1 and value.get('passed') is True and value.get('fixtureOnly') is True
         and value.get('actualMacInstalled') is False and value.get('chromiumSandbox') is True and value.get('source') == binding
         and not value.get('error'), 'source-bound own-site renderer success required')
    need(value.get('sourceFiles') == {name: {'size': (Path(tree) / name).stat().st_size, 'sha256': digest(Path(tree) / name)} for name in SITE_SOURCES},
         'actual unchanged site and page-theme source hashes differ')
    html = regular(directory, 'fixture.html')
    need(value.get('fixtureHTML') == {'size': html.stat().st_size, 'sha256': digest(html)}, 'owned website fixture HTML differs')
    cases = value.get('cases', [])
    need(type(cases) is list and [(row.get('name'), row.get('origin'), row.get('platform'), row.get('adapted')) for row in cases] == SITE_CASES,
         'exact HTTPS origins, other platforms and lookalike/insecure exclusions required')
    for case in cases:
        adapted = case['adapted']
        appearance(case.get('before'), 'dark', False)
        appearance(case.get('light'), 'light' if adapted else 'dark', adapted)
        appearance(case.get('dark'), 'dark', adapted)
        appearance(case.get('lightAgain'), 'light' if adapted else 'dark', adapted)
        persistent = case.get('persistentBefore', {})
        need(case.get('persistentUnchanged') is True and case.get('persistentAfterThemes') == persistent and case.get('errors') == []
             and persistent.get('local', {}).get('mouse.black.theme') == 'dark'
             and persistent.get('local', {}).get('owned-sentinel') == persistent.get('session', {}).get('owned-sentinel') == 'unchanged'
             and 'owned_theme_fixture=unchanged' in persistent.get('cookie', ''), 'browser theme switch changed authored site storage or cookies')
        if adapted:
            appearance(case.get('restored'), 'light', False)
            appearance(case.get('disposed'), 'light', False)
            authored = {**persistent, 'local': {**persistent['local'], 'mouse.black.theme': 'light'}}
            need(case.get('latestAuthoredThemeRestored') is True and case.get('authored') == case.get('persistentAfterDispose') == authored,
                 'adapter did not preserve and restore latest authored website theme')
        else:
            appearance(case.get('disposed'), 'dark', False)
            need(case.get('persistentAfterDispose') == persistent and 'restored' not in case, 'excluded website/platform changed on disposal')
    captures = value.get('screenshots', [])
    names = [name + '-' + theme + '.png' for name, _origin, _platform, adapted in SITE_CASES if adapted for theme in ('light', 'dark')]
    need(type(captures) is list and [row.get('name') for row in captures] == names, 'all supported desktop own-site theme screenshots required')
    verified = [png(directory, row, name, 1000, 700, 'Chromium page screenshot') for row, name in zip(captures, names)]
    return {'passed': True, 'scenarioCount': len(cases), 'screenshots': verified, 'summary': identity(directory, 'summary.json')}


def document_view(value, kind, name):
    need(type(value) is dict and valid_id(value.get('id')) and value.get('kind') == kind and value.get('name') == name
         and value.get('visible') is True and value.get('readOnly') is True and value.get('busy') == 'false'
         and number(value.get('width')) and value['width'] > 0 and number(value.get('height')) and value['height'] > 0,
         'actual read-only viewer content/geometry missing')
    if kind == 'pdf':
        pdf = value.get('pdf', {})
        need(type(pdf) is dict and number(pdf.get('width')) and 0 < pdf['width'] <= 8192
             and number(pdf.get('height')) and 0 < pdf['height'] <= 8192 and 'Mouse625 PDF fixture' in pdf.get('text', ''),
             'PDF pixels and original text layer missing')
    elif kind == 'docx':
        need(type(value.get('wordReadOnly')) is int and value['wordReadOnly'] > 0
             and 'Mouse625 body original' in value.get('text', '') and 'Mouse625 table retained' in value.get('text', ''),
             'Word document lost read-only content or table')
    elif kind == 'xlsx':
        need(value.get('sheet') == 'true' and value.get('cells') == {'A1': '2', 'A2': '3', 'B1': 'Shared original retained', 'D1': '5'},
             'Excel values, shared strings or formula result missing')
    else:
        image = value.get('image', {})
        pixels = image.get('pixels', [])
        need(image.get('complete') is True and (image.get('naturalWidth'), image.get('naturalHeight')) == (960, 540)
             and number(image.get('width')) and image['width'] > 0 and number(image.get('height')) and image['height'] > 0
             and abs(image['width'] * 540 - image['height'] * 960) <= 960
             and type(pixels) is list and len(pixels) == 64 and all(type(pixel) is int and 0 <= pixel <= 255 for pixel in pixels)
             and any(pixel > 0 for index, pixel in enumerate(pixels) if index % 4 != 3), 'image pixels or natural proportions missing')


def verify_documents(directory, tree, binding, renderer_platform='darwin'):
    value = read(regular(directory, 'documents-ui.json'))
    renderer_identity(value, renderer_platform)
    need(value.get('schema') == 1 and value.get('pass') is True and value.get('fixtureOnly') is True
         and value.get('platform') == renderer_platform + ' renderer' and value.get('nativeFinderVerified') is False
         and value.get('execution') == binding and value.get('chromiumSandbox') is True and value.get('errors') == []
         and value.get('svgScriptExecuted') is False and value.get('svgExternalResourceRequested') is False
         and value.get('originalFilesUnchanged') is True, 'source-bound sandboxed read-only document renderer evidence missing')
    need(value.get('sourceFileHashes') == {name: digest(Path(tree) / name) for name in DOCUMENT_SOURCES}, 'document renderer/service/vendor sources differ')
    filenames = {'pdf': 'Mouse625-original.pdf', 'docx': 'Mouse625-original.docx', 'xlsx': 'Mouse625-original.xlsx',
                 'image': 'landscape.png', 'svg': 'safe-image.svg'}
    inputs = value.get('inputs', [])
    need(type(inputs) is list and [row.get('key') for row in inputs] == list(filenames), 'all five raw document inputs required')
    input_hashes = {}
    for row in inputs:
        key = row['key']
        file = exact(directory, row, 'renderer-fixture-' + filenames[key])
        raw = file.read_bytes()
        input_hashes[key] = row['sha256']
        if key in ('docx', 'xlsx'):
            with zipfile.ZipFile(file) as archive:
                members = archive.infolist()
                need(0 < len(members) <= 100 and len({member.filename for member in members}) == len(members)
                     and all(member.file_size <= 5 * 1024**2 and not member.flag_bits & 1
                             and not PurePosixPath(member.filename).is_absolute() and '..' not in PurePosixPath(member.filename).parts
                             for member in members) and archive.testzip() is None, 'document fixture ZIP is incomplete or unbounded')
        elif key == 'image':
            support.validate_png(raw, 960, 540, minimum_bytes=64)
        elif key == 'svg':
            need(b'__mouseImageScriptExecuted' in raw and b'/must-not-load' in raw and b'<svg' in raw,
                 'SVG passive-image safety fixture differs')
        else:
            need(raw.startswith(b'%PDF-') and b'%%EOF' in raw, 'complete PDF input missing')
    cases = value.get('cases', [])
    expected = [(theme, key) for theme in ('dark', 'light') for key in filenames]
    need(type(cases) is list and [(row.get('theme'), row.get('input')) for row in cases] == expected, 'all ten dark/light document viewers required')
    ids = set()
    for case in cases:
        key, kind = case['input'], 'image' if case['input'] in ('image', 'svg') else case['input']
        need(case.get('kind') == kind and case.get('sha256') == case.get('afterSha256') == input_hashes[key],
             'viewer changed the original owned file bytes')
        view = case.get('readback', {})
        document_view(view, kind, filenames[key])
        need(view['id'] not in ids, 'fresh viewer reused a released document record')
        ids.add(view['id'])
        if kind == 'image':
            need(view['image'].get('fit') == 'true', 'initial image must fit its viewport')
            for state in ('actualSize', 'fitAfter'):
                document_view(case.get(state), kind, filenames[key])
                need(case[state]['id'] == view['id'], 'image view controls replaced the opened document')
            original, fitted = case['actualSize']['image'], case['fitAfter']['image']
            need((original['width'], original['height']) == (960, 540) and original.get('fit') == 'false'
                 and fitted.get('fit') == 'true' and fitted['width'] <= fitted.get('viewportWidth', 0) + 1
                 and fitted['height'] <= fitted.get('viewportHeight', 0) + 1, 'actual-size/Fit image controls changed natural proportions')
    captures = value.get('screenshots', [])
    names = [theme + '-' + key + '.png' for theme, key in expected]
    need(type(captures) is list and [row.get('name') for row in captures] == names, 'all ten document viewer screenshots required')
    verified = [png(directory, row, name, 1180, 880) for row, name in zip(captures, names)]
    return {'passed': True, 'scenarioCount': len(cases), 'screenshots': verified,
            'inputs': [identity(directory, row['name']) for row in inputs], 'summary': identity(directory, 'documents-ui.json')}


def contrast(background, foreground):
    def luminance(value):
        match = re.fullmatch(r'rgb\((\d+), (\d+), (\d+)\)', value or '')
        need(match is not None, 'opaque computed input-correction RGB required')
        channels = [int(part) / 255 for part in match.groups()]
        need(all(0 <= part <= 1 for part in channels), 'bounded computed RGB required')
        linear = [part / 12.92 if part <= .04045 else ((part + .055) / 1.055)**2.4 for part in channels]
        return sum(part * weight for part, weight in zip(linear, (.2126, .7152, .0722)))
    first, second = luminance(background), luminance(foreground)
    return (max(first, second) + .05) / (min(first, second) + .05)


def input_snapshot(value, theme, page_id, original, replacement):
    need(type(value) is dict and value.get('visible') is True, 'visible input-correction bubble required')
    field, bubble, viewport = (value.get(name, {}) for name in ('field', 'bubble', 'viewport'))
    need(all(support.rectangle(rectangle) for rectangle in (field, bubble, viewport)), 'finite input-correction geometry required')
    need(bubble['x'] >= viewport['x'] + 7.5 and bubble['x'] + bubble['width'] <= viewport['x'] + viewport['width'] - 7.5
         and bubble['y'] >= viewport['y'] + 7.5 and bubble['y'] + bubble['height'] <= viewport['y'] + viewport['height'] - 7.5,
         'input-correction bubble escaped its owning pane')
    placement = value.get('placement')
    need(placement in ('above', 'below', 'within'), 'field-relative bubble placement missing')
    if placement == 'above':
        need(abs(field['y'] - bubble['y'] - bubble['height'] - 10) < .6, 'bubble is not ten pixels above its field')
    if placement == 'below':
        need(abs(bubble['y'] - field['y'] - field['height'] - 10) < .6, 'fallback bubble is not ten pixels below its field')
    proposal = value.get('proposal', {})
    need(proposal.get('source') == 'page' and proposal.get('pageId') == page_id and proposal.get('desktopId') == 'fixture-room'
         and type(proposal.get('token')) is str and 0 < len(proposal['token']) <= 128
         and proposal.get('original') == original and proposal.get('replacement') == replacement
         and proposal.get('anchor') == {'field': field, 'viewport': viewport}, 'correction belongs to another page, room or typed text')
    style = value.get('style', {})
    palette = {'dark': [('rgb(74, 53, 103)', 'rgb(247, 240, 255)'), ('rgb(142, 200, 165)', 'rgb(21, 53, 33)'), ('rgb(223, 177, 137)', 'rgb(69, 41, 19)')],
               'light': [('rgb(232, 218, 250)', 'rgb(45, 33, 69)'), ('rgb(185, 225, 200)', 'rgb(23, 60, 39)'), ('rgb(243, 206, 176)', 'rgb(86, 50, 21)')]}
    for control, colors, label in [(style, palette[theme][0], None), (style.get('accept', {}), palette[theme][1], 'Применить'),
                                   (style.get('reject', {}), palette[theme][2], 'Отменить')]:
        need((control.get('background'), control.get('color')) == colors and control.get('border') == '0px'
             and (label is None or control.get('text') == label) and contrast(*colors) >= 4.5,
             'lavender borderless bubble or readable green/orange action colors differ')


def verify_typing(value, theme, calls):
    """Replay the Mac63 continuous-typing receipts, never a passed label alone."""
    if value is None and tuple(int(part) for part in support.VERSION.split('.')) < (6, 0, 63):
        return None
    need(type(value) is dict and value.get('theme') == theme and value.get('stage') == 'passed'
         and value.get('inputMethod') == 'Playwright keyboard.type, trusted per-character insertText',
         'continuous trusted-keyboard correction evidence required')
    expected = [('initial', 'ghbdtn', 'привет'), ('partial', 'ghbdtn v', 'привет м'),
                ('complete', 'ghbdtn vbh', 'привет мир'), ('reconciled', 'ghbdtn vbh', 'привет мир')]
    tokens = []
    for name, original, replacement in expected:
        input_snapshot(value.get(name), theme, 'guest1', original, replacement)
        tokens.append(value[name]['proposal']['token'])
    need(len(set(tokens)) == 4, 'every current typing/reconciliation snapshot needs new authority')
    for key in ('staleInitial', 'staleReconciled'):
        need(value.get(key) == {'ok': False, 'reason': 'stale-target'}, 'an old correction token remained actionable')
    need(value.get('accepted') == 'привет мир' and value.get('undo') == 'ghbdtn vbh'
         and value.get('applyClick') == {'trusted': True, 'token': tokens[3], 'original': 'ghbdtn vbh'},
         'fresh current proposal needs a trusted Apply and native editing undo')
    untouched = value.get('untouched', {})
    need(type(untouched.get('before')) is list and len(untouched['before']) == 2
         and all(type(text) is str for text in untouched['before']) and untouched.get('after') == untouched['before'],
         'correction changed another field or page')
    node = value.get('reconciledNode', {})
    need(node.get('before') == node.get('after') == node.get('text') == 'ghbdtn vbh'
         and node.get('oldConnected') is False and node.get('sameHost') is True and node.get('sameParent') is True
         and node.get('parent') in ('DIV', 'P') and type(node.get('index')) is int and 0 <= node['index'] < 512
         and type(node.get('offset')) is int and node['offset'] == 10,
         'late editor reconciliation did not preserve the exact text slot and caret')
    events = value.get('inputs', [])
    need(type(events) is list and len(events) == 8
         and [row.get('type') for row in events] == ['keydown', 'input'] * 4,
         'continuous typing requires four separate keyboard/input event pairs')
    typed = 'ghbdtn'
    for index, character in enumerate(' vbh'):
        key, entry = events[index * 2:index * 2 + 2]
        need(key.get('trusted') is True and key.get('target') == 'editor' and key.get('key') == character
             and key.get('text') == typed, 'correction continuation is not a real key at the current editor caret')
        # Preserve Chromium's raw trailing NBSP from the space event and the
        # following keydown. Only that observed intermediate representation
        # varies; appending 'v' must produce the exact ASCII-space current text.
        expected_text = 'ghbdtn' + ' vbh'[:index + 1]
        allowed_texts = (expected_text, 'ghbdtn\u00a0') if index == 0 else (expected_text,)
        need(entry.get('trusted') is True and entry.get('target') == 'editor' and entry.get('inputType') == 'insertText'
             and entry.get('data') == character and entry.get('text') in allowed_texts,
             'correction continuation used paste, whole-field replacement or synthetic input')
        typed = entry['text']
    timeline = value.get('timeline', {})
    frames, attributes = timeline.get('frames'), timeline.get('attributes')
    need(timeline.get('overflow') is False and type(frames) is list and 8 <= len(frames) <= 256
         and type(attributes) is list and len(attributes) <= 256,
         'bounded continuous bubble visibility ledger required')
    translations = {'ghbdtn': 'привет', 'ghbdtn v': 'привет м',
                    'ghbdtn vb': 'привет ми', 'ghbdtn vbh': 'привет мир'}
    translations[events[1]['text']] = 'привет\u00a0' if events[1]['text'] == 'ghbdtn\u00a0' else 'привет '
    previous_time, observed = -1, {}
    for index, row in enumerate(frames):
        need(type(row) is dict and row.get('phase') == ('start' if index == 0 else 'stop' if index == len(frames) - 1 else 'frame')
             and number(row.get('at')) and row['at'] >= previous_time and row.get('sameNode') is True and row.get('hidden') is False
             and row.get('display') not in (None, '', 'none') and row.get('visibility') == 'visible'
             and number(row.get('opacity')) and 0 < row['opacity'] <= 1
             and number(row.get('width')) and 0 < row['width'] <= 1200 and number(row.get('height')) and 0 < row['height'] <= 900
             and row.get('pageId') == 'guest1' and row.get('desktopId') == 'fixture-room',
             'a typing frame hid, replaced or reassigned the visible correction bubble')
        token, original = row.get('token'), row.get('original')
        need(type(token) is str and 0 < len(token) <= 128 and original in translations
             and row.get('replacement') == translations[original], 'visible correction no longer describes the typed phrase')
        need(token not in observed or observed[token] == original, 'a correction token was reused for different text')
        observed[token], previous_time = original, row['at']
    need(frames[0]['token'] == tokens[0] and frames[-1]['token'] == tokens[3]
         and all(token in observed for token in tokens), 'typing snapshots are not present in the frame ledger')
    for row in attributes:
        need(type(row) is dict and row.get('name') == 'hidden' and row.get('oldValue') is None and row.get('hidden') is False
             and number(row.get('at')) and frames[0]['at'] <= row['at'] <= frames[-1]['at'],
             'a hidden/show cycle occurred even between animation frames')
    need(type(calls) is list, 'correction service action receipts required')
    selected = [row.get('args', {}).get('token') for row in calls if row.get('action') == 'accept'
                and row.get('args', {}).get('token') in (tokens[0], tokens[2], tokens[3])]
    need(selected == [tokens[0], tokens[2], tokens[3]], 'stale/current Apply calls do not match their actual proposal tokens')
    return {'passed': True, 'keyCount': 4, 'frameCount': len(frames), 'reconciled': True}


def verify_input_correction(directory, tree, binding, renderer_platform='darwin'):
    value = read(regular(directory, 'summary.json'))
    renderer_identity(value, renderer_platform)
    need(value.get('schema') == 'mouse62-input-anchor-renderer/v1' and value.get('passed') is True
         and value.get('source') == value.get('execution') == binding and value.get('actualInstalledMac') is False
         and value.get('chromiumSandbox') is True and value.get('errors') == [], 'source-bound anchored input renderer evidence required')
    need(value.get('fixtureBoundaries') == ['Two owned HTTP frames stand in for native WebContentsViews', 'OS input-source adapter unavailable; no system layout changes'],
         'renderer frame/native boundary must remain explicit')
    need(value.get('sourceFiles') == {name: digest(Path(tree) / name) for name in INPUT_SOURCES}, 'anchored correction controller/service/renderer sources differ')
    sample, replacement = 'ghbdtn vbh', 'привет мир'
    next_text, next_replacement = sample + ' gj;fkeqcnf', 'привет мир пожалуйста'
    need((value.get('sample'), value.get('replacement'), value.get('next'), value.get('nextReplacement'))
         == (sample, replacement, next_text, next_replacement), 'actual correction language/text fixtures differ')
    reports = value.get('reports', [])
    need(type(reports) is list and [row.get('theme') for row in reports] == ['dark', 'light'], 'both correction bubble themes required')
    for case in reports:
        theme = case['theme']
        for name in ('first', 'scrolled', 'resized', 'fallback'):
            input_snapshot(case.get(name), theme, 'guest0', sample, replacement)
        first, scrolled, resized, fallback = (case[name] for name in ('first', 'scrolled', 'resized', 'fallback'))
        need(first['placement'] == 'above' and first['viewport'] == {'x': 20, 'y': 50, 'width': 540, 'height': 700}
             and close(first['field']['y'] - scrolled['field']['y'], 50)
             and resized['viewport'] == {'x': 45, 'y': 50, 'width': 500, 'height': 650} and fallback['placement'] == 'below'
             and len({row['proposal']['token'] for row in (first, scrolled, resized, fallback)}) == 1,
             'the same focused field did not follow actual scrolling/resize or fallback placement')
        need(case.get('accepted') == replacement and case.get('undo') == case.get('rejectedText') == sample
             and case.get('sameText', {}).get('visible') is False
             and case.get('sameText', {}).get('proposal') is None, 'apply/undo/cancel or repeated-text suppression differs')
        input_snapshot(case.get('renewed'), theme, 'guest0', next_text, next_replacement)
        need(case.get('renewedAccepted') == case.get('editableAccepted') == next_replacement,
             'new typed content or contenteditable did not apply the actual new suggestion')
        input_snapshot(case.get('editable'), theme, 'guest1', sample, replacement)
        need(case.get('staleResult', {}).get('ok') is False, 'a stale focused-field token remained actionable')
        offscreen = case.get('offscreen', {})
        input_snapshot(offscreen.get('before'), theme, 'guest0', sample, replacement)
        need(offscreen.get('after', {}).get('visible') is False and offscreen.get('after', {}).get('proposal') is None
             and case.get('passwordUnchanged') == sample and case.get('readOnlyUnchanged') == 'ghbdtn',
             'offscreen, password or read-only field retained an actionable correction')
        inputs = case.get('inputs', [])
        need(type(inputs) is list and len(inputs) == 2 and all(type(events) is list and events
             and all(event.get('type') in ('input', 'keydown') and type(event.get('trusted')) is bool
                     and (event['type'] != 'keydown' or event['trusted']) for event in events)
             and any(event.get('type') == 'input' and event.get('trusted') is True and event.get('target') in ('field', 'editor') for event in events) for events in inputs),
             'two real Chromium editable frames require trusted typed-input receipts')
        verify_typing(case.get('continuousTyping'), theme, value.get('calls'))
    calls = value.get('calls', [])
    need(type(calls) is list and sum(row.get('action') == 'accept' for row in calls) >= 8
         and sum(row.get('action') == 'reject' for row in calls) == 2, 'native-service correction action coverage missing')
    rejected_tokens = [row.get('args', {}).get('token') for row in calls if row.get('action') == 'reject']
    need(all(type(token) is str and token and case['renewed']['proposal']['token'] != token for case, token in zip(reports, rejected_tokens)),
         'new typed content reused a dismissed correction token')
    captures = value.get('screenshots', [])
    names = ['input-' + theme + '-' + state + '.png' for theme in ('dark', 'light') for state in ('above', 'editable')]
    need(type(captures) is list and [row.get('name') for row in captures] == names, 'all four real correction screenshots required')
    verified = []
    for row, name in zip(captures, names):
        need(row.get('width') == 1200 and row.get('height') == 900, 'correction screenshot viewport differs')
        verified.append(png(directory, row, name, 1200, 900))
    return {'passed': True, 'scenarioCount': len(reports), 'screenshots': verified, 'summary': identity(directory, 'summary.json')}


def verify(directory, tree, binding, renderer_platform='darwin'):
    directory, tree = Path(directory), Path(tree)
    need(binding == support.source_identity(binding.get('sha'), binding.get('runId'), binding.get('attempt')), 'exact renderer source/run/attempt required')
    return {'schema': 'mouse62-renderer-acceptance/v1', 'passed': True, 'source': binding, 'rendererPlatform': renderer_platform, 'actualNative': False, 'actualInstalledWindows': False, 'actualInstalledMac': False,
            'reader': {'name': 'tools/mouse662-renderer-evidence.py', 'sha256': digest(tree / 'tools/mouse662-renderer-evidence.py')},
            'notebook': verify_notebook(directory / 'notebook', tree, binding, renderer_platform),
            'ownSiteTheme': verify_own_site(directory / 'own-site-theme', tree, binding, renderer_platform),
            'documents': verify_documents(directory / 'documents', tree, binding, renderer_platform),
            'inputCorrection': verify_input_correction(directory / 'input-anchor', tree, binding, renderer_platform)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ('directory', 'source-tree', 'source', 'run', 'attempt'):
        parser.add_argument('--' + key, required=True)
    parser.add_argument('--output')
    args = parser.parse_args()
    result = verify(args.directory, args.source_tree, support.source_identity(args.source, args.run, args.attempt))
    if args.output:
        Path(args.output).write_text(json.dumps(result, indent=2, ensure_ascii=False, allow_nan=False) + '\n')
    print('MOUSE_662_RENDERER_EVIDENCE_PASS')


if __name__ == '__main__':
    main()
