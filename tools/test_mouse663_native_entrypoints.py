"""Successor adapters must exercise their own fixed release and branch guards."""
import importlib.util
from pathlib import Path
import unittest


def load(name):
    spec = importlib.util.spec_from_file_location(name.replace('-', '_'), Path(__file__).with_name(name + '.py'))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class Mac63Entrypoints(unittest.TestCase):
    def test_versions_are_bound_in_executed_functions_not_only_wrapper_exports(self):
        current = load('mouse663-macos-native')
        previous = load('mouse662-macos-native')
        self.assertEqual(current.install.__globals__['VERSION'], '6.0.63')
        self.assertEqual(current.verify.__globals__['VERSION'], '6.0.63')
        self.assertEqual(previous.install.__globals__['VERSION'], '6.0.62')
        self.assertEqual(current.run.__globals__['SOURCE_BRANCH'], 'mouse/macos-input-stable63')
        self.assertEqual(current.run.__globals__['PUBLISHER_BRANCH'], 'mouse/publish63-macos-input')

    def test_scenario_functions_require_current_source_or_publisher_and_reject_old_branch(self):
        binding = {'sha': 'a' * 40, 'runId': '123', 'attempt': '1'}
        for kind in ('avatar', 'notebook', 'documents'):
            module = load('mouse663-' + kind + '-native')
            environment = {'GITHUB_SHA': binding['sha'], 'GITHUB_RUN_ID': '123', 'GITHUB_RUN_ATTEMPT': '1',
                           'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG', 'GITHUB_REF': 'refs/heads/mouse/macos-input-stable63'}
            with self.subTest(kind=kind):
                self.assertEqual(module.execution_identity(binding, environment), binding)
                publisher = {**environment, 'GITHUB_REPOSITORY': 'jeep-jim/OSMINOG-Releases',
                             'GITHUB_REF': 'refs/heads/mouse/publish63-macos-input', 'GITHUB_SHA': 'b' * 40}
                self.assertEqual(module.execution_identity(binding, publisher)['sha'], 'b' * 40)
                for ref in ('refs/heads/main', 'refs/heads/mouse/macos-room-views62', 'refs/heads/mouse/publish62-macos-ui'):
                    with self.assertRaises((RuntimeError, ValueError)):
                        module.execution_identity(binding, {**environment, 'GITHUB_REF': ref})
                with self.assertRaises((RuntimeError, ValueError)):
                    module.execution_identity(binding, {**environment, 'GITHUB_SHA': 'c' * 40})

    def test_successor_reader_fingerprints_retain_old_source_and_include_new_entrypoints(self):
        module = load('mouse663-macos-native')
        names = set(module.OWNED_FILES)
        self.assertIn('tools/mouse662-macos-native.py', names)
        for kind in ('macos-native', 'avatar-native', 'notebook-native', 'documents-native', 'renderer-evidence'):
            self.assertIn('tools/mouse663-' + kind + '.py', names)
        installed = set(module.packaged_source_files())
        self.assertIn('desktop/mouse-663-welcome-smoke.cjs', installed)
        self.assertIn('desktop/mouse-663-input-typing-smoke.cjs', installed)
        self.assertNotIn('desktop/mouse663-build.cjs', installed)


if __name__ == '__main__':
    unittest.main()
