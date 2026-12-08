import copy
import importlib.util
from pathlib import Path
import unittest

spec = importlib.util.spec_from_file_location('mouse665_windows_input', Path(__file__).with_name('mouse665-windows-input.py'))
driver = importlib.util.module_from_spec(spec)
spec.loader.exec_module(driver)


def request():
    return {'schema': 1, 'owner': {'schema': 1, 'pid': 55, 'hwnd': '12',
            'clientBounds': {'x': -200, 'y': 8, 'width': 800, 'height': 600}},
            'point': {'x': 24, 'y': 34}, 'deltaX': -8, 'deltaY': 0}


class Windows65WheelInput(unittest.TestCase):
    def test_post_is_bracketed_by_real_observer_callbacks_and_never_claims_touch(self):
        events = []
        row = request()

        def observe(owner):
            self.assertEqual(owner, row['owner'])
            events.append('observe')
            return {'sequence': len(events)}

        def post(dx, dy):
            self.assertEqual((dx, dy), (-8, 0))
            events.append('post')
            return 1

        report = driver.dispatch_wheel(row, observe=observe, move=lambda point: events.append('move'),
                                       cursor=lambda: row['point'], post=post, now=lambda: 1000)
        self.assertEqual(events, ['observe', 'move', 'observe', 'post', 'observe'])
        self.assertIs(report['physical'], False)
        self.assertEqual(report['phaseSource'], 'none')
        self.assertEqual(report['request'], row)
        self.assertEqual(report['observations']['after']['sequence'], 5)

    def test_owner_loss_before_post_and_pointer_clipping_refuse_input(self):
        for failure in ('initial', 'before-post', 'pointer'):
            with self.subTest(failure=failure):
                events = []

                def observe(owner):
                    events.append('observe')
                    if failure == 'initial' or failure == 'before-post' and events.count('observe') == 2:
                        raise RuntimeError('Actual owner differs')

                with self.assertRaises(RuntimeError):
                    driver.dispatch_wheel(request(), observe=observe, move=lambda point: events.append('move'),
                                          cursor=lambda: {'x': 25 if failure == 'pointer' else 24, 'y': 34},
                                          post=lambda *_: events.append('post'))
                self.assertNotIn('post', events)

    def test_missing_post_or_changed_owner_after_input_cannot_produce_pass(self):
        for failure in ('post', 'after'):
            calls = []

            def observe(owner):
                calls.append('observe')
                if failure == 'after' and len(calls) == 3:
                    raise RuntimeError('Window moved after input')

            with self.subTest(failure=failure), self.assertRaises(RuntimeError):
                driver.dispatch_wheel(request(), observe=observe, move=lambda _: None,
                                      cursor=lambda: request()['point'], post=lambda *_: 0 if failure == 'post' else 1)

    def test_exact_owner_point_and_single_bounded_axis_are_required(self):
        changes = [lambda row: row.update(extra=True), lambda row: row.update(schema=True),
                   lambda row: row['owner'].update(pid=0), lambda row: row['owner'].update(hwnd='0'),
                   lambda row: row['owner']['clientBounds'].update(width=0),
                   lambda row: row['point'].update(x=600), lambda row: row['point'].update(y=7),
                   lambda row: row.update(deltaX=0), lambda row: row.update(deltaY=1),
                   lambda row: row.update(deltaX=True), lambda row: row.update(deltaX=1.5),
                   lambda row: row.update(deltaX=1201)]
        for change in changes:
            row = copy.deepcopy(request())
            change(row)
            with self.subTest(row=row), self.assertRaises(ValueError):
                driver.validate_request(row)


if __name__ == '__main__':
    unittest.main()
