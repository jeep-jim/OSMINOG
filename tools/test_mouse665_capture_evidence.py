"""Focused refusal tests; synthetic data below only tests the reader itself."""
import copy
import importlib.util
from pathlib import Path
import tempfile
import unittest

spec = importlib.util.spec_from_file_location('capture64_reader', Path(__file__).with_name('mouse665-capture-evidence.py'))
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)


def states():
    def state(text, x, y):
        return {'ops': [{'tool': 'text', 'inline': True, 'text': text, 'font': 24, 'width': 3,
                         'color': '#32c76a', 'points': [{'x': x, 'y': y}]}],
                'tool': 'text', 'selected': 0, 'text': None, 'focused': 'capture-canvas'}
    return {'created': state('Mouse 64', 100, 120), 'nudged': state('Mouse 64', 101, 120),
            'edited': state('Mouse 64 edited', 101, 120), 'moved': state('Mouse 64 edited', 131, 140)}


def event(kind, target='capture-canvas', **extra):
    return {'type': kind, 'trusted': True, 'matches': True, 'target': target, **extra}


def inputs():
    value = states()
    value['pid'] = 1234
    value['nativeInputs'] = [{'selector': selector, 'source': 'CGEvent', 'pid': 1234, 'posted': True,
                             'events': [event('click', selector)]} for selector in
                            ['[data-tool=text]', '#capture-undo', '#capture-redo', '#capture-eyedropper',
                             '[data-tool=select]', '#capture-copy', '#capture-all']]
    value['keys'] = []
    for name, target, after, key in [('PASTE', 'capture-inline-text', {'text': {'value': 'Mouse 64'}}, ''),
                                   ('ENTER', 'capture-inline-text', value['created'], 'Enter'),
                                   ('RIGHT', 'capture-canvas', value['nudged'], 'ArrowRight'),
                                   ('PASTE', 'capture-inline-text', {'text': {'value': 'Mouse 64 edited'}}, ''),
                                   ('ENTER', 'capture-inline-text', value['edited'], 'Enter')]:
        value['keys'].append({'name': name, 'selector': '#' + target, 'source': 'CGEvent', 'pid': 1234,
                              'posted': True, 'events': [event('input' if name == 'PASTE' else 'keydown', target, key=key)], 'after': after})
    value['selectAll'] = {'source': 'CGEvent', 'posted': True, 'pid': 1234,
                          'selection': {'focused': True, 'start': 0, 'end': 8, 'length': 8},
                          'nativeEvents': [{'type': 'keyDown', 'code': 'KeyA', 'meta': True,
                                            'control': False, 'alt': False, 'shift': False}]}
    value['points'] = [{'source': 'CGEvent', 'pid': 1234, 'posted': posted,
                        'pointer': {'postAccess': True, 'warpResult': 0},
                        'events': [event('pointerdown' if posted else 'pointermove')],
                        'screen': {'x': 20, 'y': 30}, 'client': {'x': 10, 'y': 10},
                        'content': {'x': 10, 'y': 20, 'width': 1100, 'height': 800}, 'zoom': 1}
                       for posted in [True, True, None, True, None]]
    value['gestures'] = [{'source': 'CGEvent', 'pid': 1234,
                          'canvas': {'x': 0, 'y': 40, 'width': 800, 'height': 500},
                          'bitmap': {'width': 1600, 'height': 1000},
                          'posts': [{'phase': phase, 'posted': True} for phase in [0, 1, 1, 1, 1, 1, 1, 2]],
                          'events': [event('pointerdown', x=100, y=120, pointerId=1),
                                     event('pointermove', x=110, y=126, pointerId=1),
                                     event('pointerup', x=115, y=130, pointerId=1)]}]
    return value


class CaptureEvidenceTests(unittest.TestCase):
    def test_shared_notebook_uses_its_existing_bound_without_widening_capture(self):
        with tempfile.TemporaryDirectory() as temporary:
            file = Path(temporary) / 'notebook-write.json'
            with file.open('wb') as stream:
                stream.write(b'{"nativeInputs":[]}')
                for _ in range(8):
                    stream.write(b' ' * 1024**2)
            with self.assertRaisesRegex(ValueError, 'bounded regular JSON required'):
                reader.read(file)
            self.assertEqual(reader.read(file, max_bytes=32 * 1024**2), {'nativeInputs': []})
            with file.open('ab') as stream:
                stream.truncate(32 * 1024**2 + 1)
            with self.assertRaisesRegex(ValueError, 'bounded regular JSON required'):
                reader.read(file, max_bytes=32 * 1024**2)

    def test_shared_notebook_bound_still_refuses_symlinks(self):
        with tempfile.TemporaryDirectory() as temporary:
            source = Path(temporary) / 'source.json'
            source.write_text('{}')
            link = Path(temporary) / 'notebook-write.json'
            link.symlink_to(source)
            for maximum in (8 * 1024**2, 32 * 1024**2):
                with self.assertRaisesRegex(ValueError, 'bounded regular JSON required'):
                    reader.read(link, max_bytes=maximum)

    def test_exact_edit_move_and_native_events_are_accepted(self):
        value = inputs()
        reader.validate_states(value)
        reader.validate_inputs(value)

    def test_retaining_old_text_or_requiring_move_tool_is_rejected(self):
        for key, field, bad in [('edited', 'tool', 'move'), ('created', 'selected', -1), ('moved', 'text', {'value': 'busy'})]:
            value = states()
            value[key][field] = bad
            with self.assertRaises(ValueError):
                reader.validate_states(value)
        value = states()
        value['edited']['ops'][0]['text'] = 'Mouse 64'
        with self.assertRaises(ValueError):
            reader.validate_states(value)

    def test_nudge_cannot_alter_style_and_drag_cannot_rewrite_text(self):
        for key, field, bad in [('nudged', 'color', '#ff0000'), ('moved', 'text', 'changed'), ('edited', 'font', 32)]:
            value = states()
            value[key]['ops'][0][field] = bad
            with self.assertRaises(ValueError):
                reader.validate_states(value)

    def test_synthetic_keys_and_wrong_process_clicks_are_rejected(self):
        value = inputs()
        value['keys'][0]['events'][0]['trusted'] = False
        with self.assertRaises(ValueError):
            reader.validate_inputs(value)
        value = inputs()
        value['nativeInputs'][0]['pid'] = 9999
        with self.assertRaises(ValueError):
            reader.validate_inputs(value)

    def test_wrong_drag_delta_and_incomplete_release_are_rejected(self):
        value = inputs()
        value['gestures'][0]['events'][-1]['x'] = 116
        with self.assertRaises(ValueError):
            reader.validate_inputs(value)
        value = inputs()
        value['gestures'][0]['posts'].pop()
        with self.assertRaises(ValueError):
            reader.validate_inputs(value)

    def test_unobserved_select_all_or_mapped_pointer_mismatch_are_rejected(self):
        value = inputs()
        value['selectAll']['nativeEvents'] = []
        with self.assertRaises(ValueError):
            reader.validate_inputs(value)
        value = inputs()
        value['points'][0]['screen']['x'] += 2
        with self.assertRaises(ValueError):
            reader.validate_inputs(value)

    def test_installed_binding_and_pass_flag_alone_are_rejected(self):
        with tempfile.TemporaryDirectory() as directory:
            with self.assertRaises(ValueError):
                reader.verify_native(directory, {'passed': True})
            Path(directory, 'summary.json').write_text('{"schema":"mouse64-capture-renderer/v1","passed":true}')
            with self.assertRaises(ValueError):
                reader.verify_renderer(directory)

    def test_pixels_reject_outside_or_noninteger_coordinates(self):
        image = {'width': 1, 'height': 1, 'data': bytes([10, 20, 30, 255])}
        self.assertEqual(reader.rgba_at(image, 0, 0), [10, 20, 30, 255])
        for x, y in [(-1, 0), (1, 0), (0, 1), (.5, 0)]:
            with self.assertRaises(ValueError):
                reader.rgba_at(image, x, y)


if __name__ == '__main__':
    unittest.main()
