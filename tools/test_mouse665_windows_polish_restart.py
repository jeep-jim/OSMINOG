"""Portable strict643 canonical restart controls; fixtures are not native proof."""
import ast
import copy
import hashlib
import importlib.util
import json
from pathlib import Path
import unittest
import textwrap


PATH = Path(__file__).with_name('mouse665-windows-retained-643-polish-acceptance.py')
SPEC = importlib.util.spec_from_file_location('polish665_canonical_reader', PATH)
READER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(READER)

# Exact da5d5cf4484a10a4693f5dcc7d75cdc1280d635f restart-only reader
# block, ending before P.verify_capture. Neither branch executes or stubs a
# screenshot validator; this is not a full-reader or native acceptance fixture.
OLD_RESTART_BLOCK = "need(restart.get('initialNative') == {'source': 'light', 'dark': False}\n     and restart.get('initialRenderer') == {'theme': 'light', 'dark': False}, 'startup did not apply saved theme before pages')\nmedia(restart.get('media', {}), 'light', initial=True)\nneed(restart.get('capture') == CAPTURES[-1], 'restart native frame missing')\n# The restarted owned pair is bound directly to its native capture metadata.\nfinal = by_name[CAPTURES[-1]]\nexpected = [{'id': n['tabId'], 'index': n['index'], 'desk': n['desk'], 'webContentsId': n['webContentsId'],\n             'identity': next(c['identity'] for c in final['content'] if c['tabId'] == n['tabId'])} for n in final.get('native', [])]\nneed(len(expected) == 2 and {p['index'] for p in expected} == {0, 1}\n     and expected[0]['identity'] == restart['media']['identity']\n     and re.fullmatch(r'http://127\\.0\\.0\\.1:\\d+', restart.get('fixtureOrigin', ''))\n     and restart['media'].get('url') == restart['fixtureOrigin'] + '/page/0/', 'restart real page identity differs')\n"
OLD_RESTART_SHA256 = 'd55f41d9c0b8340724b0cc23daafe922e5ed50010c25609c6731238b3144353c'


def observations():
    appearance = {'paneMode': 'rounded', 'whiteTone': 55}
    observed = {'renderer': {'platform': 'win32', 'version': '6.0.65'}, 'theme': 'light',
                'privateMode': False, 'appearance': appearance, 'nativeAppearance': appearance}
    return json.loads(json.dumps(({'canonicalAppearance': {'before': observed, 'after': observed}},
                                 {'canonicalAppearance': observed, 'appearance': appearance},
                                 {'source': 'computed opaque toolbar button', 'selector': '.toolbar #new-tab',
                                  'theme': 'light', 'renderer': observed['renderer'], 'canonicalAppearance': appearance})))


class CanonicalPolishRestart(unittest.TestCase):
    def test_original_restart_block_misses_only_changed_appearance_current_block_refuses(self):
        self.assertEqual(hashlib.sha256(OLD_RESTART_BLOCK.encode()).hexdigest(), OLD_RESTART_SHA256)
        source = PATH.read_text()
        start = source.index("    need(restart.get('initialNative') ==")
        end = source.index('    P.verify_capture(bound, final, CAPTURES[-1]', start)
        current = textwrap.dedent(source[start:end])
        guard = "if platform == 'win32':\n    windows_canonical_restart(write, restart, final.get('shell', {}).get('background'))\n"
        self.assertEqual(current.count(guard), 1)
        self.assertEqual(current.replace(guard, ''), OLD_RESTART_BLOCK)
        write, restart, background = observations()
        restart.update(initialNative={'source': 'light', 'dark': False},
                       initialRenderer={'theme': 'light', 'dark': False},
                       fixtureOrigin='http://127.0.0.1:64365', capture=READER.CAPTURES[-1],
                       media={'dark': False, 'light': True, 'initial': False,
                              'background': 'rgb(241, 244, 249)', 'identity': 'modeled-owned-page-0',
                              'timeOrigin': 1000, 'url': 'http://127.0.0.1:64365/page/0/'})
        final = {'native': [{'tabId': 'modeled-tab-' + str(i), 'index': i, 'desk': 'modeled-own-desk',
                             'webContentsId': 700 + i} for i in range(2)],
                 'content': [{'tabId': 'modeled-tab-' + str(i), 'identity': 'modeled-owned-page-' + str(i)}
                             for i in range(2)], 'shell': {'background': background}}

        def execute(block, value):
            context = {**vars(READER), 'write': write, 'restart': value, 'platform': 'win32',
                       'by_name': {READER.CAPTURES[-1]: final}}
            exec(compile(block, '<exact-scoped-643-restart-checks>', 'exec'), context)
            self.assertEqual([row['index'] for row in context['expected']], [0, 1])

        for block in (OLD_RESTART_BLOCK, current):
            execute(block, restart)
        changed = copy.deepcopy(restart)
        changed['appearance']['whiteTone'] = 56
        original_other = {key: value for key, value in restart.items() if key != 'appearance'}
        self.assertEqual({key: value for key, value in changed.items() if key != 'appearance'}, original_other)
        execute(OLD_RESTART_BLOCK, changed)
        with self.assertRaisesRegex(ValueError, 'actual restarted renderer appearance'):
            execute(current, changed)
        for key, bad in (('initialNative', {'source': 'light', 'dark': True}),
                         ('media', {**restart['media'], 'initial': True}),
                         ('media', {**restart['media'], 'identity': 'foreign-page'})):
            wrong = {**restart, key: bad}
            for block in (OLD_RESTART_BLOCK, current):
                with self.assertRaises(ValueError):
                    execute(block, wrong)

    def test_writer_cleanup_and_cold_reader_require_one_exact_canonical_baseline(self):
        write, restart, background = observations()
        before = copy.deepcopy((write, restart, background))
        READER.windows_canonical_restart(write, restart, background)
        self.assertEqual((write, restart, background), before)
        # This new check is reached in the existing completed receipt reader,
        # after its immutable original WRITE equality/process/capture guards.
        tree = ast.parse(PATH.read_text())
        verify = next(node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'verify')
        callers = [node for node in ast.walk(verify) if isinstance(node, ast.If)
                   and any(isinstance(call, ast.Call) and isinstance(call.func, ast.Name)
                           and call.func.id == 'windows_canonical_restart' for child in node.body for call in ast.walk(child))]
        self.assertEqual(len(callers), 1)
        self.assertEqual(ast.unparse(callers[0].test), "platform == 'win32'")
        self.assertEqual(ast.unparse(callers[0].body[0].value),
                         "windows_canonical_restart(write, restart, final.get('shell', {}).get('background'))")

    def test_every_record_rejects_stale_custom_tones_private_or_foreign_identity(self):
        for which in ('before', 'after', 'restart'):
            for change in (
                    lambda row: row.pop('nativeAppearance'),
                    lambda row: row['nativeAppearance'].update(whiteTone=56),
                    lambda row: row.update(nativeAppearance={'paneMode': 'rounded', 'whiteTone': 55.0}),
                    lambda row: row['appearance'].update(surfaces={'light': {'top': {'color': '#EACB92'}}}),
                    lambda row: row['appearance'].update(themeTones={}),
                    lambda row: row['appearance'].update(paneMode='square'),
                    lambda row: row['appearance'].update(whiteTone='55'),
                    lambda row: row.update(theme='dark'),
                    lambda row: row.update(privateMode=True),
                    lambda row: row.update(privateMode=0),
                    lambda row: row['renderer'].update(version='6.0.64'),
                    lambda row: row['renderer'].update(platform='darwin'),
                    lambda row: row.pop('renderer')):
                write, restart, background = observations()
                row = restart['canonicalAppearance'] if which == 'restart' else write['canonicalAppearance'][which]
                change(row)
                with self.subTest(record=which, row=row), self.assertRaises(ValueError):
                    READER.windows_canonical_restart(write, restart, background)
        for which in ('before', 'after'):
            write, restart, background = observations()
            del write['canonicalAppearance'][which]
            with self.assertRaises(ValueError):
                READER.windows_canonical_restart(write, restart, background)

    def test_actual_restart_and_native_witness_cannot_substitute_arbitrary_observed_paint(self):
        for change in (
                lambda write, restart, background: restart.pop('appearance'),
                lambda write, restart, background: restart['appearance'].update(whiteTone=56),
                lambda write, restart, background: restart.update(appearance={'paneMode': 'rounded', 'whiteTone': 55.0}),
                lambda write, restart, background: background.pop('canonicalAppearance'),
                lambda write, restart, background: background['canonicalAppearance'].update(themeTones={}),
                lambda write, restart, background: background['renderer'].update(version='6.0.64'),
                lambda write, restart, background: background['renderer'].update(platform='darwin'),
                lambda write, restart, background: background.update(source='computed opaque custom toolbar between its fitted controls'),
                lambda write, restart, background: background.update(selector='.toolbar'),
                lambda write, restart, background: background.update(theme='dark')):
            write, restart, background = observations()
            change(write, restart, background)
            with self.subTest(background=background), self.assertRaises(ValueError):
                READER.windows_canonical_restart(write, restart, background)


if __name__ == '__main__':
    unittest.main()
